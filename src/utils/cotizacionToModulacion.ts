import {
  AjusteDescuentosConfig,
  AperturaVentanaId,
  calcularDespiece,
  COLORES_CONFIG,
  ColorId,
  getToleranciasDefaultParaLinea,
  LINEAS_CONFIG,
  LineaId,
  PartidaObra,
  ToleranciasCorte,
  VIDRIOS_CONFIG,
  VidrioId,
} from './alumineroLogic';
import {
  buildPresupuestoInteractivoFromHoja,
  PresupuestoInteractivoDoc,
  PresupuestoInteractivoPartida,
} from './presupuestoInteractivo';
import { canPartidaSwitchCorredizaProyeccion } from './presupuestoAcabadosLogic';
import type { CotizacionGuardada, HojaState, TallerConfig } from './storageHelpers';

function normText(v?: string | null): string {
  return String(v || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function resolveColorIdFromLabel(
  label?: string | null,
  fallback: ColorId = 'natural'
): ColorId {
  const n = normText(label);
  if (!n) return fallback;
  if (n in COLORES_CONFIG) return n as ColorId;
  for (const [id, cfg] of Object.entries(COLORES_CONFIG) as Array<[ColorId, { nombre: string }]>) {
    const cfgName = normText(cfg.nombre);
    if (cfgName === n || n.includes(cfgName) || cfgName.includes(n)) {
      return id;
    }
  }
  if (n.includes('negro')) return 'negro';
  if (n.includes('blanco')) return 'blanco';
  if (n.includes('madera') || n.includes('nogal')) return 'madera';
  if (n.includes('natural')) return 'natural';
  return fallback;
}

export function resolveVidrioIdFromLabel(
  label?: string | null,
  fallback: VidrioId = 'claro6'
): VidrioId {
  const n = normText(label);
  if (!n) return fallback;
  if (n in VIDRIOS_CONFIG) return n as VidrioId;
  for (const [id, cfg] of Object.entries(VIDRIOS_CONFIG) as Array<[VidrioId, { nombre: string }]>) {
    const cfgName = normText(cfg.nombre);
    if (cfgName === n || n.includes(cfgName) || cfgName.includes(n)) {
      return id;
    }
  }
  if (n.includes('tintex') || n.includes('verde')) return 'tintex6';
  if (n.includes('filtrasol') || n.includes('humo') || n.includes('gris')) return 'filtrasol6';
  if (n.includes('claro') && n.includes('4')) return 'claro4';
  if (n.includes('claro')) return 'claro6';
  return fallback;
}

export function resolveAperturaFromLabel(
  label?: string | null,
  fallback: AperturaVentanaId = 'corrediza'
): { apertura: AperturaVentanaId; dobleCorrediza?: boolean } {
  const n = normText(label);
  if (!n) return { apertura: fallback };
  if (n.includes('doble corrediza') || n.includes('x-x') || n.includes('2 hojas corredizas')) {
    return { apertura: 'corrediza', dobleCorrediza: true };
  }
  if (n.includes('proyeccion') || n.includes('abatible')) {
    return { apertura: 'proyeccion', dobleCorrediza: false };
  }
  if (n.includes('fija') && !n.includes('corrediz')) {
    return { apertura: 'fija', dobleCorrediza: false };
  }
  if (n.includes('corrediz')) {
    return { apertura: 'corrediza', dobleCorrediza: false };
  }
  return { apertura: fallback };
}

function parseMedidasCm(medidas: string): { anchoCm: number; altoCm: number } {
  const match = String(medidas || '').match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i);
  if (!match) return { anchoCm: 120, altoCm: 100 };
  const w = Number(match[1]);
  const h = Number(match[2]);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return { anchoCm: 120, altoCm: 100 };
  }
  // If meters (e.g. 1.20 x 1.00 m), convert to cm
  if (/\bm\b/i.test(medidas) && !/cm/i.test(medidas) && w < 20 && h < 20) {
    return { anchoCm: Math.round(w * 100), altoCm: Math.round(h * 100) };
  }
  return { anchoCm: w, altoCm: h };
}

function guessLineaFromText(text?: string | null): LineaId {
  const n = normText(text);
  if (n.includes('serie 1400') || n.includes('1400')) return '1400';
  if (n.includes('2500')) return 'euroalum-2500';
  if (n.includes('2800')) return 'euroalum-2800';
  if (n.includes('3800')) return 'euroalum-3800';
  if (n.includes('europea') && n.includes('puerta')) return 'puerta-europea';
  if (n.includes('europea')) return 'europea';
  if (n.includes('2"') || n.includes('linea 2') || n.includes('serie 2')) {
    return n.includes('puerta') ? 'puerta-2' : '2';
  }
  if (n.includes('cancel') || n.includes('bano')) return 'cancel-bano';
  if (n.includes('mosquitero') || n.includes('mosq')) return 'mosq-corredizo';
  if (n.includes('puerta')) return 'puerta-abatible';
  return '3';
}

