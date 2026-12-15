import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Link2,
  MessageCircle,
  Palette,
  Phone,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ColorId, VidrioId } from '../utils/alumineroLogic';
import {
  buildApprovalWhatsappUrl,
  buildQuestionWhatsappUrl,
  buildSendInteractiveQuoteToClientWhatsappUrl,
  cleanFolioTag,
  formatClabeDisplay,
  markLocalPresupuestoInteractivoApproved,
  normalizeClabeRawForCopy,
  PresupuestoInteractivoDoc,
  recalculatePresupuestoWithAcabados,
  saveLocalPresupuestoInteractivo,
  splitClientPhoneForWhatsapp,
} from '../utils/presupuestoInteractivo';
import {
  buildAcabadosSeleccion,
  canPartidaSwitchCorredizaProyeccion,
  CLIENTE_APERTURA_OPTIONS,
  CLIENTE_COLOR_OPTIONS,
  CLIENTE_VIDRIO_OPTIONS,
  ClienteAperturaId,
  normalizeClienteApertura,
  normalizeClienteColor,
  normalizeClienteVidrio,
} from '../utils/presupuestoAcabadosLogic';
import {
  formatMXN,
  markCotizacionAprobadaPorCliente,
} from '../utils/storageHelpers';
import { approvePresupuestoInteractivoCloud } from '../utils/cloudSync';

interface PresupuestoInteractivoViewProps {
  doc: PresupuestoInteractivoDoc;
  mode: 'modal' | 'standalone';
  shareUrl?: string;
  publishedInCloud?: boolean;
  onClose?: () => void;
  onApproved?: (updated: PresupuestoInteractivoDoc) => void;
  onTogglePermitirAcabados?: (enabled: boolean) => void;
  onBackToApp?: () => void;
  onShowToast?: (msg: string, topSuccess?: boolean) => void;
}

async function copyTextSafely(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'true');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    }
  } catch {
    return false;
  }
  return false;
}

