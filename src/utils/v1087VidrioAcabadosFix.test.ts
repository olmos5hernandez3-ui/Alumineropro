import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_VERSION,
  APP_VERSION_LABEL,
  calcularCotizacion,
  calcularDespiece,
  DEFAULT_AJUSTES_COLOR_PERFIL_PCT,
  DEFAULT_VIDRIO_CLARO6_M2,
  getAjusteColorPerfilPct,
  getDefaultRellenoFromVidrio,
  getRellenoPrecioM2,
  getTallerVidrioTarifaM2,
  getToleranciasDefaultParaLinea,
  TALLER_COLOR_PERFIL_AJUSTE_ITEMS,
  TALLER_VIDRIO_TARIFAS_ITEMS,
  VIDRIOS_CONFIG,
} from './alumineroLogic';
import { buildAcabadosConfigFromTaller } from './presupuestoAcabadosLogic';
import {
  buildPresupuestoInteractivoFromHoja,
  recalculatePresupuestoWithAcabados,
} from './presupuestoInteractivo';
import { DEFAULT_TALLER, TallerConfig } from './storageHelpers';

const ROOT = path.resolve(process.cwd());

test('v1.0.87 - 1. Tarifa base Filtrasol 6 mm es realista (~$480-$580 MXN/m²) vs Claro 6 mm ($380) y Tintex 6 mm', () => {
  const claro6 = getRellenoPrecioM2(getDefaultRellenoFromVidrio('claro6'));
  const filtrasol6 = getRellenoPrecioM2(getDefaultRellenoFromVidrio('filtrasol6'));
  const tintex6 = getRellenoPrecioM2(getDefaultRellenoFromVidrio('tintex6'));

  assert.equal(DEFAULT_VIDRIO_CLARO6_M2, 380);
  assert.equal(claro6, 380);
  assert.ok(
    filtrasol6 >= 480 && filtrasol6 <= 580,
    `Filtrasol 6 mm debe estar entre $480 y $580 MXN/m², recibido: ${filtrasol6}`
  );
  assert.equal(filtrasol6, 520);
  assert.equal(tintex6, 540);
  assert.equal(VIDRIOS_CONFIG.filtrasol6.extraM2, 140);
  assert.equal(VIDRIOS_CONFIG.tintex6.extraM2, 160);
});

test('v1.0.87 - 2. Puerta ~1.67 m² en modo m² suma diferencial Filtrasol 6 mm estrictamente por m² de cristal (nunca multiplica toda la partida)', () => {
  const anchoCm = 80;
  const altoCm = 209;
  const despiece = calcularDespiece({
    linea: 'puerta-2',
    anchoCm,
    altoCm,
    hojas: 1,
    cantidad: 1,
    color: 'natural',
    vidrio: 'claro6',
    apertura: 'abatible',
    sentidoPuerta: 'der',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    tolerancias: getToleranciasDefaultParaLinea('puerta-2'),
  });

  const cotClaro = calcularCotizacion({
    linea: 'puerta-2',
    anchoCm,
    altoCm,
    color: 'natural',
    vidrio: 'claro6',
    relleno: getDefaultRellenoFromVidrio('claro6'),
    modoPrecio: 'm2',
    precioInput: 3531,
    cantidad: 1,
    cobrarMinM2: false,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: 25,
    precioListaTramo: 920,
    despiece,
  });

  const cotFiltrasol = calcularCotizacion({
    linea: 'puerta-2',
    anchoCm,
    altoCm,
    color: 'natural',
    vidrio: 'filtrasol6',
    relleno: getDefaultRellenoFromVidrio('filtrasol6'),
    modoPrecio: 'm2',
    precioInput: 3531,
    cantidad: 1,
    cobrarMinM2: false,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: 25,
    precioListaTramo: 920,
    despiece,
  });

  const diff = Math.round((cotFiltrasol.totalFinal - cotClaro.totalFinal) * 100) / 100;
  const glassArea = cotFiltrasol.areaVidrioUnitariaM2 ?? cotFiltrasol.areaCobradaM2;
  const expectedDiff = Math.round(glassArea * (520 - 380) * 100) / 100;

  assert.equal(diff, expectedDiff);
  assert.ok(diff > 50 && diff < 300, `Incremento debe ser realista por m² de cristal ($50-$300), recibido: ${diff}`);
  assert.ok(cotFiltrasol.totalFinal < 6300, `No debe dispararse a $10,170; recibido: ${cotFiltrasol.totalFinal}`);
});

