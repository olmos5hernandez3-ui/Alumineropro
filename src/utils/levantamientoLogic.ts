import {
  AperturaVentanaId,
  CategoriaTrabajo,
  ColorId,
  ConfiguracionHojasCorrediza,
  getDefaultRellenoFromVidrio,
  LINEAS_CONFIG,
  LineaId,
  PanelRellenoSelection,
  VidrioId,
} from './alumineroLogic';
import { ModulacionCategoria, ModulacionModeloId, ModulacionSerieId } from './modulacionLogic';

export const LEV_KEYS = {
  draft: 'aluminero_levantamiento_borrador_v1',
  saved: 'aluminero_levantamientos_v1',
  activo: 'aluminero_lev_activo_v1',
  hoja: 'aluminero_hoja_v1',
} as const;

export const LEV_TIPOS = [
  'Ventana Corrediza',
  'Ventana Fija',
  'Ventana Abatible / Proyección',
  'Mosquitero abatible',
  'Puerta',
  'Cancel / Otro',
] as const;

export const LEV_LINEA_PERFIL_OPTS = [
  { id: 'linea-3', label: 'Línea 3"' },
  { id: 'linea-2', label: 'Línea 2"' },
  { id: 'serie-1400', label: 'Española S-1400' },
  { id: 'europea', label: 'Línea Europea' },
  { id: 'batiente-alumer', label: 'Batiente Alumer' },
  { id: 'cancel-mosq', label: 'Cancel / Mosq.' },
  { id: 'otra', label: 'Otra' },
] as const;

export const LEV_COLOR_ALUMINIO_OPTS = [
  { id: 'natural', label: 'Natural (Anodizado)', hex: '#C0C5CE' },
  { id: 'blanco', label: 'Blanco', hex: '#F8FAFC' },
  { id: 'negro', label: 'Negro', hex: '#1E293B' },
  { id: 'bronce', label: 'Bronce / Champagne', hex: '#8C6D46' },
  { id: 'madera', label: 'Madera / Sublimado', hex: '#7C4A27' },
  { id: 'otro', label: 'Otro', hex: null },
] as const;

export const LEV_COLOR_VIDRIO_OPTS = [
  { id: 'claro', label: 'Claro (Transparente)', hex: '#E0F2FE' },
  { id: 'tintex', label: 'Tintex (Verde)', hex: '#34D399' },
  { id: 'filtrasol', label: 'Filtrasol (Gris/Humo)', hex: '#64748B' },
  { id: 'esmerilado', label: 'Esmerilado / Satinado', hex: '#CBD5E1' },
  { id: 'reflecta', label: 'Reflecta / Bronce', hex: '#38BDF8' },
  { id: 'sin-vidrio', label: 'Sin vidrio (Solo estructura)', hex: null },
] as const;

export const DEFAULT_LEV_COLOR_ALUMINIO = 'Natural (Anodizado)';
export const DEFAULT_LEV_COLOR_VIDRIO = 'Claro (Transparente)';
export const SIN_VIDRIO_LEV_LABEL = 'Sin vidrio (Solo estructura)';

export function normalizeLevColorAluminioLabel(raw?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return DEFAULT_LEV_COLOR_ALUMINIO;
  const low = trimmed.toLowerCase();
  if (low === 'natural' || low.includes('anodizado')) return 'Natural (Anodizado)';
  if (low === 'blanco') return 'Blanco';
  if (low === 'negro') return 'Negro';
  if (low.includes('bronce') || low.includes('champagne')) return 'Bronce / Champagne';
  if (low === 'madera' || low.includes('sublimado')) return 'Madera / Sublimado';
  if (low === 'otro') return 'Otro';
  return trimmed;
}

export function normalizeLevColorVidrioLabel(raw?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return DEFAULT_LEV_COLOR_VIDRIO;
  const low = trimmed.toLowerCase();
  if (low.includes('sin vidrio') || low.includes('solo estructura')) return SIN_VIDRIO_LEV_LABEL;
  if (low.includes('tintex') || low.includes('verde')) return 'Tintex (Verde)';
  if (low.includes('filtrasol') || low.includes('gris') || low.includes('humo')) return 'Filtrasol (Gris/Humo)';
  if (low.includes('esmerilado') || low.includes('satinado')) return 'Esmerilado / Satinado';
  if (low.includes('reflecta') || low.includes('bronce')) return 'Reflecta / Bronce';
  if (low === 'claro' || low === 'vidrio claro' || low.includes('transparente')) {
    return DEFAULT_LEV_COLOR_VIDRIO;
  }
  return trimmed;
}

export const LEV_MOSQUITERO_OPTS = [
  { id: 'sin', label: 'Sin mosquitero' },
  { id: 'fijo', label: 'Mosquitero Fijo' },
  { id: 'corredizo', label: 'Mosquitero Corredizo' },
  { id: 'abatible', label: 'Mosquitero abatible' },
] as const;

export type LevantamientoTipo = (typeof LEV_TIPOS)[number];
export type LevantamientoLineaPerfil = (typeof LEV_LINEA_PERFIL_OPTS)[number]['label'];
export type LevantamientoColorAluminio = (typeof LEV_COLOR_ALUMINIO_OPTS)[number]['label'];
export type LevantamientoColorVidrio = (typeof LEV_COLOR_VIDRIO_OPTS)[number]['label'];
export type LevantamientoMosquitero = (typeof LEV_MOSQUITERO_OPTS)[number]['label'];
export type LevantamientoUnidad = 'cm' | 'mm' | 'm';
export type LevantamientoDestino = 'modulacion' | 'cortes' | 'cotizacion';

export interface LevantamientoMapaItem {
  linea: LineaId;
  apertura?: AperturaVentanaId;
  modelo?: ModulacionModeloId;
  cat?: ModulacionCategoria;
}

export const LEV_MAPA: Record<string, LevantamientoMapaItem> = {
  'Ventana Corrediza': {
    linea: '3',
    apertura: 'corrediza',
    modelo: 'win-corrediza',
    cat: 'ventanas',
  },
  'Ventana Fija': {
    linea: '3',
    apertura: 'fija',
    modelo: 'win-fija',
    cat: 'ventanas',
  },
  'Ventana Abatible / Proyección': {
    linea: 'europea',
    apertura: 'proyeccion',
    modelo: 'win-proyeccion',
    cat: 'ventanas',
  },
  'Mosquitero abatible': {
    linea: 'mosq-abatible',
    apertura: 'abatible',
    modelo: 'win-abatible',
    cat: 'ventanas',
  },
  Puerta: {
    linea: 'puerta-abatible',
    modelo: 'door-batiente',
    cat: 'puertas',
  },
  'Cancel / Otro': {
    linea: 'cancel-bano',
  },
};

export interface LevantamientoCatalogoSeleccion {
  clave: string;
  nombre: string;
  marca: string;
  kind: 'perfil' | 'herraje';
  roleLabel?: string;
}

export interface LevantamientoPieza {
  id: string;
  tipo: string;
  area: string;
  anchoCm: number;
  altoCm: number;
  cant: number;
  marcaPerfil?: string;
  lineaPerfil?: string;
  colorAluminio?: string;
  colorVidrio?: string;
  mosquitero?: string;
  hojas?: string;
  fijoSuperior?: SketchFijoSuperior;
  fijoInferior?: SketchFijoSuperior;
  fijoIzquierdo?: { activo: boolean; ancho: number; divisiones?: number };
  fijoDerecho?: { activo: boolean; ancho: number; divisiones?: number };
  hojasDetalle?: SketchHojaDetalle[];
  piezasCatalogoSeleccionadas?: LevantamientoCatalogoSeleccion[];
  notas: string;
  foto: string;
  origenEscanerIa?: boolean;
}

export interface LevantamientoDraft {
  id: string;
  cliente: string;
  telefono?: string;
  direccion?: string;
  ref: string;
  fecha: string;
  piezas: LevantamientoPieza[];
  guardado?: boolean;
}

