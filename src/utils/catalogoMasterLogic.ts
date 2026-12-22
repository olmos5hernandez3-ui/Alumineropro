import type {
  CloudCatalogHerrajeDoc,
  CloudCatalogPerfilDoc,
} from './catalogFilterHelpers';
import {
  DEFAULT_CATALOG_VERSION,
  isValidCatalogImageSrc,
  parseCatalogVersionNumber,
  resolveCatalogItemImageSrc,
} from './catalogGlobalLogic';
import {
  normalizeExtractedDiscountRule,
  type DiscountRuleRecord,
} from './discountRulesLogic';

export const CATALOGO_MASTER_COLLECTION = 'config';
export const CATALOGO_MASTER_DOC_ID = 'catalogo_master';
export const CATALOGO_MASTER_PATH = `${CATALOGO_MASTER_COLLECTION}/${CATALOGO_MASTER_DOC_ID}`;

/**
 * Safe UTF-8 byte ceiling for `catalogoJson` inside `config/catalogo_master`.
 * Firestore enforces a strict 1,048,576-byte (1 MiB) document limit; keeping the
 * serialized JSON <= 880 KB leaves generous headroom for metadata fields and
 * Firestore protobuf overhead so `setDoc` never fails with document-too-large.
 */
export const MAX_CATALOGO_MASTER_BYTES = 880_000;
export const MAX_CATALOGO_MASTER_JSON_CHARS = 920_000;

export interface CatalogoMasterSerializedContent {
  versionActual: number;
  updatedAt: number;
  perfiles: Array<Record<string, unknown>>;
  herrajes: Array<Record<string, unknown>>;
  formulas: Array<Record<string, unknown>>;
}

export interface CatalogoMasterFirestoreDoc {
  docId: typeof CATALOGO_MASTER_DOC_ID;
  publico: true;
  versionActual: number;
  updatedAt: number;
  totalPerfiles: number;
  totalHerrajes: number;
  totalFormulas: number;
  totalItems: number;
  totalWithImages: number;
  imagesOmittedForSizeLimit: number;
  publishedByEmail?: string;
  catalogoJson: string;
}

export interface ParsedCatalogoMasterDoc {
  versionActual: number;
  updatedAt: number;
  totalPerfiles: number;
  totalHerrajes: number;
  totalFormulas: number;
  totalItems: number;
  totalWithImages: number;
  imagesOmittedForSizeLimit: number;
  perfiles: CloudCatalogPerfilDoc[];
  herrajes: CloudCatalogHerrajeDoc[];
  formulas: DiscountRuleRecord[];
}

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length * 2;
}

function cleanStr(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function cleanNonNegNum(val: unknown): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return undefined;
  return Math.round(val * 100) / 100;
}

function compactPerfilForMaster(
  p: CloudCatalogPerfilDoc,
  includeImage: boolean = true
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    docId: cleanStr(p.docId, 128) || '',
    marca: cleanStr(p.marca, 120) || 'Proveedor',
    clave: cleanStr(p.clave, 80) || '',
    nombre: cleanStr(p.nombre, 200) || '',
  };
  const serie = cleanStr(p.serie, 120);
  if (serie) out.serie = serie;
  const linea = cleanStr(p.linea, 120);
  if (linea) out.linea = linea;
  const rolSistema = cleanStr(p.rolSistema, 60);
  if (rolSistema) out.rolSistema = rolSistema;
  const anchoPulg = cleanStr(p.anchoPulg, 40);
  if (anchoPulg) out.anchoPulg = anchoPulg;
  const anchoMm = cleanNonNegNum(p.anchoMm);
  if (anchoMm !== undefined) out.anchoMm = anchoMm;
  const altoPulg = cleanStr(p.altoPulg, 40);
  if (altoPulg) out.altoPulg = altoPulg;
  const altoMm = cleanNonNegNum(p.altoMm);
  if (altoMm !== undefined) out.altoMm = altoMm;
  const sourcePage = cleanNonNegNum(p.sourcePage);
  if (sourcePage !== undefined) out.sourcePage = Math.round(sourcePage);
  const sourceFile = cleanStr(p.sourceFile, 200);
  if (sourceFile) out.sourceFile = sourceFile;
  if (typeof p.updatedAt === 'number' && Number.isFinite(p.updatedAt) && p.updatedAt > 0) {
    out.updatedAt = Math.round(p.updatedAt);
  }
  if (includeImage) {
    const img = resolveCatalogItemImageSrc(p);
    if (img) out.recorteUrl = img;
  }
  return out;
}

