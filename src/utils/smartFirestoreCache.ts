/**
 * Smart Local Cache (IndexedDB + localStorage) with 12-hour TTL & Firestore Quota Circuit Breaker.
 *
 * Eliminates repeated Firestore collection reads across app opens and screen transitions:
 * - Persists large catalog snapshots (perfiles, herrajes, recortes WebP) and import history
 *   in IndexedDB so 5MB localStorage limits never cause silent cache eviction loops.
 * - Mirrors lightweight metadata & compact caches in localStorage for instant synchronous hydration.
 * - Enforces a 12-hour TTL (`SMART_CACHE_TTL_MS`) so Firestore is ONLY queried when:
 *   a) No local cache exists yet (or 12h TTL expired),
 *   b) The user manually triggers "Actualizar Nube" / "Sincronizar historial de Firestore" / "Actualizar", or
 *   c) The admin saves/publishes a new catalog/profile/rule.
 * - Detects `resource-exhausted` / `Quota exceeded` errors, halts retry loops via a cooldown window,
 *   and preserves saved local data with a friendly notice.
 */

export const SMART_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas
export const QUOTA_BACKOFF_MS = 15 * 60 * 1000; // 15 minutos de pausa anti-bucle tras resource-exhausted

export const QUOTA_EXCEEDED_FRIENDLY_MESSAGE =
  'Usando copia local guardada; la nube se sincronizará al reiniciar la cuota diaria';

export const FIRESTORE_QUOTA_NOTICE_EVENT = 'aluminero:firestore-quota-notice';

const IDB_NAME = 'aluminero_smart_firestore_cache_v1';
const IDB_VERSION = 1;
const IDB_STORE = 'cache_entries';

const LS_META_PREFIX = 'alumpro_smart_cache_meta_v1_';
const LS_DATA_PREFIX = 'alumpro_smart_cache_data_v1_';
const LS_QUOTA_UNTIL_KEY = 'alumpro_firestore_quota_until_v1';

export type SmartCacheKey =
  | 'catalogo_master'
  | 'catalogo_global'
  | 'catalogo_global_meta'
  | 'catalogo_perfiles'
  | 'catalogo_herrajes'
  | 'historial_importaciones_catalogo'
  | 'reglas_descuento_lineas'
  | 'reference_prices'
  | 'admin_messages'
  | 'tutorial_videos'
  | 'proveedores'
  | 'visitas_por_estado'
  | 'device_status_check';

export interface SmartCacheEnvelope<T> {
  key: SmartCacheKey;
  data: T;
  savedAt: number;
  version?: number;
}

export interface SmartCacheMeta {
  savedAt: number;
  version?: number;
  itemCount?: number;
}

export interface FetchDecisionInput {
  hasCache: boolean;
  savedAt: number;
  forceRefresh?: boolean;
  nowMs?: number;
  ttlMs?: number;
  quotaCircuitOpenUntil?: number;
}

export interface FetchDecisionResult {
  shouldFetch: boolean;
  reason: 'force_refresh' | 'no_cache' | 'ttl_expired' | 'cache_fresh' | 'quota_backoff';
}

/**
 * Pure helper: checks whether an error represents Firestore daily/rate quota exhaustion.
 */
export function isFirestoreQuotaExceededError(error: unknown): boolean {
  if (!error) return false;
  const maybe = error as { code?: unknown; message?: unknown; status?: unknown };
  const code = String(maybe.code || '').toLowerCase();
  const msg = String(maybe.message || error || '').toLowerCase();
  const status = Number(maybe.status);
  return (
    code === 'resource-exhausted' ||
    code.includes('resource-exhausted') ||
    code.includes('resource_exhausted') ||
    status === 429 ||
    msg.includes('resource-exhausted') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota exceeded') ||
    msg.includes('free daily read units') ||
    msg.includes('free daily write units') ||
    msg.includes('daily read units per project') ||
    msg.includes('exceeded quota')
  );
}

/**
 * Pure helper: determines if a cached timestamp is still within the 12-hour TTL.
 */
export function isCacheEntryFresh(
  savedAt: number | null | undefined,
  nowMs: number = Date.now(),
  ttlMs: number = SMART_CACHE_TTL_MS
): boolean {
  if (typeof savedAt !== 'number' || !Number.isFinite(savedAt) || savedAt <= 0) {
    return false;
  }
  const age = nowMs - savedAt;
  return age >= 0 && age < ttlMs;
}

