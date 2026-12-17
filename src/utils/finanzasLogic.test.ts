import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularDespiece, getToleranciasDefaultParaLinea } from './alumineroLogic';
import { CotizacionGuardada, DEFAULT_TALLER } from './storageHelpers';
import {
  buildReciboPagoWhatsappText,
  computeFinanzasResumen,
  computeProjectMaterialCost,
  deleteGastoTaller,
  deletePagoTaller,
  getProyectoPaymentStatus,
  getSuggestedAnticipoAmount,
  isDateInFinanzasPeriodo,
  issueNextReciboFolio,
  loadGastosTaller,
  loadPagosTaller,
  MANDATORY_TICKET_FOOTER_NOTE,
  peekNextReciboFolio,
  recordPagoTaller,
  upsertGastoTaller,
  validateGastoDraft,
  validatePagoDraft,
} from './finanzasLogic';

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
  };
}

function makeSampleCotizacion(overrides: Partial<CotizacionGuardada> = {}): CotizacionGuardada {
  const despiece = calcularDespiece({
    linea: '3',
    anchoCm: 150,
    altoCm: 120,
    color: 'blanco',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 2,
    tolerancias: getToleranciasDefaultParaLinea('3'),
  });

  return {
    id: 'cot-test-1',
    folio: 'COT-2026-001',
    fecha: '15/12/2026',
    cliente: 'Residencial Las Palmas',
    telefono: '5512345678',
    direccion: 'Av. Reforma 450, CDMX',
    total: 10000,
    piezasCount: 2,
    anticipoPct: 50,
    tiempoEntrega: '10 días hábiles',
    estado: 'aprobada',
    aprobadaAt: new Date('2026-12-10T12:00:00Z').getTime(),
    createdAt: new Date('2026-12-10T12:00:00Z').getTime(),
    partidas: [
      {
        id: 'p1',
        categoria: 'ventanas',
        linea: '3',
        area: 'Sala',
        etiqueta: 'V-01',
        anchoCm: 150,
        altoCm: 120,
        color: 'blanco',
        vidrio: 'claro6',
        hojas: 2,
        apertura: 'corrediza',
        sentidoPuerta: 'izq',
        puertaIntermedio: false,
        puertaEconomica: false,
        invertido: false,
        cantidad: 2,
        modoPrecio: 'm2',
        precioInput: 2500,
        cobrarMinM2: true,
        extraPct: 0,
        totalLinea: 10000,
        despiece,
      },
    ],
    ...overrides,
  };
}

test('sequential REC-001, REC-002 folios increment cleanly without collisions', () => {
  const storage = createMemoryStorage();
  assert.equal(peekNextReciboFolio(storage), 'REC-001');
  assert.equal(issueNextReciboFolio(storage), 'REC-001');
  assert.equal(peekNextReciboFolio(storage), 'REC-002');
  assert.equal(issueNextReciboFolio(storage), 'REC-002');
});

test('period filtering handles este_mes, mes_anterior (including Jan->Dec rollover), and todo', () => {
  const decNow = new Date('2026-12-16T15:00:00Z').getTime();
  assert.equal(isDateInFinanzasPeriodo('2026-12-01', 'este_mes', decNow), true);
  assert.equal(isDateInFinanzasPeriodo('2026-11-30', 'este_mes', decNow), false);
  assert.equal(isDateInFinanzasPeriodo('2026-11-15', 'mes_anterior', decNow), true);
  assert.equal(isDateInFinanzasPeriodo('2026-10-31', 'mes_anterior', decNow), false);
  assert.equal(isDateInFinanzasPeriodo('2025-05-10', 'todo', decNow), true);

  const janNow = new Date('2027-01-10T15:00:00Z').getTime();
  assert.equal(isDateInFinanzasPeriodo('2026-12-20', 'mes_anterior', janNow), true);
  assert.equal(isDateInFinanzasPeriodo('2027-01-02', 'mes_anterior', janNow), false);
});

