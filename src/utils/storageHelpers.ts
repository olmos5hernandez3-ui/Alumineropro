import {
  AdminMessageItem,
  AjusteDescuentosConfig,
  AperturaVentanaId,
  cloneHomeMenuLayout,
  ColorId,
  ColorPerfilAjusteId,
  DEFAULT_HOME_MENU_LAYOUT,
  DEFAULT_INVENTARIO_MIN_THRESHOLD,
  HomeMenuLayout,
  InventarioAlertasMap,
  LineaId,
  loadInventoryMinThreshold,
  normalizeDeviceIdInput,
  normalizeHomeMenuLayout,
  OptimizadorConfig,
  PartidaObra,
  PerfilCatalogoId,
  ReferencePricesDoc,
  sanitizeInventoryMinThreshold,
  saveInventoryMinThreshold,
  ToleranciasCorte,
} from './alumineroLogic';
import type { CotizacionReminder } from './pushReminders';
import { DEFAULT_CATALOG_VIGENCIA_LABEL } from './catalogMetadata';
import {
  formatEstadoMunicipio,
  inferEstadoFromUbicacion,
  normalizeEstadoMexico,
} from './mexicoStates';
import {
  normalizeAdminKeysList,
  normalizeContratoCliente,
  normalizeCotizacionesGuardadasList,
  normalizeFormulasList,
  normalizeHistorialList,
  normalizeHojaState,
  normalizeHojasVidrioList,
  normalizeLicenciaState,
  normalizeNotasList,
  normalizeNumberRecord,
  normalizeObrasAprobadasList,
  normalizePerfilFotosMap,
  normalizeSobrantesList,
  normalizeSobrantesVidrioList,
  normalizeTallerTarifasBase,
  safeNumber,
  safeRecord,
  safeString,
} from './safeHydration';

import {
  buildCatalogGlobalMetaPayload,
  CATALOG_GLOBAL_CACHE_STORAGE_KEY,
  CATALOG_GLOBAL_COLLECTION,
  CATALOG_GLOBAL_META_DOC_ID,
  CATALOG_VERSION_STORAGE_KEY,
  computeNextCatalogVersion,
  DEFAULT_CATALOG_VERSION,
  parseCatalogVersionNumber,
  type CatalogGlobalCacheSnapshot,
  type CatalogGlobalMetaDoc,
} from './catalogGlobalLogic';
import {
  readSmartCache,
  readSmartCacheSync,
  writeSmartCache,
} from './smartFirestoreCache';

export {
  DEFAULT_CATALOG_VIGENCIA_LABEL,
  CATALOG_VERSION_STORAGE_KEY,
  DEFAULT_CATALOG_VERSION,
};

export const KEYS = {
  DEVICE_ID: 'aluminero_device_id_v1',
  LICENCIA: 'aluminero_licencia_v1',
  TALLER: 'aluminero_taller_v1',
  HOJA: 'aluminero_hoja_v1',
  INVENTARIO: 'aluminero_inventario_v1',
  INVENTARIO_HERRAJES: 'aluminero_inv_herrajes_v1',
  INVENTARIO_SOBRANTES: 'aluminero_sobrantes_v1',
  INVENTARIO_SOBRANTES_VIDRIO: 'aluminero_sobrantes_vidrio_v1',
  COMPROMETIDOS: 'aluminero_comprometidos_v1',
  OBRAS_APROBADAS: 'aluminero_obras_aprobadas_v1',
  NOTAS: 'aluminero_notas_v1',
  HISTORIAL: 'aluminero_historial_v1',
  FORMULAS: 'aluminero_formulas_v1',
  PERFIL_FOTOS: 'aluminero_perfil_fotos_v1',
  ADMIN_KEYS: 'aluminero_admin_keys_v1',
  ADMIN_KEYS_DELETED: 'aluminero_deleted_admin_keys_v1',
  REVOKED_DEVICES: 'aluminero_revoked_devices_v1',
  CLOUD_ACCOUNT: 'aluminero_cloud_account_v1',
  THEME: 'aluminero_theme_v1',
  ADMIN_PWD_OVERRIDE: 'aluminero_admin_pwd_v2',
  SUGERENCIAS_WA: 'aluminero_wa_sugerencias_v1',
  TRABAJOS_ANTES_DESPUES: 'aluminero_antes_despues_v1',
  TRIAL_START: 'aluminero_trial_start_v1',
  TRIAL_REVOKED: 'aluminero_trial_revoked_v1',
  ACCESS_BLOCKED: 'aluminero_access_blocked_v1',
  INVENTARIO_VIDRIOS: 'aluminero_inv_vidrios_v1',
  CONTRATO_CLIENTE: 'aluminero_contrato_cliente_v1',
  CONTRATO_FOLIO: 'aluminero_contrato_folio_v1',
  COT_COUNTER: 'aluminero_cot_counter_v1',
  COT_ACTUAL: 'aluminero_cot_actual_v1',
  COTIZACIONES_HISTORIAL: 'aluminero_cotizaciones_v1',
  CLIENTES: 'aluminero_clientes_v1',
  REFERRAL_SENDER_NAME: 'aluminero_ref_sender_v1',
  SAVED_COLLEAGUE_REFERRAL: 'aluminero_saved_referral_v1',
  PROMO_COUNT_CACHE: 'aluminero_promo_count_cache_v1',
  RECORDATORIOS: 'aluminero_recordatorios_cotizacion_v1',
  REFERRALS_HISTORY: 'aluminero_referrals_history_v1',
  SKIN: 'aluminero_skin_v1',
  SKIN_VARIANT: 'aluminero_skin_variant_v1',
  LEGAL_DISCLAIMER_ACCEPTED: 'aluminero_legal_disclaimer_accepted_v1',
  PROMO_COLEGA_USAGE: 'aluminero_promo_colega_usage_v1',
  TUTORIAL_SEEN: 'aluminero_guided_tutorial_seen_v1',
  ASSISTANT_QUOTA: 'aluminero_assistant_daily_quota_v1',
  TUTORIAL_VIDEOS_CACHE: 'aluminero_tutorial_videos_cache_v1',
  TERMS_ACCEPTED_AT: 'aluminero_terms_accepted_at_v1',
  READ_ADMIN_MESSAGES: 'aluminero_read_admin_messages_v1',
  REFERENCE_PRICES_CACHE: 'aluminero_reference_prices_cache_v1',
  ADMIN_MESSAGES_CACHE: 'aluminero_admin_messages_cache_v1',
  HOME_MENU_LAYOUT: 'aluminero_home_menu_layout_v1',
  CATALOG_VIGENCIA_LABEL: 'aluminero_catalog_vigencia_v1',
  CATALOG_VERSION: CATALOG_VERSION_STORAGE_KEY,
  CATALOG_GLOBAL_CACHE: CATALOG_GLOBAL_CACHE_STORAGE_KEY,
  REFERRAL_5D_BONUS: 'aluminero_referral_5d_bonus_v1',
  INVENTARIO_ALERTAS: 'aluminero_inv_alertas_v1',
  CORTESIAS_VITALICIAS: 'aluminero_cortesias_vitalicias_v1',
  FINANZAS_PAGOS: 'aluminero_finanzas_pagos_v1',
  FINANZAS_GASTOS: 'aluminero_finanzas_gastos_v1',
  FINANZAS_RECIBO_SEQ: 'aluminero_recibo_seq_v1',
};

export const REFERRED_BY_ID_STORAGE_KEY = 'referred_by_id';

export type ResolvedAppTheme = 'light' | 'dark';
export type AppTheme = 'light' | 'dark' | 'system';

export interface LicenciaState {
  active: boolean;
  plan?: 'gratis' | 'pro' | 'vitalicia';
  planCode: string;
  planLabel: string;
  expiresAt: number | null;
  activatedAt: number;
  activatedKey?: string;
  adminAssigned?: boolean;
  linkedEmail?: string;
  tipo?: 'pagado' | 'prueba_gratis';
  cortesia?: boolean;
  isVitalicia?: boolean;
  isPro?: boolean;
}

export interface CortesiaVitaliciaRecord {
  deviceId: string;
  plan: 'vitalicia';
  tipo: 'prueba_gratis';
  active: true;
  key: string;
  nota: string;
  updatedAt: number;
}

export interface AdminKeyRecord {
  id: string;
  cliente: string;
  deviceId: string;
  planLabel: string;
  dias: number | null;
  key: string;
  createdAt: number;
  expiresAt: number | null;
  revoked?: boolean;
  revokedAt?: number | null;
  linkedEmail?: string;
  tipo?: 'pagado' | 'prueba_gratis';
}

export interface CloudAccountSession {
  email: string;
  sessionToken: string;
  linkedDeviceId: string;
  lastBackedUpAt: number | null;
}

export interface CloudAccountBackupPayload {
  licencia: LicenciaState | null;
  hoja: HojaState;
  historial: HistorialItem[];
  cotizacionesGuardadas?: CotizacionGuardada[];
  contratoCliente?: ContratoClienteInfo;
  inventario: Record<string, number>;
  inventarioHerrajes: Record<string, number>;
  sobrantes: SobranteItem[];
  sobrantesVidrio?: SobranteVidrioItem[];
  hojasVidrio: HojaVidrioItem[];
  obrasAprobadas: ObraAprobadaApartado[];
  notas?: NotaObra[];
  formulas?: FormulaPersonalizada[];
  homeMenuLayout?: HomeMenuLayout;
  pagosTaller?: unknown[];
  gastosTaller?: unknown[];
  updatedAt: number;
}

export type PdfHeaderColorId = 'navy' | 'blue' | 'slate' | 'emerald' | 'charcoal';
export type PdfLogoAlign = 'left' | 'center' | 'right';

export interface PdfHeaderConfig {
  mostrarLogo?: boolean;
  mostrarContacto?: boolean;
  eslogan?: string;
  email?: string;
  sitioWeb?: string;
  rfc?: string;
  colorTema?: PdfHeaderColorId;
  tituloCotizacion?: string;
  logoZoomPct?: number;
  logoAlign?: PdfLogoAlign;
}

export interface TallerConfig {
  nombre: string;
  responsable?: string;
  correo?: string;
  tel: string;
  estado?: string;
  municipio?: string;
  ubicacion?: string;
  clienteDefault: string;
  logoDataUrl: string;
  descDistribuidorPct: number;
  precioListaTramo: number;
  utilidadManoObraPct?: number;
  tarifasBase: Partial<Record<LineaId, number>>;
  rellenoPreciosM2?: Record<string, number>;
  herrajesPrecios?: Record<string, number>;
  preciosPorAcabado?: Record<string, number>;
  ajustesColorPerfilPct?: Partial<Record<ColorPerfilAjusteId, number>>;
  inventarioPreciosUnitarios?: Record<string, number>;
  ajusteDescuentos?: Partial<AjusteDescuentosConfig>;
  toleranciasPorLinea?: Partial<Record<LineaId, ToleranciasCorte>>;
  optimizador?: Partial<OptimizadorConfig>;
  stockMinimoPerfiles?: number;
  inventarioAlertas?: InventarioAlertasMap;
  ivaPorDefecto?: boolean;
  termsAcceptedAt?: number | null;
  pdfHeader?: PdfHeaderConfig;
  banco?: string;
  titularCuenta?: string;
  clabeTarjeta?: string;
  anticipoDefaultPct?: number;
}

export interface RegisteredUserLocalProfile {
  uid: string;
  nombreCompleto: string;
  correo: string;
  authProvider: 'google' | 'manual';
  registeredAt: number;
  termsAcceptedAt: number;
}

export interface PartidaObraExtended extends PartidaObra {
  notas?: string;
  fotoDataUrl?: string;
  origenEscanerIa?: boolean;
  distribucionHojas?: string;
  fijoSuperior?: { activo: boolean; alto: number; divisiones?: number };
  fijoInferior?: { activo: boolean; alto: number; divisiones?: number };
  fijoIzquierdo?: { activo: boolean; ancho: number; divisiones?: number };
  fijoDerecho?: { activo: boolean; ancho: number; divisiones?: number };
  hojasDetalle?: Array<{ tipo: 'O' | 'X' | 'P' | 'AI' | 'AD'; ancho: number }>;
}

export interface HojaState {
  proyecto: string;
  clienteTel?: string;
  clienteDir?: string;
  partidas: PartidaObraExtended[];
  descuentoPct: number;
  incluirIva: boolean;
  vigenciaDias?: number;
  anticipoPct?: number;
  tiempoEntrega?: string;
  incluirFotosPdf?: boolean;
}

export interface NotaObra {
  id: string;
  titulo: string;
  texto: string;
  fecha: string;
  fotoDataUrl?: string;
  lineaHint?: LineaId;
  aperturaHint?: AperturaVentanaId;
  anchoCm?: number;
  altoCm?: number;
}

export interface HistorialItem {
  id: string;
  referencia: string;
  fecha: string;
  linea: LineaId;
  anchoCm: number;
  altoCm: number;
  color: ColorId;
  cantidad: number;
  total: number;
}

export interface FormulaPersonalizada {
  id: string;
  nombre: string;
  linea: LineaId;
  tolerancias: {
    marcoH: number;
    hojaV: number;
    hojaH: number;
    vidAncho: number;
    vidAlto: number;
  };
}

export interface ObraAprobadaApartado {
  id: string;
  proyecto: string;
  key: string;
  linea: LineaId;
  perfilId: PerfilCatalogoId;
  color: ColorId;
  tramos: number;
  fecha: string;
  cotizacionFolio?: string;
  estado?: 'comprometido' | 'aprobado';
}

export interface SobranteItem {
  id: string;
  folioEtiqueta?: string;
  marca?: string;
  linea: LineaId;
  perfilId: PerfilCatalogoId;
  clavePerfil?: string;
  perfilNombre?: string;
  color: ColorId;
  largoM: number;
  unidadCaptura?: 'cm' | 'mm';
  cantidad: number;
  ubicacionTaller?: string;
  comprometidoFolio?: string;
  comprometidoCliente?: string;
  comprometidoAt?: number;
  nota?: string;
  fecha: string;
}

