import type { LineaId } from './alumineroLogic';

export interface DimensionLimitSpec {
  maxAnchoCm: number;
  maxAltoCm: number;
  serieNombre: string;
  sugerenciaSerie: string;
}

export interface DimensionLimitWarning {
  isWarning: boolean;
  exceedsWidth: boolean;
  exceedsHeight: boolean;
  anchoCm: number;
  altoCm: number;
  maxAnchoCm: number;
  maxAltoCm: number;
  serieNombre: string;
  sugerenciaSerie: string;
  titulo: string;
  mensaje: string;
  detalleCotas: string;
}

export const DIMENSION_LIMITS_BY_LINEA: Record<LineaId, DimensionLimitSpec> = {
  '2': {
    maxAnchoCm: 140,
    maxAltoCm: 140,
    serieNombre: 'Línea 2"',
    sugerenciaSerie: 'Línea Nacional 3" o Serie 1400',
  },
  '3': {
    maxAnchoCm: 240,
    maxAltoCm: 240,
    serieNombre: 'Línea Nacional 3"',
    sugerenciaSerie: 'Serie 1400, EuroAlum 3800 o Línea Europea',
  },
  '1400': {
    maxAnchoCm: 260,
    maxAltoCm: 240,
    serieNombre: 'Línea 1400 (Serie 1400)',
    sugerenciaSerie: 'EuroAlum 3800 o perfil con refuerzo estructural',
  },
  europea: {
    maxAnchoCm: 260,
    maxAltoCm: 240,
    serieNombre: 'Línea Europea',
    sugerenciaSerie: 'EuroAlum 3800 o poste intermedio reforzado',
  },
  'euroalum-2500': {
    maxAnchoCm: 240,
    maxAltoCm: 220,
    serieNombre: 'EuroAlum 2500 (45°)',
    sugerenciaSerie: 'EuroAlum 2800 o EuroAlum 3800',
  },
  'euroalum-2800': {
    maxAnchoCm: 260,
    maxAltoCm: 240,
    serieNombre: 'EuroAlum 2800 (90°)',
    sugerenciaSerie: 'EuroAlum 3800 o división con fijo superior',
  },
  'euroalum-3800': {
    maxAnchoCm: 300,
    maxAltoCm: 260,
    serieNombre: 'EuroAlum 3800 (90°)',
    sugerenciaSerie: 'división modular con poste estructural reforzado',
  },
  'cancel-bano': {
    maxAnchoCm: 200,
    maxAltoCm: 210,
    serieNombre: 'Cancel para Baño',
    sugerenciaSerie: 'cristal templado con riel de acero inoxidable o refuerzo superior',
  },
  'mosq-fijo': {
    maxAnchoCm: 150,
    maxAltoCm: 210,
    serieNombre: 'Mosquitero Fijo',
    sugerenciaSerie: 'travesaño intermedio de refuerzo',
  },
  'mosq-corredizo': {
    maxAnchoCm: 150,
    maxAltoCm: 210,
    serieNombre: 'Mosquitero Corredizo',
    sugerenciaSerie: 'bastidor reforzado con travesaño central',
  },
  'mosq-abatible': {
    maxAnchoCm: 110,
    maxAltoCm: 220,
    serieNombre: 'Mosquitero Abatible',
    sugerenciaSerie: 'perfil perimetral reforzado o dividir en dos hojas',
  },
  'puerta-2': {
    maxAnchoCm: 110,
    maxAltoCm: 220,
    serieNombre: 'Puerta Línea 2" Pesada',
    sugerenciaSerie: 'Puerta Batiente 3" o Puerta Línea Europea',
  },
  'puerta-abatible': {
    maxAnchoCm: 120,
    maxAltoCm: 240,
    serieNombre: 'Puerta Batiente 3"',
    sugerenciaSerie: 'Puerta Línea Europea o doble hoja con fijo superior',
  },
  'puerta-europea': {
    maxAnchoCm: 130,
    maxAltoCm: 250,
    serieNombre: 'Puerta Línea Europea',
    sugerenciaSerie: 'doble hoja o fijo superior/lateral de refuerzo',
  },
};

