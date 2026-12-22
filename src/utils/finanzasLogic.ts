import { calcularCotizacion, round2 } from './alumineroLogic';
import {
  CotizacionGuardada,
  DEFAULT_HOJA_CONDITIONS,
  DEFAULT_TALLER,
  formatMXN,
  KEYS,
  safeJsonParse,
  TallerConfig,
} from './storageHelpers';

export type FinanzasPeriodo = 'este_mes' | 'mes_anterior' | 'todo';

export type TipoComprobantePago = 'anticipo' | 'abono' | 'liquidacion';

export type MetodoPagoId = 'efectivo' | 'transferencia' | 'deposito' | 'tarjeta';

export type CategoriaGastoTaller =
  | 'material_consumibles'
  | 'flete_gasolina'
  | 'mano_obra_chalan'
  | 'herramienta_otros';

export const FINANZAS_UPDATED_EVENT = 'aluminero:finanzas-updated';

export const MANDATORY_TICKET_FOOTER_NOTE =
  'En trabajos sobre medida, una vez iniciado el corte de material no hay cancelación ni devolución de anticipo.';

export const TIPO_COMPROBANTE_LABELS: Record<TipoComprobantePago, string> = {
  anticipo: 'Ticket de Anticipo',
  abono: 'Ticket de Abono Intermedio',
  liquidacion: 'Recibo de Liquidación Total (100% Pagado)',
};

export const METODO_PAGO_LABELS: Record<MetodoPagoId, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  deposito: 'Depósito',
  tarjeta: 'Tarjeta',
};

export const CATEGORIA_GASTO_LABELS: Record<CategoriaGastoTaller, string> = {
  material_consumibles: 'Material extra / Consumibles',
  flete_gasolina: 'Flete / Gasolina',
  mano_obra_chalan: 'Mano de obra / Chalán',
  herramienta_otros: 'Herramienta / Otros',
};

export const QUICK_GASTO_PRESETS: Array<{
  label: string;
  concepto: string;
  categoria: CategoriaGastoTaller;
}> = [
  { label: 'Silicón y pijas', concepto: 'Silicón y pijas', categoria: 'material_consumibles' },
  { label: 'Flete entrega', concepto: 'Flete entrega', categoria: 'flete_gasolina' },
  { label: 'Gasolina', concepto: 'Gasolina', categoria: 'flete_gasolina' },
  { label: 'Pago chalán', concepto: 'Pago chalán / ayudante', categoria: 'mano_obra_chalan' },
  { label: 'Discos / brocas', concepto: 'Discos de corte y brocas', categoria: 'herramienta_otros' },
];

export interface PagoProyectoRecord {
  id: string;
  folio: string;
  cotizacionId: string;
  cotizacionFolio: string;
  clienteNombre: string;
  clienteTelefono?: string;
  clienteDireccion?: string;
  proyectoConcepto: string;
  tipo: TipoComprobantePago;
  metodoPago: MetodoPagoId;
  monto: number;
  totalProyectoSnapshot: number;
  pagadoPrevioSnapshot: number;
  pagadoAcumuladoSnapshot: number;
  saldoPendienteSnapshot: number;
  fecha: string; // YYYY-MM-DD
  fechaHoraIso: string;
  fechaEntregaEstimada?: string;
  notas?: string;
  firmaTallerDataUrl?: string;
  firmaClienteDataUrl?: string;
  createdAt: number;
}

