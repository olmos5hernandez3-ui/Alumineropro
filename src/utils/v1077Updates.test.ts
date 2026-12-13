import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_VERSION,
  APP_VERSION_LABEL,
  PLANS,
  validateRealisticOpeningDimensions,
  verifyAdminPassword,
  verifyRecoveryPin,
} from './alumineroLogic';
import {
  buildBridgePayloadFromPieza,
  cmFromUnit,
  normalizeLevantamientoDraft,
  resolveLineaFromLevantamiento,
} from './levantamientoLogic';
import {
  convertCmToSketchUnit,
  convertSketchUnitToCm,
  convertUnitDisplayValue,
  validateSketchCardDimensions,
} from './sketchDimensionEditorLogic';
import {
  aggregateModulacionJobs,
  calcularModulacionCortes,
  calculateTotalAluminioMetros,
  optimizarTramos1D,
} from './modulacionLogic';
import { analyzeSobrantesForCurrentQuote } from './sobrantesMatcher';
import {
  buildConsolidatedCatalogExportPayload,
  consolidateCatalogSessionItems,
  deduplicateDiscountRulesAcrossPages,
  ExtractedCatalogItem,
} from './catalogImporterLogic';

const ROOT = process.cwd();

test('v1.0.77 Fix 1: Meters (m) convert to cm internally (x100) and unit toggling stays editable', () => {
  // 5.58 m x 2.82 m => 558 cm x 282 cm
  assert.equal(cmFromUnit('5.58', 'm'), 558);
  assert.equal(cmFromUnit('2.82', 'm'), 282);
  assert.equal(cmFromUnit('0.45', 'm'), 45);
  assert.equal(cmFromUnit('0.30', 'm'), 30);
  assert.equal(cmFromUnit('1500', 'mm'), 150);
  assert.equal(cmFromUnit('558', 'cm'), 558);

  // Sketch unit conversion helpers preserve full precision
  assert.equal(convertSketchUnitToCm('5.58', 'm'), 558);
  assert.equal(convertSketchUnitToCm('2.82', 'm'), 282);
  assert.equal(convertCmToSketchUnit(558, 'm'), '5.58');
  assert.equal(convertCmToSketchUnit(282, 'm'), '2.82');
  assert.equal(convertCmToSketchUnit(558, 'mm'), '5580');

  // Switching units converts cleanly across cm <-> mm <-> m
  assert.equal(convertUnitDisplayValue('5.58', 'm', 'cm'), '558');
  assert.equal(convertUnitDisplayValue('5.58', 'm', 'mm'), '5580');
  assert.equal(convertUnitDisplayValue('5580', 'mm', 'm'), '5.58');
  assert.equal(convertUnitDisplayValue('558', 'cm', 'm'), '5.58');
  // Autokeep when user typed 5.58 in cm before tapping m
  assert.equal(
    convertUnitDisplayValue('5.58', 'cm', 'm', { allowMeterAutokeep: true }),
    '5.58'
  );

  // 558 cm x 282 cm passes realistic opening validation without "< 15 cm" error
  const realistic = validateRealisticOpeningDimensions(558, 282, 'Ventana Corrediza');
  assert.equal(realistic.valid, true);
  assert.equal(realistic.error, undefined);

  const sketchValidation = validateSketchCardDimensions(558, 282, 45, 30);
  assert.equal(sketchValidation.valid, true);
  assert.equal(sketchValidation.error, null);

  // Draft normalization preserves fijoInferior and guarantees unique piece IDs
  const draft = normalizeLevantamientoDraft({
    cliente: 'Obra Prueba m -> cm',
    ubicacion: 'CDMX',
    piezas: [
      {
        id: 'dup-id',
        nombre: 'Ventana Sala',
        ubicacion: 'Sala',
        tipo: 'Ventana Corrediza',
        linea: 'Serie 3500',
        anchoCm: 558,
        altoCm: 282,
        cantidad: 1,
        fijoSuperior: { activo: true, alto: 45, divisiones: 1 },
        fijoInferior: { activo: true, alto: 30, divisiones: 1 },
      },
      {
        id: 'dup-id',
        nombre: 'Ventana Comedor',
        ubicacion: 'Comedor',
        tipo: 'Ventana Corrediza',
        linea: 'Serie 3500',
        anchoCm: 150,
        altoCm: 120,
        cantidad: 1,
      },
    ],
  });
  assert.equal(draft.piezas.length, 2);
  assert.notEqual(draft.piezas[0].id, draft.piezas[1].id);
  assert.equal(draft.piezas[0].anchoCm, 558);
  assert.equal(draft.piezas[0].altoCm, 282);
  assert.equal(draft.piezas[0].fijoSuperior?.alto, 45);
  assert.equal(draft.piezas[0].fijoInferior?.alto, 30);
});

