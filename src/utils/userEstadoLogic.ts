import { normalizeEstadoMexico, type EstadoMexico } from './mexicoStates';

export const MISSING_ESTADO_MODAL_TITLE =
  '📍 ¡Conecta tu taller con colegas de tu estado!';

export const MISSING_ESTADO_MODAL_CTA = 'Guardar mi estado y continuar';

export const REGISTER_ESTADO_BENEFIT_NOTE =
  '¿Para qué pedimos tu estado? Para conectarte con talleres de tu zona y que puedas comprar o vender retazos y pedacería entre colegas sin intermediarios.';

export const GENTLE_ESTADO_NOTICE_TEXT =
  'Selecciona tu Estado para comprar o vender perfiles y retazos con otros colegas de tu zona';

export const GENTLE_ESTADO_NOTICE_DISMISSED_KEY = 'aluminero_gentle_estado_notice_dismissed_v1';

export function isGentleEstadoNoticeDismissed(
  storage?: Pick<Storage, 'getItem'> | null
): boolean {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null);
    if (!store) return false;
    return store.getItem(GENTLE_ESTADO_NOTICE_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissGentleEstadoNotice(
  storage?: Pick<Storage, 'setItem'> | null
): boolean {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null);
    store?.setItem(GENTLE_ESTADO_NOTICE_DISMISSED_KEY, '1');
  } catch {
    // ignore storage errors
  }
  return true;
}

export interface ShouldShowHomeGentleEstadoNoticeInput {
  homeMode: 'easy' | 'full';
  currentEstado?: string | null;
  dismissed: boolean;
  hasQuickSelectHandler: boolean;
}

/**
 * En modo Básico el selector de Estado de Bolsa de Materiales no se muestra
 * encima de la pantalla principal; únicamente al entrar a Bolsa de Materiales.
 */
export function shouldShowHomeGentleEstadoNotice(
  input: ShouldShowHomeGentleEstadoNoticeInput
): boolean {
  if (input.homeMode === 'easy') return false;
  if (input.dismissed || !input.hasQuickSelectHandler) return false;
  return !normalizeEstadoMexico(input.currentEstado);
}

export interface ShouldPromptMissingEstadoInput {
  isUserRegistered: boolean;
  isStandaloneQuote: boolean;
  isAdminView: boolean;
  isAdminGateOpen: boolean;
  isUnifiedGateOpen: boolean;
  hasFirebaseUser: boolean;
  cloudEstadoCheckDone: boolean;
  localEstado?: string | null;
  cloudEstado?: string | null;
}

/**
 * Determina si debe mostrarse la tarjeta amigable de un solo paso para que
 * un usuario ya registrado seleccione su Estado de la República Mexicana.
 */
export function shouldPromptMissingEstado(
  input: ShouldPromptMissingEstadoInput
): boolean {
  if (
    !input.isUserRegistered ||
    input.isStandaloneQuote ||
    input.isAdminView ||
    input.isAdminGateOpen ||
    input.isUnifiedGateOpen
  ) {
    return false;
  }

  const validLocal = normalizeEstadoMexico(input.localEstado);
  if (validLocal) {
    return false;
  }

  if (input.hasFirebaseUser) {
    if (!input.cloudEstadoCheckDone) {
      return false;
    }
    const validCloud = normalizeEstadoMexico(input.cloudEstado);
    if (validCloud) {
      return false;
    }
    return true;
  }

  return true;
}

export function validateRegistrationEstado(raw?: string | null): {
  ok: boolean;
  estado: EstadoMexico | '';
  error?: string;
} {
  const normalized = normalizeEstadoMexico(raw);
  if (!normalized) {
    return {
      ok: false,
      estado: '',
      error:
        'Selecciona tu Estado de la República Mexicana para conectarte con talleres de tu zona y continuar.',
    };
  }
  return {
    ok: true,
    estado: normalized,
  };
}
