import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AjusteDescuentosConfig,
  buildHojaShoppingList,
  buildHojaShoppingListWhatsAppText,
  buildWhatsAppDirectUrl,
  COLORES_CONFIG,
  ColorId,
  ConfiguracionHojasCorrediza,
  consolidarMaterialesObra,
  CorteVidrio,
  LineaId,
  OptimizadorConfig,
  PanelRellenoSelection,
  PartidaObra,
  PRE_CUT_WARNING_TEXT,
  resolveOptimizadorConfig,
  round2,
  VidrioId,
} from '../utils/alumineroLogic';
import {
  aggregateModulacionJobs,
  buildPartidasFromModulacionSelection,
  calcularModulacionCortes,
  calculateTotalAluminioMetros,
  consolidateSectionCutRows,
  formatResumenPerfilesCortes,
  getModulacionSeccionesMeta,
  getPerfilesBaseModulacion,
  MODULACION_MODELOS,
  MODULACION_SERIES,
  MODULACION_SUBLINEAS,
  ModulacionCategoria,
  ModulacionModeloId,
  ModulacionMultiJobInput,
  ModulacionSerieId,
  ModulacionSublineaId,
  optimizarPartidasTramos1D,
  optimizarTramos1D,
  PuertaBatienteMarcoClave,
  PuertaBatienteVariante,
  resolveHerramientasTallerPartidas,
  resolveModulacionConfigHojas,
} from '../utils/modulacionLogic';
import {
  pushHistoryOverlay,
  removeHistoryOverlay,
} from '../utils/historyOverlayStack';
import {
  DEFAULT_TALLER,
  HojaState,
  loadGlobalCatalogCache,
  loadGlobalCatalogCacheAsync,
  ObraAprobadaApartado,
  peekNextCotizacionFolio,
  SobranteItem,
  TallerConfig,
} from '../utils/storageHelpers';
import {
  formatMedidaText,
  formatPiezaSpecs,
  formatVidrioLabelForModulacion,
  LEV_KEYS,
  LevantamientoDraft,
  LevantamientoPieza,
  mergePiezaSpecsAndNotes,
  normalizeLevantamientoDraft,
  resolveColorAluminioFromLevantamiento,
  resolveHojasFromLevantamiento,
  resolveLineaFromLevantamiento,
  resolveMosquiteroFromLevantamiento,
  resolveVidrioFromLevantamiento,
} from '../utils/levantamientoLogic';
import { CollapsibleAccordion } from './CollapsibleAccordion';
import { MisLineasQuickBar } from './MisLineasSelector';
import { PerfilSectionSvg } from './PerfilSectionSvg';
import { PuertaBatienteSerie3SpecCard } from './PuertaBatienteSerie3SpecCard';
import { PerfilZoomData, PerfilZoomModal } from './PerfilZoomModal';
import { Tramos610AcomodadosSection } from './Tramos610AcomodadosSection';
import { SobrantesSugerenciasSection } from './SobrantesSugerenciasSection';
import { analyzeSobrantesForCurrentQuote } from '../utils/sobrantesMatcher';
import {
  filterAndSortModulacionSeries,
  getMatchedModulacionSerieIds,
  WorkLineId,
} from '../utils/misLineasLogic';
import {
  cleanOfficialProfileClaveDisplay,
  type CloudCatalogPerfilDoc,
  resolveRealCatalogCropForProfile,
} from '../utils/catalogFilterHelpers';
import { fetchGlobalCatalogSnapshot } from '../utils/catalogCloudService';
import {
  loadPreferredBrand,
  MIS_MARCA_UPDATED_EVENT,
  savePreferredBrand,
} from '../utils/brandLineCatalogLogic';
import { AlertTriangle, ChevronDown } from 'lucide-react';
import { evaluatePreventiveDimensionWarning } from '../utils/dimensionLimitsLogic';
import { useDynamicCatalogBrands } from './BrandCatalogPreviewStrip';

