export type CatalogImporterMode = 'perfiles' | 'herrajes';

export type HerrajeCategoria =
  | 'herrajes'
  | 'selladores'
  | 'silicones'
  | 'viniles'
  | 'malla_mosquitera'
  | 'accesorios';

export interface ExtractedCatalogItem {
  tempId: string;
  docId: string;
  mode: CatalogImporterMode;
  marca: string;
  clave: string;
  nombre: string;
  // Mode A: Perfiles de Aluminio
  serie?: string;
  anchoPulg?: string;
  anchoMm?: number | null;
  altoPulg?: string;
  altoMm?: number | null;
  // Mode B: Herrajes, Selladores e Insumos
  categoria?: HerrajeCategoria;
  presentacion?: string;
  acabadosColores?: string;
  aplicacion?: string;
  // Visual & metadata
  box_2d?: [number, number, number, number];
  imagenDataUrl?: string;
  sourcePage: number;
}

export interface CatalogImportHistoryRecord {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  totalPages: number;
  fileFingerprint: string;
  marca: string;
  mode: CatalogImporterMode;
  piezasRegistradas: number;
  nuevosCount: number;
  actualizadosCount: number;
  uploadedAt: number;
  uploadedByUid?: string;
  uploadedByEmail?: string;
}

export interface CatalogImportSessionState {
  version: 1;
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
  updatedAt: number;
}

export const CATALOG_IMPORT_SESSION_KEY = 'aluminero_admin_catalog_import_session_v1';
export const CATALOG_PDF_RENDER_SCALE = 1.5;
export const CATALOG_PDF_JPEG_QUALITY = 0.85;
export const CATALOG_PDF_MAX_CANVAS_EDGE = 2400;
export const CATALOG_PAGE_DELAY_MS = 1500;
export const CATALOG_RATE_LIMIT_RETRY_MS = 5000;
export const CATALOG_MAX_CONSECUTIVE_FAILURES = 3;
export const CATALOG_CROP_PADDING_PX = 12;
export const CATALOG_CROP_MAX_WIDTH = 320;
export const CATALOG_CROP_EXPORT_QUALITY = 0.82;

export function getPdfWorkerCdnUrl(pdfjsVersion?: string): string {
  const cleanVersion = String(pdfjsVersion || '6.5.438')
    .trim()
    .replace(/^[^0-9]+/, '');
  const safeVersion = /^\d+\.\d+\.\d+/.test(cleanVersion) ? cleanVersion : '6.5.438';
  return `https://cdn.jsdelivr.net/npm/pdfjs-dist@${safeVersion}/build/pdf.worker.min.mjs`;
}

export function computeSafePdfRenderScale(
  baseWidth: number,
  baseHeight: number,
  targetScale: number = CATALOG_PDF_RENDER_SCALE,
  maxEdge: number = CATALOG_PDF_MAX_CANVAS_EDGE
): number {
  const maxBase = Math.max(1, Number(baseWidth) || 1, Number(baseHeight) || 1);
  const capped = maxEdge / maxBase;
  return Math.max(0.5, Math.min(targetScale, capped));
}

export function extractErrorStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const obj = err as { status?: unknown; code?: unknown; httpStatus?: unknown };
  for (const candidate of [obj.status, obj.httpStatus, obj.code]) {
    const num = Number(candidate);
    if (Number.isInteger(num) && num >= 100 && num <= 599) {
      return num;
    }
  }
  return undefined;
}

export function isRateLimitError(err: unknown, httpStatus?: number): boolean {
  const status = httpStatus ?? extractErrorStatus(err);
  if (status === 429) return true;
  const msg = err instanceof Error ? err.message : String(err || '');
  return /\b429\b|RESOURCE_EXHAUSTED|rate[\s_-]*limit|too many requests|quota/i.test(msg);
}

export function isPermanentAuthOrConfigError(err: unknown, httpStatus?: number): boolean {
  const status = httpStatus ?? extractErrorStatus(err);
  if (status === 401 || status === 403) return true;
  const msg = err instanceof Error ? err.message : String(err || '');
  return /API_KEY_INVALID|MISSING_API_KEY|PERMISSION_DENIED|API key not valid|no está configurada la API Key/i.test(
    msg
  );
}