export interface GastoTallerRecord {
  id: string;
  concepto: string;
  categoria: CategoriaGastoTaller;
  monto: number;
  fecha: string; // YYYY-MM-DD
  cotizacionId?: string;
  cotizacionFolio?: string;
  clienteNombre?: string;
  notas?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectMaterialBreakdown {
  costoAluminio: number;
  costoVidrio: number;
  costoHerrajes: number;
  costoMaterialTotal: number;
  esEstimado: boolean;
}

export interface ProyectoFinanzasRow {
  cotizacionId: string;
  folio: string;
  cliente: string;
  telefono?: string;
  direccion?: string;
  estado: CotizacionGuardada['estado'];
  fecha: string;
  totalCotizado: number;
  pagadoHastaHoy: number;
  pagadoEnPeriodo: number;
  materialProtegido: number;
  materialComprometidoDeCobrado: number;
  materialBreakdown: ProjectMaterialBreakdown;
  gastosAsociados: number;
  gastosAsociadosEnPeriodo: number;
  gananciaNetaEsperada: number;
  gananciaDisponibleEnCaja: number;
  gananciaPorCobrar: number;
  saldoPendiente: number;
  liquidado: boolean;
  pagosCount: number;
  ultimoPagoFecha?: string;
  cotizacion: CotizacionGuardada;
}

export interface FinanzasResumen {
  periodo: FinanzasPeriodo;
  totalCobrado: number;
  pagosEnPeriodoCount: number;
  destinadoAMaterial: number;
  anticipoComprometidoMaterial: number;
  materialPendientePorCubrir: number;
  desgloseMaterial: {
    aluminio: number;
    vidrio: number;
    herrajes: number;
  };
  gastosExtra: number;
  gastosEnPeriodoCount: number;
  gastosVinculados: number;
  gastosGenerales: number;
  gananciaLibreReal: number;
  gananciaDisponibleCaja: number;
  gananciaPorCobrar: number;
  totalSaldosPendientes: number;
  proyectosLiquidadosCount: number;
  proyectosActivosCount: number;
  proyectos: ProyectoFinanzasRow[];
  pagosEnPeriodo: PagoProyectoRecord[];
  gastosEnPeriodo: GastoTallerRecord[];
}

function getDefaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

export function formatLocalDateYmd(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateTimeEsMx(isoOrMs: string | number | Date): string {
  const d = isoOrMs instanceof Date ? isoOrMs : new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function formatDateEsMxShort(ymd: string | undefined): string {
  if (!ymd) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd.trim());
  if (!m) return ymd;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function sanitizeMoneyValue(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return round2(n);
}

export function parseReciboFolioNumber(folio: string): number {
  const m = /REC-(\d+)/i.exec(String(folio || '').trim());
  if (!m) return 0;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function formatReciboFolio(seq: number): string {
  const safeSeq = Math.max(1, Math.floor(Number(seq) || 1));
  return `REC-${String(safeSeq).padStart(3, '0')}`;
}

export function peekNextReciboFolio(
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage(),
  existingPagos?: PagoProyectoRecord[]
): string {
  let storedSeq = 0;
  if (storage) {
    try {
      const raw = storage.getItem(KEYS.FINANZAS_RECIBO_SEQ);
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0) storedSeq = Math.floor(parsed);
    } catch {
      // ignore
    }
  }
  const pagos = existingPagos ?? loadPagosTaller(storage);
  let maxFromPagos = 0;
  for (const p of pagos) {
    const num = parseReciboFolioNumber(p.folio);
    if (num > maxFromPagos) maxFromPagos = num;
  }
  return formatReciboFolio(Math.max(storedSeq, maxFromPagos) + 1);
}

export function issueNextReciboFolio(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = getDefaultStorage(),
  existingPagos?: PagoProyectoRecord[]
): string {
  const nextFolio = peekNextReciboFolio(storage, existingPagos);
  const nextSeq = parseReciboFolioNumber(nextFolio);
  if (storage) {
    try {
      storage.setItem(KEYS.FINANZAS_RECIBO_SEQ, String(nextSeq));
    } catch {
      // ignore
    }
  }
  return nextFolio;
}

function parseTimestampFallback(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) return asNum;
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (raw && typeof raw === 'object') {
    const rec = raw as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof rec.toMillis === 'function') {
      try {
        const ms = rec.toMillis();
        if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) return ms;
      } catch {
        // ignore
      }
    }
    const secs = typeof rec.seconds === 'number' ? rec.seconds : rec._seconds;
    if (typeof secs === 'number' && Number.isFinite(secs) && secs > 0) {
      return Math.round(secs * 1000);
    }
  }
  return Date.now();
}

function resolveLegacyClienteNombre(obj: Record<string, unknown>, fallback: string): string {
  if (typeof obj.clienteNombre === 'string' && obj.clienteNombre.trim()) {
    return obj.clienteNombre.trim();
  }
  if (typeof obj.cliente === 'string' && obj.cliente.trim()) {
    return obj.cliente.trim();
  }
  if (obj.cliente && typeof obj.cliente === 'object' && !Array.isArray(obj.cliente)) {
    const nested = (obj.cliente as Record<string, unknown>).nombre;
    if (typeof nested === 'string' && nested.trim()) return nested.trim();
  }
  return fallback;
}

