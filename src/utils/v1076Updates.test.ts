import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_VERSION,
  APP_VERSION_LABEL,
  CATALOGO_PERFILES,
  LINEAS_CONFIG,
  PLANS,
} from './alumineroLogic';
import {
  aggregateModulacionJobs,
  buildPartidasFromModulacionSelection,
  calcularModulacionCortes,
  calculateTotalAluminioMetros,
  consolidateSectionCutRows,
  MODULACION_SERIES,
  optimizarPartidasTramos1D,
  optimizarTramos1D,
} from './modulacionLogic';
import { resolveLineaFromLevantamiento } from './levantamientoLogic';

const ROOT = process.cwd();

test('v1.0.76 Req 3: Serie 4600 Monumental (XX) exact 100 x 100 cm test case and catalog registration', () => {
  const serie = MODULACION_SERIES.find((s) => s.id === 'serie-4600');
  assert.ok(serie, 'Serie 4600 Monumental debe estar registrada en MODULACION_SERIES');
  assert.ok(serie.nombre.includes('4600'));

  // Perfiles 4601, 64622 y 64620 presentes en el catálogo maestro
  assert.ok(CATALOGO_PERFILES.some((p) => p.id === 's4600_marco_4601'));
  assert.ok(CATALOGO_PERFILES.some((p) => p.id === 's4600_hoja_64622'));
  assert.ok(CATALOGO_PERFILES.some((p) => p.id === 's4600_tapa_64620'));

  // Caso de prueba exacto: 100 x 100 cm (independiente de la sublínea seleccionada)
  for (const sublineaId of [
    'economica-hermetica',
    'comercial-hermetica',
    'gran-vista-hermetica',
  ] as const) {
    const calc = calcularModulacionCortes({
      modeloId: 'win-corrediza',
      conMosquitero: false,
      serieId: 'serie-4600',
      sublineaId,
      anchoCm: 100,
      altoCm: 100,
    });

    assert.equal(calc.hojas, 2);
    assert.equal(calc.configuracionHojas, 'dos-corredizas');
    assert.equal(calc.distribucionHojas, 'X-X');

    const marcoV = calc.perfiles.find((p) => p.id === 's4600_marco_v');
    const marcoH = calc.perfiles.find((p) => p.id === 's4600_marco_h');
    const hojaV = calc.perfiles.find((p) => p.id === 's4600_hoja_v');
    const hojaH = calc.perfiles.find((p) => p.id === 's4600_hoja_h');
    const tapaCentral = calc.perfiles.find((p) => p.id === 's4600_tapa_central');

    assert.ok(marcoV && marcoH && hojaV && hojaH && tapaCentral);

    // Marco vertical (Clave 4601): 2 pzas, 45°, A = 100 cm
    assert.equal(marcoV.codigo, '4601');
    assert.equal(marcoV.cantidad, 2);
    assert.equal(marcoV.angulo, '45°');
    assert.equal(marcoV.medidaCm, 100);

    // Marco horizontal (Clave 4601): 2 pzas, 45°, B = 100 cm
    assert.equal(marcoH.codigo, '4601');
    assert.equal(marcoH.cantidad, 2);
    assert.equal(marcoH.angulo, '45°');
    assert.equal(marcoH.medidaCm, 100);

    // Total Marco 4601 = 4 piezas de 100 cm
    const marcoTotalPzas = calc.perfiles
      .filter((p) => p.codigo === '4601')
      .reduce((acc, p) => acc + p.cantidad, 0);
    assert.equal(marcoTotalPzas, 4);

    // Hoja vertical (Clave 64622): 4 pzas, 45°, A - 7 = 93 cm
    assert.equal(hojaV.codigo, '64622');
    assert.equal(hojaV.cantidad, 4);
    assert.equal(hojaV.angulo, '45°');
    assert.equal(hojaV.medidaCm, 93);

    // Hoja horizontal (Clave 64622): 4 pzas, 45°, B / 2 = 50 cm
    assert.equal(hojaH.codigo, '64622');
    assert.equal(hojaH.cantidad, 4);
    assert.equal(hojaH.angulo, '45°');
    assert.equal(hojaH.medidaCm, 50);

    // Tapa central (Clave 64620): 2 pzas, 90°, A - 7.3 = 92.7 cm
    assert.equal(tapaCentral.codigo, '64620');
    assert.equal(tapaCentral.cantidad, 2);
    assert.equal(tapaCentral.angulo, '90°');
    assert.equal(tapaCentral.medidaCm, 92.7);

    // Cristal: 2 pzas, corte recto, Alto = A - 17.6 = 82.4 cm, Ancho = (B / 2) - 10.6 = 39.4 cm
    assert.equal(calc.vidrios.length, 1);
    assert.equal(calc.vidrios[0].pzas, 2);
    assert.equal(calc.vidrios[0].altoCm, 82.4);
    assert.equal(calc.vidrios[0].anchoCm, 39.4);

    // Total lineal exacto: (400 + 372 + 200 + 185.4) cm = 1157.4 cm = 11.57 m
    assert.equal(calc.totalAluminioM, 11.57);
    assert.equal(calculateTotalAluminioMetros(calc.perfiles), 11.57);

    // Optimización 1D: 3 grupos (4601, 64622, 64620) => 3 tramos de 6.10 m y 11.57 m exactos
    const opt = optimizarTramos1D({
      perfiles: calc.perfiles,
      lineaCompatible: 'europea',
      colorCompatible: 'negro',
      kerfCm: 0.35,
    });
    assert.equal(opt.grupos.length, 3);
    assert.equal(opt.tramos610Totales, 3);
    assert.equal(opt.metrosCortesTotales, calc.totalAluminioM);
  }

  // Verificación con medidas asimétricas: B = 240 cm, A = 180 cm
  const asym = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'serie-4600',
    sublineaId: 'economica-hermetica',
    anchoCm: 240,
    altoCm: 180,
  });
  assert.equal(asym.perfiles.find((p) => p.id === 's4600_marco_v')?.medidaCm, 180);
  assert.equal(asym.perfiles.find((p) => p.id === 's4600_marco_h')?.medidaCm, 240);
  assert.equal(asym.perfiles.find((p) => p.id === 's4600_hoja_v')?.medidaCm, 173);
  assert.equal(asym.perfiles.find((p) => p.id === 's4600_hoja_h')?.medidaCm, 120);
  assert.equal(asym.perfiles.find((p) => p.id === 's4600_tapa_central')?.medidaCm, 172.7);
  assert.equal(asym.vidrios[0].altoCm, 162.4);
  assert.equal(asym.vidrios[0].anchoCm, 109.4);

  // Mapeo desde Levantamiento
  const levResolved = resolveLineaFromLevantamiento({
    id: 'test-lev-4600',
    tipo: 'Ventana Corrediza',
    area: 'Sala',
    anchoCm: 100,
    altoCm: 100,
    cant: 1,
    lineaPerfil: 'Serie 4600 Monumental',
    notas: '',
    foto: '',
  });
  assert.equal(levResolved.linea, 'europea');
  assert.equal(levResolved.serieMod, 'serie-4600');
});

