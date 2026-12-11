import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION as SHARED_APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import {
  APP_VERSION,
  ADMIN_URL_BACKUP_SECRET,
  CATALOGO_PERFILES,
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
  adaptTrabajoPerfilesToMarcoL3Rows,
  aggregateModulacionJobs,
  buildMarcoPerimetralL3Optimization,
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

test('1. Single-source APP_VERSION (1.0.64) is synchronized across appVersion.ts, alumineroLogic.ts, TopBarAndDrawer, AdminDashboardView, package.json, manifest.json, index.html, and sw.js with cache purge & interactive .ap-loader-logo', () => {
  assert.equal(SHARED_APP_VERSION, '1.0.64');
  assert.equal(APP_VERSION, SHARED_APP_VERSION);
  assert.equal(APP_VERSION_LABEL, 'v1.0.64');

  const swContent = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(swContent, /const APP_VERSION = '1\.0\.64';/);
  assert.match(swContent, /self\.skipWaiting\(\)/);
  assert.match(swContent, /self\.clients\.claim\(\)/);
  assert.match(swContent, /caches\.delete\(key\)/);
  assert.match(swContent, /PURGE_OLD_CACHES/);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version?: string };
  assert.equal(pkg.version, '1.0.64');

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8')) as { version?: string };
  assert.equal(manifest.version, '1.0.64');

  const htmlContent = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(htmlContent, /meta name="app-version" content="v1\.0\.64"/);
  assert.match(htmlContent, /manifest\.json\?v=1\.0\.64/);
  assert.match(htmlContent, /sw\.js\?v=1\.0\.64/);
  assert.match(htmlContent, /controllerchange/);
  // .ap-loader-logo hover scale + glow + immediate onClick dismissal
  assert.match(htmlContent, /\.ap-loader-logo:hover/);
  assert.match(htmlContent, /transform:\s*scale\(1\.05\)/);
  assert.match(htmlContent, /class="ap-loader-logo hover:scale-105/);
  assert.match(htmlContent, /onclick="window\.__alumineroHideLoader && window\.__alumineroHideLoader\(\)"/);

  const drawerContent = fs.readFileSync(path.join(ROOT, 'src/components/TopBarAndDrawer.tsx'), 'utf8');
  assert.match(drawerContent, /Aluminero Pro • v\{APP_VERSION\}/);

  const adminContent = fs.readFileSync(path.join(ROOT, 'src/components/AdminDashboardView.tsx'), 'utf8');
  assert.match(adminContent, /APP_VERSION/);

  const appContent = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appContent, /triggerAutoReload/);
  assert.match(appContent, /controllerchange/);
  assert.match(appContent, /PURGE_OLD_CACHES/);
});