export const DIMENSION_LIMITS_BY_MODULACION_SERIE: Record<string, DimensionLimitSpec> = {
  'u-light': {
    maxAnchoCm: 140,
    maxAltoCm: 140,
    serieNombre: 'Corrediza Ligera (U-Light)',
    sugerenciaSerie: 'Línea Nacional 3" o Serie 1400',
  },
  'c-light': {
    maxAnchoCm: 140,
    maxAltoCm: 140,
    serieNombre: 'Corrediza Ligera (C-Light)',
    sugerenciaSerie: 'Línea Nacional 3" o Serie 1400',
  },
  'linea-2': {
    maxAnchoCm: 140,
    maxAltoCm: 140,
    serieNombre: 'Línea 2"',
    sugerenciaSerie: 'Línea Nacional 3" o Serie 1400',
  },
  'linea-3': {
    maxAnchoCm: 240,
    maxAltoCm: 240,
    serieNombre: 'Línea 3"',
    sugerenciaSerie: 'Serie 1400, Serie 70/80 o Serie 100',
  },
  'serie-1400': {
    maxAnchoCm: 260,
    maxAltoCm: 240,
    serieNombre: 'Serie 1400',
    sugerenciaSerie: 'Serie 80 o Serie 100 monumental',
  },
  'serie-70': {
    maxAnchoCm: 260,
    maxAltoCm: 240,
    serieNombre: 'Serie 70',
    sugerenciaSerie: 'Serie 80 o Serie 100',
  },
  'serie-80': {
    maxAnchoCm: 280,
    maxAltoCm: 250,
    serieNombre: 'Serie 80',
    sugerenciaSerie: 'Serie 100 o refuerzo estructural',
  },
  'serie-4600': {
    maxAnchoCm: 320,
    maxAltoCm: 260,
    serieNombre: 'Serie 4600 Monumental',
    sugerenciaSerie: 'Serie 100 o división modular con poste reforzado',
  },
  'serie-100': {
    maxAnchoCm: 320,
    maxAltoCm: 270,
    serieNombre: 'Serie 100',
    sugerenciaSerie: 'división modular con poste reforzado',
  },
};

function formatMeters(cm: number): string {
  return (cm / 100).toFixed(2);
}

/**
 * Evaluates whether captured width or height exceeds standard recommended workshop
 * limits for the selected line/series. Strictly preventive & non-blocking.
 */
export function evaluatePreventiveDimensionWarning(params: {
  linea?: LineaId | string;
  modulacionSerieId?: string;
  anchoCm: number;
  altoCm: number;
  puertaHojas?: number;
}): DimensionLimitWarning | null {
  const ancho = Number(params.anchoCm);
  const alto = Number(params.altoCm);
  if (!Number.isFinite(ancho) || !Number.isFinite(alto) || (ancho <= 0 && alto <= 0)) {
    return null;
  }

  let spec: DimensionLimitSpec | undefined;
  if (params.modulacionSerieId && DIMENSION_LIMITS_BY_MODULACION_SERIE[params.modulacionSerieId]) {
    spec = DIMENSION_LIMITS_BY_MODULACION_SERIE[params.modulacionSerieId];
  } else if (params.linea && params.linea in DIMENSION_LIMITS_BY_LINEA) {
    spec = DIMENSION_LIMITS_BY_LINEA[params.linea as LineaId];
  } else if (params.linea && DIMENSION_LIMITS_BY_MODULACION_SERIE[params.linea]) {
    spec = DIMENSION_LIMITS_BY_MODULACION_SERIE[params.linea];
  }

  if (!spec) {
    spec = DIMENSION_LIMITS_BY_LINEA['3'];
  }

  // Double-leaf doors allow proportionally wider total clear opening before warning
  const isDoubleDoor =
    (params.linea === 'puerta-2' ||
      params.linea === 'puerta-abatible' ||
      params.linea === 'puerta-europea') &&
    Number(params.puertaHojas) >= 2;

  const maxAnchoCm = isDoubleDoor ? Math.round(spec.maxAnchoCm * 1.85) : spec.maxAnchoCm;
  const maxAltoCm = spec.maxAltoCm;

  const exceedsWidth = ancho > maxAnchoCm;
  const exceedsHeight = alto > maxAltoCm;

  if (!exceedsWidth && !exceedsHeight) {
    return null;
  }

  const exceededParts: string[] = [];
  if (exceedsWidth) {
    exceededParts.push(
      `Ancho ${formatMeters(ancho)} m (máx. sugerido ${formatMeters(maxAnchoCm)} m)`
    );
  }
  if (exceedsHeight) {
    exceededParts.push(
      `Alto ${formatMeters(alto)} m (máx. sugerido ${formatMeters(maxAltoCm)} m)`
    );
  }

  const detalleCotas = exceededParts.join(' · ');

  return {
    isWarning: true,
    exceedsWidth,
    exceedsHeight,
    anchoCm: ancho,
    altoCm: alto,
    maxAnchoCm,
    maxAltoCm,
    serieNombre: spec.serieNombre,
    sugerenciaSerie: spec.sugerenciaSerie,
    titulo: `Medida fuera de rango estándar para ${spec.serieNombre}`,
    mensaje: `⚠️ Medida fuera de rango estándar para esta línea (${detalleCotas}); considera reforzar perfil o cambiar a una serie más robusta (${spec.sugerenciaSerie}). Puedes continuar con el cálculo si así lo decides.`,
    detalleCotas,
  };
}
