import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildPresupuestoInteractivoFromHoja,
  recalculatePresupuestoWithAcabados,
  buildSendInteractiveQuoteToClientWhatsappUrl,
} from './presupuestoInteractivo';
import {
  canPartidaSwitchCorredizaProyeccion,
  getAperturaOriginalLabel,
} from './presupuestoAcabadosLogic';
import {
  buildEditableHojaFromCotizacionConPreciosVigentes,
  getCotizacionVigenciaStatus,
  prepareCotizacionForResend,
} from './historialCotizacionActions';
import { buildPartidasForModulacionFromCotizacion } from './cotizacionToModulacion';
import { normalizeScannedSketchPieces } from './levantamientoLogic';
import {
  DEFAULT_TALLER,
  type CotizacionGuardada,
  type HojaState,
} from './storageHelpers';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';

const ROOT = process.cwd();

test('1. Bank details block (Copiar CLABE) is preserved and positioned between Total/Anticipo and Approve button', () => {
  const doc = buildPresupuestoInteractivoFromHoja({
    id: 'COT-BANK84',
    folio: 'COT-2026-0084',
    taller: {
      ...DEFAULT_TALLER,
      banco: 'BBVA México',
      titularCuenta: 'Juan Pérez Aluminio',
      clabeTarjeta: '012180001234567890',
    },
    hoja: {
      proyecto: 'Casa Lomas',
      clienteTel: '3312345678',
      clienteDir: 'Av. Patria 100',
      descuentoPct: 0,
      incluirIva: false,
      anticipoPct: 50,
      vigenciaDias: 8,
      tiempoEntrega: '5 días hábiles',
      partidas: [
        {
          id: 'p-1',
          etiqueta: 'Ventana Sala',
          area: 'Sala',
          linea: '3',
          color: 'natural',
          vidrio: 'claro6',
          apertura: 'corrediza',
          anchoCm: 150,
          altoCm: 120,
          cantidad: 1,
          totalLinea: 3500,
          cobrarMinM2: false,
        } as unknown as HojaState['partidas'][number],
      ],
    },
  });

  assert.equal(doc.banco, 'BBVA México');
  assert.equal(doc.titularCuenta, 'Juan Pérez Aluminio');
  assert.equal(doc.clabeTarjeta, '012180001234567890');

  const viewSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/PresupuestoInteractivoView.tsx'),
    'utf-8'
  );
  const idxTotal = viewSrc.indexOf('id="presupuesto-interactivo-anticipo"');
  const idxBanco = viewSrc.indexOf('id="presupuesto-interactivo-banco-card"');
  const idxCopyBtn = viewSrc.indexOf('id="btn-presupuesto-copiar-clabe"');
  const idxApprove = viewSrc.indexOf('id="btn-presupuesto-aprobar"');
  assert.ok(idxTotal > 0 && idxBanco > idxTotal && idxCopyBtn > idxBanco && idxApprove > idxCopyBtn);
  assert.ok(viewSrc.includes('DATOS PARA DEPÓSITO / TRANSFERENCIA DE ANTICIPO'));
  assert.ok(viewSrc.includes('data-preserve-light="true"'));

  const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf-8');
  assert.ok(cssSrc.includes('#presupuesto-interactivo-banco-card'));

  const cloudSyncSrc = fs.readFileSync(path.join(ROOT, 'src/utils/cloudSync.ts'), 'utf-8');
  assert.ok(cloudSyncSrc.includes('...(banco ? { banco } : {})'));
  assert.ok(cloudSyncSrc.includes('...(titularCuenta ? { titularCuenta } : {})'));
  assert.ok(cloudSyncSrc.includes('...(clabeTarjeta ? { clabeTarjeta } : {})'));
});

