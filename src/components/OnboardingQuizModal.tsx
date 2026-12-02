import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  FileText,
  Scissors,
  ShieldCheck,
  Sparkles,
  TrendingDown,
} from 'lucide-react';
import {
  getOnboardingQuizOption,
  ONBOARDING_QUIZ_OPTIONS,
  ONBOARDING_QUIZ_SKIP_LABEL,
  ONBOARDING_QUIZ_STEP1_TITLE,
  ONBOARDING_QUIZ_STEP3_CTA,
  ONBOARDING_QUIZ_STEP3_SUMMARY,
  OnboardingQuizPainId,
} from '../utils/onboardingQuizLogic';

interface OnboardingQuizModalProps {
  open: boolean;
  onSkip: () => void;
  onActivateFreeProTrial: (selectedPain: OnboardingQuizPainId) => void;
}

const PAIN_ICON_MAP: Record<
  OnboardingQuizPainId,
  {
    Icon: React.ComponentType<{ className?: string }>;
    iconBg: string;
    iconColor: string;
    borderHover: string;
  }
> = {
  retazos: {
    Icon: Scissors,
    iconBg: 'bg-amber-600',
    iconColor: 'text-white',
    borderHover: 'hover:border-amber-500 hover:bg-amber-50/70',
  },
  libreta: {
    Icon: FileText,
    iconBg: 'bg-blue-700',
    iconColor: 'text-white',
    borderHover: 'hover:border-blue-500 hover:bg-blue-50/70',
  },
  precio: {
    Icon: TrendingDown,
    iconBg: 'bg-emerald-600',
    iconColor: 'text-white',
    borderHover: 'hover:border-emerald-500 hover:bg-emerald-50/70',
  },
};

