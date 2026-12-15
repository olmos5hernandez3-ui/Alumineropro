import type { CloudDeviceRecord } from './alumineroLogic';
import type { CortesiaVitaliciaRecord, LicenciaState } from './storageHelpers';

/**
 * Fuente única de verdad (v1.0.74) para determinar el acceso completo (Vitalicia / PRO / Cortesía)
 * a partir de cualquier fuente disponible: estado de React, `localStorage` o Firestore `devices/{deviceId}`.
 */
export interface FullAccessRecordInput {
  active?: boolean;
  proActive?: boolean;
  plan?: string | null;
  planCode?: string | null;
  planLabel?: string | null;
  tipo?: string | null;
  cortesia?: boolean;
  isVitalicia?: boolean;
  isPro?: boolean;
  expiresAt?: number | null;
  activatedAt?: number | null;
  activatedKey?: string | null;
  lastKey?: string | null;
  adminAssigned?: boolean;
  linkedEmail?: string | null;
  blocked?: boolean;
  revoked?: boolean;
  trialActive?: boolean;
  status?: string | null;
}

export const ADMIN_VITALICIO_EMAIL = 'olmos5hernandez3@gmail.com';

export function isAdminVitalicioEmail(email?: string | null): boolean {
  return typeof email === 'string' && email.trim().toLowerCase() === ADMIN_VITALICIO_EMAIL;
}

export interface GlobalFullAccessInput {
  deviceId?: string | null;
  userEmail?: string | null;
  isAdmin?: boolean;
  licencia?: FullAccessRecordInput | null;
  rawLocalLicencia?: FullAccessRecordInput | null;
  cloudDevice?: Partial<CloudDeviceRecord> | FullAccessRecordInput | null;
  cortesiasMap?: Record<string, CortesiaVitaliciaRecord> | null;
  /** Banderas directas opcionales (p. ej. de estado de React o pruebas). */
  directFlags?: FullAccessRecordInput | null;
  now?: number;
}

export interface GlobalFullAccessResolution {
  hasFullAccess: boolean;
  isPro: boolean;
  isVitalicia: boolean;
  isCortesia: boolean;
  isTimedTrial: boolean;
  source: 'admin' | 'react' | 'localStorage' | 'cortesia_map' | 'firestore' | 'none';
  effectiveLicencia: LicenciaState | null;
  badgeText: string;
}

function normStr(val: unknown): string {
  return typeof val === 'string' ? val.trim().toLowerCase() : '';
}

function normUpper(val: unknown): string {
  return typeof val === 'string' ? val.trim().toUpperCase() : '';
}

function isRecordBlockedOrRevoked(rec: FullAccessRecordInput | null | undefined): boolean {
  if (!rec || typeof rec !== 'object') return false;
  const code = normUpper(rec.planCode);
  return (
    rec.blocked === true ||
    rec.revoked === true ||
    code === 'BLOCKED' ||
    code === 'REVOKED' ||
    code === 'SESSION_MOVED'
  );
}

/**
 * Evalúa si un registro individual (estado React, localStorage o documento `devices/{deviceId}`)
 * cumple explícitamente la condición maestra de acceso completo Vitalicia / PRO / Cortesía:
 *   plan === 'vitalicia' || plan === 'pro' || tipo === 'prueba_gratis' ||
 *   cortesia === true || isVitalicia === true || isPro === true
 */
export function hasExplicitFullAccessFlag(
  rec: FullAccessRecordInput | null | undefined
): boolean {
  if (!rec || typeof rec !== 'object') return false;
  if (isRecordBlockedOrRevoked(rec)) return false;
  if (rec.active === false) return false;
  const plan = normStr(rec.plan);
  const tipo = normStr(rec.tipo);
  return (
    plan === 'vitalicia' ||
    plan === 'pro' ||
    tipo === 'prueba_gratis' ||
    rec.cortesia === true ||
    rec.isVitalicia === true ||
    rec.isPro === true
  );
}

export function isRecordTimedTrial(
  rec: FullAccessRecordInput | null | undefined,
  now: number = Date.now()
): boolean {
  if (!rec || typeof rec !== 'object') return false;
  const plan = normStr(rec.plan);
  const tipo = normStr(rec.tipo);
  // Vitalicia y Cortesía nunca se degradan a prueba temporal
  if (
    plan === 'vitalicia' ||
    rec.isVitalicia === true ||
    rec.cortesia === true ||
    tipo === 'prueba_gratis'
  ) {
    return false;
  }
  const code = normUpper(rec.planCode);
  const key = normUpper(rec.activatedKey || rec.lastKey);
  const hasFiniteExpiry =
    typeof rec.expiresAt === 'number' && Number.isFinite(rec.expiresAt) && rec.expiresAt > now;
  return Boolean(
    hasFiniteExpiry &&
      (code === 'G' ||
        code === 'D3' ||
        rec.trialActive === true ||
        /^AP-G-/i.test(key) ||
        /^AP-D3-/i.test(key))
  );
}

