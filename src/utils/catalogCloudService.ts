import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  ensureFirestoreReadAuth,
  handleFirestoreError,
  isFirestorePermissionDeniedError,
  isFirestoreQuotaExceededError,
  OperationType,
  tryAnonymousFallbackAuth,
} from '../firebase';
import {
  clearFirestoreQuotaCircuit,
  getFirestoreQuotaCircuitUntil,
  invalidateSmartCache,
  markFirestoreQuotaExceeded,
  readSmartCache,
  shouldFetchFromFirestore,
  SMART_CACHE_TTL_MS,
  writeSmartCache,
} from './smartFirestoreCache';
import {
  buildCatalogDocId,
  buildCatalogHistoryDocId,
  buildCatalogMergePayload,
  CATALOG_IMPORT_SESSION_KEY,
  clearCatalogImportSession,
  expandPageRangesToSet,
  formatCatalogMedidas,
  isCatalogResidueDoc,
  isExtrusionesMetalicasDoc,
  isFailedZeroPiecesHistoryRecord,
  mergeProcessedPageRanges,
  normalizeExtractedCatalogItem,
  partitionCatalogImportHistory,
  type CatalogImporterMode,
  type CatalogImportHistoryRecord,
  type ExtractedCatalogItem,
} from './catalogImporterLogic';
import {
  formatCatalogCleanupSummary,
  normalizeCatalogBrand,
  planCatalogCollectionCleanup,
  type CloudCatalogHerrajeDoc,
  type CloudCatalogPerfilDoc,
  type RawFirestoreCatalogDoc,
} from './catalogFilterHelpers';
import {
  buildCatalogGlobalItemDocId,
  buildCatalogGlobalItemPayload,
  buildUpdatedOfficialCatalogJsonPayload,
  CATALOG_GLOBAL_COLLECTION,
  CATALOG_GLOBAL_META_DOC_ID,
  computeNextCatalogVersion,
  DEFAULT_CATALOG_VERSION,
  hydrateGlobalCatalogDoc,
  isValidCatalogImageSrc,
  MAX_CATALOG_GLOBAL_IMAGE_CHARS,
  parseCatalogVersionNumber,
  resolveCatalogItemImageSrc,
  type CatalogGlobalItemInput,
} from './catalogGlobalLogic';
import {
  incrementAndSaveCatalogVersion,
  loadGlobalCatalogCache,
  loadGlobalCatalogCacheAsync,
  loadLocalCatalogVersion,
  saveGlobalCatalogCache,
} from './storageHelpers';
import {
  buildDiscountRuleDocId,
  buildDiscountRuleMergePayload,
  DISCOUNT_RULES_UPDATED_EVENT,
  normalizeExtractedDiscountRule,
  setActiveCloudDiscountRules,
  type DiscountRuleRecord,
} from './discountRulesLogic';
import {
  extractedHerrajeToCloudDoc,
  extractedPerfilToCloudDoc,
  mergeCatalogDocsById,
  type ParsedCatalogJsonBackup,
} from './catalogJsonRestore';

export const CATALOG_PERFILES_COLLECTION = 'catalogo_perfiles';
export const CATALOG_HERRAJES_COLLECTION = 'catalogo_herrajes';
export const CATALOG_IMPORT_HISTORY_COLLECTION = 'historial_importaciones_catalogo';
export const DISCOUNT_RULES_COLLECTION = 'reglas_descuento_lineas';
export { CATALOG_GLOBAL_COLLECTION, CATALOG_GLOBAL_META_DOC_ID };

export function getCatalogCollectionName(mode: CatalogImporterMode): string {
  if (mode === 'descuentos') return DISCOUNT_RULES_COLLECTION;
  return mode === 'perfiles' ? CATALOG_PERFILES_COLLECTION : CATALOG_HERRAJES_COLLECTION;
}

function extractTimestampMs(val: unknown, fallback: number = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object') {
    const maybe = val as { toMillis?: () => number; seconds?: number };
    if (typeof maybe.toMillis === 'function') {
      const ms = maybe.toMillis();
      if (Number.isFinite(ms)) return ms;
    }
    if (typeof maybe.seconds === 'number' && Number.isFinite(maybe.seconds)) {
      return Math.round(maybe.seconds * 1000);
    }
  }
  return fallback;
}

async function runFirestoreReadWithFallback<T>(reader: () => Promise<T>): Promise<T> {
  await ensureFirestoreReadAuth();
  try {
    return await reader();
  } catch (err) {
    if (isFirestorePermissionDeniedError(err) && !auth.currentUser) {
      const anonUser = await tryAnonymousFallbackAuth();
      if (anonUser) {
        return await reader();
      }
    }
    throw err;
  }
}

const CLOUD_READ_CACHE_TTL_MS = SMART_CACHE_TTL_MS; // 12 horas
let cachedCloudPerfiles: { data: CloudCatalogPerfilDoc[]; at: number } | null = null;
let cachedCloudHerrajes: { data: CloudCatalogHerrajeDoc[]; at: number } | null = null;
let cachedImportHistory: { data: CatalogImportHistoryRecord[]; at: number } | null = null;
let cachedDiscountRules: { data: DiscountRuleRecord[]; at: number } | null = null;
let inFlightCloudPerfiles: Promise<CloudCatalogPerfilDoc[]> | null = null;
let inFlightCloudHerrajes: Promise<CloudCatalogHerrajeDoc[]> | null = null;
let inFlightImportHistory: Promise<CatalogImportHistoryRecord[]> | null = null;
let inFlightGlobalSnapshot: Promise<GlobalCatalogSnapshot> | null = null;
let inFlightGlobalVersion: Promise<{
  version: number;
  updatedAt: number;
  totalItems: number;
  totalWithImages: number;
  hasCloudMeta: boolean;
}> | null = null;

export function invalidateCloudCatalogReadCache(): void {
  cachedCloudPerfiles = null;
  cachedCloudHerrajes = null;
  cachedImportHistory = null;
  cachedDiscountRules = null;
}

export async function clearSmartCatalogCaches(): Promise<void> {
  invalidateCloudCatalogReadCache();
  await Promise.all([
    invalidateSmartCache('catalogo_perfiles'),
    invalidateSmartCache('catalogo_herrajes'),
    invalidateSmartCache('catalogo_global'),
    invalidateSmartCache('catalogo_global_meta'),
    invalidateSmartCache('historial_importaciones_catalogo'),
    invalidateSmartCache('reglas_descuento_lineas'),
  ]);
}

export async function fetchExistingCatalogIds(
  mode: CatalogImporterMode,
  forceRefresh: boolean = false
): Promise<Set<string>> {
  // Derivar IDs desde el caché inteligente (12h) en lugar de hacer lecturas redundantes de 2,500 docs cada vez
  if (mode === 'perfiles') {
    const docs = await fetchCloudCatalogPerfiles(forceRefresh);
    return new Set(docs.map((d) => d.docId).filter(Boolean));
  }
  if (mode === 'herrajes') {
    const docs = await fetchCloudCatalogHerrajes(forceRefresh);
    return new Set(docs.map((d) => d.docId).filter(Boolean));
  }
  const rules = await fetchActiveDiscountRules(forceRefresh);
  return new Set(rules.map((r) => r.docId).filter(Boolean));
}

/**
 * Fetches all cloud profiles (`catalogo_perfiles`) using smart 12h IndexedDB/localStorage cache first.
 * Only queries Firestore when no local cache exists (or TTL 12h expired) or `forceRefresh === true`.
 */
export async function fetchCloudCatalogPerfiles(
  forceRefresh: boolean = false
): Promise<CloudCatalogPerfilDoc[]> {
  if (
    !forceRefresh &&
    cachedCloudPerfiles &&
    Date.now() - cachedCloudPerfiles.at < CLOUD_READ_CACHE_TTL_MS
  ) {
    return cachedCloudPerfiles.data;
  }

  const persisted = await readSmartCache<CloudCatalogPerfilDoc[]>('catalogo_perfiles');
  const decision = shouldFetchFromFirestore({
    hasCache: Boolean(persisted && Array.isArray(persisted.data)),
    savedAt: persisted?.savedAt ?? 0,
    forceRefresh,
    ttlMs: CLOUD_READ_CACHE_TTL_MS,
    quotaCircuitOpenUntil: getFirestoreQuotaCircuitUntil(),
  });

  if (!decision.shouldFetch) {
    const fallback = persisted?.data || cachedCloudPerfiles?.data || [];
    if (persisted) {
      cachedCloudPerfiles = { data: fallback, at: persisted.savedAt };
    }
    return fallback;
  }

  if (!forceRefresh && inFlightCloudPerfiles) {
    return inFlightCloudPerfiles;
  }
  const task = (async () => {
    try {
      const snap = await runFirestoreReadWithFallback(() =>
        getDocs(query(collection(db, CATALOG_PERFILES_COLLECTION), limit(2500)))
      );
      const results: CloudCatalogPerfilDoc[] = [];
      snap.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        results.push({
          docId: d.id,
          marca: String(data.marca || '').trim(),
          clave: String(data.clave || '').trim(),
          nombre: String(data.nombre || '').trim(),
          serie: typeof data.serie === 'string' ? data.serie : undefined,
          linea: typeof data.linea === 'string' ? data.linea : undefined,
          rolSistema: typeof data.rolSistema === 'string' ? data.rolSistema : undefined,
          anchoPulg: typeof data.anchoPulg === 'string' ? data.anchoPulg : undefined,
          anchoMm: typeof data.anchoMm === 'number' ? data.anchoMm : null,
          altoPulg: typeof data.altoPulg === 'string' ? data.altoPulg : undefined,
          altoMm: typeof data.altoMm === 'number' ? data.altoMm : null,
          recorteUrl: typeof data.recorteUrl === 'string' ? data.recorteUrl : undefined,
          imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
          imagenDataUrl: typeof data.imagenDataUrl === 'string' ? data.imagenDataUrl : undefined,
          sourcePage: typeof data.sourcePage === 'number' ? data.sourcePage : undefined,
          sourceFile: typeof data.sourceFile === 'string' ? data.sourceFile : undefined,
          updatedAt: extractTimestampMs(data.updatedAt) || undefined,
        });
      });
      const now = Date.now();
      cachedCloudPerfiles = { data: results, at: now };
      clearFirestoreQuotaCircuit();
      await writeSmartCache('catalogo_perfiles', results, {
        savedAt: now,
        itemCount: results.length,
        skipLocalStorageData: true,
      });
      return results;
    } catch (err) {
      if (isFirestoreQuotaExceededError(err)) {
        markFirestoreQuotaExceeded();
      } else {
        console.warn('[CatalogCloud] No se pudieron leer perfiles en la nube:', err);
      }
      return persisted?.data || cachedCloudPerfiles?.data || [];
    } finally {
      inFlightCloudPerfiles = null;
    }
  })();
  inFlightCloudPerfiles = task;
  return task;
}

/**
 * Fetches all cloud hardware/insumos (`catalogo_herrajes`) using smart 12h IndexedDB/localStorage cache first.
 */
