import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Layers, Loader2, Maximize2, Plus, Wrench, X } from 'lucide-react';
import {
  formatOfficialDimensionsLabel,
  type UnifiedCatalogItem,
} from '../utils/catalogMetadata';
import { loadGlobalCatalogCache } from '../utils/storageHelpers';
import {
  buildAvailableBrandOptions,
  filterBrandLinePreviewItems,
  type BrandPreviewCatalogItem,
  type CatalogBrandOption,
  type OfficialBrandJsonEntry,
} from '../utils/brandLineCatalogLogic';
import { OfficialProfileSvg } from './OfficialProfileSvg';
import { PerfilSectionSvg } from './PerfilSectionSvg';

let cachedOfficialJsonMarcas: OfficialBrandJsonEntry[] | null = null;
let officialJsonFetchPromise: Promise<OfficialBrandJsonEntry[]> | null = null;

interface LazyCatalogDeps {
  OFFICIAL_CATALOG_2026: typeof import('../utils/officialCatalog2026').OFFICIAL_CATALOG_2026;
  buildUnifiedCatalogItems: typeof import('../utils/catalogFilterHelpers').buildUnifiedCatalogItems;
}

let cachedLazyCatalogDeps: LazyCatalogDeps | null = null;
let lazyCatalogDepsPromise: Promise<LazyCatalogDeps> | null = null;

function loadCatalogDepsOnDemand(): Promise<LazyCatalogDeps> {
  if (cachedLazyCatalogDeps) return Promise.resolve(cachedLazyCatalogDeps);
  if (!lazyCatalogDepsPromise) {
    lazyCatalogDepsPromise = Promise.all([
      import('../utils/officialCatalog2026'),
      import('../utils/catalogFilterHelpers'),
    ]).then(([officialMod, filterMod]) => {
      cachedLazyCatalogDeps = {
        OFFICIAL_CATALOG_2026: officialMod.OFFICIAL_CATALOG_2026,
        buildUnifiedCatalogItems: filterMod.buildUnifiedCatalogItems,
      };
      return cachedLazyCatalogDeps;
    });
  }
  return lazyCatalogDepsPromise;
}

function fetchOfficialJsonMarcasOnce(): Promise<OfficialBrandJsonEntry[]> {
  if (cachedOfficialJsonMarcas) return Promise.resolve(cachedOfficialJsonMarcas);
  if (typeof fetch === 'undefined') return Promise.resolve([]);
  if (!officialJsonFetchPromise) {
    officialJsonFetchPromise = fetch('/catalogos/catalogos-oficiales.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { marcas?: OfficialBrandJsonEntry[] } | null) => {
        const list = Array.isArray(data?.marcas) ? data.marcas : [];
        cachedOfficialJsonMarcas = list;
        return list;
      })
      .catch(() => []);
  }
  return officialJsonFetchPromise;
}

/**
 * Shared React hook returning the dynamic list of Brand / Extruder options
 * built from `OFFICIAL_BRANDS_2026`, `public/catalogos/catalogos-oficiales.json`,
 * and any additional brands present in the synced global catalog cache.
 */
export function useDynamicCatalogBrands(): CatalogBrandOption[] {
  const [officialMarcas, setOfficialMarcas] = useState<OfficialBrandJsonEntry[]>(
    () => cachedOfficialJsonMarcas || []
  );
  const [cloudRev, setCloudRev] = useState(0);

  useEffect(() => {
    let active = true;
    fetchOfficialJsonMarcasOnce().then((list) => {
      if (active && list.length > 0) setOfficialMarcas(list);
    });
    const onCloudUpdated = () => setCloudRev((v) => v + 1);
    window.addEventListener('aluminero:cloud-catalog-updated', onCloudUpdated);
    return () => {
      active = false;
      window.removeEventListener('aluminero:cloud-catalog-updated', onCloudUpdated);
    };
  }, []);

  return useMemo(() => {
    const cached = loadGlobalCatalogCache();
    const cloudBrands = [
      ...(cached?.perfiles || []).map((p) => p.marca),
      ...(cached?.herrajes || []).map((h) => h.marca),
    ];
    return buildAvailableBrandOptions({
      officialJsonMarcas: officialMarcas,
      cloudBrands,
    });
  }, [officialMarcas, cloudRev]);
}

