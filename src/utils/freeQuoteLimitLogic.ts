import type { AperturaVentanaId, ColorId, LineaId, VidrioId } from './alumineroLogic';
import type { CotizacionGuardada, LicenciaState } from './storageHelpers';

export const FREE_QUOTES_LIMIT = 3;
export const FREE_QUOTES_USED_STORAGE_KEY = 'aluminero_free_quotes_used_v1';

export const FREE_QUOTE_LIMIT_MODAL_COPY = {
  title: '¡Completaste tus 3 cotizaciones gratis de prueba!',
  text: 'Ya viste cuánto tiempo y material te ahorra Aluminero Pro. Activa tu Plan PRO para seguir cotizando sin límites.',
  primaryButton: 'Ver Planes PRO',
} as const;

export const QUICK_EXAMPLE_BUTTON_LABEL = '⚡ Ver ejemplo rápido (Ventana 2.00 x 1.50 m)';
export const QUICK_EXAMPLE_DEMO_BADGE = 'Ejemplo de demostración';

export interface QuickExampleWindowPreset {
  categoria: 'ventanas';
  linea: LineaId;
  apertura: AperturaVentanaId;
  anchoCm: number;
  altoCm: number;
  hojas: number;
  configuracionHojas: 'fijo-corredizo';
  dobleCorrediza: boolean;
  color: ColorId;
  vidrio: VidrioId;
  cantidad: number;
  areaText: string;
  etiquetaPieza: string;
}

export const QUICK_EXAMPLE_WINDOW_PRESET: QuickExampleWindowPreset = {
  categoria: 'ventanas',
  linea: '3',
  apertura: 'corrediza',
  anchoCm: 200,
  altoCm: 150,
  hojas: 2,
  configuracionHojas: 'fijo-corredizo',
  dobleCorrediza: false,
  color: 'natural',
  vidrio: 'claro6',
  cantidad: 1,
  areaText: 'Sala (Ejemplo)',
  etiquetaPieza: QUICK_EXAMPLE_DEMO_BADGE,
};

export interface UnlimitedQuotesCheckInput {
  proActive?: boolean;
  hasFullAccess?: boolean;
  isTrialActive?: boolean;
  licencia?: LicenciaState | null;
  nowMs?: number;
}

/**
 * Determina si el usuario mantiene cotizaciones ilimitadas (Plan PRO activo o Promo Colega de 3 días vigente).
 * Solo usuarios en Modo Gratuito (sin PRO activo ni Promo Colega vigente) tienen límite de 3 cotizaciones.
 */
export function hasUnlimitedQuotesAccess(input: UnlimitedQuotesCheckInput): boolean {
  if (input.hasFullAccess === true || input.proActive === true || input.isTrialActive === true) {
    return true;
  }
  const lic = input.licencia;
  if (!lic || !lic.active) return false;
  const now = typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
  if (lic.expiresAt === null) return true;
  return typeof lic.expiresAt === 'number' && Number.isFinite(lic.expiresAt) && lic.expiresAt > now;
}

export function isDemoQuoteRecord(
  quote: Partial<Pick<CotizacionGuardada, 'folio' | 'cliente'>> & { isDemoExample?: boolean }
): boolean {
  if (!quote) return false;
  if (quote.isDemoExample === true) return true;
  const folio = String(quote.folio || '').trim().toUpperCase();
  const cliente = String(quote.cliente || '').trim().toLowerCase();
  return folio.startsWith('DEMO-') || cliente === QUICK_EXAMPLE_DEMO_BADGE.toLowerCase();
}