/**
 * Pure decision matrix for whether a Firestore read should execute or be served from local cache.
 */
export function shouldFetchFromFirestore(input: FetchDecisionInput): FetchDecisionResult {
  const nowMs = typeof input.nowMs === 'number' ? input.nowMs : Date.now();
  const ttlMs = typeof input.ttlMs === 'number' ? input.ttlMs : SMART_CACHE_TTL_MS;
  const quotaUntil = typeof input.quotaCircuitOpenUntil === 'number' ? input.quotaCircuitOpenUntil : 0;

  if (input.forceRefresh) {
    return { shouldFetch: true, reason: 'force_refresh' };
  }
  if (quotaUntil > nowMs) {
    return { shouldFetch: false, reason: 'quota_backoff' };
  }
  if (!input.hasCache) {
    return { shouldFetch: true, reason: 'no_cache' };
  }
  if (isCacheEntryFresh(input.savedAt, nowMs, ttlMs)) {
    return { shouldFetch: false, reason: 'cache_fresh' };
  }
  return { shouldFetch: true, reason: 'ttl_expired' };
}

// ============================================================================
// IN-MEMORY LAYER (instant access within session)
// ============================================================================

const memoryCache = new Map<SmartCacheKey, SmartCacheEnvelope<unknown>>();
let memoryQuotaUntil = 0;

export function getFirestoreQuotaCircuitUntil(): number {
  let stored = memoryQuotaUntil;
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = Number(localStorage.getItem(LS_QUOTA_UNTIL_KEY) || 0);
      if (Number.isFinite(raw) && raw > stored) stored = raw;
    } catch {
      // ignore storage errors
    }
  }
  return stored;
}

export function isFirestoreQuotaCircuitOpen(nowMs: number = Date.now()): boolean {
  return getFirestoreQuotaCircuitUntil() > nowMs;
}

export function markFirestoreQuotaExceeded(
  nowMs: number = Date.now(),
  backoffMs: number = QUOTA_BACKOFF_MS
): void {
  const until = nowMs + backoffMs;
  memoryQuotaUntil = Math.max(memoryQuotaUntil, until);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LS_QUOTA_UNTIL_KEY, String(memoryQuotaUntil));
    } catch {
      // ignore storage quota errors
    }
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent(FIRESTORE_QUOTA_NOTICE_EVENT, {
          detail: {
            message: QUOTA_EXCEEDED_FRIENDLY_MESSAGE,
            until: memoryQuotaUntil,
          },
        })
      );
    } catch {
      // ignore event dispatch errors
    }
  }
}

export function clearFirestoreQuotaCircuit(): void {
  memoryQuotaUntil = 0;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(LS_QUOTA_UNTIL_KEY);
    } catch {
      // ignore
    }
  }
}

// ============================================================================
// INDEXEDDB + LOCALSTORAGE PERSISTENCE
// ============================================================================

let sharedDbPromise: Promise<IDBDatabase | null> | null = null;

function openSmartCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (sharedDbPromise) return sharedDbPromise;
  sharedDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // ignore
          }
          sharedDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        sharedDbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        sharedDbPromise = null;
        resolve(null);
      };
    } catch {
      sharedDbPromise = null;
      resolve(null);
    }
  });
  return sharedDbPromise;
}

