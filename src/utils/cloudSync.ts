import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  increment,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { signInAnonymously } from 'firebase/auth';
import {
  auth,
  db,
  handleFirestoreError,
  isFirebaseAdminUser,
  isFirebaseSignedIn,
  isFirestoreOfflineError,
  isFirestorePermissionDeniedError,
  isFirestoreQuotaExceededError,
  OperationType,
  subscribeFirebaseAuth,
} from '../firebase';
import {
  clearFirestoreQuotaCircuit,
  getFirestoreQuotaCircuitUntil,
  markFirestoreQuotaExceeded,
  readSmartCacheMetaSync,
  shouldFetchFromFirestore,
  SMART_CACHE_TTL_MS,
  writeSmartCache,
} from './smartFirestoreCache';
import {
  computeUsageStats30d,
  DEFAULT_REFERENCE_PRICES,
  isColleaguePromoPlan,
  isEligibleForCloudBackup,
  isUnassignedAutoTrialDevice,
  normalizeDeviceIdInput,
  PROMO_COLEGA_ALREADY_USED_ERROR,
  validateActivationKey,
  verifyAdminPassword,
  verifyRecoveryPin,
  type AdminMessageItem,
  type AdminMessageType,
  type CloudDeviceRecord,
  type ReferencePriceItem,
  type ReferencePricesDoc,
  type UsageStats30d,
} from './alumineroLogic';
import { isExplicitOrPatternTestDevice } from './adminDevicesLogic';
import {
  loadAdminMessagesCache,
  loadCachedPromoCount,
  loadReferencePricesCache,
  loadTutorialVideosCache,
  saveAdminMessagesCache,
  saveCachedPromoCount,
  saveReferencePricesCache,
  saveTutorialVideosCache,
  type AdminKeyRecord,
  type AppSkin,
  type ResolvedAppTheme,
  type CloudAccountBackupPayload,
  type LicenciaState,
  type TutorialVideoCategory,
  type TutorialVideoItem,
} from './storageHelpers';
import { safeArray, toFiniteTimestamp } from './safeHydration';
import type { PresupuestoInteractivoDoc } from './presupuestoInteractivo';
import { shouldTrackInteractiveQuoteView } from './presupuestoAcabadosLogic';
import { upsertLocalDeviceRegistryEntry } from './adminDevicesLogic';
import {
  HISTORICAL_USER_COLLECTIONS,
  mergeAndDeduplicateHistoricalRecords,
  normalizeHistoricalFirestoreDoc,
  type HistoricalCollectionName,
  type NormalizedHistoricalRecord,
} from './adminHistoricalSync';
import {
  activateKeyRtdb,
  checkCloudAccountSessionRtdb,
  deleteAdminKeyRtdb,
  fetchPromocionesEnviadasRtdb,
  fetchRtdbSnapshot,
  incrementPromocionesEnviadasRtdb,
  loginCloudAccountRtdb,
  logoutCloudAccountRtdb,
  registerCloudAccountRtdb,
  resetAdminPasswordRtdb,
  subscribeRtdbDevices,
  syncDeviceRtdb,
  updateDeviceLicenseRtdb,
  uploadCloudAccountBackupRtdb,
  verifyAdminPasswordRtdb,
  verifyDeviceRtdb,
} from './rtdbRestSync';

// Pega aquí tu URL de Firebase Realtime Database (ej. "https://tu-proyecto-default-rtdb.firebaseio.com")
// para usar API REST directa (GET / PUT / PATCH / DELETE sobre /dispositivos/{deviceId}.json y /claves/{clave}.json).
// Si queda vacío (''), Aluminero Pro usa automáticamente Firebase Firestore ya configurado y activo.
export const FIREBASE_DB_URL = '';

export interface CloudSyncSnapshot {
  devices: CloudDeviceRecord[];
  adminKeys: AdminKeyRecord[];
  revokedKeys?: string[];
  stats: UsageStats30d;
  serverTime: number;
  device?: CloudDeviceRecord | null;
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Web';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'Teléfono Android';
  if (/iphone/i.test(ua)) return 'iPhone (iOS)';
  if (/ipad/i.test(ua)) return 'iPad';
  if (/windows/i.test(ua)) return 'PC Windows';
  if (/macintosh|mac os/i.test(ua)) return 'Mac';
  if (/linux/i.test(ua)) return 'Linux';
  return 'Navegador Web';
}

function toSafeDocId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (cleaned.length >= 3) return cleaned;
  return `ID-${cleaned || 'DEV'}`.slice(0, 64);
}

