import React, { useEffect, useMemo, useState } from 'react';
import { AppSkin, AppSkinVariant } from '../utils/storageHelpers';
import type { RobotPoseMode } from '../utils/assistantGuideLogic';

export type AssistantAvatarId =
  | 'robot'
  | 'gatito'
  | 'perrito'
  | 'puerquito'
  | 'gallito'
  | 'castor'
  | 'buho'
  | 'oso'
  | 'perezoso'
  | 'conejita'
  | 'zorro'
  | 'lobo'
  | 'changuito';

export type AssistantAvatarMood =
  | 'idle'
  | 'dragging'
  | 'bouncing'
  | 'happy'
  | 'celebrating';

export const AVATAR_STORAGE_KEY = 'aluminero-avatar';
export const AVATAR_VISIBLE_KEY = 'aluminero-avatar-visible';
export const AVATAR_POS_KEY = 'aluminero-avatar-pos';
export const AVATAR_EVENT_NAME = 'aluminero-avatar';
export const AVATAR_VISIBLE_EVENT_NAME = 'aluminero-avatar-visible';
export const ROBOT_VARIANT_STORAGE_KEY = 'aluminero-robot-variant';
export const ROBOT_VARIANT_EVENT_NAME = 'aluminero-robot-variant';

export type RobotVariantChoice = RobotPoseMode;

export interface RobotVariantMeta {
  id: RobotVariantChoice;
  label: string;
  shortLabel: string;
  tagline: string;
}

export const ROBOT_VARIANT_OPTIONS: RobotVariantMeta[] = [
  {
    id: 'classic',
    label: 'Alumi-Bot',
    shortLabel: 'Alumi-Bot',
    tagline: 'Asistente 3D oficial',
  },
];

export const AVATAR_IMAGE_PATHS: Record<AssistantAvatarId, string> = {
  robot: '/avatars/robot.png',
  castor: '/avatars/castor.png',
  buho: '/avatars/buho.png',
  gatito: '/avatars/gatito.png',
  perrito: '/avatars/perrito.png',
  puerquito: '/avatars/puerquito.png',
  gallito: '/avatars/gallito.png',
  oso: '/avatars/oso.png',
  perezoso: '/avatars/perezoso.png',
  conejita: '/avatars/conejita.png',
  zorro: '/avatars/zorro.png',
  lobo: '/avatars/lobo.png',
  changuito: '/avatars/changuito.png',
};

export interface AssistantCharacterMeta {
  id: AssistantAvatarId;
  label: string;
  tagline: string;
  gestureText: string;
  imageSrc: string;
}

export const ASSISTANT_CHARACTERS: AssistantCharacterMeta[] = [
  {
    id: 'robot',
    label: 'Alumi-Bot',
    tagline: 'Asistente 3D oficial',
    gestureText: '¡Bip-bop! Láser calibrado al milímetro.',
    imageSrc: AVATAR_IMAGE_PATHS.robot,
  },
  {
    id: 'castor',
    label: 'Castor Ingeniero',
    tagline: 'Casco y flexómetro',
    gestureText: '¡Casco puesto y flexómetro listo!',
    imageSrc: AVATAR_IMAGE_PATHS.castor,
  },
  {
    id: 'buho',
    label: 'Búho Ingeniero',
    tagline: 'Lentes y escuadra',
    gestureText: 'Escuadra exacta a 90° verificada.',
    imageSrc: AVATAR_IMAGE_PATHS.buho,
  },
  {
    id: 'gatito',
    label: 'Gatito',
    tagline: 'Ágil y curioso',
    gestureText: '¡Miau! Ojo fino para cada medida.',
    imageSrc: AVATAR_IMAGE_PATHS.gatito,
  },
  {
    id: 'perrito',
    label: 'Perrito',
    tagline: 'Compañero fiel',
    gestureText: '¡Guau! Listo para ayudarte en taller.',
    imageSrc: AVATAR_IMAGE_PATHS.perrito,
  },
  {
    id: 'puerquito',
    label: 'Puerquito',
    tagline: 'Ahorrador PRO',
    gestureText: '¡Oink! Cuidando tu margen y sobrantes.',
    imageSrc: AVATAR_IMAGE_PATHS.puerquito,
  },
  {
    id: 'gallito',
    label: 'Gallito',
    tagline: 'Madrugador de obra',
    gestureText: '¡Quiquiriquí! A cotizar temprano.',
    imageSrc: AVATAR_IMAGE_PATHS.gallito,
  },
  {
    id: 'oso',
    label: 'Oso Constructor',
    tagline: 'Fuerza en estructura',
    gestureText: '¡Grrr! Perfil pesado bien nivelado.',
    imageSrc: AVATAR_IMAGE_PATHS.oso,
  },
  {
    id: 'perezoso',
    label: 'Perezoso Lentes',
    tagline: 'Cero errores de medida',
    gestureText: 'Despacito pero exacto al milímetro.',
    imageSrc: AVATAR_IMAGE_PATHS.perezoso,
  },
  {
    id: 'conejita',
    label: 'Conejita Ágil',
    tagline: 'Cotizaciones al instante',
    gestureText: '¡Listo en un salto! Medidas verificadas.',
    imageSrc: AVATAR_IMAGE_PATHS.conejita,
  },
  {
    id: 'zorro',
    label: 'Zorro Astuto',
    tagline: 'Optimizador 6.10 m',
    gestureText: '¡Cero desperdicio en tus tramos!',
    imageSrc: AVATAR_IMAGE_PATHS.zorro,
  },
  {
    id: 'lobo',
    label: 'Lobo Instalador',
    tagline: 'Maestro de montaje',
    gestureText: '¡Auuu! Taladro y escuadra listos.',
    imageSrc: AVATAR_IMAGE_PATHS.lobo,
  },
  {
    id: 'changuito',
    label: 'Changuito Chalán',
    tagline: 'Ayudante estrella',
    gestureText: '¡Uh-ah! Tornillos y mazo listos, patrón.',
    imageSrc: AVATAR_IMAGE_PATHS.changuito,
  },
];

