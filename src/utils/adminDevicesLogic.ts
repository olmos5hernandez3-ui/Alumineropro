import {
  CloudDeviceRecord,
  formatClientHeaderDisplay,
  formatMxPhoneDashed,
  inferEstadoFromUbicacion,
  isColleaguePromoPlan,
  isFreeTestProRecord,
  isProActive,
  isUnassignedAutoTrialDevice,
  normalizeDeviceIdInput,
  normalizeEstadoMexico,
} from './alumineroLogic';
import {
  AdminKeyRecord,
  LicenciaState,
} from './storageHelpers';
import { SECTION_ANALYTICS_STORAGE_KEY } from './marginTrafficLight';
import type { CloudUsuarioRecord } from './cloudSync';
import {
  cloudDeviceToNormalizedHistorical,
  extractRealPhoneLast10,
  extractRealWorkshopNameKey,
  extractValidDeviceId,
  isGenericAdminOrPlaceholderName,
  isGenericOrEmptyKeyValue,
  mergeAndDeduplicateHistoricalRecords,
  normalizeHistoricalEmail,
  type NormalizedHistoricalRecord,
} from './adminHistoricalSync';

export const LOCAL_DEVICE_REGISTRY_STORAGE_KEY = 'aluminero_local_device_registry_v1';
export const LOCAL_DEVICE_REGISTRY_MAX_ENTRIES = 2000;

export type UnifiedSimpleDeviceStatus = 'gratis' | 'prueba3d' | 'pro' | 'bloqueado';

export type UnifiedPlanTier =
  | 'gratis'
  | 'colega3d'
  | 'prueba_gratis'
  | '30d'
  | '90d'
  | '365d'
  | 'otros_pro'
  | 'bloqueado';

export interface UnifiedAdminDeviceRow {
  deviceId: string;
  ownerUid?: string;
  isSelf: boolean;
  tallerNombre: string;
  clienteRaw: string;
  clienteDisplay: string;
  nombreSolo: string;
  telefonoDisplay: string;
  linkedEmail: string;
  estado: string;
  municipio: string;
  ubicacion: string;
  deviceLabel: string;
  tier: UnifiedPlanTier;
  simpleStatus: UnifiedSimpleDeviceStatus;
  hasActivePro: boolean;
  isBlocked: boolean;
  isRevoked: boolean;
  isTest: boolean;
  hasValidPhone?: boolean;
  isProtectedAdmin?: boolean;
  planCode: string;
  planLabel: string;
  keyCode: string;
  promoColegaUsed: boolean;
  fechaActivacionColega: number | null;
  activatedAt: number | null;
  expiresAt: number | null;
  trialHoursRemaining: number | null;
  firstSeenAt: number;
  lastSeenAt: number;
  activeDays?: string[];
  activeDaysCount?: number;
  isRecurrent?: boolean;
  retentionLabel?: string;
  cotizacionesUsadas?: number;
  phoneDigits10?: string;
  whatsappUrl?: string | null;
  mergedDeviceIds?: string[];
  duplicateCount?: number;
  historyKeys: AdminKeyRecord[];
  deleteRecord: AdminKeyRecord;
}

export interface UnifiedAdminKpis {
  totalUsers: number;
  gratis: number;
  colega3d: number;
  pruebasGratis: number;
  pro30: number;
  pro90: number;
  pro365: number;
  otrosPro: number;
  totalProPaid: number;
  totalProIncluyendoPrueba: number;
  bloqueados: number;
  colegaUsadaTotal: number;
}

export interface SafeTestCleanupPlan {
  removableDeviceIds: string[];
  removableAdminKeyIds: string[];
  localTelemetryHits: number;
  protectedCount: number;
}

function classifyUnifiedTier(params: {
  isBlocked: boolean;
  hasActivePro: boolean;
  planCode: string;
  planLabel: string;
  dias?: number | null;
  keyCode?: string;
  tipo?: string | null;
}): UnifiedPlanTier {
  if (params.isBlocked) return 'bloqueado';
  if (!params.hasActivePro) return 'gratis';
  if (
    isFreeTestProRecord({
      tipo: params.tipo,
      planCode: params.planCode,
      planLabel: params.planLabel,
      keyCode: params.keyCode,
    })
  ) {
    return 'prueba_gratis';
  }
  const code = (params.planCode || '').toUpperCase();
  const label = (params.planLabel || '').toLowerCase();
  const dias = params.dias ?? null;
  if (isColleaguePromoPlan(code, dias, params.keyCode) || label.includes('3 días') || label.includes('colega')) {
    return 'colega3d';
  }
  if (code === 'M' || dias === 30 || label.includes('30 días') || label.includes('mensual')) return '30d';
  if (code === 'Q' || dias === 90 || label.includes('90 días') || label.includes('trimestral')) return '90d';
  if (code === 'A' || dias === 365 || label.includes('1 año') || label.includes('anual') || label.includes('vitalici')) {
    return '365d';
  }
  return 'otros_pro';
}

export function loadLocalDeviceRegistry(): CloudDeviceRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_DEVICE_REGISTRY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CloudDeviceRecord =>
        Boolean(item && typeof item === 'object' && typeof (item as CloudDeviceRecord).deviceId === 'string')
    );
  } catch {
    return [];
  }
}

function compactCloudDeviceForLocalStorage(r: CloudDeviceRecord, normId: string): CloudDeviceRecord {
  const { homeMenuLayout: _omitLayout, ...rest } = r;
  return {
    ...rest,
    deviceId: normId,
    activeDays: Array.isArray(r.activeDays) ? r.activeDays.slice(-30) : [],
  };
}

export function saveLocalDeviceRegistry(records: CloudDeviceRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    const dedup = new Map<string, CloudDeviceRecord>();
    for (const r of records) {
      const norm = normalizeDeviceIdInput(r.deviceId);
      if (!norm) continue;
      dedup.set(norm, compactCloudDeviceForLocalStorage(r, norm));
    }
    const sorted = Array.from(dedup.values())
      .sort((a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0))
      .slice(0, LOCAL_DEVICE_REGISTRY_MAX_ENTRIES);
    window.localStorage.setItem(LOCAL_DEVICE_REGISTRY_STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // ignore storage quota issues
  }
}

/**
 * Fusiona un padrón histórico consolidado con el registro local existente sin eliminar
 * ningún usuario real previo, deduplicando por deviceId, uid y email.
 */
export function mergeConsolidatedIntoLocalRegistry(
  incomingRecords: CloudDeviceRecord[],
  nowMs = Date.now()
): CloudDeviceRecord[] {
  const existing = loadLocalDeviceRegistry();
  const normalized: NormalizedHistoricalRecord[] = [];
  for (const rec of existing) {
    const n = cloudDeviceToNormalizedHistorical(rec, 'devices', nowMs);
    if (n) normalized.push(n);
  }
  for (const rec of incomingRecords || []) {
    const n = cloudDeviceToNormalizedHistorical(rec, 'devices', nowMs);
    if (n) normalized.push(n);
  }
  const merged = mergeAndDeduplicateHistoricalRecords(normalized, nowMs).devices;
  saveLocalDeviceRegistry(merged);
  return merged;
}

