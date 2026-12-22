import { buildWhatsAppDirectUrl, round2 } from './alumineroLogic';
import { formatMXN, LicenciaState, TallerConfig } from './storageHelpers';
import {
  formatDateEsMxShort,
  formatDateTimeEsMx,
  MANDATORY_TICKET_FOOTER_NOTE,
  METODO_PAGO_LABELS,
  PagoProyectoRecord,
  parseReciboFolioNumber,
  TIPO_COMPROBANTE_LABELS,
  TipoComprobantePago,
} from './finanzasLogic';

export const TICKET_PNG_WIDTH = 1080;
export const TICKET_PNG_HEIGHT = 1350;
export const FREE_BRANDING_FOOTER_TEXT = 'Hecho con alumineropro.pages.dev';
export const LIQUIDACION_SUBTITLE = 'Ticket de Liquidación Total';
export const LIQUIDACION_BADGE_TEXT = 'Proyecto liquidado';
export const LIQUIDACION_HERO_LABEL = 'Pago de liquidación hoy';
export const LIQUIDACION_SALDO_LABEL = 'Saldo pendiente';
export const LIQUIDACION_ENTREGA_LABEL = 'Fecha de entrega / cierre';
export const LIQUIDACION_FOOTER_NOTE =
  'Proyecto liquidado en su totalidad. Gracias por su preferencia.';

export const TICKET_LOGO_CONTAINER_STYLE = {
  backgroundColor: '#f1f5f9',
  borderWidth: 2,
  borderColor: 'rgba(255, 255, 255, 0.75)',
  borderCss: '2px solid rgba(255, 255, 255, 0.75)',
  radiusClass: 'rounded-2xl',
  canvasRadius: 22,
  canvasPadding: 11,
  shadowColor: 'rgba(2, 6, 23, 0.32)',
  shadowBlur: 18,
  shadowOffsetY: 6,
} as const;

export interface ReciboPagoPngResult {
  blob: Blob;
  file: File;
  filename: string;
  width: number;
  height: number;
}

export type QuickAnticipoPct = 50 | 60;

export interface TicketVisualSpec {
  mode: TipoComprobantePago;
  isLiquidacion: boolean;
  totalProyecto: number;
  totalAbonado: number;
  saldoPendiente: number;
  subtitle: string;
  heroAmountLabel: string;
  saldoColumnLabel: string;
  fechaEntregaLabel: string;
  footerNote: string;
  badgeText: string | null;
}

/**
 * Activa automáticamente el modo liquidación cuando Math.max(0, total - totalAbonado) < 0.01
 * sobre un proyecto con total positivo.
 */
export function isProjectLiquidated(total: number, totalAbonado: number): boolean {
  const safeTotal = Number(total);
  const safeAbonado = Number(totalAbonado);
  if (!Number.isFinite(safeTotal) || safeTotal <= 0) return false;
  const clampedAbonado = Number.isFinite(safeAbonado) ? Math.max(0, safeAbonado) : 0;
  return Math.max(0, safeTotal - clampedAbonado) < 0.01;
}

/**
 * Resuelve automáticamente el modo visual del ticket 4:5 (Anticipo / Abono / Liquidación Total)
 * junto con subtítulo, insignia, etiquetas y nota al pie correspondientes.
 */
export function resolveTicketVisualSpec(args: {
  totalProyecto: number;
  totalAbonado: number;
  tipo?: TipoComprobantePago;
}): TicketVisualSpec {
  const safeTotal = Number.isFinite(Number(args.totalProyecto))
    ? Math.max(0, round2(Number(args.totalProyecto)))
    : 0;
  const safeAbonado = Number.isFinite(Number(args.totalAbonado))
    ? Math.max(0, round2(Number(args.totalAbonado)))
    : 0;

  const isLiquidacion = isProjectLiquidated(safeTotal, safeAbonado);
  const mode: TipoComprobantePago = isLiquidacion
    ? 'liquidacion'
    : args.tipo === 'abono'
      ? 'abono'
      : 'anticipo';
  const saldoPendiente = isLiquidacion ? 0 : Math.max(0, round2(safeTotal - safeAbonado));

  return {
    mode,
    isLiquidacion,
    totalProyecto: safeTotal,
    totalAbonado: safeAbonado,
    saldoPendiente,
    subtitle: isLiquidacion
      ? LIQUIDACION_SUBTITLE
      : mode === 'abono'
        ? TIPO_COMPROBANTE_LABELS.abono
        : TIPO_COMPROBANTE_LABELS.anticipo,
    heroAmountLabel: isLiquidacion
      ? LIQUIDACION_HERO_LABEL
      : mode === 'abono'
        ? 'Abono recibido hoy'
        : 'Anticipo recibido hoy',
    saldoColumnLabel: isLiquidacion ? LIQUIDACION_SALDO_LABEL : 'Saldo pendiente por liquidar',
    fechaEntregaLabel: isLiquidacion ? LIQUIDACION_ENTREGA_LABEL : 'Entrega estimada',
    footerNote: isLiquidacion ? LIQUIDACION_FOOTER_NOTE : MANDATORY_TICKET_FOOTER_NOTE,
    badgeText: isLiquidacion ? LIQUIDACION_BADGE_TEXT : null,
  };
}

