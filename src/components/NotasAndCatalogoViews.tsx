import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  ChevronRight,
  ExternalLink,
  Grid2x2,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  PencilLine,
  Plus,
  RefreshCw,
  Ruler,
  Search,
  ShieldCheck,
  Table2,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  AperturaVentanaId,
  LINEAS_CONFIG,
  LineaId,
  PerfilCatalogoId,
} from '../utils/alumineroLogic';
import {
  compressImageToDataUrl,
  DEFAULT_CATALOG_VERSION,
  getPerfilFotoUrl,
  loadGlobalCatalogCache,
  loadGlobalCatalogCacheAsync,
  loadLocalCatalogVersion,
  NotaObra,
  PerfilFotosMap,
  saveGlobalCatalogCache,
  saveLocalCatalogVersion,
} from '../utils/storageHelpers';
import { PerfilSectionSvg } from './PerfilSectionSvg';
import { OfficialProfileSvg } from './OfficialProfileSvg';
import { PuertaBatienteSerie3SpecCard } from './PuertaBatienteSerie3SpecCard';
import { PUERTA_BATIENTE_SERIE_3_SERIE_LABEL } from '../utils/extrusionesNacionalData';
import { PhotoPickerButtons } from './PhotoPickerButtons';
import {
  DEFAULT_CATALOG_VIGENCIA_LABEL,
  OFFICIAL_EUROALUM_CUT_TABLES,
} from '../utils/officialCatalog2026';
import {
  fetchCloudCatalogFromServerRaw,
  fetchCloudCatalogHerrajes,
  fetchCloudCatalogPerfiles,
  fetchGlobalCatalogSnapshot,
  fetchGlobalCatalogVersion,
} from '../utils/catalogCloudService';
import {
  FIRESTORE_QUOTA_NOTICE_EVENT,
  hasFreshSmartCacheSync,
  isFirestoreQuotaCircuitOpen,
  isFirestoreQuotaExceededError,
  QUOTA_EXCEEDED_FRIENDLY_MESSAGE,
} from '../utils/smartFirestoreCache';
import {
  formatCatalogVersionBadge,
  resolveCatalogItemImageSrc,
  shouldDownloadGlobalCatalog,
} from '../utils/catalogGlobalLogic';
import {
  buildBrandsForCategory,
  buildMainCategoryCounts,
  buildSubfamiliasForSelection,
  buildUnifiedCatalogItems,
  CATALOG_MAIN_CATEGORIES,
  CatalogMainCategoryId,
  CatalogSortMode,
  CloudCatalogHerrajeDoc,
  CloudCatalogPerfilDoc,
  computeRawCatalogServerBreakdown,
  filterGuidedCatalog,
  formatCatalogDimensions,
  formatRawCatalogServerBreakdown,
  normalizeCatalogBrand,
  RawServerCatalogBreakdown,
  sortCatalogItems,
  UnifiedCatalogItem,
} from '../utils/catalogFilterHelpers';
import { MisLineasQuickBar } from './MisLineasSelector';
import {
  filterAndSortLineaIds,
  filterAndSortUnifiedCatalog,
  WorkLineId,
} from '../utils/misLineasLogic';

interface OfficialCatalogJsonLink {
  titulo: string;
  url: string;
  tipo: string;
}

interface OfficialCatalogJsonBrand {
  id: string;
  marca: string;
  linea: string;
  resumen: string;
  enlacesOficiales: OfficialCatalogJsonLink[];
}

interface OfficialCatalogJsonPayload {
  version: string;
  actualizado: string;
  nota?: string;
  marcas: OfficialCatalogJsonBrand[];
}

