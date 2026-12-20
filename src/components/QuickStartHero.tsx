import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  LayoutGrid,
  Ruler,
  Scissors,
  SlidersHorizontal,
} from 'lucide-react';
import { EASY_MODE_CARDS } from '../utils/homeModeLogic';
import {
  formatFreeQuotesIndicator,
  QUICK_EXAMPLE_BUTTON_LABEL,
} from '../utils/freeQuoteLimitLogic';

interface QuickStartHeroProps {
  onStartQuote: () => void;
  onOpenCortes: () => void;
  onOpenInventario: () => void;
  onSwitchToFullMode: () => void;
  showFreeQuotesIndicator?: boolean;
  freeQuotesUsed?: number;
  showQuickExampleButton?: boolean;
  onOpenQuickExample?: () => void;
}

export const QuickStartHero: React.FC<QuickStartHeroProps> = ({
  onStartQuote,
  onOpenCortes,
  onOpenInventario,
  onSwitchToFullMode,
  showFreeQuotesIndicator = false,
  freeQuotesUsed = 0,
  showQuickExampleButton = false,
  onOpenQuickExample,
}) => {
  const [howItWorksOpen, setHowItWorksOpen] = useState(false);

  return (
    <div
      id="menu-easy-mode-view"
      data-menu-layout-mode="quick-start-hero"
      className="flex flex-col items-center w-full pb-20 sm:pb-8"
    >
      {/* Above the fold: únicamente título + botón principal grande azul de alto contraste */}
      <div
        id="quick-start-hero"
        className="w-full min-h-[54vh] sm:min-h-[58vh] flex flex-col items-center justify-center text-center px-3 py-10 sm:py-14"
      >
        <h1
          id="quick-start-hero-title"
          className="m-0 max-w-[18ch] text-[clamp(2rem,6.5vw,3.1rem)] font-black tracking-[-0.03em] leading-[1.08] text-[#0B2545] dark:text-white [text-wrap:balance]"
        >
          Cotiza tu ventana en 1 minuto
        </h1>

        <button
          type="button"
          id="btn-quick-start-cotizar"
          onClick={onStartQuote}
          className="mt-7 w-full max-w-[360px] min-h-[60px] px-7 py-4 rounded-2xl bg-[#1D4ED8] hover:bg-[#1E40AF] active:scale-[0.985] text-white font-black text-[18px] sm:text-[19px] tracking-[-0.01em] shadow-[0_14px_32px_rgba(29,78,216,0.34)] border-0 cursor-pointer inline-flex items-center justify-center gap-2.5 transition-all"
        >
          <span>Cotizar ahora gratis</span>
          <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
        </button>
      </div>

      {/* Sección plegable discreta debajo del pliegue: Ver cómo funciona */}
      <div className="w-full max-w-[600px] mt-4 pt-4 border-t border-slate-200/80 dark:border-slate-700/60 flex flex-col items-center">
        <button
          type="button"
          id="btn-quick-start-how-it-works"
          aria-expanded={howItWorksOpen}
          aria-controls="quick-start-how-it-works-panel"
          onClick={() => setHowItWorksOpen((prev) => !prev)}
          className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[13px] font-bold cursor-pointer inline-flex items-center gap-2 transition-colors"
        >
          <span>Ver cómo funciona</span>
          {howItWorksOpen ? (
            <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
        </button>

        {howItWorksOpen && (
          <div
            id="quick-start-how-it-works-panel"
            className="w-full mt-4 flex flex-col gap-3"
          >
            {(showFreeQuotesIndicator || (showQuickExampleButton && onOpenQuickExample)) && (
              <div className="flex flex-wrap items-center justify-center gap-2 pb-1">
                {showFreeQuotesIndicator && (
                  <div
                    id="home-free-quotes-indicator"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-300/80 dark:border-slate-600/80 bg-white/85 dark:bg-slate-900/75 text-slate-700 dark:text-slate-200 text-[11.5px] font-bold"
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        freeQuotesUsed >= 3 ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{formatFreeQuotesIndicator(freeQuotesUsed)}</span>
                  </div>
                )}
                {showQuickExampleButton && onOpenQuickExample && (
                  <button
                    type="button"
                    id="btn-home-quick-example"
                    onClick={onOpenQuickExample}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-sky-400/70 dark:border-sky-400/50 bg-sky-50/95 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-900/75 text-sky-900 dark:text-sky-100 text-[12px] font-extrabold cursor-pointer transition-all active:scale-[0.98]"
                  >
                    {QUICK_EXAMPLE_BUTTON_LABEL}
                  </button>
                )}
              </div>
            )}

            {/* Tarjetas de 3 pasos (Básico) */}
            <div className="flex flex-col gap-3">
              {EASY_MODE_CARDS.map((card) => {
                const handleCardAction = () => {
                  if (card.id === 'cotizar') {
                    onStartQuote();
                  } else if (card.id === 'cortes') {
                    onOpenCortes();
                  } else {
                    onOpenInventario();
                  }
                };

                const solidSurfaceClass =
                  card.id === 'cotizar'
                    ? 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
                    : card.id === 'cortes'
                      ? 'bg-[#047857] hover:bg-[#065F46]'
                      : 'bg-[#B45309] hover:bg-[#92400E]';

                return (
                  <button
                    key={card.id}
                    type="button"
                    id={`btn-easy-card-${card.id}`}
                    data-solid-color={
                      card.id === 'cotizar'
                        ? '#1D4ED8'
                        : card.id === 'cortes'
                          ? '#047857'
                          : '#B45309'
                    }
                    onClick={handleCardAction}
                    className={`${solidSurfaceClass} group w-full rounded-[20px] border-0 p-4 sm:p-5 text-left text-white shadow-md cursor-pointer transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.985] flex items-center justify-between gap-3.5`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/18 text-white flex items-center justify-center shrink-0">
                        {card.id === 'cotizar' ? (
                          <Ruler className="w-6 h-6 sm:w-7 sm:h-7 text-white" aria-hidden="true" />
                        ) : card.id === 'cortes' ? (
                          <Scissors className="w-6 h-6 sm:w-7 sm:h-7 text-white" aria-hidden="true" />
                        ) : (
                          <SlidersHorizontal
                            className="w-6 h-6 sm:w-7 sm:h-7 text-white"
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <span className="block text-[16px] sm:text-[17.5px] font-extrabold text-white leading-tight tracking-[-0.015em]">
                          {card.stepNumber}. {card.title}
                        </span>
                        <span className="block text-[12.5px] sm:text-[13px] text-white/90 font-medium mt-1 leading-snug">
                          {card.description}
                        </span>
                      </div>
                    </div>

                    <ChevronRight
                      className="w-5 h-5 text-white/90 shrink-0 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Acceso discreto a modo Experto (debajo del pliegue) */}
        <div className="mt-4 pb-2 flex justify-center">
          <button
            type="button"
            id="btn-easy-switch-to-full"
            onClick={onSwitchToFullMode}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300/70 dark:border-slate-700/80 bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-600 dark:text-slate-300 text-[12px] font-bold cursor-pointer transition-colors"
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Ver menú completo (Experto)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
