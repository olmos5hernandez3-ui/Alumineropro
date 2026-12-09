import type {
  CloudCatalogHerrajeDoc,
  CloudCatalogPerfilDoc,
} from './catalogFilterHelpers';

export const CATALOG_GLOBAL_COLLECTION = 'catalogo_global';
export const CATALOG_GLOBAL_META_DOC_ID = 'catalog_meta';
export const CATALOG_VERSION_STORAGE_KEY = 'alumpro_catalog_version';
export const CATALOG_GLOBAL_CACHE_STORAGE_KEY = 'alumpro_catalog_global_cache_v1';

/**
 * Unstuck baseline catalog version (bumped from legacy stuck v42 to v43).
 * Every global publish or catalog update increments monotonically (`versionActual + 1`).
 */
export const DEFAULT_CATALOG_VERSION = 43;

export const MAX_CATALOG_GLOBAL_IMAGE_CHARS = 250_000;

export interface CatalogGlobalMetaDoc {
  docId: typeof CATALOG_GLOBAL_META_DOC_ID;
  docType: 'meta';
  publico: true;
  version: number;
  totalItems: number;
  totalWithImages: number;
  publishedByEmail?: string;
  updatedAt: number;
}

export interface CatalogGlobalItemInput {
  itemType: 'perfil' | 'herraje';
  docId?: string;
  marca: string;
  clave: string;
  nombre: string;
  serie?: string;
  linea?: string;
  rolSistema?: string;
  categoria?: string;
  familia?: string;
  presentacion?: string;
  acabadosColores?: string;
  aplicacion?: string;
  anchoPulg?: string;
  anchoMm?: number | null;
  altoPulg?: string;
  altoMm?: number | null;
  recorteUrl?: string;
  imageUrl?: string;
  imagenDataUrl?: string;
  sourcePage?: number;
  sourceFile?: string;
}

export interface CatalogGlobalCacheSnapshot {
  version: number;
  updatedAt: number;
  perfiles: CloudCatalogPerfilDoc[];
  herrajes: CloudCatalogHerrajeDoc[];
}

const VALID_HERRAJE_CATEGORIAS = new Set([
  'herrajes',
  'selladores',
  'silicones',
  'viniles',
  'malla_mosquitera',
  'accesorios',
]);

/**
 * Parses a catalog version from localStorage, JSON, or Firestore.
 * Supports numeric values (`43`), strings (`"43"`, `"v43"`, `"Catálogo v43"`),
 * and semver strings (`"1.0.43"` -> `43`). Returns `0` when missing/invalid.
 */
