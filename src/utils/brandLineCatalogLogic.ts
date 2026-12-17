import type { LineaId } from './alumineroLogic';
import {
  canonicalizeProfileClaveForDedup,
  isGenericPrefixedClave,
  normalizeCatalogBrand,
  normalizeCatalogSearchText,
  OFFICIAL_BRANDS_2026,
  type UnifiedCatalogItem,
} from './catalogMetadata';
import { resolveCatalogItemImageSrc } from './catalogGlobalLogic';
import type { WorkLineId } from './misLineasLogic';

export const MIS_MARCA_STORAGE_KEY = 'alumpro_mis_marca';
export const MIS_MARCA_UPDATED_EVENT = 'aluminero:mis-marca-updated';
export const UNIVERSAL_BRAND_ID = 'generico-universal';

export interface CatalogBrandOption {
  id: string;
  label: string;
  shortLabel: string;
  subtitle: string;
  isUniversal?: boolean;
}

export interface OfficialBrandJsonEntry {
  id?: string;
  marca?: string;
  linea?: string;
  resumen?: string;
  series?: Array<{
    id?: string;
    nombre?: string;
    tipo?: string;
  }>;
}

export interface LevBrandLineaOption {
  id: string;
  label: string;
  lineaId?: LineaId;
}

export type PreviewProfileRole =
  | 'Marco / Riel'
  | 'Cerco'
  | 'Traslape'
  | 'Zoclo'
  | 'Hoja / Marco'
  | 'Perfil';

export type PreviewHerrajeRole =
  | 'Carretilla'
  | 'Jaladera'
  | 'Cierre / Chapa'
  | 'Felpa'
  | 'Empaque / Vinil'
  | 'Bisagra / Pivote'
  | 'Herraje';

export interface BrandPreviewCatalogItem {
  item: UnifiedCatalogItem;
  kind: 'perfil' | 'herraje';
  roleLabel: PreviewProfileRole | PreviewHerrajeRole;
  imageSrc: string | null;
  exactBrandMatch: boolean;
}

export interface BrandLinePreviewResult {
  perfiles: BrandPreviewCatalogItem[];
  herrajes: BrandPreviewCatalogItem[];
  brandLabel: string;
  lineaLabel: string;
}

const SHORT_LABEL_MAP: Record<string, string> = {
  'generico-universal': 'Universal',
  'extrusiones-metalicas': 'Extrusiones Met.',
  'indalum-euroalum': 'Indalum',
  'panorama-cuprum': 'Cuprum / Pan.',
  perfiletto: 'Perfiletto',
  herralum: 'Herralum',
};

const BRAND_ORDER: string[] = [
  UNIVERSAL_BRAND_ID,
  'extrusiones-metalicas',
  'indalum-euroalum',
  'panorama-cuprum',
  'perfiletto',
  'herralum',
];

const BRAND_WORKLINE_MAP: Record<string, WorkLineId[]> = {
  'extrusiones-metalicas': [
    'linea-2',
    'linea-3',
    'puerta-2',
    'puerta-abatible',
    'serie-1400',
    'serie-3500',
    'serie-4600',
    'serie-8500',
    'serie-10000',
    'linea-espanola',
    'puerta-europea',
    'mosquiteros',
  ],
  'indalum-euroalum': [
    'linea-2',
    'linea-3',
    'puerta-abatible',
    'serie-1400',
    'euroalum-2500',
    'euroalum-2800',
    'euroalum-3800',
    'puerta-europea',
    'canceles-bano',
    'mosquiteros',
  ],
  'panorama-cuprum': [
    'linea-2',
    'linea-3',
    'puerta-2',
    'puerta-abatible',
    'serie-1400',
    'linea-espanola',
    'puerta-europea',
    'canceles-bano',
    'mosquiteros',
  ],
  perfiletto: [
    'linea-2',
    'linea-3',
    'puerta-2',
    'serie-1400',
    'linea-espanola',
    'puerta-europea',
    'canceles-bano',
    'mosquiteros',
  ],
  herralum: [
    'canceles-bano',
    'puerta-abatible',
    'linea-3',
    'linea-2',
    'linea-espanola',
    'puerta-europea',
  ],
};