test('v1.0.87 - 3. Puerta ~1.67 m² en modo perfiles también suma únicamente el diferencial real por m² de cristal', () => {
  const anchoCm = 80;
  const altoCm = 209;
  const despiece = calcularDespiece({
    linea: 'puerta-2',
    anchoCm,
    altoCm,
    hojas: 1,
    cantidad: 1,
    color: 'natural',
    vidrio: 'claro6',
    apertura: 'abatible',
    sentidoPuerta: 'der',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    tolerancias: getToleranciasDefaultParaLinea('puerta-2'),
  });

  const cotClaro = calcularCotizacion({
    linea: 'puerta-2',
    anchoCm,
    altoCm,
    color: 'natural',
    vidrio: 'claro6',
    relleno: getDefaultRellenoFromVidrio('claro6'),
    modoPrecio: 'perfiles',
    precioInput: 3531,
    cantidad: 1,
    cobrarMinM2: false,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: 25,
    precioListaTramo: 920,
    utilidadManoObraPct: 35,
    despiece,
  });

  const cotFiltrasol = calcularCotizacion({
    linea: 'puerta-2',
    anchoCm,
    altoCm,
    color: 'natural',
    vidrio: 'filtrasol6',
    relleno: getDefaultRellenoFromVidrio('filtrasol6'),
    modoPrecio: 'perfiles',
    precioInput: 3531,
    cantidad: 1,
    cobrarMinM2: false,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: 25,
    precioListaTramo: 920,
    utilidadManoObraPct: 35,
    despiece,
  });

  const diffMaterial =
    Math.round(((cotFiltrasol.costoVidrioReal ?? 0) - (cotClaro.costoVidrioReal ?? 0)) * 100) / 100;
  const totalVidrioM2 = despiece.vidrios.reduce((s, v) => s + v.areaM2, 0);
  const expectedDiffMaterial = Math.round(totalVidrioM2 * 140 * 100) / 100;
  assert.ok(Math.abs(diffMaterial - expectedDiffMaterial) <= 0.02);

  const diffFinal = Math.round((cotFiltrasol.totalFinal - cotClaro.totalFinal) * 100) / 100;
  assert.ok(diffFinal > 50 && diffFinal < 400, `Incremento en perfiles debe ser proporcional al cristal, recibido: ${diffFinal}`);
});