function normalizePagoRecord(raw: unknown): PagoProyectoRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
  const folio = typeof obj.folio === 'string' && obj.folio.trim() ? obj.folio.trim() : '';
  const cotizacionId =
    typeof obj.cotizacionId === 'string' && obj.cotizacionId.trim() ? obj.cotizacionId.trim() : '';
  if (!id || !folio || !cotizacionId) return null;

  const tipoRaw = String(obj.tipo || 'anticipo');
  const tipo: TipoComprobantePago =
    tipoRaw === 'abono' || tipoRaw === 'liquidacion' ? tipoRaw : 'anticipo';

  const metodoRaw = String(obj.metodoPago || 'efectivo');
  const metodoPago: MetodoPagoId =
    metodoRaw === 'transferencia' || metodoRaw === 'deposito' || metodoRaw === 'tarjeta'
      ? metodoRaw
      : 'efectivo';

  const createdAt = parseTimestampFallback(obj.createdAt);
  const fecha =
    typeof obj.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.fecha.trim())
      ? obj.fecha.trim()
      : formatLocalDateYmd(new Date(createdAt));
  const fechaHoraIso =
    typeof obj.fechaHoraIso === 'string' && obj.fechaHoraIso.trim()
      ? obj.fechaHoraIso.trim()
      : new Date(createdAt).toISOString();

  return {
    id,
    folio,
    cotizacionId,
    cotizacionFolio: typeof obj.cotizacionFolio === 'string' ? obj.cotizacionFolio.trim() : '',
    clienteNombre: resolveLegacyClienteNombre(obj, 'Cliente'),
    clienteTelefono:
      typeof obj.clienteTelefono === 'string' && obj.clienteTelefono.trim()
        ? obj.clienteTelefono.trim()
        : undefined,
    clienteDireccion:
      typeof obj.clienteDireccion === 'string' && obj.clienteDireccion.trim()
        ? obj.clienteDireccion.trim()
        : undefined,
    proyectoConcepto:
      typeof obj.proyectoConcepto === 'string' && obj.proyectoConcepto.trim()
        ? obj.proyectoConcepto.trim()
        : 'Fabricación e instalación de cancelería',
    tipo,
    metodoPago,
    monto: sanitizeMoneyValue(obj.monto),
    totalProyectoSnapshot: sanitizeMoneyValue(obj.totalProyectoSnapshot),
    pagadoPrevioSnapshot: sanitizeMoneyValue(obj.pagadoPrevioSnapshot),
    pagadoAcumuladoSnapshot: sanitizeMoneyValue(obj.pagadoAcumuladoSnapshot),
    saldoPendienteSnapshot: sanitizeMoneyValue(obj.saldoPendienteSnapshot),
    fecha,
    fechaHoraIso,
    fechaEntregaEstimada:
      typeof obj.fechaEntregaEstimada === 'string' && obj.fechaEntregaEstimada.trim()
        ? obj.fechaEntregaEstimada.trim()
        : undefined,
    notas: typeof obj.notas === 'string' && obj.notas.trim() ? obj.notas.trim() : undefined,
    firmaTallerDataUrl:
      typeof obj.firmaTallerDataUrl === 'string' && obj.firmaTallerDataUrl.startsWith('data:image/')
        ? obj.firmaTallerDataUrl
        : undefined,
    firmaClienteDataUrl:
      typeof obj.firmaClienteDataUrl === 'string' &&
      obj.firmaClienteDataUrl.startsWith('data:image/')
        ? obj.firmaClienteDataUrl
        : undefined,
    createdAt,
  };
}

function normalizeGastoRecord(raw: unknown): GastoTallerRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
  const concepto =
    typeof obj.concepto === 'string' && obj.concepto.trim() ? obj.concepto.trim() : '';
  if (!id || !concepto) return null;

  const catRaw = String(obj.categoria || 'herramienta_otros');
  const categoria: CategoriaGastoTaller =
    catRaw === 'material_consumibles' ||
    catRaw === 'flete_gasolina' ||
    catRaw === 'mano_obra_chalan' ||
    catRaw === 'herramienta_otros'
      ? catRaw
      : 'herramienta_otros';

  const createdAt = parseTimestampFallback(obj.createdAt);
  const updatedAt = obj.updatedAt !== undefined ? parseTimestampFallback(obj.updatedAt) : createdAt;
  const fecha =
    typeof obj.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.fecha.trim())
      ? obj.fecha.trim()
      : formatLocalDateYmd(new Date(createdAt));
  const clienteNombreResolved = resolveLegacyClienteNombre(obj, '');

  return {
    id,
    concepto: concepto.slice(0, 140),
    categoria,
    monto: sanitizeMoneyValue(obj.monto),
    fecha,
    cotizacionId:
      typeof obj.cotizacionId === 'string' && obj.cotizacionId.trim()
        ? obj.cotizacionId.trim()
        : undefined,
    cotizacionFolio:
      typeof obj.cotizacionFolio === 'string' && obj.cotizacionFolio.trim()
        ? obj.cotizacionFolio.trim()
        : undefined,
    clienteNombre: clienteNombreResolved || undefined,
    notas: typeof obj.notas === 'string' && obj.notas.trim() ? obj.notas.trim().slice(0, 240) : undefined,
    createdAt,
    updatedAt,
  };
}

export function loadPagosTaller(
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage()
): PagoProyectoRecord[] {
  if (!storage) return [];
  try {
    const raw = safeJsonParse<unknown[]>(storage.getItem(KEYS.FINANZAS_PAGOS), []);
    if (!Array.isArray(raw)) return [];
    return raw
      .map(normalizePagoRecord)
      .filter((p): p is PagoProyectoRecord => p !== null)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch {
    return [];
  }
}

export function notifyFinanzasUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FINANZAS_UPDATED_EVENT));
  }
}

export function savePagosTaller(
  list: PagoProyectoRecord[],
  storage: Pick<Storage, 'setItem'> | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(KEYS.FINANZAS_PAGOS, JSON.stringify(list.slice(0, 600)));
  } catch {
    // ignore storage quota errors
  }
}

export function loadGastosTaller(
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage()
): GastoTallerRecord[] {
  if (!storage) return [];
  try {
    const raw = safeJsonParse<unknown[]>(storage.getItem(KEYS.FINANZAS_GASTOS), []);
    if (!Array.isArray(raw)) return [];
    return raw
      .map(normalizeGastoRecord)
      .filter((g): g is GastoTallerRecord => g !== null)
      .sort(
        (a, b) =>
          String(b.fecha || '').localeCompare(String(a.fecha || '')) ||
          (b.createdAt || 0) - (a.createdAt || 0)
      );
  } catch {
    return [];
  }
}

export function saveGastosTaller(
  list: GastoTallerRecord[],
  storage: Pick<Storage, 'setItem'> | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(KEYS.FINANZAS_GASTOS, JSON.stringify(list.slice(0, 800)));
  } catch {
    // ignore storage quota errors
  }
}

