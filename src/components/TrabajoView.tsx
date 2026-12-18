import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AperturaVentanaId,
  CancelEstiloId,
  CategoriaTrabajo,
  COLORES_CONFIG,
  ColorId,
  CotizacionCalculada,
  DespieceCalculado,
  getAjusteColorPerfilPct,
  getConfiguracionHojasLabel,
  getHerrajeCatalogPrice,
  getRellenoLabel,
  getToleranciasDefaultParaLinea,
  HERRAJES_INVENTARIO_CATALOGO,
  HerrajeAdicionalSeleccionado,
  LINEAS_CONFIG,
  LineaId,
  PerfilCatalogoId,
  PRE_CUT_WARNING_TEXT,
  PuertaRellenoModo,
  resolveConfiguracionHojasCorrediza,
  round2,
  TrabajoParams,
} from '../utils/alumineroLogic';
import {
  formatMedidaText,
  LEV_KEYS,
  LevantamientoDraft,
  LevantamientoPieza,
  normalizeLevantamientoDraft,
  resolveColorAluminioFromLevantamiento,
  resolveHojasFromLevantamiento,
  resolveLineaFromLevantamiento,
  resolveMosquiteroFromLevantamiento,
  resolveVidrioFromLevantamiento,
} from '../utils/levantamientoLogic';
import {
  adaptTrabajoPerfilesToMarcoL3Rows,
  aggregateModulacionJobs,
  buildDespieceTramos1D,
  buildMarcoPerimetralL3Optimization,
  ModulacionMultiJobInput,
} from '../utils/modulacionLogic';
import { MarcoPerimetralL3OptimizationCard } from './MarcoPerimetralL3OptimizationCard';
import { Tramos610AcomodadosSection } from './Tramos610AcomodadosSection';
import { CollapsibleAccordion } from './CollapsibleAccordion';
import { computeSimProgressFromElapsed } from '../utils/blueprintMotion';
import {
  formatMXN,
  FormulaPersonalizada,
  getPerfilFotoUrl,
  loadGlobalCatalogCache,
  loadGlobalCatalogCacheAsync,
  PerfilFotosMap,
  TallerConfig,
} from '../utils/storageHelpers';
import { BlueprintSvg } from './BlueprintSvg';
import { MisLineasQuickBar } from './MisLineasSelector';
import { PanelRellenoSelector } from './PanelRellenoSelector';
import { PerfilSectionSvg } from './PerfilSectionSvg';
import { PuertaBatienteSerie3SpecCard } from './PuertaBatienteSerie3SpecCard';
import {
  filterAndSortLineas,
  getMatchedLineaIds,
  WorkLineId,
} from '../utils/misLineasLogic';
import {
  filterLineasByBrand,
  getBrandDisplayLabel,
  loadPreferredBrand,
  MIS_MARCA_UPDATED_EVENT,
  resolveCanonicalBrandId,
  savePreferredBrand,
  UNIVERSAL_BRAND_ID,
} from '../utils/brandLineCatalogLogic';
import {
  BrandCatalogPreviewStrip,
  type BrandCatalogPreviewSelectionItem,
  useDynamicCatalogBrands,
} from './BrandCatalogPreviewStrip';
import {
  type CloudCatalogPerfilDoc,
  resolveRealCatalogCropForProfile,
} from '../utils/catalogFilterHelpers';
import { AlertTriangle } from 'lucide-react';
import { evaluatePreventiveDimensionWarning } from '../utils/dimensionLimitsLogic';
import { fetchGlobalCatalogSnapshot } from '../utils/catalogCloudService';
import {
  evaluateFreeQuoteGate,
  formatFreeQuotesIndicator,
  QUICK_EXAMPLE_DEMO_BADGE,
  shouldRenderMarcoPerimetralL3Card,
} from '../utils/freeQuoteLimitLogic';

