import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildKitCompletoMostrador,
  buildOrdenMostradorWhatsappText,
  buildWhatsAppDirectUrl,
  COLORES_CONFIG,
  consolidarMaterialesObra,
  formatClientPhoneInput,
  getConfiguracionHojasLabel,
  getRellenoLabel,
  LINEAS_CONFIG,
  PartidaObra,
  PerfilCatalogoId,
  PRE_CUT_WARNING_TEXT,
  round2,
} from '../utils/alumineroLogic';
import type { CostSavingAdvisorResponse } from '../utils/geminiClient';
import { PedidosProveedoresPanel } from './PedidosProveedoresPanel';
import {
  analyzeHojaProfileWasteVsInventory,
  optimizarPartidasTramos1D,
} from '../utils/modulacionLogic';
import { Tramos610AcomodadosSection } from './Tramos610AcomodadosSection';
import { CollapsibleAccordion } from './CollapsibleAccordion';
import type { CotizacionPdfBlobResult } from '../utils/pdfExport';
import {
  ClienteGuardado,
  ContratoClienteInfo,
  CotizacionGuardada,
  DEFAULT_HOJA_CONDITIONS,
  formatMXN,
  getPerfilFotoUrl,
  HojaState,
  issueNextCotizacionFolio,
  loadClientes,
  loadCotizacionesGuardadas,
  loadGlobalCatalogCache,
  loadGlobalCatalogCacheAsync,
  ObraAprobadaApartado,
  PartidaObraExtended,
  peekNextCotizacionFolio,
  PerfilFotosMap,
  recordCotizacionGuardada,
  SobranteItem,
  SobranteVidrioItem,
  TallerConfig,
  upsertCliente,
} from '../utils/storageHelpers';
import {
  resolveRealCatalogCropForProfile,
  type CloudCatalogPerfilDoc,
} from '../utils/catalogFilterHelpers';
import { fetchGlobalCatalogSnapshot } from '../utils/catalogCloudService';
import {
  computeQuoteMaterialPlan,
  type DeduccionResumen,
  type QuoteMaterialPlan,
} from '../utils/sobrantesWorkflow';
import {
  buildInteractiveQuoteShareUrl,
  buildPresupuestoInteractivoFromHoja,
  generatePresupuestoInteractivoId,
  PresupuestoInteractivoDoc,
  saveLocalPresupuestoInteractivo,
} from '../utils/presupuestoInteractivo';
import { buildAcabadosConfigFromTaller } from '../utils/presupuestoAcabadosLogic';
import {
  publishPresupuestoInteractivoCloud,
  updatePresupuestoInteractivoPermitirAcabadosCloud,
} from '../utils/cloudSync';
import { PresupuestoInteractivoView } from './PresupuestoInteractivoView';
import { enqueueOfflineCotizacion } from '../utils/offlineSyncQueue';
import {
  CotizacionReminder,
  CotizacionReminderStatus,
} from '../utils/pushReminders';
import { CotizacionRemindersPanel } from './CotizacionRemindersPanel';
import { ErrorBoundary } from './ErrorBoundary';
import { PartidaMiniSvg } from './PartidaMiniSvg';
import { PdfHeaderCustomizerModal, PdfHeaderPreview } from './PdfHeaderCustomizer';
import { PerfilSectionSvg } from './PerfilSectionSvg';
import { MarginTrafficLightCard } from './MarginTrafficLightCard';
import { estimateHojaBaseCost } from '../utils/marginTrafficLight';
import { TicketPagoModal } from './TicketPagoModal';
import {
  evaluateFreeQuoteGate,
  formatFreeQuotesIndicator,
} from '../utils/freeQuoteLimitLogic';

const LazyPdfPreviewModal = lazy(() =>
  import('./PdfPreviewModal').then((m) => ({ default: m.PdfPreviewModal }))
);
const LazyContratoModal = lazy(() =>
  import('./ContratoModal').then((m) => ({ default: m.ContratoModal }))
);

const APERTURA_PREVIEW_LABELS: Record<string, string> = {
  corrediza: 'Corrediza',
  fija: 'Fija',
  proteccion: 'Ventana de Protección',
  guillotina: 'Guillotina',
  abatible: 'Abatible (O)',
  proyeccion: 'Proyección (O)',
  banderola: 'Banderola',
  oscilobatiente: 'Oscilobatiente',
  plegable: 'Plegable',
};