export function validateGastoDraft(draft: {
  concepto: string;
  monto: number | string;
  fecha: string;
}): string | null {
  if (!String(draft.concepto || '').trim()) {
    return 'Ingresa un concepto o descripción para el gasto.';
  }
  const monto = Number(draft.monto);
  if (!Number.isFinite(monto) || monto <= 0) {
    return 'Ingresa un monto válido mayor a $0.00 MXN.';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(draft.fecha || '').trim())) {
    return 'Selecciona una fecha válida para el gasto.';
  }
  return null;
}

export function validatePagoDraft(draft: {
  monto: number | string;
  tipo: TipoComprobantePago;
  saldoPendienteActual: number;
  clienteNombre: string;
}): string | null {
  if (!String(draft.clienteNombre || '').trim()) {
    return 'Indica el nombre del cliente.';
  }
  const monto = Number(draft.monto);
  if (!Number.isFinite(monto) || monto <= 0) {
    return 'Ingresa un monto recibido mayor a $0.00 MXN.';
  }
  if (
    draft.tipo === 'liquidacion' &&
    draft.saldoPendienteActual > 0.01 &&
    monto + 0.01 < draft.saldoPendienteActual
  ) {
    return `Para Liquidación Total el monto debe cubrir el saldo pendiente (${formatMXN(
      draft.saldoPendienteActual
    )}). Si es pago parcial, usa Abono Intermedio.`;
  }
  return null;
}

export function recordPagoTaller(
  input: {
    cotizacion: CotizacionGuardada;
    tipo: TipoComprobantePago;
    metodoPago: MetodoPagoId;
    monto: number;
    fecha?: string;
    fechaHoraIso?: string;
    proyectoConcepto?: string;
    clienteNombre?: string;
    clienteTelefono?: string;
    clienteDireccion?: string;
    fechaEntregaEstimada?: string;
    notas?: string;
    firmaTallerDataUrl?: string;
    firmaClienteDataUrl?: string;
    folioOverride?: string;
  },
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = getDefaultStorage()
): { created: PagoProyectoRecord; list: PagoProyectoRecord[] } {
  const existing = loadPagosTaller(storage);
  const monto = sanitizeMoneyValue(input.monto);
  const totalProyecto = sanitizeMoneyValue(input.cotizacion.total);
  const pagadoPrevio = round2(
    existing
      .filter((p) => p.cotizacionId === input.cotizacion.id)
      .reduce((acc, p) => acc + p.monto, 0)
  );
  const pagadoAcumulado = round2(pagadoPrevio + monto);
  const saldoPendiente =
    input.tipo === 'liquidacion' ? 0 : Math.max(0, round2(totalProyecto - pagadoAcumulado));

  const now = Date.now();
  const folio = input.folioOverride?.trim() || issueNextReciboFolio(storage, existing);
  if (input.folioOverride?.trim() && storage) {
    const n = parseReciboFolioNumber(input.folioOverride);
    const cur = Number(storage.getItem(KEYS.FINANZAS_RECIBO_SEQ) || 0);
    if (n > cur) {
      try {
        storage.setItem(KEYS.FINANZAS_RECIBO_SEQ, String(n));
      } catch {
        // ignore
      }
    }
  }

  const created: PagoProyectoRecord = {
    id: `pago-${now}-${Math.floor(Math.random() * 9999)}`,
    folio,
    cotizacionId: input.cotizacion.id,
    cotizacionFolio: input.cotizacion.folio,
    clienteNombre: (input.clienteNombre || input.cotizacion.cliente || 'Cliente').trim(),
    clienteTelefono: (input.clienteTelefono ?? input.cotizacion.telefono ?? '').trim() || undefined,
    clienteDireccion:
      (input.clienteDireccion ?? input.cotizacion.direccion ?? '').trim() || undefined,
    proyectoConcepto:
      (
        input.proyectoConcepto ||
        `Proyecto ${input.cotizacion.folio} · ${input.cotizacion.cliente}`
      ).trim(),
    tipo: input.tipo,
    metodoPago: input.metodoPago,
    monto,
    totalProyectoSnapshot: totalProyecto,
    pagadoPrevioSnapshot: pagadoPrevio,
    pagadoAcumuladoSnapshot: pagadoAcumulado,
    saldoPendienteSnapshot: saldoPendiente,
    fecha: input.fecha || formatLocalDateYmd(new Date(now)),
    fechaHoraIso: input.fechaHoraIso || new Date(now).toISOString(),
    fechaEntregaEstimada:
      (input.fechaEntregaEstimada ?? input.cotizacion.tiempoEntrega ?? '').trim() || undefined,
    notas: input.notas?.trim() || undefined,
    firmaTallerDataUrl: input.firmaTallerDataUrl || undefined,
    firmaClienteDataUrl: input.firmaClienteDataUrl || undefined,
    createdAt: now,
  };

  const list = [created, ...existing];
  savePagosTaller(list, storage);
  notifyFinanzasUpdated();
  return { created, list };
}