export function upsertLocalDeviceRegistryEntry(
  entry: Partial<CloudDeviceRecord> & { deviceId: string }
): CloudDeviceRecord[] {
  const norm = normalizeDeviceIdInput(entry.deviceId);
  if (!norm) return loadLocalDeviceRegistry();
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const list = loadLocalDeviceRegistry();
  const idx = list.findIndex((item) => normalizeDeviceIdInput(item.deviceId) === norm);
  const existing = idx >= 0 ? list[idx] : null;
  const tallerClean = String(
    entry.tallerNombre ?? entry.nombreTaller ?? existing?.tallerNombre ?? existing?.nombreTaller ?? ''
  )
    .trim()
    .slice(0, 120);
  const activeDays = Array.from(
    new Set([...(existing?.activeDays || []), ...(entry.activeDays || [today])])
  )
    .filter(Boolean)
    .sort()
    .slice(-60);
  const proActiveVal =
    entry.proActive !== undefined ? Boolean(entry.proActive) : Boolean(existing?.proActive);
  const blockedVal =
    entry.blocked !== undefined ? Boolean(entry.blocked) : Boolean(existing?.blocked);
  const revokedVal =
    entry.revoked !== undefined ? Boolean(entry.revoked) : Boolean(existing?.revoked);
  const planCodeVal = String(entry.planCode ?? existing?.planCode ?? (proActiveVal ? 'PRO' : 'FREE'))
    .trim()
    .slice(0, 24) || 'FREE';
  const statusVal: 'free' | 'pro' | 'blocked' =
    entry.status ??
    (blockedVal || planCodeVal === 'BLOCKED'
      ? 'blocked'
      : proActiveVal && !revokedVal && planCodeVal !== 'FREE' && planCodeVal !== 'REVOKED'
        ? 'pro'
        : 'free');
  const merged: CloudDeviceRecord = {
    ...(existing || {}),
    ...entry,
    deviceId: norm,
    cliente: String(entry.cliente ?? existing?.cliente ?? tallerClean).trim().slice(0, 120),
    tallerNombre: tallerClean || existing?.tallerNombre || '',
    nombreTaller: tallerClean || existing?.nombreTaller || '',
    deviceLabel: String(entry.deviceLabel ?? existing?.deviceLabel ?? 'Navegador Web').slice(0, 80),
    firstSeenAt: existing?.firstSeenAt || entry.firstSeenAt || now,
    lastSeenAt: Math.max(existing?.lastSeenAt || 0, entry.lastSeenAt || entry.ultimaConexion || now),
    ultimaConexion: Math.max(existing?.ultimaConexion || 0, entry.ultimaConexion || entry.lastSeenAt || now),
    totalSessions: Math.max(existing?.totalSessions || 1, entry.totalSessions || 1),
    totalMinutes: Math.max(existing?.totalMinutes || 1, entry.totalMinutes || 1),
    activeDays,
    proActive: proActiveVal,
    plan: statusVal === 'pro' ? 'pro' : 'gratis',
    planCode: planCodeVal,
    planLabel: String(
      entry.planLabel ?? existing?.planLabel ?? (statusVal === 'pro' ? 'PRO' : 'Versión Gratuita')
    ).slice(0, 80),
    status: statusVal,
    expiresAt: entry.expiresAt !== undefined ? entry.expiresAt : (existing?.expiresAt ?? null),
    lastKey: String(entry.lastKey ?? existing?.lastKey ?? '').trim().toUpperCase().slice(0, 40),
    updatedAt: entry.updatedAt || now,
    revoked: revokedVal,
    revokedAt: entry.revokedAt !== undefined ? entry.revokedAt : (existing?.revokedAt ?? null),
    blocked: blockedVal,
    blockedAt: entry.blockedAt !== undefined ? entry.blockedAt : (existing?.blockedAt ?? null),
    trialActive: entry.trialActive !== undefined ? Boolean(entry.trialActive) : Boolean(existing?.trialActive),
    adminAssigned:
      entry.adminAssigned !== undefined ? Boolean(entry.adminAssigned) : Boolean(existing?.adminAssigned),
    promo_colega_usada:
      entry.promo_colega_usada !== undefined
        ? Boolean(entry.promo_colega_usada)
        : Boolean(existing?.promo_colega_usada),
    fecha_activacion_colega:
      entry.fecha_activacion_colega !== undefined
        ? entry.fecha_activacion_colega
        : (existing?.fecha_activacion_colega ?? null),
    isTest: entry.isTest !== undefined ? Boolean(entry.isTest) : existing?.isTest,
  };
  const next = idx >= 0 ? list.map((it, i) => (i === idx ? merged : it)) : [merged, ...list];
  saveLocalDeviceRegistry(next);
  return next;
}

export function removeDevicesFromLocalRegistry(deviceIds: string[]): CloudDeviceRecord[] {
  const removeSet = new Set(
    (deviceIds || []).map((id) => normalizeDeviceIdInput(id)).filter(Boolean)
  );
  if (removeSet.size === 0) return loadLocalDeviceRegistry();
  const next = loadLocalDeviceRegistry().filter(
    (item) => !removeSet.has(normalizeDeviceIdInput(item.deviceId))
  );
  saveLocalDeviceRegistry(next);
  return next;
}

const TIMESTAMP_LIKE_KEYS = new Set([
  'updatedAt',
  'createdAt',
  'timestamp',
  'lastUpdated',
  'lastSeenAt',
  'firstSeenAt',
]);

/**
 * Cuenta eventos locales de telemetría usando `.length` de entradas/secciones registradas
 * y NUNCA suma marcas de tiempo (epoch ms como `updatedAt`).
 */
export function countLocalTelemetryEventsFromRaw(raw: string | null): number {
  if (!raw) return 0;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed) return 0;
    if (Array.isArray(parsed)) {
      return parsed.length;
    }
    if (typeof parsed !== 'object') return 0;
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.events)) {
      return obj.events.length;
    }
    const sectionVisits =
      obj.sectionVisits && typeof obj.sectionVisits === 'object' && !Array.isArray(obj.sectionVisits)
        ? Object.keys(obj.sectionVisits as Record<string, unknown>).filter(
            (k) => !TIMESTAMP_LIKE_KEYS.has(k)
          )
        : [];
    const dailyHourlyHits =
      obj.dailyHourlyHits && typeof obj.dailyHourlyHits === 'object' && !Array.isArray(obj.dailyHourlyHits)
        ? Object.keys(obj.dailyHourlyHits as Record<string, unknown>).filter(
            (k) => !TIMESTAMP_LIKE_KEYS.has(k)
          )
        : [];
    if (sectionVisits.length > 0 || dailyHourlyHits.length > 0) {
      return sectionVisits.length + dailyHourlyHits.length;
    }
    const nonTimestampKeys = Object.keys(obj).filter((k) => !TIMESTAMP_LIKE_KEYS.has(k));
    return nonTimestampKeys.length;
  } catch {
    return 0;
  }
}

export function clearAdminLocalTelemetry(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(SECTION_ANALYTICS_STORAGE_KEY);
    const hits = countLocalTelemetryEventsFromRaw(raw);
    window.localStorage.removeItem(SECTION_ANALYTICS_STORAGE_KEY);
    return hits;
  } catch {
    return 0;
  }
}

export function countLocalTelemetryHits(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(SECTION_ANALYTICS_STORAGE_KEY);
    return countLocalTelemetryEventsFromRaw(raw);
  } catch {
    return 0;
  }
}

export const ADMIN_PROTECTED_EMAIL = 'olmos5hernandez3@gmail.com';

const TEST_DEVICE_PATTERN = /(^|[-_\s])(TEST|DEMO|QA|PRUEBA|SANDBOX|SIMULAD|DUMMY|TEMP|MOCK|AUTO[-_]?TEST|DEV[-_]?LOCAL)/i;
const FAKE_DEMO_WORKSHOP_NAMES = [
  'taller demo',
  'aluminio del norte',
  'aluminios del norte',
  'aluminio del valle',
  'aluminios del valle',
  'aluminios jalisco',
  'aluminio jalisco',
  'aluminios sincronizados',
  'taller movil',
];
const FAKE_DEMO_DEVICE_IDS = new Set(['ALM-ADMIN01']);
const FAKE_DEMO_PHONE_DIGITS = [
  '3348927104',
  '5512345678',
  '5587654321',
  '3312345678',
  '12345678',
  '87654321',
  '01234567',
  '23456789',
  '1234567890',
  '0987654321',
  '9876543210',
  '5551234567',
  '00000000',
  '11111111',
  '22222222',
  '33333333',
  '44444444',
  '55555555',
  '66666666',
  '77777777',
  '88888888',
  '99999999',
];