function reconstructPartidaFromInteractive(
  item: PresupuestoInteractivoPartida,
  idx: number,
  ajusteDescuentos?: Partial<AjusteDescuentosConfig>
): PartidaObra {
  const { anchoCm, altoCm } = parseMedidasCm(item.medidas);
  const linea = guessLineaFromText(`${item.lineaNombre || ''} ${item.titulo} ${item.detalle}`);
  const color = resolveColorIdFromLabel(item.colorInicial || item.detalle, 'natural');
  const vidrio = resolveVidrioIdFromLabel(item.vidrioInicial || item.detalle, 'claro6');
  const aperturaRes = resolveAperturaFromLabel(item.aperturaInicial || item.detalle, 'corrediza');
  const cantidad = Math.max(1, Math.round(Number(item.cantidad) || 1));
  const tolerancias = getToleranciasDefaultParaLinea(linea);

  const despiece = calcularDespiece({
    linea,
    anchoCm,
    altoCm,
    color,
    vidrio,
    hojas: 2,
    apertura: aperturaRes.apertura,
    dobleCorrediza: aperturaRes.dobleCorrediza,
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad,
    tolerancias,
    ajusteDescuentos,
  });

  return {
    id: item.id || `cot-part-${idx + 1}`,
    categoria: LINEAS_CONFIG[linea]?.categoria || 'ventanas',
    linea,
    area: item.titulo || `Partida ${idx + 1}`,
    etiqueta: item.titulo || `Partida ${idx + 1}`,
    anchoCm,
    altoCm,
    color,
    vidrio,
    hojas: 2,
    apertura: aperturaRes.apertura,
    ...(aperturaRes.dobleCorrediza ? { dobleCorrediza: true, configuracionHojas: 'dos-corredizas' as const } : {}),
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad,
    modoPrecio: 'm2',
    precioInput: Number(item.precioUnitario) || 0,
    cobrarMinM2: false,
    extraPct: 0,
    totalLinea: Number(item.totalLinea) || 0,
    despiece,
  };
}

/**
 * Toma una cotización del historial (y opcionalmente su documento interactivo local) y devuelve
 * las partidas listas para Modulación y Corte (optimizador de tramos de 6.10 m), aplicando
 * automáticamente los acabados elegidos por el cliente (color, vidrio y apertura).
 */
