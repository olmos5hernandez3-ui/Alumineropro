import {
  COLORES_CONFIG,
  ColorId,
  ColorPerfilAjusteId,
  DEFAULT_VIDRIO_CLARO6_M2,
  getAjusteColorPerfilPct,
  LINEAS_CONFIG,
  VIDRIOS_CONFIG,
  VidrioId,
} from './alumineroLogic';
import { getAcabadoCurrentPrice } from './tallerTools';
import type { TallerConfig } from './storageHelpers';

export type ClienteAperturaId = 'corrediza' | 'proyeccion';

export interface PresupuestoAcabadosConfig {
  colorBase: ColorId;
  vidrioBase: VidrioId;
  aperturaBase: ClienteAperturaId;
  coloresExtraM2: Record<ColorId, number>;
  coloresAjustePct?: Partial<Record<ColorPerfilAjusteId, number>>;
  coloresExtraPorPct?: boolean;
  tarifasBase?: Record<string, number>;
  descDistribuidorPct?: number;
  utilidadManoObraPct?: number;
  vidriosPrecioM2: Record<VidrioId, number>;
  vidriosAdicionalesPrecioM2?: {
    esmerilado6: number;
    reflecta6: number;
    templado: number;
  };
  aperturaDeltaUnidad: Record<ClienteAperturaId, number>;
}

export interface PresupuestoAcabadosSeleccion {
  color: ColorId;
  vidrio: VidrioId;
  apertura: ClienteAperturaId;
  colorLabel: string;
  vidrioLabel: string;
  aperturaLabel: string;
}

export const CLIENTE_COLOR_OPTIONS: Array<{
  id: ColorId;
  label: string;
  corto: string;
  swatch: string;
}> = [
  { id: 'natural', label: COLORES_CONFIG.natural.nombre, corto: COLORES_CONFIG.natural.corto, swatch: COLORES_CONFIG.natural.swatch },
  { id: 'blanco', label: COLORES_CONFIG.blanco.nombre, corto: COLORES_CONFIG.blanco.corto, swatch: COLORES_CONFIG.blanco.swatch },
  { id: 'negro', label: COLORES_CONFIG.negro.nombre, corto: COLORES_CONFIG.negro.corto, swatch: COLORES_CONFIG.negro.swatch },
  { id: 'madera', label: COLORES_CONFIG.madera.nombre, corto: COLORES_CONFIG.madera.corto, swatch: COLORES_CONFIG.madera.swatch },
];

export const CLIENTE_VIDRIO_OPTIONS: Array<{
  id: VidrioId;
  label: string;
  corto: string;
  swatch: string;
}> = [
  { id: 'claro4', label: VIDRIOS_CONFIG.claro4.nombre, corto: 'Claro 4 mm', swatch: VIDRIOS_CONFIG.claro4.swatch },
  { id: 'claro6', label: VIDRIOS_CONFIG.claro6.nombre, corto: 'Claro 6 mm', swatch: VIDRIOS_CONFIG.claro6.swatch },
  { id: 'filtrasol6', label: VIDRIOS_CONFIG.filtrasol6.nombre, corto: 'Filtrasol 6 mm', swatch: VIDRIOS_CONFIG.filtrasol6.swatch },
  { id: 'tintex6', label: VIDRIOS_CONFIG.tintex6.nombre, corto: 'Tintex 6 mm', swatch: VIDRIOS_CONFIG.tintex6.swatch },
];

export const CLIENTE_APERTURA_OPTIONS: Array<{
  id: ClienteAperturaId;
  label: string;
}> = [
  { id: 'corrediza', label: 'Corrediza' },
  { id: 'proyeccion', label: 'Proyección' },
];

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function normalizeClienteColor(raw: unknown): ColorId {
  return raw === 'blanco' || raw === 'negro' || raw === 'madera' ? raw : 'natural';
}

export function normalizeClienteVidrio(raw: unknown): VidrioId {
  return raw === 'claro4' || raw === 'filtrasol6' || raw === 'tintex6' ? raw : 'claro6';
}

export function normalizeClienteApertura(raw: unknown): ClienteAperturaId {
  return raw === 'proyeccion' ? 'proyeccion' : 'corrediza';
}

export function getClienteAperturaLabel(apertura: ClienteAperturaId): string {
  return apertura === 'proyeccion' ? 'Proyección' : 'Corrediza';
}