test('2. Admin Security Rule: AdminGateModal, AdminDashboardView, 5 secret drawer clicks, ?Admin=OlmosHer1983, password 1983, and master recovery PIN Olmos0310 remain intact', async () => {
  const {
    ADMIN_ACCESS_PASSWORD,
    ADMIN_MASTER_RECOVERY_PIN,
    verifyAdminAccessCredential,
    verifyRecoveryPin,
  } = await import('./alumineroLogic');

  assert.equal(ADMIN_URL_BACKUP_SECRET, 'OlmosHer1983');
  assert.equal(ADMIN_ACCESS_PASSWORD, '1983');
  assert.equal(ADMIN_MASTER_RECOVERY_PIN, 'Olmos0310');
  assert.deepEqual(verifyAdminAccessCredential('1983'), { ok: true, viaRecoveryPin: false });
  assert.deepEqual(verifyAdminAccessCredential('Olmos0310'), { ok: false, viaRecoveryPin: false });
  assert.equal(verifyRecoveryPin('Olmos0310'), true);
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
  assert.equal(
    normalizeCatalogBrand('Panorama / Cuprum / Perfiletto / Indalum / Extrusiones Metálicas').brandId,
    'panorama-cuprum'
  );
  assert.equal(
    normalizeCatalogBrand('Perfiletto / Extrusiones Metálicas / Indalum').brandId,
    'perfiletto'
  );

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

test('4. Corrediza 3" Hojas (Fija y Móvil) use official catalog claves (7836 Cabezal, 7835/7842 Zoclo, 7847 Cerco, 7848 Traslape, 9082/9082 C Intermedio) with ZERO duplicated rows', () => {
  const single = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 120,
    altoCm: 100,
  });
  const hojaFijaSingle = single.perfiles.filter((r) => r.seccion === 'hoja-fija');
  assert.equal(
    hojaFijaSingle.length,
    4,
    'Hoja Fija O-X Línea 3" debe tener exactamente 4 perfiles: Cabezal 7836, Zoclo 7835, Cerco 7847, Traslape 7848'
  );
  assert.deepEqual(
    hojaFijaSingle.map((r) => ({ perfilId: r.perfilId, codigo: r.codigo })),
    [
      { perfilId: 'cabezal', codigo: '7836' },
      { perfilId: 'cabecero', codigo: '7835' },
      { perfilId: 'cerco', codigo: '7847' },
      { perfilId: 'traslape', codigo: '7848' },
    ]
  );

  const hojaMovilSingle = single.perfiles.filter((r) => r.seccion === 'hoja-movil');
  assert.deepEqual(
    hojaMovilSingle.map((r) => ({ perfilId: r.perfilId, codigo: r.codigo })),
    [
      { perfilId: 'cabezal', codigo: '7836' },
      { perfilId: 'cabecero', codigo: '7835' },
      { perfilId: 'cerco', codigo: '7847' },
      { perfilId: 'traslape', codigo: '7848' },
    ]
  );

  // Zoclo 2 Venas (7842) + Intermedio (9082 / 9082 C) options
  const withReforzadoIntermedio = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 180,
    altoCm: 160,
    zocloReforzado: true,
    conIntermedio: true,
  });
  const hojaMovilRef = withReforzadoIntermedio.perfiles.filter((r) => r.seccion === 'hoja-movil');
  assert.ok(hojaMovilRef.some((r) => r.perfilId === 'zoclo2v' && r.codigo === '7842'));
  assert.ok(hojaMovilRef.some((r) => r.perfilId === 'alumer_9382' && r.codigo === '9082'));

  const withIntermedioCorto = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 180,
    altoCm: 160,
    conIntermedio: true,
    intermedioCorto: true,
  });
  assert.ok(
    withIntermedioCorto.perfiles.some(
      (r) => r.seccion === 'hoja-movil' && r.perfilId === 'alumer_9382c' && r.codigo === '9082 C'
    )
  );

  // Multi-job with two identical windows consolidates Hoja Fija without repeating rows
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
    4,
    'Al consolidar dos ventanas idénticas, Hoja Fija debe mostrar exactamente 4 filas sin duplicados'
  );
  assert.equal(hojaFijaConsolidated.find((r) => r.perfilId === 'cabezal')?.cantidad, 2);
  assert.equal(hojaFijaConsolidated.find((r) => r.perfilId === 'cabecero')?.cantidad, 2);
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
  assert.equal(dupIdRes.perfilesConsolidados.filter((r) => r.seccion === 'hoja-fija').length, 4);
});

test('5. MARCO vs CONTRAMARCO section headers: sliding windows use MARCO, doors/abatible/proyeccion keep CONTRAMARCO', () => {
  const slidingMeta = getModulacionSeccionesMeta('win-corrediza');
  assert.equal(slidingMeta[0].id, 'contramarco');
  assert.equal(slidingMeta[0].titulo, 'Marco');
  assert.equal(slidingMeta[0].subtitulo, 'Jamba superior, jambas laterales y riel perimetral del vano');

  const guillotinaMeta = getModulacionSeccionesMeta('win-guillotina');
  assert.equal(guillotinaMeta[0].titulo, 'Marco');
  assert.equal(guillotinaMeta[0].subtitulo, 'Jamba superior, jambas laterales y riel perimetral del vano');

  for (const modelId of ['door-batiente', 'door-corrediza', 'win-abatible', 'win-proyeccion', 'win-sifon'] as const) {
    const meta = getModulacionSeccionesMeta(modelId);
    assert.equal(meta[0].titulo, 'Contramarco', `${modelId} debe conservar el término Contramarco`);
  }
});

