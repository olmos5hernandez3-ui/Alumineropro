import {
  CATALOGO_PERFILES,
  descontarInventarioPorPerfilColor,
  getInventarioTramosPorPerfilColor,
  normalizeColorId,
  normalizeLineaId,
  type ColorId,
  type LineaId,
  type PartidaObra,
  type PerfilCatalogoId,
} from './alumineroLogic';
import type {
  CotizacionCompromisoSobrantePerfil,
  CotizacionCompromisoSobranteVidrio,
  CotizacionCompromisoTramo,
  CotizacionGuardada,
  ObraAprobadaApartado,
  SobranteItem,
  SobranteVidrioItem,
} from './storageHelpers';

export type CompromisoTramo = CotizacionCompromisoTramo;
export type CompromisoSobrantePerfil = CotizacionCompromisoSobrantePerfil;
export type CompromisoSobranteVidrio = CotizacionCompromisoSobranteVidrio;

export interface ConflictoCompromiso {
  tipo: 'tramo' | 'sobrante_perfil' | 'sobrante_vidrio';
  etiqueta: string;
  descripcion: string;
  folioConflictivo: string;
  clienteConflictivo?: string;
}

export interface QuoteMaterialPlan {
  compromisosTramos: CompromisoTramo[];
  compromisosSobrantesPerfil: CompromisoSobrantePerfil[];
  compromisosSobrantesVidrio: CompromisoSobranteVidrio[];
  conflictos: ConflictoCompromiso[];
}

export interface DeduccionResumen {
  alreadyDeducted: boolean;
  tramosDescontados: number;
  sobrantesPerfilConsumidos: number;
  sobrantesPerfilActualizados: Array<{ folioEtiqueta: string; largoRestanteCm: number }>;
  sobrantesVidrioConsumidos: number;
  sobrantesVidrioActualizados: Array<{
    folioEtiqueta: string;
    baseRestanteCm: number;
    alturaRestanteCm: number;
  }>;
}

const LARGO_TRAMO_ESTANDAR_M = 6.1;
const MIN_REMANENTE_PERFIL_CM = 5;
const MIN_REMANENTE_VIDRIO_CM = 10;

