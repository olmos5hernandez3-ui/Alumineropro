import {
  collection,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import {
  db,
  isFirebaseAdminUser,
  isFirestoreOfflineError,
  isFirestorePermissionDeniedError,
  isFirestoreQuotaExceededError,
} from '../firebase';
import {
  clearFirestoreQuotaCircuit,
  getFirestoreQuotaCircuitUntil,
  markFirestoreQuotaExceeded,
  readSmartCache,
  shouldFetchFromFirestore,
  SMART_CACHE_TTL_MS,
  writeSmartCache,
} from './smartFirestoreCache';
import {
  inferEstadoFromUbicacion,
  normalizeEstadoMexico,
  type EstadoMexico,
} from './mexicoStates';

export const VISITAS_ESTADO_COLLECTION = 'visitas_por_estado';
export const VISIT_LOGGED_SESSION_KEY = 'aluminero_estado_visit_logged_v1';
export const DETECTED_ESTADO_SESSION_KEY = 'aluminero_detected_estado_v1';
export const DETECTED_ESTADO_LOCAL_KEY = 'aluminero_last_detected_estado_v1';
export const LOCAL_ESTADO_VISITS_STORAGE_KEY = 'aluminero_visitas_estado_local_v1';
export const LOCAL_TEST_ADMIN_VISITS_STORAGE_KEY = 'aluminero_visitas_prueba_admin_local_v1';
export const ADMIN_EXCLUDED_DEVICE_STORAGE_KEY = 'aluminero_admin_excluded_device_v1';
export const TRAFFIC_ONLY_REAL_FILTER_STORAGE_KEY = 'aluminero_admin_only_real_traffic_v1';

export const IPWHO_ENDPOINT = 'https://ipwho.is/';
export const IPWHO_TIMEOUT_MS = 2500;

export interface EstadoVisitRecord {
  estadoId: string;
  estado: string;
  visitas: number;
  ultimaVisita: number;
  updatedAt?: number;
}

export interface EstadoTrafficRow {
  estadoId: string;
  estado: string;
  visitas: number;
  percentage: number;
  relativeBarPct: number;
  ultimaVisita: number;
  visitasReales?: number;
  visitasPruebaAdmin?: number;
}

export interface EstadoTrafficSummary {
  rows: EstadoTrafficRow[];
  totalVisitas: number;
  totalEstados: number;
  topEstado: EstadoTrafficRow | null;
}

export interface EstadoTrafficFilteredSummary extends EstadoTrafficSummary {
  totalVisitasReales: number;
  totalVisitasPruebaAdmin: number;
  onlyRealTraffic: boolean;
}

export interface VisitSourceClassification {
  kind: 'real' | 'prueba_admin';
  reason: 'produccion' | 'entorno_prueba' | 'bot_crawler' | 'dispositivo_admin';
}

export interface DetectedVisitorEstadoResult {
  estado: string;
  estadoMexico: EstadoMexico | '';
  source: 'ip' | 'timezone' | 'fallback';
}

const TIMEZONE_TO_ESTADO_MX: Record<string, EstadoMexico> = {
  'america/mexico_city': 'Ciudad de México',
  'mexico/general': 'Ciudad de México',
  'america/monterrey': 'Nuevo León',
  'america/cancun': 'Quintana Roo',
  'america/merida': 'Yucatán',
  'america/tijuana': 'Baja California',
  'america/ensenada': 'Baja California',
  'america/santa_isabel': 'Baja California',
  'mexico/bajanorte': 'Baja California',
  'america/hermosillo': 'Sonora',
  'america/chihuahua': 'Chihuahua',
  'america/ciudad_juarez': 'Chihuahua',
  'america/ojinaga': 'Chihuahua',
  'america/mazatlan': 'Sinaloa',
  'america/matamoros': 'Tamaulipas',
  'america/bahia_banderas': 'Nayarit',
  'america/la_paz': 'Baja California Sur',
  'mexico/bajasur': 'Baja California Sur',
  'america/guadalajara': 'Jalisco',
};

function stripAccentsLower(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function toEstadoVisitDocId(estado: string): string {
  const clean = stripAccentsLower(estado)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  if (clean.length >= 3) return clean;
  return 'no_identificado';
}

export function inferEstadoFromTimezone(timeZone?: string | null): EstadoMexico | '' {
  const norm = String(timeZone || '').trim().toLowerCase();
  if (!norm) return '';
  return TIMEZONE_TO_ESTADO_MX[norm] || '';
}

function matchIpRegionToEstadoMexico(
  region?: string | null,
  city?: string | null,
  countryCode?: string | null
): EstadoMexico | '' {
  const cc = String(countryCode || '').trim().toUpperCase();
  if (cc && cc !== 'MX') return '';

  const regionNorm = stripAccentsLower(String(region || ''));
  const cityNorm = stripAccentsLower(String(city || ''));

  if (
    regionNorm === 'mexico city' ||
    regionNorm === 'federal district' ||
    regionNorm === 'ciudad de mexico' ||
    cityNorm === 'mexico city'
  ) {
    return 'Ciudad de México';
  }

  // ipwho.is returns region "Mexico" or "State of Mexico" for Estado de México when country_code is MX
  if (
    regionNorm === 'mexico' ||
    regionNorm === 'state of mexico' ||
    regionNorm === 'estado de mexico'
  ) {
    return 'Estado de México';
  }

  const fromRegion = normalizeEstadoMexico(region);
  if (fromRegion) return fromRegion;

  const fromRegionUb = inferEstadoFromUbicacion(region);
  if (fromRegionUb) return fromRegionUb;

  const fromCity = inferEstadoFromUbicacion(city);
  if (fromCity) return fromCity;

  return '';
}

export function normalizeDetectedEstado(input: {
  region?: string | null;
  city?: string | null;
  countryCode?: string | null;
  timezone?: string | null;
}): DetectedVisitorEstadoResult {
  const cc = String(input.countryCode || '').trim().toUpperCase();
  const fromIp = matchIpRegionToEstadoMexico(input.region, input.city, cc);
  if (fromIp) {
    return {
      estado: fromIp,
      estadoMexico: fromIp,
      source: 'ip',
    };
  }

  const fromTz = inferEstadoFromTimezone(input.timezone);
  if (fromTz) {
    return {
      estado: fromTz,
      estadoMexico: fromTz,
      source: 'timezone',
    };
  }

  if (cc && cc !== 'MX') {
    return {
      estado: 'Extranjero / Fuera de México',
      estadoMexico: '',
      source: 'ip',
    };
  }

  return {
    estado: 'No identificado',
    estadoMexico: '',
    source: 'fallback',
  };
}

export function buildEstadoTrafficRanking(
  records: EstadoVisitRecord[]
): EstadoTrafficSummary {
  const byId = new Map<string, EstadoVisitRecord>();

  for (const item of records) {
    const rawEstado = String(item?.estado || '').trim();
    if (!rawEstado) continue;
    const estadoId = toEstadoVisitDocId(item.estadoId || rawEstado);
    const visitas = Math.max(0, Math.floor(Number(item.visitas) || 0));
    if (visitas <= 0) continue;
    const ultimaVisita = Math.max(0, Math.floor(Number(item.ultimaVisita || item.updatedAt) || 0));

    const prev = byId.get(estadoId);
    if (!prev) {
      byId.set(estadoId, {
        estadoId,
        estado: rawEstado,
        visitas,
        ultimaVisita,
      });
    } else {
      byId.set(estadoId, {
        estadoId,
        estado: prev.estado.length >= rawEstado.length ? prev.estado : rawEstado,
        visitas: Math.max(prev.visitas, visitas),
        ultimaVisita: Math.max(prev.ultimaVisita, ultimaVisita),
      });
    }
  }

  const list = Array.from(byId.values()).sort(
    (a, b) => b.visitas - a.visitas || b.ultimaVisita - a.ultimaVisita || a.estado.localeCompare(b.estado, 'es')
  );

  const totalVisitas = list.reduce((acc, r) => acc + r.visitas, 0);
  const maxVisitas = list[0]?.visitas || 0;

  const rows: EstadoTrafficRow[] = list.map((r) => ({
    estadoId: r.estadoId,
    estado: r.estado,
    visitas: r.visitas,
    percentage: totalVisitas > 0 ? Math.round((r.visitas / totalVisitas) * 1000) / 10 : 0,
    relativeBarPct: maxVisitas > 0 ? Math.max(4, Math.round((r.visitas / maxVisitas) * 100)) : 0,
    ultimaVisita: r.ultimaVisita,
  }));

  return {
    rows,
    totalVisitas,
    totalEstados: rows.length,
    topEstado: rows[0] || null,
  };
}

export function mergeEstadoVisitSources(
  cloudRecords: EstadoVisitRecord[],
  localRecords: EstadoVisitRecord[]
): EstadoVisitRecord[] {
  const merged = new Map<string, EstadoVisitRecord>();

  for (const rec of [...localRecords, ...cloudRecords]) {
    const estado = String(rec?.estado || '').trim();
    if (!estado) continue;
    const estadoId = toEstadoVisitDocId(rec.estadoId || estado);
    const visitas = Math.max(0, Math.floor(Number(rec.visitas) || 0));
    if (visitas <= 0) continue;
    const ultimaVisita = Math.max(0, Math.floor(Number(rec.ultimaVisita || rec.updatedAt) || 0));
    const prev = merged.get(estadoId);
    if (!prev) {
      merged.set(estadoId, { estadoId, estado, visitas, ultimaVisita });
    } else {
      merged.set(estadoId, {
        estadoId,
        estado: prev.estado,
        visitas: Math.max(prev.visitas, visitas),
        ultimaVisita: Math.max(prev.ultimaVisita, ultimaVisita),
      });
    }
  }

  return Array.from(merged.values());
}

export function loadLocalEstadoVisits(): EstadoVisitRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_ESTADO_VISITS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is EstadoVisitRecord => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        estadoId: toEstadoVisitDocId(String(item.estadoId || item.estado || '')),
        estado: String(item.estado || '').trim(),
        visitas: Math.max(0, Math.floor(Number(item.visitas) || 0)),
        ultimaVisita: Math.max(0, Math.floor(Number(item.ultimaVisita) || 0)),
      }))
      .filter((item) => Boolean(item.estado) && item.visitas > 0);
  } catch {
    return [];
  }
}

