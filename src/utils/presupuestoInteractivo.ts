import {
  COLORES_CONFIG,
  ColorId,
  DEFAULT_VIDRIO_CLARO6_M2,
  getRellenoLabel,
  getRellenoPrecioM2,
  LINEAS_CONFIG,
  VIDRIOS_CONFIG,
  VidrioId,
} from './alumineroLogic';
import {
  ContratoClienteInfo,
  DEFAULT_TALLER,
  formatMXN,
  HojaState,
  TallerConfig,
} from './storageHelpers';
import {
  buildAcabadosConfigFromTaller,
  buildAcabadosSeleccion,
  canPartidaSwitchCorredizaProyeccion,
  ClienteAperturaId,
  getAperturaOriginalLabel,
  getClienteAperturaLabel,
  inferNonSwitchableAperturaLabel,
  normalizeClienteApertura,
  normalizeClienteColor,
  normalizeClienteVidrio,
  PresupuestoAcabadosConfig,
  PresupuestoAcabadosSeleccion,
} from './presupuestoAcabadosLogic';

export type PresupuestoInteractivoStatus = 'enviado' | 'aprobado_cliente' | 'Aprobada';

export interface PresupuestoInteractivoPartida {
  id: string;
  titulo: string;
  detalle: string;
  medidas: string;
  cantidad: number;
  precioUnitario: number;
  totalLinea: number;
  areaM2?: number;
  areaVidrioM2?: number;
  rellenoPrecioBaseM2?: number;
  tarifaLineaBaseM2?: number;
  baseTotalLinea?: number;
  colorInicial?: ColorId;
  vidrioInicial?: VidrioId;
  aperturaInicial?: ClienteAperturaId;
  aperturaOriginal?: string;
  admiteCambioApertura?: boolean;
  lineaId?: string;
  lineaNombre?: string;
}

export interface PresupuestoInteractivoDoc {
  id: string;
  folio: string;
  fechaLabel: string;
  estatus: PresupuestoInteractivoStatus;
  tallerNombre: string;
  tallerResponsable?: string;
  tallerTel: string;
  tallerUbicacion?: string;
  tallerLogoDataUrl?: string;
  clienteNombre: string;
  clienteTel?: string;
  clienteDir?: string;
  partidas: PresupuestoInteractivoPartida[];
  subtotal: number;
  descuentoPct: number;
  descuentoVal: number;
  incluirIva: boolean;
  ivaVal: number;
  total: number;
  anticipoPct: number;
  anticipoSugerido: number;
  vigenciaDias: number;
  tiempoEntrega: string;
  banco?: string;
  titularCuenta?: string;
  clabeTarjeta?: string;
  ownerUid?: string;
  deviceId?: string;
  createdAt: number;
  updatedAt: number;
  aprobadoPorClienteAt?: number | null;
  vistas?: number;
  primeraVista?: number | null;
  ultimaVista?: number | null;
  permitirCambioAcabados?: boolean;
  acabadosConfig?: PresupuestoAcabadosConfig | null;
  acabadosSeleccionados?: PresupuestoAcabadosSeleccion | null;
}

export const PRESUPUESTO_INTERACTIVO_STORAGE_KEY = 'aluminero_presupuestos_interactivos_v1';
export const INTERACTIVE_QUOTE_PUBLIC_ORIGIN = 'https://alumineropro.pages.dev';
export const FALLBACK_APPROVAL_WHATSAPP_DIGITS = '525665310723';

export function sanitizeWhatsappDigits(raw: string | undefined): string {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `52${digits}`;
  return digits;
}

export function splitClientPhoneForWhatsapp(raw: string | undefined): {
  prefix: string;
  localNumber: string;
} {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { prefix: '+52', localNumber: '' };
  }
  const plusMatch = trimmed.match(/^\+(\d{1,4})[\s-]*([\d\s()-]*)$/);
  if (plusMatch) {
    return {
      prefix: `+${plusMatch[1]}`,
      localNumber: plusMatch[2].replace(/\D+/g, ''),
    };
  }
  const digits = trimmed.replace(/\D+/g, '');
  if (!digits) {
    return { prefix: '+52', localNumber: '' };
  }
  if (digits.length === 12 && digits.startsWith('52')) {
    return { prefix: '+52', localNumber: digits.slice(2) };
  }
  return { prefix: '+52', localNumber: digits };
}

