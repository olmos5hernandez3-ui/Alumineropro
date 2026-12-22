import {
  calcularDespiece,
  COLORES_CONFIG,
  DEFAULT_HOME_MENU_LAYOUT,
  getDefaultRellenoFromVidrio,
  getToleranciasDefaultParaLinea,
  LINEAS_CONFIG,
  normalizeHomeMenuLayout,
  normalizeLineaId,
  type ColorId,
  type DespieceCalculado,
  type LineaId,
  type PerfilCatalogoId,
  type TrabajoParams,
} from './alumineroLogic';
import type {
  AdminKeyRecord,
  CloudAccountBackupPayload,
  ContratoClienteInfo,
  CotizacionEstado,
  CotizacionGuardada,
  CotizacionMaterialResumen,
  FormulaPersonalizada,
  HistorialItem,
  HojaState,
  HojaVidrioItem,
  LicenciaState,
  NotaObra,
  ObraAprobadaApartado,
  PartidaObraExtended,
  PerfilFotosMap,
  SobranteItem,
  SobranteVidrioItem,
  TallerConfig,
} from './storageHelpers';

export function safeArray<T = unknown>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

export function safeRecord(val: unknown): Record<string, unknown> {
  return val !== null && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

export function safeString(val: unknown, fallback = '', maxLen = 500): string {
  if (typeof val === 'string') return val.slice(0, maxLen);
  if (typeof val === 'number' && Number.isFinite(val)) return String(val).slice(0, maxLen);
  return fallback;
}

export function safeNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/**
 * Convierte números epoch, Date, o Firestore Timestamp ({ seconds, nanoseconds } / { toMillis() })
 * en milisegundos finitos o null.
 */
export function toFiniteTimestamp(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? val : null;
  }
  if (val instanceof Date) {
    const ms = val.getTime();
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  if (typeof val === 'string') {
    const asNum = Number(val);
    if (Number.isFinite(asNum) && asNum > 0) return asNum;
    const parsedDate = Date.parse(val);
    return Number.isFinite(parsedDate) && parsedDate > 0 ? parsedDate : null;
  }
  if (typeof val === 'object') {
    const obj = val as {
      toMillis?: () => number;
      seconds?: number;
      _seconds?: number;
      nanoseconds?: number;
      _nanoseconds?: number;
    };
    if (typeof obj.toMillis === 'function') {
      try {
        const ms = obj.toMillis();
        if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) return ms;
      } catch {
        // ignore
      }
    }
    const secs =
      typeof obj.seconds === 'number'
        ? obj.seconds
        : typeof obj._seconds === 'number'
          ? obj._seconds
          : null;
    if (secs !== null && Number.isFinite(secs) && secs > 0) {
      const nanos =
        typeof obj.nanoseconds === 'number' && Number.isFinite(obj.nanoseconds)
          ? obj.nanoseconds
          : typeof obj._nanoseconds === 'number' && Number.isFinite(obj._nanoseconds)
            ? obj._nanoseconds
            : 0;
      return Math.round(secs * 1000 + nanos / 1_000_000);
    }
  }
  return null;
}

export function safeDateString(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val.trim().slice(0, 80);
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    try {
      const d = new Date(val);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleDateString('es-MX');
      }
    } catch {
      // ignore
    }
  }
  const ts = toFiniteTimestamp(val);
  if (ts !== null) {
    try {
      const d = new Date(ts);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleDateString('es-MX');
      }
    } catch {
      // ignore
    }
  }
  return fallback;
}

export function safeClienteNombre(rawCliente: unknown, fallback = ''): string {
  if (typeof rawCliente === 'string') {
    const clean = rawCliente.trim();
    return clean || fallback;
  }
  if (rawCliente && typeof rawCliente === 'object' && !Array.isArray(rawCliente)) {
    const obj = rawCliente as Record<string, unknown>;
    const nested = safeString(obj.nombre ?? obj.name ?? obj.cliente, '').trim();
    if (nested) return nested;
  }
  return fallback;
}

function safeColorId(val: unknown): ColorId {
  if (typeof val === 'string' && Object.prototype.hasOwnProperty.call(COLORES_CONFIG, val)) {
    return val as ColorId;
  }
  return 'natural';
}

export function normalizeNumberRecord(raw: unknown): Record<string, number> {
  const obj = safeRecord(raw);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!k) continue;
    const n = safeNumber(v, NaN);
    if (Number.isFinite(n) && n >= 0) {
      out[k] = n;
    }
  }
  return out;
}

export function normalizePerfilFotosMap(raw: unknown): PerfilFotosMap {
  const obj = safeRecord(raw);
  const out: PerfilFotosMap = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k && typeof v === 'string' && v.trim().length > 0) {
      out[k] = v;
    }
  }
  return out;
}