export function recordLocalEstadoVisit(
  estado: string,
  nowMs: number = Date.now()
): EstadoVisitRecord[] {
  if (typeof window === 'undefined') return [];
  const cleanEstado = String(estado || '').trim() || 'No identificado';
  const estadoId = toEstadoVisitDocId(cleanEstado);
  const existing = loadLocalEstadoVisits();
  const idx = existing.findIndex((item) => item.estadoId === estadoId);
  if (idx >= 0) {
    existing[idx] = {
      ...existing[idx],
      estado: cleanEstado,
      visitas: existing[idx].visitas + 1,
      ultimaVisita: nowMs,
    };
  } else {
    existing.push({
      estadoId,
      estado: cleanEstado,
      visitas: 1,
      ultimaVisita: nowMs,
    });
  }
  try {
    window.localStorage.setItem(LOCAL_ESTADO_VISITS_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage quota errors
  }
  return existing;
}

export function loadLocalTestAdminVisits(): EstadoVisitRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_TEST_ADMIN_VISITS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is EstadoVisitRecord => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        estadoId: toEstadoVisitDocId(String(item.estadoId || item.estado || '')),
        estado: String(item.estado || '').trim(),
        visitas: Math.max(0, Math.floor(Number(item.visitas) || 0)),
        ultimaVisita: Math.max(0, Math.floor(Number(item.ultimaVisita) || 0)),
      }))
      .filter((item) => Boolean(item.estado) && item.visitas > 0);
  } catch {
    return [];
  }
}

