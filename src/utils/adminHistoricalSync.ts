import {
  CloudDeviceRecord,
  isColleaguePromoPlan,
  isFreeTestProRecord,
  normalizeDeviceIdInput,
  normalizeEstadoMexico,
} from './alumineroLogic';
import { toFiniteTimestamp } from './safeHydration';
import type { AdminKeyRecord } from './storageHelpers';

/**
 * Colecciones históricas y actuales de Firestore donde han existido registros de usuarios,
 * dispositivos, talleres, suscripciones o actividad en Aluminero Pro.
 */
export const HISTORICAL_USER_COLLECTIONS = [
  'devices',
  'usuarios',
  'users',
  'talleres',
  'accounts',
  'equipos',
  'subscribers',
  'suscripciones',
  'analytics',
  'activity',
  'adminKeys',
  'blockedDevices',
] as const;

export type HistoricalCollectionName = (typeof HISTORICAL_USER_COLLECTIONS)[number];

export interface NormalizedHistoricalRecord {
  sourceCollection: HistoricalCollectionName;
  docId: string;
  deviceId: string;
  uid: string;
  email: string;
  altId: string;
  cliente: string;
  tallerNombre: string;
  tallerResponsable: string;
  tallerWhatsapp: string;
  estado: string;
  municipio: string;
  ubicacion: string;
  deviceLabel: string;
  firstSeenAt: number | null;
  lastSeenAt: number | null;
  totalSessions: number;
  totalMinutes: number;
  activeDays: string[];
  proActive: boolean;
  hasExplicitProState: boolean;
  planCode: string;
  planLabel: string;
  status?: 'free' | 'pro' | 'blocked';
  tipo?: 'pagado' | 'prueba_gratis';
  expiresAt: number | null;
  hasExplicitExpiry: boolean;
  lastKey: string;
  revoked: boolean;
  revokedAt: number | null;
  blocked: boolean;
  blockedAt: number | null;
  trialActive: boolean;
  adminAssigned: boolean;
  promo_colega_usada: boolean;
  fecha_activacion_colega: number | null;
  isTest?: boolean;
  dias?: number | null;
}

export interface ConsolidatedHistoricalResult {
  devices: CloudDeviceRecord[];
  sourceCollectionsByDeviceId: Record<string, HistoricalCollectionName[]>;
  rawRecordsScanned: number;
  mergedDuplicatesCount: number;
}

const COLLECTION_AUTHORITY_RANK: Record<HistoricalCollectionName, number> = {
  blockedDevices: 100,
  devices: 90,
  adminKeys: 80,
  subscribers: 75,
  suscripciones: 75,
  accounts: 70,
  usuarios: 65,
  users: 60,
  talleres: 55,
  equipos: 50,
  analytics: 20,
  activity: 15,
};

const PLACEHOLDER_NAMES = new Set([
  '',
  'cliente sin nombre',
  'sin nombre de taller',
  'sin nombre',
  'usuario sin nombre',
  'usuario',
  'usuario web',
  'cliente',
  'invitado',
  'desconocido',
  'n/a',
  'na',
  '-',
]);

export const GENERIC_IGNORED_KEY_VALUES = new Set([
  '',
  'SIN-ID',
  'N/A',
  'NULL',
  'UNDEFINED',
  'UNKNOWN',
  'ADMIN',
]);

const GENERIC_NORMALIZED_DEVICE_IDS = new Set([
  'ALM-ADMIN',
  'ALM-NULL',
  'ALM-UNDEFINED',
  'ALM-UNKNOWN',
  'ALM-SIN-ID',
  'ALM-NA',
]);

const GENERIC_ADMIN_OR_LOCAL_LABELS = new Set([
  'administrador',
  'admin',
  'este equipo',
  'este equipo (admin)',
  'equipo admin',
  'sin-id',
  'null',
  'undefined',
  'unknown',
]);

function normalizePlainWorkshopText(raw: unknown): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isGenericOrEmptyKeyValue(raw: unknown): boolean {
  if (typeof raw !== 'string') return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  const upper = trimmed.toUpperCase();
  if (GENERIC_IGNORED_KEY_VALUES.has(upper) || GENERIC_NORMALIZED_DEVICE_IDS.has(upper)) {
    return true;
  }
  const compact = upper.replace(/\s+/g, '');
  if (GENERIC_IGNORED_KEY_VALUES.has(compact) || GENERIC_NORMALIZED_DEVICE_IDS.has(compact)) {
    return true;
  }
  return false;
}

export function isGenericAdminOrPlaceholderName(raw: unknown): boolean {
  const norm = normalizePlainWorkshopText(raw);
  return (
    !norm ||
    PLACEHOLDER_NAMES.has(norm) ||
    GENERIC_ADMIN_OR_LOCAL_LABELS.has(norm)
  );
}

export function extractRealPhoneLast10(
  rawPhone?: unknown,
  fallbackText?: unknown
): string {
  const directDigits = String(rawPhone || '').replace(/\D/g, '');
  let candidate = directDigits;
  if (candidate.length < 10 && typeof fallbackText === 'string' && fallbackText.trim()) {
    const match = fallbackText.match(/(?:\+?52[\s-]*)?(\d[\d\s-]{8,13}\d)/);
    if (match) {
      candidate = match[1].replace(/\D/g, '');
    }
  }
  if (candidate.length < 10) return '';
  const last10 = candidate.slice(-10);
  if (/^(\d)\1{9}$/.test(last10)) return '';
  return last10;
}

function stripPhoneDecorationFromName(raw: string): string {
  return raw
    .replace(/\s*[—–-]\s*tel(?:éfono|efono|\.)?\s*:?\s*[\d\s+-]{8,}$/i, '')
    .replace(/\s*·\s*[\d\s+-]{8,}$/, '')
    .replace(/\s+[\d-]{10,}$/, '')
    .trim();
}

