import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileUp,
  FolderOpen,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Scissors,
  Trash2,
} from 'lucide-react';
import {
  applyCleanWhiteBgFilter,
  applySoftTechnicalContrastFilter,
  buildCatalogDocId,
  CATALOG_CROP_EXPORT_QUALITY,
  CATALOG_CROP_MAX_WIDTH,
  CATALOG_CROP_PADDING_PX,
  CATALOG_MAX_CONSECUTIVE_FAILURES,
  CATALOG_PAGE_DELAY_MS,
  CATALOG_PDF_JPEG_QUALITY,
  CATALOG_PDF_RENDER_SCALE,
  CATALOG_RATE_LIMIT_RETRY_MS,
  clearCatalogImportSession,
  computeCompressedCropDimensions,
  computeFileFingerprint,
  computeImportMergeSummary,
  computeRetryDelayMs,
  computeSafePdfRenderScale,
  detectBlankPageFromRgba,
  evaluateConsecutiveFailureState,
  exportCompressedCanvasDataUrl,
  findDuplicateCatalogImport,
  getPdfWorkerCdnUrl,
  isPermanentAuthOrConfigError,
  isRateLimitError,
  loadCatalogImportSession,
  normalizeBox2dToPixels,
  normalizeHerrajeCategoria,
  parseRawBox2d,
  saveCatalogImportSession,
  type CatalogImporterMode,
  type CatalogImportHistoryRecord,
  type CatalogImportSessionState,
  type ExtractedCatalogItem,
  type HerrajeCategoria,
} from '../utils/catalogImporterLogic';
import {
  deleteCatalogImportHistoryRecord,
  fetchCatalogImportHistory,
  fetchCatalogItemsForEdit,
  fetchExistingCatalogIds,
  recordCatalogImportHistory,
  saveCatalogItemsMerge,
} from '../utils/catalogCloudService';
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

  // Processing state
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [skippedPages, setSkippedPages] = useState<number[]>([]);
  const [failedPages, setFailedPages] = useState<number[]>([]);
  const [lastTechnicalError, setLastTechnicalError] = useState<{
    page: number;
    message: string;
    consecutiveCount: number;
    aborted: boolean;
  } | null>(null);
  const [items, setItems] = useState<ExtractedCatalogItem[]>([]);

  // Existing IDs for Nuevos vs Actualizar summary
  const [existingIds, setExistingIds] = useState<Set<string>>(() => new Set());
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

  // Manual Crop Modal & cloud items editing state
  const [cropTargetTempId, setCropTargetTempId] = useState<string | null>(null);
  const [loadingCloudItems, setLoadingCloudItems] = useState<boolean>(false);

  // Refs for pause / resume loop control & bounded PDF page previews for manual re-cropping
  const pauseRequestedRef = useRef<boolean>(false);
  const pdfDocRef = useRef<any>(null);
  const pagePreviewMapRef = useRef<Map<number, string>>(new Map());
  const itemsRef = useRef<ExtractedCatalogItem[]>([]);
  const skippedRef = useRef<number[]>([]);
  const failedRef = useRef<number[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const loadHistoryAndExisting = useCallback(
    async (targetMode: CatalogImporterMode) => {
      setHistoryLoading(true);
      setLoadingExistingIds(true);
      setHistoryError(null);
      try {
        const [hist, ids] = await Promise.all([
          fetchCatalogImportHistory().catch((err) => {
            setHistoryError(
              err instanceof Error
                ? 'Inicia sesión como Administrador en Firebase para sincronizar el historial en la nube.'
                : 'No se pudo cargar el historial en la nube.'
            );
            return [] as CatalogImportHistoryRecord[];
          }),
          fetchExistingCatalogIds(targetMode).catch(() => new Set<string>()),
        ]);
        setImportHistory(hist);
        setExistingIds(ids);
      } finally {
        setHistoryLoading(false);
        setLoadingExistingIds(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadHistoryAndExisting(mode);
  }, [mode, loadHistoryAndExisting]);

  const mergeSummary = useMemo(
    () => computeImportMergeSummary(items, existingIds),
    [items, existingIds]
  );

  const persistSessionSnapshot = useCallback(
    (snapshot: {
      mode: CatalogImporterMode;
      marca: string;
      fileName: string;
      fileSizeBytes: number;
      fileFingerprint: string;
      totalPages: number;
      currentPage: number;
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
    ): Promise<{ skipPage: boolean; items: ExtractedCatalogItem[] }> => {
      // Skip completely blank pages before calling Gemini
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const blankCheck = detectBlankPageFromRgba(imgData.data, 16);
        if (blankCheck.isBlank) {
          return { skipPage: true, items: [] };
        }
      }

      const dataUrl = canvas.toDataURL('image/jpeg', CATALOG_PDF_JPEG_QUALITY);
      const { extractCatalogPageWithGemini } = await import('../utils/geminiClient');
      const maxAttempts = 3;
      let lastError: Error | null = null;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const json = await extractCatalogPageWithGemini({
            imageBase64: dataUrl,
            mimeType: 'image/jpeg',
            mode: activeMode,
            marca: activeMarca,
            pageNumber: pageNum,
          });

          if (json.skipPage || !Array.isArray(json.items) || json.items.length === 0) {
            return { skipPage: true, items: [] };
          }

          // Cache rendered page preview (bounded to 80 pages) so admin can fine-tune crops manually
          if (pagePreviewMapRef.current.size >= 80 && !pagePreviewMapRef.current.has(pageNum)) {
            const oldestKey = pagePreviewMapRef.current.keys().next().value;
            if (typeof oldestKey === 'number') {
              pagePreviewMapRef.current.delete(oldestKey);
            }
          }
          pagePreviewMapRef.current.set(pageNum, dataUrl);

          const mapped: ExtractedCatalogItem[] = json.items
            .map((raw, idx): ExtractedCatalogItem | null => {
              const clave = String(raw.clave || '').trim();
              const nombre = String(raw.nombre || '').trim();
              if (!clave && !nombre) return null;
              const safeClave = clave || `P${pageNum}-${idx + 1}`;
              const safeNombre = nombre || `Pieza ${safeClave}`;
              let boxRaw = parseRawBox2d(raw.box_2d);
              // Single-item page fallback so a full-page photo/drawing never falls back to "Sin img"
              if (!boxRaw && json.items.length === 1) {
                boxRaw = [40, 40, 960, 960];
              }
              const cropped = cropCleanItemImageFromCanvas(canvas, boxRaw, activeMode);
              const docId = buildCatalogDocId(activeMarca, safeClave);

              if (activeMode === 'perfiles') {
                return {
                  tempId: `p${pageNum}_${idx}_${Date.now()}`,
                  docId,
                  mode: 'perfiles',
                  marca: activeMarca,
                  clave: safeClave,
                  nombre: safeNombre,
                  serie: String(raw.serie || '').trim(),
                  anchoPulg: String(raw.anchoPulg || '').trim(),
                  anchoMm:
                    typeof raw.anchoMm === 'number' && Number.isFinite(raw.anchoMm)
                      ? raw.anchoMm
                      : null,
                  altoPulg: String(raw.altoPulg || '').trim(),
                  altoMm:
                    typeof raw.altoMm === 'number' && Number.isFinite(raw.altoMm)
                      ? raw.altoMm
                      : null,
                  box_2d: boxRaw,
                  imagenDataUrl: cropped,
                  sourcePage: pageNum,
                };
              }

              return {
                tempId: `p${pageNum}_${idx}_${Date.now()}`,
                docId,
                mode: 'herrajes',
                marca: activeMarca,
                clave: safeClave,
                nombre: safeNombre,
                categoria: normalizeHerrajeCategoria(String(raw.categoria || '')),
                presentacion: String(raw.presentacion || '').trim(),
                acabadosColores: String(raw.acabadosColores || '').trim(),
                aplicacion: String(raw.aplicacion || '').trim(),
                box_2d: boxRaw,
                imagenDataUrl: cropped,
                sourcePage: pageNum,
              };
            })
            .filter((x): x is ExtractedCatalogItem => Boolean(x));

          return { skipPage: mapped.length === 0, items: mapped };
        } catch (err) {
          lastError = err instanceof Error ? err : new Error(String(err));
          // Do not burn retries on permanent auth/API-key configuration errors
          if (isPermanentAuthOrConfigError(err)) {
            throw lastError;
          }
          if (attempt < maxAttempts && !pauseRequestedRef.current) {
            const rateLimited = isRateLimitError(err);
            const waitMs = rateLimited
              ? CATALOG_RATE_LIMIT_RETRY_MS
              : computeRetryDelayMs(err, attempt);
            setStatusMessage(
              rateLimited
                ? `Cuota 429 en página ${pageNum}: esperando ${Math.round(waitMs / 1000)} s antes de reintentar (intento ${attempt + 1}/${maxAttempts})...`
                : `Reintentando página ${pageNum} (intento ${attempt + 1}/${maxAttempts})...`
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

  const runProcessingLoop = useCallback(
    async (params: {
      files: File[];
      startPage: number;
      totalPages: number;
      fingerprint: string;
      activeMode: CatalogImporterMode;
      activeMarca: string;
      initialItems: ExtractedCatalogItem[];
      initialSkipped: number[];
      initialFailed: number[];
    }) => {
      const {
        files,
        startPage,
        totalPages,
        fingerprint,
        activeMode,
        activeMarca,
        initialItems,
        initialSkipped,
        initialFailed,
      } = params;

      const primaryFile = files[0];
      const isPdf = files.length === 1 && isPdfFile(primaryFile);

      pauseRequestedRef.current = false;
      setIsProcessing(true);
      setIsPaused(false);
      setLastTechnicalError(null);
      itemsRef.current = [...initialItems];
      skippedRef.current = [...initialSkipped];
      failedRef.current = [...initialFailed];
      let consecutiveFailures = 0;

      try {
        if (isPdf && !pdfDocRef.current) {
          const arrayBuf = await primaryFile.arrayBuffer();
          pdfDocRef.current = await loadPdfDocumentResilient(arrayBuf);
        }

        for (let pageNum = startPage; pageNum <= totalPages; pageNum++) {
          if (pauseRequestedRef.current) {
            setIsPaused(true);
            setIsProcessing(false);
            setStatusMessage(
              `Pausado en página ${pageNum} de ${totalPages}. Puedes reanudar donde se quedó.`
            );
            return;
          }

          setCurrentPage(pageNum);
          setStatusMessage(
            `Procesando página ${pageNum} de ${totalPages}... (${itemsRef.current.length} piezas detectadas)`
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

            if (result.skipPage) {
              skippedRef.current = Array.from(new Set([...skippedRef.current, pageNum]));
              setSkippedPages([...skippedRef.current]);
            } else if (result.items.length > 0) {
              itemsRef.current = [...itemsRef.current, ...result.items];
              setItems([...itemsRef.current]);
            }
          } catch (pageErr) {
            const exactMessage =
              pageErr instanceof Error
                ? pageErr.message
                : String(pageErr || 'Error desconocido al procesar la página');
            console.warn(`[CatalogImporter] Falló página ${pageNum}:`, pageErr);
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
                  fileSizeBytes: files.reduce((a, f) => a + f.size, 0),
                  fileFingerprint: fingerprint,
                  totalPages,
                  currentPage: pageNum,
                  skippedPages: skippedRef.current,
                  failedPages: failedRef.current,
                  items: itemsRef.current,
                });
              }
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

          if (itemsRef.current.length > 0) {
            persistSessionSnapshot({
              mode: activeMode,
              marca: activeMarca,
              fileName: primaryFile.name,
              fileSizeBytes: files.reduce((a, f) => a + f.size, 0),
              fileFingerprint: fingerprint,
              totalPages,
              currentPage: pageNum,
              skippedPages: skippedRef.current,
              failedPages: failedRef.current,
              items: itemsRef.current,
            });
          }

          // Pace Gemini Vision calls with a 1.5s pause between pages to prevent 429 rate limits
          if (pageNum < totalPages && !pauseRequestedRef.current) {
            if (pageSucceeded) {
              setStatusMessage(
                `Página ${pageNum}/${totalPages} lista (${itemsRef.current.length} piezas). Pausa de ritmo 1.5 s...`
              );
            }
            const keptRunning = await interruptibleSleep(
              CATALOG_PAGE_DELAY_MS,
              () => pauseRequestedRef.current
            );
            if (!keptRunning) {
              setIsPaused(true);
              setIsProcessing(false);
              setStatusMessage(
                `Pausado tras página ${pageNum} de ${totalPages}. Puedes reanudar donde se quedó.`
              );
              return;
            }
          }
        }

        setCurrentPage(totalPages);
        setIsProcessing(false);
        setIsPaused(false);
        if (itemsRef.current.length === 0) {
          clearCatalogImportSession();
          setSavedSession(null);
          setStatusMessage(
            `Lectura terminada sin piezas detectadas (${totalPages} páginas revisadas). No se guardó en el historial.`
          );
          onShowToast('⚠️ No se detectaron piezas en el archivo (no se registró en el historial).');
        } else {
          setStatusMessage(
            `Lectura completada: ${totalPages} páginas revisadas · ${itemsRef.current.length} piezas detectadas.`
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
          page: Math.max(1, startPage),
          message: msg,
          consecutiveCount: CATALOG_MAX_CONSECUTIVE_FAILURES,
          aborted: true,
        });
        setStatusMessage(`Error: ${msg}`);
        onShowToast(msg);
      }
    },
    [extractSingleCanvasWithRetry, persistSessionSnapshot, onShowToast]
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
    setStatusMessage('Calculando huella del archivo y verificando duplicados...');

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

      // Refresh history from cloud (automatically purges any 0-piece failed records first)
      let currentHistory = importHistory;
      try {
        currentHistory = await fetchCatalogImportHistory();
        setImportHistory(currentHistory);
      } catch {
        // Use already-loaded history if offline/unauthenticated
      }

      const duplicate = findDuplicateCatalogImport(
        currentHistory,
        fp,
        primaryFile.name,
        totalSizeBytes,
        totalPages
      );

      if (duplicate) {
        setStatusMessage('Archivo repetido detectado. Esperando confirmación del administrador.');
        setDuplicateAlert({
          record: duplicate,
          files,
          fingerprint: fp,
          totalPages,
        });
        return;
      }

      // Not a duplicate -> start automatically from page 1
      pagePreviewMapRef.current.clear();
      setItems([]);
      setSkippedPages([]);
      setFailedPages([]);
      setCurrentPage(0);
      await runProcessingLoop({
        files,
        startPage: 1,
        totalPages,
        fingerprint: fp,
        activeMode: mode,
        activeMarca: marca.trim(),
        initialItems: [],
        initialSkipped: [],
        initialFailed: [],
      });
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
    const nextStart = Math.min(fileTotalPages, Math.max(1, currentPage + 1));
    await runProcessingLoop({
      files: selectedFiles,
      startPage: nextStart,
      totalPages: fileTotalPages,
      fingerprint: fileFingerprint,
      activeMode: mode,
      activeMarca: marca.trim() || 'Proveedor',
      initialItems: items,
      initialSkipped: skippedPages,
      initialFailed: failedPages,
    });
  };

  const handleRestoreSavedSession = () => {
    if (!savedSession) return;
    setMode(savedSession.mode);
    setMarca(savedSession.marca);
    setFileFingerprint(savedSession.fileFingerprint);
    setFileTotalPages(savedSession.totalPages);
    setCurrentPage(savedSession.currentPage);
    setSkippedPages(savedSession.skippedPages || []);
    setFailedPages(savedSession.failedPages || []);
    setItems(savedSession.items || []);
    setIsPaused(savedSession.currentPage < savedSession.totalPages);
    setStatusMessage(
      `Sesión recuperada: página ${savedSession.currentPage} de ${savedSession.totalPages} (${savedSession.items.length} piezas).`
    );
    onShowToast(
      `Sesión recuperada con ${savedSession.items.length} pieza(s). Puedes guardar o reanudar.`,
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
        const next = { ...it, [field]: value };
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
            nombre: 'Nuevo perfil',
            serie: '3"',
            anchoPulg: '',
            anchoMm: null,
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
            categoria: 'herrajes',
            presentacion: 'pieza',
            acabadosColores: 'natural',
            aplicacion: '',
            sourcePage: Math.max(1, currentPage || 1),
          };
    setItems((prev) => [newItem, ...prev]);
  };

  const handleLoadCloudItemsForEdit = async () => {
    setLoadingCloudItems(true);
    try {
      const cloudItems = await fetchCatalogItemsForEdit(mode);
      if (cloudItems.length === 0) {
        onShowToast(
          `No hay piezas guardadas en la nube para ${mode === 'perfiles' ? 'Perfiles' : 'Herrajes/Insumos'}.`
        );
        return;
      }
      setItems(cloudItems);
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
          ? 'Inicia sesión como Administrador en Firebase para cargar piezas existentes de la nube.'
          : err instanceof Error
            ? err.message
            : 'No se pudieron cargar las piezas existentes de la nube.';
      onShowToast(msg);
    } finally {
      setLoadingCloudItems(false);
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
    if (items.length === 0) {
      onShowToast('No hay piezas para guardar en el catálogo');
      return;
    }
    setIsSaving(true);
    setSaveProgress({ saved: 0, total: mergeSummary.total });
    try {
      const latestExisting = await fetchExistingCatalogIds(mode).catch(() => existingIds);
      const sourceFileName = selectedFiles[0]?.name || savedSession?.fileName || 'catalogo.pdf';
      const result = await saveCatalogItemsMerge({
        mode,
        items,
        existingIds: latestExisting,
        sourceFileName,
        onProgress: (saved, total) => setSaveProgress({ saved, total }),
      });

      // Record import history in Firestore ONLY when at least 1 piece was saved
      if (result.totalSaved > 0) {
        const totalSizeBytes =
          selectedFiles.reduce((a, f) => a + f.size, 0) || savedSession?.fileSizeBytes || 0;
        const totalPages = Math.max(1, fileTotalPages || savedSession?.totalPages || 1);
        const fp =
          fileFingerprint ||
          savedSession?.fileFingerprint ||
          `manual:${sourceFileName}|${totalSizeBytes}|${totalPages}`;

        await recordCatalogImportHistory({
          fileName: sourceFileName,
          fileSizeBytes: totalSizeBytes,
          totalPages,
          fileFingerprint: fp,
          marca: marca.trim() || items[0]?.marca || 'Proveedor',
          mode,
          piezasRegistradas: result.totalSaved,
          nuevosCount: result.nuevos,
          actualizadosCount: result.actualizados,
          uploadedAt: Date.now(),
        });
      }

      clearCatalogImportSession();
      setSavedSession(null);
      await loadHistoryAndExisting(mode);
      onShowToast(
        `✅ Guardado inteligente completado: ${result.nuevos} nuevos y ${result.actualizados} actualizados (precios previos intactos).`,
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

  const progressPct =
    fileTotalPages > 0 ? Math.min(100, Math.round((currentPage / fileTotalPages) * 100)) : 0;

  return (
    <div id="admin-catalog-importer-tab" className="flex flex-col gap-5">
      {/* Encabezado */}
      <div className="rounded-2xl border border-slate-700/80 bg-slate-900/85 p-4 sm:p-5 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="m-0 text-[18px] sm:text-[20px] font-black text-white">
              📥 Importador Inteligente de Catálogos (Perfiles, Herrajes e Insumos)
            </h2>
            <p className="m-0 mt-1 text-[12.5px] text-slate-300">
              Procesa PDFs multipágina (60+ páginas) o fotos sueltas con Gemini Vision, recorte limpio en canvas y fusión inteligente sin borrar ni duplicar registros previos.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11.5px] font-extrabold">
            <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-600 text-slate-200">
              {loadingExistingIds
                ? 'Sincronizando nube...'
                : `En nube (${mode === 'perfiles' ? 'Perfiles' : 'Herrajes'}): ${existingIds.size}`}
            </span>
          </div>
        </div>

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
                Página {savedSession.currentPage} de {savedSession.totalPages} ·{' '}
                {savedSession.items.length} pieza(s) detectadas · Guardado el{' '}
                {formatDateTimeEs(savedSession.updatedAt)}
              </span>
            </div>
            <div className="flex items-center gap-2">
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
                onClick={() => {
                  clearCatalogImportSession();
                  setSavedSession(null);
                }}
                className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11.5px] font-bold cursor-pointer"
              >
                Descartar
              </button>
            </div>
          </div>
        )}

        {/* 1. Selector de Tipo de Catálogo (Modo A vs Modo B) */}
        <div className="mb-4">
          <label className="block text-[11.5px] font-extrabold uppercase tracking-wide text-slate-300 mb-2">
            1. Tipo de Catálogo a Importar
          </label>
          <div
            className="grid grid-cols-1 md:grid-cols-2 gap-2.5"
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
              <div className="text-[14px] font-black">
                Modo A: Perfiles de Aluminio
              </div>
              <div className="text-[11.5px] text-slate-300 mt-0.5">
                Ej. Extrusiones Metálicas, Indalum, Cuprum · Extrae clave, nombre, serie, cotas Pulg [mm] y recorte técnico limpio sin marcas de agua.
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
              <div className="text-[14px] font-black">
                Modo B: Herrajes, Selladores e Insumos
              </div>
              <div className="text-[11.5px] text-slate-300 mt-0.5">
                Bisagras, jaladeras, chapas, carretillas, escuadras, selladores, silicones, viniles, felpas y malla mosquitera · Recorte sobre fondo blanco limpio.
              </div>
            </button>
          </div>
        </div>

        {/* 2. Marca / Proveedor y Carga Multipágina PDF o Fotos */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
          <div>
            <label
              htmlFor="inp-importer-marca"
              className="block text-[11.5px] font-extrabold uppercase tracking-wide text-slate-300 mb-1.5"
            >
              2. Marca / Proveedor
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
                  : 'Ej. Herralum, Sika, Bruken, Dow...'
              }
              className="w-full min-h-[42px] rounded-xl border border-slate-600 bg-slate-950/90 px-3.5 text-[13px] font-bold text-white placeholder:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="inp-importer-file"
              className="block text-[11.5px] font-extrabold uppercase tracking-wide text-slate-300 mb-1.5"
            >
              3. Seleccionar PDF Multipágina (60+ págs) o Fotos Sueltas
            </label>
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
                className="flex-1 min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[13px] font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow"
              >
                <FileUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {selectedFiles.length > 0
                    ? `${selectedFiles[0].name}${selectedFiles.length > 1 ? ` (+${selectedFiles.length - 1})` : ''}`
                    : 'Subir PDF completo o fotos...'}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Barra de progreso + Botones Pausar / Reanudar */}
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
                    ? `Procesando página ${currentPage} de ${fileTotalPages}... (${items.length} piezas detectadas)`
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
                  (isPaused || (fileTotalPages > 0 && currentPage < fileTotalPages)) && (
                    <button
                      type="button"
                      id="btn-importer-resume"
                      onClick={() => void handleResume()}
                      className="min-h-[36px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>▶️ Reanudar donde se quedó</span>
                    </button>
                  )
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
                Omitidas (portadas/blanco): {skippedPages.length}
                {failedPages.length > 0 ? ` · Fallidas: ${failedPages.join(', ')}` : ''}
              </span>
            </div>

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
                    setDuplicateAlert(null);
                    setItems([]);
                    setSkippedPages([]);
                    setFailedPages([]);
                    setCurrentPage(0);
                    void runProcessingLoop({
                      files: dup.files,
                      startPage: 1,
                      totalPages: dup.totalPages,
                      fingerprint: dup.fingerprint,
                      activeMode: mode,
                      activeMarca: marca.trim() || dup.record.marca,
                      initialItems: [],
                      initialSkipped: [],
                      initialFailed: [],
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
      <div className="rounded-2xl border border-slate-700/80 bg-slate-900/85 p-4 sm:p-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="m-0 text-[16px] font-black text-white">
              Revisión Previa Editable (Fusión Inteligente sin Duplicar)
            </h3>
            <p className="m-0 text-[12px] text-slate-400 mt-0.5">
              ID único <code className="text-sky-300">marca_clave</code> · Nunca borra la colección y conserva precios o márgenes personalizados previos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
          <div className="overflow-x-auto rounded-xl border border-slate-700">
            <table className="w-full border-collapse text-[12px] text-slate-200 min-w-[760px]">
              <thead>
                <tr className="bg-slate-800/90 text-slate-300 border-b border-slate-700 text-left">
                  <th className="p-2.5">Vista</th>
                  <th className="p-2.5">Acción / ID</th>
                  <th className="p-2.5">Clave</th>
                  <th className="p-2.5">Nombre</th>
                  {mode === 'perfiles' ? (
                    <>
                      <th className="p-2.5">Serie</th>
                      <th className="p-2.5">Ancho (Pulg / mm)</th>
                      <th className="p-2.5">Alto (Pulg / mm)</th>
                    </>
                  ) : (
                    <>
                      <th className="p-2.5">Categoría</th>
                      <th className="p-2.5">Presentación</th>
                      <th className="p-2.5">Acabados / Colores</th>
                      <th className="p-2.5">Aplicación</th>
                    </>
                  )}
                  <th className="p-2.5 text-center">Pág</th>
                  <th className="p-2.5 text-right">Quitar</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const docId = buildCatalogDocId(item.marca, item.clave);
                  const isUpdate = existingIds.has(docId);
                  return (
                    <tr
                      key={item.tempId}
                      className="border-b border-slate-800 hover:bg-slate-800/40"
                    >
                      <td className="p-2">
                        <div className="flex flex-col items-start gap-1.5 min-w-[106px]">
                          <button
                            type="button"
                            onClick={() => setCropTargetTempId(item.tempId)}
                            title="Abrir recortador manual / vista previa"
                            className="p-0 border-0 bg-transparent cursor-pointer group"
                          >
                            {item.imagenDataUrl ? (
                              <img
                                src={item.imagenDataUrl}
                                alt={item.nombre}
                                className="w-16 h-14 object-contain rounded-lg bg-white border border-slate-500 group-hover:border-sky-400 p-0.5 transition-colors"
                              />
                            ) : (
                              <div className="w-16 h-14 rounded-lg bg-slate-800 border border-dashed border-slate-600 group-hover:border-sky-400 flex flex-col items-center justify-center text-[10px] text-slate-400 group-hover:text-sky-300 transition-colors">
                                <Scissors className="w-3.5 h-3.5 mb-0.5" aria-hidden="true" />
                                <span>Sin img</span>
                              </div>
                            )}
                          </button>
                          <button
                            type="button"
                            data-crop-row-btn={item.clave}
                            onClick={() => setCropTargetTempId(item.tempId)}
                            className="px-2 py-1 rounded-md bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-sky-200 text-[10.5px] font-extrabold whitespace-nowrap cursor-pointer"
                          >
                            ✂️ Recortar / Ajustar
                          </button>
                        </div>
                      </td>
                      <td className="p-2">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-extrabold ${
                            isUpdate
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          }`}
                        >
                          {isUpdate ? 'Actualizar' : 'Nuevo'}
                        </span>
                        <div className="mono text-[10px] text-slate-400 mt-0.5 truncate max-w-[140px]">
                          {docId}
                        </div>
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={item.clave}
                          onChange={(e) =>
                            handleUpdateItemField(item.tempId, 'clave', e.target.value)
                          }
                          className="w-24 rounded-lg border border-slate-600 bg-slate-950 px-2 py-1 mono text-[11.5px] font-bold text-white"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={item.nombre}
                          onChange={(e) =>
                            handleUpdateItemField(item.tempId, 'nombre', e.target.value)
                          }
                          className="w-44 rounded-lg border border-slate-600 bg-slate-950 px-2 py-1 text-[12px] font-semibold text-white"
                        />
                      </td>
                      {mode === 'perfiles' ? (
                        <>
                          <td className="p-2">
                            <input
                              type="text"
                              value={item.serie || ''}
                              onChange={(e) =>
                                handleUpdateItemField(item.tempId, 'serie', e.target.value)
                              }
                              className="w-24 rounded-lg border border-slate-600 bg-slate-950 px-2 py-1 text-[11.5px] text-white"
                            />
                          </td>
                          <td className="p-2">
                            <div className="flex gap-1">
                              <input
                                type="text"
                                value={item.anchoPulg || ''}
                                onChange={(e) =>
                                  handleUpdateItemField(item.tempId, 'anchoPulg', e.target.value)
                                }
                                placeholder='Pulg'
                                className="w-16 rounded-lg border border-slate-600 bg-slate-950 px-1.5 py-1 text-[11px] text-white"
                              />
                              <input
                                type="number"
                                step="0.1"
                                value={item.anchoMm ?? ''}
                                onChange={(e) =>
                                  handleUpdateItemField(
                                    item.tempId,
                                    'anchoMm',
                                    e.target.value === '' ? null : Number(e.target.value)
                                  )
                                }
                                placeholder="mm"
                                className="w-16 rounded-lg border border-slate-600 bg-slate-950 px-1.5 py-1 mono text-[11px] text-white"
                              />
                            </div>
                          </td>
                          <td className="p-2">
                            <div className="flex gap-1">
                              <input
                                type="text"
                                value={item.altoPulg || ''}
                                onChange={(e) =>
                                  handleUpdateItemField(item.tempId, 'altoPulg', e.target.value)
                                }
                                placeholder='Pulg'
                                className="w-16 rounded-lg border border-slate-600 bg-slate-950 px-1.5 py-1 text-[11px] text-white"
                              />
                              <input
                                type="number"
                                step="0.1"
                                value={item.altoMm ?? ''}
                                onChange={(e) =>
                                  handleUpdateItemField(
                                    item.tempId,
                                    'altoMm',
                                    e.target.value === '' ? null : Number(e.target.value)
                                  )
                                }
                                placeholder="mm"
                                className="w-16 rounded-lg border border-slate-600 bg-slate-950 px-1.5 py-1 mono text-[11px] text-white"
                              />
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="p-2">
                            <select
                              value={item.categoria || 'herrajes'}
                              onChange={(e) =>
                                handleUpdateItemField(
                                  item.tempId,
                                  'categoria',
                                  e.target.value as HerrajeCategoria
                                )
                              }
                              className="rounded-lg border border-slate-600 bg-slate-950 px-2 py-1 text-[11.5px] text-white"
                            >
                              {HERRAJE_CATEGORIAS.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={item.presentacion || ''}
                              onChange={(e) =>
                                handleUpdateItemField(item.tempId, 'presentacion', e.target.value)
                              }
                              placeholder="Ej. cartucho 300 ml"
                              className="w-28 rounded-lg border border-slate-600 bg-slate-950 px-2 py-1 text-[11.5px] text-white"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={item.acabadosColores || ''}
                              onChange={(e) =>
                                handleUpdateItemField(
                                  item.tempId,
                                  'acabadosColores',
                                  e.target.value
                                )
                              }
                              placeholder="blanco, negro..."
                              className="w-28 rounded-lg border border-slate-600 bg-slate-950 px-2 py-1 text-[11.5px] text-white"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={item.aplicacion || ''}
                              onChange={(e) =>
                                handleUpdateItemField(item.tempId, 'aplicacion', e.target.value)
                              }
                              placeholder="Aplicación..."
                              className="w-32 rounded-lg border border-slate-600 bg-slate-950 px-2 py-1 text-[11.5px] text-white"
                            />
                          </td>
                        </>
                      )}
                      <td className="p-2 text-center mono text-slate-400">{item.sourcePage}</td>
                      <td className="p-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteItemRow(item.tempId)}
                          className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                          aria-label="Eliminar fila"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
            <div className="flex items-center justify-between gap-2 mb-3">
              {historyError ? (
                <span className="text-[12px] text-amber-300 font-semibold">{historyError}</span>
              ) : (
                <span className="text-[12px] text-slate-400 font-semibold inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  Eliminar un registro del historial no borra las piezas guardadas en el catálogo.
                </span>
              )}
              <button
                type="button"
                onClick={() => void loadHistoryAndExisting(mode)}
                disabled={historyLoading}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
                <span>Actualizar</span>
              </button>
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
                    {importHistory.map((rec) => (
                      <tr
                        key={rec.id}
                        className="border-b border-slate-800 hover:bg-slate-800/40"
                      >
                        <td className="p-2.5 font-bold text-white max-w-[220px] truncate">
                          {rec.fileName}
                        </td>
                        <td className="p-2.5 font-semibold text-slate-200">{rec.marca}</td>
                        <td className="p-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold ${
                              rec.mode === 'perfiles'
                                ? 'bg-blue-500/20 text-blue-300 border border-blue-400/40'
                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                            }`}
                          >
                            {rec.mode === 'perfiles' ? 'Perfiles' : 'Herrajes/Insumos'}
                          </span>
                        </td>
                        <td className="p-2.5 text-slate-300 whitespace-nowrap">
                          {formatDateTimeEs(rec.uploadedAt)}
                        </td>
                        <td className="p-2.5 text-center mono font-bold">{rec.totalPages}</td>
                        <td className="p-2.5 text-center mono font-extrabold text-emerald-300">
                          {rec.piezasRegistradas}
                        </td>
                        <td className="p-2.5 text-right">
                          <button
                            type="button"
                            disabled={deletingHistoryId === rec.id}
                            onClick={() => void handleDeleteHistoryRow(rec)}
                            title="Eliminar solo este registro del historial (conserva las piezas del catálogo)"
                            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Quitar</span>
                          </button>
                        </td>
                      </tr>
                    ))}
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
