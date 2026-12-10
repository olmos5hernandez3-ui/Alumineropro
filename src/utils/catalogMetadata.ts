import type { PerfilCatalogoId } from './alumineroLogic';

export type OfficialBrandId =
  | 'panorama-cuprum'
  | 'perfiletto'
  | 'indalum-euroalum'
  | 'extrusiones-metalicas'
  | 'herralum';

export type OfficialItemTipo = 'perfil' | 'herraje' | 'cancel';

export type OfficialSvgArchetype =
  | 'bolsa'
  | 'bolsa-lisa'
  | 'bolsa-corta'
  | 'escalonado'
  | 'tapa'
  | 'tapa-lisa'
  | 'junquillo'
  | 'esquinero'
  | 'union'
  | 'riel'
  | 'cabezal'
  | 'jamba'
  | 'cerco'
  | 'traslape'
  | 'zoclo'
  | 'zoclo-herculite'
  | 'hoja-euro'
  | 'marco-batiente'
  | 'louver'
  | 'celosia'
  | 'fachada'
  | 'fachada-macho'
  | 'fachada-hembra'
  | 'bano'
  | 'mosquitero'
  | 'goteron'
  | 'portavidrio'
  | 'angulo'
  | 'solera'
  | 'tee'
  | 'duela'
  | 'moldura'
  | 'tubo-redondo'
  | 'tubo-cuadrado'
  | 'tubo-rectangular'
  | 'pasamanos-oval'
  | 'carretilla'
  | 'chapa'
  | 'cierre-embutido'
  | 'escuadra'
  | 'vinil'
  | 'bisagra'
  | 'manilla'
  | 'cancel-bano';

export interface OfficialProfileDimensions {
  anchoIn?: string;
  anchoMm?: string;
  altoIn?: string;
  altoMm?: string;
  diametroIn?: string;
  diametroMm?: string;
  notaCota?: string;
}

export function formatOfficialDimensionsLabel(dim?: OfficialProfileDimensions): string | null {
  if (!dim) return null;
  if (dim.diametroIn && dim.diametroMm) {
    return `Ø ${dim.diametroIn} ${dim.diametroMm}`;
  }
  if (dim.anchoIn && dim.anchoMm && dim.altoIn && dim.altoMm) {
    const base = `${dim.anchoIn} ${dim.anchoMm} × ${dim.altoIn} ${dim.altoMm}`;
    return dim.notaCota ? `${base} (${dim.notaCota})` : base;
  }
  return null;
}

export interface OfficialCatalogItem {
  id: string;
  brandId: OfficialBrandId;
  brandLabel: string;
  linea: string;
  subcategoria: string;
  clave: string;
  nombre: string;
  tipo: OfficialItemTipo;
  largoUnidad: string;
  uso: string;
  svgArchetype: OfficialSvgArchetype;
  dimensions?: OfficialProfileDimensions;
  notasTaller?: string;
}

export interface OfficialBrandMeta {
  id: OfficialBrandId;
  nombre: string;
  subtitulo: string;
  accentClass: string;
}

export type CatalogMainCategoryId =
  | 'perfiles'
  | 'herrajes'
  | 'selladores_viniles_mallas'
  | 'vidrios_bano';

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

export const DEFAULT_CATALOG_VIGENCIA_LABEL =
  'Catálogos Oficiales Vigentes 2026 • Próxima Actualización Anual: 2027';

export const EXTRUSIONES_CANONICAL_BRAND_ID = 'extrusiones-metalicas';
export const EXTRUSIONES_CANONICAL_BRAND_LABEL = 'Extrusiones Metálicas';

export const OFFICIAL_BRANDS_2026: OfficialBrandMeta[] = [
  {
    id: 'panorama-cuprum',
    nombre: 'Panorama / Cuprum',
    subtitulo: 'Línea Nacional y Arquitectónica (Fijos, Corredizas, Serie 1400, Baño, Louvers, Fachada)',
    accentClass: 'from-blue-600 to-indigo-700',
  },
  {
    id: 'perfiletto',
    nombre: 'Perfiletto',
    subtitulo: 'Perfiletto Aluminum — U-Light/C-Light, 2", 3" y Series Europeas S-35 a S-100',
    accentClass: 'from-sky-600 to-blue-700',
  },
  {
    id: 'indalum-euroalum',
    nombre: 'Indalum / EuroAlum',
    subtitulo: 'Línea Tradicional, Industrial, EuroAlum 2500–4500 y Herrajes Oficiales A-2501 a A-5091',
    accentClass: 'from-emerald-600 to-teal-700',
  },
  {
    id: 'extrusiones-metalicas',
    nombre: 'Extrusiones Metálicas',
    subtitulo:
      'Línea Nacional completa (Bolsa 1 1/2" a 3", Corredizas 1 3/8" a 3", Baños, Puerta, Sifón, Ángulos, Duelas, Tubos, Fachada y Unitizada 350) + Línea Española',
    accentClass: 'from-amber-600 to-orange-700',
  },
  {
    id: 'herralum',
    nombre: 'Herralum 2026',
    subtitulo: 'Catálogo Oficial 2026 — Carretillas, Chapas, Cierres, Escuadras Monticelli, Viniles y Canceles',
    accentClass: 'from-slate-700 to-slate-900',
  },
];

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

export function isGenericPrefixedClave(rawClave: string): boolean {
  const clean = String(rawClave || '').trim();
  if (!clean) return false;
  return /^(?:alumer|alm|extmet|panorama[-\s]*cuprum|cuprum|indalum|perfiletto)(?:[-\s:]+)(?=\d)/i.test(
    clean
  );
}

export function canonicalizeProfileClaveForDedup(rawClave: string): string {
  const norm = normalizeCatalogSearchText(rawClave);
  if (!norm) return '';
  const stripped = norm.replace(
    /^(?:alumer|alm|extmet|panorama[-\s]*cuprum|cuprum|indalum|perfiletto)(?:[-\s:]+)(?=\d)/i,
    ''
  );
  return stripped.replace(/\s+/g, '');
}