function normalizePlainTextForTestMatch(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isFakePhoneSequence(telefono?: string | null): boolean {
  const digitsOnly = String(telefono || '').replace(/\D/g, '');
  if (!digitsOnly) return false;
  if (/(\d)\1{7,}/.test(digitsOnly)) return true;
  if (FAKE_DEMO_PHONE_DIGITS.some((seq) => digitsOnly.includes(seq))) return true;
  return false;
}

export function validateWorkshopRegistrationPhone(
  telefono?: string | null,
  minDigits: number = 8
): { ok: boolean; error?: string } {
  const digits = String(telefono || '').replace(/\D/g, '');
  if (digits.length < minDigits) {
    return {
      ok: false,
      error: `Ingresa un número de WhatsApp real (mínimo ${minDigits} dígitos).`,
    };
  }
  if (isFakePhoneSequence(digits)) {
    return {
      ok: false,
      error:
        'Ingresa un número de WhatsApp real. No se permiten teléfonos de prueba ni secuencias falsas (ej. 12345678, 00000000, 11111111).',
    };
  }
  return { ok: true };
}

export function isProtectedAdminAccount(params: {
  email?: string | null;
  linkedEmail?: string | null;
  uid?: string | null;
  selfUid?: string | null;
  isSelf?: boolean;
  deviceId?: string | null;
  selfDeviceId?: string | null;
}): boolean {
  const email = String(params.email || params.linkedEmail || '').trim().toLowerCase();
  if (email === ADMIN_PROTECTED_EMAIL) return true;
  if (params.isSelf === true) return true;
  const uid = String(params.uid || '').trim();
  const selfUid = String(params.selfUid || '').trim();
  if (uid && selfUid && uid === selfUid) return true;
  const normDev = normalizeDeviceIdInput(params.deviceId || '');
  const normSelf = normalizeDeviceIdInput(params.selfDeviceId || '');
  if (normDev && normSelf && normDev === normSelf) return true;
  return false;
}

export function hasValidWorkshopPhone(
  telefono?: string | null,
  clienteFallback?: string | null
): boolean {
  const directDigits = String(telefono || '').replace(/\D/g, '');
  let candidate = directDigits;
  if (candidate.length < 10 && clienteFallback) {
    const match = String(clienteFallback).match(/(?:\+?52[\s-]*)?(\d[\d\s-]{8,13}\d)/);
    if (match) {
      candidate = match[1].replace(/\D/g, '');
    }
  }
  if (!candidate) return false;
  if (candidate.length === 12 && candidate.startsWith('52')) {
    candidate = candidate.slice(2);
  } else if (candidate.length === 13 && candidate.startsWith('521')) {
    candidate = candidate.slice(3);
  } else if (candidate.length > 10) {
    candidate = candidate.slice(-10);
  }
  if (candidate.length !== 10) return false;
  if (isFakePhoneSequence(candidate)) return false;
  return true;
}

export function normalizeMxPhone10(
  telefono?: string | null,
  clienteFallback?: string | null
): string {
  const directDigits = String(telefono || '').replace(/\D/g, '');
  let candidate = directDigits;
  if (candidate.length < 10 && clienteFallback) {
    const match = String(clienteFallback).match(/(?:\+?52[\s-]*)?(\d[\d\s-]{8,13}\d)/);
    if (match) {
      candidate = match[1].replace(/\D/g, '');
    }
  }
  if (!candidate) return '';
  if (candidate.length === 12 && candidate.startsWith('52')) {
    candidate = candidate.slice(2);
  } else if (candidate.length === 13 && candidate.startsWith('521')) {
    candidate = candidate.slice(3);
  } else if (candidate.length > 10) {
    candidate = candidate.slice(-10);
  }
  if (candidate.length !== 10) return '';
  if (isFakePhoneSequence(candidate)) return '';
  return candidate;
}

export function buildMxWhatsappUrl(
  telefono?: string | null,
  message?: string
): string | null {
  const digits10 = normalizeMxPhone10(telefono);
  if (!digits10) return null;
  const base = `https://wa.me/52${digits10}`;
  const cleanMsg = String(message || '').trim();
  return cleanMsg ? `${base}?text=${encodeURIComponent(cleanMsg)}` : base;
}

export function computeWorkshopRetention(params: {
  activeDays?: string[] | null;
  firstSeenAt?: number;
  lastSeenAt?: number;
}): {
  activeDays: string[];
  activeDaysCount: number;
  isRecurrent: boolean;
  retentionLabel: string;
} {
  const daySet = new Set<string>();
  for (const raw of params.activeDays || []) {
    const clean = String(raw || '').trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      daySet.add(clean);
    }
  }
  if (typeof params.firstSeenAt === 'number' && Number.isFinite(params.firstSeenAt) && params.firstSeenAt > 0) {
    daySet.add(new Date(params.firstSeenAt).toISOString().slice(0, 10));
  }
  if (typeof params.lastSeenAt === 'number' && Number.isFinite(params.lastSeenAt) && params.lastSeenAt > 0) {
    daySet.add(new Date(params.lastSeenAt).toISOString().slice(0, 10));
  }
  const activeDays = Array.from(daySet).sort().slice(-60);
  const activeDaysCount = Math.max(1, activeDays.length);
  const isRecurrent = activeDaysCount >= 2;
  const retentionLabel = isRecurrent ? `Recurrente ${activeDaysCount} días` : '1 visita';
  return {
    activeDays,
    activeDaysCount,
    isRecurrent,
    retentionLabel,
  };
}

export function isExplicitOrPatternTestDevice(params: {
  deviceId: string;
  tallerNombre?: string;
  cliente?: string;
  telefono?: string;
  linkedEmail?: string;
  isTest?: boolean;
  requireValidPhone?: boolean;
}): boolean {
  if (String(params.linkedEmail || '').trim().toLowerCase() === ADMIN_PROTECTED_EMAIL) {
    return false;
  }
  if (params.isTest === true) return true;
  const normId = normalizeDeviceIdInput(params.deviceId || '');
  if (normId && FAKE_DEMO_DEVICE_IDS.has(normId)) return true;

  const hay = `${params.deviceId || ''} ${params.tallerNombre || ''} ${params.cliente || ''}`.trim();
  if (TEST_DEVICE_PATTERN.test(hay)) return true;

  const normNames = `${normalizePlainTextForTestMatch(params.tallerNombre)} ${normalizePlainTextForTestMatch(params.cliente)}`.trim();
  if (normNames && FAKE_DEMO_WORKSHOP_NAMES.some((fake) => normNames.includes(fake))) {
    return true;
  }

  const rawPhonePool = `${params.telefono || ''} ${params.cliente || ''}`;
  if (isFakePhoneSequence(rawPhonePool)) {
    return true;
  }

  if (params.requireValidPhone && !hasValidWorkshopPhone(params.telefono, params.cliente)) {
    return true;
  }

  return false;
}

export function purgeFakeEntriesFromLocalDeviceRegistry(
  selfDeviceId?: string | null
): { kept: CloudDeviceRecord[]; removedIds: string[] } {
  const current = loadLocalDeviceRegistry();
  const cleanSelf = normalizeDeviceIdInput(selfDeviceId || '');
  const kept: CloudDeviceRecord[] = [];
  const removedIds: string[] = [];

  for (const item of current) {
    const normId = normalizeDeviceIdInput(item.deviceId || '');
    const protectedAdmin = isProtectedAdminAccount({
      email: item.linkedEmail,
      deviceId: normId,
      selfDeviceId: cleanSelf,
    });
    if (protectedAdmin) {
      kept.push(item);
      continue;
    }
    const rawItemTel =
      item.tallerWhatsapp ||
      (item as unknown as { telefono?: string; whatsapp?: string }).telefono ||
      (item as unknown as { telefono?: string; whatsapp?: string }).whatsapp ||
      '';
    const isFakeOrInvalid = isExplicitOrPatternTestDevice({
      deviceId: normId || item.deviceId,
      tallerNombre: item.tallerNombre || item.nombreTaller,
      cliente: item.cliente,
      telefono: rawItemTel,
      linkedEmail: item.linkedEmail,
      isTest: item.isTest,
      requireValidPhone: true,
    });
    if (isFakeOrInvalid) {
      if (normId) removedIds.push(normId);
    } else {
      kept.push(item);
    }
  }

  if (removedIds.length > 0) {
    saveLocalDeviceRegistry(kept);
  }
  return { kept, removedIds };
}

/**
 * Construye una única fuente unificada y deduplicada de dispositivos únicos
 * combinando Firestore `devices`, Firestore `usuarios`, `adminKeys`, el registro
 * local silencioso y el equipo actual para alimentar las 4 tarjetas KPI y la lista detallada.
 */