function compactHerrajeForMaster(
  h: CloudCatalogHerrajeDoc,
  includeImage: boolean = true
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    docId: cleanStr(h.docId, 128) || '',
    marca: cleanStr(h.marca, 120) || 'Proveedor',
    clave: cleanStr(h.clave, 80) || '',
    nombre: cleanStr(h.nombre, 200) || '',
  };
  const categoria = cleanStr(h.categoria, 40);
  if (categoria) out.categoria = categoria;
  const familia = cleanStr(h.familia, 80);
  if (familia) out.familia = familia;
  const presentacion = cleanStr(h.presentacion, 120);
  if (presentacion) out.presentacion = presentacion;
  const acabadosColores = cleanStr(h.acabadosColores, 200);
  if (acabadosColores) out.acabadosColores = acabadosColores;
  const aplicacion = cleanStr(h.aplicacion, 240);
  if (aplicacion) out.aplicacion = aplicacion;
  const sourcePage = cleanNonNegNum(h.sourcePage);
  if (sourcePage !== undefined) out.sourcePage = Math.round(sourcePage);
  const sourceFile = cleanStr(h.sourceFile, 200);
  if (sourceFile) out.sourceFile = sourceFile;
  if (typeof h.updatedAt === 'number' && Number.isFinite(h.updatedAt) && h.updatedAt > 0) {
    out.updatedAt = Math.round(h.updatedAt);
  }
  if (includeImage) {
    const img = resolveCatalogItemImageSrc(h);
    if (img) out.recorteUrl = img;
  }
  return out;
}

function compactFormulaForMaster(r: DiscountRuleRecord): Record<string, unknown> {
  const out: Record<string, unknown> = {
    docId: cleanStr(r.docId, 128) || '',
    linea: cleanStr(r.linea, 120) || '',
    tipoAbertura: cleanStr(r.tipoAbertura, 40) || 'corrediza',
    perfil: cleanStr(r.perfil, 40) || 'riel',
    cantidadPiezas: Math.max(1, Math.min(64, Math.round(Number(r.cantidadPiezas) || 1))),
    activo: r.activo !== false,
  };
  const formulaTexto = cleanStr(r.formulaTexto, 200);
  if (formulaTexto) out.formulaTexto = formulaTexto;
  if (typeof r.descuentoAnchoMm === 'number' && Number.isFinite(r.descuentoAnchoMm)) {
    out.descuentoAnchoMm = Math.round(r.descuentoAnchoMm * 100) / 100;
  }
  if (typeof r.descuentoAltoMm === 'number' && Number.isFinite(r.descuentoAltoMm)) {
    out.descuentoAltoMm = Math.round(r.descuentoAltoMm * 100) / 100;
  }
  const marca = cleanStr(r.marca, 120);
  if (marca) out.marca = marca;
  const notas = cleanStr(r.notas, 240);
  if (notas) out.notas = notas;
  const sourceFile = cleanStr(r.sourceFile, 200);
  if (sourceFile) out.sourceFile = sourceFile;
  const sourcePage = cleanNonNegNum(r.sourcePage);
  if (sourcePage !== undefined) out.sourcePage = Math.round(sourcePage);
  if (typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) && r.createdAt > 0) {
    out.createdAt = Math.round(r.createdAt);
  }
  if (typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) && r.updatedAt > 0) {
    out.updatedAt = Math.round(r.updatedAt);
  }
  return out;
}