interface Props {
  hoja: HojaState;
  taller: TallerConfig;
  contratoCliente: ContratoClienteInfo;
  inventario: Record<string, number>;
  inventarioHerrajes?: Record<string, number>;
  sobrantes?: SobranteItem[];
  sobrantesVidrio?: SobranteVidrioItem[];
  obrasAprobadas: ObraAprobadaApartado[];
  perfilFotos: PerfilFotosMap;
  onUpdateHoja: (patch: Partial<HojaState>) => void;
  onUpdateTaller?: (patch: Partial<TallerConfig>) => void;
  onUpdateContratoCliente: (patch: Partial<ContratoClienteInfo>) => void;
  onEditarPartida: (p: PartidaObra) => void;
  onEliminarPartida: (id: string) => void;
  onVaciarHoja: () => void;
  onAgregarPieza: () => void;
  onApartarStockObra: (rows: ReturnType<typeof consolidarMaterialesObra>) => void;
  onDescontarInventarioObra: (rows: ReturnType<typeof consolidarMaterialesObra>) => void;
  onAddSobrante?: (item: Omit<SobranteItem, 'id' | 'fecha'>) => void;
  onEmitirCotizacionConReserva?: (params: {
    folio: string;
    fecha: string;
    cliente: string;
    telefono?: string;
    direccion?: string;
    total: number;
    plan: QuoteMaterialPlan;
    materiales: Array<{
      id?: string;
      nombre: string;
      codigo?: string;
      linea?: string;
      cantidad: number;
      unidad?: string;
    }>;
    presupuestoInteractivoId?: string;
  }) => CotizacionGuardada;
  onAprobarCotizacionActual?: (cotizacion: CotizacionGuardada) => DeduccionResumen | null;
  onIrAHistorialCotizaciones?: () => void;
  onOpenGlassOptimizer?: () => void;
  onPushSubModal?: (sub: 'contrato') => void;
  onRequestBack?: () => void;
  onRegisterCloseSubModal?: (fn: (() => void) | null) => void;
  reminders?: CotizacionReminder[];
  highlightedReminderId?: string | null;
  onAddReminder?: (reminder: CotizacionReminder) => void;
  onUpdateReminderStatus?: (id: string, status: CotizacionReminderStatus) => void;
  onSnoozeReminder?: (id: string) => void;
  onDeleteReminder?: (id: string) => void;
  onNotifyReminderNow?: (reminder: CotizacionReminder) => Promise<void>;
  onTestPushNotification?: () => Promise<void>;
  onRequestPushPermission?: () => Promise<NotificationPermission | 'unsupported'>;
  onRecordFinalPdf?: (res: CotizacionPdfBlobResult) => void;
  proActive?: boolean;
  hasFullAccess?: boolean;
  isVitalicio?: boolean;
  deviceId?: string;
  onOpenProModal?: () => void;
  isAdmin?: boolean;
  onRequireRegistration?: (label: string, onAllowed: () => void) => void;
  hasUnlimitedQuotes?: boolean;
  freeQuotesUsed?: number;
  onOpenFreeQuoteLimitModal?: () => void;
  showFreeBrandingFooter?: boolean;
  canActivateWelcome3Days?: boolean;
  onActivateWelcome3Days?: () => void;
  onTrialOfferOpened?: () => void;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

export const HojaCotizacionView: React.FC<Props> = ({
  hoja,
  taller,
  contratoCliente,
  inventario,
  inventarioHerrajes = {},
  sobrantes = [],
  sobrantesVidrio = [],
  obrasAprobadas,
  perfilFotos,
  onUpdateHoja,
  onUpdateTaller,
  onUpdateContratoCliente,
  onEditarPartida,
  onEliminarPartida,
  onVaciarHoja,
  onAgregarPieza,
  onApartarStockObra,
  onDescontarInventarioObra,
  onAddSobrante,
  onEmitirCotizacionConReserva,
  onAprobarCotizacionActual,
  onIrAHistorialCotizaciones,
  onPushSubModal,
  onRequestBack,
  onRegisterCloseSubModal,
  reminders = [],
  highlightedReminderId = null,
  onAddReminder,
  onUpdateReminderStatus,
  onSnoozeReminder,
  onDeleteReminder,
  onNotifyReminderNow,
  onTestPushNotification,
  onRequestPushPermission,
  onRecordFinalPdf,
  proActive = false,
  hasFullAccess = false,
  isVitalicio = false,
  deviceId = '',
  onOpenProModal,
  isAdmin = false,
  onRequireRegistration,
  hasUnlimitedQuotes,
  freeQuotesUsed = 0,
  onOpenFreeQuoteLimitModal,
  showFreeBrandingFooter = false,
  canActivateWelcome3Days = false,
  onActivateWelcome3Days,
  onTrialOfferOpened,
  onShowToast,
}) => {
  const effectiveHasUnlimitedQuotes = hasUnlimitedQuotes ?? Boolean(proActive || hasFullAccess);
  const canCreateNewQuoteOrPrompt = () => {
    const gate = evaluateFreeQuoteGate({
      hasUnlimitedAccess: effectiveHasUnlimitedQuotes,
      usedCount: freeQuotesUsed,
    });
    if (!gate.allowed) {
      if (onOpenFreeQuoteLimitModal) {
        onOpenFreeQuoteLimitModal();
      } else {
        onOpenProModal?.();
      }
      return false;
    }
    return true;
  };
  const [costSavingLoading, setCostSavingLoading] = useState(false);
  const [costSavingError, setCostSavingError] = useState<string | null>(null);
  const [cotizacionAprobadaDirecta, setCotizacionAprobadaDirecta] = useState<{
    folio: string;
    resumen?: DeduccionResumen | null;
  } | null>(null);
  const [costSavingResult, setCostSavingResult] = useState<CostSavingAdvisorResponse | null>(null);
  const [showDespieceObra, setShowDespieceObra] = useState(false);
  const [accClienteOpen, setAccClienteOpen] = useState(false);
  const [accPartidasOpen, setAccPartidasOpen] = useState(true);
  const [accResumenOpen, setAccResumenOpen] = useState(true);
  const [accWasteOpen, setAccWasteOpen] = useState(false);
  const [accCondicionesOpen, setAccCondicionesOpen] = useState(false);
  const [contratoOpen, setContratoOpen] = useState(false);
  const [ticketPagoTarget, setTicketPagoTarget] = useState<CotizacionGuardada | null>(null);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [headerCustomizerOpen, setHeaderCustomizerOpen] = useState(false);
  const [interactiveQuoteDoc, setInteractiveQuoteDoc] = useState<PresupuestoInteractivoDoc | null>(null);
  const [interactiveShareUrl, setInteractiveShareUrl] = useState<string>('');
  const [interactivePublishedCloud, setInteractivePublishedCloud] = useState<boolean>(false);
  const [permitirClienteAcabados, setPermitirClienteAcabados] = useState<boolean>(false);
  const interactivePublishPromiseRef = useRef<Promise<boolean> | null>(null);
  const [currentFolio, setCurrentFolio] = useState<string>(() => peekNextCotizacionFolio());
  const [clientesGuardados, setClientesGuardados] = useState<ClienteGuardado[]>(() => loadClientes());
  const [showClientSuggestions, setShowClientSuggestions] = useState(false);
  const [seguimientoOpen, setSeguimientoOpen] = useState(false);
  const [customAnticipoOpen, setCustomAnticipoOpen] = useState(false);
  const pendingRemindersCount = useMemo(
    () => reminders.filter((r) => r.status === 'pendiente').length,
    [reminders]
  );

  useEffect(() => {
    if (!onRegisterCloseSubModal) return;
    onRegisterCloseSubModal(() => {
      setContratoOpen(false);
    });
    return () => onRegisterCloseSubModal(null);
  }, [onRegisterCloseSubModal]);

  useEffect(() => {
    setClientesGuardados(loadClientes());
  }, [hoja.proyecto]);

  const dNow = new Date();
  const todayLabel = `${String(dNow.getDate()).padStart(2, '0')}/${String(
    dNow.getMonth() + 1
  ).padStart(2, '0')}/${dNow.getFullYear()}`;

  const openPdfPreviewDirect = () => {
    if (hoja.partidas.length === 0) {
      onShowToast('Agrega piezas antes de ver o generar el PDF');
      return;
    }
    if ((hoja.proyecto || '').trim()) {
      const updatedClients = upsertCliente({
        nombre: hoja.proyecto,
        telefono: hoja.clienteTel || contratoCliente.telefono,
        direccion: hoja.clienteDir || contratoCliente.direccion,
      });
      setClientesGuardados(updatedClients);
    }
    setPdfPreviewOpen(true);
  };

  const handleOpenPdfPreview = () => {
    if (hoja.partidas.length === 0) {
      onShowToast('Agrega piezas antes de ver o generar el PDF');
      return;
    }
    if (!canCreateNewQuoteOrPrompt()) return;
    if (onRequireRegistration) {
      onRequireRegistration('Descargar PDF de presupuesto', openPdfPreviewDirect);
      return;
    }
    openPdfPreviewDirect();
  };

  const openInteractiveQuoteDirect = () => {
    if (hoja.partidas.length === 0) {
      onShowToast('Agrega al menos una partida para enviar la Cotización Interactiva');
      return;
    }
    if ((hoja.proyecto || '').trim()) {
      const updatedClients = upsertCliente({
        nombre: hoja.proyecto,
        telefono: hoja.clienteTel || contratoCliente.telefono,
        direccion: hoja.clienteDir || contratoCliente.direccion,
      });
      setClientesGuardados(updatedClients);
    }
    const issuedFolio = issueNextCotizacionFolio();
    setCurrentFolio(peekNextCotizacionFolio());
    const doc = buildPresupuestoInteractivoFromHoja({
      hoja,
      taller,
      contratoCliente,
      folio: issuedFolio,
      deviceId,
      permitirCambioAcabados: permitirClienteAcabados,
    });
    saveLocalPresupuestoInteractivo(doc);
    if (onEmitirCotizacionConReserva) {
      onEmitirCotizacionConReserva({
        folio: doc.folio,
        fecha: doc.fechaLabel,
        cliente: doc.clienteNombre,
        telefono: doc.clienteTel,
        direccion: doc.clienteDir,
        total: doc.total,
        plan: quoteMaterialPlan,
        materiales: consolidado.map((row) => ({
          id: `${row.perfilId}__${row.linea}`,
          nombre: row.perfilNombre,
          codigo: row.perfilId,
          linea: LINEAS_CONFIG[row.linea]?.nombre || row.linea,
          cantidad: row.tramosRequeridos || 1,
          unidad: 'tramos',
        })),
        presupuestoInteractivoId: doc.id,
      });
    } else {
      recordCotizacionGuardada({
        folio: doc.folio,
        fecha: doc.fechaLabel,
        cliente: doc.clienteNombre,
        telefono: doc.clienteTel,
        direccion: doc.clienteDir,
        total: doc.total,
        piezasCount: hoja.partidas.length,
        presupuestoInteractivoId: doc.id,
      });
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
    }
    setInteractivePublishedCloud(false);
    setInteractiveShareUrl(
      buildInteractiveQuoteShareUrl({
        doc,
        publishedInCloud: false,
      })
    );
    setInteractiveQuoteDoc(doc);
    setPdfPreviewOpen(false);
    const publishPromise = publishPresupuestoInteractivoCloud(doc);
    interactivePublishPromiseRef.current = publishPromise;
    void publishPromise.then((published) => {
      if (published) {
        setInteractivePublishedCloud(true);
        setInteractiveShareUrl(
          buildInteractiveQuoteShareUrl({
            doc,
            publishedInCloud: true,
          })
        );
      }
    });
  };

  const handleOpenInteractiveQuote = () => {
    if (hoja.partidas.length === 0) {
      onShowToast('Agrega al menos una partida para enviar la Cotización Interactiva');
      return;
    }
    if (!canCreateNewQuoteOrPrompt()) return;
    if (onRequireRegistration) {
      onRequireRegistration('Enviar Cotización Interactiva', openInteractiveQuoteDirect);
      return;
    }
    openInteractiveQuoteDirect();
  };

  const comprometidosMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const ob of obrasAprobadas) {
      map[ob.key] = (map[ob.key] || 0) + ob.tramos;
    }
    return map;
  }, [obrasAprobadas]);

  const [globalCatalogPerfiles, setGlobalCatalogPerfiles] = useState<CloudCatalogPerfilDoc[]>(
    () => loadGlobalCatalogCache()?.perfiles || []
  );

  useEffect(() => {
    let active = true;
    const hydrateFromLocalCache = async (allowCloudFallback: boolean) => {
      const cached = await loadGlobalCatalogCacheAsync();
      if (!active) return;
      const perfiles = Array.isArray(cached?.snapshot?.perfiles) ? cached.snapshot.perfiles : [];
      if (perfiles.length > 0) {
        setGlobalCatalogPerfiles(perfiles);
        return;
      }
      if (allowCloudFallback) {
        try {
          const snap = await fetchGlobalCatalogSnapshot(false);
          if (active && snap.perfiles.length > 0) {
            setGlobalCatalogPerfiles(snap.perfiles);
          }
        } catch {
          // Non-blocking fallback
        }
      }
    };
    const refreshFromCache = () => {
      void hydrateFromLocalCache(false);
    };
    window.addEventListener('aluminero:cloud-catalog-updated', refreshFromCache);
    if ((loadGlobalCatalogCache()?.perfiles || []).length === 0) {
      void hydrateFromLocalCache(true);
    }
    return () => {
      active = false;
      window.removeEventListener('aluminero:cloud-catalog-updated', refreshFromCache);
    };
  }, []);

  const consolidado = useMemo(
    () => consolidarMaterialesObra(hoja.partidas, inventario, comprometidosMap, sobrantes),
    [hoja.partidas, inventario, comprometidosMap, sobrantes]
  );

  const quoteMaterialPlan = useMemo(
    () =>
      computeQuoteMaterialPlan({
        partidas: hoja.partidas,
        inventario,
        sobrantesPerfil: sobrantes,
        sobrantesVidrio,
        obrasAprobadas,
        currentQuoteFolio: currentFolio,
      }),
    [hoja.partidas, inventario, sobrantes, sobrantesVidrio, obrasAprobadas, currentFolio]
  );

  const kitMostrador = useMemo(
    () =>
      buildKitCompletoMostrador(
        {
          proyecto: hoja.proyecto,
          cliente: hoja.proyecto,
          folio: currentFolio,
          partidas: hoja.partidas,
        },
        consolidado,
        inventarioHerrajes
      ),
    [hoja.proyecto, hoja.partidas, currentFolio, consolidado, inventarioHerrajes]
  );

  const handleCopyOrdenMostrador = async () => {
    const texto = buildOrdenMostradorWhatsappText(kitMostrador, {
      tallerNombre: taller.nombre,
      soloFaltantes: false,
    });
    try {
      await navigator.clipboard.writeText(texto);
      onShowToast('Orden completa para Mostrador / WhatsApp copiada al portapapeles', true);
    } catch {
      onShowToast('No se pudo copiar automáticamente al portapapeles.');
    }
  };

  const handleAskAiCostSavings = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const msg =
        'Sin conexión a internet: las sugerencias con IA para bajar costo requieren conexión activa.';
      setCostSavingError(msg);
      onShowToast(msg);
      return;
    }
    if (hoja.partidas.length === 0) {
      onShowToast('Agrega al menos una partida para analizar alternativas de ahorro.');
      return;
    }
    setCostSavingLoading(true);
    setCostSavingError(null);
    try {
      const partidasResumen = hoja.partidas.map(
        (p) =>
          `${p.cantidad}x ${p.etiqueta || p.area || p.apertura} (${LINEAS_CONFIG[p.linea]?.nombre ?? p.linea}, ${COLORES_CONFIG[p.color]?.nombre ?? p.color}, ${p.anchoCm}x${p.altoCm} cm, ${p.hojas} hojas) = $${Math.round(p.totalLinea)}`
      );
      const perfilesResumen = kitMostrador.perfiles.map(
        (p) => `[${p.claveOficial}] ${p.nombreTecnico} · ${p.cantidadRequerida} ${p.unidad} · ${p.colorAcabado}`
      );
      const herrajesResumen = kitMostrador.accesorios.map(
        (a) => `[${a.claveOficial}] ${a.nombreTecnico} · ${a.cantidadRequerida} ${a.unidad} · ${a.colorAcabado}`
      );
      const totalApprox = hoja.partidas.reduce((acc, p) => acc + p.totalLinea, 0);
      const { suggestCostSavingsWithGemini } = await import('../utils/geminiClient');
      const res = await suggestCostSavingsWithGemini({
        proyecto: hoja.proyecto || 'Cotización actual',
        totalMXN: totalApprox,
        partidasResumen,
        perfilesResumen,
        herrajesResumen,
      });
      setCostSavingResult(res);
      onShowToast('Sugerencias de ahorro generadas con Gemini IA', true);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : String(err || 'Error al consultar alternativas de ahorro con Gemini.');
      setCostSavingError(msg);
      onShowToast(msg);
    } finally {
      setCostSavingLoading(false);
    }
  };

  const opt1D = useMemo(
    () => optimizarPartidasTramos1D(hoja.partidas, sobrantes, taller.optimizador),
    [hoja.partidas, sobrantes, taller.optimizador]
  );

  const wasteAnalysis = useMemo(
    () =>
      analyzeHojaProfileWasteVsInventory(
        hoja.partidas,
        inventario,
        comprometidosMap,
        taller.optimizador
      ),
    [hoja.partidas, inventario, comprometidosMap, taller.optimizador]
  );

  const {
    subtotal,
    descuentoVal,
    ivaVal,
    grandTotal,
    anticipoPctVal,
    anticipoMonto,
    saldoMonto,
  } = useMemo(() => {
    const sub = hoja.partidas.reduce((acc, p) => acc + p.totalLinea, 0);
    const desc = sub * ((hoja.descuentoPct || 0) / 100);
    const base = sub - desc;
    const iva = hoja.incluirIva ? base * 0.16 : 0;
    const total = base + iva;
    const fallbackAnticipo =
      typeof taller.anticipoDefaultPct === 'number' &&
      taller.anticipoDefaultPct >= 0 &&
      taller.anticipoDefaultPct <= 100
        ? Math.round(taller.anticipoDefaultPct)
        : DEFAULT_HOJA_CONDITIONS.anticipoPct;
    const antPct =
      typeof hoja.anticipoPct === 'number' && hoja.anticipoPct >= 0 && hoja.anticipoPct <= 100
        ? Math.round(hoja.anticipoPct)
        : fallbackAnticipo;
    const antMonto = round2(total * (antPct / 100));
    const salMonto = Math.max(0, round2(total - antMonto));
    return {
      subtotal: sub,
      descuentoVal: desc,
      ivaVal: iva,
      grandTotal: total,
      anticipoPctVal: antPct,
      anticipoMonto: antMonto,
      saldoMonto: salMonto,
    };
  }, [hoja.partidas, hoja.descuentoPct, hoja.incluirIva, hoja.anticipoPct, taller.anticipoDefaultPct]);

  const groupedByArea = useMemo(
    () =>
      hoja.partidas.reduce<Record<string, PartidaObra[]>>((acc, p) => {
        const key = p.area || 'General';
        if (!acc[key]) acc[key] = [];
        acc[key].push(p);
        return acc;
      }, {}),
    [hoja.partidas]
  );
  const buildResumenWhatsAppText = (): string => {
    const vigencia =
      typeof hoja.vigenciaDias === 'number' && hoja.vigenciaDias > 0
        ? Math.round(hoja.vigenciaDias)
        : 7;
    const entrega =
      (hoja.tiempoEntrega || '').trim() || DEFAULT_HOJA_CONDITIONS.tiempoEntrega;
    const lines = [
      `*${taller.nombre || 'PRESUPUESTO DE ALUMINIO Y VIDRIO'}*`,
      `Folio: ${currentFolio} · Fecha: ${todayLabel}`,
      `Proyecto: ${hoja.proyecto || 'Cliente General'}`,
      hoja.clienteTel ? `Tel.: ${hoja.clienteTel}` : '',
      hoja.clienteDir ? `Dir.: ${hoja.clienteDir}` : '',
      '',
      ...hoja.partidas.map((p, i) => {
        const l = LINEAS_CONFIG[p.linea];
        const c = COLORES_CONFIG[p.color];
        const rel = l.esMosquitero ? 'Tela Mosquitera' : getRellenoLabel(p.relleno, p.vidrio);
        return `${i + 1}. [${p.area || 'General'}] ${p.etiqueta ? `${p.etiqueta} - ` : ''}${l.nombre} (${p.anchoCm}×${p.altoCm} cm, ${c.corto}, ${rel}) ×${p.cantidad} = ${formatMXN(p.totalLinea)}`;
      }),
      '',
      `Subtotal: ${formatMXN(subtotal)}`,
      descuentoVal > 0 ? `Descuento (${hoja.descuentoPct}%): -${formatMXN(descuentoVal)}` : '',
      ivaVal > 0 ? `IVA (16%): ${formatMXN(ivaVal)}` : '',
      `*TOTAL FINAL: ${formatMXN(grandTotal)}*`,
      `Anticipo (${anticipoPctVal}%): ${formatMXN(anticipoMonto)}`,
      `Saldo contra entrega (${100 - anticipoPctVal}%): ${formatMXN(saldoMonto)}`,
      '',
      `Cotización válida por ${vigencia} días. Se requiere ${anticipoPctVal}% de anticipo para iniciar fabricación. Entrega: ${entrega}. No incluye albañilería salvo especificación.`,
    ].filter(Boolean);
    return lines.join('\n');
  };

  const enviarResumenWhatsApp = async () => {
    if (hoja.partidas.length === 0) {
      onShowToast('Agrega al menos una pieza primero');
      return;
    }
    const text = buildResumenWhatsAppText();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignorar si portapapeles bloqueado
    }
    const waUrl = buildWhatsAppDirectUrl(hoja.clienteTel || contratoCliente.telefono || '', text);
    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    onShowToast('Resumen listo y abierto en WhatsApp', true);
  };

  const copiarFaltanteWhatsApp = async () => {
    const faltantes = consolidado.filter((r) => r.tramosFaltantes > 0);
    if (faltantes.length === 0) {
      onShowToast('Tu bodega cubre todos los perfiles de esta obra', true);
      return;
    }
    const lines = [
      `*PEDIDO DE MATERIAL — ${hoja.proyecto || 'Obra'}*`,
      ...faltantes.map(
        (r) =>
          `• ${r.tramosFaltantes} tramo(s) 6.10 m — ${r.perfilNombre} (${LINEAS_CONFIG[r.linea].nombre}, ${COLORES_CONFIG[r.color].corto})`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onShowToast('Lista de faltantes copiada para WhatsApp', true);
    } catch {
      onShowToast('Error al copiar lista');
    }
  };

  const clienteResumenCompacto = [
    hoja.proyecto?.trim() || 'Sin nombre de proyecto',
    hoja.clienteTel?.trim() ? `Tel: ${hoja.clienteTel.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section id="view-hoja" className="screen-animate pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
        <div>
          <h1 className="m-0 text-[21px] font-extrabold text-slate-900 dark:text-white">Hoja de Cotización</h1>
          <p className="m-0 text-[12.5px] text-slate-600 dark:text-slate-300">
            Partidas de la obra agrupadas por área, descuento y PDF limpio
          </p>
        </div>
        <button
          type="button"
          onClick={onAgregarPieza}
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-[12.5px] cursor-pointer"
        >
          + Agregar pieza
        </button>
      </div>

      {!effectiveHasUnlimitedQuotes && (
        <div className="mb-3 flex items-center justify-start">
          <span
            id="hoja-free-quotes-indicator"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-slate-300/80 dark:border-slate-600/80 bg-white/85 dark:bg-slate-900/75 text-slate-700 dark:text-slate-200 text-[11.5px] font-bold"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                freeQuotesUsed >= 3 ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
              aria-hidden="true"
            />
            <span>{formatFreeQuotesIndicator(freeQuotesUsed)}</span>
          </span>
        </div>
      )}

      <CollapsibleAccordion
        id="acc-hoja-cliente"
        title="👤 Datos del Cliente / Proyecto / Obra"
        summary={clienteResumenCompacto}
        headerLayout="stacked"
        open={accClienteOpen}
        onToggle={() => setAccClienteOpen((p) => !p)}
        tone="light"
        className="mb-4 shadow-xl"
        rightAction={
          <span
            id="hoja-folio-badge"
            className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 mono text-[11px] font-extrabold whitespace-nowrap"
          >
            No. {currentFolio} • {todayLabel}
          </span>
        }
      >
        <p className="m-0 text-[12px] text-slate-600 mb-3">
          Se mostrará en el encabezado de la cotización, PDF para cliente y WhatsApp
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2 relative">
            <label htmlFor="inp-hoja-proyecto" className="block text-[12px] font-bold text-slate-600 mb-1.5">
              Nombre del Cliente / Proyecto
            </label>
            <input
              id="inp-hoja-proyecto"
              type="text"
              value={hoja.proyecto}
              onFocus={() => setShowClientSuggestions(true)}
              onBlur={() => window.setTimeout(() => setShowClientSuggestions(false), 180)}
              onChange={(e) => {
                onUpdateHoja({ proyecto: e.target.value });
                setShowClientSuggestions(true);
              }}
              placeholder="Ejemplo Cliente"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-[14px] font-semibold"
            />
            {showClientSuggestions && clientesGuardados.length > 0 && (() => {
              const q = (hoja.proyecto || '').trim().toLowerCase();
              const matches = clientesGuardados
                .filter((c) => !q || c.nombre.toLowerCase().includes(q))
                .slice(0, 5);
              if (matches.length === 0) return null;
              return (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl border border-slate-300 bg-white shadow-xl overflow-hidden">
                  {matches.map((cli) => (
                    <button
                      key={cli.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onUpdateHoja({
                          proyecto: cli.nombre,
                          clienteTel: cli.telefono || hoja.clienteTel || '',
                          clienteDir: cli.direccion || hoja.clienteDir || '',
                        });
                        if (cli.telefono || cli.direccion) {
                          onUpdateContratoCliente({
                            nombre: cli.nombre,
                            telefono: cli.telefono || contratoCliente.telefono,
                            direccion: cli.direccion || contratoCliente.direccion,
                          });
                        }
                        setShowClientSuggestions(false);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-blue-50 border-b border-slate-100 last:border-b-0 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="text-[13px] font-bold text-slate-900 truncate">{cli.nombre}</span>
                      <span className="text-[11px] text-slate-500 mono shrink-0">
                        {cli.telefono || cli.direccion || 'Cliente guardado'}
                      </span>
                    </button>
                  ))}
                </div>
              );
            })()}
          </div>

          <div>
            <label htmlFor="inp-hoja-cliente-tel" className="block text-[12px] font-bold text-slate-600 mb-1.5">
              Teléfono del cliente
            </label>
            <input
              id="inp-hoja-cliente-tel"
              type="tel"
              inputMode="tel"
              maxLength={14}
              value={hoja.clienteTel ?? ''}
              onChange={(e) => {
                const formatted = formatClientPhoneInput(e.target.value, hoja.clienteTel ?? '');
                onUpdateHoja({ clienteTel: formatted });
              }}
              placeholder="333-333-4444"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 mono text-[13.5px] font-semibold"
            />
          </div>

          <div>
            <label htmlFor="inp-hoja-cliente-dir" className="block text-[12px] font-bold text-slate-600 mb-1.5">
              Dirección del cliente
            </label>
            <input
              id="inp-hoja-cliente-dir"
              type="text"
              value={hoja.clienteDir ?? ''}
              onChange={(e) => onUpdateHoja({ clienteDir: e.target.value })}
              placeholder="Calle, colonia o referencia de entrega"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-[13.5px] font-semibold"
            />
          </div>
        </div>
      </CollapsibleAccordion>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5 items-start">
        {/* Lista de partidas en acordeón */}
        <CollapsibleAccordion
          id="acc-hoja-partidas"
          title={`🪟 Partidas Agregadas (${hoja.partidas.length})`}
          summary={
            hoja.partidas.length === 0
              ? 'Sin piezas agregadas todavía'
              : `${hoja.partidas.length} partida(s) · Subtotal ${formatMXN(subtotal)}`
          }
          open={accPartidasOpen}
          onToggle={() => setAccPartidasOpen((p) => !p)}
          tone="light"
          className="shadow-xl"
          rightAction={
            hoja.partidas.length > 0 ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onVaciarHoja();
                }}
                className="min-h-[30px] px-2.5 rounded-lg border border-slate-200 bg-white text-[11.5px] font-bold text-slate-500 hover:text-red-600 cursor-pointer"
              >
                Vaciar
              </button>
            ) : undefined
          }
        >
          <p className="m-0 text-[12px] text-slate-500 mb-3">
            Edita o elimina cualquier ventana, mosquitero o puerta
          </p>

          <div className="mb-3 space-y-2">
            <PdfHeaderPreview
              taller={taller}
              proyectoNombre={hoja.proyecto}
              kind="cotizacion"
              onPreviewPdf={handleOpenPdfPreview}
            />
            {onUpdateTaller && (
              <div className="flex justify-end">
                <button
                  type="button"
                  id="btn-hoja-editar-datos-taller"
                  onClick={() => setHeaderCustomizerOpen(true)}
                  className="min-h-[34px] px-3 py-1 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-900 text-[11.5px] font-extrabold cursor-pointer transition-colors"
                >
                  ✏️ Editar nombre, logo, WhatsApp y ubicación del taller
                </button>
              </div>
            )}
          </div>

          {hoja.partidas.length === 0 ? (
            <p className="text-[12.5px] text-slate-500 p-5 text-center border border-dashed border-slate-200 rounded-xl">
              Aún no hay piezas en la Hoja de Cotización. Ve a Ventanas o Puertas y presiona{' '}
              <strong>+ Agregar a Hoja de Cotización</strong>.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {Object.entries(groupedByArea).map(([area, items]) => (
                <div key={area} className="border border-slate-300 rounded-xl p-3 bg-slate-50/70">
                  <div className="text-[12px] font-extrabold text-blue-700 mb-2 uppercase tracking-wider">
                    Área: {area}
                  </div>
                  {items.map((p) => {
                    const lineaCfg = LINEAS_CONFIG[p.linea];
                    const apLabel =
                      p.categoria === 'puertas' && !lineaCfg.esCancelBano
                        ? `Puerta ${p.sentidoPuerta === 'der' ? 'Der.' : 'Izq.'}`
                        : !lineaCfg.esMosquitero && !lineaCfg.esCancelBano
                          ? APERTURA_PREVIEW_LABELS[p.apertura] || p.apertura
                          : lineaCfg.esCancelBano
                            ? 'Corredizo'
                            : p.linea === 'mosq-fijo'
                              ? 'Fijo'
                              : 'Corredizo';
                    const config2HojasLabel = getConfiguracionHojasLabel(p);
                    return (
                      <div
                        key={p.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 py-2.5 border-b border-slate-200/70 last:border-b-0"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div data-preserve-light="true" className="shrink-0">
                            <PartidaMiniSvg partida={p} width={96} height={72} />
                          </div>
                          <div className="min-w-0">
                            <strong className="block text-[13.5px] text-slate-900 leading-snug">
                              {p.etiqueta ? `${p.etiqueta} · ` : ''}
                              {lineaCfg.nombre}
                            </strong>
                            <span className="block text-[11.5px] font-semibold text-blue-700 mt-0.5">
                              {config2HojasLabel
                                ? config2HojasLabel
                                : `${apLabel}${
                                    p.hojas > 1 && p.apertura !== 'fija' && p.categoria !== 'puertas'
                                      ? ` (${p.hojas} hojas)`
                                      : ''
                                  }`}
                            </span>
                            <span className="block text-[12px] text-slate-500 mt-0.5">
                              {p.anchoCm} × {p.altoCm} cm · {COLORES_CONFIG[p.color].corto} ·{' '}
                              {lineaCfg.esMosquitero
                                ? 'Malla'
                                : getRellenoLabel(p.relleno, p.vidrio)}{' '}
                              · ×{p.cantidad} pza(s)
                            </span>
                            {p.notas && (
                              <span className="block text-[11px] font-semibold text-slate-600 mt-0.5 leading-snug">
                                {p.notas}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2 shrink-0">
                          <span className="mono font-extrabold text-blue-600 text-[14px]">
                            {formatMXN(p.totalLinea)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onEditarPartida(p)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[12px] font-bold cursor-pointer"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => onEliminarPartida(p.id)}
                            aria-label={`Eliminar ${p.etiqueta || lineaCfg.nombre}`}
                            className="px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 text-[12px] font-bold cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </CollapsibleAccordion>

        {/* Totales y Consolidado */}
        <div className="flex flex-col gap-4">
          <CollapsibleAccordion
            id="acc-hoja-resumen"
            title="💰 Resumen Económico y Exportación"
            summary={`Total Final: ${formatMXN(grandTotal)} · Anticipo (${anticipoPctVal}%): ${formatMXN(anticipoMonto)}`}
            open={accResumenOpen}
            onToggle={() => setAccResumenOpen((p) => !p)}
            tone="light"
            className="shadow-xl"
            rightAction={
              <span className="mono text-[11px] font-extrabold text-blue-700 whitespace-nowrap">
                {currentFolio}
              </span>
            }
          >
            <p className="m-0 text-[12px] text-slate-500">Ajuste por volumen de obra e impuestos</p>

            <div className="my-3.5">
              <label htmlFor="inp-descuento-obra" className="block text-[12px] font-bold text-slate-500 mb-1.5">
                % de descuento por volumen de obra
              </label>
              <input
                id="inp-descuento-obra"
                type="number"
                min={0}
                max={80}
                step={0.5}
                value={hoja.descuentoPct}
                onChange={(e) => onUpdateHoja({ descuentoPct: Math.max(0, Math.min(80, Number(e.target.value) || 0)) })}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 mono text-[14.5px] font-semibold"
              />
              <label className="inline-flex items-center gap-1.5 cursor-pointer mt-2.5 text-[13px] font-semibold">
                <input
                  type="checkbox"
                  checked={hoja.incluirIva}
                  onChange={(e) => onUpdateHoja({ incluirIva: e.target.checked })}
                />
                Incluir IVA (16%)
              </label>
            </div>

                        <div className="border-y border-slate-100 py-2.5 my-2.5 flex flex-col gap-1.5 text-[13.5px] text-slate-600">
              <div className="flex justify-between">
                <span>Subtotal partidas</span>
                <strong className="mono text-slate-900">{formatMXN(subtotal)}</strong>
              </div>
              {descuentoVal > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Descuento ({hoja.descuentoPct}%)</span>
                  <strong className="mono">-{formatMXN(descuentoVal)}</strong>
                </div>
              )}
              {ivaVal > 0 && (
                <div className="flex justify-between">
                  <span>IVA (16%)</span>
                  <strong className="mono text-slate-900">{formatMXN(ivaVal)}</strong>
                </div>
              )}
            </div>

            <div className="flex justify-between items-baseline font-extrabold mb-2">
              <span>Gran Total Final</span>
              <span className="mono text-[25px] text-blue-600">{formatMXN(grandTotal)}</span>
            </div>
            <div
              id="hoja-anticipo-summary-card"
              className="mb-3 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[12px]"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="block text-[10.5px] font-bold text-emerald-800 uppercase">
                    Anticipo ({anticipoPctVal}%)
                  </span>
                  <strong className="mono text-[14px] text-emerald-900">{formatMXN(anticipoMonto)}</strong>
                </div>
                <div className="text-right">
                  <span className="block text-[10.5px] font-bold text-slate-600 uppercase">
                    Saldo contra entrega ({100 - anticipoPctVal}%)
                  </span>
                  <strong className="mono text-[14px] text-slate-900">{formatMXN(saldoMonto)}</strong>
                </div>
              </div>

              {/* Selector rápido de Anticipo en 1 toque */}
              {(() => {
                const ANTICIPO_PRESETS = [30, 50, 60, 100] as const;
                const isPreset = ANTICIPO_PRESETS.includes(anticipoPctVal as (typeof ANTICIPO_PRESETS)[number]);
                const showCustomInput = customAnticipoOpen || !isPreset;
                return (
                  <div
                    id="hoja-anticipo-quick-selector"
                    className="mt-2.5 pt-2.5 border-t border-emerald-200/80"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-[10.5px] font-extrabold text-emerald-900 uppercase tracking-wide">
                        Cambiar Anticipo rápido
                      </span>
                      <span className="text-[10.5px] font-semibold text-emerald-700">
                        Sincronizado con PDF
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ANTICIPO_PRESETS.map((pct) => {
                        const active = !customAnticipoOpen && anticipoPctVal === pct;
                        return (
                          <button
                            key={pct}
                            type="button"
                            id={`btn-anticipo-preset-${pct}`}
                            aria-pressed={active}
                            onClick={() => {
                              setCustomAnticipoOpen(false);
                              onUpdateHoja({ anticipoPct: pct });
                            }}
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11.5px] font-extrabold mono cursor-pointer transition-colors border ${
                              active
                                ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs'
                                : 'bg-white text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                            }`}
                          >
                            {pct}%
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        id="btn-anticipo-preset-custom"
                        aria-pressed={showCustomInput}
                        onClick={() => setCustomAnticipoOpen((prev) => !prev)}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11.5px] font-extrabold cursor-pointer transition-colors border ${
                          showCustomInput
                            ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                            : 'bg-white text-slate-700 border-emerald-300 hover:bg-emerald-100'
                        }`}
                      >
                        Personalizado
                      </button>
                    </div>
                    {showCustomInput && (
                      <div className="mt-2 flex items-center gap-2">
                        <label
                          htmlFor="inp-hoja-anticipo-quick"
                          className="text-[11px] font-bold text-emerald-900 whitespace-nowrap"
                        >
                          % personalizado:
                        </label>
                        <input
                          id="inp-hoja-anticipo-quick"
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          value={anticipoPctVal}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const nextVal =
                              raw === '' ? 0 : Math.max(0, Math.min(100, Math.round(Number(raw) || 0)));
                            onUpdateHoja({ anticipoPct: nextVal });
                          }}
                          className="w-24 min-h-[34px] rounded-lg border border-emerald-400 bg-white px-2.5 mono text-[13px] font-extrabold text-slate-900"
                        />
                        <span className="text-[11px] font-bold text-emerald-800 mono">
                          ({100 - anticipoPctVal}% saldo)
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {(String(taller.banco || '').trim() ||
              String(taller.titularCuenta || '').trim() ||
              String(taller.clabeTarjeta || '').trim()) && (
              <div
                id="hoja-datos-bancarios-card"
                className="mb-4 p-3 rounded-xl bg-blue-50 dark:bg-slate-800/90 border border-blue-200 dark:border-sky-500/40 text-[12px] text-slate-800 dark:text-slate-100 space-y-1"
              >
                <div className="text-[10.5px] font-black uppercase tracking-wide text-blue-900 dark:text-sky-300">
                  Datos para Depósito / Transferencia de Anticipo
                </div>
                {String(taller.banco || '').trim() && (
                  <div>
                    <span className="text-slate-600 dark:text-slate-400 font-semibold">Banco:</span>{' '}
                    <strong className="text-slate-900 dark:text-white">{taller.banco}</strong>
                  </div>
                )}
                {String(taller.titularCuenta || '').trim() && (
                  <div>
                    <span className="text-slate-600 dark:text-slate-400 font-semibold">Titular:</span>{' '}
                    <strong className="text-slate-900 dark:text-white">{taller.titularCuenta}</strong>
                  </div>
                )}
                {String(taller.clabeTarjeta || '').trim() && (
                  <div>
                    <span className="text-slate-600 dark:text-slate-400 font-semibold">CLABE / Tarjeta:</span>{' '}
                    <strong className="mono text-blue-900 dark:text-sky-200 tracking-wide">
                      {String(taller.clabeTarjeta).replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim()}
                    </strong>
                  </div>
                )}
              </div>
            )}

            <CollapsibleAccordion
              id="acc-hoja-condiciones"
              title="📋 Condiciones editables del PDF"
              summary={`Vigencia ${hoja.vigenciaDias ?? DEFAULT_HOJA_CONDITIONS.vigenciaDias} días · Anticipo ${anticipoPctVal}% · ${hoja.tiempoEntrega || DEFAULT_HOJA_CONDITIONS.tiempoEntrega}`}
              open={accCondicionesOpen}
              onToggle={() => setAccCondicionesOpen((p) => !p)}
              tone="light"
              className="mb-3.5"
            >
              <div className="text-[11.8px] text-slate-600 leading-relaxed flex flex-col gap-2">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="inp-hoja-vigencia" className="block text-[10.5px] font-bold text-slate-500 mb-0.5">
                      Vigencia (días)
                    </label>
                    <input
                      id="inp-hoja-vigencia"
                      type="number"
                      min={1}
                      max={90}
                      value={hoja.vigenciaDias ?? DEFAULT_HOJA_CONDITIONS.vigenciaDias}
                      onChange={(e) =>
                        onUpdateHoja({
                          vigenciaDias: Math.max(1, Math.min(90, Math.round(Number(e.target.value) || 8))),
                        })
                      }
                      className="w-full min-h-[34px] rounded-lg border border-slate-300 bg-white px-2 mono text-[12.5px] font-bold"
                    />
                  </div>
                  <div>
                    <label htmlFor="inp-hoja-anticipo" className="block text-[10.5px] font-bold text-slate-500 mb-0.5">
                      Anticipo (%)
                    </label>
                    <input
                      id="inp-hoja-anticipo"
                      type="number"
                      min={0}
                      max={100}
                      value={anticipoPctVal}
                      onChange={(e) =>
                        onUpdateHoja({
                          anticipoPct: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))),
                        })
                      }
                      className="w-full min-h-[34px] rounded-lg border border-slate-300 bg-white px-2 mono text-[12.5px] font-bold"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label htmlFor="inp-hoja-entrega" className="block text-[10.5px] font-bold text-slate-500 mb-0.5">
                      Entrega
                    </label>
                    <input
                      id="inp-hoja-entrega"
                      type="text"
                      value={hoja.tiempoEntrega ?? DEFAULT_HOJA_CONDITIONS.tiempoEntrega}
                      onChange={(e) => onUpdateHoja({ tiempoEntrega: e.target.value })}
                      placeholder="5 a 7 días hábiles"
                      className="w-full min-h-[34px] rounded-lg border border-slate-300 bg-white px-2 text-[12px] font-semibold"
                    />
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer text-[11.5px] font-bold text-slate-700 pt-1">
                  <input
                    id="chk-hoja-fotos-pdf"
                    type="checkbox"
                    checked={Boolean(hoja.incluirFotosPdf)}
                    onChange={(e) => onUpdateHoja({ incluirFotosPdf: e.target.checked })}
                  />
                  Incluir fotos de piezas en el PDF (si existen)
                </label>
                <div className="text-[11px] text-slate-500">
                  • Garantía de 30 días en mano de obra, sellado hermético y funcionamiento de herrajes
                </div>
              </div>
            </CollapsibleAccordion>

            {/* Semáforo de Margen — Exclusivo PRO / Administrador (oculto en Versión Gratuita) */}
            <MarginTrafficLightCard
              id="semaforo-margen-hoja"
              proActive={proActive}
              isAdmin={isAdmin}
              variant="full"
              initialBaseCost={estimateHojaBaseCost(hoja)}
              clientPrice={grandTotal}
            />

            {/* Alerta de materiales/sobrantes ya comprometidos en otra cotización */}
            {hoja.partidas.length > 0 && quoteMaterialPlan.conflictos.length > 0 && (
              <div
                id="hoja-conflictos-inventario-alert"
                role="alert"
                className="mb-3 p-3.5 rounded-2xl border-2 border-amber-400 bg-amber-50 text-amber-950"
              >
                <div className="text-[13px] font-extrabold">
                  ⚠️ Advertencia: hay material apartado en otra cotización en espera
                </div>
                <ul className="m-0 mt-1.5 pl-4 text-[12px] font-semibold space-y-1">
                  {quoteMaterialPlan.conflictos.map((c, i) => (
                    <li key={`${c.etiqueta}-${i}`}>
                      <strong>{c.etiqueta}</strong> ({c.descripcion}) —{' '}
                      <span className="font-extrabold text-amber-900">
                        🔒 Comprometido en Cotización #{c.folioConflictivo}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Banner inmediato cuando se aprueba la cotización -> Generar Contrato */}
            {cotizacionAprobadaDirecta && (
              <div
                id="hoja-aprobada-contrato-banner"
                role="status"
                className="mb-3 p-3.5 rounded-2xl border-2 border-emerald-500 bg-emerald-50 text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div>
                  <div className="text-[13.5px] font-extrabold text-emerald-900">
                    🟢 Cotización #{cotizacionAprobadaDirecta.folio} aprobada · Inventario descontado automáticamente
                  </div>
                  <div className="text-[12px] font-semibold text-emerald-800 mt-0.5">
                    Lista para convertir en Contrato formal y pasar a Taller.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    id="btn-hoja-banner-registrar-pago"
                    onClick={() => {
                      const found =
                        loadCotizacionesGuardadas().find(
                          (c) => c.folio === cotizacionAprobadaDirecta.folio
                        ) || null;
                      if (found) {
                        setTicketPagoTarget(found);
                      } else {
                        onShowToast('No se encontró la cotización guardada para registrar pago');
                      }
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[12.5px] cursor-pointer shadow whitespace-nowrap"
                  >
                    Registrar Pago / Generar Ticket
                  </button>
                  <button
                    type="button"
                    id="btn-hoja-banner-generar-contrato"
                    onClick={() => {
                      setContratoOpen(true);
                      onPushSubModal?.('contrato');
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[12.5px] cursor-pointer shadow whitespace-nowrap"
                  >
                    📝 Generar Contrato
                  </button>
                </div>
              </div>
            )}

            <div id="hoja-main-actions" className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                id="btn-hoja-guardar-espera"
                onClick={() => {
                  if (hoja.partidas.length === 0) {
                    onShowToast('Agrega al menos una partida para guardar la cotización');
                    return;
                  }
                  if (!canCreateNewQuoteOrPrompt()) return;
                  const runSave = () => {
                    const clienteNombre = (hoja.proyecto || contratoCliente.nombre || '').trim() || 'Cliente General';
                    if (clienteNombre !== 'Cliente General') {
                      const updatedClients = upsertCliente({
                        nombre: clienteNombre,
                        telefono: hoja.clienteTel || contratoCliente.telefono,
                        direccion: hoja.clienteDir || contratoCliente.direccion,
                      });
                      setClientesGuardados(updatedClients);
                    }
                    const issuedFolio = issueNextCotizacionFolio();
                    const materialesResumen = consolidado.map((row) => ({
                      id: `${row.perfilId}__${row.linea}`,
                      nombre: row.perfilNombre,
                      codigo: row.perfilId,
                      linea: LINEAS_CONFIG[row.linea]?.nombre || row.linea,
                      cantidad: row.tramosRequeridos || 1,
                      unidad: 'tramos',
                    }));
                    if (onEmitirCotizacionConReserva) {
                      onEmitirCotizacionConReserva({
                        folio: issuedFolio,
                        fecha: todayLabel,
                        cliente: clienteNombre,
                        telefono: hoja.clienteTel || contratoCliente.telefono,
                        direccion: hoja.clienteDir || contratoCliente.direccion,
                        total: grandTotal,
                        plan: quoteMaterialPlan,
                        materiales: materialesResumen,
                      });
                    } else {
                      recordCotizacionGuardada({
                        folio: issuedFolio,
                        fecha: todayLabel,
                        cliente: clienteNombre,
                        telefono: hoja.clienteTel || contratoCliente.telefono,
                        direccion: hoja.clienteDir || contratoCliente.direccion,
                        total: grandTotal,
                        piezasCount: hoja.partidas.length,
                        materiales: materialesResumen,
                        estado: 'enviada',
                      });
                      onShowToast(`🟡 Cotización #${issuedFolio} guardada en espera`, true);
                    }
                    window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
                    setCurrentFolio(peekNextCotizacionFolio());
                  };
                  if (onRequireRegistration) {
                    onRequireRegistration('Guardar cotización del proyecto', runSave);
                    return;
                  }
                  runSave();
                }}
                className="w-full min-h-[48px] px-4 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border-2 border-amber-400 font-extrabold text-[13px] cursor-pointer shadow-sm"
              >
                🟡 Guardar Cotización (En espera · Apartar stock)
              </button>

              <button
                type="button"
                id="btn-hoja-aprobar-cotizacion"
                onClick={() => {
                  if (hoja.partidas.length === 0) {
                    onShowToast('Agrega al menos una partida para aprobar la cotización');
                    return;
                  }
                  if (!canCreateNewQuoteOrPrompt()) return;
                  const runApprove = () => {
                    const clienteNombre = (hoja.proyecto || contratoCliente.nombre || '').trim() || 'Cliente General';
                    const issuedFolio = issueNextCotizacionFolio();
                    const materialesResumen = consolidado.map((row) => ({
                      id: `${row.perfilId}__${row.linea}`,
                      nombre: row.perfilNombre,
                      codigo: row.perfilId,
                      linea: LINEAS_CONFIG[row.linea]?.nombre || row.linea,
                      cantidad: row.tramosRequeridos || 1,
                      unidad: 'tramos',
                    }));
                    let savedEntry: CotizacionGuardada | null = null;
                    if (onEmitirCotizacionConReserva) {
                      savedEntry = onEmitirCotizacionConReserva({
                        folio: issuedFolio,
                        fecha: todayLabel,
                        cliente: clienteNombre,
                        telefono: hoja.clienteTel || contratoCliente.telefono,
                        direccion: hoja.clienteDir || contratoCliente.direccion,
                        total: grandTotal,
                        plan: quoteMaterialPlan,
                        materiales: materialesResumen,
                      });
                    } else {
                      const list = recordCotizacionGuardada({
                        folio: issuedFolio,
                        fecha: todayLabel,
                        cliente: clienteNombre,
                        total: grandTotal,
                        piezasCount: hoja.partidas.length,
                        materiales: materialesResumen,
                        estado: 'aprobada',
                      });
                      savedEntry = list.find((c) => c.folio === issuedFolio) || null;
                    }
                    let resumen: DeduccionResumen | null = null;
                    if (savedEntry && onAprobarCotizacionActual) {
                      resumen = onAprobarCotizacionActual(savedEntry);
                    }
                    window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
                    setCurrentFolio(peekNextCotizacionFolio());
                    setCotizacionAprobadaDirecta({ folio: issuedFolio, resumen });
                  };
                  if (onRequireRegistration) {
                    onRequireRegistration('Aprobar y guardar proyecto', runApprove);
                    return;
                  }
                  runApprove();
                }}
                className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-500 font-black text-[13.5px] cursor-pointer shadow-lg"
              >
                ✅ Aprobar Cotización (Descontar y Contrato)
              </button>

              <button
                type="button"
                id="btn-generar-pdf-cliente"
                onClick={handleOpenPdfPreview}
                className="w-full min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 hover:from-amber-400 hover:via-orange-400 hover:to-amber-400 text-slate-950 border border-amber-300 font-black text-[13.5px] cursor-pointer shadow-lg"
              >
                📄 Descargar PDF (Para Cliente)
              </button>
              <label
                htmlFor="switch-hoja-permitir-acabados"
                className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 flex items-center justify-between gap-2.5 cursor-pointer select-none"
              >
                <span className="text-[12px] font-bold leading-snug text-slate-800 dark:text-slate-100">
                  Permitir al cliente cambiar acabados
                  <span className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-300">
                    En el enlace interactivo (Color, Vidrio y Corrediza/Proyección)
                  </span>
                </span>
                <input
                  id="switch-hoja-permitir-acabados"
                  type="checkbox"
                  checked={permitirClienteAcabados}
                  onChange={(e) => setPermitirClienteAcabados(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
                />
              </label>
              <button
                type="button"
                id="btn-hoja-cotizacion-interactiva"
                onClick={handleOpenInteractiveQuote}
                className="w-full min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white border border-emerald-400/50 font-black text-[13px] leading-snug cursor-pointer shadow-lg"
              >
                ✅ Enviar Cotización Interactiva (Aprobar en 1 toque)
              </button>
              <button
                type="button"
                id="btn-hoja-whatsapp-resumen"
                onClick={() => void enviarResumenWhatsApp()}
                className="w-full min-h-[48px] px-4 rounded-xl bg-green-600 hover:bg-green-700 text-white font-extrabold text-[13.5px] cursor-pointer shadow-sm"
              >
                💬 Enviar Resumen por WhatsApp
              </button>
              <button
                type="button"
                id="btn-generar-contrato"
                onClick={() => {
                  if (hoja.partidas.length === 0) {
                    onShowToast('Agrega al menos una partida para convertir en Contrato');
                    return;
                  }
                  setContratoOpen(true);
                  onPushSubModal?.('contrato');
                }}
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#0B2545] hover:bg-[#133866] text-white border border-sky-400/35 font-extrabold text-[13.5px] cursor-pointer shadow-md"
              >
                📝 Generar Contrato
              </button>
            </div>
            {onIrAHistorialCotizaciones && (
              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  id="btn-hoja-ver-historial"
                  onClick={onIrAHistorialCotizaciones}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-[12px] font-extrabold cursor-pointer"
                >
                  📋 Ver Historial de Cotizaciones por Estatus →
                </button>
              </div>
            )}
          </CollapsibleAccordion>

                    {hoja.partidas.length > 0 && wasteAnalysis.grupos.length > 0 && (
            <CollapsibleAccordion
              id="hoja-waste-analysis-card"
              title="📊 Análisis de Perfiles y Desperdicio vs Inventario"
              summary={`${wasteAnalysis.aprovechamientoGlobalPct}% uso · Merma ${wasteAnalysis.desperdicioTotalM.toFixed(2)} m · Por comprar: ${wasteAnalysis.tramosPorComprar} tr.`}
              open={accWasteOpen}
              onToggle={() => setAccWasteOpen((p) => !p)}
              tone="light"
              className="shadow-xl"
              rightAction={
                <span
                  className={`px-2 py-0.5 rounded-lg border text-[10.5px] font-extrabold whitespace-nowrap ${
                    wasteAnalysis.puedeOptimizarse
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  }`}
                >
                  {wasteAnalysis.puedeOptimizarse ? 'Optimizable' : 'Buen uso'}
                </span>
              }
            >
              <p className="m-0 text-[12px] text-slate-500 mb-3">
                Cruce real 1D por línea, perfil y acabado contra tus existencias en bodega (tramos 6.10 m)
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-tight">
                    Uso real
                  </span>
                  <strong
                    className={`mono text-[16px] font-extrabold ${
                      wasteAnalysis.aprovechamientoGlobalPct >= 75
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {wasteAnalysis.aprovechamientoGlobalPct}%
                  </strong>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-tight">
                    Merma total
                  </span>
                  <strong className="mono text-[16px] font-extrabold text-rose-700">
                    {wasteAnalysis.desperdicioTotalM.toFixed(2)} m
                  </strong>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="block text-[10px] font-bold text-emerald-800 uppercase tracking-tight">
                    Cubre bodega
                  </span>
                  <strong className="mono text-[16px] font-extrabold text-emerald-900">
                    {wasteAnalysis.tramosCubiertosInventario}/{wasteAnalysis.totalTramosOpt1D} tr.
                  </strong>
                </div>
                <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
                  <span className="block text-[10px] font-bold text-blue-800 uppercase tracking-tight">
                    Por comprar
                  </span>
                  <strong className="mono text-[16px] font-extrabold text-blue-900">
                    {wasteAnalysis.tramosPorComprar} tr.
                  </strong>
                </div>
              </div>

              {wasteAnalysis.sugerencias.length > 0 && (
                <div className="flex flex-col gap-2 mb-3">
                  {wasteAnalysis.sugerencias.map((sug) => (
                    <div
                      key={sug.id}
                      className={`p-2.5 rounded-xl border text-[12px] leading-snug ${
                        sug.tipo === 'ahorro'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                          : sug.tipo === 'alerta'
                            ? 'bg-amber-50 border-amber-300 text-amber-950'
                            : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}
                    >
                      <strong className="block text-[12.5px] font-extrabold mb-0.5">
                        {sug.titulo}
                      </strong>
                      <span>{sug.detalle}</span>
                    </div>
                  ))}
                </div>
              )}

              {wasteAnalysis.perfilesAltoDesperdicio.length > 0 && (
                <div className="mb-3">
                  <div className="text-[11.5px] font-extrabold text-slate-700 mb-1.5">
                    Perfiles con mayor oportunidad de ahorro ({wasteAnalysis.perfilesAltoDesperdicio.length}):
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {wasteAnalysis.perfilesAltoDesperdicio.slice(0, 4).map((g) => (
                      <div
                        key={g.key}
                        className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11.5px]"
                      >
                        <div className="min-w-0">
                          <strong className="text-slate-900">{g.perfilNombre}</strong>{' '}
                          <span className="text-slate-500">
                            ({g.lineaNombre} · {g.colorLabel})
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mono font-bold shrink-0">
                          <span className="text-amber-700">{g.aprovechamientoPct}% uso</span>
                          <span className="text-slate-600">
                            Bodega: {g.tramosEnInventario} tr.
                          </span>
                          <span className="text-rose-700">
                            -{(g.desperdicioTotalCm / 100).toFixed(2)} m
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!showDespieceObra && (
                <button
                  type="button"
                  onClick={() => setShowDespieceObra(true)}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold text-[12px] cursor-pointer"
                >
                  Ver diagrama barra por barra y tabla de inventario
                </button>
              )}
            </CollapsibleAccordion>
          )}

                    <CollapsibleAccordion
            id="hoja-despiece-total-card"
            title={`✂️ Despiece Total de Material y Tramos 6.10 m (${opt1D.tramos610Totales} barras · ${Math.round(opt1D.aprovechamientoGlobalPct)}% uso)`}
            summary="Cruce en tiempo real contra tus existencias en Mi Inventario (tramos de 6.10 m)"
            open={showDespieceObra}
            onToggle={() => setShowDespieceObra((p) => !p)}
            tone="light"
            className="shadow-xl"
          >
            <div>
              {consolidado.length > 0 && (
                <div className="flex flex-wrap gap-1.5 text-[11px] font-extrabold mono mb-3">
                  <span className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800">
                    En existencia: {consolidado.reduce((a, r) => a + r.tramosDisponibles, 0)} tr.
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-orange-50 border border-orange-300 text-orange-800">
                    Falta surtir: {consolidado.reduce((a, r) => a + r.tramosFaltantes, 0)} tr.
                  </span>
                </div>
              )}

              {consolidado.length === 0 ? (
                <p className="text-[12.5px] text-slate-500">Sin partidas en la hoja.</p>
              ) : (
                <>
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full border-collapse text-[12px] min-w-[500px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="p-2 text-left">Perfil / Acabado</th>
                          <th className="p-2 text-center">Requerido</th>
                          <th className="p-2 text-center">En Inventario</th>
                          <th className="p-2 text-right">Falta surtir</th>
                          <th className="p-2 text-right">Acción</th>
                        </tr>
                      </thead>
                      <tbody>
                        {consolidado.map((row) => (
                          <tr key={row.key} className="border-b border-slate-100 last:border-b-0">
                            <td className="p-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <div
                                  data-preserve-light="true"
                                  className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 p-0.5"
                                >
                                  <PerfilSectionSvg
                                    perfilId={row.perfilId}
                                    fotoRealUrl={resolveRealCatalogCropForProfile({
                                      perfilId: row.perfilId,
                                      codigo: row.perfilNombre,
                                      perfilNombre: row.perfilNombre,
                                      linea: row.linea,
                                      cloudPerfiles: globalCatalogPerfiles,
                                      fallbackWorkshopFotoUrl: getPerfilFotoUrl(
                                        perfilFotos,
                                        row.perfilId,
                                        row.linea
                                      ),
                                    })}
                                    size={26}
                                  />
                                </div>
                                <div className="min-w-0">
                                  <strong className="block text-slate-900 break-words">{row.perfilNombre}</strong>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                    <span className="text-[11px] text-slate-600 font-semibold break-words">
                                      {(LINEAS_CONFIG[row.linea] || LINEAS_CONFIG['3']).nombre}
                                    </span>
                                    {(() => {
                                      const cCfg = COLORES_CONFIG[row.color] || COLORES_CONFIG.natural;
                                      return (
                                        <span
                                          data-despiece-color={row.color}
                                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-slate-300 bg-slate-50 text-slate-800 text-[10.5px] font-extrabold"
                                        >
                                          <span
                                            className="w-2.5 h-2.5 rounded-full border border-slate-400 shrink-0"
                                            style={{ background: cCfg.swatch }}
                                            aria-hidden="true"
                                          />
                                          {cCfg.corto}
                                        </span>
                                      );
                                    })()}
                                  </div>
                                  {row.marcasEnBodega && row.marcasEnBodega.length > 0 && (
                                    <div className="flex flex-wrap gap-1 mt-0.5">
                                      {row.marcasEnBodega.map((m) => (
                                        <span
                                          key={m}
                                          className="px-1.5 py-0.2 rounded bg-blue-50 border border-blue-200 text-blue-800 text-[9.5px] font-extrabold"
                                        >
                                          {m}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="p-2 text-center mono font-bold">
                              {row.tramosRequeridos} tr. ({row.metrosRequeridos.toFixed(1)} m)
                            </td>
                            <td className="p-2 text-center mono">
                              <div className={row.tramosDisponibles > 0 ? 'font-extrabold text-emerald-700' : 'text-slate-500'}>
                                {row.tramosDisponibles} tr.
                              </div>
                            </td>
                            <td className="p-2 text-right whitespace-nowrap">
                              {row.tramosFaltantes > 0 ? (
                                <span className="inline-block whitespace-nowrap px-2 py-0.5 rounded-full bg-red-50 text-orange-700 border border-orange-300 font-extrabold text-[11px] mono">
                                  Pedir {row.tramosFaltantes} tr.
                                </span>
                              ) : (
                                <span className="inline-block whitespace-nowrap px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-300 font-extrabold text-[11px]">
                                  OK Inventario
                                </span>
                              )}
                            </td>
                            <td className="p-2 text-right">
                              <button
                                type="button"
                                disabled={row.tramosDisponibles <= 0}
                                onClick={() => onDescontarInventarioObra([row])}
                                className="px-2 py-1 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 disabled:opacity-40 disabled:cursor-not-allowed text-blue-800 text-[11px] font-extrabold cursor-pointer"
                              >
                                Descontar
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                                    {/* Diagrama visual de optimización 6.10 m barra por barra */}
                  {opt1D.grupos.length > 0 && (() => {
                    const acabadoByPerfil: Partial<Record<PerfilCatalogoId, string>> = {};
                    for (const p of hoja.partidas || []) {
                      const finish = COLORES_CONFIG[p.color]?.corto || 'Natural';
                      for (const perf of p.despiece?.perfiles || []) {
                        if (!acabadoByPerfil[perf.perfilId]) {
                          acabadoByPerfil[perf.perfilId] = finish;
                        }
                      }
                    }
                    const defaultAcabado = hoja.partidas[0]?.color
                      ? COLORES_CONFIG[hoja.partidas[0].color]?.corto || 'Natural'
                      : 'Natural';
                    return (
                      <div id="hoja-optimizador-610" className="mt-4 pt-4 border-t border-slate-200 flex flex-col gap-3">
                        <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-semibold">
                          {PRE_CUT_WARNING_TEXT}
                        </div>

                        <Tramos610AcomodadosSection
                          id="hoja-tramos-610-acomodados"
                          optimizacion={opt1D}
                          acabadoByPerfil={acabadoByPerfil}
                          defaultAcabado={defaultAcabado}
                          compact
                        />
                      </div>
                    );
                  })()}

                  {/* Lista Inteligente de Mostrador: Kit Completo (Herrajes, Escuadras, Felpas y Viniles) */}
                  <div
                    id="hoja-kit-completo-mostrador"
                    className="mt-4 pt-4 border-t border-slate-200 flex flex-col gap-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="m-0 text-[14px] font-black text-slate-900">
                          🛠️ Lista Inteligente de Mostrador — Kit Completo (Herrajes, Escuadras, Felpas y Viniles)
                        </h4>
                        <p className="m-0 mt-0.5 text-[11.5px] text-slate-600">
                          Incluye claves oficiales, nombre técnico, cantidad, color/acabado y cruce directo contra Mi Inventario sin depender del vendedor.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-700">
                          ✓ {kitMostrador.totalEnInventario} en inventario
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-orange-50 border border-orange-300 text-orange-700">
                          🛒 {kitMostrador.totalFaltantesTipos} faltante(s) por pedir
                        </span>
                      </div>
                    </div>

                    {kitMostrador.accesorios.length > 0 && (
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full border-collapse text-[11px] table-auto">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                              <th className="px-2 py-1.5 text-left whitespace-nowrap">Clave</th>
                              <th className="px-2 py-1.5 text-left">Pieza y Acabado</th>
                              <th className="px-1.5 py-1.5 text-center whitespace-nowrap">Cant.</th>
                              <th className="px-2 py-1.5 text-right whitespace-nowrap">Stock / Pedido</th>
                            </tr>
                          </thead>
                          <tbody>
                            {kitMostrador.accesorios.map((item) => (
                              <tr
                                key={item.id}
                                data-kit-categoria={item.categoria}
                                className="border-b border-slate-100 last:border-b-0 align-middle"
                              >
                                <td className="px-2 py-1.5 whitespace-nowrap">
                                  <span className="mono px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 font-black text-[10px]">
                                    {item.claveOficial}
                                  </span>
                                  <span className="block text-[9px] text-slate-500 font-bold mt-0.5">
                                    {item.categoria}
                                  </span>
                                </td>
                                <td className="px-2 py-1.5">
                                  <strong className="text-slate-900 block leading-tight text-[11px]">
                                    {item.nombreTecnico}
                                  </strong>
                                  <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                    <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-bold text-[9.5px] leading-none">
                                      {item.colorAcabado}
                                    </span>
                                    {item.marcaRef && (
                                      <span className="text-[9.5px] text-slate-500 leading-tight">
                                        · {item.marcaRef}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-1.5 py-1.5 text-center mono font-extrabold text-slate-900 whitespace-nowrap text-[11px]">
                                  {item.cantidadRequerida} {item.unidad}
                                </td>
                                <td className="px-2 py-1.5 text-right whitespace-nowrap">
                                  {item.estatusStock === 'en_inventario' ? (
                                    <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-300 font-extrabold text-[10px]">
                                      ✓ Stock ({item.enInventario})
                                    </span>
                                  ) : item.estatusStock === 'parcial' ? (
                                    <span className="inline-block px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300 font-extrabold text-[10px] mono">
                                      Hay {item.enInventario} · Pedir {item.faltante}
                                    </span>
                                  ) : (
                                    <span className="inline-block px-2 py-0.5 rounded-full bg-red-50 text-orange-700 border border-orange-300 font-extrabold text-[10px] mono">
                                      Pedir {item.faltante} {item.unidad}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Botones principales de Mostrador + Asesor IA para bajar costo */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        id="btn-copiar-orden-mostrador"
                        onClick={() => void handleCopyOrdenMostrador()}
                        className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[12.5px] cursor-pointer transition-colors"
                      >
                        📋 Copiar Orden Completa para Mostrador / WhatsApp
                      </button>
                      <button
                        type="button"
                        id="btn-ia-bajar-costo"
                        disabled={costSavingLoading}
                        onClick={() => void handleAskAiCostSavings()}
                        className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-extrabold text-[12.5px] cursor-pointer disabled:opacity-60 transition-all"
                      >
                        {costSavingLoading
                          ? '✨ Analizando alternativas con Gemini IA...'
                          : '💡 ¿Cómo bajar el costo de este armado?'}
                      </button>
                    </div>

                    {costSavingError && (
                      <div
                        id="ia-cost-savings-error"
                        role="alert"
                        className="p-3 rounded-xl border border-rose-300 bg-rose-50 text-rose-900 text-[12px] font-bold"
                      >
                        {costSavingError}
                      </div>
                    )}

                    {costSavingResult && (
                      <div
                        id="ia-cost-savings-card"
                        className="p-3.5 rounded-xl border-2 border-indigo-300 bg-indigo-50/75 text-slate-900 flex flex-col gap-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-[13.5px] font-black text-indigo-950">
                            💡 Alternativas IA para bajar el costo del armado
                          </strong>
                          <span className="px-2.5 py-0.5 rounded-full bg-indigo-600 text-white text-[11px] font-black">
                            Ahorro est.: {costSavingResult.ahorroEstimadoGlobal}
                          </span>
                        </div>
                        <p className="m-0 text-[12px] text-slate-700 leading-relaxed">
                          {costSavingResult.resumen}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {costSavingResult.sugerencias.map((sug, idx) => (
                            <div
                              key={`${sug.titulo}-${idx}`}
                              className="p-2.5 rounded-lg bg-white border border-indigo-200 flex flex-col gap-1"
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <strong className="text-[12px] text-slate-900 leading-tight">
                                  {sug.titulo}
                                </strong>
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-black whitespace-nowrap">
                                  -{sug.ahorroEstimadoPct}
                                </span>
                              </div>
                              <div className="text-[11px] text-indigo-800 font-bold">
                                Línea: {sug.lineaAlternativa} · Herraje: {sug.herrajeAlternativo}
                              </div>
                              <p className="m-0 text-[11px] text-slate-600 leading-snug">
                                {sug.detalle}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Envío y seguimiento visual de pedidos a proveedores (Exclusivo Versión Vitalicia) */}
                  <PedidosProveedoresPanel
                    isVitalicio={isVitalicio}
                    hasFullAccess={hasFullAccess}
                    deviceId={deviceId}
                    tallerNombre={taller.nombre}
                    tallerTelefono={taller.tel}
                    kit={kitMostrador}
                    onOpenProModal={onOpenProModal}
                    onShowToast={onShowToast}
                  />

                  <div className="flex flex-col gap-2 mt-3">
                    <button
                      type="button"
                      onClick={copiarFaltanteWhatsApp}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-[13px] cursor-pointer"
                    >
                      Copiar Lista de Compra Faltante para WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => onApartarStockObra(consolidado)}
                      className="w-full min-h-[44px] px-4 rounded-xl border border-amber-400 bg-amber-50 text-amber-900 font-bold text-[13px] cursor-pointer"
                    >
                      📌 Aprobar Obra y Apartar Stock en Bodega
                    </button>
                    <button
                      type="button"
                      onClick={() => onDescontarInventarioObra(consolidado)}
                      className="w-full min-h-[44px] px-4 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 font-bold text-[13px] cursor-pointer"
                    >
                      Descontar todo el material usado de Mi Inventario
                    </button>
                  </div>
                </>
              )}
            </div>
          </CollapsibleAccordion>
        </div>
      </div>

      {onAddReminder &&
        onUpdateReminderStatus &&
        onSnoozeReminder &&
        onDeleteReminder &&
        onNotifyReminderNow &&
        onTestPushNotification &&
        onRequestPushPermission && (
          <div className="mt-4">
            <CollapsibleAccordion
              id="acc-hoja-seguimiento-recordatorios"
              title="🔔 Seguimiento de Cotización"
              summary={
                pendingRemindersCount > 0
                  ? `${pendingRemindersCount} recordatorio${pendingRemindersCount === 1 ? '' : 's'} pendiente${pendingRemindersCount === 1 ? '' : 's'} de seguimiento`
                  : 'Sin recordatorios pendientes · Programa avisos para cerrar tu venta'
              }
              open={seguimientoOpen}
              onToggle={() => setSeguimientoOpen((v) => !v)}
              tone="dark"
              className="shadow-xl"
            >
              <CotizacionRemindersPanel
                reminders={reminders}
                defaultProyecto={hoja.proyecto || ''}
                defaultTotal={grandTotal}
                defaultPartidasCount={hoja.partidas.length}
                defaultTelefono={hoja.clienteTel || contratoCliente.telefono || ''}
                tallerNombre={taller.nombre}
                highlightedReminderId={highlightedReminderId}
                onAddReminder={onAddReminder}
                onUpdateStatus={onUpdateReminderStatus}
                onSnoozeReminder={onSnoozeReminder}
                onDeleteReminder={onDeleteReminder}
                onNotifyNow={onNotifyReminderNow}
                onTestPushNotification={onTestPushNotification}
                onRequestPermission={onRequestPushPermission}
                onShowToast={onShowToast}
              />
            </CollapsibleAccordion>
          </div>
        )}

      {contratoOpen && (
        <ErrorBoundary
          resetKey={contratoOpen}
          title="No se pudo abrir la pantalla de Contrato"
          onGoHome={() => setContratoOpen(false)}
        >
          <Suspense
            fallback={
              <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4">
                <div className="rounded-2xl bg-white text-slate-900 px-5 py-4 text-[13px] font-extrabold shadow-xl">
                  Cargando editor de contrato y PDF...
                </div>
              </div>
            }
          >
            <LazyContratoModal
              open={contratoOpen}
              hoja={hoja}
              taller={taller}
              cliente={contratoCliente}
              onUpdateCliente={onUpdateContratoCliente}
              onUpdateProyecto={(proyecto) => onUpdateHoja({ proyecto })}
              onToggleIva={(incluirIva) => onUpdateHoja({ incluirIva })}
              onUpdateTaller={onUpdateTaller}
              onClose={() => {
                setContratoOpen(false);
                onRequestBack?.();
              }}
              onShowToast={onShowToast}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {pdfPreviewOpen && (
        <Suspense fallback={null}>
          <LazyPdfPreviewModal
            open={pdfPreviewOpen}
            hoja={hoja}
            taller={taller}
            contratoCliente={contratoCliente}
            showFreeBrandingFooter={showFreeBrandingFooter}
            canActivateWelcome3Days={canActivateWelcome3Days}
            onActivateWelcome3Days={onActivateWelcome3Days}
            onTrialOfferOpened={onTrialOfferOpened}
            onClose={() => setPdfPreviewOpen(false)}
            onOpenInteractiveQuote={handleOpenInteractiveQuote}
            onFinalPdfDownloaded={(res) => {
              const materialesResumen = consolidado.map((row) => ({
                id: `${row.perfilId}__${row.linea}`,
                nombre: row.perfilNombre,
                codigo: row.perfilId,
                linea: LINEAS_CONFIG[row.linea]?.nombre || row.linea,
                cantidad: row.tramosRequeridos || 1,
                unidad: 'tramos',
              }));
              const createdEntry = onEmitirCotizacionConReserva
                ? onEmitirCotizacionConReserva({
                    folio: res.folio,
                    fecha: res.dateLabel,
                    cliente: res.clienteNombre,
                    telefono: hoja.clienteTel || contratoCliente.telefono,
                    direccion: hoja.clienteDir || contratoCliente.direccion,
                    total: res.total,
                    plan: quoteMaterialPlan,
                    materiales: materialesResumen,
                  })
                : recordCotizacionGuardada({
                    folio: res.folio,
                    fecha: res.dateLabel,
                    cliente: res.clienteNombre,
                    telefono: hoja.clienteTel || contratoCliente.telefono,
                    direccion: hoja.clienteDir || contratoCliente.direccion,
                    total: res.total,
                    piezasCount: hoja.partidas.length,
                    materiales: materialesResumen,
                  }).find((item) => item.folio === res.folio);
              if (typeof navigator !== 'undefined' && !navigator.onLine) {
                enqueueOfflineCotizacion({
                  key: `cotizacion:${res.folio}`,
                  action: 'save_cotizacion',
                  cotizacionId: createdEntry?.id,
                  folio: res.folio,
                  cliente: res.clienteNombre,
                  total: res.total,
                  estado: createdEntry?.estado || 'enviada',
                });
                onShowToast(
                  `Cotización ${res.folio} guardada localmente (en cola para sincronizar al volver la conexión)`,
                  true
                );
              }
              window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
              setCurrentFolio(peekNextCotizacionFolio());
              onRecordFinalPdf?.(res);
            }}
            onShowToast={onShowToast}
          />
        </Suspense>
      )}

      {interactiveQuoteDoc && (
        <PresupuestoInteractivoView
          doc={interactiveQuoteDoc}
          mode="modal"
          shareUrl={interactiveShareUrl}
          publishedInCloud={interactivePublishedCloud}
          onClose={() => setInteractiveQuoteDoc(null)}
          onApproved={(updated) => {
            setInteractiveQuoteDoc(updated);
          }}
          onTogglePermitirAcabados={(enabled) => {
            setPermitirClienteAcabados(enabled);
            setInteractiveQuoteDoc((prev) => {
              if (!prev) return prev;
              const firstPartida = prev.partidas?.[0];
              const firstSwitchable =
                prev.partidas?.find((p) => p.admiteCambioApertura !== false) || firstPartida;
              const freshAcabadosConfig = buildAcabadosConfigFromTaller({
                taller,
                colorBase: firstPartida?.colorInicial ?? prev.acabadosConfig?.colorBase ?? 'natural',
                vidrioBase: firstPartida?.vidrioInicial ?? prev.acabadosConfig?.vidrioBase ?? 'claro6',
                aperturaBase:
                  firstSwitchable?.aperturaInicial ??
                  prev.acabadosConfig?.aperturaBase ??
                  'corrediza',
              });
              const next: PresupuestoInteractivoDoc = {
                ...prev,
                permitirCambioAcabados: enabled,
                acabadosConfig: freshAcabadosConfig,
                updatedAt: Date.now(),
              };
              saveLocalPresupuestoInteractivo(next);
              const pendingPublish = interactivePublishPromiseRef.current;
              void Promise.resolve(pendingPublish)
                .catch(() => false)
                .then(async () => {
                  const updated = await updatePresupuestoInteractivoPermitirAcabadosCloud(
                    next.id,
                    enabled,
                    next.acabadosConfig
                  );
                  if (updated) return;
                  // En modo sin sesión Google, Firestore permite create (no update del dueño):
                  // republicamos con un nuevo ID limpio para que ?cot=... refleje el permiso real.
                  const freshNow = Math.round(Date.now());
                  const republished: PresupuestoInteractivoDoc = {
                    ...next,
                    id: generatePresupuestoInteractivoId(next.folio),
                    createdAt: freshNow,
                    updatedAt: freshNow,
                  };
                  saveLocalPresupuestoInteractivo(republished);
                  const repubPromise = publishPresupuestoInteractivoCloud(republished);
                  interactivePublishPromiseRef.current = repubPromise;
                  const ok = await repubPromise;
                  setInteractiveQuoteDoc((curr) =>
                    curr && curr.folio === republished.folio ? republished : curr
                  );
                  setInteractivePublishedCloud(ok);
                  setInteractiveShareUrl(
                    buildInteractiveQuoteShareUrl({
                      doc: republished,
                      publishedInCloud: ok,
                    })
                  );
                  recordCotizacionGuardada({
                    folio: republished.folio,
                    fecha: republished.fechaLabel,
                    cliente: republished.clienteNombre,
                    telefono: republished.clienteTel,
                    direccion: republished.clienteDir,
                    total: republished.total,
                    piezasCount: republished.partidas.length,
                    presupuestoInteractivoId: republished.id,
                  });
                  if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
                  }
                });
              return next;
            });
          }}
          onShowToast={onShowToast}
        />
      )}

      <TicketPagoModal
        open={ticketPagoTarget !== null}
        cotizacion={ticketPagoTarget}
        taller={taller}
        showFreeBrandingFooter={showFreeBrandingFooter}
        onClose={() => setTicketPagoTarget(null)}
        onShowToast={onShowToast}
      />

      {onUpdateTaller && (
        <PdfHeaderCustomizerModal
          open={headerCustomizerOpen}
          taller={taller}
          proyectoNombre={hoja.proyecto}
          defaultPreviewKind="cotizacion"
          onUpdateTaller={onUpdateTaller}
          onClose={() => setHeaderCustomizerOpen(false)}
          onShowToast={onShowToast}
        />
      )}
    </section>
  );
};
