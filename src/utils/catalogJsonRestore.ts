import type {
  CloudCatalogHerrajeDoc,
  CloudCatalogPerfilDoc,
} from './catalogFilterHelpers';
import {
  buildCatalogDocId,
  inferHerrajeCategoriaFromFamilia,
  type ExtractedCatalogItem,
  type HerrajeCategoria,
} from './catalogImporterLogic';
import {
  DEFAULT_CATALOG_VERSION,
  parseCatalogVersionNumber,
  resolveCatalogItemImageSrc,
} from './catalogGlobalLogic';
import {
  normalizeExtractedDiscountRule,
  type DiscountRuleRecord,
} from './discountRulesLogic';

export interface ParsedCatalogJsonBackup {
  ok: true;
  catalogVersion: number;
  perfiles: ExtractedCatalogItem[];
  herrajes: ExtractedCatalogItem[];
  formulas: DiscountRuleRecord[];
  perfilesWithImages: number;
  herrajesWithImages: number;
  summaryText: string;
}

export interface InvalidCatalogJsonBackup {
  ok: false;
  error: string;
}

export type CatalogJsonBackupParseResult =
  | ParsedCatalogJsonBackup
  | InvalidCatalogJsonBackup;

const VALID_HERRAJE_CATS = new Set<HerrajeCategoria>([
  'herrajes',
  'selladores',
  'silicones',
  'viniles',
  'malla_mosquitera',
  'accesorios',
]);

function str(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function optNum(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
    return Math.round(val * 100) / 100;
  }
  if (typeof val === 'string' && val.trim()) {
    const parsed = Number.parseFloat(val.replace(',', '.'));
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.round(parsed * 100) / 100;
    }
  }
  return null;
}

function normalizeBackupPerfil(
  raw: Record<string, unknown>,
  idx: number
): ExtractedCatalogItem | null {
  const clave = str(raw.clave ?? raw.codigo, 80);
  const nombre = str(raw.nombre ?? raw.descripcion, 200);
  if (!clave || !nombre) return null;

  const marca = str(raw.marca, 120) || 'Proveedor';
  const docId = buildCatalogDocId(marca, clave);
  const resolvedImg = resolveCatalogItemImageSrc({
    recorteUrl: typeof raw.recorteUrl === 'string' ? raw.recorteUrl : undefined,
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
    imagenDataUrl: typeof raw.imagenDataUrl === 'string' ? raw.imagenDataUrl : undefined,
  });

  const anchoMm = optNum(raw.anchoMm);
  const altoMm = optNum(raw.altoMm);
  const sourcePage = optNum(raw.sourcePage) ?? 1;

  return {
    tempId: `restore_p_${idx}_${docId}`,
    docId,
    mode: 'perfiles',
    marca,
    clave,
    nombre,
    serie: str(raw.serie, 120) || undefined,
    linea: str(raw.linea, 120) || undefined,
    rolSistema: str(raw.rolSistema, 60) || undefined,
    anchoPulg: str(raw.anchoPulg, 40) || undefined,
    anchoMm,
    altoPulg: str(raw.altoPulg, 40) || undefined,
    altoMm,
    imagenDataUrl: resolvedImg || undefined,
    sourcePage: Math.max(1, Math.round(sourcePage)),
  };
}

function normalizeBackupHerraje(
  raw: Record<string, unknown>,
  idx: number
): ExtractedCatalogItem | null {
  const clave = str(raw.clave ?? raw.codigo, 80);
  const nombre = str(raw.nombre ?? raw.descripcion, 200);
  if (!clave || !nombre) return null;

  const marca = str(raw.marca, 120) || 'Proveedor';
  const docId = buildCatalogDocId(marca, clave);
  const resolvedImg = resolveCatalogItemImageSrc({
    recorteUrl: typeof raw.recorteUrl === 'string' ? raw.recorteUrl : undefined,
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
    imagenDataUrl: typeof raw.imagenDataUrl === 'string' ? raw.imagenDataUrl : undefined,
  });

  const familia = str(raw.familia, 80) || undefined;
  const rawCat = str(raw.categoria, 40) as HerrajeCategoria;
  const categoria: HerrajeCategoria = VALID_HERRAJE_CATS.has(rawCat)
    ? rawCat
    : inferHerrajeCategoriaFromFamilia(familia, nombre);
  const sourcePage = optNum(raw.sourcePage) ?? 1;

  return {
    tempId: `restore_h_${idx}_${docId}`,
    docId,
    mode: 'herrajes',
    marca,
    clave,
    nombre,
    categoria,
    familia,
    presentacion: str(raw.presentacion, 120) || undefined,
    acabadosColores: str(raw.acabadosColores, 200) || undefined,
    aplicacion: str(raw.aplicacion, 240) || undefined,
    imagenDataUrl: resolvedImg || undefined,
    sourcePage: Math.max(1, Math.round(sourcePage)),
  };
}

