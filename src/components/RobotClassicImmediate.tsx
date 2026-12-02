import React from 'react';
import type { AppSkin, AppSkinVariant } from '../utils/storageHelpers';
import type { RobotPoseMode } from '../utils/assistantGuideLogic';
import type {
  AssistantAvatarId,
  AssistantAvatarMood,
  RobotVariantChoice,
} from './AssistantCharacters';

export const AVATAR_STORAGE_KEY = 'aluminero-avatar';
export const AVATAR_VISIBLE_KEY = 'aluminero-avatar-visible';
export const AVATAR_POS_KEY = 'aluminero-avatar-pos';
export const AVATAR_EVENT_NAME = 'aluminero-avatar';
export const AVATAR_VISIBLE_EVENT_NAME = 'aluminero-avatar-visible';
export const ROBOT_VARIANT_STORAGE_KEY = 'aluminero-robot-variant';
export const ROBOT_VARIANT_EVENT_NAME = 'aluminero-robot-variant';

export interface MinimalAssistantMeta {
  id: AssistantAvatarId;
  label: string;
  tagline: string;
  gestureText: string;
}

const MINIMAL_CHARACTER_META: Record<AssistantAvatarId, MinimalAssistantMeta> = {
  robot: {
    id: 'robot',
    label: 'Alumi-Bot',
    tagline: 'Asistente 3D oficial',
    gestureText: '¡Bip-bop! Láser calibrado al milímetro.',
  },
  castor: {
    id: 'castor',
    label: 'Castor Ingeniero',
    tagline: 'Casco y flexómetro',
    gestureText: '¡Casco puesto y flexómetro listo!',
  },
  buho: {
    id: 'buho',
    label: 'Búho Ingeniero',
    tagline: 'Lentes y escuadra',
    gestureText: 'Escuadra exacta a 90° verificada.',
  },
  gatito: {
    id: 'gatito',
    label: 'Gatito',
    tagline: 'Ágil y curioso',
    gestureText: '¡Miau! Ojo fino para cada medida.',
  },
  perrito: {
    id: 'perrito',
    label: 'Perrito',
    tagline: 'Compañero fiel',
    gestureText: '¡Guau! Listo para ayudarte en taller.',
  },
  puerquito: {
    id: 'puerquito',
    label: 'Puerquito',
    tagline: 'Ahorrador PRO',
    gestureText: '¡Oink! Cuidando tu margen y sobrantes.',
  },
  gallito: {
    id: 'gallito',
    label: 'Gallito',
    tagline: 'Madrugador de obra',
    gestureText: '¡Quiquiriquí! A cotizar temprano.',
  },
  oso: {
    id: 'oso',
    label: 'Oso Constructor',
    tagline: 'Fuerte y preciso',
    gestureText: '¡Casco firme y cortes seguros!',
  },
  perezoso: {
    id: 'perezoso',
    label: 'Perezoso',
    tagline: 'Sin prisas, cero errores',
    gestureText: 'Con calma salen los cortes exactos.',
  },
  conejita: {
    id: 'conejita',
    label: 'Conejita',
    tagline: 'Rápida y precisa',
    gestureText: '¡Cotización lista en un salto!',
  },
  zorro: {
    id: 'zorro',
    label: 'Zorro',
    tagline: 'Optimización astuta',
    gestureText: '¡Ahorrando cada centímetro de tramo!',
  },
  lobo: {
    id: 'lobo',
    label: 'Lobo',
    tagline: 'Líder de instalación',
    gestureText: '¡Auuu! Obra puntual y bien hecha.',
  },
  changuito: {
    id: 'changuito',
    label: 'Changuito',
    tagline: 'Ágil en obra',
    gestureText: '¡Uh-ah! Listo para tus medidas.',
  },
};

export const OFFICIAL_ROBOT_IMAGE_PATH = '/avatars/robot.png';

export const ROBOT_VARIANT_SHORT_LABELS: Record<RobotVariantChoice, string> = {
  classic: 'Alumi-Bot',
  waving: 'Alumi-Bot',
  technical: 'Alumi-Bot',
};

export function getMinimalAvatarMeta(id: AssistantAvatarId): MinimalAssistantMeta {
  return MINIMAL_CHARACTER_META[id] || MINIMAL_CHARACTER_META.robot;
}

export function loadSelectedAvatarFast(): AssistantAvatarId {
  try {
    const raw = window.localStorage.getItem(AVATAR_STORAGE_KEY);
    if (raw && raw in MINIMAL_CHARACTER_META) {
      return raw as AssistantAvatarId;
    }
  } catch {
    // ignore
  }
  return 'robot';
}

export function saveSelectedAvatarFast(id: AssistantAvatarId): void {
  try {
    window.localStorage.setItem(AVATAR_STORAGE_KEY, id);
    window.dispatchEvent(new CustomEvent(AVATAR_EVENT_NAME, { detail: id }));
  } catch {
    // ignore
  }
}

export function loadSelectedRobotVariantFast(): RobotVariantChoice {
  return 'classic';
}

export function saveSelectedRobotVariantFast(_variant: RobotVariantChoice): void {
  try {
    window.localStorage.setItem(ROBOT_VARIANT_STORAGE_KEY, 'classic');
    window.dispatchEvent(new CustomEvent(ROBOT_VARIANT_EVENT_NAME, { detail: 'classic' }));
  } catch {
    // ignore
  }
}

