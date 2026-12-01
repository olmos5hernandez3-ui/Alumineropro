import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import {
  ESTADOS_MEXICO,
  formatEstadoMunicipio,
  inferEstadoFromUbicacion,
  normalizeEstadoMexico,
  TODO_MEXICO_FILTER,
  type EstadoFilterValue,
} from '../utils/mexicoStates';
import {
  buildMarketplaceWhatsAppUrl,
  createMarketplacePost,
  fetchMarketplacePosts,
  filterMarketplacePosts,
  getMarketplaceDaysRemaining,
  isMarketplacePostActive,
  isMarketplacePostAuthor,
  loadMarketplaceLocal,
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_CATEGORY_LABELS,
  MARKETPLACE_TTL_DAYS,
  markMarketplacePostClosed,
  type MarketplaceCategory,
  type MarketplacePost,
  type MarketplacePostType,
} from '../utils/marketplaceService';
import type { TallerConfig } from '../utils/storageHelpers';

interface BolsaMaterialesViewProps {
  taller: TallerConfig;
  deviceId: string;
  userUid?: string | null;
  onBack: () => void;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

const formatMxn = (val: number | null): string => {
  if (val === null || !Number.isFinite(val)) return 'A convenir';
  if (val <= 0) return 'A convenir';
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(val);
};

export const BolsaMaterialesView: React.FC<BolsaMaterialesViewProps> = ({
  taller,
  deviceId,
  userUid,
  onBack,
  onShowToast,
}) => {
  const defaultUserEstado: EstadoFilterValue = useMemo(() => {
    return (
      normalizeEstadoMexico(taller.estado) ||
      inferEstadoFromUbicacion(taller.ubicacion) ||
      TODO_MEXICO_FILTER
    );
  }, [taller.estado, taller.ubicacion]);

  const [posts, setPosts] = useState<MarketplacePost[]>(() => loadMarketplaceLocal());
  const [loading, setLoading] = useState(false);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<MarketplacePostType>('venta');
  const [estadoFilter, setEstadoFilter] = useState<EstadoFilterValue>(defaultUserEstado);
  const [categoriaFilter, setCategoriaFilter] = useState<MarketplaceCategory | 'todas'>('todas');
  const [searchTerm, setSearchTerm] = useState('');

  // Formulario rápido de publicación
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [draftTipo, setDraftTipo] = useState<MarketplacePostType>('venta');
  const [draftCategoria, setDraftCategoria] = useState<MarketplaceCategory>('perfiles');
  const [draftTitulo, setDraftTitulo] = useState('');
  const [draftMarca, setDraftMarca] = useState('');
  const [draftClave, setDraftClave] = useState('');
  const [draftColor, setDraftColor] = useState('Natural');
  const [draftCantidad, setDraftCantidad] = useState('');
  const [draftPrecio, setDraftPrecio] = useState('');
  const [draftEstado, setDraftEstado] = useState<string>(
    defaultUserEstado !== TODO_MEXICO_FILTER ? defaultUserEstado : ''
  );
  const [draftMunicipio, setDraftMunicipio] = useState<string>(taller.municipio || '');
  const [draftWhatsapp, setDraftWhatsapp] = useState<string>(taller.tel || '');
  const [draftDescripcion, setDraftDescripcion] = useState('');

  const handleRefresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchMarketplacePosts();
      setPosts(res.posts);
      setSyncWarning(res.warning || null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void handleRefresh();
  }, [handleRefresh]);

  const openPublishFormFor = (tipo: MarketplacePostType, presetEstado?: EstadoFilterValue) => {
    setDraftTipo(tipo);
    if (presetEstado && presetEstado !== TODO_MEXICO_FILTER) {
      setDraftEstado(presetEstado);
    } else if (!draftEstado && defaultUserEstado !== TODO_MEXICO_FILTER) {
      setDraftEstado(defaultUserEstado);
    }
    if (!draftMunicipio && taller.municipio) {
      setDraftMunicipio(taller.municipio);
    }
    if (!draftWhatsapp && taller.tel) {
      setDraftWhatsapp(taller.tel);
    }
    setFormError(null);
    setFormOpen(true);
  };

  const resetDraftFields = () => {
    setDraftTitulo('');
    setDraftMarca('');
    setDraftClave('');
    setDraftColor('Natural');
    setDraftCantidad('');
    setDraftPrecio('');
    setDraftDescripcion('');
    setFormError(null);
  };