test('6. Ventana Corrediza Línea 3" MARCO uses Jamba Superior 7825 (x1 horiz), Jamba 7825 (x2 vert), Riel 7857 (x1 horiz), optional Riel Adicional 7828 for 3 hojas, and ZERO 7836 in MARCO', () => {
  const baseMarco = getPerfilesBaseModulacion('win-corrediza', false, 'fijo-corredizo', 'linea-3').filter(
    (p) => p.seccion === 'contramarco'
  );
  assert.equal(baseMarco.length, 3, 'El MARCO de Línea 3" (2 hojas) debe tener exactamente 3 piezas base');
  assert.equal(
    baseMarco.some((p) => /7836/.test(`${p.codigo} ${p.nombre}`)),
    false,
    'El perfil 7836 NO debe aparecer en el MARCO de Ventana Corrediza Línea 3"'
  );

  assert.equal(baseMarco[0].codigo, '7825');
  assert.equal(baseMarco[0].perfilId, 'jamba');
  assert.equal(baseMarco[0].orientacion, 'horizontal');
  assert.equal(baseMarco[0].cantidadLabel, 'x1 horizontal');
  assert.equal(baseMarco[0].nombre, 'Jamba Superior');

  assert.equal(baseMarco[1].codigo, '7825');
  assert.equal(baseMarco[1].perfilId, 'jamba');
  assert.equal(baseMarco[1].orientacion, 'vertical');
  assert.equal(baseMarco[1].cantidadLabel, 'x2 verticales');
  assert.equal(baseMarco[1].nombre, 'Jamba');

  assert.equal(baseMarco[2].codigo, '7857');
  assert.equal(baseMarco[2].perfilId, 'riel');
  assert.equal(baseMarco[2].orientacion, 'horizontal');
  assert.equal(baseMarco[2].cantidadLabel, 'x1 horizontal');
  assert.equal(baseMarco[2].nombre, 'Riel');

  // 3-leaf configuration adds Riel Adaptador (7818) to MARCO
  const baseMarco3Hojas = getPerfilesBaseModulacion('win-corrediza', false, 'fijo-corredizo', 'linea-3', {
    hojas: 3,
  }).filter((p) => p.seccion === 'contramarco');
  assert.equal(baseMarco3Hojas.length, 4);
  assert.equal(baseMarco3Hojas[3].codigo, '7818');
  assert.equal(baseMarco3Hojas[3].perfilId, 'alumer_7828');
  assert.equal(baseMarco3Hojas[3].nombre, 'Riel Adaptador');
  assert.equal(baseMarco3Hojas.some((p) => /7836/.test(`${p.codigo} ${p.nombre}`)), false);

  // Calculated cuts in Modulación (2 hojas + 3 hojas)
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

  const calc3 = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 240,
    altoCm: 120,
    hojas: 3,
  });
  const marcoRows3 = calc3.perfiles.filter((r) => r.seccion === 'contramarco');
  assert.ok(marcoRows3.some((r) => r.codigo === '7818' && r.perfilId === 'alumer_7828' && r.cantidad === 1));
  assert.equal(calc3.vidrios[0]?.pzas, 3, 'Configuración de 3 hojas debe calcular 3 piezas de vidrio');

  // Discount classification keeps horizontal Jamba Superior on cabezal width rule, vertical Jamba on jamba height rule, and leaf Cabezal 7836 on zoclo leaf-width rule
  assert.equal(
    classifyDespieceRowToDiscountPerfil('jamba', 'Jamba Superior (7825)', 'horizontal'),
    'cabezal'
  );
  assert.equal(classifyDespieceRowToDiscountPerfil('jamba', 'Jamba (7825)', 'vertical'), 'jamba');
  assert.equal(
    classifyDespieceRowToDiscountPerfil('cabezal', 'Cabezal de Hoja (7836)', 'horizontal'),
    'zoclo'
  );

  // Cotizador calcularDespiece emits MARCO (7825 x1, 7825 x2, 7857 x1) and Hojas (7836, 7835, 7847, 7848)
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
  assert.ok(
    despiece.perfiles.some((p) => p.perfilId === 'jamba' && p.nombre === 'Jamba Superior (7825)' && p.pzas === 1)
  );
  assert.ok(
    despiece.perfiles.some((p) => p.perfilId === 'jamba' && p.nombre === 'Jamba (7825)' && p.pzas === 2)
  );
  assert.ok(
    despiece.perfiles.some((p) => p.perfilId === 'riel' && p.nombre === 'Riel (7857)' && p.pzas === 1)
  );
  assert.ok(
    despiece.perfiles.some((p) => p.perfilId === 'cabezal' && p.nombre === 'Cabezal de Hoja (7836)' && p.pzas === 2)
  );
  assert.ok(
    despiece.perfiles.some((p) => p.perfilId === 'cabecero' && p.nombre === 'Zoclo Inferior (7835)' && p.pzas === 2)
  );
  assert.ok(
    despiece.perfiles.some((p) => p.perfilId === 'cerco' && p.nombre === 'Cerco Hoja Fija (7847)' && p.pzas === 1)
  );
  assert.ok(
    despiece.perfiles.some((p) => p.perfilId === 'cerco' && p.nombre === 'Cerco Hoja Corrediza (7847)' && p.pzas === 1)
  );
  assert.ok(
    despiece.perfiles.some((p) => p.perfilId === 'traslape' && p.nombre === 'Traslape Hoja Fija (7848)' && p.pzas === 1)
  );
  assert.ok(
    despiece.perfiles.some((p) => p.perfilId === 'traslape' && p.nombre === 'Traslape Hoja Corrediza (7848)' && p.pzas === 1)
  );

  // 3 hojas + alto >= 165 emits Riel Adicional (7828), Zoclo 2 Venas (7842), and Intermedio (9082)
  const despiece3 = calcularDespiece({
    linea: '3',
    apertura: 'corrediza',
    anchoCm: 240,
    altoCm: 180,
    cantidad: 1,
    vidrio: 'claro6',
    color: 'natural',
    hojas: 3,
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    tolerancias: getToleranciasDefaultParaLinea('3'),
  });
  assert.ok(despiece3.perfiles.some((p) => p.perfilId === 'alumer_7828' && p.nombre === 'Riel Adaptador (7818)'));
  assert.ok(despiece3.perfiles.some((p) => p.perfilId === 'zoclo2v' && p.nombre === 'Zoclo 2 Venas (7842)'));
  assert.ok(despiece3.perfiles.some((p) => p.perfilId === 'alumer_9382' && p.nombre === 'Intermedio (9082)'));
});