test('v1.0.87 - 4. Selector público (?cot=...) suma Filtrasol 6 mm por m² de cristal sin multiplicar y vuelve exacto al precio base', () => {
  const despiece = calcularDespiece({
    linea: 'puerta-2',
    anchoCm: 80,
    altoCm: 209,
    hojas: 1,
    cantidad: 1,
    color: 'natural',
    vidrio: 'claro6',
    apertura: 'abatible',
    sentidoPuerta: 'der',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    tolerancias: getToleranciasDefaultParaLinea('puerta-2'),
  });

  const doc = buildPresupuestoInteractivoFromHoja({
    folio: 'COT-PUERTA-87',
    taller: DEFAULT_TALLER,
    permitirCambioAcabados: true,
    hoja: {
      proyecto: 'Cliente Puerta',
      descuentoPct: 0,
      incluirIva: false,
      partidas: [
        {
          id: 'p-door-1',
          categoria: 'puertas',
          linea: 'puerta-2',
          area: 'Acceso',
          etiqueta: 'Puerta Abatible 80 × 209 cm',
          anchoCm: 80,
          altoCm: 209,
          color: 'natural',
          vidrio: 'claro6',
          relleno: getDefaultRellenoFromVidrio('claro6'),
          hojas: 1,
          cantidad: 1,
          modoPrecio: 'm2',
          precioInput: 3531,
          cobrarMinM2: false,
          extraPct: 0,
          apertura: 'abatible',
          sentidoPuerta: 'der',
          puertaIntermedio: false,
          puertaEconomica: false,
          invertido: false,
          totalLinea: 5897,
          despiece,
        },
      ],
    },
  });

  assert.equal(doc.total, 5897);

  const withFiltrasol = recalculatePresupuestoWithAcabados(doc, {
    color: 'natural',
    vidrio: 'filtrasol6',
    apertura: 'corrediza',
  });

  const glassArea = doc.partidas[0].areaVidrioM2 ?? doc.partidas[0].areaM2 ?? 1;
  const expectedDelta = Math.round(glassArea * (520 - 380) * 100) / 100;
  const actualDelta = Math.round((withFiltrasol.total - 5897) * 100) / 100;

  assert.equal(actualDelta, expectedDelta);
  assert.ok(withFiltrasol.total < 6200, `En ?cot=... la puerta NO debe subir a $10,170; total: ${withFiltrasol.total}`);

  const backToClaro = recalculatePresupuestoWithAcabados(withFiltrasol, {
    color: 'natural',
    vidrio: 'claro6',
    apertura: 'corrediza',
  });
  assert.equal(backToClaro.total, 5897);
});

test('v1.0.87 - 5. Tarifas editables de Vidrio y Ajuste por Color de Perfil (%) se sincronizan entre Mi Taller, cotizador y ?cot=...', () => {
  assert.equal(TALLER_VIDRIO_TARIFAS_ITEMS.length, 6);
  assert.deepEqual(
    TALLER_VIDRIO_TARIFAS_ITEMS.map((i) => i.id),
    ['claro6', 'tintex6', 'filtrasol6', 'esmerilado6', 'reflecta6', 'templado']
  );

  assert.equal(TALLER_COLOR_PERFIL_AJUSTE_ITEMS.length, 5);
  assert.deepEqual(
    TALLER_COLOR_PERFIL_AJUSTE_ITEMS.map((i) => i.id),
    ['natural', 'blanco', 'negro', 'bronce', 'madera']
  );
  assert.equal(DEFAULT_AJUSTES_COLOR_PERFIL_PCT.natural, 0);

  const customTaller: TallerConfig = {
    ...DEFAULT_TALLER,
    rellenoPreciosM2: {
      'flot-claro__6': 400,
      'flot-tintex__6': 560,
      'flot-filtrasol__6': 550,
      'temp-esmerilado__6': 820,
      'flot-reflecta-azul__6': 990,
      'flot-reflecta-ambar__6': 990,
      'flot-reflecta-verde__6': 990,
      'temp-claro__9.5': 1520,
    },
    ajustesColorPerfilPct: {
      natural: 0,
      blanco: 12,
      negro: 20,
      bronce: 18,
      madera: 40,
    },
  };

  assert.equal(getTallerVidrioTarifaM2(TALLER_VIDRIO_TARIFAS_ITEMS[2], customTaller.rellenoPreciosM2), 550);
  assert.equal(getAjusteColorPerfilPct('negro', customTaller.ajustesColorPerfilPct), 20);
  assert.equal(getAjusteColorPerfilPct('bronce', customTaller.ajustesColorPerfilPct), 18);

  const acabadosCfg = buildAcabadosConfigFromTaller({
    taller: customTaller,
    colorBase: 'natural',
    vidrioBase: 'claro6',
    aperturaBase: 'corrediza',
  });

  assert.equal(acabadosCfg.vidriosPrecioM2.claro6, 400);
  assert.equal(acabadosCfg.vidriosPrecioM2.filtrasol6, 550);
  assert.equal(acabadosCfg.vidriosPrecioM2.tintex6, 560);
  assert.equal(acabadosCfg.vidriosAdicionalesPrecioM2?.esmerilado6, 820);
  assert.equal(acabadosCfg.vidriosAdicionalesPrecioM2?.reflecta6, 990);
  assert.equal(acabadosCfg.vidriosAdicionalesPrecioM2?.templado, 1520);
  assert.equal(acabadosCfg.coloresAjustePct?.negro, 20);
  assert.equal(acabadosCfg.coloresAjustePct?.bronce, 18);
  assert.ok(acabadosCfg.coloresExtraM2.negro > acabadosCfg.coloresExtraM2.blanco);
  assert.ok(acabadosCfg.coloresExtraM2.madera > acabadosCfg.coloresExtraM2.negro);

  const despiece = calcularDespiece({
    linea: '3',
    anchoCm: 100,
    altoCm: 100,
    hojas: 2,
    cantidad: 1,
    color: 'negro',
    vidrio: 'filtrasol6',
    apertura: 'corrediza',
    sentidoPuerta: 'der',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    tolerancias: getToleranciasDefaultParaLinea('3'),
  });

  const cotCustom = calcularCotizacion({
    linea: '3',
    anchoCm: 100,
    altoCm: 100,
    color: 'negro',
    vidrio: 'filtrasol6',
    relleno: getDefaultRellenoFromVidrio('filtrasol6'),
    rellenoPreciosM2: customTaller.rellenoPreciosM2,
    ajustesColorPerfilPct: customTaller.ajustesColorPerfilPct,
    modoPrecio: 'm2',
    precioInput: 2800,
    cantidad: 1,
    cobrarMinM2: false,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: 25,
    precioListaTramo: 920,
    despiece,
  });

  assert.equal(cotCustom.extraColorM2, 480);
  assert.equal(cotCustom.extraVidrioM2, 150);
  assert.equal(cotCustom.colorAjustePct, 20);
});