async function idbGet<T>(key: SmartCacheKey): Promise<SmartCacheEnvelope<T> | null> {
  const db = await openSmartCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        const val = req.result as SmartCacheEnvelope<T> | undefined;
        if (val && typeof val === 'object' && typeof val.savedAt === 'number') {
          resolve(val);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut<T>(envelope: SmartCacheEnvelope<T>): Promise<boolean> {
  const db = await openSmartCacheDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(envelope, envelope.key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbDelete(key: SmartCacheKey): Promise<void> {
  const db = await openSmartCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function readSmartCacheMetaSync(key: SmartCacheKey): SmartCacheMeta | null {
  const mem = memoryCache.get(key);
  if (mem) {
    return {
      savedAt: mem.savedAt,
      version: mem.version,
    };
  }
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${LS_META_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SmartCacheMeta>;
    if (typeof parsed.savedAt === 'number' && parsed.savedAt > 0) {
      return {
        savedAt: parsed.savedAt,
        version: typeof parsed.version === 'number' ? parsed.version : undefined,
        itemCount: typeof parsed.itemCount === 'number' ? parsed.itemCount : undefined,
      };
    }
  } catch {
    // ignore parse error
  }
  return null;
}

export function readSmartCacheSync<T>(key: SmartCacheKey): SmartCacheEnvelope<T> | null {
  const mem = memoryCache.get(key);
  if (mem) {
    return mem as SmartCacheEnvelope<T>;
  }
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${LS_DATA_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SmartCacheEnvelope<T>>;
    if (parsed && typeof parsed.savedAt === 'number' && 'data' in parsed) {
      const env: SmartCacheEnvelope<T> = {
        key,
        data: parsed.data as T,
        savedAt: parsed.savedAt,
        version: typeof parsed.version === 'number' ? parsed.version : undefined,
      };
      memoryCache.set(key, env);
      return env;
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Reads a cached entry from Memory -> IndexedDB -> localStorage.
 * Never touches Firestore.
 */
export async function readSmartCache<T>(key: SmartCacheKey): Promise<SmartCacheEnvelope<T> | null> {
  const mem = memoryCache.get(key);
  if (mem) {
    return mem as SmartCacheEnvelope<T>;
  }

  const fromIdb = await idbGet<T>(key);
  if (fromIdb) {
    memoryCache.set(key, fromIdb);
    return fromIdb;
  }

  return readSmartCacheSync<T>(key);
}

/**
 * Persists a cache entry with timestamp into Memory + IndexedDB + (if compact) localStorage.
 * Always writes lightweight metadata (`savedAt`, `version`, `itemCount`) to localStorage
 * so synchronous TTL checks remain accurate even when large WebP crops live in IndexedDB.
 */
export async function writeSmartCache<T>(
  key: SmartCacheKey,
  data: T,
  options?: { savedAt?: number; version?: number; itemCount?: number; skipLocalStorageData?: boolean }
): Promise<SmartCacheEnvelope<T>> {
  const savedAt = typeof options?.savedAt === 'number' ? options.savedAt : Date.now();
  const envelope: SmartCacheEnvelope<T> = {
    key,
    data,
    savedAt,
    ...(typeof options?.version === 'number' ? { version: options.version } : {}),
  };

  memoryCache.set(key, envelope);

  // Always write lightweight meta to localStorage for fast synchronous checks
  if (typeof localStorage !== 'undefined') {
    const itemCount =
      typeof options?.itemCount === 'number'
        ? options.itemCount
        : Array.isArray(data)
          ? data.length
          : undefined;
    try {
      localStorage.setItem(
        `${LS_META_PREFIX}${key}`,
        JSON.stringify({
          savedAt,
          ...(typeof options?.version === 'number' ? { version: options.version } : {}),
          ...(typeof itemCount === 'number' ? { itemCount } : {}),
        } satisfies SmartCacheMeta)
      );
    } catch {
      // ignore storage quota errors on meta
    }

    // Mirror compact payloads to localStorage when size permits (< 1.8 MB)
    if (!options?.skipLocalStorageData) {
      try {
        const serialized = JSON.stringify(envelope);
        if (serialized.length <= 1_800_000) {
          localStorage.setItem(`${LS_DATA_PREFIX}${key}`, serialized);
        }
      } catch {
        // Large payloads (e.g. WebP crops) stay safely in IndexedDB — NEVER delete IndexedDB!
      }
    }
  }

  await idbPut(envelope);
  return envelope;
}

export async function invalidateSmartCache(key: SmartCacheKey): Promise<void> {
  memoryCache.delete(key);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(`${LS_META_PREFIX}${key}`);
      localStorage.removeItem(`${LS_DATA_PREFIX}${key}`);
    } catch {
      // ignore
    }
  }
  await idbDelete(key);
}

/**
 * Checks whether a cache key has a fresh timestamp synchronously (via memory or localStorage meta).
 */
export function hasFreshSmartCacheSync(
  key: SmartCacheKey,
  ttlMs: number = SMART_CACHE_TTL_MS,
  nowMs: number = Date.now()
): boolean {
  const meta = readSmartCacheMetaSync(key);
  if (!meta) return false;
  return isCacheEntryFresh(meta.savedAt, nowMs, ttlMs);
}
