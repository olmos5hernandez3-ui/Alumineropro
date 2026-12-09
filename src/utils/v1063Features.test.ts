import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import {
  buildEstadoTrafficRanking,
  detectVisitorEstadoSilent,
  inferEstadoFromTimezone,
  IPWHO_ENDPOINT,
  IPWHO_TIMEOUT_MS,
  mergeEstadoVisitSources,
  normalizeDetectedEstado,
  toEstadoVisitDocId,
  VISITAS_ESTADO_COLLECTION,
} from './estadoVisitTracker';
import {
  countLocalTelemetryEventsFromRaw,
  identifySafeTestCleanupPlan,
  isExplicitOrPatternTestDevice,
  type UnifiedAdminDeviceRow,
} from './adminDevicesLogic';

const ROOT = process.cwd();

test('1. Version v1.0.64 is synchronized across appVersion, package.json, manifest.json, sw.js, index.html, and vite.config.ts', () => {
  assert.equal(APP_VERSION, '1.0.64');
  assert.equal(APP_VERSION_LABEL, 'v1.0.64');

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version?: string };
  assert.equal(pkg.version, '1.0.64');

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8')) as { version?: string };
  assert.equal(manifest.version, '1.0.64');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /const APP_VERSION = '1\.0\.64';/);
  assert.match(sw, /NetworkFirst/i);
  assert.match(sw, /ipwho\.is/);
  assert.match(sw, /caches\.delete\(key\)/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /meta name="app-version" content="v1\.0\.64"/);
  assert.match(html, /manifest\.json\?v=1\.0\.64/);
  assert.match(html, /sw\.js\?v=1\.0\.64/);
  assert.match(html, /MAX_BOOT_TIMEOUT_MS = 3000/);

  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
  assert.match(viteCfg, /chunk-catalogo/);
  assert.match(viteCfg, /chunk-pdf-scanner/);
});

test('2. Silent visitor state detection normalizes MX states, timezone fallback, and 2.5s timeout safely', async () => {
  assert.equal(IPWHO_ENDPOINT, 'https://ipwho.is/');
  assert.equal(IPWHO_TIMEOUT_MS, 2500);
  assert.equal(VISITAS_ESTADO_COLLECTION, 'visitas_por_estado');

  assert.equal(
    normalizeDetectedEstado({ region: 'Mexico City', countryCode: 'MX' }).estado,
    'Ciudad de México'
  );
  assert.equal(
    normalizeDetectedEstado({ region: 'Mexico', countryCode: 'MX' }).estado,
    'Estado de México'
  );
  assert.equal(
    normalizeDetectedEstado({ region: 'Jalisco', countryCode: 'MX' }).estado,
    'Jalisco'
  );
  assert.equal(
    normalizeDetectedEstado({ region: 'California', countryCode: 'US' }).estado,
    'Extranjero / Fuera de México'
  );

  // Timezone fallback checks
  assert.equal(inferEstadoFromTimezone('America/Monterrey'), 'Nuevo León');
  assert.equal(inferEstadoFromTimezone('America/Cancun'), 'Quintana Roo');
  assert.equal(inferEstadoFromTimezone('America/Tijuana'), 'Baja California');
  assert.equal(inferEstadoFromTimezone('America/Mexico_City'), 'Ciudad de México');

  // Successful IP fetch
  const okFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        success: true,
        country_code: 'MX',
        region: 'Nuevo León',
        city: 'Monterrey',
        timezone: { id: 'America/Monterrey' },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  const ipResult = await detectVisitorEstadoSilent({ fetchImpl: okFetch, timeZone: 'America/Mexico_City' });
  assert.equal(ipResult.estado, 'Nuevo León');
  assert.equal(ipResult.estadoMexico, 'Nuevo León');
  assert.equal(ipResult.source, 'ip');

  // Blocked / failing fetch gracefully falls back to browser timezone
  const failingFetch: typeof fetch = async () => {
    throw new Error('Blocked by adblocker');
  };
  const tzFallback = await detectVisitorEstadoSilent({
    fetchImpl: failingFetch,
    timeZone: 'America/Cancun',
  });
  assert.equal(tzFallback.estado, 'Quintana Roo');
  assert.equal(tzFallback.estadoMexico, 'Quintana Roo');
  assert.equal(tzFallback.source, 'timezone');

  // Slow hanging fetch aborts on timeout and falls back to timezone
  const hangingFetch: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
    });
  const timeoutFallback = await detectVisitorEstadoSilent({
    timeoutMs: 200,
    fetchImpl: hangingFetch,
    timeZone: 'America/Tijuana',
  });
  assert.equal(timeoutFallback.estado, 'Baja California');
  assert.equal(timeoutFallback.source, 'timezone');
});

