import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CATALOGO_PERFILES,
  LINEAS_CONFIG,
  calcularDespiece,
} from './alumineroLogic';
import { EXTRUSIONES_METALICAS_NACIONAL_ITEMS } from './extrusionesNacionalData';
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

test('Catálogo Serie Puerta Nacional usa 8550 Batiente con venas (más 8570 y 5844) y perfiles de hoja reales', () => {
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

test('Puerta Batiente (Paso 4 y Paso 5) NO usa perfiles corredizos (7836/7825/9957/7847/7848) y usa Serie Puerta Nacional', () => {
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

test('Puerta Batiente Variante Serie 3" usa Marco 8550 (3 pzas) + 9236 Cerco Chapa + 7842 Zoclo Puerta (Modulación y Cotizador)', () => {
  const calcS3 = calcularModulacionCortes({
    modeloId: 'door-batiente',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 95,
    altoCm: 215,
    puertaBatienteVariante: 'serie-3',
    puertaBatienteMarcoClave: '8550',
  });

  const codes = new Set(calcS3.perfiles.map((p) => p.codigo));
  assert.deepEqual(codes, new Set(['8550', '9236', '7842']));
  assert.equal(
    calcS3.perfiles.filter((p) => p.codigo === '8550').reduce((acc, r) => acc + r.cantidad, 0),
    3
  );
  assert.equal(calcS3.perfiles.find((p) => p.codigo === '9236')?.cantidad, 2);
  assert.equal(calcS3.perfiles.find((p) => p.codigo === '7842')?.cantidad, 2);

  // Partida generada desde Modulación conserva los perfiles reales
  const partida = buildPartidaFromModulacion(calcS3, {});
  assert.equal(partida.linea, 'puerta-abatible');
  assert.equal(partida.puertaBatienteVariante, 'serie-3');
  assert.ok(partida.despiece?.perfiles.some((p) => p.codigo === '9236'));
  assert.ok(partida.despiece?.perfiles.some((p) => p.codigo === '7842'));

  // Cotizador principal (`calcularDespiece`) para ambas variantes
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

  const despS3 = calcularDespiece({
    ...basePuertaParams,
    puertaBatienteVariante: 'serie-3',
    puertaBatienteMarcoClave: '8570',
  });
  const despS3Codes = new Set(despS3.perfiles.map((p) => p.codigo));
  assert.ok(despS3Codes.has('8570'));
  assert.ok(despS3Codes.has('9236'));
  assert.ok(despS3Codes.has('7842'));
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
