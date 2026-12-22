import { collection, getDocsFromServer } from 'firebase/firestore';
import { db } from '../firebase';

export const USERS_LIST_PRIMARY_COLLECTION = 'usuarios' as const;
export const USERS_LIST_LINKED_COLLECTION = 'devices' as const;
export const USERS_LIST_DIAGNOSTIC_COLLECTIONS = ['usuarios', 'devices', 'users'] as const;

export type UsersDiagnosticCollectionName =
  (typeof USERS_LIST_DIAGNOSTIC_COLLECTIONS)[number];

export interface UsersReadOnlyCollectionStat {
  collectionName: UsersDiagnosticCollectionName;
  roleLabel: string;
  ok: boolean;
  rawServerCount: number | null;
  errorCode?: string;
  errorMessage?: string;
}

export interface UsersReadOnlyDiagnosticReport {
  primaryCollection: UsersDiagnosticCollectionName;
  linkedCollection: UsersDiagnosticCollectionName;
  checkedAt: number;
  method: 'getDocsFromServer';
  readOnly: true;
  collections: UsersReadOnlyCollectionStat[];
}

const COLLECTION_ROLE_LABELS: Record<UsersDiagnosticCollectionName, string> = {
  usuarios: 'Listado principal de usuarios',
  devices: 'Equipos / licencias vinculados',
  users: 'Colección alterna users',
};

function extractFirestoreErr(err: unknown): { code?: string; message: string } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '').trim() || undefined
      : undefined;
  const message =
    err instanceof Error ? err.message : String(err || 'Error de lectura');
  return { code, message };
}

/**
 * Pure read-only Firestore server diagnostic for the registered users listing.
 * Executes ONLY `getDocsFromServer` across `usuarios`, `devices`, and `users`.
 * NEVER calls `deleteDoc`, `setDoc`, or `updateDoc`.
 */
export async function fetchUsersCollectionsRawServerDiagnostic(): Promise<UsersReadOnlyDiagnosticReport> {
  const checkedAt = Date.now();
  const settled = await Promise.all(
    USERS_LIST_DIAGNOSTIC_COLLECTIONS.map(async (colName): Promise<UsersReadOnlyCollectionStat> => {
      try {
        const snap = await getDocsFromServer(collection(db, colName));
        return {
          collectionName: colName,
          roleLabel: COLLECTION_ROLE_LABELS[colName],
          ok: true,
          rawServerCount: snap.size,
        };
      } catch (err) {
        const { code, message } = extractFirestoreErr(err);
        return {
          collectionName: colName,
          roleLabel: COLLECTION_ROLE_LABELS[colName],
          ok: false,
          rawServerCount: null,
          errorCode: code,
          errorMessage: message,
        };
      }
    })
  );

  return {
    primaryCollection: USERS_LIST_PRIMARY_COLLECTION,
    linkedCollection: USERS_LIST_LINKED_COLLECTION,
    checkedAt,
    method: 'getDocsFromServer',
    readOnly: true,
    collections: settled,
  };
}

export function formatUsersReadOnlyDiagnosticSummary(
  report: UsersReadOnlyDiagnosticReport
): string {
  const countsText = report.collections
    .map((c) => {
      if (c.ok && c.rawServerCount !== null) {
        return `${c.collectionName}: ${c.rawServerCount} docs`;
      }
      return `${c.collectionName}: error (${c.errorCode || 'sin acceso'})`;
    })
    .join(' · ');

  return `Colección listado: ${report.primaryCollection} (+${report.linkedCollection}) · Crudo servidor (${report.method}): ${countsText}`;
}