export function extractRealWorkshopNameKey(
  tallerNombre?: unknown,
  cliente?: unknown
): string {
  for (const cand of [tallerNombre, cliente]) {
    if (typeof cand !== 'string') continue;
    const stripped = stripPhoneDecorationFromName(cand.trim());
    if (!stripped) continue;
    if (isGenericAdminOrPlaceholderName(stripped)) continue;
    return normalizePlainWorkshopText(stripped);
  }
  return '';
}

export function extractValidDeviceId(raw?: unknown): string {
  if (isGenericOrEmptyKeyValue(raw)) return '';
  const trimmed = String(raw).trim();
  if (trimmed.includes('@')) return '';
  const normalized = normalizeDeviceIdInput(trimmed).toUpperCase();
  if (!normalized || isGenericOrEmptyKeyValue(normalized)) return '';
  return normalized;
}

function pickCleanString(...candidates: unknown[]): string {
  for (const c of candidates) {
    if (typeof c === 'string') {
      const trimmed = c.trim();
      if (trimmed) return trimmed;
    }
  }
  return '';
}

function isMeaningfulName(val: string): boolean {
  const clean = normalizePlainWorkshopText(val);
  return clean.length > 0 && !PLACEHOLDER_NAMES.has(clean);
}

function isRealWorkshopName(val: string): boolean {
  return !isGenericAdminOrPlaceholderName(val);
}

function pickMeaningfulName(...candidates: unknown[]): string {
  for (const c of candidates) {
    if (typeof c === 'string') {
      const trimmed = c.trim();
      if (isRealWorkshopName(trimmed)) return trimmed;
    }
  }
  for (const c of candidates) {
    if (typeof c === 'string') {
      const trimmed = c.trim();
      if (isMeaningfulName(trimmed)) return trimmed;
    }
  }
  return '';
}

export function normalizeHistoricalEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toLowerCase();
  if (
    !cleaned ||
    isGenericOrEmptyKeyValue(cleaned) ||
    !cleaned.includes('@') ||
    cleaned.length < 5 ||
    cleaned.length > 160
  ) {
    return '';
  }
  return cleaned;
}

function normalizeCandidateId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || isGenericOrEmptyKeyValue(trimmed)) return '';
  if (trimmed.includes('@')) return '';
  const norm = normalizeDeviceIdInput(trimmed);
  if (!norm || isGenericOrEmptyKeyValue(norm)) return '';
  return norm;
}

function isAlmDeviceId(id: string): boolean {
  return !isGenericOrEmptyKeyValue(id) && /^ALM-[A-Z0-9-]{3,}$/i.test(id.trim());
}

function toSafePositiveNumber(raw: unknown, fallback = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function normalizeActiveDays(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.trim())) {
      out.push(item.trim());
    }
  }
  return out;
}

function extractNestedObject(
  obj: Record<string, unknown>,
  key: string
): Record<string, unknown> | null {
  const val = obj[key];
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return null;
}

/**
 * Normaliza cualquier documento histórico de cualquiera de las 12 colecciones de Firestore
 * a una estructura homogénea lista para fusión y deduplicación por deviceId / uid / id / email.
 */
