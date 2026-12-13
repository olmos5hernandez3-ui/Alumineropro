import { LEV_MAX_CM, LEV_MIN_CM } from './alumineroLogic';
import {
  formatMedida,
  NormalizedSketchScanResult,
  SketchFijoSuperior,
} from './levantamientoLogic';

export type SketchEditUnit = 'cm' | 'mm' | 'm';

export const SKETCH_EDIT_UNITS: ReadonlyArray<{ id: SketchEditUnit; label: string }> = [
  { id: 'cm', label: 'cm' },
  { id: 'mm', label: 'mm' },
  { id: 'm', label: 'm' },
];

export const SKETCH_MAX_CM = LEV_MAX_CM; // 1200 cm (12 m)
export const SKETCH_MIN_CM = LEV_MIN_CM; // 15 cm

/**
 * Convierte centímetros a la unidad seleccionada para mostrar en el campo editable.
 */
export function convertCmToSketchUnit(cm: number | null | undefined, unit: SketchEditUnit): string {
  if (cm === null || cm === undefined || !Number.isFinite(cm) || cm <= 0) return '';
  if (unit === 'mm') {
    return String(Math.round(cm * 10));
  }
  if (unit === 'm') {
    const meters = Math.round((cm / 100) * 10000) / 10000;
    return String(Number(meters.toFixed(4)));
  }
  const rounded = Math.round(cm * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Convierte un valor numérico ingresado en cm, mm o m hacia centímetros (unidad interna).
 */
export function convertSketchUnitToCm(raw: string | number | null | undefined, unit: SketchEditUnit): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const cleaned = String(raw).trim().replace(',', '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;

  let cm = num;
  if (unit === 'mm') {
    cm = num / 10;
  } else if (unit === 'm') {
    cm = num * 100;
  }
  const rounded = Math.round(cm * 100) / 100;
  return rounded > 0 ? rounded : null;
}

/**
 * Convierte el texto mostrado en un input al cambiar de unidad (cm ↔ mm ↔ m).
 * Si `allowMeterAutokeep` está activo y el usuario escribió un valor en escala de metros (<= 12)
 * mientras estaba en `cm` antes de pulsar `m` (ej. escribió "5.58" y luego tocó "m"),
 * conserva "5.58" para interpretarlo como 5.58 m (558 cm) en lugar de 0.0558 m.
 */
export function convertUnitDisplayValue(
  raw: string,
  fromUnit: SketchEditUnit,
  toUnit: SketchEditUnit,
  options?: { allowMeterAutokeep?: boolean }
): string {
  if (fromUnit === toUnit) return raw;
  const cleaned = String(raw || '').trim().replace(',', '.');
  if (!cleaned) return '';
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return '';
  if (options?.allowMeterAutokeep && fromUnit === 'cm' && toUnit === 'm' && num > 0 && num <= 12) {
    return String(Number(num.toFixed(4)));
  }
  const cm = convertSketchUnitToCm(cleaned, fromUnit);
  if (cm === null) return '';
  return convertCmToSketchUnit(cm, toUnit);
}

export interface SketchDimensionPatch {
  anchoCm?: number | null;
  altoCm?: number | null;
  fijoSuperiorAltoCm?: number | null;
  fijoInferiorAltoCm?: number | null;
}

export interface SketchDimensionValidation {
  valid: boolean;
  error: string | null;
}

/**
 * Valida las medidas editadas de un croquis IA (rango permitido 15 cm a 1,200 cm = 12 m)
 * y verifica que la suma de fijos superior + inferior sea menor al alto total.
 */
export function validateSketchCardDimensions(
  anchoCm: number | null | undefined,
  altoCm: number | null | undefined,
  fijoSuperiorAltoCm?: number | null,
  fijoInferiorAltoCm?: number | null
): SketchDimensionValidation {
  if (!anchoCm || !altoCm || anchoCm <= 0 || altoCm <= 0) {
    return { valid: false, error: 'Ingresa ancho y alto mayores a 0 cm.' };
  }
  if (anchoCm < SKETCH_MIN_CM || altoCm < SKETCH_MIN_CM) {
    return {
      valid: false,
      error: `Medida menor al mínimo (${SKETCH_MIN_CM} cm). Verifica la unidad seleccionada.`,
    };
  }
  if (anchoCm > SKETCH_MAX_CM || altoCm > SKETCH_MAX_CM) {
    return {
      valid: false,
      error: `Medida fuera de rango: el máximo permitido es ${SKETCH_MAX_CM.toLocaleString('es-MX')} cm (12 m).`,
    };
  }
  const sup = fijoSuperiorAltoCm && fijoSuperiorAltoCm > 0 ? fijoSuperiorAltoCm : 0;
  const inf = fijoInferiorAltoCm && fijoInferiorAltoCm > 0 ? fijoInferiorAltoCm : 0;
  if (sup + inf >= altoCm) {
    return {
      valid: false,
      error: `Los fijos (${formatMedida(sup + inf)} cm) deben ser menores al alto total (${formatMedida(altoCm)} cm).`,
    };
  }
  return { valid: true, error: null };
}

function buildFijoObj(
  altoCm: number | null | undefined,
  prev?: SketchFijoSuperior
): SketchFijoSuperior {
  const safe = altoCm !== null && altoCm !== undefined && Number.isFinite(altoCm) && altoCm > 0
    ? Math.round(altoCm * 10) / 10
    : 0;
  if (safe <= 0) {
    return { activo: false, alto: 0, divisiones: 0 };
  }
  return {
    activo: true,
    alto: safe,
    divisiones: prev && prev.divisiones >= 1 ? prev.divisiones : 1,
  };
}

/**
 * Aplica cambios directos de ancho, alto, fijo superior y/o fijo inferior a un croquis detectado por IA,
 * recalculando sus medidas en mm, notas y resumen corto.
 */
export function applySketchDimensionEdit<T extends NormalizedSketchScanResult>(
  item: T,
  patch: SketchDimensionPatch
): T {
  const nextAnchoCm = patch.anchoCm !== undefined ? patch.anchoCm : item.anchoCm;
  const nextAltoCm = patch.altoCm !== undefined ? patch.altoCm : item.altoCm;
  const nextFijoSup =
    patch.fijoSuperiorAltoCm !== undefined
      ? buildFijoObj(patch.fijoSuperiorAltoCm, item.fijoSuperior)
      : item.fijoSuperior || { activo: false, alto: 0, divisiones: 0 };
  const nextFijoInf =
    patch.fijoInferiorAltoCm !== undefined
      ? buildFijoObj(patch.fijoInferiorAltoCm, item.fijoInferior)
      : item.fijoInferior || { activo: false, alto: 0, divisiones: 0 };

  const nextAnchoMm = nextAnchoCm !== null && nextAnchoCm > 0 ? Math.round(nextAnchoCm * 10) : null;
  const nextAltoMm = nextAltoCm !== null && nextAltoCm > 0 ? Math.round(nextAltoCm * 10) : null;

  const dimsSummary =
    nextAnchoCm && nextAltoCm
      ? `${formatMedida(nextAnchoCm)} × ${formatMedida(nextAltoCm)} cm (${nextAnchoMm} × ${nextAltoMm} mm)`
      : 'Medidas por confirmar';

  const fijoTags: string[] = [];
  if (nextFijoSup.activo) {
    fijoTags.push(`Fijo sup. ${formatMedida(nextFijoSup.alto)} cm`);
  }
  if (nextFijoInf.activo) {
    fijoTags.push(`Fijo inf. ${formatMedida(nextFijoInf.alto)} cm`);
  }

  const notasBaseParts: string[] = [];
  if (nextFijoSup.activo) {
    notasBaseParts.push(`Fijo superior ${formatMedida(nextFijoSup.alto)} cm`);
  }
  if (nextFijoInf.activo) {
    notasBaseParts.push(`Fijo inferior ${formatMedida(nextFijoInf.alto)} cm`);
  }
  if (item.hojasDistribucion) {
    notasBaseParts.push(
      `Disposición ${item.hojasDistribucion} (${item.hojas} hoja${item.hojas === 1 ? '' : 's'})`
    );
  } else {
    notasBaseParts.push(`${item.hojas} hoja${item.hojas === 1 ? '' : 's'}`);
  }

  const nextNotas = `Croquis IA: ${notasBaseParts.join(' · ')}`;
  const nextResumen = `${item.tipo} · ${dimsSummary}${item.hojasDistribucion ? ` · ${item.hojasDistribucion}` : ''}${
    fijoTags.length > 0 ? ` · ${fijoTags.join(' · ')}` : ''
  }`;

  return {
    ...item,
    anchoCm: nextAnchoCm,
    altoCm: nextAltoCm,
    anchoMm: nextAnchoMm,
    altoMm: nextAltoMm,
    fijoSuperior: nextFijoSup,
    fijoInferior: nextFijoInf,
    notasFormateadas: nextNotas,
    resumenCorto: nextResumen,
  };
}
