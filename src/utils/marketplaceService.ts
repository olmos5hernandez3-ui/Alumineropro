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
  OperationType,
} from '../firebase';
import {
  ESTADOS_MEXICO,
  normalizeEstadoMexico,
  TODO_MEXICO_FILTER,
  type EstadoFilterValue,
  type EstadoMexico,
} from './mexicoStates';

export const MARKETPLACE_COLLECTION = 'marketplace_materiales';
export const MARKETPLACE_TTL_DAYS = 30;
export const MARKETPLACE_TTL_MS = MARKETPLACE_TTL_DAYS * 24 * 60 * 60 * 1000;

const LS_MARKETPLACE_KEY = 'aluminero_marketplace_materiales_v1';
const MARKETPLACE_UPDATED_EVENT = 'aluminero:marketplace-updated';

export type MarketplacePostType = 'venta' | 'compra';
export type MarketplaceCategory = 'perfiles' | 'herrajes' | 'vidrio' | 'sobrantes';
export type MarketplaceStatus = 'activo' | 'vendido' | 'comprado' | 'retirado' | 'cerrado';
export type MarketplaceClosedStatus = Exclude<MarketplaceStatus, 'activo'>;

export interface MarketplaceCategoryMeta {
  id: MarketplaceCategory;
  label: string;
  shortLabel: string;
}

export const MARKETPLACE_CATEGORIES: readonly MarketplaceCategoryMeta[] = [
  { id: 'perfiles', label: 'Perfiles de Aluminio', shortLabel: 'Perfiles' },
  { id: 'herrajes', label: 'Herrajes', shortLabel: 'Herrajes' },
  { id: 'vidrio', label: 'Vidrio / Policarbonato', shortLabel: 'Vidrio / Policarb.' },
  { id: 'sobrantes', label: 'Tramos Sobrantes / Lotes', shortLabel: 'Sobrantes / Lotes' },
] as const;

export const MARKETPLACE_CATEGORY_LABELS: Record<MarketplaceCategory, string> = {
  perfiles: 'Perfiles de Aluminio',
  herrajes: 'Herrajes',
  vidrio: 'Vidrio / Policarbonato',
  sobrantes: 'Tramos Sobrantes / Lotes',
};

export interface MarketplacePost {
  id: string;
  tipo: MarketplacePostType;
  categoria: MarketplaceCategory;
  titulo: string;
  marcaLinea: string;
  claveMedida: string;
  colorAcabado: string;
  cantidad: string;
  precioMxn: number | null;
  precioAnteriorMxn?: number | null;
  precioRebajado?: boolean;
  descripcion: string;
  estado: EstadoMexico;
  municipio: string;
  whatsapp: string;
  autorNombre: string;
  autorTaller: string;
  autorUid: string;
  autorDeviceId: string;
  estatus: MarketplaceStatus;
  createdAt: number;
  expiresAt: number;
  updatedAt: number;
  closedAt?: number | null;
}

export interface MarketplaceOfferEditInput {
  titulo?: string;
  marcaLinea?: string;
  claveMedida?: string;
  colorAcabado?: string;
  cantidad?: string;
  precioMxn?: number | null;
  descripcion?: string;
  whatsapp?: string;
}

export interface MarketplaceDraftInput {
  tipo: MarketplacePostType;
  categoria: MarketplaceCategory;
  titulo: string;
  marcaLinea: string;
  claveMedida: string;
  colorAcabado: string;
  cantidad: string;
  precioMxn: number | null;
  descripcion?: string;
  estado: string;
  municipio: string;
  whatsapp: string;
}

export interface MarketplaceAuthorContext {
  autorNombre?: string;
  autorTaller?: string;
  autorUid?: string;
  autorDeviceId: string;
}

export interface MarketplaceFilterOptions {
  estado: EstadoFilterValue | string;
  tipo?: MarketplacePostType | 'todos';
  categoria?: MarketplaceCategory | 'todas';
  search?: string;
  nowMs?: number;
}

export interface MarketplaceFilterResult {
  items: MarketplacePost[];
  isFallbackToTodoMexico: boolean;
  selectedEstado: EstadoFilterValue;
  stateActiveCount: number;
  totalMexicoActiveCount: number;
}

export function isMarketplacePostActive(
  post: Pick<MarketplacePost, 'estatus' | 'createdAt' | 'expiresAt'>,
  nowMs = Date.now()
): boolean {
  if (!post || post.estatus !== 'activo') return false;
  const created = Number(post.createdAt) || 0;
  if (created <= 0) return false;
  const ageMs = nowMs - created;
  if (ageMs > MARKETPLACE_TTL_MS) return false;
  if (typeof post.expiresAt === 'number' && post.expiresAt > 0 && nowMs > post.expiresAt) {
    return false;
  }
  return true;
}

