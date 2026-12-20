import React from 'react';
import { createPortal } from 'react-dom';
import { Crown, MessageCircle, X } from 'lucide-react';
import { FREE_QUOTE_LIMIT_MODAL_COPY } from '../utils/freeQuoteLimitLogic';

const OFFICIAL_PRO_WHATSAPP_DIGITS = '525665310723';

interface Props {
  open: boolean;
  usedCount?: number;
  deviceId?: string;
  canActivateWelcome3Days?: boolean;
  onActivateWelcome3Days?: () => void;
  onWhatsappClick?: () => void;
  onClose: () => void;
  onOpenProPlans: () => void;
}

export const FreeQuoteLimitModal: React.FC<Props> = ({
  open,
  usedCount = 3,
  deviceId = '',
  canActivateWelcome3Days = false,
  onActivateWelcome3Days,
  onWhatsappClick,
  onClose,
  onOpenProPlans,
}) => {
  if (!open) return null;

  const waMessage = encodeURIComponent(
    `Hola, completé mis 3 cotizaciones gratis en Aluminero Pro${deviceId ? ` (ID: ${deviceId})` : ''} y quiero activar mi Plan PRO sin límites.`
  );
  const whatsappUrl = `https://wa.me/${OFFICIAL_PRO_WHATSAPP_DIGITS}?text=${waMessage}`;

  const modalNode = (
    <div
      id="modal-free-quote-limit"
      role="dialog"
      aria-modal="true"
      aria-labelledby="free-quote-limit-title"
      className="fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-[440px] rounded-2xl border border-amber-400/45 bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xl overflow-hidden">
        <button
          type="button"
          id="btn-close-free-quote-limit"
          aria-label="Cerrar aviso de límite gratuito"
          onClick={onClose}
          className="absolute top-3 right-3 w-8 h-8 rounded-lg inline-flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer border-0 bg-transparent"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>

        <div className="p-6 text-center space-y-4">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-lg">
            <Crown className="w-7 h-7" aria-hidden="true" />
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-amber-400/50 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200 text-[11.5px] font-extrabold mono">
            Plan Gratuito: {Math.min(3, Math.max(3, usedCount))} de 3 cotizaciones usadas
          </div>

          <h2
            id="free-quote-limit-title"
            className="m-0 text-[20px] font-extrabold tracking-tight leading-snug text-slate-900 dark:text-white"
          >
            {FREE_QUOTE_LIMIT_MODAL_COPY.title}
          </h2>

          <p
            id="free-quote-limit-text"
            className="m-0 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300"
          >
            {FREE_QUOTE_LIMIT_MODAL_COPY.text}
          </p>

          <p className="m-0 text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
            Tus 3 cotizaciones anteriores siguen guardadas y visibles en tu Historial.
          </p>

          <div className="pt-2 flex flex-col gap-2.5">
            {canActivateWelcome3Days && onActivateWelcome3Days && (
              <button
                type="button"
                id="btn-free-quote-limit-trial-3d"
                onClick={() => {
                  onClose();
                  onActivateWelcome3Days();
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white font-black text-[14.5px] shadow-lg cursor-pointer transition-transform active:scale-[0.98]"
              >
                🎁 Activa tus 3 Días PRO Gratis
              </button>
            )}

            <button
              type="button"
              id="btn-free-quote-limit-ver-planes"
              onClick={() => {
                onClose();
                onOpenProPlans();
              }}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-[14.5px] shadow-lg cursor-pointer transition-transform active:scale-[0.98]"
            >
              {FREE_QUOTE_LIMIT_MODAL_COPY.primaryButton}
            </button>

            <a
              id="link-free-quote-limit-whatsapp"
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onWhatsappClick?.()}
              className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-emerald-500/50 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 font-extrabold text-[12.5px] inline-flex items-center justify-center gap-2 no-underline transition-colors"
            >
              <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Contacto directo por WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-[12.5px] cursor-pointer"
            >
              Volver a mis 3 cotizaciones
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};
