import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, isFirebaseSignedIn } from '../firebase';
import { APP_VERSION } from './appVersion';
import {
  GastoTallerRecord,
  loadGastosTaller,
  loadPagosTaller,
  notifyFinanzasUpdated,
  PagoProyectoRecord,
  parseReciboFolioNumber,
  saveGastosTaller,
  savePagosTaller,
} from './finanzasLogic';
import {
  ClienteGuardado,
  ContratoClienteInfo,
  CotizacionGuardada,
  DEFAULT_TALLER,
  FormulaPersonalizada,
  HistorialItem,
  HojaState,
  HojaVidrioItem,
  KEYS,
  LicenciaState,
  getOrCreateDeviceId,
  loadClientes,
  loadCotizacionesGuardadas,
  loadFormulas,
  loadHistorial,
  loadHoja,
  loadHojasVidrio,
  loadInventario,
  loadInventarioHerrajes,
  loadLicencia,
  loadNotas,
  loadObrasAprobadas,
  loadSobrantes,
  loadSobrantesVidrio,
  loadTaller,
  NotaObra,
  ObraAprobadaApartado,
  safeJsonParse,
  saveClientes,
  saveCotizacionesGuardadas,
  saveFormulas,
  saveHistorial,
  saveHoja,
  saveHojasVidrio,
  saveInventario,
  saveInventarioHerrajes,
  saveNotas,
  saveObrasAprobadas,
  saveSobrantes,
  saveSobrantesVidrio,
  saveTaller,
  SobranteItem,
  SobranteVidrioItem,
  TallerConfig,
} from './storageHelpers';

export const WORKSHOP_BACKUP_SCHEMA_VERSION = 1;
export const WORKSHOP_SYNC_META_KEY = 'aluminero_workshop_sync_meta_v1';
export const WORKSHOP_SYNC_COLLECTION = 'workshop_backups';

export interface WorkshopSyncLicenseReference {
  deviceId: string;
  plan?: string;
  planCode?: string;
  planLabel?: string;
  isVitalicia?: boolean;
  cortesia?: boolean;
  expiresAt?: number | null;
  linkedEmail?: string;
}

export interface WorkshopSyncSignaturesBundle {
  recibosFirmas: Record<
    string,
    {
      firmaTallerDataUrl?: string;
      firmaClienteDataUrl?: string;
    }
  >;
  tallerLogoDataUrl?: string;
}

export interface WorkshopSyncBackupPayload {
  schemaVersion: number;
  appVersion: string;
  exportedAt: number;
  sourceDeviceId: string;
  taller: TallerConfig;
  cotizacionesGuardadas: CotizacionGuardada[];
  hoja?: HojaState;
  historial: HistorialItem[];
  pagosTaller: PagoProyectoRecord[];
  gastosTaller: GastoTallerRecord[];
  reciboSeq: number;
  firmas: WorkshopSyncSignaturesBundle;
  inventario: Record<string, number>;
  inventarioHerrajes: Record<string, number>;
  hojasVidrio: HojaVidrioItem[];
  obrasAprobadas: ObraAprobadaApartado[];
  sobrantes: SobranteItem[];
  sobrantesVidrio: SobranteVidrioItem[];
  formulas: FormulaPersonalizada[];
  notas: NotaObra[];
  clientes: ClienteGuardado[];
  contratoCliente?: ContratoClienteInfo;
  licenciaRef: WorkshopSyncLicenseReference;
}

export interface WorkshopSyncLocalState {
  deviceId: string;
  licencia: LicenciaState | null;
  taller: TallerConfig;
  cotizacionesGuardadas: CotizacionGuardada[];
  hoja: HojaState;
  historial: HistorialItem[];
  pagosTaller: PagoProyectoRecord[];
  gastosTaller: GastoTallerRecord[];
  reciboSeq: number;
  inventario: Record<string, number>;
  inventarioHerrajes: Record<string, number>;
  hojasVidrio: HojaVidrioItem[];
  obrasAprobadas: ObraAprobadaApartado[];
  sobrantes: SobranteItem[];
  sobrantesVidrio: SobranteVidrioItem[];
  formulas: FormulaPersonalizada[];
  notas: NotaObra[];
  clientes: ClienteGuardado[];
}

export interface WorkshopMergeSummary {
  cotizacionesAgregadas: number;
  pagosAgregados: number;
  sobrantesAgregados: number;
  formulasAgregadas: number;
  clientesAgregados: number;
  preservedProtectedLicense: boolean;
  preservedDeviceId: string;
}