test('2. Client opening selector (Corrediza / Proyección) respects fixed and pure casement items without overwriting them', () => {
  assert.equal(canPartidaSwitchCorredizaProyeccion({ aperturaOriginal: 'corrediza' }), true);
  assert.equal(canPartidaSwitchCorredizaProyeccion({ aperturaOriginal: 'proyeccion' }), true);
  assert.equal(canPartidaSwitchCorredizaProyeccion({ aperturaOriginal: 'fija' }), false);
  assert.equal(canPartidaSwitchCorredizaProyeccion({ aperturaOriginal: 'abatible' }), false);
  assert.equal(canPartidaSwitchCorredizaProyeccion({ lineaId: 'puerta-3' }), false);
  assert.equal(getAperturaOriginalLabel('fija'), 'Fija');
  assert.equal(getAperturaOriginalLabel('abatible'), 'Abatible');

  const mixedDoc = buildPresupuestoInteractivoFromHoja({
    id: 'COT-MIX84',
    folio: 'COT-2026-0085',
    taller: DEFAULT_TALLER,
    permitirCambioAcabados: true,
    hoja: {
      proyecto: 'Proyecto Mixto',
      clienteTel: '',
      clienteDir: '',
      descuentoPct: 0,
      incluirIva: false,
      anticipoPct: 50,
      vigenciaDias: 8,
      tiempoEntrega: '5 días',
      partidas: [
        {
          id: 'p-corr',
          etiqueta: 'Ventana Sala',
          area: 'Sala',
          linea: '3',
          color: 'natural',
          vidrio: 'claro6',
          apertura: 'corrediza',
          anchoCm: 150,
          altoCm: 120,
          cantidad: 1,
          totalLinea: 3600,
          cobrarMinM2: false,
        } as unknown as HojaState['partidas'][number],
        {
          id: 'p-fija',
          etiqueta: 'Ventana Fija Escalera',
          area: 'Escalera',
          linea: '3',
          color: 'natural',
          vidrio: 'claro6',
          apertura: 'fija',
          anchoCm: 100,
          altoCm: 180,
          cantidad: 1,
          totalLinea: 2800,
          cobrarMinM2: false,
        } as unknown as HojaState['partidas'][number],
        {
          id: 'p-abat',
          etiqueta: 'Ventana Abatible Cocina',
          area: 'Cocina',
          linea: 'euro-50',
          color: 'natural',
          vidrio: 'claro6',
          apertura: 'abatible',
          anchoCm: 90,
          altoCm: 110,
          cantidad: 1,
          totalLinea: 3100,
          cobrarMinM2: false,
        } as unknown as HojaState['partidas'][number],
      ],
    },
  });

  const switchedToProy = recalculatePresupuestoWithAcabados(mixedDoc, {
    color: 'natural',
    vidrio: 'claro6',
    apertura: 'proyeccion',
  });

  const corrItem = switchedToProy.partidas[0];
  const fijaItem = switchedToProy.partidas[1];
  const abatItem = switchedToProy.partidas[2];

  assert.ok(corrItem.detalle.includes('Proyección'));
  assert.ok(corrItem.totalLinea > 3600, 'Switchable sliding window updates price for Proyección');

  assert.ok(fijaItem.detalle.includes('Fija'));
  assert.equal(fijaItem.detalle.includes('Proyección'), false);
  assert.equal(fijaItem.detalle.includes('Corrediza'), false);
  assert.equal(fijaItem.totalLinea, 2800, 'Fixed window keeps exact price when toggling opening');

  assert.ok(abatItem.detalle.includes('Abatible'));
  assert.equal(abatItem.detalle.includes('Proyección'), false);
  assert.equal(abatItem.totalLinea, 3100, 'Pure casement window keeps exact price when toggling opening');

  // Also check Modulación y Corte mapping respects fija/abatible
  const modRes = buildPartidasForModulacionFromCotizacion({
    cotizacion: {
      id: 'c-mix',
      folio: 'COT-85',
      fecha: '14/12/2026',
      createdAt: Date.now(),
      cliente: 'Mix',
      total: switchedToProy.total,
      piezasCount: 3,
      estado: 'aprobada',
      acabadosSeleccionados: {
        colorLabel: 'Natural',
        vidrioLabel: 'Claro 6 mm',
        aperturaLabel: 'Proyección',
      },
      partidas: [
        {
          id: 'p-1',
          categoria: 'ventanas',
          linea: '3',
          area: 'Sala',
          etiqueta: 'Sala',
          anchoCm: 150,
          altoCm: 120,
          color: 'natural',
          vidrio: 'claro6',
          hojas: 2,
          apertura: 'corrediza',
          cantidad: 1,
          modoPrecio: 'perfiles',
          precioInput: 3600,
          cobrarMinM2: false,
          extraPct: 0,
          totalLinea: 3600,
        } as unknown as HojaState['partidas'][number],
        {
          id: 'p-2',
          categoria: 'ventanas',
          linea: '3',
          area: 'Escalera',
          etiqueta: 'Fija Escalera',
          anchoCm: 100,
          altoCm: 180,
          color: 'natural',
          vidrio: 'claro6',
          hojas: 1,
          apertura: 'fija',
          cantidad: 1,
          modoPrecio: 'perfiles',
          precioInput: 2800,
          cobrarMinM2: false,
          extraPct: 0,
          totalLinea: 2800,
        } as unknown as HojaState['partidas'][number],
      ],
    },
  });
  assert.equal(modRes.partidas[0].apertura, 'proyeccion');
  assert.equal(modRes.partidas[1].apertura, 'fija');
});

