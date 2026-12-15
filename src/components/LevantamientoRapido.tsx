import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlumBridgePayload,
  applyQuickDispositionToSketchItem,
  buildBridgePayloadFromPieza,
  buildLevantamientoPiezasFromMultiSketch,
  buildLevantamientoWhatsappText,
  cmFromUnit,
  createEmptyLevantamiento,
  DEFAULT_LEV_COLOR_ALUMINIO,
  DEFAULT_LEV_COLOR_VIDRIO,
  EditableMultiSketchItem,
  evaluateLevantamientoLineLimits,
  formatMedida,
  formatMedidaText,
  getDefaultLineaPerfilForTipo,
  getLeafTokenLabel,
  LeafDispositionToken,
  LEV_COLOR_ALUMINIO_OPTS,
  LEV_COLOR_VIDRIO_OPTS,
  LEV_KEYS,
  LEV_LINEA_PERFIL_OPTS,
  LEV_MOSQUITERO_OPTS,
  LEV_TIPOS,
  LEVANTAMIENTO_OUTPUT_REGISTER_SUBTITLE,
  LevantamientoCatalogoSeleccion,
  LevantamientoDestino,
  LevantamientoDraft,
  LevantamientoPieza,
  LevantamientoUnidad,
  mergeLevantamientosBackup,
  normalizeLevColorAluminioLabel,
  normalizeLevColorVidrioLabel,
  normalizeLevantamientoDraft,
  normalizeLevantamientoList,
  NormalizedSketchScanResult,
  normalizeScannedSketchPieces,
  overwriteHojaProyectoInStorage,
  parseLeafTokens,
  resolveColorAluminioFromLevantamiento,
  resolveHojasFromLevantamiento,
  resolveLineaFromLevantamiento,
  resolveMosquiteroFromLevantamiento,
  resolveVidrioFromLevantamiento,
  resumenLevantamiento,
  SIN_VIDRIO_LEV_LABEL,
  SKETCH_SCANNER_OFFLINE_MESSAGE,
  SketchFijoSuperior,
  SketchHojaDetalle,
  stripBase64DataUrlPrefix,
} from '../utils/levantamientoLogic';
import {
  computeResizedDimensions,
  formatSketchScanErrorMessage,
  isSketchCancelledError,
  SKETCH_COMPRESSION_TIMEOUT_MS,
  SKETCH_COMPRESSION_USER_MESSAGE,
  SKETCH_JPEG_QUALITY,
  SKETCH_MAX_DIMENSION_PX,
  SKETCH_SCAN_TIMEOUT_MS,
  SketchCompressionError,
  SketchScanCancelledError,
  withAbortableTimeout,
} from '../utils/sketchScannerUtils';
import {
  calcularDespiece,
  COLORES_CONFIG,
  CortePerfil,
  formatClientPhoneInput,
  LEV_MAX_CM,
  LEV_MIN_CM,
  LINEAS_CONFIG,
  MEXICO_ALUMINUM_CATEGORIES,
  MEXICO_ALUMINUM_SYSTEMS,
  MexicoAluminumCategoryId,
  PerfilCatalogoId,
  round2,
  validateLevantamientoRequiredFields,
  validateLevantamientoStrictRange,
  validateRealisticOpeningDimensions,
} from '../utils/alumineroLogic';
import {
  calcularModulacionCortes,
  ModulacionPerfilCorteRow,
  optimizarTramos1D,
} from '../utils/modulacionLogic';
import { Tramos610AcomodadosSection } from './Tramos610AcomodadosSection';
import { MarginTrafficLightCard } from './MarginTrafficLightCard';
import { CollapsibleAccordion } from './CollapsibleAccordion';
import { DigitalWindowDrawingSvg } from './DigitalWindowDrawingSvg';
import { MultiSketchReviewCard } from './MultiSketchReviewCard';
import {
  BrandCatalogPreviewStrip,
  type BrandCatalogPreviewSelectionItem,
  useDynamicCatalogBrands,
} from './BrandCatalogPreviewStrip';
import {
  getBrandDisplayLabel,
  getLevLineaOptionsForBrand,
  loadPreferredBrand,
  MIS_MARCA_UPDATED_EVENT,
  resolveCanonicalBrandId,
  savePreferredBrand,
  UNIVERSAL_BRAND_ID,
} from '../utils/brandLineCatalogLogic';
import {
  buildCleanTechnicalSketchSvgDataUrl,
  filterSelectedPiezasForCut,
  isCleanTechnicalSketchDataUrl,
  syncSelectedPiezaIds,
  togglePiezaSelection,
  toggleSelectAllPiezas,
} from '../utils/levantamientoSelection';
import { dispatchAssistantCelebrate } from '../utils/assistantEffects';
import {
  ClienteGuardado,
  loadClientes,
  openExternalLinkSafe,
  upsertCliente,
} from '../utils/storageHelpers';
import { isRunningInIframe } from '../utils/iframeEnv';
import {
  applySketchDimensionEdit,
  convertCmToSketchUnit,
  convertSketchUnitToCm,
  convertUnitDisplayValue,
  SKETCH_EDIT_UNITS,
  SketchEditUnit,
  validateSketchCardDimensions,
} from '../utils/sketchDimensionEditorLogic';

declare global {
  interface Window {
    __alumBridge?: {
      apply: (payload: AlumBridgePayload) => void;
      setProyecto?: (cliente: string) => void;
    };
    __alumLev?: {
      open: () => void;
    };
    __alumModPending?: AlumBridgePayload | null;
  }
}

interface LevantamientoFormState {
  tipo: string;
  area: string;
  ancho: string;
  alto: string;
  fijoSupInput: string;
  fijoInfInput: string;
  u: LevantamientoUnidad;
  cant: number;
  hojas: string;
  fijoSuperior?: SketchFijoSuperior;
  fijoInferior?: SketchFijoSuperior;
  hojasDetalle?: SketchHojaDetalle[];
  marcaPerfil: string;
  lineaPerfil: string;
  colorAluminio: string;
  colorVidrio: string;
  mosquitero: string;
  piezasCatalogoSeleccionadas: LevantamientoCatalogoSeleccion[];
  notas: string;
  foto: string;
  origenEscanerIa?: boolean;
  editId: string | null;
}

function createEmptyForm(
  u: LevantamientoUnidad = 'cm',
  tipo: string = LEV_TIPOS[0],
  specs?: Partial<
    Pick<
      LevantamientoFormState,
      'marcaPerfil' | 'lineaPerfil' | 'colorAluminio' | 'colorVidrio' | 'mosquitero'
    >
  >
): LevantamientoFormState {
  return {
    tipo,
    area: '',
    ancho: '',
    alto: '',
    fijoSupInput: '',
    fijoInfInput: '',
    u,
    cant: 1,
    hojas: '',
    marcaPerfil: specs?.marcaPerfil || loadPreferredBrand(),
    lineaPerfil: specs?.lineaPerfil || getDefaultLineaPerfilForTipo(tipo),
    colorAluminio: normalizeLevColorAluminioLabel(specs?.colorAluminio || DEFAULT_LEV_COLOR_ALUMINIO),
    colorVidrio: normalizeLevColorVidrioLabel(specs?.colorVidrio || DEFAULT_LEV_COLOR_VIDRIO),
    mosquitero: specs?.mosquitero || 'Sin mosquitero',
    piezasCatalogoSeleccionadas: [],
    notas: '',
    foto: '',
    origenEscanerIa: false,
    editId: null,
  };
}

function safeLoad<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed == null ? fallback : (parsed as T);
  } catch {
    return fallback;
  }
}

