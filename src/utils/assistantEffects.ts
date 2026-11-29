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

export const ASSISTANT_AUDIO_GAIN_TAP = 0.4;
export const ASSISTANT_AUDIO_GAIN_LONGPRESS = 0.38;
export const ASSISTANT_AUDIO_GAIN_DROP = 0.36;
export const ASSISTANT_AUDIO_GAIN_CELEBRATE = 0.42;
export const ASSISTANT_AUDIO_FADE_SEC = 0.03;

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

let sharedAudioCtx: AudioContext | null = null;
let sharedNoiseBuffer: AudioBuffer | null = null;
let gallitoAltCounter = 0;

interface ActiveSoundSession {
  master: GainNode;
  ctx: AudioContext;
  stopNodes: Array<{ stop: (when?: number) => void }>;
  cleanupTimer: number | null;
}

let activeSoundSession: ActiveSoundSession | null = null;

function ensureAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
      sharedNoiseBuffer = null;
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (sharedNoiseBuffer && sharedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return sharedNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 2.0);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  sharedNoiseBuffer = buffer;
  return buffer;
}

let audioUnlockedOnce = false;

function primeSilentMobileAudio(ctx: AudioContext): void {
  if (audioUnlockedOnce) return;
  try {
    const silentBuffer = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = silentBuffer;
    src.connect(ctx.destination);
    src.start(0);
    audioUnlockedOnce = true;
  } catch {
    // ignore on restricted environments
  }
}

/**
 * Cancela limpiamente cualquier sonido previo del asistente aplicando fade-out de 30 ms
 * para evitar empalmes en toques rápidos o chasquidos de audio.
 */
export function stopCurrentAssistantSound(): void {
  const prev = activeSoundSession;
  if (!prev) return;
  activeSoundSession = null;
  if (prev.cleanupTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(prev.cleanupTimer);
  }
  try {
    const t = prev.ctx.currentTime;
    prev.master.gain.cancelScheduledValues(t);
    const currentVal = Math.max(0.0001, prev.master.gain.value);
    prev.master.gain.setValueAtTime(currentVal, t);
    prev.master.gain.linearRampToValueAtTime(0.0001, t + ASSISTANT_AUDIO_FADE_SEC);
    const stopAt = t + ASSISTANT_AUDIO_FADE_SEC + 0.015;
    for (const node of prev.stopNodes) {
      try {
        node.stop(stopAt);
      } catch {
        // already stopped
      }
    }
  } catch {
    // ignore audio teardown errors
  }
}

/**
 * Desbloquea de forma síncrona el AudioContext global en el gesto táctil/clic del usuario
 * ejecutando resume() automático para celular (Android/iOS) y PC.
 */
export function unlockAssistantAudio(): Promise<AudioContext | null> {
  const ctx = ensureAudioContext();
  if (!ctx) return Promise.resolve(null);
  if (ctx.state === 'suspended') {
    try {
      return ctx
        .resume()
        .then(() => {
          primeSilentMobileAudio(ctx);
          return ctx;
        })
        .catch(() => ctx);
    } catch {
      return Promise.resolve(ctx);
    }
  }
  primeSilentMobileAudio(ctx);
  return Promise.resolve(ctx);
}

