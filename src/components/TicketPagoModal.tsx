import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Download,
  FileText,
  PenTool,
  Receipt,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { round2 } from '../utils/alumineroLogic';
import { CotizacionGuardada, formatMXN, TallerConfig } from '../utils/storageHelpers';
import {
  FINANZAS_UPDATED_EVENT,
  formatDateEsMxShort,
  formatDateTimeEsMx,
  formatLocalDateYmd,
  getProyectoPaymentStatus,
  getSuggestedAnticipoAmount,
  loadPagosTaller,
  METODO_PAGO_LABELS,
  MetodoPagoId,
  PagoProyectoRecord,
  peekNextReciboFolio,
  recordPagoTaller,
  TipoComprobantePago,
  validatePagoDraft,
} from '../utils/finanzasLogic';
import { buildPdfReciboPagoFile } from '../utils/reciboPdfExport';
import {
  buildChronologicalPaymentHistory,
  buildPngReciboPagoFile,
  buildTicketWhatsappShortMessage,
  deduplicateLocationSegments,
  formatMxWhatsappPairs,
  formatPartidasCountLabel,
  FREE_BRANDING_FOOTER_TEXT,
  getActiveAnticipoQuickPct,
  LIQUIDACION_BADGE_TEXT,
  QuickAnticipoPct,
  resolveTicketVisualSpec,
  sanitizeConceptoPartidas,
  shareTicketVisualViaWhatsApp,
} from '../utils/reciboPngExport';
import { SignaturePadModal } from './SignaturePadModal';

interface TicketPagoModalProps {
  open: boolean;
  cotizacion: CotizacionGuardada | null;
  availableCotizaciones?: CotizacionGuardada[];
  taller: TallerConfig;
  isDark?: boolean;
  showFreeBrandingFooter?: boolean;
  onClose: () => void;
  onPagoSaved?: (pago: PagoProyectoRecord) => void;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

const METODO_OPTIONS: Array<{ id: MetodoPagoId; label: string }> = [
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'transferencia', label: 'Transferencia' },
  { id: 'deposito', label: 'Depósito' },
  { id: 'tarjeta', label: 'Tarjeta' },
];