export function computeRetryDelayMs(
  err: unknown,
  attempt: number,
  httpStatus?: number
): number {
  if (isRateLimitError(err, httpStatus)) {
    return CATALOG_RATE_LIMIT_RETRY_MS;
  }
  return Math.max(1000, 1200 * Math.max(1, attempt));
}

export function evaluateConsecutiveFailureState(
  currentConsecutive: number,
  pageSucceeded: boolean,
  maxConsecutive: number = CATALOG_MAX_CONSECUTIVE_FAILURES
): { consecutiveFailures: number; shouldAbort: boolean } {
  if (pageSucceeded) {
    return { consecutiveFailures: 0, shouldAbort: false };
  }
  const next = Math.max(0, currentConsecutive) + 1;
  return {
    consecutiveFailures: next,
    shouldAbort: next >= maxConsecutive,
  };
}

export function isFailedZeroPiecesHistoryRecord(
  rec: Pick<CatalogImportHistoryRecord, 'piezasRegistradas'>
): boolean {
  const count = Number(rec?.piezasRegistradas);
  return !Number.isFinite(count) || count <= 0;
}

export function partitionCatalogImportHistory(
  history: CatalogImportHistoryRecord[]
): {
  valid: CatalogImportHistoryRecord[];
  failed: CatalogImportHistoryRecord[];
} {
  const valid: CatalogImportHistoryRecord[] = [];
  const failed: CatalogImportHistoryRecord[] = [];
  for (const rec of history || []) {
    if (isFailedZeroPiecesHistoryRecord(rec)) {
      failed.push(rec);
    } else {
      valid.push(rec);
    }
  }
  return { valid, failed };
}

export function slugifyCatalogToken(raw: string): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'sin-dato';
}

export function buildCatalogDocId(marca: string, clave: string): string {
  const m = slugifyCatalogToken(marca).slice(0, 50);
  const c = slugifyCatalogToken(clave).slice(0, 60);
  return `${m}_${c}`;
}

export function normalizeHerrajeCategoria(raw?: string): HerrajeCategoria {
  const norm = slugifyCatalogToken(raw || '');
  if (norm.includes('sellador')) return 'selladores';
  if (norm.includes('silicon')) return 'silicones';
  if (norm.includes('vinil') || norm.includes('felpa') || norm.includes('empaque')) return 'viniles';
  if (norm.includes('malla') || norm.includes('mosquiter')) return 'malla_mosquitera';
  if (norm.includes('accesorio') || norm.includes('insumo') || norm.includes('tornill')) return 'accesorios';
  return 'herrajes';
}

export function computeFileFingerprintFallback(
  fileName: string,
  sizeBytes: number,
  totalPages: number
): string {
  const cleanName = String(fileName || '').trim().toLowerCase();
  return `meta:${cleanName}|${Math.max(0, Math.round(sizeBytes))}|${Math.max(0, Math.round(totalPages))}`;
}

export async function computeFileFingerprint(
  fileBuffer: ArrayBuffer | null,
  fileName: string,
  sizeBytes: number,
  totalPages: number
): Promise<string> {
  if (fileBuffer && typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    try {
      const digest = await crypto.subtle.digest('SHA-256', fileBuffer);
      const bytes = Array.from(new Uint8Array(digest));
      const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
      return `sha256:${hex}`;
    } catch {
      // Fall back to deterministic metadata fingerprint
    }
  }
  return computeFileFingerprintFallback(fileName, sizeBytes, totalPages);
}

