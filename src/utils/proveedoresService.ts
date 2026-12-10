import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isFirestoreOfflineError,
  isFirestorePermissionDeniedError,
  isFirestoreQuotaExceededError,
  OperationType,
} from '../firebase';
import {
  clearFirestoreQuotaCircuit,
  getFirestoreQuotaCircuitUntil,
  markFirestoreQuotaExceeded,
  QUOTA_EXCEEDED_FRIENDLY_MESSAGE,
  readSmartCacheMetaSync,
  shouldFetchFromFirestore,
  SMART_CACHE_TTL_MS,
  writeSmartCache,
} from './smartFirestoreCache';
import {
  CATALOGO_PERFILES,
  formatEstadoMunicipio,
  HERRAJES_INVENTARIO_CATALOGO,
  inferEstadoFromUbicacion,
  normalizeEstadoMexico,
  type KitCompletoMostrador,
} from './alumineroLogic';

export const PROVEEDORES_COLLECTION = 'proveedores';
export const PEDIDOS_PROVEEDORES_COLLECTION = 'pedidos_proveedores';

const LS_PROVEEDORES_KEY = 'aluminero_proveedores_v1';
const LS_PEDIDOS_KEY = 'aluminero_pedidos_proveedores_v1';
const LS_ACTIVE_PROVIDER_CODE_KEY = 'aluminero_provider_portal_code_v1';
const PROVEEDORES_UPDATED_EVENT = 'aluminero:proveedores-updated';
const PEDIDOS_UPDATED_EVENT = 'aluminero:pedidos-updated';

export type ProveedorCatalogCategoria =
  | 'Perfil'
  | 'Herraje'
  | 'Escuadra'
  | 'Felpa'
  | 'Vinil'
  | 'Vidrio';

export interface ProveedorPrecioItem {
  clave: string;
  nombre: string;
  marca: string;
  categoria: ProveedorCatalogCategoria;
  precioUnitario: number;
  unidad: string;
  coloresDisponibles: string[];
  disponible: boolean;
  updatedAt: number;
}

export interface ProveedorRegistro {
  id: string;
  codigoUnico: string;
  ownerUid?: string;
  nombreComercial: string;
  contacto: string;
  telefono: string;
  estado?: string;
  municipio?: string;
  ciudad: string;
  marcas: string[];
  activo: boolean;
  clabeSpei: string;
  banco: string;
  titularCuenta: string;
  enlacePago: string;
  notasCobro: string;
  preciosCatalogo: ProveedorPrecioItem[];
  createdAt: number;
  updatedAt: number;
}

export type PedidoProveedorStatus =
  | 'Enviado'
  | 'Recibido'
  | 'En preparación'
  | 'Listo para entrega'
  | 'Entregado';

export const PEDIDO_PROVEEDOR_STATUS_OPTIONS: PedidoProveedorStatus[] = [
  'Recibido',
  'En preparación',
  'Listo para entrega',
  'Entregado',
];

export interface PedidoProveedorStepMeta {
  index: number;
  key: string;
  label: string;
  shortLabel: string;
}

export const PEDIDO_PROVEEDOR_STEPS: PedidoProveedorStepMeta[] = [
  { index: 0, key: 'enviado', label: 'Enviado', shortLabel: 'Enviado' },
  { index: 1, key: 'preparacion', label: 'Confirmado / En preparación', shortLabel: 'En prep.' },
  { index: 2, key: 'listo', label: 'Listo para entrega', shortLabel: 'Listo' },
  { index: 3, key: 'entregado', label: 'Entregado', shortLabel: 'Entregado' },
];

export interface PedidoProveedorItem {
  categoria: string;
  claveOficial: string;
  nombreTecnico: string;
  cantidad: number;
  unidad: string;
  colorAcabado: string;
  precioUnitarioSugerido?: number;
}

