import type { LicenciaState } from './storageHelpers';

export const FUNNEL_STORAGE_KEY = 'aluminero_funnel_v1';

export type FunnelEventName =
  | 'first_quote_calculated'
  | 'trial_modal_opened'
  | 'pro_whatsapp_clicked';

export type FunnelPlanType = 'gratis' | 'prueba_3d' | 'pro' | 'vitalicia';

export interface FunnelEventRecord {
  event: FunnelEventName;
  timestamp: number;
  plan: FunnelPlanType;
  source?: string;
}

export interface FunnelPlanResolutionInput {
  proActive?: boolean;
  hasFullAccess?: boolean;
  isTrialActive?: boolean;
  isVitalicia?: boolean;
  licencia?: Partial<LicenciaState> | null;
  nowMs?: number;
}

const VALID_EVENTS = new Set<FunnelEventName>([
  'first_quote_calculated',
  'trial_modal_opened',
  'pro_whatsapp_clicked',
]);

const VALID_PLANS = new Set<FunnelPlanType>(['gratis', 'prueba_3d', 'pro', 'vitalicia']);

const MAX_FUNNEL_EVENTS = 120;

function getDefaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function resolveFunnelPlanType(input: FunnelPlanResolutionInput): FunnelPlanType {
  const now = typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
  const lic = input.licencia ?? null;
  const planCode = String(lic?.planCode || '').trim().toUpperCase();
  const planLabel = String(lic?.planLabel || '').trim().toLowerCase();
  const notExpired =
    !lic || lic.expiresAt === null || lic.expiresAt === undefined || Number(lic.expiresAt) > now;
  const licActive = Boolean(lic && lic.active !== false && notExpired);

  if (
    input.isVitalicia === true ||
    lic?.plan === 'vitalicia' ||
    lic?.isVitalicia === true ||
    (licActive && (planCode === 'V' || planCode === 'VITALICIO')) ||
    (licActive && /vitalici|perpetu|socio\s*fundador/.test(planLabel)) ||
    (licActive && lic?.expiresAt === null && !input.isTrialActive && planCode !== 'G' && planCode !== 'FREE')
  ) {
    return 'vitalicia';
  }

  if (
    input.isTrialActive === true ||
    (licActive &&
      (String(lic?.plan || '') === '3d' ||
        planCode === 'G' ||
        planCode === 'TRIAL_3D' ||
        planCode === 'PRUEBA_3D' ||
        /prueba\s*3|3\s*d[ií]as|regalo|colega/.test(planLabel)))
  ) {
    return 'prueba_3d';
  }

  if (
    input.hasFullAccess === true ||
    input.proActive === true ||
    (licActive && (lic?.plan === 'pro' || lic?.isPro === true || lic?.cortesia === true || planCode !== 'FREE'))
  ) {
    return 'pro';
  }

  return 'gratis';
}

export function loadFunnelEvents(
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage()
): FunnelEventRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(FUNNEL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is FunnelEventRecord => {
        if (!item || typeof item !== 'object') return false;
        const rec = item as Record<string, unknown>;
        return (
          typeof rec.event === 'string' &&
          VALID_EVENTS.has(rec.event as FunnelEventName) &&
          typeof rec.timestamp === 'number' &&
          Number.isFinite(rec.timestamp) &&
          typeof rec.plan === 'string' &&
          VALID_PLANS.has(rec.plan as FunnelPlanType)
        );
      })
      .map((item) => ({
        event: item.event,
        timestamp: item.timestamp,
        plan: item.plan,
        ...(typeof item.source === 'string' && item.source.trim()
          ? { source: item.source.trim().slice(0, 64) }
          : {}),
      }));
  } catch {
    return [];
  }
}

export interface TrackFunnelEventOptions {
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  nowMs?: number;
  source?: string;
  /** Si es true, evita registrar de nuevo el mismo evento si ya existe en aluminero_funnel_v1 */
  once?: boolean;
}

/**
 * Registra de forma no bloqueante y tolerante a falta de red los eventos del embudo
 * en la llave aislada `aluminero_funnel_v1` sin sobrescribir otras llaves.
 */
export function trackFunnelEvent(
  event: FunnelEventName,
  planOrContext: FunnelPlanType | FunnelPlanResolutionInput,
  options?: TrackFunnelEventOptions
): FunnelEventRecord | null {
  if (!VALID_EVENTS.has(event)) return null;
  try {
    const storage = options && 'storage' in options ? options.storage ?? null : getDefaultStorage();
    const nowMs =
      typeof options?.nowMs === 'number' && Number.isFinite(options.nowMs)
        ? options.nowMs
        : Date.now();
    const plan: FunnelPlanType =
      typeof planOrContext === 'string' && VALID_PLANS.has(planOrContext)
        ? planOrContext
        : resolveFunnelPlanType({
            ...(typeof planOrContext === 'object' && planOrContext ? planOrContext : {}),
            nowMs,
          });

    const existing = loadFunnelEvents(storage);
    const shouldDedupeOnce = options?.once ?? event === 'first_quote_calculated';
    if (shouldDedupeOnce && existing.some((entry) => entry.event === event)) {
      return null;
    }

    const record: FunnelEventRecord = {
      event,
      timestamp: nowMs,
      plan,
      ...(options?.source && options.source.trim()
        ? { source: options.source.trim().slice(0, 64) }
        : {}),
    };

    if (storage) {
      try {
        const next = [...existing, record].slice(-MAX_FUNNEL_EVENTS);
        storage.setItem(FUNNEL_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Tolerante a cuota llena o modo privado
      }
    }

    return record;
  } catch {
    // Nunca debe bloquear el flujo principal ni fallar sin red
    return null;
  }
}