function useDebouncedValue<T>(value: T, delayMs: number = 200): T {
  const [debounced, setDebounced] = useState<T>(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

// ============================================================================
// NOTAS DE OBRA VIEW (Cuadrícula Compacta + Editor/Lista + Lectura + Modal)
// ============================================================================

interface NotasProps {
  notas: NotaObra[];
  onAddNota: (nota: Omit<NotaObra, 'id' | 'fecha'>) => void;
  onUpdateNota?: (nota: NotaObra) => void;
  onDeleteNota: (id: string) => void;
  onConvertirNota: (nota: NotaObra) => void;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

type NotasViewMode = 'cuadricula' | 'editor' | 'lectura';

const APERTURA_OPTIONS: Array<{ value: AperturaVentanaId; label: string }> = [
  { value: 'corrediza', label: 'Corrediza' },
  { value: 'fija', label: 'Fija (Fijo 3")' },
  { value: 'proteccion', label: 'Ventana de Protección' },
  { value: 'guillotina', label: 'Guillotina' },
  { value: 'abatible', label: 'Abatible vertical' },
  { value: 'proyeccion', label: 'Proyección' },
  { value: 'banderola', label: 'Banderola' },
  { value: 'oscilobatiente', label: 'Oscilobatiente' },
  { value: 'plegable', label: 'Plegable / tipo libro' },
];

export const NotasView: React.FC<NotasProps> = ({
  notas,
  onAddNota,
  onUpdateNota,
  onDeleteNota,
  onConvertirNota,
  onShowToast,
}) => {
  const [viewMode, setViewMode] = useState<NotasViewMode>('cuadricula');

  // Create form state (shared by Editor view and Quick-New modal)
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [lineaHint, setLineaHint] = useState<LineaId | ''>('');
  const [aperturaHint, setAperturaHint] = useState<AperturaVentanaId | ''>('');
  const [anchoCm, setAnchoCm] = useState<string>('');
  const [altoCm, setAltoCm] = useState<string>('');
  const [fotoDataUrl, setFotoDataUrl] = useState<string | undefined>(undefined);
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);

  // Detail / Edit modal state when tapping a card
  const [editingNotaId, setEditingNotaId] = useState<string | null>(null);
  const [editTitulo, setEditTitulo] = useState('');
  const [editTexto, setEditTexto] = useState('');
  const [editLineaHint, setEditLineaHint] = useState<LineaId | ''>('');
  const [editAperturaHint, setEditAperturaHint] = useState<AperturaVentanaId | ''>('');
  const [editAnchoCm, setEditAnchoCm] = useState('');
  const [editAltoCm, setEditAltoCm] = useState('');
  const [editFotoDataUrl, setEditFotoDataUrl] = useState<string | undefined>(undefined);

  const editingNota = useMemo(
    () => (editingNotaId ? notas.find((n) => n.id === editingNotaId) ?? null : null),
    [editingNotaId, notas]
  );

  const openNotaEditor = (nota: NotaObra) => {
    setEditingNotaId(nota.id);
    setEditTitulo(nota.titulo || '');
    setEditTexto(nota.texto || '');
    setEditLineaHint(nota.lineaHint || '');
    setEditAperturaHint(nota.aperturaHint || '');
    setEditAnchoCm(nota.anchoCm ? String(nota.anchoCm) : '');
    setEditAltoCm(nota.altoCm ? String(nota.altoCm) : '');
    setEditFotoDataUrl(nota.fotoDataUrl);
  };

  const closeNotaEditor = () => {
    setEditingNotaId(null);
  };

  const handlePhotoFile = async (file: File, target: 'create' | 'edit') => {
    try {
      const url = await compressImageToDataUrl(file, 600, 0.78);
      if (target === 'edit') {
        setEditFotoDataUrl(url);
      } else {
        setFotoDataUrl(url);
      }
      onShowToast('Foto adjuntada a la nota (máx. 600 px JPEG)');
    } catch {
      onShowToast('No se pudo cargar la foto');
    }
  };

  const handleSaveNew = (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim() && !texto.trim()) {
      onShowToast('Escribe un título o nota primero');
      return;
    }
    onAddNota({
      titulo: titulo.trim() || 'Nota de Obra',
      texto: texto.trim(),
      fotoDataUrl,
      lineaHint: lineaHint || undefined,
      aperturaHint: aperturaHint || undefined,
      anchoCm: anchoCm ? Math.max(20, Number(anchoCm) || 0) : undefined,
      altoCm: altoCm ? Math.max(20, Number(altoCm) || 0) : undefined,
    });
    setTitulo('');
    setTexto('');
    setLineaHint('');
    setAperturaHint('');
    setAnchoCm('');
    setAltoCm('');
    setFotoDataUrl(undefined);
    setCreateModalOpen(false);
    onShowToast('Nota guardada', true);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNota) return;
    if (!editTitulo.trim() && !editTexto.trim()) {
      onShowToast('Escribe un título o contenido antes de guardar');
      return;
    }
    const updated: NotaObra = {
      ...editingNota,
      titulo: editTitulo.trim() || 'Nota de Obra',
      texto: editTexto.trim(),
      fotoDataUrl: editFotoDataUrl,
      lineaHint: editLineaHint || undefined,
      aperturaHint: editAperturaHint || undefined,
      anchoCm: editAnchoCm ? Math.max(20, Number(editAnchoCm) || 0) : undefined,
      altoCm: editAltoCm ? Math.max(20, Number(editAltoCm) || 0) : undefined,
    };
    if (onUpdateNota) {
      onUpdateNota(updated);
      onShowToast('Nota actualizada', true);
    }
    closeNotaEditor();
  };

  const renderCreateFormFields = () => (
    <>
      <div>
        <label htmlFor="inp-nota-titulo" className="block text-[12px] font-bold text-slate-600 mb-1">
          Obra / Ubicación
        </label>
        <input
          id="inp-nota-titulo"
          type="text"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder="Ej. Casa Sr. Martínez — Recámara principal"
          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-[14px] font-semibold text-slate-900"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label htmlFor="sel-nota-linea" className="block text-[11.5px] font-bold text-slate-600 mb-1">
            Línea (opcional)
          </label>
          <select
            id="sel-nota-linea"
            value={lineaHint}
            onChange={(e) => setLineaHint(e.target.value as LineaId | '')}
            className="w-full min-h-[40px] rounded-xl border border-slate-300 px-2.5 text-[12.5px] font-semibold bg-white text-slate-900"
          >
            <option value="">Detectar automáticamente del texto</option>
            {Object.values(LINEAS_CONFIG).map((l) => (
              <option key={l.id} value={l.id}>
                {l.nombre}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="sel-nota-apertura" className="block text-[11.5px] font-bold text-slate-600 mb-1">
            Tipo de ventana (opcional)
          </label>
          <select
            id="sel-nota-apertura"
            value={aperturaHint}
            onChange={(e) => setAperturaHint(e.target.value as AperturaVentanaId | '')}
            className="w-full min-h-[40px] rounded-xl border border-slate-300 px-2.5 text-[12.5px] font-semibold bg-white text-slate-900"
          >
            <option value="">Detectar automáticamente del texto</option>
            {APERTURA_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label htmlFor="inp-nota-ancho" className="block text-[11.5px] font-bold text-slate-600 mb-1">
            Ancho cm (opcional)
          </label>
          <input
            id="inp-nota-ancho"
            type="number"
            min={20}
            value={anchoCm}
            onChange={(e) => setAnchoCm(e.target.value)}
            placeholder="Ej. 145"
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 mono text-[13px] text-slate-900 tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="inp-nota-alto" className="block text-[11.5px] font-bold text-slate-600 mb-1">
            Alto cm (opcional)
          </label>
          <input
            id="inp-nota-alto"
            type="number"
            min={20}
            value={altoCm}
            onChange={(e) => setAltoCm(e.target.value)}
            placeholder="Ej. 120"
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 mono text-[13px] text-slate-900 tabular-nums"
          />
        </div>
      </div>

      <div>
        <label htmlFor="inp-nota-texto" className="block text-[12px] font-bold text-slate-600 mb-1">
          Medidas y observaciones
        </label>
        <textarea
          id="inp-nota-texto"
          rows={3}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Ej. Ventana corrediza 145 x 120 cm en blanco con vidrio filtrasol, o cancel para baño 150 x 190 cm."
          className="w-full rounded-xl border border-slate-300 bg-white p-3 text-[13.5px] text-slate-900"
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[12px] font-bold text-slate-600">Foto de Campo (opcional)</span>
          {fotoDataUrl && (
            <button
              type="button"
              onClick={() => setFotoDataUrl(undefined)}
              className="text-[11.5px] text-rose-600 font-bold hover:underline cursor-pointer"
            >
              Quitar foto
            </button>
          )}
        </div>
        {fotoDataUrl && (
          <img
            src={fotoDataUrl}
            alt="Vista previa nota"
            className="mb-2 max-h-32 rounded-xl border border-slate-200 object-cover"
          />
        )}
        <PhotoPickerButtons
          compact
          onSelectFile={(file) => void handlePhotoFile(file, 'create')}
        />
      </div>

      <button
        type="submit"
        className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[14px] cursor-pointer transition-colors"
      >
        Guardar Nota
      </button>
    </>
  );

  return (
    <section id="view-notas" className="screen-animate">
      {/* Header + View Mode Switcher */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="m-0 text-[21px] font-extrabold text-slate-900 dark:text-white">Notas de Obra</h1>
          <p className="m-0 text-[12.5px] text-slate-600 dark:text-slate-300 tabular-nums">
            {notas.length} {notas.length === 1 ? 'apunte guardado' : 'apuntes guardados'} · Toca cualquier nota para abrirla, editarla o cotizarla
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Vista de Notas de Obra"
            className="inline-flex items-center rounded-xl bg-slate-900/90 border border-slate-700 p-1 gap-1"
          >
            <button
              type="button"
              id="btn-notas-vista-cuadricula"
              aria-pressed={viewMode === 'cuadricula'}
              onClick={() => setViewMode('cuadricula')}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg text-[12px] font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
                viewMode === 'cuadricula'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Cuadrícula</span>
            </button>
            <button
              type="button"
              id="btn-notas-vista-editor"
              aria-pressed={viewMode === 'editor'}
              onClick={() => setViewMode('editor')}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg text-[12px] font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
                viewMode === 'editor'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <List className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Lista y Editor</span>
            </button>
            <button
              type="button"
              id="btn-notas-modo-lectura"
              aria-pressed={viewMode === 'lectura'}
              onClick={() => setViewMode(viewMode === 'lectura' ? 'cuadricula' : 'lectura')}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg text-[12px] font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
                viewMode === 'lectura'
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Lectura</span>
            </button>
          </div>

          {viewMode !== 'editor' && (
            <button
              type="button"
              id="btn-notas-nueva-rapida"
              onClick={() => setCreateModalOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[12.5px] font-extrabold cursor-pointer shadow-sm transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Nueva nota</span>
            </button>
          )}
        </div>
      </div>

      {/* 1. VISTA DE CUADRÍCULA COMPACTA (2 cols en celular, 3 cols en pantalla grande) */}
      {viewMode === 'cuadricula' && (
        <div
          id="notas-compact-grid-container"
          className="bg-white text-[#1E293B] border border-slate-300 rounded-[20px] p-3.5 sm:p-5 shadow-xl"
        >
          {notas.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-slate-300 rounded-2xl bg-slate-50">
              <p className="m-0 text-[14.5px] font-extrabold text-slate-800">
                Todavía no tienes notas de obra guardadas.
              </p>
              <p className="m-0 mt-1 text-[12.5px] text-slate-500">
                Registra medidas, observaciones y fotos en campo para consultarlas en cuadrícula o convertirlas a cotización.
              </p>
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-extrabold cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Crear primera nota</span>
              </button>
            </div>
          ) : (
            <div
              id="notas-compact-grid"
              className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3.5"
            >
              {notas.map((n) => {
                const metaParts: string[] = [];
                if (n.lineaHint) metaParts.push(LINEAS_CONFIG[n.lineaHint]?.nombre || n.lineaHint);
                if (n.anchoCm || n.altoCm) metaParts.push(`${n.anchoCm || '?'}×${n.altoCm || '?'} cm`);
                if (n.fotoDataUrl) metaParts.push('Foto');

                return (
                  <button
                    key={n.id}
                    type="button"
                    data-nota-compact-card="true"
                    onClick={() => openNotaEditor(n)}
                    className="group text-left rounded-2xl border border-slate-200 hover:border-blue-500 bg-slate-50 p-3 sm:p-3.5 flex flex-col justify-between gap-2 transition-all cursor-pointer shadow-xs hover:shadow-md focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <div className="flex flex-col gap-1.5 min-w-0 w-full">
                      <h2 className="m-0 text-[13.5px] sm:text-[14.5px] font-extrabold text-slate-900 leading-snug line-clamp-2 group-hover:text-blue-700 transition-colors">
                        {n.titulo || 'Nota de Obra'}
                      </h2>

                      <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 tabular-nums">
                        <Calendar className="w-3 h-3 shrink-0 text-slate-400" aria-hidden="true" />
                        <span className="truncate">{n.fecha}</span>
                      </div>

                      {n.texto ? (
                        <p className="m-0 mt-0.5 text-[12px] sm:text-[12.5px] text-slate-600 leading-snug line-clamp-3 whitespace-pre-wrap">
                          {n.texto}
                        </p>
                      ) : (
                        <p className="m-0 mt-0.5 text-[12px] text-slate-400 italic">
                          Sin texto adicional
                        </p>
                      )}

                      {n.fotoDataUrl && (
                        <div className="mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white">
                          <img
                            src={n.fotoDataUrl}
                            alt={n.titulo}
                            className="w-full h-20 sm:h-24 object-cover"
                            loading="lazy"
                          />
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-1.5 w-full">
                      <span className="text-[11px] font-bold text-slate-500 truncate tabular-nums">
                        {metaParts.length > 0 ? metaParts.join(' · ') : 'Apunte general'}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-blue-700 shrink-0">
                        <span>Abrir</span>
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 2. MODO LECTURA AMPLIADA */}
      {viewMode === 'lectura' && (
        <div
          id="notas-modo-lectura-view"
          className="bg-white text-[#1E293B] border border-slate-300 rounded-[20px] p-4 sm:p-6 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="m-0 text-[17px] font-extrabold text-slate-900">
                  Apuntes de Obra ({notas.length})
                </h2>
                <span className="text-[11.5px] font-semibold text-slate-500">
                  Lectura ampliada · Toca editar o convierte cualquier nota a cotización
                </span>
              </div>
            </div>
            <button
              type="button"
              id="btn-notas-salir-lectura"
              onClick={() => setViewMode('cuadricula')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-[12px] font-extrabold cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ver cuadrícula</span>
            </button>
          </div>

          {notas.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-slate-300 rounded-2xl bg-slate-50">
              <p className="m-0 text-[14px] font-bold text-slate-700">
                Todavía no tienes notas de obra guardadas.
              </p>
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="mt-4 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-extrabold cursor-pointer"
              >
                + Crear primera nota
              </button>
            </div>
          ) : (
            <div
              id="notas-modo-lectura-grid"
              className="grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              {notas.map((n) => (
                <article
                  key={n.id}
                  data-nota-reading-card="true"
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 flex flex-col justify-between gap-3.5"
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-2.5">
                      <h3 className="m-0 text-[16px] font-extrabold text-slate-900 leading-snug">
                        {n.titulo}
                      </h3>
                      <span className="inline-flex items-center gap-1 text-slate-500 text-[11px] font-bold shrink-0 tabular-nums">
                        <Calendar className="w-3 h-3 text-slate-400" aria-hidden="true" />
                        {n.fecha}
                      </span>
                    </div>

                    {(n.lineaHint || n.aperturaHint || n.anchoCm || n.altoCm) && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-bold text-blue-800 tabular-nums">
                        {n.lineaHint && <span>{LINEAS_CONFIG[n.lineaHint]?.nombre || n.lineaHint}</span>}
                        {n.aperturaHint && (
                          <span className="capitalize text-slate-700">· {n.aperturaHint}</span>
                        )}
                        {(n.anchoCm || n.altoCm) && (
                          <span className="inline-flex items-center gap-1 text-emerald-800 mono">
                            <Ruler className="w-3 h-3" aria-hidden="true" />
                            {n.anchoCm || '?'} × {n.altoCm || '?'} cm
                          </span>
                        )}
                      </div>
                    )}

                    {n.texto && (
                      <p className="m-0 text-[14px] text-slate-700 leading-relaxed whitespace-pre-wrap bg-white rounded-xl border border-slate-200 p-3">
                        {n.texto}
                      </p>
                    )}

                    {n.fotoDataUrl && (
                      <img
                        src={n.fotoDataUrl}
                        alt={n.titulo}
                        className="w-full max-h-60 rounded-xl border border-slate-200 object-cover bg-white"
                      />
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openNotaEditor(n)}
                      className="min-h-[40px] px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-[12.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <PencilLine className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onConvertirNota(n)}
                      className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12.5px] font-extrabold cursor-pointer transition-colors"
                    >
                      Convertir a Cotización
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. VISTA LISTA Y EDITOR CLÁSICA */}
      {viewMode === 'editor' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5 items-start">
          <form
            onSubmit={handleSaveNew}
            className="bg-white text-[#1E293B] border border-slate-300 rounded-[18px] p-4 sm:p-5 shadow-xl flex flex-col gap-3"
          >
            <h2 className="m-0 text-[17px] font-extrabold">Nueva Nota Rápida</h2>
            {renderCreateFormFields()}
          </form>

          <div className="bg-white text-[#1E293B] border border-slate-300 rounded-[18px] p-4 sm:p-5 shadow-xl">
            <h2 className="m-0 text-[17px] font-extrabold mb-3 tabular-nums">
              Apuntes Guardados ({notas.length})
            </h2>
            {notas.length === 0 ? (
              <p className="text-[12.5px] text-slate-600 p-5 text-center border border-dashed border-slate-300 rounded-xl">
                Sin notas guardadas todavía.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {notas.map((n) => (
                  <div key={n.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openNotaEditor(n)}
                        className="text-left flex-1 min-w-0 cursor-pointer group"
                      >
                        <strong className="block text-[14px] text-[#1E293B] group-hover:text-blue-700">
                          {n.titulo}
                        </strong>
                        <span className="text-[11px] text-slate-500 tabular-nums">{n.fecha}</span>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openNotaEditor(n)}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[12px] font-bold cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteNota(n.id)}
                          className="px-2.5 py-1 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-600 text-[12px] font-bold cursor-pointer"
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                    {(n.lineaHint || n.aperturaHint || n.anchoCm || n.altoCm) && (
                      <div className="mt-1.5 text-[11.5px] font-bold text-blue-700 mono tabular-nums">
                        {n.lineaHint ? LINEAS_CONFIG[n.lineaHint]?.nombre : 'Auto'} ·{' '}
                        {n.aperturaHint || 'auto'} · {n.anchoCm || '?'}×{n.altoCm || '?'} cm
                      </div>
                    )}
                    {n.texto && (
                      <p className="text-[13px] text-slate-700 mt-1.5 mb-0 whitespace-pre-wrap">
                        {n.texto}
                      </p>
                    )}
                    {n.fotoDataUrl && (
                      <img
                        src={n.fotoDataUrl}
                        alt={n.titulo}
                        className="mt-2.5 max-h-44 rounded-lg border border-slate-200 object-cover"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onConvertirNota(n)}
                      className="w-full min-h-[40px] mt-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12.5px] font-extrabold cursor-pointer"
                    >
                      Convertir a Cotización en 1 Clic
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL CREAR NUEVA NOTA (desde Cuadrícula / Lectura) */}
      {createModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="nota-create-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Nueva nota de obra"
            onClick={() => setCreateModalOpen(false)}
            className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          >
            <form
              onSubmit={handleSaveNew}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl bg-white text-slate-900 border border-slate-300 shadow-2xl p-4 sm:p-5 flex flex-col gap-3 my-auto"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <h2 className="m-0 text-[17px] font-extrabold text-slate-900">Nueva Nota de Obra</h2>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  aria-label="Cerrar"
                  className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {renderCreateFormFields()}
            </form>
          </div>,
          document.body
        )}

      {/* MODAL DETALLE Y EDICIÓN COMPLETA DE NOTA */}
      {editingNota &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="nota-detail-edit-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Editar nota ${editingNota.titulo}`}
            onClick={closeNotaEditor}
            className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          >
            <form
              onSubmit={handleSaveEdit}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl rounded-2xl bg-white text-slate-900 border border-slate-300 shadow-2xl p-4 sm:p-6 flex flex-col gap-3 my-auto max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-200">
                <div>
                  <h2 className="m-0 text-[17px] font-extrabold text-slate-900">
                    Detalle y Edición de Nota
                  </h2>
                  <span className="text-[11.5px] font-semibold text-slate-500 tabular-nums">
                    Creada: {editingNota.fecha}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={closeNotaEditor}
                  aria-label="Cerrar detalle de nota"
                  className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label htmlFor="edit-nota-titulo" className="block text-[12px] font-bold text-slate-600 mb-1">
                  Obra / Ubicación
                </label>
                <input
                  id="edit-nota-titulo"
                  type="text"
                  value={editTitulo}
                  onChange={(e) => setEditTitulo(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-[14px] font-bold text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="edit-nota-linea" className="block text-[11.5px] font-bold text-slate-600 mb-1">
                    Línea
                  </label>
                  <select
                    id="edit-nota-linea"
                    value={editLineaHint}
                    onChange={(e) => setEditLineaHint(e.target.value as LineaId | '')}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-2.5 text-[12.5px] font-semibold bg-white text-slate-900"
                  >
                    <option value="">Detectar automáticamente</option>
                    {Object.values(LINEAS_CONFIG).map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.nombre}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-nota-apertura" className="block text-[11.5px] font-bold text-slate-600 mb-1">
                    Tipo de ventana
                  </label>
                  <select
                    id="edit-nota-apertura"
                    value={editAperturaHint}
                    onChange={(e) => setEditAperturaHint(e.target.value as AperturaVentanaId | '')}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-2.5 text-[12.5px] font-semibold bg-white text-slate-900"
                  >
                    <option value="">Detectar automáticamente</option>
                    {APERTURA_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="edit-nota-ancho" className="block text-[11.5px] font-bold text-slate-600 mb-1">
                    Ancho (cm)
                  </label>
                  <input
                    id="edit-nota-ancho"
                    type="number"
                    min={20}
                    value={editAnchoCm}
                    onChange={(e) => setEditAnchoCm(e.target.value)}
                    placeholder="Ej. 145"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 mono text-[13px] tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="edit-nota-alto" className="block text-[11.5px] font-bold text-slate-600 mb-1">
                    Alto (cm)
                  </label>
                  <input
                    id="edit-nota-alto"
                    type="number"
                    min={20}
                    value={editAltoCm}
                    onChange={(e) => setEditAltoCm(e.target.value)}
                    placeholder="Ej. 120"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 mono text-[13px] tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-nota-texto" className="block text-[12px] font-bold text-slate-600 mb-1">
                  Texto completo y medidas
                </label>
                <textarea
                  id="edit-nota-texto"
                  rows={5}
                  value={editTexto}
                  onChange={(e) => setEditTexto(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white p-3 text-[13.5px] text-slate-900 leading-relaxed"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[12px] font-bold text-slate-600 inline-flex items-center gap-1">
                    <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    Foto de Campo
                  </span>
                  {editFotoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setEditFotoDataUrl(undefined)}
                      className="text-[11.5px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Quitar foto
                    </button>
                  )}
                </div>
                {editFotoDataUrl && (
                  <img
                    src={editFotoDataUrl}
                    alt={editTitulo}
                    className="mb-2 w-full max-h-56 rounded-xl border border-slate-200 object-cover bg-slate-50"
                  />
                )}
                <PhotoPickerButtons
                  compact
                  onSelectFile={(file) => void handlePhotoFile(file, 'edit')}
                />
              </div>

              <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  id="btn-edit-nota-delete"
                  onClick={() => {
                    onDeleteNota(editingNota.id);
                    closeNotaEditor();
                    onShowToast('Nota eliminada');
                  }}
                  className="min-h-[40px] px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[12.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Eliminar</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    id="btn-edit-nota-convert"
                    onClick={() => {
                      const liveNota: NotaObra = {
                        ...editingNota,
                        titulo: editTitulo.trim() || editingNota.titulo,
                        texto: editTexto.trim(),
                        fotoDataUrl: editFotoDataUrl,
                        lineaHint: editLineaHint || undefined,
                        aperturaHint: editAperturaHint || undefined,
                        anchoCm: editAnchoCm ? Math.max(20, Number(editAnchoCm) || 0) : undefined,
                        altoCm: editAltoCm ? Math.max(20, Number(editAltoCm) || 0) : undefined,
                      };
                      onUpdateNota?.(liveNota);
                      closeNotaEditor();
                      onConvertirNota(liveNota);
                    }}
                    className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12.5px] font-extrabold cursor-pointer"
                  >
                    Cotizar nota
                  </button>
                  <button
                    type="submit"
                    id="btn-edit-nota-save"
                    className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-extrabold cursor-pointer"
                  >
                    Guardar cambios
                  </button>
                </div>
              </div>
            </form>
          </div>,
          document.body
        )}
    </section>
  );
};

// ============================================================================
// CATÁLOGO VIEW (Buscador Global + Navegación Guiada en 3 Pasos Unificada)
// ============================================================================

interface CatalogoProps {
  perfilFotos: PerfilFotosMap;
  onOpenPerfilModal: (id: PerfilCatalogoId) => void;
  onUploadPerfilFoto: (id: PerfilCatalogoId, file: File) => void;
  onRemovePerfilFoto: (id: PerfilCatalogoId) => void;
  onCropPerfilFoto?: (id: PerfilCatalogoId, currentSrc: string) => void;
  onOpenSugerencias?: () => void;
  catalogoTab?: 'perfiles' | 'herrajes';
  onChangeCatalogoTab?: (tab: 'perfiles' | 'herrajes') => void;
  catalogVigenciaLabel?: string;
  onSelectLineaFromCatalog?: (linea: LineaId) => void;
  misLineas?: WorkLineId[];
  onOpenMisLineasModal?: () => void;
}

const STEP1_ICONS: Record<CatalogMainCategoryId, React.ComponentType<{ className?: string }>> = {
  perfiles: Layers,
  herrajes: Wrench,
  selladores_viniles_mallas: ShieldCheck,
  vidrios_bano: Grid2x2,
};

const INITIAL_PAGE_SIZE = 24;

const CatalogCropImage: React.FC<{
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
    <div
      className={`w-full ${large ? 'min-h-[160px] max-h-[290px]' : 'h-[118px]'} flex items-center justify-center bg-white rounded-xl p-1.5 overflow-hidden`}
    >
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        data-catalog-real-crop="true"
        onLoad={() => setLoaded(true)}
        onError={onError}
        className={`w-full ${large ? 'max-h-[278px]' : 'h-[106px]'} object-contain transition-opacity duration-200 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
        loading="lazy"
      />
    </div>
  );
};

export const CatalogoView: React.FC<CatalogoProps> = ({
  perfilFotos,
  onUploadPerfilFoto,
  onRemovePerfilFoto,
  onCropPerfilFoto,
  onOpenSugerencias,
  catalogoTab: controlledCatalogoTab,
  onChangeCatalogoTab,
  catalogVigenciaLabel,
  onSelectLineaFromCatalog,
  misLineas = [],
  onOpenMisLineasModal,
}) => {
  // Unified cloud collections (public `catalogo_global` + signed-in `catalogo_perfiles`/`catalogo_herrajes`)
  const [globalPerfiles, setGlobalPerfiles] = useState<CloudCatalogPerfilDoc[]>(() => {
    const cached = loadGlobalCatalogCache();
    return cached?.perfiles || [];
  });
  const [globalHerrajes, setGlobalHerrajes] = useState<CloudCatalogHerrajeDoc[]>(() => {
    const cached = loadGlobalCatalogCache();
    return cached?.herrajes || [];
  });
  const [cloudPerfiles, setCloudPerfiles] = useState<CloudCatalogPerfilDoc[]>([]);
  const [cloudHerrajes, setCloudHerrajes] = useState<CloudCatalogHerrajeDoc[]>([]);
  const [cloudCatalogLoading, setCloudCatalogLoading] = useState<boolean>(false);
  const [syncedCatalogVersion, setSyncedCatalogVersion] = useState<number>(() =>
    Math.max(loadLocalCatalogVersion(), DEFAULT_CATALOG_VERSION)
  );
  const [catalogAutoUpdatedNotice, setCatalogAutoUpdatedNotice] = useState<string | null>(null);
  const [rawServerBreakdown, setRawServerBreakdown] = useState<RawServerCatalogBreakdown | null>(null);
  const [brokenImageUrls, setBrokenImageUrls] = useState<Set<string>>(() => new Set());

  // Official PDF links per normalized brand (loaded from public/catalogos/catalogos-oficiales.json)
  const [officialPdfByBrand, setOfficialPdfByBrand] = useState<
    Record<string, OfficialCatalogJsonLink[]>
  >({});

  // Global Smart Search (top)
  const [globalQuery, setGlobalQuery] = useState<string>('');
  const debouncedGlobalQuery = useDebouncedValue(globalQuery, 180);

  // 3-Step Guided Navigation state
  const [activeCategory, setActiveCategory] = useState<CatalogMainCategoryId>(
    controlledCatalogoTab === 'herrajes' ? 'herrajes' : 'perfiles'
  );
  const [activeBrandId, setActiveBrandId] = useState<string>('all');
  const [activeSubfamilia, setActiveSubfamilia] = useState<string>('all');
  const [visibleLimit, setVisibleLimit] = useState<number>(INITIAL_PAGE_SIZE);

  // Modals
  const [selectedItem, setSelectedItem] = useState<UnifiedCatalogItem | null>(null);
  const [euroalumModalOpen, setEuroalumModalOpen] = useState<boolean>(false);
  const [verTodasLasLineas, setVerTodasLasLineas] = useState<boolean>(false);

  const misLineasSignature = misLineas.join(',');
  useEffect(() => {
    setVerTodasLasLineas(false);
  }, [misLineasSignature]);

  // Sync incoming external tab preference when returning via history navigation
  useEffect(() => {
    if (controlledCatalogoTab === 'perfiles' && activeCategory !== 'perfiles') {
      // Keep user's explicit choice unless navigated explicitly from outside
    }
  }, [controlledCatalogoTab, activeCategory]);

  const [quotaNotice, setQuotaNotice] = useState<string | null>(() =>
    isFirestoreQuotaCircuitOpen() ? QUOTA_EXCEEDED_FRIENDLY_MESSAGE : null
  );

  // Caché local inteligente TTL 12h: lee primero desde IndexedDB/localStorage sin consultar Firestore.
  // Consulta Firestore únicamente si no existe caché local vigente o al presionar "Actualizar Nube".
  const syncGlobalCatalogIfNeeded = useCallback(async (forceDownload: boolean = false) => {
    setCloudCatalogLoading(true);
    try {
      const localVersion = loadLocalCatalogVersion();
      const cached = await loadGlobalCatalogCacheAsync();
      const cachedPerfiles: CloudCatalogPerfilDoc[] = Array.isArray(cached?.snapshot?.perfiles)
        ? cached.snapshot.perfiles
        : [];
      const cachedHerrajes: CloudCatalogHerrajeDoc[] = Array.isArray(cached?.snapshot?.herrajes)
        ? cached.snapshot.herrajes
        : [];
      if (cachedPerfiles.length > 0) {
        setGlobalPerfiles(cachedPerfiles);
      }
      if (cachedHerrajes.length > 0) {
        setGlobalHerrajes(cachedHerrajes);
      }

      const hasCachedItems = cachedPerfiles.length > 0 || cachedHerrajes.length > 0;
      const cacheIsFresh = hasCachedItems && hasFreshSmartCacheSync('catalogo_global');

      if (!forceDownload && cacheIsFresh) {
        const resolvedVer = Math.max(
          localVersion,
          Number(cached?.snapshot?.version || 0),
          DEFAULT_CATALOG_VERSION
        );
        setSyncedCatalogVersion(resolvedVer);
        return;
      }

      const meta = await fetchGlobalCatalogVersion(forceDownload);
      const targetVersion = Math.max(meta.version, DEFAULT_CATALOG_VERSION);
      const needsDownload =
        forceDownload ||
        !hasCachedItems ||
        shouldDownloadGlobalCatalog({
          cloudVersion: targetVersion,
          localVersion,
          hasCachedItems,
        });

      if (needsDownload) {
        const snapshot = await fetchGlobalCatalogSnapshot(forceDownload);
        const appliedVersion = Math.max(snapshot.version, targetVersion, DEFAULT_CATALOG_VERSION);
        if (snapshot.perfiles.length > 0) {
          setGlobalPerfiles(snapshot.perfiles);
          setCloudPerfiles(snapshot.perfiles);
        }
        if (snapshot.herrajes.length > 0) {
          setGlobalHerrajes(snapshot.herrajes);
          setCloudHerrajes(snapshot.herrajes);
        }
        setSyncedCatalogVersion(appliedVersion);
        setBrokenImageUrls(new Set());
        if (snapshot.perfiles.length > 0 || snapshot.herrajes.length > 0) {
          saveGlobalCatalogCache({
            version: appliedVersion,
            updatedAt: snapshot.updatedAt || Date.now(),
            perfiles: snapshot.perfiles,
            herrajes: snapshot.herrajes,
          });
        }
        if (forceDownload) {
          setQuotaNotice(null);
          setCatalogAutoUpdatedNotice(`Catálogo sincronizado (v${appliedVersion})`);
        } else if (localVersion > 0 && appliedVersion > localVersion) {
          setCatalogAutoUpdatedNotice(
            `Catálogo actualizado automáticamente a v${appliedVersion}`
          );
        }
      } else {
        const resolvedVer = Math.max(localVersion, targetVersion, DEFAULT_CATALOG_VERSION);
        setSyncedCatalogVersion(resolvedVer);
        if (localVersion < resolvedVer) {
          saveLocalCatalogVersion(resolvedVer);
        }
      }
    } catch (err) {
      if (isFirestoreQuotaExceededError(err) || isFirestoreQuotaCircuitOpen()) {
        setQuotaNotice(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
      }
      const localVer = loadLocalCatalogVersion();
      const floorVer = Math.max(localVer, DEFAULT_CATALOG_VERSION);
      setSyncedCatalogVersion(floorVer);
      if (localVer < floorVer) saveLocalCatalogVersion(floorVer);
    } finally {
      setCloudCatalogLoading(false);
    }
  }, []);

  const loadCloudCatalogCollections = useCallback(async (forceRefresh: boolean = false) => {
    try {
      const [perfilesDocs, herrajesDocs] = await Promise.all([
        fetchCloudCatalogPerfiles(forceRefresh),
        fetchCloudCatalogHerrajes(forceRefresh),
      ]);
      if (perfilesDocs.length > 0) {
        setCloudPerfiles(perfilesDocs);
      }
      if (herrajesDocs.length > 0) {
        setCloudHerrajes(herrajesDocs);
      }
      if (forceRefresh && !isFirestoreQuotaCircuitOpen()) {
        setQuotaNotice(null);
      }
    } catch (err) {
      if (isFirestoreQuotaExceededError(err) || isFirestoreQuotaCircuitOpen()) {
        setQuotaNotice(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
      }
    }
  }, []);

  const handleManualRefreshCloudCatalog = useCallback(async () => {
    if (cloudCatalogLoading) return;
    setCloudCatalogLoading(true);
    try {
      const serverRes = await fetchCloudCatalogFromServerRaw();
      if (serverRes.perfiles.length > 0 || serverRes.herrajes.length > 0) {
        setCloudPerfiles(serverRes.perfiles);
        setGlobalPerfiles(serverRes.perfiles);
        setCloudHerrajes(serverRes.herrajes);
        setGlobalHerrajes(serverRes.herrajes);
      }
      setRawServerBreakdown(serverRes.breakdown);
      setSyncedCatalogVersion(Math.max(serverRes.version, DEFAULT_CATALOG_VERSION));
      setBrokenImageUrls(new Set());
      setQuotaNotice(null);
      setCatalogAutoUpdatedNotice(`Catálogo sincronizado (v${serverRes.version})`);
    } catch (err) {
      if (isFirestoreQuotaExceededError(err) || isFirestoreQuotaCircuitOpen()) {
        setQuotaNotice(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
      } else {
        await Promise.all([
          syncGlobalCatalogIfNeeded(true),
          loadCloudCatalogCollections(true),
        ]);
      }
    } finally {
      setCloudCatalogLoading(false);
    }
    if (isFirestoreQuotaCircuitOpen()) {
      setQuotaNotice(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
    }
  }, [cloudCatalogLoading, syncGlobalCatalogIfNeeded, loadCloudCatalogCollections]);

  useEffect(() => {
    void syncGlobalCatalogIfNeeded(false);
    void loadCloudCatalogCollections(false);

    const onCloudCatalogUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ fromLocalCacheUpdate?: boolean }>).detail;
      const shouldForce = !detail?.fromLocalCacheUpdate;
      void syncGlobalCatalogIfNeeded(shouldForce);
      void loadCloudCatalogCollections(shouldForce);
    };
    const onQuotaNotice = (ev: Event) => {
      const detail = (ev as CustomEvent<{ message?: string }>).detail;
      setQuotaNotice(detail?.message || QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
    };
    window.addEventListener('aluminero:cloud-catalog-updated', onCloudCatalogUpdated);
    window.addEventListener(FIRESTORE_QUOTA_NOTICE_EVENT, onQuotaNotice);
    return () => {
      window.removeEventListener('aluminero:cloud-catalog-updated', onCloudCatalogUpdated);
      window.removeEventListener(FIRESTORE_QUOTA_NOTICE_EVENT, onQuotaNotice);
    };
  }, [syncGlobalCatalogIfNeeded, loadCloudCatalogCollections]);

  // Load official PDF links from public/catalogos/catalogos-oficiales.json and map by canonical brandId
  useEffect(() => {
    let active = true;
    fetch('/catalogos/catalogos-oficiales.json')
      .then((res) => (res.ok ? (res.json() as Promise<OfficialCatalogJsonPayload>) : null))
      .then((payload) => {
        if (!active || !payload || !Array.isArray(payload.marcas)) return;
        const grouped: Record<string, OfficialCatalogJsonLink[]> = {};
        for (const m of payload.marcas) {
          const { brandId } = normalizeCatalogBrand(m.marca || m.id);
          const links = Array.isArray(m.enlacesOficiales) ? m.enlacesOficiales : [];
          if (links.length === 0) continue;
          const prev = grouped[brandId] || [];
          const seen = new Set(prev.map((l) => l.url));
          for (const link of links) {
            if (link.url && !seen.has(link.url)) {
              prev.push(link);
              seen.add(link.url);
            }
          }
          grouped[brandId] = prev;
        }
        setOfficialPdfByBrand(grouped);
      })
      .catch(() => {
        // Non-blocking fallback if offline
      });
    return () => {
      active = false;
    };
  }, []);

  // Merge public global catalog (`catalogo_global`) + signed-in cloud collections (`catalogo_perfiles`/`catalogo_herrajes`)
  // Deduplicating strictly by identical docId so raw counts never double-count the same cloud document.
  const mergedCloudPerfiles = useMemo(() => {
    const byId = new Map<string, CloudCatalogPerfilDoc>();
    for (const p of globalPerfiles) {
      const k = p.docId || `${p.marca}::${p.serie || ''}::${p.linea || ''}::${p.clave}`;
      byId.set(k, p);
    }
    for (const p of cloudPerfiles) {
      const k = p.docId || `${p.marca}::${p.serie || ''}::${p.linea || ''}::${p.clave}`;
      const prev = byId.get(k);
      byId.set(k, prev ? { ...prev, ...p, recorteUrl: p.recorteUrl || prev.recorteUrl, imageUrl: p.imageUrl || prev.imageUrl, imagenDataUrl: p.imagenDataUrl || prev.imagenDataUrl } : p);
    }
    return Array.from(byId.values());
  }, [cloudPerfiles, globalPerfiles]);

  const mergedCloudHerrajes = useMemo(() => {
    const byId = new Map<string, CloudCatalogHerrajeDoc>();
    for (const h of globalHerrajes) {
      const k = h.docId || `${h.marca}::${h.categoria || ''}::${h.clave}`;
      byId.set(k, h);
    }
    for (const h of cloudHerrajes) {
      const k = h.docId || `${h.marca}::${h.categoria || ''}::${h.clave}`;
      const prev = byId.get(k);
      byId.set(k, prev ? { ...prev, ...h, recorteUrl: h.recorteUrl || prev.recorteUrl, imageUrl: h.imageUrl || prev.imageUrl, imagenDataUrl: h.imagenDataUrl || prev.imagenDataUrl } : h);
    }
    return Array.from(byId.values());
  }, [cloudHerrajes, globalHerrajes]);

  const displayedServerBreakdown = useMemo<RawServerCatalogBreakdown>(() => {
    if (rawServerBreakdown) return rawServerBreakdown;
    return computeRawCatalogServerBreakdown({
      perfilesDocs: mergedCloudPerfiles,
      herrajesDocs: mergedCloudHerrajes,
      source: 'cache',
    });
  }, [rawServerBreakdown, mergedCloudPerfiles, mergedCloudHerrajes]);

  // Public Catalog reads directly from published Firestore items (`catalogo_perfiles`/`catalogo_herrajes` + `config/catalogo_master`)
  // WITHOUT dropping profiles that lack inline images, falling back to local workshop base catalog ONLY if 0 cloud items exist.
  const rawUnifiedItems = useMemo(() => {
    if (mergedCloudPerfiles.length > 0 || mergedCloudHerrajes.length > 0) {
      return buildUnifiedCatalogItems([], mergedCloudPerfiles, mergedCloudHerrajes, {
        includeWorkshopBase: false,
        includeGlassBase: false,
        includeHerrajesBase: false,
        requireValidImage: false,
      });
    }
    if (!cloudCatalogLoading && (quotaNotice || isFirestoreQuotaCircuitOpen())) {
      return buildUnifiedCatalogItems([], [], [], {
        includeWorkshopBase: true,
        includeGlassBase: true,
        includeHerrajesBase: true,
        requireValidImage: false,
      });
    }
    return [];
  }, [mergedCloudPerfiles, mergedCloudHerrajes, cloudCatalogLoading, quotaNotice]);

  const catalogMisLineasRes = useMemo(
    () => filterAndSortUnifiedCatalog(rawUnifiedItems, misLineas, verTodasLasLineas),
    [rawUnifiedItems, misLineas, verTodasLasLineas]
  );

  const unifiedItems = catalogMisLineasRes.items;

  // Step 1 counts
  const categoryCounts = useMemo(() => buildMainCategoryCounts(unifiedItems), [unifiedItems]);

  // Step 2 brands available ONLY inside activeCategory
  const availableBrands = useMemo(
    () => buildBrandsForCategory(unifiedItems, activeCategory),
    [unifiedItems, activeCategory]
  );

  // Keep activeBrandId valid if category changes
  const resolvedBrandId = useMemo(() => {
    if (activeBrandId === 'all') return 'all';
    return availableBrands.some((b) => b.id === activeBrandId) ? activeBrandId : 'all';
  }, [activeBrandId, availableBrands]);

  // Step 3 dynamic Line/Family chips for Step 1 + Step 2
  const availableSubfamilias = useMemo(
    () => buildSubfamiliasForSelection(unifiedItems, activeCategory, resolvedBrandId),
    [unifiedItems, activeCategory, resolvedBrandId]
  );

  const resolvedSubfamilia = useMemo(() => {
    if (activeSubfamilia === 'all') return 'all';
    if (
      activeCategory === 'perfiles' &&
      activeSubfamilia === PUERTA_BATIENTE_SERIE_3_SERIE_LABEL &&
      (resolvedBrandId === 'all' || resolvedBrandId === 'extrusiones-metalicas')
    ) {
      return PUERTA_BATIENTE_SERIE_3_SERIE_LABEL;
    }
    return availableSubfamilias.some((s) => s.id === activeSubfamilia) ? activeSubfamilia : 'all';
  }, [activeCategory, activeSubfamilia, availableSubfamilias, resolvedBrandId]);

  const isGlobalSearchActive = debouncedGlobalQuery.trim().length > 0;

  const isPuertaBatienteSerie3CatalogSelected =
    activeCategory === 'perfiles' &&
    !isGlobalSearchActive &&
    resolvedSubfamilia === PUERTA_BATIENTE_SERIE_3_SERIE_LABEL;

  const isPuertaBatienteSerie3CatalogSearched = useMemo(() => {
    const q = debouncedGlobalQuery.trim().toLowerCase();
    return (
      q.includes('puerta batiente nacional serie 3') ||
      (q.includes('puerta batiente') && q.includes('serie 3'))
    );
  }, [debouncedGlobalQuery]);

  const [sortMode, setSortMode] = useState<CatalogSortMode>('mas_usados');

  // Final filtered and smartly sorted list (⭐ Más usados primero + A-Z, o 🔤 A - Z)
  const filteredItems = useMemo(() => {
    const rawFiltered = filterGuidedCatalog({
      items: unifiedItems,
      mainCategory: activeCategory,
      brandId: resolvedBrandId,
      subfamilia: resolvedSubfamilia,
      globalQuery: debouncedGlobalQuery,
    });
    const isGlobal = debouncedGlobalQuery.trim().length > 0;
    return sortCatalogItems(rawFiltered, sortMode, isGlobal ? undefined : activeCategory);
  }, [unifiedItems, activeCategory, resolvedBrandId, resolvedSubfamilia, debouncedGlobalQuery, sortMode]);

  // Reset visible pagination when selection, query or sort changes
  useEffect(() => {
    setVisibleLimit(INITIAL_PAGE_SIZE);
  }, [activeCategory, resolvedBrandId, resolvedSubfamilia, debouncedGlobalQuery, sortMode]);

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleLimit),
    [filteredItems, visibleLimit]
  );

  const activeBrandMeta = availableBrands.find((b) => b.id === resolvedBrandId) || null;
  const activeBrandPdfLinks =
    resolvedBrandId !== 'all' ? officialPdfByBrand[resolvedBrandId] || [] : [];

  const handleSelectCategory = (catId: CatalogMainCategoryId) => {
    setActiveCategory(catId);
    setActiveBrandId('all');
    setActiveSubfamilia('all');
    if (globalQuery) setGlobalQuery('');
    if (onChangeCatalogoTab) {
      onChangeCatalogoTab(catId === 'perfiles' ? 'perfiles' : 'herrajes');
    }
  };

  const handleSelectBrand = (brandId: string) => {
    setActiveBrandId(brandId);
    setActiveSubfamilia('all');
    if (globalQuery) setGlobalQuery('');
  };

  const handleSelectSubfamilia = (subfamilia: string) => {
    setActiveSubfamilia(subfamilia);
    if (globalQuery) setGlobalQuery('');
  };

  const handleImageLoadError = (failedSrc: string) => {
    setBrokenImageUrls((prev) => {
      if (prev.has(failedSrc)) return prev;
      const next = new Set(prev);
      next.add(failedSrc);
      return next;
    });
  };

  const renderItemThumbnail = (item: UnifiedCatalogItem, large: boolean = false) => {
    const customFoto = item.workshopPerfilId
      ? getPerfilFotoUrl(perfilFotos, item.workshopPerfilId)
      : undefined;

    // Absolute priority: real cropped image (`recorteUrl` / `imageUrl` / `imagenDataUrl`)
    // over custom workshop photos and generic SVG diagrams on every device.
    const realImageSrc = resolveCatalogItemImageSrc(item, customFoto, brokenImageUrls);
    if (realImageSrc) {
      return (
        <CatalogCropImage
          src={realImageSrc}
          alt={`${item.clave} ${item.nombre}`}
          large={large}
          onError={() => handleImageLoadError(realImageSrc)}
        />
      );
    }

    if (item.swatch) {
      return (
        <div
          className={`w-full ${large ? 'h-[180px]' : 'h-[118px]'} rounded-xl border border-slate-200 flex flex-col items-center justify-center p-3 text-center`}
          style={{ background: item.swatch }}
        >
          <span className="text-[12px] font-black text-slate-900 bg-white/85 px-2.5 py-1 rounded-lg shadow-xs">
            {item.espesoresLabel || item.largoUnidad}
          </span>
        </div>
      );
    }

    if (item.workshopPerfilId && item.mainCategory === 'perfiles') {
      return (
        <div
          className={`w-full ${large ? 'h-[220px]' : 'h-[118px]'} flex items-center justify-center bg-slate-50 rounded-xl p-2`}
        >
          <PerfilSectionSvg perfilId={item.workshopPerfilId} size={large ? 180 : 96} />
        </div>
      );
    }

    return (
      <div
        className={`w-full ${large ? 'h-[220px]' : 'h-[118px]'} flex items-center justify-center bg-slate-50 rounded-xl p-2`}
      >
        <OfficialProfileSvg
          archetype={item.svgArchetype}
          clave={item.clave}
          dimensions={item.dimensions}
          size={large ? 190 : 104}
        />
      </div>
    );
  };

  return (
    <section id="view-catalogo" className="screen-animate flex flex-col gap-4">
      {/* Encabezado limpio */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="m-0 text-[21px] sm:text-[23px] font-extrabold text-slate-900 dark:text-white">
              Catálogo Técnico Unificado
            </h1>
            <span
              id="catalog-synced-version-badge"
              data-catalog-version={syncedCatalogVersion}
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-emerald-100 border border-emerald-500/60 text-emerald-950 dark:bg-emerald-500/20 dark:border-emerald-400/50 dark:text-emerald-200 text-[12px] font-black tabular-nums"
            >
              {formatCatalogVersionBadge(syncedCatalogVersion)}
            </span>
          </div>
          <p
            id="catalog-top-subtitle"
            className="m-0 mt-0.5 text-[12.5px] text-slate-600 dark:text-slate-300 tabular-nums"
          >
            {catalogVigenciaLabel || DEFAULT_CATALOG_VIGENCIA_LABEL} · {unifiedItems.length} piezas
            {' · '}
            <span
              id="catalog-raw-server-breakdown"
              data-raw-source={displayedServerBreakdown.source}
              data-raw-perfiles={displayedServerBreakdown.perfiles}
              data-raw-herrajes={displayedServerBreakdown.herrajes}
              data-raw-otros={displayedServerBreakdown.otros}
              title={
                displayedServerBreakdown.detectedPerfilLabels?.length
                  ? `Etiquetas crudas en perfiles: ${displayedServerBreakdown.detectedPerfilLabels.join(' | ')}`
                  : undefined
              }
            >
              {formatRawCatalogServerBreakdown(displayedServerBreakdown)}
            </span>
            {cloudCatalogLoading ? ' · Sincronizando catálogo global...' : ''}
            {catalogAutoUpdatedNotice ? ` · ${catalogAutoUpdatedNotice}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            id="btn-catalogo-refresh-cloud"
            disabled={cloudCatalogLoading}
            onClick={() => void handleManualRefreshCloudCatalog()}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-sky-100 hover:bg-sky-200 disabled:opacity-60 border border-sky-400 text-sky-950 dark:bg-sky-600/25 dark:hover:bg-sky-600/35 dark:border-sky-400/50 dark:text-sky-100 text-[12px] font-extrabold cursor-pointer transition-colors whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 shrink-0 ${cloudCatalogLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{cloudCatalogLoading ? 'Actualizando...' : 'Actualizar Nube'}</span>
          </button>
          <button
            type="button"
            id="btn-catalogo-tablas-euroalum"
            onClick={() => setEuroalumModalOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-600 text-slate-100 text-[12px] font-extrabold cursor-pointer transition-colors whitespace-nowrap"
          >
            <Table2 className="w-4 h-4 shrink-0 text-sky-400" aria-hidden="true" />
            <span>Tablas de corte</span>
          </button>
          {onOpenSugerencias && (
            <button
              type="button"
              id="btn-catalogo-sugerir"
              onClick={onOpenSugerencias}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[12px] font-bold cursor-pointer transition-colors whitespace-nowrap"
            >
              <span>Sugerir pieza</span>
            </button>
          )}
        </div>
      </div>

      {quotaNotice && (
        <div
          id="catalog-quota-notice-banner"
          role="status"
          className="rounded-xl border border-amber-400/50 bg-amber-950/70 px-3.5 py-2.5 text-[12.5px] font-bold text-amber-100 flex items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            <span className="leading-snug">{quotaNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setQuotaNotice(null)}
            className="px-2 py-1 rounded-lg bg-amber-900/70 hover:bg-amber-800 text-amber-100 text-[11px] font-bold cursor-pointer shrink-0"
          >
            Entendido
          </button>
        </div>
      )}

      {/* Barra rápida de Mis Líneas de Trabajo en Catálogo */}
      {onOpenMisLineasModal && (
        <MisLineasQuickBar
          selectedLineas={misLineas}
          showAllLines={verTodasLasLineas}
          onToggleShowAllLines={setVerTodasLasLineas}
          onOpenModal={onOpenMisLineasModal}
          tone="dark"
          contextLabel="Catálogo"
          hiddenCount={catalogMisLineasRes.hiddenCount}
          idPrefix="catalogo-mis-lineas"
        />
      )}

      {/* CONTENEDOR PRINCIPAL UNIFICADO */}
      <div className="bg-white text-slate-900 border border-slate-300 rounded-[20px] p-4 sm:p-5 shadow-xl flex flex-col gap-5">
        {/* BUSCADOR GLOBAL INTELIGENTE + ORDEN RÁPIDO (ARRIBA) */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="input-global-catalog-search"
              className="text-[12px] font-extrabold uppercase tracking-wider text-slate-600"
            >
              Buscador global inteligente
            </label>
            <div
              id="catalog-sort-toggle"
              role="group"
              aria-label="Ordenar catálogo visual"
              className="inline-flex items-center rounded-xl border border-slate-300 bg-slate-100 p-0.5 shadow-2xs"
            >
              <button
                type="button"
                id="btn-catalog-sort-mas-usados"
                aria-pressed={sortMode === 'mas_usados'}
                onClick={() => setSortMode('mas_usados')}
                className={`min-h-[32px] px-2.5 rounded-lg text-[12px] font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
                  sortMode === 'mas_usados'
                    ? 'bg-amber-500 text-slate-950 shadow-xs'
                    : 'bg-transparent text-slate-700 hover:bg-slate-200/80'
                }`}
              >
                ⭐ Más usados
              </button>
              <button
                type="button"
                id="btn-catalog-sort-az"
                aria-pressed={sortMode === 'az'}
                onClick={() => setSortMode('az')}
                className={`min-h-[32px] px-2.5 rounded-lg text-[12px] font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
                  sortMode === 'az'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-transparent text-slate-700 hover:bg-slate-200/80'
                }`}
              >
                🔤 A - Z
              </button>
            </div>
          </div>
          <div className="relative flex items-center">
            <Search
              className="w-4.5 h-4.5 text-slate-400 absolute left-3.5 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="input-global-catalog-search"
              type="search"
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder='Busca por clave, nombre, serie o marca (ej. 7826, Chambrana 3", Carretilla, Silicón)...'
              className="w-full min-h-[46px] pl-10 pr-10 rounded-xl border border-slate-300 focus:border-blue-500 focus:outline-none bg-slate-50 focus:bg-white text-[14px] font-semibold text-slate-900 placeholder:text-slate-400 transition-colors"
            />
            {globalQuery && (
              <button
                type="button"
                id="btn-clear-global-catalog-search"
                onClick={() => setGlobalQuery('')}
                aria-label="Limpiar búsqueda global"
                className="absolute right-2.5 w-8 h-8 rounded-lg hover:bg-slate-200 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {isGlobalSearchActive && (
            <div
              id="catalog-global-search-status"
              className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] font-bold text-blue-800 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2"
            >
              <span className="tabular-nums">
                Búsqueda global activa: {filteredItems.length}{' '}
                {filteredItems.length === 1 ? 'resultado' : 'resultados'} para &ldquo;{debouncedGlobalQuery.trim()}&rdquo; en todo el catálogo
              </span>
              <button
                type="button"
                onClick={() => setGlobalQuery('')}
                className="text-blue-700 hover:underline font-extrabold cursor-pointer"
              >
                Volver a los 3 pasos
              </button>
            </div>
          )}
        </div>

        {/* PASO 1 — SELECTOR PRINCIPAL POR TIPO (4 tarjetas/pestañas claras) */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-extrabold uppercase tracking-wider text-slate-500">
              Paso 1 · Tipo de material
            </span>
          </div>
          <div
            id="catalog-step1-categories"
            role="tablist"
            aria-label="Tipo de material del catálogo"
            className="grid grid-cols-2 lg:grid-cols-4 gap-2.5"
          >
            {CATALOG_MAIN_CATEGORIES.map((cat) => {
              const Icon = STEP1_ICONS[cat.id];
              const isActive = !isGlobalSearchActive && activeCategory === cat.id;
              const count = categoryCounts[cat.id] || 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  id={`btn-cat-step1-${cat.id}`}
                  onClick={() => handleSelectCategory(cat.id)}
                  className={`text-left rounded-2xl border p-3 sm:p-3.5 flex flex-col justify-between gap-2 transition-all cursor-pointer ${
                    isActive
                      ? 'border-blue-500 bg-blue-600 text-white shadow-md'
                      : 'border-slate-200 bg-slate-50 hover:border-blue-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Icon
                      className={`w-5 h-5 shrink-0 ${
                        isActive ? 'text-white' : 'text-slate-500'
                      }`}
                    />
                    <span
                      className={`text-[12px] font-extrabold tabular-nums ${
                        isActive ? 'text-white' : 'text-slate-500'
                      }`}
                    >
                      {count}
                    </span>
                  </div>
                  <div>
                    <div
                      className={`text-[13.5px] sm:text-[14px] font-extrabold leading-tight ${
                        isActive ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      {cat.titulo}
                    </div>
                    <div
                      className={`hidden sm:block text-[11.5px] mt-1 leading-snug line-clamp-2 ${
                        isActive ? 'text-blue-100' : 'text-slate-500'
                      }`}
                    >
                      {cat.subtitulo}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* PASO 2 — SELECTOR DE MARCA / PROVEEDOR (solo marcas disponibles en esa categoría) */}
        {!isGlobalSearchActive && (
          <div className="flex flex-col gap-2 pt-1 border-t border-slate-200/80">
            <span className="text-[12px] font-extrabold uppercase tracking-wider text-slate-500">
              Paso 2 · Marca o proveedor ({availableBrands.length})
            </span>
            <div
              id="catalog-step2-brands"
              className="flex flex-wrap items-center gap-2"
            >
              <button
                type="button"
                id="btn-cat-step2-brand-all"
                aria-pressed={resolvedBrandId === 'all'}
                onClick={() => handleSelectBrand('all')}
                className={`min-h-[36px] px-3.5 rounded-xl border text-[12.5px] font-extrabold cursor-pointer transition-colors whitespace-nowrap tabular-nums ${
                  resolvedBrandId === 'all'
                    ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-blue-400 hover:text-blue-700'
                }`}
              >
                Todas ({categoryCounts[activeCategory] || 0})
              </button>
              {availableBrands.map((brand) => {
                const isSelected = resolvedBrandId === brand.id;
                return (
                  <button
                    key={brand.id}
                    type="button"
                    id={`btn-cat-step2-brand-${brand.id}`}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectBrand(brand.id)}
                    className={`min-h-[36px] px-3.5 rounded-xl border text-[12.5px] font-extrabold cursor-pointer transition-colors whitespace-nowrap tabular-nums ${
                      isSelected
                        ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                        : 'bg-white border-slate-300 text-slate-800 hover:border-blue-400 hover:text-blue-700'
                    }`}
                  >
                    {brand.nombre} ({brand.count})
                  </button>
                );
              })}
            </div>

            {/* Enlaces PDF oficiales de la marca seleccionada (integrados sin acordeón inferior) */}
            {activeBrandMeta && activeBrandPdfLinks.length > 0 && (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-slate-600">
                <span className="font-bold text-slate-500">
                  Fichas PDF oficiales de {activeBrandMeta.nombre}:
                </span>
                {activeBrandPdfLinks.slice(0, 3).map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-extrabold text-blue-700 hover:underline"
                  >
                    <span>{link.titulo}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {/* PASO 3 — SUB-FILTRO POR LÍNEA O FAMILIA (chips horizontales dinámicos) */}
        {!isGlobalSearchActive && availableSubfamilias.length > 0 && (
          <div className="flex flex-col gap-2 pt-1 border-t border-slate-200/80">
            <span className="text-[12px] font-extrabold uppercase tracking-wider text-slate-500">
              Paso 3 · Línea o familia
            </span>
            <div
              id="catalog-step3-subfamilias"
              className="flex items-center gap-2 overflow-x-auto pb-1.5 -mx-1 px-1"
            >
              <button
                type="button"
                id="btn-cat-step3-all"
                aria-pressed={resolvedSubfamilia === 'all'}
                onClick={() => handleSelectSubfamilia('all')}
                className={`min-h-[34px] px-3 rounded-lg border text-[12px] font-extrabold cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  resolvedSubfamilia === 'all'
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/80'
                }`}
              >
                Todas
              </button>
              {activeCategory === 'perfiles' &&
                (resolvedBrandId === 'all' || resolvedBrandId === 'extrusiones-metalicas') &&
                !availableSubfamilias.some(
                  (c) => c.id === PUERTA_BATIENTE_SERIE_3_SERIE_LABEL
                ) && (
                  <button
                    type="button"
                    id="btn-cat-step3-puerta-batiente-serie-3"
                    data-subfamilia-chip={PUERTA_BATIENTE_SERIE_3_SERIE_LABEL}
                    aria-pressed={resolvedSubfamilia === PUERTA_BATIENTE_SERIE_3_SERIE_LABEL}
                    onClick={() => handleSelectSubfamilia(PUERTA_BATIENTE_SERIE_3_SERIE_LABEL)}
                    className={`min-h-[34px] px-3 rounded-lg border text-[12px] font-extrabold cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      resolvedSubfamilia === PUERTA_BATIENTE_SERIE_3_SERIE_LABEL
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-blue-50 border-blue-300 text-blue-900 hover:bg-blue-100'
                    }`}
                  >
                    {PUERTA_BATIENTE_SERIE_3_SERIE_LABEL} · 4
                  </button>
                )}
              {availableSubfamilias.map((chip) => {
                const isSelected = resolvedSubfamilia === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    data-subfamilia-chip={chip.id}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectSubfamilia(chip.id)}
                    className={`min-h-[34px] px-3 rounded-lg border text-[12px] font-extrabold cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      isSelected
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/80'
                    }`}
                  >
                    {chip.label} · {chip.count}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* FICHA TÉCNICA EXCLUSIVA: PUERTA BATIENTE NACIONAL SERIE 3" (4 PERFILES OFICIALES) */}
        {(isPuertaBatienteSerie3CatalogSelected || isPuertaBatienteSerie3CatalogSearched) && (
          <PuertaBatienteSerie3SpecCard
            tone="light"
            idPrefix="catalog-puerta-s3-ficha"
          />
        )}

        {/* RESULTADOS UNIFICADOS */}
        {!isPuertaBatienteSerie3CatalogSelected && (
        <div className="pt-2 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="text-[13px] font-extrabold text-slate-800 tabular-nums">
              {filteredItems.length}{' '}
              {filteredItems.length === 1 ? 'pieza encontrada' : 'piezas encontradas'}
              {!isGlobalSearchActive && activeBrandMeta ? ` · ${activeBrandMeta.nombre}` : ''}
              {!isGlobalSearchActive && resolvedSubfamilia !== 'all'
                ? ` · ${resolvedSubfamilia}`
                : ''}
            </span>
            {visibleItems.length < filteredItems.length && (
              <span className="text-[12px] font-semibold text-slate-500 tabular-nums">
                Mostrando {visibleItems.length} de {filteredItems.length}
              </span>
            )}
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50">
              {cloudCatalogLoading && rawUnifiedItems.length === 0 ? (
                <>
                  <p className="m-0 text-[14.5px] font-extrabold text-slate-800">
                    Cargando catálogo real publicado desde Firestore...
                  </p>
                  <p className="m-0 mt-1 text-[12.5px] text-slate-500">
                    Descargando perfiles y herrajes escaneados con recorte WebP.
                  </p>
                </>
              ) : (
                <>
                  <p className="m-0 text-[14.5px] font-extrabold text-slate-800">
                    No se encontraron piezas con estos filtros.
                  </p>
                  <p className="m-0 mt-1 text-[12.5px] text-slate-500">
                    Prueba otra palabra en el buscador global o cambia la marca o sub-familia seleccionada.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setGlobalQuery('');
                      setActiveBrandId('all');
                      setActiveSubfamilia('all');
                    }}
                    className="mt-3 min-h-[38px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-extrabold cursor-pointer"
                  >
                    Restablecer filtros
                  </button>
                </>
              )}
            </div>
          ) : (
            <>
              <div
                id="catalog-unified-grid"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
              >
                {visibleItems.map((item) => {
                  const dimLabel = formatCatalogDimensions(item.dimensions);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-catalog-item-card="true"
                      onClick={() => setSelectedItem(item)}
                      className="group text-left rounded-2xl border border-slate-200 hover:border-blue-400 bg-white hover:bg-blue-50/25 p-3 flex flex-col gap-2.5 transition-all cursor-pointer shadow-xs hover:shadow-md focus-visible:outline-2 focus-visible:outline-blue-600"
                    >
                      {renderItemThumbnail(item, false)}

                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-[11.5px]">
                          <span className="font-mono font-black text-blue-700 tabular-nums truncate">
                            {item.clave}
                          </span>
                          <span className="font-bold text-slate-500 truncate">
                            {item.brandLabel}
                          </span>
                        </div>

                        <h3 className="m-0 text-[14px] font-extrabold text-slate-900 leading-snug line-clamp-2 group-hover:text-blue-700 transition-colors">
                          {item.nombre}
                        </h3>

                        <div className="text-[11.5px] font-semibold text-slate-600 truncate tabular-nums">
                          {item.subfamilia}
                          {dimLabel ? ` · ${dimLabel}` : item.largoUnidad ? ` · ${item.largoUnidad}` : ''}
                        </div>

                        {item.uso && (
                          <p className="m-0 text-[11.5px] text-slate-500 line-clamp-2 leading-snug">
                            {item.uso}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {visibleItems.length < filteredItems.length && (
                <div className="mt-4 flex justify-center">
                  <button
                    type="button"
                    id="btn-catalog-load-more"
                    onClick={() => setVisibleLimit((prev) => prev + INITIAL_PAGE_SIZE)}
                    className="min-h-[42px] px-5 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 text-[13px] font-extrabold cursor-pointer transition-colors tabular-nums"
                  >
                    Mostrar más piezas ({filteredItems.length - visibleItems.length} restantes)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
        )}
      </div>

      {/* MODAL DETALLE DE PIEZA / FICHA TÉCNICA */}
      {selectedItem &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="official-zoom-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Ficha técnica ${selectedItem.clave} ${selectedItem.nombre}`}
            onClick={() => setSelectedItem(null)}
            className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl rounded-2xl bg-white text-slate-900 border border-slate-300 shadow-2xl p-4 sm:p-6 flex flex-col gap-4 my-auto max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
                <div className="min-w-0">
                  <div className="text-[12px] font-extrabold text-blue-700 mono tabular-nums">
                    {selectedItem.clave} · {selectedItem.brandLabel}
                  </div>
                  <h2 className="m-0 mt-0.5 text-[18px] font-black text-slate-900 leading-snug">
                    {selectedItem.nombre}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  aria-label="Cerrar ficha técnica"
                  className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {renderItemThumbnail(selectedItem, true)}

              <dl className="m-0 grid grid-cols-2 gap-3 text-[12.5px] bg-slate-50 rounded-xl border border-slate-200 p-3.5">
                <div>
                  <dt className="text-[11px] font-bold uppercase text-slate-500">Marca</dt>
                  <dd className="m-0 mt-0.5 font-extrabold text-slate-900">
                    {selectedItem.brandLabel}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase text-slate-500">Línea / Familia</dt>
                  <dd className="m-0 mt-0.5 font-extrabold text-slate-900">
                    {selectedItem.subfamilia}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase text-slate-500">
                    Presentación / Largo
                  </dt>
                  <dd className="m-0 mt-0.5 font-bold text-slate-800 tabular-nums">
                    {selectedItem.largoUnidad}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase text-slate-500">Medidas</dt>
                  <dd className="m-0 mt-0.5 font-bold text-slate-800 tabular-nums">
                    {formatCatalogDimensions(selectedItem.dimensions) ||
                      selectedItem.espesoresLabel ||
                      'Según ficha de serie'}
                  </dd>
                </div>
              </dl>

              {selectedItem.uso && (
                <div>
                  <div className="text-[11.5px] font-extrabold uppercase text-slate-500 mb-1">
                    Aplicación y especificaciones
                  </div>
                  <p className="m-0 text-[13.5px] text-slate-700 leading-relaxed">
                    {selectedItem.uso}
                  </p>
                </div>
              )}

              {selectedItem.notasTaller && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[12.5px] text-amber-950">
                  <strong className="block font-extrabold mb-0.5">Nota técnica de taller</strong>
                  <span>{selectedItem.notasTaller}</span>
                </div>
              )}

              {/* Fotos personalizadas del taller (si corresponde a un perfil base) */}
              {selectedItem.workshopPerfilId && (
                <div className="pt-3 border-t border-slate-200 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-extrabold text-slate-700">
                      Foto personalizada de tu taller
                    </span>
                    {getPerfilFotoUrl(perfilFotos, selectedItem.workshopPerfilId) && (
                      <div className="flex items-center gap-2">
                        {onCropPerfilFoto && (
                          <button
                            type="button"
                            onClick={() => {
                              const src = getPerfilFotoUrl(
                                perfilFotos,
                                selectedItem.workshopPerfilId!
                              );
                              if (src) onCropPerfilFoto(selectedItem.workshopPerfilId!, src);
                            }}
                            className="text-[12px] font-bold text-blue-700 hover:underline cursor-pointer"
                          >
                            Recortar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemovePerfilFoto(selectedItem.workshopPerfilId!)}
                          className="text-[12px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Quitar foto
                        </button>
                      </div>
                    )}
                  </div>
                  <PhotoPickerButtons
                    compact
                    onSelectFile={(file) =>
                      onUploadPerfilFoto(selectedItem.workshopPerfilId!, file)
                    }
                  />
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="min-h-[40px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[13px] font-extrabold cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL TABLAS DE CORTE EUROALUM */}
      {euroalumModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="modal-euroalum-cut-tables"
            role="dialog"
            aria-modal="true"
            aria-label="Tablas de corte y descuentos EuroAlum"
            onClick={() => setEuroalumModalOpen(false)}
            className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl rounded-2xl bg-white text-slate-900 border border-slate-300 shadow-2xl p-4 sm:p-6 flex flex-col gap-4 my-auto max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="m-0 text-[18px] font-black text-slate-900">
                    Tablas de Corte y Descuentos Oficiales (EuroAlum / Indalum)
                  </h2>
                  <p className="m-0 mt-0.5 text-[12.5px] text-slate-500">
                    Referencia rápida de fórmulas de corte y capacidad de cristal por serie
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEuroalumModalOpen(false)}
                  aria-label="Cerrar tablas de corte"
                  className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3.5">
                {OFFICIAL_EUROALUM_CUT_TABLES.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-col gap-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-[14.5px] text-slate-900">{t.titulo}</strong>
                        <p className="m-0 text-[11.5px] text-slate-500">{t.subtitulo}</p>
                      </div>
                      <span className="text-[11.5px] font-extrabold text-blue-700">
                        {t.marca} · Corte {t.anguloPrincipal}
                      </span>
                    </div>
                    <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
                      <table className="w-full text-left border-collapse text-[12px]">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                            <th className="py-1.5 px-2.5 font-extrabold">Clave</th>
                            <th className="py-1.5 px-2.5 font-extrabold">Perfil</th>
                            <th className="py-1.5 px-2.5 font-extrabold">Fórmula (mm)</th>
                            <th className="py-1.5 px-2.5 font-extrabold">Cant.</th>
                            <th className="py-1.5 px-2.5 font-extrabold">Corte</th>
                          </tr>
                        </thead>
                        <tbody>
                          {t.filas.map((row, idx) => (
                            <tr
                              key={`${t.id}-${row.clave}-${idx}`}
                              className="border-b border-slate-100 last:border-b-0"
                            >
                              <td className="py-1.5 px-2.5 font-mono font-bold text-blue-700 whitespace-nowrap">
                                {row.clave}
                              </td>
                              <td className="py-1.5 px-2.5 font-semibold text-slate-800">
                                {row.perfil}
                              </td>
                              <td className="py-1.5 px-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                                {row.formulaMm}
                              </td>
                              <td className="py-1.5 px-2.5 font-bold text-slate-700 whitespace-nowrap">
                                {row.cantidad}
                              </td>
                              <td className="py-1.5 px-2.5 font-bold text-slate-600 whitespace-nowrap">
                                {row.corte}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>

              {onSelectLineaFromCatalog && (
                <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] font-bold text-slate-600">
                    Cargar serie directamente en el Cotizador:
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {filterAndSortLineaIds(
                      ['2', '3', '1400', 'europea', 'euroalum-2500', 'euroalum-2800', 'euroalum-3800'] as LineaId[],
                      misLineas,
                      verTodasLasLineas
                    ).items.map((lid) => (
                      <button
                        key={lid}
                        type="button"
                        onClick={() => {
                          setEuroalumModalOpen(false);
                          onSelectLineaFromCatalog(lid);
                        }}
                        className="min-h-[34px] px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-extrabold cursor-pointer"
                      >
                        {LINEAS_CONFIG[lid]?.nombre || lid}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </section>
  );
};
