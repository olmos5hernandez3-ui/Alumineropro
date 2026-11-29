import type { AssistantAvatarId } from '../components/AssistantCharacters';

export const AVATAR_SOUND_KEY = 'aluminero-avatar-sound';
export const AVATAR_SOUND_EVENT_NAME = 'aluminero-avatar-sound';
export const AVATAR_TIPS_KEY = 'aluminero-avatar-tips';
export const AVATAR_TIPS_EVENT_NAME = 'aluminero-avatar-tips';
export const ASSISTANT_CELEBRATE_EVENT_NAME = 'aluminero:assistant-celebrate';
export const GHOST_CLICK_SHIELD_MS = 300;
export const ASSISTANT_TAP_PARTICLES = ['🔩', '🔧', '📏', '⚙️', '✨'] as const;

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

export const ASSISTANT_AUDIO_GAIN_TAP = 0.42;
export const ASSISTANT_AUDIO_GAIN_LONGPRESS = 0.38;
export const ASSISTANT_AUDIO_GAIN_DROP = 0.36;
export const ASSISTANT_AUDIO_GAIN_CELEBRATE = 0.42;
export const ASSISTANT_AUDIO_FADE_SEC = 0.03;
export const ASSISTANT_AUDIO_FADE_MS = 30;

export const CAT_PURR_SOUND_FILE = '/assets/sounds/gato-ronroneo.mp3';

export const ASSISTANT_SOUND_FILES: Record<AssistantAvatarId, string> = {
  gatito: '/assets/sounds/gato-miau.mp3',
  perrito: '/assets/sounds/perro.mp3',
  puerquito: '/assets/sounds/cerdo.mp3',
  gallito: '/assets/sounds/gallo.mp3',
  castor: '/assets/sounds/castor.mp3',
  buho: '/assets/sounds/buho.mp3',
  oso: '/assets/sounds/oso.mp3',
  perezoso: '/assets/sounds/perezoso.mp3',
  conejita: '/assets/sounds/conejo.mp3',
  zorro: '/assets/sounds/zorro.mp3',
  lobo: '/assets/sounds/lobo.mp3',
  robot: '/assets/sounds/robot.mp3',
  changuito: '/assets/sounds/changuito.mp3',
};

export function resolveAssistantSoundUrl(
  avatarId: AssistantAvatarId,
  kind: AssistantSoundKind = 'tap'
): string {
  if (avatarId === 'gatito' && (kind === 'purr' || kind === 'longpress')) {
    return CAT_PURR_SOUND_FILE;
  }
  return ASSISTANT_SOUND_FILES[avatarId] || ASSISTANT_SOUND_FILES.robot;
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

const DEFAULT_SOUND_ENABLED = true;
const DEFAULT_TIPS_ENABLED = true;

export function loadAvatarSoundEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(AVATAR_SOUND_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SOUND_ENABLED;
}

export function saveAvatarSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(AVATAR_SOUND_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent(AVATAR_SOUND_EVENT_NAME, { detail: enabled }));
  } catch {
    // ignore storage errors
  }
  if (!enabled) {
    stopCurrentAssistantSound();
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
  return DEFAULT_TIPS_ENABLED;
}

export function saveAvatarTipsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(AVATAR_TIPS_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent(AVATAR_TIPS_EVENT_NAME, { detail: enabled }));
  } catch {
    // ignore storage errors
  }
}

export function computeSmartBubblePosition(
  input: SmartBubblePositionInput
): SmartBubbleLayout {
  const margin = input.margin ?? 12;
  const gap = input.gap ?? 10;
  const avatarWidth = input.avatarWidth ?? 92;
  const avatarHeight = input.avatarHeight ?? 92;
  const bubbleMaxWidth = input.bubbleMaxWidth ?? 240;
  const vw = Math.max(260, input.viewportWidth);
  const vh = Math.max(360, input.viewportHeight);
  const width = Math.min(bubbleMaxWidth, Math.max(160, vw - margin * 2));

  const avatarCenterX = input.avatarX + avatarWidth / 2;
  const horizontalSide: 'left' | 'right' = avatarCenterX < vw / 2 ? 'right' : 'left';

  const rawLeft =
    horizontalSide === 'right' ? input.avatarX : input.avatarX + avatarWidth - width;
  const maxLeft = Math.max(margin, vw - width - margin);
  const left = Math.round(Math.min(Math.max(margin, rawLeft), maxLeft));

  const verticalSide: 'above' | 'below' = input.avatarY < 180 ? 'below' : 'above';
  let top: number | null = null;
  let bottom: number | null = null;
  if (verticalSide === 'below') {
    top = Math.round(Math.min(vh - margin - 60, Math.max(margin, input.avatarY + avatarHeight + gap)));
  } else {
    bottom = Math.round(Math.max(margin, vh - input.avatarY + gap));
  }

  const tailLeftPx = Math.round(Math.max(18, Math.min(width - 18, avatarCenterX - left)));

  return {
    left,
    width,
    top,
    bottom,
    horizontalSide,
    verticalSide,
    tailLeftPx,
  };
}

export function dispatchAssistantCelebrate(
  reason: AssistantCelebrateReason,
  message?: string
): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent<AssistantCelebrateDetail>(ASSISTANT_CELEBRATE_EVENT_NAME, {
        detail: { reason, message },
      })
    );
  } catch {
    // ignore
  }
}

export function computeDragTiltDegrees(dx: number, dy: number = 0): number {
  const combined = dx * 0.85 + dy * 0.15;
  const clamped = Math.max(-22, Math.min(22, combined));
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
        return '¡Bip-bop! Cotización calculada al milímetro 🎉';
      default:
        return '¡Cotización lista para tu cliente! 🎉';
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
      return '¡Bip-bop! Pieza calculada y agregada ✨';
    default:
      return '¡Genial! Nueva pieza agregada ✨';
  }
}