test('3. Plano Técnico places Simular Apertura and Invertir right above the white BlueprintSvg drawing box below leaf config', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/TrabajoView.tsx'), 'utf-8');
  const idxConfigHojas = src.indexOf('Configuración de 2 Hojas');
  const idxControls = src.indexOf('id="blueprint-sim-controls"');
  const idxSimBtn = src.indexOf('id="btn-simular-apertura"');
  const idxInvBtn = src.indexOf('id="btn-invertir-plano"');
  const idxSvgBox = src.indexOf('id="blueprint-svg-container"');

  assert.ok(idxConfigHojas > 0);
  assert.ok(idxControls > idxConfigHojas, 'Simulation controls appear below Configuración de hojas');
  assert.ok(idxSimBtn > idxControls && idxInvBtn > idxSimBtn);
  assert.ok(idxSvgBox > idxInvBtn, 'Drawing container appears right beneath Simular Apertura and Invertir');
  assert.equal(src.match(/id="btn-simular-apertura"/g)?.length, 1, 'No duplicate Simular Apertura button');
});

test('4. Escáner IA direct camera capture shares multi-window segmentation pipeline and EXIF/high-res preprocessing', () => {
  const levSrc = fs.readFileSync(path.join(ROOT, 'src/components/LevantamientoRapido.tsx'), 'utf-8');
  assert.ok(levSrc.includes('createImageBitmap(file, { imageOrientation: \'from-image\' })'));
  assert.ok(levSrc.includes('compressImageForSketchScan(file, 1920, 0.86)'));
  assert.ok(levSrc.includes('id="lv-sketch-camera-input"'));
  assert.ok(levSrc.includes('id="lv-sketch-gallery-input"'));

  const geminiSrc = fs.readFileSync(path.join(ROOT, 'src/utils/geminiClient.ts'), 'utf-8');
  assert.ok(geminiSrc.includes('REGLA CRÍTICA DE SEGMENTACIÓN MÚLTIPLE'));
  assert.ok(geminiSrc.includes('fijoInferior'));

  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf-8');
  assert.ok(serverSrc.includes('recorre los 4 cuadrantes completos de la fotografía'));

  // Multi-window normalization works for piezas, ventanas, croquis, or raw array
  const fromVentanas = normalizeScannedSketchPieces({
    ventanas: [
      { tipo: 'Ventana Corrediza', ubicacion: 'Sala', configuracionHojas: 'O-X', anchoCm: 150, altoCm: 120 },
      { tipo: 'Ventana Fija', ubicacion: 'Baño', configuracionHojas: 'O', anchoCm: 60, altoCm: 60 },
      { tipo: 'Ventana Abatible / Proyección', ubicacion: 'Cocina', configuracionHojas: 'P', anchoCm: 80, altoCm: 100 },
    ],
  });
  assert.equal(fromVentanas.length, 3);
  assert.equal(fromVentanas[0].area, 'Sala');
  assert.equal(fromVentanas[1].area, 'Baño');
  assert.equal(fromVentanas[2].area, 'Cocina');
});