export function buildUnifiedAdminDevicesDirectory(params: {
  cloudDevices: CloudDeviceRecord[];
  historicalRecords?: CloudDeviceRecord[] | null;
  serverUsuarios?: CloudUsuarioRecord[] | null;
  adminKeys: AdminKeyRecord[];
  localRegistry?: CloudDeviceRecord[];
  selfDeviceId: string;
  selfTallerNombre?: string;
  selfTallerTel?: string;
  selfTallerEstado?: string;
  selfTallerMunicipio?: string;
  selfTallerUbicacion?: string;
  selfClienteDefault?: string;
  selfLicencia?: LicenciaState | null;
  selfCotizacionesUsadas?: number;
  revokedDevicesMap?: Record<string, number>;
  revokedKeys?: string[];
  countersResetAt?: number;
  nowMs?: number;
}): {
  devices: UnifiedAdminDeviceRow[];
  kpis: UnifiedAdminKpis;
} {
  const now = typeof params.nowMs === 'number' && Number.isFinite(params.nowMs) ? params.nowMs : Date.now();
  const cleanSelfId = normalizeDeviceIdInput(params.selfDeviceId) || params.selfDeviceId.trim().toUpperCase();
  const resetAt = Math.max(0, Number(params.countersResetAt) || 0);
  const revokedMap = params.revokedDevicesMap || {};
  const revokedKeysSet = new Set(
    (params.revokedKeys || []).map((k) => String(k || '').trim().toUpperCase()).filter(Boolean)
  );

  // 1. Consolidar llaves por deviceId normalizado
  const keysByDevice = new Map<string, AdminKeyRecord[]>();
  for (const k of params.adminKeys || []) {
    if (resetAt > 0 && (k.createdAt || 0) < resetAt) continue;
    const norm = normalizeDeviceIdInput(k.deviceId);
    if (!norm) continue;
    const list = keysByDevice.get(norm) || [];
    list.push(k);
    keysByDevice.set(norm, list);
  }
  for (const [norm, list] of keysByDevice.entries()) {
    list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    keysByDevice.set(norm, list);
  }

  // 2. Consolidar mapa de dispositivos deduplicando por deviceId, ownerUid y linkedEmail
  //    (localRegistry -> historicalRecords -> usuarios -> cloudDevices; cloud tiene prioridad en licencia)
  //    Respetando estrictamente: ignorar claves genéricas/vacías, no fusionar teléfonos reales distintos
  //    ni nombres de taller reales distintos sin compartir exactamente el mismo deviceId válido,
  //    y nunca sobrescribir nombres/teléfonos reales con la etiqueta local "Administrador".
  const mergedDevById = new Map<string, CloudDeviceRecord>();
  const uidToCanonicalIds = new Map<string, string[]>();
  const emailToCanonicalIds = new Map<string, string[]>();
  const aliasIdToCanonicalIds = new Map<string, string[]>();

  const isAlmPrefixed = (id: string) => !isGenericOrEmptyKeyValue(id) && /^ALM-[A-Z0-9-]{3,}$/i.test(id);

  const addIndexEntry = (map: Map<string, string[]>, key: string, canonicalId: string) => {
    if (!key || isGenericOrEmptyKeyValue(key)) return;
    const list = map.get(key);
    if (!list) {
      map.set(key, [canonicalId]);
    } else if (!list.includes(canonicalId)) {
      list.push(canonicalId);
    }
  };

  const pickBestNonGenericName = (...candidates: Array<string | undefined>): string => {
    for (const c of candidates) {
      const trimmed = String(c || '').trim();
      if (trimmed && !isGenericAdminOrPlaceholderName(trimmed)) {
        return trimmed;
      }
    }
    for (const c of candidates) {
      const trimmed = String(c || '').trim();
      if (
        trimmed &&
        !['cliente sin nombre', 'sin nombre de taller', 'usuario sin nombre'].includes(
          trimmed.toLowerCase()
        )
      ) {
        return trimmed;
      }
    }
    return '';
  };

  const getRecordPhoneRaw = (r: CloudDeviceRecord): string =>
    String(
      r.tallerWhatsapp ||
        (r as unknown as { telefono?: string; whatsapp?: string }).telefono ||
        (r as unknown as { telefono?: string; whatsapp?: string }).whatsapp ||
        ''
    ).trim();

  const recordsHaveConflictingIdentity = (
    prev: CloudDeviceRecord,
    rec: CloudDeviceRecord,
    incomingNormId: string,
    candidateCanonicalId: string
  ): boolean => {
    const prevPhone = extractRealPhoneLast10(getRecordPhoneRaw(prev), prev.cliente);
    const recPhone = extractRealPhoneLast10(getRecordPhoneRaw(rec), rec.cliente);
    if (prevPhone && recPhone && prevPhone !== recPhone) {
      return true;
    }

    const prevValidDev = extractValidDeviceId(prev.deviceId);
    const recValidDev = extractValidDeviceId(rec.deviceId);
    const sharesExactValidDeviceId = Boolean(
      prevValidDev &&
        recValidDev &&
        prevValidDev === recValidDev &&
        isAlmPrefixed(prevValidDev) &&
        isAlmPrefixed(recValidDev)
    );

    const prevNameKey = extractRealWorkshopNameKey(prev.tallerNombre || prev.nombreTaller, prev.cliente);
    const recNameKey = extractRealWorkshopNameKey(rec.tallerNombre || rec.nombreTaller, rec.cliente);
    if (prevNameKey && recNameKey && prevNameKey !== recNameKey && !sharesExactValidDeviceId) {
      return true;
    }

    // Evitar que el equipo local `Administrador` (cleanSelfId) absorba otro taller real distinto por email/alias
    if (cleanSelfId && !sharesExactValidDeviceId) {
      const prevIsSelf = candidateCanonicalId === cleanSelfId || prevValidDev === cleanSelfId;
      const recIsSelf = incomingNormId === cleanSelfId || recValidDev === cleanSelfId;
      if (prevIsSelf !== recIsSelf) {
        const otherHasRealIdentity = prevIsSelf
          ? Boolean(recNameKey || recPhone)
          : Boolean(prevNameKey || prevPhone);
        const selfHasAdminOnly = prevIsSelf ? !prevNameKey : !recNameKey;
        if (otherHasRealIdentity && selfHasAdminOnly) {
          return true;
        }
      }
    }

    return false;
  };

  const registerSecondaryIndexes = (canonicalId: string, rec: CloudDeviceRecord) => {
    const rawUid = typeof rec.ownerUid === 'string' ? rec.ownerUid.trim() : '';
    if (rawUid && !isGenericOrEmptyKeyValue(rawUid)) {
      const normUid = rawUid.toLowerCase();
      addIndexEntry(uidToCanonicalIds, normUid, canonicalId);
      const uidAsDev = extractValidDeviceId(rawUid);
      if (uidAsDev && uidAsDev !== canonicalId) {
        addIndexEntry(aliasIdToCanonicalIds, uidAsDev, canonicalId);
      }
    }
    const normEmail = normalizeHistoricalEmail(rec.linkedEmail);
    if (normEmail && !isGenericOrEmptyKeyValue(normEmail)) {
      addIndexEntry(emailToCanonicalIds, normEmail, canonicalId);
    }
  };

  const allocateUniqueCanonicalId = (baseNorm: string, rec: CloudDeviceRecord): string => {
    if (!mergedDevById.has(baseNorm)) return baseNorm;
    const rawUid = typeof rec.ownerUid === 'string' ? rec.ownerUid.trim() : '';
    if (rawUid && !isGenericOrEmptyKeyValue(rawUid)) {
      const uidNorm = normalizeDeviceIdInput(rawUid);
      if (uidNorm && !isGenericOrEmptyKeyValue(uidNorm) && !mergedDevById.has(uidNorm)) {
        return uidNorm;
      }
    }
    let suffix = 2;
    while (mergedDevById.has(`${baseNorm}-${suffix}`)) suffix++;
    return `${baseNorm}-${suffix}`;
  };

  const upsertIntoMap = (rec: CloudDeviceRecord, priority: 'local' | 'historical' | 'usuario' | 'cloud') => {
    if (isGenericOrEmptyKeyValue(rec.deviceId)) return;
    const norm = normalizeDeviceIdInput(rec.deviceId);
    if (!norm || isGenericOrEmptyKeyValue(norm)) return;
    if (resetAt > 0) {
      const ts = Math.max(rec.lastSeenAt || 0, rec.ultimaConexion || 0, rec.updatedAt || 0, rec.firstSeenAt || 0);
      if (ts > 0 && ts < resetAt) return;
    }

    const rawUid = typeof rec.ownerUid === 'string' ? rec.ownerUid.trim() : '';
    const normUid = rawUid && !isGenericOrEmptyKeyValue(rawUid) ? rawUid.toLowerCase() : '';
    const normEmail = normalizeHistoricalEmail(rec.linkedEmail);

    const candidateKeys: string[] = [];
    const pushCandidates = (list?: string[]) => {
      if (!list) return;
      for (const k of list) {
        if (k && mergedDevById.has(k) && !candidateKeys.includes(k)) {
          candidateKeys.push(k);
        }
      }
    };
    if (mergedDevById.has(norm)) candidateKeys.push(norm);
    pushCandidates(aliasIdToCanonicalIds.get(norm));
    if (normUid) pushCandidates(uidToCanonicalIds.get(normUid));
    if (normEmail) pushCandidates(emailToCanonicalIds.get(normEmail));

    let existingKey: string | undefined;
    for (const cand of candidateKeys) {
      const prevCand = mergedDevById.get(cand);
      if (!prevCand) continue;
      if (!recordsHaveConflictingIdentity(prevCand, rec, norm, cand)) {
        existingKey = cand;
        break;
      }
    }

    if (!existingKey) {
      const finalKey = allocateUniqueCanonicalId(norm, rec);
      const initialRec: CloudDeviceRecord = {
        ...rec,
        deviceId: finalKey,
        ...(normEmail ? { linkedEmail: normEmail } : {}),
      };
      mergedDevById.set(finalKey, initialRec);
      registerSecondaryIndexes(finalKey, initialRec);
      return;
    }

    const prev = mergedDevById.get(existingKey)!;
    // Preferir ID tipo ALM-... como clave canónica si el nuevo lo es y el anterior no
    const targetId =
      existingKey !== norm &&
      isAlmPrefixed(norm) &&
      !isAlmPrefixed(existingKey) &&
      !mergedDevById.has(norm)
        ? norm
        : existingKey;

    if (targetId !== existingKey) {
      mergedDevById.delete(existingKey);
      addIndexEntry(aliasIdToCanonicalIds, existingKey, targetId);
      // Migrar llaves asociadas al ID anterior hacia el nuevo ID canónico
      const prevKeys = keysByDevice.get(existingKey);
      if (prevKeys && prevKeys.length > 0) {
        const nextKeys = [...(keysByDevice.get(targetId) || []), ...prevKeys].sort(
          (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
        );
        keysByDevice.set(targetId, nextKeys);
        keysByDevice.delete(existingKey);
      }
    } else if (norm !== targetId) {
      addIndexEntry(aliasIdToCanonicalIds, norm, targetId);
      const altKeys = keysByDevice.get(norm);
      if (altKeys && altKeys.length > 0) {
        const nextKeys = [...(keysByDevice.get(targetId) || []), ...altKeys].sort(
          (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
        );
        keysByDevice.set(targetId, nextKeys);
        keysByDevice.delete(norm);
      }
    }

    const prevTallerRaw = (prev.tallerNombre || prev.nombreTaller || '').trim();
    const recTallerRaw = (rec.tallerNombre || rec.nombreTaller || '').trim();
    const mergedTaller =
      priority === 'cloud' || priority === 'historical'
        ? pickBestNonGenericName(recTallerRaw, prevTallerRaw)
        : pickBestNonGenericName(prevTallerRaw, recTallerRaw);
    const mergedCliente =
      priority === 'cloud' || priority === 'historical'
        ? pickBestNonGenericName(rec.cliente, prev.cliente, mergedTaller)
        : pickBestNonGenericName(prev.cliente, rec.cliente, mergedTaller);

    const prevPhoneRaw = getRecordPhoneRaw(prev);
    const recPhoneRaw = getRecordPhoneRaw(rec);
    const prevHasRealPhone = Boolean(extractRealPhoneLast10(prevPhoneRaw));
    const recHasRealPhone = Boolean(extractRealPhoneLast10(recPhoneRaw));
    const mergedWhatsapp =
      priority === 'cloud' || priority === 'historical'
        ? (recHasRealPhone ? recPhoneRaw : prevHasRealPhone ? prevPhoneRaw : recPhoneRaw || prevPhoneRaw) || undefined
        : (prevHasRealPhone ? prevPhoneRaw : recHasRealPhone ? recPhoneRaw : prevPhoneRaw || recPhoneRaw) || undefined;

    const mergedLastSeen = Math.max(
      prev.lastSeenAt || 0,
      prev.ultimaConexion || 0,
      rec.lastSeenAt || 0,
      rec.ultimaConexion || 0
    );
    const mergedFirstSeen = Math.min(
      prev.firstSeenAt || mergedLastSeen || now,
      rec.firstSeenAt || mergedLastSeen || now
    );
    const mergedEmail = normEmail || normalizeHistoricalEmail(prev.linkedEmail) || undefined;
    const mergedOwnerUid =
      (rawUid && !isGenericOrEmptyKeyValue(rawUid) ? rawUid : '') ||
      (typeof prev.ownerUid === 'string' && !isGenericOrEmptyKeyValue(prev.ownerUid)
        ? prev.ownerUid.trim()
        : '') ||
      undefined;

    const mergedActiveDays = Array.from(
      new Set([...(prev.activeDays || []), ...(rec.activeDays || [])])
    )
      .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.trim().slice(0, 10)))
      .sort()
      .slice(-60);
    const mergedCotizacionesUsadas = Math.max(
      Number(prev.cotizacionesUsadas) || 0,
      Number(rec.cotizacionesUsadas) || 0
    );

    const mergedRecord: CloudDeviceRecord =
      priority === 'cloud' || priority === 'historical'
        ? {
            ...prev,
            ...rec,
            deviceId: targetId,
            tallerNombre: mergedTaller || undefined,
            nombreTaller: mergedTaller || undefined,
            cliente: mergedCliente || mergedTaller,
            linkedEmail: mergedEmail,
            ownerUid: mergedOwnerUid,
            tallerWhatsapp: mergedWhatsapp,
            estado: normalizeEstadoMexico(rec.estado) || normalizeEstadoMexico(prev.estado) || rec.estado || prev.estado,
            municipio: rec.municipio || prev.municipio,
            ubicacion: rec.ubicacion || prev.ubicacion,
            firstSeenAt: mergedFirstSeen,
            lastSeenAt: mergedLastSeen || now,
            ultimaConexion: mergedLastSeen || now,
            totalSessions: Math.max(prev.totalSessions || 1, rec.totalSessions || 1),
            totalMinutes: Math.max(prev.totalMinutes || 1, rec.totalMinutes || 1),
            activeDays: mergedActiveDays,
            ...(mergedCotizacionesUsadas > 0 ? { cotizacionesUsadas: mergedCotizacionesUsadas } : {}),
            promo_colega_usada: Boolean(prev.promo_colega_usada || rec.promo_colega_usada),
            fecha_activacion_colega: rec.fecha_activacion_colega ?? prev.fecha_activacion_colega ?? null,
            isTest: rec.isTest !== undefined ? rec.isTest : prev.isTest,
          }
        : {
            ...rec,
            ...prev,
            deviceId: targetId,
            tallerNombre: mergedTaller || undefined,
            nombreTaller: mergedTaller || undefined,
            cliente: mergedCliente || mergedTaller,
            linkedEmail: mergedEmail,
            ownerUid: mergedOwnerUid,
            tallerWhatsapp: mergedWhatsapp,
            estado: normalizeEstadoMexico(prev.estado) || normalizeEstadoMexico(rec.estado) || prev.estado || rec.estado,
            municipio: prev.municipio || rec.municipio,
            ubicacion: prev.ubicacion || rec.ubicacion,
            firstSeenAt: mergedFirstSeen,
            lastSeenAt: mergedLastSeen || now,
            ultimaConexion: mergedLastSeen || now,
            totalSessions: Math.max(prev.totalSessions || 1, rec.totalSessions || 1),
            totalMinutes: Math.max(prev.totalMinutes || 1, rec.totalMinutes || 1),
            activeDays: mergedActiveDays,
            ...(mergedCotizacionesUsadas > 0 ? { cotizacionesUsadas: mergedCotizacionesUsadas } : {}),
            promo_colega_usada: Boolean(prev.promo_colega_usada || rec.promo_colega_usada),
            fecha_activacion_colega: prev.fecha_activacion_colega ?? rec.fecha_activacion_colega ?? null,
            isTest: prev.isTest !== undefined ? prev.isTest : rec.isTest,
          };

    mergedDevById.set(targetId, mergedRecord);
    registerSecondaryIndexes(targetId, mergedRecord);
  };

  for (const loc of params.localRegistry || []) {
    upsertIntoMap(loc, 'local');
  }

  for (const hist of params.historicalRecords || []) {
    upsertIntoMap(hist, 'historical');
  }

  for (const u of params.serverUsuarios || []) {
    const validDevId = !isGenericOrEmptyKeyValue(u.deviceId) ? String(u.deviceId).trim() : '';
    const validUid = !isGenericOrEmptyKeyValue(u.uid) ? String(u.uid).trim() : '';
    const rawId = validDevId || validUid;
    if (!rawId) continue;
    const norm = normalizeDeviceIdInput(rawId);
    if (!norm || isGenericOrEmptyKeyValue(norm)) continue;
    const lastMs = u.ultimaConexionMs || u.fechaRegistroMs || now;
    const firstMs = u.fechaRegistroMs || lastMs;
    const uTaller = (u.tallerNombre || '').trim();
    const uNombre = (u.nombreCompleto || '').trim();
    const uCliente = pickBestNonGenericName(uTaller, uNombre);
    const uTelefono = (u.telefono || '').trim();
    upsertIntoMap(
      {
        deviceId: norm,
        ownerUid: validUid || undefined,
        cliente: uCliente,
        tallerNombre: uTaller || undefined,
        nombreTaller: uTaller || undefined,
        tallerWhatsapp: uTelefono || undefined,
        estado: u.estado || undefined,
        municipio: u.municipio || undefined,
        ubicacion: u.ubicacion || undefined,
        linkedEmail: normalizeHistoricalEmail(u.correo) || undefined,
        deviceLabel: u.dispositivo || 'Navegador Web',
        firstSeenAt: firstMs,
        lastSeenAt: lastMs,
        ultimaConexion: lastMs,
        totalSessions: Math.max(1, Number(u.totalSesiones) || 1),
        totalMinutes: 1,
        activeDays: [],
        proActive: u.plan === 'pro',
        plan: u.plan === 'pro' ? 'pro' : 'gratis',
        planCode: u.plan === 'pro' ? 'PRO' : 'FREE',
        planLabel: u.plan === 'pro' ? 'PRO' : 'Versión Gratuita',
        status: u.plan === 'pro' ? 'pro' : 'free',
        expiresAt: null,
        lastKey: '',
        updatedAt: lastMs,
        revoked: false,
        blocked: false,
        trialActive: false,
        adminAssigned: false,
      },
      'usuario'
    );
  }

  for (const dev of params.cloudDevices || []) {
    upsertIntoMap(dev, 'cloud');
  }

  // Asegurar que el equipo actual esté contabilizado si no hay reset posterior que lo oculte
  if (cleanSelfId && !mergedDevById.has(cleanSelfId) && resetAt === 0) {
    const selfTaller = (params.selfTallerNombre || '').trim();
    const selfLicActive = Boolean(
      params.selfLicencia?.active &&
        (Boolean(params.selfLicencia.activatedKey?.trim()) || Boolean(params.selfLicencia.adminAssigned)) &&
        isProActive(params.selfLicencia, now)
    );
    upsertIntoMap(
      {
        deviceId: cleanSelfId,
        cliente: selfTaller || params.selfClienteDefault?.trim() || 'Este equipo',
        tallerNombre: selfTaller || undefined,
        nombreTaller: selfTaller || undefined,
        estado: params.selfTallerEstado || undefined,
        municipio: params.selfTallerMunicipio || undefined,
        ubicacion: params.selfTallerUbicacion || undefined,
        deviceLabel: 'Este equipo',
        firstSeenAt: now,
        lastSeenAt: now,
        ultimaConexion: now,
        totalSessions: 1,
        totalMinutes: 1,
        activeDays: [new Date(now).toISOString().slice(0, 10)],
        proActive: selfLicActive,
        plan: selfLicActive ? 'pro' : 'gratis',
        planCode: selfLicActive ? params.selfLicencia?.planCode || 'PRO' : 'FREE',
        planLabel: selfLicActive ? params.selfLicencia?.planLabel || 'PRO' : 'Versión Gratuita',
        status: selfLicActive ? 'pro' : 'free',
        expiresAt: selfLicActive ? (params.selfLicencia?.expiresAt ?? null) : null,
        lastKey: selfLicActive ? (params.selfLicencia?.activatedKey || '') : '',
        updatedAt: now,
        revoked: false,
        blocked: false,
        trialActive: false,
        adminAssigned: Boolean(params.selfLicencia?.adminAssigned),
      },
      'local'
    );
  }

  const allIds = Array.from(new Set([...mergedDevById.keys(), ...keysByDevice.keys()])).filter(Boolean);

  const devices: UnifiedAdminDeviceRow[] = allIds
    .map((normId) => {
      const dev = mergedDevById.get(normId) || null;
      const historyKeys = keysByDevice.get(normId) || [];
      const latestKey = historyKeys[0] || null;
      const isSelf = normId === cleanSelfId;

      const isBlocked = Boolean(dev?.blocked || dev?.planCode === 'BLOCKED');
      const keyCode = (latestKey?.key || dev?.lastKey || '').trim().toUpperCase();
      const localRevokedTs = revokedMap[normId] ?? 0;
      const isDevRevoked = Boolean(dev && (dev.revoked || dev.planCode === 'REVOKED'));
      const isKeyRevoked = Boolean(
        latestKey && (latestKey.revoked || localRevokedTs >= latestKey.createdAt || revokedKeysSet.has(keyCode))
      );
      const unassignedAutoTrial = Boolean(dev && !isBlocked && !isDevRevoked && isUnassignedAutoTrialDevice(dev));

      const localSelfActivePro = Boolean(
        isSelf &&
          !isDevRevoked &&
          params.selfLicencia?.active &&
          (Boolean(params.selfLicencia.activatedKey?.trim()) || Boolean(params.selfLicencia.adminAssigned)) &&
          isProActive(params.selfLicencia, now)
      );
      const devActivePro = Boolean(
        dev &&
          !isBlocked &&
          !isDevRevoked &&
          !unassignedAutoTrial &&
          dev.proActive &&
          (dev.expiresAt === null || dev.expiresAt > now)
      );
      const keyActivePro = Boolean(
        latestKey &&
          !isBlocked &&
          !isKeyRevoked &&
          (!dev || !isDevRevoked) &&
          (latestKey.expiresAt === null || latestKey.expiresAt > now)
      );

      const hasActivePro = !isBlocked && (localSelfActivePro || devActivePro || keyActivePro);
      const isRevoked = !isBlocked && !hasActivePro && (isDevRevoked || isKeyRevoked);

      const effectivePlanCode = isBlocked
        ? 'BLOCKED'
        : hasActivePro
          ? localSelfActivePro
            ? params.selfLicencia!.planCode
            : devActivePro
              ? dev!.planCode
              : latestKey?.dias === 3
                ? 'G'
                : latestKey?.dias === 30
                  ? 'M'
                  : latestKey?.dias === 90
                    ? 'Q'
                    : latestKey?.dias === 365
                      ? 'A'
                      : 'PRO'
          : 'FREE';

      const effectivePlanLabel = isBlocked
        ? 'Bloqueado'
        : hasActivePro
          ? localSelfActivePro
            ? params.selfLicencia!.planLabel
            : devActivePro
              ? dev!.planLabel
              : latestKey?.planLabel || 'PRO'
          : isRevoked
            ? 'Versión Gratuita (Revocada)'
            : 'Versión Gratuita';

      const effectiveTipo =
        (localSelfActivePro ? params.selfLicencia?.tipo : null) ||
        latestKey?.tipo ||
        dev?.tipo ||
        (isFreeTestProRecord({
          planCode: effectivePlanCode,
          planLabel: effectivePlanLabel,
          keyCode,
        })
          ? 'prueba_gratis'
          : undefined);

      const tier = classifyUnifiedTier({
        isBlocked,
        hasActivePro,
        planCode: effectivePlanCode,
        planLabel: effectivePlanLabel,
        dias: latestKey?.dias ?? null,
        keyCode,
        tipo: effectiveTipo,
      });

      const simpleStatus: UnifiedSimpleDeviceStatus =
        tier === 'bloqueado'
          ? 'bloqueado'
          : tier === 'colega3d'
            ? 'prueba3d'
            : tier === 'gratis'
              ? 'gratis'
              : 'pro';

      const hasHistoricalColleagueKey = historyKeys.some((k) => isColleaguePromoPlan(null, k.dias, k.key));
      const promoColegaUsed = Boolean(
        dev?.promo_colega_usada || tier === 'colega3d' || hasHistoricalColleagueKey
      );
      const colegaKeyDate =
        historyKeys.find((k) => isColleaguePromoPlan(null, k.dias, k.key))?.createdAt ?? null;
      const fechaActivacionColega =
        dev?.fecha_activacion_colega ?? colegaKeyDate ?? (tier === 'colega3d' ? dev?.updatedAt ?? null : null);

      const activatedAt = hasActivePro
        ? localSelfActivePro
          ? params.selfLicencia!.activatedAt
          : latestKey?.createdAt || dev?.updatedAt || dev?.firstSeenAt || null
        : latestKey?.createdAt || dev?.firstSeenAt || null;

      const expiresAt =
        isBlocked || !hasActivePro
          ? null
          : localSelfActivePro
            ? params.selfLicencia!.expiresAt
            : devActivePro
              ? dev!.expiresAt
              : (latestKey?.expiresAt ?? null);

      const trialHoursRemaining =
        tier === 'colega3d' && typeof expiresAt === 'number' && expiresAt > now
          ? Math.max(1, Math.ceil((expiresAt - now) / (60 * 60 * 1000)))
          : null;

      const devTallerRaw = String(dev?.tallerNombre || dev?.nombreTaller || '').trim();
      const tallerNombreClean =
        pickBestNonGenericName(devTallerRaw, isSelf ? params.selfTallerNombre : '') ||
        devTallerRaw ||
        (isSelf ? String(params.selfTallerNombre || '').trim() : '');

      const selfDisplayName =
        params.selfTallerNombre?.trim() ||
        params.selfClienteDefault?.trim() ||
        'Este equipo (Admin)';

      const rawCliente =
        pickBestNonGenericName(
          tallerNombreClean,
          dev?.cliente,
          latestKey?.cliente
        ) ||
        tallerNombreClean ||
        (dev?.cliente && dev.cliente !== 'Cliente sin nombre' ? dev.cliente : '') ||
        latestKey?.cliente ||
        (isSelf ? selfDisplayName : 'Sin nombre de taller');

      const clienteDisplay = formatClientHeaderDisplay(rawCliente) || 'Sin nombre de taller';
      const linkedEmail = dev?.linkedEmail || latestKey?.linkedEmail || '';

      const ownDevPhoneFields = [
        dev?.tallerWhatsapp,
        (dev as unknown as { telefono?: string; whatsapp?: string } | undefined)?.telefono,
        (dev as unknown as { telefono?: string; whatsapp?: string } | undefined)?.whatsapp,
      ]
        .map((v) => String(v || '').trim())
        .filter(Boolean);
      const devPhoneFields =
        ownDevPhoneFields.length > 0
          ? ownDevPhoneFields
          : isSelf && params.selfTallerTel?.trim()
            ? [params.selfTallerTel.trim()]
            : [];
      const phoneSearchHaystack = [
        ...devPhoneFields,
        dev?.cliente || '',
        latestKey?.cliente || '',
        rawCliente,
      ]
        .filter(Boolean)
        .join(' | ');
      const phoneMatch = phoneSearchHaystack.match(/(?:\+?52[\s-]*)?(\d[\d\s-]{8,13}\d)/);
      const directPhoneDigits = devPhoneFields
        .map((p) => p.replace(/\D/g, ''))
        .find((d) => d.length >= 10);
      const rawPhoneDigits = directPhoneDigits
        ? directPhoneDigits.slice(-10)
        : phoneMatch
          ? phoneMatch[1].replace(/\D/g, '').slice(-10)
          : '';
      const telefonoDisplay = rawPhoneDigits ? formatMxPhoneDashed(rawPhoneDigits) : 'Sin teléfono';
      const nombreSolo =
        clienteDisplay
          .replace(/\s*·\s*[\d\s-]{8,}$/, '')
          .replace(/\s+[\d-]{10,}$/, '')
          .trim() || 'Sin nombre de taller';

      const deleteRecord: AdminKeyRecord = latestKey
        ? { ...latestKey, deviceId: normId, cliente: rawCliente }
        : {
            id: `FREE-${normId}`,
            deviceId: normId,
            cliente: rawCliente,
            planLabel: effectivePlanLabel,
            dias: null,
            key: keyCode,
            createdAt: dev?.firstSeenAt || now,
            expiresAt: null,
            linkedEmail: linkedEmail || undefined,
          };

      const resolvedEstado =
        normalizeEstadoMexico(dev?.estado) ||
        inferEstadoFromUbicacion(dev?.ubicacion) ||
        (isSelf
          ? normalizeEstadoMexico(params.selfTallerEstado) ||
            inferEstadoFromUbicacion(params.selfTallerUbicacion)
          : '');
      const resolvedMunicipio = String(
        dev?.municipio || (isSelf ? params.selfTallerMunicipio : '') || ''
      ).trim();

      const isProtectedAdmin = isProtectedAdminAccount({
        email: linkedEmail,
        isSelf,
        deviceId: normId,
        selfDeviceId: cleanSelfId,
      });

      const hasValidPhone = hasValidWorkshopPhone(rawPhoneDigits, phoneSearchHaystack);

      const isTest =
        !isProtectedAdmin &&
        isExplicitOrPatternTestDevice({
          deviceId: normId,
          tallerNombre: tallerNombreClean,
          cliente: `${rawCliente} ${dev?.cliente || ''}`.trim(),
          telefono: rawPhoneDigits || telefonoDisplay,
          linkedEmail,
          isTest: dev?.isTest,
        });

      const resolvedFirstSeenAt = dev?.firstSeenAt ?? latestKey?.createdAt ?? now;
      const resolvedLastSeenAt = dev?.lastSeenAt ?? dev?.ultimaConexion ?? latestKey?.createdAt ?? now;
      const retention = computeWorkshopRetention({
        activeDays: dev?.activeDays,
        firstSeenAt: resolvedFirstSeenAt,
        lastSeenAt: resolvedLastSeenAt,
      });
      const phoneDigits10 = normalizeMxPhone10(rawPhoneDigits, phoneSearchHaystack);
      const whatsappUrl = buildMxWhatsappUrl(phoneDigits10);
      const cotizacionesUsadas = Math.max(
        0,
        Math.round(
          Math.max(
            Number(dev?.cotizacionesUsadas) || 0,
            isSelf ? Number(params.selfCotizacionesUsadas) || 0 : 0
          )
        )
      );

      return {
        deviceId: normId,
        ownerUid: dev?.ownerUid || '',
        isSelf,
        tallerNombre: tallerNombreClean,
        clienteRaw: rawCliente,
        clienteDisplay,
        nombreSolo,
        telefonoDisplay,
        linkedEmail,
        estado: resolvedEstado,
        municipio: resolvedMunicipio,
        ubicacion: dev?.ubicacion || (isSelf ? params.selfTallerUbicacion || '' : ''),
        deviceLabel: dev?.deviceLabel || 'Dispositivo Web',
        tier,
        simpleStatus,
        hasActivePro,
        isBlocked,
        isRevoked,
        isTest,
        hasValidPhone,
        isProtectedAdmin,
        planCode: effectivePlanCode,
        planLabel: effectivePlanLabel,
        keyCode,
        promoColegaUsed,
        fechaActivacionColega,
        activatedAt,
        expiresAt,
        trialHoursRemaining,
        firstSeenAt: resolvedFirstSeenAt,
        lastSeenAt: resolvedLastSeenAt,
        activeDays: retention.activeDays,
        activeDaysCount: retention.activeDaysCount,
        isRecurrent: retention.isRecurrent,
        retentionLabel: retention.retentionLabel,
        cotizacionesUsadas,
        phoneDigits10,
        whatsappUrl,
        mergedDeviceIds: [normId],
        duplicateCount: 1,
        historyKeys,
        deleteRecord,
      };
    })
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt);

  // 3. Calcular KPIs unificados desde LA MISMA lista deduplicada
  let gratis = 0;
  let colega3d = 0;
  let pruebasGratis = 0;
  let pro30 = 0;
  let pro90 = 0;
  let pro365 = 0;
  let otrosPro = 0;
  let bloqueados = 0;
  let colegaUsadaTotal = 0;

  for (const u of devices) {
    if (u.promoColegaUsed) colegaUsadaTotal++;
    switch (u.tier) {
      case 'gratis':
        gratis++;
        break;
      case 'colega3d':
        colega3d++;
        break;
      case 'prueba_gratis':
        pruebasGratis++;
        break;
      case '30d':
        pro30++;
        break;
      case '90d':
        pro90++;
        break;
      case '365d':
        pro365++;
        break;
      case 'otros_pro':
        otrosPro++;
        break;
      case 'bloqueado':
        bloqueados++;
        break;
    }
  }

  const totalProPaid = pro30 + pro90 + pro365 + otrosPro;
  const totalProIncluyendoPrueba = totalProPaid + colega3d;
  const totalUsers = Math.max(0, devices.length - pruebasGratis);

  return {
    devices,
    kpis: {
      totalUsers,
      gratis,
      colega3d,
      pruebasGratis,
      pro30,
      pro90,
      pro365,
      otrosPro,
      totalProPaid,
      totalProIncluyendoPrueba,
      bloqueados,
      colegaUsadaTotal,
    },
  };
}