const BRAND_LINEA_ID_MAP: Record<string, LineaId[]> = {
  'extrusiones-metalicas': [
    '3',
    '2',
    '1400',
    'europea',
    'puerta-2',
    'puerta-abatible',
    'puerta-europea',
    'mosq-fijo',
    'mosq-corredizo',
    'mosq-abatible',
  ],
  'indalum-euroalum': [
    'euroalum-2500',
    'euroalum-2800',
    'euroalum-3800',
    '3',
    '2',
    '1400',
    'puerta-abatible',
    'puerta-europea',
    'cancel-bano',
    'mosq-fijo',
    'mosq-corredizo',
    'mosq-abatible',
  ],
  'panorama-cuprum': [
    '3',
    '2',
    '1400',
    'europea',
    'puerta-2',
    'puerta-abatible',
    'puerta-europea',
    'cancel-bano',
    'mosq-fijo',
    'mosq-corredizo',
    'mosq-abatible',
  ],
  perfiletto: [
    '3',
    '2',
    '1400',
    'europea',
    'puerta-2',
    'puerta-europea',
    'cancel-bano',
    'mosq-fijo',
    'mosq-corredizo',
    'mosq-abatible',
  ],
  herralum: [
    'cancel-bano',
    'puerta-abatible',
    '3',
    '2',
    'europea',
    'puerta-europea',
  ],
};

const BRAND_LEV_LINEA_OPTS: Record<string, LevBrandLineaOption[]> = {
  'extrusiones-metalicas': [
    { id: 'linea-3', label: 'Línea 3"', lineaId: '3' },
    { id: 'linea-2', label: 'Línea 2"', lineaId: '2' },
    { id: 'serie-1400', label: 'Española S-1400', lineaId: '1400' },
    { id: 'extmet-3500', label: 'Española S-3500', lineaId: 'europea' },
    { id: 'extmet-4600', label: 'Española S-4600', lineaId: 'europea' },
    { id: 'extmet-8500', label: 'Española S-8500', lineaId: 'europea' },
    { id: 'europea', label: 'Línea Europea', lineaId: 'europea' },
    { id: 'batiente-alumer', label: 'Batiente Alumer', lineaId: 'puerta-abatible' },
    { id: 'otra', label: 'Otra' },
  ],
  'indalum-euroalum': [
    { id: 'euroalum-2500', label: 'EuroAlum 2500', lineaId: 'euroalum-2500' },
    { id: 'euroalum-2800', label: 'EuroAlum 2800', lineaId: 'euroalum-2800' },
    { id: 'euroalum-3800', label: 'EuroAlum 3800', lineaId: 'euroalum-3800' },
    { id: 'linea-3', label: 'Línea 3"', lineaId: '3' },
    { id: 'linea-2', label: 'Línea 2"', lineaId: '2' },
    { id: 'serie-1400', label: 'Española S-1400', lineaId: '1400' },
    { id: 'batiente-alumer', label: 'Batiente Alumer', lineaId: 'puerta-abatible' },
    { id: 'cancel-mosq', label: 'Cancel / Mosq.', lineaId: 'cancel-bano' },
    { id: 'otra', label: 'Otra' },
  ],
  'panorama-cuprum': [
    { id: 'linea-3', label: 'Línea 3"', lineaId: '3' },
    { id: 'linea-2', label: 'Línea 2"', lineaId: '2' },
    { id: 'serie-1400', label: 'Española S-1400', lineaId: '1400' },
    { id: 'eurovent-70', label: 'Eurovent Serie 70', lineaId: 'europea' },
    { id: 'europea', label: 'Línea Europea', lineaId: 'europea' },
    { id: 'batiente-alumer', label: 'Batiente Alumer', lineaId: 'puerta-abatible' },
    { id: 'cancel-mosq', label: 'Cancel / Mosq.', lineaId: 'cancel-bano' },
    { id: 'otra', label: 'Otra' },
  ],
  perfiletto: [
    { id: 'linea-3', label: 'Línea 3"', lineaId: '3' },
    { id: 'linea-2', label: 'Línea 2"', lineaId: '2' },
    { id: 'serie-1400', label: 'Española S-1400', lineaId: '1400' },
    { id: 'europea', label: 'Línea Europea', lineaId: 'europea' },
    { id: 'cancel-mosq', label: 'Cancel / Mosq.', lineaId: 'cancel-bano' },
    { id: 'otra', label: 'Otra' },
  ],
  herralum: [
    { id: 'cancel-mosq', label: 'Cancel / Mosq.', lineaId: 'cancel-bano' },
    { id: 'batiente-alumer', label: 'Batiente Alumer', lineaId: 'puerta-abatible' },
    { id: 'linea-3', label: 'Línea 3"', lineaId: '3' },
    { id: 'europea', label: 'Línea Europea', lineaId: 'europea' },
    { id: 'otra', label: 'Otra' },
  ],
};

/**
 * Normalizes any brand id or display name into a canonical brand ID
 * (`generico-universal`, `extrusiones-metalicas`, `indalum-euroalum`, `panorama-cuprum`,
 * `perfiletto`, `herralum`, or slugified custom brand).
 */