export function findDuplicateCatalogImport(
  history: CatalogImportHistoryRecord[],
  fingerprint: string,
  fileName: string,
  fileSizeBytes: number,
  totalPages: number
): CatalogImportHistoryRecord | null {
  const cleanName = String(fileName || '').trim().toLowerCase();
  const fallback = computeFileFingerprintFallback(fileName, fileSizeBytes, totalPages);

  for (const rec of history || []) {
    // Never trigger duplicate warning for failed 0-piece attempts
    if (isFailedZeroPiecesHistoryRecord(rec)) {
      continue;
    }
    if (fingerprint && rec.fileFingerprint && rec.fileFingerprint === fingerprint) {
      return rec;
    }
    if (rec.fileFingerprint && rec.fileFingerprint === fallback) {
      return rec;
    }
    if (
      cleanName &&
      rec.fileName.trim().toLowerCase() === cleanName &&
      rec.fileSizeBytes === fileSizeBytes &&
      (totalPages <= 0 || rec.totalPages === totalPages)
    ) {
      return rec;
    }
  }
  return null;
}

export interface MergeClassifiedItem {
  item: ExtractedCatalogItem;
  status: 'nuevo' | 'actualizar';
}

export interface ImportMergeSummary {
  nuevos: number;
  actualizar: number;
  total: number;
  classified: MergeClassifiedItem[];
}

export function computeImportMergeSummary(
  items: ExtractedCatalogItem[],
  existingDocIds: Set<string>
): ImportMergeSummary {
  // Deduplicate by docId within the batch (latest edit wins)
  const dedupMap = new Map<string, ExtractedCatalogItem>();
  for (const item of items || []) {
    const docId = buildCatalogDocId(item.marca, item.clave);
    dedupMap.set(docId, { ...item, docId });
  }

  const classified: MergeClassifiedItem[] = [];
  let nuevos = 0;
  let actualizar = 0;

  for (const item of dedupMap.values()) {
    const exists = existingDocIds.has(item.docId);
    if (exists) {
      actualizar += 1;
      classified.push({ item, status: 'actualizar' });
    } else {
      nuevos += 1;
      classified.push({ item, status: 'nuevo' });
    }
  }

  return {
    nuevos,
    actualizar,
    total: classified.length,
    classified,
  };
}

/**
 * Builds the Firestore merge payload WITHOUT any price or margin fields so that
 * `setDoc(ref, payload, { merge: true })` preserves any custom user/admin pricing.
 */
export function buildCatalogMergePayload(
  item: ExtractedCatalogItem,
  now: number = Date.now(),
  sourceFileName?: string
): Record<string, unknown> {
  const docId = buildCatalogDocId(item.marca, item.clave);
  const base: Record<string, unknown> = {
    docId,
    marca: String(item.marca || '').trim().slice(0, 120),
    clave: String(item.clave || '').trim().slice(0, 80),
    nombre: String(item.nombre || '').trim().slice(0, 200),
    sourcePage: Math.max(1, Number(item.sourcePage) || 1),
    updatedAt: now,
  };

  if (sourceFileName) {
    base.sourceFile = String(sourceFileName).trim().slice(0, 200);
  }
  if (item.imagenDataUrl && item.imagenDataUrl.startsWith('data:image/')) {
    base.imagenDataUrl = item.imagenDataUrl;
  }

  if (item.mode === 'perfiles') {
    base.serie = String(item.serie || '').trim().slice(0, 120);
    base.anchoPulg = String(item.anchoPulg || '').trim().slice(0, 40);
    base.altoPulg = String(item.altoPulg || '').trim().slice(0, 40);
    if (typeof item.anchoMm === 'number' && Number.isFinite(item.anchoMm) && item.anchoMm >= 0) {
      base.anchoMm = Math.round(item.anchoMm * 100) / 100;
    }
    if (typeof item.altoMm === 'number' && Number.isFinite(item.altoMm) && item.altoMm >= 0) {
      base.altoMm = Math.round(item.altoMm * 100) / 100;
    }
  } else {
    base.categoria = normalizeHerrajeCategoria(item.categoria);
    base.presentacion = String(item.presentacion || '').trim().slice(0, 120);
    base.acabadosColores = String(item.acabadosColores || '').trim().slice(0, 200);
    base.aplicacion = String(item.aplicacion || '').trim().slice(0, 240);
  }

  return base;
}

/**
 * Parses a raw `box_2d` value returned by Gemini Vision.
 * Supports standard 4-element arrays `[ymin, xmin, ymax, xmax]`, numeric strings,
 * or object forms (`{ ymin, xmin, ymax, xmax }`).
 */
