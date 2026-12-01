export const ESTADOS_MEXICO = [
  'Aguascalientes',
  'Baja California',
  'Baja California Sur',
  'Campeche',
  'Chiapas',
  'Chihuahua',
  'Ciudad de México',
  'Coahuila',
  'Colima',
  'Durango',
  'Estado de México',
  'Guanajuato',
  'Guerrero',
  'Hidalgo',
  'Jalisco',
  'Michoacán',
  'Morelos',
  'Nayarit',
  'Nuevo León',
  'Oaxaca',
  'Puebla',
  'Querétaro',
  'Quintana Roo',
  'San Luis Potosí',
  'Sinaloa',
  'Sonora',
  'Tabasco',
  'Tamaulipas',
  'Tlaxcala',
  'Veracruz',
  'Yucatán',
  'Zacatecas',
] as const;

export type EstadoMexico = (typeof ESTADOS_MEXICO)[number];

export const TODO_MEXICO_FILTER = 'TODO_MEXICO' as const;
export type EstadoFilterValue = typeof TODO_MEXICO_FILTER | EstadoMexico;

function stripAccentsLower(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const CANONICAL_BY_NORM = new Map<string, EstadoMexico>(
  ESTADOS_MEXICO.map((st) => [stripAccentsLower(st), st])
);

const STATE_ALIASES: Array<{ keywords: string[]; estado: EstadoMexico }> = [
  { keywords: ['cdmx', 'ciudad de mexico', 'df', 'd.f.', 'distrito federal'], estado: 'Ciudad de México' },
  { keywords: ['edomex', 'edo mex', 'edo. mex', 'edo. de mexico', 'estado de mexico', 'toluca', 'ecatepec', 'naucalpan', 'tlalnepantla', 'nezahualcoyotl'], estado: 'Estado de México' },
  { keywords: ['bcs', 'baja california sur', 'la paz', 'los cabos', 'cabo san lucas'], estado: 'Baja California Sur' },
  { keywords: ['bc', 'baja california', 'tijuana', 'mexicali', 'ensenada'], estado: 'Baja California' },
  { keywords: ['nuevo leon', 'nl', 'n.l.', 'monterrey', 'san nicolas', 'guadalupe nl', 'apodaca'], estado: 'Nuevo León' },
  { keywords: ['jalisco', 'jal', 'guadalajara', 'gdl', 'zapopan', 'tlaquepaque', 'puerto vallarta'], estado: 'Jalisco' },
  { keywords: ['san luis potosi', 'slp', 's.l.p.'], estado: 'San Luis Potosí' },
  { keywords: ['quintana roo', 'q roo', 'q. roo', 'cancun', 'playa del carmen', 'chetumal'], estado: 'Quintana Roo' },
  { keywords: ['queretaro', 'qro', 'qro.'], estado: 'Querétaro' },
  { keywords: ['morelos', 'mor', 'cuernavaca', 'jiutepec', 'cuautla', 'temixco'], estado: 'Morelos' },
  { keywords: ['michoacan', 'mich', 'morelia', 'uruapan'], estado: 'Michoacán' },
  { keywords: ['yucatan', 'yuc', 'merida'], estado: 'Yucatán' },
  { keywords: ['veracruz', 'ver', 'xalapa', 'coatzacoalcos', 'orizaba', 'cordoba'], estado: 'Veracruz' },
  { keywords: ['puebla', 'pue', 'cholula', 'tehuacan'], estado: 'Puebla' },
  { keywords: ['guanajuato', 'gto', 'leon', 'irapuato', 'celaya'], estado: 'Guanajuato' },
  { keywords: ['coahuila', 'coah', 'saltillo', 'torreon'], estado: 'Coahuila' },
  { keywords: ['chihuahua', 'chih', 'ciudad juarez', 'cd juarez'], estado: 'Chihuahua' },
  { keywords: ['sonora', 'son', 'hermosillo', 'ciudad obregon', 'nogales'], estado: 'Sonora' },
  { keywords: ['sinaloa', 'sin', 'culiacan', 'mazatlan', 'los mochis'], estado: 'Sinaloa' },
  { keywords: ['tamaulipas', 'tamps', 'reynosa', 'tampico', 'matamoros', 'nuevo laredo'], estado: 'Tamaulipas' },
  { keywords: ['aguascalientes', 'ags'], estado: 'Aguascalientes' },
  { keywords: ['campeche', 'camp', 'ciudad del carmen'], estado: 'Campeche' },
  { keywords: ['chiapas', 'chis', 'tuxtla', 'tapachula'], estado: 'Chiapas' },
  { keywords: ['colima', 'col', 'manzanillo'], estado: 'Colima' },
  { keywords: ['durango', 'dgo'], estado: 'Durango' },
  { keywords: ['guerrero', 'gro', 'acapulco', 'chilpancingo'], estado: 'Guerrero' },
  { keywords: ['hidalgo', 'hgo', 'pachuca', 'tulancingo'], estado: 'Hidalgo' },
  { keywords: ['nayarit', 'nay', 'tepic'], estado: 'Nayarit' },
  { keywords: ['oaxaca', 'oax'], estado: 'Oaxaca' },
  { keywords: ['tabasco', 'tab', 'villahermosa'], estado: 'Tabasco' },
  { keywords: ['tlaxcala', 'tlax'], estado: 'Tlaxcala' },
  { keywords: ['zacatecas', 'zac', 'fresnillo'], estado: 'Zacatecas' },
];

export function isValidEstadoMexico(raw?: string | null): raw is EstadoMexico {
  if (!raw) return false;
  return (ESTADOS_MEXICO as readonly string[]).includes(raw.trim());
}

export function normalizeEstadoMexico(raw?: string | null): EstadoMexico | '' {
  const norm = stripAccentsLower(String(raw || ''));
  if (!norm) return '';
  const exact = CANONICAL_BY_NORM.get(norm);
  if (exact) return exact;

  for (const entry of STATE_ALIASES) {
    for (const kw of entry.keywords) {
      if (norm === kw) return entry.estado;
    }
  }
  return '';
}

export function inferEstadoFromUbicacion(
  ubicacion?: string | null,
  explicitEstado?: string | null
): EstadoMexico | '' {
  const fromExplicit = normalizeEstadoMexico(explicitEstado);
  if (fromExplicit) return fromExplicit;

  const norm = stripAccentsLower(String(ubicacion || ''));
  if (!norm) return '';

  // Check comma-separated parts first (e.g. "Cuernavaca, Morelos")
  const parts = norm.split(/[,/|·-]+/).map((p) => p.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    const direct = normalizeEstadoMexico(parts[i]);
    if (direct) return direct;
  }

  // Check full-text substring matches (longer names first to avoid Baja California vs Baja California Sur)
  const orderedStates = [...ESTADOS_MEXICO].sort((a, b) => b.length - a.length);
  for (const st of orderedStates) {
    const stNorm = stripAccentsLower(st);
    if (norm.includes(stNorm)) return st;
  }

  for (const entry of STATE_ALIASES) {
    for (const kw of entry.keywords) {
      if (kw.length >= 4 && norm.includes(kw)) return entry.estado;
    }
  }

  return '';
}

export function formatEstadoMunicipio(
  estado?: string | null,
  municipio?: string | null,
  fallbackUbicacion?: string | null
): string {
  const cleanEstado = normalizeEstadoMexico(estado) || String(estado || '').trim();
  const cleanMunicipio = String(municipio || '').trim();
  if (cleanMunicipio && cleanEstado) {
    const munLower = stripAccentsLower(cleanMunicipio);
    const estLower = stripAccentsLower(cleanEstado);
    if (munLower.includes(estLower)) return cleanMunicipio;
    return `${cleanMunicipio}, ${cleanEstado}`;
  }
  if (cleanEstado) return cleanEstado;
  if (cleanMunicipio) return cleanMunicipio;
  return String(fallbackUbicacion || '').trim();
}

export interface EstadoWorkshopCount {
  estado: EstadoMexico;
  count: number;
}

export function countWorkshopsByEstado<
  T extends { estado?: string | null; ubicacion?: string | null }
>(items: T[]): {
  byEstado: EstadoWorkshopCount[];
  countsMap: Record<string, number>;
  unassignedCount: number;
} {
  const countsMap: Record<string, number> = {};
  let unassignedCount = 0;

  for (const item of items) {
    const inferred = inferEstadoFromUbicacion(item.ubicacion, item.estado);
    if (inferred) {
      countsMap[inferred] = (countsMap[inferred] || 0) + 1;
    } else {
      unassignedCount += 1;
    }
  }

  const byEstado: EstadoWorkshopCount[] = Object.entries(countsMap)
    .map(([estado, count]) => ({ estado: estado as EstadoMexico, count }))
    .sort((a, b) => b.count - a.count || a.estado.localeCompare(b.estado, 'es'));

  return { byEstado, countsMap, unassignedCount };
}