export interface WorkshopSyncMeta {
  lastSyncedAt: number;
  mode: 'cloud' | 'json_export' | 'json_restore' | 'cloud_restore';
  uid?: string;
}

function normalizeFolioKey(raw: string | undefined): string {
  return String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .toUpperCase();
}

export function isProtectedActiveLicense(
  lic: Partial<LicenciaState> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!lic || lic.active === false) return false;
  const planCode = String(lic.planCode || '').trim().toUpperCase();
  const planLabel = String(lic.planLabel || '').trim().toLowerCase();
  const notExpired =
    lic.expiresAt === null || lic.expiresAt === undefined || Number(lic.expiresAt) > nowMs;
  if (!notExpired) return false;

  const isVitalicia =
    lic.plan === 'vitalicia' ||
    lic.isVitalicia === true ||
    planCode === 'V' ||
    planCode === 'VITALICIO' ||
    /vitalici|perpetu|socio\s*fundador/.test(planLabel) ||
    (lic.expiresAt === null && lic.active === true && planCode !== 'FREE');

  const isCortesia =
    lic.cortesia === true ||
    lic.tipo === 'prueba_gratis' ||
    planCode === 'P' ||
    /cortes[ií]a/.test(planLabel);

  return isVitalicia || isCortesia;
}

export function buildWorkshopSyncSignatures(
  pagos: PagoProyectoRecord[],
  taller: TallerConfig
): WorkshopSyncSignaturesBundle {
  const recibosFirmas: WorkshopSyncSignaturesBundle['recibosFirmas'] = {};
  for (const p of pagos) {
    const key = normalizeFolioKey(p.folio) || p.id;
    if (!key) continue;
    if (p.firmaTallerDataUrl || p.firmaClienteDataUrl) {
      recibosFirmas[key] = {
        ...(p.firmaTallerDataUrl ? { firmaTallerDataUrl: p.firmaTallerDataUrl } : {}),
        ...(p.firmaClienteDataUrl ? { firmaClienteDataUrl: p.firmaClienteDataUrl } : {}),
      };
    }
  }
  return {
    recibosFirmas,
    ...(taller.logoDataUrl ? { tallerLogoDataUrl: taller.logoDataUrl } : {}),
  };
}

export function mergeCotizacionesWithoutDuplicates(
  localList: CotizacionGuardada[],
  incomingList: CotizacionGuardada[]
): { merged: CotizacionGuardada[]; addedCount: number } {
  const byFolio = new Map<string, CotizacionGuardada>();
  const byId = new Map<string, string>();
  const order: string[] = [];

  const register = (item: CotizacionGuardada, isIncoming: boolean): boolean => {
    if (!item || typeof item !== 'object') return false;
    const folioKey = normalizeFolioKey(item.folio);
    const idKey = String(item.id || '').trim();
    const primaryKey = folioKey || idKey;
    if (!primaryKey) return false;

    const existingKey =
      (folioKey && byFolio.has(folioKey) ? folioKey : undefined) ||
      (idKey && byId.get(idKey)) ||
      undefined;

    if (!existingKey) {
      byFolio.set(primaryKey, { ...item });
      if (idKey) byId.set(idKey, primaryKey);
      order.push(primaryKey);
      return isIncoming;
    }

    const prev = byFolio.get(existingKey)!;
    const prevUpdated = Number(prev.updatedAt ?? prev.createdAt ?? 0);
    const nextUpdated = Number(item.updatedAt ?? item.createdAt ?? 0);
    const newer = nextUpdated > prevUpdated ? item : prev;
    const older = nextUpdated > prevUpdated ? prev : item;

    byFolio.set(existingKey, {
      ...older,
      ...newer,
      // Preservar partidas e info interactiva si faltan en el registro más reciente
      partidas:
        Array.isArray(newer.partidas) && newer.partidas.length > 0
          ? newer.partidas
          : older.partidas,
      presupuestoInteractivoId:
        newer.presupuestoInteractivoId || older.presupuestoInteractivoId,
      telefono: newer.telefono || older.telefono,
      direccion: newer.direccion || older.direccion,
    });
    if (idKey) byId.set(idKey, existingKey);
    return false;
  };

  for (const c of localList) register(c, false);
  let addedCount = 0;
  for (const c of incomingList) {
    if (register(c, true)) addedCount += 1;
  }

  const merged = order
    .map((k) => byFolio.get(k)!)
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));

  return { merged, addedCount };
}

