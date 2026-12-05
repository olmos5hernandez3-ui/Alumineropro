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

export function normalizeBox2dToPixels(
  box2d: [number, number, number, number] | undefined,
  canvasWidth: number,
  canvasHeight: number,
  paddingRatio: number = 0.015
): { sx: number; sy: number; sw: number; sh: number } | null {
  if (!Array.isArray(box2d) || box2d.length !== 4) return null;
  const [rawYmin, rawXmin, rawYmax, rawXmax] = box2d.map((v) => Number(v));
  if ([rawYmin, rawXmin, rawYmax, rawXmax].some((v) => !Number.isFinite(v))) return null;

  const ymin = Math.max(0, Math.min(1000, Math.min(rawYmin, rawYmax)));
  const ymax = Math.max(0, Math.min(1000, Math.max(rawYmin, rawYmax)));
  const xmin = Math.max(0, Math.min(1000, Math.min(rawXmin, rawXmax)));
  const xmax = Math.max(0, Math.min(1000, Math.max(rawXmin, rawXmax)));

  if (ymax - ymin < 10 || xmax - xmin < 10) return null;

  const padX = Math.round(canvasWidth * paddingRatio);
  const padY = Math.round(canvasHeight * paddingRatio);

  const sx = Math.max(0, Math.floor((xmin / 1000) * canvasWidth) - padX);
  const sy = Math.max(0, Math.floor((ymin / 1000) * canvasHeight) - padY);
  const ex = Math.min(canvasWidth, Math.ceil((xmax / 1000) * canvasWidth) + padX);
  const ey = Math.min(canvasHeight, Math.ceil((ymax / 1000) * canvasHeight) + padY);

  const sw = Math.max(1, ex - sx);
  const sh = Math.max(1, ey - sy);
  return { sx, sy, sw, sh };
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
 * High-contrast technical line threshold filter (Mode A: Perfiles).
 * Strips gray watermarks and faint background textures while keeping crisp black technical lines & dimensions.
 */
export function applyHighContrastLineFilter(
  rgbaData: Uint8ClampedArray,
  threshold: number = 165
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgbaData.length);
  for (let i = 0; i < rgbaData.length; i += 4) {
    const lum = 0.299 * rgbaData[i] + 0.587 * rgbaData[i + 1] + 0.114 * rgbaData[i + 2];
    if (lum >= threshold) {
      // Pure white background (erases light-gray watermarks)
      out[i] = 255;
      out[i + 1] = 255;
      out[i + 2] = 255;
      out[i + 3] = 255;
    } else {
      // Crisp dark ink preserving slight anti-aliasing on fine dimension text
      const v = lum < 95 ? 18 : Math.min(90, Math.round((lum / threshold) * 100));
      out[i] = v;
      out[i + 1] = v;
      out[i + 2] = v;
      out[i + 3] = 255;
    }
  }
  return out;
}

/**
 * Clean white background filter (Mode B: Herrajes / Selladores / Insumos).
 * Removes faint gray/yellow scan cast while preserving photo colors and visual details.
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
    const isNearNeutralBg = lum > 228 && maxC - minC < 18;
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

export function saveCatalogImportSession(session: CatalogImportSessionState): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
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
