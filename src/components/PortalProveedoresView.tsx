import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  KeyRound,
  LogOut,
  PackageCheck,
  Plus,
  Search,
  Store,
  Tag,
} from 'lucide-react';
import {
  buildOfficialSupplierCatalogTemplates,
  findProveedorByCode,
  loadSavedProviderPortalCode,
  normalizeProveedorCode,
  PEDIDO_PROVEEDOR_STATUS_OPTIONS,
  PEDIDO_PROVEEDOR_STEPS,
  getPedidoProgressIndex,
  saveProviderPortalCode,
  saveProveedorRecord,
  subscribePedidosByProveedor,
  SUPPLIER_CATALOG_BRANDS,
  SUPPLIER_COLOR_OPTIONS,
  updatePedidoProveedor,
  validateClabeSpei,
  type PedidoProveedor,
  type PedidoProveedorStatus,
  type ProveedorCatalogCategoria,
  type ProveedorPrecioItem,
  type ProveedorRegistro,
} from '../utils/proveedoresService';
import {
  ESTADOS_MEXICO,
  formatEstadoMunicipio,
  inferEstadoFromUbicacion,
  normalizeEstadoMexico,
} from '../utils/alumineroLogic';
import { formatMXN } from '../utils/storageHelpers';

interface Props {
  onBack: () => void;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

type PortalTab = 'precios' | 'pedidos' | 'cobro';

export const PortalProveedoresView: React.FC<Props> = ({ onBack, onShowToast }) => {
  const [codeInput, setCodeInput] = useState<string>(() => loadSavedProviderPortalCode());
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [provider, setProvider] = useState<ProveedorRegistro | null>(null);
  const [activeTab, setActiveTab] = useState<PortalTab>('pedidos');

  // Pedidos entrantes
  const [pedidos, setPedidos] = useState<PedidoProveedor[]>([]);
  const [orderEdits, setOrderEdits] = useState<
    Record<string, { total: string; nota: string; estatus: PedidoProveedorStatus }>
  >({});
  const [savingOrderId, setSavingOrderId] = useState<string | null>(null);

  // Catálogo y precios
  const officialTemplates = useMemo(() => buildOfficialSupplierCatalogTemplates(), []);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState<string>('Todas');
  const [customClave, setCustomClave] = useState('');
  const [customNombre, setCustomNombre] = useState('');
  const [customMarca, setCustomMarca] = useState<string>('Herralum');
  const [customCategoria, setCustomCategoria] = useState<ProveedorCatalogCategoria>('Perfil');
  const [customPrecio, setCustomPrecio] = useState('');
  const [customUnidad, setCustomUnidad] = useState('tramo 6.10 m');
  const [savingCatalog, setSavingCatalog] = useState(false);

  // Datos de cobro y ubicación
  const [clabeSpei, setClabeSpei] = useState('');
  const [banco, setBanco] = useState('');
  const [titularCuenta, setTitularCuenta] = useState('');
  const [enlacePago, setEnlacePago] = useState('');
  const [notasCobro, setNotasCobro] = useState('');
  const [estadoProv, setEstadoProv] = useState('');
  const [municipioProv, setMunicipioProv] = useState('');
  const [savingCobro, setSavingCobro] = useState(false);

  // Auto-revalidar código guardado si existe
  useEffect(() => {
    const saved = loadSavedProviderPortalCode();
    if (!saved) return;
    let active = true;
    setAuthLoading(true);
    void findProveedorByCode(saved)
      .then((found) => {
        if (!active) return;
        if (found && found.activo) {
          setProvider(found);
          setClabeSpei(found.clabeSpei || '');
          setBanco(found.banco || '');
          setTitularCuenta(found.titularCuenta || '');
          setEnlacePago(found.enlacePago || '');
          setNotasCobro(found.notasCobro || '');
          setEstadoProv(
            normalizeEstadoMexico(found.estado) || inferEstadoFromUbicacion(found.ciudad)
          );
          setMunicipioProv(found.municipio || found.ciudad || '');
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Suscripción en tiempo real a pedidos entrantes del proveedor activo
  useEffect(() => {
    if (!provider?.id) {
      setPedidos([]);
      return;
    }
    const unsub = subscribePedidosByProveedor(provider.id, (list) => {
      setPedidos(list);
      setOrderEdits((prev) => {
        const next = { ...prev };
        for (const p of list) {
          if (!next[p.id]) {
            next[p.id] = {
              total: p.totalConfirmado !== null && p.totalConfirmado !== undefined ? String(p.totalConfirmado) : '',
              nota: p.notaProveedor || '',
              estatus: p.estatus === 'Enviado' ? 'Recibido' : p.estatus,
            };
          }
        }
        return next;
      });
    });
    return () => unsub();
  }, [provider?.id]);

  const handleLoginByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizeProveedorCode(codeInput);
    if (norm.length < 4) {
      setAuthError('Ingresa un Código de Proveedor válido (ej. PROV-XXXX-1234).');
      return;
    }
    setAuthLoading(true);
    setAuthError(null);
    try {
      const found = await findProveedorByCode(norm);
      if (!found) {
        setAuthError(
          'No se encontró ningún proveedor registrado con ese código. Solicita tu Código de Proveedor al Administrador de Aluminero Pro.'
        );
        return;
      }
      if (!found.activo) {
        setAuthError('Este código de proveedor se encuentra temporalmente inactivo.');
        return;
      }
      saveProviderPortalCode(found.codigoUnico);
      setProvider(found);
      setClabeSpei(found.clabeSpei || '');
      setBanco(found.banco || '');
      setTitularCuenta(found.titularCuenta || '');
      setEnlacePago(found.enlacePago || '');
      setNotasCobro(found.notasCobro || '');
      setEstadoProv(
        normalizeEstadoMexico(found.estado) || inferEstadoFromUbicacion(found.ciudad)
      );
      setMunicipioProv(found.municipio || found.ciudad || '');
      onShowToast(`Bienvenido al Portal de Proveedores · ${found.nombreComercial}`, true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Error al validar código de proveedor.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogoutProvider = () => {
    saveProviderPortalCode('');
    setProvider(null);
    setCodeInput('');
    setAuthError(null);
    onShowToast('Sesión de proveedor cerrada');
  };

  const filteredTemplates = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return officialTemplates.filter((t) => {
      if (brandFilter !== 'Todas' && !t.marca.toLowerCase().includes(brandFilter.toLowerCase())) {
        return false;
      }
      if (!q) return true;
      return (
        t.clave.toLowerCase().includes(q) ||
        t.nombre.toLowerCase().includes(q) ||
        t.marca.toLowerCase().includes(q) ||
        t.categoria.toLowerCase().includes(q)
      );
    });
  }, [officialTemplates, catalogSearch, brandFilter]);

  const handleUpsertCatalogItem = async (item: ProveedorPrecioItem) => {
    if (!provider) return;
    setSavingCatalog(true);
    try {
      const existingList = provider.preciosCatalogo || [];
      const idx = existingList.findIndex(
        (x) => x.clave.toUpperCase() === item.clave.toUpperCase()
      );
      const nextPrices =
        idx >= 0
          ? existingList.map((x, i) => (i === idx ? item : x))
          : [item, ...existingList];
      const res = await saveProveedorRecord({
        ...provider,
        preciosCatalogo: nextPrices,
      });
      setProvider(res.proveedor);
      onShowToast(
        res.warning || `Precio y disponibilidad de ${item.clave} actualizados`,
        !res.warning
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'No se pudo guardar el precio');
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleAddCustomCatalogKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!provider) return;
    const clave = customClave.trim().toUpperCase();
    const nombre = customNombre.trim();
    const precio = Number(customPrecio);
    if (!clave || !nombre || !Number.isFinite(precio) || precio <= 0) {
      onShowToast('Completa clave oficial, nombre y un precio mayor a 0.');
      return;
    }
    await handleUpsertCatalogItem({
      clave,
      nombre,
      marca: customMarca,
      categoria: customCategoria,
      precioUnitario: Math.round(precio * 100) / 100,
      unidad: customUnidad.trim() || 'pza',
      coloresDisponibles: ['Natural', 'Blanco', 'Negro'],
      disponible: true,
      updatedAt: Date.now(),
    });
    setCustomClave('');
    setCustomNombre('');
    setCustomPrecio('');
  };

  const handleToggleColorOnItem = async (item: ProveedorPrecioItem, color: string) => {
    const has = item.coloresDisponibles.includes(color);
    const nextColors = has
      ? item.coloresDisponibles.filter((c) => c !== color)
      : [...item.coloresDisponibles, color];
    await handleUpsertCatalogItem({
      ...item,
      coloresDisponibles: nextColors.length > 0 ? nextColors : ['Natural'],
      updatedAt: Date.now(),
    });
  };

  const handleSaveCobro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!provider) return;
    const cleanClabe = clabeSpei.replace(/\s+/g, '');
    if (!validateClabeSpei(cleanClabe)) {
      onShowToast('La CLABE SPEI debe tener exactamente 18 dígitos numéricos.');
      return;
    }
    const cleanLink = enlacePago.trim();
    if (cleanLink && !/^https:\/\//i.test(cleanLink)) {
      onShowToast('El enlace de pago personalizado debe iniciar con https://');
      return;
    }
    setSavingCobro(true);
    try {
      const cleanEstado = normalizeEstadoMexico(estadoProv);
      const cleanMuni = municipioProv.trim();
      const res = await saveProveedorRecord({
        ...provider,
        estado: cleanEstado,
        municipio: cleanMuni,
        ciudad: formatEstadoMunicipio(cleanEstado, cleanMuni) || cleanMuni || provider.ciudad,
        clabeSpei: cleanClabe,
        banco: banco.trim(),
        titularCuenta: titularCuenta.trim(),
        enlacePago: cleanLink,
        notasCobro: notasCobro.trim(),
      });
      setProvider(res.proveedor);
      onShowToast(
        res.warning || 'Datos de cobro (CLABE SPEI y enlace de pago) guardados correctamente',
        !res.warning
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Error al guardar datos de cobro');
    } finally {
      setSavingCobro(false);
    }
  };

  const handleUpdateOrder = async (pedido: PedidoProveedor) => {
    const draft = orderEdits[pedido.id] || {
      total: pedido.totalConfirmado !== null ? String(pedido.totalConfirmado) : '',
      nota: pedido.notaProveedor || '',
      estatus: pedido.estatus === 'Enviado' ? 'Recibido' : pedido.estatus,
    };
    const parsedTotal = draft.total.trim() === '' ? null : Number(draft.total);
    if (parsedTotal !== null && (!Number.isFinite(parsedTotal) || parsedTotal < 0)) {
      onShowToast('Ingresa un total confirmado válido.');
      return;
    }
    setSavingOrderId(pedido.id);
    try {
      const res = await updatePedidoProveedor(pedido.id, {
        estatus: draft.estatus,
        totalConfirmado: parsedTotal,
        notaProveedor: draft.nota.trim(),
      });
      onShowToast(
        res.warning || `Pedido ${pedido.folio} actualizado a "${draft.estatus}"`,
        !res.warning
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'No se pudo actualizar el pedido');
    } finally {
      setSavingOrderId(null);
    }
  };

  return (
    <section
      id="view-portal-proveedores"
      className="max-w-[980px] mx-auto px-3 sm:px-5 pt-3 pb-28 flex flex-col gap-4"
    >
      {/* Encabezado */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/95 p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-md">
            <Store className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="m-0 text-[18px] sm:text-[21px] font-black text-slate-900 dark:text-white leading-tight">
                Portal de Proveedores
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-400/40">
                Acceso por Código Único
              </span>
            </div>
            <p className="m-0 mt-0.5 text-[12px] sm:text-[13px] text-slate-600 dark:text-slate-300">
              {provider
                ? `${provider.nombreComercial} · Código ${provider.codigoUnico}${provider.ciudad ? ` · ${provider.ciudad}` : ''}`
                : 'Gestiona precios oficiales, existencias, pedidos entrantes y cobros directos SPEI.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {provider && (
            <button
              type="button"
              id="btn-provider-logout"
              onClick={handleLogoutProvider}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cambiar Código</span>
            </button>
          )}
          <button
            type="button"
            id="btn-provider-back"
            onClick={onBack}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-[12.5px] font-extrabold cursor-pointer"
          >
            ← Volver
          </button>
        </div>
      </div>

      {/* Pantalla de acceso por Código de Proveedor */}
      {!provider ? (
        <div
          id="provider-code-gate"
          className="max-w-[520px] w-full mx-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-md flex flex-col gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="m-0 text-[16.5px] font-black text-slate-900 dark:text-white">
                Ingresar con Código de Proveedor
              </h2>
              <p className="m-0 mt-1 text-[12.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Introduce el código único asignado por el Administrador para administrar tus precios de catálogo oficial (Herralum, Panorama, Indalum, Perfileto, Alumer), atender pedidos y configurar tu cuenta SPEI.
              </p>
            </div>
          </div>

          <form onSubmit={handleLoginByCode} className="flex flex-col gap-3">
            <div>
              <label
                htmlFor="input-provider-code"
                className="block text-[12px] font-extrabold text-slate-700 dark:text-slate-200 mb-1"
              >
                Código de Proveedor
              </label>
              <input
                id="input-provider-code"
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="Ej. PROV-ALUM-7K9P"
                autoComplete="off"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white mono text-[15px] font-extrabold tracking-wider uppercase"
              />
            </div>

            {authError && (
              <div
                id="provider-auth-error"
                role="alert"
                className="p-3 rounded-xl border border-rose-300 dark:border-rose-500/60 bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-100 text-[12px] font-bold"
              >
                {authError}
              </div>
            )}

            <button
              type="submit"
              id="btn-provider-enter"
              disabled={authLoading}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[14px] cursor-pointer disabled:opacity-60 transition-colors"
            >
              {authLoading ? 'Validando código...' : 'Entrar al Panel de Proveedor'}
            </button>
          </form>

          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700/70 bg-slate-50 dark:bg-slate-950/60 text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
            <strong className="text-slate-900 dark:text-white">¿Eres distribuidor de aluminio o herrajes?</strong>{' '}
            El Administrador de Aluminero Pro genera tu Código Único desde el Panel de Administrador → pestaña <em>Proveedores</em>.
          </div>
        </div>
      ) : (
        /* Workspace del Proveedor */
        <div className="flex flex-col gap-4">
          {/* Pestañas */}
          <div
            role="tablist"
            aria-label="Secciones del Portal de Proveedores"
            className="grid grid-cols-3 gap-2"
          >
            {[
              {
                id: 'pedidos' as const,
                shortLabel: `Pedidos (${pedidos.length})`,
                label: `Pedidos Entrantes (${pedidos.length})`,
                icon: ClipboardList,
              },
              {
                id: 'precios' as const,
                shortLabel: `Precios (${provider.preciosCatalogo?.length || 0})`,
                label: `Precios y Stock (${provider.preciosCatalogo?.length || 0})`,
                icon: Tag,
              },
              {
                id: 'cobro' as const,
                shortLabel: 'Cobro',
                label: 'Datos de Cobro',
                icon: CreditCard,
              },
            ].map(({ id, shortLabel, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`tab-provider-${id}`}
                  aria-selected={active}
                  onClick={() => setActiveTab(id)}
                  className={`min-h-[44px] px-2 sm:px-3 py-2 rounded-xl border text-[11.5px] sm:text-[13px] font-extrabold flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                    active
                      ? 'border-emerald-500 bg-emerald-600 text-white shadow-sm'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                  <span className="sm:hidden">{shortLabel}</span>
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: PEDIDOS ENTRANTES */}
          {activeTab === 'pedidos' && (
            <div id="provider-panel-pedidos" className="flex flex-col gap-3">
              {pedidos.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/70 p-8 text-center">
                  <PackageCheck className="w-10 h-10 mx-auto text-slate-400 mb-2" aria-hidden="true" />
                  <h3 className="m-0 text-[15px] font-extrabold text-slate-900 dark:text-white">
                    Aún no tienes pedidos entrantes
                  </h3>
                  <p className="m-0 mt-1 text-[12.5px] text-slate-600 dark:text-slate-400">
                    Cuando los talleres con Versión Vitalicia te envíen sus listas de faltantes, aparecerán aquí en tiempo real.
                  </p>
                </div>
              ) : (
                pedidos.map((pedido) => {
                  const edit = orderEdits[pedido.id] || {
                    total: pedido.totalConfirmado !== null ? String(pedido.totalConfirmado) : '',
                    nota: pedido.notaProveedor || '',
                    estatus: pedido.estatus === 'Enviado' ? 'Recibido' : pedido.estatus,
                  };
                  const stepIdx = getPedidoProgressIndex(pedido.estatus);
                  return (
                    <article
                      key={pedido.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm flex flex-col gap-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-sky-300 text-[11.5px] font-black border border-slate-200 dark:border-slate-700">
                              {pedido.folio}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200">
                              {pedido.estatus}
                            </span>
                            {pedido.pagoReportadoAt && (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-200">
                                💳 Comprobante enviado por cliente
                              </span>
                            )}
                          </div>
                          <h3 className="m-0 mt-1.5 text-[15.5px] font-black text-slate-900 dark:text-white">
                            {pedido.proyecto}
                          </h3>
                          <p className="m-0 text-[12px] text-slate-600 dark:text-slate-300">
                            Taller: <strong>{pedido.tallerNombre || 'Taller Aluminero Pro'}</strong>
                            {pedido.tallerTelefono ? ` · Tel: ${pedido.tallerTelefono}` : ''}
                            {' · '}
                            {new Date(pedido.createdAt).toLocaleString('es-MX')}
                          </p>
                        </div>
                        {pedido.totalConfirmado !== null && (
                          <div className="text-right">
                            <div className="text-[10.5px] uppercase font-bold text-slate-500 dark:text-slate-400">
                              Total confirmado
                            </div>
                            <div className="mono text-[18px] font-black text-emerald-600 dark:text-emerald-400">
                              {formatMXN(pedido.totalConfirmado)}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Barra de progreso visual */}
                      <div className="grid grid-cols-4 gap-1.5">
                        {PEDIDO_PROVEEDOR_STEPS.map((st) => {
                          const done = stepIdx >= st.index;
                          return (
                            <div
                              key={st.key}
                              className={`rounded-lg px-2 py-1.5 text-center border text-[10.5px] font-extrabold ${
                                done
                                  ? 'bg-emerald-600 text-white border-emerald-500'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {st.shortLabel}
                            </div>
                          );
                        })}
                      </div>

                      {/* Lista de materiales solicitados */}
                      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                        <table className="w-full text-left border-collapse text-[12px] min-w-[480px]">
                          <thead>
                            <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                              <th className="p-2">Clave Oficial</th>
                              <th className="p-2">Pieza / Material</th>
                              <th className="p-2">Color / Acabado</th>
                              <th className="p-2 text-right">Cantidad</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pedido.itemsFaltantes.map((it, idx) => (
                              <tr
                                key={`${it.claveOficial}-${idx}`}
                                className="border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                              >
                                <td className="p-2 mono font-bold text-sky-700 dark:text-sky-300">
                                  {it.claveOficial}
                                </td>
                                <td className="p-2 font-semibold text-slate-900 dark:text-white">
                                  {it.nombreTecnico}
                                </td>
                                <td className="p-2 text-slate-600 dark:text-slate-300">
                                  {it.colorAcabado}
                                </td>
                                <td className="p-2 text-right mono font-black text-slate-900 dark:text-white">
                                  {it.cantidad} {it.unidad}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Comprobante de pago del cliente si existe */}
                      {(pedido.comprobantePagoRef || pedido.comprobantePagoDataUrl) && (
                        <div className="p-3 rounded-xl border border-sky-300 dark:border-sky-500/50 bg-sky-50 dark:bg-sky-950/40 flex flex-wrap items-center justify-between gap-3">
                          <div className="text-[12px] text-sky-950 dark:text-sky-100">
                            <strong className="block">Comprobante de pago reportado por el taller:</strong>
                            <span>
                              Referencia / Folio: <strong>{pedido.comprobantePagoRef || 'Adjunto en imagen'}</strong>
                            </span>
                          </div>
                          {pedido.comprobantePagoDataUrl && (
                            <img
                              src={pedido.comprobantePagoDataUrl}
                              alt="Comprobante de pago"
                              className="h-16 w-auto rounded-lg border border-sky-400/60 object-cover"
                            />
                          )}
                        </div>
                      )}

                      {/* Controles de confirmación y estatus */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <div>
                          <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1">
                            Total confirmado ($ MXN)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={edit.total}
                            onChange={(e) =>
                              setOrderEdits((prev) => ({
                                ...prev,
                                [pedido.id]: { ...edit, total: e.target.value },
                              }))
                            }
                            placeholder="Ej. 4850"
                            className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white mono font-bold text-[13px]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1">
                            Estatus del pedido
                          </label>
                          <select
                            value={edit.estatus}
                            onChange={(e) =>
                              setOrderEdits((prev) => ({
                                ...prev,
                                [pedido.id]: {
                                  ...edit,
                                  estatus: e.target.value as PedidoProveedorStatus,
                                },
                              }))
                            }
                            className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white font-bold text-[13px]"
                          >
                            {PEDIDO_PROVEEDOR_STATUS_OPTIONS.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1">
                            Nota de disponibilidad / entrega
                          </label>
                          <input
                            type="text"
                            value={edit.nota}
                            onChange={(e) =>
                              setOrderEdits((prev) => ({
                                ...prev,
                                [pedido.id]: { ...edit, nota: e.target.value },
                              }))
                            }
                            placeholder="Ej. Todo disponible para recoger hoy 4 pm"
                            className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[12.5px]"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={savingOrderId === pedido.id}
                          onClick={() => void handleUpdateOrder(pedido)}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[13px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          <span>
                            {savingOrderId === pedido.id
                              ? 'Actualizando...'
                              : 'Confirmar Disponibilidad y Actualizar Estatus'}
                          </span>
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 2: PRECIOS, COLORES Y DISPONIBILIDAD EN CLAVES OFICIALES */}
          {activeTab === 'precios' && (
            <div id="provider-panel-precios" className="flex flex-col gap-4">
              {/* Alta rápida de clave personalizada */}
              <form
                onSubmit={handleAddCustomCatalogKey}
                className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 flex flex-col gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 text-[14.5px] font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                    <span>Registrar o actualizar clave oficial propia</span>
                  </h3>
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    Herralum · Panorama · Indalum · Perfileto · Alumer
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
                  <input
                    type="text"
                    value={customClave}
                    onChange={(e) => setCustomClave(e.target.value.toUpperCase())}
                    placeholder="Clave (ej. HL-CAR-300)"
                    className="sm:col-span-1 min-h-[40px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white mono text-[12px] font-bold"
                  />
                  <input
                    type="text"
                    value={customNombre}
                    onChange={(e) => setCustomNombre(e.target.value)}
                    placeholder="Nombre técnico de perfil o herraje"
                    className="sm:col-span-2 min-h-[40px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[12.5px]"
                  />
                  <select
                    value={customMarca}
                    onChange={(e) => setCustomMarca(e.target.value)}
                    className="sm:col-span-1 min-h-[40px] px-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[12px] font-bold"
                  >
                    {SUPPLIER_CATALOG_BRANDS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                  <select
                    value={customCategoria}
                    onChange={(e) => setCustomCategoria(e.target.value as ProveedorCatalogCategoria)}
                    className="sm:col-span-1 min-h-[40px] px-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[12px] font-bold"
                  >
                    {(['Perfil', 'Herraje', 'Escuadra', 'Felpa', 'Vinil', 'Vidrio'] as const).map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    value={customPrecio}
                    onChange={(e) => setCustomPrecio(e.target.value)}
                    placeholder="$ Precio MXN"
                    className="sm:col-span-1 min-h-[40px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white mono text-[12.5px] font-bold"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    value={customUnidad}
                    onChange={(e) => setCustomUnidad(e.target.value)}
                    placeholder="Unidad (ej. tramo 6.10 m, pza, m)"
                    className="min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[12px] w-full sm:w-[240px]"
                  />
                  <button
                    type="submit"
                    disabled={savingCatalog}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[12.5px] cursor-pointer disabled:opacity-60"
                  >
                    + Agregar al Catálogo del Proveedor
                  </button>
                </div>
              </form>

              {/* Lista activa de precios configurados por el proveedor */}
              {(provider.preciosCatalogo || []).length > 0 && (
                <div className="rounded-2xl border border-emerald-300 dark:border-emerald-500/40 bg-white dark:bg-slate-900 p-4 flex flex-col gap-2.5">
                  <h3 className="m-0 text-[14.5px] font-black text-slate-900 dark:text-white">
                    Mis Claves Publicadas ({provider.preciosCatalogo.length})
                  </h3>
                  <div className="flex flex-col gap-2">
                    {provider.preciosCatalogo.map((item) => (
                      <div
                        key={item.clave}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 flex flex-col gap-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="mono px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-200 text-[11px] font-black mr-2">
                              {item.clave}
                            </span>
                            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mr-2">
                              {item.marca} · {item.categoria}
                            </span>
                            <strong className="text-[13px] text-slate-900 dark:text-white">
                              {item.nombre}
                            </strong>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="mono text-[14px] font-black text-emerald-600 dark:text-emerald-400">
                              {formatMXN(item.precioUnitario)} / {item.unidad}
                            </span>
                            <button
                              type="button"
                              disabled={savingCatalog}
                              onClick={() =>
                                void handleUpsertCatalogItem({
                                  ...item,
                                  disponible: !item.disponible,
                                  updatedAt: Date.now(),
                                })
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer border ${
                                item.disponible
                                  ? 'bg-emerald-600 text-white border-emerald-500'
                                  : 'bg-rose-600/20 text-rose-700 dark:text-rose-200 border-rose-400/50'
                              }`}
                            >
                              {item.disponible ? '✓ Disponible' : 'Sin stock'}
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 mr-1">
                            Colores:
                          </span>
                          {SUPPLIER_COLOR_OPTIONS.map((color) => {
                            const selected = item.coloresDisponibles.includes(color);
                            return (
                              <button
                                key={color}
                                type="button"
                                disabled={savingCatalog}
                                onClick={() => void handleToggleColorOnItem(item, color)}
                                className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold cursor-pointer border ${
                                  selected
                                    ? 'bg-blue-600 text-white border-blue-500'
                                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600'
                                }`}
                              >
                                {color}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Explorador de claves oficiales para adoptar en 1 clic */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="m-0 text-[14.5px] font-black text-slate-900 dark:text-white">
                    Catálogo de Claves Oficiales (Agregar precio en 1 clic)
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search
                        className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={catalogSearch}
                        onChange={(e) => setCatalogSearch(e.target.value)}
                        placeholder="Buscar clave o perfil..."
                        className="min-h-[36px] pl-8 pr-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[12px]"
                      />
                    </div>
                    <select
                      value={brandFilter}
                      onChange={(e) => setBrandFilter(e.target.value)}
                      className="min-h-[36px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[12px] font-bold"
                    >
                      <option value="Todas">Todas las marcas</option>
                      {SUPPLIER_CATALOG_BRANDS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[360px] overflow-y-auto pr-1">
                  {filteredTemplates.slice(0, 30).map((tpl) => {
                    const existing = (provider.preciosCatalogo || []).find(
                      (p) => p.clave.toUpperCase() === tpl.clave.toUpperCase()
                    );
                    return (
                      <div
                        key={`${tpl.clave}-${tpl.nombre}`}
                        className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/50 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="mono text-[11px] font-black text-sky-700 dark:text-sky-300">
                              {tpl.clave}
                            </span>
                            <span className="text-[10px] font-bold text-slate-500">
                              {tpl.marca}
                            </span>
                          </div>
                          <div className="text-[12px] font-bold text-slate-900 dark:text-white truncate">
                            {tpl.nombre}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={savingCatalog}
                          onClick={() =>
                            void handleUpsertCatalogItem({
                              clave: tpl.clave,
                              nombre: tpl.nombre,
                              marca: tpl.marca,
                              categoria: tpl.categoria,
                              precioUnitario: existing?.precioUnitario || tpl.precioBaseSugerido,
                              unidad: tpl.unidad,
                              coloresDisponibles: existing?.coloresDisponibles || [
                                'Natural',
                                'Blanco',
                                'Negro',
                              ],
                              disponible: true,
                              updatedAt: Date.now(),
                            })
                          }
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold shrink-0 cursor-pointer border ${
                            existing
                              ? 'bg-emerald-600/20 text-emerald-700 dark:text-emerald-200 border-emerald-400/50'
                              : 'bg-blue-600 hover:bg-blue-700 text-white border-blue-500'
                          }`}
                        >
                          {existing ? '✓ Agregada' : `+ ${formatMXN(tpl.precioBaseSugerido)}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: DATOS DE COBRO (CLABE SPEI / ENLACE DE PAGO) */}
          {activeTab === 'cobro' && (
            <form
              id="provider-panel-cobro"
              onSubmit={handleSaveCobro}
              className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col gap-3.5"
            >
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-emerald-500" aria-hidden="true" />
                <div>
                  <h3 className="m-0 text-[15.5px] font-black text-slate-900 dark:text-white">
                    Datos de Cobro Directo
                  </h3>
                  <p className="m-0 text-[12px] text-slate-600 dark:text-slate-300">
                    Estos datos se muestran automáticamente al taller Vitalicio para pagarte sin intermediarios.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                    CLABE Interbancaria SPEI (18 dígitos)
                  </label>
                  <input
                    id="input-provider-clabe"
                    type="text"
                    maxLength={18}
                    value={clabeSpei}
                    onChange={(e) => setClabeSpei(e.target.value.replace(/\D/g, '').slice(0, 18))}
                    placeholder="012345678901234567"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white mono text-[14px] font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                    Banco
                  </label>
                  <input
                    type="text"
                    value={banco}
                    onChange={(e) => setBanco(e.target.value)}
                    placeholder="Ej. BBVA, Santander, Banorte, STP"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                    Titular / Razón Social
                  </label>
                  <input
                    type="text"
                    value={titularCuenta}
                    onChange={(e) => setTitularCuenta(e.target.value)}
                    placeholder="Nombre del titular o empresa"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                    Enlace de pago personalizado (opcional)
                  </label>
                  <input
                    id="input-provider-paylink"
                    type="url"
                    value={enlacePago}
                    onChange={(e) => setEnlacePago(e.target.value)}
                    placeholder="https://mpago.la/... o https://clip.mx/..."
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sel-provider-estado"
                    className="block text-[12px] font-extrabold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    Estado (República Mexicana)
                  </label>
                  <select
                    id="sel-provider-estado"
                    value={estadoProv}
                    onChange={(e) => setEstadoProv(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px] font-bold"
                  >
                    <option value="">Cobertura nacional / Sin estado</option>
                    {ESTADOS_MEXICO.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="input-provider-municipio"
                    className="block text-[12px] font-extrabold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    Municipio / Ciudad
                  </label>
                  <input
                    id="input-provider-municipio"
                    type="text"
                    value={municipioProv}
                    onChange={(e) => setMunicipioProv(e.target.value)}
                    placeholder="Ej. Guadalajara, Cuernavaca..."
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[13px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                  Instrucciones de pago / facturación
                </label>
                <textarea
                  rows={2}
                  value={notasCobro}
                  onChange={(e) => setNotasCobro(e.target.value)}
                  placeholder="Ej. Indicar folio del pedido en el concepto SPEI. Facturamos el mismo día."
                  className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-[12.5px]"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  id="btn-provider-save-cobro"
                  disabled={savingCobro}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[13.5px] cursor-pointer disabled:opacity-60"
                >
                  {savingCobro ? 'Guardando...' : 'Guardar Datos de Cobro'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
};