interface ActiveAudioPlayback {
  audio: HTMLAudioElement;
  fadeTimer: number | null;
  stopTimer: number | null;
}

let activeAudioPlayback: ActiveAudioPlayback | null = null;
let audioUnlockedOnce = false;

function clearFadeTimer(playback: ActiveAudioPlayback): void {
  if (playback.fadeTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(playback.fadeTimer);
    playback.fadeTimer = null;
  }
  if (playback.stopTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(playback.stopTimer);
    playback.stopTimer = null;
  }
}

/**
 * Cancela limpiamente cualquier MP3 del asistente en curso aplicando fade-out de 30 ms
 * para evitar empalmes en toques rápidos o cortes bruscos.
 */
export function stopCurrentAssistantSound(): void {
  const prev = activeAudioPlayback;
  if (!prev) return;
  activeAudioPlayback = null;
  clearFadeTimer(prev);

  const audio = prev.audio;
  try {
    if (audio.paused) {
      audio.currentTime = 0;
      return;
    }
    const startVol = Math.max(0, Math.min(1, audio.volume));
    if (typeof window === 'undefined' || startVol <= 0.01) {
      audio.pause();
      audio.currentTime = 0;
      return;
    }
    const steps = 3;
    let step = 0;
    const stepMs = Math.max(8, Math.round(ASSISTANT_AUDIO_FADE_MS / steps));
    const timer = window.setInterval(() => {
      step += 1;
      const nextVol = Math.max(0, startVol * (1 - step / steps));
      try {
        audio.volume = nextVol;
      } catch {
        // ignore read-only volume environments
      }
      if (step >= steps) {
        window.clearInterval(timer);
        try {
          audio.pause();
          audio.currentTime = 0;
        } catch {
          // ignore
        }
      }
    }, stepMs);
  } catch {
    try {
      audio.pause();
    } catch {
      // ignore
    }
  }
}

/**
 * Marca la sesión de audio como lista tras el primer gesto del usuario (Android, iOS y PC).
 */
export function unlockAssistantAudio(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  audioUnlockedOnce = true;
  return Promise.resolve(true);
}

/**
 * Registra listeners globales en la primera interacción del usuario para habilitar audio MP3
 * sin restricciones en celular y escritorio.
 */
export function initAssistantAudioAutoUnlock(): () => void {
  if (typeof window === 'undefined') return () => {};
  const events: Array<keyof WindowEventMap> = ['pointerdown', 'touchstart', 'click', 'keydown'];
  let active = true;
  const detach = () => {
    if (!active) return;
    active = false;
    for (const ev of events) {
      window.removeEventListener(ev, onFirstGesture, true);
    }
  };
  const onFirstGesture = () => {
    void unlockAssistantAudio().then(() => {
      if (audioUnlockedOnce) detach();
    });
  };
  for (const ev of events) {
    window.addEventListener(ev, onFirstGesture, { capture: true, passive: true });
  }
  return detach;
}

/**
 * Reproduce el archivo MP3 real del personaje usando `new Audio()` con volumen moderado,
 * fade-in/fade-out suave de 30 ms y cancelación automática de cualquier sonido previo.
 */
export function playAssistantSound(
  avatarId: AssistantAvatarId,
  kind: AssistantSoundKind = 'tap',
  enabled: boolean = loadAvatarSoundEnabled()
): boolean {
  if (!enabled) return false;
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;

  stopCurrentAssistantSound();

  const url = resolveAssistantSoundUrl(avatarId, kind);
  const isLoopingPurr = avatarId === 'gatito' && (kind === 'purr' || kind === 'longpress');
  const targetVolume =
    kind === 'drop'
      ? ASSISTANT_AUDIO_GAIN_DROP
      : kind === 'celebrate'
        ? ASSISTANT_AUDIO_GAIN_CELEBRATE
        : kind === 'longpress' || kind === 'purr'
          ? ASSISTANT_AUDIO_GAIN_LONGPRESS
          : ASSISTANT_AUDIO_GAIN_TAP;

  try {
    const audio = new Audio(url);
    audio.preload = 'auto';
    audio.loop = isLoopingPurr;
    audio.volume = 0;

    const playback: ActiveAudioPlayback = {
      audio,
      fadeTimer: null,
      stopTimer: null,
    };
    activeAudioPlayback = playback;

    const cleanupIfCurrent = () => {
      if (activeAudioPlayback === playback) {
        clearFadeTimer(playback);
        activeAudioPlayback = null;
      }
    };

    audio.addEventListener('ended', cleanupIfCurrent, { once: true });
    audio.addEventListener('error', cleanupIfCurrent, { once: true });

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        cleanupIfCurrent();
      });
    }

    // Fade-in suave de 30 ms para evitar chasquidos al iniciar el MP3
    const steps = 3;
    let step = 0;
    const stepMs = Math.max(8, Math.round(ASSISTANT_AUDIO_FADE_MS / steps));
    playback.fadeTimer = window.setInterval(() => {
      if (activeAudioPlayback !== playback) {
        if (playback.fadeTimer !== null) window.clearInterval(playback.fadeTimer);
        playback.fadeTimer = null;
        return;
      }
      step += 1;
      try {
        audio.volume = Math.min(targetVolume, (targetVolume * step) / steps);
      } catch {
        // ignore environments with fixed audio volume (e.g. iOS Safari)
      }
      if (step >= steps && playback.fadeTimer !== null) {
        window.clearInterval(playback.fadeTimer);
        playback.fadeTimer = null;
      }
    }, stepMs);

    return true;
  } catch {
    return false;
  }
}
