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
  'usuario',
  'usuario web',
  'cliente',
  'invitado',
  'desconocido',
  'n/a',
  'na',
  '-',
]);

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
  const clean = val.trim().toLowerCase();
  return clean.length > 0 && !PLACEHOLDER_NAMES.has(clean);
}

function pickMeaningfulName(...candidates: unknown[]): string {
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
  if (!cleaned || !cleaned.includes('@') || cleaned.length < 5 || cleaned.length > 160) {
    return '';
  }
  return cleaned;
}

function normalizeCandidateId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('@')) return '';
  return normalizeDeviceIdInput(trimmed);
}

function isAlmDeviceId(id: string): boolean {
  return /^ALM-[A-Z0-9-]{3,}$/i.test(id.trim());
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

  const explicitUid = pickCleanString(
    data.uid,
    data.userId,
    data.user_id,
    data.ownerUid,
    data.authUid,
    tallerObj?.uid
  );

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

/**
 * Union-Find ligero para fusionar registros que compartan CUALQUIERA de:
 * deviceId, uid, id o email (sin importar en qué colección de Firestore aparezcan).
 */
class DisjointSet {
  private parent: number[];
  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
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
  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      this.parent[rb] = ra;
    }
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
    if (r.deviceId && isAlmDeviceId(r.deviceId)) return r.deviceId;
  }
  // 2. Cualquier deviceId explícito
  for (const r of sorted) {
    if (r.deviceId) return r.deviceId;
  }
  // 3. UID normalizado
  for (const r of sorted) {
    if (r.uid) {
      const norm = normalizeDeviceIdInput(r.uid);
      if (norm) return norm;
    }
  }
  // 4. altId o docId
  for (const r of sorted) {
    const cand = r.altId || normalizeCandidateId(r.docId);
    if (cand) return cand;
  }
  // 5. Email normalizado a ID seguro (ej. cuentas antiguas indexadas solo por correo)
  for (const r of sorted) {
    if (r.email) {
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

  const dsu = new DisjointSet(records.length);
  const keyToFirstIndex = new Map<string, number>();

  const registerKey = (key: string, idx: number) => {
    if (!key) return;
    const prev = keyToFirstIndex.get(key);
    if (prev !== undefined) {
      dsu.union(prev, idx);
    } else {
      keyToFirstIndex.set(key, idx);
    }
  };

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.deviceId) {
      registerKey(`dev:${r.deviceId.toUpperCase()}`, i);
      // También enlazar por id genérico si otro documento guardó el deviceId dentro de uid/id
      registerKey(`id:${r.deviceId.toUpperCase()}`, i);
    }
    if (r.uid) {
      const normUid = r.uid.trim().toLowerCase();
      registerKey(`uid:${normUid}`, i);
      const normUidAsDev = normalizeDeviceIdInput(r.uid);
      if (normUidAsDev) {
        registerKey(`id:${normUidAsDev.toUpperCase()}`, i);
      }
    }
    if (r.email) {
      registerKey(`email:${r.email.toLowerCase()}`, i);
    }
    if (r.altId) {
      registerKey(`id:${r.altId.toUpperCase()}`, i);
    }
    if (
      !r.deviceId &&
      !r.uid &&
      !r.email &&
      !r.altId &&
      r.docId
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

  for (const group of groups.values()) {
    const canonicalId = buildFallbackCanonicalId(group);
    if (!canonicalId) continue;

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
      sorted.find((r) => isMeaningfulName(r.tallerNombre))?.tallerNombre || '';
    const tallerResponsable =
      sorted.find((r) => isMeaningfulName(r.tallerResponsable))?.tallerResponsable || '';
    const cliente =
      tallerNombre ||
      sorted.find((r) => isMeaningfulName(r.cliente))?.cliente ||
      tallerResponsable ||
      '';
    const linkedEmail = sorted.find((r) => r.email)?.email || '';
    const ownerUid = sorted.find((r) => r.uid)?.uid || '';
    const tallerWhatsapp = sorted.find((r) => r.tallerWhatsapp)?.tallerWhatsapp || '';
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