function toSafeKeyRecordId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  if (cleaned.length >= 3) return cleaned;
  return `ak-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function cleanForFirestore<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => cleanForFirestore(item)) as unknown as T;
  }
  // Preservar instancias especiales de Firestore (serverTimestamp(), FieldValue, Timestamp, Date, etc.)
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return value;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = cleanForFirestore(v);
    }
  }
  return out as T;
}

function buildSafeDeviceRecord(
  input: Partial<CloudDeviceRecord> & { deviceId: string },
  existing: CloudDeviceRecord | null,
  now: number
): CloudDeviceRecord {
  const safeId = toSafeDocId(input.deviceId);
  const activeDaysRaw = Array.isArray(input.activeDays)
    ? input.activeDays
    : Array.isArray(existing?.activeDays)
      ? existing.activeDays
      : [];
  const activeDays = Array.from(
    new Set(
      activeDaysRaw
        .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
        .map((d) => d.trim().slice(0, 16))
    )
  )
    .sort()
    .slice(-60);

  const firstSeenAt = existing?.firstSeenAt && Number.isFinite(existing.firstSeenAt)
    ? existing.firstSeenAt
    : input.firstSeenAt && Number.isFinite(input.firstSeenAt)
      ? input.firstSeenAt
      : now;

  const planCodeClean = String(input.planCode || 'FREE').trim().slice(0, 24) || 'FREE';
  const blockedVal = Boolean(input.blocked);
  const proVal = Boolean(input.proActive);
  const derivedStatus: 'free' | 'pro' | 'blocked' =
    input.status === 'blocked' || input.status === 'pro' || input.status === 'free'
      ? input.status
      : blockedVal || planCodeClean === 'BLOCKED'
        ? 'blocked'
        : proVal && !input.revoked && planCodeClean !== 'FREE' && planCodeClean !== 'REVOKED'
          ? 'pro'
          : 'free';

  const lastSeenAtVal = Math.max(firstSeenAt, Number(input.lastSeenAt ?? now) || now);
  const resolvedTallerNombre = String(
    input.tallerNombre ?? input.nombreTaller ?? existing?.tallerNombre ?? existing?.nombreTaller ?? ''
  )
    .trim()
    .slice(0, 120);
  const resolvedUbicacion = String(input.ubicacion ?? existing?.ubicacion ?? '')
    .trim()
    .slice(0, 200);
  const resolvedEstado = String(input.estado ?? existing?.estado ?? '')
    .trim()
    .slice(0, 60);
  const resolvedMunicipio = String(input.municipio ?? existing?.municipio ?? '')
    .trim()
    .slice(0, 100);
  const derivedPlan: 'gratis' | 'pro' | 'vitalicia' =
    input.plan === 'vitalicia' || input.isVitalicia === true || existing?.plan === 'vitalicia' && !blockedVal && !input.revoked && proVal
      ? 'vitalicia'
      : input.plan === 'pro' || input.isPro === true || derivedStatus === 'pro'
        ? 'pro'
        : 'gratis';
  const resolvedTipo =
    input.tipo === 'pagado' || input.tipo === 'prueba_gratis'
      ? input.tipo
      : existing?.tipo === 'pagado' || existing?.tipo === 'prueba_gratis'
        ? existing.tipo
        : undefined;
  const resolvedCortesia =
    input.cortesia !== undefined
      ? Boolean(input.cortesia)
      : existing?.cortesia !== undefined
        ? Boolean(existing.cortesia)
        : resolvedTipo === 'prueba_gratis'
          ? true
          : undefined;
  const resolvedIsVitalicia =
    input.isVitalicia !== undefined
      ? Boolean(input.isVitalicia)
      : existing?.isVitalicia !== undefined
        ? Boolean(existing.isVitalicia)
        : derivedPlan === 'vitalicia' && !blockedVal && !input.revoked
          ? true
          : undefined;
  const resolvedIsPro =
    input.isPro !== undefined
      ? Boolean(input.isPro)
      : existing?.isPro !== undefined
        ? Boolean(existing.isPro)
        : proVal && !blockedVal && !input.revoked
          ? true
          : undefined;

  const base: CloudDeviceRecord = {
    deviceId: safeId,
    cliente: String(input.cliente ?? existing?.cliente ?? resolvedTallerNombre)
      .trim()
      .slice(0, 120),
    deviceLabel: String(input.deviceLabel ?? existing?.deviceLabel ?? 'Navegador Web')
      .trim()
      .slice(0, 80) || 'Navegador Web',
    firstSeenAt,
    lastSeenAt: lastSeenAtVal,
    ultimaConexion: lastSeenAtVal,
    totalSessions: Math.max(0, Math.min(1_000_000, Math.round(Number(input.totalSessions ?? existing?.totalSessions ?? 0) || 0))),
    totalMinutes: Math.max(0, Math.min(100_000_000, Math.round(Number(input.totalMinutes ?? existing?.totalMinutes ?? 0) || 0))),
    ...(typeof input.cotizacionesUsadas === 'number' && Number.isFinite(input.cotizacionesUsadas)
      ? { cotizacionesUsadas: Math.max(0, Math.min(100_000, Math.round(input.cotizacionesUsadas))) }
      : typeof existing?.cotizacionesUsadas === 'number' && Number.isFinite(existing.cotizacionesUsadas)
        ? { cotizacionesUsadas: Math.max(0, Math.min(100_000, Math.round(existing.cotizacionesUsadas))) }
        : {}),
    activeDays,
    proActive: proVal,
    plan: derivedPlan,
    ...(resolvedTipo ? { tipo: resolvedTipo } : {}),
    ...(resolvedCortesia !== undefined ? { cortesia: resolvedCortesia } : {}),
    ...(resolvedIsVitalicia !== undefined ? { isVitalicia: resolvedIsVitalicia } : {}),
    ...(resolvedIsPro !== undefined ? { isPro: resolvedIsPro } : {}),
    ...(input.active !== undefined ? { active: Boolean(input.active) } : {}),
    planCode: planCodeClean,
    planLabel: String(input.planLabel || 'Versión Gratuita').trim().slice(0, 80) || 'Versión Gratuita',
    status: derivedStatus,
    expiresAt: input.expiresAt === undefined ? null : input.expiresAt,
    lastKey: String(input.lastKey ?? existing?.lastKey ?? '').trim().toUpperCase().slice(0, 40),
    updatedAt: Number(input.updatedAt ?? now) || now,
    revoked: Boolean(input.revoked),
    revokedAt: input.revokedAt === undefined ? (existing?.revokedAt ?? null) : input.revokedAt,
    blocked: blockedVal,
    blockedAt: input.blockedAt === undefined ? (existing?.blockedAt ?? null) : input.blockedAt,
    trialActive: Boolean(input.trialActive),
    adminAssigned: Boolean(input.adminAssigned),
    promo_colega_usada:
      input.promo_colega_usada !== undefined
        ? Boolean(input.promo_colega_usada)
        : Boolean(existing?.promo_colega_usada),
    fecha_activacion_colega:
      input.fecha_activacion_colega !== undefined
        ? input.fecha_activacion_colega
        : existing?.fecha_activacion_colega ?? null,
    ...(input.linkedEmail || existing?.linkedEmail
      ? {
          linkedEmail: String(input.linkedEmail ?? existing?.linkedEmail ?? '')
            .trim()
            .toLowerCase()
            .slice(0, 160),
        }
      : {}),
    ...(resolvedTallerNombre
      ? {
          tallerNombre: resolvedTallerNombre,
          nombreTaller: resolvedTallerNombre,
        }
      : {}),
    ...(input.tallerResponsable !== undefined || existing?.tallerResponsable
      ? {
          tallerResponsable: String(input.tallerResponsable ?? existing?.tallerResponsable ?? '')
            .trim()
            .slice(0, 120),
        }
      : {}),
    ...(input.tallerWhatsapp !== undefined || existing?.tallerWhatsapp
      ? {
          tallerWhatsapp: String(input.tallerWhatsapp ?? existing?.tallerWhatsapp ?? '')
            .trim()
            .slice(0, 40),
        }
      : {}),
    ...(resolvedEstado ? { estado: resolvedEstado } : {}),
    ...(resolvedMunicipio ? { municipio: resolvedMunicipio } : {}),
    ...(resolvedUbicacion ? { ubicacion: resolvedUbicacion } : {}),
    ...(input.termsAcceptedAt !== undefined || existing?.termsAcceptedAt !== undefined
      ? {
          termsAcceptedAt:
            input.termsAcceptedAt !== undefined
              ? input.termsAcceptedAt
              : existing?.termsAcceptedAt ?? null,
        }
      : {}),
    ...(input.preferredTheme || existing?.preferredTheme
      ? {
          preferredTheme:
            input.preferredTheme === 'light' || input.preferredTheme === 'dark'
              ? input.preferredTheme
              : existing?.preferredTheme,
        }
      : {}),
    ...(input.preferredSkin || existing?.preferredSkin
      ? {
          preferredSkin:
            input.preferredSkin === 'basica' ||
            input.preferredSkin === 'navidena' ||
            input.preferredSkin === 'ejecutiva' ||
            input.preferredSkin === 'industrial'
              ? input.preferredSkin
              : existing?.preferredSkin,
        }
      : {}),
    ...(input.preferredSkinVariant || existing?.preferredSkinVariant
      ? {
          preferredSkinVariant: String(
            input.preferredSkinVariant || existing?.preferredSkinVariant || 'default'
          ).slice(0, 24),
        }
      : {}),
    ...(input.homeMenuLayout !== undefined || existing?.homeMenuLayout !== undefined
      ? {
          homeMenuLayout:
            input.homeMenuLayout !== undefined ? input.homeMenuLayout : existing?.homeMenuLayout,
        }
      : {}),
  };

  const resolvedOwnerUid =
    auth.currentUser?.uid ||
    (existing as (CloudDeviceRecord & { ownerUid?: string }) | null)?.ownerUid ||
    `free_${safeId}`;

  const withOwner = {
    ...base,
    ownerUid: resolvedOwnerUid,
  };

  return cleanForFirestore(withOwner as CloudDeviceRecord);
}

function buildSafeAdminKeyRecord(rec: AdminKeyRecord): AdminKeyRecord {
  const cleanId = toSafeKeyRecordId(rec.id);
  const cleanDeviceId = toSafeDocId(rec.deviceId);
  const base: AdminKeyRecord = {
    id: cleanId,
    cliente: String(rec.cliente || 'Cliente sin nombre').trim().slice(0, 120) || 'Cliente sin nombre',
    deviceId: cleanDeviceId,
    planLabel: String(rec.planLabel || 'PRO').trim().slice(0, 120) || 'PRO',
    dias:
      typeof rec.dias === 'number' && Number.isFinite(rec.dias)
        ? Math.max(0, Math.min(3650, Math.round(rec.dias)))
        : null,
    key: String(rec.key || '').trim().toUpperCase().slice(0, 40),
    createdAt: Number(rec.createdAt) || Date.now(),
    expiresAt: rec.expiresAt === undefined ? null : rec.expiresAt,
    revoked: Boolean(rec.revoked),
    revokedAt: rec.revokedAt === undefined ? null : rec.revokedAt,
    ...(rec.linkedEmail
      ? { linkedEmail: String(rec.linkedEmail).trim().toLowerCase().slice(0, 160) }
      : {}),
  };
  return cleanForFirestore(base);
}

function normalizeEmail(raw: unknown): string {
  return String(raw || '').trim().toLowerCase();
}

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

function randomHex(byteLen = 16): string {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const arr = new Uint8Array(byteLen);
    globalThis.crypto.getRandomValues(arr);
    return Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let out = '';
  for (let i = 0; i < byteLen * 2; i++) {
    out += Math.floor(Math.random() * 16).toString(16);
  }
  return out;
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof globalThis.crypto?.subtle !== 'undefined') {
    const data = new TextEncoder().encode(text);
    const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback determinista de 64 hex para entornos HTTP locales sin crypto.subtle
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;
  let h4 = 0xc2b2ae35;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (ch * 31), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ (ch ^ (i << 3)), 0x27d4eb2f) >>> 0;
  }
  return (
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    h3.toString(16).padStart(8, '0') +
    h4.toString(16).padStart(8, '0') +
    (h1 ^ h3).toString(16).padStart(8, '0') +
    (h2 ^ h4).toString(16).padStart(8, '0') +
    (h1 ^ h4).toString(16).padStart(8, '0') +
    (h2 ^ h3).toString(16).padStart(8, '0')
  );
}

function buildNormalizedSnapshot(params: {
  rawDevices: CloudDeviceRecord[];
  rawAdminKeys: AdminKeyRecord[];
  revokedKeysList: string[];
  blockedDeviceIds: Set<string>;
  now?: number;
  device?: CloudDeviceRecord | null;
}): CloudSyncSnapshot {
  const now = params.now ?? Date.now();
  const safeRevokedList = safeArray<unknown>(params.revokedKeysList);
  const safeRawAdminKeys = safeArray<AdminKeyRecord>(params.rawAdminKeys);
  const safeRawDevices = safeArray<CloudDeviceRecord>(params.rawDevices);

  const revokedKeysSet = new Set(
    safeRevokedList
      .map((k) => (typeof k === 'string' ? k.trim().toUpperCase() : ''))
      .filter(Boolean)
  );
  for (const k of safeRawAdminKeys) {
    if (k && typeof k === 'object' && k.revoked && typeof k.key === 'string' && k.key.trim()) {
      revokedKeysSet.add(k.key.trim().toUpperCase());
    }
  }

  const devicesMap = new Map<string, CloudDeviceRecord>();
  for (const d of safeRawDevices) {
    if (!d || typeof d !== 'object' || typeof d.deviceId !== 'string' || !d.deviceId.trim()) continue;
    const normId = toSafeDocId(normalizeDeviceIdInput(d.deviceId));
    const normExpiresAt =
      d.expiresAt === null || d.expiresAt === undefined ? null : toFiniteTimestamp(d.expiresAt);
    const normLastSeenAt = toFiniteTimestamp(d.lastSeenAt) ?? toFiniteTimestamp(d.updatedAt) ?? now;
    const normUpdatedAt = toFiniteTimestamp(d.updatedAt) ?? normLastSeenAt;
    const isBlocked = Boolean(d.blocked || d.planCode === 'BLOCKED' || params.blockedDeviceIds.has(normId));
    const unassignedTrial = !isBlocked && !d.revoked && isUnassignedAutoTrialDevice(d);
    const expired = Boolean(d.proActive && normExpiresAt !== null && normExpiresAt <= now);
    const lastKeyUpper = String(d.lastKey || '').trim().toUpperCase();
    const keyIsRevoked = Boolean(lastKeyUpper && revokedKeysSet.has(lastKeyUpper));
    const isRevoked = Boolean(d.revoked || d.planCode === 'REVOKED' || keyIsRevoked);
    const isNonProPlan =
      isBlocked ||
      unassignedTrial ||
      isRevoked ||
      d.planCode === 'FREE' ||
      d.planCode === 'REVOKED' ||
      d.planCode === 'BLOCKED' ||
      d.planCode === 'SESSION_MOVED';

    const effectivePro = isNonProPlan || expired ? false : Boolean(d.proActive);
    const normalized: CloudDeviceRecord = {
      ...d,
      deviceId: normId,
      activeDays: safeArray<unknown>(d.activeDays).filter((x): x is string => typeof x === 'string'),
      lastSeenAt: normLastSeenAt,
      updatedAt: normUpdatedAt,
      expiresAt: normExpiresAt,
      blocked: isBlocked,
      revoked: isBlocked || isRevoked,
      status: isBlocked ? 'blocked' : effectivePro ? 'pro' : 'free',
      ...(isBlocked
        ? { planCode: 'BLOCKED', planLabel: 'Bloqueado', expiresAt: null }
        : isRevoked && d.planCode !== 'FREE' && d.planCode !== 'REVOKED'
          ? {
              planCode: 'FREE',
              planLabel: 'Versión Gratuita',
              expiresAt: null,
              trialActive: false,
              adminAssigned: false,
            }
          : unassignedTrial
            ? {
                planCode: 'FREE',
                planLabel: 'Versión Gratuita',
                expiresAt: null,
                trialActive: false,
                adminAssigned: false,
              }
            : {}),
      proActive: effectivePro,
    };
    devicesMap.set(normId, normalized);
  }

  const devices = Array.from(devicesMap.values()).sort((a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0));

  const adminKeys = safeRawAdminKeys
    .filter((k): k is AdminKeyRecord => Boolean(k && typeof k === 'object' && typeof k.deviceId === 'string' && k.deviceId.trim()))
    .map((k) => {
      const normDev = toSafeDocId(normalizeDeviceIdInput(k.deviceId));
      const devRec = devicesMap.get(normDev);
      const nk = String(k.key || '').trim().toUpperCase();
      const mergedRevoked = Boolean(k.revoked || (nk && revokedKeysSet.has(nk)));
      return {
        ...k,
        deviceId: normDev,
        key: nk,
        createdAt: toFiniteTimestamp(k.createdAt) ?? now,
        expiresAt: k.expiresAt === null || k.expiresAt === undefined ? null : toFiniteTimestamp(k.expiresAt),
        revoked: mergedRevoked,
        ...(devRec?.linkedEmail && !k.linkedEmail ? { linkedEmail: devRec.linkedEmail } : {}),
      };
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 100);

  const stats = computeUsageStats30d(devices, now);
  return {
    devices,
    adminKeys,
    revokedKeys: Array.from(revokedKeysSet),
    stats,
    serverTime: now,
    ...(params.device !== undefined ? { device: params.device } : {}),
  };
}

async function fetchAllCollectionsSnapshot(
  now = Date.now(),
  device?: CloudDeviceRecord | null
): Promise<CloudSyncSnapshot> {
  let rawDevices: CloudDeviceRecord[] = [];
  let rawAdminKeys: AdminKeyRecord[] = [];
  let revokedKeysList: string[] = [];
  const blockedDeviceIds = new Set<string>();

  try {
    const snap = await getDocsFromServer(query(collection(db, 'devices'), limit(2000)));
    rawDevices = snap.docs.map((d) => d.data() as CloudDeviceRecord);
  } catch (err) {
    if (isFirestoreOfflineError(err)) throw err;
    handleFirestoreError(err, OperationType.LIST, 'devices');
  }

  try {
    const snap = await getDocsFromServer(query(collection(db, 'adminKeys'), limit(2000)));
    rawAdminKeys = snap.docs.map((d) => d.data() as AdminKeyRecord);
  } catch (err) {
    if (isFirestoreOfflineError(err)) throw err;
    handleFirestoreError(err, OperationType.LIST, 'adminKeys');
  }

  try {
    const snap = await getDocsFromServer(query(collection(db, 'revokedKeys'), limit(2000)));
    revokedKeysList = snap.docs
      .map((d) => String((d.data() as { key?: string }).key || d.id || '').trim().toUpperCase())
      .filter(Boolean);
  } catch (err) {
    if (isFirestoreOfflineError(err)) throw err;
    handleFirestoreError(err, OperationType.LIST, 'revokedKeys');
  }

  try {
    const snap = await getDocsFromServer(query(collection(db, 'blockedDevices'), limit(2000)));
    for (const d of snap.docs) {
      const id = toSafeDocId(String((d.data() as { deviceId?: string }).deviceId || d.id || ''));
      if (id) blockedDeviceIds.add(id);
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) throw err;
    handleFirestoreError(err, OperationType.LIST, 'blockedDevices');
  }

  return buildNormalizedSnapshot({
    rawDevices,
    rawAdminKeys,
    revokedKeysList,
    blockedDeviceIds,
    now,
    device,
  });
}

export interface LiveCloudDevicesServerResult {
  ok: boolean;
  count: number;
  devices: CloudDeviceRecord[];
  serverTime: number;
  errorCode?: string;
  errorMessage?: string;
  isPermissionDenied?: boolean;
  isOffline?: boolean;
}

export async function fetchLiveCloudDevicesFromServer(): Promise<LiveCloudDevicesServerResult> {
  const now = Date.now();
  try {
    const snapshot = await getDocsFromServer(collection(db, 'devices'));
    const rawDevices = snapshot.docs.map((d) => ({
      ...(d.data() as CloudDeviceRecord),
      deviceId: (d.data() as CloudDeviceRecord)?.deviceId || d.id,
    }));
    const normalized = buildNormalizedSnapshot({
      rawDevices,
      rawAdminKeys: [],
      revokedKeysList: [],
      blockedDeviceIds: new Set<string>(),
      now,
    });
    return {
      ok: true,
      count: snapshot.size,
      devices: normalized.devices,
      serverTime: now,
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const message = err instanceof Error ? err.message : String(err || 'Error de conexión');
    return {
      ok: false,
      count: 0,
      devices: [],
      serverTime: now,
      errorCode: code || undefined,
      errorMessage: message,
      isPermissionDenied: isFirestorePermissionDeniedError(err),
      isOffline: isFirestoreOfflineError(err),
    };
  }
}

export interface DeepHistoricalFirestoreScanResult {
  ok: boolean;
  totalUnique: number;
  rawRecordsScanned: number;
  mergedDuplicatesCount: number;
  devices: CloudDeviceRecord[];
  sourceCollectionsByDeviceId: Record<string, HistoricalCollectionName[]>;
  perCollectionCounts: Record<string, number>;
  collectionsWithData: HistoricalCollectionName[];
  failedCollections: Array<{ collection: HistoricalCollectionName; code: string; message: string }>;
  syncedAt: number;
  allPermissionDenied?: boolean;
  isOffline?: boolean;
  isQuotaExceeded?: boolean;
}

/**
 * Escanea en paralelo TODAS las colecciones históricas y actuales de Firestore
 * (`devices`, `usuarios`, `users`, `talleres`, `accounts`, `equipos`, `subscribers`,
 * `suscripciones`, `analytics`, `activity`, `adminKeys`, `blockedDevices`) sin modificar
 * ni eliminar ningún usuario real, deduplicando por `deviceId`, `uid`, `id` y `email`.
 */
export async function fetchDeepHistoricalFirestoreRegistry(): Promise<DeepHistoricalFirestoreScanResult> {
  const now = Date.now();
  const perCollectionCounts: Record<string, number> = {};
  const collectionsWithData: HistoricalCollectionName[] = [];
  const failedCollections: Array<{
    collection: HistoricalCollectionName;
    code: string;
    message: string;
  }> = [];
  const normalizedRecords: NormalizedHistoricalRecord[] = [];

  const results = await Promise.allSettled(
    HISTORICAL_USER_COLLECTIONS.map(async (colName) => {
      const colQuery = query(collection(db, colName), limit(2000));
      let snap;
      try {
        snap = await getDocsFromServer(colQuery);
      } catch (serverErr) {
        if (isFirestoreOfflineError(serverErr)) {
          snap = await getDocs(colQuery);
        } else {
          throw serverErr;
        }
      }
      const docs = snap.docs.map((docSnap) => ({
        id: docSnap.id,
        data: docSnap.data(),
      }));
      return { colName, docs };
    })
  );

  let permissionDeniedCount = 0;
  let offlineCount = 0;
  let quotaExceededCount = 0;
  let succeededCount = 0;

  for (let i = 0; i < results.length; i++) {
    const colName = HISTORICAL_USER_COLLECTIONS[i];
    const settled = results[i];
    if (settled.status === 'fulfilled') {
      succeededCount++;
      const docs = settled.value.docs;
      perCollectionCounts[colName] = docs.length;
      if (docs.length > 0) {
        collectionsWithData.push(colName);
      }
      for (const item of docs) {
        const norm = normalizeHistoricalFirestoreDoc(colName, item.id, item.data, now);
        if (norm) {
          normalizedRecords.push(norm);
        }
      }
    } else {
      const err = settled.reason;
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || 'unknown')
          : 'unknown';
      const message = err instanceof Error ? err.message : String(err || 'Error de lectura');
      if (isFirestorePermissionDeniedError(err)) permissionDeniedCount++;
      if (isFirestoreOfflineError(err)) offlineCount++;
      if (isFirestoreQuotaExceededError(err)) {
        quotaExceededCount++;
        markFirestoreQuotaExceeded();
      }
      failedCollections.push({
        collection: colName,
        code,
        message,
      });
    }
  }

  const consolidated = mergeAndDeduplicateHistoricalRecords(normalizedRecords, now);

  return {
    ok: succeededCount > 0,
    totalUnique: consolidated.devices.length,
    rawRecordsScanned: consolidated.rawRecordsScanned,
    mergedDuplicatesCount: consolidated.mergedDuplicatesCount,
    devices: consolidated.devices,
    sourceCollectionsByDeviceId: consolidated.sourceCollectionsByDeviceId,
    perCollectionCounts,
    collectionsWithData,
    failedCollections,
    syncedAt: now,
    allPermissionDenied:
      succeededCount === 0 && permissionDeniedCount > 0 && permissionDeniedCount === failedCollections.length,
    isOffline: succeededCount === 0 && offlineCount > 0,
    isQuotaExceeded: quotaExceededCount > 0,
  };
}

async function readServerDoc<T>(colName: string, docId: string): Promise<T | null> {
  const path = `${colName}/${docId}`;
  const ref = doc(db, colName, docId);
  try {
    const snap = await getDocFromServer(ref);
    return snap.exists() ? (snap.data() as T) : null;
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      try {
        const cached = await getDoc(ref);
        return cached.exists() ? (cached.data() as T) : null;
      } catch {
        throw err;
      }
    }
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchCloudDevicesState(): Promise<CloudSyncSnapshot | null> {
  if (FIREBASE_DB_URL.trim()) {
    return await fetchRtdbSnapshot(FIREBASE_DB_URL, Date.now());
  }
  if (!isFirebaseAdminUser()) {
    return null;
  }
  try {
    return await fetchAllCollectionsSnapshot(Date.now());
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
      return null;
    }
    if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) return null;
    throw err;
  }
}

const PENDING_CLOUD_DEVICE_SYNC_KEY = 'aluminero_pending_device_reg_v1';

export interface PendingCloudDeviceSyncPayload {
  deviceId: string;
  cliente?: string;
  deviceLabel?: string;
  eventType?: 'open' | 'heartbeat' | 'license_sync';
  minutesDelta?: number;
  trialActive?: boolean;
  trialExpiresAt?: number | null;
  tallerNombre?: string;
  tallerResponsable?: string;
  tallerWhatsapp?: string;
  estado?: string;
  municipio?: string;
  ubicacion?: string;
  termsAcceptedAt?: number | null;
  queuedAt: number;
}

export function savePendingCloudDeviceSync(
  payload: Omit<PendingCloudDeviceSyncPayload, 'queuedAt'>
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const item: PendingCloudDeviceSyncPayload = {
      ...payload,
      queuedAt: Date.now(),
    };
    window.localStorage.setItem(PENDING_CLOUD_DEVICE_SYNC_KEY, JSON.stringify(item));
  } catch {
    // Ignorar cuota de almacenamiento
  }
}

export function loadPendingCloudDeviceSync(): PendingCloudDeviceSyncPayload | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(PENDING_CLOUD_DEVICE_SYNC_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingCloudDeviceSyncPayload;
    if (!parsed || typeof parsed.deviceId !== 'string' || !parsed.deviceId.trim()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingCloudDeviceSync(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(PENDING_CLOUD_DEVICE_SYNC_KEY);
  } catch {
    // ignore
  }
}

export function buildLeanFreeDeviceUpdatePayload(params: {
  cliente?: string;
  tallerNombre?: string;
  tallerResponsable?: string;
  tallerWhatsapp?: string;
  estado?: string;
  municipio?: string;
  ubicacion?: string;
  deviceLabel?: string;
  termsAcceptedAt?: number | null;
  lastSeenAt: number;
  totalSessions: number;
  totalMinutes: number;
  activeDays: string[];
  cotizacionesUsadas?: number;
}): Record<string, unknown> {
  const tallerClean = String(params.tallerNombre || params.cliente || '').trim().slice(0, 120);
  const updateObj: Record<string, unknown> = {
    cliente: tallerClean,
    deviceLabel: String(params.deviceLabel || 'Navegador Web').trim().slice(0, 80) || 'Navegador Web',
    lastSeenAt: params.lastSeenAt,
    ultimaConexion: params.lastSeenAt,
    totalSessions: Math.max(0, Math.min(1_000_000, Math.round(params.totalSessions || 1))),
    totalMinutes: Math.max(0, Math.min(100_000_000, Math.round(params.totalMinutes || 1))),
    activeDays: Array.isArray(params.activeDays) ? params.activeDays.slice(-60) : [],
    updatedAt: params.lastSeenAt,
    plan: 'gratis',
  };
  if (typeof params.cotizacionesUsadas === 'number' && Number.isFinite(params.cotizacionesUsadas)) {
    updateObj.cotizacionesUsadas = Math.max(0, Math.min(100_000, Math.round(params.cotizacionesUsadas)));
  }
  if (tallerClean) {
    updateObj.tallerNombre = tallerClean;
    updateObj.nombreTaller = tallerClean;
  }
  if (params.tallerResponsable && params.tallerResponsable.trim()) {
    updateObj.tallerResponsable = params.tallerResponsable.trim().slice(0, 120);
  }
  if (params.tallerWhatsapp && params.tallerWhatsapp.trim()) {
    updateObj.tallerWhatsapp = params.tallerWhatsapp.trim().slice(0, 40);
  }
  if (params.estado && params.estado.trim()) {
    updateObj.estado = params.estado.trim().slice(0, 60);
  }
  if (params.municipio && params.municipio.trim()) {
    updateObj.municipio = params.municipio.trim().slice(0, 100);
  }
  if (params.ubicacion && params.ubicacion.trim()) {
    updateObj.ubicacion = params.ubicacion.trim().slice(0, 200);
  }
  if (typeof params.termsAcceptedAt === 'number' && Number.isFinite(params.termsAcceptedAt)) {
    updateObj.termsAcceptedAt = params.termsAcceptedAt;
  }
  return cleanForFirestore(updateObj);
}

export async function syncDeviceToCloud(params: {
  deviceId: string;
  cliente?: string;
  deviceLabel?: string;
  eventType?: 'open' | 'heartbeat' | 'license_sync';
  minutesDelta?: number;
  trialActive?: boolean;
  trialExpiresAt?: number | null;
  licencia?: LicenciaState | null;
  tallerNombre?: string;
  tallerResponsable?: string;
  tallerWhatsapp?: string;
  estado?: string;
  municipio?: string;
  ubicacion?: string;
  termsAcceptedAt?: number | null;
  cotizacionesUsadas?: number;
}): Promise<CloudSyncSnapshot | null> {
  if (FIREBASE_DB_URL.trim()) {
    return await syncDeviceRtdb(FIREBASE_DB_URL, params);
  }
  const normId = toSafeDocId(normalizeDeviceIdInput(params.deviceId));
  if (!normId) return null;

  // Registro silencioso inmediato en registro local (para usuarios nuevos/gratuitos y PRO, incluso offline)
  const silentNow = Date.now();
  const silentTaller = String(params.tallerNombre || params.cliente || '').trim().slice(0, 120);
  const silentProActive = Boolean(
    params.licencia?.active &&
      (params.licencia.expiresAt === null || params.licencia.expiresAt > silentNow)
  );
  upsertLocalDeviceRegistryEntry({
    deviceId: normId,
    cliente: silentTaller || undefined,
    tallerNombre: silentTaller || undefined,
    nombreTaller: silentTaller || undefined,
    tallerResponsable: params.tallerResponsable,
    tallerWhatsapp: params.tallerWhatsapp,
    estado: params.estado,
    municipio: params.municipio,
    ubicacion: params.ubicacion,
    deviceLabel: params.deviceLabel || 'Navegador Web',
    lastSeenAt: silentNow,
    ultimaConexion: silentNow,
    proActive: silentProActive,
    plan: silentProActive ? 'pro' : 'gratis',
    planCode: silentProActive ? params.licencia?.planCode || 'PRO' : 'FREE',
    planLabel: silentProActive ? params.licencia?.planLabel || 'PRO' : 'Versión Gratuita',
    status: silentProActive ? 'pro' : 'free',
    expiresAt: silentProActive ? (params.licencia?.expiresAt ?? null) : null,
    lastKey: silentProActive ? (params.licencia?.activatedKey || '') : '',
    trialActive: Boolean(params.trialActive),
    adminAssigned: Boolean(params.licencia?.adminAssigned),
    updatedAt: silentNow,
  });

  // Si estamos sin conexión, encolar el registro/latido localmente para sincronizar al reconectar
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    savePendingCloudDeviceSync({
      deviceId: normId,
      cliente: params.cliente,
      deviceLabel: params.deviceLabel,
      eventType: params.eventType,
      minutesDelta: params.minutesDelta,
      trialActive: params.trialActive,
      trialExpiresAt: params.trialExpiresAt,
      tallerNombre: params.tallerNombre,
      tallerResponsable: params.tallerResponsable,
      tallerWhatsapp: params.tallerWhatsapp,
      estado: params.estado,
      municipio: params.municipio,
      ubicacion: params.ubicacion,
      termsAcceptedAt: params.termsAcceptedAt,
    });
    return null;
  }

  // Registro y latido automático para dispositivos en Modo Gratuito sin sesión de Google
  if (!isFirebaseSignedIn()) {
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const firstSeenKey = `aluminero_first_seen_v1_${normId}`;
    const sessionsKey = `aluminero_free_sessions_v1_${normId}`;
    const createdCloudKey = `aluminero_free_cloud_created_v1_${normId}`;
    let firstSeenAt = now;
    let totalSessions = 1;
    let alreadyCreatedInCloud = false;
    try {
      const storedFirst = Number(localStorage.getItem(firstSeenKey) || '0');
      if (storedFirst >= 1577836800000 && storedFirst <= now) {
        firstSeenAt = storedFirst;
      } else {
        localStorage.setItem(firstSeenKey, String(now));
      }
      const prevSessions = Math.max(0, Number(localStorage.getItem(sessionsKey) || '0') || 0);
      totalSessions = params.eventType === 'open' ? prevSessions + 1 : Math.max(1, prevSessions);
      localStorage.setItem(sessionsKey, String(totalSessions));
      alreadyCreatedInCloud = localStorage.getItem(createdCloudKey) === '1';
    } catch {
      // Ignorar si localStorage no está disponible
    }

    const tallerClean = String(params.tallerNombre || params.cliente || '').trim().slice(0, 120);
    const freeRecord = buildSafeDeviceRecord(
      {
        deviceId: normId,
        cliente: tallerClean,
        tallerNombre: tallerClean || undefined,
        nombreTaller: tallerClean || undefined,
        tallerResponsable: params.tallerResponsable,
        tallerWhatsapp: params.tallerWhatsapp,
        estado: params.estado,
        municipio: params.municipio,
        ubicacion: params.ubicacion,
        termsAcceptedAt: params.termsAcceptedAt,
        deviceLabel: params.deviceLabel || 'Navegador Web',
        firstSeenAt,
        lastSeenAt: now,
        ultimaConexion: now,
        totalSessions,
        totalMinutes: Math.max(1, totalSessions),
        ...(typeof params.cotizacionesUsadas === 'number' && Number.isFinite(params.cotizacionesUsadas)
          ? { cotizacionesUsadas: Math.max(0, Math.round(params.cotizacionesUsadas)) }
          : {}),
        activeDays: [today],
        proActive: false,
        plan: 'gratis',
        planCode: 'FREE',
        planLabel: 'Versión Gratuita',
        status: 'free',
        expiresAt: null,
        lastKey: '',
        updatedAt: now,
        revoked: false,
        revokedAt: null,
        blocked: false,
        blockedAt: null,
        trialActive: false,
        adminAssigned: false,
        promo_colega_usada: false,
        fecha_activacion_colega: null,
      },
      null,
      now
    );

    const leanUpdate = buildLeanFreeDeviceUpdatePayload({
      cliente: params.cliente,
      tallerNombre: params.tallerNombre,
      tallerResponsable: params.tallerResponsable,
      tallerWhatsapp: params.tallerWhatsapp,
      estado: params.estado,
      municipio: params.municipio,
      ubicacion: params.ubicacion,
      deviceLabel: params.deviceLabel,
      termsAcceptedAt: params.termsAcceptedAt,
      lastSeenAt: now,
      totalSessions,
      totalMinutes: Math.max(1, totalSessions),
      activeDays: [today],
      cotizacionesUsadas: params.cotizacionesUsadas,
    });

    const devRef = doc(db, 'devices', normId);
    try {
      if (alreadyCreatedInCloud) {
        try {
          await updateDoc(devRef, leanUpdate);
        } catch (updErr) {
          const code = String((updErr as { code?: unknown })?.code || '').toLowerCase();
          if (code === 'not-found') {
            await setDoc(devRef, freeRecord, { merge: true });
          } else {
            throw updErr;
          }
        }
      } else {
        try {
          await setDoc(devRef, freeRecord, { merge: true });
        } catch (createErr) {
          if (isFirestorePermissionDeniedError(createErr)) {
            // El documento ya existía en Firestore con otro firstSeenAt o campos previos: actualizar solo llaves permitidas
            await updateDoc(devRef, leanUpdate);
          } else {
            throw createErr;
          }
        }
      }
      try {
        localStorage.setItem(createdCloudKey, '1');
      } catch {
        // ignore
      }
      clearPendingCloudDeviceSync();
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        savePendingCloudDeviceSync({
          deviceId: normId,
          cliente: params.cliente,
          deviceLabel: params.deviceLabel,
          eventType: params.eventType,
          minutesDelta: params.minutesDelta,
          tallerNombre: params.tallerNombre,
          tallerResponsable: params.tallerResponsable,
          tallerWhatsapp: params.tallerWhatsapp,
          estado: params.estado,
          municipio: params.municipio,
          ubicacion: params.ubicacion,
          termsAcceptedAt: params.termsAcceptedAt,
        });
      } else {
        console.warn('[Aluminero Pro] Registro/latido gratuito en Firestore no completado:', err);
      }
    }
    return null;
  }

  try {
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const eventType = params.eventType || 'open';
    const isAdmin = isFirebaseAdminUser();

    let existing: CloudDeviceRecord | null = null;
    try {
      existing = await readServerDoc<CloudDeviceRecord>('devices', normId);
    } catch (readErr) {
      if (!isFirestorePermissionDeniedError(readErr) && !isFirestoreOfflineError(readErr)) {
        throw readErr;
      }
    }
    const blockedDoc = isAdmin
      ? await readServerDoc<{ deviceId: string; blockedAt: number }>('blockedDevices', normId)
      : null;

    const cleanLicKey = String(params.licencia?.activatedKey || '').trim().toUpperCase();
    const safeLicKey = cleanLicKey ? toSafeDocId(cleanLicKey) : '';
    const revokedKeyDoc =
      isAdmin && safeLicKey
        ? await readServerDoc<{ key: string; revokedAt: number }>('revokedKeys', safeLicKey)
        : null;

    const activeDaysSet = new Set<string>(Array.isArray(existing?.activeDays) ? existing.activeDays : []);
    activeDaysSet.add(today);
    const activeDays = Array.from(activeDaysSet).sort().slice(-60);

    const minsDelta = Math.max(
      0,
      Math.min(15, Number(params.minutesDelta ?? (eventType === 'open' ? 1 : 0)) || 0)
    );
    const sessionsDelta = eventType === 'open' ? 1 : 0;

    let proActive = existing?.proActive ?? false;
    let planCode = existing?.planCode ?? 'FREE';
    let planLabel = existing?.planLabel ?? 'Versión Gratuita';
    let expiresAt: number | null = existing?.expiresAt ?? null;
    let updatedAt = existing?.updatedAt ?? now;
    let revoked = Boolean(existing?.revoked || existing?.planCode === 'REVOKED');
    let revokedAt: number | null = existing?.revokedAt ?? null;
    let blocked = Boolean(existing?.blocked || existing?.planCode === 'BLOCKED' || blockedDoc);
    let blockedAt: number | null = existing?.blockedAt ?? blockedDoc?.blockedAt ?? null;
    let trialActive = Boolean(existing?.trialActive);
    let adminAssigned = Boolean(existing?.adminAssigned);
    let lastKey = existing?.lastKey || '';

    const submittedKeyRevoked = Boolean(revokedKeyDoc);
    const hasValidNonRevokedKey = Boolean(
      cleanLicKey && !submittedKeyRevoked && validateActivationKey(normId, cleanLicKey).ok
    );
    const clientActivatedAt = Number(params.licencia?.activatedAt || 0);
    const deviceLockedByRevocation =
      revoked && (submittedKeyRevoked || !cleanLicKey || (revokedAt ?? updatedAt) >= clientActivatedAt);

    const existingHasExplicitFullAccess = Boolean(
      existing &&
        !blocked &&
        !revoked &&
        (existing.plan === 'vitalicia' ||
          existing.plan === 'pro' ||
          existing.tipo === 'prueba_gratis' ||
          existing.cortesia === true ||
          existing.isVitalicia === true ||
          existing.isPro === true)
    );
    const incomingHasExplicitFullAccess = Boolean(
      params.licencia &&
        params.licencia.active !== false &&
        (params.licencia.plan === 'vitalicia' ||
          params.licencia.plan === 'pro' ||
          params.licencia.tipo === 'prueba_gratis' ||
          params.licencia.cortesia === true ||
          params.licencia.isVitalicia === true ||
          params.licencia.isPro === true)
    );

    if (blocked) {
      proActive = false;
      planCode = 'BLOCKED';
      planLabel = 'Bloqueado';
      expiresAt = null;
      revoked = true;
      revokedAt = revokedAt ?? now;
      blocked = true;
      blockedAt = blockedAt ?? now;
      trialActive = false;
      adminAssigned = false;
    } else if (submittedKeyRevoked || deviceLockedByRevocation) {
      proActive = false;
      planCode = 'FREE';
      planLabel = 'Versión Gratuita';
      expiresAt = null;
      revoked = true;
      revokedAt = revokedAt ?? now;
      trialActive = false;
      adminAssigned = false;
      if (cleanLicKey && !lastKey) lastKey = cleanLicKey;
    } else if (existing?.planCode === 'SESSION_MOVED' && clientActivatedAt <= (existing.updatedAt ?? 0)) {
      proActive = false;
      planCode = 'SESSION_MOVED';
      planLabel = existing.planLabel;
      expiresAt = null;
      trialActive = false;
      adminAssigned = false;
    } else if (eventType === 'license_sync') {
      if (
        params.licencia &&
        (params.licencia.active || incomingHasExplicitFullAccess) &&
        (hasValidNonRevokedKey || adminAssigned || incomingHasExplicitFullAccess)
      ) {
        proActive =
          params.licencia.plan === 'vitalicia' ||
          params.licencia.isVitalicia === true ||
          params.licencia.expiresAt === null ||
          params.licencia.expiresAt === undefined ||
          params.licencia.expiresAt > now;
        planCode = String(
          params.licencia.planCode ||
            (params.licencia.cortesia || params.licencia.tipo === 'prueba_gratis' ? 'P' : 'V')
        );
        planLabel = String(
          params.licencia.planLabel ||
            (params.licencia.cortesia || params.licencia.tipo === 'prueba_gratis'
              ? 'PRO · Cortesía'
              : 'PRO · Vitalicia')
        );
        expiresAt = params.licencia.expiresAt ?? null;
        revoked = false;
        revokedAt = null;
        trialActive = planCode === 'G';
        if (incomingHasExplicitFullAccess) adminAssigned = true;
        if (cleanLicKey) lastKey = cleanLicKey;
      } else if (!existingHasExplicitFullAccess) {
        proActive = false;
        planCode = 'FREE';
        planLabel = 'Versión Gratuita';
        expiresAt = null;
        trialActive = false;
        adminAssigned = false;
      }
      updatedAt = now;
    } else if (params.licencia && (params.licencia.active || incomingHasExplicitFullAccess)) {
      const serverHasNewerDecision = existing && existing.updatedAt > clientActivatedAt + 1000;
      if (
        !serverHasNewerDecision &&
        (hasValidNonRevokedKey || incomingHasExplicitFullAccess) &&
        (!existing || !existing.revoked)
      ) {
        proActive =
          params.licencia.plan === 'vitalicia' ||
          params.licencia.isVitalicia === true ||
          params.licencia.expiresAt === null ||
          params.licencia.expiresAt === undefined ||
          params.licencia.expiresAt > now;
        planCode = String(
          params.licencia.planCode ||
            (params.licencia.cortesia || params.licencia.tipo === 'prueba_gratis' ? 'P' : 'V')
        );
        planLabel = String(
          params.licencia.planLabel ||
            (params.licencia.cortesia || params.licencia.tipo === 'prueba_gratis'
              ? 'PRO · Cortesía'
              : 'PRO · Vitalicia')
        );
        expiresAt = params.licencia.expiresAt ?? null;
        updatedAt = Math.max(updatedAt, clientActivatedAt || now);
        revoked = false;
        revokedAt = null;
        trialActive = planCode === 'G';
        if (incomingHasExplicitFullAccess) adminAssigned = true;
        if (cleanLicKey) lastKey = cleanLicKey;
      } else if (existingHasExplicitFullAccess) {
        proActive = true;
      }
    } else if (!existing) {
      proActive = false;
      planCode = 'FREE';
      planLabel = 'Versión Gratuita';
      expiresAt = null;
      updatedAt = now;
      revoked = false;
      revokedAt = null;
      trialActive = false;
      adminAssigned = false;
    } else if (existingHasExplicitFullAccess) {
      // Nunca degradar un dispositivo con bandera Vitalicia / PRO / Cortesía en Firestore
      proActive = true;
      if (planCode === 'FREE') {
        planCode = existing.cortesia || existing.tipo === 'prueba_gratis' ? 'P' : 'V';
      }
      if (!planLabel || planLabel === 'Versión Gratuita') {
        planLabel =
          existing.cortesia || existing.tipo === 'prueba_gratis'
            ? 'PRO · Cortesía'
            : 'PRO · Vitalicia';
      }
    } else if (
      isUnassignedAutoTrialDevice({
        lastKey,
        adminAssigned,
        trialActive,
        planCode,
        proActive,
        plan: existing.plan,
        tipo: existing.tipo,
        cortesia: existing.cortesia,
        isVitalicia: existing.isVitalicia,
        isPro: existing.isPro,
      })
    ) {
      proActive = false;
      planCode = 'FREE';
      planLabel = 'Versión Gratuita';
      expiresAt = null;
      trialActive = false;
      adminAssigned = false;
    } else if (existing.trialActive && existing.expiresAt !== null && existing.expiresAt <= now) {
      proActive = false;
      planCode = 'FREE';
      planLabel = 'Versión Gratuita';
      expiresAt = null;
      trialActive = false;
    }

    if (
      proActive &&
      expiresAt !== null &&
      expiresAt <= now &&
      existing?.plan !== 'vitalicia' &&
      existing?.isVitalicia !== true &&
      params.licencia?.plan !== 'vitalicia' &&
      params.licencia?.isVitalicia !== true
    ) {
      proActive = false;
    }

    const clienteClean =
      typeof params.cliente === 'string' && params.cliente.trim()
        ? params.cliente.trim().slice(0, 120)
        : existing?.cliente || '';

    const labelClean =
      typeof params.deviceLabel === 'string' && params.deviceLabel.trim()
        ? params.deviceLabel.trim().slice(0, 80)
        : existing?.deviceLabel || 'Navegador Web';

    const storedFirstSeen = (() => {
      try {
        const v = Number(localStorage.getItem(`aluminero_first_seen_v1_${normId}`) || '0');
        return v >= 1577836800000 && v <= now ? v : null;
      } catch {
        return null;
      }
    })();

    const authEmailClean =
      auth.currentUser?.email && isValidEmailFormat(normalizeEmail(auth.currentUser.email))
        ? normalizeEmail(auth.currentUser.email)
        : undefined;

    const resolvedLinkedEmail =
      params.licencia?.linkedEmail && isValidEmailFormat(normalizeEmail(params.licencia.linkedEmail))
        ? normalizeEmail(params.licencia.linkedEmail)
        : existing?.linkedEmail || authEmailClean;

    const nextRecord = buildSafeDeviceRecord(
      {
        deviceId: normId,
        cliente: clienteClean,
        deviceLabel: labelClean,
        firstSeenAt: existing?.firstSeenAt ?? storedFirstSeen ?? now,
        lastSeenAt: now,
        totalSessions: (existing?.totalSessions ?? 0) + sessionsDelta,
        totalMinutes: (existing?.totalMinutes ?? 0) + minsDelta,
        ...(typeof params.cotizacionesUsadas === 'number' && Number.isFinite(params.cotizacionesUsadas)
          ? {
              cotizacionesUsadas: Math.max(
                existing?.cotizacionesUsadas ?? 0,
                Math.round(params.cotizacionesUsadas)
              ),
            }
          : {}),
        activeDays,
        proActive,
        plan:
          params.licencia?.plan ||
          existing?.plan ||
          (proActive && expiresAt === null ? 'vitalicia' : proActive ? 'pro' : 'gratis'),
        tipo: params.licencia?.tipo || existing?.tipo,
        cortesia:
          params.licencia?.cortesia !== undefined
            ? params.licencia.cortesia
            : existing?.cortesia,
        isVitalicia:
          params.licencia?.isVitalicia !== undefined
            ? params.licencia.isVitalicia
            : existing?.isVitalicia,
        isPro:
          params.licencia?.isPro !== undefined
            ? params.licencia.isPro
            : existing?.isPro ?? (proActive ? true : undefined),
        planCode,
        planLabel,
        expiresAt,
        lastKey,
        updatedAt,
        revoked,
        revokedAt,
        blocked,
        blockedAt,
        trialActive,
        adminAssigned,
        promo_colega_usada:
          Boolean(existing?.promo_colega_usada) || isColleaguePromoPlan(planCode, null, lastKey),
        fecha_activacion_colega:
          existing?.fecha_activacion_colega ??
          (isColleaguePromoPlan(planCode, null, lastKey)
            ? params.licencia?.activatedAt ?? now
            : null),
        linkedEmail: resolvedLinkedEmail,
        tallerNombre:
          typeof params.tallerNombre === 'string' && params.tallerNombre.trim()
            ? params.tallerNombre.trim().slice(0, 120)
            : existing?.tallerNombre,
        tallerResponsable:
          typeof params.tallerResponsable === 'string' && params.tallerResponsable.trim()
            ? params.tallerResponsable.trim().slice(0, 120)
            : existing?.tallerResponsable,
        tallerWhatsapp:
          typeof params.tallerWhatsapp === 'string' && params.tallerWhatsapp.trim()
            ? params.tallerWhatsapp.trim().slice(0, 40)
            : existing?.tallerWhatsapp,
        estado:
          typeof params.estado === 'string' && params.estado.trim()
            ? params.estado.trim().slice(0, 60)
            : existing?.estado,
        municipio:
          typeof params.municipio === 'string' && params.municipio.trim()
            ? params.municipio.trim().slice(0, 100)
            : existing?.municipio,
        ubicacion:
          typeof params.ubicacion === 'string' && params.ubicacion.trim()
            ? params.ubicacion.trim().slice(0, 200)
            : existing?.ubicacion,
        termsAcceptedAt:
          typeof params.termsAcceptedAt === 'number' && Number.isFinite(params.termsAcceptedAt)
            ? params.termsAcceptedAt
            : existing?.termsAcceptedAt,
      },
      existing,
      now
    );

    const devPath = `devices/${normId}`;
    const devRef = doc(db, 'devices', normId);
    try {
      await setDoc(devRef, nextRecord, { merge: true });
      clearPendingCloudDeviceSync();
    } catch (err) {
      if (isFirestorePermissionDeniedError(err) && auth.currentUser?.uid) {
        // Si el documento existía previamente como 'free_<deviceId>', actualizar solo campos permitidos por regla de dueño
        try {
          const ownerPatch: Record<string, unknown> = cleanForFirestore({
            ownerUid: auth.currentUser.uid,
            cliente: clienteClean,
            ...(nextRecord.tallerNombre
              ? { tallerNombre: nextRecord.tallerNombre, nombreTaller: nextRecord.tallerNombre }
              : {}),
            ...(nextRecord.tallerResponsable ? { tallerResponsable: nextRecord.tallerResponsable } : {}),
            ...(nextRecord.tallerWhatsapp ? { tallerWhatsapp: nextRecord.tallerWhatsapp } : {}),
            ...(nextRecord.estado ? { estado: nextRecord.estado } : {}),
            ...(nextRecord.municipio ? { municipio: nextRecord.municipio } : {}),
            ...(nextRecord.ubicacion ? { ubicacion: nextRecord.ubicacion } : {}),
            ...(typeof nextRecord.termsAcceptedAt === 'number'
              ? { termsAcceptedAt: nextRecord.termsAcceptedAt }
              : {}),
            ...(resolvedLinkedEmail ? { linkedEmail: resolvedLinkedEmail } : {}),
            deviceLabel: labelClean,
            lastSeenAt: now,
            ultimaConexion: now,
            totalSessions: nextRecord.totalSessions,
            totalMinutes: nextRecord.totalMinutes,
            ...(typeof nextRecord.cotizacionesUsadas === 'number'
              ? { cotizacionesUsadas: nextRecord.cotizacionesUsadas }
              : {}),
            activeDays: nextRecord.activeDays,
            updatedAt: now,
          });
          await updateDoc(devRef, ownerPatch);
          clearPendingCloudDeviceSync();
        } catch (patchErr) {
          if (isFirestoreOfflineError(patchErr)) {
            savePendingCloudDeviceSync({
              deviceId: normId,
              cliente: params.cliente,
              deviceLabel: params.deviceLabel,
              eventType: params.eventType,
              minutesDelta: params.minutesDelta,
              tallerNombre: params.tallerNombre,
              tallerResponsable: params.tallerResponsable,
              tallerWhatsapp: params.tallerWhatsapp,
              estado: params.estado,
              municipio: params.municipio,
              ubicacion: params.ubicacion,
              termsAcceptedAt: params.termsAcceptedAt,
            });
          }
          return null;
        }
      } else if (isFirestoreOfflineError(err)) {
        savePendingCloudDeviceSync({
          deviceId: normId,
          cliente: params.cliente,
          deviceLabel: params.deviceLabel,
          eventType: params.eventType,
          minutesDelta: params.minutesDelta,
          tallerNombre: params.tallerNombre,
          tallerResponsable: params.tallerResponsable,
          tallerWhatsapp: params.tallerWhatsapp,
          estado: params.estado,
          municipio: params.municipio,
          ubicacion: params.ubicacion,
          termsAcceptedAt: params.termsAcceptedAt,
        });
        return null;
      } else if (isFirestorePermissionDeniedError(err)) {
        return null;
      } else {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, devPath);
      }
    }

    // Evitar lecturas masivas de 4 colecciones en cada apertura/registro;
    // el Panel Admin sincroniza explícitamente bajo demanda al pulsar "Actualizar Nube".
    return null;
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
      return null;
    }
    if (isFirestoreOfflineError(err)) {
      savePendingCloudDeviceSync({
        deviceId: normId,
        cliente: params.cliente,
        deviceLabel: params.deviceLabel,
        eventType: params.eventType,
        minutesDelta: params.minutesDelta,
        tallerNombre: params.tallerNombre,
        tallerResponsable: params.tallerResponsable,
        tallerWhatsapp: params.tallerWhatsapp,
        estado: params.estado,
        municipio: params.municipio,
        ubicacion: params.ubicacion,
        termsAcceptedAt: params.termsAcceptedAt,
      });
      return null;
    }
    if (isFirestorePermissionDeniedError(err)) return null;
    throw err;
  }
}

export async function flushPendingCloudDeviceSync(
  licencia?: LicenciaState | null
): Promise<boolean> {
  const pending = loadPendingCloudDeviceSync();
  if (!pending) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    await syncDeviceToCloud({
      deviceId: pending.deviceId,
      cliente: pending.cliente,
      deviceLabel: pending.deviceLabel || detectDeviceLabel(),
      eventType: pending.eventType || 'open',
      minutesDelta: pending.minutesDelta ?? 0,
      trialActive: pending.trialActive,
      trialExpiresAt: pending.trialExpiresAt,
      tallerNombre: pending.tallerNombre,
      tallerResponsable: pending.tallerResponsable,
      tallerWhatsapp: pending.tallerWhatsapp,
      estado: pending.estado,
      municipio: pending.municipio,
      ubicacion: pending.ubicacion,
      termsAcceptedAt: pending.termsAcceptedAt,
      licencia: licencia ?? null,
    });
    return loadPendingCloudDeviceSync() === null;
  } catch {
    return false;
  }
}

export interface DeviceStatusVerifyResult {
  ok: boolean;
  offline?: boolean;
  existsInCloud?: boolean;
  hasValidAssignment?: boolean;
  adminAssigned?: boolean;
  revoked?: boolean;
  keyRevoked?: boolean;
  blocked?: boolean;
  expired?: boolean;
  sessionMoved?: boolean;
  proActive?: boolean;
  planCode?: string;
  planLabel?: string;
  expiresAt?: number | null;
  revokedKeys?: string[];
  device?: CloudDeviceRecord | null;
  devices?: CloudDeviceRecord[];
  adminKeys?: AdminKeyRecord[];
  stats?: UsageStats30d;
  serverTime?: number;
}

export async function verifyDeviceStatusInCloud(params: {
  deviceId: string;
  activatedKey?: string;
}): Promise<DeviceStatusVerifyResult> {
  if (FIREBASE_DB_URL.trim()) {
    return await verifyDeviceRtdb(FIREBASE_DB_URL, params);
  }
  if (!isFirebaseSignedIn()) {
    return { ok: false, offline: true };
  }
  const normId = toSafeDocId(normalizeDeviceIdInput(params.deviceId));
  if (!normId) {
    return { ok: false, offline: true };
  }

  try {
    const now = Date.now();
    const cleanKey = String(params.activatedKey || '').trim().toUpperCase();
    const safeKey = cleanKey ? toSafeDocId(cleanKey) : '';
    const isAdmin = isFirebaseAdminUser();

    const [existing, blockedDoc, revokedKeyDoc] = await Promise.all([
      readServerDoc<CloudDeviceRecord>('devices', normId),
      isAdmin
        ? readServerDoc<{ deviceId: string; blockedAt: number }>('blockedDevices', normId)
        : Promise.resolve(null),
      isAdmin && safeKey
        ? readServerDoc<{ key: string; revokedAt: number }>('revokedKeys', safeKey)
        : Promise.resolve(null),
    ]);

    const existsInCloud = Boolean(existing);
    const keyRevoked = Boolean(revokedKeyDoc);
    const isBlocked = Boolean(existing?.blocked || existing?.planCode === 'BLOCKED' || blockedDoc);
    const deviceRevoked = Boolean(existing?.revoked || existing?.planCode === 'REVOKED');
    const sessionMoved = existing?.planCode === 'SESSION_MOVED';
    const expired = Boolean(existing && existing.expiresAt !== null && existing.expiresAt !== undefined && existing.expiresAt <= now);

    let latestDevice = existing;

    if (isBlocked && existing && (!existing.blocked || existing.planCode !== 'BLOCKED')) {
      const updated = buildSafeDeviceRecord(
        {
          ...existing,
          deviceId: normId,
          proActive: false,
          planCode: 'BLOCKED',
          planLabel: 'Bloqueado',
          expiresAt: null,
          revoked: true,
          revokedAt: existing.revokedAt ?? now,
          blocked: true,
          blockedAt: existing.blockedAt ?? blockedDoc?.blockedAt ?? now,
          trialActive: false,
          adminAssigned: false,
          updatedAt: now,
        },
        existing,
        now
      );
      try {
        await setDoc(doc(db, 'devices', normId), updated);
        latestDevice = updated;
      } catch (err) {
        if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
          handleFirestoreError(err, OperationType.UPDATE, `devices/${normId}`);
        }
      }
    } else if (keyRevoked && existing && !existing.revoked) {
      const updated = buildSafeDeviceRecord(
        {
          ...existing,
          deviceId: normId,
          proActive: false,
          planCode: 'FREE',
          planLabel: 'Versión Gratuita',
          status: 'free',
          expiresAt: null,
          revoked: true,
          revokedAt: now,
          trialActive: false,
          adminAssigned: false,
          updatedAt: now,
        },
        existing,
        now
      );
      try {
        await setDoc(doc(db, 'devices', normId), updated);
        latestDevice = updated;
      } catch (err) {
        if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
          handleFirestoreError(err, OperationType.UPDATE, `devices/${normId}`);
        }
      }
    } else if (existing && !deviceRevoked && isUnassignedAutoTrialDevice(existing)) {
      const updated = buildSafeDeviceRecord(
        {
          ...existing,
          deviceId: normId,
          proActive: false,
          planCode: 'FREE',
          planLabel: 'Versión Gratuita',
          expiresAt: null,
          trialActive: false,
          adminAssigned: false,
          updatedAt: now,
        },
        existing,
        now
      );
      try {
        await setDoc(doc(db, 'devices', normId), updated);
        latestDevice = updated;
      } catch (err) {
        if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
          handleFirestoreError(err, OperationType.UPDATE, `devices/${normId}`);
        }
      }
    } else if (existing && existing.trialActive && expired && existing.proActive) {
      const updated = buildSafeDeviceRecord(
        {
          ...existing,
          deviceId: normId,
          proActive: false,
          planCode: 'FREE',
          planLabel: 'Versión Gratuita',
          expiresAt: null,
          trialActive: false,
          updatedAt: now,
        },
        existing,
        now
      );
      try {
        await setDoc(doc(db, 'devices', normId), updated);
        latestDevice = updated;
      } catch (err) {
        if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
          handleFirestoreError(err, OperationType.UPDATE, `devices/${normId}`);
        }
      }
    }

    const hasExplicitFullAccessFlag = Boolean(
      latestDevice &&
        (latestDevice.plan === 'vitalicia' ||
          latestDevice.plan === 'pro' ||
          latestDevice.tipo === 'prueba_gratis' ||
          latestDevice.cortesia === true ||
          latestDevice.isVitalicia === true ||
          latestDevice.isPro === true)
    );
    const hasValidAssignment = Boolean(
      latestDevice &&
        (String(latestDevice.lastKey || '').trim() ||
          latestDevice.adminAssigned ||
          hasExplicitFullAccessFlag)
    );
    const isLifetimeVitalicia = Boolean(
      latestDevice && (latestDevice.plan === 'vitalicia' || latestDevice.isVitalicia === true)
    );
    const effectivePro = Boolean(
      latestDevice &&
        hasValidAssignment &&
        !isBlocked &&
        !keyRevoked &&
        !deviceRevoked &&
        !sessionMoved &&
        (!expired || isLifetimeVitalicia) &&
        (hasExplicitFullAccessFlag || (latestDevice.planCode !== 'FREE' && latestDevice.proActive))
    );

    const resolvedCloudPlanCode = isBlocked
      ? 'BLOCKED'
      : latestDevice?.planCode && latestDevice.planCode !== 'FREE'
        ? latestDevice.planCode
        : effectivePro
          ? latestDevice?.cortesia || latestDevice?.tipo === 'prueba_gratis'
            ? 'P'
            : 'V'
          : 'FREE';
    const resolvedCloudPlanLabel = isBlocked
      ? 'Bloqueado'
      : effectivePro &&
          (!latestDevice?.planLabel || latestDevice.planLabel === 'Versión Gratuita')
        ? latestDevice?.cortesia || latestDevice?.tipo === 'prueba_gratis'
          ? 'PRO · Cortesía'
          : 'PRO · Vitalicia'
        : latestDevice?.planLabel || 'Versión Gratuita';

    // Nunca ejecutar fetchAllCollectionsSnapshot en verificaciones periódicas de dispositivo:
    // solo validar el documento propio `devices/{normId}` para proteger la cuota diaria de 50k lecturas.
    return {
      ok: true,
      existsInCloud,
      hasValidAssignment,
      adminAssigned: Boolean(latestDevice?.adminAssigned || hasExplicitFullAccessFlag),
      blocked: isBlocked,
      revoked: keyRevoked || deviceRevoked || isBlocked,
      keyRevoked,
      expired: isLifetimeVitalicia ? false : expired,
      sessionMoved,
      proActive: effectivePro,
      planCode: resolvedCloudPlanCode,
      planLabel: resolvedCloudPlanLabel,
      expiresAt: isBlocked ? null : latestDevice?.expiresAt ?? null,
      device: latestDevice,
      serverTime: now,
    };
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
      return { ok: false, offline: true };
    }
    if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) {
      return { ok: false, offline: true };
    }
    throw err;
  }
}

export interface ActivateKeyCloudResult {
  ok: boolean;
  offline?: boolean;
  revoked?: boolean;
  error?: string;
  device?: CloudDeviceRecord | null;
  devices?: CloudDeviceRecord[];
  adminKeys?: AdminKeyRecord[];
  revokedKeys?: string[];
  stats?: UsageStats30d;
  serverTime?: number;
}

export async function activateKeyInCloud(params: {
  deviceId: string;
  key: string;
  planCode: string;
  planLabel: string;
  expiresAt: number | null;
  cliente?: string;
  deviceLabel?: string;
  linkedEmail?: string;
}): Promise<ActivateKeyCloudResult> {
  if (FIREBASE_DB_URL.trim()) {
    return await activateKeyRtdb(FIREBASE_DB_URL, params);
  }
  if (!isFirebaseSignedIn()) {
    return { ok: false, offline: true };
  }
  const normId = toSafeDocId(normalizeDeviceIdInput(params.deviceId));
  const cleanKey = String(params.key || '').trim().toUpperCase();
  if (!normId || !cleanKey) {
    return { ok: false, error: 'Clave o ID de equipo inválido.' };
  }

  try {
    const isAdmin = isFirebaseAdminUser();
    const safeKey = toSafeDocId(cleanKey);
    const revokedDoc = isAdmin ? await readServerDoc<{ key: string }>('revokedKeys', safeKey) : null;
    if (revokedDoc) {
      return {
        ok: false,
        revoked: true,
        error: 'Este código de activación fue revocado por el administrador y ya no puede utilizarse.',
      };
    }

    const adminKeysSnap = isAdmin
      ? await getDocs(query(collection(db, 'adminKeys'), limit(500)))
      : null;
    const matchingKeyRevoked = adminKeysSnap
      ? adminKeysSnap.docs.some((d) => {
          const k = d.data() as AdminKeyRecord;
          return String(k.key || '').trim().toUpperCase() === cleanKey && Boolean(k.revoked);
        })
      : false;
    if (matchingKeyRevoked) {
      return {
        ok: false,
        revoked: true,
        error: 'Este código de activación fue revocado por el administrador y ya no puede utilizarse.',
      };
    }

    const keyValidation = validateActivationKey(normId, cleanKey);
    if (!keyValidation.ok) {
      return {
        ok: false,
        error: keyValidation.error || 'La clave no corresponde a este ID de equipo.',
      };
    }

    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const existing = await readServerDoc<CloudDeviceRecord>('devices', normId);
    const activeDaysSet = new Set<string>(Array.isArray(existing?.activeDays) ? existing.activeDays : []);
    activeDaysSet.add(today);

    const planCode = String(params.planCode || 'M');
    const planLabel = String(params.planLabel || 'PRO');
    const expiresAt = params.expiresAt ?? null;
    const valid = expiresAt === null || expiresAt > now;
    const isColleague3d = isColleaguePromoPlan(planCode, keyValidation.customDays, cleanKey);

    // Validación estricta de uso único: si el ID ya usó su promoción Colega de 3 días, rechazar inmediatamente
    if (isColleague3d && Boolean(existing?.promo_colega_usada)) {
      return {
        ok: false,
        error: PROMO_COLEGA_ALREADY_USED_ERROR,
      };
    }

    const cleanLinkedEmail =
      typeof params.linkedEmail === 'string' && isValidEmailFormat(normalizeEmail(params.linkedEmail))
        ? normalizeEmail(params.linkedEmail)
        : '';

    const promoColegaUsedNext = Boolean(existing?.promo_colega_usada) || isColleague3d;
    const fechaActivacionColegaNext = isColleague3d
      ? existing?.fecha_activacion_colega ?? now
      : existing?.fecha_activacion_colega ?? null;

    const nextDevice = buildSafeDeviceRecord(
      {
        deviceId: normId,
        cliente:
          typeof params.cliente === 'string' && params.cliente.trim()
            ? params.cliente.trim()
            : existing?.cliente || '',
        deviceLabel:
          typeof params.deviceLabel === 'string' && params.deviceLabel.trim()
            ? params.deviceLabel.trim()
            : existing?.deviceLabel || 'Navegador Web',
        firstSeenAt: existing?.firstSeenAt ?? now,
        lastSeenAt: now,
        totalSessions: existing?.totalSessions ?? 1,
        totalMinutes: existing?.totalMinutes ?? 1,
        activeDays: Array.from(activeDaysSet).sort().slice(-60),
        proActive: valid,
        planCode,
        planLabel,
        expiresAt,
        lastKey: cleanKey,
        updatedAt: now,
        revoked: false,
        revokedAt: null,
        blocked: false,
        blockedAt: null,
        trialActive: planCode === 'G',
        adminAssigned: Boolean(existing?.adminAssigned),
        promo_colega_usada: promoColegaUsedNext,
        fecha_activacion_colega: fechaActivacionColegaNext,
        linkedEmail: cleanLinkedEmail || existing?.linkedEmail,
      },
      existing,
      now
    );

    const devPath = `devices/${normId}`;
    try {
      await setDoc(doc(db, 'devices', normId), nextDevice);
    } catch (err) {
      if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) {
        return { ok: false, offline: true };
      }
      handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, devPath);
    }

    if (cleanLinkedEmail && adminKeysSnap) {
      for (const d of adminKeysSnap.docs) {
        const kRec = d.data() as AdminKeyRecord;
        const kCode = String(kRec.key || '').trim().toUpperCase();
        const kDev = toSafeDocId(normalizeDeviceIdInput(kRec.deviceId || ''));
        if (kCode === cleanKey || kDev === normId) {
          try {
            await updateDoc(doc(db, 'adminKeys', d.id), { linkedEmail: cleanLinkedEmail });
          } catch {
            // no bloquear activación si algún registro histórico no admite update
          }
        }
      }
    }

    if (!isAdmin) {
      return {
        ok: true,
        device: nextDevice,
        serverTime: now,
      };
    }

    const snapshot = await fetchAllCollectionsSnapshot(now, nextDevice);
    return {
      ok: true,
      device: nextDevice,
      devices: snapshot.devices,
      adminKeys: snapshot.adminKeys,
      revokedKeys: snapshot.revokedKeys,
      stats: snapshot.stats,
      serverTime: snapshot.serverTime,
    };
  } catch (err) {
    if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) {
      return { ok: false, offline: true };
    }
    throw err;
  }
}

export async function updateDeviceLicenseInCloud(params: {
  deviceId: string;
  cliente?: string;
  planCode?: string;
  planLabel?: string;
  expiresAt?: number | null;
  key?: string;
  dias?: number | null;
  revoke?: boolean;
  block?: boolean;
  recordKeyOnly?: boolean;
  resetPromoColega?: boolean;
}): Promise<CloudSyncSnapshot | null> {
  if (FIREBASE_DB_URL.trim()) {
    return await updateDeviceLicenseRtdb(FIREBASE_DB_URL, params);
  }
  if (!isFirebaseAdminUser()) {
    return null;
  }
  const normId = toSafeDocId(normalizeDeviceIdInput(params.deviceId));
  if (!normId) return null;

  try {
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const existing = await readServerDoc<CloudDeviceRecord>('devices', normId);
    const activeDaysSet = new Set<string>(Array.isArray(existing?.activeDays) ? existing.activeDays : []);
    if (!existing) activeDaysSet.add(today);

    const clienteClean =
      typeof params.cliente === 'string' && params.cliente.trim()
        ? params.cliente.trim().slice(0, 120)
        : existing?.cliente || 'Cliente sin nombre';

    const existingEmail = existing?.linkedEmail;
    const isBlock = Boolean(params.block);
    const isRevoke = Boolean(params.revoke);
    const bodyKeyClean = params.key ? String(params.key).trim().toUpperCase().slice(0, 40) : '';

    const adminKeysSnap = await getDocs(query(collection(db, 'adminKeys'), limit(500)));
    const allAdminKeyEntries = adminKeysSnap.docs.map((d) => ({
      docId: d.id,
      data: d.data() as AdminKeyRecord,
    }));

    if (isBlock || isRevoke) {
      const keysToRevoke = new Set<string>();
      if (bodyKeyClean) keysToRevoke.add(bodyKeyClean);
      if (existing?.lastKey) {
        const prevKey = existing.lastKey.trim().toUpperCase();
        if (prevKey) keysToRevoke.add(prevKey);
      }

      for (const entry of allAdminKeyEntries) {
        const kRec = entry.data;
        const recDevId = toSafeDocId(normalizeDeviceIdInput(kRec.deviceId));
        const recKeyUpper = String(kRec.key || '').trim().toUpperCase();
        if (recDevId === normId || (bodyKeyClean && recKeyUpper === bodyKeyClean)) {
          if (recKeyUpper) keysToRevoke.add(recKeyUpper);
          try {
            const updatedKeyDoc = buildSafeAdminKeyRecord({
              ...kRec,
              id: entry.docId,
              revoked: true,
              revokedAt: now,
            });
            await setDoc(doc(db, 'adminKeys', entry.docId), updatedKeyDoc);
          } catch (err) {
            if (isFirestoreOfflineError(err)) return null;
            console.warn(`No se pudo actualizar adminKeys/${entry.docId} al revocar:`, err);
          }
        }
      }

      for (const rk of keysToRevoke) {
        const safeKeyId = toSafeDocId(rk).slice(0, 40);
        if (safeKeyId.length < 4) continue;
        try {
          await setDoc(doc(db, 'revokedKeys', safeKeyId), {
            key: safeKeyId,
            deviceId: normId,
            revokedAt: now,
          });
        } catch (err) {
          if (isFirestoreOfflineError(err)) return null;
          console.warn(`No se pudo registrar revokedKeys/${safeKeyId}:`, err);
        }
      }

      if (isBlock) {
        try {
          await setDoc(doc(db, 'blockedDevices', normId), {
            deviceId: normId,
            blockedAt: now,
          });
        } catch (err) {
          if (isFirestoreOfflineError(err)) return null;
          console.warn(`No se pudo registrar blockedDevices/${normId}:`, err);
        }

        const blockedDevice = buildSafeDeviceRecord(
          {
            deviceId: normId,
            cliente:
              clienteClean === 'Cliente sin nombre' && existing?.cliente
                ? existing.cliente
                : clienteClean,
            deviceLabel: existing?.deviceLabel || 'Equipo Remoto',
            firstSeenAt: existing?.firstSeenAt ?? now,
            lastSeenAt: existing?.lastSeenAt ?? now,
            totalSessions: existing?.totalSessions ?? 0,
            totalMinutes: existing?.totalMinutes ?? 0,
            activeDays: Array.from(activeDaysSet).sort().slice(-60),
            proActive: false,
            planCode: 'BLOCKED',
            planLabel: 'Bloqueado',
            status: 'blocked',
            expiresAt: null,
            lastKey: bodyKeyClean || existing?.lastKey || '',
            updatedAt: now,
            revoked: true,
            revokedAt: now,
            blocked: true,
            blockedAt: now,
            trialActive: false,
            adminAssigned: false,
            linkedEmail: existingEmail,
          },
          existing,
          now
        );
        try {
          await setDoc(doc(db, 'devices', normId), blockedDevice);
        } catch (err) {
          if (isFirestoreOfflineError(err)) return null;
          handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, `devices/${normId}`);
        }
        return await fetchAllCollectionsSnapshot(now, blockedDevice);
      } else {
        try {
          const existingBlocked = await readServerDoc<{ deviceId: string }>('blockedDevices', normId);
          if (existingBlocked) {
            await deleteDoc(doc(db, 'blockedDevices', normId));
          }
        } catch (err) {
          if (isFirestoreOfflineError(err)) return null;
          console.warn(`No se pudo limpiar blockedDevices/${normId}:`, err);
        }

        const revokedDevice = buildSafeDeviceRecord(
          {
            deviceId: normId,
            cliente:
              clienteClean === 'Cliente sin nombre' && existing?.cliente
                ? existing.cliente
                : clienteClean,
            deviceLabel: existing?.deviceLabel || 'Equipo Remoto',
            firstSeenAt: existing?.firstSeenAt ?? now,
            lastSeenAt: existing?.lastSeenAt ?? now,
            totalSessions: existing?.totalSessions ?? 0,
            totalMinutes: existing?.totalMinutes ?? 0,
            activeDays: Array.from(activeDaysSet).sort().slice(-60),
            proActive: false,
            planCode: 'FREE',
            planLabel: 'Versión Gratuita',
            status: 'free',
            expiresAt: null,
            lastKey: bodyKeyClean || existing?.lastKey || '',
            updatedAt: now,
            revoked: true,
            revokedAt: now,
            blocked: false,
            blockedAt: null,
            trialActive: false,
            adminAssigned: false,
            linkedEmail: existingEmail,
          },
          existing,
          now
        );
        try {
          await setDoc(doc(db, 'devices', normId), revokedDevice);
        } catch (err) {
          if (isFirestoreOfflineError(err)) return null;
          handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, `devices/${normId}`);
        }
        return await fetchAllCollectionsSnapshot(now, revokedDevice);
      }
    }

    // Activación o registro de clave
    if (bodyKeyClean) {
      const safeKeyId = toSafeDocId(bodyKeyClean).slice(0, 40);
      if (safeKeyId.length >= 4) {
        try {
          const existingRevKey = await readServerDoc<{ key: string }>('revokedKeys', safeKeyId);
          if (existingRevKey) {
            await deleteDoc(doc(db, 'revokedKeys', safeKeyId));
          }
        } catch (err) {
          if (!isFirestoreOfflineError(err)) {
            console.warn(`No se pudo limpiar revokedKeys/${safeKeyId}:`, err);
          }
        }
      }

      // Evita duplicados en adminKeys con la misma clave y equipo
      for (const entry of allAdminKeyEntries) {
        const oldRec = entry.data;
        if (
          toSafeDocId(normalizeDeviceIdInput(oldRec.deviceId)) === normId &&
          String(oldRec.key || '').trim().toUpperCase() === bodyKeyClean
        ) {
          try {
            await deleteDoc(doc(db, 'adminKeys', entry.docId));
          } catch (err) {
            if (!isFirestoreOfflineError(err)) {
              handleFirestoreError(err, OperationType.DELETE, `adminKeys/${entry.docId}`);
            }
          }
        }
      }

      const keyRecId = toSafeKeyRecordId(`ak-${now}-${Math.random().toString(36).slice(2, 6)}`);
      const safeKeyRec = buildSafeAdminKeyRecord({
        id: keyRecId,
        cliente: clienteClean,
        deviceId: normId,
        planLabel: String(params.planLabel || 'PRO'),
        dias: params.dias ?? null,
        key: bodyKeyClean,
        createdAt: now,
        expiresAt: params.expiresAt ?? null,
        revoked: false,
        revokedAt: null,
        ...(existingEmail ? { linkedEmail: existingEmail } : {}),
      });
      try {
        await setDoc(doc(db, 'adminKeys', keyRecId), safeKeyRec);
      } catch (err) {
        if (isFirestoreOfflineError(err)) return null;
        handleFirestoreError(err, OperationType.CREATE, `adminKeys/${keyRecId}`);
      }
    }

    let nextDevice: CloudDeviceRecord | null = existing;

    if (!params.recordKeyOnly) {
      try {
        const existingBlocked = await readServerDoc<{ deviceId: string }>('blockedDevices', normId);
        if (existingBlocked) {
          await deleteDoc(doc(db, 'blockedDevices', normId));
        }
      } catch (err) {
        if (!isFirestoreOfflineError(err)) {
          console.warn(`No se pudo limpiar blockedDevices/${normId}:`, err);
        }
      }

      if (params.resetPromoColega && !params.planCode && !params.key) {
        nextDevice = buildSafeDeviceRecord(
          {
            ...(existing || {
              deviceId: normId,
              cliente: clienteClean,
              deviceLabel: 'Equipo Remoto',
              firstSeenAt: now,
              lastSeenAt: now,
              totalSessions: 0,
              totalMinutes: 0,
              activeDays: Array.from(activeDaysSet).sort().slice(-60),
              proActive: false,
              planCode: 'FREE',
              planLabel: 'Versión Gratuita',
              status: 'free',
              expiresAt: null,
              lastKey: '',
              revoked: false,
              revokedAt: null,
              blocked: false,
              blockedAt: null,
              trialActive: false,
              adminAssigned: false,
            }),
            deviceId: normId,
            promo_colega_usada: false,
            fecha_activacion_colega: null,
            updatedAt: now,
          },
          existing,
          now
        );
      } else {
        const planCode = String(params.planCode || 'M');
        const isColleague3d = isColleaguePromoPlan(planCode, params.dias ?? null, bodyKeyClean);
        const promoColegaUsedNext = params.resetPromoColega
          ? false
          : Boolean(existing?.promo_colega_usada) || isColleague3d;
        const fechaActivacionColegaNext = params.resetPromoColega
          ? null
          : isColleague3d
            ? existing?.fecha_activacion_colega ?? now
            : existing?.fecha_activacion_colega ?? null;

        nextDevice = buildSafeDeviceRecord(
          {
            deviceId: normId,
            cliente:
              clienteClean === 'Cliente sin nombre' && existing?.cliente
                ? existing.cliente
                : clienteClean,
            deviceLabel: existing?.deviceLabel || 'Equipo Remoto',
            firstSeenAt: existing?.firstSeenAt ?? now,
            lastSeenAt: existing?.lastSeenAt ?? now,
            totalSessions: existing?.totalSessions ?? 0,
            totalMinutes: existing?.totalMinutes ?? 0,
            activeDays: Array.from(activeDaysSet).sort().slice(-60),
            proActive: true,
            planCode,
            planLabel: String(params.planLabel || 'PRO'),
            status: 'pro',
            expiresAt: params.expiresAt ?? null,
            lastKey: bodyKeyClean || existing?.lastKey || '',
            updatedAt: now,
            revoked: false,
            revokedAt: null,
            blocked: false,
            blockedAt: null,
            trialActive: planCode === 'G',
            adminAssigned: true,
            promo_colega_usada: promoColegaUsedNext,
            fecha_activacion_colega: fechaActivacionColegaNext,
            linkedEmail: existingEmail,
          },
          existing,
          now
        );
      }
      try {
        await setDoc(doc(db, 'devices', normId), nextDevice);
      } catch (err) {
        if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) return null;
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, `devices/${normId}`);
      }
    } else if (!existing) {
      nextDevice = buildSafeDeviceRecord(
        {
          deviceId: normId,
          cliente: clienteClean,
          deviceLabel: 'Pendiente de conexión',
          firstSeenAt: now,
          lastSeenAt: now,
          totalSessions: 0,
          totalMinutes: 0,
          activeDays: [today],
          proActive: false,
          planCode: 'FREE',
          planLabel: 'Versión Gratuita',
          expiresAt: null,
          lastKey: bodyKeyClean,
          updatedAt: now,
          revoked: false,
          revokedAt: null,
          blocked: false,
          blockedAt: null,
          trialActive: false,
          adminAssigned: false,
          linkedEmail: existingEmail,
        },
        null,
        now
      );
      try {
        await setDoc(doc(db, 'devices', normId), nextDevice);
      } catch (err) {
        if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) return null;
        handleFirestoreError(err, OperationType.CREATE, `devices/${normId}`);
      }
    } else if (bodyKeyClean) {
      nextDevice = buildSafeDeviceRecord(
        {
          ...existing,
          deviceId: normId,
          cliente: clienteClean !== 'Cliente sin nombre' ? clienteClean : existing.cliente,
          lastKey: bodyKeyClean,
          revoked: false,
          revokedAt: null,
          updatedAt: now,
          linkedEmail: existingEmail,
        },
        existing,
        now
      );
      try {
        await setDoc(doc(db, 'devices', normId), nextDevice);
      } catch (err) {
        if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) return null;
        handleFirestoreError(err, OperationType.UPDATE, `devices/${normId}`);
      }
    }

    return await fetchAllCollectionsSnapshot(now, nextDevice);
  } catch (err) {
    if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) return null;
    throw err;
  }
}

export interface PermanentCortesiaCloudResult {
  ok: boolean;
  deviceId: string;
  key: string;
  error?: string;
  snapshot?: CloudSyncSnapshot | null;
}

/**
 * Activa una licencia PRO Permanente ($0 MXN · plan: 'vitalicia', tipo: 'prueba_gratis', active: true)
 * en Firestore (`devices/{deviceId}`), garantizando sesión Firebase Auth válida (signInAnonymously
 * si auth.currentUser es null) y devolviendo el resultado o el error exacto si falla.
 */
export async function activatePermanentCortesiaInCloud(params: {
  deviceId: string;
  nota?: string;
  key: string;
  planLabel?: string;
}): Promise<PermanentCortesiaCloudResult> {
  const normId = toSafeDocId(normalizeDeviceIdInput(params.deviceId));
  const keyClean = String(params.key || '').trim().toUpperCase().slice(0, 40);
  if (!normId || normId.length < 3) {
    return {
      ok: false,
      deviceId: normId,
      key: keyClean,
      error: 'Escribe un ID de Equipo destino válido (mínimo 3 caracteres, letras, números y guiones).',
    };
  }

  try {
    if (!auth.currentUser) {
      await signInAnonymously(auth);
    }
  } catch (authErr) {
    const authCode =
      authErr && typeof authErr === 'object' && 'code' in authErr
        ? String((authErr as { code?: unknown }).code || '')
        : '';
    const authMsg = authErr instanceof Error ? authErr.message : String(authErr);
    return {
      ok: false,
      deviceId: normId,
      key: keyClean,
      error: `No se pudo iniciar sesión de Firebase Auth${authCode ? ` (${authCode})` : ''}: ${authMsg}`,
    };
  }

  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const planLabel = String(params.planLabel || 'PRO Permanente (Prueba / Cortesía)').trim().slice(0, 80);
  const cleanNota = String(params.nota || '').trim() || 'Prueba interna / Cortesía';
  const clienteLabel = `${cleanNota} · $0 MXN`.slice(0, 120);

  let existing: CloudDeviceRecord | null = null;
  try {
    existing = await readServerDoc<CloudDeviceRecord>('devices', normId);
  } catch {
    // Si la lectura previa no tiene permiso o el documento aún no existe, continuamos con creación limpia.
    existing = null;
  }

  const activeDaysSet = new Set<string>(Array.isArray(existing?.activeDays) ? existing.activeDays : []);
  if (activeDaysSet.size === 0) activeDaysSet.add(today);

  const safeRecord = buildSafeDeviceRecord(
    {
      deviceId: normId,
      cliente: clienteLabel,
      deviceLabel: existing?.deviceLabel || 'Equipo Remoto',
      firstSeenAt: existing?.firstSeenAt ?? now,
      lastSeenAt: existing?.lastSeenAt ?? now,
      totalSessions: existing?.totalSessions ?? 0,
      totalMinutes: existing?.totalMinutes ?? 0,
      activeDays: Array.from(activeDaysSet).sort().slice(-60),
      proActive: true,
      plan: 'vitalicia',
      tipo: 'prueba_gratis',
      active: true,
      planCode: 'P',
      planLabel,
      status: 'pro',
      expiresAt: null,
      lastKey: keyClean || existing?.lastKey || '',
      updatedAt: now,
      revoked: false,
      revokedAt: null,
      blocked: false,
      blockedAt: null,
      trialActive: false,
      adminAssigned: true,
      linkedEmail: existing?.linkedEmail,
    },
    existing,
    now
  );

  const ownerUid =
    existing?.ownerUid || auth.currentUser?.uid || `free_${normId}`;

  const firestorePayload = cleanForFirestore({
    ...safeRecord,
    ownerUid,
    plan: 'vitalicia',
    tipo: 'prueba_gratis',
    active: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'devices', normId), firestorePayload, { merge: true });
  } catch (writeErr) {
    const code =
      writeErr && typeof writeErr === 'object' && 'code' in writeErr
        ? String((writeErr as { code?: unknown }).code || '')
        : '';
    const msg = writeErr instanceof Error ? writeErr.message : String(writeErr);
    const adminHint =
      code === 'permission-denied' && !isFirebaseAdminUser()
        ? ' Inicia sesión con tu cuenta Google Admin en la barra superior para autorizar la escritura en Firestore.'
        : '';
    return {
      ok: false,
      deviceId: normId,
      key: keyClean,
      error: `Error al guardar en Firestore (${code || 'write-error'}): ${msg}.${adminHint}`.trim(),
    };
  }

  // Registrar clave y limpiar bloqueo si la sesión tiene privilegios de admin en Firestore
  if (isFirebaseAdminUser()) {
    try {
      const existingBlocked = await readServerDoc<{ deviceId: string }>('blockedDevices', normId);
      if (existingBlocked) {
        await deleteDoc(doc(db, 'blockedDevices', normId));
      }
    } catch {
      // no bloquear éxito principal
    }
    if (keyClean) {
      try {
        const keyRecId = toSafeKeyRecordId(`ak-test-${now}-${Math.random().toString(36).slice(2, 6)}`);
        const safeKeyRec = buildSafeAdminKeyRecord({
          id: keyRecId,
          cliente: clienteLabel,
          deviceId: normId,
          planLabel,
          dias: null,
          key: keyClean,
          createdAt: now,
          expiresAt: null,
          revoked: false,
          revokedAt: null,
          tipo: 'prueba_gratis',
          ...(existing?.linkedEmail ? { linkedEmail: existing.linkedEmail } : {}),
        });
        await setDoc(doc(db, 'adminKeys', keyRecId), safeKeyRec);
      } catch {
        // no bloquear éxito principal
      }
    }
    try {
      const snap = await fetchAllCollectionsSnapshot(now, {
        ...safeRecord,
        ownerUid,
        plan: 'vitalicia',
        tipo: 'prueba_gratis',
        active: true,
      });
      return { ok: true, deviceId: normId, key: keyClean, snapshot: snap };
    } catch {
      return { ok: true, deviceId: normId, key: keyClean, snapshot: null };
    }
  }

  return { ok: true, deviceId: normId, key: keyClean, snapshot: null };
}

export async function deleteAdminKeyInCloud(params: {
  id?: string;
  deviceId: string;
  key?: string;
  deleteDevice?: boolean;
}): Promise<CloudSyncSnapshot | null> {
  if (FIREBASE_DB_URL.trim()) {
    return await deleteAdminKeyRtdb(FIREBASE_DB_URL, params);
  }
  if (!isFirebaseAdminUser()) {
    return null;
  }
  const idClean = typeof params.id === 'string' ? params.id.trim() : '';
  const deviceClean = toSafeDocId(normalizeDeviceIdInput(String(params.deviceId || '')));
  const keyClean = typeof params.key === 'string' ? params.key.trim().toUpperCase() : '';
  const deleteDevice = Boolean(params.deleteDevice);

  if (!idClean && !deviceClean) return null;

  try {
    const adminKeysSnap = await getDocs(query(collection(db, 'adminKeys'), limit(500)));
    for (const d of adminKeysSnap.docs) {
      const item = d.data() as AdminKeyRecord;
      const itemDev = toSafeDocId(normalizeDeviceIdInput(item.deviceId));
      const itemKey = String(item.key || '').trim().toUpperCase();
      const shouldDelete =
        (idClean && (d.id === idClean || item.id === idClean)) ||
        (deleteDevice && deviceClean && itemDev === deviceClean) ||
        (deviceClean && keyClean && itemDev === deviceClean && itemKey === keyClean);
      if (shouldDelete) {
        try {
          await deleteDoc(doc(db, 'adminKeys', d.id));
        } catch (err) {
          if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
            handleFirestoreError(err, OperationType.DELETE, `adminKeys/${d.id}`);
          }
        }
      }
    }

    if (deleteDevice && deviceClean) {
      try {
        await deleteDoc(doc(db, 'devices', deviceClean));
      } catch (err) {
        if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
          handleFirestoreError(err, OperationType.DELETE, `devices/${deviceClean}`);
        }
      }
      try {
        await deleteDoc(doc(db, 'blockedDevices', deviceClean));
      } catch (err) {
        if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
          handleFirestoreError(err, OperationType.DELETE, `blockedDevices/${deviceClean}`);
        }
      }
    }

    return await fetchAllCollectionsSnapshot(Date.now());
  } catch (err) {
    if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) return null;
    throw err;
  }
}

/**
 * Optimización v1.0.68: eliminados los 4 listeners en tiempo real (`onSnapshot`) sobre
 * `devices`, `adminKeys`, `revokedKeys` y `blockedDevices` que agotaban la cuota diaria.
 * Ahora solo refleja el estado de sesión Admin; la carga de dispositivos se ejecuta bajo
 * demanda vía `getDocs` al abrir la sección o pulsar "Actualizar Nube".
 */
export function subscribeCloudDevices(
  _onSync: (snapshot: CloudSyncSnapshot) => void,
  onStatusChange?: (connected: boolean) => void
): () => void {
  if (FIREBASE_DB_URL.trim()) {
    return subscribeRtdbDevices(FIREBASE_DB_URL, _onSync, onStatusChange);
  }
  if (typeof window === 'undefined') {
    onStatusChange?.(false);
    return () => {};
  }

  let closed = false;
  const unsubAuth = subscribeFirebaseAuth((user) => {
    if (closed) return;
    onStatusChange?.(isFirebaseAdminUser(user));
  });

  return () => {
    closed = true;
    unsubAuth();
  };
}

export async function verifyAdminPasswordWithServer(
  password: string
): Promise<{ ok: boolean; offline?: boolean; error?: string }> {
  if (FIREBASE_DB_URL.trim()) {
    try {
      return await verifyAdminPasswordRtdb(FIREBASE_DB_URL, password);
    } catch {
      return { ok: false, offline: true };
    }
  }
  const candidate = password.trim();
  if (!candidate) {
    return { ok: false, error: 'Contraseña incorrecta' };
  }
  if (!isFirebaseAdminUser()) {
    return { ok: false, offline: true };
  }
  try {
    const cfg = await readServerDoc<{
      adminPasswordSalt?: string;
      adminPasswordHash?: string;
    }>('config', 'admin');
    if (cfg && cfg.adminPasswordSalt && cfg.adminPasswordHash) {
      const candidateHash = await sha256Hex(`${cfg.adminPasswordSalt}:${candidate}`);
      if (candidateHash === cfg.adminPasswordHash) {
        return { ok: true };
      }
      return { ok: false, error: 'Contraseña incorrecta' };
    }
    if (verifyAdminPassword(candidate)) {
      return { ok: true };
    }
    return { ok: false, error: 'Contraseña incorrecta' };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function resetAdminPasswordWithServer(
  pin: string,
  newPassword: string
): Promise<{ ok: boolean; offline?: boolean; error?: string }> {
  if (FIREBASE_DB_URL.trim()) {
    try {
      return await resetAdminPasswordRtdb(FIREBASE_DB_URL, pin, newPassword);
    } catch {
      return { ok: false, offline: true };
    }
  }
  const cleanPin = pin.trim();
  const cleanNew = newPassword.trim();
  if (!verifyRecoveryPin(cleanPin)) {
    return { ok: false, error: 'PIN de recuperación incorrecto' };
  }
  if (cleanNew.length < 4) {
    return { ok: false, error: 'La nueva contraseña debe tener al menos 4 caracteres' };
  }
  if (!isFirebaseAdminUser()) {
    return { ok: false, offline: true };
  }

  try {
    const salt = randomHex(16);
    const hash = await sha256Hex(`${salt}:${cleanNew}`);
    await setDoc(doc(db, 'config', 'admin'), {
      passwordSalt: salt,
      passwordHash: hash,
      updatedAt: Date.now(),
    });
    return { ok: true };
  } catch {
    return { ok: false, offline: true };
  }
}

export interface CloudAccountAuthResult {
  ok: boolean;
  offline?: boolean;
  sessionExpired?: boolean;
  error?: string;
  email?: string;
  sessionToken?: string;
  licencia?: LicenciaState | null;
  backup?: CloudAccountBackupPayload | null;
  lastBackedUpAt?: number | null;
  replacedPreviousDevice?: boolean;
  snapshot?: CloudSyncSnapshot;
}

export interface CloudAccountBackupResult {
  ok: boolean;
  offline?: boolean;
  sessionExpired?: boolean;
  error?: string;
  updatedAt?: number;
}

interface FirestoreCloudAccountDoc {
  ownerUid?: string;
  email: string;
  passwordSalt: string;
  passwordHash: string;
  activeDeviceId: string;
  sessionToken?: string | null;
  activeSessionToken?: string | null;
  licencia: {
    active: boolean;
    planCode: string;
    planLabel: string;
    expiresAt: number | null;
    activatedAt: number;
  } | null;
  backup: Record<string, unknown> | null;
  createdAt: number;
  updatedAt: number;
  lastBackedUpAt?: number | null;
}

function sanitizeBackupForFirestore(
  backup: CloudAccountBackupPayload | null | undefined
): Record<string, unknown> | null {
  if (!backup || typeof backup !== 'object') return null;
  const cleaned = cleanForFirestore(backup) as unknown as Record<string, unknown>;
  try {
    const size = JSON.stringify(cleaned).length;
    if (size > 850_000 && Array.isArray(cleaned.notas)) {
      cleaned.notas = (cleaned.notas as Array<Record<string, unknown>>).map((n) => {
        const copy = { ...n };
        delete copy.fotoDataUrl;
        return copy;
      });
    }
  } catch {
    // ignorar estimación de tamaño
  }
  return cleaned;
}

export async function registerCloudAccount(params: {
  email: string;
  password: string;
  deviceId: string;
  licencia: LicenciaState | null;
  backup: CloudAccountBackupPayload;
}): Promise<CloudAccountAuthResult> {
  if (FIREBASE_DB_URL.trim()) {
    return await registerCloudAccountRtdb(FIREBASE_DB_URL, params);
  }
  const email = normalizeEmail(params.email);
  const password = String(params.password || '');
  const deviceId = toSafeDocId(normalizeDeviceIdInput(params.deviceId));
  const now = Date.now();

  if (!isValidEmailFormat(email)) {
    return { ok: false, error: 'Ingresa un correo electrónico válido.' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'La contraseña debe tener al menos 6 caracteres.' };
  }
  if (!deviceId) {
    return { ok: false, error: 'ID de dispositivo requerido.' };
  }
  if (!isFirebaseSignedIn()) {
    return {
      ok: false,
      offline: true,
      error: 'Conecta tu cuenta de Google para activar el respaldo en la nube.',
    };
  }

  try {
    const accountId = await sha256Hex(email);
    const existingAcc = await readServerDoc<FirestoreCloudAccountDoc>('accounts', accountId);
    if (existingAcc) {
      return {
        ok: false,
        error: 'Este correo ya tiene una cuenta registrada. Usa "Iniciar sesión" para recuperar tu respaldo.',
      };
    }

    const lic = params.licencia ?? null;
    if (!isEligibleForCloudBackup(lic, false, now)) {
      return {
        ok: false,
        error: 'El respaldo en la nube es un beneficio exclusivo de los planes PRO de 90 días y 1 año.',
      };
    }

    const salt = randomHex(16);
    const hash = await sha256Hex(`${salt}:${password}`);
    const sessionToken = randomHex(24);
    const cleanLic = {
      active: true,
      planCode: String(lic!.planCode),
      planLabel: String(lic!.planLabel),
      expiresAt: lic!.expiresAt ?? null,
      activatedAt: Number(lic!.activatedAt || now),
    };
    const safeBackup = sanitizeBackupForFirestore(params.backup);

    const newAccount: FirestoreCloudAccountDoc = cleanForFirestore({
      ownerUid: auth.currentUser?.uid || '',
      email,
      passwordSalt: salt,
      passwordHash: hash,
      activeDeviceId: deviceId,
      sessionToken,
      licencia: cleanLic,
      backup: safeBackup,
      createdAt: now,
      updatedAt: now,
    });

    try {
      await setDoc(doc(db, 'accounts', accountId), newAccount);
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        return {
          ok: false,
          offline: true,
          error: 'Sin conexión con la base de datos en la nube.',
        };
      }
      handleFirestoreError(err, OperationType.CREATE, `accounts/${accountId}`);
    }

    const existingDev = await readServerDoc<CloudDeviceRecord>('devices', deviceId);
    const today = new Date(now).toISOString().slice(0, 10);
    const updatedDev = buildSafeDeviceRecord(
      {
        deviceId,
        cliente: existingDev?.cliente || '',
        deviceLabel: existingDev?.deviceLabel || detectDeviceLabel(),
        firstSeenAt: existingDev?.firstSeenAt ?? now,
        lastSeenAt: now,
        totalSessions: existingDev?.totalSessions ?? 1,
        totalMinutes: existingDev?.totalMinutes ?? 1,
        activeDays:
          Array.isArray(existingDev?.activeDays) && existingDev.activeDays.length > 0
            ? existingDev.activeDays
            : [today],
        proActive: true,
        planCode: cleanLic.planCode,
        planLabel: cleanLic.planLabel,
        expiresAt: cleanLic.expiresAt,
        lastKey: existingDev?.lastKey || '',
        updatedAt: now,
        revoked: false,
        revokedAt: null,
        blocked: false,
        blockedAt: null,
        trialActive: false,
        adminAssigned: true,
        linkedEmail: email,
      },
      existingDev,
      now
    );

    try {
      await setDoc(doc(db, 'devices', deviceId), updatedDev);
    } catch (err) {
      if (!isFirestoreOfflineError(err)) {
        handleFirestoreError(err, existingDev ? OperationType.UPDATE : OperationType.CREATE, `devices/${deviceId}`);
      }
    }

    const isAdmin = isFirebaseAdminUser();
    if (isAdmin) {
      const adminKeysSnap = await getDocs(query(collection(db, 'adminKeys'), limit(500)));
      for (const d of adminKeysSnap.docs) {
        const k = d.data() as AdminKeyRecord;
        if (toSafeDocId(normalizeDeviceIdInput(k.deviceId)) === deviceId) {
          try {
            await updateDoc(doc(db, 'adminKeys', d.id), { linkedEmail: email });
          } catch (err) {
            if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
              handleFirestoreError(err, OperationType.UPDATE, `adminKeys/${d.id}`);
            }
          }
        }
      }
    }

    const snapshot = isAdmin ? await fetchAllCollectionsSnapshot(now, updatedDev) : undefined;

    return {
      ok: true,
      email,
      sessionToken,
      licencia: cleanLic,
      lastBackedUpAt: safeBackup ? now : null,
      snapshot,
    };
  } catch (err) {
    if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) {
      return {
        ok: false,
        offline: true,
        error: 'Sin conexión o permisos suficientes con el servidor de respaldo en la nube.',
      };
    }
    throw err;
  }
}

export async function loginCloudAccount(params: {
  email: string;
  password: string;
  deviceId: string;
  licencia: LicenciaState | null;
}): Promise<CloudAccountAuthResult> {
  if (FIREBASE_DB_URL.trim()) {
    return await loginCloudAccountRtdb(FIREBASE_DB_URL, params);
  }
  const email = normalizeEmail(params.email);
  const password = String(params.password || '');
  const deviceId = toSafeDocId(normalizeDeviceIdInput(params.deviceId));
  const now = Date.now();

  if (!isValidEmailFormat(email) || !password || !deviceId) {
    return { ok: false, error: 'Ingresa tu correo y contraseña completos.' };
  }
  if (!isFirebaseSignedIn()) {
    return {
      ok: false,
      offline: true,
      error: 'Conecta tu cuenta de Google para sincronizar tu respaldo en la nube.',
    };
  }

  try {
    const accountId = await sha256Hex(email);
    const acc = await readServerDoc<FirestoreCloudAccountDoc>('accounts', accountId);
    if (!acc) {
      return { ok: false, error: 'Correo o contraseña incorrectos.' };
    }

    const expectedHash = await sha256Hex(`${acc.passwordSalt}:${password}`);
    if (expectedHash !== acc.passwordHash) {
      return { ok: false, error: 'Correo o contraseña incorrectos.' };
    }

    const accountLicValid = isEligibleForCloudBackup(acc.licencia, false, now);
    const clientLicValid = isEligibleForCloudBackup(params.licencia ?? null, false, now);
    const effectiveLic = accountLicValid
      ? acc.licencia
      : clientLicValid
        ? {
            active: true,
            planCode: String(params.licencia!.planCode),
            planLabel: String(params.licencia!.planLabel),
            expiresAt: params.licencia!.expiresAt ?? null,
            activatedAt: Number(params.licencia!.activatedAt || now),
          }
        : null;

    if (!effectiveLic) {
      return {
        ok: false,
        error: 'Tu plan PRO de 90 días o 1 año expiró o fue revocado. Activa un plan vigente para recuperar tu cuenta.',
      };
    }

    const prevDeviceId =
      acc.activeDeviceId && toSafeDocId(normalizeDeviceIdInput(acc.activeDeviceId)) !== deviceId
        ? toSafeDocId(normalizeDeviceIdInput(acc.activeDeviceId))
        : null;

    if (prevDeviceId) {
      const prevDev = await readServerDoc<CloudDeviceRecord>('devices', prevDeviceId);
      const movedRecord = buildSafeDeviceRecord(
        {
          deviceId: prevDeviceId,
          cliente: prevDev?.cliente || 'Cliente sin nombre',
          deviceLabel: prevDev?.deviceLabel || 'Equipo anterior',
          firstSeenAt: prevDev?.firstSeenAt ?? now,
          lastSeenAt: prevDev?.lastSeenAt ?? now,
          totalSessions: prevDev?.totalSessions ?? 1,
          totalMinutes: prevDev?.totalMinutes ?? 1,
          activeDays: Array.isArray(prevDev?.activeDays) ? prevDev.activeDays : [],
          proActive: false,
          planCode: 'SESSION_MOVED',
          planLabel: 'Sesión cerrada (iniciada en otro celular)',
          expiresAt: null,
          lastKey: '',
          updatedAt: now,
          revoked: false,
          blocked: false,
          trialActive: false,
          adminAssigned: false,
        },
        prevDev,
        now
      );
      try {
        await setDoc(doc(db, 'devices', prevDeviceId), movedRecord);
      } catch (err) {
        if (!isFirestoreOfflineError(err)) {
          handleFirestoreError(err, OperationType.UPDATE, `devices/${prevDeviceId}`);
        }
      }
    }

    const sessionToken = randomHex(24);
    try {
      await updateDoc(doc(db, 'accounts', accountId), cleanForFirestore({
        activeDeviceId: deviceId,
        sessionToken,
        updatedAt: now,
      }));
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        return {
          ok: false,
          offline: true,
          error: 'Sin conexión con la base de datos en la nube.',
        };
      }
      handleFirestoreError(err, OperationType.UPDATE, `accounts/${accountId}`);
    }

    const existingDev = await readServerDoc<CloudDeviceRecord>('devices', deviceId);
    const today = new Date(now).toISOString().slice(0, 10);
    const nextDev = buildSafeDeviceRecord(
      {
        deviceId,
        cliente: existingDev?.cliente || '',
        deviceLabel: existingDev?.deviceLabel || detectDeviceLabel(),
        firstSeenAt: existingDev?.firstSeenAt ?? now,
        lastSeenAt: now,
        totalSessions: existingDev?.totalSessions ?? 1,
        totalMinutes: existingDev?.totalMinutes ?? 1,
        activeDays:
          Array.isArray(existingDev?.activeDays) && existingDev.activeDays.length > 0
            ? existingDev.activeDays
            : [today],
        proActive: true,
        planCode: effectiveLic.planCode,
        planLabel: effectiveLic.planLabel,
        expiresAt: effectiveLic.expiresAt,
        lastKey: existingDev?.lastKey || '',
        updatedAt: now,
        revoked: false,
        revokedAt: null,
        blocked: false,
        blockedAt: null,
        trialActive: false,
        adminAssigned: true,
        linkedEmail: email,
      },
      existingDev,
      now
    );

    try {
      await setDoc(doc(db, 'devices', deviceId), nextDev);
    } catch (err) {
      if (!isFirestoreOfflineError(err)) {
        handleFirestoreError(err, existingDev ? OperationType.UPDATE : OperationType.CREATE, `devices/${deviceId}`);
      }
    }

    const snapshot = isFirebaseAdminUser()
      ? await fetchAllCollectionsSnapshot(now, nextDev)
      : undefined;

    return {
      ok: true,
      email,
      sessionToken,
      licencia: effectiveLic,
      backup: (acc.backup as CloudAccountBackupPayload | null) ?? null,
      lastBackedUpAt: acc.lastBackedUpAt,
      replacedPreviousDevice: Boolean(prevDeviceId),
      snapshot,
    };
  } catch (err) {
    if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) {
      return {
        ok: false,
        offline: true,
        error: 'Sin conexión o permisos suficientes con el servidor de respaldo en la nube.',
      };
    }
    throw err;
  }
}

export async function uploadCloudAccountBackup(params: {
  email: string;
  sessionToken: string;
  deviceId: string;
  licencia: LicenciaState | null;
  backup: CloudAccountBackupPayload;
}): Promise<CloudAccountBackupResult> {
  if (FIREBASE_DB_URL.trim()) {
    return await uploadCloudAccountBackupRtdb(FIREBASE_DB_URL, params);
  }
  const email = normalizeEmail(params.email);
  const deviceId = toSafeDocId(normalizeDeviceIdInput(params.deviceId));
  const now = Date.now();

  if (!email || !params.sessionToken || !deviceId) {
    return { ok: false, error: 'Datos de sesión incompletos.' };
  }
  if (!isFirebaseSignedIn()) {
    return { ok: false, offline: true };
  }

  try {
    const accountId = await sha256Hex(email);
    const acc = await readServerDoc<FirestoreCloudAccountDoc>('accounts', accountId);
    const storedSessionToken = acc?.sessionToken ?? acc?.activeSessionToken ?? null;
    if (
      !acc ||
      storedSessionToken !== params.sessionToken ||
      toSafeDocId(normalizeDeviceIdInput(acc.activeDeviceId)) !== deviceId
    ) {
      return {
        ok: false,
        sessionExpired: true,
        error: 'Tu sesión se cerró porque iniciaste sesión en otro dispositivo.',
      };
    }

    const safeBackup = sanitizeBackupForFirestore(params.backup);
    await updateDoc(doc(db, 'accounts', accountId), cleanForFirestore({
      backup: safeBackup,
      updatedAt: now,
    }));

    return { ok: true, updatedAt: now };
  } catch (err) {
    if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) {
      return { ok: false, offline: true };
    }
    handleFirestoreError(err, OperationType.UPDATE, `accounts/${email}`);
  }
}

export async function checkCloudAccountSession(params: {
  email: string;
  sessionToken: string;
  deviceId: string;
}): Promise<CloudAccountBackupResult> {
  if (FIREBASE_DB_URL.trim()) {
    return await checkCloudAccountSessionRtdb(FIREBASE_DB_URL, params);
  }
  const email = normalizeEmail(params.email);
  const deviceId = toSafeDocId(normalizeDeviceIdInput(params.deviceId));
  if (!email || !params.sessionToken || !deviceId) {
    return { ok: false, sessionExpired: true };
  }
  if (!isFirebaseSignedIn()) {
    return { ok: false, offline: true };
  }

  try {
    const accountId = await sha256Hex(email);
    const acc = await readServerDoc<FirestoreCloudAccountDoc>('accounts', accountId);
    const storedSessionToken = acc?.sessionToken ?? acc?.activeSessionToken ?? null;
    if (
      !acc ||
      storedSessionToken !== params.sessionToken ||
      toSafeDocId(normalizeDeviceIdInput(acc.activeDeviceId)) !== deviceId
    ) {
      return {
        ok: false,
        sessionExpired: true,
        error: 'Tu sesión se cerró porque iniciaste sesión en otro celular.',
      };
    }
    return { ok: true, updatedAt: acc.lastBackedUpAt ?? acc.updatedAt };
  } catch (err) {
    if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) {
      return { ok: false, offline: true };
    }
    throw err;
  }
}

export async function logoutCloudAccount(params: {
  email: string;
  sessionToken: string;
  deviceId: string;
}): Promise<void> {
  if (FIREBASE_DB_URL.trim()) {
    await logoutCloudAccountRtdb(FIREBASE_DB_URL, params);
    return;
  }
  if (!isFirebaseSignedIn()) return;
  const email = normalizeEmail(params.email);
  const deviceId = toSafeDocId(normalizeDeviceIdInput(params.deviceId));
  if (!email || !params.sessionToken || !deviceId) return;

  try {
    const accountId = await sha256Hex(email);
    const acc = await readServerDoc<FirestoreCloudAccountDoc>('accounts', accountId);
    const storedSessionToken = acc?.sessionToken ?? acc?.activeSessionToken ?? null;
    if (
      acc &&
      storedSessionToken === params.sessionToken &&
      toSafeDocId(normalizeDeviceIdInput(acc.activeDeviceId)) === deviceId
    ) {
      await updateDoc(doc(db, 'accounts', accountId), {
        sessionToken: null,
        updatedAt: Date.now(),
      });
    }
  } catch {
    // ignorar si está sin conexión
  }
}

interface PromoStatsDoc {
  total: number;
  updatedAt: number;
}

export async function fetchPromocionesEnviadasCount(): Promise<number> {
  if (FIREBASE_DB_URL.trim()) {
    try {
      const total = await fetchPromocionesEnviadasRtdb(FIREBASE_DB_URL);
      saveCachedPromoCount(total);
      return total;
    } catch {
      return loadCachedPromoCount();
    }
  }
  if (!isFirebaseAdminUser()) {
    return loadCachedPromoCount();
  }

  const ref = doc(db, 'config', 'promos');
  try {
    const snap = await getDocFromServer(ref);
    if (snap.exists()) {
      const data = snap.data() as { promocionesEnviadas?: number };
      const total =
        typeof data.promocionesEnviadas === 'number' &&
        Number.isFinite(data.promocionesEnviadas) &&
        data.promocionesEnviadas >= 1
          ? Math.round(data.promocionesEnviadas)
          : 1;
      saveCachedPromoCount(total);
      return total;
    }
    return loadCachedPromoCount();
  } catch {
    return loadCachedPromoCount();
  }
}

export async function incrementPromocionesEnviadasCount(): Promise<number> {
  if (FIREBASE_DB_URL.trim()) {
    try {
      const next = await incrementPromocionesEnviadasRtdb(FIREBASE_DB_URL);
      saveCachedPromoCount(next);
      return next;
    } catch {
      const fallback = loadCachedPromoCount() + 1;
      saveCachedPromoCount(fallback);
      return fallback;
    }
  }

  if (!isFirebaseAdminUser()) {
    const fallback = loadCachedPromoCount() + 1;
    saveCachedPromoCount(fallback);
    return fallback;
  }

  const ref = doc(db, 'config', 'promos');
  try {
    const nextTotal = await runTransaction(db, async (tx) => {
      const txSnap = await tx.get(ref);
      const now = Date.now();
      if (!txSnap.exists()) {
        tx.set(ref, { promocionesEnviadas: 2, updatedAt: now });
        return 2;
      }
      const data = txSnap.data() as { promocionesEnviadas?: number };
      const current =
        typeof data.promocionesEnviadas === 'number' &&
        Number.isFinite(data.promocionesEnviadas) &&
        data.promocionesEnviadas >= 1
          ? Math.round(data.promocionesEnviadas)
          : 1;
      const updated = current + 1;
      tx.update(ref, { promocionesEnviadas: updated, updatedAt: now });
      return updated;
    });
    saveCachedPromoCount(nextTotal);
    return nextTotal;
  } catch {
    const fallback = loadCachedPromoCount() + 1;
    saveCachedPromoCount(fallback);
    return fallback;
  }
}

// ==================== PERFIL DE MI TALLER EN FIRESTORE ====================

function sanitizeTariffNumberMap(
  raw: Record<string, number> | undefined,
  maxKeys: number,
  maxValue = 1000000
): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, number> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= maxKeys) break;
    const cleanKey = String(k || '').trim().slice(0, 64);
    if (!cleanKey) continue;
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= maxValue) {
      out[cleanKey] = Math.round(v * 100) / 100;
      count += 1;
    }
  }
  return out;
}

export async function syncTallerProfileToCloud(params: {
  deviceId: string;
  nombre: string;
  responsable: string;
  tel: string;
  estado?: string;
  municipio?: string;
  ubicacion?: string;
  banco?: string;
  titularCuenta?: string;
  clabeTarjeta?: string;
  clienteDefault?: string;
  descDistribuidorPct?: number;
  precioListaTramo?: number;
  utilidadManoObraPct?: number;
  tarifasBase?: Record<string, number>;
  rellenoPreciosM2?: Record<string, number>;
  ajustesColorPerfilPct?: Record<string, number>;
  preciosPorAcabado?: Record<string, number>;
  herrajesPrecios?: Record<string, number>;
  termsAcceptedAt?: number | null;
  preferredTheme?: ResolvedAppTheme;
  preferredSkin?: AppSkin;
  preferredSkinVariant?: string;
}): Promise<void> {
  const normId = toSafeDocId(normalizeDeviceIdInput(params.deviceId));
  if (!normId) return;
  const nombre = String(params.nombre || '').trim().slice(0, 120);
  const responsable = String(params.responsable || '').trim().slice(0, 120);
  const tel = String(params.tel || '').trim().slice(0, 40);
  const estado = String(params.estado || '').trim().slice(0, 60);
  const municipio = String(params.municipio || '').trim().slice(0, 100);
  const ubicacion = String(params.ubicacion || '').trim().slice(0, 200);
  const banco = String(params.banco || '').trim().slice(0, 80);
  const titularCuenta = String(params.titularCuenta || '').trim().slice(0, 140);
  const clabeTarjeta = String(params.clabeTarjeta || '').trim().slice(0, 32);
  const clienteDefault = String(params.clienteDefault || '').trim().slice(0, 120);
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);

  if (!isFirebaseSignedIn()) {
    await syncDeviceToCloud({
      deviceId: normId,
      cliente: nombre,
      tallerNombre: nombre,
      tallerResponsable: responsable,
      tallerWhatsapp: tel,
      estado,
      municipio,
      ubicacion,
      termsAcceptedAt: params.termsAcceptedAt ?? now,
      eventType: 'heartbeat',
    });
    return;
  }

  try {
    let existing: CloudDeviceRecord | null = null;
    try {
      existing = await readServerDoc<CloudDeviceRecord>('devices', normId);
    } catch {
      existing = null;
    }
    const nextRecord = buildSafeDeviceRecord(
      {
        ...(existing || { deviceId: normId, activeDays: [today] }),
        deviceId: normId,
        cliente: nombre || existing?.cliente || '',
        tallerNombre: nombre,
        nombreTaller: nombre,
        tallerResponsable: responsable,
        tallerWhatsapp: tel,
        ...(estado ? { estado } : {}),
        ...(municipio ? { municipio } : {}),
        ...(ubicacion ? { ubicacion } : {}),
        ...(params.termsAcceptedAt !== undefined ? { termsAcceptedAt: params.termsAcceptedAt } : {}),
        ...(params.preferredTheme ? { preferredTheme: params.preferredTheme } : {}),
        ...(params.preferredSkin ? { preferredSkin: params.preferredSkin } : {}),
        ...(params.preferredSkinVariant ? { preferredSkinVariant: params.preferredSkinVariant } : {}),
        linkedEmail: auth.currentUser?.email || existing?.linkedEmail,
        lastSeenAt: now,
        ultimaConexion: now,
        updatedAt: existing?.updatedAt ?? now,
      },
      existing,
      now
    );
    await setDoc(doc(db, 'devices', normId), nextRecord, { merge: true });
  } catch (err) {
    if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
      console.warn('No se pudo sincronizar perfil de Mi Taller en devices:', err);
    }
  }

  // Sincronizar también /talleres/{uid} (incluyendo datos bancarios y tarifas vigentes del taller)
  const uid = auth.currentUser?.uid ? toSafeDocId(auth.currentUser.uid) : '';
  if (!uid) return;
  try {
    const tallerRef = doc(db, 'talleres', uid);
    const snap = await getDoc(tallerRef);
    const prevData = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
    const createdAt =
      typeof prevData?.createdAt === 'number' && Number.isFinite(prevData.createdAt)
        ? Math.round(prevData.createdAt)
        : now;
    const cleanTarifasBase = sanitizeTariffNumberMap(params.tarifasBase, 40);
    const cleanRellenoPreciosM2 = sanitizeTariffNumberMap(params.rellenoPreciosM2, 120);
    const cleanAjustesColorPerfilPct = sanitizeTariffNumberMap(params.ajustesColorPerfilPct, 20, 300);
    const cleanPreciosPorAcabado = sanitizeTariffNumberMap(params.preciosPorAcabado, 20);
    const cleanHerrajesPrecios = sanitizeTariffNumberMap(params.herrajesPrecios, 160);

    const payload: Record<string, unknown> = {
      uid,
      deviceId: normId,
      nombre,
      responsable,
      tel,
      estado,
      municipio,
      ubicacion,
      clienteDefault,
      banco,
      titularCuenta,
      clabeTarjeta,
      preferredTheme: params.preferredTheme || 'dark',
      preferredSkin: params.preferredSkin || 'basica',
      preferredSkinVariant: params.preferredSkinVariant || 'default',
      ...(typeof params.descDistribuidorPct === 'number' && Number.isFinite(params.descDistribuidorPct)
        ? { descDistribuidorPct: Math.max(0, Math.min(80, Math.round(params.descDistribuidorPct * 100) / 100)) }
        : {}),
      ...(typeof params.precioListaTramo === 'number' && Number.isFinite(params.precioListaTramo)
        ? { precioListaTramo: Math.max(0, Math.min(1000000, Math.round(params.precioListaTramo * 100) / 100)) }
        : {}),
      ...(typeof params.utilidadManoObraPct === 'number' && Number.isFinite(params.utilidadManoObraPct)
        ? { utilidadManoObraPct: Math.max(0, Math.min(300, Math.round(params.utilidadManoObraPct * 100) / 100)) }
        : {}),
      ...(cleanTarifasBase !== undefined ? { tarifasBase: cleanTarifasBase } : {}),
      ...(cleanRellenoPreciosM2 !== undefined ? { rellenoPreciosM2: cleanRellenoPreciosM2 } : {}),
      ...(cleanAjustesColorPerfilPct !== undefined ? { ajustesColorPerfilPct: cleanAjustesColorPerfilPct } : {}),
      ...(cleanPreciosPorAcabado !== undefined ? { preciosPorAcabado: cleanPreciosPorAcabado } : {}),
      ...(cleanHerrajesPrecios !== undefined ? { herrajesPrecios: cleanHerrajesPrecios } : {}),
      termsAcceptedAt:
        typeof params.termsAcceptedAt === 'number' && Number.isFinite(params.termsAcceptedAt)
          ? Math.round(params.termsAcceptedAt)
          : null,
      createdAt,
      updatedAt: now,
    };
    await setDoc(tallerRef, payload, { merge: true });
  } catch (err) {
    if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) return;
    console.warn('No se pudo sincronizar /talleres/{uid}:', err);
  }
}

export async function fetchTallerProfileFromCloud(): Promise<{
  nombre?: string;
  responsable?: string;
  tel?: string;
  estado?: string;
  municipio?: string;
  ubicacion?: string;
  banco?: string;
  titularCuenta?: string;
  clabeTarjeta?: string;
  descDistribuidorPct?: number;
  precioListaTramo?: number;
  utilidadManoObraPct?: number;
  tarifasBase?: Record<string, number>;
  rellenoPreciosM2?: Record<string, number>;
  ajustesColorPerfilPct?: Record<string, number>;
  preciosPorAcabado?: Record<string, number>;
  herrajesPrecios?: Record<string, number>;
} | null> {
  const uid = auth.currentUser?.uid ? toSafeDocId(auth.currentUser.uid) : '';
  if (!uid || !isFirebaseSignedIn()) return null;
  try {
    const snap = await getDoc(doc(db, 'talleres', uid));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    return {
      nombre: typeof d.nombre === 'string' ? d.nombre : undefined,
      responsable: typeof d.responsable === 'string' ? d.responsable : undefined,
      tel: typeof d.tel === 'string' ? d.tel : undefined,
      estado: typeof d.estado === 'string' ? d.estado : undefined,
      municipio: typeof d.municipio === 'string' ? d.municipio : undefined,
      ubicacion: typeof d.ubicacion === 'string' ? d.ubicacion : undefined,
      banco: typeof d.banco === 'string' ? d.banco : undefined,
      titularCuenta: typeof d.titularCuenta === 'string' ? d.titularCuenta : undefined,
      clabeTarjeta: typeof d.clabeTarjeta === 'string' ? d.clabeTarjeta : undefined,
      descDistribuidorPct: typeof d.descDistribuidorPct === 'number' && Number.isFinite(d.descDistribuidorPct) ? d.descDistribuidorPct : undefined,
      precioListaTramo: typeof d.precioListaTramo === 'number' && Number.isFinite(d.precioListaTramo) ? d.precioListaTramo : undefined,
      utilidadManoObraPct: typeof d.utilidadManoObraPct === 'number' && Number.isFinite(d.utilidadManoObraPct) ? d.utilidadManoObraPct : undefined,
      tarifasBase: sanitizeTariffNumberMap(d.tarifasBase as Record<string, number> | undefined, 40),
      rellenoPreciosM2: sanitizeTariffNumberMap(d.rellenoPreciosM2 as Record<string, number> | undefined, 120),
      ajustesColorPerfilPct: sanitizeTariffNumberMap(d.ajustesColorPerfilPct as Record<string, number> | undefined, 20, 300),
      preciosPorAcabado: sanitizeTariffNumberMap(d.preciosPorAcabado as Record<string, number> | undefined, 20),
      herrajesPrecios: sanitizeTariffNumberMap(d.herrajesPrecios as Record<string, number> | undefined, 160),
    };
  } catch {
    return null;
  }
}

export async function fetchCurrentUserCloudEstado(): Promise<{
  checked: boolean;
  estado: string;
}> {
  const uid = auth.currentUser?.uid ? toSafeDocId(auth.currentUser.uid) : '';
  if (!uid || !isFirebaseSignedIn()) {
    return { checked: true, estado: '' };
  }

  const candidates = [
    doc(db, 'usuarios', uid),
    doc(db, 'talleres', uid),
    doc(db, 'users', uid),
  ];

  for (const ref of candidates) {
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) continue;
      const d = snap.data() as Record<string, unknown>;
      const rawEstado = typeof d.estado === 'string' ? d.estado.trim() : '';
      if (rawEstado) {
        return { checked: true, estado: rawEstado };
      }
    } catch {
      // Ignore offline/missing doc errors and continue checking fallback collections
    }
  }

  return { checked: true, estado: '' };
}

export async function updateUserProfileEstadoInCloud(params: {
  estado: string;
  ubicacion?: string;
}): Promise<boolean> {
  const uid = auth.currentUser?.uid ? toSafeDocId(auth.currentUser.uid) : '';
  const cleanEstado = String(params.estado || '').trim().slice(0, 60);
  if (!uid || !isFirebaseSignedIn() || !cleanEstado) return false;
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) return false;
    const now = Date.now();
    await setDoc(
      userRef,
      {
        estado: cleanEstado,
        ...(params.ubicacion?.trim()
          ? { ubicacion: params.ubicacion.trim().slice(0, 200) }
          : {}),
        updatedAt: now,
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) return false;
    return false;
  }
}

export async function saveHomeMenuLayoutToCloud(
  deviceId: string,
  homeMenuLayout: unknown
): Promise<boolean> {
  if (!isFirebaseSignedIn()) return false;
  const normId = toSafeDocId(normalizeDeviceIdInput(deviceId));
  if (!normId) return false;
  const now = Date.now();
  try {
    let existing: CloudDeviceRecord | null = null;
    try {
      existing = await readServerDoc<CloudDeviceRecord>('devices', normId);
    } catch {
      existing = null;
    }
    const nextRecord = buildSafeDeviceRecord(
      {
        ...(existing || { deviceId: normId }),
        deviceId: normId,
        homeMenuLayout,
        lastSeenAt: now,
        ultimaConexion: now,
        updatedAt: now,
      },
      existing,
      now
    );
    await setDoc(doc(db, 'devices', normId), nextRecord, { merge: true });
    return true;
  } catch (err) {
    if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) return false;
    console.warn('No se pudo guardar el orden de pantalla en Firestore:', err);
    return false;
  }
}

// ==================== VIDEO TUTORIALES EN FIRESTORE ====================

const VALID_VIDEO_CATS = new Set<TutorialVideoCategory>([
  'primeros-pasos',
  'ventanas-puertas',
  'optimizacion-vidrio',
  'cotizaciones-pdf',
]);

function normalizeTutorialVideoDoc(raw: Partial<TutorialVideoItem>, docId: string): TutorialVideoItem {
  const now = Date.now();
  const safeId = toSafeKeyRecordId(raw.id || docId);
  const cat = VALID_VIDEO_CATS.has(raw.categoria as TutorialVideoCategory)
    ? (raw.categoria as TutorialVideoCategory)
    : 'primeros-pasos';
  return {
    id: safeId,
    titulo: String(raw.titulo || 'Video Tutorial').trim().slice(0, 140) || 'Video Tutorial',
    categoria: cat,
    descripcion: String(raw.descripcion || '').trim().slice(0, 500),
    url: String(raw.url || '').trim().slice(0, 500),
    orden: Math.max(0, Math.min(10000, Math.round(Number(raw.orden) || 0))),
    createdAt: Number(raw.createdAt) || now,
    updatedAt: Number(raw.updatedAt) || now,
  };
}

const TUTORIAL_VIDEOS_UPDATED_EVENT = 'aluminero:tutorial-videos-updated';
const REFERENCE_PRICES_UPDATED_EVENT = 'aluminero:reference-prices-updated';
const ADMIN_MESSAGES_UPDATED_EVENT = 'aluminero:admin-messages-updated';

export async function fetchTutorialVideosCloud(
  forceRefresh: boolean = false
): Promise<TutorialVideoItem[]> {
  const cached = loadTutorialVideosCache();
  const meta = readSmartCacheMetaSync('tutorial_videos');
  const decision = shouldFetchFromFirestore({
    hasCache: Boolean(meta),
    savedAt: meta?.savedAt ?? 0,
    forceRefresh,
    ttlMs: SMART_CACHE_TTL_MS,
    quotaCircuitOpenUntil: getFirestoreQuotaCircuitUntil(),
  });
  if (!decision.shouldFetch) {
    return cached;
  }
  if (!isFirebaseSignedIn()) {
    return cached;
  }
  try {
    const snap = await getDocs(query(collection(db, 'tutorial_videos'), limit(200)));
    const list = snap.docs
      .map((d) => normalizeTutorialVideoDoc(d.data() as Partial<TutorialVideoItem>, d.id))
      .filter((v) => v.url.length >= 8)
      .sort((a, b) => a.orden - b.orden || b.updatedAt - a.updatedAt);
    saveTutorialVideosCache(list);
    clearFirestoreQuotaCircuit();
    await writeSmartCache('tutorial_videos', list, {
      savedAt: Date.now(),
      itemCount: list.length,
      skipLocalStorageData: true,
    });
    return list;
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
      return cached;
    }
    if (isFirestoreOfflineError(err) || isFirestorePermissionDeniedError(err)) {
      return cached;
    }
    console.warn('No se pudo leer tutorial_videos:', err);
    return cached;
  }
}

export function subscribeTutorialVideos(
  onUpdate: (videos: TutorialVideoItem[]) => void,
  _onError?: (err: unknown) => void
): () => void {
  let closed = false;
  const emitLocal = () => {
    if (!closed) onUpdate(loadTutorialVideosCache());
  };
  emitLocal();

  // Consulta puntual bajo demanda con caché TTL de 12h (sin listener onSnapshot)
  void fetchTutorialVideosCloud(false).then((list) => {
    if (!closed) onUpdate(list);
  });

  if (typeof window !== 'undefined') {
    window.addEventListener(TUTORIAL_VIDEOS_UPDATED_EVENT, emitLocal);
  }
  return () => {
    closed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener(TUTORIAL_VIDEOS_UPDATED_EVENT, emitLocal);
    }
  };
}

export async function saveTutorialVideoCloud(input: {
  id?: string;
  titulo: string;
  categoria: TutorialVideoCategory;
  descripcion: string;
  url: string;
  orden?: number;
  createdAt?: number;
}): Promise<TutorialVideoItem> {
  const now = Date.now();
  const safeId = toSafeKeyRecordId(
    input.id || `vid-${now}-${Math.random().toString(36).slice(2, 6)}`
  );
  const cat: TutorialVideoCategory = VALID_VIDEO_CATS.has(input.categoria)
    ? input.categoria
    : 'primeros-pasos';

  const payload: TutorialVideoItem = {
    id: safeId,
    titulo: String(input.titulo || '').trim().slice(0, 140),
    categoria: cat,
    descripcion: String(input.descripcion || '').trim().slice(0, 500),
    url: String(input.url || '').trim().slice(0, 500),
    orden: Math.max(0, Math.min(10000, Math.round(Number(input.orden) || 0))),
    createdAt: Number(input.createdAt) || now,
    updatedAt: now,
  };

  const cached = loadTutorialVideosCache();
  const next = [...cached.filter((v) => v.id !== safeId), payload].sort(
    (a, b) => a.orden - b.orden || b.updatedAt - a.updatedAt
  );
  saveTutorialVideosCache(next);
  await writeSmartCache('tutorial_videos', next, {
    savedAt: now,
    itemCount: next.length,
    skipLocalStorageData: true,
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TUTORIAL_VIDEOS_UPDATED_EVENT));
  }

  if (!isFirebaseAdminUser()) {
    return payload;
  }

  const path = `tutorial_videos/${safeId}`;
  try {
    await setDoc(doc(db, 'tutorial_videos', safeId), payload);
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
    } else if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
      handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  }
  return payload;
}

export async function deleteTutorialVideoCloud(videoId: string): Promise<void> {
  const safeId = toSafeKeyRecordId(videoId);
  if (!safeId) return;
  const cached = loadTutorialVideosCache();
  const next = cached.filter((v) => v.id !== safeId);
  saveTutorialVideosCache(next);
  await writeSmartCache('tutorial_videos', next, {
    savedAt: Date.now(),
    itemCount: next.length,
    skipLocalStorageData: true,
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TUTORIAL_VIDEOS_UPDATED_EVENT));
  }
  if (!isFirebaseAdminUser()) {
    return;
  }
  const path = `tutorial_videos/${safeId}`;
  try {
    await deleteDoc(doc(db, 'tutorial_videos', safeId));
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
    } else if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }
}

// ==================== PRECIOS DE REFERENCIA SEMANALES (FIRESTORE) ====================

function normalizeReferencePricesDoc(
  raw: Partial<ReferencePricesDoc> | null | undefined
): ReferencePricesDoc {
  const now = Date.now();
  const items: ReferencePriceItem[] =
    Array.isArray(raw?.items) && raw.items.length > 0
      ? raw.items.slice(0, 100).map((it, idx) => ({
          id: String(it?.id || `ref-${idx}`).slice(0, 60),
          categoria:
            it?.categoria === 'vidrio' || it?.categoria === 'herrajes' ? it.categoria : 'aluminio',
          nombre: String(it?.nombre || 'Concepto').trim().slice(0, 100),
          unidad: String(it?.unidad || 'm²').trim().slice(0, 24),
          precioSugerido: Math.max(0, Math.round(Number(it?.precioSugerido) || 0)),
          ...(it?.lineaId ? { lineaId: it.lineaId } : {}),
          ...(it?.rellenoKey ? { rellenoKey: String(it.rellenoKey).slice(0, 60) } : {}),
        }))
      : DEFAULT_REFERENCE_PRICES.items;

  return {
    updatedAt: Number(raw?.updatedAt) || now,
    updatedLabel:
      String(raw?.updatedLabel || '').trim().slice(0, 80) ||
      `Actualizado ${new Date(now).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })}`,
    nota: String(raw?.nota || DEFAULT_REFERENCE_PRICES.nota).trim().slice(0, 500),
    items,
  };
}

export async function saveReferencePricesCloud(input: {
  updatedLabel: string;
  nota?: string;
  items: ReferencePriceItem[];
}): Promise<ReferencePricesDoc> {
  const now = Date.now();
  const payload: ReferencePricesDoc = normalizeReferencePricesDoc({
    updatedAt: now,
    updatedLabel: input.updatedLabel,
    nota: input.nota || DEFAULT_REFERENCE_PRICES.nota,
    items: input.items,
  });
  saveReferencePricesCache(payload);
  await writeSmartCache('reference_prices', payload, {
    savedAt: now,
    skipLocalStorageData: true,
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(REFERENCE_PRICES_UPDATED_EVENT));
  }
  if (!isFirebaseAdminUser()) {
    return payload;
  }
  try {
    await setDoc(
      doc(db, 'reference_prices', 'master'),
      cleanForFirestore(payload)
    );
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
    } else if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, 'reference_prices/master');
    }
  }
  return payload;
}

export async function fetchReferencePricesOnce(
  forceRefresh: boolean = false
): Promise<ReferencePricesDoc> {
  const cached = loadReferencePricesCache() || normalizeReferencePricesDoc(null);
  const meta = readSmartCacheMetaSync('reference_prices');
  const decision = shouldFetchFromFirestore({
    hasCache: Boolean(meta),
    savedAt: meta?.savedAt ?? 0,
    forceRefresh,
    ttlMs: SMART_CACHE_TTL_MS,
    quotaCircuitOpenUntil: getFirestoreQuotaCircuitUntil(),
  });
  if (!decision.shouldFetch) return cached;
  if (!isFirebaseSignedIn()) return cached;
  try {
    const snap = await getDoc(doc(db, 'reference_prices', 'master'));
    if (snap.exists()) {
      const normalized = normalizeReferencePricesDoc(snap.data() as Partial<ReferencePricesDoc>);
      saveReferencePricesCache(normalized);
      clearFirestoreQuotaCircuit();
      await writeSmartCache('reference_prices', normalized, {
        savedAt: Date.now(),
        skipLocalStorageData: true,
      });
      return normalized;
    }
    await writeSmartCache('reference_prices', cached, {
      savedAt: Date.now(),
      skipLocalStorageData: true,
    });
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
    } else if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
      console.warn('Error al leer reference_prices:', err);
    }
  }
  return cached;
}

export function subscribeReferencePrices(
  onUpdate: (docData: ReferencePricesDoc) => void,
  _onError?: (err: unknown) => void
): () => void {
  let closed = false;
  const emitLocal = () => {
    if (!closed) {
      onUpdate(loadReferencePricesCache() || normalizeReferencePricesDoc(null));
    }
  };
  emitLocal();

  // Lectura puntual bajo demanda con caché TTL de 12h (sin onSnapshot)
  void fetchReferencePricesOnce(false).then((docData) => {
    if (!closed) onUpdate(docData);
  });

  if (typeof window !== 'undefined') {
    window.addEventListener(REFERENCE_PRICES_UPDATED_EVENT, emitLocal);
  }
  return () => {
    closed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener(REFERENCE_PRICES_UPDATED_EVENT, emitLocal);
    }
  };
}

// ==================== MENSAJES / AVISOS DEL ADMINISTRADOR (FIRESTORE) ====================

function normalizeAdminMessage(raw: Partial<AdminMessageItem>, docId: string): AdminMessageItem {
  const now = Date.now();
  const safeId = toSafeKeyRecordId(raw.id || docId);
  const tipo: AdminMessageType =
    raw.tipo === 'promo' || raw.tipo === 'soporte' ? raw.tipo : 'aviso';
  const targetMode = raw.targetMode === 'individual' ? 'individual' : 'all';
  const result: AdminMessageItem = {
    id: safeId,
    titulo: String(raw.titulo || 'Aviso de Aluminero Pro').trim().slice(0, 120) || 'Aviso de Aluminero Pro',
    cuerpo: String(raw.cuerpo || '').trim().slice(0, 1000),
    tipo,
    targetMode,
    createdAt: Number(raw.createdAt) || now,
  };
  if (targetMode === 'individual' && raw.targetDeviceId) {
    result.targetDeviceId = normalizeDeviceIdInput(String(raw.targetDeviceId)).slice(0, 64);
  }
  if (raw.targetLabel) {
    result.targetLabel = String(raw.targetLabel).trim().slice(0, 120);
  }
  return result;
}

export async function sendAdminMessageCloud(input: {
  titulo: string;
  cuerpo: string;
  tipo: AdminMessageType;
  targetMode: 'all' | 'individual';
  targetDeviceId?: string;
  targetLabel?: string;
}): Promise<AdminMessageItem> {
  const now = Date.now();
  const safeId = toSafeKeyRecordId(`msg-${now}-${Math.random().toString(36).slice(2, 6)}`);
  const payload = normalizeAdminMessage(
    {
      id: safeId,
      titulo: input.titulo,
      cuerpo: input.cuerpo,
      tipo: input.tipo,
      targetMode: input.targetMode,
      targetDeviceId: input.targetMode === 'individual' ? input.targetDeviceId || '' : undefined,
      targetLabel: input.targetLabel || undefined,
      createdAt: now,
    },
    safeId
  );
  const cached = loadAdminMessagesCache();
  const next = [payload, ...cached.filter((m) => m.id !== safeId)];
  saveAdminMessagesCache(next);
  await writeSmartCache('admin_messages', next, {
    savedAt: now,
    itemCount: next.length,
    skipLocalStorageData: true,
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ADMIN_MESSAGES_UPDATED_EVENT));
  }
  if (!isFirebaseAdminUser()) {
    return payload;
  }
  try {
    await setDoc(doc(db, 'admin_messages', safeId), cleanForFirestore(payload));
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
    } else if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.CREATE, `admin_messages/${safeId}`);
    }
  }
  return payload;
}

export async function deleteAdminMessageCloud(messageId: string): Promise<void> {
  const safeId = toSafeKeyRecordId(messageId);
  if (!safeId) return;
  const cached = loadAdminMessagesCache();
  const next = cached.filter((m) => m.id !== safeId);
  saveAdminMessagesCache(next);
  await writeSmartCache('admin_messages', next, {
    savedAt: Date.now(),
    itemCount: next.length,
    skipLocalStorageData: true,
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ADMIN_MESSAGES_UPDATED_EVENT));
  }
  if (!isFirebaseAdminUser()) {
    return;
  }
  try {
    await deleteDoc(doc(db, 'admin_messages', safeId));
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
    } else if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.DELETE, `admin_messages/${safeId}`);
    }
  }
}

export async function fetchAdminMessagesOnce(
  forceRefresh: boolean = false
): Promise<AdminMessageItem[]> {
  const cached = loadAdminMessagesCache();
  const meta = readSmartCacheMetaSync('admin_messages');
  const decision = shouldFetchFromFirestore({
    hasCache: Boolean(meta),
    savedAt: meta?.savedAt ?? 0,
    forceRefresh,
    ttlMs: SMART_CACHE_TTL_MS,
    quotaCircuitOpenUntil: getFirestoreQuotaCircuitUntil(),
  });
  if (!decision.shouldFetch) return cached;
  if (!isFirebaseSignedIn()) return cached;
  try {
    const snap = await getDocs(query(collection(db, 'admin_messages'), limit(100)));
    const list = snap.docs
      .map((d) => normalizeAdminMessage(d.data() as Partial<AdminMessageItem>, d.id))
      .filter((m) => m.cuerpo.length > 0)
      .sort((a, b) => b.createdAt - a.createdAt);
    saveAdminMessagesCache(list);
    clearFirestoreQuotaCircuit();
    await writeSmartCache('admin_messages', list, {
      savedAt: Date.now(),
      itemCount: list.length,
      skipLocalStorageData: true,
    });
    return list;
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
    } else if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
      console.warn('Error al leer admin_messages:', err);
    }
  }
  return cached;
}

export function subscribeAdminMessages(
  onUpdate: (messages: AdminMessageItem[]) => void,
  _onError?: (err: unknown) => void
): () => void {
  let closed = false;
  const emitLocal = () => {
    if (!closed) onUpdate(loadAdminMessagesCache());
  };
  emitLocal();

  // Lectura puntual bajo demanda con caché TTL de 12h (sin onSnapshot)
  void fetchAdminMessagesOnce(false).then((items) => {
    if (!closed) onUpdate(items);
  });

  if (typeof window !== 'undefined') {
    window.addEventListener(ADMIN_MESSAGES_UPDATED_EVENT, emitLocal);
  }
  return () => {
    closed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener(ADMIN_MESSAGES_UPDATED_EVENT, emitLocal);
    }
  };
}

// =========================================================================
// COLA DE ANALÍTICA EN LOTES (writeBatch) — REDUCE ESCRITURAS INDIVIDUALES
// =========================================================================

export interface BatchedDeviceAnalyticsItem {
  deviceId: string;
  cliente?: string;
  tallerNombre?: string;
  tallerWhatsapp?: string;
  estado?: string;
  municipio?: string;
  ubicacion?: string;
  deviceLabel?: string;
  minutesDelta: number;
  lastSeenAt: number;
  activeDays: string[];
}

const analyticsBatchQueue = new Map<string, BatchedDeviceAnalyticsItem>();
let analyticsFlushTimer: number | null = null;
const ANALYTICS_BATCH_FLUSH_INTERVAL_MS = 5 * 60_000; // 5 min
const ANALYTICS_BATCH_MAX_SIZE = 5;

export function getPendingAnalyticsQueueSize(): number {
  return analyticsBatchQueue.size;
}

export function enqueueDeviceAnalyticsHeartbeat(params: {
  deviceId: string;
  cliente?: string;
  tallerNombre?: string;
  tallerWhatsapp?: string;
  estado?: string;
  municipio?: string;
  ubicacion?: string;
  deviceLabel?: string;
  minutesDelta?: number;
}): number {
  const normId = toSafeDocId(normalizeDeviceIdInput(params.deviceId));
  if (!normId) return analyticsBatchQueue.size;
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const existing = analyticsBatchQueue.get(normId);
  const days = new Set<string>(existing?.activeDays || []);
  days.add(today);

  analyticsBatchQueue.set(normId, {
    deviceId: normId,
    cliente: params.cliente ?? existing?.cliente,
    tallerNombre: params.tallerNombre ?? existing?.tallerNombre,
    tallerWhatsapp: params.tallerWhatsapp ?? existing?.tallerWhatsapp,
    estado: params.estado ?? existing?.estado,
    municipio: params.municipio ?? existing?.municipio,
    ubicacion: params.ubicacion ?? existing?.ubicacion,
    deviceLabel: params.deviceLabel ?? existing?.deviceLabel,
    minutesDelta: (existing?.minutesDelta || 0) + Math.max(1, Math.round(params.minutesDelta || 1)),
    lastSeenAt: now,
    activeDays: Array.from(days).slice(-30),
  });

  if (typeof window !== 'undefined') {
    if (analyticsBatchQueue.size >= ANALYTICS_BATCH_MAX_SIZE) {
      void flushAnalyticsBatch();
    } else if (analyticsFlushTimer === null) {
      analyticsFlushTimer = window.setTimeout(() => {
        analyticsFlushTimer = null;
        void flushAnalyticsBatch();
      }, ANALYTICS_BATCH_FLUSH_INTERVAL_MS);
    }
  }
  return analyticsBatchQueue.size;
}

export async function flushAnalyticsBatch(): Promise<number> {
  if (analyticsFlushTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(analyticsFlushTimer);
    analyticsFlushTimer = null;
  }
  if (analyticsBatchQueue.size === 0) return 0;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;

  const items = Array.from(analyticsBatchQueue.values());
  analyticsBatchQueue.clear();

  if (FIREBASE_DB_URL.trim()) {
    for (const item of items) {
      await syncDeviceRtdb(FIREBASE_DB_URL, {
        deviceId: item.deviceId,
        cliente: item.cliente || item.tallerNombre,
        deviceLabel: item.deviceLabel,
        eventType: 'heartbeat',
        minutesDelta: item.minutesDelta,
      }).catch(() => {});
    }
    return items.length;
  }

  try {
    const batch = writeBatch(db);
    let queuedCount = 0;
    for (const item of items) {
      const payload = buildLeanFreeDeviceUpdatePayload({
        cliente: item.cliente,
        tallerNombre: item.tallerNombre,
        tallerWhatsapp: item.tallerWhatsapp,
        estado: item.estado,
        municipio: item.municipio,
        ubicacion: item.ubicacion,
        deviceLabel: item.deviceLabel,
        lastSeenAt: item.lastSeenAt,
        totalSessions: 1,
        totalMinutes: item.minutesDelta,
        activeDays: item.activeDays,
      });
      batch.set(doc(db, 'devices', item.deviceId), payload, { merge: true });
      queuedCount += 1;
    }
    if (queuedCount > 0) {
      await batch.commit();
    }
    return queuedCount;
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      for (const item of items) {
        analyticsBatchQueue.set(item.deviceId, item);
      }
      return 0;
    }
    if (!isFirestorePermissionDeniedError(err)) {
      console.warn('Error al enviar lote de analítica Firestore:', err);
    }
    return 0;
  }
}

// =========================================================================
// DIRECTORIO CLOUD DE USUARIOS (`usuarios`) + HISTORIAL DE SESIONES + OFFLINE
// =========================================================================

export interface CloudSessionHistoryItem {
  fecha: string;
  hora: string;
  dispositivo: string;
  timestamp: number;
}

export interface CloudUsuarioRecord {
  uid: string;
  nombreCompleto: string;
  correo: string;
  tallerNombre?: string;
  telefono?: string;
  estado?: string;
  municipio?: string;
  ubicacion?: string;
  dispositivo: string;
  navegador?: string;
  deviceId?: string;
  authProvider: 'google' | 'manual';
  plan: 'gratis' | 'pro';
  termsAccepted: boolean;
  termsAcceptedAt?: number | null;
  fechaRegistroMs: number;
  ultimaConexionMs: number;
  totalSesiones: number;
  historialSesiones: CloudSessionHistoryItem[];
}

export interface CloudSessionFeedItem extends CloudSessionHistoryItem {
  uid: string;
  nombreCompleto: string;
  correo: string;
  authProvider: 'google' | 'manual';
}

export interface LiveCloudUsuariosServerResult {
  ok: boolean;
  count: number;
  usuarios: CloudUsuarioRecord[];
  recentSessions: CloudSessionFeedItem[];
  serverTime: number;
  errorCode?: string;
  errorMessage?: string;
  isPermissionDenied?: boolean;
  isOffline?: boolean;
}

export function detectBrowserAndDeviceInfo(userAgentOverride?: string): {
  dispositivo: string;
  navegador: string;
  label: string;
} {
  const ua =
    typeof userAgentOverride === 'string'
      ? userAgentOverride
      : typeof navigator !== 'undefined'
        ? navigator.userAgent || ''
        : '';

  let dispositivo = 'Navegador Web';
  if (/android/i.test(ua)) dispositivo = 'Teléfono Android';
  else if (/iphone/i.test(ua)) dispositivo = 'iPhone (iOS)';
  else if (/ipad/i.test(ua)) dispositivo = 'iPad';
  else if (/windows/i.test(ua)) dispositivo = 'PC Windows';
  else if (/macintosh|mac os/i.test(ua)) dispositivo = 'Mac';
  else if (/linux/i.test(ua)) dispositivo = 'Linux';

  let navegador = 'Web';
  if (/edg\//i.test(ua)) navegador = 'Edge';
  else if (/opr\/|opera/i.test(ua)) navegador = 'Opera';
  else if (/firefox|fxios/i.test(ua)) navegador = 'Firefox';
  else if (/chrome|crios/i.test(ua)) navegador = 'Chrome';
  else if (/safari/i.test(ua)) navegador = 'Safari';

  return {
    dispositivo,
    navegador,
    label: `${dispositivo} · ${navegador}`,
  };
}

export function createSessionHistoryEntry(
  now = Date.now(),
  deviceLabel?: string
): CloudSessionHistoryItem {
  const d = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  const fecha = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  const hora = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const info = detectBrowserAndDeviceInfo();
  return {
    fecha,
    hora,
    dispositivo: String(deviceLabel || info.label).trim().slice(0, 120) || 'Navegador Web',
    timestamp: now,
  };
}

export function mergeSessionHistoryList(
  existing: CloudSessionHistoryItem[],
  nextEntry: CloudSessionHistoryItem,
  maxItems = 30
): CloudSessionHistoryItem[] {
  const validExisting = Array.isArray(existing)
    ? existing.filter(
        (item): item is CloudSessionHistoryItem =>
          Boolean(item) &&
          typeof item.fecha === 'string' &&
          typeof item.hora === 'string' &&
          typeof item.dispositivo === 'string' &&
          typeof item.timestamp === 'number' &&
          Number.isFinite(item.timestamp)
      )
    : [];

  // Evitar duplicados en una misma ventana de 20 segundos
  const filtered = validExisting.filter(
    (item) => Math.abs(item.timestamp - nextEntry.timestamp) >= 20_000
  );
  filtered.push(nextEntry);
  filtered.sort((a, b) => a.timestamp - b.timestamp);
  return filtered.slice(-Math.max(1, Math.min(30, maxItems)));
}

function toSafeUsuarioUid(rawUid: string, fallbackDeviceId?: string): string {
  const trimmed = String(rawUid || '').trim();
  if (/^[a-zA-Z0-9_-]{3,128}$/.test(trimmed)) {
    return trimmed;
  }
  return toSafeDocId(fallbackDeviceId || trimmed || 'ALM-USER');
}

function extractFirestoreTimestampMs(val: unknown, fallbackMs: number): number {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return val;
  }
  if (val && typeof val === 'object') {
    const maybeTs = val as { toMillis?: () => number; seconds?: number };
    if (typeof maybeTs.toMillis === 'function') {
      const ms = maybeTs.toMillis();
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
    if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds)) {
      return Math.round(maybeTs.seconds * 1000);
    }
  }
  return fallbackMs;
}

const PENDING_CLOUD_USUARIO_SYNC_KEY = 'aluminero_pending_usuario_sync_v1';

export interface SyncUsuarioToCloudParams {
  uid: string;
  nombreCompleto: string;
  correo?: string;
  tallerNombre?: string;
  telefono?: string;
  estado?: string;
  municipio?: string;
  ubicacion?: string;
  deviceId?: string;
  authProvider: 'google' | 'manual';
  plan?: 'gratis' | 'pro';
  termsAccepted: boolean;
  termsAcceptedAt?: number | null;
  recordSession?: boolean;
}

export interface PendingCloudUsuarioSyncPayload extends SyncUsuarioToCloudParams {
  queuedAt: number;
}

export function savePendingCloudUsuarioSync(payload: SyncUsuarioToCloudParams): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const item: PendingCloudUsuarioSyncPayload = {
      ...payload,
      queuedAt: Date.now(),
    };
    window.localStorage.setItem(PENDING_CLOUD_USUARIO_SYNC_KEY, JSON.stringify(item));
  } catch {
    // ignorar cuota
  }
}

export function loadPendingCloudUsuarioSync(): PendingCloudUsuarioSyncPayload | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(PENDING_CLOUD_USUARIO_SYNC_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingCloudUsuarioSyncPayload;
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid.trim()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingCloudUsuarioSync(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(PENDING_CLOUD_USUARIO_SYNC_KEY);
  } catch {
    // ignorar
  }
}

function loadLocalUsuarioSessions(uid: string): CloudSessionHistoryItem[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(`aluminero_usuario_sessions_v1_${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CloudSessionHistoryItem[]) : [];
  } catch {
    return [];
  }
}