export async function fetchCloudCatalogHerrajes(
  forceRefresh: boolean = false
): Promise<CloudCatalogHerrajeDoc[]> {
  if (
    !forceRefresh &&
    cachedCloudHerrajes &&
    Date.now() - cachedCloudHerrajes.at < CLOUD_READ_CACHE_TTL_MS
  ) {
    return cachedCloudHerrajes.data;
  }

  const persisted = await readSmartCache<CloudCatalogHerrajeDoc[]>('catalogo_herrajes');
  const decision = shouldFetchFromFirestore({
    hasCache: Boolean(persisted && Array.isArray(persisted.data)),
    savedAt: persisted?.savedAt ?? 0,
    forceRefresh,
    ttlMs: CLOUD_READ_CACHE_TTL_MS,
    quotaCircuitOpenUntil: getFirestoreQuotaCircuitUntil(),
  });

  if (!decision.shouldFetch) {
    const fallback = persisted?.data || cachedCloudHerrajes?.data || [];
    if (persisted) {
      cachedCloudHerrajes = { data: fallback, at: persisted.savedAt };
    }
    return fallback;
  }

  if (!forceRefresh && inFlightCloudHerrajes) {
    return inFlightCloudHerrajes;
  }
  const task = (async () => {
    try {
      const snap = await runFirestoreReadWithFallback(() =>
        getDocs(query(collection(db, CATALOG_HERRAJES_COLLECTION), limit(2500)))
      );
      const results: CloudCatalogHerrajeDoc[] = [];
      snap.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        results.push({
          docId: d.id,
          marca: String(data.marca || '').trim(),
          clave: String(data.clave || '').trim(),
          nombre: String(data.nombre || '').trim(),
          categoria: typeof data.categoria === 'string' ? data.categoria : undefined,
          familia: typeof data.familia === 'string' ? data.familia : undefined,
          presentacion: typeof data.presentacion === 'string' ? data.presentacion : undefined,
          acabadosColores: typeof data.acabadosColores === 'string' ? data.acabadosColores : undefined,
          aplicacion: typeof data.aplicacion === 'string' ? data.aplicacion : undefined,
          recorteUrl: typeof data.recorteUrl === 'string' ? data.recorteUrl : undefined,
          imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
          imagenDataUrl: typeof data.imagenDataUrl === 'string' ? data.imagenDataUrl : undefined,
          sourcePage: typeof data.sourcePage === 'number' ? data.sourcePage : undefined,
          sourceFile: typeof data.sourceFile === 'string' ? data.sourceFile : undefined,
          updatedAt: extractTimestampMs(data.updatedAt) || undefined,
        });
      });
      const now = Date.now();
      cachedCloudHerrajes = { data: results, at: now };
      clearFirestoreQuotaCircuit();
      await writeSmartCache('catalogo_herrajes', results, {
        savedAt: now,
        itemCount: results.length,
        skipLocalStorageData: true,
      });
      return results;
    } catch (err) {
      if (isFirestoreQuotaExceededError(err)) {
        markFirestoreQuotaExceeded();
      } else {
        console.warn('[CatalogCloud] No se pudieron leer herrajes en la nube:', err);
      }
      return persisted?.data || cachedCloudHerrajes?.data || [];
    } finally {
      inFlightCloudHerrajes = null;
    }
  })();
  inFlightCloudHerrajes = task;
  return task;
}

/**
 * Loads existing cloud catalog items (up to 500) into the review table so an
 * administrator can add or fine-tune cropped images for already-imported pieces
 * (e.g. 9073, 9075) and re-save them via merge without creating duplicates.
 */
export async function fetchCatalogItemsForEdit(
  mode: 'perfiles' | 'herrajes'
): Promise<ExtractedCatalogItem[]> {
  const colName = getCatalogCollectionName(mode);
  try {
    const snap = await runFirestoreReadWithFallback(() =>
      getDocs(query(collection(db, colName), limit(500)))
    );
    const rowsWithTs: Array<{ item: ExtractedCatalogItem; ts: number }> = [];
    let idx = 0;
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      const marca = String(data.marca || 'Proveedor').trim();
      const docId = d.id || buildCatalogDocId(marca, String(data.clave || d.id));
      const rawImg =
        (typeof data.imagenDataUrl === 'string' && data.imagenDataUrl.trim()) ||
        (typeof data.recorteUrl === 'string' && data.recorteUrl.trim()) ||
        (typeof data.imageUrl === 'string' && data.imageUrl.trim()) ||
        '';
      const img =
        rawImg && (rawImg.startsWith('data:image/') || rawImg.startsWith('https://'))
          ? rawImg
          : undefined;
      const normalized = normalizeExtractedCatalogItem(data, {
        mode,
        marca,
        pageNumber: Math.max(1, Number(data.sourcePage) || 1),
        index: idx,
        tempId: `cloud_${docId}`,
        imagenDataUrl: img,
      });
      idx += 1;
      if (normalized) {
        rowsWithTs.push({
          ts: extractTimestampMs(data.updatedAt) || extractTimestampMs(data.createdAt),
          item: {
            ...normalized,
            docId,
            medidas:
              normalized.medidas ||
              formatCatalogMedidas({
                anchoPulg: normalized.anchoPulg,
                anchoMm: normalized.anchoMm,
                altoPulg: normalized.altoPulg,
                altoMm: normalized.altoMm,
              }),
          },
        });
      }
    });
    rowsWithTs.sort((a, b) => b.ts - a.ts);
    return rowsWithTs.map((r) => r.item);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colName);
  }
}

/**
 * Automatically purges failed 0-piece import history records (including failed
 * attempts like `catalogo_nacional (1).pdf`) from `historial_importaciones_catalogo`
 * so they never clutter the history or trigger false duplicate alerts.
 */
export async function purgeFailedCatalogImportHistoryRecords(
  records: CatalogImportHistoryRecord[]
): Promise<{
  validRecords: CatalogImportHistoryRecord[];
  purgedRecords: CatalogImportHistoryRecord[];
}> {
  const { valid, failed } = partitionCatalogImportHistory(records);
  if (failed.length === 0) {
    return { validRecords: valid, purgedRecords: [] };
  }

  const purgedRecords: CatalogImportHistoryRecord[] = [];
  await Promise.allSettled(
    failed.map(async (rec) => {
      try {
        await deleteDoc(doc(db, CATALOG_IMPORT_HISTORY_COLLECTION, rec.id));
        purgedRecords.push(rec);
      } catch (err) {
        console.warn(
          `[CatalogHistory] No se pudo auto-eliminar registro fallido "${rec.fileName}" (${rec.id}):`,
          err
        );
      }
    })
  );

  return { validRecords: valid, purgedRecords };
}

export async function fetchCatalogImportHistory(
  forceRefresh: boolean = false
): Promise<CatalogImportHistoryRecord[]> {
  if (
    !forceRefresh &&
    cachedImportHistory &&
    Date.now() - cachedImportHistory.at < CLOUD_READ_CACHE_TTL_MS
  ) {
    return cachedImportHistory.data;
  }

  const persisted = await readSmartCache<CatalogImportHistoryRecord[]>(
    'historial_importaciones_catalogo'
  );
  const decision = shouldFetchFromFirestore({
    hasCache: Boolean(persisted && Array.isArray(persisted.data)),
    savedAt: persisted?.savedAt ?? 0,
    forceRefresh,
    ttlMs: CLOUD_READ_CACHE_TTL_MS,
    quotaCircuitOpenUntil: getFirestoreQuotaCircuitUntil(),
  });

  if (!decision.shouldFetch) {
    const fallback = persisted?.data || cachedImportHistory?.data || [];
    if (persisted) {
      cachedImportHistory = { data: fallback, at: persisted.savedAt };
    }
    return fallback;
  }

  if (!forceRefresh && inFlightImportHistory) {
    return inFlightImportHistory;
  }

  const task = (async () => {
    try {
      // Query without orderBy so older or partially-indexed docs without uploadedAt
      // are never silently excluded by Firestore; sort in JS descending by timestamp.
      const snap = await runFirestoreReadWithFallback(() =>
        getDocs(query(collection(db, CATALOG_IMPORT_HISTORY_COLLECTION), limit(200)))
      );
      const records: CatalogImportHistoryRecord[] = [];
      snap.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        const rawMode = String(data.mode || 'perfiles');
        const mode: CatalogImporterMode =
          rawMode === 'herrajes'
            ? 'herrajes'
            : rawMode === 'descuentos'
              ? 'descuentos'
              : 'perfiles';
        const processedPageRanges = Array.isArray(data.processedPageRanges)
          ? data.processedPageRanges
              .map((entry) => String(entry || '').trim())
              .filter((entry) => entry.length > 0 && entry.length <= 32)
              .slice(0, 250)
          : undefined;
        const processedPagesCount =
          typeof data.processedPagesCount === 'number' && Number.isFinite(data.processedPagesCount)
            ? Math.max(0, Math.round(data.processedPagesCount))
            : processedPageRanges
              ? expandPageRangesToSet(processedPageRanges, Number(data.totalPages) || 5000).size
              : undefined;
        const lastProcessedPage =
          typeof data.lastProcessedPage === 'number' && Number.isFinite(data.lastProcessedPage)
            ? Math.max(0, Math.round(data.lastProcessedPage))
            : undefined;
        const uploadedAt =
          extractTimestampMs(data.uploadedAt) || extractTimestampMs(data.updatedAt) || Date.now();
        const updatedAt = extractTimestampMs(data.updatedAt) || undefined;
        records.push({
          id: d.id,
          fileName: String(data.fileName || d.id),
          fileSizeBytes: Number(data.fileSizeBytes) || 0,
          totalPages: Number(data.totalPages) || 1,
          fileFingerprint: String(data.fileFingerprint || ''),
          marca: String(data.marca || ''),
          mode,
          piezasRegistradas: Number(data.piezasRegistradas) || 0,
          nuevosCount: Number(data.nuevosCount) || 0,
          actualizadosCount: Number(data.actualizadosCount) || 0,
          processedPageRanges,
          processedPagesCount,
          lastProcessedPage,
          uploadedAt,
          updatedAt,
          uploadedByUid: typeof data.uploadedByUid === 'string' ? data.uploadedByUid : undefined,
          uploadedByEmail: typeof data.uploadedByEmail === 'string' ? data.uploadedByEmail : undefined,
        });
      });

      // Preserve all existing Firestore import records intact (never auto-delete on read)
      records.sort((a, b) => (b.updatedAt || b.uploadedAt || 0) - (a.updatedAt || a.uploadedAt || 0));
      const now = Date.now();
      cachedImportHistory = { data: records, at: now };
      clearFirestoreQuotaCircuit();
      await writeSmartCache('historial_importaciones_catalogo', records, {
        savedAt: now,
        itemCount: records.length,
      });
      return records;
    } catch (err) {
      if (isFirestoreQuotaExceededError(err)) {
        markFirestoreQuotaExceeded();
        const fallback = persisted?.data || cachedImportHistory?.data || [];
        if (fallback.length > 0) {
          return fallback;
        }
        throw err;
      }
      if (persisted?.data && persisted.data.length > 0) {
        return persisted.data;
      }
      handleFirestoreError(err, OperationType.LIST, CATALOG_IMPORT_HISTORY_COLLECTION);
    } finally {
      inFlightImportHistory = null;
    }
  })();

  inFlightImportHistory = task;
  return task;
}

/**
 * Strictly merges catalog items one-by-one using deterministic ID `marca_clave`
 * and `setDoc(..., { merge: true })`. NEVER deletes or overwrites the collection,
 * and preserves any existing custom price/margin fields on existing docs.
 */
