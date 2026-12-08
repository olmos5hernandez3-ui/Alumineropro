import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION as SHARED_APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import { APP_VERSION, ADMIN_URL_BACKUP_SECRET } from './alumineroLogic';
import {
  buildUnifiedCatalogItems,
  canonicalizeProfileClaveForDedup,
  cleanOfficialProfileClaveDisplay,
  EXTRUSIONES_CANONICAL_BRAND_ID,
  filterGuidedCatalog,
  normalizeCatalogBrand,
  resolveRealCatalogCropForProfile,
  type CloudCatalogPerfilDoc,
} from './catalogFilterHelpers';
import { OFFICIAL_CATALOG_2026 } from './officialCatalog2026';
import { filterBrandLinePreviewItems } from './brandLineCatalogLogic';
import {
  aggregateModulacionJobs,
  calcularModulacionCortes,
  consolidateSectionCutRows,
} from './modulacionLogic';

const ROOT = process.cwd();
const REAL_CROP_7836 =
  'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
const REAL_CROP_CUPRUM =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('1. Single-source APP_VERSION (1.0.56) is synchronized across appVersion.ts, alumineroLogic.ts, TopBarAndDrawer, package.json, manifest.json, index.html, and sw.js with auto-update', () => {
  assert.equal(SHARED_APP_VERSION, '1.0.56');
  assert.equal(APP_VERSION, SHARED_APP_VERSION);
  assert.equal(APP_VERSION_LABEL, 'v1.0.56');

  const swContent = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(swContent, /const APP_VERSION = '1\.0\.56';/);
  assert.match(swContent, /self\.skipWaiting\(\)/);
  assert.match(swContent, /self\.clients\.claim\(\)/);
  assert.match(swContent, /caches\.delete\(key\)/);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version?: string };
  assert.equal(pkg.version, '1.0.56');

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8')) as { version?: string };
  assert.equal(manifest.version, '1.0.56');

  const htmlContent = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(htmlContent, /meta name="app-version" content="v1\.0\.56"/);
  assert.match(htmlContent, /manifest\.json\?v=1\.0\.56/);
  assert.match(htmlContent, /controllerchange/);

  const drawerContent = fs.readFileSync(path.join(ROOT, 'src/components/TopBarAndDrawer.tsx'), 'utf8');
  assert.match(drawerContent, /Aluminero Pro • v\{APP_VERSION\}/);

  const appContent = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appContent, /triggerAutoReload/);
  assert.match(appContent, /controllerchange/);
});

test('2. Admin Security Rule: AdminGateModal, AdminDashboardView, 5 secret drawer clicks, and ?Admin=OlmosHer1983 remain completely intact', () => {
  assert.equal(ADMIN_URL_BACKUP_SECRET, 'OlmosHer1983');
  assert.equal(fs.existsSync(path.join(ROOT, 'src/components/AdminGateModal.tsx')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'src/components/AdminDashboardView.tsx')), true);

  const drawerContent = fs.readFileSync(path.join(ROOT, 'src/components/TopBarAndDrawer.tsx'), 'utf8');
  assert.match(drawerContent, /id="btn-drawer-brand-secret"/);
  assert.match(drawerContent, /handleDrawerBrandSecretClick/);

  const appContent = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appContent, /parseAdminUrlShortcut/);
  assert.match(appContent, /AdminGateModal/);
  assert.match(appContent, /AdminDashboardView/);
});