test('v1.0.77 Fix 2: Switching Checklist de Cortes and Optimización de Tramos does not scrollTo(0, 0)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/ModulacionCortesView.tsx'), 'utf8');
  assert.doesNotMatch(
    src,
    /window\.scrollTo\([^)]*\);\s*\},\s*\[\s*step\s*,\s*paso5Tab\s*\]/m,
    'paso5Tab must not trigger window.scrollTo(0, 0)'
  );
  assert.match(
    src,
    /window\.scrollTo\(\{\s*top:\s*0,\s*behavior:\s*'instant'\s*\}\);\s*\},\s*\[\s*step\s*\]/m,
    'Only step transitions should reset window scroll'
  );
});

test('v1.0.77 Fix 3: All checked jobs are summed across Checklist, Total Lineal, Tramos 6.10 m, and Sobrantes', () => {
  // Verify Levantamiento type mappings resolve Puerta Abatible / Corrediza / Cancel de Baño cleanly
  assert.equal(
    resolveLineaFromLevantamiento({
      id: 't1', area: 'Acceso', tipo: 'Puerta Abatible', lineaPerfil: 'Serie 3500', anchoCm: 90, altoCm: 210, cant: 1, notas: '', foto: '',
    }).modelo,
    'door-batiente'
  );
  assert.equal(
    resolveLineaFromLevantamiento({
      id: 't2', area: 'Terraza', tipo: 'Puerta Corrediza', lineaPerfil: 'Serie 3500', anchoCm: 200, altoCm: 210, cant: 1, notas: '', foto: '',
    }).modelo,
    'door-corrediza'
  );
  assert.equal(
    resolveLineaFromLevantamiento({
      id: 't3', area: 'Baño', tipo: 'Cancel de Baño', lineaPerfil: 'Cancel de Baño', anchoCm: 140, altoCm: 190, cant: 1, notas: '', foto: '',
    }).modelo,
    'win-corrediza'
  );

  // Preserve Cancel / Otro bridge contract
  const cancelBridge = buildBridgePayloadFromPieza(
    {
      id: 'cancel-1',
      area: 'Baño',
      tipo: 'Cancel / Otro',
      lineaPerfil: 'Cancel de Baño',
      anchoCm: 140,
      altoCm: 190,
      cant: 1,
      notas: '',
      foto: '',
    },
    'Cliente',
    'modulacion'
  );
  assert.equal(cancelBridge.unsupportedInModulacion, true);

  // Two distinct checked jobs: Job #1 (558 x 282 cm) and Job #2 (150 x 120 cm)
  const calc1 = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'serie-4600',
    sublineaId: 'comercial-hermetica',
    anchoCm: 558,
    altoCm: 282,
  });
  const calc2 = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'serie-4600',
    sublineaId: 'comercial-hermetica',
    anchoCm: 150,
    altoCm: 120,
  });

  const aggregated = aggregateModulacionJobs([
    {
      id: 'job-1',
      etiqueta: 'Ventana Sala',
      modeloId: 'win-corrediza',
      conMosquitero: false,
      serieId: 'serie-4600',
      sublineaId: 'comercial-hermetica',
      anchoCm: 558,
      altoCm: 282,
      cantidad: 1,
    },
    {
      id: 'job-2',
      etiqueta: 'Ventana Comedor',
      modeloId: 'win-corrediza',
      conMosquitero: false,
      serieId: 'serie-4600',
      sublineaId: 'comercial-hermetica',
      anchoCm: 150,
      altoCm: 120,
      cantidad: 1,
    },
  ]);

  assert.equal(aggregated.totalTrabajos, 2);
  const expectedPieces =
    calc1.perfiles.reduce((s, p) => s + p.cantidad, 0) +
    calc2.perfiles.reduce((s, p) => s + p.cantidad, 0);
  const actualPieces = aggregated.perfilesConsolidados.reduce((s, p) => s + p.cantidad, 0);
  assert.equal(actualPieces, expectedPieces);

  const expectedLinear =
    Math.round((calculateTotalAluminioMetros(calc1.perfiles) + calculateTotalAluminioMetros(calc2.perfiles)) * 100) / 100;
  assert.ok(Math.abs(aggregated.totalAluminioM - expectedLinear) <= 0.02);

  const tramos = optimizarTramos1D({
    perfiles: aggregated.perfilesConsolidados,
    lineaCompatible: 'europea',
    colorCompatible: 'negro',
    kerfCm: 0.35,
  });
  assert.ok(Math.abs(tramos.metrosCortesTotales - aggregated.totalAluminioM) <= 0.02);

  // Sobrantes analyzer must report exact selected count (2 partidas)
  const sobrantesAnalysis = analyzeSobrantesForCurrentQuote({
    sobrantes: [],
    activePerfiles: aggregated.perfilesConsolidados,
    activeLabel: '2 partidas seleccionadas',
    activePartidasCount: aggregated.totalTrabajos,
    activeLinea: 'europea',
    activeColor: 'negro',
  });
  assert.equal(sobrantesAnalysis.modulacionPartidasAnalizadas, 2);
  assert.equal(sobrantesAnalysis.partidasAnalizadas, 2);
  assert.equal(sobrantesAnalysis.fuenteAnalizada, 'modulacion');
});

