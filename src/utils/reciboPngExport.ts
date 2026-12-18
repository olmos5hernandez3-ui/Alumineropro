import { buildWhatsAppDirectUrl, round2 } from './alumineroLogic';
import { formatMXN, TallerConfig } from './storageHelpers';
import {
  formatDateTimeEsMx,
  MANDATORY_TICKET_FOOTER_NOTE,
  METODO_PAGO_LABELS,
  PagoProyectoRecord,
  TIPO_COMPROBANTE_LABELS,
} from './finanzasLogic';

export interface ReciboPagoPngResult {
  blob: Blob;
  file: File;
  filename: string;
  width: number;
  height: number;
}

export type QuickAnticipoPct = 50 | 60;

/**
 * Determina qué botón rápido de anticipo (50% o 60%) corresponde al monto actual.
 * Devuelve null si el usuario ingresó manualmente un monto distinto o vacío.
 */
export function getActiveAnticipoQuickPct(args: {
  montoStr: string;
  totalProyecto: number;
  saldoPendiente: number;
  preferredPct?: QuickAnticipoPct | null;
}): QuickAnticipoPct | null {
  const { montoStr, totalProyecto, saldoPendiente, preferredPct = null } = args;
  const trimmed = String(montoStr ?? '').trim();
  if (!trimmed) return null;

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  if (!Number.isFinite(totalProyecto) || totalProyecto <= 0) return null;
  if (!Number.isFinite(saldoPendiente) || saldoPendiente <= 0) return null;

  const monto = round2(parsed);
  const val50 = Math.min(saldoPendiente, round2(totalProyecto * 0.5));
  const val60 = Math.min(saldoPendiente, round2(totalProyecto * 0.6));

  const matches50 = val50 > 0 && Math.abs(monto - val50) <= 0.01;
  const matches60 = val60 > 0 && Math.abs(monto - val60) <= 0.01;

  if (matches50 && matches60) {
    return preferredPct ?? 60;
  }
  if (matches50) return 50;
  if (matches60) return 60;
  return null;
}

export function buildReciboPagoPngFilename(folio: string, clienteNombre: string): string {
  const slug =
    (clienteNombre || 'cliente')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'cliente';
  const cleanFolio = (folio || 'REC-001').trim().toUpperCase().replace(/[^A-Z0-9-]+/g, '-');
  return `${cleanFolio}-${slug}.png`;
}

/**
 * Mensaje corto de una sola línea para respaldo de WhatsApp en escritorio
 * (cuando el navegador no soporta compartir archivos vía navigator.share).
 */
export function buildTicketWhatsappShortMessage(args: {
  clienteNombre?: string;
  folio?: string;
}): string {
  const cliente = (args.clienteNombre || '').trim() || 'cliente';
  const folio = (args.folio || '').trim() || 'REC-001';
  return `Hola ${cliente}, te comparto tu comprobante de pago (${folio}).`;
}

export interface TicketVisualShareNavigator {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data?: ShareData) => boolean;
  clipboard?: {
    writeText?: (text: string) => Promise<void>;
  };
}

export type TicketVisualShareOutcome =
  | { mode: 'native-share' }
  | { mode: 'cancelled' }
  | { mode: 'desktop-fallback'; waUrl: string };

/**
 * Envía únicamente el archivo de imagen PNG del ticket vía Web Share API en móvil
 * (sin bloque largo de texto repetido debajo de la imagen) y usa descarga automática
 * + wa.me con mensaje corto de una sola línea como respaldo en escritorio.
 */
export async function shareTicketVisualViaWhatsApp(args: {
  file: File;
  blob: Blob;
  filename: string;
  folio?: string;
  clienteNombre?: string;
  desktopText?: string;
  phone: string;
  nav?: TicketVisualShareNavigator | null;
  onDownload: (blob: Blob, filename: string) => void;
  onOpenWhatsApp: (waUrl: string) => void;
}): Promise<TicketVisualShareOutcome> {
  const {
    file,
    blob,
    filename,
    folio,
    clienteNombre,
    desktopText,
    phone,
    onDownload,
    onOpenWhatsApp,
  } = args;
  const nav: TicketVisualShareNavigator | undefined =
    args.nav !== undefined
      ? args.nav || undefined
      : typeof navigator !== 'undefined'
        ? (navigator as unknown as TicketVisualShareNavigator)
        : undefined;

  if (nav && typeof nav.share === 'function' && typeof nav.canShare === 'function') {
    let canShareFiles = false;
    try {
      canShareFiles = Boolean(nav.canShare({ files: [file] }));
    } catch {
      canShareFiles = false;
    }

    if (canShareFiles) {
      try {
        await nav.share({
          files: [file],
        });
        return { mode: 'native-share' };
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          return { mode: 'cancelled' };
        }
        // Si falló por otra razón, continúa al respaldo de descarga + wa.me
      }
    }
  }

  const shortMessage =
    (desktopText || '').trim() ||
    buildTicketWhatsappShortMessage({ clienteNombre, folio });

  onDownload(blob, filename);
  const waUrl = buildWhatsAppDirectUrl(phone || '', shortMessage);
  onOpenWhatsApp(waUrl);

  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(shortMessage);
    } catch {
      // Ignorar si el portapapeles está bloqueado
    }
  }

  return { mode: 'desktop-fallback', waUrl };
}