export interface SobranteVidrioItem {
  id: string;
  folioEtiqueta: string;
  tipo: string;
  espesorMm: number;
  acabadoColor: string;
  baseCm: number;
  alturaCm: number;
  unidadCaptura?: 'cm' | 'mm';
  cantidad: number;
  ubicacionTaller?: string;
  comprometidoFolio?: string;
  comprometidoCliente?: string;
  comprometidoAt?: number;
  nota?: string;
  fecha: string;
}

export type HojaCategoriaId = 'vidrio' | 'templado' | 'espejo' | 'plastico';

export interface HojaVidrioItem {
  id: string;
  categoria?: HojaCategoriaId;
  tono?: string;
  tipoNombre: string;
  espesorMm: number;
  anchoCm: number;
  altoCm: number;
  cantidad: number;
  nota?: string;
  fecha: string;
}

export interface ContratoClienteInfo {
  nombre: string;
  telefono: string;
  direccion: string;
  vigenciaDias: number;
  anticipoPct: number;
  anticipoRecibido?: number;
  fechaEntregaEstimada?: string;
  folio?: string;
  clausulaVigencia?: string;
  clausulaAnticipo?: string;
  clausulaEntrega?: string;
  clausulaCondicionesVano?: string;
  clausulaGarantia?: string;
}

export type PerfilFotosMap = Record<string, string>;

export interface TrabajoAntesDespuesItem {
  id: string;
  titulo: string;
  descripcion: string;
  lineaNombre: string;
  autor?: string;
  antesImgUrl?: string;
  despuesImgUrl?: string;
  presetVariant?: 'ventana3' | 'puerta-europea' | 'cancel-bano';
  fecha: string;
  aprobado: boolean;
  esPersonal?: boolean;
}

export interface AlumineroBackupPayload {
  app: 'Aluminero Pro';
  version: number;
  exportedAt: string;
  perfilFotos: PerfilFotosMap;
  notas?: NotaObra[];
  taller?: TallerConfig;
  formulas?: FormulaPersonalizada[];
  inventario?: Record<string, number>;
  inventarioHerrajes?: Record<string, number>;
  sobrantes?: SobranteItem[];
  hojasVidrio?: HojaVidrioItem[];
  obrasAprobadas?: ObraAprobadaApartado[];
  historial?: HistorialItem[];
  sugerenciasWhatsapp?: string;
  trabajosAntesDespues?: TrabajoAntesDespuesItem[];
  recordatorios?: CotizacionReminder[];
  pagosTaller?: unknown[];
  gastosTaller?: unknown[];
}

export function makePerfilFotoKey(perfilId: PerfilCatalogoId, lineaId?: LineaId | 'all'): string {
  if (lineaId && lineaId !== 'all') {
    return `${lineaId}__${perfilId}`;
  }
  return perfilId;
}

export function getPerfilFotoUrl(
  fotos: PerfilFotosMap,
  perfilId: PerfilCatalogoId,
  lineaId?: LineaId
): string | undefined {
  if (lineaId) {
    const specific = fotos[`${lineaId}__${perfilId}`];
    if (specific) return specific;
  }
  if (fotos[perfilId]) return fotos[perfilId];
  const prefixMatch = Object.entries(fotos).find(([k]) => k.endsWith(`__${perfilId}`));
  return prefixMatch ? prefixMatch[1] : undefined;
}

export function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || parsed === undefined) {
      return fallback;
    }
    if (Array.isArray(fallback) && !Array.isArray(parsed)) {
      return fallback;
    }
    if (
      fallback !== null &&
      typeof fallback === 'object' &&
      !Array.isArray(fallback) &&
      (typeof parsed !== 'object' || Array.isArray(parsed))
    ) {
      return fallback;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

function safeStorageGet(key: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function getOrCreateDeviceId(): string {
  const existing = safeStorageGet(KEYS.DEVICE_ID);
  if (existing) return existing;
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  const id = `ALM-${suffix}`;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(KEYS.DEVICE_ID, id);
    } catch {
      // ignore storage errors
    }
  }
  return id;
}

export function loadRawLicenciaRecord(): Record<string, unknown> | null {
  try {
    const parsed = safeJsonParse<unknown>(safeStorageGet(KEYS.LICENCIA), null);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export function loadLicencia(): LicenciaState | null {
  try {
    const parsed = safeJsonParse<unknown>(safeStorageGet(KEYS.LICENCIA), null);
    return normalizeLicenciaState(parsed);
  } catch {
    return null;
  }
}

export function saveLicencia(lic: LicenciaState | null): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (!lic) {
      localStorage.removeItem(KEYS.LICENCIA);
    } else {
      localStorage.setItem(KEYS.LICENCIA, JSON.stringify(lic));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function loadCortesiasVitalicias(): Record<string, CortesiaVitaliciaRecord> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const parsed = safeJsonParse<unknown>(safeStorageGet(KEYS.CORTESIAS_VITALICIAS), {});
    const rec = safeRecord(parsed);
    const out: Record<string, CortesiaVitaliciaRecord> = {};
    for (const [k, v] of Object.entries(rec)) {
      const obj = safeRecord(v);
      const devId = safeString(obj.deviceId || k, '').trim().toUpperCase();
      if (!devId) continue;
      out[devId] = {
        deviceId: devId,
        plan: 'vitalicia',
        tipo: 'prueba_gratis',
        active: true,
        key: safeString(obj.key, '').trim().toUpperCase(),
        nota: safeString(obj.nota, 'Prueba interna / Cortesía').trim(),
        updatedAt: safeNumber(obj.updatedAt, Date.now()),
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveCortesiaVitalicia(record: CortesiaVitaliciaRecord): Record<string, CortesiaVitaliciaRecord> {
  const current = loadCortesiasVitalicias();
  const normId = record.deviceId.trim().toUpperCase();
  const next: Record<string, CortesiaVitaliciaRecord> = {
    ...current,
    [normId]: {
      ...record,
      deviceId: normId,
      plan: 'vitalicia',
      tipo: 'prueba_gratis',
      active: true,
    },
  };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(KEYS.CORTESIAS_VITALICIAS, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function clearTrialStart(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(KEYS.TRIAL_START);
  } catch {
    // ignorar si localStorage no permite escritura
  }
}

export const DEFAULT_PDF_HEADER: Required<PdfHeaderConfig> = {
  mostrarLogo: true,
  mostrarContacto: true,
  eslogan: '',
  email: '',
  sitioWeb: '',
  rfc: '',
  colorTema: 'navy',
  tituloCotizacion: '',
  logoZoomPct: 100,
  logoAlign: 'left',
};

export function sanitizeInventarioAlertasMap(raw: unknown): InventarioAlertasMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: InventarioAlertasMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k || !v || typeof v !== 'object' || Array.isArray(v)) continue;
    const obj = v as Record<string, unknown>;
    const frecuente = Boolean(obj.frecuente);
    const minStock = sanitizeInventoryMinThreshold(obj.minStock);
    if (frecuente || minStock > 0) {
      clean[k] = {
        ...(frecuente ? { frecuente: true } : {}),
        ...(minStock > 0 ? { minStock } : {}),
      };
    }
  }
  return clean;
}

export function loadInventarioAlertas(): InventarioAlertasMap {
  if (typeof localStorage === 'undefined') return {};
  try {
    return sanitizeInventarioAlertasMap(
      safeJsonParse<unknown>(safeStorageGet(KEYS.INVENTARIO_ALERTAS), {})
    );
  } catch {
    return {};
  }
}

export function saveInventarioAlertas(map: InventarioAlertasMap): InventarioAlertasMap {
  const clean = sanitizeInventarioAlertasMap(map);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(KEYS.INVENTARIO_ALERTAS, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export const DEFAULT_TALLER: TallerConfig = {
  nombre: '',
  responsable: '',
  tel: '',
  estado: '',
  municipio: '',
  ubicacion: '',
  clienteDefault: '',
  logoDataUrl: '',
  descDistribuidorPct: 15,
  precioListaTramo: 850,
  tarifasBase: {},
  rellenoPreciosM2: {},
  herrajesPrecios: {},
  ajustesColorPerfilPct: {},
  ajusteDescuentos: {},
  toleranciasPorLinea: {},
  optimizador: {},
  stockMinimoPerfiles: DEFAULT_INVENTARIO_MIN_THRESHOLD,
  inventarioAlertas: {},
  ivaPorDefecto: false,
  termsAcceptedAt: null,
  pdfHeader: { ...DEFAULT_PDF_HEADER },
  banco: '',
  titularCuenta: '',
  clabeTarjeta: '',
  anticipoDefaultPct: 50,
};

export function sanitizeAnticipoPct(value: unknown, fallback = 50): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return Math.max(0, Math.min(100, Math.round(fallback)));
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function loadTaller(): TallerConfig {
  try {
    const rawSaved = safeJsonParse<unknown>(safeStorageGet(KEYS.TALLER), {});
    const saved = safeRecord(rawSaved) as Partial<TallerConfig>;
    const resolvedStockMin = sanitizeInventoryMinThreshold(
      saved.stockMinimoPerfiles ?? loadInventoryMinThreshold()
    );
    const resolvedAlertas = sanitizeInventarioAlertasMap(
      saved.inventarioAlertas ?? loadInventarioAlertas()
    );
    const resolvedEstado =
      normalizeEstadoMexico(typeof saved.estado === 'string' ? saved.estado : '') ||
      inferEstadoFromUbicacion(typeof saved.ubicacion === 'string' ? saved.ubicacion : '');
    const resolvedMunicipio = safeString(saved.municipio, '').trim();
    const resolvedUbicacion =
      safeString(saved.ubicacion, '').trim() ||
      formatEstadoMunicipio(resolvedEstado, resolvedMunicipio);
    return {
      ...DEFAULT_TALLER,
      ...saved,
      nombre: safeString(saved.nombre, ''),
      responsable: safeString(saved.responsable, ''),
      correo: typeof saved.correo === 'string' ? saved.correo : '',
      tel: safeString(saved.tel, ''),
      estado: resolvedEstado,
      municipio: resolvedMunicipio,
      ubicacion: resolvedUbicacion,
      clienteDefault: safeString(saved.clienteDefault, ''),
      logoDataUrl: safeString(saved.logoDataUrl, '', 500_000),
      descDistribuidorPct: safeNumber(saved.descDistribuidorPct, DEFAULT_TALLER.descDistribuidorPct),
      precioListaTramo: safeNumber(saved.precioListaTramo, DEFAULT_TALLER.precioListaTramo),
      utilidadManoObraPct:
        saved.utilidadManoObraPct !== undefined
          ? safeNumber(saved.utilidadManoObraPct, 0)
          : undefined,
      tarifasBase: normalizeTallerTarifasBase(saved.tarifasBase),
      rellenoPreciosM2: normalizeNumberRecord(saved.rellenoPreciosM2),
      herrajesPrecios: normalizeNumberRecord(saved.herrajesPrecios),
      preciosPorAcabado: normalizeNumberRecord(saved.preciosPorAcabado),
      ajustesColorPerfilPct: normalizeNumberRecord(saved.ajustesColorPerfilPct) as Partial<
        Record<ColorPerfilAjusteId, number>
      >,
      inventarioPreciosUnitarios: normalizeNumberRecord(saved.inventarioPreciosUnitarios),
      ajusteDescuentos: safeRecord(saved.ajusteDescuentos) as TallerConfig['ajusteDescuentos'],
      toleranciasPorLinea: safeRecord(saved.toleranciasPorLinea) as TallerConfig['toleranciasPorLinea'],
      optimizador: safeRecord(saved.optimizador) as TallerConfig['optimizador'],
      banco: safeString(saved.banco, '').trim().slice(0, 80),
      titularCuenta: safeString(saved.titularCuenta, '').trim().slice(0, 140),
      clabeTarjeta: safeString(saved.clabeTarjeta, '').trim().slice(0, 32),
      anticipoDefaultPct: sanitizeAnticipoPct(
        saved.anticipoDefaultPct,
        DEFAULT_TALLER.anticipoDefaultPct ?? 50
      ),
      stockMinimoPerfiles: resolvedStockMin,
      inventarioAlertas: resolvedAlertas,
      ivaPorDefecto: Boolean(saved.ivaPorDefecto),
      termsAcceptedAt:
        typeof saved.termsAcceptedAt === 'number' && Number.isFinite(saved.termsAcceptedAt)
          ? saved.termsAcceptedAt
          : null,
      pdfHeader: {
        ...DEFAULT_PDF_HEADER,
        ...safeRecord(saved.pdfHeader),
      },
    };
  } catch {
    return {
      ...DEFAULT_TALLER,
      tarifasBase: {},
      rellenoPreciosM2: {},
      herrajesPrecios: {},
      ajusteDescuentos: {},
      toleranciasPorLinea: {},
      optimizador: {},
      inventarioAlertas: {},
      pdfHeader: { ...DEFAULT_PDF_HEADER },
    };
  }
}

export function saveTaller(t: TallerConfig): void {
  const cleanStockMin = sanitizeInventoryMinThreshold(
    t.stockMinimoPerfiles ?? DEFAULT_INVENTARIO_MIN_THRESHOLD
  );
  const cleanAlertas = saveInventarioAlertas(t.inventarioAlertas ?? {});
  const cleanEstado = normalizeEstadoMexico(t.estado) || inferEstadoFromUbicacion(t.ubicacion);
  const cleanMunicipio = String(t.municipio || '').trim().slice(0, 100);
  const cleanUbicacion =
    String(t.ubicacion || '').trim() || formatEstadoMunicipio(cleanEstado, cleanMunicipio);
  const cleanBanco = String(t.banco || '').trim().slice(0, 80);
  const cleanTitularCuenta = String(t.titularCuenta || '').trim().slice(0, 140);
  const cleanClabeTarjeta = String(t.clabeTarjeta || '').trim().slice(0, 32);
  const cleanAnticipoDefaultPct = sanitizeAnticipoPct(
    t.anticipoDefaultPct,
    DEFAULT_TALLER.anticipoDefaultPct ?? 50
  );
  saveInventoryMinThreshold(cleanStockMin);
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      KEYS.TALLER,
      JSON.stringify({
        ...t,
        estado: cleanEstado,
        municipio: cleanMunicipio,
        ubicacion: cleanUbicacion,
        banco: cleanBanco,
        titularCuenta: cleanTitularCuenta,
        clabeTarjeta: cleanClabeTarjeta,
        anticipoDefaultPct: cleanAnticipoDefaultPct,
        stockMinimoPerfiles: cleanStockMin,
        inventarioAlertas: cleanAlertas,
      })
    );
  } catch {
    // ignore storage quota/security errors
  }
}

export const DEFAULT_HOJA_CONDITIONS = {
  vigenciaDias: 8,
  anticipoPct: 50,
  tiempoEntrega: '5 a 7 días hábiles',
};

export function loadHoja(defaultAnticipoPct?: number): HojaState {
  const effectiveConditions = {
    ...DEFAULT_HOJA_CONDITIONS,
    anticipoPct: sanitizeAnticipoPct(
      defaultAnticipoPct,
      DEFAULT_HOJA_CONDITIONS.anticipoPct
    ),
  };
  try {
    const saved = safeJsonParse<unknown>(safeStorageGet(KEYS.HOJA), {});
    return normalizeHojaState(saved, effectiveConditions);
  } catch {
    return normalizeHojaState({}, effectiveConditions);
  }
}

export function saveHoja(h: HojaState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.HOJA, JSON.stringify(h));
  } catch {
    // ignore storage quota errors
  }
}

export function loadInventario(): Record<string, number> {
  try {
    return normalizeNumberRecord(safeJsonParse<unknown>(safeStorageGet(KEYS.INVENTARIO), {}));
  } catch {
    return {};
  }
}

export function saveInventario(inv: Record<string, number>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.INVENTARIO, JSON.stringify(inv));
  } catch {
    // ignore
  }
}