test('v1.0.76 Req 2: Multi-job total linear meters, 1D bar optimization, and Hoja export sync 100%', () => {
  const agg = aggregateModulacionJobs([
    {
      id: 'job-1',
      etiqueta: '#1 Sala · Corrediza 3" (120×100)',
      modeloId: 'win-corrediza',
      conMosquitero: false,
      serieId: 'linea-3',
      sublineaId: 'economica-hermetica',
      anchoCm: 120,
      altoCm: 100,
      cantidad: 2,
      color: 'natural',
    },
    {
      id: 'job-2',
      etiqueta: '#2 Recámara · Corrediza 3" (150×120)',
      modeloId: 'win-corrediza',
      conMosquitero: false,
      serieId: 'linea-3',
      sublineaId: 'economica-hermetica',
      anchoCm: 150,
      altoCm: 120,
      cantidad: 1,
      color: 'negro',
    },
    {
      id: 'job-3',
      etiqueta: '#3 Terraza · Serie 4600 XX (100×100)',
      modeloId: 'win-corrediza',
      conMosquitero: false,
      serieId: 'serie-4600',
      sublineaId: 'economica-hermetica',
      anchoCm: 100,
      altoCm: 100,
      cantidad: 2,
      color: 'negro',
    },
  ]);

  assert.equal(agg.totalTrabajos, 3);
  assert.equal(agg.totalPiezas, 5);

  // Total lineal consolidado debe sumar TODOS los trabajos (jamás solo el trabajo #1)
  const job1OnlyM = agg.items[0].calculo.totalAluminioM;
  assert.ok(agg.totalAluminioM > job1OnlyM * 3, 'El total lineal multi-trabajo debe superar al trabajo #1');

  const exactFromConsolidated = calculateTotalAluminioMetros(agg.perfilesConsolidados);
  assert.equal(agg.totalAluminioM, exactFromConsolidated);

  // Checklist consolidado preserva exactamente el total lineal
  const consolidatedChecklist = consolidateSectionCutRows(agg.perfilesConsolidados);
  assert.equal(calculateTotalAluminioMetros(consolidatedChecklist), exactFromConsolidated);

  // Optimización 1D directa sobre todos los cortes consolidados
  const optDirect = optimizarTramos1D({
    perfiles: agg.perfilesConsolidados,
    kerfCm: 0.35,
  });
  assert.equal(
    optDirect.metrosCortesTotales,
    exactFromConsolidated,
    'Total lineal de Optimización 1D debe coincidir al 100% con el despiece completo'
  );

  // Debe separar por clave y por color (ej. Línea 3" Natural vs Línea 3" Negro, y 4601/64622/64620 Negro)
  assert.ok(
    optDirect.grupos.some((g) => g.linea === '3' && g.color === 'natural'),
    'Debe haber grupos de Línea 3" color natural'
  );
  assert.ok(
    optDirect.grupos.some((g) => g.linea === '3' && g.color === 'negro'),
    'Debe haber grupos de Línea 3" color negro separados de natural'
  );
  assert.ok(
    optDirect.grupos.some((g) => g.codigo === '4601' && g.color === 'negro'),
    'Debe incluir grupo para Marco 4601 de Serie 4600'
  );
  assert.ok(
    optDirect.grupos.some((g) => g.codigo === '64622' && g.color === 'negro'),
    'Debe incluir grupo para Hoja 64622 de Serie 4600'
  );
  assert.ok(
    optDirect.grupos.some((g) => g.codigo === '64620' && g.color === 'negro'),
    'Debe incluir grupo para Tapa central 64620 de Serie 4600'
  );

  // Envío a Hoja de Cotización genera TODAS las partidas (no solo la #1) y la optimización en Hoja coincide 100%
  const partidas = buildPartidasFromModulacionSelection({
    calculoPrincipal: agg.items[0].calculo,
    multiJobResult: agg,
    colorFallback: 'natural',
    vidrioFallback: 'claro6',
    timestampBase: 1700000000000,
  });

  assert.equal(partidas.length, 3, 'Debe generar 1 partida por cada trabajo seleccionado');
  assert.equal(partidas[0].cantidad, 2);
  assert.equal(partidas[0].color, 'natural');
  assert.equal(partidas[1].cantidad, 1);
  assert.equal(partidas[1].color, 'negro');
  assert.equal(partidas[2].cantidad, 2);
  assert.equal(partidas[2].color, 'negro');

  const optFromHoja = optimizarPartidasTramos1D(partidas, [], {
    largoBarraCm: 610,
    despuntePorExtremoCm: 0,
    kerfCm: 0.35,
    umbralSobranteUsableCm: 45,
  });

  assert.equal(
    optFromHoja.metrosCortesTotales,
    optDirect.metrosCortesTotales,
    'Metros lineales al mandar a Hoja de Cotización deben coincidir al 100%'
  );
  assert.equal(
    optFromHoja.tramos610Totales,
    optDirect.tramos610Totales,
    'Número de barras de 6.10 m en Hoja debe coincidir al 100% con el despiece optimizado'
  );
  assert.equal(optFromHoja.grupos.length, optDirect.grupos.length);
});

