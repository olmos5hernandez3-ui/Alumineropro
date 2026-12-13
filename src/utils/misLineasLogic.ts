import { LineaId, PerfilCatalogoItem, PerfilFamilia } from './alumineroLogic';
import { normalizeCatalogSearchText, UnifiedCatalogItem } from './catalogFilterHelpers';
import { ModulacionSerieConfig, ModulacionSerieId } from './modulacionLogic';

export const MIS_LINEAS_STORAGE_KEY = 'alumpro_mis_lineas';
export const MIS_LINEAS_UPDATED_EVENT = 'aluminero:mis-lineas-updated';

export type WorkLineGroupId = 'nacionales' | 'espanolas_europeas' | 'bano_mosquiteros';

export type WorkLineId =
  | 'linea-2'
  | 'linea-3'
  | 'puerta-2'
  | 'puerta-abatible'
  | 'serie-1400'
  | 'serie-3500'
  | 'serie-4600'
  | 'serie-8500'
  | 'serie-10000'
  | 'linea-espanola'
  | 'euroalum-2500'
  | 'euroalum-2800'
  | 'euroalum-3800'
  | 'puerta-europea'
  | 'canceles-bano'
  | 'mosquiteros';

export interface WorkLineGroupMeta {
  id: WorkLineGroupId;
  title: string;
}

export const MIS_LINEAS_GROUPS: WorkLineGroupMeta[] = [
  { id: 'nacionales', title: 'Líneas Nacionales y Puertas' },
  { id: 'espanolas_europeas', title: 'Series Españolas, Europeas y EuroAlum' },
  { id: 'bano_mosquiteros', title: 'Canceles de Baño y Mosquiteros' },
];

export interface WorkLineOption {
  id: WorkLineId;
  label: string;
  shortLabel: string;
  subtitle: string;
  group: WorkLineGroupId;
  lineaIds: LineaId[];
  modulacionSerieIds: ModulacionSerieId[];
  perfilFamilias: PerfilFamilia[];
}