const SmoothCropThumb: React.FC<{
  src: string;
  alt: string;
  large?: boolean;
  onError: () => void;
}> = ({ src, alt, large = false, onError }) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  return (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      data-brand-preview-real-crop="true"
      onLoad={() => setLoaded(true)}
      onError={onError}
      loading="lazy"
      className={`w-full ${large ? 'max-h-[260px]' : 'h-[62px]'} object-contain transition-opacity duration-200 ${
        loaded ? 'opacity-100' : 'opacity-0'
      }`}
    />
  );
};

export interface BrandCatalogPreviewSelectionItem {
  id: string;
  clave: string;
  nombre: string;
  marca: string;
  kind: 'perfil' | 'herraje';
  roleLabel: string;
}

interface BrandCatalogPreviewStripProps {
  brandId: string;
  lineaOrLabel: string;
  tipoPieza?: string;
  selectedKeys?: string[];
  onToggleSelectItem?: (item: BrandCatalogPreviewSelectionItem) => void;
  tone?: 'dark' | 'light';
  idPrefix?: string;
  selectActionLabel?: string;
}

export const BrandCatalogPreviewStrip: React.FC<BrandCatalogPreviewStripProps> = ({
  brandId,
  lineaOrLabel,
  tipoPieza,
  selectedKeys = [],
  onToggleSelectItem,
  tone = 'dark',
  idPrefix = 'brand-preview',
  selectActionLabel = 'Seleccionar para esta partida',
}) => {
  const isDark = tone === 'dark';
  const [expanded, setExpanded] = useState(() => selectedKeys.length > 0 || Boolean(cachedLazyCatalogDeps));
  const [catalogDeps, setCatalogDeps] = useState<LazyCatalogDeps | null>(() => cachedLazyCatalogDeps);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'perfiles' | 'herrajes'>('perfiles');
  const [brokenUrls, setBrokenUrls] = useState<Set<string>>(() => new Set());
  const [zoomEntry, setZoomEntry] = useState<BrandPreviewCatalogItem | null>(null);
  const [cloudRev, setCloudRev] = useState(0);

  useEffect(() => {
    const onCloudUpdated = () => setCloudRev((v) => v + 1);
    window.addEventListener('aluminero:cloud-catalog-updated', onCloudUpdated);
    return () => window.removeEventListener('aluminero:cloud-catalog-updated', onCloudUpdated);
  }, []);

  useEffect(() => {
    if (!expanded || catalogDeps) return;
    let active = true;
    setLoadingCatalog(true);
    loadCatalogDepsOnDemand()
      .then((deps) => {
        if (active) setCatalogDeps(deps);
      })
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });
    return () => {
      active = false;
    };
  }, [expanded, catalogDeps]);

  useEffect(() => {
    if (!zoomEntry) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomEntry(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomEntry]);

  const unifiedItems = useMemo<UnifiedCatalogItem[]>(() => {
    if (!catalogDeps) return [];
    const cached = loadGlobalCatalogCache();
    return catalogDeps.buildUnifiedCatalogItems(
      catalogDeps.OFFICIAL_CATALOG_2026,
      cached?.perfiles || [],
      cached?.herrajes || [],
      {
        includeWorkshopBase: true,
        includeGlassBase: false,
        includeHerrajesBase: true,
      }
    );
  }, [catalogDeps, cloudRev]);

  const preview = useMemo(
    () =>
      filterBrandLinePreviewItems({
        items: unifiedItems,
        brandId,
        lineaOrLabel,
        tipoPieza,
        maxPerfiles: 12,
        maxHerrajes: 12,
      }),
    [unifiedItems, brandId, lineaOrLabel, tipoPieza]
  );

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const visibleList = activeSubTab === 'perfiles' ? preview.perfiles : preview.herrajes;

  if (!expanded) {
    return (
      <div
        id={`${idPrefix}-strip-collapsed`}
        className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
          isDark
            ? 'border-sky-400/25 bg-[#0B172A]/85 text-slate-100'
            : 'border-slate-200 bg-slate-50/95 text-slate-900'
        }`}
      >
        <div className="min-w-0">
          <div className={`text-[11.5px] font-extrabold leading-tight ${isDark ? 'text-sky-200' : 'text-slate-800'}`}>
            Catálogo visual de perfiles y herrajes (+1,500 pzs bajo demanda)
          </div>
          <div className={`text-[10.5px] leading-snug ${isDark ? 'text-slate-200' : 'text-slate-600'}`}>
            Toca para cargar las piezas compatibles de esta línea sin frenar el cotizador.
          </div>
        </div>
        <button
          type="button"
          id={`${idPrefix}-expand-btn`}
          onClick={() => setExpanded(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-extrabold shrink-0 cursor-pointer transition-colors"
        >
          <Layers className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Ver perfiles</span>
          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  if (loadingCatalog || !catalogDeps) {
    return (
      <div
        id={`${idPrefix}-strip-loading`}
        className={`rounded-xl border px-3 py-3 flex items-center justify-center gap-2 text-[12px] font-bold ${
          isDark
            ? 'border-sky-400/25 bg-[#0B172A]/85 text-sky-200'
            : 'border-slate-200 bg-slate-50 text-slate-700'
        }`}
      >
        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
        <span>Cargando catálogo técnico bajo demanda...</span>
      </div>
    );
  }

  const markBroken = (url: string) => {
    setBrokenUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  };

  const buildSelectionPayload = (
    entry: BrandPreviewCatalogItem
  ): BrandCatalogPreviewSelectionItem => ({
    id: entry.item.id,
    clave: entry.item.clave,
    nombre: entry.item.nombre,
    marca: entry.item.brandLabel,
    kind: entry.kind,
    roleLabel: entry.roleLabel,
  });

  const renderThumb = (entry: BrandPreviewCatalogItem, large = false) => {
    const validImg = entry.imageSrc && !brokenUrls.has(entry.imageSrc) ? entry.imageSrc : null;
    if (validImg) {
      return (
        <SmoothCropThumb
          src={validImg}
          alt={`${entry.item.clave} ${entry.item.nombre}`}
          large={large}
          onError={() => markBroken(validImg)}
        />
      );
    }
    if (entry.item.workshopPerfilId && entry.kind === 'perfil') {
      return <PerfilSectionSvg perfilId={entry.item.workshopPerfilId} size={large ? 180 : 56} />;
    }
    return (
      <OfficialProfileSvg
        archetype={entry.item.svgArchetype}
        clave={entry.item.clave}
        dimensions={entry.item.dimensions}
        size={large ? 190 : 58}
      />
    );
  };

  if (preview.perfiles.length === 0 && preview.herrajes.length === 0) {
    return null;
  }

  return (
    <div
      id={`${idPrefix}-strip`}
      data-preview-brand={brandId}
      data-preview-linea={lineaOrLabel}
      className={`rounded-xl border p-2.5 sm:p-3 ${
        isDark
          ? 'border-sky-400/30 bg-[#0B172A]/90 text-slate-100'
          : 'border-slate-200 bg-slate-50/95 text-slate-900'
      }`}
    >
      {/* Header + Perfiles / Herrajes Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div
            className={`text-[11.5px] font-extrabold leading-tight ${
              isDark ? 'text-sky-200' : 'text-slate-800'
            }`}
          >
            Vista previa visual · {preview.brandLabel} — {preview.lineaLabel}
          </div>
          <div
            className={`text-[10.5px] leading-snug ${
              isDark ? 'text-slate-200' : 'text-slate-600'
            }`}
          >
            Toca cualquier perfil o herraje para ampliarlo o seleccionarlo para esta partida.
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Tipo de piezas compatibles"
          className={`inline-flex rounded-lg p-0.5 border ${
            isDark
              ? 'border-slate-700 bg-slate-900'
              : 'border-slate-300 bg-white'
          }`}
        >
          <button
            type="button"
            role="tab"
            id={`${idPrefix}-tab-perfiles`}
            data-brand-preview-btn="true"
            aria-selected={activeSubTab === 'perfiles'}
            onClick={() => setActiveSubTab('perfiles')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-extrabold cursor-pointer transition-colors ${
              activeSubTab === 'perfiles'
                ? 'bg-blue-600 text-white shadow-xs'
                : isDark
                  ? 'bg-transparent text-slate-300 hover:text-white'
                  : 'bg-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Perfiles ({preview.perfiles.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            id={`${idPrefix}-tab-herrajes`}
            data-brand-preview-btn="true"
            aria-selected={activeSubTab === 'herrajes'}
            onClick={() => setActiveSubTab('herrajes')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-extrabold cursor-pointer transition-colors ${
              activeSubTab === 'herrajes'
                ? 'bg-emerald-600 text-white shadow-xs'
                : isDark
                  ? 'bg-transparent text-slate-300 hover:text-white'
                  : 'bg-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Herrajes ({preview.herrajes.length})</span>
          </button>
        </div>
      </div>

      {/* Horizontal visual strip */}
      {visibleList.length === 0 ? (
        <div
          className={`text-[11.5px] py-3 px-2 text-center rounded-lg border border-dashed ${
            isDark
              ? 'border-slate-700 text-slate-200'
              : 'border-slate-300 text-slate-600'
          }`}
        >
          No se encontraron {activeSubTab === 'perfiles' ? 'perfiles' : 'herrajes'} registrados para esta combinación.
        </div>
      ) : (
        <div
          id={`${idPrefix}-cards`}
          className="flex gap-2 overflow-x-auto pb-1.5 snap-x snap-mandatory"
        >
          {visibleList.map((entry, idx) => {
            const isSelected = selectedSet.has(entry.item.id) || selectedSet.has(entry.item.clave);
            return (
              <div
                key={`${entry.kind}-${entry.item.id}-${idx}`}
                data-preview-card-kind={entry.kind}
                data-preview-card-brand={entry.item.brandId}
                data-preview-card-selected={isSelected ? 'true' : 'false'}
                className={`relative shrink-0 w-[132px] sm:w-[144px] snap-start rounded-xl border p-1.5 flex flex-col gap-1 transition-all ${
                  isSelected
                    ? isDark
                      ? 'border-emerald-400 bg-emerald-950/60 ring-1 ring-emerald-400/50'
                      : 'border-emerald-500 bg-emerald-50 ring-1 ring-emerald-400/60'
                    : isDark
                      ? 'border-slate-700/90 bg-slate-900/90 hover:border-sky-400/70'
                      : 'border-slate-200 bg-white hover:border-blue-400'
                }`}
              >
                {/* Visual click target to enlarge */}
                <button
                  type="button"
                  data-brand-preview-btn="true"
                  data-preserve-light="true"
                  onClick={() => setZoomEntry(entry)}
                  aria-label={`Ampliar ${entry.item.clave} ${entry.item.nombre}`}
                  className="w-full h-[68px] rounded-lg bg-white border border-slate-200 flex items-center justify-center p-1 overflow-hidden cursor-pointer relative group"
                >
                  {renderThumb(entry, false)}
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1 right-1 w-5 h-5 rounded-md bg-slate-900/75 text-white inline-flex items-center justify-center opacity-80 group-hover:opacity-100"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </span>
                </button>

                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`text-[9.5px] font-extrabold truncate px-1.5 py-0.5 rounded-md ${
                      entry.kind === 'perfil'
                        ? isDark
                          ? 'bg-sky-500/20 text-sky-200'
                          : 'bg-blue-50 text-blue-700'
                        : isDark
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {entry.roleLabel}
                  </span>
                  {onToggleSelectItem && (
                    <button
                      type="button"
                      data-brand-preview-btn="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSelectItem(buildSelectionPayload(entry));
                      }}
                      title={isSelected ? 'Quitar selección' : selectActionLabel}
                      aria-label={
                        isSelected
                          ? `Quitar ${entry.item.nombre}`
                          : `Seleccionar ${entry.item.nombre}`
                      }
                      className={`w-6 h-6 rounded-lg inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                          : isDark
                            ? 'bg-slate-800 hover:bg-blue-600 text-slate-200 hover:text-white border border-slate-600'
                            : 'bg-slate-100 hover:bg-blue-600 text-slate-700 hover:text-white border border-slate-300'
                      }`}
                    >
                      {isSelected ? (
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  data-brand-preview-btn="true"
                  onClick={() => setZoomEntry(entry)}
                  className="text-left cursor-pointer min-w-0 bg-transparent p-0 border-0"
                >
                  <div
                    className={`text-[10.5px] font-black font-mono truncate ${
                      isDark ? 'text-sky-300' : 'text-blue-700'
                    }`}
                  >
                    {entry.item.clave}
                  </div>
                  <div
                    className={`text-[11px] font-bold leading-tight line-clamp-2 ${
                      isDark ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    {entry.item.nombre}
                  </div>
                  <div
                    className={`text-[9.5px] truncate mt-0.5 ${
                      isDark ? 'text-slate-200' : 'text-slate-600'
                    }`}
                  >
                    {entry.item.brandLabel}
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Zoom / Quick Select Portal Modal */}
      {zoomEntry && typeof document !== 'undefined' &&
        createPortal(
          <div
            id={`${idPrefix}-zoom-modal`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${idPrefix}-zoom-title`}
            onClick={() => setZoomEntry(null)}
            className="fixed inset-0 z-[10090] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          >
            <div
              data-preserve-light="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[460px] rounded-2xl bg-white text-slate-900 border border-slate-300 shadow-2xl overflow-hidden"
            >
              <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50">
                <div className="min-w-0">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
                    {zoomEntry.item.brandLabel} · {zoomEntry.roleLabel}
                  </div>
                  <h3
                    id={`${idPrefix}-zoom-title`}
                    className="m-0 text-[16px] font-black text-slate-900 leading-tight"
                  >
                    {zoomEntry.item.clave} — {zoomEntry.item.nombre}
                  </h3>
                </div>
                <button
                  type="button"
                  id={`${idPrefix}-zoom-close`}
                  onClick={() => setZoomEntry(null)}
                  aria-label="Cerrar vista ampliada"
                  className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 inline-flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 flex flex-col gap-3">
                <div className="w-full min-h-[180px] max-h-[280px] rounded-xl border border-slate-200 bg-white flex items-center justify-center p-3 overflow-hidden">
                  {renderThumb(zoomEntry, true)}
                </div>

                <div className="grid grid-cols-2 gap-2 text-[12px]">
                  <div className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-2">
                    <span className="block text-[10.5px] font-bold text-slate-500 uppercase">
                      Línea / Serie
                    </span>
                    <span className="font-extrabold text-slate-900">
                      {zoomEntry.item.linea || zoomEntry.item.serie || preview.lineaLabel}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-2">
                    <span className="block text-[10.5px] font-bold text-slate-500 uppercase">
                      Presentación / Cotas
                    </span>
                    <span className="font-extrabold text-slate-900">
                      {formatOfficialDimensionsLabel(zoomEntry.item.dimensions) ||
                        zoomEntry.item.largoUnidad ||
                        'Estándar'}
                    </span>
                  </div>
                </div>

                {zoomEntry.item.uso && (
                  <p className="m-0 text-[12px] text-slate-600 leading-relaxed">
                    {zoomEntry.item.uso}
                  </p>
                )}

                {zoomEntry.item.notasTaller && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[12px] font-bold text-amber-900">
                    Nota técnica: {zoomEntry.item.notasTaller}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setZoomEntry(null)}
                    className="min-h-[40px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[12.5px] font-extrabold cursor-pointer"
                  >
                    Cerrar
                  </button>
                  {onToggleSelectItem && (
                    <button
                      type="button"
                      id={`${idPrefix}-zoom-select-btn`}
                      onClick={() => {
                        onToggleSelectItem(buildSelectionPayload(zoomEntry));
                        setZoomEntry(null);
                      }}
                      className={`inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl text-white text-[12.5px] font-extrabold cursor-pointer shadow-sm ${
                        selectedSet.has(zoomEntry.item.id) || selectedSet.has(zoomEntry.item.clave)
                          ? 'bg-slate-700 hover:bg-slate-800'
                          : 'bg-emerald-600 hover:bg-emerald-700'
                      }`}
                    >
                      {selectedSet.has(zoomEntry.item.id) ||
                      selectedSet.has(zoomEntry.item.clave) ? (
                        <>
                          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Quitar de la partida</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{selectActionLabel}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
