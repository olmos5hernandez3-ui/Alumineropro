import {
  getLeafTokenLabel,
  LevantamientoPieza,
  LevantamientoUnidad,
  parseLeafTokens,
  SketchFijoSuperior,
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

export const CLEAN_TECHNICAL_SKETCH_MARKER = 'data-aluminero-clean-sketch="1"';

/**
 * Identifica si una data URL corresponde a un bosquejo técnico vectorial limpio
 * generado por Aluminero Pro (nunca una fotografía cruda de libreta).
 */
export function isCleanTechnicalSketchDataUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('data:image/svg+xml')) return false;
  try {
    const decoded = decodeURIComponent(trimmed);
    return decoded.includes(CLEAN_TECHNICAL_SKETCH_MARKER);
  } catch {
    return trimmed.includes('aluminero-clean-sketch');
  }
}

/**
 * Garantiza que nunca se guarde ni envíe a cotización la fotografía cruda de libreta
 * proveniente del Escáner IA. Si la pieza proviene del Escáner IA y la imagen no es
 * el bosquejo técnico digitalizado limpio, se descarta (o se sustituye por el SVG limpio).
 */
export function sanitizePartidaFotoDataUrl(
  url?: string | null,
  origenEscanerIa?: boolean
): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (origenEscanerIa && !isCleanTechnicalSketchDataUrl(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export interface CleanTechnicalSketchInput {
  anchoCm: number;
  altoCm: number;
  hojas?: string;
  tipo?: string;
  fijoSuperior?: SketchFijoSuperior | null;
  hojasDetalle?: SketchHojaDetalle[] | null;
  unit?: LevantamientoUnidad | 'mm';
}

function escapeXmlText(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Genera un SVG vectorial técnico limpio sobre fondo blanco (#FFFFFF) con cotas
 * arquitectónicas y nomenclaturas O, X, P, AI, AD (y fijo superior cuando aplique).
 */
export function buildCleanTechnicalSketchSvgString(input: CleanTechnicalSketchInput): string {
  const safeW = Number.isFinite(input.anchoCm) && input.anchoCm > 0 ? input.anchoCm : 120;
  const safeH = Number.isFinite(input.altoCm) && input.altoCm > 0 ? input.altoCm : 100;
  const unit = input.unit || 'cm';
  const leaves = parseHojasBlueprint(input.hojas, input.tipo, input.hojasDetalle);
  const hasFijoSuperior = Boolean(
    input.fijoSuperior?.activo && input.fijoSuperior.alto > 0 && input.fijoSuperior.alto < safeH
  );
  const fijoSuperiorAlto = hasFijoSuperior ? input.fijoSuperior!.alto : 0;
  const fijoSuperiorDivs = hasFijoSuperior
    ? Math.max(1, Math.min(4, Math.round(input.fijoSuperior!.divisiones || 1)))
    : 1;
  const hasLeafCustomWidths = leaves.some((l) => typeof l.anchoCm === 'number' && l.anchoCm > 0);

  const svgW = 340;
  const svgH = 235;
  const padLeft = 24;
  const padRight = hasFijoSuperior ? 84 : 68;
  const padTop = 36;
  const padBottom = hasLeafCustomWidths ? 34 : 18;
  const maxBoxW = svgW - padLeft - padRight;
  const maxBoxH = svgH - padTop - padBottom;

  const ratio = Math.max(0.42, Math.min(2.3, safeW / Math.max(10, safeH)));
  let frameW = maxBoxW;
  let frameH = frameW / ratio;
  if (frameH > maxBoxH) {
    frameH = maxBoxH;
    frameW = frameH * ratio;
  }

  const fx = Number((padLeft + (maxBoxW - frameW) / 2).toFixed(1));
  const fy = Number((padTop + (maxBoxH - frameH) / 2).toFixed(1));
  const fw = Number(frameW.toFixed(1));
  const fh = Number(frameH.toFixed(1));

  const outerPad = 5.5;
  const innerX = fx + outerPad;
  const innerY = fy + outerPad;
  const innerW = Math.max(24, fw - outerPad * 2);
  const innerH = Math.max(24, fh - outerPad * 2);

  const transomH = hasFijoSuperior
    ? Math.max(18, Math.min(innerH * 0.45, (innerH * fijoSuperiorAlto) / Math.max(1, safeH)))
    : 0;
  const lowerY = hasFijoSuperior ? innerY + transomH : innerY;
  const lowerH = hasFijoSuperior ? Math.max(22, innerH - transomH) : innerH;

  const leafWidths = computeProportionalLeafWidths(leaves, innerW);
  const leafStarts: number[] = [];
  let accX = innerX;
  for (let i = 0; i < leafWidths.length; i += 1) {
    leafStarts.push(accX);
    accX += leafWidths[i];
  }

  const dimWText = escapeXmlText(formatCotaMedida(safeW, unit));
  const dimHText = escapeXmlText(formatCotaMedida(safeH, unit));
  const dimFijoText = hasFijoSuperior ? escapeXmlText(formatCotaMedida(fijoSuperiorAlto, unit)) : '';
  const dimLowerText = hasFijoSuperior
    ? escapeXmlText(formatCotaMedida(Math.max(1, safeH - fijoSuperiorAlto), unit))
    : '';

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" ${CLEAN_TECHNICAL_SKETCH_MARKER} viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">`
  );
  parts.push(`<rect x="0" y="0" width="${svgW}" height="${svgH}" fill="#FFFFFF" />`);

  // Cota superior (Ancho total)
  parts.push(
    `<g stroke="#0F172A" stroke-width="1.25">` +
      `<line x1="${fx}" y1="${(fy - 14).toFixed(1)}" x2="${(fx + fw).toFixed(1)}" y2="${(fy - 14).toFixed(1)}" />` +
      `<line x1="${fx}" y1="${(fy - 19).toFixed(1)}" x2="${fx}" y2="${(fy - 9).toFixed(1)}" />` +
      `<line x1="${(fx + fw).toFixed(1)}" y1="${(fy - 19).toFixed(1)}" x2="${(fx + fw).toFixed(1)}" y2="${(fy - 9).toFixed(1)}" />` +
      `</g>`
  );
  parts.push(
    `<text x="${(fx + fw / 2).toFixed(1)}" y="${(fy - 20).toFixed(1)}" text-anchor="middle" fill="#0F172A" font-family="Arial, Helvetica, sans-serif" font-size="11.5" font-weight="700">${dimWText}</text>`
  );

  // Cota derecha (Alto total)
  const dimRightX = hasFijoSuperior ? fx + fw + 34 : fx + fw + 15;
  parts.push(
    `<g stroke="#0F172A" stroke-width="1.25">` +
      `<line x1="${dimRightX.toFixed(1)}" y1="${fy}" x2="${dimRightX.toFixed(1)}" y2="${(fy + fh).toFixed(1)}" />` +
      `<line x1="${(dimRightX - 5).toFixed(1)}" y1="${fy}" x2="${(dimRightX + 5).toFixed(1)}" y2="${fy}" />` +
      `<line x1="${(dimRightX - 5).toFixed(1)}" y1="${(fy + fh).toFixed(1)}" x2="${(dimRightX + 5).toFixed(1)}" y2="${(fy + fh).toFixed(1)}" />` +
      `</g>`
  );
  parts.push(
    `<text x="${(dimRightX + 14).toFixed(1)}" y="${(fy + fh / 2 + 4).toFixed(1)}" text-anchor="middle" fill="#0F172A" font-family="Arial, Helvetica, sans-serif" font-size="11.5" font-weight="700" transform="rotate(-90 ${(dimRightX + 14).toFixed(1)} ${(fy + fh / 2 + 4).toFixed(1)})">${dimHText}</text>`
  );

  // Marco exterior e interior sobre fondo blanco
  parts.push(
    `<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" rx="2" fill="#E2E8F0" stroke="#1E293B" stroke-width="2.2" />`
  );
  parts.push(
    `<rect x="${innerX.toFixed(1)}" y="${innerY.toFixed(1)}" width="${innerW.toFixed(1)}" height="${innerH.toFixed(1)}" fill="#F0F9FF" stroke="#334155" stroke-width="1.2" />`
  );

  // Fijo superior (travesaño horizontal + divisiones)
  if (hasFijoSuperior) {
    parts.push(
      `<line x1="${innerX.toFixed(1)}" y1="${lowerY.toFixed(1)}" x2="${(innerX + innerW).toFixed(1)}" y2="${lowerY.toFixed(1)}" stroke="#1E293B" stroke-width="2.2" />`
    );
    for (let d = 1; d < fijoSuperiorDivs; d += 1) {
      const divX = innerX + (innerW / fijoSuperiorDivs) * d;
      parts.push(
        `<line x1="${divX.toFixed(1)}" y1="${innerY.toFixed(1)}" x2="${divX.toFixed(1)}" y2="${lowerY.toFixed(1)}" stroke="#334155" stroke-width="1.5" />`
      );
    }
    for (let d = 0; d < fijoSuperiorDivs; d += 1) {
      const cellW = innerW / fijoSuperiorDivs;
      const cx = innerX + cellW * d + cellW / 2;
      const cy = innerY + transomH / 2 + 4;
      parts.push(
        `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" text-anchor="middle" fill="#1D4ED8" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="700">O</text>`
      );
    }
    const subDimX = fx + fw + 10;
    parts.push(
      `<text x="${(subDimX + 9).toFixed(1)}" y="${(innerY + transomH / 2 + 3).toFixed(1)}" text-anchor="middle" fill="#0369A1" font-family="Arial, Helvetica, sans-serif" font-size="8.5" font-weight="700" transform="rotate(-90 ${(subDimX + 9).toFixed(1)} ${(innerY + transomH / 2 + 3).toFixed(1)})">${dimFijoText}</text>`
    );
    parts.push(
      `<text x="${(subDimX + 9).toFixed(1)}" y="${(lowerY + lowerH / 2 + 3).toFixed(1)}" text-anchor="middle" fill="#0369A1" font-family="Arial, Helvetica, sans-serif" font-size="8.5" font-weight="700" transform="rotate(-90 ${(subDimX + 9).toFixed(1)} ${(lowerY + lowerH / 2 + 3).toFixed(1)})">${dimLowerText}</text>`
    );
  }

  // Hojas inferiores con nomenclaturas O, X, P, AI, AD, A
  leaves.forEach((leaf, idx) => {
    const cellW = leafWidths[idx] ?? innerW / Math.max(1, leaves.length);
    const cellX = leafStarts[idx] ?? innerX + cellW * idx;
    const cx = cellX + cellW / 2;
    const cy = lowerY + lowerH / 2;

    if (idx > 0) {
      parts.push(
        `<line x1="${cellX.toFixed(1)}" y1="${lowerY.toFixed(1)}" x2="${cellX.toFixed(1)}" y2="${(lowerY + lowerH).toFixed(1)}" stroke="#1E293B" stroke-width="2" />`
      );
    }

    if (leaf.code === 'X') {
      const arrowHalf = Math.min(22, cellW * 0.28);
      const ax1 = cx - arrowHalf;
      const ax2 = cx + arrowHalf;
      parts.push(
        `<g stroke="#1D4ED8" stroke-width="1.8" stroke-linecap="round" fill="none">` +
          `<line x1="${ax1.toFixed(1)}" y1="${(cy - 6).toFixed(1)}" x2="${ax2.toFixed(1)}" y2="${(cy - 6).toFixed(1)}" />` +
          (leaf.arrowDir === 'left'
            ? `<polyline points="${(ax1 + 6).toFixed(1)},${(cy - 10).toFixed(1)} ${ax1.toFixed(1)},${(cy - 6).toFixed(1)} ${(ax1 + 6).toFixed(1)},${(cy - 2).toFixed(1)}" />`
            : `<polyline points="${(ax2 - 6).toFixed(1)},${(cy - 10).toFixed(1)} ${ax2.toFixed(1)},${(cy - 6).toFixed(1)} ${(ax2 - 6).toFixed(1)},${(cy - 2).toFixed(1)}" />`) +
          `</g>`
      );
      parts.push(
        `<text x="${cx.toFixed(1)}" y="${(cy + 14).toFixed(1)}" text-anchor="middle" fill="#1E3A8A" font-family="Arial, Helvetica, sans-serif" font-size="11.5" font-weight="800">X</text>`
      );
    } else if (leaf.code === 'P') {
      parts.push(
        `<polyline points="${(cellX + 4).toFixed(1)},${(lowerY + 4).toFixed(1)} ${cx.toFixed(1)},${(lowerY + lowerH - 4).toFixed(1)} ${(cellX + cellW - 4).toFixed(1)},${(lowerY + 4).toFixed(1)}" fill="none" stroke="#1D4ED8" stroke-width="1.5" stroke-dasharray="4 3" />`
      );
      parts.push(
        `<text x="${cx.toFixed(1)}" y="${(cy + 3).toFixed(1)}" text-anchor="middle" fill="#1E3A8A" font-family="Arial, Helvetica, sans-serif" font-size="11.5" font-weight="800">P</text>`
      );
    } else if (leaf.code === 'AI' || leaf.code === 'AD' || leaf.code === 'A') {
      const pts =
        leaf.code === 'AD'
          ? `${(cellX + cellW - 4).toFixed(1)},${(lowerY + 4).toFixed(1)} ${(cellX + 4).toFixed(1)},${cy.toFixed(1)} ${(cellX + cellW - 4).toFixed(1)},${(lowerY + lowerH - 4).toFixed(1)}`
          : `${(cellX + 4).toFixed(1)},${(lowerY + 4).toFixed(1)} ${(cellX + cellW - 4).toFixed(1)},${cy.toFixed(1)} ${(cellX + 4).toFixed(1)},${(lowerY + lowerH - 4).toFixed(1)}`;
      parts.push(
        `<polyline points="${pts}" fill="none" stroke="#1D4ED8" stroke-width="1.5" stroke-dasharray="4 3" />`
      );
      parts.push(
        `<text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle" fill="#1E3A8A" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="800">${leaf.code}</text>`
      );
    } else {
      parts.push(
        `<text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle" fill="#1E3A8A" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="800">O</text>`
      );
    }

    if (hasLeafCustomWidths && typeof leaf.anchoCm === 'number' && leaf.anchoCm > 0) {
      const subY = fy + fh + 11;
      const leafDim = escapeXmlText(formatCotaMedida(leaf.anchoCm, unit));
      parts.push(
        `<g stroke="#0369A1" stroke-width="1">` +
          `<line x1="${(cellX + 2).toFixed(1)}" y1="${subY.toFixed(1)}" x2="${(cellX + cellW - 2).toFixed(1)}" y2="${subY.toFixed(1)}" />` +
          `<line x1="${(cellX + 2).toFixed(1)}" y1="${(subY - 3).toFixed(1)}" x2="${(cellX + 2).toFixed(1)}" y2="${(subY + 3).toFixed(1)}" />` +
          `<line x1="${(cellX + cellW - 2).toFixed(1)}" y1="${(subY - 3).toFixed(1)}" x2="${(cellX + cellW - 2).toFixed(1)}" y2="${(subY + 3).toFixed(1)}" />` +
          `</g>`
      );
      parts.push(
        `<text x="${cx.toFixed(1)}" y="${(subY + 12).toFixed(1)}" text-anchor="middle" fill="#0369A1" font-family="Arial, Helvetica, sans-serif" font-size="9" font-weight="700">${leafDim}</text>`
      );
    }
  });

  parts.push('</svg>');
  return parts.join('');
}

export function buildCleanTechnicalSketchSvgDataUrl(input: CleanTechnicalSketchInput): string {
  const svg = buildCleanTechnicalSketchSvgString(input);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