export async function saveCatalogItemsMerge(params: {
  mode: 'perfiles' | 'herrajes';
  items: ExtractedCatalogItem[];
  existingIds: Set<string>;
  sourceFileName?: string;
  onProgress?: (saved: number, total: number) => void;
}): Promise<{ nuevos: number; actualizados: number; totalSaved: number }> {
  const { mode, items, existingIds, sourceFileName, onProgress } = params;
  const colName = getCatalogCollectionName(mode);
  const now = Date.now();

  const dedup = new Map<string, ExtractedCatalogItem>();
  for (const it of items) {
    const clave = String(it.clave || '').trim();
    const nombre = String(it.nombre || '').trim();
    if (!clave || !nombre) continue;
    const docId = buildCatalogDocId(it.marca, clave);
    dedup.set(docId, { ...it, docId });
  }

  const list = Array.from(dedup.values());
  let nuevos = 0;
  let actualizados = 0;
  let saved = 0;

  for (const item of list) {
    const docId = item.docId;
    const isExisting = existingIds.has(docId);
    const payload = buildCatalogMergePayload(item, now, sourceFileName);
    if (!isExisting) {
      payload.createdAt = now;
    }

    try {
      await setDoc(doc(db, colName, docId), payload, { merge: true });
      if (isExisting) actualizados += 1;
      else nuevos += 1;
      saved += 1;
      onProgress?.(saved, list.length);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${colName}/${docId}`);
    }
  }

  if (saved > 0) {
    // Actualizar caché inteligente local al guardar un nuevo catálogo/perfil en el panel admin
    try {
      if (mode === 'perfiles') {
        const prev = (await readSmartCache<CloudCatalogPerfilDoc[]>('catalogo_perfiles'))?.data || cachedCloudPerfiles?.data || [];
        const byId = new Map<string, CloudCatalogPerfilDoc>(prev.map((p) => [p.docId, p]));
        for (const item of list) {
          const prevDoc = byId.get(item.docId);
          byId.set(item.docId, {
            ...prevDoc,
            docId: item.docId,
            marca: item.marca || prevDoc?.marca || '',
            clave: item.clave || prevDoc?.clave || '',
            nombre: item.nombre || prevDoc?.nombre || '',
            serie: item.serie ?? prevDoc?.serie,
            linea: item.linea ?? prevDoc?.linea,
            rolSistema: item.rolSistema ?? prevDoc?.rolSistema,
            anchoPulg: item.anchoPulg ?? prevDoc?.anchoPulg,
            anchoMm: item.anchoMm ?? prevDoc?.anchoMm ?? null,
            altoPulg: item.altoPulg ?? prevDoc?.altoPulg,
            altoMm: item.altoMm ?? prevDoc?.altoMm ?? null,
            imagenDataUrl: item.imagenDataUrl ?? prevDoc?.imagenDataUrl,
            recorteUrl: item.imagenDataUrl ?? prevDoc?.recorteUrl,
            sourcePage: item.sourcePage ?? prevDoc?.sourcePage,
            sourceFile: sourceFileName ?? prevDoc?.sourceFile,
            updatedAt: now,
          });
        }
        const merged = Array.from(byId.values());
        cachedCloudPerfiles = { data: merged, at: now };
        await writeSmartCache('catalogo_perfiles', merged, {
          savedAt: now,
          itemCount: merged.length,
          skipLocalStorageData: true,
        });
      } else {
        const prev = (await readSmartCache<CloudCatalogHerrajeDoc[]>('catalogo_herrajes'))?.data || cachedCloudHerrajes?.data || [];
        const byId = new Map<string, CloudCatalogHerrajeDoc>(prev.map((h) => [h.docId, h]));
        for (const item of list) {
          const prevDoc = byId.get(item.docId);
          byId.set(item.docId, {
            ...prevDoc,
            docId: item.docId,
            marca: item.marca || prevDoc?.marca || '',
            clave: item.clave || prevDoc?.clave || '',
            nombre: item.nombre || prevDoc?.nombre || '',
            categoria: item.categoria ?? prevDoc?.categoria,
            familia: item.familia ?? prevDoc?.familia,
            presentacion: item.presentacion ?? prevDoc?.presentacion,
            acabadosColores: item.acabadosColores ?? prevDoc?.acabadosColores,
            aplicacion: item.aplicacion ?? prevDoc?.aplicacion,
            imagenDataUrl: item.imagenDataUrl ?? prevDoc?.imagenDataUrl,
            recorteUrl: item.imagenDataUrl ?? prevDoc?.recorteUrl,
            sourcePage: item.sourcePage ?? prevDoc?.sourcePage,
            sourceFile: sourceFileName ?? prevDoc?.sourceFile,
            updatedAt: now,
          });
        }
        const merged = Array.from(byId.values());
        cachedCloudHerrajes = { data: merged, at: now };
        await writeSmartCache('catalogo_herrajes', merged, {
          savedAt: now,
          itemCount: merged.length,
          skipLocalStorageData: true,
        });
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('aluminero:cloud-catalog-updated', {
            detail: { fromLocalCacheUpdate: true, mode, totalSaved: saved },
          })
        );
      }
    } catch {
      // Non-blocking cache update
    }

    // Automatically increment global catalog version (`versionActual + 1`) whenever catalog items are saved
    void bumpGlobalCatalogVersion().catch(() => {
      // Non-blocking if meta doc cannot be bumped during partial save
    });
  }

  return { nuevos, actualizados, totalSaved: saved };
}

export async function recordCatalogImportHistory(
  record: Omit<CatalogImportHistoryRecord, 'id' | 'uploadedByUid' | 'uploadedByEmail'>
): Promise<CatalogImportHistoryRecord | null> {
  if (isFailedZeroPiecesHistoryRecord(record)) {
    return null;
  }

  const now = record.uploadedAt || Date.now();
  const id = `imp_${now}_${Math.random().toString(36).slice(2, 8)}`;
  const currentUser = auth.currentUser;
  const mode: CatalogImporterMode =
    record.mode === 'herrajes'
      ? 'herrajes'
      : record.mode === 'descuentos'
        ? 'descuentos'
        : 'perfiles';
  const totalPages = Math.max(1, Math.min(5000, Math.round(Number(record.totalPages) || 1)));
  const cleanRanges = Array.isArray(record.processedPageRanges)
    ? record.processedPageRanges
        .map((r) => String(r || '').trim())
        .filter((r) => r.length > 0 && r.length <= 32)
        .slice(0, 250)
    : undefined;
  const processedPagesCount =
    cleanRanges && cleanRanges.length > 0
      ? expandPageRangesToSet(cleanRanges, totalPages).size
      : typeof record.processedPagesCount === 'number'
        ? Math.max(0, Math.min(totalPages, Math.round(record.processedPagesCount)))
        : undefined;
  const lastProcessedPage =
    typeof record.lastProcessedPage === 'number' && record.lastProcessedPage >= 0
      ? Math.min(totalPages, Math.round(record.lastProcessedPage))
      : undefined;

  const payload: CatalogImportHistoryRecord = {
    id,
    fileName: String(record.fileName || 'catalogo.pdf').slice(0, 200),
    fileSizeBytes: Math.max(0, Math.round(Number(record.fileSizeBytes) || 0)),
    totalPages,
    fileFingerprint: String(record.fileFingerprint || '').slice(0, 200),
    marca: String(record.marca || 'Proveedor').slice(0, 120),
    mode,
    piezasRegistradas: Math.max(0, Math.round(Number(record.piezasRegistradas) || 0)),
    nuevosCount: Math.max(0, Math.round(Number(record.nuevosCount) || 0)),
    actualizadosCount: Math.max(0, Math.round(Number(record.actualizadosCount) || 0)),
    ...(cleanRanges ? { processedPageRanges: cleanRanges } : {}),
    ...(typeof processedPagesCount === 'number' ? { processedPagesCount } : {}),
    ...(typeof lastProcessedPage === 'number' ? { lastProcessedPage } : {}),
    uploadedAt: now,
    updatedAt: record.updatedAt || now,
    ...(currentUser?.uid ? { uploadedByUid: currentUser.uid } : {}),
    ...(currentUser?.email ? { uploadedByEmail: currentUser.email } : {}),
  };

  try {
    await setDoc(doc(db, CATALOG_IMPORT_HISTORY_COLLECTION, id), payload);
    const prev =
      (await readSmartCache<CatalogImportHistoryRecord[]>('historial_importaciones_catalogo'))
        ?.data ||
      cachedImportHistory?.data ||
      [];
    const next = [payload, ...prev.filter((r) => r.id !== payload.id)].sort(
      (a, b) => (b.updatedAt || b.uploadedAt || 0) - (a.updatedAt || a.uploadedAt || 0)
    );
    cachedImportHistory = { data: next, at: Date.now() };
    await writeSmartCache('historial_importaciones_catalogo', next, {
      savedAt: Date.now(),
      itemCount: next.length,
    });
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${CATALOG_IMPORT_HISTORY_COLLECTION}/${id}`);
  }
}

/**
 * Upserts a deterministic `historial_importaciones_catalogo` progress record for
 * multi-day PDF imports (e.g. 316-page Herralum catalog), merging newly processed
 * pages into `processedPageRanges` via `setDoc(..., { merge: true })`.
 */
