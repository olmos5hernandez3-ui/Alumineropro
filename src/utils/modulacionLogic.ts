import {
  AjusteDescuentosConfig,
  AperturaVentanaId,
  calcularCotizacion,
  calcularMedidaZocloCorredizo,
  CATALOGO_PERFILES,
  ColorId,
  ColorPerfilAjusteId,
  COLORES_CONFIG,
  ConfiguracionHojasCorrediza,
  CortePerfil,
  CorteVidrio,
  getConfiguracionHojasLabel,
  getInventarioTramosPorPerfilColor,
  LineaId,
  LINEAS_CONFIG,
  normalizeColorId,
  normalizeLineaId,
  OptimizadorConfig,
  PanelRellenoSelection,
  parseInventarioKey,
  PartidaObra,
  PerfilCatalogoId,
  resolveAjusteDescuentos,
  resolveOptimizadorConfig,
  round1,
  round2,
  TRAMO_STD_CM,
  VidrioId,
} from './alumineroLogic';
import { SobranteItem } from './storageHelpers';
import {
  applyCloudDiscountRulesToPerfiles,
  type DiscountRuleRecord,
} from './discountRulesLogic';
import {
  resolveSlidingBrandKey,
  resolveSlidingBrandProfileSet,
} from './brandSlidingProfiles';

export type ModulacionCategoria = 'ventanas' | 'puertas';

export type ModulacionModeloId =
  | 'win-corrediza'
  | 'win-proyeccion'
  | 'win-abatible'
  | 'win-fija'
  | 'win-sifon'
  | 'win-guillotina'
  | 'door-corrediza'
  | 'door-batiente';

export type ModulacionSerieId =
  | 'u-light'
  | 'c-light'
  | 'linea-2'
  | 'linea-3'
  | 'serie-1400'
  | 'serie-4600'
  | 'serie-70'
  | 'serie-80'
  | 'serie-100';

export type ModulacionSublineaId =
  | 'economica-hermetica'
  | 'comercial-hermetica'
  | 'gran-vista-hermetica';

export type ModulacionSeccionId =
  | 'contramarco'
  | 'hoja-fija'
  | 'hoja-movil'
  | 'hoja-movil-1'
  | 'hoja-movil-2'
  | 'mosquitero';

export type PuertaBatienteVariante = 'puerta-nacional' | 'serie-3';
export type PuertaBatienteMarcoClave = '8550' | '8570' | '5844';

function resolvePuertaBatienteMarcoMeta(clave?: PuertaBatienteMarcoClave): {
  clave: PuertaBatienteMarcoClave;
  codigo: string;
  perfilId: PerfilCatalogoId;
  nombre: string;
} {
  if (clave === '8570') {
    return {
      clave: '8570',
      codigo: '8570',
      perfilId: 'alumer_8570',
      nombre: 'Batiente (8570)',
    };
  }
  if (clave === '5844') {
    return {
      clave: '5844',
      codigo: '5844',
      perfilId: 'alumer_5844',
      nombre: 'Batiente (5844)',
    };
  }
  return {
    clave: '8550',
    codigo: '8550',
    perfilId: 'alumer_8550',
    nombre: 'Batiente con venas (8550)',
  };
}

export interface ModulacionSeccionMeta {
  id: ModulacionSeccionId;
  titulo: string;
  subtitulo: string;
}

export const MODULACION_SECCIONES_META: ModulacionSeccionMeta[] = [
  {
    id: 'contramarco',
    titulo: 'Contramarco',
    subtitulo: 'Cabezal, jambas y riel o umbral fijo al vano',
  },
  {
    id: 'hoja-fija',
    titulo: 'Hoja Fija',
    subtitulo: 'Perfiles de hoja fija o paño acristalado fijo',
  },
  {
    id: 'hoja-movil',
    titulo: 'Hoja Móvil',
    subtitulo: 'Perfiles de hoja corrediza, abatible o batiente',
  },
  {
    id: 'hoja-movil-1',
    titulo: 'HOJA MÓVIL 1',
    subtitulo: 'Perfiles de la primera hoja corrediza móvil (X-X)',
  },
  {
    id: 'hoja-movil-2',
    titulo: 'HOJA MÓVIL 2',
    subtitulo: 'Perfiles de la segunda hoja corrediza móvil (X-X)',
  },
  {
    id: 'mosquitero',
    titulo: 'Mosquitero',
    subtitulo: 'Bastidor de malla y riel guía mosquitero',
  },
];

