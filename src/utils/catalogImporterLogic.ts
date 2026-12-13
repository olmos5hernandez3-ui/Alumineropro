export type CatalogImporterMode = 'perfiles' | 'herrajes' | 'descuentos';

export type HerrajeCategoria =
  | 'herrajes'
  | 'selladores'
  | 'silicones'
  | 'viniles'
  | 'malla_mosquitera'
  | 'accesorios';

export const HERRAJE_FAMILIAS = [
  'Barras',
  'Bisagras',
  'Carretillas',
  'Escuadras',
  'Jaladeras',
  'Chapas',
  'Selladores',
  'Telas Mosquiteras',
  'Viniles',
  'Línea Europea',
  'Cancel de Baño',
  'Conectores',
  'Sistemas Corredizos',
] as const;

export type HerrajeFamilia = (typeof HERRAJE_FAMILIAS)[number];

export const PERFIL_ROLES_SISTEMA = [
  'Marco / Chambrana',
  'Riel',
  'Cerco',
  'Traslape',
  'Zoclo',
  'Cabezal',
  'Junquillo',
  'Mosquitero',
  'Batiente',
  'Tubo/Ángulo',
] as const;

export type PerfilRolSistema = (typeof PERFIL_ROLES_SISTEMA)[number];

export interface ExtractedCatalogItem {
  tempId: string;
  docId: string;
  mode: CatalogImporterMode;
  marca: string;
  clave: string;
  nombre: string;
  // Mode A: Perfiles de Aluminio
  serie?: string;
  linea?: string;
  rolSistema?: string;
  medidas?: string;
  anchoPulg?: string;
  anchoMm?: number | null;
  altoPulg?: string;
  altoMm?: number | null;
  largoBarra?: string;
  // Mode B: Herrajes, Selladores e Insumos
  categoria?: HerrajeCategoria;
  familia?: string;
  presentacion?: string;
  acabadosColores?: string;
  aplicacion?: string;
  // Visual & metadata
  box_2d?: [number, number, number, number];
  imagenDataUrl?: string;
  sourcePage: number;
  sourcePages?: number[];
  autoClassified?: boolean;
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
  processedPageRanges?: string[];
  processedPagesCount?: number;
  lastProcessedPage?: number;
  uploadedAt: number;
  updatedAt?: number;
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
  rangeStartPage?: number;
  rangeEndPage?: number;
  skippedPages: number[];
  failedPages: number[];
  items: ExtractedCatalogItem[];
  updatedAt: number;
}

export interface ResolvedCatalogPageRange {
  startPage: number;
  endPage: number;
  pageCount: number;
  isCustomRange: boolean;
}

/**
 * Resolves optional user-provided page range inputs ("Página inicial" -> "Página final")
 * against a PDF's detected `totalPages`. Safely clamps to `[1, totalPages]` and swaps if reversed.
 */
export function resolveCatalogPageRange(
  totalPages: number,
  rawStart?: string | number | null,
  rawEnd?: string | number | null
): ResolvedCatalogPageRange {
  const safeTotal = Math.max(1, Math.floor(Number(totalPages) || 1));

  const parseBound = (raw: string | number | null | undefined): number | null => {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'string' && raw.trim() === '') return null;
    const num = Math.floor(Number(raw));
    if (!Number.isFinite(num) || num <= 0) return null;
    return num;
  };

  const parsedStart = parseBound(rawStart);
  const parsedEnd = parseBound(rawEnd);

  let startPage = parsedStart === null ? 1 : Math.max(1, Math.min(safeTotal, parsedStart));
  let endPage = parsedEnd === null ? safeTotal : Math.max(1, Math.min(safeTotal, parsedEnd));

  if (startPage > endPage) {
    const tmp = startPage;
    startPage = endPage;
    endPage = tmp;
  }

  return {
    startPage,
    endPage,
    pageCount: Math.max(1, endPage - startPage + 1),
    isCustomRange: startPage > 1 || endPage < safeTotal,
  };
}

/**
 * Computes percentage progress (`0–100`) within an active page range `[startPage, endPage]`.
 */
export function computeRangeProgressPct(
  currentPage: number,
  startPage: number,
  endPage: number
): number {
  const safeStart = Math.max(1, Math.floor(Number(startPage) || 1));
  const safeEnd = Math.max(safeStart, Math.floor(Number(endPage) || safeStart));
  const safeCurrent = Math.floor(Number(currentPage) || 0);
  if (safeCurrent < safeStart) return 0;
  if (safeCurrent >= safeEnd) return 100;
  const totalInRange = safeEnd - safeStart + 1;
  const doneInRange = safeCurrent - safeStart + 1;
  return Math.max(0, Math.min(100, Math.round((doneInRange / totalInRange) * 100)));
}

export const CATALOG_IMPORT_SESSION_KEY = 'aluminero_admin_catalog_import_session_v1';
export const CATALOG_PDF_RENDER_SCALE = 1.5;
export const CATALOG_PDF_JPEG_QUALITY = 0.85;
export const CATALOG_PDF_MAX_CANVAS_EDGE = 2400;
export const CATALOG_PAGE_DELAY_MS = 1500;
export const CATALOG_RATE_LIMIT_RETRY_MS = 5000;
export const CATALOG_MAX_CONSECUTIVE_FAILURES = 3;
export const CATALOG_AUTOSAVE_PAGE_INTERVAL = 15;
export const CATALOG_DAILY_QUOTA_LIMIT = 500;
export const CATALOG_CROP_PADDING_PX = 12;
export const CATALOG_CROP_MAX_WIDTH = 320;
export const CATALOG_CROP_EXPORT_QUALITY = 0.82;

export function formatQuotaExhaustedMessage(nextPage: number): string {
  const safePage = Math.max(1, Math.floor(Number(nextPage) || 1));
  return `⚠️ Límite diario de cuota IA alcanzado (${CATALOG_DAILY_QUOTA_LIMIT} peticiones/día). Guarda tu avance actual y continúa mañana desde la página ${safePage}.`;
}

export function shouldTriggerCatalogAutosave(
  pagesProcessedSinceLastSave: number,
  interval: number = CATALOG_AUTOSAVE_PAGE_INTERVAL
): boolean {
  const safeInterval = Math.max(1, Math.floor(Number(interval) || CATALOG_AUTOSAVE_PAGE_INTERVAL));
  return Math.floor(Number(pagesProcessedSinceLastSave) || 0) >= safeInterval;
}

/**
 * Compresses a set/iterable of 1-based page numbers into sorted, compact range strings
 * (e.g. `[1,2,3,10,11,12]` -> `["1-3", "10-12"]`) for bounded Firestore storage.
 */
export function compressPagesToRanges(
  pages: Iterable<number>,
  maxPage?: number
): string[] {
  const cap =
    typeof maxPage === 'number' && Number.isFinite(maxPage) && maxPage >= 1
      ? Math.floor(maxPage)
      : 5000;
  const unique = new Set<number>();
  for (const raw of pages) {
    const n = Math.floor(Number(raw));
    if (Number.isFinite(n) && n >= 1 && n <= cap) {
      unique.add(n);
    }
  }
  const sorted = Array.from(unique).sort((a, b) => a - b);
  if (sorted.length === 0) return [];

  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr === prev + 1) {
      prev = curr;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = curr;
      prev = curr;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
  return ranges.slice(0, 250);
}

/**
 * Expands compact range strings (`["1-15", "40-98", "120"]`) back into a `Set<number>`.
 */
export function expandPageRangesToSet(
  ranges?: ReadonlyArray<string> | null,
  maxPage?: number
): Set<number> {
  const cap =
    typeof maxPage === 'number' && Number.isFinite(maxPage) && maxPage >= 1
      ? Math.floor(maxPage)
      : 5000;
  const out = new Set<number>();
  if (!Array.isArray(ranges)) return out;

  for (const token of ranges) {
    const clean = String(token || '').trim();
    if (!clean) continue;
    const rangeMatch = clean.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (rangeMatch) {
      const a = Math.max(1, Math.min(cap, Number(rangeMatch[1])));
      const b = Math.max(1, Math.min(cap, Number(rangeMatch[2])));
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      for (let p = lo; p <= hi; p++) {
        out.add(p);
      }
      continue;
    }
    const singleMatch = clean.match(/^(\d+)$/);
    if (singleMatch) {
      const p = Math.max(1, Math.min(cap, Number(singleMatch[1])));
      out.add(p);
    }
  }
  return out;
}

export function mergeProcessedPageRanges(
  existingRanges?: ReadonlyArray<string> | null,
  newlyProcessedPages?: Iterable<number> | null,
  maxPage?: number
): { ranges: string[]; count: number; lastProcessedPage: number } {
  const merged = expandPageRangesToSet(existingRanges, maxPage);
  const cap =
    typeof maxPage === 'number' && Number.isFinite(maxPage) && maxPage >= 1
      ? Math.floor(maxPage)
      : 5000;
  if (newlyProcessedPages) {
    for (const raw of newlyProcessedPages) {
      const p = Math.floor(Number(raw));
      if (Number.isFinite(p) && p >= 1 && p <= cap) {
        merged.add(p);
      }
    }
  }
  const ranges = compressPagesToRanges(merged, cap);
  let lastProcessedPage = 0;
  for (const p of merged) {
    if (p > lastProcessedPage) lastProcessedPage = p;
  }
  return { ranges, count: merged.size, lastProcessedPage };
}

export function formatProcessedPageRangesLabel(
  ranges?: ReadonlyArray<string> | null,
  maxPreviewRanges: number = 4
): string {
  if (!Array.isArray(ranges) || ranges.length === 0) return '';
  const pretty = ranges.map((r) => String(r).replace('-', '–'));
  if (pretty.length <= maxPreviewRanges) {
    return pretty.join(', ');
  }
  const extra = pretty.length - maxPreviewRanges;
  return `${pretty.slice(0, maxPreviewRanges).join(', ')} (+${extra} más)`;
}

export function suggestNextPendingPage(
  processedPages: Set<number>,
  totalPages: number
): { nextPendingPage: number; pendingCount: number; allPagesProcessed: boolean } {
  const safeTotal = Math.max(1, Math.floor(Number(totalPages) || 1));
  if (!processedPages || processedPages.size === 0) {
    return { nextPendingPage: 1, pendingCount: safeTotal, allPagesProcessed: false };
  }

  let validProcessedCount = 0;
  let maxProcessed = 0;
  for (const p of processedPages) {
    if (p >= 1 && p <= safeTotal) {
      validProcessedCount += 1;
      if (p > maxProcessed) maxProcessed = p;
    }
  }

  const pendingCount = Math.max(0, safeTotal - validProcessedCount);
  if (pendingCount === 0) {
    return { nextPendingPage: 1, pendingCount: 0, allPagesProcessed: true };
  }

  // Prefer continuing sequentially after the highest processed page when pages remain ahead
  if (maxProcessed > 0 && maxProcessed < safeTotal) {
    return {
      nextPendingPage: maxProcessed + 1,
      pendingCount,
      allPagesProcessed: false,
    };
  }

  // Otherwise suggest the first unprocessed page from the beginning
  for (let p = 1; p <= safeTotal; p++) {
    if (!processedPages.has(p)) {
      return { nextPendingPage: p, pendingCount, allPagesProcessed: false };
    }
  }
  return { nextPendingPage: 1, pendingCount: 0, allPagesProcessed: true };
}

export interface FileProcessedMemorySummary {
  processedPages: Set<number>;
  ranges: string[];
  rangesLabel: string;
  processedCount: number;
  lastProcessedPage: number;
  nextPendingPage: number;
  pendingCount: number;
  allPagesProcessed: boolean;
  hasPageMemory: boolean;
  hasLegacyFullImport: boolean;
  matchingRecords: CatalogImportHistoryRecord[];
  latestRecord: CatalogImportHistoryRecord | null;
}

/**
 * Aggregates previously processed pages from Firestore `historial_importaciones_catalogo`
 * for the same PDF file so the next day the importer automatically suggests the next
 * pending page and can skip already-read pages without spending Gemini quota.
 */
export function aggregateProcessedPagesForFile(
  history: CatalogImportHistoryRecord[],
  fingerprint: string,
  fileName: string,
  fileSizeBytes: number,
  totalPages: number
): FileProcessedMemorySummary {
  const safeTotal = Math.max(1, Math.floor(Number(totalPages) || 1));
  const cleanName = String(fileName || '').trim().toLowerCase();
  const fallback = computeFileFingerprintFallback(fileName, fileSizeBytes, safeTotal);

  const matchingRecords: CatalogImportHistoryRecord[] = [];
  for (const rec of history || []) {
    if (isFailedZeroPiecesHistoryRecord(rec)) continue;
    const matchByFp = Boolean(
      fingerprint && rec.fileFingerprint && rec.fileFingerprint === fingerprint
    );
    const matchByFallback = Boolean(rec.fileFingerprint && rec.fileFingerprint === fallback);
    const matchByMeta = Boolean(
      cleanName &&
        rec.fileName.trim().toLowerCase() === cleanName &&
        rec.fileSizeBytes === fileSizeBytes &&
        (safeTotal <= 0 || rec.totalPages === safeTotal)
    );
    if (matchByFp || matchByFallback || matchByMeta) {
      matchingRecords.push(rec);
    }
  }

  const processedPages = new Set<number>();
  let hasLegacyFullImport = false;
  for (const rec of matchingRecords) {
    if (Array.isArray(rec.processedPageRanges) && rec.processedPageRanges.length > 0) {
      const expanded = expandPageRangesToSet(rec.processedPageRanges, safeTotal);
      expanded.forEach((p) => processedPages.add(p));
    } else if (Number(rec.piezasRegistradas) > 0) {
      hasLegacyFullImport = true;
    }
  }

  const ranges = compressPagesToRanges(processedPages, safeTotal);
  const rangesLabel = formatProcessedPageRangesLabel(ranges);
  let lastProcessedPage = 0;
  for (const p of processedPages) {
    if (p > lastProcessedPage) lastProcessedPage = p;
  }
  const suggestion = suggestNextPendingPage(processedPages, safeTotal);

  return {
    processedPages,
    ranges,
    rangesLabel,
    processedCount: processedPages.size,
    lastProcessedPage,
    nextPendingPage: suggestion.nextPendingPage,
    pendingCount: suggestion.pendingCount,
    allPagesProcessed: processedPages.size > 0 && suggestion.allPagesProcessed,
    hasPageMemory: processedPages.size > 0,
    hasLegacyFullImport,
    matchingRecords,
    latestRecord: matchingRecords[0] ?? null,
  };
}

