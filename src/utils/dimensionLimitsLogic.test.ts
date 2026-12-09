import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIMENSION_LIMITS_BY_LINEA,
  DIMENSION_LIMITS_BY_MODULACION_SERIE,
  evaluatePreventiveDimensionWarning,
} from './dimensionLimitsLogic';

test('Línea 2" triggers non-blocking amber warning above 1.40 m width or height and stays clear within range', () => {
  assert.equal(
    evaluatePreventiveDimensionWarning({ linea: '2', anchoCm: 140, altoCm: 140 }),
    null
  );

  const overWidth = evaluatePreventiveDimensionWarning({ linea: '2', anchoCm: 165, altoCm: 120 });
  assert.ok(overWidth);
  assert.equal(overWidth.isWarning, true);
  assert.equal(overWidth.exceedsWidth, true);
  assert.equal(overWidth.exceedsHeight, false);
  assert.equal(overWidth.maxAnchoCm, 140);
  assert.match(overWidth.mensaje, /Medida fuera de rango estándar/i);
  assert.match(overWidth.mensaje, /1\.65 m/);
  assert.match(overWidth.mensaje, /1\.40 m/);
  assert.match(overWidth.mensaje, /continuar con el cálculo/i);

  const overHeight = evaluatePreventiveDimensionWarning({ linea: '2', anchoCm: 120, altoCm: 155 });
  assert.ok(overHeight);
  assert.equal(overHeight.exceedsWidth, false);
  assert.equal(overHeight.exceedsHeight, true);
});

test('Línea Nacional 3" allows up to 2.40 m and warns above 2.40 m width or height', () => {
  assert.equal(
    evaluatePreventiveDimensionWarning({ linea: '3', anchoCm: 240, altoCm: 240 }),
    null
  );

  const overBoth = evaluatePreventiveDimensionWarning({ linea: '3', anchoCm: 280, altoCm: 255 });
  assert.ok(overBoth);
  assert.equal(overBoth.exceedsWidth, true);
  assert.equal(overBoth.exceedsHeight, true);
  assert.equal(overBoth.maxAnchoCm, 240);
  assert.equal(overBoth.maxAltoCm, 240);
  assert.match(overBoth.detalleCotas, /Ancho 2\.80 m/);
  assert.match(overBoth.detalleCotas, /Alto 2\.55 m/);
});

test('Double-leaf doors scale recommended width limit while single-leaf doors keep stricter limit', () => {
  const singleDoor = evaluatePreventiveDimensionWarning({
    linea: 'puerta-abatible',
    anchoCm: 160,
    altoCm: 210,
    puertaHojas: 1,
  });
  assert.ok(singleDoor);
  assert.equal(singleDoor.exceedsWidth, true);

  const doubleDoor = evaluatePreventiveDimensionWarning({
    linea: 'puerta-abatible',
    anchoCm: 160,
    altoCm: 210,
    puertaHojas: 2,
  });
  assert.equal(doubleDoor, null);
});

test('Modulación y Cortes series limits cover light sliding (1.40 m), Línea 3" (2.40 m), and heavy series', () => {
  assert.equal(DIMENSION_LIMITS_BY_MODULACION_SERIE['u-light'].maxAnchoCm, 140);
  assert.equal(DIMENSION_LIMITS_BY_MODULACION_SERIE['c-light'].maxAnchoCm, 140);
  assert.equal(DIMENSION_LIMITS_BY_MODULACION_SERIE['linea-2'].maxAnchoCm, 140);
  assert.equal(DIMENSION_LIMITS_BY_MODULACION_SERIE['linea-3'].maxAnchoCm, 240);

  const uLightWarn = evaluatePreventiveDimensionWarning({
    modulacionSerieId: 'u-light',
    anchoCm: 150,
    altoCm: 120,
  });
  assert.ok(uLightWarn);
  assert.equal(uLightWarn.exceedsWidth, true);

  const serie100Ok = evaluatePreventiveDimensionWarning({
    modulacionSerieId: 'serie-100',
    anchoCm: 300,
    altoCm: 250,
  });
  assert.equal(serie100Ok, null);

  // Zero or NaN inputs never trigger false warnings
  assert.equal(evaluatePreventiveDimensionWarning({ linea: '2', anchoCm: 0, altoCm: 0 }), null);
  assert.equal(
    evaluatePreventiveDimensionWarning({ linea: '3', anchoCm: Number.NaN, altoCm: 120 }),
    null
  );

  // Every defined LineaId has positive width/height limits
  for (const [linea, spec] of Object.entries(DIMENSION_LIMITS_BY_LINEA)) {
    assert.ok(spec.maxAnchoCm > 0, `${linea} maxAnchoCm must be positive`);
    assert.ok(spec.maxAltoCm > 0, `${linea} maxAltoCm must be positive`);
  }
});
