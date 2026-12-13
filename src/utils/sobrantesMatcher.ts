import {
  COLORES_CONFIG,
  ColorId,
  LINEAS_CONFIG,
  LineaId,
  PartidaObra,
  PerfilCatalogoId,
  round2,
} from './alumineroLogic';
import { ModulacionPerfilCorteRow } from './modulacionLogic';
import { SobranteItem } from './storageHelpers';

export interface SobrantePieceCandidate {
  id: string;
  origen: string;
  fuente: 'cotizacion' | 'modulacion';
  perfilId: PerfilCatalogoId;
  perfilNombre: string;
  linea: LineaId;
  color: ColorId;
  medidaCm: number;
  angulo: '90°' | '45°';
}

export interface SobranteMatchedPieceSummary {
  origen: string;
  fuente: 'cotizacion' | 'modulacion';
  perfilNombre: string;
  medidaCm: number;
  pzasAsignadas: number;
  angulo: '90°' | '45°';
}

export interface SobranteReuseSuggestion {
  sobranteId: string;
  perfilId: PerfilCatalogoId;
  perfilNombre: string;
  linea: LineaId;
  lineaNombre: string;
  color: ColorId;
  colorNombre: string;
  colorSwatch: string;
  largoSobranteM: number;
  largoSobranteCm: number;
  tramosInventarioDisponibles: number;
  tramosInventarioUsados: number;
  piezasAsignadasTotal: number;
  metrosAhorrados: number;
  sobranteRestantePromedioCm: number;
  aprovechamientoPct: number;
  nota?: string;
  piezasDetalle: SobranteMatchedPieceSummary[];
}

export interface SobrantesQuoteAnalysis {
  totalSobrantesInventario: number;
  totalSobrantesAprovechables: number;
  totalTramosInventarioUsados: number;
  totalPiezasSugeridas: number;
  totalMetrosAhorrados: number;
  fuenteAnalizada: 'cotizacion_y_modulacion' | 'cotizacion' | 'modulacion' | 'vacia';
  partidasAnalizadas: number;
  modulacionPartidasAnalizadas?: number;
  cotizacionPartidasAnalizadas?: number;
  sugerencias: SobranteReuseSuggestion[];
}

export interface AnalyzeSobrantesInput {
  sobrantes: SobranteItem[];
  partidas?: PartidaObra[];
  activePerfiles?: ModulacionPerfilCorteRow[];
  activeLinea: LineaId;
  activeColor: ColorId;
  activeLabel?: string;
  activePartidasCount?: number;
  kerfCm?: number;
}

function getPerfilFriendlyName(
  perfilId: PerfilCatalogoId,
  fallback?: string
): string {
  if (fallback && fallback.trim()) return fallback.trim();
  return String(perfilId).replace(/_/g, ' ');
}

function isLineaCompatible(sobranteLinea: LineaId, piezaLinea: LineaId): boolean {
  return sobranteLinea === piezaLinea;
}

/**
 * Analiza los sobrantes existentes en inventario contra las piezas requeridas
 * en la cotización actual (`partidas`) y/o en la modulación activa (`activePerfiles`).
 * Respeta estrictamente coincidencia de perfil, color y compatibilidad de línea.
 */