export async function upsertCatalogImportHistoryProgress(params: {
  existingHistory: CatalogImportHistoryRecord[];
  fileName: string;
  fileSizeBytes: number;
  totalPages: number;
  fileFingerprint: string;
  marca: string;
  mode: CatalogImporterMode;
  newlyProcessedPages: number[];
  deltaPiezas?: number;
  deltaNuevos?: number;
  deltaActualizados?: number;
}): Promise<CatalogImportHistoryRecord | null> {
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }
  const totalPages = Math.max(1, Math.min(5000, Math.round(Number(params.totalPages) || 1)));
  const cleanNewPages = params.newlyProcessedPages.filter(
    (p) => Number.isInteger(p) && p >= 1 && p <= totalPages
  );
  const deltaPiezas = Math.max(0, Math.round(Number(params.deltaPiezas) || 0));
  const deltaNuevos = Math.max(0, Math.round(Number(params.deltaNuevos) || 0));
  const deltaActualizados = Math.max(0, Math.round(Number(params.deltaActualizados) || 0));

  if (cleanNewPages.length === 0 && deltaPiezas === 0) {
    return null;
  }

  const deterministicId = buildCatalogHistoryDocId(params.fileFingerprint, params.mode);
  const existingDoc =
    params.existingHistory.find((r) => r.id === deterministicId) ||
    params.existingHistory.find(
      (r) =>
        r.mode === params.mode &&
        ((params.fileFingerprint && r.fileFingerprint === params.fileFingerprint) ||
          (r.fileName.toLowerCase() === params.fileName.toLowerCase() &&
            r.fileSizeBytes === params.fileSizeBytes &&
            r.totalPages === totalPages))
    );

  const docId = existingDoc?.id || deterministicId;
  const merged = mergeProcessedPageRanges(
    existingDoc?.processedPageRanges || [],
    cleanNewPages,
    totalPages
  );
  const lastProcessedPage = Math.max(
    existingDoc?.lastProcessedPage || 0,
    merged.lastProcessedPage
  );
  const now = Date.now();
  const currentUser = auth.currentUser;

  const payload: CatalogImportHistoryRecord = {
    id: docId,
    fileName: String(params.fileName || existingDoc?.fileName || 'catalogo.pdf').slice(0, 200),
    fileSizeBytes: Math.max(
      0,
      Math.round(Number(params.fileSizeBytes || existingDoc?.fileSizeBytes) || 0)
    ),
    totalPages,
    fileFingerprint: String(params.fileFingerprint || existingDoc?.fileFingerprint || 'fp_unknown').slice(
      0,
      200
    ),
    marca: String(params.marca || existingDoc?.marca || 'Proveedor').slice(0, 120),
    mode: params.mode,
    piezasRegistradas: Math.max(0, (existingDoc?.piezasRegistradas || 0) + deltaPiezas),
    nuevosCount: Math.max(0, (existingDoc?.nuevosCount || 0) + deltaNuevos),
    actualizadosCount: Math.max(0, (existingDoc?.actualizadosCount || 0) + deltaActualizados),
    processedPageRanges: merged.ranges,
    processedPagesCount: merged.count,
    lastProcessedPage,
    uploadedAt: existingDoc?.uploadedAt || now,
    updatedAt: now,
    ...(currentUser?.uid ? { uploadedByUid: currentUser.uid } : {}),
    ...(currentUser?.email ? { uploadedByEmail: currentUser.email } : {}),
  };

  try {
    await setDoc(doc(db, CATALOG_IMPORT_HISTORY_COLLECTION, docId), payload, { merge: true });
    const prev =
      (await readSmartCache<CatalogImportHistoryRecord[]>('historial_importaciones_catalogo'))
        ?.data ||
      cachedImportHistory?.data ||
      params.existingHistory ||
      [];
    const next = [payload, ...prev.filter((r) => r.id !== payload.id)].sort(
      (a, b) => (b.updatedAt || b.uploadedAt || 0) - (a.updatedAt || a.uploadedAt || 0)
    );
    cachedImportHistory = { data: next, at: Date.now() };
    await writeSmartCache('historial_importaciones_catalogo', next, {
      savedAt: Date.now(),
      itemCount: next.length,
    });
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${CATALOG_IMPORT_HISTORY_COLLECTION}/${docId}`);
  }
}

export async function deleteCatalogImportHistoryRecord(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, CATALOG_IMPORT_HISTORY_COLLECTION, id));
    const prev =
      (await readSmartCache<CatalogImportHistoryRecord[]>('historial_importaciones_catalogo'))
        ?.data ||
      cachedImportHistory?.data ||
      [];
    const next = prev.filter((r) => r.id !== id);
    cachedImportHistory = { data: next, at: Date.now() };
    await writeSmartCache('historial_importaciones_catalogo', next, {
      savedAt: Date.now(),
      itemCount: next.length,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${CATALOG_IMPORT_HISTORY_COLLECTION}/${id}`);
  }
}

export interface CatalogResidueCleanupReport {
  perfilesEliminados: number;
  herrajesEliminados: number;
  historialEliminado: number;
  borradorLocalLimpiado: boolean;
  piezasValidasConservadas: number;
}

/**
 * Selective cleanup tool ("🧹 Limpiar residuos del catálogo"):
 * Deletes ONLY:
 * - Incomplete docs in `catalogo_perfiles` / `catalogo_herrajes` missing image (`Sin img`),
 *   missing name, or with misspelled brand (`extrucciones-metalicas`).
 * - Interrupted import drafts in `localStorage`.
 * - Failed history records in `historial_importaciones_catalogo` with 0 pieces.
 * NEVER touches valid catalog items or real users.
 */
export async function cleanupCatalogResidues(): Promise<CatalogResidueCleanupReport> {
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }

  let perfilesEliminados = 0;
  let herrajesEliminados = 0;
  let historialEliminado = 0;
  let piezasValidasConservadas = 0;

  // 1. Clean temporary interrupted import draft in localStorage
  let borradorLocalLimpiado = false;
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(CATALOG_IMPORT_SESSION_KEY)) {
      clearCatalogImportSession();
      borradorLocalLimpiado = true;
    }
  } catch {
    // ignore storage errors
  }

  // 2. Scan catalogo_perfiles
  try {
    const snap = await getDocs(query(collection(db, CATALOG_PERFILES_COLLECTION), limit(2500)));
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      const check = isCatalogResidueDoc({
        docId: d.id,
        marca: data.marca,
        clave: data.clave,
        nombre: data.nombre,
        imagenDataUrl: data.imagenDataUrl,
      });
      if (check.isResidue) {
        await deleteDoc(doc(db, CATALOG_PERFILES_COLLECTION, d.id));
        perfilesEliminados += 1;
      } else {
        piezasValidasConservadas += 1;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, CATALOG_PERFILES_COLLECTION);
  }

  // 3. Scan catalogo_herrajes
  try {
    const snap = await getDocs(query(collection(db, CATALOG_HERRAJES_COLLECTION), limit(2500)));
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      const check = isCatalogResidueDoc({
        docId: d.id,
        marca: data.marca,
        clave: data.clave,
        nombre: data.nombre,
        imagenDataUrl: data.imagenDataUrl,
      });
      if (check.isResidue) {
        await deleteDoc(doc(db, CATALOG_HERRAJES_COLLECTION, d.id));
        herrajesEliminados += 1;
      } else {
        piezasValidasConservadas += 1;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, CATALOG_HERRAJES_COLLECTION);
  }

  // 4. Clean 0-piece failed history records
  try {
    const snap = await getDocs(query(collection(db, CATALOG_IMPORT_HISTORY_COLLECTION), limit(500)));
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      if (
        isFailedZeroPiecesHistoryRecord({
          piezasRegistradas: Number(data.piezasRegistradas) || 0,
          processedPageRanges: Array.isArray(data.processedPageRanges)
            ? (data.processedPageRanges as string[])
            : undefined,
          processedPagesCount:
            typeof data.processedPagesCount === 'number' ? data.processedPagesCount : undefined,
        })
      ) {
        await deleteDoc(doc(db, CATALOG_IMPORT_HISTORY_COLLECTION, d.id));
        historialEliminado += 1;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, CATALOG_IMPORT_HISTORY_COLLECTION);
  }

  if (perfilesEliminados > 0 || herrajesEliminados > 0 || historialEliminado > 0) {
    await clearSmartCatalogCaches();
  }

  return {
    perfilesEliminados,
    herrajesEliminados,
    historialEliminado,
    borradorLocalLimpiado,
    piezasValidasConservadas,
  };
}

/**
 * Bulk tags all `catalogo_perfiles` documents belonging to Extrusiones Metálicas
 * with `linea: "Línea Nacional"` using `{ merge: true }`, preserving `serie`,
 * `clave`, `nombre`, dimensions, prices, and cropped images completely intact.
 */
export async function bulkTagExtrusionesAsLineaNacional(
  onProgress?: (updated: number, total: number) => void
): Promise<{ updated: number; alreadyTagged: number; totalMatched: number }> {
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }

  try {
    const snap = await getDocs(query(collection(db, CATALOG_PERFILES_COLLECTION), limit(2500)));
    const matchingDocs = snap.docs.filter((d) => {
      const data = d.data() as Record<string, unknown>;
      return isExtrusionesMetalicasDoc({ docId: d.id, marca: data.marca });
    });

    const now = Date.now();
    let updated = 0;
    let alreadyTagged = 0;

    for (let i = 0; i < matchingDocs.length; i++) {
      const d = matchingDocs[i];
      const data = d.data() as Record<string, unknown>;
      if (String(data.linea || '').trim() === 'Línea Nacional') {
        alreadyTagged += 1;
        onProgress?.(updated + alreadyTagged, matchingDocs.length);
        continue;
      }
      // Preserve docId & required schema fields via merge: true without touching serie/clave/nombre/medidas/imagenDataUrl
      await setDoc(
        doc(db, CATALOG_PERFILES_COLLECTION, d.id),
        {
          docId: d.id,
          linea: 'Línea Nacional',
          updatedAt: now,
        },
        { merge: true }
      );
      updated += 1;
      onProgress?.(updated + alreadyTagged, matchingDocs.length);
    }

    if (updated > 0) {
      await clearSmartCatalogCaches();
    }

    return {
      updated,
      alreadyTagged,
      totalMatched: matchingDocs.length,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, CATALOG_PERFILES_COLLECTION);
  }
}

export interface OrganizeCleanCatalogsReport {
  duplicadosEliminados: number;
  marcasUnificadas: number;
  perfilesAnalizados: number;
  herrajesAnalizados: number;
  actualizados: number;
  summary: string;
}

/**
 * One-click Admin tool ("✨ Ordenar y Depurar Catálogos"):
 * Scans `catalogo_perfiles` and `catalogo_herrajes`, normalizes brand names
 * (`Extrusiones Metálicas`, `Herralum`, `Indalum`, `Cuprum`, etc.), deduplicates
 * records sharing `marca + clave` keeping the most complete version (cropped image
 * + dimensions/medidas), backfills missing fields, and deletes duplicate copies.
 */
