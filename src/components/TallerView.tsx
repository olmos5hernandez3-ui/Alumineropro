import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Cloud,
  CloudDownload,
  Download,
  FileDown,
  Pencil,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Undo2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  AjusteDescuentosConfig,
  COLORES_CONFIG,
  ColorPerfilAjusteId,
  computeSalesAnalytics,
  DEFAULT_AJUSTE_DESCUENTOS,
  DEFAULT_INVENTARIO_MIN_THRESHOLD,
  DEFAULT_OPTIMIZADOR_CONFIG,
  DEFAULT_REFERENCE_PRICES,
  getAjusteColorPerfilPct,
  getAlertasStockBajoTaller,
  getHerrajeCatalogPrice,
  getTallerVidrioTarifaM2,
  getToleranciasDefaultParaLinea,
  HERRAJES_INVENTARIO_CATALOGO,
  LINEAS_CONFIG,
  LineaId,
  OptimizadorConfig,
  PANEL_RELLENO_CATALOGO,
  ReferencePriceItem,
  ReferencePricesDoc,
  resolveAjusteDescuentos,
  resolveOptimizadorConfig,
  round1,
  sanitizeInventoryMinThreshold,
  TALLER_COLOR_PERFIL_AJUSTE_ITEMS,
  TALLER_VIDRIO_TARIFAS_ITEMS,
  ToleranciasCorte,
} from '../utils/alumineroLogic';
import {
  AlumineroBackupPayload,
  AppSkin,
  AppSkinVariant,
  CotizacionGuardada,
  formatMXN,
  FormulaPersonalizada,
  HistorialItem,
  loadCotizacionesGuardadas,
  parseBackupPayload,
  ResolvedAppTheme,
  TallerConfig,
} from '../utils/storageHelpers';
import {
  ACABADOS_AJUSTE_OPTIONS,
  AcabadoFiltroId,
  applyOneShotPriceAdjustment,
  buildBulkAdjustmentConfirmMessage,
  BulkAdjustmentUndoSnapshot,
  BulkCategoryId,
  formatSignedPct,
  getAcabadoCurrentPrice,
  restoreUndoSnapshot,
  SPECIFIC_ACABADO_IDS,
} from '../utils/tallerTools';
import { CollapsibleAccordion } from './CollapsibleAccordion';
import { MisLineasChecklist } from './MisLineasSelector';
import { PdfHeaderCustomizer } from './PdfHeaderCustomizer';
import { PublicidadTallerCard } from './PublicidadTallerCard';
import { FinanzasTallerPanel } from './FinanzasTallerPanel';
import { getWorkLineShortLabels, WorkLineId } from '../utils/misLineasLogic';
import {
  exportWorkshopBackupJsonFile,
  loadWorkshopSyncMeta,
  restoreWorkshopBackupFromCloud,
  restoreWorkshopBackupFromJsonText,
  syncWorkshopBackupToCloud,
  type WorkshopSyncLocalState,
  type WorkshopSyncMeta,
} from '../utils/workshopSync';