function dedupeByDocId<T extends { docId?: string; marca?: string; clave?: string }>(
  items: T[]
): T[] {
  const map = new Map<string, T>();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;
    const key =
      (item.docId && item.docId.trim()) ||
      `${String(item.marca || '').trim().toLowerCase()}_${String(item.clave || '').trim().toLowerCase()}_${i}`;
    map.set(key, item);
  }
  return Array.from(map.values());
}

/**
 * Builds the single-document Firestore payload for `config/catalogo_master`.
 * Serializes ALL perfiles, herrajes, formulas, `versionActual`, and `updatedAt` into
 * one compact JSON string guaranteed to fit safely below Firestore's 1 MiB document limit.
 *
 * Size-budget strategy:
 * 1. Keeps 100% of perfiles, herrajes, formulas, and all external URLs (`https://...`, `/...`).
 * 2. Includes inline `data:image/*` crops whenever total payload stays <= `maxBytes`.
 * 3. If inline `data:image/*` crops push the document over `maxBytes`, trims the largest inline
 *    data URLs first so every single profile, herraje, formula, and the maximum possible number
 *    of crops stay inside the single document.
 */
export function buildCatalogoMasterDocPayload(params: {
  versionActual: number;
  updatedAt?: number;
  perfiles: CloudCatalogPerfilDoc[];
  herrajes: CloudCatalogHerrajeDoc[];
  formulas?: DiscountRuleRecord[];
  publishedByEmail?: string;
  maxBytes?: number;
}): CatalogoMasterFirestoreDoc {
  const safeVersion = Math.max(
    1,
    parseCatalogVersionNumber(params.versionActual) || DEFAULT_CATALOG_VERSION
  );
  const safeUpdatedAt = Math.round(params.updatedAt || Date.now());
  const maxBytes = Math.min(
    MAX_CATALOGO_MASTER_BYTES,
    Math.max(50_000, Math.round(params.maxBytes || MAX_CATALOGO_MASTER_BYTES))
  );

  const uniquePerfiles = dedupeByDocId(Array.isArray(params.perfiles) ? params.perfiles : []);
  const uniqueHerrajes = dedupeByDocId(Array.isArray(params.herrajes) ? params.herrajes : []);
  const uniqueFormulas = dedupeByDocId(Array.isArray(params.formulas) ? params.formulas : []);

  const compactPerfiles = uniquePerfiles.map((p) => compactPerfilForMaster(p, true));
  const compactHerrajes = uniqueHerrajes.map((h) => compactHerrajeForMaster(h, true));
  const compactFormulas = uniqueFormulas.map((f) => compactFormulaForMaster(f));

  const serialize = (): string =>
    JSON.stringify({
      versionActual: safeVersion,
      updatedAt: safeUpdatedAt,
      perfiles: compactPerfiles,
      herrajes: compactHerrajes,
      formulas: compactFormulas,
    } satisfies CatalogoMasterSerializedContent);

  let catalogoJson = serialize();
  let imagesOmittedForSizeLimit = 0;

  // If inline data:image/* base64 strings exceed the 1 MiB safe budget, trim largest data URLs first
  // while keeping 100% of items, external URLs, and formulas intact.
  if (utf8ByteLength(catalogoJson) > maxBytes || catalogoJson.length > MAX_CATALOGO_MASTER_JSON_CHARS) {
    type InlineImageRef = { target: Record<string, unknown>; size: number };
    const inlineRefs: InlineImageRef[] = [];
    for (const item of [...compactPerfiles, ...compactHerrajes]) {
      const rec = item.recorteUrl;
      if (typeof rec === 'string' && rec.startsWith('data:image/')) {
        inlineRefs.push({ target: item, size: rec.length });
      }
    }
    // Sort largest first so stripping the fewest heavy images recovers the most budget
    inlineRefs.sort((a, b) => b.size - a.size);

    let currentBytes = utf8ByteLength(catalogoJson);
    let currentChars = catalogoJson.length;
    for (const ref of inlineRefs) {
      if (currentBytes <= maxBytes && currentChars <= MAX_CATALOGO_MASTER_JSON_CHARS) break;
      delete ref.target.recorteUrl;
      imagesOmittedForSizeLimit += 1;
      // Approximate savings accurately (JSON overhead + string length), then re-measure at threshold
      currentBytes -= ref.size + 16;
      currentChars -= ref.size + 16;
    }

    catalogoJson = serialize();

    // Final verification pass in case UTF-8 multibyte chars slightly exceeded estimate
    if (utf8ByteLength(catalogoJson) > maxBytes || catalogoJson.length > MAX_CATALOGO_MASTER_JSON_CHARS) {
      for (const item of [...compactPerfiles, ...compactHerrajes]) {
        if (typeof item.recorteUrl === 'string' && item.recorteUrl.startsWith('data:image/')) {
          delete item.recorteUrl;
          imagesOmittedForSizeLimit += 1;
        }
      }
      catalogoJson = serialize();
    }

    // Extreme fallback (> 8,000 items metadata alone): trim verbose optional text fields
    if (utf8ByteLength(catalogoJson) > maxBytes || catalogoJson.length > MAX_CATALOGO_MASTER_JSON_CHARS) {
      for (const item of [...compactPerfiles, ...compactHerrajes]) {
        delete item.sourceFile;
        delete item.aplicacion;
        delete item.acabadosColores;
      }
      for (const f of compactFormulas) {
        delete f.sourceFile;
        delete f.notas;
      }
      catalogoJson = serialize();
    }
  }

  const totalWithImages =
    compactPerfiles.filter((p) => isValidCatalogImageSrc(p.recorteUrl)).length +
    compactHerrajes.filter((h) => isValidCatalogImageSrc(h.recorteUrl)).length;

  const docPayload: CatalogoMasterFirestoreDoc = {
    docId: CATALOGO_MASTER_DOC_ID,
    publico: true,
    versionActual: safeVersion,
    updatedAt: safeUpdatedAt,
    totalPerfiles: compactPerfiles.length,
    totalHerrajes: compactHerrajes.length,
    totalFormulas: compactFormulas.length,
    totalItems: compactPerfiles.length + compactHerrajes.length,
    totalWithImages,
    imagesOmittedForSizeLimit,
    catalogoJson,
  };

  const email = cleanStr(params.publishedByEmail, 160);
  if (email) {
    docPayload.publishedByEmail = email;
  }

  return docPayload;
}