export function mergePagosWithoutDuplicates(
  localList: PagoProyectoRecord[],
  incomingList: PagoProyectoRecord[],
  firmasBundle?: WorkshopSyncSignaturesBundle
): { merged: PagoProyectoRecord[]; addedCount: number; maxReciboSeq: number } {
  const byKey = new Map<string, PagoProyectoRecord>();
  const byId = new Map<string, string>();

  const applySignatureFallback = (p: PagoProyectoRecord): PagoProyectoRecord => {
    const fKey = normalizeFolioKey(p.folio) || p.id;
    const extra = fKey ? firmasBundle?.recibosFirmas?.[fKey] : undefined;
    if (!extra) return p;
    return {
      ...p,
      firmaTallerDataUrl: p.firmaTallerDataUrl || extra.firmaTallerDataUrl,
      firmaClienteDataUrl: p.firmaClienteDataUrl || extra.firmaClienteDataUrl,
    };
  };

  const upsert = (raw: PagoProyectoRecord, isIncoming: boolean): boolean => {
    if (!raw || typeof raw !== 'object') return false;
    const item = applySignatureFallback(raw);
    const folioKey = normalizeFolioKey(item.folio);
    const idKey = String(item.id || '').trim();
    const key = folioKey || idKey;
    if (!key) return false;

    const existingKey =
      (folioKey && byKey.has(folioKey) ? folioKey : undefined) ||
      (idKey && byId.get(idKey)) ||
      undefined;

    if (!existingKey) {
      byKey.set(key, { ...item });
      if (idKey) byId.set(idKey, key);
      return isIncoming;
    }

    const prev = byKey.get(existingKey)!;
    byKey.set(existingKey, {
      ...item,
      ...prev,
      firmaTallerDataUrl: prev.firmaTallerDataUrl || item.firmaTallerDataUrl,
      firmaClienteDataUrl: prev.firmaClienteDataUrl || item.firmaClienteDataUrl,
      notas: prev.notas || item.notas,
      fechaEntregaEstimada: prev.fechaEntregaEstimada || item.fechaEntregaEstimada,
    });
    if (idKey) byId.set(idKey, existingKey);
    return false;
  };

  for (const p of localList) upsert(p, false);
  let addedCount = 0;
  for (const p of incomingList) {
    if (upsert(p, true)) addedCount += 1;
  }

  const merged = Array.from(byKey.values()).sort(
    (a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)
  );
  let maxReciboSeq = 0;
  for (const p of merged) {
    const num = parseReciboFolioNumber(p.folio);
    if (num > maxReciboSeq) maxReciboSeq = num;
  }

  return { merged, addedCount, maxReciboSeq };
}

function mergeById<T extends { id: string }>(
  localList: T[],
  incomingList: T[]
): { merged: T[]; addedCount: number } {
  const map = new Map<string, T>();
  for (const item of localList) {
    if (item && typeof item.id === 'string' && item.id.trim()) {
      map.set(item.id, item);
    }
  }
  let addedCount = 0;
  for (const item of incomingList) {
    if (!item || typeof item.id !== 'string' || !item.id.trim()) continue;
    if (!map.has(item.id)) {
      map.set(item.id, item);
      addedCount += 1;
    }
  }
  return { merged: Array.from(map.values()), addedCount };
}

