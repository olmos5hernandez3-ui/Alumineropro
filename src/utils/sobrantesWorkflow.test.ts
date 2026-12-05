import test from 'node:test';
import assert from 'node:assert/strict';
import {
  approveQuoteAndDeductInventory,
  buildSobranteAddedAlert,
  cmToMm,
  computeQuoteMaterialPlan,
  ensureSobrantePerfilFolios,
  filterSobrantesPerfil,
  filterSobrantesVidrio,
  getNextSobrantePerfilFolio,
  getNextSobranteVidrioFolio,
  mmToCm,
  releaseQuoteCommitments,
  reserveQuoteMaterials,
} from './sobrantesWorkflow';
import type { PartidaObra } from './alumineroLogic';
import type { CotizacionGuardada, SobranteItem, SobranteVidrioItem } from './storageHelpers';

test('PR-X and VR-X sequential folios and alert copy', () => {
  assert.equal(getNextSobrantePerfilFolio([]), 'PR-1');
  assert.equal(
    getNextSobrantePerfilFolio([{ folioEtiqueta: 'PR-1' }, { folioEtiqueta: 'PR-3' }]),
    'PR-4'
  );
  assert.equal(getNextSobranteVidrioFolio([{ folioEtiqueta: 'VR-2' }]), 'VR-3');
  assert.equal(
    buildSobranteAddedAlert('PR-4', 'Estante B · Pasillo 3'),
    '✅ Sobrante agregado — Marca tus piezas con su etiqueta: PR-4 (Ubicación: Estante B · Pasillo 3)'
  );
  assert.equal(cmToMm(18.5), 185);
  assert.equal(mmToCm(185), 18.5);
});

test('allows tiny skylight remnants without minimum size and filters by label/aisle/availability', () => {
  const perfiles: SobranteItem[] = ensureSobrantePerfilFolios([
    {
      id: 'p1',
      folioEtiqueta: 'PR-1',
      marca: 'Cuprum',
      linea: '3',
      perfilId: 'cabezal',
      perfilNombre: 'Cabezal 3"',
      color: 'negro',
      largoM: 0.18, // 18 cm tragaluz piece!
      cantidad: 2,
      ubicacionTaller: 'Estante B · Pasillo 3',
      fecha: '01/05/2026',
    },
    {
      id: 'p2',
      folioEtiqueta: 'PR-2',
      marca: 'Indalum',
      linea: '3',
      perfilId: 'jamba',
      perfilNombre: 'Jamba 3"',
      color: 'blanco',
      largoM: 1.85,
      cantidad: 1,
      ubicacionTaller: 'Rack C · Pasillo 1',
      comprometidoFolio: 'COT-2026-010',
      comprometidoCliente: 'Arq. Torres',
      fecha: '01/05/2026',
    },
  ]);

  assert.equal(filterSobrantesPerfil(perfiles, 'Pasillo 3', 'todos').length, 1);
  assert.equal(filterSobrantesPerfil(perfiles, '180 mm', 'disponibles').length, 1);
  assert.equal(filterSobrantesPerfil(perfiles, '', 'comprometidos')[0].folioEtiqueta, 'PR-2');

  const vidrios: SobranteVidrioItem[] = [
    {
      id: 'v1',
      folioEtiqueta: 'VR-1',
      tipo: 'Claro',
      espesorMm: 6,
      acabadoColor: 'Transparente',
      baseCm: 22,
      alturaCm: 28,
      cantidad: 1,
      ubicacionTaller: 'Caballete 2',
      fecha: '01/05/2026',
    },
  ];
  assert.equal(filterSobrantesVidrio(vidrios, 'VR-1', 'disponibles').length, 1);
  assert.equal(filterSobrantesVidrio(vidrios, 'Caballete 2', 'comprometidos').length, 0);
});