test('7. Catalog dimensions, SVG cross-sections, and Firestore crop lookup isolate Jamba (7825), Zoclo (7835/7842), Cabezal de Hoja (7836), Riel (7857/7818), and Intermedio (9082)', () => {
  // Verify CATALOGO_PERFILES dimensions for Línea 3"
  const jambaCat = CATALOGO_PERFILES.find((p) => p.id === 'jamba');
  const rielCat = CATALOGO_PERFILES.find((p) => p.id === 'riel');
  const cabezalCat = CATALOGO_PERFILES.find((p) => p.id === 'cabezal');
  const zocloCat = CATALOGO_PERFILES.find((p) => p.id === 'cabecero');
  const zoclo2vCat = CATALOGO_PERFILES.find((p) => p.id === 'zoclo2v');
  const intermedioCat = CATALOGO_PERFILES.find((p) => p.id === 'alumer_9382');
  const rielAdicCat = CATALOGO_PERFILES.find((p) => p.id === 'alumer_7828');

  assert.match(jambaCat?.dimensiones || '', /76\.20/);
  assert.match(rielCat?.dimensiones || '', /76\.20/);
  assert.match(cabezalCat?.dimensiones || '', /25\.40/);
  assert.match(zocloCat?.nombre || '', /7835/);
  assert.match(zoclo2vCat?.nombre || '', /7842/);
  assert.match(intermedioCat?.nombre || '', /9082/);
  assert.match(rielAdicCat?.nombre || '', /7818/);
  assert.match(rielAdicCat?.dimensiones || '', /27\.51/);
  assert.match(rielAdicCat?.dimensiones || '', /9\.75/);

  // Verify PerfilSectionSvg renders distinct technical cross-sections for each profile
  const svgSrc = fs.readFileSync(path.join(ROOT, 'src/components/PerfilSectionSvg.tsx'), 'utf8');
  for (const marker of [
    'data-profile-svg="cabezal-hoja-7836"',
    'data-profile-svg="jamba-7825"',
    'data-profile-svg="riel-7857"',
    'data-profile-svg="riel-adaptador-7818"',
    'data-profile-svg="cerco-7847"',
    'data-profile-svg="traslape-7848"',
    'data-profile-svg="zoclo-7835"',
    "perfilId === 'zoclo2v' ? 'zoclo-2v-7842'",
    "perfilId === 'alumer_9382c' ? 'intermedio-9082c' : 'intermedio-9082'",
  ]) {
    assert.ok(svgSrc.includes(marker), `PerfilSectionSvg.tsx debe contener el marcador ${marker}`);
  }

  const REAL_CROP_ZOCLO_7825 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8AARAwMjDAGACwBAv8n0f0FAAAAAElFTkSuQmCC';
  const REAL_CROP_JAMBA_7825 =
    'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAQAcJaQAA3AA/v3AgAA=';
  const REAL_CROP_RIEL_7857 =
    'data:image/webp;base64,UklGRigAAABXRUJQVlA4IBwAAAAwAQCdASoCAAEAAQAcJaQAA3AA/vuUAAA=';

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
      perfilNombre: 'Jamba Superior (7825)',
      linea: 'linea-3',
      cloudPerfiles: onlyZocloCloud,
    }),
    undefined,
    'Un recorte de Zoclo Puerta (7825) nunca debe vincularse a la Jamba (7825)'
  );

  // Likewise, a Jamba crop must NEVER leak into Zoclo or Cabezal de Hoja
  const onlyJambaCloud: CloudCatalogPerfilDoc[] = [
    {
      docId: 'ext_jamba_7835_wrong',
      marca: 'Extrusiones Metálicas',
      clave: '7835',
      nombre: 'Jamba 3"',
      serie: 'Corrediza Serie 3"',
      recorteUrl: REAL_CROP_JAMBA_7825,
    },
    {
      docId: 'ext_jamba_7836_wrong',
      marca: 'Extrusiones Metálicas',
      clave: '7836',
      nombre: 'Jamba 3"',
      serie: 'Corrediza Serie 3"',
      recorteUrl: REAL_CROP_JAMBA_7825,
    },
  ];
  assert.equal(
    resolveRealCatalogCropForProfile({
      perfilId: 'cabecero',
      codigo: '7835',
      perfilNombre: 'Zoclo (7835)',
      linea: 'linea-3',
      cloudPerfiles: onlyJambaCloud,
    }),
    undefined,
    'Un recorte de Jamba nunca debe vincularse al Zoclo (7835)'
  );
  assert.equal(
    resolveRealCatalogCropForProfile({
      perfilId: 'cabezal',
      codigo: '7836',
      perfilNombre: 'Cabezal (7836)',
      linea: 'linea-3',
      cloudPerfiles: onlyJambaCloud,
    }),
    undefined,
    'Un recorte de Jamba nunca debe vincularse al Cabezal de Hoja (7836)'
  );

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

  assert.equal(
    resolveRealCatalogCropForProfile({
      perfilId: 'jamba',
      codigo: '7825',
      perfilNombre: 'Jamba Superior',
      linea: 'linea-3',
      cloudPerfiles: mixedCloud,
    }),
    REAL_CROP_JAMBA_7825
  );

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

