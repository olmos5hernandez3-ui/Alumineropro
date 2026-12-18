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
  formatDateTimeEsMx,
  formatLocalDateYmd,
  getProyectoPaymentStatus,
  getSuggestedAnticipoAmount,
  loadPagosTaller,
  MANDATORY_TICKET_FOOTER_NOTE,
  METODO_PAGO_LABELS,
  MetodoPagoId,
  PagoProyectoRecord,
  peekNextReciboFolio,
  recordPagoTaller,
  TIPO_COMPROBANTE_LABELS,
  TipoComprobantePago,
  validatePagoDraft,
} from '../utils/finanzasLogic';
import { buildPdfReciboPagoFile } from '../utils/reciboPdfExport';
import {
  buildPngReciboPagoFile,
  buildTicketWhatsappShortMessage,
  getActiveAnticipoQuickPct,
  QuickAnticipoPct,
  shareTicketVisualViaWhatsApp,
} from '../utils/reciboPngExport';
import { SignaturePadModal } from './SignaturePadModal';

interface TicketPagoModalProps {
  open: boolean;
  cotizacion: CotizacionGuardada | null;
  availableCotizaciones?: CotizacionGuardada[];
  taller: TallerConfig;
  isDark?: boolean;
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
        : status.saldoPendiente > 0.01
          ? 'abono'
          : 'liquidacion';