export function parseRawBox2d(raw: unknown): [number, number, number, number] | undefined {
  if (Array.isArray(raw) && raw.length === 4) {
    const nums = raw.map((v) => Number(v));
    if (nums.every((v) => Number.isFinite(v))) {
      return [nums[0], nums[1], nums[2], nums[3]];
    }
    return undefined;
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const ymin = Number(obj.ymin ?? obj.yMin ?? obj.top ?? obj.y1);
    const xmin = Number(obj.xmin ?? obj.xMin ?? obj.left ?? obj.x1);
    const ymax = Number(obj.ymax ?? obj.yMax ?? obj.bottom ?? obj.y2);
    const xmax = Number(obj.xmax ?? obj.xMax ?? obj.right ?? obj.x2);
    if ([ymin, xmin, ymax, xmax].every((v) => Number.isFinite(v))) {
      return [ymin, xmin, ymax, xmax];
    }
  }
  return undefined;
}

/**
 * Normalizes a Gemini `box_2d: [ymin, xmin, ymax, xmax]` into integer pixel coordinates
 * on the target `<canvas>`, auto-detecting `0–1` vs `0–1000` (and pixel fallback) scales
 * and applying `12px` default padding so technical dimensions (Pulg [mm]) and fine lines
 * are never clipped.
 *
 * `paddingPxOrRatio`:
 * - `0` => no padding
 * - `(0, 1)` => fractional ratio of canvas dimensions (legacy compatibility)
 * - `>= 1` => exact pixel padding on all 4 sides (default `12px`)
 */
export function normalizeBox2dToPixels(
  box2d: [number, number, number, number] | undefined,
  canvasWidth: number,
  canvasHeight: number,
  paddingPxOrRatio: number = CATALOG_CROP_PADDING_PX
): { sx: number; sy: number; sw: number; sh: number } | null {
  if (!Array.isArray(box2d) || box2d.length !== 4) return null;
  if (!Number.isFinite(canvasWidth) || !Number.isFinite(canvasHeight) || canvasWidth < 2 || canvasHeight < 2) {
    return null;
  }

  const [rawYmin, rawXmin, rawYmax, rawXmax] = box2d.map((v) => Number(v));
  if ([rawYmin, rawXmin, rawYmax, rawXmax].some((v) => !Number.isFinite(v))) return null;

  const minYRaw = Math.min(rawYmin, rawYmax);
  const maxYRaw = Math.max(rawYmin, rawYmax);
  const minXRaw = Math.min(rawXmin, rawXmax);
  const maxXRaw = Math.max(rawXmin, rawXmax);

  const maxCoord = Math.max(Math.abs(minYRaw), Math.abs(maxYRaw), Math.abs(minXRaw), Math.abs(maxXRaw));
  if (maxCoord <= 0) return null;

  let rawSx: number;
  let rawSy: number;
  let rawEx: number;
  let rawEy: number;

  if (maxCoord <= 1.001) {
    // Scale 0–1 normalized coordinates
    const ymin = Math.max(0, Math.min(1, minYRaw));
    const ymax = Math.max(0, Math.min(1, maxYRaw));
    const xmin = Math.max(0, Math.min(1, minXRaw));
    const xmax = Math.max(0, Math.min(1, maxXRaw));
    rawSx = Math.floor(xmin * canvasWidth);
    rawSy = Math.floor(ymin * canvasHeight);
    rawEx = Math.ceil(xmax * canvasWidth);
    rawEy = Math.ceil(ymax * canvasHeight);
  } else if (maxCoord <= 1005) {
    // Standard Gemini 0–1000 normalized coordinates
    const ymin = Math.max(0, Math.min(1000, minYRaw));
    const ymax = Math.max(0, Math.min(1000, maxYRaw));
    const xmin = Math.max(0, Math.min(1000, minXRaw));
    const xmax = Math.max(0, Math.min(1000, maxXRaw));
    rawSx = Math.floor((xmin / 1000) * canvasWidth);
    rawSy = Math.floor((ymin / 1000) * canvasHeight);
    rawEx = Math.ceil((xmax / 1000) * canvasWidth);
    rawEy = Math.ceil((ymax / 1000) * canvasHeight);
  } else {
    // Raw pixel coordinates fallback
    rawSx = Math.max(0, Math.min(canvasWidth, Math.floor(minXRaw)));
    rawSy = Math.max(0, Math.min(canvasHeight, Math.floor(minYRaw)));
    rawEx = Math.max(0, Math.min(canvasWidth, Math.ceil(maxXRaw)));
    rawEy = Math.max(0, Math.min(canvasHeight, Math.ceil(maxYRaw)));
  }

  if (rawEx - rawSx < 6 || rawEy - rawSy < 6) return null;

  let padX = 0;
  let padY = 0;
  if (Number.isFinite(paddingPxOrRatio) && paddingPxOrRatio > 0) {
    if (paddingPxOrRatio < 1) {
      padX = Math.round(canvasWidth * paddingPxOrRatio);
      padY = Math.round(canvasHeight * paddingPxOrRatio);
    } else {
      padX = Math.round(paddingPxOrRatio);
      padY = Math.round(paddingPxOrRatio);
    }
  }

  const sx = Math.max(0, rawSx - padX);
  const sy = Math.max(0, rawSy - padY);
  const ex = Math.min(canvasWidth, rawEx + padX);
  const ey = Math.min(canvasHeight, rawEy + padY);

  const sw = Math.max(1, ex - sx);
  const sh = Math.max(1, ey - sy);
  return { sx, sy, sw, sh };
}