export function normalizeLicenciaState(raw: unknown): LicenciaState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const planCodeRaw = safeString(obj.planCode, '').trim();
  const planLabelRaw = safeString(obj.planLabel, '').trim();
  const rawPlanStr = safeString(obj.plan, '').trim().toLowerCase();
  const rawTipoStr = safeString(obj.tipo, '').trim().toLowerCase();
  const hasExplicitFullAccessFlag =
    rawPlanStr === 'vitalicia' ||
    rawPlanStr === 'pro' ||
    rawTipoStr === 'prueba_gratis' ||
    obj.cortesia === true ||
    obj.isVitalicia === true ||
    obj.isPro === true;

  if (!planCodeRaw && !planLabelRaw && obj.active !== true && !hasExplicitFullAccessFlag) {
    return null;
  }
  const activatedKey = safeString(obj.activatedKey ?? obj.keyCode, '').trim();
  const active =
    obj.active === false
      ? false
      : obj.active === true ||
        hasExplicitFullAccessFlag ||
        Boolean(obj.adminAssigned) ||
        Boolean(activatedKey);
  const expiresAt =
    obj.expiresAt === null || obj.expiresAt === undefined
      ? null
      : toFiniteTimestamp(obj.expiresAt);
  const activatedAt = toFiniteTimestamp(obj.activatedAt) ?? Date.now();
  const linkedEmail = safeString(obj.linkedEmail, '').trim().toLowerCase();
  const tipo =
    rawTipoStr === 'pagado'
      ? ('pagado' as const)
      : rawTipoStr === 'prueba_gratis' || obj.cortesia === true
        ? ('prueba_gratis' as const)
        : undefined;
  const isCortesia = obj.cortesia === true || tipo === 'prueba_gratis';
  const isVitalicia =
    obj.isVitalicia === true ||
    rawPlanStr === 'vitalicia' ||
    (isCortesia && expiresAt === null && active);
  const isPro = obj.isPro === true || rawPlanStr === 'pro' || isVitalicia || isCortesia || undefined;
  const plan =
    rawPlanStr === 'gratis'
      ? ('gratis' as const)
      : rawPlanStr === 'vitalicia' || isVitalicia
        ? ('vitalicia' as const)
        : rawPlanStr === 'pro' || isPro
          ? ('pro' as const)
          : undefined;

  return {
    active,
    ...(plan ? { plan } : {}),
    planCode: planCodeRaw || (isCortesia ? 'P' : isVitalicia || (expiresAt === null && active) ? 'V' : 'PRO'),
    planLabel:
      planLabelRaw ||
      (isCortesia ? 'PRO · Cortesía' : isVitalicia || (expiresAt === null && active) ? 'PRO · Vitalicia' : 'PRO'),
    expiresAt,
    activatedAt,
    ...(activatedKey ? { activatedKey } : {}),
    ...(obj.adminAssigned !== undefined || hasExplicitFullAccessFlag
      ? { adminAssigned: Boolean(obj.adminAssigned ?? hasExplicitFullAccessFlag) }
      : {}),
    ...(linkedEmail ? { linkedEmail } : {}),
    ...(tipo ? { tipo } : {}),
    ...(isCortesia ? { cortesia: true } : {}),
    ...(isVitalicia ? { isVitalicia: true } : {}),
    ...(isPro ? { isPro: true } : {}),
  };
}

function buildDefaultTrabajoParams(linea: LineaId = '3'): TrabajoParams {
  const cfg = LINEAS_CONFIG[linea] || LINEAS_CONFIG['3'];
  return {
    linea,
    anchoCm: cfg.categoria === 'puertas' ? 90 : 120,
    altoCm: cfg.categoria === 'puertas' ? 210 : cfg.esCancelBano ? 190 : 100,
    color: 'natural',
    vidrio: 'claro6',
    relleno: getDefaultRellenoFromVidrio('claro6'),
    hojas: 2,
    apertura: linea === 'mosq-fijo' ? 'fija' : 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: true,
    puertaEconomica: false,
    cancelEstilo: 'semilujo',
    invertido: false,
    cantidad: 1,
    herrajesAdicionales: [],
    tolerancias: getToleranciasDefaultParaLinea(linea),
  };
}

export function normalizeTrabajoParams(raw: unknown, fallbackLinea: LineaId = '3'): TrabajoParams {
  const obj = safeRecord(raw);
  const linea = normalizeLineaId(safeString(obj.linea, fallbackLinea));
  const base = buildDefaultTrabajoParams(linea);
  const anchoCm = Math.max(10, Math.min(2000, safeNumber(obj.anchoCm, base.anchoCm)));
  const altoCm = Math.max(10, Math.min(2000, safeNumber(obj.altoCm, base.altoCm)));
  const cantidad = Math.max(1, Math.min(9999, Math.round(safeNumber(obj.cantidad, base.cantidad))));
  const color = safeColorId(obj.color);
  const rawTol = safeRecord(obj.tolerancias);
  const tolerancias = {
    ...base.tolerancias,
    ...(typeof rawTol.marcoH === 'number' && Number.isFinite(rawTol.marcoH) ? { marcoH: rawTol.marcoH } : {}),
    ...(typeof rawTol.hojaV === 'number' && Number.isFinite(rawTol.hojaV) ? { hojaV: rawTol.hojaV } : {}),
    ...(typeof rawTol.hojaH === 'number' && Number.isFinite(rawTol.hojaH) ? { hojaH: rawTol.hojaH } : {}),
    ...(typeof rawTol.vidAncho === 'number' && Number.isFinite(rawTol.vidAncho) ? { vidAncho: rawTol.vidAncho } : {}),
    ...(typeof rawTol.vidAlto === 'number' && Number.isFinite(rawTol.vidAlto) ? { vidAlto: rawTol.vidAlto } : {}),
  };

  return {
    ...base,
    ...(obj as Partial<TrabajoParams>),
    linea,
    anchoCm,
    altoCm,
    color,
    vidrio:
      obj.vidrio === 'claro4' ||
      obj.vidrio === 'claro6' ||
      obj.vidrio === 'filtrasol6' ||
      obj.vidrio === 'tintex6'
        ? obj.vidrio
        : base.vidrio,
    apertura:
      typeof obj.apertura === 'string' && obj.apertura.trim()
        ? (obj.apertura as TrabajoParams['apertura'])
        : base.apertura,
    cantidad,
    tolerancias,
    herrajesAdicionales: Array.isArray(obj.herrajesAdicionales)
      ? obj.herrajesAdicionales.filter((h): h is NonNullable<TrabajoParams['herrajesAdicionales']>[number] =>
          Boolean(h && typeof h === 'object')
        )
      : base.herrajesAdicionales,
  };
}