export interface PedidoProveedor {
  id: string;
  folio: string;
  proveedorId: string;
  proveedorNombre: string;
  proveedorCodigo: string;
  clienteUid: string;
  clienteDeviceId: string;
  tallerNombre: string;
  tallerTelefono: string;
  proyecto: string;
  itemsFaltantes: PedidoProveedorItem[];
  estatus: PedidoProveedorStatus;
  totalConfirmado: number | null;
  notaProveedor: string;
  clabeSpeiSnapshot: string;
  bancoSnapshot: string;
  titularSnapshot: string;
  enlacePagoSnapshot: string;
  comprobantePagoRef: string;
  comprobantePagoDataUrl: string;
  pagoReportadoAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export const SUPPLIER_CATALOG_BRANDS = [
  'Herralum',
  'Panorama',
  'Indalum',
  'Perfileto',
  'Alumer',
  'Cuprum',
] as const;

export const SUPPLIER_COLOR_OPTIONS = [
  'Natural',
  'Blanco',
  'Negro',
  'Bronce',
  'Champagne',
  'Madera',
  'Gris Europa',
  'Cromo / Inox',
] as const;

export interface OfficialSupplierKeyTemplate {
  clave: string;
  nombre: string;
  marca: string;
  categoria: ProveedorCatalogCategoria;
  unidad: string;
  precioBaseSugerido: number;
}

export function buildOfficialSupplierCatalogTemplates(): OfficialSupplierKeyTemplate[] {
  const perfiles: OfficialSupplierKeyTemplate[] = CATALOGO_PERFILES.slice(0, 48).map((p, idx) => {
    const brandPool = ['Alumer', 'Indalum', 'Panorama', 'Perfileto', 'Cuprum'];
    const marca = p.marcaCatalogo || brandPool[idx % brandPool.length];
    const fam = String(p.familia || '');
    const sistemaLabel = p.sistemaCatalogo || fam || 'Aluminio';
    return {
      clave: (p.codigoRef || p.id).trim(),
      nombre: `${p.nombre} (${sistemaLabel})`,
      marca,
      categoria: 'Perfil',
      unidad: 'tramo 6.10 m',
      precioBaseSugerido: fam.includes('euro')
        ? 1180
        : fam.includes('puerta')
          ? 1050
          : fam === '2'
            ? 620
            : 860,
    };
  });

  const herrajes: OfficialSupplierKeyTemplate[] = HERRAJES_INVENTARIO_CATALOGO.map((h) => {
    const cat: ProveedorCatalogCategoria =
      h.categoria === 'Viniles'
        ? 'Vinil'
        : h.categoria === 'Felpas y Sellos'
          ? 'Felpa'
          : h.categoria === 'Tornillería y Escuadras'
            ? 'Escuadra'
            : 'Herraje';
    const prefix =
      cat === 'Herraje'
        ? 'HL'
        : cat === 'Escuadra'
          ? 'HL-ESC'
          : cat === 'Felpa'
            ? 'AL-FEL'
            : 'AL-VIN';
    const codeSuffix = h.id.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 7);
    return {
      clave: `${prefix}-${codeSuffix}`,
      nombre: h.nombre,
      marca: cat === 'Herraje' || cat === 'Escuadra' ? 'Herralum' : 'Alumer / Panorama',
      categoria: cat,
      unidad: h.unidad,
      precioBaseSugerido: h.precioSugerido || 65,
    };
  });

  return [...perfiles, ...herrajes];
}

export function normalizeProveedorCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 28);
}

export function generateProveedorCode(nombreComercial?: string): string {
  const cleanPrefix = String(nombreComercial || 'ALU')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4)
    .padEnd(3, 'X');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `PROV-${cleanPrefix}-${suffix}`;
}

export function validateClabeSpei(raw: string): boolean {
  const digits = String(raw || '').replace(/\s+/g, '');
  if (!digits) return true;
  return /^\d{18}$/.test(digits);
}

export function getPedidoProgressIndex(estatus: PedidoProveedorStatus): number {
  switch (estatus) {
    case 'Enviado':
      return 0;
    case 'Recibido':
    case 'En preparación':
      return 1;
    case 'Listo para entrega':
      return 2;
    case 'Entregado':
      return 3;
    default:
      return 0;
  }
}