test('3. Strict brand filtering & deduplication: Extrusiones Metálicas Serie 3" and Serie 2" never show Cuprum or duplicate Alumer 7836 / ALM-7836 cards', () => {
  // Multi-brand workshop strings resolve strictly to primary brand (never leaking Cuprum/Perfiletto into Extrusiones Metálicas)
  assert.equal(
    normalizeCatalogBrand('Panorama / Cuprum / Perfiletto / Indalum / Extrusiones Metálicas').brandId,
    'panorama-cuprum'
  );
  assert.equal(
    normalizeCatalogBrand('Perfiletto / Extrusiones Metálicas / Indalum').brandId,
    'perfiletto'
  );

  // Generic prefix stripping & canonicalization
  assert.equal(canonicalizeProfileClaveForDedup('Alumer 7836'), '7836');
  assert.equal(canonicalizeProfileClaveForDedup('ALM-7836'), '7836');
  assert.equal(canonicalizeProfileClaveForDedup('7836'), '7836');
  assert.equal(cleanOfficialProfileClaveDisplay('Alumer 7836'), '7836');
  assert.equal(cleanOfficialProfileClaveDisplay('ALM-7835-1V'), '7835-1V');

  const cloudPerfiles: CloudCatalogPerfilDoc[] = [
    {
      docId: 'extmet_7836',
      marca: 'Extrusiones Metálicas',
      clave: '7836',
      nombre: 'Cabezal Corrediza 3"',
      serie: 'Serie 3"',
      linea: 'Corrediza Serie 3"',
      recorteUrl: REAL_CROP_7836,
    },
    {
      docId: 'extmet_alumer_7836_dup',
      marca: 'EXTMET',
      clave: 'Alumer 7836',
      nombre: 'Cabezal Duplicado',
      serie: 'Serie 3"',
    },
    {
      docId: 'cuprum_67518',
      marca: 'Cuprum',
      clave: '67518',
      nombre: 'Cabezal Cuprum 2"',
      serie: 'Serie 2"',
      recorteUrl: REAL_CROP_CUPRUM,
    },
  ];

  const unified = buildUnifiedCatalogItems(OFFICIAL_CATALOG_2026, cloudPerfiles, []);

  // Strict brand filter: Extrusiones Metálicas -> Perfiles -> Serie 3"
  const extSerie3 = filterGuidedCatalog({
    items: unified,
    mainCategory: 'perfiles',
    brandId: EXTRUSIONES_CANONICAL_BRAND_ID,
    subfamilia: 'Serie 3"',
    globalQuery: '',
  });
  assert.ok(extSerie3.length > 0, 'Serie 3" debe tener perfiles de Extrusiones Metálicas');
  assert.ok(
    extSerie3.every((it) => it.brandId === EXTRUSIONES_CANONICAL_BRAND_ID),
    'Nunca deben aparecer perfiles de otra marca en Extrusiones Metálicas'
  );
  assert.equal(
    extSerie3.some((it) => /cuprum|panorama|perfiletto/i.test(`${it.clave} ${it.brandLabel}`)),
    false,
    'No debe filtrarse ningún perfil Cuprum/Perfiletto en Serie 3" de Extrusiones Metálicas'
  );

  // Only ONE card for 7836 in Extrusiones Metálicas, using official clave '7836' and the real PDF crop!
  const cards7836 = unified.filter(
    (it) =>
      it.brandId === EXTRUSIONES_CANONICAL_BRAND_ID &&
      it.mainCategory === 'perfiles' &&
      canonicalizeProfileClaveForDedup(it.clave) === '7836'
  );
  assert.equal(cards7836.length, 1, '7836 y Alumer 7836 deben unificarse en una sola tarjeta');
  assert.equal(cards7836[0].clave, '7836');
  assert.equal(cards7836[0].recorteUrl, REAL_CROP_7836);
  assert.equal(
    unified.some(
      (it) =>
        it.brandId === EXTRUSIONES_CANONICAL_BRAND_ID &&
        /^(?:alumer|alm-)/i.test(it.clave)
    ),
    false,
    'No deben existir claves genéricas Alumer/ALM- en Extrusiones Metálicas'
  );

  // Strict brand filter: Extrusiones Metálicas -> Perfiles -> Serie 2"
  const extSerie2 = filterGuidedCatalog({
    items: unified,
    mainCategory: 'perfiles',
    brandId: EXTRUSIONES_CANONICAL_BRAND_ID,
    subfamilia: 'Serie 2"',
    globalQuery: '',
  });
  assert.ok(
    extSerie2.every((it) => it.brandId === EXTRUSIONES_CANONICAL_BRAND_ID),
    'Serie 2" de Extrusiones Metálicas debe filtrar estrictamente por marca'
  );
  assert.equal(
    extSerie2.some((it) => /cuprum|panorama|67518/i.test(`${it.clave} ${it.nombre} ${it.brandLabel}`)),
    false,
    'Serie 2" de Extrusiones Metálicas NO debe mostrar perfiles de Cuprum'
  );

  // Real PDF crop image priority in cut list resolver (never cross-contaminating brands)
  const resolved7836 = resolveRealCatalogCropForProfile({
    perfilId: 'cabezal',
    codigo: 'ALM-7836',
    brandId: EXTRUSIONES_CANONICAL_BRAND_ID,
    cloudPerfiles,
  });
  assert.equal(resolved7836, REAL_CROP_7836);

  const noCrossBrandLeak = resolveRealCatalogCropForProfile({
    perfilId: 'nac2_cabezal_2401',
    codigo: '67518',
    brandId: EXTRUSIONES_CANONICAL_BRAND_ID,
    cloudPerfiles,
  });
  assert.equal(
    noCrossBrandLeak,
    undefined,
    'Un recorte de Cuprum NO debe mostrarse cuando la marca seleccionada es Extrusiones Metálicas'
  );

  // Brand-line preview strip also stays strictly scoped & deduplicated
  const preview = filterBrandLinePreviewItems({
    items: unified,
    brandId: EXTRUSIONES_CANONICAL_BRAND_ID,
    lineaOrLabel: '3',
  });
  assert.ok(preview.perfiles.every((p) => p.item.brandId === EXTRUSIONES_CANONICAL_BRAND_ID));
  const preview7836 = preview.perfiles.filter(
    (p) => canonicalizeProfileClaveForDedup(p.item.clave) === '7836'
  );
  assert.ok(preview7836.length <= 1);
});