export function getMarketplaceDaysRemaining(
  post: Pick<MarketplacePost, 'createdAt' | 'expiresAt'>,
  nowMs = Date.now()
): number {
  const created = Number(post.createdAt) || nowMs;
  const expiry =
    typeof post.expiresAt === 'number' && post.expiresAt > created
      ? post.expiresAt
      : created + MARKETPLACE_TTL_MS;
  const remainingMs = expiry - nowMs;
  if (remainingMs <= 0) return 0;
  return Math.min(MARKETPLACE_TTL_DAYS, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
}

export function filterMarketplacePosts(
  posts: MarketplacePost[],
  options: MarketplaceFilterOptions
): MarketplaceFilterResult {
  const nowMs = options.nowMs ?? Date.now();
  const normalizedSelected: EstadoFilterValue =
    !options.estado || options.estado === TODO_MEXICO_FILTER
      ? TODO_MEXICO_FILTER
      : normalizeEstadoMexico(options.estado) || TODO_MEXICO_FILTER;

  const q = String(options.search || '').trim().toLowerCase();

  const baseActive = posts
    .filter((p) => isMarketplacePostActive(p, nowMs))
    .filter((p) => {
      if (options.tipo && options.tipo !== 'todos' && p.tipo !== options.tipo) return false;
      if (options.categoria && options.categoria !== 'todas' && p.categoria !== options.categoria) {
        return false;
      }
      if (q) {
        const hay = [
          p.titulo,
          p.marcaLinea,
          p.claveMedida,
          p.colorAcabado,
          p.municipio,
          p.estado,
          p.autorTaller,
          p.descripcion,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const totalMexicoActiveCount = baseActive.length;

  if (normalizedSelected === TODO_MEXICO_FILTER) {
    return {
      items: baseActive,
      isFallbackToTodoMexico: false,
      selectedEstado: TODO_MEXICO_FILTER,
      stateActiveCount: totalMexicoActiveCount,
      totalMexicoActiveCount,
    };
  }

  const stateMatches = baseActive.filter(
    (p) => normalizeEstadoMexico(p.estado) === normalizedSelected
  );

  if (stateMatches.length === 0) {
    return {
      items: baseActive,
      isFallbackToTodoMexico: true,
      selectedEstado: normalizedSelected,
      stateActiveCount: 0,
      totalMexicoActiveCount,
    };
  }

  return {
    items: stateMatches,
    isFallbackToTodoMexico: false,
    selectedEstado: normalizedSelected,
    stateActiveCount: stateMatches.length,
    totalMexicoActiveCount,
  };
}

export function sanitizeWhatsAppDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `52${digits}`;
  if (digits.startsWith('521') && digits.length === 13) return `52${digits.slice(3)}`;
  return digits.slice(0, 15);
}

export function buildMarketplaceWhatsAppUrl(
  post: MarketplacePost,
  senderTallerNombre?: string
): string {
  const phone = sanitizeWhatsAppDigits(post.whatsapp);
  const fromLabel = senderTallerNombre?.trim()
    ? `Soy de ${senderTallerNombre.trim()}. `
    : '';
  const loc = [post.municipio, post.estado].filter(Boolean).join(', ');
  const specs = [post.marcaLinea, post.claveMedida, post.colorAcabado, post.cantidad]
    .filter(Boolean)
    .join(' · ');

  const text =
    post.tipo === 'venta'
      ? `Hola, vi tu publicación en la Bolsa de Materiales de Aluminero Pro: "${post.titulo}" (${specs}) en ${loc}. ${fromLabel}¿Aún está disponible?`
      : `Hola, vi tu solicitud en la Bolsa de Materiales de Aluminero Pro: "${post.titulo}" (${specs}) en ${loc}. ${fromLabel}Te comparto mi propuesta / cotización:`;

  const encoded = encodeURIComponent(text);
  return phone ? `https://wa.me/${phone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function validateMarketplaceDraft(draft: MarketplaceDraftInput): {
  ok: boolean;
  error?: string;
  estado?: EstadoMexico;
} {
  const titulo = String(draft.titulo || '').trim();
  if (titulo.length < 3) {
    return { ok: false, error: 'Ingresa un título claro (mínimo 3 caracteres).' };
  }
  const estado = normalizeEstadoMexico(draft.estado);
  if (!estado || !(ESTADOS_MEXICO as readonly string[]).includes(estado)) {
    return { ok: false, error: 'Selecciona un Estado de la República Mexicana.' };
  }
  const municipio = String(draft.municipio || '').trim();
  if (municipio.length < 2) {
    return { ok: false, error: 'Ingresa el Municipio o Ciudad.' };
  }
  const cantidad = String(draft.cantidad || '').trim();
  if (!cantidad) {
    return { ok: false, error: 'Indica la cantidad disponible o solicitada.' };
  }
  const digits = String(draft.whatsapp || '').replace(/\D+/g, '');
  if (digits.length < 10) {
    return { ok: false, error: 'Ingresa un número de WhatsApp válido (10 dígitos).' };
  }
  if (draft.tipo === 'venta') {
    if (draft.precioMxn === null || !Number.isFinite(draft.precioMxn) || draft.precioMxn < 0) {
      return { ok: false, error: 'Indica el precio en pesos MXN (puede ser 0 si es a convenir).' };
    }
  }
  return { ok: true, estado };
}

export function isMarketplacePostAuthor(
  post: Pick<MarketplacePost, 'autorUid' | 'autorDeviceId'>,
  currentUid: string,
  currentDeviceId: string
): boolean {
  if (currentUid && post.autorUid && post.autorUid === currentUid) return true;
  if (currentDeviceId && post.autorDeviceId && post.autorDeviceId === currentDeviceId) return true;
  return false;
}

export function computeMarketplacePriceUpdate(
  currentPost: Pick<MarketplacePost, 'precioMxn' | 'precioAnteriorMxn' | 'precioRebajado'>,
  nextPrecioMxn: number | null
): {
  precioMxn: number | null;
  precioAnteriorMxn: number | null;
  precioRebajado: boolean;
} {
  if (nextPrecioMxn === null || !Number.isFinite(nextPrecioMxn) || nextPrecioMxn < 0) {
    return {
      precioMxn: null,
      precioAnteriorMxn: null,
      precioRebajado: false,
    };
  }
  const rounded = Math.round(nextPrecioMxn * 100) / 100;
  const currentPrice =
    typeof currentPost.precioMxn === 'number' && Number.isFinite(currentPost.precioMxn)
      ? currentPost.precioMxn
      : null;
  const storedOriginal =
    typeof currentPost.precioAnteriorMxn === 'number' &&
    Number.isFinite(currentPost.precioAnteriorMxn) &&
    currentPost.precioAnteriorMxn > 0
      ? currentPost.precioAnteriorMxn
      : null;

  const referenceOriginal =
    storedOriginal && currentPrice
      ? Math.max(storedOriginal, currentPrice)
      : storedOriginal || currentPrice;

  if (referenceOriginal !== null && referenceOriginal > 0 && rounded > 0 && rounded < referenceOriginal) {
    return {
      precioMxn: rounded,
      precioAnteriorMxn: referenceOriginal,
      precioRebajado: true,
    };
  }

  return {
    precioMxn: rounded,
    precioAnteriorMxn: null,
    precioRebajado: false,
  };
}

export function getMyClosedMarketplacePosts(
  posts: MarketplacePost[],
  currentUid: string,
  currentDeviceId: string
): MarketplacePost[] {
  return posts
    .filter(
      (p) =>
        p &&
        p.estatus !== 'activo' &&
        isMarketplacePostAuthor(p, currentUid, currentDeviceId)
    )
    .sort(
      (a, b) =>
        (b.closedAt || b.updatedAt || b.createdAt || 0) -
        (a.closedAt || a.updatedAt || a.createdAt || 0)
    );
}

// =========================================================================
// CACHE LOCAL + SINCRONIZACIÓN FIRESTORE (ON-DEMAND, SIN LISTENERS PERMANENTES)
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
    // ignore quota errors
  }
}

export function loadMarketplaceLocal(): MarketplacePost[] {
  const stored = safeReadJson<MarketplacePost[]>(LS_MARKETPLACE_KEY, []);
  return Array.isArray(stored) ? stored : [];
}

export function saveMarketplaceLocal(posts: MarketplacePost[], emitEvent = true): void {
  safeWriteJson(LS_MARKETPLACE_KEY, posts);
  if (emitEvent && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MARKETPLACE_UPDATED_EVENT));
  }
}

function mergeMarketplacePosts(local: MarketplacePost[], remote: MarketplacePost[]): MarketplacePost[] {
  const map = new Map<string, MarketplacePost>();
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
  return Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function fetchMarketplacePosts(): Promise<{
  posts: MarketplacePost[];
  cloudSynced: boolean;
  warning?: string;
}> {
  const local = loadMarketplaceLocal();
  try {
    const q = query(
      collection(db, MARKETPLACE_COLLECTION),
      where('estatus', '==', 'activo'),
      limit(180)
    );
    const snap = await getDocs(q);
    const remote = snap.docs
      .map((d) => ({ ...(d.data() as MarketplacePost), id: d.id }))
      .filter((p) => isMarketplacePostActive(p));
    const merged = mergeMarketplacePosts(local, remote);
    saveMarketplaceLocal(merged, false);
    return { posts: merged, cloudSynced: true };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error || '');
    const lower = rawMsg.toLowerCase();
    if (lower.includes('resource-exhausted') || lower.includes('quota')) {
      return {
        posts: local,
        cloudSynced: false,
        warning: 'Usando copia local guardada; la nube se sincronizará al reiniciar la cuota diaria',
      };
    }
    if (isFirestoreOfflineError(error) || isFirestorePermissionDeniedError(error)) {
      return {
        posts: local,
        cloudSynced: false,
        warning:
          'Mostrando publicaciones guardadas en este equipo (conecta a internet para ver publicaciones recientes de colegas).',
      };
    }
    try {
      handleFirestoreError(error, OperationType.LIST, MARKETPLACE_COLLECTION);
    } catch {
      return {
        posts: local,
        cloudSynced: false,
        warning: 'No se pudo consultar la nube en este momento; mostrando caché local.',
      };
    }
  }
}

export async function createMarketplacePost(
  draft: MarketplaceDraftInput,
  author: MarketplaceAuthorContext
): Promise<{
  ok: boolean;
  cloudSynced: boolean;
  post?: MarketplacePost;
  error?: string;
  warning?: string;
}> {
  const check = validateMarketplaceDraft(draft);
  if (!check.ok || !check.estado) {
    return { ok: false, cloudSynced: false, error: check.error || 'Datos incompletos.' };
  }

  const now = Date.now();
  const currentUid = auth.currentUser?.uid || author.autorUid || '';
  const cleanDeviceId = String(author.autorDeviceId || 'ALM-LOCAL')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64) || 'ALM-LOCAL';

  const post: MarketplacePost = {
    id: `mkt-${now}-${Math.random().toString(36).slice(2, 7)}`,
    tipo: draft.tipo === 'compra' ? 'compra' : 'venta',
    categoria:
      draft.categoria === 'herrajes' ||
      draft.categoria === 'vidrio' ||
      draft.categoria === 'sobrantes'
        ? draft.categoria
        : 'perfiles',
    titulo: draft.titulo.trim().slice(0, 120),
    marcaLinea: String(draft.marcaLinea || '').trim().slice(0, 80),
    claveMedida: String(draft.claveMedida || '').trim().slice(0, 80),
    colorAcabado: String(draft.colorAcabado || 'Natural').trim().slice(0, 40),
    cantidad: String(draft.cantidad || '').trim().slice(0, 60),
    precioMxn:
      draft.precioMxn !== null && Number.isFinite(draft.precioMxn) && draft.precioMxn >= 0
        ? Math.round(draft.precioMxn * 100) / 100
        : null,
    descripcion: String(draft.descripcion || '').trim().slice(0, 500),
    estado: check.estado,
    municipio: draft.municipio.trim().slice(0, 100),
    whatsapp: draft.whatsapp.trim().slice(0, 32),
    autorNombre: String(author.autorNombre || '').trim().slice(0, 120),
    autorTaller: String(author.autorTaller || 'Taller Aluminero').trim().slice(0, 120),
    autorUid: currentUid.slice(0, 128),
    autorDeviceId: cleanDeviceId,
    estatus: 'activo',
    createdAt: now,
    expiresAt: now + MARKETPLACE_TTL_MS,
    updatedAt: now,
  };

  const merged = mergeMarketplacePosts(loadMarketplaceLocal(), [post]);
  saveMarketplaceLocal(merged);

  try {
    await setDoc(doc(db, MARKETPLACE_COLLECTION, post.id), post);
    return { ok: true, cloudSynced: true, post };
  } catch (error) {
    if (isFirestoreOfflineError(error) || isFirestorePermissionDeniedError(error)) {
      return {
        ok: true,
        cloudSynced: false,
        post,
        warning:
          'Publicación guardada localmente. Conecta internet o tu cuenta de Google para publicarla a todos los colegas.',
      };
    }
    handleFirestoreError(error, OperationType.CREATE, `${MARKETPLACE_COLLECTION}/${post.id}`);
  }
}

export async function updateMarketplacePostOffer(
  postId: string,
  patch: MarketplaceOfferEditInput
): Promise<{
  ok: boolean;
  cloudSynced: boolean;
  post?: MarketplacePost;
  error?: string;
  warning?: string;
}> {
  const local = loadMarketplaceLocal();
  const existing = local.find((p) => p.id === postId);
  if (!existing) {
    return { ok: false, cloudSynced: false, error: 'Publicación no encontrada.' };
  }

  const nextTitulo =
    patch.titulo !== undefined ? String(patch.titulo).trim().slice(0, 120) : existing.titulo;
  if (nextTitulo.length < 3) {
    return { ok: false, cloudSynced: false, error: 'El título debe tener al menos 3 caracteres.' };
  }

  const nextCantidad =
    patch.cantidad !== undefined ? String(patch.cantidad).trim().slice(0, 60) : existing.cantidad;
  if (!nextCantidad) {
    return { ok: false, cloudSynced: false, error: 'Indica la cantidad disponible o solicitada.' };
  }

  const nextWhatsapp =
    patch.whatsapp !== undefined ? String(patch.whatsapp).trim().slice(0, 32) : existing.whatsapp;
  const digits = nextWhatsapp.replace(/\D+/g, '');
  if (digits.length < 10) {
    return { ok: false, cloudSynced: false, error: 'Ingresa un WhatsApp válido de al menos 10 dígitos.' };
  }

  const nextMarcaLinea =
    patch.marcaLinea !== undefined
      ? String(patch.marcaLinea).trim().slice(0, 80)
      : existing.marcaLinea;
  const nextClaveMedida =
    patch.claveMedida !== undefined
      ? String(patch.claveMedida).trim().slice(0, 80)
      : existing.claveMedida;
  const nextColorAcabado =
    patch.colorAcabado !== undefined
      ? String(patch.colorAcabado).trim().slice(0, 40)
      : existing.colorAcabado;
  const nextDescripcion =
    patch.descripcion !== undefined
      ? String(patch.descripcion).trim().slice(0, 500)
      : existing.descripcion;

  const priceInput = patch.precioMxn !== undefined ? patch.precioMxn : existing.precioMxn;
  const priceMeta = computeMarketplacePriceUpdate(existing, priceInput);
  const now = Date.now();

  const updatedFields = {
    titulo: nextTitulo,
    marcaLinea: nextMarcaLinea,
    claveMedida: nextClaveMedida,
    colorAcabado: nextColorAcabado,
    cantidad: nextCantidad,
    precioMxn: priceMeta.precioMxn,
    precioAnteriorMxn: priceMeta.precioAnteriorMxn,
    precioRebajado: priceMeta.precioRebajado,
    descripcion: nextDescripcion,
    whatsapp: nextWhatsapp,
    updatedAt: now,
  };

  const updatedPost: MarketplacePost = {
    ...existing,
    ...updatedFields,
  };

  saveMarketplaceLocal(local.map((p) => (p.id === postId ? updatedPost : p)));

  try {
    await updateDoc(doc(db, MARKETPLACE_COLLECTION, postId), updatedFields);
    return { ok: true, cloudSynced: true, post: updatedPost };
  } catch (error) {
    if (isFirestoreOfflineError(error) || isFirestorePermissionDeniedError(error)) {
      return {
        ok: true,
        cloudSynced: false,
        post: updatedPost,
        warning: 'Oferta actualizada localmente.',
      };
    }
    handleFirestoreError(error, OperationType.UPDATE, `${MARKETPLACE_COLLECTION}/${postId}`);
  }
}

export async function markMarketplacePostClosed(
  postId: string,
  nextStatus: MarketplaceClosedStatus = 'cerrado'
): Promise<{ ok: boolean; cloudSynced: boolean; warning?: string }> {
  const now = Date.now();
  const local = loadMarketplaceLocal();
  const next = local.map((p) =>
    p.id === postId
      ? { ...p, estatus: nextStatus, closedAt: now, updatedAt: now }
      : p
  );
  saveMarketplaceLocal(next);

  try {
    await updateDoc(doc(db, MARKETPLACE_COLLECTION, postId), {
      estatus: nextStatus,
      closedAt: now,
      updatedAt: now,
    });
    return { ok: true, cloudSynced: true };
  } catch (error) {
    if (isFirestoreOfflineError(error) || isFirestorePermissionDeniedError(error)) {
      return {
        ok: true,
        cloudSynced: false,
        warning:
          nextStatus === 'retirado'
            ? 'Publicación retirada localmente.'
            : nextStatus === 'comprado'
              ? 'Marcada como comprada / conseguida localmente.'
              : 'Marcada como vendida localmente.',
      };
    }
    handleFirestoreError(error, OperationType.UPDATE, `${MARKETPLACE_COLLECTION}/${postId}`);
  }
}