export function resolveCanonicalBrandId(raw?: string | null): string {
  const clean = String(raw || '').trim();
  if (!clean) return UNIVERSAL_BRAND_ID;
  const norm = normalizeCatalogSearchText(clean).replace(/[-_]+/g, ' ').trim();
  if (
    norm === 'all' ||
    norm === 'todas' ||
    norm === 'todos' ||
    norm.includes('universal') ||
    norm.includes('generico') ||
    norm === 'aluminio nacional'
  ) {
    return UNIVERSAL_BRAND_ID;
  }
  return normalizeCatalogBrand(clean).brandId;
}

/**
 * Builds the dynamic list of Brand / Extruder options from `OFFICIAL_BRANDS_2026`,
 * optional `catalogos-oficiales.json` entries, and optional cloud/global catalog items.
 */
export function buildAvailableBrandOptions(params?: {
  officialJsonMarcas?: OfficialBrandJsonEntry[];
  cloudBrands?: string[];
}): CatalogBrandOption[] {
  const map = new Map<string, CatalogBrandOption>();

  map.set(UNIVERSAL_BRAND_ID, {
    id: UNIVERSAL_BRAND_ID,
    label: 'Genérico / Universal (Todas)',
    shortLabel: 'Universal',
    subtitle: 'Muestra todas las líneas y perfiles compatibles de cualquier marca',
    isUniversal: true,
  });

  for (const b of OFFICIAL_BRANDS_2026) {
    const norm = normalizeCatalogBrand(b.id);
    map.set(norm.brandId, {
      id: norm.brandId,
      label: b.nombre,
      shortLabel: SHORT_LABEL_MAP[norm.brandId] || norm.brandLabel,
      subtitle: b.subtitulo,
    });
  }

  for (const entry of params?.officialJsonMarcas || []) {
    const rawName = entry.marca || entry.id || '';
    if (!rawName.trim()) continue;
    const norm = normalizeCatalogBrand(rawName);
    if (!map.has(norm.brandId)) {
      map.set(norm.brandId, {
        id: norm.brandId,
        label: norm.brandLabel,
        shortLabel: SHORT_LABEL_MAP[norm.brandId] || norm.brandLabel,
        subtitle: entry.linea || entry.resumen || 'Catálogo oficial',
      });
    }
  }

  for (const rawBrand of params?.cloudBrands || []) {
    const clean = String(rawBrand || '').trim();
    if (!clean) continue;
    const norm = normalizeCatalogBrand(clean);
    if (norm.brandId === 'vidrio-cristal-base' || norm.brandId === 'insumos-taller') continue;
    if (!map.has(norm.brandId)) {
      map.set(norm.brandId, {
        id: norm.brandId,
        label: norm.brandLabel,
        shortLabel: SHORT_LABEL_MAP[norm.brandId] || norm.brandLabel,
        subtitle: 'Catálogo sincronizado',
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const idxA = BRAND_ORDER.indexOf(a.id);
    const idxB = BRAND_ORDER.indexOf(b.id);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.label.localeCompare(b.label, 'es');
  });
}

export function getBrandDisplayLabel(
  brandId?: string | null,
  options?: CatalogBrandOption[]
): string {
  const canonical = resolveCanonicalBrandId(brandId);
  if (canonical === UNIVERSAL_BRAND_ID) return 'Genérico / Universal';
  const list = options || buildAvailableBrandOptions();
  const found = list.find((o) => o.id === canonical);
  if (found) return found.label;
  return normalizeCatalogBrand(String(brandId || '')).brandLabel;
}

export function loadPreferredBrand(
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): string {
  if (!storage) return UNIVERSAL_BRAND_ID;
  try {
    const raw = storage.getItem(MIS_MARCA_STORAGE_KEY);
    return resolveCanonicalBrandId(raw);
  } catch {
    return UNIVERSAL_BRAND_ID;
  }
}

export function savePreferredBrand(
  brandId: string,
  storage: Pick<Storage, 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): string {
  const canonical = resolveCanonicalBrandId(brandId);
  if (storage) {
    try {
      storage.setItem(MIS_MARCA_STORAGE_KEY, canonical);
    } catch {
      // ignore storage quota errors
    }
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(MIS_MARCA_UPDATED_EVENT, { detail: canonical }));
    } catch {
      // ignore restricted envs
    }
  }
  return canonical;
}

/**
 * Returns the compatible WorkLineIds for a brand (or null when universal/unrestricted).
 */