export function normalizeHistoricalFirestoreDoc(
  sourceCollection: HistoricalCollectionName,
  docId: string,
  rawData: unknown,
  nowMs = Date.now()
): NormalizedHistoricalRecord | null {
  const safeDocId = String(docId || '').trim();
  if (!safeDocId && (!rawData || typeof rawData !== 'object')) return null;

  const data: Record<string, unknown> =
    rawData && typeof rawData === 'object' && !Array.isArray(rawData)
      ? (rawData as Record<string, unknown>)
      : {};

  // Ignorar documentos internos/sentinelas que no representan usuarios reales
  if (
    safeDocId.toLowerCase() === 'connection' ||
    safeDocId.toLowerCase() === 'summary' ||
    safeDocId.toLowerCase() === 'config' ||
    safeDocId.toLowerCase() === 'global' ||
    safeDocId.toLowerCase() === 'metadata'
  ) {
    return null;
  }

  const licObj =
    extractNestedObject(data, 'licencia') ||
    extractNestedObject(data, 'license') ||
    extractNestedObject(data, 'subscription') ||
    extractNestedObject(data, 'suscripcion') ||
    extractNestedObject(data, 'pro');
  const tallerObj =
    extractNestedObject(data, 'taller') ||
    extractNestedObject(data, 'workshop') ||
    extractNestedObject(data, 'perfil') ||
    extractNestedObject(data, 'profile');
  const backupObj = extractNestedObject(data, 'backup');
  const backupLicObj = backupObj ? extractNestedObject(backupObj, 'licencia') : null;
  const effectiveLic = licObj || backupLicObj;

  // 1. Extraer identificadores (deviceId, uid, email, altId)
  const rawEmail =
    normalizeHistoricalEmail(data.email) ||
    normalizeHistoricalEmail(data.correo) ||
    normalizeHistoricalEmail(data.linkedEmail) ||
    normalizeHistoricalEmail(data.userEmail) ||
    normalizeHistoricalEmail(data.emailAddress) ||
    normalizeHistoricalEmail(data.tallerCorreo) ||
    normalizeHistoricalEmail(tallerObj?.correo) ||
    normalizeHistoricalEmail(tallerObj?.email) ||
    normalizeHistoricalEmail(effectiveLic?.linkedEmail) ||
    normalizeHistoricalEmail(safeDocId);

  const explicitDeviceId =
    normalizeCandidateId(data.deviceId) ||
    normalizeCandidateId(data.device_id) ||
    normalizeCandidateId(data.equipoId) ||
    normalizeCandidateId(data.idEquipo) ||
    normalizeCandidateId(data.lastDeviceId) ||
    normalizeCandidateId(tallerObj?.deviceId) ||
    normalizeCandidateId(effectiveLic?.deviceId);

  const rawExplicitUid = pickCleanString(
    data.uid,
    data.userId,
    data.user_id,
    data.ownerUid,
    data.authUid,
    tallerObj?.uid
  );
  const explicitUid = isGenericOrEmptyKeyValue(rawExplicitUid) ? '' : rawExplicitUid;

  const explicitAltId = normalizeCandidateId(data.id);

  let resolvedDeviceId = explicitDeviceId;
  let resolvedUid = explicitUid;

  if (
    !resolvedDeviceId &&
    (sourceCollection === 'devices' ||
      sourceCollection === 'equipos' ||
      sourceCollection === 'blockedDevices' ||
      isAlmDeviceId(safeDocId))
  ) {
    resolvedDeviceId = normalizeCandidateId(safeDocId);
  }

  if (
    !resolvedUid &&
    (sourceCollection === 'users' ||
      sourceCollection === 'usuarios' ||
      sourceCollection === 'talleres') &&
    safeDocId &&
    !safeDocId.includes('@') &&
    !isAlmDeviceId(safeDocId)
  ) {
    resolvedUid = safeDocId;
  }

  // En analytics / activity, si el doc no tiene ningún rastro de usuario/dispositivo/email, ignorar
  if (
    (sourceCollection === 'analytics' || sourceCollection === 'activity') &&
    !resolvedDeviceId &&
    !resolvedUid &&
    !rawEmail
  ) {
    return null;
  }

  if (!resolvedDeviceId && !resolvedUid && !rawEmail && !explicitAltId && !safeDocId) {
    return null;
  }

  // 2. Extraer fechas (soporta epoch ms, ISO string, Date, Firestore Timestamp)
  const firstCandidates = [
    data.firstSeenAt,
    data.createdAt,
    data.fechaRegistro,
    data.fechaRegistroMs,
    data.registeredAt,
    data.joinedAt,
    data.activatedAt,
    effectiveLic?.activatedAt,
    data.timestamp,
    data.fecha,
  ]
    .map((v) => toFiniteTimestamp(v))
    .filter((n): n is number => n !== null);

  const lastCandidates = [
    data.lastSeenAt,
    data.ultimaConexion,
    data.ultimaConexionMs,
    data.updatedAt,
    data.lastActiveAt,
    data.lastLoginAt,
    data.lastSeen,
    data.lastActivityAt,
    data.timestamp,
    data.createdAt,
    data.fechaRegistro,
    data.fechaRegistroMs,
    effectiveLic?.activatedAt,
  ]
    .map((v) => toFiniteTimestamp(v))
    .filter((n): n is number => n !== null);

  const firstSeenAt =
    firstCandidates.length > 0
      ? Math.min(...firstCandidates)
      : lastCandidates.length > 0
        ? Math.min(...lastCandidates)
        : null;

  const lastSeenAt =
    lastCandidates.length > 0
      ? Math.max(...lastCandidates)
      : firstSeenAt;

  // 3. Extraer datos del taller / cliente / ubicación
  const tallerNombre = pickMeaningfulName(
    data.tallerNombre,
    data.nombreTaller,
    data.workshopName,
    tallerObj?.nombre,
    tallerObj?.tallerNombre,
    sourceCollection === 'talleres' ? data.nombre : ''
  );

  const tallerResponsable = pickMeaningfulName(
    data.tallerResponsable,
    data.responsable,
    tallerObj?.responsable,
    data.nombreCompleto,
    data.displayName,
    data.fullName,
    data.name
  );

  const cliente =
    pickMeaningfulName(
      tallerNombre,
      data.cliente,
      data.nombreCompleto,
      data.displayName,
      data.nombre,
      data.name,
      tallerResponsable
    ) || '';

  const tallerWhatsapp = pickCleanString(
    data.tallerWhatsapp,
    data.whatsapp,
    data.telefono,
    data.tel,
    data.phone,
    data.phoneNumber,
    tallerObj?.tel,
    tallerObj?.telefono,
    tallerObj?.whatsapp
  );

  const estado = pickCleanString(data.estado, data.state, tallerObj?.estado);
  const municipio = pickCleanString(
    data.municipio,
    data.ciudad,
    data.city,
    tallerObj?.municipio,
    tallerObj?.ciudad
  );
  const ubicacion = pickCleanString(
    data.ubicacion,
    data.location,
    data.direccion,
    tallerObj?.ubicacion
  );
  const deviceLabel = pickCleanString(
    data.deviceLabel,
    data.dispositivo,
    data.platform,
    data.userAgent,
    'Navegador Web'
  );

  // 4. Extraer estado de plan, licencia PRO, prueba colega 3 días y bloqueo/revocación
  const rawStatus = pickCleanString(
    data.status,
    data.subscriptionStatus,
    effectiveLic?.status
  ).toLowerCase();

  const rawPlanField = pickCleanString(
    data.plan,
    data.tier,
    effectiveLic?.plan
  ).toLowerCase();

  const rawPlanCode = pickCleanString(
    data.planCode,
    effectiveLic?.planCode
  ).toUpperCase();

  const rawPlanLabel = pickCleanString(
    data.planLabel,
    effectiveLic?.planLabel
  );

  const lastKey = pickCleanString(
    data.lastKey,
    data.key,
    data.keyCode,
    data.activatedKey,
    effectiveLic?.activatedKey,
    effectiveLic?.key
  ).toUpperCase();

  const diasRaw =
    typeof data.dias === 'number' && Number.isFinite(data.dias)
      ? data.dias
      : typeof effectiveLic?.dias === 'number' && Number.isFinite(effectiveLic.dias)
        ? effectiveLic.dias
        : null;

  const hasExplicitExpiry =
    data.expiresAt !== undefined ||
    data.expiration !== undefined ||
    data.validUntil !== undefined ||
    data.planExpiresAt !== undefined ||
    effectiveLic?.expiresAt !== undefined;

  const rawExpiryValue =
    data.expiresAt !== undefined
      ? data.expiresAt
      : data.planExpiresAt !== undefined
        ? data.planExpiresAt
        : data.validUntil !== undefined
          ? data.validUntil
          : data.expiration !== undefined
            ? data.expiration
            : effectiveLic?.expiresAt;

  const expiresAt =
    rawExpiryValue === null || rawExpiryValue === undefined
      ? null
      : toFiniteTimestamp(rawExpiryValue);

  const blocked =
    sourceCollection === 'blockedDevices' ||
    Boolean(data.blocked) ||
    rawStatus === 'blocked' ||
    rawPlanCode === 'BLOCKED';

  const revoked =
    Boolean(data.revoked) ||
    rawStatus === 'revoked' ||
    rawPlanCode === 'REVOKED';

  const blockedAt = toFiniteTimestamp(data.blockedAt ?? (sourceCollection === 'blockedDevices' ? data.createdAt : null));
  const revokedAt = toFiniteTimestamp(data.revokedAt);

  const trialActive = Boolean(data.trialActive || data.inTrial || rawStatus === 'trial');
  const explicitAdminAssigned = Boolean(data.adminAssigned || effectiveLic?.adminAssigned);
  const promoColegaUsada = Boolean(
    data.promo_colega_usada ||
      data.promoColegaUsed ||
      isColleaguePromoPlan(rawPlanCode, diasRaw, lastKey) ||
      rawPlanLabel.toLowerCase().includes('colega') ||
      rawPlanLabel.toLowerCase().includes('3 días')
  );
  const fechaActivacionColega = toFiniteTimestamp(
    data.fecha_activacion_colega ?? data.fechaActivacionColega
  );

  const rawTipo =
    data.tipo === 'pagado' || data.tipo === 'prueba_gratis'
      ? data.tipo
      : effectiveLic?.tipo === 'pagado' || effectiveLic?.tipo === 'prueba_gratis'
        ? (effectiveLic.tipo as 'pagado' | 'prueba_gratis')
        : isFreeTestProRecord({
              planCode: rawPlanCode,
              planLabel: rawPlanLabel,
              keyCode: lastKey,
            })
          ? 'prueba_gratis'
          : undefined;

  const explicitProBoolean =
    data.proActive === true ||
    data.isPro === true ||
    data.pro === true ||
    data.active === true ||
    effectiveLic?.active === true ||
    rawStatus === 'pro' ||
    rawStatus === 'active' ||
    rawStatus === 'subscribed' ||
    rawPlanField === 'pro' ||
    rawPlanField === 'premium' ||
    rawPlanField === 'vitalicia' ||
    rawPlanField === 'anual' ||
    rawPlanField === 'trimestral' ||
    rawPlanField === 'mensual' ||
    rawPlanField === 'colega3d' ||
    (sourceCollection === 'adminKeys' && !revoked && Boolean(lastKey || rawPlanLabel));

  const explicitFreeBoolean =
    data.proActive === false ||
    data.isPro === false ||
    rawStatus === 'free' ||
    rawStatus === 'gratis' ||
    rawPlanField === 'free' ||
    rawPlanField === 'gratis' ||
    rawPlanCode === 'FREE';

  const isExpired = expiresAt !== null && expiresAt <= nowMs;
  const effectiveProActive = !blocked && !revoked && explicitProBoolean && !isExpired;
  const hasExplicitProState =
    blocked ||
    revoked ||
    explicitProBoolean ||
    explicitFreeBoolean ||
    sourceCollection === 'devices' ||
    sourceCollection === 'adminKeys' ||
    sourceCollection === 'subscribers' ||
    sourceCollection === 'suscripciones' ||
    sourceCollection === 'usuarios';

  const resolvedPlanCode = blocked
    ? 'BLOCKED'
    : revoked
      ? 'REVOKED'
      : effectiveProActive
        ? rawPlanCode && rawPlanCode !== 'FREE'
          ? rawPlanCode
          : isColleaguePromoPlan(rawPlanCode, diasRaw, lastKey) ||
              rawPlanLabel.toLowerCase().includes('colega') ||
              rawPlanLabel.toLowerCase().includes('3 días')
            ? 'G'
            : diasRaw === 30 || rawPlanLabel.toLowerCase().includes('30 días') || rawPlanLabel.toLowerCase().includes('mensual')
              ? 'M'
              : diasRaw === 90 || rawPlanLabel.toLowerCase().includes('90 días') || rawPlanLabel.toLowerCase().includes('trimestral')
                ? 'Q'
                : diasRaw === 365 || rawPlanLabel.toLowerCase().includes('1 año') || rawPlanLabel.toLowerCase().includes('anual') || rawPlanLabel.toLowerCase().includes('vitalici')
                  ? 'A'
                  : 'PRO'
        : 'FREE';

  // Preservar autoridad de registros históricos reales (subscribers, suscripciones, adminKeys,
  // planes pagos M/Q/A/V/PRO o promoción colega explícitamente activada) sin interferir con auto-trials no asignados.
  const isRawUnassignedAutoTrial =
    sourceCollection === 'devices' &&
    trialActive &&
    !explicitAdminAssigned &&
    !lastKey &&
    !Boolean(data.promo_colega_usada || data.promoColegaUsed) &&
    resolvedPlanCode === 'G';

  const adminAssigned =
    explicitAdminAssigned ||
    (effectiveProActive &&
      !isRawUnassignedAutoTrial &&
      (sourceCollection === 'subscribers' ||
        sourceCollection === 'suscripciones' ||
        sourceCollection === 'adminKeys' ||
        sourceCollection === 'accounts' ||
        resolvedPlanCode === 'M' ||
        resolvedPlanCode === 'Q' ||
        resolvedPlanCode === 'A' ||
        resolvedPlanCode === 'V' ||
        resolvedPlanCode === 'PRO' ||
        Boolean(data.promo_colega_usada || data.promoColegaUsed) ||
        Boolean(lastKey)));

  const resolvedPlanLabel = blocked
    ? 'Bloqueado'
    : revoked
      ? 'Revocado'
      : effectiveProActive
        ? rawPlanLabel ||
          (resolvedPlanCode === 'G'
            ? 'Prueba Colega 3 días'
            : resolvedPlanCode === 'M'
              ? 'PRO 30 días'
              : resolvedPlanCode === 'Q'
                ? 'PRO 90 días'
                : resolvedPlanCode === 'A'
                  ? 'PRO 1 Año'
                  : 'PRO')
        : 'Versión Gratuita';

  const status: 'free' | 'pro' | 'blocked' = blocked
    ? 'blocked'
    : effectiveProActive
      ? 'pro'
      : 'free';

  const activeDays = normalizeActiveDays(data.activeDays);
  if (activeDays.length === 0 && lastSeenAt) {
    try {
      activeDays.push(new Date(lastSeenAt).toISOString().slice(0, 10));
    } catch {
      // ignore invalid date
    }
  }

  return {
    sourceCollection,
    docId: safeDocId,
    deviceId: resolvedDeviceId,
    uid: resolvedUid,
    email: rawEmail,
    altId: explicitAltId,
    cliente,
    tallerNombre,
    tallerResponsable,
    tallerWhatsapp,
    estado,
    municipio,
    ubicacion,
    deviceLabel,
    firstSeenAt,
    lastSeenAt,
    totalSessions: Math.max(1, Math.round(toSafePositiveNumber(data.totalSessions ?? data.totalSesiones ?? data.sessions, 1))),
    totalMinutes: Math.max(1, Math.round(toSafePositiveNumber(data.totalMinutes ?? data.minutes, 1))),
    activeDays,
    proActive: effectiveProActive,
    hasExplicitProState,
    planCode: resolvedPlanCode,
    planLabel: resolvedPlanLabel,
    status,
    ...(rawTipo ? { tipo: rawTipo } : {}),
    expiresAt: effectiveProActive ? expiresAt : null,
    hasExplicitExpiry,
    lastKey,
    revoked,
    revokedAt,
    blocked,
    blockedAt,
    trialActive: effectiveProActive ? trialActive : false,
    adminAssigned,
    promo_colega_usada: promoColegaUsada,
    fecha_activacion_colega: fechaActivacionColega,
    ...(data.isTest !== undefined ? { isTest: Boolean(data.isTest) } : {}),
    dias: diasRaw,
  };
}