test('3. Traffic ranking sorts descending with percentages, relative bars, and deduplicated cloud/local merge', () => {
  const merged = mergeEstadoVisitSources(
    [
      { estadoId: 'jalisco', estado: 'Jalisco', visitas: 12, ultimaVisita: 1700000200000 },
      { estadoId: 'nuevo_leon', estado: 'Nuevo León', visitas: 28, ultimaVisita: 1700000300000 },
    ],
    [
      { estadoId: 'jalisco', estado: 'Jalisco', visitas: 1, ultimaVisita: 1700000100000 },
      { estadoId: 'yucatan', estado: 'Yucatán', visitas: 10, ultimaVisita: 1700000250000 },
    ]
  );

  const ranking = buildEstadoTrafficRanking(merged);
  assert.equal(ranking.totalVisitas, 50);
  assert.equal(ranking.totalEstados, 3);
  assert.equal(ranking.rows[0].estado, 'Nuevo León');
  assert.equal(ranking.rows[0].visitas, 28);
  assert.equal(ranking.rows[0].percentage, 56);
  assert.equal(ranking.rows[0].relativeBarPct, 100);
  assert.equal(ranking.rows[1].estado, 'Jalisco');
  assert.equal(ranking.rows[1].visitas, 12);
  assert.equal(ranking.rows[1].percentage, 24);
  assert.equal(ranking.rows[2].estado, 'Yucatán');
  assert.equal(ranking.rows[2].visitas, 10);
  assert.equal(ranking.rows[2].percentage, 20);
  assert.equal(toEstadoVisitDocId('Ciudad de México'), 'ciudad_de_mexico');
});

test('4. Local telemetry event counter uses .length and NEVER sums timestamps like updatedAt', () => {
  const rawWithEvents = JSON.stringify({
    updatedAt: 1765243200000,
    createdAt: 1765240000000,
    events: [
      { id: '1', ts: 1765243200000 },
      { id: '2', ts: 1765243205000 },
      { id: '3', ts: 1765243210000 },
    ],
  });

  const countWithEventsArray = countLocalTelemetryEventsFromRaw(rawWithEvents);
  assert.equal(countWithEventsArray, 3);
  assert.ok(countWithEventsArray < 1000, 'Must never return a Unix timestamp');

  const rawWithSectionsOnly = JSON.stringify({
    updatedAt: 1765243200000,
    sectionVisits: {
      trabajo: 5,
      hoja: 3,
    },
    dailyHourlyHits: {
      '2026-12-09': { '10': 2 },
    },
  });
  assert.equal(countLocalTelemetryEventsFromRaw(rawWithSectionsOnly), 3);
  assert.equal(countLocalTelemetryEventsFromRaw(JSON.stringify([])), 0);
  assert.equal(countLocalTelemetryEventsFromRaw(JSON.stringify([{ a: 1 }, { a: 2 }])), 2);
  assert.equal(countLocalTelemetryEventsFromRaw(null), 0);
});