function safeSave(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

type LevScreen = 'main' | 'dest' | 'hist' | 'foto';

interface Props {
  autoOpen?: boolean;
  proActive?: boolean;
  isAdmin?: boolean;
  onSetHojaProyecto: (cliente: string, telefono?: string, direccion?: string) => void;
  onBatchSendToHoja?: (draft: LevantamientoDraft) => void;
  onOpenModulacion?: () => void;
  onRequireRegistration?: (
    label: string,
    onAllowed: () => void,
    customSubtitle?: string
  ) => void;
  onShowToast?: (msg: string, topSuccess?: boolean) => void;
}

export const LevantamientoRapido: React.FC<Props> = ({
  autoOpen = false,
  proActive = false,
  isAdmin = false,
  onSetHojaProyecto,
  onBatchSendToHoja,
  onOpenModulacion,
  onRequireRegistration,
  onShowToast,
}) => {
  const [draft, setDraft] = useState<LevantamientoDraft>(() => {
    const loaded = typeof window !== 'undefined' ? safeLoad<LevantamientoDraft | null>(LEV_KEYS.draft, null) : null;
    if (loaded && Array.isArray(loaded.piezas)) return normalizeLevantamientoDraft(loaded);
    return createEmptyLevantamiento();
  });
  const [form, setForm] = useState<LevantamientoFormState>(() => createEmptyForm());
  const [views, setViews] = useState<LevScreen[]>([]);
  const [viewerFoto, setViewerFoto] = useState<string>('');
  const [queue, setQueue] = useState<LevantamientoPieza[] | null>(null);
  const [queueIdx, setQueueIdx] = useState<number>(0);
  const [queueCli, setQueueCli] = useState<string>('');
  const [queueDest, setQueueDest] = useState<LevantamientoDestino>('cotizacion');
  const [savedList, setSavedList] = useState<LevantamientoDraft[]>(() =>
    typeof window !== 'undefined' ? normalizeLevantamientoList(safeLoad<unknown[]>(LEV_KEYS.saved, [])) : []
  );
  const [clientesGuardados, setClientesGuardados] = useState<ClienteGuardado[]>(() =>
    typeof window !== 'undefined' ? loadClientes() : []
  );
  const [showCliSuggestions, setShowCliSuggestions] = useState(false);
  const [accClienteOpen, setAccClienteOpen] = useState(true);
  const [showMexicoLines, setShowMexicoLines] = useState(false);
  const [mexicoLineCat, setMexicoLineCat] = useState<MexicoAluminumCategoryId>('nacional');
  const [customLineaText, setCustomLineaText] = useState('');
  const [confirmNewOpen, setConfirmNewOpen] = useState(false);
  const [confirmDeletePieceId, setConfirmDeletePieceId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [editModalPiece, setEditModalPiece] = useState<{
    id: string;
    tipo: string;
    area: string;
    u: LevantamientoUnidad;
    ancho: string;
    alto: string;
    fijoSup: string;
    fijoInf: string;
    cant: number;
    marcaPerfil: string;
    lineaPerfil: string;
    colorAluminio: string;
    colorVidrio: string;
    mosquitero: string;
    hojas: string;
    notas: string;
  } | null>(null);
  const [editModalError, setEditModalError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [sketchPanelOpen, setSketchPanelOpen] = useState<boolean>(false);
  const [sketchScanning, setSketchScanning] = useState<boolean>(false);
  const [sketchPreviewUrl, setSketchPreviewUrl] = useState<string>('');
  const [sketchError, setSketchError] = useState<string | null>(null);
  const [sketchErrorDetail, setSketchErrorDetail] = useState<string | null>(null);
  const [sketchOfflineAlert, setSketchOfflineAlert] = useState<boolean>(false);
  const [sketchResult, setSketchResult] = useState<NormalizedSketchScanResult | null>(null);
  const [multiSketchItems, setMultiSketchItems] = useState<EditableMultiSketchItem[]>([]);
  const [accScannerOpen, setAccScannerOpen] = useState<boolean>(false);
  const [accManualOpen, setAccManualOpen] = useState<boolean>(true);
  const [accEspecificacionesOpen, setAccEspecificacionesOpen] = useState<boolean>(false);
  const [subAccColorPerfilOpen, setSubAccColorPerfilOpen] = useState<boolean>(false);
  const [subAccColorVidrioOpen, setSubAccColorVidrioOpen] = useState<boolean>(false);
  const [singleSketchUnit, setSingleSketchUnit] = useState<SketchEditUnit>('cm');
  const [singleSketchDraft, setSingleSketchDraft] = useState<{
    ancho: string;
    alto: string;
    fijoSup: string;
    fijoInf: string;
  }>({ ancho: '', alto: '', fijoSup: '', fijoInf: '' });
  const [accPiezasOpen, setAccPiezasOpen] = useState<boolean>(() => draft.piezas.length > 0);
  const [accTramosOpen, setAccTramosOpen] = useState<boolean>(false);
  const [isLightMode, setIsLightMode] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.getAttribute('data-theme') === 'light';
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncTheme = () => {
      setIsLightMode(document.documentElement.getAttribute('data-theme') === 'light');
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-color-mode'],
    });
    return () => observer.disconnect();
  }, []);
  const [selectedCutIds, setSelectedCutIds] = useState<string[]>(() =>
    draft.piezas.map((p) => p.id)
  );
  const knownPiezaIdsRef = useRef<Set<string>>(new Set(draft.piezas.map((p) => p.id)));
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const sketchCameraInputRef = useRef<HTMLInputElement | null>(null);
  const sketchGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const lastSketchFileRef = useRef<File | null>(null);
  const sketchScanAbortRef = useRef<AbortController | null>(null);
  const lastTapRef = useRef<{ id: string; ts: number }>({ id: '', ts: 0 });

  useEffect(() => {
    return () => {
      if (sketchScanAbortRef.current) {
        sketchScanAbortRef.current.abort(new SketchScanCancelledError());
        sketchScanAbortRef.current = null;
      }
    };
  }, []);

  const brandOptions = useDynamicCatalogBrands();
  const brandLineaOpts = useMemo(
    () => getLevLineaOptionsForBrand(form.marcaPerfil, LEV_LINEA_PERFIL_OPTS),
    [form.marcaPerfil]
  );

  useEffect(() => {
    const onBrandUpdated = () => {
      const nextBrand = loadPreferredBrand();
      setForm((prev) => (prev.editId ? prev : { ...prev, marcaPerfil: nextBrand }));
    };
    window.addEventListener(MIS_MARCA_UPDATED_EVENT, onBrandUpdated);
    return () => window.removeEventListener(MIS_MARCA_UPDATED_EVENT, onBrandUpdated);
  }, []);

  const handleSelectMarcaLevantamiento = (brandId: string) => {
    const canonical = savePreferredBrand(brandId);
    const compatibleOpts = getLevLineaOptionsForBrand(canonical, LEV_LINEA_PERFIL_OPTS);
    setForm((prev) => {
      const currentStillValid = compatibleOpts.some(
        (o) => o.id !== 'otra' && o.label === prev.lineaPerfil
      );
      const fallbackOpt = compatibleOpts.find((o) => o.id !== 'otra');
      return {
        ...prev,
        marcaPerfil: canonical,
        lineaPerfil: currentStillValid || !fallbackOpt ? prev.lineaPerfil : fallbackOpt.label,
      };
    });
  };

  const handleTogglePreviewCatalogItem = (item: BrandCatalogPreviewSelectionItem) => {
    setForm((prev) => {
      const current = prev.piezasCatalogoSeleccionadas || [];
      const exists = current.some((c) => c.clave === item.clave && c.kind === item.kind);
      const next = exists
        ? current.filter((c) => !(c.clave === item.clave && c.kind === item.kind))
        : [
            ...current,
            {
              clave: item.clave,
              nombre: item.nombre,
              marca: item.marca,
              kind: item.kind,
              roleLabel: item.roleLabel,
            },
          ];
      return { ...prev, piezasCatalogoSeleccionadas: next };
    });
  };

  useEffect(() => {
    const prevKnown = knownPiezaIdsRef.current;
    const newlyAddedIds = draft.piezas.filter((p) => !prevKnown.has(p.id)).map((p) => p.id);
    knownPiezaIdsRef.current = new Set(draft.piezas.map((p) => p.id));
    setSelectedCutIds((prev) => syncSelectedPiezaIds(prev, draft.piezas, newlyAddedIds));
    if (newlyAddedIds.length > 0) {
      setAccPiezasOpen(true);
    }
  }, [draft.piezas]);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const cliInputRef = useRef<HTMLInputElement | null>(null);
  const anchoInputRef = useRef<HTMLInputElement | null>(null);
  const altoInputRef = useRef<HTMLInputElement | null>(null);
  const viewsRef = useRef<LevScreen[]>(views);
  viewsRef.current = views;
  const closingCbRef = useRef<(() => void) | null>(null);
  const draftRef = useRef<LevantamientoDraft>(draft);
  draftRef.current = draft;

  const isOpen = views.length > 0;
  const currentScreen: LevScreen | undefined = views[views.length - 1];

  const notify = useCallback(
    (msg: string, topSuccess = false) => {
      if (onShowToast) {
        onShowToast(msg, topSuccess);
      } else {
        setLocalError(msg);
      }
    },
    [onShowToast]
  );

  const persistDraft = useCallback((next: LevantamientoDraft) => {
    const updated: LevantamientoDraft = { ...next, guardado: false };
    setDraft(updated);
    if (!safeSave(LEV_KEYS.draft, updated)) {
      notify('No hay espacio suficiente para guardar. Elimina fotos o levantamientos antiguos.');
    }
    try {
      window.dispatchEvent(new CustomEvent('aluminero:lev-draft-updated'));
    } catch {
      // ignorar
    }
    return updated;
  }, [notify]);

  const pushView = useCallback((v: LevScreen) => {
    setLocalError(null);
    setConfirmNewOpen(false);
    setConfirmDeletePieceId(null);
    setViews((prev) => {
      const next = [...prev, v];
      viewsRef.current = next;
      return next;
    });
    if (!isRunningInIframe()) {
      try {
        window.history.pushState({ alumLev: 1, v }, '');
      } catch {
        // ignore if restricted
      }
    }
  }, []);

  const openModal = useCallback(() => {
    if (viewsRef.current.length > 0) return;
    setSavedList(normalizeLevantamientoList(safeLoad<unknown[]>(LEV_KEYS.saved, [])));
    setClientesGuardados(loadClientes());
    document.body.style.overflow = 'hidden';
    pushView('main');
  }, [pushView]);

  const goBackView = useCallback(() => {
    if (viewsRef.current.length > 0) {
      if (isRunningInIframe()) {
        const next = viewsRef.current.slice(0, -1);
        viewsRef.current = next;
        setViews(next);
        if (next.length === 0) {
          document.body.style.overflow = '';
          setViewerFoto('');
        }
        return;
      }
      try {
        window.history.go(-1);
      } catch {
        const next = viewsRef.current.slice(0, -1);
        viewsRef.current = next;
        setViews(next);
        if (next.length === 0) {
          document.body.style.overflow = '';
          setViewerFoto('');
        }
      }
    }
  }, []);

  const closeAllViews = useCallback((cb?: () => void) => {
    if (viewsRef.current.length === 0) {
      cb?.();
      return;
    }
    if (isRunningInIframe()) {
      viewsRef.current = [];
      setViews([]);
      document.body.style.overflow = '';
      setViewerFoto('');
      cb?.();
      return;
    }
    closingCbRef.current = cb || (() => {});
    try {
      window.history.go(-viewsRef.current.length);
    } catch {
      const fn = closingCbRef.current;
      closingCbRef.current = null;
      viewsRef.current = [];
      setViews([]);
      document.body.style.overflow = '';
      setViewerFoto('');
      fn?.();
    }
  }, []);

  useEffect(() => {
    if (isRunningInIframe()) {
      return () => {
        document.body.style.overflow = '';
      };
    }
    const onPopState = (e: PopStateEvent) => {
      if (viewsRef.current.length === 0 && !closingCbRef.current) return;
      e.stopImmediatePropagation();
      if (closingCbRef.current) {
        const cb = closingCbRef.current;
        closingCbRef.current = null;
        viewsRef.current = [];
        setViews([]);
        document.body.style.overflow = '';
        setViewerFoto('');
        cb();
        return;
      }
      const next = viewsRef.current.slice(0, -1);
      viewsRef.current = next;
      setViews(next);
      if (next.length === 0) {
        document.body.style.overflow = '';
        setViewerFoto('');
      }
    };
    window.addEventListener('popstate', onPopState, true);
    return () => {
      window.removeEventListener('popstate', onPopState, true);
      document.body.style.overflow = '';
    };
  }, []);

  const autoOpenedRef = useRef(false);
  useEffect(() => {
    window.__alumLev = { open: openModal };
    if (autoOpen && !autoOpenedRef.current) {
      autoOpenedRef.current = true;
      openModal();
    }
    return () => {
      if (window.__alumLev?.open === openModal) {
        delete window.__alumLev;
      }
    };
  }, [openModal, autoOpen]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setSketchOfflineAlert(false);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const applyClienteToHoja = useCallback(
    (clienteName: string, telefono?: string, direccion?: string) => {
      const clean = String(clienteName || '').trim();
      if (!clean) return;
      overwriteHojaProyectoInStorage(clean);
      onSetHojaProyecto(clean, telefono, direccion);
      window.__alumBridge?.setProyecto?.(clean);
    },
    [onSetHojaProyecto]
  );

  const enviarPieza = useCallback(
    (
      index: number,
      targetQueue: LevantamientoPieza[],
      clienteName: string,
      dest: LevantamientoDestino
    ) => {
      const pieza = targetQueue[index];
      if (!pieza) return;
      const bridge = window.__alumBridge;
      if (!bridge) {
        notify('El cotizador aún no está listo. Intenta de nuevo.');
        return;
      }
      const { payload, unsupportedInModulacion } = buildBridgePayloadFromPieza(
        pieza,
        clienteName,
        dest
      );
      if (unsupportedInModulacion || !payload) {
        notify('Esta pieza (Cancel / Otro) no existe en Modulación; envíala a Cortes o Cotización.');
        setQueueIdx(index);
        return;
      }
      setQueueIdx(index);
      bridge.apply(payload);
    },
    [notify]
  );

  const ensureCliente = (): string | null => {
    const clean = draft.cliente.trim();
    if (!clean) {
      setLocalError('Escribe el nombre del cliente.');
      cliInputRef.current?.focus();
      return null;
    }
    setLocalError(null);
    return clean;
  };

  const openPieceEditModal = (p: LevantamientoPieza) => {
    setSelectedPieceId(p.id);
    setEditModalError(null);
    setEditModalPiece({
      id: p.id,
      tipo: p.tipo,
      area: p.area || '',
      u: 'cm',
      ancho: formatMedida(p.anchoCm),
      alto: formatMedida(p.altoCm),
      fijoSup: p.fijoSuperior?.activo ? formatMedida(p.fijoSuperior.alto) : '',
      fijoInf: p.fijoInferior?.activo ? formatMedida(p.fijoInferior.alto) : '',
      cant: Math.max(1, Number(p.cant) || 1),
      marcaPerfil: resolveCanonicalBrandId(p.marcaPerfil),
      lineaPerfil: p.lineaPerfil || getDefaultLineaPerfilForTipo(p.tipo),
      colorAluminio: normalizeLevColorAluminioLabel(p.colorAluminio || DEFAULT_LEV_COLOR_ALUMINIO),
      colorVidrio: normalizeLevColorVidrioLabel(
        p.colorVidrio || (p.tipo === 'Mosquitero abatible' ? SIN_VIDRIO_LEV_LABEL : DEFAULT_LEV_COLOR_VIDRIO)
      ),
      mosquitero: p.mosquitero || (p.tipo === 'Mosquitero abatible' ? 'Mosquitero abatible' : 'Sin mosquitero'),
      hojas: p.hojas || '',
      notas: p.notas || '',
    });
  };

  const handleEditModalUnitChange = (nextUnit: LevantamientoUnidad) => {
    setEditModalError(null);
    setEditModalPiece((prev) => {
      if (!prev || prev.u === nextUnit) return prev;
      return {
        ...prev,
        u: nextUnit,
        ancho: convertUnitDisplayValue(prev.ancho, prev.u, nextUnit, { allowMeterAutokeep: true }),
        alto: convertUnitDisplayValue(prev.alto, prev.u, nextUnit, { allowMeterAutokeep: true }),
        fijoSup: convertUnitDisplayValue(prev.fijoSup, prev.u, nextUnit),
        fijoInf: convertUnitDisplayValue(prev.fijoInf, prev.u, nextUnit),
      };
    });
  };

  const handleFormUnitChange = (nextUnit: LevantamientoUnidad) => {
    setLocalError(null);
    setForm((prev) => {
      if (prev.u === nextUnit) return prev;
      const nextAncho = convertUnitDisplayValue(prev.ancho, prev.u, nextUnit, {
        allowMeterAutokeep: true,
      });
      const nextAlto = convertUnitDisplayValue(prev.alto, prev.u, nextUnit, {
        allowMeterAutokeep: true,
      });
      const nextFijoSupInput = convertUnitDisplayValue(prev.fijoSupInput, prev.u, nextUnit);
      const nextFijoInfInput = convertUnitDisplayValue(prev.fijoInfInput, prev.u, nextUnit);
      const nextFijoSupCm = cmFromUnit(nextFijoSupInput, nextUnit);
      const nextFijoInfCm = cmFromUnit(nextFijoInfInput, nextUnit);
      return {
        ...prev,
        u: nextUnit,
        ancho: nextAncho,
        alto: nextAlto,
        fijoSupInput: nextFijoSupInput,
        fijoInfInput: nextFijoInfInput,
        fijoSuperior:
          nextFijoSupCm > 0
            ? {
                activo: true,
                alto: nextFijoSupCm,
                divisiones: prev.fijoSuperior?.divisiones || 1,
              }
            : undefined,
        fijoInferior:
          nextFijoInfCm > 0
            ? {
                activo: true,
                alto: nextFijoInfCm,
                divisiones: prev.fijoInferior?.divisiones || 1,
              }
            : undefined,
      };
    });
  };

  const handleQuickUpdatePieceColors = (
    pieceId: string,
    patch: { colorAluminio?: string; colorVidrio?: string }
  ) => {
    const nextPiezas = draft.piezas.map((x) =>
      x.id === pieceId
        ? {
            ...x,
            ...(patch.colorAluminio !== undefined
              ? { colorAluminio: normalizeLevColorAluminioLabel(patch.colorAluminio) }
              : {}),
            ...(patch.colorVidrio !== undefined
              ? { colorVidrio: normalizeLevColorVidrioLabel(patch.colorVidrio) }
              : {}),
          }
        : x
    );
    const updatedDraft: LevantamientoDraft = { ...draft, piezas: nextPiezas };
    persistDraft(updatedDraft);
    safeSave(LEV_KEYS.activo, updatedDraft);
    window.dispatchEvent(new CustomEvent('aluminero:lev-activo-updated'));
  };

  const handleSavePieceEditModal = () => {
    if (!editModalPiece) return;
    const reqCheck = validateLevantamientoRequiredFields({
      cliente: draft.cliente || 'Cliente',
      anchoRaw: editModalPiece.ancho,
      altoRaw: editModalPiece.alto,
      requireCliente: false,
    });
    if (!reqCheck.valid) {
      setEditModalError(reqCheck.message);
      return;
    }
    const anchoCm = cmFromUnit(editModalPiece.ancho, editModalPiece.u);
    const altoCm = cmFromUnit(editModalPiece.alto, editModalPiece.u);
    if (!anchoCm || !altoCm) {
      setEditModalError(`Falta completar: Ancho y Alto válidos en ${editModalPiece.u}.`);
      return;
    }
    const dimCheck = validateRealisticOpeningDimensions(anchoCm, altoCm, editModalPiece.tipo);
    if (!dimCheck.valid) {
      setEditModalError(dimCheck.error || 'Medidas inválidas para el tipo de pieza seleccionado.');
      return;
    }
    const fijoSupCm = cmFromUnit(editModalPiece.fijoSup, editModalPiece.u);
    const fijoInfCm = cmFromUnit(editModalPiece.fijoInf, editModalPiece.u);
    if (fijoSupCm + fijoInfCm >= altoCm) {
      setEditModalError(
        `Los fijos (${formatMedida(fijoSupCm + fijoInfCm)} cm) deben ser menores al alto total (${formatMedida(altoCm)} cm).`
      );
      return;
    }
    const nextPiezas = draft.piezas.map((x) =>
      x.id === editModalPiece.id
        ? {
            ...x,
            tipo: editModalPiece.tipo,
            area: editModalPiece.area.trim(),
            anchoCm,
            altoCm,
            cant: Math.max(1, Number(editModalPiece.cant) || 1),
            marcaPerfil:
              editModalPiece.marcaPerfil && editModalPiece.marcaPerfil !== UNIVERSAL_BRAND_ID
                ? editModalPiece.marcaPerfil
                : undefined,
            lineaPerfil: editModalPiece.lineaPerfil.trim() || getDefaultLineaPerfilForTipo(editModalPiece.tipo),
            colorAluminio: normalizeLevColorAluminioLabel(editModalPiece.colorAluminio || DEFAULT_LEV_COLOR_ALUMINIO),
            colorVidrio: normalizeLevColorVidrioLabel(editModalPiece.colorVidrio || DEFAULT_LEV_COLOR_VIDRIO),
            mosquitero: editModalPiece.mosquitero || 'Sin mosquitero',
            hojas: editModalPiece.hojas.trim().toUpperCase() || undefined,
            fijoSuperior:
              fijoSupCm > 0
                ? { activo: true, alto: fijoSupCm, divisiones: x.fijoSuperior?.divisiones || 1 }
                : undefined,
            fijoInferior:
              fijoInfCm > 0
                ? { activo: true, alto: fijoInfCm, divisiones: x.fijoInferior?.divisiones || 1 }
                : undefined,
            notas: editModalPiece.notas.trim(),
          }
        : x
    );
    const updatedDraft: LevantamientoDraft = { ...draft, piezas: nextPiezas };
    persistDraft(updatedDraft);
    safeSave(LEV_KEYS.activo, updatedDraft);
    window.dispatchEvent(new CustomEvent('aluminero:lev-activo-updated'));
    setEditModalPiece(null);
    setEditModalError(null);
    notify('Pieza actualizada correctamente.', true);
  };

  const handleAddOrUpdatePieza = () => {
    const reqCheck = validateLevantamientoRequiredFields({
      cliente: draft.cliente,
      anchoRaw: form.ancho,
      altoRaw: form.alto,
      lineaPerfil: form.lineaPerfil,
      lineaPerfilOtro: customLineaText,
    });
    if (!reqCheck.valid) {
      setLocalError(reqCheck.message);
      notify(reqCheck.message);
      if (reqCheck.firstMissingKey === 'cliente') {
        cliInputRef.current?.focus();
      } else if (reqCheck.firstMissingKey === 'ancho') {
        anchoInputRef.current?.focus();
      } else if (reqCheck.firstMissingKey === 'alto') {
        altoInputRef.current?.focus();
      }
      return;
    }
    const anchoCm = cmFromUnit(form.ancho, form.u);
    const altoCm = cmFromUnit(form.alto, form.u);
    if (!anchoCm || !altoCm) {
      const msg = 'Falta completar: Ancho y Alto válidos mayores a 0.';
      setLocalError(msg);
      notify(msg);
      return;
    }
    const dimCheck = validateRealisticOpeningDimensions(anchoCm, altoCm, form.tipo);
    if (!dimCheck.valid) {
      const msg = dimCheck.error || 'Medidas inválidas para el tipo de pieza seleccionado.';
      setLocalError(msg);
      notify(msg);
      return;
    }
    const fijoSupCm = form.fijoSupInput.trim()
      ? cmFromUnit(form.fijoSupInput, form.u)
      : form.fijoSuperior?.activo
        ? form.fijoSuperior.alto
        : 0;
    const fijoInfCm = form.fijoInfInput.trim()
      ? cmFromUnit(form.fijoInfInput, form.u)
      : form.fijoInferior?.activo
        ? form.fijoInferior.alto
        : 0;
    if (fijoSupCm + fijoInfCm >= altoCm) {
      const msg = `Los fijos (${formatMedida(fijoSupCm + fijoInfCm)} cm) deben ser menores al alto total (${formatMedida(altoCm)} cm).`;
      setLocalError(msg);
      notify(msg);
      return;
    }
    const nextFijoSup: SketchFijoSuperior | undefined =
      fijoSupCm > 0
        ? { activo: true, alto: fijoSupCm, divisiones: form.fijoSuperior?.divisiones || 1 }
        : undefined;
    const nextFijoInf: SketchFijoSuperior | undefined =
      fijoInfCm > 0
        ? { activo: true, alto: fijoInfCm, divisiones: form.fijoInferior?.divisiones || 1 }
        : undefined;
    const lineaFinal =
      form.lineaPerfil === 'Otra' && customLineaText.trim()
        ? customLineaText.trim()
        : form.lineaPerfil;
    const shouldUseCleanDigitalSketch =
      Boolean(form.origenEscanerIa) &&
      (!form.foto || isCleanTechnicalSketchDataUrl(form.foto));
    const fotoFinal = shouldUseCleanDigitalSketch
      ? buildCleanTechnicalSketchSvgDataUrl({
          anchoCm,
          altoCm,
          hojas: form.hojas.trim() || undefined,
          tipo: form.tipo,
          fijoSuperior: nextFijoSup,
          hojasDetalle: form.hojasDetalle && form.hojasDetalle.length > 0 ? form.hojasDetalle : undefined,
          unit: 'cm',
        })
      : form.origenEscanerIa && !isCleanTechnicalSketchDataUrl(form.foto)
        ? buildCleanTechnicalSketchSvgDataUrl({
            anchoCm,
            altoCm,
            hojas: form.hojas.trim() || undefined,
            tipo: form.tipo,
            fijoSuperior: nextFijoSup,
            hojasDetalle: form.hojasDetalle && form.hojasDetalle.length > 0 ? form.hojasDetalle : undefined,
            unit: 'cm',
          })
        : form.foto;
    const pieza: LevantamientoPieza = {
      id: form.editId || `lv-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
      tipo: form.tipo,
      area: form.area.trim(),
      anchoCm,
      altoCm,
      cant: Math.max(1, form.cant),
      ...(form.marcaPerfil && form.marcaPerfil !== UNIVERSAL_BRAND_ID
        ? { marcaPerfil: form.marcaPerfil }
        : {}),
      lineaPerfil: lineaFinal,
      colorAluminio: normalizeLevColorAluminioLabel(form.colorAluminio || DEFAULT_LEV_COLOR_ALUMINIO),
      colorVidrio: normalizeLevColorVidrioLabel(form.colorVidrio || DEFAULT_LEV_COLOR_VIDRIO),
      mosquitero: form.mosquitero,
      hojas: form.hojas.trim() || undefined,
      ...(nextFijoSup ? { fijoSuperior: nextFijoSup } : {}),
      ...(nextFijoInf ? { fijoInferior: nextFijoInf } : {}),
      ...(form.hojasDetalle && form.hojasDetalle.length > 0 ? { hojasDetalle: form.hojasDetalle } : {}),
      ...(form.piezasCatalogoSeleccionadas.length > 0
        ? { piezasCatalogoSeleccionadas: form.piezasCatalogoSeleccionadas }
        : {}),
      notas: form.notas.trim(),
      foto: fotoFinal,
      ...(form.origenEscanerIa ? { origenEscanerIa: true } : {}),
    };
    const isEditing = Boolean(form.editId);
    const nextPiezas = form.editId
      ? draft.piezas.map((x) => (x.id === form.editId ? pieza : x))
      : [...draft.piezas, pieza];
    const nextDraft = { ...draft, piezas: nextPiezas };
    persistDraft(nextDraft);
    safeSave(LEV_KEYS.activo, nextDraft);
    window.dispatchEvent(new CustomEvent('aluminero:lev-activo-updated'));
    setSelectedPieceId(pieza.id);
    setForm(
      createEmptyForm(form.u, form.tipo, {
        marcaPerfil: form.marcaPerfil,
        lineaPerfil: lineaFinal,
        colorAluminio: normalizeLevColorAluminioLabel(form.colorAluminio || DEFAULT_LEV_COLOR_ALUMINIO),
        colorVidrio: normalizeLevColorVidrioLabel(form.colorVidrio || DEFAULT_LEV_COLOR_VIDRIO),
        mosquitero: form.mosquitero,
      })
    );
    setLocalError(null);
    if (!isEditing) {
      dispatchAssistantCelebrate('piece');
    }
    notify(
      isEditing
        ? 'Cambios guardados en la pieza.'
        : `Medida #${nextPiezas.length} agregada. Puedes seguir capturando más medidas.`,
      true
    );
  };

  const handlePhotoUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => {
        const w = Math.min(600, im.width);
        const h = Math.round((im.height * w) / im.width);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(im, 0, 0, w, h);
          setForm((prev) => ({ ...prev, foto: canvas.toDataURL('image/jpeg', 0.6) }));
        }
      };
      im.onerror = () => notify('No se pudo leer la imagen.');
      im.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const compressImageForSketchScan = async (
    file: File,
    maxDimension = SKETCH_MAX_DIMENSION_PX,
    quality = SKETCH_JPEG_QUALITY
  ): Promise<{ cleanBase64: string; thumbDataUrl: string }> => {
    try {
      return await withAbortableTimeout(
        () =>
          new Promise<{ cleanBase64: string; thumbDataUrl: string }>((resolve, reject) => {
            let settled = false;
            const safeResolve = (value: { cleanBase64: string; thumbDataUrl: string }) => {
              if (settled) return;
              settled = true;
              resolve(value);
            };
            const safeReject = (err: unknown) => {
              if (settled) return;
              settled = true;
              reject(
                err instanceof SketchCompressionError
                  ? err
                  : new SketchCompressionError(
                      err instanceof Error && err.message
                        ? err.message
                        : SKETCH_COMPRESSION_USER_MESSAGE
                    )
              );
            };

            const renderSourceToCanvas = (
              source: CanvasImageSource,
              naturalW: number,
              naturalH: number,
              cleanup?: () => void
            ) => {
              let scanCanvas: HTMLCanvasElement | null = null;
              let thumbCanvas: HTMLCanvasElement | null = null;
              try {
                const { width: w, height: h } = computeResizedDimensions(
                  naturalW,
                  naturalH,
                  maxDimension
                );
                scanCanvas = document.createElement('canvas');
                scanCanvas.width = w;
                scanCanvas.height = h;
                const scanCtx = scanCanvas.getContext('2d');
                if (!scanCtx) {
                  throw new SketchCompressionError(
                    'No se pudo preparar el lienzo de compresión en este navegador.'
                  );
                }
                scanCtx.fillStyle = '#ffffff';
                scanCtx.fillRect(0, 0, w, h);
                scanCtx.drawImage(source, 0, 0, w, h);
                const scanDataUrl = scanCanvas.toDataURL('image/jpeg', quality);
                const cleanBase64 = stripBase64DataUrlPrefix(scanDataUrl);
                if (!cleanBase64 || cleanBase64.length < 32) {
                  throw new SketchCompressionError(
                    'La compresión de la imagen devolvió datos vacíos. Intenta con otra foto.'
                  );
                }

                const thumbW = Math.min(480, w);
                const thumbH = Math.max(1, Math.round((h * thumbW) / w));
                thumbCanvas = document.createElement('canvas');
                thumbCanvas.width = thumbW;
                thumbCanvas.height = thumbH;
                const thumbCtx = thumbCanvas.getContext('2d');
                if (thumbCtx) {
                  thumbCtx.drawImage(scanCanvas, 0, 0, thumbW, thumbH);
                }
                const thumbDataUrl = thumbCtx
                  ? thumbCanvas.toDataURL('image/jpeg', 0.6)
                  : scanDataUrl;

                safeResolve({ cleanBase64, thumbDataUrl });
              } catch (canvasErr) {
                safeReject(canvasErr);
              } finally {
                try {
                  cleanup?.();
                } catch {
                  // ignore cleanup errors
                }
                if (scanCanvas) {
                  scanCanvas.width = 0;
                  scanCanvas.height = 0;
                }
                if (thumbCanvas) {
                  thumbCanvas.width = 0;
                  thumbCanvas.height = 0;
                }
              }
            };

            const renderImageToCanvas = (im: HTMLImageElement, cleanup?: () => void) => {
              renderSourceToCanvas(
                im,
                im.naturalWidth || im.width || 0,
                im.naturalHeight || im.height || 0,
                cleanup
              );
            };

            const loadViaFileReader = () => {
              try {
                const reader = new FileReader();
                reader.onerror = () =>
                  safeReject(
                    new SketchCompressionError(
                      'No se pudo leer el archivo de imagen seleccionado.'
                    )
                  );
                reader.onload = () => {
                  const im = new Image();
                  im.onerror = () =>
                    safeReject(
                      new SketchCompressionError(
                        'La imagen seleccionada no es compatible o está dañada.'
                      )
                    );
                  im.onload = () => renderImageToCanvas(im);
                  im.src = String(reader.result || '');
                };
                reader.readAsDataURL(file);
              } catch (readerErr) {
                safeReject(readerErr);
              }
            };

            const loadViaImageElement = () => {
              try {
                if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
                  const objectUrl = URL.createObjectURL(file);
                  const im = new Image();
                  im.onload = () => renderImageToCanvas(im, () => URL.revokeObjectURL(objectUrl));
                  im.onerror = () => {
                    URL.revokeObjectURL(objectUrl);
                    loadViaFileReader();
                  };
                  im.src = objectUrl;
                } else {
                  loadViaFileReader();
                }
              } catch {
                loadViaFileReader();
              }
            };

            // Respetar orientación EXIF real de fotos tomadas directo con cámara móvil
            try {
              if (typeof createImageBitmap === 'function') {
                createImageBitmap(file, { imageOrientation: 'from-image' })
                  .then((bitmap) => {
                    renderSourceToCanvas(bitmap, bitmap.width, bitmap.height, () => {
                      try {
                        bitmap.close();
                      } catch {
                        // ignore close errors
                      }
                    });
                  })
                  .catch(() => {
                    loadViaImageElement();
                  });
              } else {
                loadViaImageElement();
              }
            } catch {
              loadViaImageElement();
            }
          }),
        {
          timeoutMs: SKETCH_COMPRESSION_TIMEOUT_MS,
          timeoutMessage:
            'La imagen tardó demasiado en procesarse en tu equipo. Intenta tomar una nueva foto o elegir una imagen más ligera.',
        }
      );
    } catch (err) {
      if (err instanceof SketchCompressionError) {
        throw err;
      }
      throw new SketchCompressionError(
        err instanceof Error && err.message ? err.message : SKETCH_COMPRESSION_USER_MESSAGE
      );
    }
  };

  const handleToggleSketchScanner = () => {
    const currentlyOnline = typeof navigator !== 'undefined' ? navigator.onLine : isOnline;
    setIsOnline(currentlyOnline);
    if (!currentlyOnline) {
      setSketchOfflineAlert(true);
      setSketchError(null);
      setSketchErrorDetail(null);
      setSketchPanelOpen(false);
      notify(SKETCH_SCANNER_OFFLINE_MESSAGE);
      return;
    }
    setSketchOfflineAlert(false);
    setSketchError(null);
    setSketchErrorDetail(null);
    setSketchPanelOpen((prev) => !prev);
  };

  const handleCancelSketchScan = () => {
    if (sketchScanAbortRef.current) {
      sketchScanAbortRef.current.abort(new SketchScanCancelledError());
      sketchScanAbortRef.current = null;
    }
    setSketchScanning(false);
  };

  const handleSketchFileSelected = async (file: File) => {
    lastSketchFileRef.current = file;
    const currentlyOnline = typeof navigator !== 'undefined' ? navigator.onLine : isOnline;
    setIsOnline(currentlyOnline);
    if (!currentlyOnline) {
      setSketchOfflineAlert(true);
      setSketchError(null);
      setSketchErrorDetail(null);
      if (sketchCameraInputRef.current) sketchCameraInputRef.current.value = '';
      if (sketchGalleryInputRef.current) sketchGalleryInputRef.current.value = '';
      notify(SKETCH_SCANNER_OFFLINE_MESSAGE);
      return;
    }

    if (sketchScanAbortRef.current) {
      sketchScanAbortRef.current.abort(new SketchScanCancelledError());
    }
    const scanController = new AbortController();
    sketchScanAbortRef.current = scanController;

    setSketchOfflineAlert(false);
    setSketchError(null);
    setSketchErrorDetail(null);
    setSketchResult(null);
    setMultiSketchItems([]);
    setSketchScanning(true);

    try {
      // 1. Compresión ultrarrápida para móvil en cliente: máx. 768px en su lado mayor y JPEG 0.65 dentro de try/catch
      let cleanBase64 = '';
      try {
        const compressed = await compressImageForSketchScan(
          file,
          SKETCH_MAX_DIMENSION_PX,
          SKETCH_JPEG_QUALITY
        );
        cleanBase64 = compressed.cleanBase64;
        setSketchPreviewUrl(compressed.thumbDataUrl);
      } catch (compErr) {
        const formattedComp = formatSketchScanErrorMessage(compErr);
        console.error('[Escanear Croquis IA] Error al comprimir imagen:', compErr);
        setSketchError(formattedComp.message);
        setSketchErrorDetail(formattedComp.technicalDetail || null);
        notify(formattedComp.message);
        return;
      }

      if (scanController.signal.aborted) {
        throw new SketchScanCancelledError();
      }

      // 2. Llamada a gemini-2.5-flash (@google/genai) con thinkingBudget: 0 y timeout de 45 segundos (AbortController + Promise.race)
      const { analyzeSketchWithGemini } = await import('../utils/geminiClient');
      const rawGeminiResult = await withAbortableTimeout(
        (timeoutSignal) =>
          analyzeSketchWithGemini(cleanBase64, {
            timeoutMs: SKETCH_SCAN_TIMEOUT_MS,
            signal: timeoutSignal,
          }),
        {
          timeoutMs: SKETCH_SCAN_TIMEOUT_MS,
          externalSignal: scanController.signal,
        }
      );

      if (scanController.signal.aborted) {
        throw new SketchScanCancelledError();
      }

      const normalizedPieces = normalizeScannedSketchPieces(rawGeminiResult);

      if (normalizedPieces.length === 0) {
        throw new Error(
          'No se detectaron croquis con medidas en la fotografía. Intenta con una foto más clara o captura manualmente.'
        );
      }

      setSketchPanelOpen(false);
      setAccScannerOpen(true);
      setLocalError(null);

      // Si detecta múltiples croquis en la hoja (tanto desde cámara directa como desde archivo/galería), abrir revisión multi-croquis
      if (normalizedPieces.length > 1) {
        const ts = Date.now();
        const batchItems: EditableMultiSketchItem[] = normalizedPieces.map((piece, idx) => ({
          ...piece,
          tempId: `ms-${ts}-${idx}`,
        }));
        setMultiSketchItems(batchItems);
        setSketchResult(null);
        notify(
          `✓ ${batchItems.length} croquis detectados en la hoja. Asigna su ubicación y agrégalos en un toque.`,
          true
        );
        if (typeof window !== 'undefined') {
          window.setTimeout(() => {
            const card = document.getElementById('multi-sketch-review-card');
            card?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }, 120);
        }
        return;
      }

      // Flujo actual intacto cuando se detecta 1 sola ventana/puerta
      const normalized = normalizedPieces[0];
      setSketchResult(normalized);
      setSingleSketchUnit('cm');
      setSingleSketchDraft({
        ancho: convertCmToSketchUnit(normalized.anchoCm, 'cm'),
        alto: convertCmToSketchUnit(normalized.altoCm, 'cm'),
        fijoSup: normalized.fijoSuperior?.activo
          ? convertCmToSketchUnit(normalized.fijoSuperior.alto, 'cm')
          : '',
        fijoInf: normalized.fijoInferior?.activo
          ? convertCmToSketchUnit(normalized.fijoInferior.alto, 'cm')
          : '',
      });
      setAccManualOpen(true);

      setForm((prev) => {
        const isMosqAbatible = normalized.tipo === 'Mosquitero abatible';
        const nextAncho = normalized.anchoCm || cmFromUnit(prev.ancho, prev.u) || 120;
        const nextAlto = normalized.altoCm || cmFromUnit(prev.alto, prev.u) || 100;
        const nextHojas = normalized.hojasDistribucion || prev.hojas;
        const nextFijoSup = normalized.fijoSuperior.activo ? normalized.fijoSuperior : undefined;
        const nextFijoInf = normalized.fijoInferior?.activo ? normalized.fijoInferior : undefined;
        const nextHojasDet = normalized.hojasDetalle.length > 0 ? normalized.hojasDetalle : undefined;
        const cleanSketchDataUrl = buildCleanTechnicalSketchSvgDataUrl({
          anchoCm: nextAncho,
          altoCm: nextAlto,
          hojas: nextHojas,
          tipo: normalized.tipo,
          fijoSuperior: nextFijoSup,
          hojasDetalle: nextHojasDet,
          unit: 'cm',
        });
        return {
          ...prev,
          tipo: normalized.tipo,
          u: 'cm',
          ancho: normalized.anchoCm ? formatMedida(normalized.anchoCm) : prev.ancho,
          alto: normalized.altoCm ? formatMedida(normalized.altoCm) : prev.alto,
          fijoSupInput: nextFijoSup ? formatMedida(nextFijoSup.alto) : '',
          fijoInfInput: nextFijoInf ? formatMedida(nextFijoInf.alto) : '',
          hojas: nextHojas,
          fijoSuperior: nextFijoSup,
          fijoInferior: nextFijoInf,
          hojasDetalle: nextHojasDet,
          area: normalized.area || prev.area,
          lineaPerfil: prev.editId
            ? prev.lineaPerfil
            : getDefaultLineaPerfilForTipo(normalized.tipo),
          colorVidrio: isMosqAbatible ? 'Sin vidrio' : prev.colorVidrio,
          mosquitero: isMosqAbatible ? 'Mosquitero abatible' : prev.mosquitero,
          notas: normalized.notasFormateadas,
          // Nunca guardar la foto cruda de la libreta; guardar únicamente el bosquejo técnico vectorial limpio
          foto: cleanSketchDataUrl,
          origenEscanerIa: true,
        };
      });

      notify(
        normalized.anchoCm && normalized.altoCm
          ? `✓ Croquis detectado: ${normalized.resumenCorto}. Campos rellenados automáticamente.`
          : '✓ Croquis detectado. Confirma o completa las medidas en los campos de abajo.',
        true
      );
    } catch (err) {
      if (isSketchCancelledError(err)) {
        const formattedCancel = formatSketchScanErrorMessage(err);
        setSketchError(formattedCancel.message);
        setSketchErrorDetail(null);
        return;
      }
      const nowOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      if (nowOffline) {
        setIsOnline(false);
        setSketchOfflineAlert(true);
        setSketchError(null);
        setSketchErrorDetail(null);
        notify(SKETCH_SCANNER_OFFLINE_MESSAGE);
      } else {
        console.error('[Escanear Croquis IA] Error al analizar croquis:', err);
        const formatted = formatSketchScanErrorMessage(err);
        setSketchError(formatted.message);
        setSketchErrorDetail(
          formatted.technicalDetail ||
            (err instanceof Error && err.message ? err.message : null)
        );
        notify(formatted.message);
      }
    } finally {
      if (sketchScanAbortRef.current === scanController) {
        sketchScanAbortRef.current = null;
      }
      setSketchScanning(false);
      if (sketchCameraInputRef.current) sketchCameraInputRef.current.value = '';
      if (sketchGalleryInputRef.current) sketchGalleryInputRef.current.value = '';
    }
  };

  const handleRetrySketchScan = () => {
    const previousFile = lastSketchFileRef.current;
    if (previousFile) {
      void handleSketchFileSelected(previousFile);
      return;
    }
    setSketchError(null);
    setSketchErrorDetail(null);
    setSketchPanelOpen(true);
  };

  const handleMultiSketchDispositionChange = (tempId: string, code: LeafDispositionToken) => {
    setSketchError(null);
    setMultiSketchItems((prev) =>
      prev.map((item) =>
        item.tempId === tempId ? applyQuickDispositionToSketchItem(item, code) : item
      )
    );
  };

  const handleMultiSketchLocationChange = (tempId: string, ubicacion: string) => {
    setMultiSketchItems((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, area: ubicacion } : item))
    );
  };

  const handleSingleSketchPatch = (
    patch: {
      anchoCm?: number | null;
      altoCm?: number | null;
      fijoSuperiorAltoCm?: number | null;
      fijoInferiorAltoCm?: number | null;
    },
    unitOverride?: SketchEditUnit
  ) => {
    setSketchError(null);
    const activeUnit = unitOverride || singleSketchUnit;
    setSketchResult((prev) => {
      if (!prev) return prev;
      const updated = applySketchDimensionEdit(prev, patch);
      setForm((prevForm) => ({
        ...prevForm,
        ancho: updated.anchoCm ? convertCmToSketchUnit(updated.anchoCm, activeUnit) : '',
        alto: updated.altoCm ? convertCmToSketchUnit(updated.altoCm, activeUnit) : '',
        fijoSupInput: updated.fijoSuperior?.activo
          ? convertCmToSketchUnit(updated.fijoSuperior.alto, activeUnit)
          : '',
        fijoInfInput: updated.fijoInferior?.activo
          ? convertCmToSketchUnit(updated.fijoInferior.alto, activeUnit)
          : '',
        u: activeUnit,
        fijoSuperior: updated.fijoSuperior?.activo ? updated.fijoSuperior : undefined,
        fijoInferior: updated.fijoInferior?.activo ? updated.fijoInferior : undefined,
        notas: updated.notasFormateadas,
      }));
      return updated;
    });
  };

  const handleSingleSketchUnitChange = (nextUnit: SketchEditUnit) => {
    if (nextUnit === singleSketchUnit) return;
    const nextAncho = convertUnitDisplayValue(singleSketchDraft.ancho, singleSketchUnit, nextUnit, {
      allowMeterAutokeep: true,
    });
    const nextAlto = convertUnitDisplayValue(singleSketchDraft.alto, singleSketchUnit, nextUnit, {
      allowMeterAutokeep: true,
    });
    const nextFijoSup = convertUnitDisplayValue(singleSketchDraft.fijoSup, singleSketchUnit, nextUnit);
    const nextFijoInf = convertUnitDisplayValue(singleSketchDraft.fijoInf, singleSketchUnit, nextUnit);
    setSingleSketchUnit(nextUnit);
    setSingleSketchDraft({
      ancho: nextAncho,
      alto: nextAlto,
      fijoSup: nextFijoSup,
      fijoInf: nextFijoInf,
    });
    handleSingleSketchPatch(
      {
        anchoCm: convertSketchUnitToCm(nextAncho, nextUnit),
        altoCm: convertSketchUnitToCm(nextAlto, nextUnit),
        fijoSuperiorAltoCm: convertSketchUnitToCm(nextFijoSup, nextUnit),
        fijoInferiorAltoCm: convertSketchUnitToCm(nextFijoInf, nextUnit),
      },
      nextUnit
    );
  };

  const handleSingleSketchDraftChange = (
    field: 'ancho' | 'alto' | 'fijoSup' | 'fijoInf',
    raw: string
  ) => {
    setSingleSketchDraft((prev) => ({ ...prev, [field]: raw }));
    const trimmed = raw.trim();
    if (trimmed === '') {
      if (field === 'ancho') handleSingleSketchPatch({ anchoCm: null });
      if (field === 'alto') handleSingleSketchPatch({ altoCm: null });
      if (field === 'fijoSup') handleSingleSketchPatch({ fijoSuperiorAltoCm: null });
      if (field === 'fijoInf') handleSingleSketchPatch({ fijoInferiorAltoCm: null });
      return;
    }
    const cmVal = convertSketchUnitToCm(raw, singleSketchUnit);
    if (cmVal !== null) {
      if (field === 'ancho') handleSingleSketchPatch({ anchoCm: cmVal });
      if (field === 'alto') handleSingleSketchPatch({ altoCm: cmVal });
      if (field === 'fijoSup') handleSingleSketchPatch({ fijoSuperiorAltoCm: cmVal });
      if (field === 'fijoInf') handleSingleSketchPatch({ fijoInferiorAltoCm: cmVal });
    }
  };

  const handleMultiSketchDimensionsChange = (
    tempId: string,
    field: 'anchoCm' | 'altoCm',
    value: number | null
  ) => {
    setSketchError(null);
    setMultiSketchItems((prev) =>
      prev.map((item) =>
        item.tempId === tempId
          ? applySketchDimensionEdit(item, field === 'anchoCm' ? { anchoCm: value } : { altoCm: value })
          : item
      )
    );
  };

  const handleMultiSketchFijoChange = (
    tempId: string,
    which: 'fijoSuperior' | 'fijoInferior',
    altoCm: number | null
  ) => {
    setSketchError(null);
    setMultiSketchItems((prev) =>
      prev.map((item) =>
        item.tempId === tempId
          ? applySketchDimensionEdit(
              item,
              which === 'fijoSuperior'
                ? { fijoSuperiorAltoCm: altoCm }
                : { fijoInferiorAltoCm: altoCm }
            )
          : item
      )
    );
  };

  const handleMultiSketchRemove = (tempId: string) => {
    setSketchError(null);
    setMultiSketchItems((prev) => prev.filter((item) => item.tempId !== tempId));
  };

  const handleMultiSketchAddAll = () => {
    if (multiSketchItems.length === 0) return;

    for (let i = 0; i < multiSketchItems.length; i++) {
      const item = multiSketchItems[i];
      if (!item.anchoCm || !item.altoCm || item.anchoCm <= 0 || item.altoCm <= 0) {
        const msg = `Completa el ancho y alto válidos en cm del croquis #${i + 1} antes de agregarlo.`;
        setSketchError(msg);
        notify(msg);
        return;
      }
      const fijoCheck = validateSketchCardDimensions(
        item.anchoCm,
        item.altoCm,
        item.fijoSuperior?.activo ? item.fijoSuperior.alto : null,
        item.fijoInferior?.activo ? item.fijoInferior.alto : null
      );
      if (!fijoCheck.valid) {
        const msg = `Croquis #${i + 1}: ${fijoCheck.error || 'Medidas fuera de rango permitido.'}`;
        setSketchError(msg);
        notify(msg);
        return;
      }
      const dimCheck = validateRealisticOpeningDimensions(item.anchoCm, item.altoCm, item.tipo);
      if (!dimCheck.valid) {
        const msg = `Croquis #${i + 1}: ${dimCheck.error || 'Medidas fuera de rango permitido.'}`;
        setSketchError(msg);
        notify(msg);
        return;
      }
    }

    const newPiezas = buildLevantamientoPiezasFromMultiSketch(
      multiSketchItems,
      {
        colorAluminio: form.colorAluminio || 'Natural',
        colorVidrio: form.colorVidrio || 'Vidrio claro',
        mosquitero: form.mosquitero || 'Sin mosquitero',
      },
      buildCleanTechnicalSketchSvgDataUrl
    );

    if (newPiezas.length === 0) {
      notify('No se encontraron piezas válidas para agregar.');
      return;
    }

    const nextPiezas = [...draft.piezas, ...newPiezas];
    const nextDraft: LevantamientoDraft = { ...draft, piezas: nextPiezas };
    persistDraft(nextDraft);
    safeSave(LEV_KEYS.activo, nextDraft);
    window.dispatchEvent(new CustomEvent('aluminero:lev-activo-updated'));
    setSelectedPieceId(newPiezas[0].id);
    setMultiSketchItems([]);
    setSketchError(null);
    setLocalError(null);
    setAccPiezasOpen(true);
    dispatchAssistantCelebrate('piece');
    notify(
      newPiezas.length === 1
        ? '✓ 1 ventana agregada al levantamiento con su plano digitalizado.'
        : `✓ ${newPiezas.length} ventanas agregadas al levantamiento con su plano digitalizado.`,
      true
    );
  };

  const runOutputWithRegistration = useCallback(
    (actionLabel: string, onAllowed: () => void) => {
      if (onRequireRegistration) {
        onRequireRegistration(actionLabel, onAllowed, LEVANTAMIENTO_OUTPUT_REGISTER_SUBTITLE);
        return;
      }
      onAllowed();
    },
    [onRequireRegistration]
  );

  const handleCopySummary = () => {
    if (!ensureCliente()) return;
    if (draft.piezas.length === 0) {
      notify('Agrega al menos una medida.');
      return;
    }
    const text = buildLevantamientoWhatsappText(draft);
    runOutputWithRegistration('Copiar resumen de levantamiento', () => {
      void navigator.clipboard
        .writeText(text)
        .then(() => {
          notify('Resumen copiado al portapapeles.', true);
        })
        .catch(() => {
          notify('No se pudo copiar al portapapeles.');
        });
    });
  };

  const handleShareWhatsapp = () => {
    if (!ensureCliente()) return;
    if (draft.piezas.length === 0) {
      notify('Agrega al menos una medida.');
      return;
    }
    const url = `https://wa.me/?text=${encodeURIComponent(buildLevantamientoWhatsappText(draft))}`;
    runOutputWithRegistration('Enviar por WhatsApp', () => {
      openExternalLinkSafe(url);
    });
  };

  const handleSaveLevantamiento = () => {
    const cli = ensureCliente();
    if (!cli) return;
    if (draft.piezas.length === 0) {
      notify('Agrega al menos una medida.');
      return;
    }
    const nextClientes = upsertCliente({
      nombre: cli,
      telefono: draft.telefono,
      direccion: draft.direccion,
    });
    setClientesGuardados(nextClientes);
    const currentList = normalizeLevantamientoList(safeLoad<unknown[]>(LEV_KEYS.saved, []));
    const copy: LevantamientoDraft = normalizeLevantamientoDraft({
      ...JSON.parse(JSON.stringify(draft)),
      guardado: true,
    });
    const existingIdx = currentList.findIndex((r) => r.id === copy.id);
    const nextList =
      existingIdx >= 0
        ? currentList.map((r, idx) => (idx === existingIdx ? copy : r))
        : [copy, ...currentList];
    if (safeSave(LEV_KEYS.saved, nextList)) {
      setSavedList(nextList);
      const savedDraft = { ...copy, guardado: true };
      setDraft(savedDraft);
      safeSave(LEV_KEYS.draft, savedDraft);
      notify('Levantamiento guardado.', true);
    } else {
      notify('No hay espacio suficiente para guardar. Elimina fotos o levantamientos antiguos.');
    }
  };

  const handleDuplicatePieza = (idx: number) => {
    const source = draft.piezas[idx];
    if (!source) return;
    const cloned: LevantamientoPieza = {
      ...source,
      id: `lv-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
    };
    const nextPiezas = [
      ...draft.piezas.slice(0, idx + 1),
      cloned,
      ...draft.piezas.slice(idx + 1),
    ];
    persistDraft({ ...draft, piezas: nextPiezas });
    notify('Medida duplicada.', true);
  };

  const handleExportBackupJson = () => {
    runOutputWithRegistration('Exportar respaldo de levantamientos', () => {
      const payload = {
        app: 'Aluminero Pro',
        tipo: 'levantamientos',
        exportedAt: new Date().toISOString(),
        levantamientos: savedList,
      };
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `levantamientos-aluminero-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('Respaldo de levantamientos exportado (.json).', true);
    });
  };

  const handleImportBackupJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '[]'));
        const { merged, addedCount, updatedCount } = mergeLevantamientosBackup(savedList, parsed);
        if (addedCount === 0 && updatedCount === 0) {
          notify('El archivo no contiene levantamientos válidos.');
          return;
        }
        if (safeSave(LEV_KEYS.saved, merged)) {
          setSavedList(merged);
          notify(
            `Respaldo importado: ${addedCount} nuevo(s), ${updatedCount} actualizado(s).`,
            true
          );
        } else {
          notify('No hay espacio suficiente para importar el respaldo.');
        }
      } catch {
        notify('Archivo JSON inválido.');
      }
    };
    reader.readAsText(file);
  };

  const handleOpenSendDest = () => {
    const cli = ensureCliente();
    if (!cli) return;
    if (draft.piezas.length === 0) {
      notify('Agrega al menos una medida.');
      return;
    }
    runOutputWithRegistration('Pasar a Cotizador / Modulación de Cortes', () => {
      const latestDraft = draftRef.current;
      const latestCli = latestDraft.cliente.trim() || cli;
      const nextClientes = upsertCliente({
        nombre: latestCli,
        telefono: latestDraft.telefono,
        direccion: latestDraft.direccion,
      });
      setClientesGuardados(nextClientes);
      applyClienteToHoja(latestCli, latestDraft.telefono, latestDraft.direccion);
      safeSave(LEV_KEYS.draft, latestDraft);
      pushView('dest');
    });
  };

  const handleLaunchDestino = (dest: LevantamientoDestino) => {
    const normalized = normalizeLevantamientoDraft(draftRef.current);
    const outOfRange = normalized.piezas.find(
      (p) => !validateLevantamientoStrictRange(p.anchoCm, p.altoCm).valid
    );
    if (outOfRange) {
      const msg =
        validateLevantamientoStrictRange(outOfRange.anchoCm, outOfRange.altoCm).error ||
        `Todas las medidas deben estar entre ${LEV_MIN_CM} cm y ${LEV_MAX_CM} cm.`;
      setLocalError(msg);
      notify(msg);
      return;
    }

    const destLabel =
      dest === 'modulacion'
        ? 'Pasar a Modulación de Cortes'
        : dest === 'cortes'
          ? 'Pasar a Lista de Cortes'
          : 'Pasar a Cotizador';

    runOutputWithRegistration(destLabel, () => {
      const piecesCopy = normalized.piezas.slice();
      const clienteCopy = normalized.cliente.trim();
      applyClienteToHoja(clienteCopy, normalized.telefono, normalized.direccion);
      setClientesGuardados(
        upsertCliente({
          nombre: clienteCopy,
          telefono: normalized.telefono,
          direccion: normalized.direccion,
        })
      );

      if (dest === 'cotizacion' && onBatchSendToHoja) {
        closeAllViews(() => {
          onBatchSendToHoja(normalized);
        });
        return;
      }

      safeSave(LEV_KEYS.activo, normalized);
      window.dispatchEvent(new CustomEvent('aluminero:lev-activo-updated'));

      if (dest === 'modulacion' && onOpenModulacion) {
        closeAllViews(() => {
          onOpenModulacion();
        });
        return;
      }

      closeAllViews(() => {
        setQueue(piecesCopy);
        setQueueIdx(0);
        setQueueCli(clienteCopy);
        setQueueDest(dest);
        enviarPieza(0, piecesCopy, clienteCopy, dest);
      });
    });
  };

  const anchoCmPreview = cmFromUnit(form.ancho, form.u);
  const altoCmPreview = cmFromUnit(form.alto, form.u);
  const previewText =
    anchoCmPreview && altoCmPreview
      ? `📐 ${formatMedida(anchoCmPreview)} × ${formatMedida(altoCmPreview)} cm  (${formatMedida(
          anchoCmPreview / 100
        )} × ${formatMedida(altoCmPreview / 100)} m)`
      : '';

  const activeQueuePieza = queue ? queue[queueIdx] : null;

  return (
    <>
      <div
        id="lev-root"
        ref={rootRef}
        style={{ display: isOpen ? 'block' : 'none' }}
        role="dialog"
        aria-modal="true"
        aria-label="Levantamiento Rápido en Obra"
      >
        {isOpen && currentScreen === 'main' && (
          <div className="w">
            <div className="top">
              <button type="button" className="gh" id="lv-btn-back" onClick={goBackView}>
                ← Salir
              </button>
              <h2>📐 Levantamiento Rápido</h2>
              <button
                type="button"
                className="gh"
                id="lv-btn-hist"
                onClick={() => {
                  setSavedList(safeLoad<LevantamientoDraft[]>(LEV_KEYS.saved, []));
                  pushView('hist');
                }}
              >
                📂 Guardados
              </button>
            </div>

            {localError && (
              <div
                id="lv-error-banner"
                role="alert"
                style={{
                  background: '#7f1d1d',
                  border: '1px solid #f87171',
                  color: '#fef2f2',
                  borderRadius: '12px',
                  padding: '10px 12px',
                  fontSize: '13px',
                  fontWeight: 700,
                  marginBottom: '12px',
                }}
              >
                {localError}
              </div>
            )}

            <CollapsibleAccordion
              id="acc-lev-cliente"
              title="👤 Datos del Cliente / Obra"
              summary={
                draft.cliente
                  ? [draft.cliente, draft.telefono, draft.direccion ?? draft.ref].filter(Boolean).join(' · ')
                  : 'Toca para capturar cliente, teléfono y ubicación'
              }
              open={accClienteOpen}
              onToggle={() => setAccClienteOpen((v) => !v)}
              tone={isLightMode ? 'light' : 'dark'}
              className="card !p-0 mb-3"
            >
              <div style={{ position: 'relative' }}>
                <label htmlFor="lv-cli" style={{ marginTop: 0 }}>Cliente *</label>
                <input
                  ref={cliInputRef}
                  id="lv-cli"
                  type="text"
                  autoComplete="off"
                  value={draft.cliente}
                  onFocus={() => setShowCliSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowCliSuggestions(false), 180)}
                  onChange={(e) => {
                    setLocalError(null);
                    setShowCliSuggestions(true);
                    persistDraft({ ...draft, cliente: e.target.value });
                  }}
                  placeholder="Ejemplo Cliente"
                />
                {showCliSuggestions && clientesGuardados.length > 0 && (() => {
                  const q = draft.cliente.trim().toLowerCase();
                  const matches = clientesGuardados
                    .filter((c) => !q || c.nombre.toLowerCase().includes(q))
                    .slice(0, 5);
                  if (matches.length === 0) return null;
                  return (
                    <div
                      style={{
                        marginTop: '4px',
                        borderRadius: '10px',
                        border: isLightMode ? '1px solid #cbd5e1' : '1px solid rgba(96,165,250,0.45)',
                        background: isLightMode ? '#ffffff' : '#0f172a',
                        overflow: 'hidden',
                      }}
                    >
                      {matches.map((c) => (
                        <button
                          key={c.nombre}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            persistDraft({
                              ...draft,
                              cliente: c.nombre,
                              telefono: c.telefono || draft.telefono || '',
                              direccion: c.direccion || draft.direccion || '',
                              ref: c.direccion || draft.ref || '',
                            });
                            setShowCliSuggestions(false);
                          }}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '8px 10px',
                            background: 'transparent',
                            border: 'none',
                            borderBottom: isLightMode
                              ? '1px solid #e2e8f0'
                              : '1px solid rgba(148,163,184,0.18)',
                            color: isLightMode ? '#0f172a' : '#e2e8f0',
                            cursor: 'pointer',
                            fontSize: '12.5px',
                          }}
                        >
                          <strong style={{ display: 'block', color: isLightMode ? '#0f172a' : '#fff' }}>
                            {c.nombre}
                          </strong>
                          {(c.telefono || c.direccion) && (
                            <small style={{ color: isLightMode ? '#475569' : '#94a3b8' }}>
                              {[c.telefono, c.direccion].filter(Boolean).join(' · ')}
                            </small>
                          )}
                        </button>
                      ))}
                    </div>
                  );
                })()}

                <label htmlFor="lv-tel">Teléfono (opcional)</label>
                <input
                  id="lv-tel"
                  type="tel"
                  inputMode="tel"
                  value={draft.telefono || ''}
                  onChange={(e) =>
                    persistDraft({
                      ...draft,
                      telefono: formatClientPhoneInput(e.target.value, draft.telefono ?? ''),
                    })
                  }
                  placeholder="333-333-4444"
                />

                <label htmlFor="lv-dir">Dirección / ubicación / referencia (opcional)</label>
                <input
                  id="lv-dir"
                  type="text"
                  value={draft.direccion ?? draft.ref ?? ''}
                  onChange={(e) =>
                    persistDraft({
                      ...draft,
                      direccion: e.target.value,
                      ref: e.target.value,
                    })
                  }
                  placeholder="Ej. Col. Centro #45, entre Hidalgo y Juárez"
                />
              </div>
            </CollapsibleAccordion>

            {/* ACORDEÓN 1: Escáner de Croquis con IA (colapsado por defecto) */}
            <CollapsibleAccordion
              id="acc-lev-scanner"
              title="📷 Escáner de Croquis con IA"
              summary={
                accScannerOpen
                  ? isOnline
                    ? 'IA Lista · En línea · Lee medidas y hojas X / O'
                    : 'Modo Sin Red · Captura manual disponible abajo'
                  : 'Toca para escanear dibujo con cámara o foto'
              }
              open={accScannerOpen}
              onToggle={() => setAccScannerOpen((prev) => !prev)}
              tone={isLightMode ? 'light' : 'dark'}
              className="card !p-0"
              rightAction={
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 800,
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: isLightMode
                      ? isOnline
                        ? '#e0f2fe'
                        : '#ffe4e6'
                      : isOnline
                        ? 'rgba(14, 165, 233, 0.2)'
                        : 'rgba(244, 63, 94, 0.22)',
                    border: isLightMode
                      ? isOnline
                        ? '1px solid #0284c7'
                        : '1px solid #e11d48'
                      : isOnline
                        ? '1px solid rgba(56, 189, 248, 0.55)'
                        : '1px solid rgba(251, 113, 133, 0.65)',
                    color: isLightMode
                      ? isOnline
                        ? '#0369a1'
                        : '#9f1239'
                      : isOnline
                        ? '#7dd3fc'
                        : '#fecdd3',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {isOnline ? 'IA Lista' : 'Sin Red'}
                </span>
              }
            >
              {/* Escáner de Croquis a Mano con Cámara / IA */}
              <div>
                <input
                  ref={sketchCameraInputRef}
                  id="lv-sketch-camera-input"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleSketchFileSelected(f);
                  }}
                />
                <input
                  ref={sketchGalleryInputRef}
                  id="lv-sketch-gallery-input"
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleSketchFileSelected(f);
                  }}
                />

                <button
                  type="button"
                  id="btn-scan-sketch-ai"
                  disabled={sketchScanning}
                  onClick={handleToggleSketchScanner}
                  style={{
                    width: '100%',
                    minHeight: '48px',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: '1.5px solid rgba(56, 189, 248, 0.75)',
                    background: 'linear-gradient(135deg, #0284c7, #2563eb)',
                    color: '#ffffff',
                    fontSize: '13.5px',
                    fontWeight: 800,
                    cursor: sketchScanning ? 'wait' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)',
                    opacity: sketchScanning ? 0.8 : 1,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', textAlign: 'left' }}>
                    <span aria-hidden="true" style={{ fontSize: '18px', lineHeight: 1 }}>📷</span>
                    <span>
                      <span style={{ display: 'block', lineHeight: 1.2 }}>
                        {sketchScanning
                          ? 'Analizando croquis con IA...'
                          : 'Escanear Croquis con Cámara / Foto'}
                      </span>
                      <span
                        style={{
                          display: 'block',
                          fontSize: '11px',
                          fontWeight: 600,
                          opacity: 0.92,
                          marginTop: '2px',
                        }}
                      >
                        Lee 1 o varias ventanas en la misma hoja, medidas mixtas y hojas O / X / P
                      </span>
                    </span>
                  </span>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: '8px',
                      background: 'rgba(15, 23, 42, 0.35)',
                      fontSize: '10.5px',
                      fontWeight: 800,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    IA
                  </span>
                </button>

                {sketchOfflineAlert && (
                  <div
                    id="sketch-offline-notice"
                    role="alert"
                    style={{
                      marginTop: '8px',
                      padding: '10px 12px',
                      borderRadius: '11px',
                      background: isLightMode ? '#fef3c7' : 'rgba(180, 83, 9, 0.25)',
                      border: isLightMode ? '1px solid #d97706' : '1px solid rgba(251, 191, 36, 0.7)',
                      color: isLightMode ? '#78350f' : '#fef3c7',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      lineHeight: 1.4,
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <span>📡 {SKETCH_SCANNER_OFFLINE_MESSAGE}</span>
                    <button
                      type="button"
                      aria-label="Cerrar aviso sin conexión"
                      onClick={() => setSketchOfflineAlert(false)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: isLightMode ? '#92400e' : '#fde68a',
                        fontWeight: 800,
                        padding: '0 4px',
                        minHeight: 'auto',
                        cursor: 'pointer',
                      }}
                    >
                      ✕
                    </button>
                  </div>
                )}

                {sketchPanelOpen && !sketchScanning && (
                  <div
                    id="sketch-scanner-panel"
                    style={{
                      marginTop: '8px',
                      padding: '12px',
                      borderRadius: '12px',
                      background: isLightMode ? '#f8fafc' : 'rgba(15, 23, 42, 0.85)',
                      border: isLightMode ? '1px solid #94a3b8' : '1px solid rgba(56, 189, 248, 0.45)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '12px',
                        color: isLightMode ? '#334155' : '#e2e8f0',
                        lineHeight: 1.45,
                        marginBottom: '10px',
                      }}
                    >
                      <strong
                        style={{
                          color: isLightMode ? '#0369a1' : '#7dd3fc',
                          display: 'block',
                          marginBottom: '3px',
                        }}
                      >
                        ¿Cómo tomar la foto del croquis?
                      </strong>
                      Dibuja 1 o varias ventanas/puertas en la misma hoja con sus medidas (cm, mm o m, hasta 1,200 cm). Si anotas el área (ej. Sala, Baño) se prellena sola; sin letra adentro se asigna{' '}
                      <strong style={{ color: isLightMode ? '#0f172a' : '#fff' }}>Ventana Fija (O)</strong> editable.
                    </div>
                    <div className="row">
                      <button
                        type="button"
                        id="btn-sketch-take-photo"
                        onClick={() => sketchCameraInputRef.current?.click()}
                        style={{
                          background: '#0ea5e9',
                          color: '#ffffff',
                          fontWeight: 800,
                          fontSize: '12.5px',
                        }}
                      >
                        📷 Tomar foto ahora
                      </button>
                      <button
                        type="button"
                        id="btn-sketch-upload-gallery"
                        className="gh"
                        onClick={() => sketchGalleryInputRef.current?.click()}
                        style={{ fontSize: '12.5px', fontWeight: 800 }}
                      >
                        🖼️ Subir foto / galería
                      </button>
                    </div>
                  </div>
                )}

                {sketchScanning && (
                  <div
                    id="sketch-scanning-state"
                    role="status"
                    aria-live="polite"
                    style={{
                      marginTop: '8px',
                      padding: '12px',
                      borderRadius: '12px',
                      background: isLightMode ? '#e0f2fe' : 'rgba(2, 132, 199, 0.18)',
                      border: isLightMode ? '1px solid #0284c7' : '1px solid rgba(56, 189, 248, 0.55)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                    }}
                  >
                    {sketchPreviewUrl && (
                      <img
                        src={sketchPreviewUrl}
                        alt="Croquis en análisis"
                        style={{
                          width: '54px',
                          height: '54px',
                          objectFit: 'cover',
                          borderRadius: '8px',
                          border: isLightMode ? '1px solid #94a3b8' : '1px solid rgba(148,163,184,0.45)',
                          flexShrink: 0,
                        }}
                      />
                    )}
                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: '12.5px',
                        color: isLightMode ? '#1e293b' : '#e0f2fe',
                        lineHeight: 1.4,
                      }}
                    >
                      <strong style={{ display: 'block', color: isLightMode ? '#0f172a' : '#ffffff' }}>
                        Leyendo croquis y medidas a mano...
                      </strong>
                      Identificando tipo de pieza, ancho, alto y hojas X / O (máx. 45 seg).
                    </div>
                    <button
                      type="button"
                      id="btn-sketch-cancel-scan"
                      onClick={handleCancelSketchScan}
                      style={{
                        flexShrink: 0,
                        padding: '6px 10px',
                        minHeight: '32px',
                        borderRadius: '8px',
                        border: isLightMode
                          ? '1px solid #0284c7'
                          : '1px solid rgba(125, 211, 252, 0.55)',
                        background: isLightMode ? '#ffffff' : 'rgba(15, 23, 42, 0.55)',
                        color: isLightMode ? '#0369a1' : '#e0f2fe',
                        fontSize: '11.5px',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      Cancelar
                    </button>
                  </div>
                )}

                {sketchError && !sketchScanning && (
                  <div
                    id="sketch-scan-error"
                    role="alert"
                    style={{
                      marginTop: '8px',
                      padding: '12px',
                      borderRadius: '11px',
                      background: isLightMode ? '#fef2f2' : 'rgba(153, 27, 27, 0.28)',
                      border: isLightMode ? '1px solid #dc2626' : '1px solid rgba(248, 113, 113, 0.7)',
                      color: isLightMode ? '#991b1b' : '#fecaca',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      lineHeight: 1.45,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div>⚠️ {sketchError}</div>
                    {sketchErrorDetail && (
                      <div
                        id="sketch-scan-error-detail"
                        style={{
                          fontSize: '11px',
                          fontWeight: 500,
                          fontFamily:
                            'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                          lineHeight: 1.35,
                          opacity: 0.88,
                          wordBreak: 'break-word',
                          paddingTop: '4px',
                          borderTop: isLightMode
                            ? '1px dashed rgba(220, 38, 38, 0.35)'
                            : '1px dashed rgba(254, 202, 202, 0.3)',
                        }}
                      >
                        Detalle técnico: {sketchErrorDetail}
                      </div>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      <button
                        type="button"
                        id="btn-sketch-retry"
                        onClick={handleRetrySketchScan}
                        style={{
                          flex: '1 1 130px',
                          minHeight: '38px',
                          padding: '8px 12px',
                          borderRadius: '9px',
                          border: 'none',
                          background: isLightMode ? '#dc2626' : '#ef4444',
                          color: '#ffffff',
                          fontSize: '12.5px',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        🔄 Reintentar
                      </button>
                      <button
                        type="button"
                        id="btn-sketch-choose-another"
                        onClick={() => {
                          setSketchError(null);
                          setSketchErrorDetail(null);
                          setSketchPanelOpen(true);
                        }}
                        style={{
                          flex: '1 1 130px',
                          minHeight: '38px',
                          padding: '8px 12px',
                          borderRadius: '9px',
                          border: isLightMode
                            ? '1px solid #dc2626'
                            : '1px solid rgba(254, 202, 202, 0.55)',
                          background: isLightMode ? '#ffffff' : 'rgba(15, 23, 42, 0.45)',
                          color: isLightMode ? '#991b1b' : '#fecaca',
                          fontSize: '12.5px',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        📷 Otra foto
                      </button>
                    </div>
                  </div>
                )}

                {sketchResult && !sketchScanning && (() => {
                  const singleValidation = validateSketchCardDimensions(
                    sketchResult.anchoCm,
                    sketchResult.altoCm,
                    sketchResult.fijoSuperior?.activo ? sketchResult.fijoSuperior.alto : null,
                    sketchResult.fijoInferior?.activo ? sketchResult.fijoInferior.alto : null
                  );
                  return (
                  <div
                    id="sketch-scan-result-card"
                    style={{
                      marginTop: '8px',
                      padding: '12px',
                      borderRadius: '12px',
                      background: isLightMode ? '#ecfdf5' : 'rgba(6, 78, 59, 0.28)',
                      border: isLightMode ? '1.5px solid #10b981' : '1.5px solid rgba(52, 211, 153, 0.65)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: '8px',
                      }}
                    >
                      <div>
                        <strong
                          style={{
                            display: 'block',
                            fontSize: '13px',
                            color: isLightMode ? '#065f46' : '#6ee7b7',
                          }}
                        >
                          ✓ Croquis leído y prellenado
                        </strong>
                        <div
                          style={{
                            fontSize: '12.5px',
                            color: isLightMode ? '#0f172a' : '#f8fafc',
                            fontWeight: 700,
                            marginTop: '2px',
                          }}
                        >
                          {sketchResult.resumenCorto}
                        </div>
                      </div>
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: '6px',
                          fontSize: '10.5px',
                          fontWeight: 800,
                          background:
                            sketchResult.confianza === 'alta'
                              ? isLightMode
                                ? '#059669'
                                : 'rgba(16, 185, 129, 0.35)'
                              : sketchResult.confianza === 'media'
                                ? isLightMode
                                  ? '#d97706'
                                  : 'rgba(245, 158, 11, 0.35)'
                                : isLightMode
                                  ? '#e11d48'
                                  : 'rgba(244, 63, 94, 0.35)',
                          color: '#ffffff',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        Confianza {sketchResult.confianza}
                      </span>
                    </div>

                    {(sketchResult.disposicionHojas ||
                      sketchResult.fijoSuperior?.activo ||
                      sketchResult.fijoInferior?.activo) && (() => {
                      const leafItems =
                        sketchResult.hojasDetalle && sketchResult.hojasDetalle.length > 0
                          ? sketchResult.hojasDetalle
                          : parseLeafTokens(
                              sketchResult.hojasDistribucion || sketchResult.disposicionHojas
                            ).map((tok) => ({ tipo: tok, ancho: 0 }));
                      return (
                        <div
                          data-testid="sketch-leaf-chips"
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '6px',
                            marginTop: '8px',
                          }}
                        >
                          {sketchResult.fijoSuperior?.activo && (
                            <span
                              data-testid="sketch-chip-fijo-superior"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '4px 8px',
                                borderRadius: '8px',
                                fontSize: '11.5px',
                                fontWeight: 800,
                                background: isLightMode ? '#d1fae5' : 'rgba(16, 185, 129, 0.25)',
                                border: isLightMode ? '1px solid #059669' : '1px solid rgba(52, 211, 153, 0.65)',
                                color: isLightMode ? '#064e3b' : '#ffffff',
                              }}
                            >
                              <span>O</span>
                              <span style={{ fontWeight: 600, fontSize: '10.5px' }}>
                                Fijo sup. · {formatMedida(sketchResult.fijoSuperior.alto)} cm
                              </span>
                            </span>
                          )}
                          {sketchResult.fijoInferior?.activo && (
                            <span
                              data-testid="sketch-chip-fijo-inferior"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '4px 8px',
                                borderRadius: '8px',
                                fontSize: '11.5px',
                                fontWeight: 800,
                                background: isLightMode ? '#ccfbf1' : 'rgba(20, 184, 166, 0.25)',
                                border: isLightMode ? '1px solid #0d9488' : '1px solid rgba(45, 212, 191, 0.65)',
                                color: isLightMode ? '#134e4a' : '#ffffff',
                              }}
                            >
                              <span>O</span>
                              <span style={{ fontWeight: 600, fontSize: '10.5px' }}>
                                Fijo inf. · {formatMedida(sketchResult.fijoInferior.alto)} cm
                              </span>
                            </span>
                          )}
                          {leafItems.map((item, i) => {
                            const tok = item.tipo;
                            const isMoving = tok === 'X' || tok === 'P' || tok === 'AI' || tok === 'AD';
                            return (
                              <span
                                key={`${tok}-${i}`}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '4px 8px',
                                  borderRadius: '8px',
                                  fontSize: '11.5px',
                                  fontWeight: 800,
                                  background: isLightMode
                                    ? isMoving
                                      ? '#e0f2fe'
                                      : '#e2e8f0'
                                    : isMoving
                                      ? 'rgba(14, 165, 233, 0.28)'
                                      : 'rgba(148, 163, 184, 0.22)',
                                  border: isLightMode
                                    ? isMoving
                                      ? '1px solid #0284c7'
                                      : '1px solid #94a3b8'
                                    : isMoving
                                      ? '1px solid rgba(56, 189, 248, 0.7)'
                                      : '1px solid rgba(148, 163, 184, 0.5)',
                                  color: isLightMode ? '#0f172a' : '#ffffff',
                                }}
                              >
                                <span>{tok}</span>
                                <span style={{ fontWeight: 600, fontSize: '10.5px', opacity: 0.92 }}>
                                  {getLeafTokenLabel(tok)}
                                  {item.ancho > 0 ? ` · ${formatMedida(item.ancho)} cm` : ''}
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      );
                    })()}

                    {/* Edición directa de medidas en el croquis IA (Ancho, Alto, Fijo Superior, Fijo Inferior + cm/mm/m) */}
                    <div
                      id="sketch-direct-edit-box"
                      style={{
                        marginTop: '10px',
                        padding: '10px',
                        borderRadius: '10px',
                        background: isLightMode ? '#ffffff' : 'rgba(15, 23, 42, 0.75)',
                        border: isLightMode ? '1px solid #cbd5e1' : '1px solid rgba(56, 189, 248, 0.35)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          flexWrap: 'wrap',
                          marginBottom: '8px',
                        }}
                      >
                        <span
                          style={{
                            fontSize: '11.5px',
                            fontWeight: 800,
                            color: isLightMode ? '#0f172a' : '#f8fafc',
                          }}
                        >
                          📐 Editar medidas detectadas (hasta 1,200 cm)
                        </span>
                        <div
                          role="group"
                          aria-label="Unidad de edición de croquis IA"
                          style={{
                            display: 'inline-flex',
                            gap: '2px',
                            padding: '2px',
                            borderRadius: '8px',
                            border: isLightMode ? '1px solid #cbd5e1' : '1px solid #475569',
                            background: isLightMode ? '#f1f5f9' : '#1e293b',
                          }}
                        >
                          {SKETCH_EDIT_UNITS.map(({ id, label }) => {
                            const active = singleSketchUnit === id;
                            return (
                              <button
                                key={id}
                                type="button"
                                data-testid={`btn-single-sketch-unit-${id}`}
                                aria-pressed={active}
                                onClick={() => handleSingleSketchUnitChange(id)}
                                style={{
                                  width: 'auto',
                                  minHeight: '24px',
                                  padding: '2px 8px',
                                  borderRadius: '6px',
                                  border: 0,
                                  fontSize: '11px',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                  background: active ? '#0284c7' : 'transparent',
                                  color: active ? '#ffffff' : isLightMode ? '#334155' : '#e2e8f0',
                                }}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
                        <div>
                          <label
                            htmlFor="sketch-edit-ancho"
                            style={{
                              marginTop: 0,
                              marginBottom: '3px',
                              fontSize: '11px',
                              fontWeight: 800,
                              color: isLightMode ? '#0f172a' : '#e2e8f0',
                            }}
                          >
                            Ancho ({singleSketchUnit})
                          </label>
                          <input
                            id="sketch-edit-ancho"
                            type="text"
                            inputMode="decimal"
                            value={singleSketchDraft.ancho}
                            onChange={(e) => handleSingleSketchDraftChange('ancho', e.target.value)}
                            placeholder={singleSketchUnit === 'm' ? 'Ej. 5.58' : singleSketchUnit === 'mm' ? 'Ej. 1500' : 'Ej. 150'}
                            style={{ minHeight: '36px', padding: '5px 8px', fontSize: '13px', fontWeight: 700 }}
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="sketch-edit-alto"
                            style={{
                              marginTop: 0,
                              marginBottom: '3px',
                              fontSize: '11px',
                              fontWeight: 800,
                              color: isLightMode ? '#0f172a' : '#e2e8f0',
                            }}
                          >
                            Alto ({singleSketchUnit})
                          </label>
                          <input
                            id="sketch-edit-alto"
                            type="text"
                            inputMode="decimal"
                            value={singleSketchDraft.alto}
                            onChange={(e) => handleSingleSketchDraftChange('alto', e.target.value)}
                            placeholder={singleSketchUnit === 'm' ? 'Ej. 2.82' : singleSketchUnit === 'mm' ? 'Ej. 1200' : 'Ej. 120'}
                            style={{ minHeight: '36px', padding: '5px 8px', fontSize: '13px', fontWeight: 700 }}
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="sketch-edit-fijo-sup"
                            style={{
                              marginTop: 0,
                              marginBottom: '3px',
                              fontSize: '11px',
                              fontWeight: 700,
                              color: isLightMode ? '#334155' : '#cbd5e1',
                            }}
                          >
                            Fijo Superior ({singleSketchUnit})
                          </label>
                          <input
                            id="sketch-edit-fijo-sup"
                            type="text"
                            inputMode="decimal"
                            placeholder="0 (opcional)"
                            value={singleSketchDraft.fijoSup}
                            onChange={(e) => handleSingleSketchDraftChange('fijoSup', e.target.value)}
                            style={{ minHeight: '34px', padding: '4px 8px', fontSize: '12.5px' }}
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="sketch-edit-fijo-inf"
                            style={{
                              marginTop: 0,
                              marginBottom: '3px',
                              fontSize: '11px',
                              fontWeight: 700,
                              color: isLightMode ? '#334155' : '#cbd5e1',
                            }}
                          >
                            Fijo Inferior ({singleSketchUnit})
                          </label>
                          <input
                            id="sketch-edit-fijo-inf"
                            type="text"
                            inputMode="decimal"
                            placeholder="0 (opcional)"
                            value={singleSketchDraft.fijoInf}
                            onChange={(e) => handleSingleSketchDraftChange('fijoInf', e.target.value)}
                            style={{ minHeight: '34px', padding: '4px 8px', fontSize: '12.5px' }}
                          />
                        </div>
                      </div>

                      {!singleValidation.valid && singleValidation.error && (
                        <div
                          role="alert"
                          style={{
                            marginTop: '6px',
                            padding: '6px 8px',
                            borderRadius: '8px',
                            background: isLightMode ? '#fef2f2' : 'rgba(153, 27, 27, 0.35)',
                            border: isLightMode ? '1px solid #dc2626' : '1px solid rgba(248, 113, 113, 0.65)',
                            color: isLightMode ? '#991b1b' : '#fecaca',
                            fontSize: '11px',
                            fontWeight: 700,
                          }}
                        >
                          ⚠️ {singleValidation.error}
                        </div>
                      )}
                    </div>

                    {sketchResult.anchoCm && sketchResult.altoCm && (
                      <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'center' }}>
                        <DigitalWindowDrawingSvg
                          anchoCm={sketchResult.anchoCm}
                          altoCm={sketchResult.altoCm}
                          unit={singleSketchUnit}
                          hojas={sketchResult.hojasDistribucion}
                          tipo={sketchResult.tipo}
                          fijoSuperior={sketchResult.fijoSuperior}
                          fijoInferior={sketchResult.fijoInferior}
                          hojasDetalle={sketchResult.hojasDetalle}
                          selected
                        />
                      </div>
                    )}

                    <div
                      style={{
                        marginTop: '8px',
                        fontSize: '11.5px',
                        color: isLightMode ? '#065f46' : '#d1fae5',
                        lineHeight: 1.4,
                      }}
                    >
                      Verifica o ajusta las medidas arriba y pulsa{' '}
                      <strong style={{ color: isLightMode ? '#0f172a' : '#fff' }}>
                        ＋ Agregar más medidas
                      </strong>{' '}
                      para enviar a cortes o cotización.
                    </div>
                  </div>
                  );
                })()}

                {multiSketchItems.length > 0 && !sketchScanning && (
                  <MultiSketchReviewCard
                    items={multiSketchItems}
                    onChangeDisposition={handleMultiSketchDispositionChange}
                    onChangeLocation={handleMultiSketchLocationChange}
                    onChangeDimensions={handleMultiSketchDimensionsChange}
                    onChangeFijo={handleMultiSketchFijoChange}
                    onRemoveItem={handleMultiSketchRemove}
                    onAddAll={handleMultiSketchAddAll}
                    onDismiss={() => {
                      setMultiSketchItems([]);
                      setSketchError(null);
                    }}
                  />
                )}
              </div>
            </CollapsibleAccordion>

            {/* ACORDEÓN 2: Nueva Medida (Captura Manual — abierto por defecto) */}
            <CollapsibleAccordion
              id="acc-lev-manual"
              title={form.editId ? '✏️ Editando Medida (Captura Manual)' : '➕ Nueva Medida (Captura Manual)'}
              summary={!accManualOpen ? 'Captura tipo, ancho, alto y acabado' : undefined}
              open={accManualOpen}
              onToggle={() => setAccManualOpen((prev) => !prev)}
              tone={isLightMode ? 'light' : 'dark'}
              className="card !p-0"
            >
              <label htmlFor="lv-tipo">Tipo</label>
              <select
                id="lv-tipo"
                value={form.tipo}
                onChange={(e) => {
                  const nextTipo = e.target.value;
                  const isMosqAbatible = nextTipo === 'Mosquitero abatible';
                  const isAbatProy = nextTipo === 'Ventana Abatible / Proyección';
                  const isFija = nextTipo === 'Ventana Fija';
                  const isPuertaTipo = nextTipo === 'Puerta' || isMosqAbatible;
                  setForm((prev) => ({
                    ...prev,
                    tipo: nextTipo,
                    lineaPerfil: prev.editId
                      ? prev.lineaPerfil
                      : getDefaultLineaPerfilForTipo(nextTipo),
                    hojas: prev.editId
                      ? prev.hojas
                      : isAbatProy
                        ? 'P'
                        : isFija
                          ? 'O'
                          : isPuertaTipo
                            ? 'AI'
                            : !prev.hojas || ['O', 'P', 'O-P', 'AI', 'AD', 'AI-AD'].includes(prev.hojas)
                              ? 'O-X'
                              : prev.hojas,
                    colorVidrio: isMosqAbatible
                      ? SIN_VIDRIO_LEV_LABEL
                      : prev.colorVidrio.toLowerCase().includes('sin vidrio')
                        ? DEFAULT_LEV_COLOR_VIDRIO
                        : prev.colorVidrio,
                    mosquitero: isMosqAbatible ? 'Mosquitero abatible' : prev.mosquitero,
                  }));
                }}
              >
                {LEV_TIPOS.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>

              <label htmlFor="lv-area">Ubicación / área (opcional)</label>
              <input
                id="lv-area"
                type="text"
                value={form.area}
                onChange={(e) => setForm((prev) => ({ ...prev, area: e.target.value }))}
                placeholder="Ej. Sala, Baño"
              />

              <label>Medidas y unidad</label>
              {(() => {
                const aCmNow = cmFromUnit(form.ancho, form.u);
                const hCmNow = cmFromUnit(form.alto, form.u);
                const aHardOut = aCmNow > 0 && (aCmNow < LEV_MIN_CM || aCmNow > LEV_MAX_CM);
                const hHardOut = hCmNow > 0 && (hCmNow < LEV_MIN_CM || hCmNow > LEV_MAX_CM);
                const aOverMax = aCmNow > LEV_MAX_CM;
                const hOverMax = hCmNow > LEV_MAX_CM;
                const activeLinea =
                  form.lineaPerfil === 'Otra' && customLineaText.trim()
                    ? customLineaText.trim()
                    : form.lineaPerfil;
                const lineWarn = evaluateLevantamientoLineLimits(
                  aCmNow,
                  hCmNow,
                  activeLinea,
                  form.tipo
                );
                const showOrangeLineWarning =
                  !aOverMax && !hOverMax && lineWarn.hasWarning && Boolean(lineWarn.message);
                const anchoWarnStyle: React.CSSProperties | undefined = aOverMax
                  ? { borderColor: 'rgba(248, 113, 113, 0.9)', boxShadow: '0 0 0 1px rgba(248, 113, 113, 0.35)' }
                  : lineWarn.anchoExceeded || lineWarn.anchoBelowMin
                    ? { borderColor: 'rgba(251, 146, 60, 0.9)', boxShadow: '0 0 0 1px rgba(251, 146, 60, 0.32)' }
                    : aHardOut
                      ? { borderColor: 'rgba(248, 113, 113, 0.9)', boxShadow: '0 0 0 1px rgba(248, 113, 113, 0.35)' }
                      : undefined;
                const altoWarnStyle: React.CSSProperties | undefined = hOverMax
                  ? { borderColor: 'rgba(248, 113, 113, 0.9)', boxShadow: '0 0 0 1px rgba(248, 113, 113, 0.35)' }
                  : lineWarn.altoExceeded || lineWarn.altoBelowMin
                    ? { borderColor: 'rgba(251, 146, 60, 0.9)', boxShadow: '0 0 0 1px rgba(251, 146, 60, 0.32)' }
                    : hHardOut
                      ? { borderColor: 'rgba(248, 113, 113, 0.9)', boxShadow: '0 0 0 1px rgba(248, 113, 113, 0.35)' }
                      : undefined;

                return (
                  <>
                    <div className="row">
                      <input
                        ref={anchoInputRef}
                        id="lv-an"
                        type="text"
                        inputMode="decimal"
                        aria-invalid={aHardOut || lineWarn.anchoExceeded || lineWarn.anchoBelowMin}
                        aria-describedby={showOrangeLineWarning ? 'lv-line-limit-warning' : undefined}
                        style={anchoWarnStyle}
                        value={form.ancho}
                        onChange={(e) => {
                          setForm((prev) => ({ ...prev, ancho: e.target.value }));
                          if (localError) setLocalError(null);
                        }}
                        placeholder={
                          form.u === 'm' ? 'Ancho (m)' : form.u === 'mm' ? 'Ancho (mm)' : 'Ancho (cm)'
                        }
                      />
                      <input
                        ref={altoInputRef}
                        id="lv-al"
                        type="text"
                        inputMode="decimal"
                        aria-invalid={hHardOut || lineWarn.altoExceeded || lineWarn.altoBelowMin}
                        aria-describedby={showOrangeLineWarning ? 'lv-line-limit-warning' : undefined}
                        style={altoWarnStyle}
                        value={form.alto}
                        onChange={(e) => {
                          setForm((prev) => ({ ...prev, alto: e.target.value }));
                          if (localError) setLocalError(null);
                        }}
                        placeholder={
                          form.u === 'm' ? 'Alto (m)' : form.u === 'mm' ? 'Alto (mm)' : 'Alto (cm)'
                        }
                      />
                      <div className="seg" role="group" aria-label="Unidad de medida en captura manual">
                        {SKETCH_EDIT_UNITS.map(({ id, label }) => (
                          <button
                            key={id}
                            id={`lv-unit-${id}`}
                            data-testid={`btn-lv-unit-${id}`}
                            type="button"
                            aria-pressed={form.u === id}
                            className={form.u === id ? 'on' : ''}
                            onClick={() => handleFormUnitChange(id)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {form.u !== 'cm' && (aCmNow > 0 || hCmNow > 0) && (
                      <div
                        id="lv-unit-cm-preview"
                        style={{
                          marginTop: '4px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          color: isLightMode ? '#0369a1' : '#7dd3fc',
                        }}
                      >
                        Equivalencia interna: {aCmNow > 0 ? `${formatMedida(aCmNow)} cm` : '—'} ×{' '}
                        {hCmNow > 0 ? `${formatMedida(hCmNow)} cm` : '—'}
                      </div>
                    )}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                        gap: '8px',
                        marginTop: '8px',
                      }}
                    >
                      <div>
                        <label
                          htmlFor="lv-fijo-sup"
                          style={{ marginTop: 0, fontSize: '11.5px', fontWeight: 700 }}
                        >
                          Fijo Superior ({form.u}) — opcional
                        </label>
                        <input
                          id="lv-fijo-sup"
                          type="text"
                          inputMode="decimal"
                          value={form.fijoSupInput}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const cmVal = cmFromUnit(raw, form.u);
                            setForm((prev) => ({
                              ...prev,
                              fijoSupInput: raw,
                              fijoSuperior:
                                cmVal > 0
                                  ? {
                                      activo: true,
                                      alto: cmVal,
                                      divisiones: prev.fijoSuperior?.divisiones || 1,
                                    }
                                  : undefined,
                            }));
                            if (localError) setLocalError(null);
                          }}
                          placeholder={form.u === 'm' ? 'Ej. 0.45' : form.u === 'mm' ? 'Ej. 450' : 'Ej. 45'}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="lv-fijo-inf"
                          style={{ marginTop: 0, fontSize: '11.5px', fontWeight: 700 }}
                        >
                          Fijo Inferior ({form.u}) — opcional
                        </label>
                        <input
                          id="lv-fijo-inf"
                          type="text"
                          inputMode="decimal"
                          value={form.fijoInfInput}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const cmVal = cmFromUnit(raw, form.u);
                            setForm((prev) => ({
                              ...prev,
                              fijoInfInput: raw,
                              fijoInferior:
                                cmVal > 0
                                  ? {
                                      activo: true,
                                      alto: cmVal,
                                      divisiones: prev.fijoInferior?.divisiones || 1,
                                    }
                                  : undefined,
                            }));
                            if (localError) setLocalError(null);
                          }}
                          placeholder={form.u === 'm' ? 'Ej. 0.40' : form.u === 'mm' ? 'Ej. 400' : 'Ej. 40'}
                        />
                      </div>
                    </div>
                    {showOrangeLineWarning && (
                      <div
                        id="lv-line-limit-warning"
                        data-linea-id={lineWarn.lineaId}
                        role="status"
                        aria-live="polite"
                        style={{
                          marginTop: '6px',
                          padding: '8px 11px',
                          borderRadius: '10px',
                          background: isLightMode ? '#fff7ed' : 'rgba(234, 88, 12, 0.14)',
                          border: isLightMode ? '1px solid #ea580c' : '1px solid rgba(251, 146, 60, 0.58)',
                          color: isLightMode ? '#9a3412' : '#fdba74',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          lineHeight: 1.38,
                        }}
                      >
                        ⚠️ Aviso de tolerancias ({lineWarn.limits.lineaLabel}) · {lineWarn.message}
                      </div>
                    )}
                  </>
                );
              })()}

              <label htmlFor="lv-hojas">
                Hojas / Distribución (X corrediza · O fija · P proyección · AI/AD abatible)
              </label>
              <input
                id="lv-hojas"
                type="text"
                value={form.hojas}
                onChange={(e) => setForm((prev) => ({ ...prev, hojas: e.target.value.toUpperCase() }))}
                placeholder={
                  form.tipo === 'Ventana Abatible / Proyección'
                    ? 'Ej. P, O-P, AI, AD, AI-AD'
                    : 'Ej. O-X, X-O, O-X-O, X-X, P, AI-AD'
                }
              />
              {(() => {
                const isAbatProySelected = form.tipo === 'Ventana Abatible / Proyección';
                const abatProyOpts = [
                  { code: 'P', tip: 'Proyección (1 hoja)' },
                  { code: 'O-P', tip: 'Fijo + Proyección' },
                  { code: 'AI', tip: 'Abatible Izquierda' },
                  { code: 'AD', tip: 'Abatible Derecha' },
                  { code: 'AI-AD', tip: 'Doble Abatible (Izq. + Der.)' },
                ];
                const slidingOpts = [
                  { code: 'O-X', tip: 'Fijo + Corrediza' },
                  { code: 'X-O', tip: 'Corrediza + Fijo' },
                  { code: 'O-X-O', tip: 'Fijo + Corrediza + Fijo' },
                  { code: 'X-X', tip: 'Dos Corredizas' },
                  { code: 'O', tip: 'Fija (1 módulo)' },
                ];
                const orderedOpts = isAbatProySelected
                  ? [...abatProyOpts, ...slidingOpts]
                  : [...slidingOpts, ...abatProyOpts];

                return (
                  <div
                    id="lv-hojas-quick-options"
                    data-primary-group={isAbatProySelected ? 'abatible-proyeccion' : 'corrediza'}
                    style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px', marginBottom: '4px' }}
                  >
                    {orderedOpts.map(({ code, tip }) => {
                      const active = form.hojas.trim().toUpperCase() === code;
                      const isPrimaryForCurrentTipo = isAbatProySelected
                        ? abatProyOpts.some((o) => o.code === code)
                        : slidingOpts.some((o) => o.code === code);
                      return (
                        <button
                          key={code}
                          type="button"
                          title={tip}
                          data-hojas-opt={code}
                          aria-pressed={active}
                          style={{
                            width: 'auto',
                            minWidth: '46px',
                            padding: '5px 11px',
                            fontSize: '12px',
                            fontWeight: 800,
                            minHeight: '30px',
                            borderRadius: '8px',
                            border: active
                              ? '1px solid #2563EB'
                              : isLightMode
                                ? isPrimaryForCurrentTipo
                                  ? '1px solid #94A3B8'
                                  : '1px solid #CBD5E1'
                                : isPrimaryForCurrentTipo
                                  ? '1px solid #475569'
                                  : '1px solid #2B3544',
                            background: active
                              ? '#1D4ED8'
                              : isLightMode
                                ? isPrimaryForCurrentTipo
                                  ? '#F1F5F9'
                                  : '#F8FAFC'
                                : isPrimaryForCurrentTipo
                                  ? '#222936'
                                  : '#171D27',
                            color: active
                              ? '#FFFFFF'
                              : isLightMode
                                ? isPrimaryForCurrentTipo
                                  ? '#0F172A'
                                  : '#334155'
                                : isPrimaryForCurrentTipo
                                  ? '#E2E8F0'
                                  : '#94A3B8',
                            cursor: 'pointer',
                            flex: '0 0 auto',
                          }}
                          onClick={() => setForm((prev) => ({ ...prev, hojas: code }))}
                        >
                          {code}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
              {(() => {
                const aCm = cmFromUnit(form.ancho, form.u);
                const hCm = cmFromUnit(form.alto, form.u);
                const aOut = aCm > 0 && (aCm < LEV_MIN_CM || aCm > LEV_MAX_CM);
                const hOut = hCm > 0 && (hCm < LEV_MIN_CM || hCm > LEV_MAX_CM);
                if (aOut || hOut) {
                  return (
                    <div
                      id="lv-range-alert"
                      role="alert"
                      style={{
                        marginTop: '8px',
                        padding: '10px 12px',
                        borderRadius: '12px',
                        background: isLightMode ? '#fef2f2' : 'rgba(153, 27, 27, 0.25)',
                        border: isLightMode ? '1.5px solid #dc2626' : '1.5px solid rgba(248, 113, 113, 0.75)',
                        color: isLightMode ? '#991b1b' : '#fecaca',
                        fontSize: '12.5px',
                        fontWeight: 800,
                        lineHeight: 1.35,
                      }}
                    >
                      ⚠️ Error de rango: las medidas deben estar entre {LEV_MIN_CM} cm y {LEV_MAX_CM.toLocaleString('es-MX')} cm (12 m) — cálculo bloqueado hasta corregir ancho/alto.
                    </div>
                  );
                }
                return (
                  <div className="pv" id="lv-pv">
                    {previewText}
                  </div>
                );
              })()}

              <label>Cantidad</label>
              <div className="qty">
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, cant: Math.max(1, prev.cant - 1) }))
                  }
                >
                  −
                </button>
                <b id="lv-q">{form.cant}</b>
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, cant: prev.cant + 1 }))}
                >
                  +
                </button>
              </div>

              {/* Acordeón colapsable de Especificaciones (colapsa/expande TODO el bloque completo) */}
              <div
                id="acc-lev-especificaciones"
                data-open={accEspecificacionesOpen ? 'true' : 'false'}
                style={{
                  marginTop: '10px',
                  borderRadius: '14px',
                  border: isLightMode ? '1px solid #cbd5e1' : '1px solid #2A364B',
                  background: isLightMode ? '#f8fafc' : '#111827',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  id="btn-acc-lev-especificaciones"
                  aria-expanded={accEspecificacionesOpen}
                  aria-controls="acc-lev-especificaciones-body"
                  onClick={() => setAccEspecificacionesOpen((prev) => !prev)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '11px 13px',
                    background: 'transparent',
                    border: 0,
                    textAlign: 'left',
                    cursor: 'pointer',
                    color: isLightMode ? '#0f172a' : '#F8FAFC',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: '13px',
                        fontWeight: 800,
                        color: isLightMode ? '#0f172a' : '#E2E8F0',
                        lineHeight: 1.25,
                      }}
                    >
                      ⚙️ Especificaciones (Línea · Color · Vidrio · Mosquitero)
                    </div>
                    <div
                      id="lev-especificaciones-summary"
                      style={{
                        marginTop: '3px',
                        fontSize: '11.5px',
                        fontWeight: 700,
                        color: isLightMode ? '#0369a1' : '#7DD3FC',
                        lineHeight: 1.3,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {[
                        form.marcaPerfil !== UNIVERSAL_BRAND_ID
                          ? getBrandDisplayLabel(form.marcaPerfil, brandOptions)
                          : null,
                        form.lineaPerfil,
                        form.colorAluminio,
                        form.colorVidrio,
                        form.mosquitero,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    style={{
                      fontSize: '12px',
                      fontWeight: 800,
                      color: isLightMode ? '#334155' : '#94A3B8',
                      flexShrink: 0,
                      transform: accEspecificacionesOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                      transition: 'transform 160ms ease',
                    }}
                  >
                    ▼
                  </span>
                </button>

                {accEspecificacionesOpen && (
                  <div
                    id="acc-lev-especificaciones-body"
                    style={{
                      borderTop: isLightMode ? '1px solid #cbd5e1' : '1px solid #1E293B',
                    }}
                  >
                    {/* Selector rápido de Marca / Extrusor + Línea + Catálogo + Sub-acordeones compactos de Colores */}
                    <div
                      id="lev-marca-linea-quick-panel"
                      style={{
                        padding: '10px 12px 12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <label htmlFor="lv-marca-select" style={{ margin: 0 }}>
                            Marca / Extrusor
                          </label>
                          <select
                            id="lv-marca-select"
                            value={form.marcaPerfil}
                            onChange={(e) => handleSelectMarcaLevantamiento(e.target.value)}
                            aria-label="Seleccionar Marca o Extrusor"
                            style={{
                              minHeight: '34px',
                              padding: '4px 10px',
                              borderRadius: '10px',
                              border: isLightMode ? '1px solid #0284c7' : '1px solid #38BDF8',
                              background: isLightMode ? '#ffffff' : '#0F172A',
                              color: isLightMode ? '#0f172a' : '#F8FAFC',
                              fontSize: '12px',
                              fontWeight: 800,
                            }}
                          >
                            {brandOptions.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="lev-chip-group" role="group" aria-label="Marca o Extrusor">
                          {brandOptions.map((brand) => {
                            const active = form.marcaPerfil === brand.id;
                            return (
                              <button
                                key={brand.id}
                                type="button"
                                id={`lv-brand-chip-${brand.id}`}
                                className={`lev-chip${active ? ' on' : ''}`}
                                aria-pressed={active}
                                onClick={() => handleSelectMarcaLevantamiento(brand.id)}
                              >
                                {brand.shortLabel}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label style={{ marginTop: 0 }}>
                          Línea y Serie ({getBrandDisplayLabel(form.marcaPerfil, brandOptions)})
                        </label>
                        <div className="lev-chip-group" role="group" aria-label="Línea de perfil por marca">
                          {brandLineaOpts.map((opt) => {
                            const active = form.lineaPerfil === opt.label;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                className={`lev-chip${active ? ' on' : ''}`}
                                aria-pressed={active}
                                onClick={() => {
                                  setForm((prev) => ({ ...prev, lineaPerfil: opt.label }));
                                  if (opt.id === 'otra') {
                                    setAccEspecificacionesOpen(true);
                                    setShowMexicoLines(true);
                                  }
                                }}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <BrandCatalogPreviewStrip
                        brandId={form.marcaPerfil}
                        lineaOrLabel={form.lineaPerfil}
                        tipoPieza={form.tipo}
                        selectedKeys={form.piezasCatalogoSeleccionadas.map((x) => x.clave)}
                        onToggleSelectItem={handleTogglePreviewCatalogItem}
                        tone={isLightMode ? 'light' : 'dark'}
                        idPrefix="lev-brand-preview"
                        selectActionLabel="Seleccionar para esta pieza"
                      />

                      {form.piezasCatalogoSeleccionadas.length > 0 && (
                        <div
                          id="lev-selected-catalog-chips"
                          style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}
                        >
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 800,
                              color: isLightMode ? '#047857' : '#6EE7B7',
                            }}
                          >
                            Seleccionados ({form.piezasCatalogoSeleccionadas.length}):
                          </span>
                          {form.piezasCatalogoSeleccionadas.map((sel) => (
                            <button
                              key={`${sel.kind}-${sel.clave}`}
                              type="button"
                              data-brand-preview-btn="true"
                              onClick={() =>
                                handleTogglePreviewCatalogItem({
                                  id: sel.clave,
                                  clave: sel.clave,
                                  nombre: sel.nombre,
                                  marca: sel.marca,
                                  kind: sel.kind,
                                  roleLabel: sel.roleLabel || '',
                                })
                              }
                              title="Toca para quitar de esta pieza"
                              style={{
                                fontSize: '11px',
                                fontWeight: 700,
                                padding: '3px 8px',
                                borderRadius: '8px',
                                border: isLightMode
                                  ? '1px solid #059669'
                                  : '1px solid rgba(52,211,153,0.55)',
                                background: isLightMode ? '#d1fae5' : 'rgba(16,185,129,0.16)',
                                color: isLightMode ? '#064e3b' : '#D1FAE5',
                                cursor: 'pointer',
                              }}
                            >
                              ✓ {sel.clave} · {sel.nombre} ×
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Sub-acordeones plegables compactos (cerrados por defecto): Color de Perfil y Color de Vidrio */}
                      <div
                        id="lv-quick-color-vidrio-box"
                        style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '2px' }}
                      >
                        {(() => {
                          const currentPerfilNorm = normalizeLevColorAluminioLabel(form.colorAluminio);
                          const activePerfilOpt = LEV_COLOR_ALUMINIO_OPTS.find(
                            (o) => o.label === currentPerfilNorm
                          );
                          const currentPerfilDisplay = form.colorAluminio || DEFAULT_LEV_COLOR_ALUMINIO;
                          return (
                            <div
                              id="subacc-color-perfil"
                              data-open={subAccColorPerfilOpen ? 'true' : 'false'}
                              style={{
                                borderRadius: '11px',
                                border: isLightMode ? '1px solid #cbd5e1' : '1px solid #26354d',
                                background: isLightMode ? '#ffffff' : '#0f172a',
                                overflow: 'hidden',
                              }}
                            >
                              <button
                                type="button"
                                id="btn-subacc-color-perfil"
                                aria-expanded={subAccColorPerfilOpen}
                                onClick={() => setSubAccColorPerfilOpen((prev) => !prev)}
                                style={{
                                  width: '100%',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '8px',
                                  padding: '9px 11px',
                                  background: 'transparent',
                                  border: 0,
                                  textAlign: 'left',
                                  cursor: 'pointer',
                                  color: isLightMode ? '#0f172a' : '#f8fafc',
                                }}
                              >
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '7px',
                                    minWidth: 0,
                                    fontSize: '12px',
                                    fontWeight: 700,
                                  }}
                                >
                                  {activePerfilOpt?.hex && (
                                    <span
                                      className="lev-swatch"
                                      style={{ backgroundColor: activePerfilOpt.hex, flexShrink: 0 }}
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span style={{ color: isLightMode ? '#475569' : '#94a3b8' }}>
                                    Color de Perfil:
                                  </span>
                                  <strong
                                    style={{
                                      color: isLightMode ? '#0f172a' : '#f8fafc',
                                      fontWeight: 800,
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {currentPerfilDisplay}
                                  </strong>
                                </span>
                                <span
                                  aria-hidden="true"
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    color: isLightMode ? '#334155' : '#94a3b8',
                                    flexShrink: 0,
                                    transform: subAccColorPerfilOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                                    transition: 'transform 150ms ease',
                                  }}
                                >
                                  ▼
                                </span>
                              </button>

                              {subAccColorPerfilOpen && (
                                <div
                                  id="subacc-color-perfil-body"
                                  style={{
                                    padding: '8px 10px 10px',
                                    borderTop: isLightMode ? '1px solid #e2e8f0' : '1px solid #1e293b',
                                  }}
                                >
                                  <div className="lev-chip-group" role="group" aria-label="Color de Perfil / Aluminio">
                                    {LEV_COLOR_ALUMINIO_OPTS.map((opt) => {
                                      const isKnown = LEV_COLOR_ALUMINIO_OPTS.some(
                                        (o) => o.label === currentPerfilNorm
                                      );
                                      const active =
                                        opt.id === 'otro'
                                          ? currentPerfilNorm === 'Otro' || !isKnown
                                          : currentPerfilNorm === opt.label;
                                      return (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          id={`lv-color-perfil-${opt.id}`}
                                          className={`lev-chip${active ? ' on' : ''}`}
                                          aria-pressed={active}
                                          onClick={() =>
                                            setForm((prev) => ({ ...prev, colorAluminio: opt.label }))
                                          }
                                        >
                                          {opt.hex && (
                                            <span
                                              className="lev-swatch"
                                              style={{ backgroundColor: opt.hex }}
                                              aria-hidden="true"
                                            />
                                          )}
                                          <span>{opt.label}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                  {(form.colorAluminio === 'Otro' ||
                                    !LEV_COLOR_ALUMINIO_OPTS.some(
                                      (o) => o.label === normalizeLevColorAluminioLabel(form.colorAluminio)
                                    )) && (
                                    <input
                                      id="lv-custom-color-aluminio"
                                      type="text"
                                      value={form.colorAluminio === 'Otro' ? '' : form.colorAluminio}
                                      onChange={(e) =>
                                        setForm((prev) => ({
                                          ...prev,
                                          colorAluminio: e.target.value.trim() ? e.target.value : 'Otro',
                                        }))
                                      }
                                      placeholder="Especifica otro acabado/color (ej. Gris Europa, Duránodik)..."
                                      style={{ marginTop: '6px' }}
                                    />
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {(() => {
                          const currentVidrioNorm = normalizeLevColorVidrioLabel(form.colorVidrio);
                          const activeVidrioOpt = LEV_COLOR_VIDRIO_OPTS.find(
                            (o) => o.label === currentVidrioNorm
                          );
                          return (
                            <div
                              id="subacc-color-vidrio"
                              data-open={subAccColorVidrioOpen ? 'true' : 'false'}
                              style={{
                                borderRadius: '11px',
                                border: isLightMode ? '1px solid #cbd5e1' : '1px solid #26354d',
                                background: isLightMode ? '#ffffff' : '#0f172a',
                                overflow: 'hidden',
                              }}
                            >
                              <button
                                type="button"
                                id="btn-subacc-color-vidrio"
                                aria-expanded={subAccColorVidrioOpen}
                                onClick={() => setSubAccColorVidrioOpen((prev) => !prev)}
                                style={{
                                  width: '100%',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '8px',
                                  padding: '9px 11px',
                                  background: 'transparent',
                                  border: 0,
                                  textAlign: 'left',
                                  cursor: 'pointer',
                                  color: isLightMode ? '#0f172a' : '#f8fafc',
                                }}
                              >
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '7px',
                                    minWidth: 0,
                                    fontSize: '12px',
                                    fontWeight: 700,
                                  }}
                                >
                                  {activeVidrioOpt?.hex && (
                                    <span
                                      className="lev-swatch"
                                      style={{ backgroundColor: activeVidrioOpt.hex, flexShrink: 0 }}
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span style={{ color: isLightMode ? '#475569' : '#94a3b8' }}>
                                    Color de Vidrio:
                                  </span>
                                  <strong
                                    style={{
                                      color: isLightMode ? '#0f172a' : '#f8fafc',
                                      fontWeight: 800,
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {currentVidrioNorm}
                                  </strong>
                                </span>
                                <span
                                  aria-hidden="true"
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    color: isLightMode ? '#334155' : '#94a3b8',
                                    flexShrink: 0,
                                    transform: subAccColorVidrioOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                                    transition: 'transform 150ms ease',
                                  }}
                                >
                                  ▼
                                </span>
                              </button>

                              {subAccColorVidrioOpen && (
                                <div
                                  id="subacc-color-vidrio-body"
                                  style={{
                                    padding: '8px 10px 10px',
                                    borderTop: isLightMode ? '1px solid #e2e8f0' : '1px solid #1e293b',
                                  }}
                                >
                                  <div className="lev-chip-group" role="group" aria-label="Color / Tipo de Vidrio">
                                    {LEV_COLOR_VIDRIO_OPTS.map((opt) => {
                                      const active = currentVidrioNorm === opt.label;
                                      return (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          id={`lv-color-vidrio-${opt.id}`}
                                          className={`lev-chip${active ? ' on' : ''}`}
                                          aria-pressed={active}
                                          onClick={() =>
                                            setForm((prev) => ({ ...prev, colorVidrio: opt.label }))
                                          }
                                        >
                                          {opt.hex && (
                                            <span
                                              className="lev-swatch"
                                              style={{ backgroundColor: opt.hex }}
                                              aria-hidden="true"
                                            />
                                          )}
                                          <span>{opt.label}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <div
                      style={{
                        padding: '4px 12px 12px',
                        borderTop: isLightMode ? '1px solid #e2e8f0' : '1px solid #1E293B',
                      }}
                    >
                      <label>Más opciones de línea (México: Nacional, Española, Europea, Estructural)</label>
                      <div className="lev-chip-group" role="group" aria-label="Línea de perfil">
                        {LEV_LINEA_PERFIL_OPTS.map((opt) => {
                          const active = form.lineaPerfil === opt.label;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              className={`lev-chip${active ? ' on' : ''}`}
                              aria-pressed={active}
                              onClick={() => {
                                setForm((prev) => ({ ...prev, lineaPerfil: opt.label }));
                                if (opt.id === 'otra') setShowMexicoLines(true);
                              }}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          id="lv-btn-mexico-lines"
                          className={`lev-chip${showMexicoLines ? ' on' : ''}`}
                          aria-expanded={showMexicoLines}
                          onClick={() => setShowMexicoLines((prev) => !prev)}
                        >
                          {showMexicoLines ? '▲ Ocultar líneas MX' : '🇲🇽 Más líneas MX'}
                        </button>
                      </div>

                      {form.lineaPerfil &&
                        !LEV_LINEA_PERFIL_OPTS.some((o) => o.label === form.lineaPerfil) && (
                          <div
                            style={{
                              marginTop: '6px',
                              fontSize: '12px',
                              fontWeight: 700,
                              color: isLightMode ? '#0369a1' : '#38bdf8',
                            }}
                          >
                            Línea seleccionada: {form.lineaPerfil}
                          </div>
                        )}

                      {showMexicoLines && (
                        <div
                          id="lv-mexico-lines-panel"
                          style={{
                            marginTop: '8px',
                            padding: '10px',
                            borderRadius: '12px',
                            background: isLightMode ? '#ffffff' : '#161B22',
                            border: isLightMode ? '1px solid #cbd5e1' : '1px solid #2A3241',
                          }}
                        >
                          <div className="lev-chip-group" style={{ marginBottom: '8px' }}>
                            {MEXICO_ALUMINUM_CATEGORIES.map((cat) => (
                              <button
                                key={cat.id}
                                type="button"
                                className={`lev-chip${mexicoLineCat === cat.id ? ' on' : ''}`}
                                onClick={() => setMexicoLineCat(cat.id)}
                              >
                                {cat.id === 'nacional'
                                  ? 'Nacional (90°)'
                                  : cat.id === 'espanola'
                                    ? 'Española (45°)'
                                    : cat.id === 'europea'
                                      ? 'Europea (45°)'
                                      : 'Estructural / Ind.'}
                              </button>
                            ))}
                          </div>
                          <div className="lev-chip-group">
                            {MEXICO_ALUMINUM_SYSTEMS.filter((s) => s.categoria === mexicoLineCat).map((sys) => {
                              const active = form.lineaPerfil === sys.quickLabel;
                              return (
                                <button
                                  key={sys.id}
                                  type="button"
                                  className={`lev-chip${active ? ' on' : ''}`}
                                  title={`${sys.nombre} · ${sys.tipoCorte} · ${sys.cristalRecomendado}`}
                                  onClick={() => {
                                    setForm((prev) => ({ ...prev, lineaPerfil: sys.quickLabel }));
                                    setCustomLineaText('');
                                  }}
                                >
                                  {sys.quickLabel}
                                </button>
                              );
                            })}
                          </div>
                          <input
                            id="lv-custom-linea"
                            type="text"
                            value={customLineaText}
                            onChange={(e) => {
                              setCustomLineaText(e.target.value);
                              if (e.target.value.trim()) {
                                setForm((prev) => ({ ...prev, lineaPerfil: e.target.value.trim() }));
                              }
                            }}
                            placeholder="O escribe otra línea/serie (ej. Española 4600, Eurovent 100 mm, PTR 2x1)..."
                            style={{ marginTop: '8px' }}
                          />
                        </div>
                      )}

                      <label>Mosquitero</label>
                      <div className="lev-chip-group" role="group" aria-label="Mosquitero">
                        {LEV_MOSQUITERO_OPTS.map((opt) => {
                          const active = form.mosquitero === opt.label;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              className={`lev-chip${active ? ' on' : ''}`}
                              aria-pressed={active}
                              onClick={() => setForm((prev) => ({ ...prev, mosquitero: opt.label }))}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <label htmlFor="lv-nt">Notas (detalle adicional)</label>
              <textarea
                id="lv-nt"
                rows={2}
                value={form.notas}
                onChange={(e) => setForm((prev) => ({ ...prev, notas: e.target.value }))}
                placeholder="Ej. Detalle de instalación, jaladera, zoclo especial..."
              />

              <label>Foto de referencia (opcional)</label>
              <div className="row" style={{ alignItems: 'center' }}>
                <input
                  id="lv-ft"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePhotoUpload(f);
                  }}
                />
                <button
                  type="button"
                  className="gh"
                  onClick={() => document.getElementById('lv-ft')?.click()}
                >
                  {form.foto ? '📷 Cambiar foto' : '📷 Tomar / subir foto'}
                </button>
                {form.foto && (
                  <>
                    <img
                      className="th"
                      src={form.foto}
                      alt="Foto de pieza"
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        setViewerFoto(form.foto);
                        pushView('foto');
                      }}
                    />
                    <button
                      type="button"
                      className="dg"
                      style={{ flex: '0 0 auto' }}
                      onClick={() => setForm((prev) => ({ ...prev, foto: '' }))}
                    >
                      ✕
                    </button>
                  </>
                )}
              </div>

              {localError && (
                <div
                  id="lv-missing-alert"
                  role="alert"
                  style={{
                    marginTop: '10px',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: isLightMode ? '#fef2f2' : 'rgba(185, 28, 28, 0.22)',
                    border: isLightMode ? '1px solid #dc2626' : '1px solid rgba(248, 113, 113, 0.65)',
                    color: isLightMode ? '#991b1b' : '#fecaca',
                    fontSize: '13px',
                    fontWeight: 700,
                    lineHeight: 1.4,
                  }}
                >
                  ⚠️ {localError}
                </div>
              )}

              {(() => {
                const prevAncho = cmFromUnit(form.ancho, form.u);
                const prevAlto = cmFromUnit(form.alto, form.u);
                if (!prevAncho || !prevAlto || prevAncho <= 0 || prevAlto <= 0) return null;
                return (
                  <div
                    style={{
                      marginTop: '10px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <small style={{ color: isLightMode ? '#0369a1' : '#7dd3fc', fontSize: '11px', fontWeight: 700 }}>
                      Vista previa del plano digitalizado
                    </small>
                    <DigitalWindowDrawingSvg
                      anchoCm={prevAncho}
                      altoCm={prevAlto}
                      unit={form.u}
                      hojas={form.hojas}
                      tipo={form.tipo}
                      fijoSuperior={form.fijoSuperior}
                      fijoInferior={form.fijoInferior}
                      hojasDetalle={
                        form.hojasDetalle &&
                        form.hojasDetalle.length > 0 &&
                        parseLeafTokens(form.hojas).length === form.hojasDetalle.length
                          ? form.hojasDetalle
                          : undefined
                      }
                      selected
                    />
                  </div>
                );
              })()}

              <div className="grid" style={{ marginTop: '12px' }}>
                <button type="button" className="or" id="lv-btn-add" onClick={handleAddOrUpdatePieza}>
                  {form.editId ? '💾 Guardar cambios' : '＋ Agregar más medidas'}
                </button>
                {form.editId && (
                  <button
                    type="button"
                    className="gh"
                    onClick={() => setForm(createEmptyForm(form.u, form.tipo))}
                  >
                    Cancelar edición
                  </button>
                )}
              </div>
            </CollapsibleAccordion>

            {/* ACORDEÓN 3: Piezas del Levantamiento con dibujo digitalizado y selección múltiple */}
            {(() => {
              const allCutSelected =
                draft.piezas.length > 0 &&
                draft.piezas.every((pz) => selectedCutIds.includes(pz.id));
              const selectedPiezasForCut = filterSelectedPiezasForCut(draft.piezas, selectedCutIds);

              // Optimización de tramos 6.10 m calculada ÚNICAMENTE con las piezas marcadas (✓),
              // agrupando con precisión por clave de perfil, línea y color de aluminio.
              const acabadoByPerfil: Partial<Record<PerfilCatalogoId, string>> = {};
              const allCutRows: ModulacionPerfilCorteRow[] = [];
              selectedPiezasForCut.forEach((pz, pzIdx) => {
                const resolved = resolveLineaFromLevantamiento(pz);
                const colorId = resolveColorAluminioFromLevantamiento(pz.colorAluminio);
                const vidrioInfo = resolveVidrioFromLevantamiento(pz.colorVidrio);
                const finish = COLORES_CONFIG[colorId]?.corto || pz.colorAluminio || 'Natural';
                const hojasInfo = resolveHojasFromLevantamiento(
                  pz,
                  resolved.apertura || 'corrediza'
                );
                const qty = Math.max(1, Math.round(Number(pz.cant) || 1));

                if (resolved.serieMod === 'serie-4600' && resolved.modelo === 'win-corrediza') {
                  const calc4600 = calcularModulacionCortes({
                    modeloId: 'win-corrediza',
                    conMosquitero: resolveMosquiteroFromLevantamiento(pz.mosquitero),
                    serieId: 'serie-4600',
                    sublineaId: 'economica-hermetica',
                    anchoCm: pz.anchoCm,
                    altoCm: pz.altoCm,
                  });
                  calc4600.perfiles.forEach((row, rIdx) => {
                    if (!acabadoByPerfil[row.perfilId]) {
                      acabadoByPerfil[row.perfilId] = finish;
                    }
                    const scaledQty = row.cantidad * qty;
                    allCutRows.push({
                      ...row,
                      id: `lev4600__${pz.id}__${pzIdx}__${rIdx}`,
                      nombre: `${row.nombre} · #${pzIdx + 1}`,
                      cantidad: scaledQty,
                      cantidadLabel: `x${scaledQty}`,
                      totalMetros: round2((row.medidaCm * scaledQty) / 100),
                      linea: resolved.linea,
                      color: colorId,
                    });
                  });
                  return;
                }

                const desp = calcularDespiece({
                  linea: resolved.linea,
                  anchoCm: pz.anchoCm,
                  altoCm: pz.altoCm,
                  color: colorId,
                  vidrio: vidrioInfo.vidrio,
                  hojas: hojasInfo.hojas,
                  configuracionHojas: hojasInfo.configuracionHojas,
                  apertura: resolved.apertura || 'corrediza',
                  sentidoPuerta: hojasInfo.sentidoPuerta || 'izq',
                  puertaIntermedio: false,
                  puertaEconomica: false,
                  invertido: false,
                  cantidad: qty,
                  tolerancias: LINEAS_CONFIG[resolved.linea].toleranciasDefault,
                });
                desp.perfiles.forEach((perf: CortePerfil, pIdx: number) => {
                  if (!acabadoByPerfil[perf.perfilId]) {
                    acabadoByPerfil[perf.perfilId] = finish;
                  }
                  const parenCode = String(perf.nombre || '').match(/\(([A-Za-z0-9-]{3,12})\)/)?.[1];
                  const resolvedCodigo =
                    String(perf.codigo || '').trim() || parenCode || perf.perfilId.toUpperCase();
                  const pzasTotal = Math.max(1, Math.round(Number(perf.pzas) || 1));
                  const medidaCm = round2(Math.max(5, Number(perf.medidaCm) || 0));
                  allCutRows.push({
                    id: `lev__${pz.id}__${pzIdx}__${pIdx}`,
                    seccion:
                      perf.perfilId === 'jamba' ||
                      perf.perfilId === 'riel' ||
                      perf.perfilId === 'alumer_7828' ||
                      perf.perfilId === 's4600_marco_4601'
                        ? 'contramarco'
                        : perf.perfilId === 'mosq_marco' || perf.perfilId === 'riel_mosq'
                          ? 'mosquitero'
                          : 'hoja-movil',
                    codigo: resolvedCodigo,
                    perfilId: perf.perfilId,
                    nombre: `${perf.nombre} · #${pzIdx + 1}`,
                    rol: perf.funcion || '',
                    orientacion: 'horizontal',
                    cantidad: pzasTotal,
                    cantidadLabel: `x${pzasTotal}`,
                    formulaTexto: perf.funcion || '',
                    medidaCm,
                    medidaM: round2(medidaCm / 100),
                    totalMetros: round2((medidaCm * pzasTotal) / 100),
                    angulo: perf.angulo || '90°',
                    linea: resolved.linea,
                    color: colorId,
                  });
                });
              });
              const levOpt =
                allCutRows.length > 0
                  ? optimizarTramos1D({ perfiles: allCutRows })
                  : null;
              const totalBarras = levOpt ? levOpt.tramos610Totales : 0;
              const usoPct = levOpt ? Math.round(levOpt.aprovechamientoGlobalPct) : 0;

              return (
                <>
                  <CollapsibleAccordion
                    id="acc-lev-piezas"
                    title={`🪟 Piezas del Levantamiento (${draft.piezas.length} ${draft.piezas.length === 1 ? 'pieza' : 'piezas'})`}
                    summary={
                      draft.piezas.length === 0
                        ? 'Aún no has agregado medidas'
                        : `${selectedPiezasForCut.length} de ${draft.piezas.length} marcadas (✓) para tramos de 6.10 m`
                    }
                    open={accPiezasOpen}
                    onToggle={() => setAccPiezasOpen((prev) => !prev)}
                    tone={isLightMode ? 'light' : 'dark'}
                    className="card !p-0"
                    rightAction={
                      draft.piezas.length > 0 ? (
                        <button
                          type="button"
                          id="btn-lev-select-all-cut"
                          onClick={() =>
                            setSelectedCutIds((prev) => toggleSelectAllPiezas(prev, draft.piezas))
                          }
                          style={{
                            width: 'auto',
                            padding: '5px 10px',
                            minHeight: '30px',
                            borderRadius: '999px',
                            border: allCutSelected
                              ? isLightMode
                                ? '1px solid #94a3b8'
                                : '1px solid rgba(148, 163, 184, 0.55)'
                              : isLightMode
                                ? '1px solid #059669'
                                : '1px solid rgba(52, 211, 153, 0.75)',
                            background: allCutSelected
                              ? isLightMode
                                ? '#e2e8f0'
                                : 'rgba(30, 41, 59, 0.9)'
                              : isLightMode
                                ? '#d1fae5'
                                : 'rgba(16, 185, 129, 0.22)',
                            color: allCutSelected
                              ? isLightMode
                                ? '#0f172a'
                                : '#e2e8f0'
                              : isLightMode
                                ? '#065f46'
                                : '#6ee7b7',
                            fontSize: '11px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {allCutSelected ? 'Ninguna' : 'Seleccionar todas'}
                        </button>
                      ) : undefined
                    }
                  >
                    {draft.piezas.length === 0 ? (
                      <div className="pv" style={{ color: isLightMode ? '#475569' : '#94a3b8', padding: '8px 0' }}>
                        Aún no has agregado medidas. Captura arriba o usa el Escáner IA.
                      </div>
                    ) : (
                      <>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            flexWrap: 'wrap',
                            marginBottom: '6px',
                          }}
                        >
                          <small style={{ color: isLightMode ? '#0369a1' : '#93c5fd', fontSize: '11.5px', fontWeight: 600 }}>
                            Marca el círculo ○/✓ de las medidas que deseas incluir en cortes de 6.10 m · Doble toque para editar
                          </small>
                        </div>

                        {draft.piezas.map((p, idx) => {
                          const isCheckedForCut = selectedCutIds.includes(p.id);
                          const isSelected = selectedPieceId === p.id;
                          return (
                            <div
                              className="it"
                              key={p.id}
                              data-piece-id={p.id}
                              data-selected={isSelected ? 'true' : 'false'}
                              data-cut-selected={isCheckedForCut ? 'true' : 'false'}
                              style={{
                                cursor: 'pointer',
                                border: isCheckedForCut
                                  ? '2px solid #10b981'
                                  : isSelected
                                    ? '2px solid #f97316'
                                    : '1px solid #26324d',
                                background: isCheckedForCut
                                  ? 'rgba(16, 185, 129, 0.08)'
                                  : isSelected
                                    ? 'rgba(249, 115, 22, 0.1)'
                                    : undefined,
                                borderRadius: '13px',
                                padding: '10px',
                                marginTop: '8px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '10px',
                                transition: 'border-color 140ms ease, background-color 140ms ease',
                              }}
                              onClick={() => {
                                const now = Date.now();
                                if (lastTapRef.current.id === p.id && now - lastTapRef.current.ts < 360) {
                                  lastTapRef.current = { id: '', ts: 0 };
                                  openPieceEditModal(p);
                                  return;
                                }
                                lastTapRef.current = { id: p.id, ts: now };
                                setSelectedPieceId(p.id);
                              }}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                openPieceEditModal(p);
                              }}
                            >
                              {/* Fila superior: Círculo de selección múltiple (○ / ✓) + Título + Acciones */}
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  justifyContent: 'space-between',
                                  gap: '10px',
                                  width: '100%',
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', minWidth: 0, flex: 1 }}>
                                  <button
                                    type="button"
                                    id={`btn-lev-check-${p.id}`}
                                    role="checkbox"
                                    aria-checked={isCheckedForCut}
                                    aria-label={
                                      isCheckedForCut
                                        ? `Quitar pieza ${idx + 1} (${p.tipo}) de cortes 6.10 m`
                                        : `Seleccionar pieza ${idx + 1} (${p.tipo}) para cortes 6.10 m`
                                    }
                                    title={isCheckedForCut ? 'Incluida en cortes 6.10 m' : 'Toca para incluir en cortes 6.10 m'}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedCutIds((prev) => togglePiezaSelection(prev, p.id));
                                    }}
                                    style={{
                                      width: '30px',
                                      height: '30px',
                                      minWidth: '30px',
                                      minHeight: '30px',
                                      padding: 0,
                                      borderRadius: '999px',
                                      border: isCheckedForCut
                                        ? '2px solid #34d399'
                                        : '2px solid #64748b',
                                      background: isCheckedForCut
                                        ? '#10b981'
                                        : 'rgba(15, 23, 42, 0.7)',
                                      color: isCheckedForCut ? '#ffffff' : '#94a3b8',
                                      fontSize: '15px',
                                      fontWeight: 900,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      cursor: 'pointer',
                                      flexShrink: 0,
                                      marginTop: '1px',
                                    }}
                                  >
                                    {isCheckedForCut ? '✓' : '○'}
                                  </button>

                                  <div className="tx" style={{ flex: 1, minWidth: 0 }}>
                                    <b>
                                      {idx + 1}. {p.area ? `[${p.area}] ` : ''}
                                      {p.tipo}
                                      {p.hojas && (
                                        <span
                                          style={{
                                            marginLeft: '6px',
                                            fontSize: '10.5px',
                                            padding: '1px 6px',
                                            borderRadius: '6px',
                                            background: 'rgba(14, 165, 233, 0.25)',
                                            border: '1px solid rgba(56, 189, 248, 0.5)',
                                            color: '#bae6fd',
                                            fontWeight: 800,
                                          }}
                                        >
                                          ({p.hojas})
                                        </span>
                                      )}
                                      {isCheckedForCut && (
                                        <span
                                          style={{
                                            marginLeft: '6px',
                                            fontSize: '10px',
                                            padding: '1px 6px',
                                            borderRadius: '6px',
                                            background: '#059669',
                                            color: '#fff',
                                            fontWeight: 800,
                                            whiteSpace: 'nowrap',
                                            display: 'inline-block',
                                          }}
                                        >
                                          En corte
                                        </span>
                                      )}
                                    </b>
                                    <div>
                                      {formatMedidaText(p)} · Cant: {p.cant}
                                    </div>
                                  </div>
                                </div>

                                <div className="ac" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    title="Duplicar medida"
                                    aria-label={`Duplicar ${p.tipo}`}
                                    onClick={() => handleDuplicatePieza(idx)}
                                  >
                                    📋
                                  </button>
                                  <button
                                    type="button"
                                    title="Editar medida"
                                    aria-label={`Editar ${p.tipo}`}
                                    onClick={() => openPieceEditModal(p)}
                                  >
                                    ✏️
                                  </button>
                                  {confirmDeletePieceId === p.id ? (
                                    <button
                                      type="button"
                                      className="dg"
                                      onClick={() => {
                                        const nextPiezas = draft.piezas.filter((x) => x.id !== p.id);
                                        persistDraft({ ...draft, piezas: nextPiezas });
                                        if (form.editId === p.id) setForm(createEmptyForm());
                                        if (selectedPieceId === p.id) setSelectedPieceId(null);
                                        setConfirmDeletePieceId(null);
                                      }}
                                    >
                                      Confirmar
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="dg"
                                      title="Eliminar medida"
                                      aria-label={`Eliminar ${p.tipo}`}
                                      onClick={() => setConfirmDeletePieceId(p.id)}
                                    >
                                      🗑
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Fila central: Dibujo técnico digitalizado (SVG) + foto opcional + especificaciones */}
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '10px',
                                  flexWrap: 'wrap',
                                  width: '100%',
                                }}
                              >
                                <DigitalWindowDrawingSvg
                                  anchoCm={p.anchoCm}
                                  altoCm={p.altoCm}
                                  unit={form.u}
                                  hojas={p.hojas}
                                  tipo={p.tipo}
                                  fijoSuperior={p.fijoSuperior}
                                  hojasDetalle={p.hojasDetalle}
                                  selected={isCheckedForCut}
                                  compact
                                />

                                <div style={{ flex: '1 1 160px', minWidth: 0 }}>
                                  {(p.marcaPerfil || p.lineaPerfil || p.colorAluminio || p.colorVidrio || p.mosquitero) && (
                                    <div className="lev-piece-badges">
                                      {p.marcaPerfil && p.marcaPerfil !== UNIVERSAL_BRAND_ID && (
                                        <span className="lev-piece-badge">
                                          {getBrandDisplayLabel(p.marcaPerfil, brandOptions)}
                                        </span>
                                      )}
                                      {p.lineaPerfil && (
                                        <span className="lev-piece-badge">{p.lineaPerfil}</span>
                                      )}
                                      {p.colorAluminio && (() => {
                                        const normAlum = normalizeLevColorAluminioLabel(p.colorAluminio);
                                        const alumOpt = LEV_COLOR_ALUMINIO_OPTS.find(
                                          (o) => o.label === normAlum
                                        );
                                        return (
                                          <span className="lev-piece-badge">
                                            {alumOpt?.hex && (
                                              <span
                                                className="lev-piece-dot"
                                                style={{ backgroundColor: alumOpt.hex }}
                                                aria-hidden="true"
                                              />
                                            )}
                                            {normAlum}
                                          </span>
                                        );
                                      })()}
                                      {p.colorVidrio && (
                                        <span className="lev-piece-badge">
                                          Vidrio: {normalizeLevColorVidrioLabel(p.colorVidrio)}
                                        </span>
                                      )}
                                      {p.mosquitero && (
                                        <span className="lev-piece-badge">{p.mosquitero}</span>
                                      )}
                                    </div>
                                  )}

                                  {/* Selectores táctiles rápidos por partida: Color de Perfil y Color de Vidrio */}
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    style={{
                                      display: 'grid',
                                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                                      gap: '6px',
                                      marginTop: '6px',
                                    }}
                                  >
                                    <label style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '10px', fontWeight: 800, color: '#94a3b8' }}>
                                      <span>Color Perfil</span>
                                      <select
                                        aria-label={`Color de perfil partida ${idx + 1}`}
                                        data-lev-piece-color={p.id}
                                        value={normalizeLevColorAluminioLabel(p.colorAluminio || DEFAULT_LEV_COLOR_ALUMINIO)}
                                        onChange={(e) =>
                                          handleQuickUpdatePieceColors(p.id, { colorAluminio: e.target.value })
                                        }
                                        style={{
                                          margin: 0,
                                          minHeight: '32px',
                                          padding: '4px 8px',
                                          fontSize: '11px',
                                          fontWeight: 700,
                                          borderRadius: '8px',
                                          border: '1px solid rgba(148,163,184,0.45)',
                                          background: '#0f172a',
                                          color: '#f8fafc',
                                        }}
                                      >
                                        {LEV_COLOR_ALUMINIO_OPTS.map((opt) => (
                                          <option key={opt.id} value={opt.label}>
                                            {opt.label}
                                          </option>
                                        ))}
                                        {p.colorAluminio &&
                                          !LEV_COLOR_ALUMINIO_OPTS.some(
                                            (o) => o.label === normalizeLevColorAluminioLabel(p.colorAluminio)
                                          ) && (
                                            <option value={p.colorAluminio}>{p.colorAluminio}</option>
                                          )}
                                      </select>
                                    </label>
                                    <label style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '10px', fontWeight: 800, color: '#94a3b8' }}>
                                      <span>Color Vidrio</span>
                                      <select
                                        aria-label={`Color de vidrio partida ${idx + 1}`}
                                        data-lev-piece-vidrio={p.id}
                                        value={normalizeLevColorVidrioLabel(p.colorVidrio || DEFAULT_LEV_COLOR_VIDRIO)}
                                        onChange={(e) =>
                                          handleQuickUpdatePieceColors(p.id, { colorVidrio: e.target.value })
                                        }
                                        style={{
                                          margin: 0,
                                          minHeight: '32px',
                                          padding: '4px 8px',
                                          fontSize: '11px',
                                          fontWeight: 700,
                                          borderRadius: '8px',
                                          border: '1px solid rgba(56,189,248,0.45)',
                                          background: '#0f172a',
                                          color: '#f8fafc',
                                        }}
                                      >
                                        {LEV_COLOR_VIDRIO_OPTS.map((opt) => (
                                          <option key={opt.id} value={opt.label}>
                                            {opt.label}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                  </div>
                                  {p.piezasCatalogoSeleccionadas && p.piezasCatalogoSeleccionadas.length > 0 && (
                                    <div className="lev-piece-badges" style={{ marginTop: '4px' }}>
                                      {p.piezasCatalogoSeleccionadas.map((sel) => (
                                        <span
                                          key={`${sel.kind}-${sel.clave}`}
                                          className="lev-piece-badge"
                                          style={{ borderColor: 'rgba(52,211,153,0.45)', color: '#A7F3D0' }}
                                        >
                                          {sel.clave} · {sel.nombre}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  {p.notas && (
                                    <small style={{ display: 'block', marginTop: '4px', color: '#cbd5e1' }}>
                                      {p.notas}
                                    </small>
                                  )}
                                  {p.foto && (
                                    <button
                                      type="button"
                                      className="gh"
                                      style={{
                                        marginTop: '6px',
                                        minHeight: '30px',
                                        padding: '4px 10px',
                                        fontSize: '11.5px',
                                        fontWeight: 700,
                                      }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setViewerFoto(p.foto);
                                        pushView('foto');
                                      }}
                                    >
                                      📷 Ver foto adjunta
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </>
                    )}
                    <div className="tot">{resumenLevantamiento(draft.piezas)}</div>
                  </CollapsibleAccordion>

                  {/* ACORDEÓN 4: Tramos de 6.10 m ya acomodados (colapsado por defecto, calcula SOLO seleccionadas ✓) */}
                  <CollapsibleAccordion
                    id="acc-lev-tramos-610"
                    title={`✂️ Tramos de 6.10 m ya acomodados (${totalBarras} ${totalBarras === 1 ? 'barra' : 'barras'} · ${usoPct}% uso)`}
                    summary={
                      draft.piezas.length === 0
                        ? 'Agrega medidas para calcular barras de 6.10 m'
                        : selectedPiezasForCut.length === 0
                          ? 'Ninguna pieza marcada · Toca el círculo ○ en las piezas que deseas cortar'
                          : `${selectedPiezasForCut.length} de ${draft.piezas.length} pieza(s) seleccionada(s) · Toca para ver cortes`
                    }
                    open={accTramosOpen}
                    onToggle={() => setAccTramosOpen((prev) => !prev)}
                    tone={isLightMode ? 'light' : 'dark'}
                    className="card !p-0"
                  >
                    {selectedPiezasForCut.length === 0 || !levOpt || levOpt.grupos.length === 0 ? (
                      <div
                        style={{
                          padding: '12px',
                          borderRadius: '11px',
                          background: isLightMode ? '#f8fafc' : 'rgba(15, 23, 42, 0.7)',
                          border: isLightMode ? '1px dashed #94a3b8' : '1px dashed rgba(148, 163, 184, 0.45)',
                          color: isLightMode ? '#334155' : '#cbd5e1',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          lineHeight: 1.45,
                        }}
                      >
                        Marca el círculo <strong>○</strong> de una o más piezas en{' '}
                        <strong>🪟 Piezas del Levantamiento</strong> para calcular al instante los cortes en barras de 6.10 m.
                      </div>
                    ) : (
                      <div
                        style={{
                          padding: '10px',
                          borderRadius: '12px',
                          background: '#f8fafc',
                          color: '#0f172a',
                        }}
                      >
                        <Tramos610AcomodadosSection
                          id="lev-tramos-610-acomodados"
                          optimizacion={levOpt}
                          acabadoByPerfil={acabadoByPerfil}
                          defaultAcabado={selectedPiezasForCut[0]?.colorAluminio || 'Natural'}
                          compact
                        />
                      </div>
                    )}
                  </CollapsibleAccordion>
                </>
              );
            })()}

            {/* Semáforo de Margen compacto — Exclusivo PRO / Administrador (oculto en Versión Gratuita) */}
            <div style={{ marginBottom: '12px' }}>
              <MarginTrafficLightCard
                id="semaforo-margen-levantamiento"
                proActive={proActive}
                isAdmin={isAdmin}
                variant="compact"
              />
            </div>

            <div className="grid">
              <button type="button" className="or" id="lv-btn-send" onClick={handleOpenSendDest}>
                ⚙️ Enviar a Cotizador / Lista de Cortes
              </button>
              <div className="row">
                <button type="button" id="lv-btn-whatsapp" className="gr" onClick={handleShareWhatsapp}>
                  💬 Compartir por WhatsApp
                </button>
                <button
                  type="button"
                  id="lv-btn-copy"
                  className="gh"
                  style={{ flex: '0 0 auto' }}
                  onClick={handleCopySummary}
                >
                  📋 Copiar
                </button>
              </div>
              <button type="button" onClick={handleSaveLevantamiento}>
                💾 Guardar Levantamiento
              </button>
              {!confirmNewOpen ? (
                <button
                  type="button"
                  className="gh"
                  onClick={() => {
                    if (draft.piezas.length > 0 && !draft.guardado) {
                      setConfirmNewOpen(true);
                    } else {
                      const empty = createEmptyLevantamiento();
                      setDraft(empty);
                      setForm(createEmptyForm());
                      safeSave(LEV_KEYS.draft, empty);
                    }
                  }}
                >
                  ＋ Nuevo levantamiento
                </button>
              ) : (
                <div className="row">
                  <button
                    type="button"
                    className="dg"
                    onClick={() => {
                      const empty = createEmptyLevantamiento();
                      setDraft(empty);
                      setForm(createEmptyForm());
                      safeSave(LEV_KEYS.draft, empty);
                      setConfirmNewOpen(false);
                    }}
                  >
                    Sí, empezar nuevo sin guardar
                  </button>
                  <button type="button" className="gh" onClick={() => setConfirmNewOpen(false)}>
                    Cancelar
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {isOpen && currentScreen === 'dest' && (
          <div className="w">
            <div className="top">
              <button type="button" className="gh" onClick={goBackView}>
                ←
              </button>
              <h2>Enviar a…</h2>
            </div>
            <div className="card pv" style={{ color: '#94a3b8' }}>
              {draft.cliente} · {resumenLevantamiento(draft.piezas)}
            </div>
            <div className="grid">
              <button
                type="button"
                className="or"
                id="lv-dest-modulacion"
                onClick={() => handleLaunchDestino('modulacion')}
              >
                🧩 Modulación (despiece y cortes)
              </button>
              <button
                type="button"
                className="or"
                id="lv-dest-cortes"
                onClick={() => handleLaunchDestino('cortes')}
              >
                ✂️ Lista de Cortes (plano técnico)
              </button>
              <button
                type="button"
                className="or"
                id="lv-dest-cotizacion"
                onClick={() => handleLaunchDestino('cotizacion')}
              >
                💲 Cotización
              </button>
            </div>
            <div className="pv" style={{ color: '#94a3b8', marginTop: '10px' }}>
              Cotización agrega todas las piezas de una vez a tu Hoja. Modulación y Lista de Cortes cargan tu lista activa de trabajos.
            </div>
          </div>
        )}

        {isOpen && currentScreen === 'hist' && (
          <div className="w">
            <div className="top">
              <button type="button" className="gh" onClick={goBackView}>
                ←
              </button>
              <h2>📂 Levantamientos Guardados</h2>
            </div>
            <div className="card">
              <div className="row" style={{ gap: '8px' }}>
                <button
                  type="button"
                  id="lv-btn-export-backup"
                  className="gh"
                  onClick={handleExportBackupJson}
                >
                  ⬇ Exportar respaldo (.json)
                </button>
                <button
                  type="button"
                  id="lv-btn-import-backup"
                  className="gh"
                  onClick={() => importFileRef.current?.click()}
                >
                  ⬆ Importar respaldo (.json)
                </button>
                <input
                  ref={importFileRef}
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportBackupJson(f);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>
            {savedList.length === 0 ? (
              <div className="card pv" style={{ color: '#94a3b8' }}>
                Todavía no hay levantamientos guardados.
              </div>
            ) : (
              savedList.map((rec) => (
                <div className="card" key={rec.id}>
                  <div className="row" style={{ alignItems: 'center' }}>
                    <div
                      style={{ cursor: 'pointer', flex: 1 }}
                      onClick={() => {
                        const loaded = normalizeLevantamientoDraft(JSON.parse(JSON.stringify(rec)));
                        setDraft(loaded);
                        setForm(createEmptyForm());
                        safeSave(LEV_KEYS.draft, loaded);
                        goBackView();
                      }}
                    >
                      <b>{rec.cliente}</b>
                      {(rec.telefono || rec.direccion) && (
                        <small style={{ display: 'block', color: '#cbd5e1' }}>
                          {[rec.telefono, rec.direccion].filter(Boolean).join(' · ')}
                        </small>
                      )}
                      <small style={{ display: 'block', color: '#94a3b8' }}>
                        {rec.fecha} · {resumenLevantamiento(rec.piezas)}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="dg"
                      style={{ flex: '0 0 auto' }}
                      aria-label={`Eliminar levantamiento de ${rec.cliente}`}
                      onClick={() => {
                        const next = savedList.filter((x) => x.id !== rec.id);
                        setSavedList(next);
                        safeSave(LEV_KEYS.saved, next);
                      }}
                    >
                      🗑
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {isOpen && currentScreen === 'foto' && viewerFoto && (
          <div className="vw" onClick={goBackView}>
            <img src={viewerFoto} alt="Vista ampliada" />
          </div>
        )}

        {isOpen && editModalPiece && (
          <div
            id="modal-lev-edit-piece"
            role="dialog"
            aria-modal="true"
            aria-label="Editar pieza del levantamiento"
            onClick={() => setEditModalPiece(null)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 10020,
              background: 'rgba(2, 6, 23, 0.82)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              overflowY: 'auto',
            }}
          >
            <div
              className="card"
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: '460px',
                background: isLightMode ? '#ffffff' : '#0f172a',
                border: isLightMode ? '1px solid #cbd5e1' : '1px solid #334155',
                borderRadius: '16px',
                padding: '16px',
                boxShadow: isLightMode
                  ? '0 24px 60px rgba(15,23,42,0.22)'
                  : '0 24px 60px rgba(0,0,0,0.65)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <b style={{ fontSize: '16px', color: isLightMode ? '#0f172a' : '#f8fafc' }}>✏️ Editar pieza</b>
                <button
                  type="button"
                  className="gh"
                  style={{ flex: '0 0 auto', padding: '6px 10px' }}
                  onClick={() => setEditModalPiece(null)}
                >
                  ✕
                </button>
              </div>

              {editModalError && (
                <div
                  role="alert"
                  style={{
                    marginBottom: '10px',
                    padding: '9px 11px',
                    borderRadius: '10px',
                    background: isLightMode ? '#fef2f2' : 'rgba(185, 28, 28, 0.25)',
                    border: isLightMode ? '1px solid #dc2626' : '1px solid rgba(248, 113, 113, 0.65)',
                    color: isLightMode ? '#991b1b' : '#fecaca',
                    fontSize: '12.5px',
                    fontWeight: 700,
                  }}
                >
                  ⚠️ {editModalError}
                </div>
              )}

              <label htmlFor="lv-edit-tipo">Tipo de pieza</label>
              <select
                id="lv-edit-tipo"
                value={editModalPiece.tipo}
                onChange={(e) => {
                  const nextTipo = e.target.value;
                  setEditModalPiece((prev) =>
                    prev
                      ? {
                          ...prev,
                          tipo: nextTipo,
                          colorVidrio: nextTipo === 'Mosquitero abatible' ? 'Sin vidrio' : prev.colorVidrio,
                          mosquitero: nextTipo === 'Mosquitero abatible' ? 'Mosquitero abatible' : prev.mosquitero,
                        }
                      : prev
                  );
                }}
              >
                {LEV_TIPOS.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>

              <label htmlFor="lv-edit-area">Ubicación / área</label>
              <input
                id="lv-edit-area"
                type="text"
                value={editModalPiece.area}
                onChange={(e) =>
                  setEditModalPiece((prev) => (prev ? { ...prev, area: e.target.value } : prev))
                }
                placeholder="Ej. Sala, Recámara"
              />

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  marginTop: '10px',
                  marginBottom: '4px',
                }}
              >
                <label style={{ margin: 0 }}>Medidas ({editModalPiece.u}) y cantidad</label>
                <div className="seg" role="group" aria-label="Unidad de edición de pieza">
                  {SKETCH_EDIT_UNITS.map(({ id, label }) => (
                    <button
                      key={id}
                      id={`lv-edit-unit-${id}`}
                      data-testid={`btn-lv-edit-unit-${id}`}
                      type="button"
                      aria-pressed={editModalPiece.u === id}
                      className={editModalPiece.u === id ? 'on' : ''}
                      onClick={() => handleEditModalUnitChange(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="row">
                <input
                  id="lv-edit-ancho"
                  type="text"
                  inputMode="decimal"
                  value={editModalPiece.ancho}
                  onChange={(e) => {
                    setEditModalPiece((prev) => (prev ? { ...prev, ancho: e.target.value } : prev));
                    if (editModalError) setEditModalError(null);
                  }}
                  placeholder={`Ancho (${editModalPiece.u})`}
                />
                <input
                  id="lv-edit-alto"
                  type="text"
                  inputMode="decimal"
                  value={editModalPiece.alto}
                  onChange={(e) => {
                    setEditModalPiece((prev) => (prev ? { ...prev, alto: e.target.value } : prev));
                    if (editModalError) setEditModalError(null);
                  }}
                  placeholder={`Alto (${editModalPiece.u})`}
                />
                <input
                  id="lv-edit-cant"
                  type="number"
                  min={1}
                  max={999}
                  style={{ maxWidth: '82px' }}
                  value={editModalPiece.cant}
                  onChange={(e) =>
                    setEditModalPiece((prev) =>
                      prev ? { ...prev, cant: Math.max(1, Number(e.target.value) || 1) } : prev
                    )
                  }
                />
              </div>
              {editModalPiece.u !== 'cm' && (
                <div
                  style={{
                    marginTop: '4px',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: isLightMode ? '#0369a1' : '#7dd3fc',
                  }}
                >
                  Equivalencia interna:{' '}
                  {cmFromUnit(editModalPiece.ancho, editModalPiece.u) > 0
                    ? `${formatMedida(cmFromUnit(editModalPiece.ancho, editModalPiece.u))} cm`
                    : '—'}{' '}
                  ×{' '}
                  {cmFromUnit(editModalPiece.alto, editModalPiece.u) > 0
                    ? `${formatMedida(cmFromUnit(editModalPiece.alto, editModalPiece.u))} cm`
                    : '—'}
                </div>
              )}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: '8px',
                  marginTop: '8px',
                }}
              >
                <div>
                  <label htmlFor="lv-edit-fijo-sup" style={{ marginTop: 0, fontSize: '11.5px' }}>
                    Fijo Superior ({editModalPiece.u})
                  </label>
                  <input
                    id="lv-edit-fijo-sup"
                    type="text"
                    inputMode="decimal"
                    value={editModalPiece.fijoSup}
                    onChange={(e) => {
                      setEditModalPiece((prev) => (prev ? { ...prev, fijoSup: e.target.value } : prev));
                      if (editModalError) setEditModalError(null);
                    }}
                    placeholder="0 (opcional)"
                  />
                </div>
                <div>
                  <label htmlFor="lv-edit-fijo-inf" style={{ marginTop: 0, fontSize: '11.5px' }}>
                    Fijo Inferior ({editModalPiece.u})
                  </label>
                  <input
                    id="lv-edit-fijo-inf"
                    type="text"
                    inputMode="decimal"
                    value={editModalPiece.fijoInf}
                    onChange={(e) => {
                      setEditModalPiece((prev) => (prev ? { ...prev, fijoInf: e.target.value } : prev));
                      if (editModalError) setEditModalError(null);
                    }}
                    placeholder="0 (opcional)"
                  />
                </div>
              </div>

              <label htmlFor="lv-edit-marca">Marca / Extrusor</label>
              <select
                id="lv-edit-marca"
                value={editModalPiece.marcaPerfil}
                onChange={(e) => {
                  const nextBrand = resolveCanonicalBrandId(e.target.value);
                  const compat = getLevLineaOptionsForBrand(nextBrand, LEV_LINEA_PERFIL_OPTS).filter(
                    (o) => o.id !== 'otra'
                  );
                  setEditModalPiece((prev) => {
                    if (!prev) return prev;
                    const stillValid = compat.some((o) => o.label === prev.lineaPerfil);
                    return {
                      ...prev,
                      marcaPerfil: nextBrand,
                      lineaPerfil: stillValid || !compat[0] ? prev.lineaPerfil : compat[0].label,
                    };
                  });
                }}
              >
                {brandOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>

              <label htmlFor="lv-edit-perfil">Línea / Perfil</label>
              <select
                id="lv-edit-perfil"
                value={editModalPiece.lineaPerfil}
                onChange={(e) =>
                  setEditModalPiece((prev) => (prev ? { ...prev, lineaPerfil: e.target.value } : prev))
                }
              >
                {getLevLineaOptionsForBrand(editModalPiece.marcaPerfil, LEV_LINEA_PERFIL_OPTS)
                  .filter((o) => o.id !== 'otra')
                  .map((opt) => (
                    <option key={opt.id} value={opt.label}>
                      {opt.label}
                    </option>
                  ))}
                {!getLevLineaOptionsForBrand(editModalPiece.marcaPerfil, LEV_LINEA_PERFIL_OPTS).some(
                  (o) => o.label === editModalPiece.lineaPerfil
                ) && (
                  <option value={editModalPiece.lineaPerfil}>{editModalPiece.lineaPerfil}</option>
                )}
              </select>

              <div className="row">
                <div style={{ flex: 1 }}>
                  <label htmlFor="lv-edit-color">Color de Perfil / Aluminio</label>
                  <select
                    id="lv-edit-color"
                    value={normalizeLevColorAluminioLabel(editModalPiece.colorAluminio)}
                    onChange={(e) =>
                      setEditModalPiece((prev) =>
                        prev ? { ...prev, colorAluminio: e.target.value } : prev
                      )
                    }
                  >
                    {LEV_COLOR_ALUMINIO_OPTS.map((opt) => (
                      <option key={opt.id} value={opt.label}>
                        {opt.label}
                      </option>
                    ))}
                    {editModalPiece.colorAluminio &&
                      !LEV_COLOR_ALUMINIO_OPTS.some(
                        (o) => o.label === normalizeLevColorAluminioLabel(editModalPiece.colorAluminio)
                      ) && (
                        <option value={editModalPiece.colorAluminio}>{editModalPiece.colorAluminio}</option>
                      )}
                  </select>
                </div>
                <div style={{ flex: 1 }}>
                  <label htmlFor="lv-edit-vidrio">Color / Tipo de Vidrio</label>
                  <select
                    id="lv-edit-vidrio"
                    value={normalizeLevColorVidrioLabel(editModalPiece.colorVidrio)}
                    onChange={(e) =>
                      setEditModalPiece((prev) =>
                        prev ? { ...prev, colorVidrio: e.target.value } : prev
                      )
                    }
                  >
                    {LEV_COLOR_VIDRIO_OPTS.map((opt) => (
                      <option key={opt.id} value={opt.label}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label htmlFor="lv-edit-mosq">Mosquitero</label>
              <select
                id="lv-edit-mosq"
                value={editModalPiece.mosquitero}
                onChange={(e) =>
                  setEditModalPiece((prev) => (prev ? { ...prev, mosquitero: e.target.value } : prev))
                }
              >
                {LEV_MOSQUITERO_OPTS.map((opt) => (
                  <option key={opt.id} value={opt.label}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <label htmlFor="lv-edit-hojas">Hojas / Distribución (X, O, P, AI, AD)</label>
              <input
                id="lv-edit-hojas"
                type="text"
                value={editModalPiece.hojas}
                onChange={(e) =>
                  setEditModalPiece((prev) =>
                    prev ? { ...prev, hojas: e.target.value.toUpperCase() } : prev
                  )
                }
                placeholder="Ej. P, O-P, AI, AD, AI-AD, O-X"
              />

              <label htmlFor="lv-edit-notas">Notas</label>
              <input
                id="lv-edit-notas"
                type="text"
                value={editModalPiece.notas}
                onChange={(e) =>
                  setEditModalPiece((prev) => (prev ? { ...prev, notas: e.target.value } : prev))
                }
                placeholder="Detalle de instalación..."
              />

              <div className="row" style={{ marginTop: '14px' }}>
                <button
                  type="button"
                  id="lv-edit-save-btn"
                  className="or"
                  onClick={handleSavePieceEditModal}
                >
                  💾 Guardar cambios
                </button>
                <button
                  type="button"
                  className="gh"
                  onClick={() => setEditModalPiece(null)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {queue && activeQueuePieza && (
        <div id="lev-bar" style={{ display: 'flex' }}>
          <button
            type="button"
            data-b="p"
            aria-label="Pieza anterior"
            onClick={() => {
              if (queueIdx > 0) {
                enviarPieza(queueIdx - 1, queue, queueCli, queueDest);
              }
            }}
          >
            ◀
          </button>
          <span>
            📏 {queueCli} · Pieza {queueIdx + 1}/{queue.length}
            <br />
            {activeQueuePieza.tipo}
            {activeQueuePieza.area ? ` · ${activeQueuePieza.area}` : ''} ·{' '}
            {formatMedidaText(activeQueuePieza)} ×{activeQueuePieza.cant}
          </span>
          <button
            type="button"
            data-b="n"
            aria-label="Siguiente pieza"
            onClick={() => {
              if (queueIdx < queue.length - 1) {
                enviarPieza(queueIdx + 1, queue, queueCli, queueDest);
              }
            }}
          >
            ▶
          </button>
          <button
            type="button"
            data-b="x"
            aria-label="Cerrar barra de levantamiento"
            style={{ background: '#be123c' }}
            onClick={() => setQueue(null)}
          >
            ✕
          </button>
        </div>
      )}
    </>
  );
};
