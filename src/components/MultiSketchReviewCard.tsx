import React from 'react';
import {
  EditableMultiSketchItem,
  formatMedida,
  formatSketchPieceDisplayTitle,
  getActiveQuickDispositionCode,
  LeafDispositionToken,
  SKETCH_QUICK_DISPOSITIONS,
  SKETCH_QUICK_LOCATIONS,
} from '../utils/levantamientoLogic';
import { DigitalWindowDrawingSvg } from './DigitalWindowDrawingSvg';

interface MultiSketchReviewCardProps {
  items: EditableMultiSketchItem[];
  onChangeDisposition: (tempId: string, code: LeafDispositionToken) => void;
  onChangeLocation: (tempId: string, ubicacion: string) => void;
  onChangeDimensions?: (tempId: string, field: 'anchoCm' | 'altoCm', value: number | null) => void;
  onRemoveItem: (tempId: string) => void;
  onAddAll: () => void;
  onDismiss: () => void;
}

export const MultiSketchReviewCard: React.FC<MultiSketchReviewCardProps> = ({
  items,
  onChangeDisposition,
  onChangeLocation,
  onChangeDimensions,
  onRemoveItem,
  onAddAll,
  onDismiss,
}) => {
  if (items.length === 0) return null;

  const count = items.length;
  const headerTitle =
    count === 1
      ? '✓ 1 croquis listo en la hoja'
      : `✓ ${count} croquis detectados en la hoja`;
  const primaryButtonLabel =
    count === 1
      ? '➕ Agregar 1 ventana al levantamiento'
      : `➕ Agregar las ${count} ventanas al levantamiento`;

  return (
    <section
      id="multi-sketch-review-card"
      data-testid="multi-sketch-review-card"
      data-detected-count={count}
      aria-label={headerTitle}
      className="mt-2.5 scroll-mt-20 rounded-xl border-[1.5px] border-emerald-400 bg-emerald-50 p-3 text-slate-900 dark:border-emerald-400/70 dark:bg-emerald-950/30 dark:text-slate-100"
    >
      {/* Encabezado del resumen multi-croquis */}
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-emerald-300 dark:border-emerald-500/25">
        <div className="min-w-0 flex-1">
          <h3 className="m-0 text-[14.5px] font-extrabold text-emerald-900 dark:text-emerald-300 leading-tight">
            {headerTitle}
          </h3>
          <p className="mt-1 mb-0 text-[11.5px] font-medium text-emerald-950 dark:text-emerald-100/85 leading-snug">
            Revisa cada plano digitalizado, asigna su ubicación y pulsa el botón verde para guardarlas juntas.
          </p>
        </div>
        <button
          type="button"
          id="btn-multi-sketch-dismiss"
          aria-label="Cerrar revisión de croquis detectados"
          onClick={onDismiss}
          className="w-auto! min-h-[30px]! shrink-0 rounded-lg! border! border-slate-600/80! bg-slate-800/90! hover:bg-slate-700! px-2.5! py-1! text-[11px]! font-bold! text-slate-300! cursor-pointer transition-colors"
        >
          Descartar
        </button>
      </div>

      {/* Lista de croquis individuales detectados */}
      <div className="mt-3 flex flex-col gap-3">
        {items.map((item, idx) => {
          const activeDisp = getActiveQuickDispositionCode(item);
          const hasValidDims = Boolean(item.anchoCm && item.altoCm && item.anchoCm > 0 && item.altoCm > 0);
          const dimsText = hasValidDims
            ? `${formatMedida(item.anchoCm!)} × ${formatMedida(item.altoCm!)} cm`
            : 'Medidas por confirmar';
          const previewLabel = formatSketchPieceDisplayTitle(item);
          const locationInputId = `multi-sketch-loc-${item.tempId}`;

          return (
            <article
              key={item.tempId}
              data-testid={`multi-sketch-item-${idx}`}
              data-temp-id={item.tempId}
              className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-3 shadow-sm"
            >
              {/* Fila superior: Etiqueta previa + medidas exactas + botón quitar */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center justify-center rounded-md bg-sky-500/20 border border-sky-400/50 px-1.5 py-0.5 text-[11px] font-extrabold text-sky-200">
                      #{idx + 1}
                    </span>
                    <strong className="text-[13px] font-extrabold text-white break-words leading-snug">
                      {previewLabel}
                    </strong>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px]">
                    <span
                      data-testid={`multi-sketch-dims-${idx}`}
                      className="font-mono font-extrabold text-sky-300"
                    >
                      {dimsText}
                    </span>
                    {item.fijoSuperior?.activo && (
                      <span className="rounded bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                        Fijo sup. {formatMedida(item.fijoSuperior.alto)} cm
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  data-testid={`btn-multi-sketch-remove-${idx}`}
                  aria-label={`Quitar croquis #${idx + 1} (${dimsText})`}
                  onClick={() => onRemoveItem(item.tempId)}
                  className="w-auto! min-h-[30px]! shrink-0 rounded-lg! border! border-rose-500/60! bg-rose-950/70! hover:bg-rose-900/80! px-2.5! py-1! text-[11.5px]! font-extrabold! text-rose-200! cursor-pointer transition-colors"
                >
                  ✕ Quitar
                </button>
              </div>

              {/* Contenido central: Plano técnico digitalizado + controles */}
              <div className="mt-2.5 flex flex-col sm:flex-row sm:items-start gap-3">
                {/* Plano técnico digitalizado individual */}
                <div className="flex justify-center sm:justify-start shrink-0">
                  <DigitalWindowDrawingSvg
                    anchoCm={item.anchoCm || 100}
                    altoCm={item.altoCm || 100}
                    unit="cm"
                    hojas={item.hojasDistribucion}
                    tipo={item.tipo}
                    fijoSuperior={item.fijoSuperior}
                    hojasDetalle={item.hojasDetalle}
                    selected
                    compact
                  />
                </div>

                {/* Controles editables: Tipo/Disposición + Ubicación/Área */}
                <div className="min-w-0 flex-1 flex flex-col gap-2.5">
                  {/* Si faltó leer alguna medida, permitir capturarla en cm */}
                  {!hasValidDims && onChangeDimensions && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label
                          htmlFor={`multi-sketch-w-${item.tempId}`}
                          className="mt-0! block text-[11px] font-bold text-amber-200 mb-1"
                        >
                          Ancho (cm)
                        </label>
                        <input
                          id={`multi-sketch-w-${item.tempId}`}
                          type="number"
                          inputMode="decimal"
                          step="0.5"
                          min="10"
                          max="1000"
                          value={item.anchoCm ?? ''}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            onChangeDimensions(
                              item.tempId,
                              'anchoCm',
                              Number.isFinite(val) && val > 0 ? val : null
                            );
                          }}
                          placeholder="Ej. 77"
                          className="min-h-[38px]! py-1.5! text-[13px]!"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`multi-sketch-h-${item.tempId}`}
                          className="mt-0! block text-[11px] font-bold text-amber-200 mb-1"
                        >
                          Alto (cm)
                        </label>
                        <input
                          id={`multi-sketch-h-${item.tempId}`}
                          type="number"
                          inputMode="decimal"
                          step="0.5"
                          min="10"
                          max="1000"
                          value={item.altoCm ?? ''}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            onChangeDimensions(
                              item.tempId,
                              'altoCm',
                              Number.isFinite(val) && val > 0 ? val : null
                            );
                          }}
                          placeholder="Ej. 118"
                          className="min-h-[38px]! py-1.5! text-[13px]!"
                        />
                      </div>
                    </div>
                  )}

                  {/* Selector rápido de Tipo / Disposición (O, X, P, AI, AD) */}
                  <div>
                    <span className="block text-[11px] font-bold text-slate-300 mb-1">
                      Tipo / Disposición
                    </span>
                    <div
                      role="group"
                      aria-label={`Tipo y disposición para croquis #${idx + 1}`}
                      className="flex flex-wrap gap-1.5"
                    >
                      {SKETCH_QUICK_DISPOSITIONS.map(({ code, shortLabel, tip }) => {
                        const isActive = activeDisp === code;
                        return (
                          <button
                            key={code}
                            type="button"
                            title={tip}
                            aria-label={`${code} ${shortLabel} para croquis #${idx + 1}`}
                            aria-pressed={isActive}
                            data-testid={`btn-multi-disp-${idx}-${code}`}
                            onClick={() => onChangeDisposition(item.tempId, code)}
                            className={`w-auto! min-h-[32px]! flex-none rounded-lg! border! px-2.5! py-1! text-[11.5px]! font-extrabold! cursor-pointer transition-colors ${
                              isActive
                                ? 'border-sky-300! bg-sky-600! text-white! shadow-sm!'
                                : 'border-slate-600/90! bg-slate-800/95! text-slate-200! hover:bg-slate-700!'
                            }`}
                          >
                            <span>{code}</span>
                            <span className="ml-1 text-[10px] font-semibold opacity-90">
                              {shortLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Campo editable de Ubicación / Área + chips rápidos táctiles de 1 toque */}
                  <div>
                    <label
                      htmlFor={locationInputId}
                      className="mt-0! block text-[11px] font-bold text-slate-300 mb-1"
                    >
                      Ubicación / Área
                    </label>
                    <input
                      id={locationInputId}
                      data-testid={`input-multi-loc-${idx}`}
                      type="text"
                      value={item.area}
                      onChange={(e) => onChangeLocation(item.tempId, e.target.value)}
                      placeholder="Ej. Sala, Baño, Cocina"
                      className="min-h-[38px]! py-1.5! px-3! text-[13px]! rounded-lg! bg-slate-950/90! border! border-slate-600! text-white!"
                    />
                    <div
                      role="group"
                      aria-label={`Ubicaciones rápidas para croquis #${idx + 1}`}
                      className="mt-1.5 flex flex-wrap gap-1.5"
                    >
                      {SKETCH_QUICK_LOCATIONS.map((loc) => {
                        const isSelected =
                          item.area.trim().toLowerCase() === loc.toLowerCase();
                        return (
                          <button
                            key={loc}
                            type="button"
                            aria-pressed={isSelected}
                            data-testid={`chip-multi-loc-${idx}-${loc}`}
                            onClick={() => onChangeLocation(item.tempId, loc)}
                            className={`w-auto! min-h-[28px]! flex-none rounded-md! border! px-2.5! py-0.5! text-[11.5px]! font-bold! cursor-pointer transition-colors ${
                              isSelected
                                ? 'border-emerald-300! bg-emerald-600! text-white!'
                                : 'border-slate-600/80! bg-slate-800/85! text-slate-200! hover:bg-slate-700!'
                            }`}
                          >
                            {loc}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Botón principal verde de carga masiva en 1 toque */}
      <div className="mt-3 pt-2.5 border-t border-emerald-500/25">
        <button
          type="button"
          id="btn-multi-sketch-add-all"
          data-testid="btn-multi-sketch-add-all"
          onClick={onAddAll}
          className="w-full! min-h-[50px]! rounded-xl! border! border-emerald-300/80! bg-emerald-600! hover:bg-emerald-500! active:bg-emerald-700! px-4! py-3! text-[14.5px]! font-extrabold! text-white! shadow-lg! shadow-emerald-950/40! cursor-pointer transition-colors"
        >
          {primaryButtonLabel}
        </button>
      </div>
    </section>
  );
};
