import { HojaState } from './storageHelpers';

export type MarginStatus = 'rojo' | 'amarillo' | 'verde';

export interface MarginTrafficLightInput {
  costoBase: number;
  flete?: number;
  herrajesExtra?: number;
  precioCliente: number;
}

export interface MarginTrafficLightResult {
  costoBase: number;
  flete: number;
  herrajesExtra: number;
  costoTotal: number;
  precioCliente: number;
  gananciaNeta: number;
  margenPct: number;
  status: MarginStatus;
  label: string;
  shortHint: string;
  colorHex: string;
}

function sanitizeMoney(n: number | undefined): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n * 100) / 100);
}

export const MARGIN_TRAFFIC_LIGHT_LEGEND = '<18% Bajo · 18–29% Justo · ≥30% Óptimo';

/**
 * Calcula el Semáforo de Margen PRO de una cotización o precio rápido.
 * Umbrales estrictos sin huecos:
 *  - Rojo (< 18% o pérdida): "Muy por debajo del margen"
 *  - Amarillo (18% a 29.9%): "Un poco por debajo" (foco amber-400)
 *  - Verde (>= 30%): "Cumples tu margen"
 */
export function computeMarginTrafficLight(
  input: MarginTrafficLightInput
): MarginTrafficLightResult {
  const costoBase = sanitizeMoney(input.costoBase);
  const flete = sanitizeMoney(input.flete);
  const herrajesExtra = sanitizeMoney(input.herrajesExtra);
  const precioCliente = sanitizeMoney(input.precioCliente);
  const costoTotal = Math.round((costoBase + flete + herrajesExtra) * 100) / 100;
  const gananciaNeta = Math.round((precioCliente - costoTotal) * 100) / 100;

  let margenPct = 0;
  if (precioCliente > 0) {
    margenPct = Math.round(((gananciaNeta / precioCliente) * 100) * 10) / 10;
  } else if (costoTotal > 0) {
    margenPct = -100;
  }

  let status: MarginStatus;
  let label: string;
  let shortHint: string;
  let colorHex: string;

  if (gananciaNeta <= 0 || margenPct < 18) {
    status = 'rojo';
    label = 'Muy por debajo del margen';
    shortHint =
      gananciaNeta < 0
        ? 'Estás perdiendo dinero en este presupuesto. Revisa tus costos antes de enviar.'
        : 'Margen menor a 18%. Considera ajustar el precio o revisar flete y herrajes.';
    colorHex = '#ef4444';
  } else if (margenPct < 30) {
    status = 'amarillo';
    label = 'Un poco por debajo';
    shortHint = 'Margen justo (18% a 29.9%). Aceptable en volumen, pero debajo del objetivo óptimo (≥30%).';
    colorHex = '#fbbf24';
  } else {
    status = 'verde';
    label = 'Cumples tu margen';
    shortHint = 'Margen óptimo (≥30%) cubriendo material, flete y herrajes extra.';
    colorHex = '#10b981';
  }

  return {
    costoBase,
    flete,
    herrajesExtra,
    costoTotal,
    precioCliente,
    gananciaNeta,
    margenPct,
    status,
    label,
    shortHint,
    colorHex,
  };
}

/**
 * Estima el costo base directo (material + vidrio + accesorios sin utilidad)
 * a partir de las partidas de la Hoja de Cotización (~62% del subtotal por defecto, editable).
 */
export function estimateHojaBaseCost(hoja: HojaState): number {
  if (!hoja || !Array.isArray(hoja.partidas) || hoja.partidas.length === 0) {
    return 0;
  }
  let totalBase = 0;
  for (const p of hoja.partidas) {
    const lineTotal = Number(p.totalLinea) || 0;
    totalBase += lineTotal * 0.62;
  }
  return Math.round(totalBase * 100) / 100;
}

export interface HourlyActivityBucket {
  hourIndex: number;
  hourLabel: string;
  count: number;
  heightPct: number;
}