export function loadInventarioHerrajes(): Record<string, number> {
  try {
    return normalizeNumberRecord(safeJsonParse<unknown>(safeStorageGet(KEYS.INVENTARIO_HERRAJES), {}));
  } catch {
    return {};
  }
}

export function saveInventarioHerrajes(inv: Record<string, number>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.INVENTARIO_HERRAJES, JSON.stringify(inv));
  } catch {
    // ignore
  }
}

export function loadSobrantes(): SobranteItem[] {
  try {
    return normalizeSobrantesList(safeJsonParse<unknown>(safeStorageGet(KEYS.INVENTARIO_SOBRANTES), []));
  } catch {
    return [];
  }
}

export function saveSobrantes(list: SobranteItem[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.INVENTARIO_SOBRANTES, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function loadSobrantesVidrio(): SobranteVidrioItem[] {
  try {
    return normalizeSobrantesVidrioList(
      safeJsonParse<unknown>(safeStorageGet(KEYS.INVENTARIO_SOBRANTES_VIDRIO), [])
    );
  } catch {
    return [];
  }
}

export function saveSobrantesVidrio(list: SobranteVidrioItem[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.INVENTARIO_SOBRANTES_VIDRIO, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function loadHojasVidrio(): HojaVidrioItem[] {
  try {
    return normalizeHojasVidrioList(safeJsonParse<unknown>(safeStorageGet(KEYS.INVENTARIO_VIDRIOS), []));
  } catch {
    return [];
  }
}

export function saveHojasVidrio(list: HojaVidrioItem[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.INVENTARIO_VIDRIOS, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export const DEFAULT_CONTRATO_CLAUSES = {
  anticipo:
    'El anticipo se destina a la compra de material a medida; una vez iniciado el corte no aplican cancelaciones ni cambios de medida sin costo adicional.',
  entrega:
    'La fecha de entrega corre a partir del pago del anticipo y verificación de medidas finales en obra.',
  condicionesVano:
    'El cliente deberá entregar los vanos terminados y libres; trabajos de albañilería o electricidad no están incluidos.',
  garantia:
    'Garantía en mano de obra, sellado hermético y herrajes por uso normal (no cubre rotura de cristales posterior a la entrega).',
};

export const DEFAULT_CONTRATO_CLIENTE: ContratoClienteInfo = {
  nombre: '',
  telefono: '',
  direccion: '',
  vigenciaDias: 15,
  anticipoPct: 50,
  anticipoRecibido: 0,
  fechaEntregaEstimada: '',
  clausulaAnticipo: DEFAULT_CONTRATO_CLAUSES.anticipo,
  clausulaEntrega: DEFAULT_CONTRATO_CLAUSES.entrega,
  clausulaCondicionesVano: DEFAULT_CONTRATO_CLAUSES.condicionesVano,
  clausulaGarantia: DEFAULT_CONTRATO_CLAUSES.garantia,
};

export function loadContratoCliente(): ContratoClienteInfo {
  try {
    const saved = safeJsonParse<unknown>(safeStorageGet(KEYS.CONTRATO_CLIENTE), {});
    return normalizeContratoCliente(saved, DEFAULT_CONTRATO_CLIENTE);
  } catch {
    return { ...DEFAULT_CONTRATO_CLIENTE };
  }
}

export function saveContratoCliente(info: ContratoClienteInfo): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.CONTRATO_CLIENTE, JSON.stringify(info));
  } catch {
    // ignore
  }
}

export function formatContratoFolio(seq: number, year: number = new Date().getFullYear()): string {
  const n = Math.max(1, Math.round(seq));
  return `CONT-${year}-${String(n).padStart(3, '0')}`;
}

export function peekNextContratoFolio(year: number = new Date().getFullYear()): string {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEYS.CONTRATO_FOLIO) : null;
    const parsed = raw ? safeJsonParse<{ year?: number; seq?: number }>(raw, {}) : {};
    const nextSeq = parsed.year === year && typeof parsed.seq === 'number' ? parsed.seq + 1 : 1;
    return formatContratoFolio(nextSeq, year);
  } catch {
    return formatContratoFolio(1, year);
  }
}

export function issueNextContratoFolio(year: number = new Date().getFullYear()): string {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEYS.CONTRATO_FOLIO) : null;
    const parsed = raw ? safeJsonParse<{ year?: number; seq?: number }>(raw, {}) : {};
    const nextSeq = parsed.year === year && typeof parsed.seq === 'number' ? parsed.seq + 1 : 1;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(KEYS.CONTRATO_FOLIO, JSON.stringify({ year, seq: nextSeq }));
    }
    return formatContratoFolio(nextSeq, year);
  } catch {
    return formatContratoFolio(1, year);
  }
}

// ==================== FOLIO DE COTIZACIÓN (COT-AAAA-NNN) ====================
export function formatCotizacionFolio(seq: number, year: number = new Date().getFullYear()): string {
  const n = Math.max(1, Math.round(seq));
  return `COT-${year}-${String(n).padStart(3, '0')}`;
}

export function peekNextCotizacionFolio(
  year: number = new Date().getFullYear(),
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): string {
  try {
    const raw = storage ? storage.getItem(KEYS.COT_COUNTER) : null;
    const parsed = raw ? safeJsonParse<{ year?: number; seq?: number }>(raw, {}) : {};
    const nextSeq = parsed.year === year && typeof parsed.seq === 'number' ? parsed.seq + 1 : 1;
    return formatCotizacionFolio(nextSeq, year);
  } catch {
    return formatCotizacionFolio(1, year);
  }
}

export function getSavedCurrentCotizacionFolio(
  year: number = new Date().getFullYear(),
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): string {
  try {
    const saved = storage ? (storage.getItem(KEYS.COT_ACTUAL) || '').trim() : '';
    if (saved) return saved;
  } catch {
    // ignorar
  }
  return peekNextCotizacionFolio(year, storage);
}

export function issueNextCotizacionFolio(
  year: number = new Date().getFullYear(),
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): string {
  try {
    const raw = storage ? storage.getItem(KEYS.COT_COUNTER) : null;
    const parsed = raw ? safeJsonParse<{ year?: number; seq?: number }>(raw, {}) : {};
    const nextSeq = parsed.year === year && typeof parsed.seq === 'number' ? parsed.seq + 1 : 1;
    const folio = formatCotizacionFolio(nextSeq, year);
    if (storage) {
      storage.setItem(KEYS.COT_COUNTER, JSON.stringify({ year, seq: nextSeq }));
      storage.setItem(KEYS.COT_ACTUAL, folio);
    }
    return folio;
  } catch {
    return formatCotizacionFolio(1, year);
  }
}

// ==================== LIBRETA DE CLIENTES ====================
export interface ClienteGuardado {
  id: string;
  nombre: string;
  telefono: string;
  direccion: string;
  updatedAt: number;
}