function saveLocalUsuarioSessions(uid: string, list: CloudSessionHistoryItem[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      `aluminero_usuario_sessions_v1_${uid}`,
      JSON.stringify(list.slice(-30))
    );
  } catch {
    // ignorar cuota
  }
}

export async function syncUsuarioToCloud(
  params: SyncUsuarioToCloudParams
): Promise<{ ok: boolean; offline?: boolean; error?: string }> {
  const safeUid = toSafeUsuarioUid(params.uid, params.deviceId);
  if (!safeUid) return { ok: false, error: 'UID inválido' };

  const now = Date.now();
  const deviceInfo = detectBrowserAndDeviceInfo();
  const nombreClean = String(params.nombreCompleto || 'Usuario Aluminero Pro')
    .trim()
    .slice(0, 140);
  const correoClean = normalizeEmail(params.correo || '').slice(0, 160);
  const firstRegKey = `aluminero_usuario_reg_ms_v1_${safeUid}`;
  const sessionsCountKey = `aluminero_usuario_total_sessions_v1_${safeUid}`;
  const createdFlagKey = `aluminero_usuario_cloud_created_v1_${safeUid}`;

  let fechaRegistroMs = now;
  let totalSesiones = 1;
  let alreadyCreated = false;
  try {
    const storedReg = Number(localStorage.getItem(firstRegKey) || '0');
    if (storedReg >= 1577836800000 && storedReg <= now) {
      fechaRegistroMs = storedReg;
    } else {
      localStorage.setItem(firstRegKey, String(now));
    }
    const prevCount = Math.max(0, Number(localStorage.getItem(sessionsCountKey) || '0') || 0);
    totalSesiones = params.recordSession !== false ? prevCount + 1 : Math.max(1, prevCount);
    localStorage.setItem(sessionsCountKey, String(totalSesiones));
    alreadyCreated = localStorage.getItem(createdFlagKey) === '1';
  } catch {
    // ignorar si localStorage no está disponible
  }

  let sessionHistory = loadLocalUsuarioSessions(safeUid);
  if (params.recordSession !== false || sessionHistory.length === 0) {
    const entry = createSessionHistoryEntry(now, deviceInfo.label);
    sessionHistory = mergeSessionHistoryList(sessionHistory, entry, 30);
    saveLocalUsuarioSessions(safeUid, sessionHistory);
  }

  // Si estamos offline, encolar para sincronizar automáticamente al reconectar
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    savePendingCloudUsuarioSync(params);
    return { ok: false, offline: true };
  }

  const effectiveAuthProvider: 'google' | 'manual' =
    params.authProvider === 'google' && auth.currentUser?.uid === safeUid ? 'google' : 'manual';
  const effectiveUid =
    effectiveAuthProvider === 'google'
      ? safeUid
      : toSafeDocId(params.deviceId || safeUid);

  const payload: Record<string, unknown> = cleanForFirestore({
    uid: effectiveUid,
    nombreCompleto: nombreClean,
    correo: correoClean,
    ...(params.tallerNombre?.trim()
      ? { tallerNombre: params.tallerNombre.trim().slice(0, 140) }
      : {}),
    ...(params.telefono?.trim() ? { telefono: params.telefono.trim().slice(0, 40) } : {}),
    ...(params.estado?.trim() ? { estado: params.estado.trim().slice(0, 60) } : {}),
    ...(params.municipio?.trim() ? { municipio: params.municipio.trim().slice(0, 100) } : {}),
    ...(params.ubicacion?.trim() ? { ubicacion: params.ubicacion.trim().slice(0, 200) } : {}),
    dispositivo: deviceInfo.dispositivo,
    navegador: deviceInfo.navegador,
    ...(params.deviceId?.trim() ? { deviceId: toSafeDocId(params.deviceId) } : {}),
    authProvider: effectiveAuthProvider,
    plan: params.plan === 'pro' && isFirebaseAdminUser() ? 'pro' : 'gratis',
    termsAccepted: Boolean(params.termsAccepted),
    termsAcceptedAt:
      typeof params.termsAcceptedAt === 'number' && Number.isFinite(params.termsAcceptedAt)
        ? params.termsAcceptedAt
        : fechaRegistroMs,
    fechaRegistroMs,
    ultimaConexionMs: now,
    totalSesiones: Math.max(1, Math.min(1_000_000, totalSesiones)),
    historialSesiones: sessionHistory.slice(-30),
  });

  payload.ultimaConexion = serverTimestamp();
  if (!alreadyCreated) {
    payload.fechaRegistro = serverTimestamp();
  }

  try {
    await setDoc(doc(db, 'usuarios', effectiveUid), payload, { merge: true });
    try {
      localStorage.setItem(createdFlagKey, '1');
    } catch {
      // ignore
    }
    clearPendingCloudUsuarioSync();
    return { ok: true };
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      savePendingCloudUsuarioSync(params);
      return { ok: false, offline: true, error: 'Sin conexión a internet' };
    }
    const msg = err instanceof Error ? err.message : String(err || 'Error al guardar usuario');
    console.warn('[Aluminero Pro] Error al sincronizar en colección usuarios:', err);
    return { ok: false, error: msg };
  }
}