export function deletePagoTaller(
  pagoId: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = getDefaultStorage()
): PagoProyectoRecord[] {
  const next = loadPagosTaller(storage).filter((p) => p.id !== pagoId);
  savePagosTaller(next, storage);
  notifyFinanzasUpdated();
  return next;
}

export function upsertGastoTaller(
  input: {
    id?: string;
    concepto: string;
    categoria: CategoriaGastoTaller;
    monto: number;
    fecha: string;
    cotizacionId?: string;
    cotizacionFolio?: string;
    clienteNombre?: string;
    notas?: string;
  },
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = getDefaultStorage()
): { saved: GastoTallerRecord; list: GastoTallerRecord[] } {
  const existing = loadGastosTaller(storage);
  const now = Date.now();
  const prev = input.id ? existing.find((g) => g.id === input.id) : undefined;
  const saved: GastoTallerRecord = {
    id: prev ? prev.id : `gasto-${now}-${Math.floor(Math.random() * 9999)}`,
    concepto: input.concepto.trim().slice(0, 140),
    categoria: input.categoria,
    monto: sanitizeMoneyValue(input.monto),
    fecha: input.fecha.trim() || formatLocalDateYmd(new Date(now)),
    cotizacionId: input.cotizacionId?.trim() || undefined,
    cotizacionFolio: input.cotizacionFolio?.trim() || undefined,
    clienteNombre: input.clienteNombre?.trim() || undefined,
    notas: input.notas?.trim().slice(0, 240) || undefined,
    createdAt: prev ? prev.createdAt : now,
    updatedAt: now,
  };

  const next = [saved, ...existing.filter((g) => g.id !== saved.id)].sort(
    (a, b) => b.fecha.localeCompare(a.fecha) || b.createdAt - a.createdAt
  );
  saveGastosTaller(next, storage);
  notifyFinanzasUpdated();
  return { saved, list: next };
}

export function deleteGastoTaller(
  gastoId: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = getDefaultStorage()
): GastoTallerRecord[] {
  const next = loadGastosTaller(storage).filter((g) => g.id !== gastoId);
  saveGastosTaller(next, storage);
  notifyFinanzasUpdated();
  return next;
}

export function isDateInFinanzasPeriodo(
  ymdOrMs: string | number,
  periodo: FinanzasPeriodo,
  nowMs: number = Date.now()
): boolean {
  if (periodo === 'todo') return true;
  const now = new Date(nowMs);
  const targetYear =
    periodo === 'este_mes'
      ? now.getFullYear()
      : now.getMonth() === 0
        ? now.getFullYear() - 1
        : now.getFullYear();
  const targetMonth =
    periodo === 'este_mes' ? now.getMonth() + 1 : now.getMonth() === 0 ? 12 : now.getMonth();

  if (typeof ymdOrMs === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymdOrMs.trim());
    if (m) {
      return Number(m[1]) === targetYear && Number(m[2]) === targetMonth;
    }
    const parsed = new Date(ymdOrMs);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.getFullYear() === targetYear && parsed.getMonth() + 1 === targetMonth;
    }
    return false;
  }

  const d = new Date(ymdOrMs);
  if (Number.isNaN(d.getTime())) return false;
  return d.getFullYear() === targetYear && d.getMonth() + 1 === targetMonth;
}

/**
 * Calcula el costo real de perfiles, vidrios y herrajes de una cotización/proyecto
 * reutilizando el motor vigente de `calcularCotizacion` sin alterar fórmulas ni precios.
 */
export function computeProjectMaterialCost(
  cotizacion: CotizacionGuardada,
  taller: TallerConfig = DEFAULT_TALLER
): ProjectMaterialBreakdown {
  const partidas = Array.isArray(cotizacion.partidas) ? cotizacion.partidas : [];

  if (partidas.length > 0) {
    let costoAluminio = 0;
    let costoVidrio = 0;
    let costoHerrajes = 0;
    let computedCount = 0;

    for (const p of partidas) {
      if (!p || !p.despiece) continue;
      try {
        const res = calcularCotizacion({
          linea: p.linea,
          anchoCm: p.anchoCm,
          altoCm: p.altoCm,
          color: p.color,
          vidrio: p.vidrio,
          relleno: p.relleno,
          rellenoPrecioM2: p.rellenoPrecioM2,
          rellenoPreciosM2: taller.rellenoPreciosM2,
          ajustesColorPerfilPct: taller.ajustesColorPerfilPct,
          herrajesPrecios: taller.herrajesPrecios,
          apertura: p.apertura,
          cantidad: p.cantidad,
          modoPrecio: p.modoPrecio,
          precioInput: p.precioInput,
          cobrarMinM2: p.cobrarMinM2,
          extraPct: p.extraPct,
          herrajesAdicionales: p.herrajesAdicionales,
          incluirIva: false,
          descDistribuidorPct: taller.descDistribuidorPct,
          precioListaTramo: taller.precioListaTramo,
          utilidadManoObraPct: taller.utilidadManoObraPct ?? 35,
          inventarioPreciosUnitarios: taller.inventarioPreciosUnitarios,
          despiece: p.despiece,
        });
        costoAluminio += Math.max(0, Number(res.costoAluminioReal) || 0);
        costoVidrio += Math.max(0, Number(res.costoVidrioReal) || 0);
        costoHerrajes += Math.max(0, Number(res.costoHerrajesReal) || 0);
        computedCount += 1;
      } catch {
        // continuar con siguiente partida
      }
    }

    if (computedCount > 0) {
      const al = round2(costoAluminio);
      const vid = round2(costoVidrio);
      const her = round2(costoHerrajes);
      const totalMat = round2(al + vid + her);
      return {
        costoAluminio: al,
        costoVidrio: vid,
        costoHerrajes: her,
        costoMaterialTotal: totalMat,
        esEstimado: false,
      };
    }
  }

  // Respaldo transparente para cotizaciones antiguas sin despiece guardado
  const total = sanitizeMoneyValue(cotizacion.total);
  if (total <= 0) {
    return {
      costoAluminio: 0,
      costoVidrio: 0,
      costoHerrajes: 0,
      costoMaterialTotal: 0,
      esEstimado: true,
    };
  }
  const baseSinIva = cotizacion.incluirIva ? total / 1.16 : total;
  const utilidadPct =
    typeof taller.utilidadManoObraPct === 'number' && Number.isFinite(taller.utilidadManoObraPct)
      ? Math.max(15, Math.min(200, taller.utilidadManoObraPct))
      : 35;
  const estTotal = round2(Math.min(baseSinIva * 0.72, baseSinIva / (1 + utilidadPct / 100)));
  const al = round2(estTotal * 0.56);
  const vid = round2(estTotal * 0.29);
  const her = round2(Math.max(0, estTotal - al - vid));
  return {
    costoAluminio: al,
    costoVidrio: vid,
    costoHerrajes: her,
    costoMaterialTotal: estTotal,
    esEstimado: true,
  };
}