/**
 * Computes final export dimensions capping width to `maxWidth` (default 320px)
 * and height to `maxHeight` (default 320px) without deforming aspect ratio.
 */
export function computeCompressedCropDimensions(
  sourceWidth: number,
  sourceHeight: number,
  maxWidth: number = CATALOG_CROP_MAX_WIDTH,
  maxHeight: number = 360
): { outW: number; outH: number } {
  const sw = Math.max(1, Number(sourceWidth) || 1);
  const sh = Math.max(1, Number(sourceHeight) || 1);
  const scaleW = maxWidth / sw;
  const scaleH = maxHeight / sh;
  const scale = Math.min(1, scaleW, scaleH);
  return {
    outW: Math.max(24, Math.min(maxWidth, Math.round(sw * scale))),
    outH: Math.max(24, Math.min(maxHeight, Math.round(sh * scale))),
  };
}

/**
 * Checks whether a rendered PDF page is practically blank (e.g. separator/blank page)
 * by measuring the ratio of dark ink pixels.
 */
export function detectBlankPageFromRgba(
  rgbaData: Uint8ClampedArray,
  sampleStride: number = 16
): { isBlank: boolean; inkRatio: number } {
  const totalPixels = Math.floor(rgbaData.length / 4);
  if (totalPixels === 0) return { isBlank: true, inkRatio: 0 };

  let sampled = 0;
  let darkCount = 0;
  const step = Math.max(1, sampleStride) * 4;

  for (let i = 0; i < rgbaData.length; i += step) {
    const r = rgbaData[i];
    const g = rgbaData[i + 1];
    const b = rgbaData[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    sampled += 1;
    if (lum < 235) {
      darkCount += 1;
    }
  }

  const inkRatio = sampled > 0 ? darkCount / sampled : 0;
  return {
    isBlank: inkRatio < 0.0035,
    inkRatio: Math.round(inkRatio * 10000) / 10000,
  };
}

/**
 * Soft technical contrast cleanup filter (Mode A: Perfiles de Aluminio).
 * Cleans paper tint and faint gray backgrounds to pure white (#FFFFFF) while preserving
 * crisp black CAD lines, fine anti-aliased strokes, and dimension numerals (Pulg [mm]).
 */
export function applySoftTechnicalContrastFilter(
  rgbaData: Uint8ClampedArray,
  whitePoint: number = 224,
  blackPoint: number = 70
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgbaData.length);
  const safeWhite = Math.max(140, Math.min(250, whitePoint));
  const safeBlack = Math.max(10, Math.min(safeWhite - 30, blackPoint));
  const span = safeWhite - safeBlack;

  for (let i = 0; i < rgbaData.length; i += 4) {
    const r = rgbaData[i];
    const g = rgbaData[i + 1];
    const b = rgbaData[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    if (lum >= safeWhite) {
      out[i] = 255;
      out[i + 1] = 255;
      out[i + 2] = 255;
      out[i + 3] = 255;
    } else if (lum <= safeBlack) {
      out[i] = 16;
      out[i + 1] = 16;
      out[i + 2] = 16;
      out[i + 3] = 255;
    } else {
      // Smooth contrast ramp preserving fine anti-aliased CAD strokes & dimension text
      const t = (lum - safeBlack) / span;
      const eased = Math.pow(t, 1.3);
      const v = Math.max(16, Math.min(255, Math.round(16 + eased * (255 - 16))));
      out[i] = v;
      out[i + 1] = v;
      out[i + 2] = v;
      out[i + 3] = 255;
    }
  }
  return out;
}

/**
 * Legacy alias preserved for compatibility: applies soft/high-contrast technical cleanup
 * onto pure #FFFFFF white background.
 */
export function applyHighContrastLineFilter(
  rgbaData: Uint8ClampedArray,
  threshold: number = 195
): Uint8ClampedArray {
  return applySoftTechnicalContrastFilter(rgbaData, threshold, 68);
}

/**
 * Clean white background filter (Mode B: Herrajes / Selladores / Insumos).
 * Removes faint gray/yellow scan cast onto pure white (#FFFFFF) while preserving
 * full original product colors and scale.
 */
export function applyCleanWhiteBgFilter(rgbaData: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgbaData.length);
  for (let i = 0; i < rgbaData.length; i += 4) {
    const r = rgbaData[i];
    const g = rgbaData[i + 1];
    const b = rgbaData[i + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const isNearNeutralBg = lum > 230 && maxC - minC < 18;
    if (isNearNeutralBg) {
      out[i] = 255;
      out[i + 1] = 255;
      out[i + 2] = 255;
      out[i + 3] = 255;
    } else {
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = 255;
    }
  }
  return out;
}

/**
 * Exports a `<canvas>` as compressed `image/webp` (quality 0.82), automatically
 * falling back to `image/jpeg` (quality 0.82) if WebP encoding is unavailable.
 */
export function exportCompressedCanvasDataUrl(
  canvas: HTMLCanvasElement,
  quality: number = CATALOG_CROP_EXPORT_QUALITY
): string {
  const q = Math.max(0.5, Math.min(0.95, quality));
  try {
    const webp = canvas.toDataURL('image/webp', q);
    if (webp && webp.startsWith('data:image/webp')) {
      return webp;
    }
  } catch {
    // Fallback to JPEG below
  }
  return canvas.toDataURL('image/jpeg', q);
}

export function saveCatalogImportSession(session: CatalogImportSessionState): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    if (!Array.isArray(session.items) || session.items.length === 0) {
      localStorage.removeItem(CATALOG_IMPORT_SESSION_KEY);
      return false;
    }
    // Strip oversized dataUrls only if JSON exceeds ~3.5MB so we never blow localStorage quota
    let serialized = JSON.stringify(session);
    if (serialized.length > 3_500_000) {
      const compact: CatalogImportSessionState = {
        ...session,
        items: session.items.map((it) => ({
          ...it,
          imagenDataUrl:
            it.imagenDataUrl && it.imagenDataUrl.length < 35_000 ? it.imagenDataUrl : undefined,
        })),
      };
      serialized = JSON.stringify(compact);
    }
    localStorage.setItem(CATALOG_IMPORT_SESSION_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

export function loadCatalogImportSession(): CatalogImportSessionState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CATALOG_IMPORT_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CatalogImportSessionState;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.items)) return null;
    if (parsed.items.length === 0) {
      localStorage.removeItem(CATALOG_IMPORT_SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearCatalogImportSession(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(CATALOG_IMPORT_SESSION_KEY);
  } catch {
    // ignore
  }
}