export const TicketPagoModal: React.FC<TicketPagoModalProps> = ({
  open,
  cotizacion: initialCotizacion,
  availableCotizaciones = [],
  taller,
  isDark = false,
  showFreeBrandingFooter = false,
  onClose,
  onPagoSaved,
  onShowToast,
}) => {
  const [selectedCotId, setSelectedCotId] = useState<string>(initialCotizacion?.id || '');
  const [allPagos, setAllPagos] = useState<PagoProyectoRecord[]>(() => loadPagosTaller());
  const [tipo, setTipo] = useState<TipoComprobantePago>('anticipo');
  const [metodoPago, setMetodoPago] = useState<MetodoPagoId>('transferencia');
  const [montoStr, setMontoStr] = useState<string>('');
  const [clienteNombre, setClienteNombre] = useState<string>('');
  const [clienteTelefono, setClienteTelefono] = useState<string>('');
  const [concepto, setConcepto] = useState<string>('');
  const [fechaEntrega, setFechaEntrega] = useState<string>('');
  const [notas, setNotas] = useState<string>('');
  const [firmaTallerUrl, setFirmaTallerUrl] = useState<string>('');
  const [firmaClienteUrl, setFirmaClienteUrl] = useState<string>('');
  const [signatureTarget, setSignatureTarget] = useState<'taller' | 'cliente' | null>(null);
  const [activeSavedPago, setActiveSavedPago] = useState<PagoProyectoRecord | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState<boolean>(false);
  const [downloadingPng, setDownloadingPng] = useState<boolean>(false);
  const [sendingWhatsapp, setSendingWhatsapp] = useState<boolean>(false);
  const [preferredQuickPct, setPreferredQuickPct] = useState<QuickAnticipoPct | null>(null);
  const waAnchorRef = useRef<HTMLAnchorElement | null>(null);

  const cotizacionList = useMemo(() => {
    const map = new Map<string, CotizacionGuardada>();
    if (initialCotizacion) map.set(initialCotizacion.id, initialCotizacion);
    for (const c of availableCotizaciones) {
      if (!map.has(c.id)) map.set(c.id, c);
    }
    return Array.from(map.values());
  }, [initialCotizacion, availableCotizaciones]);

  const activeCotizacion = useMemo(
    () =>
      cotizacionList.find((c) => c.id === selectedCotId) ||
      initialCotizacion ||
      cotizacionList[0] ||
      null,
    [cotizacionList, selectedCotId, initialCotizacion]
  );

  useEffect(() => {
    if (!open) return;
    const loaded = loadPagosTaller();
    setAllPagos(loaded);
    const nextId = initialCotizacion?.id || cotizacionList[0]?.id || '';
    setSelectedCotId(nextId);
    setActiveSavedPago(null);
    setFormError(null);
    setSignatureTarget(null);
  }, [open, initialCotizacion?.id]);

  useEffect(() => {
    if (!open) return;
    const refresh = () => setAllPagos(loadPagosTaller());
    window.addEventListener(FINANZAS_UPDATED_EVENT, refresh);
    return () => window.removeEventListener(FINANZAS_UPDATED_EVENT, refresh);
  }, [open]);

  const paymentStatus = useMemo(() => {
    if (!activeCotizacion) {
      return {
        pagosProyecto: [] as PagoProyectoRecord[],
        pagadoHastaHoy: 0,
        saldoPendiente: 0,
        liquidado: false,
        porcentajePagado: 0,
      };
    }
    return getProyectoPaymentStatus(activeCotizacion, allPagos);
  }, [activeCotizacion, allPagos]);

  const suggestedAnticipo = useMemo(() => {
    if (!activeCotizacion) return { pct: 50, montoSugerido: 0, saldoPendiente: 0 };
    return getSuggestedAnticipoAmount(activeCotizacion, taller, paymentStatus.pagadoHastaHoy);
  }, [activeCotizacion, taller, paymentStatus.pagadoHastaHoy]);

  // Inicializar campos del formulario al cambiar de cotización o abrir el modal
  useEffect(() => {
    if (!open || !activeCotizacion) return;
    const status = getProyectoPaymentStatus(activeCotizacion, loadPagosTaller());
    const sugg = getSuggestedAnticipoAmount(activeCotizacion, taller, status.pagadoHastaHoy);
    const defaultTipo: TipoComprobantePago =
      status.pagadoHastaHoy <= 0
        ? 'anticipo'
        : status.saldoPendiente >= 0.01
          ? 'abono'
          : 'liquidacion';

    const alreadyLiquidatedLastPago =
      status.liquidado && status.pagosProyecto.length > 0
        ? status.pagosProyecto[status.pagosProyecto.length - 1]
        : null;

    setTipo(defaultTipo);
    setPreferredQuickPct(
      defaultTipo === 'anticipo' && (sugg.pct === 50 || sugg.pct === 60) ? sugg.pct : null
    );
    if (alreadyLiquidatedLastPago) {
      setMetodoPago(alreadyLiquidatedLastPago.metodoPago);
      setMontoStr(String(alreadyLiquidatedLastPago.monto));
      setClienteNombre(alreadyLiquidatedLastPago.clienteNombre || activeCotizacion.cliente || '');
      setClienteTelefono(
        alreadyLiquidatedLastPago.clienteTelefono || activeCotizacion.telefono || ''
      );
      setConcepto(alreadyLiquidatedLastPago.proyectoConcepto);
      setFechaEntrega(
        alreadyLiquidatedLastPago.fechaEntregaEstimada ||
          activeCotizacion.tiempoEntrega ||
          formatDateEsMxShort(alreadyLiquidatedLastPago.fecha)
      );
      setNotas(alreadyLiquidatedLastPago.notas || '');
      setFirmaTallerUrl(alreadyLiquidatedLastPago.firmaTallerDataUrl || '');
      setFirmaClienteUrl(alreadyLiquidatedLastPago.firmaClienteDataUrl || '');
      setActiveSavedPago(alreadyLiquidatedLastPago);
      setFormError(null);
      return;
    }

    setMontoStr(
      defaultTipo === 'anticipo'
        ? String(sugg.montoSugerido || '')
        : status.saldoPendiente > 0
          ? String(status.saldoPendiente)
          : ''
    );
    setClienteNombre(activeCotizacion.cliente || '');
    setClienteTelefono(activeCotizacion.telefono || '');
    const partidasCount = activeCotizacion.piezasCount ?? activeCotizacion.partidas?.length ?? 1;
    setConcepto(
      `Fabricación e instalación · Cotización ${activeCotizacion.folio} (${formatPartidasCountLabel(
        partidasCount
      )})`
    );
    setFechaEntrega(activeCotizacion.tiempoEntrega || '');
    setNotas('');
    setFirmaTallerUrl('');
    setFirmaClienteUrl('');
    setActiveSavedPago(null);
    setFormError(null);
  }, [open, activeCotizacion?.id]);

  const handleSelectTipo = (nextTipo: TipoComprobantePago) => {
    setTipo(nextTipo);
    setActiveSavedPago(null);
    setFormError(null);
    if (!activeCotizacion) return;
    if (nextTipo === 'anticipo') {
      setPreferredQuickPct(
        suggestedAnticipo.pct === 50 || suggestedAnticipo.pct === 60 ? suggestedAnticipo.pct : null
      );
      setMontoStr(String(suggestedAnticipo.montoSugerido || ''));
    } else if (nextTipo === 'liquidacion') {
      setPreferredQuickPct(null);
      setMontoStr(String(paymentStatus.saldoPendiente));
    } else {
      setPreferredQuickPct(null);
      const halfRemaining = round2(paymentStatus.saldoPendiente / 2);
      setMontoStr(halfRemaining > 0 ? String(halfRemaining) : '');
    }
  };

  const nextFolioPreview = useMemo(
    () => activeSavedPago?.folio || peekNextReciboFolio(undefined, allPagos),
    [activeSavedPago, allPagos]
  );

  const montoNumeric = Math.max(0, round2(Number(montoStr) || 0));
  const totalProyecto = activeCotizacion?.total || 0;
  const previewPagadoPrevio = activeSavedPago
    ? activeSavedPago.pagadoPrevioSnapshot
    : paymentStatus.pagadoHastaHoy;
  const previewMonto = activeSavedPago ? activeSavedPago.monto : montoNumeric;
  const previewPagadoAcumulado = activeSavedPago
    ? activeSavedPago.pagadoAcumuladoSnapshot
    : round2(previewPagadoPrevio + previewMonto);
  const previewTicketSpec = useMemo(
    () =>
      resolveTicketVisualSpec({
        totalProyecto,
        totalAbonado: previewPagadoAcumulado,
        tipo: activeSavedPago?.tipo || tipo,
      }),
    [totalProyecto, previewPagadoAcumulado, activeSavedPago?.tipo, tipo]
  );
  const previewSaldoPendiente = previewTicketSpec.saldoPendiente;
  const previewIsLiquidado = previewTicketSpec.isLiquidacion;

  const previewChronologicalPagos = useMemo(() => {
    if (activeSavedPago) {
      return buildChronologicalPaymentHistory(activeSavedPago, paymentStatus.pagosProyecto);
    }
    const base = [...paymentStatus.pagosProyecto].sort((a, b) => a.createdAt - b.createdAt);
    if (activeCotizacion && previewMonto > 0) {
      const draftRow: PagoProyectoRecord = {
        id: '__preview_draft__',
        folio: nextFolioPreview,
        cotizacionId: activeCotizacion.id,
        cotizacionFolio: activeCotizacion.folio,
        clienteNombre: clienteNombre || activeCotizacion.cliente || 'Cliente',
        proyectoConcepto: concepto,
        tipo: previewTicketSpec.mode,
        metodoPago,
        monto: previewMonto,
        totalProyectoSnapshot: totalProyecto,
        pagadoPrevioSnapshot: previewPagadoPrevio,
        pagadoAcumuladoSnapshot: previewPagadoAcumulado,
        saldoPendienteSnapshot: previewSaldoPendiente,
        fecha: formatLocalDateYmd(),
        fechaHoraIso: new Date().toISOString(),
        createdAt: Date.now(),
      };
      return [...base, draftRow];
    }
    return base;
  }, [
    activeSavedPago,
    paymentStatus.pagosProyecto,
    activeCotizacion,
    previewMonto,
    nextFolioPreview,
    clienteNombre,
    concepto,
    previewTicketSpec.mode,
    metodoPago,
    totalProyecto,
    previewPagadoPrevio,
    previewPagadoAcumulado,
    previewSaldoPendiente,
  ]);

  const ensurePagoSaved = (): PagoProyectoRecord | null => {
    if (activeSavedPago) return activeSavedPago;
    if (!activeCotizacion) {
      setFormError('Selecciona un proyecto o cotización para registrar el pago.');
      return null;
    }
    const err = validatePagoDraft({
      monto: montoStr,
      tipo,
      saldoPendienteActual: paymentStatus.saldoPendiente,
      clienteNombre,
    });
    if (err) {
      setFormError(err);
      return null;
    }
    setFormError(null);
    const effectiveSaveTipo: TipoComprobantePago = previewTicketSpec.isLiquidacion
      ? 'liquidacion'
      : tipo;
    const { created, list } = recordPagoTaller({
      cotizacion: activeCotizacion,
      tipo: effectiveSaveTipo,
      metodoPago,
      monto: montoNumeric,
      fecha: formatLocalDateYmd(),
      fechaHoraIso: new Date().toISOString(),
      proyectoConcepto: concepto,
      clienteNombre,
      clienteTelefono,
      clienteDireccion: activeCotizacion.direccion,
      fechaEntregaEstimada: fechaEntrega,
      notas,
      firmaTallerDataUrl: firmaTallerUrl || undefined,
      firmaClienteDataUrl: firmaClienteUrl || undefined,
    });
    setAllPagos(list);
    setActiveSavedPago(created);
    onPagoSaved?.(created);
    onShowToast(
      created.saldoPendienteSnapshot <= 0.01
        ? `Comprobante ${created.folio} emitido · Proyecto LIQUIDADO 100%`
        : `Comprobante ${created.folio} guardado (${formatMXN(created.monto)})`,
      true
    );
    return created;
  };

  const handleDownloadPdf = async (targetPago?: PagoProyectoRecord) => {
    const pago = targetPago || ensurePagoSaved();
    if (!pago) return;
    setDownloadingPdf(true);
    try {
      const historyForProject = loadPagosTaller().filter(
        (p) => p.cotizacionId === pago.cotizacionId
      );
      const res = await buildPdfReciboPagoFile({
        pago,
        taller,
        historialPagosProyecto: historyForProject,
        showFreeBrandingFooter,
      });
      triggerBlobDownload(res.blob, res.filename);
      onShowToast(`PDF ${res.filename} descargado`, true);
    } catch {
      onShowToast('No se pudo generar el PDF del comprobante. Intenta de nuevo.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleDownloadPng = async (targetPago?: PagoProyectoRecord) => {
    const pago = targetPago || ensurePagoSaved();
    if (!pago) return;
    setDownloadingPng(true);
    try {
      const historyForProject = loadPagosTaller().filter(
        (p) => p.cotizacionId === pago.cotizacionId
      );
      const res = await buildPngReciboPagoFile({
        pago,
        taller,
        historialPagosProyecto: historyForProject,
        showFreeBrandingFooter,
      });
      triggerBlobDownload(res.blob, res.filename);
      onShowToast(`Ticket PNG 4:5 (${res.width}×${res.height}) descargado`, true);
    } catch {
      onShowToast('No se pudo generar la imagen PNG del ticket. Intenta de nuevo.');
    } finally {
      setDownloadingPng(false);
    }
  };

  const activeQuickPct = useMemo(
    () =>
      tipo === 'anticipo' && activeCotizacion
        ? getActiveAnticipoQuickPct({
            montoStr,
            totalProyecto: activeCotizacion.total,
            saldoPendiente: paymentStatus.saldoPendiente,
            preferredPct: preferredQuickPct,
          })
        : null,
    [tipo, activeCotizacion, montoStr, paymentStatus.saldoPendiente, preferredQuickPct]
  );

  const handleSendWhatsapp = async (targetPago?: PagoProyectoRecord) => {
    const pago = targetPago || ensurePagoSaved();
    if (!pago) return;
    setSendingWhatsapp(true);
    try {
      const historyForProject = loadPagosTaller().filter(
        (p) => p.cotizacionId === pago.cotizacionId
      );

      let visualAsset: { blob: Blob; file: File; filename: string };
      try {
        visualAsset = await buildPngReciboPagoFile({
          pago,
          taller,
          historialPagosProyecto: historyForProject,
          showFreeBrandingFooter,
        });
      } catch {
        visualAsset = await buildPdfReciboPagoFile({
          pago,
          taller,
          historialPagosProyecto: historyForProject,
          showFreeBrandingFooter,
        });
      }

      const desktopShortMessage = buildTicketWhatsappShortMessage({
        clienteNombre: pago.clienteNombre || clienteNombre,
        folio: pago.folio,
      });

      const outcome = await shareTicketVisualViaWhatsApp({
        file: visualAsset.file,
        blob: visualAsset.blob,
        filename: visualAsset.filename,
        folio: pago.folio,
        clienteNombre: pago.clienteNombre || clienteNombre,
        desktopText: desktopShortMessage,
        phone: pago.clienteTelefono || clienteTelefono || '',
        onDownload: triggerBlobDownload,
        onOpenWhatsApp: (waUrl) => {
          if (waAnchorRef.current) {
            waAnchorRef.current.href = waUrl;
            waAnchorRef.current.click();
          }
        },
      });

      if (outcome.mode === 'native-share') {
        onShowToast(`Ticket visual ${pago.folio} compartido correctamente`, true);
      } else if (outcome.mode === 'desktop-fallback') {
        onShowToast(
          `Ticket ${visualAsset.filename} descargado y WhatsApp listo para adjuntarlo`,
          true
        );
      }
    } catch {
      onShowToast('No se pudo generar la imagen del ticket para WhatsApp. Intenta de nuevo.');
    } finally {
      setSendingWhatsapp(false);
    }
  };

  const handleNewPaymentReset = () => {
    if (!activeCotizacion) return;
    const status = getProyectoPaymentStatus(activeCotizacion, loadPagosTaller());
    setActiveSavedPago(null);
    setFormError(null);
    if (status.saldoPendiente <= 0.01) {
      setTipo('liquidacion');
      setMontoStr('');
    } else {
      setTipo('abono');
      setMontoStr(String(status.saldoPendiente));
    }
  };

  if (!open) return null;

  const workshopAddress = deduplicateLocationSegments(
    taller.ubicacion,
    taller.municipio,
    taller.estado
  );
  const formattedWorkshopWa = formatMxWhatsappPairs(taller.tel);
  const cleanPreviewConcepto = sanitizeConceptoPartidas(concepto);

  const modalShellCls = isDark
    ? 'bg-[#0f172a] text-slate-100 border-slate-700'
    : 'bg-white text-slate-900 border-slate-300';
  const inputCls = isDark
    ? 'bg-[#162033] text-slate-100 border-slate-700 placeholder:text-slate-400'
    : 'bg-white text-slate-900 border-slate-300 placeholder:text-slate-400';
  const mutedCls = isDark ? 'text-slate-400' : 'text-slate-500';
  const subtleSurfaceCls = isDark
    ? 'bg-[#131d2f] border-slate-800'
    : 'bg-slate-50 border-slate-200';

  const content = (
    <div
      id="modal-ticket-pago"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-ticket-pago-title"
      className="fixed inset-0 z-[9992] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-[980px] max-h-[92vh] overflow-y-auto rounded-2xl border shadow-2xl p-4 sm:p-6 my-auto ${modalShellCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header del Modal */}
        <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[12px] font-semibold text-blue-600 dark:text-sky-400">
              <Receipt className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Comprobantes y Tickets de Pago</span>
              <span aria-hidden="true">·</span>
              <span className="mono font-bold">{nextFolioPreview}</span>
            </div>
            <h2
              id="modal-ticket-pago-title"
              className="m-0 mt-1 text-[19px] font-extrabold tracking-tight"
            >
              Registrar Pago / Generar Ticket
            </h2>
          </div>
          <button
            type="button"
            id="btn-cerrar-ticket-pago"
            onClick={onClose}
            aria-label="Cerrar generador de comprobantes de pago"
            className={`min-w-[38px] min-h-[38px] rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
              isDark
                ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100'
                : 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Selector de proyecto si hay múltiples */}
        {cotizacionList.length > 1 && !initialCotizacion && (
          <div className="mt-4">
            <label
              htmlFor="select-ticket-proyecto"
              className="block text-[12px] font-bold mb-1.5"
            >
              Proyecto / Cotización
            </label>
            <select
              id="select-ticket-proyecto"
              value={activeCotizacion?.id || ''}
              onChange={(e) => setSelectedCotId(e.target.value)}
              className={`w-full min-h-[42px] px-3 rounded-xl border text-[13px] font-semibold ${inputCls}`}
            >
              {cotizacionList.map((c) => {
                const st = getProyectoPaymentStatus(c, allPagos);
                return (
                  <option key={c.id} value={c.id}>
                    {c.folio} — {c.cliente} · Total {formatMXN(c.total)} (
                    {st.liquidado ? 'LIQUIDADO' : `Saldo ${formatMXN(st.saldoPendiente)}`})
                  </option>
                );
              })}
            </select>
          </div>
        )}

        {!activeCotizacion ? (
          <div className={`mt-5 p-6 rounded-xl border text-center ${subtleSurfaceCls}`}>
            <p className="m-0 text-[14px] font-bold">
              No hay cotizaciones disponibles para registrar pagos.
            </p>
            <p className={`m-0 mt-1 text-[12.5px] ${mutedCls}`}>
              Guarda o aprueba una cotización primero para emitir tickets de anticipo, abono o liquidación.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Columna Izquierda: Captura del Pago */}
            <div className="lg:col-span-7 flex flex-col gap-4">
              {/* Estado financiero del proyecto */}
              <div className={`p-3.5 rounded-xl border ${subtleSurfaceCls}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <div>
                    <span className="font-extrabold text-[14px]">{activeCotizacion.cliente}</span>
                    <span className={`ml-2 mono text-[12px] ${mutedCls}`}>
                      {activeCotizacion.folio}
                    </span>
                  </div>
                  <span
                    data-testid="ticket-proyecto-status"
                    className={`text-[12px] font-extrabold ${
                      paymentStatus.liquidado
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {paymentStatus.liquidado
                      ? 'LIQUIDADO 100%'
                      : `Saldo actual: ${formatMXN(paymentStatus.saldoPendiente)}`}
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2 text-[12px]">
                  <div>
                    <span className={`block text-[11px] ${mutedCls}`}>Total Proyecto</span>
                    <strong className="mono text-[13.5px] font-extrabold">
                      {formatMXN(activeCotizacion.total)}
                    </strong>
                  </div>
                  <div>
                    <span className={`block text-[11px] ${mutedCls}`}>Pagado hasta hoy</span>
                    <strong className="mono text-[13.5px] font-extrabold text-emerald-600 dark:text-emerald-400">
                      {formatMXN(paymentStatus.pagadoHastaHoy)}
                    </strong>
                  </div>
                  <div>
                    <span className={`block text-[11px] ${mutedCls}`}>Avance de cobro</span>
                    <strong className="mono text-[13.5px] font-extrabold">
                      {paymentStatus.porcentajePagado}%
                    </strong>
                  </div>
                </div>
              </div>

              {/* Selector de Tipo de Comprobante */}
              <div>
                <span className="block text-[12px] font-bold mb-1.5">Tipo de Comprobante</span>
                <div
                  role="tablist"
                  aria-label="Tipo de comprobante de pago"
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                >
                  {(
                    [
                      {
                        id: 'anticipo',
                        title: 'Ticket de Anticipo',
                        sub: `Sugerido ${suggestedAnticipo.pct}%`,
                      },
                      {
                        id: 'abono',
                        title: 'Abono Intermedio',
                        sub: 'Pago parcial',
                      },
                      {
                        id: 'liquidacion',
                        title: 'Liquidación Total',
                        sub: '100% Pagado',
                      },
                    ] as const
                  ).map((opt) => {
                    const active = tipo === opt.id;
                    return (
                      <button
                        key={opt.id}
                        id={`btn-ticket-tipo-${opt.id}`}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => handleSelectTipo(opt.id)}
                        className={`min-h-[48px] px-3 py-2 rounded-xl border text-left cursor-pointer transition-colors ${
                          active
                            ? opt.id === 'liquidacion'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-blue-600 text-white border-blue-600'
                            : isDark
                              ? 'bg-[#131d2f] text-slate-200 border-slate-700 hover:bg-slate-800'
                              : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <span className="block text-[12.5px] font-extrabold leading-tight">
                          {opt.title}
                        </span>
                        <span
                          className={`block text-[11px] mt-0.5 ${
                            active ? 'text-white/85' : mutedCls
                          }`}
                        >
                          {opt.sub}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Monto + Método de Pago */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="input-ticket-monto" className="block text-[12px] font-bold mb-1">
                    Monto recibido hoy ($ MXN)
                  </label>
                  <input
                    id="input-ticket-monto"
                    type="number"
                    min="0"
                    step="0.01"
                    value={montoStr}
                    onChange={(e) => {
                      setMontoStr(e.target.value);
                      setPreferredQuickPct(null);
                      setActiveSavedPago(null);
                      setFormError(null);
                    }}
                    placeholder="0.00"
                    className={`w-full min-h-[42px] px-3 rounded-xl border mono text-[15px] font-extrabold ${inputCls}`}
                  />
                  {tipo === 'anticipo' && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {([50, 60] as const).map((pct) => {
                        const val = Math.min(
                          paymentStatus.saldoPendiente,
                          round2(activeCotizacion.total * (pct / 100))
                        );
                        const isActive = activeQuickPct === pct;
                        return (
                          <button
                            key={pct}
                            id={`btn-ticket-quick-pct-${pct}`}
                            type="button"
                            aria-pressed={isActive}
                            data-active={isActive ? 'true' : 'false'}
                            onClick={() => {
                              setPreferredQuickPct(pct);
                              setMontoStr(String(val));
                              setActiveSavedPago(null);
                              setFormError(null);
                            }}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-blue-600 text-white border-blue-500 hover:bg-blue-700 shadow-sm'
                                : isDark
                                  ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200'
                                  : 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700'
                            }`}
                          >
                            {pct}% ({formatMXN(val)})
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="select-ticket-metodo"
                    className="block text-[12px] font-bold mb-1"
                  >
                    Método de pago
                  </label>
                  <select
                    id="select-ticket-metodo"
                    value={metodoPago}
                    onChange={(e) => {
                      setMetodoPago(e.target.value as MetodoPagoId);
                      setActiveSavedPago(null);
                    }}
                    className={`w-full min-h-[42px] px-3 rounded-xl border text-[13px] font-bold ${inputCls}`}
                  >
                    {METODO_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Cliente, WhatsApp y Fecha de Entrega */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="input-ticket-cliente" className="block text-[12px] font-bold mb-1">
                    Cliente
                  </label>
                  <input
                    id="input-ticket-cliente"
                    type="text"
                    value={clienteNombre}
                    onChange={(e) => {
                      setClienteNombre(e.target.value);
                      setActiveSavedPago(null);
                    }}
                    className={`w-full min-h-[40px] px-3 rounded-xl border text-[13px] font-semibold ${inputCls}`}
                  />
                </div>
                <div>
                  <label htmlFor="input-ticket-telefono" className="block text-[12px] font-bold mb-1">
                    WhatsApp / Teléfono del cliente
                  </label>
                  <input
                    id="input-ticket-telefono"
                    type="tel"
                    value={clienteTelefono}
                    onChange={(e) => {
                      setClienteTelefono(e.target.value);
                      setActiveSavedPago(null);
                    }}
                    placeholder="10 dígitos (para enviar por WhatsApp)"
                    className={`w-full min-h-[40px] px-3 rounded-xl border text-[13px] font-semibold ${inputCls}`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="input-ticket-concepto" className="block text-[12px] font-bold mb-1">
                    Concepto del comprobante
                  </label>
                  <input
                    id="input-ticket-concepto"
                    type="text"
                    value={concepto}
                    onChange={(e) => {
                      setConcepto(e.target.value);
                      setActiveSavedPago(null);
                    }}
                    className={`w-full min-h-[40px] px-3 rounded-xl border text-[13px] font-semibold ${inputCls}`}
                  />
                </div>
                <div>
                  <label htmlFor="input-ticket-entrega" className="block text-[12px] font-bold mb-1">
                    Fecha estimada de entrega
                  </label>
                  <input
                    id="input-ticket-entrega"
                    type="text"
                    value={fechaEntrega}
                    onChange={(e) => {
                      setFechaEntrega(e.target.value);
                      setActiveSavedPago(null);
                    }}
                    placeholder="Ej. 28/12/2026 o 10 días hábiles"
                    className={`w-full min-h-[40px] px-3 rounded-xl border text-[13px] font-semibold ${inputCls}`}
                  />
                </div>
              </div>

              {/* Firmas digitales en pantalla (Taller y/o Cliente) */}
              <div className={`p-3.5 rounded-xl border ${subtleSurfaceCls}`}>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-[12px] font-extrabold">
                    Firmas Digitales en Pantalla (Opcional)
                  </span>
                  <span className={`text-[11px] ${mutedCls}`}>Se insertan en el ticket y PDF</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1.5">
                    <button
                      type="button"
                      id="btn-ticket-firmar-taller"
                      onClick={() => setSignatureTarget('taller')}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-[12px] font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                        firmaTallerUrl
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                          : isDark
                            ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100'
                            : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
                      }`}
                    >
                      <PenTool className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{firmaTallerUrl ? 'Cambiar firma Taller' : 'Firmar (Taller)'}</span>
                    </button>
                    {firmaTallerUrl && (
                      <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white border border-slate-200">
                        <img
                          src={firmaTallerUrl}
                          alt="Firma del taller"
                          className="h-8 max-w-[140px] object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => setFirmaTallerUrl('')}
                          aria-label="Quitar firma del taller"
                          className="p-1 text-rose-600 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <button
                      type="button"
                      id="btn-ticket-firmar-cliente"
                      onClick={() => setSignatureTarget('cliente')}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-[12px] font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                        firmaClienteUrl
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                          : isDark
                            ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100'
                            : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
                      }`}
                    >
                      <PenTool className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{firmaClienteUrl ? 'Cambiar firma Cliente' : 'Firmar (Cliente)'}</span>
                    </button>
                    {firmaClienteUrl && (
                      <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white border border-slate-200">
                        <img
                          src={firmaClienteUrl}
                          alt="Firma del cliente"
                          className="h-8 max-w-[140px] object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => setFirmaClienteUrl('')}
                          aria-label="Quitar firma del cliente"
                          className="p-1 text-rose-600 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {formError && (
                <div
                  role="alert"
                  id="ticket-pago-error"
                  className="p-3 rounded-xl border border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200 text-[12.5px] font-bold"
                >
                  {formError}
                </div>
              )}

              {activeSavedPago && (
                <div
                  role="status"
                  id="ticket-pago-guardado-banner"
                  className="p-3 rounded-xl border border-emerald-400 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-100 flex flex-wrap items-center justify-between gap-2 text-[12.5px] font-bold"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>
                      Comprobante {activeSavedPago.folio} registrado en Finanzas del Taller.
                    </span>
                  </span>
                  {paymentStatus.saldoPendiente > 0.01 && (
                    <button
                      type="button"
                      onClick={handleNewPaymentReset}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-extrabold cursor-pointer"
                    >
                      + Registrar otro pago
                    </button>
                  )}
                </div>
              )}

              {/* Botones de Acción */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {!activeSavedPago && (
                  <button
                    type="button"
                    id="btn-ticket-guardar"
                    onClick={() => {
                      ensurePagoSaved();
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-extrabold cursor-pointer shadow-sm whitespace-nowrap"
                  >
                    Registrar Pago ({nextFolioPreview})
                  </button>
                )}
                <button
                  type="button"
                  id="btn-ticket-descargar-png"
                  disabled={downloadingPng}
                  onClick={() => void handleDownloadPng()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-[13px] font-extrabold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60 transition-colors shadow-sm"
                >
                  <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{downloadingPng ? 'Generando PNG...' : 'Descargar PNG (4:5)'}</span>
                </button>
                <button
                  type="button"
                  id="btn-ticket-descargar-pdf"
                  disabled={downloadingPdf}
                  onClick={() => void handleDownloadPdf()}
                  className={`min-h-[44px] px-4 py-2 rounded-xl border text-[13px] font-extrabold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60 transition-colors ${
                    isDark
                      ? 'bg-[#1e293b] hover:bg-[#334155] border-slate-600 text-white'
                      : 'bg-[#0f172a] hover:bg-[#1e293b] border-[#0f172a] text-white'
                  }`}
                >
                  <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{downloadingPdf ? 'Generando PDF...' : 'Descargar PDF'}</span>
                </button>
                <button
                  type="button"
                  id="btn-ticket-enviar-whatsapp"
                  disabled={sendingWhatsapp}
                  onClick={() => void handleSendWhatsapp()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-extrabold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60 transition-colors"
                >
                  <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{sendingWhatsapp ? 'Preparando ticket...' : 'Enviar por WhatsApp'}</span>
                </button>
              </div>
            </div>

            {/* Columna Derecha: Vista Previa del Ticket / Recibo 4:5 */}
            <div className="lg:col-span-5">
              <div className="p-2.5 rounded-2xl bg-slate-200/80 dark:bg-slate-800/80">
                <div
                  id="ticket-pago-preview"
                  data-preserve-light="true"
                  data-ticket-mode={previewTicketSpec.mode}
                  className="relative rounded-t-2xl bg-white text-slate-900 shadow-lg overflow-visible"
                >
                  {/* Encabezado azul marino -> azul rey */}
                  <div
                    className={`rounded-t-2xl bg-gradient-to-r from-[#0B2545] via-[#103468] to-[#1D4ED8] text-white p-3.5 border-b-2 ${
                      previewIsLiquidado ? 'border-emerald-400' : 'border-sky-400'
                    } flex items-start justify-between gap-2.5`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {taller.logoDataUrl && (
                        <div
                          data-testid="ticket-header-logo-container"
                          className="w-12 h-12 rounded-2xl bg-[#f1f5f9] p-1.5 border-[2px] border-[rgba(255,255,255,0.75)] shadow-md flex items-center justify-center shrink-0 overflow-hidden"
                        >
                          <img
                            src={taller.logoDataUrl}
                            alt={taller.nombre || 'Logo del taller'}
                            className="w-full h-full object-contain"
                          />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-[13px] font-extrabold leading-tight truncate">
                          {taller.nombre || 'Mi Taller de Aluminio y Vidrio'}
                        </div>
                        {formattedWorkshopWa && (
                          <div className="text-[10.5px] text-sky-100 mt-0.5 truncate">
                            WhatsApp: {formattedWorkshopWa}
                          </div>
                        )}
                        {workshopAddress && (
                          <div className="text-[10px] text-slate-200 truncate">
                            {workshopAddress}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0 whitespace-nowrap">
                      <div className="mono text-[13px] font-extrabold text-sky-300 whitespace-nowrap">
                        {nextFolioPreview}
                      </div>
                      <div className="text-[9.5px] text-slate-200 mt-0.5 whitespace-nowrap">
                        {formatDateTimeEsMx(activeSavedPago?.fechaHoraIso || Date.now())}
                      </div>
                    </div>
                  </div>

                  {/* Subtítulo + Monto destacado verde + 2 columnas */}
                  <div className="px-3.5 pt-3.5 pb-3 flex flex-col gap-2.5 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        data-testid="ticket-preview-subtitle"
                        className="font-extrabold text-[#0B2545] text-[13px]"
                      >
                        {previewTicketSpec.subtitle}
                      </span>
                      {previewIsLiquidado ? (
                        <span
                          data-testid="ticket-liquidado-badge"
                          data-preserve-light="true"
                          className="inline-flex items-center gap-1 text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-full border border-[#6EE7B7] bg-[#ECFDF5] text-[#047857] whitespace-nowrap shrink-0"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" aria-hidden="true" />
                          <span className="text-[#047857]">{previewTicketSpec.badgeText || LIQUIDACION_BADGE_TEXT}</span>
                        </span>
                      ) : (
                        <span className="mono text-[10.5px] font-extrabold px-2 py-0.5 rounded-md border bg-blue-50 border-[#1D4ED8]/40 text-[#1D4ED8] whitespace-nowrap shrink-0">
                          {activeCotizacion.folio}
                        </span>
                      )}
                    </div>

                    {/* Monto principal centrado en verde */}
                    <div
                      data-preserve-light="true"
                      className="rounded-xl bg-[#ECFDF5] border border-[#6EE7B7] px-3 py-2.5 text-center"
                    >
                      <div
                        data-testid="ticket-hero-label"
                        className="text-[10.5px] font-bold text-[#065F46]"
                      >
                        {previewTicketSpec.heroAmountLabel}
                      </div>
                      <div
                        data-testid="ticket-hero-amount"
                        className="mono text-[19px] font-black text-[#047857] leading-tight mt-0.5"
                      >
                        {previewIsLiquidado ? `${formatMXN(previewMonto)} MXN` : formatMXN(previewMonto)}
                      </div>
                    </div>

                    {/* Dos columnas: Total del proyecto y Saldo pendiente */}
                    <div className="grid grid-cols-2 gap-2">
                      <div
                        data-preserve-light="true"
                        className="rounded-lg bg-[#F8FAFC] border border-slate-200 px-2.5 py-2"
                      >
                        <div className="text-[10px] font-semibold text-slate-500">
                          Total del proyecto
                        </div>
                        <div className="mono text-[12px] font-extrabold text-[#0B2545] mt-0.5">
                          {previewIsLiquidado ? `${formatMXN(totalProyecto)} MXN` : formatMXN(totalProyecto)}
                        </div>
                      </div>
                      <div
                        data-preserve-light="true"
                        data-testid="ticket-saldo-box"
                        className={`rounded-lg border px-2.5 py-2 ${
                          previewIsLiquidado
                            ? 'bg-[#ECFDF5] border-[#6EE7B7]'
                            : 'bg-[#FFFBEB] border-[#FDE68A]'
                        }`}
                      >
                        <div
                          className={`text-[10px] font-semibold ${
                            previewIsLiquidado ? 'text-[#065F46]' : 'text-[#92400E]'
                          }`}
                        >
                          {previewTicketSpec.saldoColumnLabel}
                        </div>
                        <div
                          data-testid="ticket-saldo-value"
                          className={`mono text-[12px] font-extrabold mt-0.5 ${
                            previewIsLiquidado ? 'text-[#047857]' : 'text-[#B45309]'
                          }`}
                        >
                          {previewIsLiquidado
                            ? '$0.00 MXN'
                            : formatMXN(previewSaldoPendiente)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Línea punteada con muescas circulares laterales */}
                  <div className="relative flex items-center my-0.5" aria-hidden="true">
                    <span className="w-4 h-4 rounded-full bg-slate-200/90 dark:bg-slate-800 -ml-2 shrink-0" />
                    <div className="flex-1 border-t-2 border-dashed border-slate-300 mx-1" />
                    <span className="w-4 h-4 rounded-full bg-slate-200/90 dark:bg-slate-800 -mr-2 shrink-0" />
                  </div>

                  {/* Detalles + Abonos + Firmas + Aviso legal o cierre */}
                  <div className="px-3.5 pt-2.5 pb-3.5 flex flex-col gap-2.5 text-[11.5px]">
                    <div className="space-y-1.5 text-slate-700">
                      <div className="flex justify-between gap-2 pb-1 border-b border-slate-100">
                        <span className="text-slate-500 shrink-0">Cliente</span>
                        <strong className="text-[#0B2545] text-right">
                          {clienteNombre || activeCotizacion.cliente}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2 pb-1 border-b border-slate-100">
                        <span className="text-slate-500 shrink-0">Concepto</span>
                        <span className="text-right font-semibold text-slate-800">
                          {cleanPreviewConcepto}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2 pb-1 border-b border-slate-100">
                        <span className="text-slate-500 shrink-0">Método de pago</span>
                        <strong className="text-[#0B2545]">
                          {METODO_PAGO_LABELS[activeSavedPago?.metodoPago || metodoPago]}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2 pb-1 border-b border-slate-100">
                        <span className="text-slate-500 shrink-0">Cotización</span>
                        <strong className="mono text-[#1D4ED8]">{activeCotizacion.folio}</strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 shrink-0">
                          {previewTicketSpec.fechaEntregaLabel}
                        </span>
                        <span className="font-semibold text-slate-900 text-right">
                          {fechaEntrega ||
                            (previewIsLiquidado
                              ? formatDateEsMxShort(
                                  activeSavedPago?.fecha || formatLocalDateYmd()
                                )
                              : 'Por confirmar')}
                        </span>
                      </div>
                    </div>

                    {/* Sección Abonos registrados (N) en orden cronológico completo */}
                    {previewChronologicalPagos.length > 0 && (
                      <div
                        data-testid="ticket-abonos-registrados"
                        className="rounded-lg bg-slate-50 border border-slate-200 p-2"
                      >
                        <div className="text-[10.5px] font-extrabold text-[#1D4ED8] mb-1">
                          Abonos registrados ({previewChronologicalPagos.length})
                        </div>
                        <div
                          className={`space-y-1 ${
                            previewIsLiquidado ? 'max-h-[160px]' : 'max-h-[110px]'
                          } overflow-y-auto`}
                        >
                          {previewChronologicalPagos.map((p) => {
                            const isDraftRow = p.id === '__preview_draft__';
                            return (
                              <div
                                key={p.id}
                                className="flex items-center justify-between gap-2 text-[10.5px] py-0.5 border-b border-slate-100 last:border-b-0"
                              >
                                <span className="mono font-bold text-slate-800">
                                  {p.folio} · {METODO_PAGO_LABELS[p.metodoPago]}
                                </span>
                                <div className="flex items-center gap-1">
                                  <span className="mono font-extrabold text-[#047857]">
                                    {formatMXN(p.monto)}
                                  </span>
                                  {!isDraftRow && (
                                    <button
                                      type="button"
                                      onClick={() => void handleDownloadPdf(p)}
                                      aria-label={`Descargar PDF de ${p.folio}`}
                                      title={`Descargar PDF ${p.folio}`}
                                      className="p-0.5 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
                                    >
                                      <FileText className="w-3 h-3" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Firmas lado a lado: Firma Taller y Firma Cliente */}
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div className="text-center">
                        <div className="h-10 border-b border-slate-400 flex items-end justify-center pb-1">
                          {firmaTallerUrl ? (
                            <img
                              src={firmaTallerUrl}
                              alt="Firma del taller"
                              className="max-h-9 max-w-full object-contain"
                            />
                          ) : (
                            <span className="text-[10px] text-slate-400">Sin firma</span>
                          )}
                        </div>
                        <span className="block text-[10px] font-extrabold text-[#0B2545] mt-1">
                          Firma Taller
                        </span>
                      </div>
                      <div className="text-center">
                        <div className="h-10 border-b border-slate-400 flex items-end justify-center pb-1">
                          {firmaClienteUrl ? (
                            <img
                              src={firmaClienteUrl}
                              alt="Firma del cliente"
                              className="max-h-9 max-w-full object-contain"
                            />
                          ) : (
                            <span className="text-[10px] text-slate-400">Sin firma</span>
                          )}
                        </div>
                        <span className="block text-[10px] font-extrabold text-[#0B2545] mt-1">
                          Firma Cliente
                        </span>
                      </div>
                    </div>

                    {/* Recuadro al pie: azul suave si es Liquidación Total, amarillo de corte si es Anticipo/Abono */}
                    <div
                      data-preserve-light="true"
                      data-testid={
                        previewIsLiquidado ? 'ticket-liquidacion-note' : 'ticket-anticipo-note'
                      }
                      className={
                        previewIsLiquidado
                          ? 'p-2.5 rounded-lg bg-[#EFF6FF] border border-[#93C5FD] text-[10.5px] leading-snug font-bold text-[#1E40AF] text-center'
                          : 'p-2.5 rounded-lg bg-[#FEF3C7] border border-[#F59E0B] text-[10px] leading-snug font-bold text-[#78350F]'
                      }
                    >
                      {previewTicketSpec.footerNote}
                    </div>

                    {/* Línea discreta en plan gratis (oculta en PRO, socio fundador o vitalicia/perpetua) */}
                    {showFreeBrandingFooter && (
                      <div
                        data-testid="ticket-free-branding-footer"
                        className="text-center text-[11px] font-medium text-[#64748b] pt-0.5"
                      >
                        {FREE_BRANDING_FOOTER_TEXT}
                      </div>
                    )}
                  </div>

                  {/* Borde inferior en zigzag */}
                  <svg
                    viewBox="0 0 360 12"
                    preserveAspectRatio="none"
                    className="block w-full h-3 text-white drop-shadow-xs"
                    aria-hidden="true"
                  >
                    <polygon
                      fill="currentColor"
                      points="0,0 10,12 20,0 30,12 40,0 50,12 60,0 70,12 80,0 90,12 100,0 110,12 120,0 130,12 140,0 150,12 160,0 170,12 180,0 190,12 200,0 210,12 220,0 230,12 240,0 250,12 260,0 270,12 280,0 290,12 300,0 310,12 320,0 330,12 340,0 350,12 360,0"
                    />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Enlace seguro de WhatsApp sin window.open */}
        <a
          ref={waAnchorRef}
          href="https://wa.me/"
          target="_blank"
          rel="noopener noreferrer"
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
        >
          Enviar comprobante por WhatsApp
        </a>

        {/* Modal de Firma Digital */}
        <SignaturePadModal
          open={signatureTarget !== null}
          title={signatureTarget === 'taller' ? 'Firma del Taller' : 'Firma del Cliente'}
          subtitle="Dibuja la firma en el recuadro blanco para incluirla en el ticket y PDF."
          initialSignature={signatureTarget === 'taller' ? firmaTallerUrl : firmaClienteUrl}
          onApply={(dataUrl) => {
            if (signatureTarget === 'taller') setFirmaTallerUrl(dataUrl);
            else if (signatureTarget === 'cliente') setFirmaClienteUrl(dataUrl);
            setActiveSavedPago(null);
          }}
          onClose={() => setSignatureTarget(null)}
          onShowToast={onShowToast}
        />
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(content, document.body);
  }
  return content;
};