  const handleSubmitPost = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsedPrecio =
      draftPrecio.trim() === '' ? (draftTipo === 'venta' ? 0 : null) : Number(draftPrecio);
    if (draftPrecio.trim() !== '' && (!Number.isFinite(parsedPrecio) || (parsedPrecio ?? 0) < 0)) {
      setFormError('Ingresa un precio válido en pesos MXN.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createMarketplacePost(
        {
          tipo: draftTipo,
          categoria: draftCategoria,
          titulo: draftTitulo,
          marcaLinea: draftMarca,
          claveMedida: draftClave,
          colorAcabado: draftColor,
          cantidad: draftCantidad,
          precioMxn: parsedPrecio,
          descripcion: draftDescripcion,
          estado: draftEstado,
          municipio: draftMunicipio,
          whatsapp: draftWhatsapp,
        },
        {
          autorNombre: taller.responsable || taller.nombre || 'Colega Aluminero',
          autorTaller: taller.nombre || 'Taller Aluminero',
          autorUid: userUid || '',
          autorDeviceId: deviceId,
        }
      );
      if (!res.ok || !res.post) {
        setFormError(res.error || 'Verifica los datos obligatorios.');
        return;
      }
      setPosts(loadMarketplaceLocal());
      setActiveTab(res.post.tipo);
      setEstadoFilter(res.post.estado);
      setFormOpen(false);
      resetDraftFields();
      onShowToast(
        res.cloudSynced
          ? 'Publicación activa en la Bolsa de Materiales (vigencia 30 días).'
          : res.warning || 'Publicación guardada en este equipo.',
        true
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkClosed = async (postId: string) => {
    setClosingId(postId);
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, estatus: 'cerrado' as const, updatedAt: Date.now() } : p))
    );
    try {
      const res = await markMarketplacePostClosed(postId);
      setPosts(loadMarketplaceLocal());
      onShowToast(
        res.cloudSynced
          ? 'Publicación marcada como vendida / cerrada.'
          : res.warning || 'Publicación cerrada localmente.',
        true
      );
    } finally {
      setClosingId(null);
    }
  };

  const activeVentaCount = useMemo(
    () =>
      posts.filter((p) => {
        if (!isMarketplacePostActive(p) || p.tipo !== 'venta') return false;
        if (estadoFilter === TODO_MEXICO_FILTER) return true;
        return normalizeEstadoMexico(p.estado) === estadoFilter;
      }).length,
    [posts, estadoFilter]
  );

  const activeCompraCount = useMemo(
    () =>
      posts.filter((p) => {
        if (!isMarketplacePostActive(p) || p.tipo !== 'compra') return false;
        if (estadoFilter === TODO_MEXICO_FILTER) return true;
        return normalizeEstadoMexico(p.estado) === estadoFilter;
      }).length,
    [posts, estadoFilter]
  );

  const filterResult = useMemo(
    () =>
      filterMarketplacePosts(posts, {
        estado: estadoFilter,
        tipo: activeTab,
        categoria: categoriaFilter,
        search: searchTerm,
      }),
    [posts, estadoFilter, activeTab, categoriaFilter, searchTerm]
  );

  return (
    <section
      id="view-bolsa-materiales"
      className="w-full max-w-5xl mx-auto px-3 sm:px-4 pt-2 pb-28 space-y-4"
    >
      {/* Encabezado principal */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/95 p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-[12px] font-bold cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Volver
            </button>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-[11px] font-extrabold">
              <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
              Comunidad México · 32 Estados
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-700 dark:text-sky-300 text-[11px] font-bold">
              <Clock className="w-3 h-3" aria-hidden="true" />
              Vigencia {MARKETPLACE_TTL_DAYS} días
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              id="btn-bolsa-refresh"
              onClick={() => void handleRefresh()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[12px] font-bold cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Actualizar
            </button>
            <button
              type="button"
              id="btn-bolsa-toggle-form"
              onClick={() => {
                if (formOpen) {
                  setFormOpen(false);
                } else {
                  openPublishFormFor(activeTab, estadoFilter);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[12.5px] font-extrabold shadow-sm cursor-pointer transition-colors"
            >
              {formOpen ? (
                <>
                  <X className="w-4 h-4" aria-hidden="true" />
                  Cerrar formulario
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Publicar Material / Solicitud
                </>
              )}
            </button>
          </div>
        </div>

        <h1 className="text-[19px] sm:text-[22px] font-black text-slate-900 dark:text-white leading-tight">
          Bolsa de Materiales entre Colegas
        </h1>
        <p className="text-[12.5px] sm:text-[13px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
          Compra, vende o intercambia perfiles de aluminio, tramos sobrantes, vidrio y herrajes con talleres cercanos en tu Estado o en todo México. El trato es directo por WhatsApp.
        </p>

        {syncWarning && (
          <div className="mt-3 px-3 py-2 rounded-xl border border-amber-400/40 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-[11.5px] font-semibold">
            {syncWarning}
          </div>
        )}
      </div>

      {/* Formulario rápido de publicación */}
      {formOpen && (
        <form
          id="bolsa-publish-form"
          onSubmit={handleSubmitPost}
          className="rounded-2xl border-2 border-emerald-500/45 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-md space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-black text-slate-900 dark:text-white">
                Nueva Publicación en la Bolsa de Materiales
              </h2>
              <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                Visible durante {MARKETPLACE_TTL_DAYS} días y filtrable por Estado y categoría.
              </p>
            </div>
            <div className="inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                id="btn-bolsa-tipo-venta"
                onClick={() => setDraftTipo('venta')}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-extrabold cursor-pointer transition-colors ${
                  draftTipo === 'venta'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Ofrezco / En Venta
              </button>
              <button
                type="button"
                id="btn-bolsa-tipo-compra"
                onClick={() => setDraftTipo('compra')}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-extrabold cursor-pointer transition-colors ${
                  draftTipo === 'compra'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Busco / Propuesta de Compra
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="inp-bolsa-titulo"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Título de la publicación *
              </label>
              <input
                id="inp-bolsa-titulo"
                type="text"
                required
                maxLength={120}
                value={draftTitulo}
                onChange={(e) => setDraftTitulo(e.target.value)}
                placeholder={
                  draftTipo === 'venta'
                    ? 'Ej. 6 tramos Riel Superior 3" Blanco Cuprum (6.10 m)'
                    : 'Ej. Busco 2 hojas de vidrio templado 6 mm Claro en zona centro'
                }
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="sel-bolsa-categoria"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Categoría *
              </label>
              <select
                id="sel-bolsa-categoria"
                value={draftCategoria}
                onChange={(e) => setDraftCategoria(e.target.value as MarketplaceCategory)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {MARKETPLACE_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="inp-bolsa-marca"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Marca / Línea
              </label>
              <input
                id="inp-bolsa-marca"
                type="text"
                maxLength={80}
                value={draftMarca}
                onChange={(e) => setDraftMarca(e.target.value)}
                placeholder="Ej. Cuprum Línea 3&quot;, Herralum, Serie 1400"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="inp-bolsa-clave"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Clave o Medida
              </label>
              <input
                id="inp-bolsa-clave"
                type="text"
                maxLength={80}
                value={draftClave}
                onChange={(e) => setDraftClave(e.target.value)}
                placeholder="Ej. 3011 / 6.10 m / 2.60 × 1.80 m"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="inp-bolsa-color"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Color / Acabado
              </label>
              <input
                id="inp-bolsa-color"
                type="text"
                maxLength={40}
                value={draftColor}
                onChange={(e) => setDraftColor(e.target.value)}
                placeholder="Ej. Natural, Blanco, Negro Mate, Hueso"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="inp-bolsa-cantidad"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Cantidad *
              </label>
              <input
                id="inp-bolsa-cantidad"
                type="text"
                required
                maxLength={60}
                value={draftCantidad}
                onChange={(e) => setDraftCantidad(e.target.value)}
                placeholder="Ej. 4 tramos / 12 juegos / 2 hojas"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="inp-bolsa-precio"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                {draftTipo === 'venta' ? 'Precio MXN (0 = A convenir)' : 'Presupuesto MXN (opcional)'}
              </label>
              <input
                id="inp-bolsa-precio"
                type="number"
                min={0}
                step="1"
                value={draftPrecio}
                onChange={(e) => setDraftPrecio(e.target.value)}
                placeholder="Ej. 1450"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="inp-bolsa-whatsapp"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                WhatsApp de contacto (10 dígitos) *
              </label>
              <input
                id="inp-bolsa-whatsapp"
                type="tel"
                required
                maxLength={32}
                value={draftWhatsapp}
                onChange={(e) => setDraftWhatsapp(e.target.value)}
                placeholder="Ej. 777 123 4567"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="sel-bolsa-estado"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Estado de la República *
              </label>
              <select
                id="sel-bolsa-estado"
                required
                value={draftEstado}
                onChange={(e) => setDraftEstado(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">Selecciona tu Estado...</option>
                {ESTADOS_MEXICO.map((est) => (
                  <option key={est} value={est}>
                    {est}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="inp-bolsa-municipio"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Municipio / Ciudad *
              </label>
              <input
                id="inp-bolsa-municipio"
                type="text"
                required
                maxLength={100}
                value={draftMunicipio}
                onChange={(e) => setDraftMunicipio(e.target.value)}
                placeholder="Ej. Cuernavaca, Zapopan, Monterrey"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label
                htmlFor="inp-bolsa-notas"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Notas adicionales (opcional)
              </label>
              <textarea
                id="inp-bolsa-notas"
                rows={2}
                maxLength={500}
                value={draftDescripcion}
                onChange={(e) => setDraftDescripcion(e.target.value)}
                placeholder="Condiciones de entrega, estado del material, horarios de recolección o detalles técnicos..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[12.5px] font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {formError && (
            <div className="px-3 py-2 rounded-xl border border-rose-500/45 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200 text-[12px] font-bold">
              {formError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[12.5px] font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              id="btn-bolsa-publicar"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[13px] font-extrabold shadow-sm cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              {submitting ? 'Publicando...' : 'Publicar ahora'}
            </button>
          </div>
        </form>
      )}

      {/* Barra de filtros por Estado, Categoría y Búsqueda */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/95 p-3.5 sm:p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="sel-bolsa-estado-filter"
              className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
            >
              <MapPin className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
              Filtrar por Estado de México
            </label>
            <select
              id="sel-bolsa-estado-filter"
              value={estadoFilter}
              onChange={(e) => setEstadoFilter(e.target.value as EstadoFilterValue)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px] font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value={TODO_MEXICO_FILTER}>Todo México (32 Estados)</option>
              {ESTADOS_MEXICO.map((est) => (
                <option key={est} value={est}>
                  {est}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="inp-bolsa-search"
              className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
            >
              <Search className="w-3.5 h-3.5 text-sky-500" aria-hidden="true" />
              Buscar perfil, clave, marca o municipio
            </label>
            <input
              id="inp-bolsa-search"
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Ej. Cuprum, 3011, blanco, vidrio 6mm, Cuernavaca..."
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px] font-medium focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </div>

        {/* Categorías */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoriaFilter('todas')}
            className={`px-3 py-1.5 rounded-xl text-[11.5px] font-extrabold border cursor-pointer transition-colors ${
              categoriaFilter === 'todas'
                ? 'bg-sky-600 text-white border-sky-500 shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            Todas las categorías
          </button>
          {MARKETPLACE_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoriaFilter(cat.id)}
              className={`px-3 py-1.5 rounded-xl text-[11.5px] font-extrabold border cursor-pointer transition-colors ${
                categoriaFilter === cat.id
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {cat.shortLabel}
            </button>
          ))}
        </div>

        {/* Pestañas En Venta vs Busco / Propuestas de Compra */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            id="tab-bolsa-venta"
            onClick={() => setActiveTab('venta')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2.5 rounded-xl border text-[12px] sm:text-[13px] font-extrabold cursor-pointer transition-all ${
              activeTab === 'venta'
                ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Tag className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
            <span className="sm:hidden truncate">En Venta</span>
            <span className="hidden sm:inline truncate">En Venta (Sobrantes y Materiales)</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-black shrink-0 ${
                activeTab === 'venta'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              {activeVentaCount}
            </span>
          </button>

          <button
            type="button"
            id="tab-bolsa-compra"
            onClick={() => setActiveTab('compra')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2.5 rounded-xl border text-[12px] sm:text-[13px] font-extrabold cursor-pointer transition-all ${
              activeTab === 'compra'
                ? 'bg-sky-600 border-sky-500 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
            <span className="sm:hidden truncate">Busco / Compra</span>
            <span className="hidden sm:inline truncate">Busco / Propuestas de Compra</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-black shrink-0 ${
                activeTab === 'compra'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              {activeCompraCount}
            </span>
          </button>
        </div>
      </div>

      {/* Estado vacío inteligente cuando el Estado seleccionado tiene 0 publicaciones */}
      {filterResult.isFallbackToTodoMexico && (
        <div
          id="bolsa-empty-state-banner"
          className="rounded-2xl border border-amber-400/50 bg-amber-50 dark:bg-amber-950/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-1">
            <p className="text-[14px] font-black text-amber-950 dark:text-amber-100">
              Aún no hay publicaciones en {filterResult.selectedEstado}. ¡Sé el primero en publicar tus sobrantes o lo que buscas!
            </p>
            <p className="text-[12px] text-amber-800 dark:text-amber-200/90">
              {filterResult.items.length > 0
                ? 'Mientras tanto, aquí abajo puedes ver publicaciones activas recientes en Todo México.'
                : 'Publica en menos de un minuto para conectar con colegas alumineros por WhatsApp.'}
            </p>
          </div>
          <button
            type="button"
            id="btn-bolsa-empty-publish"
            onClick={() => openPublishFormFor(activeTab, filterResult.selectedEstado)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-[12.5px] font-black shrink-0 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Publicar en {filterResult.selectedEstado}
          </button>
        </div>
      )}

      {/* Encabezado de sección cuando se muestran publicaciones de respaldo de Todo México */}
      {filterResult.isFallbackToTodoMexico && filterResult.items.length > 0 && (
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="text-[13px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Publicaciones activas recientes en Todo México ({filterResult.items.length})
          </h2>
          <button
            type="button"
            onClick={() => setEstadoFilter(TODO_MEXICO_FILTER)}
            className="text-[12px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            Ver Todo México
          </button>
        </div>
      )}

      {/* Listado de tarjetas */}
      {filterResult.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 p-8 text-center space-y-3">
          <Package className="w-10 h-10 mx-auto text-slate-400" aria-hidden="true" />
          <p className="text-[14.5px] font-extrabold text-slate-800 dark:text-slate-100">
            No hay publicaciones activas en esta sección todavía.
          </p>
          <p className="text-[12.5px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Comparte sobrantes de aluminio, lotes de herrajes o vidrio, o solicita un material que te haga falta en obra.
          </p>
          <button
            type="button"
            onClick={() => openPublishFormFor(activeTab, estadoFilter)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[13px] font-extrabold cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Crear primera publicación
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filterResult.items.map((post) => {
            const daysLeft = getMarketplaceDaysRemaining(post);
            const isAuthor = isMarketplacePostAuthor(post, userUid || '', deviceId);
            const whatsappUrl = buildMarketplaceWhatsAppUrl(post, taller.nombre);
            const locLabel = formatEstadoMunicipio(post.estado, post.municipio);

            return (
              <article
                key={post.id}
                data-marketplace-post-id={post.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-3 shadow-xs"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10.5px] font-extrabold ${
                          post.tipo === 'venta'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                            : 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30'
                        }`}
                      >
                        {post.tipo === 'venta' ? 'En Venta' : 'Busco / Compra'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        {MARKETPLACE_CATEGORY_LABELS[post.categoria] || post.categoria}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      {daysLeft} {daysLeft === 1 ? 'día restante' : 'días restantes'}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-[15px] font-black text-slate-900 dark:text-white leading-snug">
                      {post.titulo}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] font-bold text-emerald-700 dark:text-emerald-300">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        {locLabel}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600 dark:text-slate-300 font-semibold">
                        {post.autorTaller || 'Taller Aluminero'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11.5px] rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 p-2.5">
                    {post.marcaLinea && (
                      <div>
                        <span className="block text-[10px] uppercase font-bold text-slate-400">
                          Marca / Línea
                        </span>
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {post.marcaLinea}
                        </span>
                      </div>
                    )}
                    {post.claveMedida && (
                      <div>
                        <span className="block text-[10px] uppercase font-bold text-slate-400">
                          Clave / Medida
                        </span>
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {post.claveMedida}
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="block text-[10px] uppercase font-bold text-slate-400">
                        Color / Acabado
                      </span>
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        {post.colorAcabado || 'Natural'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase font-bold text-slate-400">
                        Cantidad
                      </span>
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        {post.cantidad}
                      </span>
                    </div>
                  </div>

                  {post.descripcion && (
                    <p className="text-[12px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      {post.descripcion}
                    </p>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      {post.tipo === 'venta' ? 'Precio publicado' : 'Presupuesto estimado'}
                    </span>
                    <span className="text-[16px] font-black text-slate-900 dark:text-white">
                      {formatMxn(post.precioMxn)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] font-extrabold transition-colors text-center"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      Contactar / Hacer Propuesta por WhatsApp
                    </a>

                    {isAuthor && (
                      <button
                        type="button"
                        id={`btn-bolsa-cerrar-${post.id}`}
                        disabled={closingId === post.id}
                        onClick={() => void handleMarkClosed(post.id)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-400 text-slate-800 dark:text-slate-100 text-[11.5px] font-extrabold cursor-pointer disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                        {closingId === post.id ? 'Cerrando...' : 'Marcar como Vendido / Cerrado'}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