export function resolveModulacionConfigHojas(
  configuracionHojas?: ConfiguracionHojasCorrediza,
  distribucionHojas?: string,
  hojas?: number
): ConfiguracionHojasCorrediza {
  if (typeof hojas === 'number' && hojas >= 3) {
    return 'fijo-corredizo';
  }
  if (configuracionHojas === 'dos-corredizas') {
    return 'dos-corredizas';
  }
  const normalizedDist = String(distribucionHojas || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  if (normalizedDist === 'XX') {
    return 'dos-corredizas';
  }
  return 'fijo-corredizo';
}

/**
 * Devuelve los encabezados de sección adecuados según el tipo de abertura:
 * - Ventanas corredizas (Línea 2", Línea 3", Panorama, etc.): `Marco` ("Cabezal, jambas y riel perimetral del vano").
 * - Ventanas fijas: `Marco` ("Marco perimetral fijo al vano").
 * - Puertas y ventanas abatibles / proyectables: `Contramarco` ("Cabezal, jambas y riel o umbral fijo al vano").
 */
export function getModulacionSeccionesMeta(
  modeloOrContext?:
    | ModulacionModeloId
    | {
        modeloId?: ModulacionModeloId;
        categoria?: ModulacionCategoria;
        esCorrediza?: boolean;
        esFija?: boolean;
      }
    | Array<{ modeloId: ModulacionModeloId }>
): ModulacionSeccionMeta[] {
  const resolveSingle = (
    item?:
      | ModulacionModeloId
      | {
          modeloId?: ModulacionModeloId;
          categoria?: ModulacionCategoria;
          esCorrediza?: boolean;
          esFija?: boolean;
        }
  ): { isSlidingWindow: boolean; isFixedWindow: boolean; isDoorBatiente: boolean } => {
    if (!item) return { isSlidingWindow: false, isFixedWindow: false, isDoorBatiente: false };
    const modeloId = typeof item === 'string' ? item : item.modeloId;
    const found = modeloId ? MODULACION_MODELOS.find((m) => m.id === modeloId) : undefined;
    const categoria =
      (typeof item === 'object' && item.categoria) || found?.categoria || 'ventanas';
    const esCorrediza =
      typeof item === 'object' && typeof item.esCorrediza === 'boolean'
        ? item.esCorrediza
        : Boolean(found?.esCorrediza);
    const esFija =
      typeof item === 'object' && typeof item.esFija === 'boolean'
        ? item.esFija
        : Boolean(found?.esFija);
    return {
      isSlidingWindow: categoria === 'ventanas' && esCorrediza,
      isFixedWindow: categoria === 'ventanas' && esFija,
      isDoorBatiente: modeloId === 'door-batiente',
    };
  };

  let useMarco = false;
  let marcoTitulo = 'Marco';
  let marcoSubtitulo = 'Jamba superior, jambas laterales y riel perimetral del vano';
  let isDoorBatienteOnly = false;

  if (Array.isArray(modeloOrContext)) {
    if (modeloOrContext.length > 0) {
      const resolvedList = modeloOrContext.map((entry) => resolveSingle(entry.modeloId));
      const allSlidingWindows = resolvedList.every((r) => r.isSlidingWindow);
      const allFrameOnlyWindows = resolvedList.every((r) => r.isSlidingWindow || r.isFixedWindow);
      const allDoorBatiente = resolvedList.every((r) => r.isDoorBatiente);
      if (allDoorBatiente) {
        useMarco = true;
        isDoorBatienteOnly = true;
        marcoTitulo = 'Marco / Contramarco';
        marcoSubtitulo = 'Batiente perimetral en 3 piezas (1 cabezal + 2 laterales, sin riel inferior)';
      } else if (allSlidingWindows) {
        useMarco = true;
        marcoSubtitulo = 'Jamba superior, jambas laterales y riel perimetral del vano';
      } else if (allFrameOnlyWindows) {
        useMarco = true;
        marcoSubtitulo = 'Jamba superior, jambas laterales y riel perimetral del vano';
      }
    }
  } else if (modeloOrContext) {
    const r = resolveSingle(modeloOrContext);
    if (r.isDoorBatiente) {
      useMarco = true;
      isDoorBatienteOnly = true;
      marcoTitulo = 'Marco / Contramarco';
      marcoSubtitulo = 'Batiente perimetral en 3 piezas (1 cabezal + 2 laterales, sin riel inferior)';
    } else if (r.isSlidingWindow) {
      useMarco = true;
      marcoSubtitulo = 'Jamba superior, jambas laterales y riel perimetral del vano';
    } else if (r.isFixedWindow) {
      useMarco = true;
      marcoSubtitulo = 'Marco perimetral fijo al vano';
    }
  }

  return MODULACION_SECCIONES_META.map((sec) => {
    if (sec.id === 'contramarco' && useMarco) {
      return {
        ...sec,
        titulo: marcoTitulo,
        subtitulo: marcoSubtitulo,
      };
    }
    if (sec.id === 'hoja-movil' && isDoorBatienteOnly) {
      return {
        ...sec,
        titulo: 'Hoja Móvil',
        subtitulo: 'Perfiles reales de hoja para puerta batiente nacional',
      };
    }
    return sec;
  });
}

export interface ModulacionModeloConfig {
  id: ModulacionModeloId;
  categoria: ModulacionCategoria;
  nombre: string;
  resumen: string;
  esCorrediza: boolean;
  esFija: boolean;
}

export const MODULACION_MODELOS: ModulacionModeloConfig[] = [
  {
    id: 'win-corrediza',
    categoria: 'ventanas',
    nombre: 'Corrediza',
    resumen: '2 hojas con riel, cerco y traslape central',
    esCorrediza: true,
    esFija: false,
  },
  {
    id: 'win-proyeccion',
    categoria: 'ventanas',
    nombre: 'Proyección',
    resumen: 'Apertura exterior inferior con brazos tensores',
    esCorrediza: false,
    esFija: false,
  },
  {
    id: 'win-abatible',
    categoria: 'ventanas',
    nombre: 'Abatible',
    resumen: 'Apertura lateral con bisagras y cerradura',
    esCorrediza: false,
    esFija: false,
  },
  {
    id: 'win-fija',
    categoria: 'ventanas',
    nombre: 'Fija',
    resumen: 'Marco perimetral hermético sin hojas móviles',
    esCorrediza: false,
    esFija: true,
  },
  {
    id: 'win-sifon',
    categoria: 'ventanas',
    nombre: 'Sifón',
    resumen: 'Ventilación en ángulo o celosía superior/lateral',
    esCorrediza: false,
    esFija: false,
  },
  {
    id: 'win-guillotina',
    categoria: 'ventanas',
    nombre: 'Guillotina',
    resumen: 'Hojas verticales con contrapesos o balances',
    esCorrediza: true,
    esFija: false,
  },
  {
    id: 'door-corrediza',
    categoria: 'puertas',
    nombre: 'Corrediza',
    resumen: 'Puerta patio deslizante de paso amplio',
    esCorrediza: true,
    esFija: false,
  },
  {
    id: 'door-batiente',
    categoria: 'puertas',
    nombre: 'Batiente',
    resumen: 'Puerta abatible con zoclo reforzado y chapa',
    esCorrediza: false,
    esFija: false,
  },
];

export interface ModulacionSerieConfig {
  id: ModulacionSerieId;
  nombre: string;
  espesorLabel: string;
  descripcion: string;
  mappedLineaVentana: LineaId;
  mappedLineaPuerta: LineaId;
  descuentos: {
    contramarco: number;
    jamba: number;
    riel: number;
    zocloTotalAncho: number;
    cercoAlto: number;
    traslapeAlto: number;
    hojaFijaAncho: number;
    hojaFijaAlto: number;
  };
}

export const MODULACION_SERIES: ModulacionSerieConfig[] = [
  {
    id: 'u-light',
    nombre: 'Línea U Light',
    espesorLabel: '38 mm · Ligera',
    descripcion: 'Perfilería económica ligera en U para vanos compactos',
    mappedLineaVentana: '2',
    mappedLineaPuerta: 'puerta-2',
    descuentos: {
      contramarco: 0,
      jamba: 2.2,
      riel: 0,
      zocloTotalAncho: 14.0,
      cercoAlto: 3.2,
      traslapeAlto: 3.2,
      hojaFijaAncho: 2.8,
      hojaFijaAlto: 2.8,
    },
  },
  {
    id: 'c-light',
    nombre: 'Línea C Light',
    espesorLabel: '44 mm · Ligera',
    descripcion: 'Canal en C ligero con mejor ajuste perimetral',
    mappedLineaVentana: '2',
    mappedLineaPuerta: 'puerta-2',
    descuentos: {
      contramarco: 0,
      jamba: 2.4,
      riel: 0,
      zocloTotalAncho: 15.0,
      cercoAlto: 3.6,
      traslapeAlto: 3.6,
      hojaFijaAncho: 3.0,
      hojaFijaAlto: 3.0,
    },
  },
  {
    id: 'linea-2',
    nombre: 'Línea 2"',
    espesorLabel: '50.8 mm · Estándar',
    descripcion: 'Línea tradicional de 2 pulgadas para vivienda',
    mappedLineaVentana: '2',
    mappedLineaPuerta: 'puerta-2',
    descuentos: {
      contramarco: 0,
      jamba: 2.5,
      riel: 0,
      zocloTotalAncho: 16.0,
      cercoAlto: 4.0,
      traslapeAlto: 4.0,
      hojaFijaAncho: 3.4,
      hojaFijaAlto: 3.4,
    },
  },
  {
    id: 'linea-3',
    nombre: 'Línea 3"',
    espesorLabel: '76.2 mm · Alumer',
    descripcion: 'Línea nacional reforzada de 3 pulgadas para mayor claro',
    mappedLineaVentana: '3',
    mappedLineaPuerta: 'puerta-abatible',
    descuentos: {
      contramarco: 0,
      jamba: 3.2,
      riel: 0,
      zocloTotalAncho: 18.0,
      cercoAlto: 4.5,
      traslapeAlto: 4.5,
      hojaFijaAncho: 4.2,
      hojaFijaAlto: 4.2,
    },
  },
  {
    id: 'serie-1400',
    nombre: 'Española S-1400 (Serie 1400)',
    espesorLabel: '45 mm · Española 45°',
    descripcion: 'Serie 1400 Panorama / Cuprum para proyección, abatible, fija y corrediza',
    mappedLineaVentana: '1400',
    mappedLineaPuerta: 'puerta-europea',
    descuentos: {
      contramarco: 0,
      jamba: 0,
      riel: 0,
      zocloTotalAncho: 10.0,
      cercoAlto: 4.2,
      traslapeAlto: 4.2,
      hojaFijaAncho: 4.0,
      hojaFijaAlto: 4.0,
    },
  },
  {
    id: 'serie-4600',
    nombre: 'Serie 4600 Monumental',
    espesorLabel: 'Monumental · XX 45°',
    descripcion: 'Ventana de 2 Hojas Corredizas (XX) · Marco 4601, Hoja 64622 y Tapa central 64620',
    mappedLineaVentana: 'europea',
    mappedLineaPuerta: 'puerta-europea',
    descuentos: {
      contramarco: 0,
      jamba: 0,
      riel: 0,
      zocloTotalAncho: 0,
      cercoAlto: 7.0,
      traslapeAlto: 7.3,
      hojaFijaAncho: 0,
      hojaFijaAlto: 7.0,
    },
  },
  {
    id: 'serie-70',
    nombre: 'Serie 70',
    espesorLabel: '70 mm · Hermética',
    descripcion: 'Sistema europeo perimetral con sellado de doble felpa',
    mappedLineaVentana: 'europea',
    mappedLineaPuerta: 'puerta-europea',
    descuentos: {
      contramarco: 0,
      jamba: 0,
      riel: 0,
      zocloTotalAncho: 16.0,
      cercoAlto: 5.2,
      traslapeAlto: 5.2,
      hojaFijaAncho: 4.8,
      hojaFijaAlto: 4.8,
    },
  },
  {
    id: 'serie-80',
    nombre: 'Serie 80',
    espesorLabel: '80 mm · Alta Hermeticidad',
    descripcion: 'Serie robusta para grandes ventanales y puertas patio',
    mappedLineaVentana: 'europea',
    mappedLineaPuerta: 'puerta-europea',
    descuentos: {
      contramarco: 0,
      jamba: 0,
      riel: 0,
      zocloTotalAncho: 18.0,
      cercoAlto: 5.6,
      traslapeAlto: 5.6,
      hojaFijaAncho: 5.2,
      hojaFijaAlto: 5.2,
    },
  },
  {
    id: 'serie-100',
    nombre: 'Serie 100',
    espesorLabel: '100 mm · Monumental',
    descripcion: 'Máxima inercia estructural para claros de gran altura',
    mappedLineaVentana: 'europea',
    mappedLineaPuerta: 'puerta-europea',
    descuentos: {
      contramarco: 0,
      jamba: 0,
      riel: 0,
      zocloTotalAncho: 20.0,
      cercoAlto: 6.4,
      traslapeAlto: 6.4,
      hojaFijaAncho: 6.0,
      hojaFijaAlto: 6.0,
    },
  },
];

export interface ModulacionSublineaConfig {
  id: ModulacionSublineaId;
  nombre: string;
  descripcion: string;
  ajusteHolguraCm: number;
}

export const MODULACION_SUBLINEAS: ModulacionSublineaConfig[] = [
  {
    id: 'economica-hermetica',
    nombre: 'Económica Hermética',
    descripcion: 'Perfil estándar liviano con empaque hermético básico',
    ajusteHolguraCm: 0,
  },
  {
    id: 'comercial-hermetica',
    nombre: 'Comercial Hermética',
    descripcion: 'Refuerzo intermedio de pared media y doble sello de felpa',
    ajusteHolguraCm: 0.4,
  },
  {
    id: 'gran-vista-hermetica',
    nombre: 'Gran Vista Hermética',
    descripcion: 'Estética minimalista de vista panorámica con cámara reforzada',
    ajusteHolguraCm: 0.8,
  },
];

export interface ModulacionPerfilCorteRow {
  id: string;
  seccion: ModulacionSeccionId;
  codigo: string;
  perfilId: PerfilCatalogoId;
  nombre: string;
  rol: string;
  orientacion: 'horizontal' | 'vertical';
  cantidad: number;
  cantidadLabel: string;
  formulaTexto: string;
  medidaCm: number;
  medidaM: number;
  totalMetros: number;
  angulo: '90°' | '45°';
  linea?: LineaId;
  color?: ColorId;
}

export interface ModulacionCalculoResult {
  modelo: ModulacionModeloConfig;
  serie: ModulacionSerieConfig;
  sublinea: ModulacionSublineaConfig;
  conMosquitero: boolean;
  anchoCm: number;
  altoCm: number;
  hojas?: number;
  distribucionHojas?: string;
  configuracionHojas?: ConfiguracionHojasCorrediza;
  puertaBatienteVariante?: PuertaBatienteVariante;
  puertaBatienteMarcoClave?: PuertaBatienteMarcoClave;
  conIntermedioPuerta?: boolean;
  puertaDivisionOrientacion?: 'horizontal' | 'vertical';
  perfiles: ModulacionPerfilCorteRow[];
  vidrios: CorteVidrio[];
  totalAluminioM: number;
  tramos610: number;
}

const PROFILE_CODES: Record<string, string> = {
  cabezal: '7836',
  jamba: '7825',
  riel: '9957',
  cerco: '7847',
  traslape: '7848',
  cabecero: '7835',
  zoclo1v: '7835-1V',
  zoclo2v: '7842',
  alumer_9382: '9082',
  alumer_9382c: '9082 C',
  alumer_7828: '7818',
  chambrana: 'CH-19',
  batiente: '8550',
  alumer_9135: 'ALM-9135',
  alumer_9112: 'ALM-9112',
  alumer_9136: 'ALM-9136',
  alumer_10235: 'ALM-10235',
  alumer_10237: 'ALM-10237',
  alumer_7316: 'ALM-7316',
  alumer_9114: 'ALM-9114',
  alumer_7315: 'ALM-7315',
  alumer_9115: 'ALM-9115',
  alumer_9207: '9207',
  alumer_9204: '9204',
  alumer_9236: '9236',
  alumer_5844: '5844',
  alumer_8570: '8570',
  alumer_5060: 'ALM-5060',
  alumer_9183: '9183',
  alumer_9187: '9187',
  alumer_8550: '8550',
  alumer_6370: '6370',
  alumer_9184: '9184',
  alumer_12756: 'ALM-12756',
  alumer_11032: 'ALM-11032',
  alumer_11174: 'ALM-11174',
  alumer_11386: 'ALM-11386',
  alumer_11387: 'ALM-11387',
  alumer_11035: 'ALM-11035',
  alumer_11046: 'ALM-11046',
  alumer_11173: 'ALM-11173',
  s1400_marco_1401: 'S1400-73971',
  s1400_hoja_1402: 'S1400-73981',
  s1400_junquillo_1405: 'S1400-74073',
  s4600_marco_4601: '4601',
  s4600_hoja_64622: '64622',
  s4600_tapa_64620: '64620',
  mosq_marco: 'MOSQ-25',
  riel_mosq: 'RM-18',
};

/**
 * Calcula el total lineal exacto en metros a partir de la suma en centímetros
 * de todas las piezas (medidaCm × cantidad), evitando arrastre de redondeos por fila.
 */
export function calculateTotalAluminioMetros(
  perfiles: Array<Pick<ModulacionPerfilCorteRow, 'medidaCm' | 'cantidad'>>
): number {
  const exactCm = (perfiles || []).reduce(
    (acc, r) => acc + Math.max(0, Number(r.medidaCm) || 0) * Math.max(0, Number(r.cantidad) || 0),
    0
  );
  return round2(exactCm / 100);
}

/**
 * Formatea el resumen claro de perfiles distintos y total de cortes para taller,
 * evitando confusión entre cantidad de perfiles distintos y cantidad de cortes/piezas.
 * Ejemplo: "4 perfiles distintos (16 cortes en total)" o "3 perfiles distintos (12 cortes)".
 */
export function formatResumenPerfilesCortes(
  perfiles: Array<Pick<ModulacionPerfilCorteRow, 'perfilId' | 'cantidad'>>
): string {
  const distinctCount = new Set(perfiles.map((p) => p.perfilId)).size;
  const totalCortes = perfiles.reduce((acc, p) => acc + Math.max(0, Number(p.cantidad) || 0), 0);
  const perfilWord = distinctCount === 1 ? 'perfil distinto' : 'perfiles distintos';
  const corteWord = totalCortes === 1 ? 'corte' : 'cortes';
  if (distinctCount >= 4) {
    return `${distinctCount} ${perfilWord} (${totalCortes} ${corteWord} en total)`;
  }
  return `${distinctCount} ${perfilWord} (${totalCortes} ${corteWord})`;
}

export interface PerfilBaseModulacion {
  id: string;
  seccion: ModulacionSeccionId;
  codigo: string;
  perfilId: PerfilCatalogoId;
  nombre: string;
  rol: string;
  orientacion: 'horizontal' | 'vertical';
  cantidad: number;
  cantidadLabel: string;
  calcRule:
    | 'contramarco'
    | 'jamba'
    | 'riel'
    | 'riel_adicional'
    | 'zoclo'
    | 'cerco'
    | 'traslape'
    | 'mosq_h'
    | 'mosq_v'
    | 'riel_mosq';
}

export interface ModulacionCorredizaOptions {
  hojas?: number;
  distribucionHojas?: string;
  conIntermedio?: boolean;
  intermedioCorto?: boolean;
  zocloReforzado?: boolean;
  /** Línea 3": usar Zoclo (7835) arriba y abajo en ventanas sin fijo (true por defecto) */
  usarZocloArribaAbajo?: boolean;
  /** Indica si la ventana lleva fijo superior o inferior (en cuyo caso se mantiene Cabezal 7836) */
  tieneFijoSupInf?: boolean;
  brandId?: string | null;
  /** Puerta Batiente Nacional: armado estándar Serie Puerta Nacional o variante Serie 3" */
  puertaBatienteVariante?: PuertaBatienteVariante;
  /** Puerta Batiente Nacional: clave de perfil de marco Batiente (8550, 8570 o 5844) */
  puertaBatienteMarcoClave?: PuertaBatienteMarcoClave;
  /** Puerta Batiente Nacional: incluir divisor Intermedio (9183 en Estándar, 9082 en Serie 3") */
  conIntermedioPuerta?: boolean;
  /** Puerta Batiente Nacional Serie 3": orientación del divisor Intermedio 9082 (horizontal o vertical) */
  puertaDivisionOrientacion?: 'horizontal' | 'vertical';
}

export function getPerfilesBaseModulacion(
  modeloId: ModulacionModeloId,
  conMosquitero: boolean,
  configuracionHojas: ConfiguracionHojasCorrediza = 'fijo-corredizo',
  serieId: ModulacionSerieId = 'linea-3',
  options: ModulacionCorredizaOptions = {}
): PerfilBaseModulacion[] {
  const modelo = MODULACION_MODELOS.find((m) => m.id === modeloId) || MODULACION_MODELOS[0];
  const isDoor = modelo.categoria === 'puertas';
  const isFija = modelo.esFija;
  const isGuillotina = modelo.id === 'win-guillotina';
  const isVentanaCorrediza = !isDoor && modelo.esCorrediza;
  const isSerie4600MonumentalXX = serieId === 'serie-4600' && modelo.id === 'win-corrediza';

  // Puerta Batiente Nacional (desvinculada por completo de perfiles corredizos de ventana 7835/7836/7843/7844/9081/7825/9957/7847/7848)
  if (modelo.id === 'door-batiente') {
    const variante: PuertaBatienteVariante =
      options.puertaBatienteVariante === 'serie-3' ? 'serie-3' : 'puerta-nacional';
    const marcoMeta =
      variante === 'serie-3'
        ? resolvePuertaBatienteMarcoMeta('8550')
        : resolvePuertaBatienteMarcoMeta(options.puertaBatienteMarcoClave);
    const incluirIntermedio = options.conIntermedioPuerta !== false;
    const divOrient: 'horizontal' | 'vertical' =
      options.puertaDivisionOrientacion === 'vertical' ? 'vertical' : 'horizontal';

    const puertaBase: PerfilBaseModulacion[] = [
      {
        id: 'batiente_marco_sup',
        seccion: 'contramarco',
        codigo: marcoMeta.codigo,
        perfilId: marcoMeta.perfilId,
        nombre: `${marcoMeta.nombre} — Cabezal Marco`,
        rol:
          variante === 'serie-3'
            ? 'Marco fijo superior en 3 piezas (1 cabezal + 2 jambas, sin riel inferior · 1.670" × 1.000")'
            : 'Cabezal superior del marco batiente (3 piezas en total, sin riel inferior)',
        orientacion: 'horizontal',
        cantidad: 1,
        cantidadLabel: 'x1 horizontal',
        calcRule: 'contramarco',
      },
      {
        id: 'batiente_marco_lat',
        seccion: 'contramarco',
        codigo: marcoMeta.codigo,
        perfilId: marcoMeta.perfilId,
        nombre: `${marcoMeta.nombre} — Jambas Laterales`,
        rol:
          variante === 'serie-3'
            ? '2 jambas laterales verticales del marco fijo sin riel inferior (1.670" × 1.000")'
            : '2 batientes laterales verticales para bisagras y cierre (sin riel inferior)',
        orientacion: 'vertical',
        cantidad: 2,
        cantidadLabel: 'x2 verticales',
        calcRule: 'jamba',
      },
    ];

    if (variante === 'serie-3') {
      puertaBase.push(
        {
          id: 'puerta_s3_cerco_9236',
          seccion: 'hoja-movil',
          codigo: '9236',
          perfilId: 'alumer_9236',
          nombre: 'Cerco Chapa (9236)',
          rol: 'Largueros laterales verticales de la hoja: bisagras y chapa (2.157" × 1.072")',
          orientacion: 'vertical',
          cantidad: 2,
          cantidadLabel: 'x2 verticales',
          calcRule: 'cerco',
        },
        {
          id: 'puerta_s3_cabezal_zoclo_7842',
          seccion: 'hoja-movil',
          codigo: '7842',
          perfilId: 'zoclo2v',
          nombre: 'Zoclo Puerta · Cabezal y Zoclo (7842)',
          rol: 'Travesaños horizontales de la hoja: cabezal superior y zoclo inferior (3.000" × 1.000")',
          orientacion: 'horizontal',
          cantidad: 2,
          cantidadLabel: 'x2 horizontales',
          calcRule: 'zoclo',
        }
      );
      if (incluirIntermedio) {
        puertaBase.push({
          id: 'puerta_s3_intermedio_9082',
          seccion: 'hoja-movil',
          codigo: '9082',
          perfilId: 'alumer_9382',
          nombre: 'Intermedio (9082)',
          rol:
            divOrient === 'vertical'
              ? 'Divisor vertical intermedio para puerta seccionada con vidrio, duela o plástico (1.415" × 1.000")'
              : 'Divisor horizontal intermedio para puerta seccionada con vidrio, duela o plástico (1.415" × 1.000")',
          orientacion: divOrient,
          cantidad: 1,
          cantidadLabel: divOrient === 'vertical' ? 'x1 vertical' : 'x1 horizontal',
          calcRule: 'traslape',
        });
      }
    } else {
      puertaBase.push(
        {
          id: 'puerta_cerco_9204',
          seccion: 'hoja-movil',
          codigo: '9204',
          perfilId: 'alumer_9204',
          nombre: 'Cerco Chapa (9204)',
          rol: '2 piezas verticales de hoja móvil Serie Puerta Nacional (bisagras y chapa)',
          orientacion: 'vertical',
          cantidad: 2,
          cantidadLabel: 'x2 verticales',
          calcRule: 'cerco',
        },
        {
          id: 'puerta_cabezal_9207',
          seccion: 'hoja-movil',
          codigo: '9207',
          perfilId: 'alumer_9207',
          nombre: 'Cabezal (9207)',
          rol: '1 pieza horizontal superior de la hoja móvil Serie Puerta Nacional',
          orientacion: 'horizontal',
          cantidad: 1,
          cantidadLabel: 'x1 horizontal',
          calcRule: 'zoclo',
        },
        {
          id: 'puerta_zoclo_9187',
          seccion: 'hoja-movil',
          codigo: '9187',
          perfilId: 'alumer_9187',
          nombre: 'Zoclo (9187)',
          rol: '1 pieza horizontal inferior (pateador) de hoja Serie Puerta Nacional',
          orientacion: 'horizontal',
          cantidad: 1,
          cantidadLabel: 'x1 horizontal',
          calcRule: 'zoclo',
        },
        ...(incluirIntermedio
          ? [
              {
                id: 'puerta_intermedio_9183',
                seccion: 'hoja-movil' as const,
                codigo: '9183',
                perfilId: 'alumer_9183' as const,
                nombre: 'Intermedio (9183)',
                rol: '1 pieza horizontal central de refuerzo y división de hoja',
                orientacion: 'horizontal' as const,
                cantidad: 1,
                cantidadLabel: 'x1 horizontal',
                calcRule: 'traslape' as const,
              },
            ]
          : []),
        {
          id: 'puerta_junquillo_v_6370',
          seccion: 'hoja-movil',
          codigo: '6370',
          perfilId: 'alumer_6370',
          nombre: 'Junquillo Vertical (6370)',
          rol: 'Junquillo perimetral vertical para sujeción de vidrio o duela',
          orientacion: 'vertical',
          cantidad: 2,
          cantidadLabel: 'x2 verticales',
          calcRule: 'cerco',
        },
        {
          id: 'puerta_junquillo_h_6370',
          seccion: 'hoja-movil',
          codigo: '6370',
          perfilId: 'alumer_6370',
          nombre: 'Junquillo Horizontal (6370)',
          rol: 'Junquillo perimetral horizontal para sujeción de vidrio o duela',
          orientacion: 'horizontal',
          cantidad: 2,
          cantidadLabel: 'x2 horizontales',
          calcRule: 'zoclo',
        }
      );
    }

    if (conMosquitero) {
      puertaBase.push(
        {
          id: 'mosq_h',
          seccion: 'mosquitero',
          codigo: PROFILE_CODES.mosq_marco,
          perfilId: 'mosq_marco',
          nombre: 'Marco Mosquitero (Horizontales)',
          rol: 'Cabezal y zoclo de la hoja de malla mosquitera',
          orientacion: 'horizontal',
          cantidad: 2,
          cantidadLabel: 'x2 horizontales',
          calcRule: 'mosq_h',
        },
        {
          id: 'mosq_v',
          seccion: 'mosquitero',
          codigo: PROFILE_CODES.mosq_marco,
          perfilId: 'mosq_marco',
          nombre: 'Marco Mosquitero (Verticales)',
          rol: 'Laterales verticales de la hoja de malla mosquitera',
          orientacion: 'vertical',
          cantidad: 2,
          cantidadLabel: 'x2 verticales',
          calcRule: 'mosq_v',
        }
      );
    }
    return puertaBase;
  }

  if (isSerie4600MonumentalXX) {
    const s4600Base: PerfilBaseModulacion[] = [
      {
        id: 's4600_marco_v',
        seccion: 'contramarco',
        codigo: PROFILE_CODES.s4600_marco_4601,
        perfilId: 's4600_marco_4601',
        nombre: 'Marco vertical (4601)',
        rol: 'Marco perimetral vertical Serie 4600 Monumental (corte 45°)',
        orientacion: 'vertical',
        cantidad: 2,
        cantidadLabel: 'x2 verticales',
        calcRule: 'jamba',
      },
      {
        id: 's4600_marco_h',
        seccion: 'contramarco',
        codigo: PROFILE_CODES.s4600_marco_4601,
        perfilId: 's4600_marco_4601',
        nombre: 'Marco horizontal (4601)',
        rol: 'Marco perimetral horizontal Serie 4600 Monumental (corte 45°)',
        orientacion: 'horizontal',
        cantidad: 2,
        cantidadLabel: 'x2 horizontales',
        calcRule: 'contramarco',
      },
      {
        id: 's4600_hoja_v',
        seccion: 'hoja-movil',
        codigo: PROFILE_CODES.s4600_hoja_64622,
        perfilId: 's4600_hoja_64622',
        nombre: 'Hoja vertical (64622)',
        rol: 'Verticales de 2 hojas corredizas XX Serie 4600 Monumental (corte 45°)',
        orientacion: 'vertical',
        cantidad: 4,
        cantidadLabel: 'x4 verticales',
        calcRule: 'cerco',
      },
      {
        id: 's4600_hoja_h',
        seccion: 'hoja-movil',
        codigo: PROFILE_CODES.s4600_hoja_64622,
        perfilId: 's4600_hoja_64622',
        nombre: 'Hoja horizontal (64622)',
        rol: 'Horizontales de 2 hojas corredizas XX Serie 4600 Monumental (corte 45°)',
        orientacion: 'horizontal',
        cantidad: 4,
        cantidadLabel: 'x4 horizontales',
        calcRule: 'zoclo',
      },
      {
        id: 's4600_tapa_central',
        seccion: 'hoja-movil',
        codigo: PROFILE_CODES.s4600_tapa_64620,
        perfilId: 's4600_tapa_64620',
        nombre: 'Tapa central (64620)',
        rol: 'Tapa central de encuentro entre 2 hojas corredizas XX (corte 90°)',
        orientacion: 'vertical',
        cantidad: 2,
        cantidadLabel: 'x2 verticales',
        calcRule: 'traslape',
      },
    ];
    if (conMosquitero) {
      s4600Base.push(
        {
          id: 'mosq_h',
          seccion: 'mosquitero',
          codigo: PROFILE_CODES.mosq_marco,
          perfilId: 'mosq_marco',
          nombre: 'Marco Mosquitero (Horizontales)',
          rol: 'Travesaños superior e inferior del bastidor mosquitero',
          orientacion: 'horizontal',
          cantidad: 2,
          cantidadLabel: 'x2 horizontales',
          calcRule: 'mosq_h',
        },
        {
          id: 'mosq_v',
          seccion: 'mosquitero',
          codigo: PROFILE_CODES.mosq_marco,
          perfilId: 'mosq_marco',
          nombre: 'Marco Mosquitero (Verticales)',
          rol: 'Laterales del bastidor mosquitero',
          orientacion: 'vertical',
          cantidad: 2,
          cantidadLabel: 'x2 verticales',
          calcRule: 'mosq_v',
        },
        {
          id: 'riel_mosq',
          seccion: 'mosquitero',
          codigo: PROFILE_CODES.riel_mosq,
          perfilId: 'riel_mosq',
          nombre: 'Riel de Mosquitero',
          rol: 'Guía corrediza del bastidor de mosquitero',
          orientacion: 'horizontal',
          cantidad: 1,
          cantidadLabel: 'x1 horizontal',
          calcRule: 'riel_mosq',
        }
      );
    }
    return s4600Base;
  }
  const isVentanaCorredizaL3 = modelo.id === 'win-corrediza' && serieId === 'linea-3';
  const isVentanaCorredizaL2 = modelo.id === 'win-corrediza' && serieId === 'linea-2';
  const hojas = Math.max(2, Math.min(4, Number.isFinite(options.hojas) && (options.hojas || 0) >= 2 ? Math.floor(options.hojas!) : 2));
  const effectiveConfigHojas = resolveModulacionConfigHojas(
    configuracionHojas,
    options.distribucionHojas,
    hojas
  );
  const isDosCorredizas =
    modelo.esCorrediza && !isGuillotina && hojas !== 3 && effectiveConfigHojas === 'dos-corredizas';

  const slidingBrandL3 = isVentanaCorredizaL3
    ? resolveSlidingBrandProfileSet({
        brandId: options.brandId,
        serie: '3',
        conMosquitero,
        zocloReforzado: options.zocloReforzado,
      })
    : null;

  const slidingBrandL2 = isVentanaCorredizaL2
    ? resolveSlidingBrandProfileSet({
        brandId: options.brandId,
        serie: '2',
        conMosquitero,
        zocloReforzado: options.zocloReforzado,
      })
    : null;

  const useExtrusionesL2 = Boolean(
    slidingBrandL2 && slidingBrandL2.brandKey === 'extrusiones-metalicas'
  );

  const base: PerfilBaseModulacion[] =
    isVentanaCorredizaL3 && slidingBrandL3
      ? [
          {
            id: 'contramarco',
            seccion: 'contramarco',
            codigo: slidingBrandL3.marco.superior.codigo,
            perfilId: slidingBrandL3.marco.superior.perfilId,
            nombre: slidingBrandL3.marco.superior.nombre,
            rol: `Travesaño superior del marco perimetral 3" (76.20 mm · ${slidingBrandL3.brandLabel})`,
            orientacion: 'horizontal',
            cantidad: 1,
            cantidadLabel: 'x1 horizontal',
            calcRule: 'contramarco',
          },
          {
            id: 'jamba',
            seccion: 'contramarco',
            codigo: slidingBrandL3.marco.lateral.codigo,
            perfilId: slidingBrandL3.marco.lateral.perfilId,
            nombre: slidingBrandL3.marco.lateral.nombre,
            rol: `Laterales verticales de guía y cierre del marco 3" (76.20 mm · ${slidingBrandL3.brandLabel})`,
            orientacion: 'vertical',
            cantidad: 2,
            cantidadLabel: 'x2 verticales',
            calcRule: 'jamba',
          },
          {
            id: 'riel',
            seccion: 'contramarco',
            codigo: slidingBrandL3.marco.riel.codigo,
            perfilId: slidingBrandL3.marco.riel.perfilId,
            nombre: slidingBrandL3.marco.riel.nombre,
            rol: `Pista inferior de 3" (76.20 mm · ${slidingBrandL3.brandLabel}) donde corren o asientan las hojas`,
            orientacion: 'horizontal',
            cantidad: 1,
            cantidadLabel: 'x1 horizontal',
            calcRule: 'riel',
          },
          ...(hojas === 3 || isDosCorredizas
            ? [
                {
                  id: 'riel_adicional',
                  seccion: 'contramarco' as const,
                  codigo: '7818',
                  perfilId: 'alumer_7828' as const,
                  nombre: 'Riel Adaptador',
                  rol:
                    hojas === 3
                      ? 'Riel adaptador 7818 (27.51 × 9.75 mm) para 3ª vía / configuración de 3 hojas 3"'
                      : 'Riel adaptador 7818 (27.51 × 9.75 mm) para doble hoja corrediza 3" (X-X)',
                  orientacion: 'horizontal' as const,
                  cantidad: 1,
                  cantidadLabel: 'x1 horizontal',
                  calcRule: 'riel_adicional' as const,
                },
              ]
            : []),
        ]
      : useExtrusionesL2 && slidingBrandL2
        ? [
            {
              id: 'contramarco',
              seccion: 'contramarco',
              codigo: slidingBrandL2.marco.superior.codigo,
              perfilId: slidingBrandL2.marco.superior.perfilId,
              nombre: slidingBrandL2.marco.superior.nombre,
              rol: `Travesaño superior del marco perimetral 2" (${slidingBrandL2.brandLabel})`,
              orientacion: 'horizontal',
              cantidad: 1,
              cantidadLabel: 'x1 horizontal',
              calcRule: 'contramarco',
            },
            {
              id: 'jamba',
              seccion: 'contramarco',
              codigo: slidingBrandL2.marco.lateral.codigo,
              perfilId: slidingBrandL2.marco.lateral.perfilId,
              nombre: slidingBrandL2.marco.lateral.nombre,
              rol: `Laterales verticales del marco perimetral 2" (${slidingBrandL2.brandLabel})`,
              orientacion: 'vertical',
              cantidad: 2,
              cantidadLabel: 'x2 verticales',
              calcRule: 'jamba',
            },
            {
              id: 'riel',
              seccion: 'contramarco',
              codigo: slidingBrandL2.marco.riel.codigo,
              perfilId: slidingBrandL2.marco.riel.perfilId,
              nombre: slidingBrandL2.marco.riel.nombre,
              rol: `Pista inferior del marco 2" (${slidingBrandL2.brandLabel})`,
              orientacion: 'horizontal',
              cantidad: 1,
              cantidadLabel: 'x1 horizontal',
              calcRule: 'riel',
            },
          ]
        : [
            {
              id: 'contramarco',
              seccion: 'contramarco',
              codigo: PROFILE_CODES.cabezal,
              perfilId: 'cabezal',
              nombre: isVentanaCorrediza
                ? 'Cabezal de Marco'
                : isFija
                  ? 'Marco Superior'
                  : 'Contramarco (Cabezal)',
              rol: isVentanaCorrediza
                ? 'Travesaño superior del marco perimetral'
                : 'Marco superior perimetral del vano',
              orientacion: 'horizontal',
              cantidad: 1,
              cantidadLabel: 'x1 horizontal',
              calcRule: 'contramarco',
            },
            {
              id: 'jamba',
              seccion: 'contramarco',
              codigo: PROFILE_CODES.jamba,
              perfilId: 'jamba',
              nombre: 'Jamba',
              rol: 'Laterales verticales de guía y cierre del marco',
              orientacion: 'vertical',
              cantidad: 2,
              cantidadLabel: 'x2 verticales',
              calcRule: 'jamba',
            },
            {
              id: 'riel',
              seccion: 'contramarco',
              codigo: PROFILE_CODES.riel,
              perfilId: 'riel',
              nombre: isFija
                ? 'Riel / Base inferior'
                : isDoor && !modelo.esCorrediza
                  ? 'Umbral / Riel inferior'
                  : 'Riel',
              rol: isFija
                ? 'Base horizontal inferior de asiento en el vano'
                : 'Pista inferior donde corren o asientan las hojas',
              orientacion: 'horizontal',
              cantidad: 1,
              cantidadLabel: 'x1 horizontal',
              calcRule: 'riel',
            },
          ];

  const zocloPerfil: PerfilCatalogoId = isDoor || options.zocloReforzado ? 'zoclo2v' : 'zoclo1v';

  if (modelo.esCorrediza) {
    if (isVentanaCorredizaL3 && slidingBrandL3) {
      const cabezalEntry = slidingBrandL3.hoja.cabezal;
      const zocloEntry = slidingBrandL3.hoja.zoclo;
      const cercoEntry = slidingBrandL3.hoja.cerco;
      const traslapeEntry = slidingBrandL3.hoja.traslape;
      const intermedioPerfil: PerfilCatalogoId = options.intermedioCorto ? 'alumer_9382c' : 'alumer_9382';
      const intermedioCodigo = options.intermedioCorto ? '9082 C' : '9082';
      const intermedioNombre = options.intermedioCorto ? 'Intermedio Corto' : 'Intermedio';
      const usarZocloAmbosLados =
        options.usarZocloArribaAbajo !== false && !options.tieneFijoSupInf;
      const hLabel = (n: number) => (n === 1 ? 'x1 horizontal' : `x${n} horizontales`);
      const vLabel = (n: number) => (n === 1 ? 'x1 vertical' : `x${n} verticales`);

      if (isDosCorredizas) {
        for (const leafNum of [1, 2] as const) {
          const secId: ModulacionSeccionId = leafNum === 1 ? 'hoja-movil-1' : 'hoja-movil-2';
          if (usarZocloAmbosLados) {
            base.push({
              id: `zoclo_movil_${leafNum}`,
              seccion: secId,
              codigo: zocloEntry.codigo,
              perfilId: zocloEntry.perfilId,
              nombre: `${zocloEntry.nombre} arriba y abajo Hoja Móvil ${leafNum} (X-X)`,
              rol: `Horizontal superior e inferior de Hoja Móvil ${leafNum} sin fijo 3" (${slidingBrandL3.brandLabel})`,
              orientacion: 'horizontal',
              cantidad: 2,
              cantidadLabel: 'x2 horizontales',
              calcRule: 'zoclo',
            });
          } else {
            base.push(
              {
                id: `cabezal_movil_${leafNum}`,
                seccion: secId,
                codigo: cabezalEntry.codigo,
                perfilId: cabezalEntry.perfilId,
                nombre: `${cabezalEntry.nombre} Hoja Móvil ${leafNum} (X-X)`,
                rol: `Horizontal superior de Hoja Móvil ${leafNum} corrediza 3" (${slidingBrandL3.brandLabel})`,
                orientacion: 'horizontal',
                cantidad: 1,
                cantidadLabel: 'x1 horizontal',
                calcRule: 'zoclo',
              },
              {
                id: `zoclo_movil_${leafNum}`,
                seccion: secId,
                codigo: zocloEntry.codigo,
                perfilId: zocloEntry.perfilId,
                nombre: `${zocloEntry.nombre} Hoja Móvil ${leafNum} (X-X)`,
                rol: `Horizontal inferior con carretillas de Hoja Móvil ${leafNum} 3" (${slidingBrandL3.brandLabel})`,
                orientacion: 'horizontal',
                cantidad: 1,
                cantidadLabel: 'x1 horizontal',
                calcRule: 'zoclo',
              }
            );
          }
          base.push(
            {
              id: `cerco_movil_${leafNum}`,
              seccion: secId,
              codigo: cercoEntry.codigo,
              perfilId: cercoEntry.perfilId,
              nombre: `${cercoEntry.nombre} Hoja Móvil ${leafNum} (X-X)`,
              rol: `Vertical lateral con jaladera/seguro de Hoja Móvil ${leafNum} 3" (${slidingBrandL3.brandLabel})`,
              orientacion: 'vertical',
              cantidad: 1,
              cantidadLabel: 'x1 vertical',
              calcRule: 'cerco',
            },
            {
              id: `traslape_movil_${leafNum}`,
              seccion: secId,
              codigo: traslapeEntry.codigo,
              perfilId: traslapeEntry.perfilId,
              nombre: `${traslapeEntry.nombre} Hoja Móvil ${leafNum} (X-X)`,
              rol: `Vertical de cruce central con felpa de Hoja Móvil ${leafNum} 3" (${slidingBrandL3.brandLabel})`,
              orientacion: 'vertical',
              cantidad: 1,
              cantidadLabel: 'x1 vertical',
              calcRule: 'traslape',
            }
          );
          if (options.conIntermedio) {
            base.push({
              id: `intermedio_movil_${leafNum}`,
              seccion: secId,
              codigo: intermedioCodigo,
              perfilId: intermedioPerfil,
              nombre: `${intermedioNombre} Hoja Móvil ${leafNum} (X-X)`,
              rol: `División horizontal intermedia de Hoja Móvil ${leafNum}`,
              orientacion: 'horizontal',
              cantidad: 1,
              cantidadLabel: 'x1 horizontal',
              calcRule: 'zoclo',
            });
          }
        }
      } else {
        const hojasFijas = hojas === 4 ? 2 : hojas === 3 ? 2 : 1;
        const hojasMoviles = hojas === 4 ? 2 : 1;
        const traslapesMovil = hojas === 4 ? 2 : hojas === 3 ? 2 : 1;

        if (usarZocloAmbosLados) {
          base.push({
            id: 'zoclo_fija',
            seccion: 'hoja-fija',
            codigo: zocloEntry.codigo,
            perfilId: zocloEntry.perfilId,
            nombre: `${zocloEntry.nombre} arriba y abajo Hoja Fija`,
            rol: `Horizontal superior e inferior de la hoja fija sin fijo (${slidingBrandL3.brandLabel})`,
            orientacion: 'horizontal',
            cantidad: hojasFijas * 2,
            cantidadLabel: hLabel(hojasFijas * 2),
            calcRule: 'zoclo',
          });
        } else {
          base.push(
            {
              id: 'cabezal_fija',
              seccion: 'hoja-fija',
              codigo: cabezalEntry.codigo,
              perfilId: cabezalEntry.perfilId,
              nombre: `${cabezalEntry.nombre} Hoja Fija`,
              rol: `Horizontal superior de la hoja fija (${slidingBrandL3.brandLabel})`,
              orientacion: 'horizontal',
              cantidad: hojasFijas,
              cantidadLabel: hLabel(hojasFijas),
              calcRule: 'zoclo',
            },
            {
              id: 'zoclo_fija',
              seccion: 'hoja-fija',
              codigo: zocloEntry.codigo,
              perfilId: zocloEntry.perfilId,
              nombre: `${zocloEntry.nombre} Hoja Fija`,
              rol: `Horizontal inferior de la hoja fija (${slidingBrandL3.brandLabel})`,
              orientacion: 'horizontal',
              cantidad: hojasFijas,
              cantidadLabel: hLabel(hojasFijas),
              calcRule: 'zoclo',
            }
          );
        }
        base.push(
          {
            id: 'cerco_fija',
            seccion: 'hoja-fija',
            codigo: cercoEntry.codigo,
            perfilId: cercoEntry.perfilId,
            nombre: `${cercoEntry.nombre} Hoja Fija`,
            rol: `Vertical lateral de cierre contra marco en hoja fija (${slidingBrandL3.brandLabel})`,
            orientacion: 'vertical',
            cantidad: hojasFijas,
            cantidadLabel: vLabel(hojasFijas),
            calcRule: 'cerco',
          },
          {
            id: 'traslape_fija',
            seccion: 'hoja-fija',
            codigo: traslapeEntry.codigo,
            perfilId: traslapeEntry.perfilId,
            nombre: `${traslapeEntry.nombre} Hoja Fija`,
            rol: `Vertical de cruce central entre hojas (${slidingBrandL3.brandLabel})`,
            orientacion: 'vertical',
            cantidad: hojasFijas,
            cantidadLabel: vLabel(hojasFijas),
            calcRule: 'traslape',
          }
        );
        if (options.conIntermedio) {
          base.push({
            id: 'intermedio_fija',
            seccion: 'hoja-fija',
            codigo: intermedioCodigo,
            perfilId: intermedioPerfil,
            nombre: `${intermedioNombre} Hoja Fija`,
            rol: 'División horizontal intermedia de hoja fija',
            orientacion: 'horizontal',
            cantidad: hojasFijas,
            cantidadLabel: hLabel(hojasFijas),
            calcRule: 'zoclo',
          });
        }

        if (usarZocloAmbosLados) {
          base.push({
            id: 'zoclo_movil',
            seccion: 'hoja-movil',
            codigo: zocloEntry.codigo,
            perfilId: zocloEntry.perfilId,
            nombre: `${zocloEntry.nombre} arriba y abajo Hoja Móvil`,
            rol: `Horizontal superior e inferior de la hoja corrediza sin fijo (${slidingBrandL3.brandLabel})`,
            orientacion: 'horizontal',
            cantidad: hojasMoviles * 2,
            cantidadLabel: hLabel(hojasMoviles * 2),
            calcRule: 'zoclo',
          });
        } else {
          base.push(
            {
              id: 'cabezal_movil',
              seccion: 'hoja-movil',
              codigo: cabezalEntry.codigo,
              perfilId: cabezalEntry.perfilId,
              nombre: `${cabezalEntry.nombre} Hoja Móvil`,
              rol: `Horizontal superior de la hoja corrediza (${slidingBrandL3.brandLabel})`,
              orientacion: 'horizontal',
              cantidad: hojasMoviles,
              cantidadLabel: hLabel(hojasMoviles),
              calcRule: 'zoclo',
            },
            {
              id: 'zoclo_movil',
              seccion: 'hoja-movil',
              codigo: zocloEntry.codigo,
              perfilId: zocloEntry.perfilId,
              nombre: `${zocloEntry.nombre} Hoja Móvil`,
              rol: `Horizontal inferior con carretillas de la hoja corrediza (${slidingBrandL3.brandLabel})`,
              orientacion: 'horizontal',
              cantidad: hojasMoviles,
              cantidadLabel: hLabel(hojasMoviles),
              calcRule: 'zoclo',
            }
          );
        }
        base.push(
          {
            id: 'cerco_movil',
            seccion: 'hoja-movil',
            codigo: cercoEntry.codigo,
            perfilId: cercoEntry.perfilId,
            nombre: `${cercoEntry.nombre} Hoja Móvil`,
            rol: `Vertical lateral de hoja corrediza con jaladera / chapa (${slidingBrandL3.brandLabel})`,
            orientacion: 'vertical',
            cantidad: hojasMoviles,
            cantidadLabel: vLabel(hojasMoviles),
            calcRule: 'cerco',
          },
          {
            id: 'traslape_movil',
            seccion: 'hoja-movil',
            codigo: traslapeEntry.codigo,
            perfilId: traslapeEntry.perfilId,
            nombre: `${traslapeEntry.nombre} Hoja Móvil`,
            rol: `Vertical de cruce central con felpa guardapolvo (${slidingBrandL3.brandLabel})`,
            orientacion: 'vertical',
            cantidad: traslapesMovil,
            cantidadLabel: vLabel(traslapesMovil),
            calcRule: 'traslape',
          }
        );
        if (options.conIntermedio) {
          base.push({
            id: 'intermedio_movil',
            seccion: 'hoja-movil',
            codigo: intermedioCodigo,
            perfilId: intermedioPerfil,
            nombre: `${intermedioNombre} Hoja Móvil`,
            rol: 'División horizontal intermedia de hoja corrediza',
            orientacion: 'horizontal',
            cantidad: hojasMoviles,
            cantidadLabel: hLabel(hojasMoviles),
            calcRule: 'zoclo',
          });
        }
      }
    } else if (useExtrusionesL2 && slidingBrandL2) {
      // Extrusiones Metálicas — Corrediza Serie 2":
      // Hojas: 11044 (Zoclo Cabezal), 8320 (Cerco Ventana), 9954 (Traslape Ventana)
      const zc = slidingBrandL2.hoja.zoclo;
      const cerco = slidingBrandL2.hoja.cerco;
      const traslape = slidingBrandL2.hoja.traslape;

      if (isDosCorredizas) {
        for (const leafNum of [1, 2] as const) {
          const secId: ModulacionSeccionId = leafNum === 1 ? 'hoja-movil-1' : 'hoja-movil-2';
          base.push(
            {
              id: `zoclo_movil_${leafNum}`,
              seccion: secId,
              codigo: zc.codigo,
              perfilId: zc.perfilId,
              nombre: `${zc.nombre} Hoja Móvil ${leafNum} (X-X)`,
              rol: `Superior e inferior de Hoja Móvil ${leafNum} corrediza 2" (${slidingBrandL2.brandLabel})`,
              orientacion: 'horizontal',
              cantidad: 2,
              cantidadLabel: 'x2 horizontales',
              calcRule: 'zoclo',
            },
            {
              id: `cerco_movil_${leafNum}`,
              seccion: secId,
              codigo: cerco.codigo,
              perfilId: cerco.perfilId,
              nombre: `${cerco.nombre} Hoja Móvil ${leafNum} (X-X)`,
              rol: `Vertical lateral con jaladera de Hoja Móvil ${leafNum} 2" (${slidingBrandL2.brandLabel})`,
              orientacion: 'vertical',
              cantidad: 1,
              cantidadLabel: 'x1 vertical',
              calcRule: 'cerco',
            },
            {
              id: `traslape_movil_${leafNum}`,
              seccion: secId,
              codigo: traslape.codigo,
              perfilId: traslape.perfilId,
              nombre: `${traslape.nombre} Hoja Móvil ${leafNum} (X-X)`,
              rol: `Vertical central de cruce con felpa de Hoja Móvil ${leafNum} 2" (${slidingBrandL2.brandLabel})`,
              orientacion: 'vertical',
              cantidad: 1,
              cantidadLabel: 'x1 vertical',
              calcRule: 'traslape',
            }
          );
        }
      } else {
        const hojasFijas = hojas === 3 ? 2 : 1;
        const hojasMoviles = 1;
        const traslapesMovil = hojas === 3 ? 2 : 1;
        const hLabel = (n: number) => (n === 1 ? 'x1 horizontal' : `x${n} horizontales`);
        const vLabel = (n: number) => (n === 1 ? 'x1 vertical' : `x${n} verticales`);

        base.push(
          {
            id: 'zoclo_fija',
            seccion: 'hoja-fija',
            codigo: zc.codigo,
            perfilId: zc.perfilId,
            nombre: `${zc.nombre} Hoja Fija`,
            rol: `Cabezal y zoclo inferior horizontal de hoja fija 2" (${slidingBrandL2.brandLabel})`,
            orientacion: 'horizontal',
            cantidad: hojasFijas * 2,
            cantidadLabel: hLabel(hojasFijas * 2),
            calcRule: 'zoclo',
          },
          {
            id: 'cerco_fija',
            seccion: 'hoja-fija',
            codigo: cerco.codigo,
            perfilId: cerco.perfilId,
            nombre: `${cerco.nombre} Hoja Fija`,
            rol: `Vertical lateral de hoja fija 2" (${slidingBrandL2.brandLabel})`,
            orientacion: 'vertical',
            cantidad: hojasFijas,
            cantidadLabel: vLabel(hojasFijas),
            calcRule: 'cerco',
          },
          {
            id: 'traslape_fija',
            seccion: 'hoja-fija',
            codigo: traslape.codigo,
            perfilId: traslape.perfilId,
            nombre: `${traslape.nombre} Hoja Fija`,
            rol: `Vertical central de encuentro en hoja fija 2" (${slidingBrandL2.brandLabel})`,
            orientacion: 'vertical',
            cantidad: hojasFijas,
            cantidadLabel: vLabel(hojasFijas),
            calcRule: 'traslape',
          },
          {
            id: 'zoclo_movil',
            seccion: 'hoja-movil',
            codigo: zc.codigo,
            perfilId: zc.perfilId,
            nombre: `${zc.nombre} Hoja Móvil`,
            rol: `Cabezal y zoclo inferior de hoja corrediza 2" (${slidingBrandL2.brandLabel})`,
            orientacion: 'horizontal',
            cantidad: hojasMoviles * 2,
            cantidadLabel: hLabel(hojasMoviles * 2),
            calcRule: 'zoclo',
          },
          {
            id: 'cerco_movil',
            seccion: 'hoja-movil',
            codigo: cerco.codigo,
            perfilId: cerco.perfilId,
            nombre: `${cerco.nombre} Hoja Móvil`,
            rol: `Vertical lateral con jaladera de hoja corrediza 2" (${slidingBrandL2.brandLabel})`,
            orientacion: 'vertical',
            cantidad: hojasMoviles,
            cantidadLabel: vLabel(hojasMoviles),
            calcRule: 'cerco',
          },
          {
            id: 'traslape_movil',
            seccion: 'hoja-movil',
            codigo: traslape.codigo,
            perfilId: traslape.perfilId,
            nombre: `${traslape.nombre} Hoja Móvil`,
            rol: `Vertical de cruce central con felpa 2" (${slidingBrandL2.brandLabel})`,
            orientacion: 'vertical',
            cantidad: traslapesMovil,
            cantidadLabel: vLabel(traslapesMovil),
            calcRule: 'traslape',
          }
        );
      }
    } else if (isDosCorredizas) {
      // 2 Corredizas (X-X): 2 juegos completos separados en HOJA MÓVIL 1 y HOJA MÓVIL 2, sin perfil fijo
      for (const leafNum of [1, 2] as const) {
        const secId: ModulacionSeccionId = leafNum === 1 ? 'hoja-movil-1' : 'hoja-movil-2';
        base.push(
          {
            id: `cabezal_movil_${leafNum}`,
            seccion: secId,
            codigo: PROFILE_CODES.cabezal,
            perfilId: 'cabezal',
            nombre: `Cabezal Hoja Móvil ${leafNum} (X-X)`,
            rol: `Horizontal superior de Hoja Móvil ${leafNum} corrediza`,
            orientacion: 'horizontal',
            cantidad: 1,
            cantidadLabel: 'x1 horizontal',
            calcRule: 'zoclo',
          },
          {
            id: `zoclo_movil_${leafNum}`,
            seccion: secId,
            codigo: PROFILE_CODES[zocloPerfil],
            perfilId: zocloPerfil,
            nombre: `Zoclo Hoja Móvil ${leafNum} (X-X)`,
            rol: `Horizontal inferior con carretillas de Hoja Móvil ${leafNum}`,
            orientacion: 'horizontal',
            cantidad: 1,
            cantidadLabel: 'x1 horizontal',
            calcRule: 'zoclo',
          },
          {
            id: `cerco_movil_${leafNum}`,
            seccion: secId,
            codigo: PROFILE_CODES.cerco,
            perfilId: 'cerco',
            nombre: `Cerco Hoja Móvil ${leafNum} (X-X)`,
            rol: `Vertical exterior móvil con jaladera/seguro de Hoja Móvil ${leafNum}`,
            orientacion: 'vertical',
            cantidad: 1,
            cantidadLabel: 'x1 vertical',
            calcRule: 'cerco',
          },
          {
            id: `traslape_movil_${leafNum}`,
            seccion: secId,
            codigo: PROFILE_CODES.traslape,
            perfilId: 'traslape',
            nombre: `Traslape Hoja Móvil ${leafNum} (X-X)`,
            rol: `Vertical central de encuentro con felpa de Hoja Móvil ${leafNum}`,
            orientacion: 'vertical',
            cantidad: 1,
            cantidadLabel: 'x1 vertical',
            calcRule: 'traslape',
          }
        );
      }
    } else {
      base.push(
        {
          id: 'zoclo_fija',
          seccion: 'hoja-fija',
          codigo: PROFILE_CODES[zocloPerfil],
          perfilId: zocloPerfil,
          nombre: isGuillotina ? 'Zoclo / Cabecero Hoja Superior Fija' : 'Zoclo / Cabecero Hoja Fija',
          rol: 'Cabezal y zoclo inferior horizontal de la hoja fija',
          orientacion: 'horizontal',
          cantidad: 2,
          cantidadLabel: 'x2 horizontales',
          calcRule: 'zoclo',
        },
        {
          id: 'cerco_fija',
          seccion: 'hoja-fija',
          codigo: PROFILE_CODES.cerco,
          perfilId: 'cerco',
          nombre: 'Cerco Hoja Fija',
          rol: 'Vertical lateral de cierre contra jamba en hoja fija',
          orientacion: 'vertical',
          cantidad: 1,
          cantidadLabel: 'x1 vertical',
          calcRule: 'cerco',
        },
        {
          id: 'traslape_fija',
          seccion: 'hoja-fija',
          codigo: PROFILE_CODES.traslape,
          perfilId: 'traslape',
          nombre: 'Traslape Hoja Fija',
          rol: 'Vertical central de encuentro con la hoja móvil',
          orientacion: 'vertical',
          cantidad: 1,
          cantidadLabel: 'x1 vertical',
          calcRule: 'traslape',
        }
      );
      base.push(
        {
          id: 'zoclo_movil',
          seccion: 'hoja-movil',
          codigo: PROFILE_CODES[zocloPerfil],
          perfilId: zocloPerfil,
          nombre: isGuillotina ? 'Zoclo / Cabecero Hoja Inferior Móvil' : 'Zoclo / Cabecero Hoja Móvil',
          rol: 'Cabezal y zoclo inferior horizontal con carretillas de hoja móvil',
          orientacion: 'horizontal',
          cantidad: 2,
          cantidadLabel: 'x2 horizontales',
          calcRule: 'zoclo',
        },
        {
          id: 'cerco_movil',
          seccion: 'hoja-movil',
          codigo: PROFILE_CODES.cerco,
          perfilId: 'cerco',
          nombre: 'Cerco Hoja Móvil',
          rol: 'Vertical exterior con alojamiento de jaladera / chapa',
          orientacion: 'vertical',
          cantidad: 1,
          cantidadLabel: 'x1 vertical',
          calcRule: 'cerco',
        },
        {
          id: 'traslape_movil',
          seccion: 'hoja-movil',
          codigo: PROFILE_CODES.traslape,
          perfilId: 'traslape',
          nombre: 'Traslape Hoja Móvil',
          rol: 'Vertical central de sello con felpa guardapolvo',
          orientacion: 'vertical',
          cantidad: 1,
          cantidadLabel: 'x1 vertical',
          calcRule: 'traslape',
        }
      );
    }
  } else if (isFija) {
    base.push(
      {
        id: 'zoclo',
        seccion: 'hoja-fija',
        codigo: PROFILE_CODES[zocloPerfil],
        perfilId: zocloPerfil,
        nombre: 'Zoclo / Junquillo Horizontal Fijo',
        rol: 'Travesaño horizontal superior/inferior de asiento del cristal',
        orientacion: 'horizontal',
        cantidad: 2,
        cantidadLabel: 'x2 horizontales',
        calcRule: 'zoclo',
      },
      {
        id: 'cerco',
        seccion: 'hoja-fija',
        codigo: PROFILE_CODES.cerco,
        perfilId: 'cerco',
        nombre: 'Cerco / Vertical Fijo',
        rol: 'Verticales laterales interiores para asiento del cristal fijo',
        orientacion: 'vertical',
        cantidad: 2,
        cantidadLabel: 'x2 verticales',
        calcRule: 'cerco',
      }
    );
  } else {
    base.push(
      {
        id: 'zoclo',
        seccion: 'hoja-movil',
        codigo: PROFILE_CODES[zocloPerfil],
        perfilId: zocloPerfil,
        nombre: 'Cabezal y Zoclo Hoja Móvil',
        rol: 'Horizontales superior e inferior de la hoja abatible/proyectante',
        orientacion: 'horizontal',
        cantidad: 2,
        cantidadLabel: 'x2 horizontales',
        calcRule: 'zoclo',
      },
      {
        id: 'cerco',
        seccion: 'hoja-movil',
        codigo: PROFILE_CODES.cerco,
        perfilId: 'cerco',
        nombre: 'Cerco Hoja Móvil',
        rol: 'Verticales laterales de la hoja (bisagras y chapa/manija)',
        orientacion: 'vertical',
        cantidad: 2,
        cantidadLabel: 'x2 verticales',
        calcRule: 'cerco',
      },
      {
        id: 'traslape',
        seccion: 'hoja-movil',
        codigo: PROFILE_CODES.traslape,
        perfilId: 'traslape',
        nombre: isDoor ? 'Peinazo / Intermedio Hoja Móvil' : 'Batiente / Remate Hoja Móvil',
        rol: isDoor
          ? 'Travesaño intermedio o contrabatiente de puerta'
          : 'Perfil de remate y sellado de hoja móvil',
        orientacion: 'vertical',
        cantidad: 1,
        cantidadLabel: 'x1 pieza',
        calcRule: 'traslape',
      }
    );
  }

  if (conMosquitero) {
    base.push(
      {
        id: 'mosq_h',
        seccion: 'mosquitero',
        codigo: PROFILE_CODES.mosq_marco,
        perfilId: 'mosq_marco',
        nombre: 'Marco Mosquitero (Horizontales)',
        rol: 'Cabezal y zoclo de la hoja de malla mosquitera',
        orientacion: 'horizontal',
        cantidad: 2,
        cantidadLabel: 'x2 horizontales',
        calcRule: 'mosq_h',
      },
      {
        id: 'mosq_v',
        seccion: 'mosquitero',
        codigo: PROFILE_CODES.mosq_marco,
        perfilId: 'mosq_marco',
        nombre: 'Marco Mosquitero (Verticales)',
        rol: 'Laterales verticales de la hoja de malla mosquitera',
        orientacion: 'vertical',
        cantidad: 2,
        cantidadLabel: 'x2 verticales',
        calcRule: 'mosq_v',
      },
      {
        id: 'riel_mosq',
        seccion: 'mosquitero',
        codigo: PROFILE_CODES.riel_mosq,
        perfilId: 'riel_mosq',
        nombre: 'Riel Mosquitero',
        rol: 'Guía adicional para deslizar o fijar el mosquitero',
        orientacion: 'horizontal',
        cantidad: 2,
        cantidadLabel: 'x2 horizontales',
        calcRule: 'riel_mosq',
      }
    );
  }

  return base;
}

export function calcularModulacionCortes(input: {
  modeloId: ModulacionModeloId;
  conMosquitero: boolean;
  serieId: ModulacionSerieId;
  sublineaId: ModulacionSublineaId;
  anchoCm: number;
  altoCm: number;
  hojas?: number;
  distribucionHojas?: string;
  configuracionHojas?: ConfiguracionHojasCorrediza;
  conIntermedio?: boolean;
  intermedioCorto?: boolean;
  zocloReforzado?: boolean;
  usarZocloArribaAbajo?: boolean;
  tieneFijoSupInf?: boolean;
  brandId?: string | null;
  puertaBatienteVariante?: PuertaBatienteVariante;
  puertaBatienteMarcoClave?: PuertaBatienteMarcoClave;
  conIntermedioPuerta?: boolean;
  puertaDivisionOrientacion?: 'horizontal' | 'vertical';
  ajusteDescuentos?: Partial<AjusteDescuentosConfig>;
  reglasDescuento?: DiscountRuleRecord[];
}): ModulacionCalculoResult {
  const modelo = MODULACION_MODELOS.find((m) => m.id === input.modeloId) || MODULACION_MODELOS[0];
  const serie = MODULACION_SERIES.find((s) => s.id === input.serieId) || MODULACION_SERIES[3];
  const sublinea =
    MODULACION_SUBLINEAS.find((sl) => sl.id === input.sublineaId) || MODULACION_SUBLINEAS[0];
  const ancho = Math.max(20, Number(input.anchoCm) || 120);
  const alto = Math.max(20, Number(input.altoCm) || 100);
  const adj = sublinea.ajusteHolguraCm;
  const aj = resolveAjusteDescuentos(input.ajusteDescuentos);
  const hasCustomAj = Boolean(input.ajusteDescuentos);

  const d =
    serie.id === 'linea-2' && hasCustomAj
      ? {
          ...serie.descuentos,
          jamba: aj.l2JambaAlto,
          riel: 0,
          zocloTotalAncho: aj.l2Zoclo2HojasAncho,
          cercoAlto: aj.l2HojaCorredizaAlto,
          traslapeAlto: aj.l2HojaCorredizaAlto,
          hojaFijaAlto: aj.l2HojaFijaAlto,
        }
      : serie.id === 'linea-3' && hasCustomAj
        ? {
            ...serie.descuentos,
            jamba: aj.l3JambaAlto,
            riel: 0,
            zocloTotalAncho: aj.l3Zoclo2HojasAncho,
            cercoAlto: aj.l3HojaCorredizaAlto,
            traslapeAlto: aj.l3HojaCorredizaAlto,
            hojaFijaAlto: aj.l3HojaFijaAlto,
          }
        : serie.descuentos;

  const isSerieEuropea =
    serie.id === 'serie-1400' ||
    serie.id === 'serie-4600' ||
    serie.id === 'serie-70' ||
    serie.id === 'serie-80' ||
    serie.id === 'serie-100';
  const anguloMarco: '90°' | '45°' = isSerieEuropea ? '45°' : '90°';

  const isSerie1400ProyAbat =
    serie.id === 'serie-1400' &&
    (modelo.id === 'win-proyeccion' || modelo.id === 'win-abatible');

  const isSerie4600MonumentalXX =
    serie.id === 'serie-4600' && modelo.id === 'win-corrediza';

  const resolvedHojas = isSerie4600MonumentalXX
    ? 2
    : isSerie1400ProyAbat
      ? Math.max(1, Math.min(4, Number.isFinite(input.hojas) && (input.hojas || 0) >= 2 ? Math.floor(input.hojas!) : 1))
      : modelo.esCorrediza
        ? Math.max(2, Math.min(4, Number.isFinite(input.hojas) && (input.hojas || 0) >= 2 ? Math.floor(input.hojas!) : 2))
        : Math.max(1, Math.min(4, Number.isFinite(input.hojas) && (input.hojas || 0) >= 1 ? Math.floor(input.hojas!) : 1));

  const effectiveConfigHojas = isSerie4600MonumentalXX
    ? 'dos-corredizas'
    : resolveModulacionConfigHojas(
        input.configuracionHojas,
        input.distribucionHojas,
        resolvedHojas
      );
  const resolvedDistribucionHojas = isSerie4600MonumentalXX
    ? 'X-X'
    : input.distribucionHojas ||
      (modelo.esCorrediza && modelo.id !== 'win-guillotina'
        ? resolvedHojas === 3
          ? 'O-X-O'
          : effectiveConfigHojas === 'dos-corredizas'
            ? 'X-X'
            : 'O-X'
        : undefined);

  let perfiles: ModulacionPerfilCorteRow[];

  if (isSerie4600MonumentalXX) {
    // Serie 4600 Monumental — Ventana de 2 Hojas Corredizas (XX)
    // Reglas exactas en cm (A = Altura total, B = Ancho total de marco terminado):
    // - Marco vertical (4601): 2 pzas, 45°, A
    // - Marco horizontal (4601): 2 pzas, 45°, B
    // - Hoja vertical (64622): 4 pzas, 45°, A - 7
    // - Hoja horizontal (64622): 4 pzas, 45°, B / 2
    // - Tapa central (64620): 2 pzas, 90°, A - 7.3
    const marcoV = round2(Math.max(10, alto));
    const marcoH = round2(Math.max(10, ancho));
    const hojaV = round2(Math.max(10, alto - 7));
    const hojaH = round2(Math.max(10, ancho / 2));
    const tapaCentralV = round2(Math.max(10, alto - 7.3));

    perfiles = [
      {
        id: 's4600_marco_v',
        seccion: 'contramarco',
        codigo: PROFILE_CODES.s4600_marco_4601,
        perfilId: 's4600_marco_4601',
        nombre: 'Marco vertical (4601)',
        rol: 'Marco perimetral vertical Serie 4600 Monumental (corte 45°)',
        orientacion: 'vertical',
        cantidad: 2,
        cantidadLabel: 'x2 verticales',
        formulaTexto: 'A (Alto total · 45°)',
        medidaCm: marcoV,
        medidaM: round2(marcoV / 100),
        totalMetros: round2((marcoV * 2) / 100),
        angulo: '45°',
      },
      {
        id: 's4600_marco_h',
        seccion: 'contramarco',
        codigo: PROFILE_CODES.s4600_marco_4601,
        perfilId: 's4600_marco_4601',
        nombre: 'Marco horizontal (4601)',
        rol: 'Marco perimetral horizontal Serie 4600 Monumental (corte 45°)',
        orientacion: 'horizontal',
        cantidad: 2,
        cantidadLabel: 'x2 horizontales',
        formulaTexto: 'B (Ancho total · 45°)',
        medidaCm: marcoH,
        medidaM: round2(marcoH / 100),
        totalMetros: round2((marcoH * 2) / 100),
        angulo: '45°',
      },
      {
        id: 's4600_hoja_v',
        seccion: 'hoja-movil',
        codigo: PROFILE_CODES.s4600_hoja_64622,
        perfilId: 's4600_hoja_64622',
        nombre: 'Hoja vertical (64622)',
        rol: 'Verticales de 2 hojas corredizas XX Serie 4600 Monumental (corte 45°)',
        orientacion: 'vertical',
        cantidad: 4,
        cantidadLabel: 'x4 verticales',
        formulaTexto: 'A - 7 cm (45°)',
        medidaCm: hojaV,
        medidaM: round2(hojaV / 100),
        totalMetros: round2((hojaV * 4) / 100),
        angulo: '45°',
      },
      {
        id: 's4600_hoja_h',
        seccion: 'hoja-movil',
        codigo: PROFILE_CODES.s4600_hoja_64622,
        perfilId: 's4600_hoja_64622',
        nombre: 'Hoja horizontal (64622)',
        rol: 'Horizontales de 2 hojas corredizas XX Serie 4600 Monumental (corte 45°)',
        orientacion: 'horizontal',
        cantidad: 4,
        cantidadLabel: 'x4 horizontales',
        formulaTexto: 'B ÷ 2 (45°)',
        medidaCm: hojaH,
        medidaM: round2(hojaH / 100),
        totalMetros: round2((hojaH * 4) / 100),
        angulo: '45°',
      },
      {
        id: 's4600_tapa_central',
        seccion: 'hoja-movil',
        codigo: PROFILE_CODES.s4600_tapa_64620,
        perfilId: 's4600_tapa_64620',
        nombre: 'Tapa central (64620)',
        rol: 'Tapa central de encuentro entre 2 hojas corredizas XX (corte 90°)',
        orientacion: 'vertical',
        cantidad: 2,
        cantidadLabel: 'x2 verticales',
        formulaTexto: 'A - 7.3 cm (90°)',
        medidaCm: tapaCentralV,
        medidaM: round2(tapaCentralV / 100),
        totalMetros: round2((tapaCentralV * 2) / 100),
        angulo: '90°',
      },
    ];

    if (input.conMosquitero) {
      const mh = round1(Math.max(10, ancho / 2 - 1.8));
      const mv = round1(Math.max(10, alto - 7.6));
      const mr = round1(Math.max(10, ancho));
      perfiles.push(
        {
          id: 'mosq_h',
          seccion: 'mosquitero',
          codigo: PROFILE_CODES.mosq_marco,
          perfilId: 'mosq_marco',
          nombre: 'Marco Mosquitero (Horizontales)',
          rol: 'Travesaños superior e inferior del bastidor mosquitero',
          orientacion: 'horizontal',
          cantidad: 2,
          cantidadLabel: 'x2 horizontales',
          formulaTexto: '(Ancho ÷ 2) - 1.8 cm',
          medidaCm: mh,
          medidaM: round2(mh / 100),
          totalMetros: round2((mh * 2) / 100),
          angulo: '45°',
        },
        {
          id: 'mosq_v',
          seccion: 'mosquitero',
          codigo: PROFILE_CODES.mosq_marco,
          perfilId: 'mosq_marco',
          nombre: 'Marco Mosquitero (Verticales)',
          rol: 'Laterales del bastidor mosquitero',
          orientacion: 'vertical',
          cantidad: 2,
          cantidadLabel: 'x2 verticales',
          formulaTexto: 'Alto - 7.6 cm',
          medidaCm: mv,
          medidaM: round2(mv / 100),
          totalMetros: round2((mv * 2) / 100),
          angulo: '45°',
        },
        {
          id: 'riel_mosq',
          seccion: 'mosquitero',
          codigo: PROFILE_CODES.riel_mosq,
          perfilId: 'riel_mosq',
          nombre: 'Riel de Mosquitero',
          rol: 'Guía corrediza del bastidor de mosquitero',
          orientacion: 'horizontal',
          cantidad: 1,
          cantidadLabel: 'x1 horizontal',
          formulaTexto: 'Ancho exacto (0.0 cm)',
          medidaCm: mr,
          medidaM: round2(mr / 100),
          totalMetros: round2(mr / 100),
          angulo: '90°',
        }
      );
    }
  } else if (isSerie1400ProyAbat) {
    // Despiece real de Ventana de Proyección / Abatible Serie 1400 (sin plantilla de puerta 9207/5844/9204/9187):
    // 1. Cerco liso (Marco perimetral): 2 horizontales + 2 verticales
    // 2. Hoja lisa (Hoja de proyección a 45°): 2 horizontales + 2 verticales (× hojas)
    // 3. Junquillo: 2 horizontales + 2 verticales (× hojas)
    // 4. Mosquitero fijo (SOLO cuando conMosquitero está activo): 2 horizontales + 2 verticales
    const tol1400 = LINEAS_CONFIG['1400'].toleranciasDefault;
    const marcoH = round1(Math.max(15, ancho - tol1400.marcoH));
    const marcoV = round1(Math.max(15, alto));
    const hojaV = round1(Math.max(15, alto - (tol1400.hojaV + adj)));
    const hojaH = round1(Math.max(15, (ancho - (tol1400.hojaH + adj)) / resolvedHojas));
    const junqH = round1(Math.max(10, hojaH - 8.0));
    const junqV = round1(Math.max(10, hojaV - 9.0));
    const hojaSuffix = resolvedHojas > 1 ? ` (${resolvedHojas} hojas)` : ' (1 hoja)';

    perfiles = [
      {
        id: 's1400_marco_h',
        seccion: 'contramarco',
        codigo: PROFILE_CODES.s1400_marco_1401,
        perfilId: 's1400_marco_1401',
        nombre: 'Cerco liso (Horizontales)',
        rol: 'Marco perimetral superior e inferior Serie 1400',
        orientacion: 'horizontal',
        cantidad: 2,
        cantidadLabel: 'x2 horizontales',
        formulaTexto: tol1400.marcoH === 0 ? 'Ancho exacto (45°)' : `Ancho - ${tol1400.marcoH.toFixed(1)} cm`,
        medidaCm: marcoH,
        medidaM: round2(marcoH / 100),
        totalMetros: round2((marcoH * 2) / 100),
        angulo: '45°',
      },
      {
        id: 's1400_marco_v',
        seccion: 'contramarco',
        codigo: PROFILE_CODES.s1400_marco_1401,
        perfilId: 's1400_marco_1401',
        nombre: 'Cerco liso (Verticales)',
        rol: 'Marco perimetral lateral Serie 1400',
        orientacion: 'vertical',
        cantidad: 2,
        cantidadLabel: 'x2 verticales',
        formulaTexto: 'Alto exacto (45°)',
        medidaCm: marcoV,
        medidaM: round2(marcoV / 100),
        totalMetros: round2((marcoV * 2) / 100),
        angulo: '45°',
      },
      {
        id: 's1400_hoja_h',
        seccion: 'hoja-movil',
        codigo: PROFILE_CODES.s1400_hoja_1402,
        perfilId: 's1400_hoja_1402',
        nombre: 'Hoja lisa (Horizontales 45°)',
        rol: `Hoja de proyección a 45° superior e inferior${hojaSuffix}`,
        orientacion: 'horizontal',
        cantidad: 2 * resolvedHojas,
        cantidadLabel: `x${2 * resolvedHojas} horizontales`,
        formulaTexto:
          resolvedHojas > 1
            ? `(Ancho - ${(tol1400.hojaH + adj).toFixed(1)} cm) ÷ ${resolvedHojas}`
            : `Ancho - ${(tol1400.hojaH + adj).toFixed(1)} cm`,
        medidaCm: hojaH,
        medidaM: round2(hojaH / 100),
        totalMetros: round2((hojaH * 2 * resolvedHojas) / 100),
        angulo: '45°',
      },
      {
        id: 's1400_hoja_v',
        seccion: 'hoja-movil',
        codigo: PROFILE_CODES.s1400_hoja_1402,
        perfilId: 's1400_hoja_1402',
        nombre: 'Hoja lisa (Verticales 45°)',
        rol: `Hoja de proyección a 45° laterales${hojaSuffix}`,
        orientacion: 'vertical',
        cantidad: 2 * resolvedHojas,
        cantidadLabel: `x${2 * resolvedHojas} verticales`,
        formulaTexto: `Alto - ${(tol1400.hojaV + adj).toFixed(1)} cm`,
        medidaCm: hojaV,
        medidaM: round2(hojaV / 100),
        totalMetros: round2((hojaV * 2 * resolvedHojas) / 100),
        angulo: '45°',
      },
      {
        id: 's1400_junq_h',
        seccion: 'hoja-movil',
        codigo: PROFILE_CODES.s1400_junquillo_1405,
        perfilId: 's1400_junquillo_1405',
        nombre: 'Junquillo (Horizontales)',
        rol: `Junquillo superior e inferior de cristal${hojaSuffix}`,
        orientacion: 'horizontal',
        cantidad: 2 * resolvedHojas,
        cantidadLabel: `x${2 * resolvedHojas} horizontales`,
        formulaTexto: 'Ancho hoja - 8.0 cm',
        medidaCm: junqH,
        medidaM: round2(junqH / 100),
        totalMetros: round2((junqH * 2 * resolvedHojas) / 100),
        angulo: '45°',
      },
      {
        id: 's1400_junq_v',
        seccion: 'hoja-movil',
        codigo: PROFILE_CODES.s1400_junquillo_1405,
        perfilId: 's1400_junquillo_1405',
        nombre: 'Junquillo (Verticales)',
        rol: `Junquillo lateral de cristal${hojaSuffix}`,
        orientacion: 'vertical',
        cantidad: 2 * resolvedHojas,
        cantidadLabel: `x${2 * resolvedHojas} verticales`,
        formulaTexto: 'Alto hoja - 9.0 cm',
        medidaCm: junqV,
        medidaM: round2(junqV / 100),
        totalMetros: round2((junqV * 2 * resolvedHojas) / 100),
        angulo: '45°',
      },
    ];

    if (input.conMosquitero) {
      const mh = round1(Math.max(10, ancho - 4.5));
      const mv = round1(Math.max(10, alto - 4.5));
      perfiles.push(
        {
          id: 'mosq_h',
          seccion: 'mosquitero',
          codigo: PROFILE_CODES.mosq_marco,
          perfilId: 'mosq_marco',
          nombre: 'Mosquitero fijo (Horizontales)',
          rol: 'Marco superior e inferior de mosquitero fijo',
          orientacion: 'horizontal',
          cantidad: 2,
          cantidadLabel: 'x2 horizontales',
          formulaTexto: 'Ancho - 4.5 cm',
          medidaCm: mh,
          medidaM: round2(mh / 100),
          totalMetros: round2((mh * 2) / 100),
          angulo: '45°',
        },
        {
          id: 'mosq_v',
          seccion: 'mosquitero',
          codigo: PROFILE_CODES.mosq_marco,
          perfilId: 'mosq_marco',
          nombre: 'Mosquitero fijo (Verticales)',
          rol: 'Marco lateral de mosquitero fijo',
          orientacion: 'vertical',
          cantidad: 2,
          cantidadLabel: 'x2 verticales',
          formulaTexto: 'Alto - 4.5 cm',
          medidaCm: mv,
          medidaM: round2(mv / 100),
          totalMetros: round2((mv * 2) / 100),
          angulo: '45°',
        }
      );
    }
  } else if (modelo.id === 'door-batiente') {
    const variante: PuertaBatienteVariante =
      input.puertaBatienteVariante === 'serie-3' ? 'serie-3' : 'puerta-nacional';
    const marcoMeta =
      variante === 'serie-3'
        ? resolvePuertaBatienteMarcoMeta('8550')
        : resolvePuertaBatienteMarcoMeta(input.puertaBatienteMarcoClave);
    const incluirIntermedio = input.conIntermedioPuerta !== false;
    const divOrient: 'horizontal' | 'vertical' =
      input.puertaDivisionOrientacion === 'vertical' ? 'vertical' : 'horizontal';
    const marcoH = round2(Math.max(10, ancho));
    const marcoV = round1(Math.max(10, alto - aj.puertaJambaAlto));
    const hojaV = round1(Math.max(10, alto - aj.puertaLargueroAlto));
    const hojaH = round1(Math.max(10, ancho - aj.puerta1HojaHorizAncho));
    const intermedio9082V = round1(Math.max(10, hojaV - 15.2));
    const junqV = round1(Math.max(10, hojaV - 13.1));
    const junqH = hojaH;

    perfiles = [
      {
        id: 'batiente_marco_sup',
        seccion: 'contramarco',
        codigo: marcoMeta.codigo,
        perfilId: marcoMeta.perfilId,
        nombre: `${marcoMeta.nombre} — Cabezal Marco`,
        rol:
          variante === 'serie-3'
            ? 'Marco fijo superior en 3 piezas (1 cabezal + 2 jambas, sin riel inferior · 1.670" × 1.000")'
            : 'Cabezal superior del marco batiente (3 piezas en total, sin riel inferior)',
        orientacion: 'horizontal',
        cantidad: 1,
        cantidadLabel: 'x1 horizontal',
        formulaTexto: 'Ancho exacto (0.0 cm)',
        medidaCm: marcoH,
        medidaM: round2(marcoH / 100),
        totalMetros: round2(marcoH / 100),
        angulo: '90°',
      },
      {
        id: 'batiente_marco_lat',
        seccion: 'contramarco',
        codigo: marcoMeta.codigo,
        perfilId: marcoMeta.perfilId,
        nombre: `${marcoMeta.nombre} — Jambas Laterales`,
        rol:
          variante === 'serie-3'
            ? '2 jambas laterales verticales del marco fijo sin riel inferior (1.670" × 1.000")'
            : '2 batientes laterales verticales para bisagras y cierre (sin riel inferior)',
        orientacion: 'vertical',
        cantidad: 2,
        cantidadLabel: 'x2 verticales',
        formulaTexto: `Alto - ${aj.puertaJambaAlto.toFixed(1)} cm`,
        medidaCm: marcoV,
        medidaM: round2(marcoV / 100),
        totalMetros: round2((marcoV * 2) / 100),
        angulo: '90°',
      },
    ];

    if (variante === 'serie-3') {
      perfiles.push(
        {
          id: 'puerta_s3_cerco_9236',
          seccion: 'hoja-movil',
          codigo: '9236',
          perfilId: 'alumer_9236',
          nombre: 'Cerco Chapa (9236)',
          rol: 'Largueros laterales verticales de la hoja: bisagras y chapa (2.157" × 1.072")',
          orientacion: 'vertical',
          cantidad: 2,
          cantidadLabel: 'x2 verticales',
          formulaTexto: `Alto - ${aj.puertaLargueroAlto.toFixed(1)} cm`,
          medidaCm: hojaV,
          medidaM: round2(hojaV / 100),
          totalMetros: round2((hojaV * 2) / 100),
          angulo: '90°',
        },
        {
          id: 'puerta_s3_cabezal_zoclo_7842',
          seccion: 'hoja-movil',
          codigo: '7842',
          perfilId: 'zoclo2v',
          nombre: 'Zoclo Puerta · Cabezal y Zoclo (7842)',
          rol: 'Travesaños horizontales de la hoja: cabezal superior y zoclo inferior (3.000" × 1.000")',
          orientacion: 'horizontal',
          cantidad: 2,
          cantidadLabel: 'x2 horizontales',
          formulaTexto: `Ancho - ${aj.puerta1HojaHorizAncho.toFixed(1)} cm`,
          medidaCm: hojaH,
          medidaM: round2(hojaH / 100),
          totalMetros: round2((hojaH * 2) / 100),
          angulo: '90°',
        }
      );
      if (incluirIntermedio) {
        const med9082 = divOrient === 'vertical' ? intermedio9082V : hojaH;
        perfiles.push({
          id: 'puerta_s3_intermedio_9082',
          seccion: 'hoja-movil',
          codigo: '9082',
          perfilId: 'alumer_9382',
          nombre: 'Intermedio (9082)',
          rol:
            divOrient === 'vertical'
              ? 'Divisor vertical intermedio para puerta seccionada con vidrio, duela o plástico (1.415" × 1.000")'
              : 'Divisor horizontal intermedio para puerta seccionada con vidrio, duela o plástico (1.415" × 1.000")',
          orientacion: divOrient,
          cantidad: 1,
          cantidadLabel: divOrient === 'vertical' ? 'x1 vertical' : 'x1 horizontal',
          formulaTexto:
            divOrient === 'vertical'
              ? 'Alto hoja - 15.2 cm (entre cabezal y zoclo 7842)'
              : `Ancho - ${aj.puerta1HojaHorizAncho.toFixed(1)} cm`,
          medidaCm: med9082,
          medidaM: round2(med9082 / 100),
          totalMetros: round2(med9082 / 100),
          angulo: '90°',
        });
      }
    } else {
      perfiles.push(
        {
          id: 'puerta_cerco_9204',
          seccion: 'hoja-movil',
          codigo: '9204',
          perfilId: 'alumer_9204',
          nombre: 'Cerco Chapa (9204)',
          rol: '2 piezas verticales de hoja móvil Serie Puerta Nacional (bisagras y chapa)',
          orientacion: 'vertical',
          cantidad: 2,
          cantidadLabel: 'x2 verticales',
          formulaTexto: `Alto - ${aj.puertaLargueroAlto.toFixed(1)} cm`,
          medidaCm: hojaV,
          medidaM: round2(hojaV / 100),
          totalMetros: round2((hojaV * 2) / 100),
          angulo: '90°',
        },
        {
          id: 'puerta_cabezal_9207',
          seccion: 'hoja-movil',
          codigo: '9207',
          perfilId: 'alumer_9207',
          nombre: 'Cabezal (9207)',
          rol: '1 pieza horizontal superior de la hoja móvil Serie Puerta Nacional',
          orientacion: 'horizontal',
          cantidad: 1,
          cantidadLabel: 'x1 horizontal',
          formulaTexto: `Ancho - ${aj.puerta1HojaHorizAncho.toFixed(1)} cm`,
          medidaCm: hojaH,
          medidaM: round2(hojaH / 100),
          totalMetros: round2(hojaH / 100),
          angulo: '90°',
        },
        {
          id: 'puerta_zoclo_9187',
          seccion: 'hoja-movil',
          codigo: '9187',
          perfilId: 'alumer_9187',
          nombre: 'Zoclo (9187)',
          rol: '1 pieza horizontal inferior (pateador) de hoja Serie Puerta Nacional',
          orientacion: 'horizontal',
          cantidad: 1,
          cantidadLabel: 'x1 horizontal',
          formulaTexto: `Ancho - ${aj.puerta1HojaHorizAncho.toFixed(1)} cm`,
          medidaCm: hojaH,
          medidaM: round2(hojaH / 100),
          totalMetros: round2(hojaH / 100),
          angulo: '90°',
        },
        ...(incluirIntermedio
          ? [
              {
                id: 'puerta_intermedio_9183',
                seccion: 'hoja-movil' as const,
                codigo: '9183',
                perfilId: 'alumer_9183' as const,
                nombre: 'Intermedio (9183)',
                rol: '1 pieza horizontal central de refuerzo y división de hoja',
                orientacion: 'horizontal' as const,
                cantidad: 1,
                cantidadLabel: 'x1 horizontal',
                formulaTexto: `Ancho - ${aj.puerta1HojaHorizAncho.toFixed(1)} cm`,
                medidaCm: hojaH,
                medidaM: round2(hojaH / 100),
                totalMetros: round2(hojaH / 100),
                angulo: '90°' as const,
              },
            ]
          : []),
        {
          id: 'puerta_junquillo_v_6370',
          seccion: 'hoja-movil',
          codigo: '6370',
          perfilId: 'alumer_6370',
          nombre: 'Junquillo Vertical (6370)',
          rol: 'Junquillo perimetral vertical para sujeción de vidrio o duela',
          orientacion: 'vertical',
          cantidad: 2,
          cantidadLabel: 'x2 verticales',
          formulaTexto: 'Alto hoja - 13.1 cm',
          medidaCm: junqV,
          medidaM: round2(junqV / 100),
          totalMetros: round2((junqV * 2) / 100),
          angulo: '45°',
        },
        {
          id: 'puerta_junquillo_h_6370',
          seccion: 'hoja-movil',
          codigo: '6370',
          perfilId: 'alumer_6370',
          nombre: 'Junquillo Horizontal (6370)',
          rol: 'Junquillo perimetral horizontal para sujeción de vidrio o duela',
          orientacion: 'horizontal',
          cantidad: 2,
          cantidadLabel: 'x2 horizontales',
          formulaTexto: `Ancho - ${aj.puerta1HojaHorizAncho.toFixed(1)} cm`,
          medidaCm: junqH,
          medidaM: round2(junqH / 100),
          totalMetros: round2((junqH * 2) / 100),
          angulo: '45°',
        }
      );
    }

    if (input.conMosquitero) {
      const mh = round1(Math.max(10, ancho - 4.5));
      const mv = round1(Math.max(10, alto - 4.5));
      perfiles.push(
        {
          id: 'mosq_h',
          seccion: 'mosquitero',
          codigo: PROFILE_CODES.mosq_marco,
          perfilId: 'mosq_marco',
          nombre: 'Marco Mosquitero (Horizontales)',
          rol: 'Cabezal y zoclo de la hoja de malla mosquitera',
          orientacion: 'horizontal',
          cantidad: 2,
          cantidadLabel: 'x2 horizontales',
          formulaTexto: 'Ancho - 4.5 cm',
          medidaCm: mh,
          medidaM: round2(mh / 100),
          totalMetros: round2((mh * 2) / 100),
          angulo: '90°',
        },
        {
          id: 'mosq_v',
          seccion: 'mosquitero',
          codigo: PROFILE_CODES.mosq_marco,
          perfilId: 'mosq_marco',
          nombre: 'Marco Mosquitero (Verticales)',
          rol: 'Laterales verticales de la hoja de malla mosquitera',
          orientacion: 'vertical',
          cantidad: 2,
          cantidadLabel: 'x2 verticales',
          formulaTexto: 'Alto - 4.5 cm',
          medidaCm: mv,
          medidaM: round2(mv / 100),
          totalMetros: round2((mv * 2) / 100),
          angulo: '90°',
        }
      );
    }
  } else {
    perfiles = getPerfilesBaseModulacion(
      modelo.id,
      input.conMosquitero,
      effectiveConfigHojas,
      serie.id,
      {
        hojas: resolvedHojas,
        distribucionHojas: resolvedDistribucionHojas,
        conIntermedio: input.conIntermedio,
        intermedioCorto: input.intermedioCorto,
        zocloReforzado: input.zocloReforzado,
        usarZocloArribaAbajo: input.usarZocloArribaAbajo,
        tieneFijoSupInf: input.tieneFijoSupInf,
        brandId: input.brandId,
      }
    ).map((item) => {
      let medidaCm = 0;
      let formulaTexto = '';
      let angulo: '90°' | '45°' = '90°';

      if (item.calcRule === 'contramarco') {
        const desc = round2(d.contramarco);
        medidaCm = round2(Math.max(10, ancho - desc));
        formulaTexto = desc === 0 ? 'Ancho exacto (0.0 cm)' : `Ancho - ${desc.toFixed(1)} cm`;
        angulo = anguloMarco;
      } else if (item.calcRule === 'jamba') {
        const desc = round1(d.jamba);
        medidaCm = round1(Math.max(10, alto - desc));
        formulaTexto = desc === 0 ? 'Alto exacto (0.0 cm)' : `Alto - ${desc.toFixed(1)} cm`;
        angulo = anguloMarco;
      } else if (item.calcRule === 'riel') {
        // Jamba Superior / Cabezal de Marco y Riel llevan exactamente la misma medida (sin diferencia de 2 mm)
        const desc = round2(d.contramarco);
        medidaCm = round2(Math.max(10, ancho - desc));
        formulaTexto = desc === 0 ? 'Ancho exacto (0.0 cm)' : `Ancho - ${desc.toFixed(1)} cm`;
        angulo = anguloMarco;
      } else if (item.calcRule === 'riel_adicional') {
        const desc = round1(hasCustomAj ? aj.l3RielAdicionalAncho : 2.8);
        medidaCm = round1(Math.max(10, ancho - desc));
        formulaTexto = `Ancho - ${desc.toFixed(1)} cm`;
        angulo = '90°';
      } else if (item.calcRule === 'zoclo') {
        if (modelo.esCorrediza && modelo.id !== 'win-guillotina') {
          const hojasDiv = resolvedHojas === 3 ? 3 : 2;
          const baseZocloDesc =
            hojasDiv === 3
              ? serie.id === 'linea-3'
                ? hasCustomAj
                  ? aj.l3Zoclo3HojasAncho
                  : 24.0
                : hasCustomAj
                  ? aj.l2Zoclo3HojasAncho
                  : 20.0
              : d.zocloTotalAncho;
          const descTotal = round1(baseZocloDesc + adj);
          medidaCm = calcularMedidaZocloCorredizo(ancho, descTotal, hojasDiv);
          formulaTexto = `(Ancho - ${descTotal.toFixed(1)} cm) ÷ ${hojasDiv}`;
        } else {
          const desc = round1(d.hojaFijaAncho + adj);
          medidaCm = round1(Math.max(10, ancho - desc));
          formulaTexto = `Ancho - ${desc.toFixed(1)} cm`;
        }
        angulo = isSerieEuropea && !modelo.esCorrediza ? '45°' : '90°';
      } else if (item.calcRule === 'cerco') {
        if (modelo.id === 'win-guillotina') {
          const desc = round1(d.cercoAlto + adj);
          medidaCm = round1(Math.max(10, (alto - desc) / 2));
          formulaTexto = `(Alto - ${desc.toFixed(1)} cm) ÷ 2`;
        } else {
          const desc = round1(
            (modelo.esFija || item.seccion === 'hoja-fija' ? d.hojaFijaAlto : d.cercoAlto) + adj
          );
          medidaCm = round1(Math.max(10, alto - desc));
          formulaTexto = `Alto - ${desc.toFixed(1)} cm`;
        }
        angulo = isSerieEuropea && !modelo.esCorrediza ? '45°' : '90°';
      } else if (item.calcRule === 'traslape') {
        if (modelo.id === 'win-guillotina' || modelo.categoria === 'puertas') {
          const desc = round1(d.traslapeAlto + adj);
          medidaCm = round1(
            Math.max(10, modelo.esCorrediza ? alto - desc : ancho - d.zocloTotalAncho)
          );
          formulaTexto = modelo.esCorrediza
            ? `Alto - ${desc.toFixed(1)} cm`
            : `Ancho - ${d.zocloTotalAncho.toFixed(1)} cm`;
        } else {
          const desc = round1(
            (item.seccion === 'hoja-fija' ? d.hojaFijaAlto : d.traslapeAlto) + adj
          );
          medidaCm = round1(Math.max(10, alto - desc));
          formulaTexto = `Alto - ${desc.toFixed(1)} cm`;
        }
      } else if (item.calcRule === 'mosq_h') {
        const desc = round1((d.zocloTotalAncho + adj) / 2 + 2.2);
        medidaCm = round1(Math.max(10, ancho / 2 - (modelo.esCorrediza ? 1.8 : 4.5)));
        formulaTexto = modelo.esCorrediza
          ? '(Ancho ÷ 2) - 1.8 cm'
          : `Ancho - ${desc.toFixed(1)} cm`;
        if (!modelo.esCorrediza) {
          medidaCm = round1(Math.max(10, ancho - desc));
        }
      } else if (item.calcRule === 'mosq_v') {
        const desc = round1(d.cercoAlto + 0.6);
        medidaCm = round1(Math.max(10, alto - desc));
        formulaTexto = `Alto - ${desc.toFixed(1)} cm`;
      } else if (item.calcRule === 'riel_mosq') {
        const desc = round1(d.riel);
        medidaCm = round1(Math.max(10, ancho - desc));
        formulaTexto = `Ancho - ${desc.toFixed(1)} cm`;
      }

      const totalMetros = round2((medidaCm * item.cantidad) / 100);
      return {
        id: item.id,
        seccion: item.seccion,
        codigo: item.codigo,
        perfilId: item.perfilId,
        nombre: item.nombre,
        rol: item.rol,
        orientacion: item.orientacion,
        cantidad: item.cantidad,
        cantidadLabel: item.cantidadLabel,
        formulaTexto,
        medidaCm,
        medidaM: round2(medidaCm / 100),
        totalMetros,
        angulo,
      };
    });
  }

  const vidrios: CorteVidrio[] = [];
  if (isSerie4600MonumentalXX) {
    // Cristal Serie 4600 Monumental (2 piezas, corte recto):
    // Alto = A - 17.6 cm, Ancho = (B / 2) - 10.6 cm
    const vh = round1(Math.max(10, alto - 17.6));
    const vw = round1(Math.max(10, ancho / 2 - 10.6));
    vidrios.push({
      tipo: 'vidrio',
      nombre: `Cristal ${modelo.nombre} (${serie.nombre} · XX · Corte recto)`,
      pzas: 2,
      anchoCm: vw,
      altoCm: vh,
      areaM2: round2(((vw * vh) / 10000) * 2),
      espesorLabel: 'Claro 6 mm · Corte recto',
      permitirRotacion: true,
    });
  } else if (modelo.esCorrediza && modelo.id !== 'win-guillotina') {
    const hojasGlassCount = resolvedHojas === 3 ? 3 : 2;
    const vw = round1(Math.max(15, (ancho - (d.zocloTotalAncho + adj)) / hojasGlassCount - 1.2));
    const vh = round1(Math.max(15, alto - (d.cercoAlto + adj) - 9.5));
    vidrios.push({
      tipo: 'vidrio',
      nombre: `Vidrio ${modelo.nombre} (${serie.nombre})`,
      pzas: hojasGlassCount,
      anchoCm: vw,
      altoCm: vh,
      areaM2: round2(((vw * vh) / 10000) * hojasGlassCount),
      espesorLabel: 'Claro 6 mm',
      permitirRotacion: true,
    });
  } else if (modelo.id === 'win-guillotina') {
    const vw = round1(Math.max(15, ancho - (d.hojaFijaAncho + adj) - 2));
    const vh = round1(Math.max(15, (alto - (d.cercoAlto + adj)) / 2 - 5.5));
    vidrios.push({
      tipo: 'vidrio',
      nombre: `Vidrio Guillotina (${serie.nombre})`,
      pzas: 2,
      anchoCm: vw,
      altoCm: vh,
      areaM2: round2(((vw * vh) / 10000) * 2),
      espesorLabel: 'Claro 6 mm',
      permitirRotacion: true,
    });
  } else {
    const vw = round1(
      Math.max(15, (ancho - (d.hojaFijaAncho + adj) - 3.2) / (isSerie1400ProyAbat ? resolvedHojas : 1))
    );
    const vh = round1(Math.max(15, alto - (d.hojaFijaAlto + adj) - 4.2));
    const glassQty = isSerie1400ProyAbat ? resolvedHojas : 1;
    vidrios.push({
      tipo: 'vidrio',
      nombre: `Vidrio ${modelo.nombre} (${serie.nombre})`,
      pzas: glassQty,
      anchoCm: vw,
      altoCm: vh,
      areaM2: round2(((vw * vh) / 10000) * glassQty),
      espesorLabel: 'Claro 6 mm',
      permitirRotacion: true,
    });
  }

  const aperturaForRules =
    modelo.id === 'win-proyeccion'
      ? 'proyeccion'
      : modelo.id === 'win-abatible' || modelo.id === 'door-batiente'
        ? 'abatible'
        : modelo.id === 'win-fija'
          ? 'fija'
          : 'corrediza';

  const { perfiles: perfilesConReglas } = applyCloudDiscountRulesToPerfiles(perfiles, {
    lineaId: serie.id,
    apertura: aperturaForRules,
    tipoTrabajo: modelo.id.startsWith('door-') ? 'puerta' : 'ventana',
    anchoCm: ancho,
    altoCm: alto,
    numHojas: resolvedHojas,
    cantidad: 1,
    rules: input.reglasDescuento,
  });

  const perfilesRecalculados = deduplicateSingleJobSectionRows(
    perfilesConReglas.map((r) => ({
      ...r,
      medidaM: round2(r.medidaCm / 100),
      totalMetros: round2((r.medidaCm * r.cantidad) / 100),
    }))
  );

  const totalAluminioM = calculateTotalAluminioMetros(perfilesRecalculados);
  const tramos610 = Math.max(1, Math.ceil((totalAluminioM * 100) / TRAMO_STD_CM));

  return {
    modelo,
    serie,
    sublinea,
    conMosquitero: input.conMosquitero,
    anchoCm: round1(ancho),
    altoCm: round1(alto),
    hojas: resolvedHojas,
    distribucionHojas: resolvedDistribucionHojas,
    configuracionHojas: effectiveConfigHojas,
    ...(modelo.id === 'door-batiente'
      ? {
          puertaBatienteVariante:
            input.puertaBatienteVariante === 'serie-3' ? 'serie-3' : 'puerta-nacional',
          puertaBatienteMarcoClave:
            input.puertaBatienteVariante === 'serie-3'
              ? '8550'
              : input.puertaBatienteMarcoClave || '8550',
          conIntermedioPuerta: input.conIntermedioPuerta !== false,
          puertaDivisionOrientacion:
            input.puertaDivisionOrientacion === 'vertical' ? 'vertical' : 'horizontal',
        }
      : {}),
    perfiles: perfilesRecalculados,
    vidrios,
    totalAluminioM,
    tramos610,
  };
}

/**
 * Defensive single-job deduplication: guarantees that within a single window/door cut list,
 * no section (`contramarco`, `hoja-fija`, `hoja-movil`, `mosquitero`) ever repeats the same
 * profile + clave + orientation + measure twice (e.g. duplicated Zoclo/Cerco/Traslape in `hoja-fija`).
 */
function deduplicateSingleJobSectionRows(
  rows: ModulacionPerfilCorteRow[]
): ModulacionPerfilCorteRow[] {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const out: ModulacionPerfilCorteRow[] = [];
  for (const row of rows) {
    if (seenIds.has(row.id)) continue;
    const codeKey = String(row.codigo || '').trim().toUpperCase();
    const key = `${row.seccion}::${row.perfilId}::${codeKey}::${row.orientacion}::${round2(row.medidaCm)}::${row.angulo}::${row.color || ''}`;
    if (seenKeys.has(key)) continue;
    seenIds.add(row.id);
    seenKeys.add(key);
    out.push(row);
  }
  return out;
}

/**
 * Consolidates cut rows inside each section (`contramarco`, `hoja-fija`, `hoja-movil`, `mosquitero`)
 * so identical cuts (same section, line, profile, clave, orientation, measure, angle, and color) are NEVER
 * shown as duplicate rows (e.g. Zoclo/Cerco/Traslape repeated twice inside `Hoja Fija`).
 * Exact duplicate row IDs are ignored without double-counting; distinct jobs with identical cut
 * dimensions merge cleanly by summing `cantidad` and `totalMetros`.
 */
export function consolidateSectionCutRows(
  rows: ModulacionPerfilCorteRow[]
): ModulacionPerfilCorteRow[] {
  const seenExactIds = new Set<string>();
  const mergedByKey = new Map<string, ModulacionPerfilCorteRow>();
  const order: string[] = [];

  for (const row of rows) {
    if (seenExactIds.has(row.id)) continue;
    seenExactIds.add(row.id);

    const codeKey = String(row.codigo || '').trim().toUpperCase();
    const key = `${row.seccion}::${row.linea || ''}::${row.perfilId}::${codeKey}::${row.orientacion}::${round2(row.medidaCm)}::${row.angulo}::${row.color || ''}`;
    const existing = mergedByKey.get(key);
    if (!existing) {
      order.push(key);
      mergedByKey.set(key, { ...row });
      continue;
    }

    const nextQty = existing.cantidad + row.cantidad;
    const nextTotalMetros = round2((existing.medidaCm * nextQty) / 100);
    const orientPlural =
      existing.orientacion === 'horizontal'
        ? nextQty === 1
          ? 'horizontal'
          : 'horizontales'
        : nextQty === 1
          ? 'vertical'
          : 'verticales';
    const cleanBaseName = existing.nombre.split(' · #')[0].trim();

    mergedByKey.set(key, {
      ...existing,
      nombre: cleanBaseName || existing.nombre,
      cantidad: nextQty,
      cantidadLabel: `x${nextQty} ${orientPlural}`,
      totalMetros: nextTotalMetros,
    });
  }

  return order
    .map((k) => mergedByKey.get(k))
    .filter((r): r is ModulacionPerfilCorteRow => Boolean(r));
}

export interface BarraCortePieza1D {
  nombre: string;
  seccion: ModulacionSeccionId;
  medidaCm: number;
}

export interface BarraPlan1D {
  id: string;
  origen: 'tramo-610' | 'sobrante-inventario';
  sobranteOrigenId?: string;
  etiquetaOrigen: string;
  marca?: string;
  largoTotalCm: number;
  largoUtilCm: number;
  despunteCm: number;
  cortes: BarraCortePieza1D[];
  usadoCm: number;
  desperdicioDiscoCm: number;
  sobranteCm: number;
  esMerma: boolean;
  aprovechamientoPct: number;
  totalCortes: number;
}

export interface GrupoPerfilOptimizacion1D {
  perfilId: PerfilCatalogoId;
  perfilNombre: string;
  codigo: string;
  linea?: LineaId;
  color?: ColorId;
  barras: BarraPlan1D[];
  tramos610Requeridos: number;
  sobrantesUsados: number;
  metrosCortes: number;
  sobranteTotalCm: number;
  mermaTotalCm: number;
  mermaRealPct: number;
  aprovechamientoPct: number;
}

export interface SobranteGeneradoGuardable {
  perfilId: PerfilCatalogoId;
  perfilNombre: string;
  linea?: LineaId;
  color?: ColorId;
  largoCm: number;
  largoM: number;
  cantidad: number;
}

export interface OptimizacionTramos1DResult {
  grupos: GrupoPerfilOptimizacion1D[];
  tramos610Totales: number;
  sobrantesInventarioUsados: number;
  metrosCortesTotales: number;
  sobranteTotalCm: number;
  mermaTotalCm: number;
  mermaRealPct: number;
  aprovechamientoGlobalPct: number;
  largoBarraCm: number;
  largoUtilCm: number;
  despunteTotalCm: number;
  kerfCm: number;
  minSobranteGuardableCm: number;
  sobrantesGeneradosGuardables: SobranteGeneradoGuardable[];
}

function normalizeColorCompat(raw?: string): ColorId | undefined {
  if (!raw) return undefined;
  const clean = String(raw).trim().toLowerCase();
  if (!clean) return undefined;
  return clean as ColorId;
}

export function optimizarTramos1D(input: {
  perfiles: ModulacionPerfilCorteRow[];
  sobrantesInventario?: SobranteItem[];
  lineaCompatible?: LineaId;
  colorCompatible?: ColorId;
  largoBarraCm?: number;
  despuntePorExtremoCm?: number;
  kerfCm?: number;
  minSobranteGuardableCm?: number;
}): OptimizacionTramos1DResult {
  const largoBarraCm = Math.max(200, Number(input.largoBarraCm ?? TRAMO_STD_CM));
  const despunteExtremo = Math.max(0, Number(input.despuntePorExtremoCm ?? 0));
  const despunteTotalCm = round2(despunteExtremo * 2);
  const largoUtilBarraCm = round2(Math.max(100, largoBarraCm - despunteTotalCm));
  const kerf = Math.max(0, Number(input.kerfCm ?? 0.35));
  const minSaveCm = Math.max(10, Number(input.minSobranteGuardableCm ?? 45));
  const invSobrantes = input.sobrantesInventario || [];
  const defaultColor = normalizeColorCompat(input.colorCompatible);
  const defaultLinea = input.lineaCompatible ? normalizeLineaId(input.lineaCompatible) : undefined;

  const byPerfil = new Map<
    string,
    {
      perfilId: PerfilCatalogoId;
      linea?: LineaId;
      color?: ColorId;
      codigo: string;
      piezas: BarraCortePieza1D[];
    }
  >();

  for (const row of input.perfiles) {
    const rowColor = normalizeColorCompat(row.color) ?? defaultColor;
    const rowLinea = row.linea ? normalizeLineaId(row.linea) : defaultLinea;
    const cleanRowCode = String(row.codigo || '').trim();
    const normCodeKey = cleanRowCode.toUpperCase();
    const groupKey = [rowLinea || '', row.perfilId, normCodeKey, rowColor || '']
      .filter(Boolean)
      .join('__');
    if (!byPerfil.has(groupKey)) {
      byPerfil.set(groupKey, {
        perfilId: row.perfilId,
        linea: rowLinea,
        color: rowColor,
        codigo: cleanRowCode || PROFILE_CODES[row.perfilId] || row.perfilId.toUpperCase(),
        piezas: [],
      });
    }
    const bucket = byPerfil.get(groupKey)!;
    const exactMedidaCm = round2(Math.max(1, Number(row.medidaCm) || 0));
    for (let i = 0; i < Math.max(1, row.cantidad); i++) {
      bucket.piezas.push({
        nombre: row.nombre,
        seccion: row.seccion,
        medidaCm: exactMedidaCm,
      });
    }
  }

  const grupos: GrupoPerfilOptimizacion1D[] = [];
  const offcutAggregator = new Map<string, SobranteGeneradoGuardable>();

  for (const [groupKey, data] of byPerfil.entries()) {
    const perfilId = data.perfilId;
    const targetLinea = data.linea;
    const targetColor = data.color;
    const rawPerfilNombre =
      CATALOGO_PERFILES.find((p) => p.id === perfilId)?.nombre || perfilId;
    const cleanGroupCode = String(data.codigo || '').trim();
    const perfilNombre =
      perfilId === 'jamba' && /^\d{4,6}$/.test(cleanGroupCode)
        ? rawPerfilNombre.replace(/\(\s*7825\s*\)/, `(${cleanGroupCode})`)
        : rawPerfilNombre;
    const piezasOrdenadas = [...data.piezas].sort((a, b) => b.medidaCm - a.medidaCm);

    const sobrantesPool: Array<{
      id: string;
      largoCm: number;
      marca?: string;
      linea: LineaId;
      color?: ColorId;
    }> = [];
    for (const s of invSobrantes) {
      if (s.perfilId !== perfilId) continue;
      if (targetLinea && normalizeLineaId(s.linea) !== targetLinea) continue;
      if (targetColor) {
        const sobColor = normalizeColorCompat(s.color);
        if (!sobColor || sobColor !== targetColor) continue;
      }
      const cm = round2((Number(s.largoM) || 0) * 100);
      if (cm <= 0) continue;
      const qty = Math.max(1, Math.round(Number(s.cantidad) || 1));
      for (let q = 0; q < qty; q++) {
        sobrantesPool.push({
          id: s.id,
          largoCm: cm,
          marca: s.marca,
          linea: s.linea,
          color: s.color,
        });
      }
    }
    sobrantesPool.sort((a, b) => a.largoCm - b.largoCm);

    const barrasAbiertas: Array<{
      id: string;
      origen: 'tramo-610' | 'sobrante-inventario';
      sobranteOrigenId?: string;
      etiquetaOrigen: string;
      marca?: string;
      largoTotalCm: number;
      largoUtilCm: number;
      despunteCm: number;
      restanteCm: number;
      cortes: BarraCortePieza1D[];
      discoCm: number;
    }> = [];
    let tramoCounter = 0;
    let sobCounter = 0;

    for (const pieza of piezasOrdenadas) {
      let bestOpenIdx = -1;
      let bestRemaining = Infinity;
      for (let idx = 0; idx < barrasAbiertas.length; idx++) {
        const b = barrasAbiertas[idx];
        const needed = pieza.medidaCm + kerf;
        if (needed <= b.restanteCm + 0.001) {
          const rem = b.restanteCm - needed;
          if (rem < bestRemaining) {
            bestRemaining = rem;
            bestOpenIdx = idx;
          }
        }
      }
      if (bestOpenIdx >= 0) {
        const b = barrasAbiertas[bestOpenIdx];
        b.cortes.push(pieza);
        b.discoCm = round2(b.discoCm + kerf);
        b.restanteCm = round2(Math.max(0, b.restanteCm - (pieza.medidaCm + kerf)));
        continue;
      }

      const sobIdx = sobrantesPool.findIndex((s) => s.largoCm >= pieza.medidaCm);
      if (sobIdx >= 0) {
        const sob = sobrantesPool.splice(sobIdx, 1)[0];
        sobCounter += 1;
        const kerfFirst = Math.min(kerf, Math.max(0, round2(sob.largoCm - pieza.medidaCm)));
        barrasAbiertas.push({
          id: `sob-use-${perfilId}-${sobCounter}`,
          origen: 'sobrante-inventario',
          sobranteOrigenId: sob.id,
          etiquetaOrigen: `Sobrante taller #${sobCounter} (${(sob.largoCm / 100).toFixed(2)} m)`,
          marca: sob.marca,
          largoTotalCm: sob.largoCm,
          largoUtilCm: sob.largoCm,
          despunteCm: 0,
          restanteCm: round2(Math.max(0, sob.largoCm - pieza.medidaCm - kerfFirst)),
          cortes: [pieza],
          discoCm: kerfFirst,
        });
        continue;
      }

      tramoCounter += 1;
      const utilLen = Math.max(largoUtilBarraCm, round2(pieza.medidaCm + kerf));
      const totalLen = Math.max(largoBarraCm, round2(utilLen + despunteTotalCm));
      const kerfFirst = Math.min(kerf, Math.max(0, round2(utilLen - pieza.medidaCm)));
      barrasAbiertas.push({
        id: `tramo-${groupKey}-${tramoCounter}`,
        origen: 'tramo-610',
        etiquetaOrigen: `Tramo ${(totalLen / 100).toFixed(2)} m #${tramoCounter}`,
        largoTotalCm: totalLen,
        largoUtilCm: utilLen,
        despunteCm: round2(Math.max(0, totalLen - utilLen)),
        restanteCm: round2(Math.max(0, utilLen - pieza.medidaCm - kerfFirst)),
        cortes: [pieza],
        discoCm: kerfFirst,
      });
    }

    const barrasPlan: BarraPlan1D[] = barrasAbiertas.map((b) => {
      const usadoExactoCm = round2(b.cortes.reduce((acc, c) => acc + c.medidaCm, 0));
      const discoExactoCm = round2(b.discoCm);
      const sobranteExactoCm = round2(
        Math.max(0, b.largoUtilCm - usadoExactoCm - discoExactoCm)
      );
      const usadoCm = round1(usadoExactoCm);
      const sobranteCm = round1(sobranteExactoCm);
      const esMerma = sobranteCm > 0 && sobranteCm < minSaveCm;
      const pct = b.largoUtilCm > 0 ? round1((usadoExactoCm / b.largoUtilCm) * 100) : 0;

      if (b.origen === 'tramo-610' && sobranteCm >= minSaveCm && sobranteCm < b.largoUtilCm) {
        const key = `${groupKey}__${sobranteCm}`;
        const existing = offcutAggregator.get(key);
        if (existing) {
          existing.cantidad += 1;
        } else {
          offcutAggregator.set(key, {
            perfilId,
            perfilNombre,
            linea: targetLinea,
            color: targetColor,
            largoCm: sobranteCm,
            largoM: round2(sobranteCm / 100),
            cantidad: 1,
          });
        }
      }

      return {
        id: b.id,
        origen: b.origen,
        sobranteOrigenId: b.sobranteOrigenId,
        etiquetaOrigen: b.etiquetaOrigen,
        marca: b.marca,
        largoTotalCm: b.largoTotalCm,
        largoUtilCm: b.largoUtilCm,
        despunteCm: b.despunteCm,
        cortes: b.cortes,
        usadoCm,
        desperdicioDiscoCm: discoExactoCm,
        sobranteCm,
        esMerma,
        aprovechamientoPct: pct,
        totalCortes: b.cortes.length,
      };
    });

    const tramos610Requeridos = barrasPlan.filter((b) => b.origen === 'tramo-610').length;
    const sobrantesUsados = barrasPlan.filter((b) => b.origen === 'sobrante-inventario').length;
    const totalCapacidadCm = barrasPlan.reduce((a, b) => a + b.largoUtilCm, 0);
    const totalUsadoExactoCm = barrasAbiertas.reduce(
      (a, b) => a + b.cortes.reduce((ca, c) => ca + c.medidaCm, 0),
      0
    );
    const sobranteTotalCm = round1(barrasPlan.reduce((a, b) => a + b.sobranteCm, 0));
    const mermaTotalCm = round1(
      barrasPlan.reduce((a, b) => a + (b.esMerma ? b.sobranteCm : 0), 0)
    );
    const mermaRealPct =
      totalCapacidadCm > 0 ? round1((mermaTotalCm / totalCapacidadCm) * 100) : 0;

    grupos.push({
      perfilId,
      perfilNombre,
      codigo: data.codigo,
      linea: targetLinea,
      color: targetColor,
      barras: barrasPlan,
      tramos610Requeridos,
      sobrantesUsados,
      metrosCortes: round2(totalUsadoExactoCm / 100),
      sobranteTotalCm,
      mermaTotalCm,
      mermaRealPct,
      aprovechamientoPct:
        totalCapacidadCm > 0 ? round1((totalUsadoExactoCm / totalCapacidadCm) * 100) : 0,
    });
  }

  const tramos610Totales = grupos.reduce((a, g) => a + g.tramos610Requeridos, 0);
  const sobrantesInventarioUsados = grupos.reduce((a, g) => a + g.sobrantesUsados, 0);
  const totalUsadoGlobalExactoCm = grupos.reduce(
    (a, g) =>
      a +
      g.barras.reduce(
        (ba, b) => ba + b.cortes.reduce((ca, c) => ca + c.medidaCm, 0),
        0
      ),
    0
  );
  const metrosCortesTotales = round2(totalUsadoGlobalExactoCm / 100);
  const sobranteTotalCm = round1(grupos.reduce((a, g) => a + g.sobranteTotalCm, 0));
  const mermaTotalCm = round1(grupos.reduce((a, g) => a + g.mermaTotalCm, 0));
  const capacidadGlobalCm = grupos.reduce(
    (a, g) => a + g.barras.reduce((ba, b) => ba + b.largoUtilCm, 0),
    0
  );
  const aprovechamientoGlobalPct =
    capacidadGlobalCm > 0
      ? round1((totalUsadoGlobalExactoCm / capacidadGlobalCm) * 100)
      : 0;

  return {
    grupos,
    tramos610Totales,
    sobrantesInventarioUsados,
    metrosCortesTotales,
    sobranteTotalCm,
    mermaTotalCm,
    mermaRealPct:
      capacidadGlobalCm > 0 ? round1((mermaTotalCm / capacidadGlobalCm) * 100) : 0,
    aprovechamientoGlobalPct,
    largoBarraCm,
    largoUtilCm: largoUtilBarraCm,
    despunteTotalCm,
    kerfCm: kerf,
    minSobranteGuardableCm: minSaveCm,
    sobrantesGeneradosGuardables: Array.from(offcutAggregator.values()),
  };
}

export function optimizarPartidasTramos1D(
  partidas: PartidaObra[],
  sobrantesInventario: SobranteItem[] = [],
  optConfig?: Partial<OptimizadorConfig>
): OptimizacionTramos1DResult {
  const cfg = resolveOptimizadorConfig(optConfig);
  const filas: ModulacionPerfilCorteRow[] = [];

  for (const p of partidas || []) {
    const cfgLabel = getConfiguracionHojasLabel(p);
    const partidaTitle = [p.etiqueta || p.area || 'Partida', cfgLabel].filter(Boolean).join(' · ');
    (p.despiece?.perfiles || []).forEach((c, idx) => {
      const pzasTotal = Math.max(1, Math.round(Number(c.pzas) || 1));
      const medidaCm = round2(Math.max(5, Number(c.medidaCm) || 0));
      const isCabezalHoja = c.perfilId === 'cabezal' && /hoja|7836/i.test(c.nombre || '');
      const parenCodeMatch = String(c.nombre || '').match(/\(([A-Za-z0-9-]{3,12})\)/);
      const resolvedCodigo =
        String(c.codigo || '').trim() ||
        parenCodeMatch?.[1] ||
        PROFILE_CODES[c.perfilId] ||
        c.perfilId.toUpperCase();
      filas.push({
        id: `${p.id}__${c.perfilId}__${idx}`,
        seccion:
          (c.perfilId === 'cabezal' && !isCabezalHoja) ||
          c.perfilId === 'jamba' ||
          c.perfilId === 'riel' ||
          c.perfilId === 'batiente' ||
          c.perfilId === 'alumer_8550' ||
          c.perfilId === 'alumer_8570' ||
          c.perfilId === 'alumer_5844' ||
          c.perfilId === 'alumer_7828' ||
          c.perfilId === 's4600_marco_4601'
            ? 'contramarco'
            : c.perfilId === 'mosq_marco' || c.perfilId === 'riel_mosq'
              ? 'mosquitero'
              : 'hoja-movil',
        codigo: resolvedCodigo,
        perfilId: c.perfilId,
        nombre: `${c.nombre} · ${partidaTitle}`,
        rol: c.funcion || '',
        orientacion: 'horizontal',
        cantidad: pzasTotal,
        cantidadLabel: `x${pzasTotal}`,
        formulaTexto: c.funcion || '',
        medidaCm,
        medidaM: round2(medidaCm / 100),
        totalMetros: round2((medidaCm * pzasTotal) / 100),
        angulo: c.angulo || '90°',
        linea: normalizeLineaId(p.linea),
        color: normalizeColorId(p.color),
      });
    });
  }

  return optimizarTramos1D({
    perfiles: filas,
    sobrantesInventario,
    largoBarraCm: cfg.largoBarraCm,
    despuntePorExtremoCm: cfg.despuntePorExtremoCm,
    kerfCm: cfg.kerfCm,
    minSobranteGuardableCm: cfg.umbralSobranteUsableCm,
  });
}

export function buildPartidaFromModulacion(
  calc: ModulacionCalculoResult,
  tarifasBase: Partial<Record<LineaId, number>> = {},
  options?: {
    id?: string;
    cantidad?: number;
    color?: ColorId;
    vidrio?: VidrioId;
    relleno?: PanelRellenoSelection;
    area?: string;
    notas?: string;
    modoPrecio?: 'm2' | 'perfiles';
    utilidadManoObraPct?: number;
    inventarioPreciosUnitarios?: Record<string, number>;
    herrajesPrecios?: Record<string, number>;
    descDistribuidorPct?: number;
    precioListaTramo?: number;
    sentidoPuerta?: 'izq' | 'der';
    rellenoPreciosM2?: Record<string, number>;
    ajustesColorPerfilPct?: Partial<Record<ColorPerfilAjusteId, number>>;
  }
): PartidaObra {
  const qty = Math.max(1, Math.round(Number(options?.cantidad) || 1));
  const lineaId =
    calc.modelo.categoria === 'puertas'
      ? calc.serie.mappedLineaPuerta
      : calc.serie.mappedLineaVentana;
  const cfg = LINEAS_CONFIG[lineaId];
  const areaM2 = Math.max(0.5, (calc.anchoCm / 100) * (calc.altoCm / 100));
  const rate = tarifasBase[lineaId] ?? cfg.tarifaBaseDefault;

  const aperturaMap: Record<ModulacionModeloId, AperturaVentanaId> = {
    'win-corrediza': 'corrediza',
    'win-proyeccion': 'proyeccion',
    'win-abatible': 'abatible',
    'win-fija': 'fija',
    'win-sifon': 'banderola',
    'win-guillotina': 'guillotina',
    'door-corrediza': 'corrediza',
    'door-batiente': 'abatible',
  };

  const perfilesDespiece: CortePerfil[] = calc.perfiles.map((p) => {
    const scaledPzas = p.cantidad * qty;
    return {
      perfilId: p.perfilId,
      codigo: p.codigo,
      nombre: p.nombre,
      funcion:
        qty > 1
          ? `x${scaledPzas} (${p.cantidad} × ${qty} pzas · ${p.formulaTexto})`
          : `${p.cantidadLabel} (${p.formulaTexto})`,
      pzas: scaledPzas,
      angulo: p.angulo,
      medidaCm: p.medidaCm,
    };
  });

  const vidriosDespiece: CorteVidrio[] = calc.vidrios.map((v) => {
    const pzas = Math.max(1, v.pzas * qty);
    return {
      ...v,
      pzas,
      areaM2: round2(((v.anchoCm * v.altoCm) / 10000) * pzas),
    };
  });

  const totalAluminioM = calculateTotalAluminioMetros(
    perfilesDespiece.map((p) => ({ medidaCm: p.medidaCm, cantidad: p.pzas }))
  );
  const tramos610 = Math.max(1, Math.ceil((totalAluminioM * 100) / TRAMO_STD_CM));

  const despieceObj = {
    perfiles: perfilesDespiece,
    vidrios: vidriosDespiece,
    herrajes: [],
    totalAluminioM,
    tramos610,
    escuadrasCount: (calc.serie.id.startsWith('serie-') ? 4 : 0) * qty,
    telaMosquiteraM2: calc.conMosquitero ? round2(areaM2 * 0.55 * qty) : 0,
    colaDeRataM: calc.conMosquitero ? round2((((calc.anchoCm + calc.altoCm) * 2) / 100) * qty) : 0,
    carretillasMosq: calc.conMosquitero && calc.modelo.esCorrediza ? 2 * qty : 0,
  };

  const useRealProfilesMode = options?.modoPrecio === 'perfiles';
  const cotReal = useRealProfilesMode
    ? calcularCotizacion({
        linea: lineaId,
        anchoCm: calc.anchoCm,
        altoCm: calc.altoCm,
        color: options?.color || 'natural',
        vidrio: options?.vidrio || 'claro6',
        relleno: options?.relleno,
        rellenoPreciosM2: options?.rellenoPreciosM2,
        ajustesColorPerfilPct: options?.ajustesColorPerfilPct,
        modoPrecio: 'perfiles',
        precioInput: rate,
        cantidad: qty,
        cobrarMinM2: false,
        incluirIva: false,
        extraPct: 0,
        descDistribuidorPct: options?.descDistribuidorPct ?? 25,
        precioListaTramo: options?.precioListaTramo ?? 920,
        despiece: despieceObj,
        apertura: aperturaMap[calc.modelo.id],
        utilidadManoObraPct: options?.utilidadManoObraPct,
        herrajesPrecios: options?.herrajesPrecios,
        inventarioPreciosUnitarios: options?.inventarioPreciosUnitarios,
      })
    : null;

  const totalLinea = cotReal ? cotReal.totalFinal : round2(areaM2 * rate * qty);
  const hojasFinal = calc.hojas ?? (calc.modelo.esCorrediza ? 2 : 1);

  return {
    id: options?.id || `p-mod-${Date.now()}`,
    categoria: calc.modelo.categoria,
    linea: lineaId,
    area: options?.area?.trim() || 'Modulación y Cortes',
    etiqueta: `${calc.modelo.categoria === 'puertas' ? 'Puerta' : 'Ventana'} ${calc.modelo.nombre}${calc.distribucionHojas ? ` (${calc.distribucionHojas})` : ''} · ${calc.serie.nombre} · ${calc.sublinea.nombre}${calc.conMosquitero ? ' (Con mosquitero)' : ''}`,
    anchoCm: calc.anchoCm,
    altoCm: calc.altoCm,
    color: options?.color || 'natural',
    vidrio: options?.vidrio || 'claro6',
    ...(options?.relleno ? { relleno: options.relleno } : {}),
    hojas: hojasFinal,
    ...(calc.modelo.esCorrediza && calc.configuracionHojas
      ? {
          configuracionHojas: calc.configuracionHojas,
          dobleCorrediza: calc.configuracionHojas === 'dos-corredizas',
        }
      : {}),
    apertura: aperturaMap[calc.modelo.id],
    sentidoPuerta: options?.sentidoPuerta || 'izq',
    puertaIntermedio:
      calc.modelo.id === 'door-batiente'
        ? calc.conIntermedioPuerta !== false
        : calc.modelo.categoria === 'puertas',
    puertaEconomica: calc.sublinea.id === 'economica-hermetica',
    ...(calc.modelo.id === 'door-batiente'
      ? {
          puertaBatienteVariante: calc.puertaBatienteVariante || 'puerta-nacional',
          puertaBatienteMarcoClave:
            calc.puertaBatienteVariante === 'serie-3'
              ? '8550'
              : calc.puertaBatienteMarcoClave || '8550',
          puertaDivisionOrientacion: calc.puertaDivisionOrientacion || 'horizontal',
        }
      : {}),
    invertido: false,
    cantidad: qty,
    modoPrecio: useRealProfilesMode ? 'perfiles' : 'm2',
    precioInput: useRealProfilesMode ? round2(totalLinea / qty) : rate,
    cobrarMinM2: false,
    extraPct: 0,
    totalLinea,
    ...(options?.notas ? { notas: options.notas } : {}),
    despiece: despieceObj,
  };
}

/**
 * Genera el arreglo completo de partidas para la Hoja de Cotización a partir de la selección
 * actual en Modulación: si hay múltiples trabajos seleccionados del levantamiento, genera
 * una partida completa por cada trabajo respetando su serie, clave de perfil, color y cantidad;
 * si es un cálculo individual, devuelve la partida única.
 */
export function buildPartidasFromModulacionSelection(params: {
  calculoPrincipal: ModulacionCalculoResult;
  multiJobResult?: ModulacionMultiJobAggregateResult | null;
  tarifasBase?: Partial<Record<LineaId, number>>;
  colorFallback?: ColorId;
  vidrioFallback?: VidrioId;
  resolveJobVidrio?: (job: ModulacionMultiJobInput) => VidrioId;
  relleno?: PanelRellenoSelection;
  area?: string;
  notas?: string;
  modoPrecio?: 'm2' | 'perfiles';
  utilidadManoObraPct?: number;
  inventarioPreciosUnitarios?: Record<string, number>;
  herrajesPrecios?: Record<string, number>;
  descDistribuidorPct?: number;
  precioListaTramo?: number;
  sentidoPuerta?: 'izq' | 'der';
  rellenoPreciosM2?: Record<string, number>;
  ajustesColorPerfilPct?: Partial<Record<ColorPerfilAjusteId, number>>;
  timestampBase?: number;
}): PartidaObra[] {
  const ts = params.timestampBase ?? Date.now();
  const tarifas = params.tarifasBase || {};
  const baseOpts = {
    modoPrecio: params.modoPrecio ?? ('perfiles' as const),
    utilidadManoObraPct: params.utilidadManoObraPct,
    inventarioPreciosUnitarios: params.inventarioPreciosUnitarios,
    herrajesPrecios: params.herrajesPrecios,
    descDistribuidorPct: params.descDistribuidorPct,
    precioListaTramo: params.precioListaTramo,
    sentidoPuerta: params.sentidoPuerta,
    rellenoPreciosM2: params.rellenoPreciosM2,
    ajustesColorPerfilPct: params.ajustesColorPerfilPct,
  };

  if (params.multiJobResult && params.multiJobResult.items.length > 0) {
    return params.multiJobResult.items.map((item, idx) => {
      const jobVidrio = params.resolveJobVidrio
        ? params.resolveJobVidrio(item.job)
        : params.vidrioFallback || 'claro6';
      return buildPartidaFromModulacion(item.calculo, tarifas, {
        ...baseOpts,
        id: `p-mod-${ts}-${idx + 1}`,
        cantidad: item.job.cantidad,
        color: item.job.color || params.colorFallback || 'natural',
        vidrio: jobVidrio,
        relleno: idx === 0 ? params.relleno : undefined,
        area: item.job.etiqueta || params.area || `Trabajo #${idx + 1}`,
        notas: params.notas,
      });
    });
  }

  return [
    buildPartidaFromModulacion(params.calculoPrincipal, tarifas, {
      ...baseOpts,
      id: `p-mod-${ts}`,
      cantidad: 1,
      color: params.colorFallback || 'natural',
      vidrio: params.vidrioFallback || 'claro6',
      relleno: params.relleno,
      area: params.area,
      notas: params.notas,
    }),
  ];
}

export interface ModulacionMultiJobInput {
  id: string;
  etiqueta: string;
  modeloId: ModulacionModeloId;
  conMosquitero: boolean;
  serieId: ModulacionSerieId;
  sublineaId: ModulacionSublineaId;
  anchoCm: number;
  altoCm: number;
  cantidad: number;
  color?: ColorId;
  vidrioLabel?: string;
  sinVidrio?: boolean;
  hojas?: number;
  distribucionHojas?: string;
  configuracionHojas?: ConfiguracionHojasCorrediza;
  brandId?: string | null;
}

export interface ModulacionMultiJobItemResult {
  job: ModulacionMultiJobInput;
  calculo: ModulacionCalculoResult;
  perfilesEscalados: ModulacionPerfilCorteRow[];
  vidriosEscalados: CorteVidrio[];
  totalAluminioM: number;
}

export interface ModulacionMultiJobAggregateResult {
  items: ModulacionMultiJobItemResult[];
  perfilesConsolidados: ModulacionPerfilCorteRow[];
  vidriosConsolidados: CorteVidrio[];
  totalTrabajos: number;
  totalPiezas: number;
  totalAluminioM: number;
  tramos610Estimados: number;
}

export function aggregateModulacionJobs(
  jobs: ModulacionMultiJobInput[],
  ajusteDescuentos?: Partial<AjusteDescuentosConfig>,
  brandId?: string | null
): ModulacionMultiJobAggregateResult {
  const rawJobs = Array.isArray(jobs) ? jobs : [];
  const seenJobIds = new Set<string>();
  const safeJobs = rawJobs.filter((j) => {
    if (!j || !j.id) return false;
    if (seenJobIds.has(j.id)) return false;
    seenJobIds.add(j.id);
    return true;
  });
  const items: ModulacionMultiJobItemResult[] = [];
  const perfilesConsolidados: ModulacionPerfilCorteRow[] = [];
  const vidriosConsolidados: CorteVidrio[] = [];
  let totalPiezas = 0;
  let totalAluminioM = 0;

  for (const job of safeJobs) {
    const qty = Math.max(1, Math.round(Number(job.cantidad) || 1));
    const calculo = calcularModulacionCortes({
      modeloId: job.modeloId,
      conMosquitero: job.conMosquitero,
      serieId: job.serieId,
      sublineaId: job.sublineaId,
      anchoCm: job.anchoCm,
      altoCm: job.altoCm,
      ajusteDescuentos,
      brandId: job.brandId ?? brandId,
      ...(typeof job.hojas === 'number' && job.hojas >= 1 ? { hojas: job.hojas } : {}),
      ...(job.distribucionHojas ? { distribucionHojas: job.distribucionHojas } : {}),
      ...(job.configuracionHojas ? { configuracionHojas: job.configuracionHojas } : {}),
    });

    const jobLinea: LineaId =
      calculo.modelo.categoria === 'puertas'
        ? calculo.serie.mappedLineaPuerta
        : calculo.serie.mappedLineaVentana;

    const perfilesEscalados = calculo.perfiles.map((row) => {
      const scaledQty = row.cantidad * qty;
      return {
        ...row,
        id: `${job.id}__${row.id}`,
        nombre: safeJobs.length > 1 ? `${row.nombre} · ${job.etiqueta}` : row.nombre,
        cantidad: scaledQty,
        cantidadLabel:
          qty > 1 ? `x${scaledQty} (${row.cantidad} × ${qty} pzas)` : row.cantidadLabel,
        totalMetros: round2((row.medidaCm * scaledQty) / 100),
        linea: jobLinea,
        color: job.color,
      };
    });

    const vidriosEscalados: CorteVidrio[] = job.sinVidrio
      ? []
      : calculo.vidrios.map((v) => {
          const pzas = Math.max(1, v.pzas * qty);
          return {
            ...v,
            nombre: job.etiqueta || v.nombre,
            pzas,
            areaM2: round2(((v.anchoCm * v.altoCm) / 10000) * pzas),
            espesorLabel: job.vidrioLabel || v.espesorLabel || 'Claro 6 mm',
          };
        });

    const jobAluminioM = calculateTotalAluminioMetros(perfilesEscalados);
    totalPiezas += qty;

    items.push({
      job,
      calculo,
      perfilesEscalados,
      vidriosEscalados,
      totalAluminioM: jobAluminioM,
    });
    perfilesConsolidados.push(...perfilesEscalados);
    vidriosConsolidados.push(...vidriosEscalados);
  }

  totalAluminioM = calculateTotalAluminioMetros(perfilesConsolidados);

  return {
    items,
    perfilesConsolidados,
    vidriosConsolidados,
    totalTrabajos: items.length,
    totalPiezas,
    totalAluminioM,
    tramos610Estimados:
      totalAluminioM > 0 ? Math.max(1, Math.ceil((totalAluminioM * 100) / TRAMO_STD_CM)) : 0,
  };
}

export interface HojaProfileWasteGroup {
  key: string;
  linea: LineaId;
  lineaNombre: string;
  perfilId: PerfilCatalogoId;
  perfilNombre: string;
  color: ColorId;
  colorLabel: string;
  totalCortes: number;
  metrosCortes: number;
  tramosEstimadosLineal: number;
  tramosOpt1D: number;
  tramosEnInventario: number;
  tramosCubiertosInventario: number;
  tramosPorComprar: number;
  aprovechamientoPct: number;
  desperdicioTotalCm: number;
  mermaIrrecuperableCm: number;
  mermaIrrecuperablePct: number;
  sobranteReutilizableCm: number;
  isHighWaste: boolean;
  altColorStock: Array<{ color: ColorId; colorLabel: string; tramos: number }>;
}

export interface HojaWasteSuggestion {
  id: string;
  tipo: 'ahorro' | 'alerta' | 'info';
  titulo: string;
  detalle: string;
  ahorroPotencialTramos?: number;
}

export interface HojaProfileWasteAnalysis {
  grupos: HojaProfileWasteGroup[];
  totalTramosOpt1D: number;
  totalTramosLineal: number;
  tramosCubiertosInventario: number;
  tramosPorComprar: number;
  coberturaInventarioPct: number;
  aprovechamientoGlobalPct: number;
  desperdicioTotalM: number;
  mermaIrrecuperableM: number;
  mermaIrrecuperablePct: number;
  perfilesAltoDesperdicio: HojaProfileWasteGroup[];
  puedeOptimizarse: boolean;
  sugerencias: HojaWasteSuggestion[];
}

export function analyzeHojaProfileWasteVsInventory(
  partidas: PartidaObra[],
  inventario: Record<string, number>,
  comprometidos: Record<string, number> = {},
  optConfig?: Partial<OptimizadorConfig>
): HojaProfileWasteAnalysis {
  const safePartidas = Array.isArray(partidas) ? partidas : [];
  if (safePartidas.length === 0) {
    return {
      grupos: [],
      totalTramosOpt1D: 0,
      totalTramosLineal: 0,
      tramosCubiertosInventario: 0,
      tramosPorComprar: 0,
      coberturaInventarioPct: 0,
      aprovechamientoGlobalPct: 0,
      desperdicioTotalM: 0,
      mermaIrrecuperableM: 0,
      mermaIrrecuperablePct: 0,
      perfilesAltoDesperdicio: [],
      puedeOptimizarse: false,
      sugerencias: [],
    };
  }

  const cfg = resolveOptimizadorConfig(optConfig);
  const groupedCuts = new Map<
    string,
    {
      linea: LineaId;
      perfilId: PerfilCatalogoId;
      perfilNombre: string;
      color: ColorId;
      filas: ModulacionPerfilCorteRow[];
      totalCm: number;
      totalCortes: number;
    }
  >();

  for (const p of safePartidas) {
    const cuts = p?.despiece?.perfiles;
    if (!Array.isArray(cuts) || cuts.length === 0) continue;
    const normLinea = normalizeLineaId(p.linea);
    const normColor = normalizeColorId(p.color);
    cuts.forEach((c, idx) => {
      const pzasTotal = Math.max(1, Math.round(Number(c.pzas) || 1));
      const medidaCm = round1(Math.max(5, Number(c.medidaCm) || 0));
      const parenCodeMatch = String(c.nombre || '').match(/\(([A-Za-z0-9-]{3,12})\)/);
      const extractedCodigo =
        String(c.codigo || '').trim() ||
        parenCodeMatch?.[1] ||
        PROFILE_CODES[c.perfilId] ||
        c.perfilId.toUpperCase();
      const key = `${normLinea}__${c.perfilId}__${extractedCodigo.toUpperCase()}__${normColor}`;
      const rawPerfilNombre =
        CATALOGO_PERFILES.find((item) => item.id === c.perfilId)?.nombre || c.nombre;
      const perfilNombre =
        c.perfilId === 'jamba' && /^\d{4,6}$/.test(extractedCodigo)
          ? rawPerfilNombre.replace(/\(\s*7825\s*\)/, `(${extractedCodigo})`)
          : rawPerfilNombre;
      const row: ModulacionPerfilCorteRow = {
        id: `${p.id}__${c.perfilId}__${idx}`,
        seccion: 'contramarco',
        codigo: extractedCodigo,
        perfilId: c.perfilId,
        nombre: `${perfilNombre} · ${p.etiqueta || p.area || 'Partida'}`,
        rol: c.funcion || '',
        orientacion: 'horizontal',
        cantidad: pzasTotal,
        cantidadLabel: `x${pzasTotal}`,
        formulaTexto: c.funcion || '',
        medidaCm,
        medidaM: round2(medidaCm / 100),
        totalMetros: round2((medidaCm * pzasTotal) / 100),
        angulo: c.angulo || '90°',
      };
      const prev = groupedCuts.get(key);
      if (prev) {
        prev.filas.push(row);
        prev.totalCm += medidaCm * pzasTotal;
        prev.totalCortes += pzasTotal;
      } else {
        groupedCuts.set(key, {
          linea: normLinea,
          perfilId: c.perfilId,
          perfilNombre,
          color: normColor,
          filas: [row],
          totalCm: medidaCm * pzasTotal,
          totalCortes: pzasTotal,
        });
      }
    });
  }

  const invByLineaPerfil = new Map<string, Map<ColorId, number>>();
  for (const [invKey, rawQty] of Object.entries(inventario || {})) {
    const qty = Number(rawQty) || 0;
    if (qty <= 0) continue;
    const parsed = parseInventarioKey(invKey);
    const lId = normalizeLineaId(parsed.linea);
    const cId = normalizeColorId(parsed.color);
    const lpKey = `${lId}__${parsed.perfilId}`;
    let colorMap = invByLineaPerfil.get(lpKey);
    if (!colorMap) {
      colorMap = new Map<ColorId, number>();
      invByLineaPerfil.set(lpKey, colorMap);
    }
    colorMap.set(cId, round2((colorMap.get(cId) || 0) + qty));
  }

  const grupos: HojaProfileWasteGroup[] = [];
  let totalTramosOpt1D = 0;
  let totalTramosLineal = 0;
  let totalCubiertos = 0;
  let totalPorComprar = 0;
  let capacidadGlobalCm = 0;
  let cortesGlobalCm = 0;
  let desperdicioTotalCm = 0;
  let mermaIrrecuperableCm = 0;

  for (const [key, entry] of groupedCuts.entries()) {
    const g = optimizarTramos1D({
      perfiles: entry.filas,
      sobrantesInventario: [],
      largoBarraCm: cfg.largoBarraCm,
      despuntePorExtremoCm: cfg.despuntePorExtremoCm,
      kerfCm: cfg.kerfCm,
      minSobranteGuardableCm: cfg.umbralSobranteUsableCm,
    }).grupos[0];

    const tramosOpt1D = g
      ? g.tramos610Requeridos
      : Math.max(1, Math.ceil(entry.totalCm / TRAMO_STD_CM));
    const tramosEstimadosLineal = Math.max(
      1,
      Math.ceil((entry.totalCm * 1.06) / TRAMO_STD_CM)
    );
    const tramosEnBodega = getInventarioTramosPorPerfilColor(
      inventario,
      entry.linea,
      entry.perfilId,
      entry.color
    );
    const tramosComp = round2(comprometidos[key] || 0);
    const tramosEnInventario = Math.max(0, Math.floor(round2(tramosEnBodega - tramosComp)));
    const tramosCubiertosInventario = Math.min(tramosOpt1D, tramosEnInventario);
    const tramosPorComprar = Math.max(0, tramosOpt1D - tramosCubiertosInventario);

    const groupCapCm = g
      ? g.barras.reduce((acc, b) => acc + b.largoUtilCm, 0)
      : tramosOpt1D * (cfg.largoBarraCm - cfg.despuntePorExtremoCm * 2);
    const groupMermaCm = g ? g.mermaTotalCm : 0;
    const groupDesperdicioCm = g
      ? g.sobranteTotalCm
      : Math.max(0, round1(groupCapCm - entry.totalCm));
    const groupSobranteReutilizableCm = Math.max(
      0,
      round1(groupDesperdicioCm - groupMermaCm)
    );
    const aprovechamientoPct =
      groupCapCm > 0 ? round1(Math.min(100, (entry.totalCm / groupCapCm) * 100)) : 0;
    const mermaIrrecuperablePct =
      groupCapCm > 0 ? round1((groupMermaCm / groupCapCm) * 100) : 0;

    const altColorStock: Array<{ color: ColorId; colorLabel: string; tramos: number }> = [];
    if (tramosPorComprar > 0) {
      const lpMap = invByLineaPerfil.get(`${entry.linea}__${entry.perfilId}`);
      if (lpMap) {
        for (const [altColor, altQty] of lpMap.entries()) {
          if (altColor !== entry.color && Math.floor(altQty) > 0) {
            altColorStock.push({
              color: altColor,
              colorLabel: COLORES_CONFIG[altColor]?.corto || altColor,
              tramos: Math.floor(altQty),
            });
          }
        }
      }
    }

    const isHighWaste = aprovechamientoPct < 70 || mermaIrrecuperablePct >= 18;
    grupos.push({
      key,
      linea: entry.linea,
      lineaNombre: LINEAS_CONFIG[entry.linea]?.nombre || entry.linea,
      perfilId: entry.perfilId,
      perfilNombre: entry.perfilNombre,
      color: entry.color,
      colorLabel: COLORES_CONFIG[entry.color]?.corto || entry.color,
      totalCortes: entry.totalCortes,
      metrosCortes: round2(entry.totalCm / 100),
      tramosEstimadosLineal,
      tramosOpt1D,
      tramosEnInventario,
      tramosCubiertosInventario,
      tramosPorComprar,
      aprovechamientoPct,
      desperdicioTotalCm: round1(groupDesperdicioCm),
      mermaIrrecuperableCm: round1(groupMermaCm),
      mermaIrrecuperablePct,
      sobranteReutilizableCm: groupSobranteReutilizableCm,
      isHighWaste,
      altColorStock,
    });

    totalTramosOpt1D += tramosOpt1D;
    totalTramosLineal += tramosEstimadosLineal;
    totalCubiertos += tramosCubiertosInventario;
    totalPorComprar += tramosPorComprar;
    capacidadGlobalCm += groupCapCm;
    cortesGlobalCm += entry.totalCm;
    desperdicioTotalCm += groupDesperdicioCm;
    mermaIrrecuperableCm += groupMermaCm;
  }

  grupos.sort((a, b) => a.aprovechamientoPct - b.aprovechamientoPct);

  const aprovechamientoGlobalPct =
    capacidadGlobalCm > 0 ? round1(Math.min(100, (cortesGlobalCm / capacidadGlobalCm) * 100)) : 0;
  const mermaIrrecuperablePct =
    capacidadGlobalCm > 0 ? round1((mermaIrrecuperableCm / capacidadGlobalCm) * 100) : 0;
  const coberturaInventarioPct =
    totalTramosOpt1D > 0 ? round1((totalCubiertos / totalTramosOpt1D) * 100) : 0;
  const perfilesAltoDesperdicio = grupos.filter((g) => g.isHighWaste);
  const sugerencias: HojaWasteSuggestion[] = [];

  if (totalCubiertos > 0) {
    sugerencias.push({
      id: 'inv-coverage',
      tipo: 'ahorro',
      titulo: `Aprovecha ${totalCubiertos} tramo(s) ya disponibles en tu bodega`,
      detalle:
        totalPorComprar === 0
          ? `Tu inventario cubre el 100% de los ${totalTramosOpt1D} tramos de 6.10 m requeridos por corte real 1D. No necesitas comprar aluminio nuevo para esta obra.`
          : `Tu inventario cubre el ${coberturaInventarioPct}% (${totalCubiertos} de ${totalTramosOpt1D} tramos optimizados). Solo falta surtir ${totalPorComprar} tramo(s) nuevo(s).`,
      ahorroPotencialTramos: totalCubiertos,
    });
  } else if (totalTramosOpt1D > 0) {
    sugerencias.push({
      id: 'inv-empty',
      tipo: 'info',
      titulo: 'Sin existencias coincidentes en Mi Inventario',
      detalle: `Ninguno de los ${totalTramosOpt1D} tramos requeridos (por línea, perfil y acabado) tiene stock libre en bodega. Registra tus tramos en Mi Inventario para descontar compras automáticamente.`,
    });
  }

  const deltaLinealVsOpt = totalTramosLineal - totalTramosOpt1D;
  if (deltaLinealVsOpt > 0) {
    sugerencias.push({
      id: 'opt-saves-vs-linear',
      tipo: 'ahorro',
      titulo: `El anidado 1D ahorra ${deltaLinealVsOpt} tramo(s) frente al cálculo lineal (+6%)`,
      detalle: `Agrupando cortes por línea y color en barras de 6.10 m solo requieres ${totalTramosOpt1D} tramos reales en lugar de ${totalTramosLineal} estimados linealmente.`,
      ahorroPotencialTramos: deltaLinealVsOpt,
    });
  } else if (deltaLinealVsOpt < 0) {
    sugerencias.push({
      id: 'opt-needs-more-than-linear',
      tipo: 'alerta',
      titulo: `Cuidado: el corte real 1D requiere ${Math.abs(deltaLinealVsOpt)} tramo(s) extra`,
      detalle: `Por el largo de los cortes individuales (pérdida en puntas), necesitas ${totalTramosOpt1D} tramos reales y no ${totalTramosLineal} del estimado lineal. Revisa el diagrama barra por barra antes de pedir.`,
    });
  }

  if (perfilesAltoDesperdicio.length > 0) {
    const listTxt = perfilesAltoDesperdicio
      .slice(0, 3)
      .map(
        (g) =>
          `${g.perfilNombre} (${g.lineaNombre} · ${g.colorLabel}: ${g.aprovechamientoPct}% uso, ${(g.desperdicioTotalCm / 100).toFixed(2)} m sin usar)`
      )
      .join('; ');
    sugerencias.push({
      id: 'high-waste-profiles',
      tipo: 'alerta',
      titulo: `${perfilesAltoDesperdicio.length} perfil(es) con bajo aprovechamiento (<70%)`,
      detalle: `${listTxt}. Sugerencia: agrupa más piezas en la misma línea/color o aprovecha el tramo sobrante (> ${cfg.umbralSobranteUsableCm} cm) para otra ventana de la misma obra.`,
    });
  }

  const distinctColors = new Set(grupos.map((g) => g.color));
  const distinctLineas = new Set(grupos.map((g) => g.linea));
  if (distinctColors.size > 1 && perfilesAltoDesperdicio.length > 0) {
    const lowFillGroups = grupos.filter((g) => g.aprovechamientoPct < 50);
    if (lowFillGroups.length >= 2) {
      sugerencias.push({
        id: 'fragmented-finishes',
        tipo: 'alerta',
        titulo: `Obra fragmentada en ${distinctColors.size} acabados distintos`,
        detalle: `Tienes ${lowFillGroups.length} perfiles con menos de 50% de uso por mezclar colores (${Array.from(distinctColors)
          .map((c) => COLORES_CONFIG[c]?.corto || c)
          .join(', ')}). Si el cliente acepta unificar color${distinctLineas.size > 1 ? ' o línea' : ''}, podrás combinar cortes en las mismas barras de 6.10 m.`,
        ahorroPotencialTramos: Math.max(1, Math.floor(lowFillGroups.length / 2)),
      });
    }
  }

  const withAltStock = grupos.filter(
    (g) => g.tramosPorComprar > 0 && g.altColorStock.length > 0
  );
  if (withAltStock.length > 0) {
    const sample = withAltStock
      .slice(0, 2)
      .map(
        (g) =>
          `${g.perfilNombre} ${g.lineaNombre} (tienes ${g.altColorStock
            .map((a) => `${a.tramos} tr. en ${a.colorLabel}`)
            .join(', ')})`
      )
      .join('; ');
    sugerencias.push({
      id: 'alt-color-inventory',
      tipo: 'info',
      titulo: `Tienes stock en otro acabado para ${withAltStock.length} perfil(es) faltante(s)`,
      detalle: `${sample}. Si el cliente es flexible con el color, puedes evitar comprar tramos nuevos y bajar tu desperdicio.`,
    });
  }

  const puedeOptimizarse =
    perfilesAltoDesperdicio.length > 0 ||
    deltaLinealVsOpt !== 0 ||
    withAltStock.length > 0 ||
    (totalCubiertos > 0 && totalPorComprar > 0);

  return {
    grupos,
    totalTramosOpt1D,
    totalTramosLineal,
    tramosCubiertosInventario: totalCubiertos,
    tramosPorComprar: totalPorComprar,
    coberturaInventarioPct,
    aprovechamientoGlobalPct,
    desperdicioTotalM: round2(desperdicioTotalCm / 100),
    mermaIrrecuperableM: round2(mermaIrrecuperableCm / 100),
    mermaIrrecuperablePct,
    perfilesAltoDesperdicio,
    puedeOptimizarse,
    sugerencias,
  };
}

export interface Tramo610VisualPieza {
  nombre: string;
  mm: number;
  widthPct: number;
}

export interface Tramo610VisualBarra {
  id: string;
  numero: number;
  origen: 'tramo-610' | 'sobrante-inventario';
  largoTotalMm: number;
  piezas: Tramo610VisualPieza[];
  netoMm: number;
  sobranteMm: number;
  sobrantePct: number;
  resumenTexto: string;
}

export interface Tramo610VisualCard {
  perfilId: PerfilCatalogoId;
  codigo: string;
  perfilNombre: string;
  linea?: LineaId;
  lineaNombre?: string;
  color?: ColorId;
  colorHex?: string;
  acabado: string;
  headerLeft: string;
  barrasCount: number;
  headerRight: string;
  totalPiezas: number;
  netoMm: number;
  sobranteTotalMm: number;
  subtitulo: string;
  aprovechamientoPct: number;
  barras: Tramo610VisualBarra[];
}

export function formatMmWithCommas(mm: number): string {
  return Math.max(0, Math.round(Number(mm) || 0))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function buildTramos610AcomodadosCards(
  opt: OptimizacionTramos1DResult,
  options?: {
    defaultAcabado?: string;
    acabadoByPerfil?: Partial<Record<PerfilCatalogoId, string>>;
  }
): Tramo610VisualCard[] {
  const defaultAcabado = (options?.defaultAcabado || 'Natural').trim() || 'Natural';
  const acabadoByPerfil = options?.acabadoByPerfil || {};

  return (opt?.grupos || []).map((g) => {
    const colorCfg = g.color ? COLORES_CONFIG[g.color] : undefined;
    const acabado =
      ((g.color ? colorCfg?.corto || g.color : '') ||
        acabadoByPerfil[g.perfilId] ||
        defaultAcabado).trim() || 'Natural';
    const lineaNombre = g.linea ? LINEAS_CONFIG[g.linea]?.nombre || g.linea : undefined;
    const codigo = (g.codigo || String(g.perfilId)).trim();
    const headerLeft = lineaNombre ? `${codigo} · ${lineaNombre} · ${acabado}` : `${codigo} · ${acabado}`;
    let totalPiezas = 0;
    let netoMmTotal = 0;
    let sobranteTotalMm = 0;

    const barras: Tramo610VisualBarra[] = g.barras.map((b, idx) => {
      const largoTotalCm = Math.max(100, Number(b.largoTotalCm) || TRAMO_STD_CM);
      const largoTotalMm = Math.round(largoTotalCm * 10);
      const piezas: Tramo610VisualPieza[] = b.cortes.map((c) => {
        const mm = Math.max(1, Math.round((Number(c.medidaCm) || 0) * 10));
        return {
          nombre: c.nombre,
          mm,
          widthPct: Math.max(2, (mm / largoTotalMm) * 100),
        };
      });
      const netoMm = piezas.reduce((acc, p) => acc + p.mm, 0);
      const sobranteMm = Math.max(0, Math.round((Number(b.sobranteCm) || 0) * 10));
      const usedPctSum = piezas.reduce((acc, p) => acc + p.widthPct, 0);
      const sobrantePct = Math.max(
        0,
        Math.min(100 - Math.min(98, usedPctSum), (sobranteMm / largoTotalMm) * 100)
      );
      totalPiezas += piezas.length;
      netoMmTotal += netoMm;
      sobranteTotalMm += sobranteMm;
      const cutsText = piezas.map((p) => String(p.mm)).join(' + ');
      const resumenTexto = `Barra ${idx + 1}: ${cutsText} · sobra ${formatMmWithCommas(sobranteMm)} mm`;

      return {
        id: b.id,
        numero: idx + 1,
        origen: b.origen,
        largoTotalMm,
        piezas,
        netoMm,
        sobranteMm,
        sobrantePct,
        resumenTexto,
      };
    });

    const barrasCount = Math.max(1, g.tramos610Requeridos || barras.length);
    const headerRight = `${barrasCount} ${barrasCount === 1 ? 'barra' : 'barras'} de 6.10 m`;
    const subtitulo = `${totalPiezas} ${totalPiezas === 1 ? 'pieza' : 'piezas'} · ${formatMmWithCommas(netoMmTotal)} mm netos · sobrante ${formatMmWithCommas(sobranteTotalMm)} mm`;

    const normalizedPerfilNombre =
      g.perfilId === 'jamba' && /^\d{4,6}$/.test(codigo)
        ? g.perfilNombre.replace(/\(\s*7825\s*\)/, `(${codigo})`)
        : g.perfilNombre;

    return {
      perfilId: g.perfilId,
      codigo,
      perfilNombre: normalizedPerfilNombre,
      linea: g.linea,
      lineaNombre,
      color: g.color,
      colorHex: colorCfg?.swatch,
      acabado,
      headerLeft,
      barrasCount,
      headerRight,
      totalPiezas,
      netoMm: netoMmTotal,
      sobranteTotalMm,
      subtitulo,
      aprovechamientoPct: g.aprovechamientoPct,
      barras,
    };
  });
}

export function buildDespieceTramos1D(
  perfiles: CortePerfil[],
  etiqueta: string = 'Pieza',
  optConfig?: Partial<OptimizadorConfig>,
  meta?: { linea?: LineaId; color?: ColorId }
): OptimizacionTramos1DResult {
  const cfg = resolveOptimizadorConfig(optConfig);
  const normLinea = meta?.linea ? normalizeLineaId(meta.linea) : undefined;
  const normColor = meta?.color ? normalizeColorId(meta.color) : undefined;
  return optimizarTramos1D({
    perfiles: (perfiles || []).map((c, idx) => {
      const pzasTotal = Math.max(1, Math.round(Number(c.pzas) || 1));
      const medidaCm = round1(Math.max(5, Number(c.medidaCm) || 0));
      const isCabezalHoja = c.perfilId === 'cabezal' && /hoja|7836/i.test(c.nombre || '');
      const parenCodeMatch = String(c.nombre || '').match(/\(([A-Za-z0-9-]{3,12})\)/);
      const extractedCodigo =
        String(c.codigo || '').trim() ||
        parenCodeMatch?.[1] ||
        PROFILE_CODES[c.perfilId] ||
        c.perfilId.toUpperCase();
      return {
        id: `desp__${c.perfilId}__${idx}`,
        seccion:
          (c.perfilId === 'cabezal' && !isCabezalHoja) ||
          c.perfilId === 'jamba' ||
          c.perfilId === 'riel' ||
          c.perfilId === 'alumer_7828' ||
          c.perfilId === 's4600_marco_4601'
            ? 'contramarco'
            : c.perfilId === 'mosq_marco' || c.perfilId === 'riel_mosq'
              ? 'mosquitero'
              : 'hoja-movil',
        codigo: extractedCodigo,
        perfilId: c.perfilId,
        nombre: `${c.nombre} · ${etiqueta}`,
        rol: c.funcion || '',
        orientacion: 'horizontal',
        cantidad: pzasTotal,
        cantidadLabel: `x${pzasTotal}`,
        formulaTexto: c.funcion || '',
        medidaCm,
        medidaM: round2(medidaCm / 100),
        totalMetros: round2((medidaCm * pzasTotal) / 100),
        angulo: c.angulo || '90°',
        linea: normLinea,
        color: normColor,
      };
    }),
    lineaCompatible: normLinea,
    colorCompatible: normColor,
    largoBarraCm: cfg.largoBarraCm,
    despuntePorExtremoCm: cfg.despuntePorExtremoCm,
    kerfCm: cfg.kerfCm,
    minSobranteGuardableCm: cfg.umbralSobranteUsableCm,
  });
}

export interface MarcoPerimetralL3CorteItem {
  nombre: string;
  medidaCm: number;
  medidaMm: number;
}

export interface MarcoPerimetralL3RetazoItem {
  barraIndex: number;
  largoCm: number;
  largoM: number;
  esUtil: boolean;
}

export interface MarcoPerimetralL3PerfilResumen {
  codigo: string;
  nombre: string;
  perfilId: PerfilCatalogoId;
  barras610: number;
  sobrantesUsados: number;
  cortesAprovechados: MarcoPerimetralL3CorteItem[];
  totalCortesCm: number;
  totalCortesM: number;
  retazosUtiles: MarcoPerimetralL3RetazoItem[];
  retazoUtilTotalCm: number;
  retazoUtilTotalM: number;
  mermaTotalCm: number;
  mermaTotalM: number;
  aprovechamientoPct: number;
  barras: BarraPlan1D[];
}

export interface MarcoPerimetralL3OptimizationResult {
  brandLabel: string;
  conMosquitero: boolean;
  largoBarraCm: number;
  largoBarraM: number;
  umbralRetazoUtilCm: number;
  totalBarras610: number;
  totalCortesCount: number;
  totalCortesAprovechadosCm: number;
  totalCortesAprovechadosM: number;
  totalRetazoUtilCm: number;
  totalRetazoUtilM: number;
  retazosUtilesCount: number;
  totalMermaCm: number;
  totalMermaM: number;
  aprovechamientoGlobalPct: number;
  perfilesMarco: MarcoPerimetralL3PerfilResumen[];
}

const MARCO_L3_OFFICIAL_CODES = new Set(['7826', '9957', '7862', '9272', '7825', '7857', '7818', '7828']);

/**
 * Adapts `CortePerfil[]` from `calcularDespiece` (Cotizador / TrabajoView) into
 * `ModulacionPerfilCorteRow[]` focused on the Marco Perimetral de Línea 3".
 */
export function adaptTrabajoPerfilesToMarcoL3Rows(
  perfiles: CortePerfil[],
  meta?: { linea?: LineaId; color?: ColorId }
): ModulacionPerfilCorteRow[] {
  const normLinea = meta?.linea ? normalizeLineaId(meta.linea) : '3';
  const normColor = meta?.color ? normalizeColorId(meta.color) : undefined;
  return (perfiles || [])
    .filter((c) => {
      const isCabezalHoja = c.perfilId === 'cabezal' && /hoja|7836/i.test(c.nombre || '');
      return (
        c.perfilId === 'jamba' ||
        c.perfilId === 'riel' ||
        c.perfilId === 'alumer_7828' ||
        (c.perfilId === 'cabezal' && !isCabezalHoja)
      );
    })
    .map((c, idx) => {
      const pzasTotal = Math.max(1, Math.round(Number(c.pzas) || 1));
      const medidaCm = round1(Math.max(5, Number(c.medidaCm) || 0));
      const parenCode = String(c.nombre || '').match(/\(([A-Za-z0-9-]{3,12})\)/)?.[1];
      const codigo = parenCode || PROFILE_CODES[c.perfilId] || c.perfilId.toUpperCase();
      return {
        id: `marco_l3__${c.perfilId}__${idx}`,
        seccion: 'contramarco' as const,
        codigo,
        perfilId: c.perfilId,
        nombre: c.nombre,
        rol: c.funcion || 'Marco perimetral Línea 3"',
        orientacion: /vertical|jamba|lateral/i.test(`${c.nombre} ${c.funcion}`) && !/superior/i.test(c.nombre)
          ? ('vertical' as const)
          : ('horizontal' as const),
        cantidad: pzasTotal,
        cantidadLabel: `x${pzasTotal}`,
        formulaTexto: c.funcion || '',
        medidaCm,
        medidaM: round2(medidaCm / 100),
        totalMetros: round2((medidaCm * pzasTotal) / 100),
        angulo: c.angulo || '90°',
        linea: normLinea,
        color: normColor,
      };
    });
}

/**
 * Computes a dedicated, detailed 6.10 m bar optimization breakdown specifically for
 * the **Marco Perimetral de Línea 3"** (Chambrana 7826 + Riel 9957, Chambrana/Riel c/Mosq 7862/9272,
 * or Cuprum/Alumer Jamba 7825 + Riel 7857), detailing utilized cuts and resulting usable offcuts (retazo útil).
 */
export function buildMarcoPerimetralL3Optimization(input: {
  perfiles: ModulacionPerfilCorteRow[];
  brandId?: string | null;
  conMosquitero?: boolean;
  sobrantesInventario?: SobranteItem[];
  colorCompatible?: ColorId;
  largoBarraCm?: number;
  despuntePorExtremoCm?: number;
  kerfCm?: number;
  umbralRetazoUtilCm?: number;
}): MarcoPerimetralL3OptimizationResult {
  const largoBarraCm = Math.max(100, Number(input.largoBarraCm) || TRAMO_STD_CM);
  const umbralRetazoUtilCm = Math.max(10, Number(input.umbralRetazoUtilCm) || 45);
  const brandInfo = resolveSlidingBrandKey(input.brandId);

  const marcoRows = (input.perfiles || []).filter((row) => {
    if (row.seccion === 'contramarco') return true;
    const cleanCode = String(row.codigo || '').trim();
    if (MARCO_L3_OFFICIAL_CODES.has(cleanCode)) return true;
    return row.perfilId === 'jamba' || row.perfilId === 'riel' || row.perfilId === 'alumer_7828';
  });

  if (marcoRows.length === 0) {
    return {
      brandLabel: brandInfo.brandLabel,
      conMosquitero: Boolean(input.conMosquitero),
      largoBarraCm,
      largoBarraM: round2(largoBarraCm / 100),
      umbralRetazoUtilCm,
      totalBarras610: 0,
      totalCortesCount: 0,
      totalCortesAprovechadosCm: 0,
      totalCortesAprovechadosM: 0,
      totalRetazoUtilCm: 0,
      totalRetazoUtilM: 0,
      retazosUtilesCount: 0,
      totalMermaCm: 0,
      totalMermaM: 0,
      aprovechamientoGlobalPct: 0,
      perfilesMarco: [],
    };
  }

  // Group by exact code + perfilId so distinct marco codes never mix on the same 6.10 m bar
  const opt = optimizarTramos1D({
    perfiles: marcoRows,
    sobrantesInventario: input.sobrantesInventario,
    lineaCompatible: '3',
    colorCompatible: input.colorCompatible,
    largoBarraCm,
    despuntePorExtremoCm: input.despuntePorExtremoCm ?? 1,
    kerfCm: input.kerfCm ?? 0.4,
    minSobranteGuardableCm: umbralRetazoUtilCm,
  });

  const perfilesMarco: MarcoPerimetralL3PerfilResumen[] = opt.grupos.map((g) => {
    const matchedRow = marcoRows.find(
      (r) => r.perfilId === g.perfilId && (!g.codigo || r.codigo === g.codigo)
    );
    const cleanCode = matchedRow?.codigo || g.codigo;
    const displayName =
      cleanCode === '7826'
        ? 'Chambrana 3"'
        : cleanCode === '9957'
          ? 'Riel 3"'
          : cleanCode === '7862'
            ? 'Chambrana con Mosquitero 3"'
            : cleanCode === '9272'
              ? 'Riel con Mosquitero 3"'
              : cleanCode === '7825'
                ? 'Jamba 3"'
                : cleanCode === '7857'
                  ? 'Riel 3"'
                  : cleanCode === '7818' || cleanCode === '7828'
                    ? 'Riel Adaptador (7818)'
                    : g.perfilNombre;

    const cortesAprovechados: MarcoPerimetralL3CorteItem[] = [];
    const retazosUtiles: MarcoPerimetralL3RetazoItem[] = [];
    let retazoUtilTotalCm = 0;

    g.barras.forEach((barra, idx) => {
      for (const c of barra.cortes) {
        cortesAprovechados.push({
          nombre: c.nombre,
          medidaCm: round1(c.medidaCm),
          medidaMm: Math.round(c.medidaCm * 10),
        });
      }
      if (barra.sobranteCm > 0) {
        const esUtil = !barra.esMerma && barra.sobranteCm >= umbralRetazoUtilCm;
        if (esUtil) {
          retazoUtilTotalCm = round1(retazoUtilTotalCm + barra.sobranteCm);
          retazosUtiles.push({
            barraIndex: idx + 1,
            largoCm: round1(barra.sobranteCm),
            largoM: round2(barra.sobranteCm / 100),
            esUtil: true,
          });
        }
      }
    });

    const totalCortesCm = round1(cortesAprovechados.reduce((acc, c) => acc + c.medidaCm, 0));

    return {
      codigo: cleanCode,
      nombre: displayName,
      perfilId: g.perfilId,
      barras610: g.tramos610Requeridos,
      sobrantesUsados: g.sobrantesUsados,
      cortesAprovechados,
      totalCortesCm,
      totalCortesM: round2(totalCortesCm / 100),
      retazosUtiles,
      retazoUtilTotalCm,
      retazoUtilTotalM: round2(retazoUtilTotalCm / 100),
      mermaTotalCm: round1(g.mermaTotalCm),
      mermaTotalM: round2(g.mermaTotalCm / 100),
      aprovechamientoPct: g.aprovechamientoPct,
      barras: g.barras,
    };
  });

  const totalCortesCount = perfilesMarco.reduce((acc, p) => acc + p.cortesAprovechados.length, 0);
  const totalCortesAprovechadosCm = round1(
    perfilesMarco.reduce((acc, p) => acc + p.totalCortesCm, 0)
  );
  const totalRetazoUtilCm = round1(
    perfilesMarco.reduce((acc, p) => acc + p.retazoUtilTotalCm, 0)
  );
  const retazosUtilesCount = perfilesMarco.reduce((acc, p) => acc + p.retazosUtiles.length, 0);
  const totalMermaCm = round1(perfilesMarco.reduce((acc, p) => acc + p.mermaTotalCm, 0));

  return {
    brandLabel: brandInfo.brandLabel,
    conMosquitero: Boolean(input.conMosquitero),
    largoBarraCm,
    largoBarraM: round2(largoBarraCm / 100),
    umbralRetazoUtilCm,
    totalBarras610: opt.tramos610Totales,
    totalCortesCount,
    totalCortesAprovechadosCm,
    totalCortesAprovechadosM: round2(totalCortesAprovechadosCm / 100),
    totalRetazoUtilCm,
    totalRetazoUtilM: round2(totalRetazoUtilCm / 100),
    retazosUtilesCount,
    totalMermaCm,
    totalMermaM: round2(totalMermaCm / 100),
    aprovechamientoGlobalPct: opt.aprovechamientoGlobalPct,
    perfilesMarco,
  };
}

export type HerramientasTallerSourceKind = 'seleccionadas' | 'cotizacion' | 'modulacion';

export interface HerramientasTallerResolved {
  source: HerramientasTallerSourceKind;
  partidas: PartidaObra[];
  useModulacionOpt1D: boolean;
  label: string;
}

/**
 * Resuelve las partidas efectivas que deben procesar los 3 botones de
 * "Herramientas de Taller (Cotización Actual)" en Modulación y Cortes:
 * - Si hay partidas seleccionadas con palomita en Modulación (multiJobResult) y la fuente preferida
 *   no fuerza 'cotizacion', procesa TODAS las partidas seleccionadas.
 * - Si hay partidas en la Hoja de Cotización actual, procesa TODAS las partidas de la cotización.
 * - Si aún no se han agregado a la Hoja, usa la pieza activa en Modulación para que los 3 botones
 *   siempre respondan y nunca queden bloqueados innecesariamente.
 */
export function resolveHerramientasTallerPartidas(params: {
  hojaPartidas: PartidaObra[];
  multiJobResult?: ModulacionMultiJobAggregateResult | null;
  calculoPrincipal: ModulacionCalculoResult;
  preferredSource?: 'auto' | 'seleccionadas' | 'cotizacion';
  tarifasBase?: Partial<Record<LineaId, number>>;
  colorFallback?: ColorId;
  vidrioFallback?: VidrioId;
  resolveJobVidrio?: (job: ModulacionMultiJobInput) => VidrioId;
  relleno?: PanelRellenoSelection;
  area?: string;
  notas?: string;
  utilidadManoObraPct?: number;
  inventarioPreciosUnitarios?: Record<string, number>;
  herrajesPrecios?: Record<string, number>;
  descDistribuidorPct?: number;
  precioListaTramo?: number;
  sentidoPuerta?: 'izq' | 'der';
}): HerramientasTallerResolved {
  const safeHoja = Array.isArray(params.hojaPartidas) ? params.hojaPartidas : [];
  const hasSelected = Boolean(params.multiJobResult && params.multiJobResult.totalTrabajos > 0);
  const pref = params.preferredSource || 'auto';

  const buildFromMod = (multi: ModulacionMultiJobAggregateResult | null | undefined) =>
    buildPartidasFromModulacionSelection({
      calculoPrincipal: params.calculoPrincipal,
      multiJobResult: multi,
      tarifasBase: params.tarifasBase,
      colorFallback: params.colorFallback,
      vidrioFallback: params.vidrioFallback,
      resolveJobVidrio: params.resolveJobVidrio,
      relleno: params.relleno,
      area: params.area,
      notas: params.notas,
      modoPrecio: 'perfiles',
      utilidadManoObraPct: params.utilidadManoObraPct,
      inventarioPreciosUnitarios: params.inventarioPreciosUnitarios,
      herrajesPrecios: params.herrajesPrecios,
      descDistribuidorPct: params.descDistribuidorPct,
      precioListaTramo: params.precioListaTramo,
      sentidoPuerta: params.sentidoPuerta,
      timestampBase: 1,
    });

  if (pref === 'cotizacion' && safeHoja.length > 0) {
    return {
      source: 'cotizacion',
      partidas: safeHoja,
      useModulacionOpt1D: false,
      label: `${safeHoja.length} partida(s) en tu cotización`,
    };
  }

  if (hasSelected && (pref === 'seleccionadas' || pref === 'auto')) {
    const selectedPartidas = buildFromMod(params.multiJobResult);
    return {
      source: 'seleccionadas',
      partidas: selectedPartidas,
      useModulacionOpt1D: true,
      label: `${selectedPartidas.length} partida(s) seleccionadas`,
    };
  }

  if (safeHoja.length > 0) {
    return {
      source: 'cotizacion',
      partidas: safeHoja,
      useModulacionOpt1D: false,
      label: `${safeHoja.length} partida(s) en tu cotización`,
    };
  }

  const singlePartidas = buildFromMod(null);
  return {
    source: 'modulacion',
    partidas: singlePartidas,
    useModulacionOpt1D: true,
    label: '1 pieza activa en modulación',
  };
}


