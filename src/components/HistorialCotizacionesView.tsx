import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CloudUpload } from 'lucide-react';
import {
  CotizacionEstado,
  CotizacionGuardada,
  DEFAULT_TALLER,
  deleteCotizacionGuardada,
  filterCotizacionesByEstado,
  formatMXN,
  loadCotizacionesGuardadas,
  renewCotizacionGuardadaVigenciaLocal,
  syncCotizacionInteractiveMetadata,
  TallerConfig,
  updateCotizacionEstado,
} from '../utils/storageHelpers';
import {
  enqueueOfflineCotizacion,
  isCotizacionPendingSync,
  loadOfflineCotizacionesQueue,
  OFFLINE_SYNC_QUEUE_EVENT,
  type OfflineCotizacionQueueItem,
} from '../utils/offlineSyncQueue';
import {
  buildSendInteractiveQuoteToClientWhatsappUrl,
  deleteLocalPresupuestoInteractivo,
  loadLocalPresupuestosInteractivos,
  saveLocalPresupuestoInteractivo,
  splitClientPhoneForWhatsapp,
  type PresupuestoInteractivoDoc,
} from '../utils/presupuestoInteractivo';
import {
  formatQuoteViewDate,
  formatQuoteViewsBadge,
} from '../utils/presupuestoAcabadosLogic';
import {
  deletePresupuestoInteractivoCloud,
  publishPresupuestoInteractivoCloudDetailed,
  renewPresupuestoInteractivoVigenciaCloud,
  subscribePresupuestosInteractivosCloud,
} from '../utils/cloudSync';
import {
  getCotizacionVigenciaStatus,
  prepareCotizacionForResend,
} from '../utils/historialCotizacionActions';
import {
  COLORES_CONFIG,
  LINEAS_CONFIG,
  VIDRIOS_CONFIG,
} from '../utils/alumineroLogic';
import type { DeduccionResumen } from '../utils/sobrantesWorkflow';
import {
  FINANZAS_UPDATED_EVENT,
  getProyectoPaymentStatus,
  loadPagosTaller,
  PagoProyectoRecord,
} from '../utils/finanzasLogic';
import { TicketPagoModal } from './TicketPagoModal';

interface Props {
  isOnline?: boolean;
  taller?: TallerConfig;
  deviceId?: string;
  onSyncPendingQueue?: () => void;
  onGoHoja: () => void;
  onAprobarCotizacion?: (cotizacion: CotizacionGuardada) => DeduccionResumen | null;
  onRechazarCotizacion?: (cotizacion: CotizacionGuardada) => void;
  onEliminarCotizacion?: (cotizacion: CotizacionGuardada) => void;
  onGenerarContrato?: (cotizacion: CotizacionGuardada) => void;
  onCargarEnModulacion?: (cotizacion: CotizacionGuardada) => void;
  onEditarActualizarCotizacion?: (cotizacion: CotizacionGuardada) => void;
  showFreeBrandingFooter?: boolean;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

const ESTADO_LABELS: Record<CotizacionEstado, string> = {
  enviada: '🟡 En espera',
  aprobada: '🟢 Aprobada',
  rechazada: '🔴 Rechazada / Cancelada',
};

const ESTADO_BADGE_CLASSES: Record<CotizacionEstado, string> = {
  enviada: 'bg-amber-50 text-amber-800 border-amber-300',
  aprobada: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  rechazada: 'bg-rose-50 text-rose-800 border-rose-300',
};

export const HistorialCotizacionesView: React.FC<Props> = ({
  isOnline = true,
  taller,
  deviceId,
  onSyncPendingQueue,
  onGoHoja,
  onAprobarCotizacion,
  onRechazarCotizacion,
  onEliminarCotizacion,
  onGenerarContrato,
  onCargarEnModulacion,
  onEditarActualizarCotizacion,
  showFreeBrandingFooter = false,
  onShowToast,
}) => {
  const [items, setItems] = useState<CotizacionGuardada[]>(() => loadCotizacionesGuardadas());
  const [pendingQueue, setPendingQueue] = useState<OfflineCotizacionQueueItem[]>(() =>
    loadOfflineCotizacionesQueue()
  );
  const [filtroEstado, setFiltroEstado] = useState<'todas' | CotizacionEstado>('enviada');
  const [busqueda, setBusqueda] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedDetailId, setSelectedDetailId] = useState<string | null>(null);
  const [resendPanelOpen, setResendPanelOpen] = useState(false);
  const [resendPrefix, setResendPrefix] = useState('+52');
  const [resendPhone, setResendPhone] = useState('');
  const [renovarVigencia8Dias, setRenovarVigencia8Dias] = useState(false);
  const [resendingWa, setResendingWa] = useState(false);
  const resendAnchorRef = useRef<HTMLAnchorElement | null>(null);
  const [recienAprobada, setRecienAprobada] = useState<{
    cotizacion: CotizacionGuardada;
    resumen?: DeduccionResumen | null;
  } | null>(null);
  const [pagosTaller, setPagosTaller] = useState<PagoProyectoRecord[]>(() => loadPagosTaller());
  const [ticketCotizacion, setTicketCotizacion] = useState<CotizacionGuardada | null>(null);