export function filterUnifiedAdminDevices(
  devices: UnifiedAdminDeviceRow[],
  options: {
    query?: string;
    statusFilter?: 'todos' | 'gratis' | 'prueba3d' | 'pro';
  }
): UnifiedAdminDeviceRow[] {
  const q = String(options.query || '').trim().toLowerCase();
  const statusFilter = options.statusFilter || 'todos';
  return devices.filter((row) => {
    if (statusFilter === 'gratis' && row.simpleStatus !== 'gratis') return false;
    if (statusFilter === 'prueba3d' && row.simpleStatus !== 'prueba3d') return false;
    if (statusFilter === 'pro' && row.simpleStatus !== 'pro') return false;
    if (!q) return true;
    return (
      row.deviceId.toLowerCase().includes(q) ||
      row.tallerNombre.toLowerCase().includes(q) ||
      row.clienteDisplay.toLowerCase().includes(q) ||
      row.nombreSolo.toLowerCase().includes(q) ||
      row.linkedEmail.toLowerCase().includes(q)
    );
  });
}

/**
 * Identifica de forma 100% segura qué registros de prueba pueden eliminarse.
 * REGLA ESTRICTA:
 * - Solo elimina dispositivos marcados explícitamente `isTest: true` o con patrones claros de prueba/demo.
 * - NUNCA elimina usuarios reales externos, suscripciones PRO pagadas activas, códigos de prueba asignados reales ni el equipo Admin actual.
 */