export function getWorkLineIdsForBrand(brandId?: string | null): Set<WorkLineId> | null {
  const canonical = resolveCanonicalBrandId(brandId);
  if (canonical === UNIVERSAL_BRAND_ID) return null;
  const list = BRAND_WORKLINE_MAP[canonical];
  if (!list || list.length === 0) return null;
  return new Set(list);
}

/**
 * Filters a list of `LineaConfig`-like items by the chosen Brand, with graceful fallback
 * if a category (e.g. Puertas) has 0 direct brand matches so the selector is never empty.
 */
export function filterLineasByBrand<T extends { id: LineaId }>(
  lineas: T[],
  brandId?: string | null
): { items: T[]; isFiltered: boolean; fellBackToAll: boolean } {
  const canonical = resolveCanonicalBrandId(brandId);
  if (canonical === UNIVERSAL_BRAND_ID) {
    return { items: lineas, isFiltered: false, fellBackToAll: false };
  }
  const allowedList = BRAND_LINEA_ID_MAP[canonical];
  if (!allowedList || allowedList.length === 0) {
    return { items: lineas, isFiltered: false, fellBackToAll: false };
  }
  const allowedSet = new Set<LineaId>(allowedList);
  const matching = lineas.filter((l) => allowedSet.has(l.id));
  if (matching.length === 0) {
    return { items: lineas, isFiltered: false, fellBackToAll: true };
  }
  // Sort matching lines according to brand preference order
  const sorted = [...matching].sort((a, b) => {
    const ia = allowedList.indexOf(a.id);
    const ib = allowedList.indexOf(b.id);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });
  return {
    items: sorted,
    isFiltered: sorted.length < lineas.length,
    fellBackToAll: false,
  };
}

/**
 * Returns the Levantamiento Rápido line chips tailored to the selected Brand.
 */
export function getLevLineaOptionsForBrand(
  brandId: string | null | undefined,
  defaultOpts: ReadonlyArray<{ id: string; label: string }>
): LevBrandLineaOption[] {
  const canonical = resolveCanonicalBrandId(brandId);
  if (canonical === UNIVERSAL_BRAND_ID) {
    return defaultOpts.map((o) => ({ id: o.id, label: o.label }));
  }
  return (
    BRAND_LEV_LINEA_OPTS[canonical] ||
    defaultOpts.map((o) => ({ id: o.id, label: o.label }))
  );
}

/**
 * Infers canonical line search tokens from either a Cotizador `LineaId` or a Levantamiento `lineaPerfil` string.
 */