test('v1.0.77 Fix 4: AI Catalog Scanner consolidates multi-page scans into one deduplicated block', () => {
  const sampleItems: ExtractedCatalogItem[] = [
    {
      tempId: 'p1-1',
      docId: 'cuprum_4601',
      mode: 'perfiles',
      marca: 'Cuprum',
      clave: '4601',
      nombre: 'Marco Perimetral',
      serie: 'Serie 4600',
      medidas: '',
      imagenDataUrl: '',
      sourcePage: 1,
    },
    {
      tempId: 'p2-1',
      docId: 'cuprum_64622',
      mode: 'perfiles',
      marca: 'Cuprum',
      clave: '64622',
      nombre: 'Hoja Corrediza',
      serie: 'Serie 4600',
      medidas: '80 mm x 35 mm',
      imagenDataUrl: 'data:image/jpeg;base64,AAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      sourcePage: 2,
    },
    {
      tempId: 'p3-1',
      docId: 'cuprum_4601',
      mode: 'perfiles',
      marca: 'Cuprum',
      clave: '4601',
      nombre: 'Marco Perimetral Serie 4600 Monumental',
      serie: 'Serie 4600',
      medidas: '100 mm x 45 mm',
      imagenDataUrl: 'data:image/jpeg;base64,BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      sourcePage: 3,
    },
  ];

  const consolidated = consolidateCatalogSessionItems(sampleItems);
  assert.equal(consolidated.items.length, 2, 'Duplicate across page 1 and page 3 must merge into 1 record');
  assert.equal(consolidated.removedDuplicatesCount, 1);
  assert.deepEqual(consolidated.mergedPages, [1, 2, 3]);
  assert.equal(consolidated.mergedPagesCount, 3);
  assert.equal(consolidated.withCroquisCount, 2);

  const marco = consolidated.items.find((i) => i.clave === '4601');
  assert.ok(marco);
  assert.deepEqual(marco.sourcePages, [1, 3]);
  assert.equal(marco.medidas, '100 mm x 45 mm', 'Must keep richer measurements across merged pages');
  assert.ok(marco.imagenDataUrl && marco.imagenDataUrl.includes('BBBB'), 'Must preserve croquis image from page 3');

  const dedupRules = deduplicateDiscountRulesAcrossPages([
    { serie: '4600', clave: '64622', perfil: 'Hoja V', formula: 'A - 7', descuentoMm: 70 },
    { serie: '4600', clave: '64622', perfil: 'Hoja V', formula: 'A - 7', descuentoMm: 70 },
    { serie: '4600', clave: '64620', perfil: 'Tapa', formula: 'A - 7.3', descuentoMm: 73 },
  ]);
  assert.equal(dedupRules.length, 2);

  const exportPayload = buildConsolidatedCatalogExportPayload(sampleItems, {
    marca: 'Cuprum',
    fileName: 'cuprum-4600.pdf',
  });
  assert.equal(exportPayload.format, 'catalogo-consolidado-v1');
  assert.equal(exportPayload.totalUnicos, 2);
  assert.equal(exportPayload.duplicadosFusionados, 1);
  assert.deepEqual(exportPayload.pagesMerged, [1, 2, 3]);
});

test('v1.0.77 Invariants: Cache version 1.0.77, Serie 4600, PRO plans, Admin PIN, and firestore.rules intact', () => {
  assert.equal(APP_VERSION, '1.0.77');
  assert.equal(APP_VERSION_LABEL, 'v1.0.77');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /^const APP_VERSION = '1\.0\.77';/m);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version: string };
  assert.equal(pkg.version, '1.0.77');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8')) as { version?: string };
  assert.equal(manifest.version, '1.0.77');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /content="v1\.0\.77"/);
  assert.match(html, /\/sw\.js\?v=1\.0\.77/);

  // Serie 4600 Monumental exact cuts 100x100 unchanged
  const s4600 = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'serie-4600',
    sublineaId: 'comercial-hermetica',
    anchoCm: 100,
    altoCm: 100,
  });
  assert.equal(s4600.totalAluminioM, 11.57);
  assert.equal(s4600.perfiles.find((p) => p.id === 's4600_hoja_v')?.medidaCm, 93);
  assert.equal(s4600.perfiles.find((p) => p.id === 's4600_tapa_central')?.medidaCm, 92.7);
  assert.equal(s4600.vidrios[0].altoCm, 82.4);
  assert.equal(s4600.vidrios[0].anchoCm, 39.4);

  // PRO plans intact
  assert.equal(PLANS.find((p) => p.code === 'M')?.price, '$329 MXN');
  assert.equal(PLANS.find((p) => p.code === 'Q')?.price, '$799 MXN');
  assert.equal(PLANS.find((p) => p.code === 'A')?.price, '$1,499 MXN');

  // Admin PIN & password intact
  assert.equal(verifyAdminPassword('1983'), true);
  assert.equal(verifyRecoveryPin('Olmos0310'), true);

  // firestore.rules exists and has real rules
  const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  assert.ok(rules.includes('rules_version'));
  assert.ok(rules.includes('match /databases/{database}/documents'));
});