    setTipo(defaultTipo);
    setPreferredQuickPct(
      defaultTipo === 'anticipo' && (sugg.pct === 50 || sugg.pct === 60) ? sugg.pct : null
    );
    setMontoStr(
      defaultTipo === 'anticipo'
        ? String(sugg.montoSugerido || '')
        : status.saldoPendiente > 0
          ? String(status.saldoPendiente)
          : ''
    );
    setClienteNombre(activeCotizacion.cliente || '');
    setClienteTelefono(activeCotizacion.telefono || '');
    setConcepto(
      `Fabricación e instalación · Cotización ${activeCotizacion.folio} (${
        activeCotizacion.piezasCount ?? activeCotizacion.partidas?.length ?? 1
      } partida(s))`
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
  const previewSaldoPendiente = activeSavedPago
    ? activeSavedPago.saldoPendienteSnapshot
    : tipo === 'liquidacion' && previewMonto + 0.01 >= paymentStatus.saldoPendiente
      ? 0
      : Math.max(0, round2(totalProyecto - previewPagadoAcumulado));
  const previewIsLiquidado =
    (activeSavedPago?.tipo === 'liquidacion' || tipo === 'liquidacion') &&
    previewSaldoPendiente <= 0.01;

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
    const { created, list } = recordPagoTaller({
      cotizacion: activeCotizacion,
      tipo,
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
      });
      triggerBlobDownload(res.blob, res.filename);
      onShowToast(`PDF ${res.filename} descargado`, true);
    } catch {
      onShowToast('No se pudo generar el PDF del comprobante. Intenta de nuevo.');
    } finally {
      setDownloadingPdf(false);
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
        });
      } catch {
        visualAsset = await buildPdfReciboPagoFile({
          pago,
          taller,
          historialPagosProyecto: historyForProject,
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

  const workshopAddress = [taller.ubicacion, taller.municipio, taller.estado]
    .filter((v, i, arr) => Boolean(v && v.trim()) && arr.indexOf(v) === i)
    .join(', ');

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
                  id="btn-ticket-descargar-pdf"
                  disabled={downloadingPdf}
                  onClick={() => void handleDownloadPdf()}
                  className={`min-h-[44px] px-4 py-2 rounded-xl border text-[13px] font-extrabold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60 transition-colors ${
                    isDark
                      ? 'bg-[#1e293b] hover:bg-[#334155] border-slate-600 text-white'
                      : 'bg-[#0f172a] hover:bg-[#1e293b] border-[#0f172a] text-white'
                  }`}
                >
                  <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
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

            {/* Columna Derecha: Vista Previa del Ticket / Recibo */}
            <div className="lg:col-span-5">
              <div
                id="ticket-pago-preview"
                data-preserve-light="true"
                className="rounded-xl border border-slate-300 bg-white text-slate-900 overflow-hidden shadow-md"
              >
                {/* Encabezado automático del taller */}
                <div className="bg-[#0B2545] text-white p-4 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {taller.logoDataUrl && (
                      <img
                        src={taller.logoDataUrl}
                        alt={taller.nombre || 'Logo del taller'}
                        className="w-11 h-11 rounded-lg bg-white object-contain p-1 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-extrabold leading-tight truncate">
                        {taller.nombre || 'Mi Taller de Aluminio y Vidrio'}
                      </div>
                      {taller.tel && (
                        <div className="text-[11px] text-slate-200 mt-0.5 truncate">
                          WhatsApp / Tel: {taller.tel}
                        </div>
                      )}
                      {workshopAddress && (
                        <div className="text-[10.5px] text-slate-300 truncate">
                          {workshopAddress}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="mono text-[13px] font-extrabold text-sky-300">
                      {nextFolioPreview}
                    </div>
                    <div className="text-[10px] text-slate-300 mt-0.5">
                      {formatDateTimeEsMx(activeSavedPago?.fechaHoraIso || Date.now())}
                    </div>
                  </div>
                </div>

                {/* Cuerpo del ticket */}
                <div className="p-4 flex flex-col gap-3 text-[12px]">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                    <span className="font-extrabold text-[#0B2545] text-[12.5px]">
                      {TIPO_COMPROBANTE_LABELS[activeSavedPago?.tipo || tipo]}
                    </span>
                    {previewIsLiquidado && (
                      <span className="mono text-[11px] font-extrabold text-emerald-700">
                        LIQUIDADO 100%
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 text-[11.5px] text-slate-700">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Cliente:</span>
                      <strong className="text-slate-900 text-right">
                        {clienteNombre || activeCotizacion.cliente}
                      </strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Concepto:</span>
                      <span className="text-right font-semibold text-slate-800 max-w-[200px] truncate">
                        {concepto}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Método de pago:</span>
                      <strong className="text-slate-900">
                        {METODO_PAGO_LABELS[activeSavedPago?.metodoPago || metodoPago]}
                      </strong>
                    </div>
                    {fechaEntrega && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Entrega estimada:</span>
                        <span className="font-semibold text-slate-900">{fechaEntrega}</span>
                      </div>
                    )}
                  </div>

                  <div
                    data-preserve-light="true"
                    className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5"
                  >
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Total del proyecto</span>
                      <strong className="mono text-slate-900">{formatMXN(totalProyecto)}</strong>
                    </div>
                    {previewPagadoPrevio > 0 && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Pagos previos</span>
                        <span className="mono font-bold text-slate-700">
                          {formatMXN(previewPagadoPrevio)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-2 pt-1 border-t border-slate-200">
                      <span className="font-extrabold text-emerald-800">
                        {tipo === 'anticipo'
                          ? 'Anticipo recibido hoy'
                          : tipo === 'liquidacion'
                            ? 'Liquidación recibida hoy'
                            : 'Abono recibido hoy'}
                      </span>
                      <strong className="mono text-[14px] font-extrabold text-emerald-700">
                        {formatMXN(previewMonto)}
                      </strong>
                    </div>
                    <div className="flex justify-between gap-2 pt-1 border-t border-slate-200">
                      <span className="font-bold text-slate-800">Saldo pendiente por liquidar</span>
                      <strong
                        className={`mono text-[13px] font-extrabold ${
                          previewSaldoPendiente <= 0.01 ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {previewSaldoPendiente <= 0.01
                          ? '$0.00 MXN'
                          : formatMXN(previewSaldoPendiente)}
                      </strong>
                    </div>
                  </div>

                  {/* Historial de abonos en vista previa */}
                  {paymentStatus.pagosProyecto.length > 0 && (
                    <div className="pt-1">
                      <div className="text-[11px] font-extrabold text-slate-600 mb-1">
                        Abonos registrados ({paymentStatus.pagosProyecto.length})
                      </div>
                      <div className="space-y-1 max-h-[110px] overflow-y-auto">
                        {paymentStatus.pagosProyecto.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 text-[11px] py-1 border-b border-slate-100"
                          >
                            <span className="mono font-bold text-slate-800">
                              {p.folio} · {METODO_PAGO_LABELS[p.metodoPago]}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span className="mono font-extrabold text-emerald-700">
                                {formatMXN(p.monto)}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleDownloadPdf(p)}
                                aria-label={`Descargar PDF de ${p.folio}`}
                                title={`Descargar PDF ${p.folio}`}
                                className="p-1 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Firmas en vista previa */}
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="text-center">
                      <div className="h-11 border-b border-slate-400 flex items-end justify-center pb-1">
                        {firmaTallerUrl ? (
                          <img
                            src={firmaTallerUrl}
                            alt="Firma del taller"
                            className="max-h-10 max-w-full object-contain"
                          />
                        ) : (
                          <span className="text-[10px] text-slate-400">Sin firma</span>
                        )}
                      </div>
                      <span className="block text-[10px] font-bold text-slate-600 mt-1">
                        Firma Taller
                      </span>
                    </div>
                    <div className="text-center">
                      <div className="h-11 border-b border-slate-400 flex items-end justify-center pb-1">
                        {firmaClienteUrl ? (
                          <img
                            src={firmaClienteUrl}
                            alt="Firma del cliente"
                            className="max-h-10 max-w-full object-contain"
                          />
                        ) : (
                          <span className="text-[10px] text-slate-400">Sin firma</span>
                        )}
                      </div>
                      <span className="block text-[10px] font-bold text-slate-600 mt-1">
                        Firma Cliente
                      </span>
                    </div>
                  </div>

                  {/* Nota legal obligatoria */}
                  <div
                    data-preserve-light="true"
                    className="p-2.5 rounded-lg bg-[#FEF3C7] border border-[#F59E0B] text-[10.5px] leading-snug font-bold text-[#78350F]"
                  >
                    {MANDATORY_TICKET_FOOTER_NOTE}
                  </div>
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