interface Props {
  categoria: CategoriaTrabajo;
  params: TrabajoParams;
  despiece: DespieceCalculado;
  cot: CotizacionCalculada;
  modoPrecio: 'm2' | 'base' | 'perfiles';
  precioInput: number;
  cobrarMinM2: boolean;
  incluirIva: boolean;
  areaText: string;
  etiquetaPieza: string;
  extraPct: number;
  referencia: string;
  proActive: boolean;
  hojaCount: number;
  editingPartidaId: string | null;
  taller: TallerConfig;
  formulas: FormulaPersonalizada[];
  selectedFormulaId: string;
  perfilFotos: PerfilFotosMap;
  onChangeParams: (patch: Partial<TrabajoParams>) => void;
  onSelectLinea: (linea: LineaId) => void;
  onChangeModoPrecio: (m: 'm2' | 'base' | 'perfiles') => void;
  onChangeUtilidadManoObraPct?: (pct: number) => void;
  onChangePrecioInput: (v: number) => void;
  onChangeCobrarMinM2: (v: boolean) => void;
  onChangeIncluirIva: (v: boolean) => void;
  onChangeAreaText: (v: string) => void;
  onChangeEtiquetaPieza: (v: string) => void;
  onChangeExtraPct: (v: number) => void;
  onChangeReferencia: (v: string) => void;
  onAgregarObra: () => void;
  onCancelarEdicion: () => void;
  onGuardarHistorial: () => void;
  onGoHoja: () => void;
  onOpenPro: () => void;
  onOpenPerfilModal: (perfilId: PerfilCatalogoId) => void;
  onOpenFormulaModal: () => void;
  onSelectFormulaId: (id: string) => void;
  onUpdateRellenoPrecioM2: (materialId: string, espesorMm: number, price: number) => void;
  workTab?: 'descuentos' | 'cotizacion';
  onChangeWorkTab?: (tab: 'descuentos' | 'cotizacion') => void;
  onOpenGlassOptimizerFromJobs?: (piezas: LevantamientoPieza[]) => void;
  catalogVigenciaLabel?: string;
  misLineas?: WorkLineId[];
  onOpenMisLineasModal?: () => void;
  onRequireRegistration?: (label: string, onAllowed: () => void) => void;
  hasUnlimitedQuotes?: boolean;
  freeQuotesUsed?: number;
  onOpenFreeQuoteLimitModal?: () => void;
  isDemoExample?: boolean;
  demoAutoOpenTramosToken?: number;
  onExitDemoExample?: () => void;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

const AREAS_SUGERIDAS = [
  'Sala',
  'Cocina',
  'Comedor',
  'Cuarto Principal',
  'Cuarto 2',
  'Cuarto 3',
  'Baño Principal',
  'Baño Visitas',
  'Fachada',
  'Patio',
];

const APERTURAS_LIST: { id: AperturaVentanaId; label: string; pro: boolean }[] = [
  { id: 'corrediza', label: 'Corrediza', pro: false },
  { id: 'proteccion', label: 'Ventana de Protección', pro: false },
  { id: 'proyeccion', label: 'Proyección', pro: false },
  { id: 'fija', label: 'Fija (Fijo 3")', pro: true },
  { id: 'guillotina', label: 'Guillotina', pro: true },
  { id: 'abatible', label: 'Abatible vertical', pro: true },
  { id: 'banderola', label: 'Banderola', pro: true },
  { id: 'oscilobatiente', label: 'Oscilobatiente', pro: true },
  { id: 'plegable', label: 'Plegable (libro)', pro: true },
];

export const TrabajoView: React.FC<Props> = ({
  categoria,
  params,
  despiece,
  cot,
  modoPrecio,
  precioInput,
  cobrarMinM2,
  incluirIva,
  areaText,
  etiquetaPieza,
  extraPct,
  referencia,
  proActive,
  hojaCount,
  editingPartidaId,
  taller,
  formulas,
  selectedFormulaId,
  perfilFotos,
  onChangeParams,
  onSelectLinea,
  onChangeModoPrecio,
  onChangeUtilidadManoObraPct,
  onChangePrecioInput,
  onChangeCobrarMinM2,
  onChangeIncluirIva,
  onChangeAreaText,
  onChangeEtiquetaPieza,
  onChangeExtraPct,
  onChangeReferencia,
  onAgregarObra,
  onCancelarEdicion,
  onGuardarHistorial,
  onGoHoja,
  onOpenPro,
  onOpenPerfilModal,
  onOpenFormulaModal,
  onSelectFormulaId,
  onUpdateRellenoPrecioM2,
  workTab: controlledWorkTab,
  onChangeWorkTab,
  onOpenGlassOptimizerFromJobs,
  catalogVigenciaLabel,
  misLineas = [],
  onOpenMisLineasModal,
  onRequireRegistration,
  hasUnlimitedQuotes,
  freeQuotesUsed = 0,
  onOpenFreeQuoteLimitModal,
  isDemoExample = false,
  demoAutoOpenTramosToken = 0,
  onExitDemoExample,
  onShowToast,
}) => {
  const [localWorkTab, setLocalWorkTab] = useState<'descuentos' | 'cotizacion'>('descuentos');
  const workTab = controlledWorkTab ?? localWorkTab;
  const setWorkTab = (next: 'descuentos' | 'cotizacion') => {
    if (next === workTab) return;
    if (onChangeWorkTab) onChangeWorkTab(next);
    else setLocalWorkTab(next);
  };
  const [despieceTab, setDespieceTab] = useState<'perfiles' | 'vidrios' | 'herrajes'>('perfiles');
  const [showTolerancias, setShowTolerancias] = useState(false);
  const [accTrabajoTramosOpen, setAccTrabajoTramosOpen] = useState(false);
  const [simPlaying, setSimPlaying] = useState(false);
  const [simProgress, setSimProgress] = useState(0);
  const [verTodasLasLineas, setVerTodasLasLineas] = useState(false);

  const effectiveHasUnlimitedQuotes = hasUnlimitedQuotes ?? proActive;

  useEffect(() => {
    if (demoAutoOpenTramosToken > 0) {
      setAccTrabajoTramosOpen(true);
    }
  }, [demoAutoOpenTramosToken]);

  const misLineasSignature = misLineas.join(',');
  useEffect(() => {
    setVerTodasLasLineas(false);
  }, [misLineasSignature]);

  const loadLevForCuts = (): LevantamientoDraft | null => {
    try {
      const rawDraft = localStorage.getItem(LEV_KEYS.draft);
      const rawAct = localStorage.getItem(LEV_KEYS.activo);
      const d1 = rawDraft ? normalizeLevantamientoDraft(JSON.parse(rawDraft)) : null;
      const d2 = rawAct ? normalizeLevantamientoDraft(JSON.parse(rawAct)) : null;
      const list = [d1, d2].filter(
        (d): d is LevantamientoDraft => Boolean(d && Array.isArray(d.piezas) && d.piezas.length > 0)
      );
      if (list.length === 0) return null;
      list.sort(
        (a, b) =>
          b.piezas.length - a.piezas.length ||
          (Date.parse(b.fecha || '') || 0) - (Date.parse(a.fecha || '') || 0)
      );
      return list[0];
    } catch {
      return null;
    }
  };

  const [levCutsDraft, setLevCutsDraft] = useState<LevantamientoDraft | null>(() => loadLevForCuts());
  const [selectedLevJobIds, setSelectedLevJobIds] = useState<string[]>(() => {
    const initial = loadLevForCuts();
    return initial ? initial.piezas.map((p) => p.id) : [];
  });
  const [activeLevJobId, setActiveLevJobId] = useState<string | null>(null);

  useEffect(() => {
    const syncLev = () => {
      const latest = loadLevForCuts();
      setLevCutsDraft(latest);
      if (latest) {
        setSelectedLevJobIds((prev) => {
          const valid = prev.filter((id) => latest.piezas.some((p) => p.id === id));
          return valid.length > 0 ? valid : latest.piezas.map((p) => p.id);
        });
      } else {
        setSelectedLevJobIds([]);
      }
    };
    window.addEventListener('aluminero:levantamiento-activo', syncLev);
    window.addEventListener('focus', syncLev);
    return () => {
      window.removeEventListener('aluminero:levantamiento-activo', syncLev);
      window.removeEventListener('focus', syncLev);
    };
  }, []);

  const selectedLevJobs = useMemo(() => {
    if (!levCutsDraft) return [];
    return levCutsDraft.piezas.filter((p) => selectedLevJobIds.includes(p.id));
  }, [levCutsDraft, selectedLevJobIds]);

  const multiCutsSummary = useMemo(() => {
    if (selectedLevJobs.length === 0) return null;
    const jobs: ModulacionMultiJobInput[] = selectedLevJobs.map((p) => {
      const m = resolveLineaFromLevantamiento(p);
      return {
        id: p.id,
        etiqueta: p.area ? `${p.tipo} (${p.area})` : p.tipo,
        modeloId: m.modelo || 'win-corrediza',
        conMosquitero: resolveMosquiteroFromLevantamiento(p.mosquitero),
        serieId: m.serieMod,
        sublineaId: 'comercial-hermetica',
        anchoCm: Math.max(20, Number(p.anchoCm) || 120),
        altoCm: Math.max(20, Number(p.altoCm) || 120),
        cantidad: Math.max(1, Number(p.cant) || 1),
        vidrioLabel: p.colorVidrio || 'Claro 6mm',
        sinVidrio:
          String(p.colorVidrio || '').toLowerCase().includes('sin vidrio') ||
          String(p.tipo || '').toLowerCase().includes('mosquitero'),
      };
    });
    return aggregateModulacionJobs(jobs);
  }, [selectedLevJobs]);

  const toggleSelectAllLevJobs = useCallback(
    (checked: boolean) => {
      if (!levCutsDraft) return;
      setSelectedLevJobIds(checked ? levCutsDraft.piezas.map((p) => p.id) : []);
    },
    [levCutsDraft]
  );

  const toggleSingleLevJob = useCallback((id: string) => {
    setSelectedLevJobIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const loadLevJobIntoTrabajo = useCallback(
    (p: LevantamientoPieza) => {
      const m = resolveLineaFromLevantamiento(p);
      const { vidrio, relleno } = resolveVidrioFromLevantamiento(p.colorVidrio);
      const hojasInfo = resolveHojasFromLevantamiento(p, m.apertura);
      setActiveLevJobId(p.id);
      onSelectLinea(m.linea);
      onChangeParams({
        anchoCm: Math.max(20, Number(p.anchoCm) || 120),
        altoCm: Math.max(20, Number(p.altoCm) || 120),
        cantidad: Math.max(1, Number(p.cant) || 1),
        color: resolveColorAluminioFromLevantamiento(p.colorAluminio),
        vidrio,
        relleno,
        hojas: hojasInfo.hojas,
        configuracionHojas: hojasInfo.configuracionHojas,
        ...(m.apertura ? { apertura: m.apertura } : {}),
      });
      if (p.area) onChangeAreaText(p.area);
      onChangeEtiquetaPieza(p.area ? `${p.tipo} · ${p.area}` : p.tipo);
      onShowToast(`Cargado en Lista de cortes: ${p.tipo} (${p.anchoCm}×${p.altoCm} cm)`, true);
    },
    [onSelectLinea, onChangeParams, onChangeAreaText, onChangeEtiquetaPieza, onShowToast]
  );

  const runExportPdfTecnico = useCallback(async () => {
    const { generarPdfTecnico } = await import('../utils/pdfExport');
    await generarPdfTecnico(params, despiece, cot, taller);
  }, [params, despiece, cot, taller]);

  const handleExportPdfTecnico = useCallback(() => {
    if (onRequireRegistration) {
      onRequireRegistration('Descargar PDF de despiece y presupuesto', () => {
        void runExportPdfTecnico();
      });
      return;
    }
    void runExportPdfTecnico();
  }, [onRequireRegistration, runExportPdfTecnico]);

  const lineaCfg = LINEAS_CONFIG[params.linea];
  const colorCfg = COLORES_CONFIG[params.color];
  const rellenoLabel = useMemo(
    () => getRellenoLabel(params.relleno, params.vidrio),
    [params.relleno, params.vidrio]
  );
  const esMosq = Boolean(lineaCfg.esMosquitero);
  const esCancel = Boolean(lineaCfg.esCancelBano);
  const esPuerta = lineaCfg.categoria === 'puertas';

  const lineasDeCategoria = useMemo(() => {
    const order: LineaId[] = [
      '3',
      '2',
      '1400',
      'europea',
      'euroalum-2500',
      'euroalum-2800',
      'euroalum-3800',
      'cancel-bano',
      'mosq-fijo',
      'mosq-corredizo',
      'mosq-abatible',
      'puerta-2',
      'puerta-abatible',
      'puerta-europea',
    ];
    return order.map((id) => LINEAS_CONFIG[id]).filter((l) => l.categoria === categoria);
  }, [categoria]);

  const brandOptions = useDynamicCatalogBrands();
  const [selectedBrandId, setSelectedBrandId] = useState<string>(() =>
    resolveCanonicalBrandId(params.marca || loadPreferredBrand())
  );

  useEffect(() => {
    if (params.marca) {
      const canonical = resolveCanonicalBrandId(params.marca);
      setSelectedBrandId((prev) => (prev === canonical ? prev : canonical));
    }
  }, [params.marca]);

  useEffect(() => {
    const onBrandUpdated = () => {
      const nextBrand = loadPreferredBrand();
      setSelectedBrandId(nextBrand);
      onChangeParams({ marca: nextBrand === UNIVERSAL_BRAND_ID ? undefined : nextBrand });
    };
    window.addEventListener(MIS_MARCA_UPDATED_EVENT, onBrandUpdated);
    return () => window.removeEventListener(MIS_MARCA_UPDATED_EVENT, onBrandUpdated);
  }, [onChangeParams]);

  useEffect(() => {
    if (!params.marca && selectedBrandId && selectedBrandId !== UNIVERSAL_BRAND_ID) {
      onChangeParams({ marca: selectedBrandId });
    }
  }, [params.marca, selectedBrandId, onChangeParams]);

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

  const handleSelectBrandInCotizador = (brandId: string) => {
    const canonical = savePreferredBrand(brandId);
    setSelectedBrandId(canonical);
    onChangeParams({ marca: canonical === UNIVERSAL_BRAND_ID ? undefined : canonical });
  };

  const lineasPorMarcaRes = useMemo(
    () => filterLineasByBrand(lineasDeCategoria, selectedBrandId),
    [lineasDeCategoria, selectedBrandId]
  );

  const lineasFiltradasRes = useMemo(
    () => filterAndSortLineas(lineasPorMarcaRes.items, misLineas, verTodasLasLineas),
    [lineasPorMarcaRes.items, misLineas, verTodasLasLineas]
  );

  const matchedLineaIds = useMemo(() => getMatchedLineaIds(misLineas), [misLineas]);

  const lineasParaSelect = useMemo(() => {
    if (lineasFiltradasRes.items.some((l) => l.id === params.linea)) {
      return lineasFiltradasRes.items;
    }
    const activeCfg = LINEAS_CONFIG[params.linea];
    return activeCfg ? [activeCfg, ...lineasFiltradasRes.items] : lineasFiltradasRes.items;
  }, [lineasFiltradasRes.items, params.linea]);

  useEffect(() => {
    if (editingPartidaId) return;
    if (!lineasFiltradasRes.isFiltered && !lineasPorMarcaRes.isFiltered) return;
    if (lineasFiltradasRes.items.some((l) => l.id === params.linea)) return;
    const firstUnlocked = lineasFiltradasRes.items.find((l) => !l.pro || proActive);
    if (firstUnlocked) {
      onSelectLinea(firstUnlocked.id);
    }
  }, [
    editingPartidaId,
    lineasFiltradasRes.isFiltered,
    lineasPorMarcaRes.isFiltered,
    lineasFiltradasRes.items,
    params.linea,
    proActive,
    onSelectLinea,
  ]);

  const handleTogglePreviewCatalogItemInCotizador = useCallback(
    (item: BrandCatalogPreviewSelectionItem) => {
      if (item.kind === 'herraje') {
        const current = Array.isArray(params.herrajesAdicionales)
          ? params.herrajesAdicionales
          : [];
        const customId = `cat_${item.clave}`;
        const exists = current.some((h) => h.id === customId || h.nombre === item.nombre);
        if (exists) {
          onChangeParams({
            herrajesAdicionales: current.filter(
              (h) => h.id !== customId && h.nombre !== item.nombre
            ),
          });
          onShowToast(`Quitado de la partida: ${item.nombre}`);
        } else {
          const catalogMatch = HERRAJES_INVENTARIO_CATALOGO.find((h) =>
            h.nombre.toLowerCase().includes(item.nombre.toLowerCase().slice(0, 14))
          );
          const unitPrice = catalogMatch
            ? getHerrajeCatalogPrice(catalogMatch, taller.herrajesPrecios)
            : 85;
          onChangeParams({
            herrajesAdicionales: [
              ...current,
              {
                id: customId,
                nombre: `${item.clave} · ${item.nombre} (${item.marca})`,
                unidad: catalogMatch?.unidad || 'pza',
                cantidad: 1,
                precioUnitario: unitPrice,
              },
            ],
          });
          onShowToast(`Herraje agregado a la partida: ${item.clave} ${item.nombre}`, true);
        }
        return;
      }

      const currentPerfiles = Array.isArray(params.perfilesSeleccionados)
        ? params.perfilesSeleccionados
        : [];
      const exists = currentPerfiles.some((p) => p.clave === item.clave);
      const nextPerfiles = exists
        ? currentPerfiles.filter((p) => p.clave !== item.clave)
        : [...currentPerfiles, { clave: item.clave, nombre: item.nombre, marca: item.marca }];
      onChangeParams({ perfilesSeleccionados: nextPerfiles });
      onShowToast(
        exists
          ? `Perfil quitado de la partida: ${item.clave}`
          : `Perfil seleccionado para esta partida: ${item.clave} (${item.marca})`,
        !exists
      );
    },
    [
      params.herrajesAdicionales,
      params.perfilesSeleccionados,
      taller.herrajesPrecios,
      onChangeParams,
      onShowToast,
    ]
  );

  const selectedPreviewKeysInCotizador = useMemo(() => {
    const keys: string[] = [];
    for (const p of params.perfilesSeleccionados || []) {
      keys.push(p.clave);
    }
    for (const h of params.herrajesAdicionales || []) {
      if (h.id.startsWith('cat_')) keys.push(h.id.slice(4));
    }
    return keys;
  }, [params.perfilesSeleccionados, params.herrajesAdicionales]);
  const esEuroAlum =
    params.linea === 'euroalum-2500' ||
    params.linea === 'euroalum-2800' ||
    params.linea === 'euroalum-3800';

  useEffect(() => {
    if (!simPlaying) return;
    let rafId = 0;
    const startTs = performance.now();
    const tick = (now: number) => {
      const nextVal = computeSimProgressFromElapsed(now - startTs);
      setSimProgress(nextVal);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [simPlaying]);

  const handleToggleSim = () => {
    if (!proActive) {
      onOpenPro();
      return;
    }
    setSimPlaying((prev) => !prev);
  };

  const [selectedExtraHerrajeId, setSelectedExtraHerrajeId] = useState<string>(
    'sellador_acrilico_blanco'
  );
  const [extraHerrajeQty, setExtraHerrajeQty] = useState<number>(1);
  const [extraHerrajePrice, setExtraHerrajePrice] = useState<number>(() => {
    const item = HERRAJES_INVENTARIO_CATALOGO.find((h) => h.id === 'sellador_acrilico_blanco');
    return item ? getHerrajeCatalogPrice(item, taller.herrajesPrecios) : 95;
  });

  useEffect(() => {
    const item = HERRAJES_INVENTARIO_CATALOGO.find((h) => h.id === selectedExtraHerrajeId);
    if (item) {
      setExtraHerrajePrice(getHerrajeCatalogPrice(item, taller.herrajesPrecios));
    }
  }, [selectedExtraHerrajeId, taller.herrajesPrecios]);

  const handleAddExtraHerraje = () => {
    const catItem = HERRAJES_INVENTARIO_CATALOGO.find((h) => h.id === selectedExtraHerrajeId);
    if (!catItem) return;
    const qty = Math.max(1, round2(Number(extraHerrajeQty) || 1));
    const unitPrice = Math.max(0, round2(Number(extraHerrajePrice) || 0));
    const current = Array.isArray(params.herrajesAdicionales) ? params.herrajesAdicionales : [];
    const existingIdx = current.findIndex((h) => h.id === catItem.id);
    let next: HerrajeAdicionalSeleccionado[];
    if (existingIdx >= 0) {
      next = current.map((h, idx) =>
        idx === existingIdx
          ? { ...h, cantidad: round2(h.cantidad + qty), precioUnitario: unitPrice }
          : h
      );
    } else {
      next = [
        ...current,
        {
          id: catItem.id,
          nombre: catItem.nombre,
          unidad: catItem.unidad,
          cantidad: qty,
          precioUnitario: unitPrice,
          color: catItem.color,
        },
      ];
    }
    onChangeParams({ herrajesAdicionales: next });
    onShowToast(`Agregado: ${catItem.nombre}`, true);
  };

  const handleUpdateExtraHerraje = (
    id: string,
    patch: Partial<Pick<HerrajeAdicionalSeleccionado, 'cantidad' | 'precioUnitario'>>
  ) => {
    const current = Array.isArray(params.herrajesAdicionales) ? params.herrajesAdicionales : [];
    const next = current
      .map((h) => (h.id === id ? { ...h, ...patch } : h))
      .filter((h) => h.cantidad > 0);
    onChangeParams({ herrajesAdicionales: next });
  };

  const handleRemoveExtraHerraje = (id: string) => {
    const current = Array.isArray(params.herrajesAdicionales) ? params.herrajesAdicionales : [];
    onChangeParams({ herrajesAdicionales: current.filter((h) => h.id !== id) });
  };

  const handleSelectFormula = (val: string) => {
    onSelectFormulaId(val);
    const defaultTol = getToleranciasDefaultParaLinea(params.linea, taller.toleranciasPorLinea);
    if (val === 'std') {
      onChangeParams({ tolerancias: { ...defaultTol } });
    } else if (val === 'carr-adj') {
      onChangeParams({
        tolerancias: {
          ...defaultTol,
          hojaV: Math.max(0, defaultTol.hojaV + 0.5),
        },
      });
    } else if (val === 'corte-45') {
      onChangeParams({
        tolerancias: {
          ...defaultTol,
          marcoH: 0,
        },
      });
    } else {
      const custom = formulas.find((f) => f.id === val);
      if (custom) {
        onChangeParams({ tolerancias: { ...custom.tolerancias } });
      }
    }
    onShowToast('Fórmula de corte aplicada');
  };

  const copiarWhatsApp = async () => {
    const lineDetail = esMosq
      ? `Tela Mosquitera (${despiece.telaMosquiteraM2.toFixed(2)} m²) + Cola de rata (${despiece.colaDeRataM.toFixed(2)} m)`
      : `Panel de Relleno: ${rellenoLabel}`;
    const msg = [
      `*${taller.nombre || 'COTIZACIÓN ALUMINERO PRO'}*`,
      `• ${lineaCfg.nombre} (${params.anchoCm} × ${params.altoCm} cm)`,
      `• Acabado: ${colorCfg.nombre}`,
      `• ${lineDetail}`,
      `• Cantidad: ${params.cantidad} pza(s) · Área: ${cot.areaRealM2.toFixed(2)} m²`,
      `*Total: ${formatMXN(cot.totalFinal)}*`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(msg);
      onShowToast('Cotización copiada para WhatsApp', true);
    } catch {
      onShowToast('Texto listo para WhatsApp');
    }
  };

  return (
    <section id="view-trabajo" className="screen-animate">
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
        <div>
          <h1 id="work-screen-title" className="m-0 text-[21px] font-extrabold text-slate-900 dark:text-white">
            {lineaCfg.nombre}
          </h1>
          <p id="work-screen-sub" className="m-0 text-[12.5px] text-slate-600 dark:text-slate-300">
            {params.anchoCm} × {params.altoCm} cm ({cot.areaRealM2.toFixed(2)} m²) · {colorCfg.nombre} ·{' '}
            {esMosq ? `${despiece.telaMosquiteraM2.toFixed(2)} m² malla` : rellenoLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            id="btn-top-crear-formula"
            onClick={onOpenFormulaModal}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border border-emerald-600 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 dark:border-emerald-400/60 dark:bg-emerald-500/20 dark:hover:bg-emerald-500/30 dark:text-emerald-200 text-[12px] font-bold cursor-pointer whitespace-nowrap"
          >
            <span>+ Crear mi propia fórmula de corte</span>
          </button>
          <button
            type="button"
            onClick={onGoHoja}
            className="inline-flex items-center justify-center gap-1 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-900 text-[12px] font-bold cursor-pointer whitespace-nowrap"
          >
            <span>Hoja</span>
            <span className="mono">({hojaCount})</span>
          </button>
        </div>
      </div>

      {/* Etiqueta de Ejemplo de demostración (1 clic sin descontar cotizaciones) */}
      {isDemoExample && (
        <div
          id="trabajo-demo-example-banner"
          role="status"
          className="mb-3 rounded-xl border border-sky-400/70 bg-sky-50 dark:bg-sky-950/65 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-xs"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span
              id="trabajo-demo-example-badge"
              className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sky-600 text-white text-[11px] font-extrabold whitespace-nowrap"
            >
              ⚡ {QUICK_EXAMPLE_DEMO_BADGE}
            </span>
            <span className="text-[12px] font-bold text-sky-950 dark:text-sky-100">
              Ventana corrediza 2.00 × 1.50 m prellenada con despiece, cortes de barra 6.10 m y vista previa (no descuenta cotizaciones).
            </span>
          </div>
          {onExitDemoExample && (
            <button
              type="button"
              id="btn-exit-demo-example"
              onClick={onExitDemoExample}
              className="px-2.5 py-1 rounded-lg border border-sky-400/60 bg-white dark:bg-slate-900 text-sky-800 dark:text-sky-200 text-[11px] font-extrabold cursor-pointer"
            >
              Cerrar etiqueta
            </button>
          )}
        </div>
      )}

      {/* Indicador discreto de cotizaciones en Modo Gratuito */}
      {!effectiveHasUnlimitedQuotes && (
        <div className="mb-3 flex items-center justify-start">
          <span
            id="trabajo-free-quotes-indicator"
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

      {/* Barra rápida de Mis Líneas de Trabajo */}
      {onOpenMisLineasModal && (
        <div className="mb-3">
          <MisLineasQuickBar
            selectedLineas={misLineas}
            showAllLines={verTodasLasLineas}
            onToggleShowAllLines={setVerTodasLasLineas}
            onOpenModal={onOpenMisLineasModal}
            tone="dark"
            contextLabel="Cotizador"
            fellBackToAll={lineasFiltradasRes.fellBackToAll}
            hiddenCount={lineasFiltradasRes.hiddenCount}
            idPrefix="trabajo-mis-lineas"
          />
        </div>
      )}

      {/* Insignia de Vigencia Oficial de Catálogos + selector desplegable de Línea y Serie */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="sel-trabajo-marca"
            className="text-[11.5px] font-bold uppercase tracking-wider text-slate-700 dark:text-sky-200 dark:font-extrabold"
          >
            Marca / Extrusor
          </label>
          <select
            id="sel-trabajo-marca"
            value={selectedBrandId}
            onChange={(e) => handleSelectBrandInCotizador(e.target.value)}
            aria-label="Seleccionar Marca o Extrusor"
            className="min-h-[34px] rounded-xl border border-sky-400/60 bg-[#0D213F] px-2.5 py-1 text-[12px] font-extrabold text-white cursor-pointer"
          >
            {brandOptions.map((b) => (
              <option key={b.id} value={b.id} className="bg-[#0B1E3B] text-white">
                {b.label}
              </option>
            ))}
          </select>

          <label
            htmlFor="sel-trabajo-linea-serie"
            className="text-[11.5px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 dark:font-extrabold"
          >
            Línea y Serie
          </label>
          <select
            id="sel-trabajo-linea-serie"
            value={params.linea}
            onChange={(e) => onSelectLinea(e.target.value as LineaId)}
            aria-label="Seleccionar Línea y Serie"
            className="min-h-[34px] rounded-xl border border-emerald-400/55 bg-[#0D213F] px-2.5 py-1 text-[12px] font-extrabold text-white cursor-pointer"
          >
            {lineasParaSelect.map((l) => (
              <option key={l.id} value={l.id} className="bg-[#0B1E3B] text-white">
                {misLineas.length > 0 && verTodasLasLineas && matchedLineaIds.has(l.id) ? '★ ' : ''}
                {l.nombre}
                {l.pro && !proActive ? ' (PRO)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div
          id="trabajo-catalog-vigencia-badge"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border border-emerald-500/60 bg-emerald-100 text-emerald-950 font-semibold dark:border-emerald-400/50 dark:bg-emerald-500/15 dark:text-emerald-100 text-[11.5px] dark:font-extrabold shadow-sm"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400 shrink-0" aria-hidden="true" />
          <span>
            {catalogVigenciaLabel ||
              'Catálogos Oficiales Vigentes 2026 • Próxima Actualización Anual: 2027'}
          </span>
        </div>
      </div>

      {/* Selector de Línea (filtrado por Mis Líneas de Trabajo cuando están activas) */}
      <div id="work-lineas-grid" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 mb-4">
        {lineasFiltradasRes.items.map((l) => {
          const active = params.linea === l.id;
          const locked = l.pro && !proActive;
          const isMine = misLineas.length > 0 && matchedLineaIds.has(l.id);
          return (
            <button
              key={l.id}
              type="button"
              data-line-active={active ? 'true' : 'false'}
              data-workline-match={isMine ? 'true' : 'false'}
              aria-pressed={active}
              onClick={() => onSelectLinea(l.id)}
              className={`relative flex flex-col justify-between gap-1.5 min-h-[66px] px-3 py-2.5 rounded-[14px] text-left cursor-pointer transition-all active:scale-[0.98] ${
                active
                  ? 'border-2 border-emerald-400 bg-emerald-950/70 text-white shadow-lg ring-1 ring-emerald-400/50'
                  : locked
                    ? 'border border-dashed border-amber-400/45 bg-[#13315C]/70 text-white hover:bg-[#183B6E]'
                    : 'border border-white/15 bg-white/10 text-white hover:bg-white/15 hover:border-white/30'
              }`}
            >
              <div className="flex items-start justify-between gap-1.5 w-full">
                <span className="block text-[13px] font-extrabold leading-tight line-card-title">
                  {verTodasLasLineas && isMine ? '★ ' : ''}
                  {l.nombre}
                </span>
                {active ? (
                  <span className="line-active-badge inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-400/20 border border-emerald-300/60 text-emerald-200 text-[10px] font-extrabold shrink-0 whitespace-nowrap">
                    ✓ Activa
                  </span>
                ) : !l.pro ? (
                  <span className="text-[10.5px] font-extrabold text-emerald-400 shrink-0">Gratis</span>
                ) : locked ? (
                  <span className="text-[10.5px] font-extrabold text-amber-300 shrink-0">🔒 PRO</span>
                ) : (
                  <span className="text-[10.5px] font-extrabold text-emerald-300 shrink-0">
                    PRO
                  </span>
                )}
              </div>
              <span className={`block text-[11px] leading-snug line-card-desc ${active ? 'text-emerald-100' : 'text-slate-300'}`}>
                {l.desc}
              </span>
            </button>
          );
        })}
      </div>

      {/* Ficha técnica exclusiva: Puerta Batiente Nacional Serie 3" (8550, 9236, 7842, 9082) */}
      {(params.linea === 'puerta-abatible' || params.linea === 'puerta-2') &&
        params.puertaBatienteVariante === 'serie-3' && (
          <div className="mb-4">
            <PuertaBatienteSerie3SpecCard
              tone="dark"
              compact
              includeIntermedioActive={Boolean(
                params.puertaIntermedio || params.puertaRellenoModo === 'mixta_duela'
              )}
              divisionOrientacion={params.puertaDivisionOrientacion || 'horizontal'}
              idPrefix="trabajo-puerta-s3-ficha"
            />
          </div>
        )}

      {/* Vista previa visual compacta de Perfiles principales y Herrajes compatibles por Marca + Línea */}
      <div className="mb-4">
        <BrandCatalogPreviewStrip
          brandId={selectedBrandId}
          lineaOrLabel={
            (params.linea === 'puerta-abatible' || params.linea === 'puerta-2') &&
            params.puertaBatienteVariante === 'serie-3'
              ? 'puerta-batiente-serie-3'
              : params.linea
          }
          tipoPieza={
            esPuerta
              ? 'Puerta'
              : esCancel
                ? 'Cancel / Otro'
                : esMosq
                  ? 'Mosquitero'
                  : params.apertura === 'corrediza'
                    ? 'Ventana Corrediza'
                    : params.apertura === 'fija'
                      ? 'Ventana Fija'
                      : 'Ventana Abatible / Proyección'
          }
          selectedKeys={selectedPreviewKeysInCotizador}
          onToggleSelectItem={handleTogglePreviewCatalogItemInCotizador}
          tone="dark"
          idPrefix="trabajo-brand-preview"
          selectActionLabel="Seleccionar para esta partida"
        />
        {selectedBrandId !== UNIVERSAL_BRAND_ID &&
          (params.perfilesSeleccionados?.length || 0) > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-extrabold text-emerald-900 dark:text-emerald-300">
                Perfiles seleccionados ({getBrandDisplayLabel(selectedBrandId, brandOptions)}):
              </span>
              {(params.perfilesSeleccionados || []).map((p) => (
                <button
                  key={p.clave}
                  type="button"
                  onClick={() =>
                    handleTogglePreviewCatalogItemInCotizador({
                      id: p.clave,
                      clave: p.clave,
                      nombre: p.nombre,
                      marca: p.marca,
                      kind: 'perfil',
                      roleLabel: 'Perfil',
                    })
                  }
                  className="px-2 py-0.5 rounded-lg border border-emerald-500/60 bg-emerald-100 text-emerald-950 hover:bg-emerald-200 dark:border-emerald-400/50 dark:bg-emerald-500/15 dark:text-emerald-100 dark:hover:bg-emerald-500/25 font-bold cursor-pointer"
                >
                  ✓ {p.clave} · {p.nombre} ×
                </button>
              ))}
            </div>
          )}
      </div>

      {/* Dos pestañas superiores limpias con contraste claro en Modo Oscuro y Claro */}
      <div
        id="work-mode-tabs"
        role="tablist"
        aria-label="Modo de trabajo"
        className="grid grid-cols-2 gap-1.5 p-1.5 rounded-[14px] bg-slate-200/90 dark:bg-[#0f1d38] border border-slate-300 dark:border-slate-700/80 mb-4"
      >
        <button
          type="button"
          role="tab"
          aria-selected={workTab === 'descuentos'}
          data-active={workTab === 'descuentos' ? 'true' : 'false'}
          id="wtab-btn-descuentos"
          onClick={() => setWorkTab('descuentos')}
          className={`min-h-[46px] rounded-[10px] text-[13.5px] tracking-wide cursor-pointer transition-all ${
            workTab === 'descuentos'
              ? 'bg-[#2563eb] text-white font-extrabold shadow-md shadow-blue-600/30 ring-1 ring-blue-400/50'
              : 'bg-transparent text-slate-600 dark:text-slate-400 font-semibold hover:bg-slate-300/60 dark:hover:bg-slate-800/70'
          }`}
        >
          DESCUENTOS
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={workTab === 'cotizacion'}
          data-active={workTab === 'cotizacion' ? 'true' : 'false'}
          id="wtab-btn-cotizacion"
          onClick={() => setWorkTab('cotizacion')}
          className={`min-h-[46px] rounded-[10px] text-[13.5px] tracking-wide cursor-pointer transition-all ${
            workTab === 'cotizacion'
              ? 'bg-[#2563eb] text-white font-extrabold shadow-md shadow-blue-600/30 ring-1 ring-blue-400/50'
              : 'bg-transparent text-slate-600 dark:text-slate-400 font-semibold hover:bg-slate-300/60 dark:hover:bg-slate-800/70'
          }`}
        >
          COTIZACIÓN
        </button>
      </div>

      {/* PESTAÑA A: DESCUENTOS */}
      {workTab === 'descuentos' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5 items-start">
          <div className="flex flex-col gap-4">
            {/* Plano técnico animado */}
            <div className="bg-white text-[#1E293B] border-[1.5px] border-slate-300 rounded-[18px] p-4 sm:p-5 shadow-xl">
              <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                <div>
                  <h2 className="m-0 text-[17px] font-extrabold text-slate-900">
                    Plano Técnico — {lineaCfg.nombre}
                  </h2>
                  <p className="m-0 text-[12px] text-slate-500">
                    {esMosq
                      ? `${
                          params.linea === 'mosq-fijo'
                            ? 'Malla fija tensada con cola de rata'
                            : params.linea === 'mosq-abatible'
                              ? 'Hoja mosquitera abatible con bisagras y broche magnético'
                              : 'Hoja mosquitera corrediza con 2 carretillas'
                        } · ${colorCfg.nombre}`
                      : esPuerta
                        ? `Puerta abatible apertura ${params.sentidoPuerta === 'izq' ? 'izquierda' : 'derecha'}`
                        : `${params.apertura === 'fija' ? '1 hoja fija' : `${params.hojas} hojas`} · ${colorCfg.nombre}`}
                  </p>
                </div>
              </div>

              {/* Opciones específicas de Cancel para Baño (Alumer) */}
              {esCancel && (
                <div className="mb-2.5">
                  <div className="text-[12px] font-extrabold text-slate-500 mb-1.5">
                    Serie de Marco Cancel de Baño (Alumer)
                  </div>
                  <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl">
                    {(
                      [
                        ['economico', 'Económico (11035)'],
                        ['semilujo', 'Semilujo (11046)'],
                        ['lujo', 'Lujo (11173)'],
                      ] as const
                    ).map(([id, lbl]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onChangeParams({ cancelEstilo: id as CancelEstiloId })}
                        className={`min-h-[38px] px-2 rounded-lg text-[11.5px] font-bold cursor-pointer ${
                          (params.cancelEstilo || 'semilujo') === id
                            ? 'bg-white text-blue-600 shadow-sm'
                            : 'text-slate-600'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Nota técnica oficial para series EuroAlum 2500 / 2800 / 3800 */}
              {esEuroAlum && (
                <div
                  id="euroalum-formula-banner"
                  className="mb-2.5 p-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-950 text-[11.5px] leading-snug"
                >
                  <strong className="block font-extrabold text-emerald-900">
                    ✓ Tabla Oficial Indalum {lineaCfg.nombre} activa (cálculo exacto en mm → cm)
                  </strong>
                  <span>
                    {params.linea === 'euroalum-2500'
                      ? 'Corte 45° · Riel 1695 (H×2, V×2) · Hoja 1699 ((H-4)/2 ×4, V-63 ×4) · Traslape 1619 (V-65 ×2) · Vidrio 6 mm ((H-215)/2 × V-170)'
                      : params.linea === 'euroalum-2800'
                        ? 'Corte 90° · Riel Inf 12150 (H-12) · Riel Sup 12151 (H-12) · Jamba 12152 (V×2) · Zoclo 12153 ((H-45)/2 ×4) · Cerco 12154 & Traslape 12155 (V-44 ×2) · Vidrio ((H-141)/2 × V-130)'
                        : 'Corte 90° · Riel 12263 (H-25 ×2) · Jamba 12208 (V×2) · Zoclo/Cab 12240 ((H-102)/2 ×4) · Cerco 12288 & Traslape 12297 (V-68 ×2) · Goterón 12301 (H×1) · Vidrio ((H-198)/2 × V-191)'}
                  </span>
                </div>
              )}

              {/* Opciones específicas de ventana estándar */}
              {!esPuerta && !esMosq && !esCancel && !esEuroAlum && (
                <>
                  <div className="mb-2.5">
                    <div className="text-[12px] font-extrabold text-slate-500 mb-1.5">Tipo de apertura</div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {APERTURAS_LIST.map((ap) => {
                        const active = params.apertura === ap.id;
                        const locked = ap.pro && !proActive;
                        return (
                          <button
                            key={ap.id}
                            type="button"
                            data-apertura-id={ap.id}
                            onClick={() => {
                              if (locked) {
                                onOpenPro();
                                return;
                              }
                              const esHojaUnicaDefault =
                                ap.id === 'proyeccion' ||
                                ap.id === 'abatible' ||
                                ap.id === 'banderola' ||
                                ap.id === 'oscilobatiente' ||
                                ap.id === 'fija' ||
                                ap.id === 'proteccion';
                              onChangeParams({
                                apertura: ap.id,
                                ...(esHojaUnicaDefault
                                  ? { hojas: 1, dobleCorrediza: false, configuracionHojas: undefined }
                                  : params.hojas < 2
                                    ? { hojas: 2 }
                                    : {}),
                              });
                            }}
                            className={`flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl border text-left text-[12px] font-bold cursor-pointer ${
                              active
                                ? 'bg-[#0B2545] text-white border-[#0B2545]'
                                : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                            }`}
                          >
                            <span className="truncate">{ap.label}</span>
                            {locked && <span className="text-amber-600 text-[10px]">🔒</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {(params.apertura === 'proyeccion' ||
                    params.apertura === 'abatible' ||
                    params.apertura === 'oscilobatiente') && (
                    <div className="mb-2.5 flex flex-col gap-1.5">
                      <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl">
                        {[
                          { h: 1, label: '1 Hoja (O)' },
                          { h: 2, label: '2 Hojas' },
                        ].map((opt) => (
                          <button
                            key={opt.h}
                            type="button"
                            data-hojas-proy={opt.h}
                            onClick={() =>
                              onChangeParams({
                                hojas: opt.h,
                                dobleCorrediza: false,
                                configuracionHojas: undefined,
                              })
                            }
                            className={`min-h-[36px] rounded-lg text-[12px] font-bold cursor-pointer ${
                              (params.hojas >= 2 ? 2 : 1) === opt.h
                                ? 'bg-white text-blue-600 shadow-sm'
                                : 'text-slate-600'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {params.apertura !== 'fija' &&
                    params.apertura !== 'guillotina' &&
                    params.apertura !== 'banderola' &&
                    params.apertura !== 'proyeccion' &&
                    params.apertura !== 'abatible' &&
                    params.apertura !== 'oscilobatiente' &&
                    params.apertura !== 'proteccion' && (
                      <div className="mb-2.5 flex flex-col gap-1.5">
                        <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl">
                          {[2, 3, 4].map((h) => (
                            <button
                              key={h}
                              type="button"
                              onClick={() =>
                                onChangeParams({
                                  hojas: h,
                                  dobleCorrediza: h === 2 ? params.dobleCorrediza : false,
                                  configuracionHojas:
                                    h === 2
                                      ? resolveConfiguracionHojasCorrediza(params)
                                      : 'fijo-corredizo',
                                })
                              }
                              className={`min-h-[36px] rounded-lg text-[12px] font-bold cursor-pointer ${
                                params.hojas === h ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
                              }`}
                            >
                              {h} Hojas
                            </button>
                          ))}
                        </div>
                        {params.apertura === 'corrediza' && params.hojas === 2 && (() => {
                          const cfgHojas = resolveConfiguracionHojasCorrediza(params);
                          const isXX = cfgHojas === 'dos-corredizas';
                          return (
                            <div
                              id="selector-config-hojas-corrediza"
                              className="rounded-xl border border-slate-200 bg-slate-50 p-2 flex flex-col gap-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wide">
                                  Configuración de 2 Hojas
                                </span>
                                <span className="mono text-[10.5px] font-extrabold text-blue-700">
                                  {isXX ? '2 Hojas Corredizas (X-X)' : '1 Fijo + 1 Corredizo (O-X)'}
                                </span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  id="btn-config-hojas-ox"
                                  aria-pressed={!isXX}
                                  onClick={() =>
                                    onChangeParams({
                                      configuracionHojas: 'fijo-corredizo',
                                      dobleCorrediza: false,
                                    })
                                  }
                                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-[12px] font-bold cursor-pointer text-left flex items-center justify-between gap-1.5 ${
                                    !isXX
                                      ? 'border-blue-600 bg-blue-50 text-blue-900 shadow-sm'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                  }`}
                                >
                                  <span>1 Fijo + 1 Corredizo (O-X)</span>
                                  <span className="mono text-[10.5px] font-extrabold shrink-0">O-X</span>
                                </button>
                                <button
                                  type="button"
                                  id="btn-config-hojas-xx"
                                  aria-pressed={isXX}
                                  onClick={() =>
                                    onChangeParams({
                                      configuracionHojas: 'dos-corredizas',
                                      dobleCorrediza: true,
                                    })
                                  }
                                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-[12px] font-bold cursor-pointer text-left flex items-center justify-between gap-1.5 ${
                                    isXX
                                      ? 'border-blue-600 bg-blue-50 text-blue-900 shadow-sm'
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                  }`}
                                >
                                  <span>2 Corredizas (X-X)</span>
                                  <span className="mono text-[10.5px] font-extrabold shrink-0">X-X</span>
                                </button>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                </>
              )}

              {/* Opciones específicas de puertas */}
              {esPuerta && (
                <div className="mb-2.5 flex flex-col gap-1.5">
                  <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => onChangeParams({ sentidoPuerta: 'izq' })}
                      className={`min-h-[36px] rounded-lg text-[12.5px] font-bold cursor-pointer ${
                        params.sentidoPuerta === 'izq' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      Apertura Izquierda
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeParams({ sentidoPuerta: 'der' })}
                      className={`min-h-[36px] rounded-lg text-[12.5px] font-bold cursor-pointer ${
                        params.sentidoPuerta === 'der' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      Apertura Derecha
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangeParams({ puertaIntermedio: !params.puertaIntermedio })}
                      className={`flex-1 min-h-[38px] px-2 py-1.5 rounded-xl border text-[12px] font-bold cursor-pointer ${
                        params.puertaIntermedio
                          ? 'border-blue-500 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      Intermedio / Peinazo: {params.puertaIntermedio ? 'Sí' : 'No'}
                    </button>
                    {params.linea !== 'puerta-europea' && (
                      <button
                        type="button"
                        onClick={() => onChangeParams({ puertaEconomica: !params.puertaEconomica })}
                        className={`flex-1 min-h-[38px] px-2 py-1.5 rounded-xl border text-[12px] font-bold cursor-pointer ${
                          params.puertaEconomica
                            ? 'border-blue-500 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        Modo Puerta Económica: {params.puertaEconomica ? 'Sí' : 'No'}
                      </button>
                    )}
                  </div>
                  {(params.linea === 'puerta-abatible' || params.linea === 'puerta-2') && (
                    <div className="flex flex-col gap-1.5 pt-0.5">
                      <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl">
                        <button
                          type="button"
                          id="btn-puerta-1-hoja"
                          onClick={() => onChangeParams({ puertaDobleHoja: false, hojas: 1 })}
                          className={`min-h-[34px] rounded-lg text-[12px] font-bold cursor-pointer ${
                            !params.puertaDobleHoja ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
                          }`}
                        >
                          1 Hoja
                        </button>
                        <button
                          type="button"
                          id="btn-puerta-2-hojas"
                          onClick={() => onChangeParams({ puertaDobleHoja: true, hojas: 2 })}
                          className={`min-h-[34px] rounded-lg text-[12px] font-bold cursor-pointer ${
                            params.puertaDobleHoja ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
                          }`}
                        >
                          2 Hojas (Doble)
                        </button>
                      </div>
                      <div className="flex flex-col gap-1.5 rounded-xl border border-blue-200/80 bg-blue-50/50 p-2">
                        <span className="text-[11px] font-extrabold text-blue-900">
                          Armado Puerta Batiente (Marco 3 pzas · sin riel inferior)
                        </span>
                        <div className="grid grid-cols-2 gap-1 bg-white p-1 rounded-lg border border-slate-200">
                          <button
                            type="button"
                            id="btn-puerta-var-nacional"
                            aria-pressed={(params.puertaBatienteVariante || 'puerta-nacional') === 'puerta-nacional'}
                            onClick={() => onChangeParams({ puertaBatienteVariante: 'puerta-nacional' })}
                            className={`min-h-[32px] px-1.5 rounded-md text-[11px] font-extrabold cursor-pointer ${
                              (params.puertaBatienteVariante || 'puerta-nacional') === 'puerta-nacional'
                                ? 'bg-blue-600 text-white shadow-sm'
                                : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            Serie Puerta (9204/9207/9187)
                          </button>
                          <button
                            type="button"
                            id="btn-puerta-var-serie3"
                            aria-pressed={params.puertaBatienteVariante === 'serie-3'}
                            onClick={() =>
                              onChangeParams({
                                puertaBatienteVariante: 'serie-3',
                                puertaBatienteMarcoClave: '8550',
                              })
                            }
                            className={`min-h-[32px] px-1.5 rounded-md text-[11px] font-extrabold cursor-pointer ${
                              params.puertaBatienteVariante === 'serie-3'
                                ? 'bg-blue-600 text-white shadow-sm'
                                : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            Serie 3" (8550/9236/7842/9082)
                          </button>
                        </div>
                        {params.puertaBatienteVariante === 'serie-3' ? (
                          <div className="flex flex-col gap-1.5">
                            <div className="rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-blue-950">
                              Marco fijo oficial: <span className="mono font-black">8550</span> Batiente con venas (3 pzas · 1.670" × 1.000")
                            </div>
                            {(params.puertaIntermedio || params.puertaRellenoModo === 'mixta_duela') && (
                              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-bold text-emerald-950">
                                <span>Divisor Intermedio 9082:</span>
                                <div className="flex items-center gap-1">
                                  {(
                                    [
                                      ['horizontal', 'Horizontal'],
                                      ['vertical', 'Vertical'],
                                    ] as const
                                  ).map(([orient, lbl]) => (
                                    <button
                                      key={orient}
                                      type="button"
                                      id={`btn-puerta-s3-div-${orient}`}
                                      aria-pressed={(params.puertaDivisionOrientacion || 'horizontal') === orient}
                                      onClick={() => onChangeParams({ puertaDivisionOrientacion: orient })}
                                      className={`px-2 py-0.5 rounded-md text-[10.5px] font-extrabold cursor-pointer ${
                                        (params.puertaDivisionOrientacion || 'horizontal') === orient
                                          ? 'bg-emerald-700 text-white'
                                          : 'bg-white border border-emerald-300 text-emerald-900'
                                      }`}
                                    >
                                      {lbl}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="grid grid-cols-3 gap-1 bg-white p-1 rounded-lg border border-slate-200">
                            {(
                              [
                                ['8550', '8550 c/venas'],
                                ['8570', '8570 Batiente'],
                                ['5844', '5844 Batiente'],
                              ] as const
                            ).map(([clave, lbl]) => (
                              <button
                                key={clave}
                                type="button"
                                id={`btn-puerta-marco-${clave}`}
                                aria-pressed={(params.puertaBatienteMarcoClave || '8550') === clave}
                                onClick={() => onChangeParams({ puertaBatienteMarcoClave: clave })}
                                className={`min-h-[30px] px-1 rounded-md text-[11px] font-bold cursor-pointer ${
                                  (params.puertaBatienteMarcoClave || '8550') === clave
                                    ? 'bg-slate-800 text-white shadow-sm'
                                    : 'text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl">
                        {(
                          [
                            ['vidrio', 'Vidrio'],
                            ['mixta_duela', 'Mixta Duela'],
                            ['ciega_duela', 'Ciega Duela'],
                          ] as Array<[PuertaRellenoModo, string]>
                        ).map(([modo, lbl]) => (
                          <button
                            key={modo}
                            type="button"
                            onClick={() => onChangeParams({ puertaRellenoModo: modo })}
                            className={`min-h-[34px] rounded-lg text-[11.5px] font-bold cursor-pointer ${
                              (params.puertaRellenoModo || 'vidrio') === modo
                                ? 'bg-white text-blue-600 shadow-sm'
                                : 'text-slate-600'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                      {params.puertaRellenoModo && params.puertaRellenoModo !== 'vidrio' && (
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-[11.5px] font-bold text-slate-700">
                          <span>Ancho útil de duela:</span>
                          <div className="flex items-center gap-1">
                            {[10, 12.7].map((w) => (
                              <button
                                key={w}
                                type="button"
                                onClick={() => onChangeParams({ duelaAnchoUtilCm: w })}
                                className={`px-2 py-1 rounded-lg mono text-[11px] font-extrabold cursor-pointer ${
                                  (params.duelaAnchoUtilCm || 10) === w
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-white border border-slate-300 text-slate-700'
                                }`}
                              >
                                {w} cm
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div
                id="blueprint-sim-controls"
                className="mb-2.5 flex items-center justify-end gap-2 flex-wrap"
              >
                <button
                  type="button"
                  id="btn-simular-apertura"
                  onClick={handleToggleSim}
                  className="inline-flex items-center justify-center min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold cursor-pointer shadow-sm"
                >
                  {simPlaying ? 'Pausar Simulación' : proActive ? 'Simular Apertura' : 'Simular Apertura 🔒'}
                </button>
                {!esPuerta && params.linea !== 'mosq-fijo' && (
                  <button
                    type="button"
                    id="btn-invertir-plano"
                    onClick={() => onChangeParams({ invertido: !params.invertido })}
                    className="inline-flex items-center justify-center min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-[12px] font-bold cursor-pointer shadow-sm"
                  >
                    ⇄ Invertir
                  </button>
                )}
              </div>

              {(simPlaying || simProgress > 0) && (
                <div className="mb-2.5 p-2.5 rounded-[10px] bg-slate-100 border border-slate-200">
                  <div className="flex items-center justify-between text-[11.5px] font-bold text-slate-600 mb-1.5">
                    <span>{simProgress > 5 ? 'Abierta' : 'Cerrada'}</span>
                    <span className="mono">{Math.round(simProgress)}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-300 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all duration-75"
                      style={{ width: `${simProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <div
                id="blueprint-svg-container"
                className="border border-slate-300 rounded-xl bg-[#FAFBFD] overflow-hidden"
              >
                <BlueprintSvg params={params} despiece={despiece} simProgress={simProgress} />
              </div>

              {!esMosq && (
                <div
                  id="blueprint-fijos-controls"
                  className="mt-3 p-3 rounded-xl border border-slate-200 bg-slate-50/90"
                >
                  <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                    <span className="text-[11.5px] font-extrabold text-slate-700 uppercase tracking-wide">
                      Fijos en Plano Técnico (cm)
                    </span>
                    <span className="text-[10.5px] font-semibold text-slate-500">
                      Proporciones y cotas en vivo
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        {
                          key: 'fijoIzquierdo' as const,
                          label: 'Fijo Izq.',
                          field: 'ancho' as const,
                          defaultVal: Math.max(25, Math.min(60, Math.round(params.anchoCm * 0.25))),
                          maxVal: Math.max(20, Math.round(params.anchoCm * 0.45)),
                        },
                        {
                          key: 'fijoDerecho' as const,
                          label: 'Fijo Der.',
                          field: 'ancho' as const,
                          defaultVal: Math.max(25, Math.min(60, Math.round(params.anchoCm * 0.25))),
                          maxVal: Math.max(20, Math.round(params.anchoCm * 0.45)),
                        },
                        {
                          key: 'fijoSuperior' as const,
                          label: 'Fijo Sup.',
                          field: 'alto' as const,
                          defaultVal: Math.max(25, Math.min(50, Math.round(params.altoCm * 0.25))),
                          maxVal: Math.max(20, Math.round(params.altoCm * 0.45)),
                        },
                        {
                          key: 'fijoInferior' as const,
                          label: 'Fijo Inf.',
                          field: 'alto' as const,
                          defaultVal: Math.max(25, Math.min(50, Math.round(params.altoCm * 0.25))),
                          maxVal: Math.max(20, Math.round(params.altoCm * 0.45)),
                        },
                      ]
                    ).map((cfg) => {
                      const current = params[cfg.key];
                      const active = Boolean(current?.activo);
                      const val =
                        cfg.field === 'ancho'
                          ? (current as { activo: boolean; ancho: number; divisiones?: number } | undefined)?.ancho ?? cfg.defaultVal
                          : (current as { activo: boolean; alto: number; divisiones?: number } | undefined)?.alto ?? cfg.defaultVal;
                      const updateFijo = (nextActive: boolean, nextCm: number) => {
                        const safeCm = Math.max(10, Math.min(cfg.maxVal, Math.round(nextCm * 10) / 10));
                        if (cfg.field === 'ancho') {
                          onChangeParams({
                            [cfg.key]: nextActive
                              ? { activo: true, ancho: safeCm, divisiones: current?.divisiones || 1 }
                              : { activo: false, ancho: safeCm, divisiones: current?.divisiones || 1 },
                          });
                        } else {
                          onChangeParams({
                            [cfg.key]: nextActive
                              ? { activo: true, alto: safeCm, divisiones: current?.divisiones || 1 }
                              : { activo: false, alto: safeCm, divisiones: current?.divisiones || 1 },
                          });
                        }
                      };
                      return (
                        <div
                          key={cfg.key}
                          className={`p-2 rounded-lg border transition-colors ${
                            active
                              ? 'border-blue-500 bg-blue-50/80'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <button
                            type="button"
                            id={`btn-toggle-${cfg.key}`}
                            onClick={() => updateFijo(!active, val)}
                            className={`w-full flex items-center justify-between gap-1 text-[11px] font-extrabold cursor-pointer ${
                              active ? 'text-blue-700' : 'text-slate-600'
                            }`}
                          >
                            <span>{cfg.label}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] ${
                                active ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              {active ? 'ON' : 'OFF'}
                            </span>
                          </button>
                          {active && (
                            <div className="mt-1.5 flex items-center gap-1">
                              <input
                                id={`inp-${cfg.key}`}
                                type="number"
                                min={10}
                                max={cfg.maxVal}
                                step={1}
                                value={val}
                                onChange={(e) => {
                                  const n = Number(e.target.value);
                                  if (Number.isFinite(n) && n > 0) {
                                    updateFijo(true, n);
                                  }
                                }}
                                aria-label={`${cfg.label} en centímetros`}
                                className="w-full min-h-[30px] px-2 rounded-md border border-blue-300 bg-white text-slate-900 mono text-[11.5px] font-extrabold"
                              />
                              <span className="text-[10px] font-bold text-slate-500">cm</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {params.linea === '3' && params.apertura === 'corrediza' && (
                    <label
                      htmlFor="chk-l3-zoclo-arriba-abajo"
                      className="mt-2.5 flex items-center justify-between gap-2.5 p-2.5 rounded-lg border border-blue-200 bg-blue-50/70 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-extrabold text-blue-950">
                          Usar Zoclo (7835) arriba y abajo en hojas sin fijo
                        </div>
                        <div className="text-[10.5px] text-slate-600 mt-0.5">
                          {params.fijoSuperior?.activo || params.fijoInferior?.activo
                            ? 'Ventana con fijo activo: se usa Cabezal de Hoja (7836) arriba automáticamente.'
                            : params.usarZocloArribaAbajoL3 !== false
                              ? `Activo: ${Math.max(2, params.hojas) * 2} piezas de Zoclo (7835) arriba y abajo (sin 7836).`
                              : 'Desactivado: usa Cabezal de Hoja (7836) arriba y Zoclo abajo.'}
                        </div>
                      </div>
                      <input
                        id="chk-l3-zoclo-arriba-abajo"
                        type="checkbox"
                        checked={params.usarZocloArribaAbajoL3 !== false}
                        onChange={(e) =>
                          onChangeParams({ usarZocloArribaAbajoL3: e.target.checked })
                        }
                        className="w-4 h-4 accent-blue-600 shrink-0 cursor-pointer"
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

            {/* Medidas, Acabado y Vidrio */}
            <div className="bg-white text-[#1E293B] border-[1.5px] border-slate-300 rounded-[18px] p-4 sm:p-5 shadow-xl">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-[14px] font-extrabold">Medidas Totales (cm)</span>
                <span className="text-[12px] text-slate-500 mono">
                  Perímetro: {Math.round(2 * (params.anchoCm + params.altoCm))} cm
                </span>
              </div>

              {(() => {
                const dimensionWarning = evaluatePreventiveDimensionWarning({
                  linea: params.linea,
                  anchoCm: params.anchoCm,
                  altoCm: params.altoCm,
                  puertaHojas: params.puertaDobleHoja ? 2 : 1,
                });
                return (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="inp-ancho" className="block text-[12px] font-bold text-slate-500 mb-1.5">
                          Ancho total (cm)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onChangeParams({ anchoCm: Math.max(20, params.anchoCm - 5) })}
                            className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 text-[18px] font-bold cursor-pointer"
                          >
                            −
                          </button>
                          <input
                            id="inp-ancho"
                            type="number"
                            min={1}
                            max={1200}
                            step={0.5}
                            value={params.anchoCm}
                            onChange={(e) =>
                              onChangeParams({
                                anchoCm: e.target.value === '' ? 0 : Number(e.target.value),
                              })
                            }
                            className={`w-full min-h-[44px] rounded-xl border px-2 text-center mono text-[14.5px] font-semibold transition-colors ${
                              dimensionWarning?.exceedsWidth
                                ? 'border-amber-500 bg-amber-50/50 ring-1 ring-amber-400/60 text-amber-950'
                                : 'border-slate-200'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => onChangeParams({ anchoCm: params.anchoCm + 5 })}
                            className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 text-[18px] font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {[90, 100, 120, 150, 180, 240].map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => onChangeParams({ anchoCm: v })}
                              className={`px-2.5 py-1.5 rounded-lg text-[12px] font-bold mono cursor-pointer ${
                                params.anchoCm === v ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {v}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label htmlFor="inp-alto" className="block text-[12px] font-bold text-slate-500 mb-1.5">
                          Alto total (cm)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onChangeParams({ altoCm: Math.max(20, params.altoCm - 5) })}
                            className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 text-[18px] font-bold cursor-pointer"
                          >
                            −
                          </button>
                          <input
                            id="inp-alto"
                            type="number"
                            min={1}
                            max={1200}
                            step={0.5}
                            value={params.altoCm}
                            onChange={(e) =>
                              onChangeParams({
                                altoCm: e.target.value === '' ? 0 : Number(e.target.value),
                              })
                            }
                            className={`w-full min-h-[44px] rounded-xl border px-2 text-center mono text-[14.5px] font-semibold transition-colors ${
                              dimensionWarning?.exceedsHeight
                                ? 'border-amber-500 bg-amber-50/50 ring-1 ring-amber-400/60 text-amber-950'
                                : 'border-slate-200'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => onChangeParams({ altoCm: params.altoCm + 5 })}
                            className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 text-[18px] font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {[100, 120, 150, 210].map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => onChangeParams({ altoCm: v })}
                              className={`px-2.5 py-1.5 rounded-lg text-[12px] font-bold mono cursor-pointer ${
                                params.altoCm === v ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {v}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {dimensionWarning && (
                      <div
                        id="cotizador-dimension-warning"
                        data-testid="preventive-dimension-warning"
                        role="alert"
                        aria-live="polite"
                        className="mt-3 rounded-xl border-2 border-amber-400 bg-amber-50 px-3.5 py-2.5 text-amber-900 shadow-sm flex items-start gap-2.5"
                      >
                        <AlertTriangle
                          className="w-5 h-5 text-amber-600 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 text-[12.5px] leading-snug">
                          <div className="font-extrabold text-amber-900">
                            {dimensionWarning.titulo}
                          </div>
                          <p className="m-0 mt-0.5 font-semibold text-amber-800">
                            {dimensionWarning.mensaje}
                          </p>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

              <hr className="border-t border-slate-100 my-4" />

              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-[14px] font-extrabold">Acabado de Perfil</span>
                <span className="text-[12px] text-slate-500 mono">
                  {(() => {
                    const pct = getAjusteColorPerfilPct(params.color, taller.ajustesColorPerfilPct);
                    return pct > 0 ? `+${pct}% perfil` : 'Base (0%)';
                  })()}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {Object.values(COLORES_CONFIG).map((c) => {
                  const active = params.color === c.id;
                  const pct = getAjusteColorPerfilPct(c.id, taller.ajustesColorPerfilPct);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onChangeParams({ color: c.id as ColorId })}
                      className={`flex items-center gap-2 min-h-[48px] px-2.5 py-2 rounded-xl border text-left cursor-pointer ${
                        active ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <span
                        className="w-5 h-5 rounded-md border border-slate-300 shrink-0"
                        style={{ background: c.swatch }}
                      />
                      <div>
                        <span className={`block text-[12.5px] font-bold ${active ? 'text-blue-700' : 'text-slate-900'}`}>
                          {c.nombre}
                        </span>
                        <span className="block text-[11px] text-slate-500 mono">
                          {pct > 0 ? `+${pct}% perfil` : 'Incluido (0%)'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {!esMosq ? (
                <>
                  <hr className="border-t border-slate-100 my-4" />
                  <PanelRellenoSelector
                    value={params.relleno}
                    vidrioFallback={params.vidrio}
                    customPrices={taller.rellenoPreciosM2}
                    onChange={(nextSel, compatVidrio) =>
                      onChangeParams({ relleno: nextSel, vidrio: compatVidrio })
                    }
                    onUpdatePriceM2={onUpdateRellenoPrecioM2}
                  />
                </>
              ) : (
                <>
                  <hr className="border-t border-slate-100 my-4" />
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[12.5px]">
                    <strong className="block mb-1">Insumos de Mosquitero Calculados Automáticamente:</strong>
                    <div className="mono">
                      • Tela Mosquitera: <strong>{despiece.telaMosquiteraM2.toFixed(2)} m²</strong>
                    </div>
                    <div className="mono">
                      • Cola de rata / Vinil redondo: <strong>{despiece.colaDeRataM.toFixed(2)} m</strong>
                    </div>
                    {params.linea === 'mosq-corredizo' && (
                      <div className="mono">
                        • Carretillas de mosquitero: <strong>{despiece.carretillasMosq} pzas</strong>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Tarjeta Blanca: Lista de Cortes, Vidrio/Tela y Herrajes */}
          <div className="bg-white text-[#1E293B] border-[1.5px] border-slate-300 rounded-[18px] p-4 sm:p-5 shadow-xl">
            <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
              <div>
                <h2 className="m-0 text-[17px] font-extrabold">
                  {esMosq ? 'Lista de Cortes, Tela Mosquitera y Herrajes' : 'Lista de Cortes, Vidrio y Pijas'}
                </h2>
                <p className="m-0 text-[12px] text-slate-500">
                  {lineaCfg.nombre} · Aluminio: <span className="mono font-bold">{despiece.totalAluminioM.toFixed(2)} m/pza</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTolerancias((p) => !p)}
                className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[12px] font-bold cursor-pointer"
              >
                Ajustar descuentos
              </button>
            </div>

            {levCutsDraft && levCutsDraft.piezas.length > 0 && (
              <div
                id="trabajo-lev-jobs-panel"
                className="mb-3 p-3 rounded-2xl bg-slate-900/95 border border-cyan-500/35 text-slate-100"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div>
                    <strong className="block text-[12.5px] font-extrabold text-cyan-200">
                      📋 Trabajos del Levantamiento ({selectedLevJobs.length}/{levCutsDraft.piezas.length} seleccionados)
                    </strong>
                    <span className="block text-[11px] text-slate-300">
                      Marca los trabajos a incluir en el resumen de cortes o toca uno para cargarlo.
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11.5px] font-extrabold text-cyan-100 cursor-pointer select-none">
                    <input
                      id="chk-trabajo-select-all"
                      type="checkbox"
                      checked={selectedLevJobs.length === levCutsDraft.piezas.length}
                      onChange={(e) => toggleSelectAllLevJobs(e.target.checked)}
                      className="w-4 h-4 accent-cyan-400 cursor-pointer"
                    />
                    Seleccionar todos
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[210px] overflow-y-auto pr-0.5">
                  {levCutsDraft.piezas.map((p, idx) => {
                    const isChecked = selectedLevJobIds.includes(p.id);
                    const isLoaded = activeLevJobId === p.id;
                    return (
                      <div
                        key={p.id}
                        id={`trabajo-job-card-${p.id}`}
                        className={`rounded-xl p-2 border transition-all flex items-start gap-2 ${
                          isLoaded
                            ? 'bg-orange-500/15 border-orange-400 ring-1 ring-orange-400/50'
                            : isChecked
                              ? 'bg-cyan-500/15 border-cyan-400/70'
                              : 'bg-slate-800/70 border-slate-700 opacity-75'
                        }`}
                      >
                        <input
                          type="checkbox"
                          id={`chk-trabajo-job-${p.id}`}
                          checked={isChecked}
                          onChange={() => toggleSingleLevJob(p.id)}
                          aria-label={`Seleccionar ${p.tipo} para lista de cortes`}
                          className="mt-0.5 w-4 h-4 accent-cyan-400 cursor-pointer shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() => loadLevJobIntoTrabajo(p)}
                          className="flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer text-inherit"
                        >
                          <div className="text-[11.5px] font-extrabold text-white truncate">
                            #{idx + 1} {p.tipo} ×{p.cant}
                          </div>
                          <div className="mono text-[10.5px] text-cyan-200 font-bold">
                            {formatMedidaText(p)}
                            {p.area ? ` · ${p.area}` : ''}
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>

                {multiCutsSummary && selectedLevJobs.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-slate-700/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="mono text-emerald-300 font-bold">
                      Total seleccionados: {multiCutsSummary.totalAluminioM.toFixed(2)} m ·{' '}
                      {multiCutsSummary.tramos610Estimados} tramo(s) 6.10 m
                    </span>
                    {onOpenGlassOptimizerFromJobs && (
                      <button
                        type="button"
                        id="btn-trabajo-send-selected-vidrio"
                        onClick={() => onOpenGlassOptimizerFromJobs(selectedLevJobs)}
                        className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-extrabold text-[11px] cursor-pointer"
                      >
                        ✂️ Enviar a Vidrio 2D
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 mb-2 rounded-[11px] bg-blue-50 border border-blue-200">
              <label htmlFor="sel-formula-corte" className="text-[12px] font-extrabold text-blue-700 whitespace-nowrap">
                Fórmula de Corte Activa:
              </label>
              <select
                id="sel-formula-corte"
                value={selectedFormulaId}
                onChange={(e) => handleSelectFormula(e.target.value)}
                className="flex-1 min-w-[160px] min-h-[36px] rounded-lg border border-slate-200 px-2.5 text-[12.5px] font-semibold bg-white"
              >
                <optgroup label="Fórmulas de la App">
                  <option value="std">Estándar Nacional</option>
                  <option value="carr-adj">Con Carretilla Ajustable</option>
                  <option value="corte-45">Corte 45°</option>
                </optgroup>
                {formulas.length > 0 && (
                  <optgroup label="Mis Fórmulas Personalizadas">
                    {formulas.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nombre}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <button
              type="button"
              id="btn-formula-trigger"
              onClick={onOpenFormulaModal}
              className="w-full min-h-[44px] mb-3 px-4 py-2.5 rounded-xl border-[1.5px] border-emerald-500 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-[13px] font-extrabold cursor-pointer shadow-sm transition-colors"
            >
              + Crear mi propia fórmula de corte
            </button>

            {showTolerancias && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 mb-3.5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[12px] font-extrabold">Tolerancias de corte (cm)</span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeParams({
                        tolerancias: getToleranciasDefaultParaLinea(
                          params.linea,
                          taller.toleranciasPorLinea
                        ),
                      })
                    }
                    className="text-[12px] font-bold text-blue-600 cursor-pointer"
                  >
                    Restablecer
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(
                    [
                      ['marcoH', '− Marco Horiz.'],
                      ['hojaV', '− Hoja Vert.'],
                      ['hojaH', '− Hoja Horiz.'],
                      ['vidAncho', '− Vidrio/Tela Ancho'],
                      ['vidAlto', '− Vidrio/Tela Alto'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <div key={k}>
                      <label className="block text-[11px] text-slate-500 mb-1">{lbl}</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={params.tolerancias[k]}
                        onChange={(e) =>
                          onChangeParams({
                            tolerancias: {
                              ...params.tolerancias,
                              [k]: Math.max(0, Number(e.target.value) || 0),
                            },
                          })
                        }
                        className="w-full min-h-[36px] px-2 py-1 rounded-lg border border-slate-200 mono text-[12px] bg-white"
                      />
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onOpenFormulaModal}
                  className="w-full min-h-[40px] mt-2.5 px-3 py-2 rounded-[10px] border border-emerald-400 bg-emerald-100 hover:bg-emerald-200 text-emerald-900 text-[12.5px] font-extrabold cursor-pointer"
                >
                  💾 Guardar como mi Fórmula Personalizada
                </button>
              </div>
            )}

            <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl mb-3.5">
              <button
                type="button"
                id="tab-perfiles"
                onClick={() => setDespieceTab('perfiles')}
                className={`min-h-[38px] rounded-lg text-[12.5px] font-bold cursor-pointer ${
                  despieceTab === 'perfiles' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
                }`}
              >
                Perfiles ({despiece.perfiles.length})
              </button>
              <button
                type="button"
                id="tab-vidrios"
                onClick={() => setDespieceTab('vidrios')}
                className={`min-h-[38px] rounded-lg text-[12.5px] font-bold cursor-pointer ${
                  despieceTab === 'vidrios' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
                }`}
              >
                {esMosq ? 'Tela (m²)' : `Vidrios (${despiece.vidrios.reduce((s, v) => s + v.pzas, 0)})`}
              </button>
              <button
                type="button"
                id="tab-herrajes"
                onClick={() => setDespieceTab('herrajes')}
                className={`min-h-[38px] rounded-lg text-[12.5px] font-bold cursor-pointer ${
                  despieceTab === 'herrajes' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
                }`}
              >
                Herrajes ({despiece.herrajes.length})
              </button>
            </div>

            <div
              id="trabajo-precut-warning"
              className="mb-3 px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11.5px] font-semibold leading-snug"
            >
              {PRE_CUT_WARNING_TEXT}
            </div>

            {despieceTab === 'perfiles' && (
              <div>
                <div className="overflow-x-auto max-w-full">
                  <table className="w-full border-collapse text-[13.5px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-[12px] text-slate-500">
                        <th className="text-left py-2 px-1">Perfil</th>
                        <th className="text-center py-2 px-1">Pzas</th>
                        <th className="text-center py-2 px-1">Corte</th>
                        <th className="text-right py-2 px-1">Medida</th>
                      </tr>
                    </thead>
                    <tbody>
                      {despiece.perfiles.map((p, idx) => (
                        <tr key={idx} className="border-b border-slate-100">
                          <td className="py-2.5 px-1">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <button
                                type="button"
                                data-preserve-light="true"
                                onClick={() => onOpenPerfilModal(p.perfilId)}
                                title="Ver detalle y subir foto real del perfil"
                                className="w-9 h-9 rounded-lg bg-white border border-slate-300 hover:border-blue-500 inline-flex items-center justify-center shrink-0 p-0.5 cursor-pointer overflow-hidden"
                              >
                                <PerfilSectionSvg
                                  perfilId={p.perfilId}
                                  fotoRealUrl={resolveRealCatalogCropForProfile({
                                    perfilId: p.perfilId,
                                    codigo: p.nombre,
                                    perfilNombre: p.nombre,
                                    brandId: selectedBrandId,
                                    linea: params.linea,
                                    cloudPerfiles: globalCatalogPerfiles,
                                    fallbackWorkshopFotoUrl: getPerfilFotoUrl(
                                      perfilFotos,
                                      p.perfilId,
                                      params.linea
                                    ),
                                  })}
                                  size={32}
                                />
                              </button>
                              <div className="min-w-0">
                                <strong className="block text-slate-900 break-words">{p.nombre}</strong>
                                <span className="block text-[11.5px] text-slate-500 break-words">{p.funcion}</span>
                              </div>
                            </div>
                          </td>
                          <td className="text-center mono font-bold">{p.pzas}</td>
                          <td className="text-center mono">{p.angulo}</td>
                          <td className="text-right mono font-extrabold text-blue-600 whitespace-nowrap">
                            {p.medidaCm.toFixed(1)} cm
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[12px] text-slate-500 mono mt-3 mb-0">
                  Total aluminio: {despiece.totalAluminioM.toFixed(2)} m · {despiece.tramos610} tramo(s) de 6.10 m
                </p>

                {(() => {
                  const cfg2HLabel = getConfiguracionHojasLabel({
                    categoria,
                    linea: params.linea,
                    apertura: params.apertura,
                    hojas: params.hojas,
                    configuracionHojas: params.configuracionHojas,
                    dobleCorrediza: params.dobleCorrediza,
                  });
                  const trabajoLabel = [etiquetaPieza || lineaCfg.nombre, cfg2HLabel]
                    .filter(Boolean)
                    .join(' · ');
                  const trabajoOpt = buildDespieceTramos1D(
                    despiece.perfiles,
                    trabajoLabel,
                    taller.optimizador,
                    { linea: params.linea, color: params.color }
                  );
                  const isMarcoL3Corrediza = shouldRenderMarcoPerimetralL3Card({
                    isDemoExample,
                    linea: params.linea,
                    apertura: params.apertura,
                  });
                  const marcoL3Opt = isMarcoL3Corrediza
                    ? buildMarcoPerimetralL3Optimization({
                        perfiles: adaptTrabajoPerfilesToMarcoL3Rows(despiece.perfiles, {
                          linea: params.linea,
                          color: params.color,
                        }),
                        brandId: params.marca || selectedBrandId,
                        conMosquitero: Boolean(params.conMosquitero),
                        colorCompatible: params.color,
                        largoBarraCm: taller.optimizador?.largoBarraCm,
                        despuntePorExtremoCm: taller.optimizador?.despuntePorExtremoCm,
                        kerfCm: taller.optimizador?.kerfCm,
                        umbralRetazoUtilCm: taller.optimizador?.umbralSobranteUsableCm || 45,
                      })
                    : null;
                  return (
                    <>
                      {!isDemoExample && marcoL3Opt && marcoL3Opt.perfilesMarco.length > 0 && (
                        <MarcoPerimetralL3OptimizationCard
                          id="trabajo-marco-perimetral-l3-opt"
                          optimization={marcoL3Opt}
                          compact
                        />
                      )}
                      <CollapsibleAccordion
                        id="acc-trabajo-tramos-610"
                        title={`✂️ Tramos de 6.10 m ya acomodados (${trabajoOpt.tramos610Totales} ${trabajoOpt.tramos610Totales === 1 ? 'barra' : 'barras'} · ${Math.round(trabajoOpt.aprovechamientoGlobalPct)}% uso)`}
                        summary={
                          cfg2HLabel
                            ? `${cfg2HLabel} · Toca para desplegar las tarjetas gráficas de cortes barra por barra`
                            : 'Toca para desplegar las tarjetas gráficas de cortes barra por barra'
                        }
                        open={accTrabajoTramosOpen}
                        onToggle={() => setAccTrabajoTramosOpen((p) => !p)}
                        tone="light"
                        className="mt-3"
                      >
                        <Tramos610AcomodadosSection
                          id="trabajo-tramos-610-acomodados"
                          optimizacion={trabajoOpt}
                          defaultAcabado={COLORES_CONFIG[params.color]?.corto || 'Natural'}
                          compact
                          onSelectPerfil={(card) => onOpenPerfilModal(card.perfilId)}
                        />
                      </CollapsibleAccordion>
                    </>
                  );
                })()}
              </div>
            )}

            {despieceTab === 'vidrios' && (
              <div className="flex flex-col gap-2.5">
                {despiece.vidrios.map((v, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <strong className="block text-[13.5px]">{v.nombre}</strong>
                      <span className="text-[12px] text-slate-500">
                        {v.pzas} pza(s) · {v.espesorLabel}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block mono font-extrabold text-blue-600 text-[14px]">
                        {v.anchoCm} × {v.altoCm} cm
                      </span>
                      <span className="mono text-[11.5px] text-slate-500">{v.areaM2.toFixed(2)} m²</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {despieceTab === 'herrajes' && (
              <div className="flex flex-col gap-2">
                {despiece.herrajes.map((h, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <strong className="block text-[13px] text-slate-900">{h.nombre}</strong>
                      <span className="text-[11.5px] text-slate-500">{h.detalle}</span>
                    </div>
                    <span className="mono font-extrabold text-blue-700 text-[13.5px] whitespace-nowrap">
                      {h.cantidad} {h.unidad}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <hr className="border-t border-slate-100 my-4" />
            <div className="flex gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setWorkTab('cotizacion')}
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-[13.5px] cursor-pointer"
              >
                Ir a Cotización →
              </button>
              <button
                type="button"
                onClick={() => void handleExportPdfTecnico()}
                className="min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 font-bold text-[13px] cursor-pointer"
              >
                PDF Taller
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PESTAÑA B: COTIZACIÓN */}
      {workTab === 'cotizacion' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5 items-start">
          <div className="bg-white text-[#1E293B] border-[1.5px] border-slate-300 rounded-[18px] p-4 sm:p-5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="text-[14px] font-extrabold">Cálculo de Costo y Ajustes</span>
              <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl w-full sm:w-[270px]">
                <button
                  type="button"
                  id="btn-modo-perfiles"
                  onClick={() => onChangeModoPrecio('perfiles')}
                  className={`min-h-[34px] rounded-lg text-[11.5px] font-bold cursor-pointer px-1.5 ${
                    modoPrecio === 'perfiles' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Por perfiles
                </button>
                <button
                  type="button"
                  id="btn-modo-m2"
                  onClick={() => onChangeModoPrecio('m2')}
                  className={`min-h-[34px] rounded-lg text-[11.5px] font-bold cursor-pointer px-1.5 ${
                    modoPrecio === 'm2' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Por m²
                </button>
                <button
                  type="button"
                  id="btn-modo-base"
                  onClick={() => onChangeModoPrecio('base')}
                  className={`min-h-[34px] rounded-lg text-[11.5px] font-bold cursor-pointer px-1.5 ${
                    modoPrecio === 'base' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Precio base
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {modoPrecio === 'perfiles' ? (
                <div>
                  <label htmlFor="inp-utilidad-trabajo" className="block text-[12px] font-bold text-slate-500 mb-1.5">
                    % Utilidad / Mano de Obra
                  </label>
                  <input
                    id="inp-utilidad-trabajo"
                    type="number"
                    min={0}
                    max={200}
                    step={5}
                    value={taller.utilidadManoObraPct ?? 35}
                    onChange={(e) =>
                      onChangeUtilidadManoObraPct?.(
                        Math.max(0, Math.min(200, Number(e.target.value) || 0))
                      )
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 mono text-[14.5px] font-semibold"
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor="inp-precio" className="block text-[12px] font-bold text-slate-500 mb-1.5">
                    {modoPrecio === 'm2' ? 'Base por m² ($ MXN)' : 'Precio unitario fijo ($ MXN)'}
                  </label>
                  <input
                    id="inp-precio"
                    type="number"
                    min={0}
                    step={50}
                    value={precioInput}
                    onChange={(e) => onChangePrecioInput(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 mono text-[14.5px] font-semibold"
                  />
                </div>
              )}

              <div>
                <span className="block text-[12px] font-bold text-slate-500 mb-1.5">
                  Cantidad (pzas) {!proActive && <span className="text-amber-600">🔒 PRO +1</span>}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeParams({ cantidad: Math.max(1, params.cantidad - 1) })}
                    className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 text-[18px] font-bold cursor-pointer"
                  >
                    −
                  </button>
                  <div className="w-full min-h-[44px] rounded-xl border border-slate-200 flex items-center justify-center mono font-bold">
                    {params.cantidad}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!proActive) {
                        onOpenPro();
                        return;
                      }
                      onChangeParams({ cantidad: params.cantidad + 1 });
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 text-[18px] font-bold cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-3">
              <label htmlFor="inp-area" className="block text-[12px] font-bold text-slate-500 mb-1.5">
                Área / Habitación {!proActive && <span className="text-amber-600">🔒 PRO</span>}
              </label>
              <input
                id="inp-area"
                type="text"
                value={areaText}
                onChange={(e) => onChangeAreaText(e.target.value)}
                placeholder="Ej. Sala, Cocina"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-[13.5px] font-semibold"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {AREAS_SUGERIDAS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => onChangeAreaText(a)}
                    className={`px-2.5 py-1.5 rounded-lg text-[12px] font-bold cursor-pointer ${
                      areaText === a ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
              <div>
                <label htmlFor="inp-etiqueta-pieza" className="block text-[12px] font-bold text-slate-500 mb-1.5">
                  Etiqueta / No. de pieza
                </label>
                <input
                  id="inp-etiqueta-pieza"
                  type="text"
                  value={etiquetaPieza}
                  onChange={(e) => onChangeEtiquetaPieza(e.target.value)}
                  placeholder="Ej. Ventana 1, Mosquitero Sala"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-[13.5px] font-semibold"
                />
              </div>
              <div>
                <label htmlFor="inp-extra-pct" className="block text-[12px] font-bold text-slate-500 mb-1.5">
                  % extra por pieza {!proActive && <span className="text-amber-600">🔒 PRO</span>}
                </label>
                <input
                  id="inp-extra-pct"
                  type="number"
                  min={0}
                  max={500}
                  value={extraPct}
                  onChange={(e) => {
                    if (!proActive) {
                      onOpenPro();
                      return;
                    }
                    onChangeExtraPct(Math.max(0, Number(e.target.value) || 0));
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 mono text-[14.5px] font-semibold"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 mt-3.5 text-[13px] font-semibold text-slate-800">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cobrarMinM2}
                  onChange={(e) => onChangeCobrarMinM2(e.target.checked)}
                />
                Cobrar mínimo 1.00 m²
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={incluirIva}
                  onChange={(e) => onChangeIncluirIva(e.target.checked)}
                />
                Incluir IVA (16%)
              </label>
            </div>

            {/* Selector de Herrajes e Insumos Adicionales */}
            <div
              id="card-herrajes-adicionales-cotizador"
              className="mt-4 pt-3.5 border-t border-slate-200"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div>
                  <h3 className="m-0 text-[13.5px] font-extrabold text-slate-900">
                    Herrajes e Insumos Adicionales (Selladores, Remaches Pop, etc.)
                  </h3>
                  <p className="m-0 text-[11.5px] text-slate-500">
                    Agrega insumos del catálogo a esta cotización con precio editable
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-6">
                  <label
                    htmlFor="sel-cotizador-herraje-extra"
                    className="block text-[11px] font-bold text-slate-500 mb-1"
                  >
                    Insumo / Herraje del catálogo
                  </label>
                  <select
                    id="sel-cotizador-herraje-extra"
                    value={selectedExtraHerrajeId}
                    onChange={(e) => setSelectedExtraHerrajeId(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-2.5 text-[12.5px] font-semibold bg-white text-slate-900"
                  >
                    {HERRAJES_INVENTARIO_CATALOGO.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.nombre} ({h.unidad}) — ${getHerrajeCatalogPrice(h, taller.herrajesPrecios)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="inp-cotizador-herraje-qty"
                    className="block text-[11px] font-bold text-slate-500 mb-1"
                  >
                    Cant.
                  </label>
                  <input
                    id="inp-cotizador-herraje-qty"
                    type="number"
                    min={1}
                    step={1}
                    value={extraHerrajeQty}
                    onChange={(e) => setExtraHerrajeQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-2 text-center mono text-[13px] font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="inp-cotizador-herraje-precio"
                    className="block text-[11px] font-bold text-slate-500 mb-1"
                  >
                    Precio ($)
                  </label>
                  <input
                    id="inp-cotizador-herraje-precio"
                    type="number"
                    min={0}
                    step={1}
                    value={extraHerrajePrice}
                    onChange={(e) => setExtraHerrajePrice(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-2 text-right mono text-[13px] font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="button"
                    id="btn-cotizador-add-herraje"
                    onClick={handleAddExtraHerraje}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-extrabold cursor-pointer"
                  >
                    + Agregar
                  </button>
                </div>
              </div>

              {Array.isArray(params.herrajesAdicionales) && params.herrajesAdicionales.length > 0 && (
                <div className="mt-2.5 flex flex-col gap-1.5">
                  {params.herrajesAdicionales.map((item) => (
                    <div
                      key={item.id}
                      data-cotizador-extra-herraje={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[12px]"
                    >
                      <div className="min-w-0 flex-1">
                        <strong className="text-slate-900">{item.nombre}</strong>
                        <span className="ml-1.5 text-[11px] text-slate-500">({item.unidad})</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          step={1}
                          aria-label={`Cantidad de ${item.nombre}`}
                          value={item.cantidad}
                          onChange={(e) =>
                            handleUpdateExtraHerraje(item.id, {
                              cantidad: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="w-14 h-7 rounded-md border border-slate-300 bg-white text-center mono text-[12px] font-bold"
                        />
                        <span className="text-slate-400">× $</span>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          aria-label={`Precio de ${item.nombre}`}
                          value={item.precioUnitario}
                          onChange={(e) =>
                            handleUpdateExtraHerraje(item.id, {
                              precioUnitario: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-16 h-7 rounded-md border border-slate-300 bg-white text-right px-1.5 mono text-[12px] font-bold"
                        />
                        <span className="mono font-extrabold text-blue-700 min-w-[60px] text-right">
                          {formatMXN(item.cantidad * item.precioUnitario)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveExtraHerraje(item.id)}
                          aria-label={`Quitar ${item.nombre}`}
                          className="w-7 h-7 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-extrabold cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white text-[#1E293B] border-[1.5px] border-slate-300 rounded-[18px] p-4 sm:p-5 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="m-0 text-[17px] font-extrabold">Resumen de Pieza Actual</h2>
                <p className="m-0 text-[12px] text-slate-500">
                  {params.cantidad} pza(s) · {lineaCfg.nombre} · {colorCfg.nombre}
                </p>
              </div>
              <span className="mono text-[13px] font-extrabold text-blue-600">
                {cot.areaCobradaM2.toFixed(2)} m²
              </span>
            </div>

            <div className="border-y border-slate-100 py-2.5 my-3 flex flex-col gap-1.5 text-[13.5px] text-slate-600">
              {modoPrecio === 'perfiles' ? (
                <>
                  <div className="flex justify-between">
                    <span>Aluminio real ({lineaCfg.nombre} · {colorCfg.nombre})</span>
                    <span className="mono font-bold text-slate-900">
                      {formatMXN(cot.costoAluminioReal ?? 0)}
                    </span>
                  </div>
                  {(cot.desglosePerfiles ?? []).length > 0 && (
                    <div
                      id="cot-desglose-perfiles"
                      className="rounded-xl bg-slate-50 border border-slate-200/80 px-2.5 py-2 my-0.5 flex flex-col gap-1 text-[11.5px]"
                    >
                      <div className="font-extrabold text-slate-700 text-[11px] uppercase tracking-wide">
                        Desglose real de perfiles (sin inflar piezas)
                      </div>
                      {(cot.desglosePerfiles ?? []).map((row, idx) => (
                        <div
                          key={`${row.perfilId}-${idx}`}
                          className="flex items-center justify-between gap-2 text-slate-600"
                        >
                          <span className="min-w-0 truncate">
                            {row.nombre} ({row.pzas}×{row.medidaCm} cm · {row.metrosLineales.toFixed(2)} m)
                          </span>
                          <span className="mono font-semibold text-slate-800 shrink-0 whitespace-nowrap">
                            {formatMXN(row.costoTotal)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>{esMosq ? 'Malla / mosquitero' : `Panel ${rellenoLabel}`}</span>
                    <span className="mono font-bold text-slate-900">
                      {formatMXN(cot.costoVidrioReal ?? 0)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Herrajes reales ({params.apertura})</span>
                    <span className="mono font-bold text-slate-900">
                      {formatMXN(cot.costoHerrajesReal ?? 0)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Utilidad y Mano de Obra ({cot.utilidadManoObraPct ?? taller.utilidadManoObraPct ?? 35}%)</span>
                    <span className="mono font-bold text-emerald-700">
                      {formatMXN(cot.utilidadManoObraMonto ?? 0)}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex justify-between">
                    <span>
                      Base {lineaCfg.nombre} ({modoPrecio === 'm2' ? `${formatMXN(cot.tarifaBaseM2)}/m²` : 'fijo'})
                    </span>
                    <span className="mono font-bold text-slate-900">
                      {formatMXN(modoPrecio === 'm2' ? cot.areaCobradaM2 * cot.tarifaBaseM2 * params.cantidad : cot.subtotalPiezas)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Acabado {colorCfg.nombre}</span>
                    <span className="mono font-bold text-slate-900">
                      {formatMXN(modoPrecio === 'm2' ? cot.areaCobradaM2 * cot.extraColorM2 * params.cantidad : 0)}
                    </span>
                  </div>
                  {!esMosq && (
                    <div className="flex justify-between">
                      <span>Panel {rellenoLabel}</span>
                      <span className="mono font-bold text-slate-900">
                        {formatMXN(
                          cot.montoExtraVidrio ??
                            (modoPrecio === 'm2' ? cot.areaCobradaM2 * cot.extraVidrioM2 * params.cantidad : 0)
                        )}
                      </span>
                    </div>
                  )}
                </>
              )}
              {cot.extraPctMonto > 0 && (
                <div className="flex justify-between">
                  <span>Extra ({extraPct}%)</span>
                  <span className="mono font-bold text-slate-900">{formatMXN(cot.extraPctMonto)}</span>
                </div>
              )}
              {(cot.herrajesAdicionalesMonto || 0) > 0 && (
                <div className="flex justify-between">
                  <span>Herrajes / Insumos adicionales</span>
                  <span className="mono font-bold text-slate-900">
                    {formatMXN(cot.herrajesAdicionalesMonto || 0)}
                  </span>
                </div>
              )}
              {cot.ivaMonto > 0 && (
                <div className="flex justify-between">
                  <span>IVA (16%)</span>
                  <span className="mono font-bold text-slate-900">{formatMXN(cot.ivaMonto)}</span>
                </div>
              )}
            </div>

            <div className="flex justify-between items-baseline font-extrabold pt-1">
              <span>Total pieza actual</span>
              <span className="mono text-[25px] text-blue-600">{formatMXN(cot.totalFinal)}</span>
            </div>

            <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-[11.5px] font-extrabold text-emerald-800 mb-1">
                RESUMEN INTERNO TALLER (Desc. Distribuidor: {taller.descDistribuidorPct}%)
              </div>
              <div className="flex justify-between text-[12px] text-emerald-900">
                <span>Costo real material ({despiece.tramos610} tramos + {esMosq ? 'malla' : 'cristal'} + herrajes)</span>
                <strong className="mono">{formatMXN(cot.costoMaterialEstimado)}</strong>
              </div>
              <div className="flex justify-between text-[13px] text-emerald-700 mt-0.5">
                <strong>Ganancia libre aproximada</strong>
                <strong className="mono">
                  {formatMXN(cot.gananciaLibre)} ({cot.margenPct}%)
                </strong>
              </div>
            </div>

            {editingPartidaId && (
              <div className="mt-2.5 px-3 py-2 rounded-[10px] bg-amber-100 text-amber-900 text-[12px] font-bold flex items-center justify-between gap-2">
                <span>Editando partida existente de la Hoja</span>
                <button
                  type="button"
                  onClick={onCancelarEdicion}
                  className="underline font-extrabold cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            )}

            <button
              type="button"
              id="btn-agregar-obra"
              onClick={() => {
                const gate = evaluateFreeQuoteGate({
                  hasUnlimitedAccess: effectiveHasUnlimitedQuotes,
                  usedCount: freeQuotesUsed,
                  isUpdatingExisting: Boolean(editingPartidaId),
                });
                if (!gate.allowed) {
                  if (onOpenFreeQuoteLimitModal) {
                    onOpenFreeQuoteLimitModal();
                  } else {
                    onOpenPro();
                  }
                  return;
                }
                onAgregarObra();
              }}
              className="w-full min-h-[50px] mt-3.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-[14px] cursor-pointer"
            >
              {editingPartidaId
                ? '✓ Guardar Cambios en Hoja de Cotización'
                : '+ Agregar a Hoja de Cotización'}
            </button>

            <hr className="border-t border-slate-100 my-4" />

            <div className="mb-3">
              <label htmlFor="inp-referencia" className="block text-[12px] font-bold text-slate-500 mb-1.5">
                Referencia rápida / Guardar en historial
              </label>
              <div className="flex gap-2">
                <input
                  id="inp-referencia"
                  type="text"
                  value={referencia}
                  onChange={(e) => onChangeReferencia(e.target.value)}
                  placeholder="Ej. Ventana sala Casa Sr. López"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-[13.5px] font-semibold"
                />
                <button
                  type="button"
                  onClick={onGuardarHistorial}
                  className="min-h-[44px] px-4 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 font-bold text-[13px] cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={copiarWhatsApp}
                className="min-h-[46px] px-4 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-[14px] cursor-pointer"
              >
                Copiar para WhatsApp
              </button>
              <button
                type="button"
                onClick={() => void handleExportPdfTecnico()}
                className="min-h-[46px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 font-bold text-[13px] cursor-pointer"
              >
                PDF Técnico Taller
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