export function loadClientes(
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): ClienteGuardado[] {
  if (!storage) return [];
  try {
    const raw = safeJsonParse<unknown>(storage.getItem(KEYS.CLIENTES), []);
    if (!Array.isArray(raw)) return [];
    const out: ClienteGuardado[] = [];
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const nestedCliente =
        obj.cliente && typeof obj.cliente === 'object' && !Array.isArray(obj.cliente)
          ? (obj.cliente as Record<string, unknown>)
          : null;
      const nombre = safeString(obj.nombre ?? nestedCliente?.nombre, '').trim();
      if (!nombre) continue;
      out.push({
        id: safeString(obj.id, '').trim() || `cli-norm-${i}`,
        nombre,
        telefono: safeString(obj.telefono ?? nestedCliente?.telefono, '').trim(),
        direccion: safeString(obj.direccion ?? nestedCliente?.direccion, '').trim(),
        updatedAt:
          typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
            ? obj.updatedAt
            : Date.now(),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function saveClientes(
  list: ClienteGuardado[],
  storage: Pick<Storage, 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(KEYS.CLIENTES, JSON.stringify(list.slice(0, 200)));
  } catch {
    // ignorar si cuota llena
  }
}

export function upsertCliente(
  input: { nombre: string; telefono?: string; direccion?: string },
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): ClienteGuardado[] {
  const nombre = String(input.nombre || '').trim();
  if (!nombre || nombre.toLowerCase() === 'cliente general') {
    return loadClientes(storage);
  }
  const tel = String(input.telefono || '').trim();
  const dir = String(input.direccion || '').trim();
  const current = loadClientes(storage);
  const normKey = nombre.toLowerCase();
  const idx = current.findIndex((c) => c.nombre.trim().toLowerCase() === normKey);
  const now = Date.now();
  let next: ClienteGuardado[];
  if (idx >= 0) {
    const prev = current[idx];
    const updated: ClienteGuardado = {
      ...prev,
      nombre,
      telefono: tel || prev.telefono,
      direccion: dir || prev.direccion,
      updatedAt: now,
    };
    next = [updated, ...current.filter((_, i) => i !== idx)];
  } else {
    const created: ClienteGuardado = {
      id: `cli-${now}-${Math.floor(Math.random() * 9999)}`,
      nombre,
      telefono: tel,
      direccion: dir,
      updatedAt: now,
    };
    next = [created, ...current];
  }
  saveClientes(next, storage);
  return next;
}

// ==================== HISTORIAL DE COTIZACIONES (PDF FINAL) ====================
export type CotizacionEstado = 'enviada' | 'aprobada' | 'rechazada';

export interface CotizacionMaterialResumen {
  id?: string;
  nombre: string;
  codigo?: string;
  linea?: string;
  cantidad: number;
  unidad?: string;
}

export interface CotizacionCompromisoTramo {
  linea: LineaId;
  perfilId: PerfilCatalogoId;
  color: ColorId;
  perfilNombre: string;
  tramos: number;
  metrosNecesarios: number;
}

export interface CotizacionCompromisoSobrantePerfil {
  sobranteId: string;
  folioEtiqueta: string;
  perfilNombre: string;
  linea: LineaId;
  perfilId: PerfilCatalogoId;
  color: ColorId;
  largoOriginalCm: number;
  largoUsadoCm: number;
  cantidadUsada: number;
  ubicacionTaller?: string;
}

export interface CotizacionCompromisoSobranteVidrio {
  sobranteId: string;
  folioEtiqueta: string;
  tipo: string;
  espesorMm: number;
  acabadoColor: string;
  baseOriginalCm: number;
  alturaOriginalCm: number;
  baseUsadaCm: number;
  alturaUsadaCm: number;
  cantidadUsada: number;
  ubicacionTaller?: string;
}

export interface CotizacionGuardada {
  id: string;
  folio: string;
  fecha: string;
  cliente: string;
  telefono?: string;
  direccion?: string;
  total: number;
  piezasCount?: number;
  materiales?: CotizacionMaterialResumen[];
  partidas?: PartidaObraExtended[];
  abonos?: unknown[];
  descuentoPct?: number;
  incluirIva?: boolean;
  anticipoPct?: number;
  vigenciaDias?: number;
  updatedAt?: number;
  tiempoEntrega?: string;
  compromisosTramos?: CotizacionCompromisoTramo[];
  compromisosSobrantesPerfil?: CotizacionCompromisoSobrantePerfil[];
  compromisosSobrantesVidrio?: CotizacionCompromisoSobranteVidrio[];
  inventarioDescontado?: boolean;
  aprobadaAt?: number;
  canceladaAt?: number;
  contratoFolio?: string;
  estado: CotizacionEstado;
  aprobadaPorCliente?: boolean;
  aprobadaPorClienteAt?: number;
  presupuestoInteractivoId?: string;
  vistas?: number;
  primeraVista?: number;
  ultimaVista?: number;
  acabadosSeleccionados?: {
    colorLabel: string;
    vidrioLabel: string;
    aperturaLabel: string;
  };
  createdAt: number;
}

export function loadCotizacionesGuardadas(
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): CotizacionGuardada[] {
  if (!storage) return [];
  try {
    const raw = safeJsonParse<unknown>(storage.getItem(KEYS.COTIZACIONES_HISTORIAL), []);
    return normalizeCotizacionesGuardadasList(raw);
  } catch {
    return [];
  }
}

export function saveCotizacionesGuardadas(
  list: CotizacionGuardada[],
  storage: Pick<Storage, 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(KEYS.COTIZACIONES_HISTORIAL, JSON.stringify(list.slice(0, 300)));
  } catch {
    // ignorar si cuota llena
  }
}

export function recordCotizacionGuardada(
  entry: Omit<CotizacionGuardada, 'id' | 'estado' | 'createdAt'> & { estado?: CotizacionEstado },
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): CotizacionGuardada[] {
  const list = loadCotizacionesGuardadas(storage);
  const existingIdx = list.findIndex((c) => c.folio === entry.folio);
  const existing = existingIdx >= 0 ? list[existingIdx] : null;
  const nextEntry: CotizacionGuardada = {
    id: existing ? existing.id : `cot-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
    folio: entry.folio,
    fecha: entry.fecha,
    cliente: entry.cliente.trim() || 'Cliente General',
    telefono: entry.telefono?.trim() || undefined,
    direccion: entry.direccion?.trim() || undefined,
    total: Number.isFinite(entry.total) ? entry.total : 0,
    piezasCount: entry.piezasCount,
    materiales:
      Array.isArray(entry.materiales) && entry.materiales.length > 0
        ? entry.materiales
        : existing?.materiales,
    partidas:
      Array.isArray(entry.partidas) && entry.partidas.length > 0
        ? entry.partidas
        : existing?.partidas,
    descuentoPct: entry.descuentoPct ?? existing?.descuentoPct,
    incluirIva: entry.incluirIva ?? existing?.incluirIva,
    anticipoPct: entry.anticipoPct ?? existing?.anticipoPct,
    vigenciaDias: entry.vigenciaDias ?? existing?.vigenciaDias,
    tiempoEntrega: entry.tiempoEntrega ?? existing?.tiempoEntrega,
    compromisosTramos: entry.compromisosTramos ?? existing?.compromisosTramos,
    compromisosSobrantesPerfil:
      entry.compromisosSobrantesPerfil ?? existing?.compromisosSobrantesPerfil,
    compromisosSobrantesVidrio:
      entry.compromisosSobrantesVidrio ?? existing?.compromisosSobrantesVidrio,
    inventarioDescontado: entry.inventarioDescontado ?? existing?.inventarioDescontado,
    aprobadaAt: entry.aprobadaAt ?? existing?.aprobadaAt,
    canceladaAt: entry.canceladaAt ?? existing?.canceladaAt,
    contratoFolio: entry.contratoFolio ?? existing?.contratoFolio,
    estado: entry.estado || (existing ? existing.estado : 'enviada'),
    aprobadaPorCliente: entry.aprobadaPorCliente ?? existing?.aprobadaPorCliente,
    aprobadaPorClienteAt: entry.aprobadaPorClienteAt ?? existing?.aprobadaPorClienteAt,
    presupuestoInteractivoId: entry.presupuestoInteractivoId ?? existing?.presupuestoInteractivoId,
    vistas: entry.vistas ?? existing?.vistas,
    primeraVista: entry.primeraVista ?? existing?.primeraVista,
    ultimaVista: entry.ultimaVista ?? existing?.ultimaVista,
    acabadosSeleccionados: entry.acabadosSeleccionados ?? existing?.acabadosSeleccionados,
    createdAt: Date.now(),
  };
  const next = [nextEntry, ...list.filter((c) => c.folio !== entry.folio)];
  saveCotizacionesGuardadas(next, storage);
  return next;
}

export function updateCotizacionEstado(
  id: string,
  estado: CotizacionEstado,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): CotizacionGuardada[] {
  const next = loadCotizacionesGuardadas(storage).map((c) => (c.id === id ? { ...c, estado } : c));
  saveCotizacionesGuardadas(next, storage);
  return next;
}

export function markCotizacionAprobadaPorCliente(
  params: {
    folio: string;
    cliente?: string;
    total?: number;
    presupuestoInteractivoId?: string;
    aprobadaPorClienteAt?: number;
    acabadosSeleccionados?: {
      colorLabel: string;
      vidrioLabel: string;
      aperturaLabel: string;
    } | null;
  },
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): CotizacionGuardada[] {
  const folio = String(params.folio || '').trim();
  if (!folio) return loadCotizacionesGuardadas(storage);
  const now = params.aprobadaPorClienteAt ?? Date.now();
  const list = loadCotizacionesGuardadas(storage);
  const existing = list.find(
    (c) =>
      c.folio === folio ||
      (params.presupuestoInteractivoId && c.presupuestoInteractivoId === params.presupuestoInteractivoId)
  );
  if (existing) {
    const next = list.map((c) =>
      c.id === existing.id
        ? {
            ...c,
            estado: 'aprobada' as CotizacionEstado,
            total:
              typeof params.total === 'number' && Number.isFinite(params.total) && params.total > 0
                ? params.total
                : c.total,
            aprobadaPorCliente: true,
            aprobadaPorClienteAt: now,
            presupuestoInteractivoId: params.presupuestoInteractivoId || c.presupuestoInteractivoId,
            ...(params.acabadosSeleccionados ? { acabadosSeleccionados: params.acabadosSeleccionados } : {}),
          }
        : c
    );
    saveCotizacionesGuardadas(next, storage);
    return next;
  }
  return recordCotizacionGuardada(
    {
      folio,
      fecha: new Date(now).toLocaleDateString('es-MX'),
      cliente: params.cliente?.trim() || 'Cliente General',
      total: Number.isFinite(params.total) ? Number(params.total) : 0,
      estado: 'aprobada',
      aprobadaPorCliente: true,
      aprobadaPorClienteAt: now,
      presupuestoInteractivoId: params.presupuestoInteractivoId,
      ...(params.acabadosSeleccionados ? { acabadosSeleccionados: params.acabadosSeleccionados } : {}),
    },
    storage
  );
}

export function syncCotizacionInteractiveMetadata(
  updates: Array<{
    presupuestoInteractivoId: string;
    folio?: string;
    vistas?: number;
    primeraVista?: number | null;
    ultimaVista?: number | null;
    estatus?: 'enviado' | 'aprobado_cliente' | 'Aprobada';
    aprobadaPorClienteAt?: number | null;
    total?: number;
    acabadosSeleccionados?: {
      colorLabel: string;
      vidrioLabel: string;
      aperturaLabel: string;
    } | null;
  }>,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): CotizacionGuardada[] {
  const list = loadCotizacionesGuardadas(storage);
  if (!updates.length || !list.length) return list;
  const byQuoteId = new Map(updates.map((u) => [u.presupuestoInteractivoId, u]));
  const byFolio = new Map<string, (typeof updates)[number]>();
  for (const u of updates) {
    const cleanFolio = String(u.folio || '').trim().replace(/^#+/, '').toUpperCase();
    if (cleanFolio && !byFolio.has(cleanFolio)) {
      byFolio.set(cleanFolio, u);
    }
  }
  let changed = false;
  const next = list.map((c) => {
    const upd =
      (c.presupuestoInteractivoId ? byQuoteId.get(c.presupuestoInteractivoId) : undefined) ||
      byFolio.get(String(c.folio || '').trim().replace(/^#+/, '').toUpperCase());
    if (!upd) return c;
    changed = true;
    const isClientApproved = upd.estatus === 'aprobado_cliente' || upd.estatus === 'Aprobada';
    const isLocallyCanceled =
      c.estado === 'rechazada' &&
      (!upd.aprobadaPorClienteAt ||
        !c.canceladaAt ||
        c.canceladaAt >= upd.aprobadaPorClienteAt);
    const shouldApplyClientApproval = isClientApproved && !isLocallyCanceled;
    return {
      ...c,
      presupuestoInteractivoId: c.presupuestoInteractivoId || upd.presupuestoInteractivoId,
      ...(typeof upd.vistas === 'number' && Number.isFinite(upd.vistas)
        ? { vistas: Math.max(c.vistas || 0, Math.floor(upd.vistas)) }
        : {}),
      ...(typeof upd.primeraVista === 'number' && Number.isFinite(upd.primeraVista)
        ? { primeraVista: upd.primeraVista }
        : {}),
      ...(typeof upd.ultimaVista === 'number' && Number.isFinite(upd.ultimaVista)
        ? { ultimaVista: upd.ultimaVista }
        : {}),
      ...(shouldApplyClientApproval
        ? {
            estado: 'aprobada' as CotizacionEstado,
            aprobadaPorCliente: true,
            ...(typeof upd.aprobadaPorClienteAt === 'number' && Number.isFinite(upd.aprobadaPorClienteAt)
              ? { aprobadaPorClienteAt: upd.aprobadaPorClienteAt }
              : {}),
            ...(typeof upd.total === 'number' && Number.isFinite(upd.total) && upd.total > 0
              ? { total: upd.total }
              : {}),
          }
        : {}),
      ...(upd.acabadosSeleccionados ? { acabadosSeleccionados: upd.acabadosSeleccionados } : {}),
    };
  });
  if (changed) {
    saveCotizacionesGuardadas(next, storage);
  }
  return next;
}

export function renewCotizacionGuardadaVigenciaLocal(
  cotizacionId: string,
  patch: {
    fecha: string;
    vigenciaDias: number;
    updatedAt: number;
    presupuestoInteractivoId?: string;
  },
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): CotizacionGuardada[] {
  const list = loadCotizacionesGuardadas(storage);
  let changed = false;
  const next = list.map((c) => {
    if (c.id !== cotizacionId) return c;
    changed = true;
    return {
      ...c,
      fecha: patch.fecha,
      vigenciaDias: Math.max(1, Math.min(90, Math.round(Number(patch.vigenciaDias) || 8))),
      updatedAt: patch.updatedAt,
      ...(patch.presupuestoInteractivoId
        ? { presupuestoInteractivoId: patch.presupuestoInteractivoId }
        : {}),
    };
  });
  if (changed) {
    saveCotizacionesGuardadas(next, storage);
  }
  return next;
}

export function deleteCotizacionGuardada(
  id: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): CotizacionGuardada[] {
  const list = loadCotizacionesGuardadas(storage);
  const next = list.filter((c) => c.id !== id);
  if (next.length !== list.length) {
    saveCotizacionesGuardadas(next, storage);
  }
  return next;
}

export function filterCotizacionesByEstado(
  list: CotizacionGuardada[],
  filter: 'todas' | CotizacionEstado
): CotizacionGuardada[] {
  if (filter === 'todas') return list;
  return list.filter((c) => c.estado === filter);
}

export function loadObrasAprobadas(): ObraAprobadaApartado[] {
  try {
    return normalizeObrasAprobadasList(safeJsonParse<unknown>(safeStorageGet(KEYS.OBRAS_APROBADAS), []));
  } catch {
    return [];
  }
}

export function saveObrasAprobadas(list: ObraAprobadaApartado[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.OBRAS_APROBADAS, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function loadNotas(): NotaObra[] {
  try {
    return normalizeNotasList(safeJsonParse<unknown>(safeStorageGet(KEYS.NOTAS), []));
  } catch {
    return [];
  }
}

export function saveNotas(notas: NotaObra[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.NOTAS, JSON.stringify(notas));
  } catch {
    // ignore
  }
}

export function loadHistorial(): HistorialItem[] {
  try {
    return normalizeHistorialList(safeJsonParse<unknown>(safeStorageGet(KEYS.HISTORIAL), []));
  } catch {
    return [];
  }
}

export function saveHistorial(hist: HistorialItem[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.HISTORIAL, JSON.stringify(hist));
  } catch {
    // ignore
  }
}

export function loadCotizacionReminders(): CotizacionReminder[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = safeJsonParse<unknown>(safeStorageGet(KEYS.RECORDATORIOS), []);
    if (!Array.isArray(raw)) return [];
    const out: CotizacionReminder[] = [];
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const id = safeString(obj.id, '').trim();
      const proyecto = safeString(obj.proyecto, '').trim();
      const dueAt = Number(obj.dueAt);
      if (!id || !proyecto || !Number.isFinite(dueAt)) continue;
      const rawStatus = safeString(obj.status ?? obj.estatus, '').trim().toLowerCase();
      const status: CotizacionReminder['status'] =
        rawStatus === 'seguimiento' || rawStatus === 'aprobada' || rawStatus === 'descartada'
          ? rawStatus
          : 'pendiente';
      const createdAt =
        typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) && obj.createdAt > 0
          ? obj.createdAt
          : dueAt;
      out.push({
        ...(obj as unknown as CotizacionReminder),
        id,
        proyecto,
        total: Number.isFinite(Number(obj.total)) ? Number(obj.total) : 0,
        partidasCount: Number.isFinite(Number(obj.partidasCount))
          ? Math.max(0, Math.round(Number(obj.partidasCount)))
          : 0,
        dueAt,
        createdAt,
        status,
        lastNotifiedAt:
          typeof obj.lastNotifiedAt === 'number' && Number.isFinite(obj.lastNotifiedAt)
            ? obj.lastNotifiedAt
            : null,
        snoozeCount: Number.isFinite(Number(obj.snoozeCount)) ? Math.max(0, Number(obj.snoozeCount)) : 0,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function saveCotizacionReminders(list: CotizacionReminder[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.RECORDATORIOS, JSON.stringify(list.slice(0, 100)));
  } catch {
    // ignorar si localStorage está lleno
  }
}

export function loadFormulas(): FormulaPersonalizada[] {
  try {
    return normalizeFormulasList(safeJsonParse<unknown>(safeStorageGet(KEYS.FORMULAS), []));
  } catch {
    return [];
  }
}

export function saveFormulas(list: FormulaPersonalizada[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.FORMULAS, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function loadPerfilFotos(): PerfilFotosMap {
  try {
    return normalizePerfilFotosMap(safeJsonParse<unknown>(safeStorageGet(KEYS.PERFIL_FOTOS), {}));
  } catch {
    return {};
  }
}

export function savePerfilFotos(fotos: PerfilFotosMap): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.PERFIL_FOTOS, JSON.stringify(fotos));
  } catch {
    // ignore
  }
}

export function loadAdminKeys(): AdminKeyRecord[] {
  try {
    return normalizeAdminKeysList(safeJsonParse<unknown>(safeStorageGet(KEYS.ADMIN_KEYS), []));
  } catch {
    return [];
  }
}

export function saveAdminKeys(list: AdminKeyRecord[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.ADMIN_KEYS, JSON.stringify(list.slice(0, 60)));
  } catch {
    // ignore
  }
}

export function buildAdminKeySignature(rec: Pick<AdminKeyRecord, 'deviceId' | 'key'>): string {
  const normDev = normalizeDeviceIdInput(String(rec.deviceId || ''));
  const normKey = String(rec.key || '').trim().toUpperCase();
  return `${normDev}::${normKey}`;
}

export function loadDeletedAdminKeySigs(): string[] {
  try {
    const raw = safeJsonParse<unknown>(safeStorageGet(KEYS.ADMIN_KEYS_DELETED), []);
    if (!Array.isArray(raw)) return [];
    return raw.filter((item): item is string => typeof item === 'string' && item.includes('::')).slice(0, 200);
  } catch {
    return [];
  }
}

export function saveDeletedAdminKeySigs(sigs: string[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const unique = Array.from(new Set(sigs.filter((s) => typeof s === 'string' && s.includes('::')))).slice(0, 200);
    localStorage.setItem(KEYS.ADMIN_KEYS_DELETED, JSON.stringify(unique));
  } catch {
    // ignore storage errors
  }
}

export function loadTrialRevoked(): boolean {
  return safeStorageGet(KEYS.TRIAL_REVOKED) === '1';
}

export function saveTrialRevoked(revoked: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (revoked) {
      localStorage.setItem(KEYS.TRIAL_REVOKED, '1');
    } else {
      localStorage.removeItem(KEYS.TRIAL_REVOKED);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadAccessBlocked(): boolean {
  return safeStorageGet(KEYS.ACCESS_BLOCKED) === '1';
}

export function saveAccessBlocked(blocked: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (blocked) {
      localStorage.setItem(KEYS.ACCESS_BLOCKED, '1');
    } else {
      localStorage.removeItem(KEYS.ACCESS_BLOCKED);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadRevokedDevicesMap(): Record<string, number> {
  try {
    const raw = safeJsonParse<unknown>(safeStorageGet(KEYS.REVOKED_DEVICES), {});
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const norm = k.trim().toUpperCase();
      const ts = Number(v);
      if (norm && Number.isFinite(ts) && ts > 0) {
        clean[norm] = ts;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveRevokedDevicesMap(map: Record<string, number>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.REVOKED_DEVICES, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function loadCloudAccountSession(): CloudAccountSession | null {
  try {
    const raw = safeJsonParse<unknown>(safeStorageGet(KEYS.CLOUD_ACCOUNT), null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Partial<CloudAccountSession>;
    if (typeof obj.email !== 'string' || !obj.email.trim()) return null;
    if (typeof obj.sessionToken !== 'string' || !obj.sessionToken.trim()) return null;
    return {
      email: obj.email.trim(),
      sessionToken: obj.sessionToken.trim(),
      linkedDeviceId: typeof obj.linkedDeviceId === 'string' ? obj.linkedDeviceId : '',
      lastBackedUpAt:
        typeof obj.lastBackedUpAt === 'number' && Number.isFinite(obj.lastBackedUpAt)
          ? obj.lastBackedUpAt
          : null,
    };
  } catch {
    return null;
  }
}

export function saveCloudAccountSession(session: CloudAccountSession | null): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (!session) {
      localStorage.removeItem(KEYS.CLOUD_ACCOUNT);
    } else {
      localStorage.setItem(KEYS.CLOUD_ACCOUNT, JSON.stringify(session));
    }
  } catch {
    // ignore
  }
}

export function resolveCompressedImageDataUrl(
  canvas: { toDataURL: (type?: string, quality?: number) => string },
  quality = 0.8,
  keepAlpha = false
): string {
  try {
    const webp = canvas.toDataURL('image/webp', quality);
    if (typeof webp === 'string' && webp.startsWith('data:image/webp')) {
      return webp;
    }
  } catch {
    // fallback if WebP encoding is unsupported in this browser
  }
  return keepAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality);
}

export function compressImageToDataUrl(
  file: File,
  maxDim = 600,
  quality = 0.78,
  preservePngAlpha = false
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Archivo de imagen inválido.'));
      img.onload = () => {
        const clampedMax = Math.min(600, Math.max(64, maxDim));
        const ratio = Math.min(1, clampedMax / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || clampedMax) * ratio));
        const h = Math.max(1, Math.round((img.height || clampedMax) * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo inicializar el compresor de imagen.'));
          return;
        }
        const keepAlpha =
          preservePngAlpha && (file.type === 'image/png' || file.type === 'image/webp');
        if (!keepAlpha) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(resolveCompressedImageDataUrl(canvas, quality, keepAlpha));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function parseBackupPayload(rawText: string): AlumineroBackupPayload | null {
  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    const rawFotos =
      obj.perfilFotos && typeof obj.perfilFotos === 'object' && !Array.isArray(obj.perfilFotos)
        ? (obj.perfilFotos as Record<string, unknown>)
        : {};
    const perfilFotos: PerfilFotosMap = {};
    for (const [k, v] of Object.entries(rawFotos)) {
      if (typeof v === 'string' && v.startsWith('data:image/')) {
        perfilFotos[k] = v;
      }
    }

    const hasAnyBackupField =
      'perfilFotos' in obj ||
      'notas' in obj ||
      'taller' in obj ||
      'formulas' in obj ||
      'inventario' in obj ||
      'inventarioHerrajes' in obj ||
      'sobrantes' in obj ||
      'hojasVidrio' in obj ||
      'obrasAprobadas' in obj ||
      'historial' in obj ||
      'trabajosAntesDespues' in obj ||
      'recordatorios' in obj;

    if (!hasAnyBackupField) return null;

    return {
      app: 'Aluminero Pro',
      version: Number(obj.version) || 1,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      perfilFotos,
      notas: Array.isArray(obj.notas) ? (obj.notas as NotaObra[]) : undefined,
      taller: obj.taller && typeof obj.taller === 'object' ? (obj.taller as TallerConfig) : undefined,
      formulas: Array.isArray(obj.formulas) ? (obj.formulas as FormulaPersonalizada[]) : undefined,
      inventario:
        obj.inventario && typeof obj.inventario === 'object' && !Array.isArray(obj.inventario)
          ? (obj.inventario as Record<string, number>)
          : undefined,
      inventarioHerrajes:
        obj.inventarioHerrajes &&
        typeof obj.inventarioHerrajes === 'object' &&
        !Array.isArray(obj.inventarioHerrajes)
          ? (obj.inventarioHerrajes as Record<string, number>)
          : undefined,
      sobrantes: Array.isArray(obj.sobrantes) ? (obj.sobrantes as SobranteItem[]) : undefined,
      hojasVidrio: Array.isArray(obj.hojasVidrio) ? (obj.hojasVidrio as HojaVidrioItem[]) : undefined,
      obrasAprobadas: Array.isArray(obj.obrasAprobadas)
        ? (obj.obrasAprobadas as ObraAprobadaApartado[])
        : undefined,
      historial: Array.isArray(obj.historial) ? (obj.historial as HistorialItem[]) : undefined,
      sugerenciasWhatsapp:
        typeof obj.sugerenciasWhatsapp === 'string'
          ? sanitizeWhatsappNumber(obj.sugerenciasWhatsapp) || undefined
          : undefined,
      trabajosAntesDespues: Array.isArray(obj.trabajosAntesDespues)
        ? (obj.trabajosAntesDespues as TrabajoAntesDespuesItem[])
        : undefined,
      recordatorios: Array.isArray(obj.recordatorios)
        ? (obj.recordatorios as CotizacionReminder[])
        : undefined,
    };
  } catch {
    return null;
  }
}

export function formatMXN(val: number): string {
  return `$${Number(val || 0).toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return true;
  }
}

export function resolveAppTheme(
  preference: AppTheme,
  systemPrefersDark: boolean = getSystemPrefersDark()
): ResolvedAppTheme {
  if (preference === 'light') return 'light';
  if (preference === 'dark') return 'dark';
  return systemPrefersDark ? 'dark' : 'light';
}

export function loadTheme(storage?: Pick<Storage, 'getItem'>): AppTheme {
  const store =
    storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return 'dark';
  try {
    const stored = store.getItem(KEYS.THEME);
    return stored === 'light' || stored === 'dark' || stored === 'system'
      ? stored
      : 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(
  theme: AppTheme,
  storage?: Pick<Storage, 'setItem'>
): void {
  const store =
    storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return;
  try {
    store.setItem(KEYS.THEME, theme);
  } catch {
    // ignore storage errors
  }
}

const LEGACY_ADMIN_STORAGE_KEYS = [
  'admin_password',
  'admin_pass',
  'admin_clave',
  'admin_auth',
  'admin_session',
  'admin_logged_in',
  'aluminero_admin_pass',
  'aluminero_admin_pass_v1',
  'aluminero_admin_password',
  'aluminero_admin_password_v1',
  'aluminero_admin_session',
  'aluminero_admin_auth',
];

const LEGACY_DEFAULT_ADMIN_PASSWORDS = new Set([
  'TU_CONTRASEÑA_AQUI',
  'Olmos5Hernandes32026',
  'Olmos5hernandes32026',
]);

export function clearLegacyAdminKeys(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    for (const k of LEGACY_ADMIN_STORAGE_KEYS) {
      try {
        localStorage.removeItem(k);
      } catch {
        // ignore
      }
    }
    const current = localStorage.getItem(KEYS.ADMIN_PWD_OVERRIDE);
    if (current && LEGACY_DEFAULT_ADMIN_PASSWORDS.has(current.trim())) {
      localStorage.removeItem(KEYS.ADMIN_PWD_OVERRIDE);
    }
  } catch {
    // ignore storage access errors
  }
}

export function loadAdminPasswordOverride(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const val = localStorage.getItem(KEYS.ADMIN_PWD_OVERRIDE);
    if (!val) return null;
    const trimmed = val.trim();
    if (!trimmed || LEGACY_DEFAULT_ADMIN_PASSWORDS.has(trimmed)) {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

export function saveAdminPasswordOverride(newPassword: string | null): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const clean = typeof newPassword === 'string' ? newPassword.trim() : '';
    if (!clean) {
      localStorage.removeItem(KEYS.ADMIN_PWD_OVERRIDE);
    } else {
      localStorage.setItem(KEYS.ADMIN_PWD_OVERRIDE, clean);
    }
  } catch {
    // ignore storage errors
  }
}

export interface WhatsappValidationResult {
  valid: boolean;
  digits: string;
  error?: string;
}

export function validateWhatsappNumber(raw: string): WhatsappValidationResult {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return {
      valid: false,
      digits: '',
      error: 'Ingresa un número de WhatsApp obligatorio de 10 dígitos (ej. 5512345678).',
    };
  }
  if (/[^\d\s().-]/.test(trimmed)) {
    return {
      valid: false,
      digits: '',
      error: 'Formato inválido: usa solo 10 dígitos sin letras, símbolo + ni lada internacional.',
    };
  }
  const digits = trimmed.replace(/\D+/g, '');
  if (digits.length < 10) {
    return {
      valid: false,
      digits: '',
      error: `Faltan dígitos: ingresaste ${digits.length} y deben ser exactamente 10 dígitos.`,
    };
  }
  if (digits.length > 10) {
    return {
      valid: false,
      digits: '',
      error: `Sobran dígitos: ingresaste ${digits.length}. Ingresa solo los 10 dígitos locales (sin 52 ni 521).`,
    };
  }
  return {
    valid: true,
    digits,
  };
}

export function sanitizeWhatsappNumber(raw: string): string {
  const res = validateWhatsappNumber(raw);
  return res.valid ? res.digits : '';
}

export function formatWhatsappUrlDigits(raw: string): string {
  const digits = sanitizeWhatsappNumber(raw);
  return digits ? `52${digits}` : '';
}

export function loadSugerenciasWhatsapp(): string {
  if (typeof localStorage === 'undefined') return '';
  try {
    return sanitizeWhatsappNumber(safeStorageGet(KEYS.SUGERENCIAS_WA) || '');
  } catch {
    return '';
  }
}

export interface SaveWhatsappResult {
  ok: boolean;
  digits: string;
  error?: string;
}

export function saveSugerenciasWhatsappValidated(phone: string): SaveWhatsappResult {
  const validation = validateWhatsappNumber(phone);
  if (!validation.valid) {
    return {
      ok: false,
      digits: loadSugerenciasWhatsapp(),
      error: validation.error,
    };
  }
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(KEYS.SUGERENCIAS_WA, validation.digits);
    } catch {
      // ignore storage errors
    }
  }
  return {
    ok: true,
    digits: validation.digits,
  };
}

export function clearSugerenciasWhatsapp(): string {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(KEYS.SUGERENCIAS_WA);
    } catch {
      // ignore storage errors
    }
  }
  return '';
}