/**
 * Parses and validates a catalog backup JSON string (either the official backup generated
 * by "Respaldar JSON" or a custom JSON containing `perfiles`, `herrajes`, `formulas`/`reglasDescuento`).
 * Deduplicates entries by deterministic `docId` (`marca_clave`).
 */
export function parseAndValidateCatalogBackupJson(
  rawText: string
): CatalogJsonBackupParseResult {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'El archivo JSON está vacío.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return {
      ok: false,
      error: 'El archivo seleccionado no es un JSON válido. Verifica el archivo de respaldo.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error:
        'Estructura inválida: el respaldo JSON debe ser un objeto con perfiles, herrajes o fórmulas.',
    };
  }

  const root = parsed as Record<string, unknown>;
  const globalObj =
    root.catalogoGlobal && typeof root.catalogoGlobal === 'object' && !Array.isArray(root.catalogoGlobal)
      ? (root.catalogoGlobal as Record<string, unknown>)
      : null;

  const rawPerfiles: Record<string, unknown>[] = [];
  const rawHerrajes: Record<string, unknown>[] = [];
  const rawFormulas: Record<string, unknown>[] = [];

  const pushObjects = (source: unknown, target: Record<string, unknown>[]) => {
    if (!Array.isArray(source)) return;
    for (const entry of source) {
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        target.push(entry as Record<string, unknown>);
      }
    }
  };

  pushObjects(globalObj?.perfiles, rawPerfiles);
  pushObjects(globalObj?.herrajes, rawHerrajes);
  pushObjects(root.perfiles, rawPerfiles);
  pushObjects(root.catalogo_perfiles, rawPerfiles);
  pushObjects(root.herrajes, rawHerrajes);
  pushObjects(root.catalogo_herrajes, rawHerrajes);

  if (Array.isArray(root.items)) {
    for (const entry of root.items) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const obj = entry as Record<string, unknown>;
      if (obj.itemType === 'herraje' || obj.itemMode === 'herrajes') {
        rawHerrajes.push(obj);
      } else {
        rawPerfiles.push(obj);
      }
    }
  }

  pushObjects(root.formulas, rawFormulas);
  pushObjects(root.reglasDescuento, rawFormulas);
  pushObjects(root.reglas_descuento_lineas, rawFormulas);
  pushObjects(root.reglas, rawFormulas);
  pushObjects(globalObj?.formulas, rawFormulas);
  pushObjects(globalObj?.reglasDescuento, rawFormulas);

  // Deduplicate perfiles by docId, preferring entries that include an image crop
  const perfilesMap = new Map<string, ExtractedCatalogItem>();
  rawPerfiles.forEach((raw, idx) => {
    const item = normalizeBackupPerfil(raw, idx);
    if (!item) return;
    const prev = perfilesMap.get(item.docId);
    if (!prev || (!prev.imagenDataUrl && item.imagenDataUrl)) {
      perfilesMap.set(item.docId, prev ? { ...prev, ...item, imagenDataUrl: item.imagenDataUrl || prev.imagenDataUrl } : item);
    }
  });

  // Deduplicate herrajes by docId
  const herrajesMap = new Map<string, ExtractedCatalogItem>();
  rawHerrajes.forEach((raw, idx) => {
    const item = normalizeBackupHerraje(raw, idx);
    if (!item) return;
    const prev = herrajesMap.get(item.docId);
    if (!prev || (!prev.imagenDataUrl && item.imagenDataUrl)) {
      herrajesMap.set(item.docId, prev ? { ...prev, ...item, imagenDataUrl: item.imagenDataUrl || prev.imagenDataUrl } : item);
    }
  });

  // Deduplicate formulas / discount rules by docId
  const formulasMap = new Map<string, DiscountRuleRecord>();
  rawFormulas.forEach((raw, idx) => {
    const rule = normalizeExtractedDiscountRule(raw, {
      marca: str(raw.marca, 120) || undefined,
      defaultLinea: str(raw.linea, 120) || undefined,
      sourcePage: optNum(raw.sourcePage) ?? 1,
      index: idx,
    });
    if (rule) {
      formulasMap.set(rule.docId, rule);
    }
  });

  const perfiles = Array.from(perfilesMap.values());
  const herrajes = Array.from(herrajesMap.values());
  const formulas = Array.from(formulasMap.values());

  if (perfiles.length === 0 && herrajes.length === 0 && formulas.length === 0) {
    return {
      ok: false,
      error:
        'No se encontraron perfiles, herrajes ni fórmulas válidos en este archivo JSON. Asegúrate de seleccionar un respaldo generado desde Aluminero Pro.',
    };
  }

  const catalogVersion =
    parseCatalogVersionNumber(root.catalogVersion ?? root.version) || DEFAULT_CATALOG_VERSION;

  const baseSummary = `Se encontraron ${perfiles.length} perfiles y ${herrajes.length} herrajes en el respaldo`;
  const summaryText =
    formulas.length > 0 ? `${baseSummary} (+ ${formulas.length} fórmulas)` : baseSummary;

  return {
    ok: true,
    catalogVersion,
    perfiles,
    herrajes,
    formulas,
    perfilesWithImages: perfiles.filter((p) => Boolean(p.imagenDataUrl)).length,
    herrajesWithImages: herrajes.filter((h) => Boolean(h.imagenDataUrl)).length,
    summaryText,
  };
}