export function normalizePartidaObra(raw: unknown, idx = 0): PartidaObraExtended | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const rawParams = safeRecord(obj.params);
  const mergedRawParams: Record<string, unknown> = {
    ...rawParams,
    ...(obj.linea !== undefined ? { linea: obj.linea } : {}),
    ...(obj.anchoCm !== undefined ? { anchoCm: obj.anchoCm } : {}),
    ...(obj.altoCm !== undefined ? { altoCm: obj.altoCm } : {}),
    ...(obj.color !== undefined ? { color: obj.color } : {}),
    ...(obj.vidrio !== undefined ? { vidrio: obj.vidrio } : {}),
    ...(obj.relleno !== undefined ? { relleno: obj.relleno } : {}),
    ...(obj.hojas !== undefined ? { hojas: obj.hojas } : {}),
    ...(obj.apertura !== undefined ? { apertura: obj.apertura } : {}),
    ...(obj.configuracionHojas !== undefined ? { configuracionHojas: obj.configuracionHojas } : {}),
    ...(obj.dobleCorrediza !== undefined ? { dobleCorrediza: obj.dobleCorrediza } : {}),
    ...(obj.sentidoPuerta !== undefined ? { sentidoPuerta: obj.sentidoPuerta } : {}),
    ...(obj.puertaIntermedio !== undefined ? { puertaIntermedio: obj.puertaIntermedio } : {}),
    ...(obj.puertaEconomica !== undefined ? { puertaEconomica: obj.puertaEconomica } : {}),
    ...(obj.cancelEstilo !== undefined ? { cancelEstilo: obj.cancelEstilo } : {}),
    ...(obj.invertido !== undefined ? { invertido: obj.invertido } : {}),
    ...(obj.cantidad !== undefined ? { cantidad: obj.cantidad } : {}),
    ...(obj.herrajesAdicionales !== undefined ? { herrajesAdicionales: obj.herrajesAdicionales } : {}),
  };
  const fallbackLinea = normalizeLineaId(
    safeString(mergedRawParams.linea ?? obj.linea, '3')
  );
  const params = normalizeTrabajoParams(mergedRawParams, fallbackLinea);
  const cantidad = Math.max(1, Math.round(safeNumber(obj.cantidad ?? params.cantidad, 1)));
  params.cantidad = cantidad;
  const lineaCfg = LINEAS_CONFIG[params.linea] || LINEAS_CONFIG['3'];
  const precioInput = Math.max(0, safeNumber(obj.precioInput, lineaCfg.tarifaBaseDefault));
  const totalLinea = Math.max(0, safeNumber(obj.totalLinea ?? obj.total, 0));
  const id = safeString(obj.id, '').trim() || `part-norm-${Date.now()}-${idx}`;
  const etiqueta =
    safeString(obj.etiqueta ?? obj.referencia, '').trim() ||
    `${lineaCfg.nombre} ${Math.round(params.anchoCm)}×${Math.round(params.altoCm)}`;
  const area = safeString(obj.area, 'General').trim() || 'General';

  let despiece: DespieceCalculado | null = null;
  const rawDespiece = safeRecord(obj.despiece);
  if (
    Array.isArray(rawDespiece.perfiles) &&
    rawDespiece.vidrio &&
    typeof rawDespiece.vidrio === 'object' &&
    rawDespiece.herrajes &&
    typeof rawDespiece.herrajes === 'object'
  ) {
    despiece = obj.despiece as DespieceCalculado;
  } else {
    try {
      despiece = calcularDespiece(params);
    } catch {
      despiece = calcularDespiece(buildDefaultTrabajoParams('3'));
    }
  }

  const hojasDetalle = Array.isArray(obj.hojasDetalle)
    ? obj.hojasDetalle
        .filter((h): h is { tipo: 'O' | 'X' | 'P' | 'AI' | 'AD'; ancho: number } => {
          if (!h || typeof h !== 'object') return false;
          const ho = h as Record<string, unknown>;
          return (
            (ho.tipo === 'O' || ho.tipo === 'X' || ho.tipo === 'P' || ho.tipo === 'AI' || ho.tipo === 'AD') &&
            Number.isFinite(Number(ho.ancho))
          );
        })
        .map((h) => ({ tipo: h.tipo, ancho: Number(h.ancho) }))
    : undefined;

  const normalizeFijoVert = (rawFijo: unknown) => {
    const rec = safeRecord(rawFijo);
    return typeof rec.activo === 'boolean'
      ? {
          activo: rec.activo,
          alto: Math.max(0, safeNumber(rec.alto, 0)),
          divisiones: Math.max(1, Math.round(safeNumber(rec.divisiones, 1))),
        }
      : undefined;
  };
  const normalizeFijoLat = (rawFijo: unknown) => {
    const rec = safeRecord(rawFijo);
    return typeof rec.activo === 'boolean'
      ? {
          activo: rec.activo,
          ancho: Math.max(0, safeNumber(rec.ancho, 0)),
          divisiones: Math.max(1, Math.round(safeNumber(rec.divisiones, 1))),
        }
      : undefined;
  };

  const fijoSuperior = normalizeFijoVert(obj.fijoSuperior ?? mergedRawParams.fijoSuperior);
  const fijoInferior = normalizeFijoVert(obj.fijoInferior ?? mergedRawParams.fijoInferior);
  const fijoIzquierdo = normalizeFijoLat(obj.fijoIzquierdo ?? mergedRawParams.fijoIzquierdo);
  const fijoDerecho = normalizeFijoLat(obj.fijoDerecho ?? mergedRawParams.fijoDerecho);

  const categoria =
    obj.categoria === 'ventanas' || obj.categoria === 'puertas'
      ? obj.categoria
      : lineaCfg.categoria;

  return {
    id,
    categoria,
    linea: params.linea,
    area,
    etiqueta,
    anchoCm: params.anchoCm,
    altoCm: params.altoCm,
    color: params.color,
    vidrio: params.vidrio,
    ...(params.relleno ? { relleno: params.relleno } : {}),
    ...(typeof obj.rellenoPrecioM2 === 'number' && Number.isFinite(obj.rellenoPrecioM2)
      ? { rellenoPrecioM2: obj.rellenoPrecioM2 }
      : {}),
    hojas: Math.max(1, Math.round(safeNumber(params.hojas, 2))),
    apertura: params.apertura,
    ...(params.configuracionHojas ? { configuracionHojas: params.configuracionHojas } : {}),
    ...(params.dobleCorrediza !== undefined ? { dobleCorrediza: Boolean(params.dobleCorrediza) } : {}),
    sentidoPuerta: params.sentidoPuerta === 'der' ? 'der' : 'izq',
    puertaIntermedio: Boolean(params.puertaIntermedio),
    puertaEconomica: Boolean(params.puertaEconomica),
    ...(params.cancelEstilo ? { cancelEstilo: params.cancelEstilo } : {}),
    invertido: Boolean(params.invertido),
    cantidad,
    modoPrecio:
      obj.modoPrecio === 'm2' || obj.modoPrecio === 'base' || obj.modoPrecio === 'perfiles'
        ? obj.modoPrecio
        : 'm2',
    precioInput,
    cobrarMinM2: Boolean(obj.cobrarMinM2),
    extraPct: safeNumber(obj.extraPct, 0),
    ...(params.herrajesAdicionales && params.herrajesAdicionales.length > 0
      ? { herrajesAdicionales: params.herrajesAdicionales }
      : {}),
    ...(typeof obj.notas === 'string' ? { notas: obj.notas } : {}),
    totalLinea,
    despiece,
    ...(typeof obj.fotoDataUrl === 'string' && obj.fotoDataUrl ? { fotoDataUrl: obj.fotoDataUrl } : {}),
    ...(obj.origenEscanerIa !== undefined ? { origenEscanerIa: Boolean(obj.origenEscanerIa) } : {}),
    ...(typeof obj.distribucionHojas === 'string' ? { distribucionHojas: obj.distribucionHojas } : {}),
    ...(fijoSuperior ? { fijoSuperior } : {}),
    ...(fijoInferior ? { fijoInferior } : {}),
    ...(fijoIzquierdo ? { fijoIzquierdo } : {}),
    ...(fijoDerecho ? { fijoDerecho } : {}),
    ...(hojasDetalle && hojasDetalle.length > 0 ? { hojasDetalle } : {}),
  };
}