export function buildWhatsappPhoneDigits(params: {
  prefix?: string;
  phone?: string;
}): string {
  const rawPhone = String(params.phone ?? '').trim();
  if (!rawPhone) return '';
  if (rawPhone.startsWith('+')) {
    return rawPhone.replace(/\D+/g, '');
  }
  const phoneDigits = rawPhone.replace(/\D+/g, '');
  if (!phoneDigits) return '';
  const prefixDigits =
    params.prefix === undefined
      ? '52'
      : String(params.prefix).replace(/\D+/g, '');
  if (!prefixDigits) return phoneDigits;
  if (phoneDigits.length > 10 && phoneDigits.startsWith(prefixDigits)) {
    return phoneDigits;
  }
  return `${prefixDigits}${phoneDigits}`;
}

export function cleanFolioTag(folio: string): string {
  return String(folio || '')
    .trim()
    .replace(/^#+/, '') || '001';
}

export function formatClabeDisplay(raw: string | undefined): string {
  const clean = String(raw || '').replace(/\s+/g, '').trim();
  if (!clean) return '';
  if (/^\d{18}$/.test(clean)) {
    return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6, 17)} ${clean.slice(17)}`;
  }
  if (/^\d{16}$/.test(clean)) {
    return `${clean.slice(0, 4)} ${clean.slice(4, 8)} ${clean.slice(8, 12)} ${clean.slice(12)}`;
  }
  return clean;
}

export function normalizeClabeRawForCopy(raw: string | undefined): string {
  return String(raw || '').replace(/\s+/g, '').trim();
}

export function computeAnticipoSugerido(total: number, anticipoPct = 50): {
  anticipoPct: number;
  anticipoSugerido: number;
} {
  const safeTotal = Number.isFinite(total) && total > 0 ? total : 0;
  const pct = Number.isFinite(anticipoPct)
    ? Math.max(0, Math.min(100, Math.round(anticipoPct)))
    : 50;
  const amount = Math.round(safeTotal * (pct / 100) * 100) / 100;
  return { anticipoPct: pct, anticipoSugerido: amount };
}

function randomHexChars(length: number): string {
  const alphabet = '0123456789ABCDEF';
  let out = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint8Array(length);
      crypto.getRandomValues(buf);
      for (let i = 0; i < length; i++) {
        out += alphabet[buf[i] % alphabet.length];
      }
      return out;
    }
  } catch {
    // fallback to Math.random
  }
  for (let i = 0; i < length; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function generatePresupuestoInteractivoId(_folio?: string): string {
  // Clean short code (e.g. COT-8A4F2B) for short WhatsApp links `/?cot=COT-8A4F2B`
  return `COT-${randomHexChars(6)}`;
}

export function buildPresupuestoInteractivoFromHoja(params: {
  hoja: HojaState;
  taller: TallerConfig;
  contratoCliente?: Partial<ContratoClienteInfo>;
  folio: string;
  id?: string;
  ownerUid?: string;
  deviceId?: string;
  permitirCambioAcabados?: boolean;
  now?: number;
}): PresupuestoInteractivoDoc {
  const { hoja, taller, contratoCliente } = params;
  const now = params.now ?? Date.now();
  const partidasSafe = Array.isArray(hoja?.partidas) ? hoja.partidas : [];
  const permitirCambioAcabados = Boolean(params.permitirCambioAcabados);

  const partidas: PresupuestoInteractivoPartida[] = partidasSafe.slice(0, 60).map((p, idx) => {
    const lineaNombre = LINEAS_CONFIG[p.linea]?.nombre || String(p.linea || 'Aluminio');
    const colorInicial = normalizeClienteColor(p.color);
    const vidrioInicial = normalizeClienteVidrio(p.vidrio);
    const aperturaOriginal = String(p.apertura || 'corrediza').trim().toLowerCase();
    const aperturaInicial = normalizeClienteApertura(p.apertura);
    const titulo = String(
      p.etiqueta || p.area || (p as { ref?: string }).ref || `Pieza ${idx + 1}`
    )
      .trim()
      .slice(0, 120);
    const admiteCambioApertura = canPartidaSwitchCorredizaProyeccion({
      aperturaOriginal,
      lineaId: p.linea,
      categoria: p.categoria || LINEAS_CONFIG[p.linea]?.categoria,
      lineaNombre,
      titulo,
    });
    const colorCfg = COLORES_CONFIG[p.color];
    const colorLabel = colorCfg?.corto || colorCfg?.nombre || String(p.color || '');
    const rellenoLabel = p.relleno
      ? getRellenoLabel(p.relleno)
      : VIDRIOS_CONFIG[p.vidrio]?.nombre || '';
    const originalFixedOrAbatLabel = !admiteCambioApertura
      ? getAperturaOriginalLabel(aperturaOriginal)
      : '';
    const detalleParts = [lineaNombre, colorLabel, rellenoLabel];
    if (
      originalFixedOrAbatLabel &&
      originalFixedOrAbatLabel !== 'Corrediza' &&
      originalFixedOrAbatLabel !== 'Proyección'
    ) {
      detalleParts.push(originalFixedOrAbatLabel);
    }
    const qty = Math.max(1, Math.round(Number(p.cantidad) || 1));
    const totalLinea = Math.round((Number(p.totalLinea) || 0) * 100) / 100;
    const precioUnitario = Math.round((totalLinea / qty) * 100) / 100;
    const ancho = Number(p.anchoCm) || 0;
    const alto = Number(p.altoCm) || 0;
    const rawAreaM2 = ancho > 0 && alto > 0 ? (ancho * alto) / 10000 : 1;
    const areaM2 = Math.round(Math.max(p.cobrarMinM2 ? 1 : 0.1, rawAreaM2) * 1000) / 1000;
    const totalGlassAreaFromDespiece = Array.isArray(p.despiece?.vidrios)
      ? p.despiece.vidrios.reduce((acc, v) => acc + Math.max(0, Number(v.areaM2) || 0), 0)
      : 0;
    const areaVidrioM2 =
      totalGlassAreaFromDespiece > 0
        ? Math.round((totalGlassAreaFromDespiece / qty) * 1000) / 1000
        : areaM2;
    const rellenoPrecioBaseM2 = p.relleno
      ? getRellenoPrecioM2(p.relleno, taller.rellenoPreciosM2, vidrioInicial)
      : undefined;
    const tarifaLineaBaseM2 =
      typeof p.precioInput === 'number' && Number.isFinite(p.precioInput) && p.precioInput > 0
        ? Math.round(p.precioInput * 100) / 100
        : typeof taller.tarifasBase?.[p.linea] === 'number' &&
            Number.isFinite(taller.tarifasBase[p.linea]) &&
            (taller.tarifasBase[p.linea] as number) > 0
          ? Math.round((taller.tarifasBase[p.linea] as number) * 100) / 100
          : LINEAS_CONFIG[p.linea]?.tarifaBaseDefault;

    return {
      id: String(p.id || `item-${idx + 1}`).slice(0, 64),
      titulo,
      detalle: detalleParts.filter(Boolean).join(' · ').slice(0, 180),
      medidas: ancho > 0 && alto > 0 ? `${ancho} × ${alto} cm` : 'Según plano',
      cantidad: qty,
      precioUnitario,
      totalLinea,
      areaM2,
      areaVidrioM2,
      ...(typeof rellenoPrecioBaseM2 === 'number' ? { rellenoPrecioBaseM2 } : {}),
      ...(typeof tarifaLineaBaseM2 === 'number' && Number.isFinite(tarifaLineaBaseM2) && tarifaLineaBaseM2 > 0
        ? { tarifaLineaBaseM2 }
        : {}),
      baseTotalLinea: totalLinea,
      colorInicial,
      vidrioInicial,
      aperturaInicial,
      aperturaOriginal: aperturaOriginal.slice(0, 40),
      admiteCambioApertura,
      lineaId: String(p.linea || '').slice(0, 40),
      lineaNombre: lineaNombre.slice(0, 80),
    };
  });

  const firstPartida = partidas[0];
  const firstSwitchablePartida = partidas.find((p) => p.admiteCambioApertura !== false) || firstPartida;
  const acabadosConfig = buildAcabadosConfigFromTaller({
    taller,
    colorBase: firstPartida?.colorInicial ?? 'natural',
    vidrioBase: firstPartida?.vidrioInicial ?? 'claro6',
    aperturaBase: firstSwitchablePartida?.aperturaInicial ?? 'corrediza',
  });

  const subtotal = Math.round(partidas.reduce((acc, item) => acc + item.totalLinea, 0) * 100) / 100;
  const descuentoPct = Math.max(0, Math.min(80, Number(hoja?.descuentoPct) || 0));
  const descuentoVal = Math.round(subtotal * (descuentoPct / 100) * 100) / 100;
  const base = Math.max(0, subtotal - descuentoVal);
  const incluirIva = Boolean(hoja?.incluirIva);
  const ivaVal = incluirIva ? Math.round(base * 0.16 * 100) / 100 : 0;
  const total = Math.round((base + ivaVal) * 100) / 100;

  const rawAnticipoPct =
    hoja?.anticipoPct ?? contratoCliente?.anticipoPct ?? 50;
  const { anticipoPct, anticipoSugerido } = computeAnticipoSugerido(total, rawAnticipoPct);

  const vigenciaDias = Math.max(1, Math.min(90, Math.round(Number(hoja?.vigenciaDias ?? contratoCliente?.vigenciaDias ?? 15))));
  const tiempoEntrega = String(hoja?.tiempoEntrega || '5 a 7 días hábiles').trim().slice(0, 80);

  const d = new Date(now);
  const fechaLabel = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const cleanFolio = cleanFolioTag(params.folio);

  const logoRaw = String(taller?.logoDataUrl || '').trim();
  const safeLogo = logoRaw.length <= 180000 ? logoRaw : '';

  return {
    id: params.id || generatePresupuestoInteractivoId(cleanFolio),
    folio: cleanFolio,
    fechaLabel,
    estatus: 'enviado',
    tallerNombre: String(taller?.nombre || 'Taller de Aluminio y Vidrio').trim().slice(0, 120),
    tallerResponsable: String(taller?.responsable || '').trim().slice(0, 120) || undefined,
    tallerTel: String(taller?.tel || '').trim().slice(0, 40),
    tallerUbicacion: String(taller?.ubicacion || '').trim().slice(0, 180) || undefined,
    tallerLogoDataUrl: safeLogo || undefined,
    clienteNombre: String(hoja?.proyecto || contratoCliente?.nombre || 'Cliente General').trim().slice(0, 140),
    clienteTel: String(hoja?.clienteTel || contratoCliente?.telefono || '').trim().slice(0, 40) || undefined,
    clienteDir: String(hoja?.clienteDir || contratoCliente?.direccion || '').trim().slice(0, 200) || undefined,
    partidas,
    subtotal,
    descuentoPct,
    descuentoVal,
    incluirIva,
    ivaVal,
    total,
    anticipoPct,
    anticipoSugerido,
    vigenciaDias,
    tiempoEntrega,
    banco: String(taller?.banco || '').trim().slice(0, 80) || undefined,
    titularCuenta: String(taller?.titularCuenta || '').trim().slice(0, 140) || undefined,
    clabeTarjeta: String(taller?.clabeTarjeta || '').trim().slice(0, 32) || undefined,
    ownerUid: params.ownerUid ? String(params.ownerUid).slice(0, 128) : undefined,
    deviceId: params.deviceId ? String(params.deviceId).slice(0, 64) : undefined,
    createdAt: now,
    updatedAt: now,
    aprobadoPorClienteAt: null,
    vistas: 0,
    primeraVista: null,
    ultimaVista: null,
    permitirCambioAcabados,
    acabadosConfig,
    acabadosSeleccionados: null,
  };
}

export function recalculatePresupuestoWithAcabados(
  doc: PresupuestoInteractivoDoc,
  selection: {
    color: ColorId;
    vidrio: VidrioId;
    apertura: ClienteAperturaId;
  }
): PresupuestoInteractivoDoc {
  const cfg =
    doc.acabadosConfig ||
    buildAcabadosConfigFromTaller({
      taller: DEFAULT_TALLER,
      colorBase: doc.partidas?.[0]?.colorInicial ?? 'natural',
      vidrioBase: doc.partidas?.[0]?.vidrioInicial ?? 'claro6',
      aperturaBase: doc.partidas?.[0]?.aperturaInicial ?? 'corrediza',
    });

  const selColor = normalizeClienteColor(selection.color);
  const selVidrio = normalizeClienteVidrio(selection.vidrio);
  const selApertura = normalizeClienteApertura(selection.apertura);

  const colorLabel = COLORES_CONFIG[selColor]?.corto || selColor;
  const vidrioLabel = VIDRIOS_CONFIG[selVidrio]?.nombre || selVidrio;
  const aperturaLabel = getClienteAperturaLabel(selApertura);

  const nextPartidas: PresupuestoInteractivoPartida[] = (doc.partidas || []).map((item) => {
    const qty = Math.max(1, Math.round(Number(item.cantidad) || 1));
    const baseTotal =
      typeof item.baseTotalLinea === 'number' && Number.isFinite(item.baseTotalLinea)
        ? item.baseTotalLinea
        : Number(item.totalLinea) || 0;
    const areaM2 =
      typeof item.areaM2 === 'number' && Number.isFinite(item.areaM2) && item.areaM2 > 0
        ? item.areaM2
        : 1;
    const glassAreaM2 =
      typeof item.areaVidrioM2 === 'number' && Number.isFinite(item.areaVidrioM2) && item.areaVidrioM2 > 0
        ? item.areaVidrioM2
        : areaM2;
    const baseColor = normalizeClienteColor(item.colorInicial ?? cfg.colorBase);
    const baseVidrio = normalizeClienteVidrio(item.vidrioInicial ?? cfg.vidrioBase);
    const baseApertura = normalizeClienteApertura(item.aperturaInicial ?? cfg.aperturaBase);

    const canSwitchApertura = canPartidaSwitchCorredizaProyeccion(item);

    const lineRateFromCfg =
      item.lineaId && typeof cfg.tarifasBase?.[item.lineaId] === 'number' && cfg.tarifasBase[item.lineaId] > 0
        ? cfg.tarifasBase[item.lineaId]
        : undefined;
    const resolvedLineRateM2 =
      typeof item.tarifaLineaBaseM2 === 'number' &&
      Number.isFinite(item.tarifaLineaBaseM2) &&
      item.tarifaLineaBaseM2 > 0
        ? item.tarifaLineaBaseM2
        : lineRateFromCfg;

    const usePerLinePct =
      cfg.coloresExtraPorPct !== false &&
      Boolean(cfg.coloresAjustePct) &&
      typeof resolvedLineRateM2 === 'number' &&
      resolvedLineRateM2 > 0;

    let deltaColor = 0;
    if (usePerLinePct && cfg.coloresAjustePct) {
      const claro6Base =
        typeof cfg.vidriosPrecioM2?.claro6 === 'number' && Number.isFinite(cfg.vidriosPrecioM2.claro6)
          ? cfg.vidriosPrecioM2.claro6
          : DEFAULT_VIDRIO_CLARO6_M2;
      const esMosq = item.lineaId === 'mosq-fijo' || item.lineaId === 'mosq-corredizo';
      const perfilBaseM2 = Math.max(0, resolvedLineRateM2 - (esMosq ? 0 : claro6Base));
      const selPct = Number(cfg.coloresAjustePct[selColor] ?? 0);
      const basePct = Number(cfg.coloresAjustePct[baseColor] ?? 0);
      const selExtraM2 = Math.round(perfilBaseM2 * (selPct / 100) * 100) / 100;
      const baseExtraM2 = Math.round(perfilBaseM2 * (basePct / 100) * 100) / 100;
      deltaColor = (selExtraM2 - baseExtraM2) * areaM2 * qty;
    } else {
      deltaColor =
        ((cfg.coloresExtraM2[selColor] ?? 0) - (cfg.coloresExtraM2[baseColor] ?? 0)) * areaM2 * qty;
    }
    const baseVidrioPrecioM2 =
      typeof item.rellenoPrecioBaseM2 === 'number' &&
      Number.isFinite(item.rellenoPrecioBaseM2) &&
      item.rellenoPrecioBaseM2 >= 0
        ? item.rellenoPrecioBaseM2
        : (cfg.vidriosPrecioM2[baseVidrio] ?? 0);
    const selVidrioPrecioM2 =
      selVidrio === baseVidrio ? baseVidrioPrecioM2 : (cfg.vidriosPrecioM2[selVidrio] ?? 0);
    // Diferencial de vidrio sumado estrictamente por m² de cristal, nunca multiplicando toda la partida
    const deltaVidrio = (selVidrioPrecioM2 - baseVidrioPrecioM2) * glassAreaM2 * qty;
    const deltaApertura = canSwitchApertura
      ? ((cfg.aperturaDeltaUnidad[selApertura] ?? 0) -
          (cfg.aperturaDeltaUnidad[baseApertura] ?? 0)) *
        qty
      : 0;

    const totalLinea = Math.max(
      0,
      Math.round((baseTotal + deltaColor + deltaVidrio + deltaApertura) * 100) / 100
    );
    const precioUnitario = Math.round((totalLinea / qty) * 100) / 100;
    const lineaPrefix =
      item.lineaNombre || (item.detalle ? item.detalle.split(' · ')[0] : 'Aluminio');
    const itemAperturaLabel = canSwitchApertura
      ? aperturaLabel
      : inferNonSwitchableAperturaLabel(item);

    return {
      ...item,
      baseTotalLinea: baseTotal,
      detalle: [lineaPrefix, colorLabel, vidrioLabel, itemAperturaLabel]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 180),
      precioUnitario,
      totalLinea,
    };
  });

  const subtotal =
    Math.round(nextPartidas.reduce((acc, item) => acc + item.totalLinea, 0) * 100) / 100;
  const descuentoPct = Math.max(0, Math.min(80, Number(doc.descuentoPct) || 0));
  const descuentoVal = Math.round(subtotal * (descuentoPct / 100) * 100) / 100;
  const base = Math.max(0, subtotal - descuentoVal);
  const incluirIva = Boolean(doc.incluirIva);
  const ivaVal = incluirIva ? Math.round(base * 0.16 * 100) / 100 : 0;
  const total = Math.round((base + ivaVal) * 100) / 100;
  const { anticipoSugerido } = computeAnticipoSugerido(total, doc.anticipoPct);

  return {
    ...doc,
    partidas: nextPartidas,
    subtotal,
    descuentoVal,
    ivaVal,
    total,
    anticipoSugerido,
    acabadosSeleccionados: buildAcabadosSeleccion({
      color: selColor,
      vidrio: selVidrio,
      apertura: selApertura,
    }),
  };
}

export function hasTallerBankData(
  taller?: { banco?: string; titularCuenta?: string; clabeTarjeta?: string } | null
): boolean {
  if (!taller) return false;
  return Boolean(
    String(taller.banco || '').trim() ||
      String(taller.titularCuenta || '').trim() ||
      String(taller.clabeTarjeta || '').trim()
  );
}

export function buildApprovalWhatsappMessage(
  folio: string,
  total: number,
  acabados?: PresupuestoAcabadosSeleccion | null
): string {
  const cleanFolio = cleanFolioTag(folio);
  const totalFormatted = formatMXN(Number.isFinite(total) ? total : 0);
  const acabadosSuffix = acabados
    ? ` (Acabados elegidos: Perfil ${acabados.colorLabel}, ${acabados.vidrioLabel}, Apertura ${acabados.aperturaLabel})`
    : '';
  return `¡Hola! Ya revisé y apruebo la cotización Folio #${cleanFolio} por ${totalFormatted}${acabadosSuffix}. Te envío mi comprobante de anticipo.`;
}