interface GroupIdentityMeta {
  phones: Set<string>;
  workshopNames: Set<string>;
  validDeviceIds: Set<string>;
  hasOnlyAdminLabel: boolean;
}

function createRecordIdentityMeta(r: NormalizedHistoricalRecord): GroupIdentityMeta {
  const phones = new Set<string>();
  const p = extractRealPhoneLast10(r.tallerWhatsapp, r.cliente);
  if (p) phones.add(p);

  const workshopNames = new Set<string>();
  const nameKey = extractRealWorkshopNameKey(r.tallerNombre, r.cliente);
  if (nameKey) workshopNames.add(nameKey);

  const validDeviceIds = new Set<string>();
  const devId = extractValidDeviceId(r.deviceId);
  if (devId) validDeviceIds.add(devId);

  const rawLabel = normalizePlainWorkshopText(r.tallerNombre || r.cliente);
  const hasOnlyAdminLabel =
    workshopNames.size === 0 &&
    (rawLabel === 'administrador' || rawLabel === 'admin' || rawLabel === 'este equipo (admin)');

  return {
    phones,
    workshopNames,
    validDeviceIds,
    hasOnlyAdminLabel,
  };
}

function setsShareAnyValue(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0 || b.size === 0) return false;
  for (const v of a) {
    if (b.has(v)) return true;
  }
  return false;
}