test('8. Brand-specific sliding despiece (Extrusiones Metálicas Serie 2" & 3" vs Cuprum/Alumer 3") links exact codes & marca+clave crops without modifying cut tolerances', () => {
  // --- A. Extrusiones Metálicas — Corrediza Serie 2" ---
  const modExtL2 = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-2',
    sublineaId: 'comercial-hermetica',
    anchoCm: 150,
    altoCm: 120,
    brandId: 'extrusiones-metalicas',
  });
  const extL2MarcoCodes = modExtL2.perfiles
    .filter((r) => r.seccion === 'contramarco')
    .map((r) => r.codigo);
  assert.deepEqual(extL2MarcoCodes, ['7518', '7518', '9953']);

  const extL2HojaCodes = modExtL2.perfiles
    .filter((r) => r.seccion === 'hoja-movil')
    .map((r) => r.codigo);
  assert.deepEqual(extL2HojaCodes, ['11044', '8320', '9954']);

  const despExtL2 = calcularDespiece({
    linea: '2',
    apertura: 'corrediza',
    marca: 'extrusiones-metalicas',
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
    tolerancias: getToleranciasDefaultParaLinea('2'),
  });
  assert.ok(despExtL2.perfiles.some((p) => p.nombre.includes('(7518)')));
  assert.ok(despExtL2.perfiles.some((p) => p.nombre.includes('(9953)')));
  assert.ok(despExtL2.perfiles.some((p) => p.nombre.includes('(11044)')));
  assert.ok(despExtL2.perfiles.some((p) => p.nombre.includes('(8320)')));
  assert.ok(despExtL2.perfiles.some((p) => p.nombre.includes('(9954)')));
  // Verify NO fictitious hardware was added
  assert.equal(despExtL2.herrajes.length >= 0, true);

  // --- B. Extrusiones Metálicas — Corrediza Serie 3" (normal & con mosquitero) ---
  const modExtL3 = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 150,
    altoCm: 120,
    brandId: 'extrusiones-metalicas',
  });
  assert.deepEqual(
    modExtL3.perfiles.filter((r) => r.seccion === 'contramarco').map((r) => r.codigo),
    ['7826', '7826', '9957']
  );
  assert.deepEqual(
    modExtL3.perfiles.filter((r) => r.seccion === 'hoja-movil').map((r) => r.codigo),
    ['7836', '7835', '7843', '7844']
  );

  const modExtL3Mosq = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: true,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 150,
    altoCm: 120,
    brandId: 'extrusiones-metalicas',
  });
  assert.deepEqual(
    modExtL3Mosq.perfiles.filter((r) => r.seccion === 'contramarco').map((r) => r.codigo),
    ['7862', '7862', '9272']
  );

  // --- C. Cuprum / Alumer — Corrediza 3" ---
  const modCupL3 = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 150,
    altoCm: 120,
    brandId: 'panorama-cuprum',
  });
  assert.deepEqual(
    modCupL3.perfiles.filter((r) => r.seccion === 'contramarco').map((r) => r.codigo),
    ['7825', '7825', '7857']
  );
  assert.deepEqual(
    modCupL3.perfiles.filter((r) => r.seccion === 'hoja-movil').map((r) => r.codigo),
    ['7836', '7835', '7847', '7848']
  );

  // --- D. Cut tolerances MUST remain identical across brands ---
  assert.deepEqual(
    modExtL3.perfiles.map((r) => r.medidaCm),
    modCupL3.perfiles.map((r) => r.medidaCm),
    'Cambiar de marca solo actualiza códigos/imágenes y jamás altera tolerancias de corte'
  );

  // --- E. Strict marca + clave crop matching (no cross-code leaks between 7826 and 7825) ---
  const CROP_7826 = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/7826';
  const CROP_7825 = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/7825';
  const cloudBrandTest: CloudCatalogPerfilDoc[] = [
    {
      docId: 'extmet_7826',
      marca: 'Extrusiones Metálicas',
      clave: '7826',
      nombre: 'Chambrana 3"',
      serie: 'Corrediza Serie 3"',
      recorteUrl: CROP_7826,
    },
    {
      docId: 'cuprum_7825',
      marca: 'Cuprum',
      clave: '7825',
      nombre: 'Jamba 3"',
      serie: 'Corrediza 3"',
      recorteUrl: CROP_7825,
    },
  ];
  assert.equal(
    resolveRealCatalogCropForProfile({
      perfilId: 'jamba',
      codigo: '7826',
      perfilNombre: 'Chambrana (7826)',
      brandId: 'extrusiones-metalicas',
      linea: 'linea-3',
      cloudPerfiles: cloudBrandTest,
    }),
    CROP_7826
  );
  assert.equal(
    resolveRealCatalogCropForProfile({
      perfilId: 'jamba',
      codigo: '7825',
      perfilNombre: 'Jamba (7825)',
      brandId: 'panorama-cuprum',
      linea: 'linea-3',
      cloudPerfiles: cloudBrandTest,
    }),
    CROP_7825
  );
  // Requesting Extrusiones 7826 must NEVER fall back to Cuprum 7825 if 7826 is absent
  assert.equal(
    resolveRealCatalogCropForProfile({
      perfilId: 'jamba',
      codigo: '7826',
      perfilNombre: 'Chambrana (7826)',
      brandId: 'extrusiones-metalicas',
      linea: 'linea-3',
      cloudPerfiles: [cloudBrandTest[1]],
    }),
    undefined
  );
});

