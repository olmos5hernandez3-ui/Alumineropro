import type { PerfilCatalogoId } from './alumineroLogic';
import { normalizeCatalogSearchText } from './catalogFilterHelpers';

export type SlidingBrandProfileKey = 'extrusiones-metalicas' | 'cuprum-alumer';

export interface SlidingProfileEntry {
  codigo: string;
  nombre: string;
  perfilId: PerfilCatalogoId;
}

export interface SlidingBrandProfileSet {
  brandKey: SlidingBrandProfileKey;
  brandLabel: string;
  serie: '2' | '3';
  conMosquitero: boolean;
  isExplicitBrand: boolean;
  marco: {
    superior: SlidingProfileEntry;
    lateral: SlidingProfileEntry;
    riel: SlidingProfileEntry;
  };
  hoja: {
    cabezal: SlidingProfileEntry;
    zoclo: SlidingProfileEntry;
    cerco: SlidingProfileEntry;
    traslape: SlidingProfileEntry;
    /** True when the brand uses a single unified profile for top & bottom leaf rails (e.g. Extrusiones 2" 11044 Zoclo Cabezal). */
    zocloCabezalUnificado: boolean;
  };
}

/**
 * Classifies a selected brand string into the concrete sliding-window extrusion family.
 * - `Extrusiones Metálicas` / `extrusiones-metalicas` / `EXTMET` -> `'extrusiones-metalicas'`
 * - `Cuprum` / `Panorama` / `Alumer` / default universal -> `'cuprum-alumer'`
 */
export function resolveSlidingBrandKey(brandId?: string | null): {
  brandKey: SlidingBrandProfileKey;
  brandLabel: string;
  isExplicitBrand: boolean;
} {
  const clean = String(brandId || '').trim();
  const norm = normalizeCatalogSearchText(clean).replace(/[-_]+/g, ' ').trim();

  if (
    !norm ||
    norm === 'all' ||
    norm === 'todas' ||
    norm === 'todos' ||
    norm.includes('universal') ||
    norm.includes('generico')
  ) {
    return {
      brandKey: 'cuprum-alumer',
      brandLabel: 'Cuprum / Alumer',
      isExplicitBrand: false,
    };
  }

  if (
    norm.includes('cuprum') ||
    norm.includes('panorama') ||
    /\balumer\b/.test(norm)
  ) {
    return {
      brandKey: 'cuprum-alumer',
      brandLabel: 'Cuprum / Alumer',
      isExplicitBrand: true,
    };
  }

  if (
    norm.includes('extrusiones') ||
    norm.includes('extrucciones') ||
    /\bextmet\b/.test(norm)
  ) {
    return {
      brandKey: 'extrusiones-metalicas',
      brandLabel: 'Extrusiones Metálicas',
      isExplicitBrand: true,
    };
  }

  return {
    brandKey: 'cuprum-alumer',
    brandLabel: clean,
    isExplicitBrand: true,
  };
}

/**
 * Returns the real manufacturer profile codes and names for sliding windows (Corrediza Serie 2" and Serie 3")
 * without modifying any cut tolerances or formulas.
 *
 * - Extrusiones Metálicas — Corrediza Serie 2":
 *   Marco: 7518 (Chambrana) + 9953 (Riel)
 *   Hojas: 11044 (Zoclo Cabezal), 8320 (Cerco Ventana), 9954 (Traslape Ventana)
 *
 * - Extrusiones Metálicas — Corrediza Serie 3":
 *   Marco: 7826 (Chambrana) + 9957 (Riel) [o 7862 (Chambrana con Mosquitero) + 9272 (Riel con Mosquitero)]
 *   Hojas: 7836 (Cabezal), 7835 (Zoclo Ventana), 7843 (Cerco Ventana), 7844 (Traslape Ventana)
 *
 * - Cuprum / Alumer — Corrediza 3":
 *   Marco: 7825 (Jamba) + 9957 (Riel)
 *   Hojas: 7836 (Cabezal), 7835 (Zoclo), 7847 (Cerco), 7848 (Traslape)
 */