function groupsHaveConflictingIdentity(a: GroupIdentityMeta, b: GroupIdentityMeta): boolean {
  const sharesExactValidDeviceId = setsShareAnyValue(a.validDeviceIds, b.validDeviceIds);

  // 1. Teléfonos reales distintos (últimos 10 dígitos no vacíos) -> nunca fusionar
  if (a.phones.size > 0 && b.phones.size > 0 && !setsShareAnyValue(a.phones, b.phones)) {
    return true;
  }

  // 2. Nombres de taller reales distintos sin compartir exactamente el mismo deviceId válido -> nunca fusionar
  if (
    a.workshopNames.size > 0 &&
    b.workshopNames.size > 0 &&
    !setsShareAnyValue(a.workshopNames, b.workshopNames) &&
    !sharesExactValidDeviceId
  ) {
    return true;
  }

  // 3. Evitar que la etiqueta local `Administrador` fusione con otro taller real distinto si no comparten el mismo deviceId válido
  if (
    !sharesExactValidDeviceId &&
    ((a.hasOnlyAdminLabel && (b.workshopNames.size > 0 || b.phones.size > 0)) ||
      (b.hasOnlyAdminLabel && (a.workshopNames.size > 0 || a.phones.size > 0)))
  ) {
    return true;
  }

  return false;
}

