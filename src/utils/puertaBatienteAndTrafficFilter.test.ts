import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  APP_VERSION,
  APP_VERSION_HISTORY,
  APP_VERSION_SHORT,
  CATALOGO_PERFILES,
  LINEAS_CONFIG,
  calcularDespiece,
} from './alumineroLogic';
import {
  EXTRUSIONES_METALICAS_NACIONAL_ITEMS,
  PUERTA_BATIENTE_SERIE_3_CLAVES,
  PUERTA_BATIENTE_SERIE_3_PERFILES,
  PUERTA_BATIENTE_SERIE_3_SERIE_LABEL,
} from './extrusionesNacionalData';
import { filterBrandLinePreviewItems } from './brandLineCatalogLogic';
import { cloudPerfilDocToUnifiedItem } from './catalogFilterHelpers';
import {
  buildPartidaFromModulacion,
  calcularModulacionCortes,
  getModulacionSeccionesMeta,
  getPerfilesBaseModulacion,
  optimizarTramos1D,
} from './modulacionLogic';
import {
  buildEstadoTrafficSummaryWithFilter,
  classifyVisitSource,
  isBotOrCrawlerUserAgent,
  isProductionVisitOrigin,
  isTestOrPreviewHostname,
} from './estadoVisitTracker';

test('Versión 89 (v1.0.89 / v89) sincronizada en constantes, manifiesto PWA, sw.js, index.html, package.json y vite.config.ts', () => {
  assert.equal(APP_VERSION, '1.0.89');
  assert.equal(APP_VERSION_SHORT, 'v89');
  assert.equal(APP_VERSION_HISTORY[0]?.version, '1.0.89');
  assert.equal(APP_VERSION_HISTORY[0]?.shortLabel, 'v89');

  const root = process.cwd();
  const swJs = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  const manifestJson = JSON.parse(fs.readFileSync(path.join(root, 'public/manifest.json'), 'utf8'));
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const viteConfig = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');

  assert.match(swJs, /APP_VERSION\s*=\s*['"]1\.0\.89['"]/);
  assert.equal(manifestJson.version, '1.0.89');
  assert.match(indexHtml, /name="app-version"\s+content="v1\.0\.89"/);
  assert.match(indexHtml, /aluminero-pro-v1\.0\.89/);
  assert.match(indexHtml, /\/sw\.js\?v=1\.0\.89/);
  assert.equal(packageJson.version, '1.0.89');
  assert.match(viteConfig, /'1\.0\.89'/);
});

test('Catálogo Serie Puerta Nacional Estándar usa 8550 Batiente con venas (más 8570 y 5844) y perfiles de hoja reales', () => {
  const seriePuertaItems = EXTRUSIONES_METALICAS_NACIONAL_ITEMS.filter(
    (item) => item.linea === 'Serie Puerta (Línea Nacional)'
  );
  assert.ok(seriePuertaItems.length > 0, 'Debe existir Serie Puerta (Línea Nacional) en el catálogo');
  const claves = seriePuertaItems.map((p) => p.clave);
  assert.ok(claves.includes('8550'), 'Debe incluir 8550 Batiente con venas');
  assert.ok(claves.includes('8570'), 'Debe incluir 8570 Batiente');
  assert.ok(claves.includes('5844'), 'Debe incluir 5844 Batiente');
  assert.ok(claves.includes('9204'), 'Debe incluir 9204 Cerco Chapa');
  assert.ok(claves.includes('9207'), 'Debe incluir 9207 Cabezal');
  assert.ok(claves.includes('9187'), 'Debe incluir 9187 Zoclo');
  assert.ok(claves.includes('9183'), 'Debe incluir 9183 Intermedio');
  assert.ok(claves.includes('6370'), 'Debe incluir 6370 Junquillo');

  const p8550 = seriePuertaItems.find((p) => p.clave === '8550');
  assert.ok(p8550);
  assert.match(p8550.nombre, /batiente con venas/i);
  assert.doesNotMatch(p8550.nombre, /jamba/i);

  // CATALOGO_PERFILES también debe contener las claves de Puerta Nacional y Serie 3"
  const byId = new Map(CATALOGO_PERFILES.map((p) => [p.id, p]));
  assert.match(byId.get('alumer_8550')?.codigoRef || '', /^8550\b/);
  assert.match(byId.get('alumer_8570')?.codigoRef || '', /^8570\b/);
  assert.match(byId.get('alumer_5844')?.codigoRef || '', /^5844\b/);
  assert.match(byId.get('alumer_9204')?.codigoRef || '', /^9204\b/);
  assert.match(byId.get('alumer_9207')?.codigoRef || '', /^9207\b/);
  assert.match(byId.get('alumer_9187')?.codigoRef || '', /^9187\b/);
  assert.match(byId.get('alumer_9183')?.codigoRef || '', /^9183\b/);
  assert.match(byId.get('alumer_6370')?.codigoRef || '', /^6370\b/);
  assert.match(byId.get('alumer_9236')?.codigoRef || '', /^9236\b/);
  assert.match(byId.get('zoclo2v')?.codigoRef || '', /^7842\b/);
  assert.match(byId.get('alumer_9382')?.codigoRef || '', /^9082\b/);

  // Reclasificación automática si en Firestore viene mal etiquetada como Jamba en Serie Puerta Nacional
  const fixed = cloudPerfilDocToUnifiedItem({
    docId: 'bad-jamba-puerta',
    clave: '7825',
    nombre: 'Jamba Puerta Nacional',
    serie: 'Serie Puerta (Línea Nacional)',
    marca: 'Alumer',
  });
  assert.ok(fixed, 'Debe convertir el perfil de nube correctamente');
  assert.equal(fixed.clave, '8550');
  assert.match(fixed.nombre, /batiente con venas/i);
  assert.equal(fixed.workshopPerfilId, 'alumer_8550');
});

test('Línea y Serie → Puerta Batiente Nacional Serie 3" usa EXCLUSIVAMENTE 8550, 9236, 7842 y 9082 con medidas oficiales (6.10 m)', () => {
  const expectedClaves = ['8550', '9236', '7842', '9082'];
  const forbiddenSliding = new Set(['7835', '7836', '7843', '7844', '9081', '7825', '9957', '7847', '7848']);

  assert.deepEqual([...PUERTA_BATIENTE_SERIE_3_CLAVES], expectedClaves);
  assert.equal(PUERTA_BATIENTE_SERIE_3_PERFILES.length, 4);
  assert.deepEqual(
    PUERTA_BATIENTE_SERIE_3_PERFILES.map((p) => p.clave),
    expectedClaves
  );

  // Dimensiones reales exactas en pulgadas y milímetros + 6.10 m
  const byClave = new Map(PUERTA_BATIENTE_SERIE_3_PERFILES.map((p) => [p.clave, p]));
  assert.equal(byClave.get('8550')?.dimensionesIn, '1.670" × 1.000"');
  assert.equal(byClave.get('8550')?.dimensionesMm, '42.42 × 25.40 mm');
  assert.equal(byClave.get('9236')?.dimensionesIn, '2.157" × 1.072"');
  assert.equal(byClave.get('9236')?.dimensionesMm, '54.79 × 27.23 mm');
  assert.equal(byClave.get('7842')?.dimensionesIn, '3.000" × 1.000"');
  assert.equal(byClave.get('7842')?.dimensionesMm, '76.20 × 25.40 mm');
  assert.equal(byClave.get('9082')?.dimensionesIn, '1.415" × 1.000"');
  assert.equal(byClave.get('9082')?.dimensionesMm, '35.94 × 25.40 mm');
  assert.ok(PUERTA_BATIENTE_SERIE_3_PERFILES.every((p) => p.largoTramo === '6.10 m'));

  // Catálogo unificado de Extrusiones Metálicas
  const s3Catalog = EXTRUSIONES_METALICAS_NACIONAL_ITEMS.filter(
    (item) => item.linea === PUERTA_BATIENTE_SERIE_3_SERIE_LABEL
  );
  assert.deepEqual(
    s3Catalog.map((item) => item.clave),
    expectedClaves
  );
  for (const item of s3Catalog) {
    assert.ok(!forbiddenSliding.has(item.clave), `Perfil corredizo prohibido en catálogo Serie 3": ${item.clave}`);
  }

  // BrandLineCatalogPreviewStrip helper (`puerta-batiente-serie-3`)
  const unifiedMockItems = EXTRUSIONES_METALICAS_NACIONAL_ITEMS.map((item) => ({
    id: `em-${item.clave}-${item.linea}`,
    clave: item.clave,
    nombre: item.nombre,
    brandId: 'extrusiones-metalicas',
    brandLabel: 'Extrusiones Metálicas',
    mainCategory: 'perfiles' as const,
    tipo: 'perfil' as const,
    subfamilia: item.linea,
    subcategoria: item.linea,
    descripcion: item.uso || '',
    medida: item.dimensions || '',
    searchText: `${item.clave} ${item.nombre} ${item.linea}`.toLowerCase(),
  }));
  const previewResult = filterBrandLinePreviewItems({
    items: unifiedMockItems as any,
    brandId: 'extrusiones-metalicas',
    lineaOrLabel: 'puerta-batiente-serie-3',
    maxPerfiles: 12,
  });
  assert.deepEqual(
    previewResult.perfiles.map((entry) => entry.item.clave),
    expectedClaves
  );
});

test('Puerta Batiente Estándar (Paso 4 y Paso 5) NO usa perfiles corredizos (7836/7825/9957/7847/7848) y usa Serie Puerta Nacional', () => {
  const forbiddenCodes = new Set(['7836', '7825', '9957', '7847', '7848']);
  const base = getPerfilesBaseModulacion('door-batiente', false, 'fijo-corredizo', 'linea-3');
  for (const row of base) {
    assert.ok(
      !forbiddenCodes.has(row.codigo),
      `Perfil corredizo prohibido encontrado en Paso 4: ${row.codigo} (${row.nombre})`
    );
  }

  const calc = calcularModulacionCortes({
    modeloId: 'door-batiente',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 95,
    altoCm: 215,
  });

  const secciones = getModulacionSeccionesMeta('door-batiente');
  const marcoMeta = secciones.find((s) => s.id === 'contramarco');
  assert.ok(marcoMeta);
  assert.match(marcoMeta.subtitulo, /sin riel inferior/i);

  const codes = calc.perfiles.map((p) => p.codigo);
  for (const c of codes) {
    assert.ok(!forbiddenCodes.has(c), `Perfil corredizo prohibido en Paso 5: ${c}`);
  }

  // Marco: exactamente 3 piezas de 8550 (1 cabezal + 2 laterales, sin riel inferior)
  const marcoRows = calc.perfiles.filter((p) => p.seccion === 'contramarco');
  const totalMarcoPiezas = marcoRows.reduce((acc, r) => acc + r.cantidad, 0);
  assert.equal(totalMarcoPiezas, 3, 'El marco batiente debe llevar exactamente 3 piezas (sin riel inferior)');
  assert.ok(marcoRows.every((r) => r.codigo === '8550' && r.perfilId === 'alumer_8550'));

  // Hoja estándar Serie Puerta Nacional: 9204 (2V), 9207 (1H), 9187 (1H), 9183 (1H), 6370 (2V + 2H)
  const cerco = calc.perfiles.find((p) => p.codigo === '9204');
  const cabezal = calc.perfiles.find((p) => p.codigo === '9207');
  const zoclo = calc.perfiles.find((p) => p.codigo === '9187');
  const intermedio = calc.perfiles.find((p) => p.codigo === '9183');
  const junquillos = calc.perfiles.filter((p) => p.codigo === '6370');
  assert.equal(cerco?.cantidad, 2);
  assert.equal(cabezal?.cantidad, 1);
  assert.equal(zoclo?.cantidad, 1);
  assert.equal(intermedio?.cantidad, 1);
  assert.equal(junquillos.reduce((acc, r) => acc + r.cantidad, 0), 4);

  // Optimización de tramos 6.10 m intacta y funcional
  const opt = optimizarTramos1D({ perfiles: calc.perfiles });
  assert.ok(opt.tramos610Totales >= 1, 'Debe calcular tramos 6.10 m correctamente');
  assert.equal(opt.largoBarraCm, 610);
});

test('Puerta Batiente Nacional Serie 3" usa exclusivamente 8550, 9236, 7842 y 9082 automático en puertas seccionadas (Modulación y Cotizador)', () => {
  const forbiddenSliding = new Set(['7835', '7836', '7843', '7844', '9081', '7825', '9957', '7847', '7848']);

  // 1) Paso 4 base (sin división): solo 8550, 9236, 7842
  const baseSinDiv = getPerfilesBaseModulacion('door-batiente', false, 'fijo-corredizo', 'linea-3', {
    puertaBatienteVariante: 'serie-3',
    conIntermedioPuerta: false,
  });
  assert.deepEqual(
    new Set(baseSinDiv.map((r) => r.codigo)),
    new Set(['8550', '9236', '7842'])
  );

  // 2) Paso 4 base (con división): agrega 9082
  const baseConDiv = getPerfilesBaseModulacion('door-batiente', false, 'fijo-corredizo', 'linea-3', {
    puertaBatienteVariante: 'serie-3',
    conIntermedioPuerta: true,
    puertaDivisionOrientacion: 'horizontal',
  });
  assert.deepEqual(
    new Set(baseConDiv.map((r) => r.codigo)),
    new Set(['8550', '9236', '7842', '9082'])
  );

  // 3) Paso 5 sin división: exclusivamente 8550 (3 pzas), 9236 (2 pzas), 7842 (2 pzas)
  const calcS3SinDiv = calcularModulacionCortes({
    modeloId: 'door-batiente',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 95,
    altoCm: 215,
    puertaBatienteVariante: 'serie-3',
    puertaBatienteMarcoClave: '8570', // debe forzarse a 8550 en Serie 3"
    conIntermedioPuerta: false,
  });
  assert.deepEqual(new Set(calcS3SinDiv.perfiles.map((p) => p.codigo)), new Set(['8550', '9236', '7842']));
  assert.equal(
    calcS3SinDiv.perfiles.filter((p) => p.codigo === '8550').reduce((acc, r) => acc + r.cantidad, 0),
    3
  );
  assert.equal(calcS3SinDiv.perfiles.find((p) => p.codigo === '9236')?.cantidad, 2);
  assert.equal(calcS3SinDiv.perfiles.find((p) => p.codigo === '7842')?.cantidad, 2);

  // 4) Paso 5 con división horizontal: agrega 9082 automático con medida horizontal (hojaH)
  const calcS3Horiz = calcularModulacionCortes({
    modeloId: 'door-batiente',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 95,
    altoCm: 215,
    puertaBatienteVariante: 'serie-3',
    conIntermedioPuerta: true,
    puertaDivisionOrientacion: 'horizontal',
  });
  assert.deepEqual(new Set(calcS3Horiz.perfiles.map((p) => p.codigo)), new Set(['8550', '9236', '7842', '9082']));
  const p9082H = calcS3Horiz.perfiles.find((p) => p.codigo === '9082');
  const p7842H = calcS3Horiz.perfiles.find((p) => p.codigo === '7842');
  assert.ok(p9082H && p7842H);
  assert.equal(p9082H.cantidad, 1);
  assert.equal(p9082H.medidaCm, p7842H.medidaCm, 'División horizontal 9082 debe coincidir con claro horizontal de hoja');

  // 5) Paso 5 con división vertical: agrega 9082 automático con medida vertical (hojaV - 15.2 cm)
  const calcS3Vert = calcularModulacionCortes({
    modeloId: 'door-batiente',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 95,
    altoCm: 215,
    puertaBatienteVariante: 'serie-3',
    conIntermedioPuerta: true,
    puertaDivisionOrientacion: 'vertical',
  });
  const p9082V = calcS3Vert.perfiles.find((p) => p.codigo === '9082');
  const p9236V = calcS3Vert.perfiles.find((p) => p.codigo === '9236');
  assert.ok(p9082V && p9236V);
  assert.equal(p9082V.cantidad, 1);
  assert.equal(
    Number(p9082V.medidaCm.toFixed(1)),
    Number((p9236V.medidaCm - 15.2).toFixed(1)),
    'División vertical 9082 debe descontar cabezal y zoclo 7842 (2 x 7.6 cm = 15.2 cm)'
  );

  // Optimización de tramos 6.10 m funciona con los 4 perfiles Serie 3"
  const optS3 = optimizarTramos1D({ perfiles: calcS3Horiz.perfiles });
  assert.equal(optS3.largoBarraCm, 610);
  assert.ok(optS3.tramos610Totales >= 2);
  assert.ok(optS3.grupos.every((g) => ['8550', '9236', '7842', '9082'].includes(g.codigo)));

  // Partida generada desde Modulación conserva los 4 perfiles reales y la orientación
  const partida = buildPartidaFromModulacion(calcS3Vert, {});
  assert.equal(partida.linea, 'puerta-abatible');
  assert.equal(partida.puertaBatienteVariante, 'serie-3');
  assert.equal(partida.puertaDivisionOrientacion, 'vertical');
  assert.ok(partida.despiece?.perfiles.some((p) => p.codigo === '9082'));

  // Cotizador principal (`calcularDespiece`)
  const basePuertaParams = {
    linea: 'puerta-abatible' as const,
    anchoCm: 95,
    altoCm: 215,
    color: 'natural' as const,
    vidrio: 'claro6' as const,
    hojas: 1,
    apertura: 'abatible' as const,
    sentidoPuerta: 'izq' as const,
    puertaIntermedio: true,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['puerta-abatible'].toleranciasDefault,
  };

  // Estándar intacto (8550 + 9204, 9207, 9187, 9183, 6370)
  const despNac = calcularDespiece({
    ...basePuertaParams,
    puertaBatienteVariante: 'puerta-nacional',
    puertaBatienteMarcoClave: '8550',
  });
  const despNacCodes = new Set(despNac.perfiles.map((p) => p.codigo));
  assert.ok(despNacCodes.has('8550'));
  assert.ok(despNacCodes.has('9204'));
  assert.ok(despNacCodes.has('9207'));
  assert.ok(despNacCodes.has('9187'));
  assert.ok(despNacCodes.has('9183'));
  assert.ok(despNacCodes.has('6370'));
  assert.ok(!despNacCodes.has('7825'));
  assert.ok(!despNacCodes.has('7847'));

  // Serie 3" seccionada (con intermedio horizontal): exclusivamente 8550, 9236, 7842, 9082
  const despS3Seccionada = calcularDespiece({
    ...basePuertaParams,
    puertaBatienteVariante: 'serie-3',
    puertaBatienteMarcoClave: '8570', // debe forzarse a 8550
    puertaIntermedio: true,
    puertaDivisionOrientacion: 'horizontal',
  });
  const despS3Codes = new Set(despS3Seccionada.perfiles.map((p) => p.codigo));
  assert.deepEqual(despS3Codes, new Set(['8550', '9236', '7842', '9082']));
  for (const c of despS3Codes) {
    assert.ok(!forbiddenSliding.has(c), `Perfil prohibido en Cotizador Serie 3": ${c}`);
  }

  // Serie 3" mixta_duela sin toggle explícito también activa 9082 automáticamente
  const despS3Mixta = calcularDespiece({
    ...basePuertaParams,
    puertaBatienteVariante: 'serie-3',
    puertaIntermedio: false,
    puertaRellenoModo: 'mixta_duela',
    puertaDivisionOrientacion: 'vertical',
  });
  assert.deepEqual(new Set(despS3Mixta.perfiles.map((p) => p.codigo)), new Set(['8550', '9236', '7842', '9082']));

  // Serie 3" sin seccionar (100% vidrio, sin intermedio): omite 9082
  const despS3Lisa = calcularDespiece({
    ...basePuertaParams,
    puertaBatienteVariante: 'serie-3',
    puertaIntermedio: false,
    puertaRellenoModo: 'vidrio',
  });
  assert.deepEqual(new Set(despS3Lisa.perfiles.map((p) => p.codigo)), new Set(['8550', '9236', '7842']));
});

test('Filtro de Tráfico Real excluye localhost, 127.0.0.1, google/web.app previews, bots y dispositivo Admin', () => {
  // Entornos de prueba / preview
  assert.equal(isTestOrPreviewHostname('localhost'), true);
  assert.equal(isTestOrPreviewHostname('127.0.0.1'), true);
  assert.equal(isTestOrPreviewHostname('preview-123.googleusercontent.com'), true);
  assert.equal(isTestOrPreviewHostname('aistudio.google.com'), true);
  assert.equal(isTestOrPreviewHostname('aluminero-test.web.app'), true);
  assert.equal(isTestOrPreviewHostname('alumineropro.pages.dev'), false);
  assert.equal(isProductionVisitOrigin('alumineropro.pages.dev'), true);
  assert.equal(isProductionVisitOrigin('localhost'), false);

  // Bots / crawlers
  assert.equal(isBotOrCrawlerUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'), true);
  assert.equal(isBotOrCrawlerUserAgent('Mozilla/5.0 HeadlessChrome/120.0.0.0'), true);
  assert.equal(
    isBotOrCrawlerUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
    ),
    false
  );

  // Clasificación combinada
  assert.deepEqual(
    classifyVisitSource({
      hostname: 'alumineropro.pages.dev',
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/124.0 Mobile Safari/537.36',
      isAdminDevice: false,
      isAdminAuth: false,
    }),
    { kind: 'real', reason: 'produccion' }
  );

  assert.deepEqual(
    classifyVisitSource({
      hostname: 'alumineropro.pages.dev',
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/124.0 Mobile Safari/537.36',
      isAdminDevice: true,
      isAdminAuth: false,
    }),
    { kind: 'prueba_admin', reason: 'dispositivo_admin' }
  );

  assert.deepEqual(
    classifyVisitSource({
      hostname: 'localhost',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/124.0',
      isAdminDevice: false,
      isAdminAuth: false,
    }),
    { kind: 'prueba_admin', reason: 'entorno_prueba' }
  );

  // Resumen Visitas Reales vs. Visitas de Prueba/Admin con toggle ON y OFF
  const reales = [
    { estadoId: 'jalisco', estado: 'Jalisco', visitas: 12, ultimaVisita: 1000 },
    { estadoId: 'nuevo_leon', estado: 'Nuevo León', visitas: 8, ultimaVisita: 900 },
  ];
  const pruebaAdmin = [
    { estadoId: 'morelos', estado: 'Morelos', visitas: 25, ultimaVisita: 2000 },
    { estadoId: 'jalisco', estado: 'Jalisco', visitas: 3, ultimaVisita: 1500 },
  ];

  const onlyReal = buildEstadoTrafficSummaryWithFilter(reales, pruebaAdmin, true);
  assert.equal(onlyReal.totalVisitas, 20);
  assert.equal(onlyReal.totalVisitasReales, 20);
  assert.equal(onlyReal.totalVisitasPruebaAdmin, 28);
  assert.equal(onlyReal.rows.length, 2);
  assert.equal(onlyReal.rows[0].estado, 'Jalisco');
  assert.ok(!onlyReal.rows.some((r) => r.estado === 'Morelos'));

  const combined = buildEstadoTrafficSummaryWithFilter(reales, pruebaAdmin, false);
  assert.equal(combined.totalVisitas, 48);
  assert.equal(combined.totalVisitasReales, 20);
  assert.equal(combined.totalVisitasPruebaAdmin, 28);
  assert.equal(combined.rows[0].estado, 'Morelos');
  assert.equal(combined.rows[0].visitas, 25);
  assert.equal(combined.rows[1].estado, 'Jalisco');
  assert.equal(combined.rows[1].visitas, 15);
  assert.equal(combined.rows[1].visitasReales, 12);
  assert.equal(combined.rows[1].visitasPruebaAdmin, 3);
});