export function loadSelectedAvatar(): AssistantAvatarId {
  try {
    const raw = window.localStorage.getItem(AVATAR_STORAGE_KEY);
    if (raw && ASSISTANT_CHARACTERS.some((c) => c.id === raw)) {
      return raw as AssistantAvatarId;
    }
  } catch {
    // ignore
  }
  return 'robot';
}

export function saveSelectedAvatar(id: AssistantAvatarId): void {
  try {
    window.localStorage.setItem(AVATAR_STORAGE_KEY, id);
    window.dispatchEvent(new CustomEvent(AVATAR_EVENT_NAME, { detail: id }));
  } catch {
    // ignore
  }
}

export function loadSelectedRobotVariant(): RobotVariantChoice {
  return 'classic';
}

export function saveSelectedRobotVariant(_variant: RobotVariantChoice): void {
  try {
    window.localStorage.setItem(ROBOT_VARIANT_STORAGE_KEY, 'classic');
    window.dispatchEvent(new CustomEvent(ROBOT_VARIANT_EVENT_NAME, { detail: 'classic' }));
  } catch {
    // ignore
  }
}

export function loadAvatarVisible(): boolean {
  try {
    const raw = window.localStorage.getItem(AVATAR_VISIBLE_KEY);
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // ignore
  }
  return true;
}

export function saveAvatarVisible(visible: boolean): void {
  try {
    window.localStorage.setItem(AVATAR_VISIBLE_KEY, visible ? '1' : '0');
    window.dispatchEvent(
      new CustomEvent(AVATAR_VISIBLE_EVENT_NAME, { detail: visible })
    );
  } catch {
    // ignore
  }
}