export function parseCatalogVersionNumber(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const intVal = Math.floor(raw);
    return intVal > 0 ? intVal : 0;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return 0;
    if (/^\d+$/.test(trimmed)) {
      const n = Number.parseInt(trimmed, 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
    const semverMatch = trimmed.match(/^\d+\.\d+\.(\d+)$/);
    if (semverMatch) {
      const n = Number.parseInt(semverMatch[1], 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
    const vMatch = trimmed.match(/v\s*(\d+)/i);
    if (vMatch) {
      const n = Number.parseInt(vMatch[1], 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
  }
  return 0;
}

/**
 * Computes the next monotonic catalog version (`versionActual + 1`).
 * Never stays stuck at v42: if current versions are <= 42, bumps to 43;
 * if already at 43+, always increments to `max(cloud, local) + 1`.
 */
export function computeNextCatalogVersion(
  currentCloudVersion: number,
  currentLocalVersion: number = 0,
  baseline: number = DEFAULT_CATALOG_VERSION
): number {
  const safeCloud = parseCatalogVersionNumber(currentCloudVersion);
  const safeLocal = parseCatalogVersionNumber(currentLocalVersion);
  const safeBaseline = Math.max(1, parseCatalogVersionNumber(baseline) || DEFAULT_CATALOG_VERSION);
  const currentMax = Math.max(safeCloud, safeLocal, safeBaseline - 1);
  return currentMax + 1;
}

/**
 * Determines whether the device should download fresh global catalog items & crops
 * from `catalogo_global` automatically without manual cache clearing.
 */
export function shouldDownloadGlobalCatalog(params: {
  cloudVersion: number;
  localVersion: number;
  hasCachedItems: boolean;
}): boolean {
  const cloudV = parseCatalogVersionNumber(params.cloudVersion);
  const localV = parseCatalogVersionNumber(params.localVersion);
  if (cloudV > localV) return true;
  if (cloudV > 0 && !params.hasCachedItems) return true;
  return false;
}

/**
 * Validates whether a string is a usable cropped image URL or data URL.
 */
export function isValidCatalogImageSrc(src: unknown): src is string {
  if (typeof src !== 'string') return false;
  const trimmed = src.trim();
  if (!trimmed || trimmed.length > 260_000) return false;
  if (trimmed.startsWith('data:image/')) {
    return trimmed.length > 32 && trimmed.includes(',');
  }
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  ) {
    return trimmed.length > 4;
  }
  return false;
}

/**
 * Resolves the highest-priority real cropped image for a catalog item.
 * Gives ABSOLUTE priority to real catalog crops (`recorteUrl`, `imageUrl`, `imagenDataUrl`)
 * over custom workshop photos and generic SVG diagrams.
 * Returns `null` only when no valid non-broken image is available (so SVG is purely fallback).
 */
export function resolveCatalogItemImageSrc(
  item: {
    recorteUrl?: string;
    imageUrl?: string;
    imagenDataUrl?: string;
  },
  customWorkshopPhoto?: string,
  brokenUrls?: ReadonlySet<string>
): string | null {
  const candidates = [
    item.recorteUrl,
    item.imageUrl,
    item.imagenDataUrl,
    customWorkshopPhoto,
  ];
  for (const raw of candidates) {
    if (!isValidCatalogImageSrc(raw)) continue;
    const trimmed = raw.trim();
    if (brokenUrls && brokenUrls.has(trimmed)) continue;
    return trimmed;
  }
  return null;
}

/**
 * Formats the visible synchronized catalog version label (e.g. `Catálogo v43`).
 */
export function formatCatalogVersionBadge(version: number): string {
  const safe = parseCatalogVersionNumber(version) || DEFAULT_CATALOG_VERSION;
  return `Catálogo v${safe}`;
}

function slugPart(raw: string, fallback: string, maxLen: number): string {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || fallback).slice(0, maxLen);
}

/**
 * Builds a deterministic Firestore document ID for `catalogo_global/{docId}`
 * strictly matching `^[a-zA-Z0-9_-]+$` and length <= 120.
 */
export function buildCatalogGlobalItemDocId(
  itemType: 'perfil' | 'herraje',
  marca: string,
  clave: string
): string {
  const prefix = itemType === 'herraje' ? 'herraje' : 'perfil';
  const brandSlug = slugPart(marca, 'general', 48);
  const claveSlug = slugPart(clave, 'item', 56);
  const candidate = `${prefix}_${brandSlug}_${claveSlug}`.slice(0, 120);
  return candidate === CATALOG_GLOBAL_META_DOC_ID ? `${candidate}_item` : candidate;
}

function clampString(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function clampNonNegNumber(val: unknown): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return undefined;
  return Math.round(val * 100) / 100;
}

/**
 * Builds a strict, schema-compliant payload for `catalogo_global/{docId}` item documents.
 * Stores a single compact copy of the WebP crop in `recorteUrl` (and keeps short external
 * `imageUrl` when applicable) to stay well within Firestore's document size limits.
 */
export function buildCatalogGlobalItemPayload(
  input: CatalogGlobalItemInput,
  catalogVersion: number,
  nowMs: number = Date.now()
): Record<string, unknown> {
  const marca = clampString(input.marca, 120) || 'Proveedor';
  const clave = clampString(input.clave, 80) || 'SIN-CLAVE';
  const nombre = clampString(input.nombre, 200) || `Pieza ${clave}`;
  const rawDocId =
    input.docId &&
    /^[a-zA-Z0-9_-]{3,128}$/.test(input.docId) &&
    input.docId !== CATALOG_GLOBAL_META_DOC_ID
      ? input.docId
      : buildCatalogGlobalItemDocId(input.itemType, marca, clave);

  const payload: Record<string, unknown> = {
    docId: rawDocId,
    docType: 'item',
    publico: true,
    itemType: input.itemType,
    marca,
    clave,
    nombre,
    catalogVersion: Math.max(1, parseCatalogVersionNumber(catalogVersion) || DEFAULT_CATALOG_VERSION),
    updatedAt: Math.round(nowMs),
  };

  const serie = clampString(input.serie, 120);
  if (serie) payload.serie = serie;
  const linea = clampString(input.linea, 120);
  if (linea) payload.linea = linea;

  if (input.itemType === 'herraje') {
    const rawCat = clampString(input.categoria, 40);
    payload.categoria = rawCat && VALID_HERRAJE_CATEGORIAS.has(rawCat) ? rawCat : 'herrajes';
    const familia = clampString(input.familia, 80);
    if (familia) payload.familia = familia;
    const presentacion = clampString(input.presentacion, 120);
    if (presentacion) payload.presentacion = presentacion;
    const acabadosColores = clampString(input.acabadosColores, 200);
    if (acabadosColores) payload.acabadosColores = acabadosColores;
    const aplicacion = clampString(input.aplicacion, 240);
    if (aplicacion) payload.aplicacion = aplicacion;
  } else {
    const rolSistema = clampString(input.rolSistema, 60);
    if (rolSistema) payload.rolSistema = rolSistema;
    const anchoPulg = clampString(input.anchoPulg, 40);
    if (anchoPulg) payload.anchoPulg = anchoPulg;
    const anchoMm = clampNonNegNumber(input.anchoMm);
    if (anchoMm !== undefined) payload.anchoMm = anchoMm;
    const altoPulg = clampString(input.altoPulg, 40);
    if (altoPulg) payload.altoPulg = altoPulg;
    const altoMm = clampNonNegNumber(input.altoMm);
    if (altoMm !== undefined) payload.altoMm = altoMm;
  }

  // Primary WebP crop stored once in recorteUrl to avoid inflating Firestore document size
  const primaryImage = resolveCatalogItemImageSrc({
    recorteUrl: input.recorteUrl,
    imageUrl: input.imageUrl,
    imagenDataUrl: input.imagenDataUrl,
  });
  if (primaryImage && primaryImage.length <= MAX_CATALOG_GLOBAL_IMAGE_CHARS) {
    payload.recorteUrl = primaryImage;
    // Also populate imageUrl when it's a compact URL (< 1024 chars) for direct web/CDN consumers
    if (!primaryImage.startsWith('data:') && primaryImage.length <= 1024) {
      payload.imageUrl = primaryImage;
    }
  }

  const sourcePage = clampNonNegNumber(input.sourcePage);
  if (sourcePage !== undefined) payload.sourcePage = Math.round(sourcePage);
  const sourceFile = clampString(input.sourceFile, 200);
  if (sourceFile) payload.sourceFile = sourceFile;

  return payload;
}

/**
 * Builds the strict schema-compliant metadata document `catalogo_global/catalog_meta`.
 */
export function buildCatalogGlobalMetaPayload(params: {
  version: number;
  totalItems: number;
  totalWithImages: number;
  publishedByEmail?: string;
  nowMs?: number;
}): CatalogGlobalMetaDoc {
  const safeVersion = Math.max(
    1,
    parseCatalogVersionNumber(params.version) || DEFAULT_CATALOG_VERSION
  );
  const payload: CatalogGlobalMetaDoc = {
    docId: CATALOG_GLOBAL_META_DOC_ID,
    docType: 'meta',
    publico: true,
    version: safeVersion,
    totalItems: Math.max(0, Math.round(Number(params.totalItems) || 0)),
    totalWithImages: Math.max(0, Math.round(Number(params.totalWithImages) || 0)),
    updatedAt: Math.round(params.nowMs || Date.now()),
  };
  const email = clampString(params.publishedByEmail, 160);
  if (email) {
    payload.publishedByEmail = email;
  }
  return payload;
}

/**
 * Builds an updated `catalogos-oficiales.json` payload ready for optional repository backup,
 * preserving existing official brand/PDF metadata (`marcas`) while bumping `catalogVersion`,
 * marking `publico: true`, and embedding the published `catalogo_global` items and WebP crops.
 */
export interface OfficialCatalogJsonBackupPayload {
  version: string;
  catalogVersion: number;
  globalCollection: string;
  publico: true;
  actualizado: string;
  publishedAt: string;
  resumenGlobal: {
    totalItems: number;
    totalPerfiles: number;
    totalHerrajes: number;
    totalRecortesWebp: number;
  };
  marcas: unknown[];
  catalogoGlobal: {
    perfiles: Array<CloudCatalogPerfilDoc & { itemType: 'perfil'; publico: true; catalogVersion: number }>;
    herrajes: Array<CloudCatalogHerrajeDoc & { itemType: 'herraje'; publico: true; catalogVersion: number }>;
  };
  [key: string]: unknown;
}

export function buildUpdatedOfficialCatalogJsonPayload(params: {
  baseJson?: Record<string, unknown> | null;
  catalogVersion: number;
  perfiles: CloudCatalogPerfilDoc[];
  herrajes: CloudCatalogHerrajeDoc[];
  nowMs?: number;
}): OfficialCatalogJsonBackupPayload {
  const safeVersion = Math.max(
    1,
    parseCatalogVersionNumber(params.catalogVersion) || DEFAULT_CATALOG_VERSION
  );
  const nowDate = new Date(params.nowMs || Date.now());
  const yyyy = nowDate.getFullYear();
  const mm = String(nowDate.getMonth() + 1).padStart(2, '0');
  const base =
    params.baseJson && typeof params.baseJson === 'object' && !Array.isArray(params.baseJson)
      ? { ...params.baseJson }
      : {};

  const mapPerfil = (item: CloudCatalogPerfilDoc) => {
    const crop = resolveCatalogItemImageSrc(item);
    return {
      ...item,
      itemType: 'perfil' as const,
      publico: true as const,
      catalogVersion: safeVersion,
      ...(crop ? { recorteUrl: crop } : {}),
    };
  };

  const mapHerraje = (item: CloudCatalogHerrajeDoc) => {
    const crop = resolveCatalogItemImageSrc(item);
    return {
      ...item,
      itemType: 'herraje' as const,
      publico: true as const,
      catalogVersion: safeVersion,
      ...(crop ? { recorteUrl: crop } : {}),
    };
  };

  const perfilesExport = (params.perfiles || []).map(mapPerfil);
  const herrajesExport = (params.herrajes || []).map(mapHerraje);
  const totalRecortesWebp =
    perfilesExport.filter((p) => Boolean(p.recorteUrl)).length +
    herrajesExport.filter((h) => Boolean(h.recorteUrl)).length;

  return {
    version: typeof base.version === 'string' ? base.version : '2026.3',
    ...base,
    catalogVersion: safeVersion,
    globalCollection: CATALOG_GLOBAL_COLLECTION,
    publico: true,
    actualizado: `${yyyy}-${mm}`,
    publishedAt: nowDate.toISOString(),
    resumenGlobal: {
      totalItems: perfilesExport.length + herrajesExport.length,
      totalPerfiles: perfilesExport.length,
      totalHerrajes: herrajesExport.length,
      totalRecortesWebp,
    },
    marcas: Array.isArray(base.marcas) ? base.marcas : [],
    catalogoGlobal: {
      perfiles: perfilesExport,
      herrajes: herrajesExport,
    },
  };
}

/**
 * Hydrates a raw `catalogo_global` Firestore item document into a `CloudCatalogPerfilDoc`
 * or `CloudCatalogHerrajeDoc`, mirroring `recorteUrl` -> `imageUrl` / `imagenDataUrl`
 * so every UI component gets immediate access to the published WebP crop.
 */
export function hydrateGlobalCatalogDoc(
  docId: string,
  data: Record<string, unknown>
):
  | { kind: 'perfil'; doc: CloudCatalogPerfilDoc }
  | { kind: 'herraje'; doc: CloudCatalogHerrajeDoc }
  | null {
  if (docId === CATALOG_GLOBAL_META_DOC_ID || data.docType === 'meta') {
    return null;
  }
  const marca = String(data.marca || '').trim();
  const clave = String(data.clave || '').trim();
  const nombre = String(data.nombre || '').trim();
  if (!clave && !nombre) return null;

  const resolvedImg = resolveCatalogItemImageSrc({
    recorteUrl: typeof data.recorteUrl === 'string' ? data.recorteUrl : undefined,
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
    imagenDataUrl: typeof data.imagenDataUrl === 'string' ? data.imagenDataUrl : undefined,
  });

  const itemType = data.itemType === 'herraje' ? 'herraje' : 'perfil';
  if (itemType === 'herraje') {
    return {
      kind: 'herraje',
      doc: {
        docId,
        marca: marca || 'Proveedor',
        clave: clave || docId,
        nombre: nombre || `Herraje ${clave}`,
        categoria: typeof data.categoria === 'string' ? data.categoria : 'herrajes',
        familia: typeof data.familia === 'string' ? data.familia : undefined,
        presentacion: typeof data.presentacion === 'string' ? data.presentacion : undefined,
        acabadosColores:
          typeof data.acabadosColores === 'string' ? data.acabadosColores : undefined,
        aplicacion: typeof data.aplicacion === 'string' ? data.aplicacion : undefined,
        recorteUrl: resolvedImg || undefined,
        imageUrl: resolvedImg || undefined,
        imagenDataUrl: resolvedImg || undefined,
        sourcePage: typeof data.sourcePage === 'number' ? data.sourcePage : undefined,
        sourceFile: typeof data.sourceFile === 'string' ? data.sourceFile : undefined,
        updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
      },
    };
  }

  return {
    kind: 'perfil',
    doc: {
      docId,
      marca: marca || 'Proveedor',
      clave: clave || docId,
      nombre: nombre || `Perfil ${clave}`,
      serie: typeof data.serie === 'string' ? data.serie : undefined,
      linea: typeof data.linea === 'string' ? data.linea : undefined,
      rolSistema: typeof data.rolSistema === 'string' ? data.rolSistema : undefined,
      anchoPulg: typeof data.anchoPulg === 'string' ? data.anchoPulg : undefined,
      anchoMm: typeof data.anchoMm === 'number' ? data.anchoMm : null,
      altoPulg: typeof data.altoPulg === 'string' ? data.altoPulg : undefined,
      altoMm: typeof data.altoMm === 'number' ? data.altoMm : null,
      recorteUrl: resolvedImg || undefined,
      imageUrl: resolvedImg || undefined,
      imagenDataUrl: resolvedImg || undefined,
      sourcePage: typeof data.sourcePage === 'number' ? data.sourcePage : undefined,
      sourceFile: typeof data.sourceFile === 'string' ? data.sourceFile : undefined,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
    },
  };
}
