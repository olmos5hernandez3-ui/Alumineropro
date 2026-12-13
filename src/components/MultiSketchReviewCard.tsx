import React, { useState } from 'react';
import {
  EditableMultiSketchItem,
  formatMedida,
  formatSketchPieceDisplayTitle,
  getActiveQuickDispositionCode,
  LeafDispositionToken,
  SKETCH_QUICK_DISPOSITIONS,
  SKETCH_QUICK_LOCATIONS,
} from '../utils/levantamientoLogic';
import {
  convertCmToSketchUnit,
  convertSketchUnitToCm,
  convertUnitDisplayValue,
  SKETCH_EDIT_UNITS,
  SketchEditUnit,
  validateSketchCardDimensions,
} from '../utils/sketchDimensionEditorLogic';
import { DigitalWindowDrawingSvg } from './DigitalWindowDrawingSvg';

interface MultiSketchReviewCardProps {
  items: EditableMultiSketchItem[];
  onChangeDisposition: (tempId: string, code: LeafDispositionToken) => void;
  onChangeLocation: (tempId: string, ubicacion: string) => void;
  onChangeDimensions?: (tempId: string, field: 'anchoCm' | 'altoCm', value: number | null) => void;
  onChangeFijo?: (tempId: string, which: 'fijoSuperior' | 'fijoInferior', altoCm: number | null) => void;
  onRemoveItem: (tempId: string) => void;
  onAddAll: () => void;
  onDismiss: () => void;
}

type CardFieldKey = 'ancho' | 'alto' | 'fijoSup' | 'fijoInf';
type CardDrafts = Partial<Record<CardFieldKey, string>>;