export async function organizeAndCleanCloudCatalogs(
  onProgress?: (progress: { stage: string; done: number; total: number }) => void
): Promise<OrganizeCleanCatalogsReport> {
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }

  onProgress?.({ stage: 'Leyendo catálogos en Firestore...', done: 0, total: 1 });

  let perfilesDocs: RawFirestoreCatalogDoc[] = [];
  let herrajesDocs: RawFirestoreCatalogDoc[] = [];

  try {
    const snap = await getDocs(query(collection(db, CATALOG_PERFILES_COLLECTION), limit(2500)));
    perfilesDocs = snap.docs.map((d) => ({
      docId: d.id,
      data: d.data() as Record<string, unknown>,
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, CATALOG_PERFILES_COLLECTION);
  }

  try {
    const snap = await getDocs(query(collection(db, CATALOG_HERRAJES_COLLECTION), limit(2500)));
    herrajesDocs = snap.docs.map((d) => ({
      docId: d.id,
      data: d.data() as Record<string, unknown>,
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, CATALOG_HERRAJES_COLLECTION);
  }

  const now = Date.now();
  const perfilesPlan = planCatalogCollectionCleanup({
    docs: perfilesDocs,
    collectionType: 'perfiles',
    nowMs: now,
  });
  const herrajesPlan = planCatalogCollectionCleanup({
    docs: herrajesDocs,
    collectionType: 'herrajes',
    nowMs: now,
  });

  const totalOps =
    perfilesPlan.updates.length +
    perfilesPlan.deletes.length +
    herrajesPlan.updates.length +
    herrajesPlan.deletes.length;
  let completedOps = 0;

  // 1. Apply winner updates in catalogo_perfiles
  for (const op of perfilesPlan.updates) {
    try {
      await setDoc(doc(db, CATALOG_PERFILES_COLLECTION, op.docId), op.payload, { merge: true });
      completedOps += 1;
      onProgress?.({
        stage: 'Normalizando marcas de perfiles...',
        done: completedOps,
        total: Math.max(1, totalOps),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${CATALOG_PERFILES_COLLECTION}/${op.docId}`);
    }
  }

  // 2. Delete duplicate copies in catalogo_perfiles
  for (const delId of perfilesPlan.deletes) {
    try {
      await deleteDoc(doc(db, CATALOG_PERFILES_COLLECTION, delId));
      completedOps += 1;
      onProgress?.({
        stage: 'Eliminando perfiles duplicados...',
        done: completedOps,
        total: Math.max(1, totalOps),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${CATALOG_PERFILES_COLLECTION}/${delId}`);
    }
  }

  // 3. Apply winner updates in catalogo_herrajes
  for (const op of herrajesPlan.updates) {
    try {
      await setDoc(doc(db, CATALOG_HERRAJES_COLLECTION, op.docId), op.payload, { merge: true });
      completedOps += 1;
      onProgress?.({
        stage: 'Normalizando marcas de herrajes...',
        done: completedOps,
        total: Math.max(1, totalOps),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${CATALOG_HERRAJES_COLLECTION}/${op.docId}`);
    }
  }

  // 4. Delete duplicate copies in catalogo_herrajes
  for (const delId of herrajesPlan.deletes) {
    try {
      await deleteDoc(doc(db, CATALOG_HERRAJES_COLLECTION, delId));
      completedOps += 1;
      onProgress?.({
        stage: 'Eliminando herrajes duplicados...',
        done: completedOps,
        total: Math.max(1, totalOps),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${CATALOG_HERRAJES_COLLECTION}/${delId}`);
    }
  }

  const duplicadosEliminados =
    perfilesPlan.duplicadosEliminados + herrajesPlan.duplicadosEliminados;
  const marcasUnificadas = perfilesPlan.marcasUnificadas + herrajesPlan.marcasUnificadas;
  const actualizados = perfilesPlan.updates.length + herrajesPlan.updates.length;

  if (actualizados > 0 || duplicadosEliminados > 0) {
    await clearSmartCatalogCaches();
    void bumpGlobalCatalogVersion().catch(() => {
      // Non-blocking if meta doc cannot be bumped
    });
  }

  return {
    duplicadosEliminados,
    marcasUnificadas,
    perfilesAnalizados: perfilesDocs.length,
    herrajesAnalizados: herrajesDocs.length,
    actualizados,
    summary: formatCatalogCleanupSummary({ duplicadosEliminados, marcasUnificadas }),
  };
}

/**
 * Fetches active discount rules from `reglas_descuento_lineas` using 12h smart local cache first.
 */
export async function fetchActiveDiscountRules(
  forceRefresh: boolean = false
): Promise<DiscountRuleRecord[]> {
  if (
    !forceRefresh &&
    cachedDiscountRules &&
    Date.now() - cachedDiscountRules.at < CLOUD_READ_CACHE_TTL_MS
  ) {
    return cachedDiscountRules.data;
  }

  const persisted = await readSmartCache<DiscountRuleRecord[]>('reglas_descuento_lineas');
  const decision = shouldFetchFromFirestore({
    hasCache: Boolean(persisted && Array.isArray(persisted.data)),
    savedAt: persisted?.savedAt ?? 0,
    forceRefresh,
    ttlMs: CLOUD_READ_CACHE_TTL_MS,
    quotaCircuitOpenUntil: getFirestoreQuotaCircuitUntil(),
  });

  if (!decision.shouldFetch) {
    const fallback = persisted?.data || cachedDiscountRules?.data || [];
    if (persisted) {
      cachedDiscountRules = { data: fallback, at: persisted.savedAt };
    }
    return fallback;
  }

  await ensureFirestoreReadAuth();
  try {
    const snap = await getDocs(query(collection(db, DISCOUNT_RULES_COLLECTION), limit(500)));
    const rules: DiscountRuleRecord[] = [];
    let idx = 0;
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      const normalized = normalizeExtractedDiscountRule(data, {
        tempId: `cloud_rule_${d.id}`,
        index: idx,
      });
      idx += 1;
      if (normalized && normalized.activo !== false) {
        rules.push({
          ...normalized,
          docId: d.id,
          createdAt: typeof data.createdAt === 'number' ? data.createdAt : undefined,
          updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
        });
      }
    });
    const now = Date.now();
    cachedDiscountRules = { data: rules, at: now };
    clearFirestoreQuotaCircuit();
    await writeSmartCache('reglas_descuento_lineas', rules, {
      savedAt: now,
      itemCount: rules.length,
    });
    return rules;
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
    } else {
      console.warn('[DiscountRules] No se pudieron leer reglas_descuento_lineas:', err);
    }
    return persisted?.data || cachedDiscountRules?.data || [];
  }
}

export async function fetchAllDiscountRulesForAdmin(
  forceRefresh: boolean = false
): Promise<DiscountRuleRecord[]> {
  if (!forceRefresh) {
    const persisted = await readSmartCache<DiscountRuleRecord[]>('reglas_descuento_lineas');
    const decision = shouldFetchFromFirestore({
      hasCache: Boolean(persisted && Array.isArray(persisted.data)),
      savedAt: persisted?.savedAt ?? 0,
      forceRefresh,
      ttlMs: CLOUD_READ_CACHE_TTL_MS,
      quotaCircuitOpenUntil: getFirestoreQuotaCircuitUntil(),
    });
    if (!decision.shouldFetch && persisted?.data) {
      return persisted.data;
    }
  }
  await ensureFirestoreReadAuth();
  try {
    const snap = await getDocs(query(collection(db, DISCOUNT_RULES_COLLECTION), limit(500)));
    const rules: DiscountRuleRecord[] = [];
    let idx = 0;
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      const normalized = normalizeExtractedDiscountRule(data, {
        tempId: `cloud_rule_${d.id}`,
        index: idx,
      });
      idx += 1;
      if (normalized) {
        rules.push({
          ...normalized,
          docId: d.id,
          createdAt: typeof data.createdAt === 'number' ? data.createdAt : undefined,
          updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
        });
      }
    });
    const now = Date.now();
    cachedDiscountRules = { data: rules.filter((r) => r.activo !== false), at: now };
    await writeSmartCache('reglas_descuento_lineas', rules, {
      savedAt: now,
      itemCount: rules.length,
    });
    return rules;
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
      const persisted = await readSmartCache<DiscountRuleRecord[]>('reglas_descuento_lineas');
      if (persisted?.data) return persisted.data;
    }
    handleFirestoreError(err, OperationType.LIST, DISCOUNT_RULES_COLLECTION);
  }
}

/**
 * Saves Mode C discount rules into Firestore `reglas_descuento_lineas` using
 * deterministic ID `linea_tipoAbertura_perfil` and `{ merge: true }`.
 */
export async function saveDiscountRulesMerge(params: {
  rules: DiscountRuleRecord[];
  existingIds: Set<string>;
  sourceFileName?: string;
  onProgress?: (saved: number, total: number) => void;
}): Promise<{ nuevos: number; actualizados: number; totalSaved: number }> {
  const { rules, existingIds, sourceFileName, onProgress } = params;
  const now = Date.now();

  const dedup = new Map<string, DiscountRuleRecord>();
  for (const r of rules) {
    if (!r.linea.trim()) continue;
    const docId = buildDiscountRuleDocId(r.linea, r.tipoAbertura, r.perfil);
    dedup.set(docId, { ...r, docId });
  }

  const list = Array.from(dedup.values());
  let nuevos = 0;
  let actualizados = 0;
  let saved = 0;

  for (const rule of list) {
    const docId = rule.docId;
    const isExisting = existingIds.has(docId);
    const payload = buildDiscountRuleMergePayload(rule, now, sourceFileName);
    if (!isExisting) {
      payload.createdAt = now;
    }
    try {
      await setDoc(doc(db, DISCOUNT_RULES_COLLECTION, docId), payload, { merge: true });
      if (isExisting) actualizados += 1;
      else nuevos += 1;
      saved += 1;
      onProgress?.(saved, list.length);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${DISCOUNT_RULES_COLLECTION}/${docId}`);
    }
  }

  if (saved > 0) {
    cachedDiscountRules = null;
    await invalidateSmartCache('reglas_descuento_lineas');
  }

  return { nuevos, actualizados, totalSaved: saved };
}

export async function deleteDiscountRuleDoc(docId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, DISCOUNT_RULES_COLLECTION, docId));
    cachedDiscountRules = null;
    await invalidateSmartCache('reglas_descuento_lineas');
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${DISCOUNT_RULES_COLLECTION}/${docId}`);
  }
}

// ============================================================================
// PUBLIC GLOBAL CATALOG (`catalogo_global`) — WEBP CROPS & AUTO VERSIONING
// ============================================================================

export interface GlobalCatalogSnapshot {
  version: number;
  updatedAt: number;
  totalItems: number;
  totalWithImages: number;
  perfiles: CloudCatalogPerfilDoc[];
  herrajes: CloudCatalogHerrajeDoc[];
}

export interface PublishGlobalCatalogProgress {
  stage: string;
  done: number;
  total: number;
}

export interface PublishGlobalCatalogResult {
  version: number;
  previousVersion: number;
  totalPublished: number;
  perfilesPublished: number;
  herrajesPublished: number;
  totalWithImages: number;
  optimizedToWebpCount: number;
  perfiles?: CloudCatalogPerfilDoc[];
  herrajes?: CloudCatalogHerrajeDoc[];
}

async function fetchStaticOfficialCatalogVersion(): Promise<number> {
  if (typeof fetch === 'undefined') return DEFAULT_CATALOG_VERSION;
  try {
    const res = await fetch('/catalogos/catalogos-oficiales.json', { cache: 'no-cache' });
    if (!res.ok) return DEFAULT_CATALOG_VERSION;
    const data = (await res.json()) as { catalogVersion?: unknown };
    return Math.max(
      DEFAULT_CATALOG_VERSION,
      parseCatalogVersionNumber(data?.catalogVersion) || DEFAULT_CATALOG_VERSION
    );
  } catch {
    return DEFAULT_CATALOG_VERSION;
  }
}

/**
 * Reads the global catalog version using 12h smart local cache first.
 * Only queries Firestore `catalogo_global/catalog_meta` when no cache exists, TTL expired,
 * or `forceRefresh === true`.
 */
export async function fetchGlobalCatalogVersion(
  forceRefresh: boolean = false
): Promise<{
  version: number;
  updatedAt: number;
  totalItems: number;
  totalWithImages: number;
  hasCloudMeta: boolean;
}> {
  const cachedMeta = await readSmartCache<{
    version: number;
    updatedAt: number;
    totalItems: number;
    totalWithImages: number;
    hasCloudMeta: boolean;
  }>('catalogo_global_meta');

  const decision = shouldFetchFromFirestore({
    hasCache: Boolean(cachedMeta?.data),
    savedAt: cachedMeta?.savedAt ?? 0,
    forceRefresh,
    ttlMs: CLOUD_READ_CACHE_TTL_MS,
    quotaCircuitOpenUntil: getFirestoreQuotaCircuitUntil(),
  });

  if (!decision.shouldFetch) {
    if (cachedMeta?.data) {
      return cachedMeta.data;
    }
    return {
      version: Math.max(loadLocalCatalogVersion(), DEFAULT_CATALOG_VERSION),
      updatedAt: 0,
      totalItems: 0,
      totalWithImages: 0,
      hasCloudMeta: false,
    };
  }

  if (!forceRefresh && inFlightGlobalVersion) {
    return inFlightGlobalVersion;
  }

  const task = (async () => {
    const staticFloor = await fetchStaticOfficialCatalogVersion();
    try {
      const snap = await getDoc(doc(db, CATALOG_GLOBAL_COLLECTION, CATALOG_GLOBAL_META_DOC_ID));
      if (snap.exists()) {
        const data = snap.data() as Record<string, unknown>;
        const cloudVer = parseCatalogVersionNumber(data.version);
        const result = {
          version: Math.max(staticFloor, cloudVer),
          updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
          totalItems: typeof data.totalItems === 'number' ? data.totalItems : 0,
          totalWithImages: typeof data.totalWithImages === 'number' ? data.totalWithImages : 0,
          hasCloudMeta: true,
        };
        clearFirestoreQuotaCircuit();
        await writeSmartCache('catalogo_global_meta', result, {
          savedAt: Date.now(),
          version: result.version,
        });
        return result;
      }
    } catch (err) {
      if (isFirestoreQuotaExceededError(err)) {
        markFirestoreQuotaExceeded();
      } else {
        console.warn('[CatalogGlobal] No se pudo leer catalogo_global/catalog_meta:', err);
      }
      if (cachedMeta?.data) return cachedMeta.data;
    }
    const fallback = {
      version: Math.max(staticFloor, loadLocalCatalogVersion()),
      updatedAt: 0,
      totalItems: 0,
      totalWithImages: 0,
      hasCloudMeta: false,
    };
    await writeSmartCache('catalogo_global_meta', fallback, {
      savedAt: Date.now(),
      version: fallback.version,
    });
    return fallback;
  })();

  inFlightGlobalVersion = task;
  try {
    return await task;
  } finally {
    inFlightGlobalVersion = null;
  }
}