/**
 * Evalúa si un registro otorga acceso completo activo (incluye la condición maestra unificada
 * y licencias PRO vigentes no bloqueadas/revocadas).
 */
export function hasFullAccessFromRecord(
  rec: FullAccessRecordInput | null | undefined,
  now: number = Date.now()
): boolean {
  if (!rec || typeof rec !== 'object') return false;
  if (isRecordBlockedOrRevoked(rec)) return false;
  if (rec.active === false) return false;

  const plan = normStr(rec.plan);
  const tipo = normStr(rec.tipo);
  const code = normUpper(rec.planCode);

  const hasFiniteExpiry =
    typeof rec.expiresAt === 'number' && Number.isFinite(rec.expiresAt) && rec.expiresAt > 0;
  const isExpired = hasFiniteExpiry && (rec.expiresAt as number) <= now;

  const explicitVitalicia = plan === 'vitalicia' || rec.isVitalicia === true;
  const explicitCortesia = tipo === 'prueba_gratis' || rec.cortesia === true;
  const explicitPro = plan === 'pro' || rec.isPro === true;

  if (explicitVitalicia) return true;
  if (explicitCortesia) return !isExpired;
  if (explicitPro) return !isExpired;

  // Evitar falsos positivos de registros marcados explícitamente como gratuitos/FREE sin proActive
  if ((code === 'FREE' || plan === 'gratis') && rec.proActive !== true) {
    return false;
  }

  if (rec.proActive === true || rec.active === true) {
    return !isExpired;
  }

  return false;
}

function classifyRecordFlags(rec: FullAccessRecordInput | null | undefined): {
  isVitalicia: boolean;
  isCortesia: boolean;
} {
  if (!rec || typeof rec !== 'object') {
    return { isVitalicia: false, isCortesia: false };
  }
  const plan = normStr(rec.plan);
  const tipo = normStr(rec.tipo);
  const code = normUpper(rec.planCode);
  const label = normStr(rec.planLabel);

  const isCortesia = Boolean(
    rec.cortesia === true ||
      tipo === 'prueba_gratis' ||
      code === 'P' ||
      /cortes[ií]a|prueba\s*(gratis|interna)/.test(label)
  );
  const isVitalicia = Boolean(
    plan === 'vitalicia' ||
      rec.isVitalicia === true ||
      code === 'V' ||
      code === 'VITALICIO' ||
      /vitalici|permanente/.test(label) ||
      (rec.expiresAt === null &&
        !isCortesia &&
        (rec.active === true || rec.proActive === true || rec.isPro === true || plan === 'pro'))
  );
  return { isVitalicia, isCortesia };
}

function buildEffectiveLicenciaFromRecord(
  rec: FullAccessRecordInput,
  now: number
): LicenciaState {
  const { isVitalicia, isCortesia } = classifyRecordFlags(rec);
  const rawCode = normUpper(rec.planCode);
  const rawLabel = typeof rec.planLabel === 'string' ? rec.planLabel.trim() : '';
  const hasFiniteExpiry =
    typeof rec.expiresAt === 'number' && Number.isFinite(rec.expiresAt) && rec.expiresAt > 0;
  const expiresAt = isVitalicia && !hasFiniteExpiry ? null : hasFiniteExpiry ? (rec.expiresAt as number) : null;
  const planCode =
    isVitalicia
      ? 'V'
      : rawCode && rawCode !== 'FREE'
        ? rawCode
        : isCortesia
          ? 'P'
          : expiresAt === null
            ? 'V'
            : 'PRO';
  const planLabel =
    isVitalicia
      ? 'PRO • Vitalicio'
      : rawLabel && rawLabel.toLowerCase() !== 'versión gratuita' && rawLabel.toLowerCase() !== 'version gratuita'
        ? rawLabel
        : isCortesia
          ? 'PRO · Cortesía'
          : expiresAt === null
            ? 'PRO • Vitalicio'
            : 'PRO';
  const key = String(rec.activatedKey || rec.lastKey || '').trim().toUpperCase();
  const linkedEmail = String(rec.linkedEmail || '').trim().toLowerCase();
  const plan: 'pro' | 'vitalicia' =
    isVitalicia || expiresAt === null ? 'vitalicia' : 'pro';

  return {
    active: true,
    plan,
    planCode,
    planLabel,
    expiresAt,
    activatedAt:
      typeof rec.activatedAt === 'number' && Number.isFinite(rec.activatedAt) && rec.activatedAt > 0
        ? rec.activatedAt
        : now,
    ...(key ? { activatedKey: key } : {}),
    ...(rec.adminAssigned || isCortesia || isVitalicia ? { adminAssigned: true } : {}),
    ...(linkedEmail ? { linkedEmail } : {}),
    ...(isCortesia && !isVitalicia ? { tipo: 'prueba_gratis' as const, cortesia: true } : rec.tipo === 'pagado' ? { tipo: 'pagado' as const } : {}),
    ...(isVitalicia ? { isVitalicia: true } : {}),
    isPro: true,
  };
}