export function getAperturaOriginalLabel(apertura?: string | null): string {
  const norm = String(apertura || '')
    .trim()
    .toLowerCase();
  if (norm === 'fija' || norm === 'fijo') return 'Fija';
  if (norm === 'abatible') return 'Abatible';
  if (norm === 'oscilobatiente') return 'Oscilobatiente';
  if (norm === 'proyeccion' || norm === 'proyección') return 'Proyección';
  if (norm === 'banderola') return 'Banderola';
  if (norm === 'guillotina') return 'Guillotina';
  if (norm === 'plegable') return 'Plegable';
  if (norm === 'proteccion' || norm === 'protección') return 'Fija con Protección';
  if (norm === 'corrediza') return 'Corrediza';
  return '';
}

export interface PartidaAperturaSwitchInput {
  admiteCambioApertura?: boolean;
  aperturaOriginal?: string | null;
  apertura?: string | null;
  categoria?: string | null;
  lineaId?: string | null;
  linea?: string | null;
  lineaNombre?: string | null;
  titulo?: string | null;
  detalle?: string | null;
}

/**
 * Determina si una partida admite cambio global entre Corrediza y Proyección
 * desde el selector interactivo del cliente (?cot=...).
 * Respeta siempre ventanas fijas, abatibles puras, puertas, canceles y mosquiteros.
 */
export function canPartidaSwitchCorredizaProyeccion(item: PartidaAperturaSwitchInput): boolean {
  if (item.admiteCambioApertura === false) return false;
  if (item.admiteCambioApertura === true) return true;

  const categoria = String(item.categoria || '')
    .trim()
    .toLowerCase();
  if (categoria === 'puertas') return false;

  const lineaKey = String(item.lineaId || item.linea || '')
    .trim()
    .toLowerCase();
  if (
    lineaKey.startsWith('puerta-') ||
    lineaKey.startsWith('cancel-') ||
    lineaKey.startsWith('mosq-') ||
    lineaKey.includes('fija') ||
    lineaKey.includes('abatible')
  ) {
    return false;
  }

  const rawApertura = String(item.aperturaOriginal ?? item.apertura ?? '')
    .trim()
    .toLowerCase();
  if (rawApertura) {
    return rawApertura === 'corrediza' || rawApertura === 'proyeccion' || rawApertura === 'proyección';
  }

  const combined = `${item.titulo || ''} ${item.detalle || ''} ${item.lineaNombre || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const hasSwitchableKeyword = /\b(corrediz[ao]s?|proyecci?on|proyectante)\b/i.test(combined);
  if (hasSwitchableKeyword) return true;

  const isNonSwitchableText =
    /\b(ventana\s+fija|vidrio\s+fijo|panel\s+fijo|hoja\s+fija|canc[e]?l\s+fijo|fija\b|abatibles?|oscilobatientes?|puertas?|mosquiteros?|banderolas?|guillotinas?|plegables?|cancel\s+de\s+bano|cancel\s+bano)\b/i.test(
      combined
    );
  if (isNonSwitchableText) return false;

  return true;
}

export function inferNonSwitchableAperturaLabel(item: PartidaAperturaSwitchInput): string {
  const explicit = getAperturaOriginalLabel(item.aperturaOriginal ?? item.apertura);
  if (explicit && explicit !== 'Corrediza' && explicit !== 'Proyección') {
    return explicit;
  }
  const combined = `${item.titulo || ''} ${item.detalle || ''} ${item.lineaNombre || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/\boscilobatiente/i.test(combined)) return 'Oscilobatiente';
  if (/\babatible/i.test(combined)) return 'Abatible';
  if (/\bbanderola/i.test(combined)) return 'Banderola';
  if (/\bguillotina/i.test(combined)) return 'Guillotina';
  if (/\bplegable/i.test(combined)) return 'Plegable';
  if (/\b(puerta|cancel|mosquitero)/i.test(combined)) return '';
  if (/\bfij[ao]\b/i.test(combined)) return 'Fija';
  return explicit || '';
}


/**
 * Construye una fotografía ligera de los precios existentes en Mi Taller
 * (acabados, vidrios y herrajes de corrediza/proyección) sin tocar el motor
 * de cálculo principal del taller.
 */