export function buildPagesToProcessPlan(params: {
  startPage: number;
  endPage: number;
  previouslyProcessedPages?: Set<number> | null;
  skipPreviouslyProcessed: boolean;
}): { pagesToProcess: number[]; skippedAlreadyProcessed: number[] } {
  const start = Math.max(1, Math.floor(Number(params.startPage) || 1));
  const end = Math.max(start, Math.floor(Number(params.endPage) || start));
  const pagesToProcess: number[] = [];
  const skippedAlreadyProcessed: number[] = [];

  for (let p = start; p <= end; p++) {
    if (params.skipPreviouslyProcessed && params.previouslyProcessedPages?.has(p)) {
      skippedAlreadyProcessed.push(p);
    } else {
      pagesToProcess.push(p);
    }
  }
  return { pagesToProcess, skippedAlreadyProcessed };
}

/**
 * Deterministic Firestore document ID (`^[a-zA-Z0-9_-]{3,128}$`) for a PDF's
 * incremental import history record in `historial_importaciones_catalogo`.
 */
export function buildCatalogHistoryDocId(
  fileFingerprint: string,
  mode: CatalogImporterMode
): string {
  const cleanFp = String(fileFingerprint || '').trim();
  const shaMatch = cleanFp.match(/^sha256:([a-f0-9]{16,64})$/i);
  if (shaMatch) {
    return `hist_${mode}_${shaMatch[1].toLowerCase().slice(0, 32)}`;
  }
  // FNV-1a 32-bit hash fallback for non-sha256 fingerprints
  let hash = 2166136261;
  const input = `${mode}|${cleanFp}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  const slug = slugifyCatalogToken(cleanFp).slice(0, 40);
  return `hist_${mode}_${slug}_${hex}`.slice(0, 120);
}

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
  rec: Pick<
    CatalogImportHistoryRecord,
    'piezasRegistradas' | 'processedPageRanges' | 'processedPagesCount'
  >
): boolean {
  const count = Number(rec?.piezasRegistradas);
  const hasRecordedPages =
    (Array.isArray(rec?.processedPageRanges) && rec.processedPageRanges.length > 0) ||
    Number(rec?.processedPagesCount) > 0;
  if (hasRecordedPages) return false;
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

export function hasValidCatalogImage(imagenDataUrl?: unknown): boolean {
  if (typeof imagenDataUrl !== 'string') return false;
  const trimmed = imagenDataUrl.trim();
  return (
    (trimmed.startsWith('data:image/') || trimmed.startsWith('https://')) &&
    trimmed.length > 32
  );
}

export function isMisspelledCatalogBrand(marca?: unknown, docId?: unknown): boolean {
  const combined = `${String(marca || '')} ${String(docId || '')}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\bextrucciones\b|extrucciones[-_\s]?metalicas/i.test(combined);
}

export function isMissingOrInvalidCatalogName(nombre?: unknown): boolean {
  if (typeof nombre !== 'string') return true;
  const cleaned = nombre.trim().toLowerCase();
  if (!cleaned) return true;
  return cleaned === 'sin nombre' || cleaned === 'sin dato' || cleaned === 'undefined' || cleaned === 'null';
}

/**
 * Selective residue classifier for `"🧹 Limpiar residuos del catálogo"`.
 * Returns `isResidue: true` ONLY for incomplete or corrupted catalog records:
 * 1) Missing/invalid image (`Sin img`)
 * 2) Missing/empty name
 * 3) Misspelled brand (`extrucciones-metalicas`)
 * Valid items with both a real image and a real name are NEVER marked as residue.
 */
export function isCatalogResidueDoc(doc: {
  docId?: string;
  marca?: unknown;
  clave?: unknown;
  nombre?: unknown;
  imagenDataUrl?: unknown;
}): { isResidue: boolean; reasons: Array<'sin-imagen' | 'sin-nombre' | 'marca-mal-escrita'> } {
  const reasons: Array<'sin-imagen' | 'sin-nombre' | 'marca-mal-escrita'> = [];
  if (!hasValidCatalogImage(doc.imagenDataUrl)) {
    reasons.push('sin-imagen');
  }
  if (isMissingOrInvalidCatalogName(doc.nombre)) {
    reasons.push('sin-nombre');
  }
  if (isMisspelledCatalogBrand(doc.marca, doc.docId)) {
    reasons.push('marca-mal-escrita');
  }
  return { isResidue: reasons.length > 0, reasons };
}

/**
 * Matches Firestore `catalogo_perfiles` documents belonging to Extrusiones Metálicas
 * (`Extrusiones Metálicas`, `extrusiones-metalicas`, `EXTMET`, etc.) for bulk
 * `linea: "Línea Nacional"` tagging without touching misspelled residue docs.
 */
export function isExtrusionesMetalicasDoc(doc: {
  docId?: string;
  marca?: unknown;
}): boolean {
  if (isMisspelledCatalogBrand(doc.marca, doc.docId)) return false;
  const normMarca = String(doc.marca || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const normId = String(doc.docId || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  return (
    normMarca === 'extmet' ||
    /\bextmet\b/.test(normMarca) ||
    normMarca.includes('extrusiones metalicas') ||
    normId.startsWith('extrusiones-metalicas_') ||
    normId.startsWith('extmet_')
  );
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

function normalizeFamiliaSearchToken(raw?: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CANONICAL_FAMILIA_BY_TOKEN = new Map<string, HerrajeFamilia>(
  HERRAJE_FAMILIAS.map((fam) => [normalizeFamiliaSearchToken(fam), fam])
);

function matchHerrajeFamiliaFromText(text: string): HerrajeFamilia | '' {
  const norm = normalizeFamiliaSearchToken(text);
  if (!norm) return '';

  const exact = CANONICAL_FAMILIA_BY_TOKEN.get(norm);
  if (exact) return exact;

  if (
    norm.includes('cancel de bano') ||
    norm.includes('canceles de bano') ||
    norm.includes('canceleria de bano') ||
    norm.includes('regadera') ||
    norm.includes('ducha') ||
    /\bbano\b/.test(norm)
  ) {
    return 'Cancel de Baño';
  }
  if (
    norm.includes('linea europea') ||
    norm.includes('canal europeo') ||
    norm.includes('eurovent') ||
    norm.includes('euroalum') ||
    /\beuropea\b/.test(norm)
  ) {
    return 'Línea Europea';
  }
  if (
    norm.includes('carretilla') ||
    norm.includes('rodaja') ||
    norm.includes('rodamiento') ||
    norm.includes('balero') ||
    norm.includes('tandem')
  ) {
    return 'Carretillas';
  }
  if (
    norm.includes('sistemas corredizos') ||
    norm.includes('sistema corredizo') ||
    norm.includes('kit corredizo') ||
    norm.includes('riel corredizo')
  ) {
    return 'Sistemas Corredizos';
  }
  if (
    norm.includes('telas mosquiteras') ||
    norm.includes('tela mosquitera') ||
    norm.includes('malla mosquitera') ||
    norm.includes('mosquiter')
  ) {
    return 'Telas Mosquiteras';
  }
  if (
    norm.includes('selladores y silicones') ||
    norm.includes('sellador') ||
    norm.includes('silicon') ||
    norm.includes('poliuretano') ||
    norm.includes('sellante')
  ) {
    return 'Selladores';
  }
  if (
    norm.includes('viniles y empaques') ||
    norm.includes('vinil') ||
    norm.includes('empaque') ||
    norm.includes('felpa') ||
    norm.includes('burlete') ||
    norm.includes('epdm')
  ) {
    return 'Viniles';
  }
  if (
    norm.includes('bisagras y pivotes') ||
    norm.includes('bisagra') ||
    norm.includes('pivote') ||
    norm.includes('cierrapuerta') ||
    norm.includes('gozne')
  ) {
    return 'Bisagras';
  }
  if (
    norm.includes('carretilla') ||
    norm.includes('rodaja') ||
    norm.includes('rodamiento') ||
    norm.includes('balero') ||
    norm.includes('tandem')
  ) {
    return 'Carretillas';
  }
  if (norm.includes('escuadra') || norm.includes('esquinero')) {
    return 'Escuadras';
  }
  if (
    norm.includes('jaladera') ||
    norm.includes('tirador') ||
    norm.includes('manija') ||
    norm.includes('manilla') ||
    norm.includes('pomo')
  ) {
    return 'Jaladeras';
  }
  if (
    norm.includes('chapas y seguros') ||
    norm.includes('chapa') ||
    norm.includes('cerradura') ||
    norm.includes('seguro') ||
    norm.includes('pasador') ||
    norm.includes('cerrojo') ||
    norm.includes('picaporte') ||
    norm.includes('cierre') ||
    norm.includes('cilindro')
  ) {
    return 'Chapas';
  }
  if (
    norm.includes('conectores y clipos') ||
    norm.includes('conector') ||
    norm.includes('clipo') ||
    /\bclip(?:s)?\b/.test(norm) ||
    norm.includes('abrazadera') ||
    norm.includes('sujetador') ||
    norm.includes('arana') ||
    norm.includes('herraje de fijacion')
  ) {
    return 'Conectores';
  }
  if (
    norm.includes('barra') ||
    norm.includes('antipanico') ||
    norm.includes('toallero')
  ) {
    return 'Barras';
  }

  return '';
}

/**
 * Classifies a Mode B hardware/supply item into one of the 13 canonical hardware families.
 * Prioritizes explicit `rawFamilia` (from page header / Gemini Vision) before inspecting hints.
 */
export function normalizeHerrajeFamilia(
  rawFamilia?: string,
  fallbackHints?: string
): HerrajeFamilia | '' {
  const fromExplicit = matchHerrajeFamiliaFromText(rawFamilia || '');
  if (fromExplicit) return fromExplicit;
  const fromHints = matchHerrajeFamiliaFromText(fallbackHints || '');
  if (fromHints) return fromHints;
  return '';
}

/**
 * Maps a canonical hardware family onto Firestore's strict `HerrajeCategoria` enum
 * while preserving backward compatibility with existing filters and security rules.
 */
export function inferHerrajeCategoriaFromFamilia(
  familia?: string,
  rawCategoria?: string
): HerrajeCategoria {
  const normFam = normalizeHerrajeFamilia(familia);
  const normRaw = slugifyCatalogToken(rawCategoria || '');

  if (normFam === 'Selladores') {
    if (normRaw.includes('silicon')) return 'silicones';
    return 'selladores';
  }
  if (normFam === 'Telas Mosquiteras') return 'malla_mosquitera';
  if (normFam === 'Viniles') return 'viniles';
  if (normRaw) return normalizeHerrajeCategoria(rawCategoria);
  return 'herrajes';
}

/**
 * Detects whether a `box_2d` corresponds to a decorative vertical side-banner / tab
 * along the extreme left or right margin of a catalog page (common in 300+ page catalogs
 * like Herralum) or an ultra-thin decorative header/footer strip.
 */
export function isDecorativeSideBannerBox2d(
  box2d?: [number, number, number, number] | null
): boolean {
  if (!Array.isArray(box2d) || box2d.length !== 4) return false;
  const nums = box2d.map((v) => Number(v));
  if (nums.some((v) => !Number.isFinite(v))) return false;

  const maxCoord = Math.max(...nums.map((v) => Math.abs(v)));
  if (maxCoord <= 0) return false;
  const scale = maxCoord <= 1.001 ? 1000 : 1;

  const ymin = Math.min(nums[0], nums[2]) * scale;
  const ymax = Math.max(nums[0], nums[2]) * scale;
  const xmin = Math.min(nums[1], nums[3]) * scale;
  const xmax = Math.max(nums[1], nums[3]) * scale;

  const width = xmax - xmin;
  const height = ymax - ymin;

  // Narrow vertical strip hugging left or right page edge (decorative section tab / banner)
  const hugsLeftEdge = xmin <= 65 && xmax <= 135;
  const hugsRightEdge = xmin >= 865 && xmax >= 935;
  if ((hugsLeftEdge || hugsRightEdge) && width <= 135 && height >= 420) {
    return true;
  }

  // Ultra-thin page header / footer banner strip
  if ((ymax <= 65 || ymin >= 935) && height <= 65 && width >= 600) {
    return true;
  }

  return false;
}

/**
 * Filters out table-of-contents / index lines, section divider pages without product codes,
 * and decorative catalog banners so Mode B focuses exclusively on individual product cards.
 */
export function isLikelyIndexOrNoiseCatalogItem(
  raw: Record<string, unknown>,
  mode: CatalogImporterMode
): boolean {
  const clave = firstNonEmptyString(raw.clave, raw.codigo, raw.code, raw.id);
  const nombre = firstNonEmptyString(
    raw.nombre,
    raw.name,
    raw.descripcion,
    raw.description,
    raw.titulo
  );
  const etiqueta = firstNonEmptyString(
    raw.etiqueta,
    raw.label,
    raw.textoInferior,
    raw.texto_inferior,
    raw.caption
  );

  const normClave = normalizeFamiliaSearchToken(clave);
  const normNombre = normalizeFamiliaSearchToken(nombre);

  // Explicit page/index/divider markers in code field (e.g. "Pág. 42", "Indice", "Cap. 3", "Sección 5")
  if (
    normClave &&
    /^(?:pag|pagina|p|indice|contenido|capitulo|cap|seccion|tabla|divisoria|banner|portada)\b/.test(
      normClave
    )
  ) {
    return true;
  }

  // Table of contents / divider / cover / banner labels in name field
  if (
    normNombre &&
    /^(?:indice(?:\s+general|\s+de\s+contenido)?|tabla\s+de\s+contenido|contenido|portada|contraportada|directorio|sucursales|catalogo\s+general|pagina\s+\d+|pagina\s+divisoria|seccion\s+\d+|banner\s+lateral)$/.test(
      normNombre
    )
  ) {
    return true;
  }

  // Dotted TOC line like "Bisagras hidráulicas .......... 45"
  if (nombre && /\.{3,}\s*\d+\s*$/.test(nombre)) {
    return true;
  }

  // Decorative vertical side-banner / margin strip geometry in Mode B
  const parsedBox = parseRawBox2d(raw.box_2d);
  if (mode === 'herrajes' && parsedBox && isDecorativeSideBannerBox2d(parsedBox)) {
    return true;
  }

  // Divider page / side banner with no product code in Mode B
  if (mode === 'herrajes') {
    const canExtractCodeFromName = Boolean(nombre && splitProfileCodeAndName(nombre));
    const canExtractCodeFromLabel = Boolean(etiqueta && splitProfileCodeAndName(etiqueta));
    if (!clave && !canExtractCodeFromName && !canExtractCodeFromLabel) {
      return true;
    }
    if (!clave && (!normNombre || CANONICAL_FAMILIA_BY_TOKEN.has(normNombre))) {
      return true;
    }
    if (
      !clave &&
      /^(?:herralum|catalogo|herrajes|linea|division|seccion)\b/.test(normNombre) &&
      normNombre.split(' ').length <= 3
    ) {
      return true;
    }
  }

  return false;
}

const SPANISH_LOWER_CONNECTORS = new Set([
  'de',
  'del',
  'la',
  'las',
  'el',
  'los',
  'y',
  'e',
  'en',
  'con',
  'sin',
  'para',
  'por',
  'a',
  'al',
  'o',
]);

const PRESERVED_UPPER_ACRONYMS = new Set([
  'PVC',
  'HD',
  'UV',
  'LED',
  'CAD',
  'CNC',
  'T5',
  'T6',
  'EPDM',
  'ABS',
  'AC',
  'DC',
]);

function firstNonEmptyString(...values: unknown[]): string {
  for (const v of values) {
    if (typeof v === 'string') {
      const trimmed = v.trim();
      if (trimmed) return trimmed;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      return String(v);
    }
  }
  return '';
}

function parseOptionalMmNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.round(raw * 100) / 100;
  }
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(',', '.');
    if (!cleaned) return null;
    const match = cleaned.match(/(\d+(?:\.\d+)?)/);
    if (!match) return null;
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.round(parsed * 100) / 100;
    }
  }
  return null;
}