test('4. Hoja Fija cut breakdown has ZERO duplicated rows (single window & multi-job identical windows)', () => {
  const single = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 120,
    altoCm: 100,
  });
  const hojaFijaSingle = single.perfiles.filter((r) => r.seccion === 'hoja-fija');
  assert.equal(hojaFijaSingle.length, 3, 'Hoja Fija O-X debe tener exactamente 3 filas (Zoclo, Cerco, Traslape)');
  assert.deepEqual(
    hojaFijaSingle.map((r) => r.perfilId),
    ['zoclo1v', 'cerco', 'traslape']
  );

  // Multi-job with two identical windows (same dimensions & color) must consolidate Hoja Fija rows instead of repeating Zoclo/Cerco/Traslape twice
  const multiIdentical = aggregateModulacionJobs([
    {
      id: 'w1',
      etiqueta: '#1 Sala · Corrediza (120×100)',
      modeloId: 'win-corrediza',
      conMosquitero: false,
      serieId: 'linea-3',
      sublineaId: 'comercial-hermetica',
      anchoCm: 120,
      altoCm: 100,
      cantidad: 1,
      vidrioLabel: 'Claro 6 mm',
      color: 'natural',
    },
    {
      id: 'w2',
      etiqueta: '#2 Recámara · Corrediza (120×100)',
      modeloId: 'win-corrediza',
      conMosquitero: false,
      serieId: 'linea-3',
      sublineaId: 'comercial-hermetica',
      anchoCm: 120,
      altoCm: 100,
      cantidad: 1,
      vidrioLabel: 'Claro 6 mm',
      color: 'natural',
    },
  ]);

  const consolidated = consolidateSectionCutRows(multiIdentical.perfilesConsolidados);
  const hojaFijaConsolidated = consolidated.filter((r) => r.seccion === 'hoja-fija');
  assert.equal(
    hojaFijaConsolidated.length,
    3,
    'Al consolidar dos ventanas idénticas, Hoja Fija debe mostrar exactamente 3 filas sin duplicar Zoclo/Cerco/Traslape'
  );
  assert.equal(hojaFijaConsolidated.find((r) => r.perfilId === 'zoclo1v')?.cantidad, 4);
  assert.equal(hojaFijaConsolidated.find((r) => r.perfilId === 'cerco')?.cantidad, 2);
  assert.equal(hojaFijaConsolidated.find((r) => r.perfilId === 'traslape')?.cantidad, 2);

  // Duplicate job IDs passed into aggregateModulacionJobs are also deduplicated safely
  const dupIdRes = aggregateModulacionJobs([
    {
      id: 'same-id',
      etiqueta: '#1 Ventana',
      modeloId: 'win-corrediza',
      conMosquitero: false,
      serieId: 'linea-3',
      sublineaId: 'comercial-hermetica',
      anchoCm: 120,
      altoCm: 100,
      cantidad: 1,
      vidrioLabel: 'Claro 6 mm',
    },
    {
      id: 'same-id',
      etiqueta: '#1 Ventana',
      modeloId: 'win-corrediza',
      conMosquitero: false,
      serieId: 'linea-3',
      sublineaId: 'comercial-hermetica',
      anchoCm: 120,
      altoCm: 100,
      cantidad: 1,
      vidrioLabel: 'Claro 6 mm',
    },
  ]);
  assert.equal(dupIdRes.totalTrabajos, 1);
  assert.equal(dupIdRes.perfilesConsolidados.filter((r) => r.seccion === 'hoja-fija').length, 3);
});
