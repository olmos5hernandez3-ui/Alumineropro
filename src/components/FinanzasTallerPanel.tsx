import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Pencil,
  Plus,
  Receipt,
  Send,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  CotizacionGuardada,
  formatMXN,
  loadCotizacionesGuardadas,
  TallerConfig,
} from '../utils/storageHelpers';
import {
  CATEGORIA_GASTO_LABELS,
  CategoriaGastoTaller,
  computeFinanzasResumen,
  deleteGastoTaller,
  deletePagoTaller,
  FINANZAS_UPDATED_EVENT,
  FinanzasPeriodo,
  formatDateEsMxShort,
  formatDateTimeEsMx,
  formatLocalDateYmd,
  GastoTallerRecord,
  loadGastosTaller,
  loadPagosTaller,
  METODO_PAGO_LABELS,
  PagoProyectoRecord,
  QUICK_GASTO_PRESETS,
  TIPO_COMPROBANTE_LABELS,
  upsertGastoTaller,
  validateGastoDraft,
} from '../utils/finanzasLogic';
import { buildPdfReciboPagoFile } from '../utils/reciboPdfExport';
import {
  buildPngReciboPagoFile,
  buildTicketWhatsappShortMessage,
  shareTicketVisualViaWhatsApp,
} from '../utils/reciboPngExport';
import { TicketPagoModal } from './TicketPagoModal';