function mergeTallerSafe(
  localTaller: TallerConfig,
  incomingTaller: Partial<TallerConfig> | undefined,
  firmas?: WorkshopSyncSignaturesBundle
): TallerConfig {
  if (!incomingTaller) return localTaller;
  const localIsDefaultName =
    !localTaller.nombre ||
    localTaller.nombre.trim() === '' ||
    localTaller.nombre.trim() === DEFAULT_TALLER.nombre;

  return {
    ...localTaller,
    nombre: localIsDefaultName && incomingTaller.nombre ? incomingTaller.nombre : localTaller.nombre,
    responsable: localTaller.responsable || incomingTaller.responsable || '',
    tel: localTaller.tel || incomingTaller.tel || '',
    estado: localTaller.estado || incomingTaller.estado || '',
    municipio: localTaller.municipio || incomingTaller.municipio || '',
    ubicacion: localTaller.ubicacion || incomingTaller.ubicacion || '',
    banco: localTaller.banco || incomingTaller.banco || '',
    titularCuenta: localTaller.titularCuenta || incomingTaller.titularCuenta || '',
    clabeTarjeta: localTaller.clabeTarjeta || incomingTaller.clabeTarjeta || '',
    logoDataUrl:
      localTaller.logoDataUrl || incomingTaller.logoDataUrl || firmas?.tallerLogoDataUrl || '',
    descDistribuidorPct:
      localTaller.descDistribuidorPct === DEFAULT_TALLER.descDistribuidorPct &&
      typeof incomingTaller.descDistribuidorPct === 'number'
        ? incomingTaller.descDistribuidorPct
        : localTaller.descDistribuidorPct,
    precioListaTramo:
      localTaller.precioListaTramo === DEFAULT_TALLER.precioListaTramo &&
      typeof incomingTaller.precioListaTramo === 'number'
        ? incomingTaller.precioListaTramo
        : localTaller.precioListaTramo,
    utilidadManoObraPct:
      (localTaller.utilidadManoObraPct ?? DEFAULT_TALLER.utilidadManoObraPct) ===
        DEFAULT_TALLER.utilidadManoObraPct &&
      typeof incomingTaller.utilidadManoObraPct === 'number'
        ? incomingTaller.utilidadManoObraPct
        : localTaller.utilidadManoObraPct,
    tarifasBase: {
      ...(incomingTaller.tarifasBase || {}),
      ...(localTaller.tarifasBase || {}),
    },
    rellenoPreciosM2: {
      ...(incomingTaller.rellenoPreciosM2 || {}),
      ...(localTaller.rellenoPreciosM2 || {}),
    },
    ajustesColorPerfilPct: {
      ...(incomingTaller.ajustesColorPerfilPct || {}),
      ...(localTaller.ajustesColorPerfilPct || {}),
    },
    preciosPorAcabado: {
      ...(incomingTaller.preciosPorAcabado || {}),
      ...(localTaller.preciosPorAcabado || {}),
    },
    herrajesPrecios: {
      ...(incomingTaller.herrajesPrecios || {}),
      ...(localTaller.herrajesPrecios || {}),
    },
    toleranciasPorLinea: {
      ...(incomingTaller.toleranciasPorLinea || {}),
      ...(localTaller.toleranciasPorLinea || {}),
    },
  };
}

/**
 * Combina el respaldo recibido con los datos locales sin duplicar folios ni
 * sobrescribir licencias vitalicias/perpetuas, planes PRO de cortesía ni el ID de equipo activo.
 */
export function mergeWorkshopBackupSafe(
  local: WorkshopSyncLocalState,
  incoming: WorkshopSyncBackupPayload,
  nowMs: number = Date.now()
): { nextState: WorkshopSyncLocalState; summary: WorkshopMergeSummary } {
  const { merged: mergedCotizaciones, addedCount: cotizacionesAgregadas } =
    mergeCotizacionesWithoutDuplicates(
      local.cotizacionesGuardadas || [],
      Array.isArray(incoming.cotizacionesGuardadas) ? incoming.cotizacionesGuardadas : []
    );

  const {
    merged: mergedPagos,
    addedCount: pagosAgregados,
    maxReciboSeq,
  } = mergePagosWithoutDuplicates(
    local.pagosTaller || [],
    Array.isArray(incoming.pagosTaller) ? incoming.pagosTaller : [],
    incoming.firmas
  );

  const { merged: mergedGastos } = mergeById(
    local.gastosTaller || [],
    Array.isArray(incoming.gastosTaller) ? incoming.gastosTaller : []
  );
  const { merged: mergedSobrantes, addedCount: sobrantesPerfilAdded } = mergeById(
    local.sobrantes || [],
    Array.isArray(incoming.sobrantes) ? incoming.sobrantes : []
  );
  const { merged: mergedSobrantesVidrio, addedCount: sobrantesVidrioAdded } = mergeById(
    local.sobrantesVidrio || [],
    Array.isArray(incoming.sobrantesVidrio) ? incoming.sobrantesVidrio : []
  );
  const { merged: mergedFormulas, addedCount: formulasAgregadas } = mergeById(
    local.formulas || [],
    Array.isArray(incoming.formulas) ? incoming.formulas : []
  );
  const { merged: mergedNotas } = mergeById(
    local.notas || [],
    Array.isArray(incoming.notas) ? incoming.notas : []
  );
  const { merged: mergedClientes, addedCount: clientesAgregados } = mergeById(
    local.clientes || [],
    Array.isArray(incoming.clientes) ? incoming.clientes : []
  );
  const { merged: mergedHistorial } = mergeById(
    local.historial || [],
    Array.isArray(incoming.historial) ? incoming.historial : []
  );
  const { merged: mergedHojasVidrio } = mergeById(
    local.hojasVidrio || [],
    Array.isArray(incoming.hojasVidrio) ? incoming.hojasVidrio : []
  );
  const { merged: mergedObrasAprobadas } = mergeById(
    local.obrasAprobadas || [],
    Array.isArray(incoming.obrasAprobadas) ? incoming.obrasAprobadas : []
  );

  const mergedInventario: Record<string, number> = {
    ...(incoming.inventario || {}),
    ...(local.inventario || {}),
  };
  const mergedInventarioHerrajes: Record<string, number> = {
    ...(incoming.inventarioHerrajes || {}),
    ...(local.inventarioHerrajes || {}),
  };

  const mergedHoja: HojaState =
    local.hoja && Array.isArray(local.hoja.partidas) && local.hoja.partidas.length > 0
      ? local.hoja
      : incoming.hoja && Array.isArray(incoming.hoja.partidas) && incoming.hoja.partidas.length > 0
        ? incoming.hoja
        : local.hoja;

  const mergedTaller = mergeTallerSafe(local.taller, incoming.taller, incoming.firmas);
  const nextReciboSeq = Math.max(
    Number(local.reciboSeq) || 0,
    Number(incoming.reciboSeq) || 0,
    maxReciboSeq
  );

  // Regla inviolable: nunca sobrescribir licencias vitalicias/perpetuas, planes PRO de cortesía ni el deviceId activo
  const preservedProtectedLicense = isProtectedActiveLicense(local.licencia, nowMs);

  const nextState: WorkshopSyncLocalState = {
    deviceId: local.deviceId,
    licencia: local.licencia,
    taller: mergedTaller,
    cotizacionesGuardadas: mergedCotizaciones,
    hoja: mergedHoja,
    historial: mergedHistorial,
    pagosTaller: mergedPagos,
    gastosTaller: mergedGastos,
    reciboSeq: nextReciboSeq,
    inventario: mergedInventario,
    inventarioHerrajes: mergedInventarioHerrajes,
    hojasVidrio: mergedHojasVidrio,
    obrasAprobadas: mergedObrasAprobadas,
    sobrantes: mergedSobrantes,
    sobrantesVidrio: mergedSobrantesVidrio,
    formulas: mergedFormulas,
    notas: mergedNotas,
    clientes: mergedClientes,
  };

  return {
    nextState,
    summary: {
      cotizacionesAgregadas,
      pagosAgregados,
      sobrantesAgregados: sobrantesPerfilAdded + sobrantesVidrioAdded,
      formulasAgregadas,
      clientesAgregados,
      preservedProtectedLicense,
      preservedDeviceId: local.deviceId,
    },
  };
}