/**
 * Ordena cronológicamente todos los pagos del proyecto hasta el pago actual (inclusive)
 * sin duplicados, para que Abonos registrados (N) cuadre exacto con el total acumulado.
 */
export function buildChronologicalPaymentHistory(
  pago: PagoProyectoRecord,
  historialPagosProyecto: PagoProyectoRecord[] = []
): PagoProyectoRecord[] {
  const byKey = new Map<string, PagoProyectoRecord>();

  const register = (item: PagoProyectoRecord) => {
    if (!item) return;
    if (pago.cotizacionId && item.cotizacionId && item.cotizacionId !== pago.cotizacionId) {
      return;
    }
    const folioKey = String(item.folio || '').trim().toUpperCase();
    const key = folioKey || item.id;
    if (!key) return;
    byKey.set(key, item);
  };

  for (const item of historialPagosProyecto) {
    register(item);
  }
  register(pago);

  const sorted = Array.from(byKey.values()).sort((a, b) => {
    const timeDiff = (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
    if (timeDiff !== 0) return timeDiff;
    const seqDiff = parseReciboFolioNumber(a.folio) - parseReciboFolioNumber(b.folio);
    if (seqDiff !== 0) return seqDiff;
    return String(a.folio || '').localeCompare(String(b.folio || ''));
  });

  const currentIdx = sorted.findIndex(
    (item) =>
      item.id === pago.id ||
      (item.folio &&
        pago.folio &&
        item.folio.trim().toUpperCase() === pago.folio.trim().toUpperCase())
  );
  if (currentIdx >= 0 && currentIdx < sorted.length - 1) {
    return sorted.slice(0, currentIdx + 1);
  }
  return sorted;
}

/**
 * Formatea un teléfono / WhatsApp mexicano de 10 dígitos en formato XX XXXX XXXX.
 * Si incluye prefijo +52 / 52 / 521 sobre 10 dígitos, lo normaliza a XX XXXX XXXX.
 */
export function formatMxWhatsappPairs(raw?: string | null): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  const digits = trimmed.replace(/\D+/g, '');
  let local10 = '';
  if (digits.length === 10) {
    local10 = digits;
  } else if (digits.length === 12 && digits.startsWith('52')) {
    local10 = digits.slice(2);
  } else if (digits.length === 13 && digits.startsWith('521')) {
    local10 = digits.slice(3);
  }
  if (local10.length === 10) {
    return `${local10.slice(0, 2)} ${local10.slice(2, 6)} ${local10.slice(6, 10)}`;
  }
  return trimmed;
}

/**
 * Combina segmentos de ubicación separados por coma eliminando duplicados
 * (insensible a mayúsculas y acentos), por ejemplo:
 * ("Tlayacapan, Morelos", "Tlayacapan", "Morelos") -> "Tlayacapan, Morelos".
 */
export function deduplicateLocationSegments(
  ...parts: Array<string | undefined | null>
): string {
  const seen = new Set<string>();
  const ordered: string[] = [];

  for (const part of parts) {
    if (!part) continue;
    const segments = String(part).split(',');
    for (const seg of segments) {
      const clean = seg.trim().replace(/\s+/g, ' ');
      if (!clean) continue;
      const key = clean
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        ordered.push(clean);
      }
    }
  }

  return ordered.join(', ');
}

/**
 * Devuelve singular/plural real sin paréntesis dobles: "1 partida" o "N partidas".
 */
export function formatPartidasCountLabel(count: number): string {
  const n = Math.max(1, Math.round(Number(count) || 1));
  return n === 1 ? '1 partida' : `${n} partidas`;
}

/**
 * Normaliza un concepto para usar singular/plural real ("1 partida" / "N partidas")
 * y evitar paréntesis dobles como "((1 partida))" o "partida(s)".
 */