export function resolveSlidingBrandProfileSet(params: {
  brandId?: string | null;
  serie: '2' | '3' | 'linea-2' | 'linea-3';
  conMosquitero?: boolean;
  zocloReforzado?: boolean;
}): SlidingBrandProfileSet {
  const serie: '2' | '3' =
    params.serie === '2' || params.serie === 'linea-2' ? '2' : '3';
  const conMosquitero = Boolean(params.conMosquitero);
  const zocloReforzado = Boolean(params.zocloReforzado);
  const { brandKey, brandLabel, isExplicitBrand } = resolveSlidingBrandKey(params.brandId);

  if (serie === '2') {
    if (brandKey === 'extrusiones-metalicas') {
      return {
        brandKey,
        brandLabel,
        serie: '2',
        conMosquitero,
        isExplicitBrand,
        marco: {
          superior: { codigo: '7518', nombre: 'Chambrana Superior', perfilId: 'jamba' },
          lateral: { codigo: '7518', nombre: 'Chambrana', perfilId: 'jamba' },
          riel: { codigo: '9953', nombre: 'Riel', perfilId: 'riel' },
        },
        hoja: {
          cabezal: { codigo: '11044', nombre: 'Zoclo Cabezal', perfilId: 'cabecero' },
          zoclo: { codigo: '11044', nombre: 'Zoclo Cabezal', perfilId: 'cabecero' },
          cerco: { codigo: '8320', nombre: 'Cerco Ventana', perfilId: 'cerco' },
          traslape: { codigo: '9954', nombre: 'Traslape Ventana', perfilId: 'traslape' },
          zocloCabezalUnificado: true,
        },
      };
    }

    return {
      brandKey,
      brandLabel,
      serie: '2',
      conMosquitero,
      isExplicitBrand,
      marco: {
        superior: { codigo: '2"', nombre: 'Cabezal de Marco', perfilId: 'cabezal' },
        lateral: { codigo: '2"', nombre: 'Jamba', perfilId: 'jamba' },
        riel: { codigo: '2"', nombre: 'Riel', perfilId: 'riel' },
      },
      hoja: {
        cabezal: { codigo: '2"', nombre: 'Cabezal de Hoja', perfilId: 'cabecero' },
        zoclo: { codigo: '2"', nombre: 'Zoclo Inferior', perfilId: 'zoclo2v' },
        cerco: { codigo: '2"', nombre: 'Cerco', perfilId: 'cerco' },
        traslape: { codigo: '2"', nombre: 'Traslape', perfilId: 'traslape' },
        zocloCabezalUnificado: false,
      },
    };
  }

  // Serie 3"
  if (brandKey === 'extrusiones-metalicas') {
    return {
      brandKey,
      brandLabel,
      serie: '3',
      conMosquitero,
      isExplicitBrand,
      marco: {
        superior: conMosquitero
          ? { codigo: '7862', nombre: 'Chambrana con Mosquitero Superior', perfilId: 'jamba' }
          : { codigo: '7826', nombre: 'Chambrana Superior', perfilId: 'jamba' },
        lateral: conMosquitero
          ? { codigo: '7862', nombre: 'Chambrana con Mosquitero', perfilId: 'jamba' }
          : { codigo: '7826', nombre: 'Chambrana', perfilId: 'jamba' },
        riel: conMosquitero
          ? { codigo: '9272', nombre: 'Riel con Mosquitero', perfilId: 'riel' }
          : { codigo: '9957', nombre: 'Riel', perfilId: 'riel' },
      },
      hoja: {
        cabezal: { codigo: '7836', nombre: 'Cabezal', perfilId: 'cabezal' },
        zoclo: zocloReforzado
          ? { codigo: '7842', nombre: 'Zoclo 2 Venas', perfilId: 'zoclo2v' }
          : { codigo: '7835', nombre: 'Zoclo Ventana', perfilId: 'cabecero' },
        cerco: { codigo: '7843', nombre: 'Cerco Ventana', perfilId: 'cerco' },
        traslape: { codigo: '7844', nombre: 'Traslape Ventana', perfilId: 'traslape' },
        zocloCabezalUnificado: false,
      },
    };
  }

  // Cuprum / Alumer (default for Corrediza 3")
  return {
    brandKey: 'cuprum-alumer',
    brandLabel,
    serie: '3',
    conMosquitero,
    isExplicitBrand,
    marco: {
      superior: { codigo: '7825', nombre: 'Jamba Superior', perfilId: 'jamba' },
      lateral: { codigo: '7825', nombre: 'Jamba', perfilId: 'jamba' },
      riel: { codigo: '9957', nombre: 'Riel', perfilId: 'riel' },
    },
    hoja: {
      cabezal: { codigo: '7836', nombre: 'Cabezal', perfilId: 'cabezal' },
      zoclo: zocloReforzado
        ? { codigo: '7842', nombre: 'Zoclo 2 Venas', perfilId: 'zoclo2v' }
        : { codigo: '7835', nombre: 'Zoclo', perfilId: 'cabecero' },
      cerco: { codigo: '7847', nombre: 'Cerco', perfilId: 'cerco' },
      traslape: { codigo: '7848', nombre: 'Traslape', perfilId: 'traslape' },
      zocloCabezalUnificado: false,
    },
  };
}
