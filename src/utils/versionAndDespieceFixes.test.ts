import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION as SHARED_APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import {
  APP_VERSION,
  ADMIN_URL_BACKUP_SECRET,
  calcularDespiece,
  getToleranciasDefaultParaLinea,
} from './alumineroLogic';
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
  getModulacionSeccionesMeta,
  getPerfilesBaseModulacion,
} from './modulacionLogic';
import { classifyDespieceRowToDiscountPerfil } from './discountRulesLogic';

const ROOT = process.cwd();
const REAL_CROP_7836 =
  'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
const REAL_CROP_CUPRUM =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('1. Single-source APP_VERSION (1.0.57) is synchronized across appVersion.ts, alumineroLogic.ts, TopBarAndDrawer, AdminDashboardView, package.json, manifest.json, index.html, and sw.js with auto-update', () => {
  assert.equal(SHARED_APP_VERSION, '1.0.57');
  assert.equal(APP_VERSION, SHARED_APP_VERSION);
  assert.equal(APP_VERSION_LABEL, 'v1.0.57');

  const swContent = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(swContent, /const APP_VERSION = '1\.0\.57';/);
  assert.match(swContent, /self\.skipWaiting\(\)/);
  assert.match(swContent, /self\.clients\.claim\(\)/);
  assert.match(swContent, /caches\.delete\(key\)/);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version?: string };
  assert.equal(pkg.version, '1.0.57');

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8')) as { version?: string };
  assert.equal(manifest.version, '1.0.57');

  const htmlContent = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(htmlContent, /meta name="app-version" content="v1\.0\.57"/);
  assert.match(htmlContent, /manifest\.json\?v=1\.0\.57/);
  assert.match(htmlContent, /sw\.js\?v=1\.0\.57/);
  assert.match(htmlContent, /controllerchange/);

  const drawerContent = fs.readFileSync(path.join(ROOT, 'src/components/TopBarAndDrawer.tsx'), 'utf8');
  assert.match(drawerContent, /Aluminero Pro • v\{APP_VERSION\}/);

  const adminContent = fs.readFileSync(path.join(ROOT, 'src/components/AdminDashboardView.tsx'), 'utf8');
  assert.match(adminContent, /APP_VERSION/);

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

test('5. MARCO vs CONTRAMARCO section headers: sliding windows use MARCO, doors/abatible/proyeccion keep CONTRAMARCO', () => {
  const slidingMeta = getModulacionSeccionesMeta('win-corrediza');
  assert.equal(slidingMeta[0].id, 'contramarco');
  assert.equal(slidingMeta[0].titulo, 'Marco');
  assert.equal(slidingMeta[0].subtitulo, 'Cabezal, jambas y riel perimetral del vano');

  const guillotinaMeta = getModulacionSeccionesMeta('win-guillotina');
  assert.equal(guillotinaMeta[0].titulo, 'Marco');
  assert.equal(guillotinaMeta[0].subtitulo, 'Cabezal, jambas y riel perimetral del vano');

  for (const modelId of ['door-batiente', 'door-corrediza', 'win-abatible', 'win-proyeccion', 'win-sifon'] as const) {
    const meta = getModulacionSeccionesMeta(modelId);
    assert.equal(meta[0].titulo, 'Contramarco', `${modelId} debe conservar el término Contramarco`);
  }
});

test('6. Ventana Corrediza Línea 3" MARCO uses real workshop profiles (7825 x1 horizontal, 7825 x2 verticales, 7857 x1 horizontal) and ZERO 7836 in MARCO', () => {
  const baseMarco = getPerfilesBaseModulacion('win-corrediza', false, 'fijo-corredizo', 'linea-3').filter(
    (p) => p.seccion === 'contramarco'
  );
  assert.equal(baseMarco.length, 3, 'El MARCO de Línea 3" debe tener exactamente 3 piezas base');
  assert.equal(
    baseMarco.some((p) => /7836/.test(`${p.codigo} ${p.nombre}`)),
    false,
    'El perfil 7836 NO debe aparecer en el MARCO de Ventana Corrediza Línea 3"'
  );

  assert.equal(baseMarco[0].codigo, '7825');
  assert.equal(baseMarco[0].perfilId, 'jamba');
  assert.equal(baseMarco[0].orientacion, 'horizontal');
  assert.equal(baseMarco[0].cantidadLabel, 'x1 horizontal');
  assert.equal(baseMarco[0].nombre, 'Jamba Superior / Cabezal de Marco');
  assert.equal(baseMarco[0].rol, 'Travesaño superior del marco perimetral');

  assert.equal(baseMarco[1].codigo, '7825');
  assert.equal(baseMarco[1].perfilId, 'jamba');
  assert.equal(baseMarco[1].orientacion, 'vertical');
  assert.equal(baseMarco[1].cantidadLabel, 'x2 verticales');
  assert.equal(baseMarco[1].nombre, 'Jamba');
  assert.equal(baseMarco[1].rol, 'Laterales verticales de guía y cierre del marco');

  assert.equal(baseMarco[2].codigo, '7857');
  assert.equal(baseMarco[2].perfilId, 'riel');
  assert.equal(baseMarco[2].orientacion, 'horizontal');
  assert.equal(baseMarco[2].cantidadLabel, 'x1 horizontal');
  assert.equal(baseMarco[2].nombre, 'Riel');
  assert.equal(baseMarco[2].rol, 'Pista inferior donde corren o asientan las hojas');

  // Calculated cuts in Modulación
  const calc = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 150,
    altoCm: 120,
  });
  const marcoRows = calc.perfiles.filter((r) => r.seccion === 'contramarco');
  assert.equal(marcoRows.length, 3);
  assert.equal(marcoRows.some((r) => /7836/.test(`${r.codigo} ${r.nombre}`)), false);
  assert.equal(marcoRows[0].codigo, '7825');
  assert.equal(marcoRows[0].orientacion, 'horizontal');
  assert.equal(marcoRows[0].cantidad, 1);
  assert.equal(marcoRows[0].medidaCm, 150);
  assert.equal(marcoRows[1].codigo, '7825');
  assert.equal(marcoRows[1].orientacion, 'vertical');
  assert.equal(marcoRows[1].cantidad, 2);
  assert.equal(marcoRows[2].codigo, '7857');
  assert.equal(marcoRows[2].orientacion, 'horizontal');
  assert.equal(marcoRows[2].cantidad, 1);
  assert.equal(marcoRows[2].medidaCm, 150);

  // Discount classification keeps horizontal Jamba Superior on cabezal width rule, vertical Jamba on jamba height rule
  assert.equal(
    classifyDespieceRowToDiscountPerfil('jamba', 'Jamba Superior / Cabezal de Marco (7825)', 'horizontal'),
    'cabezal'
  );
  assert.equal(classifyDespieceRowToDiscountPerfil('jamba', 'Jamba (7825)', 'vertical'), 'jamba');

  // Cotizador calcularDespiece also emits 7825/7825/7857 for Línea 3" Corrediza without 7836
  const despiece = calcularDespiece({
    linea: '3',
    apertura: 'corrediza',
    anchoCm: 150,
    altoCm: 120,
    cantidad: 1,
    vidrio: 'claro6',
    color: 'natural',
    hojas: 2,
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    tolerancias: getToleranciasDefaultParaLinea('3'),
  });
  assert.equal(
    despiece.perfiles.some((p) => /7836/.test(p.nombre)),
    false,
    'calcularDespiece de Ventana Corrediza Línea 3" no debe usar 7836 en el marco'
  );
  assert.ok(
    despiece.perfiles.some((p) => p.perfilId === 'jamba' && p.nombre.includes('Jamba Superior / Cabezal de Marco (7825)') && p.pzas === 1)
  );
  assert.ok(
    despiece.perfiles.some((p) => p.perfilId === 'jamba' && p.nombre === 'Jamba (7825)' && p.pzas === 2)
  );
  assert.ok(
    despiece.perfiles.some((p) => p.perfilId === 'riel' && p.nombre === 'Riel (7857)' && p.pzas === 1)
  );
});