function loadImageSafe(src?: string): Promise<HTMLImageElement | null> {
  if (!src || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTopRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        // Palabra más larga que maxWidth: recortar de forma segura
        let cut = word;
        while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
          cut = cut.slice(0, -1);
        }
        lines.push(`${cut}…`);
        current = '';
      }
      if (lines.length >= maxLines) break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  } else if (current && lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[maxLines - 1] = `${last}…`;
  }

  return lines;
}

function drawImageContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): void {
  const natW = img.naturalWidth || img.width || 1;
  const natH = img.naturalHeight || img.height || 1;
  const ratio = natW / natH;
  let drawW = boxW;
  let drawH = boxH;
  if (boxW / boxH > ratio) {
    drawH = boxH;
    drawW = drawH * ratio;
  } else {
    drawW = boxW;
    drawH = drawW / ratio;
  }
  const dx = boxX + (boxW - drawW) / 2;
  const dy = boxY + (boxH - drawH) / 2;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('No se pudo generar el blob PNG del ticket.'));
        },
        'image/png',
        1
      );
      return;
    }
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const base64 = dataUrl.split(',')[1] || '';
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      resolve(new Blob([bytes], { type: 'image/png' }));
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Renderiza el ticket visual de pago en un PNG de alta nitidez (1080px de ancho @2x)
 * replicando la tarjeta blanca/azul con logotipo, folio REC-XXX, tabla de importes,
 * historial de abonos, firmas digitales y nota legal obligatoria.
 */
