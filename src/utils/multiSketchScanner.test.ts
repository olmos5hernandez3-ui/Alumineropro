import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyQuickDispositionToSketchItem,
  buildLevantamientoPiezasFromMultiSketch,
  convertSketchDimensionToCm,
  formatSketchPieceDisplayTitle,
  getActiveQuickDispositionCode,
  normalizeScannedSketchPieces,
  normalizeScannedSketchResult,
  SKETCH_QUICK_DISPOSITIONS,
  SKETCH_QUICK_LOCATIONS,
} from './levantamientoLogic';
import {
  buildCleanTechnicalSketchSvgDataUrl,
  isCleanTechnicalSketchDataUrl,
} from './levantamientoSelection';

test('normalizes mixed units within the same sketch piece to centimeters', () => {
  assert.equal(convertSketchDimensionToCm('77 cm', 'cm'), 77);
  assert.equal(convertSketchDimensionToCm('1.18 mts', 'cm'), 118);
  assert.equal(convertSketchDimensionToCm('1.18 m', 'mm'), 118);
  assert.equal(convertSketchDimensionToCm('77.5 cm', 'm'), 77.5);
  assert.equal(convertSketchDimensionToCm('1170 mm', 'cm'), 117);
  assert.equal(convertSketchDimensionToCm('57.5', 'cm'), 57.5);

  const mixed = normalizeScannedSketchResult({
    anchoCm: '77 cm',
    altoCm: '1.18 mts',
    ubicacion: 'Sala',
  });
  assert.equal(mixed.anchoCm, 77);
  assert.equal(mixed.altoCm, 118);
  assert.equal(mixed.anchoMm, 770);
  assert.equal(mixed.altoMm, 1180);
  assert.equal(mixed.area, 'Sala');
});

test('defaults letterless rectangle sketch to Ventana Fija (O)', () => {
  const plainRect = normalizeScannedSketchResult({
    tipo: '',
    configuracionHojas: '',
    anchoCm: 77.5,
    altoCm: 117,
  });
  assert.equal(plainRect.tipo, 'Ventana Fija');
  assert.equal(plainRect.hojasDistribucion, 'O');
  assert.equal(plainRect.disposicionHojas, 'O');
  assert.equal(plainRect.hojas, 1);
  assert.equal(plainRect.hojasFijas, 1);
  assert.equal(getActiveQuickDispositionCode(plainRect), 'O');
});

test('normalizes multi-piece Gemini Vision array (4 sketches on one page)', () => {
  const pieces = normalizeScannedSketchPieces({
    piezas: [
      { anchoCm: '77 cm', altoCm: '1.18 mts', ubicacion: 'Sala', configuracionHojas: '' },
      { anchoCm: 77.5, altoCm: 117, ubicacion: '', configuracionHojas: 'O' },
      { anchoCm: 120, altoCm: 1.18, ubicacion: 'Recámara 1', tipo: 'Ventana Corrediza', configuracionHojas: 'O-X' },
      { anchoCm: 57.5, altoCm: 57.5, ubicacion: 'Baño', configuracionHojas: 'P' },
    ],
  });

  assert.equal(pieces.length, 4);
  assert.equal(pieces[0].anchoCm, 77);
  assert.equal(pieces[0].altoCm, 118);
  assert.equal(pieces[0].tipo, 'Ventana Fija');
  assert.equal(pieces[0].hojasDistribucion, 'O');
  assert.equal(pieces[0].area, 'Sala');

  assert.equal(pieces[1].anchoCm, 77.5);
  assert.equal(pieces[1].altoCm, 117);
  assert.equal(pieces[1].area, '');

  assert.equal(pieces[2].anchoCm, 120);
  assert.equal(pieces[2].altoCm, 118);
  assert.equal(pieces[2].tipo, 'Ventana Corrediza');
  assert.equal(pieces[2].hojasDistribucion, 'O-X');
  assert.equal(pieces[2].area, 'Recámara 1');

  assert.equal(pieces[3].anchoCm, 57.5);
  assert.equal(pieces[3].altoCm, 57.5);
  assert.equal(pieces[3].tipo, 'Ventana Abatible / Proyección');
  assert.equal(pieces[3].hojasDistribucion, 'P');
  assert.equal(pieces[3].area, 'Baño');
});