export function normalizeHojaState(
  raw: unknown,
  defaultConditions = {
    vigenciaDias: 8,
    anticipoPct: 50,
    tiempoEntrega: '5 a 7 días hábiles',
  }
): HojaState {
  const saved = safeRecord(raw);
  const rawPartidas = safeArray(saved.partidas);
  const partidas: PartidaObraExtended[] = [];
  for (let i = 0; i < rawPartidas.length; i++) {
    const norm = normalizePartidaObra(rawPartidas[i], i);
    if (norm) partidas.push(norm);
  }
  const proyectoRaw = safeString(saved.proyecto, '').trim();
  const proyectoFallback = safeClienteNombre(saved.cliente, '');
  const tiempoEntrega = safeString(saved.tiempoEntrega, '').trim();
  return {
    proyecto: proyectoRaw || proyectoFallback,
    clienteTel: safeString(saved.clienteTel, ''),
    clienteDir: safeString(saved.clienteDir, ''),
    partidas,
    descuentoPct: Math.max(0, Math.min(100, safeNumber(saved.descuentoPct, 0))),
    incluirIva: Boolean(saved.incluirIva),
    vigenciaDias:
      typeof saved.vigenciaDias === 'number' && Number.isFinite(saved.vigenciaDias)
        ? saved.vigenciaDias
        : defaultConditions.vigenciaDias,
    anticipoPct:
      typeof saved.anticipoPct === 'number' && Number.isFinite(saved.anticipoPct)
        ? saved.anticipoPct
        : defaultConditions.anticipoPct,
    tiempoEntrega: tiempoEntrega || defaultConditions.tiempoEntrega,
    incluirFotosPdf: Boolean(saved.incluirFotosPdf),
  };
}

export function normalizeHistorialList(raw: unknown): HistorialItem[] {
  const list = safeArray(raw);
  const out: HistorialItem[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const linea = normalizeLineaId(safeString(obj.linea, '3'));
    out.push({
      id: safeString(obj.id, '').trim() || `hist-${i}-${Date.now()}`,
      referencia: safeString(obj.referencia, 'Trabajo'),
      fecha: safeDateString(obj.fecha, ''),
      linea,
      anchoCm: Math.max(0, safeNumber(obj.anchoCm, 120)),
      altoCm: Math.max(0, safeNumber(obj.altoCm, 120)),
      color: safeColorId(obj.color),
      cantidad: Math.max(1, Math.round(safeNumber(obj.cantidad, 1))),
      total: Math.max(0, safeNumber(obj.total, 0)),
    });
  }
  return out;
}