export function saveSugerenciasWhatsapp(phone: string): string {
  const trimmed = String(phone ?? '').trim();
  if (!trimmed) {
    return clearSugerenciasWhatsapp();
  }
  const result = saveSugerenciasWhatsappValidated(trimmed);
  return result.digits;
}

export const DEFAULT_TRABAJOS_ANTES_DESPUES: TrabajoAntesDespuesItem[] = [
  {
    id: 'ad-preset-1',
    titulo: 'Ventanal Corredizo 240 × 150 cm',
    descripcion: 'Reemplazo de vano en obra gris por ventana corrediza Línea Nacional 3" en aluminio Negro Mate con vidrio Filtrasol 6 mm.',
    lineaNombre: 'Línea Nacional 3"',
    autor: 'Obra aprobada · Referencia Alumer',
    presetVariant: 'ventana3',
    fecha: 'Aprobado',
    aprobado: true,
  },
  {
    id: 'ad-preset-2',
    titulo: 'Puerta Principal Línea Europea 100 × 215 cm',
    descripcion: 'Cambio de puerta metálica oxidada por Puerta Línea Europea corte 45° con 6 escuadras, cerradura multipunto y vidrio claro 6 mm.',
    lineaNombre: 'Puerta Línea Europea',
    autor: 'Obra aprobada · Referencia Taller',
    presetVariant: 'puerta-europea',
    fecha: 'Aprobado',
    aprobado: true,
  },
  {
    id: 'ad-preset-3',
    titulo: 'Cancel para Baño Semilujo 145 × 190 cm',
    descripcion: 'Instalación sobre tina/regadera abierta con riel Alumer 11174, guía 11387 y acabado Blanco con vidrio Tintex.',
    lineaNombre: 'Cancel para Baño (Alumer)',
    autor: 'Obra aprobada · Referencia Baño',
    presetVariant: 'cancel-bano',
    fecha: 'Aprobado',
    aprobado: true,
  },
];

