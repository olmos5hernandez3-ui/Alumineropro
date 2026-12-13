import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LEV_MAX_CM,
  LEV_MIN_CM,
  validateLevantamientoStrictRange,
  validatePiezaDimensiones,
  validateRealisticOpeningDimensions,
} from './alumineroLogic';
import {
  convertSketchDimensionToCm,
  normalizeScannedSketchResult,
} from './levantamientoLogic';
import {
  applySketchDimensionEdit,
  convertCmToSketchUnit,
  convertSketchUnitToCm,
  validateSketchCardDimensions,
} from './sketchDimensionEditorLogic';
import {
  classifyUnifiedMainCategory,
  classifyUnifiedSubfamilia,
  filterGuidedCatalog,
  sortCatalogItems,
  UnifiedCatalogItem,
} from './catalogFilterHelpers';
import { APP_VERSION } from './appVersion';

function makeMockItem(overrides: Partial<UnifiedCatalogItem>): UnifiedCatalogItem {
  return {
    id: overrides.id || 'mock-1',
    brandId: overrides.brandId || 'herralum',
    brandLabel: overrides.brandLabel || 'Herralum',
    mainCategory: overrides.mainCategory || 'herrajes',
    subfamilia: overrides.subfamilia || 'Accesorios',
    linea: overrides.linea || 'Línea Nacional',
    tipo: overrides.tipo || 'herraje',
    clave: overrides.clave || 'CLV-1',
    nombre: overrides.nombre || 'Pieza Genérica',
    subcategoria: overrides.subcategoria || '',
    uso: overrides.uso || '',
    largoUnidad: overrides.largoUnidad || 'Pieza',
    svgArchetype: overrides.svgArchetype || 'bolsa',
    ...overrides,
  };
}

test('v1.0.75 Req 1: Recomendar App (QR) button is prominently styled in TopBarAndDrawer', () => {
  const drawerSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.match(drawerSrc, /id="btn-drawer-recomendar"/);
  assert.match(drawerSrc, /from-amber-400\s+via-amber-500\s+to-orange-500/);
  assert.match(drawerSrc, /Recomendar App \(QR\)/);
});