export function buildAcabadosConfigFromTaller(params: {
  taller: Pick<
    TallerConfig,
    | 'precioListaTramo'
    | 'preciosPorAcabado'
    | 'ajustesColorPerfilPct'
    | 'tarifasBase'
    | 'rellenoPreciosM2'
    | 'herrajesPrecios'
    | 'utilidadManoObraPct'
  > & {
    descDistribuidorPct?: number;
  };
  colorBase?: unknown;
  vidrioBase?: unknown;
  aperturaBase?: unknown;
}): PresupuestoAcabadosConfig {
  const { taller } = params;
  const utilidadPct =
    typeof taller.utilidadManoObraPct === 'number' && Number.isFinite(taller.utilidadManoObraPct)
      ? Math.max(0, Math.min(300, taller.utilidadManoObraPct))
      : 35;
  const descDistribuidorPct =
    typeof taller.descDistribuidorPct === 'number' && Number.isFinite(taller.descDistribuidorPct)
      ? Math.max(0, Math.min(80, taller.descDistribuidorPct))
      : undefined;
  const factorUtilidad = 1 + utilidadPct / 100;

  const rellenoPrices = taller.rellenoPreciosM2 || {};
  const resolveVidrioM2 = (rellenoKey: string, fallback: number, altKeys?: string[]): number => {
    const direct = rellenoPrices[rellenoKey];
    if (typeof direct === 'number' && Number.isFinite(direct) && direct >= 0) {
      return round2(direct);
    }
    if (altKeys) {
      for (const k of altKeys) {
        const alt = rellenoPrices[k];
        if (typeof alt === 'number' && Number.isFinite(alt) && alt >= 0) {
          return round2(alt);
        }
      }
    }
    return fallback;
  };

  const claro6M2 = resolveVidrioM2('flot-claro__6', DEFAULT_VIDRIO_CLARO6_M2);
  const customAjustesPct = taller.ajustesColorPerfilPct || {};
  const coloresAjustePct: Record<ColorPerfilAjusteId, number> = {
    natural: getAjusteColorPerfilPct('natural', customAjustesPct),
    blanco: getAjusteColorPerfilPct('blanco', customAjustesPct),
    negro: getAjusteColorPerfilPct('negro', customAjustesPct),
    bronce: getAjusteColorPerfilPct('bronce', customAjustesPct),
    madera: getAjusteColorPerfilPct('madera', customAjustesPct),
  };

  const sanitizedTarifasBase: Record<string, number> = {};
  for (const [lineaKey, val] of Object.entries(taller.tarifasBase || {})) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      sanitizedTarifasBase[lineaKey] = round2(val);
    }
  }

  const refTarifaM2 =
    typeof taller.tarifasBase?.['3'] === 'number' && Number.isFinite(taller.tarifasBase['3']) && taller.tarifasBase['3'] > 0
      ? taller.tarifasBase['3']
      : LINEAS_CONFIG['3'].tarifaBaseDefault;
  const refPerfilBaseM2 = Math.max(0, refTarifaM2 - claro6M2);

  const customAcabados = taller.preciosPorAcabado || {};
  const hasAnyExplicitPct = (['blanco', 'negro', 'bronce', 'madera'] as const).some(
    (c) => typeof customAjustesPct[c] === 'number' && Number.isFinite(customAjustesPct[c])
  );
  const hasAnyCustomAcabadoOnly =
    !hasAnyExplicitPct &&
    (['blanco', 'negro', 'madera'] as const).some(
      (c) => typeof customAcabados[c] === 'number' && Number.isFinite(customAcabados[c]) && (customAcabados[c] as number) > 0
    );
  const naturalTramoPrice = getAcabadoCurrentPrice('natural', taller.precioListaTramo, customAcabados);
  const resolveColorExtraM2 = (colorId: ColorId): number => {
    const hasExplicitPct =
      typeof customAjustesPct[colorId] === 'number' &&
      Number.isFinite(customAjustesPct[colorId]) &&
      (customAjustesPct[colorId] as number) >= 0;
    if (hasExplicitPct) {
      return round2(Math.max(0, refPerfilBaseM2 * ((customAjustesPct[colorId] as number) / 100)));
    }
    if (colorId === 'natural') return 0;
    const customVal = customAcabados[colorId];
    if (typeof customVal === 'number' && Number.isFinite(customVal) && customVal > 0) {
      const colorTramoPrice = getAcabadoCurrentPrice(colorId, taller.precioListaTramo, customAcabados);
      const diffTramo = colorTramoPrice - naturalTramoPrice;
      return round2(Math.max(0, diffTramo * factorUtilidad));
    }
    return round2(Math.max(0, refPerfilBaseM2 * (coloresAjustePct[colorId] / 100)));
  };

  const herrajes = taller.herrajesPrecios || {};
  const precioHerraje = (id: string, fallback: number): number => {
    const val = herrajes[id];
    return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : fallback;
  };
  const costoHerrajeCorrediza =
    precioHerraje('carretilla_ventana', 45) * 2 + precioHerraje('jaladera_ventana', 95) + 35;
  const costoHerrajeProyeccion =
    precioHerraje('brazo_proyeccion', 110) * 2 +
    precioHerraje('manija_proyeccion', 95) +
    4 * precioHerraje('escuadra_armado', 18);
  const proyeccionDeltaUnidad = round2((costoHerrajeProyeccion - costoHerrajeCorrediza) * factorUtilidad);

  return {
    colorBase: normalizeClienteColor(params.colorBase),
    vidrioBase: normalizeClienteVidrio(params.vidrioBase),
    aperturaBase: normalizeClienteApertura(params.aperturaBase),
    coloresExtraM2: {
      natural: resolveColorExtraM2('natural'),
      blanco: resolveColorExtraM2('blanco'),
      negro: resolveColorExtraM2('negro'),
      madera: resolveColorExtraM2('madera'),
    },
    coloresAjustePct,
    coloresExtraPorPct: !hasAnyCustomAcabadoOnly,
    ...(Object.keys(sanitizedTarifasBase).length > 0 ? { tarifasBase: sanitizedTarifasBase } : {}),
    ...(descDistribuidorPct !== undefined ? { descDistribuidorPct } : {}),
    utilidadManoObraPct: utilidadPct,
    vidriosPrecioM2: {
      claro4: resolveVidrioM2('flot-claro__4', 270),
      claro6: claro6M2,
      filtrasol6: resolveVidrioM2('flot-filtrasol__6', 520),
      tintex6: resolveVidrioM2('flot-tintex__6', 540),
    },
    vidriosAdicionalesPrecioM2: {
      esmerilado6: resolveVidrioM2('temp-esmerilado__6', 780),
      reflecta6: resolveVidrioM2('flot-reflecta-azul__6', 950, [
        'flot-reflecta-ambar__6',
        'flot-reflecta-verde__6',
      ]),
      templado: resolveVidrioM2('temp-claro__9.5', 1450),
    },
    aperturaDeltaUnidad: {
      corrediza: 0,
      proyeccion: proyeccionDeltaUnidad,
    },
  };
}