test('computeProjectMaterialCost computes real profiles + glass + hardware cost from partidas and estimates for legacy quotes', () => {
  const cotWithPartidas = makeSampleCotizacion();
  const realCost = computeProjectMaterialCost(cotWithPartidas, DEFAULT_TALLER);
  assert.equal(realCost.esEstimado, false);
  assert.ok(realCost.costoAluminio > 0);
  assert.ok(realCost.costoVidrio > 0);
  assert.ok(realCost.costoHerrajes > 0);
  assert.equal(
    realCost.costoMaterialTotal,
    Math.round((realCost.costoAluminio + realCost.costoVidrio + realCost.costoHerrajes) * 100) / 100
  );

  const legacyCot = makeSampleCotizacion({ id: 'cot-legacy', partidas: undefined, total: 10000 });
  const estCost = computeProjectMaterialCost(legacyCot, DEFAULT_TALLER);
  assert.equal(estCost.esEstimado, true);
  assert.ok(estCost.costoMaterialTotal > 4000 && estCost.costoMaterialTotal <= 7500);
});

test('financial dashboard accurately separates material protected, extra expenses, cash profit, and profit to collect across anticipo -> abono -> liquidacion', () => {
  const storage = createMemoryStorage();
  const nowMs = new Date('2026-12-16T15:00:00Z').getTime();
  // Legacy quote without partidas where utilidadManoObraPct=50 => est material = min(7200, 10000/1.5=6666.67)
  // Let's use utilidadManoObraPct=66.6667 => est material = 6000 exact!
  const taller = { ...DEFAULT_TALLER, utilidadManoObraPct: 66.6666667, anticipoDefaultPct: 50 };
  const cot = makeSampleCotizacion({
    id: 'cot-fin-1',
    partidas: undefined,
    total: 10000,
    anticipoPct: 50,
  });

  const matInfo = computeProjectMaterialCost(cot, taller);
  assert.equal(matInfo.costoMaterialTotal, 6000);

  // Suggested anticipo is 50% = $5,000
  const suggested = getSuggestedAnticipoAmount(cot, taller, 0);
  assert.equal(suggested.pct, 50);
  assert.equal(suggested.montoSugerido, 5000);
  assert.equal(suggested.saldoPendiente, 10000);

  // Step 1: Record $5,000 Anticipo + $500 linked expense
  const { created: rec1 } = recordPagoTaller(
    {
      cotizacion: cot,
      tipo: 'anticipo',
      metodoPago: 'transferencia',
      monto: 5000,
      fecha: '2026-12-12',
    },
    storage
  );
  assert.equal(rec1.folio, 'REC-001');
  assert.equal(rec1.saldoPendienteSnapshot, 5000);

  upsertGastoTaller(
    {
      concepto: 'Silicón y pijas',
      categoria: 'material_consumibles',
      monto: 500,
      fecha: '2026-12-13',
      cotizacionId: cot.id,
      cotizacionFolio: cot.folio,
      clienteNombre: cot.cliente,
    },
    storage
  );

  let resumen = computeFinanzasResumen({
    cotizaciones: [cot],
    pagos: loadPagosTaller(storage),
    gastos: loadGastosTaller(storage),
    taller,
    periodo: 'este_mes',
    nowMs,
  });
  assert.equal(resumen.totalCobrado, 5000);
  assert.equal(resumen.destinadoAMaterial, 6000);
  assert.equal(resumen.anticipoComprometidoMaterial, 5000); // 100% of advance protected for material
  assert.equal(resumen.gastosExtra, 500);
  assert.equal(resumen.gananciaLibreReal, -1500);
  assert.equal(resumen.gananciaDisponibleCaja, 0); // No free cash yet
  assert.equal(resumen.gananciaPorCobrar, 3500); // 10,000 - 6,000 - 500 = 3,500 pending

  // Step 2: Record $2,000 Abono Intermedio (total paid = $7,000 -> exceeds $6,000 material + $500 expense -> $500 free cash)
  const { created: rec2 } = recordPagoTaller(
    {
      cotizacion: cot,
      tipo: 'abono',
      metodoPago: 'efectivo',
      monto: 2000,
      fecha: '2026-12-14',
    },
    storage
  );
  assert.equal(rec2.folio, 'REC-002');
  assert.equal(rec2.pagadoAcumuladoSnapshot, 7000);
  assert.equal(rec2.saldoPendienteSnapshot, 3000);

  resumen = computeFinanzasResumen({
    cotizaciones: [cot],
    pagos: loadPagosTaller(storage),
    gastos: loadGastosTaller(storage),
    taller,
    periodo: 'este_mes',
    nowMs,
  });
  assert.equal(resumen.totalCobrado, 7000);
  assert.equal(resumen.anticipoComprometidoMaterial, 6000);
  assert.equal(resumen.gananciaLibreReal, 500);
  assert.equal(resumen.gananciaDisponibleCaja, 500);
  assert.equal(resumen.gananciaPorCobrar, 3000);

  // Step 3: Record $3,000 Liquidación Total -> LIQUIDADO, $0 saldo pendiente, $3,500 profit in cash
  const { created: rec3 } = recordPagoTaller(
    {
      cotizacion: cot,
      tipo: 'liquidacion',
      metodoPago: 'deposito',
      monto: 3000,
      fecha: '2026-12-16',
    },
    storage
  );
  assert.equal(rec3.folio, 'REC-003');
  assert.equal(rec3.saldoPendienteSnapshot, 0);

  const status = getProyectoPaymentStatus(cot, loadPagosTaller(storage));
  assert.equal(status.liquidado, true);
  assert.equal(status.saldoPendiente, 0);
  assert.equal(status.porcentajePagado, 100);

  // Add a $200 general workshop expense (unlinked)
  const { saved: generalExp } = upsertGastoTaller(
    {
      concepto: 'Gasolina camioneta',
      categoria: 'flete_gasolina',
      monto: 200,
      fecha: '2026-12-16',
    },
    storage
  );

  resumen = computeFinanzasResumen({
    cotizaciones: [cot],
    pagos: loadPagosTaller(storage),
    gastos: loadGastosTaller(storage),
    taller,
    periodo: 'este_mes',
    nowMs,
  });
  assert.equal(resumen.totalCobrado, 10000);
  assert.equal(resumen.destinadoAMaterial, 6000);
  assert.equal(resumen.gastosExtra, 700);
  assert.equal(resumen.gastosVinculados, 500);
  assert.equal(resumen.gastosGenerales, 200);
  assert.equal(resumen.gananciaLibreReal, 3300);
  assert.equal(resumen.gananciaDisponibleCaja, 3300);
  assert.equal(resumen.gananciaPorCobrar, 0);
  assert.equal(resumen.proyectosLiquidadosCount, 1);

  // Edit & Delete expense works cleanly
  upsertGastoTaller(
    {
      id: generalExp.id,
      concepto: 'Gasolina camioneta',
      categoria: 'flete_gasolina',
      monto: 350,
      fecha: '2026-12-16',
    },
    storage
  );
  assert.equal(loadGastosTaller(storage).find((g) => g.id === generalExp.id)?.monto, 350);

  deleteGastoTaller(generalExp.id, storage);
  assert.equal(loadGastosTaller(storage).length, 1);

  deletePagoTaller(rec3.id, storage);
  assert.equal(getProyectoPaymentStatus(cot, loadPagosTaller(storage)).liquidado, false);
});

