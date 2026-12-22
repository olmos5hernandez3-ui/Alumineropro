import {
  OFFICIAL_BRANDS_2026,
  OFFICIAL_CATALOG_2026,
  OfficialBrandId,
  OfficialCatalogItem,
  OfficialItemTipo,
  OfficialProfileDimensions,
  OfficialSvgArchetype,
} from './officialCatalog2026';
import {
  CATALOGO_PERFILES,
  HERRAJES_INVENTARIO_CATALOGO,
  HerrajeCategoria,
  HerrajeInventarioCatalogoItem,
  PANEL_RELLENO_CATALOGO,
  PanelRellenoItem,
  PerfilCatalogoId,
  PerfilCatalogoItem,
} from './alumineroLogic';

export type CatalogMainCategoryId =
  | 'perfiles'
  | 'herrajes'
  | 'selladores_viniles_mallas'
  | 'vidrios_bano';

export interface CatalogMainCategoryMeta {
  id: CatalogMainCategoryId;
  titulo: string;
  tituloCorto: string;
  subtitulo: string;
}

export const CATALOG_MAIN_CATEGORIES: CatalogMainCategoryMeta[] = [
  {
    id: 'perfiles',
    titulo: 'Perfiles de Aluminio',
    tituloCorto: 'Perfiles',
    subtitulo: 'Series 2", 3", Española 1400, Bolsa, Tubos y EuroAlum',
  },
  {
    id: 'herrajes',
    titulo: 'Herrajes y Chapas',
    tituloCorto: 'Herrajes',
    subtitulo: 'Carretillas, bisagras, chapas, jaladeras y conectores',
  },
  {
    id: 'selladores_viniles_mallas',
    titulo: 'Selladores, Viniles y Mallas',
    tituloCorto: 'Sellos y Mallas',
    subtitulo: 'Silicones, selladores, viniles, felpas y telas mosquiteras',
  },
  {
    id: 'vidrios_bano',
    titulo: 'Vidrios y Sistemas de Baño',
    tituloCorto: 'Vidrios y Baño',
    subtitulo: 'Cristales, templados, canceles y corredizos de baño',
  },
];

export type CatalogMaterialSeriesId =
  | 'all'
  | 'aluminio-nacional'
  | 'euroalum-espanola'
  | 'serie-1400-monumental'
  | 'puertas-canceles'
  | 'herrajes-viniles';

export interface CatalogMaterialSeriesOption {
  id: CatalogMaterialSeriesId;
  label: string;
  shortLabel: string;
}

export const EXTRUSIONES_CANONICAL_BRAND_ID = 'extrusiones-metalicas';
export const EXTRUSIONES_CANONICAL_BRAND_LABEL = 'Extrusiones Metálicas';

export const CATALOG_MATERIAL_SERIES_OPTIONS: CatalogMaterialSeriesOption[] = [
  { id: 'all', label: 'Todos los materiales y series', shortLabel: 'Todos' },
  { id: 'aluminio-nacional', label: 'Línea Nacional (2" y 3")', shortLabel: 'Línea Nacional' },
  { id: 'euroalum-espanola', label: 'EuroAlum / Línea Española', shortLabel: 'EuroAlum / Española' },
  { id: 'serie-1400-monumental', label: 'Serie 1400 / 10000 / Monumental', shortLabel: 'Serie 1400 / Monum.' },
  { id: 'puertas-canceles', label: 'Puertas, Baño y Canceles', shortLabel: 'Puertas y Canceles' },
  { id: 'herrajes-viniles', label: 'Herrajes, Viniles y Sellos', shortLabel: 'Herrajes y Viniles' },
];

export interface CloudCatalogPerfilDoc {
  docId: string;
  marca: string;
  clave: string;
  nombre: string;
  serie?: string;
  linea?: string;
  rolSistema?: string;
  tipo?: string;
  categoria?: string;
  rol?: string;
  origen?: string;
  modo?: string;
  mode?: string;
  itemType?: string;
  sourceCollection?: string;
  anchoPulg?: string;
  anchoMm?: number | null;
  altoPulg?: string;
  altoMm?: number | null;
  recorteUrl?: string;
  imageUrl?: string;
  imagenDataUrl?: string;
  sourcePage?: number;
  sourceFile?: string;
  updatedAt?: number;
}

export interface CloudCatalogHerrajeDoc {
  docId: string;
  marca: string;
  clave: string;
  nombre: string;
  categoria?: string;
  familia?: string;
  presentacion?: string;
  acabadosColores?: string;
  aplicacion?: string;
  tipo?: string;
  rol?: string;
  origen?: string;
  modo?: string;
  mode?: string;
  itemType?: string;
  sourceCollection?: string;
  recorteUrl?: string;
  imageUrl?: string;
  imagenDataUrl?: string;
  sourcePage?: number;
  sourceFile?: string;
  updatedAt?: number;
}

export interface UnifiedCatalogItem extends Omit<OfficialCatalogItem, 'brandId'> {
  brandId: string;
  mainCategory: CatalogMainCategoryId;
  subfamilia: string;
  serie?: string;
  recorteUrl?: string;
  imageUrl?: string;
  imagenDataUrl?: string;
  isCloud?: boolean;
  cloudDocId?: string;
  workshopPerfilId?: PerfilCatalogoId;
  notasTaller?: string;
  pesoAprox?: string;
  swatch?: string;
  espesoresLabel?: string;
  cloudCategoria?: string;
}

export interface UnifiedBrandTab {
  id: string;
  nombre: string;
  count: number;
}

export interface CatalogSubfamiliaChip {
  id: string;
  label: string;
  count: number;
}

/**
 * Normalizes text for smart multi-word catalog search:
 * - Lowercases
 * - Strips Spanish accents/diacritics (á -> a, ñ -> n)
 * - Removes inch/quote marks (", ”, ″, ', ’) so `Chambrana 3"` matches `Corrediza Serie 3"` and `3`
 * - Collapses extra whitespace
 */