export function normalizeCotizacionesGuardadasList(raw: unknown): CotizacionGuardada[] {
  const list = safeArray(raw);
  const out: CotizacionGuardada[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const folio = safeString(obj.folio, '').trim();
    if (!folio) continue;
    const rawEstadoStr = safeString(obj.estado ?? obj.estatus, '').trim().toLowerCase();
    const estado: CotizacionEstado =
      rawEstadoStr === 'aprobada' || rawEstadoStr === 'aprobado'
        ? 'aprobada'
        : rawEstadoStr === 'rechazada' || rawEstadoStr === 'rechazado' || rawEstadoStr === 'cancelada'
          ? 'rechazada'
          : 'enviada';
    const rawMats = safeArray(obj.materiales);
    const materiales: CotizacionMaterialResumen[] = [];
    for (const m of rawMats) {
      if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
      const mo = m as Record<string, unknown>;
      const nombre = safeString(mo.nombre, '').trim();
      if (!nombre) continue;
      materiales.push({
        ...(typeof mo.id === 'string' ? { id: mo.id } : {}),
        nombre,
        ...(typeof mo.codigo === 'string' ? { codigo: mo.codigo } : {}),
        ...(typeof mo.linea === 'string' ? { linea: mo.linea } : {}),
        cantidad: Math.max(1, safeNumber(mo.cantidad, 1)),
        ...(typeof mo.unidad === 'string' ? { unidad: mo.unidad } : {}),
      });
    }
    const rawPartidas = safeArray(obj.partidas);
    const partidas: PartidaObraExtended[] = [];
    for (let j = 0; j < rawPartidas.length; j++) {
      try {
        const normPartida = normalizePartidaObra(rawPartidas[j], j);
        if (normPartida) partidas.push(normPartida);
      } catch {
        // omitir partida corrupta sin perder la cotización
      }
    }
    const abonos = safeArray(obj.abonos).filter(
      (ab): ab is Record<string, unknown> => Boolean(ab && typeof ab === 'object' && !Array.isArray(ab))
    );
    const createdAt = toFiniteTimestamp(obj.createdAt) ?? Date.now();
    const clienteObj = safeRecord(obj.cliente);
    const clienteNombre = safeClienteNombre(obj.cliente, 'Cliente General');
    const telefono =
      safeString(obj.telefono ?? clienteObj.telefono, '').trim();
    const direccion =
      safeString(obj.direccion ?? clienteObj.direccion, '').trim();
    out.push({
      id: safeString(obj.id, '').trim() || `cot-${i}-${Date.now()}`,
      folio,
      fecha: safeDateString(obj.fecha, ''),
      cliente: clienteNombre,
      ...(telefono ? { telefono } : {}),
      ...(direccion ? { direccion } : {}),
      total: Math.max(0, safeNumber(obj.total, 0)),
      ...(Number.isFinite(Number(obj.piezasCount)) ? { piezasCount: Math.max(0, Math.round(Number(obj.piezasCount))) } : {}),
      materiales,
      partidas,
      abonos,
      ...(Number.isFinite(Number(obj.descuentoPct)) ? { descuentoPct: Math.max(0, Math.min(100, Number(obj.descuentoPct))) } : {}),
      ...(typeof obj.incluirIva === 'boolean' ? { incluirIva: obj.incluirIva } : {}),
      ...(Number.isFinite(Number(obj.anticipoPct)) ? { anticipoPct: Math.max(0, Math.min(100, Number(obj.anticipoPct))) } : {}),
      ...(Number.isFinite(Number(obj.vigenciaDias)) ? { vigenciaDias: Math.max(1, Math.round(Number(obj.vigenciaDias))) } : {}),
      ...(toFiniteTimestamp(obj.updatedAt) ? { updatedAt: toFiniteTimestamp(obj.updatedAt)! } : {}),
      ...(typeof obj.tiempoEntrega === 'string' && obj.tiempoEntrega.trim() ? { tiempoEntrega: obj.tiempoEntrega.trim() } : {}),
      ...(Array.isArray(obj.compromisosTramos) ? { compromisosTramos: obj.compromisosTramos as CotizacionGuardada['compromisosTramos'] } : {}),
      ...(Array.isArray(obj.compromisosSobrantesPerfil)
        ? { compromisosSobrantesPerfil: obj.compromisosSobrantesPerfil as CotizacionGuardada['compromisosSobrantesPerfil'] }
        : {}),
      ...(Array.isArray(obj.compromisosSobrantesVidrio)
        ? { compromisosSobrantesVidrio: obj.compromisosSobrantesVidrio as CotizacionGuardada['compromisosSobrantesVidrio'] }
        : {}),
      ...(typeof obj.inventarioDescontado === 'boolean' ? { inventarioDescontado: obj.inventarioDescontado } : {}),
      ...(toFiniteTimestamp(obj.aprobadaAt) ? { aprobadaAt: toFiniteTimestamp(obj.aprobadaAt)! } : {}),
      ...(toFiniteTimestamp(obj.canceladaAt) ? { canceladaAt: toFiniteTimestamp(obj.canceladaAt)! } : {}),
      ...(typeof obj.contratoFolio === 'string' && obj.contratoFolio.trim() ? { contratoFolio: obj.contratoFolio.trim() } : {}),
      estado,
      ...(obj.aprobadaPorCliente !== undefined ? { aprobadaPorCliente: Boolean(obj.aprobadaPorCliente) } : {}),
      ...(toFiniteTimestamp(obj.aprobadaPorClienteAt) ? { aprobadaPorClienteAt: toFiniteTimestamp(obj.aprobadaPorClienteAt)! } : {}),
      ...(typeof obj.presupuestoInteractivoId === 'string' && obj.presupuestoInteractivoId.trim()
        ? { presupuestoInteractivoId: obj.presupuestoInteractivoId.trim() }
        : {}),
      ...(Number.isFinite(Number(obj.vistas)) && Number(obj.vistas) >= 0
        ? { vistas: Math.floor(Number(obj.vistas)) }
        : {}),
      ...(toFiniteTimestamp(obj.primeraVista) ? { primeraVista: toFiniteTimestamp(obj.primeraVista)! } : {}),
      ...(toFiniteTimestamp(obj.ultimaVista) ? { ultimaVista: toFiniteTimestamp(obj.ultimaVista)! } : {}),
      ...(obj.acabadosSeleccionados &&
      typeof obj.acabadosSeleccionados === 'object' &&
      !Array.isArray(obj.acabadosSeleccionados)
        ? {
            acabadosSeleccionados: {
              colorLabel: safeString(
                (obj.acabadosSeleccionados as Record<string, unknown>).colorLabel,
                ''
              ),
              vidrioLabel: safeString(
                (obj.acabadosSeleccionados as Record<string, unknown>).vidrioLabel,
                ''
              ),
              aperturaLabel: safeString(
                (obj.acabadosSeleccionados as Record<string, unknown>).aperturaLabel,
                ''
              ),
            },
          }
        : {}),
      createdAt,
    });
  }
  return out;
}

export function normalizeSobrantesList(raw: unknown): SobranteItem[] {
  return safeArray(raw)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((obj, idx) => ({
      id: safeString(obj.id, `sob-${idx}`),
      ...(typeof obj.folioEtiqueta === 'string' && obj.folioEtiqueta.trim()
        ? { folioEtiqueta: obj.folioEtiqueta.trim().toUpperCase() }
        : {}),
      ...(typeof obj.marca === 'string' ? { marca: obj.marca } : {}),
      linea: normalizeLineaId(safeString(obj.linea, '3')),
      perfilId: (safeString(obj.perfilId, 'cabezal') || 'cabezal') as PerfilCatalogoId,
      ...(typeof obj.clavePerfil === 'string' && obj.clavePerfil.trim() ? { clavePerfil: obj.clavePerfil.trim() } : {}),
      ...(typeof obj.perfilNombre === 'string' && obj.perfilNombre.trim() ? { perfilNombre: obj.perfilNombre.trim() } : {}),
      color: safeColorId(obj.color),
      largoM: Math.max(0.001, safeNumber(obj.largoM, 1)),
      ...(obj.unidadCaptura === 'cm' || obj.unidadCaptura === 'mm' ? { unidadCaptura: obj.unidadCaptura } : {}),
      cantidad: Math.max(1, Math.round(safeNumber(obj.cantidad, 1))),
      ...(typeof obj.ubicacionTaller === 'string' && obj.ubicacionTaller.trim()
        ? { ubicacionTaller: obj.ubicacionTaller.trim() }
        : {}),
      ...(typeof obj.comprometidoFolio === 'string' && obj.comprometidoFolio.trim()
        ? { comprometidoFolio: obj.comprometidoFolio.trim() }
        : {}),
      ...(typeof obj.comprometidoCliente === 'string' && obj.comprometidoCliente.trim()
        ? { comprometidoCliente: obj.comprometidoCliente.trim() }
        : {}),
      ...(toFiniteTimestamp(obj.comprometidoAt) ? { comprometidoAt: toFiniteTimestamp(obj.comprometidoAt)! } : {}),
      ...(typeof obj.nota === 'string' ? { nota: obj.nota } : {}),
      fecha: safeString(obj.fecha, ''),
    }));
}