export interface ActiveDevicesMetrics {
  enLineaAhora: number;
  totalConectados: number;
  activos15m: number;
  activos24h: number;
  activos7d: number;
  activos30d: number;
  hourly24: HourlyActivityBucket[];
}

export interface DeviceActivityLike {
  lastSeenAt?: number | null;
  firstSeenAt?: number | null;
  sectionVisits?: Record<string, number> | null;
  hourlyHits7d?: number[] | null;
}

/**
 * Calcula las métricas en tiempo real para la sección "EN LÍNEA AHORA" del Panel Admin:
 *  - Equipos en línea ahora (últimos 5 min) y Total conectados
 *  - Activos en los últimos 15 minutos, Hoy (24 h), 7 días, 30 días
 *  - Mini-gráfica de 24 barras (1 por hora, derecha = hora actual, altura mínima 6%)
 */
export function computeActiveDevicesMetrics(
  devices: DeviceActivityLike[],
  nowMs: number = Date.now()
): ActiveDevicesMetrics {
  const MS_5M = 5 * 60 * 1000;
  const MS_15M = 15 * 60 * 1000;
  const MS_HOUR = 60 * 60 * 1000;
  const MS_24H = 24 * MS_HOUR;
  const MS_7D = 7 * MS_24H;
  const MS_30D = 30 * MS_24H;

  let enLineaAhora = 0;
  let totalConectados = 0;
  let activos15m = 0;
  let activos24h = 0;
  let activos7d = 0;
  let activos30d = 0;

  // Alinear la cubeta derecha (índice 23) a la hora actual
  const currentHourDate = new Date(nowMs);
  currentHourDate.setMinutes(0, 0, 0);
  const currentHourStartMs = currentHourDate.getTime();
  const oldestHourStartMs = currentHourStartMs - 23 * MS_HOUR;

  const counts = new Array<number>(24).fill(0);

  for (const dev of devices) {
    const rawTs = typeof dev.lastSeenAt === 'number' && Number.isFinite(dev.lastSeenAt)
      ? dev.lastSeenAt
      : typeof dev.firstSeenAt === 'number' && Number.isFinite(dev.firstSeenAt)
        ? dev.firstSeenAt
        : 0;
    if (rawTs <= 0) continue;

    totalConectados += 1;

    const age = nowMs - rawTs;
    if (age >= -60_000 && age <= MS_5M) enLineaAhora += 1;
    if (age >= -60_000 && age <= MS_15M) activos15m += 1;
    if (age >= -60_000 && age <= MS_24H) activos24h += 1;
    if (age >= -60_000 && age <= MS_7D) activos7d += 1;
    if (age >= -60_000 && age <= MS_30D) activos30d += 1;

    if (rawTs >= oldestHourStartMs && rawTs <= currentHourStartMs + MS_HOUR) {
      const idx = Math.floor((rawTs - oldestHourStartMs) / MS_HOUR);
      if (idx >= 0 && idx < 24) {
        counts[idx] += 1;
      }
    }
  }

  const maxCount = Math.max(1, ...counts);
  const hourly24: HourlyActivityBucket[] = counts.map((count, i) => {
    const bucketDate = new Date(oldestHourStartMs + i * MS_HOUR);
    const hh = String(bucketDate.getHours()).padStart(2, '0');
    const rawPct = count > 0 ? Math.round((count / maxCount) * 100) : 0;
    const heightPct = Math.max(6, rawPct);
    return {
      hourIndex: i,
      hourLabel: `${hh}:00`,
      count,
      heightPct,
    };
  });

  return {
    enLineaAhora,
    totalConectados,
    activos15m,
    activos24h,
    activos7d,
    activos30d,
    hourly24,
  };
}

export const SECTION_ANALYTICS_STORAGE_KEY = 'aluminero-section-analytics-v1';

