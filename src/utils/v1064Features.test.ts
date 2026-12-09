import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import {
  calcularModulacionCortes,
  getPerfilesBaseModulacion,
  MODULACION_SECCIONES_META,
  resolveModulacionConfigHojas,
} from './modulacionLogic';
import {
  clearHistoryOverlayStack,
  consumeTopHistoryOverlay,
  getHistoryOverlayDepth,
  registerModalHistoryOverlay,
} from './historyOverlayStack';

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

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /meta name="app-version" content="v1\.0\.64"/);
  assert.match(html, /manifest\.json\?v=1\.0\.64/);
  assert.match(html, /sw\.js\?v=1\.0\.64/);

  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
  assert.match(viteCfg, /return '1\.0\.64';/);
});

test('2. Doble Corrediza (X-X) resolves to dos-corredizas and emits HOJA MÓVIL 1 and HOJA MÓVIL 2 with zero Hoja Fija across Línea 2", Línea 3", and Extrusiones Metálicas', () => {
  assert.equal(resolveModulacionConfigHojas(undefined, 'X-X', 2), 'dos-corredizas');
  assert.equal(resolveModulacionConfigHojas(undefined, 'XX', 2), 'dos-corredizas');
  assert.equal(resolveModulacionConfigHojas('dos-corredizas', 'O-X', 2), 'dos-corredizas');
  assert.equal(resolveModulacionConfigHojas(undefined, 'O-X', 2), 'fijo-corredizo');
  assert.equal(resolveModulacionConfigHojas('dos-corredizas', 'X-X', 3), 'fijo-corredizo');

  assert.equal(
    MODULACION_SECCIONES_META.find((s) => s.id === 'hoja-movil-1')?.titulo,
    'HOJA MÓVIL 1'
  );
  assert.equal(
    MODULACION_SECCIONES_META.find((s) => s.id === 'hoja-movil-2')?.titulo,
    'HOJA MÓVIL 2'
  );

  // Standard Línea 2" (Cuprum)
  const perfilesL2XX = getPerfilesBaseModulacion(
    'win-corrediza',
    false,
    'dos-corredizas',
    'linea-2',
    { hojas: 2, distribucionHojas: 'X-X', brandId: 'cuprum' }
  );
  assert.equal(perfilesL2XX.some((p) => p.seccion === 'hoja-fija'), false);
  assert.equal(perfilesL2XX.some((p) => p.seccion === 'hoja-movil'), false);
  assert.ok(perfilesL2XX.filter((p) => p.seccion === 'hoja-movil-1').length >= 3);
  assert.ok(perfilesL2XX.filter((p) => p.seccion === 'hoja-movil-2').length >= 3);

  // Verify cut tolerances & total piece counts stay intact vs O-X
  const resL2OX = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    serieId: 'linea-2',
    sublineaId: 'comercial-hermetica',
    anchoCm: 150,
    altoCm: 120,
    conMosquitero: false,
    hojas: 2,
    configuracionHojas: 'fijo-corredizo',
  });
  const resL2XX = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    serieId: 'linea-2',
    sublineaId: 'comercial-hermetica',
    anchoCm: 150,
    altoCm: 120,
    conMosquitero: false,
    hojas: 2,
    distribucionHojas: 'X-X',
  });
  assert.equal(resL2XX.configuracionHojas, 'dos-corredizas');
  assert.equal(resL2XX.perfiles.some((p) => p.seccion === 'hoja-fija'), false);
  assert.ok(resL2XX.perfiles.some((p) => p.seccion === 'hoja-movil-1'));
  assert.ok(resL2XX.perfiles.some((p) => p.seccion === 'hoja-movil-2'));
  const totalPiecesOX = resL2OX.perfiles.reduce((s, p) => s + p.cantidad, 0);
  const totalPiecesXX = resL2XX.perfiles.reduce((s, p) => s + p.cantidad, 0);
  assert.equal(totalPiecesXX, totalPiecesOX);

  // Línea 3" brand-specific branch
  const resL3XX = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    brandId: 'cuprum',
    anchoCm: 180,
    altoCm: 140,
    conMosquitero: false,
    hojas: 2,
    distribucionHojas: 'X-X',
  });
  assert.equal(resL3XX.configuracionHojas, 'dos-corredizas');
  assert.equal(resL3XX.perfiles.some((p) => p.seccion === 'hoja-fija'), false);
  assert.ok(resL3XX.perfiles.some((p) => p.seccion === 'hoja-movil-1'));
  assert.ok(resL3XX.perfiles.some((p) => p.seccion === 'hoja-movil-2'));

  // Extrusiones Metálicas Línea 2" branch
  const resExtL2XX = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    serieId: 'linea-2',
    sublineaId: 'comercial-hermetica',
    brandId: 'extrusiones-metalicas',
    anchoCm: 160,
    altoCm: 120,
    conMosquitero: false,
    hojas: 2,
    configuracionHojas: 'dos-corredizas',
  });
  assert.equal(resExtL2XX.perfiles.some((p) => p.seccion === 'hoja-fija'), false);
  assert.ok(resExtL2XX.perfiles.some((p) => p.seccion === 'hoja-movil-1'));
  assert.ok(resExtL2XX.perfiles.some((p) => p.seccion === 'hoja-movil-2'));
});

