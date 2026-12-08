import { normalizeEstadoMexico, type EstadoMexico } from './mexicoStates';

export const MISSING_ESTADO_MODAL_TITLE =
  '📍 ¡Conecta tu taller con colegas de tu estado!';

export const MISSING_ESTADO_MODAL_CTA = 'Guardar mi estado y continuar';

export const REGISTER_ESTADO_BENEFIT_NOTE =
  '¿Para qué pedimos tu estado? Para conectarte con talleres de tu zona y que puedas comprar o vender retazos y pedacería entre colegas sin intermediarios.';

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
