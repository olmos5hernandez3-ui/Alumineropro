import type {
  OfficialCatalogItem,
  OfficialProfileDimensions,
  OfficialSvgArchetype,
} from './officialCatalog2026';

export interface PuertaBatienteSerie3PerfilSpec {
  clave: '8550' | '9236' | '7842' | '9082';
  perfilId: 'alumer_8550' | 'alumer_9236' | 'zoclo2v' | 'alumer_9382';
  nombre: string;
  nombreCorto: string;
  svgArchetype: OfficialSvgArchetype;
  largoTramo: string;
  dimensionesIn: string;
  dimensionesMm: string;
  dimensionesResumen: string;
  dimensions: OfficialProfileDimensions;
  funcion: string;
  notasTecnicas: string;
}

/**
 * Fuente única de verdad para "Línea y Serie → Puerta Batiente Nacional Serie 3"" (Extrusiones Metálicas).
 * Utiliza exclusivamente estos 4 perfiles oficiales (tramo estándar de 6.10 m), sin perfiles corredizos.
 */
export const PUERTA_BATIENTE_SERIE_3_SERIE_LABEL = 'Puerta Batiente Nacional Serie 3"';

export const PUERTA_BATIENTE_SERIE_3_PERFILES: readonly PuertaBatienteSerie3PerfilSpec[] = [
  {
    clave: '8550',
    perfilId: 'alumer_8550',
    nombre: 'BATIENTE CON VENAS',
    nombreCorto: 'Batiente con venas',
    svgArchetype: 'marco-batiente',
    largoTramo: '6.10 m',
    dimensionesIn: '1.670" × 1.000"',
    dimensionesMm: '42.42 × 25.40 mm',
    dimensionesResumen: '1.670" (42.42 mm) base × 1.000" (25.40 mm) altura',
    dimensions: {
      anchoIn: '1.670"',
      anchoMm: '[42.42 mm]',
      altoIn: '1.000"',
      altoMm: '[25.40 mm]',
    },
    funcion: 'Marco fijo en 3 piezas: 2 jambas + 1 cabezal, sin riel inferior.',
    notasTecnicas: 'Base plana con dos venas circulares internas orientadas hacia abajo y escalón vertical de tope derecho.',
  },
  {
    clave: '9236',
    perfilId: 'alumer_9236',
    nombre: 'CERCO CHAPA',
    nombreCorto: 'Cerco Chapa',
    svgArchetype: 'cerco',
    largoTramo: '6.10 m',
    dimensionesIn: '2.157" × 1.072"',
    dimensionesMm: '54.79 × 27.23 mm',
    dimensionesResumen: '2.157" (54.79 mm) ancho × 1.072" (27.23 mm) espesor',
    dimensions: {
      anchoIn: '2.157"',
      anchoMm: '[54.79 mm]',
      altoIn: '1.072"',
      altoMm: '[27.23 mm]',
    },
    funcion: 'Largueros laterales verticales de la hoja (bisagras y chapa).',
    notasTecnicas: 'Cuerpo tubular rectangular cerrado a la derecha y canal abierto a la izquierda con dos cejas enfrentadas.',
  },
  {
    clave: '7842',
    perfilId: 'zoclo2v',
    nombre: 'ZOCLO PUERTA',
    nombreCorto: 'Zoclo Puerta',
    svgArchetype: 'zoclo',
    largoTramo: '6.10 m',
    dimensionesIn: '3.000" × 1.000"',
    dimensionesMm: '76.20 × 25.40 mm',
    dimensionesResumen: '3.000" (76.20 mm) peralte × 1.000" (25.40 mm) espesor',
    dimensions: {
      anchoIn: '1.000"',
      anchoMm: '[25.40 mm]',
      altoIn: '3.000"',
      altoMm: '[76.20 mm]',
    },
    funcion: 'Travesaños horizontales de la hoja: cabezal superior y zoclo inferior.',
    notasTecnicas: 'Perfil alto tipo "H" alargada con faldón inferior abierto, dos venas circulares centrales y canal superior con cejas enfrentadas.',
  },
  {
    clave: '9082',
    perfilId: 'alumer_9382',
    nombre: 'INTERMEDIO',
    nombreCorto: 'Intermedio',
    svgArchetype: 'union',
    largoTramo: '6.10 m',
    dimensionesIn: '1.415" × 1.000"',
    dimensionesMm: '35.94 × 25.40 mm',
    dimensionesResumen: '1.415" (35.94 mm) peralte × 1.000" (25.40 mm) espesor',
    dimensions: {
      anchoIn: '1.000"',
      anchoMm: '[25.40 mm]',
      altoIn: '1.415"',
      altoMm: '[35.94 mm]',
    },
    funcion: 'Divisor intermedio para puertas seccionadas con vidrio, duela o plástico.',
    notasTecnicas: 'Perfil simétrico tipo "H" con canal doble (superior e inferior) con cejas enfrentadas y una vena circular central en el alma.',
  },
] as const;

export const PUERTA_BATIENTE_SERIE_3_CLAVES = new Set<string>(['8550', '9236', '7842', '9082']);

type ExtMetCompactRow = [
  clave: string,
  nombre: string,
  svgArchetype: OfficialSvgArchetype,
  dimensions: OfficialProfileDimensions | undefined,
  uso: string,
  largoUnidad?: string,
  notasTaller?: string,
];

function dim(
  anchoIn: string,
  anchoMm: string,
  altoIn: string,
  altoMm: string,
  notaCota?: string
): OfficialProfileDimensions {
  return {
    anchoIn,
    anchoMm,
    altoIn,
    altoMm,
    ...(notaCota ? { notaCota } : {}),
  };
}

function dimDia(diametroIn: string, diametroMm: string): OfficialProfileDimensions {
  return {
    diametroIn,
    diametroMm,
  };
}