test('full lifecycle: reserve on pending quote -> conflict detection -> release on reject -> deduct & update remainder preserving PR-X/VR-X on approve', () => {
  const partida = {
    id: 'pt-1',
    categoria: 'ventanas',
    linea: '3',
    area: 'Sala',
    etiqueta: 'V-1',
    anchoCm: 100,
    altoCm: 100,
    color: 'negro',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    modoPrecio: 'm2',
    precioInput: 2500,
    cobrarMinM2: false,
    extraPct: 0,
    totalLinea: 2500,
    despiece: {
      perfiles: [
        { perfilId: 'cabezal', nombre: 'Cabezal', pzas: 1, medidaCm: 120 },
        { perfilId: 'jamba', nombre: 'Jamba', pzas: 2, medidaCm: 200 },
      ],
      vidrios: [],
    },
  } as unknown as PartidaObra;

  const inventario: Record<string, number> = {
    '3__jamba__negro': 4,
  };

  const sobrantesPerfil: SobranteItem[] = [
    {
      id: 'sob-p1',
      folioEtiqueta: 'PR-4',
      marca: 'Cuprum',
      linea: '3',
      perfilId: 'cabezal',
      perfilNombre: 'Cabezal 3"',
      color: 'negro',
      largoM: 2.5, // 250 cm; we need 120 cm -> should leave 130 cm keeping PR-4!
      cantidad: 1,
      ubicacionTaller: 'Estante B · Pasillo 3',
      fecha: '01/05/2026',
    },
  ];

  const sobrantesVidrio: SobranteVidrioItem[] = [
    {
      id: 'sob-v1',
      folioEtiqueta: 'VR-2',
      tipo: 'Claro',
      espesorMm: 6,
      acabadoColor: 'Transparente',
      baseCm: 120,
      alturaCm: 150,
      cantidad: 1, // cut 50x100 -> leaves 70x150 keeping VR-2!
      ubicacionTaller: 'Caballete A',
      fecha: '01/05/2026',
    },
  ];

  // 1) Compute plan & reserve for COT-2026-001
  const plan1 = computeQuoteMaterialPlan({
    partidas: [partida],
    inventario,
    sobrantesPerfil,
    sobrantesVidrio,
    obrasAprobadas: [],
    currentQuoteFolio: 'COT-2026-001',
  });
  assert.equal(plan1.conflictos.length, 0);
  assert.equal(plan1.compromisosSobrantesPerfil.length, 1);
  assert.equal(plan1.compromisosSobrantesPerfil[0].folioEtiqueta, 'PR-4');
  assert.equal(plan1.compromisosSobrantesVidrio[0].folioEtiqueta, 'VR-2');
  assert.equal(plan1.compromisosTramos[0].perfilId, 'jamba');
  assert.equal(plan1.compromisosTramos[0].tramos, 1);

  const reserved = reserveQuoteMaterials({
    folio: 'COT-2026-001',
    cliente: 'Casa Morales',
    plan: plan1,
    sobrantesPerfil,
    sobrantesVidrio,
    obrasAprobadas: [],
  });
  assert.equal(reserved.nextSobrantesPerfil[0].comprometidoFolio, 'COT-2026-001');
  assert.equal(reserved.nextSobrantesVidrio[0].comprometidoFolio, 'COT-2026-001');
  assert.equal(reserved.nextObrasAprobadas.length, 1);

  // 2) Second quote trying to use same PR-4 / VR-2 detects conflict with COT-2026-001
  const plan2 = computeQuoteMaterialPlan({
    partidas: [partida],
    inventario,
    sobrantesPerfil: reserved.nextSobrantesPerfil,
    sobrantesVidrio: reserved.nextSobrantesVidrio,
    obrasAprobadas: reserved.nextObrasAprobadas,
    currentQuoteFolio: 'COT-2026-002',
  });
  assert.ok(plan2.conflictos.some((c) => c.etiqueta === 'PR-4' && c.folioConflictivo === 'COT-2026-001'));
  assert.ok(plan2.conflictos.some((c) => c.etiqueta === 'VR-2' && c.folioConflictivo === 'COT-2026-001'));

  // 3) Rejecting COT-2026-001 releases all commitments
  const released = releaseQuoteCommitments({
    folio: 'COT-2026-001',
    sobrantesPerfil: reserved.nextSobrantesPerfil,
    sobrantesVidrio: reserved.nextSobrantesVidrio,
    obrasAprobadas: reserved.nextObrasAprobadas,
  });
  assert.equal(released.nextSobrantesPerfil[0].comprometidoFolio, undefined);
  assert.equal(released.nextSobrantesVidrio[0].comprometidoFolio, undefined);
  assert.equal(released.nextObrasAprobadas.length, 0);

  // 4) Re-reserve and approve -> deducts full bars & updates PR-4 / VR-2 remainders keeping their labels
  const cotizacion: CotizacionGuardada = {
    id: 'cot-1',
    folio: 'COT-2026-001',
    fecha: '01/05/2026',
    cliente: 'Casa Morales',
    total: 2500,
    estado: 'enviada',
    compromisosTramos: plan1.compromisosTramos,
    compromisosSobrantesPerfil: plan1.compromisosSobrantesPerfil,
    compromisosSobrantesVidrio: plan1.compromisosSobrantesVidrio,
    createdAt: Date.now(),
  };

  const approved = approveQuoteAndDeductInventory({
    cotizacion,
    inventario,
    sobrantesPerfil: reserved.nextSobrantesPerfil,
    sobrantesVidrio: reserved.nextSobrantesVidrio,
    obrasAprobadas: reserved.nextObrasAprobadas,
  });

  assert.equal(approved.resumen.alreadyDeducted, false);
  assert.equal(approved.nextInventario['3__jamba__negro'], 3);
  assert.equal(approved.nextSobrantesPerfil.length, 1);
  assert.equal(approved.nextSobrantesPerfil[0].folioEtiqueta, 'PR-4');
  assert.equal(approved.nextSobrantesPerfil[0].largoM, 1.3); // 250cm - 120cm = 130cm
  assert.equal(approved.nextSobrantesPerfil[0].comprometidoFolio, undefined);
  assert.equal(approved.nextSobrantesVidrio.length, 1);
  assert.equal(approved.nextSobrantesVidrio[0].folioEtiqueta, 'VR-2');
  assert.equal(approved.nextSobrantesVidrio[0].baseCm, 70); // 120 - 50
  assert.equal(approved.nextSobrantesVidrio[0].alturaCm, 150);
  assert.equal(approved.nextObrasAprobadas.length, 0);
});