export function getSuggestedAnticipoAmount(
  cotizacion: CotizacionGuardada,
  taller: TallerConfig,
  pagadoPrevio: number
): { pct: number; montoSugerido: number; saldoPendiente: number } {
  const total = sanitizeMoneyValue(cotizacion.total);
  const saldoPendiente = Math.max(0, round2(total - sanitizeMoneyValue(pagadoPrevio)));
  const rawPct =
    cotizacion.anticipoPct ?? taller.anticipoDefaultPct ?? DEFAULT_HOJA_CONDITIONS.anticipoPct;
  const pct = Math.max(10, Math.min(100, Math.round(Number(rawPct) || 50)));
  const montoSugerido = Math.min(saldoPendiente, round2(total * (pct / 100)));
  return { pct, montoSugerido, saldoPendiente };
}

export function getProyectoPaymentStatus(
  cotizacion: CotizacionGuardada,
  pagos: PagoProyectoRecord[]
): {
  pagosProyecto: PagoProyectoRecord[];
  pagadoHastaHoy: number;
  saldoPendiente: number;
  liquidado: boolean;
  porcentajePagado: number;
} {
  const pagosProyecto = pagos
    .filter((p) => p.cotizacionId === cotizacion.id)
    .sort((a, b) => a.createdAt - b.createdAt);
  const total = sanitizeMoneyValue(cotizacion.total);
  const pagadoHastaHoy = round2(pagosProyecto.reduce((acc, p) => acc + p.monto, 0));
  const hasLiquidationReceipt = pagosProyecto.some((p) => p.tipo === 'liquidacion');
  const saldoPendiente =
    hasLiquidationReceipt && pagadoHastaHoy + 0.01 >= total
      ? 0
      : Math.max(0, round2(total - pagadoHastaHoy));
  const liquidado = total > 0 && (saldoPendiente <= 0.01 || (hasLiquidationReceipt && saldoPendiente <= 0.01));
  const porcentajePagado =
    total > 0 ? Math.min(100, Math.round((pagadoHastaHoy / total) * 100)) : 0;

  return {
    pagosProyecto,
    pagadoHastaHoy,
    saldoPendiente,
    liquidado,
    porcentajePagado,
  };
}