function hydrateMasterPerfil(raw: Record<string, unknown>, idx: number): CloudCatalogPerfilDoc | null {
  const clave = String(raw.clave || '').trim();
  const nombre = String(raw.nombre || '').trim();
  if (!clave && !nombre) return null;
  const docId = String(raw.docId || '').trim() || `perfil_${idx}_${clave || 'item'}`;
  const img = resolveCatalogItemImageSrc({
    recorteUrl: typeof raw.recorteUrl === 'string' ? raw.recorteUrl : undefined,
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
    imagenDataUrl: typeof raw.imagenDataUrl === 'string' ? raw.imagenDataUrl : undefined,
  });

  return {
    docId,
    marca: String(raw.marca || '').trim() || 'Proveedor',
    clave: clave || docId,
    nombre: nombre || `Perfil ${clave}`,
    serie: typeof raw.serie === 'string' ? raw.serie : undefined,
    linea: typeof raw.linea === 'string' ? raw.linea : undefined,
    rolSistema: typeof raw.rolSistema === 'string' ? raw.rolSistema : undefined,
    tipo: typeof raw.tipo === 'string' ? raw.tipo : undefined,
    categoria: typeof raw.categoria === 'string' ? raw.categoria : undefined,
    rol: typeof raw.rol === 'string' ? raw.rol : undefined,
    origen: typeof raw.origen === 'string' ? raw.origen : undefined,
    modo: typeof raw.modo === 'string' ? raw.modo : undefined,
    mode: typeof raw.mode === 'string' ? raw.mode : undefined,
    itemType: typeof raw.itemType === 'string' ? raw.itemType : undefined,
    sourceCollection:
      typeof raw.sourceCollection === 'string' ? raw.sourceCollection : 'catalogo_perfiles',
    anchoPulg: typeof raw.anchoPulg === 'string' ? raw.anchoPulg : undefined,
    anchoMm: typeof raw.anchoMm === 'number' ? raw.anchoMm : null,
    altoPulg: typeof raw.altoPulg === 'string' ? raw.altoPulg : undefined,
    altoMm: typeof raw.altoMm === 'number' ? raw.altoMm : null,
    recorteUrl: img || undefined,
    imageUrl: img || undefined,
    imagenDataUrl: img || undefined,
    sourcePage: typeof raw.sourcePage === 'number' ? raw.sourcePage : undefined,
    sourceFile: typeof raw.sourceFile === 'string' ? raw.sourceFile : undefined,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : undefined,
  };
}

