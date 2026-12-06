import {
  OFFICIAL_BRANDS_2026,
  OFFICIAL_CATALOG_2026,
  OfficialBrandId,
  OfficialCatalogItem,
  OfficialItemTipo,
  OfficialProfileDimensions,
  OfficialSvgArchetype,
} from './officialCatalog2026';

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
export const EXTRUSIONES_CANONICAL_BRAND_LABEL = 'Extrusiones Metálicas (Línea Nacional)';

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
  anchoPulg?: string;
  anchoMm?: number | null;
  altoPulg?: string;
  altoMm?: number | null;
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
  imagenDataUrl?: string;
  sourcePage?: number;
  sourceFile?: string;
  updatedAt?: number;
}

export interface UnifiedCatalogItem extends Omit<OfficialCatalogItem, 'brandId'> {
  brandId: string;
  serie?: string;
  imagenDataUrl?: string;
  isCloud?: boolean;
  cloudDocId?: string;
}

export interface UnifiedBrandTab {
  id: string;
  nombre: string;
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
 * (Clave + Nombre + Serie + Línea + Marca + Subcategoría + Uso).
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

/**
 * Normalizes brand identifiers and display names so variants like
 * `extrusiones-metalicas`, `EXTMET`, and `Extrusiones Metálicas` group under one
 * clean brand: `"Extrusiones Metálicas (Línea Nacional)"`.
 */
export function normalizeCatalogBrand(rawBrand: string): { brandId: string; brandLabel: string } {
  const clean = String(rawBrand || '').trim();
  const norm = normalizeCatalogSearchText(clean).replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();

  if (
    norm === 'extmet' ||
    norm === 'extrusiones metalicas' ||
    norm === 'extrusiones metalicas linea nacional' ||
    norm.includes('extrusiones metalicas') ||
    /\bextmet\b/.test(norm)
  ) {
    return {
      brandId: EXTRUSIONES_CANONICAL_BRAND_ID,
      brandLabel: EXTRUSIONES_CANONICAL_BRAND_LABEL,
    };
  }

  if (norm.includes('indalum') || norm.includes('euroalum')) {
    return { brandId: 'indalum-euroalum', brandLabel: 'Indalum / EuroAlum' };
  }

  if (norm.includes('cuprum') || norm.includes('panorama')) {
    return { brandId: 'panorama-cuprum', brandLabel: 'Panorama / Cuprum' };
  }

  if (norm.includes('perfiletto') || norm.includes('perfileto')) {
    return { brandId: 'perfiletto', brandLabel: 'Perfiletto' };
  }

  if (norm.includes('herralum')) {
    return { brandId: 'herralum', brandLabel: 'Herralum' };
  }

  if (!clean) {
    return { brandId: 'proveedor', brandLabel: 'Proveedor' };
  }

  return {
    brandId: slugifyBrandId(clean),
    brandLabel: clean,
  };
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
  if (n.includes('canal')) return 'moldura';
  if (n.includes('hoja') || n.includes('batiente') || n.includes('puerta')) return 'marco-batiente';
  return 'bolsa';
}

function inferHerrajeArchetypeFromCloud(categoria?: string, nombre?: string): OfficialSvgArchetype {
  const n = normalizeCatalogSearchText(`${categoria || ''} ${nombre || ''}`);
  if (n.includes('carretilla') || n.includes('rodamiento')) return 'carretilla';
  if (n.includes('vinil') || n.includes('felpa') || n.includes('sellador') || n.includes('silicon')) {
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

export function cloudPerfilDocToUnifiedItem(
  doc: CloudCatalogPerfilDoc
): UnifiedCatalogItem | null {
  const clave = String(doc.clave || '').trim();
  const nombre = String(doc.nombre || '').trim();
  if (!clave && !nombre) return null;

  // Exclude misspelled residue brand docs from unified public catalog results
  const rawMarcaNorm = normalizeCatalogSearchText(doc.marca || '');
  if (rawMarcaNorm.includes('extrucciones')) {
    return null;
  }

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
    doc.sourceFile ? `Catálogo: ${doc.sourceFile}` : 'Catálogo importado en la nube',
  ].filter(Boolean);

  return {
    id: `cloud_perfil_${doc.docId}`,
    brandId,
    brandLabel,
    linea,
    serie: serie || undefined,
    subcategoria: serie || 'Perfil de Aluminio',
    clave: clave || doc.docId,
    nombre: nombre || `Perfil ${clave}`,
    uso: usoParts.join(' · '),
    largoUnidad: '6.10 m',
    tipo: 'perfil',
    svgArchetype: inferProfileArchetypeFromName(nombre, serie),
    dimensions,
    imagenDataUrl: isValidImageUrl(doc.imagenDataUrl) ? doc.imagenDataUrl : undefined,
    isCloud: true,
    cloudDocId: doc.docId,
  };
}

export function cloudHerrajeDocToUnifiedItem(
  doc: CloudCatalogHerrajeDoc
): UnifiedCatalogItem | null {
  const clave = String(doc.clave || '').trim();
  const nombre = String(doc.nombre || '').trim();
  if (!clave && !nombre) return null;

  const rawMarcaNorm = normalizeCatalogSearchText(doc.marca || '');
  if (rawMarcaNorm.includes('extrucciones')) {
    return null;
  }

  const { brandId, brandLabel } = normalizeCatalogBrand(doc.marca || '');
  const categoriaLabel = String(doc.categoria || 'herrajes').replace(/_/g, ' ');
  const familiaLabel = String(doc.familia || '').trim();
  const displayLinea =
    familiaLabel || categoriaLabel.charAt(0).toUpperCase() + categoriaLabel.slice(1);
  const usoParts = [
    doc.aplicacion?.trim() || '',
    doc.acabadosColores?.trim() ? `Acabados: ${doc.acabadosColores.trim()}` : '',
  ].filter(Boolean);

  return {
    id: `cloud_herraje_${doc.docId}`,
    brandId,
    brandLabel,
    linea: displayLinea,
    serie: familiaLabel || categoriaLabel,
    subcategoria: familiaLabel || categoriaLabel,
    clave: clave || doc.docId,
    nombre: nombre || `Herraje ${clave}`,
    uso: usoParts.join(' · ') || 'Herraje / Insumo de catálogo en la nube',
    largoUnidad: doc.presentacion?.trim() || 'Pieza',
    tipo: 'herraje',
    svgArchetype: inferHerrajeArchetypeFromCloud(familiaLabel || doc.categoria, nombre),
    imagenDataUrl: isValidImageUrl(doc.imagenDataUrl) ? doc.imagenDataUrl : undefined,
    isCloud: true,
    cloudDocId: doc.docId,
  };
}

function makeDedupKey(brandId: string, clave: string, tipo: OfficialItemTipo): string {
  return `${brandId}::${tipo}::${normalizeCatalogSearchText(clave)}`;
}

/**
 * Unifies the built-in official catalog with Firestore cloud profiles (`catalogo_perfiles`)
 * and hardware (`catalogo_herrajes`). Cloud items enrich matching base items (e.g. adding
 * real cropped images, `serie`, and `linea`) and add all newly imported cloud items directly
 * into the main catalog search without duplicates.
 */
export function buildUnifiedCatalogItems(
  baseItems: OfficialCatalogItem[] = OFFICIAL_CATALOG_2026,
  cloudPerfiles: CloudCatalogPerfilDoc[] = [],
  cloudHerrajes: CloudCatalogHerrajeDoc[] = []
): UnifiedCatalogItem[] {
  const map = new Map<string, UnifiedCatalogItem>();
  const order: string[] = [];

  for (const base of baseItems) {
    const normalizedBrand = normalizeCatalogBrand(base.brandId || base.brandLabel);
    const key = makeDedupKey(normalizedBrand.brandId, base.clave, base.tipo);
    const unified: UnifiedCatalogItem = {
      ...base,
      brandId: normalizedBrand.brandId,
      brandLabel: normalizedBrand.brandLabel,
      serie: base.subcategoria || base.linea,
      isCloud: false,
    };
    if (!map.has(key)) {
      order.push(key);
    }
    map.set(key, unified);
  }

  for (const cp of cloudPerfiles) {
    const converted = cloudPerfilDocToUnifiedItem(cp);
    if (!converted) continue;
    const key = makeDedupKey(converted.brandId, converted.clave, 'perfil');
    const existing = map.get(key);
    if (existing) {
      map.set(key, {
        ...existing,
        nombre: converted.nombre || existing.nombre,
        linea: cp.linea?.trim() ? cp.linea.trim() : existing.linea,
        serie: converted.serie || existing.serie,
        imagenDataUrl: converted.imagenDataUrl || existing.imagenDataUrl,
        dimensions: existing.dimensions || converted.dimensions,
        isCloud: true,
        cloudDocId: converted.cloudDocId,
      });
    } else {
      order.push(key);
      map.set(key, converted);
    }
  }

  for (const ch of cloudHerrajes) {
    const converted = cloudHerrajeDocToUnifiedItem(ch);
    if (!converted) continue;
    const key = makeDedupKey(converted.brandId, converted.clave, 'herraje');
    const existing = map.get(key);
    if (existing) {
      map.set(key, {
        ...existing,
        nombre: converted.nombre || existing.nombre,
        imagenDataUrl: converted.imagenDataUrl || existing.imagenDataUrl,
        isCloud: true,
        cloudDocId: converted.cloudDocId,
      });
    } else {
      order.push(key);
      map.set(key, converted);
    }
  }

  return order.map((k) => map.get(k)!).filter(Boolean);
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
  const normLineaFilter = linea && linea !== 'all' ? normalizeCatalogSearchText(linea) : '';

  return items.filter((it) => {
    if (brandId !== 'all' && it.brandId !== brandId) return false;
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
        [it.clave, it.nombre, it.serie, it.linea, it.brandLabel, it.subcategoria, it.uso],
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
  const unifiedBase = buildUnifiedCatalogItems(OFFICIAL_CATALOG_2026, [], []);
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