export function collectWorkshopSyncBackup(
  overrides?: Partial<WorkshopSyncLocalState>
): WorkshopSyncBackupPayload {
  const deviceId = overrides?.deviceId ?? getOrCreateDeviceId();
  const licencia = overrides?.licencia !== undefined ? overrides.licencia : loadLicencia();
  const taller = overrides?.taller ?? loadTaller();
  const cotizacionesGuardadas =
    overrides?.cotizacionesGuardadas ?? loadCotizacionesGuardadas();
  const hoja = overrides?.hoja ?? loadHoja();
  const historial = overrides?.historial ?? loadHistorial();
  const pagosTaller = overrides?.pagosTaller ?? loadPagosTaller();
  const gastosTaller = overrides?.gastosTaller ?? loadGastosTaller();
  const inventario = overrides?.inventario ?? loadInventario();
  const inventarioHerrajes = overrides?.inventarioHerrajes ?? loadInventarioHerrajes();
  const hojasVidrio = overrides?.hojasVidrio ?? loadHojasVidrio();
  const obrasAprobadas = overrides?.obrasAprobadas ?? loadObrasAprobadas();
  const sobrantes = overrides?.sobrantes ?? loadSobrantes();
  const sobrantesVidrio = overrides?.sobrantesVidrio ?? loadSobrantesVidrio();
  const formulas = overrides?.formulas ?? loadFormulas();
  const notas = overrides?.notas ?? loadNotas();
  const clientes = overrides?.clientes ?? loadClientes();

  let reciboSeq = overrides?.reciboSeq ?? 0;
  if (!reciboSeq && typeof localStorage !== 'undefined') {
    try {
      reciboSeq = Number(localStorage.getItem(KEYS.FINANZAS_RECIBO_SEQ) || 0) || 0;
    } catch {
      reciboSeq = 0;
    }
  }
  for (const p of pagosTaller) {
    const seq = parseReciboFolioNumber(p.folio);
    if (seq > reciboSeq) reciboSeq = seq;
  }

  return {
    schemaVersion: WORKSHOP_BACKUP_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: Date.now(),
    sourceDeviceId: deviceId,
    taller,
    cotizacionesGuardadas,
    hoja,
    historial,
    pagosTaller,
    gastosTaller,
    reciboSeq,
    firmas: buildWorkshopSyncSignatures(pagosTaller, taller),
    inventario,
    inventarioHerrajes,
    hojasVidrio,
    obrasAprobadas,
    sobrantes,
    sobrantesVidrio,
    formulas,
    notas,
    clientes,
    licenciaRef: {
      deviceId,
      plan: licencia?.plan,
      planCode: licencia?.planCode,
      planLabel: licencia?.planLabel,
      isVitalicia: licencia?.isVitalicia,
      cortesia: licencia?.cortesia,
      expiresAt: licencia?.expiresAt ?? null,
      linkedEmail: auth.currentUser?.email || undefined,
    },
  };
}