function hydrateMasterHerraje(raw: Record<string, unknown>, idx: number): CloudCatalogHerrajeDoc | null {
  const clave = String(raw.clave || '').trim();
  const nombre = String(raw.nombre || '').trim();
  if (!clave && !nombre) return null;
  const docId = String(raw.docId || '').trim() || `herraje_${idx}_${clave || 'item'}`;
  const img = resolveCatalogItemImageSrc({
    recorteUrl: typeof raw.recorteUrl === 'string' ? raw.recorteUrl : undefined,
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
    imagenDataUrl: typeof raw.imagenDataUrl === 'string' ? raw.imagenDataUrl : undefined,
  });

  return {
    docId,
    marca: String(raw.marca || '').trim() || 'Proveedor',
    clave: clave || docId,
    nombre: nombre || `Herraje ${clave}`,
    categoria: typeof raw.categoria === 'string' ? raw.categoria : 'herrajes',
    familia: typeof raw.familia === 'string' ? raw.familia : undefined,
    presentacion: typeof raw.presentacion === 'string' ? raw.presentacion : undefined,
    acabadosColores: typeof raw.acabadosColores === 'string' ? raw.acabadosColores : undefined,
    aplicacion: typeof raw.aplicacion === 'string' ? raw.aplicacion : undefined,
    recorteUrl: img || undefined,
    imageUrl: img || undefined,
    imagenDataUrl: img || undefined,
    sourcePage: typeof raw.sourcePage === 'number' ? raw.sourcePage : undefined,
    sourceFile: typeof raw.sourceFile === 'string' ? raw.sourceFile : undefined,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : undefined,
  };
}

function hydrateMasterFormula(raw: Record<string, unknown>, idx: number): DiscountRuleRecord | null {
  const normalized = normalizeExtractedDiscountRule(raw, {
    tempId: `master_rule_${String(raw.docId || idx)}`,
    index: idx,
  });
  if (!normalized) return null;
  return {
    ...normalized,
    docId: String(raw.docId || normalized.docId || `rule_${idx}`).trim(),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : undefined,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : undefined,
  };
}

/**
 * Parses a Firestore `config/catalogo_master` document into hydrated perfiles, herrajes,
 * formulas, `versionActual`, and `updatedAt`.
 * Supports both the primary serialized `catalogoJson` format and native array fields.
 */
