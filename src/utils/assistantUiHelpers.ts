import type { AssistantAvatarId } from '../components/AssistantCharacters';

export const AVATAR_SOUND_KEY = 'aluminero-avatar-sound';
export const AVATAR_SOUND_EVENT_NAME = 'aluminero-avatar-sound';
export const AVATAR_TIPS_KEY = 'aluminero-avatar-tips';
export const AVATAR_TIPS_EVENT_NAME = 'aluminero-avatar-tips';
export const ASSISTANT_CELEBRATE_EVENT_NAME = 'aluminero:assistant-celebrate';
export const PREVIEW_MODAL_VISIBILITY_EVENT = 'aluminero:preview-modal-visibility';
export const ASSISTANT_MULTI_TAP_WINDOW_MS = 500;
export const ASSISTANT_TAP_TOAST_DURATION_MS = 2000;
export const ASSISTANT_DIALOGS_MUTED_TOAST =
  '🔇 Diálogos del asistente desactivados (3 toques para activar)';
export const ASSISTANT_DIALOGS_ENABLED_TOAST =
  '💬 Diálogos del asistente activados';
export const GHOST_CLICK_SHIELD_MS = 300;
export const ASSISTANT_TAP_PARTICLES = ['🔩', '🔧', '📏', '⚙️', '✨'] as const;

export type AssistantMultiTapAction = 'open_modal' | 'mute_dialogs' | 'enable_dialogs';

export function classifyAssistantMultiTap(tapCount: number): AssistantMultiTapAction {
  if (!Number.isFinite(tapCount) || tapCount <= 1) return 'open_modal';
  if (tapCount === 2) return 'mute_dialogs';
  return 'enable_dialogs';
}

export function saveAvatarTipsEnabledSync(enabled: boolean): boolean {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AVATAR_TIPS_KEY, enabled ? '1' : '0');
      window.dispatchEvent(new CustomEvent(AVATAR_TIPS_EVENT_NAME, { detail: enabled }));
    } catch {
      // ignore storage errors
    }
  }
  return enabled;
}

export type AssistantSoundKind =
  | 'tap'
  | 'greeting'
  | 'drop'
  | 'celebrate'
  | 'longpress'
  | 'mode'
  | 'purr';
export type AssistantCelebrateReason = 'piece' | 'quote';

export interface AssistantCelebrateDetail {
  reason: AssistantCelebrateReason;
  message?: string;
}

export interface SmartBubblePositionInput {
  avatarX: number;
  avatarY: number;
  avatarWidth?: number;
  avatarHeight?: number;
  viewportWidth: number;
  viewportHeight: number;
  bubbleMaxWidth?: number;
  margin?: number;
  gap?: number;
}

export interface SmartBubbleLayout {
  left: number;
  width: number;
  top: number | null;
  bottom: number | null;
  horizontalSide: 'left' | 'right';
  verticalSide: 'above' | 'below';
  tailLeftPx: number;
}

export function isGhostClickShieldActive(
  shieldUntilMs: number,
  nowMs: number = Date.now()
): boolean {
  if (!Number.isFinite(shieldUntilMs) || !Number.isFinite(nowMs)) return false;
  return nowMs < shieldUntilMs;
}

export function shouldBlockGhostClickTarget(
  target: EventTarget | null,
  assistantRootSelector: string = '#floating-assistant-root'
): boolean {
  if (!target || typeof target !== 'object') return true;
  const el = target as { closest?: (selector: string) => unknown };
  if (typeof el.closest === 'function') {
    return !el.closest(assistantRootSelector);
  }
  return true;
}

export function loadAvatarSoundEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(AVATAR_SOUND_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
  } catch {
    // ignore storage errors
  }
  return true;
}

export function saveAvatarSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(AVATAR_SOUND_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent(AVATAR_SOUND_EVENT_NAME, { detail: enabled }));
  } catch {
    // ignore storage errors
  }
}

export function loadAvatarTipsEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(AVATAR_TIPS_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
  } catch {
    // ignore storage errors
  }
  return true;
}

export interface AutomaticAssistantBubbleInput {
  proActive: boolean;
  hasInteractedWithRobot: boolean;
  open: boolean;
  avatarVisible: boolean;
  tipsEnabled: boolean;
  suppressAutoBubble: boolean;
}

/**
 * En Versión Gratuita oculta por defecto el globo flotante automático sobre el robot
 * para que solo pueda mostrarse después de que el usuario toque el robot.
 */
export function shouldShowAutomaticAssistantBubble(
  input: AutomaticAssistantBubbleInput
): boolean {
  if (input.open || !input.avatarVisible || !input.tipsEnabled || input.suppressAutoBubble) {
    return false;
  }
  if (!input.proActive && !input.hasInteractedWithRobot) {
    return false;
  }
  return true;
}

