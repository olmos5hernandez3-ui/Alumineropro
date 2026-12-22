import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  COLORES_CONFIG,
  getRellenoLabel,
  LINEAS_CONFIG,
} from '../utils/alumineroLogic';
import { CotizacionPdfBlobResult, generarPdfClienteBlob } from '../utils/pdfExport';
import {
  ContratoClienteInfo,
  formatMXN,
  HojaState,
  issueNextCotizacionFolio,
  peekNextCotizacionFolio,
  TallerConfig,
} from '../utils/storageHelpers';
import {
  pushHistoryOverlay,
  removeHistoryOverlay,
} from '../utils/historyOverlayStack';
import { isRunningInIframe } from '../utils/iframeEnv';
import {
  buildFormalPdfQuoteWhatsappMessage,
  buildFormalPdfQuoteWhatsappUrl,
  formatClabeDisplay,
  hasTallerBankData,
} from '../utils/presupuestoInteractivo';
import { SignaturePadModal } from './SignaturePadModal';
import {
  deduplicateLocationSegments,
  formatMxWhatsappPairs,
  FREE_BRANDING_FOOTER_TEXT,
} from '../utils/reciboPngExport';

interface PdfPreviewModalProps {
  open: boolean;
  hoja: HojaState;
  taller: TallerConfig;
  contratoCliente: ContratoClienteInfo;
  showFreeBrandingFooter?: boolean;
  canActivateWelcome3Days?: boolean;
  onActivateWelcome3Days?: () => void;
  onTrialOfferOpened?: () => void;
  onClose: () => void;
  onOpenInteractiveQuote?: () => void;
  onFinalPdfDownloaded?: (res: CotizacionPdfBlobResult) => void;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

const APERTURA_LABELS: Record<string, string> = {
  corrediza: 'Corrediza',
  fija: 'Fija',
  proteccion: 'Ventana de Protección',
  guillotina: 'Guillotina',
  abatible: 'Abatible (O)',
  proyeccion: 'Proyección (O)',
  banderola: 'Proyección / Banderola',
  oscilobatiente: 'Oscilobatiente',
  plegable: 'Plegable',
};

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
  open,
  hoja,
  taller,
  contratoCliente,
  showFreeBrandingFooter = false,
  canActivateWelcome3Days = false,
  onActivateWelcome3Days,
  onTrialOfferOpened,
  onClose,
  onOpenInteractiveQuote,
  onFinalPdfDownloaded,
  onShowToast,
}) => {
  const [viewMode, setViewMode] = useState<'documento' | 'pdf_canvas'>('documento');
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string>('');
  const [acceptedDateLabel, setAcceptedDateLabel] = useState<string>('');
  const [previewResult, setPreviewResult] = useState<CotizacionPdfBlobResult | null>(null);
  const [generatingBlob, setGeneratingBlob] = useState(false);
  const [renderingPages, setRenderingPages] = useState(false);
  const [pageCount, setPageCount] = useState(0);
  const [renderError, setRenderError] = useState<string | null>(null);

  const pagesContainerRef = useRef<HTMLDivElement | null>(null);
  const issuedFolioForSessionRef = useRef<string | null>(null);
  const sheetHistoryPushedRef = useRef(false);
  const sheetOverlayTokenRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) {
      removeHistoryOverlay(sheetOverlayTokenRef.current);
      sheetOverlayTokenRef.current = null;
      sheetHistoryPushedRef.current = false;
      setViewMode('documento');
      setSignatureOpen(false);
      setSignatureDataUrl('');
      setAcceptedDateLabel('');
      setPreviewResult(null);
      setRenderError(null);
      setPageCount(0);
      issuedFolioForSessionRef.current = null;
      return;
    }

    sheetOverlayTokenRef.current = pushHistoryOverlay('pdf-preview-modal', () => {
      sheetHistoryPushedRef.current = false;
      sheetOverlayTokenRef.current = null;
      onCloseRef.current();
    });

    if (!isRunningInIframe()) {
      try {
        window.history.pushState({ apPdfLayer: 'preview' }, '');
        sheetHistoryPushedRef.current = true;
      } catch {
        sheetHistoryPushedRef.current = false;
      }
    } else {
      sheetHistoryPushedRef.current = false;
    }

    const prevBodyOverflow =
      typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('aluminero:preview-modal-visibility', { detail: { open: true } })
      );
    }

    return () => {
      if (typeof document !== 'undefined') {
        document.body.style.overflow = prevBodyOverflow;
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('aluminero:preview-modal-visibility', { detail: { open: false } })
        );
      }
      removeHistoryOverlay(sheetOverlayTokenRef.current);
      sheetOverlayTokenRef.current = null;
    };
  }, [open]);

  const requestClose = useCallback(() => {
    if (!isRunningInIframe() && sheetHistoryPushedRef.current) {
      try {
        window.history.back();
        return;
      } catch {
        sheetHistoryPushedRef.current = false;
      }
    }
    removeHistoryOverlay(sheetOverlayTokenRef.current);
    sheetOverlayTokenRef.current = null;
    onCloseRef.current();
  }, []);

  // Preparar el Blob PDF en segundo plano (sin bloquear la vista previa estructurada inmediata)
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setGeneratingBlob(true);
    setRenderError(null);

    const previewFolio = issuedFolioForSessionRef.current || peekNextCotizacionFolio();

    generarPdfClienteBlob(hoja, taller, {
      folio: previewFolio,
      clienteFallback: {
        nombre: contratoCliente?.nombre || '',
        telefono: contratoCliente?.telefono || '',
        direccion: contratoCliente?.direccion || '',
      },
      signatureDataUrl: signatureDataUrl || undefined,
      acceptedDateLabel: acceptedDateLabel || undefined,
      showFreeBrandingFooter,
    })
      .then((res) => {
        if (!cancelled) {
          setPreviewResult(res);
          setGeneratingBlob(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGeneratingBlob(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, hoja, taller, contratoCliente, signatureDataUrl, acceptedDateLabel, showFreeBrandingFooter]);

  const trialOfferTrackedRef = useRef(false);
  useEffect(() => {
    if (!open) {
      trialOfferTrackedRef.current = false;
      return;
    }
    if (canActivateWelcome3Days && onActivateWelcome3Days && !trialOfferTrackedRef.current) {
      trialOfferTrackedRef.current = true;
      onTrialOfferOpened?.();
    }
  }, [open, canActivateWelcome3Days, onActivateWelcome3Days, onTrialOfferOpened]);

  // Renderizar páginas reales de PDF en canvas solo cuando el usuario elige "Vista PDF (Canvas)"
  useEffect(() => {
    if (!open || viewMode !== 'pdf_canvas' || !previewResult?.blob) return;
    let cancelled = false;
    const container = pagesContainerRef.current;
    if (!container) return;

    setRenderingPages(true);
    setRenderError(null);
    setPageCount(0);
    container.innerHTML = '';

    (async () => {
      try {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
          '/pdf.worker.min.mjs',
          window.location.origin
        ).toString();
        const arrayBuf = await previewResult.blob.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument({ data: arrayBuf });
        const pdf = await loadingTask.promise;
        if (cancelled) return;
        setPageCount(pdf.numPages);

        const containerW = Math.min(760, Math.max(290, (container.clientWidth || 340) - 8));
        const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          if (cancelled) break;
          const page = await pdf.getPage(pageNum);
          const unscaledViewport = page.getViewport({ scale: 1 });
          const fitScale = containerW / unscaledViewport.width;
          const viewport = page.getViewport({ scale: fitScale * dpr });

          const card = document.createElement('div');
          card.setAttribute('data-preserve-light', 'true');
          card.className =
            'bg-white rounded-xl shadow-2xl border border-slate-700/60 overflow-hidden mx-auto';
          card.style.width = `${Math.round(unscaledViewport.width * fitScale)}px`;

          const canvas = document.createElement('canvas');
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          canvas.style.width = '100%';
          canvas.style.height = 'auto';
          canvas.style.display = 'block';
          canvas.setAttribute('aria-label', `Página ${pageNum} de ${pdf.numPages}`);

          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          }
          card.appendChild(canvas);
          container.appendChild(card);
        }
        if (!cancelled) setRenderingPages(false);
      } catch {
        if (!cancelled) {
          setRenderError(
            'El visor canvas no está disponible en este navegador. Usa la Vista Documento o descarga el PDF.'
          );
          setRenderingPages(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, viewMode, previewResult]);

  const totals = useMemo(() => {
    const partidasSafe = Array.isArray(hoja?.partidas) ? hoja.partidas : [];
    const subtotal = partidasSafe.reduce((acc, p) => acc + (Number(p.totalLinea) || 0), 0);
    const descuentoPct = Math.max(0, Number(hoja?.descuentoPct) || 0);
    const descuentoVal = subtotal * (descuentoPct / 100);
    const base = subtotal - descuentoVal;
    const ivaVal = hoja?.incluirIva ? base * 0.16 : 0;
    const granTotal = base + ivaVal;
    const anticipoPct = Math.max(0, Math.min(100, Number(contratoCliente?.anticipoPct ?? 50)));
    const anticipoSugerido = granTotal * (anticipoPct / 100);
    return {
      partidasSafe,
      subtotal,
      descuentoPct,
      descuentoVal,
      ivaVal,
      granTotal,
      anticipoPct,
      anticipoSugerido,
    };
  }, [hoja, contratoCliente]);

  const buildAndCommitFinalPdf = async (): Promise<CotizacionPdfBlobResult> => {
    const finalFolio = issuedFolioForSessionRef.current || issueNextCotizacionFolio();
    issuedFolioForSessionRef.current = finalFolio;
    const finalRes = await generarPdfClienteBlob(hoja, taller, {
      folio: finalFolio,
      clienteFallback: {
        nombre: contratoCliente?.nombre || '',
        telefono: contratoCliente?.telefono || '',
        direccion: contratoCliente?.direccion || '',
      },
      signatureDataUrl: signatureDataUrl || undefined,
      acceptedDateLabel: acceptedDateLabel || undefined,
      showFreeBrandingFooter,
    });
    setPreviewResult(finalRes);
    onFinalPdfDownloaded?.(finalRes);
    return finalRes;
  };

  const triggerDownloadFallback = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2500);
  };

  const handleSaveToDevice = async () => {
    try {
      const res = await buildAndCommitFinalPdf();
      const savePicker = (
        window as unknown as {
          showSaveFilePicker?: (opts?: {
            suggestedName?: string;
            types?: Array<{ description: string; accept: Record<string, string[]> }>;
          }) => Promise<{
            createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
          }>;
        }
      ).showSaveFilePicker;

      if (typeof savePicker === 'function') {
        try {
          const handle = await savePicker({
            suggestedName: res.filename,
            types: [{ description: 'Documento PDF', accept: { 'application/pdf': ['.pdf'] } }],
          });
          const writable = await handle.createWritable();
          await writable.write(res.blob);
          await writable.close();
          onShowToast(`Cotización ${res.folio} guardada en tu dispositivo`, true);
          return;
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') return;
        }
      }

      triggerDownloadFallback(res.blob, res.filename);
      onShowToast(`Cotización ${res.folio} guardada en tu dispositivo`, true);
    } catch {
      onShowToast('No se pudo guardar el archivo PDF');
    }
  };

  const handleSendWhatsapp = async () => {
    try {
      const res = await buildAndCommitFinalPdf();
      const file = new File([res.blob], res.filename, { type: 'application/pdf' });
      const navWithShare = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean;
      };
      const rawClienteNombre =
        String(hoja?.proyecto || contratoCliente?.nombre || '').trim() || res.clienteNombre;
      const pdfWhatsappText = buildFormalPdfQuoteWhatsappMessage({
        nombreCliente: rawClienteNombre,
        folio: res.folio,
        nombreTaller: taller?.nombre,
      });

      if (
        typeof navWithShare.share === 'function' &&
        (!navWithShare.canShare || navWithShare.canShare({ files: [file] }))
      ) {
        try {
          await navWithShare.share({
            title: `Cotización ${res.folio} — ${res.clienteNombre}`,
            text: pdfWhatsappText,
            files: [file],
          });
          onShowToast(`Cotización ${res.folio} compartida`, true);
          return;
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') return;
        }
      }

      triggerDownloadFallback(res.blob, res.filename);
      const waHref = buildFormalPdfQuoteWhatsappUrl({
        nombreCliente: rawClienteNombre,
        folio: res.folio,
        nombreTaller: taller?.nombre,
        telefono: hoja?.clienteTel || contratoCliente?.telefono || '',
      });
      const a = document.createElement('a');
      a.href = waHref;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
      onShowToast(`PDF ${res.folio} descargado · Adjúntalo en WhatsApp`, true);
    } catch {
      onShowToast('No se pudo preparar el archivo para WhatsApp');
    }
  };

  if (!open) return null;

  const folioDisplay = previewResult?.folio || issuedFolioForSessionRef.current || peekNextCotizacionFolio();
  const displayFilename =
    previewResult?.filename ||
    `${folioDisplay}-${(hoja?.proyecto || contratoCliente?.nombre || 'cliente')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'cliente'}.pdf`;

  const clienteNombre =
    String(hoja?.proyecto || contratoCliente?.nombre || '').trim() || 'Cliente por confirmar';
  const clienteTel = String(hoja?.clienteTel || contratoCliente?.telefono || '').trim();
  const clienteDir = String(hoja?.clienteDir || contratoCliente?.direccion || '').trim();
  const fechaHoy = new Date().toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const modalMarkup = (
    <>
      <div
        id="modal-pdf-viewer"
        className="fixed inset-0 z-[120] h-[100dvh] w-full bg-[#07111F]/95 backdrop-blur-sm text-white flex flex-col overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label={`Vista previa de cotización ${folioDisplay}`}
      >
        {/* Barra superior fija */}
        <div
          id="pdf-preview-topbar"
          className="shrink-0 px-2.5 sm:px-4 py-2 bg-[#0f172a] border-b border-slate-700/80 flex items-center justify-between gap-2 z-20"
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              id="btn-pdf-preview-close"
              onClick={requestClose}
              aria-label="Cerrar vista previa de cotización"
              className="min-w-[36px] min-h-[36px] rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer shrink-0 flex items-center justify-center"
            >
              ←
            </button>
            <div className="min-w-0 leading-tight">
              <div className="text-[12.5px] sm:text-[14px] font-extrabold text-white truncate">
                <span className="hidden sm:inline">Cotización · </span>
                <span className="mono text-sky-300">{folioDisplay}</span>
              </div>
              <div id="pdf-preview-filename" className="hidden sm:block text-[10.5px] text-slate-300 mono truncate">
                {generatingBlob ? 'Preparando archivo PDF...' : displayFilename}
              </div>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Vistas y firma de cotización"
            className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900/95 p-0.5"
          >
            <button
              type="button"
              role="tab"
              id="btn-pdf-mode-doc"
              aria-selected={viewMode === 'documento'}
              onClick={() => setViewMode('documento')}
              className={`min-h-[32px] px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-[11.5px] font-extrabold cursor-pointer border-0 whitespace-nowrap transition-colors ${
                viewMode === 'documento'
                  ? 'bg-sky-600 text-white'
                  : 'bg-transparent text-slate-300 hover:text-white'
              }`}
            >
              Documento
            </button>
            <button
              type="button"
              role="tab"
              id="btn-pdf-mode-canvas"
              aria-selected={viewMode === 'pdf_canvas'}
              disabled={generatingBlob || !previewResult}
              onClick={() => setViewMode('pdf_canvas')}
              className={`min-h-[32px] px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-[11.5px] font-extrabold cursor-pointer border-0 whitespace-nowrap transition-colors disabled:opacity-45 ${
                viewMode === 'pdf_canvas'
                  ? 'bg-sky-600 text-white'
                  : 'bg-transparent text-slate-300 hover:text-white'
              }`}
            >
              PDF{pageCount > 0 ? ` (${pageCount})` : ''}
            </button>
            <button
              type="button"
              id="btn-pdf-preview-sign"
              onClick={() => setSignatureOpen(true)}
              className={`min-h-[32px] px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-[11.5px] font-extrabold cursor-pointer whitespace-nowrap transition-colors ${
                signatureDataUrl
                  ? 'border border-emerald-400/60 bg-emerald-500/25 text-emerald-100'
                  : 'border border-amber-400/55 bg-amber-500/20 hover:bg-amber-500/30 text-amber-100'
              }`}
            >
              {signatureDataUrl ? '✓ Firma' : '✍️ Firma'}
            </button>
          </div>
        </div>

        {/* Cuerpo central desplazable con Vista Documento o Visor PDF */}
        <div className="flex-1 overflow-y-auto px-3 py-3">
          {viewMode === 'documento' ? (
            <div
              id="cotizacion-preview-document"
              data-preserve-light="true"
              style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
              className="max-w-[820px] mx-auto bg-white text-slate-900 rounded-2xl border border-slate-300 shadow-2xl p-3.5 sm:p-7"
            >
              {/* Encabezado Taller y Folio */}
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-4 border-b-2 border-[#0B2545]">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {taller?.logoDataUrl ? (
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
                  <div className="min-w-0">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
                      Presupuesto / Cotización Formal
                    </div>
                    <h2 className="m-0 text-[19px] font-black text-[#0B2545] leading-tight">
                      {taller?.nombre || 'Taller de Aluminio y Vidrio'}
                    </h2>
                    <div className="text-[12.5px] font-bold text-slate-700 mt-0.5">
                      Tel / WhatsApp:{' '}
                      <span className="mono">
                        {formatMxWhatsappPairs(taller?.tel) || 'Sin especificar'}
                      </span>
                    </div>
                    {deduplicateLocationSegments(
                      taller?.ubicacion,
                      taller?.municipio,
                      taller?.estado
                    ) && (
                      <div className="text-[11.5px] font-semibold text-slate-600">
                        Ubicación:{' '}
                        {deduplicateLocationSegments(
                          taller?.ubicacion,
                          taller?.municipio,
                          taller?.estado
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div
                  style={{ backgroundColor: '#0B2545', color: '#ffffff' }}
                  className="rounded-xl px-4 py-3 text-left sm:text-right shrink-0 w-full sm:w-auto sm:min-w-[205px]"
                >
                  <div className="text-[10.5px] uppercase tracking-wider font-extrabold text-sky-200">
                    Folio de Cotización
                  </div>
                  <div className="mono text-[17px] font-black text-white mt-0.5">{folioDisplay}</div>
                  <div className="text-[11.5px] text-slate-100 mt-1">Fecha: {fechaHoy}</div>
                  <div className="text-[11px] text-sky-200">Vigencia: 15 días naturales</div>
                </div>
              </div>

              {/* Datos del Cliente */}
              <div
                style={{ backgroundColor: '#f8fafc', color: '#0f172a' }}
                className="mt-4 p-3.5 rounded-xl border border-slate-300 text-[12.5px]"
              >
                <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#0B2545] mb-1.5">
                  Datos del Cliente y Obra
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <div className="break-words">
                    <strong>Cliente / Proyecto:</strong> {clienteNombre}
                  </div>
                  <div className="break-words">
                    <strong>Teléfono:</strong> {clienteTel || 'No especificado'}
                  </div>
                  <div className="sm:col-span-2 break-words">
                    <strong>Dirección de obra:</strong> {clienteDir || 'Por confirmar en sitio'}
                  </div>
                </div>
              </div>

              {/* Tabla de Partidas 100% responsiva sin desbordamiento horizontal en móvil */}
              <div className="mt-4 overflow-hidden border border-slate-300 rounded-xl">
                <table
                  id="pdf-preview-partidas-table"
                  className="w-full table-fixed border-collapse text-[11.5px] sm:text-[12px]"
                >
                  <thead>
                    <tr style={{ backgroundColor: '#0B2545', color: '#ffffff' }}>
                      <th className="px-1.5 py-2 sm:p-2.5 text-left w-[24px] sm:w-[36px]">#</th>
                      <th className="px-1.5 py-2 sm:p-2.5 text-left">Descripción Técnica</th>
                      <th className="hidden sm:table-cell p-2.5 text-center sm:w-[95px]">Medidas</th>
                      <th className="px-1 py-2 sm:p-2.5 text-center w-[40px] sm:w-[60px]">Cant.</th>
                      <th className="px-1.5 py-2 sm:p-2.5 text-right w-[86px] sm:w-[112px]">Importe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {totals.partidasSafe.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-5 text-center text-slate-500 font-semibold">
                          No hay partidas agregadas todavía en la Hoja de Cotización.
                        </td>
                      </tr>
                    ) : (
                      totals.partidasSafe.map((item, idx) => {
                        const linea = LINEAS_CONFIG[item.linea] || LINEAS_CONFIG['3'];
                        const color = COLORES_CONFIG[item.color] || COLORES_CONFIG.natural;
                        const panelDesc = linea.esMosquitero
                          ? 'Malla mosquitera'
                          : getRellenoLabel(item.relleno, item.vidrio);
                        const apLabel =
                          linea.categoria === 'ventanas' && !linea.esMosquitero && !linea.esCancelBano
                            ? ` · ${APERTURA_LABELS[item.apertura] || item.apertura || ''}`
                            : '';
                        const unitPrice =
                          item.cantidad > 0 ? item.totalLinea / item.cantidad : item.totalLinea;
                        return (
                          <tr key={item.id || `cot-row-${idx}`} className="border-b border-slate-200 last:border-b-0 align-top">
                            <td className="px-1.5 py-2 sm:p-2.5 font-extrabold mono text-slate-600">{idx + 1}</td>
                            <td className="px-1.5 py-2 sm:p-2.5 min-w-0 break-words">
                              <div className="font-extrabold text-slate-900 leading-snug break-words">
                                {item.etiqueta ? `${item.etiqueta} — ` : ''}
                                {linea.nombre}
                                {apLabel}
                              </div>
                              <div className="text-[10.5px] sm:text-[11.5px] text-slate-600 mt-0.5 leading-snug break-words">
                                Color: <strong>{color.nombre}</strong> · {panelDesc}
                                {item.area ? ` · Área: ${item.area}` : ''}
                              </div>
                              <div className="sm:hidden mt-1 text-[10.5px] mono font-bold text-slate-800">
                                {item.anchoCm} × {item.altoCm} cm
                              </div>
                            </td>
                            <td className="hidden sm:table-cell p-2.5 text-center mono font-bold text-slate-800 align-middle">
                              {item.anchoCm} × {item.altoCm} cm
                            </td>
                            <td className="px-1 py-2 sm:p-2.5 text-center mono font-bold text-slate-900 align-middle">
                              {item.cantidad}
                            </td>
                            <td className="px-1.5 py-2 sm:p-2.5 text-right align-middle break-words">
                              <strong className="mono font-extrabold text-[#0B2545] block text-[11px] sm:text-[12px]">
                                {formatMXN(item.totalLinea)}
                              </strong>
                              {item.cantidad > 1 && (
                                <span className="mono text-[9.5px] sm:text-[10.5px] text-slate-500 block">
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

              {/* Condiciones y Desglose de Totales */}
              <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div
                  style={{ backgroundColor: '#f8fafc', color: '#334155' }}
                  className="md:col-span-7 p-3.5 rounded-xl border border-slate-200 text-[11.5px] leading-relaxed"
                >
                  <strong className="block text-[#0B2545] uppercase tracking-wide text-[11px] mb-1.5">
                    Condiciones Comerciales y Cláusulas
                  </strong>
                  <ul className="m-0 pl-4 flex flex-col gap-1">
                    <li>Anticipo del {totals.anticipoPct}% para inicio de fabricación y compra de material.</li>
                    <li>Saldo restante liquidable al concluir la instalación a entera satisfacción.</li>
                    <li>Precios sujetos a verificación física de medidas y plomo/nivel de vanos en sitio.</li>
                    <li>Garantía en instalación, sellado y funcionamiento de herrajes bajo uso normal.</li>
                  </ul>
                  {(hoja as { notas?: string } | undefined)?.notas && (
                    <div className="mt-2 pt-2 border-t border-slate-200">
                      <strong className="text-slate-800">Notas adicionales:</strong>{' '}
                      {(hoja as { notas?: string }).notas}
                    </div>
                  )}
                </div>

                <div
                  style={{ backgroundColor: '#f8fafc', color: '#0f172a' }}
                  className="md:col-span-5 p-4 rounded-xl border-[1.5px] border-slate-300 text-[12.5px]"
                >
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#0B2545] mb-2">
                    Resumen Financiero
                  </div>
                  <div className="flex justify-between py-0.5 text-slate-700">
                    <span>Subtotal</span>
                    <strong className="mono text-slate-900">{formatMXN(totals.subtotal)}</strong>
                  </div>
                  {totals.descuentoVal > 0 && (
                    <div className="flex justify-between py-0.5 text-emerald-700">
                      <span>Descuento ({totals.descuentoPct}%)</span>
                      <strong className="mono">-{formatMXN(totals.descuentoVal)}</strong>
                    </div>
                  )}
                  <div className="flex justify-between py-0.5 text-slate-700">
                    <span>{hoja?.incluirIva ? 'IVA (16%)' : 'IVA'}</span>
                    <strong className="mono text-slate-900">
                      {hoja?.incluirIva ? formatMXN(totals.ivaVal) : 'Precios netos'}
                    </strong>
                  </div>
                  <div className="flex justify-between items-baseline pt-2 mt-1.5 border-t border-slate-300 font-black text-[15px] text-[#0B2545]">
                    <span>GRAN TOTAL</span>
                    <span className="mono text-[18px]">{formatMXN(totals.granTotal)}</span>
                  </div>
                  <div className="mt-2 pt-2 border-t border-dashed border-slate-300 text-[11.5px] flex justify-between text-emerald-800">
                    <span>Anticipo sugerido ({totals.anticipoPct}%)</span>
                    <strong className="mono">{formatMXN(totals.anticipoSugerido)}</strong>
                  </div>
                </div>
              </div>

              {/* Datos para Depósito / Transferencia de Anticipo (oculto automáticamente si el taller no tiene datos bancarios) */}
              {hasTallerBankData(taller) && (
                <div
                  id="pdf-preview-datos-bancarios"
                  style={{ backgroundColor: '#f0f9ff', color: '#0f172a' }}
                  className="mt-4 p-3.5 rounded-xl border border-sky-300 text-[12px] space-y-1"
                >
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#0B2545]">
                    Datos para Depósito / Transferencia de Anticipo
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    {String(taller.banco || '').trim() && (
                      <div>
                        <span className="text-slate-500 block text-[10px] font-bold uppercase">Banco</span>
                        <strong className="text-slate-900">{taller.banco}</strong>
                      </div>
                    )}
                    {String(taller.titularCuenta || '').trim() && (
                      <div>
                        <span className="text-slate-500 block text-[10px] font-bold uppercase">Titular</span>
                        <strong className="text-slate-900">{taller.titularCuenta}</strong>
                      </div>
                    )}
                    {String(taller.clabeTarjeta || '').trim() && (
                      <div>
                        <span className="text-slate-500 block text-[10px] font-bold uppercase">
                          CLABE Interbancaria / Tarjeta
                        </span>
                        <strong className="mono text-[#0B2545]">
                          {formatClabeDisplay(String(taller.clabeTarjeta))}
                        </strong>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Firma de Aceptación del Cliente */}
              {signatureDataUrl && (
                <div className="mt-5 pt-4 border-t border-slate-200 flex flex-col items-center text-center">
                  <img
                    src={signatureDataUrl}
                    alt="Firma de aceptación del cliente"
                    className="max-h-16 max-w-[220px] object-contain"
                  />
                  <div className="w-[240px] border-t border-slate-600 mt-1 pt-1 text-[11.5px] font-bold text-slate-800">
                    Aceptación del Cliente · {acceptedDateLabel}
                  </div>
                </div>
              )}

              {showFreeBrandingFooter && (
                <div
                  data-testid="pdf-free-branding-footer"
                  className="mt-5 pt-2 text-center text-[11px] font-medium text-[#64748b]"
                >
                  {FREE_BRANDING_FOOTER_TEXT}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {renderingPages && (
                <div className="text-center text-slate-300 text-[13px] py-4">
                  Renderizando páginas PDF...
                </div>
              )}
              {renderError && (
                <div className="max-w-[540px] mx-auto p-4 rounded-xl bg-amber-950/60 border border-amber-400/50 text-amber-100 text-[12.5px] text-center">
                  {renderError}
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={() => setViewMode('documento')}
                      className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-bold text-[12px] cursor-pointer"
                    >
                      Volver a Vista Documento
                    </button>
                  </div>
                </div>
              )}
              <div
                ref={pagesContainerRef}
                id="pdf-viewer-pages"
                className="flex flex-col items-center gap-4 pb-6"
              />
            </div>
          )}
        </div>

        {/* Barra inferior fija de acciones (siempre visible sin scroll) */}
        <div
          id="pdf-preview-bottom-actions"
          className="shrink-0 border-t border-slate-700/80 bg-slate-900/95 backdrop-blur px-3 py-2.5 z-30"
        >
          <div className="max-w-[820px] mx-auto">
            {canActivateWelcome3Days && onActivateWelcome3Days && (
              <div
                id="banner-contextual-trial-pdf"
                className="mb-2 px-3 py-2 rounded-xl border border-amber-400/50 bg-amber-500/15 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="text-[11.5px] font-bold text-amber-100 leading-snug">
                  🎁 Activa tus 3 Días PRO Gratis para PDFs sin marca y cotizaciones ilimitadas
                </div>
                <button
                  type="button"
                  id="btn-pdf-activate-trial-3d"
                  onClick={onActivateWelcome3Days}
                  className="min-h-[34px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11.5px] cursor-pointer whitespace-nowrap"
                >
                  Activar 3 días PRO gratis
                </button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                id="btn-pdf-viewer-whatsapp"
                onClick={() => void handleSendWhatsapp()}
                className="min-h-[44px] px-2.5 sm:px-4 rounded-xl bg-green-600 hover:bg-green-700 text-white font-extrabold text-[12.5px] sm:text-[13.5px] cursor-pointer shadow-lg flex items-center justify-center gap-1.5"
              >
                <span>💬 WhatsApp / Compartir</span>
              </button>
              <button
                type="button"
                id="btn-pdf-viewer-save"
                onClick={() => void handleSaveToDevice()}
                className="min-h-[44px] px-2.5 sm:px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[12.5px] sm:text-[13.5px] cursor-pointer shadow-lg flex items-center justify-center gap-1.5"
              >
                <span>💾 Descargar PDF</span>
              </button>
            </div>
            {onOpenInteractiveQuote && (
              <button
                type="button"
                id="btn-pdf-viewer-interactive"
                onClick={onOpenInteractiveQuote}
                className="w-full mt-1.5 min-h-[44px] px-3 sm:px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[12.5px] sm:text-[13px] leading-tight cursor-pointer shadow-lg flex items-center justify-center"
              >
                ✅ Enviar Cotización Interactiva (1 toque)
              </button>
            )}
          </div>
        </div>
      </div>

      <SignaturePadModal
        open={signatureOpen}
        title="Firma de Aceptación del Cliente"
        subtitle="La firma se estampará al pie de la cotización sin deformarse."
        initialSignature={signatureDataUrl}
        onApply={(croppedPng) => {
          const d = new Date();
          const dateStr = `${String(d.getDate()).padStart(2, '0')}/${String(
            d.getMonth() + 1
          ).padStart(2, '0')}/${d.getFullYear()}`;
          setSignatureDataUrl(croppedPng);
          setAcceptedDateLabel(dateStr);
          onShowToast('Firma del cliente aplicada al PDF', true);
        }}
        onClose={() => setSignatureOpen(false)}
        onShowToast={onShowToast}
      />
    </>
  );

  return typeof document !== 'undefined' ? createPortal(modalMarkup, document.body) : modalMarkup;
};