interface Props {
  taller: TallerConfig;
  inventario?: Record<string, number>;
  proActive: boolean;
  formulas: FormulaPersonalizada[];
  historial: HistorialItem[];
  backupData?: AlumineroBackupPayload;
  onImportBackup?: (payload: AlumineroBackupPayload) => void;
  onUpdateTaller: (patch: Partial<TallerConfig>) => void;
  onRestablecerTarifas: () => void;
  onOpenPro: () => void;
  onEntrarInventario: () => void;
  onEntrarBolsa?: () => void;
  onOpenFormulaModal: () => void;
  onEditarFormula?: (formula: FormulaPersonalizada) => void;
  onEliminarFormula: (id: string) => void;
  onEliminarHistorial: (id: string) => void;
  onLimpiarHistorial: () => void;
  onScheduleHistorialReminder?: (item: HistorialItem) => void;
  onOpenReminders?: () => void;
  pendingRemindersCount?: number;
  skin?: AppSkin;
  skinVariant?: AppSkinVariant;
  unlockedSkins?: AppSkin[];
  onSelectSkin?: (skin: AppSkin) => void;
  onSelectSkinVariant?: (variant: AppSkinVariant) => void;
  colorMode?: ResolvedAppTheme;
  onToggleColorMode?: () => void;
  referencePrices?: ReferencePricesDoc | null;
  misLineas?: WorkLineId[];
  onUpdateMisLineas?: (next: WorkLineId[]) => void;
  showFreeBrandingFooter?: boolean;
  isCloudSignedIn?: boolean;
  onWorkshopStateRestored?: (state: WorkshopSyncLocalState) => void;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

const AJUSTE_FIELDS: Array<{
  group: string;
  key: keyof AjusteDescuentosConfig;
  label: string;
  hint: string;
}> = [
  { group: 'Línea 2" Tradicional', key: 'l2JambaAlto', label: 'Jambas / Alto', hint: 'Alto - X (1.6)' },
  { group: 'Línea 2" Tradicional', key: 'l2HojaFijaAlto', label: 'Hoja Fija / Alto', hint: 'Alto - X (2.8)' },
  { group: 'Línea 2" Tradicional', key: 'l2HojaCorredizaAlto', label: 'Hoja Corrediza / Alto', hint: 'Alto - X (3.8)' },
  { group: 'Línea 2" Tradicional', key: 'l2Zoclo2HojasAncho', label: 'Zoclo/Cabezal 2H / Ancho', hint: '(Ancho - X)/2 (16.0)' },
  { group: 'Línea 2" Tradicional', key: 'l2Zoclo3HojasAncho', label: 'Zoclo/Cabezal 3H / Ancho', hint: '(Ancho - X)/3 (21.0)' },
  { group: 'Línea Nacional 3"', key: 'l3JambaAlto', label: 'Jambas / Alto', hint: 'Alto - X (2.6)' },
  { group: 'Línea Nacional 3"', key: 'l3RielAdicionalAncho', label: 'Riel adicional / Ancho', hint: 'Ancho - X (2.8)' },
  { group: 'Línea Nacional 3"', key: 'l3HojaFijaAlto', label: 'Hoja Fija / Alto', hint: 'Alto - X (2.7)' },
  { group: 'Línea Nacional 3"', key: 'l3HojaCorredizaAlto', label: 'Hoja Corrediza / Alto', hint: 'Alto - X (3.7)' },
  { group: 'Línea Nacional 3"', key: 'l3Zoclo2HojasAncho', label: 'Zoclo 2H / Ancho', hint: '(Ancho - X)/2 (18.0)' },
  { group: 'Línea Nacional 3"', key: 'l3Zoclo3HojasAncho', label: 'Zoclo 3H / Ancho', hint: '(Ancho - X)/3 (24.0)' },
  { group: 'Cancel Baño y Puertas', key: 'cancelBanoJambaAlto', label: 'Cancel Baño Jamba / Alto', hint: 'Alto - X (4.0)' },
  { group: 'Cancel Baño y Puertas', key: 'puertaJambaAlto', label: 'Puerta Jamba / Alto', hint: 'Alto - X (2.6)' },
  { group: 'Cancel Baño y Puertas', key: 'puertaLargueroAlto', label: 'Puerta Larguero / Alto', hint: 'Alto - X (4.0)' },
  { group: 'Cancel Baño y Puertas', key: 'puerta1HojaHorizAncho', label: 'Puerta 1 Hoja Horiz.', hint: 'Ancho - X (18.0)' },
  { group: 'Cancel Baño y Puertas', key: 'puerta2HojasHorizAncho', label: 'Puerta 2 Hojas Horiz.', hint: '(Ancho - X)/2 (33.5)' },
  { group: 'Cancel Baño y Puertas', key: 'duelaAnchoUtilCm', label: 'Duela ancho útil (cm)', hint: '10.0 o 12.7 cm' },
];

export const TallerView: React.FC<Props> = ({
  taller,
  inventario,
  proActive,
  formulas,
  historial,
  backupData,
  onImportBackup,
  onUpdateTaller,
  onRestablecerTarifas,
  onOpenPro,
  onEntrarInventario,
  onEntrarBolsa,
  onOpenFormulaModal,
  onEditarFormula,
  onEliminarFormula,
  onEliminarHistorial,
  onLimpiarHistorial,
  onScheduleHistorialReminder,
  onOpenReminders,
  pendingRemindersCount = 0,
  skin: _skin = 'basica',
  skinVariant: _skinVariant = 'default',
  unlockedSkins: _unlockedSkins = ['basica', 'navidena'],
  onSelectSkin: _onSelectSkin,
  onSelectSkinVariant: _onSelectSkinVariant,
  colorMode = 'dark',
  onToggleColorMode: _onToggleColorMode,
  referencePrices,
  misLineas = [],
  onUpdateMisLineas,
  showFreeBrandingFooter = false,
  isCloudSignedIn = false,
  onWorkshopStateRestored,
  onShowToast,
}) => {
  void _skin;
  void _skinVariant;
  void _unlockedSkins;
  void _onSelectSkin;
  void _onSelectSkinVariant;
  void _onToggleColorMode;
  const importBackupRef = useRef<HTMLInputElement | null>(null);
  const [syncMeta, setSyncMeta] = useState<WorkshopSyncMeta | null>(() => loadWorkshopSyncMeta());
  const [cloudBackupBusy, setCloudBackupBusy] = useState<'backup' | 'restore' | null>(null);
  const [cotizacionesList, setCotizacionesList] = useState<CotizacionGuardada[]>(() =>
    loadCotizacionesGuardadas()
  );
  const [refPricesOpen, setRefPricesOpen] = useState(false);
  const [bulkCat, setBulkCat] = useState<BulkCategoryId>('aluminio');
  const [bulkAcabado, setBulkAcabado] = useState<AcabadoFiltroId>('todos');
  const [bulkPct, setBulkPct] = useState<string>('10');
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [lastBulkUndo, setLastBulkUndo] = useState<BulkAdjustmentUndoSnapshot | null>(null);
  const [misLineasOpen, setMisLineasOpen] = useState(true);
  const [activeTallerTab, setActiveTallerTab] = useState<'config' | 'finanzas'>('config');
  const [metricasOpen, setMetricasOpen] = useState(false);
  const [identidadOpen, setIdentidadOpen] = useState(true);
  const [bancosOpen, setBancosOpen] = useState(false);
  const [datosTallerLocked, setDatosTallerLocked] = useState<boolean>(false);
  const [datosGuardadosFeedback, setDatosGuardadosFeedback] = useState<boolean>(false);
  const [ajusteMasivoOpen, setAjusteMasivoOpen] = useState(false);
  const [tarifasOpen, setTarifasOpen] = useState(false);
  const [tarifasEditing, setTarifasEditing] = useState(false);
  const [tarifasSavedBanner, setTarifasSavedBanner] = useState(false);
  const [draftDescDistribuidorPct, setDraftDescDistribuidorPct] = useState<number>(
    taller.descDistribuidorPct
  );
  const [draftPrecioListaTramo, setDraftPrecioListaTramo] = useState<number>(
    taller.precioListaTramo
  );
  const [draftUtilidadManoObraPct, setDraftUtilidadManoObraPct] = useState<number>(
    taller.utilidadManoObraPct ?? 35
  );
  const [draftTarifasBase, setDraftTarifasBase] = useState<Partial<Record<LineaId, number>>>(
    () => ({ ...(taller.tarifasBase || {}) })
  );
  const [draftRellenoPreciosM2, setDraftRellenoPreciosM2] = useState<Record<string, number>>(
    () => ({ ...(taller.rellenoPreciosM2 || {}) })
  );
  const [draftAjustesColorPerfilPct, setDraftAjustesColorPerfilPct] = useState<
    Partial<Record<ColorPerfilAjusteId, number>>
  >(() => ({ ...(taller.ajustesColorPerfilPct || {}) }));
  const [draftPreciosPorAcabado, setDraftPreciosPorAcabado] = useState<Record<string, number>>(
    () => ({ ...(taller.preciosPorAcabado || {}) })
  );
  const [draftHerrajesPrecios, setDraftHerrajesPrecios] = useState<Record<string, number>>(
    () => ({ ...(taller.herrajesPrecios || {}) })
  );
  const [descuentosOpen, setDescuentosOpen] = useState(false);

  useEffect(() => {
    if (tarifasEditing) return;
    setDraftDescDistribuidorPct(taller.descDistribuidorPct);
    setDraftPrecioListaTramo(taller.precioListaTramo);
    setDraftUtilidadManoObraPct(taller.utilidadManoObraPct ?? 35);
    setDraftTarifasBase({ ...(taller.tarifasBase || {}) });
    setDraftRellenoPreciosM2({ ...(taller.rellenoPreciosM2 || {}) });
    setDraftAjustesColorPerfilPct({ ...(taller.ajustesColorPerfilPct || {}) });
    setDraftPreciosPorAcabado({ ...(taller.preciosPorAcabado || {}) });
    setDraftHerrajesPrecios({ ...(taller.herrajesPrecios || {}) });
  }, [tarifasEditing, taller]);

  const handleStartEditTarifas = () => {
    setDraftDescDistribuidorPct(taller.descDistribuidorPct);
    setDraftPrecioListaTramo(taller.precioListaTramo);
    setDraftUtilidadManoObraPct(taller.utilidadManoObraPct ?? 35);
    setDraftTarifasBase({ ...(taller.tarifasBase || {}) });
    setDraftRellenoPreciosM2({ ...(taller.rellenoPreciosM2 || {}) });
    setDraftAjustesColorPerfilPct({ ...(taller.ajustesColorPerfilPct || {}) });
    setDraftPreciosPorAcabado({ ...(taller.preciosPorAcabado || {}) });
    setDraftHerrajesPrecios({ ...(taller.herrajesPrecios || {}) });
    setTarifasSavedBanner(false);
    setTarifasOpen(true);
    setTarifasEditing(true);
  };

  const handleCancelEditTarifas = () => {
    setDraftDescDistribuidorPct(taller.descDistribuidorPct);
    setDraftPrecioListaTramo(taller.precioListaTramo);
    setDraftUtilidadManoObraPct(taller.utilidadManoObraPct ?? 35);
    setDraftTarifasBase({ ...(taller.tarifasBase || {}) });
    setDraftRellenoPreciosM2({ ...(taller.rellenoPreciosM2 || {}) });
    setDraftAjustesColorPerfilPct({ ...(taller.ajustesColorPerfilPct || {}) });
    setDraftPreciosPorAcabado({ ...(taller.preciosPorAcabado || {}) });
    setDraftHerrajesPrecios({ ...(taller.herrajesPrecios || {}) });
    setTarifasEditing(false);
  };

  const handleSaveTarifas = () => {
    onUpdateTaller({
      descDistribuidorPct: Math.max(0, Math.min(80, Number(draftDescDistribuidorPct) || 0)),
      precioListaTramo: Math.max(100, Number(draftPrecioListaTramo) || 100),
      utilidadManoObraPct: Math.max(0, Math.min(200, Number(draftUtilidadManoObraPct) || 0)),
      tarifasBase: { ...draftTarifasBase },
      rellenoPreciosM2: { ...draftRellenoPreciosM2 },
      ajustesColorPerfilPct: { ...draftAjustesColorPerfilPct },
      preciosPorAcabado: { ...draftPreciosPorAcabado },
      herrajesPrecios: { ...draftHerrajesPrecios },
    });
    setTarifasEditing(false);
    setTarifasSavedBanner(true);
    onShowToast('✅ Tarifas guardadas correctamente', true);
    window.setTimeout(() => {
      setTarifasSavedBanner(false);
    }, 6000);
  };

  void onRestablecerTarifas;
  const [formulasOpen, setFormulasOpen] = useState(false);
  const [historialOpen, setHistorialOpen] = useState(false);
  const [publicidadOpen, setPublicidadOpen] = useState(false);
  const [bolsaOpen, setBolsaOpen] = useState(false);
  const [respaldoOpen, setRespaldoOpen] = useState(false);
  const [tolLineaSelected, setTolLineaSelected] = useState<LineaId>('3');
  const [herrajeCatSearch, setHerrajeCatSearch] = useState<string>('');
  const [showAllHerrajesCat, setShowAllHerrajesCat] = useState<boolean>(false);

  const tolLineaFactory = LINEAS_CONFIG[tolLineaSelected].toleranciasDefault;
  const tolLineaActual = getToleranciasDefaultParaLinea(
    tolLineaSelected,
    taller.toleranciasPorLinea
  );
  const tolLineaHasCustom = Boolean(taller.toleranciasPorLinea?.[tolLineaSelected]);

  const handleUpdateTolLineaField = (field: keyof ToleranciasCorte, rawVal: string) => {
    const parsed = Number(rawVal);
    const safeVal = Number.isFinite(parsed) ? round1(Math.max(0, Math.min(80, parsed))) : 0;
    const nextForLinea: ToleranciasCorte = {
      ...tolLineaActual,
      [field]: safeVal,
    };
    onUpdateTaller({
      toleranciasPorLinea: {
        ...(taller.toleranciasPorLinea || {}),
        [tolLineaSelected]: nextForLinea,
      },
    });
  };

  const handleResetTolLinea = () => {
    const nextMap = { ...(taller.toleranciasPorLinea || {}) };
    delete nextMap[tolLineaSelected];
    onUpdateTaller({ toleranciasPorLinea: nextMap });
    onShowToast(
      `Tolerancias de ${LINEAS_CONFIG[tolLineaSelected].nombre} restablecidas a fábrica`,
      true
    );
  };

  const FEATURED_INSUMOS_IDS = new Set([
    'sellador_acrilico_blanco',
    'sellador_acrilico_negro',
    'remache_pop_46_blanco',
    'remache_pop_46_negro',
    'remache_pop_56_blanco',
    'remache_pop_56_negro',
  ]);

  const filteredHerrajesCatalog = useMemo(() => {
    const q = herrajeCatSearch.trim().toLowerCase();
    const list = q
      ? HERRAJES_INVENTARIO_CATALOGO.filter((h) =>
          `${h.nombre} ${h.categoria} ${h.descripcion || ''} ${h.color || ''} ${h.unidad}`
            .toLowerCase()
            .includes(q)
        )
      : showAllHerrajesCat
        ? HERRAJES_INVENTARIO_CATALOGO
        : [
            ...HERRAJES_INVENTARIO_CATALOGO.filter((h) => FEATURED_INSUMOS_IDS.has(h.id)),
            ...HERRAJES_INVENTARIO_CATALOGO.filter((h) => !FEATURED_INSUMOS_IDS.has(h.id)).slice(0, 6),
          ];
    return list;
  }, [herrajeCatSearch, showAllHerrajesCat]);

  const stockMinimoPerfiles = sanitizeInventoryMinThreshold(
    taller.stockMinimoPerfiles ?? DEFAULT_INVENTARIO_MIN_THRESHOLD
  );
  const lowStockPerfiles = useMemo(
    () =>
      getAlertasStockBajoTaller({
        inventario: inventario || {},
        inventarioHerrajes: backupData?.inventarioHerrajes || {},
        alertasMap: taller.inventarioAlertas,
        globalThreshold: stockMinimoPerfiles,
      }),
    [inventario, backupData?.inventarioHerrajes, taller.inventarioAlertas, stockMinimoPerfiles]
  );

  useEffect(() => {
    const refresh = () => setCotizacionesList(loadCotizacionesGuardadas());
    window.addEventListener('aluminero:cotizaciones-updated', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('aluminero:cotizaciones-updated', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const salesAnalytics = useMemo(
    () =>
      computeSalesAnalytics({
        cotizacionesGuardadas: cotizacionesList,
        obrasAprobadas: backupData?.obrasAprobadas || [],
        historial,
      }),
    [cotizacionesList, backupData?.obrasAprobadas, historial]
  );

  const maxConsumo = Math.max(1, ...salesAnalytics.topMaterials.map((m) => m.cantidad));

  const activeRefPrices: ReferencePricesDoc = useMemo(() => {
    if (referencePrices && Array.isArray(referencePrices.items) && referencePrices.items.length > 0) {
      return referencePrices;
    }
    return DEFAULT_REFERENCE_PRICES;
  }, [referencePrices]);

  const ajusteResolved = useMemo(
    () => resolveAjusteDescuentos(taller.ajusteDescuentos),
    [taller.ajusteDescuentos]
  );

  const optResolved = useMemo(
    () => resolveOptimizadorConfig(taller.optimizador),
    [taller.optimizador]
  );

  const isDark = colorMode === 'dark';
  const accordionTone = isDark ? 'dark' : 'light';

  const getCurrentPriceForRefItem = (item: ReferencePriceItem): number => {
    if (item.id === 'ref-alu-tramo') return taller.precioListaTramo;
    if (item.lineaId) {
      return taller.tarifasBase[item.lineaId] ?? LINEAS_CONFIG[item.lineaId]?.tarifaBaseDefault ?? 0;
    }
    if (item.rellenoKey) {
      const custom = taller.rellenoPreciosM2?.[item.rellenoKey];
      if (typeof custom === 'number') return custom;
      const [matId, espStr] = item.rellenoKey.split('__');
      const esp = Number(espStr);
      const found = PANEL_RELLENO_CATALOGO.find((m) => m.id === matId);
      return found?.espesorPreciosM2?.[esp] ?? found?.precioBaseM2 ?? item.precioSugerido;
    }
    if (item.categoria === 'herrajes') {
      const custom = taller.herrajesPrecios?.[item.id];
      return typeof custom === 'number' ? custom : item.precioSugerido;
    }
    return item.precioSugerido;
  };

  const handleApplyAllRefPrices = () => {
    let nextTramo = taller.precioListaTramo;
    const nextTarifas: Partial<Record<LineaId, number>> = { ...taller.tarifasBase };
    const nextRellenos: Record<string, number> = { ...(taller.rellenoPreciosM2 || {}) };
    const nextHerrajes: Record<string, number> = { ...(taller.herrajesPrecios || {}) };

    for (const item of activeRefPrices.items) {
      if (item.id === 'ref-alu-tramo') {
        nextTramo = Math.max(100, Math.round(item.precioSugerido));
      } else if (item.lineaId) {
        nextTarifas[item.lineaId] = Math.max(50, Math.round(item.precioSugerido));
      } else if (item.rellenoKey) {
        nextRellenos[item.rellenoKey] = Math.max(50, Math.round(item.precioSugerido));
      } else if (item.categoria === 'herrajes') {
        nextHerrajes[item.id] = Math.max(5, Math.round(item.precioSugerido));
      }
    }

    onUpdateTaller({
      precioListaTramo: nextTramo,
      tarifasBase: nextTarifas,
      rellenoPreciosM2: nextRellenos,
      herrajesPrecios: nextHerrajes,
    });
    setRefPricesOpen(false);
    onShowToast('Precios de referencia aplicados a Mi Taller', true);
  };

  const bulkPctNum = Number(bulkPct);
  const bulkPctValid = Number.isFinite(bulkPctNum) && bulkPctNum !== 0;

  const handleRequestBulkAdjustment = () => {
    if (!bulkPctValid) {
      onShowToast('Ingresa un porcentaje distinto de 0 (ej. +5, +10 o -5)');
      return;
    }
    setBulkConfirmOpen(true);
  };

  const handleConfirmBulkAdjustment = () => {
    if (!bulkPctValid) {
      setBulkConfirmOpen(false);
      return;
    }
    const res = applyOneShotPriceAdjustment({
      pct: bulkPctNum,
      acabadoFilter: bulkAcabado,
      category: bulkCat,
      tallerSnapshot: {
        precioListaTramo: taller.precioListaTramo,
        tarifasBase: taller.tarifasBase,
        rellenoPreciosM2: taller.rellenoPreciosM2,
        herrajesPrecios: taller.herrajesPrecios,
        preciosPorAcabado: taller.preciosPorAcabado,
      },
    });
    onUpdateTaller(res.nextPatch);
    setLastBulkUndo(res.undoSnapshot);
    setBulkConfirmOpen(false);
    onShowToast(
      `Ajuste ${res.formattedPct} aplicado en ${res.scopeLabel} (${res.updatedCount} ${res.updatedCount === 1 ? 'tarifa actualizada' : 'tarifas actualizadas'})`,
      true
    );
  };

  const handleUndoLastBulkAdjustment = () => {
    if (!lastBulkUndo) return;
    onUpdateTaller(restoreUndoSnapshot(lastBulkUndo));
    const revertedLabel = `${formatSignedPct(lastBulkUndo.appliedPct)} · ${lastBulkUndo.scopeLabel}`;
    setLastBulkUndo(null);
    setBulkConfirmOpen(false);
    onShowToast(`Último ajuste (${revertedLabel}) deshecho correctamente`, true);
  };

  const handleUpdateAjusteField = (key: keyof AjusteDescuentosConfig, raw: string) => {
    const num = Math.max(0, Number(raw) || 0);
    onUpdateTaller({
      ajusteDescuentos: {
        ...ajusteResolved,
        [key]: num,
      },
    });
  };

  const handleUpdateOptField = (key: keyof OptimizadorConfig, raw: string) => {
    const num = Math.max(0, Number(raw) || 0);
    onUpdateTaller({
      optimizador: {
        ...optResolved,
        [key]: num,
      },
    });
  };

  const handleExportTallerJson = () => {
    exportWorkshopBackupJsonFile();
    setSyncMeta(loadWorkshopSyncMeta());
    onShowToast('Respaldo completo (.json) descargado correctamente', true);
  };

  const handleImportTallerJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const mergedRes = restoreWorkshopBackupFromJsonText(text);
      if (mergedRes.ok && mergedRes.mergedState) {
        onWorkshopStateRestored?.(mergedRes.mergedState);
        setSyncMeta(loadWorkshopSyncMeta());
        const addedQuotes = mergedRes.summary?.cotizacionesAgregadas ?? 0;
        const addedPagos = mergedRes.summary?.pagosAgregados ?? 0;
        onShowToast(
          `Datos restaurados sin duplicados (+${addedQuotes} cot., +${addedPagos} abonos)`,
          true
        );
        return;
      }
      if (onImportBackup) {
        const parsed = parseBackupPayload(text);
        if (parsed) {
          onImportBackup(parsed);
          onShowToast('Respaldo JSON restaurado correctamente', true);
          return;
        }
      }
      onShowToast(mergedRes.error || 'Archivo de respaldo JSON inválido.');
    } catch {
      onShowToast('No se pudo leer el archivo JSON.');
    }
  };

  const handleCloudBackupNow = async () => {
    if (cloudBackupBusy) return;
    setCloudBackupBusy('backup');
    try {
      const res = await syncWorkshopBackupToCloud();
      if (res.ok) {
        setSyncMeta(loadWorkshopSyncMeta());
        onShowToast('Respaldo guardado en la nube correctamente', true);
      } else if (res.reason === 'offline') {
        onShowToast('Sin conexión. Puedes descargar tu respaldo en archivo .json.');
      } else if (res.reason === 'no_session') {
        onShowToast('Inicia sesión para respaldar en la nube o usa el respaldo .json.');
      } else {
        onShowToast('No se pudo respaldar en la nube. Usa el respaldo .json.');
      }
    } finally {
      setCloudBackupBusy(null);
    }
  };

  const handleCloudRestoreNow = async () => {
    if (cloudBackupBusy) return;
    setCloudBackupBusy('restore');
    try {
      const res = await restoreWorkshopBackupFromCloud();
      if (res.ok && res.mergedState) {
        onWorkshopStateRestored?.(res.mergedState);
        setSyncMeta(loadWorkshopSyncMeta());
        const addedQuotes = res.summary?.cotizacionesAgregadas ?? 0;
        const addedPagos = res.summary?.pagosAgregados ?? 0;
        onShowToast(
          `Respaldo recuperado sin duplicados (+${addedQuotes} cot., +${addedPagos} abonos)`,
          true
        );
      } else if (res.reason === 'not_found') {
        onShowToast('Aún no hay un respaldo guardado en tu cuenta.');
      } else if (res.reason === 'offline') {
        onShowToast('Sin conexión para recuperar desde la nube.');
      } else {
        onShowToast('No se pudo recuperar el respaldo desde la nube.');
      }
    } finally {
      setCloudBackupBusy(null);
    }
  };

  const subCardCls = isDark
    ? 'bg-[#0f172a] text-slate-100 border border-slate-700/80 rounded-xl'
    : 'bg-slate-50 text-slate-900 border border-slate-200 rounded-xl';
  const inputCls = isDark
    ? 'rounded-xl border border-slate-700 bg-[#161e31] text-slate-100'
    : 'rounded-xl border border-slate-300 bg-white text-slate-900';

  return (
    <section id="view-taller" className="screen-animate pb-6">
      <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="m-0 text-[21px] font-extrabold text-slate-900 dark:text-white">
            Mi Taller y Precios
          </h1>
          <p className="m-0 text-[12.5px] text-slate-600 dark:text-slate-300">
            Administra tus finanzas de caja, gastos extra, tarifas, encabezados PDF y fórmulas de corte
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Secciones de Mi Taller"
          className={`grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl border w-full sm:w-auto ${
            isDark
              ? 'bg-[#0b1322] border-slate-700'
              : 'bg-slate-200/80 border-slate-300'
          }`}
        >
          <button
            type="button"
            id="btn-taller-tab-config"
            role="tab"
            aria-selected={activeTallerTab === 'config'}
            onClick={() => setActiveTallerTab('config')}
            className={`min-h-[40px] px-2.5 sm:px-3.5 py-1.5 rounded-lg text-[11.5px] sm:text-[12.5px] leading-tight font-extrabold cursor-pointer transition-colors text-center sm:whitespace-nowrap ${
              activeTallerTab === 'config'
                ? 'bg-blue-600 text-white shadow-sm'
                : isDark
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            Configuración y Precios
          </button>
          <button
            type="button"
            id="btn-taller-tab-finanzas"
            role="tab"
            aria-selected={activeTallerTab === 'finanzas'}
            onClick={() => setActiveTallerTab('finanzas')}
            className={`min-h-[40px] px-2.5 sm:px-3.5 py-1.5 rounded-lg text-[11.5px] sm:text-[12.5px] leading-tight font-extrabold cursor-pointer transition-colors text-center sm:whitespace-nowrap ${
              activeTallerTab === 'finanzas'
                ? 'bg-emerald-600 text-white shadow-sm'
                : isDark
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            Finanzas del Taller / Caja y Ganancias
          </button>
        </div>
      </div>

      {activeTallerTab === 'finanzas' ? (
        <FinanzasTallerPanel
          taller={taller}
          isDark={isDark}
          showFreeBrandingFooter={showFreeBrandingFooter}
          onShowToast={onShowToast}
        />
      ) : (
        <>
      {/* 0. Mis Líneas de Trabajo (Filtro rápido de taller) */}
      {onUpdateMisLineas && (
        <CollapsibleAccordion
          id="acc-taller-mis-lineas"
          title="🎯 Mis Líneas de Trabajo"
          summary={
            misLineas.length > 0
              ? `Filtro activo: ${getWorkLineShortLabels(misLineas).slice(0, 4).join(', ')}${misLineas.length > 4 ? ` +${misLineas.length - 4}` : ''}`
              : 'Marca solo las líneas y series que trabajas para filtrar el Cotizador, Inventario y Catálogo'
          }
          open={misLineasOpen}
          onToggle={() => setMisLineasOpen((v) => !v)}
          tone={accordionTone}
          className="mb-4 shadow-xl"
          rightAction={
            <span
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold mono ${
                misLineas.length > 0
                  ? isDark
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : isDark
                    ? 'bg-slate-800 border-slate-600 text-slate-300'
                    : 'bg-slate-100 border-slate-300 text-slate-600'
              }`}
            >
              {misLineas.length > 0 ? `${misLineas.length} activa(s)` : 'Todas'}
            </span>
          }
        >
          <div id="card-taller-mis-lineas">
            <p
              className={`m-0 mb-3 text-[12.5px] leading-snug ${
                isDark ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              Marca con casillas únicamente las líneas o series que trabajas en tu taller. Los selectores del Cotizador, Mi Inventario y el Catálogo se filtrarán automáticamente para evitarte buscar entre cientos de perfiles que no usas.
            </p>
            <MisLineasChecklist
              selectedLineas={misLineas}
              onChangeSelected={(next) => onUpdateMisLineas(next)}
              onSave={(next) => {
                onUpdateMisLineas(next);
                onShowToast(
                  next.length > 0
                    ? `Mis Líneas de Trabajo guardadas (${next.length})`
                    : 'Filtro limpiado: ahora verás todas las líneas',
                  true
                );
              }}
              tone={accordionTone}
              idPrefix="taller-mis-lineas"
              saveLabel="Guardar Mis Líneas"
            />
          </div>
        </CollapsibleAccordion>
      )}

      {/* 1. Métricas de Ventas y Materiales */}
      <CollapsibleAccordion
        id="acc-taller-metricas"
        title="📊 Métricas de Ventas y Materiales"
        summary="Ticket promedio, tasa de aprobación y perfiles más consumidos en tu taller"
        open={metricasOpen}
        onToggle={() => setMetricasOpen((v) => !v)}
        tone={accordionTone}
        className="mb-4 shadow-xl"
        rightAction={
          <span
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold mono ${
              isDark
                ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                : 'bg-blue-50 border-blue-200 text-blue-800'
            }`}
          >
            {salesAnalytics.totalQuotesCount} cotización(es)
          </span>
        }
      >
        <div id="card-taller-metricas">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-3.5">
            <div className={`p-3 ${subCardCls}`}>
              <span
                className={`block text-[11px] font-bold uppercase ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Ticket Promedio
              </span>
              <strong
                className={`block text-[17px] font-extrabold mono mt-0.5 ${
                  isDark ? 'text-sky-400' : 'text-blue-700'
                }`}
              >
                {formatMXN(salesAnalytics.averageTicket)}
              </strong>
            </div>

            <div className={`p-3 ${subCardCls}`}>
              <span
                className={`block text-[11px] font-bold uppercase ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Total Aprobado
              </span>
              <strong
                className={`block text-[17px] font-extrabold mono mt-0.5 ${
                  isDark ? 'text-emerald-400' : 'text-emerald-700'
                }`}
              >
                {formatMXN(salesAnalytics.totalApprovedRevenue)}
              </strong>
            </div>

            <div className={`p-3 ${subCardCls}`}>
              <span
                className={`block text-[11px] font-bold uppercase ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Aprobación
              </span>
              <strong
                className={`block text-[17px] font-extrabold mono mt-0.5 ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                {salesAnalytics.approvalRatePct.toFixed(0)}%
              </strong>
            </div>

            <div className={`p-3 ${subCardCls}`}>
              <span
                className={`block text-[11px] font-bold uppercase ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Obras Aprobadas
              </span>
              <strong
                className={`block text-[17px] font-extrabold mono mt-0.5 ${
                  isDark ? 'text-indigo-300' : 'text-indigo-700'
                }`}
              >
                {salesAnalytics.approvedCount}
              </strong>
            </div>
          </div>

          <div>
            <div
              className={`flex items-center gap-1.5 text-[12px] font-extrabold mb-2 ${
                isDark ? 'text-slate-200' : 'text-slate-700'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
              <span>Perfiles y Materiales Más Consumidos</span>
            </div>

            {salesAnalytics.topMaterials.length === 0 ? (
              <p
                className={`m-0 text-[12px] p-3 rounded-xl border border-dashed text-center ${
                  isDark
                    ? 'text-slate-400 bg-[#0f172a] border-slate-700'
                    : 'text-slate-500 bg-slate-50 border-slate-200'
                }`}
              >
                Aprueba o descarga cotizaciones en PDF para ver tus perfiles más consumidos.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {salesAnalytics.topMaterials.slice(0, 6).map((mat) => {
                  const pct = Math.max(8, Math.round((mat.cantidad / maxConsumo) * 100));
                  return (
                    <div key={mat.id} className={`p-2.5 ${subCardCls}`}>
                      <div className="flex items-center justify-between gap-2 text-[12px] mb-1">
                        <span className="font-bold truncate">{mat.nombre}</span>
                        <span
                          className={`mono font-extrabold shrink-0 ${
                            isDark ? 'text-sky-400' : 'text-blue-700'
                          }`}
                        >
                          {mat.cantidad} {mat.unidad}
                        </span>
                      </div>
                      <div
                        className={`w-full h-2 rounded-full overflow-hidden ${
                          isDark ? 'bg-slate-800' : 'bg-slate-200'
                        }`}
                      >
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </CollapsibleAccordion>

      {/* 2. Datos del Taller y Encabezado PDF (marca blanca abierta desde las 3 cotizaciones gratis) */}
      <CollapsibleAccordion
        id="acc-taller-identidad"
        title="🏢 Datos del Taller y Encabezado PDF"
        summary="Tu nombre, logo, WhatsApp y ubicación visibles desde tus cotizaciones gratis"
        open={identidadOpen}
        onToggle={() => setIdentidadOpen((v) => !v)}
        tone={accordionTone}
        className="mb-4 shadow-xl"
      >
        <PdfHeaderCustomizer
          taller={taller}
          readOnly={datosTallerLocked}
          onUpdateTaller={onUpdateTaller}
          onShowToast={onShowToast}
        />
        <div className="mt-4 pt-3.5 border-t border-slate-200 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          {datosGuardadosFeedback ? (
            <div
              id="taller-datos-guardados-msg"
              role="status"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 text-[12.5px] font-extrabold"
            >
              <span>✅ Datos guardados correctamente</span>
            </div>
          ) : (
            <span className={`text-[12px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {datosTallerLocked
                ? 'Campos protegidos en modo lectura. Toca "Editar Datos" para modificarlos.'
                : 'Al guardar, tus datos quedarán protegidos en modo lectura para evitar cambios accidentales.'}
            </span>
          )}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!datosTallerLocked ? (
              <button
                type="button"
                id="btn-taller-guardar-datos"
                onClick={() => {
                  onUpdateTaller({
                    nombre: (taller.nombre || '').trim(),
                    responsable: (taller.responsable || '').trim(),
                    tel: (taller.tel || '').trim(),
                    ubicacion: (taller.ubicacion || '').trim(),
                    banco: (taller.banco || '').trim().slice(0, 80),
                    titularCuenta: (taller.titularCuenta || '').trim().slice(0, 140),
                    clabeTarjeta: (taller.clabeTarjeta || '').trim().slice(0, 32),
                  });
                  setDatosTallerLocked(true);
                  setDatosGuardadosFeedback(true);
                  onShowToast('✅ Datos guardados correctamente', true);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-extrabold text-[13px] cursor-pointer shadow-md inline-flex items-center justify-center gap-1.5"
              >
                <span>💾 Guardar Datos del Taller</span>
              </button>
            ) : (
              <button
                type="button"
                id="btn-taller-editar-datos"
                onClick={() => {
                  setDatosTallerLocked(false);
                  setDatosGuardadosFeedback(false);
                }}
                className="min-h-[42px] px-4 rounded-xl border border-blue-400/60 bg-blue-500/15 hover:bg-blue-500/25 text-blue-700 dark:text-blue-200 font-extrabold text-[13px] cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <span>✏️ Editar Datos</span>
              </button>
            )}
          </div>
        </div>
      </CollapsibleAccordion>

      {/* 2.2 Datos Bancarios para Anticipo */}
      <CollapsibleAccordion
        id="acc-taller-datos-bancarios"
        title="🏦 Datos Bancarios para Anticipo"
        summary={
          taller.banco || taller.clabeTarjeta
            ? `${taller.banco || 'Cuenta registrada'}${taller.clabeTarjeta ? ` · •••• ${taller.clabeTarjeta.replace(/\s+/g, '').slice(-4)}` : ''}`
            : 'Opcional · Se muestran con botón "Copiar CLABE" en tus cotizaciones interactivas'
        }
        open={bancosOpen}
        onToggle={() => setBancosOpen((v) => !v)}
        tone={accordionTone}
        className="mb-4 shadow-xl"
      >
        <div id="card-taller-datos-bancarios" className={`p-3.5 sm:p-4 space-y-3 ${subCardCls}`}>
          <div>
            <h2 className="m-0 text-[15.5px] font-extrabold">
              Datos Bancarios para Anticipo (Opcional)
            </h2>
            <p className={`m-0 mt-0.5 text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              Guarda tu Banco, Titular y CLABE Interbancaria o Tarjeta para que tu cliente pueda aprobar y transferirte el anticipo en 1 toque desde el presupuesto interactivo.
            </p>
          </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="inp-taller-banco"
                className={`block text-[12px] font-extrabold mb-1 ${
                  isDark ? 'text-slate-200' : 'text-slate-700'
                }`}
              >
                Banco
              </label>
              <input
                id="inp-taller-banco"
                type="text"
                maxLength={80}
                disabled={datosTallerLocked}
                value={taller.banco || ''}
                onChange={(e) => onUpdateTaller({ banco: e.target.value.slice(0, 80) })}
                placeholder="Ej. BBVA, Santander, Banamex, Mercado Pago"
                className={`w-full min-h-[42px] px-3 text-[13px] font-semibold disabled:opacity-65 disabled:cursor-not-allowed ${inputCls}`}
              />
            </div>

            <div>
              <label
                htmlFor="inp-taller-titular"
                className={`block text-[12px] font-extrabold mb-1 ${
                  isDark ? 'text-slate-200' : 'text-slate-700'
                }`}
              >
                Titular
              </label>
              <input
                id="inp-taller-titular"
                type="text"
                maxLength={140}
                disabled={datosTallerLocked}
                value={taller.titularCuenta || ''}
                onChange={(e) => onUpdateTaller({ titularCuenta: e.target.value.slice(0, 140) })}
                placeholder="Nombre completo del titular o razón social"
                className={`w-full min-h-[42px] px-3 text-[13px] font-semibold disabled:opacity-65 disabled:cursor-not-allowed ${inputCls}`}
              />
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
              <label
                htmlFor="inp-taller-clabe"
                className={`block text-[12px] font-extrabold ${
                  isDark ? 'text-slate-200' : 'text-slate-700'
                }`}
              >
                CLABE Interbancaria / Tarjeta
              </label>
              {(() => {
                const digits = (taller.clabeTarjeta || '').replace(/\D+/g, '').length;
                if (digits === 0) return null;
                const badgeText =
                  digits === 18
                    ? '18 dígitos · CLABE válida'
                    : digits === 16
                      ? '16 dígitos · Tarjeta'
                      : `${digits} dígitos`;
                return (
                  <span
                    className={`text-[11px] font-extrabold mono ${
                      digits === 18 || digits === 16
                        ? isDark
                          ? 'text-emerald-300'
                          : 'text-emerald-700'
                        : isDark
                          ? 'text-amber-300'
                          : 'text-amber-700'
                    }`}
                  >
                    {badgeText}
                  </span>
                );
              })()}
            </div>
            <input
              id="inp-taller-clabe"
              type="text"
              inputMode="numeric"
              maxLength={32}
              disabled={datosTallerLocked}
              value={taller.clabeTarjeta || ''}
              onChange={(e) => onUpdateTaller({ clabeTarjeta: e.target.value.slice(0, 32) })}
              placeholder="Ej. 012180001234567890 (18 dígitos CLABE o 16 de tarjeta)"
              className={`w-full min-h-[42px] px-3 mono text-[13.5px] font-bold tracking-wider disabled:opacity-65 disabled:cursor-not-allowed ${inputCls}`}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className={`text-[11.5px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Se guarda automáticamente en este equipo y en tu respaldo de Firestore.
            </span>
            {datosTallerLocked ? (
              <button
                type="button"
                onClick={() => {
                  setDatosTallerLocked(false);
                  setDatosGuardadosFeedback(false);
                }}
                className="min-h-[38px] px-3.5 rounded-xl border border-blue-400/60 bg-blue-500/15 hover:bg-blue-500/25 text-blue-700 dark:text-blue-200 font-extrabold text-[12px] cursor-pointer"
              >
                ✏️ Editar Datos
              </button>
            ) : (
              <button
                type="button"
                id="btn-taller-guardar-bancos"
                onClick={() => {
                  onUpdateTaller({
                    banco: (taller.banco || '').trim().slice(0, 80),
                    titularCuenta: (taller.titularCuenta || '').trim().slice(0, 140),
                    clabeTarjeta: (taller.clabeTarjeta || '').trim().slice(0, 32),
                  });
                  setDatosTallerLocked(true);
                  setDatosGuardadosFeedback(true);
                  onShowToast('✅ Datos guardados correctamente', true);
                }}
                className="min-h-[38px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[12px] cursor-pointer shadow-xs"
              >
                💾 Guardar datos bancarios
              </button>
            )}
          </div>
        </div>
      </CollapsibleAccordion>

      {/* 2.3 Porcentaje de Anticipo Predeterminado */}
      <div
        id="card-taller-anticipo-default"
        className={`mb-4 rounded-2xl border p-4 shadow-xl ${
          isDark
            ? 'bg-[#121a28] border-emerald-500/35 text-slate-100'
            : 'bg-white border-emerald-200 text-slate-900'
        }`}
      >
        {(() => {
          const currentAnticipoDefault =
            typeof taller.anticipoDefaultPct === 'number' &&
            taller.anticipoDefaultPct >= 0 &&
            taller.anticipoDefaultPct <= 100
              ? Math.round(taller.anticipoDefaultPct)
              : 50;
          const PRESETS = [30, 50, 60, 100] as const;
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="m-0 text-[15.5px] font-extrabold">
                    💵 Porcentaje de Anticipo Predeterminado
                  </h2>
                  <p className={`m-0 mt-0.5 text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    Define el anticipo por defecto (ej. 50% o 60%) para nuevas cotizaciones y presupuestos en PDF.
                  </p>
                </div>
                <span
                  className={`mono px-2.5 py-1 rounded-lg text-[12px] font-extrabold border ${
                    isDark
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  }`}
                >
                  Actual: {currentAnticipoDefault}%
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {PRESETS.map((pct) => {
                  const active = currentAnticipoDefault === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      id={`btn-taller-anticipo-preset-${pct}`}
                      aria-pressed={active}
                      onClick={() => onUpdateTaller({ anticipoDefaultPct: pct })}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-[12.5px] font-extrabold mono cursor-pointer border transition-colors ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                          : isDark
                            ? 'bg-slate-800/80 text-slate-200 border-slate-600 hover:bg-slate-700'
                            : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-emerald-50'
                      }`}
                    >
                      {pct}%
                    </button>
                  );
                })}
                <div className="flex items-center gap-1.5 ml-auto">
                  <label
                    htmlFor="inp-taller-anticipo-default"
                    className={`text-[11.5px] font-bold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}
                  >
                    Otro (%):
                  </label>
                  <input
                    id="inp-taller-anticipo-default"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={currentAnticipoDefault}
                    onChange={(e) => {
                      const clamped = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
                      onUpdateTaller({ anticipoDefaultPct: clamped });
                    }}
                    className={`w-20 min-h-[38px] px-2.5 text-center mono text-[13.5px] font-extrabold ${inputCls}`}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className={`text-[11.5px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Saldo contra entrega automático: <strong className="mono">{100 - currentAnticipoDefault}%</strong>
                </span>
                <button
                  type="button"
                  id="btn-taller-guardar-anticipo"
                  onClick={() => {
                    onUpdateTaller({ anticipoDefaultPct: currentAnticipoDefault });
                    onShowToast(`✅ Anticipo predeterminado guardado (${currentAnticipoDefault}%)`, true);
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[12px] cursor-pointer shadow-xs"
                >
                  💾 Guardar anticipo predeterminado
                </button>
              </div>
            </div>
          );
        })()}
      </div>

      {/* 2.5 Ajuste Masivo de Precios (%) */}
      <CollapsibleAccordion
        id="acc-taller-ajuste-masivo"
        title="⚡ Ajuste Masivo de Precios (%)"
        summary="Sube o baja tus tarifas de un golpe cuando cambie el aluminio, vidrio o herrajes"
        open={ajusteMasivoOpen}
        onToggle={() => setAjusteMasivoOpen((v) => !v)}
        tone={accordionTone}
        className="mb-4 shadow-xl"
      >
        <div id="card-taller-bulk-adjust" className={`p-3.5 sm:p-4 ${subCardCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="m-0 text-[16px] font-extrabold">
                  ⚡ Ajuste de precios de un golpe (%)
                </h2>
                <p className={`m-0 text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Actualiza tus tarifas en segundos cuando suba o baje el aluminio sin editar perfil por perfil
                </p>
              </div>
              <button
                type="button"
                id="btn-taller-ref-prices"
                onClick={() => {
                  if (!proActive) {
                    onOpenPro();
                    return;
                  }
                  setRefPricesOpen(true);
                }}
                className="min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Consultar Precios de Referencia</span>
                {!proActive && <span className="text-amber-200 text-[11px]">🔒 PRO</span>}
              </button>
            </div>

            <div className="flex flex-col gap-3">
              <div>
                <label
                  htmlFor="sel-bulk-acabado"
                  className={`flex items-center gap-1.5 text-[12px] font-extrabold mb-1 ${
                    isDark ? 'text-slate-200' : 'text-slate-700'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                  <span>Aplicar a:</span>
                </label>
                <select
                  id="sel-bulk-acabado"
                  value={bulkAcabado}
                  onChange={(e) => {
                    setBulkAcabado(e.target.value as AcabadoFiltroId);
                    setBulkConfirmOpen(false);
                  }}
                  className={`w-full min-h-[40px] px-3 text-[13px] font-bold ${inputCls}`}
                >
                  {ACABADOS_AJUSTE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {bulkAcabado === 'todos' ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'aluminio', label: 'Solo Aluminio' },
                      { id: 'vidrio', label: 'Solo Vidrio' },
                      { id: 'herrajes', label: 'Solo Herrajes' },
                      { id: 'todo', label: 'Todo' },
                    ] as Array<{ id: BulkCategoryId; label: string }>
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setBulkCat(c.id);
                        setBulkConfirmOpen(false);
                      }}
                      aria-pressed={bulkCat === c.id}
                      className={`min-h-[34px] px-2 rounded-lg text-[11.5px] font-extrabold border cursor-pointer transition-colors ${
                        bulkCat === c.id
                          ? 'bg-blue-600 text-white border-blue-600'
                          : isDark
                            ? 'bg-[#161e31] text-slate-300 border-slate-700 hover:bg-[#1e2942]'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {SPECIFIC_ACABADO_IDS.map((fid) => {
                    const opt = ACABADOS_AJUSTE_OPTIONS.find((o) => o.id === fid);
                    if (!opt) return null;
                    const price = getAcabadoCurrentPrice(
                      fid,
                      taller.precioListaTramo,
                      taller.preciosPorAcabado
                    );
                    const isSelected = bulkAcabado === fid;
                    return (
                      <button
                        key={fid}
                        type="button"
                        onClick={() => {
                          setBulkAcabado(fid);
                          setBulkConfirmOpen(false);
                        }}
                        data-testid={`acabado-price-${fid}`}
                        className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-left cursor-pointer transition-colors ${
                          isSelected
                            ? isDark
                              ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                              : 'bg-blue-50 border-blue-500 text-blue-900'
                            : isDark
                              ? 'bg-[#161e31] border-slate-700 text-slate-200 hover:bg-[#1e2942]'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-slate-400 shrink-0"
                            style={{ backgroundColor: opt.swatch }}
                            aria-hidden="true"
                          />
                          {opt.shortLabel}
                        </span>
                        <span className="mono text-[11.5px] font-extrabold shrink-0">
                          {formatMXN(price)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                  <input
                    id="inp-bulk-pct"
                    type="number"
                    min={-80}
                    max={200}
                    step={1}
                    value={bulkPct}
                    onChange={(e) => {
                      setBulkPct(e.target.value);
                      setBulkConfirmOpen(false);
                    }}
                    aria-label="Porcentaje de ajuste masivo"
                    className={`w-[88px] min-h-[40px] px-2.5 text-center mono text-[14px] font-extrabold ${inputCls}`}
                  />
                  <span
                    className={`text-[13px] font-extrabold ${
                      isDark ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    %
                  </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {['5', '10', '-5'].map((v) => {
                    const num = Number(v);
                    const active = bulkPct === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        id={`btn-quick-pct-${v}`}
                        onClick={() => {
                          setBulkPct(v);
                          setBulkConfirmOpen(false);
                        }}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg border mono text-[12px] font-extrabold cursor-pointer transition-colors ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : isDark
                              ? 'bg-[#161e31] border-slate-700 hover:bg-[#1e2942] text-slate-200'
                              : 'bg-white border-slate-200 hover:bg-blue-50 text-slate-700'
                        }`}
                      >
                        {num > 0 ? `+${v}%` : `${v}%`}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  id="btn-apply-bulk-pct"
                  onClick={handleRequestBulkAdjustment}
                  className="ml-auto min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-extrabold cursor-pointer"
                >
                  Aplicar ajuste
                </button>
              </div>

              {bulkConfirmOpen && bulkPctValid && (
                <div
                  id="bulk-adjust-confirm-box"
                  role="alertdialog"
                  aria-label="Confirmar ajuste masivo de precios"
                  className={`p-3 rounded-xl border-[1.5px] flex flex-col gap-2.5 ${
                    isDark
                      ? 'bg-amber-950/40 border-amber-500/60 text-amber-100'
                      : 'bg-amber-50 border-amber-300 text-amber-950'
                  }`}
                >
                  <div className="flex items-start gap-2 text-[12.5px] font-bold">
                    <AlertTriangle
                      className="w-4 h-4 text-amber-500 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      {buildBulkAdjustmentConfirmMessage(bulkPctNum, bulkAcabado, bulkCat)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      id="btn-cancel-bulk-pct"
                      onClick={() => setBulkConfirmOpen(false)}
                      className={`min-h-[36px] px-3 rounded-lg border text-[12px] font-bold cursor-pointer ${
                        isDark
                          ? 'border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200'
                          : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      id="btn-confirm-bulk-pct"
                      onClick={handleConfirmBulkAdjustment}
                      className="min-h-[36px] px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[12px] font-extrabold cursor-pointer"
                    >
                      Sí, aplicar {formatSignedPct(bulkPctNum)}
                    </button>
                  </div>
                </div>
              )}

              {lastBulkUndo && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border ${
                    isDark
                      ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <span className="text-[12px] font-bold">
                    Último ajuste guardado:{' '}
                    <strong>{formatSignedPct(lastBulkUndo.appliedPct)}</strong> (
                    {lastBulkUndo.scopeLabel})
                  </span>
                  <button
                    type="button"
                    id="btn-undo-bulk-pct"
                    onClick={handleUndoLastBulkAdjustment}
                    className={`min-h-[34px] px-3 rounded-lg border text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                      isDark
                        ? 'bg-rose-950/40 hover:bg-rose-950/60 border-rose-500/50 text-rose-200'
                        : 'bg-white hover:bg-rose-50 border-rose-300 text-rose-700'
                    }`}
                  >
                    <Undo2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Deshacer último ajuste</span>
                  </button>
                </div>
              )}
            </div>
          </div>
      </CollapsibleAccordion>

      {/* 3. Tarifas Base y Costos del Taller */}
      <CollapsibleAccordion
        id="acc-taller-tarifas"
        title="💲 Tarifas Base y Costos del Taller"
        summary={
          tarifasEditing
            ? 'Modo edición activo · Modifica tus tarifas y presiona "💾 Guardar Tarifas"'
            : '🔒 Modo lectura protegida · Descuento, tarifas por m², vidrio y color'
        }
        open={tarifasOpen}
        onToggle={() => setTarifasOpen((v) => !v)}
        headerLayout="stacked"
        rightAction={
          tarifasEditing ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                id="btn-taller-guardar-tarifas"
                onClick={handleSaveTarifas}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white text-[12.5px] font-extrabold shadow-md shadow-emerald-900/25 cursor-pointer transition-all"
              >
                💾 Guardar Tarifas
              </button>
              <button
                type="button"
                id="btn-taller-cancelar-tarifas"
                onClick={handleCancelEditTarifas}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-[12.5px] font-bold cursor-pointer transition-all ${
                  isDark
                    ? 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                Cancelar
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                id="badge-tarifas-solo-lectura"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold ${
                  isDark
                    ? 'border-slate-700 bg-slate-800/80 text-slate-300'
                    : 'border-slate-300 bg-slate-100 text-slate-700'
                }`}
              >
                🔒 Solo lectura
              </span>
              <button
                type="button"
                id="btn-taller-editar-tarifas"
                onClick={handleStartEditTarifas}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-[12.5px] font-extrabold cursor-pointer transition-all active:scale-[0.98] ${
                  isDark
                    ? 'border-sky-400/50 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
                    : 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700 shadow-sm'
                }`}
              >
                ✏️ Editar Tarifas
              </button>
            </div>
          )
        }
        tone={accordionTone}
        className="mb-4 shadow-xl"
      >
        <div className="flex flex-col gap-4" data-tarifas-editing={tarifasEditing ? 'true' : 'false'}>
          {tarifasSavedBanner && (
            <div
              id="banner-tarifas-guardadas"
              role="status"
              className={`px-3.5 py-2.5 rounded-xl border text-[13px] font-extrabold flex items-center justify-between gap-2 ${
                isDark
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-800'
              }`}
            >
              <span>✅ Tarifas guardadas correctamente</span>
            </div>
          )}

          {!tarifasEditing && (
            <div
              id="banner-tarifas-bloqueadas"
              className={`px-3.5 py-2.5 rounded-xl border text-[12px] flex flex-wrap items-center justify-between gap-2 ${
                isDark
                  ? 'border-slate-700/80 bg-slate-900/70 text-slate-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              <span>
                🔒 Campos protegidos en <strong>solo lectura</strong> para evitar cambios accidentales al deslizar.
              </span>
              <button
                type="button"
                onClick={handleStartEditTarifas}
                className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-extrabold cursor-pointer ${
                  isDark
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                    : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                }`}
              >
                ✏️ Editar Tarifas
              </button>
            </div>
          )}

          <div className={`p-3.5 sm:p-4 ${subCardCls}`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="m-0 text-[15.5px] font-extrabold">Descuento del Distribuidor y Costos</h3>
                <p className={`m-0 text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Calcula el costo real de material y tu ganancia aproximada
                </p>
              </div>
              {!tarifasEditing && (
                <span className="text-[12px] font-bold opacity-75 shrink-0" aria-hidden="true">
                  🔒
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
              <div>
                <label
                  htmlFor="inp-desc-dist"
                  className={`block text-[12px] font-bold mb-1 ${
                    isDark ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  % Descuento Distribuidor
                </label>
                <input
                  id="inp-desc-dist"
                  type="number"
                  min={0}
                  max={80}
                  disabled={!tarifasEditing}
                  value={draftDescDistribuidorPct}
                  onChange={(e) =>
                    setDraftDescDistribuidorPct(Math.max(0, Math.min(80, Number(e.target.value) || 0)))
                  }
                  className={`w-full min-h-[44px] px-3 mono text-[14px] font-semibold ${inputCls} ${
                    !tarifasEditing ? 'opacity-70 cursor-not-allowed' : ''
                  }`}
                />
              </div>
              <div>
                <label
                  htmlFor="inp-precio-tramo"
                  className={`block text-[12px] font-bold mb-1 ${
                    isDark ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  Precio lista tramo 6.10 m ($ MXN)
                </label>
                <input
                  id="inp-precio-tramo"
                  type="number"
                  min={100}
                  step={50}
                  disabled={!tarifasEditing}
                  value={draftPrecioListaTramo}
                  onChange={(e) =>
                    setDraftPrecioListaTramo(Math.max(0, Number(e.target.value) || 0))
                  }
                  className={`w-full min-h-[44px] px-3 mono text-[14px] font-semibold ${inputCls} ${
                    !tarifasEditing ? 'opacity-70 cursor-not-allowed' : ''
                  }`}
                />
              </div>
              <div>
                <label
                  htmlFor="inp-utilidad-mano-obra"
                  className={`block text-[12px] font-bold mb-1 ${
                    isDark ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  % Utilidad / Mano de Obra
                </label>
                <input
                  id="inp-utilidad-mano-obra"
                  type="number"
                  min={0}
                  max={200}
                  step={5}
                  disabled={!tarifasEditing}
                  value={draftUtilidadManoObraPct}
                  onChange={(e) =>
                    setDraftUtilidadManoObraPct(Math.max(0, Math.min(200, Number(e.target.value) || 0)))
                  }
                  className={`w-full min-h-[44px] px-3 mono text-[14px] font-semibold ${inputCls} ${
                    !tarifasEditing ? 'opacity-70 cursor-not-allowed' : ''
                  }`}
                />
              </div>
            </div>
          </div>

          <div className={`p-3.5 sm:p-4 ${subCardCls}`}>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="m-0 text-[15.5px] font-extrabold">Tarifas Base por m² ($ MXN)</h3>
                <p className={`m-0 text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Se aplican automáticamente al elegir cada línea
                </p>
              </div>
              <button
                type="button"
                id="btn-taller-restablecer-tarifas"
                disabled={!tarifasEditing}
                onClick={() => setDraftTarifasBase({})}
                className={`px-2.5 py-1.5 rounded-lg border text-[12px] font-bold ${
                  !tarifasEditing ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                } ${
                  isDark
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                    : 'border-slate-200 text-blue-600 bg-white'
                }`}
              >
                Restablecer
              </button>
            </div>
            <div className="flex flex-col gap-2.5">
              {Object.values(LINEAS_CONFIG).map((l) => {
                const locked = l.pro && !proActive;
                const val = draftTarifasBase[l.id] ?? l.tarifaBaseDefault;
                return (
                  <div key={l.id} className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <strong className="block text-[13px]">
                        {l.nombre}{' '}
                        {locked && <span className="text-amber-500 text-[11px]">🔒 PRO</span>}
                      </strong>
                      <span className={`text-[11.5px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {l.desc}
                      </span>
                    </div>
                    <input
                      id={`inp-taller-tarifa-base-${l.id}`}
                      type="number"
                      min={0}
                      step={50}
                      value={val}
                      disabled={!tarifasEditing}
                      readOnly={locked}
                      onFocus={(e) => {
                        if (locked) {
                          e.target.blur();
                          onOpenPro();
                        }
                      }}
                      onChange={(e) => {
                        if (locked) return;
                        setDraftTarifasBase((prev) => ({
                          ...prev,
                          [l.id]: Math.max(0, Number(e.target.value) || 0),
                        }));
                      }}
                      className={`w-[120px] min-h-[40px] px-2.5 text-right mono text-[14px] font-bold ${inputCls} ${
                        !tarifasEditing ? 'opacity-70 cursor-not-allowed' : ''
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div
            id="card-taller-tarifas-vidrio"
            className={`p-3.5 sm:p-4 flex flex-col gap-3 ${subCardCls}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="m-0 text-[15px] font-extrabold">
                  Tarifas de Vidrio por m² ($ MXN)
                </h3>
                <p className={`m-0 text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Tarifa por m² de cristal sincronizada con el cotizador y el selector público (?cot=...).
                </p>
              </div>
              <button
                type="button"
                id="btn-taller-restablecer-vidrios"
                disabled={!tarifasEditing}
                onClick={() => {
                  setDraftRellenoPreciosM2((prev) => {
                    const next = { ...prev };
                    for (const item of TALLER_VIDRIO_TARIFAS_ITEMS) {
                      for (const k of item.syncKeys) {
                        delete next[k];
                      }
                    }
                    return next;
                  });
                }}
                className={`px-2.5 py-1.5 rounded-lg border text-[11.5px] font-bold inline-flex items-center gap-1 ${
                  !tarifasEditing ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                } ${
                  isDark
                    ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Restablecer
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {TALLER_VIDRIO_TARIFAS_ITEMS.map((item) => {
                const val = getTallerVidrioTarifaM2(item, draftRellenoPreciosM2);
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border ${
                      isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200/80 bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-4 h-4 rounded-md border border-slate-400/70 shrink-0"
                        style={{ backgroundColor: item.swatch }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <label
                          htmlFor={`inp-taller-vidrio-${item.id}`}
                          className="block text-[13px] font-bold truncate cursor-pointer"
                        >
                          {item.nombre}
                        </label>
                        <span className={`block text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          {item.desc}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className={`text-[12px] font-bold mono ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>$</span>
                      <input
                        id={`inp-taller-vidrio-${item.id}`}
                        type="number"
                        min={0}
                        step={10}
                        disabled={!tarifasEditing}
                        aria-label={`Tarifa por m² de ${item.nombre}`}
                        value={val}
                        onChange={(e) => {
                          const nextVal = Math.max(0, Number(e.target.value) || 0);
                          setDraftRellenoPreciosM2((prev) => {
                            const nextPrices = { ...prev };
                            for (const k of item.syncKeys) {
                              nextPrices[k] = nextVal;
                            }
                            return nextPrices;
                          });
                        }}
                        className={`w-[96px] min-h-[38px] px-2 text-right mono text-[13.5px] font-bold ${inputCls} ${
                          !tarifasEditing ? 'opacity-70 cursor-not-allowed' : ''
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            id="card-taller-ajuste-color-perfil"
            className={`p-3.5 sm:p-4 flex flex-col gap-3 ${subCardCls}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="m-0 text-[15px] font-extrabold">
                  Ajuste por Color de Perfil (%)
                </h3>
                <p className={`m-0 text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Porcentaje adicional sobre el perfil sincronizado con el cotizador y el selector público (?cot=...).
                </p>
              </div>
              <button
                type="button"
                id="btn-taller-restablecer-colores"
                disabled={!tarifasEditing}
                onClick={() => {
                  setDraftAjustesColorPerfilPct({});
                  setDraftPreciosPorAcabado((prev) => {
                    const nextAcabados = { ...prev };
                    for (const item of TALLER_COLOR_PERFIL_AJUSTE_ITEMS) {
                      delete nextAcabados[item.id];
                    }
                    return nextAcabados;
                  });
                }}
                className={`px-2.5 py-1.5 rounded-lg border text-[11.5px] font-bold inline-flex items-center gap-1 ${
                  !tarifasEditing ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                } ${
                  isDark
                    ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Restablecer
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {TALLER_COLOR_PERFIL_AJUSTE_ITEMS.map((item) => {
                const pctVal = getAjusteColorPerfilPct(item.id, draftAjustesColorPerfilPct);
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border ${
                      isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200/80 bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-4 h-4 rounded-md border border-slate-400/70 shrink-0"
                        style={{ backgroundColor: item.swatch }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <label
                          htmlFor={`inp-taller-color-pct-${item.id}`}
                          className="block text-[13px] font-bold truncate cursor-pointer"
                        >
                          {item.nombre}
                        </label>
                        <span className={`block text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          {item.desc}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        id={`inp-taller-color-pct-${item.id}`}
                        type="number"
                        min={0}
                        max={200}
                        step={1}
                        disabled={!tarifasEditing}
                        aria-label={`Ajuste porcentual sobre perfil para ${item.nombre}`}
                        value={pctVal}
                        onChange={(e) => {
                          const nextPct = Math.max(0, Math.min(200, Number(e.target.value) || 0));
                          const colorKey: ColorPerfilAjusteId = item.id;
                          const syncedTramo = Math.max(
                            10,
                            Math.round((draftPrecioListaTramo || 920) * (1 + nextPct / 100))
                          );
                          setDraftAjustesColorPerfilPct((prev) => ({
                            ...prev,
                            [colorKey]: nextPct,
                          }));
                          setDraftPreciosPorAcabado((prev) => ({
                            ...prev,
                            [colorKey]: syncedTramo,
                          }));
                        }}
                        className={`w-[74px] min-h-[38px] px-2 text-right mono text-[13.5px] font-bold ${inputCls} ${
                          !tarifasEditing ? 'opacity-70 cursor-not-allowed' : ''
                        }`}
                      />
                      <span className={`text-[12px] font-bold mono ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {tarifasEditing && (
            <div
              id="bar-taller-guardar-tarifas-bottom"
              className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                isDark
                  ? 'border-emerald-500/40 bg-emerald-950/30'
                  : 'border-emerald-200 bg-emerald-50/70'
              }`}
            >
              <span className={`text-[12px] font-bold ${isDark ? 'text-emerald-200' : 'text-emerald-900'}`}>
                Aplica y guarda tus cambios en este dispositivo y en tu perfil en la nube.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  id="btn-taller-cancelar-tarifas-bottom"
                  onClick={handleCancelEditTarifas}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-[13px] font-bold cursor-pointer ${
                    isDark
                      ? 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  id="btn-taller-guardar-tarifas-bottom"
                  onClick={handleSaveTarifas}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white text-[13px] font-extrabold shadow-md shadow-emerald-900/25 cursor-pointer transition-all"
                >
                  💾 Guardar Tarifas
                </button>
              </div>
            </div>
          )}

          <div
            id="card-taller-catalogo-herrajes"
            className={`p-3.5 sm:p-4 flex flex-col gap-3 ${subCardCls}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="m-0 text-[15px] font-extrabold">
                  Catálogo de Herrajes e Insumos (Precios editables)
                </h3>
                <p className={`m-0 text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Incluye Selladores Acrílicos / Silicón (Blanco y Negro) y Remaches Pop 46 / 56 (Blanco y Negro). Sincronizado con Mi Inventario y el Cotizador.
                </p>
              </div>
              <button
                type="button"
                id="btn-taller-herrajes-toggle-all"
                onClick={() => setShowAllHerrajesCat((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11.5px] font-bold cursor-pointer ${
                  isDark
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                    : 'border-slate-300 bg-white text-blue-700 hover:bg-slate-50'
                }`}
              >
                {showAllHerrajesCat
                  ? 'Mostrar destacados'
                  : `Ver todo (${HERRAJES_INVENTARIO_CATALOGO.length})`}
              </button>
            </div>

            <input
              id="inp-taller-herrajes-search"
              type="search"
              value={herrajeCatSearch}
              onChange={(e) => setHerrajeCatSearch(e.target.value)}
              placeholder="Buscar insumo o herraje (ej. Sellador, Remache Pop 46, Remache Pop 56, Carretilla...)"
              className={`w-full min-h-[38px] px-3 text-[12.5px] font-semibold ${inputCls}`}
            />

            <div className="flex flex-col gap-2 max-h-[340px] overflow-y-auto pr-1">
              {filteredHerrajesCatalog.map((item) => {
                const priceVal = getHerrajeCatalogPrice(item, draftHerrajesPrecios);
                return (
                  <div
                    key={item.id}
                    data-taller-herraje-id={item.id}
                    className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border ${
                      isDark
                        ? 'bg-[#0f1628] border-slate-700/70'
                        : 'bg-slate-50/80 border-slate-200'
                    }`}
                  >
                    <div className="min-w-0 flex-1 basis-[180px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-[12.5px] font-extrabold">{item.nombre}</strong>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                            isDark
                              ? 'bg-slate-800 border-slate-600 text-slate-300'
                              : 'bg-white border-slate-300 text-slate-600'
                          }`}
                        >
                          {item.unidad}
                        </span>
                        {item.color && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                              isDark
                                ? 'bg-sky-950/60 border-sky-500/40 text-sky-200'
                                : 'bg-blue-50 border-blue-200 text-blue-800'
                            }`}
                          >
                            {item.color}
                          </span>
                        )}
                      </div>
                      {item.descripcion && (
                        <p
                          className={`m-0 mt-0.5 text-[11px] leading-snug ${
                            isDark ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          {item.descripcion}
                        </p>
                      )}
                    </div>
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      <span className={`text-[11.5px] font-bold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        $
                      </span>
                      <input
                        id={`inp-taller-herraje-price-${item.id}`}
                        type="number"
                        min={0}
                        step={1}
                        disabled={!tarifasEditing}
                        aria-label={`Precio de ${item.nombre}`}
                        value={priceVal}
                        onChange={(e) => {
                          const nextPrice = Math.max(0, Number(e.target.value) || 0);
                          setDraftHerrajesPrecios((prev) => ({
                            ...prev,
                            [item.id]: nextPrice,
                          }));
                        }}
                        className={`w-[88px] min-h-[36px] px-2 text-right mono text-[13px] font-bold ${inputCls} ${
                          !tarifasEditing ? 'opacity-70 cursor-not-allowed' : ''
                        }`}
                      />
                      <span className={`text-[10.5px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        /{item.unidad}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            id="card-taller-stock-minimo"
            className={`p-3.5 sm:p-4 flex flex-col gap-3 ${subCardCls}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="m-0 text-[15px] font-extrabold">
                  Alerta de Stock Mínimo (Opcional / Piezas Frecuentes)
                </h3>
                <p className={`m-0 text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  En <strong>0</strong> (recomendado) las alertas globales quedan desactivadas y solo avisa en los perfiles y herrajes que tú elijas en Mi Inventario.
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  id="btn-taller-stock-min-dec"
                  aria-label="Disminuir nivel mínimo global de stock de perfiles"
                  onClick={() =>
                    onUpdateTaller({
                      stockMinimoPerfiles: sanitizeInventoryMinThreshold(
                        Math.max(0, stockMinimoPerfiles - 1)
                      ),
                    })
                  }
                  className={`w-9 h-9 rounded-lg border font-extrabold text-[15px] cursor-pointer ${
                    isDark
                      ? 'border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  −
                </button>
                <input
                  id="inp-taller-stock-minimo"
                  type="number"
                  min={0}
                  max={999}
                  step={1}
                  aria-label="Nivel mínimo global opcional de stock (0 = desactivado)"
                  value={stockMinimoPerfiles}
                  onChange={(e) =>
                    onUpdateTaller({
                      stockMinimoPerfiles: sanitizeInventoryMinThreshold(Number(e.target.value) || 0),
                    })
                  }
                  className={`w-[74px] min-h-[38px] px-2 text-center mono text-[14px] font-extrabold ${inputCls}`}
                />
                <button
                  type="button"
                  id="btn-taller-stock-min-inc"
                  aria-label="Aumentar nivel mínimo global de stock de perfiles"
                  onClick={() =>
                    onUpdateTaller({
                      stockMinimoPerfiles: sanitizeInventoryMinThreshold(stockMinimoPerfiles + 1),
                    })
                  }
                  className={`w-9 h-9 rounded-lg border font-extrabold text-[15px] cursor-pointer ${
                    isDark
                      ? 'border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  +
                </button>
                <span className={`text-[12px] font-bold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {stockMinimoPerfiles === 0 ? 'solo elegidas' : 'pzas'}
                </span>
              </div>
            </div>

            {lowStockPerfiles.length > 0 ? (
              <div
                id="taller-low-stock-alert"
                role="alert"
                className={`p-3 rounded-xl border flex flex-col gap-2 ${
                  isDark
                    ? 'bg-red-950/45 border-red-500/60 text-red-100'
                    : 'bg-red-50 border-red-300 text-red-900'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[12.5px] font-extrabold">
                    <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" aria-hidden="true" />
                    <span>
                      ⚠️ {lowStockPerfiles.length}{' '}
                      {lowStockPerfiles.length === 1
                        ? 'pieza seleccionada está'
                        : 'piezas seleccionadas están'}{' '}
                      por debajo de su stock mínimo
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onEntrarInventario}
                    className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11.5px] font-extrabold cursor-pointer"
                  >
                    Revisar bodega
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {lowStockPerfiles.slice(0, 5).map((item) => (
                    <span
                      key={item.itemKey}
                      className={`mono text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                        isDark
                          ? 'bg-red-900/50 border-red-500/50 text-red-100'
                          : 'bg-white border-red-300 text-red-800'
                      }`}
                    >
                      {item.frecuente ? '★ ' : ''}
                      {item.nombre} ({item.subtitulo}): {item.cantidad}/{item.threshold}
                    </span>
                  ))}
                  {lowStockPerfiles.length > 5 && (
                    <span className="mono text-[11px] font-bold opacity-85">
                      +{lowStockPerfiles.length - 5} más
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div
                className={`text-[11.5px] font-semibold px-2.5 py-1.5 rounded-lg border ${
                  isDark
                    ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                {stockMinimoPerfiles === 0
                  ? '✓ Alertas globales desactivadas (0). Activa stock mínimo únicamente en las piezas frecuentes que elijas en Mi Inventario.'
                  : `✓ Sin alertas de stock bajo (umbral global configurado: ${stockMinimoPerfiles} pzas).`}
              </div>
            )}
          </div>

          <div className={`p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 ${subCardCls}`}>
            <div>
              <h3 className="m-0 text-[15px] font-extrabold">
                Mi Inventario de Taller{' '}
                {!proActive && <span className="text-amber-500 text-[12px]">🔒 PRO</span>}
              </h3>
              <p className={`m-0 text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Registra tus tramos de 6.10 m en bodega para saber qué pedir
              </p>
            </div>
            <button
              type="button"
              onClick={onEntrarInventario}
              className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-[13px] cursor-pointer"
            >
              Abrir Mi Inventario de Taller
            </button>
          </div>
        </div>
      </CollapsibleAccordion>

      {/* 4. Descuentos de Corte y Optimizador 6.10 m */}
      <CollapsibleAccordion
        id="acc-taller-descuentos"
        title="🎛️ Descuentos de Corte y Optimizador 6.10 m"
        summary="Calibra descuentos por extrusor, despunte (2.5 cm), disco (0.4 cm) y sobrante usable (60 cm)"
        open={descuentosOpen}
        onToggle={() => setDescuentosOpen((v) => !v)}
        tone={accordionTone}
        className="mb-4 shadow-xl"
      >
        <div id="card-taller-ajuste-fino" className="flex flex-col gap-4">
          <div
            className={`p-3.5 rounded-xl border ${
              isDark ? 'bg-sky-950/30 border-sky-500/35' : 'bg-blue-50/70 border-blue-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <strong
                className={`text-[13.5px] font-extrabold ${
                  isDark ? 'text-sky-200' : 'text-blue-950'
                }`}
              >
                Parámetros de optimización de barra 6.10 m
              </strong>
              <button
                type="button"
                onClick={() => {
                  onUpdateTaller({ optimizador: { ...DEFAULT_OPTIMIZADOR_CONFIG } });
                  onShowToast('Parámetros del optimizador 6.10 m restablecidos', true);
                }}
                className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                  isDark
                    ? 'border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                    : 'border-blue-300 bg-white text-blue-700'
                }`}
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Restablecer 6.10 m
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label
                  htmlFor="inp-opt-largo"
                  className={`block text-[11px] font-bold mb-1 ${
                    isDark ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  Largo barra (cm)
                </label>
                <input
                  id="inp-opt-largo"
                  type="number"
                  min={100}
                  max={800}
                  step={1}
                  value={optResolved.largoBarraCm}
                  onChange={(e) => handleUpdateOptField('largoBarraCm', e.target.value)}
                  className={`w-full min-h-[38px] px-2.5 mono text-[13px] font-bold ${inputCls}`}
                />
              </div>
              <div>
                <label
                  htmlFor="inp-opt-despunte"
                  className={`block text-[11px] font-bold mb-1 ${
                    isDark ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  Despunte x punta (cm)
                </label>
                <input
                  id="inp-opt-despunte"
                  type="number"
                  min={0}
                  max={20}
                  step={0.5}
                  value={optResolved.despuntePorExtremoCm}
                  onChange={(e) => handleUpdateOptField('despuntePorExtremoCm', e.target.value)}
                  className={`w-full min-h-[38px] px-2.5 mono text-[13px] font-bold ${inputCls}`}
                />
              </div>
              <div>
                <label
                  htmlFor="inp-opt-kerf"
                  className={`block text-[11px] font-bold mb-1 ${
                    isDark ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  Grosor disco / kerf (cm)
                </label>
                <input
                  id="inp-opt-kerf"
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={optResolved.kerfCm}
                  onChange={(e) => handleUpdateOptField('kerfCm', e.target.value)}
                  className={`w-full min-h-[38px] px-2.5 mono text-[13px] font-bold ${inputCls}`}
                />
              </div>
              <div>
                <label
                  htmlFor="inp-opt-umbral"
                  className={`block text-[11px] font-bold mb-1 ${
                    isDark ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  Sobrante usable (cm)
                </label>
                <input
                  id="inp-opt-umbral"
                  type="number"
                  min={10}
                  max={250}
                  step={5}
                  value={optResolved.umbralSobranteUsableCm}
                  onChange={(e) => handleUpdateOptField('umbralSobranteUsableCm', e.target.value)}
                  className={`w-full min-h-[38px] px-2.5 mono text-[13px] font-bold ${inputCls}`}
                />
              </div>
            </div>

            <div
              className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] ${
                isDark ? 'text-slate-300' : 'text-slate-700'
              }`}
            >
              <span className={`mono font-bold ${isDark ? 'text-sky-300' : 'text-blue-900'}`}>
                Largo útil por barra:{' '}
                {(optResolved.largoBarraCm - 2 * optResolved.despuntePorExtremoCm).toFixed(1)} cm
              </span>
              <label className="inline-flex items-center gap-2 cursor-pointer font-bold">
                <input
                  type="checkbox"
                  checked={Boolean(taller.ivaPorDefecto)}
                  onChange={(e) => onUpdateTaller({ ivaPorDefecto: e.target.checked })}
                />
                Incluir IVA (16%) por defecto en nuevas cotizaciones
              </label>
            </div>
          </div>

          <div
            id="card-taller-tolerancias-linea"
            className={`p-3.5 rounded-xl border ${
              isDark ? 'bg-indigo-950/30 border-indigo-500/35' : 'bg-indigo-50/70 border-indigo-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div>
                <strong
                  className={`block text-[13.5px] font-extrabold ${
                    isDark ? 'text-indigo-200' : 'text-indigo-950'
                  }`}
                >
                  📏 Tolerancias predeterminadas de corte por tipo de línea (cm)
                </strong>
                <span className={`text-[11.5px] ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  Se aplican automáticamente al crear nuevas cotizaciones o cambiar de línea (2&quot;, 3&quot;, Europea, Puertas, etc.).
                </span>
              </div>
              <button
                type="button"
                id="btn-reset-tol-linea"
                onClick={handleResetTolLinea}
                disabled={!tolLineaHasCustom}
                className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  isDark
                    ? 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25'
                    : 'border-indigo-300 bg-white text-indigo-700'
                }`}
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Restablecer línea
              </button>
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-2">
              <label
                htmlFor="sel-taller-tol-linea"
                className={`text-[11.5px] font-bold ${isDark ? 'text-slate-200' : 'text-slate-700'}`}
              >
                Tipo de línea:
              </label>
              <select
                id="sel-taller-tol-linea"
                value={tolLineaSelected}
                onChange={(e) => setTolLineaSelected(e.target.value as LineaId)}
                className={`min-h-[38px] px-2.5 text-[12.5px] font-bold flex-1 min-w-[200px] ${inputCls}`}
              >
                {Object.values(LINEAS_CONFIG).map((l) => {
                  const hasCustom = Boolean(taller.toleranciasPorLinea?.[l.id]);
                  return (
                    <option key={l.id} value={l.id}>
                      {l.nombre} {hasCustom ? '★ (Personalizada)' : '(Fábrica)'}
                    </option>
                  );
                })}
              </select>
              {tolLineaHasCustom && (
                <span
                  data-tol-custom-badge={tolLineaSelected}
                  className={`px-2 py-0.5 rounded-md border text-[10.5px] font-extrabold ${
                    isDark
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                      : 'bg-emerald-100 border-emerald-400 text-emerald-950'
                  }`}
                >
                  Personalizada activa
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {(
                [
                  { key: 'marcoH', label: 'Marco H (cm)', id: 'inp-tol-marcoH' },
                  { key: 'hojaV', label: 'Hoja V (cm)', id: 'inp-tol-hojaV' },
                  { key: 'hojaH', label: 'Hoja H total (cm)', id: 'inp-tol-hojaH' },
                  { key: 'vidAncho', label: 'Vidrio Ancho', id: 'inp-tol-vidAncho' },
                  { key: 'vidAlto', label: 'Vidrio Alto', id: 'inp-tol-vidAlto' },
                ] as const
              ).map((field) => (
                <div key={field.key}>
                  <label
                    htmlFor={field.id}
                    className={`block text-[10.5px] font-bold mb-1 ${
                      isDark ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {field.label}
                  </label>
                  <input
                    id={field.id}
                    type="number"
                    min={0}
                    max={80}
                    step={0.1}
                    value={tolLineaActual[field.key]}
                    onChange={(e) => handleUpdateTolLineaField(field.key, e.target.value)}
                    className={`w-full min-h-[38px] px-2 mono text-[13px] font-bold ${inputCls}`}
                  />
                  <span
                    className={`block mt-0.5 text-[10px] mono ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    Fábrica: {tolLineaFactory[field.key]}
                  </span>
                </div>
              ))}
            </div>
            <p
              className={`mt-2 mb-0 text-[10.5px] mono ${
                isDark ? 'text-slate-400' : 'text-slate-600'
              }`}
            >
              Fórmula Zoclo corredizo: (Ancho total - Hoja H) / hojas · Ej. 2 hojas: (100 - 18) / 2 = 41 cm · Cabezal y Riel llevan exactamente la misma medida.
            </p>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <strong className="text-[13.5px] font-extrabold">
                Descuentos estándar de corte en taller (cm)
              </strong>
              <button
                type="button"
                id="btn-reset-ajuste-fino"
                onClick={() => {
                  onUpdateTaller({ ajusteDescuentos: { ...DEFAULT_AJUSTE_DESCUENTOS } });
                  onShowToast('Descuentos de taller restablecidos a valores de fábrica', true);
                }}
                className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                  isDark
                    ? 'border-slate-700 bg-[#161e31] hover:bg-[#1e2942] text-slate-200'
                    : 'border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700'
                }`}
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Restablecer valores de fábrica
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {AJUSTE_FIELDS.map((f) => (
                <div
                  key={f.key}
                  className={`p-2.5 flex items-center justify-between gap-2 ${subCardCls}`}
                >
                  <div className="min-w-0">
                    <span
                      className={`block text-[10px] font-extrabold uppercase tracking-wide ${
                        isDark ? 'text-sky-400' : 'text-blue-700'
                      }`}
                    >
                      {f.group}
                    </span>
                    <span className="block text-[12px] font-bold truncate">{f.label}</span>
                    <span
                      className={`block text-[10.5px] mono ${
                        isDark ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      {f.hint}
                    </span>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    step={0.1}
                    aria-label={`${f.group} ${f.label}`}
                    value={ajusteResolved[f.key]}
                    onChange={(e) => handleUpdateAjusteField(f.key, e.target.value)}
                    className={`w-[74px] min-h-[36px] px-2 text-right mono text-[13px] font-bold shrink-0 ${inputCls}`}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </CollapsibleAccordion>

      {/* 5. Mis Fórmulas de Corte */}
      <CollapsibleAccordion
        id="acc-taller-formulas"
        title="📐 Mis Fórmulas de Corte"
        summary={
          formulas.length > 0
            ? `${formulas.length} fórmula(s) guardada(s) · Edita nombre, línea y tolerancias sin borrarlas`
            : 'Guarda tus propios descuentos de corte por marca o sistema'
        }
        open={formulasOpen}
        onToggle={() => setFormulasOpen((v) => !v)}
        tone={accordionTone}
        className="mb-4 shadow-xl"
        rightAction={
          <button
            type="button"
            id="btn-taller-nueva-formula"
            onClick={onOpenFormulaModal}
            className="min-h-[34px] px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold cursor-pointer"
          >
            + Nueva Fórmula
          </button>
        }
      >
        {formulas.length === 0 ? (
          <p
            className={`text-[12.5px] p-3.5 text-center border border-dashed rounded-xl m-0 ${
              isDark ? 'text-slate-400 border-slate-600/50' : 'text-slate-500 border-slate-300'
            }`}
          >
            Aún no guardas fórmulas personalizadas. Modifica los descuentos en Ventanas o Puertas o
            usa <strong>+ Nueva Fórmula</strong>.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {formulas.map((f) => (
              <div
                key={f.id}
                className={`p-3 flex items-center justify-between gap-2 ${subCardCls}`}
              >
                <div className="min-w-0">
                  <strong className="block text-[13.5px] truncate">{f.nombre}</strong>
                  <span className={`text-[11.5px] mono ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {LINEAS_CONFIG[f.linea]?.nombre} · MH:-{f.tolerancias.marcoH} HV:-
                    {f.tolerancias.hojaV} HH:-{f.tolerancias.hojaH}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onEditarFormula && (
                    <button
                      type="button"
                      id={`btn-editar-formula-${f.id}`}
                      onClick={() => onEditarFormula(f)}
                      title={`Editar fórmula ${f.nombre}`}
                      aria-label={`Editar fórmula ${f.nombre}`}
                      className={`px-2.5 py-1.5 rounded-lg border text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                        isDark
                          ? 'border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300'
                          : 'border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700'
                      }`}
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Editar</span>
                    </button>
                  )}
                  <button
                    type="button"
                    id={`btn-eliminar-formula-${f.id}`}
                    onClick={() => onEliminarFormula(f.id)}
                    title={`Eliminar fórmula ${f.nombre}`}
                    aria-label={`Eliminar fórmula ${f.nombre}`}
                    className={`px-2 py-1.5 rounded-lg border text-[12px] font-bold inline-flex items-center justify-center cursor-pointer transition-colors ${
                      isDark
                        ? 'border-red-500/40 bg-red-950/40 hover:bg-red-950/60 text-red-300'
                        : 'border-red-200 bg-white hover:bg-red-50 text-red-600'
                    }`}
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CollapsibleAccordion>

      {/* 6. Historial de Cálculos Recientes */}
      <CollapsibleAccordion
        id="acc-taller-historial"
        title="🗂️ Historial de Cálculos Recientes"
        summary={`Guardado en este equipo (${historial.length})`}
        open={historialOpen}
        onToggle={() => setHistorialOpen((v) => !v)}
        tone={accordionTone}
        className="mb-4 shadow-xl"
        rightAction={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              id="btn-exportar-historial-pdf"
              disabled={historial.length === 0}
              onClick={() => {
                void import('../utils/pdfExport')
                  .then(({ generarPdfHistorialCotizaciones }) =>
                    generarPdfHistorialCotizaciones(historial, taller)
                  )
                  .then((ok) => {
                    if (ok) onShowToast('Historial de cotizaciones exportado a PDF', true);
                    else onShowToast('Aún no tienes cotizaciones guardadas para exportar');
                  });
              }}
              className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-bold inline-flex items-center gap-1 transition-colors ${
                historial.length === 0
                  ? 'border border-slate-500/40 bg-slate-700/40 text-slate-400 cursor-not-allowed'
                  : 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer shadow-xs'
              }`}
            >
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              PDF
            </button>
            {onOpenReminders && (
              <button
                type="button"
                id="btn-taller-open-reminders"
                onClick={onOpenReminders}
                className={`px-2.5 py-1.5 rounded-lg border text-[11.5px] font-extrabold cursor-pointer ${
                  isDark
                    ? 'border-blue-400/50 bg-blue-500/15 hover:bg-blue-500/25 text-blue-300'
                    : 'border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700'
                }`}
              >
                🔔{pendingRemindersCount > 0 ? ` (${pendingRemindersCount})` : ''}
              </button>
            )}
            {historial.length > 0 && (
              <button
                type="button"
                onClick={onLimpiarHistorial}
                className={`px-2.5 py-1.5 rounded-lg border text-[11.5px] font-bold cursor-pointer ${
                  isDark
                    ? 'border-slate-600/60 text-slate-300 hover:bg-slate-800'
                    : 'border-slate-300 text-slate-600 hover:bg-slate-100'
                }`}
              >
                Limpiar
              </button>
            )}
          </div>
        }
      >
        {historial.length === 0 ? (
          <p
            className={`text-[12.5px] p-4 text-center border border-dashed rounded-xl m-0 ${
              isDark ? 'text-slate-400 border-slate-600/50' : 'text-slate-500 border-slate-300'
            }`}
          >
            Aún no tienes cálculos o cotizaciones guardadas.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {historial.map((h) => (
              <div
                key={h.id}
                className={`p-3 flex flex-wrap items-center justify-between gap-2 ${subCardCls}`}
              >
                <div className="min-w-0 flex-1">
                  <strong className="block text-[13.5px] truncate">{h.referencia}</strong>
                  <span className={`text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {LINEAS_CONFIG[h.linea]?.nombre} · {h.anchoCm}×{h.altoCm} cm ·{' '}
                    {COLORES_CONFIG[h.color]?.corto} · {h.fecha}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <strong className={`mono ${isDark ? 'text-sky-400' : 'text-blue-700'}`}>
                    {formatMXN(h.total)}
                  </strong>
                  {onScheduleHistorialReminder && (
                    <button
                      type="button"
                      onClick={() => onScheduleHistorialReminder(h)}
                      className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-bold cursor-pointer ${
                        isDark
                          ? 'border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300'
                          : 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800'
                      }`}
                      title="Programar recordatorio de seguimiento en 24 h"
                    >
                      🔔 Recordar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onEliminarHistorial(h.id)}
                    aria-label={`Eliminar cálculo ${h.referencia}`}
                    className={`px-2 py-1 rounded-lg border text-[12px] font-bold cursor-pointer ${
                      isDark
                        ? 'border-red-500/40 bg-red-950/30 text-red-400'
                        : 'border-red-200 bg-white text-red-600'
                    }`}
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CollapsibleAccordion>

      {/* Modal Precios de Referencia */}
      {refPricesOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="modal-reference-prices"
            className="fixed inset-0 z-[9990] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ref-prices-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setRefPricesOpen(false);
            }}
          >
            <div
              className={`w-full max-w-2xl max-h-[90vh] flex flex-col border rounded-2xl shadow-2xl overflow-hidden my-auto ${
                isDark
                  ? 'bg-[#121722] text-slate-100 border-slate-700'
                  : 'bg-white text-slate-900 border-slate-300'
              }`}
            >
              <div
                className={`px-4 sm:px-5 py-3.5 border-b flex items-start justify-between gap-3 ${
                  isDark ? 'bg-[#181f2e] border-slate-700' : 'border-slate-200'
                }`}
              >
                <div>
                  <span
                    className={`inline-block px-2 py-0.5 rounded-md border text-[10.5px] font-extrabold mb-1 ${
                      isDark
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}
                  >
                    {activeRefPrices.updatedLabel || 'Actualizado esta semana'}
                  </span>
                  <h2 id="ref-prices-title" className="m-0 text-[17px] font-extrabold">
                    Precios de Referencia de Mercado (MXN)
                  </h2>
                  <p className={`m-0 text-[11.5px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {activeRefPrices.nota ||
                      'Valores promedio orientativos en México. Verifica siempre con tu distribuidor local.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRefPricesOpen(false)}
                  aria-label="Cerrar tabla de precios de referencia"
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer shrink-0 ${
                    isDark
                      ? 'border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600'
                  }`}
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="p-4 overflow-y-auto flex-1">
                <div
                  className={`overflow-x-auto border rounded-xl ${
                    isDark ? 'border-slate-700' : 'border-slate-200'
                  }`}
                >
                  <table className="w-full border-collapse text-[12px] min-w-[440px]">
                    <thead>
                      <tr
                        className={`border-b ${
                          isDark
                            ? 'bg-[#182030] border-slate-700 text-slate-300'
                            : 'bg-slate-100 border-slate-200 text-slate-700'
                        }`}
                      >
                        <th className="p-2.5 text-left">Material / Concepto</th>
                        <th className="p-2.5 text-right">Tu Precio Actual</th>
                        <th className="p-2.5 text-right">Referencia Sugerida</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeRefPrices.items.map((item) => {
                        const currentVal = getCurrentPriceForRefItem(item);
                        const diff = item.precioSugerido - currentVal;
                        return (
                          <tr
                            key={item.id}
                            className={`border-b last:border-b-0 ${
                              isDark ? 'border-slate-800' : 'border-slate-100'
                            }`}
                          >
                            <td className="p-2.5">
                              <strong className="block">{item.nombre}</strong>
                              <span
                                className={`text-[10.5px] uppercase font-bold ${
                                  isDark ? 'text-slate-400' : 'text-slate-500'
                                }`}
                              >
                                {item.categoria} · por {item.unidad}
                              </span>
                            </td>
                            <td className="p-2.5 text-right mono font-bold">
                              {formatMXN(currentVal)}
                            </td>
                            <td className="p-2.5 text-right mono">
                              <strong className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>
                                {formatMXN(item.precioSugerido)}
                              </strong>
                              {diff !== 0 && (
                                <span
                                  className={`block text-[10px] font-bold ${
                                    diff > 0
                                      ? isDark
                                        ? 'text-amber-400'
                                        : 'text-amber-700'
                                      : isDark
                                        ? 'text-sky-400'
                                        : 'text-blue-700'
                                  }`}
                                >
                                  {diff > 0 ? `+${formatMXN(diff)}` : formatMXN(diff)}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p
                  className={`m-0 mt-3 text-[11px] border rounded-xl p-2.5 ${
                    isDark
                      ? 'text-amber-200 bg-amber-950/35 border-amber-500/40'
                      : 'text-amber-800 bg-amber-50 border-amber-200'
                  }`}
                >
                  ⚠️ Aviso: Estos precios son una referencia orientativa semanal y no representan una
                  cotización oficial de proveedores.
                </p>
              </div>

              <div
                className={`px-4 sm:px-5 py-3 border-t flex flex-wrap items-center justify-end gap-2 ${
                  isDark ? 'border-slate-700 bg-[#181f2e]' : 'border-slate-200 bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setRefPricesOpen(false)}
                  className={`min-h-[42px] px-4 rounded-xl border text-[13px] font-bold cursor-pointer ${
                    isDark
                      ? 'border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200'
                      : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  Mantener mis precios
                </button>
                <button
                  type="button"
                  id="btn-apply-all-ref-prices"
                  onClick={handleApplyAllRefPrices}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-extrabold cursor-pointer"
                >
                  Aplicar todos los sugeridos
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 6.5 Tarjeta de Publicidad del Taller (Acordeón cerrado por defecto) */}
      <CollapsibleAccordion
        id="acc-taller-publicidad"
        title="📣 Publicidad y Tarjeta Digital de Mi Taller"
        summary="Crea y comparte la tarjeta promocional de tu taller con logo, teléfono y WhatsApp"
        open={publicidadOpen}
        onToggle={() => setPublicidadOpen((v) => !v)}
        tone={accordionTone}
        className="mt-4 shadow-xl"
      >
        <PublicidadTallerCard taller={taller} onShowToast={onShowToast} />
      </CollapsibleAccordion>

      {/* 6.7 Acceso rápido a Bolsa de Materiales entre Colegas */}
      {onEntrarBolsa && (
        <CollapsibleAccordion
          id="acc-taller-bolsa-materiales"
          title="🤝 Bolsa de Materiales (Compra / Venta entre Colegas)"
          summary={
            taller.estado
              ? `Publica sobrantes o busca perfiles, herrajes y vidrio en ${taller.estado} y Todo México`
              : 'Publica sobrantes o busca perfiles, herrajes y vidrio con talleres de tu Estado'
          }
          open={bolsaOpen}
          onToggle={() => setBolsaOpen((v) => !v)}
          tone={accordionTone}
          className="mt-4 shadow-xl"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className={`m-0 text-[12.5px] leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              Vende tramos sobrantes, lotes de herrajes o vidrio que tengas en bodega y encuentra material urgente con colegas alumineros de tu estado sin comisiones.
            </p>
            <button
              type="button"
              id="btn-taller-abrir-bolsa"
              onClick={onEntrarBolsa}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[13px] whitespace-nowrap cursor-pointer shrink-0"
            >
              Abrir Bolsa de Materiales →
            </button>
          </div>
        </CollapsibleAccordion>
      )}

      {/* 7. Respaldar / Restaurar datos (Nube automática + archivo .json) */}
      <CollapsibleAccordion
        id="acc-taller-respaldo"
        title="💾 Respaldar / Restaurar datos"
        summary={
          syncMeta?.lastSyncedAt
            ? `Último respaldo: ${new Date(syncMeta.lastSyncedAt).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}`
            : 'Protege precios, cotizaciones, abonos, firmas, inventario y sobrantes al cambiar de celular'
        }
        open={respaldoOpen}
        onToggle={() => setRespaldoOpen((v) => !v)}
        tone={accordionTone}
        className="mt-4 shadow-xl"
      >
        <div id="card-taller-backup-json" className="space-y-3">
          <div
            className={`rounded-xl border px-3 py-2.5 text-[12px] leading-snug flex items-start gap-2 ${
              isDark
                ? 'border-sky-500/35 bg-sky-950/35 text-sky-100'
                : 'border-sky-200 bg-sky-50 text-slate-700'
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Al restaurar en un celular nuevo, combinamos cotizaciones, abonos, firmas, precios, inventario y sobrantes <strong>sin duplicar folios</strong> ni sobrescribir tu licencia ni ID de equipo.
            </span>
          </div>

          {isCloudSignedIn && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                id="btn-taller-sync-cloud-backup"
                disabled={cloudBackupBusy !== null}
                onClick={handleCloudBackupNow}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 text-white font-extrabold text-[13px] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {cloudBackupBusy === 'backup'
                    ? 'Respaldando en la nube...'
                    : 'Respaldar en la nube ahora'}
                </span>
              </button>
              <button
                type="button"
                id="btn-taller-sync-cloud-restore"
                disabled={cloudBackupBusy !== null}
                onClick={handleCloudRestoreNow}
                className={`min-h-[44px] px-3.5 rounded-xl border disabled:opacity-60 font-extrabold text-[13px] inline-flex items-center justify-center gap-2 cursor-pointer ${
                  isDark
                    ? 'border-sky-500/50 bg-sky-950/50 hover:bg-sky-900/60 text-sky-100'
                    : 'border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-900'
                }`}
              >
                <CloudDownload className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {cloudBackupBusy === 'restore'
                    ? 'Recuperando respaldo...'
                    : 'Restaurar desde la nube'}
                </span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              id="btn-taller-export-json"
              onClick={handleExportTallerJson}
              className="min-h-[44px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[13px] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Descargar respaldo (.json)</span>
            </button>
            <button
              type="button"
              id="btn-taller-import-json"
              onClick={() => importBackupRef.current?.click()}
              className={`min-h-[44px] px-3.5 rounded-xl border font-extrabold text-[13px] inline-flex items-center justify-center gap-2 cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-[#0f172a] hover:bg-[#1a243b] text-slate-100'
                  : 'border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800'
              }`}
            >
              <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Restaurar archivo (.json)</span>
            </button>
            <input
              ref={importBackupRef}
              type="file"
              accept="application/json"
              onChange={handleImportTallerJson}
              className="hidden"
            />
          </div>
        </div>
      </CollapsibleAccordion>
        </>
      )}
    </section>
  );
};