export function computeFinanzasResumen(args: {
  cotizaciones: CotizacionGuardada[];
  pagos: PagoProyectoRecord[];
  gastos: GastoTallerRecord[];
  taller: TallerConfig;
  periodo: FinanzasPeriodo;
  nowMs?: number;
}): FinanzasResumen {
  const { cotizaciones, pagos, gastos, taller, periodo, nowMs = Date.now() } = args;

  const pagosEnPeriodo = pagos.filter((p) => isDateInFinanzasPeriodo(p.fecha, periodo, nowMs));
  const gastosEnPeriodo = gastos.filter((g) => isDateInFinanzasPeriodo(g.fecha, periodo, nowMs));

  const totalCobrado = round2(pagosEnPeriodo.reduce((acc, p) => acc + p.monto, 0));
  const gastosExtra = round2(gastosEnPeriodo.reduce((acc, g) => acc + g.monto, 0));

  let gastosVinculados = 0;
  let gastosGenerales = 0;
  for (const g of gastosEnPeriodo) {
    if (g.cotizacionId) gastosVinculados += g.monto;
    else gastosGenerales += g.monto;
  }
  gastosVinculados = round2(gastosVinculados);
  gastosGenerales = round2(gastosGenerales);

  // Construir mapa de proyectos relevantes (aprobados o con pagos/gastos registrados)
  const pagosByCotAll = new Map<string, PagoProyectoRecord[]>();
  for (const p of pagos) {
    const arr = pagosByCotAll.get(p.cotizacionId) || [];
    arr.push(p);
    pagosByCotAll.set(p.cotizacionId, arr);
  }

  const pagosByCotPeriodo = new Map<string, PagoProyectoRecord[]>();
  for (const p of pagosEnPeriodo) {
    const arr = pagosByCotPeriodo.get(p.cotizacionId) || [];
    arr.push(p);
    pagosByCotPeriodo.set(p.cotizacionId, arr);
  }

  const gastosByCotAll = new Map<string, number>();
  for (const g of gastos) {
    if (!g.cotizacionId) continue;
    gastosByCotAll.set(g.cotizacionId, round2((gastosByCotAll.get(g.cotizacionId) || 0) + g.monto));
  }

  const gastosByCotPeriodo = new Map<string, number>();
  for (const g of gastosEnPeriodo) {
    if (!g.cotizacionId) continue;
    gastosByCotPeriodo.set(
      g.cotizacionId,
      round2((gastosByCotPeriodo.get(g.cotizacionId) || 0) + g.monto)
    );
  }

  // Proyectos a mostrar: todos los aprobados + cualquiera que tenga pagos o gastos vinculados
  const relevantCotizaciones = cotizaciones.filter(
    (c) =>
      c.estado === 'aprobada' ||
      pagosByCotAll.has(c.id) ||
      gastosByCotAll.has(c.id)
  );

  let destinadoAMaterial = 0;
  let anticipoComprometidoMaterial = 0;
  let totalAluminio = 0;
  let totalVidrio = 0;
  let totalHerrajes = 0;
  let gananciaPorCobrar = 0;
  let totalSaldosPendientes = 0;
  let proyectosLiquidadosCount = 0;
  let proyectosActivosCount = 0;

  const proyectos: ProyectoFinanzasRow[] = [];

  for (const cot of relevantCotizaciones) {
    const pagosAll = pagosByCotAll.get(cot.id) || [];
    const pagosPer = pagosByCotPeriodo.get(cot.id) || [];
    const totalCotizado = sanitizeMoneyValue(cot.total);
    const pagadoHastaHoy = round2(pagosAll.reduce((acc, p) => acc + p.monto, 0));
    const pagadoEnPeriodo = round2(pagosPer.reduce((acc, p) => acc + p.monto, 0));
    const gastosAsociados = gastosByCotAll.get(cot.id) || 0;
    const gastosAsociadosEnPeriodo = gastosByCotPeriodo.get(cot.id) || 0;
    const materialBreakdown = computeProjectMaterialCost(cot, taller);
    const materialProtegido = materialBreakdown.costoMaterialTotal;

    const saldoPendiente = Math.max(0, round2(totalCotizado - pagadoHastaHoy));
    const liquidado = totalCotizado > 0 && saldoPendiente <= 0.01;
    const materialComprometidoDeCobrado = round2(Math.min(pagadoHastaHoy, materialProtegido));

    const gananciaNetaEsperada = round2(totalCotizado - materialProtegido - gastosAsociados);
    const gananciaDisponibleEnCaja = Math.max(
      0,
      round2(pagadoHastaHoy - materialProtegido - gastosAsociados)
    );
    const gananciaPorCobrarProyecto =
      cot.estado === 'rechazada'
        ? 0
        : Math.max(0, round2(Math.max(0, gananciaNetaEsperada) - gananciaDisponibleEnCaja));

    const lastPago = [...pagosAll].sort((a, b) => b.createdAt - a.createdAt)[0];

    // ¿Este proyecto entra en los acumulados del periodo?
    const chargedInPeriod = pagadoEnPeriodo > 0;
    const activeInPeriod =
      periodo === 'todo' ||
      chargedInPeriod ||
      gastosAsociadosEnPeriodo > 0 ||
      isDateInFinanzasPeriodo(cot.aprobadaAt || cot.createdAt, periodo, nowMs);

    if (chargedInPeriod) {
      // Si el proyecto recibió pagos en periodos anteriores, solo protegemos la porción
      // del material que aún no había sido cubierta antes de este periodo.
      const pagadoAntesDelPeriodo =
        periodo === 'todo'
          ? 0
          : round2(
              pagosAll
                .filter((p) => {
                  if (isDateInFinanzasPeriodo(p.fecha, periodo, nowMs)) return false;
                  const firstInPer = [...pagosPer].sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
                  return firstInPer ? p.fecha < firstInPer.fecha : false;
                })
                .reduce((acc, p) => acc + p.monto, 0)
            );
      const materialYaCubiertoAntes = Math.min(pagadoAntesDelPeriodo, materialProtegido);
      const materialPendienteDelProyecto = round2(
        Math.max(0, materialProtegido - materialYaCubiertoAntes)
      );
      const ratio =
        materialProtegido > 0 ? materialPendienteDelProyecto / materialProtegido : 0;

      destinadoAMaterial = round2(destinadoAMaterial + materialPendienteDelProyecto);
      anticipoComprometidoMaterial = round2(
        anticipoComprometidoMaterial + Math.min(pagadoEnPeriodo, materialPendienteDelProyecto)
      );
      totalAluminio = round2(totalAluminio + materialBreakdown.costoAluminio * ratio);
      totalVidrio = round2(totalVidrio + materialBreakdown.costoVidrio * ratio);
      totalHerrajes = round2(totalHerrajes + materialBreakdown.costoHerrajes * ratio);
    }

    if (activeInPeriod && cot.estado !== 'rechazada') {
      gananciaPorCobrar = round2(gananciaPorCobrar + gananciaPorCobrarProyecto);
      totalSaldosPendientes = round2(totalSaldosPendientes + saldoPendiente);
      if (liquidado) proyectosLiquidadosCount += 1;
      else proyectosActivosCount += 1;
    }

    if (activeInPeriod) {
      proyectos.push({
        cotizacionId: cot.id,
        folio: cot.folio,
        cliente: cot.cliente,
        telefono: cot.telefono,
        direccion: cot.direccion,
        estado: cot.estado,
        fecha: cot.fecha,
        totalCotizado,
        pagadoHastaHoy,
        pagadoEnPeriodo,
        materialProtegido,
        materialComprometidoDeCobrado,
        materialBreakdown,
        gastosAsociados,
        gastosAsociadosEnPeriodo,
        gananciaNetaEsperada,
        gananciaDisponibleEnCaja,
        gananciaPorCobrar: gananciaPorCobrarProyecto,
        saldoPendiente,
        liquidado,
        pagosCount: pagosAll.length,
        ultimoPagoFecha: lastPago?.fecha,
        cotizacion: cot,
      });
    }
  }

  proyectos.sort((a, b) => {
    if (a.liquidado !== b.liquidado) return a.liquidado ? 1 : -1;
    return b.pagadoEnPeriodo - a.pagadoEnPeriodo || b.totalCotizado - a.totalCotizado;
  });

  const gananciaLibreReal = round2(totalCobrado - destinadoAMaterial - gastosExtra);
  const gananciaDisponibleCaja = Math.max(0, gananciaLibreReal);
  const materialPendientePorCubrir = Math.max(
    0,
    round2(destinadoAMaterial - anticipoComprometidoMaterial)
  );

  return {
    periodo,
    totalCobrado,
    pagosEnPeriodoCount: pagosEnPeriodo.length,
    destinadoAMaterial,
    anticipoComprometidoMaterial,
    materialPendientePorCubrir,
    desgloseMaterial: {
      aluminio: round2(totalAluminio),
      vidrio: round2(totalVidrio),
      herrajes: round2(totalHerrajes),
    },
    gastosExtra,
    gastosEnPeriodoCount: gastosEnPeriodo.length,
    gastosVinculados,
    gastosGenerales,
    gananciaLibreReal,
    gananciaDisponibleCaja,
    gananciaPorCobrar,
    totalSaldosPendientes,
    proyectosLiquidadosCount,
    proyectosActivosCount,
    proyectos,
    pagosEnPeriodo,
    gastosEnPeriodo,
  };
}