function cleanInchToken(raw: unknown): string {
  const str = firstNonEmptyString(raw)
    .replace(/[”″]/g, '"')
    .replace(/\b(?:pulgadas?|pulg\.?|in\.?)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/"+$/g, '')
    .trim();
  return str;
}

/**
 * Formats catalog profile/hardware names cleanly:
 * - Converts ALL-CAPS catalog labels ("BOLSA", "TAPA BOLSA", "ESCALONADO", "JUNQUILLO")
 *   into clean Spanish Title Case ("Bolsa", "Tapa Bolsa", "Escalonado", "Junquillo").
 * - Preserves already mixed-case names ("Cabezal Serie 3\"", "Jamba Lateral").
 */
export function formatCatalogProfileName(raw: string): string {
  const clean = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';

  const letters = clean.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
  const isAllUpper =
    letters.length > 0 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
  if (!isAllUpper) {
    return clean;
  }

  return clean
    .split(' ')
    .map((token, idx) => {
      const upper = token.toUpperCase();
      if (PRESERVED_UPPER_ACRONYMS.has(upper)) return upper;
      const lower = token.toLowerCase();
      if (idx > 0 && SPANISH_LOWER_CONNECTORS.has(lower)) {
        return lower;
      }
      return lower.replace(/[a-záéíóúüñ]/, (ch) => ch.toUpperCase());
    })
    .join(' ');
}

/**
 * Splits a combined catalog label such as "9073 BOLSA", "9075 TAPA BOLSA",
 * or "EM-9073 - ESCALONADO" into `{ clave, nombre }`.
 */
export function splitProfileCodeAndName(
  raw: string
): { clave: string; nombre: string } | null {
  const clean = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return null;

  const match = clean.match(
    /^([A-Za-z]{0,5}[-_/]?\d{2,}[A-Za-z0-9./-]*)\s*(?:[-–:|]\s*|\s+)([A-Za-zÁÉÍÓÚÜÑáéíóúüñ].*)$/
  );
  if (!match) return null;

  const code = match[1].trim();
  const rest = match[2].trim();
  if (!code || !rest) return null;
  if (/["”″]$/.test(code)) return null;
  if (/^(?:mm|cm|m|ml|kg|g|pulg|in)\b/i.test(rest)) return null;

  return {
    clave: code,
    nombre: formatCatalogProfileName(rest),
  };
}

export const PROFILE_MEDIDAS_FALLBACK = 'Sin acotación (verificar plano)';

export function isPlaceholderMedidas(raw?: string | null): boolean {
  const clean = String(raw || '')
    .trim()
    .toLowerCase();
  if (!clean) return true;
  return /^(?:sin\s+acotaci[oó]n|por\s+verificar|n\/a|na|sin\s+dato|sin\s+medidas|-+)$/i.test(
    clean.replace(/\([^)]*\)/g, '').trim()
  );
}

function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function parseInchFractionToDecimal(raw: string): number | null {
  const clean = cleanInchToken(raw).replace(',', '.');
  if (!clean) return null;

  const mixed = clean.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const num = Number(mixed[2]);
    const den = Number(mixed[3]);
    if (Number.isFinite(whole) && Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return whole + num / den;
    }
  }

  const frac = clean.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return num / den;
    }
  }

  const dec = clean.match(/^(\d+(?:\.\d+)?)$/);
  if (dec) {
    const val = Number(dec[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }

  return null;
}

export function formatMmToStandardInch(mm: number): string {
  if (!Number.isFinite(mm) || mm <= 0) return '';
  const exactInches = mm / 25.4;
  const sixteenths = Math.round(exactInches * 16);
  if (sixteenths > 0) {
    const snappedInches = sixteenths / 16;
    if (Math.abs(snappedInches * 25.4 - mm) <= 0.35) {
      const whole = Math.floor(sixteenths / 16);
      const rem = sixteenths % 16;
      if (rem === 0) return String(whole);
      const d = gcdInt(rem, 16);
      const fracStr = `${rem / d}/${16 / d}`;
      return whole > 0 ? `${whole} ${fracStr}` : fracStr;
    }
  }
  return String(Math.round(exactInches * 100) / 100);
}

function buildFormattedDimensionSide(pulgRaw: unknown, mmRaw: unknown): string {
  const pulg = cleanInchToken(pulgRaw);
  let mm = parseOptionalMmNumber(mmRaw);

  if (pulg && mm !== null && mm > 0) {
    return `${pulg}" [${mm} mm]`;
  }
  if (pulg) {
    const dec = parseInchFractionToDecimal(pulg);
    if (dec !== null && dec > 0) {
      mm = Math.round(dec * 25.4 * 100) / 100;
      return `${pulg}" [${mm} mm]`;
    }
    return `${pulg}"`;
  }
  if (mm !== null && mm > 0) {
    const inferredPulg = formatMmToStandardInch(mm);
    return inferredPulg ? `${inferredPulg}" [${mm} mm]` : `[${mm} mm]`;
  }
  return '';
}

/**
 * Normalizes a dimensional string from technical drawings or tables into the standard
 * `Pulg [mm]` display format (e.g. `3" [76.2 mm] x 1 1/2" [38.1 mm]`).
 */
export function normalizeProfileMedidasString(raw: string): string {
  const clean = String(raw || '')
    .replace(/[”″]/g, '"')
    .replace(/\u00d7/g, 'x')
    .replace(/\(\s*(\d+(?:[.,]\d+)?)\s*mm\s*\)/gi, '[$1 mm]')
    .replace(/(\d+(?:[.,]\d+)?)\s*mm\b/gi, '$1 mm')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || isPlaceholderMedidas(clean)) return '';

  // Preserve complex multi-annotation strings (3+ dimensions or extra wall-thickness notes)
  if (/\b(?:esp\.?|espesor|cal\.?|calibre|peso|kg\/m|per[ií]metro)\b/i.test(clean)) {
    return clean;
  }

  const parts = clean
    .split(/\s*[x×]\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 1 || parts.length === 2) {
    const hasGlobalMmOnly =
      parts.length === 2 &&
      !/["”″]|pulg/i.test(clean) &&
      /\bmm\b/i.test(parts[1]) &&
      !/\bmm\b/i.test(parts[0]) &&
      /^\d+(?:[.,]\d+)?$/.test(parts[0]);

    const parseOne = (part: string, treatBareNumberAsMm: boolean): string => {
      const mmMatch =
        part.match(/\[\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*\]/i) ||
        part.match(/(\d+(?:[.,]\d+)?)\s*mm\b/i);
      let mm = mmMatch ? parseOptionalMmNumber(mmMatch[1]) : null;
      const withoutMm = part
        .replace(/\[[^\]]*\]/g, '')
        .replace(/\d+(?:[.,]\d+)?\s*mm\b/gi, '')
        .trim();

      let pulg = '';
      if (treatBareNumberAsMm && mm === null && /^\d+(?:[.,]\d+)?$/.test(withoutMm)) {
        mm = parseOptionalMmNumber(withoutMm);
      } else {
        const pulgMatch = withoutMm.match(/^(\d+(?:\s+\d+\/\d+|\.\d+|\/\d+)?)\s*(?:"|pulg\.?|in\.?)?$/i);
        if (pulgMatch) {
          pulg = pulgMatch[1].trim();
        }
      }

      if (!pulg && mm === null) return '';
      return buildFormattedDimensionSide(pulg, mm);
    };

    const side1 = parseOne(parts[0], hasGlobalMmOnly);
    const side2 = parts[1] ? parseOne(parts[1], false) : '';

    if (parts.length === 2 && side1 && side2) {
      return `${side1} x ${side2}`;
    }
    if (parts.length === 1 && side1) {
      return side1;
    }
  }

  return clean;
}

const EMBEDDED_DIMENSION_PATTERNS: RegExp[] = [
  // Two-sided Pulg [mm] x Pulg [mm] or Pulg (mm) x Pulg (mm)
  /\d+(?:\s+\d+\/\d+|\.\d+|\/\d+)?\s*["”″]\s*[\[(]\s*\d+(?:[.,]\d+)?\s*mm\s*[\])]\s*[x×]\s*\d+(?:\s+\d+\/\d+|\.\d+|\/\d+)?\s*["”″]\s*[\[(]\s*\d+(?:[.,]\d+)?\s*mm\s*[\])]/i,
  // Two-sided mm x mm (e.g. 76.2 mm x 38.1 mm, [76.2 mm] x [38.1 mm], 76.2 x 38.1 mm)
  /\[?\s*\d+(?:[.,]\d+)?\s*(?:mm)?\s*\]?\s*[x×]\s*\[?\s*\d+(?:[.,]\d+)?\s*mm\s*\]?/i,
  // Two-sided inch x inch (e.g. 3" x 1 1/2", 1 1/2" x 1 3/4")
  /\d+(?:\s+\d+\/\d+|\.\d+|\/\d+)?\s*["”″]\s*[x×]\s*\d+(?:\s+\d+\/\d+|\.\d+|\/\d+)?\s*["”″]/i,
  // Single-sided Pulg [mm] or Pulg (mm)
  /\d+(?:\s+\d+\/\d+|\.\d+|\/\d+)?\s*["”″]\s*[\[(]\s*\d+(?:[.,]\d+)?\s*mm\s*[\])]/i,
  // Single-sided [mm] or (mm) or plain mm (e.g. [38.1 mm], (44.45 mm), 38.1 mm)
  /[\[(]\s*\d+(?:[.,]\d+)?\s*mm\s*[\])]|\b\d+(?:[.,]\d+)?\s*mm\b/i,
];

/**
 * Extracts explicit dimensional callouts (Pulg [mm], mm x mm, A" x B", etc.) that may have
 * leaked into `serie`, `etiqueta`, `nombre`, or `presentacion`, WITHOUT misinterpreting clean
 * system names such as `"Bolsa Serie 1 1/2\""` or `"Corrediza Serie 3\""`.
 */
export function extractDimensionalCalloutsFromText(text?: string | null): string {
  const raw = String(text || '')
    .replace(/[”″]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return '';

  // Remove "6.10 m" bar length mentions so we only extract profile cross-section callouts
  const withoutBarLen = raw.replace(/\b(?:largo\s*[:=]?\s*)?6[.,]10\s*m\b/gi, '').trim();
  for (const pattern of EMBEDDED_DIMENSION_PATTERNS) {
    const match = withoutBarLen.match(pattern);
    if (match && match[0]) {
      const normalized = normalizeProfileMedidasString(match[0]);
      if (normalized) return normalized;
    }
  }
  return '';
}

function inferNominalInchFromSystemText(text?: string | null): string {
  const raw = String(text || '')
    .replace(/[”″]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return '';
  const match = raw.match(/\b(\d+(?:\s+\d+\/\d+|\/\d+|\.\d+)?)\s*"/);
  if (match && match[1]) {
    return buildFormattedDimensionSide(match[1], null);
  }
  return '';
}

/**
 * Strips any leaked dimensional callouts (e.g. `1 1/2" [38.1 mm] x 1 3/4" [44.45 mm]`,
 * `(76.2 mm x 38.1 mm)`, `[38.1 mm]`) from `SERIE / LÍNEA` so that `serie` holds ONLY
 * the clean architectural system name (e.g. `Bolsa Serie 1 1/2"`, `Corrediza Serie 3"`).
 */
export function sanitizeProfileSerieSystemName(
  rawSerie: string,
  fallbackHints?: {
    linea?: string;
    sistema?: string;
    categoria?: string;
    nombre?: string;
    anchoPulg?: string;
  }
): string {
  const stripDimsFromCandidate = (candidate?: string): string => {
    let text = String(candidate || '')
      .replace(/[”″]/g, '"')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) return '';

    for (const pattern of EMBEDDED_DIMENSION_PATTERNS) {
      text = text.replace(new RegExp(pattern.source, 'gi'), ' ');
    }

    // Remove empty parentheses/brackets and dangling punctuation/separators left after stripping dims
    text = text
      .replace(/\(\s*[,;:\-|/·]*\s*\)/g, ' ')
      .replace(/\[\s*[,;:\-|/·]*\s*\]/g, ' ')
      .replace(/\b(?:medidas?|cotas?|dimensiones?|acotaci[oó]n(?:es)?)\s*[:=-]?\s*/gi, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s·\-–—|:,/;()\[\]]+|[\s·\-–—|:,/;(\[]+$/g, '')
      .replace(/\s*\)\s*$/, '')
      .trim();

    // Reject remnants that are only bare unit words or numbers without inch/system meaning
    if (!text || /^(?:x|mm|cm|m|pulg|in|de|del|para)$/i.test(text)) {
      return '';
    }
    return text;
  };

  const candidates = [
    rawSerie,
    fallbackHints?.sistema,
    fallbackHints?.linea,
    fallbackHints?.categoria,
  ];
  for (const cand of candidates) {
    const cleaned = stripDimsFromCandidate(cand);
    if (cleaned) return cleaned;
  }

  // Fallback: infer a clean system label if Gemini dumped only dimensions into `serie`
  const baseInch = cleanInchToken(fallbackHints?.anchoPulg);
  if (baseInch) {
    const normNombre = normalizeFamiliaSearchToken(fallbackHints?.nombre || '');
    if (normNombre.includes('bolsa')) {
      return `Bolsa Serie ${baseInch}"`;
    }
    if (
      normNombre.includes('corrediz') ||
      normNombre.includes('riel') ||
      normNombre.includes('traslape') ||
      normNombre.includes('cerco')
    ) {
      return `Corrediza Serie ${baseInch}"`;
    }
    return `Serie ${baseInch}"`;
  }

  return '';
}

/**
 * Formats dimensions into the standard editable `Pulg [mm]` display string:
 * e.g. `3" [76.2 mm] x 1 1/2" [38.1 mm]`.
 */
export function formatCatalogMedidas(fields: {
  medidas?: unknown;
  dimensiones?: unknown;
  cotas?: unknown;
  acotaciones?: unknown;
  acotacion?: unknown;
  medidasPlano?: unknown;
  medidasTabla?: unknown;
  anchoPulg?: unknown;
  anchoMm?: unknown;
  altoPulg?: unknown;
  altoMm?: unknown;
}): string {
  const direct = firstNonEmptyString(
    fields.medidas,
    fields.dimensiones,
    fields.cotas,
    fields.acotaciones,
    fields.acotacion,
    fields.medidasPlano,
    fields.medidasTabla
  );
  if (direct && !isPlaceholderMedidas(direct)) {
    const normalizedDirect = normalizeProfileMedidasString(direct);
    if (normalizedDirect) return normalizedDirect;
  }

  const ancho = buildFormattedDimensionSide(fields.anchoPulg, fields.anchoMm);
  const alto = buildFormattedDimensionSide(fields.altoPulg, fields.altoMm);
  if (ancho && alto) return `${ancho} x ${alto}`;
  return ancho || alto || '';
}

/**
 * Parses an editable `medidas` string (e.g. `3" [76.2 mm] x 1 1/2" [38.1 mm]`)
 * back into structured `anchoPulg`, `anchoMm`, `altoPulg`, `altoMm` values for
 * Firestore persistence under strict schema rules.
 */
export function parseMedidasToDimensions(medidas: string): {
  anchoPulg: string;
  anchoMm: number | null;
  altoPulg: string;
  altoMm: number | null;
} {
  const clean = String(medidas || '')
    .replace(/[”″]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || isPlaceholderMedidas(clean)) {
    return { anchoPulg: '', anchoMm: null, altoPulg: '', altoMm: null };
  }

  const parts = clean
    .split(/\s*[x×]\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const hasSharedTrailingMm =
    parts.length === 2 &&
    !/["”″]|pulg/i.test(clean) &&
    /\bmm\b/i.test(parts[1]) &&
    !/\bmm\b/i.test(parts[0]) &&
    /^\d+(?:[.,]\d+)?$/.test(parts[0]);

  const parseSide = (
    part?: string,
    bareIsMm: boolean = false
  ): { pulg: string; mm: number | null } => {
    if (!part) return { pulg: '', mm: null };
    let mm: number | null = null;
    const bracketMm =
      part.match(/\[\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*\]/i) ||
      part.match(/\(\s*(\d+(?:[.,]\d+)?)\s*mm\s*\)/i);
    if (bracketMm) {
      mm = parseOptionalMmNumber(bracketMm[1]);
    } else {
      const plainMm = part.match(/(\d+(?:[.,]\d+)?)\s*mm\b/i);
      if (plainMm) {
        mm = parseOptionalMmNumber(plainMm[1]);
      }
    }

    const withoutMm = part
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\(\s*\d+(?:[.,]\d+)?\s*mm\s*\)/gi, '')
      .replace(/\d+(?:[.,]\d+)?\s*mm\b/gi, '')
      .trim();

    if (bareIsMm && mm === null && /^\d+(?:[.,]\d+)?$/.test(withoutMm)) {
      mm = parseOptionalMmNumber(withoutMm);
      const inferred = mm !== null && mm > 0 ? formatMmToStandardInch(mm) : '';
      return { pulg: inferred ? `${inferred}"` : '', mm };
    }

    const pulgMatch = withoutMm.match(/(\d+(?:\s+\d+\/\d+|\.\d+|\/\d+)?)\s*"?/);
    let pulg = pulgMatch ? `${pulgMatch[1].trim()}"` : '';

    if (pulg && mm === null) {
      const dec = parseInchFractionToDecimal(pulg);
      if (dec !== null && dec > 0) {
        mm = Math.round(dec * 25.4 * 100) / 100;
      }
    } else if (!pulg && mm !== null && mm > 0) {
      const inferred = formatMmToStandardInch(mm);
      if (inferred) pulg = `${inferred}"`;
    }

    return { pulg, mm };
  };

  const first = parseSide(parts[0], hasSharedTrailingMm);
  const second = parseSide(parts[1], false);

  if (!first.pulg && first.mm === null && !second.pulg && second.mm === null) {
    return {
      anchoPulg: clean.slice(0, 40),
      anchoMm: null,
      altoPulg: '',
      altoMm: null,
    };
  }

  return {
    anchoPulg: first.pulg,
    anchoMm: first.mm,
    altoPulg: second.pulg,
    altoMm: second.mm,
  };
}

function isGenericPlaceholderName(name: string, clave: string): boolean {
  const n = name.trim().toLowerCase();
  if (!n) return true;
  if (clave && n === clave.trim().toLowerCase()) return true;
  if (/^(?:pieza|perfil|articulo|artículo|herraje)\s+[a-z0-9._/-]+$/i.test(n)) return true;
  return false;
}

export type CatalogAutoClassifiedMode = 'perfiles' | 'herrajes';

/**
 * Identifies aluminum extrusion catalog brands (e.g. Extrusiones Metálicas, Cuprum,
 * Indalum, Alumer, Eurovent, Panorama, Perfiletto, Alucomex, Línea Nacional) whose
 * pieces must always stay classified as Perfiles de Aluminio.
 */
export function isExtrusionCatalogBrand(marca?: unknown): boolean {
  const norm = normalizeFamiliaSearchToken(String(marca || ''));
  if (!norm) return false;
  return /\b(?:extrusiones?\s*metalicas?|extmet|cuprum|indalum|alumer|eurovent|euroalum|perfiletto|panorama|alucomex|vasalum|aluk|technal|aluminios?\s+nacional|linea\s+nacional|perfileria|extrusion|extrusora)\b/i.test(
    norm
  );
}

const HARDWARE_STRONG_RE =
  /\b(?:carretilla|carretillas|rodaja|rodajas|rodamiento|balero|tandem|jaladera|jaladeras|manija|manijas|manilla|tirador|pomo|cerradura|cerraduras|chapa|chapas|seguro|seguros|cerrojo|pasador|picaporte|cilindro|vinil|viniles|felpa|felpas|empaque|empaques|burlete|epdm|cola\s+de\s+rata|bisagra|bisagras|pivote|pivotes|cierrapuerta|gozne|sellador|selladores|silicon|silicones|poliuretano|sellante|escuadra|escuadras|esquinero|conector|conectores|clipo|clip|abrazadera|sujetador|arana|tornillo|tornillos|pija|pijas|remache|taquete|broche|tope|guia\s+de\s+piso|guia\s+superior|tela\s+mosquitera|malla\s+mosquitera|barra\s+antipanico|toallero|kit\s+corredizo|herraje|herrajes|brazo\s+de\s+proyeccion|brazo\s+proyeccion|operador|calza|calzas|accesorio|accesorios)\b/i;

const HARDWARE_PAGE_HEADER_RE =
  /\b(?:herraje|herrajes|accesorio|accesorios|ferreteria|sellador|selladores|silicon|silicones|vinil|viniles|felpa|felpas|tornilleria|insumo|insumos|carretillas|bisagras|chapas|jaladeras)\b/i;

const DEFINITE_HARDWARE_ACCESSORY_RE =
  /\b(?:carretilla|carretillas|rodaja|rodajas|rodamiento|balero|tandem|jaladera|jaladeras|manija|manijas|manilla|tirador|pomo|cerradura|cerraduras|chapa|chapas|picaporte|cerrojo|pasador|cilindro|bisagra|bisagras|pivote|pivotes|cierrapuerta|gozne|sellador|selladores|silicon|silicones|poliuretano|sellante|felpa|felpas|vinil|viniles|empaque|empaques|burlete|epdm|cola\s+de\s+rata|escuadra\s+de\s+(?:armado|ensamble|union|alineacion)|esquinero\s+de\s+armado|tornillo|tornillos|pija|pijas|remache|taquete|broche|brazo\s+de\s+proyeccion|brazo\s+proyeccion|operador|calza|calzas|tela\s+mosquitera|malla\s+mosquitera|kit\s+(?:corredizo|de\s+herrajes|accesorios)|juego\s+de\s+(?:carretillas|bisagras|herrajes)|herraje|herrajes|accesorio|accesorios)\b/i;

const EXTRUDED_PROFILE_STRONG_RE =
  /\b(?:chambrana|jamba|riel|cabezal|cabecero|zoclo|zocalo|cerco|traslape|bolsa|tapa\s+bolsa|junquillo|escalonado|batiente|duela|tubular|tubo|angulo|solera|canal|poste|intermedio|marco|contramarco|botaguas|gotero|remate|moldura|mullion|cubrejunta|perfil|perfiles|extrusion|extruido|louver|celosia|pasamanos|antepecho|umbral|parteluz|adaptador|recibidor|larguero)\b/i;

const BAR_610_RE =
  /\b(?:6[.,]10\s*m|610\s*cm|6100\s*mm|barra\s*(?:de\s*)?6[.,]10|tramo\s*(?:de\s*)?6[.,]10|largo\s*6[.,]10)\b/i;

const CANONICAL_ROL_BY_TOKEN = new Map<string, PerfilRolSistema>(
  PERFIL_ROLES_SISTEMA.map((rol) => [normalizeFamiliaSearchToken(rol), rol])
);

/**
 * Automatically detects the canonical architectural **Rol en el Sistema** for an extruded
 * aluminum profile from explicit `rolSistema` (Gemini / admin edit) or from its
 * `nombre`, `etiqueta`, and `serie`/`linea` header.
 */
export function detectPerfilRolSistema(input: {
  rolSistema?: unknown;
  nombre?: unknown;
  etiqueta?: unknown;
  serie?: unknown;
  linea?: unknown;
}): PerfilRolSistema | '' {
  const matchRoleText = (rawText: string): PerfilRolSistema | '' => {
    const norm = normalizeFamiliaSearchToken(rawText);
    if (!norm) return '';

    const exact = CANONICAL_ROL_BY_TOKEN.get(norm);
    if (exact) return exact;

    if (/\b(?:mosquiter[oa]s?|tela\s+mosq\w*|bastidor\s+mosq\w*|malla)\b/.test(norm)) {
      return 'Mosquitero';
    }
    if (/\b(?:junquillo|junque|contraventana\s+junq)\b/.test(norm)) {
      return 'Junquillo';
    }
    if (/\b(?:traslape|traslapo|encuentro\s+central)\b/.test(norm)) {
      return 'Traslape';
    }
    if (/\b(?:zoclo|zocalo|zoclo\s+cabezal|zoclo\s+inferior|zoclo\s+superior)\b/.test(norm)) {
      return 'Zoclo';
    }
    if (/\b(?:cabezal|cabecero|dintel)\b/.test(norm)) {
      return 'Cabezal';
    }
    if (/\b(?:cerco|cerco\s+chapa|cerco\s+liso|larguero)\b/.test(norm)) {
      return 'Cerco';
    }
    if (/\b(?:riel|rieles|guia\s+inferior|guia\s+superior|umbral\s+corredizo)\b/.test(norm)) {
      return 'Riel';
    }
    if (/\b(?:chambrana|jamba|marco|contramarco|bolsa|tapa\s+bolsa|escalonado)\b/.test(norm)) {
      return 'Marco / Chambrana';
    }
    if (/\b(?:batiente|abatible|proyeccion|ventila|hoja\s+batiente|hoja\s+proyeccion|hoja\s+abatible)\b/.test(norm)) {
      return 'Batiente';
    }
    if (/\b(?:tubo|tubular|angulo|solera|cuadrado|rectangular|canal|duela|poste|intermedio|mullion|parteluz|pasamanos|moldura|remate|botaguas|gotero|cubrejunta)\b/.test(norm)) {
      return 'Tubo/Ángulo';
    }

    return '';
  };

  const explicit = firstNonEmptyString(input.rolSistema);
  if (explicit) {
    const fromExplicit = matchRoleText(explicit);
    if (fromExplicit) return fromExplicit;
  }

  const fromNombre = matchRoleText(firstNonEmptyString(input.nombre));
  if (fromNombre) return fromNombre;

  const fromEtiqueta = matchRoleText(firstNonEmptyString(input.etiqueta));
  if (fromEtiqueta) return fromEtiqueta;

  const fromSerie = matchRoleText(firstNonEmptyString(input.serie, input.linea));
  if (fromSerie) return fromSerie;

  return '';
}

/**
 * Formats a linked system+role label (e.g. `Corrediza Serie 3" → Riel`) so the workshop
 * and catalog clearly associate which profiles work together inside each line.
 */
export function formatSistemaRolVinculo(serie?: string, rolSistema?: string): string {
  const cleanSerie = String(serie || '').trim();
  const cleanRol = String(rolSistema || '').trim();
  if (cleanSerie && cleanRol) return `${cleanSerie} → ${cleanRol}`;
  return cleanRol || cleanSerie || '';
}

export interface SerieSystemRolesSummary {
  serie: string;
  count: number;
  roles: Array<{ rol: string; claves: string[] }>;
}

/**
 * Groups extracted profiles by `SERIE / LÍNEA` and `rolSistema` so the importer UI
 * displays how profiles work together within each detected architectural line.
 */
export function groupPerfilesBySerieAndRol(
  items: ExtractedCatalogItem[]
): SerieSystemRolesSummary[] {
  const bySerie = new Map<string, Map<string, string[]>>();
  for (const item of items || []) {
    if (!item || item.mode !== 'perfiles') continue;
    const serieKey = String(item.serie || item.linea || 'Sin serie asignada').trim();
    const rolKey = String(
      item.rolSistema ||
        detectPerfilRolSistema({
          nombre: item.nombre,
          serie: item.serie,
          linea: item.linea,
        }) ||
        'Sin rol'
    ).trim();
    if (!bySerie.has(serieKey)) {
      bySerie.set(serieKey, new Map());
    }
    const roleMap = bySerie.get(serieKey)!;
    if (!roleMap.has(rolKey)) {
      roleMap.set(rolKey, []);
    }
    const clave = String(item.clave || '').trim();
    if (clave && !roleMap.get(rolKey)!.includes(clave)) {
      roleMap.get(rolKey)!.push(clave);
    }
  }

  const summaries: SerieSystemRolesSummary[] = [];
  for (const [serie, roleMap] of bySerie.entries()) {
    const roles: Array<{ rol: string; claves: string[] }> = [];
    let count = 0;
    for (const [rol, claves] of roleMap.entries()) {
      roles.push({ rol, claves });
      count += claves.length;
    }
    summaries.push({ serie, count, roles });
  }
  return summaries;
}

/**
 * Sorts extracted catalog items from a single page in top-to-bottom, left-to-right
 * visual reading order using `box_2d` row bands (tolerance 85 / 1000 units), ensuring
 * dense sheets (5, 6, 7+ profiles) stay ordered consistently with the PDF layout.
 */
export function sortCatalogItemsReadingOrder<T extends { box_2d?: [number, number, number, number] }>(
  items: T[],
  rowTolerance: number = 85
): T[] {
  if (!Array.isArray(items) || items.length <= 1) return Array.isArray(items) ? [...items] : [];

  const toNorm = (box?: [number, number, number, number]): [number, number] | null => {
    if (!Array.isArray(box) || box.length !== 4) return null;
    const nums = box.map(Number);
    if (nums.some((n) => !Number.isFinite(n))) return null;
    const maxVal = Math.max(...nums.map(Math.abs));
    if (maxVal <= 0) return null;
    const scale = maxVal <= 1.001 ? 1000 : 1;
    const ymin = Math.min(nums[0], nums[2]) * scale;
    const xmin = Math.min(nums[1], nums[3]) * scale;
    return [ymin, xmin];
  };

  return items
    .map((item, idx) => ({ item, idx, pos: toNorm(item.box_2d) }))
    .sort((a, b) => {
      if (a.pos && b.pos) {
        const yDiff = a.pos[0] - b.pos[0];
        if (Math.abs(yDiff) > rowTolerance) return yDiff;
        const xDiff = a.pos[1] - b.pos[1];
        if (Math.abs(xDiff) > 5) return xDiff;
      } else if (a.pos && !b.pos) {
        return -1;
      } else if (!a.pos && b.pos) {
        return 1;
      }
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

/**
 * Determines whether a piece extracted from a PDF catalog (including a hardware/accessories
 * section inside a Mode A extrusion PDF) is unmistakably a hardware or accessory item
 * rather than an extruded 6.10 m aluminum profile.
 */
export function isDefiniteHardwareAccessoryItem(
  raw: Record<string, unknown>,
  options?: { isHardwarePage?: boolean; marca?: string }
): boolean {
  if (!raw || typeof raw !== 'object') return false;

  const nombre = firstNonEmptyString(
    raw.nombre,
    raw.name,
    raw.descripcion,
    raw.description,
    raw.titulo
  );
  const etiqueta = firstNonEmptyString(
    raw.etiqueta,
    raw.label,
    raw.textoInferior,
    raw.texto_inferior,
    raw.caption
  );
  const serie = firstNonEmptyString(raw.serie, raw.linea, raw.sistema, raw.encabezadoSerie);
  const categoria = firstNonEmptyString(raw.categoria);
  const familia = firstNonEmptyString(raw.familia, raw.family, raw.subcategoria);
  const medidas = firstNonEmptyString(raw.medidas, raw.dimensiones, raw.cotas);
  const presentacion = firstNonEmptyString(raw.presentacion, raw.presentation);
  const largoBarra = firstNonEmptyString(raw.largoBarra, raw.largo_barra, raw.longitudBarra);
  const tipoDetectado = normalizeFamiliaSearchToken(
    firstNonEmptyString(raw.tipoDetectado, raw.tipo_detectado, raw.resolvedMode, raw.itemType)
  );

  const titleNorm = normalizeFamiliaSearchToken(`${nombre} ${etiqueta}`);
  const headerNorm = normalizeFamiliaSearchToken(`${serie} ${categoria} ${familia}`);
  const hasExtrudedKeyword = EXTRUDED_PROFILE_STRONG_RE.test(titleNorm);
  const has610Bar = BAR_610_RE.test(`${medidas} ${presentacion} ${largoBarra} ${nombre}`);

  // If the page is explicitly flagged as a hardware/accessories section (by Gemini or header)
  const isHardwareHeader =
    Boolean(options?.isHardwarePage) ||
    HARDWARE_PAGE_HEADER_RE.test(headerNorm);

  const hasDefiniteHardwareWord = DEFINITE_HARDWARE_ACCESSORY_RE.test(titleNorm);
  const has2DExtrusionDims =
    (Boolean(cleanInchToken(raw.anchoPulg ?? raw.ancho_pulg)) &&
      Boolean(cleanInchToken(raw.altoPulg ?? raw.alto_pulg))) ||
    (parseOptionalMmNumber(raw.anchoMm ?? raw.ancho_mm) !== null &&
      parseOptionalMmNumber(raw.altoMm ?? raw.alto_mm) !== null) ||
    /\d+(?:\s+\d+\/\d+|\.\d+|\/\d+)?\s*["”″]?\s*(?:\[\s*\d+(?:\.\d+)?\s*mm\s*\])?\s*[x×]\s*\d+(?:\s+\d+\/\d+|\.\d+|\/\d+)?\s*["”″]?/i.test(
      medidas
    );

  const isExtrusionStopProfile =
    /\btope\b/.test(titleNorm) && !/^(?:herraje|herrajes|accesorio|accesorios)$/.test(tipoDetectado);

  // Explicit extruded aluminum profiles (e.g. "TOPE DE PUERTA EXTRUIDO", "TOPE CON FELPA", "CLIP ADAPTADOR DE VINIL", "RECIBIDOR DE CERRADURA")
  // keep their 'perfiles' classification unless on a hardware page with zero extruded cues.
  if ((hasExtrudedKeyword || isExtrusionStopProfile) && !isHardwareHeader) {
    return false;
  }
  if (hasExtrudedKeyword && (has610Bar || has2DExtrusionDims)) {
    return false;
  }

  if (isHardwareHeader && !has610Bar && !hasExtrudedKeyword) {
    return true;
  }

  if (hasDefiniteHardwareWord && !has610Bar && !hasExtrudedKeyword) {
    // Even in an extrusion catalog, a clear hardware accessory (carretilla, bisagra, jaladera, felpa, silicón, etc.)
    // without extruded cross-section dimensions is classified as Herrajes
    if (!has2DExtrusionDims || /^(?:herraje|herrajes|accesorio|accesorios)$/.test(tipoDetectado)) {
      return true;
    }
  }

  return false;
}

/**
 * Deterministically classifies an extracted PDF catalog piece into:
 * - `'perfiles'` (Perfiles de Aluminio): default for Mode A (`fallbackMode === 'perfiles'`)
 *   and aluminum extrusion catalog brands, plus extruded profiles (pulg/mm, 6.10 m bar)
 *   found in Mode B catalogs.
 * - `'herrajes'` (Herrajes e Insumos): hardware & accessories in Mode B catalogs, AND
 *   hardware/accessory pages or items detected inside Mode A PDFs.
 */
export function classifyCatalogExtractedItemMode(
  raw: Record<string, unknown>,
  fallbackMode: CatalogImporterMode = 'perfiles',
  options?: { marca?: string; isHardwarePage?: boolean }
): CatalogAutoClassifiedMode {
  if (
    raw &&
    typeof raw === 'object' &&
    isDefiniteHardwareAccessoryItem(raw, {
      isHardwarePage: options?.isHardwarePage,
      marca: options?.marca,
    })
  ) {
    return 'herrajes';
  }

  // Mode A (Perfiles de Aluminio) & extrusion manufacturers keep extruded profiles as Perfiles de Aluminio
  if (fallbackMode === 'perfiles') {
    return 'perfiles';
  }
  const brandHint = options?.marca || firstNonEmptyString(raw?.marca);
  if (isExtrusionCatalogBrand(brandHint)) {
    return 'perfiles';
  }

  const defaultMode: CatalogAutoClassifiedMode =
    fallbackMode === 'herrajes' ? 'herrajes' : 'perfiles';
  if (!raw || typeof raw !== 'object') return defaultMode;

  const clave = firstNonEmptyString(raw.clave, raw.codigo, raw.code, raw.id);
  const nombre = firstNonEmptyString(
    raw.nombre,
    raw.name,
    raw.descripcion,
    raw.description,
    raw.titulo
  );
  const etiqueta = firstNonEmptyString(
    raw.etiqueta,
    raw.label,
    raw.textoInferior,
    raw.texto_inferior,
    raw.caption
  );
  const serie = firstNonEmptyString(raw.serie, raw.linea);
  const categoria = firstNonEmptyString(raw.categoria);
  const familia = firstNonEmptyString(raw.familia, raw.family, raw.subcategoria);
  const medidas = firstNonEmptyString(raw.medidas, raw.dimensiones, raw.cotas);
  const presentacion = firstNonEmptyString(raw.presentacion, raw.presentation);
  const aplicacion = firstNonEmptyString(raw.aplicacion, raw.uso);
  const largoBarra = firstNonEmptyString(raw.largoBarra, raw.largo_barra, raw.longitudBarra);
  const tipoDetectado = normalizeFamiliaSearchToken(
    firstNonEmptyString(raw.tipoDetectado, raw.tipo_detectado, raw.resolvedMode, raw.itemType)
  );

  const primaryText = normalizeFamiliaSearchToken(
    [clave, nombre, etiqueta, categoria, familia].filter(Boolean).join(' ')
  );
  const fullText = normalizeFamiliaSearchToken(
    [primaryText, serie, medidas, presentacion, aplicacion, largoBarra].filter(Boolean).join(' ')
  );

  const hasHardwareKeyword = HARDWARE_STRONG_RE.test(primaryText) || HARDWARE_STRONG_RE.test(fullText);
  const hasExtrudedProfileKeyword =
    EXTRUDED_PROFILE_STRONG_RE.test(primaryText) || EXTRUDED_PROFILE_STRONG_RE.test(nombre);
  const has610BarSignal =
    BAR_610_RE.test(`${medidas} ${presentacion} ${largoBarra} ${aplicacion} ${nombre}`);

  const hasInchOrMmDims =
    Boolean(cleanInchToken(raw.anchoPulg ?? raw.ancho_pulg)) ||
    Boolean(cleanInchToken(raw.altoPulg ?? raw.alto_pulg)) ||
    parseOptionalMmNumber(raw.anchoMm ?? raw.ancho_mm) !== null ||
    parseOptionalMmNumber(raw.altoMm ?? raw.alto_mm) !== null ||
    /(?:\d+(?:\.\d+|\/\d+)?\s*(?:"|”|″|pulg)|\b\d+(?:\.\d+)?\s*mm\b)/i.test(
      `${medidas} ${etiqueta}`
    );

  // 1. Hardware/accessory items win unless the primary name is unmistakably an extruded profile
  if (hasHardwareKeyword && !hasExtrudedProfileKeyword) {
    return 'herrajes';
  }
  if (hasHardwareKeyword && hasExtrudedProfileKeyword) {
    const normTitle = normalizeFamiliaSearchToken(`${nombre} ${etiqueta}`);
    const hwMatch = normTitle.match(HARDWARE_STRONG_RE);
    const profMatch = normTitle.match(EXTRUDED_PROFILE_STRONG_RE);
    if (hwMatch && (!profMatch || (hwMatch.index ?? 999) < (profMatch.index ?? 999))) {
      return 'herrajes';
    }
    return 'perfiles';
  }

  // 2. Extruded aluminum profile signals (profile noun, or 6.10m bar + pulg/mm dims)
  if (hasExtrudedProfileKeyword || has610BarSignal) {
    return 'perfiles';
  }

  // 3. Explicit Gemini semantic classification (`tipoDetectado`)
  if (/^(?:herraje|herrajes|accesorio|accesorios|insumo|insumos)$/.test(tipoDetectado)) {
    return 'herrajes';
  }
  if (/^(?:perfil|perfiles|extrusion|aluminio)$/.test(tipoDetectado)) {
    return 'perfiles';
  }

  // 4. Structured cross-section dimensions in pulg/mm without hardware family/presentation cues
  if (hasInchOrMmDims && !/\b(?:cartucho|tubo\s+\d+\s*ml|rollo|bolsa\s+con|juego|par|pieza)\b/i.test(presentacion)) {
    return 'perfiles';
  }

  return defaultMode;
}

/**
 * Partitions a mixed batch of extracted catalog items by their classified destination collection:
 * - `perfiles` -> Firestore `catalogo_perfiles`
 * - `herrajes` -> Firestore `catalogo_herrajes`
 */
export function partitionCatalogItemsByMode(items: ExtractedCatalogItem[]): {
  perfiles: ExtractedCatalogItem[];
  herrajes: ExtractedCatalogItem[];
} {
  const perfiles: ExtractedCatalogItem[] = [];
  const herrajes: ExtractedCatalogItem[] = [];
  for (const item of items || []) {
    if (!item) continue;
    if (item.mode === 'herrajes') {
      herrajes.push(item);
    } else if (item.mode === 'perfiles') {
      perfiles.push(item);
    }
  }
  return { perfiles, herrajes };
}

function scoreCatalogMedidasQuality(item: Pick<ExtractedCatalogItem, 'medidas' | 'anchoPulg' | 'anchoMm' | 'altoPulg' | 'altoMm'>): number {
  const m = String(item.medidas || '').trim();
  if (!m || isPlaceholderMedidas(m)) {
    if (item.anchoPulg || item.anchoMm || item.altoPulg || item.altoMm) return 1;
    return 0;
  }
  const hasTwoSides = /[x×]/i.test(m);
  const hasBothUnits = /["”″]/.test(m) && /\bmm\b/i.test(m);
  if (hasTwoSides && hasBothUnits) return 5;
  if (hasTwoSides) return 4;
  if (hasBothUnits) return 3;
  return 2;
}

function mergeDuplicateCatalogReviewItems(
  existing: ExtractedCatalogItem,
  incoming: ExtractedCatalogItem
): ExtractedCatalogItem {
  const keepPerfiles =
    existing.mode === 'perfiles' ||
    incoming.mode === 'perfiles' ||
    isExtrusionCatalogBrand(existing.marca) ||
    isExtrusionCatalogBrand(incoming.marca);

  const existingHasImg = hasValidCatalogImage(existing.imagenDataUrl);
  const incomingHasImg = hasValidCatalogImage(incoming.imagenDataUrl);
  const useIncomingImg = !existingHasImg && incomingHasImg;

  const existingMedidasScore = scoreCatalogMedidasQuality(existing);
  const incomingMedidasScore = scoreCatalogMedidasQuality(incoming);
  const useIncomingMedidas = incomingMedidasScore > existingMedidasScore;

  const existingSerie = String(existing.serie || '').trim();
  const incomingSerie = String(incoming.serie || '').trim();
  const chosenSerie =
    !existingSerie
      ? incomingSerie
      : incomingSerie.length > existingSerie.length && !extractDimensionalCalloutsFromText(incomingSerie)
        ? incomingSerie
        : existingSerie;

  const existingGeneric = isGenericPlaceholderName(existing.nombre, existing.clave);
  const incomingGeneric = isGenericPlaceholderName(incoming.nombre, incoming.clave);
  const chosenNombre =
    existingGeneric && !incomingGeneric
      ? incoming.nombre
      : !existingGeneric && incomingGeneric
        ? existing.nombre
        : existing.nombre || incoming.nombre;

  const mergedMedidas = useIncomingMedidas ? incoming.medidas : existing.medidas;
  const mergedAnchoPulg =
    (useIncomingMedidas ? incoming.anchoPulg : existing.anchoPulg) ||
    existing.anchoPulg ||
    incoming.anchoPulg ||
    '';
  const mergedAnchoMm =
    (useIncomingMedidas ? incoming.anchoMm : existing.anchoMm) ??
    existing.anchoMm ??
    incoming.anchoMm ??
    null;
  const mergedAltoPulg =
    (useIncomingMedidas ? incoming.altoPulg : existing.altoPulg) ||
    existing.altoPulg ||
    incoming.altoPulg ||
    '';
  const mergedAltoMm =
    (useIncomingMedidas ? incoming.altoMm : existing.altoMm) ??
    existing.altoMm ??
    incoming.altoMm ??
    null;

  return {
    ...existing,
    docId: buildCatalogDocId(existing.marca || incoming.marca, existing.clave || incoming.clave),
    mode:
      existing.mode === 'herrajes' && incoming.mode === 'herrajes'
        ? 'herrajes'
        : keepPerfiles
          ? 'perfiles'
          : existing.mode,
    nombre: chosenNombre,
    serie: chosenSerie,
    linea: existing.linea || incoming.linea,
    rolSistema: existing.rolSistema || incoming.rolSistema,
    medidas: mergedMedidas,
    anchoPulg: mergedAnchoPulg,
    anchoMm: mergedAnchoMm,
    altoPulg: mergedAltoPulg,
    altoMm: mergedAltoMm,
    largoBarra: existing.largoBarra || incoming.largoBarra,
    categoria: existing.categoria || incoming.categoria,
    familia: existing.familia || incoming.familia,
    presentacion: existing.presentacion || incoming.presentacion,
    acabadosColores: existing.acabadosColores || incoming.acabadosColores,
    aplicacion: existing.aplicacion || incoming.aplicacion,
    imagenDataUrl: useIncomingImg ? incoming.imagenDataUrl : existing.imagenDataUrl,
    box_2d: useIncomingImg ? incoming.box_2d || existing.box_2d : existing.box_2d || incoming.box_2d,
  };
}

/**
 * Automatically deduplicates extracted items by `marca + clave` (`buildCatalogDocId`)
 * within the same `sourcePage`, preserving first-seen order and merging the richest
 * image, `medidas`, `serie`, and `nombre` fields so "Revisión Previa Editable" never
 * shows duplicate cards for the same profile on the same page.
 */
export function deduplicateCatalogItemsByPageAndKey(
  items: ExtractedCatalogItem[]
): {
  items: ExtractedCatalogItem[];
  removedDuplicatesCount: number;
} {
  const result: ExtractedCatalogItem[] = [];
  const indexByPageKey = new Map<string, number>();
  let removedDuplicatesCount = 0;

  for (const item of items || []) {
    if (!item) continue;
    const docId = buildCatalogDocId(item.marca, item.clave);
    const pageNum = Math.max(1, Math.floor(Number(item.sourcePage) || 1));
    const pageKey = `${pageNum}::${docId}`;
    const existingIdx = indexByPageKey.get(pageKey);
    if (existingIdx !== undefined) {
      result[existingIdx] = mergeDuplicateCatalogReviewItems(result[existingIdx], {
        ...item,
        docId,
        sourcePage: pageNum,
      });
      removedDuplicatesCount += 1;
    } else {
      indexByPageKey.set(pageKey, result.length);
      result.push({
        ...item,
        docId,
        sourcePage: pageNum,
      });
    }
  }

  return { items: result, removedDuplicatesCount };
}

export interface ConsolidatedCatalogSessionResult {
  items: ExtractedCatalogItem[];
  removedDuplicatesCount: number;
  mergedPages: number[];
  mergedPagesCount: number;
  totalInputCount: number;
  perfilesCount: number;
  herrajesCount: number;
  withCroquisCount: number;
}

function collectSortedUniquePages(
  ...sources: Array<number | number[] | undefined>
): number[] {
  const pageSet = new Set<number>();
  for (const src of sources) {
    if (Array.isArray(src)) {
      for (const p of src) {
        const n = Math.floor(Number(p));
        if (Number.isFinite(n) && n >= 1) pageSet.add(n);
      }
    } else if (typeof src === 'number') {
      const n = Math.floor(src);
      if (Number.isFinite(n) && n >= 1) pageSet.add(n);
    }
  }
  if (pageSet.size === 0) pageSet.add(1);
  return Array.from(pageSet).sort((a, b) => a - b);
}

/**
 * Consolida todas las páginas/imágenes escaneadas en una misma sesión del Escáner IA
 * dentro de UN solo bloque unificado:
 * - Fusiona perfiles, claves y croquis detectados a lo largo de múltiples páginas.
 * - Elimina duplicados entre páginas usando clave canónica (`mode::marca_clave`, o nombre si no hay clave).
 * - Conserva el mejor croquis (`imagenDataUrl`), medidas más completas y acumula `sourcePages`.
 */
export function consolidateCatalogSessionItems(
  items: ExtractedCatalogItem[]
): ConsolidatedCatalogSessionResult {
  const result: ExtractedCatalogItem[] = [];
  const indexByUnifiedKey = new Map<string, number>();
  const globalPageSet = new Set<number>();
  let removedDuplicatesCount = 0;
  let totalInputCount = 0;

  for (const item of items || []) {
    if (!item) continue;
    totalInputCount += 1;

    const itemPages = collectSortedUniquePages(item.sourcePage, item.sourcePages);
    itemPages.forEach((p) => globalPageSet.add(p));
    const firstPage = itemPages[0];
    const cleanClave = String(item.clave || '').trim();
    const docId = buildCatalogDocId(item.marca, cleanClave || item.nombre);
    const modeKey = item.mode === 'herrajes' ? 'herrajes' : 'perfiles';
    const unifiedKey = cleanClave
      ? `${modeKey}::${docId}`
      : `${modeKey}::${buildCatalogDocId(item.marca, item.nombre || item.tempId)}`;

    const normalizedIncoming: ExtractedCatalogItem = {
      ...item,
      docId,
      sourcePage: firstPage,
      sourcePages: itemPages,
    };

    const existingIdx = indexByUnifiedKey.get(unifiedKey);
    if (existingIdx !== undefined) {
      const existing = result[existingIdx];
      const merged = mergeDuplicateCatalogReviewItems(existing, normalizedIncoming);
      const mergedPages = collectSortedUniquePages(
        existing.sourcePage,
        existing.sourcePages,
        itemPages
      );
      result[existingIdx] = {
        ...merged,
        sourcePage: mergedPages[0],
        sourcePages: mergedPages,
      };
      removedDuplicatesCount += 1;
    } else {
      indexByUnifiedKey.set(unifiedKey, result.length);
      result.push(normalizedIncoming);
    }
  }

  const mergedPages = Array.from(globalPageSet).sort((a, b) => a - b);
  let perfilesCount = 0;
  let herrajesCount = 0;
  let withCroquisCount = 0;
  for (const it of result) {
    if (it.mode === 'herrajes') herrajesCount += 1;
    else perfilesCount += 1;
    if (it.imagenDataUrl && it.imagenDataUrl.trim().length > 24) {
      withCroquisCount += 1;
    }
  }

  return {
    items: result,
    removedDuplicatesCount,
    mergedPages,
    mergedPagesCount: mergedPages.length,
    totalInputCount,
    perfilesCount,
    herrajesCount,
    withCroquisCount,
  };
}

/**
 * Deduplica reglas de descuento técnico extraídas a lo largo de múltiples páginas en una sesión.
 */
export function deduplicateDiscountRulesAcrossPages<
  T extends {
    serie?: string;
    sistema?: string;
    linea?: string;
    clave?: string;
    clavePerfil?: string;
    perfil?: string;
    nombrePerfil?: string;
    nombre?: string;
    formula?: string;
    descuentoMm?: number | null;
  },
>(rules: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const r of rules || []) {
    if (!r) continue;
    const key = [
      String(r.serie || r.sistema || r.linea || '').trim().toLowerCase(),
      String(r.clave || r.clavePerfil || '').trim().toUpperCase(),
      String(r.perfil || r.nombrePerfil || r.nombre || '').trim().toLowerCase(),
      String(r.formula || '').trim().toLowerCase(),
      r.descuentoMm !== undefined && r.descuentoMm !== null ? String(r.descuentoMm) : '',
    ].join('::');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

export interface ConsolidatedCatalogExportPayload {
  app: 'Aluminero Pro';
  format: 'catalogo-consolidado-v1';
  exportedAt: string;
  marca: string;
  fileName?: string;
  pagesMerged: number[];
  pagesMergedCount: number;
  totalUnicos: number;
  duplicadosFusionados: number;
  perfilesCount: number;
  herrajesCount: number;
  withCroquisCount: number;
  items: ExtractedCatalogItem[];
}

/**
 * Genera el payload de un único archivo consolidado (.json) con todos los perfiles, claves y croquis
 * fusionados de todas las páginas escaneadas en la sesión actual.
 */
export function buildConsolidatedCatalogExportPayload(
  items: ExtractedCatalogItem[],
  meta?: { marca?: string; fileName?: string }
): ConsolidatedCatalogExportPayload {
  const consolidated = consolidateCatalogSessionItems(items);
  return {
    app: 'Aluminero Pro',
    format: 'catalogo-consolidado-v1',
    exportedAt: new Date().toISOString(),
    marca: (meta?.marca || consolidated.items[0]?.marca || 'Catálogo').trim(),
    ...(meta?.fileName ? { fileName: meta.fileName } : {}),
    pagesMerged: consolidated.mergedPages,
    pagesMergedCount: consolidated.mergedPagesCount,
    totalUnicos: consolidated.items.length,
    duplicadosFusionados: consolidated.removedDuplicatesCount,
    perfilesCount: consolidated.perfilesCount,
    herrajesCount: consolidated.herrajesCount,
    withCroquisCount: consolidated.withCroquisCount,
    items: consolidated.items,
  };
}

/**
 * Normalizes any raw Gemini Vision catalog item into a standard `ExtractedCatalogItem`:
 * - Maps all field variants (`clave/codigo/code/id`, `nombre/name/descripcion/description/titulo`,
 *   `serie/linea/sistema/categoria`, `medidas` or `anchoPulg`/`anchoMm`/`altoPulg`/`altoMm`).
 * - Splits combined bottom-of-drawing labels like `9073 BOLSA` into `clave: "9073"`, `nombre: "Bolsa"`.
 * - In Mode A (`perfiles`) and for extrusion catalog brands, keeps all pieces classified as
 *   `'perfiles'` (Perfiles de Aluminio), places dimensional callouts exclusively in `medidas`
 *   (never empty), and keeps `serie` strictly as the clean system name.
 */
export function normalizeExtractedCatalogItem(
  raw: Record<string, unknown>,
  context: {
    mode: CatalogImporterMode;
    marca: string;
    pageNumber: number;
    index: number;
    tempId?: string;
    box_2d?: [number, number, number, number];
    imagenDataUrl?: string;
    autoClassify?: boolean;
    isHardwarePage?: boolean;
  }
): ExtractedCatalogItem | null {
  if (!raw || typeof raw !== 'object') return null;

  const detectedAsHardwareAccessory =
    context.mode !== 'descuentos' &&
    isDefiniteHardwareAccessoryItem(raw, {
      isHardwarePage: context.isHardwarePage,
      marca: context.marca,
    });

  const forcePerfiles =
    !detectedAsHardwareAccessory &&
    (context.mode === 'perfiles' ||
      (context.mode !== 'descuentos' && isExtrusionCatalogBrand(context.marca)));

  const resolvedMode: CatalogImporterMode = detectedAsHardwareAccessory
    ? 'herrajes'
    : forcePerfiles
      ? 'perfiles'
      : context.autoClassify && context.mode !== 'descuentos'
        ? classifyCatalogExtractedItemMode(raw, context.mode, {
            marca: context.marca,
            isHardwarePage: context.isHardwarePage,
          })
        : context.mode;

  if (isLikelyIndexOrNoiseCatalogItem(raw, resolvedMode)) return null;

  let clave = firstNonEmptyString(raw.clave, raw.codigo, raw.code, raw.id);
  let nombre = firstNonEmptyString(
    raw.nombre,
    raw.name,
    raw.descripcion,
    raw.description,
    raw.titulo
  );
  const etiqueta = firstNonEmptyString(
    raw.etiqueta,
    raw.label,
    raw.textoInferior,
    raw.texto_inferior,
    raw.caption
  );

  // 1. If clave itself contains "9073 BOLSA", split it cleanly
  if (clave) {
    const splitFromClave = splitProfileCodeAndName(clave);
    if (splitFromClave) {
      clave = splitFromClave.clave;
      if (isGenericPlaceholderName(nombre, clave)) {
        nombre = splitFromClave.nombre;
      }
    }
  }

  // 2. If nombre contains "9073 BOLSA", extract missing clave or strip redundant leading clave
  if (nombre) {
    const splitFromNombre = splitProfileCodeAndName(nombre);
    if (splitFromNombre) {
      if (!clave) {
        clave = splitFromNombre.clave;
        nombre = splitFromNombre.nombre;
      } else if (
        slugifyCatalogToken(splitFromNombre.clave) === slugifyCatalogToken(clave)
      ) {
        nombre = splitFromNombre.nombre;
      }
    }
  }

  // 3. If clave or nombre is still missing/generic, inspect bottom label ("9073 BOLSA")
  if (etiqueta && (!clave || isGenericPlaceholderName(nombre, clave))) {
    const splitFromLabel = splitProfileCodeAndName(etiqueta);
    if (splitFromLabel) {
      if (!clave) clave = splitFromLabel.clave;
      if (isGenericPlaceholderName(nombre, clave)) {
        nombre = splitFromLabel.nombre;
      }
    } else if (!nombre) {
      nombre = etiqueta;
    }
  }

  if (nombre) {
    nombre = formatCatalogProfileName(nombre);
  }

  if (!clave && !nombre) return null;

  const safeClave = clave || `P${context.pageNumber}-${context.index + 1}`;
  let safeNombre = nombre || `Pieza ${safeClave}`;
  const docId = buildCatalogDocId(context.marca, safeClave);
  const tempId = context.tempId || `p${context.pageNumber}_${context.index}_${Date.now()}`;

  const rawSerieField = firstNonEmptyString(
    raw.serie,
    raw.sistema,
    raw.linea,
    raw.encabezadoSerie,
    raw.categoria
  );

  let anchoPulg = cleanInchToken(raw.anchoPulg ?? raw.ancho_pulg);
  let altoPulg = cleanInchToken(raw.altoPulg ?? raw.alto_pulg);
  if (anchoPulg) anchoPulg = `${anchoPulg}"`;
  if (altoPulg) altoPulg = `${altoPulg}"`;

  let anchoMm = parseOptionalMmNumber(raw.anchoMm ?? raw.ancho_mm ?? raw.ancho);
  let altoMm = parseOptionalMmNumber(raw.altoMm ?? raw.alto_mm ?? raw.alto);

  // If raw.ancho / raw.alto contained inch notation (e.g. `1 1/2"`), avoid misreading as mm
  if (typeof raw.ancho === 'string' && /["”″]|\/|pulg/i.test(raw.ancho)) {
    if (!anchoPulg) {
      const cleaned = cleanInchToken(raw.ancho);
      if (cleaned) anchoPulg = `${cleaned}"`;
    }
    if (raw.anchoMm === undefined && raw.ancho_mm === undefined) {
      anchoMm = null;
    }
  }
  if (typeof raw.alto === 'string' && /["”″]|\/|pulg/i.test(raw.alto)) {
    if (!altoPulg) {
      const cleaned = cleanInchToken(raw.alto);
      if (cleaned) altoPulg = `${cleaned}"`;
    }
    if (raw.altoMm === undefined && raw.alto_mm === undefined) {
      altoMm = null;
    }
  }

  let medidas = formatCatalogMedidas({
    medidas: raw.medidas,
    dimensiones: raw.dimensiones,
    cotas: raw.cotas,
    acotaciones: raw.acotaciones,
    acotacion: raw.acotacion,
    medidasPlano: raw.medidasPlano,
    medidasTabla: raw.medidasTabla,
    anchoPulg,
    anchoMm,
    altoPulg,
    altoMm,
  });

  if (resolvedMode === 'perfiles') {
    // Extract any dimensional callouts that leaked into serie, etiqueta, nombre, or auxiliary fields
    if (!medidas) {
      const leakedFromFields = [
        rawSerieField,
        firstNonEmptyString(raw.linea),
        etiqueta,
        safeNombre,
        firstNonEmptyString(raw.presentacion, raw.presentation),
        firstNonEmptyString(raw.aplicacion, raw.uso),
        firstNonEmptyString(raw.notas, raw.especificaciones),
      ];
      for (const candidateText of leakedFromFields) {
        const extracted = extractDimensionalCalloutsFromText(candidateText);
        if (extracted) {
          medidas = extracted;
          break;
        }
      }
    }

    // If dimensions leaked into `safeNombre` (e.g. `Bolsa 1 1/2" [38.1 mm] x 1 3/4" [44.5 mm]`), keep nombre clean
    const dimsInNombre = extractDimensionalCalloutsFromText(safeNombre);
    if (dimsInNombre) {
      let cleanedNombre = safeNombre;
      for (const pattern of EMBEDDED_DIMENSION_PATTERNS) {
        cleanedNombre = cleanedNombre.replace(new RegExp(pattern.source, 'gi'), ' ');
      }
      cleanedNombre = cleanedNombre
        .replace(/\(\s*\)|\[\s*\]/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/^[\s·\-–—|:,/]+|[\s·\-–—|:,/]+$/g, '')
        .trim();
      if (cleanedNombre && !isGenericPlaceholderName(cleanedNombre, safeClave)) {
        safeNombre = formatCatalogProfileName(cleanedNombre);
      }
    }

    // Backfill structured dimensions from extracted `medidas` before finalizing `serie`
    if (medidas && !isPlaceholderMedidas(medidas)) {
      const parsedDims = parseMedidasToDimensions(medidas);
      if (!anchoPulg && parsedDims.anchoPulg) anchoPulg = parsedDims.anchoPulg;
      if (anchoMm === null && parsedDims.anchoMm !== null) anchoMm = parsedDims.anchoMm;
      if (!altoPulg && parsedDims.altoPulg) altoPulg = parsedDims.altoPulg;
      if (altoMm === null && parsedDims.altoMm !== null) altoMm = parsedDims.altoMm;
    }

    // Sanitize `SERIE / LÍNEA` so it contains ONLY the system name (never drawing/table callouts)
    const cleanSerie = sanitizeProfileSerieSystemName(rawSerieField, {
      sistema: firstNonEmptyString(raw.sistema, raw.encabezadoSerie),
      linea: firstNonEmptyString(raw.linea),
      categoria: firstNonEmptyString(raw.categoria),
      nombre: safeNombre,
      anchoPulg,
    });

    // Guarantee `medidas` is NEVER empty in Mode A: derive nominal inch [mm] from clean system name or fallback
    if (!medidas || isPlaceholderMedidas(medidas)) {
      const nominalFromSerie =
        inferNominalInchFromSystemText(cleanSerie) ||
        inferNominalInchFromSystemText(firstNonEmptyString(raw.linea, raw.sistema)) ||
        inferNominalInchFromSystemText(safeNombre);
      if (nominalFromSerie) {
        medidas = nominalFromSerie;
        const parsedNominal = parseMedidasToDimensions(medidas);
        if (!anchoPulg && parsedNominal.anchoPulg) anchoPulg = parsedNominal.anchoPulg;
        if (anchoMm === null && parsedNominal.anchoMm !== null) anchoMm = parsedNominal.anchoMm;
      } else {
        medidas = PROFILE_MEDIDAS_FALLBACK;
      }
    }

    const rawExplicitLinea = firstNonEmptyString(raw.linea);
    const cleanExplicitLinea = rawExplicitLinea
      ? sanitizeProfileSerieSystemName(rawExplicitLinea)
      : '';
    const rolSistema = detectPerfilRolSistema({
      rolSistema: firstNonEmptyString(raw.rolSistema, raw.rol_sistema, raw.rol, raw.funcion),
      nombre: safeNombre,
      etiqueta,
      serie: cleanSerie,
      linea: cleanExplicitLinea,
    });
    const largoBarra = firstNonEmptyString(raw.largoBarra, raw.largo_barra) || '6.10 m';
    return {
      tempId,
      docId,
      mode: 'perfiles',
      marca: context.marca,
      clave: safeClave,
      nombre: safeNombre,
      serie: cleanSerie,
      ...(cleanExplicitLinea ? { linea: cleanExplicitLinea } : {}),
      ...(rolSistema ? { rolSistema } : {}),
      medidas,
      anchoPulg,
      anchoMm,
      altoPulg,
      altoMm,
      largoBarra,
      box_2d: context.box_2d,
      imagenDataUrl: context.imagenDataUrl,
      sourcePage: context.pageNumber,
      ...(context.autoClassify ? { autoClassified: true } : {}),
    };
  }

  // Backfill structured dimensions for non-perfiles if returned as combined string
  if (medidas && !anchoPulg && anchoMm === null && !altoPulg && altoMm === null) {
    const parsedDims = parseMedidasToDimensions(medidas);
    anchoPulg = parsedDims.anchoPulg;
    anchoMm = parsedDims.anchoMm;
    altoPulg = parsedDims.altoPulg;
    altoMm = parsedDims.altoMm;
  }

  const presentacion = firstNonEmptyString(raw.presentacion, raw.presentation);
  const medidasHerraje = medidas || presentacion;
  const materialRaw = firstNonEmptyString(raw.material, raw.materiales);
  const acabadosRaw = firstNonEmptyString(
    raw.acabadosColores,
    raw.acabados,
    raw.colores,
    raw.acabado
  );
  let acabadosColores = acabadosRaw;
  if (materialRaw) {
    if (!acabadosRaw) {
      acabadosColores = materialRaw;
    } else if (
      !normalizeFamiliaSearchToken(acabadosRaw).includes(normalizeFamiliaSearchToken(materialRaw))
    ) {
      acabadosColores = `${materialRaw} · ${acabadosRaw}`;
    }
  }

  const rawFamilia = firstNonEmptyString(raw.familia, raw.family, raw.subcategoria);
  const rawCategoria = firstNonEmptyString(raw.categoria, raw.serie, raw.linea);
  const aplicacion = firstNonEmptyString(raw.aplicacion, raw.uso);
  const familia = normalizeHerrajeFamilia(
    rawFamilia,
    [rawCategoria, safeNombre, aplicacion].filter(Boolean).join(' ')
  );
  const categoria = inferHerrajeCategoriaFromFamilia(familia, rawCategoria || safeNombre);

  return {
    tempId,
    docId,
    mode: 'herrajes',
    marca: context.marca,
    clave: safeClave,
    nombre: safeNombre,
    serie: familia || rawSerieField,
    familia: familia || undefined,
    medidas: medidasHerraje,
    categoria,
    presentacion: presentacion || medidas,
    acabadosColores,
    aplicacion,
    box_2d: context.box_2d,
    imagenDataUrl: context.imagenDataUrl,
    sourcePage: context.pageNumber,
    ...(context.autoClassify ? { autoClassified: true } : {}),
  };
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
 * `setDoc(ref, payload, { merge: true })` preserves any custom user/admin pricing
 * and strictly matches the whitelisted fields in `firestore.rules`.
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
    const hasMedidas = typeof item.medidas === 'string' && item.medidas.trim().length > 0;
    const parsedFromMedidas = hasMedidas ? parseMedidasToDimensions(item.medidas!) : null;
    const anchoPulg = String(
      (parsedFromMedidas ? parsedFromMedidas.anchoPulg : item.anchoPulg) || ''
    )
      .trim()
      .slice(0, 40);
    const altoPulg = String(
      (parsedFromMedidas ? parsedFromMedidas.altoPulg : item.altoPulg) || ''
    )
      .trim()
      .slice(0, 40);
    const anchoMm =
      parsedFromMedidas !== null
        ? parsedFromMedidas.anchoMm
        : typeof item.anchoMm === 'number' && Number.isFinite(item.anchoMm) && item.anchoMm >= 0
          ? item.anchoMm
          : null;
    const altoMm =
      parsedFromMedidas !== null
        ? parsedFromMedidas.altoMm
        : typeof item.altoMm === 'number' && Number.isFinite(item.altoMm) && item.altoMm >= 0
          ? item.altoMm
          : null;

    base.serie = String(item.serie || '').trim().slice(0, 120);
    if (item.linea && item.linea.trim()) {
      base.linea = item.linea.trim().slice(0, 120);
    }
    const resolvedRol = String(
      item.rolSistema ||
        detectPerfilRolSistema({
          nombre: item.nombre,
          serie: item.serie,
          linea: item.linea,
        }) ||
        ''
    )
      .trim()
      .slice(0, 60);
    if (resolvedRol) {
      base.rolSistema = resolvedRol;
    }
    base.anchoPulg = anchoPulg;
    base.altoPulg = altoPulg;
    if (anchoMm !== null && Number.isFinite(anchoMm) && anchoMm >= 0) {
      base.anchoMm = Math.round(anchoMm * 100) / 100;
    }
    if (altoMm !== null && Number.isFinite(altoMm) && altoMm >= 0) {
      base.altoMm = Math.round(altoMm * 100) / 100;
    }
  } else {
    const resolvedFamilia = normalizeHerrajeFamilia(item.familia || item.serie, item.nombre);
    base.categoria = inferHerrajeCategoriaFromFamilia(
      resolvedFamilia,
      item.categoria || item.serie
    );
    if (resolvedFamilia) {
      base.familia = resolvedFamilia.slice(0, 80);
    } else if (item.familia && item.familia.trim()) {
      base.familia = item.familia.trim().slice(0, 80);
    }
    base.presentacion = String(item.presentacion || item.medidas || '').trim().slice(0, 120);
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

// ---------------------------------------------------------------------------
// Daily Quota Monitor (300 Scans + Volume: 75% warning, 90% safe auto-pause)
// & Missing Pages Range Summary for resumed PDFs
// ---------------------------------------------------------------------------

export const CATALOG_DAILY_SCAN_LIMIT = 300;
export const CATALOG_DAILY_QUOTA_RESET_MS = 24 * 60 * 60 * 1000;
export const CATALOG_DAILY_VOLUME_WARN_PCT = 75;
export const CATALOG_DAILY_VOLUME_PAUSE_PCT = 90;
export const CATALOG_DAILY_VOLUME_TOKEN_BUDGET = 600_000;
export const CATALOG_DAILY_VOLUME_PIECES_BUDGET = 1_500;
export const CATALOG_DAILY_QUOTA_STORAGE_KEY = 'aluminero_catalog_daily_quota_v1';

export interface DailyCatalogQuotaState {
  version: 1;
  windowStartMs: number;
  scansToday: number;
  piecesExtractedToday: number;
  payloadBytesToday: number;
  estimatedTokensToday: number;
  updatedAt: number;
}

export interface DailyCatalogQuotaEvaluation {
  scansToday: number;
  scanLimit: number;
  scansRemaining: number;
  scansPct: number;
  piecesExtractedToday: number;
  payloadBytesToday: number;
  payloadMbLabel: string;
  estimatedTokensToday: number;
  tokensLabel: string;
  volumePct: number;
  effectiveLoadPct: number;
  level: 'ok' | 'warning' | 'paused';
  isWarning: boolean;
  shouldAutoPause: boolean;
  resetInMs: number;
  resetCountdownLabel: string;
  scansSummaryLabel: string;
}

export interface MissingPagesSummary {
  totalPages: number;
  processedCount: number;
  missingCount: number;
  missingRanges: string[];
  missingRangesShortLabel: string;
  chipLabel: string;
  firstMissingStart: number | null;
  firstMissingEnd: number | null;
  allProcessed: boolean;
}

export function createEmptyDailyCatalogQuota(nowMs: number = Date.now()): DailyCatalogQuotaState {
  const safeNow = Number.isFinite(nowMs) && nowMs > 0 ? Math.floor(nowMs) : Date.now();
  return {
    version: 1,
    windowStartMs: safeNow,
    scansToday: 0,
    piecesExtractedToday: 0,
    payloadBytesToday: 0,
    estimatedTokensToday: 0,
    updatedAt: safeNow,
  };
}

export function normalizeDailyCatalogQuotaState(
  raw: unknown,
  nowMs: number = Date.now(),
  resetMs: number = CATALOG_DAILY_QUOTA_RESET_MS
): DailyCatalogQuotaState {
  const safeNow = Number.isFinite(nowMs) && nowMs > 0 ? Math.floor(nowMs) : Date.now();
  if (!raw || typeof raw !== 'object') {
    return createEmptyDailyCatalogQuota(safeNow);
  }
  const obj = raw as Partial<DailyCatalogQuotaState>;
  const windowStartMs =
    typeof obj.windowStartMs === 'number' && Number.isFinite(obj.windowStartMs) && obj.windowStartMs > 0
      ? Math.floor(obj.windowStartMs)
      : safeNow;

  // Auto-reset automatically every 24 hours (or if system clock jumped backwards significantly)
  if (safeNow - windowStartMs >= resetMs || windowStartMs > safeNow + 60_000) {
    return createEmptyDailyCatalogQuota(safeNow);
  }

  return {
    version: 1,
    windowStartMs,
    scansToday: Math.max(0, Math.floor(Number(obj.scansToday) || 0)),
    piecesExtractedToday: Math.max(0, Math.floor(Number(obj.piecesExtractedToday) || 0)),
    payloadBytesToday: Math.max(0, Math.floor(Number(obj.payloadBytesToday) || 0)),
    estimatedTokensToday: Math.max(0, Math.floor(Number(obj.estimatedTokensToday) || 0)),
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
        ? Math.floor(obj.updatedAt)
        : safeNow,
  };
}

export function loadDailyCatalogQuota(nowMs: number = Date.now()): DailyCatalogQuotaState {
  try {
    if (typeof localStorage === 'undefined') return createEmptyDailyCatalogQuota(nowMs);
    const raw = localStorage.getItem(CATALOG_DAILY_QUOTA_STORAGE_KEY);
    if (!raw) return createEmptyDailyCatalogQuota(nowMs);
    const parsed = JSON.parse(raw);
    const normalized = normalizeDailyCatalogQuotaState(parsed, nowMs);
    if (parsed && typeof parsed === 'object' && normalized.windowStartMs !== parsed.windowStartMs) {
      localStorage.setItem(CATALOG_DAILY_QUOTA_STORAGE_KEY, JSON.stringify(normalized));
    }
    return normalized;
  } catch {
    return createEmptyDailyCatalogQuota(nowMs);
  }
}

export function saveDailyCatalogQuota(state: DailyCatalogQuotaState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CATALOG_DAILY_QUOTA_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function estimatePageScanTokens(payloadBytes: number, extractedPieces: number): number {
  const safeBytes = Math.max(0, Number(payloadBytes) || 0);
  const safePieces = Math.max(0, Math.floor(Number(extractedPieces) || 0));
  const rawEstimate = 1_150 + Math.round(safeBytes / 750) + safePieces * 140;
  return Math.max(1_200, rawEstimate);
}

export function recordDailyCatalogScan(
  prevState: DailyCatalogQuotaState,
  delta: {
    scans?: number;
    piecesExtracted?: number;
    payloadBytes?: number;
    estimatedTokens?: number;
  },
  nowMs: number = Date.now()
): DailyCatalogQuotaState {
  const base = normalizeDailyCatalogQuotaState(prevState, nowMs);
  const scansDelta = Math.max(0, Math.floor(Number(delta.scans ?? 1) || 0));
  const piecesDelta = Math.max(0, Math.floor(Number(delta.piecesExtracted ?? 0) || 0));
  const bytesDelta = Math.max(0, Math.floor(Number(delta.payloadBytes ?? 0) || 0));
  const tokensDelta =
    typeof delta.estimatedTokens === 'number' && Number.isFinite(delta.estimatedTokens)
      ? Math.max(0, Math.floor(delta.estimatedTokens))
      : scansDelta > 0
        ? estimatePageScanTokens(bytesDelta, piecesDelta) * scansDelta
        : 0;

  return {
    ...base,
    scansToday: base.scansToday + scansDelta,
    piecesExtractedToday: base.piecesExtractedToday + piecesDelta,
    payloadBytesToday: base.payloadBytesToday + bytesDelta,
    estimatedTokensToday: base.estimatedTokensToday + tokensDelta,
    updatedAt: Math.floor(nowMs),
  };
}

export function evaluateDailyCatalogQuotaStatus(
  state: DailyCatalogQuotaState,
  nowMs: number = Date.now(),
  options?: {
    scanLimit?: number;
    warnPct?: number;
    pausePct?: number;
    tokenBudget?: number;
    piecesBudget?: number;
    resetMs?: number;
  }
): DailyCatalogQuotaEvaluation {
  const resetMs = options?.resetMs ?? CATALOG_DAILY_QUOTA_RESET_MS;
  const normalized = normalizeDailyCatalogQuotaState(state, nowMs, resetMs);
  const scanLimit = Math.max(1, Math.floor(options?.scanLimit ?? CATALOG_DAILY_SCAN_LIMIT));
  const warnPct = options?.warnPct ?? CATALOG_DAILY_VOLUME_WARN_PCT;
  const pausePct = options?.pausePct ?? CATALOG_DAILY_VOLUME_PAUSE_PCT;
  const tokenBudget = Math.max(1, options?.tokenBudget ?? CATALOG_DAILY_VOLUME_TOKEN_BUDGET);
  const piecesBudget = Math.max(1, options?.piecesBudget ?? CATALOG_DAILY_VOLUME_PIECES_BUDGET);

  const scansToday = normalized.scansToday;
  const scansRemaining = Math.max(0, scanLimit - scansToday);
  const scansPct = Math.min(100, Math.round((scansToday / scanLimit) * 100));

  const piecesRatio = Math.min(1, normalized.piecesExtractedToday / piecesBudget);
  const tokensRatio = Math.min(1, normalized.estimatedTokensToday / tokenBudget);
  const volumePct = Math.min(100, Math.round((piecesRatio * 0.35 + tokensRatio * 0.65) * 100));

  const effectiveLoadPct = Math.max(scansPct, volumePct);
  const shouldAutoPause = effectiveLoadPct >= pausePct || scansRemaining <= 0;
  const isWarning = !shouldAutoPause && effectiveLoadPct >= warnPct;
  const level: 'ok' | 'warning' | 'paused' = shouldAutoPause
    ? 'paused'
    : isWarning
      ? 'warning'
      : 'ok';

  const resetInMs = Math.max(0, normalized.windowStartMs + resetMs - nowMs);
  const totalMins = Math.max(1, Math.ceil(resetInMs / 60_000));
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const resetCountdownLabel =
    hrs > 0 ? `Reinicio en ${hrs}h ${String(mins).padStart(2, '0')}m` : `Reinicio en ${mins}m`;

  const payloadMb = normalized.payloadBytesToday / (1024 * 1024);
  const payloadMbLabel =
    payloadMb >= 1
      ? `${payloadMb.toFixed(1)} MB`
      : `${Math.max(0, Math.round(normalized.payloadBytesToday / 1024))} KB`;

  const tokensLabel =
    normalized.estimatedTokensToday >= 1000
      ? `${(normalized.estimatedTokensToday / 1000).toFixed(1)}k tok`
      : `${normalized.estimatedTokensToday} tok`;

  return {
    scansToday,
    scanLimit,
    scansRemaining,
    scansPct,
    piecesExtractedToday: normalized.piecesExtractedToday,
    payloadBytesToday: normalized.payloadBytesToday,
    payloadMbLabel,
    estimatedTokensToday: normalized.estimatedTokensToday,
    tokensLabel,
    volumePct,
    effectiveLoadPct,
    level,
    isWarning,
    shouldAutoPause,
    resetInMs,
    resetCountdownLabel,
    scansSummaryLabel: `${scansToday} / ${scanLimit} escaneos hoy — Quedan ${scansRemaining}`,
  };
}

/**
 * Computes exact missing (unread) page ranges for a partially imported PDF.
 * Example: 316 total pages with `processedPageRanges: ['1-18', '40-316']` (`295/316` read)
 * yields `missingRanges: ['19-39']`, `chipLabel: 'Faltan págs: 19-39'`, `firstMissingStart: 19`, `firstMissingEnd: 39`.
 */
export function computeMissingPageRanges(
  processedPagesOrRanges: Set<number> | string[] | undefined,
  totalPages: number
): MissingPagesSummary {
  const safeTotal = Math.max(0, Math.floor(Number(totalPages) || 0));
  if (safeTotal <= 0) {
    return {
      totalPages: 0,
      processedCount: 0,
      missingCount: 0,
      missingRanges: [],
      missingRangesShortLabel: '',
      chipLabel: '',
      firstMissingStart: null,
      firstMissingEnd: null,
      allProcessed: false,
    };
  }

  const processedSet =
    processedPagesOrRanges instanceof Set
      ? processedPagesOrRanges
      : expandPageRangesToSet(processedPagesOrRanges, safeTotal);

  const missing: number[] = [];
  for (let p = 1; p <= safeTotal; p += 1) {
    if (!processedSet.has(p)) missing.push(p);
  }

  const missingRanges = compressPagesToRanges(missing, safeTotal);
  const processedCount = Math.max(0, safeTotal - missing.length);

  if (missing.length === 0) {
    return {
      totalPages: safeTotal,
      processedCount: safeTotal,
      missingCount: 0,
      missingRanges: [],
      missingRangesShortLabel: 'Ninguna',
      chipLabel: 'Todas las páginas escaneadas',
      firstMissingStart: null,
      firstMissingEnd: null,
      allProcessed: true,
    };
  }

  const visibleRanges = missingRanges.slice(0, 3);
  const extraCount = missingRanges.length - visibleRanges.length;
  const shortLabel =
    extraCount > 0 ? `${visibleRanges.join(', ')} (+${extraCount})` : visibleRanges.join(', ');

  const firstToken = missingRanges[0] || '';
  const dashParts = firstToken.split('-');
  const firstMissingStart = Number.parseInt(dashParts[0], 10) || missing[0];
  const firstMissingEnd =
    dashParts.length > 1
      ? Number.parseInt(dashParts[1], 10) || firstMissingStart
      : firstMissingStart;

  return {
    totalPages: safeTotal,
    processedCount,
    missingCount: missing.length,
    missingRanges,
    missingRangesShortLabel: shortLabel,
    chipLabel: `Faltan págs: ${shortLabel}`,
    firstMissingStart,
    firstMissingEnd,
    allProcessed: false,
  };
}