export function getSkinAccentHex(
  skin: AppSkin,
  skinVariant: AppSkinVariant
): string {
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

interface CharacterSvgProps {
  avatarId: AssistantAvatarId;
  size?: number;
  skin?: AppSkin;
  skinVariant?: AppSkinVariant;
  santaHat?: boolean;
  gestureActive?: boolean;
  laserFlash?: boolean;
  robotPose?: RobotVariantChoice;
  mood?: AssistantAvatarMood;
  purring?: boolean;
  tapReacting?: boolean;
  gazeOffset?: { x: number; y: number };
  withHalo?: boolean;
  animated?: boolean;
}

interface EyeMaskBox {
  left: number; // %
  top: number; // %
  width: number; // %
  height: number; // %
  rotateDeg?: number;
}

export interface CharacterLayerRigConfig {
  headOrigin: string;
  earsOrigin: string;
  tailOrigin: string;
  tailTipOrigin: string;
  armOrigin: string;
  headClip: string;
  earsClip: string;
  tailBaseClip: string;
  tailTipClip: string;
  armClip: string;
  tailAngleDeg: number; // ±12–25°
  eyelidGradient: string;
  eyelidBorder: string;
  eyes: [EyeMaskBox, EyeMaskBox];
}

export const CHARACTER_LAYER_RIGS: Record<
  Exclude<AssistantAvatarId, 'robot'>,
  CharacterLayerRigConfig
> = {
  gatito: {
    headOrigin: '50% 48%',
    earsOrigin: '50% 24%',
    tailOrigin: '68% 72%',
    tailTipOrigin: '80% 56%',
    armOrigin: '30% 62%',
    headClip: 'inset(12% 20% 48% 20% round 28%)',
    earsClip: 'polygon(22% 8%, 78% 8%, 72% 28%, 28% 28%)',
    tailBaseClip: 'polygon(64% 58%, 94% 48%, 96% 84%, 64% 82%)',
    tailTipClip: 'polygon(74% 38%, 100% 34%, 100% 64%, 74% 64%)',
    armClip: 'polygon(14% 48%, 40% 48%, 40% 78%, 14% 78%)',
    tailAngleDeg: 19,
    eyelidGradient: 'linear-gradient(180deg, #f3a65d 0%, #d97a34 72%, #8c4516 100%)',
    eyelidBorder: '#6e320e',
    eyes: [
      { left: 37.5, top: 34.5, width: 9.5, height: 8.5, rotateDeg: -4 },
      { left: 53.5, top: 34.5, width: 9.5, height: 8.5, rotateDeg: 4 },
    ],
  },
  perrito: {
    headOrigin: '50% 48%',
    earsOrigin: '50% 26%',
    tailOrigin: '70% 70%',
    tailTipOrigin: '82% 56%',
    armOrigin: '28% 60%',
    headClip: 'inset(12% 18% 48% 18% round 28%)',
    earsClip: 'polygon(14% 16%, 86% 16%, 86% 42%, 14% 42%)',
    tailBaseClip: 'polygon(66% 56%, 96% 46%, 98% 82%, 66% 80%)',
    tailTipClip: 'polygon(76% 40%, 100% 36%, 100% 62%, 76% 62%)',
    armClip: 'polygon(14% 48%, 38% 48%, 38% 78%, 14% 78%)',
    tailAngleDeg: 24,
    eyelidGradient: 'linear-gradient(180deg, #e5b882 0%, #c68d53 75%, #7c4f27 100%)',
    eyelidBorder: '#5f3a1a',
    eyes: [
      { left: 38, top: 35, width: 9, height: 8, rotateDeg: -3 },
      { left: 53, top: 35, width: 9, height: 8, rotateDeg: 3 },
    ],
  },
  puerquito: {
    headOrigin: '50% 50%',
    earsOrigin: '50% 24%',
    tailOrigin: '70% 72%',
    tailTipOrigin: '80% 64%',
    armOrigin: '28% 62%',
    headClip: 'inset(14% 20% 46% 20% round 28%)',
    earsClip: 'polygon(22% 10%, 78% 10%, 76% 29%, 24% 29%)',
    tailBaseClip: 'polygon(68% 62%, 95% 58%, 95% 84%, 68% 84%)',
    tailTipClip: 'polygon(76% 54%, 98% 54%, 98% 74%, 76% 74%)',
    armClip: 'polygon(16% 50%, 40% 50%, 40% 80%, 16% 80%)',
    tailAngleDeg: 16,
    eyelidGradient: 'linear-gradient(180deg, #f8b4c4 0%, #e58ca3 75%, #b55b74 100%)',
    eyelidBorder: '#8c3f56',
    eyes: [
      { left: 38.5, top: 35.5, width: 8.5, height: 7.5, rotateDeg: -2 },
      { left: 53.5, top: 35.5, width: 8.5, height: 7.5, rotateDeg: 2 },
    ],
  },
  gallito: {
    headOrigin: '50% 46%',
    earsOrigin: '50% 18%',
    tailOrigin: '70% 64%',
    tailTipOrigin: '84% 46%',
    armOrigin: '26% 58%',
    headClip: 'inset(10% 22% 50% 22% round 26%)',
    earsClip: 'polygon(30% 4%, 70% 4%, 68% 24%, 32% 24%)',
    tailBaseClip: 'polygon(64% 44%, 98% 36%, 98% 78%, 64% 78%)',
    tailTipClip: 'polygon(74% 30%, 100% 28%, 100% 58%, 74% 58%)',
    armClip: 'polygon(14% 48%, 38% 48%, 38% 76%, 14% 76%)',
    tailAngleDeg: 18,
    eyelidGradient: 'linear-gradient(180deg, #f8fafc 0%, #e2e8f0 74%, #94a3b8 100%)',
    eyelidBorder: '#64748b',
    eyes: [
      { left: 38.5, top: 33.5, width: 8.5, height: 8, rotateDeg: -2 },
      { left: 53, top: 33.5, width: 8.5, height: 8, rotateDeg: 2 },
    ],
  },
  castor: {
    headOrigin: '50% 48%',
    earsOrigin: '50% 24%',
    tailOrigin: '66% 74%',
    tailTipOrigin: '82% 72%',
    armOrigin: '28% 60%',
    headClip: 'inset(10% 20% 48% 20% round 26%)',
    earsClip: 'polygon(24% 12%, 76% 12%, 74% 30%, 26% 30%)',
    tailBaseClip: 'polygon(64% 62%, 98% 58%, 98% 90%, 64% 88%)',
    tailTipClip: 'polygon(76% 60%, 100% 58%, 100% 86%, 76% 86%)',
    armClip: 'polygon(14% 48%, 40% 48%, 40% 78%, 14% 78%)',
    tailAngleDeg: 14,
    eyelidGradient: 'linear-gradient(180deg, #a86b3e 0%, #7d4924 74%, #4f2c14 100%)',
    eyelidBorder: '#3c1f0d',
    eyes: [
      { left: 38, top: 35.5, width: 8.8, height: 8, rotateDeg: -2 },
      { left: 53.2, top: 35.5, width: 8.8, height: 8, rotateDeg: 2 },
    ],
  },
  buho: {
    headOrigin: '50% 46%',
    earsOrigin: '50% 20%',
    tailOrigin: '66% 74%',
    tailTipOrigin: '78% 78%',
    armOrigin: '26% 58%',
    headClip: 'inset(12% 20% 48% 20% round 28%)',
    earsClip: 'polygon(22% 8%, 78% 8%, 74% 26%, 26% 26%)',
    tailBaseClip: 'polygon(62% 66%, 92% 64%, 92% 90%, 62% 90%)',
    tailTipClip: 'polygon(70% 72%, 96% 70%, 96% 94%, 70% 94%)',
    armClip: 'polygon(14% 48%, 38% 48%, 38% 78%, 14% 78%)',
    tailAngleDeg: 12,
    eyelidGradient: 'linear-gradient(180deg, #c79a6b 0%, #996d43 74%, #614123 100%)',
    eyelidBorder: '#472d16',
    eyes: [
      { left: 36.5, top: 34, width: 10.5, height: 9.5, rotateDeg: 0 },
      { left: 53, top: 34, width: 10.5, height: 9.5, rotateDeg: 0 },
    ],
  },
  oso: {
    headOrigin: '50% 48%',
    earsOrigin: '50% 22%',
    tailOrigin: '68% 74%',
    tailTipOrigin: '78% 72%',
    armOrigin: '26% 58%',
    headClip: 'inset(10% 18% 48% 18% round 28%)',
    earsClip: 'polygon(20% 10%, 80% 10%, 78% 28%, 22% 28%)',
    tailBaseClip: 'polygon(66% 64%, 92% 62%, 92% 86%, 66% 86%)',
    tailTipClip: 'polygon(74% 64%, 96% 62%, 96% 82%, 74% 82%)',
    armClip: 'polygon(12% 46%, 38% 46%, 38% 78%, 12% 78%)',
    tailAngleDeg: 12,
    eyelidGradient: 'linear-gradient(180deg, #9a6642 0%, #6f4528 74%, #452815 100%)',
    eyelidBorder: '#331c0d',
    eyes: [
      { left: 38.5, top: 35, width: 8.5, height: 7.8, rotateDeg: -2 },
      { left: 53, top: 35, width: 8.5, height: 7.8, rotateDeg: 2 },
    ],
  },
  perezoso: {
    headOrigin: '50% 48%',
    earsOrigin: '50% 26%',
    tailOrigin: '68% 74%',
    tailTipOrigin: '78% 74%',
    armOrigin: '26% 60%',
    headClip: 'inset(12% 18% 48% 18% round 28%)',
    earsClip: 'polygon(20% 18%, 80% 18%, 80% 34%, 20% 34%)',
    tailBaseClip: 'polygon(66% 66%, 92% 64%, 92% 88%, 66% 88%)',
    tailTipClip: 'polygon(74% 66%, 96% 64%, 96% 84%, 74% 84%)',
    armClip: 'polygon(14% 48%, 38% 48%, 38% 78%, 14% 78%)',
    tailAngleDeg: 12,
    eyelidGradient: 'linear-gradient(180deg, #bca78f 0%, #8d765d 75%, #5c4936 100%)',
    eyelidBorder: '#433425',
    eyes: [
      { left: 37, top: 35, width: 9.8, height: 8.4, rotateDeg: -2 },
      { left: 53.2, top: 35, width: 9.8, height: 8.4, rotateDeg: 2 },
    ],
  },
  conejita: {
    headOrigin: '50% 50%',
    earsOrigin: '50% 28%',
    tailOrigin: '70% 72%',
    tailTipOrigin: '80% 68%',
    armOrigin: '28% 62%',
    headClip: 'inset(20% 20% 44% 20% round 26%)',
    earsClip: 'polygon(24% 2%, 76% 2%, 72% 30%, 28% 30%)',
    tailBaseClip: 'polygon(66% 64%, 94% 60%, 94% 86%, 66% 86%)',
    tailTipClip: 'polygon(74% 62%, 98% 60%, 98% 82%, 74% 82%)',
    armClip: 'polygon(16% 50%, 40% 50%, 40% 80%, 16% 80%)',
    tailAngleDeg: 15,
    eyelidGradient: 'linear-gradient(180deg, #f3ece4 0%, #d8cbbd 74%, #a89582 100%)',
    eyelidBorder: '#827160',
    eyes: [
      { left: 38, top: 38, width: 9, height: 8.4, rotateDeg: -2 },
      { left: 53, top: 38, width: 9, height: 8.4, rotateDeg: 2 },
    ],
  },
  zorro: {
    headOrigin: '50% 48%',
    earsOrigin: '50% 22%',
    tailOrigin: '66% 72%',
    tailTipOrigin: '84% 56%',
    armOrigin: '26% 60%',
    headClip: 'inset(12% 18% 48% 18% round 26%)',
    earsClip: 'polygon(18% 6%, 82% 6%, 76% 28%, 24% 28%)',
    tailBaseClip: 'polygon(62% 52%, 98% 42%, 98% 86%, 62% 84%)',
    tailTipClip: 'polygon(74% 38%, 100% 34%, 100% 68%, 74% 68%)',
    armClip: 'polygon(14% 48%, 38% 48%, 38% 78%, 14% 78%)',
    tailAngleDeg: 22,
    eyelidGradient: 'linear-gradient(180deg, #ea7d35 0%, #c45618 75%, #7a3109 100%)',
    eyelidBorder: '#5e2406',
    eyes: [
      { left: 37.5, top: 34.5, width: 9.2, height: 8, rotateDeg: -5 },
      { left: 53.3, top: 34.5, width: 9.2, height: 8, rotateDeg: 5 },
    ],
  },
  lobo: {
    headOrigin: '50% 48%',
    earsOrigin: '50% 22%',
    tailOrigin: '66% 72%',
    tailTipOrigin: '84% 58%',
    armOrigin: '26% 60%',
    headClip: 'inset(10% 18% 48% 18% round 26%)',
    earsClip: 'polygon(20% 6%, 80% 6%, 74% 28%, 26% 28%)',
    tailBaseClip: 'polygon(64% 54%, 98% 46%, 98% 86%, 64% 84%)',
    tailTipClip: 'polygon(74% 40%, 100% 36%, 100% 68%, 74% 68%)',
    armClip: 'polygon(14% 48%, 38% 48%, 38% 78%, 14% 78%)',
    tailAngleDeg: 20,
    eyelidGradient: 'linear-gradient(180deg, #9aa5b4 0%, #647082 75%, #374151 100%)',
    eyelidBorder: '#1f2937',
    eyes: [
      { left: 37.5, top: 34.5, width: 9.2, height: 8, rotateDeg: -4 },
      { left: 53.3, top: 34.5, width: 9.2, height: 8, rotateDeg: 4 },
    ],
  },
  changuito: {
    headOrigin: '50% 48%',
    earsOrigin: '50% 34%',
    tailOrigin: '68% 72%',
    tailTipOrigin: '84% 52%',
    armOrigin: '26% 60%',
    headClip: 'inset(12% 18% 48% 18% round 26%)',
    earsClip: 'polygon(12% 24%, 88% 24%, 88% 44%, 12% 44%)',
    tailBaseClip: 'polygon(64% 52%, 98% 42%, 98% 86%, 64% 84%)',
    tailTipClip: 'polygon(74% 34%, 100% 30%, 100% 64%, 74% 64%)',
    armClip: 'polygon(14% 48%, 38% 48%, 38% 78%, 14% 78%)',
    tailAngleDeg: 23,
    eyelidGradient: 'linear-gradient(180deg, #d7a67d 0%, #a97349 75%, #694124 100%)',
    eyelidBorder: '#4d2d16',
    eyes: [
      { left: 38, top: 34.5, width: 9, height: 8.2, rotateDeg: -2 },
      { left: 53, top: 34.5, width: 9, height: 8.2, rotateDeg: 2 },
    ],
  },
};

function useNaturalBlink(
  animated: boolean,
  avatarId: AssistantAvatarId
): { blinking: boolean; blinkMs: number } {
  const [state, setState] = useState<{ blinking: boolean; blinkMs: number }>({
    blinking: false,
    blinkMs: 140,
  });

  useEffect(() => {
    if (!animated || typeof window === 'undefined') {
      setState((prev) => (prev.blinking ? { ...prev, blinking: false } : prev));
      return;
    }
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setState((prev) => (prev.blinking ? { ...prev, blinking: false } : prev));
      return;
    }

    let cancelled = false;
    let mainTimer: number | null = null;
    let endTimer: number | null = null;
    let doubleTimer: number | null = null;
    let doubleEndTimer: number | null = null;

    const scheduleNext = () => {
      if (cancelled) return;
      // Intervalos aleatorios naturales 2–6 s (más pausado para perezoso)
      const minMs = avatarId === 'perezoso' ? 3200 : 2000;
      const maxMs = avatarId === 'perezoso' ? 6000 : 5800;
      const delay = minMs + Math.round(Math.random() * (maxMs - minMs));
      const blinkDurationMs = 120 + Math.round(Math.random() * 40); // 120–160 ms
      mainTimer = window.setTimeout(() => {
        if (cancelled) return;
        setState({ blinking: true, blinkMs: blinkDurationMs });
        endTimer = window.setTimeout(() => {
          if (cancelled) return;
          setState({ blinking: false, blinkMs: blinkDurationMs });
          // Parpadeo doble ocasional (~24%)
          if (Math.random() < 0.24) {
            const secondDur = 120 + Math.round(Math.random() * 35);
            doubleTimer = window.setTimeout(() => {
              if (cancelled) return;
              setState({ blinking: true, blinkMs: secondDur });
              doubleEndTimer = window.setTimeout(() => {
                if (cancelled) return;
                setState({ blinking: false, blinkMs: secondDur });
                scheduleNext();
              }, secondDur);
            }, 115 + Math.round(Math.random() * 55));
          } else {
            scheduleNext();
          }
        }, blinkDurationMs);
      }, delay);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      if (mainTimer !== null) window.clearTimeout(mainTimer);
      if (endTimer !== null) window.clearTimeout(endTimer);
      if (doubleTimer !== null) window.clearTimeout(doubleTimer);
      if (doubleEndTimer !== null) window.clearTimeout(doubleEndTimer);
    };
  }, [animated, avatarId]);

  return state;
}