test('7. Jamba (7825) Firestore lookup rejects Zoclo Puerta (7825) and prioritizes genuine Jamba (7825) / Riel (7857) crops by exact clave', () => {
  const REAL_CROP_ZOCLO_7825 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8AARAwMjDAGACwBAv8n0f0FAAAAAElFTkSuQmCC';
  const REAL_CROP_JAMBA_7825 =
    'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAQAcJaQAA3AA/v3AgAA=';
  const REAL_CROP_RIEL_7857 =
    'data:image/webp;base64,UklGRigAAABXRUJQVlA4IBwAAAAwAQCdASoCAAEAAQAcJaQAA3AA/vuUAAA=';

  // Scenario A: Firestore only has Serie 2" Zoclo Puerta with clave 7825 -> MUST NOT leak into Jamba (7825)
  const onlyZocloCloud: CloudCatalogPerfilDoc[] = [
    {
      docId: 'ext_zoclo_7825',
      marca: 'Extrusiones Metálicas',
      clave: '7825',
      nombre: 'Zoclo Puerta',
      serie: 'Corrediza Serie 2"',
      linea: 'Corrediza Serie 2"',
      recorteUrl: REAL_CROP_ZOCLO_7825,
    },
  ];
  assert.equal(
    resolveRealCatalogCropForProfile({
      perfilId: 'jamba',
      codigo: '7825',
      perfilNombre: 'Jamba Superior / Cabezal de Marco (7825)',
      linea: 'linea-3',
      cloudPerfiles: onlyZocloCloud,
    }),
    undefined,
    'Un recorte de Zoclo Puerta (7825) nunca debe vincularse a la Jamba (7825)'
  );

  // Scenario B: Firestore has BOTH Zoclo Puerta (7825) and real Jamba 3" (7825) + Riel (7857)
  const mixedCloud: CloudCatalogPerfilDoc[] = [
    ...onlyZocloCloud,
    {
      docId: 'ext_jamba_7825',
      marca: 'Extrusiones Metálicas',
      clave: '7825',
      nombre: 'Jamba 3"',
      serie: 'Corrediza Serie 3"',
      linea: 'Corrediza Serie 3"',
      recorteUrl: REAL_CROP_JAMBA_7825,
    },
    {
      docId: 'ext_riel_7857',
      marca: 'Extrusiones Metálicas',
      clave: '7857',
      nombre: 'Riel 3"',
      serie: 'Corrediza Serie 3"',
      linea: 'Corrediza Serie 3"',
      recorteUrl: REAL_CROP_RIEL_7857,
    },
  ];

  // Exact lookup from Modulación (codigo = '7825')
  assert.equal(
    resolveRealCatalogCropForProfile({
      perfilId: 'jamba',
      codigo: '7825',
      perfilNombre: 'Jamba Superior / Cabezal de Marco',
      linea: 'linea-3',
      cloudPerfiles: mixedCloud,
    }),
    REAL_CROP_JAMBA_7825
  );

  // Exact lookup from Cotizador / Hoja de Cotización where clave is embedded in parentheses
  assert.equal(
    resolveRealCatalogCropForProfile({
      perfilId: 'jamba',
      codigo: 'Jamba (7825)',
      perfilNombre: 'Jamba (7825)',
      linea: '3',
      cloudPerfiles: mixedCloud,
    }),
    REAL_CROP_JAMBA_7825
  );

  assert.equal(
    resolveRealCatalogCropForProfile({
      perfilId: 'riel',
      codigo: 'Riel (7857)',
      perfilNombre: 'Riel (7857)',
      linea: '3',
      cloudPerfiles: mixedCloud,
    }),
    REAL_CROP_RIEL_7857
  );

  // When requesting an actual Zoclo 7825 in Serie 2", it still resolves the Zoclo crop cleanly
  assert.equal(
    resolveRealCatalogCropForProfile({
      perfilId: 'zoclo',
      codigo: '7825',
      perfilNombre: 'Zoclo Puerta (7825)',
      linea: 'linea-2',
      cloudPerfiles: mixedCloud,
    }),
    REAL_CROP_ZOCLO_7825
  );
});