export const SECTION_ANALYTICS_LABELS: Record<string, string> = {
  menu: 'Inicio / Menú Principal',
  levantamiento: 'Levantamiento Rápido',
  cotizador: 'Cotizador de Aluminio',
  hoja: 'Hoja de Cotización / PDF',
  modulacion: 'Modulación y Cortes 6.10 m',
  vidrio: 'Optimizador de Vidrio (2D)',
  inventario: 'Mi Inventario',
  catalogo: 'Catálogo de Perfiles',
  notas: 'Notas de Obra',
  cotizaciones: 'Historial de Cotizaciones',
  taller: 'Mi Taller y Precios',
  bolsa: 'Bolsa de Materiales',
  proveedores: 'Proveedores',
  videos: 'Video Tutoriales',
  galeria: 'Galería Antes y Después',
};

export interface LocalSectionAnalytics {
  sectionVisits: Record<string, number>;
  /** Entradas diarias YYYY-MM-DD -> arreglo de 24 contadores por hora del día (0..23) */
  dailyHourlyHits: Record<string, number[]>;
  updatedAt: number;
}

export interface TopVisitedSectionItem {
  id: string;
  label: string;
  visits: number;
  pct: number;
}

export interface AdminAudience7dAndTopSections {
  hourly7d: HourlyActivityBucket[];
  peakHourLabel: string;
  peakHourCount: number;
  totalHits7d: number;
  totalSectionVisits: number;
  topSections: TopVisitedSectionItem[];
}