function buildExtMetNacional(
  linea: string,
  rows: ExtMetCompactRow[]
): OfficialCatalogItem[] {
  return rows.map(([clave, nombre, svgArchetype, dimensions, uso, largoUnidad, notasTaller], idx) => ({
    id: `extrusiones-metalicas__${linea.toLowerCase().replace(/[^a-z0-9]+/g, '-')}__${clave.toLowerCase().replace(/[^a-z0-9]+/g, '-')}__${idx}`,
    brandId: 'extrusiones-metalicas',
    brandLabel: 'Extrusiones Metálicas',
    linea,
    subcategoria: 'Línea Nacional',
    clave,
    nombre,
    tipo: 'perfil',
    largoUnidad: largoUnidad ?? 'Tramo 6.10 m',
    uso,
    svgArchetype,
    dimensions,
    ...(notasTaller ? { notasTaller } : {}),
  }));
}

export const RIEL_ADAPTADOR_7818_COMPAT_NOTE = 'Compatible con Corrediza Serie 2" y Serie 3"';

/**
 * Catálogo oficial completo de Extrusiones Metálicas — Línea Nacional (Partes 1 y 2)
 * Tramos estándar de 6.10 m (Celosías G-28 y G-457 en tramo de 6.05 m).
 * Medidas exactas en Pulgadas [mm] tomadas del catálogo oficial.
 */
