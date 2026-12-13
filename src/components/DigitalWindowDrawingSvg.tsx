import React from 'react';
import {
  LevantamientoUnidad,
  SketchFijoSuperior,
  SketchHojaDetalle,
} from '../utils/levantamientoLogic';
import {
  computeProportionalLeafWidths,
  formatCotaMedida,
  parseHojasBlueprint,
} from '../utils/levantamientoSelection';

interface DigitalWindowDrawingSvgProps {
  anchoCm: number;
  altoCm: number;
  unit?: LevantamientoUnidad;
  hojas?: string;
  tipo?: string;
  fijoSuperior?: SketchFijoSuperior | null;
  fijoInferior?: SketchFijoSuperior | null;
  hojasDetalle?: SketchHojaDetalle[] | null;
  selected?: boolean;
  compact?: boolean;
}

function formatCompactPartialMeasure(cm: number, unit: LevantamientoUnidad): string {
  const safe = Number.isFinite(cm) && cm > 0 ? cm : 0;
  if (unit === 'mm') {
    return String(Math.round(safe * 10));
  }
  if (unit === 'm') {
    const m = Math.round((safe / 100) * 100) / 100;
    return `${Number(m.toFixed(2))}`;
  }
  const rounded = Math.round(safe * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * Dibujo técnico digitalizado (plano arquitectónico SVG limpio)
 * con soporte para:
 * - Fijo superior (travesaño / montante en 2 niveles verticales)
 * - Hojas proporcionales con anchos reales (ej. 146 cm vs 90 cm)
 * - Tokens completos (O Fijo, X Corrediza, P Proyección, AI Abatible Izq., AD Abatible Der.)
 * - Cotas totales y parciales por sección (alturas parciales a la derecha y anchos parciales abajo).
 */
export const DigitalWindowDrawingSvg: React.FC<DigitalWindowDrawingSvgProps> = ({
  anchoCm,
  altoCm,
  unit = 'cm',
  hojas,
  tipo,
  fijoSuperior,
  fijoInferior,
  hojasDetalle,
  selected = false,
  compact = false,
}) => {
  const leaves = parseHojasBlueprint(hojas, tipo, hojasDetalle);
  const leafCount = Math.max(1, leaves.length);

  const safeW = Math.max(20, anchoCm || 120);
  const safeH = Math.max(20, altoCm || 120);

  const hasTransom = Boolean(
    fijoSuperior &&
      fijoSuperior.activo &&
      Number(fijoSuperior.alto) > 0 &&
      Number(fijoSuperior.alto) < safeH
  );
  const transomAltoCm = hasTransom ? Math.round(Number(fijoSuperior!.alto) * 10) / 10 : 0;
  const hasBottomTransom = Boolean(
    fijoInferior &&
      fijoInferior.activo &&
      Number(fijoInferior.alto) > 0 &&
      transomAltoCm + Number(fijoInferior.alto) < safeH
  );
  const bottomTransomAltoCm = hasBottomTransom ? Math.round(Number(fijoInferior!.alto) * 10) / 10 : 0;
  const lowerAltoCm = Math.round((safeH - transomAltoCm - bottomTransomAltoCm) * 10) / 10;
  const transomDivisions = hasTransom
    ? Math.max(1, Math.min(6, Math.round(Number(fijoSuperior!.divisiones) || 1)))
    : 0;
  const bottomDivisions = hasBottomTransom
    ? Math.max(1, Math.min(6, Math.round(Number(fijoInferior!.divisiones) || 1)))
    : 0;

  const hasPartialWidths =
    leaves.length >= 2 &&
    leaves.every((l) => typeof l.anchoCm === 'number' && l.anchoCm > 0);

  // Dimensiones del lienzo SVG (expandido suavemente si hay cotas parciales o fijo superior)
  const vbW = hasTransom ? 276 : 240;
  const vbH = hasPartialWidths ? 176 : 156;
  const padLeft = 14;
  const padTop = hasPartialWidths ? 24 : 12;
  const padRight = hasTransom ? 96 : 64;
  const padBottom = hasPartialWidths ? 34 : 34;

  const maxFrameW = vbW - padLeft - padRight;
  const maxFrameH = vbH - padTop - padBottom;

  // Proporción real acotada para que siempre se lea nítido sin verse aplastado
  const ratio = Math.max(0.55, Math.min(2.1, safeW / safeH));

  let frameW = maxFrameW;
  let frameH = frameW / ratio;
  if (frameH > maxFrameH) {
    frameH = maxFrameH;
    frameW = frameH * ratio;
  }

  const fx = Math.round(padLeft + (maxFrameW - frameW) / 2);
  const fy = Math.round(padTop + (maxFrameH - frameH) / 2);
  const fw = Math.round(frameW);
  const fh = Math.round(frameH);

  const innerInset = 5;
  const ix = fx + innerInset;
  const iy = fy + innerInset;
  const iw = Math.max(24, fw - innerInset * 2);
  const ih = Math.max(24, fh - innerInset * 2);

  // Altura del nivel superior (fijoSuperior), centro (hojas) e inferior (fijoInferior)
  const transomRatio = hasTransom
    ? Math.max(0.16, Math.min(0.4, transomAltoCm / safeH))
    : 0;
  const bottomRatio = hasBottomTransom
    ? Math.max(0.16, Math.min(0.4, bottomTransomAltoCm / safeH))
    : 0;
  const transomH = hasTransom ? Math.round(ih * transomRatio) : 0;
  const bottomTransomH = hasBottomTransom ? Math.round(ih * bottomRatio) : 0;
  const lowerY = iy + transomH;
  const lowerH = Math.max(18, ih - transomH - bottomTransomH);
  const bottomTransomY = lowerY + lowerH;

  // Anchos proporcionales de cada hoja inferior
  const leafWidths = computeProportionalLeafWidths(leaves, iw);
  const leafOffsets: number[] = [];
  let runningX = ix;
  for (let i = 0; i < leafWidths.length; i++) {
    leafOffsets.push(runningX);
    runningX += leafWidths[i];
  }

  const anchoLabel = formatCotaMedida(anchoCm, unit);
  const altoLabel = formatCotaMedida(altoCm, unit);

  const strokeFrame = selected ? '#0284c7' : '#334155';
  const strokeDim = '#0369a1';
  const strokeSubDim = '#0f766e';
  const dimTopY = fy - 12;
  const dimBottomY = fy + fh + 16;
  const dimRightPartialX = fx + fw + 12;
  const dimRightTotalX = hasTransom ? fx + fw + 44 : fx + fw + 14;

  return (
    <div
      data-preserve-light="true"
      className={`rounded-xl border overflow-hidden select-none ${
        selected
          ? 'bg-sky-50/95 border-sky-400'
          : 'bg-slate-50 border-slate-300'
      }`}
      style={{
        width: compact ? '196px' : '100%',
        maxWidth: compact ? '220px' : hasTransom ? '290px' : '250px',
      }}
    >
      <svg
        data-testid="digital-window-svg"
        data-has-transom={hasTransom ? 'true' : 'false'}
        data-has-partial-widths={hasPartialWidths ? 'true' : 'false'}
        viewBox={`0 0 ${vbW} ${vbH}`}
        role="img"
        aria-label={`Dibujo técnico ${tipo || 'Ventana'} ${anchoLabel} por ${altoLabel}`}
        style={{ display: 'block', width: '100%', height: 'auto' }}
      >
        {/* Fondo estilo plano CAD */}
        <rect x="0" y="0" width={vbW} height={vbH} fill="#f8fafc" />

        {/* Marco perimetral exterior */}
        <rect
          x={fx}
          y={fy}
          width={fw}
          height={fh}
          fill="#e2e8f0"
          stroke={strokeFrame}
          strokeWidth="2.2"
          rx="1.5"
        />

        {/* Marco interior */}
        <rect
          x={ix}
          y={iy}
          width={iw}
          height={ih}
          fill="#e0f2fe"
          stroke={strokeFrame}
          strokeWidth="1.4"
        />

        {/* NIVEL SUPERIOR: FIJO SUPERIOR / MONTANTE */}
        {hasTransom && transomH > 0 && (
          <g data-testid="svg-fijo-superior">
            {Array.from({ length: transomDivisions }).map((_, tIdx) => {
              const tw = iw / transomDivisions;
              const tx = ix + tIdx * tw;
              const tcx = tx + tw / 2;
              const tcy = iy + transomH / 2;
              return (
                <g key={`transom-${tIdx}`}>
                  <rect
                    x={tx + 1}
                    y={iy + 1}
                    width={Math.max(4, tw - 2)}
                    height={Math.max(4, transomH - 2)}
                    fill="#f0f9ff"
                    stroke={strokeFrame}
                    strokeWidth="1.2"
                  />
                  <line
                    x1={tx + 4}
                    y1={iy + Math.min(12, transomH * 0.55)}
                    x2={tx + Math.min(14, tw * 0.35)}
                    y2={iy + 3}
                    stroke="#ffffff"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                    opacity="0.75"
                  />
                  <text
                    x={tcx}
                    y={tcy + 3.5}
                    textAnchor="middle"
                    fontSize={transomH < 22 ? '8.5' : '10'}
                    fontWeight="800"
                    fill="#0f172a"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    O
                  </text>
                </g>
              );
            })}
            {/* Travesaño horizontal separador entre fijo superior y hojas inferiores */}
            <line
              x1={fx + 1}
              y1={lowerY}
              x2={fx + fw - 1}
              y2={lowerY}
              stroke={strokeFrame}
              strokeWidth="2.4"
            />
          </g>
        )}

        {/* NIVEL INFERIOR: DIVISIONES DE HOJAS (con anchos reales proporcionales) */}
        {leaves.map((leaf, idx) => {
          const lx = leafOffsets[idx];
          const lw = leafWidths[idx];
          const cx = lx + lw / 2;
          const cy = lowerY + lowerH / 2;
          const isSliding = leaf.code === 'X';
          const isProjected = leaf.code === 'P';
          const isHingedLeft = leaf.code === 'A' || leaf.code === 'AI';
          const isHingedRight = leaf.code === 'AD';

          return (
            <g key={`leaf-${idx}`} data-testid={`svg-leaf-${idx}`} data-leaf-code={leaf.code}>
              {/* Fondo de vidrio diferenciado sutilmente */}
              <rect
                x={lx + 1}
                y={lowerY + 1}
                width={Math.max(4, lw - 2)}
                height={Math.max(4, lowerH - 2)}
                fill={
                  isSliding
                    ? '#dbeafe'
                    : isProjected || isHingedLeft || isHingedRight
                      ? '#e0f2fe'
                      : '#f0f9ff'
                }
                stroke={strokeFrame}
                strokeWidth="1.2"
              />

              {/* Reflejo diagonal sutil de vidrio */}
              <line
                x1={lx + 4}
                y1={lowerY + Math.min(18, lowerH * 0.35)}
                x2={lx + Math.min(18, lw * 0.4)}
                y2={lowerY + 4}
                stroke="#ffffff"
                strokeWidth="1.4"
                strokeLinecap="round"
                opacity="0.75"
              />

              {/* Triángulo discontinuo de proyección (bisagra superior, abre abajo) */}
              {isProjected && (
                <polyline
                  points={`${lx + 3},${lowerY + lowerH - 3} ${cx},${lowerY + 3} ${lx + lw - 3},${lowerY + lowerH - 3}`}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="1.3"
                  strokeDasharray="3.5 2.5"
                />
              )}

              {/* Triángulo discontinuo para abatible izquierda (bisagra izq, abre hacia derecha) */}
              {isHingedLeft && (
                <polyline
                  points={`${lx + 3},${lowerY + 3} ${lx + lw - 3},${cy} ${lx + 3},${lowerY + lowerH - 3}`}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="1.2"
                  strokeDasharray="3.5 2.5"
                />
              )}

              {/* Triángulo discontinuo para abatible derecha (bisagra der, abre hacia izquierda) */}
              {isHingedRight && (
                <polyline
                  points={`${lx + lw - 3},${lowerY + 3} ${lx + 3},${cy} ${lx + lw - 3},${lowerY + lowerH - 3}`}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="1.2"
                  strokeDasharray="3.5 2.5"
                />
              )}

              {/* Código de hoja (O / X / P / AI / AD) */}
              <text
                x={cx}
                y={isSliding ? cy - 4 : cy + 4}
                textAnchor="middle"
                fontSize={leafCount >= 4 || leaf.code.length > 1 ? '10.5' : '13'}
                fontWeight="800"
                fill="#0f172a"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {leaf.code}
              </text>

              {/* Flecha direccional de deslizamiento para hoja corrediza X */}
              {isSliding && (
                <g stroke="#0369a1" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {leaf.arrowDir === 'left' ? (
                    <>
                      <line x1={cx + 10} y1={cy + 10} x2={cx - 10} y2={cy + 10} />
                      <polyline
                        points={`${cx - 5},${cy + 6} ${cx - 10},${cy + 10} ${cx - 5},${cy + 14}`}
                        fill="none"
                      />
                    </>
                  ) : (
                    <>
                      <line x1={cx - 10} y1={cy + 10} x2={cx + 10} y2={cy + 10} />
                      <polyline
                        points={`${cx + 5},${cy + 6} ${cx + 10},${cy + 10} ${cx + 5},${cy + 14}`}
                        fill="none"
                      />
                    </>
                  )}
                </g>
              )}
            </g>
          );
        })}

        {/* NIVEL INFERIOR ADICIONAL: FIJO INFERIOR / ANTEPECHO */}
        {hasBottomTransom && bottomTransomH > 0 && (
          <g data-testid="svg-fijo-inferior">
            <line
              x1={fx + 1}
              y1={bottomTransomY}
              x2={fx + fw - 1}
              y2={bottomTransomY}
              stroke={strokeFrame}
              strokeWidth="2.4"
            />
            {Array.from({ length: bottomDivisions }).map((_, bIdx) => {
              const bw = iw / bottomDivisions;
              const bx = ix + bIdx * bw;
              const bcx = bx + bw / 2;
              const bcy = bottomTransomY + bottomTransomH / 2;
              return (
                <g key={`bottom-transom-${bIdx}`}>
                  <rect
                    x={bx + 1}
                    y={bottomTransomY + 1}
                    width={Math.max(4, bw - 2)}
                    height={Math.max(4, bottomTransomH - 2)}
                    fill="#f0f9ff"
                    stroke={strokeFrame}
                    strokeWidth="1.2"
                  />
                  <text
                    x={bcx}
                    y={bcy + 3.5}
                    textAnchor="middle"
                    fontSize={bottomTransomH < 22 ? '8.5' : '10'}
                    fontWeight="800"
                    fill="#0f172a"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    O
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* COTA SUPERIOR: ANCHO TOTAL (cuando abajo se muestran anchos parciales por hoja) */}
        {hasPartialWidths && (
          <g data-testid="svg-cota-ancho-total-top">
            <line x1={fx} y1={fy - 3} x2={fx} y2={dimTopY - 3} stroke={strokeDim} strokeWidth="1" opacity="0.7" />
            <line x1={fx + fw} y1={fy - 3} x2={fx + fw} y2={dimTopY - 3} stroke={strokeDim} strokeWidth="1" opacity="0.7" />
            <line x1={fx} y1={dimTopY} x2={fx + fw} y2={dimTopY} stroke={strokeDim} strokeWidth="1.2" />
            <circle cx={fx} cy={dimTopY} r="1.8" fill={strokeDim} />
            <circle cx={fx + fw} cy={dimTopY} r="1.8" fill={strokeDim} />
            <rect
              x={fx + fw / 2 - 30}
              y={dimTopY - 7}
              width="60"
              height="14"
              rx="3"
              fill="#f8fafc"
            />
            <text
              x={fx + fw / 2}
              y={dimTopY + 3.5}
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="800"
              fill="#0f172a"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              {anchoLabel}
            </text>
          </g>
        )}

        {/* COTA INFERIOR: ANCHOS PARCIALES POR SECCIÓN o ANCHO TOTAL */}
        {hasPartialWidths ? (
          <g data-testid="svg-cotas-anchos-parciales">
            {leaves.map((leaf, idx) => {
              const xStart = idx === 0 ? fx : leafOffsets[idx];
              const xEnd = idx === leaves.length - 1 ? fx + fw : leafOffsets[idx] + leafWidths[idx];
              const midX = (xStart + xEnd) / 2;
              const partialText = formatCompactPartialMeasure(leaf.anchoCm || 0, unit);
              return (
                <g key={`pwidth-${idx}`}>
                  <line x1={xStart} y1={fy + fh + 3} x2={xStart} y2={dimBottomY + 4} stroke={strokeSubDim} strokeWidth="1" opacity="0.75" />
                  {idx === leaves.length - 1 && (
                    <line x1={xEnd} y1={fy + fh + 3} x2={xEnd} y2={dimBottomY + 4} stroke={strokeSubDim} strokeWidth="1" opacity="0.75" />
                  )}
                  <line x1={xStart} y1={dimBottomY} x2={xEnd} y2={dimBottomY} stroke={strokeSubDim} strokeWidth="1.2" />
                  <circle cx={xStart} cy={dimBottomY} r="1.8" fill={strokeSubDim} />
                  {idx === leaves.length - 1 && <circle cx={xEnd} cy={dimBottomY} r="1.8" fill={strokeSubDim} />}
                  <rect
                    x={midX - 15}
                    y={dimBottomY - 7}
                    width="30"
                    height="14"
                    rx="3"
                    fill="#f8fafc"
                  />
                  <text
                    x={midX}
                    y={dimBottomY + 3.5}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="800"
                    fill="#0f766e"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {partialText}
                  </text>
                </g>
              );
            })}
          </g>
        ) : (
          <g>
            <line x1={fx} y1={fy + fh + 4} x2={fx} y2={dimBottomY + 4} stroke={strokeDim} strokeWidth="1" opacity="0.7" />
            <line x1={fx + fw} y1={fy + fh + 4} x2={fx + fw} y2={dimBottomY + 4} stroke={strokeDim} strokeWidth="1" opacity="0.7" />
            <line x1={fx} y1={dimBottomY} x2={fx + fw} y2={dimBottomY} stroke={strokeDim} strokeWidth="1.3" />
            <circle cx={fx} cy={dimBottomY} r="2" fill={strokeDim} />
            <circle cx={fx + fw} cy={dimBottomY} r="2" fill={strokeDim} />
            <rect
              x={fx + fw / 2 - 34}
              y={dimBottomY - 8}
              width="68"
              height="16"
              rx="4"
              fill="#f8fafc"
            />
            <text
              x={fx + fw / 2}
              y={dimBottomY + 4}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="800"
              fill="#0f172a"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              {anchoLabel}
            </text>
          </g>
        )}

        {/* COTAS DERECHAS PARCIALES (cuando existe fijo superior: ej. 50 arriba y 285 abajo) */}
        {hasTransom && (
          <g data-testid="svg-cotas-altos-parciales">
            <line x1={fx + fw + 3} y1={fy} x2={dimRightPartialX + 3} y2={fy} stroke={strokeSubDim} strokeWidth="1" opacity="0.75" />
            <line x1={fx + fw + 3} y1={lowerY} x2={dimRightPartialX + 3} y2={lowerY} stroke={strokeSubDim} strokeWidth="1" opacity="0.75" />
            <line x1={fx + fw + 3} y1={fy + fh} x2={dimRightPartialX + 3} y2={fy + fh} stroke={strokeSubDim} strokeWidth="1" opacity="0.75" />
            <line x1={dimRightPartialX} y1={fy} x2={dimRightPartialX} y2={fy + fh} stroke={strokeSubDim} strokeWidth="1.15" />
            <circle cx={dimRightPartialX} cy={fy} r="1.8" fill={strokeSubDim} />
            <circle cx={dimRightPartialX} cy={lowerY} r="1.8" fill={strokeSubDim} />
            <circle cx={dimRightPartialX} cy={fy + fh} r="1.8" fill={strokeSubDim} />
            <text
              x={dimRightPartialX + 4}
              y={(fy + lowerY) / 2 + 3.5}
              textAnchor="start"
              fontSize="9"
              fontWeight="800"
              fill="#0f766e"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              {formatCompactPartialMeasure(transomAltoCm, unit)}
            </text>
            <text
              x={dimRightPartialX + 4}
              y={(lowerY + fy + fh) / 2 + 3.5}
              textAnchor="start"
              fontSize="9"
              fontWeight="800"
              fill="#0f766e"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              {formatCompactPartialMeasure(lowerAltoCm, unit)}
            </text>
          </g>
        )}

        {/* COTA DERECHA EXTERIOR: ALTO TOTAL */}
        <g>
          <line x1={hasTransom ? dimRightTotalX - 4 : fx + fw + 4} y1={fy} x2={dimRightTotalX + 4} y2={fy} stroke={strokeDim} strokeWidth="1" opacity="0.7" />
          <line x1={hasTransom ? dimRightTotalX - 4 : fx + fw + 4} y1={fy + fh} x2={dimRightTotalX + 4} y2={fy + fh} stroke={strokeDim} strokeWidth="1" opacity="0.7" />
          <line x1={dimRightTotalX} y1={fy} x2={dimRightTotalX} y2={fy + fh} stroke={strokeDim} strokeWidth="1.3" />
          <circle cx={dimRightTotalX} cy={fy} r="2" fill={strokeDim} />
          <circle cx={dimRightTotalX} cy={fy + fh} r="2" fill={strokeDim} />
          <text
            x={dimRightTotalX + 5}
            y={fy + fh / 2 + 4}
            textAnchor="start"
            fontSize={hasTransom ? '9.5' : '10.5'}
            fontWeight="800"
            fill="#0f172a"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            {altoLabel}
          </text>
        </g>
      </svg>
    </div>
  );
};
