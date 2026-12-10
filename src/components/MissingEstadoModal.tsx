import React, { useEffect, useState } from 'react';
import { CheckCircle2, MapPin, Recycle, X } from 'lucide-react';
import {
  ESTADOS_MEXICO,
  normalizeEstadoMexico,
  type EstadoMexico,
} from '../utils/mexicoStates';
import {
  MISSING_ESTADO_MODAL_CTA,
  MISSING_ESTADO_MODAL_TITLE,
} from '../utils/userEstadoLogic';

export interface MissingEstadoModalProps {
  open: boolean;
  saving?: boolean;
  initialEstado?: string;
  onSaveEstado: (estado: EstadoMexico) => Promise<void> | void;
  onDismiss?: () => void;
}

export const MissingEstadoModal: React.FC<MissingEstadoModalProps> = ({
  open,
  saving = false,
  initialEstado = '',
  onSaveEstado,
  onDismiss,
}) => {
  const [selectedEstado, setSelectedEstado] = useState<string>(() =>
    normalizeEstadoMexico(initialEstado)
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedEstado(normalizeEstadoMexico(initialEstado));
    setError(null);
  }, [open, initialEstado]);

  if (!open) return null;

  const validEstado = normalizeEstadoMexico(selectedEstado);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validEstado) {
      setError('Selecciona tu estado en la lista para conectar tu taller.');
      return;
    }
    setError(null);
    void onSaveEstado(validEstado);
  };

  return (
    <div
      id="missing-estado-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="missing-estado-modal-title"
      className="fixed inset-0 z-[10040] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={(e) => {
        if (onDismiss && !saving && e.target === e.currentTarget) {
          onDismiss();
        }
      }}
    >
      <div className="w-full max-w-[490px] rounded-2xl border border-emerald-400/45 bg-[#0F172A] text-slate-100 shadow-2xl overflow-hidden">
        {/* Acento superior cálido */}
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-emerald-500 via-sky-400 to-amber-400"
        />

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          {/* Icono y Título */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-400/45 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                <Recycle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <span className="block text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-300 mb-1">
                  Un solo paso · Red de talleres en México
                </span>
                <h2
                  id="missing-estado-modal-title"
                  className="m-0 text-[18px] sm:text-[20px] font-black text-white leading-snug"
                >
                  {MISSING_ESTADO_MODAL_TITLE}
                </h2>
              </div>
            </div>
            {onDismiss && (
              <button
                type="button"
                id="btn-dismiss-missing-estado"
                disabled={saving}
                onClick={onDismiss}
                aria-label="Cerrar aviso de Estado"
                className="min-w-[34px] min-h-[34px] rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Mensaje directo orientado al beneficio del taller */}
          <p
            id="missing-estado-modal-message"
            className="m-0 p-3.5 rounded-xl border border-slate-700/90 bg-slate-900/90 text-[13.5px] leading-relaxed text-slate-200"
          >
            Selecciona tu estado para que puedas{' '}
            <strong className="text-emerald-300 font-extrabold">
              vender tu pedacería y retazos buenos
            </strong>{' '}
            a otros alumineros cercanos, o{' '}
            <strong className="text-sky-300 font-extrabold">
              comprar material barato
            </strong>{' '}
            sin pagar fletes largos ni malbaratar por kilo. ¡Entre más colegas seamos en tu zona,
            más rápido movemos el material!
          </p>

          {/* Selector oficial de los 32 estados de México */}
          <div>
            <label
              htmlFor="sel-missing-estado"
              className="flex items-center gap-1.5 text-[12.5px] font-extrabold text-slate-100 mb-1.5"
            >
              <MapPin className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              <span>Estado de la República Mexicana *</span>
            </label>
            <select
              id="sel-missing-estado"
              required
              value={selectedEstado}
              onChange={(e) => {
                setSelectedEstado(normalizeEstadoMexico(e.target.value) || '');
                if (error) setError(null);
              }}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-600 bg-slate-950 text-white text-[14.5px] font-bold focus:border-emerald-400 focus:outline-none"
            >
              <option value="">Selecciona tu estado (32 estados de México)...</option>
              {ESTADOS_MEXICO.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <div
              id="missing-estado-modal-error"
              role="alert"
              className="p-2.5 rounded-xl border border-rose-400/60 bg-rose-950/80 text-rose-100 text-[12px] font-bold"
            >
              {error}
            </div>
          )}

          {/* Botón primario */}
          <button
            type="submit"
            id="btn-save-missing-estado"
            disabled={!validEstado || saving}
            className="w-full min-h-[50px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-black text-[15px] inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg"
          >
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{saving ? 'Guardando tu estado...' : MISSING_ESTADO_MODAL_CTA}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