export function buildMissingOrderItemsFromKit(kit: KitCompletoMostrador): PedidoProveedorItem[] {
  const source = kit.faltantes.length > 0 ? kit.faltantes : kit.todos;
  return source
    .filter((it) => (kit.faltantes.length > 0 ? it.faltante > 0 : it.cantidadRequerida > 0))
    .map((it) => ({
      categoria: it.categoria,
      claveOficial: it.claveOficial,
      nombreTecnico: it.nombreTecnico,
      cantidad: kit.faltantes.length > 0 ? it.faltante : it.cantidadRequerida,
      unidad: it.unidad,
      colorAcabado: it.colorAcabado,
    }));
}

export function createOrderFolio(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rnd = Math.floor(100 + Math.random() * 900);
  return `PED-${yy}${mm}${dd}-${rnd}`;
}

// =========================================================================
// CACHE LOCAL + SINCRONIZACIÓN FIRESTORE EN TIEMPO REAL
// =========================================================================
function safeReadJson<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSavedProviderPortalCode(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return normalizeProveedorCode(window.localStorage.getItem(LS_ACTIVE_PROVIDER_CODE_KEY) || '');
  } catch {
    return '';
  }
}

export function saveProviderPortalCode(code: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const norm = normalizeProveedorCode(code);
    if (norm) window.localStorage.setItem(LS_ACTIVE_PROVIDER_CODE_KEY, norm);
    else window.localStorage.removeItem(LS_ACTIVE_PROVIDER_CODE_KEY);
  } catch {
    // ignore
  }
}

export function loadProveedoresLocal(): ProveedorRegistro[] {
  const stored = safeReadJson<ProveedorRegistro[]>(LS_PROVEEDORES_KEY, []);
  return Array.isArray(stored) ? stored : [];
}

export function saveProveedoresLocal(list: ProveedorRegistro[], emitEvent = true): void {
  safeWriteJson(LS_PROVEEDORES_KEY, list);
  if (emitEvent && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PROVEEDORES_UPDATED_EVENT));
  }
}

export function loadPedidosLocal(): PedidoProveedor[] {
  const stored = safeReadJson<PedidoProveedor[]>(LS_PEDIDOS_KEY, []);
  return Array.isArray(stored) ? stored : [];
}

export function savePedidosLocal(list: PedidoProveedor[], emitEvent = true): void {
  safeWriteJson(LS_PEDIDOS_KEY, list);
  if (emitEvent && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PEDIDOS_UPDATED_EVENT));
  }
}