interface ModulacionCortesViewProps {
  tarifasBase: Partial<Record<LineaId, number>>;
  proActive: boolean;
  sobrantes: SobranteItem[];
  partidas?: PartidaObra[];
  autoOpenDespieceToken?: number;
  onAddSobrante: (item: Omit<SobranteItem, 'id' | 'fecha'>) => void;
  onSendToHoja: (partida: PartidaObra, goToHoja: boolean) => boolean | void;
  onSendVidriosToOptimizer?: (vidrios: CorteVidrio[]) => void;
  step?: 1 | 2 | 3 | 4 | 5;
  paso5Tab?: 'cortes' | 'tramos';
  mosquiteroModalOpen?: boolean;
  onNavigateModState?: (patch: {
    step?: 1 | 2 | 3 | 4 | 5;
    paso5Tab?: 'cortes' | 'tramos';
    mosquiteroModalOpen?: boolean;
  }) => void;
  onPushSubModal?: (sub: 'zoomPerfil') => void;
  onRequestBack?: () => void;
  onRegisterCloseSubModal?: (fn: (() => void) | null) => void;
  ajusteDescuentos?: Partial<AjusteDescuentosConfig>;
  optimizadorConfig?: Partial<OptimizadorConfig>;
  inventarioPreciosUnitarios?: Record<string, number>;
  herrajesPrecios?: Record<string, number>;
  utilidadManoObraPct?: number;
  descDistribuidorPct?: number;
  precioListaTramo?: number;
  catalogVigenciaLabel?: string;
  hoja?: HojaState;
  taller?: TallerConfig;
  inventario?: Record<string, number>;
  obrasAprobadas?: ObraAprobadaApartado[];
  misLineas?: WorkLineId[];
  onOpenMisLineasModal?: () => void;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

const ModelSvgIllustration: React.FC<{ modeloId: ModulacionModeloId }> = ({ modeloId }) => {
  if (modeloId === 'win-corrediza') {
    return (
      <svg viewBox="0 0 140 96" className="w-full h-[88px] block" aria-hidden="true">
        <rect x="14" y="10" width="112" height="76" rx="2" fill="#EFF6FF" stroke="#1E3A8A" strokeWidth="2.4" />
        <rect x="20" y="16" width="50" height="64" fill="#DBEAFE" stroke="#2563EB" strokeWidth="1.5" />
        <rect x="70" y="16" width="50" height="64" fill="#BFDBFE" stroke="#1D4ED8" strokeWidth="1.5" />
        <line x1="70" y1="12" x2="70" y2="84" stroke="#1E3A8A" strokeWidth="1.8" />
        <path d="M36 48h18m-5-4 5 4-5 4" stroke="#1D4ED8" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M104 48H86m5-4-5 4 5 4" stroke="#1D4ED8" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (modeloId === 'win-proyeccion') {
    return (
      <svg viewBox="0 0 140 96" className="w-full h-[88px] block" aria-hidden="true">
        <rect x="22" y="10" width="96" height="76" rx="2" fill="#EFF6FF" stroke="#1E3A8A" strokeWidth="2.4" />
        <rect x="28" y="16" width="84" height="64" fill="#DBEAFE" stroke="#2563EB" strokeWidth="1.5" />
        <polyline points="28,16 70,80 112,16" fill="none" stroke="#1D4ED8" strokeWidth="1.6" strokeDasharray="4 3" />
        <path d="M70 52v18m-5-5 5 5 5-5" stroke="#1D4ED8" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (modeloId === 'win-abatible') {
    return (
      <svg viewBox="0 0 140 96" className="w-full h-[88px] block" aria-hidden="true">
        <rect x="22" y="10" width="96" height="76" rx="2" fill="#EFF6FF" stroke="#1E3A8A" strokeWidth="2.4" />
        <rect x="28" y="16" width="84" height="64" fill="#DBEAFE" stroke="#2563EB" strokeWidth="1.5" />
        <polyline points="28,16 112,48 28,80" fill="none" stroke="#1D4ED8" strokeWidth="1.6" strokeDasharray="4 3" />
        <rect x="102" y="42" width="4" height="12" rx="1.5" fill="#1E3A8A" />
      </svg>
    );
  }
  if (modeloId === 'win-fija') {
    return (
      <svg viewBox="0 0 140 96" className="w-full h-[88px] block" aria-hidden="true">
        <rect x="20" y="10" width="100" height="76" rx="2" fill="#EFF6FF" stroke="#1E3A8A" strokeWidth="2.4" />
        <rect x="27" y="17" width="86" height="62" fill="#DBEAFE" stroke="#2563EB" strokeWidth="1.5" />
        <line x1="40" y1="28" x2="64" y2="52" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
        <line x1="56" y1="28" x2="72" y2="44" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
        <text x="70" y="68" textAnchor="middle" fill="#1E40AF" fontSize="10" fontWeight="800">FIJO</text>
      </svg>
    );
  }
  if (modeloId === 'win-sifon') {
    return (
      <svg viewBox="0 0 140 96" className="w-full h-[88px] block" aria-hidden="true">
        <rect x="22" y="10" width="96" height="76" rx="2" fill="#EFF6FF" stroke="#1E3A8A" strokeWidth="2.4" />
        <rect x="28" y="16" width="84" height="32" fill="#BFDBFE" stroke="#2563EB" strokeWidth="1.5" />
        <rect x="28" y="50" width="84" height="30" fill="#DBEAFE" stroke="#2563EB" strokeWidth="1.5" />
        <line x1="34" y1="25" x2="106" y2="25" stroke="#1D4ED8" strokeWidth="1.6" />
        <line x1="34" y1="34" x2="106" y2="34" stroke="#1D4ED8" strokeWidth="1.6" />
        <line x1="34" y1="43" x2="106" y2="43" stroke="#1D4ED8" strokeWidth="1.6" />
        <polyline points="28,80 70,50 112,80" fill="none" stroke="#1D4ED8" strokeWidth="1.6" strokeDasharray="4 3" />
      </svg>
    );
  }
  if (modeloId === 'win-guillotina') {
    return (
      <svg viewBox="0 0 140 96" className="w-full h-[88px] block" aria-hidden="true">
        <rect x="24" y="8" width="92" height="80" rx="2" fill="#EFF6FF" stroke="#1E3A8A" strokeWidth="2.4" />
        <rect x="30" y="14" width="80" height="34" fill="#BFDBFE" stroke="#2563EB" strokeWidth="1.5" />
        <rect x="30" y="48" width="80" height="34" fill="#DBEAFE" stroke="#1D4ED8" strokeWidth="1.5" />
        <path d="M70 72V56m-4 4 4-4 4 4" stroke="#1E3A8A" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M70 22v16m-4-4 4 4 4-4" stroke="#1E3A8A" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (modeloId === 'door-corrediza') {
    return (
      <svg viewBox="0 0 140 96" className="w-full h-[88px] block" aria-hidden="true">
        <rect x="18" y="6" width="104" height="84" rx="2" fill="#EEF2FF" stroke="#312E81" strokeWidth="2.4" />
        <rect x="24" y="12" width="46" height="74" fill="#E0E7FF" stroke="#4F46E5" strokeWidth="1.5" />
        <rect x="70" y="12" width="46" height="74" fill="#C7D2FE" stroke="#4338CA" strokeWidth="1.5" />
        <path d="M36 49h16m-4-4 4 4-4 4" stroke="#3730A3" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M104 49H88m4-4-4 4 4 4" stroke="#3730A3" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="108" y="42" width="4" height="14" rx="1.5" fill="#312E81" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 140 96" className="w-full h-[88px] block" aria-hidden="true">
      <rect x="40" y="6" width="60" height="84" rx="2" fill="#EEF2FF" stroke="#312E81" strokeWidth="2.4" />
      <rect x="46" y="12" width="48" height="40" fill="#C7D2FE" stroke="#4F46E5" strokeWidth="1.5" />
      <rect x="46" y="56" width="48" height="30" fill="#E0E7FF" stroke="#4338CA" strokeWidth="1.5" />
      <polyline points="46,12 94,48 46,86" fill="none" stroke="#4338CA" strokeWidth="1.6" strokeDasharray="4 3" />
      <circle cx="88" cy="50" r="2.8" fill="#312E81" />
    </svg>
  );
};

const STEP_ITEMS: { num: 1 | 2 | 3 | 4 | 5; short: string; full: string }[] = [
  { num: 1, short: 'Modelo', full: '1. Modelo' },
  { num: 2, short: 'Mosquitero', full: '2. Mosquitero' },
  { num: 3, short: 'Línea/Serie', full: '3. Línea / Serie' },
  { num: 4, short: 'Perfiles', full: '4. Perfiles' },
  { num: 5, short: 'Cortes', full: '5. Cortes y Tramos' },
];

export const ModulacionCortesView: React.FC<ModulacionCortesViewProps> = ({
  tarifasBase,
  proActive,
  sobrantes,
  partidas = [],
  autoOpenDespieceToken,
  onSendToHoja,
  onSendVidriosToOptimizer,
  step: controlledStep,
  paso5Tab: controlledPaso5Tab,
  mosquiteroModalOpen: controlledMosqOpen,
  onNavigateModState,
  onPushSubModal,
  onRequestBack,
  onRegisterCloseSubModal,
  ajusteDescuentos,
  optimizadorConfig,
  inventarioPreciosUnitarios,
  herrajesPrecios,
  utilidadManoObraPct,
  descDistribuidorPct,
  precioListaTramo,
  catalogVigenciaLabel,
  hoja,
  taller,
  inventario = {},
  obrasAprobadas = [],
  misLineas = [],
  onOpenMisLineasModal,
  onShowToast,
}) => {
  const resolvedOptCfg = useMemo(
    () => resolveOptimizadorConfig(optimizadorConfig),
    [optimizadorConfig]
  );
  const [localStep, setLocalStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [categoria, setCategoria] = useState<ModulacionCategoria>('ventanas');
  const [modeloId, setModeloId] = useState<ModulacionModeloId>('win-corrediza');
  const [localMosqOpen, setLocalMosqOpen] = useState(false);

  const [conMosquitero, setConMosquitero] = useState(false);
  const [serieId, setSerieId] = useState<ModulacionSerieId>('linea-3');
  const [sublineaId, setSublineaId] = useState<ModulacionSublineaId>('comercial-hermetica');
  const [verTodasLasLineas, setVerTodasLasLineas] = useState<boolean>(false);

  const misLineasSignature = misLineas.join(',');
  useEffect(() => {
    setVerTodasLasLineas(false);
  }, [misLineasSignature]);

  const seriesFiltradasRes = useMemo(
    () => filterAndSortModulacionSeries(MODULACION_SERIES, misLineas, verTodasLasLineas),
    [misLineas, verTodasLasLineas]
  );

  const matchedModSerieIds = useMemo(() => getMatchedModulacionSerieIds(misLineas), [misLineas]);

  useEffect(() => {
    if (!seriesFiltradasRes.isFiltered) return;
    if (seriesFiltradasRes.items.length === 0) return;
    if (!seriesFiltradasRes.items.some((s) => s.id === serieId)) {
      setSerieId(seriesFiltradasRes.items[0].id);
    }
  }, [seriesFiltradasRes.isFiltered, seriesFiltradasRes.items, serieId]);
  const [colorSeleccionado, setColorSeleccionado] = useState<ColorId>('natural');
  const [hojasCount, setHojasCount] = useState<number | undefined>(undefined);
  const [distribucionHojas, setDistribucionHojas] = useState<string | undefined>(undefined);
  const [configuracionHojas, setConfiguracionHojas] =
    useState<ConfiguracionHojasCorrediza>('fijo-corredizo');
  const [intermedioL3Mode, setIntermedioL3Mode] = useState<'none' | '9082' | '9082c'>('none');
  const [zocloL3Reforzado, setZocloL3Reforzado] = useState<boolean>(false);
  const [usarZocloArribaAbajoL3, setUsarZocloArribaAbajoL3] = useState<boolean>(true);
  const [puertaBatienteVariante, setPuertaBatienteVariante] =
    useState<PuertaBatienteVariante>('puerta-nacional');
  const [puertaBatienteMarcoClave, setPuertaBatienteMarcoClave] =
    useState<PuertaBatienteMarcoClave>('8550');
  const [puertaBatienteIntermedio, setPuertaBatienteIntermedio] = useState<boolean>(true);
  const [puertaDivisionOrientacion, setPuertaDivisionOrientacion] =
    useState<'horizontal' | 'vertical'>('horizontal');

  const [unidad, setUnidad] = useState<'cm' | 'm'>('cm');
  const [anchoInput, setAnchoInput] = useState<string>('120');
  const [altoInput, setAltoInput] = useState<string>('100');
  const [accClienteOpen, setAccClienteOpen] = useState<boolean>(false);
  const [accTrabajosOpen, setAccTrabajosOpen] = useState<boolean>(true);
  const [showHojaDespiece, setShowHojaDespiece] = useState<boolean>(false);
  const [hojaShoppingModalOpen, setHojaShoppingModalOpen] = useState<boolean>(false);
  const [hojaShoppingOnlyMissing, setHojaShoppingOnlyMissing] = useState<boolean>(true);
  const [hojaShoppingIncludeVidrios, setHojaShoppingIncludeVidrios] = useState<boolean>(true);
  const [hojaShoppingIncludeHerrajes, setHojaShoppingIncludeHerrajes] = useState<boolean>(true);
  const [toolsSourcePref, setToolsSourcePref] = useState<'auto' | 'seleccionadas' | 'cotizacion'>('auto');
  const [pdfOrdenLoading, setPdfOrdenLoading] = useState<boolean>(false);
  const despieceTotalPanelRef = useRef<HTMLDivElement | null>(null);
  const lastAutoOpenTokenRef = useRef<number>(0);

  useEffect(() => {
    if (
      typeof autoOpenDespieceToken === 'number' &&
      autoOpenDespieceToken > 0 &&
      autoOpenDespieceToken !== lastAutoOpenTokenRef.current
    ) {
      lastAutoOpenTokenRef.current = autoOpenDespieceToken;
      setToolsSourcePref('cotizacion');
      setShowHojaDespiece(true);
      window.setTimeout(() => {
        despieceTotalPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    }
  }, [autoOpenDespieceToken]);
  const [localPaso5Tab, setLocalPaso5Tab] = useState<'cortes' | 'tramos'>('cortes');
  const [cortadosMap, setCortadosMap] = useState<Record<string, number>>({});
  const [collapsedCutSections, setCollapsedCutSections] = useState<Record<string, boolean>>({});
  const [discoKerfMm, setDiscoKerfMm] = useState<number>(() => round2(resolvedOptCfg.kerfCm * 10));
  const [umbralSobranteCm, setUmbralSobranteCm] = useState<number>(() => resolvedOptCfg.umbralSobranteUsableCm);
  const [zoomPerfil, setZoomPerfil] = useState<PerfilZoomData | null>(null);
  const [vidrioSeleccionado, setVidrioSeleccionado] = useState<string>('Vidrio claro 6 mm');
  const [activoLev, setActivoLev] = useState<LevantamientoDraft | null>(() => {
    try {
      if (typeof window === 'undefined') return null;
      const candidates: LevantamientoDraft[] = [];
      for (const key of [LEV_KEYS.draft, LEV_KEYS.activo]) {
        const raw = window.localStorage.getItem(key);
        if (!raw) continue;
        const norm = normalizeLevantamientoDraft(JSON.parse(raw));
        if (norm.piezas.length > 0) candidates.push(norm);
      }
      if (candidates.length === 0) return null;
      return candidates.length === 2 && candidates[1].piezas.length > candidates[0].piezas.length
        ? candidates[1]
        : candidates[0];
    } catch {
      return null;
    }
  });
  const [activeLevPiezaId, setActiveLevPiezaId] = useState<string | null>(null);
  const autoAppliedLevRef = useRef<string | null>(null);

  const step = controlledStep ?? localStep;
  const paso5Tab = controlledPaso5Tab ?? localPaso5Tab;
  const mosquiteroModalOpen = controlledMosqOpen ?? localMosqOpen;

  const setStep = (next: 1 | 2 | 3 | 4 | 5) => {
    if (next === step) return;
    if (onNavigateModState) onNavigateModState({ step: next, mosquiteroModalOpen: false });
    else {
      setLocalMosqOpen(false);
      setLocalStep(next);
    }
  };

  const setPaso5Tab = (next: 'cortes' | 'tramos') => {
    if (next === paso5Tab) return;
    if (onNavigateModState) onNavigateModState({ paso5Tab: next });
    else setLocalPaso5Tab(next);
  };

  const openMosquiteroModal = () => {
    if (mosquiteroModalOpen) return;
    if (onNavigateModState) onNavigateModState({ mosquiteroModalOpen: true });
    else setLocalMosqOpen(true);
  };

  const brandOptions = useDynamicCatalogBrands();
  const [preferredBrandId, setPreferredBrandId] = useState<string>(() => loadPreferredBrand());
  const handleSelectModBrand = useCallback((nextBrandId: string) => {
    const canonical = savePreferredBrand(nextBrandId);
    setPreferredBrandId(canonical);
  }, []);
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
    const onBrandUpdated = () => {
      if (!active) return;
      setPreferredBrandId(loadPreferredBrand());
    };
    const onCatalogUpdated = () => {
      void hydrateFromLocalCache(false);
    };
    window.addEventListener(MIS_MARCA_UPDATED_EVENT, onBrandUpdated);
    window.addEventListener('aluminero:cloud-catalog-updated', onCatalogUpdated);
    if ((loadGlobalCatalogCache()?.perfiles || []).length === 0) {
      void hydrateFromLocalCache(true);
    }
    return () => {
      active = false;
      window.removeEventListener(MIS_MARCA_UPDATED_EVENT, onBrandUpdated);
      window.removeEventListener('aluminero:cloud-catalog-updated', onCatalogUpdated);
    };
  }, []);

  const getRealCropUrl = useCallback(
    (perfilId?: string | null, codigo?: string | null, perfilNombre?: string | null) =>
      resolveRealCatalogCropForProfile({
        perfilId,
        codigo,
        perfilNombre,
        brandId: preferredBrandId,
        linea: serieId,
        cloudPerfiles: globalCatalogPerfiles,
      }),
    [preferredBrandId, serieId, globalCatalogPerfiles]
  );

  const openZoomPerfil = (data: PerfilZoomData) => {
    const resolvedFoto = data.fotoRealUrl || getRealCropUrl(data.perfilId, data.codigo, data.nombre);
    setZoomPerfil({
      ...data,
      codigo: data.codigo ? cleanOfficialProfileClaveDisplay(data.codigo) : data.codigo,
      fotoRealUrl: resolvedFoto,
    });
    onPushSubModal?.('zoomPerfil');
  };

  useEffect(() => {
    if (!onRegisterCloseSubModal) return;
    onRegisterCloseSubModal(() => {
      setZoomPerfil(null);
    });
    return () => onRegisterCloseSubModal(null);
  }, [onRegisterCloseSubModal]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [step]);

  const transferredMetaRef = useRef<{
    area?: string;
    notas?: string;
    vidrio?: VidrioId;
    relleno?: PanelRellenoSelection;
    sentidoPuerta?: 'izq' | 'der';
  }>({});

  useEffect(() => {
    const applyPending = () => {
      const p = window.__alumModPending;
      if (!p) return;
      window.__alumModPending = null;
      setUnidad('cm');
      setAnchoInput(String(p.ancho));
      setAltoInput(String(p.alto));
      if (p.cat === 'ventanas' || p.cat === 'puertas') setCategoria(p.cat);
      if (p.modelo) setModeloId(p.modelo);
      if (p.serieMod) setSerieId(p.serieMod);
      setHojasCount(typeof p.hojas === 'number' && p.hojas >= 1 ? p.hojas : undefined);
      setDistribucionHojas(p.distribucionHojas || undefined);
      setConfiguracionHojas(
        resolveModulacionConfigHojas(p.configuracionHojas, p.distribucionHojas, p.hojas)
      );
      if (typeof p.conMosquitero === 'boolean') setConMosquitero(p.conMosquitero);
      if (p.color) {
        setColorSeleccionado(p.color);
      } else if (p.colorAluminio) {
        setColorSeleccionado(resolveColorAluminioFromLevantamiento(p.colorAluminio));
      }
      if (p.colorVidrio) {
        setVidrioSeleccionado(formatVidrioLabelForModulacion(p.colorVidrio));
      }
      transferredMetaRef.current = {
        area: p.area || undefined,
        notas: p.notas || undefined,
        vidrio: p.vidrio,
        relleno: p.relleno,
        sentidoPuerta: p.sentidoPuerta,
      };
      if (onNavigateModState) {
        onNavigateModState({ step: 5, mosquiteroModalOpen: false, paso5Tab: 'cortes' });
      } else {
        setLocalMosqOpen(false);
        setLocalStep(5);
        setLocalPaso5Tab('cortes');
      }
    };
    applyPending();
    window.addEventListener('alum-mod-apply', applyPending);
    return () => window.removeEventListener('alum-mod-apply', applyPending);
  }, []);

  const [selectedLevIds, setSelectedLevIds] = useState<string[]>(() => {
    if (!activoLev) return [];
    return activoLev.piezas.map((p) => p.id);
  });

  useEffect(() => {
    if (!activoLev) {
      setSelectedLevIds([]);
      return;
    }
    const allIds = activoLev.piezas.map((p) => p.id);
    setSelectedLevIds((prev) => {
      const stillValid = prev.filter((id) => allIds.includes(id));
      if (stillValid.length === 0) return allIds;
      const newOnes = allIds.filter((id) => !prev.includes(id));
      return [...stillValid, ...newOnes];
    });
  }, [activoLev]);

  useEffect(() => {
    const syncActivo = () => {
      try {
        const candidates: LevantamientoDraft[] = [];
        for (const key of [LEV_KEYS.draft, LEV_KEYS.activo]) {
          const raw = window.localStorage.getItem(key);
          if (!raw) continue;
          const norm = normalizeLevantamientoDraft(JSON.parse(raw));
          if (norm.piezas.length > 0) candidates.push(norm);
        }
        if (candidates.length === 0) {
          setActivoLev(null);
          return;
        }
        const best =
          candidates.length === 2 && candidates[1].piezas.length > candidates[0].piezas.length
            ? candidates[1]
            : candidates[0];
        setActivoLev(best);
      } catch {
        setActivoLev(null);
      }
    };
    window.addEventListener('aluminero:lev-activo-updated', syncActivo);
    window.addEventListener('aluminero:lev-draft-updated', syncActivo);
    window.addEventListener('focus', syncActivo);
    return () => {
      window.removeEventListener('aluminero:lev-activo-updated', syncActivo);
      window.removeEventListener('aluminero:lev-draft-updated', syncActivo);
      window.removeEventListener('focus', syncActivo);
    };
  }, []);

  const handleSelectLevPieza = (p: LevantamientoPieza, silent = false) => {
    const resolved = resolveLineaFromLevantamiento(p);
    if (!resolved.modelo || !resolved.cat) {
      if (!silent) onShowToast('Cancel / Otro no está disponible en Modulación.');
      return;
    }
    setActiveLevPiezaId(p.id);
    setUnidad('cm');
    setAnchoInput(String(p.anchoCm));
    setAltoInput(String(p.altoCm));
    setCategoria(resolved.cat);
    setModeloId(resolved.modelo);
    setSerieId(resolved.serieMod);
    const hojasInfo = resolveHojasFromLevantamiento(p, resolved.apertura);
    setHojasCount(hojasInfo.hojas);
    setDistribucionHojas(hojasInfo.distribucionHojas);
    setConfiguracionHojas(
      resolveModulacionConfigHojas(
        hojasInfo.configuracionHojas,
        hojasInfo.distribucionHojas,
        hojasInfo.hojas
      )
    );
    setConMosquitero(resolveMosquiteroFromLevantamiento(p.mosquitero));
    setColorSeleccionado(resolveColorAluminioFromLevantamiento(p.colorAluminio));
    const resolvedVid = resolveVidrioFromLevantamiento(p.colorVidrio);
    setVidrioSeleccionado(formatVidrioLabelForModulacion(p.colorVidrio));
    transferredMetaRef.current = {
      area: p.area?.trim() || undefined,
      notas: mergePiezaSpecsAndNotes(p) || undefined,
      vidrio: resolvedVid.vidrio,
      relleno: resolvedVid.relleno,
      sentidoPuerta: hojasInfo.sentidoPuerta,
    };
    setCortadosMap({});
    if (onNavigateModState) {
      onNavigateModState({ step: 5, mosquiteroModalOpen: false, paso5Tab: 'cortes' });
    } else {
      setLocalMosqOpen(false);
      setLocalStep(5);
      setLocalPaso5Tab('cortes');
    }
    if (!silent) {
      const specs = formatPiezaSpecs(p);
      onShowToast(
        specs
          ? `Cortes calculados: ${p.tipo} (${formatMedidaText(p)}) · ${specs}`
          : `Cortes calculados: ${p.tipo} (${formatMedidaText(p)})`,
        true
      );
    }
  };

  useEffect(() => {
    if (!activoLev || activoLev.piezas.length === 0) return;
    const firstSupported = activoLev.piezas.find((p) => {
      const resolved = resolveLineaFromLevantamiento(p);
      return Boolean(resolved.modelo && resolved.cat);
    });
    if (!firstSupported) return;
    const sig = `${activoLev.id}:${firstSupported.id}:${firstSupported.anchoCm}x${firstSupported.altoCm}`;
    if (autoAppliedLevRef.current === sig) return;
    autoAppliedLevRef.current = sig;
    handleSelectLevPieza(firstSupported, true);
  }, [activoLev]);

  const handleRemoveLevPieza = (id: string) => {
    if (!activoLev) return;
    const nextPiezas = activoLev.piezas.filter((x) => x.id !== id);
    if (nextPiezas.length === 0) {
      try {
        window.localStorage.removeItem(LEV_KEYS.activo);
      } catch {
        // ignore
      }
      setActivoLev(null);
      setActiveLevPiezaId(null);
      return;
    }
    const nextDraft: LevantamientoDraft = { ...activoLev, piezas: nextPiezas };
    setActivoLev(nextDraft);
    if (activeLevPiezaId === id) setActiveLevPiezaId(null);
    try {
      window.localStorage.setItem(LEV_KEYS.activo, JSON.stringify(nextDraft));
    } catch {
      // ignore
    }
    onShowToast('Trabajo quitado de la lista de modulación');
  };

  const handleReassignLevPiezaTipo = (id: string, nextTipo: string) => {
    if (!activoLev || !nextTipo) return;
    const nextPiezas = activoLev.piezas.map((item) =>
      item.id === id ? { ...item, tipo: nextTipo } : item
    );
    const nextDraft: LevantamientoDraft = { ...activoLev, piezas: nextPiezas };
    setActivoLev(nextDraft);
    try {
      window.localStorage.setItem(LEV_KEYS.activo, JSON.stringify(nextDraft));
      const rawDraft = window.localStorage.getItem(LEV_KEYS.draft);
      if (rawDraft) {
        const parsedDraft = normalizeLevantamientoDraft(JSON.parse(rawDraft));
        if (parsedDraft.piezas.some((x) => x.id === id)) {
          window.localStorage.setItem(
            LEV_KEYS.draft,
            JSON.stringify({
              ...parsedDraft,
              piezas: parsedDraft.piezas.map((x) => (x.id === id ? { ...x, tipo: nextTipo } : x)),
            })
          );
        }
      }
      window.dispatchEvent(new Event('aluminero:lev-activo-updated'));
    } catch {
      // ignore
    }
    const updated = nextPiezas.find((x) => x.id === id);
    if (updated) {
      if (!selectedLevIds.includes(id)) setSelectedLevIds((prev) => [...prev, id]);
      const res = resolveLineaFromLevantamiento(updated);
      if (res.modelo && res.cat) handleSelectLevPieza(updated, true);
    }
    onShowToast(`Modelo asignado: ${nextTipo}`, true);
  };

  const handleSendDirectCancelToHoja = (p: LevantamientoPieza) => {
    const ancho = Math.max(15, Number(p.anchoCm) || 100);
    const alto = Math.max(15, Number(p.altoCm) || 190);
    const cant = Math.max(1, Number(p.cant) || 1);
    const areaM2 = round2((ancho / 100) * (alto / 100));
    const tarifa = tarifasBase['cancel-bano'] ?? 2250;
    const unit = round2(Math.max(0.5, areaM2) * tarifa);
    const vRaw = String(p.colorVidrio || 'Vidrio claro').trim();
    const vLow = vRaw.toLowerCase();
    const sinVidrio = vLow === 'sin vidrio';
    const vidrioLabel = vLow === 'claro' || vLow === 'vidrio claro' ? 'Vidrio claro 6 mm' : `${vRaw} 6 mm`;
    const ok = onSendToHoja(
      {
        id: `p-dir-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        categoria: 'ventanas',
        linea: 'cancel-bano',
        area: p.area || 'Cancel / Otro',
        etiqueta: `${p.tipo} · Cotización directa (${formatMedidaText(p)})`,
        anchoCm: ancho,
        altoCm: alto,
        color: resolveColorAluminioFromLevantamiento(p.colorAluminio),
        vidrio: 'claro6',
        hojas: 1,
        apertura: 'fija',
        sentidoPuerta: 'izq',
        puertaIntermedio: false,
        puertaEconomica: false,
        cancelEstilo: 'semilujo',
        invertido: false,
        cantidad: cant,
        modoPrecio: 'm2',
        precioInput: tarifa,
        cobrarMinM2: true,
        extraPct: 0,
        totalLinea: round2(unit * cant),
        despiece: {
          perfiles: [],
          herrajes: [],
          vidrios: sinVidrio
            ? []
            : [
                {
                  nombre: `${p.area ? `${p.area} · ` : ''}${p.tipo}`,
                  tipo: 'vidrio',
                  anchoCm: ancho,
                  altoCm: alto,
                  pzas: cant,
                  espesorLabel: vidrioLabel,
                  areaM2,
                },
              ],
          totalAluminioM: 0,
          tramos610: 0,
          escuadrasCount: 0,
          telaMosquiteraM2: 0,
          colaDeRataM: 0,
          carretillasMosq: 0,
        },
      },
      proActive
    );
    if (ok !== false) {
      onShowToast(`"${p.tipo}" enviado directamente a Hoja de Cotización`, true);
    }
  };

  const handleClearActivoLev = () => {
    try {
      window.localStorage.removeItem(LEV_KEYS.activo);
    } catch {
      // ignore
    }
    setActivoLev(null);
    setActiveLevPiezaId(null);
  };

  const modelosVisibles = useMemo(
    () => MODULACION_MODELOS.filter((m) => m.categoria === categoria),
    [categoria]
  );

  const selectedModelo = useMemo(
    () => MODULACION_MODELOS.find((m) => m.id === modeloId) || MODULACION_MODELOS[0],
    [modeloId]
  );

  const selectedSerie = useMemo(
    () => MODULACION_SERIES.find((s) => s.id === serieId) || MODULACION_SERIES[3],
    [serieId]
  );

  const selectedSublinea = useMemo(
    () => MODULACION_SUBLINEAS.find((sl) => sl.id === sublineaId) || MODULACION_SUBLINEAS[0],
    [sublineaId]
  );

  const effectiveConfigHojas = useMemo(
    () => resolveModulacionConfigHojas(configuracionHojas, distribucionHojas, hojasCount),
    [configuracionHojas, distribucionHojas, hojasCount]
  );

  const perfilesPaso4 = useMemo(
    () =>
      getPerfilesBaseModulacion(modeloId, conMosquitero, effectiveConfigHojas, serieId, {
        hojas: hojasCount,
        distribucionHojas,
        conIntermedio: intermedioL3Mode !== 'none',
        intermedioCorto: intermedioL3Mode === '9082c',
        zocloReforzado: zocloL3Reforzado,
        usarZocloArribaAbajo: usarZocloArribaAbajoL3,
        brandId: preferredBrandId,
        puertaBatienteVariante,
        puertaBatienteMarcoClave,
        conIntermedioPuerta: puertaBatienteIntermedio,
        puertaDivisionOrientacion,
      }),
    [
      modeloId,
      conMosquitero,
      effectiveConfigHojas,
      serieId,
      hojasCount,
      distribucionHojas,
      intermedioL3Mode,
      zocloL3Reforzado,
      usarZocloArribaAbajoL3,
      preferredBrandId,
      puertaBatienteVariante,
      puertaBatienteMarcoClave,
      puertaBatienteIntermedio,
      puertaDivisionOrientacion,
    ]
  );

  const seccionesMetaPaso4 = useMemo(
    () => getModulacionSeccionesMeta(modeloId),
    [modeloId]
  );

  const anchoCm = useMemo(() => {
    const val = Number(anchoInput) || 0;
    return unidad === 'm' ? Math.max(20, round2(val * 100)) : Math.max(20, val);
  }, [anchoInput, unidad]);

  const altoCm = useMemo(() => {
    const val = Number(altoInput) || 0;
    return unidad === 'm' ? Math.max(20, round2(val * 100)) : Math.max(20, val);
  }, [altoInput, unidad]);

  const calculoCortes = useMemo(() => {
    const base = calcularModulacionCortes({
      modeloId,
      conMosquitero,
      serieId,
      sublineaId,
      anchoCm,
      altoCm,
      ajusteDescuentos,
      brandId: preferredBrandId,
      configuracionHojas: effectiveConfigHojas,
      ...(typeof hojasCount === 'number' && hojasCount >= 1 ? { hojas: hojasCount } : {}),
      ...(distribucionHojas ? { distribucionHojas } : {}),
      conIntermedio: intermedioL3Mode !== 'none',
      intermedioCorto: intermedioL3Mode === '9082c',
      zocloReforzado: zocloL3Reforzado,
      usarZocloArribaAbajo: usarZocloArribaAbajoL3,
      puertaBatienteVariante,
      puertaBatienteMarcoClave,
      conIntermedioPuerta: puertaBatienteIntermedio,
      puertaDivisionOrientacion,
    });
    return {
      ...base,
      vidrios: base.vidrios.map((v) =>
        v.tipo === 'vidrio' ? { ...v, espesorLabel: vidrioSeleccionado } : v
      ),
    };
  }, [
    modeloId,
    conMosquitero,
    serieId,
    sublineaId,
    anchoCm,
    altoCm,
    vidrioSeleccionado,
    ajusteDescuentos,
    preferredBrandId,
    effectiveConfigHojas,
    hojasCount,
    usarZocloArribaAbajoL3,
    distribucionHojas,
    intermedioL3Mode,
    zocloL3Reforzado,
    puertaBatienteVariante,
    puertaBatienteMarcoClave,
    puertaBatienteIntermedio,
    puertaDivisionOrientacion,
  ]);

  const paso4MeasureById = useMemo(() => {
    const map = new Map<string, { medidaCm: number; angulo: '90°' | '45°' }>();
    for (const row of calculoCortes.perfiles) {
      map.set(row.id, { medidaCm: row.medidaCm, angulo: row.angulo });
    }
    return map;
  }, [calculoCortes.perfiles]);

  const lineaCompatible: LineaId =
    selectedModelo.categoria === 'puertas'
      ? selectedSerie.mappedLineaPuerta
      : selectedSerie.mappedLineaVentana;

  const allLevPiezas = useMemo(() => (activoLev ? activoLev.piezas : []), [activoLev]);
  const allLevSelected = useMemo(
    () => allLevPiezas.length > 0 && allLevPiezas.every((p) => selectedLevIds.includes(p.id)),
    [allLevPiezas, selectedLevIds]
  );

  const toggleSelectAllLev = useCallback(() => {
    if (allLevSelected) setSelectedLevIds([]);
    else setSelectedLevIds(allLevPiezas.map((p) => p.id));
  }, [allLevSelected, allLevPiezas]);

  const toggleSelectOneLev = useCallback((id: string) => {
    setSelectedLevIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const directGlassFromSelected = useMemo<CorteVidrio[]>(() => {
    if (!activoLev || selectedLevIds.length === 0) return [];
    const out: CorteVidrio[] = [];
    activoLev.piezas.forEach((p, idx) => {
      if (!selectedLevIds.includes(p.id)) return;
      const resolved = resolveLineaFromLevantamiento(p);
      if (resolved.modelo && resolved.cat) return;
      const vRaw = String(p.colorVidrio || 'Vidrio claro').trim();
      const vLow = vRaw.toLowerCase();
      if (vLow === 'sin vidrio') return;
      const vidrioLabel =
        vLow === 'claro' || vLow === 'vidrio claro' ? 'Vidrio claro 6 mm' : `${vRaw} 6 mm`;
      const aCm = Math.max(15, Number(p.anchoCm) || 100);
      const hCm = Math.max(15, Number(p.altoCm) || 100);
      const pzas = Math.max(1, Number(p.cant) || 1);
      out.push({
        nombre: `#${idx + 1} ${p.area ? `${p.area} · ` : ''}${p.tipo} (Vidrio directo)`,
        tipo: 'vidrio',
        anchoCm: aCm,
        altoCm: hCm,
        pzas,
        espesorLabel: vidrioLabel,
        areaM2: round2((aCm / 100) * (hCm / 100) * pzas),
      });
    });
    return out;
  }, [activoLev, selectedLevIds]);

  const multiJobResult = useMemo(() => {
    if (!activoLev || selectedLevIds.length === 0) return null;
    const selectedPiezas = activoLev.piezas.filter((p) => selectedLevIds.includes(p.id));
    if (selectedPiezas.length === 0) return null;
    const jobInputs: ModulacionMultiJobInput[] = [];
    selectedPiezas.forEach((p, idx) => {
      const resolved = resolveLineaFromLevantamiento(p);
      // Cualquier partida marcada con palomita (✓) en Modulación y Cortes debe sumarse;
      // si es "Cancel / Otro" sin modelo explícito, se procesa con corrediza en su serie para no omitirla.
      const effectiveModelo: ModulacionModeloId = resolved.modelo || 'win-corrediza';
      const vRaw = String(p.colorVidrio || 'Vidrio claro').trim();
      const vLow = vRaw.toLowerCase();
      const sinVidrio = vLow === 'sin vidrio' || p.tipo.toLowerCase().includes('mosquitero');
      const vidrioLabel =
        vLow === 'claro' || vLow === 'vidrio claro' ? 'Vidrio claro 6 mm' : `${vRaw} 6 mm`;
      const hojasInfo = resolveHojasFromLevantamiento(p, resolved.apertura || 'corrediza');
      jobInputs.push({
        id: `${p.id}__${idx}`,
        etiqueta: `#${idx + 1} ${p.area ? `${p.area} · ` : ''}${p.tipo} (${p.anchoCm}×${p.altoCm})`,
        modeloId: effectiveModelo,
        conMosquitero:
          resolveMosquiteroFromLevantamiento(p.mosquitero) || p.tipo === 'Mosquitero abatible',
        serieId: resolved.serieMod,
        sublineaId,
        anchoCm: p.anchoCm,
        altoCm: p.altoCm,
        cantidad: Math.max(1, Number(p.cant) || 1),
        vidrioLabel,
        sinVidrio,
        color: resolveColorAluminioFromLevantamiento(p.colorAluminio),
        hojas: hojasInfo.hojas,
        distribucionHojas: hojasInfo.distribucionHojas,
        configuracionHojas: resolveModulacionConfigHojas(
          hojasInfo.configuracionHojas,
          hojasInfo.distribucionHojas,
          hojasInfo.hojas
        ),
      });
    });
    if (jobInputs.length === 0) return null;
    return aggregateModulacionJobs(jobInputs, ajusteDescuentos, preferredBrandId);
  }, [activoLev, selectedLevIds, sublineaId, ajusteDescuentos, preferredBrandId]);

  const effectivePerfiles = useMemo(
    () =>
      multiJobResult && multiJobResult.totalTrabajos > 0
        ? multiJobResult.perfilesConsolidados
        : calculoCortes.perfiles,
    [multiJobResult, calculoCortes.perfiles]
  );

  const effectiveTotalAluminioM = useMemo(
    () => calculateTotalAluminioMetros(effectivePerfiles),
    [effectivePerfiles]
  );

  const effectiveVidrios = useMemo(() => {
    if (activoLev && activoLev.piezas.length > 0) {
      if (multiJobResult && multiJobResult.totalTrabajos > 0) {
        return multiJobResult.vidriosConsolidados;
      }
      return directGlassFromSelected;
    }
    return calculoCortes.vidrios;
  }, [activoLev, multiJobResult, directGlassFromSelected, calculoCortes.vidrios]);

  const optimizacion1D = useMemo(
    () =>
      optimizarTramos1D({
        perfiles: effectivePerfiles,
        sobrantesInventario: sobrantes,
        lineaCompatible,
        colorCompatible: colorSeleccionado,
        largoBarraCm: resolvedOptCfg.largoBarraCm,
        despuntePorExtremoCm: resolvedOptCfg.despuntePorExtremoCm,
        kerfCm: Math.max(0, round2(discoKerfMm / 10)),
        minSobranteGuardableCm: Math.max(10, Math.round(umbralSobranteCm) || 60),
      }),
    [
      effectivePerfiles,
      sobrantes,
      lineaCompatible,
      colorSeleccionado,
      discoKerfMm,
      umbralSobranteCm,
      resolvedOptCfg,
    ]
  );

  const sobrantesQuoteAnalysis = useMemo(
    () =>
      analyzeSobrantesForCurrentQuote({
        sobrantes,
        partidas,
        activePerfiles: effectivePerfiles,
        activeLinea: lineaCompatible,
        activeColor: colorSeleccionado,
        activePartidasCount:
          multiJobResult && multiJobResult.totalTrabajos > 0 ? multiJobResult.totalTrabajos : 1,
        activeLabel:
          multiJobResult && multiJobResult.totalTrabajos > 1
            ? `${multiJobResult.totalTrabajos} partidas seleccionadas en modulación`
            : `${calculoCortes.modelo.nombre} ${calculoCortes.serie.nombre} (${calculoCortes.anchoCm}×${calculoCortes.altoCm} cm)`,
        kerfCm: Math.max(0, round2(discoKerfMm / 10)),
      }),
    [
      sobrantes,
      partidas,
      effectivePerfiles,
      lineaCompatible,
      colorSeleccionado,
      multiJobResult,
      calculoCortes.modelo.nombre,
      calculoCortes.serie.nombre,
      calculoCortes.anchoCm,
      calculoCortes.altoCm,
      discoKerfMm,
    ]
  );

  const consolidatedEffectivePerfiles = useMemo(
    () => consolidateSectionCutRows(effectivePerfiles),
    [effectivePerfiles]
  );

  const seccionesConFilas = useMemo(() => {
    const meta =
      multiJobResult && multiJobResult.totalTrabajos > 0
        ? getModulacionSeccionesMeta(
            multiJobResult.items.map((it) => ({ modeloId: it.job.modeloId }))
          )
        : getModulacionSeccionesMeta(modeloId);
    return meta
      .map((sec) => ({
        ...sec,
        rows: consolidatedEffectivePerfiles.filter((r) => r.seccion === sec.id),
      }))
      .filter((s) => s.rows.length > 0);
  }, [consolidatedEffectivePerfiles, multiJobResult, modeloId]);

  const totalPiezasRequeridas = useMemo(
    () => consolidatedEffectivePerfiles.reduce((acc, r) => acc + r.cantidad, 0),
    [consolidatedEffectivePerfiles]
  );

  const totalPiezasCortadas = useMemo(
    () =>
      consolidatedEffectivePerfiles.reduce(
        (acc, r) => acc + Math.min(r.cantidad, cortadosMap[r.id] || 0),
        0
      ),
    [consolidatedEffectivePerfiles, cortadosMap]
  );

  const getCutCount = (rowId: string, max: number) =>
    Math.max(0, Math.min(max, cortadosMap[rowId] || 0));

  const handleStepCutCount = (rowId: string, max: number, delta: number) => {
    setCortadosMap((prev) => {
      const cur = Math.max(0, Math.min(max, prev[rowId] || 0));
      const next = Math.max(0, Math.min(max, cur + delta));
      return { ...prev, [rowId]: next };
    });
  };

  const handleToggleCompleteRow = (rowId: string, max: number) => {
    setCortadosMap((prev) => {
      const cur = Math.max(0, Math.min(max, prev[rowId] || 0));
      return { ...prev, [rowId]: cur >= max ? 0 : max };
    });
  };

  const handleToggleCutSection = (secId: string) => {
    setCollapsedCutSections((prev) => ({
      ...prev,
      [secId]: !prev[secId],
    }));
  };

  const handleToggleUnidad = (nextUnit: 'cm' | 'm') => {
    if (nextUnit === unidad) return;
    const curAncho = Number(anchoInput) || 120;
    const curAlto = Number(altoInput) || 100;
    if (nextUnit === 'm') {
      setAnchoInput(String(round2(curAncho / 100)));
      setAltoInput(String(round2(curAlto / 100)));
    } else {
      setAnchoInput(String(Math.round(curAncho * 100)));
      setAltoInput(String(Math.round(curAlto * 100)));
    }
    setUnidad(nextUnit);
  };

  const handlePickModelo = (
    id: ModulacionModeloId,
    nextConfigHojas?: ConfiguracionHojasCorrediza
  ) => {
    setModeloId(id);
    if (id === 'win-corrediza' || id === 'door-corrediza') {
      const cfg = nextConfigHojas || 'fijo-corredizo';
      setConfiguracionHojas(cfg);
      setHojasCount(2);
      setDistribucionHojas(cfg === 'dos-corredizas' ? 'X-X' : 'O-X');
    } else {
      setConfiguracionHojas('fijo-corredizo');
      setHojasCount(undefined);
      setDistribucionHojas(undefined);
    }
    setCortadosMap({});
    openMosquiteroModal();
  };

  useEffect(() => {
    if (!hojaShoppingModalOpen) return;
    const token = pushHistoryOverlay('mod-shopping-list', () => {
      setHojaShoppingModalOpen(false);
    });
    try {
      window.history.pushState(
        { internalStep: true, view: 'modulacion:shopping', app: 'aluminero-pro' },
        ''
      );
    } catch {
      // ignorar si pushState no disponible
    }
    return () => {
      removeHistoryOverlay(token);
    };
  }, [hojaShoppingModalOpen]);

  const handleChooseMosquitero = (value: boolean) => {
    setConMosquitero(value);
    setCortadosMap({});
    if (onNavigateModState) {
      onNavigateModState({ mosquiteroModalOpen: false, step: 3 });
    } else {
      setLocalMosqOpen(false);
      setLocalStep(3);
    }
  };

  const handleSendToHoja = () => {
    const meta = transferredMetaRef.current;
    const resolvedVidrio =
      meta.vidrio || resolveVidrioFromLevantamiento(vidrioSeleccionado).vidrio;
    const partidasToSend = buildPartidasFromModulacionSelection({
      calculoPrincipal: calculoCortes,
      multiJobResult,
      tarifasBase,
      colorFallback: colorSeleccionado,
      vidrioFallback: resolvedVidrio,
      resolveJobVidrio: (job) =>
        job.vidrioLabel
          ? resolveVidrioFromLevantamiento(job.vidrioLabel).vidrio
          : resolvedVidrio,
      relleno: meta.relleno,
      area: meta.area,
      notas: meta.notas,
      modoPrecio: 'perfiles',
      utilidadManoObraPct,
      inventarioPreciosUnitarios,
      herrajesPrecios,
      descDistribuidorPct,
      precioListaTramo,
      sentidoPuerta: meta.sentidoPuerta,
    });

    for (let idx = 0; idx < partidasToSend.length; idx++) {
      const isLast = idx === partidasToSend.length - 1;
      if (onSendToHoja(partidasToSend[idx], isLast && proActive) === false) {
        return;
      }
    }

    const totalCount = partidasToSend.length;
    onShowToast(
      proActive
        ? totalCount > 1
          ? `${totalCount} trabajos (${optimizacion1D.tramos610Totales} tramos de 6.10 m) enviados a Hoja de Cotización`
          : 'Tramos enviados a Hoja de Cotización'
        : totalCount > 1
          ? `${totalCount} trabajos guardados en tu Hoja de Cotización`
          : 'Tramos guardados en tu Hoja de Cotización',
      true
    );
  };

  const hojaPartidas = useMemo(
    () => (hoja?.partidas && hoja.partidas.length > 0 ? hoja.partidas : partidas),
    [hoja?.partidas, partidas]
  );

  const herramientasResolved = useMemo(() => {
    const meta = transferredMetaRef.current;
    const resolvedVidrio =
      meta.vidrio || resolveVidrioFromLevantamiento(vidrioSeleccionado).vidrio;
    return resolveHerramientasTallerPartidas({
      hojaPartidas,
      multiJobResult,
      calculoPrincipal: calculoCortes,
      preferredSource: toolsSourcePref,
      tarifasBase,
      colorFallback: colorSeleccionado,
      vidrioFallback: resolvedVidrio,
      resolveJobVidrio: (job) =>
        job.vidrioLabel
          ? resolveVidrioFromLevantamiento(job.vidrioLabel).vidrio
          : resolvedVidrio,
      relleno: meta.relleno,
      area: meta.area,
      notas: meta.notas,
      utilidadManoObraPct,
      inventarioPreciosUnitarios,
      herrajesPrecios,
      descDistribuidorPct,
      precioListaTramo,
      sentidoPuerta: meta.sentidoPuerta,
    });
  }, [
    hojaPartidas,
    multiJobResult,
    calculoCortes,
    toolsSourcePref,
    tarifasBase,
    colorSeleccionado,
    vidrioSeleccionado,
    utilidadManoObraPct,
    inventarioPreciosUnitarios,
    herrajesPrecios,
    descDistribuidorPct,
    precioListaTramo,
  ]);

  const effectiveToolsPartidas = herramientasResolved.partidas;

  const hojaOpt1D = useMemo(() => {
    if (herramientasResolved.useModulacionOpt1D) {
      return optimizacion1D;
    }
    return optimizarPartidasTramos1D(
      effectiveToolsPartidas,
      sobrantes,
      taller?.optimizador || optimizadorConfig
    );
  }, [
    herramientasResolved.useModulacionOpt1D,
    optimizacion1D,
    effectiveToolsPartidas,
    sobrantes,
    taller?.optimizador,
    optimizadorConfig,
  ]);

  const hojaComprometidosMap = useMemo(() => {
    const map: Record<string, number> = {};
    obrasAprobadas.forEach((o) => {
      Object.entries(o.tramos || {}).forEach(([k, v]) => {
        map[k] = (map[k] || 0) + (Number(v) || 0);
      });
    });
    return map;
  }, [obrasAprobadas]);

  const hojaConsolidado = useMemo(
    () => consolidarMaterialesObra(effectiveToolsPartidas, inventario, hojaComprometidosMap),
    [effectiveToolsPartidas, inventario, hojaComprometidosMap]
  );

  const effectiveToolsProyecto =
    (herramientasResolved.source === 'seleccionadas' && activoLev?.cliente?.trim()) ||
    hoja?.proyecto?.trim() ||
    activoLev?.cliente?.trim() ||
    'Obra actual';

  const hojaShoppingList = useMemo(
    () =>
      buildHojaShoppingList(
        {
          proyecto: effectiveToolsProyecto,
          folio: peekNextCotizacionFolio(),
          partidas: effectiveToolsPartidas,
        },
        hojaConsolidado
      ),
    [effectiveToolsProyecto, effectiveToolsPartidas, hojaConsolidado]
  );

  const hojaShoppingWaText = useMemo(
    () =>
      buildHojaShoppingListWhatsAppText(hojaShoppingList, {
        onlyMissing: hojaShoppingOnlyMissing,
        tallerNombre: taller?.nombre || 'Mi Taller',
        includeVidrios: hojaShoppingIncludeVidrios,
        includeHerrajes: hojaShoppingIncludeHerrajes,
      }),
    [
      hojaShoppingList,
      hojaShoppingOnlyMissing,
      taller?.nombre,
      hojaShoppingIncludeVidrios,
      hojaShoppingIncludeHerrajes,
    ]
  );

  const hojaShoppingWaUrl = useMemo(
    () => buildWhatsAppDirectUrl('', hojaShoppingWaText),
    [hojaShoppingWaText]
  );

  const handleToggleDespieceTotal = useCallback(() => {
    if (effectiveToolsPartidas.length === 0) {
      onShowToast('Agrega o selecciona al menos una partida para ver el despiece total');
      return;
    }
    setShowHojaDespiece((prev) => {
      const next = !prev;
      if (next) {
        window.setTimeout(() => {
          despieceTotalPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 60);
      }
      return next;
    });
  }, [effectiveToolsPartidas.length, onShowToast]);

  const handleDescargarOrdenProduccionHoja = useCallback(async () => {
    if (effectiveToolsPartidas.length === 0) {
      onShowToast('Agrega o selecciona al menos una pieza para generar la Orden de Producción');
      return;
    }
    if (pdfOrdenLoading) return;
    setPdfOrdenLoading(true);
    try {
      const effectiveHojaForPdf: HojaState = {
        proyecto: effectiveToolsProyecto,
        clienteTel: hoja?.clienteTel || activoLev?.telefono || '',
        clienteDir: hoja?.clienteDir || activoLev?.direccion || '',
        partidas: effectiveToolsPartidas,
        descuentoPct: hoja?.descuentoPct ?? 0,
        incluirIva: Boolean(hoja?.incluirIva),
        vigenciaDias: hoja?.vigenciaDias,
        anticipoPct: hoja?.anticipoPct,
        tiempoEntrega: hoja?.tiempoEntrega,
        incluirFotosPdf: hoja?.incluirFotosPdf,
      };
      const effectiveTaller: TallerConfig = taller || DEFAULT_TALLER;
      const { generarPdfOrdenProduccionTaller } = await import('../utils/pdfExport');
      const ok = await generarPdfOrdenProduccionTaller(effectiveHojaForPdf, effectiveTaller, hojaOpt1D);
      if (ok) {
        onShowToast(
          `PDF Orden de Producción descargado (${effectiveToolsPartidas.length} partida${effectiveToolsPartidas.length === 1 ? '' : 's'}, sin precios)`,
          true
        );
      } else {
        onShowToast('No se pudo generar el PDF de Orden de Producción');
      }
    } catch (err) {
      console.error('Error generando PDF Orden de Producción:', err);
      onShowToast('Ocurrió un error al generar el PDF de Orden de Producción');
    } finally {
      setPdfOrdenLoading(false);
    }
  }, [
    effectiveToolsPartidas,
    effectiveToolsProyecto,
    pdfOrdenLoading,
    hoja,
    activoLev,
    taller,
    hojaOpt1D,
    onShowToast,
  ]);

  const handleOpenListaComprasWa = useCallback(() => {
    if (effectiveToolsPartidas.length === 0) {
      onShowToast('Agrega o selecciona al menos una pieza para ver la Lista de Compras');
      return;
    }
    setHojaShoppingModalOpen(true);
  }, [effectiveToolsPartidas.length, onShowToast]);

  const handleCopyHojaShoppingList = useCallback(async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(hojaShoppingWaText);
        onShowToast('Lista de compras copiada al portapapeles', true);
        return;
      }
      throw new Error('Clipboard API unavailable');
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = hojaShoppingWaText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        onShowToast('Lista de compras copiada al portapapeles', true);
      } catch {
        onShowToast('No se pudo copiar automáticamente; usa el botón de WhatsApp');
      }
    }
  }, [hojaShoppingWaText, onShowToast]);

  return (
    <section id="view-modulacion" className="screen-animate pb-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="m-0 text-[21px] font-extrabold text-slate-900 dark:text-white">Modulación y Cortes</h1>
            <span className="px-2.5 py-0.5 rounded-lg bg-emerald-600/15 border border-emerald-500/50 text-emerald-800 dark:bg-emerald-500/20 dark:border-emerald-400/50 dark:text-emerald-200 text-[11px] font-extrabold">
              Gratis
            </span>
          </div>
          <p className="m-0 text-[12.5px] text-slate-600 dark:text-slate-300 mt-0.5">
            Asistente técnico en 5 pasos con checklist de taller y optimizador 1D de tramos (6.10 m)
          </p>
        </div>
      </div>

      {/* Herramientas de Taller y Producción para la Cotización Actual (movidas desde Hoja de Cotización) */}
      <div
        id="mod-herramientas-taller-cotizacion"
        className="mb-4 rounded-2xl border border-slate-700 bg-[#141a26] p-3.5 shadow-lg"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div>
            <h2 className="m-0 text-[14px] font-extrabold text-white">
              🛠️ Herramientas de Taller (Cotización Actual)
            </h2>
            <p className="m-0 text-[11.5px] text-slate-300 mt-0.5">
              {`${herramientasResolved.label} · ${hojaOpt1D.tramos610Totales} tramo(s) 6.10 m estimados`}
            </p>
          </div>
          {hojaPartidas.length > 0 && multiJobResult && multiJobResult.totalTrabajos > 0 && (
            <div className="flex items-center gap-1 rounded-xl bg-slate-900/90 p-1 border border-slate-700">
              <button
                type="button"
                id="btn-tools-source-selected"
                onClick={() => setToolsSourcePref('seleccionadas')}
                className={`px-2 py-1 rounded-lg text-[10.5px] font-extrabold cursor-pointer transition-colors ${
                  herramientasResolved.source === 'seleccionadas'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Seleccionadas ({multiJobResult.totalTrabajos})
              </button>
              <button
                type="button"
                id="btn-tools-source-hoja"
                onClick={() => setToolsSourcePref('cotizacion')}
                className={`px-2 py-1 rounded-lg text-[10.5px] font-extrabold cursor-pointer transition-colors ${
                  herramientasResolved.source === 'cotizacion'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Cotización ({hojaPartidas.length})
              </button>
            </div>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            id="btn-mod-despiece-total-obra"
            aria-expanded={showHojaDespiece}
            onClick={handleToggleDespieceTotal}
            className="min-h-[42px] px-3 py-2 rounded-xl border border-blue-400/60 bg-blue-950/85 hover:bg-blue-900 text-blue-100 font-extrabold text-[12px] cursor-pointer text-center transition-colors"
          >
            {showHojaDespiece
              ? '📐 Ocultar Despiece Total (6.10 m)'
              : '📐 Ver Despiece Total (Tramos 6.10 m)'}
          </button>
          <button
            type="button"
            id="btn-mod-pdf-orden-taller"
            disabled={pdfOrdenLoading}
            onClick={() => void handleDescargarOrdenProduccionHoja()}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-70 border border-slate-500 text-slate-100 font-extrabold text-[12px] cursor-pointer text-center transition-colors"
          >
            {pdfOrdenLoading ? '⏳ Generando PDF...' : '🏭 PDF Orden de Producción'}
          </button>
          <button
            type="button"
            id="btn-mod-lista-compras-wa"
            onClick={handleOpenListaComprasWa}
            className="min-h-[42px] px-3 py-2 rounded-xl border border-emerald-400/60 bg-emerald-950/85 hover:bg-emerald-900 text-emerald-100 font-extrabold text-[12px] cursor-pointer text-center transition-colors"
          >
            🛒 Lista de Compras WhatsApp
          </button>
        </div>

        {showHojaDespiece && effectiveToolsPartidas.length > 0 && (
          <div
            ref={despieceTotalPanelRef}
            id="mod-despiece-total-panel"
            className="mt-3 pt-3 border-t border-slate-700/80"
          >
            <Tramos610AcomodadosSection
              id="mod-tramos-610-hoja-actual"
              optimizacion={hojaOpt1D}
              compact
              getPerfilFotoUrl={(card) => getRealCropUrl(card.perfilId, card.codigo, card.perfilNombre)}
              cleanCodigo={cleanOfficialProfileClaveDisplay}
              onSelectPerfil={(card, fotoRealUrl) =>
                openZoomPerfil({
                  perfilId: card.perfilId,
                  codigo: cleanOfficialProfileClaveDisplay(card.codigo),
                  nombre: card.perfilNombre,
                  subtitulo: `${card.headerRight} · ${card.subtitulo}`,
                  fotoRealUrl,
                })
              }
            />
          </div>
        )}
      </div>

      {activoLev && activoLev.piezas.length > 0 && (
        <div id="mod-lev-activo-panel" className="mb-4 flex flex-col gap-3">
          <CollapsibleAccordion
            id="acc-mod-cliente"
            title="👤 Datos del cliente (Levantamiento activo)"
            summary={[
              activoLev.cliente || 'Cliente General',
              activoLev.telefono ? `Tel: ${activoLev.telefono}` : '',
              activoLev.fecha ? `Fecha: ${activoLev.fecha}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
            open={accClienteOpen}
            onToggle={() => setAccClienteOpen((v) => !v)}
            tone="light"
            className="shadow-md"
            rightAction={
              <button
                type="button"
                id="btn-mod-limpiar-lev"
                onClick={handleClearActivoLev}
                className="min-h-[32px] px-2.5 py-1 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[11.5px] font-bold cursor-pointer"
              >
                🧹 Limpiar
              </button>
            }
          >
            <div className="min-w-0">
              <div className="text-[15px] font-extrabold text-slate-900">
                {activoLev.cliente || 'Cliente General'}
              </div>
              {(activoLev.telefono || activoLev.direccion || activoLev.fecha) && (
                <div className="text-[12px] text-slate-600 mt-0.5">
                  {[
                    activoLev.telefono ? `Tel: ${activoLev.telefono}` : '',
                    activoLev.direccion || '',
                    activoLev.fecha ? `Fecha: ${activoLev.fecha}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
            </div>
          </CollapsibleAccordion>

          <CollapsibleAccordion
            id="acc-mod-trabajos"
            title={`🪟 Trabajos a modular / Lista de cortes (${activoLev.piezas.length})`}
            summary={`${selectedLevIds.length}/${allLevPiezas.length} seleccionado(s) · Perfiles, tramos 6.10 m y vidrio 2D`}
            open={accTrabajosOpen}
            onToggle={() => setAccTrabajosOpen((v) => !v)}
            tone="light"
            className="shadow-md"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 flex-wrap">
                <label
                  htmlFor="chk-mod-select-all"
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-blue-300 bg-blue-50 text-blue-900 text-[12px] font-extrabold cursor-pointer select-none"
                >
                  <input
                    id="chk-mod-select-all"
                    type="checkbox"
                    checked={allLevSelected}
                    onChange={toggleSelectAllLev}
                    className="w-4 h-4 accent-blue-600 cursor-pointer"
                  />
                  <span>
                    Seleccionar todos los trabajos ({selectedLevIds.length}/{allLevPiezas.length})
                  </span>
                </label>

                {onSendVidriosToOptimizer && (
                  <button
                    type="button"
                    id="btn-mod-send-selected-vidrio"
                    disabled={effectiveVidrios.length === 0}
                    onClick={() => {
                      if (effectiveVidrios.length === 0) {
                        onShowToast(
                          'Selecciona al menos un trabajo con vidrio para optimizar en 2D'
                        );
                        return;
                      }
                      onSendVidriosToOptimizer(effectiveVidrios);
                    }}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-[12px] font-extrabold cursor-pointer shadow-sm"
                  >
                    ✂️ Enviar seleccionados a Vidrio 2D ({effectiveVidrios.length})
                  </button>
                )}

                <div className="flex items-center gap-1.5">
                  <label htmlFor="sel-mod-vidrio" className="text-[11px] font-bold text-slate-600">
                    Vidrio:
                  </label>
                  <select
                    id="sel-mod-vidrio"
                    value={vidrioSeleccionado}
                    onChange={(e) => setVidrioSeleccionado(e.target.value)}
                    className="min-h-[32px] rounded-lg border border-slate-300 bg-white px-2 text-[11.5px] font-bold text-slate-800"
                  >
                    <option value="Vidrio claro 6 mm">Vidrio claro 6 mm</option>
                    <option value="Vidrio claro 4 mm">Vidrio claro 4 mm</option>
                    <option value="Filtrasol 6 mm">Filtrasol 6 mm</option>
                    <option value="Tintex 6 mm">Tintex 6 mm</option>
                    <option value="Esmerilado 6 mm">Esmerilado 6 mm</option>
                    <option value="Reflecta 6 mm">Reflecta 6 mm</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activoLev.piezas.map((p, idx) => {
                const resolved = resolveLineaFromLevantamiento(p);
                const supported = Boolean(resolved.modelo && resolved.cat);
                const isChecked = selectedLevIds.includes(p.id);
                const isActivePreview = activeLevPiezaId === p.id;
                return (
                  <div
                    key={p.id}
                    id={`mod-job-card-${p.id}`}
                    data-selected={isChecked ? 'true' : 'false'}
                    className={`rounded-2xl border p-3 flex flex-col gap-2 transition-all ${
                      isChecked
                        ? supported
                          ? 'border-2 border-blue-600 bg-blue-50 dark:bg-blue-950/65 dark:border-blue-400 shadow-md ring-1 ring-blue-400/40'
                          : 'border-2 border-amber-500 bg-amber-50 dark:bg-amber-950/60 dark:border-amber-400 shadow-md ring-1 ring-amber-400/35'
                        : 'border-slate-300 bg-slate-50 dark:bg-slate-900/60 dark:border-slate-700 hover:border-blue-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 flex-1 min-w-0">
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar trabajo ${idx + 1}: ${p.tipo}`}
                          checked={isChecked}
                          onChange={() => toggleSelectOneLev(p.id)}
                          className="mt-0.5 w-4 h-4 accent-blue-600 cursor-pointer shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (supported) {
                              handleSelectLevPieza(p);
                            } else {
                              onShowToast(
                                'Puedes asignar un modelo o enviar este trabajo directo a Vidrio 2D / Cotización.'
                              );
                            }
                            if (!selectedLevIds.includes(p.id)) {
                              toggleSelectOneLev(p.id);
                            }
                          }}
                          className="flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <strong className="text-[13px] font-extrabold text-slate-900 dark:text-white truncate">
                              {idx + 1}. {p.tipo}
                            </strong>
                            {isChecked && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-white text-[10px] font-extrabold ${
                                  supported ? 'bg-blue-600' : 'bg-amber-600'
                                }`}
                              >
                                Incluido
                              </span>
                            )}
                            {isActivePreview && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-extrabold">
                                En vista
                              </span>
                            )}
                          </div>
                          <div className="text-[11.5px] text-slate-700 dark:text-slate-200 mt-0.5 truncate">
                            {p.area ? `${p.area} · ` : ''}
                            <span className="mono font-bold text-slate-900 dark:text-white">
                              {formatMedidaText(p)}
                            </span>
                            {` · Cant: ${p.cant}`}
                          </div>
                          {!supported && (
                            <span className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 dark:bg-amber-900/60 dark:border-amber-400/60 dark:text-amber-100 text-[10px] font-extrabold">
                              Cálculo de vidrio y cotización directa
                            </span>
                          )}
                          {supported && formatPiezaSpecs(p) && (
                            <div className="text-[10.5px] font-bold text-blue-800 dark:text-blue-200 mt-0.5 truncate">
                              {formatPiezaSpecs(p)}
                            </div>
                          )}
                          {p.notas && (
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                              {p.notas}
                            </div>
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveLevPieza(p.id)}
                        aria-label={`Quitar ${p.tipo}`}
                        className="min-h-[32px] px-2.5 py-1 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:border-rose-400/60 dark:text-rose-200 text-[11px] font-extrabold cursor-pointer shrink-0"
                      >
                        Quitar
                      </button>
                    </div>

                    {!supported && (
                      <div className="pt-2 border-t border-amber-200/80 dark:border-amber-700/60 flex flex-wrap items-center gap-2">
                        <label
                          htmlFor={`sel-assign-model-${p.id}`}
                          className="text-[11px] font-extrabold text-amber-950 dark:text-amber-100"
                        >
                          Asignar modelo:
                        </label>
                        <select
                          id={`sel-assign-model-${p.id}`}
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) handleReassignLevPiezaTipo(p.id, e.target.value);
                          }}
                          className="min-h-[32px] flex-1 min-w-[155px] rounded-lg border border-amber-300 bg-white px-2 text-[11.5px] font-bold text-slate-900 cursor-pointer"
                        >
                          <option value="">Elegir modelo de aluminio...</option>
                          <option value="Ventana Corrediza">Ventana Corrediza</option>
                          <option value="Ventana Fija">Ventana Fija</option>
                          <option value="Puerta Abatible">Puerta Abatible</option>
                          <option value="Cancel de Baño">Cancel de Baño</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleSendDirectCancelToHoja(p)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold cursor-pointer shrink-0"
                        >
                          Cotizar directo
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {((multiJobResult && multiJobResult.totalTrabajos > 0) ||
              directGlassFromSelected.length > 0) && (
              <div
                id="mod-multi-summary"
                className="mt-3 p-3 rounded-xl border border-blue-300 bg-blue-50 dark:bg-blue-950/65 dark:border-blue-500/60 flex flex-wrap items-center justify-between gap-2 text-[12px]"
              >
                <div className="font-extrabold text-blue-950 dark:text-white">
                  Cálculo completo activo: {selectedLevIds.length} trabajo(s) seleccionado(s)
                  {multiJobResult && multiJobResult.totalTrabajos > 0 ? (
                    <>
                      {' '}
                      · <span className="mono">{multiJobResult.totalAluminioM.toFixed(2)} m</span>{' '}
                      aluminio ({optimizacion1D.tramos610Totales} tramo(s) 6.10 m)
                    </>
                  ) : (
                    ' · Vidrio 2D y cotización directa'
                  )}
                </div>
                <div className="text-[11.5px] font-bold text-blue-800 dark:text-blue-200">
                  {effectiveVidrios.reduce((a, v) => a + v.pzas, 0)} cristal(es) listos para corte 2D
                </div>
              </div>
            )}
          </CollapsibleAccordion>
        </div>
      )}

      {/* Barra de pasos */}
      <div className="bg-white text-[#1E293B] border-[1.5px] border-slate-300 rounded-[18px] p-2 sm:p-3 mb-4 shadow-md">
        <div className="grid grid-cols-5 gap-1 sm:gap-1.5">
          {STEP_ITEMS.map((item) => {
            const active = step === item.num;
            const completed = step > item.num;
            return (
              <button
                key={item.num}
                type="button"
                onClick={() => {
                  if (item.num === 2) openMosquiteroModal();
                  else setStep(item.num);
                }}
                className={`min-w-0 min-h-[42px] px-0.5 sm:px-2 py-1.5 rounded-xl font-extrabold border cursor-pointer transition-all flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 text-center leading-tight overflow-hidden ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : completed
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span className="sm:hidden block text-[9.5px] font-black opacity-85 leading-none">
                  {item.num}.
                </span>
                <span className="sm:hidden block w-full text-[9px] min-[390px]:text-[10px] tracking-tight leading-none truncate px-0.5">
                  {item.short}
                </span>
                <span className="hidden sm:inline text-[12px] leading-tight truncate">
                  {item.full}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-2.5 pt-2.5 border-t border-slate-200 flex flex-wrap items-center gap-2 text-[11.5px] font-bold text-slate-700">
          <span
            id="mod-selected-model-badge"
            className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-800"
          >
            {selectedModelo.categoria === 'puertas' ? 'Puerta' : 'Ventana'} {selectedModelo.nombre}
            {(modeloId === 'win-corrediza' || modeloId === 'door-corrediza') &&
              (hojasCount === 3
                ? ' (O-X-O · 3 hojas)'
                : effectiveConfigHojas === 'dos-corredizas'
                  ? ' Doble Corrediza (X-X)'
                  : ' (O-X)')}
          </span>
          <button
            type="button"
            onClick={openMosquiteroModal}
            className="px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 font-bold cursor-pointer hover:bg-teal-100"
          >
            {conMosquitero ? '✓ Con mosquitero' : 'Sin mosquitero'}
          </button>
          {step >= 3 && (
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 text-slate-800">
              {selectedSerie.nombre} · {selectedSublinea.nombre}
            </span>
          )}
        </div>
      </div>

      {/* ==================== PASO 1: MODELO ==================== */}
      {step === 1 && (
        <div className="bg-white text-[#1E293B] border-[1.5px] border-slate-300 rounded-[20px] p-4 sm:p-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div>
              <h2 className="m-0 text-[18px] font-extrabold">
                Paso 1: Elige el tipo de ventana o puerta
              </h2>
              <p className="m-0 text-[12.5px] text-slate-600 mt-0.5">
                Toca el modelo que vas a modular para pasar al siguiente paso
              </p>
            </div>
          </div>

          <div className="inv-segmented-tabs grid grid-cols-2 gap-1.5 p-1.5 rounded-[14px] bg-[#13315C] border border-slate-400/30 mb-4">
            <button
              type="button"
              id="mod-tab-ventanas"
              onClick={() => setCategoria('ventanas')}
              className={`min-h-[42px] rounded-[10px] text-[13.5px] font-extrabold cursor-pointer transition-colors ${
                categoria === 'ventanas'
                  ? 'bg-white text-[#1E293B] shadow'
                  : 'bg-transparent text-slate-300'
              }`}
            >
              Ventanas (7)
            </button>
            <button
              type="button"
              id="mod-tab-puertas"
              onClick={() => setCategoria('puertas')}
              className={`min-h-[42px] rounded-[10px] text-[13.5px] font-extrabold cursor-pointer transition-colors ${
                categoria === 'puertas'
                  ? 'bg-white text-[#1E293B] shadow'
                  : 'bg-transparent text-slate-300'
              }`}
            >
              Puertas (2)
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {modelosVisibles.map((m) => {
              const isCorredizaWin = m.id === 'win-corrediza';
              const selected =
                modeloId === m.id &&
                (!isCorredizaWin || effectiveConfigHojas !== 'dos-corredizas');
              return (
                <React.Fragment key={m.id}>
                  <button
                    type="button"
                    id={`mod-modelo-${m.id}`}
                    onClick={() => handlePickModelo(m.id, 'fijo-corredizo')}
                    className={`p-3 rounded-[16px] border-[1.5px] text-left cursor-pointer transition-all hover:-translate-y-0.5 active:scale-95 flex flex-col gap-2 ${
                      selected
                        ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                        : 'border-slate-300 bg-slate-50 hover:border-blue-400'
                    }`}
                  >
                    <div
                      data-preserve-light="true"
                      className="w-full rounded-xl bg-white border border-slate-200 p-2 flex items-center justify-center"
                    >
                      <ModelSvgIllustration modeloId={m.id} />
                    </div>
                    <div>
                      <strong className="block text-[14.5px] font-extrabold text-slate-900">
                        {isCorredizaWin ? 'Corrediza (O-X)' : m.nombre}
                      </strong>
                      <span className="block text-[11.5px] text-slate-600 mt-0.5 leading-snug">
                        {isCorredizaWin ? '1 hoja fija + 1 hoja móvil con traslape central' : m.resumen}
                      </span>
                    </div>
                  </button>
                  {isCorredizaWin && (
                    <button
                      type="button"
                      id="mod-modelo-win-corrediza-xx"
                      onClick={() => handlePickModelo('win-corrediza', 'dos-corredizas')}
                      className={`p-3 rounded-[16px] border-[1.5px] text-left cursor-pointer transition-all hover:-translate-y-0.5 active:scale-95 flex flex-col gap-2 ${
                        modeloId === 'win-corrediza' && effectiveConfigHojas === 'dos-corredizas'
                          ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                          : 'border-slate-300 bg-slate-50 hover:border-blue-400'
                      }`}
                    >
                      <div
                        data-preserve-light="true"
                        className="w-full rounded-xl bg-white border border-slate-200 p-2 flex items-center justify-center"
                      >
                        <ModelSvgIllustration modeloId="win-corrediza" />
                      </div>
                      <div>
                        <strong className="block text-[14.5px] font-extrabold text-slate-900">
                          Doble Corrediza (X-X)
                        </strong>
                        <span className="block text-[11.5px] text-slate-600 mt-0.5 leading-snug">
                          2 hojas móviles (Hoja Móvil 1 y Hoja Móvil 2)
                        </span>
                      </div>
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== PASO 3: LÍNEA / SERIE Y SUBLÍNEA ==================== */}
      {step === 3 && (
        <div className="bg-white text-[#1E293B] border-[1.5px] border-slate-300 rounded-[20px] p-4 sm:p-5 shadow-xl flex flex-col gap-5">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div>
              <h2 className="m-0 text-[18px] font-extrabold">
                Paso 3: Selecciona Línea / Serie y Sublínea
              </h2>
              <p className="m-0 text-[12.5px] text-slate-600 mt-0.5">
                Define la serie del perfil y la categoría hermética para ajustar los descuentos estándar
              </p>
            </div>
            <div
              data-testid="modulacion-vigencia-badge"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900 text-[11.5px] font-extrabold"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
              <span>
                {catalogVigenciaLabel ||
                  'Catálogos Oficiales Vigentes 2026 • Próxima Actualización Anual: 2027'}
              </span>
            </div>
          </div>

          <div>
            {onOpenMisLineasModal && (
              <div className="mb-3">
                <MisLineasQuickBar
                  selectedLineas={misLineas}
                  showAllLines={verTodasLasLineas}
                  onToggleShowAllLines={setVerTodasLasLineas}
                  onOpenModal={onOpenMisLineasModal}
                  tone="light"
                  contextLabel="Series"
                  fellBackToAll={seriesFiltradasRes.fellBackToAll}
                  hiddenCount={seriesFiltradasRes.hiddenCount}
                  idPrefix="mod-mis-lineas"
                />
              </div>
            )}
            <span className="block text-[12.5px] font-extrabold uppercase tracking-wide text-slate-600 mb-2">
              1. Línea o Serie
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {seriesFiltradasRes.items.map((s) => {
                const selected = serieId === s.id;
                const isMine = misLineas.length > 0 && matchedModSerieIds.has(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    id={`mod-serie-${s.id}`}
                    data-serie-active={selected ? 'true' : 'false'}
                    data-workline-match={isMine ? 'true' : 'false'}
                    aria-pressed={selected}
                    onClick={() => {
                      setSerieId(s.id);
                      if (s.id === 'serie-4600' && modeloId === 'win-corrediza') {
                        setHojasCount(2);
                        setConfiguracionHojas('dos-corredizas');
                        setDistribucionHojas('X-X');
                      }
                    }}
                    className={`p-3 rounded-xl text-left cursor-pointer transition-all active:scale-95 ${
                      selected
                        ? 'border-2 border-blue-600 bg-blue-50 ring-1 ring-blue-500 shadow-md'
                        : 'border-[1.5px] border-slate-300 bg-slate-50 hover:border-blue-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-[14px] font-extrabold text-slate-900">
                        {selected ? '✓ ' : verTodasLasLineas && isMine ? '★ ' : ''}
                        {s.nombre}
                      </strong>
                      <span className="mono text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-white border border-slate-300 text-blue-700 shrink-0">
                        {s.espesorLabel}
                      </span>
                    </div>
                    <span className="block text-[11.5px] text-slate-600 mt-1 leading-snug">
                      {s.descripcion}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-[12.5px] font-extrabold uppercase tracking-wide text-slate-600 mb-2">
              2. Sublínea
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {MODULACION_SUBLINEAS.map((sl) => {
                const selected = sublineaId === sl.id;
                return (
                  <button
                    key={sl.id}
                    type="button"
                    id={`mod-sublinea-${sl.id}`}
                    data-serie-active={selected ? 'true' : 'false'}
                    aria-pressed={selected}
                    onClick={() => setSublineaId(sl.id)}
                    className={`p-3.5 rounded-xl text-left cursor-pointer transition-all active:scale-95 ${
                      selected
                        ? 'border-2 border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500 shadow-md'
                        : 'border-[1.5px] border-slate-300 bg-slate-50 hover:border-emerald-400'
                    }`}
                  >
                    <strong
                      className={`block text-[13.5px] font-extrabold ${
                        selected ? 'text-emerald-950 dark:text-white' : 'text-slate-900'
                      }`}
                    >
                      {selected ? `✓ ${sl.nombre}` : sl.nombre}
                    </strong>
                    <span
                      className={`block text-[11.5px] mt-1 leading-snug ${
                        selected ? 'text-emerald-800 dark:text-emerald-50' : 'text-slate-600'
                      }`}
                    >
                      {sl.descripcion}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={openMosquiteroModal}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[13px] cursor-pointer"
            >
              ← Cambiar mosquitero
            </button>
            <button
              type="button"
              id="btn-mod-go-step4"
              onClick={() => setStep(4)}
              className="min-h-[46px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[13.5px] cursor-pointer shadow-md"
            >
              Ver perfiles requeridos (Paso 4) →
            </button>
          </div>
        </div>
      )}

      {/* ==================== PASO 4: PERFILES ==================== */}
      {step === 4 && (
        <div className="bg-white text-[#1E293B] border-[1.5px] border-slate-300 rounded-[20px] p-4 sm:p-5 shadow-xl flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="m-0 text-[18px] font-extrabold">
                Paso 4: Perfiles requeridos y sección transversal
              </h2>
              <p className="m-0 text-[12.5px] text-slate-600 mt-0.5">
                Organizados por sección para armar tu{' '}
                {selectedModelo.categoria === 'puertas' ? 'puerta' : 'ventana'}{' '}
                <strong>{selectedModelo.nombre}</strong> en <strong>{selectedSerie.nombre}</strong> (
                {selectedSublinea.nombre})
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="sel-mod-marca-step4"
                className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600"
              >
                Marca:
              </label>
              <select
                id="sel-mod-marca-step4"
                value={preferredBrandId}
                onChange={(e) => handleSelectModBrand(e.target.value)}
                className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-[12.5px] font-bold text-slate-800 cursor-pointer"
              >
                {brandOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {(modeloId === 'win-corrediza' || modeloId === 'door-corrediza') && (
            <div
              id="mod-l3-config-bar"
              className="rounded-xl border border-blue-200 bg-blue-50/70 p-2.5 sm:p-3 flex flex-wrap items-center gap-2.5 sm:gap-3"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-extrabold uppercase tracking-wide text-blue-900 mr-1">
                  Hojas:
                </span>
                <button
                  type="button"
                  id="btn-l3-hojas-2"
                  aria-pressed={(hojasCount ?? 2) !== 3 && effectiveConfigHojas === 'fijo-corredizo'}
                  onClick={() => {
                    setHojasCount(2);
                    setConfiguracionHojas('fijo-corredizo');
                    setDistribucionHojas('O-X');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-extrabold border cursor-pointer transition-colors ${
                    (hojasCount ?? 2) !== 3 && effectiveConfigHojas === 'fijo-corredizo'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'
                  }`}
                >
                  2 hojas (O-X)
                </button>
                <button
                  type="button"
                  id="btn-l3-hojas-2-xx"
                  aria-pressed={(hojasCount ?? 2) !== 3 && effectiveConfigHojas === 'dos-corredizas'}
                  onClick={() => {
                    setHojasCount(2);
                    setConfiguracionHojas('dos-corredizas');
                    setDistribucionHojas('X-X');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-extrabold border cursor-pointer transition-colors ${
                    (hojasCount ?? 2) !== 3 && effectiveConfigHojas === 'dos-corredizas'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'
                  }`}
                >
                  Doble Corrediza (X-X)
                </button>
                {modeloId === 'win-corrediza' && serieId === 'linea-3' && (
                  <button
                    type="button"
                    id="btn-l3-hojas-3"
                    aria-pressed={hojasCount === 3}
                    onClick={() => {
                      setHojasCount(3);
                      setConfiguracionHojas('fijo-corredizo');
                      setDistribucionHojas('O-X-O');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11.5px] font-extrabold border cursor-pointer transition-colors ${
                      hojasCount === 3
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'
                    }`}
                  >
                    3 hojas (+ Riel 7818)
                  </button>
                )}
              </div>

              {modeloId === 'win-corrediza' && serieId === 'linea-3' && (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-blue-900 mr-1">
                      Zoclo:
                    </span>
                    <button
                      type="button"
                      id="btn-l3-zoclo-7835"
                      onClick={() => setZocloL3Reforzado(false)}
                      className={`px-2.5 py-1 rounded-lg text-[11.5px] font-extrabold border cursor-pointer transition-colors ${
                        !zocloL3Reforzado
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'
                      }`}
                    >
                      Zoclo 7835
                    </button>
                    <button
                      type="button"
                      id="btn-l3-zoclo-7842"
                      onClick={() => setZocloL3Reforzado(true)}
                      className={`px-2.5 py-1 rounded-lg text-[11.5px] font-extrabold border cursor-pointer transition-colors ${
                        zocloL3Reforzado
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'
                      }`}
                    >
                      Zoclo 2 Venas 7842
                    </button>
                  </div>

                  <label
                    htmlFor="chk-mod-l3-zoclo-arriba-abajo"
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-white/90 cursor-pointer"
                  >
                    <span className="text-[11px] font-extrabold text-blue-950">
                      Usar Zoclo (7835) arriba y abajo en hojas sin fijo
                    </span>
                    <input
                      id="chk-mod-l3-zoclo-arriba-abajo"
                      type="checkbox"
                      checked={usarZocloArribaAbajoL3}
                      onChange={(e) => setUsarZocloArribaAbajoL3(e.target.checked)}
                      className="w-4 h-4 accent-blue-600 shrink-0 cursor-pointer"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-blue-900 mr-1">
                      División:
                    </span>
                    {(
                      [
                        { id: 'none', label: 'Sin intermedio' },
                        { id: '9082', label: 'Intermedio 9082' },
                        { id: '9082c', label: 'Intermedio 9082 C' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        id={`btn-l3-intermedio-${opt.id}`}
                        onClick={() => setIntermedioL3Mode(opt.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11.5px] font-extrabold border cursor-pointer transition-colors ${
                          intermedioL3Mode === opt.id
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {modeloId === 'door-batiente' && (
            <div className="flex flex-col gap-2.5">
              <div
                id="mod-puerta-batiente-config-bar"
                className="rounded-xl border border-blue-200 bg-blue-50/70 p-2.5 sm:p-3 flex flex-wrap items-center gap-2.5 sm:gap-3"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wide text-blue-900 mr-1">
                    Línea y Serie:
                  </span>
                  <button
                    type="button"
                    id="btn-mod-puerta-var-nacional"
                    aria-pressed={puertaBatienteVariante === 'puerta-nacional'}
                    onClick={() => {
                      setPuertaBatienteVariante('puerta-nacional');
                      setCortadosMap({});
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11.5px] font-extrabold border cursor-pointer transition-colors ${
                      puertaBatienteVariante === 'puerta-nacional'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'
                    }`}
                  >
                    Estándar Serie Puerta (9204/9207/9187)
                  </button>
                  <button
                    type="button"
                    id="btn-mod-puerta-var-serie3"
                    aria-pressed={puertaBatienteVariante === 'serie-3'}
                    onClick={() => {
                      setPuertaBatienteVariante('serie-3');
                      setPuertaBatienteMarcoClave('8550');
                      setCortadosMap({});
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11.5px] font-extrabold border cursor-pointer transition-colors ${
                      puertaBatienteVariante === 'serie-3'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'
                    }`}
                  >
                    Puerta Batiente Nacional Serie 3" (8550/9236/7842/9082)
                  </button>
                </div>

                {puertaBatienteVariante === 'puerta-nacional' ? (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-extrabold uppercase tracking-wide text-blue-900 mr-1">
                        Marco Batiente (3 pzas):
                      </span>
                      {(
                        [
                          ['8550', '8550 con venas'],
                          ['8570', '8570 Batiente'],
                          ['5844', '5844 Batiente'],
                        ] as const
                      ).map(([clave, lbl]) => (
                        <button
                          key={clave}
                          type="button"
                          id={`btn-mod-puerta-marco-${clave}`}
                          aria-pressed={puertaBatienteMarcoClave === clave}
                          onClick={() => {
                            setPuertaBatienteMarcoClave(clave);
                            setCortadosMap({});
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11.5px] font-extrabold border cursor-pointer transition-colors ${
                            puertaBatienteMarcoClave === clave
                              ? 'bg-slate-800 text-white border-slate-800'
                              : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    <label
                      htmlFor="chk-mod-puerta-intermedio-9183"
                      className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-blue-200 bg-white cursor-pointer text-[11.5px] font-extrabold text-blue-950"
                    >
                      <input
                        id="chk-mod-puerta-intermedio-9183"
                        type="checkbox"
                        checked={puertaBatienteIntermedio}
                        onChange={(e) => {
                          setPuertaBatienteIntermedio(e.target.checked);
                          setCortadosMap({});
                        }}
                        className="w-4 h-4 accent-blue-600 cursor-pointer"
                      />
                      <span>Incluir Intermedio (9183)</span>
                    </label>
                  </>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="chk-mod-puerta-intermedio-9082"
                      className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-emerald-300 bg-white cursor-pointer text-[11.5px] font-extrabold text-emerald-950"
                    >
                      <input
                        id="chk-mod-puerta-intermedio-9082"
                        type="checkbox"
                        checked={puertaBatienteIntermedio}
                        onChange={(e) => {
                          setPuertaBatienteIntermedio(e.target.checked);
                          setCortadosMap({});
                        }}
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
                      />
                      <span>Puerta seccionada · Incluir Intermedio (9082)</span>
                    </label>
                    {puertaBatienteIntermedio && (
                      <div className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white p-0.5">
                        {(
                          [
                            ['horizontal', 'División Horizontal'],
                            ['vertical', 'División Vertical'],
                          ] as const
                        ).map(([orient, lbl]) => (
                          <button
                            key={orient}
                            type="button"
                            id={`btn-mod-puerta-s3-div-${orient}`}
                            aria-pressed={puertaDivisionOrientacion === orient}
                            onClick={() => {
                              setPuertaDivisionOrientacion(orient);
                              setCortadosMap({});
                            }}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold cursor-pointer ${
                              puertaDivisionOrientacion === orient
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {puertaBatienteVariante === 'serie-3' && (
                <PuertaBatienteSerie3SpecCard
                  tone="light"
                  includeIntermedioActive={puertaBatienteIntermedio}
                  divisionOrientacion={puertaDivisionOrientacion}
                  idPrefix="mod-puerta-s3-ficha"
                />
              )}
            </div>
          )}

          <div className="flex flex-col gap-3 sm:gap-4">
            {seccionesMetaPaso4.map((sec) => {
              const items = perfilesPaso4.filter((item) => item.seccion === sec.id);
              if (items.length === 0) return null;
              return (
                <div
                  key={sec.id}
                  data-mod-section={sec.id}
                  className="rounded-2xl border border-slate-300 bg-slate-50/70 p-2.5 sm:p-3.5"
                >
                  <div className="flex items-center justify-between gap-2 mb-2 sm:mb-2.5">
                    <div className="min-w-0">
                      <h3 className="m-0 text-[13px] sm:text-[14px] font-extrabold text-blue-700 uppercase tracking-wide leading-tight">
                        {sec.titulo}
                      </h3>
                      <p className="m-0 text-[11px] sm:text-[11.5px] text-slate-500 leading-snug">
                        {sec.subtitulo}
                      </p>
                    </div>
                    <span className="mono text-[10.5px] sm:text-[11px] font-bold text-slate-600 shrink-0 tabular-nums">
                      {items.length} perfiles
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 sm:gap-2.5">
                    {items.map((item) => {
                      const itemCropUrl = getRealCropUrl(item.perfilId, item.codigo, item.nombre);
                      const cleanItemCodigo = cleanOfficialProfileClaveDisplay(item.codigo);
                      const calcInfo = paso4MeasureById.get(item.id);
                      const compactQty = `×${item.cantidad} ${item.orientacion === 'horizontal' ? 'H' : 'V'}`;
                      return (
                        <div
                          key={item.id}
                          data-mod-profile-card="true"
                          className="p-2 sm:p-3 rounded-xl border border-slate-300 bg-white flex items-center gap-2 sm:gap-3 min-w-0 overflow-hidden"
                        >
                          <button
                            type="button"
                            data-preserve-light="true"
                            onClick={() =>
                              openZoomPerfil({
                                perfilId: item.perfilId,
                                codigo: cleanItemCodigo,
                                nombre: item.nombre,
                                subtitulo: `${item.cantidadLabel}${calcInfo ? ` · ${calcInfo.medidaCm.toFixed(1)} cm (${calcInfo.angulo})` : ''} · ${item.rol}`,
                                orientacion: item.orientacion,
                                fotoRealUrl: itemCropUrl,
                              })
                            }
                            title={`Ampliar dibujo técnico de ${item.nombre}`}
                            aria-label={`Ampliar dibujo técnico de ${item.nombre}`}
                            className="w-11 h-11 sm:w-[58px] sm:h-[58px] rounded-lg sm:rounded-xl bg-white border border-slate-200 hover:border-blue-500 hover:ring-2 hover:ring-blue-400/40 flex items-center justify-center shrink-0 p-1 cursor-zoom-in transition-all active:scale-95"
                          >
                            <PerfilSectionSvg
                              perfilId={item.perfilId}
                              fotoRealUrl={itemCropUrl}
                              orientacion={item.orientacion}
                              size={42}
                              className="w-9 h-9 sm:w-12 sm:h-12"
                            />
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="mono text-[10px] sm:text-[10.5px] font-black px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 shrink-0 tabular-nums">
                                  {cleanItemCodigo}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-900 mono text-[10px] sm:text-[10.5px] font-extrabold shrink-0 tabular-nums">
                                  <span className="sm:hidden">{compactQty}</span>
                                  <span className="hidden sm:inline">{item.cantidadLabel}</span>
                                </span>
                              </div>
                              {calcInfo && (
                                <span className="mono text-[11px] sm:text-[11.5px] font-black text-blue-700 shrink-0 tabular-nums whitespace-nowrap">
                                  {calcInfo.medidaCm.toFixed(1)} cm
                                </span>
                              )}
                            </div>
                            <strong className="block text-[12.5px] sm:text-[13.5px] font-extrabold text-slate-900 leading-tight truncate sm:whitespace-normal sm:break-words mt-0.5">
                              {item.nombre}
                            </strong>
                            <span className="block text-[10.5px] sm:text-[11px] text-slate-600 leading-snug line-clamp-1 sm:line-clamp-2 mt-0.5">
                              {item.rol}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => (onRequestBack ? onRequestBack() : setStep(3))}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[13px] cursor-pointer"
            >
              ← Cambiar serie
            </button>
            <button
              type="button"
              id="btn-mod-go-step5"
              onClick={() => setStep(5)}
              className="min-h-[46px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[13.5px] cursor-pointer shadow-md"
            >
              Calcular cortes y tramos (Paso 5) →
            </button>
          </div>
        </div>
      )}

      {/* ==================== PASO 5: CORTES AGRUPADOS + CHECKLIST + OPTIMIZADOR 1D ==================== */}
      {step === 5 && (
        <div className="bg-white text-[#1E293B] border-[1.5px] border-slate-300 rounded-[20px] p-4 sm:p-5 shadow-xl flex flex-col gap-4 min-w-0 overflow-x-clip">
          <div className="flex flex-wrap items-start justify-between gap-3 min-w-0">
            <div className="min-w-0 flex-1">
              <h2 className="m-0 text-[18px] font-extrabold">
                Paso 5: Medidas, Checklist de Corte y Tramos (6.10 m)
              </h2>
              <p className="m-0 text-[12.5px] text-slate-600 mt-0.5">
                Marca las piezas conforme las cortas en taller y optimiza tramos aprovechando sobrantes del mismo color ({COLORES_CONFIG[colorSeleccionado]?.nombre || colorSeleccionado})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0 max-w-full">
              <select
                id="sel-mod-marca"
                aria-label="Marca o extrusor de perfiles"
                value={preferredBrandId}
                onChange={(e) => handleSelectModBrand(e.target.value)}
                className="flex-1 sm:flex-initial min-w-0 max-w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-[12px] font-bold text-slate-800 cursor-pointer"
              >
                {brandOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
              <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-300 shrink-0 max-w-full">
                <button
                  type="button"
                  id="btn-mod-unit-cm"
                  onClick={() => handleToggleUnidad('cm')}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[12px] font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
                    unidad === 'cm' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-700'
                  }`}
                >
                  cm
                </button>
                <button
                  type="button"
                  id="btn-mod-unit-m"
                  onClick={() => handleToggleUnidad('m')}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[12px] font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
                    unidad === 'm' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-700'
                  }`}
                >
                  metros (m)
                </button>
              </div>
            </div>
          </div>

          {(() => {
            const modDimensionWarning = evaluatePreventiveDimensionWarning({
              modulacionSerieId: serieId,
              anchoCm: calculoCortes.anchoCm,
              altoCm: calculoCortes.altoCm,
            });
            return (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-300">
                  <div>
                    <label htmlFor="inp-mod-ancho" className="block text-[12px] font-extrabold text-slate-700 mb-1">
                      Ancho del vano ({unidad})
                    </label>
                    <input
                      id="inp-mod-ancho"
                      type="number"
                      step={unidad === 'm' ? '0.01' : '0.5'}
                      min={unidad === 'm' ? 0.2 : 20}
                      value={anchoInput}
                      onChange={(e) => {
                        setAnchoInput(e.target.value);
                        setCortadosMap({});
                      }}
                      className={`w-full min-h-[44px] rounded-xl border px-3 mono text-[16px] font-extrabold transition-colors ${
                        modDimensionWarning?.exceedsWidth
                          ? 'border-amber-500 bg-amber-50/70 ring-1 ring-amber-400/60 text-amber-950'
                          : 'border-slate-300 bg-white'
                      }`}
                    />
                    <span className="block text-[11px] text-slate-500 mono mt-1">
                      Equivalente: {calculoCortes.anchoCm} cm ({round2(calculoCortes.anchoCm / 100)} m)
                    </span>
                  </div>

                  <div>
                    <label htmlFor="inp-mod-alto" className="block text-[12px] font-extrabold text-slate-700 mb-1">
                      Alto del vano ({unidad})
                    </label>
                    <input
                      id="inp-mod-alto"
                      type="number"
                      step={unidad === 'm' ? '0.01' : '0.5'}
                      min={unidad === 'm' ? 0.2 : 20}
                      value={altoInput}
                      onChange={(e) => {
                        setAltoInput(e.target.value);
                        setCortadosMap({});
                      }}
                      className={`w-full min-h-[44px] rounded-xl border px-3 mono text-[16px] font-extrabold transition-colors ${
                        modDimensionWarning?.exceedsHeight
                          ? 'border-amber-500 bg-amber-50/70 ring-1 ring-amber-400/60 text-amber-950'
                          : 'border-slate-300 bg-white'
                      }`}
                    />
                    <span className="block text-[11px] text-slate-500 mono mt-1">
                      Equivalente: {calculoCortes.altoCm} cm ({round2(calculoCortes.altoCm / 100)} m)
                    </span>
                  </div>
                </div>

                {modDimensionWarning && (
                  <div
                    id="modulacion-dimension-warning"
                    data-testid="modulacion-dimension-warning"
                    role="alert"
                    aria-live="polite"
                    className="rounded-xl border-2 border-amber-400 bg-amber-50 px-3.5 py-2.5 text-amber-900 shadow-sm flex items-start gap-2.5"
                  >
                    <AlertTriangle
                      className="w-5 h-5 text-amber-600 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 text-[12.5px] leading-snug">
                      <div className="font-extrabold text-amber-900">
                        {modDimensionWarning.titulo}
                      </div>
                      <p className="m-0 mt-0.5 font-semibold text-amber-800">
                        {modDimensionWarning.mensaje}
                      </p>
                    </div>
                  </div>
                )}
              </>
            );
          })()}

          {modeloId === 'door-batiente' && (
            <div
              id="mod-paso5-puerta-batiente-bar"
              className="rounded-xl border border-blue-200 bg-blue-50/70 p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px]"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-extrabold text-blue-950">Puerta Batiente Nacional:</span>
                <button
                  type="button"
                  id="btn-paso5-puerta-var-nacional"
                  aria-pressed={puertaBatienteVariante === 'puerta-nacional'}
                  onClick={() => {
                    setPuertaBatienteVariante('puerta-nacional');
                    setCortadosMap({});
                  }}
                  className={`px-2 py-1 rounded-lg font-extrabold border cursor-pointer ${
                    puertaBatienteVariante === 'puerta-nacional'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  Serie Puerta (9204/9207/9187/6370)
                </button>
                <button
                  type="button"
                  id="btn-paso5-puerta-var-serie3"
                  aria-pressed={puertaBatienteVariante === 'serie-3'}
                  onClick={() => {
                    setPuertaBatienteVariante('serie-3');
                    setPuertaBatienteMarcoClave('8550');
                    setCortadosMap({});
                  }}
                  className={`px-2 py-1 rounded-lg font-extrabold border cursor-pointer ${
                    puertaBatienteVariante === 'serie-3'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  Serie 3" (8550/9236/7842/9082)
                </button>
              </div>
              {puertaBatienteVariante === 'puerta-nacional' ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-slate-600">Marco (3 pzas):</span>
                  {(['8550', '8570', '5844'] as const).map((clave) => (
                    <button
                      key={clave}
                      type="button"
                      id={`btn-paso5-puerta-marco-${clave}`}
                      aria-pressed={puertaBatienteMarcoClave === clave}
                      onClick={() => {
                        setPuertaBatienteMarcoClave(clave);
                        setCortadosMap({});
                      }}
                      className={`px-2 py-0.5 rounded-md mono font-extrabold border cursor-pointer ${
                        puertaBatienteMarcoClave === clave
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {clave}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <label
                    htmlFor="chk-paso5-puerta-intermedio-9082"
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-emerald-300 bg-white cursor-pointer font-extrabold text-emerald-950"
                  >
                    <input
                      id="chk-paso5-puerta-intermedio-9082"
                      type="checkbox"
                      checked={puertaBatienteIntermedio}
                      onChange={(e) => {
                        setPuertaBatienteIntermedio(e.target.checked);
                        setCortadosMap({});
                      }}
                      className="w-3.5 h-3.5 accent-emerald-600 cursor-pointer"
                    />
                    <span>Intermedio 9082</span>
                  </label>
                  {puertaBatienteIntermedio && (
                    <button
                      type="button"
                      id="btn-paso5-puerta-s3-toggle-orient"
                      onClick={() => {
                        setPuertaDivisionOrientacion((prev) =>
                          prev === 'horizontal' ? 'vertical' : 'horizontal'
                        );
                        setCortadosMap({});
                      }}
                      className="px-2 py-0.5 rounded-md bg-emerald-600 text-white font-extrabold cursor-pointer"
                    >
                      {puertaDivisionOrientacion === 'vertical' ? '↕ Vertical' : '↔ Horizontal'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div
            role="tablist"
            aria-label="Vistas del Paso 5"
            className="grid grid-cols-2 gap-2.5 w-full min-w-0"
          >
            <button
              type="button"
              role="tab"
              id="btn-mod-tab-cortes"
              aria-selected={paso5Tab === 'cortes'}
              data-tab-active={paso5Tab === 'cortes' ? 'true' : 'false'}
              onClick={() => setPaso5Tab('cortes')}
              className={`min-h-[46px] px-2.5 sm:px-4 py-2 rounded-xl border-2 text-[12px] sm:text-[13.5px] font-extrabold leading-tight cursor-pointer transition-all text-center ${
                paso5Tab === 'cortes'
                  ? 'bg-blue-600 border-blue-400 text-white shadow-md ring-2 ring-blue-500/25'
                  : 'bg-slate-100 border-slate-400 text-slate-800 hover:bg-slate-200 hover:border-slate-500'
              }`}
            >
              Checklist de Cortes{' '}
              <span className="whitespace-nowrap">
                ({totalPiezasCortadas}/{totalPiezasRequeridas})
              </span>
            </button>
            <button
              type="button"
              role="tab"
              id="btn-mod-tab-tramos"
              aria-selected={paso5Tab === 'tramos'}
              data-tab-active={paso5Tab === 'tramos' ? 'true' : 'false'}
              onClick={() => setPaso5Tab('tramos')}
              className={`min-h-[46px] px-2.5 sm:px-4 py-2 rounded-xl border-2 text-[12px] sm:text-[13.5px] font-extrabold leading-tight cursor-pointer transition-all text-center ${
                paso5Tab === 'tramos'
                  ? 'bg-blue-600 border-blue-400 text-white shadow-md ring-2 ring-blue-500/25'
                  : 'bg-slate-100 border-slate-400 text-slate-800 hover:bg-slate-200 hover:border-slate-500'
              }`}
            >
              Optimización de Tramos{' '}
              <span className="whitespace-nowrap">(6.10 m)</span>
            </button>
          </div>

          <SobrantesSugerenciasSection analysis={sobrantesQuoteAnalysis} />

          {paso5Tab === 'cortes' && (
            <div className="flex flex-col gap-3.5">
              {(() => {
                const globalPct =
                  totalPiezasRequeridas > 0
                    ? Math.round((totalPiezasCortadas / totalPiezasRequeridas) * 100)
                    : 0;
                const allDone =
                  totalPiezasRequeridas > 0 && totalPiezasCortadas >= totalPiezasRequeridas;
                return (
                  <div
                    id="mod-cut-summary-card"
                    className={`p-3.5 rounded-2xl border-2 transition-colors ${
                      allDone ? 'border-emerald-500 bg-emerald-50' : 'border-slate-300 bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="min-w-0">
                        <span className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                          Avance de corte en taller
                          {multiJobResult && multiJobResult.totalTrabajos > 1
                            ? ` · ${multiJobResult.totalTrabajos} partidas seleccionadas`
                            : ''}
                        </span>
                        <div className="flex items-baseline gap-2 flex-wrap mt-0.5">
                          <strong className="mono text-[20px] font-black text-blue-700 leading-none">
                            {totalPiezasCortadas}/{totalPiezasRequeridas}
                          </strong>
                          <span
                            id="mod-cut-summary-label"
                            className="text-[13px] font-extrabold text-slate-800"
                          >
                            {formatResumenPerfilesCortes(effectivePerfiles)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`mono px-2.5 py-1 rounded-lg text-[12px] font-extrabold ${
                            allDone
                              ? 'bg-emerald-600 text-white'
                              : 'bg-blue-50 border border-blue-200 text-blue-800'
                          }`}
                        >
                          {allDone ? '✓ 100%' : `${globalPct}%`}
                        </span>
                        {totalPiezasCortadas > 0 && (
                          <button
                            type="button"
                            onClick={() => setCortadosMap({})}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-red-50 hover:border-red-300 hover:text-red-700 text-[11.5px] font-bold text-slate-600 cursor-pointer transition-colors"
                          >
                            Reiniciar
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="w-full h-3 rounded-full bg-slate-200 overflow-hidden shadow-inner">
                      <div
                        className="h-full rounded-full transition-all duration-300 bg-emerald-500"
                        style={{ width: `${globalPct}%` }}
                      />
                    </div>
                  </div>
                );
              })()}

              <div
                id="mod-precut-warning"
                className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11.5px] font-semibold leading-snug"
              >
                {PRE_CUT_WARNING_TEXT}
              </div>

              {seccionesConFilas.map((sec) => {
                const secReq = sec.rows.reduce((a, r) => a + r.cantidad, 0);
                const secDone = sec.rows.reduce((a, r) => a + getCutCount(r.id, r.cantidad), 0);
                const isSectionOpen = !collapsedCutSections[sec.id];
                return (
                  <div
                    key={sec.id}
                    data-cut-accordion={sec.id}
                    className="rounded-2xl border-[1.5px] border-slate-300 overflow-hidden"
                  >
                    <button
                      type="button"
                      id={`btn-mod-sec-toggle-${sec.id}`}
                      aria-expanded={isSectionOpen}
                      aria-controls={`mod-sec-body-${sec.id}`}
                      data-section-accordion-header={sec.id}
                      data-section-open={isSectionOpen ? 'true' : 'false'}
                      onClick={() => handleToggleCutSection(sec.id)}
                      className="w-full bg-[#0B2545] hover:bg-[#11335E] text-white px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-300"
                    >
                      <div className="min-w-0 flex-1">
                        <strong className="block text-[13.5px] font-extrabold uppercase tracking-wide text-white">
                          {sec.titulo}
                        </strong>
                        <span className="block text-[11px] text-slate-200 leading-snug">
                          {sec.subtitulo}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`mono px-2.5 py-1 rounded-lg text-[11.5px] font-extrabold whitespace-nowrap ${
                            secDone >= secReq
                              ? 'bg-emerald-500/25 border border-emerald-400/50 text-emerald-200'
                              : 'bg-white/10 border border-white/25 text-white'
                          }`}
                        >
                          {secDone}/{secReq} pzas
                        </span>
                        <span
                          aria-hidden="true"
                          className="w-7 h-7 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center text-white shrink-0"
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-transform duration-200 ${
                              isSectionOpen ? 'rotate-180' : 'rotate-0'
                            }`}
                          />
                        </span>
                      </div>
                    </button>

                    {isSectionOpen && (
                      <div
                        id={`mod-sec-body-${sec.id}`}
                        data-section-accordion-body={sec.id}
                        className="p-2 bg-slate-50/70 flex flex-col gap-1.5"
                      >
                      {sec.rows.map((row) => {
                        const cutDone = getCutCount(row.id, row.cantidad);
                        const isComplete = cutDone >= row.cantidad;
                        const rowPct =
                          row.cantidad > 0
                            ? Math.min(100, Math.round((cutDone / row.cantidad) * 100))
                            : 0;
                        const shortNombre = row.nombre
                          .replace(/\s*\([^)]*\)\s*/g, ' ')
                          .replace(/\s+/g, ' ')
                          .trim();
                        const rowFotoRealUrl = getRealCropUrl(row.perfilId, row.codigo, row.nombre);
                        const cleanRowCodigo = cleanOfficialProfileClaveDisplay(row.codigo);
                        return (
                          <div
                            key={row.id}
                            data-preserve-light="true"
                            data-cut-section={sec.id}
                            onClick={() => handleStepCutCount(row.id, row.cantidad, 1)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleStepCutCount(row.id, row.cantidad, 1);
                              }
                            }}
                            title={
                              isComplete
                                ? `${row.nombre} completado (${row.medidaCm.toFixed(1)} cm)`
                                : `Toca para sumar +1 corte de ${row.nombre} (${row.medidaCm.toFixed(1)} cm · Corte ${row.angulo})`
                            }
                            aria-label={`${cleanRowCodigo} ${shortNombre}: ${cutDone} de ${row.cantidad}, ${row.medidaCm.toFixed(1)} cm`}
                            className={`relative w-full rounded-xl border overflow-hidden cursor-pointer select-none transition-all active:scale-[0.995] ${
                              isComplete
                                ? 'border-emerald-600 shadow-sm'
                                : 'border-slate-300 hover:border-emerald-500'
                            }`}
                            style={{ backgroundColor: '#FFFFFF' }}
                          >
                            <div
                              className="absolute inset-y-0 left-0 transition-all duration-300 ease-out pointer-events-none"
                              style={{
                                width: `${rowPct}%`,
                                backgroundColor: isComplete ? '#10B981' : '#34D399',
                              }}
                            />
                            <div className="relative z-10 p-2.5 sm:py-2 sm:px-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5 min-w-0">
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <button
                                  type="button"
                                  data-preserve-light="true"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openZoomPerfil({
                                      perfilId: row.perfilId,
                                      codigo: cleanRowCodigo,
                                      nombre: row.nombre,
                                      subtitulo: `${row.medidaCm.toFixed(1)} cm (${row.medidaM.toFixed(2)} m · ×${row.cantidad}) · Corte ${row.angulo}`,
                                      orientacion: row.orientacion,
                                      fotoRealUrl: rowFotoRealUrl,
                                    });
                                  }}
                                  title={`Ver plano técnico ampliado de ${row.nombre}`}
                                  aria-label={`Ampliar plano técnico de ${cleanRowCodigo} ${row.nombre}`}
                                  className="inline-flex items-center gap-1.5 px-1.5 py-1 rounded-lg border border-slate-300/90 hover:border-blue-600 hover:ring-2 hover:ring-blue-400/35 shrink-0 cursor-zoom-in transition-all active:scale-95"
                                  style={{ backgroundColor: '#FFFFFF' }}
                                >
                                  <PerfilSectionSvg
                                    perfilId={row.perfilId}
                                    fotoRealUrl={rowFotoRealUrl}
                                    orientacion={row.orientacion}
                                    size={24}
                                  />
                                  <span
                                    className="mono text-[10.5px] sm:text-[11px] font-black leading-none whitespace-nowrap"
                                    style={{ color: '#0F172A' }}
                                  >
                                    {cleanRowCodigo}
                                  </span>
                                </button>

                                <span
                                  data-cut-profile-name="true"
                                  className="min-w-0 flex-1 whitespace-normal break-words text-[13px] sm:text-[13.5px] font-extrabold leading-snug"
                                  style={{ color: isComplete ? '#FFFFFF' : '#0F172A' }}
                                >
                                  {shortNombre}
                                </span>
                              </div>

                              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-0.5 sm:pl-0">
                                <div className="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                                  <span
                                    className="mono text-[12px] sm:text-[12.5px] font-black px-2 py-0.5 rounded-md"
                                    style={{
                                      backgroundColor: isComplete
                                        ? 'rgba(255,255,255,0.22)'
                                        : 'rgba(15,23,42,0.08)',
                                      color: isComplete ? '#FFFFFF' : '#0F172A',
                                    }}
                                  >
                                    {cutDone}/{row.cantidad}
                                  </span>
                                  <span
                                    className="mono text-[13px] sm:text-[13.5px] font-black"
                                    style={{ color: isComplete ? '#FFFFFF' : '#1D4ED8' }}
                                  >
                                    {row.medidaCm.toFixed(1)} cm
                                  </span>
                                  <span
                                    className="mono text-[10.5px] font-bold px-1.5 py-0.5 rounded"
                                    style={{
                                      backgroundColor: isComplete
                                        ? 'rgba(255,255,255,0.16)'
                                        : '#F1F5F9',
                                      color: isComplete ? '#FFFFFF' : '#475569',
                                    }}
                                  >
                                    {row.angulo}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleStepCutCount(row.id, row.cantidad, -1);
                                    }}
                                    disabled={cutDone <= 0}
                                    title="Restar 1 pieza (-1)"
                                    aria-label={`Restar 1 pieza cortada de ${row.nombre}`}
                                    className={`w-7 h-7 sm:w-7 sm:h-7 rounded-lg border text-[14px] font-extrabold shrink-0 flex items-center justify-center transition-all ${
                                      cutDone > 0
                                        ? 'cursor-pointer active:scale-90'
                                        : 'opacity-35 cursor-not-allowed'
                                    }`}
                                    style={{
                                      backgroundColor: isComplete
                                        ? 'rgba(255,255,255,0.18)'
                                        : '#F1F5F9',
                                      borderColor: isComplete
                                        ? 'rgba(255,255,255,0.45)'
                                        : '#CBD5E1',
                                      color: isComplete ? '#FFFFFF' : '#334155',
                                    }}
                                  >
                                    −
                                  </button>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (isComplete) handleToggleCompleteRow(row.id, row.cantidad);
                                      else handleStepCutCount(row.id, row.cantidad, 1);
                                    }}
                                    title={
                                      isComplete
                                        ? 'Corte completado (tocar para reiniciar fila)'
                                        : 'Registrar +1 corte'
                                    }
                                    aria-label={
                                      isComplete
                                        ? `${row.nombre} completado`
                                        : `Sumar +1 corte de ${row.nombre}`
                                    }
                                    className="w-8 h-7 sm:w-8 sm:h-8 rounded-lg border shrink-0 flex items-center justify-center cursor-pointer transition-all active:scale-90 shadow-sm"
                                    style={{
                                      backgroundColor: isComplete ? '#047857' : '#2563EB',
                                      borderColor: isComplete ? '#A7F3D0' : '#1D4ED8',
                                      color: '#FFFFFF',
                                    }}
                                  >
                                    {isComplete ? (
                                      <svg
                                        width="16"
                                        height="16"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="3.2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                      >
                                        <polyline points="20 6 9 17 4 12" />
                                      </svg>
                                    ) : (
                                      <svg
                                        width="16"
                                        height="16"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2.1"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                      >
                                        <path d="M12 2.5 L13.8 5.2 L17 4.2 L16.8 7.4 L19.8 8.2 L18 11 L20.5 13.4 L17.6 14.8 L18.4 18 L15.2 17.8 L14.4 20.8 L11.8 19 L9.4 21.3 L8.2 18.4 L5 19 L5.4 15.8 L2.6 14.8 L4.4 12.2 L2.3 9.6 L5.2 8.4 L4.8 5.2 L8 5.6 L9 2.8 L11.5 4.8 Z" />
                                        <circle cx="11.5" cy="12" r="2.6" />
                                      </svg>
                                    )}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      </div>
                    )}
                  </div>
                );
              })}

              {effectiveVidrios.length > 0 && (
                <div className="p-3.5 rounded-2xl border border-sky-300 bg-sky-50/70 flex flex-wrap items-center justify-between gap-2.5">
                  <div>
                    <div className="text-[12px] font-extrabold text-sky-900 uppercase tracking-wide">
                      {multiJobResult && multiJobResult.totalTrabajos > 1
                        ? `Cristales calculados (${multiJobResult.totalTrabajos} trabajos seleccionados)`
                        : 'Cristal calculado para esta modulación'}
                    </div>
                    {effectiveVidrios.map((v, i) => (
                      <div key={i} className="text-[12.5px] font-bold text-slate-800 mt-0.5 mono">
                        • {v.nombre}: {v.pzas} pza(s) de {v.anchoCm} × {v.altoCm} cm (
                        {v.areaM2.toFixed(2)} m²)
                      </div>
                    ))}
                  </div>
                  {onSendVidriosToOptimizer && (
                    <button
                      type="button"
                      id="btn-mod-optimize-vidrio"
                      onClick={() => onSendVidriosToOptimizer(effectiveVidrios)}
                      className="min-h-[42px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[12.5px] font-extrabold cursor-pointer shrink-0 active:scale-95"
                    >
                      ✂️ Optimizar Vidrio en 2D ({effectiveVidrios.length})
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {paso5Tab === 'tramos' && (
            <div className="flex flex-col gap-4">
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <strong className="block text-[12.5px] font-extrabold text-slate-900">
                    Ajustes de corte 1D (Tramos 6.10 m)
                  </strong>
                  <span className="text-[11px] text-slate-600">
                    El grosor del disco se descuenta en cada corte; los retazos menores al umbral pasan a Merma / Chatarra
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="flex items-center gap-1.5 text-[11.5px] font-bold text-slate-700">
                    <span>Acabado:</span>
                    <select
                      id="sel-mod-color"
                      value={colorSeleccionado}
                      onChange={(e) => setColorSeleccionado(e.target.value as ColorId)}
                      className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2 text-[12px] font-extrabold text-slate-800 cursor-pointer"
                    >
                      {(Object.keys(COLORES_CONFIG) as ColorId[]).map((cid) => (
                        <option key={cid} value={cid}>
                          {COLORES_CONFIG[cid].corto}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11.5px] font-bold text-slate-700">
                    <span>Disco (mm):</span>
                    <input
                      id="inp-mod-kerf-mm"
                      type="number"
                      min={0}
                      max={10}
                      step={0.5}
                      value={discoKerfMm}
                      onChange={(e) =>
                        setDiscoKerfMm(Math.max(0, Math.min(10, Number(e.target.value) || 0)))
                      }
                      className="w-[70px] min-h-[34px] rounded-lg border border-slate-300 bg-white px-2 mono text-[12.5px] font-extrabold text-center"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-[11.5px] font-bold text-slate-700">
                    <span>Umbral útil (cm):</span>
                    <input
                      id="inp-mod-umbral-cm"
                      type="number"
                      min={10}
                      max={200}
                      step={5}
                      value={umbralSobranteCm}
                      onChange={(e) =>
                        setUmbralSobranteCm(
                          Math.max(10, Math.min(200, Math.round(Number(e.target.value) || 45)))
                        )
                      }
                      className="w-[74px] min-h-[34px] rounded-lg border border-slate-300 bg-white px-2 mono text-[12.5px] font-extrabold text-center"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 w-full min-w-0">
                <div className="p-3 rounded-xl border border-blue-200 bg-blue-50 min-w-0">
                  <span className="block text-[10.5px] sm:text-[11px] font-bold text-blue-700 uppercase leading-tight tracking-tight">
                    Tramos <span className="whitespace-nowrap">6.10 m</span> nuevos
                  </span>
                  <strong className="mono text-[20px] font-extrabold text-blue-950 whitespace-nowrap block mt-0.5">
                    {optimizacion1D.tramos610Totales}
                  </strong>
                </div>
                <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 min-w-0">
                  <span className="block text-[10.5px] sm:text-[11px] font-bold text-amber-800 uppercase leading-tight tracking-tight">
                    Sobrantes taller usados
                  </span>
                  <strong className="mono text-[20px] font-extrabold text-amber-950 whitespace-nowrap block mt-0.5">
                    {optimizacion1D.sobrantesInventarioUsados}
                  </strong>
                </div>
                <div className="p-3 rounded-xl border border-emerald-300 bg-emerald-50 min-w-0">
                  <span className="block text-[10.5px] sm:text-[11px] font-bold text-emerald-800 uppercase leading-tight tracking-tight whitespace-nowrap">
                    Aprovechamiento
                  </span>
                  <strong className="mono text-[20px] font-extrabold text-emerald-950 whitespace-nowrap block mt-0.5">
                    {optimizacion1D.aprovechamientoGlobalPct}%
                  </strong>
                </div>
                <div className="p-3 rounded-xl border border-rose-300 bg-rose-50 min-w-0">
                  <span className="block text-[10.5px] sm:text-[11px] font-bold text-rose-800 uppercase leading-tight tracking-tight">
                    Merma real{' '}
                    <span className="whitespace-nowrap">(&lt; {umbralSobranteCm} cm)</span>
                  </span>
                  <strong className="mono text-[20px] font-extrabold text-rose-950 whitespace-nowrap block mt-0.5">
                    {optimizacion1D.mermaRealPct}%
                  </strong>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-slate-600 mono">
                    <span className="whitespace-nowrap">
                      Merma: {(optimizacion1D.mermaTotalCm / 100).toFixed(2)} m
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">
                      Usable:{' '}
                      {(
                        Math.max(0, optimizacion1D.sobranteTotalCm - optimizacion1D.mermaTotalCm) /
                        100
                      ).toFixed(2)}{' '}
                      m
                    </span>
                  </div>
                </div>
              </div>

              <Tramos610AcomodadosSection
                id="mod-tramos-610-acomodados"
                optimizacion={optimizacion1D}
                defaultAcabado={COLORES_CONFIG[colorSeleccionado]?.nombre ?? 'Natural'}
                getPerfilFotoUrl={(card) =>
                  getRealCropUrl(card.perfilId, card.codigo, card.perfilNombre)
                }
                cleanCodigo={cleanOfficialProfileClaveDisplay}
                onSelectPerfil={(card, fotoRealUrl) =>
                  openZoomPerfil({
                    perfilId: card.perfilId,
                    codigo: cleanOfficialProfileClaveDisplay(card.codigo),
                    nombre: card.perfilNombre,
                    subtitulo: `${card.headerRight} · ${card.subtitulo}`,
                    fotoRealUrl,
                  })
                }
              />
            </div>
          )}

          <div
            id="mod-resumen-aluminio-card"
            className="p-4 rounded-2xl border-[1.5px] border-emerald-300 bg-emerald-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div>
              <div className="text-[12px] font-extrabold uppercase tracking-wide text-emerald-800">
                Resumen de aluminio calculado
                {multiJobResult && multiJobResult.totalTrabajos > 1
                  ? ` (${multiJobResult.totalTrabajos} partidas seleccionadas)`
                  : ''}
              </div>
              <div className="text-[15px] font-extrabold text-emerald-950 mt-0.5">
                Total lineal:{' '}
                <span id="mod-resumen-total-lineal" className="mono">
                  {effectiveTotalAluminioM.toFixed(2)} m
                </span>{' '}
                · Tramos optimizados:{' '}
                <span id="mod-resumen-tramos-opt" className="mono">
                  {optimizacion1D.tramos610Totales} de 6.10 m
                </span>
                {optimizacion1D.sobrantesInventarioUsados > 0
                  ? ` + ${optimizacion1D.sobrantesInventarioUsados} sobrante(s)`
                  : ''}
              </div>
            </div>
            <button
              type="button"
              id="btn-mod-send-hoja"
              onClick={handleSendToHoja}
              className="min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[13.5px] cursor-pointer shadow-md shrink-0 transition-transform active:scale-95"
            >
              📋 Mandar tramos a Hoja de Cotización
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => (onRequestBack ? onRequestBack() : setStep(4))}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[13px] cursor-pointer"
            >
              ← Ver perfiles
            </button>
            <button
              type="button"
              onClick={() => {
                setCortadosMap({});
                if (onNavigateModState) {
                  onNavigateModState({ step: 1, paso5Tab: 'cortes', mosquiteroModalOpen: false });
                } else {
                  setLocalPaso5Tab('cortes');
                  setLocalMosqOpen(false);
                  setLocalStep(1);
                }
              }}
              className="min-h-[44px] px-4 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 font-extrabold text-[13px] cursor-pointer"
            >
              Nueva modulación
            </button>
          </div>
        </div>
      )}

      {/* ==================== MODAL PASO 2: MOSQUITERO ==================== */}
      {mosquiteroModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="modal-mosquitero-paso2"
            className="fixed inset-0 z-[9990] bg-slate-950/75 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="¿Tu modulación tendrá mosquitero?"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                if (onRequestBack) onRequestBack();
                else setLocalMosqOpen(false);
              }
            }}
          >
            <div className="w-full max-w-[440px] max-h-[88vh] overflow-y-auto bg-white text-slate-900 border-[1.5px] border-slate-300 rounded-[24px] p-5 sm:p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-2 mb-3">
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-extrabold mb-1.5">
                    Paso 2 de 5 · {selectedModelo.categoria === 'puertas' ? 'Puerta' : 'Ventana'}{' '}
                    {selectedModelo.nombre}
                    {modeloId === 'win-corrediza' && effectiveConfigHojas === 'dos-corredizas'
                      ? ' (X-X)'
                      : ''}
                  </span>
                  <h2 className="m-0 text-[19px] font-extrabold text-slate-900">
                    ¿Tu modulación tendrá mosquitero?
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (onRequestBack) onRequestBack();
                    else setLocalMosqOpen(false);
                  }}
                  aria-label="Cerrar pregunta de mosquitero"
                  className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer shrink-0"
                >
                  ✕
                </button>
              </div>

              <p className="m-0 text-[12.5px] text-slate-600 mb-4">
                Si eliges <strong>Con mosquitero</strong>, agregaremos automáticamente el Marco y Riel de mosquitero a tu despiece y cortes.
              </p>

              <div className="grid grid-cols-1 gap-3">
                <button
                  type="button"
                  id="btn-mod-con-mosquitero"
                  onClick={() => handleChooseMosquitero(true)}
                  className="min-h-[76px] p-4 rounded-2xl border-2 border-emerald-500 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/60 dark:hover:bg-emerald-800/70 dark:border-emerald-400 text-emerald-950 dark:text-white text-left cursor-pointer flex items-center gap-3.5 transition-transform active:scale-95 shadow-sm"
                >
                  <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <svg
                      width="26"
                      height="26"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      aria-hidden="true"
                    >
                      <rect x="3" y="3" width="18" height="18" rx="2" />
                      <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
                    </svg>
                  </div>
                  <div>
                    <strong className="block text-[16px] font-extrabold text-emerald-950 dark:text-white">
                      Con mosquitero
                    </strong>
                    <span className="block text-[12px] text-emerald-800 dark:text-emerald-50">
                      Incluye marco, riel y medidas de corte para malla
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  id="btn-mod-sin-mosquitero"
                  onClick={() => handleChooseMosquitero(false)}
                  className="min-h-[76px] p-4 rounded-2xl border-2 border-slate-300 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:border-slate-500 text-slate-900 dark:text-white text-left cursor-pointer flex items-center gap-3.5 transition-transform active:scale-95 shadow-sm"
                >
                  <div className="w-12 h-12 rounded-2xl bg-slate-700 text-white flex items-center justify-center shrink-0">
                    <svg
                      width="26"
                      height="26"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      aria-hidden="true"
                    >
                      <rect x="4" y="4" width="16" height="16" rx="2" />
                      <line x1="12" y1="4" x2="12" y2="20" />
                    </svg>
                  </div>
                  <div>
                    <strong className="block text-[16px] font-extrabold text-slate-900 dark:text-white">
                      Sin mosquitero
                    </strong>
                    <span className="block text-[12px] text-slate-600 dark:text-slate-200">
                      Solo perfiles de marco y hojas principales
                    </span>
                  </div>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      <PerfilZoomModal
        data={zoomPerfil}
        onClose={() => (onRequestBack ? onRequestBack() : setZoomPerfil(null))}
      />

      {hojaShoppingModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="modal-mod-lista-compras"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-mod-lista-compras-title"
            className="fixed inset-0 z-[9995] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setHojaShoppingModalOpen(false);
            }}
          >
            <div className="w-full max-w-[560px] max-h-[88vh] rounded-2xl border border-slate-700 bg-[#121722] text-slate-100 shadow-2xl flex flex-col overflow-hidden">
              <div className="px-4 py-3.5 bg-[#181f2e] border-b border-slate-700 flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h2
                    id="modal-mod-lista-compras-title"
                    className="m-0 text-[16px] font-black text-white leading-tight"
                  >
                    🛒 Lista de Compras WhatsApp
                  </h2>
                  <p className="m-0 text-[11.5px] text-slate-300 mt-0.5 truncate">
                    {hojaShoppingList.proyecto} · {hojaShoppingList.partidasCount} partida(s)
                  </p>
                </div>
                <button
                  type="button"
                  id="btn-close-mod-lista-compras"
                  onClick={() => setHojaShoppingModalOpen(false)}
                  aria-label="Cerrar lista de compras"
                  className="min-w-[34px] min-h-[34px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-extrabold cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setHojaShoppingOnlyMissing(true)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-[12px] font-extrabold cursor-pointer transition-colors ${
                      hojaShoppingOnlyMissing
                        ? 'bg-emerald-600/25 border-emerald-400 text-emerald-200'
                        : 'bg-[#1a2233] border-slate-700 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    Solo faltantes vs bodega ({hojaShoppingList.totalTramosAComprar} tr.)
                  </button>
                  <button
                    type="button"
                    onClick={() => setHojaShoppingOnlyMissing(false)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-[12px] font-extrabold cursor-pointer transition-colors ${
                      !hojaShoppingOnlyMissing
                        ? 'bg-sky-600/25 border-sky-400 text-sky-200'
                        : 'bg-[#1a2233] border-slate-700 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    Todo el material ({hojaShoppingList.totalTramosRequeridos} tr.)
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-[#182030] text-[11.5px] font-bold text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hojaShoppingIncludeVidrios}
                      onChange={(e) => setHojaShoppingIncludeVidrios(e.target.checked)}
                      className="w-4 h-4 accent-emerald-500"
                    />
                    <span>Incluir Vidrios ({hojaShoppingList.vidrios.length})</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-[#182030] text-[11.5px] font-bold text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hojaShoppingIncludeHerrajes}
                      onChange={(e) => setHojaShoppingIncludeHerrajes(e.target.checked)}
                      className="w-4 h-4 accent-emerald-500"
                    />
                    <span>Incluir Herrajes ({hojaShoppingList.herrajes.length})</span>
                  </label>
                </div>

                <div className="rounded-xl border border-slate-700 bg-[#0d111a] p-3">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300 mb-1.5">
                    Vista previa lista para WhatsApp
                  </div>
                  <pre className="m-0 whitespace-pre-wrap break-words font-sans text-[12px] leading-relaxed text-slate-200 max-h-[260px] overflow-y-auto">
                    {hojaShoppingWaText}
                  </pre>
                </div>
              </div>

              <div className="px-4 py-3 bg-[#181f2e] border-t border-slate-700 flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyHojaShoppingList()}
                  className="flex-1 min-w-[130px] min-h-[44px] px-3 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-100 font-extrabold text-[13px] cursor-pointer"
                >
                  📋 Copiar lista
                </button>
                <a
                  href={hojaShoppingWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onShowToast('Abriendo WhatsApp con tu lista de compras', true)}
                  className="flex-[1.5] min-w-[180px] min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[13.5px] inline-flex items-center justify-center gap-2 no-underline shadow-md"
                >
                  💬 Enviar por WhatsApp
                </a>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
};