export async function flushPendingCloudUsuarioSync(): Promise<boolean> {
  const pending = loadPendingCloudUsuarioSync();
  if (!pending) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const res = await syncUsuarioToCloud({
    uid: pending.uid,
    nombreCompleto: pending.nombreCompleto,
    correo: pending.correo,
    tallerNombre: pending.tallerNombre,
    telefono: pending.telefono,
    estado: pending.estado,
    municipio: pending.municipio,
    ubicacion: pending.ubicacion,
    deviceId: pending.deviceId,
    authProvider: pending.authProvider,
    plan: pending.plan,
    termsAccepted: pending.termsAccepted,
    termsAcceptedAt: pending.termsAcceptedAt,
    recordSession: false,
  });
  return res.ok;
}

export async function fetchLiveCloudUsuariosFromServer(): Promise<LiveCloudUsuariosServerResult> {
  const now = Date.now();
  try {
    const snapshot = await getDocsFromServer(collection(db, 'usuarios'));
    const usuarios: CloudUsuarioRecord[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const uid = String(data.uid || docSnap.id);
      const fechaRegistroMs = extractFirestoreTimestampMs(
        data.fechaRegistro,
        extractFirestoreTimestampMs(data.fechaRegistroMs, now)
      );
      const ultimaConexionMs = extractFirestoreTimestampMs(
        data.ultimaConexion,
        extractFirestoreTimestampMs(data.ultimaConexionMs, fechaRegistroMs)
      );
      const rawHistory = Array.isArray(data.historialSesiones) ? data.historialSesiones : [];
      const historialSesiones: CloudSessionHistoryItem[] = rawHistory
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          fecha: String(item.fecha || ''),
          hora: String(item.hora || ''),
          dispositivo: String(item.dispositivo || data.dispositivo || 'Navegador Web'),
          timestamp: Number(item.timestamp) || ultimaConexionMs,
        }))
        .sort((a, b) => b.timestamp - a.timestamp);

      const tallerObj =
        data.taller && typeof data.taller === 'object' && !Array.isArray(data.taller)
          ? (data.taller as Record<string, unknown>)
          : null;
      const pickStr = (...vals: unknown[]): string => {
        for (const v of vals) {
          if (typeof v === 'string' && v.trim()) return v.trim();
        }
        return '';
      };
      const resolvedTallerNombre = pickStr(
        data.tallerNombre,
        data.nombreTaller,
        data.workshopName,
        tallerObj?.nombre,
        tallerObj?.tallerNombre
      );
      const resolvedTelefono = pickStr(
        data.telefono,
        data.tallerWhatsapp,
        data.whatsapp,
        data.tel,
        data.phone,
        data.phoneNumber,
        tallerObj?.tel,
        tallerObj?.telefono,
        tallerObj?.whatsapp
      );
      const resolvedCorreo = pickStr(
        data.correo,
        data.email,
        data.linkedEmail,
        data.userEmail,
        tallerObj?.correo,
        tallerObj?.email
      );
      const resolvedDeviceId = pickStr(
        data.deviceId,
        data.device_id,
        data.equipoId,
        data.idEquipo,
        data.lastDeviceId,
        tallerObj?.deviceId
      );

      return {
        uid,
        nombreCompleto:
          pickStr(data.nombreCompleto, data.displayName, data.nombre, resolvedTallerNombre) ||
          'Usuario sin nombre',
        correo: resolvedCorreo,
        tallerNombre: resolvedTallerNombre || undefined,
        telefono: resolvedTelefono || undefined,
        estado: typeof data.estado === 'string' ? data.estado : undefined,
        municipio: typeof data.municipio === 'string' ? data.municipio : undefined,
        ubicacion: typeof data.ubicacion === 'string' ? data.ubicacion : undefined,
        dispositivo: String(data.dispositivo || 'Navegador Web'),
        navegador: typeof data.navegador === 'string' ? data.navegador : undefined,
        deviceId: resolvedDeviceId || undefined,
        authProvider: data.authProvider === 'google' ? 'google' : 'manual',
        plan: data.plan === 'pro' ? 'pro' : 'gratis',
        termsAccepted: data.termsAccepted !== false,
        termsAcceptedAt:
          typeof data.termsAcceptedAt === 'number'
            ? data.termsAcceptedAt
            : extractFirestoreTimestampMs(data.termsAcceptedAt, fechaRegistroMs),
        fechaRegistroMs,
        ultimaConexionMs,
        totalSesiones: Math.max(
          historialSesiones.length,
          Number(data.totalSesiones) || 1
        ),
        historialSesiones,
      };
    });

    usuarios.sort((a, b) => b.ultimaConexionMs - a.ultimaConexionMs);

    const recentSessions: CloudSessionFeedItem[] = [];
    for (const u of usuarios) {
      if (u.historialSesiones.length > 0) {
        for (const s of u.historialSesiones) {
          recentSessions.push({
            ...s,
            uid: u.uid,
            nombreCompleto: u.nombreCompleto,
            correo: u.correo,
            authProvider: u.authProvider,
          });
        }
      } else {
        const fallbackEntry = createSessionHistoryEntry(
          u.ultimaConexionMs,
          u.navegador ? `${u.dispositivo} · ${u.navegador}` : u.dispositivo
        );
        recentSessions.push({
          ...fallbackEntry,
          uid: u.uid,
          nombreCompleto: u.nombreCompleto,
          correo: u.correo,
          authProvider: u.authProvider,
        });
      }
    }
    recentSessions.sort((a, b) => b.timestamp - a.timestamp);

    return {
      ok: true,
      count: snapshot.size,
      usuarios,
      recentSessions: recentSessions.slice(0, 100),
      serverTime: now,
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const message = err instanceof Error ? err.message : String(err || 'Error de conexión');
    return {
      ok: false,
      count: 0,
      usuarios: [],
      recentSessions: [],
      serverTime: now,
      errorCode: code || undefined,
      errorMessage: message,
      isPermissionDenied: isFirestorePermissionDeniedError(err),
      isOffline: isFirestoreOfflineError(err),
    };
  }
}