export function buildReciboPagoWhatsappText(params: {
  pago: PagoProyectoRecord;
  taller: TallerConfig;
}): string {
  const { pago, taller } = params;
  const tallerNombre = (taller.nombre || 'Mi Taller de Aluminio y Vidrio').trim();
  const tipoLabel = TIPO_COMPROBANTE_LABELS[pago.tipo];
  const metodoLabel = METODO_PAGO_LABELS[pago.metodoPago];
  const fechaHora = formatDateTimeEsMx(pago.fechaHoraIso || pago.createdAt);
  const isLiquidado = pago.tipo === 'liquidacion' || pago.saldoPendienteSnapshot <= 0.01;

  const lines = [
    `*${tallerNombre}*`,
    `Comprobante de Pago · *${pago.folio}*`,
    `Tipo: *${tipoLabel}*`,
    `Fecha y hora: ${fechaHora}`,
    '',
    `Cliente: *${pago.clienteNombre}*`,
    `Proyecto / Concepto: ${pago.proyectoConcepto}`,
    `Cotización: ${pago.cotizacionFolio}`,
    `Método de pago: ${metodoLabel}`,
    ...(pago.fechaEntregaEstimada ? [`Fecha estimada de entrega: ${pago.fechaEntregaEstimada}`] : []),
    '',
    `Total del proyecto: ${formatMXN(pago.totalProyectoSnapshot)}`,
    ...(pago.pagadoPrevioSnapshot > 0
      ? [`Pagos anteriores: ${formatMXN(pago.pagadoPrevioSnapshot)}`]
      : []),
    `Pago recibido hoy: *${formatMXN(pago.monto)}*`,
    `Total pagado acumulado: ${formatMXN(pago.pagadoAcumuladoSnapshot)}`,
    isLiquidado
      ? `Saldo pendiente: *$0.00 MXN (PROYECTO LIQUIDADO 100%)*`
      : `Saldo pendiente por liquidar: *${formatMXN(pago.saldoPendienteSnapshot)}*`,
    '',
    `Nota: ${MANDATORY_TICKET_FOOTER_NOTE}`,
    ...(taller.tel ? [`Contacto del taller: ${taller.tel}`] : []),
  ];

  return lines.join('\n');
}