export const MIS_LINEAS_OPTIONS: WorkLineOption[] = [
  {
    id: 'linea-2',
    label: 'Línea 2"',
    shortLabel: 'Línea 2"',
    subtitle: 'Tradicional 50.8 mm · Ventanas corredizas y fijos 2"',
    group: 'nacionales',
    lineaIds: ['2'],
    modulacionSerieIds: ['linea-2', 'u-light', 'c-light'],
    perfilFamilias: ['nacional2'],
  },
  {
    id: 'linea-3',
    label: 'Línea 3"',
    shortLabel: 'Línea 3"',
    subtitle: 'Nacional 76.2 mm · Alumer Corrediza y Fijo 3"',
    group: 'nacionales',
    lineaIds: ['3'],
    modulacionSerieIds: ['linea-3'],
    perfilFamilias: ['corrediza3', 'fijo3'],
  },
  {
    id: 'puerta-2',
    label: 'Puerta Línea 2"',
    shortLabel: 'Puerta 2"',
    subtitle: 'Canal Liso + Batiente Pesada',
    group: 'nacionales',
    lineaIds: ['puerta-2'],
    modulacionSerieIds: ['linea-2'],
    perfilFamilias: ['nacional2', 'batiente'],
  },
  {
    id: 'puerta-abatible',
    label: 'Puerta Batiente (Alumer)',
    shortLabel: 'Puerta Batiente',
    subtitle: 'Cabezal PP 9207 · Cerco 9204 · Zoclo 9187',
    group: 'nacionales',
    lineaIds: ['puerta-abatible'],
    modulacionSerieIds: ['linea-3'],
    perfilFamilias: ['batiente'],
  },
  {
    id: 'serie-1400',
    label: 'Serie 1400',
    shortLabel: 'Serie 1400',
    subtitle: 'Panorama / Cuprum · Española 1400 (fijos, abatibles y puertas)',
    group: 'espanolas_europeas',
    lineaIds: ['1400'],
    modulacionSerieIds: ['serie-1400'],
    perfilFamilias: ['serie1400'],
  },
  {
    id: 'serie-3500',
    label: 'Serie 3500',
    shortLabel: 'Serie 3500',
    subtitle: 'Línea Española / EuroAlum 3500 (batiente y comercial)',
    group: 'espanolas_europeas',
    lineaIds: ['europea'],
    modulacionSerieIds: ['serie-70'],
    perfilFamilias: ['espanola'],
  },
  {
    id: 'serie-4600',
    label: 'Serie 4600 / 6000',
    shortLabel: 'S-4600 / 6000',
    subtitle: 'Serie 4600 Monumental (2 Hojas Corredizas XX) y abatible/oscilobatiente 6000',
    group: 'espanolas_europeas',
    lineaIds: ['europea'],
    modulacionSerieIds: ['serie-4600', 'serie-70', 'serie-80'],
    perfilFamilias: ['espanola'],
  },
  {
    id: 'serie-8500',
    label: 'Serie 8500',
    shortLabel: 'Serie 8500',
    subtitle: 'Línea Española LE 8500 corrediza pesada 45°',
    group: 'espanolas_europeas',
    lineaIds: ['europea'],
    modulacionSerieIds: ['serie-80', 'serie-100'],
    perfilFamilias: ['espanola'],
  },
  {
    id: 'serie-10000',
    label: 'Serie 10000 (Monumental)',
    shortLabel: 'Serie 10000',
    subtitle: 'Línea Española monumental de alta inercia',
    group: 'espanolas_europeas',
    lineaIds: ['europea'],
    modulacionSerieIds: ['serie-100'],
    perfilFamilias: ['espanola'],
  },
  {
    id: 'linea-espanola',
    label: 'Línea Española / Europea',
    shortLabel: 'Española / Eur.',
    subtitle: 'Perimetral corte 45° · Series S-4600, S-35, S-50, S-70 y S-80',
    group: 'espanolas_europeas',
    lineaIds: ['europea', 'puerta-europea'],
    modulacionSerieIds: ['serie-4600', 'serie-70', 'serie-80', 'serie-100'],
    perfilFamilias: ['espanola'],
  },
  {
    id: 'euroalum-2500',
    label: 'EuroAlum 2500',
    shortLabel: 'EuroAlum 2500',
    subtitle: 'Indalum · Corrediza y batiente corte 45°',
    group: 'espanolas_europeas',
    lineaIds: ['euroalum-2500'],
    modulacionSerieIds: ['serie-70'],
    perfilFamilias: ['espanola'],
  },
  {
    id: 'euroalum-2800',
    label: 'EuroAlum 2800',
    shortLabel: 'EuroAlum 2800',
    subtitle: 'Indalum · Corrediza corte 90°',
    group: 'espanolas_europeas',
    lineaIds: ['euroalum-2800'],
    modulacionSerieIds: ['serie-70'],
    perfilFamilias: ['espanola'],
  },
  {
    id: 'euroalum-3800',
    label: 'EuroAlum 3800 / 4000 / 4500',
    shortLabel: 'EuroAlum 3800+',
    subtitle: 'Indalum · Series 3800, 3900, 4000 y 4500',
    group: 'espanolas_europeas',
    lineaIds: ['euroalum-3800'],
    modulacionSerieIds: ['serie-80', 'serie-100'],
    perfilFamilias: ['espanola'],
  },
  {
    id: 'puerta-europea',
    label: 'Puerta Línea Europea',
    shortLabel: 'Puerta Europea',
    subtitle: 'Perimetral 45° · Escuadras y cerradura multipunto',
    group: 'espanolas_europeas',
    lineaIds: ['puerta-europea'],
    modulacionSerieIds: ['serie-70', 'serie-80'],
    perfilFamilias: ['espanola', 'batiente'],
  },
  {
    id: 'canceles-bano',
    label: 'Canceles de Baño',
    shortLabel: 'Canceles Baño',
    subtitle: 'Alumer / Herralum · Sistemas corredizos y cristal templado',
    group: 'bano_mosquiteros',
    lineaIds: ['cancel-bano'],
    modulacionSerieIds: [],
    perfilFamilias: ['cancel', 'herralum'],
  },
  {
    id: 'mosquiteros',
    label: 'Mosquiteros',
    shortLabel: 'Mosquiteros',
    subtitle: 'Fijo, corredizo y abatible con tela y cola de rata',
    group: 'bano_mosquiteros',
    lineaIds: ['mosq-fijo', 'mosq-corredizo', 'mosq-abatible'],
    modulacionSerieIds: [],
    perfilFamilias: ['mosquitero'],
  },
];