test('quick disposition selector updates tipo and hojas cleanly across O, X, P, AI, AD', () => {
  const base = normalizeScannedSketchResult({ anchoCm: 77, altoCm: 118, ubicacion: 'Sala' });
  assert.equal(formatSketchPieceDisplayTitle(base), '[Sala] Ventana Fija (O)');

  const asSliding = applyQuickDispositionToSketchItem(base, 'X');
  assert.equal(asSliding.tipo, 'Ventana Corrediza');
  assert.equal(asSliding.hojasDistribucion, 'O-X');
  assert.equal(getActiveQuickDispositionCode(asSliding), 'X');

  const asProj = applyQuickDispositionToSketchItem(asSliding, 'P');
  assert.equal(asProj.tipo, 'Ventana Abatible / Proyección');
  assert.equal(asProj.hojasDistribucion, 'P');
  assert.equal(getActiveQuickDispositionCode(asProj), 'P');

  const asAI = applyQuickDispositionToSketchItem(asProj, 'AI');
  assert.equal(asAI.hojasDistribucion, 'AI');
  assert.equal(getActiveQuickDispositionCode(asAI), 'AI');

  const asAD = applyQuickDispositionToSketchItem(asAI, 'AD');
  assert.equal(asAD.hojasDistribucion, 'AD');
  assert.equal(getActiveQuickDispositionCode(asAD), 'AD');

  const backFixed = applyQuickDispositionToSketchItem(asAD, 'O');
  assert.equal(backFixed.tipo, 'Ventana Fija');
  assert.equal(backFixed.hojasDistribucion, 'O');
  assert.equal(formatSketchPieceDisplayTitle(backFixed), '[Sala] Ventana Fija (O)');

  // Preserva Puerta cuando se alterna AI <-> AD
  const door = normalizeScannedSketchResult({ tipo: 'Puerta', anchoCm: 90, altoCm: 210, configuracionHojas: 'AI' });
  const doorRight = applyQuickDispositionToSketchItem(door, 'AD');
  assert.equal(doorRight.tipo, 'Puerta');
  assert.equal(doorRight.hojasDistribucion, 'AD');
});

test('batch builder generates clean technical SVG blueprints with assigned ubicacion and origenEscanerIa', () => {
  const normalized = normalizeScannedSketchPieces({
    piezas: [
      { anchoCm: 77, altoCm: 118, ubicacion: 'Sala' },
      { anchoCm: 77.5, altoCm: 117, ubicacion: 'Cocina', configuracionHojas: 'O-X' },
    ],
  });
  const editable = normalized.map((p, i) => ({ ...p, tempId: `ms-test-${i}` }));
  const built = buildLevantamientoPiezasFromMultiSketch(
    editable,
    { colorAluminio: 'Negro', colorVidrio: 'Filtrasol', mosquitero: 'Sin mosquitero' },
    buildCleanTechnicalSketchSvgDataUrl
  );

  assert.equal(built.length, 2);
  assert.equal(built[0].area, 'Sala');
  assert.equal(built[0].tipo, 'Ventana Fija');
  assert.equal(built[0].hojas, 'O');
  assert.equal(built[0].origenEscanerIa, true);
  assert.equal(isCleanTechnicalSketchDataUrl(built[0].foto), true);

  assert.equal(built[1].area, 'Cocina');
  assert.equal(built[1].tipo, 'Ventana Corrediza');
  assert.equal(built[1].hojas, 'O-X');
  assert.equal(built[1].origenEscanerIa, true);
  assert.equal(isCleanTechnicalSketchDataUrl(built[1].foto), true);
});

test('quick location chips, quick dispositions, Gemini piezas schema, and SW v1.0.47 are configured', () => {
  assert.deepEqual([...SKETCH_QUICK_LOCATIONS], ['Sala', 'Recámara', 'Baño', 'Cocina', 'Patio']);
  assert.deepEqual(
    SKETCH_QUICK_DISPOSITIONS.map((d) => d.code),
    ['O', 'X', 'P', 'AI', 'AD']
  );

  const serverSrc = readFileSync('server.ts', 'utf8');
  assert.match(serverSrc, /piezas:\s*\{[\s\S]*?type:\s*Type\.ARRAY/);
  assert.match(serverSrc, /ubicacion:\s*\{\s*type:\s*Type\.STRING\s*\}/);

  const geminiClientSrc = readFileSync('src/utils/geminiClient.ts', 'utf8');
  assert.match(geminiClientSrc, /piezas:\s*\{[\s\S]*?type:\s*Type\.ARRAY/);
  assert.match(geminiClientSrc, /ubicacion:\s*\{/);

  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.47';/);
});