export function buildPartidasForModulacionFromCotizacion(params: {
  cotizacion: CotizacionGuardada;
  interactiveDoc?: PresupuestoInteractivoDoc | null;
  toleranciasPorLinea?: Partial<Record<LineaId, ToleranciasCorte>>;
  ajusteDescuentos?: Partial<AjusteDescuentosConfig>;
}): {
  partidas: PartidaObra[];
  acabadosAplicados: {
    colorLabel?: string;
    vidrioLabel?: string;
    aperturaLabel?: string;
  } | null;
} {
  const { cotizacion, interactiveDoc, toleranciasPorLinea, ajusteDescuentos } = params;
  const acabados = cotizacion.acabadosSeleccionados || interactiveDoc?.acabadosSeleccionados || null;

  const basePartidas: PartidaObra[] =
    Array.isArray(cotizacion.partidas) && cotizacion.partidas.length > 0
      ? cotizacion.partidas
      : Array.isArray(interactiveDoc?.partidas) && interactiveDoc.partidas.length > 0
        ? interactiveDoc.partidas.map((item, idx) =>
            reconstructPartidaFromInteractive(item, idx, ajusteDescuentos)
          )
        : [];

  if (basePartidas.length === 0) {
    return { partidas: [], acabadosAplicados: acabados };
  }

  const mapped = basePartidas.map((p) => {
    const nextColor = acabados?.colorLabel
      ? resolveColorIdFromLabel(acabados.colorLabel, p.color)
      : p.color;
    const nextVidrio = acabados?.vidrioLabel
      ? resolveVidrioIdFromLabel(acabados.vidrioLabel, p.vidrio)
      : p.vidrio;
    const canSwitchApertura = canPartidaSwitchCorredizaProyeccion({
      apertura: p.apertura,
      categoria: p.categoria,
      lineaId: p.linea,
      titulo: p.etiqueta || p.area,
    });
    const aperturaPatch =
      canSwitchApertura && acabados?.aperturaLabel
        ? resolveAperturaFromLabel(acabados.aperturaLabel, p.apertura)
        : { apertura: p.apertura, dobleCorrediza: p.dobleCorrediza };
    const nextApertura = aperturaPatch.apertura;
    const nextDobleCorrediza =
      aperturaPatch.dobleCorrediza !== undefined ? aperturaPatch.dobleCorrediza : p.dobleCorrediza;
    const nextConfigHojas =
      nextDobleCorrediza
        ? ('dos-corredizas' as const)
        : nextApertura === 'corrediza' && p.configuracionHojas === 'dos-corredizas'
          ? ('fijo-corredizo' as const)
          : p.configuracionHojas;

    const tolerancias =
      toleranciasPorLinea?.[p.linea] || getToleranciasDefaultParaLinea(p.linea);

    const despiece = calcularDespiece({
      linea: p.linea,
      anchoCm: p.anchoCm,
      altoCm: p.altoCm,
      color: nextColor,
      vidrio: nextVidrio,
      relleno: p.relleno,
      hojas: p.hojas,
      apertura: nextApertura,
      configuracionHojas: nextConfigHojas,
      dobleCorrediza: nextDobleCorrediza,
      sentidoPuerta: p.sentidoPuerta,
      puertaIntermedio: p.puertaIntermedio,
      puertaEconomica: p.puertaEconomica,
      cancelEstilo: p.cancelEstilo,
      invertido: p.invertido,
      cantidad: p.cantidad,
      herrajesAdicionales: p.herrajesAdicionales,
      fijoSuperior: p.fijoSuperior,
      fijoInferior: p.fijoInferior,
      fijoIzquierdo: p.fijoIzquierdo,
      fijoDerecho: p.fijoDerecho,
      usarZocloArribaAbajoL3: p.usarZocloArribaAbajoL3,
      ajusteDescuentos,
      tolerancias,
    });

    return {
      ...p,
      color: nextColor,
      vidrio: nextVidrio,
      apertura: nextApertura,
      configuracionHojas: nextConfigHojas,
      dobleCorrediza: nextDobleCorrediza,
      despiece,
    };
  });

  return {
    partidas: mapped,
    acabadosAplicados: acabados
      ? {
          colorLabel: acabados.colorLabel,
          vidrioLabel: acabados.vidrioLabel,
          aperturaLabel: acabados.aperturaLabel,
        }
      : null,
  };
}

/**
 * Construye un PresupuestoInteractivoDoc válido para subir a Firestore a partir de una
 * CotizacionGuardada en cola offline que todavía no tenía documento interactivo local.
 */
export function buildPresupuestoInteractivoFromCotizacionGuardada(params: {
  cotizacion: CotizacionGuardada;
  taller: TallerConfig;
  deviceId: string;
  ownerUid?: string;
}): PresupuestoInteractivoDoc {
  const { cotizacion, taller, deviceId, ownerUid } = params;
  const partidas = Array.isArray(cotizacion.partidas) ? cotizacion.partidas : [];
  const hojaSynth: HojaState = {
    proyecto: cotizacion.cliente || 'Cliente General',
    clienteTel: cotizacion.telefono || '',
    clienteDir: cotizacion.direccion || '',
    partidas,
    descuentoPct: cotizacion.descuentoPct ?? 0,
    incluirIva: cotizacion.incluirIva ?? false,
    anticipoPct: cotizacion.anticipoPct ?? 50,
    vigenciaDias: cotizacion.vigenciaDias ?? 15,
    tiempoEntrega: cotizacion.tiempoEntrega || '5 a 7 días hábiles',
  };
  const subtotal =
    partidas.length > 0
      ? partidas.reduce((acc, p) => acc + (Number(p.totalLinea) || 0), 0)
      : Number(cotizacion.total) || 0;
  const descuentoVal =
    cotizacion.descuentoPct && cotizacion.descuentoPct > 0
      ? subtotal * (cotizacion.descuentoPct / 100)
      : 0;
  const baseIva = Math.max(0, subtotal - descuentoVal);
  const ivaVal = cotizacion.incluirIva ? baseIva * 0.16 : 0;
  const total = Number(cotizacion.total) || baseIva + ivaVal;

  const doc = buildPresupuestoInteractivoFromHoja({
    folio: cotizacion.folio,
    hoja: hojaSynth,
    taller,
    id: cotizacion.presupuestoInteractivoId,
    deviceId,
    ownerUid,
    now: cotizacion.createdAt || Date.now(),
  });

  return {
    ...doc,
    subtotal: partidas.length > 0 ? doc.subtotal : subtotal,
    descuentoVal: partidas.length > 0 ? doc.descuentoVal : descuentoVal,
    ivaVal: partidas.length > 0 ? doc.ivaVal : ivaVal,
    total: partidas.length > 0 ? doc.total : total,
    fechaLabel: cotizacion.fecha || doc.fechaLabel,
  };
}