export function identifySafeTestCleanupPlan(params: {
  devices: UnifiedAdminDeviceRow[];
  adminKeys: AdminKeyRecord[];
  selfDeviceId: string;
  localTelemetryHits?: number;
}): SafeTestCleanupPlan {
  const cleanSelfId = normalizeDeviceIdInput(params.selfDeviceId);
  const removableDevSet = new Set<string>();
  let protectedCount = 0;

  for (const row of params.devices) {
    const normId = normalizeDeviceIdInput(row.deviceId);
    const protectedAdmin =
      row.isProtectedAdmin ||
      isProtectedAdminAccount({
        email: row.linkedEmail,
        isSelf: row.isSelf,
        deviceId: normId,
        selfDeviceId: cleanSelfId,
      });
    if (!normId || protectedAdmin) {
      protectedCount++;
      continue;
    }

    const rowHasValidPhone =
      typeof row.hasValidPhone === 'boolean'
        ? row.hasValidPhone
        : hasValidWorkshopPhone(row.telefonoDisplay, row.clienteRaw || row.clienteDisplay);

    const rowLooksTest =
      row.isTest ||
      row.tier === 'prueba_gratis' ||
      isExplicitOrPatternTestDevice({
        deviceId: normId,
        tallerNombre: row.tallerNombre,
        cliente: `${row.clienteRaw || ''} ${row.clienteDisplay || ''}`.trim(),
        telefono: row.telefonoDisplay,
        linkedEmail: row.linkedEmail,
        isTest: row.isTest,
        requireValidPhone: true,
      });

    if (rowLooksTest || !rowHasValidPhone) {
      removableDevSet.add(normId);
    } else {
      protectedCount++;
    }
  }

  const removableAdminKeyIds: string[] = [];
  for (const k of params.adminKeys || []) {
    const normDev = normalizeDeviceIdInput(k.deviceId);
    if (!normDev || normDev === cleanSelfId) continue;
    if (String(k.linkedEmail || '').trim().toLowerCase() === ADMIN_PROTECTED_EMAIL) continue;
    const isTestKey =
      removableDevSet.has(normDev) ||
      isFreeTestProRecord({
        tipo: k.tipo,
        planLabel: k.planLabel,
        keyCode: k.key,
      }) ||
      isExplicitOrPatternTestDevice({
        deviceId: normDev,
        cliente: k.cliente,
        linkedEmail: k.linkedEmail,
      });
    if (isTestKey) {
      removableAdminKeyIds.push(k.id);
    }
  }

  return {
    removableDeviceIds: Array.from(removableDevSet),
    removableAdminKeyIds: Array.from(new Set(removableAdminKeyIds)),
    localTelemetryHits: Math.max(0, Math.round(Number(params.localTelemetryHits) || 0)),
    protectedCount,
  };
}