export function parseCatalogoMasterDoc(
  data: Record<string, unknown> | null | undefined
): ParsedCatalogoMasterDoc | null {
  if (!data || typeof data !== 'object') return null;

  let content: Record<string, unknown> = data;
  if (typeof data.catalogoJson === 'string' && data.catalogoJson.trim().length > 0) {
    try {
      const parsed = JSON.parse(data.catalogoJson) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        content = parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }

  const rawPerfiles = Array.isArray(content.perfiles) ? content.perfiles : [];
  const rawHerrajes = Array.isArray(content.herrajes) ? content.herrajes : [];
  const rawFormulas = Array.isArray(content.formulas) ? content.formulas : [];

  const perfiles: CloudCatalogPerfilDoc[] = [];
  for (let i = 0; i < rawPerfiles.length; i++) {
    const item = rawPerfiles[i];
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const hydrated = hydrateMasterPerfil(item as Record<string, unknown>, i);
      if (hydrated) perfiles.push(hydrated);
    }
  }

  const herrajes: CloudCatalogHerrajeDoc[] = [];
  for (let i = 0; i < rawHerrajes.length; i++) {
    const item = rawHerrajes[i];
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const hydrated = hydrateMasterHerraje(item as Record<string, unknown>, i);
      if (hydrated) herrajes.push(hydrated);
    }
  }

  const formulas: DiscountRuleRecord[] = [];
  for (let i = 0; i < rawFormulas.length; i++) {
    const item = rawFormulas[i];
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const hydrated = hydrateMasterFormula(item as Record<string, unknown>, i);
      if (hydrated) formulas.push(hydrated);
    }
  }

  const versionActual = Math.max(
    DEFAULT_CATALOG_VERSION,
    parseCatalogVersionNumber(data.versionActual) ||
      parseCatalogVersionNumber(content.versionActual) ||
      parseCatalogVersionNumber(data.version) ||
      DEFAULT_CATALOG_VERSION
  );

  const updatedAt =
    (typeof data.updatedAt === 'number' && Number.isFinite(data.updatedAt) && data.updatedAt) ||
    (typeof content.updatedAt === 'number' &&
      Number.isFinite(content.updatedAt) &&
      content.updatedAt) ||
    Date.now();

  const totalWithImages =
    perfiles.filter((p) => Boolean(resolveCatalogItemImageSrc(p))).length +
    herrajes.filter((h) => Boolean(resolveCatalogItemImageSrc(h))).length;

  return {
    versionActual,
    updatedAt: Math.round(updatedAt),
    totalPerfiles: perfiles.length,
    totalHerrajes: herrajes.length,
    totalFormulas: formulas.length,
    totalItems: perfiles.length + herrajes.length,
    totalWithImages,
    imagesOmittedForSizeLimit:
      typeof data.imagesOmittedForSizeLimit === 'number' &&
      Number.isFinite(data.imagesOmittedForSizeLimit)
        ? Math.max(0, Math.round(data.imagesOmittedForSizeLimit))
        : 0,
    perfiles,
    herrajes,
    formulas,
  };
}

/**
 * Merges previously cached local WebP crops into items downloaded from `config/catalogo_master`
 * so that if any inline base64 crop was omitted from the single document for 1 MiB safety,
 * devices that already cached that crop locally retain it seamlessly.
 */
export function preserveCachedImagesOnMasterItems<
  T extends { docId: string; marca?: string; clave?: string; recorteUrl?: string; imageUrl?: string; imagenDataUrl?: string },
>(incoming: T[], cached: T[]): T[] {
  if (!cached || cached.length === 0) return incoming;
  const imgByDocId = new Map<string, string>();
  const imgByKey = new Map<string, string>();
  for (const prev of cached) {
    const img = resolveCatalogItemImageSrc(prev);
    if (!img) continue;
    if (prev.docId) imgByDocId.set(prev.docId, img);
    const k = `${String(prev.marca || '').trim().toLowerCase()}|${String(prev.clave || '').trim().toLowerCase()}`;
    if (k !== '|') imgByKey.set(k, img);
  }
  if (imgByDocId.size === 0 && imgByKey.size === 0) return incoming;

  return incoming.map((item) => {
    if (resolveCatalogItemImageSrc(item)) return item;
    const key = `${String(item.marca || '').trim().toLowerCase()}|${String(item.clave || '').trim().toLowerCase()}`;
    const recovered = imgByDocId.get(item.docId) || imgByKey.get(key);
    if (!recovered) return item;
    return {
      ...item,
      recorteUrl: recovered,
      imageUrl: recovered,
      imagenDataUrl: recovered,
    };
  });
}