export function round2Safe(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function cmToMm(cm: number): number {
  return Math.round((Number(cm) || 0) * 10);
}

export function mmToCm(mm: number): number {
  return round2Safe((Number(mm) || 0) / 10);
}

export function formatMedidaDualCm(cm: number): string {
  const safeCm = round2Safe(Math.max(0, cm));
  const mm = cmToMm(safeCm);
  if (safeCm >= 100) {
    const m = round2Safe(safeCm / 100);
    return `${m.toFixed(2)} m (${safeCm} cm · ${mm} mm)`;
  }
  return `${safeCm} cm (${mm} mm)`;
}

function parseFolioNumber(folio: string | undefined, prefix: 'PR' | 'VR'): number {
  if (!folio) return 0;
  const match = folio.trim().toUpperCase().match(new RegExp(`^${prefix}-(\\d+)$`));
  if (!match) return 0;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function getNextSobrantePerfilFolio(list: Pick<SobranteItem, 'folioEtiqueta'>[]): string {
  let maxNum = 0;
  for (const item of list || []) {
    const num = parseFolioNumber(item.folioEtiqueta, 'PR');
    if (num > maxNum) maxNum = num;
  }
  return `PR-${maxNum + 1}`;
}

export function getNextSobranteVidrioFolio(list: Pick<SobranteVidrioItem, 'folioEtiqueta'>[]): string {
  let maxNum = 0;
  for (const item of list || []) {
    const num = parseFolioNumber(item.folioEtiqueta, 'VR');
    if (num > maxNum) maxNum = num;
  }
  return `VR-${maxNum + 1}`;
}

export function ensureSobrantePerfilFolios(list: SobranteItem[]): SobranteItem[] {
  let maxNum = 0;
  for (const item of list) {
    const n = parseFolioNumber(item.folioEtiqueta, 'PR');
    if (n > maxNum) maxNum = n;
  }
  let changed = false;
  const next = list.map((item) => {
    if (parseFolioNumber(item.folioEtiqueta, 'PR') > 0) return item;
    changed = true;
    maxNum += 1;
    return { ...item, folioEtiqueta: `PR-${maxNum}` };
  });
  return changed ? next : list;
}

export function ensureSobranteVidrioFolios(list: SobranteVidrioItem[]): SobranteVidrioItem[] {
  let maxNum = 0;
  for (const item of list) {
    const n = parseFolioNumber(item.folioEtiqueta, 'VR');
    if (n > maxNum) maxNum = n;
  }
  let changed = false;
  const next = list.map((item) => {
    if (parseFolioNumber(item.folioEtiqueta, 'VR') > 0) return item;
    changed = true;
    maxNum += 1;
    return { ...item, folioEtiqueta: `VR-${maxNum}` };
  });
  return changed ? next : list;
}

export function buildSobranteAddedAlert(folioEtiqueta: string, ubicacionTaller?: string): string {
  const ub = (ubicacionTaller || '').trim();
  const suffix = ub ? ` (Ubicación: ${ub})` : ' (Ubicación: Taller general)';
  return `✅ Sobrante agregado — Marca tus piezas con su etiqueta: ${folioEtiqueta}${suffix}`;
}

export type FiltroDisponibilidadInventario = 'todos' | 'disponibles' | 'comprometidos';

function normalizeSearchToken(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function filterSobrantesPerfil(
  list: SobranteItem[],
  query: string,
  disponibilidad: FiltroDisponibilidadInventario = 'todos'
): SobranteItem[] {
  const q = normalizeSearchToken(query);
  return (list || []).filter((item) => {
    const isCommitted = Boolean(item.comprometidoFolio);
    if (disponibilidad === 'disponibles' && isCommitted) return false;
    if (disponibilidad === 'comprometidos' && !isCommitted) return false;
    if (!q) return true;
    const largoCm = round2Safe(item.largoM * 100);
    const largoMm = cmToMm(largoCm);
    const catName = CATALOGO_PERFILES.find((c) => c.id === item.perfilId)?.nombre || '';
    const haystack = normalizeSearchToken(
      [
        item.folioEtiqueta || '',
        item.marca || '',
        item.linea || '',
        item.clavePerfil || '',
        item.perfilNombre || '',
        catName,
        item.perfilId || '',
        item.color || '',
        item.ubicacionTaller || '',
        item.nota || '',
        item.comprometidoFolio || '',
        item.comprometidoCliente || '',
        `${largoCm}cm ${largoCm} cm`,
        `${largoMm}mm ${largoMm} mm`,
        `${item.largoM}m ${item.largoM} m`,
      ].join(' ')
    );
    return haystack.includes(q);
  });
}

export function filterSobrantesVidrio(
  list: SobranteVidrioItem[],
  query: string,
  disponibilidad: FiltroDisponibilidadInventario = 'todos'
): SobranteVidrioItem[] {
  const q = normalizeSearchToken(query);
  return (list || []).filter((item) => {
    const isCommitted = Boolean(item.comprometidoFolio);
    if (disponibilidad === 'disponibles' && isCommitted) return false;
    if (disponibilidad === 'comprometidos' && !isCommitted) return false;
    if (!q) return true;
    const baseMm = cmToMm(item.baseCm);
    const altoMm = cmToMm(item.alturaCm);
    const haystack = normalizeSearchToken(
      [
        item.folioEtiqueta || '',
        item.tipo || '',
        `${item.espesorMm}mm ${item.espesorMm} mm`,
        item.acabadoColor || '',
        item.ubicacionTaller || '',
        item.nota || '',
        item.comprometidoFolio || '',
        item.comprometidoCliente || '',
        `${item.baseCm}x${item.alturaCm}`,
        `${item.baseCm} cm ${item.alturaCm} cm`,
        `${baseMm}x${altoMm}`,
        `${baseMm} mm ${altoMm} mm`,
      ].join(' ')
    );
    return haystack.includes(q);
  });
}

export interface ResumenPerfilDemand {
  linea: LineaId;
  perfilId: PerfilCatalogoId;
  color: ColorId;
  perfilNombre: string;
  metrosNecesarios: number;
  tramosNecesarios: number;
  minCorteCm: number;
}

export interface ResumenVidrioDemand {
  tipo: string;
  espesorMm: number;
  anchoCm: number;
  altoCm: number;
  cantidad: number;
}

function normalizeGlassTypeToken(raw: string): string {
  const n = normalizeSearchToken(raw);
  if (n.includes('templad')) return 'templado';
  if (n.includes('laminad')) return 'laminado';
  if (n.includes('tintex') || n.includes('verde')) return 'tintex';
  if (n.includes('filtrasol') || n.includes('bronce') || n.includes('humo')) return 'filtrasol';
  if (n.includes('esmeril') || n.includes('satina')) return 'esmerilado';
  if (n.includes('duovent') || n.includes('doble')) return 'duovent';
  return 'claro';
}

export function extractDemandsFromPartidas(partidas: PartidaObra[]): {
  perfiles: ResumenPerfilDemand[];
  vidrios: ResumenVidrioDemand[];
} {
  const perfilMap = new Map<string, ResumenPerfilDemand>();
  const vidrios: ResumenVidrioDemand[] = [];

  for (const p of partidas || []) {
    const qty = Math.max(1, Number(p.cantidad) || 1);
    const normLinea = normalizeLineaId(p.linea || '3');
    const normColor = normalizeColorId(p.color || 'natural');

    if (p.despiece && Array.isArray(p.despiece.perfiles) && p.despiece.perfiles.length > 0) {
      for (const cut of p.despiece.perfiles) {
        const medidaCm = Math.max(0, Number(cut.medidaCm) || 0);
        const cmTotal = Math.max(0, (Number(cut.pzas) || 0) * medidaCm);
        if (cmTotal <= 0) continue;
        const metros = round2Safe(cmTotal / 100);
        const key = `${normLinea}__${cut.perfilId}__${normColor}`;
        const existing = perfilMap.get(key);
        const nombre =
          CATALOGO_PERFILES.find((c) => c.id === cut.perfilId)?.nombre || cut.nombre || cut.perfilId;
        if (existing) {
          existing.metrosNecesarios = round2Safe(existing.metrosNecesarios + metros);
          existing.tramosNecesarios = Math.max(
            1,
            Math.ceil((existing.metrosNecesarios * 1.06) / LARGO_TRAMO_ESTANDAR_M)
          );
          if (medidaCm > 0 && medidaCm < existing.minCorteCm) {
            existing.minCorteCm = medidaCm;
          }
        } else {
          perfilMap.set(key, {
            linea: normLinea,
            perfilId: cut.perfilId,
            color: normColor,
            perfilNombre: nombre,
            metrosNecesarios: metros,
            tramosNecesarios: Math.max(1, Math.ceil((metros * 1.06) / LARGO_TRAMO_ESTANDAR_M)),
            minCorteCm: medidaCm > 0 ? medidaCm : round2Safe(metros * 100),
          });
        }
      }
    } else {
      const anchoCm = Math.max(10, Number(p.anchoCm) || 100);
      const altoCm = Math.max(10, Number(p.altoCm) || 100);
      const minSideCm = Math.min(anchoCm, altoCm);
      const perimetroM = round2Safe((2 * (anchoCm + altoCm) * qty) / 100);
      const fallbackProfiles: Array<{ perfilId: PerfilCatalogoId; nombre: string; factor: number }> = [
        { perfilId: 'cabezal', nombre: 'Cabezal / Marco', factor: 0.65 },
        { perfilId: 'cerco', nombre: 'Cerco / Hoja', factor: 0.85 },
      ];
      for (const fp of fallbackProfiles) {
        const metros = round2Safe(perimetroM * fp.factor);
        const key = `${normLinea}__${fp.perfilId}__${normColor}`;
        const existing = perfilMap.get(key);
        if (existing) {
          existing.metrosNecesarios = round2Safe(existing.metrosNecesarios + metros);
          existing.tramosNecesarios = Math.max(
            1,
            Math.ceil((existing.metrosNecesarios * 1.06) / LARGO_TRAMO_ESTANDAR_M)
          );
          if (minSideCm < existing.minCorteCm) {
            existing.minCorteCm = minSideCm;
          }
        } else {
          perfilMap.set(key, {
            linea: normLinea,
            perfilId: fp.perfilId,
            color: normColor,
            perfilNombre: fp.nombre,
            metrosNecesarios: metros,
            tramosNecesarios: Math.max(1, Math.ceil((metros * 1.06) / LARGO_TRAMO_ESTANDAR_M)),
            minCorteCm: minSideCm,
          });
        }
      }
    }

    const vidRaw = String(p.vidrio || 'claro6');
    const mmMatch = vidRaw.match(/(\d+(?:\.\d+)?)/);
    const espesorMm = mmMatch ? Number(mmMatch[1]) : 6;
    const hojas = Math.max(1, Number(p.hojas) || 1);
    const anchoHojaCm = round2Safe(Math.max(10, Number(p.anchoCm) || 100) / hojas);
    const altoHojaCm = round2Safe(Math.max(10, Number(p.altoCm) || 100));
    vidrios.push({
      tipo: vidRaw,
      espesorMm,
      anchoCm: anchoHojaCm,
      altoCm: altoHojaCm,
      cantidad: qty * hojas,
    });
  }

  return {
    perfiles: Array.from(perfilMap.values()),
    vidrios,
  };
}

export function computeQuoteMaterialPlan(params: {
  partidas: PartidaObra[];
  inventario: Record<string, number>;
  sobrantesPerfil: SobranteItem[];
  sobrantesVidrio: SobranteVidrioItem[];
  obrasAprobadas: ObraAprobadaApartado[];
  currentQuoteFolio?: string;
}): QuoteMaterialPlan {
  const {
    partidas,
    inventario,
    sobrantesPerfil,
    sobrantesVidrio,
    obrasAprobadas,
    currentQuoteFolio,
  } = params;

  const { perfiles, vidrios } = extractDemandsFromPartidas(partidas);
  const compromisosTramos: CompromisoTramo[] = [];
  const compromisosSobrantesPerfil: CompromisoSobrantePerfil[] = [];
  const compromisosSobrantesVidrio: CompromisoSobranteVidrio[] = [];
  const conflictos: ConflictoCompromiso[] = [];

  const usedPerfilSobranteIds = new Set<string>();
  const usedVidrioSobranteIds = new Set<string>();

  const tramosApartadosOtros = new Map<string, { tramos: number; folio: string; cliente: string }>();
  for (const ap of obrasAprobadas || []) {
    if (currentQuoteFolio && ap.cotizacionFolio === currentQuoteFolio) continue;
    const key = `${normalizeLineaId(ap.linea)}__${ap.perfilId}__${normalizeColorId(ap.color)}`;
    const prev = tramosApartadosOtros.get(key);
    tramosApartadosOtros.set(key, {
      tramos: round2Safe((prev?.tramos || 0) + (Number(ap.tramos) || 0)),
      folio: ap.cotizacionFolio || prev?.folio || ap.proyecto,
      cliente: ap.proyecto || prev?.cliente || '',
    });
  }

  for (const demand of perfiles) {
    let remainingCm = round2Safe(demand.metrosNecesarios * 100);
    const normLinea = normalizeLineaId(demand.linea);
    const normColor = normalizeColorId(demand.color);

    const matchingRemnants = (sobrantesPerfil || []).filter(
      (s) =>
        normalizeLineaId(s.linea) === normLinea &&
        normalizeColorId(s.color) === normColor &&
        s.perfilId === demand.perfilId &&
        !usedPerfilSobranteIds.has(s.id) &&
        s.largoM > 0 &&
        s.cantidad > 0
    );

    for (const r of matchingRemnants) {
      if (r.comprometidoFolio && r.comprometidoFolio !== currentQuoteFolio) {
        conflictos.push({
          tipo: 'sobrante_perfil',
          etiqueta: r.folioEtiqueta || r.id,
          descripcion: `${r.perfilNombre || demand.perfilNombre} (${round2Safe(r.largoM * 100)} cm)`,
          folioConflictivo: r.comprometidoFolio,
          clienteConflictivo: r.comprometidoCliente,
        });
      }
    }

    const availableRemnants = matchingRemnants
      .filter((r) => {
        if (r.comprometidoFolio && r.comprometidoFolio !== currentQuoteFolio) return false;
        const remCm = round2Safe(r.largoM * 100);
        // No unir retazos chicos que no alcanzan físicamente el corte más corto requerido
        return remCm + 0.01 >= demand.minCorteCm;
      })
      .sort((a, b) => a.largoM - b.largoM);

    for (const rem of availableRemnants) {
      if (remainingCm <= 0) break;
      const remCm = round2Safe(rem.largoM * 100);
      const maxUsablePieces = Math.max(1, rem.cantidad);
      let usedQty = 0;
      let usedCmFromLastPiece = 0;

      for (let i = 0; i < maxUsablePieces && remainingCm > 0; i++) {
        usedQty += 1;
        if (remainingCm >= remCm) {
          remainingCm = round2Safe(remainingCm - remCm);
          usedCmFromLastPiece = remCm;
        } else {
          usedCmFromLastPiece = remainingCm;
          remainingCm = 0;
        }
      }

      if (usedQty > 0) {
        usedPerfilSobranteIds.add(rem.id);
        const totalUsedCm = round2Safe((usedQty - 1) * remCm + usedCmFromLastPiece);
        compromisosSobrantesPerfil.push({
          sobranteId: rem.id,
          folioEtiqueta: rem.folioEtiqueta || rem.id,
          perfilNombre: rem.perfilNombre || demand.perfilNombre,
          linea: normLinea,
          perfilId: rem.perfilId,
          color: normColor,
          largoOriginalCm: remCm,
          largoUsadoCm: totalUsedCm,
          cantidadUsada: usedQty,
          ubicacionTaller: rem.ubicacionTaller,
        });
      }
    }

    if (remainingCm > 0) {
      const metrosRestantes = round2Safe(remainingCm / 100);
      const tramosNeeded = Math.max(1, Math.ceil((metrosRestantes * 1.06) / LARGO_TRAMO_ESTANDAR_M));
      const invKey = `${normLinea}__${demand.perfilId}__${normColor}`;
      const stockTotal = getInventarioTramosPorPerfilColor(
        inventario || {},
        normLinea,
        demand.perfilId,
        normColor
      );
      const apartadoOtro = tramosApartadosOtros.get(invKey);
      const apartadoTramos = apartadoOtro?.tramos || 0;
      const disponiblesLibres = Math.max(0, round2Safe(stockTotal - apartadoTramos));

      if (apartadoOtro && apartadoTramos > 0 && disponiblesLibres < tramosNeeded && stockTotal > 0) {
        conflictos.push({
          tipo: 'tramo',
          etiqueta: `${demand.perfilNombre} (${normColor})`,
          descripcion: `Requiere ${tramosNeeded} tramo(s); ${apartadoTramos} tramo(s) ya apartados en ${apartadoOtro.folio}`,
          folioConflictivo: apartadoOtro.folio,
          clienteConflictivo: apartadoOtro.cliente,
        });
      }

      const tramosAReservar = stockTotal > 0 ? Math.min(tramosNeeded, disponiblesLibres) : 0;
      const tramosPlan = stockTotal > 0 ? Math.max(tramosAReservar, 0) : tramosNeeded;
      if (tramosPlan > 0) {
        compromisosTramos.push({
          linea: normLinea,
          perfilId: demand.perfilId,
          color: normColor,
          perfilNombre: demand.perfilNombre,
          tramos: tramosPlan,
          metrosNecesarios: metrosRestantes,
        });
      }
    }
  }

  for (const gDemand of vidrios) {
    const demandType = normalizeGlassTypeToken(gDemand.tipo);
    let remainingQty = gDemand.cantidad;

    const matchingGlass = (sobrantesVidrio || []).filter((v) => {
      if (usedVidrioSobranteIds.has(v.id)) return false;
      if (v.cantidad <= 0) return false;
      if (Math.abs((Number(v.espesorMm) || 6) - gDemand.espesorMm) > 0.5) return false;
      const vType = normalizeGlassTypeToken(`${v.tipo} ${v.acabadoColor}`);
      if (vType !== demandType) return false;
      const fitsNormal = v.baseCm >= gDemand.anchoCm && v.alturaCm >= gDemand.altoCm;
      const fitsRotated = v.baseCm >= gDemand.altoCm && v.alturaCm >= gDemand.anchoCm;
      return fitsNormal || fitsRotated;
    });

    for (const vr of matchingGlass) {
      if (vr.comprometidoFolio && vr.comprometidoFolio !== currentQuoteFolio) {
        conflictos.push({
          tipo: 'sobrante_vidrio',
          etiqueta: vr.folioEtiqueta,
          descripcion: `${vr.tipo} ${vr.espesorMm}mm (${vr.baseCm}×${vr.alturaCm} cm)`,
          folioConflictivo: vr.comprometidoFolio,
          clienteConflictivo: vr.comprometidoCliente,
        });
      }
    }

    const availableGlass = matchingGlass
      .filter((v) => !v.comprometidoFolio || v.comprometidoFolio === currentQuoteFolio)
      .sort((a, b) => a.baseCm * a.alturaCm - b.baseCm * b.alturaCm);

    for (const vr of availableGlass) {
      if (remainingQty <= 0) break;
      const takeQty = Math.min(remainingQty, vr.cantidad);
      remainingQty -= takeQty;
      usedVidrioSobranteIds.add(vr.id);
      compromisosSobrantesVidrio.push({
        sobranteId: vr.id,
        folioEtiqueta: vr.folioEtiqueta,
        tipo: vr.tipo,
        espesorMm: vr.espesorMm,
        acabadoColor: vr.acabadoColor,
        baseOriginalCm: vr.baseCm,
        alturaOriginalCm: vr.alturaCm,
        baseUsadaCm: gDemand.anchoCm,
        alturaUsadaCm: gDemand.altoCm,
        cantidadUsada: takeQty,
        ubicacionTaller: vr.ubicacionTaller,
      });
    }
  }

  return {
    compromisosTramos,
    compromisosSobrantesPerfil,
    compromisosSobrantesVidrio,
    conflictos,
  };
}

export function reserveQuoteMaterials(params: {
  folio: string;
  cliente: string;
  plan: QuoteMaterialPlan;
  sobrantesPerfil: SobranteItem[];
  sobrantesVidrio: SobranteVidrioItem[];
  obrasAprobadas: ObraAprobadaApartado[];
  now?: number;
}): {
  nextSobrantesPerfil: SobranteItem[];
  nextSobrantesVidrio: SobranteVidrioItem[];
  nextObrasAprobadas: ObraAprobadaApartado[];
} {
  const { folio, cliente, plan, sobrantesPerfil, sobrantesVidrio, obrasAprobadas } = params;
  const now = params.now ?? Date.now();
  const fechaStr = new Date(now).toLocaleDateString('es-MX');

  const perfilIds = new Set(plan.compromisosSobrantesPerfil.map((c) => c.sobranteId));
  const vidrioIds = new Set(plan.compromisosSobrantesVidrio.map((c) => c.sobranteId));

  const nextSobrantesPerfil = (sobrantesPerfil || []).map((item) => {
    if (perfilIds.has(item.id)) {
      return {
        ...item,
        comprometidoFolio: folio,
        comprometidoCliente: cliente,
        comprometidoAt: now,
      };
    }
    if (item.comprometidoFolio === folio) {
      const { comprometidoFolio: _f, comprometidoCliente: _c, comprometidoAt: _a, ...rest } = item;
      return rest;
    }
    return item;
  });

  const nextSobrantesVidrio = (sobrantesVidrio || []).map((item) => {
    if (vidrioIds.has(item.id)) {
      return {
        ...item,
        comprometidoFolio: folio,
        comprometidoCliente: cliente,
        comprometidoAt: now,
      };
    }
    if (item.comprometidoFolio === folio) {
      const { comprometidoFolio: _f, comprometidoCliente: _c, comprometidoAt: _a, ...rest } = item;
      return rest;
    }
    return item;
  });

  const filteredObras = (obrasAprobadas || []).filter((o) => o.cotizacionFolio !== folio);
  const newApartados: ObraAprobadaApartado[] = plan.compromisosTramos.map((t, idx) => ({
    id: `apart_${folio}_${idx}_${now}`,
    proyecto: `Cotización #${folio} · ${cliente}`,
    key: `${normalizeLineaId(t.linea)}__${t.perfilId}__${normalizeColorId(t.color)}`,
    linea: normalizeLineaId(t.linea),
    perfilId: t.perfilId,
    color: normalizeColorId(t.color),
    tramos: t.tramos,
    fecha: fechaStr,
    cotizacionFolio: folio,
    estado: 'comprometido',
  }));

  return {
    nextSobrantesPerfil,
    nextSobrantesVidrio,
    nextObrasAprobadas: [...filteredObras, ...newApartados],
  };
}

export function releaseQuoteCommitments(params: {
  folio: string;
  sobrantesPerfil: SobranteItem[];
  sobrantesVidrio: SobranteVidrioItem[];
  obrasAprobadas: ObraAprobadaApartado[];
}): {
  nextSobrantesPerfil: SobranteItem[];
  nextSobrantesVidrio: SobranteVidrioItem[];
  nextObrasAprobadas: ObraAprobadaApartado[];
} {
  const { folio, sobrantesPerfil, sobrantesVidrio, obrasAprobadas } = params;

  const nextSobrantesPerfil = (sobrantesPerfil || []).map((item) => {
    if (item.comprometidoFolio !== folio) return item;
    const { comprometidoFolio: _f, comprometidoCliente: _c, comprometidoAt: _a, ...rest } = item;
    return rest;
  });

  const nextSobrantesVidrio = (sobrantesVidrio || []).map((item) => {
    if (item.comprometidoFolio !== folio) return item;
    const { comprometidoFolio: _f, comprometidoCliente: _c, comprometidoAt: _a, ...rest } = item;
    return rest;
  });

  const nextObrasAprobadas = (obrasAprobadas || []).filter((o) => o.cotizacionFolio !== folio);

  return {
    nextSobrantesPerfil,
    nextSobrantesVidrio,
    nextObrasAprobadas,
  };
}

export function approveQuoteAndDeductInventory(params: {
  cotizacion: CotizacionGuardada;
  inventario: Record<string, number>;
  sobrantesPerfil: SobranteItem[];
  sobrantesVidrio: SobranteVidrioItem[];
  obrasAprobadas: ObraAprobadaApartado[];
}): {
  nextInventario: Record<string, number>;
  nextSobrantesPerfil: SobranteItem[];
  nextSobrantesVidrio: SobranteVidrioItem[];
  nextObrasAprobadas: ObraAprobadaApartado[];
  resumen: DeduccionResumen;
} {
  const { cotizacion, inventario, sobrantesPerfil, sobrantesVidrio, obrasAprobadas } = params;

  if (cotizacion.inventarioDescontado) {
    return {
      nextInventario: inventario,
      nextSobrantesPerfil: sobrantesPerfil,
      nextSobrantesVidrio: sobrantesVidrio,
      nextObrasAprobadas: obrasAprobadas,
      resumen: {
        alreadyDeducted: true,
        tramosDescontados: 0,
        sobrantesPerfilConsumidos: 0,
        sobrantesPerfilActualizados: [],
        sobrantesVidrioConsumidos: 0,
        sobrantesVidrioActualizados: [],
      },
    };
  }

  const folio = cotizacion.folio;
  const compromisosTramos = cotizacion.compromisosTramos || [];
  const compromisosPerfil = cotizacion.compromisosSobrantesPerfil || [];
  const compromisosVidrio = cotizacion.compromisosSobrantesVidrio || [];

  let tramosDescontados = 0;
  let nextInventario: Record<string, number> = { ...(inventario || {}) };
  for (const c of compromisosTramos) {
    const before = getInventarioTramosPorPerfilColor(nextInventario, c.linea, c.perfilId, c.color);
    const toDeduct = Math.min(before, Math.max(0, Number(c.tramos) || 0));
    if (toDeduct > 0) {
      nextInventario = descontarInventarioPorPerfilColor(
        nextInventario,
        c.linea,
        c.perfilId,
        c.color,
        toDeduct
      );
      tramosDescontados = round2Safe(tramosDescontados + toDeduct);
    }
  }

  let sobrantesPerfilConsumidos = 0;
  const sobrantesPerfilActualizados: Array<{ folioEtiqueta: string; largoRestanteCm: number }> = [];
  const nextSobrantesPerfil: SobranteItem[] = [];

  for (const rem of sobrantesPerfil || []) {
    const comp = compromisosPerfil.find((c) => c.sobranteId === rem.id);
    if (!comp) {
      if (rem.comprometidoFolio === folio) {
        const { comprometidoFolio: _f, comprometidoCliente: _c, comprometidoAt: _a, ...rest } = rem;
        nextSobrantesPerfil.push(rest);
      } else {
        nextSobrantesPerfil.push(rem);
      }
      continue;
    }

    const pieceCm = round2Safe(rem.largoM * 100);
    const totalUsedCm = Math.max(0, comp.largoUsadoCm);
    const fullPiecesConsumed = Math.floor(totalUsedCm / Math.max(1, pieceCm));
    const partialCutCm = round2Safe(totalUsedCm - fullPiecesConsumed * pieceCm);
    const remainingFullQty = Math.max(0, rem.cantidad - fullPiecesConsumed);

    const { comprometidoFolio: _f, comprometidoCliente: _c, comprometidoAt: _a, ...cleanRem } = rem;

    if (partialCutCm > 0 && remainingFullQty > 0) {
      const leftoverCm = round2Safe(pieceCm - partialCutCm);
      if (remainingFullQty === 1) {
        if (leftoverCm >= MIN_REMANENTE_PERFIL_CM) {
          nextSobrantesPerfil.push({
            ...cleanRem,
            largoM: round2Safe(leftoverCm / 100),
            cantidad: 1,
          });
          sobrantesPerfilActualizados.push({
            folioEtiqueta: cleanRem.folioEtiqueta || cleanRem.id,
            largoRestanteCm: leftoverCm,
          });
        } else {
          sobrantesPerfilConsumidos += 1;
        }
      } else {
        const untouchedQty = remainingFullQty - 1;
        if (leftoverCm >= MIN_REMANENTE_PERFIL_CM) {
          nextSobrantesPerfil.push({
            ...cleanRem,
            largoM: round2Safe(leftoverCm / 100),
            cantidad: 1,
          });
          sobrantesPerfilActualizados.push({
            folioEtiqueta: cleanRem.folioEtiqueta || cleanRem.id,
            largoRestanteCm: leftoverCm,
          });
          if (untouchedQty > 0) {
            nextSobrantesPerfil.push({
              ...cleanRem,
              id: `${cleanRem.id}_rem`,
              cantidad: untouchedQty,
            });
          }
        } else {
          sobrantesPerfilConsumidos += fullPiecesConsumed + 1;
          if (untouchedQty > 0) {
            nextSobrantesPerfil.push({
              ...cleanRem,
              cantidad: untouchedQty,
            });
          }
        }
      }
    } else if (remainingFullQty > 0) {
      sobrantesPerfilConsumidos += fullPiecesConsumed;
      nextSobrantesPerfil.push({
        ...cleanRem,
        cantidad: remainingFullQty,
      });
    } else {
      sobrantesPerfilConsumidos += rem.cantidad;
    }
  }

  let sobrantesVidrioConsumidos = 0;
  const sobrantesVidrioActualizados: Array<{
    folioEtiqueta: string;
    baseRestanteCm: number;
    alturaRestanteCm: number;
  }> = [];
  const nextSobrantesVidrio: SobranteVidrioItem[] = [];

  for (const vr of sobrantesVidrio || []) {
    const comp = compromisosVidrio.find((c) => c.sobranteId === vr.id);
    if (!comp) {
      if (vr.comprometidoFolio === folio) {
        const { comprometidoFolio: _f, comprometidoCliente: _c, comprometidoAt: _a, ...rest } = vr;
        nextSobrantesVidrio.push(rest);
      } else {
        nextSobrantesVidrio.push(vr);
      }
      continue;
    }

    const { comprometidoFolio: _f, comprometidoCliente: _c, comprometidoAt: _a, ...cleanVr } = vr;
    const qtyLeft = Math.max(0, vr.cantidad - comp.cantidadUsada);

    const offcutA = {
      base: round2Safe(vr.baseCm - comp.baseUsadaCm),
      alto: vr.alturaCm,
    };
    const offcutB = {
      base: vr.baseCm,
      alto: round2Safe(vr.alturaCm - comp.alturaUsadaCm),
    };
    const bestOffcut =
      offcutA.base * offcutA.alto >= offcutB.base * offcutB.alto ? offcutA : offcutB;
    const hasUsableOffcut =
      bestOffcut.base >= MIN_REMANENTE_VIDRIO_CM && bestOffcut.alto >= MIN_REMANENTE_VIDRIO_CM;

    if (comp.cantidadUsada === 1 && qtyLeft === 0 && hasUsableOffcut) {
      nextSobrantesVidrio.push({
        ...cleanVr,
        baseCm: bestOffcut.base,
        alturaCm: bestOffcut.alto,
        cantidad: 1,
      });
      sobrantesVidrioActualizados.push({
        folioEtiqueta: cleanVr.folioEtiqueta,
        baseRestanteCm: bestOffcut.base,
        alturaRestanteCm: bestOffcut.alto,
      });
    } else if (qtyLeft > 0) {
      sobrantesVidrioConsumidos += comp.cantidadUsada;
      nextSobrantesVidrio.push({
        ...cleanVr,
        cantidad: qtyLeft,
      });
    } else {
      sobrantesVidrioConsumidos += vr.cantidad;
    }
  }

  const nextObrasAprobadas = (obrasAprobadas || []).filter((o) => o.cotizacionFolio !== folio);

  return {
    nextInventario,
    nextSobrantesPerfil,
    nextSobrantesVidrio,
    nextObrasAprobadas,
    resumen: {
      alreadyDeducted: false,
      tramosDescontados,
      sobrantesPerfilConsumidos,
      sobrantesPerfilActualizados,
      sobrantesVidrioConsumidos,
      sobrantesVidrioActualizados,
    },
  };
}