export const PresupuestoInteractivoView: React.FC<PresupuestoInteractivoViewProps> = ({
  doc: initialDoc,
  mode,
  shareUrl = '',
  publishedInCloud = false,
  onClose,
  onApproved,
  onTogglePermitirAcabados,
  onBackToApp,
  onShowToast,
}) => {
  const [quoteDoc, setQuoteDoc] = useState<PresupuestoInteractivoDoc>(initialDoc);
  const [approving, setApproving] = useState(false);
  const [justApprovedNotice, setJustApprovedNotice] = useState(false);
  const [clabeCopied, setClabeCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [waPrefix, setWaPrefix] = useState<string>(
    () => splitClientPhoneForWhatsapp(initialDoc.clienteTel).prefix
  );
  const [waPhone, setWaPhone] = useState<string>(
    () => splitClientPhoneForWhatsapp(initialDoc.clienteTel).localNumber
  );
  const approvalAnchorRef = useRef<HTMLAnchorElement | null>(null);
  const approvedBannerRef = useRef<HTMLDivElement | null>(null);
  const lastQuoteIdForPhoneRef = useRef<string>(initialDoc.id);

  useEffect(() => {
    if (lastQuoteIdForPhoneRef.current !== initialDoc.id) {
      lastQuoteIdForPhoneRef.current = initialDoc.id;
      const parsed = splitClientPhoneForWhatsapp(initialDoc.clienteTel);
      setWaPrefix(parsed.prefix);
      setWaPhone(parsed.localNumber);
      setJustApprovedNotice(false);
    }
    setQuoteDoc((prev) => {
      if (!prev || prev.id !== initialDoc.id) return initialDoc;
      const preserveLocalApproval =
        prev.estatus === 'aprobado_cliente' && initialDoc.estatus !== 'aprobado_cliente';
      const mergedBase: PresupuestoInteractivoDoc = {
        ...initialDoc,
        banco: initialDoc.banco || prev.banco,
        titularCuenta: initialDoc.titularCuenta || prev.titularCuenta,
        clabeTarjeta: initialDoc.clabeTarjeta || prev.clabeTarjeta,
        vistas: initialDoc.vistas ?? prev.vistas,
        primeraVista: initialDoc.primeraVista ?? prev.primeraVista,
        ultimaVista: initialDoc.ultimaVista ?? prev.ultimaVista,
        ...(preserveLocalApproval
          ? {
              estatus: prev.estatus,
              aprobadoPorClienteAt: prev.aprobadoPorClienteAt,
              partidas: prev.partidas,
              subtotal: prev.subtotal,
              descuentoVal: prev.descuentoVal,
              ivaVal: prev.ivaVal,
              total: prev.total,
              anticipoSugerido: prev.anticipoSugerido,
              acabadosSeleccionados: prev.acabadosSeleccionados,
            }
          : {}),
      };
      if (
        !preserveLocalApproval &&
        mergedBase.estatus !== 'aprobado_cliente' &&
        mergedBase.permitirCambioAcabados &&
        prev.acabadosSeleccionados
      ) {
        return recalculatePresupuestoWithAcabados(mergedBase, {
          color: prev.acabadosSeleccionados.color,
          vidrio: prev.acabadosSeleccionados.vidrio,
          apertura: prev.acabadosSeleccionados.apertura,
        });
      }
      return mergedBase;
    });
  }, [initialDoc]);

  const isApproved = quoteDoc.estatus === 'aprobado_cliente' || quoteDoc.estatus === 'Aprobada';
  const canCustomizeFinishes = Boolean(quoteDoc.permitirCambioAcabados);
  const activeColor: ColorId = normalizeClienteColor(
    quoteDoc.acabadosSeleccionados?.color ??
      quoteDoc.acabadosConfig?.colorBase ??
      quoteDoc.partidas?.[0]?.colorInicial ??
      'natural'
  );
  const activeVidrio: VidrioId = normalizeClienteVidrio(
    quoteDoc.acabadosSeleccionados?.vidrio ??
      quoteDoc.acabadosConfig?.vidrioBase ??
      quoteDoc.partidas?.[0]?.vidrioInicial ??
      'claro6'
  );
  const activeApertura: ClienteAperturaId = normalizeClienteApertura(
    quoteDoc.acabadosSeleccionados?.apertura ??
      quoteDoc.acabadosConfig?.aperturaBase ??
      quoteDoc.partidas?.[0]?.aperturaInicial ??
      'corrediza'
  );

  const handleSelectClientFinishes = (next: {
    color?: ColorId;
    vidrio?: VidrioId;
    apertura?: ClienteAperturaId;
  }) => {
    setQuoteDoc((prev) => {
      if (prev.estatus === 'aprobado_cliente' || prev.estatus === 'Aprobada' || !prev.permitirCambioAcabados) {
        return prev;
      }
      const prevColor = normalizeClienteColor(
        prev.acabadosSeleccionados?.color ??
          prev.acabadosConfig?.colorBase ??
          prev.partidas?.[0]?.colorInicial ??
          'natural'
      );
      const prevVidrio = normalizeClienteVidrio(
        prev.acabadosSeleccionados?.vidrio ??
          prev.acabadosConfig?.vidrioBase ??
          prev.partidas?.[0]?.vidrioInicial ??
          'claro6'
      );
      const prevApertura = normalizeClienteApertura(
        prev.acabadosSeleccionados?.apertura ??
          prev.acabadosConfig?.aperturaBase ??
          prev.partidas?.[0]?.aperturaInicial ??
          'corrediza'
      );
      return recalculatePresupuestoWithAcabados(prev, {
        color: next.color ?? prevColor,
        vidrio: next.vidrio ?? prevVidrio,
        apertura: next.apertura ?? prevApertura,
      });
    });
  };

  const switchableAperturaCount = useMemo(
    () => (quoteDoc.partidas || []).filter((p) => canPartidaSwitchCorredizaProyeccion(p)).length,
    [quoteDoc.partidas]
  );
  const nonSwitchableAperturaCount = Math.max(
    0,
    (quoteDoc.partidas || []).length - switchableAperturaCount
  );

  const cleanFolio = cleanFolioTag(quoteDoc.folio);
  const clabeRaw = normalizeClabeRawForCopy(quoteDoc.clabeTarjeta);
  const clabeFormatted = formatClabeDisplay(quoteDoc.clabeTarjeta);
  const hasBankData = Boolean(
    (quoteDoc.banco || '').trim() ||
      (quoteDoc.titularCuenta || '').trim() ||
      clabeRaw
  );

  const approvalWaUrl = useMemo(
    () =>
      buildApprovalWhatsappUrl({
        folio: quoteDoc.folio,
        total: quoteDoc.total,
        tallerTel: quoteDoc.tallerTel,
        acabadosSeleccionados: quoteDoc.acabadosSeleccionados,
      }),
    [quoteDoc.folio, quoteDoc.total, quoteDoc.tallerTel, quoteDoc.acabadosSeleccionados]
  );

  const questionWaUrl = useMemo(
    () =>
      buildQuestionWhatsappUrl({
        folio: quoteDoc.folio,
        tallerNombre: quoteDoc.tallerNombre,
        tallerTel: quoteDoc.tallerTel,
      }),
    [quoteDoc.folio, quoteDoc.tallerNombre, quoteDoc.tallerTel]
  );

  const sendToClientWaUrl = useMemo(
    () =>
      shareUrl
        ? buildSendInteractiveQuoteToClientWhatsappUrl({
            doc: quoteDoc,
            shareUrl,
            recipientPhone: waPhone,
            countryPrefix: waPrefix,
          })
        : '',
    [quoteDoc, shareUrl, waPhone, waPrefix]
  );

  const approvedDateText = useMemo(() => {
    if (!quoteDoc.aprobadoPorClienteAt) return '';
    try {
      return new Date(quoteDoc.aprobadoPorClienteAt).toLocaleString('es-MX', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }, [quoteDoc.aprobadoPorClienteAt]);

  const handleCopyClabe = async () => {
    if (!clabeRaw) return;
    const ok = await copyTextSafely(clabeRaw);
    if (ok) {
      setClabeCopied(true);
      onShowToast?.('CLABE / Tarjeta copiada al portapapeles', true);
      window.setTimeout(() => setClabeCopied(false), 2600);
    }
  };

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    const ok = await copyTextSafely(shareUrl);
    if (ok) {
      setLinkCopied(true);
      onShowToast?.('Enlace interactivo copiado para compartir', true);
      window.setTimeout(() => setLinkCopied(false), 2600);
    }
  };

  const handleApproveBudget = async () => {
    if (approving) return;
    if (isApproved) {
      if (approvalAnchorRef.current) {
        approvalAnchorRef.current.href = approvalWaUrl;
        approvalAnchorRef.current.click();
      }
      return;
    }
    setApproving(true);
    const now = Math.max(Math.round(Date.now()), Math.round(quoteDoc.createdAt || 0));
    const finalAcabados = canCustomizeFinishes
      ? quoteDoc.acabadosSeleccionados ??
        buildAcabadosSeleccion({
          color: activeColor,
          vidrio: activeVidrio,
          apertura: activeApertura,
        })
      : quoteDoc.acabadosSeleccionados ?? null;
    const updated: PresupuestoInteractivoDoc = {
      ...quoteDoc,
      estatus: 'aprobado_cliente',
      aprobadoPorClienteAt: quoteDoc.aprobadoPorClienteAt || now,
      updatedAt: now,
      ...(finalAcabados ? { acabadosSeleccionados: finalAcabados } : {}),
    };
    const finalWaUrl = buildApprovalWhatsappUrl({
      folio: updated.folio,
      total: updated.total,
      tallerTel: updated.tallerTel,
      acabadosSeleccionados: updated.acabadosSeleccionados,
    });

    // Abrir WhatsApp en el mismo gesto de clic (vista pública ?cot=...) con mensaje y acabados ya armados
    if (mode === 'standalone' && approvalAnchorRef.current) {
      approvalAnchorRef.current.href = finalWaUrl;
      approvalAnchorRef.current.click();
    }

    setQuoteDoc(updated);
    setJustApprovedNotice(true);
    saveLocalPresupuestoInteractivo(updated);
    markLocalPresupuestoInteractivoApproved(updated.id, updated.aprobadoPorClienteAt || now);
    markCotizacionAprobadaPorCliente({
      folio: updated.folio,
      cliente: updated.clienteNombre,
      total: updated.total,
      presupuestoInteractivoId: updated.id,
      aprobadaPorClienteAt: updated.aprobadoPorClienteAt || now,
      acabadosSeleccionados: updated.acabadosSeleccionados
        ? {
            colorLabel: updated.acabadosSeleccionados.colorLabel,
            vidrioLabel: updated.acabadosSeleccionados.vidrioLabel,
            aperturaLabel: updated.acabadosSeleccionados.aperturaLabel,
          }
        : null,
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
    }
    onApproved?.(updated);
    onShowToast?.(`✅ Presupuesto Folio #${cleanFolio} aprobado con éxito`, true);

    try {
      await approvePresupuestoInteractivoCloud(
        updated.id,
        updated.aprobadoPorClienteAt || now,
        updated.permitirCambioAcabados && updated.acabadosSeleccionados
          ? {
              partidas: updated.partidas,
              subtotal: updated.subtotal,
              descuentoVal: updated.descuentoVal,
              ivaVal: updated.ivaVal,
              total: updated.total,
              anticipoSugerido: updated.anticipoSugerido,
              acabadosSeleccionados: updated.acabadosSeleccionados,
            }
          : null,
        updated.createdAt
      );
    } catch {
      // keep local approval even offline
    } finally {
      setApproving(false);
    }

    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        approvedBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  };

  const receiptCard = (
    <article
      id="presupuesto-interactivo-receipt"
      data-preserve-light="true"
      className="w-full max-w-[520px] mx-auto rounded-[24px] bg-white text-slate-900 border border-slate-200 shadow-2xl overflow-hidden"
    >
      {/* Encabezado estilo comprobante */}
      <header className="bg-gradient-to-br from-[#0B2545] via-[#133866] to-[#1D4ED8] text-white px-4 sm:px-5 py-4 sm:py-5">
        <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-x-3 gap-y-2.5">
          <div className="flex items-start gap-2.5 sm:gap-3 flex-1 min-w-[200px]">
            {quoteDoc.tallerLogoDataUrl ? (
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white p-1.5 flex items-center justify-center shrink-0 shadow-md overflow-hidden">
                <img
                  src={quoteDoc.tallerLogoDataUrl}
                  alt={`Logo de ${quoteDoc.tallerNombre}`}
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5 sm:w-6 sm:h-6 text-sky-200" aria-hidden="true" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-sky-200">
                Presupuesto Interactivo
              </div>
              <h1
                id="presupuesto-interactivo-taller-nombre"
                className="m-0 mt-0.5 text-base font-bold leading-tight text-white break-words"
              >
                {quoteDoc.tallerNombre}
              </h1>
              {(quoteDoc.tallerTel || quoteDoc.tallerUbicacion) && (
                <p className="m-0 mt-0.5 text-[11.5px] text-sky-100/90 break-words">
                  {[quoteDoc.tallerTel, quoteDoc.tallerUbicacion].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          </div>

          <div className="shrink-0 ml-auto flex sm:flex-col items-center sm:items-end gap-2 sm:gap-1 text-right">
            <div className="inline-block px-2.5 py-1 rounded-xl bg-white/15 border border-white/25 mono text-[11.5px] font-black text-white whitespace-nowrap">
              Folio #{cleanFolio}
            </div>
            <div className="text-[11px] text-sky-100/85 mono whitespace-nowrap">
              {quoteDoc.fechaLabel}
            </div>
          </div>
        </div>

        {/* Estado de aprobación */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/15">
          <span
            id="presupuesto-interactivo-status"
            data-status={quoteDoc.estatus}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-extrabold ${
              isApproved
                ? 'bg-emerald-400 text-slate-950'
                : 'bg-amber-300/20 border border-amber-300/60 text-amber-100'
            }`}
          >
            {isApproved ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Aprobada por el cliente</span>
              </>
            ) : (
              <span>Pendiente de aprobación</span>
            )}
          </span>
          <span className="text-[11px] text-sky-100/90 font-semibold">
            Vigencia: {quoteDoc.vigenciaDias} días · Entrega: {quoteDoc.tiempoEntrega}
          </span>
        </div>
      </header>

      <div className="p-4 sm:p-5 space-y-4">
        {/* Datos del cliente / proyecto */}
        <div className="rounded-2xl bg-slate-50 border border-slate-200 px-3.5 py-3">
          <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500">
            Preparado para
          </div>
          <div className="text-[15px] font-black text-slate-900 mt-0.5 break-words">
            {quoteDoc.clienteNombre}
          </div>
          {(quoteDoc.clienteTel || quoteDoc.clienteDir) && (
            <div className="text-[12px] text-slate-600 mt-0.5 break-words">
              {[quoteDoc.clienteTel, quoteDoc.clienteDir].filter(Boolean).join(' · ')}
            </div>
          )}
        </div>

        {/* Selector interactivo de acabados para el cliente (solo si el taller activó el interruptor) */}
        {canCustomizeFinishes && (
          <section
            id="presupuesto-cliente-acabados-card"
            aria-label="Personalizar acabados"
            className="rounded-2xl border-[1.5px] border-blue-200 bg-blue-50/70 p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[#0B2545]">
                <Palette className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                <span className="text-[12px] font-black uppercase tracking-wide">
                  Personaliza tus acabados
                </span>
              </div>
              <span className="text-[10.5px] font-bold text-blue-700">
                {isApproved ? 'Elección confirmada' : 'Total en vivo'}
              </span>
            </div>

            {isApproved && quoteDoc.acabadosSeleccionados ? (
              <div
                id="presupuesto-cliente-acabados-resumen"
                className="rounded-xl bg-white border border-blue-200 px-3 py-2 text-[12px] font-bold text-slate-800"
              >
                Perfil: <strong className="text-slate-950">{quoteDoc.acabadosSeleccionados.colorLabel}</strong> · Vidrio:{' '}
                <strong className="text-slate-950">{quoteDoc.acabadosSeleccionados.vidrioLabel}</strong> · Apertura:{' '}
                <strong className="text-slate-950">{quoteDoc.acabadosSeleccionados.aperturaLabel}</strong>
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* 1. Color de perfil */}
                <div>
                  <span className="block text-[11px] font-extrabold text-slate-700 mb-1.5">
                    Color de perfil
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {CLIENTE_COLOR_OPTIONS.map((opt) => {
                      const selected = activeColor === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          id={`btn-cliente-color-${opt.id}`}
                          aria-pressed={selected}
                          data-selected={selected ? 'true' : 'false'}
                          disabled={isApproved || approving}
                          onClick={() => handleSelectClientFinishes({ color: opt.id })}
                          className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border text-[11.5px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                            selected
                              ? 'bg-[#0B2545] text-white border-[#0B2545] ring-2 ring-blue-500/40 shadow-sm'
                              : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full border border-slate-400 shrink-0"
                            style={{ backgroundColor: opt.swatch }}
                            aria-hidden="true"
                          />
                          <span>{opt.corto}</span>
                          {selected && <Check className="w-3 h-3 shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Tipo de vidrio */}
                <div>
                  <span className="block text-[11px] font-extrabold text-slate-700 mb-1.5">
                    Tipo de vidrio
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CLIENTE_VIDRIO_OPTIONS.map((opt) => {
                      const selected = activeVidrio === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          id={`btn-cliente-vidrio-${opt.id}`}
                          aria-pressed={selected}
                          data-selected={selected ? 'true' : 'false'}
                          disabled={isApproved || approving}
                          onClick={() => handleSelectClientFinishes({ vidrio: opt.id })}
                          className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border text-[11.5px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                            selected
                              ? 'bg-[#0B2545] text-white border-[#0B2545] ring-2 ring-blue-500/40 shadow-sm'
                              : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-slate-400 shrink-0"
                            style={{ backgroundColor: opt.swatch }}
                            aria-hidden="true"
                          />
                          <span>{opt.corto}</span>
                          {selected && <Check className="w-3 h-3 shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Apertura */}
                <div>
                  <span className="block text-[11px] font-extrabold text-slate-700 mb-1.5">
                    Apertura
                  </span>
                  {switchableAperturaCount > 0 ? (
                    <>
                      <div className="grid grid-cols-2 gap-1.5">
                        {CLIENTE_APERTURA_OPTIONS.map((opt) => {
                          const selected = activeApertura === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              id={`btn-cliente-apertura-${opt.id}`}
                              aria-pressed={selected}
                              data-selected={selected ? 'true' : 'false'}
                              disabled={isApproved || approving}
                              onClick={() => handleSelectClientFinishes({ apertura: opt.id })}
                              className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border text-[11.5px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                                selected
                                  ? 'bg-[#0B2545] text-white border-[#0B2545] ring-2 ring-blue-500/40 shadow-sm'
                                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              <span>{opt.label}</span>
                              {selected && <Check className="w-3 h-3 shrink-0" aria-hidden="true" />}
                            </button>
                          );
                        })}
                      </div>
                      {nonSwitchableAperturaCount > 0 && (
                        <p
                          id="presupuesto-apertura-mixed-note"
                          className="m-0 mt-1.5 text-[10.5px] font-semibold text-slate-600 leading-snug"
                        >
                          Solo aplica a partidas corredizas o proyección; las partidas fijas o abatibles conservan su apertura original.
                        </p>
                      )}
                    </>
                  ) : (
                    <p
                      id="presupuesto-apertura-fixed-note"
                      className="m-0 px-3 py-2 rounded-xl border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 leading-snug"
                    >
                      Las partidas de este presupuesto son fijas o abatibles y conservan su apertura original.
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Partidas */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h2 className="m-0 text-[12px] font-extrabold uppercase tracking-wider text-slate-500">
              Detalle de partidas ({quoteDoc.partidas.length})
            </h2>
            <span className="text-[11px] font-bold text-slate-400">Importe MXN</span>
          </div>
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden bg-white">
            {quoteDoc.partidas.length === 0 ? (
              <div className="p-4 text-center text-[12.5px] text-slate-500">
                Sin partidas registradas en esta cotización.
              </div>
            ) : (
              quoteDoc.partidas.map((item, idx) => (
                <div
                  key={`${item.id}-${idx}`}
                  className="px-3.5 py-3 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-extrabold text-slate-900 leading-snug break-words">
                      {idx + 1}. {item.titulo}
                    </div>
                    {item.detalle && (
                      <div className="text-[11.5px] text-slate-600 mt-0.5 break-words">
                        {item.detalle}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-500 font-semibold mt-1 mono">
                      {item.medidas} · Cant: {item.cantidad}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="mono text-[14px] font-black text-slate-900 whitespace-nowrap">
                      {formatMXN(item.totalLinea)}
                    </div>
                    {item.cantidad > 1 && (
                      <div className="mono text-[10.5px] text-slate-500 whitespace-nowrap">
                        {formatMXN(item.precioUnitario)} c/u
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Totales y Anticipo */}
        <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-2 shadow-md">
          <div className="flex items-center justify-between text-[12.5px] text-slate-300">
            <span>Subtotal</span>
            <strong id="presupuesto-interactivo-subtotal" className="mono text-white">
              {formatMXN(quoteDoc.subtotal)}
            </strong>
          </div>
          {quoteDoc.descuentoVal > 0 && (
            <div className="flex items-center justify-between text-[12.5px] text-emerald-300">
              <span>Descuento ({quoteDoc.descuentoPct}%)</span>
              <strong className="mono">-{formatMXN(quoteDoc.descuentoVal)}</strong>
            </div>
          )}
          <div className="flex items-center justify-between text-[12.5px] text-slate-300">
            <span>{quoteDoc.incluirIva ? 'IVA (16%)' : 'IVA'}</span>
            <strong className="mono text-white">
              {quoteDoc.incluirIva ? formatMXN(quoteDoc.ivaVal) : 'Precios netos'}
            </strong>
          </div>
          <div className="pt-2.5 mt-1 border-t border-slate-700 flex items-baseline justify-between gap-2">
            <span className="text-[13px] font-extrabold uppercase tracking-wide text-slate-200">
              Total del Presupuesto
            </span>
            <span
              id="presupuesto-interactivo-total"
              className="mono text-[22px] font-black text-white whitespace-nowrap"
            >
              {formatMXN(quoteDoc.total)}
            </span>
          </div>
          <div className="pt-2.5 border-t border-dashed border-slate-700 flex items-center justify-between gap-2">
            <div>
              <span className="block text-[11px] font-extrabold uppercase tracking-wide text-emerald-300">
                Anticipo sugerido ({quoteDoc.anticipoPct}%)
              </span>
              <span className="text-[11px] text-slate-400">
                Para compra de material e inicio de fabricación
              </span>
            </div>
            <span
              id="presupuesto-interactivo-anticipo"
              className="mono text-[17px] font-black !text-emerald-300 whitespace-nowrap"
            >
              {formatMXN(quoteDoc.anticipoSugerido)}
            </span>
          </div>
        </div>

        {/* Datos bancarios para anticipo */}
        {hasBankData ? (
          <div
            id="presupuesto-interactivo-banco-card"
            data-preserve-light="true"
            className="rounded-2xl border-[1.5px] border-sky-300 bg-sky-50 p-4 space-y-2.5 text-[#0B2545]"
          >
            <div className="flex items-center gap-2 text-[#0B2545]">
              <CreditCard className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
              <span className="text-[12.5px] font-black uppercase tracking-wide text-[#0B2545]">
                DATOS PARA DEPÓSITO / TRANSFERENCIA DE ANTICIPO
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12.5px]">
              {quoteDoc.banco && (
                <div
                  data-preserve-light="true"
                  className="bg-white rounded-xl border border-sky-200 px-3 py-2"
                >
                  <span className="block text-[10px] font-extrabold uppercase text-slate-500">
                    Banco
                  </span>
                  <strong className="text-slate-900 font-extrabold">{quoteDoc.banco}</strong>
                </div>
              )}
              {quoteDoc.titularCuenta && (
                <div
                  data-preserve-light="true"
                  className="bg-white rounded-xl border border-sky-200 px-3 py-2"
                >
                  <span className="block text-[10px] font-extrabold uppercase text-slate-500">
                    Titular
                  </span>
                  <strong className="text-slate-900 font-extrabold break-words">
                    {quoteDoc.titularCuenta}
                  </strong>
                </div>
              )}
            </div>

            {clabeRaw && (
              <div
                data-preserve-light="true"
                className="bg-white rounded-xl border border-sky-200 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <span className="block text-[10px] font-extrabold uppercase text-slate-500">
                    Número de Cuenta / CLABE
                  </span>
                  <strong
                    id="presupuesto-interactivo-clabe"
                    className="mono text-[14.5px] font-black text-[#0B2545] tracking-wider break-all"
                  >
                    {clabeFormatted}
                  </strong>
                </div>
                <button
                  type="button"
                  id="btn-presupuesto-copiar-clabe"
                  onClick={() => void handleCopyClabe()}
                  className={`min-h-[40px] px-3.5 rounded-xl font-extrabold text-[12.5px] inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
                    clabeCopied
                      ? 'bg-emerald-600 text-white'
                      : 'bg-blue-600 hover:bg-blue-700 text-white'
                  }`}
                >
                  {clabeCopied ? (
                    <>
                      <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>CLABE copiada</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Copiar CLABE</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        ) : null}

        {/* Confirmación si ya fue aprobada */}
        {isApproved && (
          <div
            ref={approvedBannerRef}
            id="presupuesto-interactivo-approved-banner"
            role="status"
            aria-live="polite"
            className={`rounded-2xl border-2 p-4 flex items-start gap-3 shadow-sm bg-[#ecfdf5] text-[#064e3b] ${
              justApprovedNotice ? 'border-emerald-500' : 'border-emerald-300'
            }`}
          >
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-[12.5px] leading-snug space-y-1 text-[#064e3b]">
              <strong className="block text-[13.5px] font-black text-[#064e3b]">
                ✅ ¡Tu presupuesto quedó aprobado!
              </strong>
              <span className="block text-[#064e3b] font-medium">
                Folio #{cleanFolio} confirmado por <strong className="mono font-black text-[#064e3b]">{formatMXN(quoteDoc.total)}</strong>
                {approvedDateText ? ` el ${approvedDateText}` : ''}. El taller recibió tu aprobación automáticamente.
              </span>
              {quoteDoc.acabadosSeleccionados && (
                <span className="block text-[11.5px] font-bold text-[#14532d] approved-banner-subtext">
                  Acabados confirmados: Perfil {quoteDoc.acabadosSeleccionados.colorLabel} ·{' '}
                  {quoteDoc.acabadosSeleccionados.vidrioLabel} · Apertura{' '}
                  {quoteDoc.acabadosSeleccionados.aperturaLabel}.
                </span>
              )}
              <span className="block text-[11.5px] font-medium text-[#14532d] approved-banner-subtext">
                Cuando gustes, envía tu comprobante de anticipo por WhatsApp para programar fabricación.
              </span>
            </div>
          </div>
        )}

        {/* Botones de acción en 1 toque */}
        <div className="flex flex-col gap-2.5 pt-1">
          <a
            ref={approvalAnchorRef}
            href={approvalWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
          >
            WhatsApp aprobación
          </a>

          <button
            type="button"
            id="btn-presupuesto-aprobar"
            disabled={approving}
            onClick={() => void handleApproveBudget()}
            className="w-full min-h-[52px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-black text-[15px] cursor-pointer shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 transition-all disabled:opacity-60"
          >
            <span>
              {isApproved
                ? '✅ Aprobado · Enviar comprobante por WhatsApp'
                : '✅ Aprobar Presupuesto en 1 Toque'}
            </span>
          </button>

          <a
            id="btn-presupuesto-preguntar"
            href={questionWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[46px] px-4 rounded-2xl border-[1.5px] border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-extrabold text-[14px] no-underline flex items-center justify-center gap-2 transition-colors"
          >
            <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>💬 Preguntar por WhatsApp</span>
          </a>

          {quoteDoc.tallerTel && (
            <div className="text-center text-[11.5px] text-slate-500 flex items-center justify-center gap-1.5 pt-0.5">
              <Phone className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <span>Atención directa: {quoteDoc.tallerTel}</span>
            </div>
          )}
        </div>
      </div>
    </article>
  );

  if (mode === 'standalone') {
    return (
      <div
        id="view-presupuesto-interactivo-standalone"
        className="min-h-screen w-full bg-slate-950 bg-[radial-gradient(circle_at_top,_rgba(37,99,235,0.22),_transparent_55%)] px-3 py-5 sm:py-8"
      >
        {receiptCard}
        {onBackToApp && (
          <div className="max-w-[520px] mx-auto mt-4 text-center">
            <button
              type="button"
              id="btn-presupuesto-volver-app"
              onClick={onBackToApp}
              className="px-4 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[12px] font-bold cursor-pointer"
            >
              Ir a Aluminero Pro
            </button>
          </div>
        )}
      </div>
    );
  }

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      id="modal-presupuesto-interactivo"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-presupuesto-interactivo-title"
      className="fixed inset-0 z-[9996] bg-slate-950/85 backdrop-blur-xs flex flex-col overflow-y-auto p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="w-full max-w-[560px] mx-auto my-auto space-y-3">
        {/* Barra superior para compartir el enlace */}
        <div className="rounded-2xl bg-[#0f172a] border border-slate-700 p-3.5 text-slate-100 shadow-2xl space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2
                id="modal-presupuesto-interactivo-title"
                className="m-0 text-[15px] font-black text-white flex items-center gap-1.5"
              >
                <Share2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Cotización Interactiva (Aprobar en 1 toque)</span>
              </h2>
              <p className="m-0 mt-0.5 text-[11.5px] text-slate-300">
                {publishedInCloud
                  ? 'Enlace sincronizado en la nube listo para enviar a tu cliente.'
                  : 'Enlace interactivo listo para compartir con tu cliente.'}
              </p>
            </div>
            <button
              type="button"
              id="btn-close-presupuesto-interactivo"
              onClick={onClose}
              aria-label="Cerrar cotización interactiva"
              className="min-w-[34px] min-h-[34px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {onTogglePermitirAcabados && !isApproved && (
            <label
              htmlFor="switch-modal-permitir-acabados"
              className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-700 cursor-pointer select-none"
            >
              <span className="text-[12px] font-bold text-slate-100 leading-tight">
                Permitir al cliente cambiar acabados
                <span className="block text-[10.5px] font-normal text-slate-400">
                  Color de perfil, vidrio y apertura con precios de Mi Taller
                </span>
              </span>
              <input
                id="switch-modal-permitir-acabados"
                type="checkbox"
                checked={Boolean(quoteDoc.permitirCambioAcabados)}
                onChange={(e) => onTogglePermitirAcabados(e.target.checked)}
                className="w-4 h-4 accent-emerald-500 cursor-pointer shrink-0"
              />
            </label>
          )}

          {shareUrl && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-[11.5px] text-slate-300 truncate mono">
                {shareUrl}
              </div>
              <button
                type="button"
                id="btn-presupuesto-copiar-link"
                onClick={() => void handleCopyShareLink()}
                className={`min-h-[38px] px-3 rounded-xl font-extrabold text-[12px] inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  linkCopied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white'
                }`}
              >
                {linkCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Copiar enlace</span>
                  </>
                )}
              </button>
            </div>
          )}

          <div className="space-y-2">
            <div className="rounded-xl bg-slate-900/90 border border-slate-700 p-2.5 space-y-1.5">
              <label
                htmlFor="inp-presupuesto-wa-phone"
                className="block text-[11.5px] font-extrabold text-slate-200"
              >
                Teléfono de WhatsApp del cliente (opcional)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="inp-presupuesto-wa-prefix"
                  type="text"
                  inputMode="tel"
                  aria-label="Prefijo internacional de WhatsApp"
                  value={waPrefix}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^+\d]/g, '').slice(0, 5);
                    setWaPrefix(cleaned);
                  }}
                  placeholder="+52"
                  className="w-[68px] min-h-[38px] px-2 rounded-lg bg-slate-800 border border-slate-600 text-white text-[13px] font-bold mono text-center"
                />
                <input
                  id="inp-presupuesto-wa-phone"
                  type="tel"
                  inputMode="tel"
                  value={waPhone}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^\d\s()-]/g, '').slice(0, 18);
                    setWaPhone(cleaned);
                  }}
                  placeholder="Ej. 33 1234 5678 (vacío = elegir contacto)"
                  className="flex-1 min-w-0 min-h-[38px] px-3 rounded-lg bg-slate-800 border border-slate-600 text-white text-[13px] font-semibold mono"
                />
                {waPhone.trim() !== '' && (
                  <button
                    type="button"
                    id="btn-presupuesto-wa-clear"
                    onClick={() => setWaPhone('')}
                    aria-label="Borrar teléfono para elegir contacto en WhatsApp"
                    className="min-h-[38px] px-2.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-100 text-[11.5px] font-bold cursor-pointer shrink-0"
                  >
                    Vaciar
                  </button>
                )}
              </div>
              <p className="m-0 text-[10.5px] text-slate-400 leading-snug">
                {waPhone.replace(/\D+/g, '')
                  ? `Se abrirá chat directo al ${waPrefix || ''} ${waPhone.trim()}.`
                  : 'Déjalo vacío para abrir WhatsApp general y elegir cualquier contacto de tu lista.'}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {sendToClientWaUrl && (
                <a
                  id="btn-presupuesto-enviar-cliente-wa"
                  href={sendToClientWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    onShowToast?.(
                      waPhone.replace(/\D+/g, '')
                        ? 'Abriendo WhatsApp con el teléfono indicado'
                        : 'Abriendo WhatsApp para elegir contacto de tu lista',
                      true
                    )
                  }
                  className="flex-1 min-w-[200px] min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[13px] no-underline inline-flex items-center justify-center gap-2 shadow-md"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Enviar enlace por WhatsApp al cliente</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Vista previa exacta que verá el cliente */}
        {receiptCard}
      </div>
    </div>,
    document.body
  );
};
