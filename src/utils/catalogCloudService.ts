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
  buildCatalogMergePayload,
  isFailedZeroPiecesHistoryRecord,
  partitionCatalogImportHistory,
  type CatalogImporterMode,
  type CatalogImportHistoryRecord,
  type ExtractedCatalogItem,
} from './catalogImporterLogic';

export const CATALOG_PERFILES_COLLECTION = 'catalogo_perfiles';
export const CATALOG_HERRAJES_COLLECTION = 'catalogo_herrajes';
export const CATALOG_IMPORT_HISTORY_COLLECTION = 'historial_importaciones_catalogo';

export function getCatalogCollectionName(mode: CatalogImporterMode): string {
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
 * Loads existing cloud catalog items (up to 500) into the review table so an
 * administrator can add or fine-tune cropped images for already-imported pieces
 * (e.g. 9073, 9075) and re-save them via merge without creating duplicates.
 */
export async function fetchCatalogItemsForEdit(
  mode: CatalogImporterMode
): Promise<ExtractedCatalogItem[]> {
  const colName = getCatalogCollectionName(mode);
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }
  try {
    const q = query(collection(db, colName), orderBy('updatedAt', 'desc'), limit(500));
    const snap = await getDocs(q);
    const items: ExtractedCatalogItem[] = [];
    snap.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      const marca = String(data.marca || 'Proveedor').trim();
      const clave = String(data.clave || d.id).trim();
      const nombre = String(data.nombre || `Pieza ${clave}`).trim();
      const docId = d.id || buildCatalogDocId(marca, clave);
      const img =
        typeof data.imagenDataUrl === 'string' && data.imagenDataUrl.startsWith('data:image/')
          ? data.imagenDataUrl
          : undefined;
      if (mode === 'perfiles') {
        items.push({
          tempId: `cloud_${docId}`,
          docId,
          mode: 'perfiles',
          marca,
          clave,
          nombre,
          serie: typeof data.serie === 'string' ? data.serie : '',
          anchoPulg: typeof data.anchoPulg === 'string' ? data.anchoPulg : '',
          anchoMm:
            typeof data.anchoMm === 'number' && Number.isFinite(data.anchoMm)
              ? data.anchoMm
              : null,
          altoPulg: typeof data.altoPulg === 'string' ? data.altoPulg : '',
          altoMm:
            typeof data.altoMm === 'number' && Number.isFinite(data.altoMm) ? data.altoMm : null,
          imagenDataUrl: img,
          sourcePage: Math.max(1, Number(data.sourcePage) || 1),
        });
      } else {
        items.push({
          tempId: `cloud_${docId}`,
          docId,
          mode: 'herrajes',
          marca,
          clave,
          nombre,
          categoria:
            typeof data.categoria === 'string'
              ? (data.categoria as ExtractedCatalogItem['categoria'])
              : 'herrajes',
          presentacion: typeof data.presentacion === 'string' ? data.presentacion : '',
          acabadosColores: typeof data.acabadosColores === 'string' ? data.acabadosColores : '',
          aplicacion: typeof data.aplicacion === 'string' ? data.aplicacion : '',
          imagenDataUrl: img,
          sourcePage: Math.max(1, Number(data.sourcePage) || 1),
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
      records.push({
        id: d.id,
        fileName: String(data.fileName || ''),
        fileSizeBytes: Number(data.fileSizeBytes) || 0,
        totalPages: Number(data.totalPages) || 1,
        fileFingerprint: String(data.fileFingerprint || ''),
        marca: String(data.marca || ''),
        mode: data.mode === 'herrajes' ? 'herrajes' : 'perfiles',
        piezasRegistradas: Number(data.piezasRegistradas) || 0,
        nuevosCount: Number(data.nuevosCount) || 0,
        actualizadosCount: Number(data.actualizadosCount) || 0,
        uploadedAt: Number(data.uploadedAt) || Date.now(),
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
  mode: CatalogImporterMode;
  items: ExtractedCatalogItem[];
  existingIds: Set<string>;
  sourceFileName?: string;
  onProgress?: (saved: number, total: number) => void;
}): Promise<{ nuevos: number; actualizados: number; totalSaved: number }> {
  const { mode, items, existingIds, sourceFileName, onProgress } = params;
  const colName = getCatalogCollectionName(mode);
  const now = Date.now();

  // Deduplicate by deterministic marca_clave ID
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
  // Never persist failed 0-piece import attempts in Firestore history
  if (isFailedZeroPiecesHistoryRecord(record)) {
    return null;
  }

  const now = record.uploadedAt || Date.now();
  const id = `imp_${now}_${Math.random().toString(36).slice(2, 8)}`;
  const currentUser = auth.currentUser;
  const payload: CatalogImportHistoryRecord = {
    id,
    fileName: String(record.fileName || 'catalogo.pdf').slice(0, 200),
    fileSizeBytes: Math.max(0, Math.round(Number(record.fileSizeBytes) || 0)),
    totalPages: Math.max(1, Math.round(Number(record.totalPages) || 1)),
    fileFingerprint: String(record.fileFingerprint || '').slice(0, 200),
    marca: String(record.marca || 'Proveedor').slice(0, 120),
    mode: record.mode === 'herrajes' ? 'herrajes' : 'perfiles',
    piezasRegistradas: Math.max(0, Math.round(Number(record.piezasRegistradas) || 0)),
    nuevosCount: Math.max(0, Math.round(Number(record.nuevosCount) || 0)),
    actualizadosCount: Math.max(0, Math.round(Number(record.actualizadosCount) || 0)),
    uploadedAt: now,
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
 * Deletes ONLY the import history entry without touching catalog pieces.
 */
export async function deleteCatalogImportHistoryRecord(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, CATALOG_IMPORT_HISTORY_COLLECTION, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${CATALOG_IMPORT_HISTORY_COLLECTION}/${id}`);
  }
}