  useEffect(() => {
    const syncLocal = () => {
      const localQuotes = loadLocalPresupuestosInteractivos();
      const localUpdates = Object.values(localQuotes).map((q) => ({
        presupuestoInteractivoId: q.id,
        folio: q.folio,
        vistas: q.vistas,
        primeraVista: q.primeraVista,
        ultimaVista: q.ultimaVista,
        estatus: q.estatus,
        aprobadaPorClienteAt: q.aprobadoPorClienteAt,
        total: q.total,
        acabadosSeleccionados: q.acabadosSeleccionados
          ? {
              colorLabel: q.acabadosSeleccionados.colorLabel,
              vidrioLabel: q.acabadosSeleccionados.vidrioLabel,
              aperturaLabel: q.acabadosSeleccionados.aperturaLabel,
            }
          : null,
      }));
      const merged =
        localUpdates.length > 0
          ? syncCotizacionInteractiveMetadata(localUpdates)
          : loadCotizacionesGuardadas();
      setItems(merged);
      setPendingQueue(loadOfflineCotizacionesQueue());
      setPagosTaller(loadPagosTaller());
      return merged;
    };

    syncLocal();

    window.addEventListener('focus', syncLocal);
    window.addEventListener('storage', syncLocal);
    window.addEventListener('aluminero:cotizaciones-updated', syncLocal);
    window.addEventListener(FINANZAS_UPDATED_EVENT, syncLocal);
    window.addEventListener(OFFLINE_SYNC_QUEUE_EVENT, syncLocal);
    return () => {
      window.removeEventListener('focus', syncLocal);
      window.removeEventListener('storage', syncLocal);
      window.removeEventListener('aluminero:cotizaciones-updated', syncLocal);
      window.removeEventListener(FINANZAS_UPDATED_EVENT, syncLocal);
      window.removeEventListener(OFFLINE_SYNC_QUEUE_EVENT, syncLocal);
    };
  }, []);

  const interactiveIdsKey = useMemo(
    () =>
      Array.from(
        new Set(
          items
            .map((c) => c.presupuestoInteractivoId)
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        )
      )
        .sort()
        .join(','),
    [items]
  );

  const hasCardsWithoutInteractiveId = useMemo(
    () => items.some((c) => !c.presupuestoInteractivoId),
    [items]
  );

  useEffect(() => {
    if (!isOnline) return;
    const quoteIds = interactiveIdsKey ? interactiveIdsKey.split(',').filter(Boolean) : [];

    const applyCloudDocs = (cloudDocs: PresupuestoInteractivoDoc[]) => {
      if (!cloudDocs.length) return;
      for (const q of cloudDocs) {
        saveLocalPresupuestoInteractivo(q);
      }
      const next = syncCotizacionInteractiveMetadata(
        cloudDocs.map((q) => ({
          presupuestoInteractivoId: q.id,
          folio: q.folio,
          vistas: q.vistas,
          primeraVista: q.primeraVista,
          ultimaVista: q.ultimaVista,
          estatus: q.estatus,
          aprobadaPorClienteAt: q.aprobadoPorClienteAt,
          total: q.total,
          acabadosSeleccionados: q.acabadosSeleccionados
            ? {
                colorLabel: q.acabadosSeleccionados.colorLabel,
                vidrioLabel: q.acabadosSeleccionados.vidrioLabel,
                aperturaLabel: q.acabadosSeleccionados.aperturaLabel,
              }
            : null,
        }))
      );
      setItems(next);
    };

    return subscribePresupuestosInteractivosCloud(
      {
        quoteIds,
        includeSignedInOwnerQuery: true,
      },
      applyCloudDocs
    );
  }, [isOnline, interactiveIdsKey, hasCardsWithoutInteractiveId]);

  const filteredByStatus = useMemo(
    () => filterCotizacionesByEstado(items, filtroEstado),
    [items, filtroEstado]
  );

