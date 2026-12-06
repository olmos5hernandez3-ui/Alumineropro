import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCloudDiscountRulesToPerfiles,
  buildDiscountRuleDocId,
  buildDiscountRuleMergePayload,
  computeDiscountRuleLengthCm,
  DiscountRuleRecord,
  evaluateDiscountFormulaCm,
  isProtectedProyeccion4PerfilCase,
  normalizeExtractedDiscountRule,
} from './discountRulesLogic';
import { calcularDespiece, getToleranciasDefaultParaLinea, TrabajoParams } from './alumineroLogic';
import { calcularModulacionCortes } from './modulacionLogic';

test('buildDiscountRuleDocId generates deterministic linea_tipoAbertura_perfil key', () => {
  assert.equal(
    buildDiscountRuleDocId('Línea Nacional 3"', 'corrediza', 'zoclo'),
    'linea-nacional-3_corrediza_zoclo'
  );
  assert.equal(
    buildDiscountRuleDocId('Española Serie 1400', 'proyeccion', 'hoja'),
    'espanola-serie-1400_proyeccion_hoja'
  );
});

test('normalizeExtractedDiscountRule and buildDiscountRuleMergePayload produce schema-valid payloads', () => {
  const normalized = normalizeExtractedDiscountRule(
    {
      linea: 'Línea Nacional 3"',
      tipoAbertura: 'Corrediza',
      perfil: 'Zoclo',
      formulaTexto: '(Ancho - 18 cm) / 2',
      descuentoAnchoMm: 180,
      descuentoAltoMm: null,
      cantidadPiezas: 2,
    },
    { marca: 'Extrusiones Metálicas', sourcePage: 4, index: 0 }
  );

  assert.ok(normalized);
  assert.equal(normalized.docId, 'linea-nacional-3_corrediza_zoclo');
  assert.equal(normalized.tipoAbertura, 'corrediza');
  assert.equal(normalized.perfil, 'zoclo');
  assert.equal(normalized.descuentoAnchoMm, 180);
  assert.equal(normalized.cantidadPiezas, 2);

  const payload = buildDiscountRuleMergePayload(normalized, 1700000000000, 'manual-nacional-3.pdf');
  assert.equal(payload.docId, 'linea-nacional-3_corrediza_zoclo');
  assert.equal(payload.linea, 'Línea Nacional 3"');
  assert.equal(payload.tipoAbertura, 'corrediza');
  assert.equal(payload.perfil, 'zoclo');
  assert.equal(payload.formulaTexto, '(Ancho - 18 cm) / 2');
  assert.equal(payload.descuentoAnchoMm, 180);
  assert.equal(payload.descuentoAltoMm, null);
  assert.equal(payload.cantidadPiezas, 2);
  assert.equal(payload.sourceFile, 'manual-nacional-3.pdf');
});

test('evaluateDiscountFormulaCm safely evaluates cm, mm, and parenthesized expressions without eval', () => {
  // (150 - 18) / 2 = 66 cm
  assert.equal(evaluateDiscountFormulaCm('(Ancho - 18 cm) / 2', 150, 120, 2), 66);
  // (150 - 180mm) / 2 = (150 - 18) / 2 = 66 cm
  assert.equal(evaluateDiscountFormulaCm('(Ancho - 180 mm) / 2', 150, 120, 2), 66);
  // Alto - 4.5 cm = 115.5 cm
  assert.equal(evaluateDiscountFormulaCm('Alto - 4.5 cm', 150, 120, 2), 115.5);
  // H - 35 mm = 116.5 cm
  assert.equal(evaluateDiscountFormulaCm('H - 35 mm', 150, 120, 2), 116.5);
  // Rejects unsafe/invalid tokens gracefully
  assert.equal(evaluateDiscountFormulaCm('process.exit(1)', 150, 120, 2), null);
});

test('computeDiscountRuleLengthCm falls back to numeric mm discounts when formulaTexto is empty', () => {
  const rule: DiscountRuleRecord = {
    docId: 'linea-nacional-3_corrediza_cerco',
    linea: 'Línea Nacional 3"',
    tipoAbertura: 'corrediza',
    perfil: 'cerco',
    formulaTexto: '',
    descuentoAnchoMm: null,
    descuentoAltoMm: 45,
    cantidadPiezas: 2,
    activo: true,
  };
  assert.equal(computeDiscountRuleLengthCm(rule, 150, 120, 2, 'vertical'), 115.5);
});