export const EXTRUSIONES_METALICAS_NACIONAL_ITEMS: OfficialCatalogItem[] = [
  // -------------------------------------------------------------------------
  // 1. BOLSA SERIE 1 1/2"
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Bolsa Serie 1 1/2"', [
    ['9073', 'Bolsa', 'bolsa', dim('1.412"', '[35.86 mm]', '1.084"', '[27.53 mm]'), 'Marco bolsa Serie 1 1/2" Extrusiones Metálicas'],
    ['9075', 'Tapa Bolsa', 'tapa', dim('1.312"', '[33.32 mm]', '0.305"', '[7.75 mm]'), 'Tapa clip para canal de bolsa Serie 1 1/2"'],
    ['9074', 'Escalonado', 'escalonado', dim('1.412"', '[35.86 mm]', '1.084"', '[27.53 mm]'), 'Marco escalonado perimetral Serie 1 1/2"'],
    ['6370', 'Junquillo', 'junquillo', dim('0.575"', '[14.61 mm]', '0.687"', '[17.45 mm]'), 'Junquillo de acristalamiento Serie 1 1/2"'],
    ['9076', 'Bolsa Lisa', 'bolsa-lisa', dim('1.412"', '[35.86 mm]', '1.084"', '[27.53 mm]'), 'Poste o marco bolsa lisa Serie 1 1/2"'],
    ['9073BC', 'Bolsa Corta para Curvar', 'bolsa-corta', dim('1.412"', '[35.86 mm]', '0.880"', '[22.35 mm]'), 'Bolsa corta Serie 1 1/2" especial para rolado/curvado'],
  ]),

  // -------------------------------------------------------------------------
  // 2. BOLSA SERIE 2"
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Bolsa Serie 2"', [
    ['9083', 'Bolsa', 'bolsa', dim('2.000"', '[50.80 mm]', '1.250"', '[31.75 mm]'), 'Marco perimetral con bolsa Serie 2"'],
    ['9084', 'Escalonado', 'escalonado', dim('2.000"', '[50.80 mm]', '1.250"', '[31.75 mm]'), 'Marco escalonado perimetral Serie 2"'],
    ['8591', 'Bolsa Lisa', 'bolsa-lisa', dim('2.000"', '[50.80 mm]', '1.250"', '[31.75 mm]'), 'Marco / poste bolsa lisa Serie 2"'],
    ['9086BC', 'Bolsa Corta', 'bolsa-corta', dim('2.000"', '[50.80 mm]', '0.880"', '[22.35 mm]'), 'Bolsa corta Serie 2" para armado compacto o curvado'],
    ['4051', 'Tapa Lisa', 'tapa-lisa', dim('1.870"', '[47.50 mm]', '0.237"', '[6.02 mm]'), 'Tapa lisa plana de cierre Serie 2"'],
    ['9085', 'Tapa Bolsa', 'tapa', dim('1.870"', '[47.50 mm]', '0.425"', '[10.80 mm]'), 'Tapa para canal de bolsa Serie 2"'],
    ['7792', 'Moldura Unión', 'union', dim('1.878"', '[47.70 mm]', '0.520"', '[13.21 mm]'), 'Moldura de unión entre módulos Serie 2"'],
    ['9088', 'Junquillo', 'junquillo', dim('0.756"', '[19.20 mm]', '0.696"', '[17.68 mm]'), 'Junquillo clip de acristalamiento Serie 2"'],
    ['8586', 'Esquinero', 'esquinero', dim('2.000"', '[50.80 mm]', '2.000"', '[50.80 mm]'), 'Esquinero a 90° Serie 2"'],
  ]),

  // -------------------------------------------------------------------------
  // 3. BOLSA SERIE 3"
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Bolsa Serie 3"', [
    ['9135', 'Bolsa', 'bolsa', dim('3.000"', '[76.20 mm]', '1.750"', '[44.45 mm]'), 'Marco perimetral bolsa Serie 3"'],
    ['9136', 'Escalonado', 'escalonado', dim('3.000"', '[76.20 mm]', '1.750"', '[44.45 mm]'), 'Marco escalonado Serie 3"'],
    ['9135BC', 'Bolsa Corta', 'bolsa-corta', dim('3.000"', '[76.20 mm]', '1.000"', '[25.40 mm]'), 'Bolsa corta Serie 3" para curvado o remate angosto'],
    ['9112', 'Junquillo', 'junquillo', dim('1.270"', '[32.26 mm]', '0.750"', '[19.05 mm]'), 'Junquillo clip de acristalamiento Serie 3"'],
    ['9114', 'Bolsa Lisa', 'bolsa-lisa', dim('3.000"', '[76.20 mm]', '1.750"', '[44.45 mm]'), 'Poste / marco bolsa lisa Serie 3"'],
    ['7315', 'Tapa Bolsa', 'tapa', dim('2.878"', '[73.10 mm]', '0.825"', '[20.95 mm]'), 'Tapa para canal de bolsa Serie 3"'],
    ['7316', 'Tapa Lisa', 'tapa-lisa', dim('2.878"', '[73.10 mm]', '0.296"', '[7.52 mm]'), 'Tapa lisa plana de remate Serie 3"'],
    ['10266', 'Moldura Unión', 'union', dim('2.878"', '[73.10 mm]', '0.530"', '[13.46 mm]'), 'Moldura de unión estructural Serie 3"'],
    ['9115', 'Esquinero', 'esquinero', dim('3.000"', '[76.20 mm]', '3.000"', '[76.20 mm]'), 'Esquinero a 90° Serie 3"'],
  ]),

  // -------------------------------------------------------------------------
  // 4. CORREDIZA SERIE 1 3/8"
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Corrediza Serie 1 3/8"', [
    ['5280', 'Riel', 'riel', dim('1.415"', '[35.94 mm]', '0.975"', '[24.77 mm]'), 'Riel inferior corrediza Serie 1 3/8"'],
    ['5279', 'Jamba y Cabezal', 'cabezal', dim('1.415"', '[35.94 mm]', '1.100"', '[27.94 mm]'), 'Jamba lateral y cabezal superior Serie 1 3/8"'],
    ['5377', 'Mosquitero', 'mosquitero', dim('0.616"', '[15.65 mm]', '0.230"', '[5.84 mm]'), 'Perfil mosquitero ligero Serie 1 3/8"'],
    ['5278', 'Cabezal y Zoclo', 'zoclo', dim('0.510"', '[12.95 mm]', '1.370"', '[34.80 mm]'), 'Horizontal cabezal y zoclo de hoja Serie 1 3/8"'],
    ['5281', 'Cerco Traslape', 'traslape', dim('0.556"', '[14.12 mm]', '0.920"', '[23.37 mm]'), 'Cerco traslape con canal de felpa Serie 1 3/8"'],
  ]),

  // -------------------------------------------------------------------------
  // 5. CORREDIZA SERIE 1 1/2"
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Corrediza Serie 1 1/2"', [
    ['11068', 'Riel', 'riel', dim('1.471"', '[37.36 mm]', '1.012"', '[25.70 mm]'), 'Riel inferior doble vía Serie 1 1/2"'],
    ['11037', 'Jamba Cabezal (Chambrana)', 'cabezal', dim('1.471"', '[37.36 mm]', '1.210"', '[30.73 mm]'), 'Chambrana jamba y cabezal corrediza Serie 1 1/2"'],
    ['11044', 'Zoclo Cabezal', 'zoclo', dim('0.530"', '[13.46 mm]', '1.445"', '[36.70 mm]'), 'Horizontal zoclo / cabezal de hoja Serie 1 1/2"'],
    ['11041', 'Cerco Traslape', 'traslape', dim('0.565"', '[14.35 mm]', '1.000"', '[25.40 mm]'), 'Cerco y traslape vertical de hoja Serie 1 1/2"'],
  ]),

  // -------------------------------------------------------------------------
  // 6. CORREDIZA SERIE 2"
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Corrediza Serie 2"', [
    ['7518', 'Chambrana', 'cabezal', dim('2.000"', '[50.80 mm]', '1.250"', '[31.75 mm]'), 'Chambrana cabezal y jamba corrediza Serie 2"'],
    ['9953', 'Riel', 'riel', dim('2.000"', '[50.81 mm]', '1.000"', '[25.40 mm]'), 'Riel inferior doble vía corrediza Serie 2"'],
    ['7819', 'Chambrana con Mosquitero', 'cabezal', dim('2.817"', '[71.55 mm]', '1.250"', '[31.75 mm]'), 'Chambrana 3 vías con canal para mosquitero Serie 2"'],
    ['8370', 'Riel con Mosquitero', 'riel', dim('2.812"', '[71.42 mm]', '0.938"', '[23.83 mm]'), 'Riel inferior con vía integrada para mosquitero Serie 2"'],
    ['9966', 'Adaptador Mosquitero', 'mosquitero', dim('1.060"', '[26.92 mm]', '0.422"', '[10.72 mm]'), 'Adaptador perimetral para mosquitero corredizo Serie 2"'],
    ['7818', 'Riel Adaptador', 'riel', dim('1.083"', '[27.51 mm]', '0.384"', '[9.75 mm]'), 'Riel adaptador auxiliar para vía de mosquitero · Compatible con Corrediza Serie 2" y Serie 3"', 'Tramo 6.10 m', RIEL_ADAPTADOR_7818_COMPAT_NOTE],
    ['9955', 'Traslape Puerta', 'traslape', dim('0.875"', '[22.23 mm]', '1.750"', '[44.45 mm]'), 'Traslape vertical reforzado puerta corrediza Serie 2"'],
    ['7821', 'Cerco Puerta', 'cerco', dim('0.600"', '[15.24 mm]', '1.750"', '[44.45 mm]'), 'Cerco chapa vertical puerta corrediza Serie 2"'],
    ['9954', 'Traslape Ventana', 'traslape', dim('0.880"', '[22.35 mm]', '1.250"', '[31.75 mm]'), 'Traslape central con gancho ventana corrediza Serie 2"'],
    ['8320', 'Cerco Ventana', 'cerco', dim('0.600"', '[15.24 mm]', '1.250"', '[31.75 mm]'), 'Cerco lateral ventana corrediza Serie 2"'],
    ['7525', 'Cerco Fijo Económico', 'cerco', dim('0.720"', '[18.30 mm]', '0.625"', '[15.88 mm]'), 'Cerco fijo económico para hoja fija Serie 2"'],
    ['7822', 'Cerco OXXO', 'union', dim('1.015"', '[25.78 mm]', '2.156"', '[54.76 mm]'), 'Encuentro central cerco OXXO para 4 hojas Serie 2"'],
    ['7825', 'Zoclo Puerta', 'zoclo', dim('0.531"', '[13.49 mm]', '2.929"', '[74.40 mm]'), 'Zoclo inferior reforzado puerta corrediza Serie 2"'],
    ['11044', 'Zoclo Cabezal', 'zoclo', dim('0.530"', '[13.46 mm]', '1.445"', '[36.70 mm]'), 'Zoclo y cabezal horizontal de hoja ventana Serie 2"'],
    ['11203', 'Intermedio para Cuadrícula', 'union', dim('0.510"', '[12.95 mm]', '1.000"', '[25.40 mm]'), 'Perfil divisor intermedio para retícula / cuadrícula Serie 2"'],
  ]),

  // -------------------------------------------------------------------------
  // 7. CORREDIZA SERIE 3"
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Corrediza Serie 3"', [
    ['7826', 'Chambrana', 'cabezal', dim('3.000"', '[76.20 mm]', '1.250"', '[31.75 mm]'), 'Chambrana cabezal y jambas corrediza Serie 3"'],
    ['9957', 'Riel', 'riel', dim('3.000"', '[76.20 mm]', '1.000"', '[25.40 mm]'), 'Riel inferior doble vía corrediza Serie 3"'],
    ['7862', 'Chambrana con Mosquitero', 'cabezal', dim('3.813"', '[96.85 mm]', '1.250"', '[31.75 mm]'), 'Chambrana 3 vías con alojamiento para mosquitero Serie 3"'],
    ['9272', 'Riel con Mosquitero', 'riel', dim('3.813"', '[96.85 mm]', '1.000"', '[25.40 mm]'), 'Riel inferior con vía para mosquitero Serie 3"'],
    ['7818', 'Riel Adaptador', 'riel', dim('1.083"', '[27.51 mm]', '0.384"', '[9.75 mm]'), 'Riel adaptador auxiliar compartido (2" y 3") para vía de mosquitero · Compatible con Corrediza Serie 2" y Serie 3"', 'Tramo 6.10 m', RIEL_ADAPTADOR_7818_COMPAT_NOTE],
    ['7844', 'Traslape Ventana', 'traslape', dim('1.281"', '[32.54 mm]', '1.375"', '[34.92 mm]'), 'Traslape vertical central ventana corrediza Serie 3"'],
    ['7843', 'Cerco Ventana', 'cerco', dim('1.316"', '[33.43 mm]', '1.062"', '[26.97 mm]'), 'Cerco lateral ventana corrediza Serie 3"'],
    ['7848', 'Traslape Puerta', 'traslape', dim('2.035"', '[51.69 mm]', '1.375"', '[34.93 mm]'), 'Traslape reforzado puerta corrediza Serie 3"'],
    ['7847', 'Cerco Chapa', 'cerco', dim('2.035"', '[51.69 mm]', '1.072"', '[27.23 mm]'), 'Cerco chapa vertical puerta corrediza Serie 3"'],
    ['9236', 'Cerco Chapa (Serie 3")', 'cerco', dim('2.157"', '[54.79 mm]', '1.072"', '[27.23 mm]'), 'Cerco chapa ancho para hoja de Puerta Batiente armada con Serie 3" y puerta corrediza 3"'],
    ['7835', 'Zoclo Ventana', 'zoclo', dim('1.000"', '[25.40 mm]', '2.346"', '[59.59 mm]'), 'Zoclo horizontal ventana corrediza Serie 3"'],
    ['7836', 'Cabezal', 'zoclo', dim('1.000"', '[25.40 mm]', '1.422"', '[36.12 mm]'), 'Cabezal horizontal superior de hoja Serie 3"'],
    ['7842', 'Zoclo Puerta (Serie 3")', 'zoclo', dim('1.000"', '[25.40 mm]', '3.000"', '[76.20 mm]'), 'Cabezal y zoclo inferior reforzado de hoja para Puerta Batiente armada con Serie 3" y puerta corrediza 3"'],
    ['9081', 'Intermedio Corto', 'union', dim('1.230"', '[31.24 mm]', '0.945"', '[24.00 mm]'), 'Travesaño intermedio corto Serie 3"'],
    ['9082', 'Intermedio', 'union', dim('1.415"', '[35.94 mm]', '1.000"', '[25.40 mm]'), 'Travesaño intermedio estándar Serie 3"'],
    ['7850', 'Cerco OXXO', 'union', dim('1.236"', '[31.39 mm]', '2.410"', '[61.21 mm]'), 'Encuentro central cerco OXXO 4 hojas Serie 3"'],
    ['8681', 'Cerco Fijo', 'cerco', dim('1.190"', '[30.23 mm]', '0.685"', '[17.40 mm]'), 'Cerco para hoja fija Serie 3"'],
    ['10237', 'Tapa Bolsa Corta', 'tapa', dim('2.878"', '[73.10 mm]', '0.406"', '[10.31 mm]'), 'Tapa bolsa corta de cierre Serie 3"'],
  ]),

  // -------------------------------------------------------------------------
  // 8. BAÑOS (LÍNEA NACIONAL)
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Baños (Línea Nacional)', [
    ['11174', 'Riel Superior', 'bano', dim('1.626"', '[41.30 mm]', '2.000"', '[50.80 mm]'), 'Riel superior colgante para cancel de baño'],
    ['9523', 'Riel de Lujo', 'bano', dim('1.787"', '[45.40 mm]', '1.750"', '[44.45 mm]'), 'Riel superior curvo de lujo para cancel de baño'],
    ['11386', 'Jamba Baño', 'jamba', dim('1.489"', '[37.82 mm]', '0.812"', '[20.62 mm]'), 'Jamba lateral vertical para cancel de baño'],
    ['11387', 'Riel Inferior', 'riel', dim('1.378"', '[35.00 mm]', '0.812"', '[20.62 mm]'), 'Riel inferior con drenaje para cancel de baño'],
    ['11388', 'Riel Inferior', 'riel', dim('1.400"', '[35.56 mm]', '0.750"', '[19.05 mm]'), 'Riel inferior bajo para cancel de baño'],
    ['9524', 'Guía', 'bano', dim('1.616"', '[41.05 mm]', '0.625"', '[15.88 mm]'), 'Guía inferior deslizante de cancel de baño'],
    ['9525', 'Marco Económico', 'cerco', dim('1.219"', '[30.96 mm]', '0.585"', '[14.86 mm]'), 'Marco perimetral económico de hoja para baño'],
    ['9756', 'Marco Semilujo', 'cerco', dim('1.750"', '[44.45 mm]', '0.554"', '[14.07 mm]'), 'Marco perimetral semilujo de hoja para baño'],
    ['10103', 'Marco de Lujo', 'cerco', dim('2.000"', '[50.80 mm]', '0.554"', '[14.07 mm]'), 'Marco perimetral de lujo de hoja para baño'],
  ]),

  // -------------------------------------------------------------------------
  // 9. BATIENTES (LÍNEA NACIONAL)
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Batientes (Línea Nacional)', [
    ['8550', 'Batiente con venas', 'marco-batiente', dim('1.670"', '[42.42 mm]', '1.000"', '[25.40 mm]'), 'Marco / contramarco batiente estructural con venas para Puerta Batiente Nacional (3 piezas: 1 cabezal + 2 laterales, sin riel inferior)'],
    ['8570', 'Batiente', 'marco-batiente', dim('1.670"', '[42.42 mm]', '1.476"', '[37.50 mm]'), 'Opción de batiente reforzado de alto peralte para marco de Puerta Batiente Nacional'],
    ['5844', 'Batiente', 'marco-batiente', dim('2.000"', '[50.80 mm]', '0.813"', '[20.65 mm]'), 'Opción de batiente estándar 2" con canal de felpa/vinil para Puerta Batiente Nacional'],
    ['7102', 'Batiente', 'marco-batiente', dim('0.870"', '[22.10 mm]', '1.000"', '[25.40 mm]'), 'Batiente compacto de remate 1"'],
    ['11032', 'Batiente', 'marco-batiente', dim('0.750"', '[19.05 mm]', '0.500"', '[12.70 mm]'), 'Batiente ligero angosto de tope'],
    ['8560', 'Batiente Largo', 'marco-batiente', dim('1.331"', '[33.81 mm]', '1.260"', '[32.00 mm]'), 'Batiente largo con doble canal de sellado'],
  ]),

  // -------------------------------------------------------------------------
  // 10. SERIE PUERTA (LÍNEA NACIONAL)
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Serie Puerta (Línea Nacional)', [
    ['8550', 'Batiente con venas', 'marco-batiente', dim('1.670"', '[42.42 mm]', '1.000"', '[25.40 mm]'), 'Marco / contramarco batiente principal con venas Serie Puerta Nacional (3 piezas: 1 cabezal + 2 laterales, sin riel inferior)'],
    ['8570', 'Batiente', 'marco-batiente', dim('1.670"', '[42.42 mm]', '1.476"', '[37.50 mm]'), 'Opción de marco batiente reforzado alto peralte Serie Puerta Nacional'],
    ['5844', 'Batiente', 'marco-batiente', dim('2.000"', '[50.80 mm]', '0.813"', '[20.65 mm]'), 'Opción de marco batiente estándar 2" Serie Puerta Nacional'],
    ['9204', 'Cerco Chapa', 'cerco', dim('1.750"', '[44.45 mm]', '2.121"', '[53.87 mm]'), 'Cerco chapa vertical de hoja Serie Puerta Nacional (2 piezas verticales)'],
    ['9207', 'Cabezal', 'zoclo', dim('1.687"', '[42.85 mm]', '2.062"', '[52.37 mm]'), 'Cabezal horizontal superior de hoja Serie Puerta Nacional (1 pieza superior)'],
    ['9187', 'Zoclo', 'zoclo', dim('1.687"', '[42.85 mm]', '3.125"', '[79.38 mm]'), 'Zoclo inferior reforzado de hoja Serie Puerta Nacional (1 pieza inferior)'],
    ['9183', 'Intermedio', 'union', dim('1.687"', '[42.85 mm]', '1.687"', '[42.85 mm]'), 'Intermedio / travesaño horizontal central Serie Puerta Nacional'],
    ['6370', 'Junquillo', 'junquillo', dim('0.575"', '[14.61 mm]', '0.687"', '[17.45 mm]'), 'Junquillo perimetral de acristalamiento / duela Serie Puerta Nacional'],
    ['9184', 'Remate', 'marco-batiente', dim('1.687"', '[42.85 mm]', '1.687"', '[42.85 mm]'), 'Perfil remate perimetral Serie Puerta Nacional'],
  ]),

  // -------------------------------------------------------------------------
  // 10B. PUERTA BATIENTE NACIONAL SERIE 3" (4 PERFILES OFICIALES EXCLUSIVOS)
  // -------------------------------------------------------------------------
  ...buildExtMetNacional(PUERTA_BATIENTE_SERIE_3_SERIE_LABEL, [
    ['8550', 'Batiente con venas', 'marco-batiente', dim('1.670"', '[42.42 mm]', '1.000"', '[25.40 mm]'), 'Marco fijo en 3 piezas: 2 jambas + 1 cabezal, sin riel inferior · Puerta Batiente Nacional Serie 3"'],
    ['9236', 'Cerco Chapa', 'cerco', dim('2.157"', '[54.79 mm]', '1.072"', '[27.23 mm]'), 'Largueros laterales verticales de la hoja (bisagras y chapa) · Puerta Batiente Nacional Serie 3"'],
    ['7842', 'Zoclo Puerta', 'zoclo', dim('1.000"', '[25.40 mm]', '3.000"', '[76.20 mm]'), 'Travesaños horizontales de la hoja: cabezal superior y zoclo inferior · Puerta Batiente Nacional Serie 3"'],
    ['9082', 'Intermedio', 'union', dim('1.000"', '[25.40 mm]', '1.415"', '[35.94 mm]'), 'Divisor intermedio para puertas seccionadas con vidrio, duela o plástico · Puerta Batiente Nacional Serie 3"'],
  ]),

  // -------------------------------------------------------------------------
  // 11. VENTILA PROYECCIÓN (LÍNEA NACIONAL)
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Ventila Proyección (Línea Nacional)', [
    ['8936', 'Marco', 'marco-batiente', dim('2.000"', '[50.80 mm]', '2.081"', '[52.86 mm]'), 'Marco perimetral ventana proyección 2"'],
    ['8937', 'Contramarco', 'marco-batiente', dim('2.000"', '[50.80 mm]', '1.844"', '[46.84 mm]'), 'Contramarco hoja abatible / proyección'],
    ['8939', 'Junquillo', 'junquillo', dim('1.375"', '[34.93 mm]', '0.745"', '[18.92 mm]'), 'Junquillo acristalamiento ventila proyección'],
  ]),

  // -------------------------------------------------------------------------
  // 12. MOSQUITEROS (LÍNEA NACIONAL)
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Mosquiteros (Línea Nacional)', [
    ['6533', 'Mosquitero Horizontal', 'mosquitero', dim('0.500"', '[12.70 mm]', '1.750"', '[44.45 mm]'), 'Perfil horizontal de bastidor mosquitero'],
    ['6534', 'Mosquitero Vertical', 'mosquitero', dim('0.625"', '[15.88 mm]', '1.750"', '[44.45 mm]'), 'Perfil vertical de bastidor mosquitero'],
    ['10358', 'Mosquitero Universal', 'mosquitero', dim('0.625"', '[15.88 mm]', '1.500"', '[38.10 mm]'), 'Perfil universal perimetral para mosquitero'],
    ['5377', 'Mosquitero Ligero', 'mosquitero', dim('0.616"', '[15.65 mm]', '0.230"', '[5.84 mm]'), 'Perfil mosquitero ligero con ranura para vinil'],
    ['7333', 'Mosquitero', 'mosquitero', dim('0.956"', '[24.28 mm]', '0.228"', '[5.79 mm]'), 'Perfil mosquitero plano ancho con canal de malla'],
  ]),

  // -------------------------------------------------------------------------
  // 13. LÍNEA SIFÓN
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Línea Sifón', [
    ['9112', 'Junquillo', 'junquillo', dim('1.270"', '[32.26 mm]', '0.750"', '[19.05 mm]'), 'Junquillo de acristalamiento Línea Sifón'],
    ['10554', 'Mosquitero', 'mosquitero', dim('0.463"', '[11.76 mm]', '0.470"', '[11.94 mm]'), 'Perfil mosquitero compacto Línea Sifón'],
    ['10465', 'Cabezal Escalonado', 'escalonado', dim('3.000"', '[76.20 mm]', '3.615"', '[91.83 mm]'), 'Cabezal escalonado estructural Línea Sifón'],
    ['10466', 'Jaladera', 'cerco', dim('1.000"', '[25.40 mm]', '3.503"', '[88.98 mm]'), 'Perfil vertical jaladera integrada Línea Sifón'],
    ['10697', 'Cabezal Liso', 'cabezal', dim('3.000"', '[76.20 mm]', '4.260"', '[108.20 mm]'), 'Cabezal liso de gran peralte Línea Sifón'],
    ['10467', 'Repizón', 'goteron', dim('3.000"', '[76.20 mm]', '3.781"', '[96.04 mm]'), 'Repizón botaguas inferior Línea Sifón'],
  ]),

  // -------------------------------------------------------------------------
  // 14. PORTAVIDRIOS Y VITRINAS
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Portavidrios y Vitrinas', [
    ['3316', 'Riel Vitrina', 'riel', dim('1.000"', '[25.40 mm]', '0.250"', '[6.35 mm]'), 'Riel inferior doble vía para cristal de vitrina'],
    ['3358', 'Zapata Vitrina', 'portavidrio', dim('0.450"', '[11.43 mm]', '1.286"', '[32.66 mm]'), 'Zapata portacristal corrediza para vitrina'],
    ['3329', 'Guía Vitrina', 'cabezal', dim('1.000"', '[25.40 mm]', '0.530"', '[13.46 mm]'), 'Guía superior doble canal para vitrina'],
    ['7013', 'Portavidrio', 'portavidrio', dim('0.937"', '[23.80 mm]', '0.500"', '[12.70 mm]'), 'Perfil U portavidrio de sujeción perimetral'],
    ['7014', 'Junquillo', 'junquillo', dim('0.435"', '[11.05 mm]', '0.437"', '[11.10 mm]'), 'Junquillo ligero para vitrina y portavidrio'],
  ]),

  // -------------------------------------------------------------------------
  // 15. ÁNGULOS, TEES Y SOLERAS
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Ángulos, Tees y Soleras', [
    ['1301', 'Ángulo de 1/2" x 0.050"', 'angulo', dim('0.500"', '[12.70 mm]', '0.500"', '[12.70 mm]'), 'Ángulo de lados iguales 1/2" calibre 0.050"'],
    ['1303', 'Ángulo de 3/4" x 0.050"', 'angulo', dim('0.750"', '[19.05 mm]', '0.750"', '[19.05 mm]'), 'Ángulo de lados iguales 3/4" calibre 0.050"'],
    ['1324', 'Ángulo de 1" x 0.050"', 'angulo', dim('1.000"', '[25.40 mm]', '1.000"', '[25.40 mm]'), 'Ángulo de lados iguales 1" calibre 0.050"'],
    ['1360', 'Ángulo de 1" x 1/2"', 'angulo', dim('0.500"', '[12.70 mm]', '1.000"', '[25.40 mm]'), 'Ángulo de lados desiguales 1" × 1/2"'],
    ['1361', 'Ángulo de 1 1/4" x 1/2"', 'angulo', dim('0.500"', '[12.70 mm]', '1.250"', '[31.75 mm]'), 'Ángulo de lados desiguales 1 1/4" × 1/2"'],
    ['1311', 'Ángulo de 1 1/2" x 1/8"', 'angulo', dim('1.500"', '[38.10 mm]', '1.500"', '[38.10 mm]'), 'Ángulo estructural 1 1/2" espesor 1/8"'],
    ['1314', 'Ángulo de 1 1/2" x 3/16"', 'angulo', dim('1.500"', '[38.10 mm]', '1.500"', '[38.10 mm]'), 'Ángulo estructural reforzado 1 1/2" espesor 3/16"'],
    ['8', 'Ángulo de 2" x 2" x 1/8"', 'angulo', dim('2.000"', '[50.80 mm]', '2.000"', '[50.80 mm]'), 'Ángulo estructural 2" × 2" espesor 1/8"'],
    ['1206', 'Solera de 1" x 1/8"', 'solera', dim('1.000"', '[25.40 mm]', '0.125"', '[3.18 mm]'), 'Solera plana de aluminio 1" × 1/8"'],
    ['1613', 'Tee Ligera de 1"', 'tee', dim('1.000"', '[25.40 mm]', '1.000"', '[25.40 mm]'), 'Perfil Tee ligera 1" × 1"'],
    ['5687', 'Tee de 3/4"', 'tee', dim('0.750"', '[19.05 mm]', '0.750"', '[19.05 mm]'), 'Perfil Tee estándar 3/4" × 3/4"'],
  ]),

  // -------------------------------------------------------------------------
  // 16. DUELAS Y MOLDURAS
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Duelas y Molduras', [
    ['6617', 'Duela Lisa', 'duela', dim('5.718"', '[145.24 mm]', '0.240"', '[6.10 mm]'), 'Duela lisa machihembrada para puertas y portones'],
    ['6775', 'Duela Entrecalle', 'duela', dim('4.750"', '[120.65 mm]', '0.197"', '[5.00 mm]'), 'Duela arquitectónica con entrecalle decorativa'],
    ['8380', 'Duela Graficada', 'duela', dim('5.627"', '[142.93 mm]', '1.202"', '[30.53 mm]'), 'Duela tubular graficada de alto peralte'],
    ['11128', 'Duela Ondulada', 'duela', dim('5.688"', '[144.47 mm]', '0.200"', '[5.08 mm]'), 'Duela ondulada decorativa para tableros y portones'],
    ['033', 'Moldura', 'moldura', dim('1.800"', '[45.72 mm]', '0.748"', '[19.00 mm]'), 'Moldura arquitectónica de remate perimetral'],
    ['3160', 'Pecho Paloma', 'moldura', dim('0.917"', '[23.29 mm]', '0.548"', '[13.92 mm]'), 'Moldura decorativa perfil pecho paloma'],
    ['3188', 'Pisa Alfombra', 'moldura', dim('1.440"', '[36.59 mm]', '0.178"', '[4.52 mm]'), 'Moldura transición pisa alfombra de piso'],
  ]),

  // -------------------------------------------------------------------------
  // 17. PASAMANOS Y ZOCLOS HERCULITE
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Pasamanos y Zoclos Herculite', [
    ['23896', 'Pasamanos Redondo 2"', 'tubo-redondo', dimDia('2.360"', '[59.94 mm]'), 'Pasamanos tubular redondo 2" para barandales'],
    ['2830', 'Pasamanos Redondo 3"', 'tubo-redondo', dimDia('3.000"', '[76.20 mm]'), 'Pasamanos tubular redondo 3" de uso comercial'],
    ['2121', 'Tubo Redondo de 1"', 'tubo-redondo', dimDia('1.000"', '[25.40 mm]'), 'Tubo redondo 1" para barandales y jaladeras'],
    ['2840', 'Pasamanos Redondo 4"', 'tubo-redondo', dimDia('4.000"', '[101.60 mm]'), 'Pasamanos tubular redondo monumental 4"'],
    ['8327', 'Zoclo Herculite 1/2"', 'zoclo-herculite', dim('1.750"', '[44.45 mm]', '3.375"', '[85.73 mm]'), 'Zoclo Herculite para cristal templado de 1/2" (12 mm)'],
    ['28009', 'Zoclo para Pasamanos', 'zoclo-herculite', dim('3.615"', '[91.82 mm]', '4.000"', '[101.60 mm]'), 'Zoclo estructural base de piso para barandal de vidrio'],
    ['9366', 'Pasamanos Ovalado', 'pasamanos-oval', dim('2.875"', '[73.03 mm]', '0.960"', '[24.38 mm]'), 'Pasamanos ergonómico sección ovalada'],
    ['1216', 'Solera de 2" x 3/16"', 'solera', dim('2.000"', '[50.80 mm]', '0.187"', '[4.75 mm]'), 'Solera estructural de fijación 2" × 3/16"'],
  ]),

  // -------------------------------------------------------------------------
  // 18. LOUVER, REPIZONES Y CELOSÍAS
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Louver, Repizones y Celosías', [
    ['7671', 'Repizón', 'goteron', dim('5.004"', '[127.10 mm]', '0.770"', '[19.56 mm]'), 'Repizón exterior ancho con goterón integrado'],
    ['6053', 'Louver', 'louver', dim('1.965"', '[49.90 mm]', '2.780"', '[70.60 mm]'), 'Tableta louver arquitectónica de ventilación'],
    ['6060', 'Louver Redondeada', 'louver', dim('3.150"', '[80.00 mm]', '3.346"', '[85.00 mm]'), 'Louver aerodinámica redondeada para fachada'],
    ['7794', 'Cabezal Celosía', 'cabezal', dim('3.186"', '[80.92 mm]', '1.526"', '[38.76 mm]'), 'Cabezal superior para ventana de celosía'],
    ['7795', 'Repizón Celosía', 'goteron', dim('2.824"', '[71.74 mm]', '1.156"', '[29.37 mm]'), 'Repizón inferior con pendiente para celosía'],
    ['G-28', 'Celosía de Lujo', 'celosia', undefined, 'Juego mecanismo / perfil celosía de lujo (tramo 6.05 m)', 'Tramo 6.05 m'],
    ['G-457', 'Celosía Económica', 'celosia', undefined, 'Juego mecanismo / perfil celosía económica (tramo 6.05 m)', 'Tramo 6.05 m'],
  ]),

  // -------------------------------------------------------------------------
  // 19. TUBOS CUADRADOS Y RECTANGULARES
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Tubos Cuadrados y Rectangulares', [
    ['2350', 'Tubo Cuadrado 1/2"', 'tubo-cuadrado', dim('0.500"', '[12.70 mm]', '0.500"', '[12.70 mm]'), 'Tubo cuadrado 1/2" × 1/2"'],
    ['2351', 'Tubo Cuadrado 3/4"', 'tubo-cuadrado', dim('0.750"', '[19.05 mm]', '0.750"', '[19.05 mm]'), 'Tubo cuadrado 3/4" × 3/4"'],
    ['2362', 'Tubo Cuadrado 1"', 'tubo-cuadrado', dim('1.000"', '[25.40 mm]', '1.000"', '[25.40 mm]'), 'Tubo cuadrado 1" × 1"'],
    ['11154', 'Tubo Cuadrado 1 1/4"', 'tubo-cuadrado', dim('1.250"', '[31.75 mm]', '1.250"', '[31.75 mm]'), 'Tubo cuadrado 1 1/4" × 1 1/4"'],
    ['11067', 'Tubo Cuadrado 1 1/2"', 'tubo-cuadrado', dim('1.500"', '[38.10 mm]', '1.500"', '[38.10 mm]'), 'Tubo cuadrado 1 1/2" × 1 1/2"'],
    ['11093', 'Tubo Cuadrado 1 3/4"', 'tubo-cuadrado', dim('1.750"', '[44.45 mm]', '1.750"', '[44.45 mm]'), 'Tubo cuadrado 1 3/4" × 1 3/4"'],
    ['2356', 'Tubo Cuadrado 2"', 'tubo-cuadrado', dim('2.000"', '[50.80 mm]', '2.000"', '[50.80 mm]'), 'Tubo cuadrado estructural 2" × 2"'],
    ['2500', 'Tubo Rectangular 1" x 1/2"', 'tubo-rectangular', dim('1.000"', '[25.40 mm]', '0.500"', '[12.70 mm]'), 'Tubo rectangular 1" × 1/2"'],
    ['11086', 'Tubo Rectangular 1 1/2" x 3/4"', 'tubo-rectangular', dim('1.500"', '[38.10 mm]', '0.750"', '[19.05 mm]'), 'Tubo rectangular 1 1/2" × 3/4"'],
    ['11121', 'Tubo Rectangular 2" x 1"', 'tubo-rectangular', dim('2.000"', '[50.80 mm]', '1.000"', '[25.40 mm]'), 'Tubo rectangular 2" × 1"'],
    ['11099', 'Tubo Rectangular 2 1/2" x 1 1/4"', 'tubo-rectangular', dim('2.500"', '[63.50 mm]', '1.250"', '[31.75 mm]'), 'Tubo rectangular 2 1/2" × 1 1/4"'],
    ['2520', 'Tubo Rectangular 4" x 1 3/4"', 'tubo-rectangular', dim('4.000"', '[101.60 mm]', '1.750"', '[44.45 mm]'), 'Tubo rectangular estructural 4" × 1 3/4"'],
    ['2516', 'Tubo Rectangular 3" x 1"', 'tubo-rectangular', dim('3.000"', '[76.20 mm]', '1.000"', '[25.40 mm]'), 'Tubo rectangular 3" × 1"'],
    ['11084', 'Tubo Rectangular 3" x 1 1/2"', 'tubo-rectangular', dim('3.000"', '[76.20 mm]', '1.500"', '[38.10 mm]'), 'Tubo rectangular 3" × 1 1/2"'],
    ['11122', 'Tubo Rectangular 3" x 1 3/4"', 'tubo-rectangular', dim('3.000"', '[76.20 mm]', '1.750"', '[44.45 mm]'), 'Tubo rectangular 3" × 1 3/4"'],
  ]),

  // -------------------------------------------------------------------------
  // 20. FACHADA SERIE COMERCIAL Y UNITIZADA 350
  // -------------------------------------------------------------------------
  ...buildExtMetNacional('Fachada Serie Comercial y Unitizada 350', [
    ['11417', 'Básico Abierto', 'fachada', dim('2.500"', '[63.50 mm]', '3.420"', '[86.87 mm]'), 'Poste / travesaño básico abierto fachada integral'],
    ['14738', 'Básico Cerrado', 'fachada', dim('2.500"', '[63.50 mm]', '3.875"', '[98.43 mm]'), 'Poste básico cerrado de alta inercia para fachada'],
    ['5472', 'Tapa Interior Básico', 'tapa', dim('2.500"', '[63.50 mm]', '0.908"', '[23.06 mm]', 'Ceja 0.380" [9.65 mm]'), 'Tapa interior para básico fachada (ceja 0.380" [9.65 mm])'],
    ['10581', 'Básico', 'fachada', dim('2.500"', '[63.50 mm]', '3.535"', '[89.79 mm]'), 'Perfil básico estructural fachada comercial'],
    ['10582', 'Básico Fachada Doble Vidrio', 'fachada', dim('2.500"', '[63.50 mm]', '4.246"', '[107.84 mm]'), 'Básico fachada diseñado para doble acristalamiento (Duovent)'],
    ['11286', 'Mulión Fachada', 'tapa', dim('2.500"', '[63.50 mm]', '0.403"', '[10.24 mm]'), 'Mulión presor exterior de sujeción en fachada'],
    ['11163', 'Tapa Exterior Fachada', 'tapa-lisa', dim('2.500"', '[63.50 mm]', '0.510"', '[12.95 mm]'), 'Tapa clip exterior vista para fachada comercial'],
    ['51521', 'Tubo Rectangular 4" x 1 3/4" con Ceja', 'fachada', dim('1.750"', '[44.45 mm]', '4.500"', '[114.30 mm]'), 'Tubo rectangular estructural 4" × 1 3/4" con ceja para fachada'],
    ['14668', 'Básico para Fachada', 'fachada', dim('2.500"', '[63.50 mm]', '5.325"', '[135.27 mm]'), 'Básico de gran peralte 5.325" para claros altos en fachada'],
    ['4129', 'Básico Abierto 4"', 'fachada', dim('2.500"', '[63.50 mm]', '3.983"', '[101.18 mm]'), 'Básico abierto 4" fachada comercial'],
    ['4131', 'Básico Cerrado 4"', 'fachada', dim('2.500"', '[63.50 mm]', '4.000"', '[101.60 mm]'), 'Básico cerrado tubular 4" fachada comercial'],
    ['4130', 'Tapa Básico', 'tapa-lisa', dim('2.467"', '[62.66 mm]', '0.324"', '[8.23 mm]'), 'Tapa clip para básico 4" fachada comercial'],
    ['14739', 'Básico con Ceja de 6"', 'fachada', dim('2.500"', '[63.50 mm]', '6.025"', '[153.04 mm]'), 'Básico monumental con ceja de 6" para muros cortina'],
    ['5231', 'Perfil Macho Unitizada 350', 'fachada-macho', dim('2.072"', '[52.63 mm]', '6.169"', '[156.70 mm]'), 'Montante macho acoplable para fachada Unitizada 350'],
    ['5232', 'Perfil Hembra Unitizada 350', 'fachada-hembra', dim('1.140"', '[28.96 mm]', '6.169"', '[156.70 mm]'), 'Montante hembra receptor para fachada Unitizada 350'],
  ]),
];