/**
 * Registra listeners globales en la primera interacción del usuario (pointerdown, touchstart,
 * click, keydown) para ejecutar AudioContext.resume() automáticamente en Android, iOS y PC.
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
    void unlockAssistantAudio().then((ctx) => {
      if (ctx && ctx.state === 'running') {
        detach();
      }
    });
  };
  for (const ev of events) {
    window.addEventListener(ev, onFirstGesture, { capture: true, passive: true });
  }
  return detach;
}

type NodeCollector = Array<{ stop: (when?: number) => void }>;

function playFilteredNoiseBurst(
  ctx: AudioContext,
  master: GainNode,
  nodes: NodeCollector,
  start: number,
  duration: number,
  filterType: BiquadFilterType,
  freqStart: number,
  freqEnd: number,
  q: number,
  peakGain: number
) {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freqStart, start);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + duration);
  filter.Q.setValueAtTime(q, start);

  const env = ctx.createGain();
  const fade = Math.min(ASSISTANT_AUDIO_FADE_SEC, duration * 0.35);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(peakGain, start + fade);
  env.gain.setValueAtTime(peakGain, Math.max(start + fade, start + duration - fade));
  env.gain.linearRampToValueAtTime(0.0001, start + duration);

  src.connect(filter);
  filter.connect(env);
  env.connect(master);

  src.start(start);
  src.stop(start + duration + 0.02);
  nodes.push(src);
}

// 1. GATITO: "miau" (400->900->500 Hz con vibrato suave) + ronroneo continuo 25 Hz al sostener
function scheduleCatMeow(ctx: AudioContext, now: number, master: GainNode, nodes: NodeCollector): number {
  const osc = ctx.createOscillator();
  const harm = ctx.createOscillator();
  const harmGain = ctx.createGain();
  const vibrato = ctx.createOscillator();
  const vibDepth = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();

  osc.type = 'triangle';
  harm.type = 'sine';

  osc.frequency.setValueAtTime(400, now);
  osc.frequency.exponentialRampToValueAtTime(900, now + 0.14);
  osc.frequency.exponentialRampToValueAtTime(500, now + 0.44);

  harm.frequency.setValueAtTime(800, now);
  harm.frequency.exponentialRampToValueAtTime(1800, now + 0.14);
  harm.frequency.exponentialRampToValueAtTime(1000, now + 0.44);
  harmGain.gain.setValueAtTime(0.24, now);

  vibrato.type = 'sine';
  vibrato.frequency.setValueAtTime(6.2, now);
  vibDepth.gain.setValueAtTime(18, now);
  vibrato.connect(vibDepth);
  vibDepth.connect(osc.frequency);

  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(920, now);
  filter.frequency.exponentialRampToValueAtTime(1650, now + 0.14);
  filter.frequency.exponentialRampToValueAtTime(980, now + 0.44);
  filter.Q.setValueAtTime(2.0, now);

  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(0.75, now + 0.035);
  env.gain.setValueAtTime(0.7, now + 0.28);
  env.gain.linearRampToValueAtTime(0.0001, now + 0.46);

  osc.connect(filter);
  harm.connect(harmGain);
  harmGain.connect(filter);
  filter.connect(env);
  env.connect(master);

  osc.start(now);
  harm.start(now);
  vibrato.start(now);
  osc.stop(now + 0.48);
  harm.stop(now + 0.48);
  vibrato.stop(now + 0.48);
  nodes.push(osc, harm, vibrato);
  return 0.5;
}

function scheduleCatPurr(
  ctx: AudioContext,
  now: number,
  master: GainNode,
  nodes: NodeCollector,
  durationSec = 2.5
): number {
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);
  noise.loop = true;

  const carrier = ctx.createOscillator();
  carrier.type = 'sawtooth';
  carrier.frequency.setValueAtTime(95, now);
  carrier.frequency.linearRampToValueAtTime(104, now + durationSec * 0.5);
  carrier.frequency.linearRampToValueAtTime(88, now + durationSec);

  const carrierGain = ctx.createGain();
  carrierGain.gain.setValueAtTime(0.32, now);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(220, now);
  filter.Q.setValueAtTime(2.8, now);

  const amGain = ctx.createGain();
  amGain.gain.setValueAtTime(0.5, now);

  const lfo = ctx.createOscillator();
  const lfoDepth = ctx.createGain();
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(25, now);
  lfoDepth.gain.setValueAtTime(0.34, now);
  lfo.connect(lfoDepth);
  lfoDepth.connect(amGain.gain);

  const breathEnv = ctx.createGain();
  breathEnv.gain.setValueAtTime(0.0001, now);
  breathEnv.gain.linearRampToValueAtTime(0.72, now + 0.08);
  breathEnv.gain.setValueAtTime(0.68, now + Math.max(0.2, durationSec - 0.14));
  breathEnv.gain.linearRampToValueAtTime(0.0001, now + durationSec);

  noise.connect(filter);
  carrier.connect(carrierGain);
  carrierGain.connect(filter);
  filter.connect(amGain);
  amGain.connect(breathEnv);
  breathEnv.connect(master);

  noise.start(now);
  carrier.start(now);
  lfo.start(now);
  noise.stop(now + durationSec + 0.03);
  carrier.stop(now + durationSec + 0.03);
  lfo.stop(now + durationSec + 0.03);
  nodes.push(noise, carrier, lfo);
  return durationSec + 0.05;
}

// 2. PERRITO: "guau" corto (2 pulsos graves con filtro + ruido) + jadeo alegre
function scheduleDogBark(ctx: AudioContext, now: number, master: GainNode, nodes: NodeCollector): number {
  const barks = [
    { at: 0, startF: 330, peakF: 410, endF: 150, dur: 0.11 },
    { at: 0.15, startF: 370, peakF: 450, endF: 165, dur: 0.12 },
  ];
  for (const b of barks) {
    const t = now + b.at;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(b.startF, t);
    osc.frequency.exponentialRampToValueAtTime(b.peakF, t + 0.028);
    osc.frequency.exponentialRampToValueAtTime(b.endF, t + b.dur);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(300, t + b.dur);
    filter.Q.setValueAtTime(1.8, t);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.76, t + 0.018);
    env.gain.linearRampToValueAtTime(0.0001, t + b.dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(master);
    osc.start(t);
    osc.stop(t + b.dur + 0.02);
    nodes.push(osc);

    playFilteredNoiseBurst(ctx, master, nodes, t, b.dur * 0.85, 'bandpass', 900, 420, 1.5, 0.28);
  }
  playFilteredNoiseBurst(ctx, master, nodes, now + 0.31, 0.065, 'bandpass', 1500, 1100, 2.2, 0.18);
  playFilteredNoiseBurst(ctx, master, nodes, now + 0.4, 0.065, 'bandpass', 1650, 1200, 2.2, 0.16);
  return 0.5;
}

// 3. PUERQUITO: "oink" nasal doble (sawtooth filtrado 180->120 Hz)
function schedulePigOink(ctx: AudioContext, now: number, master: GainNode, nodes: NodeCollector): number {
  const oinks = [
    { at: 0, dur: 0.13 },
    { at: 0.17, dur: 0.15 },
  ];
  for (const o of oinks) {
    const t = now + o.at;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(155, t + o.dur * 0.45);
    osc.frequency.exponentialRampToValueAtTime(120, t + o.dur);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, t);
    filter.frequency.exponentialRampToValueAtTime(760, t + o.dur * 0.4);
    filter.frequency.exponentialRampToValueAtTime(340, t + o.dur);
    filter.Q.setValueAtTime(4.2, t);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.75, t + 0.025);
    env.gain.linearRampToValueAtTime(0.0001, t + o.dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(master);
    osc.start(t);
    osc.stop(t + o.dur + 0.02);
    nodes.push(osc);
  }
  return 0.36;
}

// 4. GALLITO: "kikiriki" (4 notas ascendentes + vibrato largo) y variante corta "cloc-cloc"
function scheduleRoosterCrow(
  ctx: AudioContext,
  now: number,
  master: GainNode,
  nodes: NodeCollector,
  shortCluck = false
): number {
  if (shortCluck) {
    const clucks = [
      { at: 0, f1: 420, f2: 260, dur: 0.07 },
      { at: 0.11, f1: 460, f2: 280, dur: 0.075 },
    ];
    for (const c of clucks) {
      const t = now + c.at;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const env = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(c.f1, t);
      osc.frequency.exponentialRampToValueAtTime(c.f2, t + c.dur);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(780, t);
      filter.Q.setValueAtTime(2.5, t);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.7, t + 0.015);
      env.gain.linearRampToValueAtTime(0.0001, t + c.dur);
      osc.connect(filter);
      filter.connect(env);
      env.connect(master);
      osc.start(t);
      osc.stop(t + c.dur + 0.02);
      nodes.push(osc);
    }
    return 0.24;
  }

  const notes = [
    { at: 0, f1: 680, f2: 800, dur: 0.09, vib: false },
    { at: 0.1, f1: 820, f2: 960, dur: 0.09, vib: false },
    { at: 0.2, f1: 980, f2: 1120, dur: 0.09, vib: false },
    { at: 0.3, f1: 1180, f2: 1320, dur: 0.11, vib: false },
    { at: 0.42, f1: 1280, f2: 920, dur: 0.42, vib: true },
  ];
  for (const n of notes) {
    const t = now + n.at;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(n.f1, t);
    osc.frequency.exponentialRampToValueAtTime(n.f2, t + n.dur);

    if (n.vib) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(8.5, t);
      lfoGain.gain.setValueAtTime(34, t);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + n.dur + 0.02);
      nodes.push(lfo);
    }

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, t);
    filter.Q.setValueAtTime(2.6, t);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.68, t + 0.022);
    env.gain.linearRampToValueAtTime(0.0001, t + n.dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(master);
    osc.start(t);
    osc.stop(t + n.dur + 0.02);
    nodes.push(osc);
  }
  return 0.88;
}

// 5. CASTOR: chillido suave de roedor + "toc-toc" de cola plana
function scheduleBeaverKnock(ctx: AudioContext, now: number, master: GainNode, nodes: NodeCollector): number {
  const squeak = ctx.createOscillator();
  const sEnv = ctx.createGain();
  squeak.type = 'sine';
  squeak.frequency.setValueAtTime(1180, now);
  squeak.frequency.exponentialRampToValueAtTime(1680, now + 0.055);
  squeak.frequency.exponentialRampToValueAtTime(1260, now + 0.11);
  sEnv.gain.setValueAtTime(0.0001, now);
  sEnv.gain.linearRampToValueAtTime(0.45, now + 0.02);
  sEnv.gain.linearRampToValueAtTime(0.0001, now + 0.12);
  squeak.connect(sEnv);
  sEnv.connect(master);
  squeak.start(now);
  squeak.stop(now + 0.13);
  nodes.push(squeak);

  for (const at of [0.16, 0.28]) {
    const t = now + at;
    const thud = ctx.createOscillator();
    const tEnv = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(215, t);
    thud.frequency.exponentialRampToValueAtTime(82, t + 0.08);
    tEnv.gain.setValueAtTime(0.0001, t);
    tEnv.gain.linearRampToValueAtTime(0.75, t + 0.012);
    tEnv.gain.linearRampToValueAtTime(0.0001, t + 0.09);
    thud.connect(tEnv);
    tEnv.connect(master);
    thud.start(t);
    thud.stop(t + 0.1);
    nodes.push(thud);
    playFilteredNoiseBurst(ctx, master, nodes, t, 0.055, 'lowpass', 620, 180, 1.2, 0.28);
  }
  return 0.42;
}

// 6. BÚHO: "uuu-uuu" grave (senoidal 300->250 Hz, 2 pulsos)
function scheduleOwlHoot(ctx: AudioContext, now: number, master: GainNode, nodes: NodeCollector): number {
  const hoots = [
    { at: 0, dur: 0.19 },
    { at: 0.25, dur: 0.32 },
  ];
  for (const h of hoots) {
    const t = now + h.at;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, t);
    osc.frequency.exponentialRampToValueAtTime(250, t + h.dur);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.74, t + 0.04);
    env.gain.setValueAtTime(0.68, t + h.dur * 0.65);
    env.gain.linearRampToValueAtTime(0.0001, t + h.dur);

    osc.connect(env);
    env.connect(master);
    osc.start(t);
    osc.stop(t + h.dur + 0.02);
    nodes.push(osc);
  }
  return 0.62;
}

// 7. OSO: gruñido amigable grave ("grrr" 90-140 Hz con ruido filtrado)
function scheduleBearGrowl(ctx: AudioContext, now: number, master: GainNode, nodes: NodeCollector): number {
  const osc = ctx.createOscillator();
  const sub = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const lfoDepth = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();

  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(118, now);
  osc.frequency.exponentialRampToValueAtTime(140, now + 0.14);
  osc.frequency.exponentialRampToValueAtTime(92, now + 0.48);

  sub.type = 'triangle';
  sub.frequency.setValueAtTime(90, now);
  sub.frequency.exponentialRampToValueAtTime(76, now + 0.48);

  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(21, now);
  lfoDepth.gain.setValueAtTime(12, now);
  lfo.connect(lfoDepth);
  lfoDepth.connect(osc.frequency);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(340, now);
  filter.Q.setValueAtTime(2.0, now);

  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(0.72, now + 0.05);
  env.gain.setValueAtTime(0.66, now + 0.34);
  env.gain.linearRampToValueAtTime(0.0001, now + 0.5);

  osc.connect(filter);
  sub.connect(filter);
  filter.connect(env);
  env.connect(master);

  osc.start(now);
  sub.start(now);
  lfo.start(now);
  osc.stop(now + 0.52);
  sub.stop(now + 0.52);
  lfo.stop(now + 0.52);
  nodes.push(osc, sub, lfo);

  playFilteredNoiseBurst(ctx, master, nodes, now + 0.03, 0.42, 'lowpass', 360, 190, 1.5, 0.25);
  return 0.55;
}

// 8. PEREZOSO: bostezo lento o "iiih" suave agudo, muy despacio
function scheduleSlothSound(ctx: AudioContext, now: number, master: GainNode, nodes: NodeCollector): number {
  playFilteredNoiseBurst(ctx, master, nodes, now, 0.38, 'bandpass', 540, 320, 2.2, 0.19);
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(460, now + 0.14);
  osc.frequency.exponentialRampToValueAtTime(760, now + 0.44);
  osc.frequency.exponentialRampToValueAtTime(610, now + 0.82);

  env.gain.setValueAtTime(0.0001, now + 0.14);
  env.gain.linearRampToValueAtTime(0.52, now + 0.28);
  env.gain.setValueAtTime(0.46, now + 0.6);
  env.gain.linearRampToValueAtTime(0.0001, now + 0.85);

  osc.connect(env);
  env.connect(master);
  osc.start(now + 0.14);
  osc.stop(now + 0.88);
  nodes.push(osc);
  return 0.92;
}

// 9. CONEJITA: chillidito agudo corto + olfateo diminuto
function scheduleBunnySound(ctx: AudioContext, now: number, master: GainNode, nodes: NodeCollector): number {
  const squeak = ctx.createOscillator();
  const env = ctx.createGain();
  squeak.type = 'sine';
  squeak.frequency.setValueAtTime(1240, now);
  squeak.frequency.exponentialRampToValueAtTime(1880, now + 0.06);
  squeak.frequency.exponentialRampToValueAtTime(1420, now + 0.12);

  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(0.58, now + 0.02);
  env.gain.linearRampToValueAtTime(0.0001, now + 0.13);

  squeak.connect(env);
  env.connect(master);
  squeak.start(now);
  squeak.stop(now + 0.14);
  nodes.push(squeak);

  playFilteredNoiseBurst(ctx, master, nodes, now + 0.16, 0.055, 'highpass', 2400, 3200, 1.4, 0.18);
  playFilteredNoiseBurst(ctx, master, nodes, now + 0.24, 0.055, 'highpass', 2600, 3400, 1.4, 0.16);
  return 0.34;
}

// 10. ZORRO: "yip-yip" agudo y rápido, 2 veces
function scheduleFoxYip(ctx: AudioContext, now: number, master: GainNode, nodes: NodeCollector): number {
  const yips = [
    { at: 0, dur: 0.11 },
    { at: 0.15, dur: 0.12 },
  ];
  for (const y of yips) {
    const t = now + y.at;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(680, t);
    osc.frequency.exponentialRampToValueAtTime(1420, t + 0.045);
    osc.frequency.exponentialRampToValueAtTime(840, t + y.dur);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1350, t);
    filter.Q.setValueAtTime(2.0, t);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.74, t + 0.018);
    env.gain.linearRampToValueAtTime(0.0001, t + y.dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(master);
    osc.start(t);
    osc.stop(t + y.dur + 0.02);
    nodes.push(osc);
  }
  return 0.32;
}

// 11. LOBO: aullido corto (200->600->350 Hz con vibrato, ~1.45 s)
function scheduleWolfHowl(ctx: AudioContext, now: number, master: GainNode, nodes: NodeCollector): number {
  const dur = 1.45;
  const osc = ctx.createOscillator();
  const harm = ctx.createOscillator();
  const harmGain = ctx.createGain();
  const vib = ctx.createOscillator();
  const vibGain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();

  osc.type = 'triangle';
  harm.type = 'sine';

  osc.frequency.setValueAtTime(200, now);
  osc.frequency.exponentialRampToValueAtTime(600, now + 0.48);
  osc.frequency.exponentialRampToValueAtTime(560, now + 0.88);
  osc.frequency.exponentialRampToValueAtTime(350, now + dur);

  harm.frequency.setValueAtTime(400, now);
  harm.frequency.exponentialRampToValueAtTime(1200, now + 0.48);
  harm.frequency.exponentialRampToValueAtTime(700, now + dur);
  harmGain.gain.setValueAtTime(0.22, now);

  vib.type = 'sine';
  vib.frequency.setValueAtTime(5.4, now);
  vibGain.gain.setValueAtTime(16, now);
  vib.connect(vibGain);
  vibGain.connect(osc.frequency);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1250, now);
  filter.Q.setValueAtTime(1.6, now);

  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(0.72, now + 0.16);
  env.gain.setValueAtTime(0.68, now + 1.05);
  env.gain.linearRampToValueAtTime(0.0001, now + dur);

  osc.connect(filter);
  harm.connect(harmGain);
  harmGain.connect(filter);
  filter.connect(env);
  env.connect(master);

  osc.start(now);
  harm.start(now);
  vib.start(now);
  osc.stop(now + dur + 0.03);
  harm.stop(now + dur + 0.03);
  vib.stop(now + dur + 0.03);
  nodes.push(osc, harm, vib);
  return dur + 0.05;
}

// 12. ROBOT (todos los modos): "bip-bop" electrónico (ondas cuadradas), "bip" ascendente al saludar, "bzzt" suave al cambiar modo
function scheduleRobotBipBop(
  ctx: AudioContext,
  now: number,
  master: GainNode,
  nodes: NodeCollector,
  kind: AssistantSoundKind
): number {
  if (kind === 'mode') {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(780, now);
    filter.Q.setValueAtTime(3.0, now);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.5, now + 0.025);
    env.gain.linearRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(filter);
    filter.connect(env);
    env.connect(master);
    osc.start(now);
    osc.stop(now + 0.18);
    nodes.push(osc);
    return 0.2;
  }

  const notes =
    kind === 'greeting'
      ? [
          { at: 0, f: 520, dur: 0.08 },
          { at: 0.09, f: 780, dur: 0.09 },
          { at: 0.19, f: 1080, dur: 0.11 },
        ]
      : kind === 'celebrate'
        ? [
            { at: 0, f: 587, dur: 0.08 },
            { at: 0.09, f: 880, dur: 0.08 },
            { at: 0.18, f: 1175, dur: 0.13 },
          ]
        : [
            { at: 0, f: 660, dur: 0.085 },
            { at: 0.1, f: 940, dur: 0.1 },
          ];

  for (const n of notes) {
    const t = now + n.at;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(n.f, t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2100, t);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.5, t + 0.02);
    env.gain.linearRampToValueAtTime(0.0001, t + n.dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(master);
    osc.start(t);
    osc.stop(t + n.dur + 0.02);
    nodes.push(osc);
  }
  return 0.35;
}

// 13. CHANGUITO: "uh-uh-ah-ah" juguetón
function scheduleMonkeyChatter(ctx: AudioContext, now: number, master: GainNode, nodes: NodeCollector): number {
  const bursts = [
    { at: 0, f1: 420, f2: 590, dur: 0.075 },
    { at: 0.095, f1: 460, f2: 640, dur: 0.075 },
    { at: 0.195, f1: 680, f2: 960, dur: 0.085 },
    { at: 0.3, f1: 720, f2: 1020, dur: 0.095 },
  ];
  for (const b of bursts) {
    const t = now + b.at;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(b.f1, t);
    osc.frequency.exponentialRampToValueAtTime(b.f2, t + b.dur * 0.65);
    osc.frequency.exponentialRampToValueAtTime(b.f1 * 0.9, t + b.dur);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150, t);
    filter.Q.setValueAtTime(2.4, t);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.7, t + 0.018);
    env.gain.linearRampToValueAtTime(0.0001, t + b.dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(master);
    osc.start(t);
    osc.stop(t + b.dur + 0.02);
    nodes.push(osc);
  }
  return 0.44;
}

function scheduleSoundForAvatar(
  ctx: AudioContext,
  avatarId: AssistantAvatarId,
  kind: AssistantSoundKind,
  master: GainNode,
  nodes: NodeCollector
): number {
  const now = ctx.currentTime + 0.006;

  if (avatarId === 'robot') {
    return scheduleRobotBipBop(ctx, now, master, nodes, kind);
  }

  switch (avatarId) {
    case 'gatito':
      if (kind === 'purr' || kind === 'longpress') {
        return scheduleCatPurr(ctx, now, master, nodes, kind === 'purr' ? 2.6 : 1.5);
      }
      return scheduleCatMeow(ctx, now, master, nodes);
    case 'perrito':
      return scheduleDogBark(ctx, now, master, nodes);
    case 'puerquito':
      return schedulePigOink(ctx, now, master, nodes);
    case 'gallito': {
      const useShort = kind === 'drop' || (kind === 'tap' && gallitoAltCounter++ % 3 === 2);
      return scheduleRoosterCrow(ctx, now, master, nodes, useShort);
    }
    case 'castor':
      return scheduleBeaverKnock(ctx, now, master, nodes);
    case 'buho':
      return scheduleOwlHoot(ctx, now, master, nodes);
    case 'oso':
      return scheduleBearGrowl(ctx, now, master, nodes);
    case 'perezoso':
      return scheduleSlothSound(ctx, now, master, nodes);
    case 'conejita':
      return scheduleBunnySound(ctx, now, master, nodes);
    case 'zorro':
      return scheduleFoxYip(ctx, now, master, nodes);
    case 'lobo':
      return scheduleWolfHowl(ctx, now, master, nodes);
    case 'changuito':
      return scheduleMonkeyChatter(ctx, now, master, nodes);
    default:
      return scheduleRobotBipBop(ctx, now, master, nodes, kind);
  }
}

export function playAssistantSound(
  avatarId: AssistantAvatarId,
  kind: AssistantSoundKind = 'tap',
  enabled: boolean = loadAvatarSoundEnabled()
): boolean {
  if (!enabled) return false;
  const ctx = ensureAudioContext();
  if (!ctx) return false;

  stopCurrentAssistantSound();

  const startPlayback = () => {
    try {
      stopCurrentAssistantSound();
      const now = ctx.currentTime;
      const master = ctx.createGain();
      const peakGain =
        kind === 'drop'
          ? ASSISTANT_AUDIO_GAIN_DROP
          : kind === 'celebrate'
            ? ASSISTANT_AUDIO_GAIN_CELEBRATE
            : kind === 'longpress' || kind === 'purr'
              ? ASSISTANT_AUDIO_GAIN_LONGPRESS
              : ASSISTANT_AUDIO_GAIN_TAP;

      const nodes: NodeCollector = [];
      const dur = scheduleSoundForAvatar(ctx, avatarId, kind, master, nodes);

      master.gain.setValueAtTime(0.0001, now);
      master.gain.linearRampToValueAtTime(peakGain, now + ASSISTANT_AUDIO_FADE_SEC);
      master.gain.setValueAtTime(
        peakGain,
        Math.max(now + ASSISTANT_AUDIO_FADE_SEC, now + dur - ASSISTANT_AUDIO_FADE_SEC)
      );
      master.gain.linearRampToValueAtTime(0.0001, now + dur + 0.01);
      master.connect(ctx.destination);

      const session: ActiveSoundSession = {
        master,
        ctx,
        stopNodes: nodes,
        cleanupTimer:
          typeof window !== 'undefined'
            ? window.setTimeout(() => {
                if (activeSoundSession === session) {
                  activeSoundSession = null;
                }
              }, Math.ceil((dur + 0.08) * 1000))
            : null,
      };
      activeSoundSession = session;
    } catch {
      // ignore synthesis errors
    }
  };

  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(() => {
        primeSilentMobileAudio(ctx);
        startPlayback();
      })
      .catch(() => {
        // ignore autoplay restrictions
      });
    return true;
  }

  primeSilentMobileAudio(ctx);
  startPlayback();
  return true;
}