export function loadTrabajosAntesDespues(): TrabajoAntesDespuesItem[] {
  if (typeof localStorage === 'undefined') return DEFAULT_TRABAJOS_ANTES_DESPUES;
  try {
    const saved = safeJsonParse<unknown>(safeStorageGet(KEYS.TRABAJOS_ANTES_DESPUES), null);
    if (!Array.isArray(saved) || saved.length === 0) {
      return DEFAULT_TRABAJOS_ANTES_DESPUES;
    }
    const normalized: TrabajoAntesDespuesItem[] = [];
    for (let i = 0; i < saved.length; i++) {
      const item = saved[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      normalized.push({
        ...(obj as unknown as TrabajoAntesDespuesItem),
        id: safeString(obj.id, `ad-${i}`),
        titulo: safeString(obj.titulo, 'Trabajo'),
        descripcion: safeString(obj.descripcion, ''),
        lineaNombre: safeString(obj.lineaNombre, ''),
        autor: safeString(obj.autor, ''),
        fecha: safeString(obj.fecha, ''),
        aprobado: obj.aprobado !== false,
      });
    }
    return normalized.length > 0 ? normalized : DEFAULT_TRABAJOS_ANTES_DESPUES;
  } catch {
    return DEFAULT_TRABAJOS_ANTES_DESPUES;
  }
}

export function saveTrabajosAntesDespues(list: TrabajoAntesDespuesItem[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.TRABAJOS_ANTES_DESPUES, JSON.stringify(list.slice(0, 40)));
  } catch {
    // ignore storage quota errors
  }
}

export function dataUrlToJpegFile(dataUrl: string, filename: string): File {
  const parts = dataUrl.split(',');
  const header = parts[0] || '';
  const b64 = parts[1] || '';
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new File([bytes], filename, { type: mime });
}

export function openExternalLinkSafe(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function triggerFileDownload(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1800);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar imagen para collage.'));
    img.src = src;
  });
}

export async function buildBeforeAfterCollageFile(
  antesDataUrl: string,
  despuesDataUrl: string,
  filename = 'trabajo-antes-y-despues.jpg'
): Promise<File> {
  const [imgAntes, imgDespues] = await Promise.all([
    loadImageElement(antesDataUrl),
    loadImageElement(despuesDataUrl),
  ]);

  const panelW = 540;
  const panelH = 440;
  const gap = 16;
  const headerH = 56;
  const pad = 16;
  const totalW = pad * 2 + panelW * 2 + gap;
  const totalH = pad * 2 + headerH + panelH;

  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return dataUrlToJpegFile(despuesDataUrl, filename);
  }

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, totalW, totalH);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('ALUMINERO PRO · ANTES Y DESPUÉS', pad, pad + 32);

  const drawContain = (img: HTMLImageElement, x: number, y: number, w: number, h: number, badge: string, badgeColor: string) => {
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(x, y, w, h);
    const scale = Math.min(w / Math.max(1, img.width), h / Math.max(1, img.height));
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);

    ctx.fillStyle = badgeColor;
    ctx.fillRect(x + 12, y + 12, 130, 34);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(badge, x + 26, y + 35);
  };

  const yStart = pad + headerH;
  drawContain(imgAntes, pad, yStart, panelW, panelH, 'ANTES', '#D97706');
  drawContain(imgDespues, pad + panelW + gap, yStart, panelW, panelH, 'DESPUÉS', '#059669');

  return dataUrlToJpegFile(canvas.toDataURL('image/jpeg', 0.84), filename);
}

export interface SavedColleagueReferral {
  refName: string;
  promoNumber: number;
  savedAt: number;
}

export function loadReferralSenderName(): string {
  if (typeof localStorage === 'undefined') return '';
  try {
    return (localStorage.getItem(KEYS.REFERRAL_SENDER_NAME) || '').trim().slice(0, 60);
  } catch {
    return '';
  }
}

export function saveReferralSenderName(name: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const clean = String(name || '').trim().slice(0, 60);
    if (clean) {
      localStorage.setItem(KEYS.REFERRAL_SENDER_NAME, clean);
    } else {
      localStorage.removeItem(KEYS.REFERRAL_SENDER_NAME);
    }
  } catch {
    // ignorar si localStorage no permite escritura
  }
}

export function loadSavedColleagueReferral(): SavedColleagueReferral | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = safeJsonParse<SavedColleagueReferral | null>(
      safeStorageGet(KEYS.SAVED_COLLEAGUE_REFERRAL),
      null
    );
    if (!raw || typeof raw !== 'object' || typeof raw.refName !== 'string' || !raw.refName.trim()) {
      return null;
    }
    const promoNum = Math.max(1, Math.round(Number(raw.promoNumber) || 1));
    return {
      refName: raw.refName.trim().slice(0, 60),
      promoNumber: promoNum,
      savedAt: Number(raw.savedAt) || Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveColleagueReferral(referral: SavedColleagueReferral | null): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (!referral) {
      localStorage.removeItem(KEYS.SAVED_COLLEAGUE_REFERRAL);
    } else {
      localStorage.setItem(KEYS.SAVED_COLLEAGUE_REFERRAL, JSON.stringify(referral));
    }
  } catch {
    // ignorar si localStorage no permite escritura
  }
}

export function loadCachedPromoCount(): number {
  if (typeof localStorage === 'undefined') return 1;
  try {
    const val = parseInt(localStorage.getItem(KEYS.PROMO_COUNT_CACHE) || '1', 10);
    return Number.isFinite(val) && val >= 1 ? val : 1;
  } catch {
    return 1;
  }
}

export function saveCachedPromoCount(total: number): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const safe = Math.max(1, Math.round(Number(total) || 1));
    localStorage.setItem(KEYS.PROMO_COUNT_CACHE, String(safe));
  } catch {
    // ignorar si localStorage no permite escritura
  }
}

export interface ReferralHistoryRecord {
  id: string;
  referrerId: string;
  referredDeviceId: string;
  referredName?: string;
  planCode: string;
  planLabel: string;
  amountLabel?: string;
  createdAt: number;
}

export function sanitizeReferredById(raw: string | null | undefined): string | null {
  const clean = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return clean || null;
}

export function loadReferredById(currentDeviceId?: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const saved = sanitizeReferredById(localStorage.getItem(REFERRED_BY_ID_STORAGE_KEY));
    if (!saved) return null;
    if (
      currentDeviceId &&
      saved.toUpperCase() === String(currentDeviceId).trim().toUpperCase()
    ) {
      return null;
    }
    return saved;
  } catch {
    return null;
  }
}

export function saveReferredById(
  refId: string | null | undefined,
  currentDeviceId?: string
): string | null {
  if (typeof localStorage === 'undefined') return null;
  const clean = sanitizeReferredById(refId);
  if (!clean) return loadReferredById(currentDeviceId);
  const normSelf = String(currentDeviceId || '').trim().toUpperCase();
  if (normSelf && clean.toUpperCase() === normSelf) {
    return loadReferredById(currentDeviceId);
  }
  try {
    localStorage.setItem(REFERRED_BY_ID_STORAGE_KEY, clean);
  } catch {
    // ignorar si localStorage no permite escritura
  }
  return clean;
}

export function captureReferredByFromSearch(
  search: string,
  currentDeviceId: string
): string | null {
  try {
    const cleanSearch = String(search || '').trim();
    if (cleanSearch) {
      const params = new URLSearchParams(
        cleanSearch.startsWith('?') ? cleanSearch.slice(1) : cleanSearch
      );
      const rawRef = sanitizeReferredById(params.get('ref'));
      const normSelf = String(currentDeviceId || '').trim().toUpperCase();
      if (rawRef && (!normSelf || rawRef.toUpperCase() !== normSelf)) {
        return saveReferredById(rawRef, currentDeviceId);
      }
    }
  } catch {
    // ignorar errores de parsing de query string
  }
  return loadReferredById(currentDeviceId);
}

const REFERRED_BY_NAME_STORAGE_KEY = 'referred_by_name';

export function loadReferredByName(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = (localStorage.getItem(REFERRED_BY_NAME_STORAGE_KEY) || '').trim().slice(0, 80);
    return raw || null;
  } catch {
    return null;
  }
}

export function saveReferredByName(name: string | null): string | null {
  const clean = String(name || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80);
  if (typeof localStorage === 'undefined') return clean || null;
  try {
    if (!clean) {
      localStorage.removeItem(REFERRED_BY_NAME_STORAGE_KEY);
      return null;
    }
    localStorage.setItem(REFERRED_BY_NAME_STORAGE_KEY, clean);
  } catch {
    // ignore storage quota errors
  }
  return clean || null;
}

export function captureReferredByNameFromSearch(
  search: string,
  currentDeviceId: string
): string | null {
  try {
    const cleanSearch = String(search || '').trim();
    if (cleanSearch) {
      const params = new URLSearchParams(
        cleanSearch.startsWith('?') ? cleanSearch.slice(1) : cleanSearch
      );
      const rawRef = sanitizeReferredById(params.get('ref'));
      const normSelf = String(currentDeviceId || '').trim().toUpperCase();
      if (rawRef && (!normSelf || rawRef.toUpperCase() !== normSelf)) {
        const rawName = (params.get('refName') || params.get('taller') || '').trim();
        if (rawName) {
          return saveReferredByName(rawName);
        }
      }
    }
  } catch {
    // ignore
  }
  return loadReferredByName();
}