export function parseWorkshopSyncBackup(rawText: string): WorkshopSyncBackupPayload | null {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

    // Aceptar tanto formato nativo de workshopSync como respaldos JSON previos de AlumineroBackupPayload
    const hasWorkshopShape =
      'taller' in parsed ||
      'cotizacionesGuardadas' in parsed ||
      'pagosTaller' in parsed ||
      'inventario' in parsed ||
      'sobrantes' in parsed;
    if (!hasWorkshopShape) return null;

    return {
      schemaVersion: Number(parsed.schemaVersion) || 1,
      appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : APP_VERSION,
      exportedAt: Number(parsed.exportedAt) || Date.now(),
      sourceDeviceId: typeof parsed.sourceDeviceId === 'string' ? parsed.sourceDeviceId : '',
      taller: (parsed.taller && typeof parsed.taller === 'object'
        ? parsed.taller
        : DEFAULT_TALLER) as TallerConfig,
      cotizacionesGuardadas: Array.isArray(parsed.cotizacionesGuardadas)
        ? (parsed.cotizacionesGuardadas as CotizacionGuardada[])
        : [],
      hoja: parsed.hoja && typeof parsed.hoja === 'object' ? (parsed.hoja as HojaState) : undefined,
      historial: Array.isArray(parsed.historial) ? (parsed.historial as HistorialItem[]) : [],
      pagosTaller: Array.isArray(parsed.pagosTaller)
        ? (parsed.pagosTaller as PagoProyectoRecord[])
        : [],
      gastosTaller: Array.isArray(parsed.gastosTaller)
        ? (parsed.gastosTaller as GastoTallerRecord[])
        : [],
      reciboSeq: Number(parsed.reciboSeq) || 0,
      firmas:
        parsed.firmas && typeof parsed.firmas === 'object'
          ? (parsed.firmas as WorkshopSyncSignaturesBundle)
          : { recibosFirmas: {} },
      inventario:
        parsed.inventario && typeof parsed.inventario === 'object'
          ? (parsed.inventario as Record<string, number>)
          : {},
      inventarioHerrajes:
        parsed.inventarioHerrajes && typeof parsed.inventarioHerrajes === 'object'
          ? (parsed.inventarioHerrajes as Record<string, number>)
          : {},
      hojasVidrio: Array.isArray(parsed.hojasVidrio)
        ? (parsed.hojasVidrio as HojaVidrioItem[])
        : [],
      obrasAprobadas: Array.isArray(parsed.obrasAprobadas)
        ? (parsed.obrasAprobadas as ObraAprobadaApartado[])
        : [],
      sobrantes: Array.isArray(parsed.sobrantes) ? (parsed.sobrantes as SobranteItem[]) : [],
      sobrantesVidrio: Array.isArray(parsed.sobrantesVidrio)
        ? (parsed.sobrantesVidrio as SobranteVidrioItem[])
        : [],
      formulas: Array.isArray(parsed.formulas)
        ? (parsed.formulas as FormulaPersonalizada[])
        : [],
      notas: Array.isArray(parsed.notas) ? (parsed.notas as NotaObra[]) : [],
      clientes: Array.isArray(parsed.clientes) ? (parsed.clientes as ClienteGuardado[]) : [],
      licenciaRef:
        parsed.licenciaRef && typeof parsed.licenciaRef === 'object'
          ? (parsed.licenciaRef as WorkshopSyncLicenseReference)
          : { deviceId: '' },
    };
  } catch {
    return null;
  }
}