export function loadLocalSectionAnalytics(): LocalSectionAnalytics {
  const empty: LocalSectionAnalytics = {
    sectionVisits: {},
    dailyHourlyHits: {},
    updatedAt: 0,
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(SECTION_ANALYTICS_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<LocalSectionAnalytics>;
    return {
      sectionVisits:
        parsed && typeof parsed.sectionVisits === 'object' && parsed.sectionVisits !== null
          ? parsed.sectionVisits
          : {},
      dailyHourlyHits:
        parsed && typeof parsed.dailyHourlyHits === 'object' && parsed.dailyHourlyHits !== null
          ? parsed.dailyHourlyHits
          : {},
      updatedAt: Number(parsed?.updatedAt) || 0,
    };
  } catch {
    return empty;
  }
}

export function recordLocalSectionVisit(viewId: string, nowMs: number = Date.now()): LocalSectionAnalytics {
  const cleanId = String(viewId || '').trim().toLowerCase();
  const current = loadLocalSectionAnalytics();
  if (!cleanId || cleanId === 'admin') return current;

  const d = new Date(nowMs);
  const dateKey = d.toISOString().slice(0, 10);
  const hour = d.getHours();

  const nextVisits: Record<string, number> = { ...current.sectionVisits };
  nextVisits[cleanId] = (Number(nextVisits[cleanId]) || 0) + 1;

  const nextDaily: Record<string, number[]> = { ...current.dailyHourlyHits };
  const row = Array.isArray(nextDaily[dateKey]) && nextDaily[dateKey].length === 24
    ? [...nextDaily[dateKey]]
    : new Array<number>(24).fill(0);
  if (hour >= 0 && hour < 24) {
    row[hour] = (Number(row[hour]) || 0) + 1;
  }
  nextDaily[dateKey] = row;

  // Conservar únicamente los últimos 14 días para mantener localStorage ligero
  const cutoffDate = new Date(nowMs - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  for (const key of Object.keys(nextDaily)) {
    if (key < cutoffDate) delete nextDaily[key];
  }

  const next: LocalSectionAnalytics = {
    sectionVisits: nextVisits,
    dailyHourlyHits: nextDaily,
    updatedAt: nowMs,
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SECTION_ANALYTICS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }
  return next;
}

/**
 * Calcula "AUDIENCIA POR HORA · 7 DÍAS" y "APARTADOS MÁS VISITADOS" para el Panel de Administrador.
 * Combina la actividad real de los dispositivos en los últimos 7 días con los registros locales/nube de apartados.
 */
export function computeAdminAudience7dAndTopSections(
  devices: DeviceActivityLike[],
  localAnalytics?: LocalSectionAnalytics | null,
  nowMs: number = Date.now()
): AdminAudience7dAndTopSections {
  const MS_7D = 7 * 24 * 60 * 60 * 1000;
  const cutoffDateKey = new Date(nowMs - MS_7D).toISOString().slice(0, 10);
  const hourCounts = new Array<number>(24).fill(0);
  const sectionMap = new Map<string, number>();

  for (const dev of devices) {
    const rawTs = typeof dev.lastSeenAt === 'number' && Number.isFinite(dev.lastSeenAt)
      ? dev.lastSeenAt
      : typeof dev.firstSeenAt === 'number' && Number.isFinite(dev.firstSeenAt)
        ? dev.firstSeenAt
        : 0;

    if (rawTs > 0 && nowMs - rawTs >= -60_000 && nowMs - rawTs <= MS_7D) {
      const h = new Date(rawTs).getHours();
      if (h >= 0 && h < 24) {
        hourCounts[h] += 1;
      }
    }

    if (Array.isArray(dev.hourlyHits7d) && dev.hourlyHits7d.length === 24) {
      for (let h = 0; h < 24; h += 1) {
        const val = Math.max(0, Math.round(Number(dev.hourlyHits7d[h]) || 0));
        hourCounts[h] += val;
      }
    }

    if (dev.sectionVisits && typeof dev.sectionVisits === 'object') {
      for (const [sec, rawCount] of Object.entries(dev.sectionVisits)) {
        const cleanSec = String(sec || '').trim().toLowerCase();
        const cnt = Math.max(0, Math.round(Number(rawCount) || 0));
        if (cleanSec && cleanSec !== 'admin' && cnt > 0) {
          sectionMap.set(cleanSec, (sectionMap.get(cleanSec) || 0) + cnt);
        }
      }
    }
  }

  if (localAnalytics) {
    if (localAnalytics.dailyHourlyHits && typeof localAnalytics.dailyHourlyHits === 'object') {
      for (const [dateKey, row] of Object.entries(localAnalytics.dailyHourlyHits)) {
        if (dateKey >= cutoffDateKey && Array.isArray(row) && row.length === 24) {
          for (let h = 0; h < 24; h += 1) {
            hourCounts[h] += Math.max(0, Math.round(Number(row[h]) || 0));
          }
        }
      }
    }
    if (localAnalytics.sectionVisits && typeof localAnalytics.sectionVisits === 'object') {
      for (const [sec, rawCount] of Object.entries(localAnalytics.sectionVisits)) {
        const cleanSec = String(sec || '').trim().toLowerCase();
        const cnt = Math.max(0, Math.round(Number(rawCount) || 0));
        if (cleanSec && cleanSec !== 'admin' && cnt > 0) {
          // Evitar doble conteo si ya vino sincronizado; conservar el mayor o sumar si no existe
          sectionMap.set(cleanSec, Math.max(sectionMap.get(cleanSec) || 0, cnt));
        }
      }
    }
  }

  const maxHourCount = Math.max(1, ...hourCounts);
  let totalHits7d = 0;
  let peakHourIdx = 0;
  let peakHourCount = 0;

  const hourly7d: HourlyActivityBucket[] = hourCounts.map((count, h) => {
    totalHits7d += count;
    if (count > peakHourCount) {
      peakHourCount = count;
      peakHourIdx = h;
    }
    const rawPct = count > 0 ? Math.round((count / maxHourCount) * 100) : 0;
    return {
      hourIndex: h,
      hourLabel: `${String(h).padStart(2, '0')}:00`,
      count,
      heightPct: Math.max(6, rawPct),
    };
  });

  const totalSectionVisits = Array.from(sectionMap.values()).reduce((acc, n) => acc + n, 0);
  const topSections: TopVisitedSectionItem[] = Array.from(sectionMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([id, visits]) => ({
      id,
      label: SECTION_ANALYTICS_LABELS[id] || id,
      visits,
      pct: totalSectionVisits > 0 ? Math.round((visits / totalSectionVisits) * 100) : 0,
    }));

  return {
    hourly7d,
    peakHourLabel: peakHourCount > 0 ? `${String(peakHourIdx).padStart(2, '0')}:00` : 'Sin datos',
    peakHourCount,
    totalHits7d,
    totalSectionVisits,
    topSections,
  };
}