export function formatDeviceLastSeenLabel(tsMs: number): string {
  if (!Number.isFinite(tsMs) || tsMs <= 0) return 'Sin registro';
  try {
    const d = new Date(tsMs);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
  } catch {
    return 'Sin registro';
  }
}

function scoreWorkshopRowPriority(row: UnifiedAdminDeviceRow): number {
  let score = 0;
  if (row.isProtectedAdmin) score += 1000;
  if (row.hasActivePro && row.tier !== 'colega3d') score += 500;
  else if (row.tier === 'colega3d') score += 300;
  if (row.tallerNombre && row.tallerNombre !== 'Sin nombre de taller') score += 40;
  if (row.estado) score += 20;
  if (row.linkedEmail) score += 15;
  return score;
}

/**
 * Deduplica visualmente talleres que comparten el mismo teléfono válido de 10 dígitos
 * (nunca fusiona registros sin teléfono, con secuencias falsas, ni talleres con nombres reales distintos
 * sin compartir el mismo deviceId válido; nunca sobrescribe un nombre real con "Administrador").
 */
export function deduplicateWorkshopsByPhone(
  rows: UnifiedAdminDeviceRow[]
): UnifiedAdminDeviceRow[] {
  const byPhone = new Map<string, UnifiedAdminDeviceRow[]>();
  const withoutPhone: UnifiedAdminDeviceRow[] = [];

  for (const row of rows || []) {
    const phone10 = row.phoneDigits10 || normalizeMxPhone10(row.telefonoDisplay, row.clienteRaw);
    if (!phone10) {
      withoutPhone.push(row);
      continue;
    }
    const bucket = byPhone.get(phone10) || [];
    bucket.push(row);
    byPhone.set(phone10, bucket);
  }

  const consolidated: UnifiedAdminDeviceRow[] = [...withoutPhone];

  for (const [phone10, rawGroup] of byPhone.entries()) {
    // Sub-agrupar dentro del mismo teléfono para no fusionar talleres con nombres reales distintos
    // (ni mezclar un taller real con la fila local "Administrador" si tienen deviceId distintos)
    const subGroups: UnifiedAdminDeviceRow[][] = [];
    for (const row of rawGroup) {
      const rowNameKey = extractRealWorkshopNameKey(row.tallerNombre, row.nombreSolo || row.clienteRaw);
      const rowDevId = extractValidDeviceId(row.deviceId);
      let placed = false;
      for (const sg of subGroups) {
        const sgConflict = sg.some((other) => {
          const otherNameKey = extractRealWorkshopNameKey(
            other.tallerNombre,
            other.nombreSolo || other.clienteRaw
          );
          const otherDevId = extractValidDeviceId(other.deviceId);
          const sameValidDev = Boolean(rowDevId && otherDevId && rowDevId === otherDevId);
          if (rowNameKey && otherNameKey && rowNameKey !== otherNameKey && !sameValidDev) {
            return true;
          }
          if (
            !sameValidDev &&
            ((row.isSelf && !rowNameKey && Boolean(otherNameKey)) ||
              (other.isSelf && !otherNameKey && Boolean(rowNameKey)))
          ) {
            return true;
          }
          return false;
        });
        if (!sgConflict) {
          sg.push(row);
          placed = true;
          break;
        }
      }
      if (!placed) {
        subGroups.push([row]);
      }
    }

    for (const group of subGroups) {
      if (group.length === 1) {
        const single = group[0];
        consolidated.push({
          ...single,
          phoneDigits10: phone10,
          whatsappUrl: single.whatsappUrl || buildMxWhatsappUrl(phone10),
          mergedDeviceIds: single.mergedDeviceIds?.length ? single.mergedDeviceIds : [single.deviceId],
          duplicateCount: 1,
        });
        continue;
      }

      const sorted = [...group].sort((a, b) => {
        const diff = scoreWorkshopRowPriority(b) - scoreWorkshopRowPriority(a);
        if (diff !== 0) return diff;
        return (b.lastSeenAt || 0) - (a.lastSeenAt || 0);
      });
      const primary = sorted[0];

      const mergedIds = Array.from(
        new Set(sorted.flatMap((r) => (r.mergedDeviceIds?.length ? r.mergedDeviceIds : [r.deviceId])))
      );
      const mergedFirstSeen = Math.min(
        ...sorted.map((r) => r.firstSeenAt).filter((ts) => Number.isFinite(ts) && ts > 0)
      );
      const mergedLastSeen = Math.max(...sorted.map((r) => r.lastSeenAt || 0));
      const mergedDaysRaw = sorted.flatMap((r) => r.activeDays || []);
      const retention = computeWorkshopRetention({
        activeDays: mergedDaysRaw,
        firstSeenAt: Number.isFinite(mergedFirstSeen) ? mergedFirstSeen : primary.firstSeenAt,
        lastSeenAt: mergedLastSeen || primary.lastSeenAt,
      });
      const bestTaller =
        sorted.find((r) => r.tallerNombre && !isGenericAdminOrPlaceholderName(r.tallerNombre))
          ?.tallerNombre ||
        sorted.find((r) => r.tallerNombre && r.tallerNombre !== 'Sin nombre de taller')
          ?.tallerNombre ||
        primary.tallerNombre;
      const bestNombre =
        (!isGenericAdminOrPlaceholderName(bestTaller) ? bestTaller : '') ||
        sorted.find((r) => r.nombreSolo && !isGenericAdminOrPlaceholderName(r.nombreSolo))
          ?.nombreSolo ||
        bestTaller ||
        sorted.find((r) => r.nombreSolo && r.nombreSolo !== 'Sin nombre de taller')?.nombreSolo ||
        primary.nombreSolo;
      const bestEstado = sorted.find((r) => Boolean(r.estado))?.estado || primary.estado;
      const bestMunicipio = sorted.find((r) => Boolean(r.municipio))?.municipio || primary.municipio;
      const bestEmail = sorted.find((r) => Boolean(r.linkedEmail))?.linkedEmail || primary.linkedEmail;
      const bestCotizaciones = Math.max(...sorted.map((r) => Number(r.cotizacionesUsadas) || 0));
      const mergedHistoryKeys = Array.from(
        new Map(sorted.flatMap((r) => r.historyKeys || []).map((k) => [k.id || k.key, k])).values()
      ).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

      consolidated.push({
        ...primary,
        isSelf: sorted.some((r) => r.isSelf),
        isProtectedAdmin: sorted.some((r) => r.isProtectedAdmin),
        tallerNombre: bestTaller,
        nombreSolo: bestNombre,
        estado: bestEstado,
        municipio: bestMunicipio,
        linkedEmail: bestEmail,
        promoColegaUsed: sorted.some((r) => r.promoColegaUsed),
        fechaActivacionColega:
          sorted.find((r) => r.fechaActivacionColega !== null)?.fechaActivacionColega ?? null,
        firstSeenAt: Number.isFinite(mergedFirstSeen) ? mergedFirstSeen : primary.firstSeenAt,
        lastSeenAt: mergedLastSeen || primary.lastSeenAt,
        activeDays: retention.activeDays,
        activeDaysCount: retention.activeDaysCount,
        isRecurrent: retention.isRecurrent,
        retentionLabel: retention.retentionLabel,
        cotizacionesUsadas: bestCotizaciones,
        phoneDigits10: phone10,
        telefonoDisplay: formatMxPhoneDashed(phone10),
        whatsappUrl: buildMxWhatsappUrl(phone10),
        mergedDeviceIds: mergedIds,
        duplicateCount: mergedIds.length,
        historyKeys: mergedHistoryKeys,
      });
    }
  }

  return consolidated.sort((a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0));
}