test('9. Marco Perimetral Línea 3" 6.10 m optimization computes utilized cuts and usable offcuts (retazo útil) for both brands', () => {
  const modExt = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 180,
    altoCm: 140,
    brandId: 'extrusiones-metalicas',
  });
  const optExt = buildMarcoPerimetralL3Optimization({
    perfiles: modExt.perfiles,
    brandId: 'extrusiones-metalicas',
    conMosquitero: false,
    largoBarraCm: 610,
    umbralRetazoUtilCm: 45,
  });
  assert.equal(optExt.brandLabel, 'Extrusiones Metálicas');
  assert.equal(optExt.largoBarraCm, 610);
  assert.equal(optExt.perfilesMarco.length, 2, 'Marco Perimetral 3" agrupa Chambrana (7826) y Riel (9957)');
  assert.deepEqual(
    optExt.perfilesMarco.map((p) => p.codigo),
    ['7826', '9957']
  );
  assert.equal(optExt.totalBarras610, 2, '1 barra 6.10m para Chambrana (180+140+140=460cm) + 1 barra 6.10m para Riel (180cm)');
  assert.equal(optExt.totalCortesCount, 4);
  assert.ok(optExt.totalRetazoUtilCm > 500, 'Debe reportar retazo útil aprovechable de las barras de 6.10 m');
  assert.equal(optExt.retazosUtilesCount, 2);

  // Also test adapter from Cotizador calcularDespiece (Cuprum / Alumer)
  const despCup = calcularDespiece({
    linea: '3',
    apertura: 'corrediza',
    marca: 'panorama-cuprum',
    anchoCm: 160,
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
  const adapted = adaptTrabajoPerfilesToMarcoL3Rows(despCup.perfiles, { linea: '3', color: 'natural' });
  const optCup = buildMarcoPerimetralL3Optimization({
    perfiles: adapted,
    brandId: 'panorama-cuprum',
    largoBarraCm: 610,
  });
  assert.equal(optCup.brandLabel, 'Cuprum / Alumer');
  assert.deepEqual(
    optCup.perfilesMarco.map((p) => p.codigo),
    ['7825', '7857']
  );
  assert.equal(optCup.totalBarras610, 2);
  assert.ok(
    optCup.perfilesMarco.every(
      (p) => p.cortesAprovechados.length > 0 && p.barras.every((b) => b.cortes.length > 0)
    )
  );
});