export function buildApprovalWhatsappUrl(params: {
  folio: string;
  total: number;
  tallerTel?: string;
  acabadosSeleccionados?: PresupuestoAcabadosSeleccion | null;
}): string {
  const message = buildApprovalWhatsappMessage(
    params.folio,
    params.total,
    params.acabadosSeleccionados
  );
  const digits = sanitizeWhatsappDigits(params.tallerTel) || FALLBACK_APPROVAL_WHATSAPP_DIGITS;
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${digits}?text=${encoded}`;
}

export function buildQuestionWhatsappMessage(folio: string, tallerNombre?: string): string {
  const cleanFolio = cleanFolioTag(folio);
  const prefix = tallerNombre ? `¡Hola ${tallerNombre}! ` : '¡Hola! ';
  return `${prefix}Tengo una duda sobre el presupuesto Folio #${cleanFolio}. ¿Me podrías apoyar?`;
}

export function buildQuestionWhatsappUrl(params: {
  folio: string;
  tallerNombre?: string;
  tallerTel?: string;
}): string {
  const message = buildQuestionWhatsappMessage(params.folio, params.tallerNombre);
  const digits = sanitizeWhatsappDigits(params.tallerTel);
  const encoded = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function normalizeWhatsappClientGreeting(nombreCliente?: string | null): string {
  const trimmed = String(nombreCliente || '').trim();
  if (
    !trimmed ||
    trimmed.toLowerCase() === 'cliente general' ||
    trimmed.toLowerCase() === 'cliente por confirmar'
  ) {
    return '¡Hola! 👋';
  }
  return `¡Hola ${trimmed}! 👋`;
}

export function buildInteractiveQuoteWhatsappMessage(params: {
  nombreCliente?: string | null;
  folio: string;
  nombreTaller?: string | null;
  urlPresupuestoInteractivo: string;
}): string {
  const greeting = normalizeWhatsappClientGreeting(params.nombreCliente);
  const cleanFolio = cleanFolioTag(params.folio);
  const taller = String(params.nombreTaller || '').trim() || 'nuestro taller';
  return [
    greeting,
    `Te comparto tu presupuesto interactivo *Folio #${cleanFolio}* de *${taller}*.`,
    'Dale clic al enlace para ver el detalle, copiar los datos de anticipo y aprobarlo en 1 toque 👇',
    params.urlPresupuestoInteractivo,
  ].join('\n');
}

export function buildFormalPdfQuoteWhatsappMessage(params: {
  nombreCliente?: string | null;
  folio: string;
  nombreTaller?: string | null;
}): string {
  const greeting = normalizeWhatsappClientGreeting(params.nombreCliente);
  const cleanFolio = cleanFolioTag(params.folio);
  const taller = String(params.nombreTaller || '').trim() || 'nuestro taller';
  return [
    greeting,
    `Te envío tu cotización formal en PDF (*Folio #${cleanFolio}*) de *${taller}*.`,
    'Quedo atento a tus comentarios o confirmación para agendar fabricación.',
  ].join('\n');
}

export function buildFormalPdfQuoteWhatsappUrl(params: {
  nombreCliente?: string | null;
  folio: string;
  nombreTaller?: string | null;
  telefono?: string | null;
}): string {
  const message = buildFormalPdfQuoteWhatsappMessage({
    nombreCliente: params.nombreCliente,
    folio: params.folio,
    nombreTaller: params.nombreTaller,
  });
  const digits = sanitizeWhatsappDigits(params.telefono || undefined);
  const encoded = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildSendInteractiveQuoteToClientWhatsappUrl(params: {
  doc: PresupuestoInteractivoDoc;
  shareUrl: string;
  recipientPhone?: string;
  countryPrefix?: string;
}): string {
  const { doc, shareUrl } = params;
  const digits =
    params.recipientPhone !== undefined
      ? buildWhatsappPhoneDigits({
          prefix: params.countryPrefix,
          phone: params.recipientPhone,
        })
      : sanitizeWhatsappDigits(doc.clienteTel);
  const message = buildInteractiveQuoteWhatsappMessage({
    nombreCliente: doc.clienteNombre,
    folio: doc.folio,
    nombreTaller: doc.tallerNombre,
    urlPresupuestoInteractivo: shareUrl,
  });
  const encoded = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(token: string): string {
  const padded = token.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const b64 = padded + '='.repeat(padLen);
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(b64, 'base64').toString('utf8');
}

export function encodePresupuestoCompactToken(doc: PresupuestoInteractivoDoc): string {
  // Exclude heavy base64 logo from URL query token so links remain short & WhatsApp-friendly
  const compact = {
    i: doc.id,
    f: doc.folio,
    d: doc.fechaLabel,
    e: doc.estatus === 'aprobado_cliente' || doc.estatus === 'Aprobada' ? 1 : 0,
    tn: doc.tallerNombre,
    tr: doc.tallerResponsable || '',
    tt: doc.tallerTel,
    tu: doc.tallerUbicacion || '',
    cn: doc.clienteNombre,
    ct: doc.clienteTel || '',
    cd: doc.clienteDir || '',
    p: doc.partidas.slice(0, 25).map((item) => [
      item.titulo,
      item.detalle,
      item.medidas,
      item.cantidad,
      item.totalLinea,
    ]),
    sb: doc.subtotal,
    dp: doc.descuentoPct,
    dv: doc.descuentoVal,
    iv: doc.incluirIva ? 1 : 0,
    ia: doc.ivaVal,
    to: doc.total,
    ap: doc.anticipoPct,
    as: doc.anticipoSugerido,
    vg: doc.vigenciaDias,
    te: doc.tiempoEntrega,
    bk: doc.banco || '',
    ti: doc.titularCuenta || '',
    cl: doc.clabeTarjeta || '',
    ca: doc.createdAt,
    aa: doc.aprobadoPorClienteAt || 0,
  };
  return toBase64Url(JSON.stringify(compact));
}

export function decodePresupuestoCompactToken(token: string): PresupuestoInteractivoDoc | null {
  try {
    if (!token || token.length > 12000) return null;
    const jsonStr = fromBase64Url(token.trim());
    const raw = JSON.parse(jsonStr) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object' || typeof raw.f !== 'string') return null;
    const rawPartidas = Array.isArray(raw.p) ? raw.p : [];
    const partidas: PresupuestoInteractivoPartida[] = rawPartidas
      .filter((row): row is unknown[] => Array.isArray(row))
      .slice(0, 60)
      .map((row, idx) => {
        const qty = Math.max(1, Math.round(Number(row[3]) || 1));
        const totalLinea = Number(row[4]) || 0;
        return {
          id: `item-${idx + 1}`,
          titulo: String(row[0] || `Pieza ${idx + 1}`).slice(0, 120),
          detalle: String(row[1] || '').slice(0, 180),
          medidas: String(row[2] || '').slice(0, 60),
          cantidad: qty,
          precioUnitario: Math.round((totalLinea / qty) * 100) / 100,
          totalLinea,
        };
      });
    const createdAt = Number(raw.ca) || Date.now();
    return {
      id: String(raw.i || generatePresupuestoInteractivoId(String(raw.f))).slice(0, 128),
      folio: cleanFolioTag(String(raw.f)),
      fechaLabel: String(raw.d || new Date(createdAt).toLocaleDateString('es-MX')).slice(0, 32),
      estatus: raw.e === 1 ? 'aprobado_cliente' : 'enviado',
      tallerNombre: String(raw.tn || 'Taller de Aluminio y Vidrio').slice(0, 120),
      tallerResponsable: String(raw.tr || '').slice(0, 120) || undefined,
      tallerTel: String(raw.tt || '').slice(0, 40),
      tallerUbicacion: String(raw.tu || '').slice(0, 180) || undefined,
      clienteNombre: String(raw.cn || 'Cliente General').slice(0, 140),
      clienteTel: String(raw.ct || '').slice(0, 40) || undefined,
      clienteDir: String(raw.cd || '').slice(0, 200) || undefined,
      partidas,
      subtotal: Number(raw.sb) || 0,
      descuentoPct: Number(raw.dp) || 0,
      descuentoVal: Number(raw.dv) || 0,
      incluirIva: raw.iv === 1,
      ivaVal: Number(raw.ia) || 0,
      total: Number(raw.to) || 0,
      anticipoPct: Number(raw.ap) || 50,
      anticipoSugerido: Number(raw.as) || 0,
      vigenciaDias: Number(raw.vg) || 15,
      tiempoEntrega: String(raw.te || '5 a 7 días hábiles').slice(0, 80),
      banco: String(raw.bk || '').slice(0, 80) || undefined,
      titularCuenta: String(raw.ti || '').slice(0, 140) || undefined,
      clabeTarjeta: String(raw.cl || '').slice(0, 32) || undefined,
      createdAt,
      updatedAt: createdAt,
      aprobadoPorClienteAt: Number(raw.aa) || null,
    };
  } catch {
    return null;
  }
}

export function buildInteractiveQuoteShareUrl(params: {
  doc: PresupuestoInteractivoDoc;
  origin?: string;
  publishedInCloud?: boolean;
}): string {
  const baseOrigin = params.origin || INTERACTIVE_QUOTE_PUBLIC_ORIGIN;
  const cleanOrigin = baseOrigin.replace(/\/+$/, '');
  return `${cleanOrigin}/?cot=${encodeURIComponent(params.doc.id)}`;
}

export function parseInteractiveQuoteFromSearch(search: string): {
  id: string | null;
  fallbackDoc: PresupuestoInteractivoDoc | null;
} {
  try {
    const qs = new URLSearchParams(search || '');
    const id = qs.get('cot')?.trim() || qs.get('presupuesto')?.trim() || null;
    const token = qs.get('p')?.trim() || null;
    const fallbackDoc = token ? decodePresupuestoCompactToken(token) : null;
    return {
      id: id || fallbackDoc?.id || null,
      fallbackDoc,
    };
  } catch {
    return { id: null, fallbackDoc: null };
  }
}

export function loadLocalPresupuestosInteractivos(
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): Record<string, PresupuestoInteractivoDoc> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(PRESUPUESTO_INTERACTIVO_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, PresupuestoInteractivoDoc>)
      : {};
  } catch {
    return {};
  }
}

export function saveLocalPresupuestoInteractivo(
  doc: PresupuestoInteractivoDoc,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): PresupuestoInteractivoDoc {
  if (!storage) return doc;
  try {
    const map = loadLocalPresupuestosInteractivos(storage);
    const nextMap: Record<string, PresupuestoInteractivoDoc> = {
      ...map,
      [doc.id]: doc,
    };
    // Keep at most 40 latest interactive quotes locally
    const entries = Object.values(nextMap)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 40);
    const trimmed: Record<string, PresupuestoInteractivoDoc> = {};
    for (const item of entries) {
      trimmed[item.id] = item;
    }
    storage.setItem(PRESUPUESTO_INTERACTIVO_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
  return doc;
}

export function markLocalPresupuestoInteractivoApproved(
  docId: string,
  approvedAt = Date.now(),
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): PresupuestoInteractivoDoc | null {
  if (!storage) return null;
  const map = loadLocalPresupuestosInteractivos(storage);
  const existing = map[docId];
  if (!existing) return null;
  const updated: PresupuestoInteractivoDoc = {
    ...existing,
    estatus: 'aprobado_cliente',
    aprobadoPorClienteAt: approvedAt,
    updatedAt: approvedAt,
  };
  saveLocalPresupuestoInteractivo(updated, storage);
  return updated;
}

export function deleteLocalPresupuestoInteractivo(
  docId: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): boolean {
  if (!storage || !docId) return false;
  try {
    const map = loadLocalPresupuestosInteractivos(storage);
    if (!(docId in map)) return false;
    const nextMap = { ...map };
    delete nextMap[docId];
    storage.setItem(PRESUPUESTO_INTERACTIVO_STORAGE_KEY, JSON.stringify(nextMap));
    return true;
  } catch {
    return false;
  }
}