export function loadReferralHistory(): ReferralHistoryRecord[] {
  if (typeof localStorage === 'undefined') return [];
  const raw = safeJsonParse<unknown>(safeStorageGet(KEYS.REFERRALS_HISTORY), []);
  if (!Array.isArray(raw)) return [];
  const out: ReferralHistoryRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<ReferralHistoryRecord>;
    const referrerId = sanitizeReferredById(obj.referrerId);
    const referredDeviceId = sanitizeReferredById(obj.referredDeviceId);
    if (!referrerId || !referredDeviceId) continue;
    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim()
          : `ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      referrerId,
      referredDeviceId,
      referredName: typeof obj.referredName === 'string' ? obj.referredName.trim().slice(0, 80) : '',
      planCode: typeof obj.planCode === 'string' && obj.planCode.trim() ? obj.planCode.trim() : 'PRO',
      planLabel:
        typeof obj.planLabel === 'string' && obj.planLabel.trim()
          ? obj.planLabel.trim()
          : 'Licencia PRO',
      amountLabel: typeof obj.amountLabel === 'string' ? obj.amountLabel.trim().slice(0, 40) : '',
      createdAt:
        typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
          ? obj.createdAt
          : Date.now(),
    });
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

export function saveReferralHistory(items: ReferralHistoryRecord[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const safe = Array.isArray(items) ? items.slice(0, 300) : [];
    localStorage.setItem(KEYS.REFERRALS_HISTORY, JSON.stringify(safe));
  } catch {
    // ignorar si localStorage no permite escritura
  }
}

export function addReferralHistoryRecord(
  rec: Omit<ReferralHistoryRecord, 'id' | 'createdAt'>
): ReferralHistoryRecord[] {
  const existing = loadReferralHistory();
  const cleanReferrer = sanitizeReferredById(rec.referrerId);
  const cleanReferred = sanitizeReferredById(rec.referredDeviceId);
  if (!cleanReferrer || !cleanReferred) return existing;
  const nextEntry: ReferralHistoryRecord = {
    id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    referrerId: cleanReferrer,
    referredDeviceId: cleanReferred,
    referredName: (rec.referredName || '').trim().slice(0, 80),
    planCode: (rec.planCode || 'PRO').trim(),
    planLabel: (rec.planLabel || 'Licencia PRO').trim(),
    amountLabel: (rec.amountLabel || '').trim().slice(0, 40),
    createdAt: Date.now(),
  };
  const next = [nextEntry, ...existing].slice(0, 300);
  saveReferralHistory(next);
  return next;
}

// ==================== CARÁTULAS / APARIENCIA GLOBAL (4 TEMAS CON SUB-VARIANTES) ====================
export type AppSkin = 'basica' | 'navidena' | 'ejecutiva' | 'industrial';
export type AppSkinVariant =
  | 'default'
  | 'verde'
  | 'naranja'
  | 'negro_anodizado'
  | 'plateada'
  | 'dorada'
  | 'bronce'
  | 'champagne'
  | 'cristal_tintex';

export interface SkinVariantMeta {
  id: AppSkinVariant;
  label: string;
  swatchBg: string;
  previewBg: string;
  previewCard: string;
  previewHero: string;
}

export const SKIN_VARIANTS_BY_SKIN: Record<AppSkin, SkinVariantMeta[]> = {
  basica: [],
  navidena: [],
  ejecutiva: [
    {
      id: 'default',
      label: 'Azul',
      swatchBg: '#3b6ef5',
      previewBg: '#0e1420',
      previewCard: '#181c26',
      previewHero: '#3b6ef5',
    },
    {
      id: 'naranja',
      label: 'Naranja',
      swatchBg: '#d96b27',
      previewBg: '#121316',
      previewCard: '#181c26',
      previewHero: '#c75f1f',
    },
    {
      id: 'verde',
      label: 'Verde',
      swatchBg: '#2e8b57',
      previewBg: '#101614',
      previewCard: '#181c26',
      previewHero: '#2e8b57',
    },
    {
      id: 'negro_anodizado',
      label: 'Negro Anodizado',
      swatchBg: '#cbd5e1',
      previewBg: '#0b0c0e',
      previewCard: '#14161a',
      previewHero: '#2d3748',
    },
  ],
  industrial: [
    {
      id: 'dorada',
      label: 'Oro',
      swatchBg: '#c59638',
      previewBg: '#121316',
      previewCard: '#181c26',
      previewHero: '#997122',
    },
    {
      id: 'plateada',
      label: 'Plata',
      swatchBg: '#94a3b8',
      previewBg: '#11141a',
      previewCard: '#181c26',
      previewHero: '#475569',
    },
    {
      id: 'bronce',
      label: 'Bronce',
      swatchBg: '#a46b3e',
      previewBg: '#131211',
      previewCard: '#181c26',
      previewHero: '#8c572f',
    },
    {
      id: 'default',
      label: 'Verde',
      swatchBg: '#3d8b5e',
      previewBg: '#101513',
      previewCard: '#181c26',
      previewHero: '#30724c',
    },
    {
      id: 'champagne',
      label: 'Champagne',
      swatchBg: '#cbb692',
      previewBg: '#131315',
      previewCard: '#181c26',
      previewHero: '#786649',
    },
    {
      id: 'cristal_tintex',
      label: 'Cristal Tintex',
      swatchBg: '#14967f',
      previewBg: '#0e1518',
      previewCard: '#181c26',
      previewHero: '#117c69',
    },
  ],
};

export function loadSkin(): AppSkin {
  if (typeof localStorage === 'undefined') return 'basica';
  const stored = safeStorageGet(KEYS.SKIN);
  if (
    stored === 'basica' ||
    stored === 'navidena' ||
    stored === 'ejecutiva' ||
    stored === 'industrial'
  ) {
    return stored;
  }
  return 'basica';
}

export function saveSkin(skin: AppSkin): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.SKIN, skin);
  } catch {
    // ignorar si localStorage no permite escritura
  }
}

export function normalizeSkinVariantForSkin(skin: AppSkin, variant: string | null | undefined): AppSkinVariant {
  const allowed = SKIN_VARIANTS_BY_SKIN[skin] || [];
  if (allowed.length === 0) return 'default';
  const found = allowed.find((v) => v.id === variant);
  return found ? found.id : 'default';
}

export function loadSkinVariant(skin: AppSkin = loadSkin()): AppSkinVariant {
  if (typeof localStorage === 'undefined') return 'default';
  const raw = safeStorageGet(KEYS.SKIN_VARIANT);
  if (!raw) return 'default';
  // Soporta mapa JSON por carátula o valor simple
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return normalizeSkinVariantForSkin(skin, parsed[skin]);
    }
  } catch {
    // valor plano legado
  }
  return normalizeSkinVariantForSkin(skin, raw);
}

export function saveSkinVariant(skin: AppSkin, variant: AppSkinVariant): AppSkinVariant {
  const normalized = normalizeSkinVariantForSkin(skin, variant);
  if (typeof localStorage === 'undefined') return normalized;
  try {
    let map: Record<string, string> = {};
    const existing = localStorage.getItem(KEYS.SKIN_VARIANT);
    if (existing) {
      try {
        const parsed = JSON.parse(existing) as Record<string, string>;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          map = { ...parsed };
        }
      } catch {
        // sobrescribir valor plano legado
      }
    }
    map[skin] = normalized;
    localStorage.setItem(KEYS.SKIN_VARIANT, JSON.stringify(map));
  } catch {
    // ignorar si localStorage no permite escritura
  }
  return normalized;
}

export function getUnlockedSkinsForLicense(
  licencia: LicenciaState | null | undefined,
  proActive: boolean
): AppSkin[] {
  // Básica y Navideña disponibles en Versión Gratuita y en todos los planes PRO
  if (!proActive) {
    return ['basica', 'navidena'];
  }
  const hasExplicitPermanentFlag = Boolean(
    licencia &&
      (licencia.plan === 'vitalicia' ||
        licencia.tipo === 'prueba_gratis' ||
        licencia.cortesia === true ||
        licencia.isVitalicia === true)
  );
  if (hasExplicitPermanentFlag) {
    return ['basica', 'navidena', 'ejecutiva', 'industrial'];
  }
  if (!licencia || !licencia.active) {
    return ['basica', 'navidena'];
  }
  const code = String(licencia.planCode || '').trim().toUpperCase();
  const key = String(licencia.activatedKey || '').trim().toUpperCase();
  // Prueba PRO / Promo Colega (3 días) mantiene Básica y Navideña; Ejecutiva e Industrial PRO son exclusivas de planes de pago / permanentes
  if (code === 'G' || code === 'D3' || /^AP-G-/i.test(key) || /^AP-D3-/i.test(key)) {
    return ['basica', 'navidena'];
  }
  // Planes PRO de pago (30 días, 90 días, 1 Año, Permanente/Vitalicio) desbloquean las 4 carátulas
  return ['basica', 'navidena', 'ejecutiva', 'industrial'];
}

export function isSkinUnlockedForLicense(
  skin: AppSkin,
  licencia: LicenciaState | null | undefined,
  proActive: boolean
): boolean {
  return getUnlockedSkinsForLicense(licencia, proActive).includes(skin);
}

export function getSkinPlanRequirementLabel(skin: AppSkin): string {
  if (skin === 'ejecutiva' || skin === 'industrial') return 'Planes PRO (30d, 90d o 1 Año)';
  return 'Versión Gratuita y PRO';
}

export function loadLegalDisclaimerAccepted(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return safeStorageGet(KEYS.LEGAL_DISCLAIMER_ACCEPTED) === '1';
}

export function saveLegalDisclaimerAccepted(accepted: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (accepted) {
      localStorage.setItem(KEYS.LEGAL_DISCLAIMER_ACCEPTED, '1');
    } else {
      localStorage.removeItem(KEYS.LEGAL_DISCLAIMER_ACCEPTED);
    }
  } catch {
    // ignorar
  }
}

// ==================== USO ÚNICO PROMO COLEGA (3 DÍAS GRATIS) ====================
export interface PromoColegaUsageRecord {
  deviceId: string;
  promo_colega_usada: boolean;
  fecha_activacion_colega: number | null;
}

export function loadPromoColegaUsage(deviceId: string): PromoColegaUsageRecord {
  const normId = normalizeDeviceIdInput(deviceId) || String(deviceId || '').trim().toUpperCase();
  const fallback: PromoColegaUsageRecord = {
    deviceId: normId,
    promo_colega_usada: false,
    fecha_activacion_colega: null,
  };
  if (typeof localStorage === 'undefined') return fallback;
  const raw = safeJsonParse<Partial<PromoColegaUsageRecord> | Record<string, Partial<PromoColegaUsageRecord>> | null>(
    safeStorageGet(KEYS.PROMO_COLEGA_USAGE),
    null
  );
  if (!raw || typeof raw !== 'object') return fallback;
  // Soporta almacenamiento por mapa de deviceId o registro directo
  const byMap = (raw as Record<string, Partial<PromoColegaUsageRecord>>)[normId];
  const rec = byMap && typeof byMap === 'object' ? byMap : (raw as Partial<PromoColegaUsageRecord>);
  if (rec.deviceId && normalizeDeviceIdInput(rec.deviceId) !== normId && !byMap) {
    return fallback;
  }
  const used = Boolean(rec.promo_colega_usada);
  const ts =
    typeof rec.fecha_activacion_colega === 'number' && Number.isFinite(rec.fecha_activacion_colega)
      ? rec.fecha_activacion_colega
      : null;
  return {
    deviceId: normId,
    promo_colega_usada: used,
    fecha_activacion_colega: used ? ts : null,
  };
}

export function savePromoColegaUsage(
  deviceId: string,
  used: boolean,
  activatedAt: number | null
): PromoColegaUsageRecord {
  const normId = normalizeDeviceIdInput(deviceId) || String(deviceId || '').trim().toUpperCase();
  const nextRec: PromoColegaUsageRecord = {
    deviceId: normId,
    promo_colega_usada: Boolean(used),
    fecha_activacion_colega: used && typeof activatedAt === 'number' && Number.isFinite(activatedAt) ? activatedAt : null,
  };
  if (typeof localStorage === 'undefined') return nextRec;
  try {
    const existingRaw = safeJsonParse<Record<string, PromoColegaUsageRecord>>(
      localStorage.getItem(KEYS.PROMO_COLEGA_USAGE),
      {}
    );
    const nextMap: Record<string, PromoColegaUsageRecord> =
      existingRaw && typeof existingRaw === 'object' && !Array.isArray(existingRaw)
        ? { ...existingRaw }
        : {};
    nextMap[normId] = nextRec;
    localStorage.setItem(KEYS.PROMO_COLEGA_USAGE, JSON.stringify(nextMap));
  } catch {
    // ignorar si localStorage no permite escritura
  }
  return nextRec;
}

// ==================== BONO +5 DÍAS PRO POR INVITAR A 3 COLEGAS ====================
export interface Referral5dBonusRecord {
  deviceId: string;
  claimed: boolean;
  claimedAt: number | null;
}

export function loadReferral5dBonus(deviceId: string): Referral5dBonusRecord {
  const normId = normalizeDeviceIdInput(deviceId) || String(deviceId || '').trim().toUpperCase();
  const fallback: Referral5dBonusRecord = {
    deviceId: normId,
    claimed: false,
    claimedAt: null,
  };
  if (typeof localStorage === 'undefined') return fallback;
  const raw = safeJsonParse<Record<string, Partial<Referral5dBonusRecord>> | null>(
    safeStorageGet(KEYS.REFERRAL_5D_BONUS),
    null
  );
  if (!raw || typeof raw !== 'object') return fallback;
  const rec = raw[normId];
  if (!rec || typeof rec !== 'object') return fallback;
  const claimed = Boolean(rec.claimed);
  const ts =
    typeof rec.claimedAt === 'number' && Number.isFinite(rec.claimedAt)
      ? rec.claimedAt
      : null;
  return {
    deviceId: normId,
    claimed,
    claimedAt: claimed ? ts : null,
  };
}

export function saveReferral5dBonus(
  deviceId: string,
  claimed: boolean,
  claimedAt: number | null
): Referral5dBonusRecord {
  const normId = normalizeDeviceIdInput(deviceId) || String(deviceId || '').trim().toUpperCase();
  const nextRec: Referral5dBonusRecord = {
    deviceId: normId,
    claimed: Boolean(claimed),
    claimedAt: claimed && typeof claimedAt === 'number' && Number.isFinite(claimedAt) ? claimedAt : null,
  };
  if (typeof localStorage === 'undefined') return nextRec;
  try {
    const existingRaw = safeJsonParse<Record<string, Referral5dBonusRecord>>(
      localStorage.getItem(KEYS.REFERRAL_5D_BONUS),
      {}
    );
    const nextMap: Record<string, Referral5dBonusRecord> =
      existingRaw && typeof existingRaw === 'object' && !Array.isArray(existingRaw)
        ? { ...existingRaw }
        : {};
    nextMap[normId] = nextRec;
    localStorage.setItem(KEYS.REFERRAL_5D_BONUS, JSON.stringify(nextMap));
  } catch {
    // ignorar si localStorage no permite escritura
  }
  return nextRec;
}

export function formatDateTimeExact(ts: number | null | undefined): string {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return '—';
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

// ==================== TUTORIAL GUIADO & CUOTA ASISTENTE & VIDEO TUTORIALES ====================

export function loadGuidedTutorialSeen(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return safeStorageGet(KEYS.TUTORIAL_SEEN) === '1';
}

export function saveGuidedTutorialSeen(seen: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.TUTORIAL_SEEN, seen ? '1' : '0');
  } catch {
    // ignorar
  }
}

export function getTodayDateKey(now = Date.now()): string {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function loadAssistantDailyQuota(): { dateKey: string; count: number } {
  const today = getTodayDateKey();
  if (typeof localStorage === 'undefined') return { dateKey: today, count: 0 };
  const parsed = safeJsonParse<{ dateKey?: string; count?: number }>(
    safeStorageGet(KEYS.ASSISTANT_QUOTA),
    {}
  );
  if (parsed.dateKey === today && typeof parsed.count === 'number' && Number.isFinite(parsed.count)) {
    return { dateKey: today, count: Math.max(0, Math.floor(parsed.count)) };
  }
  return { dateKey: today, count: 0 };
}

export function incrementAssistantDailyQuota(): { dateKey: string; count: number } {
  const cur = loadAssistantDailyQuota();
  const next = { dateKey: cur.dateKey, count: cur.count + 1 };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(KEYS.ASSISTANT_QUOTA, JSON.stringify(next));
    } catch {
      // ignorar
    }
  }
  return next;
}

export type TutorialVideoCategory =
  | 'primeros-pasos'
  | 'ventanas-puertas'
  | 'optimizacion-vidrio'
  | 'cotizaciones-pdf';

export interface TutorialVideoItem {
  id: string;
  titulo: string;
  categoria: TutorialVideoCategory;
  descripcion: string;
  url: string;
  orden: number;
  createdAt: number;
  updatedAt: number;
  isLocalOnly?: boolean;
}

export function loadTutorialVideosCache(): TutorialVideoItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = safeJsonParse<unknown[]>(safeStorageGet(KEYS.TUTORIAL_VIDEOS_CACHE), []);
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is TutorialVideoItem => Boolean(item && typeof item === 'object' && typeof (item as TutorialVideoItem).id === 'string'))
      .sort((a, b) => (a.orden ?? 999) - (b.orden ?? 999) || (b.updatedAt || 0) - (a.updatedAt || 0));
  } catch {
    return [];
  }
}

export function saveTutorialVideosCache(videos: TutorialVideoItem[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.TUTORIAL_VIDEOS_CACHE, JSON.stringify(videos.slice(0, 200)));
  } catch {
    // ignorar si cuota llena
  }
}

// ==================== TÉRMINOS, PRECIOS DE REFERENCIA Y MENSAJES ADMIN ====================

export function loadTermsAcceptedAt(): number | null {
  if (typeof localStorage === 'undefined') return null;
  const raw = safeStorageGet(KEYS.TERMS_ACCEPTED_AT);
  if (!raw) return null;
  const ts = Number(raw);
  return Number.isFinite(ts) && ts > 0 ? ts : null;
}

export function saveTermsAcceptedAt(ts: number): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.TERMS_ACCEPTED_AT, String(Math.round(ts)));
  } catch {
    // ignorar
  }
}

export function loadReadAdminMessageIds(): string[] {
  if (typeof localStorage === 'undefined') return [];
  const raw = safeJsonParse<unknown>(safeStorageGet(KEYS.READ_ADMIN_MESSAGES), []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 300);
}

export function markAdminMessageIdRead(messageId: string): string[] {
  const cur = loadReadAdminMessageIds();
  if (!messageId || cur.includes(messageId)) return cur;
  const next = [messageId, ...cur].slice(0, 300);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(KEYS.READ_ADMIN_MESSAGES, JSON.stringify(next));
    } catch {
      // ignorar
    }
  }
  return next;
}

export function loadReferencePricesCache(): ReferencePricesDoc | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = safeJsonParse<ReferencePricesDoc | null>(
      safeStorageGet(KEYS.REFERENCE_PRICES_CACHE),
      null
    );
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return null;
    return raw;
  } catch {
    return null;
  }
}

export function saveReferencePricesCache(doc: ReferencePricesDoc): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.REFERENCE_PRICES_CACHE, JSON.stringify(doc));
  } catch {
    // ignorar
  }
}

export function loadAdminMessagesCache(): AdminMessageItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = safeJsonParse<unknown>(safeStorageGet(KEYS.ADMIN_MESSAGES_CACHE), []);
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is AdminMessageItem => Boolean(item && typeof item === 'object' && typeof (item as AdminMessageItem).id === 'string'))
      .map((item) => ({
        ...item,
        titulo: typeof item.titulo === 'string' ? item.titulo : '',
        cuerpo: typeof item.cuerpo === 'string' ? item.cuerpo : '',
        createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : 0,
      }))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch {
    return [];
  }
}

export function saveAdminMessagesCache(list: AdminMessageItem[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEYS.ADMIN_MESSAGES_CACHE, JSON.stringify(list.slice(0, 100)));
  } catch {
    // ignorar
  }
}

export function loadHomeMenuLayout(): HomeMenuLayout {
  if (typeof localStorage === 'undefined') {
    return cloneHomeMenuLayout(DEFAULT_HOME_MENU_LAYOUT);
  }
  try {
    const raw = safeJsonParse<unknown>(safeStorageGet(KEYS.HOME_MENU_LAYOUT), null);
    return normalizeHomeMenuLayout(raw);
  } catch {
    return cloneHomeMenuLayout(DEFAULT_HOME_MENU_LAYOUT);
  }
}

export function saveHomeMenuLayout(layout: HomeMenuLayout): HomeMenuLayout {
  const normalized = normalizeHomeMenuLayout(layout);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(KEYS.HOME_MENU_LAYOUT, JSON.stringify(normalized));
    } catch {
      // ignorar si localStorage no permite escritura
    }
  }
  return normalized;
}

export function normalizeCatalogVigenciaLabel(raw: unknown): string {
  const clean = typeof raw === 'string' ? raw.trim().slice(0, 140) : '';
  return clean || DEFAULT_CATALOG_VIGENCIA_LABEL;
}

export function loadCatalogVigenciaLabel(): string {
  if (typeof localStorage === 'undefined') return DEFAULT_CATALOG_VIGENCIA_LABEL;
  try {
    const raw = localStorage.getItem(KEYS.CATALOG_VIGENCIA_LABEL);
    return normalizeCatalogVigenciaLabel(raw);
  } catch {
    return DEFAULT_CATALOG_VIGENCIA_LABEL;
  }
}

export function saveCatalogVigenciaLabel(label: string): string {
  const normalized = normalizeCatalogVigenciaLabel(label);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(KEYS.CATALOG_VIGENCIA_LABEL, normalized);
    } catch {
      // ignorar
    }
  }
  return normalized;
}

const REGISTERED_USER_PROFILE_KEY = 'aluminero_registered_user_profile_v1';

export function loadRegisteredUserProfile(): RegisteredUserLocalProfile | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const parsed = safeJsonParse<Partial<RegisteredUserLocalProfile> | null>(
      safeStorageGet(REGISTERED_USER_PROFILE_KEY),
      null
    );
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid.trim()) return null;
    if (typeof parsed.nombreCompleto !== 'string' || parsed.nombreCompleto.trim().length < 2) {
      return null;
    }
    return {
      uid: parsed.uid.trim(),
      nombreCompleto: parsed.nombreCompleto.trim().slice(0, 140),
      correo: typeof parsed.correo === 'string' ? parsed.correo.trim().toLowerCase().slice(0, 160) : '',
      authProvider: parsed.authProvider === 'google' ? 'google' : 'manual',
      registeredAt: Number(parsed.registeredAt) || Date.now(),
      termsAcceptedAt: Number(parsed.termsAcceptedAt) || Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveRegisteredUserProfile(
  profile: RegisteredUserLocalProfile
): RegisteredUserLocalProfile {
  const clean: RegisteredUserLocalProfile = {
    uid: String(profile.uid || '').trim(),
    nombreCompleto: String(profile.nombreCompleto || '').trim().slice(0, 140),
    correo: String(profile.correo || '').trim().toLowerCase().slice(0, 160),
    authProvider: profile.authProvider === 'google' ? 'google' : 'manual',
    registeredAt: Number(profile.registeredAt) || Date.now(),
    termsAcceptedAt: Number(profile.termsAcceptedAt) || Date.now(),
  };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(REGISTERED_USER_PROFILE_KEY, JSON.stringify(clean));
    } catch {
      // ignorar cuota
    }
  }
  return clean;
}

export function loadLocalCatalogVersion(): number {
  if (typeof localStorage === 'undefined') return 0;
  try {
    return parseCatalogVersionNumber(localStorage.getItem(KEYS.CATALOG_VERSION));
  } catch {
    return 0;
  }
}

export function saveLocalCatalogVersion(version: number): number {
  const safe = parseCatalogVersionNumber(version) || DEFAULT_CATALOG_VERSION;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(KEYS.CATALOG_VERSION, String(safe));
    } catch {
      // ignore storage quota errors
    }
  }
  return safe;
}

export interface IncrementCatalogVersionOptions {
  totalItems?: number;
  totalWithImages?: number;
  publishedByEmail?: string;
  nowMs?: number;
  /** Optional override for reading the remote catalog meta (used by tests or callers that already fetched it). */
  readRemoteMeta?: () => Promise<{
    version: number;
    totalItems?: number;
    totalWithImages?: number;
  } | null>;
  /** Optional override for writing the incremented catalog meta (defaults to Firestore `catalogo_global/catalog_meta`). */
  writeRemoteMeta?: (payload: CatalogGlobalMetaDoc) => Promise<void>;
}

/**
 * Reads the remote/current catalog version (unstuck from legacy v42 -> v43, v44, etc.),
 * increments it automatically (`max(remote, local, 42) + 1`), saves the updated
 * `catalogo_global/catalog_meta` document (`publico: true`) to Firestore, and updates
 * `alumpro_catalog_version` in `localStorage`.
 */
export async function incrementAndSaveCatalogVersion(
  options: IncrementCatalogVersionOptions = {}
): Promise<{ previousVersion: number; version: number; meta: CatalogGlobalMetaDoc }> {
  const localVersion = loadLocalCatalogVersion();
  let remoteVersion = 0;
  let remoteTotalItems = 0;
  let remoteTotalWithImages = 0;
  let resolvedEmail = options.publishedByEmail;

  if (options.readRemoteMeta) {
    const remote = await options.readRemoteMeta();
    if (remote) {
      remoteVersion = parseCatalogVersionNumber(remote.version);
      remoteTotalItems = Number(remote.totalItems) || 0;
      remoteTotalWithImages = Number(remote.totalWithImages) || 0;
    }
  } else {
    const [{ doc, getDoc }, { auth, db }] = await Promise.all([
      import('firebase/firestore'),
      import('../firebase'),
    ]);
    if (!auth.currentUser) {
      throw new Error('AUTH_REQUIRED');
    }
    if (!resolvedEmail && auth.currentUser.email) {
      resolvedEmail = auth.currentUser.email;
    }
    try {
      const snap = await getDoc(doc(db, CATALOG_GLOBAL_COLLECTION, CATALOG_GLOBAL_META_DOC_ID));
      if (snap.exists()) {
        const data = snap.data() as Record<string, unknown>;
        remoteVersion = parseCatalogVersionNumber(data.version);
        remoteTotalItems = Number(data.totalItems) || 0;
        remoteTotalWithImages = Number(data.totalWithImages) || 0;
      }
    } catch {
      // If meta doc does not exist yet or cannot be read, fall back cleanly to baseline
    }
  }

  const previousVersion = Math.max(remoteVersion, localVersion, DEFAULT_CATALOG_VERSION - 1);
  const nextVersion = computeNextCatalogVersion(
    remoteVersion,
    localVersion,
    DEFAULT_CATALOG_VERSION
  );

  const meta = buildCatalogGlobalMetaPayload({
    version: nextVersion,
    totalItems: options.totalItems ?? remoteTotalItems,
    totalWithImages: options.totalWithImages ?? remoteTotalWithImages,
    publishedByEmail: resolvedEmail,
    nowMs: options.nowMs ?? Date.now(),
  });

  if (options.writeRemoteMeta) {
    await options.writeRemoteMeta(meta);
  } else {
    const [{ doc, setDoc }, { auth, db, handleFirestoreError, OperationType }] = await Promise.all([
      import('firebase/firestore'),
      import('../firebase'),
    ]);
    if (!auth.currentUser) {
      throw new Error('AUTH_REQUIRED');
    }
    try {
      await setDoc(doc(db, CATALOG_GLOBAL_COLLECTION, CATALOG_GLOBAL_META_DOC_ID), meta, {
        merge: true,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `${CATALOG_GLOBAL_COLLECTION}/${CATALOG_GLOBAL_META_DOC_ID}`
      );
    }
  }

  saveLocalCatalogVersion(nextVersion);
  return { previousVersion, version: nextVersion, meta };
}

export function loadGlobalCatalogCache(): CatalogGlobalCacheSnapshot | null {
  const memOrSmart = readSmartCacheSync<CatalogGlobalCacheSnapshot>('catalogo_global');
  if (memOrSmart?.data && typeof memOrSmart.data === 'object') {
    const d = memOrSmart.data;
    return {
      version: parseCatalogVersionNumber(d.version) || loadLocalCatalogVersion() || DEFAULT_CATALOG_VERSION,
      updatedAt: Number(d.updatedAt) || memOrSmart.savedAt || 0,
      perfiles: Array.isArray(d.perfiles) ? d.perfiles : [],
      herrajes: Array.isArray(d.herrajes) ? d.herrajes : [],
    };
  }
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = safeJsonParse<Partial<CatalogGlobalCacheSnapshot> | null>(
      localStorage.getItem(KEYS.CATALOG_GLOBAL_CACHE),
      null
    );
    if (!raw || typeof raw !== 'object') return null;
    const version = parseCatalogVersionNumber(raw.version);
    const perfiles = Array.isArray(raw.perfiles) ? raw.perfiles : [];
    const herrajes = Array.isArray(raw.herrajes) ? raw.herrajes : [];
    return {
      version: version || loadLocalCatalogVersion() || DEFAULT_CATALOG_VERSION,
      updatedAt: Number(raw.updatedAt) || 0,
      perfiles,
      herrajes,
    };
  } catch {
    return null;
  }
}

export async function loadGlobalCatalogCacheAsync(): Promise<{
  snapshot: CatalogGlobalCacheSnapshot;
  savedAt: number;
} | null> {
  const fromSmart = await readSmartCache<CatalogGlobalCacheSnapshot>('catalogo_global');
  if (fromSmart?.data && typeof fromSmart.data === 'object') {
    const d = fromSmart.data;
    return {
      savedAt: fromSmart.savedAt,
      snapshot: {
        version:
          parseCatalogVersionNumber(d.version) || loadLocalCatalogVersion() || DEFAULT_CATALOG_VERSION,
        updatedAt: Number(d.updatedAt) || fromSmart.savedAt || 0,
        perfiles: Array.isArray(d.perfiles) ? d.perfiles : [],
        herrajes: Array.isArray(d.herrajes) ? d.herrajes : [],
      },
    };
  }
  const syncFallback = loadGlobalCatalogCache();
  if (syncFallback) {
    return {
      savedAt: syncFallback.updatedAt || 0,
      snapshot: syncFallback,
    };
  }
  return null;
}

export function saveGlobalCatalogCache(snapshot: CatalogGlobalCacheSnapshot): boolean {
  const safeVersion = parseCatalogVersionNumber(snapshot.version) || DEFAULT_CATALOG_VERSION;
  saveLocalCatalogVersion(safeVersion);
  const savedAt = Date.now();
  const payload: CatalogGlobalCacheSnapshot = {
    version: safeVersion,
    updatedAt: Number(snapshot.updatedAt) || savedAt,
    perfiles: Array.isArray(snapshot.perfiles) ? snapshot.perfiles : [],
    herrajes: Array.isArray(snapshot.herrajes) ? snapshot.herrajes : [],
  };

  // Persistir SIEMPRE copia íntegra (incluyendo recortes WebP) en IndexedDB con marca de tiempo (TTL 12h)
  void writeSmartCache('catalogo_global', payload, {
    savedAt,
    version: safeVersion,
    itemCount: payload.perfiles.length + payload.herrajes.length,
    skipLocalStorageData: true,
  });

  if (typeof localStorage === 'undefined') return true;
  try {
    localStorage.setItem(KEYS.CATALOG_GLOBAL_CACHE, JSON.stringify(payload));
    return true;
  } catch {
    // Si el catálogo completo con recortes WebP supera el límite de ~5MB de localStorage,
    // los recortes completos permanecen intactos en IndexedDB (`aluminero_smart_firestore_cache_v1`)
    // para evitar recargas repetidas desde Firestore.
    return true;
  }
}






