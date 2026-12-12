import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Lock,
  Send,
  Sparkles,
  Store,
  Truck,
  Upload,
} from 'lucide-react';
import {
  ESTADOS_MEXICO,
  inferEstadoFromUbicacion,
  normalizeEstadoMexico,
  TODO_MEXICO_FILTER,
  type KitCompletoMostrador,
} from '../utils/alumineroLogic';
import {
  buildMissingOrderItemsFromKit,
  createPedidoProveedor,
  getPedidoProgressIndex,
  PEDIDO_PROVEEDOR_STEPS,
  subscribePedidosByCliente,
  subscribeProveedores,
  updatePedidoProveedor,
  type PedidoProveedor,
  type ProveedorRegistro,
} from '../utils/proveedoresService';
import { formatMXN } from '../utils/storageHelpers';

interface Props {
  isVitalicio: boolean;
  hasFullAccess?: boolean;
  deviceId: string;
  tallerNombre: string;
  tallerTelefono: string;
  kit: KitCompletoMostrador;
  onOpenProModal?: () => void;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

export const PedidosProveedoresPanel: React.FC<Props> = ({
  isVitalicio,
  hasFullAccess = false,
  deviceId,
  tallerNombre,
  tallerTelefono,
  kit,
  onOpenProModal,
  onShowToast,
}) => {
  const effectiveFullAccess = Boolean(isVitalicio || hasFullAccess);
  const [proveedores, setProveedores] = useState<ProveedorRegistro[]>([]);
  const [estadoFilter, setEstadoFilter] = useState<string>(TODO_MEXICO_FILTER);
  const [selectedProveedorId, setSelectedProveedorId] = useState<string>('');
  const [pedidos, setPedidos] = useState<PedidoProveedor[]>([]);
  const [sending, setSending] = useState(false);

  // Estado por pedido para adjuntar comprobante
  const [receiptRefs, setReceiptRefs] = useState<Record<string, string>>({});
  const [receiptImages, setReceiptImages] = useState<Record<string, string>>({});
  const [savingReceiptId, setSavingReceiptId] = useState<string | null>(null);

  useEffect(() => {
    if (!effectiveFullAccess) return;
    const unsubProv = subscribeProveedores((list) => {
      const activos = list.filter((p) => p.activo);
      setProveedores(activos);
      setSelectedProveedorId((prev) => {
        if (prev && activos.some((a) => a.id === prev)) return prev;
        return activos[0]?.id || '';
      });
    });
    const unsubPed = subscribePedidosByCliente(deviceId || 'DEV-LOCAL', (list) => {
      setPedidos(list);
    });
    return () => {
      unsubProv();
      unsubPed();
    };
  }, [effectiveFullAccess, deviceId]);

  const filteredProveedores = useMemo(() => {
    if (estadoFilter === TODO_MEXICO_FILTER) return proveedores;
    return proveedores.filter((p) => {
      const st = normalizeEstadoMexico(p.estado) || inferEstadoFromUbicacion(p.ciudad);
      return st === estadoFilter;
    });
  }, [proveedores, estadoFilter]);

  useEffect(() => {
    if (filteredProveedores.length === 0) {
      setSelectedProveedorId('');
      return;
    }
    setSelectedProveedorId((prev) =>
      filteredProveedores.some((p) => p.id === prev) ? prev : filteredProveedores[0].id
    );
  }, [filteredProveedores]);

  const missingItems = useMemo(() => buildMissingOrderItemsFromKit(kit), [kit]);
  const selectedProveedor = useMemo(
    () => filteredProveedores.find((p) => p.id === selectedProveedorId) || null,
    [filteredProveedores, selectedProveedorId]
  );

  const handleSendOrder = async () => {
    if (!effectiveFullAccess) {
      onOpenProModal?.();
      return;
    }
    if (!selectedProveedor) {
      onShowToast('Selecciona un proveedor registrado primero.');
      return;
    }
    if (missingItems.length === 0) {
      onShowToast('No hay materiales pendientes para enviar en esta cotización.');
      return;
    }

    setSending(true);
    try {
      const res = await createPedidoProveedor({
        proveedorId: selectedProveedor.id,
        proveedorNombre: selectedProveedor.nombreComercial,
        proveedorCodigo: selectedProveedor.codigoUnico,
        clienteDeviceId: deviceId || 'DEV-LOCAL',
        tallerNombre: tallerNombre || 'Mi Taller Aluminero',
        tallerTelefono: tallerTelefono || '',
        proyecto: kit.proyecto || 'Obra actual',
        itemsFaltantes: missingItems,
        clabeSpeiSnapshot: selectedProveedor.clabeSpei || '',
        bancoSnapshot: selectedProveedor.banco || '',
        titularSnapshot: selectedProveedor.titularCuenta || selectedProveedor.nombreComercial,
        enlacePagoSnapshot: selectedProveedor.enlacePago || '',
      });
      setPedidos((prev) => [res.pedido, ...prev.filter((p) => p.id !== res.pedido.id)]);
      onShowToast(
        res.warning || `Pedido ${res.pedido.folio} enviado a ${selectedProveedor.nombreComercial}`,
        !res.warning
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Error al enviar el pedido');
    } finally {
      setSending(false);
    }
  };

  const handleReceiptFileChange = (pedidoId: string, file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 720;
        const scale = Math.min(1, maxW / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || 1) * scale));
        const h = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
          setReceiptImages((prev) => ({ ...prev, [pedidoId]: dataUrl }));
          onShowToast('Imagen de comprobante lista para enviar', true);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitReceipt = async (pedido: PedidoProveedor) => {
    const refText = (receiptRefs[pedido.id] ?? pedido.comprobantePagoRef ?? '').trim();
    const imgData = receiptImages[pedido.id] ?? pedido.comprobantePagoDataUrl ?? '';
    if (!refText && !imgData) {
      onShowToast('Ingresa una referencia de pago o adjunta la foto del comprobante.');
      return;
    }
    setSavingReceiptId(pedido.id);
    try {
      const nowTs = Date.now();
      const res = await updatePedidoProveedor(pedido.id, {
        comprobantePagoRef: refText || 'Comprobante adjunto',
        comprobantePagoDataUrl: imgData,
        pagoReportadoAt: nowTs,
      });
      setPedidos((prev) =>
        prev.map((p) =>
          p.id === pedido.id
            ? {
                ...p,
                comprobantePagoRef: refText || 'Comprobante adjunto',
                comprobantePagoDataUrl: imgData,
                pagoReportadoAt: nowTs,
                updatedAt: nowTs,
              }
            : p
        )
      );
      onShowToast(
        res.warning || `Comprobante de pago registrado en pedido ${pedido.folio}`,
        !res.warning
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'No se pudo registrar el comprobante');
    } finally {
      setSavingReceiptId(null);
    }
  };

  return (
    <div
      id="pedidos-proveedores-vitalicio-card"
      className="mt-4 rounded-2xl border-2 border-amber-400/60 dark:border-amber-400/50 bg-gradient-to-br from-amber-50/80 via-white to-emerald-50/50 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/35 p-4 flex flex-col gap-3.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-black uppercase tracking-wide bg-amber-500 text-slate-950">
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              <span>Exclusivo Versión Vitalicia</span>
            </span>
            <span className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
              Seguimiento en Tiempo Real
            </span>
          </div>
          <h4 className="m-0 mt-1.5 text-[15px] sm:text-[16px] font-black text-slate-900 dark:text-white flex items-center gap-1.5">
            <Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span>Envío y Seguimiento de Pedidos a Proveedores</span>
          </h4>
          <p className="m-0 mt-0.5 text-[12px] text-slate-600 dark:text-slate-300">
            Envía tu lista de faltantes (perfiles + herrajes, escuadras, felpas y viniles) a proveedores registrados, sigue el avance en vivo y paga directo vía SPEI o enlace.
          </p>
        </div>
      </div>

      {!effectiveFullAccess ? (
        <div
          id="pedidos-vitalicio-locked"
          className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-white/90 dark:bg-slate-950/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <Lock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-[12px] text-slate-700 dark:text-slate-200 leading-relaxed">
              <strong className="block text-slate-900 dark:text-white">
                Función exclusiva para usuarios con Licencia Vitalicia
              </strong>
              Actualiza a <strong>Versión Vitalicia</strong> para enviar pedidos directos a proveedores oficiales, ver barra de avance en tiempo real (<em>Enviado → En preparación → Listo → Entregado</em>) y reportar tu pago SPEI.
            </div>
          </div>
          {onOpenProModal && (
            <button
              type="button"
              id="btn-upgrade-vitalicio-pedidos"
              onClick={onOpenProModal}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[12.5px] whitespace-nowrap cursor-pointer shrink-0"
            >
              Ver Versión Vitalicia
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          {/* Selector de proveedor + envío */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 p-3.5 flex flex-col gap-3">
            {proveedores.length === 0 ? (
              <div className="text-[12px] text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <Store className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                <span>
                  Aún no hay proveedores registrados activos. El Administrador puede dar de alta proveedores desde el Panel Admin → pestaña <strong>Proveedores</strong>.
                </span>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                  <div>
                    <label
                      htmlFor="select-proveedor-estado-filter"
                      className="block text-[11.5px] font-extrabold text-slate-700 dark:text-slate-200 mb-1"
                    >
                      Filtrar por Estado
                    </label>
                    <select
                      id="select-proveedor-estado-filter"
                      value={estadoFilter}
                      onChange={(e) => setEstadoFilter(e.target.value)}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white font-bold text-[12.5px]"
                    >
                      <option value={TODO_MEXICO_FILTER}>Todo México</option>
                      {ESTADOS_MEXICO.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="select-proveedor-pedido"
                      className="block text-[11.5px] font-extrabold text-slate-700 dark:text-slate-200 mb-1"
                    >
                      Elige Proveedor Registrado ({filteredProveedores.length} disponible{filteredProveedores.length === 1 ? '' : 's'})
                    </label>
                    <select
                      id="select-proveedor-pedido"
                      value={selectedProveedorId}
                      onChange={(e) => setSelectedProveedorId(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white font-bold text-[13px]"
                    >
                      {filteredProveedores.length === 0 ? (
                        <option value="">Sin proveedores en {estadoFilter}</option>
                      ) : (
                        filteredProveedores.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nombreComercial}
                            {p.estado ? ` · ${p.estado}` : p.ciudad ? ` (${p.ciudad})` : ''}
                            {p.marcas?.length ? ` · ${p.marcas.slice(0, 3).join(', ')}` : ''}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <button
                    type="button"
                    id="btn-enviar-pedido-proveedor"
                    disabled={sending || missingItems.length === 0 || !selectedProveedor}
                    onClick={() => void handleSendOrder()}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[13px] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {sending
                        ? 'Enviando...'
                        : `Enviar Pedido (${missingItems.length} ítem${missingItems.length === 1 ? '' : 's'})`}
                    </span>
                  </button>
                </div>

                {selectedProveedor && (
                  <div className="text-[11.5px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-4 gap-y-1">
                    {selectedProveedor.telefono && (
                      <span>📞 {selectedProveedor.telefono}</span>
                    )}
                    {selectedProveedor.clabeSpei && (
                      <span>🏦 SPEI configurado ({selectedProveedor.banco || 'Cuenta verificada'})</span>
                    )}
                    {selectedProveedor.enlacePago && <span>💳 Acepta pago por enlace</span>}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Seguimiento visual en tiempo real de pedidos enviados */}
          {pedidos.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="text-[12px] font-black uppercase tracking-wide text-slate-700 dark:text-slate-200">
                Seguimiento de Pedidos ({pedidos.length})
              </div>
              {pedidos.slice(0, 6).map((pedido) => {
                const stepIdx = getPedidoProgressIndex(pedido.estatus);
                const progressPct = Math.round(((stepIdx + 1) / PEDIDO_PROVEEDOR_STEPS.length) * 100);
                return (
                  <div
                    key={pedido.id}
                    data-pedido-folio={pedido.folio}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/80 p-3.5 flex flex-col gap-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-sky-700 dark:text-sky-300 text-[11px] font-black mr-2">
                          {pedido.folio}
                        </span>
                        <strong className="text-[13.5px] text-slate-900 dark:text-white">
                          {pedido.proveedorNombre}
                        </strong>
                        <span className="block text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Obra: {pedido.proyecto} · {pedido.itemsFaltantes.length} partidas
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200">
                          {pedido.estatus}
                        </span>
                        {pedido.totalConfirmado !== null && (
                          <div className="mono text-[15px] font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                            {formatMXN(pedido.totalConfirmado)}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Barra visual de progreso */}
                    <div className="flex flex-col gap-1.5">
                      <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-300"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <div className="grid grid-cols-4 gap-1 text-[10px] font-extrabold">
                        {PEDIDO_PROVEEDOR_STEPS.map((st) => {
                          const reached = stepIdx >= st.index;
                          return (
                            <div
                              key={st.key}
                              className={`text-center ${
                                reached
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              {reached ? '✓ ' : ''}
                              {st.shortLabel}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {pedido.notaProveedor && (
                      <div className="p-2 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-500/30 text-[11.5px] text-sky-900 dark:text-sky-100">
                        <strong>Nota del proveedor:</strong> {pedido.notaProveedor}
                      </div>
                    )}

                    {/* Datos de pago SPEI / Enlace y Comprobante */}
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex flex-col gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                        <span className="font-extrabold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                          <CreditCard className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                          <span>Pago Directo al Proveedor</span>
                        </span>
                        {pedido.pagoReportadoAt && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-extrabold">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Comprobante enviado</span>
                          </span>
                        )}
                      </div>

                      {pedido.clabeSpeiSnapshot && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] bg-white dark:bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800">
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 mr-1.5">
                              CLABE SPEI ({pedido.bancoSnapshot || 'Banco'}):
                            </span>
                            <strong className="mono text-slate-900 dark:text-white">
                              {pedido.clabeSpeiSnapshot}
                            </strong>
                            {pedido.titularSnapshot && (
                              <span className="block text-[10.5px] text-slate-500 dark:text-slate-400">
                                Titular: {pedido.titularSnapshot}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(pedido.clabeSpeiSnapshot);
                                onShowToast('CLABE SPEI copiada al portapapeles', true);
                              } catch {
                                onShowToast('No se pudo copiar la CLABE');
                              }
                            }}
                            className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                          >
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            <span>Copiar</span>
                          </button>
                        </div>
                      )}

                      {pedido.enlacePagoSnapshot && (
                        <a
                          href={pedido.enlacePagoSnapshot}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full sm:w-auto self-start px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11.5px] font-extrabold no-underline inline-flex items-center gap-1.5"
                        >
                          <span>Abrir Enlace de Pago del Proveedor</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      )}

                      {/* Adjuntar o marcar comprobante de pago */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={receiptRefs[pedido.id] ?? pedido.comprobantePagoRef ?? ''}
                          onChange={(e) =>
                            setReceiptRefs((prev) => ({ ...prev, [pedido.id]: e.target.value }))
                          }
                          placeholder="Clave de rastreo SPEI o referencia de pago"
                          className="flex-1 min-w-[180px] min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-[11.5px]"
                        />
                        <label className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{receiptImages[pedido.id] ? 'Foto lista ✓' : 'Foto'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              handleReceiptFileChange(pedido.id, e.target.files?.[0] || null)
                            }
                          />
                        </label>
                        <button
                          type="button"
                          disabled={savingReceiptId === pedido.id}
                          onClick={() => void handleSubmitReceipt(pedido)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-extrabold cursor-pointer disabled:opacity-60"
                        >
                          {savingReceiptId === pedido.id ? 'Enviando...' : 'Marcar Pagado'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
