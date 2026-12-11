import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Building2, Check, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import {
  MIS_LINEAS_GROUPS,
  MIS_LINEAS_OPTIONS,
  WorkLineId,
} from '../utils/misLineasLogic';
import {
  getBrandDisplayLabel,
  getWorkLineIdsForBrand,
  loadPreferredBrand,
  MIS_MARCA_UPDATED_EVENT,
  savePreferredBrand,
  UNIVERSAL_BRAND_ID,
} from '../utils/brandLineCatalogLogic';
import { useDynamicCatalogBrands } from './BrandCatalogPreviewStrip';

interface ChecklistProps {
  selectedLineas: WorkLineId[];
  onChangeSelected: (next: WorkLineId[]) => void;
  onSave?: (next: WorkLineId[]) => void;
  tone?: 'light' | 'dark';
  compact?: boolean;
  idPrefix?: string;
  saveLabel?: string;
}

export const MisLineasChecklist: React.FC<ChecklistProps> = ({
  selectedLineas,
  onChangeSelected,
  onSave,
  tone = 'light',
  compact = false,
  idPrefix = 'mis-lineas',
  saveLabel = 'Guardar Mis Líneas',
}) => {
  const isDark = tone === 'dark';
  const selectedSet = new Set<WorkLineId>(selectedLineas);
  const brandOptions = useDynamicCatalogBrands();
  const [selectedBrandId, setSelectedBrandId] = useState<string>(() => loadPreferredBrand());

  useEffect(() => {
    const onBrandUpdated = () => setSelectedBrandId(loadPreferredBrand());
    window.addEventListener(MIS_MARCA_UPDATED_EVENT, onBrandUpdated);
    return () => window.removeEventListener(MIS_MARCA_UPDATED_EVENT, onBrandUpdated);
  }, []);

  const handleSelectBrand = (brandId: string) => {
    const saved = savePreferredBrand(brandId);
    setSelectedBrandId(saved);
  };

  const allowedByBrand = getWorkLineIdsForBrand(selectedBrandId);
  const isBrandFiltered = allowedByBrand !== null;

  const toggleLine = (id: WorkLineId) => {
    const next = selectedSet.has(id)
      ? selectedLineas.filter((item) => item !== id)
      : [...selectedLineas, id];
    onChangeSelected(next);
  };

  const handleClear = () => {
    onChangeSelected([]);
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Selector de Marca / Extrusor dinámico */}
      <div
        id={`${idPrefix}-brand-filter`}
        className={`rounded-xl border p-3 flex flex-col gap-2 ${
          isDark
            ? 'bg-slate-900/90 border-sky-500/35 text-slate-100'
            : 'bg-blue-50/70 border-blue-200 text-slate-900'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor={`${idPrefix}-brand-select`}
            className={`inline-flex items-center gap-1.5 text-[11.5px] font-extrabold uppercase tracking-wider ${
              isDark ? 'text-sky-200' : 'text-blue-900'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Marca / Extrusor principal</span>
          </label>
          <select
            id={`${idPrefix}-brand-select`}
            value={selectedBrandId}
            onChange={(e) => handleSelectBrand(e.target.value)}
            aria-label="Seleccionar Marca o Extrusor"
            className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-[12px] font-extrabold cursor-pointer ${
              isDark
                ? 'border-slate-600 bg-slate-800 text-white'
                : 'border-blue-300 bg-white text-slate-900'
            }`}
          >
            {brandOptions.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Marcas disponibles">
          {brandOptions.map((brand) => {
            const active = selectedBrandId === brand.id;
            return (
              <button
                key={brand.id}
                type="button"
                id={`${idPrefix}-brand-chip-${brand.id}`}
                aria-pressed={active}
                onClick={() => handleSelectBrand(brand.id)}
                className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-extrabold cursor-pointer transition-colors ${
                  active
                    ? isDark
                      ? 'border-sky-400 bg-sky-500 text-slate-950 shadow-xs'
                      : 'border-blue-600 bg-blue-600 text-white shadow-xs'
                    : isDark
                      ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-sky-400/60'
                      : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400'
                }`}
              >
                {brand.shortLabel}
              </button>
            );
          })}
        </div>

        {isBrandFiltered && (
          <div
            className={`text-[11px] font-semibold ${
              isDark ? 'text-sky-200/90' : 'text-blue-800'
            }`}
          >
            Mostrando líneas compatibles con{' '}
            <strong>{getBrandDisplayLabel(selectedBrandId, brandOptions)}</strong>.
          </div>
        )}
      </div>

      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl border ${
          isDark
            ? 'bg-slate-900/80 border-slate-700 text-slate-200'
            : 'bg-slate-50 border-slate-200 text-slate-800'
        }`}
      >
        <div className="text-[12px] font-bold">
          {selectedLineas.length > 0 ? (
            <span className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>
              {selectedLineas.length}{' '}
              {selectedLineas.length === 1
                ? 'línea/serie seleccionada'
                : 'líneas/series seleccionadas'}
            </span>
          ) : (
            <span className={isDark ? 'text-slate-300' : 'text-slate-600'}>
              Sin filtro activo — se muestran todas las líneas del catálogo
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isBrandFiltered && (
            <button
              type="button"
              onClick={() => handleSelectBrand(UNIVERSAL_BRAND_ID)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-extrabold cursor-pointer transition-colors ${
                isDark
                  ? 'border-sky-500/50 bg-sky-950/60 hover:bg-sky-900 text-sky-200'
                  : 'border-blue-300 bg-white hover:bg-blue-50 text-blue-700'
              }`}
            >
              Ver todas las marcas
            </button>
          )}
          {selectedLineas.length > 0 && (
            <button
              type="button"
              id={`${idPrefix}-btn-clear`}
              onClick={handleClear}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11.5px] font-extrabold cursor-pointer transition-colors ${
                isDark
                  ? 'border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200'
                  : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-700'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Limpiar (ver todas)</span>
            </button>
          )}
        </div>
      </div>

      {MIS_LINEAS_GROUPS.map((group) => {
        const options = MIS_LINEAS_OPTIONS.filter(
          (o) => o.group === group.id && (!allowedByBrand || allowedByBrand.has(o.id) || selectedSet.has(o.id))
        );
        if (options.length === 0) return null;
        return (
          <div key={group.id} className="flex flex-col gap-2">
            <h3
              className={`m-0 text-[11.5px] font-extrabold uppercase tracking-wider ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              {group.title}
            </h3>
            <div
              className={`grid grid-cols-1 ${
                compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'
              } gap-2`}
            >
              {options.map((opt) => {
                const checked = selectedSet.has(opt.id);
                const inputId = `${idPrefix}-chk-${opt.id}`;
                return (
                  <label
                    key={opt.id}
                    htmlFor={inputId}
                    data-workline-option={opt.id}
                    data-workline-checked={checked ? 'true' : 'false'}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all select-none ${
                      checked
                        ? isDark
                          ? 'border-emerald-400 bg-emerald-950/60 text-white shadow-xs'
                          : 'border-emerald-500 bg-emerald-50 text-slate-900 shadow-xs'
                        : isDark
                          ? 'border-slate-700 bg-slate-900/60 text-slate-200 hover:border-slate-500'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-blue-400'
                    }`}
                  >
                    <input
                      id={inputId}
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleLine(opt.id)}
                      className="mt-0.5 w-4 h-4 rounded accent-emerald-600 shrink-0 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="block text-[13px] font-extrabold leading-tight">
                        {opt.label}
                      </span>
                      <span
                        className={`block text-[11px] leading-snug mt-0.5 ${
                          checked
                            ? isDark
                              ? 'text-emerald-200/90'
                              : 'text-emerald-800'
                            : isDark
                              ? 'text-slate-400'
                              : 'text-slate-500'
                        }`}
                      >
                        {opt.subtitle}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        );
      })}

      {onSave && (
        <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            id={`${idPrefix}-btn-save`}
            onClick={() => onSave(selectedLineas)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-extrabold cursor-pointer shadow-sm transition-colors"
          >
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{saveLabel}</span>
          </button>
        </div>
      )}
    </div>
  );
};