  const visibleItems = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return filteredByStatus;
    return filteredByStatus.filter(
      (c) =>
        (c?.folio || '').toLowerCase().includes(q) ||
        (c?.cliente || '').toLowerCase().includes(q) ||
        (c?.telefono || '').toLowerCase().includes(q) ||
        (c?.direccion || '').toLowerCase().includes(q)
    );
  }, [filteredByStatus, busqueda]);

  const stats = useMemo(() => {
    let enEspera = 0;
    let aprobadas = 0;
    let rechazadas = 0;
    let montoAprobado = 0;
    for (const c of items) {
      if (c.estado === 'aprobada') {
        aprobadas += 1;
        montoAprobado += Number(c.total) || 0;
      } else if (c.estado === 'rechazada') {
        rechazadas += 1;
      } else {
        enEspera += 1;
      }
    }
    return { total: items.length, enEspera, aprobadas, rechazadas, montoAprobado };
  }, [items]);

  const queueOfflineStateChange = (updatedItem: CotizacionGuardada, estado: CotizacionEstado) => {
    const offlineNow = !isOnline || (typeof navigator !== 'undefined' && !navigator.onLine);
    if (!offlineNow) return false;
    const nextQueue = enqueueOfflineCotizacion({
      key: `cotizacion:${updatedItem.folio || updatedItem.id}`,
      action: 'update_estado',
      cotizacionId: updatedItem.id,
      folio: updatedItem.folio,
      cliente: updatedItem.cliente,
      total: updatedItem.total,
      estado,
    });
    setPendingQueue(nextQueue);
    return true;
  };

  const handleApprove = (cot: CotizacionGuardada) => {
    let resumen: DeduccionResumen | null = null;
    if (onAprobarCotizacion) {
      resumen = onAprobarCotizacion(cot);
    } else {
      updateCotizacionEstado(cot.id, 'aprobada');
    }
    const refreshed = loadCotizacionesGuardadas();
    setItems(refreshed);
    const updated = refreshed.find((c) => c.id === cot.id) || { ...cot, estado: 'aprobada' as const };
    queueOfflineStateChange(updated, 'aprobada');
    setRecienAprobada({ cotizacion: updated, resumen });
    setFiltroEstado('aprobada');
  };

  const handleReject = (cot: CotizacionGuardada) => {
    if (onRechazarCotizacion) {
      onRechazarCotizacion(cot);
    } else {
      updateCotizacionEstado(cot.id, 'rechazada');
      onShowToast(`Cotización ${cot.folio} rechazada / cancelada`);
    }
    const refreshed = loadCotizacionesGuardadas();
    setItems(refreshed);
    const updated = refreshed.find((c) => c.id === cot.id) || { ...cot, estado: 'rechazada' as const };
    queueOfflineStateChange(updated, 'rechazada');
    if (recienAprobada?.cotizacion.id === cot.id) {
      setRecienAprobada(null);
    }
    // Mover inmediatamente a la pestaña de Rechazadas / Canceladas donde está el botón 🗑️ Eliminar
    setFiltroEstado('rechazada');
  };

  const handleConfirmDelete = async (cot: CotizacionGuardada) => {
    if (deletingId) return;
    setDeletingId(cot.id);
    try {
      if (cot.presupuestoInteractivoId) {
        await deletePresupuestoInteractivoCloud(cot.presupuestoInteractivoId);
        deleteLocalPresupuestoInteractivo(cot.presupuestoInteractivoId);
      }
      if (onEliminarCotizacion) {
        onEliminarCotizacion(cot);
      } else {
        deleteCotizacionGuardada(cot.id);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
        }
        onShowToast(`🗑️ Cotización #${cot.folio} eliminada definitivamente`);
      }
      setItems(loadCotizacionesGuardadas());
      setConfirmDeleteId(null);
      if (selectedDetailId === cot.id) {
        setSelectedDetailId(null);
      }
      if (recienAprobada?.cotizacion.id === cot.id) {
        setRecienAprobada(null);
      }
    } finally {
      setDeletingId(null);
    }
  };

  const selectedDetail = useMemo(
    () => (selectedDetailId ? items.find((c) => c.id === selectedDetailId) || null : null),
    [items, selectedDetailId]
  );

  const selectedInteractiveDoc = useMemo(() => {
    if (!selectedDetail) return null;
    const localMap = loadLocalPresupuestosInteractivos();
    if (selectedDetail.presupuestoInteractivoId && localMap[selectedDetail.presupuestoInteractivoId]) {
      return localMap[selectedDetail.presupuestoInteractivoId];
    }
    const cleanFolio = String(selectedDetail.folio || '').trim().replace(/^#+/, '').toUpperCase();
    return (
      Object.values(localMap).find(
        (q) => String(q.folio || '').trim().replace(/^#+/, '').toUpperCase() === cleanFolio
      ) || null
    );
  }, [selectedDetail]);

  const selectedVigenciaStatus = useMemo(
    () =>
      selectedDetail
        ? getCotizacionVigenciaStatus(selectedDetail, selectedInteractiveDoc)
        : null,
    [selectedDetail, selectedInteractiveDoc]
  );

  useEffect(() => {
    setResendPanelOpen(false);
    if (!selectedDetail) return;
    const parsed = splitClientPhoneForWhatsapp(
      selectedDetail.telefono || selectedInteractiveDoc?.clienteTel
    );
    setResendPrefix(parsed.prefix);
    setResendPhone(parsed.localNumber);
    const vig = getCotizacionVigenciaStatus(selectedDetail, selectedInteractiveDoc);
    setRenovarVigencia8Dias(vig.vencidaOMasDe8Dias);
  }, [selectedDetailId]);

  const handleConfirmarReenviarWhatsapp = async () => {
    if (!selectedDetail || resendingWa) return;
    setResendingWa(true);
    try {
      const effectiveTaller = taller || DEFAULT_TALLER;
      const shouldRenew = Boolean(renovarVigencia8Dias);
      const { updatedCotizacion, interactiveDoc, shareUrl } = prepareCotizacionForResend({
        cotizacion: selectedDetail,
        interactiveDoc: selectedInteractiveDoc,
        taller: effectiveTaller,
        deviceId,
        renovarVigencia: shouldRenew,
      });

      saveLocalPresupuestoInteractivo(interactiveDoc);

      if (shouldRenew || !selectedDetail.presupuestoInteractivoId) {
        const nextList = renewCotizacionGuardadaVigenciaLocal(selectedDetail.id, {
          fecha: updatedCotizacion.fecha,
          vigenciaDias: updatedCotizacion.vigenciaDias ?? 8,
          updatedAt: updatedCotizacion.updatedAt ?? Date.now(),
          presupuestoInteractivoId: interactiveDoc.id,
        });
        setItems(nextList);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
        }
      }

      if (isOnline) {
        if (shouldRenew) {
          await renewPresupuestoInteractivoVigenciaCloud(interactiveDoc, 8).catch(() => false);
        } else if (!selectedInteractiveDoc) {
          await publishPresupuestoInteractivoCloudDetailed(interactiveDoc).catch(() => null);
        }
      }

      const waUrl = buildSendInteractiveQuoteToClientWhatsappUrl({
        doc: interactiveDoc,
        shareUrl,
        recipientPhone: resendPhone,
        countryPrefix: resendPrefix,
      });

      if (resendAnchorRef.current) {
        resendAnchorRef.current.href = waUrl;
        resendAnchorRef.current.click();
      }

      onShowToast(
        shouldRenew
          ? `📲 Vigencia renovada por 8 días y enlace ${interactiveDoc.id} listo en WhatsApp.`
          : `📲 Enlace ${interactiveDoc.id} listo para reenviar por WhatsApp.`,
        true
      );
    } finally {
      setResendingWa(false);
    }
  };

  return (
    <section id="view-cotizaciones" className="screen-animate pb-24">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h1 className="m-0 text-[21px] font-extrabold text-slate-900 dark:text-white">
            Historial de Cotizaciones por Estatus
          </h1>
          <p className="m-0 text-[12.5px] text-slate-600 dark:text-slate-300 mt-0.5">
            Conectado a tu Inventario y Sobrantes: aparta al emitir, libera al cancelar, descuenta y genera Contrato al aprobar.
          </p>
        </div>
        <button
          type="button"
          id="btn-cotizaciones-ir-hoja"
          onClick={onGoHoja}
          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-[12.5px] cursor-pointer"
        >
          📄 Ir a Hoja de Cotización
        </button>
      </div>

      {/* Aviso directo tras aprobar cotización -> Generar Contrato */}
      {recienAprobada && (
        <div
          id="cotizacion-aprobada-contrato-banner"
          role="status"
          className="mb-4 p-4 rounded-2xl border-2 border-emerald-400 bg-emerald-950/90 text-white shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div>
            <div className="text-[14.5px] font-extrabold text-emerald-300">
              🟢 Cotización #{recienAprobada.cotizacion.folio} aprobada e inventario actualizado
            </div>
            <p className="m-0 mt-1 text-[12px] text-emerald-100">
              {recienAprobada.resumen && !recienAprobada.resumen.alreadyDeducted
                ? `Descontados: ${recienAprobada.resumen.tramosDescontados} tramo(s), ${recienAprobada.resumen.sobrantesPerfilConsumidos + recienAprobada.resumen.sobrantesPerfilActualizados.length} sobrante(s) PR y ${recienAprobada.resumen.sobrantesVidrioConsumidos + recienAprobada.resumen.sobrantesVidrioActualizados.length} sobrante(s) VR.`
                : 'Materiales y retazos comprometidos procesados en tu inventario.'}{' '}
              Ya puedes convertir esta cotización en Contrato listo para firmar y pasar a Taller.
            </p>
            {recienAprobada.resumen?.sobrantesPerfilActualizados &&
              recienAprobada.resumen.sobrantesPerfilActualizados.length > 0 && (
                <div className="mt-1.5 text-[11.5px] font-bold text-amber-200">
                  ♻️ Sobrantes actualizados conservando etiqueta:{' '}
                  {recienAprobada.resumen.sobrantesPerfilActualizados
                    .map((u) => `${u.folioEtiqueta} → ${u.largoRestanteCm} cm restantes`)
                    .join(' · ')}
                </div>
              )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              id="btn-banner-registrar-pago"
              onClick={() => setTicketCotizacion(recienAprobada.cotizacion)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white font-extrabold text-[13px] cursor-pointer shadow whitespace-nowrap"
            >
              Registrar Pago / Generar Ticket
            </button>
            {onGenerarContrato && (
              <button
                type="button"
                id="btn-banner-generar-contrato"
                onClick={() => onGenerarContrato(recienAprobada.cotizacion)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-[13px] cursor-pointer shadow whitespace-nowrap"
              >
                📝 Generar Contrato
              </button>
            )}
            <button
              type="button"
              onClick={() => setRecienAprobada(null)}
              className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11.5px] font-bold cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {pendingQueue.length > 0 && (
        <div
          id="cotizaciones-sync-queue-bar"
          role="status"
          className="mb-4 px-3.5 py-2.5 rounded-xl border border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-400/70 dark:bg-amber-500/15 dark:text-amber-100 text-[12px] font-bold flex flex-wrap items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <CloudUpload className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" aria-hidden="true" />
            <span>
              {isOnline
                ? `${pendingQueue.length} cotización(es) pendiente(s) de sincronizar con la nube.`
                : `Sin conexión: ${pendingQueue.length} cotización(es) guardada(s) en cola persistente.`}
            </span>
          </span>
          {isOnline && onSyncPendingQueue && (
            <button
              type="button"
              id="btn-cotizaciones-sync-now"
              onClick={onSyncPendingQueue}
              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11.5px] font-extrabold cursor-pointer"
            >
              Sincronizar ahora
            </button>
          )}
        </div>
      )}

      <div
        role="group"
        aria-label="Filtrar cotizaciones por estado"
        className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4"
      >
        {(
          [
            {
              id: 'enviada' as const,
              label: '🟡 En espera',
              count: stats.enEspera,
              labelCls: 'text-amber-600',
              valueCls: 'text-amber-700',
            },
            {
              id: 'aprobada' as const,
              label: '🟢 Aprobadas',
              count: stats.aprobadas,
              labelCls: 'text-emerald-600',
              valueCls: 'text-emerald-700',
            },
            {
              id: 'rechazada' as const,
              label: '🔴 Rechazadas',
              count: stats.rechazadas,
              labelCls: 'text-rose-600',
              valueCls: 'text-rose-700',
            },
          ] as const
        ).map((card) => {
          const active = filtroEstado === card.id;
          return (
            <button
              key={card.id}
              id={`btn-estatus-card-${card.id}`}
              type="button"
              data-status-filter-card={card.id}
              data-active={active ? 'true' : 'false'}
              aria-pressed={active}
              onClick={() => setFiltroEstado(card.id)}
              className={`text-left rounded-2xl p-3 cursor-pointer transition-all ${
                active
                  ? 'bg-blue-50/70 text-[#1E293B] border-2 border-[#1D4ED8] ring-2 ring-[#1D4ED8]/30 shadow-md'
                  : 'bg-white text-[#1E293B] border border-slate-300 hover:border-[#1D4ED8]/60 hover:bg-slate-50 shadow-sm'
              }`}
            >
              <span className={`block text-[10.5px] uppercase font-extrabold ${card.labelCls}`}>
                {card.label}
              </span>
              <strong className={`mono text-[18px] font-extrabold ${card.valueCls}`}>
                {card.count}
              </strong>
            </button>
          );
        })}
        <div className="bg-white text-[#1E293B] border border-slate-300 rounded-2xl p-3 shadow-sm">
          <span className="block text-[10.5px] uppercase font-extrabold text-emerald-700">
            Monto aprobado
          </span>
          <strong className="mono text-[15px] sm:text-[16px] font-extrabold text-emerald-800">
            {formatMXN(stats.montoAprobado)}
          </strong>
        </div>
      </div>

      <div className="bg-white text-[#1E293B] border-[1.5px] border-slate-300 rounded-[18px] p-4 shadow-xl">
        <div className="flex items-center gap-2 mb-3">
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar folio o cliente..."
            aria-label="Buscar cotización por folio o cliente"
            className="flex-1 min-w-0 min-h-[38px] rounded-xl border border-slate-300 px-3 text-[12.5px] font-semibold"
          />
          <button
            id="btn-historial-tab-todas"
            type="button"
            data-active={filtroEstado === 'todas' ? 'true' : 'false'}
            aria-pressed={filtroEstado === 'todas'}
            onClick={() => setFiltroEstado('todas')}
            className={`shrink-0 min-h-[38px] px-3.5 py-1.5 rounded-xl text-[12px] font-extrabold cursor-pointer transition-colors ${
              filtroEstado === 'todas'
                ? 'bg-[#1D4ED8] text-white border-2 border-[#1D4ED8] shadow-sm'
                : 'bg-slate-50 text-slate-700 border border-slate-300 hover:border-[#1D4ED8]/60 hover:bg-blue-50/40'
            }`}
          >
            Todas
          </button>
        </div>

        {visibleItems.length === 0 ? (
          <div className="py-10 text-center text-slate-500">
            <div className="text-[28px] mb-1">📋</div>
            <p className="m-0 text-[13.5px] font-bold text-slate-700">
              {items.length === 0
                ? 'Aún no hay cotizaciones emitidas'
                : 'No hay cotizaciones en esta pestaña'}
            </p>
            <p className="m-0 mt-1 text-[12px] text-slate-500">
              Al guardar, emitir PDF o enviar una cotización desde Hoja de Cotización quedará en 🟡 En espera y apartará automáticamente el material asignado.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {visibleItems.map((c) => {
              const tramosCount = (c.compromisosTramos || []).reduce((acc, t) => acc + t.tramos, 0);
              const prTags = (c.compromisosSobrantesPerfil || []).map((s) => s.folioEtiqueta);
              const vrTags = (c.compromisosSobrantesVidrio || []).map((s) => s.folioEtiqueta);
              const hasCompromisos = tramosCount > 0 || prTags.length > 0 || vrTags.length > 0;

              return (
                <article
                  key={c.id}
                  data-cotizacion-id={c.id}
                  data-cotizacion-folio={c.folio}
                  tabIndex={0}
                  role="button"
                  aria-label={`Ver detalle de cotización ${c.folio} de ${c.cliente}`}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) {
                      return;
                    }
                    setSelectedDetailId(c.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedDetailId(c.id);
                    }
                  }}
                  className="rounded-2xl border border-slate-200 bg-slate-50 hover:border-blue-400 hover:bg-blue-50/30 hover:shadow-md p-3.5 sm:p-4 flex flex-col gap-3 cursor-pointer transition-all"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mono px-2.5 py-0.5 rounded-lg bg-slate-900 text-white text-[11px] font-extrabold">
                          {c.folio}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-extrabold ${ESTADO_BADGE_CLASSES[c.estado]}`}
                        >
                          {c.aprobadaPorCliente && c.estado === 'aprobada'
                            ? '🟢 Aprobada por el cliente'
                            : ESTADO_LABELS[c.estado]}
                        </span>
                        {c.inventarioDescontado && c.estado === 'aprobada' && (
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10.5px] font-extrabold">
                            ✓ Inventario descontado
                          </span>
                        )}
                        {isCotizacionPendingSync(pendingQueue, c) && (
                          <span
                            data-pending-sync="true"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-[10.5px] font-extrabold"
                          >
                            <CloudUpload className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>En cola offline</span>
                          </span>
                        )}
                        {(() => {
                          const viewsBadge = formatQuoteViewsBadge(c.vistas, c.ultimaVista);
                          return (
                            <span
                              data-testid="cotizacion-vistas-badge"
                              data-vistas={viewsBadge.count}
                              title={[
                                c.primeraVista ? `Primera vista: ${formatQuoteViewDate(c.primeraVista)}` : '',
                                c.ultimaVista ? `Última vista: ${formatQuoteViewDate(c.ultimaVista)}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                              className={`inline-flex flex-col items-start px-2.5 py-0.5 rounded-lg border leading-tight ${
                                viewsBadge.isOpened
                                  ? 'border-blue-300 bg-blue-50 text-blue-800'
                                  : 'border-slate-300 bg-slate-100 text-slate-600'
                              }`}
                            >
                              <span className="text-[10.5px] font-extrabold whitespace-nowrap">
                                {viewsBadge.label}
                              </span>
                              {viewsBadge.isOpened && viewsBadge.ultimaVistaLabel && (
                                <span
                                  data-testid="cotizacion-ultima-vista"
                                  className="text-[9.5px] font-semibold text-blue-700 whitespace-nowrap"
                                >
                                  Última vista: {viewsBadge.ultimaVistaLabel}
                                </span>
                              )}
                            </span>
                          );
                        })()}
                        <span className="text-[11.5px] text-slate-500 font-semibold">{c.fecha}</span>
                      </div>

                      <div className="mt-1.5 text-[15px] font-extrabold text-slate-900 truncate">
                        {c.cliente}
                      </div>

                      {(c.telefono || c.direccion) && (
                        <div className="text-[11.5px] text-slate-600 mt-0.5 truncate">
                          {[c.telefono ? `Tel: ${c.telefono}` : '', c.direccion || '']
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}

                      <div className="mt-1.5 text-[12.5px] text-slate-700 font-semibold">
                        {c.piezasCount ?? c.partidas?.length ?? 0} partida(s) · Total:{' '}
                        <strong className="mono text-blue-700 font-extrabold">
                          {formatMXN(c.total)}
                        </strong>
                        {(() => {
                          const pStatus = getProyectoPaymentStatus(c, pagosTaller);
                          if (pStatus.pagadoHastaHoy <= 0 && c.estado !== 'aprobada') return null;
                          return (
                            <span className="ml-2 mono text-[11.5px]">
                              {' · '}
                              {pStatus.liquidado ? (
                                <strong className="text-emerald-700">LIQUIDADO 100%</strong>
                              ) : pStatus.pagadoHastaHoy > 0 ? (
                                <span className="text-slate-700">
                                  Pagado:{' '}
                                  <strong className="text-emerald-700">
                                    {formatMXN(pStatus.pagadoHastaHoy)}
                                  </strong>{' '}
                                  · Saldo:{' '}
                                  <strong className="text-amber-700">
                                    {formatMXN(pStatus.saldoPendiente)}
                                  </strong>
                                </span>
                              ) : (
                                <span className="text-amber-700">Sin anticipo registrado</span>
                              )}
                            </span>
                          );
                        })()}
                      </div>

                      {c.acabadosSeleccionados && (
                        <div
                          data-testid="cotizacion-acabados-cliente"
                          className="mt-1 text-[11px] font-bold text-blue-800"
                        >
                          Acabados elegidos por cliente:{' '}
                          {[
                            c.acabadosSeleccionados.colorLabel,
                            c.acabadosSeleccionados.vidrioLabel,
                            c.acabadosSeleccionados.aperturaLabel,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}

                      {/* Detalle de compromisos / sobrantes ligados a este folio */}
                      {hasCompromisos && (
                        <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold">
                          {c.estado === 'enviada' && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-950">
                              🔒 Comprometido en Cotización #{c.folio}
                            </span>
                          )}
                          {tramosCount > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-300 text-slate-700">
                              Tramos: {tramosCount}
                            </span>
                          )}
                          {prTags.map((tag) => (
                            <span
                              key={tag}
                              className="mono px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-900"
                            >
                              {tag}
                            </span>
                          ))}
                          {vrTags.map((tag) => (
                            <span
                              key={tag}
                              className="mono px-2 py-0.5 rounded-md bg-cyan-50 border border-cyan-200 text-cyan-900"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="mt-2 text-[11px] font-bold text-blue-700">
                        Tocar tarjeta para ver detalle completo y cargar en Modulación y Corte →
                      </div>
                    </div>

                    {/* Acciones por estatus */}
                    <div
                      className="flex flex-wrap items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {c.estado === 'enviada' && (
                        <>
                          <button
                            type="button"
                            data-action="aprobar-cotizacion"
                            onClick={() => handleApprove(c)}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-extrabold cursor-pointer shadow-sm"
                          >
                            ✅ Aprobar Cotización
                          </button>
                          <button
                            type="button"
                            data-action="rechazar-cotizacion"
                            onClick={() => handleReject(c)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 text-[12px] font-extrabold cursor-pointer"
                          >
                            ❌ Rechazar / Cancelar
                          </button>
                        </>
                      )}

                      {c.estado === 'aprobada' && (
                        <>
                          <button
                            type="button"
                            data-action="registrar-pago-ticket"
                            onClick={() => setTicketCotizacion(c)}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-extrabold cursor-pointer shadow-sm whitespace-nowrap"
                          >
                            Registrar Pago / Generar Ticket
                          </button>
                          {onGenerarContrato && (
                            <button
                              type="button"
                              data-action="generar-contrato"
                              onClick={() => onGenerarContrato(c)}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0B2545] hover:bg-blue-900 text-white text-[12px] font-extrabold cursor-pointer shadow-sm whitespace-nowrap"
                            >
                              📝 Generar Contrato
                            </button>
                          )}
                          <button
                            type="button"
                            data-action="rechazar-cotizacion"
                            onClick={() => handleReject(c)}
                            className="min-h-[36px] px-2.5 py-1 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-[11.5px] font-bold cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </>
                      )}

                      {c.estado === 'rechazada' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleApprove(c)}
                            className="min-h-[36px] px-3 py-1 rounded-xl bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 text-[11.5px] font-extrabold cursor-pointer"
                          >
                            Reactivar y Aprobar
                          </button>

                          {confirmDeleteId === c.id ? (
                            <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-rose-50 border border-rose-300">
                              <span className="text-[11px] font-bold text-rose-800 whitespace-nowrap">
                                ¿Borrar?
                              </span>
                              <button
                                type="button"
                                data-action="confirmar-eliminar-cotizacion"
                                disabled={deletingId === c.id}
                                onClick={() => void handleConfirmDelete(c)}
                                className="min-h-[30px] px-2.5 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold cursor-pointer disabled:opacity-60"
                              >
                                {deletingId === c.id ? 'Borrando...' : 'Sí, eliminar'}
                              </button>
                              <button
                                type="button"
                                data-action="cancelar-eliminar-cotizacion"
                                disabled={deletingId === c.id}
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[30px] px-2 py-0.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-bold cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              data-action="eliminar-cotizacion"
                              onClick={() => setConfirmDeleteId(c.id)}
                              className="min-h-[36px] px-2.5 py-1 rounded-xl bg-rose-50/80 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11.5px] font-bold cursor-pointer"
                              title="Eliminar definitivamente esta cotización cancelada"
                            >
                              🗑️ Eliminar
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal de detalle completo de cotización + botón directo a Modulación y Corte */}
      {selectedDetail &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="modal-cotizacion-detalle"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-cotizacion-detalle-title"
            className="fixed inset-0 z-[9990] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
            onClick={() => setSelectedDetailId(null)}
          >
          <div
            className="w-full max-w-[680px] max-h-[90vh] overflow-y-auto rounded-2xl bg-white text-slate-900 border border-slate-300 shadow-2xl p-4 sm:p-5 flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono px-2.5 py-0.5 rounded-lg bg-slate-900 text-white text-[11.5px] font-extrabold">
                    {selectedDetail.folio}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-extrabold ${ESTADO_BADGE_CLASSES[selectedDetail.estado]}`}
                  >
                    {selectedDetail.aprobadaPorCliente && selectedDetail.estado === 'aprobada'
                      ? '🟢 Aprobada por el cliente'
                      : ESTADO_LABELS[selectedDetail.estado]}
                  </span>
                  {(() => {
                    const vb = formatQuoteViewsBadge(selectedDetail.vistas, selectedDetail.ultimaVista);
                    return (
                      <span className="px-2 py-0.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-[10.5px] font-extrabold">
                        {vb.label}
                      </span>
                    );
                  })()}
                </div>
                <h2
                  id="modal-cotizacion-detalle-title"
                  className="m-0 mt-1.5 text-[18px] font-extrabold text-slate-900 truncate"
                >
                  {selectedDetail.cliente}
                </h2>
                <div className="text-[12px] text-slate-600 mt-0.5">
                  {[
                    selectedDetail.fecha,
                    selectedDetail.telefono ? `Tel: ${selectedDetail.telefono}` : '',
                    selectedDetail.direccion || '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
              <button
                type="button"
                id="btn-cerrar-cotizacion-detalle"
                onClick={() => setSelectedDetailId(null)}
                aria-label="Cerrar detalle de cotización"
                className="min-w-[34px] min-h-[34px] rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold text-[15px] cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            {/* Acabados elegidos por el cliente */}
            {(selectedDetail.acabadosSeleccionados || selectedInteractiveDoc?.acabadosSeleccionados) && (
              <div
                id="modal-cotizacion-acabados"
                className="p-3 rounded-xl border border-blue-300 bg-blue-50 text-blue-950"
              >
                <div className="text-[11.5px] font-extrabold uppercase tracking-wide text-blue-800 mb-1">
                  Acabados elegidos por el cliente
                </div>
                <div className="flex flex-wrap gap-2 text-[12px] font-bold">
                  {(() => {
                    const acab =
                      selectedDetail.acabadosSeleccionados ||
                      selectedInteractiveDoc?.acabadosSeleccionados;
                    return (
                      <>
                        {acab?.colorLabel && (
                          <span className="px-2.5 py-1 rounded-lg bg-white border border-blue-200">
                            Color: <strong>{acab.colorLabel}</strong>
                          </span>
                        )}
                        {acab?.vidrioLabel && (
                          <span className="px-2.5 py-1 rounded-lg bg-white border border-blue-200">
                            Vidrio: <strong>{acab.vidrioLabel}</strong>
                          </span>
                        )}
                        {acab?.aperturaLabel && (
                          <span className="px-2.5 py-1 rounded-lg bg-white border border-blue-200">
                            Apertura: <strong>{acab.aperturaLabel}</strong>
                          </span>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* Listado completo de partidas y medidas */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[13px] font-extrabold text-slate-900">
                  Partidas y Medidas ({selectedDetail.partidas?.length || selectedInteractiveDoc?.partidas?.length || selectedDetail.piezasCount || 0})
                </span>
                <span className="mono text-[15px] font-extrabold text-blue-700">
                  Total: {formatMXN(selectedDetail.total)}
                </span>
              </div>

              {Array.isArray(selectedDetail.partidas) && selectedDetail.partidas.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {selectedDetail.partidas.map((p, idx) => (
                    <div
                      key={p.id || idx}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-extrabold text-slate-900">
                          {idx + 1}. {p.etiqueta || p.area || 'Partida'} ·{' '}
                          <span className="text-blue-700">
                            {LINEAS_CONFIG[p.linea]?.nombre || p.linea}
                          </span>
                        </div>
                        <div className="text-[12px] text-slate-600 mt-0.5 font-semibold">
                          Medidas: <strong className="mono text-slate-900">{p.anchoCm} × {p.altoCm} cm</strong> · Cant: <strong>{p.cantidad}</strong> · Color:{' '}
                          <strong>{COLORES_CONFIG[p.color]?.nombre || p.color}</strong> · Vidrio:{' '}
                          <strong>{VIDRIOS_CONFIG[p.vidrio]?.nombre || p.vidrio}</strong>
                        </div>
                      </div>
                      <div className="mono text-[13px] font-extrabold text-slate-900 shrink-0">
                        {formatMXN(p.totalLinea)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : Array.isArray(selectedInteractiveDoc?.partidas) && selectedInteractiveDoc.partidas.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {selectedInteractiveDoc.partidas.map((p, idx) => (
                    <div
                      key={p.id || idx}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-extrabold text-slate-900">
                          {idx + 1}. {p.titulo}
                        </div>
                        <div className="text-[12px] text-slate-600 mt-0.5 font-semibold">
                          Medidas: <strong className="mono text-slate-900">{p.medidas}</strong> · Cant: <strong>{p.cantidad}</strong>
                          {p.detalle ? ` · ${p.detalle}` : ''}
                        </div>
                      </div>
                      <div className="mono text-[13px] font-extrabold text-slate-900 shrink-0">
                        {formatMXN(p.totalLinea)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-[12px] text-slate-600 font-semibold">
                  Esta cotización resume {selectedDetail.piezasCount || 0} partida(s) por {formatMXN(selectedDetail.total)}.
                </div>
              )}
            </div>

            {/* Panel desplegable de Reenvío por WhatsApp (con renovación de vigencia +8 días) */}
            {resendPanelOpen && (
              <div
                id="modal-cotizacion-reenviar-panel"
                className="p-3.5 rounded-xl border border-emerald-300 bg-emerald-50 text-slate-900 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[12.5px] font-extrabold text-emerald-950">
                    📲 Reenviar presupuesto interactivo por WhatsApp
                  </strong>
                  <button
                    type="button"
                    onClick={() => setResendPanelOpen(false)}
                    className="px-2 py-0.5 rounded-lg border border-emerald-300 bg-white text-[11px] font-bold text-slate-700 cursor-pointer"
                  >
                    Ocultar
                  </button>
                </div>

                {selectedVigenciaStatus?.vencidaOMasDe8Dias && (
                  <label
                    htmlFor="chk-reenviar-renovar-vigencia"
                    id="modal-cotizacion-vigencia-banner"
                    className="flex items-start gap-2.5 p-2.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 cursor-pointer"
                  >
                    <input
                      id="chk-reenviar-renovar-vigencia"
                      type="checkbox"
                      checked={renovarVigencia8Dias}
                      onChange={(e) => setRenovarVigencia8Dias(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-amber-600 cursor-pointer shrink-0"
                    />
                    <span className="text-[11.5px] leading-snug font-semibold">
                      <strong className="block font-extrabold">
                        ⏰ Cotización con {selectedVigenciaStatus.diasTranscurridos} día(s) (vigencia {selectedVigenciaStatus.vigenciaDias} días)
                      </strong>
                      Actualizar fecha a hoy y renovar vigencia por <strong>8 días más</strong> antes de reenviar el mismo enlace <code className="mono">?cot=...</code>.
                    </span>
                  </label>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex items-center gap-1.5 flex-1">
                    <input
                      type="tel"
                      id="input-reenviar-wa-prefix"
                      aria-label="Prefijo de país"
                      value={resendPrefix}
                      onChange={(e) => setResendPrefix(e.target.value)}
                      placeholder="+52"
                      className="w-[68px] min-h-[38px] px-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-[12.5px] font-extrabold text-center mono"
                    />
                    <input
                      type="tel"
                      id="input-reenviar-wa-phone"
                      aria-label="Teléfono del cliente para WhatsApp"
                      value={resendPhone}
                      onChange={(e) => setResendPhone(e.target.value)}
                      placeholder="Teléfono (o deja vacío para elegir contacto)"
                      className="flex-1 min-w-0 min-h-[38px] px-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-[12.5px] font-bold"
                    />
                    {resendPhone.trim() && (
                      <button
                        type="button"
                        id="btn-reenviar-wa-vaciar"
                        onClick={() => setResendPhone('')}
                        className="min-h-[38px] px-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11.5px] font-bold cursor-pointer shrink-0"
                      >
                        Libre
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    id="btn-confirmar-reenviar-wa"
                    disabled={resendingWa}
                    onClick={() => void handleConfirmarReenviarWhatsapp()}
                    className="min-h-[38px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12.5px] font-extrabold cursor-pointer shadow-sm disabled:opacity-60 shrink-0"
                  >
                    {resendingWa
                      ? 'Preparando...'
                      : renovarVigencia8Dias
                        ? '🔄 Renovar +8 días y Enviar'
                        : '📲 Enviar por WhatsApp'}
                  </button>
                </div>

                <a
                  ref={resendAnchorRef}
                  href="https://wa.me/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden"
                  tabIndex={-1}
                  aria-hidden="true"
                >
                  Reenviar WhatsApp
                </a>
              </div>
            )}

            {/* Acciones directas del detalle */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                id="btn-cotizacion-registrar-pago"
                onClick={() => {
                  const target = selectedDetail;
                  setSelectedDetailId(null);
                  setTicketCotizacion(target);
                }}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-extrabold cursor-pointer shadow-md whitespace-nowrap"
              >
                Registrar Pago / Generar Ticket
              </button>
              <button
                type="button"
                id="btn-cotizacion-reenviar-wa"
                onClick={() => setResendPanelOpen((prev) => !prev)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12.5px] font-extrabold cursor-pointer shadow-md"
              >
                📲 Reenviar WhatsApp
              </button>
              {onEditarActualizarCotizacion && (
                <button
                  type="button"
                  id="btn-cotizacion-editar-actualizar"
                  onClick={() => {
                    const target = selectedDetail;
                    setSelectedDetailId(null);
                    onEditarActualizarCotizacion(target);
                  }}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[12.5px] font-extrabold cursor-pointer shadow-md"
                >
                  ✏️ Editar / Actualizar Precios
                </button>
              )}
              {onCargarEnModulacion && (
                <button
                  type="button"
                  id="btn-cotizacion-cargar-modulacion"
                  onClick={() => {
                    const target = selectedDetail;
                    setSelectedDetailId(null);
                    onCargarEnModulacion(target);
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-extrabold cursor-pointer shadow-md"
                >
                  📐 Cargar en Modulación y Corte
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedDetailId(null)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[12.5px] font-bold cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}

      <TicketPagoModal
        open={ticketCotizacion !== null}
        cotizacion={ticketCotizacion}
        availableCotizaciones={items}
        taller={taller || DEFAULT_TALLER}
        showFreeBrandingFooter={showFreeBrandingFooter}
        onClose={() => setTicketCotizacion(null)}
        onPagoSaved={() => setPagosTaller(loadPagosTaller())}
        onShowToast={onShowToast}
      />
    </section>
  );
};
