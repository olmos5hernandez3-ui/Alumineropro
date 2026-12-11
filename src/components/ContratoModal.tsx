import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { COLORES_CONFIG, getRellenoLabel, LINEAS_CONFIG, round2 } from '../utils/alumineroLogic';
import { buildPdfContratoServicioFile, ContratoPdfFileResult } from '../utils/pdfExport';
import {
  pushHistoryOverlay,
  removeHistoryOverlay,
} from '../utils/historyOverlayStack';
import {
  ContratoClienteInfo,
  DEFAULT_CONTRATO_CLAUSES,
  formatMXN,
  HojaState,
  issueNextContratoFolio,
  peekNextContratoFolio,
  TallerConfig,
} from '../utils/storageHelpers';
import { resolvePdfHeaderConfig } from '../utils/pdfHeaderUtils';
import { PartidaMiniSvg } from './PartidaMiniSvg';
import { PdfHeaderCustomizerModal } from './PdfHeaderCustomizer';
import { SignaturePadModal } from './SignaturePadModal';

interface ContratoModalProps {
  open: boolean;
  hoja: HojaState;
  taller: TallerConfig;
  cliente: ContratoClienteInfo;
  onUpdateCliente: (patch: Partial<ContratoClienteInfo>) => void;
  onUpdateProyecto: (proyecto: string) => void;
  onToggleIva: (incluirIva: boolean) => void;
  onUpdateTaller?: (patch: Partial<TallerConfig>) => void;
  onClose: () => void;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

const APERTURA_DESC: Record<string, string> = {
  corrediza: 'Corrediza',
  fija: 'Fija',
  proteccion: 'Ventana de Protección',
  guillotina: 'Guillotina',
  abatible: 'Abatible',
  proyeccion: 'Proyección',
  banderola: 'Banderola',
  oscilobatiente: 'Oscilobatiente',
  plegable: 'Plegable',
};

const GENERATE_FIRST_WARNING =
  "Primero debes presionar 'Generar Contrato' para crear el documento";

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

export const ContratoModal: React.FC<ContratoModalProps> = ({
  open,
  hoja,
  taller,
  cliente,
  onUpdateCliente,
  onUpdateProyecto,
  onToggleIva,
  onUpdateTaller,
  onClose,
  onShowToast,
}) => {
  const [phase, setPhase] = useState<'setup' | 'preview'>('setup');
  const [previewTab, setPreviewTab] = useState<'documento' | 'pdf'>('documento');
  const [cleanPreview, setCleanPreview] = useState(false);
  const [folioActivo, setFolioActivo] = useState<string>(() => peekNextContratoFolio());
  const [editarClausulas, setEditarClausulas] = useState(false);
  const [pdfHeaderOpen, setPdfHeaderOpen] = useState(false);
  const [signatureTarget, setSignatureTarget] = useState<'provider' | 'client' | null>(null);
  const [firmaPanelOpen, setFirmaPanelOpen] = useState(false);
  const [providerSignatureUrl, setProviderSignatureUrl] = useState<string>('');
  const [clientSignatureUrl, setClientSignatureUrl] = useState<string>('');
  const [generatedContract, setGeneratedContract] = useState<ContratoPdfFileResult | null>(null);
  const [generatingContract, setGeneratingContract] = useState<boolean>(false);
  const [renderingPdfPages, setRenderingPdfPages] = useState<boolean>(false);
  const [pdfRenderError, setPdfRenderError] = useState<string | null>(null);
  const [gateAlertMsg, setGateAlertMsg] = useState<string | null>(null);
  const contratoHeaderCfg = resolvePdfHeaderConfig(taller);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const setupCardRef = useRef<HTMLDivElement | null>(null);
  const previewCardRef = useRef<HTMLDivElement | null>(null);
  const pdfPagesContainerRef = useRef<HTMLDivElement | null>(null);
  const previewOverlayTokenRef = useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      setPhase('setup');
      setPreviewTab('documento');
      setCleanPreview(false);
      setEditarClausulas(false);
      setPdfHeaderOpen(false);
      setSignatureTarget(null);
      setFirmaPanelOpen(false);
      setProviderSignatureUrl('');
      setClientSignatureUrl('');
      setGeneratedContract(null);
      setGeneratingContract(false);
      setRenderingPdfPages(false);
      setPdfRenderError(null);
      setGateAlertMsg(null);
      setFolioActivo(peekNextContratoFolio());
    }
  }, [open]);

  // Invalidar el contrato generado si cambian datos, partidas, firmas o encabezado PDF
  useEffect(() => {
    setGeneratedContract(null);
  }, [
    folioActivo,
    clientSignatureUrl,
    providerSignatureUrl,
    cliente.nombre,
    cliente.telefono,
    cliente.direccion,
    cliente.fechaEntregaEstimada,
    cliente.anticipoPct,
    cliente.anticipoRecibido,
    cliente.clausulaAnticipo,
    cliente.clausulaEntrega,
    cliente.clausulaCondicionesVano,
    cliente.clausulaGarantia,
    hoja.proyecto,
    hoja.incluirIva,
    hoja.descuentoPct,
    hoja.partidas.length,
    taller.nombre,
    taller.tel,
    taller.ubicacion,
    taller.responsable,
    taller.logoDataUrl,
    taller.pdfHeader,
  ]);

  // Registrar capa de historial local para que Atrás regrese 1 paso (Vista previa -> Configuración -> Hoja)
  useEffect(() => {
    if (!open || phase !== 'preview') {
      removeHistoryOverlay(previewOverlayTokenRef.current);
      previewOverlayTokenRef.current = null;
      return;
    }
    previewOverlayTokenRef.current = pushHistoryOverlay('contrato-preview', () => {
      previewOverlayTokenRef.current = null;
      if (signatureTarget !== null) {
        setSignatureTarget(null);
        return;
      }
      if (cleanPreview) {
        setCleanPreview(false);
        return;
      }
      setPhase('setup');
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('aluminero:preview-modal-visibility', { detail: { open: true } })
      );
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('aluminero:preview-modal-visibility', { detail: { open: false } })
        );
      }
      removeHistoryOverlay(previewOverlayTokenRef.current);
      previewOverlayTokenRef.current = null;
    };
  }, [open, phase, cleanPreview, signatureTarget]);

  useEffect(() => {
    if (!open) return;
    const resetModalScroll = () => {
      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        window.scrollTo(0, 0);
      }
      if (overlayRef.current) {
        if (typeof overlayRef.current.scrollTo === 'function') {
          overlayRef.current.scrollTo(0, 0);
        }
        overlayRef.current.scrollTop = 0;
      }
      if (setupCardRef.current) {
        if (typeof setupCardRef.current.scrollTo === 'function') {
          setupCardRef.current.scrollTo(0, 0);
        }
        setupCardRef.current.scrollTop = 0;
      }
      if (previewCardRef.current) {
        if (typeof previewCardRef.current.scrollTo === 'function') {
          previewCardRef.current.scrollTo(0, 0);
        }
        previewCardRef.current.scrollTop = 0;
      }
    };
    resetModalScroll();
    const rafId = window.requestAnimationFrame(resetModalScroll);
    return () => window.cancelAnimationFrame(rafId);
  }, [open, phase, cleanPreview, previewTab]);

  // Renderizado real del PDF del contrato en la pestaña "Vista PDF" (reflejando firmas aplicadas)
  useEffect(() => {
    if (!open || phase !== 'preview' || previewTab !== 'pdf') return;
    let cancelled = false;
    const renderContractPdf = async () => {
      setRenderingPdfPages(true);
      setPdfRenderError(null);
      try {
        let docReady = generatedContract;
        if (!docReady) {
          docReady = await buildPdfContratoServicioFile(
            hoja,
            taller,
            cliente,
            folioActivo,
            clientSignatureUrl || undefined,
            providerSignatureUrl || undefined
          );
          if (cancelled) return;
          setGeneratedContract(docReady);
        }
        const pdfjsLib = await import('pdfjs-dist');
        const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;

        const arrayBuf = await docReady.blob.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument({ data: arrayBuf });
        const pdfDoc = await loadingTask.promise;
        if (cancelled) return;

        const container = pdfPagesContainerRef.current;
        if (!container) return;
        container.innerHTML = '';

        const targetCssWidth = Math.min(760, Math.max(280, container.clientWidth - 12));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
          if (cancelled) return;
          const page = await pdfDoc.getPage(pageNum);
          const unscaledVp = page.getViewport({ scale: 1 });
          const cssScale = targetCssWidth / unscaledVp.width;
          const viewport = page.getViewport({ scale: cssScale * dpr });

          const canvas = document.createElement('canvas');
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          canvas.style.width = `${Math.round(unscaledVp.width * cssScale)}px`;
          canvas.style.height = `${Math.round(unscaledVp.height * cssScale)}px`;
          canvas.style.background = '#ffffff';
          canvas.style.borderRadius = '12px';
          canvas.style.boxShadow = '0 6px 20px rgba(15, 23, 42, 0.22)';
          canvas.style.display = 'block';

          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          }
          container.appendChild(canvas);
        }
      } catch {
        if (!cancelled) {
          setPdfRenderError(
            'No se pudo renderizar la vista previa PDF en este navegador. Usa Vista Documento o descarga el archivo PDF directamente.'
          );
        }
      } finally {
        if (!cancelled) {
          setRenderingPdfPages(false);
        }
      }
    };
    void renderContractPdf();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    phase,
    previewTab,
    generatedContract,
    hoja,
    taller,
    cliente,
    folioActivo,
    clientSignatureUrl,
    providerSignatureUrl,
  ]);

  if (!open) return null;

  const subtotal = hoja.partidas.reduce((acc, p) => acc + p.totalLinea, 0);
  const descuentoVal = subtotal * ((hoja.descuentoPct || 0) / 100);
  const baseDesc = subtotal - descuentoVal;
  const ivaVal = hoja.incluirIva ? baseDesc * 0.16 : 0;
  const total = baseDesc + ivaVal;

  const anticipoPct = Math.max(0, Math.min(100, Number(cliente.anticipoPct ?? 50)));
  const anticipoMonto =
    typeof cliente.anticipoRecibido === 'number' && cliente.anticipoRecibido >= 0
      ? Math.min(total, cliente.anticipoRecibido)
      : round2(total * (anticipoPct / 100));
  const anticipoPctDisplay = total > 0 ? round2((anticipoMonto / total) * 100) : anticipoPct;
  const saldoMonto = Math.max(0, round2(total - anticipoMonto));

  const fechaHoy = new Date().toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const fechaEntregaTexto = cliente.fechaEntregaEstimada
    ? new Date(`${cliente.fechaEntregaEstimada}T12:00:00`).toLocaleDateString('es-MX', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : 'A convenir tras verificación de medidas en obra';

  const cliNombreRaw = String(cliente?.nombre ?? '').trim();
  const cliTelRaw = String(cliente?.telefono ?? '').trim();
  const cliDirRaw = String(cliente?.direccion ?? '').trim();
  const proyectoRaw = String(hoja?.proyecto ?? '').trim();
  const partidasSafe = Array.isArray(hoja?.partidas) ? hoja.partidas : [];

  const cliNombreFinal = cliNombreRaw || proyectoRaw || 'Cliente por confirmar';

  const clausulaAnticipoText =
    String(cliente?.clausulaAnticipo ?? '').trim() || DEFAULT_CONTRATO_CLAUSES.anticipo;
  const clausulaEntregaText =
    String(cliente?.clausulaEntrega ?? '').trim() || DEFAULT_CONTRATO_CLAUSES.entrega;
  const clausulaVanoText =
    String(cliente?.clausulaCondicionesVano ?? '').trim() || DEFAULT_CONTRATO_CLAUSES.condicionesVano;
  const clausulaGarantiaText =
    String(cliente?.clausulaGarantia ?? '').trim() || DEFAULT_CONTRATO_CLAUSES.garantia;

  const handleCloseModal = () => {
    removeHistoryOverlay(previewOverlayTokenRef.current);
    previewOverlayTokenRef.current = null;
    onClose();
  };

  const handleConfirmSetupAndGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    const folioNuevo = issueNextContratoFolio();
    setFolioActivo(folioNuevo);
    onUpdateCliente({ folio: folioNuevo });
    setCleanPreview(false);
    setGateAlertMsg(null);
    setPhase('preview');
  };

  const handleOpenPreviewDirect = () => {
    const folioNuevo = cliente?.folio || folioActivo || issueNextContratoFolio();
    setFolioActivo(folioNuevo);
    setEditarClausulas(false);
    setCleanPreview(true);
    setGateAlertMsg(null);
    setPhase('preview');
  };

  const handleGenerateContractPdf = async () => {
    if (partidasSafe.length === 0) {
      onShowToast('Agrega al menos una partida para generar el contrato');
      return;
    }
    setGeneratingContract(true);
    setGateAlertMsg(null);
    try {
      const result = await buildPdfContratoServicioFile(
        hoja,
        taller,
        cliente,
        folioActivo,
        clientSignatureUrl || undefined,
        providerSignatureUrl || undefined
      );
      setGeneratedContract(result);
      onShowToast(`Contrato ${folioActivo} generado. Ya puedes Guardar PDF o enviar por WhatsApp.`, true);
    } catch {
      setGeneratedContract(null);
      onShowToast('No se pudo generar el documento del contrato');
    } finally {
      setGeneratingContract(false);
    }
  };

  const ensureContractPdfReady = async (): Promise<ContratoPdfFileResult | null> => {
    if (generatedContract) {
      setGateAlertMsg(null);
      return generatedContract;
    }
    if (partidasSafe.length === 0) {
      onShowToast('Agrega al menos una partida para generar el contrato');
      return null;
    }
    setGeneratingContract(true);
    setGateAlertMsg(null);
    try {
      const result = await buildPdfContratoServicioFile(
        hoja,
        taller,
        cliente,
        folioActivo,
        clientSignatureUrl || undefined,
        providerSignatureUrl || undefined
      );
      setGeneratedContract(result);
      return result;
    } catch {
      onShowToast('No se pudo generar el documento PDF del contrato');
      return null;
    } finally {
      setGeneratingContract(false);
    }
  };

  const handleSaveGeneratedPdf = async () => {
    const docReady = await ensureContractPdfReady();
    if (!docReady) return;
    triggerBlobDownload(docReady.blob, docReady.filename);
    onShowToast(`PDF Contrato ${folioActivo} descargado`, true);
  };

  const handleShareWhatsApp = async () => {
    const docReady = await ensureContractPdfReady();
    if (!docReady) return;

    const lines = [
      `*CONTRATO DE SERVICIOS — ${folioActivo}*`,
      `*Taller:* ${taller?.nombre || 'Aluminero Pro'}`,
      taller?.tel ? `Tel: ${taller.tel}` : '',
      taller?.ubicacion ? `Ubicación: ${taller.ubicacion}` : '',
      '',
      `*Cliente:* ${cliNombreFinal}`,
      cliDirRaw ? `*Obra:* ${cliDirRaw}` : '',
      `*Entrega estimada:* ${fechaEntregaTexto}`,
      '',
      '*Trabajos contratados:*',
      ...partidasSafe.map((item, idx) => {
        const l = LINEAS_CONFIG[item.linea] || LINEAS_CONFIG['3'];
        const c = COLORES_CONFIG[item.color] || COLORES_CONFIG.natural;
        const rel = l.esMosquitero ? 'Malla mosquitera' : getRellenoLabel(item.relleno, item.vidrio);
        return `${idx + 1}. ${item.etiqueta ? `${item.etiqueta} - ` : ''}${l.nombre} (${item.anchoCm}×${item.altoCm} cm, ${c.corto}, ${rel}) ×${item.cantidad} = ${formatMXN(item.totalLinea)}`;
      }),
      '',
      `Subtotal: ${formatMXN(subtotal)}`,
      descuentoVal > 0 ? `Descuento (${hoja.descuentoPct}%): -${formatMXN(descuentoVal)}` : '',
      ivaVal > 0 ? `IVA (16%): ${formatMXN(ivaVal)}` : 'Precios netos (Sin IVA)',
      `*GRAN TOTAL: ${formatMXN(total)}*`,
      `Anticipo recibido (${anticipoPctDisplay}%): ${formatMXN(anticipoMonto)}`,
      `*Saldo a liquidar contra entrega: ${formatMXN(saldoMonto)}*`,
    ].filter(Boolean);

    const text = lines.join('\n');
    const title = `Contrato ${folioActivo} — ${cliNombreFinal}`;

    // Compartir el archivo PDF directamente (nativo móvil / Web Share Level 2)
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const shareFilesPayload = { files: [docReady.file], title, text };
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [docReady.file] })) {
          await navigator.share(shareFilesPayload);
          onShowToast('Contrato PDF compartido correctamente', true);
          return;
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }

    // Fallback: descargar el PDF generado y abrir WhatsApp con el resumen listo para adjuntar
    triggerBlobDownload(docReady.blob, docReady.filename);

    const cleanPhone = cliTelRaw.replace(/\D/g, '');
    const waUrl = cleanPhone
      ? `https://wa.me/${cleanPhone.length === 10 ? `52${cleanPhone}` : cleanPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;

    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignorar si portapapeles bloqueado
    }
    onShowToast('PDF descargado y WhatsApp abierto para adjuntar el contrato', true);
  };

  const modalMarkup = (
    <div
      ref={overlayRef}
      id="modal-contrato"
      className={`fixed inset-0 z-[65] bg-slate-950/90 flex items-center justify-center ${
        phase === 'preview' ? 'p-0 sm:p-4 h-[100dvh] overflow-hidden' : 'p-4'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Contrato de Prestación de Servicios"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCloseModal();
      }}
    >
      {/* ==================== PASO 1: CONFIGURACIÓN RÁPIDA ANTES DE GENERAR ==================== */}
      {phase === 'setup' ? (
        <div
          ref={setupCardRef}
          id="contrato-setup-card"
          data-preserve-light="true"
          style={{ backgroundColor: '#ffffff', color: '#0f172a', colorScheme: 'light' }}
          className="contrato-no-print w-full max-w-[580px] bg-white text-slate-900 border border-slate-300 rounded-[22px] p-4 sm:p-6 shadow-2xl max-h-[88vh] overflow-y-auto"
        >
          <div className="flex items-start justify-between gap-2 pb-3 mb-4 border-b border-slate-200">
            <div>
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[10.5px] font-extrabold uppercase tracking-wide mb-1">
                Paso 1 de 2 · Configuración Rápida
              </span>
              <h2 className="m-0 text-[18px] font-extrabold text-slate-900" style={{ color: '#0f172a' }}>
                Preparar Contrato Legal
              </h2>
              <p className="m-0 text-[12px] text-slate-600 mt-0.5" style={{ color: '#475569' }}>
                Confirma cliente, obra, anticipo, entrega e IVA antes de revisar y generar el contrato
              </p>
            </div>
            <button
              type="button"
              onClick={handleCloseModal}
              aria-label="Cerrar configuración de contrato"
              className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer shrink-0"
              style={{ backgroundColor: '#f1f5f9', color: '#0f172a' }}
            >
              ✕
            </button>
          </div>

          {onUpdateTaller && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="min-w-0 flex-1">
                <span className="block text-[11.5px] font-extrabold text-slate-800 truncate">
                  Encabezado PDF: {taller.nombre || 'Taller de Aluminio y Vidrio'}
                </span>
                <span className="block text-[10.5px] text-slate-500">
                  Sincronizado automáticamente con tus cotizaciones PDF
                </span>
              </div>
              <button
                type="button"
                id="btn-contrato-setup-personalizar-encabezado"
                onClick={() => setPdfHeaderOpen(true)}
                style={{ backgroundColor: '#eff6ff', color: '#1d4ed8', borderColor: '#93c5fd' }}
                className="min-h-[34px] px-2.5 rounded-xl border text-[11.5px] font-extrabold cursor-pointer whitespace-nowrap shrink-0"
              >
                🎨 Personalizar Encabezado PDF
              </button>
            </div>
          )}

          <form onSubmit={handleConfirmSetupAndGenerate} className="flex flex-col gap-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="inp-contrato-nombre" className="block text-[11.5px] font-extrabold text-slate-700 mb-1" style={{ color: '#334155' }}>
                  Nombre completo del Cliente *
                </label>
                <input
                  id="inp-contrato-nombre"
                  type="text"
                  required
                  value={cliente.nombre}
                  onChange={(e) => onUpdateCliente({ nombre: e.target.value })}
                  placeholder="Ejemplo Cliente"
                  style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 text-[13.5px] font-semibold bg-white"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="inp-contrato-dir" className="block text-[11.5px] font-extrabold text-slate-700 mb-1" style={{ color: '#334155' }}>
                  Dirección de la obra / instalación *
                </label>
                <input
                  id="inp-contrato-dir"
                  type="text"
                  required
                  value={cliente.direccion}
                  onChange={(e) => onUpdateCliente({ direccion: e.target.value })}
                  placeholder="Calle, número, colonia y municipio"
                  style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 text-[13.5px] font-semibold bg-white"
                />
              </div>

              <div>
                <label htmlFor="inp-contrato-tel" className="block text-[11.5px] font-extrabold text-slate-700 mb-1" style={{ color: '#334155' }}>
                  WhatsApp / Teléfono del Cliente
                </label>
                <input
                  id="inp-contrato-tel"
                  type="tel"
                  value={cliente.telefono}
                  onChange={(e) => onUpdateCliente({ telefono: e.target.value })}
                  placeholder="333-333-4444"
                  style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 mono text-[13px] font-semibold bg-white"
                />
              </div>

              <div>
                <label htmlFor="inp-contrato-entrega" className="block text-[11.5px] font-extrabold text-slate-900 mb-1" style={{ color: '#0f172a' }}>
                  Fecha estimada de entrega
                </label>
                <input
                  id="inp-contrato-entrega"
                  type="date"
                  data-preserve-light="true"
                  value={cliente.fechaEntregaEstimada || ''}
                  onChange={(e) => onUpdateCliente({ fechaEntregaEstimada: e.target.value })}
                  style={{ backgroundColor: '#ffffff', color: '#0f172a', colorScheme: 'light' }}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 text-[13px] font-bold bg-white text-slate-900"
                />
                <span
                  id="contrato-entrega-legible"
                  className="block text-[11px] font-bold text-slate-700 mt-1"
                  style={{ color: '#1e293b' }}
                >
                  {cliente.fechaEntregaEstimada ? `📅 ${fechaEntregaTexto}` : 'Sin fecha fija (a convenir)'}
                </span>
              </div>
            </div>

            {/* Anticipo recibido ($) + cálculo automático de saldo restante (alto contraste garantizado) */}
            <div
              id="contrato-setup-pagos-box"
              className="contrato-pagos-dark-box p-3.5 rounded-2xl bg-slate-900 border border-slate-700 text-slate-100 flex flex-col gap-3 shadow-sm"
              style={{ backgroundColor: '#0f172a', color: '#f1f5f9', borderColor: '#334155' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="inp-contrato-anticipo-mxn"
                  className="text-[12.5px] font-extrabold text-slate-100"
                  style={{ color: '#f1f5f9' }}
                >
                  Anticipo recibido ($ MXN)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[30, 50, 60, 100].map((pct) => {
                    const active = Math.abs(anticipoPctDisplay - pct) < 1;
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() =>
                          onUpdateCliente({
                            anticipoPct: pct,
                            anticipoRecibido: round2(total * (pct / 100)),
                          })
                        }
                        style={
                          active
                            ? { backgroundColor: '#10b981', color: '#022c22', borderColor: '#34d399' }
                            : { backgroundColor: '#1e293b', color: '#f1f5f9', borderColor: '#475569' }
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold mono border cursor-pointer transition-colors ${
                          active
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-slate-800 text-slate-100 border-slate-600 hover:bg-slate-700'
                        }`}
                      >
                        {pct}%
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                <div className="relative">
                  <span
                    className="absolute left-3 top-1/2 -translate-y-1/2 font-extrabold text-[14px]"
                    style={{ color: '#0f172a' }}
                  >
                    $
                  </span>
                  <input
                    id="inp-contrato-anticipo-mxn"
                    type="number"
                    data-preserve-light="true"
                    min={0}
                    max={Math.max(0, round2(total))}
                    step={50}
                    value={anticipoMonto}
                    onChange={(e) => {
                      const monto = Math.max(0, Math.min(total, Number(e.target.value) || 0));
                      const pct = total > 0 ? round2((monto / total) * 100) : 0;
                      onUpdateCliente({
                        anticipoRecibido: monto,
                        anticipoPct: pct,
                      });
                    }}
                    style={{ backgroundColor: '#ffffff', color: '#0f172a', colorScheme: 'light' }}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 pl-7 pr-3 mono text-[15px] font-extrabold bg-white text-slate-900"
                  />
                </div>
                <div
                  className="contrato-saldo-card p-2.5 rounded-xl bg-slate-800 border border-slate-600 flex items-center justify-between text-[12px]"
                  style={{ backgroundColor: '#1e293b', borderColor: '#475569', color: '#f1f5f9' }}
                >
                  <span className="font-bold text-slate-100" style={{ color: '#e2e8f0' }}>
                    Saldo Restante:
                  </span>
                  <strong
                    id="contrato-setup-saldo"
                    className="contrato-saldo-val mono text-[15px] font-black text-emerald-400"
                    style={{ color: '#34d399' }}
                  >
                    {formatMXN(saldoMonto)}
                  </strong>
                </div>
              </div>

              {/* Interruptor opcional Incluir IVA (16%) */}
              <div
                className="flex items-center justify-between gap-3 pt-2.5 border-t border-slate-700"
                style={{ borderColor: '#334155' }}
              >
                <div>
                  <span className="block text-[12.5px] font-extrabold text-slate-100" style={{ color: '#f8fafc' }}>
                    Incluir IVA (16%)
                  </span>
                  <span className="block text-[11px] text-slate-300" style={{ color: '#cbd5e1' }}>
                    Desactivado por defecto para presupuestos netos
                  </span>
                </div>
                <button
                  type="button"
                  id="btn-contrato-iva-switch"
                  role="switch"
                  aria-checked={hoja.incluirIva}
                  onClick={() => onToggleIva(!hoja.incluirIva)}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    hoja.incluirIva ? 'bg-emerald-500' : 'bg-slate-600'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition ${
                      hoja.incluirIva ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div
                className="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-700 text-center text-[11.5px]"
                style={{ borderColor: '#334155' }}
              >
                <div>
                  <span className="block text-slate-300 font-semibold" style={{ color: '#cbd5e1' }}>
                    Subtotal
                  </span>
                  <strong className="mono text-slate-100 font-extrabold" style={{ color: '#f8fafc' }}>
                    {formatMXN(baseDesc)}
                  </strong>
                </div>
                <div>
                  <span className="block text-slate-300 font-semibold" style={{ color: '#cbd5e1' }}>
                    IVA (16%)
                  </span>
                  <strong className="mono text-slate-100 font-extrabold" style={{ color: '#f8fafc' }}>
                    {formatMXN(ivaVal)}
                  </strong>
                </div>
                <div>
                  <span className="block text-emerald-300 font-bold" style={{ color: '#6ee7b7' }}>
                    Gran Total
                  </span>
                  <strong className="mono text-emerald-400 font-black" style={{ color: '#34d399' }}>
                    {formatMXN(total)}
                  </strong>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                id="btn-contrato-cancelar"
                data-preserve-light="true"
                onClick={handleCloseModal}
                style={{ backgroundColor: '#f1f5f9', color: '#0f172a', borderColor: '#cbd5e1' }}
                className="w-full min-h-[44px] px-4 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-900 text-[13px] font-extrabold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                id="btn-contrato-vista-previa"
                onClick={handleOpenPreviewDirect}
                className="w-full min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-[13px] font-black cursor-pointer shadow-sm"
              >
                👁 Vista previa
              </button>
              <button
                type="submit"
                id="btn-contrato-generar-vista"
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#0B2545] hover:bg-[#133866] text-white text-[13px] font-extrabold cursor-pointer shadow-md"
              >
                Continuar al Documento →
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* ==================== PASO 2: DOCUMENTO LEGAL LIMPIO (VISTA CARTA / PDF) ==================== */
        <div
          id="contrato-preview-container"
          data-preserve-light="true"
          style={{ backgroundColor: '#0f172a', color: '#0f172a', colorScheme: 'light' }}
          className="w-full max-w-[880px] h-[100dvh] sm:h-[94dvh] sm:rounded-[20px] border-0 sm:border sm:border-slate-700 p-0 shadow-2xl overflow-hidden flex flex-col"
        >
          {/* Barra Superior Fija: Flecha regresar + Folio + pestañas Documento | PDF | ✍️ Firma */}
          <div
            id="contrato-sticky-topbar"
            className="contrato-no-print shrink-0 px-2.5 sm:px-4 py-2 bg-[#0f172a] text-white border-b border-slate-700/80 z-20 flex flex-col gap-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  id="btn-contrato-volver-datos"
                  onClick={() => {
                    if (cleanPreview) {
                      setCleanPreview(false);
                    } else {
                      setPhase('setup');
                    }
                  }}
                  aria-label={cleanPreview ? 'Salir de vista limpia' : 'Regresar a configurar contrato'}
                  className="min-w-[36px] min-h-[36px] rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-white text-[14px] font-extrabold cursor-pointer shrink-0 flex items-center justify-center"
                >
                  ←
                </button>
                <div className="min-w-0 leading-tight">
                  <div className="text-[12.5px] sm:text-[14px] font-extrabold text-white truncate">
                    <span className="hidden sm:inline">Contrato · </span>
                    <span className="mono text-sky-300">{folioActivo}</span>
                  </div>
                </div>
              </div>

              <div
                role="tablist"
                aria-label="Modo de vista previa del contrato"
                className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900/95 p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  id="btn-contrato-tab-documento"
                  aria-selected={previewTab === 'documento'}
                  onClick={() => setPreviewTab('documento')}
                  className={`min-h-[32px] px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-[11.5px] font-extrabold cursor-pointer border-0 whitespace-nowrap transition-colors ${
                    previewTab === 'documento'
                      ? 'bg-sky-600 text-white'
                      : 'bg-transparent text-slate-300 hover:text-white'
                  }`}
                >
                  Documento
                </button>
                <button
                  type="button"
                  role="tab"
                  id="btn-contrato-tab-pdf"
                  aria-selected={previewTab === 'pdf'}
                  onClick={() => {
                    setEditarClausulas(false);
                    setPreviewTab('pdf');
                  }}
                  className={`min-h-[32px] px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-[11.5px] font-extrabold cursor-pointer border-0 whitespace-nowrap transition-colors ${
                    previewTab === 'pdf'
                      ? 'bg-sky-600 text-white'
                      : 'bg-transparent text-slate-300 hover:text-white'
                  }`}
                >
                  PDF
                </button>
                <button
                  type="button"
                  id="btn-contrato-tab-firma"
                  aria-expanded={firmaPanelOpen}
                  onClick={() => setFirmaPanelOpen((prev) => !prev)}
                  className={`min-h-[32px] px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-[11.5px] font-extrabold cursor-pointer whitespace-nowrap transition-colors ${
                    providerSignatureUrl && clientSignatureUrl
                      ? 'border border-emerald-400/60 bg-emerald-500/25 text-emerald-100'
                      : firmaPanelOpen
                        ? 'border border-amber-400 bg-amber-500/35 text-amber-50'
                        : 'border border-amber-400/55 bg-amber-500/20 hover:bg-amber-500/30 text-amber-100'
                  }`}
                >
                  {providerSignatureUrl && clientSignatureUrl ? '✓ Firmas' : '✍️ Firma'}
                </button>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  aria-label="Cerrar modal de contrato"
                  className="min-w-[32px] min-h-[32px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold cursor-pointer shrink-0 flex items-center justify-center"
                >
                  ✕
                </button>
              </div>
            </div>

            {firmaPanelOpen && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-700/70">
                <button
                  type="button"
                  id="btn-contrato-firmar-prestador"
                  onClick={() => setSignatureTarget('provider')}
                  className={`flex-1 min-h-[36px] px-2.5 rounded-lg border text-[11.5px] font-extrabold cursor-pointer transition-colors ${
                    providerSignatureUrl
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : 'bg-amber-500/20 border-amber-400/60 text-amber-100 hover:bg-amber-500/30'
                  }`}
                >
                  {providerSignatureUrl ? '✓ Firma Prestador' : '✍️ Firma Prestador'}
                </button>
                <button
                  type="button"
                  id="btn-contrato-firmar-cliente"
                  onClick={() => setSignatureTarget('client')}
                  className={`flex-1 min-h-[36px] px-2.5 rounded-lg border text-[11.5px] font-extrabold cursor-pointer transition-colors ${
                    clientSignatureUrl
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : 'bg-amber-500/20 border-amber-400/60 text-amber-100 hover:bg-amber-500/30'
                  }`}
                >
                  {clientSignatureUrl ? '✓ Firma Cliente' : '✍️ Firma Cliente'}
                </button>
                {previewTab === 'documento' && !cleanPreview && (
                  <button
                    type="button"
                    onClick={() => setEditarClausulas((p) => !p)}
                    className="min-h-[36px] px-2.5 rounded-lg border border-sky-400/50 bg-sky-500/20 text-sky-100 text-[11px] font-bold cursor-pointer"
                  >
                    {editarClausulas ? 'Ocultar cláusulas' : '✏️ Cláusulas'}
                  </button>
                )}
                {previewTab === 'documento' && (
                  <button
                    type="button"
                    id="btn-contrato-vista-previa-doc"
                    onClick={() => {
                      setEditarClausulas(false);
                      setCleanPreview((prev) => !prev);
                      if (previewCardRef.current) {
                        previewCardRef.current.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg border border-indigo-400/50 bg-indigo-500/20 text-indigo-100 text-[11px] font-bold cursor-pointer"
                  >
                    {cleanPreview ? '✏️ Editar vista' : '👁 Vista limpia'}
                  </button>
                )}
                {onUpdateTaller && (
                  <button
                    type="button"
                    id="btn-contrato-personalizar-encabezado"
                    onClick={() => setPdfHeaderOpen(true)}
                    className="min-h-[36px] px-2.5 rounded-lg border border-blue-400/50 bg-blue-500/20 text-blue-100 text-[11px] font-bold cursor-pointer"
                  >
                    🎨 Encabezado
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Cuerpo central desplazable */}
          <div
            ref={previewCardRef}
            data-preserve-light="true"
            style={{ backgroundColor: '#f8fafc', color: '#0f172a', colorScheme: 'light' }}
            className="flex-1 overflow-y-auto px-3 py-3 flex flex-col gap-3"
          >
          {/* Editor opcional de proyecto y 4 cláusulas */}
          {editarClausulas && (
            <div
              className="contrato-no-print p-3.5 rounded-2xl bg-white border border-slate-300 flex flex-col gap-2.5"
              style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-[12.5px] text-[#0B2545]" style={{ color: '#0B2545' }}>
                  Editar Proyecto y Cláusulas Legales (1 a 4)
                </strong>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCliente({
                      clausulaAnticipo: DEFAULT_CONTRATO_CLAUSES.anticipo,
                      clausulaEntrega: DEFAULT_CONTRATO_CLAUSES.entrega,
                      clausulaCondicionesVano: DEFAULT_CONTRATO_CLAUSES.condicionesVano,
                      clausulaGarantia: DEFAULT_CONTRATO_CLAUSES.garantia,
                    })
                  }
                  className="text-[11px] font-bold text-blue-700 hover:underline bg-transparent border-0 cursor-pointer"
                >
                  Restablecer textos base
                </button>
              </div>
              <div>
                <label htmlFor="inp-contrato-proyecto" className="block text-[11px] font-bold text-slate-700 mb-1" style={{ color: '#334155' }}>
                  Referencia / Nombre del Proyecto
                </label>
                <input
                  id="inp-contrato-proyecto"
                  type="text"
                  value={hoja.proyecto}
                  onChange={(e) => onUpdateProyecto(e.target.value)}
                  placeholder="Ejemplo Cliente"
                  style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-[12.5px] font-semibold bg-white"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="txt-clausula-anticipo" className="block text-[11px] font-bold text-slate-700 mb-1" style={{ color: '#334155' }}>
                    1) Anticipo y Fabricación
                  </label>
                  <textarea
                    id="txt-clausula-anticipo"
                    rows={3}
                    value={cliente.clausulaAnticipo ?? ''}
                    onChange={(e) => onUpdateCliente({ clausulaAnticipo: e.target.value })}
                    style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
                    className="w-full rounded-xl border border-slate-300 p-2 text-[11.5px] bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="txt-clausula-entrega" className="block text-[11px] font-bold text-slate-700 mb-1" style={{ color: '#334155' }}>
                    2) Entrega e Instalación
                  </label>
                  <textarea
                    id="txt-clausula-entrega"
                    rows={3}
                    value={cliente.clausulaEntrega ?? ''}
                    onChange={(e) => onUpdateCliente({ clausulaEntrega: e.target.value })}
                    style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
                    className="w-full rounded-xl border border-slate-300 p-2 text-[11.5px] bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="txt-clausula-vano" className="block text-[11px] font-bold text-slate-700 mb-1" style={{ color: '#334155' }}>
                    3) Condiciones del Vano
                  </label>
                  <textarea
                    id="txt-clausula-vano"
                    rows={3}
                    value={cliente.clausulaCondicionesVano ?? ''}
                    onChange={(e) => onUpdateCliente({ clausulaCondicionesVano: e.target.value })}
                    style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
                    className="w-full rounded-xl border border-slate-300 p-2 text-[11.5px] bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="txt-clausula-garantia" className="block text-[11px] font-bold text-slate-700 mb-1" style={{ color: '#334155' }}>
                    4) Garantía
                  </label>
                  <textarea
                    id="txt-clausula-garantia"
                    rows={3}
                    value={cliente.clausulaGarantia ?? ''}
                    onChange={(e) => onUpdateCliente({ clausulaGarantia: e.target.value })}
                    style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
                    className="w-full rounded-xl border border-slate-300 p-2 text-[11.5px] bg-white"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ==================== PESTAÑA 2: VISTA PDF REAL ==================== */}
          {previewTab === 'pdf' ? (
            <div
              id="contrato-pdf-preview-panel"
              className="w-full rounded-2xl bg-slate-800/95 p-3 sm:p-5 flex flex-col items-center gap-3 min-h-[360px]"
            >
              {renderingPdfPages && (
                <div className="text-center text-slate-200 text-[13px] font-bold py-6">
                  ⏳ Generando y renderizando páginas del Contrato PDF...
                </div>
              )}
              {pdfRenderError && (
                <div className="max-w-[520px] mx-auto p-4 rounded-xl bg-amber-950/70 border border-amber-400/50 text-amber-100 text-[12.5px] text-center">
                  {pdfRenderError}
                  <div className="mt-2.5">
                    <button
                      type="button"
                      onClick={() => setPreviewTab('documento')}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold text-[12px] cursor-pointer"
                    >
                      Volver a Vista Documento
                    </button>
                  </div>
                </div>
              )}
              <div
                ref={pdfPagesContainerRef}
                id="contrato-pdf-pages-container"
                className="w-full flex flex-col items-center gap-4"
              />
            </div>
          ) : (
            /* ==================== PESTAÑA 1: DOCUMENTO LEGAL TAMAÑO CARTA ==================== */
            <div
              id="contrato-print-area"
              data-preserve-light="true"
              style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
              className="w-full bg-white text-slate-900 border border-slate-300 rounded-2xl p-4 sm:p-7 shadow-sm"
            >
            {/* Encabezado Ejecutivo del Taller + Folio Único */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-4 border-b-2 border-[#0B2545] w-full">
              <div className="flex items-start gap-3 w-full sm:flex-1 sm:min-w-[240px]">
                {contratoHeaderCfg.mostrarLogo && taller.logoDataUrl ? (
                  <img
                    src={taller.logoDataUrl}
                    alt="Logo del taller"
                    className="w-16 h-16 rounded-xl object-contain border border-slate-200 bg-white shrink-0"
                  />
                ) : (
                  <div
                    style={{ backgroundColor: '#0B2545', color: '#ffffff' }}
                    className="w-14 h-14 rounded-xl bg-[#0B2545] text-white flex items-center justify-center font-black text-[18px] shrink-0"
                  >
                    AP
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div
                    style={{ color: '#1d4ed8' }}
                    className="text-[11px] font-extrabold text-blue-700 uppercase tracking-wider"
                  >
                    Contrato de Prestación de Servicios
                  </div>
                  <h1
                    id="contrato-header-taller-nombre"
                    style={{ color: '#0B2545' }}
                    className="m-0 text-[18px] sm:text-[19px] font-black text-[#0B2545] leading-snug break-normal"
                  >
                    {taller.nombre || 'Taller de Aluminio y Vidrio'}
                  </h1>
                  {contratoHeaderCfg.eslogan && (
                    <div
                      style={{ color: '#1d4ed8' }}
                      className="text-[11.5px] font-bold mt-0.5"
                    >
                      {contratoHeaderCfg.eslogan}
                    </div>
                  )}
                  {contratoHeaderCfg.mostrarContacto && (
                    <>
                      <div
                        id="contrato-header-taller-tel"
                        style={{ color: '#1e293b' }}
                        className="text-[12.5px] text-slate-800 font-bold mt-0.5"
                      >
                        Tel: <span className="mono">{taller.tel || 'Sin especificar'}</span>
                      </div>
                      {taller.ubicacion && (
                        <div
                          style={{ color: '#334155' }}
                          className="text-[11.5px] text-slate-700 font-semibold"
                        >
                          Ubicación: {taller.ubicacion}
                        </div>
                      )}
                      {contratoHeaderCfg.email && (
                        <div
                          style={{ color: '#334155' }}
                          className="text-[11px] text-slate-600 font-semibold"
                        >
                          {contratoHeaderCfg.email}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div
                id="contrato-folio-card"
                style={{ backgroundColor: '#0B2545', color: '#ffffff' }}
                className="contrato-folio-dark w-full sm:w-auto sm:min-w-[215px] sm:max-w-[295px] text-left sm:text-right bg-[#0B2545] border border-sky-400/40 rounded-xl px-4 py-3 shrink-0 shadow-sm"
              >
                <div
                  style={{ color: '#bae6fd' }}
                  className="contrato-folio-label text-[10.5px] font-extrabold uppercase tracking-wider text-sky-200"
                >
                  Folio de Contrato
                </div>
                <div
                  id="contrato-folio-badge"
                  style={{ color: '#ffffff' }}
                  className="mono text-[16px] font-black text-white mt-0.5"
                >
                  {folioActivo}
                </div>
                <div style={{ color: '#f8fafc' }} className="text-[11.5px] text-white mt-1.5 leading-snug">
                  Fecha: <strong style={{ color: '#ffffff' }} className="text-white font-extrabold">{fechaHoy}</strong>
                </div>
                <div style={{ color: '#f8fafc' }} className="text-[11.5px] text-white mt-0.5 leading-snug">
                  Entrega est.: <strong style={{ color: '#ffffff' }} className="text-white font-extrabold">{fechaEntregaTexto}</strong>
                </div>
              </div>
            </div>

            {/* Datos del Cliente y Obra */}
            <div
              style={{ backgroundColor: '#f8fafc', color: '#0f172a' }}
              className="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-300 text-[12px]"
            >
              <div
                style={{ color: '#0B2545' }}
                className="font-extrabold text-[#0B2545] uppercase tracking-wide text-[11px] mb-1.5"
              >
                Datos del Cliente y Lugar de Obra
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-1 gap-x-4 text-slate-800" style={{ color: '#1e293b' }}>
                <div className="break-words">
                  <strong>Cliente:</strong> {cliNombreFinal}
                </div>
                <div className="break-words">
                  <strong>Teléfono:</strong> {cliTelRaw || 'No especificado'}
                </div>
                <div className="sm:col-span-2 break-words">
                  <strong>Dirección de obra:</strong> {cliDirRaw || 'Por confirmar en sitio'}
                </div>
                {proyectoRaw && (
                  <div className="sm:col-span-2 break-words">
                    <strong>Referencia / Proyecto:</strong> {proyectoRaw}
                  </div>
                )}
              </div>
            </div>

            {/* Tabla de Trabajos Contratados 100% responsiva en móvil */}
            <div className="mt-4 overflow-hidden border border-slate-300 rounded-xl">
              <table
                id="contrato-partidas-table"
                className="w-full table-fixed border-collapse text-[11.5px] sm:text-[12px]"
              >
                <thead>
                  <tr style={{ backgroundColor: '#0B2545', color: '#ffffff' }} className="bg-[#0B2545] text-white text-left">
                    <th className="hidden sm:table-cell p-2.5 sm:w-[120px]">Dibujo Acotado</th>
                    <th className="px-2 py-2 sm:p-2.5">Descripción Técnica</th>
                    <th className="px-1 py-2 sm:p-2.5 text-center w-[44px] sm:w-[68px]">Cant.</th>
                    <th className="px-2 py-2 sm:p-2.5 text-right w-[86px] sm:w-[112px]">Precio</th>
                  </tr>
                </thead>
                <tbody>
                  {partidasSafe.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-4 text-center text-slate-600 font-semibold">
                        Sin partidas registradas en la hoja de cotización.
                      </td>
                    </tr>
                  ) : (
                    partidasSafe.map((item, idx) => {
                      const linea = LINEAS_CONFIG[item.linea] || LINEAS_CONFIG['3'];
                      const color = COLORES_CONFIG[item.color] || COLORES_CONFIG.natural;
                      const panelDesc = getRellenoLabel(item.relleno, item.vidrio);
                      const apTxt =
                        linea.categoria === 'ventanas' && !linea.esMosquitero && !linea.esCancelBano
                          ? ` · ${APERTURA_DESC[item.apertura] || item.apertura || ''}`
                          : '';
                      const unitPrice = item.cantidad > 0 ? item.totalLinea / item.cantidad : item.totalLinea;
                      return (
                        <tr
                          key={item.id || `part-${idx}`}
                          style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
                          className="border-b border-slate-200 last:border-b-0 bg-white align-top"
                        >
                          <td className="hidden sm:table-cell p-2 align-middle">
                            <PartidaMiniSvg partida={item} width={112} height={84} />
                          </td>
                          <td className="px-2 py-2 sm:p-2.5 align-middle min-w-0 break-words">
                            <div style={{ color: '#0f172a' }} className="font-extrabold text-slate-900 text-[11.5px] sm:text-[12.5px] leading-snug break-words">
                              {idx + 1}. {item.etiqueta ? `${item.etiqueta} · ` : ''}
                              {linea.nombre}
                              {apTxt}
                            </div>
                            <div style={{ color: '#334155' }} className="text-[10.5px] sm:text-[11.5px] text-slate-700 mt-0.5 break-words">
                              Medidas: <strong className="mono">{item.anchoCm} × {item.altoCm} cm</strong>
                              {item.area ? ` · Área: ${item.area}` : ''}
                            </div>
                            <div style={{ color: '#475569' }} className="text-[10.5px] sm:text-[11.5px] text-slate-600 break-words">
                              Color: <strong>{color.nombre}</strong> ·{' '}
                              {linea.esMosquitero ? 'Malla mosquitera' : `Vidrio / Panel: ${panelDesc}`}
                            </div>
                          </td>
                          <td style={{ color: '#0f172a' }} className="px-1 py-2 sm:p-2.5 text-center align-middle mono font-bold text-slate-900">
                            {item.cantidad}
                          </td>
                          <td className="px-2 py-2 sm:p-2.5 text-right align-middle break-words">
                            <strong style={{ color: '#0B2545' }} className="mono font-extrabold text-[#0B2545] block text-[11px] sm:text-[12px]">
                              {formatMXN(item.totalLinea)}
                            </strong>
                            {item.cantidad > 1 && (
                              <span style={{ color: '#64748b' }} className="mono text-[9.5px] sm:text-[10.5px] text-slate-500 block">
                                {formatMXN(unitPrice)} c/u
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Resumen de Pagos bien visible + Cláusulas Legales */}
            <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              <div
                style={{ backgroundColor: '#f8fafc', color: '#334155' }}
                className="md:col-span-7 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-[11.3px] text-slate-700 leading-relaxed flex flex-col gap-1.5"
              >
                <strong style={{ color: '#0B2545' }} className="block text-[#0B2545] text-[12px] uppercase tracking-wide">
                  Cláusulas del Contrato
                </strong>
                <div>
                  <strong style={{ color: '#0f172a' }}>1) Anticipo y Fabricación:</strong> {clausulaAnticipoText}
                </div>
                <div>
                  <strong style={{ color: '#0f172a' }}>2) Entrega e Instalación:</strong> {clausulaEntregaText}
                </div>
                <div>
                  <strong style={{ color: '#0f172a' }}>3) Condiciones del Vano:</strong> {clausulaVanoText}
                </div>
                <div>
                  <strong style={{ color: '#0f172a' }}>4) Garantía:</strong> {clausulaGarantiaText}
                </div>
              </div>

              <div
                style={{ backgroundColor: '#f8fafc', color: '#0f172a' }}
                className="md:col-span-5 p-4 rounded-xl bg-slate-50 border-[1.5px] border-slate-300 text-[12.5px]"
              >
                <div style={{ color: '#0B2545' }} className="text-[11px] font-extrabold text-[#0B2545] uppercase tracking-wide mb-2">
                  Resumen de Pagos
                </div>
                <div className="flex justify-between py-0.5 text-slate-700" style={{ color: '#334155' }}>
                  <span>Subtotal</span>
                  <strong className="mono text-slate-900" style={{ color: '#0f172a' }}>{formatMXN(subtotal)}</strong>
                </div>
                {descuentoVal > 0 && (
                  <div className="flex justify-between py-0.5 text-emerald-700" style={{ color: '#047857' }}>
                    <span>Descuento ({hoja.descuentoPct}%)</span>
                    <strong className="mono">-{formatMXN(descuentoVal)}</strong>
                  </div>
                )}
                {ivaVal > 0 && (
                  <div className="flex justify-between py-0.5 text-slate-700" style={{ color: '#334155' }}>
                    <span>IVA (16%)</span>
                    <strong className="mono text-slate-900" style={{ color: '#0f172a' }}>{formatMXN(ivaVal)}</strong>
                  </div>
                )}
                <div
                  style={{ color: '#0B2545' }}
                  className="flex justify-between items-baseline pt-2 mt-1.5 border-t border-slate-300 font-black text-[15px] text-[#0B2545]"
                >
                  <span>GRAN TOTAL</span>
                  <span className="mono text-[17px]">{formatMXN(total)}</span>
                </div>
                <div className="mt-2.5 pt-2.5 border-t border-dashed border-slate-300 text-[12px] flex flex-col gap-1.5">
                  <div className="flex justify-between text-emerald-800" style={{ color: '#065f46' }}>
                    <span>Anticipo Recibido ({anticipoPctDisplay}%)</span>
                    <strong className="mono">{formatMXN(anticipoMonto)}</strong>
                  </div>
                  <div
                    style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
                    className="flex justify-between items-center p-2 rounded-lg bg-white border border-slate-300 text-slate-900 font-extrabold"
                  >
                    <span className="text-[11.5px]">Saldo a liquidar contra entrega</span>
                    <strong className="mono text-[14.5px] text-[#0B2545]" style={{ color: '#0B2545' }}>
                      {formatMXN(saldoMonto)}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Pie de página con DOS bloques interactivos de firma (Prestador + Cliente) */}
            <div className="contrato-signatures mt-8 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-6 text-center text-[11.5px] text-slate-700">
              <div className="flex flex-col items-center">
                <button
                  type="button"
                  id="btn-contrato-box-firma-prestador"
                  onClick={() => setSignatureTarget('provider')}
                  style={{ backgroundColor: '#f8fafc' }}
                  className="w-full max-w-[260px] h-16 border-b-2 border-slate-600 rounded-t-lg hover:bg-slate-100 flex items-center justify-center px-2 mb-1.5 cursor-pointer transition-colors"
                >
                  {providerSignatureUrl ? (
                    <img
                      src={providerSignatureUrl}
                      alt="Firma del prestador de servicios"
                      className="max-h-14 max-w-[200px] object-contain"
                    />
                  ) : (
                    <span style={{ color: '#64748b' }} className="text-[11px] font-bold italic">
                      Toca aquí para firmar (Prestador)
                    </span>
                  )}
                </button>
                <strong style={{ color: '#0f172a' }} className="block text-slate-900 uppercase">
                  El Prestador del Servicio
                </strong>
                <span style={{ color: '#334155' }} className="break-words font-semibold">
                  {taller.nombre || 'Taller de Aluminio y Vidrio'}
                </span>
              </div>

              <div className="flex flex-col items-center">
                <button
                  type="button"
                  id="btn-contrato-box-firma-cliente"
                  onClick={() => setSignatureTarget('client')}
                  style={{ backgroundColor: '#f8fafc' }}
                  className="w-full max-w-[260px] h-16 border-b-2 border-slate-600 rounded-t-lg hover:bg-slate-100 flex items-center justify-center px-2 mb-1.5 cursor-pointer transition-colors"
                >
                  {clientSignatureUrl ? (
                    <img
                      src={clientSignatureUrl}
                      alt="Firma del cliente"
                      className="max-h-14 max-w-[200px] object-contain"
                    />
                  ) : (
                    <span style={{ color: '#64748b' }} className="text-[11px] font-bold italic">
                      Toca aquí para firmar (Cliente)
                    </span>
                  )}
                </button>
                <strong style={{ color: '#0f172a' }} className="block text-slate-900 uppercase">
                  El Cliente
                </strong>
                <span style={{ color: '#334155' }} className="break-words font-semibold">
                  {cliNombreFinal}
                </span>
              </div>
            </div>
          </div>
          )}

          </div>

          {/* Barra Inferior Fija de Acciones (siempre visible sin hacer scroll) */}
          <div
            id="contrato-preview-bottom-actions"
            className="contrato-no-print shrink-0 border-t border-slate-700/80 bg-slate-900/95 backdrop-blur px-3 py-2.5 z-30"
          >
            {gateAlertMsg && (
              <div
                id="contrato-gate-alert"
                role="alert"
                className="mb-2 px-3 py-1.5 rounded-xl border border-amber-400/70 bg-amber-500/20 text-amber-100 text-[11.5px] font-extrabold text-center"
              >
                ⚠️ {gateAlertMsg}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                id="btn-contrato-whatsapp"
                disabled={generatingContract}
                onClick={() => void handleShareWhatsApp()}
                className="min-h-[44px] px-2.5 sm:px-3.5 rounded-xl bg-green-600 hover:bg-green-700 text-white text-[12.5px] sm:text-[13px] font-extrabold cursor-pointer transition-all shadow-sm disabled:opacity-60"
              >
                💬 WhatsApp / Compartir
              </button>

              <button
                type="button"
                id="btn-contrato-pdf"
                disabled={generatingContract}
                onClick={() => void handleSaveGeneratedPdf()}
                className="min-h-[44px] px-2.5 sm:px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] sm:text-[13px] font-extrabold cursor-pointer transition-all shadow-sm disabled:opacity-60"
              >
                {generatingContract ? '⏳ Generando...' : '💾 Descargar PDF'}
              </button>
            </div>

            <button
              type="button"
              id="btn-contrato-generar"
              disabled={generatingContract}
              data-generated={generatedContract ? 'true' : 'false'}
              onClick={() => void handleGenerateContractPdf()}
              className={`w-full mt-1.5 min-h-[42px] px-3.5 rounded-xl border text-[12.5px] sm:text-[13px] font-black cursor-pointer transition-all shadow-sm disabled:opacity-60 ${
                generatedContract
                  ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400/70 text-white'
                  : 'bg-emerald-700/90 hover:bg-emerald-600 border-emerald-400/60 text-white'
              }`}
            >
              {generatingContract
                ? '⏳ Generando contrato...'
                : generatedContract
                  ? '✅ Contrato Generado (Listo para enviar)'
                  : '✅ Generar Contrato Oficial'}
            </button>
          </div>
        </div>
      )}

      <SignaturePadModal
        open={signatureTarget !== null}
        title={
          signatureTarget === 'provider'
            ? 'Firma del Prestador de Servicios'
            : 'Firma del Cliente en Contrato'
        }
        subtitle={
          signatureTarget === 'provider'
            ? 'Esta firma aparecerá del lado del taller/prestador en el contrato y en el PDF.'
            : 'Esta firma aparecerá del lado del cliente en el contrato y en el PDF.'
        }
        initialSignature={
          signatureTarget === 'provider' ? providerSignatureUrl : clientSignatureUrl
        }
        onApply={(croppedPng) => {
          if (signatureTarget === 'provider') {
            setProviderSignatureUrl(croppedPng);
            onShowToast('Firma del Prestador agregada al contrato', true);
          } else if (signatureTarget === 'client') {
            setClientSignatureUrl(croppedPng);
            onShowToast('Firma del Cliente agregada al contrato', true);
          }
          setSignatureTarget(null);
        }}
        onClose={() => setSignatureTarget(null)}
        onShowToast={onShowToast}
      />
      {onUpdateTaller && (
        <PdfHeaderCustomizerModal
          open={pdfHeaderOpen}
          taller={taller}
          proyectoNombre={hoja.proyecto}
          defaultPreviewKind="contrato"
          onUpdateTaller={onUpdateTaller}
          onClose={() => setPdfHeaderOpen(false)}
          onExportPdf={phase === 'preview' ? () => void handleSaveGeneratedPdf() : undefined}
          onShowToast={onShowToast}
        />
      )}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalMarkup, document.body) : modalMarkup;
};