export function extractLineMatchSignature(lineaOrLabel?: string | null): {
  bucket:
    | 'linea-2'
    | 'linea-3'
    | 'serie-1400'
    | 'euroalum-2500'
    | 'euroalum-2800'
    | 'euroalum-3800'
    | 'espanola-europea'
    | 'puerta-batiente'
    | 'puerta-batiente-serie-3'
    | 'cancel-bano'
    | 'mosquitero'
    | 'any';
  tokens: string[];
  displayLabel: string;
} {
  const raw = String(lineaOrLabel || '').trim();
  const norm = normalizeCatalogSearchText(raw);

  if (!norm) {
    return { bucket: 'any', tokens: [], displayLabel: 'Todas las líneas' };
  }
  if (norm === 'euroalum-2500' || norm.includes('2500')) {
    return {
      bucket: 'euroalum-2500',
      tokens: ['2500', 'euroalum'],
      displayLabel: 'EuroAlum 2500',
    };
  }
  if (norm === 'euroalum-2800' || norm.includes('2800')) {
    return {
      bucket: 'euroalum-2800',
      tokens: ['2800', 'euroalum'],
      displayLabel: 'EuroAlum 2800',
    };
  }
  if (
    norm === 'euroalum-3800' ||
    norm.includes('3800') ||
    norm.includes('3900') ||
    norm.includes('4000') ||
    norm.includes('4500')
  ) {
    return {
      bucket: 'euroalum-3800',
      tokens: ['3800', '3900', '4000', '4500', 'euroalum'],
      displayLabel: 'EuroAlum 3800',
    };
  }
  if (norm === '1400' || norm.includes('1400')) {
    return {
      bucket: 'serie-1400',
      tokens: ['1400', 'espanola'],
      displayLabel: 'Serie 1400',
    };
  }
  if (norm.includes('cancel') || norm.includes('bano')) {
    return {
      bucket: 'cancel-bano',
      tokens: ['cancel', 'bano'],
      displayLabel: 'Cancel de Baño',
    };
  }
  if (norm.includes('mosq')) {
    return {
      bucket: 'mosquitero',
      tokens: ['mosquitero', 'mosq'],
      displayLabel: 'Mosquitero',
    };
  }
  if (
    norm === 'puerta-batiente-serie-3' ||
    (norm.includes('puerta') && norm.includes('batiente') && (norm.includes('serie 3') || norm.includes('3"')))
  ) {
    return {
      bucket: 'puerta-batiente-serie-3',
      tokens: ['8550', '9236', '7842', '9082'],
      displayLabel: 'Puerta Batiente Nacional Serie 3"',
    };
  }
  if (
    norm === 'puerta-abatible' ||
    norm === 'puerta-2' ||
    norm.includes('batiente') ||
    norm.includes('puerta')
  ) {
    return {
      bucket: 'puerta-batiente',
      tokens: ['batiente', 'puerta', '1750', 'duela', 'zoclo', 'cerco'],
      displayLabel: raw || 'Puerta Batiente',
    };
  }
  if (
    norm === 'europea' ||
    norm === 'puerta-europea' ||
    norm.includes('europ') ||
    norm.includes('eurovent') ||
    norm.includes('espanola') ||
    norm.includes('3500') ||
    norm.includes('4600') ||
    norm.includes('6000') ||
    norm.includes('7000') ||
    norm.includes('8500') ||
    norm.includes('10000') ||
    norm.includes('serie 70') ||
    norm.includes('serie 80') ||
    norm.includes('serie 100')
  ) {
    const specificNums = norm.match(/\b(3500|4600|6000|7000|8500|10000|50|70|80|100)\b/g) || [];
    return {
      bucket: 'espanola-europea',
      tokens: [...specificNums, 'espanola', 'europea', 'eurovent', 'euroalum'],
      displayLabel: raw || 'Línea Europea / Española',
    };
  }
  if (norm === '2' || norm.includes('linea 2') || norm.includes('serie 2') || norm.includes('2 pulg')) {
    return {
      bucket: 'linea-2',
      tokens: ['2', 'serie 2', 'linea 2', 'nacional 2'],
      displayLabel: 'Línea 2"',
    };
  }
  if (norm === '3' || norm.includes('linea 3') || norm.includes('serie 3') || norm.includes('3 pulg')) {
    return {
      bucket: 'linea-3',
      tokens: ['3', 'serie 3', 'linea 3', 'nacional 3'],
      displayLabel: 'Línea 3"',
    };
  }

  return {
    bucket: 'any',
    tokens: norm.split(/\s+/).filter((t) => t.length >= 2),
    displayLabel: raw,
  };
}

function classifyProfileRole(item: UnifiedCatalogItem): {
  role: PreviewProfileRole;
  priority: number;
} {
  const hay = normalizeCatalogSearchText(
    `${item.nombre} ${item.subcategoria} ${item.subfamilia} ${item.uso} ${item.svgArchetype}`
  );
  if (
    hay.includes('contramarco') ||
    hay.includes('riel') ||
    hay.includes('cabezal') ||
    hay.includes('jamba') ||
    hay.includes('bolsa') ||
    hay.includes('marco')
  ) {
    return { role: 'Marco / Riel', priority: 100 };
  }
  if (hay.includes('cerco')) {
    return { role: 'Cerco', priority: 92 };
  }
  if (hay.includes('traslape')) {
    return { role: 'Traslape', priority: 88 };
  }
  if (hay.includes('zoclo') || hay.includes('escalonado')) {
    return { role: 'Zoclo', priority: 84 };
  }
  if (hay.includes('hoja') || hay.includes('junquillo') || hay.includes('batiente')) {
    return { role: 'Hoja / Marco', priority: 75 };
  }
  return { role: 'Perfil', priority: 40 };
}

function classifyHerrajeRole(item: UnifiedCatalogItem): {
  role: PreviewHerrajeRole;
  priority: number;
} {
  const hay = normalizeCatalogSearchText(
    `${item.nombre} ${item.subcategoria} ${item.subfamilia} ${item.uso} ${item.svgArchetype}`
  );
  if (hay.includes('carretilla') || hay.includes('rodamiento') || hay.includes('rodaja')) {
    return { role: 'Carretilla', priority: 100 };
  }
  if (hay.includes('jaladera') || hay.includes('manilla') || hay.includes('manija')) {
    return { role: 'Jaladera', priority: 95 };
  }
  if (
    hay.includes('cierre') ||
    hay.includes('chapa') ||
    hay.includes('cerradura') ||
    hay.includes('seguro') ||
    hay.includes('cremona') ||
    hay.includes('picaporte')
  ) {
    return { role: 'Cierre / Chapa', priority: 92 };
  }
  if (hay.includes('felpa')) {
    return { role: 'Felpa', priority: 86 };
  }
  if (hay.includes('empaque') || hay.includes('vinil') || hay.includes('sello') || hay.includes('epdm')) {
    return { role: 'Empaque / Vinil', priority: 84 };
  }
  if (hay.includes('bisagra') || hay.includes('pivote') || hay.includes('brazo') || hay.includes('escuadra')) {
    return { role: 'Bisagra / Pivote', priority: 80 };
  }
  return { role: 'Herraje', priority: 50 };
}