export function persistMergedWorkshopState(next: WorkshopSyncLocalState): void {
  saveTaller(next.taller);
  saveCotizacionesGuardadas(next.cotizacionesGuardadas);
  saveHoja(next.hoja);
  saveHistorial(next.historial);
  savePagosTaller(next.pagosTaller);
  saveGastosTaller(next.gastosTaller);
  saveInventario(next.inventario);
  saveInventarioHerrajes(next.inventarioHerrajes);
  saveHojasVidrio(next.hojasVidrio);
  saveObrasAprobadas(next.obrasAprobadas);
  saveSobrantes(next.sobrantes);
  saveSobrantesVidrio(next.sobrantesVidrio);
  saveFormulas(next.formulas);
  saveNotas(next.notas);
  saveClientes(next.clientes);

  if (typeof localStorage !== 'undefined') {
    try {
      const currentSeq = Number(localStorage.getItem(KEYS.FINANZAS_RECIBO_SEQ) || 0) || 0;
      if (next.reciboSeq > currentSeq) {
        localStorage.setItem(KEYS.FINANZAS_RECIBO_SEQ, String(next.reciboSeq));
      }
    } catch {
      // ignore
    }
  }

  notifyFinanzasUpdated();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
  }
}

export function loadWorkshopSyncMeta(): WorkshopSyncMeta | null {
  if (typeof localStorage === 'undefined') return null;
  return safeJsonParse<WorkshopSyncMeta | null>(
    localStorage.getItem(WORKSHOP_SYNC_META_KEY),
    null
  );
}

function saveWorkshopSyncMeta(meta: WorkshopSyncMeta): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(WORKSHOP_SYNC_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore
  }
}

function serializeForCloudLimit(payload: WorkshopSyncBackupPayload): string {
  const MAX_BYTES = 820_000;
  let json = JSON.stringify(payload);
  if (json.length <= MAX_BYTES) return json;

  // Si excede 820 KB por imágenes grandes en notas/logo, compactamos solo fotos pesadas conservando datos y firmas
  const compact: WorkshopSyncBackupPayload = {
    ...payload,
    notas: payload.notas.map((n) => ({ ...n, fotoDataUrl: undefined })),
  };
  json = JSON.stringify(compact);
  if (json.length <= MAX_BYTES) return json;

  const leaner: WorkshopSyncBackupPayload = {
    ...compact,
    taller: { ...compact.taller, logoDataUrl: '' },
    firmas: { recibosFirmas: compact.firmas.recibosFirmas },
  };
  json = JSON.stringify(leaner);
  if (json.length <= MAX_BYTES) return json;

  const minimal: WorkshopSyncBackupPayload = {
    ...leaner,
    cotizacionesGuardadas: leaner.cotizacionesGuardadas.slice(0, 120),
    historial: leaner.historial.slice(0, 120),
    pagosTaller: leaner.pagosTaller.slice(0, 200),
  };
  return JSON.stringify(minimal).slice(0, MAX_BYTES);
}

export async function syncWorkshopBackupToCloud(
  payload?: WorkshopSyncBackupPayload
): Promise<{ ok: boolean; syncedAt?: number; reason?: string }> {
  if (!isFirebaseSignedIn() || !auth.currentUser?.uid) {
    return { ok: false, reason: 'no_session' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, reason: 'offline' };
  }

  try {
    const uid = auth.currentUser.uid;
    const snap = payload ?? collectWorkshopSyncBackup();
    const backupJson = serializeForCloudLimit(snap);
    const now = Date.now();
    await setDoc(
      doc(db, WORKSHOP_SYNC_COLLECTION, uid),
      {
        uid,
        deviceId: snap.sourceDeviceId.slice(0, 64),
        appVersion: APP_VERSION,
        schemaVersion: WORKSHOP_BACKUP_SCHEMA_VERSION,
        backupJson,
        updatedAt: now,
      },
      { merge: true }
    );
    saveWorkshopSyncMeta({ lastSyncedAt: now, mode: 'cloud', uid });
    return { ok: true, syncedAt: now };
  } catch {
    return { ok: false, reason: 'cloud_error' };
  }
}