export interface CleanupTestDevicesCloudResult {
  deletedDevices: number;
  deletedKeys: number;
  deletedUsuarios: number;
  cloudSynced: boolean;
}

/**
 * Elimina de Firestore los registros antiguos, duplicados o de prueba en TODAS las colecciones
 * de usuarios/equipos (`devices`, `blockedDevices`, `usuarios`, `users`, `talleres`, `accounts`, `adminKeys`)
 * conservando estrictamente la cuenta de Administrador (`olmos5hernandez3@gmail.com`) y el equipo activo.
 * PROHIBIDO tocar colecciones de catálogos escaneados.
 */
export async function cleanupTestDevicesCloud(params: {
  deviceIds: string[];
  adminKeyIds?: string[];
  usuarioUids?: string[];
  keepDeviceId: string;
  keepUid?: string | null;
  sweepKnownDemos?: boolean;
}): Promise<CleanupTestDevicesCloudResult> {
  const keepDevNorm = normalizeDeviceIdInput(params.keepDeviceId || '');
  const keepUidClean = String(params.keepUid || '').trim();
  const safeDeviceIds = Array.from(
    new Set(
      (params.deviceIds || [])
        .map((id) => normalizeDeviceIdInput(id))
        .filter((id) => Boolean(id) && id !== keepDevNorm)
    )
  );
  const safeKeyIds = Array.from(
    new Set((params.adminKeyIds || []).map((id) => String(id || '').trim()).filter(Boolean))
  );
  const safeUsuarioUids = Array.from(
    new Set(
      (params.usuarioUids || [])
        .map((uid) => String(uid || '').trim())
        .filter((uid) => Boolean(uid) && uid !== keepUidClean && uid !== keepDevNorm)
    )
  );

  if (
    !params.sweepKnownDemos &&
    safeDeviceIds.length === 0 &&
    safeKeyIds.length === 0 &&
    safeUsuarioUids.length === 0
  ) {
    return { deletedDevices: 0, deletedKeys: 0, deletedUsuarios: 0, cloudSynced: true };
  }

  if (!isFirebaseAdminUser()) {
    return { deletedDevices: 0, deletedKeys: 0, deletedUsuarios: 0, cloudSynced: false };
  }

  let deletedDevices = 0;
  let deletedKeys = 0;
  let deletedUsuarios = 0;
  const deletedDeviceIdSet = new Set<string>();
  const deletedUsuarioIdSet = new Set<string>();
  const targetDeviceSet = new Set(safeDeviceIds);
  const targetUidSet = new Set(safeUsuarioUids);

  const safeDeleteDoc = async (colName: string, docId: string): Promise<boolean> => {
    const cleanId = String(docId || '').trim();
    if (!cleanId) return false;
    try {
      await deleteDoc(doc(db, colName, cleanId));
      return true;
    } catch {
      return false;
    }
  };

  for (const rawDevId of safeDeviceIds) {
    const docId = toSafeDocId(rawDevId);
    if (!docId || docId === toSafeDocId(keepDevNorm)) continue;
    try {
      await deleteDoc(doc(db, 'devices', docId));
      deletedDeviceIdSet.add(docId);
      deletedDevices += 1;
    } catch (err) {
      if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.DELETE, `devices/${docId}`);
      }
    }
    await safeDeleteDoc('blockedDevices', docId);
    if (docId !== keepUidClean) {
      if (await safeDeleteDoc('usuarios', docId)) {
        deletedUsuarioIdSet.add(docId);
        deletedUsuarios += 1;
      }
      await safeDeleteDoc('users', docId);
      await safeDeleteDoc('talleres', docId);
      await safeDeleteDoc('accounts', docId);
    }
  }

  for (const uid of safeUsuarioUids) {
    if (uid === keepUidClean) continue;
    if (!deletedUsuarioIdSet.has(uid)) {
      if (await safeDeleteDoc('usuarios', uid)) {
        deletedUsuarioIdSet.add(uid);
        deletedUsuarios += 1;
      }
    }
    await safeDeleteDoc('users', uid);
    await safeDeleteDoc('talleres', uid);
    await safeDeleteDoc('accounts', uid);
  }

  // Limpiar documentos espejo y registros demo conocidos (ej. Aluminios Jalisco / 334-892-71-04,
  // 551-234-56-78, 558-765-43-21, nombres demo) en `devices`, `usuarios`, `users`, `talleres`,
  // `accounts` y `adminKeys` — sin tocar nunca al Admin ni los catálogos escaneados.
  const ADMIN_EMAIL = 'olmos5hernandez3@gmail.com';
  const mirrorCollections = [
    'devices',
    'usuarios',
    'users',
    'talleres',
    'accounts',
    'adminKeys',
  ] as const;
  for (const colName of mirrorCollections) {
    try {
      const snap = await getDocs(query(collection(db, colName), limit(500)));
      for (const d of snap.docs) {
        const data = d.data() as Record<string, unknown>;
        const docEmail = String(
          data.email || data.correo || data.linkedEmail || ''
        )
          .trim()
          .toLowerCase();
        if (docEmail === ADMIN_EMAIL) continue;
        const docUid = String(data.uid || data.ownerUid || '').trim();
        if (keepUidClean && (d.id === keepUidClean || docUid === keepUidClean)) continue;
        const docDev = normalizeDeviceIdInput(
          String(data.deviceId || data.activeDeviceId || (colName === 'devices' ? d.id : ''))
        );
        if (keepDevNorm && docDev === keepDevNorm) continue;

        const docTallerNombre = String(
          data.tallerNombre || data.nombre || data.workshopName || ''
        ).trim();
        const docCliente = String(
          data.cliente || data.nombreCompleto || data.responsable || data.tallerResponsable || ''
        ).trim();
        const docTelefono = String(
          data.telefono || data.tallerWhatsapp || data.tel || data.whatsapp || ''
        ).trim();

        const isKnownDemoDoc = isExplicitOrPatternTestDevice({
          deviceId: docDev || d.id,
          tallerNombre: docTallerNombre,
          cliente: docCliente,
          telefono: docTelefono,
          linkedEmail: docEmail,
          isTest: data.isTest === true,
          requireValidPhone: false,
        });

        const matchesTarget =
          isKnownDemoDoc ||
          (docDev && targetDeviceSet.has(docDev)) ||
          (docUid && targetUidSet.has(docUid)) ||
          targetUidSet.has(d.id) ||
          (colName === 'adminKeys' && safeKeyIds.includes(d.id));

        if (matchesTarget) {
          const ok = await safeDeleteDoc(colName, d.id);
          if (ok) {
            if (colName === 'adminKeys') deletedKeys += 1;
            else if (colName === 'devices' && !deletedDeviceIdSet.has(d.id)) {
              deletedDeviceIdSet.add(d.id);
              deletedDevices += 1;
            } else if (colName === 'usuarios' && !deletedUsuarioIdSet.has(d.id)) {
              deletedUsuarioIdSet.add(d.id);
              deletedUsuarios += 1;
            }
          }
        }
      }
    } catch {
      // ignorar si alguna colección secundaria no existe o no tiene permisos
    }
  }

  for (const keyId of safeKeyIds) {
    try {
      await deleteDoc(doc(db, 'adminKeys', keyId));
      deletedKeys += 1;
    } catch (err) {
      if (!isFirestoreOfflineError(err) && !isFirestorePermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.DELETE, `adminKeys/${keyId}`);
      }
    }
  }

  return {
    deletedDevices,
    deletedKeys,
    deletedUsuarios,
    cloudSynced: true,
  };
}