export function buildAcabadosSeleccion(params: {
  color: ColorId;
  vidrio: VidrioId;
  apertura: ClienteAperturaId;
}): PresupuestoAcabadosSeleccion {
  return {
    color: params.color,
    vidrio: params.vidrio,
    apertura: params.apertura,
    colorLabel: COLORES_CONFIG[params.color]?.corto || params.color,
    vidrioLabel: VIDRIOS_CONFIG[params.vidrio]?.nombre || params.vidrio,
    aperturaLabel: getClienteAperturaLabel(params.apertura),
  };
}

/**
 * Reglas puras para el rastreo de vistas en el enlace público ?cot=...
 * Ignora al administrador logueado y evita dobles conteos dentro de la misma carga.
 */
export function shouldTrackInteractiveQuoteView(params: {
  quoteId?: string | null;
  isAdminLoggedIn: boolean;
  alreadyTrackedIds?: ReadonlySet<string> | null;
}): boolean {
  const id = String(params.quoteId || '').trim();
  if (!id) return false;
  if (params.isAdminLoggedIn) return false;
  if (params.alreadyTrackedIds && params.alreadyTrackedIds.has(id)) return false;
  return true;
}

export function formatQuoteViewsLabel(vistas?: number | null): string {
  const count = typeof vistas === 'number' && Number.isFinite(vistas) ? Math.floor(vistas) : 0;
  if (count <= 0) return '';
  return count === 1 ? 'Vista 1 vez' : `Vista ${count} veces`;
}

export function formatQuoteViewDate(ts?: number | null): string {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return '';
  try {
    return new Date(ts).toLocaleString('es-MX', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export interface QuoteViewsBadgeInfo {
  count: number;
  isOpened: boolean;
  label: string;
  ultimaVistaLabel: string;
}

export function formatQuoteViewsBadge(
  vistas?: number | null,
  ultimaVista?: number | null
): QuoteViewsBadgeInfo {
  const count =
    typeof vistas === 'number' && Number.isFinite(vistas) && vistas > 0
      ? Math.floor(vistas)
      : 0;
  const isOpened = count >= 1;
  return {
    count,
    isOpened,
    label: isOpened ? `👁️ ${formatQuoteViewsLabel(count)}` : '👁️ Sin abrir',
    ultimaVistaLabel: isOpened ? formatQuoteViewDate(ultimaVista) : '',
  };
}