export function normalizeSobrantesVidrioList(raw: unknown): SobranteVidrioItem[] {
  return safeArray(raw)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((obj, idx) => ({
      id: safeString(obj.id, `svid-${idx}`),
      folioEtiqueta:
        typeof obj.folioEtiqueta === 'string' && obj.folioEtiqueta.trim()
          ? obj.folioEtiqueta.trim().toUpperCase()
          : `VR-${idx + 1}`,
      tipo: safeString(obj.tipo, 'Claro'),
      espesorMm: Math.max(1, safeNumber(obj.espesorMm, 6)),
      acabadoColor: safeString(obj.acabadoColor, 'Transparente'),
      baseCm: Math.max(0.1, safeNumber(obj.baseCm, 30)),
      alturaCm: Math.max(0.1, safeNumber(obj.alturaCm, 30)),
      ...(obj.unidadCaptura === 'cm' || obj.unidadCaptura === 'mm' ? { unidadCaptura: obj.unidadCaptura } : {}),
      cantidad: Math.max(1, Math.round(safeNumber(obj.cantidad, 1))),
      ...(typeof obj.ubicacionTaller === 'string' && obj.ubicacionTaller.trim()
        ? { ubicacionTaller: obj.ubicacionTaller.trim() }
        : {}),
      ...(typeof obj.comprometidoFolio === 'string' && obj.comprometidoFolio.trim()
        ? { comprometidoFolio: obj.comprometidoFolio.trim() }
        : {}),
      ...(typeof obj.comprometidoCliente === 'string' && obj.comprometidoCliente.trim()
        ? { comprometidoCliente: obj.comprometidoCliente.trim() }
        : {}),
      ...(toFiniteTimestamp(obj.comprometidoAt) ? { comprometidoAt: toFiniteTimestamp(obj.comprometidoAt)! } : {}),
      ...(typeof obj.nota === 'string' ? { nota: obj.nota } : {}),
      fecha: safeString(obj.fecha, ''),
    }));
}

export function normalizeHojasVidrioList(raw: unknown): HojaVidrioItem[] {
  return safeArray(raw)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((obj, idx) => ({
      id: safeString(obj.id, `vid-${idx}`),
      ...(obj.categoria === 'vidrio' ||
      obj.categoria === 'templado' ||
      obj.categoria === 'espejo' ||
      obj.categoria === 'plastico'
        ? { categoria: obj.categoria }
        : {}),
      ...(typeof obj.tono === 'string' ? { tono: obj.tono } : {}),
      tipoNombre: safeString(obj.tipoNombre, 'Vidrio Claro'),
      espesorMm: Math.max(1, safeNumber(obj.espesorMm, 6)),
      anchoCm: Math.max(1, safeNumber(obj.anchoCm, 260)),
      altoCm: Math.max(1, safeNumber(obj.altoCm, 180)),
      cantidad: Math.max(0, Math.round(safeNumber(obj.cantidad, 1))),
      ...(typeof obj.nota === 'string' ? { nota: obj.nota } : {}),
      fecha: safeDateString(obj.fecha, ''),
    }));
}

export function normalizeObrasAprobadasList(raw: unknown): ObraAprobadaApartado[] {
  return safeArray(raw)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((obj, idx) => {
      const rawEstado = safeString(obj.estado ?? obj.estatus, '').trim().toLowerCase();
      return {
        id: safeString(obj.id, `obra-${idx}`),
        proyecto: safeString(obj.proyecto, 'Obra'),
        key: safeString(obj.key, ''),
        linea: normalizeLineaId(safeString(obj.linea, '3')),
        perfilId: (safeString(obj.perfilId, 'cabezal') || 'cabezal') as PerfilCatalogoId,
        color: safeColorId(obj.color),
        tramos: Math.max(0, safeNumber(obj.tramos, 0)),
        fecha: safeDateString(obj.fecha, ''),
        ...(typeof obj.cotizacionFolio === 'string' && obj.cotizacionFolio.trim()
          ? { cotizacionFolio: obj.cotizacionFolio.trim() }
          : {}),
        ...(rawEstado === 'comprometido' || rawEstado === 'aprobado'
          ? { estado: rawEstado as 'comprometido' | 'aprobado' }
          : {}),
      };
    });
}

export function normalizeNotasList(raw: unknown): NotaObra[] {
  return safeArray(raw)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((obj, idx) => ({
      id: safeString(obj.id, `nota-${idx}`),
      titulo: safeString(obj.titulo, 'Nota'),
      texto: safeString(obj.texto, ''),
      fecha: safeDateString(obj.fecha, ''),
      ...(typeof obj.fotoDataUrl === 'string' ? { fotoDataUrl: obj.fotoDataUrl } : {}),
      ...(typeof obj.lineaHint === 'string' ? { lineaHint: normalizeLineaId(obj.lineaHint) } : {}),
      ...(typeof obj.aperturaHint === 'string' ? { aperturaHint: obj.aperturaHint as NotaObra['aperturaHint'] } : {}),
      ...(Number.isFinite(Number(obj.anchoCm)) ? { anchoCm: Number(obj.anchoCm) } : {}),
      ...(Number.isFinite(Number(obj.altoCm)) ? { altoCm: Number(obj.altoCm) } : {}),
    }));
}