const VALID_WORK_LINE_IDS = new Set<string>(MIS_LINEAS_OPTIONS.map((o) => o.id));
const WORK_LINE_MAP = new Map<WorkLineId, WorkLineOption>(
  MIS_LINEAS_OPTIONS.map((o) => [o.id, o])
);

export function sanitizeMisLineas(raw: unknown): WorkLineId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<WorkLineId>();
  const out: WorkLineId[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!VALID_WORK_LINE_IDS.has(trimmed)) continue;
    const id = trimmed as WorkLineId;
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function loadMisLineas(
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): WorkLineId[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(MIS_LINEAS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeMisLineas(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveMisLineas(
  ids: WorkLineId[],
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null = typeof localStorage !== 'undefined'
    ? localStorage
    : null
): WorkLineId[] {
  const clean = sanitizeMisLineas(ids);
  if (storage) {
    try {
      storage.setItem(MIS_LINEAS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(MIS_LINEAS_UPDATED_EVENT, { detail: clean }));
    } catch {
      // ignore event dispatch errors in restricted envs
    }
  }
  return clean;
}

export function getWorkLineLabel(id: WorkLineId): string {
  return WORK_LINE_MAP.get(id)?.label || id;
}

export function getWorkLineShortLabels(selected: WorkLineId[]): string[] {
  return sanitizeMisLineas(selected).map((id) => WORK_LINE_MAP.get(id)?.shortLabel || id);
}

export function getMatchedLineaIds(selected: WorkLineId[]): Set<LineaId> {
  const set = new Set<LineaId>();
  for (const id of sanitizeMisLineas(selected)) {
    const opt = WORK_LINE_MAP.get(id);
    if (!opt) continue;
    for (const lid of opt.lineaIds) {
      set.add(lid);
    }
  }
  return set;
}

export function getMatchedModulacionSerieIds(selected: WorkLineId[]): Set<ModulacionSerieId> {
  const set = new Set<ModulacionSerieId>();
  for (const id of sanitizeMisLineas(selected)) {
    const opt = WORK_LINE_MAP.get(id);
    if (!opt) continue;
    for (const sid of opt.modulacionSerieIds) {
      set.add(sid);
    }
  }
  return set;
}

export interface FilteredLinesResult<T> {
  items: T[];
  matchedCount: number;
  hiddenCount: number;
  isFiltered: boolean;
  fellBackToAll: boolean;
}

/**
 * Filters or prioritizes a list of `LineaConfig`-like objects according to the user's
 * checked "Mis Líneas de Trabajo".
 * - If `selected` is empty: returns all items untouched.
 * - If `showAll` is true: returns all items, sorting user's selected lines FIRST.
 * - If `showAll` is false: returns ONLY matching lines; if a category has 0 matches
 *   (e.g., user only checked window lines and opens Doors), falls back to all items
 *   with `fellBackToAll: true` so the selector is never empty.
 */
export function filterAndSortLineas<T extends { id: LineaId }>(
  lineas: T[],
  selected: WorkLineId[],
  showAll: boolean
): FilteredLinesResult<T> {
  const cleanSelected = sanitizeMisLineas(selected);
  if (cleanSelected.length === 0) {
    return {
      items: lineas,
      matchedCount: lineas.length,
      hiddenCount: 0,
      isFiltered: false,
      fellBackToAll: false,
    };
  }

  const matchedIds = getMatchedLineaIds(cleanSelected);
  const matching: T[] = [];
  const rest: T[] = [];
  for (const item of lineas) {
    if (matchedIds.has(item.id)) matching.push(item);
    else rest.push(item);
  }

  if (matching.length === 0) {
    return {
      items: lineas,
      matchedCount: 0,
      hiddenCount: 0,
      isFiltered: false,
      fellBackToAll: true,
    };
  }

  if (showAll) {
    return {
      items: [...matching, ...rest],
      matchedCount: matching.length,
      hiddenCount: 0,
      isFiltered: false,
      fellBackToAll: false,
    };
  }

  return {
    items: matching,
    matchedCount: matching.length,
    hiddenCount: rest.length,
    isFiltered: true,
    fellBackToAll: false,
  };
}

export function filterAndSortLineaIds(
  lineaIds: LineaId[],
  selected: WorkLineId[],
  showAll: boolean
): FilteredLinesResult<LineaId> {
  const wrapped = lineaIds.map((id) => ({ id }));
  const res = filterAndSortLineas(wrapped, selected, showAll);
  return {
    ...res,
    items: res.items.map((x) => x.id),
  };
}

export function filterAndSortModulacionSeries(
  series: ModulacionSerieConfig[],
  selected: WorkLineId[],
  showAll: boolean
): FilteredLinesResult<ModulacionSerieConfig> {
  const cleanSelected = sanitizeMisLineas(selected);
  if (cleanSelected.length === 0) {
    return {
      items: series,
      matchedCount: series.length,
      hiddenCount: 0,
      isFiltered: false,
      fellBackToAll: false,
    };
  }

  const matchedIds = getMatchedModulacionSerieIds(cleanSelected);
  const matching: ModulacionSerieConfig[] = [];
  const rest: ModulacionSerieConfig[] = [];
  for (const s of series) {
    if (matchedIds.has(s.id)) matching.push(s);
    else rest.push(s);
  }

  if (matching.length === 0) {
    return {
      items: series,
      matchedCount: 0,
      hiddenCount: 0,
      isFiltered: false,
      fellBackToAll: true,
    };
  }

  if (showAll) {
    return {
      items: [...matching, ...rest],
      matchedCount: matching.length,
      hiddenCount: 0,
      isFiltered: false,
      fellBackToAll: false,
    };
  }

  return {
    items: matching,
    matchedCount: matching.length,
    hiddenCount: rest.length,
    isFiltered: true,
    fellBackToAll: false,
  };
}

export function perfilCatalogoMatchesMisLineas(
  perfil: PerfilCatalogoItem,
  selected: WorkLineId[]
): boolean {
  const cleanSelected = sanitizeMisLineas(selected);
  if (cleanSelected.length === 0) return true;

  const matchedFamilias = new Set<PerfilFamilia>();
  for (const id of cleanSelected) {
    const opt = WORK_LINE_MAP.get(id);
    if (!opt) continue;
    for (const fam of opt.perfilFamilias) {
      matchedFamilias.add(fam);
    }
  }

  if (matchedFamilias.has(perfil.familia)) return true;

  // Perfileto profiles span 3", 1400, europea, and cancel-bano
  if (perfil.familia === 'perfileto') {
    const hay = normalizeCatalogSearchText(
      `${perfil.id} ${perfil.nombre} ${perfil.sistemaCatalogo || ''} ${perfil.uso}`
    );
    if (cleanSelected.includes('linea-3') && (/\b3\b/.test(hay) || hay.includes('serie 3'))) {
      return true;
    }
    if (cleanSelected.includes('serie-1400') && hay.includes('1400')) {
      return true;
    }
    if (
      (cleanSelected.includes('linea-espanola') ||
        cleanSelected.includes('serie-3500') ||
        cleanSelected.includes('serie-4600') ||
        cleanSelected.includes('serie-8500') ||
        cleanSelected.includes('serie-10000')) &&
      (hay.includes('euro') || hay.includes('70') || hay.includes('espanola'))
    ) {
      return true;
    }
    if (cleanSelected.includes('canceles-bano') && (hay.includes('cancel') || hay.includes('bano'))) {
      return true;
    }
  }

  return false;
}

export function filterAndSortPerfilesCatalogo(
  perfiles: PerfilCatalogoItem[],
  selected: WorkLineId[],
  showAll: boolean
): FilteredLinesResult<PerfilCatalogoItem> {
  const cleanSelected = sanitizeMisLineas(selected);
  if (cleanSelected.length === 0) {
    return {
      items: perfiles,
      matchedCount: perfiles.length,
      hiddenCount: 0,
      isFiltered: false,
      fellBackToAll: false,
    };
  }

  const matching: PerfilCatalogoItem[] = [];
  const rest: PerfilCatalogoItem[] = [];
  for (const p of perfiles) {
    if (perfilCatalogoMatchesMisLineas(p, cleanSelected)) matching.push(p);
    else rest.push(p);
  }

  if (matching.length === 0) {
    return {
      items: perfiles,
      matchedCount: 0,
      hiddenCount: 0,
      isFiltered: false,
      fellBackToAll: true,
    };
  }

  if (showAll) {
    return {
      items: [...matching, ...rest],
      matchedCount: matching.length,
      hiddenCount: 0,
      isFiltered: false,
      fellBackToAll: false,
    };
  }

  return {
    items: matching,
    matchedCount: matching.length,
    hiddenCount: rest.length,
    isFiltered: true,
    fellBackToAll: false,
  };
}

function matchesSingleWorkLineCatalogText(
  id: WorkLineId,
  seriesHay: string,
  ownSeriesHay: string,
  fullHay: string,
  rawHeader: string,
  item: UnifiedCatalogItem
): boolean {
  const isOtherSpecialSeries =
    ownSeriesHay.includes('euroalum') ||
    ownSeriesHay.includes('europea') ||
    ownSeriesHay.includes('espanola') ||
    ownSeriesHay.includes('1400') ||
    ownSeriesHay.includes('2500') ||
    ownSeriesHay.includes('2800') ||
    ownSeriesHay.includes('3500') ||
    ownSeriesHay.includes('3800') ||
    ownSeriesHay.includes('3900') ||
    ownSeriesHay.includes('4000') ||
    ownSeriesHay.includes('4500') ||
    ownSeriesHay.includes('4600') ||
    ownSeriesHay.includes('6000') ||
    ownSeriesHay.includes('8500') ||
    ownSeriesHay.includes('10000') ||
    seriesHay.includes('mosquiter') ||
    seriesHay.includes('bano');

  switch (id) {
    case 'linea-2':
      if (isOtherSpecialSeries || seriesHay.includes('puerta') || seriesHay.includes('duela')) {
        return false;
      }
      return (
        seriesHay.includes('linea 2') ||
        seriesHay.includes('serie 2') ||
        seriesHay.includes('nacional 2') ||
        seriesHay.includes('corrediza 2') ||
        seriesHay.includes('fijo 2') ||
        seriesHay.includes('bolsa 2') ||
        seriesHay.includes('1 1 2') ||
        seriesHay.includes('1 3 4') ||
        seriesHay.includes('u light') ||
        seriesHay.includes('c light') ||
        /(?:^|[^\d/])2\s*(?:["”]|pulg)/i.test(rawHeader)
      );
    case 'linea-3':
      if (isOtherSpecialSeries || seriesHay.includes('puerta') || seriesHay.includes('duela')) {
        return false;
      }
      return (
        seriesHay.includes('linea 3') ||
        seriesHay.includes('serie 3') ||
        seriesHay.includes('nacional 3') ||
        seriesHay.includes('corrediza 3') ||
        seriesHay.includes('fijo 3') ||
        seriesHay.includes('bolsa 3') ||
        seriesHay.includes('alumer 3') ||
        /(?:^|[^\d/])3\s*(?:["”]|pulg)/i.test(rawHeader)
      );
    case 'puerta-2':
      return (
        (seriesHay.includes('puerta') &&
          (seriesHay.includes('linea 2') ||
            seriesHay.includes('serie 2') ||
            seriesHay.includes('canal liso') ||
            /(?:^|[^\d/])2\s*(?:["”]|pulg)/i.test(rawHeader))) ||
        seriesHay.includes('duela')
      );
    case 'puerta-abatible':
      return (
        (seriesHay.includes('puerta') &&
          !ownSeriesHay.includes('1400') &&
          !ownSeriesHay.includes('3500') &&
          !ownSeriesHay.includes('3800') &&
          !ownSeriesHay.includes('4000') &&
          !ownSeriesHay.includes('4600') &&
          !ownSeriesHay.includes('6000') &&
          !ownSeriesHay.includes('europea')) ||
        seriesHay.includes('batiente') ||
        seriesHay.includes('duela') ||
        seriesHay.includes('9207') ||
        seriesHay.includes('9204')
      );
    case 'serie-1400':
      return (
        ownSeriesHay.includes('1400') &&
        !ownSeriesHay.includes('3500') &&
        !ownSeriesHay.includes('4600') &&
        !ownSeriesHay.includes('6000') &&
        !ownSeriesHay.includes('8500') &&
        !ownSeriesHay.includes('10000')
      );
    case 'serie-3500':
      return ownSeriesHay.includes('3500') || fullHay.includes('serie 3500');
    case 'serie-4600':
      return ownSeriesHay.includes('4600') || ownSeriesHay.includes('6000');
    case 'serie-8500':
      return ownSeriesHay.includes('8500');
    case 'serie-10000':
      return ownSeriesHay.includes('10000') || ownSeriesHay.includes('monumental');
    case 'linea-espanola':
      return (
        ownSeriesHay.includes('espanola') ||
        ownSeriesHay.includes('europea') ||
        ownSeriesHay.includes('s 35') ||
        ownSeriesHay.includes('serie 35') ||
        ownSeriesHay.includes('s 50') ||
        ownSeriesHay.includes('serie 50') ||
        ownSeriesHay.includes('s 70') ||
        ownSeriesHay.includes('serie 70') ||
        ownSeriesHay.includes('s 80') ||
        ownSeriesHay.includes('serie 80') ||
        ownSeriesHay.includes('3500') ||
        ownSeriesHay.includes('4600') ||
        ownSeriesHay.includes('6000') ||
        ownSeriesHay.includes('8500') ||
        ownSeriesHay.includes('10000')
      );
    case 'euroalum-2500':
      return ownSeriesHay.includes('2500') || (ownSeriesHay.includes('euroalum') && ownSeriesHay.includes('general'));
    case 'euroalum-2800':
      return ownSeriesHay.includes('2800') || (ownSeriesHay.includes('euroalum') && ownSeriesHay.includes('general'));
    case 'euroalum-3800':
      return (
        ownSeriesHay.includes('3800') ||
        ownSeriesHay.includes('3900') ||
        ownSeriesHay.includes('4000') ||
        ownSeriesHay.includes('4500') ||
        (ownSeriesHay.includes('euroalum') && ownSeriesHay.includes('general'))
      );
    case 'puerta-europea':
      return (
        (seriesHay.includes('puerta') &&
          (ownSeriesHay.includes('europea') ||
            ownSeriesHay.includes('espanola') ||
            ownSeriesHay.includes('euroalum') ||
            ownSeriesHay.includes('6000') ||
            ownSeriesHay.includes('3800') ||
            ownSeriesHay.includes('4000') ||
            ownSeriesHay.includes('4600'))) ||
        fullHay.includes('multipunto')
      );
    case 'canceles-bano':
      return (
        item.tipo === 'cancel' ||
        seriesHay.includes('bano') ||
        seriesHay.includes('regadera') ||
        seriesHay.includes('bacalar') ||
        seriesHay.includes('cozumel') ||
        seriesHay.includes('mexicali') ||
        seriesHay.includes('rio bravo') ||
        (item.mainCategory === 'vidrios_bano' &&
          (seriesHay.includes('cancel') || seriesHay.includes('templado')))
      );
    case 'mosquiteros':
      return (
        seriesHay.includes('mosquitero') ||
        seriesHay.includes('mosquitera') ||
        seriesHay.includes('malla') ||
        seriesHay.includes('pet screen') ||
        seriesHay.includes('cola de rata')
      );
    default:
      return false;
  }
}

function isSpecificLineTaggedItem(item: UnifiedCatalogItem, hay: string): boolean {
  if (item.mainCategory === 'perfiles') return true;
  if (item.tipo === 'cancel') return true;
  if (
    hay.includes('1400') ||
    hay.includes('2500') ||
    hay.includes('2800') ||
    hay.includes('3500') ||
    hay.includes('3800') ||
    hay.includes('3900') ||
    hay.includes('4000') ||
    hay.includes('4500') ||
    hay.includes('4600') ||
    hay.includes('6000') ||
    hay.includes('8500') ||
    hay.includes('10000') ||
    hay.includes('euroalum') ||
    hay.includes('europea') ||
    hay.includes('espanola') ||
    hay.includes('linea 2') ||
    hay.includes('linea 3') ||
    hay.includes('serie 2') ||
    hay.includes('serie 3') ||
    hay.includes('bano') ||
    hay.includes('cancel') ||
    hay.includes('mosquiter')
  ) {
    return true;
  }
  return false;
}

/**
 * Checks whether a unified catalog item matches the user's selected work lines.
 * - For aluminum profiles (`mainCategory === 'perfiles'`) and line-specific hardware/canceles:
 *   strictly matches against the selected lines.
 * - For universal workshop consumables (silicones, acrylic sealants, generic screws/vinyls,
 *   flat float glass sheets): keeps them visible so non-profile tabs stay useful.
 */
export function catalogItemMatchesMisLineas(
  item: UnifiedCatalogItem,
  selected: WorkLineId[]
): boolean {
  const cleanSelected = sanitizeMisLineas(selected);
  if (cleanSelected.length === 0) return true;

  const rawOwn = `${item.linea} ${item.serie || ''} ${item.nombre} ${item.clave}`;
  const rawHeader = `${rawOwn} ${item.subfamilia} ${item.subcategoria}`;
  const ownSeriesHay = normalizeCatalogSearchText(rawOwn);
  const seriesHay = normalizeCatalogSearchText(rawHeader);
  const fullHay = normalizeCatalogSearchText(`${rawHeader} ${item.uso}`);

  for (const id of cleanSelected) {
    if (matchesSingleWorkLineCatalogText(id, seriesHay, ownSeriesHay, fullHay, rawOwn, item)) {
      return true;
    }
  }

  // Keep universal consumables/glass that aren't tied to any specific excluded line
  if (item.mainCategory !== 'perfiles' && !isSpecificLineTaggedItem(item, fullHay)) {
    return true;
  }

  return false;
}

export function filterAndSortUnifiedCatalog(
  items: UnifiedCatalogItem[],
  selected: WorkLineId[],
  showAll: boolean
): FilteredLinesResult<UnifiedCatalogItem> {
  const cleanSelected = sanitizeMisLineas(selected);
  if (cleanSelected.length === 0) {
    return {
      items,
      matchedCount: items.length,
      hiddenCount: 0,
      isFiltered: false,
      fellBackToAll: false,
    };
  }

  const matching: UnifiedCatalogItem[] = [];
  const rest: UnifiedCatalogItem[] = [];
  for (const item of items) {
    if (catalogItemMatchesMisLineas(item, cleanSelected)) {
      matching.push(item);
    } else {
      rest.push(item);
    }
  }

  if (showAll) {
    return {
      items: [...matching, ...rest],
      matchedCount: matching.length,
      hiddenCount: 0,
      isFiltered: false,
      fellBackToAll: false,
    };
  }

  return {
    items: matching,
    matchedCount: matching.length,
    hiddenCount: rest.length,
    isFiltered: true,
    fellBackToAll: false,
  };
}