export function normalizeCatalogSearchText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/["”″'’«»]/g, '')
    .replace(/[(),;:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits a multi-word query (e.g. `Chambrana 3"` or `7826 bolsa`) and verifies
 * that ALL words match somewhere across the combined searchable fields
 * (Clave + Nombre + Serie + Línea + Marca + Subfamilia + Subcategoría + Uso).
 */
export function matchesMultiWordCatalogQuery(
  searchableFields: Array<string | undefined | null>,
  query: string
): boolean {
  const normalizedQuery = normalizeCatalogSearchText(query);
  if (!normalizedQuery) return true;

  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const combined = normalizeCatalogSearchText(
    searchableFields.filter((f): f is string => typeof f === 'string' && f.trim().length > 0).join(' ')
  );
  if (!combined) return false;

  return tokens.every((token) => {
    if (/^\d{1,2}$/.test(token)) {
      const re = new RegExp(`(?:^|[^0-9])${token}(?:$|[^0-9])`);
      return re.test(combined);
    }
    return combined.includes(token);
  });
}

function slugifyBrandId(raw: string): string {
  const cleaned = normalizeCatalogSearchText(raw)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'proveedor';
}

function resolveSingleBrandToken(cleanToken: string): { brandId: string; brandLabel: string } | null {
  const norm = normalizeCatalogSearchText(cleanToken)
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return null;

  if (
    norm === 'extmet' ||
    norm === 'extrusiones metalicas' ||
    norm === 'extrucciones metalicas' ||
    norm === 'extrusiones metalicas linea nacional' ||
    norm.includes('extrusiones metalicas') ||
    norm.includes('extrucciones metalicas') ||
    norm.includes('extrucciones') ||
    /\bextmet\b/.test(norm) ||
    /\balumer\b/.test(norm)
  ) {
    return {
      brandId: EXTRUSIONES_CANONICAL_BRAND_ID,
      brandLabel: EXTRUSIONES_CANONICAL_BRAND_LABEL,
    };
  }

  if (norm.includes('herralum')) {
    return { brandId: 'herralum', brandLabel: 'Herralum' };
  }

  if (norm.includes('indalum') || norm.includes('euroalum')) {
    return { brandId: 'indalum-euroalum', brandLabel: 'Indalum' };
  }

  if (norm.includes('cuprum') || norm.includes('panorama')) {
    return { brandId: 'panorama-cuprum', brandLabel: 'Cuprum' };
  }

  if (norm.includes('perfiletto') || norm.includes('perfileto')) {
    return { brandId: 'perfiletto', brandLabel: 'Perfiletto' };
  }

  if (norm.includes('vidrio') || norm.includes('cristal') || norm.includes('vitro')) {
    return { brandId: 'vidrio-cristal-base', brandLabel: 'Cristalería y Vidrio' };
  }

  if (norm.includes('taller') || norm.includes('insumos base') || norm.includes('linea nacional')) {
    return { brandId: 'insumos-taller', brandLabel: 'Insumos de Taller' };
  }

  return null;
}

/**
 * Normalizes brand identifiers and display names so equivalent variants group cleanly:
 * - `EXTMET`, `extrucciones-metalicas`, `extrusiones-metalicas`, `Extrusiones Metálicas (Línea Nacional)` -> `Extrusiones Metálicas`
 * - `Herralum`, `Herralum 2026` -> `Herralum`
 * - `Indalum`, `EuroAlum`, `Indalum / EuroAlum` -> `Indalum`
 * - `Cuprum`, `Panorama`, `Panorama / Cuprum` -> `Cuprum`
 * - `Perfiletto`, `Perfileto` -> `Perfiletto`
 *
 * When a multi-brand string is separated by `/` (e.g. `Panorama / Cuprum / Perfiletto / Indalum / Extrusiones Metálicas`),
 * strictly resolves the PRIMARY (leading) brand first so Cuprum or Perfiletto entries NEVER leak into Extrusiones Metálicas.
 */
export function normalizeCatalogBrand(rawBrand: string): { brandId: string; brandLabel: string } {
  const clean = String(rawBrand || '').trim();
  if (!clean) {
    return { brandId: 'proveedor', brandLabel: 'Proveedor' };
  }

  if (clean.includes('/')) {
    const primarySegment = clean.split('/')[0]?.trim() || '';
    const primaryMatch = resolveSingleBrandToken(primarySegment);
    if (primaryMatch) return primaryMatch;
  }

  const fullMatch = resolveSingleBrandToken(clean);
  if (fullMatch) return fullMatch;

  return {
    brandId: slugifyBrandId(clean),
    brandLabel: clean,
  };
}

/**
 * Detects generic/legacy prefixed profile claves such as `Alumer 7836`, `ALM-7836`,
 * `EXTMET-7836`, or `Panorama-Cuprum 67518` so official clean claves (`7836`) take priority.
 */
export function isGenericPrefixedClave(rawClave: string): boolean {
  const clean = String(rawClave || '').trim();
  if (!clean) return false;
  return /^(?:alumer|alm|extmet|panorama[-\s]*cuprum|cuprum|indalum|perfiletto)(?:[-\s:]+)(?=\d)/i.test(
    clean
  );
}

/**
 * Strips generic brand/legacy prefixes (`Alumer `, `ALM-`, `EXTMET-`, `Panorama-Cuprum `, etc.)
 * before numeric profile codes so duplicates like `7836`, `Alumer 7836`, and `ALM-7836`
 * unify cleanly under a single canonical key.
 */
export function canonicalizeProfileClaveForDedup(rawClave: string): string {
  const norm = normalizeCatalogSearchText(rawClave);
  if (!norm) return '';
  const stripped = norm.replace(
    /^(?:alumer|alm|extmet|panorama[-\s]*cuprum|cuprum|indalum|perfiletto)(?:[-\s:]+)(?=\d)/i,
    ''
  );
  return stripped.replace(/\s+/g, '');
}

/**
 * Returns the clean display clave when stripping redundant generic prefixes on numeric codes
 * (e.g. `Alumer 7836` -> `7836`, `ALM-7836` -> `7836`, `Alumer 7835-1V` -> `7835-1V`).
 */
export function cleanOfficialProfileClaveDisplay(rawClave: string): string {
  const clean = String(rawClave || '').trim();
  if (!clean) return '';
  const m = clean.match(/^(?:alumer|alm|extmet)[-\s]+(\d[a-z0-9\s-]*)$/i);
  if (m && m[1]) {
    return m[1].trim();
  }
  return clean;
}

export function formatCatalogDimensions(dim?: OfficialProfileDimensions): string | null {
  if (!dim) return null;
  if (dim.diametroIn && dim.diametroMm) {
    return `Ø ${dim.diametroIn} ${dim.diametroMm}`;
  }
  if (dim.diametroIn || dim.diametroMm) {
    return `Ø ${(dim.diametroIn || dim.diametroMm || '').trim()}`;
  }
  const anchoParts = [dim.anchoIn, dim.anchoMm].filter((p) => p && p !== '—').join(' ').trim();
  const altoParts = [dim.altoIn, dim.altoMm].filter((p) => p && p !== '—').join(' ').trim();
  if (anchoParts && altoParts) {
    const base = `${anchoParts} × ${altoParts}`;
    return dim.notaCota ? `${base} (${dim.notaCota})` : base;
  }
  if (anchoParts || altoParts) {
    const base = anchoParts || altoParts;
    return dim.notaCota ? `${base} (${dim.notaCota})` : base;
  }
  return null;
}

function inferProfileArchetypeFromName(nombre: string, serie?: string): OfficialSvgArchetype {
  const n = normalizeCatalogSearchText(`${nombre} ${serie || ''}`);
  if (n.includes('riel')) return 'riel';
  if (n.includes('jamba')) return 'jamba';
  if (n.includes('cabezal') || n.includes('chambrana')) return 'cabezal';
  if (n.includes('cerco')) return 'cerco';
  if (n.includes('traslape')) return 'traslape';
  if (n.includes('zoclo')) return 'zoclo';
  if (n.includes('junquillo')) return 'junquillo';
  if (n.includes('mosquitero')) return 'mosquitero';
  if (n.includes('bolsa') || n.includes('fijo')) return 'bolsa';
  if (n.includes('tubular') || n.includes('poste') || n.includes('tubo')) return 'tubo-rectangular';
  if (n.includes('duela')) return 'duela';
  if (n.includes('angulo')) return 'angulo';
  if (n.includes('solera')) return 'solera';
  if (n.includes('bano') || n.includes('cancel')) return 'bano';
  if (n.includes('canal') || n.includes('moldura')) return 'moldura';
  if (n.includes('hoja') || n.includes('batiente') || n.includes('puerta')) return 'marco-batiente';
  return 'bolsa';
}

function inferHerrajeArchetypeFromCloud(categoria?: string, nombre?: string): OfficialSvgArchetype {
  const n = normalizeCatalogSearchText(`${categoria || ''} ${nombre || ''}`);
  if (n.includes('cancel') || n.includes('bano') || n.includes('bacalar') || n.includes('cozumel')) {
    return 'cancel-bano';
  }
  if (n.includes('carretilla') || n.includes('rodamiento')) return 'carretilla';
  if (
    n.includes('vinil') ||
    n.includes('felpa') ||
    n.includes('sellador') ||
    n.includes('silicon') ||
    n.includes('malla') ||
    n.includes('burlete')
  ) {
    return 'vinil';
  }
  if (n.includes('bisagra')) return 'bisagra';
  if (n.includes('chapa') || n.includes('cerradura') || n.includes('jaladera')) return 'chapa';
  if (n.includes('cierre') || n.includes('seguro')) return 'cierre-embutido';
  if (n.includes('manija') || n.includes('manilla')) return 'manilla';
  return 'escuadra';
}

function isValidImageUrl(val?: string): boolean {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  return (trimmed.startsWith('data:image/') || trimmed.startsWith('https://')) && trimmed.length > 32;
}

function buildDimensionsFromCloud(doc: CloudCatalogPerfilDoc): OfficialProfileDimensions | undefined {
  const anchoIn = (doc.anchoPulg || '').trim();
  const altoIn = (doc.altoPulg || '').trim();
  const anchoMm =
    typeof doc.anchoMm === 'number' && Number.isFinite(doc.anchoMm) && doc.anchoMm > 0
      ? `[${doc.anchoMm} mm]`
      : '';
  const altoMm =
    typeof doc.altoMm === 'number' && Number.isFinite(doc.altoMm) && doc.altoMm > 0
      ? `[${doc.altoMm} mm]`
      : '';
  if (!anchoIn && !altoIn && !anchoMm && !altoMm) return undefined;
  return {
    anchoIn: anchoIn || (anchoMm ? '' : '—'),
    anchoMm,
    altoIn: altoIn || (altoMm ? '' : '—'),
    altoMm,
  };
}

export interface RawServerCatalogBreakdown {
  perfiles: number;
  herrajes: number;
  otros: number;
  total: number;
  source: 'server' | 'cache';
  inspectedAt?: number;
  rawPerfilesCollectionCount?: number;
  rawHerrajesCollectionCount?: number;
  rawMasterPerfilesCount?: number;
  rawMasterHerrajesCount?: number;
  detectedPerfilLabels?: string[];
}

function readRawTagString(raw: Record<string, unknown>, key: string): string {
  const val = raw[key];
  return typeof val === 'string' ? val.trim() : '';
}

/**
 * Returns true if a Firestore catalog document came from the profiles collection
 * (`catalogo_perfiles`) or was imported/tagged under Mode A (`Perfiles de Aluminio`),
 * tolerating missing `categoria` as well as uppercase/accent variants.
 */
export function isPerfilDocFromCollectionOrModeA(
  raw: Record<string, unknown> | CloudCatalogPerfilDoc | CloudCatalogHerrajeDoc,
  explicitSourceCollection?: string
): boolean {
  const rec = raw as Record<string, unknown>;
  const sourceCol = normalizeCatalogSearchText(
    explicitSourceCollection || readRawTagString(rec, 'sourceCollection')
  );
  if (
    sourceCol === 'catalogo_perfiles' ||
    sourceCol === 'catalogo perfiles' ||
    sourceCol === 'perfiles' ||
    sourceCol.includes('catalogo_perfil') ||
    sourceCol.includes('catalogo perfil')
  ) {
    return true;
  }

  const modoNorm = normalizeCatalogSearchText(
    `${readRawTagString(rec, 'modo')} ${readRawTagString(rec, 'mode')}`
  );
  if (
    modoNorm === 'perfiles' ||
    modoNorm === 'perfil' ||
    modoNorm === 'a' ||
    modoNorm.includes('modo a') ||
    modoNorm.includes('perfiles de aluminio') ||
    modoNorm.includes('perfil de aluminio')
  ) {
    return true;
  }

  const origenNorm = normalizeCatalogSearchText(readRawTagString(rec, 'origen'));
  if (
    origenNorm.includes('catalogo_perfiles') ||
    origenNorm.includes('catalogo perfiles') ||
    origenNorm.includes('modo a') ||
    origenNorm.includes('perfiles de aluminio')
  ) {
    return true;
  }

  const tipoNorm = normalizeCatalogSearchText(
    readRawTagString(rec, 'tipo') || readRawTagString(rec, 'itemType')
  );
  if (
    tipoNorm === 'perfil' ||
    tipoNorm === 'perfiles' ||
    tipoNorm === 'perfil de aluminio' ||
    tipoNorm === 'perfiles de aluminio' ||
    tipoNorm === 'aluminio'
  ) {
    return true;
  }

  const catNorm = normalizeCatalogSearchText(readRawTagString(rec, 'categoria'));
  if (
    catNorm === 'perfil' ||
    catNorm === 'perfiles' ||
    catNorm === 'perfil de aluminio' ||
    catNorm === 'perfiles de aluminio' ||
    catNorm === 'perfiles_aluminio' ||
    catNorm === 'aluminio'
  ) {
    return true;
  }

  return false;
}

/**
 * Inspects raw metadata fields (`tipo`, `categoria`, `rol`, `rolSistema`, `origen`, `modo`, `mode`, `itemType`)
 * across Firestore profile documents for read-only diagnostics.
 */
export function inspectRawPerfilDocTags(rawDocs: Array<Record<string, unknown>>): string[] {
  const fields = ['tipo', 'categoria', 'rol', 'rolSistema', 'origen', 'modo', 'mode', 'itemType'] as const;
  const counters = new Map<string, number>();

  for (const doc of rawDocs) {
    if (!doc || typeof doc !== 'object') continue;
    let hasCategoria = false;
    for (const f of fields) {
      const v = readRawTagString(doc, f);
      if (v) {
        if (f === 'categoria') hasCategoria = true;
        const key = `${f}:${v}`;
        counters.set(key, (counters.get(key) || 0) + 1);
      }
    }
    if (!hasCategoria) {
      counters.set('categoria:(sin campo)', (counters.get('categoria:(sin campo)') || 0) + 1);
    }
  }

  return Array.from(counters.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([k, count]) => `${k} (${count})`);
}

/**
 * Computes raw server breakdown (`Perfiles: X · Herrajes: Y · Otros: Z`) from raw Firestore docs
 * BEFORE any UI filtering or deduplication, assigning every doc from `catalogo_perfiles` or Mode A
 * directly to `perfiles`.
 */
export function computeRawCatalogServerBreakdown(params: {
  perfilesDocs: Array<CloudCatalogPerfilDoc | Record<string, unknown>>;
  herrajesDocs: Array<CloudCatalogHerrajeDoc | Record<string, unknown>>;
  otrosCount?: number;
  source?: 'server' | 'cache';
  inspectedAt?: number;
  rawPerfilesCollectionCount?: number;
  rawHerrajesCollectionCount?: number;
  rawMasterPerfilesCount?: number;
  rawMasterHerrajesCount?: number;
  detectedPerfilLabels?: string[];
}): RawServerCatalogBreakdown {
  let perfiles = params.perfilesDocs.length;
  let herrajes = 0;
  let otros = Math.max(0, Number(params.otrosCount) || 0);

  for (const raw of params.herrajesDocs) {
    const rec = raw as Record<string, unknown>;
    if (isPerfilDocFromCollectionOrModeA(rec)) {
      perfiles += 1;
      continue;
    }
    const cat = classifyUnifiedMainCategory({
      tipo: 'herraje',
      nombre: readRawTagString(rec, 'nombre'),
      linea: readRawTagString(rec, 'familia') || readRawTagString(rec, 'categoria'),
      serie: readRawTagString(rec, 'familia'),
      subcategoria: readRawTagString(rec, 'categoria'),
      uso: readRawTagString(rec, 'aplicacion'),
      cloudCategoria: readRawTagString(rec, 'categoria'),
      origen: readRawTagString(rec, 'origen'),
      modo: readRawTagString(rec, 'modo') || readRawTagString(rec, 'mode'),
      rol: readRawTagString(rec, 'rol'),
      sourceCollection: readRawTagString(rec, 'sourceCollection'),
    });
    if (cat === 'perfiles') {
      perfiles += 1;
    } else if (cat === 'herrajes') {
      herrajes += 1;
    } else {
      otros += 1;
    }
  }

  return {
    perfiles,
    herrajes,
    otros,
    total: perfiles + herrajes + otros,
    source: params.source || 'cache',
    inspectedAt: params.inspectedAt,
    rawPerfilesCollectionCount: params.rawPerfilesCollectionCount,
    rawHerrajesCollectionCount: params.rawHerrajesCollectionCount,
    rawMasterPerfilesCount: params.rawMasterPerfilesCount,
    rawMasterHerrajesCount: params.rawMasterHerrajesCount,
    detectedPerfilLabels: params.detectedPerfilLabels,
  };
}

export function formatRawCatalogServerBreakdown(breakdown: RawServerCatalogBreakdown): string {
  return `Perfiles: ${breakdown.perfiles} · Herrajes: ${breakdown.herrajes} · Otros: ${breakdown.otros}`;
}

/**
 * Classifies any catalog item into one of the 4 Step-1 guided categories.
 */
export function classifyUnifiedMainCategory(params: {
  tipo: OfficialItemTipo;
  nombre: string;
  linea?: string;
  serie?: string;
  subcategoria?: string;
  uso?: string;
  cloudCategoria?: string;
  isGlassPanel?: boolean;
  sourceCollection?: string;
  modo?: string;
  origen?: string;
  rol?: string;
}): CatalogMainCategoryId {
  if (params.isGlassPanel) return 'vidrios_bano';

  // Any document coming from the profiles collection (`catalogo_perfiles`) or imported in
  // Mode A (`Perfiles de Aluminio`) ALWAYS belongs to Perfiles de Aluminio, even if
  // `categoria` is missing or contains uppercase/accent variants.
  if (
    params.tipo === 'perfil' ||
    isPerfilDocFromCollectionOrModeA(
      {
        tipo: params.tipo,
        categoria: params.cloudCategoria,
        rol: params.rol,
        origen: params.origen,
        modo: params.modo,
        sourceCollection: params.sourceCollection,
      },
      params.sourceCollection
    )
  ) {
    return 'perfiles';
  }

  const catNorm = normalizeCatalogSearchText(params.cloudCategoria || '');
  const nameNorm = normalizeCatalogSearchText(params.nombre || '');
  const textNorm = normalizeCatalogSearchText(
    `${params.nombre} ${params.linea || ''} ${params.serie || ''} ${params.subcategoria || ''} ${params.uso || ''}`
  );

  // Explicit hardware fasteners (rivets & screws) always stay in Herrajes even if description mentions bath/vinyl
  if (
    nameNorm.includes('remach') ||
    nameNorm.includes('rivet') ||
    nameNorm.includes('tornill') ||
    nameNorm.includes('pija') ||
    nameNorm.includes('taquete') ||
    nameNorm.includes('chilillo')
  ) {
    return 'herrajes';
  }

  // Explicit cloud categories for sealants, vinyls & mesh
  if (
    catNorm === 'selladores' ||
    catNorm === 'silicones' ||
    catNorm === 'viniles' ||
    catNorm === 'malla_mosquitera' ||
    catNorm === 'malla mosquitera'
  ) {
    return 'selladores_viniles_mallas';
  }

  // Bathroom systems / sliding glass kits / glass panels
  if (
    params.tipo === 'cancel' ||
    textNorm.includes('cancel de bano') ||
    textNorm.includes('cancel bano') ||
    textNorm.includes('canceles de bano') ||
    textNorm.includes('sistema corredizo cristal') ||
    textNorm.includes('sistema corredizo para cristal') ||
    textNorm.includes('sistema corredizo para vidrio') ||
    textNorm.includes('corredizo bano') ||
    textNorm.includes('vidrio templado') ||
    textNorm.includes('cristal templado') ||
    (textNorm.includes('bano') &&
      (textNorm.includes('kit') ||
        textNorm.includes('sistema') ||
        textNorm.includes('cancel') ||
        textNorm.includes('cozumel') ||
        textNorm.includes('mexicali') ||
        textNorm.includes('bacalar') ||
        textNorm.includes('regadera')))
  ) {
    // Keep bath seals/vinyls in selladores_viniles_mallas
    if (
      textNorm.includes('vinil') ||
      textNorm.includes('sello') ||
      textNorm.includes('burlete') ||
      textNorm.includes('silicon') ||
      textNorm.includes('sellador')
    ) {
      return 'selladores_viniles_mallas';
    }
    return 'vidrios_bano';
  }

  // Sealants, silicones, vinyls, felpas, weatherstrips & mosquito screens
  if (
    textNorm.includes('silicon') ||
    textNorm.includes('sellador') ||
    textNorm.includes('vinil') ||
    textNorm.includes('empaque') ||
    textNorm.includes('epdm') ||
    textNorm.includes('cola de rata') ||
    textNorm.includes('felpa') ||
    textNorm.includes('burlete') ||
    textNorm.includes('guardapolvo') ||
    textNorm.includes('tela mosquitera') ||
    textNorm.includes('malla mosquitera') ||
    textNorm.includes('fibra de vidrio') ||
    textNorm.includes('pet screen') ||
    textNorm.includes('sello bano')
  ) {
    return 'selladores_viniles_mallas';
  }

  // Default for hardware items
  return 'herrajes';
}

/**
 * Classifies an item into a concise, meaningful Step-3 Line/Family sub-filter chip.
 */
export function classifyUnifiedSubfamilia(
  params: {
    nombre: string;
    linea?: string;
    serie?: string;
    subcategoria?: string;
    uso?: string;
    cloudCategoria?: string;
  },
  mainCategory: CatalogMainCategoryId
): string {
  const hay = normalizeCatalogSearchText(
    `${params.linea || ''} ${params.serie || ''} ${params.subcategoria || ''} ${params.nombre} ${params.uso || ''} ${params.cloudCategoria || ''}`
  );

  if (mainCategory === 'perfiles') {
    if (hay.includes('1400') || hay.includes('espanola') || hay.includes('10000')) {
      return 'Española 1400';
    }
    if (
      hay.includes('euroalum') ||
      hay.includes('europea') ||
      hay.includes('s 70') ||
      hay.includes('s-70') ||
      hay.includes('serie 70') ||
      hay.includes('serie 80') ||
      hay.includes('serie 35') ||
      hay.includes('serie 45') ||
      hay.includes('serie 2500') ||
      hay.includes('serie 2800') ||
      hay.includes('serie 3800') ||
      hay.includes('serie 4000') ||
      hay.includes('serie 5000')
    ) {
      return 'EuroAlum / Europea';
    }
    if (hay.includes('u light') || hay.includes('c light') || hay.includes('ulight') || hay.includes('clight')) {
      return 'U-Light / C-Light';
    }
    if (hay.includes('tubo') || hay.includes('tubular') || hay.includes('pasamanos')) {
      return 'Tubos';
    }
    if (hay.includes('bolsa') || hay.includes('escalonado') || hay.includes('fijo')) {
      return 'Bolsa';
    }
    if (hay.includes('mosquitero')) {
      return 'Mosquiteros';
    }
    if (hay.includes('puerta') || hay.includes('duela') || hay.includes('batiente') || hay.includes('pp')) {
      return 'Puertas y Duelas';
    }
    if (hay.includes('fachada') || hay.includes('louver') || hay.includes('celosia') || hay.includes('monumental')) {
      return 'Fachadas y Louvers';
    }
    if (hay.includes('bano') || hay.includes('cancel')) {
      return 'Perfiles de Baño';
    }
    if (hay.includes('angulo') || hay.includes('solera') || hay.includes('moldura') || hay.includes('canal') || hay.includes('tee')) {
      return 'Ángulos y Molduras';
    }
    if (hay.includes('serie 3') || hay.includes('linea 3') || /\b3\b/.test(hay)) {
      return 'Serie 3"';
    }
    if (hay.includes('serie 2') || hay.includes('linea 2') || /\b2\b/.test(hay) || hay.includes('1 1 2') || hay.includes('1 3 4')) {
      return 'Serie 2"';
    }
    return 'Línea Nacional';
  }

  if (mainCategory === 'herrajes') {
    const nameNorm = normalizeCatalogSearchText(params.nombre || '');
    const primaryHay = normalizeCatalogSearchText(
      `${params.nombre} ${params.subcategoria || ''} ${params.cloudCategoria || ''}`
    );

    const isScrewText = (txt: string): boolean =>
      txt.includes('tornill') ||
      txt.includes('pija') ||
      txt.includes('taquete') ||
      txt.includes('chilillo') ||
      txt.includes('birlo') ||
      txt.includes('tuerca') ||
      txt.includes('rondana') ||
      txt.includes('arandela');

    const isRivetText = (txt: string): boolean =>
      txt.includes('remach') ||
      txt.includes('rivet') ||
      /\bpop\b/.test(txt);

    // 1) Fastener identity in item name takes priority over secondary description text
    //    so rivets mentioning "para escuadras o jaladeras" stay in Remaches,
    //    and any screw misgrouped under a Remaches cloud category lands cleanly in Tornillería.
    if (isScrewText(nameNorm)) {
      return 'Tornillería';
    }
    if (isRivetText(nameNorm)) {
      return 'Remaches';
    }

    // 2) Match primary hardware family by item name/subcategoria first
    if (primaryHay.includes('carretilla') || primaryHay.includes('rodamiento') || primaryHay.includes('carro')) {
      return 'Carretillas';
    }
    if (primaryHay.includes('bisagra') || primaryHay.includes('pivote') || primaryHay.includes('hidraulica')) {
      return 'Bisagras';
    }
    if (primaryHay.includes('chapa') || primaryHay.includes('cerradura') || primaryHay.includes('multipunto') || primaryHay.includes('cerrojo')) {
      return 'Chapas';
    }
    if (primaryHay.includes('jaladera') || primaryHay.includes('toallero') || primaryHay.includes('unero') || primaryHay.includes('tirador')) {
      return 'Jaladeras';
    }
    if (primaryHay.includes('cierre') || primaryHay.includes('seguro') || primaryHay.includes('manija') || primaryHay.includes('manilla') || primaryHay.includes('cremona')) {
      return 'Cierres y Manillas';
    }
    if (primaryHay.includes('conector') || primaryHay.includes('escuadra') || primaryHay.includes('herraje ara') || primaryHay.includes('herraje punto') || primaryHay.includes('clip') || primaryHay.includes('soporte')) {
      return 'Conectores y Escuadras';
    }
    if (isRivetText(primaryHay) && !isScrewText(primaryHay)) {
      return 'Remaches';
    }
    if (isScrewText(primaryHay)) {
      return 'Tornillería';
    }
    if (primaryHay.includes('barra') || primaryHay.includes('brazo') || primaryHay.includes('cierrapuertas') || primaryHay.includes('antipanico')) {
      return 'Barras y Brazos';
    }

    // 3) Fallback across full text including uso/descripcion (excluding incidental phrases like "con remaches" / "incluye remaches")
    const hasIncidentalRivetMention =
      /(?:con|sin|incluye|usa|fijacion con|fijar con|para)\s+remach/.test(hay);
    if (isRivetText(hay) && !hasIncidentalRivetMention && !isScrewText(nameNorm)) {
      return 'Remaches';
    }
    if (isScrewText(hay)) {
      return 'Tornillería';
    }
    if (hay.includes('carretilla') || hay.includes('rodamiento') || hay.includes('carro')) {
      return 'Carretillas';
    }
    if (hay.includes('bisagra') || hay.includes('pivote') || hay.includes('hidraulica')) {
      return 'Bisagras';
    }
    if (hay.includes('chapa') || hay.includes('cerradura') || hay.includes('multipunto') || hay.includes('cerrojo')) {
      return 'Chapas';
    }
    if (hay.includes('jaladera') || hay.includes('toallero') || hay.includes('unero') || hay.includes('tirador')) {
      return 'Jaladeras';
    }
    if (hay.includes('cierre') || hay.includes('seguro') || hay.includes('manija') || hay.includes('manilla') || hay.includes('cremona')) {
      return 'Cierres y Manillas';
    }
    if (hay.includes('conector') || hay.includes('escuadra') || hay.includes('herraje ara') || hay.includes('herraje punto') || hay.includes('clip') || hay.includes('soporte')) {
      return 'Conectores y Escuadras';
    }
    if (hay.includes('barra') || hay.includes('brazo') || hay.includes('cierrapuertas') || hay.includes('antipanico')) {
      return 'Barras y Brazos';
    }
    return 'Accesorios';
  }

  if (mainCategory === 'selladores_viniles_mallas') {
    if (hay.includes('malla') || hay.includes('tela mosquitera') || hay.includes('fibra de vidrio') || hay.includes('pet screen')) {
      return 'Telas Mosquiteras';
    }
    if (hay.includes('silicon') || hay.includes('sellador') || hay.includes('acrilico') || hay.includes('poliuretano')) {
      return 'Selladores y Silicones';
    }
    if (hay.includes('felpa') || hay.includes('guardapolvo') || hay.includes('burlete')) {
      return 'Felpas y Burletes';
    }
    return 'Viniles';
  }

  // vidrios_bano
  if (hay.includes('corredizo') || hay.includes('bacalar') || hay.includes('cozumel') || hay.includes('mexicali') || hay.includes('riel acero')) {
    return 'Sistemas Corredizos';
  }
  if (hay.includes('cancel') || hay.includes('bano') || hay.includes('regadera')) {
    return 'Canceles de Baño';
  }
  if (hay.includes('templado')) {
    return 'Vidrio Templado';
  }
  if (hay.includes('espejo')) {
    return 'Espejos';
  }
  if (hay.includes('acrilico') || hay.includes('plastico') || hay.includes('policarbonato')) {
    return 'Acrílicos y Plásticos';
  }
  return 'Vidrio Flotado y Solar';
}

export function cloudPerfilDocToUnifiedItem(
  doc: CloudCatalogPerfilDoc
): UnifiedCatalogItem | null {
  const clave = String(doc.clave || '').trim();
  const nombre = String(doc.nombre || '').trim();
  if (!clave && !nombre) return null;

  const { brandId, brandLabel } = normalizeCatalogBrand(doc.marca || '');
  const serie = String(doc.serie || '').trim();
  const explicitLinea = String(doc.linea || '').trim();
  const linea =
    explicitLinea ||
    serie ||
    (brandId === EXTRUSIONES_CANONICAL_BRAND_ID ? 'Línea Nacional' : 'Catálogo Nube');

  const dimensions = buildDimensionsFromCloud(doc);
  const usoParts = [
    serie && serie !== linea ? `Serie: ${serie}` : '',
    doc.sourceFile ? `Catálogo: ${doc.sourceFile}` : 'Catálogo guardado en la nube',
  ].filter(Boolean);

  const mainCategory = classifyUnifiedMainCategory({
    tipo: 'perfil',
    nombre: nombre || `Perfil ${clave}`,
    linea,
    serie,
    subcategoria: serie || 'Perfil de Aluminio',
    uso: usoParts.join(' · '),
    cloudCategoria: doc.categoria,
    sourceCollection: doc.sourceCollection || 'catalogo_perfiles',
    modo: doc.modo || doc.mode,
    origen: doc.origen,
    rol: doc.rol || doc.rolSistema,
  });
  const subfamilia = classifyUnifiedSubfamilia(
    {
      nombre: nombre || `Perfil ${clave}`,
      linea,
      serie,
      subcategoria: serie || 'Perfil de Aluminio',
      uso: usoParts.join(' · '),
    },
    mainCategory
  );

  const safeDocId = String(doc.docId || clave || nombre).trim();
  const canonClave = canonicalizeProfileClaveForDedup(clave);
  const isShared7818 =
    brandId === EXTRUSIONES_CANONICAL_BRAND_ID &&
    canonClave === '7818';

  // Corrección Serie Puerta Nacional: si el marco/contramarco venía clasificado por error como "Jamba",
  // reclasificarlo como Batiente usando la clave 8550 (Batiente con venas) y enlazar SVG técnico exacto.
  const serieHay = normalizeCatalogSearchText(`${linea} ${serie}`);
  const nombreNorm = normalizeCatalogSearchText(nombre);
  const isSeriePuertaNacional =
    serieHay.includes('serie puerta') ||
    serieHay.includes('puerta nacional') ||
    serieHay.includes('puerta batiente') ||
    (serieHay.includes('puerta') && !serieHay.includes('corrediza') && !serieHay.includes('california') && !serieHay.includes('1400') && !serieHay.includes('3800') && !serieHay.includes('4000') && !serieHay.includes('6000'));
  const isMisclassifiedJambaInPuerta =
    isSeriePuertaNacional &&
    (nombreNorm.includes('jamba') || nombreNorm.includes('contramarco')) &&
    !nombreNorm.includes('batiente');

  let finalClave = clave || safeDocId;
  let finalNombre = nombre || `Perfil ${clave}`;
  let finalArchetype = inferProfileArchetypeFromName(finalNombre, serie);
  let finalSubfamilia = subfamilia;
  let mappedWorkshopPerfilId: PerfilCatalogoId | undefined = undefined;
  let extraNotas: string | undefined = isShared7818
    ? 'Compatible con Corrediza Serie 2" y Serie 3"'
    : undefined;

  if (isMisclassifiedJambaInPuerta || canonClave === '8550') {
    finalClave = '8550';
    finalNombre = 'Batiente con venas';
    finalArchetype = 'marco-batiente';
    finalSubfamilia = 'Puertas y Duelas';
    mappedWorkshopPerfilId = 'alumer_8550';
    extraNotas = 'Marco / contramarco batiente de Serie Puerta Nacional (3 piezas: 1 cabezal + 2 laterales, sin riel inferior).';
  } else if (canonClave === '8570') {
    finalNombre = nombreNorm.includes('batiente') ? nombre : 'Batiente';
    finalArchetype = 'marco-batiente';
    finalSubfamilia = 'Puertas y Duelas';
    mappedWorkshopPerfilId = 'alumer_8570';
  } else if (canonClave === '5844') {
    finalNombre = nombreNorm.includes('batiente') ? nombre : 'Batiente';
    finalArchetype = 'marco-batiente';
    finalSubfamilia = 'Puertas y Duelas';
    mappedWorkshopPerfilId = 'alumer_5844';
  } else if (canonClave === '9204') {
    mappedWorkshopPerfilId = 'alumer_9204';
    finalSubfamilia = 'Puertas y Duelas';
  } else if (canonClave === '9207') {
    mappedWorkshopPerfilId = 'alumer_9207';
    finalSubfamilia = 'Puertas y Duelas';
  } else if (canonClave === '9187') {
    mappedWorkshopPerfilId = 'alumer_9187';
    finalSubfamilia = 'Puertas y Duelas';
  } else if (canonClave === '9183') {
    mappedWorkshopPerfilId = 'alumer_9183';
    finalSubfamilia = 'Puertas y Duelas';
  } else if (canonClave === '6370') {
    mappedWorkshopPerfilId = 'alumer_6370';
    if (isSeriePuertaNacional) finalSubfamilia = 'Puertas y Duelas';
  } else if (canonClave === '9236') {
    mappedWorkshopPerfilId = 'alumer_9236';
  } else if (canonClave === '7842') {
    mappedWorkshopPerfilId = 'zoclo2v';
  }

  return {
    id: `cloud_perfil_${safeDocId}`,
    brandId,
    brandLabel,
    mainCategory,
    subfamilia: finalSubfamilia,
    linea,
    serie: serie || undefined,
    subcategoria: serie || 'Perfil de Aluminio',
    clave: finalClave,
    nombre: finalNombre,
    uso: isMisclassifiedJambaInPuerta
      ? 'Marco / contramarco batiente estructural con venas para Puerta Batiente Nacional (3 piezas: 1 cabezal + 2 laterales, sin riel inferior)'
      : usoParts.join(' · '),
    largoUnidad: '6.10 m',
    tipo: 'perfil',
    svgArchetype: finalArchetype,
    dimensions,
    ...(mappedWorkshopPerfilId ? { workshopPerfilId: mappedWorkshopPerfilId } : {}),
    recorteUrl: !isMisclassifiedJambaInPuerta && isValidImageUrl(doc.recorteUrl) ? doc.recorteUrl : undefined,
    imageUrl: !isMisclassifiedJambaInPuerta && isValidImageUrl(doc.imageUrl) ? doc.imageUrl : undefined,
    imagenDataUrl: isMisclassifiedJambaInPuerta
      ? undefined
      : isValidImageUrl(doc.imagenDataUrl)
        ? doc.imagenDataUrl
        : isValidImageUrl(doc.recorteUrl)
          ? doc.recorteUrl
          : isValidImageUrl(doc.imageUrl)
            ? doc.imageUrl
            : undefined,
    ...(extraNotas ? { notasTaller: extraNotas } : {}),
    isCloud: true,
    cloudDocId: safeDocId,
  };
}

export function cloudHerrajeDocToUnifiedItem(
  doc: CloudCatalogHerrajeDoc
): UnifiedCatalogItem | null {
  const clave = String(doc.clave || '').trim();
  const nombre = String(doc.nombre || '').trim();
  if (!clave && !nombre) return null;

  const { brandId, brandLabel } = normalizeCatalogBrand(doc.marca || '');
  const categoriaLabel = String(doc.categoria || 'herrajes').replace(/_/g, ' ');
  const familiaLabel = String(doc.familia || '').trim();
  const displayLinea =
    familiaLabel || categoriaLabel.charAt(0).toUpperCase() + categoriaLabel.slice(1);
  const usoParts = [
    doc.aplicacion?.trim() || '',
    doc.acabadosColores?.trim() ? `Acabados: ${doc.acabadosColores.trim()}` : '',
  ].filter(Boolean);
  const usoStr = usoParts.join(' · ') || 'Herraje / Insumo de catálogo en la nube';

  const mainCategory = classifyUnifiedMainCategory({
    tipo: 'herraje',
    nombre: nombre || `Herraje ${clave}`,
    linea: displayLinea,
    serie: familiaLabel || categoriaLabel,
    subcategoria: familiaLabel || categoriaLabel,
    uso: usoStr,
    cloudCategoria: doc.categoria,
    sourceCollection: doc.sourceCollection,
    modo: doc.modo || doc.mode,
    origen: doc.origen,
    rol: doc.rol,
  });
  const subfamilia = classifyUnifiedSubfamilia(
    {
      nombre: nombre || `Herraje ${clave}`,
      linea: displayLinea,
      serie: familiaLabel || categoriaLabel,
      subcategoria: familiaLabel || categoriaLabel,
      uso: usoStr,
      cloudCategoria: doc.categoria,
    },
    mainCategory
  );

  const safeDocId = String(doc.docId || clave || nombre).trim();
  return {
    id: `cloud_herraje_${safeDocId}`,
    brandId,
    brandLabel,
    mainCategory,
    subfamilia,
    linea: displayLinea,
    serie: familiaLabel || categoriaLabel,
    subcategoria: familiaLabel || categoriaLabel,
    clave: clave || safeDocId,
    nombre: nombre || `Herraje ${clave}`,
    uso: usoStr,
    largoUnidad: doc.presentacion?.trim() || 'Pieza',
    tipo:
      mainCategory === 'perfiles'
        ? 'perfil'
        : mainCategory === 'vidrios_bano'
          ? 'cancel'
          : 'herraje',
    svgArchetype: inferHerrajeArchetypeFromCloud(familiaLabel || doc.categoria, nombre),
    recorteUrl: isValidImageUrl(doc.recorteUrl) ? doc.recorteUrl : undefined,
    imageUrl: isValidImageUrl(doc.imageUrl) ? doc.imageUrl : undefined,
    imagenDataUrl: isValidImageUrl(doc.imagenDataUrl)
      ? doc.imagenDataUrl
      : isValidImageUrl(doc.recorteUrl)
        ? doc.recorteUrl
        : isValidImageUrl(doc.imageUrl)
          ? doc.imageUrl
          : undefined,
    isCloud: true,
    cloudDocId: doc.docId,
    cloudCategoria: doc.categoria,
  };
}

function workshopPerfilToUnifiedItem(p: PerfilCatalogoItem): UnifiedCatalogItem {
  const brandRaw =
    p.marcaCatalogo || (p.familia === 'espanola' ? 'Indalum' : 'Extrusiones Metálicas');
  const { brandId, brandLabel } = normalizeCatalogBrand(brandRaw);
  const isCancelBano = p.id === 'herralum_marco_templado';
  const isHerrajeItem = p.familia === 'herralum' && !isCancelBano;
  const tipo: OfficialItemTipo = isCancelBano ? 'cancel' : isHerrajeItem ? 'herraje' : 'perfil';
  const linea = p.sistemaCatalogo || p.familia.toUpperCase();
  const mainCategory = classifyUnifiedMainCategory({
    tipo,
    nombre: p.nombre,
    linea,
    serie: p.familia,
    subcategoria: p.sistemaCatalogo || p.familia,
    uso: p.uso,
  });
  const subfamilia = classifyUnifiedSubfamilia(
    {
      nombre: p.nombre,
      linea,
      serie: p.familia,
      subcategoria: p.sistemaCatalogo || p.familia,
      uso: p.uso,
    },
    mainCategory
  );
  const rawClave = p.codigoRef.split('·')[0].split('/')[0].trim() || p.id.toUpperCase();
  const clave =
    brandId === EXTRUSIONES_CANONICAL_BRAND_ID
      ? cleanOfficialProfileClaveDisplay(rawClave)
      : rawClave;

  return {
    id: `base_perfil_${p.id}`,
    brandId,
    brandLabel,
    mainCategory,
    subfamilia,
    linea,
    serie: p.sistemaCatalogo || p.familia,
    subcategoria: p.sistemaCatalogo || 'Perfil Base Taller',
    clave,
    nombre: p.nombre,
    uso: p.uso,
    largoUnidad: p.dimensiones || '6.10 m',
    tipo,
    svgArchetype:
      tipo === 'perfil'
        ? inferProfileArchetypeFromName(p.nombre, p.familia)
        : inferHerrajeArchetypeFromCloud(p.sistemaCatalogo, p.nombre),
    isCloud: false,
    workshopPerfilId: p.id,
    notasTaller: p.notasTaller,
    pesoAprox: p.pesoAprox,
  };
}

function inferBaseHerrajeArchetype(cat: HerrajeCategoria, nombre: string): OfficialSvgArchetype {
  const n = normalizeCatalogSearchText(nombre);
  if (cat === 'Carretillas' || n.includes('carretilla')) return 'carretilla';
  if (cat === 'Viniles' || cat === 'Felpas y Sellos' || n.includes('vinil') || n.includes('felpa')) {
    return 'vinil';
  }
  if (n.includes('bisagra')) return 'bisagra';
  if (n.includes('jaladera') || n.includes('embutir') || n.includes('unero') || n.includes('automatic')) {
    return 'cierre-embutido';
  }
  if (n.includes('chapa') || n.includes('cerradura') || n.includes('multipunto')) return 'chapa';
  if (n.includes('manija')) return 'manilla';
  return 'escuadra';
}

function baseHerrajeToUnifiedItem(h: HerrajeInventarioCatalogoItem): UnifiedCatalogItem {
  const brandInfo = normalizeCatalogBrand('Insumos de Taller');
  const usoParts = [
    h.descripcion || '',
    h.modelo ? `Modelo: ${h.modelo}` : '',
    h.tamano ? `Medida: ${h.tamano}` : '',
    h.color ? `Acabado: ${h.color}` : '',
  ].filter(Boolean);
  const mainCategory = classifyUnifiedMainCategory({
    tipo: 'herraje',
    nombre: h.nombre,
    linea: h.categoria,
    serie: h.modelo || h.categoria,
    subcategoria: h.categoria,
    uso: usoParts.join(' · '),
  });
  const subfamilia = classifyUnifiedSubfamilia(
    {
      nombre: h.nombre,
      linea: h.categoria,
      serie: h.modelo || h.categoria,
      subcategoria: h.categoria,
      uso: usoParts.join(' · '),
    },
    mainCategory
  );

  return {
    id: `base_herraje_${h.id}`,
    brandId: brandInfo.brandId,
    brandLabel: brandInfo.brandLabel,
    mainCategory,
    subfamilia,
    linea: h.categoria,
    serie: h.modelo || h.categoria,
    subcategoria: h.categoria,
    clave: h.id.toUpperCase().replace(/_/g, '-'),
    nombre: h.nombre,
    uso: usoParts.join(' · ') || `Insumo de taller (${h.categoria})`,
    largoUnidad: h.unidad,
    tipo: 'herraje',
    svgArchetype: inferBaseHerrajeArchetype(h.categoria, h.nombre),
    isCloud: false,
  };
}

const BASE_MALLAS_MOSQUITERAS: UnifiedCatalogItem[] = [
  {
    id: 'base_malla_fibra_gris',
    brandId: 'insumos-taller',
    brandLabel: 'Insumos de Taller',
    mainCategory: 'selladores_viniles_mallas',
    subfamilia: 'Telas Mosquiteras',
    linea: 'Telas Mosquiteras',
    serie: 'Fibra de Vidrio 18×16',
    subcategoria: 'Malla Mosquitera',
    clave: 'MALLA-FV-GRIS',
    nombre: 'Tela Mosquitera Fibra de Vidrio Gris (18×16)',
    uso: 'Malla estándar resistente al sol y humedad para bastidores mosquiteros 1" y corredizos · Rollos 0.90 / 1.20 / 1.50 m',
    largoUnidad: 'Rollo / m²',
    tipo: 'herraje',
    svgArchetype: 'vinil',
    isCloud: false,
  },
  {
    id: 'base_malla_fibra_negra',
    brandId: 'insumos-taller',
    brandLabel: 'Insumos de Taller',
    mainCategory: 'selladores_viniles_mallas',
    subfamilia: 'Telas Mosquiteras',
    linea: 'Telas Mosquiteras',
    serie: 'Fibra de Vidrio Alta Visibilidad',
    subcategoria: 'Malla Mosquitera',
    clave: 'MALLA-FV-NEG',
    nombre: 'Tela Mosquitera Fibra de Vidrio Negra (Invisible)',
    uso: 'Acabado negro mate antirreflejo de alta visibilidad exterior para ventanería residencial negra o madera',
    largoUnidad: 'Rollo / m²',
    tipo: 'herraje',
    svgArchetype: 'vinil',
    isCloud: false,
  },
  {
    id: 'base_malla_aluminio_brillante',
    brandId: 'insumos-taller',
    brandLabel: 'Insumos de Taller',
    mainCategory: 'selladores_viniles_mallas',
    subfamilia: 'Telas Mosquiteras',
    linea: 'Telas Mosquiteras',
    serie: 'Aluminio 18×16',
    subcategoria: 'Malla Mosquitera',
    clave: 'MALLA-ALU-18',
    nombre: 'Tela Mosquitera de Aluminio Brillante / Gris',
    uso: 'Malla metálica rígida de larga durabilidad resistente a intemperie y salinidad',
    largoUnidad: 'Rollo / m²',
    tipo: 'herraje',
    svgArchetype: 'vinil',
    isCloud: false,
  },
  {
    id: 'base_malla_pet_screen',
    brandId: 'insumos-taller',
    brandLabel: 'Insumos de Taller',
    mainCategory: 'selladores_viniles_mallas',
    subfamilia: 'Telas Mosquiteras',
    linea: 'Telas Mosquiteras',
    serie: 'Pet-Screen Reforzada',
    subcategoria: 'Malla Mosquitera',
    clave: 'MALLA-PET-HD',
    nombre: 'Tela Mosquitera Pet-Screen (Antirasguños Mascotas)',
    uso: 'Malla de poliéster recubierto de PVC de alta resistencia para puertas mosquiteras y mascotas',
    largoUnidad: 'Rollo / m²',
    tipo: 'herraje',
    svgArchetype: 'vinil',
    isCloud: false,
  },
];

function panelRellenoToUnifiedItem(panel: PanelRellenoItem): UnifiedCatalogItem | null {
  if (panel.categoria === 'duela') return null;
  const brandInfo = normalizeCatalogBrand('Cristalería y Vidrio');
  const espesoresLabel = panel.espesoresMm.map((mm) => `${mm} mm`).join(' · ');
  const subfamilia = classifyUnifiedSubfamilia(
    {
      nombre: panel.nombre,
      linea: panel.categoria,
      subcategoria: panel.categoria,
      uso: panel.descripcion,
    },
    'vidrios_bano'
  );
  return {
    id: `base_vidrio_${panel.id}`,
    brandId: brandInfo.brandId,
    brandLabel: brandInfo.brandLabel,
    mainCategory: 'vidrios_bano',
    subfamilia,
    linea: subfamilia,
    serie: espesoresLabel,
    subcategoria: subfamilia,
    clave: panel.id.toUpperCase(),
    nombre: panel.nombre,
    uso: panel.descripcion,
    largoUnidad: `Espesores: ${espesoresLabel}`,
    tipo: 'cancel',
    svgArchetype: 'cancel-bano',
    isCloud: false,
    swatch: panel.swatch,
    espesoresLabel,
  };
}

function normalizeProfileSeriesLineaScope(
  item: Pick<UnifiedCatalogItem, 'serie' | 'linea' | 'subfamilia'>
): string {
  const rawSerie = normalizeCatalogSearchText(item.serie || '');
  const rawLinea = normalizeCatalogSearchText(item.linea || '');
  const rawSub = normalizeCatalogSearchText(item.subfamilia || '');

  const isGenericLine = (v: string) =>
    !v ||
    v === 'catalogo nube' ||
    v === 'linea nacional' ||
    v === 'perfil de aluminio' ||
    v === 'perfiles de aluminio';

  const cleanSerie = isGenericLine(rawSerie) ? '' : rawSerie;
  const cleanLinea = isGenericLine(rawLinea) ? '' : rawLinea;

  const canonicalizeScope = (val: string): string => {
    const v = val.replace(/["'“”]/g, '').replace(/\s+/g, ' ').trim();
    if (!v) return '';
    if (/^(?:corrediza\s*3|corrediza\s*serie\s*3|linea\s*3|serie\s*3|nacional\s*3|corrediza3)$/.test(v)) {
      return 'serie-3';
    }
    if (/^(?:corrediza\s*2|corrediza\s*serie\s*2|linea\s*2|serie\s*2|nacional\s*2|corrediza2)$/.test(v)) {
      return 'serie-2';
    }
    return v;
  };

  const cSerie = canonicalizeScope(cleanSerie);
  const cLinea = canonicalizeScope(cleanLinea);
  const cSub = canonicalizeScope(rawSub);

  if (cSerie && cLinea && cSerie !== cLinea) {
    if (cLinea.includes(cSerie)) return cLinea;
    if (cSerie.includes(cLinea)) return cSerie;
    return `${cLinea}__${cSerie}`;
  }
  return cSerie || cLinea || cSub || 'default';
}

function makeDedupKey(candidate: Pick<UnifiedCatalogItem, 'brandId' | 'clave' | 'mainCategory' | 'serie' | 'linea' | 'subfamilia'>): string {
  const { brandId, clave, mainCategory } = candidate;
  const canon =
    mainCategory === 'perfiles'
      ? canonicalizeProfileClaveForDedup(clave)
      : normalizeCatalogSearchText(clave).replace(/\s+/g, '');
  const clavePart = canon || normalizeCatalogSearchText(clave).replace(/\s+/g, '');
  if (mainCategory === 'perfiles') {
    const seriesScope = normalizeProfileSeriesLineaScope(candidate);
    return `${brandId}::${mainCategory}::${seriesScope}::${clavePart}`;
  }
  return `${brandId}::${mainCategory}::${clavePart}`;
}

function scoreUnifiedItemQuality(it: UnifiedCatalogItem): number {
  let score = 0;
  if (isValidImageUrl(it.recorteUrl) || isValidImageUrl(it.imageUrl) || isValidImageUrl(it.imagenDataUrl)) {
    score += 1000;
  }
  if (it.dimensions && formatCatalogDimensions(it.dimensions)) score += 250;
  if (it.isCloud) score += 100;
  if (it.workshopPerfilId) score += 40;
  if (it.nombre && it.nombre.trim().length > 3) score += 20;
  if (isGenericPrefixedClave(it.clave)) score -= 180;
  return score;
}

export interface BuildUnifiedCatalogOptions {
  includeWorkshopBase?: boolean;
  includeGlassBase?: boolean;
  includeHerrajesBase?: boolean;
  /** When true, excludes any item that lacks a valid cropped image URL/data URL. */
  requireValidImage?: boolean;
}

/**
 * Unifies the built-in official catalog, workshop base profiles/hardware/mesh/glass,
 * and Firestore cloud collections (`catalogo_global`, `catalogo_perfiles` and `catalogo_herrajes`).
 * Never hides any saved Firestore piece: misspelled brands (like `extrucciones-metalicas`
 * and `EXTMET`) are normalized under `"Extrusiones Metálicas"` and deduplicated keeping
 * the richest version (cropped image + dimensions) and clean official claves (e.g. `7836` over `Alumer 7836` / `ALM-7836`),
 * without deduplicating profiles that share a clave across different series/lines or brands.
 */
export function buildUnifiedCatalogItems(
  baseItems: OfficialCatalogItem[] = OFFICIAL_CATALOG_2026,
  cloudPerfiles: CloudCatalogPerfilDoc[] = [],
  cloudHerrajes: CloudCatalogHerrajeDoc[] = [],
  options: BuildUnifiedCatalogOptions = {}
): UnifiedCatalogItem[] {
  const {
    includeWorkshopBase = true,
    includeGlassBase = true,
    includeHerrajesBase = true,
    requireValidImage = false,
  } = options;

  const map = new Map<string, UnifiedCatalogItem>();
  const order: string[] = [];

  const upsertItem = (candidate: UnifiedCatalogItem) => {
    const key = makeDedupKey(candidate);
    const existing = map.get(key);
    if (!existing) {
      order.push(key);
      map.set(key, candidate);
      return;
    }

    const candScore = scoreUnifiedItemQuality(candidate);
    const existScore = scoreUnifiedItemQuality(existing);
    const primary = candScore >= existScore ? candidate : existing;
    const secondary = candScore >= existScore ? existing : candidate;

    // Prefer clean official clave (e.g. "7836") over generic prefixed claves ("Alumer 7836", "ALM-7836")
    const chosenClave =
      isGenericPrefixedClave(primary.clave) && !isGenericPrefixedClave(secondary.clave)
        ? secondary.clave
        : primary.brandId === EXTRUSIONES_CANONICAL_BRAND_ID
          ? cleanOfficialProfileClaveDisplay(primary.clave)
          : primary.clave;

    map.set(key, {
      ...secondary,
      ...primary,
      clave: chosenClave,
      nombre: primary.nombre || secondary.nombre,
      linea: primary.linea || secondary.linea,
      serie: primary.serie || secondary.serie,
      subfamilia: primary.subfamilia || secondary.subfamilia,
      recorteUrl: primary.recorteUrl || secondary.recorteUrl,
      imageUrl: primary.imageUrl || secondary.imageUrl,
      imagenDataUrl: primary.imagenDataUrl || secondary.imagenDataUrl,
      dimensions: primary.dimensions || secondary.dimensions,
      workshopPerfilId: primary.workshopPerfilId || secondary.workshopPerfilId,
      notasTaller: primary.notasTaller || secondary.notasTaller,
      pesoAprox: primary.pesoAprox || secondary.pesoAprox,
      swatch: primary.swatch || secondary.swatch,
      espesoresLabel: primary.espesoresLabel || secondary.espesoresLabel,
      isCloud: Boolean(primary.isCloud || secondary.isCloud),
      cloudDocId: primary.cloudDocId || secondary.cloudDocId,
    });
  };

  // 1. Official built-in catalog items
  for (const base of baseItems) {
    const normalizedBrand = normalizeCatalogBrand(base.brandId || base.brandLabel);
    const mainCategory = classifyUnifiedMainCategory({
      tipo: base.tipo,
      nombre: base.nombre,
      linea: base.linea,
      serie: base.subcategoria,
      subcategoria: base.subcategoria,
      uso: base.uso,
    });
    const subfamilia = classifyUnifiedSubfamilia(
      {
        nombre: base.nombre,
        linea: base.linea,
        serie: base.subcategoria,
        subcategoria: base.subcategoria,
        uso: base.uso,
      },
      mainCategory
    );
    upsertItem({
      ...base,
      brandId: normalizedBrand.brandId,
      brandLabel: normalizedBrand.brandLabel,
      mainCategory,
      subfamilia,
      serie: base.subcategoria || base.linea,
      isCloud: false,
    });
  }

  // 2. Workshop base profiles (attach workshopPerfilId so custom workshop photos stay accessible)
  if (includeWorkshopBase) {
    for (const wp of CATALOGO_PERFILES) {
      upsertItem(workshopPerfilToUnifiedItem(wp));
    }
  }

  // 3. Base workshop hardware, vinyls, sealants & mosquito screens
  if (includeHerrajesBase) {
    for (const bh of HERRAJES_INVENTARIO_CATALOGO) {
      upsertItem(baseHerrajeToUnifiedItem(bh));
    }
    for (const malla of BASE_MALLAS_MOSQUITERAS) {
      upsertItem(malla);
    }
  }

  // 4. Base glass & bath panels
  if (includeGlassBase) {
    for (const panel of PANEL_RELLENO_CATALOGO) {
      const converted = panelRellenoToUnifiedItem(panel);
      if (converted) upsertItem(converted);
    }
  }

  // 5. Firestore cloud profiles (never drop saved items)
  for (const cp of cloudPerfiles) {
    const converted = cloudPerfilDocToUnifiedItem(cp);
    if (!converted) continue;
    upsertItem(converted);
  }

  // 6. Firestore cloud hardware / sealants / bath kits (never drop saved items)
  for (const ch of cloudHerrajes) {
    const converted = cloudHerrajeDocToUnifiedItem(ch);
    if (!converted) continue;
    upsertItem(converted);
  }

  // 7. Attach real cropped images STRICTLY within the same brand + category + canonical clave
  //    so official built-in profiles display real PDF crops over generic SVGs without cross-brand leakage
  const cropByBrandCategoryClave = new Map<
    string,
    { recorteUrl?: string; imageUrl?: string; imagenDataUrl?: string }
  >();
  for (const item of map.values()) {
    const img =
      (isValidImageUrl(item.recorteUrl) && item.recorteUrl) ||
      (isValidImageUrl(item.imageUrl) && item.imageUrl) ||
      (isValidImageUrl(item.imagenDataUrl) && item.imagenDataUrl) ||
      '';
    if (!img) continue;
    const canonClave =
      item.mainCategory === 'perfiles'
        ? canonicalizeProfileClaveForDedup(item.clave)
        : normalizeCatalogSearchText(item.clave).replace(/\s+/g, '');
    if (canonClave.length < 2) continue;
    const lookupKey = `${item.brandId}::${item.mainCategory}::${canonClave}`;
    if (!cropByBrandCategoryClave.has(lookupKey)) {
      cropByBrandCategoryClave.set(lookupKey, {
        recorteUrl: item.recorteUrl || img,
        imageUrl: item.imageUrl || img,
        imagenDataUrl: item.imagenDataUrl || img,
      });
    }
  }

  return order
    .map((k) => {
      const item = map.get(k);
      if (!item) return null;
      const hasImg =
        isValidImageUrl(item.recorteUrl) ||
        isValidImageUrl(item.imageUrl) ||
        isValidImageUrl(item.imagenDataUrl);
      if (!hasImg) {
        const canonClave =
          item.mainCategory === 'perfiles'
            ? canonicalizeProfileClaveForDedup(item.clave)
            : normalizeCatalogSearchText(item.clave).replace(/\s+/g, '');
        const matched = cropByBrandCategoryClave.get(
          `${item.brandId}::${item.mainCategory}::${canonClave}`
        );
        if (matched) {
          return {
            ...item,
            recorteUrl: matched.recorteUrl,
            imageUrl: matched.imageUrl,
            imagenDataUrl: matched.imagenDataUrl,
          };
        }
      }
      return item;
    })
    .filter((x): x is UnifiedCatalogItem => {
      if (!x) return false;
      if (!requireValidImage) return true;
      return (
        isValidImageUrl(x.recorteUrl) ||
        isValidImageUrl(x.imageUrl) ||
        isValidImageUrl(x.imagenDataUrl)
      );
    });
}

type RequestedProfileRole =
  | 'jamba'
  | 'batiente'
  | 'riel'
  | 'zoclo'
  | 'cerco'
  | 'traslape'
  | 'cabezal_hoja'
  | 'cabezal_marco'
  | 'intermedio'
  | 'mosquitero'
  | 'junquillo'
  | null;

function inferRequestedProfileRole(
  perfilId?: string | null,
  perfilNombre?: string | null
): RequestedProfileRole {
  const idNorm = normalizeCatalogSearchText(perfilId || '');
  const nameNorm = normalizeCatalogSearchText(perfilNombre || '');
  const combined = `${idNorm} ${nameNorm}`.trim();

  if (
    idNorm === 'batiente' ||
    idNorm === 'alumer_8550' ||
    idNorm === 'alumer_8570' ||
    idNorm === 'alumer_5844' ||
    nameNorm.includes('batiente')
  ) {
    return 'batiente';
  }
  if (
    idNorm === 'jamba' ||
    ((nameNorm.includes('jamba') || nameNorm.includes('chambrana')) && !nameNorm.includes('zoclo'))
  ) {
    return 'jamba';
  }
  if (idNorm === 'riel' || idNorm === 'riel_mosq' || idNorm === 'alumer_7828' || nameNorm.includes('riel')) {
    return 'riel';
  }
  if (
    idNorm === 'alumer_9382' ||
    idNorm === 'alumer_9382c' ||
    idNorm === 'alumer_9183' ||
    nameNorm.includes('intermedio') ||
    nameNorm.includes('peinazo')
  ) {
    return 'intermedio';
  }
  if (
    idNorm === 'zoclo1v' ||
    idNorm === 'zoclo2v' ||
    idNorm === 'cabecero' ||
    idNorm === 'alumer_9187' ||
    nameNorm.includes('zoclo') ||
    nameNorm.includes('soclo')
  ) {
    return 'zoclo';
  }
  if (idNorm === 'cerco' || idNorm === 'alumer_9204' || idNorm === 'alumer_9236' || nameNorm.includes('cerco')) {
    return 'cerco';
  }
  if (idNorm === 'traslape' || nameNorm.includes('traslape')) {
    return 'traslape';
  }
  if (idNorm === 'mosq_marco' || combined.includes('mosquitero')) {
    return 'mosquitero';
  }
  if (idNorm === 'chambrana' || idNorm === 'alumer_9112' || idNorm === 'alumer_6370' || nameNorm.includes('junquillo')) {
    return 'junquillo';
  }
  if (idNorm === 'cabezal' || idNorm === 'alumer_9207' || nameNorm.includes('cabezal')) {
    if (nameNorm.includes('contramarco') || nameNorm.includes('marco')) {
      return 'cabezal_marco';
    }
    return 'cabezal_hoja';
  }
  return null;
}

function isCloudDocCompatibleWithRole(
  doc: { nombreNorm: string; serieNorm: string },
  role: RequestedProfileRole
): boolean {
  if (!role) return true;
  const n = doc.nombreNorm;
  if (!n) return true;

  if (role === 'batiente') {
    const mentionsBatiente = n.includes('batiente');
    if (
      !mentionsBatiente &&
      (n.includes('jamba') ||
        n.includes('riel') ||
        n.includes('zoclo') ||
        n.includes('soclo') ||
        n.includes('cerco') ||
        n.includes('traslape') ||
        n.includes('junquillo') ||
        n.includes('cabezal'))
    ) {
      return false;
    }
    return true;
  }

  if (role === 'jamba') {
    const mentionsJamba = n.includes('jamba') || n.includes('chambrana');
    // Reject docs explicitly labeled as Zoclo / leaf Cabezal / Cerco / Traslape / Riel / Junquillo
    // (e.g. Serie 2" "Zoclo Puerta" with clave 7825 must NEVER appear on Jamba 7825!)
    const isConflictingRole =
      n.includes('zoclo') ||
      n.includes('soclo') ||
      n.includes('riel') ||
      n.includes('cerco') ||
      n.includes('traslape') ||
      n.includes('junquillo') ||
      n.includes('mosquitero') ||
      (n.includes('cabezal') && !mentionsJamba && !n.includes('marco'));
    if (isConflictingRole && !mentionsJamba) {
      return false;
    }
    return true;
  }

  if (role === 'zoclo') {
    const mentionsZoclo = n.includes('zoclo') || n.includes('soclo') || n.includes('cabecero');
    if (
      !mentionsZoclo &&
      (n.includes('jamba') ||
        n.includes('riel') ||
        n.includes('traslape') ||
        n.includes('cerco') ||
        n.includes('cabezal') ||
        n.includes('intermedio'))
    ) {
      return false;
    }
    return true;
  }

  if (role === 'cabezal_hoja') {
    const mentionsCabezal = n.includes('cabezal');
    if (
      !mentionsCabezal &&
      (n.includes('jamba') ||
        n.includes('riel') ||
        n.includes('zoclo') ||
        n.includes('soclo') ||
        n.includes('cerco') ||
        n.includes('traslape') ||
        n.includes('intermedio') ||
        n.includes('junquillo'))
    ) {
      return false;
    }
    return true;
  }

  if (role === 'intermedio') {
    const mentionsIntermedio = n.includes('intermedio') || n.includes('peinazo');
    if (
      !mentionsIntermedio &&
      (n.includes('jamba') ||
        n.includes('riel') ||
        n.includes('zoclo') ||
        n.includes('soclo') ||
        n.includes('cerco') ||
        n.includes('traslape') ||
        n.includes('cabezal'))
    ) {
      return false;
    }
    return true;
  }

  if (role === 'riel') {
    const mentionsRiel = n.includes('riel') || n.includes('guia') || n.includes('pista');
    if (!mentionsRiel && (n.includes('zoclo') || n.includes('cerco') || n.includes('traslape') || n.includes('jamba'))) {
      return false;
    }
    return true;
  }

  if (role === 'cerco') {
    const mentionsCerco = n.includes('cerco');
    if (!mentionsCerco && (n.includes('riel') || n.includes('zoclo') || n.includes('jamba'))) {
      return false;
    }
    return true;
  }

  if (role === 'traslape') {
    const mentionsTraslape = n.includes('traslape');
    if (!mentionsTraslape && (n.includes('riel') || n.includes('zoclo') || n.includes('jamba'))) {
      return false;
    }
    return true;
  }

  return true;
}

function scoreCloudDocRoleAndLine(
  doc: { nombreNorm: string; serieNorm: string },
  role: RequestedProfileRole,
  lineaNorm: string
): number {
  let score = 0;
  if (role === 'jamba' && (doc.nombreNorm.includes('jamba') || doc.nombreNorm.includes('chambrana'))) {
    score += 50;
  } else if (role === 'riel' && doc.nombreNorm.includes('riel')) {
    score += 50;
  } else if (role === 'zoclo' && (doc.nombreNorm.includes('zoclo') || doc.nombreNorm.includes('cabecero'))) {
    score += 50;
  } else if (role === 'cabezal_hoja' && doc.nombreNorm.includes('cabezal')) {
    score += 50;
  } else if (
    role === 'intermedio' &&
    (doc.nombreNorm.includes('intermedio') || doc.nombreNorm.includes('peinazo'))
  ) {
    score += 50;
  } else if (role === 'cerco' && doc.nombreNorm.includes('cerco')) {
    score += 50;
  } else if (role === 'traslape' && doc.nombreNorm.includes('traslape')) {
    score += 50;
  }

  if (lineaNorm) {
    const wantsL3 = lineaNorm === '3' || lineaNorm.includes('linea 3') || lineaNorm.includes('serie 3') || lineaNorm === 'linea-3';
    const wantsL2 = lineaNorm === '2' || lineaNorm.includes('linea 2') || lineaNorm.includes('serie 2') || lineaNorm === 'linea-2';
    const docIsL3 = /\b3\b|serie\s*3|linea\s*3/.test(doc.serieNorm);
    const docIsL2 = /\b2\b|serie\s*2|linea\s*2/.test(doc.serieNorm);
    if (wantsL3 && docIsL3) score += 25;
    if (wantsL2 && docIsL2) score += 25;
    if (wantsL3 && docIsL2 && !docIsL3) score -= 20;
    if (wantsL2 && docIsL3 && !docIsL2) score -= 20;
  }
  return score;
}

/**
 * Resolves the highest-priority real PDF catalog cropped image for a profile shown in cut lists,
 * despiece tables, or zoom modals.
 * Priority:
 * 1. Exact same-brand real PDF crop from `cloudPerfiles` (`recorteUrl` / `imageUrl` / `imagenDataUrl`) matching exact clave + compatible profile role
 * 2. When `brandId` is universal/unspecified, real PDF crop matching exact canonical clave + compatible role (preferring Extrusiones Metálicas for national lines)
 * 3. Custom workshop photo (`fallbackWorkshopFotoUrl`)
 * 4. `undefined` (only then does the UI fall back to generic SVG)
 */
export function resolveRealCatalogCropForProfile(params: {
  perfilId?: string | null;
  codigo?: string | null;
  perfilNombre?: string | null;
  brandId?: string | null;
  linea?: string | null;
  cloudPerfiles?: CloudCatalogPerfilDoc[];
  fallbackWorkshopFotoUrl?: string;
}): string | undefined {
  const {
    perfilId,
    codigo,
    perfilNombre,
    brandId,
    linea,
    cloudPerfiles = [],
    fallbackWorkshopFotoUrl,
  } = params;

  const candidateKeys: string[] = [];
  const addKey = (k: string) => {
    const clean = k.trim();
    if (clean && clean.length >= 2 && !candidateKeys.includes(clean)) {
      candidateKeys.push(clean);
    }
  };
  const pushKey = (raw?: string | null) => {
    if (!raw) return;
    const rawStr = String(raw).trim();
    if (!rawStr) return;

    // 1. Extract explicit parenthesized profile codes first (e.g. "Jamba (7825)" -> "7825", "Zoclo (7835-1V)" -> "7835-1v")
    const parenMatches = rawStr.matchAll(/\(([^()]{2,24})\)/g);
    for (const m of parenMatches) {
      const inner = (m[1] || '').split('/')[0].split('·')[0].trim();
      const innerCanon = canonicalizeProfileClaveForDedup(inner);
      if (/^\d{3,6}(?:-?[a-z0-9]{1,4})?$/i.test(innerCanon)) {
        addKey(innerCanon);
        const baseDigits = innerCanon.match(/^(\d{3,6})/);
        if (baseDigits?.[1]) addKey(baseDigits[1]);
      }
    }

    // 2. Clean direct code / prefixed code (e.g. "7825", "ALM-7825", "Alumer 7857 · Corrediza 3\"")
    const base = rawStr.split('·')[0].split('/')[0].trim();
    if (base) {
      const canon = canonicalizeProfileClaveForDedup(base);
      if (canon && !/[()]/.test(base)) {
        addKey(canon);
      }
      const digitsStart = canon.match(/^(\d{3,6})/);
      if (digitsStart?.[1]) {
        addKey(digitsStart[1]);
      }
      // 3. Embedded 4-5 digit official profile code (e.g. "Riel 7857")
      const embeddedDigits = base.match(/\b(\d{4,6}(?:-[a-z0-9]{1,3})?)\b/i);
      if (embeddedDigits?.[1]) {
        const embCanon = canonicalizeProfileClaveForDedup(embeddedDigits[1]);
        addKey(embCanon);
        const embBase = embCanon.match(/^(\d{4,6})/);
        if (embBase?.[1]) addKey(embBase[1]);
      }
    }
  };

  pushKey(codigo);
  if (perfilNombre) {
    pushKey(perfilNombre);
  }
  // Only fall back to generic workshop codigoRef when no explicit profile code was extracted
  // from codigo/perfilNombre so brand-specific codes (e.g. 7826 vs 7825, 7843 vs 7847) never cross-match.
  if (candidateKeys.length === 0 && perfilId) {
    const workshopItem = CATALOGO_PERFILES.find((p) => p.id === perfilId);
    if (workshopItem?.codigoRef) {
      pushKey(workshopItem.codigoRef);
    }
  }

  const requestedRole = inferRequestedProfileRole(perfilId, perfilNombre || codigo);
  const lineaNorm = normalizeCatalogSearchText(linea || '');

  const rawBrand = String(brandId || '').trim();
  const normBrandText = normalizeCatalogSearchText(rawBrand).replace(/[-_]+/g, ' ').trim();
  const isUniversalBrand =
    !normBrandText ||
    normBrandText === 'all' ||
    normBrandText === 'todas' ||
    normBrandText === 'todos' ||
    normBrandText.includes('universal') ||
    normBrandText.includes('generico');
  const strictBrandId = isUniversalBrand ? null : normalizeCatalogBrand(rawBrand).brandId;

  if (candidateKeys.length > 0 && cloudPerfiles.length > 0) {
    const docsWithImg = cloudPerfiles
      .map((doc) => {
        const img =
          (isValidImageUrl(doc.recorteUrl) && doc.recorteUrl!.trim()) ||
          (isValidImageUrl(doc.imageUrl) && doc.imageUrl!.trim()) ||
          (isValidImageUrl(doc.imagenDataUrl) && doc.imagenDataUrl!.trim()) ||
          '';
        if (!img) return null;
        return {
          img,
          brandId: normalizeCatalogBrand(doc.marca || '').brandId,
          canonClave: canonicalizeProfileClaveForDedup(doc.clave || ''),
          nombreNorm: normalizeCatalogSearchText(doc.nombre || ''),
          serieNorm: normalizeCatalogSearchText(`${doc.serie || ''} ${doc.linea || ''}`),
        };
      })
      .filter(
        (
          d
        ): d is {
          img: string;
          brandId: string;
          canonClave: string;
          nombreNorm: string;
          serieNorm: string;
        } => Boolean(d)
      )
      .filter((d) => isCloudDocCompatibleWithRole(d, requestedRole));

    const pickBest = (
      candidates: Array<{
        img: string;
        brandId: string;
        canonClave: string;
        nombreNorm: string;
        serieNorm: string;
      }>
    ): string | undefined => {
      if (candidates.length === 0) return undefined;
      if (candidates.length === 1) return candidates[0].img;
      const sorted = [...candidates].sort(
        (a, b) =>
          scoreCloudDocRoleAndLine(b, requestedRole, lineaNorm) -
          scoreCloudDocRoleAndLine(a, requestedRole, lineaNorm)
      );
      return sorted[0].img;
    };

    // Pass 1: Strict brand match (or Extrusiones Metálicas priority when universal)
    const preferredBrandId = strictBrandId || EXTRUSIONES_CANONICAL_BRAND_ID;
    for (const key of candidateKeys) {
      const sameBrandMatches = docsWithImg.filter(
        (d) => d.brandId === preferredBrandId && d.canonClave === key
      );
      const best = pickBest(sameBrandMatches);
      if (best) return best;
    }

    // Pass 2: Only when brand is universal/unspecified, allow exact canonical clave match from any brand
    if (!strictBrandId) {
      for (const key of candidateKeys) {
        const anyBrandMatches = docsWithImg.filter((d) => d.canonClave === key);
        const best = pickBest(anyBrandMatches);
        if (best) return best;
      }
    }
  }

  if (isValidImageUrl(fallbackWorkshopFotoUrl)) {
    return fallbackWorkshopFotoUrl!.trim();
  }

  return undefined;
}

/**
 * Counts items per Step-1 main category.
 */
export function buildMainCategoryCounts(
  items: UnifiedCatalogItem[]
): Record<CatalogMainCategoryId, number> {
  const counts: Record<CatalogMainCategoryId, number> = {
    perfiles: 0,
    herrajes: 0,
    selladores_viniles_mallas: 0,
    vidrios_bano: 0,
  };
  for (const it of items) {
    counts[it.mainCategory] = (counts[it.mainCategory] || 0) + 1;
  }
  return counts;
}

const CANONICAL_BRAND_PRIORITY: Record<string, number> = {
  [EXTRUSIONES_CANONICAL_BRAND_ID]: 1,
  herralum: 2,
  'indalum-euroalum': 3,
  'panorama-cuprum': 4,
  perfiletto: 5,
  'vidrio-cristal-base': 6,
  'insumos-taller': 7,
};

/**
 * Step 2 — Returns ONLY the brands that have at least 1 item inside `mainCategory`,
 * already normalized and sorted cleanly.
 */
export function buildBrandsForCategory(
  items: UnifiedCatalogItem[],
  mainCategory: CatalogMainCategoryId
): UnifiedBrandTab[] {
  const counts = new Map<string, { nombre: string; count: number }>();

  for (const it of items) {
    if (it.mainCategory !== mainCategory) continue;
    const existing = counts.get(it.brandId);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(it.brandId, { nombre: it.brandLabel, count: 1 });
    }
  }

  return Array.from(counts.entries())
    .map(([id, meta]) => ({ id, nombre: meta.nombre, count: meta.count }))
    .sort((a, b) => {
      const pa = CANONICAL_BRAND_PRIORITY[a.id] ?? 50;
      const pb = CANONICAL_BRAND_PRIORITY[b.id] ?? 50;
      if (pa !== pb) return pa - pb;
      if (b.count !== a.count) return b.count - a.count;
      return a.nombre.localeCompare(b.nombre, 'es');
    });
}

/**
 * Step 3 — Returns dynamic horizontal Line / Family chips for the selected Step-1 category
 * and optional Step-2 brand.
 */
function getItemSubfamilias(it: UnifiedCatalogItem): string[] {
  const primary = it.subfamilia || 'General';
  if (it.mainCategory === 'herrajes') {
    const nameNorm = normalizeCatalogSearchText(it.nombre || '');
    const fullNorm = normalizeCatalogSearchText(
      `${it.nombre || ''} ${it.subcategoria || ''} ${it.uso || ''} ${it.linea || ''}`
    );
    const isExplicitScrew =
      nameNorm.includes('tornill') ||
      nameNorm.includes('pija') ||
      nameNorm.includes('taquete') ||
      nameNorm.includes('chilillo') ||
      nameNorm.includes('birlo') ||
      nameNorm.includes('tuerca');
    if (isExplicitScrew) {
      return ['Tornillería'];
    }
    const isExplicitOtherHardware =
      nameNorm.includes('manija') ||
      nameNorm.includes('manilla') ||
      nameNorm.includes('cierre') ||
      nameNorm.includes('cerradura') ||
      nameNorm.includes('chapa') ||
      nameNorm.includes('jaladera') ||
      nameNorm.includes('bisagra') ||
      nameNorm.includes('carretilla') ||
      nameNorm.includes('brazo') ||
      nameNorm.includes('barra') ||
      nameNorm.includes('escuadra') ||
      nameNorm.includes('pivote');
    const nameOrCatNorm = normalizeCatalogSearchText(
      `${it.nombre || ''} ${it.subcategoria || ''} ${it.cloudCategoria || ''}`
    );
    const hasIncidentalRivetMention =
      /(?:con|sin|incluye|usa|fijacion con|fijar con|para)\s+remach/.test(fullNorm);
    const isRealRivetMatch =
      nameNorm.includes('remach') ||
      nameNorm.includes('rivet') ||
      /\bpop\b/.test(nameNorm) ||
      (!isExplicitOtherHardware &&
        (nameOrCatNorm.includes('remach') ||
          nameOrCatNorm.includes('rivet') ||
          ((fullNorm.includes('remach') || fullNorm.includes('rivet')) &&
            !hasIncidentalRivetMention)));
    if (isRealRivetMatch && primary !== 'Remaches') {
      return [primary, 'Remaches'];
    }
    return [primary];
  }
  if (it.mainCategory !== 'perfiles') return [primary];
  const noteNorm = normalizeCatalogSearchText(`${it.notasTaller || ''} ${it.uso || ''}`);
  const isShared2And3 =
    (it.brandId === EXTRUSIONES_CANONICAL_BRAND_ID &&
      canonicalizeProfileClaveForDedup(it.clave) === '7818') ||
    (noteNorm.includes('serie 2') && noteNorm.includes('serie 3'));
  if (!isShared2And3) return [primary];
  const set = new Set<string>([primary, 'Serie 2"', 'Serie 3"']);
  return Array.from(set);
}

export type CatalogSortMode = 'mas_usados' | 'az';

export const PERFILES_WORKSHOP_PRIORITY_GROUPS: ReadonlyArray<{
  label: string;
  keywords: ReadonlyArray<string>;
}> = [
  { label: 'Cerco', keywords: ['cerco'] },
  { label: 'Zoclo', keywords: ['zoclo'] },
  { label: 'Riel', keywords: ['riel'] },
  { label: 'Traslape', keywords: ['traslape'] },
  { label: 'Bolsa', keywords: ['bolsa'] },
  { label: 'Junquillo', keywords: ['junquillo'] },
  { label: 'Mosquitero', keywords: ['mosquitero'] },
  { label: 'Tubo', keywords: ['tubo', 'tubular'] },
  { label: 'Ángulo', keywords: ['angulo'] },
  { label: 'Duela', keywords: ['duela'] },
];

export const HERRAJES_WORKSHOP_PRIORITY_GROUPS: ReadonlyArray<{
  label: string;
  keywords: ReadonlyArray<string>;
}> = [
  { label: 'Carretilla', keywords: ['carretilla', 'rodamiento'] },
  { label: 'Jaladera', keywords: ['jaladera', 'tirador', 'unero'] },
  { label: 'Cerradura', keywords: ['cerradura', 'chapa'] },
  { label: 'Bisagra', keywords: ['bisagra'] },
  { label: 'Brazo', keywords: ['brazo'] },
  { label: 'Felpa', keywords: ['felpa'] },
  { label: 'Vinil', keywords: ['vinil'] },
  { label: 'Escuadra', keywords: ['escuadra'] },
  { label: 'Tornillo', keywords: ['tornill', 'pija'] },
  { label: 'Remache', keywords: ['remach', 'rivet'] },
];

export function getCatalogWorkshopPriorityRank(
  item: Pick<UnifiedCatalogItem, 'nombre' | 'subcategoria' | 'subfamilia' | 'mainCategory'>,
  categoryOverride?: CatalogMainCategoryId
): number {
  const effectiveCategory = categoryOverride ?? item.mainCategory;
  const groups =
    effectiveCategory === 'perfiles'
      ? PERFILES_WORKSHOP_PRIORITY_GROUPS
      : HERRAJES_WORKSHOP_PRIORITY_GROUPS;

  const nameNorm = normalizeCatalogSearchText(item.nombre || '');
  for (let i = 0; i < groups.length; i++) {
    if (groups[i].keywords.some((kw) => nameNorm.includes(kw))) {
      return i;
    }
  }

  const secondaryNorm = normalizeCatalogSearchText(
    `${item.subcategoria || ''} ${item.subfamilia || ''}`
  );
  for (let i = 0; i < groups.length; i++) {
    if (groups[i].keywords.some((kw) => secondaryNorm.includes(kw))) {
      return i;
    }
  }

  return groups.length;
}

/**
 * Orden inteligente del Catálogo Visual:
 * - 'mas_usados': agrupa primero las piezas más utilizadas en taller y ordena A–Z dentro de cada grupo y en el resto.
 * - 'az': orden alfabético estricto de la A a la Z por nombre (desempate por clave).
 */
export function sortCatalogItems<
  T extends Pick<UnifiedCatalogItem, 'nombre' | 'clave' | 'subcategoria' | 'subfamilia' | 'mainCategory'>,
>(items: T[], sortMode: CatalogSortMode, activeCategory?: CatalogMainCategoryId): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    if (sortMode === 'mas_usados') {
      const rankA = getCatalogWorkshopPriorityRank(a, activeCategory);
      const rankB = getCatalogWorkshopPriorityRank(b, activeCategory);
      if (rankA !== rankB) return rankA - rankB;
    }
    const nameCmp = (a.nombre || '').localeCompare(b.nombre || '', 'es', {
      sensitivity: 'base',
      numeric: true,
    });
    if (nameCmp !== 0) return nameCmp;
    return (a.clave || '').localeCompare(b.clave || '', 'es', {
      sensitivity: 'base',
      numeric: true,
    });
  });
  return copy;
}

export function buildSubfamiliasForSelection(
  items: UnifiedCatalogItem[],
  mainCategory: CatalogMainCategoryId,
  brandId: string
): CatalogSubfamiliaChip[] {
  const counts = new Map<string, number>();

  for (const it of items) {
    if (it.mainCategory !== mainCategory) continue;
    if (brandId !== 'all' && it.brandId !== brandId) continue;
    for (const label of getItemSubfamilias(it)) {
      counts.set(label, (counts.get(label) || 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .map(([label, count]) => ({ id: label, label, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label, 'es');
    });
}

/**
 * Filters the unified catalog using either:
 * - Global Smart Search (when `globalQuery` is non-empty, searches across ALL categories & brands)
 * - Or the 3-step guided selection (`mainCategory` -> `brandId` -> `subfamilia`)
 */
export function filterGuidedCatalog(params: {
  items: UnifiedCatalogItem[];
  mainCategory: CatalogMainCategoryId;
  brandId: string;
  subfamilia: string;
  globalQuery: string;
}): UnifiedCatalogItem[] {
  const { items, mainCategory, brandId, subfamilia, globalQuery } = params;
  const trimmedQuery = globalQuery.trim();

  if (trimmedQuery) {
    return items.filter((it) =>
      matchesMultiWordCatalogQuery(
        [
          it.clave,
          it.nombre,
          it.serie,
          it.linea,
          it.brandLabel,
          it.subfamilia,
          it.subcategoria,
          it.uso,
          it.notasTaller,
        ],
        trimmedQuery
      )
    );
  }

  return items.filter((it) => {
    if (it.mainCategory !== mainCategory) return false;
    if (brandId !== 'all' && it.brandId !== brandId) return false;
    if (subfamilia !== 'all' && !getItemSubfamilias(it).includes(subfamilia)) return false;
    return true;
  });
}

export function buildUnifiedBrandTabs(items: UnifiedCatalogItem[]): UnifiedBrandTab[] {
  const counts = new Map<string, { nombre: string; count: number }>();

  for (const official of OFFICIAL_BRANDS_2026) {
    const norm = normalizeCatalogBrand(official.id);
    counts.set(norm.brandId, { nombre: norm.brandLabel, count: 0 });
  }

  for (const it of items) {
    const existing = counts.get(it.brandId);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(it.brandId, { nombre: it.brandLabel, count: 1 });
    }
  }

  return Array.from(counts.entries()).map(([id, meta]) => ({
    id,
    nombre: meta.nombre,
    count: meta.count,
  }));
}

export function matchesCatalogMaterialSeries(
  item: Pick<UnifiedCatalogItem, 'tipo' | 'linea' | 'serie' | 'subcategoria' | 'nombre' | 'uso' | 'brandLabel' | 'brandId'>,
  materialSeries: CatalogMaterialSeriesId
): boolean {
  if (materialSeries === 'all') return true;

  const hay = normalizeCatalogSearchText(
    `${item.linea} ${item.serie || ''} ${item.subcategoria} ${item.nombre} ${item.uso} ${item.brandLabel}`
  );

  switch (materialSeries) {
    case 'aluminio-nacional':
      return (
        item.tipo === 'perfil' &&
        (hay.includes('linea nacional') ||
          hay.includes('nacional') ||
          hay.includes('tradicional') ||
          hay.includes('bolsa') ||
          hay.includes('corrediza') ||
          hay.includes('fijo') ||
          /\b2\b/.test(hay) ||
          /\b3\b/.test(hay) ||
          item.brandId === EXTRUSIONES_CANONICAL_BRAND_ID) &&
        !hay.includes('euroalum') &&
        !hay.includes('espanola')
      );
    case 'euroalum-espanola':
      return (
        hay.includes('euroalum') ||
        hay.includes('espanola') ||
        hay.includes('europea') ||
        hay.includes('serie 2500') ||
        hay.includes('serie 2800') ||
        hay.includes('serie 3800') ||
        hay.includes('serie 4000') ||
        hay.includes('serie 5000') ||
        hay.includes('serie 70') ||
        hay.includes('serie 80') ||
        hay.includes('serie 35')
      );
    case 'serie-1400-monumental':
      return (
        hay.includes('1400') ||
        hay.includes('10000') ||
        hay.includes('monumental') ||
        hay.includes('4600') ||
        hay.includes('cuprum') ||
        hay.includes('panorama')
      );
    case 'puertas-canceles':
      return (
        item.tipo === 'cancel' ||
        hay.includes('puerta') ||
        hay.includes('bano') ||
        hay.includes('cancel') ||
        hay.includes('batiente') ||
        hay.includes('duela') ||
        hay.includes('templado')
      );
    case 'herrajes-viniles':
      return (
        item.tipo === 'herraje' ||
        hay.includes('herraje') ||
        hay.includes('carretilla') ||
        hay.includes('vinil') ||
        hay.includes('felpa') ||
        hay.includes('chapa') ||
        hay.includes('cerradura') ||
        hay.includes('bisagra') ||
        hay.includes('escuadra') ||
        hay.includes('jaladera')
      );
    default:
      return true;
  }
}

export function filterUnifiedCatalog(params: {
  items: UnifiedCatalogItem[];
  brandId: string;
  query: string;
  tipo?: OfficialItemTipo | 'all';
  linea?: string;
  materialSeries?: CatalogMaterialSeriesId;
}): UnifiedCatalogItem[] {
  const { items, brandId, query, tipo = 'all', linea = 'all', materialSeries = 'all' } = params;
  const normalizedFilterBrandId =
    brandId && brandId !== 'all' ? normalizeCatalogBrand(brandId).brandId : 'all';
  const normLineaFilter = linea && linea !== 'all' ? normalizeCatalogSearchText(linea) : '';

  return items.filter((it) => {
    if (normalizedFilterBrandId !== 'all' && it.brandId !== normalizedFilterBrandId) return false;
    if (tipo !== 'all' && it.tipo !== tipo) return false;
    if (normLineaFilter) {
      const itLinea = normalizeCatalogSearchText(it.linea);
      const itSerie = normalizeCatalogSearchText(it.serie || '');
      if (itLinea !== normLineaFilter && itSerie !== normLineaFilter) {
        return false;
      }
    }
    if (materialSeries !== 'all' && !matchesCatalogMaterialSeries(it, materialSeries)) {
      return false;
    }
    if (query.trim()) {
      return matchesMultiWordCatalogQuery(
        [
          it.clave,
          it.nombre,
          it.serie,
          it.linea,
          it.brandLabel,
          it.subfamilia,
          it.subcategoria,
          it.uso,
        ],
        query
      );
    }
    return true;
  });
}

export function filterOfficialCatalogAdvanced(params: {
  brandId: OfficialBrandId | 'all';
  query: string;
  tipo?: OfficialItemTipo | 'all';
  linea?: string;
  materialSeries?: CatalogMaterialSeriesId;
}): OfficialCatalogItem[] {
  const unifiedBase = buildUnifiedCatalogItems(OFFICIAL_CATALOG_2026, [], [], {
    includeWorkshopBase: false,
    includeGlassBase: false,
    includeHerrajesBase: false,
  });
  const filtered = filterUnifiedCatalog({
    items: unifiedBase,
    brandId: params.brandId,
    query: params.query,
    tipo: params.tipo ?? 'all',
    linea: params.linea ?? 'all',
    materialSeries: params.materialSeries ?? 'all',
  });
  return filtered as OfficialCatalogItem[];
}

// ============================================================================
// ADMIN TOOL: "✨ Ordenar y Depurar Catálogos" — Pure Planning & Scoring Engine
// ============================================================================

export type CatalogCleanupCollectionType = 'perfiles' | 'herrajes';

export interface RawFirestoreCatalogDoc {
  docId: string;
  data: Record<string, unknown>;
}

export interface CatalogCleanupUpdateOp {
  docId: string;
  payload: Record<string, unknown>;
  previousMarca: string;
  nextMarca: string;
  backfilledFields: string[];
}

export interface CatalogCleanupPlan {
  updates: CatalogCleanupUpdateOp[];
  deletes: string[];
  duplicadosEliminados: number;
  marcasUnificadas: number;
  totalScanned: number;
  keptCount: number;
}

const VALID_HERRAJE_CATEGORIAS = new Set([
  'herrajes',
  'selladores',
  'silicones',
  'viniles',
  'malla_mosquitera',
  'accesorios',
]);

function getTrimmedStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function getPositiveNum(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  return null;
}

function getNonNegNum(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return val;
  return null;
}

function inferBrandFromDoc(raw: RawFirestoreCatalogDoc): { brandId: string; brandLabel: string } {
  const rawMarca = getTrimmedStr(raw.data.marca, 120);
  if (rawMarca) {
    return normalizeCatalogBrand(rawMarca);
  }
  const prefix = raw.docId.split('_')[0] || '';
  return normalizeCatalogBrand(prefix || 'Proveedor');
}

function inferClaveFromDoc(raw: RawFirestoreCatalogDoc): string {
  const rawClave = getTrimmedStr(raw.data.clave, 80);
  if (rawClave) return rawClave;
  const parts = raw.docId.split('_');
  if (parts.length > 1) return parts.slice(1).join('_').slice(0, 80);
  return raw.docId.slice(0, 80);
}

export function scoreCatalogDocCompleteness(
  doc: RawFirestoreCatalogDoc,
  collectionType: CatalogCleanupCollectionType,
  canonicalBrandLabel: string
): number {
  const data = doc.data;
  let score = 0;

  // 1. Cropped image is the highest-priority completeness signal
  if (isValidImageUrl(typeof data.imagenDataUrl === 'string' ? data.imagenDataUrl : undefined)) {
    score += 1000;
  }

  // 2. Dimensions / technical specs
  if (collectionType === 'perfiles') {
    const hasAncho = Boolean(getTrimmedStr(data.anchoPulg, 40) || getPositiveNum(data.anchoMm));
    const hasAlto = Boolean(getTrimmedStr(data.altoPulg, 40) || getPositiveNum(data.altoMm));
    if (hasAncho) score += 150;
    if (hasAlto) score += 150;
    if (getTrimmedStr(data.serie, 120)) score += 45;
    if (getTrimmedStr(data.linea, 120)) score += 35;
  } else {
    if (getTrimmedStr(data.presentacion, 120)) score += 120;
    if (getTrimmedStr(data.aplicacion, 240)) score += 120;
    if (getTrimmedStr(data.acabadosColores, 200)) score += 60;
    if (getTrimmedStr(data.familia, 80)) score += 50;
  }

  // 3. Valid meaningful name
  const nombre = getTrimmedStr(data.nombre, 200);
  const clave = getTrimmedStr(data.clave, 80);
  if (nombre.length >= 3 && normalizeCatalogSearchText(nombre) !== normalizeCatalogSearchText(clave)) {
    score += 120;
  } else if (nombre.length > 0) {
    score += 30;
  }

  // 4. Saved pricing
  if (
    getPositiveNum(data.precio) !== null ||
    getPositiveNum(data.precioLista) !== null ||
    getPositiveNum(data.precioUnitario) !== null
  ) {
    score += 80;
  }

  // 5. Already uses exact canonical brand string
  if (getTrimmedStr(data.marca, 120) === canonicalBrandLabel) {
    score += 20;
  }

  return score;
}

/**
 * Pure planner for the Admin "✨ Ordenar y Depurar Catálogos" tool.
 * - Normalizes brand names (`Extrusiones Metálicas`, `Herralum`, `Indalum`, `Cuprum`, `Perfiletto`, etc.).
 * - Groups duplicates sharing canonical `marca + clave`.
 * - Keeps the most complete version (favoring cropped image + dimensions/medidas), backfills
 *   any missing dimensions/prices from duplicate copies, and schedules redundant copies for deletion.
 * - Produces update payloads strictly compliant with `firestore.rules` (whitelisted keys & unchanged `docId`).
 */
export function planCatalogCollectionCleanup(params: {
  docs: RawFirestoreCatalogDoc[];
  collectionType: CatalogCleanupCollectionType;
  nowMs?: number;
}): CatalogCleanupPlan {
  const { docs, collectionType, nowMs = Date.now() } = params;
  const groups = new Map<
    string,
    {
      brandId: string;
      brandLabel: string;
      members: RawFirestoreCatalogDoc[];
    }
  >();

  for (const item of docs) {
    const { brandId, brandLabel } = inferBrandFromDoc(item);
    const clave = inferClaveFromDoc(item);
    const normClave =
      collectionType === 'perfiles'
        ? canonicalizeProfileClaveForDedup(clave)
        : normalizeCatalogSearchText(clave).replace(/\s+/g, '');
    const groupKey = `${brandId}::${normClave || item.docId.toLowerCase()}`;
    const existing = groups.get(groupKey);
    if (existing) {
      existing.members.push(item);
    } else {
      groups.set(groupKey, { brandId, brandLabel, members: [item] });
    }
  }

  const updates: CatalogCleanupUpdateOp[] = [];
  const deletes: string[] = [];
  let duplicadosEliminados = 0;
  let marcasUnificadas = 0;
  let keptCount = 0;

  for (const group of groups.values()) {
    const scored = group.members
      .map((member) => ({
        member,
        score: scoreCatalogDocCompleteness(member, collectionType, group.brandLabel),
        updatedAt: typeof member.data.updatedAt === 'number' ? member.data.updatedAt : 0,
      }))
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.updatedAt - a.updatedAt;
      });

    const winner = scored[0].member;
    const losers = scored.slice(1).map((s) => s.member);
    keptCount += 1;

    // Count duplicate deletions and non-canonical brands unified among losers
    for (const loser of losers) {
      deletes.push(loser.docId);
      duplicadosEliminados += 1;
      const loserRawMarca = getTrimmedStr(loser.data.marca, 120);
      if (loserRawMarca !== group.brandLabel) {
        marcasUnificadas += 1;
      }
    }

    const winnerRawMarca = getTrimmedStr(winner.data.marca, 120);
    const brandChanged = winnerRawMarca !== group.brandLabel;
    if (brandChanged) {
      marcasUnificadas += 1;
    }

    // Backfill any missing useful fields from losers into winner without overwriting winner values
    const backfilledFields: string[] = [];
    const patch: Record<string, unknown> = {};

    const tryBackfillString = (field: string, maxLen: number) => {
      if (getTrimmedStr(winner.data[field], maxLen)) return;
      for (const loser of losers) {
        const val = getTrimmedStr(loser.data[field], maxLen);
        if (val) {
          patch[field] = val;
          backfilledFields.push(field);
          return;
        }
      }
    };

    const tryBackfillNumber = (field: string) => {
      if (getPositiveNum(winner.data[field]) !== null) return;
      for (const loser of losers) {
        const val = getPositiveNum(loser.data[field]);
        if (val !== null) {
          patch[field] = val;
          backfilledFields.push(field);
          return;
        }
      }
    };

    if (!isValidImageUrl(typeof winner.data.imagenDataUrl === 'string' ? winner.data.imagenDataUrl : undefined)) {
      for (const loser of losers) {
        const img = typeof loser.data.imagenDataUrl === 'string' ? loser.data.imagenDataUrl.trim() : '';
        if (isValidImageUrl(img) && img.length <= 260000) {
          patch.imagenDataUrl = img;
          backfilledFields.push('imagenDataUrl');
          break;
        }
      }
    }

    if (collectionType === 'perfiles') {
      tryBackfillString('serie', 120);
      tryBackfillString('linea', 120);
      tryBackfillString('anchoPulg', 40);
      tryBackfillNumber('anchoMm');
      tryBackfillString('altoPulg', 40);
      tryBackfillNumber('altoMm');
    } else {
      tryBackfillString('familia', 80);
      tryBackfillString('presentacion', 120);
      tryBackfillString('acabadosColores', 200);
      tryBackfillString('aplicacion', 240);
    }

    // Preserve/backfill prices from duplicates if winner lacked them
    tryBackfillNumber('precio');
    tryBackfillNumber('precioLista');
    tryBackfillNumber('precioUnitario');
    tryBackfillNumber('margen');
    tryBackfillNumber('margenPct');

    if (brandChanged || backfilledFields.length > 0) {
      const claveVal = inferClaveFromDoc(winner);
      const nombreVal = getTrimmedStr(winner.data.nombre, 200) || `Pieza ${claveVal}`;
      const payload: Record<string, unknown> = {
        docId: winner.docId,
        marca: group.brandLabel.slice(0, 120),
        clave: claveVal.slice(0, 80),
        nombre: nombreVal.slice(0, 200),
        updatedAt: Math.round(nowMs),
        ...patch,
      };

      if (collectionType === 'herrajes') {
        const existingCat = getTrimmedStr(winner.data.categoria, 40);
        payload.categoria = VALID_HERRAJE_CATEGORIAS.has(existingCat) ? existingCat : 'herrajes';
      }

      // Ensure numeric fields remain valid non-negative numbers if already present on winner
      for (const numField of ['precio', 'precioLista', 'precioUnitario', 'margen', 'margenPct']) {
        if (!(numField in payload) && getNonNegNum(winner.data[numField]) !== null) {
          // merge: true preserves existing winner fields untouched
        }
      }

      updates.push({
        docId: winner.docId,
        payload,
        previousMarca: winnerRawMarca,
        nextMarca: group.brandLabel,
        backfilledFields,
      });
    }
  }

  return {
    updates,
    deletes,
    duplicadosEliminados,
    marcasUnificadas,
    totalScanned: docs.length,
    keptCount,
  };
}

export function formatCatalogCleanupSummary(params: {
  duplicadosEliminados: number;
  marcasUnificadas: number;
}): string {
  return `✅ Limpieza lista: ${params.duplicadosEliminados} duplicados eliminados, ${params.marcasUnificadas} marcas unificadas`;
}

/**
 * Computes the real combined profile count shown on the Home "Catálogo Perfiles" card:
 * preloaded profiles (`CATALOGO_PERFILES.length`) plus unique scanned profiles stored in Firestore
 * (`catalogo_global` and `catalogo_perfiles`), deduplicated by normalized brand + canonical clave.
 */
export function computeCombinedCatalogPerfilesCount(params: {
  preloadedCount?: number;
  globalPerfiles?: Array<Pick<CloudCatalogPerfilDoc, 'docId' | 'marca' | 'clave'>>;
  cloudPerfiles?: Array<Pick<CloudCatalogPerfilDoc, 'docId' | 'marca' | 'clave'>>;
}): number {
  const baseCount =
    typeof params.preloadedCount === 'number' && Number.isFinite(params.preloadedCount) && params.preloadedCount >= 0
      ? Math.floor(params.preloadedCount)
      : CATALOGO_PERFILES.length;

  const uniqueScannedKeys = new Set<string>();
  const addDocs = (docs?: Array<Pick<CloudCatalogPerfilDoc, 'docId' | 'marca' | 'clave'>>) => {
    if (!Array.isArray(docs)) return;
    for (const doc of docs) {
      if (!doc) continue;
      const brandId = normalizeCatalogBrand(doc.marca || '').brandId;
      const canonClave = canonicalizeProfileClaveForDedup(doc.clave || '');
      const fallbackDocId = String(doc.docId || '')
        .trim()
        .toLowerCase()
        .replace(/^perfil_/, '');
      const dedupKey = canonClave ? `${brandId}::${canonClave}` : fallbackDocId;
      if (dedupKey) {
        uniqueScannedKeys.add(dedupKey);
      }
    }
  };

  addDocs(params.globalPerfiles);
  addDocs(params.cloudPerfiles);

  return baseCount + uniqueScannedKeys.size;
}