interface ModalProps {
  open: boolean;
  selectedLineas: WorkLineId[];
  onClose: () => void;
  onSave: (next: WorkLineId[]) => void;
}

export const MisLineasModal: React.FC<ModalProps> = ({
  open,
  selectedLineas,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<WorkLineId[]>(selectedLineas);

  useEffect(() => {
    if (open) {
      setDraft(selectedLineas);
    }
  }, [open, selectedLineas]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      id="modal-mis-lineas"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-mis-lineas-title"
      onClick={onClose}
      className="fixed inset-0 z-[130] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[740px] max-h-[90vh] flex flex-col rounded-2xl bg-white text-slate-900 border border-slate-300 shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="min-w-0">
            <h2
              id="modal-mis-lineas-title"
              className="m-0 text-[17px] sm:text-[18px] font-extrabold text-slate-900 flex items-center gap-2"
            >
              <SlidersHorizontal className="w-4.5 h-4.5 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>Mis Líneas de Trabajo</span>
            </h2>
            <p className="m-0 mt-0.5 text-[12px] text-slate-600">
              Palomea únicamente las líneas y series que trabajas en tu taller para filtrar el Cotizador, Mi Inventario y el Catálogo.
            </p>
          </div>
          <button
            type="button"
            id="btn-close-mis-lineas-modal"
            onClick={onClose}
            aria-label="Cerrar Mis Líneas de Trabajo"
            className="w-9 h-9 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1">
          <MisLineasChecklist
            selectedLineas={draft}
            onChangeSelected={setDraft}
            tone="light"
            compact
            idPrefix="modal-mis-lineas"
          />
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            id="btn-cancel-mis-lineas-modal"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[12.5px] font-extrabold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            id="btn-save-mis-lineas-modal"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-extrabold cursor-pointer shadow-sm"
          >
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              Guardar Mis Líneas{draft.length > 0 ? ` (${draft.length})` : ''}
            </span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface QuickBarProps {
  selectedLineas: WorkLineId[];
  showAllLines: boolean;
  onToggleShowAllLines: (next: boolean) => void;
  onOpenModal: () => void;
  tone?: 'dark' | 'light';
  contextLabel?: string;
  fellBackToAll?: boolean;
  hiddenCount?: number;
  idPrefix?: string;
}

export const MisLineasQuickBar: React.FC<QuickBarProps> = ({
  selectedLineas,
  showAllLines,
  onToggleShowAllLines,
  onOpenModal,
  tone = 'dark',
  contextLabel,
  fellBackToAll = false,
  hiddenCount = 0,
  idPrefix = 'mis-lineas-bar',
}) => {
  const isDark = tone === 'dark';
  const hasFilter = selectedLineas.length > 0;

  return (
    <div
      id={idPrefix}
      className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
        hasFilter
          ? isDark
            ? 'border-emerald-400 bg-emerald-50 text-emerald-950 dark:border-emerald-400/50 dark:bg-emerald-950/40 dark:text-emerald-50'
            : 'border-emerald-300 bg-emerald-50/90 text-emerald-950'
          : isDark
            ? 'border-slate-300 bg-white text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-slate-200'
            : 'border-slate-200 bg-slate-50 text-slate-800'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <button
          type="button"
          id={`${idPrefix}-open-btn`}
          onClick={onOpenModal}
          className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg border text-[12px] font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
            hasFilter
              ? isDark
                ? 'border-emerald-700 bg-emerald-700 hover:bg-emerald-800 text-white dark:border-emerald-400/70 dark:bg-emerald-500/25 dark:hover:bg-emerald-500/35 dark:text-emerald-100'
                : 'border-emerald-700 bg-emerald-700 hover:bg-emerald-800 text-white'
              : isDark
                ? 'border-blue-600 bg-blue-600 hover:bg-blue-700 text-white dark:border-sky-400/50 dark:bg-sky-500/20 dark:hover:bg-sky-500/30 dark:text-sky-100'
                : 'border-blue-300 bg-white hover:bg-blue-50 text-blue-800'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>
            Mis Líneas{hasFilter ? ` (${selectedLineas.length})` : ' de Trabajo'}
          </span>
        </button>

        {hasFilter ? (
          <span
            className={`text-[11.5px] font-semibold ${
              isDark ? 'text-emerald-950 dark:text-emerald-100/90' : 'text-emerald-950'
            }`}
          >
            {fellBackToAll
              ? 'Tus líneas marcadas no incluyen esta categoría — mostrando todas'
              : showAllLines
                ? `${contextLabel ? `${contextLabel}: ` : ''}viendo todas (tus líneas primero)`
                : `${contextLabel ? `${contextLabel}: ` : ''}solo tus líneas${hiddenCount > 0 ? ` (${hiddenCount} ocultas)` : ''}`}
          </span>
        ) : (
          <span
            className={`text-[11.5px] font-semibold ${
              isDark ? 'text-slate-700 dark:text-slate-300' : 'text-slate-700'
            }`}
          >
            Filtra solo las líneas que trabajas en tu taller
          </span>
        )}
      </div>

      {hasFilter && !fellBackToAll && (
        <label
          htmlFor={`${idPrefix}-toggle-all`}
          className="inline-flex items-center gap-2 cursor-pointer select-none shrink-0"
        >
          <span
            className={`text-[11.5px] font-extrabold ${
              isDark ? 'text-slate-900 dark:text-slate-200' : 'text-slate-900'
            }`}
          >
            Ver todas las líneas
          </span>
          <button
            id={`${idPrefix}-toggle-all`}
            type="button"
            role="switch"
            aria-checked={showAllLines}
            aria-label="Ver todas las líneas"
            onClick={() => onToggleShowAllLines(!showAllLines)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full border transition-colors cursor-pointer ${
              showAllLines
                ? 'bg-blue-600 border-blue-500'
                : isDark
                  ? 'bg-slate-300 border-slate-400 dark:bg-slate-700 dark:border-slate-500'
                  : 'bg-slate-300 border-slate-400'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                showAllLines ? 'translate-x-5.5' : 'translate-x-1'
              }`}
            />
          </button>
        </label>
      )}
    </div>
  );
};