/**
 * Resuelve la etiqueta del badge superior (#btn-top-lic) garantizando que nunca muestre
 * "Versión Gratuita" mientras exista acceso completo Vitalicia / PRO / Cortesía,
 * y priorizando siempre "PRO • Vitalicio" para administradores y licencias vitalicias.
 */
export function resolvePlanBadgeText(
  effectiveLicencia: FullAccessRecordInput | null | undefined,
  flags: { hasFullAccess: boolean; isVitalicia: boolean; isCortesia: boolean; isAdmin?: boolean },
  now: number = Date.now()
): string {
  if (!flags.hasFullAccess) {
    return 'Versión Gratuita';
  }

  if (flags.isAdmin || flags.isVitalicia) {
    return 'PRO • Vitalicio';
  }
  if (flags.isCortesia) {
    return 'PRO · Cortesía';
  }

  const lic = effectiveLicencia;
  if (lic && typeof lic.expiresAt === 'number' && Number.isFinite(lic.expiresAt) && lic.expiresAt > now) {
    const remMs = Math.max(0, lic.expiresAt - now);
    const totalHours = Math.floor(Math.max(0, remMs - 1) / (60 * 60 * 1000));
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    const code = normUpper(lic.planCode);
    if (code === 'G') {
      return 'PRO Prueba (3 días)';
    }
    const shortPlan =
      code === 'A'
        ? '1 Año'
        : code === 'Q'
          ? '90d'
          : code === 'M'
            ? '30d'
            : /^D\d+$/i.test(code)
              ? `${code.slice(1)}d`
              : '';
    return shortPlan ? `PRO · ${shortPlan} · ${days}d ${hours}h` : `PRO · ${days}d ${hours}h`;
  }

  return 'PRO • Vitalicio';
}

/**
 * Resuelve la bandera maestra global `hasFullAccess` / `isPro` combinando:
 * 0) Correo Administrador (`olmos5hernandez3@gmail.com`) -> siempre `PRO • Vitalicio`
 * 1) Estado de React (`licencia`, `directFlags`)
 * 2) `localStorage` (`rawLocalLicencia`, `cortesiasMap[deviceId]`)
 * 3) Firestore `devices/{deviceId}` (`cloudDevice`)
 *
 * Respeta explícitamente bloqueos/revocaciones administrativas desde la nube (`blocked`/`revoked`)
 * para cuentas que no sean el Administrador principal.
 */