function itemMatchesLineBucket(
  item: UnifiedCatalogItem,
  sig: ReturnType<typeof extractLineMatchSignature>
): number {
  if (sig.bucket === 'any') return 1;
  const hay = normalizeCatalogSearchText(
    `${item.linea} ${item.serie || ''} ${item.subcategoria} ${item.subfamilia} ${item.nombre} ${item.clave} ${item.uso} ${item.notasTaller || ''}`
  );
  const isShared2And3Adapter =
    (item.clave.trim() === '7818' && hay.includes('riel') && hay.includes('adaptador')) ||
    (hay.includes('serie 2') && hay.includes('serie 3') && hay.includes('compatible'));

  switch (sig.bucket) {
    case 'linea-2': {
      if (isShared2And3Adapter) return 3;
      const has2 =
        hay.includes('serie 2') ||
        hay.includes('linea 2') ||
        hay.includes('nacional 2') ||
        /(?:^|[^0-9.])2(?:\.000)?(?:$|[^0-9])/.test(hay);
      const has3 = hay.includes('serie 3') || hay.includes('linea 3') || hay.includes('76.2');
      if (has2 && !has3) return 3;
      if (hay.includes('nacional') && !has3) return 2;
      return 0;
    }
    case 'linea-3': {
      if (isShared2And3Adapter) return 3;
      const has3 =
        hay.includes('serie 3') ||
        hay.includes('linea 3') ||
        hay.includes('nacional 3') ||
        hay.includes('76.2') ||
        /(?:^|[^0-9.])3(?:\.000)?(?:$|[^0-9])/.test(hay);
      const has2 = hay.includes('serie 2') || hay.includes('linea 2');
      if (has3 && !has2) return 3;
      if (hay.includes('corrediza') && !has2 && !hay.includes('1400')) return 2;
      return 0;
    }
    case 'serie-1400':
      return hay.includes('1400') ? 3 : 0;
    case 'euroalum-2500':
      if (hay.includes('2500')) return 3;
      if (hay.includes('euroalum')) return 2;
      return 0;
    case 'euroalum-2800':
      if (hay.includes('2800')) return 3;
      if (hay.includes('euroalum')) return 2;
      return 0;
    case 'euroalum-3800':
      if (
        hay.includes('3800') ||
        hay.includes('3900') ||
        hay.includes('4000') ||
        hay.includes('4500')
      ) {
        return 3;
      }
      if (hay.includes('euroalum')) return 2;
      return 0;
    case 'espanola-europea': {
      const specificNums = sig.tokens.filter((t) => /^\d+$/.test(t));
      if (specificNums.some((n) => hay.includes(n))) return 4;
      if (
        hay.includes('espanola') ||
        hay.includes('europea') ||
        hay.includes('eurovent') ||
        hay.includes('euroalum') ||
        hay.includes('perimetral')
      ) {
        return 3;
      }
      return 0;
    }
    case 'puerta-batiente':
      if (
        hay.includes('batiente') ||
        hay.includes('puerta') ||
        hay.includes('1750') ||
        hay.includes('duela') ||
        hay.includes('zoclo')
      ) {
        return 3;
      }
      return 0;
    case 'cancel-bano':
      if (hay.includes('cancel') || hay.includes('bano')) return 3;
      return 0;
    case 'mosquitero':
      if (hay.includes('mosquitero') || hay.includes('tela') || hay.includes('malla')) return 3;
      return 0;
    default:
      return 1;
  }
}