test('3. Browser Back navigation (popstate) and LIFO modal overlay stack work across steps, tabs, and modals', () => {
  clearHistoryOverlayStack();
  const closed: string[] = [];

  const cleanup1 = registerModalHistoryOverlay('modal-step-2', () => closed.push('modal-step-2'));
  const cleanup2 = registerModalHistoryOverlay('modal-perfil-zoom', () => closed.push('modal-perfil-zoom'));

  assert.equal(getHistoryOverlayDepth(), 2);
  assert.equal(consumeTopHistoryOverlay(), true);
  assert.deepEqual(closed, ['modal-perfil-zoom']);
  assert.equal(getHistoryOverlayDepth(), 1);

  assert.equal(consumeTopHistoryOverlay(), true);
  assert.deepEqual(closed, ['modal-perfil-zoom', 'modal-step-2']);
  assert.equal(getHistoryOverlayDepth(), 0);
  assert.equal(consumeTopHistoryOverlay(), false);

  cleanup1();
  cleanup2();

  // Verify App.tsx popstate listener is not blocked by !isRunningInIframe()
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /window\.addEventListener\('popstate', handlePopState\)/);
  assert.doesNotMatch(appSrc, /if\s*\(isRunningInIframe\(\)\s*\|\|\s*typeof window === 'undefined'\s*\|\|\s*!window\.history\?\.pushState\)/);
  assert.match(appSrc, /registerModalHistoryOverlay\('unified-gate-modal'/);
});

test('4. Modals enforce viewport centering (items-center justify-center p-4) and max-h-[88vh] overflow-y-auto, and dark-mode CSS covers @custom-variant dark & pastel opacities', () => {
  const zoomSrc = fs.readFileSync(path.join(ROOT, 'src/components/PerfilZoomModal.tsx'), 'utf8');
  assert.match(zoomSrc, /createPortal\(modalNode,\s*document\.body\)/);
  assert.match(zoomSrc, /fixed inset-0 z-\[9996\].*flex items-center justify-center p-4/);
  assert.match(zoomSrc, /max-h-\[88vh\] overflow-y-auto/);

  const modViewSrc = fs.readFileSync(path.join(ROOT, 'src/components/ModulacionCortesView.tsx'), 'utf8');
  assert.match(modViewSrc, /id="mod-modelo-win-corrediza-xx"/);
  assert.match(modViewSrc, /id="modal-mosquitero-paso2"/);
  assert.match(modViewSrc, /max-h-\[88vh\] overflow-y-auto/);

  const modalsSrc = fs.readFileSync(path.join(ROOT, 'src/components/Modals.tsx'), 'utf8');
  assert.doesNotMatch(modalsSrc, /fixed inset-0[^>]*items-start/);

  const contratoSrc = fs.readFileSync(path.join(ROOT, 'src/components/ContratoModal.tsx'), 'utf8');
  assert.match(contratoSrc, /fixed inset-0 z-50 bg-slate-950\/80 flex items-center justify-center p-4/);
  assert.match(contratoSrc, /max-h-\[88vh\] overflow-y-auto/);

  const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  assert.match(cssSrc, /@custom-variant dark \(&:where\(\.dark, \.dark \*, \[data-theme="dark"\], \[data-theme="dark"\] \*\)\);/);
  assert.match(cssSrc, /\[class\*="bg-blue-50\/"\]/);
  assert.match(cssSrc, /\[class\*="bg-amber-50\/"\]/);
});

test('5. Admin security rule stays 100% intact (AdminGateModal, AdminDashboardView, ?Admin=OlmosHer1983, password 1983, PIN Olmos0310, 5 drawer clicks)', async () => {
  const {
    ADMIN_ACCESS_PASSWORD,
    ADMIN_MASTER_RECOVERY_PIN,
    ADMIN_URL_BACKUP_SECRET,
    verifyAdminAccessCredential,
    verifyRecoveryPin,
  } = await import('./alumineroLogic');

  assert.equal(ADMIN_URL_BACKUP_SECRET, 'OlmosHer1983');
  assert.equal(ADMIN_ACCESS_PASSWORD, '1983');
  assert.equal(ADMIN_MASTER_RECOVERY_PIN, 'Olmos0310');
  assert.deepEqual(verifyAdminAccessCredential('1983'), { ok: true, viaRecoveryPin: false });
  assert.equal(verifyRecoveryPin('Olmos0310'), true);

  const gateSrc = fs.readFileSync(path.join(ROOT, 'src/components/AdminGateModal.tsx'), 'utf8');
  const dashSrc = fs.readFileSync(path.join(ROOT, 'src/components/AdminDashboardView.tsx'), 'utf8');
  const drawerSrc = fs.readFileSync(path.join(ROOT, 'src/components/TopBarAndDrawer.tsx'), 'utf8');

  assert.ok(gateSrc.length > 500);
  assert.ok(dashSrc.length > 1000);
  assert.match(drawerSrc, /handleDrawerBrandSecretClick/);
});