export const AssistantCharacterSvg: React.FC<CharacterSvgProps> = ({
  avatarId,
  size = 92,
  skin = 'basica',
  skinVariant = 'default',
  santaHat = false,
  gestureActive = false,
  mood = 'idle',
  purring = false,
  tapReacting = false,
  gazeOffset,
  animated = true,
}) => {
  const meta = ASSISTANT_CHARACTERS.find((c) => c.id === avatarId) || ASSISTANT_CHARACTERS[0];
  const accent = getSkinAccentHex(skin, skinVariant);
  const effectiveMood: AssistantAvatarMood =
    gestureActive && mood === 'idle' ? 'happy' : mood;
  const isRobot = avatarId === 'robot';
  const showToolSparkle =
    effectiveMood === 'happy' || effectiveMood === 'celebrating' || gestureActive;

  const { blinking: isBlinking, blinkMs } = useNaturalBlink(animated && !isRobot, avatarId);
  const isExcited =
    effectiveMood === 'happy' || effectiveMood === 'celebrating' || gestureActive;
  const isCompactPreview = size <= 44;

  // Tiempos asíncronos aleatorios por instancia para que NINGUNA capa esté sincronizada
  const layerTimings = useMemo(() => {
    const tailDur = +(1.8 + Math.random() * 1.4).toFixed(2); // 1.8–3.2 s
    const bodyDur = +(avatarId === 'perezoso' ? 4.4 + Math.random() * 1.0 : 2.7 + Math.random() * 1.3).toFixed(2);
    const headDur = +(3.1 + Math.random() * 1.6).toFixed(2);
    const earDur = +(3.4 + Math.random() * 2.4).toFixed(2);
    const armDur = +(2.5 + Math.random() * 1.4).toFixed(2);
    const headDelay = +(-(0.25 + Math.random() * 0.9)).toFixed(2);
    const tailTipDelay = +(0.14 + Math.random() * 0.1).toFixed(2);
    const earDelay = +(-(0.4 + Math.random() * 1.8)).toFixed(2);
    return { tailDur, bodyDur, headDur, earDur, armDur, headDelay, tailTipDelay, earDelay };
  }, [avatarId]);

  const nonRobotId: Exclude<AssistantAvatarId, 'robot'> = isRobot ? 'gatito' : avatarId;
  const imageSrc = isRobot ? AVATAR_IMAGE_PATHS.robot : AVATAR_IMAGE_PATHS[nonRobotId];
  const rig = CHARACTER_LAYER_RIGS[nonRobotId];

  const gxPx = Math.max(-2.6, Math.min(2.6, (gazeOffset?.x ?? 0) * 2.4));
  const gyPx = Math.max(-1.8, Math.min(1.8, (gazeOffset?.y ?? 0) * 1.6));

  const rimGlow = isCompactPreview
    ? 'drop-shadow(0 3px 5px rgba(0,0,0,0.42))'
    : 'drop-shadow(0 8px 12px rgba(0,0,0,0.48)) drop-shadow(0 0 6px rgba(56,189,248,0.22))';

  const rigCssVars = {
    '--rig-body-dur': `${layerTimings.bodyDur}s`,
    '--rig-head-dur': `${layerTimings.headDur}s`,
    '--rig-head-delay': `${layerTimings.headDelay}s`,
    '--rig-ear-dur': `${layerTimings.earDur}s`,
    '--rig-ear-delay': `${layerTimings.earDelay}s`,
    '--rig-tail-dur': `${layerTimings.tailDur}s`,
    '--rig-tail-tip-delay': `${layerTimings.tailTipDelay}s`,
    '--rig-tail-angle': `${rig.tailAngleDeg}deg`,
    '--rig-tail-angle-neg': `${-Math.round(rig.tailAngleDeg * 0.85)}deg`,
    '--rig-tail-tip-angle': `${Math.min(25, rig.tailAngleDeg + 4)}deg`,
    '--rig-tail-tip-angle-neg': `${-Math.min(25, Math.round(rig.tailAngleDeg * 0.95) + 3)}deg`,
    '--rig-arm-dur': `${layerTimings.armDur}s`,
    '--rig-gaze-x': `${gxPx.toFixed(2)}px`,
    '--rig-gaze-y': `${gyPx.toFixed(2)}px`,
  } as React.CSSProperties;

  return (
    <span
      data-avatar-svg={avatarId}
      data-avatar-src={imageSrc}
      data-avatar-mood={effectiveMood}
      data-purring={purring ? 'true' : undefined}
      data-natural-blink={isBlinking ? 'true' : 'false'}
      data-tap-reacting={tapReacting ? 'true' : 'false'}
      data-rig-animated={animated ? 'true' : 'false'}
      className={`relative ${size === 92 ? 'w-[92px] h-[92px]' : ''} overflow-visible inline-flex items-center justify-center bg-transparent select-none pointer-events-none`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        background: 'transparent',
        border: 'none',
        boxShadow: 'none',
      }}
      aria-hidden="true"
    >
      {isRobot ? (
        <span
          className={`relative w-full h-full inline-flex items-center justify-center overflow-visible ${
            tapReacting ? 'assistant-rig-tap-bounce' : ''
          }`}
        >
          {!isCompactPreview && (
            <span
              data-character-shadow="ground"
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
            className={`relative z-[1] w-full h-full inline-flex items-center justify-center overflow-visible ${
              animated ? 'assistant-body-breathe' : ''
            }`}
          >
            <img
              src={AVATAR_IMAGE_PATHS.robot}
              alt="Personaje asistente Alumi-Bot 3D"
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
        </span>
      ) : (
        <span
          data-character-rig={nonRobotId}
          className={`relative w-full h-full inline-flex items-center justify-center overflow-visible ${
            animated ? '' : 'assistant-rig-paused'
          } ${tapReacting ? 'assistant-rig-tap-bounce' : ''}`}
          style={rigCssVars}
        >
          {/* Sombra elíptica suave de contacto en el piso */}
          <span
            data-character-shadow="ground"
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

          {/* Capa raíz del personaje: respiración (scaleY 1->1.015), cambio de peso y flotar 1-2 px */}
          <span
            data-character-layer="body"
            className={`relative z-[1] w-full h-full inline-flex items-center justify-center overflow-visible ${
              animated
                ? purring
                  ? 'assistant-purring'
                  : isExcited
                    ? 'assistant-animal-wave'
                    : 'assistant-rig-body'
                : 'assistant-paused'
            }`}
          >
            {/* Imagen base original (cuerpo intacto sin redibujar) */}
            <img
              src={imageSrc}
              alt={`Personaje asistente ${meta.label}`}
              width={size}
              height={size}
              draggable={false}
              decoding="async"
              className="w-full h-full bg-transparent object-contain scale-[1.45] select-none pointer-events-none"
              style={{
                background: 'transparent',
                filter: rimGlow,
              }}
            />

            {/* Capas independientes con clip-path desde la misma imagen original (activas en vistas > 44 px o animadas) */}
            {!isCompactPreview && (
              <>
                {/* Cola — Base con curva cubic-bezier aleatoria (1.8–3.2 s) */}
                <span
                  data-character-layer="tail-base"
                  className={`pointer-events-none absolute inset-0 inline-flex items-center justify-center overflow-visible ${
                    animated ? 'assistant-rig-tail-base' : 'assistant-paused'
                  }`}
                  style={{
                    transformOrigin: rig.tailOrigin,
                    clipPath: rig.tailBaseClip,
                  }}
                >
                  <img
                    src={imageSrc}
                    alt=""
                    width={size}
                    height={size}
                    draggable={false}
                    decoding="async"
                    className="w-full h-full bg-transparent object-contain scale-[1.45] select-none pointer-events-none"
                  />
                </span>

                {/* Cola — Punta con retraso progresivo respecto a la base */}
                <span
                  data-character-layer="tail-tip"
                  className={`pointer-events-none absolute inset-0 inline-flex items-center justify-center overflow-visible ${
                    animated ? 'assistant-rig-tail-tip' : 'assistant-paused'
                  }`}
                  style={{
                    transformOrigin: rig.tailTipOrigin,
                    clipPath: rig.tailTipClip,
                  }}
                >
                  <img
                    src={imageSrc}
                    alt=""
                    width={size}
                    height={size}
                    draggable={false}
                    decoding="async"
                    className="w-full h-full bg-transparent object-contain scale-[1.45] select-none pointer-events-none"
                  />
                </span>

                {/* Cabeza — Inclinación/giro 2–4° con desfase respecto al cuerpo + desplazamiento sutil de mirada */}
                <span
                  data-character-layer="head"
                  className={`pointer-events-none absolute inset-0 inline-flex items-center justify-center overflow-visible ${
                    animated ? 'assistant-rig-head' : 'assistant-paused'
                  }`}
                  style={{
                    transformOrigin: rig.headOrigin,
                    clipPath: rig.headClip,
                  }}
                >
                  <img
                    src={imageSrc}
                    alt=""
                    width={size}
                    height={size}
                    draggable={false}
                    decoding="async"
                    className="w-full h-full bg-transparent object-contain scale-[1.45] select-none pointer-events-none"
                    style={{
                      transform: `translate3d(var(--rig-gaze-x, 0px), var(--rig-gaze-y, 0px), 0)`,
                      transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                  />
                </span>

                {/* Orejas — Movimiento ocasional independiente */}
                <span
                  data-character-layer="ears"
                  className={`pointer-events-none absolute inset-0 inline-flex items-center justify-center overflow-visible ${
                    animated ? 'assistant-rig-ears' : 'assistant-paused'
                  }`}
                  style={{
                    transformOrigin: rig.earsOrigin,
                    clipPath: rig.earsClip,
                  }}
                >
                  <img
                    src={imageSrc}
                    alt=""
                    width={size}
                    height={size}
                    draggable={false}
                    decoding="async"
                    className="w-full h-full bg-transparent object-contain scale-[1.45] select-none pointer-events-none"
                  />
                </span>

                {/* Brazo / Herramienta — Oscilación independiente y leve levantamiento al tocar */}
                <span
                  data-character-layer="tool-arm"
                  className={`pointer-events-none absolute inset-0 inline-flex items-center justify-center overflow-visible ${
                    tapReacting
                      ? 'assistant-rig-arm-lift'
                      : animated
                        ? 'assistant-rig-arm'
                        : 'assistant-paused'
                  }`}
                  style={{
                    transformOrigin: rig.armOrigin,
                    clipPath: rig.armClip,
                  }}
                >
                  <img
                    src={imageSrc}
                    alt=""
                    width={size}
                    height={size}
                    draggable={false}
                    decoding="async"
                    className="w-full h-full bg-transparent object-contain scale-[1.45] select-none pointer-events-none"
                  />
                </span>

                {/* Párpados con color y degradado del pelaje/plumaje del personaje (parpadeo 120–160 ms cada 2–6 s) */}
                <span
                  data-character-layer="eyelids"
                  className="pointer-events-none absolute inset-0 z-[2]"
                  style={{
                    transform: `translate3d(var(--rig-gaze-x, 0px), var(--rig-gaze-y, 0px), 0)`,
                    transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  {rig.eyes.map((eye, idx) => (
                    <span
                      key={idx}
                      data-eyelid-index={idx}
                      className="pointer-events-none absolute rounded-full"
                      style={{
                        left: `${eye.left}%`,
                        top: `${eye.top}%`,
                        width: `${eye.width}%`,
                        height: `${eye.height}%`,
                        background: rig.eyelidGradient,
                        borderBottom: `1.5px solid ${rig.eyelidBorder}`,
                        boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.22)',
                        transformOrigin: 'top center',
                        opacity: isBlinking ? 0.96 : 0,
                        transform: `rotate(${eye.rotateDeg ?? 0}deg) scaleY(${isBlinking ? 1 : 0.08})`,
                        transition: `transform ${Math.round(blinkMs * 0.45)}ms cubic-bezier(0.4, 0, 0.2, 1), opacity ${Math.round(blinkMs * 0.35)}ms ease-out`,
                      }}
                    />
                  ))}
                </span>
              </>
            )}
          </span>
        </span>
      )}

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
          <path
            d="M14 16 L16.2 10 L18.4 16 L24 18 L18.4 20 L16.2 26 L14 20 L8.5 18 Z"
            fill="#fde047"
          />
          <path
            d="M64 14 L65.8 9 L67.6 14 L72.5 15.8 L67.6 17.6 L65.8 22.5 L64 17.6 L59 15.8 Z"
            fill="#7dd3fc"
          />
          <circle cx="66" cy="56" r="2.6" fill={accent} />
          <circle cx="13" cy="54" r="2.2" fill="#fbbf24" />
        </svg>
      )}
    </span>
  );
};