function herrajeMatchesLineAndTipo(
  item: UnifiedCatalogItem,
  sig: ReturnType<typeof extractLineMatchSignature>,
  tipoPieza?: string
): number {
  const hay = normalizeCatalogSearchText(
    `${item.nombre} ${item.linea} ${item.serie || ''} ${item.subcategoria} ${item.subfamilia} ${item.uso}`
  );
  const tipoNorm = normalizeCatalogSearchText(tipoPieza || '');
  let score = 0;

  // Direct line match gives strongest boost
  const directLine = itemMatchesLineBucket(item, sig);
  if (directLine > 0) score += directLine * 10;

  // Opening / hardware compatibility boost
  const isCorrediza =
    tipoNorm.includes('corrediz') ||
    sig.bucket === 'linea-2' ||
    sig.bucket === 'linea-3' ||
    sig.bucket === 'euroalum-2500' ||
    sig.bucket === 'euroalum-2800' ||
    sig.bucket === 'euroalum-3800' ||
    sig.bucket === 'cancel-bano';
  const isPuertaOrAbatible =
    tipoNorm.includes('puerta') ||
    tipoNorm.includes('abatible') ||
    tipoNorm.includes('proyeccion') ||
    sig.bucket === 'puerta-batiente' ||
    sig.bucket === 'puerta-batiente-serie-3' ||
    sig.bucket === 'serie-1400';

  if (isCorrediza) {
    if (
      hay.includes('carretilla') ||
      hay.includes('jaladera') ||
      hay.includes('cierre') ||
      hay.includes('felpa') ||
      hay.includes('vinil') ||
      hay.includes('empaque')
    ) {
      score += 12;
    }
  }
  if (isPuertaOrAbatible) {
    if (
      hay.includes('bisagra') ||
      hay.includes('pivote') ||
      hay.includes('chapa') ||
      hay.includes('cerradura') ||
      hay.includes('jaladera') ||
      hay.includes('manilla') ||
      hay.includes('empaque') ||
      hay.includes('vinil')
    ) {
      score += 12;
    }
  }
  if (sig.bucket === 'mosquitero') {
    if (
      hay.includes('tela') ||
      hay.includes('malla') ||
      hay.includes('cola de rata') ||
      hay.includes('escuadra') ||
      hay.includes('broche') ||
      hay.includes('bisagra')
    ) {
      score += 15;
    }
  }

  return score;
}

/**
 * Filters unified catalog items strictly by `brandId` + `lineaOrLabel` (and optional piece type),
 * returning prioritized lists of primary profiles (`contramarco/riel, cercos, traslapes, zoclos`)
 * and compatible hardware (`carretillas, jaladeras, cierres, felpas, empaques`).
 */