/**
 * Downloads the full public global catalog (`catalogo_global`) including all WebP image crops
 * using 12-hour IndexedDB + localStorage smart cache first.
 * Never queries Firestore on navigation when local cache is fresh unless `forceRefresh === true`.
 */
export async function fetchGlobalCatalogSnapshot(
  forceRefresh: boolean = false
): Promise<GlobalCatalogSnapshot> {
  const cachedEntry = await loadGlobalCatalogCacheAsync();
  const hasCachedSnapshot = Boolean(cachedEntry?.snapshot);
  const decision = shouldFetchFromFirestore({
    hasCache: hasCachedSnapshot,
    savedAt: cachedEntry?.savedAt ?? 0,
    forceRefresh,
    ttlMs: CLOUD_READ_CACHE_TTL_MS,
    quotaCircuitOpenUntil: getFirestoreQuotaCircuitUntil(),
  });

  if (!decision.shouldFetch && cachedEntry?.snapshot) {
    const snap = cachedEntry.snapshot;
    const totalWithImages =
      snap.perfiles.filter((p) => Boolean(resolveCatalogItemImageSrc(p))).length +
      snap.herrajes.filter((h) => Boolean(resolveCatalogItemImageSrc(h))).length;
    return {
      version: Math.max(DEFAULT_CATALOG_VERSION, snap.version),
      updatedAt: snap.updatedAt || cachedEntry.savedAt,
      totalItems: snap.perfiles.length + snap.herrajes.length,
      totalWithImages,
      perfiles: snap.perfiles,
      herrajes: snap.herrajes,
    };
  }

  if (!decision.shouldFetch && !cachedEntry?.snapshot) {
    return {
      version: Math.max(DEFAULT_CATALOG_VERSION, loadLocalCatalogVersion()),
      updatedAt: 0,
      totalItems: 0,
      totalWithImages: 0,
      perfiles: [],
      herrajes: [],
    };
  }

  if (!forceRefresh && inFlightGlobalSnapshot) {
    return inFlightGlobalSnapshot;
  }

  const task = (async (): Promise<GlobalCatalogSnapshot> => {
    const staticFloor = await fetchStaticOfficialCatalogVersion();
    const perfiles: CloudCatalogPerfilDoc[] = [];
    const herrajes: CloudCatalogHerrajeDoc[] = [];
    let cloudVersion = staticFloor;
    let updatedAt = Date.now();
    let totalWithImages = 0;

    try {
      const q = query(collection(db, CATALOG_GLOBAL_COLLECTION), limit(5000));
      const snap = await getDocs(q);
      snap.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        if (d.id === CATALOG_GLOBAL_META_DOC_ID || data.docType === 'meta') {
          const parsedV = parseCatalogVersionNumber(data.version);
          if (parsedV > cloudVersion) cloudVersion = parsedV;
          if (typeof data.updatedAt === 'number') updatedAt = data.updatedAt;
          return;
        }
        const hydrated = hydrateGlobalCatalogDoc(d.id, data);
        if (!hydrated) return;
        if (hydrated.kind === 'perfil') {
          if (hydrated.doc.recorteUrl) totalWithImages += 1;
          perfiles.push(hydrated.doc);
        } else {
          if (hydrated.doc.recorteUrl) totalWithImages += 1;
          herrajes.push(hydrated.doc);
        }
      });

      const resolvedVersion = Math.max(staticFloor, cloudVersion);
      clearFirestoreQuotaCircuit();
      saveGlobalCatalogCache({
        version: resolvedVersion,
        updatedAt,
        perfiles,
        herrajes,
      });
      await writeSmartCache(
        'catalogo_global_meta',
        {
          version: resolvedVersion,
          updatedAt,
          totalItems: perfiles.length + herrajes.length,
          totalWithImages,
          hasCloudMeta: true,
        },
        { savedAt: Date.now(), version: resolvedVersion }
      );

      return {
        version: resolvedVersion,
        updatedAt,
        totalItems: perfiles.length + herrajes.length,
        totalWithImages,
        perfiles,
        herrajes,
      };
    } catch (err) {
      if (isFirestoreQuotaExceededError(err)) {
        markFirestoreQuotaExceeded();
      } else {
        console.warn('[CatalogGlobal] No se pudo descargar catalogo_global:', err);
      }
      if (cachedEntry?.snapshot) {
        const fallback = cachedEntry.snapshot;
        const cachedWithImgs =
          fallback.perfiles.filter((p) => Boolean(resolveCatalogItemImageSrc(p))).length +
          fallback.herrajes.filter((h) => Boolean(resolveCatalogItemImageSrc(h))).length;
        return {
          version: Math.max(staticFloor, fallback.version),
          updatedAt: fallback.updatedAt || cachedEntry.savedAt,
          totalItems: fallback.perfiles.length + fallback.herrajes.length,
          totalWithImages: cachedWithImgs,
          perfiles: fallback.perfiles,
          herrajes: fallback.herrajes,
        };
      }
      return {
        version: Math.max(staticFloor, loadLocalCatalogVersion()),
        updatedAt,
        totalItems: 0,
        totalWithImages: 0,
        perfiles: [],
        herrajes: [],
      };
    }
  })();

  inFlightGlobalSnapshot = task;
  try {
    return await task;
  } finally {
    inFlightGlobalSnapshot = null;
  }
}

/**
 * Optimizes any raster `data:image/*` crop into a lightweight WebP data URL (`<= 320px` wide)
 * suitable for Firestore storage and instant mobile rendering. Leaves valid `https://` URLs
 * and already-compact `data:image/webp` crops untouched.
 */
export async function optimizeImageDataUrlToWebP(
  src: string,
  maxWidth: number = 320,
  quality: number = 0.8
): Promise<{ url: string; converted: boolean }> {
  const trimmed = String(src || '').trim();
  if (!isValidCatalogImageSrc(trimmed)) {
    return { url: '', converted: false };
  }
  if (!trimmed.startsWith('data:image/')) {
    return { url: trimmed, converted: false };
  }
  if (
    trimmed.startsWith('data:image/webp') &&
    trimmed.length <= MAX_CATALOG_GLOBAL_IMAGE_CHARS
  ) {
    return { url: trimmed, converted: false };
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return {
      url: trimmed.length <= MAX_CATALOG_GLOBAL_IMAGE_CHARS ? trimmed : '',
      converted: false,
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const natW = Math.max(1, img.naturalWidth || img.width || 1);
        const natH = Math.max(1, img.naturalHeight || img.height || 1);
        const scale = natW > maxWidth ? maxWidth / natW : 1;
        const targetW = Math.max(1, Math.round(natW * scale));
        const targetH = Math.max(1, Math.round(natH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            url: trimmed.length <= MAX_CATALOG_GLOBAL_IMAGE_CHARS ? trimmed : '',
            converted: false,
          });
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const qualities = [quality, 0.68, 0.52, 0.42];
        for (const q of qualities) {
          const webp = canvas.toDataURL('image/webp', q);
          if (webp.startsWith('data:image/webp') && webp.length <= MAX_CATALOG_GLOBAL_IMAGE_CHARS) {
            resolve({ url: webp, converted: true });
            return;
          }
        }
        // Secondary compact downscale (<= 220px) so heavy scans still respect Firestore's 1 MB document limit
        if (targetW > 220) {
          const compactScale = 220 / targetW;
          const compactCanvas = document.createElement('canvas');
          compactCanvas.width = 220;
          compactCanvas.height = Math.max(1, Math.round(targetH * compactScale));
          const compactCtx = compactCanvas.getContext('2d');
          if (compactCtx) {
            compactCtx.fillStyle = '#ffffff';
            compactCtx.fillRect(0, 0, compactCanvas.width, compactCanvas.height);
            compactCtx.drawImage(canvas, 0, 0, compactCanvas.width, compactCanvas.height);
            const compactWebp = compactCanvas.toDataURL('image/webp', 0.65);
            if (
              compactWebp.startsWith('data:image/webp') &&
              compactWebp.length <= MAX_CATALOG_GLOBAL_IMAGE_CHARS
            ) {
              resolve({ url: compactWebp, converted: true });
              return;
            }
          }
        }
        const jpegFallback = canvas.toDataURL('image/jpeg', 0.72);
        if (jpegFallback.length <= MAX_CATALOG_GLOBAL_IMAGE_CHARS) {
          resolve({ url: jpegFallback, converted: true });
          return;
        }
        resolve({
          url: trimmed.length <= MAX_CATALOG_GLOBAL_IMAGE_CHARS ? trimmed : '',
          converted: false,
        });
      } catch {
        resolve({
          url: trimmed.length <= MAX_CATALOG_GLOBAL_IMAGE_CHARS ? trimmed : '',
          converted: false,
        });
      }
    };
    img.onerror = () => {
      resolve({
        url: trimmed.length <= MAX_CATALOG_GLOBAL_IMAGE_CHARS ? trimmed : '',
        converted: false,
      });
    };
    img.src = trimmed;
  });
}

/**
 * Increments the global catalog version (`versionActual + 1`) in `catalogo_global/catalog_meta`
 * and updates `alumpro_catalog_version` locally via `incrementAndSaveCatalogVersion`.
 */
export async function bumpGlobalCatalogVersion(counts?: {
  totalItems?: number;
  totalWithImages?: number;
}): Promise<number> {
  const result = await incrementAndSaveCatalogVersion({
    totalItems: counts?.totalItems,
    totalWithImages: counts?.totalWithImages,
  });
  return result.version;
}

/**
 * Publishes all saved cloud profiles (`catalogo_perfiles`), hardware (`catalogo_herrajes`),
 * and optional pending PDF-importer items with WebP-optimized image crops into the public
 * global collection `catalogo_global`, incrementing `version` automatically (`versionActual + 1`)
 * so every phone downloads the new crops immediately on open.
 */