test('5. Historial de Cotizaciones supports Resend WhatsApp (8-day renewal keeping same ?cot=...) and Edit/Update with current Mi Taller prices', () => {
  const now = new Date(2026, 11, 14, 12, 0, 0).getTime();
  const twelveDaysAgo = now - 12 * 24 * 60 * 60 * 1000;

  const oldQuote: CotizacionGuardada = {
    id: 'cot-old-1',
    folio: 'COT-2026-0040',
    fecha: '02/12/2026',
    createdAt: twelveDaysAgo,
    updatedAt: twelveDaysAgo,
    vigenciaDias: 8,
    cliente: 'Arq. Laura Gómez',
    telefono: '3311223344',
    direccion: 'Av. Chapultepec 200',
    total: 2500,
    piezasCount: 1,
    estado: 'enviada',
    presupuestoInteractivoId: 'COT-OLD084',
    partidas: [
      {
        id: 'p-orig-1',
        categoria: 'ventanas',
        linea: '3',
        area: 'Sala',
        etiqueta: 'Ventana Principal',
        anchoCm: 160,
        altoCm: 120,
        color: 'natural',
        vidrio: 'claro6',
        hojas: 2,
        apertura: 'corrediza',
        configuracionHojas: 'fijo-corredizo',
        cantidad: 1,
        modoPrecio: 'perfiles',
        precioInput: 2500,
        cobrarMinM2: false,
        extraPct: 0,
        totalLinea: 2500,
      } as unknown as HojaState['partidas'][number],
    ],
  };

  // Detect >8 days / expired
  const vigStatus = getCotizacionVigenciaStatus(oldQuote, null, now);
  assert.equal(vigStatus.vencidaOMasDe8Dias, true);
  assert.equal(vigStatus.diasTranscurridos, 12);

  // Renew +8 days keeping exact same ?cot=... link
  const resendPrepared = prepareCotizacionForResend({
    cotizacion: oldQuote,
    interactiveDoc: null,
    taller: {
      ...DEFAULT_TALLER,
      banco: 'Santander',
      clabeTarjeta: '014180000123456789',
    },
    renovarVigencia: true,
    now,
  });
  assert.equal(resendPrepared.interactiveDoc.id, 'COT-OLD084');
  assert.equal(resendPrepared.interactiveDoc.vigenciaDias, 8);
  assert.equal(resendPrepared.interactiveDoc.fechaLabel, '14/12/2026');
  assert.equal(resendPrepared.updatedCotizacion.fecha, '14/12/2026');
  assert.equal(resendPrepared.updatedCotizacion.vigenciaDias, 8);
  assert.ok(resendPrepared.shareUrl.includes('?cot=COT-OLD084'));

  // WhatsApp resend works with phone OR empty (free picker)
  const waWithPhone = buildSendInteractiveQuoteToClientWhatsappUrl({
    doc: resendPrepared.interactiveDoc,
    shareUrl: resendPrepared.shareUrl,
    recipientPhone: '3311223344',
    countryPrefix: '+52',
  });
  assert.ok(waWithPhone.startsWith('https://wa.me/523311223344?text='));
  const waFree = buildSendInteractiveQuoteToClientWhatsappUrl({
    doc: resendPrepared.interactiveDoc,
    shareUrl: resendPrepared.shareUrl,
    recipientPhone: '',
    countryPrefix: '+52',
  });
  assert.ok(waFree.startsWith('https://wa.me/?text='));

  // Edit / Update Prices recalculates using current Mi Taller prices
  const tallerPrecioBajo = { ...DEFAULT_TALLER, precioListaTramo: 700, utilidadManoObraPct: 25 };
  const tallerPrecioAlto = { ...DEFAULT_TALLER, precioListaTramo: 1400, utilidadManoObraPct: 50 };

  const copyLow = buildEditableHojaFromCotizacionConPreciosVigentes({
    cotizacion: oldQuote,
    taller: tallerPrecioBajo,
    now,
  });
  const copyHigh = buildEditableHojaFromCotizacionConPreciosVigentes({
    cotizacion: oldQuote,
    taller: tallerPrecioAlto,
    now,
  });
  assert.equal(copyHigh.partidasCount, 1);
  assert.equal(copyHigh.hoja.proyecto, 'Arq. Laura Gómez');
  assert.equal(copyHigh.hoja.clienteTel, '3311223344');
  assert.equal(copyHigh.hoja.partidas[0].anchoCm, 160);
  assert.equal(copyHigh.hoja.partidas[0].altoCm, 120);
  assert.ok(
    copyHigh.totalActualizado > copyLow.totalActualizado,
    'Editable copy recalculates live totals using current Mi Taller prices'
  );
  assert.notEqual(copyHigh.hoja.partidas[0].id, oldQuote.partidas![0].id, 'Creates fresh editable copy IDs');

  // Verify buttons exist in HistorialCotizacionesView next to Cargar en Modulación y Corte
  const histSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/HistorialCotizacionesView.tsx'),
    'utf-8'
  );
  assert.ok(histSrc.includes('id="btn-cotizacion-reenviar-wa"'));
  assert.ok(histSrc.includes('id="btn-cotizacion-editar-actualizar"'));
  assert.ok(histSrc.includes('id="btn-cotizacion-cargar-modulacion"'));
});

test('6. Cache & app version explicitly updated to v1.0.84 across all versioned files', () => {
  assert.equal(APP_VERSION, '1.0.84');
  assert.equal(APP_VERSION_LABEL, 'v1.0.84');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf-8');
  assert.ok(sw.includes("const APP_VERSION = '1.0.84';"));

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
  assert.equal(pkg.version, '1.0.84');

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf-8'));
  assert.equal(manifest.version, '1.0.84');

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
  assert.ok(html.includes('content="v1.0.84"'));
  assert.ok(html.includes('aluminero-pro-v1.0.84'));
  assert.ok(html.includes('/sw.js?v=1.0.84'));

  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf-8');
  assert.ok(viteCfg.includes("return '1.0.84';"));
});