test('v1.0.76 Req 1: Cut-list sections are independent accordions with title, subtitle, counter, and chevron', () => {
  const modSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/ModulacionCortesView.tsx'),
    'utf8'
  );
  assert.ok(modSrc.includes('collapsedCutSections'));
  assert.ok(modSrc.includes('handleToggleCutSection'));
  assert.ok(modSrc.includes('data-section-accordion-header={sec.id}'));
  assert.ok(modSrc.includes('aria-expanded={isSectionOpen}'));
  assert.ok(modSrc.includes('{secDone}/{secReq} pzas'));
  assert.ok(modSrc.includes('<ChevronDown'));
  assert.ok(modSrc.includes('effectiveTotalAluminioM.toFixed(2)'));
  assert.ok(modSrc.includes('buildPartidasFromModulacionSelection'));
});

test('v1.0.78 Cache Version & Safety: v1.0.78 synchronized, PRO plans, prices, Admin credentials, and Firebase rules untouched', () => {
  assert.equal(APP_VERSION, '1.0.78');
  assert.equal(APP_VERSION_LABEL, 'v1.0.78');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.ok(sw.includes("const APP_VERSION = '1.0.78';"));

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '1.0.78');

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8'));
  assert.equal(manifest.version, '1.0.78');

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('content="v1.0.78"'));
  assert.ok(html.includes('/sw.js?v=1.0.78'));
  assert.ok(html.includes('aluminero-pro-v1.0.78'));

  // Verificar integridad de licencias PRO y tarifas existentes
  assert.equal(PLANS.length, 4);
  assert.equal(PLANS.find((p) => p.code === 'M')?.price, '$329 MXN');
  assert.equal(PLANS.find((p) => p.code === 'Q')?.price, '$799 MXN');
  assert.equal(PLANS.find((p) => p.code === 'A')?.price, '$1,499 MXN');
  assert.ok(LINEAS_CONFIG['3'].tarifaBaseDefault > 0);
  assert.ok(LINEAS_CONFIG['2'].tarifaBaseDefault > 0);
  assert.ok(LINEAS_CONFIG['europea'].tarifaBaseDefault > 0);

  // Verificar credenciales Admin y reglas de Firebase intactas
  const authSrc = fs.readFileSync(path.join(ROOT, 'src/utils/alumineroLogic.ts'), 'utf8');
  assert.ok(authSrc.includes('Olmos0310'));
  assert.ok(authSrc.includes('OlmosHer1983'));
  assert.ok(fs.existsSync(path.join(ROOT, 'firestore.rules')));
});