/**
 * Pure smart-merge helper that merges incoming catalog documents into an existing list
 * by `docId` without duplicating keys or deleting any previously saved items.
 */
export function mergeCatalogDocsById<
  T extends { docId: string; recorteUrl?: string; imageUrl?: string; imagenDataUrl?: string }
>(
  existing: T[],
  incoming: T[]
): { merged: T[]; nuevos: number; actualizados: number } {
  const byId = new Map<string, T>();
  for (const doc of existing || []) {
    if (doc && doc.docId) {
      byId.set(doc.docId, doc);
    }
  }
  let nuevos = 0;
  let actualizados = 0;
  for (const item of incoming || []) {
    if (!item || !item.docId) continue;
    const prev = byId.get(item.docId);
    if (prev) {
      actualizados += 1;
      const keepImg =
        item.recorteUrl ||
        item.imagenDataUrl ||
        item.imageUrl ||
        prev.recorteUrl ||
        prev.imagenDataUrl ||
        prev.imageUrl;
      byId.set(item.docId, {
        ...prev,
        ...item,
        ...(keepImg
          ? {
              recorteUrl: keepImg,
              imageUrl: keepImg,
              imagenDataUrl: keepImg,
            }
          : {}),
      });
    } else {
      nuevos += 1;
      byId.set(item.docId, item);
    }
  }
  return {
    merged: Array.from(byId.values()),
    nuevos,
    actualizados,
  };
}

export function extractedPerfilToCloudDoc(
  item: ExtractedCatalogItem,
  nowMs: number,
  sourceFile?: string
): CloudCatalogPerfilDoc {
  return {
    docId: item.docId,
    marca: item.marca,
    clave: item.clave,
    nombre: item.nombre,
    serie: item.serie,
    linea: item.linea,
    rolSistema: item.rolSistema,
    anchoPulg: item.anchoPulg,
    anchoMm: item.anchoMm ?? null,
    altoPulg: item.altoPulg,
    altoMm: item.altoMm ?? null,
    recorteUrl: item.imagenDataUrl,
    imageUrl: item.imagenDataUrl,
    imagenDataUrl: item.imagenDataUrl,
    sourcePage: item.sourcePage,
    sourceFile: sourceFile || 'respaldo-json',
    updatedAt: nowMs,
  };
}

export function extractedHerrajeToCloudDoc(
  item: ExtractedCatalogItem,
  nowMs: number,
  sourceFile?: string
): CloudCatalogHerrajeDoc {
  return {
    docId: item.docId,
    marca: item.marca,
    clave: item.clave,
    nombre: item.nombre,
    categoria: item.categoria || 'herrajes',
    familia: item.familia,
    presentacion: item.presentacion,
    acabadosColores: item.acabadosColores,
    aplicacion: item.aplicacion,
    recorteUrl: item.imagenDataUrl,
    imageUrl: item.imagenDataUrl,
    imagenDataUrl: item.imagenDataUrl,
    sourcePage: item.sourcePage,
    sourceFile: sourceFile || 'respaldo-json',
    updatedAt: nowMs,
  };
}