export interface AdminExecutiveRetentionSummary {
  totalWorkshops: number;
  singleVisitCount: number;
  recurrentCount: number;
  freeCapReachedCount: number;
  activeProPaidCount: number;
  activeColegaCount: number;
  activeProAndColegaTotal: number;
  freeCount: number;
  blockedCount: number;
  pro30Count: number;
  pro90Count: number;
  pro365Count: number;
  otrosProCount: number;
}

export function computeAdminExecutiveRetentionSummary(
  rows: UnifiedAdminDeviceRow[],
  freeQuoteLimit: number = 3
): AdminExecutiveRetentionSummary {
  let singleVisitCount = 0;
  let recurrentCount = 0;
  let freeCapReachedCount = 0;
  let activeProPaidCount = 0;
  let activeColegaCount = 0;
  let freeCount = 0;
  let blockedCount = 0;
  let pro30Count = 0;
  let pro90Count = 0;
  let pro365Count = 0;
  let otrosProCount = 0;

  for (const row of rows || []) {
    if (row.isRecurrent) recurrentCount++;
    else singleVisitCount++;

    if (row.tier === 'bloqueado') {
      blockedCount++;
    } else if (row.tier === 'colega3d') {
      activeColegaCount++;
    } else if (row.hasActivePro) {
      activeProPaidCount++;
      if (row.tier === '30d') pro30Count++;
      else if (row.tier === '90d') pro90Count++;
      else if (row.tier === '365d') pro365Count++;
      else otrosProCount++;
    } else {
      freeCount++;
      if ((Number(row.cotizacionesUsadas) || 0) >= freeQuoteLimit) {
        freeCapReachedCount++;
      }
    }
  }

  return {
    totalWorkshops: (rows || []).length,
    singleVisitCount,
    recurrentCount,
    freeCapReachedCount,
    activeProPaidCount,
    activeColegaCount,
    activeProAndColegaTotal: activeProPaidCount + activeColegaCount,
    freeCount,
    blockedCount,
    pro30Count,
    pro90Count,
    pro365Count,
    otrosProCount,
  };
}
