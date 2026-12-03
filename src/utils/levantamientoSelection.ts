import {
  getLeafTokenLabel,
  LevantamientoPieza,
  LevantamientoUnidad,
  parseLeafTokens,
  SketchHojaDetalle,
} from './levantamientoLogic';

export type BlueprintLeafKind = 'O' | 'X' | 'A' | 'P' | 'AI' | 'AD';

export interface BlueprintLeafSpec {
  code: BlueprintLeafKind;
  label: string;
  arrowDir?: 'left' | 'right';
  anchoCm?: number;
}

/**
 * Parsea la distribución de hojas (ej. "O-X", "X-O", "O-X-O", "X-X", "P", "O-P", "AI", "AD", "O-AI-AD", "O")
 * o un arreglo detallado `hojasDetalle` con anchos individuales (ej. [{ tipo: 'AI', ancho: 146 }, { tipo: 'AD', ancho: 90 }])
 * para construir un plano técnico limpio con flechas de corrediza y triángulos de proyección/abatible.
 */
export function parseHojasBlueprint(
  hojasRaw?: string,
  tipo?: string,
  hojasDetalle?: SketchHojaDetalle[] | null
): BlueprintLeafSpec[] {
  const t = (tipo || '').toLowerCase();
  const detailList = Array.isArray(hojasDetalle) ? hojasDetalle.slice(0, 6) : [];
  const tokens =
    detailList.length > 0 ? detailList.map((h) => h.tipo) : parseLeafTokens(hojasRaw);

  if (tokens.length > 0) {
    const sliced = tokens.slice(0, 6);
    return sliced.map((tok, idx) => {
      const anchoCm = detailList[idx]?.ancho && detailList[idx].ancho > 0 ? detailList[idx].ancho : undefined;
      if (tok === 'O') {
        return { code: 'O', label: getLeafTokenLabel('O'), anchoCm };
      }
      if (tok === 'P') {
        return { code: 'P', label: getLeafTokenLabel('P'), anchoCm };
      }
      if (tok === 'AI') {
        return { code: 'AI', label: getLeafTokenLabel('AI'), arrowDir: 'right', anchoCm };
      }
      if (tok === 'AD') {
        return { code: 'AD', label: getLeafTokenLabel('AD'), arrowDir: 'left', anchoCm };
      }
      // Determinar dirección intuitiva de la flecha de corrediza:
      const leftTok = idx > 0 ? sliced[idx - 1] : null;
      const rightTok = idx < sliced.length - 1 ? sliced[idx + 1] : null;
      let arrowDir: 'left' | 'right' = idx >= Math.floor(sliced.length / 2) ? 'left' : 'right';
      if (leftTok === 'O' && rightTok !== 'O') {
        arrowDir = 'left';
      } else if (rightTok === 'O' && leftTok !== 'O') {
        arrowDir = 'right';
      }
      return { code: 'X', label: getLeafTokenLabel('X'), arrowDir, anchoCm };
    });
  }

  if (t.includes('fija')) {
    return [{ code: 'O', label: 'Fijo' }];
  }
  if (t.includes('proyecc')) {
    return [{ code: 'P', label: 'Proyección' }];
  }
  if (t.includes('abatible') || t.includes('puerta') || t.includes('mosquitero')) {
    return [{ code: 'A', label: t.includes('puerta') ? 'Puerta' : 'Abatible' }];
  }
  // Por defecto para ventanas corredizas o canceles: O-X (fija + corrediza)
  return [
    { code: 'O', label: 'Fijo' },
    { code: 'X', label: 'Corrediza', arrowDir: 'left' },
  ];
}

/**
 * Calcula los anchos proporcionales en píxeles dentro de `totalWidth` a partir de las medidas
 * reales de cada hoja (ej. [146, 90]), garantizando un mínimo legible por sección.
 */
export function computeProportionalLeafWidths(
  leaves: BlueprintLeafSpec[],
  totalWidth: number
): number[] {
  const count = Math.max(1, leaves.length);
  const allHavePositiveWidth = leaves.every((l) => typeof l.anchoCm === 'number' && l.anchoCm > 0);
  if (!allHavePositiveWidth) {
    return leaves.map(() => totalWidth / count);
  }
  const sum = leaves.reduce((acc, l) => acc + (l.anchoCm || 0), 0);
  if (sum <= 0) {
    return leaves.map(() => totalWidth / count);
  }
  const minW = Math.min(totalWidth / count, Math.max(18, totalWidth * 0.14));
  const raw = leaves.map((l) => Math.max(minW, (totalWidth * (l.anchoCm || 0)) / sum));
  const rawSum = raw.reduce((a, b) => a + b, 0);
  return raw.map((w) => (w * totalWidth) / rawSum);
}

/**
 * Formatea una cota arquitectónica limpia para mostrar en el dibujo digitalizado
 * (ej. "132 cm", "147.9 cm", "1,500 mm", "1.32 m").
 */
export function formatCotaMedida(cm: number, unit: LevantamientoUnidad | 'mm' = 'cm'): string {
  const safe = Number.isFinite(cm) && cm > 0 ? cm : 0;
  if (unit === 'mm') {
    const mm = Math.round(safe * 10);
    return `${mm.toLocaleString('en-US')} mm`;
  }
  if (unit === 'm') {
    const m = Math.round((safe / 100) * 1000) / 1000;
    return `${Number(m.toFixed(3))} m`;
  }
  const rounded = Math.round(safe * 10) / 10;
  return `${Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)} cm`;
}

/**
 * Sincroniza la lista de IDs seleccionados para corte al agregar o eliminar piezas.
 * - Conserva únicamente IDs que aún existen en `piezas`.
 * - Marca automáticamente cualquier ID nuevo especificado en `autoSelectNewIds`.
 */
export function syncSelectedPiezaIds(
  prevSelected: string[],
  piezas: Pick<LevantamientoPieza, 'id'>[],
  autoSelectNewIds: string[] = []
): string[] {
  const validSet = new Set(piezas.map((p) => p.id));
  const nextSet = new Set<string>();
  for (const id of prevSelected) {
    if (validSet.has(id)) nextSet.add(id);
  }
  for (const id of autoSelectNewIds) {
    if (validSet.has(id)) nextSet.add(id);
  }
  return piezas.map((p) => p.id).filter((id) => nextSet.has(id));
}

/** Alterna la selección de una pieza específica (selección múltiple). */
export function togglePiezaSelection(selectedIds: string[], id: string): string[] {
  if (selectedIds.includes(id)) {
    return selectedIds.filter((item) => item !== id);
  }
  return [...selectedIds, id];
}

/**
 * Si no están todas seleccionadas, selecciona todas.
 * Si ya están todas seleccionadas, desmarca todas (Ninguna).
 */
export function toggleSelectAllPiezas(
  selectedIds: string[],
  piezas: Pick<LevantamientoPieza, 'id'>[]
): string[] {
  if (piezas.length === 0) return [];
  const selectedSet = new Set(selectedIds);
  const allSelected = piezas.every((p) => selectedSet.has(p.id));
  if (allSelected) return [];
  return piezas.map((p) => p.id);
}

/** Filtra estrictamente las piezas marcadas con círculo ✓ para calcular los tramos de 6.10 m. */
export function filterSelectedPiezasForCut(
  piezas: LevantamientoPieza[],
  selectedIds: string[]
): LevantamientoPieza[] {
  if (piezas.length === 0 || selectedIds.length === 0) return [];
  const selectedSet = new Set(selectedIds);
  return piezas.filter((p) => selectedSet.has(p.id));
}
