import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  APP_VERSION,
  APP_VERSION_LABEL,
} from './appVersion';
import {
  calcularDespiece,
  getToleranciasDefaultParaLinea,
  parseAdminUrlShortcut,
  verifyAdminPassword,
  verifyRecoveryPin,
} from './alumineroLogic';
import {
  isCacheEntryFresh,
  isFirestoreQuotaExceededError,
  QUOTA_EXCEEDED_FRIENDLY_MESSAGE,
  shouldFetchFromFirestore,
  SMART_CACHE_TTL_MS,
} from './smartFirestoreCache';

const ROOT = path.resolve(process.cwd());

function walkSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(full));
    } else if (
      /\.(ts|tsx|js|mjs)$/.test(entry.name) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      results.push(full);
    }
  }
  return results;
}

describe('v1.0.68 — Optimización crítica de lecturas Firestore y Caché Inteligente 12h', () => {
  it('1. TTL inteligente configurado exactamente a 12 horas y política cache-first estricta', () => {
    assert.equal(SMART_CACHE_TTL_MS, 12 * 60 * 60 * 1000);
    const now = 1_750_000_000_000;

    // Sin caché local -> debe consultar Firestore
    const noCache = shouldFetchFromFirestore({
      hasCache: false,
      savedAt: 0,
      forceRefresh: false,
      nowMs: now,
    });
    assert.equal(noCache.shouldFetch, true);
    assert.equal(noCache.reason, 'no_cache');

    // Caché local con 6h de antigüedad (< 12h) -> 0 lecturas en Firestore
    const sixHoursAgo = now - 6 * 60 * 60 * 1000;
    assert.equal(isCacheEntryFresh(sixHoursAgo, now), true);
    const freshCache = shouldFetchFromFirestore({
      hasCache: true,
      savedAt: sixHoursAgo,
      forceRefresh: false,
      nowMs: now,
    });
    assert.equal(freshCache.shouldFetch, false);
    assert.equal(freshCache.reason, 'cache_fresh');

    // Caché local fresco pero el usuario presiona manualmente "Actualizar Nube" -> sí consulta Firestore
    const manualRefresh = shouldFetchFromFirestore({
      hasCache: true,
      savedAt: sixHoursAgo,
      forceRefresh: true,
      nowMs: now,
    });
    assert.equal(manualRefresh.shouldFetch, true);
    assert.equal(manualRefresh.reason, 'force_refresh');

    // Caché local expirado (> 12h) -> sí consulta Firestore
    const thirteenHoursAgo = now - 13 * 60 * 60 * 1000;
    assert.equal(isCacheEntryFresh(thirteenHoursAgo, now), false);
    const expiredCache = shouldFetchFromFirestore({
      hasCache: true,
      savedAt: thirteenHoursAgo,
      forceRefresh: false,
      nowMs: now,
    });
    assert.equal(expiredCache.shouldFetch, true);
    assert.equal(expiredCache.reason, 'ttl_expired');

    // Si el circuit breaker de cuota diaria está activo -> NO reintentar automáticamente en bucle
    const quotaOpen = shouldFetchFromFirestore({
      hasCache: false,
      savedAt: 0,
      forceRefresh: false,
      quotaCircuitOpenUntil: now + 60_000,
      nowMs: now,
    });
    assert.equal(quotaOpen.shouldFetch, false);
    assert.equal(quotaOpen.reason, 'quota_backoff');

    // Pero un clic manual (forceRefresh: true) sí permite reintentar cuando el usuario quiera comprobar
    const manualDuringQuota = shouldFetchFromFirestore({
      hasCache: true,
      savedAt: sixHoursAgo,
      forceRefresh: true,
      quotaCircuitOpenUntil: now + 60_000,
      nowMs: now,
    });
    assert.equal(manualDuringQuota.shouldFetch, true);
    assert.equal(manualDuringQuota.reason, 'force_refresh');
  });

  it('2. Detección de error resource-exhausted / Quota exceeded y mensaje amigable exacto', () => {
    assert.equal(
      QUOTA_EXCEEDED_FRIENDLY_MESSAGE,
      'Usando copia local guardada; la nube se sincronizará al reiniciar la cuota diaria'
    );

    assert.equal(
      isFirestoreQuotaExceededError({ code: 'resource-exhausted', message: 'Quota exceeded' }),
      true
    );
    assert.equal(
      isFirestoreQuotaExceededError(
        new Error('Quota exceeded: Free daily read units per project')
      ),
      true
    );
    assert.equal(
      isFirestoreQuotaExceededError({ status: 429, message: 'Too Many Requests' }),
      true
    );
    assert.equal(
      isFirestoreQuotaExceededError({ code: 'permission-denied', message: 'Missing permissions' }),
      false
    );
    assert.equal(isFirestoreQuotaExceededError(null), false);
  });

  it('3. Cero listeners onSnapshot activos en todo el código de producción (src/)', () => {
    const files = walkSourceFiles(path.join(ROOT, 'src'));
    const offenders: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      // Strip comments so explanatory comments mentioning "sin onSnapshot" don't false-positive
      const codeOnly = content
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      if (/\bonSnapshot\s*\(/.test(codeOnly)) {
        offenders.push(path.relative(ROOT, file));
      }
    }

    assert.deepEqual(
      offenders,
      [],
      `Se encontraron llamadas activas a onSnapshot en: ${offenders.join(', ')}`
    );
  });

  it('4. Versión v1.0.68 sincronizada en appVersion.ts, package.json, manifest.json, sw.js, index.html y vite.config.ts', () => {
    assert.equal(APP_VERSION, '1.0.68');
    assert.equal(APP_VERSION_LABEL, 'v1.0.68');

    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
    assert.equal(pkg.version, '1.0.68');

    const manifest = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf-8')
    );
    assert.equal(manifest.version, '1.0.68');

    const swJs = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf-8');
    assert.match(swJs, /const\s+APP_VERSION\s*=\s*['"]1\.0\.68['"]/);

    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
    assert.match(indexHtml, /name="app-version"\s+content="v1\.0\.68"/);
    assert.match(indexHtml, /\/sw\.js\?v=1\.0\.68/);

    const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf-8');
    assert.match(viteCfg, /return\s+['"]1\.0\.68['"];/);
  });

  it('5. Invariantes intactos: acceso Panel Admin (?admin=1 / 1983 / Olmos0310) y fórmulas de corte', () => {
    assert.equal(verifyAdminPassword('1983'), true);
    assert.equal(verifyAdminPassword('0000'), false);
    assert.equal(verifyRecoveryPin('Olmos0310'), true);
    assert.equal(parseAdminUrlShortcut('?Admin=OlmosHer1983'), true);
    assert.equal(parseAdminUrlShortcut('?Admin=wrong'), false);

    const despiece = calcularDespiece({
      linea: '3',
      anchoCm: 150,
      altoCm: 120,
      color: 'blanco',
      vidrio: 'claro6',
      hojas: 2,
      apertura: 'corrediza',
      sentidoPuerta: 'der',
      puertaIntermedio: false,
      puertaEconomica: false,
      conMosquitero: false,
      invertido: false,
      cantidad: 1,
      tolerancias: getToleranciasDefaultParaLinea('3'),
    });
    assert.ok(despiece.perfiles.length > 0);
    assert.ok(despiece.vidrios.length > 0);
    assert.ok(despiece.perfiles.every((p) => Number.isFinite(p.medidaCm) && p.medidaCm > 0));
  });
});