export function filterBrandLinePreviewItems(params: {
  items: UnifiedCatalogItem[];
  brandId?: string | null;
  lineaOrLabel?: string | null;
  tipoPieza?: string;
  maxPerfiles?: number;
  maxHerrajes?: number;
}): BrandLinePreviewResult {
  const canonicalBrand = resolveCanonicalBrandId(params.brandId);
  const isUniversal = canonicalBrand === UNIVERSAL_BRAND_ID;
  const sig = extractLineMatchSignature(params.lineaOrLabel);
  const maxPerfiles = params.maxPerfiles ?? 12;
  const maxHerrajes = params.maxHerrajes ?? 12;

  const isBrandMatch = (item: UnifiedCatalogItem): boolean => {
    if (isUniversal) return true;
    const itemBrand = normalizeCatalogBrand(item.brandId || item.brandLabel).brandId;
    return itemBrand === canonicalBrand;
  };

  // --- 1. Primary Profiles strictly filtered by Brand + Line ---
  const perfilCandidates: Array<{
    entry: BrandPreviewCatalogItem;
    score: number;
  }> = [];

  const isPuertaBatienteSerie3 = sig.bucket === 'puerta-batiente-serie-3';
  const PUERTA_S3_ORDER: Record<string, number> = {
    '8550': 400,
    '9236': 300,
    '7842': 200,
    '9082': 100,
  };

  for (const item of params.items) {
    if (item.mainCategory !== 'perfiles' && item.tipo !== 'perfil') continue;

    if (isPuertaBatienteSerie3) {
      const claveClean = canonicalizeProfileClaveForDedup(item.clave || '');
      const orderScore = PUERTA_S3_ORDER[claveClean];
      if (!orderScore) continue;
      const itemSubNorm = normalizeCatalogSearchText(item.subfamilia || item.subcategoria || '');
      const exactSerie3Bonus = itemSubNorm.includes('puerta batiente nacional serie 3') ? 500 : 0;
      const exactBrand = isBrandMatch(item);
      if (!exactBrand && exactSerie3Bonus === 0) continue;
      const img = resolveCatalogItemImageSrc(item);
      perfilCandidates.push({
        entry: {
          item,
          kind: 'perfil',
          roleLabel:
            claveClean === '8550'
              ? 'Marco / Riel'
              : claveClean === '9236'
                ? 'Cerco'
                : claveClean === '7842'
                  ? 'Zoclo'
                  : 'Hoja / Marco',
          imageSrc: img,
          exactBrandMatch: exactBrand || exactSerie3Bonus > 0,
        },
        score: exactSerie3Bonus + orderScore + (exactBrand ? 50 : 0),
      });
      continue;
    }

    const exactBrand = isBrandMatch(item);
    if (!exactBrand) continue;

    const lineScore = itemMatchesLineBucket(item, sig);
    if (sig.bucket !== 'any' && lineScore === 0) continue;

    const { role, priority } = classifyProfileRole(item);
    const img = resolveCatalogItemImageSrc(item);
    const genericPenalty = isGenericPrefixedClave(item.clave) ? -120 : 0;
    const score = lineScore * 30 + priority + (img ? 100 : 0) + genericPenalty;

    perfilCandidates.push({
      entry: {
        item,
        kind: 'perfil',
        roleLabel: role,
        imageSrc: img,
        exactBrandMatch: exactBrand,
      },
      score,
    });
  }

  // If strict brand+line returned 0 profiles (e.g. a niche series), relax only to same brand profiles
  // so we NEVER leak profiles from a different brand when a specific brand is selected!
  if (perfilCandidates.length === 0 && !isUniversal) {
    for (const item of params.items) {
      if (item.mainCategory !== 'perfiles' && item.tipo !== 'perfil') continue;
      if (!isBrandMatch(item)) continue;
      const { role, priority } = classifyProfileRole(item);
      const img = resolveCatalogItemImageSrc(item);
      const genericPenalty = isGenericPrefixedClave(item.clave) ? -120 : 0;
      perfilCandidates.push({
        entry: {
          item,
          kind: 'perfil',
          roleLabel: role,
          imageSrc: img,
          exactBrandMatch: true,
        },
        score: priority + (img ? 100 : 0) + genericPenalty,
      });
    }
  }

  perfilCandidates.sort((a, b) => b.score - a.score);

  // Deduplicate profiles by canonical clave + brandId while preserving priority order
  const seenPerfilKeys = new Set<string>();
  const perfiles: BrandPreviewCatalogItem[] = [];
  for (const cand of perfilCandidates) {
    const canonClave = canonicalizeProfileClaveForDedup(
      cand.entry.item.clave || cand.entry.item.nombre
    );
    const key = `${cand.entry.item.brandId}:${canonClave}`;
    if (seenPerfilKeys.has(key)) continue;
    seenPerfilKeys.add(key);
    perfiles.push(cand.entry);
    if (perfiles.length >= maxPerfiles) break;
  }

  // --- 2. Compatible Hardware strictly filtered by Brand + Line (+ essential universal felpas/empaques) ---
  const herrajeCandidates: Array<{
    entry: BrandPreviewCatalogItem;
    score: number;
  }> = [];

  for (const item of params.items) {
    const isHerrajeOrSeal =
      item.mainCategory === 'herrajes' ||
      item.mainCategory === 'selladores_viniles_mallas' ||
      item.tipo === 'herraje';
    if (!isHerrajeOrSeal) continue;

    const exactBrand = isBrandMatch(item);
    const itemBrand = normalizeCatalogBrand(item.brandId || item.brandLabel).brandId;
    const isCompatibleUniversalSupply =
      itemBrand === 'insumos-taller' || itemBrand === 'herralum';

    if (!isUniversal && !exactBrand && !isCompatibleUniversalSupply) continue;

    const compatScore = herrajeMatchesLineAndTipo(item, sig, params.tipoPieza);
    if (sig.bucket !== 'any' && !exactBrand && compatScore < 12) continue;

    const { role, priority } = classifyHerrajeRole(item);
    const img = resolveCatalogItemImageSrc(item);
    const score =
      (exactBrand ? 100 : 25) + compatScore * 4 + priority + (img ? 50 : 0);

    herrajeCandidates.push({
      entry: {
        item,
        kind: 'herraje',
        roleLabel: role,
        imageSrc: img,
        exactBrandMatch: exactBrand,
      },
      score,
    });
  }

  herrajeCandidates.sort((a, b) => b.score - a.score);

  const seenHerrajeKeys = new Set<string>();
  const herrajes: BrandPreviewCatalogItem[] = [];
  for (const cand of herrajeCandidates) {
    const key = `${cand.entry.item.brandId}:${normalizeCatalogSearchText(cand.entry.item.clave || cand.entry.item.nombre)}`;
    if (seenHerrajeKeys.has(key)) continue;
    seenHerrajeKeys.add(key);
    herrajes.push(cand.entry);
    if (herrajes.length >= maxHerrajes) break;
  }

  return {
    perfiles,
    herrajes,
    brandLabel: getBrandDisplayLabel(canonicalBrand),
    lineaLabel: sig.displayLabel,
  };
}