export const MultiSketchReviewCard: React.FC<MultiSketchReviewCardProps> = ({
  items,
  onChangeDisposition,
  onChangeLocation,
  onChangeDimensions,
  onChangeFijo,
  onRemoveItem,
  onAddAll,
  onDismiss,
}) => {
  const [unitById, setUnitById] = useState<Record<string, SketchEditUnit>>({});
  const [draftsById, setDraftsById] = useState<Record<string, CardDrafts>>({});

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

  const getCardUnit = (tempId: string): SketchEditUnit => unitById[tempId] || 'cm';

  const getFieldDisplay = (
    item: EditableMultiSketchItem,
    field: CardFieldKey,
    unit: SketchEditUnit
  ): string => {
    const draft = draftsById[item.tempId]?.[field];
    if (draft !== undefined) return draft;
    if (field === 'ancho') return convertCmToSketchUnit(item.anchoCm, unit);
    if (field === 'alto') return convertCmToSketchUnit(item.altoCm, unit);
    if (field === 'fijoSup') {
      return item.fijoSuperior?.activo ? convertCmToSketchUnit(item.fijoSuperior.alto, unit) : '';
    }
    return item.fijoInferior?.activo ? convertCmToSketchUnit(item.fijoInferior.alto, unit) : '';
  };

  const setCardUnit = (item: EditableMultiSketchItem, nextUnit: SketchEditUnit) => {
    const prevUnit = getCardUnit(item.tempId);
    if (prevUnit === nextUnit) return;
    const prevAncho = getFieldDisplay(item, 'ancho', prevUnit);
    const prevAlto = getFieldDisplay(item, 'alto', prevUnit);
    const prevFijoSup = getFieldDisplay(item, 'fijoSup', prevUnit);
    const prevFijoInf = getFieldDisplay(item, 'fijoInf', prevUnit);

    const nextAncho = convertUnitDisplayValue(prevAncho, prevUnit, nextUnit, {
      allowMeterAutokeep: true,
    });
    const nextAlto = convertUnitDisplayValue(prevAlto, prevUnit, nextUnit, {
      allowMeterAutokeep: true,
    });
    const nextFijoSup = convertUnitDisplayValue(prevFijoSup, prevUnit, nextUnit);
    const nextFijoInf = convertUnitDisplayValue(prevFijoInf, prevUnit, nextUnit);

    setUnitById((prev) => ({ ...prev, [item.tempId]: nextUnit }));
    setDraftsById((prev) => ({
      ...prev,
      [item.tempId]: {
        ancho: nextAncho,
        alto: nextAlto,
        fijoSup: nextFijoSup,
        fijoInf: nextFijoInf,
      },
    }));

    if (onChangeDimensions) {
      const aCm = convertSketchUnitToCm(nextAncho, nextUnit);
      if (aCm !== null && aCm !== item.anchoCm) onChangeDimensions(item.tempId, 'anchoCm', aCm);
      const hCm = convertSketchUnitToCm(nextAlto, nextUnit);
      if (hCm !== null && hCm !== item.altoCm) onChangeDimensions(item.tempId, 'altoCm', hCm);
    }
    if (onChangeFijo) {
      const supCm = convertSketchUnitToCm(nextFijoSup, nextUnit);
      if (nextFijoSup === '' && item.fijoSuperior?.activo) {
        onChangeFijo(item.tempId, 'fijoSuperior', null);
      } else if (supCm !== null && supCm !== (item.fijoSuperior?.activo ? item.fijoSuperior.alto : null)) {
        onChangeFijo(item.tempId, 'fijoSuperior', supCm);
      }
      const infCm = convertSketchUnitToCm(nextFijoInf, nextUnit);
      if (nextFijoInf === '' && item.fijoInferior?.activo) {
        onChangeFijo(item.tempId, 'fijoInferior', null);
      } else if (infCm !== null && infCm !== (item.fijoInferior?.activo ? item.fijoInferior.alto : null)) {
        onChangeFijo(item.tempId, 'fijoInferior', infCm);
      }
    }
  };

  const handleFieldChange = (
    item: EditableMultiSketchItem,
    field: CardFieldKey,
    raw: string,
    unit: SketchEditUnit
  ) => {
    setDraftsById((prev) => ({
      ...prev,
      [item.tempId]: {
        ...(prev[item.tempId] || {}),
        [field]: raw,
      },
    }));
    const trimmed = raw.trim();
    if (trimmed === '') {
      if (field === 'ancho' && onChangeDimensions) onChangeDimensions(item.tempId, 'anchoCm', null);
      if (field === 'alto' && onChangeDimensions) onChangeDimensions(item.tempId, 'altoCm', null);
      if (field === 'fijoSup' && onChangeFijo) onChangeFijo(item.tempId, 'fijoSuperior', null);
      if (field === 'fijoInf' && onChangeFijo) onChangeFijo(item.tempId, 'fijoInferior', null);
      return;
    }
    const cmVal = convertSketchUnitToCm(raw, unit);
    if (cmVal !== null) {
      if (field === 'ancho' && onChangeDimensions) onChangeDimensions(item.tempId, 'anchoCm', cmVal);
      if (field === 'alto' && onChangeDimensions) onChangeDimensions(item.tempId, 'altoCm', cmVal);
      if (field === 'fijoSup' && onChangeFijo) onChangeFijo(item.tempId, 'fijoSuperior', cmVal);
      if (field === 'fijoInf' && onChangeFijo) onChangeFijo(item.tempId, 'fijoInferior', cmVal);
    }
  };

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
          <h3 className="m-0 text-[14.5px] font-extrabold text-emerald-950 dark:text-emerald-300 leading-tight">
            {headerTitle}
          </h3>
          <p className="mt-1 mb-0 text-[11.5px] font-medium text-slate-800 dark:text-emerald-100/85 leading-snug">
            Corrige medidas, fijos o unidad directamente en cada tarjeta antes de guardar en el levantamiento.
          </p>
        </div>
        <button
          type="button"
          id="btn-multi-sketch-dismiss"
          aria-label="Cerrar revisión de croquis detectados"
          onClick={onDismiss}
          className="w-auto! min-h-[30px]! shrink-0 rounded-lg! border! border-slate-300! bg-white! hover:bg-slate-100! text-slate-800! dark:border-slate-600/80! dark:bg-slate-800/90! dark:hover:bg-slate-700! dark:text-slate-200! px-2.5! py-1! text-[11px]! font-bold! cursor-pointer transition-colors"
        >
          Descartar
        </button>
      </div>

      {/* Lista de croquis individuales detectados */}
      <div className="mt-3 flex flex-col gap-3">
        {items.map((item, idx) => {
          const cardUnit = getCardUnit(item.tempId);
          const activeDisp = getActiveQuickDispositionCode(item);
          const hasValidDims = Boolean(item.anchoCm && item.altoCm && item.anchoCm > 0 && item.altoCm > 0);
          const dimsText = hasValidDims
            ? `${formatMedida(item.anchoCm!)} × ${formatMedida(item.altoCm!)} cm`
            : 'Medidas por confirmar';
          const previewLabel = formatSketchPieceDisplayTitle(item);
          const locationInputId = `multi-sketch-loc-${item.tempId}`;
          const validation = validateSketchCardDimensions(
            item.anchoCm,
            item.altoCm,
            item.fijoSuperior?.activo ? item.fijoSuperior.alto : null,
            item.fijoInferior?.activo ? item.fijoInferior.alto : null
          );

          return (
            <article
              key={item.tempId}
              data-testid={`multi-sketch-item-${idx}`}
              data-temp-id={item.tempId}
              className="rounded-xl border border-slate-300 bg-white p-3 text-slate-900 shadow-sm dark:border-slate-700/80 dark:bg-slate-900/90 dark:text-slate-100"
            >
              {/* Fila superior: Etiqueta previa + medidas exactas + botón quitar */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center justify-center rounded-md bg-sky-100 border border-sky-300 px-1.5 py-0.5 text-[11px] font-extrabold text-sky-900 dark:bg-sky-500/20 dark:border-sky-400/50 dark:text-sky-200">
                      #{idx + 1}
                    </span>
                    <strong className="text-[13px] font-extrabold text-slate-900 dark:text-white break-words leading-snug">
                      {previewLabel}
                    </strong>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px]">
                    <span
                      data-testid={`multi-sketch-dims-${idx}`}
                      className="font-mono font-extrabold text-sky-800 dark:text-sky-300"
                    >
                      {dimsText}
                    </span>
                    {item.fijoSuperior?.activo && (
                      <span className="rounded bg-emerald-100 border border-emerald-300 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900 dark:bg-emerald-500/20 dark:border-emerald-400/40 dark:text-emerald-200">
                        Fijo sup. {formatMedida(item.fijoSuperior.alto)} cm
                      </span>
                    )}
                    {item.fijoInferior?.activo && (
                      <span className="rounded bg-teal-100 border border-teal-300 px-1.5 py-0.5 text-[10px] font-bold text-teal-900 dark:bg-teal-500/20 dark:border-teal-400/40 dark:text-teal-200">
                        Fijo inf. {formatMedida(item.fijoInferior.alto)} cm
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  data-testid={`btn-multi-sketch-remove-${idx}`}
                  aria-label={`Quitar croquis #${idx + 1} (${dimsText})`}
                  onClick={() => onRemoveItem(item.tempId)}
                  className="w-auto! min-h-[30px]! shrink-0 rounded-lg! border! border-rose-300! bg-rose-50! hover:bg-rose-100! text-rose-800! dark:border-rose-500/60! dark:bg-rose-950/70! dark:hover:bg-rose-900/80! dark:text-rose-200! px-2.5! py-1! text-[11.5px]! font-extrabold! cursor-pointer transition-colors"
                >
                  ✕ Quitar
                </button>
              </div>

              {/* Contenido central: Plano técnico digitalizado + controles editables */}
              <div className="mt-2.5 flex flex-col sm:flex-row sm:items-start gap-3">
                {/* Plano técnico digitalizado individual */}
                <div className="flex justify-center sm:justify-start shrink-0">
                  <DigitalWindowDrawingSvg
                    anchoCm={item.anchoCm || 100}
                    altoCm={item.altoCm || 100}
                    unit={cardUnit}
                    hojas={item.hojasDistribucion}
                    tipo={item.tipo}
                    fijoSuperior={item.fijoSuperior}
                    fijoInferior={item.fijoInferior}
                    hojasDetalle={item.hojasDetalle}
                    selected
                    compact
                  />
                </div>

                {/* Controles editables: Medidas directas + Unidad + Tipo/Disposición + Ubicación */}
                <div className="min-w-0 flex-1 flex flex-col gap-2.5">
                  {/* Edición directa de medidas (Ancho, Alto, Fijo Superior, Fijo Inferior) + Selector de unidad */}
                  {onChangeDimensions && (
                    <div
                      data-testid={`multi-sketch-dims-editor-${idx}`}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700/80 dark:bg-slate-950/60"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span className="text-[11px] font-extrabold text-slate-900 dark:text-slate-100">
                          📐 Editar medidas (hasta 1,200 cm)
                        </span>
                        <div
                          role="group"
                          aria-label={`Unidad de medida para croquis #${idx + 1}`}
                          className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 dark:border-slate-600 dark:bg-slate-800"
                        >
                          {SKETCH_EDIT_UNITS.map(({ id, label }) => {
                            const active = cardUnit === id;
                            return (
                              <button
                                key={id}
                                type="button"
                                data-testid={`btn-multi-unit-${idx}-${id}`}
                                aria-pressed={active}
                                onClick={() => setCardUnit(item, id)}
                                className={`w-auto! min-h-[24px]! px-2! py-0.5! rounded-md! border-0! text-[11px]! font-extrabold! cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-sky-600! text-white! shadow-xs!'
                                    : 'bg-transparent! text-slate-700! hover:bg-slate-100! dark:text-slate-200! dark:hover:bg-slate-700!'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label
                            htmlFor={`multi-sketch-w-${item.tempId}`}
                            className="mt-0! block text-[11px] font-bold text-slate-800 dark:text-slate-200 mb-1"
                          >
                            Ancho ({cardUnit})
                          </label>
                          <input
                            id={`multi-sketch-w-${item.tempId}`}
                            data-testid={`input-multi-ancho-${idx}`}
                            type="text"
                            inputMode="decimal"
                            value={getFieldDisplay(item, 'ancho', cardUnit)}
                            onChange={(e) => handleFieldChange(item, 'ancho', e.target.value, cardUnit)}
                            placeholder={cardUnit === 'm' ? 'Ej. 5.58' : cardUnit === 'mm' ? 'Ej. 1500' : 'Ej. 150'}
                            className="min-h-[36px]! py-1! px-2.5! text-[13px]! font-mono! font-bold! rounded-lg! bg-white! border! border-slate-300! text-slate-900! dark:bg-slate-900! dark:border-slate-600! dark:text-white!"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`multi-sketch-h-${item.tempId}`}
                            className="mt-0! block text-[11px] font-bold text-slate-800 dark:text-slate-200 mb-1"
                          >
                            Alto ({cardUnit})
                          </label>
                          <input
                            id={`multi-sketch-h-${item.tempId}`}
                            data-testid={`input-multi-alto-${idx}`}
                            type="text"
                            inputMode="decimal"
                            value={getFieldDisplay(item, 'alto', cardUnit)}
                            onChange={(e) => handleFieldChange(item, 'alto', e.target.value, cardUnit)}
                            placeholder={cardUnit === 'm' ? 'Ej. 2.82' : cardUnit === 'mm' ? 'Ej. 1200' : 'Ej. 120'}
                            className="min-h-[36px]! py-1! px-2.5! text-[13px]! font-mono! font-bold! rounded-lg! bg-white! border! border-slate-300! text-slate-900! dark:bg-slate-900! dark:border-slate-600! dark:text-white!"
                          />
                        </div>

                        {onChangeFijo && (
                          <>
                            <div>
                              <label
                                htmlFor={`multi-sketch-fsup-${item.tempId}`}
                                className="mt-0! block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1"
                              >
                                Fijo Superior ({cardUnit})
                              </label>
                              <input
                                id={`multi-sketch-fsup-${item.tempId}`}
                                data-testid={`input-multi-fijo-sup-${idx}`}
                                type="text"
                                inputMode="decimal"
                                value={getFieldDisplay(item, 'fijoSup', cardUnit)}
                                onChange={(e) => handleFieldChange(item, 'fijoSup', e.target.value, cardUnit)}
                                placeholder="0 (opcional)"
                                className="min-h-[34px]! py-1! px-2.5! text-[12.5px]! font-mono! rounded-lg! bg-white! border! border-slate-300! text-slate-900! dark:bg-slate-900! dark:border-slate-600! dark:text-white!"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`multi-sketch-finf-${item.tempId}`}
                                className="mt-0! block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1"
                              >
                                Fijo Inferior ({cardUnit})
                              </label>
                              <input
                                id={`multi-sketch-finf-${item.tempId}`}
                                data-testid={`input-multi-fijo-inf-${idx}`}
                                type="text"
                                inputMode="decimal"
                                value={getFieldDisplay(item, 'fijoInf', cardUnit)}
                                onChange={(e) => handleFieldChange(item, 'fijoInf', e.target.value, cardUnit)}
                                placeholder="0 (opcional)"
                                className="min-h-[34px]! py-1! px-2.5! text-[12.5px]! font-mono! rounded-lg! bg-white! border! border-slate-300! text-slate-900! dark:bg-slate-900! dark:border-slate-600! dark:text-white!"
                              />
                            </div>
                          </>
                        )}
                      </div>

                      {!validation.valid && validation.error && (
                        <p
                          role="alert"
                          className="mt-2 mb-0 rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-800 dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-200"
                        >
                          ⚠️ {validation.error}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Selector rápido de Tipo / Disposición (O, X, P, AI, AD) */}
                  <div>
                    <span className="block text-[11px] font-bold text-slate-800 dark:text-slate-300 mb-1">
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
                                ? 'border-sky-600! bg-sky-600! text-white! shadow-sm! dark:border-sky-300!'
                                : 'border-slate-300! bg-slate-100! text-slate-900! hover:bg-slate-200! dark:border-slate-600/90! dark:bg-slate-800/95! dark:text-slate-200! dark:hover:bg-slate-700!'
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
                      className="mt-0! block text-[11px] font-bold text-slate-800 dark:text-slate-300 mb-1"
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
                      className="min-h-[38px]! py-1.5! px-3! text-[13px]! rounded-lg! bg-white! border! border-slate-300! text-slate-900! dark:bg-slate-950/90! dark:border-slate-600! dark:text-white!"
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
                                ? 'border-emerald-600! bg-emerald-600! text-white! dark:border-emerald-300!'
                                : 'border-slate-300! bg-slate-100! text-slate-800! hover:bg-slate-200! dark:border-slate-600/80! dark:bg-slate-800/85! dark:text-slate-200! dark:hover:bg-slate-700!'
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
      <div className="mt-3 pt-2.5 border-t border-emerald-300 dark:border-emerald-500/25">
        <button
          type="button"
          id="btn-multi-sketch-add-all"
          data-testid="btn-multi-sketch-add-all"
          onClick={onAddAll}
          className="w-full! min-h-[50px]! rounded-xl! border! border-emerald-700! dark:border-emerald-300/80! bg-emerald-600! hover:bg-emerald-500! active:bg-emerald-700! px-4! py-3! text-[14.5px]! font-extrabold! text-white! shadow-lg! shadow-emerald-950/20! dark:shadow-emerald-950/40! cursor-pointer transition-colors"
        >
          {primaryButtonLabel}
        </button>
      </div>
    </section>
  );
};