/**
 * Elimina permanentemente un usuario/dispositivo individual desde el Panel Admin
 * en todas las colecciones de usuario de Firestore (`devices`, `blockedDevices`,
 * `usuarios`, `users`, `talleres`, `accounts`, `adminKeys`), protegiendo siempre
 * la cuenta de Administrador (`olmos5hernandez3@gmail.com`).
 */
export async function deleteSingleUserPermanentlyCloud(params: {
  deviceId?: string | null;
  uid?: string | null;
  linkedEmail?: string | null;
  adminKeyIds?: string[];
  keepDeviceId?: string | null;
  keepUid?: string | null;
}): Promise<CleanupTestDevicesCloudResult> {
  const ADMIN_EMAIL = 'olmos5hernandez3@gmail.com';
  if (String(params.linkedEmail || '').trim().toLowerCase() === ADMIN_EMAIL) {
    return { deletedDevices: 0, deletedKeys: 0, deletedUsuarios: 0, cloudSynced: true };
  }
  const normDev = normalizeDeviceIdInput(params.deviceId || '');
  const cleanUid = String(params.uid || '').trim();
  return cleanupTestDevicesCloud({
    deviceIds: normDev ? [normDev] : [],
    usuarioUids: cleanUid ? [cleanUid] : [],
    adminKeyIds: params.adminKeyIds || [],
    keepDeviceId: params.keepDeviceId || '',
    keepUid: params.keepUid || null,
  });
}