export function recordLocalTestAdminVisit(
  estado: string,
  nowMs: number = Date.now()
): EstadoVisitRecord[] {
  if (typeof window === 'undefined') return [];
  const cleanEstado = String(estado || '').trim() || 'No identificado';
  const estadoId = toEstadoVisitDocId(cleanEstado);
  const existing = loadLocalTestAdminVisits();
  const idx = existing.findIndex((item) => item.estadoId === estadoId);
  if (idx >= 0) {
    existing[idx] = {
      ...existing[idx],
      estado: cleanEstado,
      visitas: existing[idx].visitas + 1,
      ultimaVisita: nowMs,
    };
  } else {
    existing.push({
      estadoId,
      estado: cleanEstado,
      visitas: 1,
      ultimaVisita: nowMs,
    });
  }
  try {
    window.localStorage.setItem(LOCAL_TEST_ADMIN_VISITS_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage quota errors
  }
  return existing;
}

export function hasExplicitAdminDevicePreference(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(ADMIN_EXCLUDED_DEVICE_STORAGE_KEY);
    return raw === 'true' || raw === 'false';
  } catch {
    return false;
  }
}

export function isAdminDeviceExcluded(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ADMIN_EXCLUDED_DEVICE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setAdminDeviceExcluded(excluded: boolean): boolean {
  const next = Boolean(excluded);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ADMIN_EXCLUDED_DEVICE_STORAGE_KEY, next ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export function loadOnlyRealTrafficFilterPref(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(TRAFFIC_ONLY_REAL_FILTER_STORAGE_KEY);
    if (raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveOnlyRealTrafficFilterPref(onlyReal: boolean): boolean {
  const next = Boolean(onlyReal);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TRAFFIC_ONLY_REAL_FILTER_STORAGE_KEY, next ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export function buildEstadoTrafficSummaryWithFilter(
  realRecords: EstadoVisitRecord[],
  testAdminRecords: EstadoVisitRecord[],
  onlyRealTraffic: boolean
): EstadoTrafficFilteredSummary {
  const realSummary = buildEstadoTrafficRanking(realRecords);
  const testAdminSummary = buildEstadoTrafficRanking(testAdminRecords);

  if (onlyRealTraffic) {
    return {
      rows: realSummary.rows.map((r) => ({
        ...r,
        visitasReales: r.visitas,
        visitasPruebaAdmin: 0,
      })),
      totalVisitas: realSummary.totalVisitas,
      totalEstados: realSummary.totalEstados,
      topEstado: realSummary.topEstado,
      totalVisitasReales: realSummary.totalVisitas,
      totalVisitasPruebaAdmin: testAdminSummary.totalVisitas,
      onlyRealTraffic: true,
    };
  }

  const combined = new Map<
    string,
    {
      estadoId: string;
      estado: string;
      visitasReales: number;
      visitasPruebaAdmin: number;
      ultimaVisita: number;
    }
  >();

  for (const r of realSummary.rows) {
    combined.set(r.estadoId, {
      estadoId: r.estadoId,
      estado: r.estado,
      visitasReales: r.visitas,
      visitasPruebaAdmin: 0,
      ultimaVisita: r.ultimaVisita,
    });
  }

  for (const t of testAdminSummary.rows) {
    const prev = combined.get(t.estadoId);
    if (!prev) {
      combined.set(t.estadoId, {
        estadoId: t.estadoId,
        estado: t.estado,
        visitasReales: 0,
        visitasPruebaAdmin: t.visitas,
        ultimaVisita: t.ultimaVisita,
      });
    } else {
      combined.set(t.estadoId, {
        ...prev,
        visitasPruebaAdmin: prev.visitasPruebaAdmin + t.visitas,
        ultimaVisita: Math.max(prev.ultimaVisita, t.ultimaVisita),
      });
    }
  }

  const sorted = Array.from(combined.values()).sort((a, b) => {
    const totalA = a.visitasReales + a.visitasPruebaAdmin;
    const totalB = b.visitasReales + b.visitasPruebaAdmin;
    return totalB - totalA || b.ultimaVisita - a.ultimaVisita || a.estado.localeCompare(b.estado, 'es');
  });

  const totalVisitas = sorted.reduce((acc, r) => acc + r.visitasReales + r.visitasPruebaAdmin, 0);
  const maxVisitas = sorted[0] ? sorted[0].visitasReales + sorted[0].visitasPruebaAdmin : 0;

  const rows: EstadoTrafficRow[] = sorted.map((r) => {
    const visitas = r.visitasReales + r.visitasPruebaAdmin;
    return {
      estadoId: r.estadoId,
      estado: r.estado,
      visitas,
      percentage: totalVisitas > 0 ? Math.round((visitas / totalVisitas) * 1000) / 10 : 0,
      relativeBarPct: maxVisitas > 0 ? Math.max(4, Math.round((visitas / maxVisitas) * 100)) : 0,
      ultimaVisita: r.ultimaVisita,
      visitasReales: r.visitasReales,
      visitasPruebaAdmin: r.visitasPruebaAdmin,
    };
  });

  return {
    rows,
    totalVisitas,
    totalEstados: rows.length,
    topEstado: rows[0] || null,
    totalVisitasReales: realSummary.totalVisitas,
    totalVisitasPruebaAdmin: testAdminSummary.totalVisitas,
    onlyRealTraffic: false,
  };
}

export function getCachedDetectedEstado(): EstadoMexico | '' {
  if (typeof window === 'undefined') return '';
  try {
    const fromSession = window.sessionStorage.getItem(DETECTED_ESTADO_SESSION_KEY);
    const normSession = normalizeEstadoMexico(fromSession);
    if (normSession) return normSession;
    const fromLocal = window.localStorage.getItem(DETECTED_ESTADO_LOCAL_KEY);
    const normLocal = normalizeEstadoMexico(fromLocal);
    if (normLocal) return normLocal;
  } catch {
    // ignore storage access issues
  }
  return '';
}

function saveCachedDetectedEstado(estadoMexico: EstadoMexico | ''): void {
  if (typeof window === 'undefined' || !estadoMexico) return;
  try {
    window.sessionStorage.setItem(DETECTED_ESTADO_SESSION_KEY, estadoMexico);
    window.localStorage.setItem(DETECTED_ESTADO_LOCAL_KEY, estadoMexico);
  } catch {
    // ignore storage access issues
  }
}

export async function detectVisitorEstadoSilent(options?: {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  timeZone?: string;
}): Promise<DetectedVisitorEstadoResult> {
  const timeoutMs = Math.max(200, Math.min(options?.timeoutMs ?? IPWHO_TIMEOUT_MS, 5000));
  const fetchFn = options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  let browserTz = options?.timeZone ?? '';
  if (!browserTz) {
    try {
      browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      browserTz = '';
    }
  }

  if (fetchFn) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const response = await fetchFn(IPWHO_ENDPOINT, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller?.signal,
      });
      if (response.ok) {
        const data = (await response.json()) as {
          success?: boolean;
          region?: string;
          city?: string;
          country_code?: string;
          timezone?: { id?: string } | string;
        };
        if (data && data.success !== false) {
          const ipTz =
            typeof data.timezone === 'string'
              ? data.timezone
              : typeof data.timezone?.id === 'string'
                ? data.timezone.id
                : '';
          const resolved = normalizeDetectedEstado({
            region: data.region,
            city: data.city,
            countryCode: data.country_code,
            timezone: ipTz || browserTz,
          });
          saveCachedDetectedEstado(resolved.estadoMexico);
          return resolved;
        }
      }
    } catch {
      // Silent fallback to timezone on timeout, offline, CORS, or ad-blocker
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  const fallback = normalizeDetectedEstado({ timezone: browserTz });
  saveCachedDetectedEstado(fallback.estadoMexico);
  return fallback;
}

export const PRODUCTION_VISIT_HOSTNAMES = new Set(['alumineropro.pages.dev']);

const NON_PRODUCTION_HOST_FRAGMENTS = [
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '.local',
  'google.com',
  'googleusercontent.com',
  'web.app',
  'firebaseapp.com',
  'ai.studio',
  'aistudio',
  'webcontainer',
  'run.app',
  'stackblitz',
  'codesandbox',
  'preview',
];

const BOT_CRAWLER_USER_AGENT_RE =
  /bot\b|crawler|spider|slurp|mediapartners|headlesschrome|lighthouse|pagespeed|puppeteer|playwright|phantomjs|selenium|curl\/|wget\/|python-requests|facebookexternalhit|whatsapp|telegrambot|twitterbot|linkedinbot|discordbot|bingpreview|googlebot|yandexbot|baiduspider|duckduckbot|ahrefsbot|semrushbot|applebot|uptime|pingdom|gtmetrix/i;

export function isTestOrPreviewHostname(hostname?: string | null): boolean {
  const rawHost =
    typeof hostname === 'string'
      ? hostname
      : typeof window !== 'undefined' && window.location
        ? window.location.hostname
        : '';
  const clean = String(rawHost || '').trim().toLowerCase();
  if (!clean) return true;
  if (NON_PRODUCTION_HOST_FRAGMENTS.some((frag) => clean.includes(frag))) {
    return true;
  }
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(clean)) {
    return true;
  }
  return !PRODUCTION_VISIT_HOSTNAMES.has(clean);
}

export function isBotOrCrawlerUserAgent(userAgent?: string | null): boolean {
  const ua =
    typeof userAgent === 'string'
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent || ''
        : '';
  const clean = String(ua || '').trim();
  if (!clean) return false;
  return BOT_CRAWLER_USER_AGENT_RE.test(clean);
}

export function isProductionVisitOrigin(hostname?: string | null): boolean {
  return !isTestOrPreviewHostname(hostname);
}

export function classifyVisitSource(input?: {
  hostname?: string | null;
  userAgent?: string | null;
  isAdminDevice?: boolean;
  isAdminAuth?: boolean;
}): VisitSourceClassification {
  const adminDevice =
    typeof input?.isAdminDevice === 'boolean' ? input.isAdminDevice : isAdminDeviceExcluded();
  const adminAuth =
    typeof input?.isAdminAuth === 'boolean' ? input.isAdminAuth : isFirebaseAdminUser();
  if (adminDevice || adminAuth) {
    return { kind: 'prueba_admin', reason: 'dispositivo_admin' };
  }
  if (isBotOrCrawlerUserAgent(input?.userAgent)) {
    return { kind: 'prueba_admin', reason: 'bot_crawler' };
  }
  if (isTestOrPreviewHostname(input?.hostname)) {
    return { kind: 'prueba_admin', reason: 'entorno_prueba' };
  }
  return { kind: 'real', reason: 'produccion' };
}

let inFlightTrackPromise: Promise<DetectedVisitorEstadoResult> | null = null;

export async function trackSilentEstadoVisitOnce(): Promise<DetectedVisitorEstadoResult> {
  if (typeof window === 'undefined') {
    return { estado: 'No identificado', estadoMexico: '', source: 'fallback' };
  }

  const visitClass = classifyVisitSource({
    hostname: window.location?.hostname,
    userAgent: window.navigator?.userAgent,
    isAdminDevice: isAdminDeviceExcluded(),
    isAdminAuth: isFirebaseAdminUser(),
  });

  // If already logged in this session, return cached detected state without incrementing again
  try {
    const alreadyLogged = window.sessionStorage.getItem(VISIT_LOGGED_SESSION_KEY);
    if (alreadyLogged) {
      const cachedMx = getCachedDetectedEstado();
      return {
        estado: cachedMx || alreadyLogged,
        estadoMexico: cachedMx,
        source: cachedMx ? 'ip' : 'fallback',
      };
    }
  } catch {
    // proceed if sessionStorage unavailable
  }

  if (inFlightTrackPromise) {
    return inFlightTrackPromise;
  }

  inFlightTrackPromise = (async () => {
    const detected = await detectVisitorEstadoSilent();

    try {
      window.sessionStorage.setItem(VISIT_LOGGED_SESSION_KEY, detected.estado);
    } catch {
      // ignore sessionStorage error
    }

    const nowMs = Date.now();

    // Excluir automáticamente entornos de prueba (localhost, 127.0.0.1, google.com/googleusercontent.com/web.app),
    // bots/crawlers y el dispositivo marcado como Administrador: registrar aparte como Prueba/Admin sin inflar tráfico real.
    if (visitClass.kind !== 'real') {
      recordLocalTestAdminVisit(detected.estado, nowMs);
      return detected;
    }

    const estadoId = toEstadoVisitDocId(detected.estado);

    // Mirror locally immediately so Admin panel reflects visits even offline or pre-Google sign-in
    recordLocalEstadoVisit(detected.estado, nowMs);

    // Increment counter in Firestore collection `visitas_por_estado` silently in background
    try {
      const ref = doc(db, VISITAS_ESTADO_COLLECTION, estadoId);
      await setDoc(
        ref,
        {
          estadoId,
          estado: detected.estado,
          visitas: increment(1),
          ultimaVisita: nowMs,
          updatedAt: nowMs,
        },
        { merge: true }
      );
    } catch (error) {
      if (!isFirestoreOfflineError(error) && !isFirestorePermissionDeniedError(error)) {
        console.warn('[Aluminero Pro] No se pudo registrar visita silenciosa por estado:', error);
      }
    }

    return detected;
  })();

  try {
    return await inFlightTrackPromise;
  } finally {
    inFlightTrackPromise = null;
  }
}

export async function fetchVisitasPorEstadoCloud(
  forceRefresh: boolean = false
): Promise<{
  records: EstadoVisitRecord[];
  source: 'cloud' | 'local';
}> {
  const isProdOrigin = isProductionVisitOrigin();
  const localRecords = isProdOrigin ? loadLocalEstadoVisits() : [];
  if (!isFirebaseAdminUser()) {
    return { records: localRecords, source: 'local' };
  }

  const cached = await readSmartCache<EstadoVisitRecord[]>('visitas_por_estado');
  const decision = shouldFetchFromFirestore({
    hasCache: Boolean(cached && Array.isArray(cached.data)),
    savedAt: cached?.savedAt ?? 0,
    forceRefresh,
    ttlMs: SMART_CACHE_TTL_MS,
    quotaCircuitOpenUntil: getFirestoreQuotaCircuitUntil(),
  });
  if (!decision.shouldFetch && cached?.data) {
    return {
      records: isProdOrigin ? mergeEstadoVisitSources(cached.data, localRecords) : cached.data,
      source: 'local',
    };
  }
  if (!decision.shouldFetch) {
    return { records: localRecords, source: 'local' };
  }

  try {
    const q = query(
      collection(db, VISITAS_ESTADO_COLLECTION),
      orderBy('visitas', 'desc'),
      limit(64)
    );
    const snap = await getDocs(q);
    const cloudRecords: EstadoVisitRecord[] = snap.docs
      .map((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        return {
          estadoId: String(data.estadoId || docSnap.id),
          estado: String(data.estado || docSnap.id),
          visitas: Math.max(0, Math.floor(Number(data.visitas) || 0)),
          ultimaVisita: Math.max(0, Math.floor(Number(data.ultimaVisita || data.updatedAt) || 0)),
          updatedAt: Math.max(0, Math.floor(Number(data.updatedAt || data.ultimaVisita) || 0)),
        };
      })
      .filter((r) => Boolean(r.estado) && r.visitas > 0);

    clearFirestoreQuotaCircuit();
    await writeSmartCache('visitas_por_estado', cloudRecords, {
      savedAt: Date.now(),
      itemCount: cloudRecords.length,
    });

    return {
      records: isProdOrigin ? mergeEstadoVisitSources(cloudRecords, localRecords) : cloudRecords,
      source: 'cloud',
    };
  } catch (error) {
    if (isFirestoreQuotaExceededError(error)) {
      markFirestoreQuotaExceeded();
      if (cached?.data) {
        return {
          records: isProdOrigin ? mergeEstadoVisitSources(cached.data, localRecords) : cached.data,
          source: 'local',
        };
      }
      return { records: localRecords, source: 'local' };
    }
    if (!isFirestoreOfflineError(error) && !isFirestorePermissionDeniedError(error)) {
      console.warn('[Aluminero Pro] Error leyendo visitas_por_estado:', error);
    }
    return { records: cached?.data || localRecords, source: 'local' };
  }
}
