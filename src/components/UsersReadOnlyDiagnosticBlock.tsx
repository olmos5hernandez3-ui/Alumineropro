import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  fetchUsersCollectionsRawServerDiagnostic,
  formatUsersReadOnlyDiagnosticSummary,
  USERS_LIST_LINKED_COLLECTION,
  USERS_LIST_PRIMARY_COLLECTION,
  type UsersReadOnlyDiagnosticReport,
} from '../utils/usersReadOnlyDiagnostic';

/**
 * Discreet read-only diagnostic strip displaying which Firestore collection(s)
 * back the registered users listing and how many raw documents are returned
 * directly from server via `getDocsFromServer` (zero writes/deletes).
 */
export const UsersReadOnlyDiagnosticBlock: React.FC = () => {
  const [report, setReport] = useState<UsersReadOnlyDiagnosticReport | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const runReadOnlyCheck = useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchUsersCollectionsRawServerDiagnostic();
      setReport(next);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runReadOnlyCheck();
  }, [runReadOnlyCheck]);

  const primaryStat = report?.collections.find(
    (c) => c.collectionName === USERS_LIST_PRIMARY_COLLECTION
  );
  const linkedStat = report?.collections.find(
    (c) => c.collectionName === USERS_LIST_LINKED_COLLECTION
  );
  const altUsersStat = report?.collections.find((c) => c.collectionName === 'users');

  return (
    <div
      id="users-readonly-diagnostic-block"
      data-readonly="true"
      data-method="getDocsFromServer"
      data-primary-collection={USERS_LIST_PRIMARY_COLLECTION}
      data-usuarios-count={primaryStat?.rawServerCount ?? ''}
      data-devices-count={linkedStat?.rawServerCount ?? ''}
      data-users-count={altUsersStat?.rawServerCount ?? ''}
      className="mb-3 rounded-xl border border-slate-700/60 bg-slate-900/75 px-3 py-2 text-[11.5px] text-slate-300 flex flex-wrap items-center justify-between gap-2 tabular-nums"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
        <span className="font-bold text-slate-200 whitespace-nowrap">
          Diagnóstico usuarios (solo lectura · getDocsFromServer):
        </span>
        {report ? (
          <span
            id="users-readonly-diagnostic-summary"
            className="text-slate-300 break-words"
          >
            {formatUsersReadOnlyDiagnosticSummary(report)}
          </span>
        ) : (
          <span className="text-slate-400">
            Consultando colecciones {USERS_LIST_PRIMARY_COLLECTION} / {USERS_LIST_LINKED_COLLECTION} / users en servidor...
          </span>
        )}
      </div>
      <button
        type="button"
        id="btn-users-readonly-diagnostic-refresh"
        disabled={loading}
        onClick={() => void runReadOnlyCheck()}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-600/80 bg-slate-800/80 hover:bg-slate-700/80 disabled:opacity-60 text-[11px] font-semibold text-slate-200 cursor-pointer shrink-0 transition-colors"
      >
        <RefreshCw
          className={`w-3 h-3 shrink-0 ${loading ? 'animate-spin' : ''}`}
          aria-hidden="true"
        />
        <span>{loading ? 'Leyendo...' : 'Releer servidor'}</span>
      </button>
    </div>
  );
};