// ==================== PRESUPUESTO INTERACTIVO (APROBACIÓN EN 1 TOQUE) ====================

function toOptionalMillis(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return Math.round(val);
  }
  if (val && typeof val === 'object') {
    const maybeTs = val as { toMillis?: () => number; seconds?: number };
    if (typeof maybeTs.toMillis === 'function') {
      const ms = maybeTs.toMillis();
      if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) return Math.round(ms);
    }
    if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds) && maybeTs.seconds > 0) {
      return Math.round(maybeTs.seconds * 1000);
    }
  }
  return null;
}

function normalizePresupuestoDocFromSnap(
  data: Record<string, unknown>,
  docId: string
): PresupuestoInteractivoDoc {
  const createdAt = toOptionalMillis(data.createdAt) ?? Math.round(Date.now());
  const updatedAt = toOptionalMillis(data.updatedAt) ?? createdAt;
  const primeraVista = toOptionalMillis(data.primeraVista);
  const ultimaVista = toOptionalMillis(data.ultimaVista);
  const aprobadoPorClienteAt = toOptionalMillis(data.aprobadoPorClienteAt);
  const vistas =
    typeof data.vistas === 'number' && Number.isFinite(data.vistas)
      ? Math.max(0, Math.floor(data.vistas))
      : 0;
  const bancoRaw = String(data.banco ?? '').trim();
  const titularRaw = String(data.titularCuenta ?? data.titular ?? '').trim();
  const clabeRaw = String(data.clabeTarjeta ?? data.clabe ?? data.numeroCuenta ?? '').trim();
  return {
    ...(data as unknown as PresupuestoInteractivoDoc),
    id: docId,
    createdAt,
    updatedAt,
    vistas,
    ...(bancoRaw ? { banco: bancoRaw } : {}),
    ...(titularRaw ? { titularCuenta: titularRaw } : {}),
    ...(clabeRaw ? { clabeTarjeta: clabeRaw } : {}),
    ...(primeraVista !== null ? { primeraVista } : {}),
    ...(ultimaVista !== null ? { ultimaVista } : {}),
    ...(aprobadoPorClienteAt !== null ? { aprobadoPorClienteAt } : {}),
  };
}