export function computeSmartBubblePosition(
  input: SmartBubblePositionInput
): SmartBubbleLayout {
  const {
    avatarX,
    avatarY,
    avatarWidth = 92,
    avatarHeight = 92,
    viewportWidth,
    viewportHeight,
    bubbleMaxWidth = 264,
    margin = 12,
    gap = 10,
  } = input;

  const vw = Math.max(300, viewportWidth);
  const vh = Math.max(400, viewportHeight);
  const width = Math.min(bubbleMaxWidth, Math.max(200, vw - margin * 2));
  const avatarCenterX = avatarX + avatarWidth / 2;
  const horizontalSide: 'left' | 'right' = avatarCenterX >= vw / 2 ? 'right' : 'left';
  const rawLeft =
    horizontalSide === 'right'
      ? avatarX + avatarWidth - width
      : avatarX;
  const left = Math.round(Math.max(margin, Math.min(vw - width - margin, rawLeft)));
  const verticalSide: 'above' | 'below' = avatarY < 176 ? 'below' : 'above';
  const top =
    verticalSide === 'below'
      ? Math.round(Math.min(vh - 140, avatarY + avatarHeight + gap))
      : null;
  const bottom =
    verticalSide === 'above'
      ? Math.round(Math.max(margin, vh - avatarY + gap))
      : null;
  const tailLeftPx = Math.round(
    Math.max(18, Math.min(width - 26, avatarCenterX - left - 6))
  );

  return { left, width, top, bottom, horizontalSide, verticalSide, tailLeftPx };
}

export function computeDragTiltDegrees(dx: number, dy = 0): number {
  const effectiveDx = Number.isFinite(dx) ? dx : 0;
  const effectiveDy = Number.isFinite(dy) ? dy : 0;
  if (Math.abs(effectiveDx) < 0.5 && Math.abs(effectiveDy) < 0.5) return 0;
  const clamped = Math.max(-14, Math.min(14, effectiveDx * 0.65 + effectiveDy * 0.08));
  return Math.round(clamped * 10) / 10;
}

export function getCharacterQuickGreeting(avatarId: AssistantAvatarId): string {
  switch (avatarId) {
    case 'gatito':
      return '¡Miau! ¿Qué vamos a cotizar hoy?';
    case 'perrito':
      return '¡Guau! Listo para medir y cotizar contigo.';
    case 'gallito':
      return '¡Quiquiriquí! A empezar el día con buenas cotizaciones.';
    case 'puerquito':
      return '¡Oink! Ahorremos aluminio con tramos exactos de 6.10 m.';
    case 'castor':
      return '¡Hola! Flexómetro listo, dime tus medidas.';
    case 'buho':
      return 'Escuadra exacta a 90°. ¿En qué te ayudo?';
    case 'oso':
      return '¡Hola! Casco puesto y medidas firmes para tu obra.';
    case 'perezoso':
      return 'Sin prisas y sin errores. Revisemos tus descuentos.';
    case 'conejita':
      return '¡Listo al instante! Cotizamos tus ventanas en segundos.';
    case 'zorro':
      return '¡Corte inteligente! Aprovechemos cada sobrante 6.10 m.';
    case 'lobo':
      return '¡Auuu! Listos para entregar obra puntual y exacta.';
    case 'changuito':
      return '¡Uh-ah! Pásame las medidas y armamos tu cotización.';
    case 'robot':
    default:
      return '¡Bip-bop! Láser calibrado. ¿En qué te ayudo hoy?';
  }
}

export function getCharacterCelebrationText(
  avatarId: AssistantAvatarId,
  reason: AssistantCelebrateReason
): string {
  if (reason === 'quote') {
    switch (avatarId) {
      case 'gatito':
        return '¡Miau! Cotización lista para entregar 🎉';
      case 'perrito':
        return '¡Guau! ¡Gran cotización lista para cerrar trato! 🎉';
      case 'gallito':
        return '¡Quiquiriquí! ¡Cotización ganadora generada! 🎉';
      case 'puerquito':
        return '¡Oink! Presupuesto claro y rentable listo 🎉';
      case 'oso':
        return '¡Excelente trabajo! Cotización firme y lista 🎉';
      case 'perezoso':
        return '¡Con calma y precisión! Cotización terminada 🎉';
      case 'conejita':
        return '¡Súper rápido! Cotización lista para tu cliente 🎉';
      case 'zorro':
        return '¡Jugada maestra! Presupuesto optimizado listo 🎉';
      case 'lobo':
        return '¡Auuu! Cotización profesional lista para cerrar 🎉';
      case 'changuito':
        return '¡Uh-ah! ¡Obra cotizada y lista para enviar! 🎉';
      case 'robot':
      default:
        return '¡Bip-bop! Cotización calculada al milímetro 🎉';
    }
  }
  switch (avatarId) {
    case 'gatito':
      return '¡Miau! Nueva pieza agregada con precisión ✨';
    case 'perrito':
      return '¡Guau! ¡Excelente medida agregada! ⭐';
    case 'gallito':
      return '¡Quiquiriquí! ¡Pieza lista para corte y cotización! ✨';
    case 'puerquito':
      return '¡Oink! Pieza sumada, optimizando tramos 6.10 m ⭐';
    case 'oso':
      return '¡Pieza firme agregada al proyecto! ✨';
    case 'perezoso':
      return '¡Medida verificada y agregada sin errores! ⭐';
    case 'conejita':
      return '¡Listo al instante! Pieza agregada ✨';
    case 'zorro':
      return '¡Corte inteligente sumado al optimizador! ⭐';
    case 'lobo':
      return '¡Auuu! Nueva pieza lista para armar ✨';
    case 'changuito':
      return '¡Uh-ah! Ya apunté esa medida en la lista ⭐';
    case 'robot':
    default:
      return '¡Bip-bop! Pieza calculada y agregada ✨';
  }
}
