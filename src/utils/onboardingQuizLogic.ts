export const ONBOARDING_QUIZ_STORAGE_KEY = 'alumpro_quiz_done';

export type OnboardingQuizPainId = 'retazos' | 'libreta' | 'precio';

export interface OnboardingQuizOption {
  id: OnboardingQuizPainId;
  label: string;
  subtitle: string;
  solutionTitle: string;
  solutionBody: string;
  highlightBadge: string;
}

export const ONBOARDING_QUIZ_STEP1_TITLE =
  '¿Qué te hace perder más tiempo o dinero hoy en tu taller?';

export const ONBOARDING_QUIZ_SKIP_LABEL = 'Saltar directo a la app';

export const ONBOARDING_QUIZ_STEP3_SUMMARY =
  'Diagnóstico listo · Listo para ahorrar material y tiempo desde tu primera ventana';

export const ONBOARDING_QUIZ_STEP3_CTA = 'Entrar y activar mi prueba PRO gratis';

export const ONBOARDING_QUIZ_OPTIONS: readonly OnboardingQuizOption[] = [
  {
    id: 'retazos',
    label: 'Desperdiciar retazos de barras de 6.10 m',
    subtitle: 'Cortes sueltos y sobrantes que se acumulan en el taller',
    solutionTitle: 'Ahorra aluminio en cada barra de 6.10 m',
    solutionBody:
      'El Optimizador 6.10 m acomoda tus cortes automáticamente para que compres solo los tramos exactos.',
    highlightBadge: 'Optimizador 6.10 m + Sobrantes',
  },
  {
    id: 'libreta',
    label: 'Tardar horas cotizando en libreta',
    subtitle: 'Cuentas manuales y presupuestos tardados para el cliente',
    solutionTitle: 'Presupuestos profesionales en minutos',
    solutionBody:
      'Cotiza ventanas y puertas en menos de 2 minutos y manda el PDF con el logo de tu taller.',
    highlightBadge: 'Cotizador Rápido + PDF con tu Logo',
  },
  {
    id: 'precio',
    label: 'Cobrar muy barato por no calcular bien',
    subtitle: 'Fugas de utilidad por precios desactualizados de perfiles o vidrio',
    solutionTitle: 'Protege tu ganancia en cada proyecto',
    solutionBody:
      'Mete tus precios reales de proveedor y deja que el Semáforo de Margen cuide tu ganancia.',
    highlightBadge: 'Semáforo de Margen + Lista Real',
  },
] as const;

export function getOnboardingQuizOption(
  painId: OnboardingQuizPainId | null
): OnboardingQuizOption {
  return (
    ONBOARDING_QUIZ_OPTIONS.find((opt) => opt.id === painId) ||
    ONBOARDING_QUIZ_OPTIONS[0]
  );
}

export function loadOnboardingQuizDone(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(ONBOARDING_QUIZ_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveOnboardingQuizDone(done = true): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (done) {
      window.localStorage.setItem(ONBOARDING_QUIZ_STORAGE_KEY, 'true');
    } else {
      window.localStorage.removeItem(ONBOARDING_QUIZ_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors in restricted environments
  }
}

export interface ShouldShowOnboardingQuizParams {
  quizDone: boolean;
  proActive: boolean;
  isVitalicio: boolean;
  hasRegisteredAccount: boolean;
  hasFirebaseUser: boolean;
  isAdminFlow: boolean;
  hasBlockingOverlay: boolean;
  search?: string;
}

/**
 * Determines whether the 3-step welcome onboarding quiz should be displayed.
 * Never shows once completed/skipped, nor for users with an existing account,
 * active PRO/Vitalicio license, admin entry flow, or `?autostart=1` automation flag.
 */
export function shouldShowOnboardingQuiz(
  params: ShouldShowOnboardingQuizParams
): boolean {
  if (params.quizDone) return false;
  if (params.proActive) return false;
  if (params.isVitalicio) return false;
  if (params.hasRegisteredAccount) return false;
  if (params.hasFirebaseUser) return false;
  if (params.isAdminFlow) return false;
  if (params.hasBlockingOverlay) return false;

  if (params.search) {
    try {
      const qs = new URLSearchParams(params.search);
      if (qs.get('autostart') === '1') return false;
      if (qs.has('Admin') || qs.has('admin')) return false;
    } catch {
      // ignore malformed query string
    }
  }

  return true;
}