test('v1.0.75 Req 2: LevantamientoRapido and MultiSketchReviewCard enforce Light Mode contrast', () => {
  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  assert.match(levSrc, /tone=\{isLightMode \? 'light' : 'dark'\}/);
  assert.doesNotMatch(levSrc, /id="acc-lev-scanner"[\s\S]{0,450}tone="dark"/);

  const multiSrc = readFileSync('src/components/MultiSketchReviewCard.tsx', 'utf8');
  assert.match(multiSrc, /bg-white p-3 text-slate-900/);
  assert.match(multiSrc, /dark:bg-slate-900\/90/);

  const cssSrc = readFileSync('src/index.css', 'utf8');
  assert.match(cssSrc, /html\[data-theme="light"\] #lev-root label/);
  assert.match(cssSrc, /html\[data-theme="light"\] #lev-root \.lev-chip:not\(\.on\)/);
});

test('v1.0.75 Req 3: Range expanded to 1,200 cm (12 m) and direct sketch editing works with cm/mm/m', () => {
  assert.equal(LEV_MIN_CM, 15);
  assert.equal(LEV_MAX_CM, 1200);

  // 850 cm and 1200 cm are now valid large ventanales
  assert.equal(validateLevantamientoStrictRange(850, 240).valid, true);
  assert.equal(validateLevantamientoStrictRange(1200, 300).valid, true);
  assert.equal(validateRealisticOpeningDimensions(1200, 240, 'Ventana Corrediza').valid, true);
  assert.equal(validatePiezaDimensiones(1200, 300).valid, true);

  // Over 1200 cm still fails cleanly
  assert.equal(validateLevantamientoStrictRange(1201, 240).valid, false);
  assert.equal(validatePiezaDimensiones(1201, 240).valid, false);

  // AI sketch normalizer supports up to 1200 cm (and 12 m)
  assert.equal(convertSketchDimensionToCm('850 cm', 'cm'), 850);
  assert.equal(convertSketchDimensionToCm('1200 cm', 'cm'), 1200);
  assert.equal(convertSketchDimensionToCm('10.5 m', 'cm'), 1050);
  assert.equal(convertSketchDimensionToCm('12000 mm', 'cm'), 1200);
  assert.equal(convertSketchDimensionToCm('1250 cm', 'cm'), null);

  // Unit conversion helper roundtrips cleanly
  assert.equal(convertCmToSketchUnit(150, 'cm'), '150');
  assert.equal(convertCmToSketchUnit(150, 'mm'), '1500');
  assert.equal(convertCmToSketchUnit(150, 'm'), '1.5');
  assert.equal(convertSketchUnitToCm('1500', 'mm'), 150);
  assert.equal(convertSketchUnitToCm('8.5', 'm'), 850);
  assert.equal(convertSketchUnitToCm('1200', 'cm'), 1200);

  // Direct edit updates Ancho, Alto, Fijo Superior, and Fijo Inferior
  const base = normalizeScannedSketchResult({ anchoCm: 240, altoCm: 220, configuracionHojas: 'O-X' });
  const edited = applySketchDimensionEdit(base, {
    anchoCm: 850,
    altoCm: 260,
    fijoSuperiorAltoCm: 45,
    fijoInferiorAltoCm: 35,
  });
  assert.equal(edited.anchoCm, 850);
  assert.equal(edited.altoCm, 260);
  assert.equal(edited.anchoMm, 8500);
  assert.equal(edited.altoMm, 2600);
  assert.equal(edited.fijoSuperior.activo, true);
  assert.equal(edited.fijoSuperior.alto, 45);
  assert.equal(edited.fijoInferior?.activo, true);
  assert.equal(edited.fijoInferior?.alto, 35);
  assert.match(edited.resumenCorto, /850 × 260 cm/);
  assert.match(edited.resumenCorto, /Fijo sup\. 45 cm/);
  assert.match(edited.resumenCorto, /Fijo inf\. 35 cm/);

  // Validation catches fijos >= alto and values > 1200 cm
  assert.equal(validateSketchCardDimensions(850, 260, 45, 35).valid, true);
  assert.equal(validateSketchCardDimensions(850, 100, 60, 40).valid, false);
  assert.equal(validateSketchCardDimensions(1250, 200, 0, 0).valid, false);
});

test('v1.0.75 Req 4: Especificaciones accordion gates entire panel and color selectors are compact sub-accordions', () => {
  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  const idxOpenGate = levSrc.indexOf('{accEspecificacionesOpen && (');
  const idxQuickPanel = levSrc.indexOf('id="lev-marca-linea-quick-panel"');
  assert.ok(idxOpenGate > 0 && idxQuickPanel > idxOpenGate, 'lev-marca-linea-quick-panel must be inside accEspecificacionesOpen gate');

  assert.match(levSrc, /subAccColorPerfilOpen/);
  assert.match(levSrc, /subAccColorVidrioOpen/);
  assert.match(levSrc, /id="btn-subacc-color-perfil"/);
  assert.match(levSrc, /id="btn-subacc-color-vidrio"/);
});

test('v1.0.75 Req 5: Smart catalog sorting prioritizes most-used workshop items + A-Z and fixes Remaches vs Tornillería', () => {
  // Perfiles priority order: Cerco, Zoclo, Riel, Traslape, Bolsa, Junquillo, Mosquitero, Tubo, Ángulo, Duela, then rest A-Z
  const perfiles = [
    makeMockItem({ id: 'p-z', mainCategory: 'perfiles', tipo: 'perfil', nombre: 'Zapata Especial' }),
    makeMockItem({ id: 'p-duela', mainCategory: 'perfiles', tipo: 'perfil', nombre: 'Duela Lisa 3"' }),
    makeMockItem({ id: 'p-cerco-b', mainCategory: 'perfiles', tipo: 'perfil', nombre: 'Cerco Puerta 3"' }),
    makeMockItem({ id: 'p-cerco-a', mainCategory: 'perfiles', tipo: 'perfil', nombre: 'Cerco Chapa 2"' }),
    makeMockItem({ id: 'p-zoclo', mainCategory: 'perfiles', tipo: 'perfil', nombre: 'Zoclo Cabezal 3"' }),
    makeMockItem({ id: 'p-riel', mainCategory: 'perfiles', tipo: 'perfil', nombre: 'Riel Adicional' }),
    makeMockItem({ id: 'p-traslape', mainCategory: 'perfiles', tipo: 'perfil', nombre: 'Traslape 3"' }),
    makeMockItem({ id: 'p-bolsa', mainCategory: 'perfiles', tipo: 'perfil', nombre: 'Bolsa Escalonada' }),
    makeMockItem({ id: 'p-junquillo', mainCategory: 'perfiles', tipo: 'perfil', nombre: 'Junquillo Curvo' }),
    makeMockItem({ id: 'p-mosq', mainCategory: 'perfiles', tipo: 'perfil', nombre: 'Mosquitero Corredizo' }),
    makeMockItem({ id: 'p-tubo', mainCategory: 'perfiles', tipo: 'perfil', nombre: 'Tubo Rectangular 2x1' }),
    makeMockItem({ id: 'p-ang', mainCategory: 'perfiles', tipo: 'perfil', nombre: 'Ángulo 1x1' }),
    makeMockItem({ id: 'p-a', mainCategory: 'perfiles', tipo: 'perfil', nombre: 'Adaptador Universal' }),
  ];

  const sortedMostUsed = sortCatalogItems(perfiles, 'mas_usados', 'perfiles');
  assert.deepEqual(
    sortedMostUsed.map((x) => x.nombre),
    [
      'Cerco Chapa 2"',
      'Cerco Puerta 3"',
      'Zoclo Cabezal 3"',
      'Riel Adicional',
      'Traslape 3"',
      'Bolsa Escalonada',
      'Junquillo Curvo',
      'Mosquitero Corredizo',
      'Tubo Rectangular 2x1',
      'Ángulo 1x1',
      'Duela Lisa 3"',
      'Adaptador Universal',
      'Zapata Especial',
    ]
  );

  const sortedAZ = sortCatalogItems(perfiles, 'az', 'perfiles');
  assert.equal(sortedAZ[0].nombre, 'Adaptador Universal');
  assert.equal(sortedAZ[sortedAZ.length - 1].nombre, 'Zoclo Cabezal 3"');

  // Herrajes priority order: Carretilla, Jaladera, Cerradura, Bisagra, Brazo, Felpa, Vinil, Escuadra, Tornillo, Remache
  const herrajes = [
    makeMockItem({ id: 'h-rem', nombre: 'Remache Pop 46 Negro' }),
    makeMockItem({ id: 'h-tor', nombre: 'Tornillo Inox #8' }),
    makeMockItem({ id: 'h-esc', nombre: 'Escuadra de Armado' }),
    makeMockItem({ id: 'h-vin', nombre: 'Vinil Cuña #11' }),
    makeMockItem({ id: 'h-fel', nombre: 'Felpa Gris 5x5' }),
    makeMockItem({ id: 'h-bra', nombre: 'Brazo de Proyección 14"' }),
    makeMockItem({ id: 'h-bis', nombre: 'Bisagra Europea 2 Palas' }),
    makeMockItem({ id: 'h-cer', nombre: 'Cerradura Multipunto' }),
    makeMockItem({ id: 'h-jal', nombre: 'Jaladera Embutida' }),
    makeMockItem({ id: 'h-car', nombre: 'Carretilla Doble Balero' }),
  ];
  const sortedHerrajes = sortCatalogItems(herrajes, 'mas_usados', 'herrajes');
  assert.deepEqual(
    sortedHerrajes.map((x) => x.nombre),
    [
      'Carretilla Doble Balero',
      'Jaladera Embutida',
      'Cerradura Multipunto',
      'Bisagra Europea 2 Palas',
      'Brazo de Proyección 14"',
      'Felpa Gris 5x5',
      'Vinil Cuña #11',
      'Escuadra de Armado',
      'Tornillo Inox #8',
      'Remache Pop 46 Negro',
    ]
  );

  // Remaches vs Tornillería classification bug fix:
  // A rivet whose description mentions "escuadras y jaladeras" MUST be classified as 'Remaches'
  const rivetCat = classifyUnifiedMainCategory({
    tipo: 'herraje',
    nombre: 'Remache Pop 46 Blanco',
    uso: 'Armado de escuadras, jaladeras y cancel de baño con vinil',
  });
  assert.equal(rivetCat, 'herrajes');
  const rivetSub = classifyUnifiedSubfamilia(
    {
      nombre: 'Remache Pop 46 Blanco',
      uso: 'Armado de escuadras, jaladeras y perfiles',
    },
    'herrajes'
  );
  assert.equal(rivetSub, 'Remaches');

  // A screw misgrouped under cloudCategoria='Remaches' MUST classify into 'Tornillería'
  const misgroupedScrewSub = classifyUnifiedSubfamilia(
    {
      nombre: 'Tornillo Pija Fijadora #8 x 1"',
      cloudCategoria: 'Remaches',
      uso: 'Remaches y fijación',
    },
    'herrajes'
  );
  assert.equal(misgroupedScrewSub, 'Tornillería');

  // Filtering Remaches includes all rivets (even with variant descriptions) and excludes misgrouped screws & handles mentioning "con remaches"
  const testItems = [
    makeMockItem({ id: 'r1', nombre: 'Remache Pop 46 Negro', subfamilia: 'Remaches' }),
    makeMockItem({ id: 'r2', nombre: 'Caja 500 pzas 44 Aluminio', uso: 'Remache ciego aluminio natural', subfamilia: 'Accesorios' }),
    makeMockItem({ id: 's1', nombre: 'Tornillo Cabeza Fijadora #10', subfamilia: 'Remaches', uso: 'Remaches' }),
    makeMockItem({ id: 'm1', nombre: 'Manija con cerradura', uso: 'Fijación con remaches o tornillos', subfamilia: 'Cierres y Manillas' }),
  ];
  const remachesFiltered = filterGuidedCatalog({
    items: testItems,
    mainCategory: 'herrajes',
    brandId: 'all',
    subfamilia: 'Remaches',
    globalQuery: '',
  });
  assert.deepEqual(remachesFiltered.map((x) => x.id), ['r1', 'r2']);

  const tornilleriaFiltered = filterGuidedCatalog({
    items: testItems,
    mainCategory: 'herrajes',
    brandId: 'all',
    subfamilia: 'Tornillería',
    globalQuery: '',
  });
  assert.deepEqual(tornilleriaFiltered.map((x) => x.id), ['s1']);
});

test('v1.0.75 Req 6 & Safety: Cache version is 1.0.75 and Admin access stays intact', () => {
  assert.equal(APP_VERSION, '1.0.75');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.75';/);
  const htmlSrc = readFileSync('index.html', 'utf8');
  assert.match(htmlSrc, /content="v1\.0\.75"/);
  assert.match(htmlSrc, /\/sw\.js\?v=1\.0\.75/);

  // Security sanity check: AdminGateModal and real admin auth functions in alumineroLogic remain intact
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.ok(adminGateSrc.includes('verifyAdminAccessCredential'), 'AdminGateModal must use verifyAdminAccessCredential');
  const logicSrc = readFileSync('src/utils/alumineroLogic.ts', 'utf8');
  assert.ok(logicSrc.includes('Olmos0310'), 'Master PIN Olmos0310 must remain intact');
  assert.ok(logicSrc.includes('OlmosHer1983'), 'Direct admin URL ?Admin=OlmosHer1983 must remain intact');
});