export function loadAvatarVisibleFast(): boolean {
  try {
    const raw = window.localStorage.getItem(AVATAR_VISIBLE_KEY);
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // ignore
  }
  return true;
}

function getSkinAccentHexFast(skin: AppSkin, skinVariant: AppSkinVariant): string {
  if (skin === 'navidena') return '#eab354';
  if (skin === 'ejecutiva') {
    if (skinVariant === 'naranja') return '#d96b27';
    if (skinVariant === 'verde') return '#2e8b57';
    if (skinVariant === 'negro_anodizado') return '#cbd5e1';
    return '#38bdf8';
  }
  if (skin === 'industrial') {
    if (skinVariant === 'dorada') return '#c59638';
    if (skinVariant === 'plateada') return '#94a3b8';
    if (skinVariant === 'bronce') return '#a46b3e';
    if (skinVariant === 'champagne') return '#cbb692';
    if (skinVariant === 'cristal_tintex') return '#14967f';
    return '#3d8b5e';
  }
  return '#38bdf8';
}

export interface RobotClassicImmediateProps {
  size?: number;
  skin?: AppSkin;
  skinVariant?: AppSkinVariant;
  santaHat?: boolean;
  gestureActive?: boolean;
  laserFlash?: boolean;
  robotPose?: RobotPoseMode;
  mood?: AssistantAvatarMood;
  gazeOffset?: { x: number; y: number };
  animated?: boolean;
}

/**
 * Render inmediato del único Robot oficial 3D azul de cuerpo completo (`/avatars/robot.png`)
 * sin cargar la galería ni los rigs de personajes adicionales durante el arranque.
 */
export const RobotClassicImmediate: React.FC<RobotClassicImmediateProps> = ({
  size = 92,
  skin = 'basica',
  skinVariant = 'default',
  santaHat = false,
  gestureActive = false,
  mood = 'idle',
  animated = true,
}) => {
  const accent = getSkinAccentHexFast(skin, skinVariant);
  const effectiveMood: AssistantAvatarMood =
    gestureActive && mood === 'idle' ? 'happy' : mood;
  const showToolSparkle =
    effectiveMood === 'happy' || effectiveMood === 'celebrating' || gestureActive;
  const isCompact = size <= 44;
  const rimGlow = isCompact
    ? 'drop-shadow(0 3px 5px rgba(0,0,0,0.42))'
    : 'drop-shadow(0 8px 12px rgba(0,0,0,0.48)) drop-shadow(0 0 6px rgba(56,189,248,0.22))';

  return (
    <span
      data-assistant-avatar="robot"
      data-avatar-src={OFFICIAL_ROBOT_IMAGE_PATH}
      data-assistant-mood={effectiveMood}
      className="relative inline-flex items-center justify-center select-none bg-transparent overflow-visible"
      style={{ width: size, height: size, background: 'transparent' }}
      aria-label="Alumi-Bot"
    >
      {!isCompact && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full ${
            animated ? 'assistant-shadow-breathe' : ''
          }`}
          style={{
            bottom: `${Math.max(1, Math.round(size * 0.03))}px`,
            width: `${Math.round(size * 0.62)}px`,
            height: `${Math.max(5, Math.round(size * 0.14))}px`,
            background:
              'radial-gradient(ellipse at center, rgba(2,6,23,0.68) 0%, rgba(15,23,42,0.28) 58%, rgba(15,23,42,0) 100%)',
          }}
        />
      )}

      <span
        className={`relative z-[1] inline-flex items-center justify-center bg-transparent overflow-visible ${
          animated ? 'assistant-body-breathe' : ''
        }`}
        style={{ width: size, height: size, background: 'transparent' }}
      >
        <img
          src={OFFICIAL_ROBOT_IMAGE_PATH}
          alt="Asistente Alumi-Bot 3D"
          width={size}
          height={size}
          draggable={false}
          decoding="async"
          className="w-full h-full bg-transparent object-contain scale-[1.06] select-none pointer-events-none"
          style={{
            background: 'transparent',
            filter: rimGlow,
          }}
        />
      </span>

      {santaHat && (
        <svg
          width={Math.round(size * 0.48)}
          height={Math.round(size * 0.36)}
          viewBox="0 0 40 30"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute -top-2 left-1/2 -translate-x-1/2 z-[3] pointer-events-none"
          style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.35))' }}
          aria-hidden="true"
        >
          <path d="M6 22 C10 6 24 4 33 13 L29 18 C22 14 14 16 11 22 Z" fill="#b91c1c" />
          <rect x="4" y="20" width="26" height="6" rx="3" fill="#f8fafc" />
          <circle cx="34" cy="14" r="4" fill="#f8fafc" />
        </svg>
      )}

      {showToolSparkle && (
        <svg
          width={size}
          height={size}
          viewBox="0 0 80 80"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute inset-0 z-[4] pointer-events-none assistant-sparkles"
          aria-hidden="true"
        >
          <path d="M14 16 L16.2 10 L18.4 16 L24 18 L18.4 20 L16.2 26 L14 20 L8.5 18 Z" fill="#fde047" />
          <path d="M64 14 L65.8 9 L67.6 14 L72.5 15.8 L67.6 17.6 L65.8 22.5 L64 17.6 L59 15.8 Z" fill="#7dd3fc" />
          <circle cx="66" cy="56" r="2.6" fill={accent} />
          <circle cx="13" cy="54" r="2.2" fill="#fbbf24" />
        </svg>
      )}
    </span>
  );
};