export interface PublishPresupuestoCloudResult {
  ok: boolean;
  docId?: string;
  alreadyExists?: boolean;
  permissionDenied?: boolean;
  offline?: boolean;
  error?: string;
}

export async function publishPresupuestoInteractivoCloudDetailed(
  quote: PresupuestoInteractivoDoc
): Promise<PublishPresupuestoCloudResult> {
  const safeId = toExactQuoteDocId(quote.id);
  if (!safeId) {
    return { ok: false, error: 'ID de cotización inválido' };
  }
  const rawDeviceId = String(quote.deviceId || '').trim().slice(0, 64);
  const cleanDeviceId = /^ALM-[A-Z0-9_-]{3,40}$/i.test(rawDeviceId)
    ? rawDeviceId.toUpperCase()
    : rawDeviceId;
  const hasValidDeviceOwnership = /^ALM-[A-Z0-9_-]{3,40}$/.test(cleanDeviceId);
  if ((!isFirebaseSignedIn() || !auth.currentUser?.uid) && !hasValidDeviceOwnership) {
    try {
      await signInAnonymously(auth);
    } catch {
      // Anonymous auth may be disabled; fall back to validated deviceId ownership
    }
  }
  const resolvedOwnerUid =
    auth.currentUser?.uid ||
    (hasValidDeviceOwnership ? `device_${cleanDeviceId}` : '');
  if (!resolvedOwnerUid) {
    return { ok: false, permissionDenied: true, error: 'Sin identificador de propietario para Firestore' };
  }

  const now = Math.round(Date.now());
  const tallerResponsable = String(quote.tallerResponsable || '').trim().slice(0, 120);
  const tallerTel = String(quote.tallerTel || '').trim().slice(0, 40);
  const tallerUbicacion = String(quote.tallerUbicacion || '').trim().slice(0, 180);
  const tallerLogoDataUrl =
    typeof quote.tallerLogoDataUrl === 'string' && quote.tallerLogoDataUrl.length <= 180000
      ? quote.tallerLogoDataUrl.trim()
      : '';
  const clienteTel = String(quote.clienteTel || '').trim().slice(0, 40);
  const clienteDir = String(quote.clienteDir || '').trim().slice(0, 200);
  const banco = String(quote.banco || '').trim().slice(0, 80);
  const titularCuenta = String(quote.titularCuenta || '').trim().slice(0, 140);
  const clabeTarjeta = String(quote.clabeTarjeta || '').trim().slice(0, 32);

  const sanitizedPartidas = (quote.partidas || []).slice(0, 60).map((item) => ({
    id: String(item.id || '').slice(0, 64),
    titulo: String(item.titulo || '').slice(0, 120),
    detalle: String(item.detalle || '').slice(0, 180),
    medidas: String(item.medidas || '').slice(0, 60),
    cantidad: Math.max(1, Math.round(Number(item.cantidad) || 1)),
    precioUnitario: Number.isFinite(item.precioUnitario) ? Number(item.precioUnitario) : 0,
    totalLinea: Number.isFinite(item.totalLinea) ? Number(item.totalLinea) : 0,
    ...(typeof item.areaM2 === 'number' && Number.isFinite(item.areaM2)
      ? { areaM2: item.areaM2 }
      : {}),
    ...(typeof item.areaVidrioM2 === 'number' && Number.isFinite(item.areaVidrioM2) && item.areaVidrioM2 > 0
      ? { areaVidrioM2: item.areaVidrioM2 }
      : {}),
    ...(typeof item.rellenoPrecioBaseM2 === 'number' &&
    Number.isFinite(item.rellenoPrecioBaseM2) &&
    item.rellenoPrecioBaseM2 >= 0
      ? { rellenoPrecioBaseM2: item.rellenoPrecioBaseM2 }
      : {}),
    ...(typeof item.tarifaLineaBaseM2 === 'number' &&
    Number.isFinite(item.tarifaLineaBaseM2) &&
    item.tarifaLineaBaseM2 > 0
      ? { tarifaLineaBaseM2: item.tarifaLineaBaseM2 }
      : {}),
    ...(typeof item.baseTotalLinea === 'number' && Number.isFinite(item.baseTotalLinea)
      ? { baseTotalLinea: item.baseTotalLinea }
      : {}),
    ...(item.colorInicial ? { colorInicial: item.colorInicial } : {}),
    ...(item.vidrioInicial ? { vidrioInicial: item.vidrioInicial } : {}),
    ...(item.aperturaInicial ? { aperturaInicial: item.aperturaInicial } : {}),
    ...(item.aperturaOriginal ? { aperturaOriginal: String(item.aperturaOriginal).slice(0, 40) } : {}),
    ...(typeof item.admiteCambioApertura === 'boolean'
      ? { admiteCambioApertura: item.admiteCambioApertura }
      : {}),
    ...(item.lineaId ? { lineaId: String(item.lineaId).slice(0, 40) } : {}),
    ...(item.lineaNombre ? { lineaNombre: String(item.lineaNombre).slice(0, 80) } : {}),
  }));

  const ref = doc(db, 'presupuestos_interactivos', safeId);

  // Check if document already exists so we never clobber live views/approval or trigger permission-denied on immutable fields
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Record<string, unknown>;
      const existingEstatus = String(existingData.estatus || 'enviado');
      const existingOwner = String(existingData.ownerUid || '');
      const canUpdateFields =
        isFirebaseAdminUser(auth.currentUser) ||
        (Boolean(auth.currentUser?.uid) &&
          existingOwner === auth.currentUser?.uid &&
          existingEstatus === 'enviado');

      if (canUpdateFields) {
        try {
          await updateDoc(ref, {
            clienteNombre: String(quote.clienteNombre || 'Cliente General').trim().slice(0, 140) || 'Cliente General',
            ...(clienteTel ? { clienteTel } : {}),
            ...(clienteDir ? { clienteDir } : {}),
            partidas: sanitizedPartidas,
            subtotal: Number.isFinite(quote.subtotal) ? Number(quote.subtotal) : 0,
            total: Number.isFinite(quote.total) ? Number(quote.total) : 0,
            anticipoPct: Number.isFinite(quote.anticipoPct) ? Math.round(quote.anticipoPct) : 50,
            anticipoSugerido: Number.isFinite(quote.anticipoSugerido) ? Number(quote.anticipoSugerido) : 0,
            vigenciaDias: Math.max(1, Math.min(90, Math.round(Number(quote.vigenciaDias) || 15))),
            ...(banco ? { banco } : {}),
            ...(titularCuenta ? { titularCuenta } : {}),
            ...(clabeTarjeta ? { clabeTarjeta } : {}),
            permitirCambioAcabados: Boolean(quote.permitirCambioAcabados),
            ...(quote.acabadosConfig ? { acabadosConfig: quote.acabadosConfig } : {}),
            updatedAt: now,
          });
        } catch (updateErr) {
          if (isFirestoreOfflineError(updateErr)) {
            return { ok: false, offline: true, error: 'Sin conexión a internet' };
          }
          // Document already exists in Firestore; do not trap queue on non-critical field update error
        }
      }
      return { ok: true, docId: safeId, alreadyExists: true };
    }
  } catch (checkErr) {
    if (isFirestoreOfflineError(checkErr)) {
      return { ok: false, offline: true, error: 'Sin conexión a internet' };
    }
    // Proceed to create attempt if read check failed for a non-offline reason
  }

  // Firestore create rule strictly requires estatus == 'enviado', vistas == 0, and no aprobadoPorClienteAt
  const createPayload: Record<string, unknown> = {
    id: safeId,
    folio: String(quote.folio || 'COT-0001').trim().slice(0, 40) || 'COT-0001',
    fechaLabel: String(quote.fechaLabel || new Date(now).toLocaleDateString('es-MX')).slice(0, 32),
    estatus: 'enviado',
    tallerNombre: String(quote.tallerNombre || 'Taller de Aluminio y Vidrio').trim().slice(0, 120) || 'Taller de Aluminio y Vidrio',
    ...(tallerResponsable ? { tallerResponsable } : {}),
    ...(tallerTel ? { tallerTel } : {}),
    ...(tallerUbicacion ? { tallerUbicacion } : {}),
    ...(tallerLogoDataUrl ? { tallerLogoDataUrl } : {}),
    clienteNombre: String(quote.clienteNombre || 'Cliente General').trim().slice(0, 140) || 'Cliente General',
    ...(clienteTel ? { clienteTel } : {}),
    ...(clienteDir ? { clienteDir } : {}),
    partidas: sanitizedPartidas,
    subtotal: Number.isFinite(quote.subtotal) ? Number(quote.subtotal) : 0,
    ...(Number.isFinite(quote.descuentoPct) && Number(quote.descuentoPct) > 0
      ? { descuentoPct: Number(quote.descuentoPct) }
      : {}),
    ...(Number.isFinite(quote.descuentoVal) && Number(quote.descuentoVal) > 0
      ? { descuentoVal: Number(quote.descuentoVal) }
      : {}),
    incluirIva: Boolean(quote.incluirIva),
    ...(Number.isFinite(quote.ivaVal) && Number(quote.ivaVal) > 0
      ? { ivaVal: Number(quote.ivaVal) }
      : {}),
    total: Number.isFinite(quote.total) ? Number(quote.total) : 0,
    anticipoPct: Number.isFinite(quote.anticipoPct) ? Math.round(quote.anticipoPct) : 50,
    anticipoSugerido: Number.isFinite(quote.anticipoSugerido) ? Number(quote.anticipoSugerido) : 0,
    vigenciaDias: Math.max(1, Math.min(90, Math.round(Number(quote.vigenciaDias) || 15))),
    tiempoEntrega: String(quote.tiempoEntrega || '5 a 7 días hábiles').slice(0, 80),
    ...(banco ? { banco } : {}),
    ...(titularCuenta ? { titularCuenta } : {}),
    ...(clabeTarjeta ? { clabeTarjeta } : {}),
    ownerUid: resolvedOwnerUid,
    ...(cleanDeviceId ? { deviceId: cleanDeviceId } : {}),
    createdAt: Math.round(toOptionalMillis(quote.createdAt) || now),
    updatedAt: now,
    vistas: 0,
    permitirCambioAcabados: Boolean(quote.permitirCambioAcabados),
    ...(quote.acabadosConfig ? { acabadosConfig: quote.acabadosConfig } : {}),
    ...(quote.acabadosSeleccionados ? { acabadosSeleccionados: quote.acabadosSeleccionados } : {}),
  };

  try {
    await setDoc(ref, createPayload);
    if (quote.estatus === 'aprobado_cliente' || quote.estatus === 'Aprobada') {
      await approvePresupuestoInteractivoCloud(
        safeId,
        toOptionalMillis(quote.aprobadoPorClienteAt) || now,
        null,
        toOptionalMillis(quote.createdAt) || now
      );
    }
    return { ok: true, docId: safeId };
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      return { ok: false, offline: true, error: 'Sin conexión a internet' };
    }
    if (isFirestorePermissionDeniedError(err)) {
      console.warn('Permiso denegado al publicar presupuesto interactivo en Firestore:', safeId, err);
      return {
        ok: false,
        permissionDenied: true,
        error: 'Permisos insuficientes en Firestore para esta cotización',
      };
    }
    console.warn('No se pudo publicar presupuesto interactivo en Firestore:', err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error al subir cotización a Firestore',
    };
  }
}

export async function publishPresupuestoInteractivoCloud(
  quote: PresupuestoInteractivoDoc
): Promise<boolean> {
  const res = await publishPresupuestoInteractivoCloudDetailed(quote);
  return res.ok;
}

export async function updatePresupuestoInteractivoPermitirAcabadosCloud(
  quoteId: string,
  permitirCambioAcabados: boolean,
  acabadosConfig?: PresupuestoInteractivoDoc['acabadosConfig']
): Promise<boolean> {
  const safeId = toSafeDocId(quoteId);
  if (!safeId) return false;
  const payload: Record<string, unknown> = {
    permitirCambioAcabados: Boolean(permitirCambioAcabados),
    updatedAt: Math.round(Date.now()),
  };
  if (acabadosConfig) {
    payload.acabadosConfig = acabadosConfig;
  }
  try {
    await updateDoc(doc(db, 'presupuestos_interactivos', safeId), payload);
    return true;
  } catch {
    return false;
  }
}

export async function renewPresupuestoInteractivoVigenciaCloud(
  quote: PresupuestoInteractivoDoc,
  vigenciaDias = 8
): Promise<boolean> {
  const safeId = toExactQuoteDocId(quote.id);
  if (!safeId) return false;
  const now = Math.round(quote.updatedAt || Date.now());
  const cleanVigencia = Math.max(1, Math.min(90, Math.round(Number(vigenciaDias) || 8)));
  const ref = doc(db, 'presupuestos_interactivos', safeId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const pub = await publishPresupuestoInteractivoCloudDetailed({
        ...quote,
        id: safeId,
        vigenciaDias: cleanVigencia,
        updatedAt: now,
      });
      return pub.ok;
    }
    const existingData = snap.data() as Record<string, unknown>;
    const existingEstatus = String(existingData.estatus || 'enviado');
    const existingOwner = String(existingData.ownerUid || '');
    const isAdmin = isFirebaseAdminUser(auth.currentUser);
    const canOwnerUpdate =
      Boolean(auth.currentUser?.uid) &&
      existingOwner === auth.currentUser?.uid &&
      existingEstatus === 'enviado';
    if (!isAdmin && !canOwnerUpdate) {
      return true;
    }
    const patch: Record<string, unknown> = {
      vigenciaDias: cleanVigencia,
      updatedAt: now,
      ...(quote.acabadosConfig ? { acabadosConfig: quote.acabadosConfig } : {}),
    };
    if (isAdmin && quote.fechaLabel) {
      patch.fechaLabel = String(quote.fechaLabel).slice(0, 32);
    }
    await updateDoc(ref, patch);
    return true;
  } catch (err) {
    console.warn('No se pudo renovar la vigencia del presupuesto interactivo en Firestore:', err);
    return false;
  }
}

function toExactQuoteDocId(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (/^[a-zA-Z0-9_-]{3,128}$/.test(trimmed)) {
    return trimmed;
  }
  return toSafeDocId(trimmed);
}

export async function fetchPresupuestoInteractivoCloud(
  quoteId: string
): Promise<PresupuestoInteractivoDoc | null> {
  const exactId = toExactQuoteDocId(quoteId);
  if (!exactId) return null;
  const ref = doc(db, 'presupuestos_interactivos', exactId);
  try {
    const snap = await getDocFromServer(ref);
    if (!snap.exists()) return null;
    return normalizePresupuestoDocFromSnap(snap.data() as Record<string, unknown>, snap.id);
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
      return null;
    }
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) return null;
      return normalizePresupuestoDocFromSnap(snap.data() as Record<string, unknown>, snap.id);
    } catch {
      return null;
    }
  }
}

export async function fetchPresupuestosInteractivosBatchCloud(
  quoteIds: string[]
): Promise<PresupuestoInteractivoDoc[]> {
  const uniqueIds = Array.from(
    new Set(quoteIds.map((id) => toExactQuoteDocId(id)).filter((id): id is string => Boolean(id)))
  ).slice(0, 25);
  if (uniqueIds.length === 0) return [];
  if (getFirestoreQuotaCircuitUntil() > Date.now()) return [];
  const results = await Promise.all(
    uniqueIds.map(async (exactId) => {
      try {
        const snap = await getDoc(doc(db, 'presupuestos_interactivos', exactId));
        return snap.exists()
          ? normalizePresupuestoDocFromSnap(snap.data() as Record<string, unknown>, snap.id)
          : null;
      } catch (err) {
        if (isFirestoreQuotaExceededError(err)) {
          markFirestoreQuotaExceeded();
        }
        return null;
      }
    })
  );
  return results.filter((d): d is PresupuestoInteractivoDoc => Boolean(d));
}

export function subscribePresupuestosInteractivosCloud(
  params: {
    quoteIds: string[];
    includeSignedInOwnerQuery?: boolean;
  },
  onDocs: (docs: PresupuestoInteractivoDoc[]) => void
): () => void {
  if (getFirestoreQuotaCircuitUntil() > Date.now()) {
    return () => {};
  }
  const uniqueIds = Array.from(
    new Set((params.quoteIds || []).map((id) => toExactQuoteDocId(id)).filter((id): id is string => Boolean(id)))
  ).slice(0, 25);

  const unsubscribers: Array<() => void> = [];

  for (const exactId of uniqueIds) {
    try {
      const unsub = onSnapshot(
        doc(db, 'presupuestos_interactivos', exactId),
        (snap) => {
          if (snap.exists()) {
            onDocs([normalizePresupuestoDocFromSnap(snap.data() as Record<string, unknown>, snap.id)]);
          }
        },
        (err) => {
          if (isFirestoreQuotaExceededError(err)) {
            markFirestoreQuotaExceeded();
          }
        }
      );
      unsubscribers.push(unsub);
    } catch {
      // ignore listener setup failure
    }
  }

  let ownerUnsub: (() => void) | null = null;
  let subscribedOwnerUid = '';
  const attachOwnerQueryForUid = (uid: string) => {
    if (!uid || uid === subscribedOwnerUid) return;
    if (ownerUnsub) {
      try {
        ownerUnsub();
      } catch {
        // ignore cleanup error
      }
      ownerUnsub = null;
    }
    subscribedOwnerUid = uid;
    try {
      const ownerQuery = query(
        collection(db, 'presupuestos_interactivos'),
        where('ownerUid', '==', uid),
        limit(25)
      );
      ownerUnsub = onSnapshot(
        ownerQuery,
        (snap) => {
          const docs: PresupuestoInteractivoDoc[] = [];
          snap.forEach((docSnap) => {
            docs.push(
              normalizePresupuestoDocFromSnap(
                docSnap.data() as Record<string, unknown>,
                docSnap.id
              )
            );
          });
          if (docs.length > 0) {
            onDocs(docs);
          }
        },
        (err) => {
          if (isFirestoreQuotaExceededError(err)) {
            markFirestoreQuotaExceeded();
          }
        }
      );
    } catch {
      // ignore owner query setup failure
    }
  };

  if (params.includeSignedInOwnerQuery) {
    if (isFirebaseSignedIn() && auth.currentUser?.uid) {
      attachOwnerQueryForUid(auth.currentUser.uid);
    }
    const unsubAuth = subscribeFirebaseAuth((user) => {
      if (user?.uid) {
        attachOwnerQueryForUid(user.uid);
      }
    });
    unsubscribers.push(unsubAuth);
  }

  return () => {
    if (ownerUnsub) {
      try {
        ownerUnsub();
      } catch {
        // ignore cleanup error
      }
    }
    for (const unsub of unsubscribers) {
      try {
        unsub();
      } catch {
        // ignore cleanup error
      }
    }
  };
}

const trackedInteractiveQuoteViews = new Set<string>();

export async function recordPresupuestoInteractivoViewCloud(
  quoteId: string,
  existingDoc?: PresupuestoInteractivoDoc | null,
  options?: { isAdminSession?: boolean }
): Promise<{
  tracked: boolean;
  vistas: number;
  primeraVista: number | null;
  ultimaVista: number | null;
} | null> {
  const exactDocId = toExactQuoteDocId(existingDoc?.id || quoteId);
  const currentUid = auth.currentUser?.uid || '';
  const isOwnerLoggedIn = Boolean(
    currentUid &&
      existingDoc?.ownerUid &&
      currentUid === existingDoc.ownerUid
  );
  const isAdminLoggedIn =
    Boolean(options?.isAdminSession) ||
    isFirebaseAdminUser(auth.currentUser) ||
    isOwnerLoggedIn;
  if (
    !shouldTrackInteractiveQuoteView({
      quoteId: exactDocId,
      isAdminLoggedIn,
      alreadyTrackedIds: trackedInteractiveQuoteViews,
    }) ||
    !exactDocId
  ) {
    return null;
  }

  trackedInteractiveQuoteViews.add(exactDocId);
  const existingCreatedAtMs = toOptionalMillis(existingDoc?.createdAt) ?? 0;
  const now = Math.max(Math.round(Date.now()), existingCreatedAtMs);
  const prevVistas =
    typeof existingDoc?.vistas === 'number' && Number.isFinite(existingDoc.vistas)
      ? Math.max(0, Math.floor(existingDoc.vistas))
      : 0;
  const existingPrimeraVistaMs = toOptionalMillis(existingDoc?.primeraVista);
  const hasPrimeraVista = existingPrimeraVistaMs !== null && existingPrimeraVistaMs > 0;

  const updatePayload: Record<string, unknown> = {
    vistas: increment(1),
    ultimaVista: now,
    updatedAt: now,
  };
  if (!hasPrimeraVista) {
    updatePayload.primeraVista = now;
  }

  const ref = doc(db, 'presupuestos_interactivos', exactDocId);
  try {
    await updateDoc(ref, updatePayload);
    return {
      tracked: true,
      vistas: prevVistas + 1,
      primeraVista: hasPrimeraVista ? existingPrimeraVistaMs : now,
      ultimaVista: now,
    };
  } catch (err) {
    if (!hasPrimeraVista && isFirestorePermissionDeniedError(err)) {
      try {
        await updateDoc(ref, {
          vistas: increment(1),
          ultimaVista: now,
          updatedAt: now,
        });
        return {
          tracked: true,
          vistas: prevVistas + 1,
          primeraVista: existingPrimeraVistaMs ?? now,
          ultimaVista: now,
        };
      } catch (retryErr) {
        err = retryErr;
      }
    }
    trackedInteractiveQuoteViews.delete(exactDocId);
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
    } else if (!isFirestoreOfflineError(err)) {
      console.warn('No se pudo registrar vista en presupuesto interactivo:', err);
    }
    return null;
  }
}

export async function approvePresupuestoInteractivoCloud(
  quoteId: string,
  approvedAt = Date.now(),
  finishUpdate?: Pick<
    PresupuestoInteractivoDoc,
    | 'partidas'
    | 'subtotal'
    | 'descuentoVal'
    | 'ivaVal'
    | 'total'
    | 'anticipoSugerido'
    | 'acabadosSeleccionados'
  > | null,
  minCreatedAt?: number
): Promise<boolean> {
  const exactDocId = toExactQuoteDocId(quoteId);
  if (!exactDocId) return false;
  const ts = Math.max(
    Math.round(Number.isFinite(approvedAt) ? approvedAt : Date.now()),
    Math.round(Number.isFinite(minCreatedAt) ? Number(minCreatedAt) : 0)
  );
  const minimalPayload: Record<string, unknown> = {
    estatus: 'aprobado_cliente',
    aprobadoPorClienteAt: ts,
    updatedAt: ts,
  };
  const updatePayload: Record<string, unknown> = { ...minimalPayload };
  const hasFinishPayload = Boolean(finishUpdate && finishUpdate.acabadosSeleccionados);
  if (hasFinishPayload && finishUpdate) {
    updatePayload.partidas = (finishUpdate.partidas || []).slice(0, 60).map((item) => ({
      id: String(item.id || '').slice(0, 64),
      titulo: String(item.titulo || '').slice(0, 120),
      detalle: String(item.detalle || '').slice(0, 180),
      medidas: String(item.medidas || '').slice(0, 60),
      cantidad: Math.max(1, Math.round(Number(item.cantidad) || 1)),
      precioUnitario: Number.isFinite(item.precioUnitario) ? Number(item.precioUnitario) : 0,
      totalLinea: Number.isFinite(item.totalLinea) ? Number(item.totalLinea) : 0,
      ...(typeof item.areaM2 === 'number' && Number.isFinite(item.areaM2)
        ? { areaM2: item.areaM2 }
        : {}),
      ...(typeof item.baseTotalLinea === 'number' && Number.isFinite(item.baseTotalLinea)
        ? { baseTotalLinea: item.baseTotalLinea }
        : {}),
      ...(item.colorInicial ? { colorInicial: item.colorInicial } : {}),
      ...(item.vidrioInicial ? { vidrioInicial: item.vidrioInicial } : {}),
      ...(item.aperturaInicial ? { aperturaInicial: item.aperturaInicial } : {}),
      ...(item.lineaNombre ? { lineaNombre: String(item.lineaNombre).slice(0, 80) } : {}),
    }));
    updatePayload.subtotal = Number.isFinite(finishUpdate.subtotal) ? Number(finishUpdate.subtotal) : 0;
    updatePayload.descuentoVal = Number.isFinite(finishUpdate.descuentoVal)
      ? Number(finishUpdate.descuentoVal)
      : 0;
    updatePayload.ivaVal = Number.isFinite(finishUpdate.ivaVal) ? Number(finishUpdate.ivaVal) : 0;
    updatePayload.total = Number.isFinite(finishUpdate.total) ? Number(finishUpdate.total) : 0;
    updatePayload.anticipoSugerido = Number.isFinite(finishUpdate.anticipoSugerido)
      ? Number(finishUpdate.anticipoSugerido)
      : 0;
    updatePayload.acabadosSeleccionados = finishUpdate.acabadosSeleccionados;
  }
  const ref = doc(db, 'presupuestos_interactivos', exactDocId);
  try {
    await updateDoc(ref, updatePayload);
    return true;
  } catch (err) {
    if (hasFinishPayload && isFirestorePermissionDeniedError(err)) {
      try {
        await updateDoc(ref, minimalPayload);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

export async function deletePresupuestoInteractivoCloud(
  quoteId: string
): Promise<{ deleted: boolean; permissionDenied?: boolean }> {
  const exactDocId = toExactQuoteDocId(quoteId);
  if (!exactDocId) return { deleted: false };
  const ref = doc(db, 'presupuestos_interactivos', exactDocId);
  try {
    await deleteDoc(ref);
    return { deleted: true };
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
      return { deleted: false };
    }
    if (isFirestorePermissionDeniedError(err)) {
      return { deleted: false, permissionDenied: true };
    }
    if (!isFirestoreOfflineError(err)) {
      console.warn('No se pudo eliminar presupuesto interactivo en Firestore:', err);
    }
    return { deleted: false };
  }
}