export async function restoreWorkshopBackupFromCloud(
  localOverride?: WorkshopSyncLocalState
): Promise<{
  ok: boolean;
  mergedState?: WorkshopSyncLocalState;
  summary?: WorkshopMergeSummary;
  reason?: string;
}> {
  if (!isFirebaseSignedIn() || !auth.currentUser?.uid) {
    return { ok: false, reason: 'no_session' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, reason: 'offline' };
  }

  try {
    const uid = auth.currentUser.uid;
    const docSnap = await getDoc(doc(db, WORKSHOP_SYNC_COLLECTION, uid));
    if (!docSnap.exists()) {
      return { ok: false, reason: 'not_found' };
    }
    const data = docSnap.data() as { backupJson?: string };
    if (!data || typeof data.backupJson !== 'string' || !data.backupJson.trim()) {
      return { ok: false, reason: 'empty_backup' };
    }
    const parsed = parseWorkshopSyncBackup(data.backupJson);
    if (!parsed) {
      return { ok: false, reason: 'invalid_backup' };
    }

    const currentLocal: WorkshopSyncLocalState = localOverride ?? {
      deviceId: getOrCreateDeviceId(),
      licencia: loadLicencia(),
      taller: loadTaller(),
      cotizacionesGuardadas: loadCotizacionesGuardadas(),
      hoja: loadHoja(),
      historial: loadHistorial(),
      pagosTaller: loadPagosTaller(),
      gastosTaller: loadGastosTaller(),
      reciboSeq:
        typeof localStorage !== 'undefined'
          ? Number(localStorage.getItem(KEYS.FINANZAS_RECIBO_SEQ) || 0) || 0
          : 0,
      inventario: loadInventario(),
      inventarioHerrajes: loadInventarioHerrajes(),
      hojasVidrio: loadHojasVidrio(),
      obrasAprobadas: loadObrasAprobadas(),
      sobrantes: loadSobrantes(),
      sobrantesVidrio: loadSobrantesVidrio(),
      formulas: loadFormulas(),
      notas: loadNotas(),
      clientes: loadClientes(),
    };

    const { nextState, summary } = mergeWorkshopBackupSafe(currentLocal, parsed);
    persistMergedWorkshopState(nextState);
    saveWorkshopSyncMeta({ lastSyncedAt: Date.now(), mode: 'cloud_restore', uid });
    return { ok: true, mergedState: nextState, summary };
  } catch {
    return { ok: false, reason: 'cloud_error' };
  }
}

export function exportWorkshopBackupJsonFile(payload?: WorkshopSyncBackupPayload): {
  filename: string;
  payload: WorkshopSyncBackupPayload;
} {
  const snap = payload ?? collectWorkshopSyncBackup();
  const filename = `aluminero-respaldo-completo-${new Date().toISOString().slice(0, 10)}.json`;
  if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const json = JSON.stringify(snap, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  saveWorkshopSyncMeta({ lastSyncedAt: Date.now(), mode: 'json_export' });
  return { filename, payload: snap };
}

export function restoreWorkshopBackupFromJsonText(
  rawJson: string,
  localOverride?: WorkshopSyncLocalState
): {
  ok: boolean;
  mergedState?: WorkshopSyncLocalState;
  summary?: WorkshopMergeSummary;
  error?: string;
} {
  const parsed = parseWorkshopSyncBackup(rawJson);
  if (!parsed) {
    return { ok: false, error: 'El archivo seleccionado no es un respaldo válido de Aluminero Pro.' };
  }
  const currentLocal: WorkshopSyncLocalState = localOverride ?? {
    deviceId: getOrCreateDeviceId(),
    licencia: loadLicencia(),
    taller: loadTaller(),
    cotizacionesGuardadas: loadCotizacionesGuardadas(),
    hoja: loadHoja(),
    historial: loadHistorial(),
    pagosTaller: loadPagosTaller(),
    gastosTaller: loadGastosTaller(),
    reciboSeq:
      typeof localStorage !== 'undefined'
        ? Number(localStorage.getItem(KEYS.FINANZAS_RECIBO_SEQ) || 0) || 0
        : 0,
    inventario: loadInventario(),
    inventarioHerrajes: loadInventarioHerrajes(),
    hojasVidrio: loadHojasVidrio(),
    obrasAprobadas: loadObrasAprobadas(),
    sobrantes: loadSobrantes(),
    sobrantesVidrio: loadSobrantesVidrio(),
    formulas: loadFormulas(),
    notas: loadNotas(),
    clientes: loadClientes(),
  };

  const { nextState, summary } = mergeWorkshopBackupSafe(currentLocal, parsed);
  persistMergedWorkshopState(nextState);
  saveWorkshopSyncMeta({ lastSyncedAt: Date.now(), mode: 'json_restore' });
  return { ok: true, mergedState: nextState, summary };
}

let bgSyncTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Programa una sincronización silenciosa y no bloqueante en segundo plano
 * cuando el usuario tiene sesión iniciada.
 */
export function scheduleWorkshopBackgroundSync(
  overrides?: Partial<WorkshopSyncLocalState>,
  delayMs: number = 4500
): void {
  if (!isFirebaseSignedIn() || !auth.currentUser?.uid) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (bgSyncTimer !== null) {
    clearTimeout(bgSyncTimer);
  }
  bgSyncTimer = setTimeout(() => {
    bgSyncTimer = null;
    const snap = collectWorkshopSyncBackup(overrides);
    void syncWorkshopBackupToCloud(snap);
  }, Math.max(500, delayMs));
}