export function normalizeFormulasList(raw: unknown): FormulaPersonalizada[] {
  return safeArray(raw)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((obj, idx) => {
      const tol = safeRecord(obj.tolerancias);
      return {
        id: safeString(obj.id, `form-${idx}`),
        nombre: safeString(obj.nombre, 'Fórmula'),
        linea: normalizeLineaId(safeString(obj.linea, '3')),
        tolerancias: {
          marcoH: safeNumber(tol.marcoH, 0),
          hojaV: safeNumber(tol.hojaV, 0),
          hojaH: safeNumber(tol.hojaH, 0),
          vidAncho: safeNumber(tol.vidAncho, 0),
          vidAlto: safeNumber(tol.vidAlto, 0),
        },
      };
    });
}

export function normalizeAdminKeysList(raw: unknown): AdminKeyRecord[] {
  return safeArray(raw)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((obj, idx) => ({
      id: safeString(obj.id, `ak-${idx}`),
      cliente: safeString(obj.cliente, 'Cliente'),
      deviceId: safeString(obj.deviceId, ''),
      planLabel: safeString(obj.planLabel, 'PRO'),
      dias: typeof obj.dias === 'number' && Number.isFinite(obj.dias) ? obj.dias : null,
      key: safeString(obj.key, '').trim().toUpperCase(),
      createdAt: toFiniteTimestamp(obj.createdAt) ?? Date.now(),
      expiresAt: obj.expiresAt === null || obj.expiresAt === undefined ? null : toFiniteTimestamp(obj.expiresAt),
      revoked: Boolean(obj.revoked),
      revokedAt: toFiniteTimestamp(obj.revokedAt),
      ...(typeof obj.linkedEmail === 'string' && obj.linkedEmail.trim()
        ? { linkedEmail: obj.linkedEmail.trim().toLowerCase() }
        : {}),
      ...(obj.tipo === 'pagado' || obj.tipo === 'prueba_gratis'
        ? { tipo: obj.tipo as 'pagado' | 'prueba_gratis' }
        : {}),
    }))
    .filter((k) => Boolean(k.deviceId || k.key));
}

export function normalizeContratoCliente(
  raw: unknown,
  defaults: ContratoClienteInfo
): ContratoClienteInfo {
  const saved = safeRecord(raw);
  const nestedCliente = safeRecord(saved.cliente);
  const resolvedNombre =
    safeString(saved.nombre, '') || safeClienteNombre(saved.cliente, defaults.nombre ?? '');
  return {
    ...defaults,
    nombre: resolvedNombre,
    telefono: safeString(saved.telefono ?? nestedCliente.telefono, defaults.telefono ?? ''),
    direccion: safeString(saved.direccion ?? nestedCliente.direccion, defaults.direccion ?? ''),
    vigenciaDias: Math.max(1, Math.round(safeNumber(saved.vigenciaDias, defaults.vigenciaDias))),
    anticipoPct: Math.max(0, Math.min(100, safeNumber(saved.anticipoPct, defaults.anticipoPct))),
    anticipoRecibido: Math.max(0, safeNumber(saved.anticipoRecibido, defaults.anticipoRecibido ?? 0)),
    fechaEntregaEstimada: safeDateString(
      saved.fechaEntregaEstimada,
      defaults.fechaEntregaEstimada ?? ''
    ),
    ...(typeof saved.folio === 'string' && saved.folio.trim() ? { folio: saved.folio.trim() } : {}),
    clausulaAnticipo: safeString(saved.clausulaAnticipo, '').trim() || defaults.clausulaAnticipo,
    clausulaEntrega: safeString(saved.clausulaEntrega, '').trim() || defaults.clausulaEntrega,
    clausulaCondicionesVano:
      safeString(saved.clausulaCondicionesVano, '').trim() || defaults.clausulaCondicionesVano,
    clausulaGarantia: safeString(saved.clausulaGarantia, '').trim() || defaults.clausulaGarantia,
  };
}

export function normalizeTallerTarifasBase(raw: unknown): Partial<Record<LineaId, number>> {
  const obj = safeRecord(raw);
  const out: Partial<Record<LineaId, number>> = {};
  for (const [k, v] of Object.entries(obj)) {
    const n = safeNumber(v, NaN);
    if (Number.isFinite(n) && n >= 0 && Object.prototype.hasOwnProperty.call(LINEAS_CONFIG, k)) {
      out[k as LineaId] = n;
    }
  }
  return out;
}

export function normalizeCloudBackupPayload(
  raw: unknown,
  contratoDefaults: ContratoClienteInfo
): Partial<CloudAccountBackupPayload> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  return {
    ...(obj.licencia !== undefined ? { licencia: normalizeLicenciaState(obj.licencia) } : {}),
    ...(obj.hoja !== undefined ? { hoja: normalizeHojaState(obj.hoja) } : {}),
    ...(obj.historial !== undefined ? { historial: normalizeHistorialList(obj.historial) } : {}),
    ...(obj.cotizacionesGuardadas !== undefined
      ? { cotizacionesGuardadas: normalizeCotizacionesGuardadasList(obj.cotizacionesGuardadas) }
      : {}),
    ...(obj.contratoCliente !== undefined
      ? { contratoCliente: normalizeContratoCliente(obj.contratoCliente, contratoDefaults) }
      : {}),
    ...(obj.inventario !== undefined ? { inventario: normalizeNumberRecord(obj.inventario) } : {}),
    ...(obj.inventarioHerrajes !== undefined
      ? { inventarioHerrajes: normalizeNumberRecord(obj.inventarioHerrajes) }
      : {}),
    ...(obj.sobrantes !== undefined ? { sobrantes: normalizeSobrantesList(obj.sobrantes) } : {}),
    ...(obj.sobrantesVidrio !== undefined
      ? { sobrantesVidrio: normalizeSobrantesVidrioList(obj.sobrantesVidrio) }
      : {}),
    ...(obj.hojasVidrio !== undefined ? { hojasVidrio: normalizeHojasVidrioList(obj.hojasVidrio) } : {}),
    ...(obj.obrasAprobadas !== undefined
      ? { obrasAprobadas: normalizeObrasAprobadasList(obj.obrasAprobadas) }
      : {}),
    ...(obj.notas !== undefined ? { notas: normalizeNotasList(obj.notas) } : {}),
    ...(obj.formulas !== undefined ? { formulas: normalizeFormulasList(obj.formulas) } : {}),
    ...(obj.homeMenuLayout !== undefined
      ? { homeMenuLayout: normalizeHomeMenuLayout(obj.homeMenuLayout ?? DEFAULT_HOME_MENU_LAYOUT) }
      : {}),
    ...(Array.isArray(obj.pagosTaller)
      ? {
          pagosTaller: obj.pagosTaller.filter(
            (item) => Boolean(item && typeof item === 'object' && !Array.isArray(item))
          ),
        }
      : {}),
    ...(Array.isArray(obj.gastosTaller)
      ? {
          gastosTaller: obj.gastosTaller.filter(
            (item) => Boolean(item && typeof item === 'object' && !Array.isArray(item))
          ),
        }
      : {}),
    updatedAt: toFiniteTimestamp(obj.updatedAt) ?? Date.now(),
  };
}

