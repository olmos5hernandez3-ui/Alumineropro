import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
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
  planCatalogCollectionCleanup,
  type CloudCatalogHerrajeDoc,
  type CloudCatalogPerfilDoc,
  type RawFirestoreCatalogDoc,
} from './catalogFilterHelpers';
import {
  buildDiscountRuleDocId,
  buildDiscountRuleMergePayload,
  normalizeExtractedDiscountRule,
  type DiscountRuleRecord,
} from './discountRulesLogic';

export const CATALOG_PERFILES_COLLECTION = 'catalogo_perfiles';
export const CATALOG_HERRAJES_COLLECTION = 'catalogo_herrajes';
export const CATALOG_IMPORT_HISTORY_COLLECTION = 'historial_importaciones_catalogo';
export const DISCOUNT_RULES_COLLECTION = 'reglas_descuento_lineas';

export function getCatalogCollectionName(mode: CatalogImporterMode): string {
  if (mode === 'descuentos') return DISCOUNT_RULES_COLLECTION;
  return mode === 'perfiles' ? CATALOG_PERFILES_COLLECTION : CATALOG_HERRAJES_COLLECTION;
}

export async function fetchExistingCatalogIds(mode: CatalogImporterMode): Promise<Set<string>> {
  const colName = getCatalogCollectionName(mode);
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }
  try {
    const q = query(collection(db, colName), limit(2500));
    const snap = await getDocs(q);
    const ids = new Set<string>();
    snap.forEach((d) => ids.add(d.id));
    return ids;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colName);
  }
}

/**
 * Fetches all cloud profiles (`catalogo_perfiles`) for unified top-level catalog search.
 * Gracefully returns `[]` if user is not signed in.
 */
export async function fetchCloudCatalogPerfiles(): Promise<CloudCatalogPerfilDoc[]> {
  if (!auth.currentUser) return [];
  try {
    const q = query(collection(db, CATALOG_PERFILES_COLLECTION), limit(2500));
    const snap = await getDocs(q);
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
        anchoPulg: typeof data.anchoPulg === 'string' ? data.anchoPulg : undefined,
        anchoMm: typeof data.anchoMm === 'number' ? data.anchoMm : null,
        altoPulg: typeof data.altoPulg === 'string' ? data.altoPulg : undefined,
        altoMm: typeof data.altoMm === 'number' ? data.altoMm : null,
        imagenDataUrl: typeof data.imagenDataUrl === 'string' ? data.imagenDataUrl : undefined,
        sourcePage: typeof data.sourcePage === 'number' ? data.sourcePage : undefined,
        sourceFile: typeof data.sourceFile === 'string' ? data.sourceFile : undefined,
        updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
      });
    });
    return results;
  } catch (err) {
    console.warn('[CatalogCloud] No se pudieron leer perfiles en la nube:', err);
    return [];
  }
}

/**
 * Fetches all cloud hardware/insumos (`catalogo_herrajes`) for unified catalog search.
 * Gracefully returns `[]` if user is not signed in.
 */
export async function fetchCloudCatalogHerrajes(): Promise<CloudCatalogHerrajeDoc[]> {
  if (!auth.currentUser) return [];
  try {
    const q = query(collection(db, CATALOG_HERRAJES_COLLECTION), limit(2500));
    const snap = await getDocs(q);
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
        imagenDataUrl: typeof data.imagenDataUrl === 'string' ? data.imagenDataUrl : undefined,
        sourcePage: typeof data.sourcePage === 'number' ? data.sourcePage : undefined,
        sourceFile: typeof data.sourceFile === 'string' ? data.sourceFile : undefined,
        updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
      });
    });
    return results;
  } catch (err) {
    console.warn('[CatalogCloud] No se pudieron leer herrajes en la nube:', err);
    return [];
  }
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
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }
  try {
    const q = query(collection(db, colName), orderBy('updatedAt', 'desc'), limit(500));
    const snap = await getDocs(q);
    const items: ExtractedCatalogItem[] = [];
    let idx = 0;
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      const marca = String(data.marca || 'Proveedor').trim();
      const docId = d.id || buildCatalogDocId(marca, String(data.clave || d.id));
      const img =
        typeof data.imagenDataUrl === 'string' && data.imagenDataUrl.startsWith('data:image/')
          ? data.imagenDataUrl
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
        items.push({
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
        });
      }
    });
    return items;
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

export async function fetchCatalogImportHistory(): Promise<CatalogImportHistoryRecord[]> {
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }
  try {
    const q = query(
      collection(db, CATALOG_IMPORT_HISTORY_COLLECTION),
      orderBy('uploadedAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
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
      records.push({
        id: d.id,
        fileName: String(data.fileName || ''),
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
        uploadedAt: Number(data.uploadedAt) || Date.now(),
        updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
        uploadedByUid: typeof data.uploadedByUid === 'string' ? data.uploadedByUid : undefined,
        uploadedByEmail: typeof data.uploadedByEmail === 'string' ? data.uploadedByEmail : undefined,
      });
    });

    const { validRecords } = await purgeFailedCatalogImportHistoryRecords(records);
    return validRecords;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, CATALOG_IMPORT_HISTORY_COLLECTION);
  }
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
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${CATALOG_IMPORT_HISTORY_COLLECTION}/${docId}`);
  }
}

export async function deleteCatalogImportHistoryRecord(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, CATALOG_IMPORT_HISTORY_COLLECTION, id));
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
 * Fetches active discount rules from `reglas_descuento_lineas` for the despiece & quoting engine.
 */
export async function fetchActiveDiscountRules(): Promise<DiscountRuleRecord[]> {
  if (!auth.currentUser) return [];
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
    return rules;
  } catch (err) {
    console.warn('[DiscountRules] No se pudieron leer reglas_descuento_lineas:', err);
    return [];
  }
}

export async function fetchAllDiscountRulesForAdmin(): Promise<DiscountRuleRecord[]> {
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }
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
    return rules;
  } catch (err) {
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

  return { nuevos, actualizados, totalSaved: saved };
}

export async function deleteDiscountRuleDoc(docId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, DISCOUNT_RULES_COLLECTION, docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${DISCOUNT_RULES_COLLECTION}/${docId}`);
  }
}