test('validators reject invalid expense and payment drafts and WhatsApp message includes mandatory footer note', () => {
  assert.ok(validateGastoDraft({ concepto: '', monto: 100, fecha: '2026-12-16' }));
  assert.ok(validateGastoDraft({ concepto: 'Silicón', monto: 0, fecha: '2026-12-16' }));
  assert.equal(validateGastoDraft({ concepto: 'Silicón', monto: 250, fecha: '2026-12-16' }), null);

  assert.ok(
    validatePagoDraft({
      monto: 0,
      tipo: 'anticipo',
      saldoPendienteActual: 5000,
      clienteNombre: 'Juan',
    })
  );
  assert.ok(
    validatePagoDraft({
      monto: 1000,
      tipo: 'liquidacion',
      saldoPendienteActual: 5000,
      clienteNombre: 'Juan',
    })
  );
  assert.equal(
    validatePagoDraft({
      monto: 5000,
      tipo: 'liquidacion',
      saldoPendienteActual: 5000,
      clienteNombre: 'Juan',
    }),
    null
  );

  const storage = createMemoryStorage();
  const cot = makeSampleCotizacion();
  const { created } = recordPagoTaller(
    {
      cotizacion: cot,
      tipo: 'anticipo',
      metodoPago: 'transferencia',
      monto: 5000,
      fecha: '2026-12-16',
    },
    storage
  );
  const waText = buildReciboPagoWhatsappText({
    pago: created,
    taller: { ...DEFAULT_TALLER, nombre: 'Aluminios del Norte', tel: '5511223344' },
  });
  assert.ok(waText.includes('REC-001'));
  assert.ok(waText.includes('Aluminios del Norte'));
  assert.ok(waText.includes(MANDATORY_TICKET_FOOTER_NOTE));
  assert.ok(waText.includes('Transferencia'));
});