function mergeGroupIdentityMeta(target: GroupIdentityMeta, source: GroupIdentityMeta): void {
  for (const p of source.phones) target.phones.add(p);
  for (const n of source.workshopNames) target.workshopNames.add(n);
  for (const d of source.validDeviceIds) target.validDeviceIds.add(d);
  target.hasOnlyAdminLabel =
    target.workshopNames.size === 0 && (target.hasOnlyAdminLabel || source.hasOnlyAdminLabel);
}

/**
 * Union-Find ligero con guardia de conflictos de identidad para fusionar registros
 * que compartan deviceId, uid, id o email sin mezclar talleres reales distintos.
 */
class DisjointSet {
  private parent: number[];
  private meta: GroupIdentityMeta[];

  constructor(records: NormalizedHistoricalRecord[]) {
    this.parent = Array.from({ length: records.length }, (_, i) => i);
    this.meta = records.map((r) => createRecordIdentityMeta(r));
  }

  find(i: number): number {
    let root = i;
    while (this.parent[root] !== root) {
      root = this.parent[root];
    }
    let curr = i;
    while (curr !== root) {
      const next = this.parent[curr];
      this.parent[curr] = root;
      curr = next;
    }
    return root;
  }

  tryUnion(a: number, b: number): boolean {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return true;
    if (groupsHaveConflictingIdentity(this.meta[ra], this.meta[rb])) {
      return false;
    }
    this.parent[rb] = ra;
    mergeGroupIdentityMeta(this.meta[ra], this.meta[rb]);
    return true;
  }
}

function buildFallbackCanonicalId(group: NormalizedHistoricalRecord[]): string {
  // 1. Preferir IDs tipo ALM-... (priorizando colecciones más confiables)
  const sorted = [...group].sort(
    (a, b) =>
      (COLLECTION_AUTHORITY_RANK[b.sourceCollection] || 0) -
      (COLLECTION_AUTHORITY_RANK[a.sourceCollection] || 0)
  );
  for (const r of sorted) {
    const dev = extractValidDeviceId(r.deviceId);
    if (dev && isAlmDeviceId(dev)) return dev;
  }
  // 2. Cualquier deviceId explícito válido
  for (const r of sorted) {
    const dev = extractValidDeviceId(r.deviceId);
    if (dev) return dev;
  }
  // 3. UID normalizado válido
  for (const r of sorted) {
    if (r.uid && !isGenericOrEmptyKeyValue(r.uid)) {
      const norm = normalizeDeviceIdInput(r.uid);
      if (norm && !isGenericOrEmptyKeyValue(norm)) return norm;
    }
  }
  // 4. altId o docId válidos
  for (const r of sorted) {
    const cand =
      (!isGenericOrEmptyKeyValue(r.altId) ? r.altId : '') ||
      normalizeCandidateId(r.docId) ||
      (!isGenericOrEmptyKeyValue(r.docId) ? r.docId.trim().toUpperCase() : '');
    if (cand && !isGenericOrEmptyKeyValue(cand)) return cand;
  }
  // 5. Email normalizado a ID seguro (ej. cuentas antiguas indexadas solo por correo)
  for (const r of sorted) {
    if (r.email && !isGenericOrEmptyKeyValue(r.email)) {
      const safe = r.email
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 36);
      if (safe) return `USR-${safe}`;
    }
  }
  return '';
}

function extractRegisterKeyValue(key: string): string {
  const sep = key.indexOf(':');
  return sep >= 0 ? key.slice(sep + 1) : key;
}

/**
 * Deduplica y fusiona una lista de registros históricos normalizados provenientes
 * de múltiples colecciones de Firestore (`devices`, `usuarios`, `users`, `talleres`,
 * `accounts`, `equipos`, `subscribers`, `suscripciones`, `analytics`, `activity`,
 * `adminKeys`, `blockedDevices`) usando deviceId, uid, id y email.
 */