test('calcularDespiece and calcularModulacionCortes consult active cloud discount rules before generic formulas', () => {
  const customRules: DiscountRuleRecord[] = [
    {
      docId: 'linea-nacional-3_corrediza_zoclo',
      linea: 'Línea Nacional 3"',
      tipoAbertura: 'corrediza',
      perfil: 'zoclo',
      formulaTexto: '(Ancho - 18 cm) / 2',
      descuentoAnchoMm: 180,
      descuentoAltoMm: null,
      cantidadPiezas: 2,
      activo: true,
    },
    {
      docId: 'linea-nacional-3_corrediza_riel',
      linea: 'Línea Nacional 3"',
      tipoAbertura: 'corrediza',
      perfil: 'riel',
      formulaTexto: 'Ancho - 1.4 cm',
      descuentoAnchoMm: 14,
      descuentoAltoMm: null,
      cantidadPiezas: 1,
      activo: true,
    },
  ];

  const params: TrabajoParams = {
    linea: '3',
    apertura: 'corrediza',
    anchoCm: 150,
    altoCm: 120,
    color: 'natural',
    vidrio: 'claro6',
    hojas: 2,
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: getToleranciasDefaultParaLinea('3'),
    reglasDescuento: customRules,
  };

  const despiece = calcularDespiece(params);
  const zocloRow = despiece.perfiles.find((p) => p.perfilId.includes('zoclo') || p.nombre.toLowerCase().includes('zoclo'));
  assert.ok(zocloRow, 'Expected a zoclo profile row in Línea 3" corrediza');
  assert.equal(zocloRow.medidaCm, 66);
  assert.ok(zocloRow.funcion.includes('Regla PDF: (Ancho - 18 cm) / 2'));

  const rielRow = despiece.perfiles.find((p) => p.perfilId.includes('riel') || p.nombre.toLowerCase().includes('riel'));
  assert.ok(rielRow, 'Expected a riel profile row');
  assert.equal(rielRow.medidaCm, 148.6);

  const modulacion = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 150,
    altoCm: 120,
    hojas: 2,
    reglasDescuento: customRules,
  });
  const modZoclo = modulacion.perfiles.find((p) => p.nombre.toLowerCase().includes('zoclo'));
  assert.ok(modZoclo, 'Expected zoclo in modulacion');
  assert.equal(modZoclo.medidaCm, 66);
  assert.equal(modZoclo.medidaM, 0.66);
});

test('Ventana de Proyección 4-profile rules (Cerco liso, Hoja lisa, Junquillo, Mosquitero fijo) are strictly protected from cloud overrides', () => {
  assert.equal(isProtectedProyeccion4PerfilCase('1400', 'proyeccion', 'ventana'), true);
  assert.equal(isProtectedProyeccion4PerfilCase('3', 'proyeccion', 'ventana'), true);
  assert.equal(isProtectedProyeccion4PerfilCase('3', 'corrediza', 'ventana'), false);

  const aggressiveProyeccionRules: DiscountRuleRecord[] = [
    {
      docId: 'serie-1400_proyeccion_hoja',
      linea: 'Serie 1400',
      tipoAbertura: 'proyeccion',
      perfil: 'hoja',
      formulaTexto: 'Ancho - 40 cm',
      descuentoAnchoMm: 400,
      descuentoAltoMm: 400,
      cantidadPiezas: 9,
      activo: true,
    },
    {
      docId: 'serie-1400_proyeccion_cerco',
      linea: 'Serie 1400',
      tipoAbertura: 'proyeccion',
      perfil: 'cerco',
      formulaTexto: 'Ancho - 30 cm',
      descuentoAnchoMm: 300,
      descuentoAltoMm: 300,
      cantidadPiezas: 9,
      activo: true,
    },
  ];

  const baseParams: TrabajoParams = {
    linea: '1400',
    apertura: 'proyeccion',
    anchoCm: 100,
    altoCm: 80,
    color: 'natural',
    vidrio: 'claro6',
    hojas: 1,
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: getToleranciasDefaultParaLinea('1400'),
  };

  const withoutRules = calcularDespiece({ ...baseParams, reglasDescuento: [] });
  const withRules = calcularDespiece({ ...baseParams, reglasDescuento: aggressiveProyeccionRules });

  assert.deepEqual(
    withRules.perfiles.map((p) => ({ id: p.perfilId, medida: p.medidaCm, pzas: p.pzas })),
    withoutRules.perfiles.map((p) => ({ id: p.perfilId, medida: p.medidaCm, pzas: p.pzas }))
  );

  // Direct guard check too
  const direct = applyCloudDiscountRulesToPerfiles(
    [{ perfilId: 'hoja_lisa', nombre: 'Hoja lisa', medidaCm: 92, pzas: 4 }],
    {
      lineaId: '1400',
      apertura: 'proyeccion',
      tipoTrabajo: 'ventana',
      anchoCm: 100,
      altoCm: 80,
      rules: aggressiveProyeccionRules,
    }
  );
  assert.equal(direct.appliedRuleIds.length, 0);
  assert.equal(direct.perfiles[0].medidaCm, 92);
});