export interface AlumBridgePayload {
  destino: LevantamientoDestino;
  linea: LineaId;
  apertura?: AperturaVentanaId;
  modelo?: ModulacionModeloId;
  cat?: ModulacionCategoria | CategoriaTrabajo;
  serieMod?: ModulacionSerieId;
  color?: ColorId;
  vidrio?: VidrioId;
  relleno?: PanelRellenoSelection;
  hojas?: number;
  distribucionHojas?: string;
  configuracionHojas?: ConfiguracionHojasCorrediza;
  sentidoPuerta?: 'izq' | 'der';
  tipoOriginal?: string;
  conMosquitero?: boolean;
  marcaPerfil?: string;
  lineaPerfil?: string;
  colorAluminio?: string;
  colorVidrio?: string;
  mosquitero?: string;
  notas?: string;
  ancho: number;
  alto: number;
  cant: number;
  cliente?: string;
  area?: string;
  etiqueta?: string;
  fijoSuperior?: SketchFijoSuperior;
  fijoInferior?: SketchFijoSuperior;
  fijoIzquierdo?: { activo: boolean; ancho: number; divisiones?: number };
  fijoDerecho?: { activo: boolean; ancho: number; divisiones?: number };
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export function getDefaultLineaPerfilForTipo(tipo: string): LevantamientoLineaPerfil {
  if (tipo === 'Ventana Abatible / Proyección') return 'Línea Europea';
  if (tipo === 'Mosquitero abatible') return 'Cancel / Mosq.';
  if (tipo === 'Puerta') return 'Batiente Alumer';
  if (tipo === 'Cancel / Otro') return 'Cancel / Mosq.';
  return 'Línea 3"';
}

function lookupLevantamientoMapa(tipoRaw?: string): {
  mapa: LevantamientoMapaItem;
  isPuerta: boolean;
} {
  const exact = String(tipoRaw || '').trim();
  if (LEV_MAPA[exact]) {
    return {
      mapa: LEV_MAPA[exact],
      isPuerta: exact === 'Puerta',
    };
  }
  const low = exact
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (low === 'cancel / otro' || low === 'cancel/otro' || low === 'otro') {
    return { mapa: LEV_MAPA['Cancel / Otro'], isPuerta: false };
  }
  if (low.includes('puerta') && low.includes('corrediz')) {
    return {
      mapa: {
        linea: 'puerta-abatible',
        apertura: 'corrediza',
        modelo: 'door-corrediza',
        cat: 'puertas',
      },
      isPuerta: true,
    };
  }
  if (low.includes('puerta')) {
    return {
      mapa: {
        linea: 'puerta-abatible',
        apertura: 'abatible',
        modelo: 'door-batiente',
        cat: 'puertas',
      },
      isPuerta: true,
    };
  }
  if (low.includes('mosquitero')) {
    return { mapa: LEV_MAPA['Mosquitero abatible'], isPuerta: false };
  }
  if (low.includes('cancel') && low.includes('bano')) {
    return {
      mapa: {
        linea: 'cancel-bano',
        apertura: 'corrediza',
        modelo: 'win-corrediza',
        cat: 'ventanas',
      },
      isPuerta: false,
    };
  }
  if (low.includes('fija') || low === 'fijo') {
    return { mapa: LEV_MAPA['Ventana Fija'], isPuerta: false };
  }
  if (low.includes('proyecc') || low.includes('abatible')) {
    return { mapa: LEV_MAPA['Ventana Abatible / Proyección'], isPuerta: false };
  }
  if (low.includes('ventana') || low.includes('corrediz')) {
    return { mapa: LEV_MAPA['Ventana Corrediza'], isPuerta: false };
  }
  return { mapa: LEV_MAPA['Cancel / Otro'], isPuerta: false };
}

export function resolveLineaFromLevantamiento(pieza: LevantamientoPieza): {
  linea: LineaId;
  apertura?: AperturaVentanaId;
  modelo?: ModulacionModeloId;
  cat?: ModulacionCategoria;
  serieMod: ModulacionSerieId;
} {
  const { mapa, isPuerta } = lookupLevantamientoMapa(pieza.tipo);
  const lp = String(pieza.lineaPerfil || '').trim();

  let linea: LineaId = mapa.linea;
  let apertura: AperturaVentanaId | undefined = mapa.apertura;
  let modelo: ModulacionModeloId | undefined = mapa.modelo;
  let cat: ModulacionCategoria | undefined = mapa.cat;
  let serieMod: ModulacionSerieId =
    mapa.linea === 'europea' || mapa.linea === 'puerta-europea'
      ? 'serie-70'
      : mapa.linea === '2' || mapa.linea === 'puerta-2'
        ? 'linea-2'
        : 'linea-3';

  const lpLower = lp.toLowerCase();
  const notasLower = String(pieza.notas || '').toLowerCase();
  const tipoLower = String(pieza.tipo || '').toLowerCase();
  const leafTokens = parseLeafTokens(pieza.hojas);
  const hasAbatibleToken = leafTokens.some((tok) => tok === 'AI' || tok === 'AD');
  const hasProyeccionToken = leafTokens.includes('P');

  if (
    !isPuerta &&
    (pieza.tipo === 'Ventana Abatible / Proyección' || hasAbatibleToken || hasProyeccionToken)
  ) {
    const wantsAbatible =
      hasAbatibleToken ||
      (!hasProyeccionToken &&
        (notasLower.includes('abatible') || tipoLower === 'ventana abatible') &&
        !notasLower.includes('proyecc') &&
        !notasLower.includes('proyec'));
    apertura = wantsAbatible ? 'abatible' : 'proyeccion';
    modelo = wantsAbatible ? 'win-abatible' : 'win-proyeccion';
    cat = 'ventanas';
  }

  if (pieza.tipo === 'Mosquitero abatible') {
    linea = 'mosq-abatible';
    apertura = 'abatible';
    modelo = 'win-abatible';
    cat = 'ventanas';
    serieMod = 'linea-3';
    return { linea, apertura, modelo, cat, serieMod };
  }

  if (lp === 'Línea 3"' || lpLower.includes('nacional 3"') || lpLower.includes('nacional 4')) {
    linea = isPuerta ? 'puerta-abatible' : '3';
    serieMod = 'linea-3';
  } else if (
    lp === 'Línea 2"' ||
    lpLower.includes('nacional 2"') ||
    lpLower.includes('americana 2') ||
    lpLower.includes('1 ⅜') ||
    lpLower.includes('1 ½') ||
    lpLower.includes('1 3/8') ||
    lpLower.includes('1 1/2')
  ) {
    linea = isPuerta ? 'puerta-2' : '2';
    serieMod = 'linea-2';
  } else if (
    lp === 'Española S-1400' ||
    lpLower.includes('1400') ||
    lpLower.includes('s-1400') ||
    lpLower.includes('serie 1400')
  ) {
    linea = isPuerta ? 'puerta-europea' : '1400';
    serieMod = 'serie-1400';
  } else if (lpLower.includes('euroalum') && lpLower.includes('2500')) {
    linea = isPuerta ? 'puerta-europea' : 'euroalum-2500';
    serieMod = 'serie-70';
  } else if (lpLower.includes('euroalum') && lpLower.includes('2800')) {
    linea = isPuerta ? 'puerta-europea' : 'euroalum-2800';
    serieMod = 'serie-70';
  } else if (
    lpLower.includes('euroalum') &&
    (lpLower.includes('3800') || lpLower.includes('3900') || lpLower.includes('4000') || lpLower.includes('4500'))
  ) {
    linea = isPuerta ? 'puerta-europea' : 'euroalum-3800';
    serieMod = 'serie-80';
  } else if (lpLower.includes('4600')) {
    linea = isPuerta ? 'puerta-europea' : 'europea';
    serieMod = 'serie-4600';
  } else if (
    lp === 'Línea Europea' ||
    lpLower.includes('europea') ||
    lpLower.includes('eurovent') ||
    lpLower.includes('euroalum') ||
    lpLower.includes('muro cortina') ||
    lpLower.includes('española') ||
    lpLower.includes('3500') ||
    lpLower.includes('4000') ||
    lpLower.includes('8500') ||
    lpLower.includes('10000')
  ) {
    linea = isPuerta ? 'puerta-europea' : 'europea';
    serieMod = 'serie-70';
  } else if (lp === 'Batiente Alumer') {
    linea = 'puerta-abatible';
    apertura = 'abatible';
    modelo = 'door-batiente';
    cat = 'puertas';
    serieMod = 'linea-3';
  } else if (lp === 'Cancel / Mosq.') {
    if (pieza.mosquitero === 'Mosquitero Fijo') {
      linea = 'mosq-fijo';
      apertura = 'fija';
    } else if (pieza.mosquitero === 'Mosquitero Corredizo') {
      linea = 'mosq-corredizo';
      apertura = 'corrediza';
    } else if (pieza.mosquitero === 'Mosquitero abatible') {
      linea = 'mosq-abatible';
      apertura = 'abatible';
    } else {
      linea = 'cancel-bano';
      apertura = 'corrediza';
    }
    serieMod = 'linea-3';
  }

  return { linea, apertura, modelo, cat, serieMod };
}

export function resolveHojasFromLevantamiento(
  pieza: Pick<LevantamientoPieza, 'tipo' | 'hojas'>,
  apertura?: AperturaVentanaId
): {
  hojas: number;
  configuracionHojas?: ConfiguracionHojasCorrediza;
  distribucionHojas?: string;
  sentidoPuerta?: 'izq' | 'der';
} {
  const tokens = parseLeafTokens(pieza.hojas);
  const distribucionHojas = tokens.length > 0 ? tokens.join('-') : undefined;
  const proyectablesCount = tokens.filter((t) => t === 'P').length;
  const abatiblesCount = tokens.filter((t) => t === 'AI' || t === 'AD').length;
  const hasAI = tokens.includes('AI');
  const hasAD = tokens.includes('AD');
  const sentidoPuerta: 'izq' | 'der' | undefined =
    hasAD && !hasAI ? 'der' : hasAI ? 'izq' : undefined;

  if (
    apertura === 'proyeccion' ||
    apertura === 'abatible' ||
    apertura === 'banderola' ||
    apertura === 'oscilobatiente' ||
    pieza.tipo === 'Ventana Abatible / Proyección' ||
    proyectablesCount > 0 ||
    abatiblesCount > 0
  ) {
    // En Proyección/Abatible contamos las hojas móviles reales:
    // P -> 1 hoja, O-P -> 1 hoja proyectable (+ 1 fijo), AI -> 1, AD -> 1, AI-AD -> 2 hojas abatibles.
    const activeLeaves =
      proyectablesCount + abatiblesCount > 0
        ? Math.min(4, proyectablesCount + abatiblesCount)
        : 1;
    return {
      hojas: activeLeaves,
      configuracionHojas: undefined,
      distribucionHojas:
        distribucionHojas || (apertura === 'abatible' ? 'AI' : 'P'),
      sentidoPuerta,
    };
  }

  if (
    apertura === 'fija' ||
    pieza.tipo === 'Ventana Fija' ||
    pieza.tipo === 'Mosquitero abatible' ||
    pieza.tipo === 'Puerta'
  ) {
    return {
      hojas: 1,
      configuracionHojas: undefined,
      distribucionHojas: distribucionHojas || (pieza.tipo === 'Ventana Fija' ? 'O' : undefined),
      sentidoPuerta,
    };
  }

  const raw = String(pieza.hojas || '')
    .trim()
    .toUpperCase();
  if (!raw) {
    return apertura === 'corrediza'
      ? { hojas: 2, configuracionHojas: 'fijo-corredizo', distribucionHojas: 'O-X' }
      : { hojas: 1, configuracionHojas: undefined };
  }

  const letters = raw.replace(/[^OX]/g, '');
  if (letters.length === 1) {
    return { hojas: 1, configuracionHojas: undefined, distribucionHojas };
  }
  if (letters.length === 2) {
    return {
      hojas: 2,
      configuracionHojas:
        letters === 'XX' ? 'dos-corredizas' : 'fijo-corredizo',
      distribucionHojas,
    };
  }
  if (letters.length >= 3) {
    return {
      hojas: Math.min(4, letters.length),
      configuracionHojas: undefined,
      distribucionHojas,
    };
  }
  const num = Number.parseInt(raw, 10);
  if (Number.isFinite(num) && num >= 1 && num <= 4) {
    return {
      hojas: num,
      configuracionHojas: num === 2 && apertura === 'corrediza' ? 'fijo-corredizo' : undefined,
      distribucionHojas,
    };
  }
  return apertura === 'corrediza'
    ? { hojas: 2, configuracionHojas: 'fijo-corredizo', distribucionHojas: 'O-X' }
    : { hojas: 1, configuracionHojas: undefined, distribucionHojas };
}

export function resolveColorAluminioFromLevantamiento(colorAluminio?: string): ColorId {
  const clean = String(colorAluminio || '').trim().toLowerCase();
  if (clean.includes('blanco')) return 'blanco';
  if (clean.includes('negro')) return 'negro';
  if (
    clean.includes('madera') ||
    clean.includes('sublimado') ||
    clean.includes('bronce') ||
    clean.includes('champagne')
  ) {
    return 'madera';
  }
  return 'natural';
}

export function resolveVidrioFromLevantamiento(colorVidrio?: string): {
  vidrio: VidrioId;
  relleno: PanelRellenoSelection;
  sinVidrio: boolean;
} {
  const clean = String(colorVidrio || '').trim().toLowerCase();
  if (clean.includes('sin vidrio') || clean.includes('solo estructura')) {
    return {
      vidrio: 'claro6',
      relleno: getDefaultRellenoFromVidrio('claro6'),
      sinVidrio: true,
    };
  }
  if (clean.includes('filtrasol') || clean.includes('gris') || clean.includes('humo')) {
    return {
      vidrio: 'filtrasol6',
      relleno: getDefaultRellenoFromVidrio('filtrasol6'),
      sinVidrio: false,
    };
  }
  if (clean.includes('tintex') || clean.includes('verde')) {
    return {
      vidrio: 'tintex6',
      relleno: getDefaultRellenoFromVidrio('tintex6'),
      sinVidrio: false,
    };
  }
  if (clean.includes('esmerilado') || clean.includes('satinado')) {
    return {
      vidrio: 'claro6',
      relleno: { categoria: 'templado', materialId: 'temp-esmerilado', espesorMm: 6 },
      sinVidrio: false,
    };
  }
  if (clean.includes('reflecta') || clean.includes('bronce')) {
    return {
      vidrio: 'claro6',
      relleno: { categoria: 'flotado', materialId: 'flot-reflecta-azul', espesorMm: 6 },
      sinVidrio: false,
    };
  }
  // Tanto 'claro', 'vidrio claro' como 'Claro (Transparente)' mapean a Vidrio claro 6 mm
  return {
    vidrio: 'claro6',
    relleno: getDefaultRellenoFromVidrio('claro6'),
    sinVidrio: false,
  };
}

export function formatVidrioLabelForModulacion(colorVidrio?: string): string {
  const normalized = normalizeLevColorVidrioLabel(colorVidrio);
  const low = normalized.toLowerCase();
  if (low.includes('sin vidrio') || low.includes('solo estructura')) {
    return SIN_VIDRIO_LEV_LABEL;
  }
  if (low.includes('claro') || low.includes('transparente')) {
    return 'Vidrio claro 6 mm';
  }
  return `${normalized} 6 mm`;
}

export function resolveMosquiteroFromLevantamiento(mosquitero?: string): boolean {
  const clean = String(mosquitero || '').trim().toLowerCase();
  return clean === 'mosquitero fijo' || clean === 'mosquitero corredizo';
}

export function formatPiezaSpecs(p: Pick<LevantamientoPieza, 'lineaPerfil' | 'colorAluminio' | 'colorVidrio' | 'mosquitero'>): string {
  const parts: string[] = [];
  if (p.lineaPerfil) parts.push(p.lineaPerfil);
  if (p.colorAluminio) parts.push(`Alum: ${p.colorAluminio}`);
  if (p.colorVidrio) parts.push(`Vidrio: ${p.colorVidrio}`);
  if (p.mosquitero && p.mosquitero !== 'Sin mosquitero') parts.push(p.mosquitero);
  return parts.join(' · ');
}

export function mergePiezaSpecsAndNotes(
  p: Pick<LevantamientoPieza, 'lineaPerfil' | 'colorAluminio' | 'colorVidrio' | 'mosquitero' | 'notas'>
): string {
  const specs = formatPiezaSpecs(p);
  const rawNotes = String(p.notas || '').trim();
  if (specs && rawNotes) return `${specs} · ${rawNotes}`;
  return specs || rawNotes;
}

export function createLevantamientoId(): string {
  return `lv-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
}

export function formatHoyEsMx(date: Date = new Date()): string {
  const d = `0${date.getDate()}`.slice(-2);
  const m = `0${date.getMonth() + 1}`.slice(-2);
  return `${d}/${m}/${date.getFullYear()}`;
}

export function createEmptyLevantamiento(): LevantamientoDraft {
  return {
    id: createLevantamientoId(),
    cliente: '',
    telefono: '',
    direccion: '',
    ref: '',
    fecha: formatHoyEsMx(),
    piezas: [],
  };
}

export function normalizeLevantamientoDraft(raw: unknown): LevantamientoDraft {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyLevantamiento();
  }
  const obj = raw as Record<string, unknown>;
  const legacyRef = typeof obj.ref === 'string' ? obj.ref.trim() : '';
  const rawDir = typeof obj.direccion === 'string' ? obj.direccion.trim() : '';
  const direccion = rawDir || legacyRef;
  const telefono = typeof obj.telefono === 'string' ? obj.telefono.trim() : '';
  const piezasRaw = Array.isArray(obj.piezas) ? obj.piezas : [];
  const seenPieceIds = new Set<string>();
  const piezas: LevantamientoPieza[] = piezasRaw
    .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === 'object')
    .map((p, idx) => {
      const marcaPerfil = typeof p.marcaPerfil === 'string' ? p.marcaPerfil.trim() : '';
      const lineaPerfil = typeof p.lineaPerfil === 'string' ? p.lineaPerfil.trim() : '';
      const colorAluminio = typeof p.colorAluminio === 'string' ? p.colorAluminio.trim() : '';
      const colorVidrio = typeof p.colorVidrio === 'string' ? p.colorVidrio.trim() : '';
      const mosquitero = typeof p.mosquitero === 'string' ? p.mosquitero.trim() : '';
      const hojas = typeof p.hojas === 'string' ? p.hojas.trim().toUpperCase() : '';
      const fijoSuperior = normalizeSketchFijoSuperior(p.fijoSuperior, 'cm', true);
      const fijoInferior = normalizeSketchFijoSuperior(p.fijoInferior, 'cm', true);
      const hojasDetalle = normalizeSketchHojasDetalle(p.hojasDetalle, 'cm', true);
      const piezasCatalogoSeleccionadas = Array.isArray(p.piezasCatalogoSeleccionadas)
        ? p.piezasCatalogoSeleccionadas
            .filter(
              (item): item is LevantamientoCatalogoSeleccion =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof (item as Record<string, unknown>).clave === 'string' &&
                typeof (item as Record<string, unknown>).nombre === 'string'
            )
            .slice(0, 20)
        : [];
      const baseId = typeof p.id === 'string' && p.id ? p.id : `p-${Date.now()}-${idx}-${Math.floor(Math.random() * 9999)}`;
      let uniqueId = baseId;
      let suffix = 2;
      while (seenPieceIds.has(uniqueId)) {
        uniqueId = `${baseId}-${suffix++}`;
      }
      seenPieceIds.add(uniqueId);
      return {
        id: uniqueId,
        tipo: typeof p.tipo === 'string' && p.tipo ? p.tipo : 'Ventana Corrediza',
        area: typeof p.area === 'string' ? p.area : '',
        anchoCm: Number(p.anchoCm) > 0 ? Number(p.anchoCm) : 0,
        altoCm: Number(p.altoCm) > 0 ? Number(p.altoCm) : 0,
        cant: Math.max(1, Math.round(Number(p.cant) || 1)),
        ...(marcaPerfil ? { marcaPerfil } : {}),
        ...(lineaPerfil ? { lineaPerfil } : {}),
        ...(colorAluminio ? { colorAluminio } : {}),
        ...(colorVidrio ? { colorVidrio } : {}),
        ...(mosquitero ? { mosquitero } : {}),
        ...(hojas ? { hojas } : {}),
        ...(fijoSuperior.activo ? { fijoSuperior } : {}),
        ...(fijoInferior.activo ? { fijoInferior } : {}),
        ...(hojasDetalle.length > 0 ? { hojasDetalle } : {}),
        ...(piezasCatalogoSeleccionadas.length > 0 ? { piezasCatalogoSeleccionadas } : {}),
        notas: typeof p.notas === 'string' ? p.notas : '',
        foto: typeof p.foto === 'string' ? p.foto : '',
      };
    })
    .filter((p) => p.anchoCm > 0 && p.altoCm > 0);

  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : createLevantamientoId(),
    cliente: typeof obj.cliente === 'string' ? obj.cliente : '',
    telefono,
    direccion,
    ref: typeof obj.ref === 'string' ? obj.ref : direccion,
    fecha: typeof obj.fecha === 'string' && obj.fecha ? obj.fecha : formatHoyEsMx(),
    piezas,
    guardado: typeof obj.guardado === 'boolean' ? obj.guardado : undefined,
  };
}

export function normalizeLevantamientoList(raw: unknown): LevantamientoDraft[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => normalizeLevantamientoDraft(item));
}

export function mergeLevantamientosBackup(
  existing: LevantamientoDraft[],
  importedRaw: unknown
): { merged: LevantamientoDraft[]; addedCount: number; updatedCount: number } {
  const incoming = normalizeLevantamientoList(
    Array.isArray(importedRaw)
      ? importedRaw
      : importedRaw && typeof importedRaw === 'object' && Array.isArray((importedRaw as Record<string, unknown>).levantamientos)
        ? (importedRaw as Record<string, unknown>).levantamientos
        : []
  );
  const byId = new Map<string, LevantamientoDraft>();
  const order: string[] = [];

  for (const item of existing.map((x) => normalizeLevantamientoDraft(x))) {
    byId.set(item.id, item);
    order.push(item.id);
  }

  let addedCount = 0;
  let updatedCount = 0;
  for (const item of incoming) {
    if (byId.has(item.id)) {
      byId.set(item.id, { ...item, guardado: true });
      updatedCount += 1;
    } else {
      byId.set(item.id, { ...item, guardado: true });
      order.unshift(item.id);
      addedCount += 1;
    }
  }

  return {
    merged: order.map((id) => byId.get(id)!).filter(Boolean),
    addedCount,
    updatedCount,
  };
}

export function parsePositiveNumber(v: string | number): number {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function cmFromUnit(v: string | number, unit: LevantamientoUnidad): number {
  const n = parsePositiveNumber(v);
  if (n <= 0) return 0;
  if (unit === 'm') return Math.round(n * 10000) / 100;
  if (unit === 'mm') return Math.round((n / 10) * 100) / 100;
  return Math.round(n * 100) / 100;
}

export function formatMedida(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export function formatMedidaText(p: Pick<LevantamientoPieza, 'anchoCm' | 'altoCm'>): string {
  return `${formatMedida(p.anchoCm)} × ${formatMedida(p.altoCm)} cm`;
}

export function resumenLevantamiento(piezas: LevantamientoPieza[]): string {
  let total = 0;
  let ventanas = 0;
  let puertas = 0;
  let otros = 0;
  for (const p of piezas) {
    const qty = Math.max(1, Number(p.cant) || 1);
    total += qty;
    if (p.tipo.indexOf('Ventana') === 0) ventanas += qty;
    else if (p.tipo === 'Puerta') puertas += qty;
    else otros += qty;
  }
  const base = `Total: ${total} pieza${total === 1 ? '' : 's'}`;
  if (!total) return base;
  const ventPart = `${ventanas} ventana${ventanas === 1 ? '' : 's'}`;
  const puerPart = `${puertas} puerta${puertas === 1 ? '' : 's'}`;
  const otroPart = otros ? `, ${otros} otro${otros === 1 ? '' : 's'}` : '';
  return `${base} — ${ventPart}, ${puerPart}${otroPart}`;
}

export function buildLevantamientoWhatsappText(draft: LevantamientoDraft): string {
  const norm = normalizeLevantamientoDraft(draft);
  const lines: string[] = ['*LEVANTAMIENTO DE MEDIDAS*', `Cliente: ${norm.cliente}`];
  if (norm.telefono) lines.push(`Teléfono: ${norm.telefono}`);
  if (norm.direccion) lines.push(`Dirección: ${norm.direccion}`);
  lines.push(`Fecha: ${norm.fecha}`, '');
  norm.piezas.forEach((p, idx) => {
    const extra = mergePiezaSpecsAndNotes(p);
    lines.push(
      `${idx + 1}) ${p.tipo}${p.area ? ` (${p.area})` : ''}: ${formatMedidaText(p)} · Cant: ${p.cant}${
        extra ? ` · ${extra}` : ''
      }`
    );
  });
  lines.push('', resumenLevantamiento(norm.piezas));
  return lines.join('\n');
}

/**
 * Sobrescribe `proyecto` en `aluminero_hoja_v1` dentro de localStorage con el nombre
 * del cliente del levantamiento, reemplazando cualquier valor previo o por defecto
 * sin perder las partidas, descuento ni IVA ya capturados.
 */
export function overwriteHojaProyectoInStorage(
  cliente: string,
  storage: StorageLike | null = typeof window !== 'undefined' ? window.localStorage : null
): boolean {
  const nombreCliente = String(cliente || '').trim();
  if (!storage || !nombreCliente) return false;
  try {
    const raw = storage.getItem(LEV_KEYS.hoja);
    let parsed: Record<string, unknown> = {};
    if (raw) {
      const dec = JSON.parse(raw);
      if (dec && typeof dec === 'object' && !Array.isArray(dec)) {
        parsed = dec as Record<string, unknown>;
      }
    }
    const nextHoja = {
      partidas: Array.isArray(parsed.partidas) ? parsed.partidas : [],
      descuentoPct: typeof parsed.descuentoPct === 'number' ? parsed.descuentoPct : 0,
      incluirIva: Boolean(parsed.incluirIva),
      ...parsed,
      proyecto: nombreCliente,
    };
    storage.setItem(LEV_KEYS.hoja, JSON.stringify(nextHoja));
    return true;
  } catch {
    return false;
  }
}

export function buildBridgePayloadFromPieza(
  pieza: LevantamientoPieza,
  cliente: string,
  destino: LevantamientoDestino
): { payload: AlumBridgePayload | null; unsupportedInModulacion: boolean } {
  const resolved = resolveLineaFromLevantamiento(pieza);
  if (destino === 'modulacion' && !resolved.modelo) {
    return { payload: null, unsupportedInModulacion: true };
  }
  const color = resolveColorAluminioFromLevantamiento(pieza.colorAluminio);
  const { vidrio, relleno } = resolveVidrioFromLevantamiento(pieza.colorVidrio);
  const conMosquitero = resolveMosquiteroFromLevantamiento(pieza.mosquitero);
  const mergedNotas = mergePiezaSpecsAndNotes(pieza);
  const hojasInfo = resolveHojasFromLevantamiento(pieza, resolved.apertura);

  return {
    unsupportedInModulacion: false,
    payload: {
      destino,
      linea: resolved.linea,
      apertura: resolved.apertura,
      modelo: resolved.modelo,
      cat: resolved.cat,
      serieMod: resolved.serieMod,
      color,
      vidrio,
      relleno,
      hojas: hojasInfo.hojas,
      distribucionHojas: hojasInfo.distribucionHojas || pieza.hojas,
      configuracionHojas: hojasInfo.configuracionHojas,
      sentidoPuerta: hojasInfo.sentidoPuerta,
      tipoOriginal: pieza.tipo,
      conMosquitero,
      marcaPerfil: pieza.marcaPerfil,
      lineaPerfil: pieza.lineaPerfil,
      colorAluminio: pieza.colorAluminio,
      colorVidrio: pieza.colorVidrio,
      mosquitero: pieza.mosquitero,
      notas: mergedNotas || undefined,
      ancho: pieza.anchoCm,
      alto: pieza.altoCm,
      cant: Math.max(1, Number(pieza.cant) || 1),
      cliente: String(cliente || '').trim(),
      area: String(pieza.area || '').trim(),
      etiqueta: '',
      ...(pieza.fijoSuperior?.activo ? { fijoSuperior: pieza.fijoSuperior } : {}),
      ...(pieza.fijoInferior?.activo ? { fijoInferior: pieza.fijoInferior } : {}),
      ...(pieza.fijoIzquierdo?.activo ? { fijoIzquierdo: pieza.fijoIzquierdo } : {}),
      ...(pieza.fijoDerecho?.activo ? { fijoDerecho: pieza.fijoDerecho } : {}),
    },
  };
}

// ============================================================================
// Escáner de Croquis a Mano con IA (lógica pura de normalización y conversión)
// ============================================================================

export const SKETCH_SCANNER_OFFLINE_MESSAGE =
  'Sin conexión a internet: el escáner de croquis con foto requiere internet para analizar tu dibujo, pero puedes seguir capturando tus medidas manualmente sin conexión.';

export interface SketchFijoSuperior {
  activo: boolean;
  alto: number;
  divisiones: number;
}

export interface SketchHojaDetalle {
  tipo: LeafDispositionToken;
  ancho: number;
}

export interface RawSketchScanPayload {
  tipo?: unknown;
  hojas?: unknown;
  hojasDetalle?: unknown;
  fijoSuperior?: unknown;
  fijoInferior?: unknown;
  configuracionHojas?: unknown;
  cantidadHojas?: unknown;
  disposicionHojas?: unknown;
  anchoMm?: unknown;
  altoMm?: unknown;
  anchoCm?: unknown;
  altoCm?: unknown;
  ancho?: unknown;
  alto?: unknown;
  unidadDetectada?: unknown;
  ubicacion?: unknown;
  area?: unknown;
  notas?: unknown;
  observaciones?: unknown;
  confianza?: unknown;
}

export interface NormalizedSketchScanResult {
  tipo: LevantamientoTipo;
  hojas: number;
  hojasDistribucion: string;
  disposicionHojas: string;
  hojasCorredizas: number;
  hojasFijas: number;
  fijoSuperior: SketchFijoSuperior;
  fijoInferior?: SketchFijoSuperior;
  hojasDetalle: SketchHojaDetalle[];
  anchoMm: number | null;
  altoMm: number | null;
  anchoCm: number | null;
  altoCm: number | null;
  unidadDetectada: 'cm' | 'mm' | 'm';
  area: string;
  notasFormateadas: string;
  resumenCorto: string;
  confianza: 'alta' | 'media' | 'baja';
}

export const SKETCH_QUICK_LOCATIONS = [
  'Sala',
  'Recámara',
  'Baño',
  'Cocina',
  'Patio',
] as const;

export const SKETCH_QUICK_DISPOSITIONS: ReadonlyArray<{
  code: LeafDispositionToken;
  shortLabel: string;
  tip: string;
}> = [
  { code: 'O', shortLabel: 'Fija', tip: 'Ventana Fija (O)' },
  { code: 'X', shortLabel: 'Corrediza', tip: 'Ventana Corrediza (O-X)' },
  { code: 'P', shortLabel: 'Proyec.', tip: 'Ventana Proyección (P)' },
  { code: 'AI', shortLabel: 'Abat. Izq', tip: 'Abatible Izquierda (AI)' },
  { code: 'AD', shortLabel: 'Abat. Der', tip: 'Abatible Derecha (AD)' },
];

export interface EditableMultiSketchItem extends NormalizedSketchScanResult {
  tempId: string;
}

export function stripBase64DataUrlPrefix(input: string): string {
  const trimmed = String(input || '').trim();
  const match = /^data:image\/[a-z0-9.+-]+;base64,(.+)$/i.exec(trimmed);
  return match ? match[1].trim() : trimmed;
}

export type LeafDispositionToken = 'X' | 'O' | 'P' | 'AI' | 'AD';

export function getLeafTokenLabel(token: LeafDispositionToken | string): string {
  const norm = String(token || '')
    .trim()
    .toUpperCase();
  if (norm === 'O') return 'Fijo';
  if (norm === 'X') return 'Corrediza';
  if (norm === 'P') return 'Proyección';
  if (norm === 'AI') return 'Abatible Izq.';
  if (norm === 'AD') return 'Abatible Der.';
  return 'Fijo';
}

export function parseLeafTokens(raw: unknown): LeafDispositionToken[] {
  const upper = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/0/g, 'O');
  if (!upper) return [];
  // Separar primero por guiones/espacios si existen para nunca partir tokens compuestos (AI, AD),
  // y hacer match global priorizando AI/AD antes de X/O/P para cadenas compactas ('OX', 'O-AI-AD').
  const matches = upper.match(/AI|AD|[XOP]/g);
  if (!matches) return [];
  return matches.slice(0, 8) as LeafDispositionToken[];
}

export function normalizeLeafDisposition(raw: unknown): string {
  const tokens = parseLeafTokens(raw);
  if (tokens.length === 0) return '';
  // Si solo son X/O preservamos formato compacto ('OX', 'XX', 'OXO') para compatibilidad;
  // si contiene P/AI/AD devolvemos con guiones ('O-P', 'AI-AD', 'P', 'AI', 'AD').
  const hasExtended = tokens.some((t) => t === 'P' || t === 'AI' || t === 'AD');
  return hasExtended ? tokens.join('-') : tokens.join('');
}

export function formatHojasDashed(disposition: string): string {
  const tokens = parseLeafTokens(disposition);
  if (tokens.length === 0) return '';
  return tokens.join('-');
}

export function normalizeSketchFijoSuperior(
  raw: unknown,
  unit: 'cm' | 'mm' | 'm' = 'cm',
  alreadyInCm = false,
  altoTotalCm?: number | null
): SketchFijoSuperior {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { activo: false, alto: 0, divisiones: 0 };
  }
  const obj = raw as Record<string, unknown>;
  const rawAlto = obj.altoMm !== undefined ? obj.altoMm : obj.altoCm !== undefined ? obj.altoCm : obj.alto;
  const altoUnit: 'cm' | 'mm' | 'm' = obj.altoMm !== undefined ? 'mm' : unit;
  const altoAlreadyCm = obj.altoCm !== undefined ? true : alreadyInCm && obj.altoMm === undefined;
  let alto = convertSketchDimensionToCm(rawAlto, altoUnit, altoAlreadyCm) || 0;
  // Si altoTotalCm está definido y alto vino en mm por error (ej. alto=500 cuando altoTotalCm=335), convertir a cm
  if (altoTotalCm && altoTotalCm > 0 && alto >= altoTotalCm && alto / 10 < altoTotalCm) {
    alto = Math.round((alto / 10) * 10) / 10;
  }
  const activoFlag = obj.activo === true || (obj.activo !== false && alto > 0);
  if (!activoFlag || alto <= 0 || (altoTotalCm && altoTotalCm > 0 && alto >= altoTotalCm)) {
    return { activo: false, alto: 0, divisiones: 0 };
  }
  const rawDiv = Number(obj.divisiones);
  const divisiones = Number.isFinite(rawDiv) && rawDiv >= 1 ? Math.min(6, Math.round(rawDiv)) : 1;
  return {
    activo: true,
    alto,
    divisiones,
  };
}

export function normalizeSketchHojasDetalle(
  raw: unknown,
  unit: 'cm' | 'mm' | 'm' = 'cm',
  alreadyInCm = false
): SketchHojaDetalle[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const list: SketchHojaDetalle[] = [];
  for (const item of raw.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const tipoTokens = parseLeafTokens(obj.tipo ?? obj.codigo ?? obj.hoja);
    const tipo: LeafDispositionToken = tipoTokens[0] || 'O';
    const rawAncho =
      obj.anchoMm !== undefined ? obj.anchoMm : obj.anchoCm !== undefined ? obj.anchoCm : obj.ancho;
    const anchoUnit: 'cm' | 'mm' | 'm' = obj.anchoMm !== undefined ? 'mm' : unit;
    const anchoAlreadyCm = obj.anchoCm !== undefined ? true : alreadyInCm && obj.anchoMm === undefined;
    const ancho = convertSketchDimensionToCm(rawAncho, anchoUnit, anchoAlreadyCm) || 0;
    if (ancho > 0 || tipoTokens.length > 0) {
      list.push({ tipo, ancho });
    }
  }
  return list;
}

export function normalizeSketchUnit(raw: unknown): 'cm' | 'mm' | 'm' {
  const s = String(raw || '')
    .trim()
    .toLowerCase();
  if (s === 'mm' || s.startsWith('mil')) return 'mm';
  if (s === 'm' || s === 'mts' || s === 'mt' || s.startsWith('metr')) return 'm';
  return 'cm';
}

function detectExplicitUnitInValue(raw: string): 'cm' | 'mm' | 'm' | null {
  const lower = raw.trim().toLowerCase();
  if (!lower) return null;
  if (/(?:^|\d|\s)(mm|mil[ií]metros?)\b/i.test(lower)) return 'mm';
  if (/(?:^|\d|\s)(cm|cms|cent[ií]metros?)\b/i.test(lower)) return 'cm';
  if (/(?:^|\d|\s)(mts?\.?|metros?|m\.?)(?:\s|$)/i.test(lower)) return 'm';
  return null;
}

export function convertSketchDimensionToCm(
  value: unknown,
  unit: 'cm' | 'mm' | 'm' = 'cm',
  alreadyInCm = false
): number | null {
  const rawStr = String(value ?? '').trim();
  const explicitUnit = typeof value === 'string' ? detectExplicitUnitInValue(rawStr) : null;
  const str = rawStr.replace(',', '.').replace(/[^\d.]/g, '');
  const num = parseFloat(str);
  if (!Number.isFinite(num) || num <= 0) return null;

  let cm = num;
  if (explicitUnit === 'mm') {
    cm = num / 10;
  } else if (explicitUnit === 'm') {
    cm = num * 100;
  } else if (explicitUnit === 'cm') {
    cm = num;
  } else if (!alreadyInCm) {
    if (unit === 'mm') {
      // Si el modelo mezcló unidades dentro de la pieza y mandó metros (ej. 1.18) en un campo mm
      cm = num > 0 && num <= 12 ? num * 100 : num / 10;
    } else if (unit === 'm') {
      // Si el modelo mandó cm (ej. 77) dentro de una pieza marcada como m
      cm = num > 12 && num <= 1200 ? num : num > 1200 && num <= 12000 ? num / 10 : num * 100;
    } else if (num > 1200 && num <= 12000) {
      // Probable lectura en milímetros sin etiqueta explícita
      cm = num / 10;
    } else if (num > 0 && num <= 12) {
      // Probable lectura en metros sin etiqueta explícita (ej. 1.50 x 1.20 o 8.50 mts)
      cm = num * 100;
    }
  } else {
    // Incluso si el modelo dijo "anchoCm", corregir errores obvios de escala (mm o m)
    if (num > 1200 && num <= 12000) {
      cm = num / 10;
    } else if (num > 0 && num <= 12) {
      cm = num * 100;
    }
  }

  const rounded = Math.round(cm * 10) / 10;
  if (rounded < 5 || rounded > 1200) return null;
  return rounded;
}

export function mapSketchTypeToLevantamientoTipo(
  rawTipo: unknown,
  disposicionHojas: string
): LevantamientoTipo {
  const t = String(rawTipo || '')
    .trim()
    .toLowerCase();
  const tokens = parseLeafTokens(disposicionHojas);

  // Coincidencia exacta primero
  for (const exact of LEV_TIPOS) {
    if (exact.toLowerCase() === t) return exact;
  }

  if (t.includes('mosquit')) return 'Mosquitero abatible';
  if (t.includes('cancel') || t.includes('baño') || t.includes('bano') || t.includes('regadera')) {
    return 'Cancel / Otro';
  }
  if (t.includes('puerta') || t.includes('plegadiz') || t.includes('batiente')) {
    return 'Puerta';
  }
  if (
    t.includes('proyec') ||
    t.includes('abatible') ||
    t.includes('oscilo') ||
    tokens.some((tok) => tok === 'P' || tok === 'AI' || tok === 'AD')
  ) {
    return 'Ventana Abatible / Proyección';
  }
  if (t.includes('fija') || t.includes('fijo')) {
    if (!tokens.includes('X')) return 'Ventana Fija';
  }
  if (t.includes('corrediz') || t.includes('desliz')) {
    return 'Ventana Corrediza';
  }

  // Fallback guiado por el patrón X/O/P/AI/AD del croquis:
  // Si no tiene ninguna letra adentro (solo el rectángulo con medidas), asignar Ventana Fija (O).
  if (tokens.includes('X')) return 'Ventana Corrediza';
  if (tokens.length > 0 && tokens.every((tok) => tok === 'O')) return 'Ventana Fija';
  return 'Ventana Fija';
}

export function normalizeScannedSketchResult(
  raw: RawSketchScanPayload
): NormalizedSketchScanResult {
  const hasExplicitMm = raw.anchoMm !== undefined || raw.altoMm !== undefined;
  const hasExplicitCm = raw.anchoCm !== undefined || raw.altoCm !== undefined;
  const unidadDetectada = normalizeSketchUnit(
    raw.unidadDetectada ?? (hasExplicitMm ? 'mm' : undefined)
  );
  const effectiveUnit: 'cm' | 'mm' | 'm' = hasExplicitMm ? 'mm' : unidadDetectada;
  const effectiveAlreadyCm = hasExplicitCm && !hasExplicitMm;

  // Soportar hojasDetalle / hojas como arreglo [{ tipo: "AI", ancho: 146 }, { tipo: "AD", ancho: 90 }]
  const hojasDetalleSource = Array.isArray(raw.hojasDetalle)
    ? raw.hojasDetalle
    : Array.isArray(raw.hojas)
      ? raw.hojas
      : [];
  const hojasDetalle = normalizeSketchHojasDetalle(
    hojasDetalleSource,
    effectiveUnit,
    effectiveAlreadyCm
  );

  // Soportar configuracionHojas ("O-X", "O-P", "AI-AD"), disposicionHojas ("OX"), hojas array o string
  const hojasFromDetalle =
    hojasDetalle.length > 0 ? normalizeLeafDisposition(hojasDetalle.map((h) => h.tipo).join('-')) : '';
  const hojasFromConfig = normalizeLeafDisposition(raw.configuracionHojas);
  const hojasFromString =
    typeof raw.hojas === 'string' && /(AI|AD|[xXoOpP0])/i.test(raw.hojas)
      ? normalizeLeafDisposition(raw.hojas)
      : '';
  const rawDisposicionHojas =
    hojasFromDetalle || hojasFromConfig || normalizeLeafDisposition(raw.disposicionHojas) || hojasFromString;

  const tipo = mapSketchTypeToLevantamientoTipo(raw.tipo, rawDisposicionHojas);

  // Si un croquis no tiene letra X, O, P, AI ni AD adentro y quedó como Ventana Fija, asignar "O" por defecto
  const disposicionHojas =
    rawDisposicionHojas || (tipo === 'Ventana Fija' ? 'O' : '');
  const leafTokens = parseLeafTokens(disposicionHojas);
  const hojasDistribucion = formatHojasDashed(disposicionHojas);
  const hojasCorredizas = leafTokens.filter((t) => t === 'X').length;
  const hojasFijas = leafTokens.filter((t) => t === 'O').length;
  const hojasProyeccion = leafTokens.filter((t) => t === 'P').length;
  const hojasAbatibles = leafTokens.filter((t) => t === 'AI' || t === 'AD').length;

  const rawCantidadNum =
    typeof raw.cantidadHojas === 'number' && Number.isFinite(raw.cantidadHojas)
      ? Math.round(raw.cantidadHojas)
      : typeof raw.cantidadHojas === 'string' && /^\s*\d+\s*$/.test(raw.cantidadHojas)
        ? Math.round(Number(raw.cantidadHojas))
        : 0;
  const rawHojasNum =
    rawCantidadNum ||
    (typeof raw.hojas === 'number'
      ? Math.round(raw.hojas)
      : typeof raw.hojas === 'string' && /^\s*\d+\s*$/.test(raw.hojas)
        ? Math.round(Number(raw.hojas))
        : 0);
  const hojas = Math.max(
    1,
    Math.min(
      8,
      leafTokens.length > 0 ? leafTokens.length : rawHojasNum || (tipo === 'Ventana Fija' ? 1 : 2)
    )
  );

  const anchoSource = hasExplicitMm ? raw.anchoMm : hasExplicitCm ? raw.anchoCm : raw.ancho;
  const altoSource = hasExplicitMm ? raw.altoMm : hasExplicitCm ? raw.altoCm : raw.alto;

  let anchoCm = convertSketchDimensionToCm(anchoSource, effectiveUnit, effectiveAlreadyCm);
  const altoCm = convertSketchDimensionToCm(altoSource, effectiveUnit, effectiveAlreadyCm);

  // Si no se leyó ancho total pero sí los anchos parciales de todas las hojas, sumarlos
  if (
    anchoCm === null &&
    hojasDetalle.length > 0 &&
    hojasDetalle.every((h) => h.ancho > 0)
  ) {
    const sumAnchos = hojasDetalle.reduce((acc, h) => acc + h.ancho, 0);
    if (sumAnchos >= 5 && sumAnchos <= 1200) {
      anchoCm = Math.round(sumAnchos * 10) / 10;
    }
  }

  const fijoSuperior = normalizeSketchFijoSuperior(
    raw.fijoSuperior,
    effectiveUnit,
    effectiveAlreadyCm,
    altoCm
  );
  const fijoInferior = normalizeSketchFijoSuperior(
    raw.fijoInferior,
    effectiveUnit,
    effectiveAlreadyCm,
    altoCm
  );

  const anchoMm = anchoCm !== null ? Math.round(anchoCm * 10) : null;
  const altoMm = altoCm !== null ? Math.round(altoCm * 10) : null;

  const area = String(raw.ubicacion ?? raw.area ?? '').trim().slice(0, 60);
  const rawNotas = String(raw.observaciones ?? raw.notas ?? '')
    .trim()
    .slice(0, 240);

  const rawConf = String(raw.confianza || '')
    .trim()
    .toLowerCase();
  const confianza: 'alta' | 'media' | 'baja' =
    rawConf === 'alta' || rawConf === 'media' || rawConf === 'baja'
      ? rawConf
      : anchoCm && altoCm
        ? 'media'
        : 'baja';

  const layoutParts: string[] = [];
  if (fijoSuperior.activo) {
    layoutParts.push(
      `Fijo superior ${formatMedida(fijoSuperior.alto)} cm${
        fijoSuperior.divisiones > 1 ? ` (${fijoSuperior.divisiones} div.)` : ''
      }`
    );
  }
  if (fijoInferior.activo) {
    layoutParts.push(
      `Fijo inferior ${formatMedida(fijoInferior.alto)} cm${
        fijoInferior.divisiones > 1 ? ` (${fijoInferior.divisiones} div.)` : ''
      }`
    );
  }
  if (disposicionHojas) {
    const dashed = hojasDistribucion;
    const detail: string[] = [];
    if (hojasCorredizas > 0) {
      detail.push(`${hojasCorredizas} corrediza${hojasCorredizas === 1 ? '' : 's'} (X)`);
    }
    if (hojasFijas > 0) {
      detail.push(`${hojasFijas} fija${hojasFijas === 1 ? '' : 's'} (O)`);
    }
    if (hojasProyeccion > 0) {
      detail.push(`${hojasProyeccion} proyección (P)`);
    }
    if (hojasAbatibles > 0) {
      detail.push(`${hojasAbatibles} abatible${hojasAbatibles === 1 ? '' : 's'} (AI/AD)`);
    }
    const widthsSummary =
      hojasDetalle.length > 0 && hojasDetalle.every((h) => h.ancho > 0)
        ? ` [${hojasDetalle.map((h) => `${h.tipo}:${formatMedida(h.ancho)}cm`).join(' + ')}]`
        : '';
    layoutParts.push(
      `Disposición ${dashed} (${hojas} hoja${hojas === 1 ? '' : 's'}${
        detail.length ? `: ${detail.join(', ')}` : ''
      })${widthsSummary}`
    );
  } else {
    layoutParts.push(`${hojas} hoja${hojas === 1 ? '' : 's'}`);
  }

  const notasSegments = [`Croquis IA: ${layoutParts.join(' · ')}`];
  if (rawNotas && !rawNotas.toLowerCase().includes(disposicionHojas.toLowerCase() || '___')) {
    notasSegments.push(rawNotas);
  } else if (rawNotas && !disposicionHojas) {
    notasSegments.push(rawNotas);
  }

  const notasFormateadas = notasSegments.join(' · ');
  const dimsSummary =
    anchoCm && altoCm
      ? `${formatMedida(anchoCm)} × ${formatMedida(altoCm)} cm (${anchoMm} × ${altoMm} mm)`
      : 'Medidas por confirmar';
  const fijoSupTag = fijoSuperior.activo ? ` · Fijo sup. ${formatMedida(fijoSuperior.alto)} cm` : '';
  const fijoInfTag = fijoInferior.activo ? ` · Fijo inf. ${formatMedida(fijoInferior.alto)} cm` : '';
  const resumenCorto = `${tipo} · ${dimsSummary}${hojasDistribucion ? ` · ${hojasDistribucion}` : ''}${fijoSupTag}${fijoInfTag}`;

  return {
    tipo,
    hojas,
    hojasDistribucion,
    disposicionHojas,
    hojasCorredizas,
    hojasFijas,
    fijoSuperior,
    fijoInferior,
    hojasDetalle,
    anchoMm,
    altoMm,
    anchoCm,
    altoCm,
    unidadDetectada,
    area,
    notasFormateadas,
    resumenCorto,
    confianza,
  };
}

/**
 * Normaliza la respuesta multi-croquis de Gemini Vision (`{ piezas: [...] }`),
 * un arreglo directo `[...]` o un objeto único retrocompatible.
 */
export function normalizeScannedSketchPieces(raw: unknown): NormalizedSketchScanResult[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is RawSketchScanPayload => Boolean(item) && typeof item === 'object')
      .map((item) => normalizeScannedSketchResult(item));
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const candidateArray = Array.isArray(obj.piezas)
      ? obj.piezas
      : Array.isArray(obj.ventanas)
        ? obj.ventanas
        : Array.isArray(obj.croquis)
          ? obj.croquis
          : Array.isArray(obj.items)
            ? obj.items
            : null;
    if (candidateArray) {
      const normalized = candidateArray
        .filter((item): item is RawSketchScanPayload => Boolean(item) && typeof item === 'object')
        .map((item) => normalizeScannedSketchResult(item));
      if (normalized.length > 0) return normalized;
    }
    return [normalizeScannedSketchResult(obj as RawSketchScanPayload)];
  }
  return [];
}

/**
 * Determina cuál botón del selector rápido (O, X, P, AI, AD) está activo para una pieza detectada.
 */
export function getActiveQuickDispositionCode(
  item: Pick<NormalizedSketchScanResult, 'tipo' | 'hojasDistribucion' | 'disposicionHojas'>
): LeafDispositionToken {
  const tokens = parseLeafTokens(item.hojasDistribucion || item.disposicionHojas);
  if (tokens.includes('X')) return 'X';
  if (tokens.includes('P')) return 'P';
  if (tokens.includes('AI')) return 'AI';
  if (tokens.includes('AD')) return 'AD';
  if (tokens.includes('O')) return 'O';
  if (item.tipo === 'Ventana Corrediza') return 'X';
  if (item.tipo === 'Ventana Abatible / Proyección') return 'P';
  if (item.tipo === 'Puerta') return 'AI';
  return 'O';
}

/**
 * Aplica un cambio rápido de Tipo / Disposición (O, X, P, AI, AD) a una pieza de revisión multi-croquis.
 */
export function applyQuickDispositionToSketchItem<T extends NormalizedSketchScanResult>(
  item: T,
  code: LeafDispositionToken
): T {
  const isPuerta = item.tipo === 'Puerta';
  let nextTipo: LevantamientoTipo = item.tipo;
  let nextHojasDistribucion = 'O';
  let nextDisposicionHojas = 'O';
  let nextHojas = 1;
  let nextHojasCorredizas = 0;
  let nextHojasFijas = 0;

  if (code === 'O') {
    nextTipo = 'Ventana Fija';
    nextHojasDistribucion = 'O';
    nextDisposicionHojas = 'O';
    nextHojas = 1;
    nextHojasFijas = 1;
  } else if (code === 'X') {
    nextTipo = 'Ventana Corrediza';
    nextHojasDistribucion = 'O-X';
    nextDisposicionHojas = 'OX';
    nextHojas = 2;
    nextHojasFijas = 1;
    nextHojasCorredizas = 1;
  } else if (code === 'P') {
    nextTipo = 'Ventana Abatible / Proyección';
    nextHojasDistribucion = 'P';
    nextDisposicionHojas = 'P';
    nextHojas = 1;
  } else if (code === 'AI') {
    nextTipo = isPuerta ? 'Puerta' : 'Ventana Abatible / Proyección';
    nextHojasDistribucion = 'AI';
    nextDisposicionHojas = 'AI';
    nextHojas = 1;
  } else if (code === 'AD') {
    nextTipo = isPuerta ? 'Puerta' : 'Ventana Abatible / Proyección';
    nextHojasDistribucion = 'AD';
    nextDisposicionHojas = 'AD';
    nextHojas = 1;
  }

  const dimsSummary =
    item.anchoCm && item.altoCm
      ? `${formatMedida(item.anchoCm)} × ${formatMedida(item.altoCm)} cm (${item.anchoMm ?? Math.round(item.anchoCm * 10)} × ${item.altoMm ?? Math.round(item.altoCm * 10)} mm)`
      : 'Medidas por confirmar';
  const fijoSupTag = item.fijoSuperior?.activo ? ` · Fijo sup. ${formatMedida(item.fijoSuperior.alto)} cm` : '';
  const fijoInfTag = item.fijoInferior?.activo ? ` · Fijo inf. ${formatMedida(item.fijoInferior.alto)} cm` : '';

  return {
    ...item,
    tipo: nextTipo,
    hojas: nextHojas,
    hojasDistribucion: nextHojasDistribucion,
    disposicionHojas: nextDisposicionHojas,
    hojasCorredizas: nextHojasCorredizas,
    hojasFijas: nextHojasFijas,
    hojasDetalle: [],
    notasFormateadas: `Croquis IA: Disposición ${nextHojasDistribucion} (${nextHojas} hoja${nextHojas === 1 ? '' : 's'})`,
    resumenCorto: `${nextTipo} · ${dimsSummary} · ${nextHojasDistribucion}${fijoSupTag}${fijoInfTag}`,
  };
}

/**
 * Formatea la etiqueta legible con ubicación asignada, ej. `[Sala] Ventana Fija (O)`.
 */
export function formatSketchPieceDisplayTitle(item: {
  area?: string;
  tipo: string;
  hojasDistribucion?: string;
  hojas?: string | number;
}): string {
  const areaClean = String(item.area || '').trim();
  const hojasFallback = typeof item.hojas === 'string' ? item.hojas : '';
  const hojasClean = String(item.hojasDistribucion || hojasFallback || '').trim();
  const prefix = areaClean ? `[${areaClean}] ` : '';
  const suffix = hojasClean ? ` (${hojasClean})` : '';
  return `${prefix}${item.tipo}${suffix}`;
}

/**
 * Construye el lote de piezas listas para guardar en el levantamiento desde la revisión multi-croquis,
 * generando siempre su plano técnico vectorial limpio (nunca la foto cruda de libreta).
 */
export function buildLevantamientoPiezasFromMultiSketch(
  items: EditableMultiSketchItem[],
  defaultSpecs: {
    colorAluminio?: string;
    colorVidrio?: string;
    mosquitero?: string;
  },
  buildCleanSvgDataUrl: (input: {
    anchoCm: number;
    altoCm: number;
    hojas?: string;
    tipo?: string;
    fijoSuperior?: SketchFijoSuperior | null;
    hojasDetalle?: SketchHojaDetalle[] | null;
    unit?: LevantamientoUnidad;
  }) => string
): LevantamientoPieza[] {
  const baseTs = Date.now();
  const piezas: LevantamientoPieza[] = [];

  items.forEach((item, idx) => {
    const anchoCm = Number(item.anchoCm) || 0;
    const altoCm = Number(item.altoCm) || 0;
    if (anchoCm <= 0 || altoCm <= 0) return;

    const isMosqAbatible = item.tipo === 'Mosquitero abatible';
    const hojasStr = item.hojasDistribucion || (item.tipo === 'Ventana Fija' ? 'O' : undefined);
    const fijoSup = item.fijoSuperior?.activo ? item.fijoSuperior : undefined;
    const fijoInf = item.fijoInferior?.activo ? item.fijoInferior : undefined;
    const hojasDet = item.hojasDetalle && item.hojasDetalle.length > 0 ? item.hojasDetalle : undefined;

    const fotoLimpia = buildCleanSvgDataUrl({
      anchoCm,
      altoCm,
      hojas: hojasStr,
      tipo: item.tipo,
      fijoSuperior: fijoSup,
      hojasDetalle: hojasDet,
      unit: 'cm',
    });

    piezas.push({
      id: `lv-${baseTs + idx}-${Math.floor(Math.random() * 9999)}`,
      tipo: item.tipo,
      area: String(item.area || '').trim(),
      anchoCm,
      altoCm,
      cant: 1,
      lineaPerfil: getDefaultLineaPerfilForTipo(item.tipo),
      colorAluminio: defaultSpecs.colorAluminio || DEFAULT_LEV_COLOR_ALUMINIO,
      colorVidrio: isMosqAbatible ? SIN_VIDRIO_LEV_LABEL : defaultSpecs.colorVidrio || DEFAULT_LEV_COLOR_VIDRIO,
      mosquitero: isMosqAbatible ? 'Mosquitero abatible' : defaultSpecs.mosquitero || 'Sin mosquitero',
      ...(hojasStr ? { hojas: hojasStr } : {}),
      ...(fijoSup ? { fijoSuperior: fijoSup } : {}),
      ...(fijoInf ? { fijoInferior: fijoInf } : {}),
      ...(hojasDet ? { hojasDetalle: hojasDet } : {}),
      notas: item.notasFormateadas || '',
      foto: fotoLimpia,
      origenEscanerIa: true,
    });
  });

  return piezas;
}

export interface AluminumLineDimensionLimits {
  lineaLabel: string;
  minAnchoCm: number;
  maxAnchoCm: number;
  minAltoCm: number;
  maxAltoCm: number;
  recommendation: string;
}

export interface AluminumLineDimensionWarning {
  hasWarning: boolean;
  anchoExceeded: boolean;
  altoExceeded: boolean;
  anchoBelowMin: boolean;
  altoBelowMin: boolean;
  toleranceConflict: boolean;
  lineaId: LineaId;
  toleranciasDefault: {
    marcoH: number;
    hojaV: number;
    hojaH: number;
    vidAncho: number;
    vidAlto: number;
  };
  limits: AluminumLineDimensionLimits;
  message: string | null;
}

export function getAluminumLineStandardLimits(
  lineaPerfil: string,
  tipo?: string
): AluminumLineDimensionLimits {
  const lp = String(lineaPerfil || '').trim().toLowerCase();
  const tp = String(tipo || '').trim().toLowerCase();

  if (
    lp.includes('línea 2') ||
    lp.includes('linea 2') ||
    lp.includes('2"') ||
    lp.includes('nacional 2') ||
    lp.includes('serie 2')
  ) {
    return {
      lineaLabel: lineaPerfil.trim() || 'Línea 2"',
      minAnchoCm: 35,
      maxAnchoCm: 200,
      minAltoCm: 35,
      maxAltoCm: 160,
      recommendation:
        'Para claros mayores a 200 × 160 cm se recomienda Línea 3" o dividir en módulos con refuerzo.',
    };
  }

  if (
    lp.includes('europea') ||
    lp.includes('española') ||
    lp.includes('espanola') ||
    lp.includes('eurovent') ||
    lp.includes('euroalum') ||
    lp.includes('serie 70') ||
    lp.includes('serie 1400') ||
    lp.includes('1400') ||
    lp.includes('2500') ||
    lp.includes('2800') ||
    lp.includes('3800')
  ) {
    return {
      lineaLabel: lineaPerfil.trim() || 'Línea Europea',
      minAnchoCm: 45,
      maxAnchoCm: 360,
      minAltoCm: 45,
      maxAltoCm: 260,
      recommendation:
        'Supera el límite estándar de hoja Europea (360 × 260 cm); verifica refuerzo o divide en módulos.',
    };
  }

  if (
    lp.includes('batiente') ||
    lp.includes('puerta') ||
    lp.includes('1750') ||
    lp.includes('4000') ||
    tp === 'puerta'
  ) {
    return {
      lineaLabel: lineaPerfil.trim() || 'Batiente Alumer',
      minAnchoCm: 65,
      maxAnchoCm: 240,
      minAltoCm: 180,
      maxAltoCm: 250,
      recommendation:
        'Revisa peso de hoja, bisagras reforzadas o fijo lateral/superior arriba de 240 × 250 cm.',
    };
  }

  if (lp.includes('mosq') && !lp.includes('cancel')) {
    return {
      lineaLabel: lineaPerfil.trim() || 'Mosquitero',
      minAnchoCm: 30,
      maxAnchoCm: 160,
      minAltoCm: 35,
      maxAltoCm: 220,
      recommendation:
        'Arriba de 160 × 220 cm considera travesaño intermedio para evitar pandeo en la malla.',
    };
  }

  if (lp.includes('cancel') || tp.includes('cancel') || tp.includes('mosquitero')) {
    return {
      lineaLabel: lineaPerfil.trim() || 'Cancel / Mosq.',
      minAnchoCm: 40,
      maxAnchoCm: 220,
      minAltoCm: 40,
      maxAltoCm: 215,
      recommendation:
        'Excede el rango estándar de cancel/mosquitero (220 × 215 cm); valida rieles o fijo adicional.',
    };
  }

  if (
    lp.includes('línea 3') ||
    lp.includes('linea 3') ||
    lp.includes('3"') ||
    lp.includes('panorámica') ||
    lp.includes('panoramica')
  ) {
    return {
      lineaLabel: lineaPerfil.trim() || 'Línea 3"',
      minAnchoCm: 40,
      maxAnchoCm: 300,
      minAltoCm: 40,
      maxAltoCm: 240,
      recommendation:
        'Para claros mayores a 300 × 240 cm considera Línea Europea/Serie 70 o incluir fijo superior.',
    };
  }

  return {
    lineaLabel: lineaPerfil.trim() || 'Línea estándar',
    minAnchoCm: 35,
    maxAnchoCm: 300,
    minAltoCm: 35,
    maxAltoCm: 240,
    recommendation:
      'Verifica resistencia de perfiles y longitud de tramo (610 cm) antes de cortar.',
  };
}

export function evaluateLevantamientoLineLimits(
  anchoCm: number,
  altoCm: number,
  lineaPerfil: string,
  tipo?: string
): AluminumLineDimensionWarning {
  const limits = getAluminumLineStandardLimits(lineaPerfil, tipo);
  const resolved = resolveLineaFromLevantamiento({
    id: 'preview',
    tipo: tipo || 'Ventana Corrediza',
    area: '',
    anchoCm: Number.isFinite(anchoCm) ? anchoCm : 0,
    altoCm: Number.isFinite(altoCm) ? altoCm : 0,
    cant: 1,
    lineaPerfil,
    notas: '',
    foto: '',
  });
  const lineaId: LineaId = resolved.linea;
  const toleranciasDefault = LINEAS_CONFIG[lineaId].toleranciasDefault;

  // Holgura mínima de descuento en cm derivada de LINEAS_CONFIG[linea].toleranciasDefault
  const minCutWidthCm = Math.ceil(
    toleranciasDefault.marcoH + toleranciasDefault.hojaH + toleranciasDefault.vidAncho
  );
  const minCutHeightCm = Math.ceil(
    Math.max(toleranciasDefault.hojaV + toleranciasDefault.vidAlto, toleranciasDefault.vidAlto + 5)
  );

  const validAncho = Number.isFinite(anchoCm) && anchoCm > 0;
  const validAlto = Number.isFinite(altoCm) && altoCm > 0;

  const anchoExceeded = validAncho && anchoCm > limits.maxAnchoCm;
  const altoExceeded = validAlto && altoCm > limits.maxAltoCm;
  const anchoBelowTolerance = validAncho && anchoCm <= minCutWidthCm;
  const altoBelowTolerance = validAlto && altoCm <= minCutHeightCm;
  const anchoBelowMin = validAncho && (anchoCm < limits.minAnchoCm || anchoBelowTolerance);
  const altoBelowMin = validAlto && (altoCm < limits.minAltoCm || altoBelowTolerance);
  const toleranceConflict = anchoBelowTolerance || altoBelowTolerance;
  const hasWarning = anchoExceeded || altoExceeded || anchoBelowMin || altoBelowMin;

  if (!hasWarning) {
    return {
      hasWarning: false,
      anchoExceeded: false,
      altoExceeded: false,
      anchoBelowMin: false,
      altoBelowMin: false,
      toleranceConflict: false,
      lineaId,
      toleranciasDefault,
      limits,
      message: null,
    };
  }

  const issues: string[] = [];
  if (anchoExceeded) {
    issues.push(`ancho ${formatMedida(anchoCm)} cm supera el máx. estándar (${limits.maxAnchoCm} cm)`);
  } else if (anchoBelowTolerance) {
    issues.push(
      `ancho ${formatMedida(anchoCm)} cm no cubre los descuentos base de ${LINEAS_CONFIG[lineaId].nombre} (mín. > ${minCutWidthCm} cm según tolerancias)`
    );
  } else if (anchoBelowMin) {
    issues.push(`ancho ${formatMedida(anchoCm)} cm es menor al mín. recomendado (${limits.minAnchoCm} cm)`);
  }

  if (altoExceeded) {
    issues.push(`alto ${formatMedida(altoCm)} cm supera el máx. estándar (${limits.maxAltoCm} cm)`);
  } else if (altoBelowTolerance) {
    issues.push(
      `alto ${formatMedida(altoCm)} cm no cubre el descuento de vidrio/hoja de ${LINEAS_CONFIG[lineaId].nombre} (mín. > ${minCutHeightCm} cm según tolerancias)`
    );
  } else if (altoBelowMin) {
    issues.push(`alto ${formatMedida(altoCm)} cm es menor al mín. recomendado (${limits.minAltoCm} cm)`);
  }

  const tolNote = `Tolerancias base (${LINEAS_CONFIG[lineaId].nombre}): hoja H -${toleranciasDefault.hojaH} / V -${toleranciasDefault.hojaV}, vidrio -${toleranciasDefault.vidAncho}×-${toleranciasDefault.vidAlto} cm.`;
  const message = `${limits.lineaLabel}: ${issues.join(' y ')}. ${limits.recommendation} ${tolNote}`;

  return {
    hasWarning: true,
    anchoExceeded,
    altoExceeded,
    anchoBelowMin,
    altoBelowMin,
    toleranceConflict,
    lineaId,
    toleranciasDefault,
    limits,
    message,
  };
}

export const LEVANTAMIENTO_OUTPUT_REGISTER_SUBTITLE =
  'Registra tu taller gratis para descargar el PDF, enviarlo por WhatsApp o pasarlo a cotización';

export interface LevantamientoAccountStatusInput {
  hasFullAccess?: boolean;
  isPro?: boolean;
  isVitalicia?: boolean;
  proActive?: boolean;
  plan?: string | null;
  tipo?: string | null;
  cortesia?: boolean;
  isRegistered?: boolean;
  licencia?: {
    active?: boolean;
    plan?: string | null;
    planCode?: string | null;
    tipo?: string | null;
    cortesia?: boolean;
    isVitalicia?: boolean;
    isPro?: boolean;
    expiresAt?: number | null;
  } | null;
}

/**
 * Determina si el usuario ya cuenta con un plan activo (PRO, vitalicia, prueba_gratis o cortesía)
 * que debe ejecutar directamente las acciones finales de salida en Levantamiento Rápido
 * sin mostrar el modal de registro ni promoción.
 */
export function hasActivePlanForLevantamientoOutput(
  state: LevantamientoAccountStatusInput,
  now: number = Date.now()
): boolean {
  if (
    state.hasFullAccess === true ||
    state.isPro === true ||
    state.isVitalicia === true ||
    state.proActive === true
  ) {
    return true;
  }
  if (state.cortesia === true) return true;
  if (state.plan === 'vitalicia' || state.plan === 'pro') return true;
  if (state.tipo === 'prueba_gratis') return true;

  const lic = state.licencia;
  if (lic && lic.active !== false) {
    const notExpired = lic.expiresAt == null || lic.expiresAt > now;
    if (lic.plan === 'vitalicia' || lic.isVitalicia === true) return true;
    if (notExpired) {
      if (lic.cortesia === true || lic.isPro === true) return true;
      if (lic.plan === 'pro') return true;
      if (lic.tipo === 'prueba_gratis') return true;
      if (lic.active === true) return true;
    }
  }

  return false;
}

/**
 * En Levantamiento Rápido, la entrada y medición son 100% libres.
 * El registro se solicita únicamente al intentar exportar, enviar o transferir
 * cuando el usuario está en Versión Gratuita y aún no se ha registrado.
 */
export function shouldRequireRegistrationForLevantamientoOutput(
  state: LevantamientoAccountStatusInput,
  now: number = Date.now()
): boolean {
  if (hasActivePlanForLevantamientoOutput(state, now)) return false;
  if (state.isRegistered === true) return false;
  return true;
}



