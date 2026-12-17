import React from 'react';
import type {
  OfficialProfileDimensions,
  OfficialSvgArchetype,
} from '../utils/catalogMetadata';

interface Props {
  archetype: OfficialSvgArchetype;
  clave: string;
  dimensions?: OfficialProfileDimensions;
  size?: number;
  className?: string;
}

interface ShapeBounds {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

const DEFAULT_BOUNDS: ShapeBounds = { x1: 22, x2: 98, y1: 18, y2: 84 };

function getArchetypeBounds(archetype: OfficialSvgArchetype): ShapeBounds {
  switch (archetype) {
    case 'bolsa':
    case 'bolsa-lisa':
      return { x1: 20, x2: 100, y1: 20, y2: 82 };
    case 'bolsa-corta':
      return { x1: 20, x2: 100, y1: 28, y2: 76 };
    case 'escalonado':
      return { x1: 18, x2: 102, y1: 18, y2: 84 };
    case 'tapa':
      return { x1: 16, x2: 104, y1: 38, y2: 70 };
    case 'tapa-lisa':
      return { x1: 16, x2: 104, y1: 44, y2: 64 };
    case 'junquillo':
      return { x1: 30, x2: 90, y1: 22, y2: 80 };
    case 'esquinero':
    case 'angulo':
      return { x1: 22, x2: 96, y1: 16, y2: 88 };
    case 'solera':
      return { x1: 14, x2: 106, y1: 44, y2: 60 };
    case 'tee':
      return { x1: 18, x2: 102, y1: 18, y2: 86 };
    case 'union':
      return { x1: 18, x2: 102, y1: 26, y2: 78 };
    case 'riel':
      return { x1: 14, x2: 106, y1: 30, y2: 82 };
    case 'cabezal':
      return { x1: 14, x2: 106, y1: 20, y2: 78 };
    case 'jamba':
      return { x1: 20, x2: 100, y1: 18, y2: 82 };
    case 'cerco':
      return { x1: 28, x2: 92, y1: 16, y2: 86 };
    case 'traslape':
      return { x1: 24, x2: 96, y1: 18, y2: 86 };
    case 'zoclo':
      return { x1: 26, x2: 94, y1: 14, y2: 88 };
    case 'zoclo-herculite':
      return { x1: 30, x2: 90, y1: 12, y2: 90 };
    case 'hoja-euro':
      return { x1: 20, x2: 98, y1: 16, y2: 86 };
    case 'marco-batiente':
      return { x1: 18, x2: 102, y1: 18, y2: 84 };
    case 'louver':
    case 'celosia':
      return { x1: 18, x2: 102, y1: 20, y2: 82 };
    case 'fachada':
      return { x1: 32, x2: 88, y1: 10, y2: 92 };
    case 'fachada-macho':
      return { x1: 32, x2: 92, y1: 10, y2: 92 };
    case 'fachada-hembra':
      return { x1: 30, x2: 90, y1: 10, y2: 92 };
    case 'bano':
      return { x1: 22, x2: 98, y1: 18, y2: 84 };
    case 'mosquitero':
      return { x1: 24, x2: 96, y1: 26, y2: 76 };
    case 'goteron':
      return { x1: 14, x2: 106, y1: 24, y2: 80 };
    case 'portavidrio':
      return { x1: 28, x2: 92, y1: 22, y2: 80 };
    case 'duela':
      return { x1: 12, x2: 108, y1: 38, y2: 68 };
    case 'moldura':
      return { x1: 16, x2: 104, y1: 32, y2: 72 };
    case 'tubo-redondo':
      return { x1: 26, x2: 94, y1: 18, y2: 86 };
    case 'tubo-cuadrado':
      return { x1: 26, x2: 94, y1: 18, y2: 86 };
    case 'tubo-rectangular':
      return { x1: 16, x2: 104, y1: 30, y2: 74 };
    case 'pasamanos-oval':
      return { x1: 16, x2: 104, y1: 34, y2: 70 };
    default:
      return DEFAULT_BOUNDS;
  }
}

/**
 * Dibujo técnico CAD vectorial (sección transversal estilo plano oficial con
 * trazo fino stroke-width 1.5, cámaras interiores, canales de felpa, venas de
 * tornillo y cotas duales Pulgadas arriba / [mm] abajo con stroke-width 0.8).
 */
export const OfficialProfileSvg: React.FC<Props> = ({
  archetype,
  clave,
  dimensions,
  size = 84,
  className = '',
}) => {
  const stroke = '#0F172A';
  const fillAlum = '#DCE4EE';
  const fillDetail = '#FFFFFF';
  const accent = '#1D4ED8';
  const dimStroke = '#334155';
  const sw = 1.5;
  const dimSw = 0.8;

  const hasRectDims = Boolean(
    dimensions?.anchoIn && dimensions?.anchoMm && dimensions?.altoIn && dimensions?.altoMm
  );
  const hasDiaDims = Boolean(dimensions?.diametroIn && dimensions?.diametroMm);
  const hasDims = hasRectDims || hasDiaDims;
  const cleanClave = String(clave || '').trim().replace(/^0+/, '');
  const bounds: ShapeBounds =
    cleanClave === '8550'
      ? { x1: 14, x2: 106, y1: 28, y2: 82 }
      : cleanClave === '9236'
        ? { x1: 14, x2: 106, y1: 30, y2: 78 }
        : cleanClave === '7842'
          ? { x1: 40, x2: 80, y1: 10, y2: 96 }
          : cleanClave === '9082'
            ? { x1: 35, x2: 85, y1: 18, y2: 88 }
            : getArchetypeBounds(archetype);

  const safePatternId = `cad-grid-${archetype}-${clave.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const renderShape = () => {
    if (cleanClave === '8550') {
      return (
        <g data-profile-svg="batiente-venas-8550">
          {/* 8550 Batiente con venas: base plana 1.670" × 1.000", 2 venas circulares hacia abajo, escalón vertical de tope a la derecha */}
          <path
            d="M14 60 H82 V28 H106 V82 H14 Z M21 66 V75 H36 V70 A4.2 4.2 0 1 1 44.4 70 V75 H64 V70 A4.2 4.2 0 1 1 72.4 70 V75 H99 V35 H88 V66 Z"
            fill={fillAlum}
            fillRule="evenodd"
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="miter"
          />
          <path d="M37.8 75 V82 M42.6 75 V82 M65.8 75 V82 M70.6 75 V82" stroke={stroke} strokeWidth={sw} />
          <path d="M82 40 H86 V48 H82" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
        </g>
      );
    }
    if (cleanClave === '9236') {
      return (
        <g data-profile-svg="cerco-chapa-9236">
          {/* 9236 Cerco Chapa: cuerpo tubular rectangular cerrado a la derecha + canal abierto izquierdo con 2 cejas enfrentadas */}
          <path
            d="M14 30 H106 V78 H14 V68 H20 V72 H36 V36 H20 V40 H14 Z M43 37 V71 H99 V37 Z"
            fill={fillAlum}
            fillRule="evenodd"
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="miter"
          />
          <line x1="36" y1="30" x2="36" y2="78" stroke={stroke} strokeWidth={sw} />
        </g>
      );
    }
    if (cleanClave === '7842') {
      return (
        <g data-profile-svg="zoclo-2v-7842">
          {/* 7842 Zoclo Puerta: H alargada 3.000" × 1.000", canal superior con 2 cejas enfrentadas, 2 venas centrales y faldón inferior abierto */}
          <path
            d="M40 10 H50 V16 H46 V28 H74 V16 H70 V10 H80 V96 H74 V72 H46 V96 H40 Z"
            fill={fillAlum}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="miter"
          />
          <rect x="46" y="34" width="28" height="32" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          <line x1="46" y1="43" x2="55.5" y2="43" stroke={stroke} strokeWidth={sw} />
          <line x1="64.5" y1="43" x2="74" y2="43" stroke={stroke} strokeWidth={sw} />
          <circle cx="60" cy="43" r="4.5" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          <line x1="46" y1="58" x2="55.5" y2="58" stroke={stroke} strokeWidth={sw} />
          <line x1="64.5" y1="58" x2="74" y2="58" stroke={stroke} strokeWidth={sw} />
          <circle cx="60" cy="58" r="4.5" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
        </g>
      );
    }
    if (cleanClave === '9082') {
      return (
        <g data-profile-svg="intermedio-9082">
          {/* 9082 Intermedio: H simétrica 1.415" × 1.000", canal doble sup/inf con cejas enfrentadas y 1 vena circular central en el alma */}
          <path
            d="M35 18 H46 V24 H42 V38 H78 V24 H74 V18 H85 V88 H74 V82 H78 V68 H42 V82 H46 V88 H35 Z"
            fill={fillAlum}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="miter"
          />
          <rect x="42" y="42" width="36" height="22" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          <line x1="42" y1="53" x2="54.5" y2="53" stroke={stroke} strokeWidth={sw} />
          <line x1="65.5" y1="53" x2="78" y2="53" stroke={stroke} strokeWidth={sw} />
          <circle cx="60" cy="53" r="5.2" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
        </g>
      );
    }
    switch (archetype) {
      case 'bolsa':
        return (
          <>
            {/* Sección principal con cámara interior + bolsa superior y venas de tornillo */}
            <path
              d="M20 20 H44 V32 H38 V36 H82 V32 H76 V20 H100 V82 H20 V20 Z M28 42 V74 H92 V42 H28 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Venas de tornillo (canales circulares internos) */}
            <path d="M28 54 A4 4 0 1 1 28 62" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <path d="M92 54 A4 4 0 1 0 92 62" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            {/* Canal de entrada de tapa / clip interior */}
            <path d="M44 25 H48 M76 25 H72" stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'bolsa-lisa':
        return (
          <>
            <path
              d="M20 20 H100 V82 H20 Z M28 28 V74 H92 V28 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Nervadura central + venas de tornillo */}
            <line x1="60" y1="28" x2="60" y2="74" stroke={stroke} strokeWidth={sw} />
            <circle cx="33" cy="51" r="3.4" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="87" cy="51" r="3.4" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'bolsa-corta':
        return (
          <>
            <path
              d="M20 28 H44 V38 H39 V41 H81 V38 H76 V28 H100 V76 H20 Z M28 46 V68 H92 V46 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            <path d="M28 54 A3.5 3.5 0 1 1 28 60" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <path d="M92 54 A3.5 3.5 0 1 0 92 60" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'escalonado':
        return (
          <>
            <path
              d="M18 18 H72 V42 H102 V84 H18 Z M26 26 V76 H94 V50 H64 V26 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Nervadura interior y canal de vinil en el escalón */}
            <line x1="64" y1="50" x2="64" y2="76" stroke={stroke} strokeWidth={sw} />
            <path d="M72 34 H78 V42" fill="none" stroke={stroke} strokeWidth={sw} />
            <circle cx="32" cy="51" r="3.2" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'tapa':
        return (
          <>
            <path
              d="M16 38 H104 V46 H86 V64 L80 70 H77 V46 H43 V70 H40 L34 64 V46 H16 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Ganchos clip internos */}
            <path d="M34 58 L30 61 M86 58 L90 61" stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'tapa-lisa':
        return (
          <>
            <path
              d="M16 44 H104 V51 H88 V61 L83 64 V51 H37 V64 L32 61 V51 H16 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
          </>
        );
      case 'junquillo':
        return (
          <>
            <path
              d="M30 22 H78 L90 36 V80 H78 V42 L72 34 H42 V72 H52 V80 H30 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Pata clip y ranura de vinil */}
            <path d="M78 68 L72 72 L78 76" fill="none" stroke={stroke} strokeWidth={sw} />
            <line x1="42" y1="46" x2="72" y2="46" stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'esquinero':
        return (
          <>
            <path
              d="M22 16 H96 V38 H44 V88 H22 Z M30 24 V80 H36 V30 H88 V24 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            <circle cx="33" cy="27" r="3" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'union':
        return (
          <>
            <path
              d="M18 26 H102 V35 H66 V69 H102 V78 H18 V69 H54 V35 H18 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Cámara interior del alma central */}
            <rect x="57" y="42" width="6" height="20" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'riel':
        return (
          <>
            {/* Riel doble vía con venas de tornillo y drenaje */}
            <path
              d="M14 82 H106 V44 H98 V70 H76 V30 H69 V70 H51 V30 H44 V70 H22 V44 H14 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Canales de felpa / guía superior */}
            <path d="M44 36 H51 M69 36 H76" stroke={stroke} strokeWidth={sw} />
            <circle cx="33" cy="76" r="2.6" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="87" cy="76" r="2.6" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'cabezal':
        return (
          <>
            {/* Chambrana cabezal/jamba con 2 guías, canales de felpa y alma superior */}
            <path
              d="M14 20 H106 V78 H98 V32 H76 V74 H69 V32 H51 V74 H44 V32 H22 V78 H14 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Venas de tornillo en esquinas superiores */}
            <circle cx="24" cy="26" r="2.5" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="96" cy="26" r="2.5" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            {/* Ranuras T de felpa */}
            <path d="M22 64 H26 V68 H22 M98 64 H94 V68 H98" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'jamba':
        return (
          <>
            <path
              d="M20 18 H100 V82 H88 V30 H32 V82 H20 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Canales de felpa interiores */}
            <path d="M32 54 H37 V62 H32 M88 54 H83 V62 H88" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'cerco':
        return (
          <>
            {/* Cerco vertical con cámara tubular, alojamiento de vidrio y canal de felpa */}
            <path
              d="M28 16 H92 V36 H82 V24 H38 V36 H28 Z M28 36 H92 V86 H28 Z M38 44 V78 H82 V44 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Canal T de felpa lateral + vena de tornillo */}
            <path d="M92 52 H87 V64 H92" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="48" cy="61" r="3.4" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="72" cy="61" r="3.4" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'traslape':
        return (
          <>
            {/* Traslape con gancho de enganche, cámara tubular y canal de felpa */}
            <path
              d="M24 18 H76 V48 H96 V86 H24 Z M33 27 V77 H67 V27 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Gancho de traslape + ranura de felpa */}
            <path d="M76 30 H94 V44 H86 V36 H76" fill={fillAlum} stroke={stroke} strokeWidth={sw} strokeLinejoin="miter" />
            <path d="M84 56 H89 V68 H84" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="50" cy="52" r="3.5" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'zoclo':
        return (
          <>
            {/* Zoclo/Cabezal con canal de vidrio superior, doble cámara y 2 venas de tornillo */}
            <path
              d="M26 14 H36 V32 H84 V14 H94 V88 H26 Z M35 40 V58 H85 V40 Z M35 66 V80 H85 V66 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Venas de tornillo */}
            <circle cx="46" cy="73" r="3.2" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="74" cy="73" r="3.2" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'zoclo-herculite':
        return (
          <>
            {/* Zoclo Herculite para cristal templado 1/2" con mordazas internas */}
            <path
              d="M30 12 H44 V42 H76 V12 H90 V90 H30 Z M40 50 V82 H80 V50 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Mordazas internas y perno tensor */}
            <path d="M44 20 H50 V34 H44 M76 20 H70 V34 H76" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="60" cy="66" r="5" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <line x1="40" y1="66" x2="55" y2="66" stroke={stroke} strokeWidth={sw} />
            <line x1="65" y1="66" x2="80" y2="66" stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'hoja-euro':
        return (
          <>
            <path
              d="M20 16 H98 V86 H44 V66 H20 Z M30 26 V56 H88 V26 Z M54 64 V76 H88 V64 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Canal europeo lateral */}
            <path d="M20 30 H26 V50 H20" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="72" cy="41" r="3" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'marco-batiente':
        return (
          <>
            {/* Batiente con aleta tope, cámara tubular y doble canal de felpa/vinil */}
            <path
              d="M18 18 H82 V42 H102 V84 H18 Z M27 27 V75 H93 V51 H73 V27 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Ranura T de empaque/felpa + vena de tornillo */}
            <path d="M82 32 H88 V38 H82" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="44" cy="60" r="3.4" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="72" cy="63" r="3.2" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'louver':
        return (
          <>
            {/* Tableta louver aerodinámica con cámara interna y vena de tornillo */}
            <path
              d="M20 76 L58 20 Q66 16 74 22 L100 66 L90 78 L58 34 L30 80 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            <circle cx="62" cy="30" r="3" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <line x1="36" y1="62" x2="72" y2="54" stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'celosia':
        return (
          <>
            {/* Canal mecanismo celosía con clips pivotantes */}
            <path
              d="M20 20 H44 V82 H20 Z M28 28 V74 H36 V28 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
            />
            <path d="M44 34 L96 22 L100 30 L48 42 Z" fill={fillAlum} stroke={stroke} strokeWidth={sw} />
            <path d="M44 58 L96 46 L100 54 L48 66 Z" fill={fillAlum} stroke={stroke} strokeWidth={sw} />
            <circle cx="48" cy="37" r="2.5" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="48" cy="61" r="2.5" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'fachada':
        return (
          <>
            {/* Básico fachada integral: cámara estructural + nariz porta-vidrio + vena central */}
            <path
              d="M32 24 H52 V10 H68 V24 H88 V92 H32 Z M40 32 V84 H80 V32 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Ranura central de tornillo en nariz + nervadura interior */}
            <path d="M57 10 V24 H63 V10" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <line x1="40" y1="58" x2="80" y2="58" stroke={stroke} strokeWidth={sw} />
            <circle cx="48" cy="45" r="3" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="72" cy="45" r="3" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'fachada-macho':
        return (
          <>
            {/* Montante Macho Unitizada 350 con lengüeta de acople y doble cámara */}
            <path
              d="M32 10 H74 V38 H92 V54 H74 V92 H32 Z M40 18 V44 H66 V18 Z M40 54 V84 H66 V54 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Ranuras de empaque EPDM en lengüeta macho */}
            <path d="M80 38 V43 M80 49 V54" stroke={stroke} strokeWidth={sw} />
            <circle cx="53" cy="31" r="3" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <circle cx="53" cy="69" r="3" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'fachada-hembra':
        return (
          <>
            {/* Montante Hembra Unitizada 350 con horquilla receptora y doble cámara */}
            <path
              d="M30 10 H90 V34 H56 V58 H90 V92 H30 Z M38 18 V28 H82 V18 Z M38 66 V84 H82 V66 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Dientes de sello en horquilla receptora */}
            <path d="M68 34 V40 M68 52 V58" stroke={stroke} strokeWidth={sw} />
            <circle cx="48" cy="46" r="3" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'bano':
        return (
          <>
            {/* Riel superior curvo de baño con pista interna de carretilla */}
            <path
              d="M22 24 Q60 12 98 24 V80 H88 V40 H78 V72 H70 V34 Q60 28 50 34 V72 H42 V40 H32 V80 H22 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            <line x1="32" y1="68" x2="42" y2="68" stroke={stroke} strokeWidth={sw} />
            <line x1="78" y1="68" x2="88" y2="68" stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'mosquitero':
        return (
          <>
            {/* Bastidor mosquitero con cámara hueca y canal redondo para cola de rata */}
            <path
              d="M24 26 H96 V76 H24 Z M33 35 V67 H87 V35 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Ranura cola de rata en cara superior */}
            <path d="M52 26 V32 A8 8 0 0 0 68 32 V26" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'goteron':
        return (
          <>
            {/* Repizón / botaguas con pestaña posterior, pendiente y goterón frontal */}
            <path
              d="M14 24 H24 V44 H74 L106 62 V80 H98 V67 L70 53 H14 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            <line x1="24" y1="44" x2="24" y2="53" stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'portavidrio':
        return (
          <>
            {/* Portavidrio / zapata U con dentado interior y pestaña inferior */}
            <path
              d="M28 22 H40 V64 H80 V22 H92 V80 H28 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            <path d="M40 34 H44 M40 46 H44 M80 34 H76 M80 46 H76" stroke={stroke} strokeWidth={sw} />
            <circle cx="60" cy="72" r="2.6" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'angulo':
        return (
          <>
            <path
              d="M22 16 H36 V74 H96 V88 H22 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
            {/* Radio de acuerdo interior CAD */}
            <path d="M36 68 Q36 74 42 74" fill="none" stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'solera':
        return (
          <>
            <rect
              x="14"
              y="44"
              width="92"
              height="16"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
            />
            {/* Achurado técnico sutil de sección maciza */}
            <path
              d="M24 60 L34 44 M42 60 L52 44 M60 60 L70 44 M78 60 L88 44 M94 60 L104 44"
              stroke="#94A3B8"
              strokeWidth="0.7"
            />
          </>
        );
      case 'tee':
        return (
          <>
            <path
              d="M18 18 H102 V32 H67 V86 H53 V32 H18 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
          </>
        );
      case 'duela':
        return (
          <>
            {/* Duela machihembrada con macho izquierdo, hembra derecha y venas */}
            <path
              d="M12 48 H20 V38 H100 V46 H108 V58 H100 V68 H20 V58 H12 Z M28 45 V61 H56 V45 Z M64 45 V61 H92 V45 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
          </>
        );
      case 'moldura':
        return (
          <>
            {/* Moldura arquitectónica / pecho paloma */}
            <path
              d="M16 72 V40 Q32 32 48 44 T80 42 Q94 36 104 48 V72 H92 V56 Q80 48 64 56 T32 56 H26 V72 Z"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
          </>
        );
      case 'tubo-redondo':
        return (
          <>
            {/* Sección transversal tubo redondo con espesor de pared y ejes de centro */}
            <circle cx="60" cy="52" r="34" fill={fillAlum} stroke={stroke} strokeWidth={sw} />
            <circle cx="60" cy="52" r="26" fill={fillDetail} stroke={stroke} strokeWidth={sw} />
            <line x1="20" y1="52" x2="100" y2="52" stroke="#94A3B8" strokeWidth="0.7" strokeDasharray="4 2" />
            <line x1="60" y1="12" x2="60" y2="92" stroke="#94A3B8" strokeWidth="0.7" strokeDasharray="4 2" />
          </>
        );
      case 'tubo-cuadrado':
        return (
          <>
            <path
              d="M26 18 H94 V86 H26 Z M35 27 V77 H85 V27 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
          </>
        );
      case 'tubo-rectangular':
        return (
          <>
            <path
              d="M16 30 H104 V74 H16 Z M25 39 V65 H95 V39 Z"
              fill={fillAlum}
              fillRule="evenodd"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="miter"
            />
          </>
        );
      case 'pasamanos-oval':
        return (
          <>
            <rect
              x="16"
              y="34"
              width="88"
              height="36"
              rx="18"
              fill={fillAlum}
              stroke={stroke}
              strokeWidth={sw}
            />
            <rect
              x="24"
              y="41"
              width="72"
              height="22"
              rx="11"
              fill={fillDetail}
              stroke={stroke}
              strokeWidth={sw}
            />
            <line x1="60" y1="41" x2="60" y2="63" stroke={stroke} strokeWidth={sw} />
          </>
        );
      case 'carretilla':
        return (
          <>
            <rect x="18" y="34" width="84" height="24" rx="4" fill={fillAlum} stroke={stroke} strokeWidth={sw} />
            <circle cx="40" cy="64" r="14" fill="#E2E8F0" stroke={stroke} strokeWidth={sw} />
            <circle cx="40" cy="64" r="5" fill={accent} />
            <circle cx="80" cy="64" r="14" fill="#E2E8F0" stroke={stroke} strokeWidth={sw} />
            <circle cx="80" cy="64" r="5" fill={accent} />
            <line x1="12" y1="80" x2="108" y2="80" stroke={dimStroke} strokeWidth={sw} />
          </>
        );
      case 'chapa':
        return (
          <>
            <rect x="34" y="16" width="52" height="72" rx="6" fill={fillAlum} stroke={stroke} strokeWidth={sw} />
            <rect x="20" y="36" width="14" height="16" rx="2" fill={accent} stroke={stroke} strokeWidth={sw} />
            <circle cx="60" cy="40" r="9" fill="#FFFFFF" stroke={stroke} strokeWidth={sw} />
            <rect x="58" y="35" width="4" height="10" rx="1" fill={stroke} />
            <circle cx="60" cy="68" r="6" fill="#1E3A8A" />
          </>
        );
      case 'cierre-embutido':
        return (
          <>
            <rect x="38" y="14" width="44" height="74" rx="8" fill={fillAlum} stroke={stroke} strokeWidth={sw} />
            <rect x="48" y="26" width="24" height="32" rx="4" fill="#FFFFFF" stroke={stroke} strokeWidth={sw} />
            <path d="M54 66 H66 L60 76 Z" fill={accent} />
          </>
        );
      case 'escuadra':
        return (
          <>
            <path d="M22 22 H92 V42 H42 V92 H22 Z" fill={fillAlum} stroke={stroke} strokeWidth={sw} />
            <circle cx="62" cy="32" r="4" fill={accent} />
            <circle cx="80" cy="32" r="4" fill={accent} />
            <circle cx="32" cy="62" r="4" fill={accent} />
            <circle cx="32" cy="80" r="4" fill={accent} />
          </>
        );
      case 'vinil':
        return (
          <>
            <path d="M36 20 H76 V34 H58 V74 H74 V86 H36 V74 H48 V34 H36 Z" fill="#334155" stroke={stroke} strokeWidth={sw} />
            <path d="M76 28 Q94 42 76 58 Q94 70 76 80" fill="none" stroke={accent} strokeWidth={sw} />
          </>
        );
      case 'bisagra':
        return (
          <>
            <rect x="22" y="24" width="28" height="52" rx="3" fill={fillAlum} stroke={stroke} strokeWidth={sw} />
            <rect x="70" y="24" width="28" height="52" rx="3" fill={fillAlum} stroke={stroke} strokeWidth={sw} />
            <rect x="52" y="16" width="16" height="68" rx="6" fill={accent} stroke={stroke} strokeWidth={sw} />
            <circle cx="36" cy="38" r="3" fill={stroke} />
            <circle cx="36" cy="62" r="3" fill={stroke} />
            <circle cx="84" cy="38" r="3" fill={stroke} />
            <circle cx="84" cy="62" r="3" fill={stroke} />
          </>
        );
      case 'manilla':
        return (
          <>
            <rect x="34" y="18" width="22" height="54" rx="5" fill={fillAlum} stroke={stroke} strokeWidth={sw} />
            <path d="M45 36 H92 Q98 36 98 42 V46 Q98 52 92 52 H45 Z" fill={accent} stroke={stroke} strokeWidth={sw} />
            <circle cx="45" cy="26" r="2.5" fill={stroke} />
            <circle cx="45" cy="64" r="2.5" fill={stroke} />
          </>
        );
      case 'cancel-bano':
        return (
          <>
            <rect x="16" y="16" width="88" height="72" rx="3" fill="#EFF6FF" stroke={stroke} strokeWidth={sw} />
            <line x1="16" y1="26" x2="104" y2="26" stroke={stroke} strokeWidth={2.2} />
            <rect x="20" y="28" width="40" height="56" fill="#DBEAFE" stroke={accent} strokeWidth={sw} />
            <rect x="60" y="28" width="40" height="56" fill="#BFDBFE" stroke={accent} strokeWidth={sw} />
            <circle cx="32" cy="24" r="4" fill={accent} stroke={stroke} strokeWidth={1.2} />
            <circle cx="50" cy="24" r="4" fill={accent} stroke={stroke} strokeWidth={1.2} />
            <line x1="68" y1="48" x2="68" y2="66" stroke={stroke} strokeWidth={2} strokeLinecap="round" />
          </>
        );
      default:
        return (
          <rect x="24" y="24" width="72" height="52" rx="4" fill={fillAlum} stroke={stroke} strokeWidth={sw} />
        );
    }
  };

  if (hasDims) {
    // Plano técnico CAD ampliado con espacio limpio para cotas en Pulgadas (arriba) y [mm] (abajo)
    const ox = 16;
    const oy = 14;
    const bx1 = bounds.x1 + ox;
    const bx2 = bounds.x2 + ox;
    const by1 = bounds.y1 + oy;
    const by2 = bounds.y2 + oy;
    const midX = (bx1 + bx2) / 2;
    const midY = (by1 + by2) / 2;
    const hDimY = 128;
    const vDimX = 142;

    return (
      <svg
        viewBox="0 0 212 154"
        width={size}
        height={Math.round(size * (154 / 212))}
        className={`block shrink-0 ${className}`}
        role="img"
        data-cad-stroke="1.5"
        data-cad-dim-stroke="0.8"
        data-has-dimensions="true"
        aria-label={`Plano técnico CAD perfil clave ${clave}${
          hasDiaDims
            ? ` diámetro ${dimensions?.diametroIn} ${dimensions?.diametroMm}`
            : ` ${dimensions?.anchoIn} ${dimensions?.anchoMm} por ${dimensions?.altoIn} ${dimensions?.altoMm}`
        }`}
      >
        <defs>
          <pattern id={safePatternId} width="12" height="12" patternUnits="userSpaceOnUse">
            <path d="M 12 0 L 0 0 0 12" fill="none" stroke="#EEF2F6" strokeWidth="0.6" />
          </pattern>
        </defs>
        <rect x="0.75" y="0.75" width="210.5" height="152.5" rx="8" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
        <rect x="1.5" y="1.5" width="209" height="151" rx="7" fill={`url(#${safePatternId})`} />

        {/* Sección transversal del perfil */}
        <g transform={`translate(${ox}, ${oy})`}>
          {renderShape()}
        </g>

        {/* Nota adicional de cota si existe (ej. ceja) */}
        {dimensions?.notaCota && (
          <text
            x="10"
            y="13"
            fontSize="7.4"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
            fill="#475569"
          >
            {dimensions.notaCota}
          </text>
        )}

        {hasDiaDims ? (
          /* Cota de diámetro horizontal con topes perpendiculares */
          <g data-cad-dimension="diametro">
            <line x1={bx1} y1={by2 + 3} x2={bx1} y2={hDimY + 4} stroke={dimStroke} strokeWidth={dimSw} />
            <line x1={bx2} y1={by2 + 3} x2={bx2} y2={hDimY + 4} stroke={dimStroke} strokeWidth={dimSw} />
            <line x1={bx1} y1={hDimY} x2={bx2} y2={hDimY} stroke={dimStroke} strokeWidth={dimSw} />
            {/* Topes perpendiculares en extremos */}
            <line x1={bx1} y1={hDimY - 4} x2={bx1} y2={hDimY + 4} stroke={dimStroke} strokeWidth={dimSw} />
            <line x1={bx2} y1={hDimY - 4} x2={bx2} y2={hDimY + 4} stroke={dimStroke} strokeWidth={dimSw} />
            <text
              x={midX}
              y={hDimY - 4}
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="800"
              fontFamily="JetBrains Mono, monospace"
              fill="#0F172A"
            >
              Ø {dimensions?.diametroIn}
            </text>
            <text
              x={midX}
              y={hDimY + 11}
              textAnchor="middle"
              fontSize="8.2"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
              fill="#334155"
            >
              {dimensions?.diametroMm}
            </text>
            <text
              x={vDimX + 6}
              y={midY + 3}
              fontSize="8"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
              fill="#64748B"
            >
              DIÁMETRO
            </text>
          </g>
        ) : (
          <>
            {/* COTA HORIZONTAL (ANCHO) — Pulgadas arriba, [mm] abajo */}
            <g data-cad-dimension="ancho">
              {/* Líneas auxiliares de extensión */}
              <line x1={bx1} y1={by2 + 3} x2={bx1} y2={hDimY + 4} stroke={dimStroke} strokeWidth={dimSw} />
              <line x1={bx2} y1={by2 + 3} x2={bx2} y2={hDimY + 4} stroke={dimStroke} strokeWidth={dimSw} />
              {/* Línea de cota principal */}
              <line x1={bx1} y1={hDimY} x2={bx2} y2={hDimY} stroke={dimStroke} strokeWidth={dimSw} />
              {/* Topes perpendiculares exactos */}
              <line x1={bx1} y1={hDimY - 4} x2={bx1} y2={hDimY + 4} stroke={dimStroke} strokeWidth={dimSw} />
              <line x1={bx2} y1={hDimY - 4} x2={bx2} y2={hDimY + 4} stroke={dimStroke} strokeWidth={dimSw} />
              <text
                x={midX}
                y={hDimY - 4}
                textAnchor="middle"
                fontSize="9.2"
                fontWeight="800"
                fontFamily="JetBrains Mono, monospace"
                fill="#0F172A"
              >
                {dimensions?.anchoIn}
              </text>
              <text
                x={midX}
                y={hDimY + 11}
                textAnchor="middle"
                fontSize="8"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
                fill="#334155"
              >
                {dimensions?.anchoMm}
              </text>
            </g>

            {/* COTA VERTICAL (ALTO) — Pulgadas arriba, [mm] abajo */}
            <g data-cad-dimension="alto">
              {/* Líneas auxiliares de extensión */}
              <line x1={bx2 + 3} y1={by1} x2={vDimX + 4} y2={by1} stroke={dimStroke} strokeWidth={dimSw} />
              <line x1={bx2 + 3} y1={by2} x2={vDimX + 4} y2={by2} stroke={dimStroke} strokeWidth={dimSw} />
              {/* Línea de cota principal */}
              <line x1={vDimX} y1={by1} x2={vDimX} y2={by2} stroke={dimStroke} strokeWidth={dimSw} />
              {/* Topes perpendiculares exactos */}
              <line x1={vDimX - 4} y1={by1} x2={vDimX + 4} y2={by1} stroke={dimStroke} strokeWidth={dimSw} />
              <line x1={vDimX - 4} y1={by2} x2={vDimX + 4} y2={by2} stroke={dimStroke} strokeWidth={dimSw} />
              <text
                x={vDimX + 6}
                y={midY - 2}
                textAnchor="start"
                fontSize="9.2"
                fontWeight="800"
                fontFamily="JetBrains Mono, monospace"
                fill="#0F172A"
              >
                {dimensions?.altoIn}
              </text>
              <text
                x={vDimX + 6}
                y={midY + 9.5}
                textAnchor="start"
                fontSize="7.8"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
                fill="#334155"
              >
                {dimensions?.altoMm}
              </text>
            </g>
          </>
        )}
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 120 104"
      width={size}
      height={Math.round(size * 0.87)}
      className={`block shrink-0 ${className}`}
      role="img"
      data-cad-stroke="1.5"
      data-cad-dim-stroke="0.8"
      data-has-dimensions="false"
      aria-label={`Dibujo técnico perfil o herraje clave ${clave}`}
    >
      <defs>
        <pattern id={safePatternId} width="12" height="12" patternUnits="userSpaceOnUse">
          <path d="M 12 0 L 0 0 0 12" fill="none" stroke="#EEF2F6" strokeWidth="0.6" />
        </pattern>
      </defs>
      <rect x="1" y="1" width="118" height="102" rx="8" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
      <rect x="2" y="2" width="116" height="100" rx="7" fill={`url(#${safePatternId})`} />
      {renderShape()}
    </svg>
  );
};
