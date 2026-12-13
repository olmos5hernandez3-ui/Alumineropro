import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileUp,
  FolderOpen,
  Globe,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Scissors,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  aggregateProcessedPagesForFile,
  applyCleanWhiteBgFilter,
  applySoftTechnicalContrastFilter,
  buildCatalogDocId,
  buildPagesToProcessPlan,
  CATALOG_AUTOSAVE_PAGE_INTERVAL,
  CATALOG_CROP_EXPORT_QUALITY,
  CATALOG_CROP_MAX_WIDTH,
  CATALOG_CROP_PADDING_PX,
  CATALOG_DAILY_SCAN_LIMIT,
  CATALOG_DAILY_VOLUME_PAUSE_PCT,
  CATALOG_DAILY_VOLUME_WARN_PCT,
  CATALOG_MAX_CONSECUTIVE_FAILURES,
  CATALOG_PAGE_DELAY_MS,
  CATALOG_PDF_JPEG_QUALITY,
  CATALOG_PDF_RENDER_SCALE,
  classifyCatalogExtractedItemMode,
  clearCatalogImportSession,
  buildConsolidatedCatalogExportPayload,
  computeCompressedCropDimensions,
  computeFileFingerprint,
  computeImportMergeSummary,
  computeMissingPageRanges,
  computeRangeProgressPct,
  computeRetryDelayMs,
  computeSafePdfRenderScale,
  consolidateCatalogSessionItems,
  deduplicateDiscountRulesAcrossPages,
  detectBlankPageFromRgba,
  detectPerfilRolSistema,
  evaluateConsecutiveFailureState,
  evaluateDailyCatalogQuotaStatus,
  exportCompressedCanvasDataUrl,
  findDuplicateCatalogImport,
  formatCatalogMedidas,
  formatProcessedPageRangesLabel,
  formatQuotaExhaustedMessage,
  formatSistemaRolVinculo,
  getPdfWorkerCdnUrl,
  groupPerfilesBySerieAndRol,
  HERRAJE_FAMILIAS,
  inferHerrajeCategoriaFromFamilia,
  isPermanentAuthOrConfigError,
  isRateLimitError,
  loadCatalogImportSession,
  loadDailyCatalogQuota,
  normalizeBox2dToPixels,
  normalizeDailyCatalogQuotaState,
  normalizeExtractedCatalogItem,
  parseMedidasToDimensions,
  parseRawBox2d,
  partitionCatalogItemsByMode,
  PERFIL_ROLES_SISTEMA,
  recordDailyCatalogScan,
  resolveCatalogPageRange,
  saveCatalogImportSession,
  saveDailyCatalogQuota,
  shouldTriggerCatalogAutosave,
  sortCatalogItemsReadingOrder,
  type CatalogImporterMode,
  type CatalogImportHistoryRecord,
  type CatalogImportSessionState,
  type DailyCatalogQuotaState,
  type ExtractedCatalogItem,
  type HerrajeCategoria,
} from '../utils/catalogImporterLogic';
import {
  bulkTagExtrusionesAsLineaNacional,
  cleanupCatalogResidues,
  deleteCatalogImportHistoryRecord,
  downloadUpdatedOfficialCatalogJson,
  fetchAllDiscountRulesForAdmin,
  fetchCatalogImportHistory,
  fetchCatalogItemsForEdit,
  fetchExistingCatalogIds,
  fetchGlobalCatalogVersion,
  organizeAndCleanCloudCatalogs,
  publishGlobalCatalogAndImages,
  recordCatalogImportHistory,
  restoreCatalogFromBackupJson,
  saveCatalogItemsMerge,
  saveDiscountRulesMerge,
  upsertCatalogImportHistoryProgress,
  type OrganizeCleanCatalogsReport,
  type PublishGlobalCatalogProgress,
  type PublishGlobalCatalogResult,
  type RestoreCatalogFromJsonResult,
} from '../utils/catalogCloudService';
import { parseAndValidateCatalogBackupJson } from '../utils/catalogJsonRestore';
import {
  DEFAULT_CATALOG_VERSION,
  formatCatalogVersionBadge,
} from '../utils/catalogGlobalLogic';
import { loadLocalCatalogVersion } from '../utils/storageHelpers';
import { isFirestoreOfflineError } from '../firebase';
import {
  FIRESTORE_QUOTA_NOTICE_EVENT,
  isFirestoreQuotaCircuitOpen,
  isFirestoreQuotaExceededError,
  QUOTA_EXCEEDED_FRIENDLY_MESSAGE,
} from '../utils/smartFirestoreCache';
import {
  buildDiscountRuleDocId,
  DISCOUNT_RULE_ABERTURAS,
  DISCOUNT_RULE_PERFILES,
  DISCOUNT_RULES_UPDATED_EVENT,
  normalizeExtractedDiscountRule,
  setActiveCloudDiscountRules,
  type DiscountRuleAbertura,
  type DiscountRulePerfil,
  type DiscountRuleRecord,
} from '../utils/discountRulesLogic';
import {
  ImageCropModal,
  type CropSourceOption,
  type ImageCropResult,
} from './ImageCropModal';

interface Props {
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

const HERRAJE_CATEGORIAS: Array<{ id: HerrajeCategoria; label: string }> = [
  { id: 'herrajes', label: 'Herrajes (bisagras, jaladeras, chapas, carretillas)' },
  { id: 'selladores', label: 'Selladores' },
  { id: 'silicones', label: 'Silicones' },
  { id: 'viniles', label: 'Viniles y Felpas' },
  { id: 'malla_mosquitera', label: 'Malla Mosquitera' },
  { id: 'accesorios', label: 'Accesorios / Escuadras / Insumos' },
];

function formatDateTimeEs(ts: number): string {
  try {
    return new Date(ts).toLocaleString('es-MX', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ts).toISOString();
  }
}

function cropCleanItemImageFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  box2d: [number, number, number, number] | undefined,
  mode: CatalogImporterMode
): string | undefined {
  const rect = normalizeBox2dToPixels(
    box2d,
    sourceCanvas.width,
    sourceCanvas.height,
    CATALOG_CROP_PADDING_PX
  );
  if (!rect) return undefined;

  const { outW, outH } = computeCompressedCropDimensions(
    rect.sw,
    rect.sh,
    CATALOG_CROP_MAX_WIDTH,
    360
  );

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = outW;
  cropCanvas.height = outH;
  const ctx = cropCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return undefined;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, outW, outH);

  const imgData = ctx.getImageData(0, 0, outW, outH);
  const filtered =
    mode === 'perfiles'
      ? applySoftTechnicalContrastFilter(imgData.data, 224, 70)
      : applyCleanWhiteBgFilter(imgData.data);
  const outData = new ImageData(new Uint8ClampedArray(filtered), outW, outH);
  ctx.putImageData(outData, 0, 0);

  return exportCompressedCanvasDataUrl(cropCanvas, CATALOG_CROP_EXPORT_QUALITY);
}

async function loadImageFileToCanvas(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`No se pudo cargar la imagen ${file.name}`));
      el.src = url;
    });
    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D no disponible');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function isPdfFile(file: File | undefined): boolean {
  if (!file) return false;
  return (
    file.type === 'application/pdf' ||
    file.name.trim().toLowerCase().endsWith('.pdf')
  );
}

async function interruptibleSleep(
  ms: number,
  shouldStop: () => boolean
): Promise<boolean> {
  const stepMs = 150;
  let elapsed = 0;
  while (elapsed < ms) {
    if (shouldStop()) return false;
    const wait = Math.min(stepMs, ms - elapsed);
    await new Promise((r) => setTimeout(r, wait));
    elapsed += wait;
  }
  return !shouldStop();
}