export const OnboardingQuizModal: React.FC<OnboardingQuizModalProps> = ({
  open,
  onSkip,
  onActivateFreeProTrial,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedPain, setSelectedPain] = useState<OnboardingQuizPainId>('retazos');

  useEffect(() => {
    if (!open) return;
    setStep(1);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const activeOption = getOnboardingQuizOption(selectedPain);
  const progressPct = step === 1 ? 34 : step === 2 ? 68 : 100;

  const handleSelectOption = (painId: OnboardingQuizPainId) => {
    setSelectedPain(painId);
    setStep(2);
  };

  return createPortal(
    <div
      id="modal-onboarding-quiz"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-quiz-heading"
      data-preserve-light="true"
      className="fixed inset-0 z-[10020] flex items-center justify-center p-3.5 sm:p-5 bg-slate-950/85 backdrop-blur-sm overflow-y-auto"
    >
      <div
        data-preserve-light="true"
        className="w-full max-w-[460px] my-auto rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-slate-900"
      >
        {/* Cabecera superior con progreso y botón discreto de salto */}
        <div className="px-5 pt-4 pb-3 bg-gradient-to-r from-[#0B2545] via-[#133C6D] to-[#0B2545] text-white">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-sky-200">
              <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              Paso {step} de 3
            </span>
            <button
              id="btn-onboarding-quiz-skip"
              type="button"
              onClick={onSkip}
              className="text-[11.5px] font-bold text-slate-200/90 hover:text-white underline underline-offset-2 px-1.5 py-0.5 rounded-lg transition-colors cursor-pointer"
            >
              {ONBOARDING_QUIZ_SKIP_LABEL}
            </button>
          </div>
          <div
            className="w-full h-2 rounded-full bg-white/15 overflow-hidden"
            role="progressbar"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Progreso del cuestionario: paso ${step} de 3`}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300 ease-out"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Cuerpo dinámico por paso */}
        <div className="p-5 sm:p-6">
          {step === 1 && (
            <div className="flex flex-col gap-4">
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 rounded-2xl bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0 overflow-hidden p-1">
                  <img
                    src="/avatars/robot.png"
                    alt="Asistente Robot de Aluminero Pro"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="block text-[11px] font-extrabold uppercase tracking-wider text-blue-700 mb-0.5">
                    Diagnóstico Rápido del Taller
                  </span>
                  <h2
                    id="onboarding-quiz-heading"
                    className="text-[18px] sm:text-[19px] font-black leading-snug text-slate-900"
                  >
                    {ONBOARDING_QUIZ_STEP1_TITLE}
                  </h2>
                </div>
              </div>

              <div className="flex flex-col gap-2.5" role="group" aria-label="Opciones de diagnóstico">
                {ONBOARDING_QUIZ_OPTIONS.map((option) => {
                  const visual = PAIN_ICON_MAP[option.id];
                  const IconComponent = visual.Icon;
                  return (
                    <button
                      key={option.id}
                      id={`btn-onboarding-option-${option.id}`}
                      type="button"
                      onClick={() => handleSelectOption(option.id)}
                      className={`group w-full text-left p-3.5 rounded-2xl border-2 border-slate-200 bg-white ${visual.borderHover} transition-all active:scale-[0.985] flex items-center gap-3.5 cursor-pointer shadow-xs`}
                    >
                      <span
                        className={`w-12 h-12 rounded-xl ${visual.iconBg} ${visual.iconColor} flex items-center justify-center shrink-0 transition-transform group-hover:scale-105`}
                      >
                        <IconComponent className="w-6 h-6" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <strong className="block text-[14px] sm:text-[14.5px] font-extrabold text-slate-900 leading-snug">
                          {option.label}
                        </strong>
                        <span className="block text-[11.5px] text-slate-600 mt-0.5 leading-snug">
                          {option.subtitle}
                        </span>
                      </span>
                      <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-slate-700 shrink-0" />
                    </button>
                  );
                })}
              </div>

              <p className="text-center text-[11.5px] text-slate-500">
                Toca la opción que mejor describe tu taller hoy (toma 15 segundos).
              </p>
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-4">
              <div className="rounded-2xl border border-sky-200 bg-gradient-to-b from-sky-50/90 to-white p-4 flex flex-col items-center text-center gap-3">
                <div className="relative w-24 h-24 rounded-full bg-gradient-to-br from-sky-100 via-white to-blue-100 border-2 border-sky-300 shadow-md flex items-center justify-center p-2">
                  <img
                    src="/avatars/robot.png"
                    alt="Robot del taller Aluminero Pro"
                    className="w-full h-full object-contain drop-shadow-sm"
                  />
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B2545] text-white text-[11px] font-extrabold shadow-xs">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  {activeOption.highlightBadge}
                </span>
                <h2
                  id="onboarding-quiz-heading"
                  className="text-[18px] font-black text-slate-900 leading-snug"
                >
                  {activeOption.solutionTitle}
                </h2>
                <p className="text-[14px] font-semibold text-slate-700 leading-relaxed max-w-[360px]">
                  {activeOption.solutionBody}
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-[12px] text-slate-600">
                <span className="font-bold text-slate-800">Tu prioridad elegida:</span>{' '}
                {activeOption.label}
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  id="btn-onboarding-quiz-back-1"
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-3.5 min-h-[46px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[13px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Cambiar
                </button>
                <button
                  id="btn-onboarding-quiz-next"
                  type="button"
                  onClick={() => setStep(3)}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-[14px] font-extrabold inline-flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer"
                >
                  Ver mi diagnóstico
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-4">
              <div className="rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-sky-50 p-4 text-center flex flex-col items-center gap-2.5">
                <div className="flex items-center justify-center gap-2">
                  <span className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                    <CheckCircle2 className="w-6 h-6" />
                  </span>
                  <img
                    src="/avatars/robot.png"
                    alt="Robot Aluminero Pro listo"
                    className="w-12 h-12 object-contain"
                  />
                </div>
                <h2
                  id="onboarding-quiz-heading"
                  className="text-[17.5px] sm:text-[18.5px] font-black text-slate-900 leading-snug"
                >
                  {ONBOARDING_QUIZ_STEP3_SUMMARY}
                </h2>
                <p className="text-[12.5px] font-medium text-slate-600 leading-relaxed">
                  Tu taller ya está configurado para resolver:{' '}
                  <strong className="text-slate-900">{activeOption.label}</strong>.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2 text-[12.5px]">
                <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <ShieldCheck className="w-4.5 h-4.5 text-emerald-600 shrink-0" />
                  <span className="font-semibold text-slate-700">
                    3 días de acceso <strong className="text-slate-900">PRO completo</strong> sin tarjeta ni cargos ocultos.
                  </span>
                </div>
                <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <Sparkles className="w-4.5 h-4.5 text-blue-600 shrink-0" />
                  <span className="font-semibold text-slate-700">
                    Incluye <strong className="text-slate-900">{activeOption.highlightBadge}</strong> desde el primer minuto.
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  id="btn-onboarding-quiz-activate"
                  type="button"
                  onClick={() => onActivateFreeProTrial(selectedPain)}
                  className="w-full min-h-[52px] px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-[14.5px] font-black shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 transition-all active:scale-[0.985] cursor-pointer"
                >
                  <Sparkles className="w-4.5 h-4.5 shrink-0" />
                  {ONBOARDING_QUIZ_STEP3_CTA}
                </button>
                <button
                  id="btn-onboarding-quiz-back-2"
                  type="button"
                  onClick={() => setStep(2)}
                  className="w-full py-2 text-[12px] font-bold text-slate-500 hover:text-slate-800 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Volver al paso anterior
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
