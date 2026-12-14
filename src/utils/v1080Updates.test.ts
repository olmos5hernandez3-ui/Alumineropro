import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatQuoteViewDate,
  formatQuoteViewsBadge,
  shouldTrackInteractiveQuoteView,
} from './presupuestoAcabadosLogic.ts';
import {
  recordCotizacionGuardada,
  syncCotizacionInteractiveMetadata,
} from './storageHelpers.ts';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion.ts';

const ROOT = process.cwd();

test('1. formatQuoteViewsBadge renders Sin abrir for 0/undefined and Vista N vez/veces + ultimaVista for >= 1', () => {
  const undefBadge = formatQuoteViewsBadge(undefined, undefined);
  assert.equal(undefBadge.isOpened, false);
  assert.equal(undefBadge.count, 0);
  assert.equal(undefBadge.label, '👁️ Sin abrir');
  assert.equal(undefBadge.ultimaVistaLabel, '');

  const zeroBadge = formatQuoteViewsBadge(0, 1797186581000);
  assert.equal(zeroBadge.isOpened, false);
  assert.equal(zeroBadge.count, 0);
  assert.equal(zeroBadge.label, '👁️ Sin abrir');
  assert.equal(zeroBadge.ultimaVistaLabel, '');

  const ts = 1797186581000;
  const oneBadge = formatQuoteViewsBadge(1, ts);
  assert.equal(oneBadge.isOpened, true);
  assert.equal(oneBadge.count, 1);
  assert.equal(oneBadge.label, '👁️ Vista 1 vez');
  assert.equal(oneBadge.ultimaVistaLabel, formatQuoteViewDate(ts));
  assert.ok(oneBadge.ultimaVistaLabel.length > 0);

  const multiBadge = formatQuoteViewsBadge(4, ts);
  assert.equal(multiBadge.isOpened, true);
  assert.equal(multiBadge.count, 4);
  assert.equal(multiBadge.label, '👁️ Vista 4 veces');
  assert.equal(multiBadge.ultimaVistaLabel, formatQuoteViewDate(ts));

  const noDateBadge = formatQuoteViewsBadge(2, null);
  assert.equal(noDateBadge.isOpened, true);
  assert.equal(noDateBadge.label, '👁️ Vista 2 veces');
  assert.equal(noDateBadge.ultimaVistaLabel, '');
});

test('2. syncCotizacionInteractiveMetadata links real-time views by presupuestoInteractivoId and by folio fallback', () => {
  const store = new Map<string, string>();
  const mockStorage: Pick<Storage, 'getItem' | 'setItem'> = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
  };

  // Older card saved without presupuestoInteractivoId
  recordCotizacionGuardada(
    {
      folio: 'COT-2026-006',
      fecha: '13/12/2026',
      cliente: 'Carlos Méndez',
      total: 8500,
    },
    mockStorage
  );

  // Card saved with presupuestoInteractivoId
  recordCotizacionGuardada(
    {
      folio: 'COT-2026-007',
      fecha: '13/12/2026',
      cliente: 'Laura Ruiz',
      total: 12400,
      presupuestoInteractivoId: 'COT-LIVE07',
    },
    mockStorage
  );

  const synced = syncCotizacionInteractiveMetadata(
    [
      {
        presupuestoInteractivoId: 'COT-LIVE06',
        folio: 'COT-2026-006',
        vistas: 1,
        primeraVista: 1797186500000,
        ultimaVista: 1797186500000,
      },
      {
        presupuestoInteractivoId: 'COT-LIVE07',
        folio: 'COT-2026-007',
        vistas: 3,
        primeraVista: 1797186100000,
        ultimaVista: 1797186900000,
      },
    ],
    mockStorage
  );

  const card006 = synced.find((c) => c.folio === 'COT-2026-006');
  const card007 = synced.find((c) => c.folio === 'COT-2026-007');
  assert.ok(card006);
  assert.ok(card007);
  assert.equal(card006.presupuestoInteractivoId, 'COT-LIVE06');
  assert.equal(card006.vistas, 1);
  assert.equal(card006.ultimaVista, 1797186500000);
  assert.equal(card007.vistas, 3);
  assert.equal(card007.ultimaVista, 1797186900000);
});

test('3. Real-time onSnapshot subscription in HistorialCotizacionesView and increment(1) + ultimaVista in ?cot=... flow', () => {
  const tracked = new Set<string>();
  assert.equal(
    shouldTrackInteractiveQuoteView({
      quoteId: 'COT-PUB01',
      isAdminLoggedIn: false,
      alreadyTrackedIds: tracked,
    }),
    true
  );
  assert.equal(
    shouldTrackInteractiveQuoteView({
      quoteId: 'COT-PUB01',
      isAdminLoggedIn: true,
      alreadyTrackedIds: tracked,
    }),
    false
  );

  const historialSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/HistorialCotizacionesView.tsx'),
    'utf-8'
  );
  assert.ok(historialSrc.includes('subscribePresupuestosInteractivosCloud'));
  assert.ok(historialSrc.includes('formatQuoteViewsBadge'));
  assert.ok(historialSrc.includes('data-testid="cotizacion-vistas-badge"'));
  assert.ok(historialSrc.includes('data-testid="cotizacion-ultima-vista"'));

  const cloudSyncSrc = fs.readFileSync(
    path.join(ROOT, 'src/utils/cloudSync.ts'),
    'utf-8'
  );
  assert.ok(cloudSyncSrc.includes('export function subscribePresupuestosInteractivosCloud'));
  assert.ok(cloudSyncSrc.includes("doc(db, 'presupuestos_interactivos', safeId)"));
  assert.ok(cloudSyncSrc.includes('vistas: increment(1)'));
  assert.ok(cloudSyncSrc.includes('ultimaVista: now'));

  const rulesSrc = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf-8');
  assert.ok(
    rulesSrc.includes(
      "incoming().vistas == (('vistas' in existing() && existing().vistas is int) ? existing().vistas : 0) + 1"
    )
  );
});

test('4. Cache & app version explicitly updated to v1.0.80 across all versioned files', () => {
  assert.equal(APP_VERSION, '1.0.80');
  assert.equal(APP_VERSION_LABEL, 'v1.0.80');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf-8');
  assert.ok(sw.includes("const APP_VERSION = '1.0.80';"));

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf-8'));
  assert.equal(manifest.version, '1.0.80');

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
  assert.equal(pkg.version, '1.0.80');

  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
  assert.ok(indexHtml.includes('content="v1.0.80"'));
  assert.ok(indexHtml.includes("expectedCache = 'aluminero-pro-v1.0.80'"));
  assert.ok(indexHtml.includes('/sw.js?v=1.0.80'));

  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf-8');
  assert.ok(viteCfg.includes("return '1.0.80';"));
});