export function mergeAndDeduplicateHistoricalRecords(
  records: NormalizedHistoricalRecord[],
  nowMs = Date.now()
): ConsolidatedHistoricalResult {
  if (!Array.isArray(records) || records.length === 0) {
    return {
      devices: [],
      sourceCollectionsByDeviceId: {},
      rawRecordsScanned: 0,
      mergedDuplicatesCount: 0,
    };
  }

  const dsu = new DisjointSet(records);
  const keyToIndices = new Map<string, number[]>();

  const registerKey = (key: string, idx: number) => {
    if (!key) return;
    const rawValue = extractRegisterKeyValue(key);
    if (isGenericOrEmptyKeyValue(rawValue)) return;
    const existing = keyToIndices.get(key);
    if (existing && existing.length > 0) {
      let mergedWithAny = false;
      for (const prev of existing) {
        if (dsu.tryUnion(prev, idx)) {
          mergedWithAny = true;
          break;
        }
      }
      if (!mergedWithAny) {
        existing.push(idx);
      }
    } else {
      keyToIndices.set(key, [idx]);
    }
  };

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const validDev = extractValidDeviceId(r.deviceId);
    if (validDev) {
      registerKey(`dev:${validDev}`, i);
      // También enlazar por id genérico si otro documento guardó el deviceId dentro de uid/id
      registerKey(`id:${validDev}`, i);
    }
    if (r.uid && !isGenericOrEmptyKeyValue(r.uid)) {
      const normUid = r.uid.trim().toLowerCase();
      registerKey(`uid:${normUid}`, i);
      const normUidAsDev = extractValidDeviceId(r.uid);
      if (normUidAsDev) {
        registerKey(`id:${normUidAsDev}`, i);
      }
    }
    if (r.email && !isGenericOrEmptyKeyValue(r.email)) {
      registerKey(`email:${r.email.trim().toLowerCase()}`, i);
    }
    const validAltId = extractValidDeviceId(r.altId);
    if (validAltId) {
      registerKey(`id:${validAltId}`, i);
    }
    if (
      !validDev &&
      (!r.uid || isGenericOrEmptyKeyValue(r.uid)) &&
      (!r.email || isGenericOrEmptyKeyValue(r.email)) &&
      !validAltId &&
      r.docId &&
      !isGenericOrEmptyKeyValue(r.docId)
    ) {
      registerKey(`doc:${r.sourceCollection}:${r.docId.toLowerCase()}`, i);
    }
  }

  const groups = new Map<number, NormalizedHistoricalRecord[]>();
  for (let i = 0; i < records.length; i++) {
    const root = dsu.find(i);
    const list = groups.get(root);
    if (list) list.push(records[i]);
    else groups.set(root, [records[i]]);
  }

  const devices: CloudDeviceRecord[] = [];
  const sourceCollectionsByDeviceId: Record<string, HistoricalCollectionName[]> = {};
  const usedCanonicalIds = new Set<string>();

  for (const group of groups.values()) {
    let canonicalId = buildFallbackCanonicalId(group);
    if (!canonicalId) continue;

    // Si dos grupos distintos permanecieron separados por conflicto de teléfono/nombre,
    // garantizar que cada fila conserve un ID canónico único sin pisarse entre sí.
    if (usedCanonicalIds.has(canonicalId)) {
      const uniqueUid = group.find((r) => r.uid && !isGenericOrEmptyKeyValue(r.uid))?.uid;
      const uniqueDoc = group.find((r) => r.docId && !isGenericOrEmptyKeyValue(r.docId))?.docId;
      const altCandidate =
        (uniqueUid ? normalizeDeviceIdInput(uniqueUid) : '') ||
        (uniqueDoc ? normalizeCandidateId(uniqueDoc) || uniqueDoc.trim().toUpperCase() : '');
      if (altCandidate && !usedCanonicalIds.has(altCandidate) && !isGenericOrEmptyKeyValue(altCandidate)) {
        canonicalId = altCandidate;
      } else {
        let suffix = 2;
        while (usedCanonicalIds.has(`${canonicalId}-${suffix}`)) suffix++;
        canonicalId = `${canonicalId}-${suffix}`;
      }
    }
    usedCanonicalIds.add(canonicalId);

    // Ordenar por autoridad de colección descendente, luego por fecha más reciente
    const sorted = [...group].sort((a, b) => {
      const rankDiff =
        (COLLECTION_AUTHORITY_RANK[b.sourceCollection] || 0) -
        (COLLECTION_AUTHORITY_RANK[a.sourceCollection] || 0);
      if (rankDiff !== 0) return rankDiff;
      return (b.lastSeenAt || 0) - (a.lastSeenAt || 0);
    });

    const firstTimestamps = group
      .map((r) => r.firstSeenAt)
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0);
    const lastTimestamps = group
      .map((r) => r.lastSeenAt)
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0);

    const lastSeenAt = lastTimestamps.length > 0 ? Math.max(...lastTimestamps) : nowMs;
    const firstSeenAt =
      firstTimestamps.length > 0 ? Math.min(...firstTimestamps, lastSeenAt) : lastSeenAt;

    const tallerNombre =
      sorted.find((r) => isRealWorkshopName(r.tallerNombre))?.tallerNombre ||
      sorted.find((r) => isMeaningfulName(r.tallerNombre))?.tallerNombre ||
      '';
    const tallerResponsable =
      sorted.find((r) => isRealWorkshopName(r.tallerResponsable))?.tallerResponsable ||
      sorted.find((r) => isMeaningfulName(r.tallerResponsable))?.tallerResponsable ||
      '';
    const cliente =
      (isRealWorkshopName(tallerNombre) ? tallerNombre : '') ||
      sorted.find((r) => isRealWorkshopName(r.cliente))?.cliente ||
      (isRealWorkshopName(tallerResponsable) ? tallerResponsable : '') ||
      tallerNombre ||
      sorted.find((r) => isMeaningfulName(r.cliente))?.cliente ||
      tallerResponsable ||
      '';
    const linkedEmail = sorted.find((r) => r.email)?.email || '';
    const ownerUid = sorted.find((r) => r.uid)?.uid || '';
    const tallerWhatsapp =
      sorted.find((r) => Boolean(extractRealPhoneLast10(r.tallerWhatsapp)))?.tallerWhatsapp ||
      sorted.find((r) => r.tallerWhatsapp)?.tallerWhatsapp ||
      '';
    const estado =
      sorted.map((r) => normalizeEstadoMexico(r.estado)).find(Boolean) ||
      sorted.find((r) => r.estado)?.estado ||
      '';
    const municipio = sorted.find((r) => r.municipio)?.municipio || '';
    const ubicacion = sorted.find((r) => r.ubicacion)?.ubicacion || '';
    const deviceLabel =
      sorted.find((r) => r.deviceLabel && r.deviceLabel !== 'Navegador Web')?.deviceLabel ||
      'Navegador Web';

    const activeDaysSet = new Set<string>();
    let totalSessions = 1;
    let totalMinutes = 1;
    for (const r of group) {
      totalSessions = Math.max(totalSessions, r.totalSessions || 1);
      totalMinutes = Math.max(totalMinutes, r.totalMinutes || 1);
      for (const d of r.activeDays) activeDaysSet.add(d);
    }
    const activeDays = Array.from(activeDaysSet).sort().slice(-60);

    const isBlocked = group.some((r) => r.blocked);
    const blockedAt =
      group
        .map((r) => r.blockedAt)
        .filter((n): n is number => typeof n === 'number' && n > 0)
        .sort((a, b) => b - a)[0] ?? null;

    // Buscar la mejor autoridad de licencia/plan:
    // 1) Si existe un registro en `devices` marcado como revocado, respetar revocación salvo que haya una llave más reciente activa.
    const devicesDoc = sorted.find((r) => r.sourceCollection === 'devices');
    const activeProRecords = sorted.filter((r) => r.proActive && !r.revoked && !r.blocked);
    const bestProRecord = activeProRecords[0] || null;
    const isRevokedByDevice = Boolean(devicesDoc?.revoked);
    const hasNewerActiveKeyAfterRevoke = Boolean(
      bestProRecord &&
        bestProRecord.sourceCollection === 'adminKeys' &&
        devicesDoc?.revokedAt &&
        (bestProRecord.firstSeenAt || 0) > devicesDoc.revokedAt
    );

    const effectiveRevoked =
      !isBlocked &&
      ((isRevokedByDevice && !hasNewerActiveKeyAfterRevoke) ||
        (!bestProRecord && group.some((r) => r.revoked)));

    const effectiveProActive = !isBlocked && !effectiveRevoked && Boolean(bestProRecord);
    const revokedAt =
      group
        .map((r) => r.revokedAt)
        .filter((n): n is number => typeof n === 'number' && n > 0)
        .sort((a, b) => b - a)[0] ?? null;

    const effectivePlanCode = isBlocked
      ? 'BLOCKED'
      : effectiveRevoked
        ? 'REVOKED'
        : effectiveProActive && bestProRecord
          ? bestProRecord.planCode
          : 'FREE';

    const effectivePlanLabel = isBlocked
      ? 'Bloqueado'
      : effectiveRevoked
        ? 'Versión Gratuita (Revocada)'
        : effectiveProActive && bestProRecord
          ? bestProRecord.planLabel
          : 'Versión Gratuita';

    const effectiveExpiresAt =
      effectiveProActive && bestProRecord ? bestProRecord.expiresAt : null;

    const lastKey =
      (effectiveProActive && bestProRecord?.lastKey) ||
      sorted.find((r) => r.lastKey)?.lastKey ||
      '';

    const promoColegaUsada = group.some((r) => r.promo_colega_usada);
    const fechaActivacionColega =
      group
        .map((r) => r.fecha_activacion_colega)
        .filter((n): n is number => typeof n === 'number' && n > 0)
        .sort((a, b) => a - b)[0] ?? null;

    const tipo =
      (effectiveProActive ? bestProRecord?.tipo : undefined) ||
      sorted.find((r) => r.tipo)?.tipo;

    const isTestExplicit = group.some((r) => r.isTest === true)
      ? true
      : group.every((r) => r.isTest === false)
        ? false
        : undefined;

    const mergedRecord: CloudDeviceRecord = {
      deviceId: canonicalId,
      cliente: cliente || tallerNombre || 'Sin nombre de taller',
      ...(tallerNombre ? { tallerNombre, nombreTaller: tallerNombre } : {}),
      ...(tallerResponsable ? { tallerResponsable } : {}),
      ...(tallerWhatsapp ? { tallerWhatsapp } : {}),
      ...(estado ? { estado } : {}),
      ...(municipio ? { municipio } : {}),
      ...(ubicacion ? { ubicacion } : {}),
      ...(linkedEmail ? { linkedEmail } : {}),
      ...(ownerUid ? { ownerUid } : {}),
      deviceLabel,
      firstSeenAt,
      lastSeenAt,
      ultimaConexion: lastSeenAt,
      totalSessions,
      totalMinutes,
      activeDays,
      proActive: effectiveProActive,
      plan: effectiveProActive ? 'pro' : 'gratis',
      planCode: effectivePlanCode,
      planLabel: effectivePlanLabel,
      status: isBlocked ? 'blocked' : effectiveProActive ? 'pro' : 'free',
      ...(tipo ? { tipo } : {}),
      expiresAt: effectiveExpiresAt,
      lastKey,
      updatedAt: lastSeenAt,
      revoked: effectiveRevoked,
      revokedAt,
      blocked: isBlocked,
      blockedAt,
      trialActive: Boolean(effectiveProActive && bestProRecord?.trialActive),
      adminAssigned: Boolean(effectiveProActive && group.some((r) => r.adminAssigned)),
      promo_colega_usada: promoColegaUsada,
      fecha_activacion_colega: fechaActivacionColega,
      ...(isTestExplicit !== undefined ? { isTest: isTestExplicit } : {}),
    };

    devices.push(mergedRecord);
    sourceCollectionsByDeviceId[canonicalId] = Array.from(
      new Set(group.map((r) => r.sourceCollection))
    );
  }

  devices.sort((a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0));

  return {
    devices,
    sourceCollectionsByDeviceId,
    rawRecordsScanned: records.length,
    mergedDuplicatesCount: Math.max(0, records.length - devices.length),
  };
}

/**
 * Convierte un `CloudDeviceRecord` ya existente (por ejemplo de `localStorage` o `cloudDevices`)
 * en un `NormalizedHistoricalRecord` para re-deduplicarlo limpiamente con nuevas colecciones.
 */
export function cloudDeviceToNormalizedHistorical(
  rec: CloudDeviceRecord,
  sourceCollection: HistoricalCollectionName = 'devices',
  nowMs = Date.now()
): NormalizedHistoricalRecord | null {
  return normalizeHistoricalFirestoreDoc(
    sourceCollection,
    rec.deviceId,
    rec as unknown as Record<string, unknown>,
    nowMs
  );
}

/**
 * Convierte un `AdminKeyRecord` en `NormalizedHistoricalRecord` para asegurar
 * que ningún equipo con llave histórica quede fuera del padrón consolidado.
 */
export function adminKeyToNormalizedHistorical(
  keyRec: AdminKeyRecord,
  nowMs = Date.now()
): NormalizedHistoricalRecord | null {
  return normalizeHistoricalFirestoreDoc(
    'adminKeys',
    keyRec.id || keyRec.key || keyRec.deviceId,
    keyRec as unknown as Record<string, unknown>,
    nowMs
  );
}