export function loadPersistedFreeQuotesUsed(
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): number {
  if (!storage) return 0;
  try {
    const raw = storage.getItem(FREE_QUOTES_USED_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function savePersistedFreeQuotesUsed(
  count: number,
  storage: Pick<Storage, 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): number {
  const safeCount = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  if (!storage) return safeCount;
  try {
    storage.setItem(FREE_QUOTES_USED_STORAGE_KEY, String(safeCount));
  } catch {
    // ignorar si storage no está disponible
  }
  return safeCount;
}

/**
 * Calcula cuántas cotizaciones reales ha usado el usuario en Modo Gratuito.
 * - Excluye cualquier ejemplo de demostración.
 * - Toma el máximo entre las cotizaciones guardadas reales y el contador persistido para
 *   evitar que borrar una cotización reinicie el cupo gratuito.
 */
export function computeFreeQuotesUsedCount(params: {
  cotizacionesGuardadas: Array<Partial<Pick<CotizacionGuardada, 'folio' | 'cliente'>> & { isDemoExample?: boolean }>;
  persistedCount?: number;
  storage?: Pick<Storage, 'getItem'> | null;
}): number {
  const realSavedCount = (params.cotizacionesGuardadas || []).filter((c) => !isDemoQuoteRecord(c)).length;
  const persisted =
    typeof params.persistedCount === 'number' && Number.isFinite(params.persistedCount)
      ? Math.max(0, Math.floor(params.persistedCount))
      : loadPersistedFreeQuotesUsed(params.storage);
  return Math.max(realSavedCount, persisted);
}

/**
 * Sincroniza el contador persistido al guardar una cotización real (no demo).
 */
export function syncFreeQuotesUsedOnSave(params: {
  cotizacionesGuardadas: Array<Partial<Pick<CotizacionGuardada, 'folio' | 'cliente'>> & { isDemoExample?: boolean }>;
  isDemoExample?: boolean;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
}): number {
  const prevPersisted = loadPersistedFreeQuotesUsed(params.storage);
  if (params.isDemoExample) {
    return prevPersisted;
  }
  const realSavedCount = (params.cotizacionesGuardadas || []).filter((c) => !isDemoQuoteRecord(c)).length;
  const nextCount = Math.max(prevPersisted, realSavedCount);
  return savePersistedFreeQuotesUsed(nextCount, params.storage);
}

export function formatFreeQuotesIndicator(usedCount: number, limit: number = FREE_QUOTES_LIMIT): string {
  const clamped = Math.max(0, Math.min(limit, Math.floor(Number.isFinite(usedCount) ? usedCount : 0)));
  return `Plan Gratuito: ${clamped} de ${limit} cotizaciones usadas`;
}

export interface FreeQuoteGateEvaluation {
  allowed: boolean;
  isFreeMode: boolean;
  usedCount: number;
  displayedUsedCount: number;
  limit: number;
  remaining: number;
  reachedLimit: boolean;
  indicatorText: string;
}

/**
 * Evalúa si el usuario puede crear/guardar una nueva cotización.
 * - Usuarios con Plan PRO o Promo Colega (3 días) activa -> siempre permitido.
 * - Ejemplo de demostración -> siempre permitido y nunca descuenta cuota.
 * - Actualización de una cotización existente -> permitido.
 * - Modo Gratuito con 3 o más cotizaciones usadas -> bloqueado (dispara modal limpio).
 */
export function evaluateFreeQuoteGate(params: {
  hasUnlimitedAccess: boolean;
  usedCount: number;
  isDemoExample?: boolean;
  isUpdatingExisting?: boolean;
  limit?: number;
}): FreeQuoteGateEvaluation {
  const limit = params.limit ?? FREE_QUOTES_LIMIT;
  const safeUsed = Math.max(0, Math.floor(Number.isFinite(params.usedCount) ? params.usedCount : 0));
  const displayedUsedCount = Math.min(limit, safeUsed);
  const isFreeMode = !params.hasUnlimitedAccess;
  const reachedLimit = isFreeMode && safeUsed >= limit;
  const allowed =
    params.hasUnlimitedAccess ||
    params.isDemoExample === true ||
    params.isUpdatingExisting === true ||
    safeUsed < limit;

  return {
    allowed,
    isFreeMode,
    usedCount: safeUsed,
    displayedUsedCount,
    limit,
    remaining: Math.max(0, limit - safeUsed),
    reachedLimit,
    indicatorText: formatFreeQuotesIndicator(safeUsed, limit),
  };
}

/**
 * Determina si debe mostrarse el botón "⚡ Ver ejemplo rápido (Ventana 2.00 x 1.50 m)" en la vista principal.
 * Solo se renderiza en versión gratuita (sin ningún plan PRO, Vitalicio o acceso completo activo).
 */
export function shouldShowQuickExampleButton(params: {
  proActive: boolean;
  hasHandler?: boolean;
}): boolean {
  if (params.proActive) return false;
  return params.hasHandler !== false;
}

/**
 * Determina si debe renderizarse la tarjeta de optimización de Marco Perimetral Línea 3".
 * En la vista de Ejemplo rápido (isDemoExample === true) se omite para evitar duplicar
 * el bloque claro "✓ Tramos de 6.10 ya acomodados".
 */
export function shouldRenderMarcoPerimetralL3Card(params: {
  isDemoExample?: boolean;
  linea: string;
  apertura: string;
}): boolean {
  if (params.isDemoExample) return false;
  return params.linea === '3' && params.apertura === 'corrediza';
}