export function analyzeSobrantesForCurrentQuote(
  input: AnalyzeSobrantesInput
): SobrantesQuoteAnalysis {
  const sobrantesValidos = (input.sobrantes || []).filter(
    (s) => Number(s.largoM) > 0 && Number(s.cantidad) > 0
  );
  const kerfCm = Math.max(0, Number(input.kerfCm ?? 0.3) || 0);
  const partidas = input.partidas || [];
  const activePerfiles = input.activePerfiles || [];

  const candidates: SobrantePieceCandidate[] = [];
  let hasQuotePieces = false;
  let hasModPieces = false;

  // 1) Piezas provenientes de las partidas actuales en la Hoja de Cotización
  partidas.forEach((partida, pIdx) => {
    const qtyPartida = Math.max(1, Math.round(Number(partida.cantidad) || 1));
    const origenBase =
      partida.area?.trim() ||
      partida.etiqueta?.trim() ||
      `Partida #${pIdx + 1}`;
    const perfilesDespiece = partida.despiece?.perfiles || [];
    perfilesDespiece.forEach((corte, cIdx) => {
      const medidaCm = round2(Number(corte.medidaCm) || 0);
      const totalPzas = Math.max(0, Math.round(Number(corte.pzas) || 0)) * qtyPartida;
      if (medidaCm <= 0 || totalPzas <= 0) return;
      hasQuotePieces = true;
      for (let i = 0; i < totalPzas; i++) {
        candidates.push({
          id: `cot-${partida.id}-${cIdx}-${i}`,
          origen: `${origenBase} (${partida.anchoCm}×${partida.altoCm} cm)`,
          fuente: 'cotizacion',
          perfilId: corte.perfilId,
          perfilNombre: getPerfilFriendlyName(corte.perfilId, corte.nombre),
          linea: partida.linea,
          color: partida.color,
          medidaCm,
          angulo: corte.angulo || '90°',
        });
      }
    });
  });

  // 2) Piezas de la modulación activa (si no hay partidas o para complementar la modulación abierta)
  if (activePerfiles.length > 0) {
    const modLabel = input.activeLabel?.trim() || 'Modulación actual';
    activePerfiles.forEach((row, rIdx) => {
      const medidaCm = round2(Number(row.medidaCm) || 0);
      const totalPzas = Math.max(0, Math.round(Number(row.cantidad) || 0));
      if (medidaCm <= 0 || totalPzas <= 0) return;
      hasModPieces = true;
      for (let i = 0; i < totalPzas; i++) {
        candidates.push({
          id: `mod-${row.id}-${rIdx}-${i}`,
          origen: modLabel,
          fuente: 'modulacion',
          perfilId: row.perfilId,
          perfilNombre: getPerfilFriendlyName(row.perfilId, row.nombre),
          linea: row.linea || input.activeLinea,
          color: row.color || input.activeColor,
          medidaCm,
          angulo: row.angulo || '90°',
        });
      }
    });
  }

  const fuenteAnalizada: SobrantesQuoteAnalysis['fuenteAnalizada'] =
    hasQuotePieces && hasModPieces
      ? 'cotizacion_y_modulacion'
      : hasQuotePieces
      ? 'cotizacion'
      : hasModPieces
      ? 'modulacion'
      : 'vacia';

  const cotizacionPartidasAnalizadas = hasQuotePieces ? partidas.length : 0;
  const modulacionPartidasAnalizadas = hasModPieces
    ? Math.max(1, Math.round(Number(input.activePartidasCount) || 1))
    : 0;
  const partidasAnalizadas =
    modulacionPartidasAnalizadas > 0
      ? Math.max(modulacionPartidasAnalizadas, cotizacionPartidasAnalizadas)
      : cotizacionPartidasAnalizadas;

  if (sobrantesValidos.length === 0 || candidates.length === 0) {
    return {
      totalSobrantesInventario: sobrantesValidos.length,
      totalSobrantesAprovechables: 0,
      totalTramosInventarioUsados: 0,
      totalPiezasSugeridas: 0,
      totalMetrosAhorrados: 0,
      fuenteAnalizada,
      partidasAnalizadas,
      modulacionPartidasAnalizadas,
      cotizacionPartidasAnalizadas,
      sugerencias: [],
    };
  }

  // Ordenar piezas de mayor a menor longitud (priorizando primero piezas de cotización)
  const remainingCandidates = [...candidates].sort((a, b) => {
    if (a.fuente !== b.fuente) {
      return a.fuente === 'cotizacion' ? -1 : 1;
    }
    return b.medidaCm - a.medidaCm;
  });

  // Ordenar sobrantes del inventario de menor a mayor largo (Best-Fit para gastar retazos chicos primero)
  const sortedSobrantes = [...sobrantesValidos].sort(
    (a, b) => a.largoM - b.largoM
  );

  const usedCandidateIds = new Set<string>();
  const sugerencias: SobranteReuseSuggestion[] = [];

  for (const sob of sortedSobrantes) {
    const largoCm = round2(Number(sob.largoM) * 100);
    const maxTramos = Math.max(1, Math.round(Number(sob.cantidad) || 1));

    const assignedPieces: SobrantePieceCandidate[] = [];
    let tramosUsados = 0;
    let totalRestanteCm = 0;

    for (let t = 0; t < maxTramos; t++) {
      let disponibleCm = largoCm;
      const cortesEnEsteTramo: SobrantePieceCandidate[] = [];

      // Greedy First-Fit Decreasing dentro de este retazo
      for (const cand of remainingCandidates) {
        if (usedCandidateIds.has(cand.id)) continue;
        if (cand.perfilId !== sob.perfilId) continue;
        if (cand.color !== sob.color) continue;
        if (!isLineaCompatible(sob.linea, cand.linea)) continue;

        const consumoCm =
          cortesEnEsteTramo.length > 0 ? cand.medidaCm + kerfCm : cand.medidaCm;
        if (consumoCm <= disponibleCm + 0.01) {
          disponibleCm = round2(Math.max(0, disponibleCm - consumoCm));
          cortesEnEsteTramo.push(cand);
          usedCandidateIds.add(cand.id);
        }
      }

      if (cortesEnEsteTramo.length > 0) {
        tramosUsados += 1;
        totalRestanteCm += disponibleCm;
        assignedPieces.push(...cortesEnEsteTramo);
      } else {
        break;
      }
    }

    if (assignedPieces.length === 0) continue;

    // Agrupar detalle de piezas asignadas por (origen + perfilNombre + medidaCm + angulo)
    const detailMap = new Map<string, SobranteMatchedPieceSummary>();
    let cmAhorrados = 0;

    for (const p of assignedPieces) {
      cmAhorrados += p.medidaCm;
      const key = `${p.fuente}|${p.origen}|${p.perfilNombre}|${p.medidaCm}|${p.angulo}`;
      const existing = detailMap.get(key);
      if (existing) {
        existing.pzasAsignadas += 1;
      } else {
        detailMap.set(key, {
          origen: p.origen,
          fuente: p.fuente,
          perfilNombre: p.perfilNombre,
          medidaCm: p.medidaCm,
          pzasAsignadas: 1,
          angulo: p.angulo,
        });
      }
    }

    const totalCapacidadUsadaCm = largoCm * tramosUsados;
    const aprovechamientoPct =
      totalCapacidadUsadaCm > 0
        ? Math.min(100, Math.round((cmAhorrados / totalCapacidadUsadaCm) * 100))
        : 0;
    const colorCfg = COLORES_CONFIG[sob.color] || COLORES_CONFIG.natural;
    const lineaCfg = LINEAS_CONFIG[sob.linea];

    sugerencias.push({
      sobranteId: sob.id,
      perfilId: sob.perfilId,
      perfilNombre: assignedPieces[0].perfilNombre,
      linea: sob.linea,
      lineaNombre: lineaCfg?.nombre || String(sob.linea),
      color: sob.color,
      colorNombre: colorCfg.corto || colorCfg.nombre,
      colorSwatch: colorCfg.swatch,
      largoSobranteM: round2(sob.largoM),
      largoSobranteCm: largoCm,
      tramosInventarioDisponibles: maxTramos,
      tramosInventarioUsados: tramosUsados,
      piezasAsignadasTotal: assignedPieces.length,
      metrosAhorrados: round2(cmAhorrados / 100),
      sobranteRestantePromedioCm: round2(totalRestanteCm / tramosUsados),
      aprovechamientoPct,
      nota: sob.nota?.trim() || undefined,
      piezasDetalle: Array.from(detailMap.values()).sort(
        (a, b) => b.medidaCm - a.medidaCm
      ),
    });
  }

  // Ordenar sugerencias con mayor ahorro de metros primero
  sugerencias.sort((a, b) => b.metrosAhorrados - a.metrosAhorrados);

  const totalTramosInventarioUsados = sugerencias.reduce(
    (acc, s) => acc + s.tramosInventarioUsados,
    0
  );
  const totalPiezasSugeridas = sugerencias.reduce(
    (acc, s) => acc + s.piezasAsignadasTotal,
    0
  );
  const totalMetrosAhorrados = round2(
    sugerencias.reduce((acc, s) => acc + s.metrosAhorrados, 0)
  );

  return {
    totalSobrantesInventario: sobrantesValidos.length,
    totalSobrantesAprovechables: sugerencias.length,
    totalTramosInventarioUsados,
    totalPiezasSugeridas,
    totalMetrosAhorrados,
    fuenteAnalizada,
    partidasAnalizadas,
    modulacionPartidasAnalizadas,
    cotizacionPartidasAnalizadas,
    sugerencias,
  };
}