export function sanitizeTallerPartial(raw: unknown): Partial<TallerConfig> {
  const obj = safeRecord(raw);
  const descDist =
    typeof obj.descDistribuidorPct === 'number' && Number.isFinite(obj.descDistribuidorPct)
      ? Math.max(0, Math.min(80, obj.descDistribuidorPct))
      : undefined;
  const precioTramo =
    typeof obj.precioListaTramo === 'number' && Number.isFinite(obj.precioListaTramo)
      ? Math.max(100, Math.min(1000000, obj.precioListaTramo))
      : undefined;
  const utilidadPct =
    typeof obj.utilidadManoObraPct === 'number' && Number.isFinite(obj.utilidadManoObraPct)
      ? Math.max(0, Math.min(300, obj.utilidadManoObraPct))
      : undefined;
  const tarifasBase =
    obj.tarifasBase && typeof obj.tarifasBase === 'object' && !Array.isArray(obj.tarifasBase)
      ? normalizeNumberRecord(obj.tarifasBase)
      : undefined;
  const rellenoPreciosM2 =
    obj.rellenoPreciosM2 && typeof obj.rellenoPreciosM2 === 'object' && !Array.isArray(obj.rellenoPreciosM2)
      ? normalizeNumberRecord(obj.rellenoPreciosM2)
      : undefined;
  const ajustesColorPerfilPct =
    obj.ajustesColorPerfilPct && typeof obj.ajustesColorPerfilPct === 'object' && !Array.isArray(obj.ajustesColorPerfilPct)
      ? normalizeNumberRecord(obj.ajustesColorPerfilPct)
      : undefined;
  const preciosPorAcabado =
    obj.preciosPorAcabado && typeof obj.preciosPorAcabado === 'object' && !Array.isArray(obj.preciosPorAcabado)
      ? normalizeNumberRecord(obj.preciosPorAcabado)
      : undefined;
  const herrajesPrecios =
    obj.herrajesPrecios && typeof obj.herrajesPrecios === 'object' && !Array.isArray(obj.herrajesPrecios)
      ? normalizeNumberRecord(obj.herrajesPrecios)
      : undefined;

  return {
    ...(typeof obj.nombre === 'string' ? { nombre: obj.nombre } : {}),
    ...(typeof obj.responsable === 'string' ? { responsable: obj.responsable } : {}),
    ...(typeof obj.correo === 'string' ? { correo: obj.correo } : {}),
    ...(typeof obj.tel === 'string' ? { tel: obj.tel } : {}),
    ...(typeof obj.estado === 'string' ? { estado: obj.estado } : {}),
    ...(typeof obj.municipio === 'string' ? { municipio: obj.municipio } : {}),
    ...(typeof obj.ubicacion === 'string' ? { ubicacion: obj.ubicacion } : {}),
    ...(typeof obj.banco === 'string' ? { banco: obj.banco.trim().slice(0, 80) } : {}),
    ...(typeof obj.titularCuenta === 'string'
      ? { titularCuenta: obj.titularCuenta.trim().slice(0, 140) }
      : {}),
    ...(typeof obj.clabeTarjeta === 'string'
      ? { clabeTarjeta: obj.clabeTarjeta.trim().slice(0, 32) }
      : {}),
    ...(descDist !== undefined ? { descDistribuidorPct: descDist } : {}),
    ...(precioTramo !== undefined ? { precioListaTramo: precioTramo } : {}),
    ...(utilidadPct !== undefined ? { utilidadManoObraPct: utilidadPct } : {}),
    ...(tarifasBase ? { tarifasBase } : {}),
    ...(rellenoPreciosM2 ? { rellenoPreciosM2 } : {}),
    ...(ajustesColorPerfilPct ? { ajustesColorPerfilPct } : {}),
    ...(preciosPorAcabado ? { preciosPorAcabado } : {}),
    ...(herrajesPrecios ? { herrajesPrecios } : {}),
  };
}

export const PRESERVE_KEYS_ON_REPAIR = new Set([
  'aluminero_device_id_v1',
  'aluminero_admin_pwd_v2',
  'aluminero_licencia_v1',
  'aluminero_cortesias_vitalicias_v1',
  'aluminero_admin_keys_v1',
  'aluminero_taller_v1',
  'aluminero_inventario_v1',
  'aluminero_inv_herrajes_v1',
  'aluminero_inv_vidrios_v1',
  'aluminero_sobrantes_v1',
  'aluminero_sobrantes_vidrio_v1',
  'aluminero_inv_alertas_v1',
  'aluminero_comprometidos_v1',
  'aluminero_obras_aprobadas_v1',
  'aluminero_formulas_v1',
  'aluminero_hoja_v1',
  'aluminero_cotizaciones_v1',
  'aluminero_clientes_v1',
  'aluminero_theme_v1',
  'aluminero_skin_v1',
  'aluminero_skin_variant_v1',
  'aluminero_home_menu_layout_v1',
  'aluminero-avatar-tips',
  'aluminero_finanzas_pagos_v1',
  'aluminero_finanzas_gastos_v1',
  'aluminero_finanzas_recibo_seq_v1',
]);

/**
 * Recarga de forma segura sin borrar localStorage, sessionStorage ni IndexedDB.
 */
export async function repairCorruptLocalDataAndReload(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    window.location.reload();
  } catch {
    // ignore
  }
}