export function resolveGlobalFullAccess(
  input: GlobalFullAccessInput
): GlobalFullAccessResolution {
  const now = input.now ?? Date.now();
  const normDeviceId = String(input.deviceId || '').trim().toUpperCase();

  const isAdminAccount = Boolean(
    input.isAdmin ||
      isAdminVitalicioEmail(input.userEmail) ||
      isAdminVitalicioEmail(input.licencia?.linkedEmail) ||
      isAdminVitalicioEmail(input.rawLocalLicencia?.linkedEmail) ||
      isAdminVitalicioEmail(input.cloudDevice?.linkedEmail)
  );

  // El correo administrador (olmos5hernandez3@gmail.com) siempre mantiene licencia PRO • Vitalicio
  if (isAdminAccount) {
    const effectiveLicencia: LicenciaState = {
      active: true,
      plan: 'vitalicia',
      planCode: 'V',
      planLabel: 'PRO • Vitalicio',
      expiresAt: null,
      activatedAt:
        typeof input.licencia?.activatedAt === 'number' && input.licencia.activatedAt > 0
          ? input.licencia.activatedAt
          : now,
      adminAssigned: true,
      linkedEmail: ADMIN_VITALICIO_EMAIL,
      isVitalicia: true,
      isPro: true,
    };
    return {
      hasFullAccess: true,
      isPro: true,
      isVitalicia: true,
      isCortesia: false,
      isTimedTrial: false,
      source: 'admin',
      effectiveLicencia,
      badgeText: 'PRO • Vitalicio',
    };
  }

  // Si la nube marcó explícitamente bloqueo o revocación para este dispositivo, respetarlo
  if (input.cloudDevice && isRecordBlockedOrRevoked(input.cloudDevice)) {
    return {
      hasFullAccess: false,
      isPro: false,
      isVitalicia: false,
      isCortesia: false,
      isTimedTrial: false,
      source: 'none',
      effectiveLicencia: null,
      badgeText: 'Versión Gratuita',
    };
  }

  const cortesiaEntry =
    normDeviceId && input.cortesiasMap
      ? input.cortesiasMap[normDeviceId] ||
        Object.values(input.cortesiasMap).find(
          (c) => c && String(c.deviceId || '').trim().toUpperCase() === normDeviceId
        ) ||
        null
      : null;

  const cortesiaAsRecord: FullAccessRecordInput | null = cortesiaEntry
    ? {
        active: Boolean(cortesiaEntry.active ?? true),
        plan: cortesiaEntry.plan || 'vitalicia',
        tipo: cortesiaEntry.tipo || 'prueba_gratis',
        cortesia: true,
        isVitalicia: cortesiaEntry.plan === 'vitalicia',
        isPro: true,
        planCode: 'P',
        planLabel: 'PRO · Cortesía',
        expiresAt: null,
        activatedAt: cortesiaEntry.updatedAt || now,
        activatedKey: cortesiaEntry.key || '',
        adminAssigned: true,
      }
    : null;

  const candidates: Array<{
    source: GlobalFullAccessResolution['source'];
    rec: FullAccessRecordInput | null | undefined;
  }> = [
    { source: 'firestore', rec: input.cloudDevice },
    { source: 'react', rec: input.licencia },
    { source: 'react', rec: input.directFlags },
    { source: 'localStorage', rec: input.rawLocalLicencia },
    { source: 'cortesia_map', rec: cortesiaAsRecord },
  ];

  const validMatches = candidates.filter((c) => hasFullAccessFromRecord(c.rec, now));

  if (validMatches.length === 0) {
    return {
      hasFullAccess: false,
      isPro: false,
      isVitalicia: false,
      isCortesia: false,
      isTimedTrial: false,
      source: 'none',
      effectiveLicencia: null,
      badgeText: 'Versión Gratuita',
    };
  }

  // Combinar banderas de todas las fuentes vigentes; si Firestore o la licencia tiene vitalicia, prevalece sobre cortesía
  let isVitalicia = false;
  let isCortesia = false;
  for (const m of validMatches) {
    const cls = classifyRecordFlags(m.rec);
    if (cls.isVitalicia) isVitalicia = true;
    if (cls.isCortesia) isCortesia = true;
  }

  // Preferir la fuente vitalicia real (p. ej. Firestore / licencia) si existe
  const preferred =
    validMatches.find((m) => {
      const cls = classifyRecordFlags(m.rec);
      return cls.isVitalicia && !cls.isCortesia;
    }) ||
    validMatches.find((m) => {
      const cls = classifyRecordFlags(m.rec);
      return cls.isVitalicia || cls.isCortesia;
    }) ||
    validMatches[0];

  const effectiveIsCortesia = isVitalicia ? false : isCortesia;
  const effectiveLicencia = buildEffectiveLicenciaFromRecord(
    {
      ...(preferred.rec as FullAccessRecordInput),
      ...(isVitalicia ? { isVitalicia: true, plan: 'vitalicia', planCode: 'V', planLabel: 'PRO • Vitalicio', cortesia: false } : {}),
      ...(effectiveIsCortesia ? { cortesia: true, tipo: 'prueba_gratis' } : {}),
      isPro: true,
    },
    now
  );

  const isTimedTrial = !isVitalicia && !effectiveIsCortesia && isRecordTimedTrial(preferred.rec, now);
  const badgeText = resolvePlanBadgeText(
    effectiveLicencia,
    { hasFullAccess: true, isVitalicia, isCortesia: effectiveIsCortesia },
    now
  );

  return {
    hasFullAccess: true,
    isPro: true,
    isVitalicia,
    isCortesia: effectiveIsCortesia,
    isTimedTrial,
    source: preferred.source,
    effectiveLicencia,
    badgeText,
  };
}

/**
 * Helper directo para anteponer en cualquier validación de registro / paywall:
 * `if (shouldBypassAllGates(hasFullAccess)) return ...`
 */
export function shouldBypassAllGates(hasFullAccess: boolean): boolean {
  return hasFullAccess === true;
}