function mergeById<T extends { id: string; updatedAt?: number }>(local: T[], remote: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of local) {
    if (item?.id) map.set(item.id, item);
  }
  for (const item of remote) {
    if (!item?.id) continue;
    const prev = map.get(item.id);
    if (!prev || (item.updatedAt || 0) >= (prev.updatedAt || 0)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function subscribeProveedores(
  onUpdate: (list: ProveedorRegistro[]) => void,
  onError?: (msg: string) => void,
  forceRefresh: boolean = false
): () => void {
  let closed = false;
  const emitLocal = () => {
    if (!closed) onUpdate(loadProveedoresLocal());
  };
  // Emitir caché local inmediatamente
  emitLocal();

  const onLocalEvent = () => emitLocal();
  const onStorageEvent = (e: StorageEvent) => {
    if (e.key === LS_PROVEEDORES_KEY) emitLocal();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(PROVEEDORES_UPDATED_EVENT, onLocalEvent);
    window.addEventListener('storage', onStorageEvent);
  }

  // Consulta puntual getDocs bajo demanda con TTL de 12h (sin onSnapshot)
  const meta = readSmartCacheMetaSync('proveedores');
  const decision = shouldFetchFromFirestore({
    hasCache: Boolean(meta),
    savedAt: meta?.savedAt ?? 0,
    forceRefresh,
    ttlMs: SMART_CACHE_TTL_MS,
    quotaCircuitOpenUntil: getFirestoreQuotaCircuitUntil(),
  });

  if (decision.shouldFetch) {
    void getDocs(query(collection(db, PROVEEDORES_COLLECTION), limit(250)))
      .then(async (snap) => {
        if (closed) return;
        const remote = (Array.isArray(snap?.docs) ? snap.docs : []).map((d) => ({
          ...(d.data() as ProveedorRegistro),
          id: d.id,
        }));
        const merged = mergeById(loadProveedoresLocal(), remote);
        saveProveedoresLocal(merged, false);
        clearFirestoreQuotaCircuit();
        await writeSmartCache('proveedores', merged, {
          savedAt: Date.now(),
          itemCount: merged.length,
          skipLocalStorageData: true,
        });
        if (!closed) onUpdate(merged);
      })
      .catch((error) => {
        if (closed) return;
        if (isFirestoreQuotaExceededError(error)) {
          markFirestoreQuotaExceeded();
          onError?.(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
          return;
        }
        if (isFirestoreOfflineError(error) || isFirestorePermissionDeniedError(error)) {
          onError?.(
            'Mostrando proveedores guardados localmente (conecta tu cuenta de Google/internet para sincronización en la nube).'
          );
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, PROVEEDORES_COLLECTION);
        } catch (e) {
          onError?.(e instanceof Error ? e.message : String(e));
        }
      });
  } else if (decision.reason === 'quota_backoff') {
    onError?.(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
  }

  return () => {
    closed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener(PROVEEDORES_UPDATED_EVENT, onLocalEvent);
      window.removeEventListener('storage', onStorageEvent);
    }
  };
}

export async function findProveedorByCode(code: string): Promise<ProveedorRegistro | null> {
  const norm = normalizeProveedorCode(code);
  if (!norm) return null;

  const localHit = loadProveedoresLocal().find(
    (p) => normalizeProveedorCode(p.codigoUnico) === norm
  );

  try {
    const q = query(
      collection(db, PROVEEDORES_COLLECTION),
      where('codigoUnico', '==', norm)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const d = snap.docs[0];
      const remote = { ...(d.data() as ProveedorRegistro), id: d.id };
      const merged = mergeById(loadProveedoresLocal(), [remote]);
      saveProveedoresLocal(merged);
      return remote;
    }
  } catch (error) {
    if (!isFirestoreOfflineError(error) && !isFirestorePermissionDeniedError(error)) {
      try {
        handleFirestoreError(error, OperationType.LIST, PROVEEDORES_COLLECTION);
      } catch {
        // fallback to local
      }
    }
  }

  return localHit || null;
}

export async function saveProveedorRecord(
  proveedor: ProveedorRegistro
): Promise<{ ok: boolean; cloudSynced: boolean; proveedor: ProveedorRegistro; warning?: string }> {
  const now = Date.now();
  const currentUid = auth.currentUser?.uid || '';
  const resolvedEstado =
    normalizeEstadoMexico(proveedor.estado) || inferEstadoFromUbicacion(proveedor.ciudad);
  const resolvedMunicipio = String(proveedor.municipio || '').trim().slice(0, 100);
  const resolvedCiudad =
    proveedor.ciudad.trim() || formatEstadoMunicipio(resolvedEstado, resolvedMunicipio);
  const normalized: ProveedorRegistro = {
    ...proveedor,
    id: proveedor.id || `prov-${now}-${Math.random().toString(36).slice(2, 6)}`,
    codigoUnico: normalizeProveedorCode(proveedor.codigoUnico) || generateProveedorCode(proveedor.nombreComercial),
    ownerUid: proveedor.ownerUid || currentUid || '',
    nombreComercial: proveedor.nombreComercial.trim(),
    contacto: proveedor.contacto.trim(),
    telefono: proveedor.telefono.trim(),
    estado: resolvedEstado,
    municipio: resolvedMunicipio,
    ciudad: resolvedCiudad,
    clabeSpei: proveedor.clabeSpei.replace(/\s+/g, '').slice(0, 18),
    banco: proveedor.banco.trim(),
    titularCuenta: proveedor.titularCuenta.trim(),
    enlacePago: proveedor.enlacePago.trim(),
    notasCobro: proveedor.notasCobro.trim(),
    createdAt: proveedor.createdAt || now,
    updatedAt: now,
  };

  const nextLocal = mergeById(loadProveedoresLocal(), [normalized]);
  saveProveedoresLocal(nextLocal);

  try {
    const docRef = doc(db, PROVEEDORES_COLLECTION, normalized.id);
    await setDoc(docRef, normalized, { merge: true });
    return { ok: true, cloudSynced: true, proveedor: normalized };
  } catch (error) {
    if (isFirestoreOfflineError(error) || isFirestorePermissionDeniedError(error)) {
      return {
        ok: true,
        cloudSynced: false,
        proveedor: normalized,
        warning:
          'Guardado localmente. Inicia sesión con Google para replicar cambios en Firestore en tiempo real.',
      };
    }
    handleFirestoreError(error, OperationType.WRITE, `${PROVEEDORES_COLLECTION}/${normalized.id}`);
  }
}

export function subscribePedidosByProveedor(
  proveedorId: string,
  onUpdate: (list: PedidoProveedor[]) => void,
  onError?: (msg: string) => void
): () => void {
  let closed = false;
  const filterLocal = () =>
    loadPedidosLocal()
      .filter((p) => p.proveedorId === proveedorId)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  onUpdate(filterLocal());

  const onLocalEvent = () => {
    if (!closed) onUpdate(filterLocal());
  };
  const onStorageEvent = (e: StorageEvent) => {
    if (e.key === LS_PEDIDOS_KEY && !closed) onUpdate(filterLocal());
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(PEDIDOS_UPDATED_EVENT, onLocalEvent);
    window.addEventListener('storage', onStorageEvent);
  }

  if (getFirestoreQuotaCircuitUntil() <= Date.now()) {
    const q = query(
      collection(db, PEDIDOS_PROVEEDORES_COLLECTION),
      where('proveedorId', '==', proveedorId),
      limit(150)
    );
    void getDocs(q)
      .then((snap) => {
        if (closed) return;
        const remote = (Array.isArray(snap?.docs) ? snap.docs : []).map((d) => ({
          ...(d.data() as PedidoProveedor),
          id: d.id,
        }));
        const mergedAll = mergeById(loadPedidosLocal(), remote);
        savePedidosLocal(mergedAll, false);
        clearFirestoreQuotaCircuit();
        if (!closed) {
          onUpdate(
            mergedAll
              .filter((p) => p.proveedorId === proveedorId)
              .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          );
        }
      })
      .catch((error) => {
        if (closed) return;
        if (isFirestoreQuotaExceededError(error)) {
          markFirestoreQuotaExceeded();
          onError?.(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
          return;
        }
        if (isFirestoreOfflineError(error) || isFirestorePermissionDeniedError(error)) {
          onError?.('Mostrando pedidos locales del proveedor.');
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, PEDIDOS_PROVEEDORES_COLLECTION);
        } catch (e) {
          onError?.(e instanceof Error ? e.message : String(e));
        }
      });
  } else {
    onError?.(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
  }

  return () => {
    closed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener(PEDIDOS_UPDATED_EVENT, onLocalEvent);
      window.removeEventListener('storage', onStorageEvent);
    }
  };
}

export function subscribePedidosByCliente(
  clienteDeviceId: string,
  onUpdate: (list: PedidoProveedor[]) => void,
  onError?: (msg: string) => void
): () => void {
  let closed = false;
  const uid = auth.currentUser?.uid || '';
  const matchesClient = (p: PedidoProveedor) =>
    p.clienteDeviceId === clienteDeviceId || (Boolean(uid) && p.clienteUid === uid);
  const filterLocal = () =>
    loadPedidosLocal()
      .filter(matchesClient)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  onUpdate(filterLocal());

  const onLocalEvent = () => {
    if (!closed) onUpdate(filterLocal());
  };
  const onStorageEvent = (e: StorageEvent) => {
    if (e.key === LS_PEDIDOS_KEY && !closed) onUpdate(filterLocal());
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(PEDIDOS_UPDATED_EVENT, onLocalEvent);
    window.addEventListener('storage', onStorageEvent);
  }

  if (getFirestoreQuotaCircuitUntil() <= Date.now()) {
    const q = query(
      collection(db, PEDIDOS_PROVEEDORES_COLLECTION),
      where('clienteDeviceId', '==', clienteDeviceId),
      limit(150)
    );
    void getDocs(q)
      .then((snap) => {
        if (closed) return;
        const remote = (Array.isArray(snap?.docs) ? snap.docs : []).map((d) => ({
          ...(d.data() as PedidoProveedor),
          id: d.id,
        }));
        const mergedAll = mergeById(loadPedidosLocal(), remote);
        savePedidosLocal(mergedAll, false);
        clearFirestoreQuotaCircuit();
        if (!closed) {
          onUpdate(
            mergedAll
              .filter(matchesClient)
              .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          );
        }
      })
      .catch((error) => {
        if (closed) return;
        if (isFirestoreQuotaExceededError(error)) {
          markFirestoreQuotaExceeded();
          onError?.(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
          return;
        }
        if (isFirestoreOfflineError(error) || isFirestorePermissionDeniedError(error)) {
          onError?.('Mostrando seguimiento local de pedidos.');
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, PEDIDOS_PROVEEDORES_COLLECTION);
        } catch (e) {
          onError?.(e instanceof Error ? e.message : String(e));
        }
      });
  } else {
    onError?.(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
  }

  return () => {
    closed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener(PEDIDOS_UPDATED_EVENT, onLocalEvent);
      window.removeEventListener('storage', onStorageEvent);
    }
  };
}

export async function createPedidoProveedor(
  input: Omit<
    PedidoProveedor,
    'id' | 'folio' | 'clienteUid' | 'estatus' | 'totalConfirmado' | 'notaProveedor' | 'comprobantePagoRef' | 'comprobantePagoDataUrl' | 'pagoReportadoAt' | 'createdAt' | 'updatedAt'
  >
): Promise<{ ok: boolean; cloudSynced: boolean; pedido: PedidoProveedor; warning?: string }> {
  const now = Date.now();
  const pedido: PedidoProveedor = {
    ...input,
    id: `ped-${now}-${Math.random().toString(36).slice(2, 6)}`,
    folio: createOrderFolio(),
    clienteUid: auth.currentUser?.uid || '',
    estatus: 'Enviado',
    totalConfirmado: null,
    notaProveedor: '',
    comprobantePagoRef: '',
    comprobantePagoDataUrl: '',
    pagoReportadoAt: null,
    createdAt: now,
    updatedAt: now,
  };

  const merged = mergeById(loadPedidosLocal(), [pedido]);
  savePedidosLocal(merged);

  try {
    await setDoc(doc(db, PEDIDOS_PROVEEDORES_COLLECTION, pedido.id), pedido);
    return { ok: true, cloudSynced: true, pedido };
  } catch (error) {
    if (isFirestoreOfflineError(error) || isFirestorePermissionDeniedError(error)) {
      return {
        ok: true,
        cloudSynced: false,
        pedido,
        warning:
          'Pedido guardado localmente. Conecta Google/internet para sincronizar en tiempo real con el proveedor.',
      };
    }
    handleFirestoreError(error, OperationType.CREATE, `${PEDIDOS_PROVEEDORES_COLLECTION}/${pedido.id}`);
  }
}

export async function updatePedidoProveedor(
  pedidoId: string,
  patch: Partial<
    Pick<
      PedidoProveedor,
      | 'estatus'
      | 'totalConfirmado'
      | 'notaProveedor'
      | 'comprobantePagoRef'
      | 'comprobantePagoDataUrl'
      | 'pagoReportadoAt'
    >
  >
): Promise<{ ok: boolean; cloudSynced: boolean; warning?: string }> {
  const now = Date.now();
  const safePatch = { ...patch, updatedAt: now };

  const current = loadPedidosLocal();
  const updatedList = current.map((p) => (p.id === pedidoId ? { ...p, ...safePatch } : p));
  savePedidosLocal(updatedList);

  try {
    await updateDoc(doc(db, PEDIDOS_PROVEEDORES_COLLECTION, pedidoId), safePatch);
    return { ok: true, cloudSynced: true };
  } catch (error) {
    if (isFirestoreOfflineError(error) || isFirestorePermissionDeniedError(error)) {
      return {
        ok: true,
        cloudSynced: false,
        warning: 'Actualización aplicada localmente (sin conexión/permisos de nube activos).',
      };
    }
    handleFirestoreError(error, OperationType.UPDATE, `${PEDIDOS_PROVEEDORES_COLLECTION}/${pedidoId}`);
  }
}