test('5. Real test-account cleanup flags demo names, ALM-ADMIN01, and fake phones while protecting real workshops', () => {
  // Fake names
  assert.equal(isExplicitOrPatternTestDevice({ deviceId: 'ALM-X10001', tallerNombre: 'Taller Demo' }), true);
  assert.equal(isExplicitOrPatternTestDevice({ deviceId: 'ALM-X10002', tallerNombre: 'Aluminio del Norte' }), true);
  assert.equal(isExplicitOrPatternTestDevice({ deviceId: 'ALM-X10003', tallerNombre: 'Aluminios Sincronizados' }), true);
  assert.equal(isExplicitOrPatternTestDevice({ deviceId: 'ALM-ADMIN01', tallerNombre: 'Admin' }), true);

  // Fake phones
  assert.equal(isExplicitOrPatternTestDevice({ deviceId: 'ALM-X10004', tallerNombre: 'Juan', telefono: '1234-56-78' }), true);
  assert.equal(isExplicitOrPatternTestDevice({ deviceId: 'ALM-X10005', tallerNombre: 'Pedro', telefono: '8765-43-21' }), true);
  assert.equal(isExplicitOrPatternTestDevice({ deviceId: 'ALM-X10006', tallerNombre: 'Luis', telefono: '55 1234 5678' }), true);

  // Real workshop must NOT be flagged
  assert.equal(
    isExplicitOrPatternTestDevice({
      deviceId: 'ALM-REAL88',
      tallerNombre: 'Canceleria Hernandez',
      telefono: '33 4892 7104',
    }),
    false
  );

  const now = Date.now();
  const mockRow = (overrides: Partial<UnifiedAdminDeviceRow>): UnifiedAdminDeviceRow => ({
    deviceId: 'ALM-REAL88',
    isSelf: false,
    tallerNombre: 'Canceleria Real',
    clienteRaw: 'Carlos · 3348927104',
    clienteDisplay: 'Carlos · 3348927104',
    nombreSolo: 'Carlos',
    telefonoDisplay: '33-4892-7104',
    linkedEmail: 'carlos@real.mx',
    estado: 'Jalisco',
    municipio: 'Guadalajara',
    ubicacion: 'Guadalajara, Jalisco',
    deviceLabel: 'Web',
    tier: 'gratis',
    simpleStatus: 'gratis',
    hasActivePro: false,
    isBlocked: false,
    isRevoked: false,
    isTest: false,
    planCode: 'FREE',
    planLabel: 'Gratis',
    keyCode: '',
    promoColegaUsed: false,
    fechaActivacionColega: null,
    activatedAt: null,
    expiresAt: null,
    trialHoursRemaining: null,
    firstSeenAt: now,
    lastSeenAt: now,
    historyKeys: [],
    deleteRecord: {
      id: 'key-1',
      deviceId: 'ALM-REAL88',
      key: '',
      dias: 0,
      planLabel: 'Gratis',
      cliente: 'Carlos',
      createdAt: now,
      expiresAt: 0,
    },
    ...overrides,
  });

  const plan = identifySafeTestCleanupPlan({
    devices: [
      mockRow({ deviceId: 'ALM-SELF01', isSelf: true, tallerNombre: 'Mi Taller' }),
      mockRow({ deviceId: 'ALM-REAL88', tallerNombre: 'Vidrieria Real', clienteDisplay: '5548902310' }),
      mockRow({ deviceId: 'ALM-FAKE01', tallerNombre: 'Taller Demo', isTest: true }),
      mockRow({ deviceId: 'ALM-FAKE02', tallerNombre: 'Aluminio del Norte', isTest: true }),
      mockRow({ deviceId: 'ALM-ADMIN01', tallerNombre: 'Admin Local', isTest: true }),
      mockRow({ deviceId: 'ALM-FAKE03', tallerNombre: 'Cuenta Falsa', clienteDisplay: '8765-43-21', isTest: true }),
    ],
    adminKeys: [],
    selfDeviceId: 'ALM-SELF01',
    localTelemetryHits: 3,
  });

  assert.deepEqual(
    plan.removableDeviceIds.sort(),
    ['ALM-ADMIN01', 'ALM-FAKE01', 'ALM-FAKE02', 'ALM-FAKE03'].sort()
  );
  assert.equal(plan.protectedCount, 2);
  assert.equal(plan.localTelemetryHits, 3);
});

test('6. Direct cotizador entry, registration gate, lazy catalog/scanner, and Admin traffic section exist in UI', () => {
  const appCode = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appCode, /trackSilentEstadoVisitOnce/);
  assert.match(appCode, /const initialLandingView: ScreenId/);
  assert.match(appCode, /return 'trabajo';/);
  assert.match(appCode, /requestRegistrationForAction/);
  assert.match(appCode, /detectedEstado=\{detectedVisitorEstado\}/);
  assert.match(appCode, /parseAdminUrlShortcut/);

  const gateCode = fs.readFileSync(path.join(ROOT, 'src/components/UnifiedWorkshopGateModal.tsx'), 'utf8');
  assert.match(gateCode, /Registrarme y activar 3 días gratis/);
  assert.match(gateCode, /Detectado automáticamente/);

  const adminCode = fs.readFileSync(path.join(ROOT, 'src/components/AdminDashboardView.tsx'), 'utf8');
  assert.match(adminCode, /Tráfico Real por Estado \(Visitantes Automáticos\)/);
  assert.match(adminCode, /LazyAdminCatalogImporterTab/);

  const rulesCode = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  assert.match(rulesCode, /match \/visitas_por_estado\/\{estadoId\}/);
});