async function probeWorkerUrlReachable(url: string, timeoutMs = 4000): Promise<boolean> {
  if (typeof fetch !== 'function') return false;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const resp = await fetch(url, {
      method: 'HEAD',
      mode: 'cors',
      ...(controller ? { signal: controller.signal } : {}),
    });
    const ct = String(resp.headers.get('content-type') || '').toLowerCase();
    return resp.ok && (!ct || ct.includes('javascript') || ct.includes('ecmascript'));
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Loads a PDF document reliably on both mobile and desktop browsers:
 * 1. Configures `GlobalWorkerOptions.workerSrc` with a functional CDN URL matching
 *    the installed `pdfjs-dist` version (verified reachable before pdf.js caches worker state).
 * 2. Falls back to same-origin `/pdf.worker.min.mjs` if external CDN is blocked/offline.
 * 3. Falls back to worker-less main-thread mode (`globalThis.pdfjsWorker`) if
 *    external worker loading fails (offline, mobile WebView, CSP, single-file).
 */
async function registerMainThreadPdfWorker(): Promise<void> {
  // @ts-expect-error pdfjs-dist ships minified worker bundle without a .d.ts declaration file
  const workerMod = (await import('pdfjs-dist/build/pdf.worker.min.mjs')) as {
    WorkerMessageHandler?: unknown;
  };
  if (workerMod?.WorkerMessageHandler) {
    (globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker = {
      WorkerMessageHandler: workerMod.WorkerMessageHandler,
    };
  }
}

async function loadPdfDocumentResilient(arrayBuf: ArrayBuffer): Promise<any> {
  const pdfjsLib = await import('pdfjs-dist');
  const cdnWorkerUrl = getPdfWorkerCdnUrl(pdfjsLib.version);
  pdfjsLib.GlobalWorkerOptions.workerSrc = cdnWorkerUrl;

  const cdnReachable = await probeWorkerUrlReachable(cdnWorkerUrl);
  if (!cdnReachable) {
    const localUrl =
      typeof window !== 'undefined' && window.location?.origin
        ? new URL('/pdf.worker.min.mjs', window.location.origin).href
        : '/pdf.worker.min.mjs';
    const localReachable = await probeWorkerUrlReachable(localUrl, 2500);
    if (localReachable) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = localUrl;
    } else {
      // Worker-less fallback: register WorkerMessageHandler directly on main thread
      await registerMainThreadPdfWorker();
    }
  }

  try {
    return await pdfjsLib.getDocument({
      data: arrayBuf.slice(0),
    }).promise;
  } catch (firstErr) {
    console.warn(
      '[CatalogImporter] Falló carga de PDF con worker externo, activando modo sin worker:',
      firstErr
    );
    await registerMainThreadPdfWorker();
    try {
      return await pdfjsLib.getDocument({
        data: arrayBuf.slice(0),
      }).promise;
    } catch (finalErr) {
      const msg =
        finalErr instanceof Error
          ? finalErr.message
          : firstErr instanceof Error
            ? firstErr.message
            : 'No se pudo abrir el PDF en este navegador.';
      throw new Error(`Error al abrir PDF con pdfjs-dist: ${msg}`);
    }
  }
}

export const AdminCatalogImporterTab: React.FC<Props> = ({ onShowToast }) => {
  const [mode, setMode] = useState<CatalogImporterMode>('perfiles');
  const [marca, setMarca] = useState<string>('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [fileFingerprint, setFileFingerprint] = useState<string>('');
  const [fileTotalPages, setFileTotalPages] = useState<number>(0);

  // Global catalog publishing state (`catalogo_global` + auto version increment)
  const [globalCatalogVersion, setGlobalCatalogVersion] = useState<number>(() =>
    Math.max(loadLocalCatalogVersion(), DEFAULT_CATALOG_VERSION)
  );
  const [isPublishingGlobal, setIsPublishingGlobal] = useState<boolean>(false);
  const [publishGlobalProgress, setPublishGlobalProgress] =
    useState<PublishGlobalCatalogProgress | null>(null);
  const [publishGlobalResult, setPublishGlobalResult] =
    useState<PublishGlobalCatalogResult | null>(null);

  useEffect(() => {
    let active = true;
    void fetchGlobalCatalogVersion()
      .then((meta) => {
        if (active) setGlobalCatalogVersion(Math.max(meta.version, DEFAULT_CATALOG_VERSION));
      })
      .catch(() => {
        // Keep local floor
      });
    return () => {
      active = false;
    };
  }, []);

  // Page range block selector ("Desde página" -> "Hasta página") & already-read page memory
  const [pageRangeStartInput, setPageRangeStartInput] = useState<string>('');
  const [pageRangeEndInput, setPageRangeEndInput] = useState<string>('');
  const [skipPreviouslyProcessed, setSkipPreviouslyProcessed] = useState<boolean>(true);
  const [activeRangeStart, setActiveRangeStart] = useState<number>(1);
  const [activeRangeEnd, setActiveRangeEnd] = useState<number>(0);

  // Processing state
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [skippedPages, setSkippedPages] = useState<number[]>([]);
  const [skippedAlreadyReadCount, setSkippedAlreadyReadCount] = useState<number>(0);
  const [failedPages, setFailedPages] = useState<number[]>([]);
  const [quotaLimitAlert, setQuotaLimitAlert] = useState<{
    nextPage: number;
    message: string;
    rawMessage: string;
  } | null>(null);
  const [autosaveStatus, setAutosaveStatus] = useState<{
    savedPieces: number;
    upToPage: number;
    timestamp: number;
    warning?: string;
  } | null>(null);
  const [lastTechnicalError, setLastTechnicalError] = useState<{
    page: number;
    message: string;
    consecutiveCount: number;
    aborted: boolean;
  } | null>(null);
  const [items, setItems] = useState<ExtractedCatalogItem[]>([]);

  // Existing IDs for Nuevos vs Actualizar summary (per destination collection for auto-classified batches)
  const [existingIds, setExistingIds] = useState<Set<string>>(() => new Set());
  const [existingPerfilesIds, setExistingPerfilesIds] = useState<Set<string>>(() => new Set());
  const [existingHerrajesIds, setExistingHerrajesIds] = useState<Set<string>>(() => new Set());
  const [loadingExistingIds, setLoadingExistingIds] = useState<boolean>(false);

  // Saving state
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveProgress, setSaveProgress] = useState<{ saved: number; total: number } | null>(null);

  // Anti-duplicate PDF modal state
  const [duplicateAlert, setDuplicateAlert] = useState<{
    record: CatalogImportHistoryRecord;
    files: File[];
    fingerprint: string;
    totalPages: number;
  } | null>(null);

  // Saved session recovery banner
  const [savedSession, setSavedSession] = useState<CatalogImportSessionState | null>(() =>
    loadCatalogImportSession()
  );

  // Cloud History accordion
  const [historyOpen, setHistoryOpen] = useState<boolean>(true);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [importHistory, setImportHistory] = useState<CatalogImportHistoryRecord[]>([]);
  const [deletingHistoryId, setDeletingHistoryId] = useState<string | null>(null);
  const [selectedHistoryRecordId, setSelectedHistoryRecordId] = useState<string | null>(null);

  // Daily Quota Monitor (300 scans/day + volume 75% yellow alert + 90% automatic safe pause, 24h auto-reset)
  const [dailyQuota, setDailyQuota] = useState<DailyCatalogQuotaState>(() =>
    loadDailyCatalogQuota()
  );
  const dailyQuotaRef = useRef<DailyCatalogQuotaState>(dailyQuota);
  const dailyQuotaWarningNotifiedRef = useRef<boolean>(false);

  // Manual Crop Modal & cloud items editing state
  const [cropTargetTempId, setCropTargetTempId] = useState<string | null>(null);
  const [loadingCloudItems, setLoadingCloudItems] = useState<boolean>(false);

  // Mode C: Discount Rules state
  const [discountRules, setDiscountRules] = useState<DiscountRuleRecord[]>([]);
  const [isSavingRules, setIsSavingRules] = useState<boolean>(false);
  const [saveRulesProgress, setSaveRulesProgress] = useState<{ saved: number; total: number } | null>(
    null
  );

  // Selective Residue Cleanup modal & loading state
  const [cleanupModalOpen, setCleanupModalOpen] = useState<boolean>(false);
  const [isCleaningResidues, setIsCleaningResidues] = useState<boolean>(false);

  // Discard local progress confirmation modal state
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState<boolean>(false);

  // Bulk Tag Extrusiones Metálicas -> Línea Nacional state
  const [isTaggingLineaNacional, setIsTaggingLineaNacional] = useState<boolean>(false);
  const [tagProgress, setTagProgress] = useState<{ done: number; total: number } | null>(null);

  // One-click "✨ Ordenar y Depurar Catálogos" state
  const [isOrganizingCatalogs, setIsOrganizingCatalogs] = useState<boolean>(false);
  const [organizeProgress, setOrganizeProgress] = useState<{
    stage: string;
    done: number;
    total: number;
  } | null>(null);
  const [organizeResult, setOrganizeResult] = useState<OrganizeCleanCatalogsReport | null>(null);

  // Restore catalog from JSON backup state
  const [isRestoringJson, setIsRestoringJson] = useState<boolean>(false);
  const [restoreJsonSummary, setRestoreJsonSummary] = useState<string | null>(null);
  const [restoreJsonProgress, setRestoreJsonProgress] = useState<{
    stage: string;
    done: number;
    total: number;
  } | null>(null);
  const [restoreJsonResult, setRestoreJsonResult] = useState<RestoreCatalogFromJsonResult | null>(
    null
  );
  const [restoreJsonError, setRestoreJsonError] = useState<string | null>(null);

  // Refs for pause / resume loop control, 15-page auto-save, & bounded PDF page previews
  const pauseRequestedRef = useRef<boolean>(false);
  const pdfDocRef = useRef<any>(null);
  const pagePreviewMapRef = useRef<Map<number, string>>(new Map());
  const itemsRef = useRef<ExtractedCatalogItem[]>([]);
  const discountRulesRef = useRef<DiscountRuleRecord[]>([]);
  const skippedRef = useRef<number[]>([]);
  const failedRef = useRef<number[]>([]);
  const existingIdsRef = useRef<Set<string>>(new Set());
  const existingPerfilesIdsRef = useRef<Set<string>>(new Set());
  const existingHerrajesIdsRef = useRef<Set<string>>(new Set());
  const importHistoryRef = useRef<CatalogImportHistoryRecord[]>([]);
  const unsavedItemsBufferRef = useRef<ExtractedCatalogItem[]>([]);
  const unsavedRulesBufferRef = useRef<DiscountRuleRecord[]>([]);
  const newlyProcessedPagesRef = useRef<number[]>([]);
  const pagesProcessedSinceAutosaveRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const restoreJsonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    discountRulesRef.current = discountRules;
  }, [discountRules]);

  useEffect(() => {
    existingIdsRef.current = existingIds;
  }, [existingIds]);

  useEffect(() => {
    existingPerfilesIdsRef.current = existingPerfilesIds;
  }, [existingPerfilesIds]);

  useEffect(() => {
    existingHerrajesIdsRef.current = existingHerrajesIds;
  }, [existingHerrajesIds]);

  useEffect(() => {
    importHistoryRef.current = importHistory;
  }, [importHistory]);

  useEffect(() => {
    dailyQuotaRef.current = dailyQuota;
  }, [dailyQuota]);

  // Auto-reset daily quota monitor every 24h even if the tab remains open
  useEffect(() => {
    const checkReset = () => {
      const normalized = normalizeDailyCatalogQuotaState(dailyQuotaRef.current, Date.now());
      if (normalized.windowStartMs !== dailyQuotaRef.current.windowStartMs) {
        dailyQuotaRef.current = normalized;
        dailyQuotaWarningNotifiedRef.current = false;
        saveDailyCatalogQuota(normalized);
        setDailyQuota(normalized);
      }
    };
    const timer = window.setInterval(checkReset, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const loadHistoryAndExisting = useCallback(
    async (targetMode: CatalogImporterMode, forceRefresh: boolean = false) => {
      setHistoryLoading(true);
      setLoadingExistingIds(true);
      if (forceRefresh || !isFirestoreQuotaCircuitOpen()) {
        setHistoryError(null);
      }
      let historyErrored = false;
      try {
        const [hist, perfilesIds, herrajesIds, discountsIds] = await Promise.all([
          fetchCatalogImportHistory(forceRefresh).catch((err) => {
            historyErrored = true;
            if (isFirestoreQuotaExceededError(err) || isFirestoreQuotaCircuitOpen()) {
              setHistoryError(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
            } else if (isFirestoreOfflineError(err)) {
              setHistoryError('Sin conexión para consultar el historial en Firestore.');
            } else {
              setHistoryError('No se pudo cargar el historial en la nube. Pulsa Actualizar para reintentar.');
            }
            return null;
          }),
          fetchExistingCatalogIds('perfiles', forceRefresh).catch(() => null),
          fetchExistingCatalogIds('herrajes', forceRefresh).catch(() => null),
          targetMode === 'descuentos'
            ? fetchExistingCatalogIds('descuentos', forceRefresh).catch(() => null)
            : Promise.resolve(new Set<string>()),
        ]);

        if (hist !== null && (hist.length > 0 || !historyErrored)) {
          setImportHistory(hist);
        }
        if (isFirestoreQuotaCircuitOpen()) {
          setHistoryError(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
        }

        const resolvedPerfilesIds = perfilesIds ?? existingPerfilesIdsRef.current;
        const resolvedHerrajesIds = herrajesIds ?? existingHerrajesIdsRef.current;
        setExistingPerfilesIds(resolvedPerfilesIds);
        setExistingHerrajesIds(resolvedHerrajesIds);
        existingPerfilesIdsRef.current = resolvedPerfilesIds;
        existingHerrajesIdsRef.current = resolvedHerrajesIds;
        setExistingIds(
          targetMode === 'descuentos'
            ? (discountsIds ?? new Set<string>())
            : targetMode === 'herrajes'
              ? resolvedHerrajesIds
              : resolvedPerfilesIds
        );
      } finally {
        setHistoryLoading(false);
        setLoadingExistingIds(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadHistoryAndExisting(mode, false);
  }, [mode, loadHistoryAndExisting]);

  useEffect(() => {
    const onQuotaNotice = (ev: Event) => {
      const detail = (ev as CustomEvent<{ message?: string }>).detail;
      setHistoryError(detail?.message || QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
    };
    window.addEventListener(FIRESTORE_QUOTA_NOTICE_EVENT, onQuotaNotice);
    return () => {
      window.removeEventListener(FIRESTORE_QUOTA_NOTICE_EVENT, onQuotaNotice);
    };
  }, []);

  const partitionedItems = useMemo(() => partitionCatalogItemsByMode(items), [items]);

  const mergeSummary = useMemo(() => {
    const perfSummary = computeImportMergeSummary(partitionedItems.perfiles, existingPerfilesIds);
    const herrSummary = computeImportMergeSummary(partitionedItems.herrajes, existingHerrajesIds);
    return {
      nuevos: perfSummary.nuevos + herrSummary.nuevos,
      actualizar: perfSummary.actualizar + herrSummary.actualizar,
      total: perfSummary.total + herrSummary.total,
      perfilesCount: perfSummary.total,
      herrajesCount: herrSummary.total,
      classified: [...perfSummary.classified, ...herrSummary.classified],
    };
  }, [partitionedItems, existingPerfilesIds, existingHerrajesIds]);

  const persistSessionSnapshot = useCallback(
    (snapshot: {
      mode: CatalogImporterMode;
      marca: string;
      fileName: string;
      fileSizeBytes: number;
      fileFingerprint: string;
      totalPages: number;
      currentPage: number;
      rangeStartPage?: number;
      rangeEndPage?: number;
      skippedPages: number[];
      failedPages: number[];
      items: ExtractedCatalogItem[];
    }) => {
      const nextSession: CatalogImportSessionState = {
        version: 1,
        ...snapshot,
        updatedAt: Date.now(),
      };
      saveCatalogImportSession(nextSession);
      setSavedSession(nextSession);
    },
    []
  );

  const extractSingleCanvasWithRetry = useCallback(
    async (
      canvas: HTMLCanvasElement,
      pageNum: number,
      activeMode: CatalogImporterMode,
      activeMarca: string
    ): Promise<{
      skipPage: boolean;
      items: ExtractedCatalogItem[];
      rules: DiscountRuleRecord[];
    }> => {
      // Skip completely blank pages before calling Gemini
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const blankCheck = detectBlankPageFromRgba(imgData.data, 16);
        if (blankCheck.isBlank) {
          return { skipPage: true, items: [], rules: [] };
        }
      }

      const dataUrl = canvas.toDataURL('image/jpeg', CATALOG_PDF_JPEG_QUALITY);
      const { extractCatalogPageWithGemini, extractDiscountRulesPageWithGemini } = await import(
        '../utils/geminiClient'
      );
      const maxAttempts = 3;
      let lastError: Error | null = null;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          if (activeMode === 'descuentos') {
            const json = await extractDiscountRulesPageWithGemini({
              imageBase64: dataUrl,
              mimeType: 'image/jpeg',
              marca: activeMarca,
              lineaHint: activeMarca,
              pageNumber: pageNum,
            });

            if (json.skipPage || !Array.isArray(json.rules) || json.rules.length === 0) {
              return { skipPage: true, items: [], rules: [] };
            }

            const mappedRules = json.rules
              .map((raw, idx) =>
                normalizeExtractedDiscountRule(raw, {
                  marca: activeMarca,
                  defaultLinea: activeMarca,
                  sourcePage: pageNum,
                  index: idx,
                })
              )
              .filter((r): r is DiscountRuleRecord => Boolean(r));

            return { skipPage: mappedRules.length === 0, items: [], rules: mappedRules };
          }

          const json = await extractCatalogPageWithGemini({
            imageBase64: dataUrl,
            mimeType: 'image/jpeg',
            mode: activeMode,
            marca: activeMarca,
            pageNumber: pageNum,
          });

          if (json.skipPage || !Array.isArray(json.items) || json.items.length === 0) {
            return { skipPage: true, items: [], rules: [] };
          }

          // Cache rendered page preview (bounded to 60 pages for 300+ page catalogs) so admin can fine-tune crops manually
          if (pagePreviewMapRef.current.size >= 60 && !pagePreviewMapRef.current.has(pageNum)) {
            const oldestKey = pagePreviewMapRef.current.keys().next().value;
            if (typeof oldestKey === 'number') {
              pagePreviewMapRef.current.delete(oldestKey);
            }
          }
          pagePreviewMapRef.current.set(pageNum, dataUrl);

          const isHardwarePage = Boolean(json.esPaginaHerrajes);

          const mappedRaw: ExtractedCatalogItem[] = json.items
            .map((raw, idx): ExtractedCatalogItem | null => {
              let boxRaw = parseRawBox2d(raw.box_2d);
              // Single-item page fallback so a full-page photo/drawing never falls back to "Sin img"
              if (!boxRaw && json.items.length === 1) {
                boxRaw = [40, 40, 960, 960];
              }
              const classifiedMode = classifyCatalogExtractedItemMode(raw, activeMode, {
                marca: activeMarca,
                isHardwarePage,
              });
              const cropped = cropCleanItemImageFromCanvas(canvas, boxRaw, classifiedMode);
              return normalizeExtractedCatalogItem(raw, {
                mode: activeMode,
                marca: activeMarca,
                pageNumber: pageNum,
                index: idx,
                box_2d: boxRaw,
                imagenDataUrl: cropped,
                autoClassify: true,
                isHardwarePage,
              });
            })
            .filter((x): x is ExtractedCatalogItem => Boolean(x));

          const orderedRaw = sortCatalogItemsReadingOrder(mappedRaw);
          const mapped = consolidateCatalogSessionItems(orderedRaw).items;

          return { skipPage: mapped.length === 0, items: mapped, rules: [] };
        } catch (err) {
          lastError = err instanceof Error ? err : new Error(String(err));
          // Immediate brake on 429 / RESOURCE_EXHAUSTED (daily quota reached): ZERO retries
          if (isRateLimitError(err)) {
            throw lastError;
          }
          // Do not burn retries on permanent auth/API-key configuration errors
          if (isPermanentAuthOrConfigError(err)) {
            throw lastError;
          }
          if (attempt < maxAttempts && !pauseRequestedRef.current) {
            const waitMs = computeRetryDelayMs(err, attempt);
            setStatusMessage(
              `Reintentando página ${pageNum} (intento ${attempt + 1}/${maxAttempts})...`
            );
            const keptRunning = await interruptibleSleep(
              waitMs,
              () => pauseRequestedRef.current
            );
            if (!keptRunning) {
              throw lastError;
            }
          }
        }
      }

      throw lastError || new Error(`Error al procesar página ${pageNum}`);
    },
    []
  );

  const flushAutosaveToFirestore = useCallback(
    async (params: {
      activeMode: CatalogImporterMode;
      activeMarca: string;
      fileName: string;
      fileSizeBytes: number;
      fileFingerprint: string;
      totalPages: number;
      upToPage: number;
      saveItems: boolean;
    }): Promise<void> => {
      const pagesToPersist = Array.from(new Set(newlyProcessedPagesRef.current));
      const pendingItems = params.saveItems ? [...unsavedItemsBufferRef.current] : [];
      const pendingRules = params.saveItems ? [...unsavedRulesBufferRef.current] : [];

      if (pagesToPersist.length === 0 && pendingItems.length === 0 && pendingRules.length === 0) {
        return;
      }

      let deltaPiezas = 0;
      let deltaNuevos = 0;
      let deltaActualizados = 0;

      try {
        if (params.saveItems && params.activeMode !== 'descuentos' && pendingItems.length > 0) {
          const split = partitionCatalogItemsByMode(pendingItems);
          if (split.perfiles.length > 0) {
            const resP = await saveCatalogItemsMerge({
              mode: 'perfiles',
              items: split.perfiles,
              existingIds: existingPerfilesIdsRef.current,
              sourceFileName: params.fileName,
            });
            deltaPiezas += resP.totalSaved;
            deltaNuevos += resP.nuevos;
            deltaActualizados += resP.actualizados;
            const nextP = new Set(existingPerfilesIdsRef.current);
            for (const it of split.perfiles) {
              if (it.clave.trim() && it.nombre.trim()) {
                nextP.add(buildCatalogDocId(it.marca, it.clave));
              }
            }
            existingPerfilesIdsRef.current = nextP;
            setExistingPerfilesIds(nextP);
            if (params.activeMode === 'perfiles') {
              existingIdsRef.current = nextP;
              setExistingIds(nextP);
            }
          }
          if (split.herrajes.length > 0) {
            const resH = await saveCatalogItemsMerge({
              mode: 'herrajes',
              items: split.herrajes,
              existingIds: existingHerrajesIdsRef.current,
              sourceFileName: params.fileName,
            });
            deltaPiezas += resH.totalSaved;
            deltaNuevos += resH.nuevos;
            deltaActualizados += resH.actualizados;
            const nextH = new Set(existingHerrajesIdsRef.current);
            for (const it of split.herrajes) {
              if (it.clave.trim() && it.nombre.trim()) {
                nextH.add(buildCatalogDocId(it.marca, it.clave));
              }
            }
            existingHerrajesIdsRef.current = nextH;
            setExistingHerrajesIds(nextH);
            if (params.activeMode === 'herrajes') {
              existingIdsRef.current = nextH;
              setExistingIds(nextH);
            }
          }
          unsavedItemsBufferRef.current = [];
          if (deltaPiezas > 0) {
            window.dispatchEvent(new CustomEvent('aluminero:cloud-catalog-updated'));
          }
        } else if (params.saveItems && params.activeMode === 'descuentos' && pendingRules.length > 0) {
          const res = await saveDiscountRulesMerge({
            rules: pendingRules,
            existingIds: existingIdsRef.current,
            sourceFileName: params.fileName,
          });
          deltaPiezas = res.totalSaved;
          deltaNuevos = res.nuevos;
          deltaActualizados = res.actualizados;
          unsavedRulesBufferRef.current = [];
        }

        const updatedRecord = await upsertCatalogImportHistoryProgress({
          existingHistory: importHistoryRef.current,
          fileName: params.fileName,
          fileSizeBytes: params.fileSizeBytes,
          totalPages: params.totalPages,
          fileFingerprint: params.fileFingerprint,
          marca: params.activeMarca,
          mode: params.activeMode,
          newlyProcessedPages: pagesToPersist,
          deltaPiezas,
          deltaNuevos,
          deltaActualizados,
        });

        newlyProcessedPagesRef.current = [];

        if (updatedRecord) {
          const nextHistory = [
            updatedRecord,
            ...importHistoryRef.current.filter((r) => r.id !== updatedRecord.id),
          ];
          importHistoryRef.current = nextHistory;
          setImportHistory(nextHistory);
        }

        if (params.saveItems) {
          setAutosaveStatus((prev) => ({
            savedPieces: (prev?.savedPieces || 0) + deltaPiezas,
            upToPage: params.upToPage,
            timestamp: Date.now(),
          }));
        }
      } catch (err) {
        console.warn('[CatalogImporter] Auto-guardado en Firestore omitido/diferido:', err);
        if (params.saveItems) {
          setAutosaveStatus((prev) => ({
            savedPieces: prev?.savedPieces || 0,
            upToPage: params.upToPage,
            timestamp: Date.now(),
            warning:
              'Respaldo local activo (inicia sesión como Admin en Firebase para auto-respaldar en la nube).',
          }));
        }
      }
    },
    []
  );

  const runProcessingLoop = useCallback(
    async (params: {
      files: File[];
      startPage: number;
      endPage?: number;
      rangeStartPage?: number;
      totalPages: number;
      fingerprint: string;
      activeMode: CatalogImporterMode;
      activeMarca: string;
      initialItems: ExtractedCatalogItem[];
      initialSkipped: number[];
      initialFailed: number[];
      skipPreviouslyProcessedOverride?: boolean;
    }) => {
      const {
        files,
        startPage,
        endPage,
        rangeStartPage,
        totalPages,
        fingerprint,
        activeMode,
        activeMarca,
        initialItems,
        initialSkipped,
        initialFailed,
        skipPreviouslyProcessedOverride,
      } = params;

      const safeTotalPages = Math.max(1, totalPages);
      const effectiveRangeStart = Math.max(
        1,
        Math.min(safeTotalPages, rangeStartPage ?? startPage)
      );
      const effectiveEndPage = Math.max(
        effectiveRangeStart,
        Math.min(safeTotalPages, endPage ?? safeTotalPages)
      );
      const loopStartPage = Math.max(effectiveRangeStart, Math.min(effectiveEndPage, startPage));
      const isCustomBlock = effectiveRangeStart > 1 || effectiveEndPage < safeTotalPages;
      const rangeBadge = isCustomBlock
        ? ` (bloque ${effectiveRangeStart}–${effectiveEndPage} de ${safeTotalPages})`
        : '';

      const primaryFile = files[0];
      const totalSizeBytes = files.reduce((a, f) => a + f.size, 0);
      const isPdf = files.length === 1 && isPdfFile(primaryFile);
      const shouldSkipAlreadyRead =
        skipPreviouslyProcessedOverride !== undefined
          ? skipPreviouslyProcessedOverride
          : skipPreviouslyProcessed;

      const fileMemory = aggregateProcessedPagesForFile(
        importHistoryRef.current,
        fingerprint,
        primaryFile.name,
        totalSizeBytes,
        safeTotalPages
      );
      const plan = buildPagesToProcessPlan({
        startPage: loopStartPage,
        endPage: effectiveEndPage,
        previouslyProcessedPages: fileMemory.processedPages,
        skipPreviouslyProcessed: shouldSkipAlreadyRead,
      });

      pauseRequestedRef.current = false;
      setActiveRangeStart(effectiveRangeStart);
      setActiveRangeEnd(effectiveEndPage);
      setIsProcessing(true);
      setIsPaused(false);
      setQuotaLimitAlert(null);
      setLastTechnicalError(null);
      setSkippedAlreadyReadCount(plan.skippedAlreadyProcessed.length);
      itemsRef.current = [...initialItems];
      skippedRef.current = [...initialSkipped];
      failedRef.current = [...initialFailed];
      pagesProcessedSinceAutosaveRef.current = 0;
      newlyProcessedPagesRef.current = [];
      let consecutiveFailures = 0;

      if (plan.pagesToProcess.length === 0) {
        setIsProcessing(false);
        setIsPaused(false);
        setCurrentPage(effectiveEndPage);
        setStatusMessage(
          `Todas las páginas del bloque ${loopStartPage}–${effectiveEndPage} ya fueron procesadas anteriormente (${plan.skippedAlreadyProcessed.length} omitidas sin gastar cuota).`
        );
        onShowToast(
          `ℹ️ Las ${plan.skippedAlreadyProcessed.length} páginas del rango ${loopStartPage}–${effectiveEndPage} ya estaban procesadas. Desmarca "Omitir páginas ya procesadas anteriormente" si deseas releerlas.`
        );
        return;
      }

      try {
        if (isPdf && !pdfDocRef.current) {
          const arrayBuf = await primaryFile.arrayBuffer();
          pdfDocRef.current = await loadPdfDocumentResilient(arrayBuf);
        }

        for (let idx = 0; idx < plan.pagesToProcess.length; idx++) {
          const pageNum = plan.pagesToProcess[idx];
          const isLastPlannedPage = idx === plan.pagesToProcess.length - 1;

          if (pauseRequestedRef.current) {
            await flushAutosaveToFirestore({
              activeMode,
              activeMarca,
              fileName: primaryFile.name,
              fileSizeBytes: totalSizeBytes,
              fileFingerprint: fingerprint,
              totalPages: safeTotalPages,
              upToPage: Math.max(effectiveRangeStart, pageNum - 1),
              saveItems: false,
            });
            setIsPaused(true);
            setIsProcessing(false);
            setStatusMessage(
              `Pausado en página ${pageNum} de ${effectiveEndPage}${rangeBadge}. Puedes reanudar donde se quedó.`
            );
            return;
          }

          // Automatic safe pause at >= 90% of daily quota (300 scans or daily volume) so quota is never exhausted
          const preScanQuotaEval = evaluateDailyCatalogQuotaStatus(dailyQuotaRef.current);
          if (preScanQuotaEval.shouldAutoPause) {
            const lastDonePage = Math.max(0, pageNum - 1);
            const safePauseMsg = `⏸️ Pausa automática segura al ${preScanQuotaEval.effectiveLoadPct}% de tu cuota diaria (${preScanQuotaEval.scansToday}/${preScanQuotaEval.scanLimit} escaneos hoy). Avance guardado en Firestore; continúa desde la página ${pageNum} al reiniciarse la cuota.`;
            await flushAutosaveToFirestore({
              activeMode,
              activeMarca,
              fileName: primaryFile.name,
              fileSizeBytes: totalSizeBytes,
              fileFingerprint: fingerprint,
              totalPages: safeTotalPages,
              upToPage: lastDonePage,
              saveItems: true,
            });
            persistSessionSnapshot({
              mode: activeMode,
              marca: activeMarca,
              fileName: primaryFile.name,
              fileSizeBytes: totalSizeBytes,
              fileFingerprint: fingerprint,
              totalPages: safeTotalPages,
              currentPage: lastDonePage,
              rangeStartPage: effectiveRangeStart,
              rangeEndPage: effectiveEndPage,
              skippedPages: skippedRef.current,
              failedPages: failedRef.current,
              items: itemsRef.current,
            });
            setQuotaLimitAlert({
              nextPage: pageNum,
              message: safePauseMsg,
              rawMessage: `AUTO_PAUSE_90_PCT (${preScanQuotaEval.effectiveLoadPct}%)`,
            });
            setPageRangeStartInput(String(pageNum));
            setIsPaused(true);
            setIsProcessing(false);
            setStatusMessage(safePauseMsg);
            onShowToast(safePauseMsg);
            return;
          }

          setCurrentPage(pageNum);
          setStatusMessage(
            `Procesando página ${pageNum} de ${effectiveEndPage}${rangeBadge}... (${itemsRef.current.length} piezas detectadas${
              plan.skippedAlreadyProcessed.length > 0 ? ` · ${plan.skippedAlreadyProcessed.length} ya leídas omitidas` : ''
            })`
          );

          let pageSucceeded = false;
          let canvas: HTMLCanvasElement | null = null;
          let pdfPage: any = null;
          try {
            if (isPdf) {
              pdfPage = await pdfDocRef.current.getPage(pageNum);
              const baseViewport = pdfPage.getViewport({ scale: 1 });
              const safeScale = computeSafePdfRenderScale(
                baseViewport.width,
                baseViewport.height,
                CATALOG_PDF_RENDER_SCALE
              );
              const viewport = pdfPage.getViewport({ scale: safeScale });
              canvas = document.createElement('canvas');
              canvas.width = Math.max(1, Math.round(viewport.width));
              canvas.height = Math.max(1, Math.round(viewport.height));
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (!ctx) throw new Error('No se pudo inicializar el canvas 2D para renderizar el PDF.');
              ctx.fillStyle = '#FFFFFF';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              await pdfPage.render({ canvas, canvasContext: ctx, viewport }).promise;
            } else {
              const imgFile = files[pageNum - 1];
              canvas = await loadImageFileToCanvas(imgFile);
            }

            const result = await extractSingleCanvasWithRetry(
              canvas,
              pageNum,
              activeMode,
              activeMarca
            );

            pageSucceeded = true;
            consecutiveFailures = evaluateConsecutiveFailureState(
              consecutiveFailures,
              true
            ).consecutiveFailures;

            newlyProcessedPagesRef.current.push(pageNum);
            pagesProcessedSinceAutosaveRef.current += 1;

            const extractedCountOnPage =
              activeMode === 'descuentos' ? result.rules.length : result.items.length;
            const estimatedPayloadBytes =
              Math.round((canvas?.width || 900) * (canvas?.height || 1200) * 0.12) +
              result.items.reduce((acc, it) => acc + (it.imagenDataUrl?.length || 1200), 0);
            const nextQuota = recordDailyCatalogScan(dailyQuotaRef.current, {
              scans: 1,
              piecesExtracted: extractedCountOnPage,
              payloadBytes: estimatedPayloadBytes,
            });
            dailyQuotaRef.current = nextQuota;
            saveDailyCatalogQuota(nextQuota);
            setDailyQuota(nextQuota);
            const postScanQuotaEval = evaluateDailyCatalogQuotaStatus(nextQuota);
            if (postScanQuotaEval.isWarning && !dailyQuotaWarningNotifiedRef.current) {
              dailyQuotaWarningNotifiedRef.current = true;
              onShowToast(
                `⚠️ Alerta amarilla de cuota diaria (${postScanQuotaEval.effectiveLoadPct}% · ${postScanQuotaEval.scansToday}/${postScanQuotaEval.scanLimit} escaneos). Se pausará automáticamente al llegar al ${CATALOG_DAILY_VOLUME_PAUSE_PCT}%.`
              );
            }

            if (result.skipPage) {
              skippedRef.current = Array.from(new Set([...skippedRef.current, pageNum]));
              setSkippedPages([...skippedRef.current]);
            } else if (activeMode === 'descuentos' && result.rules.length > 0) {
              discountRulesRef.current = deduplicateDiscountRulesAcrossPages([
                ...discountRulesRef.current,
                ...result.rules,
              ]);
              unsavedRulesBufferRef.current = deduplicateDiscountRulesAcrossPages([
                ...unsavedRulesBufferRef.current,
                ...result.rules,
              ]);
              setDiscountRules([...discountRulesRef.current]);
            } else if (result.items.length > 0) {
              itemsRef.current = consolidateCatalogSessionItems([
                ...itemsRef.current,
                ...result.items,
              ]).items;
              unsavedItemsBufferRef.current = consolidateCatalogSessionItems([
                ...unsavedItemsBufferRef.current,
                ...result.items,
              ]).items;
              setItems([...itemsRef.current]);
            }
          } catch (pageErr) {
            const exactMessage =
              pageErr instanceof Error
                ? pageErr.message
                : String(pageErr || 'Error desconocido al procesar la página');
            console.warn(`[CatalogImporter] Falló página ${pageNum}:`, pageErr);

            // IMMEDIATE BRAKE on 429 / RESOURCE_EXHAUSTED: stop on the VERY FIRST error without retrying or advancing
            if (isRateLimitError(pageErr)) {
              const quotaMsg = formatQuotaExhaustedMessage(pageNum);
              const lastCompletedPage = Math.max(0, pageNum - 1);
              setQuotaLimitAlert({
                nextPage: pageNum,
                message: quotaMsg,
                rawMessage: exactMessage,
              });
              setCurrentPage(lastCompletedPage);
              setPageRangeStartInput(String(pageNum));
              setIsProcessing(false);
              setIsPaused(true);
              setStatusMessage(quotaMsg);

              // Persist session snapshot pointing right before the failed page so resume starts at pageNum
              persistSessionSnapshot({
                mode: activeMode,
                marca: activeMarca,
                fileName: primaryFile.name,
                fileSizeBytes: totalSizeBytes,
                fileFingerprint: fingerprint,
                totalPages: safeTotalPages,
                currentPage: lastCompletedPage,
                rangeStartPage: effectiveRangeStart,
                rangeEndPage: effectiveEndPage,
                skippedPages: skippedRef.current,
                failedPages: failedRef.current,
                items: itemsRef.current,
              });

              // Also flush already-completed pages prior to pageNum to Firestore history so memory stays intact
              await flushAutosaveToFirestore({
                activeMode,
                activeMarca,
                fileName: primaryFile.name,
                fileSizeBytes: totalSizeBytes,
                fileFingerprint: fingerprint,
                totalPages: safeTotalPages,
                upToPage: lastCompletedPage,
                saveItems: false,
              });

              onShowToast(quotaMsg);
              return;
            }

            failedRef.current = Array.from(new Set([...failedRef.current, pageNum]));
            setFailedPages([...failedRef.current]);

            const failState = evaluateConsecutiveFailureState(
              consecutiveFailures,
              false,
              CATALOG_MAX_CONSECUTIVE_FAILURES
            );
            consecutiveFailures = failState.consecutiveFailures;
            setLastTechnicalError({
              page: pageNum,
              message: exactMessage,
              consecutiveCount: consecutiveFailures,
              aborted: failState.shouldAbort,
            });

            if (failState.shouldAbort) {
              setIsProcessing(false);
              setIsPaused(true);
              setStatusMessage(
                `Avance automático detenido tras ${CATALOG_MAX_CONSECUTIVE_FAILURES} fallos consecutivos (página ${pageNum}).`
              );
              if (itemsRef.current.length === 0) {
                clearCatalogImportSession();
                setSavedSession(null);
              } else {
                persistSessionSnapshot({
                  mode: activeMode,
                  marca: activeMarca,
                  fileName: primaryFile.name,
                  fileSizeBytes: totalSizeBytes,
                  fileFingerprint: fingerprint,
                  totalPages: safeTotalPages,
                  currentPage: Math.max(0, pageNum - 1),
                  rangeStartPage: effectiveRangeStart,
                  rangeEndPage: effectiveEndPage,
                  skippedPages: skippedRef.current,
                  failedPages: failedRef.current,
                  items: itemsRef.current,
                });
              }
              await flushAutosaveToFirestore({
                activeMode,
                activeMarca,
                fileName: primaryFile.name,
                fileSizeBytes: totalSizeBytes,
                fileFingerprint: fingerprint,
                totalPages: safeTotalPages,
                upToPage: Math.max(0, pageNum - 1),
                saveItems: false,
              });
              onShowToast(
                `⛔ Detenido tras ${CATALOG_MAX_CONSECUTIVE_FAILURES} fallos consecutivos: ${exactMessage}`
              );
              return;
            }
          } finally {
            // Release mobile canvas & PDF page memory immediately after each page
            if (pdfPage && typeof pdfPage.cleanup === 'function') {
              try {
                pdfPage.cleanup();
              } catch {
                // ignore cleanup failures
              }
            }
            if (canvas) {
              canvas.width = 0;
              canvas.height = 0;
            }
          }

          if (itemsRef.current.length > 0 || newlyProcessedPagesRef.current.length > 0) {
            persistSessionSnapshot({
              mode: activeMode,
              marca: activeMarca,
              fileName: primaryFile.name,
              fileSizeBytes: totalSizeBytes,
              fileFingerprint: fingerprint,
              totalPages: safeTotalPages,
              currentPage: pageNum,
              rangeStartPage: effectiveRangeStart,
              rangeEndPage: effectiveEndPage,
              skippedPages: skippedRef.current,
              failedPages: failedRef.current,
              items: itemsRef.current,
            });
          }

          // AUTO-SAVE EVERY 15 PROCESSED PAGES to Firestore (merge: true by marca_clave, zero duplicates)
          if (
            pageSucceeded &&
            shouldTriggerCatalogAutosave(
              pagesProcessedSinceAutosaveRef.current,
              CATALOG_AUTOSAVE_PAGE_INTERVAL
            )
          ) {
            setStatusMessage(
              `💾 Auto-guardando avance en Firestore (cada ${CATALOG_AUTOSAVE_PAGE_INTERVAL} páginas · pág. ${pageNum})...`
            );
            await flushAutosaveToFirestore({
              activeMode,
              activeMarca,
              fileName: primaryFile.name,
              fileSizeBytes: totalSizeBytes,
              fileFingerprint: fingerprint,
              totalPages: safeTotalPages,
              upToPage: pageNum,
              saveItems: true,
            });
            pagesProcessedSinceAutosaveRef.current = 0;
          }

          // Pace Gemini Vision calls with a 1.5s pause between pages to prevent 429 rate limits
          if (!isLastPlannedPage && !pauseRequestedRef.current) {
            if (pageSucceeded) {
              setStatusMessage(
                `Página ${pageNum}/${effectiveEndPage}${rangeBadge} lista (${itemsRef.current.length} piezas). Pausa de ritmo 1.5 s...`
              );
            }
            const keptRunning = await interruptibleSleep(
              CATALOG_PAGE_DELAY_MS,
              () => pauseRequestedRef.current
            );
            if (!keptRunning) {
              await flushAutosaveToFirestore({
                activeMode,
                activeMarca,
                fileName: primaryFile.name,
                fileSizeBytes: totalSizeBytes,
                fileFingerprint: fingerprint,
                totalPages: safeTotalPages,
                upToPage: pageNum,
                saveItems: false,
              });
              setIsPaused(true);
              setIsProcessing(false);
              setStatusMessage(
                `Pausado tras página ${pageNum} de ${effectiveEndPage}${rangeBadge}. Puedes reanudar donde se quedó.`
              );
              return;
            }
          }
        }

        // Persist remaining processed pages memory to Firestore at end of range
        await flushAutosaveToFirestore({
          activeMode,
          activeMarca,
          fileName: primaryFile.name,
          fileSizeBytes: totalSizeBytes,
          fileFingerprint: fingerprint,
          totalPages: safeTotalPages,
          upToPage: effectiveEndPage,
          saveItems: false,
        });

        setCurrentPage(effectiveEndPage);
        setIsProcessing(false);
        setIsPaused(false);
        const blockLabel = isCustomBlock
          ? `bloque págs. ${effectiveRangeStart}–${effectiveEndPage} de ${safeTotalPages}`
          : `${safeTotalPages} páginas revisadas`;
        if (activeMode === 'descuentos') {
          if (discountRulesRef.current.length === 0) {
            setStatusMessage(
              `Lectura terminada sin reglas de descuento detectadas (${blockLabel}).`
            );
            onShowToast('⚠️ No se detectaron tablas o fórmulas de descuento en el rango seleccionado.');
          } else {
            setStatusMessage(
              `Lectura completada (${blockLabel}) · ${discountRulesRef.current.length} regla(s) de descuento detectadas.`
            );
            onShowToast(
              `✅ ${discountRulesRef.current.length} regla(s) de descuento detectadas para verificar y aplicar`,
              true
            );
          }
        } else if (itemsRef.current.length === 0) {
          clearCatalogImportSession();
          setSavedSession(null);
          setStatusMessage(
            `Lectura terminada sin piezas detectadas (${blockLabel}). Páginas registradas en memoria para no repetirlas.`
          );
          onShowToast('⚠️ No se detectaron fichas de producto en el rango seleccionado (se omitieron índices/portadas).');
        } else {
          setStatusMessage(
            `Lectura completada (${blockLabel}) · ${itemsRef.current.length} piezas detectadas.`
          );
          onShowToast(
            `✅ Lectura lista: ${itemsRef.current.length} pieza(s) detectadas para revisar y guardar`,
            true
          );
        }
      } catch (err) {
        setIsProcessing(false);
        const msg = err instanceof Error ? err.message : 'Error al leer el catálogo';
        setLastTechnicalError({
          page: Math.max(1, loopStartPage),
          message: msg,
          consecutiveCount: CATALOG_MAX_CONSECUTIVE_FAILURES,
          aborted: true,
        });
        setStatusMessage(`Error: ${msg}`);
        onShowToast(msg);
      }
    },
    [
      extractSingleCanvasWithRetry,
      flushAutosaveToFirestore,
      persistSessionSnapshot,
      skipPreviouslyProcessed,
      onShowToast,
    ]
  );

  const inspectAndPrepareFiles = async (files: File[]) => {
    if (files.length === 0) return;
    if (!marca.trim()) {
      onShowToast('Escribe primero la Marca / Proveedor antes de procesar el catálogo');
      return;
    }

    const primaryFile = files[0];
    const isPdf = files.length === 1 && isPdfFile(primaryFile);
    const totalSizeBytes = files.reduce((a, f) => a + f.size, 0);

    setSelectedFiles(files);
    pdfDocRef.current = null;
    setLastTechnicalError(null);
    setQuotaLimitAlert(null);
    setAutosaveStatus(null);
    setSkippedAlreadyReadCount(0);
    setStatusMessage('Calculando huella del archivo, detectando páginas y consultando memoria en Firestore...');

    try {
      let totalPages = files.length;
      let bufForHash: ArrayBuffer | null = null;

      if (isPdf) {
        bufForHash = await primaryFile.arrayBuffer();
        const pdfDoc = await loadPdfDocumentResilient(bufForHash);
        pdfDocRef.current = pdfDoc;
        totalPages = pdfDoc.numPages;
      } else {
        bufForHash = await primaryFile.arrayBuffer();
      }

      const fp = await computeFileFingerprint(
        bufForHash,
        primaryFile.name,
        totalSizeBytes,
        totalPages
      );
      setFileFingerprint(fp);
      setFileTotalPages(totalPages);

      // Leer historial desde caché inteligente TTL 12h (0 lecturas extra en Firestore si ya está en caché)
      let currentHistory = importHistoryRef.current;
      try {
        currentHistory = await fetchCatalogImportHistory(false);
        importHistoryRef.current = currentHistory;
        setImportHistory(currentHistory);
      } catch {
        // Use already-loaded history if offline/unauthenticated
      }

      const memory = aggregateProcessedPagesForFile(
        currentHistory,
        fp,
        primaryFile.name,
        totalSizeBytes,
        totalPages
      );

      // Suggest next pending page automatically when returning to the same PDF
      if (memory.hasPageMemory && !memory.allPagesProcessed) {
        const suggestedStart = memory.nextPendingPage;
        setPageRangeStartInput(String(suggestedStart));
        setPageRangeEndInput(String(totalPages));
        setActiveRangeStart(suggestedStart);
        setActiveRangeEnd(totalPages);
        setCurrentPage(0);
        setIsPaused(false);
        setStatusMessage(
          `PDF detectado (${totalPages} páginas) · Ya procesadas ${memory.processedCount}/${totalPages} págs. (${memory.rangesLabel}). Sugerido continuar desde la página ${suggestedStart}. Ajusta el rango y pulsa "Procesar".`
        );
        onShowToast(
          `📚 Memoria detectada: ${memory.processedCount}/${totalPages} páginas ya leídas. Sugerido iniciar en página ${suggestedStart}.`,
          true
        );
        return;
      }

      const duplicate = findDuplicateCatalogImport(
        currentHistory,
        fp,
        primaryFile.name,
        totalSizeBytes,
        totalPages
      );

      if (duplicate && (!memory.hasPageMemory || memory.allPagesProcessed)) {
        setPageRangeStartInput('1');
        setPageRangeEndInput(String(totalPages));
        setActiveRangeStart(1);
        setActiveRangeEnd(totalPages);
        setStatusMessage(
          `Archivo repetido detectado (${totalPages} páginas). Esperando confirmación del administrador.`
        );
        setDuplicateAlert({
          record: duplicate,
          files,
          fingerprint: fp,
          totalPages,
        });
        return;
      }

      // Brand-new PDF -> pre-fill Página inicial & Página final and let admin confirm/adjust range before spending quota
      const resolvedRange = resolveCatalogPageRange(
        totalPages,
        pageRangeStartInput || '1',
        pageRangeEndInput || String(totalPages)
      );
      setPageRangeStartInput(String(resolvedRange.startPage));
      setPageRangeEndInput(String(resolvedRange.endPage));
      setActiveRangeStart(resolvedRange.startPage);
      setActiveRangeEnd(resolvedRange.endPage);
      setCurrentPage(0);
      setIsPaused(false);
      setStatusMessage(
        `Archivo listo: ${totalPages} páginas detectadas. Ajusta "Página inicial" y "Página final" si lo deseas y pulsa "▶️ Procesar páginas ${resolvedRange.startPage} → ${resolvedRange.endPage}".`
      );
      onShowToast(
        `📄 ${totalPages} páginas detectadas. Confirma el rango y pulsa "Procesar" para iniciar.`,
        true
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo leer el archivo seleccionado';
      setLastTechnicalError({
        page: 1,
        message: msg,
        consecutiveCount: 1,
        aborted: true,
      });
      setStatusMessage(`Error: ${msg}`);
      onShowToast(msg);
    }
  };

  const handleProcessLoadedRange = async () => {
    if (selectedFiles.length === 0 || fileTotalPages <= 0 || isProcessing) return;
    if (!marca.trim()) {
      onShowToast('Escribe primero la Marca / Proveedor antes de procesar el rango');
      return;
    }
    const resolvedRange = resolveCatalogPageRange(
      fileTotalPages,
      pageRangeStartInput,
      pageRangeEndInput
    );
    setPageRangeStartInput(String(resolvedRange.startPage));
    setPageRangeEndInput(String(resolvedRange.endPage));
    pagePreviewMapRef.current.clear();
    unsavedItemsBufferRef.current = [];
    unsavedRulesBufferRef.current = [];
    newlyProcessedPagesRef.current = [];
    pagesProcessedSinceAutosaveRef.current = 0;
    setQuotaLimitAlert(null);
    // Conserva los resultados acumulados de la sesión en un único bloque consolidado (sin duplicar).
    const existingSessionItems = mode === 'descuentos' ? [] : itemsRef.current;
    setSkippedPages([]);
    setFailedPages([]);
    setCurrentPage(0);
    await runProcessingLoop({
      files: selectedFiles,
      startPage: resolvedRange.startPage,
      rangeStartPage: resolvedRange.startPage,
      endPage: resolvedRange.endPage,
      totalPages: fileTotalPages,
      fingerprint: fileFingerprint,
      activeMode: mode,
      activeMarca: marca.trim(),
      initialItems: existingSessionItems,
      initialSkipped: [],
      initialFailed: [],
    });
  };

  const handlePause = () => {
    pauseRequestedRef.current = true;
    setStatusMessage('Pausando al terminar la página en curso...');
  };

  const handleResume = async () => {
    if (selectedFiles.length === 0) {
      onShowToast('Vuelve a seleccionar el mismo PDF para reanudar donde se quedó');
      fileInputRef.current?.click();
      return;
    }
    const effectiveStart = Math.max(1, activeRangeStart || 1);
    const effectiveEnd =
      activeRangeEnd > 0 ? Math.min(fileTotalPages, activeRangeEnd) : fileTotalPages;
    const nextStart = quotaLimitAlert
      ? Math.min(effectiveEnd, Math.max(effectiveStart, quotaLimitAlert.nextPage))
      : Math.min(effectiveEnd, Math.max(effectiveStart, currentPage + 1));
    await runProcessingLoop({
      files: selectedFiles,
      startPage: nextStart,
      rangeStartPage: effectiveStart,
      endPage: effectiveEnd,
      totalPages: fileTotalPages,
      fingerprint: fileFingerprint,
      activeMode: mode,
      activeMarca: marca.trim() || 'Proveedor',
      initialItems: items,
      initialSkipped: skippedPages,
      initialFailed: failedPages,
    });
  };

  const handleConfirmDiscardProgress = () => {
    pauseRequestedRef.current = false;
    clearCatalogImportSession();
    setSavedSession(null);
    setItems([]);
    itemsRef.current = [];
    setDiscountRules([]);
    discountRulesRef.current = [];
    unsavedItemsBufferRef.current = [];
    unsavedRulesBufferRef.current = [];
    newlyProcessedPagesRef.current = [];
    pagesProcessedSinceAutosaveRef.current = 0;
    pagePreviewMapRef.current.clear();
    setSelectedFiles([]);
    pdfDocRef.current = null;
    setFileFingerprint('');
    setFileTotalPages(0);
    setPageRangeStartInput('');
    setPageRangeEndInput('');
    setCurrentPage(0);
    setActiveRangeStart(1);
    setActiveRangeEnd(0);
    setSkippedPages([]);
    skippedRef.current = [];
    setSkippedAlreadyReadCount(0);
    setFailedPages([]);
    failedRef.current = [];
    setIsPaused(false);
    setIsProcessing(false);
    setQuotaLimitAlert(null);
    setAutosaveStatus(null);
    setLastTechnicalError(null);
    setStatusMessage('');
    setDiscardConfirmOpen(false);
    onShowToast(
      '🗑️ Avance descartado. El progreso temporal se reinició a cero (lo guardado en Firestore permanece intacto).'
    );
  };

  const handleRestoreSavedSession = () => {
    if (!savedSession) return;
    const restoredRangeStart = savedSession.rangeStartPage || 1;
    const restoredRangeEnd = savedSession.rangeEndPage || savedSession.totalPages;
    setMode(savedSession.mode);
    setMarca(savedSession.marca);
    setFileFingerprint(savedSession.fileFingerprint);
    setFileTotalPages(savedSession.totalPages);
    setActiveRangeStart(restoredRangeStart);
    setActiveRangeEnd(restoredRangeEnd);
    if (restoredRangeStart > 1 || restoredRangeEnd < savedSession.totalPages) {
      setPageRangeStartInput(String(restoredRangeStart));
      setPageRangeEndInput(String(restoredRangeEnd));
    }
    setCurrentPage(savedSession.currentPage);
    setSkippedPages(savedSession.skippedPages || []);
    setFailedPages(savedSession.failedPages || []);
    const restoredRaw = (savedSession.items || [])
      .map((it, idx) => {
        const itemMarca = it.marca || savedSession.marca || 'Proveedor';
        const effectiveMode = it.mode || savedSession.mode;
        return normalizeExtractedCatalogItem(it as unknown as Record<string, unknown>, {
          mode: effectiveMode,
          marca: itemMarca,
          pageNumber: Math.max(1, Number(it.sourcePage) || 1),
          index: idx,
          tempId: it.tempId || `restored_${idx}_${Date.now()}`,
          box_2d: it.box_2d,
          imagenDataUrl: it.imagenDataUrl,
          autoClassify: true,
        });
      })
      .filter((x): x is ExtractedCatalogItem => Boolean(x));
    const restoredItems = consolidateCatalogSessionItems(restoredRaw).items;
    setItems(restoredItems);
    setIsPaused(savedSession.currentPage < restoredRangeEnd);
    setStatusMessage(
      `Sesión recuperada: página ${savedSession.currentPage} de ${restoredRangeEnd} (${savedSession.totalPages} págs. totales · ${restoredItems.length} piezas).`
    );
    onShowToast(
      `Sesión recuperada con ${restoredItems.length} pieza(s). Puedes guardar o reanudar.`,
      true
    );
  };

  const handleUpdateItemField = (
    tempId: string,
    field: keyof ExtractedCatalogItem,
    value: unknown
  ) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.tempId !== tempId) return it;
        const next: ExtractedCatalogItem = { ...it, [field]: value };
        if (field === 'medidas') {
          const textVal = String(value ?? '');
          if (next.mode === 'perfiles') {
            const parsedDims = parseMedidasToDimensions(textVal);
            next.anchoPulg = parsedDims.anchoPulg;
            next.anchoMm = parsedDims.anchoMm;
            next.altoPulg = parsedDims.altoPulg;
            next.altoMm = parsedDims.altoMm;
          } else {
            next.presentacion = textVal;
          }
        }
        if (field === 'mode') {
          const targetMode = value === 'herrajes' ? 'herrajes' : 'perfiles';
          next.mode = targetMode;
          if (targetMode === 'herrajes') {
            next.categoria = next.categoria || inferHerrajeCategoriaFromFamilia(next.familia, next.nombre);
          } else {
            const parsedDims = parseMedidasToDimensions(next.medidas || '');
            next.anchoPulg = next.anchoPulg || parsedDims.anchoPulg;
            next.anchoMm = next.anchoMm ?? parsedDims.anchoMm;
            next.altoPulg = next.altoPulg || parsedDims.altoPulg;
            next.altoMm = next.altoMm ?? parsedDims.altoMm;
            next.largoBarra = next.largoBarra || '6.10 m';
            next.rolSistema =
              next.rolSistema ||
              detectPerfilRolSistema({ nombre: next.nombre, serie: next.serie });
          }
        }
        if ((field === 'nombre' || field === 'serie') && next.mode === 'perfiles' && !next.rolSistema) {
          const detectedRole = detectPerfilRolSistema({
            nombre: next.nombre,
            serie: next.serie,
          });
          if (detectedRole) next.rolSistema = detectedRole;
        }
        if (field === 'familia' && next.mode === 'herrajes') {
          const famVal = String(value ?? '').trim();
          next.familia = famVal || undefined;
          if (famVal) {
            next.serie = famVal;
            next.categoria = inferHerrajeCategoriaFromFamilia(famVal, next.categoria);
          }
        }
        next.docId = buildCatalogDocId(next.marca, next.clave);
        return next;
      })
    );
  };

  const handleDeleteItemRow = (tempId: string) => {
    setItems((prev) => prev.filter((it) => it.tempId !== tempId));
  };

  const handleAddManualRow = () => {
    const activeMarca = marca.trim() || 'Proveedor';
    const clave = `NEW-${items.length + 1}`;
    const newItem: ExtractedCatalogItem =
      mode === 'perfiles'
        ? {
            tempId: `manual_${Date.now()}`,
            docId: buildCatalogDocId(activeMarca, clave),
            mode: 'perfiles',
            marca: activeMarca,
            clave,
            nombre: 'Chambrana',
            serie: 'Corrediza Serie 3"',
            rolSistema: 'Marco / Chambrana',
            medidas: '3" [76.2 mm]',
            anchoPulg: '3"',
            anchoMm: 76.2,
            altoPulg: '',
            altoMm: null,
            sourcePage: Math.max(1, currentPage || 1),
          }
        : {
            tempId: `manual_${Date.now()}`,
            docId: buildCatalogDocId(activeMarca, clave),
            mode: 'herrajes',
            marca: activeMarca,
            clave,
            nombre: 'Nuevo herraje / insumo',
            serie: 'Bisagras',
            familia: 'Bisagras',
            medidas: 'pieza',
            categoria: 'herrajes',
            presentacion: 'pieza',
            acabadosColores: 'Acero Inox · Satín',
            aplicacion: '',
            sourcePage: Math.max(1, currentPage || 1),
          };
    setItems((prev) => [newItem, ...prev]);
  };

  const handleLoadCloudItemsForEdit = async () => {
    setLoadingCloudItems(true);
    try {
      if (mode === 'descuentos') {
        const cloudRules = await fetchAllDiscountRulesForAdmin();
        if (cloudRules.length === 0) {
          onShowToast('No hay reglas de descuento guardadas en la nube todavía.');
          return;
        }
        setDiscountRules(cloudRules);
        onShowToast(
          `📐 ${cloudRules.length} regla(s) de descuento cargadas desde Firestore para editar.`,
          true
        );
        return;
      }

      const cloudItems = await fetchCatalogItemsForEdit(mode);
      if (cloudItems.length === 0) {
        onShowToast(
          `No hay piezas guardadas en la nube para ${mode === 'perfiles' ? 'Perfiles' : 'Herrajes/Insumos'}.`
        );
        return;
      }
      const mergedCloud = consolidateCatalogSessionItems([...itemsRef.current, ...cloudItems]).items;
      setItems(mergedCloud);
      itemsRef.current = mergedCloud;
      if (!marca.trim() && cloudItems[0]?.marca) {
        setMarca(cloudItems[0].marca);
      }
      onShowToast(
        `📂 ${cloudItems.length} pieza(s) cargadas de la nube. Toca "✂️ Recortar / Ajustar" en cualquier fila y guarda sin duplicar.`,
        true
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'AUTH_REQUIRED'
          ? 'Inicia sesión como Administrador en Firebase para cargar registros existentes de la nube.'
          : err instanceof Error
            ? err.message
            : 'No se pudieron cargar los registros existentes de la nube.';
      onShowToast(msg);
    } finally {
      setLoadingCloudItems(false);
    }
  };

  const handleUpdateDiscountRule = (
    tempId: string,
    field: keyof DiscountRuleRecord,
    value: unknown
  ) => {
    setDiscountRules((prev) =>
      prev.map((r) => {
        if (r.tempId !== tempId) return r;
        const next: DiscountRuleRecord = { ...r, [field]: value };
        next.docId = buildDiscountRuleDocId(next.linea, next.tipoAbertura, next.perfil);
        return next;
      })
    );
  };

  const handleDeleteDiscountRuleRow = (tempId: string) => {
    setDiscountRules((prev) => prev.filter((r) => r.tempId !== tempId));
  };

  const handleAddManualDiscountRule = () => {
    const defaultLinea = marca.trim() || 'Línea Nacional 3"';
    const nextRule: DiscountRuleRecord = {
      tempId: `manual_rule_${Date.now()}`,
      docId: buildDiscountRuleDocId(defaultLinea, 'corrediza', 'zoclo'),
      linea: defaultLinea,
      tipoAbertura: 'corrediza',
      perfil: 'zoclo',
      formulaTexto: '(Ancho - 18 cm) / 2',
      descuentoAnchoMm: 180,
      descuentoAltoMm: null,
      cantidadPiezas: 2,
      activo: true,
      marca: marca.trim() || undefined,
      sourcePage: Math.max(1, currentPage || 1),
    };
    setDiscountRules((prev) => [nextRule, ...prev]);
  };

  const handleApplyDiscountRulesToApp = async () => {
    if (discountRules.length === 0) {
      onShowToast('No hay reglas de descuento para guardar');
      return;
    }
    setIsSavingRules(true);
    setSaveRulesProgress({ saved: 0, total: discountRules.length });
    try {
      const latestExisting = await fetchExistingCatalogIds('descuentos').catch(() => existingIds);
      const sourceFileName = selectedFiles[0]?.name || 'manual_descuentos.pdf';
      const result = await saveDiscountRulesMerge({
        rules: discountRules,
        existingIds: latestExisting,
        sourceFileName,
        onProgress: (saved, total) => setSaveRulesProgress({ saved, total }),
      });

      if (result.totalSaved > 0) {
        const totalSizeBytes = selectedFiles.reduce((a, f) => a + f.size, 0) || 0;
        const totalPages = Math.max(1, fileTotalPages || 1);
        const fp =
          fileFingerprint || `rules:${sourceFileName}|${totalSizeBytes}|${totalPages}|${Date.now()}`;
        await recordCatalogImportHistory({
          fileName: sourceFileName,
          fileSizeBytes: totalSizeBytes,
          totalPages,
          fileFingerprint: fp,
          marca: marca.trim() || discountRules[0]?.linea || 'Manual Descuentos',
          mode: 'descuentos',
          piezasRegistradas: result.totalSaved,
          nuevosCount: result.nuevos,
          actualizadosCount: result.actualizados,
          uploadedAt: Date.now(),
        });
      }

      // Immediately refresh active rules in memory and notify quoting/despiece engine
      const refreshed = await fetchAllDiscountRulesForAdmin().catch(() => discountRules);
      setActiveCloudDiscountRules(refreshed.filter((r) => r.activo !== false));
      window.dispatchEvent(new CustomEvent(DISCOUNT_RULES_UPDATED_EVENT));
      await loadHistoryAndExisting('descuentos');

      onShowToast(
        `✅ Reglas aplicadas en la app: ${result.nuevos} nuevas y ${result.actualizados} actualizadas en reglas_descuento_lineas.`,
        true
      );
    } catch (err) {
      onShowToast(
        err instanceof Error
          ? err.message
          : 'Error al guardar las reglas de descuento en Firestore.'
      );
    } finally {
      setIsSavingRules(false);
      setSaveRulesProgress(null);
    }
  };

  const handleConfirmCleanupResidues = async () => {
    setIsCleaningResidues(true);
    try {
      const report = await cleanupCatalogResidues();
      setSavedSession(null);
      await loadHistoryAndExisting(mode, true);
      window.dispatchEvent(new CustomEvent('aluminero:cloud-catalog-updated'));
      setCleanupModalOpen(false);
      onShowToast(
        `🧹 Limpieza completada: ${report.perfilesEliminados} perfiles y ${report.herrajesEliminados} herrajes incompletos eliminados, ${report.historialEliminado} registros de historial fallidos limpiados${report.borradorLocalLimpiado ? ', borrador local borrado' : ''}. Conservadas ${report.piezasValidasConservadas} piezas válidas.`,
        true
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'AUTH_REQUIRED'
          ? 'Inicia sesión como Administrador en Firebase para limpiar residuos del catálogo.'
          : err instanceof Error
            ? err.message
            : 'No se pudo completar la limpieza selectiva.';
      onShowToast(msg);
    } finally {
      setIsCleaningResidues(false);
    }
  };

  const handleBulkTagLineaNacional = async () => {
    setIsTaggingLineaNacional(true);
    setTagProgress({ done: 0, total: 0 });
    try {
      const res = await bulkTagExtrusionesAsLineaNacional((done, total) => {
        setTagProgress({ done, total });
      });
      window.dispatchEvent(new CustomEvent('aluminero:cloud-catalog-updated'));
      if (res.totalMatched === 0) {
        onShowToast('No se encontraron perfiles de Extrusiones Metálicas en catalogo_perfiles.');
      } else {
        onShowToast(
          `🏷️ Listo: ${res.updated} perfil(es) de Extrusiones Metálicas etiquetados como "Línea Nacional" (${res.alreadyTagged} ya etiquetados · ${res.totalMatched} totales intactos).`,
          true
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'AUTH_REQUIRED'
          ? 'Inicia sesión como Administrador en Firebase para etiquetar la marca en la nube.'
          : err instanceof Error
            ? err.message
            : 'No se pudo completar el etiquetado masivo.';
      onShowToast(msg);
    } finally {
      setIsTaggingLineaNacional(false);
      setTagProgress(null);
    }
  };

  const handleOrganizeAndCleanCatalogs = async () => {
    setIsOrganizingCatalogs(true);
    setOrganizeResult(null);
    setOrganizeProgress({ stage: 'Analizando catálogos en Firestore...', done: 0, total: 1 });
    try {
      const report = await organizeAndCleanCloudCatalogs((prog) => {
        setOrganizeProgress(prog);
      });
      setOrganizeResult(report);
      await loadHistoryAndExisting(mode, true);
      window.dispatchEvent(new CustomEvent('aluminero:cloud-catalog-updated'));
      onShowToast(report.summary, true);
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'AUTH_REQUIRED'
          ? 'Inicia sesión como Administrador en Firebase para ordenar y depurar los catálogos.'
          : err instanceof Error
            ? err.message
            : 'No se pudo completar la depuración de catálogos.';
      onShowToast(msg);
    } finally {
      setIsOrganizingCatalogs(false);
      setOrganizeProgress(null);
    }
  };

  const handlePublishGlobalCatalogAndImages = async () => {
    if (isPublishingGlobal || isProcessing || isSaving || isOrganizingCatalogs) return;
    setIsPublishingGlobal(true);
    setPublishGlobalResult(null);
    setPublishGlobalProgress({
      stage: 'Preparando perfiles y recortes WebP para todos los dispositivos...',
      done: 0,
      total: 1,
    });
    try {
      const sourceFileName = selectedFiles[0]?.name || savedSession?.fileName || 'catalogo.pdf';
      const result = await publishGlobalCatalogAndImages({
        pendingItems: mode === 'descuentos' ? [] : items,
        sourceFileName,
        onProgress: (p) => setPublishGlobalProgress(p),
      });
      setGlobalCatalogVersion(result.version);
      setPublishGlobalResult(result);
      onShowToast(
        `✅ Catálogo v${result.version} publicado globalmente: ${result.totalPublished} piezas (${result.totalWithImages} con recorte WebP) listas en todos los celulares.`,
        true
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'AUTH_REQUIRED'
          ? 'Inicia sesión como Administrador en Google/Firebase para publicar el catálogo global.'
          : err instanceof Error
            ? err.message
            : 'No se pudo publicar el catálogo global en Firestore.';
      onShowToast(msg);
    } finally {
      setIsPublishingGlobal(false);
      setPublishGlobalProgress(null);
    }
  };

  const handleDownloadUpdatedCatalogJson = async () => {
    try {
      const exported = await downloadUpdatedOfficialCatalogJson({
        version: publishGlobalResult?.version || globalCatalogVersion,
        perfiles: publishGlobalResult?.perfiles,
        herrajes: publishGlobalResult?.herrajes,
      });
      onShowToast(
        `✅ Descargado catalogos-oficiales.json (v${exported.version} · ${exported.totalItems} piezas, ${exported.totalWithImages} recortes WebP).`,
        true
      );
    } catch (err) {
      onShowToast(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el respaldo catalogos-oficiales.json.'
      );
    }
  };

  const handleRestoreCatalogJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isRestoringJson) return;

    setRestoreJsonError(null);
    setRestoreJsonResult(null);
    setRestoreJsonSummary(null);

    try {
      const text = await file.text();
      const parsed = parseAndValidateCatalogBackupJson(text);
      if (!parsed.ok) {
        setRestoreJsonError(parsed.error);
        onShowToast(parsed.error);
        return;
      }

      setRestoreJsonSummary(parsed.summaryText);
      setIsRestoringJson(true);
      setRestoreJsonProgress({
        stage: `${parsed.summaryText}. Fusionando sin duplicar...`,
        done: 0,
        total: Math.max(1, parsed.perfiles.length + parsed.herrajes.length + parsed.formulas.length),
      });

      const result = await restoreCatalogFromBackupJson(parsed, {
        sourceFileName: file.name,
        onProgress: (stage, done, total) => setRestoreJsonProgress({ stage, done, total }),
      });

      setGlobalCatalogVersion(result.version);
      setRestoreJsonResult(result);
      await loadHistoryAndExisting(mode, false);
      onShowToast(
        `✅ Catálogo restaurado correctamente desde JSON (${parsed.summaryText} · ${result.nuevos} nuevos, ${result.actualizados} fusionados).`,
        true
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo restaurar el respaldo JSON del catálogo.';
      setRestoreJsonError(msg);
      onShowToast(msg);
    } finally {
      setIsRestoringJson(false);
      setRestoreJsonProgress(null);
    }
  };

  const cropTargetItem = useMemo(
    () => (cropTargetTempId ? items.find((it) => it.tempId === cropTargetTempId) ?? null : null),
    [cropTargetTempId, items]
  );

  const cropModalSources = useMemo((): {
    primarySrc: string | null;
    initialBox2d?: [number, number, number, number];
    alternateSources: CropSourceOption[];
  } => {
    if (!cropTargetItem) {
      return { primarySrc: null, alternateSources: [] };
    }
    const pagePreview = pagePreviewMapRef.current.get(cropTargetItem.sourcePage);
    const sources: CropSourceOption[] = [];
    if (pagePreview) {
      sources.push({
        id: 'pdf-page',
        label: `Página ${cropTargetItem.sourcePage} del PDF`,
        src: pagePreview,
        initialBox2d: cropTargetItem.box_2d,
      });
    }
    if (cropTargetItem.imagenDataUrl) {
      sources.push({
        id: 'current-crop',
        label: 'Imagen actual',
        src: cropTargetItem.imagenDataUrl,
      });
    }
    const primary = sources[0] ?? null;
    return {
      primarySrc: primary ? primary.src : null,
      initialBox2d: primary?.initialBox2d,
      alternateSources: sources,
    };
  }, [cropTargetItem]);

  const handleConfirmManualCrop = (result: ImageCropResult) => {
    if (!cropTargetTempId) return;
    setItems((prev) =>
      prev.map((it) =>
        it.tempId === cropTargetTempId
          ? { ...it, imagenDataUrl: result.dataUrl }
          : it
      )
    );
    setCropTargetTempId(null);
    onShowToast(
      `✅ Recorte aplicado (${result.aspect} · ${result.width}×${result.height} px). Guarda para actualizar sin duplicar.`,
      true
    );
  };

  const handleSaveCatalogMerge = async () => {
    if (mode === 'descuentos') {
      await handleApplyDiscountRulesToApp();
      return;
    }
    if (items.length === 0) {
      onShowToast('No hay piezas para guardar en el catálogo');
      return;
    }
    setIsSaving(true);
    setSaveProgress({ saved: 0, total: mergeSummary.total });
    try {
      const split = partitionCatalogItemsByMode(items);
      const [latestPerfilesIds, latestHerrajesIds] = await Promise.all([
        split.perfiles.length > 0
          ? fetchExistingCatalogIds('perfiles').catch(() => existingPerfilesIds)
          : Promise.resolve(existingPerfilesIds),
        split.herrajes.length > 0
          ? fetchExistingCatalogIds('herrajes').catch(() => existingHerrajesIds)
          : Promise.resolve(existingHerrajesIds),
      ]);
      const sourceFileName = selectedFiles[0]?.name || savedSession?.fileName || 'catalogo.pdf';
      const totalPlanned = mergeSummary.total;
      let totalSaved = 0;
      let totalNuevos = 0;
      let totalActualizados = 0;
      let perfilesSaved = 0;
      let herrajesSaved = 0;

      if (split.perfiles.length > 0) {
        const resP = await saveCatalogItemsMerge({
          mode: 'perfiles',
          items: split.perfiles,
          existingIds: latestPerfilesIds,
          sourceFileName,
          onProgress: (saved) => setSaveProgress({ saved, total: totalPlanned }),
        });
        perfilesSaved = resP.totalSaved;
        totalSaved += resP.totalSaved;
        totalNuevos += resP.nuevos;
        totalActualizados += resP.actualizados;
      }

      if (split.herrajes.length > 0) {
        const offset = perfilesSaved;
        const resH = await saveCatalogItemsMerge({
          mode: 'herrajes',
          items: split.herrajes,
          existingIds: latestHerrajesIds,
          sourceFileName,
          onProgress: (saved) => setSaveProgress({ saved: offset + saved, total: totalPlanned }),
        });
        herrajesSaved = resH.totalSaved;
        totalSaved += resH.totalSaved;
        totalNuevos += resH.nuevos;
        totalActualizados += resH.actualizados;
      }

      window.dispatchEvent(new CustomEvent('aluminero:cloud-catalog-updated'));

      // Record/update import history & processed pages in Firestore when pieces were saved
      if (totalSaved > 0) {
        const totalSizeBytes =
          selectedFiles.reduce((a, f) => a + f.size, 0) || savedSession?.fileSizeBytes || 0;
        const totalPages = Math.max(1, fileTotalPages || savedSession?.totalPages || 1);
        const fp =
          fileFingerprint ||
          savedSession?.fileFingerprint ||
          `manual:${sourceFileName}|${totalSizeBytes}|${totalPages}`;
        const pagesFromItems = Array.from(
          new Set([
            ...newlyProcessedPagesRef.current,
            ...items
              .map((it) => Math.max(1, Math.round(Number(it.sourcePage) || 1)))
              .filter((p) => p <= totalPages),
          ])
        );

        await upsertCatalogImportHistoryProgress({
          existingHistory: importHistoryRef.current,
          fileName: sourceFileName,
          fileSizeBytes: totalSizeBytes,
          totalPages,
          fileFingerprint: fp,
          marca: marca.trim() || items[0]?.marca || 'Proveedor',
          mode,
          newlyProcessedPages: pagesFromItems,
          deltaPiezas: totalSaved,
          deltaNuevos: totalNuevos,
          deltaActualizados: totalActualizados,
        });
        newlyProcessedPagesRef.current = [];
        unsavedItemsBufferRef.current = [];
      }

      clearCatalogImportSession();
      setSavedSession(null);
      await loadHistoryAndExisting(mode);
      const splitLabel =
        perfilesSaved > 0 && herrajesSaved > 0
          ? ` (${perfilesSaved} en Perfiles de Aluminio y ${herrajesSaved} en Herrajes e Insumos)`
          : '';
      onShowToast(
        `✅ Guardado inteligente completado: ${totalNuevos} nuevos y ${totalActualizados} actualizados${splitLabel} (precios previos intactos).`,
        true
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error al guardar en Firestore. Verifica que iniciaste sesión como Administrador.';
      onShowToast(msg);
    } finally {
      setIsSaving(false);
      setSaveProgress(null);
    }
  };

  const handleDeleteHistoryRow = async (record: CatalogImportHistoryRecord) => {
    setDeletingHistoryId(record.id);
    try {
      await deleteCatalogImportHistoryRecord(record.id);
      setImportHistory((prev) => prev.filter((r) => r.id !== record.id));
      onShowToast(
        `Registro "${record.fileName}" eliminado del historial (las piezas del catálogo permanecen intactas).`
      );
    } catch (err) {
      onShowToast(
        err instanceof Error ? err.message : 'No se pudo eliminar el registro del historial'
      );
    } finally {
      setDeletingHistoryId(null);
    }
  };

  const effectiveRangeStart = Math.max(1, activeRangeStart || 1);
  const effectiveRangeEnd =
    fileTotalPages > 0
      ? activeRangeEnd > 0
        ? Math.min(fileTotalPages, Math.max(effectiveRangeStart, activeRangeEnd))
        : fileTotalPages
      : 0;
  const previewResolvedRange = useMemo(
    () =>
      fileTotalPages > 0
        ? resolveCatalogPageRange(fileTotalPages, pageRangeStartInput, pageRangeEndInput)
        : null,
    [fileTotalPages, pageRangeStartInput, pageRangeEndInput]
  );
  const currentFileMemory = useMemo(() => {
    if (fileTotalPages <= 0) return null;
    const primaryFile = selectedFiles[0];
    const fileName = primaryFile?.name || savedSession?.fileName || '';
    const fileSize =
      selectedFiles.reduce((a, f) => a + f.size, 0) || savedSession?.fileSizeBytes || 0;
    if (!fileFingerprint && !fileName) return null;
    return aggregateProcessedPagesForFile(
      importHistory,
      fileFingerprint,
      fileName,
      fileSize,
      fileTotalPages
    );
  }, [fileTotalPages, selectedFiles, savedSession, fileFingerprint, importHistory]);
  const previewRangePlan = useMemo(() => {
    if (!previewResolvedRange) return null;
    return buildPagesToProcessPlan({
      startPage: previewResolvedRange.startPage,
      endPage: previewResolvedRange.endPage,
      previouslyProcessedPages: currentFileMemory?.processedPages || new Set<number>(),
      skipPreviouslyProcessed,
    });
  }, [previewResolvedRange, currentFileMemory, skipPreviouslyProcessed]);

  const dailyQuotaEval = useMemo(
    () => evaluateDailyCatalogQuotaStatus(dailyQuota),
    [dailyQuota]
  );

  const selectedHistoryRecord = useMemo(
    () => importHistory.find((r) => r.id === selectedHistoryRecordId) || null,
    [importHistory, selectedHistoryRecordId]
  );

  // Resolve missing pages summary for the active PDF or a selected/in-progress PDF from cloud history
  const activeMissingPagesContext = useMemo(() => {
    if (fileTotalPages > 0 && currentFileMemory?.hasPageMemory) {
      const summary = computeMissingPageRanges(currentFileMemory.processedPages, fileTotalPages);
      return {
        fileName: selectedFiles[0]?.name || savedSession?.fileName || 'PDF activo',
        marca: marca.trim() || 'Proveedor',
        mode,
        summary,
        isFromHistoryOnly: false,
      };
    }

    const candidateHistory =
      selectedHistoryRecord ||
      importHistory.find(
        (rec) =>
          rec.totalPages > 0 &&
          Array.isArray(rec.processedPageRanges) &&
          rec.processedPageRanges.length > 0 &&
          (rec.processedPagesCount || 0) < rec.totalPages
      ) ||
      null;

    if (!candidateHistory || candidateHistory.totalPages <= 0) return null;
    const aggregated = aggregateProcessedPagesForFile(
      importHistory,
      candidateHistory.fileFingerprint,
      candidateHistory.fileName,
      candidateHistory.fileSizeBytes,
      candidateHistory.totalPages
    );
    const summary = computeMissingPageRanges(
      aggregated.hasPageMemory ? aggregated.processedPages : candidateHistory.processedPageRanges,
      candidateHistory.totalPages
    );
    return {
      fileName: candidateHistory.fileName,
      marca: candidateHistory.marca,
      mode: candidateHistory.mode,
      summary,
      isFromHistoryOnly: true,
      historyRecord: candidateHistory,
    };
  }, [
    fileTotalPages,
    currentFileMemory,
    selectedFiles,
    savedSession,
    marca,
    mode,
    selectedHistoryRecord,
    importHistory,
  ]);

  const handleSelectHistoryRecord = (rec: CatalogImportHistoryRecord) => {
    setSelectedHistoryRecordId(rec.id);
    if (rec.marca) setMarca(rec.marca);
    if (rec.mode) setMode(rec.mode);
    const aggregated = aggregateProcessedPagesForFile(
      importHistory,
      rec.fileFingerprint,
      rec.fileName,
      rec.fileSizeBytes,
      rec.totalPages
    );
    const missing = computeMissingPageRanges(
      aggregated.hasPageMemory ? aggregated.processedPages : rec.processedPageRanges,
      rec.totalPages
    );
    if (missing.firstMissingStart && missing.firstMissingEnd) {
      setPageRangeStartInput(String(missing.firstMissingStart));
      setPageRangeEndInput(String(missing.firstMissingEnd));
      onShowToast(
        `📄 "${rec.fileName}" (${missing.processedCount}/${rec.totalPages} leídas) · ${missing.chipLabel}. Rango listo en Paso 4.`,
        true
      );
    } else {
      onShowToast(
        `✅ "${rec.fileName}" ya tiene todas sus páginas (${rec.totalPages}/${rec.totalPages}) registradas.`,
        true
      );
    }
  };

  const handleApplyMissingRangeChip = () => {
    if (!activeMissingPagesContext) return;
    const { summary, fileName, isFromHistoryOnly, historyRecord } = activeMissingPagesContext;
    if (historyRecord) {
      setSelectedHistoryRecordId(historyRecord.id);
      if (historyRecord.marca) setMarca(historyRecord.marca);
      if (historyRecord.mode) setMode(historyRecord.mode);
    }
    if (summary.firstMissingStart && summary.firstMissingEnd) {
      setPageRangeStartInput(String(summary.firstMissingStart));
      setPageRangeEndInput(String(summary.firstMissingEnd));
      onShowToast(
        isFromHistoryOnly && selectedFiles.length === 0
          ? `🎯 Rango ${summary.firstMissingStart}→${summary.firstMissingEnd} aplicado para "${fileName}". Selecciona el PDF en el paso 3 para continuar.`
          : `🎯 Rango faltante ${summary.firstMissingStart}→${summary.firstMissingEnd} aplicado. Pulsa "Procesar" para continuar.`,
        true
      );
    }
  };
  const progressPct =
    fileTotalPages > 0 && effectiveRangeEnd > 0
      ? computeRangeProgressPct(currentPage, effectiveRangeStart, effectiveRangeEnd)
      : 0;
  const hasPausedOrResumableProgress =
    !isProcessing &&
    (isPaused ||
      quotaLimitAlert !== null ||
      (fileTotalPages > 0 && effectiveRangeEnd > 0 && currentPage > 0 && currentPage < effectiveRangeEnd));
  const canDiscardProgress =
    !isProcessing &&
    (hasPausedOrResumableProgress ||
      items.length > 0 ||
      discountRules.length > 0 ||
      savedSession !== null ||
      fileTotalPages > 0);

  return (
    <div id="admin-catalog-importer-tab" className="flex flex-col gap-5">
      {/* Encabezado y Herramientas de Ordenamiento */}
      <div className="rounded-2xl border border-slate-700/80 bg-slate-900/85 p-4 sm:p-5 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div className="min-w-0 flex-1">
            <h2 className="m-0 text-[18px] sm:text-[20px] font-black text-white">
              Gestor e Importador de Catálogos
            </h2>
            <p className="m-0 mt-1 text-[12.5px] text-slate-300 leading-relaxed">
              Organiza y depura tus catálogos en Firestore (normaliza marcas y elimina duplicados conservando la ficha más completa) o importa nuevos PDFs por bloques.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-extrabold">
            <span
              id="importer-global-catalog-version-badge"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[12px] font-black tabular-nums"
            >
              {formatCatalogVersionBadge(globalCatalogVersion)}
            </span>
            <span className="text-slate-300 text-[12px] font-bold tabular-nums px-1">
              {loadingExistingIds
                ? 'Sincronizando nube...'
                : `${
                    mode === 'perfiles'
                      ? 'Perfiles'
                      : mode === 'herrajes'
                        ? 'Herrajes'
                        : 'Reglas'
                  } en nube: ${existingIds.size}`}
            </span>
            <button
              type="button"
              id="btn-importer-publish-global-catalog"
              disabled={
                isProcessing ||
                isSaving ||
                isCleaningResidues ||
                isOrganizingCatalogs ||
                isPublishingGlobal
              }
              onClick={() => void handlePublishGlobalCatalogAndImages()}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[12px] font-black inline-flex items-center gap-1.5 cursor-pointer shadow-md disabled:opacity-60 transition-colors"
            >
              {isPublishingGlobal ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {isPublishingGlobal
                  ? 'Publicando recortes y catálogo...'
                  : 'Publicar recortes y catálogo global'}
              </span>
            </button>
            <button
              type="button"
              id="btn-importer-download-official-catalog-json"
              disabled={isPublishingGlobal || isRestoringJson}
              onClick={() => void handleDownloadUpdatedCatalogJson()}
              title="Descargar respaldo actualizado de catalogos-oficiales.json para el repositorio"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-emerald-400/45 text-emerald-100 text-[11.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Respaldar JSON</span>
            </button>
            <input
              ref={restoreJsonInputRef}
              id="input-importer-restore-catalog-json"
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleRestoreCatalogJsonFile(e)}
            />
            <button
              type="button"
              id="btn-importer-restore-catalog-json"
              disabled={
                isProcessing ||
                isSaving ||
                isCleaningResidues ||
                isOrganizingCatalogs ||
                isPublishingGlobal ||
                isRestoringJson
              }
              onClick={() => restoreJsonInputRef.current?.click()}
              title="Restaurar y fusionar un archivo de respaldo .json de catálogos sin borrar datos previos"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/55 text-sky-100 text-[11.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
            >
              {isRestoringJson ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : null}
              <span>{isRestoringJson ? 'Restaurando JSON...' : '📂 Restaurar desde JSON'}</span>
            </button>
            <button
              type="button"
              id="btn-admin-ordenar-depurar-catalogos"
              disabled={
                isProcessing || isCleaningResidues || isOrganizingCatalogs || isPublishingGlobal
              }
              onClick={() => void handleOrganizeAndCleanCatalogs()}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[12px] font-black inline-flex items-center gap-1.5 cursor-pointer shadow-md disabled:opacity-60 transition-colors"
            >
              {isOrganizingCatalogs ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {isOrganizingCatalogs
                  ? 'Ordenando catálogos...'
                  : '✨ Ordenar y Depurar Catálogos'}
              </span>
            </button>
            <button
              type="button"
              id="btn-importer-cleanup-residues"
              disabled={
                isProcessing || isCleaningResidues || isOrganizingCatalogs || isPublishingGlobal
              }
              onClick={() => setCleanupModalOpen(true)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-950/80 border border-rose-400/50 text-rose-100 text-[11.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Limpiar residuos</span>
            </button>
          </div>
        </div>

        {/* Progreso / Resultado de Restauración desde JSON */}
        {isRestoringJson && restoreJsonProgress && (
          <div
            id="importer-restore-json-progress"
            className="mb-4 rounded-xl border border-sky-400/50 bg-sky-500/10 p-3 text-sky-100 flex items-center justify-between gap-3 text-[12.5px]"
          >
            <div className="flex items-center gap-2 font-bold">
              <Loader2 className="w-4 h-4 animate-spin text-sky-300 shrink-0" aria-hidden="true" />
              <span>{restoreJsonProgress.stage}</span>
            </div>
            <span className="font-mono font-bold tabular-nums text-sky-200">
              {restoreJsonProgress.done} / {restoreJsonProgress.total}
            </span>
          </div>
        )}

        {restoreJsonError && !isRestoringJson && (
          <div
            id="importer-restore-json-error"
            className="mb-4 rounded-xl border border-rose-400/50 bg-rose-500/15 p-3 text-rose-100 flex items-center justify-between gap-3 text-[12.5px]"
          >
            <div className="flex items-center gap-2 font-bold">
              <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
              <span>{restoreJsonError}</span>
            </div>
            <button
              type="button"
              onClick={() => setRestoreJsonError(null)}
              className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-200 text-[11px] font-bold cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}

        {restoreJsonResult && !isRestoringJson && (
          <div
            id="importer-restore-json-result"
            className="mb-4 rounded-xl border border-emerald-400/55 bg-emerald-500/15 p-3.5 text-emerald-50 flex flex-wrap items-center justify-between gap-3 text-[12.5px]"
          >
            <div className="flex flex-col gap-0.5">
              <div className="font-black text-emerald-200">
                ✅ Catálogo restaurado correctamente desde JSON
              </div>
              {restoreJsonSummary && (
                <div className="text-[12px] text-emerald-100/95 font-semibold">
                  {restoreJsonSummary} · {restoreJsonResult.nuevos} nuevos y{' '}
                  {restoreJsonResult.actualizados} fusionados sin duplicados (
                  {restoreJsonResult.firestoreSynced
                    ? 'caché local y Firestore actualizados'
                    : 'caché local actualizado'}
                  ).
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setRestoreJsonResult(null);
                setRestoreJsonSummary(null);
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
            >
              Entendido
            </button>
          </div>
        )}

        {/* Progreso / Resultado de Publicación Global (`catalogo_global`) */}
        {isPublishingGlobal && publishGlobalProgress && (
          <div
            id="importer-publish-global-progress"
            className="mb-4 rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-3 text-emerald-100 flex items-center justify-between gap-3 text-[12.5px]"
          >
            <div className="flex items-center gap-2 font-bold">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-300 shrink-0" aria-hidden="true" />
              <span>{publishGlobalProgress.stage}</span>
            </div>
            <span className="font-mono font-bold tabular-nums text-emerald-200">
              {publishGlobalProgress.done} / {publishGlobalProgress.total}
            </span>
          </div>
        )}

        {publishGlobalResult && !isPublishingGlobal && (
          <div
            id="importer-publish-global-result"
            className="mb-4 rounded-xl border border-emerald-400/50 bg-emerald-950/60 p-3 text-emerald-100 flex flex-wrap items-center justify-between gap-2 text-[12.5px]"
          >
            <span className="inline-flex items-center gap-2 font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>
                Publicado <strong>Catálogo v{publishGlobalResult.version}</strong> (antes v
                {publishGlobalResult.previousVersion}): {publishGlobalResult.totalPublished} piezas ·{' '}
                {publishGlobalResult.totalWithImages} recortes WebP listos en todos los dispositivos.
              </span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                id="btn-importer-download-published-json"
                onClick={() => void handleDownloadUpdatedCatalogJson()}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Descargar catalogos-oficiales.json</span>
              </button>
              <button
                type="button"
                onClick={() => setPublishGlobalResult(null)}
                className="px-2 py-0.5 rounded-lg bg-emerald-900/70 hover:bg-emerald-800 text-emerald-100 text-[11px] font-bold cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}

        {/* Progreso o Resumen de "✨ Ordenar y Depurar Catálogos" */}
        {isOrganizingCatalogs && organizeProgress && (
          <div
            id="admin-organize-catalogs-progress"
            className="mb-4 rounded-xl border border-amber-400/50 bg-amber-500/10 p-3 text-amber-100 flex items-center justify-between gap-3 text-[12.5px]"
          >
            <div className="flex items-center gap-2 font-bold">
              <Loader2 className="w-4 h-4 animate-spin text-amber-300 shrink-0" aria-hidden="true" />
              <span>{organizeProgress.stage}</span>
            </div>
            <span className="font-mono font-bold tabular-nums text-amber-200">
              {organizeProgress.done} / {organizeProgress.total}
            </span>
          </div>
        )}

        {organizeResult && !isOrganizingCatalogs && (
          <div
            id="admin-organize-catalogs-result"
            role="status"
            className="mb-4 rounded-xl border border-emerald-400/60 bg-emerald-950/60 p-3.5 text-emerald-50 flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <p className="m-0 text-[13.5px] font-black text-emerald-200">
                {organizeResult.summary}
              </p>
              <p className="m-0 mt-1 text-[11.5px] text-emerald-100/85 tabular-nums">
                Analizados {organizeResult.perfilesAnalizados} perfiles y {organizeResult.herrajesAnalizados} herrajes · {organizeResult.actualizados} fichas normalizadas en Firestore (imágenes recortadas, medidas y precios preservados).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOrganizeResult(null)}
              className="px-2.5 py-1 rounded-lg bg-emerald-900/70 hover:bg-emerald-800 text-emerald-100 text-[11.5px] font-bold cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* Modal de Confirmación para Limpieza Selectiva de Residuos */}
        {cleanupModalOpen && (
          <div
            id="catalog-cleanup-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar limpieza selectiva de residuos del catálogo"
            className="mb-4 rounded-2xl border-2 border-rose-400/80 bg-rose-950/95 p-4 text-rose-50 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1">
                <h3 className="m-0 text-[15px] font-black text-rose-100">
                  🧹 Confirmar limpieza selectiva de residuos del catálogo
                </h3>
                <p className="m-0 mt-1.5 text-[12px] text-rose-100/90 leading-relaxed">
                  Se eliminarán <strong>únicamente</strong>:
                </p>
                <ul className="my-1.5 pl-5 text-[12px] text-rose-100/90 space-y-0.5">
                  <li>
                    Registros incompletos en <code>catalogo_perfiles</code> o{' '}
                    <code>catalogo_herrajes</code> sin imagen (<code>Sin img</code>), sin nombre o con marca mal escrita (<code>extrucciones-metalicas</code>).
                  </li>
                  <li>
                    Borradores temporales en <code>localStorage</code> de importaciones interrumpidas y registros fallidos en <code>historial_importaciones_catalogo</code> con <code>0</code> piezas.
                  </li>
                </ul>
                <p className="m-0 text-[11.5px] font-extrabold text-emerald-300">
                  ✓ Las piezas válidas con imagen y nombre, las tarifas base y todos los usuarios reales permanecerán 100% intactos.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    id="btn-cleanup-cancel"
                    disabled={isCleaningResidues}
                    onClick={() => setCleanupModalOpen(false)}
                    className="min-h-[36px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 text-[12px] font-extrabold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    id="btn-cleanup-confirm"
                    disabled={isCleaningResidues}
                    onClick={() => void handleConfirmCleanupResidues()}
                    className="min-h-[36px] px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 text-[12px] font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {isCleaningResidues && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {isCleaningResidues
                        ? 'Limpiando residuos...'
                        : 'Sí, limpiar solo residuos'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Modal de Confirmación para Descartar Avance Local */}
        {discardConfirmOpen && (
          <div
            id="catalog-discard-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar descarte de avance temporal"
            className="mb-4 rounded-2xl border-2 border-rose-400/70 bg-slate-950/95 p-4 text-slate-100 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <Trash2 className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1">
                <h3 className="m-0 text-[15px] font-black text-white">
                  🗑️ ¿Descartar avance de importación?
                </h3>
                <p className="m-0 mt-1.5 text-[12px] text-slate-300 leading-relaxed">
                  Esta acción eliminará la sesión pausada guardada en este navegador (<code>localStorage</code>), limpiará la lista temporal de <strong>Revisión Previa Editable</strong> y reiniciará el progreso a cero.
                </p>
                <p className="m-0 mt-1.5 text-[11.5px] font-extrabold text-emerald-300">
                  ✓ Todo lo que ya esté guardado en Firestore permanecerá 100% intacto.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    id="btn-discard-cancel"
                    onClick={() => setDiscardConfirmOpen(false)}
                    className="min-h-[36px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 text-[12px] font-extrabold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    id="btn-discard-confirm"
                    onClick={handleConfirmDiscardProgress}
                    className="min-h-[36px] px-4 rounded-xl bg-rose-500/90 hover:bg-rose-400 text-slate-950 text-[12px] font-black inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Sí, descartar avance</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Recuperación automática de sesión guardada en localStorage */}
        {savedSession && items.length === 0 && !isProcessing && (
          <div
            id="catalog-importer-recovery-banner"
            className="mb-4 p-3.5 rounded-xl border border-sky-500/60 bg-sky-500/15 text-sky-100 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="text-[12.5px]">
              <strong className="block text-sky-200">
                🔄 Avance guardado recuperable: &ldquo;{savedSession.fileName}&rdquo; ({savedSession.marca})
              </strong>
              <span>
                Página {savedSession.currentPage} de {savedSession.rangeEndPage || savedSession.totalPages}
                {savedSession.rangeStartPage &&
                (savedSession.rangeStartPage > 1 ||
                  (savedSession.rangeEndPage && savedSession.rangeEndPage < savedSession.totalPages))
                  ? ` (bloque ${savedSession.rangeStartPage}–${savedSession.rangeEndPage || savedSession.totalPages} de ${savedSession.totalPages} págs.)`
                  : ` (${savedSession.totalPages} págs.)`}{' '}
                · {savedSession.items.length} pieza(s) detectadas · Guardado el{' '}
                {formatDateTimeEs(savedSession.updatedAt)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                id="btn-importer-restore-session"
                onClick={handleRestoreSavedSession}
                className="min-h-[36px] px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-[12px] cursor-pointer"
              >
                ▶️ Reanudar donde se quedó
              </button>
              <button
                type="button"
                id="btn-importer-discard-session"
                onClick={() => setDiscardConfirmOpen(true)}
                className="min-h-[36px] px-3 rounded-lg bg-slate-800/90 hover:bg-rose-950/80 text-rose-200/85 hover:text-rose-100 border border-rose-500/35 hover:border-rose-400/70 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>🗑️ Descartar avance</span>
              </button>
            </div>
          </div>
        )}

        {/* 1. Selector de Tipo de Catálogo (Modo A, Modo B, Modo C) */}
        <div className="mb-4">
          <label className="block text-[11.5px] font-extrabold uppercase tracking-wide text-slate-300 mb-2">
            1. Tipo de Catálogo / Manual a Importar
          </label>
          <div
            className="grid grid-cols-1 md:grid-cols-3 gap-2.5"
            role="radiogroup"
            aria-label="Tipo de catálogo"
          >
            <button
              type="button"
              id="btn-importer-mode-perfiles"
              role="radio"
              aria-checked={mode === 'perfiles'}
              disabled={isProcessing}
              onClick={() => setMode('perfiles')}
              className={`p-3.5 rounded-xl border-2 text-left cursor-pointer transition-all disabled:opacity-60 ${
                mode === 'perfiles'
                  ? 'border-blue-500 bg-blue-600/20 text-white shadow-md'
                  : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <div className="text-[13.5px] font-black">
                Modo A: Perfiles de Aluminio
              </div>
              <div className="text-[11.5px] text-slate-300 mt-0.5">
                Ej. Extrusiones Metálicas, Indalum, Cuprum · Lectura exhaustiva de página completa (5–7+ perfiles por hoja), detección automática de Rol en el Sistema vinculado a Serie / Línea y clasificación automática de páginas de Herrajes.
              </div>
            </button>

            <button
              type="button"
              id="btn-importer-mode-herrajes"
              role="radio"
              aria-checked={mode === 'herrajes'}
              disabled={isProcessing}
              onClick={() => setMode('herrajes')}
              className={`p-3.5 rounded-xl border-2 text-left cursor-pointer transition-all disabled:opacity-60 ${
                mode === 'herrajes'
                  ? 'border-emerald-500 bg-emerald-600/20 text-white shadow-md'
                  : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <div className="text-[13.5px] font-black">
                Modo B: Herrajes, Selladores e Insumos
              </div>
              <div className="text-[11.5px] text-slate-300 mt-0.5">
                Herralum, Bruken, Sika · Ignora índices, páginas divisorias y banners laterales; extrae solo fichas con clave y clasifica en 13 familias (Barras, Bisagras, Carretillas, Escuadras, Jaladeras, Chapas, Selladores, Telas Mosquiteras, Viniles, Línea Europea, Cancel de Baño, Conectores, Sistemas Corredizos).
              </div>
            </button>

            <button
              type="button"
              id="btn-importer-mode-descuentos"
              role="radio"
              aria-checked={mode === 'descuentos'}
              disabled={isProcessing}
              onClick={() => setMode('descuentos')}
              className={`p-3.5 rounded-xl border-2 text-left cursor-pointer transition-all disabled:opacity-60 ${
                mode === 'descuentos'
                  ? 'border-amber-400 bg-amber-500/20 text-white shadow-md'
                  : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <div className="text-[13.5px] font-black">
                📐 Modo C: Tablas y Fórmulas de Descuento (Manuales PDF)
              </div>
              <div className="text-[11.5px] text-slate-300 mt-0.5">
                Extrae fórmulas de corte (Línea Nacional 2&quot;, 3&quot;, Serie 1400, Baño) en JSON editable y las aplica directo en el cotizador y despiece.
              </div>
            </button>
          </div>
        </div>

        {/* 2. Marca / Proveedor y 3. Carga Multipágina PDF */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 mb-3">
          <div className="lg:col-span-6">
            <label
              htmlFor="inp-importer-marca"
              className="block text-[11.5px] font-extrabold uppercase tracking-wide text-slate-300 mb-1.5"
            >
              {mode === 'descuentos' ? '2. Línea / Manual Técnico' : '2. Marca / Proveedor'}
            </label>
            <input
              id="inp-importer-marca"
              type="text"
              value={marca}
              disabled={isProcessing}
              onChange={(e) => setMarca(e.target.value)}
              placeholder={
                mode === 'perfiles'
                  ? 'Ej. Extrusiones Metálicas, Indalum, Cuprum...'
                  : mode === 'herrajes'
                    ? 'Ej. Herralum, Sika, Bruken, Dow...'
                    : 'Ej. Línea Nacional 3", Línea Nacional 2", Española Serie 1400...'
              }
              className="w-full min-h-[42px] rounded-xl border border-slate-600 bg-slate-950/90 px-3.5 text-[13px] font-bold text-white placeholder:text-slate-500"
            />
          </div>

          <div className="lg:col-span-6">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="inp-importer-file"
                className="block text-[11.5px] font-extrabold uppercase tracking-wide text-slate-300"
              >
                3. PDF Multipágina (300+ págs) o Fotos
              </label>
              {fileTotalPages > 0 && (
                <span
                  id="badge-importer-total-pages"
                  className="px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/45 text-sky-200 mono text-[11px] font-extrabold whitespace-nowrap"
                >
                  {fileTotalPages} páginas
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                id="inp-importer-file"
                type="file"
                accept="application/pdf,image/*"
                multiple
                disabled={isProcessing}
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length > 0) {
                    void inspectAndPrepareFiles(files);
                  }
                  e.currentTarget.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                id="btn-importer-pick-file"
                disabled={isProcessing}
                onClick={() => {
                  if (!marca.trim()) {
                    onShowToast('Escribe primero la Marca / Proveedor');
                    return;
                  }
                  fileInputRef.current?.click();
                }}
                className="flex-1 min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[13px] font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow truncate"
              >
                <FileUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {selectedFiles.length > 0
                    ? `${selectedFiles[0].name}${selectedFiles.length > 1 ? ` (+${selectedFiles.length - 1})` : ''}`
                    : 'Subir PDF completo o fotos...'}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Monitor Diario de Cuota (300 Escaneos + Avance de Volumen + Páginas Faltantes) — justo encima de 4. Rango de Páginas */}
        <div
          id="importer-daily-quota-monitor"
          data-quota-level={dailyQuotaEval.level}
          className={`mb-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
            dailyQuotaEval.level === 'paused'
              ? 'border-rose-400/80 bg-rose-950/40 text-rose-50'
              : dailyQuotaEval.level === 'warning'
                ? 'border-amber-400/80 bg-amber-950/35 text-amber-50'
                : 'border-slate-700/90 bg-slate-950/75 text-slate-100'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-sky-300">
                <Activity className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Monitor Diario de Cuota</span>
              </span>
              <span
                id="importer-daily-scans-counter"
                className={`text-[12.5px] font-black mono tabular-nums ${
                  dailyQuotaEval.level === 'paused'
                    ? 'text-rose-200'
                    : dailyQuotaEval.level === 'warning'
                      ? 'text-amber-200'
                      : 'text-white'
                }`}
              >
                {dailyQuotaEval.scansSummaryLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {dailyQuotaEval.level === 'paused' ? (
                <span
                  id="importer-daily-quota-status-badge"
                  className="px-2 py-0.5 rounded-md bg-rose-500/25 border border-rose-400/60 text-rose-100 font-black"
                >
                  ⏸️ Pausa automática segura ({CATALOG_DAILY_VOLUME_PAUSE_PCT}%+)
                </span>
              ) : dailyQuotaEval.level === 'warning' ? (
                <span
                  id="importer-daily-quota-status-badge"
                  className="px-2 py-0.5 rounded-md bg-amber-400/25 border border-amber-300/70 text-amber-100 font-black"
                >
                  ⚠️ Alerta amarilla ({dailyQuotaEval.effectiveLoadPct}% · pausa al {CATALOG_DAILY_VOLUME_PAUSE_PCT}%)
                </span>
              ) : (
                <span
                  id="importer-daily-quota-status-badge"
                  className="text-slate-400 font-semibold inline-flex items-center gap-1"
                >
                  <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{dailyQuotaEval.resetCountdownLabel} · Auto-pausa al {CATALOG_DAILY_VOLUME_PAUSE_PCT}%</span>
                </span>
              )}
            </div>
          </div>

          {/* Barra de Avance de Volumen (piezas extraídas + peso/tokens procesados) */}
          <div className="mt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] mb-1">
              <span className="font-bold text-slate-300 tabular-nums">
                Avance de volumen:{' '}
                <strong className="text-white">{dailyQuotaEval.effectiveLoadPct}%</strong>{' '}
                <span className="text-slate-400 font-semibold">
                  ({dailyQuotaEval.piecesExtractedToday} piezas · {dailyQuotaEval.payloadMbLabel} ·{' '}
                  {dailyQuotaEval.tokensLabel})
                </span>
              </span>
              <span className="text-[10.5px] text-slate-400 mono tabular-nums">
                Alerta {CATALOG_DAILY_VOLUME_WARN_PCT}% · Pausa {CATALOG_DAILY_VOLUME_PAUSE_PCT}% · Límite {CATALOG_DAILY_SCAN_LIMIT}
              </span>
            </div>
            <div
              id="importer-daily-volume-bar"
              role="progressbar"
              aria-label="Avance diario de cuota y volumen"
              aria-valuenow={dailyQuotaEval.effectiveLoadPct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="relative w-full h-2.5 rounded-full bg-slate-800 border border-slate-700/80 overflow-hidden"
            >
              <div
                className={`h-full transition-all duration-300 ${
                  dailyQuotaEval.level === 'paused'
                    ? 'bg-rose-500'
                    : dailyQuotaEval.level === 'warning'
                      ? 'bg-amber-400'
                      : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, dailyQuotaEval.effectiveLoadPct)}%` }}
              />
              {/* Marcadores visuales de 75% (alerta amarilla) y 90% (pausa segura) */}
              <span
                aria-hidden="true"
                title="Alerta amarilla (75%)"
                className="absolute top-0 bottom-0 w-[2px] bg-amber-300/80"
                style={{ left: `${CATALOG_DAILY_VOLUME_WARN_PCT}%` }}
              />
              <span
                aria-hidden="true"
                title="Pausa automática segura (90%)"
                className="absolute top-0 bottom-0 w-[2px] bg-rose-400/90"
                style={{ left: `${CATALOG_DAILY_VOLUME_PAUSE_PCT}%` }}
              />
            </div>
          </div>

          {/* Resumen de páginas faltantes (chip interactivo para continuar ahí mismo) */}
          {activeMissingPagesContext && (
            <div className="mt-2 pt-2 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
              <span className="text-slate-300 truncate max-w-full sm:max-w-[62%]">
                PDF en curso:{' '}
                <strong className="text-white">{activeMissingPagesContext.fileName}</strong>{' '}
                <span className="mono text-slate-400">
                  ({activeMissingPagesContext.summary.processedCount}/
                  {activeMissingPagesContext.summary.totalPages} leídas)
                </span>
              </span>
              {activeMissingPagesContext.summary.allProcessed ? (
                <span
                  id="importer-missing-pages-chip"
                  className="px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 font-extrabold text-[11px]"
                >
                  ✓ {activeMissingPagesContext.summary.chipLabel}
                </span>
              ) : (
                <button
                  type="button"
                  id="importer-missing-pages-chip"
                  disabled={isProcessing}
                  onClick={handleApplyMissingRangeChip}
                  title="Haz clic para precargar el bloque faltante en el Rango de Páginas y continuar ahí mismo"
                  className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/70 text-amber-100 font-black mono text-[11.5px] cursor-pointer transition-colors disabled:opacity-50"
                >
                  {activeMissingPagesContext.summary.chipLabel}
                </button>
              )}
            </div>
          )}
        </div>

        {/* 4. Rango de Páginas (Desde -> Hasta) */}
        <div className="mb-3 rounded-xl border border-slate-700/80 bg-slate-950/50 p-3">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="block text-[11.5px] font-extrabold uppercase tracking-wide text-slate-300">
              4. Rango de Páginas (Desde → Hasta)
            </span>
            {previewResolvedRange ? (
              <span
                id="badge-importer-active-block"
                className="text-[11px] font-bold text-emerald-300 mono whitespace-nowrap"
              >
                {previewRangePlan
                  ? `${previewRangePlan.pagesToProcess.length} por leer`
                  : `Págs. ${previewResolvedRange.startPage}→${previewResolvedRange.endPage}`}
              </span>
            ) : (
              <span className="text-[10.5px] font-semibold text-slate-400 whitespace-nowrap">
                Auto-guardado cada {CATALOG_AUTOSAVE_PAGE_INTERVAL} págs.
              </span>
            )}
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <div className="min-w-0">
              <label
                htmlFor="inp-importer-page-start"
                className="block text-[10px] font-bold text-slate-400 mb-0.5"
              >
                Página inicial
              </label>
              <input
                id="inp-importer-page-start"
                type="number"
                min={1}
                max={fileTotalPages > 0 ? fileTotalPages : undefined}
                inputMode="numeric"
                disabled={isProcessing}
                value={pageRangeStartInput}
                onChange={(e) => setPageRangeStartInput(e.target.value)}
                placeholder="Desde (ej. 40)"
                title="Página inicial (Desde página)"
                className="w-full min-h-[38px] rounded-xl border border-slate-600 bg-slate-950/90 px-3 mono text-[12.5px] font-bold text-white placeholder:text-slate-500"
              />
            </div>
            <span
              className="text-slate-400 font-black text-[13px] pb-2 select-none"
              aria-hidden="true"
            >
              →
            </span>
            <div className="min-w-0">
              <label
                htmlFor="inp-importer-page-end"
                className="block text-[10px] font-bold text-slate-400 mb-0.5"
              >
                Página final
              </label>
              <input
                id="inp-importer-page-end"
                type="number"
                min={1}
                max={fileTotalPages > 0 ? fileTotalPages : undefined}
                inputMode="numeric"
                disabled={isProcessing}
                value={pageRangeEndInput}
                onChange={(e) => setPageRangeEndInput(e.target.value)}
                placeholder={fileTotalPages > 0 ? `Hasta (${fileTotalPages})` : 'Hasta (ej. 98)'}
                title="Página final (Hasta página)"
                className="w-full min-h-[38px] rounded-xl border border-slate-600 bg-slate-950/90 px-3 mono text-[12.5px] font-bold text-white placeholder:text-slate-500"
              />
            </div>
          </div>
        </div>

        {/* Casilla de Memoria de Páginas Ya Leídas + Botón Procesar Bloque */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5">
          <label
            htmlFor="chk-importer-skip-processed"
            className="inline-flex items-center gap-2 text-[12px] font-bold text-slate-200 cursor-pointer select-none"
          >
            <input
              id="chk-importer-skip-processed"
              type="checkbox"
              checked={skipPreviouslyProcessed}
              disabled={isProcessing}
              onChange={(e) => setSkipPreviouslyProcessed(e.target.checked)}
              className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
            />
            <span>Omitir páginas ya procesadas anteriormente</span>
            <span className="text-[11px] font-semibold text-slate-400">
              (ahorra cuota IA en catálogos de 300+ págs.)
            </span>
          </label>

          {selectedFiles.length > 0 && fileTotalPages > 0 && !isProcessing && (
            <button
              type="button"
              id="btn-importer-process-range"
              onClick={() => void handleProcessLoadedRange()}
              title="Procesar el rango seleccionado (con auto-guardado en Firestore cada 15 páginas)"
              className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[12.5px] font-black inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {previewResolvedRange
                  ? `Procesar páginas ${previewResolvedRange.startPage} → ${previewResolvedRange.endPage}`
                  : 'Procesar PDF'}
              </span>
            </button>
          )}
        </div>

        {/* Banner de Memoria de Páginas Ya Procesadas en Firestore para el PDF seleccionado */}
        {currentFileMemory && currentFileMemory.hasPageMemory && (
          <div
            id="catalog-importer-page-memory-banner"
            className="mb-4 p-3.5 rounded-xl border border-emerald-500/50 bg-emerald-950/35 text-emerald-100 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="text-[12px] leading-relaxed">
              <strong className="block text-emerald-200 text-[12.5px]">
                🧠 Memoria de páginas ya procesadas ({currentFileMemory.processedCount} de{' '}
                {fileTotalPages} páginas)
              </strong>
              <span>
                Rangos leídos en Firestore: <code className="text-emerald-300">{currentFileMemory.rangesLabel}</code>
                {!currentFileMemory.allPagesProcessed
                  ? ` · Restan ${currentFileMemory.pendingCount} págs. · Siguiente página pendiente sugerida: ${currentFileMemory.nextPendingPage}`
                  : ' · ¡Catálogo 100% procesado!'}
              </span>
            </div>
            {!currentFileMemory.allPagesProcessed && !isProcessing && (
              <button
                type="button"
                id="btn-importer-apply-next-pending"
                onClick={() => {
                  setPageRangeStartInput(String(currentFileMemory.nextPendingPage));
                  setPageRangeEndInput(String(fileTotalPages));
                }}
                className="min-h-[34px] px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/60 text-emerald-100 text-[11.5px] font-extrabold cursor-pointer"
              >
                Usar pág. {currentFileMemory.nextPendingPage} → {fileTotalPages}
              </button>
            )}
          </div>
        )}

        {/* Aviso de Freno Inmediato por Cuota Diaria IA (429 / RESOURCE_EXHAUSTED) */}
        {quotaLimitAlert && (
          <div
            id="catalog-importer-quota-alert"
            role="alert"
            className="mb-4 rounded-2xl border-2 border-amber-400 bg-amber-950/90 p-4 text-amber-50 shadow-xl"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <div className="text-[13.5px] font-black text-amber-100 leading-snug">
                  {quotaLimitAlert.message}
                </div>
                <p className="m-0 mt-1 text-[11.5px] text-amber-200/85">
                  El recorrido se detuvo en el primer error <code>429 / RESOURCE_EXHAUSTED</code> sin reintentar ni avanzar páginas fallidas. Tu avance previo está respaldado y listo para guardar o continuar mañana.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Barra de progreso + Botones Pausar / Reanudar / Descartar avance */}
        {(isProcessing || isPaused || fileTotalPages > 0 || statusMessage) && (
          <div
            id="catalog-importer-progress-box"
            className="p-3.5 rounded-xl border border-slate-700 bg-slate-950/80 flex flex-col gap-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-extrabold text-white">
                {isProcessing && <Loader2 className="w-4 h-4 animate-spin text-blue-400" />}
                <span>
                  {fileTotalPages > 0
                    ? `${
                        isProcessing
                          ? 'Procesando'
                          : quotaLimitAlert
                            ? 'Detenido por cuota en'
                            : hasPausedOrResumableProgress
                              ? 'Pausado en'
                              : currentPage === 0
                                ? 'Listo para procesar'
                                : 'Completado en'
                      } ${
                        currentPage === 0 && !isProcessing && !quotaLimitAlert
                          ? `${fileTotalPages} páginas`
                          : `página ${currentPage} de ${effectiveRangeEnd || fileTotalPages}`
                      }${
                        effectiveRangeStart > 1 || (effectiveRangeEnd > 0 && effectiveRangeEnd < fileTotalPages)
                          ? ` (bloque ${effectiveRangeStart}–${effectiveRangeEnd} de ${fileTotalPages} págs.)`
                          : ''
                      } (${items.length} piezas detectadas)`
                    : statusMessage || 'Listo para iniciar'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isProcessing ? (
                  <button
                    type="button"
                    id="btn-importer-pause"
                    onClick={handlePause}
                    className="min-h-[36px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>⏸️ Pausar</span>
                  </button>
                ) : (
                  <>
                    {hasPausedOrResumableProgress && (
                      <button
                        type="button"
                        id="btn-importer-resume"
                        onClick={() => void handleResume()}
                        className="min-h-[36px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>▶️ Reanudar donde se quedó</span>
                      </button>
                    )}
                    {canDiscardProgress && (
                      <button
                        type="button"
                        id="btn-importer-discard-progress"
                        onClick={() => setDiscardConfirmOpen(true)}
                        className="min-h-[36px] px-3 rounded-lg bg-slate-800/90 hover:bg-rose-950/80 text-rose-200/85 hover:text-rose-100 border border-rose-500/35 hover:border-rose-400/70 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <span>🗑️ Descartar avance</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {fileTotalPages > 0 && (
              <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-500 to-emerald-400 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-400 font-semibold">
              <span>{statusMessage}</span>
              <span>
                Omitidas (portadas/índices/blanco): {skippedPages.length}
                {skippedAlreadyReadCount > 0
                  ? ` · Ya leídas omitidas: ${skippedAlreadyReadCount}`
                  : ''}
                {failedPages.length > 0 ? ` · Fallidas: ${failedPages.join(', ')}` : ''}
              </span>
            </div>

            {autosaveStatus && (
              <div
                id="catalog-importer-autosave-badge"
                className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 py-1.5 text-[11.5px] font-bold text-emerald-200 flex flex-wrap items-center justify-between gap-2"
              >
                <span>
                  💾 Auto-guardado cada {CATALOG_AUTOSAVE_PAGE_INTERVAL} págs.:{' '}
                  {autosaveStatus.savedPieces} pieza(s) respaldadas por <code>marca_clave</code> hasta pág.{' '}
                  {autosaveStatus.upToPage} ({formatDateTimeEs(autosaveStatus.timestamp)})
                </span>
                {autosaveStatus.warning && (
                  <span className="text-amber-300 font-semibold">{autosaveStatus.warning}</span>
                )}
              </div>
            )}

            {lastTechnicalError && (
              <div
                id="catalog-importer-technical-error"
                role="alert"
                className="mt-1 rounded-xl border border-rose-500/70 bg-rose-950/75 p-3 text-rose-100"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="flex-1 min-w-0">
                    <div className="text-[12px] font-black text-rose-200">
                      {lastTechnicalError.aborted
                        ? `⛔ Avance automático detenido tras ${lastTechnicalError.consecutiveCount} fallos consecutivos (Pág. ${lastTechnicalError.page})`
                        : `⚠️ Fallo técnico en página ${lastTechnicalError.page} (${lastTechnicalError.consecutiveCount}/${CATALOG_MAX_CONSECUTIVE_FAILURES} consecutivos)`}
                    </div>
                    <div className="mt-1 text-[11px] font-semibold text-rose-200/80">
                      Detalle técnico exacto (<code>error.message</code>):
                    </div>
                    <pre className="mt-1 mb-0 p-2 rounded-lg bg-slate-950/90 border border-rose-500/40 text-[11.5px] font-mono text-rose-200 whitespace-pre-wrap break-words overflow-x-auto">
                      {lastTechnicalError.message}
                    </pre>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal Alerta Anti-Duplicado de PDF */}
      {duplicateAlert && (
        <div
          id="catalog-duplicate-modal"
          role="dialog"
          aria-modal="true"
          className="rounded-2xl border-2 border-amber-400 bg-amber-950/95 p-4 sm:p-5 text-amber-50 shadow-2xl"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex-1">
              <h3 className="m-0 text-[15px] font-black text-amber-200">
                ⚠️ Este catálogo ya fue subido anteriormente el{' '}
                {formatDateTimeEs(duplicateAlert.record.uploadedAt)} (
                {duplicateAlert.record.piezasRegistradas} piezas registradas). ¿Deseas volver a
                procesarlo para actualizar sus datos?
              </h3>
              <p className="m-0 mt-1.5 text-[12px] text-amber-100/90">
                Archivo: <strong>{duplicateAlert.record.fileName}</strong> · Marca:{' '}
                <strong>{duplicateAlert.record.marca}</strong> · Si eliges reprocesar, se usará
                fusión inteligente (<code>merge: true</code>) sin duplicar piezas ni borrar precios
                previos.
              </p>
              <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  id="btn-duplicate-cancel"
                  onClick={() => {
                    setDuplicateAlert(null);
                    setStatusMessage('Operación cancelada. No se consumieron créditos.');
                  }}
                  className="min-h-[38px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 text-[12.5px] font-extrabold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  id="btn-duplicate-reprocess"
                  onClick={() => {
                    const dup = duplicateAlert;
                    const resolvedDupRange = resolveCatalogPageRange(
                      dup.totalPages,
                      pageRangeStartInput,
                      pageRangeEndInput
                    );
                    setDuplicateAlert(null);
                    setSkippedPages([]);
                    setFailedPages([]);
                    setCurrentPage(0);
                    void runProcessingLoop({
                      files: dup.files,
                      startPage: resolvedDupRange.startPage,
                      rangeStartPage: resolvedDupRange.startPage,
                      endPage: resolvedDupRange.endPage,
                      totalPages: dup.totalPages,
                      fingerprint: dup.fingerprint,
                      activeMode: mode,
                      activeMarca: marca.trim() || dup.record.marca,
                      initialItems: itemsRef.current,
                      initialSkipped: [],
                      initialFailed: [],
                      skipPreviouslyProcessedOverride: false,
                    });
                  }}
                  className="min-h-[38px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[12.5px] font-black cursor-pointer"
                >
                  Sí, procesar nuevamente
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Tabla editable de revisión previa y Guardado Inteligente (merge) */}
      {mode === 'descuentos' ? (
        <div
          id="discount-rules-review-panel"
          className="rounded-2xl border border-amber-500/50 bg-slate-900/90 p-4 sm:p-5 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h3 className="m-0 text-[16px] font-black text-amber-200">
                📐 Tabla Editable de Reglas de Descuento (Modo C)
              </h3>
              <p className="m-0 text-[12px] text-slate-300 mt-0.5">
                Colección <code className="text-amber-300">reglas_descuento_lineas</code> (merge por{' '}
                <code>linea_tipoAbertura_perfil</code>). Las reglas fijas de 4 perfiles para{' '}
                <strong>Ventana de Proyección</strong> (Cerco liso, Hoja lisa, Junquillo, Mosquitero fijo) siempre permanecen protegidas.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                id="btn-load-cloud-discount-rules"
                disabled={isProcessing || loadingCloudItems}
                onClick={() => void handleLoadCloudItemsForEdit()}
                className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-sky-200 border border-sky-500/40 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {loadingCloudItems ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FolderOpen className="w-3.5 h-3.5" />
                )}
                <span>Cargar reglas de nube</span>
              </button>
              <button
                type="button"
                id="btn-add-manual-discount-rule"
                onClick={handleAddManualDiscountRule}
                className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar regla</span>
              </button>
              <button
                type="button"
                id="btn-apply-discount-rules"
                disabled={isSavingRules || isProcessing || discountRules.length === 0}
                onClick={() => void handleApplyDiscountRulesToApp()}
                className="min-h-[38px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 text-[12.5px] font-black inline-flex items-center gap-2 cursor-pointer shadow"
              >
                {isSavingRules ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>
                  {saveRulesProgress
                    ? `Aplicando ${saveRulesProgress.saved}/${saveRulesProgress.total}...`
                    : `💾 Aplicar Reglas de Descuento en la App (${discountRules.length})`}
                </span>
              </button>
            </div>
          </div>

          {discountRules.length === 0 ? (
            <div className="py-8 text-center rounded-xl border border-dashed border-amber-500/40 bg-slate-950/50 text-slate-300 text-[12.5px]">
              Sube un PDF técnico o tabla de descuentos en Modo C (o agrega una regla manualmente) para verificar y editar las fórmulas antes de aplicarlas al motor de cotización y despiece.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-700">
              <table
                id="discount-rules-review-table"
                className="w-full border-collapse text-[12px] text-slate-100 min-w-[860px]"
              >
                <thead>
                  <tr className="bg-slate-800/90 text-slate-200 border-b border-slate-700 text-left">
                    <th className="p-2.5">Línea</th>
                    <th className="p-2.5">Tipo Abertura</th>
                    <th className="p-2.5">Perfil</th>
                    <th className="p-2.5">Fórmula Texto</th>
                    <th className="p-2.5 text-center">Desc. Ancho (mm)</th>
                    <th className="p-2.5 text-center">Desc. Alto (mm)</th>
                    <th className="p-2.5 text-center">Piezas</th>
                    <th className="p-2.5 text-right">Quitar</th>
                  </tr>
                </thead>
                <tbody>
                  {discountRules.map((rule) => (
                    <tr
                      key={rule.tempId || rule.docId}
                      className="border-b border-slate-800 hover:bg-slate-800/40"
                    >
                      <td className="p-2">
                        <input
                          type="text"
                          value={rule.linea}
                          onChange={(e) =>
                            handleUpdateDiscountRule(
                              rule.tempId || rule.docId,
                              'linea',
                              e.target.value
                            )
                          }
                          className="w-full min-w-[140px] min-h-[34px] rounded-lg border border-slate-600 bg-slate-950 px-2 text-[12px] font-bold text-white"
                        />
                      </td>
                      <td className="p-2">
                        <select
                          value={rule.tipoAbertura}
                          onChange={(e) =>
                            handleUpdateDiscountRule(
                              rule.tempId || rule.docId,
                              'tipoAbertura',
                              e.target.value as DiscountRuleAbertura
                            )
                          }
                          className="w-full min-h-[34px] rounded-lg border border-slate-600 bg-slate-950 px-2 text-[12px] font-bold text-white"
                        >
                          {DISCOUNT_RULE_ABERTURAS.map((ab) => (
                            <option key={ab.id} value={ab.id}>
                              {ab.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <select
                          value={rule.perfil}
                          onChange={(e) =>
                            handleUpdateDiscountRule(
                              rule.tempId || rule.docId,
                              'perfil',
                              e.target.value as DiscountRulePerfil
                            )
                          }
                          className="w-full min-h-[34px] rounded-lg border border-slate-600 bg-slate-950 px-2 text-[12px] font-bold text-white"
                        >
                          {DISCOUNT_RULE_PERFILES.map((pf) => (
                            <option key={pf.id} value={pf.id}>
                              {pf.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={rule.formulaTexto}
                          onChange={(e) =>
                            handleUpdateDiscountRule(
                              rule.tempId || rule.docId,
                              'formulaTexto',
                              e.target.value
                            )
                          }
                          placeholder="(Ancho - 18 cm) / 2"
                          className="w-full min-w-[175px] min-h-[34px] rounded-lg border border-slate-600 bg-slate-950 px-2 mono text-[12px] text-amber-200"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="0.5"
                          value={rule.descuentoAnchoMm ?? ''}
                          onChange={(e) =>
                            handleUpdateDiscountRule(
                              rule.tempId || rule.docId,
                              'descuentoAnchoMm',
                              e.target.value === '' ? null : Number(e.target.value)
                            )
                          }
                          placeholder="—"
                          className="w-20 min-h-[34px] rounded-lg border border-slate-600 bg-slate-950 px-2 mono text-[12px] text-center text-white"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="0.5"
                          value={rule.descuentoAltoMm ?? ''}
                          onChange={(e) =>
                            handleUpdateDiscountRule(
                              rule.tempId || rule.docId,
                              'descuentoAltoMm',
                              e.target.value === '' ? null : Number(e.target.value)
                            )
                          }
                          placeholder="—"
                          className="w-20 min-h-[34px] rounded-lg border border-slate-600 bg-slate-950 px-2 mono text-[12px] text-center text-white"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min={1}
                          max={64}
                          value={rule.cantidadPiezas}
                          onChange={(e) =>
                            handleUpdateDiscountRule(
                              rule.tempId || rule.docId,
                              'cantidadPiezas',
                              Math.max(1, Math.round(Number(e.target.value) || 1))
                            )
                          }
                          className="w-16 min-h-[34px] rounded-lg border border-slate-600 bg-slate-950 px-2 mono text-[12px] text-center font-bold text-white"
                        />
                      </td>
                      <td className="p-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteDiscountRuleRow(rule.tempId || rule.docId)}
                          aria-label={`Eliminar regla ${rule.linea} ${rule.perfil}`}
                          className="min-h-[32px] min-w-[32px] p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 text-rose-300 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
      <div className="rounded-2xl border border-slate-700/80 bg-slate-900/85 p-4 sm:p-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="m-0 text-[16px] font-black text-white">
              Revisión Previa Editable (Bloque Único Consolidado sin Duplicados)
            </h3>
            <p className="m-0 text-[12px] text-slate-400 mt-0.5">
              ID único <code className="text-sky-300">marca_clave</code> · Todas las páginas e imágenes escaneadas en esta sesión se fusionan en un solo bloque evitando duplicados y conservando el mejor croquis.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {items.length > 0 && (() => {
              const consolidatedMeta = consolidateCatalogSessionItems(items);
              return (
                <span
                  id="badge-importer-consolidated-block"
                  data-merged-pages={consolidatedMeta.mergedPagesCount}
                  className="px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-[12px] font-extrabold"
                >
                  Bloque único: {consolidatedMeta.mergedPagesCount} pág(s) · {consolidatedMeta.items.length} únicos
                </span>
              );
            })()}
            <span
              id="badge-importer-nuevos"
              className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[12px] font-extrabold"
            >
              Nuevos: {mergeSummary.nuevos}
            </span>
            <span
              id="badge-importer-actualizar"
              className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[12px] font-extrabold"
            >
              Actualizar: {mergeSummary.actualizar}
            </span>
            {mergeSummary.perfilesCount > 0 && (
              <span
                id="badge-importer-perfiles-count"
                className="px-2.5 py-1 rounded-lg bg-sky-500/20 border border-sky-400/50 text-sky-200 text-[12px] font-extrabold"
              >
                Perfiles: {mergeSummary.perfilesCount}
              </span>
            )}
            {mergeSummary.herrajesCount > 0 && (
              <span
                id="badge-importer-herrajes-count"
                className="px-2.5 py-1 rounded-lg bg-fuchsia-500/20 border border-fuchsia-400/50 text-fuchsia-200 text-[12px] font-extrabold"
              >
                Herrajes: {mergeSummary.herrajesCount}
              </span>
            )}
            <button
              type="button"
              id="btn-importer-export-consolidated"
              disabled={isProcessing || items.length === 0}
              onClick={() => {
                const payload = buildConsolidatedCatalogExportPayload(items, {
                  marca: marca.trim() || items[0]?.marca || 'Catalogo',
                  fileName: selectedFiles[0]?.name,
                });
                const blob = new Blob([JSON.stringify(payload, null, 2)], {
                  type: 'application/json;charset=utf-8',
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                const safeBrand = (payload.marca || 'catalogo')
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '-')
                  .replace(/^-+|-+$/g, '');
                a.href = url;
                a.download = `catalogo-consolidado-${safeBrand || 'sesion'}.json`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                onShowToast(
                  `✅ Bloque consolidado exportado (${payload.totalUnicos} piezas de ${payload.pagesMergedCount} página(s))`,
                  true
                );
              }}
              className="min-h-[36px] px-3 rounded-lg bg-cyan-600/25 hover:bg-cyan-600/40 disabled:opacity-45 text-cyan-100 border border-cyan-400/50 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>⬇️ Exportar bloque (.json)</span>
            </button>
            <button
              type="button"
              id="btn-importer-load-cloud"
              disabled={isProcessing || loadingCloudItems}
              onClick={() => void handleLoadCloudItemsForEdit()}
              className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-sky-200 border border-sky-500/40 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {loadingCloudItems ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FolderOpen className="w-3.5 h-3.5" />
              )}
              <span>Cargar existentes de nube</span>
            </button>
            <button
              type="button"
              id="btn-bulk-tag-linea-nacional"
              disabled={isProcessing || isTaggingLineaNacional}
              onClick={() => void handleBulkTagLineaNacional()}
              className="min-h-[36px] px-3 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/35 disabled:opacity-50 text-indigo-100 border border-indigo-400/60 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isTaggingLineaNacional && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {isTaggingLineaNacional && tagProgress && tagProgress.total > 0
                  ? `Etiquetando ${tagProgress.done}/${tagProgress.total}...`
                  : '🏷️ Etiquetar marca como Línea Nacional'}
              </span>
            </button>
            <button
              type="button"
              id="btn-importer-add-row"
              onClick={handleAddManualRow}
              className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agregar fila</span>
            </button>
            <button
              type="button"
              id="btn-importer-save-merge"
              disabled={isSaving || isProcessing || items.length === 0}
              onClick={() => void handleSaveCatalogMerge()}
              className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-[12.5px] font-black inline-flex items-center gap-2 cursor-pointer shadow"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>
                {saveProgress
                  ? `Guardando ${saveProgress.saved}/${saveProgress.total}...`
                  : `Guardar en Catálogo (${mergeSummary.total})`}
              </span>
            </button>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="py-8 text-center rounded-xl border border-dashed border-slate-700 bg-slate-950/40 text-slate-400 text-[12.5px]">
            Sube un catálogo PDF o imágenes para ver aquí las piezas extraídas, editar sus campos y guardar con fusión inteligente (<code>merge: true</code>).
          </div>
        ) : (
          <div className="space-y-3">
            {(() => {
              const serieRolGroups = groupPerfilesBySerieAndRol(items);
              if (serieRolGroups.length === 0) return null;
              return (
                <div
                  id="catalog-importer-serie-rol-summary"
                  data-testid="catalog-importer-serie-rol-summary"
                  className="rounded-xl border border-cyan-500/35 bg-cyan-950/25 p-3 space-y-2"
                >
                  <div className="text-[11.5px] font-black uppercase tracking-wide text-cyan-200">
                    Vínculo Serie / Línea ↔ Roles en el Sistema ({serieRolGroups.length}{' '}
                    {serieRolGroups.length === 1 ? 'sistema' : 'sistemas'})
                  </div>
                  <div className="space-y-1.5">
                    {serieRolGroups.map((group) => (
                      <div
                        key={group.serie}
                        className="flex flex-wrap items-center gap-1.5 text-[11.5px]"
                      >
                        <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-cyan-500/40 text-cyan-100 font-extrabold">
                          {group.serie}
                        </span>
                        {group.roles.map((r) => (
                          <span
                            key={`${group.serie}-${r.rol}`}
                            className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/35 text-sky-200 font-bold"
                          >
                            {r.rol} ({r.claves.join(', ')})
                          </span>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          <div
            id="catalog-importer-review-cards"
            data-testid="catalog-importer-review-cards"
            className="grid grid-cols-1 lg:grid-cols-2 gap-3"
          >
            {items.map((item) => {
              const docId = buildCatalogDocId(item.marca, item.clave);
              const isUpdate =
                item.mode === 'herrajes'
                  ? existingHerrajesIds.has(docId)
                  : existingPerfilesIds.has(docId);
              const displayMedidas =
                item.medidas !== undefined
                  ? item.medidas
                  : item.mode === 'perfiles'
                    ? formatCatalogMedidas(item)
                    : item.presentacion || '';

              const claveInputId = `imp-clave-${item.tempId}`;
              const nombreInputId = `imp-nombre-${item.tempId}`;
              const serieInputId = `imp-serie-${item.tempId}`;
              const rolSistemaInputId = `imp-rol-${item.tempId}`;
              const medidasInputId = `imp-medidas-${item.tempId}`;
              const familiaInputId = `imp-familia-${item.tempId}`;
              const categoriaInputId = `imp-cat-${item.tempId}`;
              const acabadosInputId = `imp-acabados-${item.tempId}`;
              const aplicacionInputId = `imp-aplicacion-${item.tempId}`;
              const sistemaRolBadge =
                item.mode === 'perfiles'
                  ? formatSistemaRolVinculo(item.serie, item.rolSistema)
                  : '';

              return (
                <article
                  key={item.tempId}
                  data-review-card={item.clave}
                  className="rounded-xl border border-slate-700/90 bg-slate-950/75 p-3 flex flex-col gap-3 shadow-md"
                >
                  {/* Fila superior: Dibujo recortado + Recortar / Ajustar + Nuevo / Actualizar + Eliminar */}
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => setCropTargetTempId(item.tempId)}
                      aria-label={`Recortar o ajustar imagen de ${item.clave || 'pieza'}`}
                      title="Abrir recortador manual / vista previa"
                      className="p-0 border-0 bg-transparent cursor-pointer group shrink-0"
                    >
                      {item.imagenDataUrl ? (
                        <img
                          src={item.imagenDataUrl}
                          alt={item.nombre || item.clave}
                          className="w-20 h-20 object-contain rounded-lg bg-white border border-slate-500 group-hover:border-sky-400 p-1 transition-colors"
                        />
                      ) : (
                        <div className="w-20 h-20 rounded-lg bg-slate-900 border border-dashed border-slate-600 group-hover:border-sky-400 flex flex-col items-center justify-center text-[10.5px] text-slate-400 group-hover:text-sky-300 transition-colors">
                          <Scissors className="w-4 h-4 mb-1" aria-hidden="true" />
                          <span>Sin img</span>
                        </div>
                      )}
                    </button>

                    <div className="flex-1 min-w-0 flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-extrabold ${
                              isUpdate
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                            }`}
                          >
                            {isUpdate ? 'Actualizar' : 'Nuevo'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 mono text-[10.5px] font-bold">
                            {item.sourcePages && item.sourcePages.length > 1
                              ? `Págs. ${item.sourcePages.join(', ')}`
                              : `Pág. ${item.sourcePage}`}
                          </span>
                          <select
                            aria-label={`Destino de clasificación para ${item.clave || item.nombre}`}
                            data-destination-select={item.clave}
                            value={item.mode === 'herrajes' ? 'herrajes' : 'perfiles'}
                            onChange={(e) =>
                              handleUpdateItemField(item.tempId, 'mode', e.target.value)
                            }
                            className={`px-2 py-0.5 rounded text-[10.5px] font-extrabold border cursor-pointer ${
                              item.mode === 'herrajes'
                                ? 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/50'
                                : 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                            }`}
                          >
                            <option value="perfiles" className="bg-slate-900 text-white">
                              Perfiles de Aluminio
                            </option>
                            <option value="herrajes" className="bg-slate-900 text-white">
                              Herrajes e Insumos
                            </option>
                          </select>
                          {sistemaRolBadge && (
                            <span
                              data-rol-sistema-badge={item.clave}
                              className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 text-[10.5px] font-extrabold"
                            >
                              {sistemaRolBadge}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteItemRow(item.tempId)}
                          className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 text-rose-300 inline-flex items-center justify-center cursor-pointer shrink-0"
                          aria-label={`Eliminar fila ${item.clave || item.nombre}`}
                          title="Eliminar fila"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="mono text-[10.5px] text-slate-400 truncate" title={docId}>
                        ID: {docId}
                      </div>

                      <button
                        type="button"
                        data-crop-row-btn={item.clave}
                        onClick={() => setCropTargetTempId(item.tempId)}
                        className="w-full sm:w-auto self-start min-h-[34px] px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-sky-200 text-[11.5px] font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        ✂️ Recortar / Ajustar
                      </button>
                    </div>
                  </div>

                  {/* Campos editables visibles a todo lo ancho */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800">
                    <div>
                      <label
                        htmlFor={claveInputId}
                        className="block text-[10.5px] font-extrabold uppercase tracking-wide text-slate-400 mb-1"
                      >
                        Clave
                      </label>
                      <input
                        id={claveInputId}
                        type="text"
                        value={item.clave}
                        onChange={(e) =>
                          handleUpdateItemField(item.tempId, 'clave', e.target.value)
                        }
                        placeholder="Ej. 9073"
                        className="w-full min-h-[38px] rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 mono text-[13px] font-bold text-white placeholder:text-slate-500"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={serieInputId}
                        className="block text-[10.5px] font-extrabold uppercase tracking-wide text-slate-400 mb-1"
                      >
                        Serie / Línea
                      </label>
                      <input
                        id={serieInputId}
                        type="text"
                        value={item.serie || ''}
                        onChange={(e) =>
                          handleUpdateItemField(item.tempId, 'serie', e.target.value)
                        }
                        placeholder='Ej. Corrediza Serie 1 1/2", Corrediza Serie 2", Corrediza Serie 3", Ventila Proyección...'
                        className="w-full min-h-[38px] rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-[12.5px] font-semibold text-white placeholder:text-slate-500"
                      />
                    </div>

                    {item.mode === 'perfiles' && (
                      <div className="sm:col-span-2">
                        <label
                          htmlFor={rolSistemaInputId}
                          className="block text-[10.5px] font-extrabold uppercase tracking-wide text-cyan-300 mb-1"
                        >
                          Rol en el Sistema (vinculado a Serie / Línea)
                        </label>
                        <select
                          id={rolSistemaInputId}
                          data-rol-sistema-select={item.clave}
                          value={item.rolSistema || ''}
                          onChange={(e) =>
                            handleUpdateItemField(
                              item.tempId,
                              'rolSistema',
                              e.target.value || undefined
                            )
                          }
                          className="w-full min-h-[38px] rounded-lg border border-cyan-500/50 bg-slate-900 px-2.5 py-1.5 text-[12.5px] font-bold text-white"
                        >
                          <option value="">— Seleccionar rol en el sistema —</option>
                          {PERFIL_ROLES_SISTEMA.map((rol) => (
                            <option key={rol} value={rol}>
                              {rol}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="sm:col-span-2">
                      <label
                        htmlFor={nombreInputId}
                        className="block text-[10.5px] font-extrabold uppercase tracking-wide text-slate-400 mb-1"
                      >
                        Nombre del perfil / herraje
                      </label>
                      <input
                        id={nombreInputId}
                        type="text"
                        value={item.nombre}
                        onChange={(e) =>
                          handleUpdateItemField(item.tempId, 'nombre', e.target.value)
                        }
                        placeholder="Ej. Bolsa, Tapa Bolsa, Escalonado, Junquillo..."
                        className="w-full min-h-[38px] rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-[13px] font-bold text-white placeholder:text-slate-500"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label
                        htmlFor={medidasInputId}
                        className="block text-[10.5px] font-extrabold uppercase tracking-wide text-slate-400 mb-1"
                      >
                        Medidas (Pulg [mm])
                      </label>
                      <input
                        id={medidasInputId}
                        type="text"
                        value={displayMedidas}
                        onChange={(e) =>
                          handleUpdateItemField(item.tempId, 'medidas', e.target.value)
                        }
                        placeholder='Ej. 3" [76.2 mm] x 1 1/2" [38.1 mm]'
                        className="w-full min-h-[38px] rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 mono text-[12.5px] text-white placeholder:text-slate-500"
                      />
                    </div>

                    {item.mode === 'herrajes' && (
                      <>
                        <div>
                          <label
                            htmlFor={familiaInputId}
                            className="block text-[10.5px] font-extrabold uppercase tracking-wide text-emerald-300 mb-1"
                          >
                            Familia de herraje
                          </label>
                          <select
                            id={familiaInputId}
                            data-familia-select={item.clave}
                            value={item.familia || ''}
                            onChange={(e) =>
                              handleUpdateItemField(item.tempId, 'familia', e.target.value)
                            }
                            className="w-full min-h-[38px] rounded-lg border border-emerald-500/50 bg-slate-900 px-2.5 py-1.5 text-[12.5px] font-bold text-white"
                          >
                            <option value="">— Seleccionar familia —</option>
                            {HERRAJE_FAMILIAS.map((fam) => (
                              <option key={fam} value={fam}>
                                {fam}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor={categoriaInputId}
                            className="block text-[10.5px] font-extrabold uppercase tracking-wide text-slate-400 mb-1"
                          >
                            Categoría base
                          </label>
                          <select
                            id={categoriaInputId}
                            value={item.categoria || 'herrajes'}
                            onChange={(e) =>
                              handleUpdateItemField(
                                item.tempId,
                                'categoria',
                                e.target.value as HerrajeCategoria
                              )
                            }
                            className="w-full min-h-[38px] rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-[12.5px] text-white"
                          >
                            {HERRAJE_CATEGORIAS.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor={acabadosInputId}
                            className="block text-[10.5px] font-extrabold uppercase tracking-wide text-slate-400 mb-1"
                          >
                            Material / Acabados
                          </label>
                          <input
                            id={acabadosInputId}
                            type="text"
                            value={item.acabadosColores || ''}
                            onChange={(e) =>
                              handleUpdateItemField(
                                item.tempId,
                                'acabadosColores',
                                e.target.value
                              )
                            }
                            placeholder="Acero Inox 304 · Satín, Cromo, Negro..."
                            className="w-full min-h-[38px] rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-[12.5px] text-white placeholder:text-slate-500"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={aplicacionInputId}
                            className="block text-[10.5px] font-extrabold uppercase tracking-wide text-slate-400 mb-1"
                          >
                            Aplicación
                          </label>
                          <input
                            id={aplicacionInputId}
                            type="text"
                            value={item.aplicacion || ''}
                            onChange={(e) =>
                              handleUpdateItemField(item.tempId, 'aplicacion', e.target.value)
                            }
                            placeholder="Uso recomendado..."
                            className="w-full min-h-[38px] rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-[12.5px] text-white placeholder:text-slate-500"
                          />
                        </div>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          </div>
        )}
      </div>
      )}

      {/* 6. Lista visible del Historial de PDFs Subidos en la Nube */}
      <div
        id="catalog-cloud-history-section"
        className="rounded-2xl border border-slate-700/80 bg-slate-900/85 shadow-xl overflow-hidden"
      >
        <button
          type="button"
          id="btn-toggle-cloud-catalog-history"
          onClick={() => setHistoryOpen((v) => !v)}
          className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 bg-slate-800/70 hover:bg-slate-800 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-sky-400 shrink-0" aria-hidden="true" />
            <div>
              <div className="text-[15px] font-black text-white">
                📚 Catálogos PDF Importados en la Nube ({importHistory.length})
              </div>
              <div className="text-[11.5px] text-slate-400 font-semibold">
                Historial sincronizado en Firestore (<code>historial_importaciones_catalogo</code>) con protección anti-duplicado
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {historyOpen ? (
              <ChevronUp className="w-5 h-5 text-slate-300" />
            ) : (
              <ChevronDown className="w-5 h-5 text-slate-300" />
            )}
          </div>
        </button>

        {historyOpen && (
          <div className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              {historyError ? (
                <span className="text-[12px] text-amber-300 font-semibold">{historyError}</span>
              ) : (
                <span className="text-[12px] text-slate-400 font-semibold inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  Eliminar un registro del historial no borra las piezas guardadas en el catálogo.
                </span>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  id="btn-history-bulk-tag-linea-nacional"
                  disabled={isProcessing || isTaggingLineaNacional}
                  onClick={() => void handleBulkTagLineaNacional()}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/35 disabled:opacity-50 text-indigo-100 border border-indigo-400/60 text-[11.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {isTaggingLineaNacional && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {isTaggingLineaNacional && tagProgress && tagProgress.total > 0
                      ? `Etiquetando ${tagProgress.done}/${tagProgress.total}...`
                      : '🏷️ Etiquetar marca como Línea Nacional'}
                  </span>
                </button>
                <button
                  type="button"
                  id="btn-history-refresh-firestore"
                  onClick={() => void loadHistoryAndExisting(mode, true)}
                  disabled={historyLoading}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
                  <span>Actualizar</span>
                </button>
              </div>
            </div>

            {importHistory.length === 0 ? (
              <div className="py-6 text-center rounded-xl border border-dashed border-slate-700 text-slate-400 text-[12.5px]">
                {historyLoading
                  ? 'Cargando historial de catálogos importados...'
                  : 'Aún no hay catálogos PDF registrados en el historial de la nube.'}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-700">
                <table className="w-full border-collapse text-[12px] text-slate-200 min-w-[680px]">
                  <thead>
                    <tr className="bg-slate-800/80 text-slate-300 border-b border-slate-700 text-left">
                      <th className="p-2.5">Archivo PDF</th>
                      <th className="p-2.5">Marca / Proveedor</th>
                      <th className="p-2.5">Tipo</th>
                      <th className="p-2.5">Fecha y hora</th>
                      <th className="p-2.5 text-center">Páginas</th>
                      <th className="p-2.5 text-center">Piezas</th>
                      <th className="p-2.5 text-right">Historial</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importHistory.map((rec) => {
                      const isRowSelected = selectedHistoryRecordId === rec.id;
                      const rowMissing =
                        rec.totalPages > 0 && rec.processedPageRanges?.length
                          ? computeMissingPageRanges(rec.processedPageRanges, rec.totalPages)
                          : null;
                      return (
                        <tr
                          key={rec.id}
                          onClick={() => handleSelectHistoryRecord(rec)}
                          className={`border-b border-slate-800 cursor-pointer transition-colors ${
                            isRowSelected
                              ? 'bg-blue-500/15 hover:bg-blue-500/20'
                              : 'hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="p-2.5 font-bold text-white max-w-[220px] truncate">
                            <div>{rec.fileName}</div>
                            {rowMissing && !rowMissing.allProcessed && (
                              <div className="text-[10.5px] font-bold text-amber-300 mono mt-0.5">
                                {rowMissing.chipLabel}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 font-semibold text-slate-200">{rec.marca}</td>
                          <td className="p-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold ${
                                rec.mode === 'perfiles'
                                  ? 'bg-blue-500/20 text-blue-300 border border-blue-400/40'
                                  : rec.mode === 'descuentos'
                                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                              }`}
                            >
                              {rec.mode === 'perfiles'
                                ? 'Perfiles'
                                : rec.mode === 'descuentos'
                                  ? 'Descuentos PDF'
                                  : 'Herrajes/Insumos'}
                            </span>
                          </td>
                          <td className="p-2.5 text-slate-300 whitespace-nowrap">
                            {formatDateTimeEs(rec.uploadedAt)}
                          </td>
                          <td className="p-2.5 text-center mono font-bold">
                            <div>{rec.totalPages}</div>
                            {rec.processedPageRanges && rec.processedPageRanges.length > 0 && (
                              <div
                                className="text-[10px] font-semibold text-emerald-300 mt-0.5"
                                title={`Rangos ya leídos: ${formatProcessedPageRangesLabel(rec.processedPageRanges, 10)}`}
                              >
                                {rec.processedPagesCount || 0}/{rec.totalPages} leídas (
                                {formatProcessedPageRangesLabel(rec.processedPageRanges, 2)})
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 text-center mono font-extrabold text-emerald-300">
                            {rec.piezasRegistradas}
                          </td>
                          <td className="p-2.5 text-right">
                            <button
                              type="button"
                              disabled={deletingHistoryId === rec.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteHistoryRow(rec);
                              }}
                              title="Eliminar solo este registro del historial (conserva las piezas del catálogo)"
                              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Quitar</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal Recortador Manual en Vista Previa para ajuste fino o foto real */}
      <ImageCropModal
        open={Boolean(cropTargetItem)}
        imageSrc={cropModalSources.primarySrc}
        alternateSources={cropModalSources.alternateSources}
        initialBox2d={cropModalSources.initialBox2d}
        title={
          cropTargetItem
            ? `Recortar / Ajustar: ${cropTargetItem.clave} · ${cropTargetItem.nombre}`
            : 'Recortar y ajustar imagen'
        }
        subtitle={
          cropTargetItem
            ? `ID de fusión: ${buildCatalogDocId(cropTargetItem.marca, cropTargetItem.clave)} · Salida optimizada 320px (1:1 o 4:3) para catálogo y cotización`
            : undefined
        }
        defaultAspect={mode === 'perfiles' ? '1:1' : '4:3'}
        defaultFilter={mode === 'perfiles' ? 'technical-lines' : 'clean-white'}
        maxWidth={CATALOG_CROP_MAX_WIDTH}
        quality={CATALOG_CROP_EXPORT_QUALITY}
        allowPhotoReplace={true}
        onCancel={() => setCropTargetTempId(null)}
        onConfirm={handleConfirmManualCrop}
      />
    </div>
  );
};