interface FinanzasTallerPanelProps {
  taller: TallerConfig;
  isDark: boolean;
  showFreeBrandingFooter?: boolean;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

const PERIODO_OPTIONS: Array<{ id: FinanzasPeriodo; label: string }> = [
  { id: 'este_mes', label: 'Este Mes' },
  { id: 'mes_anterior', label: 'Mes Anterior' },
  { id: 'todo', label: 'Todo el Historial' },
];

const CATEGORIA_OPTIONS: Array<{ id: CategoriaGastoTaller; label: string }> = [
  { id: 'material_consumibles', label: CATEGORIA_GASTO_LABELS.material_consumibles },
  { id: 'flete_gasolina', label: CATEGORIA_GASTO_LABELS.flete_gasolina },
  { id: 'mano_obra_chalan', label: CATEGORIA_GASTO_LABELS.mano_obra_chalan },
  { id: 'herramienta_otros', label: CATEGORIA_GASTO_LABELS.herramienta_otros },
];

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

export const FinanzasTallerPanel: React.FC<FinanzasTallerPanelProps> = ({
  taller,
  isDark,
  showFreeBrandingFooter = false,
  onShowToast,
}) => {
  const [periodo, setPeriodo] = useState<FinanzasPeriodo>('este_mes');
  const [cotizaciones, setCotizaciones] = useState<CotizacionGuardada[]>(() =>
    loadCotizacionesGuardadas()
  );
  const [pagos, setPagos] = useState<PagoProyectoRecord[]>(() => loadPagosTaller());
  const [gastos, setGastos] = useState<GastoTallerRecord[]>(() => loadGastosTaller());

  // Registro rápido de gastos extra
  const [gastoFormOpen, setGastoFormOpen] = useState<boolean>(false);
  const [editingGastoId, setEditingGastoId] = useState<string | null>(null);
  const [gastoConcepto, setGastoConcepto] = useState<string>('');
  const [gastoCategoria, setGastoCategoria] =
    useState<CategoriaGastoTaller>('material_consumibles');
  const [gastoMonto, setGastoMonto] = useState<string>('');
  const [gastoFecha, setGastoFecha] = useState<string>(() => formatLocalDateYmd());
  const [gastoCotizacionId, setGastoCotizacionId] = useState<string>('');
  const [gastoError, setGastoError] = useState<string | null>(null);
  const [gastoFilterCat, setGastoFilterCat] = useState<'todas' | CategoriaGastoTaller>('todas');
  const [confirmDeleteGastoId, setConfirmDeleteGastoId] = useState<string | null>(null);
  const [confirmDeletePagoId, setConfirmDeletePagoId] = useState<string | null>(null);

  // Modal de tickets de pago
  const [ticketModalOpen, setTicketModalOpen] = useState<boolean>(false);
  const [ticketTargetCot, setTicketTargetCot] = useState<CotizacionGuardada | null>(null);
  const waAnchorRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    const syncAll = () => {
      setCotizaciones(loadCotizacionesGuardadas());
      setPagos(loadPagosTaller());
      setGastos(loadGastosTaller());
    };
    window.addEventListener(FINANZAS_UPDATED_EVENT, syncAll);
    window.addEventListener('aluminero:cotizaciones-updated', syncAll);
    window.addEventListener('storage', syncAll);
    window.addEventListener('focus', syncAll);
    return () => {
      window.removeEventListener(FINANZAS_UPDATED_EVENT, syncAll);
      window.removeEventListener('aluminero:cotizaciones-updated', syncAll);
      window.removeEventListener('storage', syncAll);
      window.removeEventListener('focus', syncAll);
    };
  }, []);

  const resumen = useMemo(
    () =>
      computeFinanzasResumen({
        cotizaciones,
        pagos,
        gastos,
        taller,
        periodo,
      }),
    [cotizaciones, pagos, gastos, taller, periodo]
  );

  const visibleGastos = useMemo(() => {
    if (gastoFilterCat === 'todas') return resumen.gastosEnPeriodo;
    return resumen.gastosEnPeriodo.filter((g) => g.categoria === gastoFilterCat);
  }, [resumen.gastosEnPeriodo, gastoFilterCat]);

  const activeQuotesForLinking = useMemo(
    () => cotizaciones.filter((c) => c.estado !== 'rechazada'),
    [cotizaciones]
  );

  const resetGastoForm = () => {
    setEditingGastoId(null);
    setGastoConcepto('');
    setGastoCategoria('material_consumibles');
    setGastoMonto('');
    setGastoFecha(formatLocalDateYmd());
    setGastoCotizacionId('');
    setGastoError(null);
  };

  const handleOpenNewGasto = () => {
    resetGastoForm();
    setGastoFormOpen(true);
  };

  const handleEditGasto = (g: GastoTallerRecord) => {
    setEditingGastoId(g.id);
    setGastoConcepto(g.concepto);
    setGastoCategoria(g.categoria);
    setGastoMonto(String(g.monto));
    setGastoFecha(g.fecha);
    setGastoCotizacionId(g.cotizacionId || '');
    setGastoError(null);
    setGastoFormOpen(true);
  };

  const handleSubmitGasto = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateGastoDraft({
      concepto: gastoConcepto,
      monto: gastoMonto,
      fecha: gastoFecha,
    });
    if (err) {
      setGastoError(err);
      return;
    }
    const linkedCot = gastoCotizacionId
      ? cotizaciones.find((c) => c.id === gastoCotizacionId)
      : undefined;
    const { list } = upsertGastoTaller({
      id: editingGastoId || undefined,
      concepto: gastoConcepto,
      categoria: gastoCategoria,
      monto: Number(gastoMonto),
      fecha: gastoFecha,
      cotizacionId: linkedCot?.id,
      cotizacionFolio: linkedCot?.folio,
      clienteNombre: linkedCot?.cliente,
    });
    setGastos(list);
    onShowToast(
      editingGastoId
        ? `Gasto actualizado (${formatMXN(Number(gastoMonto))})`
        : `Gasto registrado (${formatMXN(Number(gastoMonto))})`,
      true
    );
    resetGastoForm();
    setGastoFormOpen(false);
  };

  const handleDeleteGasto = (id: string) => {
    const next = deleteGastoTaller(id);
    setGastos(next);
    setConfirmDeleteGastoId(null);
    onShowToast('Gasto eliminado del historial');
  };

  const handleDeletePago = (id: string) => {
    const next = deletePagoTaller(id);
    setPagos(next);
    setConfirmDeletePagoId(null);
    onShowToast('Comprobante de pago eliminado');
  };

  const handleRedownloadPagoPdf = async (pago: PagoProyectoRecord) => {
    try {
      const history = pagos.filter((p) => p.cotizacionId === pago.cotizacionId);
      const res = await buildPdfReciboPagoFile({
        pago,
        taller,
        historialPagosProyecto: history,
        showFreeBrandingFooter,
      });
      triggerBlobDownload(res.blob, res.filename);
      onShowToast(`PDF ${res.filename} descargado`, true);
    } catch {
      onShowToast('No se pudo generar el PDF del recibo');
    }
  };

  const handleResendPagoWhatsapp = async (pago: PagoProyectoRecord) => {
    try {
      const history = pagos.filter((p) => p.cotizacionId === pago.cotizacionId);
      let visualAsset: { blob: Blob; file: File; filename: string };
      try {
        visualAsset = await buildPngReciboPagoFile({
          pago,
          taller,
          historialPagosProyecto: history,
          showFreeBrandingFooter,
        });
      } catch {
        visualAsset = await buildPdfReciboPagoFile({
          pago,
          taller,
          historialPagosProyecto: history,
          showFreeBrandingFooter,
        });
      }

      const desktopShortMessage = buildTicketWhatsappShortMessage({
        clienteNombre: pago.clienteNombre,
        folio: pago.folio,
      });

      const outcome = await shareTicketVisualViaWhatsApp({
        file: visualAsset.file,
        blob: visualAsset.blob,
        filename: visualAsset.filename,
        folio: pago.folio,
        clienteNombre: pago.clienteNombre,
        desktopText: desktopShortMessage,
        phone: pago.clienteTelefono || '',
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
    }
  };

  const cardSurface = isDark
    ? 'bg-[#0f172a] border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const softSurface = isDark
    ? 'bg-[#131d2f] border-slate-800 text-slate-100'
    : 'bg-slate-50 border-slate-200 text-slate-900';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const inputCls = isDark
    ? 'bg-[#162033] border-slate-700 text-slate-100 placeholder:text-slate-400'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400';

  return (
    <div id="panel-finanzas-taller" className="flex flex-col gap-5">
      {/* Cabecera de Finanzas + Filtros de Periodo + Acciones Rápidas */}
      <div className={`p-4 sm:p-5 rounded-2xl border ${cardSurface} flex flex-col gap-3.5`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="m-0 text-[18px] sm:text-[20px] font-extrabold tracking-tight">
              Finanzas del Taller · Caja y Ganancias
            </h2>
            <p className={`m-0 mt-1 text-[12.5px] ${mutedText}`}>
              Separa automáticamente el dinero protegido de material, tus gastos operativos y la ganancia libre real.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              id="btn-finanzas-registrar-gasto"
              onClick={handleOpenNewGasto}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-[12.5px] font-extrabold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Registrar Gasto</span>
            </button>

            <button
              type="button"
              id="btn-finanzas-registrar-pago"
              onClick={() => {
                setTicketTargetCot(null);
                setTicketModalOpen(true);
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-extrabold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm"
            >
              <Receipt className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Registrar Pago / Ticket</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800/80">
          {/* Filtro por periodo */}
          <div
            role="tablist"
            aria-label="Filtrar finanzas por periodo"
            className={`grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl border w-full sm:w-auto ${
              isDark ? 'bg-[#0b1322] border-slate-800' : 'bg-slate-100 border-slate-200'
            }`}
          >
            {PERIODO_OPTIONS.map((opt) => {
              const active = periodo === opt.id;
              return (
                <button
                  key={opt.id}
                  id={`btn-finanzas-periodo-${opt.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPeriodo(opt.id)}
                  className={`min-h-[36px] px-2.5 sm:px-3.5 py-1.5 rounded-lg text-[11.5px] sm:text-[12px] font-bold cursor-pointer transition-colors text-center whitespace-nowrap ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : isDark
                        ? 'text-slate-300 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <span className={`text-[11.5px] font-semibold ${mutedText}`}>
            Periodo activo: {PERIODO_OPTIONS.find((p) => p.id === periodo)?.label}
          </span>
        </div>
      </div>

      {/* 4 Tarjetas de Resumen Financiero */}
      <div
        id="finanzas-kpi-grid"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5"
      >
        {/* Tarjeta 1: Total Cobrado */}
        <div
          data-testid="kpi-total-cobrado"
          className={`p-4 rounded-2xl border flex flex-col justify-between gap-2.5 ${cardSurface}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[12px] font-bold ${mutedText}`}>
              Total Cobrado (Ingresos Recibidos)
            </span>
            <Wallet className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
          </div>
          <div>
            <strong className="mono block text-[22px] sm:text-[24px] font-extrabold tracking-tight text-blue-700 dark:text-sky-400">
              {formatMXN(resumen.totalCobrado)}
            </strong>
            <div className={`mt-1.5 text-[11.5px] ${mutedText}`}>
              <span>{resumen.pagosEnPeriodoCount} pago(s) registrado(s)</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>Anticipos, abonos y liquidaciones</span>
            </div>
          </div>
        </div>

        {/* Tarjeta 2: Destinado a Material (Dinero Protegido) */}
        <div
          data-testid="kpi-material-protegido"
          className={`p-4 rounded-2xl border flex flex-col justify-between gap-2.5 ${cardSurface}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[12px] font-bold ${mutedText}`}>
              Destinado a Material (Dinero Protegido)
            </span>
            <ShieldCheck
              className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0"
              aria-hidden="true"
            />
          </div>
          <div>
            <strong className="mono block text-[22px] sm:text-[24px] font-extrabold tracking-tight text-amber-700 dark:text-amber-400">
              {formatMXN(resumen.destinadoAMaterial)}
            </strong>
            <div className="mt-1.5 text-[11.5px] font-semibold text-amber-800 dark:text-amber-300">
              Comprometido de tus cobros (no gastar):{' '}
              <span className="mono font-extrabold">
                {formatMXN(resumen.anticipoComprometidoMaterial)}
              </span>
            </div>
            <div className={`mt-1 text-[11px] mono ${mutedText}`}>
              Perfiles {formatMXN(resumen.desgloseMaterial.aluminio)} · Vidrio{' '}
              {formatMXN(resumen.desgloseMaterial.vidrio)} · Herrajes{' '}
              {formatMXN(resumen.desgloseMaterial.herrajes)}
            </div>
          </div>
        </div>

        {/* Tarjeta 3: Gastos Extra del Taller */}
        <div
          data-testid="kpi-gastos-extra"
          className={`p-4 rounded-2xl border flex flex-col justify-between gap-2.5 ${cardSurface}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[12px] font-bold ${mutedText}`}>
              Gastos Extra del Taller
            </span>
            <Receipt className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
          </div>
          <div>
            <strong className="mono block text-[22px] sm:text-[24px] font-extrabold tracking-tight text-rose-700 dark:text-rose-400">
              {formatMXN(resumen.gastosExtra)}
            </strong>
            <div className={`mt-1.5 text-[11.5px] ${mutedText}`}>
              <span>{resumen.gastosEnPeriodoCount} gasto(s)</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="mono">Proyectos {formatMXN(resumen.gastosVinculados)}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="mono">Generales {formatMXN(resumen.gastosGenerales)}</span>
            </div>
          </div>
        </div>

        {/* Tarjeta 4: Ganancia Libre Real (Utilidad Neta) */}
        <div
          data-testid="kpi-ganancia-libre"
          className={`p-4 rounded-2xl border flex flex-col justify-between gap-2.5 ${cardSurface}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[12px] font-bold ${mutedText}`}>
              Ganancia Libre Real (Utilidad Neta)
            </span>
            <CheckCircle2
              className={`w-4 h-4 shrink-0 ${
                resumen.gananciaLibreReal >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
              aria-hidden="true"
            />
          </div>
          <div>
            <strong
              className={`mono block text-[22px] sm:text-[24px] font-extrabold tracking-tight ${
                resumen.gananciaLibreReal >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {formatMXN(resumen.gananciaLibreReal)}
            </strong>
            <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1 text-[11.5px]">
              <div className="flex items-center justify-between gap-2">
                <span className={mutedText}>Disponible hoy en caja</span>
                <strong className="mono font-extrabold text-emerald-700 dark:text-emerald-400">
                  {formatMXN(resumen.gananciaDisponibleCaja)}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={mutedText}>Por cobrar en saldos</span>
                <strong className="mono font-extrabold text-blue-700 dark:text-sky-400">
                  {formatMXN(resumen.gananciaPorCobrar)}
                </strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Panel de Captura Rápida de Gasto Extra */}
      {gastoFormOpen && (
        <form
          id="form-registrar-gasto"
          onSubmit={handleSubmitGasto}
          className={`p-4 sm:p-5 rounded-2xl border ${cardSurface}`}
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="m-0 text-[15.5px] font-extrabold">
                {editingGastoId ? 'Editar Gasto Extra del Taller' : 'Registro Rápido de Gasto Extra'}
              </h3>
              <p className={`m-0 mt-0.5 text-[12px] ${mutedText}`}>
                Captura fletes, gasolina, silicón, discos, brocas o pago a chalán en segundos.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetGastoForm();
                setGastoFormOpen(false);
              }}
              aria-label="Cerrar formulario de gasto"
              className={`min-w-[34px] min-h-[34px] rounded-xl border flex items-center justify-center cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-slate-800 text-slate-200'
                  : 'border-slate-300 bg-slate-100 text-slate-700'
              }`}
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Atajos de captura en 1 toque */}
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <span className={`text-[11.5px] font-bold mr-1 ${mutedText}`}>Rápido:</span>
            {QUICK_GASTO_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setGastoConcepto(preset.concepto);
                  setGastoCategoria(preset.categoria);
                  setGastoError(null);
                }}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11.5px] font-bold cursor-pointer transition-colors ${
                  isDark
                    ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200'
                    : 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="input-gasto-concepto" className="block text-[12px] font-bold mb-1">
                Concepto / Descripción
              </label>
              <input
                id="input-gasto-concepto"
                type="text"
                value={gastoConcepto}
                onChange={(e) => {
                  setGastoConcepto(e.target.value);
                  setGastoError(null);
                }}
                placeholder="Ej. Silicón y pijas, Flete entrega, Gasolina..."
                className={`w-full min-h-[40px] px-3 rounded-xl border text-[13px] font-semibold ${inputCls}`}
              />
            </div>

            <div>
              <label htmlFor="input-gasto-monto" className="block text-[12px] font-bold mb-1">
                Monto ($ MXN)
              </label>
              <input
                id="input-gasto-monto"
                type="number"
                min="0"
                step="0.01"
                value={gastoMonto}
                onChange={(e) => {
                  setGastoMonto(e.target.value);
                  setGastoError(null);
                }}
                placeholder="0.00"
                className={`w-full min-h-[40px] px-3 rounded-xl border mono text-[14px] font-extrabold ${inputCls}`}
              />
            </div>

            <div>
              <label htmlFor="input-gasto-fecha" className="block text-[12px] font-bold mb-1">
                Fecha
              </label>
              <input
                id="input-gasto-fecha"
                type="date"
                value={gastoFecha}
                onChange={(e) => setGastoFecha(e.target.value)}
                className={`w-full min-h-[40px] px-3 rounded-xl border text-[13px] font-semibold ${inputCls}`}
              />
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div>
              <span className="block text-[12px] font-bold mb-1.5">Categoría rápida</span>
              <div className="grid grid-cols-2 gap-1.5">
                {CATEGORIA_OPTIONS.map((cat) => {
                  const active = gastoCategoria === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      id={`btn-gasto-cat-${cat.id}`}
                      onClick={() => setGastoCategoria(cat.id)}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-[11.5px] font-bold text-left cursor-pointer transition-colors ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : isDark
                            ? 'border-slate-700 bg-[#131d2f] text-slate-200 hover:bg-slate-800'
                            : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="select-gasto-proyecto" className="block text-[12px] font-bold mb-1.5">
                Vincular a un proyecto (opcional)
              </label>
              <select
                id="select-gasto-proyecto"
                value={gastoCotizacionId}
                onChange={(e) => setGastoCotizacionId(e.target.value)}
                className={`w-full min-h-[40px] px-3 rounded-xl border text-[12.5px] font-semibold ${inputCls}`}
              >
                <option value="">Gasto general del taller (sin proyecto específico)</option>
                {activeQuotesForLinking.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.folio} — {c.cliente} ({formatMXN(c.total)})
                  </option>
                ))}
              </select>
              <p className={`m-0 mt-1 text-[11px] ${mutedText}`}>
                Vincularlo a una cotización te muestra la rentabilidad real de ese trabajo.
              </p>
            </div>
          </div>

          {gastoError && (
            <div
              role="alert"
              id="gasto-form-error"
              className="mt-3 p-2.5 rounded-xl border border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200 text-[12px] font-bold"
            >
              {gastoError}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetGastoForm();
                setGastoFormOpen(false);
              }}
              className={`min-h-[40px] px-4 py-2 rounded-xl border text-[12.5px] font-bold cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200'
                  : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-700'
              }`}
            >
              Cancelar
            </button>
            <button
              type="submit"
              id="btn-gasto-guardar"
              className="min-h-[40px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-extrabold cursor-pointer shadow-sm"
            >
              {editingGastoId ? 'Guardar Cambios' : 'Guardar Gasto'}
            </button>
          </div>
        </form>
      )}

      {/* Desglose por Proyecto */}
      <div className={`p-4 sm:p-5 rounded-2xl border ${cardSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
          <div>
            <h3 className="m-0 text-[16px] font-extrabold">Desglose por Proyecto</h3>
            <p className={`m-0 mt-0.5 text-[12px] ${mutedText}`}>
              Rentabilidad real por cliente: cotizado, cobrado, material protegido, gastos y saldo pendiente.
            </p>
          </div>
          <div className={`text-[12px] font-semibold ${mutedText}`}>
            <span>{resumen.proyectos.length} proyecto(s)</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{resumen.proyectosLiquidadosCount} liquidado(s)</span>
          </div>
        </div>

        {resumen.proyectos.length === 0 ? (
          <div className={`p-6 rounded-xl border border-dashed text-center ${softSurface}`}>
            <p className="m-0 text-[13.5px] font-bold">
              Sin proyectos aprobados o cobrados en este periodo
            </p>
            <p className={`m-0 mt-1 text-[12px] ${mutedText}`}>
              Aprueba una cotización o registra tu primer anticipo para ver el desglose de material protegido y ganancia real.
            </p>
          </div>
        ) : (
          <>
            {/* Tabla Desktop */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead>
                  <tr
                    className={`border-b ${
                      isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'
                    }`}
                  >
                    <th className="py-2.5 pr-3 font-bold">Cliente / Proyecto</th>
                    <th className="py-2.5 px-2.5 text-right font-bold">Total Cotizado</th>
                    <th className="py-2.5 px-2.5 text-right font-bold">Pagado hoy</th>
                    <th className="py-2.5 px-2.5 text-right font-bold">Material Protegido</th>
                    <th className="py-2.5 px-2.5 text-right font-bold">Gastos Asoc.</th>
                    <th className="py-2.5 px-2.5 text-right font-bold">Ganancia Neta</th>
                    <th className="py-2.5 px-2.5 text-right font-bold">Saldo Pendiente</th>
                    <th className="py-2.5 pl-3 text-right font-bold">Acción</th>
                  </tr>
                </thead>
                <tbody
                  className={isDark ? 'divide-y divide-slate-800' : 'divide-y divide-slate-200'}
                >
                  {resumen.proyectos.map((row) => {
                    const pct =
                      row.totalCotizado > 0
                        ? Math.min(100, Math.round((row.pagadoHastaHoy / row.totalCotizado) * 100))
                        : 0;
                    return (
                      <tr
                        key={row.cotizacionId}
                        data-project-folio={row.folio}
                        className={
                          isDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'
                        }
                      >
                        <td className="py-3 pr-3 align-top">
                          <div className="font-extrabold text-[13px]">{row.cliente}</div>
                          <div className={`text-[11px] mt-0.5 ${mutedText}`}>
                            <span className="mono">{row.folio}</span>
                            <span className="mx-1" aria-hidden="true">·</span>
                            <span
                              className={
                                row.liquidado
                                  ? 'font-bold text-emerald-600 dark:text-emerald-400'
                                  : row.pagadoHastaHoy > 0
                                    ? 'font-semibold text-blue-600 dark:text-sky-400'
                                    : ''
                              }
                            >
                              {row.liquidado
                                ? 'LIQUIDADO'
                                : row.pagadoHastaHoy > 0
                                  ? `${pct}% cobrado`
                                  : 'Pendiente de anticipo'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-2.5 text-right mono font-bold align-top">
                          {formatMXN(row.totalCotizado)}
                        </td>
                        <td className="py-3 px-2.5 text-right mono font-extrabold text-blue-700 dark:text-sky-400 align-top">
                          {formatMXN(row.pagadoHastaHoy)}
                        </td>
                        <td className="py-3 px-2.5 text-right mono font-bold text-amber-700 dark:text-amber-400 align-top">
                          {formatMXN(row.materialProtegido)}
                        </td>
                        <td className="py-3 px-2.5 text-right mono font-bold text-rose-700 dark:text-rose-400 align-top">
                          {formatMXN(row.gastosAsociados)}
                        </td>
                        <td className="py-3 px-2.5 text-right align-top">
                          <span
                            className={`mono font-extrabold block ${
                              row.gananciaNetaEsperada >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {formatMXN(row.gananciaNetaEsperada)}
                          </span>
                          <span className={`block text-[10.5px] mono ${mutedText}`}>
                            Caja: {formatMXN(row.gananciaDisponibleEnCaja)}
                          </span>
                        </td>
                        <td className="py-3 px-2.5 text-right mono font-extrabold align-top">
                          <span
                            className={
                              row.liquidado
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-300'
                            }
                          >
                            {row.liquidado ? '$0.00 MXN' : formatMXN(row.saldoPendiente)}
                          </span>
                        </td>
                        <td className="py-3 pl-3 text-right align-top">
                          <button
                            type="button"
                            onClick={() => {
                              setTicketTargetCot(row.cotizacion);
                              setTicketModalOpen(true);
                            }}
                            className="min-h-[34px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11.5px] font-bold cursor-pointer whitespace-nowrap"
                          >
                            {row.liquidado ? 'Ver Tickets' : 'Registrar Pago'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Tarjetas Móvil / Tablet */}
            <div className="lg:hidden flex flex-col gap-3">
              {resumen.proyectos.map((row) => (
                <div
                  key={row.cotizacionId}
                  className={`p-3.5 rounded-xl border ${softSurface}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-extrabold text-[14px] truncate">{row.cliente}</div>
                      <div className={`text-[11.5px] ${mutedText}`}>
                        <span className="mono">{row.folio}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span
                          className={
                            row.liquidado
                              ? 'font-bold text-emerald-600 dark:text-emerald-400'
                              : ''
                          }
                        >
                          {row.liquidado ? 'LIQUIDADO 100%' : 'En cobro'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTicketTargetCot(row.cotizacion);
                        setTicketModalOpen(true);
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11.5px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {row.liquidado ? 'Ver Tickets' : 'Registrar Pago'}
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[12px]">
                    <div>
                      <span className={`block text-[10.5px] ${mutedText}`}>Total Cotizado</span>
                      <strong className="mono font-bold">{formatMXN(row.totalCotizado)}</strong>
                    </div>
                    <div>
                      <span className={`block text-[10.5px] ${mutedText}`}>Pagado hasta hoy</span>
                      <strong className="mono font-extrabold text-blue-700 dark:text-sky-400">
                        {formatMXN(row.pagadoHastaHoy)}
                      </strong>
                    </div>
                    <div>
                      <span className={`block text-[10.5px] ${mutedText}`}>Material Protegido</span>
                      <strong className="mono font-bold text-amber-700 dark:text-amber-400">
                        {formatMXN(row.materialProtegido)}
                      </strong>
                    </div>
                    <div>
                      <span className={`block text-[10.5px] ${mutedText}`}>Gastos Asociados</span>
                      <strong className="mono font-bold text-rose-700 dark:text-rose-400">
                        {formatMXN(row.gastosAsociados)}
                      </strong>
                    </div>
                    <div>
                      <span className={`block text-[10.5px] ${mutedText}`}>Ganancia Neta</span>
                      <strong className="mono font-extrabold text-emerald-700 dark:text-emerald-400">
                        {formatMXN(row.gananciaNetaEsperada)}
                      </strong>
                    </div>
                    <div>
                      <span className={`block text-[10.5px] ${mutedText}`}>Saldo Pendiente</span>
                      <strong className="mono font-extrabold">
                        {row.liquidado ? '$0.00 MXN' : formatMXN(row.saldoPendiente)}
                      </strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Historial de Gastos Extra + Comprobantes Emitidos en 2 columnas en pantallas grandes */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
        {/* Historial de Gastos Extra */}
        <div className={`p-4 sm:p-5 rounded-2xl border ${cardSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="m-0 text-[15.5px] font-extrabold">Historial de Gastos Extra</h3>
              <p className={`m-0 mt-0.5 text-[12px] ${mutedText}`}>
                Edita o elimina cualquier captura con error.
              </p>
            </div>
            <select
              aria-label="Filtrar gastos por categoría"
              value={gastoFilterCat}
              onChange={(e) =>
                setGastoFilterCat(e.target.value as 'todas' | CategoriaGastoTaller)
              }
              className={`min-h-[36px] px-2.5 rounded-lg border text-[12px] font-semibold ${inputCls}`}
            >
              <option value="todas">Todas las categorías</option>
              {CATEGORIA_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {visibleGastos.length === 0 ? (
            <div className={`p-5 rounded-xl border border-dashed text-center ${softSurface}`}>
              <p className="m-0 text-[13px] font-bold">No hay gastos registrados en este periodo</p>
              <button
                type="button"
                onClick={handleOpenNewGasto}
                className="mt-2.5 min-h-[36px] px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-[12px] font-extrabold cursor-pointer"
              >
                + Registrar primer gasto
              </button>
            </div>
          ) : (
            <div
              id="lista-gastos-taller"
              className={isDark ? 'divide-y divide-slate-800' : 'divide-y divide-slate-200'}
            >
              {visibleGastos.map((g) => (
                <div
                  key={g.id}
                  data-gasto-id={g.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[13px] truncate">{g.concepto}</div>
                    <div className={`text-[11.5px] mt-0.5 ${mutedText}`}>
                      <span>{CATEGORIA_GASTO_LABELS[g.categoria]}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="mono">{formatDateEsMxShort(g.fecha)}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>
                        {g.cotizacionFolio
                          ? `Proyecto ${g.cotizacionFolio} (${g.clienteNombre || ''})`
                          : 'Gasto general del taller'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <strong className="mono text-[13.5px] font-extrabold text-rose-700 dark:text-rose-400">
                      {formatMXN(g.monto)}
                    </strong>
                    {confirmDeleteGastoId === g.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteGasto(g.id)}
                          className="min-h-[30px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold cursor-pointer"
                        >
                          Sí, borrar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteGastoId(null)}
                          className={`min-h-[30px] px-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                            isDark
                              ? 'border-slate-700 bg-slate-800 text-slate-200'
                              : 'border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleEditGasto(g)}
                          aria-label={`Editar gasto ${g.concepto}`}
                          className={`min-w-[32px] min-h-[32px] rounded-lg border flex items-center justify-center cursor-pointer ${
                            isDark
                              ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200'
                              : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-700'
                          }`}
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteGastoId(g.id)}
                          aria-label={`Eliminar gasto ${g.concepto}`}
                          className={`min-w-[32px] min-h-[32px] rounded-lg border flex items-center justify-center cursor-pointer ${
                            isDark
                              ? 'border-rose-900/60 bg-rose-950/40 hover:bg-rose-950 text-rose-300'
                              : 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Comprobantes / Tickets de Pago Emitidos */}
        <div className={`p-4 sm:p-5 rounded-2xl border ${cardSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="m-0 text-[15.5px] font-extrabold">
                Comprobantes / Tickets de Pago Emitidos
              </h3>
              <p className={`m-0 mt-0.5 text-[12px] ${mutedText}`}>
                Descarga el PDF o reenvía el resumen por WhatsApp en cualquier momento.
              </p>
            </div>
            <span className={`mono text-[12px] font-bold ${mutedText}`}>
              {resumen.pagosEnPeriodo.length} recibo(s)
            </span>
          </div>

          {resumen.pagosEnPeriodo.length === 0 ? (
            <div className={`p-5 rounded-xl border border-dashed text-center ${softSurface}`}>
              <p className="m-0 text-[13px] font-bold">Sin comprobantes emitidos en este periodo</p>
              <p className={`m-0 mt-1 text-[12px] ${mutedText}`}>
                Registra un anticipo, abono o liquidación desde cualquier proyecto aprobado.
              </p>
            </div>
          ) : (
            <div
              id="lista-recibos-taller"
              className={isDark ? 'divide-y divide-slate-800' : 'divide-y divide-slate-200'}
            >
              {resumen.pagosEnPeriodo.map((p) => (
                <div
                  key={p.id}
                  data-recibo-folio={p.folio}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="mono font-extrabold text-[12.5px] text-blue-700 dark:text-sky-400">
                        {p.folio}
                      </span>
                      <span className="font-bold text-[13px] truncate">{p.clienteNombre}</span>
                    </div>
                    <div className={`text-[11.5px] mt-0.5 ${mutedText}`}>
                      <span>{TIPO_COMPROBANTE_LABELS[p.tipo].replace(' (100% Pagado)', '')}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{METODO_PAGO_LABELS[p.metodoPago]}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="mono">{formatDateTimeEsMx(p.fechaHoraIso || p.createdAt)}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <div className="text-right">
                      <strong className="mono block text-[13.5px] font-extrabold text-emerald-700 dark:text-emerald-400">
                        {formatMXN(p.monto)}
                      </strong>
                      <span className={`block mono text-[10.5px] ${mutedText}`}>
                        {p.saldoPendienteSnapshot <= 0.01
                          ? 'LIQUIDADO'
                          : `Saldo ${formatMXN(p.saldoPendienteSnapshot)}`}
                      </span>
                    </div>
                    {confirmDeletePagoId === p.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeletePago(p.id)}
                          className="min-h-[30px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold cursor-pointer"
                        >
                          Borrar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePagoId(null)}
                          className={`min-h-[30px] px-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                            isDark
                              ? 'border-slate-700 bg-slate-800 text-slate-200'
                              : 'border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleRedownloadPagoPdf(p)}
                          aria-label={`Descargar PDF del recibo ${p.folio}`}
                          title={`Descargar PDF ${p.folio}`}
                          className={`min-w-[32px] min-h-[32px] rounded-lg border flex items-center justify-center cursor-pointer ${
                            isDark
                              ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200'
                              : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-700'
                          }`}
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResendPagoWhatsapp(p)}
                          aria-label={`Enviar recibo ${p.folio} por WhatsApp`}
                          title={`Enviar ${p.folio} por WhatsApp`}
                          className="min-w-[32px] min-h-[32px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePagoId(p.id)}
                          aria-label={`Eliminar recibo ${p.folio}`}
                          className={`min-w-[32px] min-h-[32px] rounded-lg border flex items-center justify-center cursor-pointer ${
                            isDark
                              ? 'border-rose-900/60 bg-rose-950/40 hover:bg-rose-950 text-rose-300'
                              : 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal de Tickets de Pago */}
      <TicketPagoModal
        open={ticketModalOpen}
        cotizacion={ticketTargetCot}
        availableCotizaciones={activeQuotesForLinking}
        taller={taller}
        isDark={isDark}
        showFreeBrandingFooter={showFreeBrandingFooter}
        onClose={() => {
          setTicketModalOpen(false);
          setTicketTargetCot(null);
        }}
        onPagoSaved={() => {
          setPagos(loadPagosTaller());
        }}
        onShowToast={onShowToast}
      />

      <a
        ref={waAnchorRef}
        href="https://wa.me/"
        target="_blank"
        rel="noopener noreferrer"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
      >
        Enviar recibo por WhatsApp
      </a>
    </div>
  );
};