export async function publishGlobalCatalogAndImages(params?: {
  pendingItems?: ExtractedCatalogItem[];
  sourceFileName?: string;
  onProgress?: (progress: PublishGlobalCatalogProgress) => void;
}): Promise<PublishGlobalCatalogResult> {
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }

  const onProgress = params?.onProgress;
  onProgress?.({ stage: 'Leyendo catálogos y recortes actuales...', done: 0, total: 1 });

  const [metaInfo, cloudPerfiles, cloudHerrajes, existingGlobal] = await Promise.all([
    fetchGlobalCatalogVersion(),
    fetchCloudCatalogPerfiles(),
    fetchCloudCatalogHerrajes(),
    fetchGlobalCatalogSnapshot(),
  ]);

  const previousVersion = Math.max(
    metaInfo.hasCloudMeta ? metaInfo.version : 0,
    loadLocalCatalogVersion(),
    DEFAULT_CATALOG_VERSION - 1
  );
  const nextVersion = computeNextCatalogVersion(
    metaInfo.hasCloudMeta ? metaInfo.version : 0,
    loadLocalCatalogVersion(),
    DEFAULT_CATALOG_VERSION
  );

  // Merge existing global items + cloud perfiles/herrajes + pending importer items
  // Deduplicate by deterministic global docId while always keeping the richest WebP crop
  const mergedMap = new Map<string, CatalogGlobalItemInput>();

  const upsertCandidate = (cand: CatalogGlobalItemInput) => {
    const brandNorm = normalizeCatalogBrand(cand.marca || 'Proveedor');
    const cleanMarca = brandNorm.brandLabel || cand.marca || 'Proveedor';
    const cleanClave = String(cand.clave || '').trim();
    const cleanNombre = String(cand.nombre || '').trim();
    if (!cleanClave && !cleanNombre) return;
    const docId = buildCatalogGlobalItemDocId(cand.itemType, cleanMarca, cleanClave || cleanNombre);
    const prev = mergedMap.get(docId);
    const candImg = resolveCatalogItemImageSrc(cand);
    if (!prev) {
      mergedMap.set(docId, {
        ...cand,
        docId,
        marca: cleanMarca,
        clave: cleanClave || docId,
        nombre: cleanNombre || `Pieza ${cleanClave}`,
        recorteUrl: candImg || undefined,
      });
      return;
    }
    const prevImg = resolveCatalogItemImageSrc(prev);
    mergedMap.set(docId, {
      ...prev,
      ...cand,
      docId,
      marca: cleanMarca,
      clave: cleanClave || prev.clave,
      nombre: cleanNombre || prev.nombre,
      serie: cand.serie || prev.serie,
      linea: cand.linea || prev.linea,
      rolSistema: cand.rolSistema || prev.rolSistema,
      categoria: cand.categoria || prev.categoria,
      familia: cand.familia || prev.familia,
      presentacion: cand.presentacion || prev.presentacion,
      acabadosColores: cand.acabadosColores || prev.acabadosColores,
      aplicacion: cand.aplicacion || prev.aplicacion,
      anchoPulg: cand.anchoPulg || prev.anchoPulg,
      anchoMm: typeof cand.anchoMm === 'number' ? cand.anchoMm : prev.anchoMm,
      altoPulg: cand.altoPulg || prev.altoPulg,
      altoMm: typeof cand.altoMm === 'number' ? cand.altoMm : prev.altoMm,
      recorteUrl: candImg || prevImg || undefined,
      imageUrl: cand.imageUrl || prev.imageUrl,
      imagenDataUrl: cand.imagenDataUrl || prev.imagenDataUrl,
      sourcePage: cand.sourcePage || prev.sourcePage,
      sourceFile: cand.sourceFile || prev.sourceFile,
    });
  };

  // 1. Existing global items (never lose previously published crops)
  for (const p of existingGlobal.perfiles) {
    upsertCandidate({ ...p, itemType: 'perfil' });
  }
  for (const h of existingGlobal.herrajes) {
    upsertCandidate({ ...h, itemType: 'herraje' });
  }

  // 2. Saved cloud collections (`catalogo_perfiles` + `catalogo_herrajes`)
  for (const p of cloudPerfiles) {
    upsertCandidate({ ...p, itemType: 'perfil' });
  }
  for (const h of cloudHerrajes) {
    upsertCandidate({ ...h, itemType: 'herraje' });
  }

  // 3. Optional pending extracted items from PDF importer (even if not yet saved separately)
  for (const it of params?.pendingItems || []) {
    if (it.mode === 'descuentos') continue;
    upsertCandidate({
      itemType: it.mode === 'herrajes' ? 'herraje' : 'perfil',
      marca: it.marca,
      clave: it.clave,
      nombre: it.nombre,
      serie: it.serie,
      linea: it.linea,
      rolSistema: it.rolSistema,
      categoria: it.categoria,
      familia: it.familia,
      presentacion: it.presentacion,
      acabadosColores: it.acabadosColores,
      aplicacion: it.aplicacion,
      anchoPulg: it.anchoPulg,
      anchoMm: it.anchoMm,
      altoPulg: it.altoPulg,
      altoMm: it.altoMm,
      imagenDataUrl: it.imagenDataUrl,
      sourcePage: it.sourcePage,
      sourceFile: params?.sourceFileName,
    });
  }

  const allItems = Array.from(mergedMap.values());
  const totalSteps = Math.max(1, allItems.length + 1);
  const nowMs = Date.now();

  let done = 0;
  let perfilesPublished = 0;
  let herrajesPublished = 0;
  let totalWithImages = 0;
  let optimizedToWebpCount = 0;
  const cachedPerfiles: CloudCatalogPerfilDoc[] = [];
  const cachedHerrajes: CloudCatalogHerrajeDoc[] = [];

  for (const item of allItems) {
    const rawImg = resolveCatalogItemImageSrc(item);
    let finalCropUrl: string | undefined;
    if (rawImg) {
      const optimized = await optimizeImageDataUrlToWebP(rawImg, 320, 0.8);
      if (optimized.url) {
        finalCropUrl = optimized.url;
        if (optimized.converted) optimizedToWebpCount += 1;
      }
    }

    const payload = buildCatalogGlobalItemPayload(
      {
        ...item,
        recorteUrl: finalCropUrl,
        imageUrl: finalCropUrl && !finalCropUrl.startsWith('data:') ? finalCropUrl : undefined,
        imagenDataUrl: undefined,
      },
      nextVersion,
      nowMs
    );
    const docId = String(payload.docId);

    try {
      await setDoc(doc(db, CATALOG_GLOBAL_COLLECTION, docId), payload, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${CATALOG_GLOBAL_COLLECTION}/${docId}`);
    }

    if (finalCropUrl) totalWithImages += 1;
    const hydrated = hydrateGlobalCatalogDoc(docId, payload);
    if (hydrated?.kind === 'perfil') {
      perfilesPublished += 1;
      cachedPerfiles.push(hydrated.doc);
    } else if (hydrated?.kind === 'herraje') {
      herrajesPublished += 1;
      cachedHerrajes.push(hydrated.doc);
    }

    done += 1;
    onProgress?.({
      stage: `Publicando perfiles y recortes WebP (v${nextVersion})...`,
      done,
      total: totalSteps,
    });
  }

  // Write the version metadata document last via `incrementAndSaveCatalogVersion`
  // so mobile clients only start downloading once all items & crops for `nextVersion`
  // are committed in Firestore, and `alumpro_catalog_version` updates automatically.
  let savedVersion = nextVersion;
  let savedPreviousVersion = previousVersion;
  try {
    const versionResult = await incrementAndSaveCatalogVersion({
      totalItems: allItems.length,
      totalWithImages,
      publishedByEmail: auth.currentUser.email || undefined,
      nowMs,
      readRemoteMeta: async () => ({
        version: metaInfo.hasCloudMeta ? metaInfo.version : 0,
        totalItems: metaInfo.totalItems,
        totalWithImages: metaInfo.totalWithImages,
      }),
    });
    savedVersion = versionResult.version;
    savedPreviousVersion = versionResult.previousVersion;
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `${CATALOG_GLOBAL_COLLECTION}/${CATALOG_GLOBAL_META_DOC_ID}`
    );
  }

  done += 1;
  onProgress?.({
    stage: `Catálogo global v${savedVersion} publicado para todos los dispositivos`,
    done: totalSteps,
    total: totalSteps,
  });

  saveGlobalCatalogCache({
    version: savedVersion,
    updatedAt: nowMs,
    perfiles: cachedPerfiles,
    herrajes: cachedHerrajes,
  });

  await writeSmartCache(
    'catalogo_global_meta',
    {
      version: savedVersion,
      updatedAt: nowMs,
      totalItems: allItems.length,
      totalWithImages,
      hasCloudMeta: true,
    },
    { savedAt: nowMs, version: savedVersion }
  );

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('aluminero:cloud-catalog-updated', {
        detail: {
          version: savedVersion,
          totalItems: allItems.length,
          totalWithImages,
          fromLocalCacheUpdate: true,
        },
      })
    );
  }

  return {
    version: savedVersion,
    previousVersion: savedPreviousVersion,
    totalPublished: allItems.length,
    perfilesPublished,
    herrajesPublished,
    totalWithImages,
    optimizedToWebpCount,
    perfiles: cachedPerfiles,
    herrajes: cachedHerrajes,
  };
}

/**
 * Generates and downloads an updated `catalogos-oficiales.json` backup file
 * containing the current `catalogVersion`, `publico: true`, base official brands,
 * and the published global profiles/hardware with their WebP crops.
 */
export async function downloadUpdatedOfficialCatalogJson(options?: {
  version?: number;
  perfiles?: CloudCatalogPerfilDoc[];
  herrajes?: CloudCatalogHerrajeDoc[];
}): Promise<{ version: number; totalItems: number; totalWithImages: number }> {
  let baseCatalog: Record<string, unknown> = {};
  if (typeof fetch !== 'undefined') {
    try {
      const res = await fetch('/catalogos/catalogos-oficiales.json', { cache: 'no-cache' });
      if (res.ok) {
        const parsed = (await res.json()) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          baseCatalog = parsed as Record<string, unknown>;
        }
      }
    } catch {
      // Fallback to minimal structure if static base file cannot be fetched
    }
  }

  let perfiles = options?.perfiles;
  let herrajes = options?.herrajes;
  let resolvedVersion =
    typeof options?.version === 'number' && options.version > 0 ? options.version : 0;

  if (!perfiles || !herrajes) {
    const cached = loadGlobalCatalogCache();
    if (cached && (cached.perfiles.length > 0 || cached.herrajes.length > 0)) {
      perfiles = perfiles ?? cached.perfiles;
      herrajes = herrajes ?? cached.herrajes;
      if (!resolvedVersion) resolvedVersion = cached.version;
    } else {
      const snap = await fetchGlobalCatalogSnapshot();
      perfiles = perfiles ?? snap.perfiles;
      herrajes = herrajes ?? snap.herrajes;
      if (!resolvedVersion) resolvedVersion = snap.version;
    }
  }

  const finalVersion = Math.max(
    DEFAULT_CATALOG_VERSION,
    resolvedVersion || loadLocalCatalogVersion()
  );

  const payload = buildUpdatedOfficialCatalogJsonPayload({
    baseJson: baseCatalog,
    catalogVersion: finalVersion,
    perfiles: perfiles || [],
    herrajes: herrajes || [],
    nowMs: Date.now(),
  });

  if (typeof document !== 'undefined' && typeof Blob !== 'undefined') {
    const jsonText = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'catalogos-oficiales.json';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  return {
    version: payload.catalogVersion,
    totalItems: payload.resumenGlobal.totalItems,
    totalWithImages: payload.resumenGlobal.totalRecortesWebp,
  };
}

export interface RestoreCatalogFromJsonResult {
  perfilesCount: number;
  herrajesCount: number;
  formulasCount: number;
  nuevos: number;
  actualizados: number;
  totalMergedPerfiles: number;
  totalMergedHerrajes: number;
  firestoreSynced: boolean;
  version: number;
}

/**
 * Restores a validated JSON catalog backup using non-destructive smart merge (`merge: true`).
 * Preserves all existing profiles, hardware, formulas, custom prices, and images without
 * duplicating keys or wiping prior records, updating both local cache and Firestore.
 */
export async function restoreCatalogFromBackupJson(
  parsed: ParsedCatalogJsonBackup,
  options?: {
    sourceFileName?: string;
    onProgress?: (stage: string, done: number, total: number) => void;
  }
): Promise<RestoreCatalogFromJsonResult> {
  const nowMs = Date.now();
  const sourceFileName = options?.sourceFileName || 'respaldo-catalogo.json';
  const totalIncoming =
    parsed.perfiles.length + parsed.herrajes.length + parsed.formulas.length;
  const totalSteps = Math.max(1, totalIncoming);

  options?.onProgress?.('Leyendo catálogos existentes para fusión inteligente...', 0, totalSteps);

  const localGlobal = loadGlobalCatalogCache();
  const [existingPerfilesCloud, existingHerrajesCloud, existingFormulasCloud] = await Promise.all([
    fetchCloudCatalogPerfiles(false).catch(() => [] as CloudCatalogPerfilDoc[]),
    fetchCloudCatalogHerrajes(false).catch(() => [] as CloudCatalogHerrajeDoc[]),
    parsed.formulas.length > 0
      ? fetchActiveDiscountRules(false).catch(() => [] as DiscountRuleRecord[])
      : Promise.resolve([] as DiscountRuleRecord[]),
  ]);

  const basePerfiles = mergeCatalogDocsById<CloudCatalogPerfilDoc>(
    localGlobal?.perfiles || [],
    existingPerfilesCloud
  ).merged;
  const baseHerrajes = mergeCatalogDocsById<CloudCatalogHerrajeDoc>(
    localGlobal?.herrajes || [],
    existingHerrajesCloud
  ).merged;

  const incomingPerfilDocs = parsed.perfiles.map((item) =>
    extractedPerfilToCloudDoc(item, nowMs, sourceFileName)
  );
  const incomingHerrajeDocs = parsed.herrajes.map((item) =>
    extractedHerrajeToCloudDoc(item, nowMs, sourceFileName)
  );

  const mergedPerfilesRes = mergeCatalogDocsById<CloudCatalogPerfilDoc>(
    basePerfiles,
    incomingPerfilDocs
  );
  const mergedHerrajesRes = mergeCatalogDocsById<CloudCatalogHerrajeDoc>(
    baseHerrajes,
    incomingHerrajeDocs
  );

  const existingPerfilesIds = new Set(basePerfiles.map((d) => d.docId).filter(Boolean));
  const existingHerrajesIds = new Set(baseHerrajes.map((d) => d.docId).filter(Boolean));

  let formulasNuevas = 0;
  let formulasActualizadas = 0;
  let mergedFormulas: DiscountRuleRecord[] = existingFormulasCloud;
  if (parsed.formulas.length > 0) {
    const formulaMap = new Map<string, DiscountRuleRecord>();
    for (const rule of existingFormulasCloud) {
      if (rule.docId) formulaMap.set(rule.docId, rule);
    }
    for (const rule of parsed.formulas) {
      if (!rule.docId) continue;
      if (formulaMap.has(rule.docId)) {
        formulasActualizadas += 1;
      } else {
        formulasNuevas += 1;
      }
      formulaMap.set(rule.docId, {
        ...formulaMap.get(rule.docId),
        ...rule,
        updatedAt: nowMs,
      });
    }
    mergedFormulas = Array.from(formulaMap.values());
  }

  let firestoreSynced = false;
  let finalVersion = Math.max(
    DEFAULT_CATALOG_VERSION,
    loadLocalCatalogVersion(),
    localGlobal?.version || DEFAULT_CATALOG_VERSION,
    parsed.catalogVersion
  );

  if (auth.currentUser) {
    try {
      let done = 0;
      if (parsed.perfiles.length > 0) {
        await saveCatalogItemsMerge({
          mode: 'perfiles',
          items: parsed.perfiles,
          existingIds: existingPerfilesIds,
          sourceFileName,
          onProgress: (saved) => {
            options?.onProgress?.(
              `Fusionando perfiles en Firestore (${saved}/${parsed.perfiles.length})...`,
              saved,
              totalSteps
            );
          },
        });
        done += parsed.perfiles.length;
      }

      if (parsed.herrajes.length > 0) {
        const offset = done;
        await saveCatalogItemsMerge({
          mode: 'herrajes',
          items: parsed.herrajes,
          existingIds: existingHerrajesIds,
          sourceFileName,
          onProgress: (saved) => {
            options?.onProgress?.(
              `Fusionando herrajes en Firestore (${saved}/${parsed.herrajes.length})...`,
              offset + saved,
              totalSteps
            );
          },
        });
        done += parsed.herrajes.length;
      }

      if (parsed.formulas.length > 0) {
        const existingFormulaIds = new Set(existingFormulasCloud.map((r) => r.docId));
        const offset = done;
        await saveDiscountRulesMerge({
          rules: parsed.formulas,
          existingIds: existingFormulaIds,
          sourceFileName,
          onProgress: (saved) => {
            options?.onProgress?.(
              `Fusionando fórmulas en Firestore (${saved}/${parsed.formulas.length})...`,
              offset + saved,
              totalSteps
            );
          },
        });
        done += parsed.formulas.length;
      }

      // Also merge restored items into `catalogo_global` so all mobile devices sync automatically
      const metaInfo = await fetchGlobalCatalogVersion(true).catch(() => ({
        version: finalVersion,
        updatedAt: 0,
        totalItems: mergedPerfilesRes.merged.length + mergedHerrajesRes.merged.length,
        totalWithImages: 0,
        hasCloudMeta: false,
      }));
      const nextGlobalVersion = Math.max(
        computeNextCatalogVersion(metaInfo.version, finalVersion),
        parsed.catalogVersion
      );

      for (const p of incomingPerfilDocs) {
        const rawImg = resolveCatalogItemImageSrc(p);
        const payload = buildCatalogGlobalItemPayload(
          {
            itemType: 'perfil',
            docId: p.docId,
            marca: p.marca,
            clave: p.clave,
            nombre: p.nombre,
            serie: p.serie,
            linea: p.linea,
            rolSistema: p.rolSistema,
            anchoPulg: p.anchoPulg,
            anchoMm: p.anchoMm ?? null,
            altoPulg: p.altoPulg,
            altoMm: p.altoMm ?? null,
            recorteUrl: rawImg ?? undefined,
            imageUrl: rawImg && !rawImg.startsWith('data:') ? rawImg : undefined,
            sourcePage: p.sourcePage,
            sourceFile: sourceFileName,
          },
          nextGlobalVersion,
          nowMs
        );
        await setDoc(doc(db, CATALOG_GLOBAL_COLLECTION, String(payload.docId)), payload, {
          merge: true,
        });
      }

      for (const h of incomingHerrajeDocs) {
        const rawImg = resolveCatalogItemImageSrc(h);
        const payload = buildCatalogGlobalItemPayload(
          {
            itemType: 'herraje',
            docId: h.docId,
            marca: h.marca,
            clave: h.clave,
            nombre: h.nombre,
            categoria: h.categoria,
            familia: h.familia,
            presentacion: h.presentacion,
            acabadosColores: h.acabadosColores,
            aplicacion: h.aplicacion,
            recorteUrl: rawImg ?? undefined,
            imageUrl: rawImg && !rawImg.startsWith('data:') ? rawImg : undefined,
            sourcePage: h.sourcePage,
            sourceFile: sourceFileName,
          },
          nextGlobalVersion,
          nowMs
        );
        await setDoc(doc(db, CATALOG_GLOBAL_COLLECTION, String(payload.docId)), payload, {
          merge: true,
        });
      }

      const totalMergedItems = mergedPerfilesRes.merged.length + mergedHerrajesRes.merged.length;
      const totalWithImages =
        mergedPerfilesRes.merged.filter((p) => Boolean(resolveCatalogItemImageSrc(p))).length +
        mergedHerrajesRes.merged.filter((h) => Boolean(resolveCatalogItemImageSrc(h))).length;

      const versionRes = await incrementAndSaveCatalogVersion({
        totalItems: totalMergedItems,
        totalWithImages,
        publishedByEmail: auth.currentUser.email || undefined,
        nowMs,
        readRemoteMeta: async () => ({
          version: metaInfo.hasCloudMeta ? metaInfo.version : 0,
          totalItems: metaInfo.totalItems,
          totalWithImages: metaInfo.totalWithImages,
        }),
      });
      finalVersion = versionRes.version;
      firestoreSynced = true;
    } catch (err) {
      if (isFirestoreQuotaExceededError(err)) {
        markFirestoreQuotaExceeded();
      } else {
        console.warn('[CatalogRestore] Fusión local aplicada; Firestore no sincronizado:', err);
      }
      firestoreSynced = false;
    }
  }

  // Always update in-memory + IndexedDB/localStorage smart caches non-destructively
  cachedCloudPerfiles = { data: mergedPerfilesRes.merged, at: nowMs };
  cachedCloudHerrajes = { data: mergedHerrajesRes.merged, at: nowMs };

  await Promise.all([
    writeSmartCache('catalogo_perfiles', mergedPerfilesRes.merged, {
      savedAt: nowMs,
      itemCount: mergedPerfilesRes.merged.length,
      skipLocalStorageData: true,
    }),
    writeSmartCache('catalogo_herrajes', mergedHerrajesRes.merged, {
      savedAt: nowMs,
      itemCount: mergedHerrajesRes.merged.length,
      skipLocalStorageData: true,
    }),
  ]);

  saveGlobalCatalogCache({
    version: finalVersion,
    updatedAt: nowMs,
    perfiles: mergedPerfilesRes.merged,
    herrajes: mergedHerrajesRes.merged,
  });

  if (parsed.formulas.length > 0) {
    cachedDiscountRules = { data: mergedFormulas, at: nowMs };
    setActiveCloudDiscountRules(mergedFormulas);
    await writeSmartCache('reglas_descuento_lineas', mergedFormulas, {
      savedAt: nowMs,
      itemCount: mergedFormulas.length,
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(DISCOUNT_RULES_UPDATED_EVENT));
    }
  }

  options?.onProgress?.('Catálogo restaurado correctamente desde JSON', totalSteps, totalSteps);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('aluminero:cloud-catalog-updated', {
        detail: {
          version: finalVersion,
          totalItems: mergedPerfilesRes.merged.length + mergedHerrajesRes.merged.length,
          fromJsonRestore: true,
        },
      })
    );
  }

  return {
    perfilesCount: parsed.perfiles.length,
    herrajesCount: parsed.herrajes.length,
    formulasCount: parsed.formulas.length,
    nuevos: mergedPerfilesRes.nuevos + mergedHerrajesRes.nuevos + formulasNuevas,
    actualizados:
      mergedPerfilesRes.actualizados + mergedHerrajesRes.actualizados + formulasActualizadas,
    totalMergedPerfiles: mergedPerfilesRes.merged.length,
    totalMergedHerrajes: mergedHerrajesRes.merged.length,
    firestoreSynced,
    version: finalVersion,
  };
}