test('v1.0.87 - 6. Orden de sub-bloques en TallerView.tsx (debajo de Tarifas Base por m² y antes de Catálogo de Herrajes)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/TallerView.tsx'), 'utf-8');
  const idxTarifasAcc = src.indexOf('id="acc-taller-tarifas"');
  const idxTarifasBase = src.indexOf('Tarifas Base por m² ($ MXN)');
  const idxVidrioCard = src.indexOf('id="card-taller-tarifas-vidrio"');
  const idxColorCard = src.indexOf('id="card-taller-ajuste-color-perfil"');
  const idxHerrajesCard = src.indexOf('id="card-taller-catalogo-herrajes"');

  assert.ok(idxTarifasAcc > 0, 'Debe existir acc-taller-tarifas');
  assert.ok(idxTarifasBase > idxTarifasAcc, 'Tarifas Base por m² debe estar dentro del acordeón');
  assert.ok(idxVidrioCard > idxTarifasBase, 'Tarifas de Vidrio por m² debe ir debajo de Tarifas Base por m²');
  assert.ok(idxColorCard > idxVidrioCard, 'Ajuste por Color de Perfil (%) debe ir después de Tarifas de Vidrio');
  assert.ok(idxHerrajesCard > idxColorCard, 'Ambos sub-bloques deben ir antes de Catálogo de Herrajes e Insumos');
});

test('v1.0.87 - 7. Versión de app y caché sincronizada en v1.0.87 en todos los archivos', () => {
  assert.equal(APP_VERSION, '1.0.87');
  assert.equal(APP_VERSION_LABEL, 'v1.0.87');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf-8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
  const manifest = fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf-8');
  const pkg = fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8');
  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf-8');

  assert.match(sw, /const\s+APP_VERSION\s*=\s*'1\.0\.87'/);
  assert.match(html, /name="app-version"\s+content="v1\.0\.87"/);
  assert.match(html, /aluminero-pro-v1\.0\.87/);
  assert.match(html, /\/sw\.js\?v=1\.0\.87/);
  assert.match(manifest, /"version":\s*"1\.0\.87"/);
  assert.match(pkg, /"version":\s*"1\.0\.87"/);
  assert.match(viteCfg, /return\s+'1\.0\.87'/);
});
