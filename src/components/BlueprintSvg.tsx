import React from 'react';
import {
  COLORES_CONFIG,
  DespieceCalculado,
  getRellenoItem,
  getRellenoLabel,
  LINEAS_CONFIG,
  resolveConfiguracionHojasCorrediza,
  TrabajoParams,
  VIDRIOS_CONFIG,
} from '../utils/alumineroLogic';
import { computeCorredizaLeafTranslateX } from '../utils/blueprintMotion';
import {
  BlueprintLateralFijoRect,
  BlueprintVerticalFijoRect,
  computeBlueprintFijosLayout,
} from '../utils/blueprintFijos';

interface Props {
  params: TrabajoParams;
  despiece: DespieceCalculado;
  simProgress: number; // 0..100
}

function formatCotaCm(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded} cm` : `${rounded.toFixed(1)} cm`;
}

export const BlueprintSvg: React.FC<Props> = ({ params, despiece, simProgress }) => {
  const colorCfg = COLORES_CONFIG[params.color];
  const vidrioCfg = VIDRIOS_CONFIG[params.vidrio];
  const rellenoItem = params.relleno ? getRellenoItem(params.relleno.materialId, params.vidrio) : null;
  const panelFill = rellenoItem ? rellenoItem.fill : vidrioCfg.fill;
  const panelLabel = params.relleno ? getRellenoLabel(params.relleno, params.vidrio) : vidrioCfg.nombre;
  const lineaCfg = LINEAS_CONFIG[params.linea];
  const esPuerta = lineaCfg.categoria === 'puertas';
  const esMosq = Boolean(lineaCfg.esMosquitero);
  const esCancel = Boolean(lineaCfg.esCancelBano);
  const t = Math.max(0, Math.min(1, simProgress / 100));

  const frameX = 96;
  const frameY = 56;
  const frameW = 284;
  const frameH = esPuerta ? 248 : 228;
  const framePad = 12;
  const fullInnerX = frameX + framePad;
  const fullInnerY = frameY + framePad;
  const fullInnerW = frameW - framePad * 2;
  const fullInnerH = frameH - framePad * 2;

  const fijosLayout = computeBlueprintFijosLayout({
    anchoCm: params.anchoCm,
    altoCm: params.altoCm,
    innerX: fullInnerX,
    innerY: fullInnerY,
    innerW: fullInnerW,
    innerH: fullInnerH,
    fijoSuperior: !esMosq ? params.fijoSuperior : undefined,
    fijoInferior: !esMosq ? params.fijoInferior : undefined,
    fijoIzquierdo: !esMosq ? params.fijoIzquierdo : undefined,
    fijoDerecho: !esMosq ? params.fijoDerecho : undefined,
  });

  // Coordenadas del claro principal (donde van las hojas activas o la puerta)
  const innerX = fijosLayout.mainRect.x;
  const innerY = fijosLayout.mainRect.y;
  const innerW = fijosLayout.mainRect.w;
  const innerH = fijosLayout.mainRect.h;

  const slideOffset =
    params.linea === 'mosq-corredizo'
      ? (params.invertido ? 1 : -1) * t * (frameW * 0.44)
      : (params.invertido ? 1 : -1) * t * (innerW * 0.36);

  const swingScaleX = 1 - t * 0.65;

  const footerText = esMosq
    ? `TELA MOSQUITERA: ${despiece.telaMosquiteraM2.toFixed(2)} m² · COLA DE RATA: ${despiece.colaDeRataM.toFixed(2)} m${
        params.linea === 'mosq-corredizo'
          ? ` · ${despiece.carretillasMosq} CARRETILLAS`
          : params.linea === 'mosq-abatible'
            ? ' · 2 BISAGRAS · IMÁN'
            : ''
      }`
    : despiece.vidrios[0]
      ? `${esCancel ? 'CANCEL' : 'RELLENO'} (${panelLabel.toUpperCase()} · ${despiece.vidrios.reduce((s, v) => s + v.pzas, 0)} PZAS): ${despiece.vidrios[0].anchoCm} × ${despiece.vidrios[0].altoCm} cm`
      : '';

  const renderHorizontalFijoPanel = (
    rect: BlueprintVerticalFijoRect,
    pos: 'superior' | 'inferior'
  ) => {
    const divs = Math.max(1, rect.divisiones || 1);
    const cellW = rect.w / divs;
    const badgeR = Math.max(8, Math.min(12, Math.min(rect.h, cellW) * 0.32));
    const dividerY = pos === 'superior' ? rect.y + rect.h - 4 : rect.y - 3;

    return (
      <g
        data-testid={pos === 'superior' ? 'blueprint-fijo-superior' : 'blueprint-fijo-inferior'}
        data-fijo-cm={rect.altoCm}
      >
        {Array.from({ length: divs }).map((_, dIdx) => {
          const cx = rect.x + dIdx * cellW;
          return (
            <g key={`fv-${pos}-${dIdx}`}>
              <rect
                x={cx}
                y={rect.y}
                width={cellW}
                height={rect.h}
                fill={panelFill}
                fillOpacity="0.4"
                stroke={colorCfg.frameStroke}
                strokeWidth="1.6"
              />
              <rect
                x={cx + 3}
                y={rect.y + 3}
                width={Math.max(4, cellW - 6)}
                height={Math.max(4, rect.h - 6)}
                fill="none"
                stroke={colorCfg.frameStroke}
                strokeWidth="0.9"
                strokeOpacity="0.65"
              />
              <line
                x1={cx + 8}
                y1={rect.y + rect.h - 6}
                x2={cx + Math.min(cellW - 8, 34)}
                y2={rect.y + 6}
                stroke="#FFFFFF"
                strokeWidth="1.8"
                strokeOpacity="0.7"
              />
              <circle
                cx={cx + cellW / 2}
                cy={rect.y + rect.h / 2}
                r={badgeR}
                fill="rgba(255,255,255,0.92)"
                stroke="#0F766E"
                strokeWidth="1.1"
              />
              <text
                x={cx + cellW / 2}
                y={rect.y + rect.h / 2 + (badgeR < 10 ? 3 : 4)}
                textAnchor="middle"
                fill="#0F172A"
                fontSize={badgeR < 10 ? '8.5' : '10.5'}
                fontWeight="800"
              >
                F
              </text>
              {dIdx > 0 && (
                <rect
                  x={cx - 3}
                  y={rect.y}
                  width={6}
                  height={rect.h}
                  fill={colorCfg.frameFill}
                  stroke={colorCfg.frameStroke}
                  strokeWidth="1"
                />
              )}
            </g>
          );
        })}
        {/* Travesaño / Montante horizontal separador */}
        <rect
          x={frameX + 10}
          y={dividerY}
          width={frameW - 20}
          height={7}
          fill={colorCfg.frameFill}
          stroke={colorCfg.frameStroke}
          strokeWidth="1.2"
        />
      </g>
    );
  };

  const renderLateralFijoPanel = (
    rect: BlueprintLateralFijoRect,
    side: 'izquierdo' | 'derecho'
  ) => {
    const divs = Math.max(1, rect.divisiones || 1);
    const cellH = rect.h / divs;
    const badgeR = Math.max(8, Math.min(12, Math.min(rect.w, cellH) * 0.3));
    const mullionX = side === 'izquierdo' ? rect.x + rect.w - 4 : rect.x - 3;

    return (
      <g
        data-testid={side === 'izquierdo' ? 'blueprint-fijo-izquierdo' : 'blueprint-fijo-derecho'}
        data-fijo-cm={rect.anchoCm}
      >
        {Array.from({ length: divs }).map((_, dIdx) => {
          const cy = rect.y + dIdx * cellH;
          return (
            <g key={`fl-${side}-${dIdx}`}>
              <rect
                x={rect.x}
                y={cy}
                width={rect.w}
                height={cellH}
                fill={panelFill}
                fillOpacity="0.4"
                stroke={colorCfg.frameStroke}
                strokeWidth="1.6"
              />
              <rect
                x={rect.x + 3}
                y={cy + 3}
                width={Math.max(4, rect.w - 6)}
                height={Math.max(4, cellH - 6)}
                fill="none"
                stroke={colorCfg.frameStroke}
                strokeWidth="0.9"
                strokeOpacity="0.65"
              />
              <line
                x1={rect.x + 6}
                y1={cy + cellH - 12}
                x2={rect.x + Math.max(10, rect.w - 8)}
                y2={cy + Math.min(34, cellH * 0.35)}
                stroke="#FFFFFF"
                strokeWidth="1.8"
                strokeOpacity="0.7"
              />
              <circle
                cx={rect.x + rect.w / 2}
                cy={cy + cellH / 2}
                r={badgeR}
                fill="rgba(255,255,255,0.92)"
                stroke="#0F766E"
                strokeWidth="1.1"
              />
              <text
                x={rect.x + rect.w / 2}
                y={cy + cellH / 2 + (badgeR < 10 ? 3 : 4)}
                textAnchor="middle"
                fill="#0F172A"
                fontSize={badgeR < 10 ? '8.5' : '10.5'}
                fontWeight="800"
              >
                F
              </text>
              {dIdx > 0 && (
                <rect
                  x={rect.x}
                  y={cy - 3}
                  width={rect.w}
                  height={6}
                  fill={colorCfg.frameFill}
                  stroke={colorCfg.frameStroke}
                  strokeWidth="1"
                />
              )}
            </g>
          );
        })}
        {/* Poste / Jamba intermedia vertical separadora */}
        <rect
          x={mullionX}
          y={rect.y}
          width={7}
          height={rect.h}
          fill={colorCfg.frameFill}
          stroke={colorCfg.frameStroke}
          strokeWidth="1.2"
        />
      </g>
    );
  };

  return (
    <svg
      id="plano-svg"
      data-has-fijos={fijosLayout.hasAnyFijo ? 'true' : 'false'}
      viewBox="0 0 490 388"
      className="w-full h-auto block select-none"
      role="img"
      aria-label={`Plano técnico de ${lineaCfg.nombre}`}
    >
      <defs>
        <pattern id="cad-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#E2E8F0" strokeWidth="0.6" />
        </pattern>
        <linearGradient id="alum-nat" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>
        <pattern id="alum-mad" width="12" height="12" patternUnits="userSpaceOnUse">
          <rect width="12" height="12" fill="#8B5A2B" />
          <path d="M0 3 Q6 2 12 3 M0 8 Q6 9 12 8" stroke="#6D431D" fill="none" />
        </pattern>
        <pattern id="mosq-mesh" width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill="#E2E8F0" fillOpacity="0.35" />
          <path d="M 6 0 L 0 0 0 6" fill="none" stroke="#475569" strokeWidth="0.65" strokeOpacity="0.65" />
          <line x1="0" y1="0" x2="6" y2="6" stroke="#64748B" strokeWidth="0.3" strokeOpacity="0.3" />
        </pattern>
        <linearGradient id="fill-reflecta-ambar" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="42%" stopColor="#D97706" />
          <stop offset="56%" stopColor="#FFFBEB" />
          <stop offset="100%" stopColor="#92400E" />
        </linearGradient>
        <linearGradient id="fill-reflecta-verde" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="42%" stopColor="#059669" />
          <stop offset="56%" stopColor="#ECFDF5" />
          <stop offset="100%" stopColor="#065F46" />
        </linearGradient>
        <linearGradient id="fill-reflecta-azul" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#BFDBFE" />
          <stop offset="42%" stopColor="#1D4ED8" />
          <stop offset="56%" stopColor="#EFF6FF" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </linearGradient>
        <linearGradient id="fill-espejo-plata" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#CBD5E1" />
          <stop offset="35%" stopColor="#94A3B8" />
          <stop offset="50%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
        <linearGradient id="fill-espejo-bronce" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="38%" stopColor="#B45309" />
          <stop offset="52%" stopColor="#FFFBEB" />
          <stop offset="72%" stopColor="#D97706" />
          <stop offset="100%" stopColor="#78350F" />
        </linearGradient>
        <linearGradient id="fill-espejo-gris" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#94A3B8" />
          <stop offset="38%" stopColor="#334155" />
          <stop offset="52%" stopColor="#E2E8F0" />
          <stop offset="72%" stopColor="#475569" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <pattern id="fill-esmerilado" width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill="#E2E8F0" />
          <circle cx="2" cy="2" r="0.8" fill="#94A3B8" fillOpacity="0.6" />
          <circle cx="6" cy="6" r="0.8" fill="#94A3B8" fillOpacity="0.6" />
        </pattern>
        <pattern id="fill-acrilico-textura" width="8" height="14" patternUnits="userSpaceOnUse">
          <rect width="8" height="14" fill="#E0F2FE" />
          <ellipse cx="4" cy="4" rx="1.2" ry="2.2" fill="#7DD3FC" fillOpacity="0.7" />
          <ellipse cx="4" cy="11" rx="1.0" ry="1.8" fill="#38BDF8" fillOpacity="0.55" />
        </pattern>
        <pattern id="fill-policarbonato" width="6" height="10" patternUnits="userSpaceOnUse">
          <rect width="6" height="10" fill="#F1F5F9" />
          <line x1="0" y1="0" x2="0" y2="10" stroke="#94A3B8" strokeWidth="1.2" />
          <line x1="3" y1="0" x2="3" y2="10" stroke="#CBD5E1" strokeWidth="0.9" />
        </pattern>
        <pattern id="fill-duela-aluminio" width="20" height="10" patternUnits="userSpaceOnUse">
          <rect width="20" height="10" fill="#CBD5E1" />
          <line x1="0" y1="9" x2="20" y2="9" stroke="#475569" strokeWidth="1.3" />
          <line x1="0" y1="2" x2="20" y2="2" stroke="#F8FAFC" strokeWidth="0.8" />
        </pattern>
      </defs>

      <rect width="490" height="388" fill="url(#cad-grid)" />

      {/* Cota Ancho Total Superior */}
      <g pointerEvents="none">
        <line x1={frameX} y1={frameY} x2={frameX} y2={20} stroke="#1D4ED8" strokeWidth="0.9" strokeOpacity="0.6" />
        <line x1={frameX + frameW} y1={frameY} x2={frameX + frameW} y2={20} stroke="#1D4ED8" strokeWidth="0.9" strokeOpacity="0.6" />
        <line x1={frameX + 4} y1={24} x2={frameX + frameW - 4} y2={24} stroke="#1D4ED8" strokeWidth="1.3" />
        <rect x={frameX + frameW / 2 - 54} y={14} width={108} height={19} rx={4} fill="#FFFFFF" stroke="#1D4ED8" strokeOpacity="0.4" />
        <text x={frameX + frameW / 2} y={27} textAnchor="middle" fill="#1D4ED8" fontSize="11" fontWeight="800" fontFamily="monospace">
          Ancho: {params.anchoCm} cm
        </text>
      </g>

      {/* Cota Alto Total Izquierda */}
      <g pointerEvents="none">
        <line x1={frameX} y1={frameY} x2={54} y2={frameY} stroke="#1D4ED8" strokeWidth="0.9" strokeOpacity="0.6" />
        <line x1={frameX} y1={frameY + frameH} x2={54} y2={frameY + frameH} stroke="#1D4ED8" strokeWidth="0.9" strokeOpacity="0.6" />
        <line x1={58} y1={frameY + 4} x2={58} y2={frameY + frameH - 4} stroke="#1D4ED8" strokeWidth="1.3" />
        <g transform={`translate(58, ${frameY + frameH / 2}) rotate(-90)`}>
          <rect x={-48} y={-9} width={96} height={18} rx={4} fill="#FFFFFF" stroke="#1D4ED8" strokeOpacity="0.4" />
          <text x={0} y={4} textAnchor="middle" fill="#1D4ED8" fontSize="10.5" fontWeight="800" fontFamily="monospace">
            Alto: {params.altoCm} cm
          </text>
        </g>
      </g>

      {/* ==================== MOSQUITERO FIJO ==================== */}
      {params.linea === 'mosq-fijo' && (
        <g>
          <rect
            x={frameX}
            y={frameY}
            width={frameW}
            height={frameH}
            fill="url(#mosq-mesh)"
            stroke={colorCfg.frameStroke}
            strokeWidth="2"
          />
          <rect x={frameX} y={frameY} width={frameW} height={14} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX} y={frameY + frameH - 14} width={frameW} height={14} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX} y={frameY} width={14} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + frameW - 14} y={frameY} width={14} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect
            x={frameX + 12}
            y={frameY + 12}
            width={frameW - 24}
            height={frameH - 24}
            fill="none"
            stroke="#0F172A"
            strokeWidth="2.2"
            strokeDasharray="6 3"
          />
          {params.altoCm >= 150 && (
            <rect
              x={frameX + 14}
              y={frameY + frameH / 2 - 4}
              width={frameW - 28}
              height={8}
              fill={colorCfg.frameFill}
              stroke={colorCfg.frameStroke}
            />
          )}
          <rect x={frameX + frameW / 2 - 88} y={frameY + frameH / 2 - 16} width={176} height={32} rx={8} fill="rgba(255,255,255,0.92)" stroke="#475569" />
          <text x={frameX + frameW / 2} y={frameY + frameH / 2 + 4} textAnchor="middle" fill="#0F172A" fontSize="11.5" fontWeight="800">
            MALLA FIJA · {colorCfg.corto.toUpperCase()}
          </text>
        </g>
      )}

      {/* ==================== MOSQUITERO CORREDIZO ==================== */}
      {params.linea === 'mosq-corredizo' && (
        <g>
          <rect x={frameX} y={frameY} width={frameW} height={frameH} fill="#FFFFFF" stroke="#CBD5E1" />
          <rect x={frameX} y={frameY} width={frameW} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX} y={frameY + frameH - 12} width={frameW} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect
            x={params.invertido ? frameX + 4 : frameX + frameW / 2}
            y={frameY + 14}
            width={frameW / 2 - 4}
            height={frameH - 28}
            fill={panelFill}
            fillOpacity="0.28"
            stroke="#94A3B8"
            strokeDasharray="4 3"
          />
          <g transform={`translate(${slideOffset}, 0)`}>
            <rect
              x={params.invertido ? frameX + frameW / 2 : frameX + 2}
              y={frameY + 10}
              width={frameW / 2 - 2}
              height={frameH - 20}
              fill="url(#mosq-mesh)"
              stroke={colorCfg.frameStroke}
              strokeWidth="8"
            />
            <rect
              x={(params.invertido ? frameX + frameW / 2 : frameX + 2) + 6}
              y={frameY + 16}
              width={frameW / 2 - 14}
              height={frameH - 32}
              fill="none"
              stroke="#0F172A"
              strokeWidth="1.8"
              strokeDasharray="5 2"
            />
            <circle cx={(params.invertido ? frameX + frameW / 2 : frameX + 2) + 22} cy={frameY + frameH - 10} r="5" fill="#1D4ED8" stroke="#FFFFFF" strokeWidth="1.5" />
            <circle cx={(params.invertido ? frameX + frameW / 2 : frameX + 2) + frameW / 2 - 24} cy={frameY + frameH - 10} r="5" fill="#1D4ED8" stroke="#FFFFFF" strokeWidth="1.5" />
            <circle cx={(params.invertido ? frameX + frameW * 0.75 : frameX + frameW * 0.25)} cy={frameY + frameH / 2} r="15" fill="rgba(29,78,216,0.9)" />
            <text x={(params.invertido ? frameX + frameW * 0.75 : frameX + frameW * 0.25)} y={frameY + frameH / 2 + 4} textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="800">
              {params.invertido ? '←' : '→'}
            </text>
          </g>
        </g>
      )}

      {/* ==================== MOSQUITERO ABATIBLE ==================== */}
      {params.linea === 'mosq-abatible' && (
        <g>
          <rect x={frameX} y={frameY} width={frameW} height={frameH} fill="#F8FAFC" stroke={colorCfg.frameStroke} strokeWidth="2" />
          <rect x={frameX} y={frameY} width={frameW} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX} y={frameY + frameH - 12} width={frameW} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + frameW - 12} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />

          <g
            transform={
              params.invertido
                ? `translate(${frameX + frameW - 12}, 0) scale(${swingScaleX}, 1) translate(${-(frameX + frameW - 12)}, 0)`
                : `translate(${frameX + 12}, 0) scale(${swingScaleX}, 1) translate(${-(frameX + 12)}, 0)`
            }
          >
            <rect
              x={frameX + 12}
              y={frameY + 12}
              width={frameW - 24}
              height={frameH - 24}
              fill="url(#mosq-mesh)"
              stroke={colorCfg.frameStroke}
              strokeWidth="8"
            />
            <rect
              x={frameX + 18}
              y={frameY + 18}
              width={frameW - 36}
              height={frameH - 36}
              fill="none"
              stroke="#0F172A"
              strokeWidth="1.6"
              strokeDasharray="5 2"
            />
            <line
              x1={params.invertido ? frameX + frameW - 14 : frameX + 14}
              y1={frameY + 14}
              x2={params.invertido ? frameX + 16 : frameX + frameW - 16}
              y2={frameY + frameH / 2}
              stroke="#1D4ED8"
              strokeWidth="1.4"
              strokeDasharray="6 4"
            />
            <line
              x1={params.invertido ? frameX + frameW - 14 : frameX + 14}
              y1={frameY + frameH - 14}
              x2={params.invertido ? frameX + 16 : frameX + frameW - 16}
              y2={frameY + frameH / 2}
              stroke="#1D4ED8"
              strokeWidth="1.4"
              strokeDasharray="6 4"
            />
            <rect x={params.invertido ? frameX + frameW - 16 : frameX + 8} y={frameY + 34} width={8} height={20} rx={2} fill="#1D4ED8" />
            <rect x={params.invertido ? frameX + frameW - 16 : frameX + 8} y={frameY + frameH - 54} width={8} height={20} rx={2} fill="#1D4ED8" />
            <rect
              x={params.invertido ? frameX + 20 : frameX + frameW - 28}
              y={frameY + frameH / 2 - 16}
              width={8}
              height={32}
              rx={3}
              fill="#F59E0B"
              stroke="#0F172A"
              strokeWidth="1"
            />
            <rect x={frameX + frameW / 2 - 94} y={frameY + frameH / 2 - 16} width={188} height={32} rx={8} fill="rgba(255,255,255,0.92)" stroke="#475569" />
            <text x={frameX + frameW / 2} y={frameY + frameH / 2 + 4} textAnchor="middle" fill="#0F172A" fontSize="11.5" fontWeight="800">
              MOSQ. ABATIBLE · {colorCfg.corto.toUpperCase()}
            </text>
          </g>
        </g>
      )}

      {/* ==================== CANCEL PARA BAÑO (ALUMER) ==================== */}
      {esCancel && (
        <g>
          <rect x={frameX} y={frameY} width={frameW} height={frameH} fill="#F8FAFC" />

          {/* Hoja fija baño */}
          <rect
            x={params.invertido ? innerX + innerW / 2 : innerX}
            y={innerY}
            width={innerW / 2}
            height={innerH}
            fill={panelFill}
            fillOpacity="0.45"
            stroke={colorCfg.frameStroke}
            strokeWidth="4"
          />
          {/* Hoja corrediza colgante baño */}
          <g transform={`translate(${slideOffset * 0.85}, 0)`}>
            <rect
              x={params.invertido ? innerX : innerX + innerW / 2 - 4}
              y={innerY}
              width={innerW / 2 + 2}
              height={innerH}
              fill={panelFill}
              fillOpacity="0.58"
              stroke={colorCfg.frameStroke}
              strokeWidth="5"
            />
            <circle cx={(params.invertido ? innerX + 20 : innerX + innerW / 2 + 16)} cy={innerY - 2} r="4.2" fill="#1D4ED8" stroke="#FFFFFF" strokeWidth="1.4" />
            <circle cx={(params.invertido ? innerX + innerW / 2 - 16 : innerX + innerW - 18)} cy={innerY - 2} r="4.2" fill="#1D4ED8" stroke="#FFFFFF" strokeWidth="1.4" />
            <rect
              x={(params.invertido ? innerX + 16 : innerX + innerW / 2 + 14)}
              y={innerY + innerH * 0.48}
              width={Math.max(16, innerW / 2 - 32)}
              height={6}
              rx={3}
              fill="#475569"
            />
            <circle
              cx={(params.invertido ? innerX + innerW * 0.25 : innerX + innerW * 0.75)}
              cy={innerY + innerH * 0.34}
              r="13"
              fill="rgba(29,78,216,0.9)"
            />
            <text
              x={(params.invertido ? innerX + innerW * 0.25 : innerX + innerW * 0.75)}
              y={innerY + innerH * 0.34 + 4}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="12.5"
              fontWeight="800"
            >
              {params.invertido ? '→' : '←'}
            </text>
          </g>

          {/* Fijos adicionales si aplica */}
          {fijosLayout.fijoIzquierdoRect && renderLateralFijoPanel(fijosLayout.fijoIzquierdoRect, 'izquierdo')}
          {fijosLayout.fijoDerechoRect && renderLateralFijoPanel(fijosLayout.fijoDerechoRect, 'derecho')}
          {fijosLayout.fijoSuperiorRect && renderHorizontalFijoPanel(fijosLayout.fijoSuperiorRect, 'superior')}
          {fijosLayout.fijoInferiorRect && renderHorizontalFijoPanel(fijosLayout.fijoInferiorRect, 'inferior')}

          {/* Marco exterior Cancel */}
          <rect x={frameX} y={frameY} width={frameW} height={14} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX} y={frameY + frameH - 10} width={frameW} height={10} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX} y={frameY} width={10} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + frameW - 10} y={frameY} width={10} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
        </g>
      )}

      {/* ==================== PUERTAS ==================== */}
      {esPuerta && (
        <g>
          <rect x={frameX} y={frameY} width={frameW} height={frameH} fill="#F8FAFC" />
          {(() => {
            const doorX = innerX + 2;
            const doorY = innerY + 2;
            const doorW = Math.max(24, innerW - 4);
            const doorH = fijosLayout.fijoInferiorRect ? Math.max(24, innerH - 2) : frameY + frameH - doorY - 2;
            return (
              <>
                <g
                  transform={
                    params.sentidoPuerta === 'izq'
                      ? `translate(${doorX}, 0) scale(${swingScaleX}, 1) translate(${-doorX}, 0)`
                      : `translate(${doorX + doorW}, 0) scale(${swingScaleX}, 1) translate(${-(doorX + doorW)}, 0)`
                  }
                >
                  <rect
                    x={doorX}
                    y={doorY}
                    width={doorW}
                    height={doorH}
                    fill={panelFill}
                    fillOpacity="0.42"
                    stroke={colorCfg.frameStroke}
                    strokeWidth="8"
                  />
                  {params.puertaIntermedio && (
                    <rect
                      x={doorX}
                      y={doorY + doorH * 0.5}
                      width={doorW}
                      height={12}
                      fill={colorCfg.frameFill}
                      stroke={colorCfg.frameStroke}
                    />
                  )}
                  <rect
                    x={doorX}
                    y={doorY + doorH - (params.puertaEconomica ? 16 : 22)}
                    width={doorW}
                    height={params.puertaEconomica ? 14 : 20}
                    fill={colorCfg.frameFill}
                    stroke={colorCfg.frameStroke}
                  />
                  <polyline
                    points={
                      params.sentidoPuerta === 'izq'
                        ? `${doorX},${doorY} ${doorX + doorW},${doorY + doorH / 2} ${doorX},${doorY + doorH}`
                        : `${doorX + doorW},${doorY} ${doorX},${doorY + doorH / 2} ${doorX + doorW},${doorY + doorH}`
                    }
                    fill="none"
                    stroke="#1D4ED8"
                    strokeWidth="1.5"
                    strokeDasharray="5 4"
                  />
                  <rect
                    x={params.sentidoPuerta === 'izq' ? doorX + doorW - 18 : doorX + 10}
                    y={doorY + doorH * 0.45}
                    width={8}
                    height={22}
                    rx={3}
                    fill="#0F172A"
                  />
                </g>

                {[0.18, 0.5, 0.84].map((ratio, idx) => (
                  <rect
                    key={idx}
                    x={params.sentidoPuerta === 'izq' ? doorX - 5 : doorX + doorW - 4}
                    y={doorY + doorH * ratio - 7}
                    width={9}
                    height={14}
                    rx={2}
                    fill="#1D4ED8"
                  />
                ))}
              </>
            );
          })()}

          {/* Fijos laterales y fijo superior/inferior */}
          {fijosLayout.fijoIzquierdoRect && renderLateralFijoPanel(fijosLayout.fijoIzquierdoRect, 'izquierdo')}
          {fijosLayout.fijoDerechoRect && renderLateralFijoPanel(fijosLayout.fijoDerechoRect, 'derecho')}
          {fijosLayout.fijoSuperiorRect && renderHorizontalFijoPanel(fijosLayout.fijoSuperiorRect, 'superior')}
          {fijosLayout.fijoInferiorRect && renderHorizontalFijoPanel(fijosLayout.fijoInferiorRect, 'inferior')}

          {/* Marco exterior puerta */}
          <rect x={frameX} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + frameW - 12} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX} y={frameY} width={frameW} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          {fijosLayout.fijoInferiorRect && (
            <rect x={frameX + 12} y={frameY + frameH - 12} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          )}

          {params.linea === 'puerta-europea' && !fijosLayout.fijoSuperiorRect && (
            <g>
              <rect x={innerX + Math.max(6, (innerW - 196) / 2)} y={innerY + 12} width={Math.min(196, innerW - 12)} height={22} rx={6} fill="rgba(15,23,42,0.85)" />
              <text x={innerX + innerW / 2} y={innerY + 26} textAnchor="middle" fill="#FDE68A" fontSize="9.5" fontWeight="800">
                6 Escuadras (4 Hoja 45° + 2 Marco)
              </text>
            </g>
          )}
        </g>
      )}

      {/* ==================== VENTANA FIJA (FIJO 3" ALUMER) ==================== */}
      {!esPuerta && !esMosq && !esCancel && params.apertura === 'fija' && (
        <g>
          <rect x={frameX} y={frameY} width={frameW} height={frameH} fill="#FFFFFF" />
          <rect
            x={innerX}
            y={innerY}
            width={innerW}
            height={innerH}
            fill={panelFill}
            fillOpacity="0.48"
            stroke={colorCfg.frameStroke}
            strokeWidth="2"
          />
          <rect
            x={innerX + 5}
            y={innerY + 5}
            width={Math.max(8, innerW - 10)}
            height={Math.max(8, innerH - 10)}
            fill="none"
            stroke={colorCfg.frameStroke}
            strokeWidth="1.5"
          />
          {params.anchoCm > 160 && !fijosLayout.hasHorizontalFijos && (
            <rect
              x={innerX + innerW / 2 - 5}
              y={innerY}
              width={10}
              height={innerH}
              fill={colorCfg.frameFill}
              stroke={colorCfg.frameStroke}
            />
          )}
          <line x1={innerX + 16} y1={innerY + innerH - 22} x2={innerX + Math.min(innerW - 16, 68)} y2={innerY + 20} stroke="#FFFFFF" strokeWidth="2.4" strokeOpacity="0.75" />
          <line x1={innerX + 30} y1={innerY + innerH - 16} x2={innerX + Math.min(innerW - 10, 80)} y2={innerY + 30} stroke="#FFFFFF" strokeWidth="1.6" strokeOpacity="0.55" />

          <circle cx={innerX + innerW / 2} cy={innerY + innerH / 2} r="15" fill="rgba(255,255,255,0.92)" stroke="#64748B" />
          <text x={innerX + innerW / 2} y={innerY + innerH / 2 + 5} textAnchor="middle" fill="#0F172A" fontSize="13.5" fontWeight="800">
            F
          </text>

          {fijosLayout.fijoIzquierdoRect && renderLateralFijoPanel(fijosLayout.fijoIzquierdoRect, 'izquierdo')}
          {fijosLayout.fijoDerechoRect && renderLateralFijoPanel(fijosLayout.fijoDerechoRect, 'derecho')}
          {fijosLayout.fijoSuperiorRect && renderHorizontalFijoPanel(fijosLayout.fijoSuperiorRect, 'superior')}
          {fijosLayout.fijoInferiorRect && renderHorizontalFijoPanel(fijosLayout.fijoInferiorRect, 'inferior')}

          <rect x={frameX} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + frameW - 12} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY + frameH - 12} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
        </g>
      )}

      {/* ==================== VENTANA GUILLOTINA ==================== */}
      {!esPuerta && !esMosq && !esCancel && params.apertura === 'guillotina' && (
        <g>
          <rect x={frameX} y={frameY} width={frameW} height={frameH} fill="#FFFFFF" />
          {(() => {
            const sashH = innerH / 2 + 5;
            const slideY = -t * (innerH * 0.42);
            return (
              <>
                <g>
                  <rect x={innerX} y={innerY} width={innerW} height={sashH} fill={panelFill} fillOpacity="0.45" stroke={colorCfg.frameStroke} strokeWidth="2" />
                  <rect x={innerX} y={innerY} width={innerW} height={8} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={innerX} y={innerY + sashH - 8} width={innerW} height={8} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={innerX} y={innerY} width={7} height={sashH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={innerX + innerW - 7} y={innerY} width={7} height={sashH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <circle cx={innerX + innerW / 2} cy={innerY + sashH / 2} r="11" fill="rgba(255,255,255,0.9)" stroke="#64748B" />
                  <text x={innerX + innerW / 2} y={innerY + sashH / 2 + 4} textAnchor="middle" fill="#0F172A" fontSize="10.5" fontWeight="800">F</text>
                </g>

                <g transform={`translate(0, ${slideY})`}>
                  <rect x={innerX + 2} y={innerY + innerH - sashH} width={Math.max(12, innerW - 4)} height={sashH} fill={panelFill} fillOpacity="0.58" stroke={colorCfg.frameStroke} strokeWidth="2" />
                  <rect x={innerX + 2} y={innerY + innerH - sashH} width={Math.max(12, innerW - 4)} height={8} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={innerX + 2} y={innerY + innerH - 9} width={Math.max(12, innerW - 4)} height={9} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={innerX + 2} y={innerY + innerH - sashH} width={7} height={sashH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={innerX + innerW - 9} y={innerY + innerH - sashH} width={7} height={sashH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <circle cx={innerX + innerW / 2} cy={innerY + innerH - sashH / 2} r="12" fill="rgba(29,78,216,0.9)" />
                  <text x={innerX + innerW / 2} y={innerY + innerH - sashH / 2 + 4} textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="800">
                    ↑
                  </text>
                </g>
              </>
            );
          })()}

          {fijosLayout.fijoIzquierdoRect && renderLateralFijoPanel(fijosLayout.fijoIzquierdoRect, 'izquierdo')}
          {fijosLayout.fijoDerechoRect && renderLateralFijoPanel(fijosLayout.fijoDerechoRect, 'derecho')}
          {fijosLayout.fijoSuperiorRect && renderHorizontalFijoPanel(fijosLayout.fijoSuperiorRect, 'superior')}
          {fijosLayout.fijoInferiorRect && renderHorizontalFijoPanel(fijosLayout.fijoInferiorRect, 'inferior')}

          <rect x={frameX} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + frameW - 12} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY + frameH - 12} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
        </g>
      )}

      {/* ==================== ABATIBLE VERTICAL Y OSCILOBATIENTE ==================== */}
      {!esPuerta && !esMosq && !esCancel && (params.apertura === 'abatible' || params.apertura === 'oscilobatiente') && (
        <g>
          <rect x={frameX} y={frameY} width={frameW} height={frameH} fill="#FFFFFF" />
          {(() => {
            const numHojas = Math.max(1, Math.min(2, params.hojas >= 2 ? 2 : 1));
            const leafW = innerW / numHojas;
            const isOsc = params.apertura === 'oscilobatiente';
            const turnT = isOsc ? Math.max(0, (t - 0.5) * 2) : t;
            const tiltT = isOsc ? Math.min(1, t * 2) * (1 - turnT) : 0;

            return Array.from({ length: numHojas }).map((_, idx) => {
              const x = innerX + idx * leafW;
              const hingeLeft = idx === 0 ? !params.invertido : false;
              const pivotX = hingeLeft ? x : x + leafW;
              const sx = 1 - turnT * 0.58;
              const sy = 1 - tiltT * 0.14;
              const dyTilt = tiltT * 10;

              return (
                <g
                  key={idx}
                  transform={`translate(${pivotX}, ${innerY + innerH}) scale(${sx}, ${sy}) translate(${-pivotX}, ${-(innerY + innerH - dyTilt)})`}
                >
                  <rect x={x} y={innerY} width={leafW} height={innerH} fill={panelFill} fillOpacity="0.48" stroke={colorCfg.frameStroke} strokeWidth="2" />
                  <rect x={x} y={innerY} width={leafW} height={9} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={x} y={innerY + innerH - 9} width={leafW} height={9} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={x} y={innerY} width={7} height={innerH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={x + leafW - 7} y={innerY} width={7} height={innerH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />

                  <polyline
                    points={
                      hingeLeft
                        ? `${x + 7},${innerY + 9} ${x + leafW - 7},${innerY + innerH / 2} ${x + 7},${innerY + innerH - 9}`
                        : `${x + leafW - 7},${innerY + 9} ${x + 7},${innerY + innerH / 2} ${x + leafW - 7},${innerY + innerH - 9}`
                    }
                    fill="none"
                    stroke="#1D4ED8"
                    strokeWidth="1.6"
                    strokeDasharray="5 4"
                  />
                  {isOsc && (
                    <polyline
                      points={`${x + 7},${innerY + innerH - 9} ${x + leafW / 2},${innerY + 9} ${x + leafW - 7},${innerY + innerH - 9}`}
                      fill="none"
                      stroke="#059669"
                      strokeWidth="1.6"
                      strokeDasharray="4 3"
                    />
                  )}
                  <rect
                    x={hingeLeft ? x + leafW - 13 : x + 6}
                    y={innerY + innerH / 2 - 11}
                    width={7}
                    height={22}
                    rx={2}
                    fill="#0F172A"
                  />
                </g>
              );
            });
          })()}

          {fijosLayout.fijoIzquierdoRect && renderLateralFijoPanel(fijosLayout.fijoIzquierdoRect, 'izquierdo')}
          {fijosLayout.fijoDerechoRect && renderLateralFijoPanel(fijosLayout.fijoDerechoRect, 'derecho')}
          {fijosLayout.fijoSuperiorRect && renderHorizontalFijoPanel(fijosLayout.fijoSuperiorRect, 'superior')}
          {fijosLayout.fijoInferiorRect && renderHorizontalFijoPanel(fijosLayout.fijoInferiorRect, 'inferior')}

          <rect x={frameX} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + frameW - 12} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY + frameH - 12} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
        </g>
      )}

      {/* ==================== BANDEROLA / PROYECCIÓN ==================== */}
      {!esPuerta && !esMosq && !esCancel && (params.apertura === 'banderola' || params.apertura === 'proyeccion') && (
        <g>
          <rect x={frameX} y={frameY} width={frameW} height={frameH} fill="#FFFFFF" />
          <g transform={`translate(0, ${innerY}) scale(1, ${1 - t * 0.28}) translate(0, ${-innerY})`}>
            <rect x={innerX} y={innerY} width={innerW} height={innerH} fill={panelFill} fillOpacity="0.52" stroke={colorCfg.frameStroke} strokeWidth="2" />
            <rect x={innerX} y={innerY} width={innerW} height={9} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
            <rect x={innerX} y={innerY + innerH - 9} width={innerW} height={9} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
            <rect x={innerX} y={innerY} width={7} height={innerH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
            <rect x={innerX + innerW - 7} y={innerY} width={7} height={innerH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />

            <polyline
              points={`${innerX + 9},${innerY + 9} ${innerX + innerW / 2},${innerY + innerH - 9} ${innerX + innerW - 9},${innerY + 9}`}
              fill="none"
              stroke={params.apertura === 'proyeccion' ? '#0284C7' : '#1D4ED8'}
              strokeWidth="1.9"
              strokeDasharray="5 4"
            />
            {params.apertura === 'proyeccion' && (
              <>
                <line x1={innerX + 7} y1={innerY + innerH * 0.35} x2={innerX + 18} y2={innerY + innerH * 0.52} stroke="#0F172A" strokeWidth="2" />
                <line x1={innerX + innerW - 7} y1={innerY + innerH * 0.35} x2={innerX + innerW - 18} y2={innerY + innerH * 0.52} stroke="#0F172A" strokeWidth="2" />
              </>
            )}
            <rect x={innerX + innerW / 2 - 13} y={innerY + innerH - 15} width={26} height={6.5} rx={2} fill="#0F172A" />
          </g>

          {fijosLayout.fijoIzquierdoRect && renderLateralFijoPanel(fijosLayout.fijoIzquierdoRect, 'izquierdo')}
          {fijosLayout.fijoDerechoRect && renderLateralFijoPanel(fijosLayout.fijoDerechoRect, 'derecho')}
          {fijosLayout.fijoSuperiorRect && renderHorizontalFijoPanel(fijosLayout.fijoSuperiorRect, 'superior')}
          {fijosLayout.fijoInferiorRect && renderHorizontalFijoPanel(fijosLayout.fijoInferiorRect, 'inferior')}

          <rect x={frameX} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + frameW - 12} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY + frameH - 12} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
        </g>
      )}

      {/* ==================== VENTANA DE PROTECCIÓN ==================== */}
      {!esPuerta && !esMosq && !esCancel && params.apertura === 'proteccion' && (
        <g data-testid="blueprint-proteccion">
          <rect x={frameX} y={frameY} width={frameW} height={frameH} fill="#FFFFFF" />
          <rect x={innerX} y={innerY} width={innerW} height={innerH} fill={panelFill} fillOpacity="0.45" stroke={colorCfg.frameStroke} strokeWidth="1.5" />
          {(() => {
            const barCount = Math.max(3, Math.min(10, Math.floor((fijosLayout.mainRect.anchoCm - 12) / 15) + 1));
            const step = innerW / (barCount + 1);
            return (
              <>
                {Array.from({ length: barCount }).map((_, idx) => {
                  const bx = innerX + step * (idx + 1) - 3;
                  return (
                    <rect
                      key={idx}
                      x={bx}
                      y={innerY}
                      width={6}
                      height={innerH}
                      fill={colorCfg.frameFill}
                      stroke={colorCfg.frameStroke}
                      strokeWidth="1.2"
                    />
                  );
                })}
                {fijosLayout.mainRect.altoCm >= 120 && (
                  <rect
                    x={innerX}
                    y={innerY + innerH / 2 - 4}
                    width={innerW}
                    height={8}
                    fill={colorCfg.frameFill}
                    stroke={colorCfg.frameStroke}
                    strokeWidth="1.2"
                  />
                )}
              </>
            );
          })()}

          {fijosLayout.fijoIzquierdoRect && renderLateralFijoPanel(fijosLayout.fijoIzquierdoRect, 'izquierdo')}
          {fijosLayout.fijoDerechoRect && renderLateralFijoPanel(fijosLayout.fijoDerechoRect, 'derecho')}
          {fijosLayout.fijoSuperiorRect && renderHorizontalFijoPanel(fijosLayout.fijoSuperiorRect, 'superior')}
          {fijosLayout.fijoInferiorRect && renderHorizontalFijoPanel(fijosLayout.fijoInferiorRect, 'inferior')}

          <rect x={frameX} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + frameW - 12} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY + frameH - 12} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
        </g>
      )}

      {/* ==================== PLEGABLE / TIPO LIBRO ==================== */}
      {!esPuerta && !esMosq && !esCancel && params.apertura === 'plegable' && (
        <g>
          <rect x={frameX} y={frameY} width={frameW} height={frameH} fill="#FFFFFF" />
          {(() => {
            const numHojas = Math.max(2, Math.min(4, params.hojas || 3));
            const leafW = innerW / numHojas;
            const foldScale = 1 - t * 0.68;

            return Array.from({ length: numHojas }).map((_, idx) => {
              const foldedLeafW = leafW * foldScale;
              const startX = params.invertido
                ? innerX + innerW - (numHojas - idx) * foldedLeafW
                : innerX + idx * foldedLeafW;

              return (
                <g key={idx}>
                  <rect x={startX} y={innerY} width={foldedLeafW} height={innerH} fill={panelFill} fillOpacity="0.48" stroke={colorCfg.frameStroke} strokeWidth="2" />
                  <rect x={startX} y={innerY} width={foldedLeafW} height={9} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={startX} y={innerY + innerH - 9} width={foldedLeafW} height={9} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={startX} y={innerY} width={6} height={innerH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={startX + foldedLeafW - 6} y={innerY} width={6} height={innerH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  {idx > 0 && (
                    <circle cx={startX} cy={innerY + innerH * 0.5} r="4.2" fill="#1D4ED8" stroke="#FFFFFF" strokeWidth="1.2" />
                  )}
                  <polyline
                    points={`${startX + 6},${innerY + 12} ${startX + foldedLeafW / 2},${innerY + innerH / 2} ${startX + 6},${innerY + innerH - 12}`}
                    fill="none"
                    stroke="#1D4ED8"
                    strokeWidth="1.3"
                    strokeDasharray="4 3"
                  />
                </g>
              );
            });
          })()}

          {fijosLayout.fijoIzquierdoRect && renderLateralFijoPanel(fijosLayout.fijoIzquierdoRect, 'izquierdo')}
          {fijosLayout.fijoDerechoRect && renderLateralFijoPanel(fijosLayout.fijoDerechoRect, 'derecho')}
          {fijosLayout.fijoSuperiorRect && renderHorizontalFijoPanel(fijosLayout.fijoSuperiorRect, 'superior')}
          {fijosLayout.fijoInferiorRect && renderHorizontalFijoPanel(fijosLayout.fijoInferiorRect, 'inferior')}

          <rect x={frameX} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + frameW - 12} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY + frameH - 12} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
        </g>
      )}

      {/* ==================== VENTANA CORREDIZA ESTÁNDAR ==================== */}
      {!esPuerta && !esMosq && !esCancel && params.apertura === 'corrediza' && (
        <g>
          <rect x={frameX} y={frameY} width={frameW} height={frameH} fill="#FFFFFF" />
          {(() => {
            const numHojas = Math.max(2, Math.min(4, params.hojas || 2));
            const isDosCorredizas2H =
              numHojas === 2 &&
              resolveConfiguracionHojasCorrediza(params) === 'dos-corredizas';
            const leafW = innerW / numHojas;
            const leafIndices = Array.from({ length: numHojas }, (_, i) => i);
            const isLeafMovil = (idx: number) =>
              (numHojas === 2 && (isDosCorredizas2H || (params.invertido ? idx === 0 : idx === 1))) ||
              (numHojas === 3 && idx === 1) ||
              (numHojas === 4 && (idx === 1 || idx === 2));

            const orderedIndices = [
              ...leafIndices.filter((idx) => !isLeafMovil(idx)),
              ...leafIndices.filter((idx) => isLeafMovil(idx)),
            ];

            return orderedIndices.map((idx) => {
              const x = innerX + idx * leafW;
              const isMovil = isLeafMovil(idx);
              const tx = isDosCorredizas2H
                ? (idx === 0 ? 1 : -1) * t * (leafW * 0.42)
                : computeCorredizaLeafTranslateX({
                    numHojas,
                    idx,
                    leafW,
                    t,
                    invertido: Boolean(params.invertido),
                    slideOffset,
                  });
              const arrowChar = isDosCorredizas2H
                ? idx === 0
                  ? '→'
                  : '←'
                : params.invertido
                  ? '→'
                  : '←';
              const badgeR = Math.max(9.5, Math.min(13.5, leafW * 0.26));

              return (
                <g key={idx} transform={`translate(${tx}, 0)`}>
                  <rect
                    x={x}
                    y={innerY}
                    width={leafW}
                    height={innerH}
                    fill={panelFill}
                    fillOpacity="0.48"
                    stroke={colorCfg.frameStroke}
                    strokeWidth="2"
                  />
                  <line
                    x1={x + Math.min(14, leafW * 0.25)}
                    y1={innerY + innerH - 22}
                    x2={x + Math.min(leafW - 10, 48)}
                    y2={innerY + 20}
                    stroke="#FFFFFF"
                    strokeWidth="2"
                    strokeOpacity="0.7"
                  />
                  <rect x={x} y={innerY} width={leafW} height={9} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={x} y={innerY + innerH - 11} width={leafW} height={11} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={x} y={innerY} width={7} height={innerH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
                  <rect x={x + leafW - 7} y={innerY} width={7} height={innerH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />

                  <circle
                    cx={x + leafW / 2}
                    cy={innerY + innerH / 2}
                    r={badgeR}
                    fill={isMovil ? 'rgba(29,78,216,0.9)' : 'rgba(255,255,255,0.9)'}
                    stroke="#64748B"
                  />
                  <text
                    x={x + leafW / 2}
                    y={innerY + innerH / 2 + 4.5}
                    textAnchor="middle"
                    fill={isMovil ? '#FFFFFF' : '#0F172A'}
                    fontSize={badgeR < 11 ? '10.5' : '12.5'}
                    fontWeight="800"
                  >
                    {isMovil ? arrowChar : 'F'}
                  </text>
                </g>
              );
            });
          })()}

          {fijosLayout.fijoIzquierdoRect && renderLateralFijoPanel(fijosLayout.fijoIzquierdoRect, 'izquierdo')}
          {fijosLayout.fijoDerechoRect && renderLateralFijoPanel(fijosLayout.fijoDerechoRect, 'derecho')}
          {fijosLayout.fijoSuperiorRect && renderHorizontalFijoPanel(fijosLayout.fijoSuperiorRect, 'superior')}
          {fijosLayout.fijoInferiorRect && renderHorizontalFijoPanel(fijosLayout.fijoInferiorRect, 'inferior')}

          <rect x={frameX} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + frameW - 12} y={frameY} width={12} height={frameH} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
          <rect x={frameX + 12} y={frameY + frameH - 12} width={frameW - 24} height={12} fill={colorCfg.frameFill} stroke={colorCfg.frameStroke} />
        </g>
      )}

      {/* Cotas parciales verticales (derecha) cuando hay fijo superior o inferior */}
      {fijosLayout.hasVerticalFijos && (
        <g pointerEvents="none" data-testid="blueprint-cotas-verticales">
          {fijosLayout.verticalSegments.map((seg) => {
            const dimX = frameX + frameW + 16;
            const midY = seg.y + seg.h / 2;
            const isFijo = seg.kind !== 'main';
            const strokeCol = isFijo ? '#0F766E' : '#1D4ED8';
            return (
              <g key={`vseg-${seg.kind}`}>
                <line x1={frameX + frameW + 2} y1={seg.y} x2={dimX + 4} y2={seg.y} stroke={strokeCol} strokeWidth="0.85" strokeOpacity="0.65" />
                <line x1={frameX + frameW + 2} y1={seg.y + seg.h} x2={dimX + 4} y2={seg.y + seg.h} stroke={strokeCol} strokeWidth="0.85" strokeOpacity="0.65" />
                <line x1={dimX} y1={seg.y + 2} x2={dimX} y2={seg.y + seg.h - 2} stroke={strokeCol} strokeWidth="1.25" />
                <circle cx={dimX} cy={seg.y + 2} r="1.8" fill={strokeCol} />
                <circle cx={dimX} cy={seg.y + seg.h - 2} r="1.8" fill={strokeCol} />
                <rect
                  x={dimX + 7}
                  y={midY - 8.5}
                  width={76}
                  height={17}
                  rx={4}
                  fill="#FFFFFF"
                  stroke={strokeCol}
                  strokeOpacity="0.45"
                />
                <text
                  x={dimX + 45}
                  y={midY + 3.5}
                  textAnchor="middle"
                  fill={strokeCol}
                  fontSize="9.2"
                  fontWeight="800"
                  fontFamily="monospace"
                >
                  {seg.kind === 'sup'
                    ? `FS ${formatCotaCm(seg.cm)}`
                    : seg.kind === 'inf'
                      ? `FI ${formatCotaCm(seg.cm)}`
                      : formatCotaCm(seg.cm)}
                </text>
              </g>
            );
          })}
        </g>
      )}

      {/* Cotas parciales horizontales (abajo) cuando hay fijos laterales izquierdo/derecho */}
      {fijosLayout.hasHorizontalFijos && (
        <g pointerEvents="none" data-testid="blueprint-cotas-horizontales">
          {fijosLayout.horizontalSegments.map((seg) => {
            const dimY = frameY + frameH + 18;
            const midX = seg.x + seg.w / 2;
            const isFijo = seg.kind !== 'main';
            const strokeCol = isFijo ? '#0F766E' : '#1D4ED8';
            const pillW = Math.max(46, Math.min(72, seg.w + 10));
            return (
              <g key={`hseg-${seg.kind}`}>
                <line x1={seg.x} y1={frameY + frameH + 2} x2={seg.x} y2={dimY + 4} stroke={strokeCol} strokeWidth="0.85" strokeOpacity="0.65" />
                <line x1={seg.x + seg.w} y1={frameY + frameH + 2} x2={seg.x + seg.w} y2={dimY + 4} stroke={strokeCol} strokeWidth="0.85" strokeOpacity="0.65" />
                <line x1={seg.x + 2} y1={dimY} x2={seg.x + seg.w - 2} y2={dimY} stroke={strokeCol} strokeWidth="1.25" />
                <circle cx={seg.x + 2} cy={dimY} r="1.8" fill={strokeCol} />
                <circle cx={seg.x + seg.w - 2} cy={dimY} r="1.8" fill={strokeCol} />
                <rect
                  x={midX - pillW / 2}
                  y={dimY + 6}
                  width={pillW}
                  height={16}
                  rx={4}
                  fill="#FFFFFF"
                  stroke={strokeCol}
                  strokeOpacity="0.45"
                />
                <text
                  x={midX}
                  y={dimY + 17.5}
                  textAnchor="middle"
                  fill={strokeCol}
                  fontSize="9.2"
                  fontWeight="800"
                  fontFamily="monospace"
                >
                  {formatCotaCm(seg.cm)}
                </text>
              </g>
            );
          })}
        </g>
      )}

      {/* Pie del plano */}
      <text x={245} y={374} textAnchor="middle" fill="#475569" fontSize="10" fontWeight="700" fontFamily="monospace">
        {footerText}
      </text>
    </svg>
  );
};
