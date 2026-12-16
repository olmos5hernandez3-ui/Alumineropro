import {
  calcularCotizacion,
  calcularDespiece,
  getRellenoPrecioM2,
  getToleranciasDefaultParaLinea,
  LINEAS_CONFIG,
  PartidaObra,
} from './alumineroLogic';
import {
  buildPartidasForModulacionFromCotizacion,
  buildPresupuestoInteractivoFromCotizacionGuardada,
} from './cotizacionToModulacion';
import {
  buildInteractiveQuoteShareUrl,
  generatePresupuestoInteractivoId,
  PresupuestoInteractivoDoc,
} from './presupuestoInteractivo';
import { buildAcabadosConfigFromTaller } from './presupuestoAcabadosLogic';
import type {
  ContratoClienteInfo,
  CotizacionGuardada,
  HojaState,
  TallerConfig,
} from './storageHelpers';

const DAY_MS = 24 * 60 * 60 * 1000;

export function formatFechaDdMmYyyy(ms: number): string {
  const d = new Date(ms);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function parseFechaDdMmYyyyToMs(fecha?: string | null): number | null {
  const raw = String(fecha || '').trim();
  if (!raw) return null;
  const match = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 2000 && year <= 2100) {
      return new Date(year, month - 1, day, 12, 0, 0, 0).getTime();
    }
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export interface CotizacionVigenciaStatus {
  vencidaOMasDe8Dias: boolean;
  diasTranscurridos: number;
  vigenciaDias: number;
  fechaBaseMs: number;
}

/**
 * Evalúa si una cotización del historial tiene más de 8 días o excedió su vigencia
 * configurada (para ofrecer renovación automática de +8 días antes de reenviar).
 */
export function getCotizacionVigenciaStatus(
  cotizacion: Pick<CotizacionGuardada, 'fecha' | 'createdAt' | 'updatedAt' | 'vigenciaDias'>,
  interactiveDoc?: Pick<PresupuestoInteractivoDoc, 'fechaLabel' | 'createdAt' | 'updatedAt' | 'vigenciaDias'> | null,
  now = Date.now()
): CotizacionVigenciaStatus {
  const candidates = [
    typeof cotizacion.updatedAt === 'number' && Number.isFinite(cotizacion.updatedAt) && cotizacion.updatedAt > 0
      ? cotizacion.updatedAt
      : null,
    typeof interactiveDoc?.updatedAt === 'number' && Number.isFinite(interactiveDoc.updatedAt) && interactiveDoc.updatedAt > 0
      ? interactiveDoc.updatedAt
      : null,
    typeof cotizacion.createdAt === 'number' && Number.isFinite(cotizacion.createdAt) && cotizacion.createdAt > 0
      ? cotizacion.createdAt
      : null,
    typeof interactiveDoc?.createdAt === 'number' && Number.isFinite(interactiveDoc.createdAt) && interactiveDoc.createdAt > 0
      ? interactiveDoc.createdAt
      : null,
    parseFechaDdMmYyyyToMs(cotizacion.fecha),
    parseFechaDdMmYyyyToMs(interactiveDoc?.fechaLabel),
  ].filter((v): v is number => v !== null);

  const fechaBaseMs = candidates.length > 0 ? Math.max(...candidates) : now;
  const diasTranscurridos = Math.max(0, Math.floor((now - fechaBaseMs) / DAY_MS));
  const rawVigencia = cotizacion.vigenciaDias ?? interactiveDoc?.vigenciaDias ?? 8;
  const vigenciaDias = Math.max(1, Math.min(90, Math.round(Number(rawVigencia) || 8)));
  const vencidaOMasDe8Dias = diasTranscurridos >= 8 || diasTranscurridos >= vigenciaDias;

  return {
    vencidaOMasDe8Dias,
    diasTranscurridos,
    vigenciaDias,
    fechaBaseMs,
  };
}

/**
 * Prepara la cotización y su documento interactivo para reenvío por WhatsApp,
 * conservando exactamente el mismo enlace `?cot=...` y, cuando `renovarVigencia`
 * está activo, renovando fecha y vigencia por 8 días más desde hoy.
 */
export function prepareCotizacionForResend(params: {
  cotizacion: CotizacionGuardada;
  interactiveDoc?: PresupuestoInteractivoDoc | null;
  taller: TallerConfig;
  deviceId?: string;
  renovarVigencia: boolean;
  origin?: string;
  now?: number;
}): {
  updatedCotizacion: CotizacionGuardada;
  interactiveDoc: PresupuestoInteractivoDoc;
  shareUrl: string;
} {
  const { cotizacion, taller, deviceId, renovarVigencia, origin } = params;
  const now = params.now ?? Date.now();
  const todayLabel = formatFechaDdMmYyyy(now);
  const exactQuoteId =
    cotizacion.presupuestoInteractivoId ||
    params.interactiveDoc?.id ||
    generatePresupuestoInteractivoId(cotizacion.folio);

  const baseInteractive: PresupuestoInteractivoDoc = params.interactiveDoc
    ? (() => {
        const firstPartida = params.interactiveDoc.partidas?.[0];
        const firstSwitchable =
          params.interactiveDoc.partidas?.find((p) => p.admiteCambioApertura !== false) ||
          firstPartida;
        const freshAcabadosConfig = buildAcabadosConfigFromTaller({
          taller,
          colorBase: firstPartida?.colorInicial ?? params.interactiveDoc.acabadosConfig?.colorBase ?? 'natural',
          vidrioBase: firstPartida?.vidrioInicial ?? params.interactiveDoc.acabadosConfig?.vidrioBase ?? 'claro6',
          aperturaBase:
            firstSwitchable?.aperturaInicial ??
            params.interactiveDoc.acabadosConfig?.aperturaBase ??
            'corrediza',
        });
        return {
          ...params.interactiveDoc,
          id: exactQuoteId,
          acabadosConfig: freshAcabadosConfig,
          banco: params.interactiveDoc.banco || (String(taller.banco || '').trim() || undefined),
          titularCuenta:
            params.interactiveDoc.titularCuenta ||
            (String(taller.titularCuenta || '').trim() || undefined),
          clabeTarjeta:
            params.interactiveDoc.clabeTarjeta ||
            (String(taller.clabeTarjeta || '').trim() || undefined),
        };
      })()
    : buildPresupuestoInteractivoFromCotizacionGuardada({
        cotizacion: { ...cotizacion, presupuestoInteractivoId: exactQuoteId },
        taller,
        deviceId: deviceId || '',
      });

  const nextInteractive: PresupuestoInteractivoDoc = renovarVigencia
    ? {
        ...baseInteractive,
        id: exactQuoteId,
        fechaLabel: todayLabel,
        vigenciaDias: 8,
        updatedAt: now,
      }
    : {
        ...baseInteractive,
        id: exactQuoteId,
      };

  const updatedCotizacion: CotizacionGuardada = renovarVigencia
    ? {
        ...cotizacion,
        presupuestoInteractivoId: exactQuoteId,
        fecha: todayLabel,
        vigenciaDias: 8,
        updatedAt: now,
      }
    : {
        ...cotizacion,
        presupuestoInteractivoId: exactQuoteId,
      };

  const shareUrl = buildInteractiveQuoteShareUrl({
    doc: nextInteractive,
    origin,
    publishedInCloud: true,
  });

  return {
    updatedCotizacion,
    interactiveDoc: nextInteractive,
    shareUrl,
  };
}

/**
 * Carga todas las partidas, medidas y datos del cliente de una cotización del
 * historial como una copia editable en Hoja de Cotización, recalculando cada
 * partida con los precios vigentes configurados en Mi Taller sin alterar
 * ninguna fórmula de corte ni de cálculo.
 */
export function buildEditableHojaFromCotizacionConPreciosVigentes(params: {
  cotizacion: CotizacionGuardada;
  interactiveDoc?: PresupuestoInteractivoDoc | null;
  taller: TallerConfig;
  cobrarMinM2Default?: boolean;
  now?: number;
}): {
  hoja: HojaState;
  cliente: Partial<ContratoClienteInfo>;
  partidasCount: number;
  totalAnterior: number;
  totalActualizado: number;
} {
  const { cotizacion, interactiveDoc, taller } = params;
  const now = params.now ?? Date.now();
  const cobrarMinDefault = Boolean(params.cobrarMinM2Default);

  const { partidas: basePartidas } = buildPartidasForModulacionFromCotizacion({
    cotizacion,
    interactiveDoc,
    toleranciasPorLinea: taller.toleranciasPorLinea,
    ajusteDescuentos: taller.ajusteDescuentos,
  });

  const recalculatedPartidas: PartidaObra[] = basePartidas.map((p, idx) => {
    const lineaCfg = LINEAS_CONFIG[p.linea] || LINEAS_CONFIG['3'];
    const qty = Math.max(1, Math.round(Number(p.cantidad) || 1));
    const anchoCm = Math.max(10, Number(p.anchoCm) || 100);
    const altoCm = Math.max(10, Number(p.altoCm) || 100);
    const cobrarMinM2 = typeof p.cobrarMinM2 === 'boolean' ? p.cobrarMinM2 : cobrarMinDefault;
    const modoPrecio = p.modoPrecio || 'perfiles';
    const currentBaseRate = taller.tarifasBase?.[p.linea] ?? lineaCfg.tarifaBaseDefault;
    const precioInputBase =
      modoPrecio === 'm2' || modoPrecio === 'base'
        ? currentBaseRate
        : currentBaseRate;

    const tolerancias =
      taller.toleranciasPorLinea?.[p.linea] || getToleranciasDefaultParaLinea(p.linea);

    const despiece =
      p.despiece ||
      calcularDespiece({
        linea: p.linea,
        anchoCm,
        altoCm,
        color: p.color,
        vidrio: p.vidrio,
        relleno: p.relleno,
        hojas: p.hojas,
        apertura: p.apertura,
        configuracionHojas: p.configuracionHojas,
        dobleCorrediza: p.dobleCorrediza,
        sentidoPuerta: p.sentidoPuerta,
        puertaIntermedio: p.puertaIntermedio,
        puertaEconomica: p.puertaEconomica,
        cancelEstilo: p.cancelEstilo,
        invertido: p.invertido,
        cantidad: qty,
        herrajesAdicionales: p.herrajesAdicionales,
        fijoSuperior: p.fijoSuperior,
        fijoInferior: p.fijoInferior,
        fijoIzquierdo: p.fijoIzquierdo,
        fijoDerecho: p.fijoDerecho,
        usarZocloArribaAbajoL3: p.usarZocloArribaAbajoL3,
        ajusteDescuentos: taller.ajusteDescuentos,
        tolerancias,
      });

    const cot = calcularCotizacion({
      linea: p.linea,
      anchoCm,
      altoCm,
      color: p.color,
      vidrio: p.vidrio,
      relleno: p.relleno,
      rellenoPrecioM2: getRellenoPrecioM2(p.relleno, taller.rellenoPreciosM2, p.vidrio),
      rellenoPreciosM2: taller.rellenoPreciosM2,
      ajustesColorPerfilPct: taller.ajustesColorPerfilPct,
      modoPrecio,
      precioInput: precioInputBase,
      cantidad: qty,
      cobrarMinM2,
      incluirIva: false,
      extraPct: Number(p.extraPct) || 0,
      descDistribuidorPct: taller.descDistribuidorPct,
      precioListaTramo: taller.precioListaTramo,
      utilidadManoObraPct: taller.utilidadManoObraPct,
      apertura: p.apertura,
      despiece,
      herrajesAdicionales: p.herrajesAdicionales,
      inventarioPreciosUnitarios: taller.inventarioPreciosUnitarios,
      herrajesPrecios: taller.herrajesPrecios,
    });

    return {
      ...p,
      id: `p-edit-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      anchoCm,
      altoCm,
      cantidad: qty,
      cobrarMinM2,
      modoPrecio,
      precioInput:
        modoPrecio === 'perfiles'
          ? cot.precioPorDespieceReal ?? cot.totalFinal
          : precioInputBase,
      totalLinea: cot.totalFinal,
      despiece,
    };
  });

  const subtotal = Math.round(
    recalculatedPartidas.reduce((acc, item) => acc + (Number(item.totalLinea) || 0), 0) * 100
  ) / 100;
  const descuentoPct = Math.max(0, Math.min(80, Number(cotizacion.descuentoPct) || 0));
  const base = Math.max(0, subtotal - subtotal * (descuentoPct / 100));
  const incluirIva = Boolean(cotizacion.incluirIva);
  const totalActualizado = Math.round((incluirIva ? base * 1.16 : base) * 100) / 100;

  const clienteNombre = cotizacion.cliente || interactiveDoc?.clienteNombre || '';
  const clienteTel = cotizacion.telefono || interactiveDoc?.clienteTel || '';
  const clienteDir = cotizacion.direccion || interactiveDoc?.clienteDir || '';

  const hoja: HojaState = {
    proyecto: clienteNombre,
    clienteTel,
    clienteDir,
    partidas: recalculatedPartidas,
    descuentoPct,
    incluirIva,
    anticipoPct: cotizacion.anticipoPct ?? interactiveDoc?.anticipoPct ?? taller.anticipoDefaultPct ?? 50,
    vigenciaDias: 8,
    tiempoEntrega: cotizacion.tiempoEntrega ?? interactiveDoc?.tiempoEntrega ?? '5 a 7 días hábiles',
  };

  return {
    hoja,
    cliente: {
      nombre: clienteNombre,
      telefono: clienteTel,
      direccion: clienteDir,
      anticipoPct: hoja.anticipoPct,
      vigenciaDias: 8,
    },
    partidasCount: recalculatedPartidas.length,
    totalAnterior: Number(cotizacion.total) || 0,
    totalActualizado,
  };
}
