export type HomeViewMode = 'easy' | 'full';

export const HOME_MODE_STORAGE_KEY = 'alum_home_view_mode_v1';
export const EASY_WELCOME_DISMISSED_KEY = 'alum_easy_welcome_dismissed_v1';

export interface EasyModeCardSpec {
  id: 'cotizar' | 'cortes' | 'precios';
  stepNumber: 1 | 2 | 3;
  title: string;
  description: string;
  badge: string;
}

export const EASY_MODE_CARDS: readonly EasyModeCardSpec[] = [
  {
    id: 'cotizar',
    stepNumber: 1,
    title: 'Cotizar Ventana o Puerta',
    description: 'Mete medidas, elige línea y obtén el precio al instante',
    badge: 'Paso 1',
  },
  {
    id: 'cortes',
    stepNumber: 2,
    title: 'Cortes en Barras de 6.10 m',
    description: 'Mira cuántos tramos comprar y cómo cortar sin desperdiciar',
    badge: 'Paso 2',
  },
  {
    id: 'precios',
    stepNumber: 3,
    title: 'Ajustar Mis Precios',
    description: 'Pon lo que te cuestan tus perfiles y vidrios en tu ciudad',
    badge: 'Paso 3',
  },
] as const;

export function normalizeHomeMode(raw: unknown): HomeViewMode {
  if (raw === 'full') return 'full';
  return 'easy';
}

export function loadHomeMode(storage?: Pick<Storage, 'getItem'> | null): HomeViewMode {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return 'easy';
    const raw = store.getItem(HOME_MODE_STORAGE_KEY);
    if (raw === 'full' || raw === 'easy') return raw;
    return 'easy';
  } catch {
    return 'easy';
  }
}

export function saveHomeMode(
  mode: HomeViewMode,
  storage?: Pick<Storage, 'setItem'> | null
): HomeViewMode {
  const safeMode = normalizeHomeMode(mode);
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    store?.setItem(HOME_MODE_STORAGE_KEY, safeMode);
  } catch {
    // ignore storage errors
  }
  return safeMode;
}

export function isEasyWelcomeBannerDismissed(
  storage?: Pick<Storage, 'getItem'> | null
): boolean {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return false;
    return store.getItem(EASY_WELCOME_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissEasyWelcomeBanner(
  storage?: Pick<Storage, 'setItem'> | null
): boolean {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    store?.setItem(EASY_WELCOME_DISMISSED_KEY, '1');
  } catch {
    // ignore storage errors
  }
  return true;
}