export function sanitizeConceptoPartidas(rawConcepto?: string | null): string {
  const base = String(rawConcepto ?? '').trim();
  if (!base) return '';

  let clean = base.replace(/(\d+)\s*partida\(s\)/gi, (_m, numStr: string) =>
    formatPartidasCountLabel(Number(numStr))
  );
  // Eliminar paréntesis dobles redundantes como "((1 partida))"
  while (/\(\s*\(([^()]+)\)\s*\)/.test(clean)) {
    clean = clean.replace(/\(\s*\(([^()]+)\)\s*\)/g, '($1)');
  }
  return clean.replace(/\s+/g, ' ').trim();
}

export interface BrandingLicenseEvaluationInput {
  proActive?: boolean;
  hasFullAccess?: boolean;
  isVitalicia?: boolean;
  licencia?: Partial<LicenciaState> | null;
  nowMs?: number;
}

/**
 * Evalúa si debe mostrarse la línea discreta de plan gratis
 * ("Hecho con alumineropro.pages.dev") en tickets PNG y PDFs.
 * - Plan gratis: true
 * - Plan PRO, socio fundador, cortesía o vitalicia/perpetua activa: false
 */
export function shouldShowFreeBrandingFooter(input: BrandingLicenseEvaluationInput): boolean {
  if (input.hasFullAccess || input.proActive || input.isVitalicia) {
    return false;
  }
  const lic = input.licencia;
  if (lic && lic.active !== false) {
    const nowMs = input.nowMs ?? Date.now();
    const notExpired =
      lic.expiresAt === null || lic.expiresAt === undefined || Number(lic.expiresAt) > nowMs;
    if (notExpired) {
      const code = String(lic.planCode || '').trim().toUpperCase();
      const label = String(lic.planLabel || '').trim().toLowerCase();
      const hasPaidPlan =
        lic.plan === 'pro' ||
        lic.plan === 'vitalicia' ||
        lic.isVitalicia === true ||
        lic.cortesia === true ||
        ['V', 'VITALICIO', 'M', 'Q', 'A', 'P', 'G'].includes(code) ||
        /^D\d+$/.test(code) ||
        /pro|vitalici|perpetu|socio\s*fundador|cortes[ií]a/.test(label);
      if (hasPaidPlan) return false;
    }
  }
  return true;
}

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

/**
 * Traza la silueta del ticket con esquinas superiores redondeadas,
 * muescas circulares laterales a la altura de la línea punteada
 * y borde inferior en zigzag.
 */
function traceTicketCardPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  topRadius: number,
  notchY: number,
  notchRadius: number,
  zigzagHeight: number,
  zigzagToothWidth: number
): void {
  const right = x + w;
  const bottomBase = y + h - zigzagHeight;
  const teeth = Math.max(8, Math.round(w / zigzagToothWidth));
  const actualToothW = w / teeth;

  ctx.beginPath();
  ctx.moveTo(x + topRadius, y);
  ctx.arcTo(right, y, right, y + topRadius, topRadius);

  // Borde derecho hasta muesca circular derecha
  ctx.lineTo(right, notchY - notchRadius);
  ctx.arc(right, notchY, notchRadius, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(right, bottomBase);

  // Borde inferior en zigzag (de derecha a izquierda)
  for (let i = teeth - 1; i >= 0; i--) {
    const toothRight = x + (i + 1) * actualToothW;
    const toothMid = x + (i + 0.5) * actualToothW;
    const toothLeft = x + i * actualToothW;
    if (i === teeth - 1) {
      ctx.lineTo(toothRight, bottomBase);
    }
    ctx.lineTo(toothMid, bottomBase + zigzagHeight);
    ctx.lineTo(toothLeft, bottomBase);
  }

  // Borde izquierdo hasta muesca circular izquierda
  ctx.lineTo(x, notchY + notchRadius);
  ctx.arc(x, notchY, notchRadius, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(x, y + topRadius);
  ctx.arcTo(x, y, x + topRadius, y, topRadius);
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
 * Renderiza el Ticket de Anticipo / Comprobante de Pago en formato vertical 4:5
 * exacto de 1080 × 1350 px (PNG descargable y compartible):
 * - Paleta azul marino (#0B2545) y azul rey (#1D4ED8)
 * - Muescas circulares laterales en la línea punteada y borde inferior en zigzag
 * - WhatsApp formateado en pares (XX XXXX XXXX) y ubicación deduplicada
 * - Monto destacado verde + 2 columnas (Total del proyecto / Saldo pendiente)
 * - Filas limpias, Abonos registrados (N), Firmas lado a lado y recuadro amarillo legal
 * - Pie discreto en plan gratis (#64748b, 20px): Hecho con alumineropro.pages.dev
 */
export async function buildPngReciboPagoFile(args: {
  pago: PagoProyectoRecord;
  taller: TallerConfig;
  historialPagosProyecto?: PagoProyectoRecord[];
  showFreeBrandingFooter?: boolean;
}): Promise<ReciboPagoPngResult> {
  const {
    pago,
    taller,
    historialPagosProyecto = [],
    showFreeBrandingFooter = false,
  } = args;
  if (typeof document === 'undefined') {
    throw new Error('La captura PNG del ticket requiere un entorno de navegador.');
  }

  const [logoImg, firmaTallerImg, firmaClienteImg] = await Promise.all([
    loadImageSafe(taller.logoDataUrl),
    loadImageSafe(pago.firmaTallerDataUrl),
    loadImageSafe(pago.firmaClienteDataUrl),
  ]);

  const SANS =
    '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const MONO =
    '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  const W = TICKET_PNG_WIDTH; // 1080
  const H = TICKET_PNG_HEIGHT; // 1350

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo renderizar el lienzo del comprobante.');
  }

  ctx.textBaseline = 'top';

  // Fondo exterior con sutil degradado azul/pizarra para enmarcar el ticket 4:5
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#E2E8F0');
  bgGrad.addColorStop(1, '#DBEAFE');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const cardX = 40;
  const cardY = 30;
  const cardW = W - cardX * 2; // 1000
  const cardH = H - 60; // 1290
  const innerPad = 44;
  const contentX = cardX + innerPad;
  const contentW = cardW - innerPad * 2; // 912
  const headerH = 204;
  const notchY = 562;
  const notchR = 22;
  const zigzagH = 20;
  const zigzagToothW = 28;
  const topRadius = 28;

  // Sombra + silueta principal blanca del ticket con muescas laterales y zigzag inferior
  ctx.save();
  ctx.shadowColor = 'rgba(11, 37, 69, 0.20)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 12;
  traceTicketCardPath(ctx, cardX, cardY, cardW, cardH, topRadius, notchY, notchR, zigzagH, zigzagToothW);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // Clip interno para garantizar bordes limpios dentro de la tarjeta
  ctx.save();
  traceTicketCardPath(ctx, cardX, cardY, cardW, cardH, topRadius, notchY, notchR, zigzagH, zigzagToothW);
  ctx.clip();

  // Encabezado con degradado azul marino (#0B2545) a azul rey (#1D4ED8)
  const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + headerH);
  headerGrad.addColorStop(0, '#0B2545');
  headerGrad.addColorStop(0.7, '#103468');
  headerGrad.addColorStop(1, '#1D4ED8');
  drawTopRoundedRectPath(ctx, cardX, cardY, cardW, headerH, topRadius);
  ctx.fillStyle = headerGrad;
  ctx.fill();

  // Historial cronológico completo hasta este pago y evaluación automática de liquidación
  const fullHistory = buildChronologicalPaymentHistory(pago, historialPagosProyecto);
  const sumHistory = round2(fullHistory.reduce((acc, item) => acc + (Number(item.monto) || 0), 0));
  const totalProyecto = Math.max(0, round2(Number(pago.totalProyectoSnapshot) || 0));
  const totalAbonado = Math.max(sumHistory, round2(Number(pago.pagadoAcumuladoSnapshot) || 0));
  const visualSpec = resolveTicketVisualSpec({
    totalProyecto,
    totalAbonado,
    tipo: pago.tipo,
  });
  const isLiquidado = visualSpec.isLiquidacion;

  ctx.fillStyle = isLiquidado ? '#10B981' : '#38BDF8';
  ctx.fillRect(cardX, cardY + headerH - 6, cardW, 6);

  // Datos limpios del taller
  const workshopTitle = (taller.nombre || 'Mi Taller de Aluminio y Vidrio').trim();
  const formattedWa = formatMxWhatsappPairs(taller.tel);
  const workshopAddress = deduplicateLocationSegments(
    taller.ubicacion,
    taller.municipio,
    taller.estado
  );
  const fechaHoraLabel = formatDateTimeEsMx(pago.fechaHoraIso || pago.createdAt);

  // Logo del taller en contenedor cuadrado redondeado claro con borde visible y sombra suave
  const logoBoxSize = 104;
  let headerTextX = contentX;
  if (logoImg) {
    const logoY = cardY + Math.round((headerH - 6 - logoBoxSize) / 2);
    const logoRadius = TICKET_LOGO_CONTAINER_STYLE.canvasRadius;
    const logoPad = TICKET_LOGO_CONTAINER_STYLE.canvasPadding;

    // Fondo claro (#f1f5f9) + sombra suave para resaltar monogramas oscuros sobre azul marino
    ctx.save();
    ctx.shadowColor = TICKET_LOGO_CONTAINER_STYLE.shadowColor;
    ctx.shadowBlur = TICKET_LOGO_CONTAINER_STYLE.shadowBlur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = TICKET_LOGO_CONTAINER_STYLE.shadowOffsetY;
    drawRoundedRectPath(ctx, contentX, logoY, logoBoxSize, logoBoxSize, logoRadius);
    ctx.fillStyle = TICKET_LOGO_CONTAINER_STYLE.backgroundColor;
    ctx.fill();
    ctx.restore();

    // Dibujo del logo con relleno interno ligero y recorte suave
    ctx.save();
    drawRoundedRectPath(ctx, contentX, logoY, logoBoxSize, logoBoxSize, logoRadius);
    ctx.clip();
    drawImageContain(
      ctx,
      logoImg,
      contentX + logoPad,
      logoY + logoPad,
      logoBoxSize - logoPad * 2,
      logoBoxSize - logoPad * 2
    );
    ctx.restore();

    // Borde visible (2px solid rgba(255, 255, 255, 0.75))
    ctx.save();
    drawRoundedRectPath(ctx, contentX, logoY, logoBoxSize, logoBoxSize, logoRadius);
    ctx.lineWidth = TICKET_LOGO_CONTAINER_STYLE.borderWidth;
    ctx.strokeStyle = TICKET_LOGO_CONTAINER_STYLE.borderColor;
    ctx.stroke();
    ctx.restore();

    headerTextX = contentX + logoBoxSize + 24;
  }

  // Folio y fecha/hora a la derecha en una sola línea cada uno
  ctx.textAlign = 'right';
  ctx.font = `800 32px ${MONO}`;
  const folioTextW = ctx.measureText(pago.folio || 'REC-001').width;
  ctx.font = `600 20px ${SANS}`;
  const fechaTextW = ctx.measureText(fechaHoraLabel).width;
  const rightMetaW = Math.max(folioTextW, fechaTextW, 190) + 18;
  const headerTextMaxW = Math.max(280, contentX + contentW - rightMetaW - headerTextX);

  ctx.textAlign = 'left';
  ctx.font = `800 30px ${SANS}`;
  const titleLines = wrapCanvasText(ctx, workshopTitle, headerTextMaxW, 2);
  let hy = cardY + 32;
  ctx.fillStyle = '#FFFFFF';
  for (const line of titleLines) {
    ctx.fillText(line, headerTextX, hy);
    hy += 36;
  }

  if (formattedWa) {
    hy += 4;
    ctx.fillStyle = '#E0F2FE';
    ctx.font = `600 22px ${SANS}`;
    const waLines = wrapCanvasText(ctx, `WhatsApp: ${formattedWa}`, headerTextMaxW, 1);
    if (waLines[0]) {
      ctx.fillText(waLines[0], headerTextX, hy);
      hy += 29;
    }
  }

  if (workshopAddress) {
    hy += 2;
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `500 20px ${SANS}`;
    const addrLines = wrapCanvasText(ctx, workshopAddress, headerTextMaxW, 1);
    if (addrLines[0]) {
      ctx.fillText(addrLines[0], headerTextX, hy);
    }
  }

  // Bloque derecho: Folio (una sola línea) y fecha/hora (una sola línea)
  ctx.textAlign = 'right';
  ctx.fillStyle = '#7DD3FC';
  ctx.font = `800 32px ${MONO}`;
  ctx.fillText(pago.folio || 'REC-001', contentX + contentW, cardY + 40);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = `600 20px ${SANS}`;
  ctx.fillText(fechaHoraLabel, contentX + contentW, cardY + 86);

  // Subtítulo (Ticket de Anticipo / Ticket de Liquidación Total) + insignia a la derecha
  const tipoLabel = visualSpec.subtitle;
  const cotFolioLabel = (pago.cotizacionFolio || 'COT-001').trim();
  const subY = cardY + headerH + 22;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0B2545';
  ctx.font = `800 29px ${SANS}`;
  ctx.fillText(tipoLabel, contentX, subY + 5);

  if (isLiquidado) {
    // Insignia verde suave con palomita: Proyecto liquidado
    const badgeLabel = visualSpec.badgeText || LIQUIDACION_BADGE_TEXT;
    ctx.font = `800 20px ${SANS}`;
    const labelW = ctx.measureText(badgeLabel).width;
    const iconSize = 24;
    const iconGap = 10;
    const badgePadX = 18;
    const badgeW = Math.min(340, labelW + iconSize + iconGap + badgePadX * 2);
    const badgeH = 42;
    const badgeX = contentX + contentW - badgeW;

    drawRoundedRectPath(ctx, badgeX, subY, badgeW, badgeH, 21);
    ctx.fillStyle = '#ECFDF5';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#6EE7B7';
    ctx.stroke();

    // Palomita dentro de círculo verde suave
    const circleCx = badgeX + badgePadX + iconSize / 2;
    const circleCy = subY + badgeH / 2;
    ctx.beginPath();
    ctx.arc(circleCx, circleCy, 11, 0, Math.PI * 2);
    ctx.fillStyle = '#10B981';
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(circleCx - 5, circleCy + 0.5);
    ctx.lineTo(circleCx - 1.5, circleCy + 4);
    ctx.lineTo(circleCx + 5.5, circleCy - 4);
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#047857';
    ctx.fillText(badgeLabel, badgeX + badgePadX + iconSize + iconGap, subY + 11);
  } else {
    // Insignia de cotización azul a la derecha
    ctx.font = `800 21px ${MONO}`;
    const badgeText = cotFolioLabel;
    const badgePadX = 18;
    const badgeW = Math.min(320, ctx.measureText(badgeText).width + badgePadX * 2);
    const badgeH = 42;
    const badgeX = contentX + contentW - badgeW;
    drawRoundedRectPath(ctx, badgeX, subY, badgeW, badgeH, 10);
    ctx.fillStyle = '#EFF6FF';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#1D4ED8';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#1D4ED8';
    ctx.fillText(badgeText, badgeX + badgeW / 2, subY + 10);
  }

  // Monto principal centrado en verde: Anticipo recibido hoy / Pago de liquidación hoy
  const receivedLabel = visualSpec.heroAmountLabel;

  const heroY = subY + 56;
  const heroH = 114;
  drawRoundedRectPath(ctx, contentX, heroY, contentW, heroH, 18);
  ctx.fillStyle = '#ECFDF5';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#6EE7B7';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#065F46';
  ctx.font = `700 22px ${SANS}`;
  ctx.fillText(receivedLabel, contentX + contentW / 2, heroY + 17);

  ctx.fillStyle = '#047857';
  ctx.font = `800 ${isLiquidado ? 42 : 46}px ${MONO}`;
  ctx.fillText(
    isLiquidado ? `${formatMXN(pago.monto)} MXN` : formatMXN(pago.monto),
    contentX + contentW / 2,
    heroY + (isLiquidado ? 51 : 49)
  );

  // Debajo en dos columnas: Total del proyecto y Saldo pendiente (en verde si liquidado, ámbar si falta)
  const colsY = heroY + heroH + 16;
  const colGap = 20;
  const colW = (contentW - colGap) / 2;
  const colH = 94;

  // Columna 1: Total del proyecto
  drawRoundedRectPath(ctx, contentX, colsY, colW, colH, 14);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = `600 20px ${SANS}`;
  ctx.fillText('Total del proyecto', contentX + 20, colsY + 15);
  ctx.fillStyle = '#0B2545';
  ctx.font = `800 ${isLiquidado ? 27 : 30}px ${MONO}`;
  ctx.fillText(
    isLiquidado ? `${formatMXN(totalProyecto)} MXN` : formatMXN(totalProyecto),
    contentX + 20,
    colsY + (isLiquidado ? 49 : 47)
  );

  // Columna 2: Saldo pendiente
  const col2X = contentX + colW + colGap;
  drawRoundedRectPath(ctx, col2X, colsY, colW, colH, 14);
  ctx.fillStyle = isLiquidado ? '#ECFDF5' : '#FFFBEB';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = isLiquidado ? '#6EE7B7' : '#FDE68A';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = isLiquidado ? '#065F46' : '#92400E';
  ctx.font = `600 20px ${SANS}`;
  ctx.fillText(visualSpec.saldoColumnLabel, col2X + 20, colsY + 15);
  ctx.fillStyle = isLiquidado ? '#047857' : '#B45309';
  ctx.font = `800 30px ${MONO}`;
  ctx.fillText(
    isLiquidado ? '$0.00 MXN' : formatMXN(visualSpec.saldoPendiente),
    col2X + 20,
    colsY + 47
  );

  // Línea punteada horizontal conectando las dos muescas circulares laterales
  ctx.save();
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.moveTo(cardX + notchR + 10, notchY);
  ctx.lineTo(cardX + cardW - notchR - 10, notchY);
  ctx.stroke();
  ctx.restore();

  // Filas de detalle limpias
  let y = notchY + 24;
  const labelW = 268;
  const valMaxW = contentW - labelW - 12;

  const drawRow = (label: string, value: string, bold = false, maxLines = 1) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 20.5px ${SANS}`;
    ctx.fillText(label, contentX, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = bold ? '#0B2545' : '#1E293B';
    ctx.font = `${bold ? '700' : '600'} 20.5px ${SANS}`;
    const lines = wrapCanvasText(ctx, value || '—', valMaxW, maxLines);
    const safeLines = lines.length > 0 ? lines : ['—'];
    safeLines.forEach((ln, idx) => {
      ctx.fillText(ln, contentX + contentW, y + idx * 25);
    });
    const rowH = safeLines.length * 25 + 13;

    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(contentX, y + rowH - 5);
    ctx.lineTo(contentX + contentW, y + rowH - 5);
    ctx.stroke();

    y += rowH;
  };

  const cleanConcepto = sanitizeConceptoPartidas(pago.proyectoConcepto);
  const metodoLabel = METODO_PAGO_LABELS[pago.metodoPago] || 'Transferencia';
  const closingDateFallback =
    formatDateEsMxShort(pago.fecha) || fechaHoraLabel.slice(0, 10) || 'Hoy';
  const entregaLabel =
    (pago.fechaEntregaEstimada || '').trim() ||
    (isLiquidado ? closingDateFallback : 'Por confirmar con el cliente');

  drawRow('Cliente', pago.clienteNombre || 'Cliente', true, 1);
  drawRow('Concepto', cleanConcepto || `Cotización ${cotFolioLabel}`, false, 2);
  drawRow('Método de pago', metodoLabel, true, 1);
  drawRow('Cotización', cotFolioLabel, true, 1);
  drawRow(visualSpec.fechaEntregaLabel, entregaLabel, false, 1);

  // Posicionamiento anclado al pie para Firmas + Recuadro legal/cierre + Pie gratis
  const footerLineReserve = showFreeBrandingFooter ? 36 : 8;
  const legalBoxH = isLiquidado ? 74 : 96;
  const legalY = cardY + cardH - zigzagH - footerLineReserve - legalBoxH - 12;
  const sigBlockH = 120;
  const sigY = legalY - sigBlockH - 14;

  // Sección Abonos registrados (N): lista TODOS los pagos en orden cronológico para cuadrar exacto con el total
  y += 6;
  const availableHistoryH = Math.max(88, sigY - y - 12);
  const paymentCount = fullHistory.length;
  const useTwoColHistory = paymentCount > 7;
  const rowsNeeded = useTwoColHistory ? Math.ceil(paymentCount / 2) : paymentCount;
  const histHeaderH = 36;
  const maxRowStep = Math.floor((availableHistoryH - histHeaderH - 10) / Math.max(1, rowsNeeded));
  const rowStep = Math.max(19, Math.min(28, maxRowStep));
  const historyBoxH = Math.min(availableHistoryH, histHeaderH + rowsNeeded * rowStep + 10);

  drawRoundedRectPath(ctx, contentX, y, contentW, historyBoxH, 12);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1D4ED8';
  ctx.font = `800 19px ${SANS}`;
  ctx.fillText(`Abonos registrados (${paymentCount})`, contentX + 18, y + 10);

  const histStartY = y + histHeaderH;
  if (useTwoColHistory) {
    const halfGap = 24;
    const halfW = (contentW - 36 - halfGap) / 2;
    const fontPx = rowStep <= 21 ? 14.5 : 16;
    fullHistory.forEach((item, idx) => {
      const col = idx < rowsNeeded ? 0 : 1;
      const row = col === 0 ? idx : idx - rowsNeeded;
      const rx = contentX + 18 + col * (halfW + halfGap);
      const ry = histStartY + row * rowStep;
      const metodoShort = METODO_PAGO_LABELS[item.metodoPago] || 'Transferencia';

      ctx.textAlign = 'left';
      ctx.fillStyle = '#1E293B';
      ctx.font = `700 ${fontPx}px ${MONO}`;
      ctx.fillText(`${item.folio} · ${metodoShort}`, rx, ry);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#047857';
      ctx.font = `800 ${fontPx}px ${MONO}`;
      ctx.fillText(formatMXN(item.monto), rx + halfW, ry);
    });
  } else {
    const fontPx = rowStep <= 22 ? 16 : rowStep <= 25 ? 17.5 : 18.5;
    fullHistory.forEach((item, idx) => {
      const ry = histStartY + idx * rowStep;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#1E293B';
      ctx.font = `700 ${fontPx}px ${MONO}`;
      const itemDate = formatDateTimeEsMx(item.fechaHoraIso || item.createdAt).slice(0, 10);
      const histLine = [
        item.folio,
        METODO_PAGO_LABELS[item.metodoPago] || 'Transferencia',
        itemDate,
      ]
        .filter(Boolean)
        .join(' · ');
      ctx.fillText(histLine, contentX + 18, ry);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#047857';
      ctx.font = `800 ${fontPx + 0.5}px ${MONO}`;
      ctx.fillText(formatMXN(item.monto), contentX + contentW - 18, ry);
    });
  }

  // Firmas lado a lado: Firma Taller y Firma Cliente
  const sigColGap = 36;
  const sigColW = (contentW - sigColGap) / 2;
  const sigBoxH = 68;

  const drawSignatureCol = (
    colX: number,
    img: HTMLImageElement | null,
    label: string,
    sublabel: string
  ) => {
    if (img) {
      drawImageContain(ctx, img, colX + 12, sigY + 4, sigColW - 24, sigBoxH - 8);
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `500 18px ${SANS}`;
      ctx.fillText('Sin firma', colX + sigColW / 2, sigY + 38);
    }

    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(colX + 8, sigY + sigBoxH);
    ctx.lineTo(colX + sigColW - 8, sigY + sigBoxH);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#0B2545';
    ctx.font = `800 19px ${SANS}`;
    ctx.fillText(label, colX + sigColW / 2, sigY + sigBoxH + 10);

    if (sublabel) {
      ctx.fillStyle = '#64748B';
      ctx.font = `500 16px ${SANS}`;
      const sub = wrapCanvasText(ctx, sublabel, sigColW - 16, 1)[0];
      if (sub) {
        ctx.fillText(sub, colX + sigColW / 2, sigY + sigBoxH + 33);
      }
    }
  };

  drawSignatureCol(
    contentX,
    firmaTallerImg,
    'Firma Taller',
    taller.responsable || workshopTitle
  );
  drawSignatureCol(
    contentX + sigColW + sigColGap,
    firmaClienteImg,
    'Firma Cliente',
    pago.clienteNombre
  );

  // Recuadro al pie: azul suave si es Liquidación Total, amarillo de corte si es Anticipo/Abono
  drawRoundedRectPath(ctx, contentX, legalY, contentW, legalBoxH, 14);
  if (isLiquidado) {
    ctx.fillStyle = '#EFF6FF';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#93C5FD';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#1E40AF';
    ctx.font = `700 21px ${SANS}`;
    const noteLines = wrapCanvasText(ctx, visualSpec.footerNote, contentW - 44, 2);
    const totalH = noteLines.length * 26;
    const startY = legalY + Math.max(12, Math.round((legalBoxH - totalH) / 2));
    noteLines.forEach((line, idx) => {
      ctx.fillText(line, contentX + contentW / 2, startY + idx * 26);
    });
  } else {
    ctx.fillStyle = '#FEF3C7';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#F59E0B';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#78350F';
    ctx.font = `700 19.5px ${SANS}`;
    const legalLines = wrapCanvasText(ctx, visualSpec.footerNote, contentW - 36, 3);
    const legalTextTotalH = legalLines.length * 25;
    const legalStartY = legalY + Math.max(12, Math.round((legalBoxH - legalTextTotalH) / 2));
    legalLines.forEach((line, idx) => {
      ctx.fillText(line, contentX + 18, legalStartY + idx * 25);
    });
  }

  // Línea discreta en plan gratis (20px, #64748b, centrada al pie)
  if (showFreeBrandingFooter) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748b';
    ctx.font = `600 20px ${SANS}`;
    ctx.fillText(FREE_BRANDING_FOOTER_TEXT, cardX + cardW / 2, legalY + legalBoxH + 12);
  }

  ctx.restore();

  // Trazo de contorno nítido alrededor del ticket completo (incluyendo muescas y zigzag)
  traceTicketCardPath(ctx, cardX, cardY, cardW, cardH, topRadius, notchY, notchR, zigzagH, zigzagToothW);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();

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