export async function buildPngReciboPagoFile(args: {
  pago: PagoProyectoRecord;
  taller: TallerConfig;
  historialPagosProyecto?: PagoProyectoRecord[];
}): Promise<ReciboPagoPngResult> {
  const { pago, taller, historialPagosProyecto = [] } = args;
  if (typeof document === 'undefined') {
    throw new Error('La captura PNG del ticket requiere un entorno de navegador.');
  }

  const [logoImg, firmaTallerImg, firmaClienteImg] = await Promise.all([
    loadImageSafe(taller.logoDataUrl),
    loadImageSafe(pago.firmaTallerDataUrl),
    loadImageSafe(pago.firmaClienteDataUrl),
  ]);

  const SANS = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  const logicalW = 540;
  const outerPad = 16;
  const cardX = outerPad;
  const cardY = outerPad;
  const cardW = logicalW - outerPad * 2;
  const innerPad = 20;
  const contentX = cardX + innerPad;
  const contentW = cardW - innerPad * 2;

  const workshopTitle = (taller.nombre || 'Mi Taller de Aluminio y Vidrio').trim();
  const workshopTel = (taller.tel || '').trim();
  const workshopAddress = [taller.ubicacion, taller.municipio, taller.estado]
    .filter((v, i, arr) => Boolean(v && v.trim()) && arr.indexOf(v) === i)
    .join(', ');
  const fechaHoraLabel = formatDateTimeEsMx(pago.fechaHoraIso || pago.createdAt);
  const isLiquidado = pago.tipo === 'liquidacion' || pago.saldoPendienteSnapshot <= 0.01;
  const tipoLabel = TIPO_COMPROBANTE_LABELS[pago.tipo];
  const metodoLabel = METODO_PAGO_LABELS[pago.metodoPago];

  const sortedHistory = [...historialPagosProyecto].sort((a, b) => a.createdAt - b.createdAt);
  const hasCurrent = sortedHistory.some((r) => r.id === pago.id || r.folio === pago.folio);
  const fullHistory = hasCurrent ? sortedHistory : [...sortedHistory, pago];
  const visibleHistory = fullHistory.slice(0, 6);

  // Canvas temporal para medir texto con precisión
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) {
    throw new Error('No se pudo inicializar el contexto 2D para generar la imagen del ticket.');
  }

  const logoBoxSize = 52;
  const headerTextX = logoImg ? contentX + logoBoxSize + 12 : contentX;
  const folioBlockW = 132;
  const headerTextMaxW = Math.max(140, contentX + contentW - folioBlockW - headerTextX - 10);

  mctx.font = `800 16px ${SANS}`;
  const titleLines = wrapCanvasText(mctx, workshopTitle, headerTextMaxW, 2);
  mctx.font = `500 11.5px ${SANS}`;
  const telLines = workshopTel ? wrapCanvasText(mctx, `WhatsApp / Tel: ${workshopTel}`, headerTextMaxW, 1) : [];
  const addrLines = workshopAddress ? wrapCanvasText(mctx, workshopAddress, headerTextMaxW, 2) : [];

  const headerTextH =
    titleLines.length * 20 +
    (telLines.length ? 4 + telLines.length * 15 : 0) +
    (addrLines.length ? 3 + addrLines.length * 14 : 0);
  const headerH = Math.max(84, Math.max(logoImg ? logoBoxSize : 0, headerTextH) + 32);

  // Medir filas de detalle
  mctx.font = `700 12.5px ${SANS}`;
  const detailValMaxW = contentW - 124;
  const clienteLines = wrapCanvasText(mctx, pago.clienteNombre, detailValMaxW, 2);
  mctx.font = `600 12px ${SANS}`;
  const conceptoLines = wrapCanvasText(mctx, pago.proyectoConcepto, detailValMaxW, 3);
  const entregaLines = pago.fechaEntregaEstimada
    ? wrapCanvasText(mctx, pago.fechaEntregaEstimada, detailValMaxW, 2)
    : [];

  const detailsH =
    Math.max(1, clienteLines.length) * 18 +
    8 +
    Math.max(1, conceptoLines.length) * 17 +
    8 +
    18 + // Método de pago
    8 +
    18 + // Cotización ref
    (entregaLines.length > 0 ? 8 + entregaLines.length * 17 : 0);

  // Altura caja financiera
  const hasPrevios = pago.pagadoPrevioSnapshot > 0;
  const financeBoxH = 16 + 22 + (hasPrevios ? 22 : 0) + 12 + 28 + 12 + 24 + 14;

  // Altura historial
  const showHistory = visibleHistory.length > 0;
  const historyH = showHistory ? 24 + visibleHistory.length * 24 + 6 : 0;

  // Altura observaciones (si existen)
  mctx.font = `500 11.5px ${SANS}`;
  const notasLines = pago.notas ? wrapCanvasText(mctx, `Observaciones: ${pago.notas}`, contentW, 2) : [];
  const notasH = notasLines.length > 0 ? notasLines.length * 15 + 10 : 0;

  // Altura firmas
  const signaturesH = 92;

  // Altura nota legal
  mctx.font = `700 11.5px ${SANS}`;
  const legalLines = wrapCanvasText(mctx, MANDATORY_TICKET_FOOTER_NOTE, contentW - 24, 4);
  const legalBoxH = 20 + Math.max(2, legalLines.length) * 16;

  const bodyPadTop = 18;
  const titleRowH = 30;
  const sectionGap = 16;
  const cardH =
    headerH +
    bodyPadTop +
    titleRowH +
    14 +
    detailsH +
    sectionGap +
    financeBoxH +
    (showHistory ? sectionGap + historyH : 0) +
    (notasH > 0 ? 10 + notasH : 0) +
    sectionGap +
    signaturesH +
    sectionGap +
    legalBoxH +
    20;

  const logicalH = cardH + outerPad * 2;
  const scale = 2;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(logicalW * scale);
  canvas.height = Math.round(logicalH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo renderizar el lienzo del comprobante.');
  }

  ctx.scale(scale, scale);
  ctx.textBaseline = 'top';

  // Fondo exterior sutil para resaltar la tarjeta en WhatsApp
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(0, 0, logicalW, logicalH);

  // Tarjeta principal blanca con sombra y borde nítido
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 14);
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();

  // Encabezado azul marino (#0B2545)
  drawTopRoundedRectPath(ctx, cardX, cardY, cardW, headerH, 14);
  ctx.fillStyle = '#0B2545';
  ctx.fill();

  // Línea de acento inferior del encabezado
  ctx.fillStyle = isLiquidado ? '#10B981' : '#38BDF8';
  ctx.fillRect(cardX, cardY + headerH - 3, cardW, 3);

  // Logo del taller en caja blanca
  if (logoImg) {
    const logoY = cardY + Math.round((headerH - 3 - logoBoxSize) / 2);
    drawRoundedRectPath(ctx, contentX, logoY, logoBoxSize, logoBoxSize, 10);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    drawImageContain(ctx, logoImg, contentX + 5, logoY + 5, logoBoxSize - 10, logoBoxSize - 10);
  }

  // Nombre y datos del taller
  let hy = cardY + 16;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 16px ${SANS}`;
  ctx.textAlign = 'left';
  for (const line of titleLines) {
    ctx.fillText(line, headerTextX, hy);
    hy += 20;
  }
  if (telLines.length) {
    hy += 3;
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `500 11.5px ${SANS}`;
    for (const line of telLines) {
      ctx.fillText(line, headerTextX, hy);
      hy += 15;
    }
  }
  if (addrLines.length) {
    hy += 2;
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `500 11px ${SANS}`;
    for (const line of addrLines) {
      ctx.fillText(line, headerTextX, hy);
      hy += 14;
    }
  }

  // Folio y fecha/hora a la derecha
  ctx.textAlign = 'right';
  ctx.fillStyle = '#7DD3FC';
  ctx.font = `800 16px ${MONO}`;
  ctx.fillText(pago.folio, contentX + contentW, cardY + 18);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `500 11px ${SANS}`;
  ctx.fillText(fechaHoraLabel, contentX + contentW, cardY + 40);

  // Fila de tipo de comprobante + estado
  let y = cardY + headerH + bodyPadTop;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0B2545';
  ctx.font = `800 14.5px ${SANS}`;
  ctx.fillText(tipoLabel, contentX, y + 2);

  if (isLiquidado) {
    const badgeW = 114;
    const badgeH = 22;
    const badgeX = contentX + contentW - badgeW;
    drawRoundedRectPath(ctx, badgeX, y - 1, badgeW, badgeH, 6);
    ctx.fillStyle = '#ECFDF5';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#10B981';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#047857';
    ctx.font = `800 11px ${MONO}`;
    ctx.fillText('LIQUIDADO 100%', badgeX + badgeW / 2, y + 4);
  } else {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748B';
    ctx.font = `700 11.5px ${MONO}`;
    ctx.fillText(pago.cotizacionFolio, contentX + contentW, y + 4);
  }

  y += titleRowH;
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(contentX, y);
  ctx.lineTo(contentX + contentW, y);
  ctx.stroke();
  y += 14;

  // Bloque de datos del cliente y operación
  const drawDetailRow = (label: string, valueLines: string[], boldValue = false) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748B';
    ctx.font = `500 12px ${SANS}`;
    ctx.fillText(label, contentX, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = boldValue ? '#0F172A' : '#1E293B';
    ctx.font = `${boldValue ? '700' : '600'} 12px ${SANS}`;
    const safeLines = valueLines.length > 0 ? valueLines : ['—'];
    safeLines.forEach((line, idx) => {
      ctx.fillText(line, contentX + contentW, y + idx * 17);
    });
    y += safeLines.length * 17 + 8;
  };

  drawDetailRow('Cliente:', clienteLines, true);
  drawDetailRow('Concepto:', conceptoLines, false);
  drawDetailRow('Método de pago:', [metodoLabel], true);
  drawDetailRow('Cotización:', [pago.cotizacionFolio || '—'], false);
  if (entregaLines.length > 0) {
    drawDetailRow('Entrega estimada:', entregaLines, false);
  }

  y += sectionGap - 8;

  // Recuadro de importes y saldos (#F8FAFC)
  drawRoundedRectPath(ctx, contentX, y, contentW, financeBoxH, 10);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  const fxLeft = contentX + 14;
  const fxRight = contentX + contentW - 14;
  let fy = y + 14;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = `600 12.5px ${SANS}`;
  ctx.fillText('Total del proyecto', fxLeft, fy);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 13px ${MONO}`;
  ctx.fillText(formatMXN(pago.totalProyectoSnapshot), fxRight, fy);
  fy += 22;

  if (hasPrevios) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = `600 12.5px ${SANS}`;
    ctx.fillText('Pagos previos', fxLeft, fy);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#334155';
    ctx.font = `700 13px ${MONO}`;
    ctx.fillText(formatMXN(pago.pagadoPrevioSnapshot), fxRight, fy);
    fy += 22;
  }

  // Separador 1
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(fxLeft, fy + 2);
  ctx.lineTo(fxRight, fy + 2);
  ctx.stroke();
  fy += 12;

  // Monto recibido hoy
  const receivedLabel =
    pago.tipo === 'anticipo'
      ? 'Anticipo recibido hoy'
      : pago.tipo === 'liquidacion'
        ? 'Liquidación recibida hoy'
        : 'Abono recibido hoy';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#065F46';
  ctx.font = `800 13px ${SANS}`;
  ctx.fillText(receivedLabel, fxLeft, fy + 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#047857';
  ctx.font = `800 16.5px ${MONO}`;
  ctx.fillText(formatMXN(pago.monto), fxRight, fy);
  fy += 28;

  // Separador 2
  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(fxLeft, fy + 2);
  ctx.lineTo(fxRight, fy + 2);
  ctx.stroke();
  fy += 12;

  // Saldo pendiente por liquidar
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1E293B';
  ctx.font = `700 12.5px ${SANS}`;
  ctx.fillText('Saldo pendiente por liquidar', fxLeft, fy + 1);
  ctx.textAlign = 'right';
  ctx.fillStyle = isLiquidado ? '#047857' : '#B45309';
  ctx.font = `800 14.5px ${MONO}`;
  ctx.fillText(
    isLiquidado ? '$0.00 MXN' : formatMXN(pago.saldoPendienteSnapshot),
    fxRight,
    fy
  );

  y += financeBoxH;

  // Historial de abonos registrados
  if (showHistory) {
    y += sectionGap;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = `800 11.5px ${SANS}`;
    ctx.fillText(`Abonos registrados (${fullHistory.length})`, contentX, y);
    y += 22;

    for (const item of visibleHistory) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#1E293B';
      ctx.font = `700 11.5px ${MONO}`;
      ctx.fillText(`${item.folio} · ${METODO_PAGO_LABELS[item.metodoPago]}`, contentX, y + 2);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#047857';
      ctx.font = `800 12px ${MONO}`;
      ctx.fillText(formatMXN(item.monto), contentX + contentW, y + 2);

      ctx.strokeStyle = '#F1F5F9';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(contentX, y + 21);
      ctx.lineTo(contentX + contentW, y + 21);
      ctx.stroke();
      y += 24;
    }
    y += 6;
  }

  // Observaciones (opcional)
  if (notasLines.length > 0) {
    y += 10;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = `500 11.5px ${SANS}`;
    for (const line of notasLines) {
      ctx.fillText(line, contentX, y);
      y += 15;
    }
  }

  // Firmas digitales (Taller y Cliente)
  y += sectionGap;
  const sigColGap = 18;
  const sigColW = (contentW - sigColGap) / 2;
  const sigBoxH = 54;

  const drawSignatureColumn = (
    colX: number,
    img: HTMLImageElement | null,
    label: string,
    sublabel: string
  ) => {
    if (img) {
      drawImageContain(ctx, img, colX + 8, y + 2, sigColW - 16, sigBoxH - 6);
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `500 11px ${SANS}`;
      ctx.fillText('Sin firma', colX + sigColW / 2, y + 32);
    }

    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(colX + 4, y + sigBoxH);
    ctx.lineTo(colX + sigColW - 4, y + sigBoxH);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#334155';
    ctx.font = `700 11.5px ${SANS}`;
    ctx.fillText(label, colX + sigColW / 2, y + sigBoxH + 7);

    if (sublabel) {
      ctx.fillStyle = '#64748B';
      ctx.font = `500 10px ${SANS}`;
      const subLines = wrapCanvasText(ctx, sublabel, sigColW - 6, 1);
      if (subLines[0]) {
        ctx.fillText(subLines[0], colX + sigColW / 2, y + sigBoxH + 22);
      }
    }
  };

  drawSignatureColumn(
    contentX,
    firmaTallerImg,
    'Firma Taller',
    taller.responsable || workshopTitle
  );
  drawSignatureColumn(
    contentX + sigColW + sigColGap,
    firmaClienteImg,
    'Firma Cliente',
    pago.clienteNombre
  );

  y += signaturesH + sectionGap;

  // Nota legal obligatoria
  drawRoundedRectPath(ctx, contentX, y, contentW, legalBoxH, 10);
  ctx.fillStyle = '#FEF3C7';
  ctx.fill();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = '#F59E0B';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#78350F';
  ctx.font = `700 11.5px ${SANS}`;
  legalLines.forEach((line, idx) => {
    ctx.fillText(line, contentX + 12, y + 10 + idx * 16);
  });

  const blob = await canvasToPngBlob(canvas);
  const filename = buildReciboPagoPngFilename(pago.folio, pago.clienteNombre);
  const file = new File([blob], filename, { type: 'image/png' });

  return {
    blob,
    file,
    filename,
    width: canvas.width,
    height: canvas.height,
  };
}
