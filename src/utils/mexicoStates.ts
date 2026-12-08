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
export const SIN_ESTADO_FILTER = 'SIN_ESTADO' as const;
export const SIN_ESTADO_LABEL = 'Sin estado asignado' as const;
export type EstadoFilterValue =
  | typeof TODO_MEXICO_FILTER
  | typeof SIN_ESTADO_FILTER
  | EstadoMexico;

function stripAccentsLower(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeEstadoToken(raw: string): string {
  return stripAccentsLower(raw)
    .replace(/[.,;:_()[\]{}¡!¿?'"`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactEstadoToken(raw: string): string {
  return stripAccentsLower(raw).replace(/[^a-z0-9]/g, '');
}

const CANONICAL_BY_NORM = new Map<string, EstadoMexico>(
  ESTADOS_MEXICO.map((st) => [normalizeEstadoToken(st), st])
);

const STATE_ALIASES: Array<{ keywords: string[]; estado: EstadoMexico }> = [
  {
    keywords: [
      'cdmx',
      'ciudad de mexico',
      'cd de mexico',
      'cd mexico',
      'mexico df',
      'mexico d f',
      'df',
      'd f',
      'distrito federal',
      'cuidad de mexico',
    ],
    estado: 'Ciudad de México',
  },
  {
    keywords: [
      'edomex',
      'edo mex',
      'edo de mexico',
      'edo de mex',
      'edo mexico',
      'estado de mexico',
      'estado de mex',
      'est de mexico',
      'mexico estado',
      'mex',
      'toluca',
      'ecatepec',
      'naucalpan',
      'tlalnepantla',
      'nezahualcoyotl',
    ],
    estado: 'Estado de México',
  },
  {
    keywords: ['bcs', 'b c s', 'baja california sur', 'la paz', 'los cabos', 'cabo san lucas'],
    estado: 'Baja California Sur',
  },
  {
    keywords: ['bc', 'b c', 'baja california', 'baja california norte', 'tijuana', 'mexicali', 'ensenada'],
    estado: 'Baja California',
  },
  {
    keywords: ['nuevo leon', 'nl', 'n l', 'nvo leon', 'monterrey', 'san nicolas', 'guadalupe nl', 'apodaca'],
    estado: 'Nuevo León',
  },
  {
    keywords: ['jalisco', 'jal', 'guadalajara', 'gdl', 'zapopan', 'tlaquepaque', 'puerto vallarta'],
    estado: 'Jalisco',
  },
  {
    keywords: ['san luis potosi', 'slp', 's l p', 'san luis'],
    estado: 'San Luis Potosí',
  },
  {
    keywords: ['quintana roo', 'q roo', 'qroo', 'qr', 'cancun', 'playa del carmen', 'chetumal'],
    estado: 'Quintana Roo',
  },
  {
    keywords: ['queretaro', 'queretaro de arteaga', 'qro'],
    estado: 'Querétaro',
  },
  {
    keywords: ['morelos', 'mor', 'cuernavaca', 'jiutepec', 'cuautla', 'temixco'],
    estado: 'Morelos',
  },
  {
    keywords: ['michoacan', 'michoacan de ocampo', 'mich', 'morelia', 'uruapan'],
    estado: 'Michoacán',
  },
  {
    keywords: ['yucatan', 'yuc', 'merida'],
    estado: 'Yucatán',
  },
  {
    keywords: ['veracruz', 'veracruz de ignacio de la llave', 'ver', 'xalapa', 'coatzacoalcos', 'orizaba', 'cordoba'],
    estado: 'Veracruz',
  },
  {
    keywords: ['puebla', 'pue', 'cholula', 'tehuacan'],
    estado: 'Puebla',
  },
  {
    keywords: ['guanajuato', 'gto', 'leon', 'irapuato', 'celaya'],
    estado: 'Guanajuato',
  },
  {
    keywords: ['coahuila', 'coahuila de zaragoza', 'coah', 'saltillo', 'torreon'],
    estado: 'Coahuila',
  },
  {
    keywords: ['chihuahua', 'chih', 'ciudad juarez', 'cd juarez'],
    estado: 'Chihuahua',
  },
  {
    keywords: ['sonora', 'son', 'hermosillo', 'ciudad obregon', 'nogales'],
    estado: 'Sonora',
  },
  {
    keywords: ['sinaloa', 'sin', 'culiacan', 'mazatlan', 'los mochis'],
    estado: 'Sinaloa',
  },
  {
    keywords: ['tamaulipas', 'tamps', 'tam', 'reynosa', 'tampico', 'matamoros', 'nuevo laredo'],
    estado: 'Tamaulipas',
  },
  {
    keywords: ['aguascalientes', 'ags'],
    estado: 'Aguascalientes',
  },
  {
    keywords: ['campeche', 'camp', 'ciudad del carmen'],
    estado: 'Campeche',
  },
  {
    keywords: ['chiapas', 'chis', 'chps', 'tuxtla', 'tapachula'],
    estado: 'Chiapas',
  },
  {
    keywords: ['colima', 'col', 'manzanillo'],
    estado: 'Colima',
  },
  {
    keywords: ['durango', 'dgo'],
    estado: 'Durango',
  },
  {
    keywords: ['guerrero', 'gro', 'acapulco', 'chilpancingo'],
    estado: 'Guerrero',
  },
  {
    keywords: ['hidalgo', 'hgo', 'pachuca', 'tulancingo'],
    estado: 'Hidalgo',
  },
  {
    keywords: ['nayarit', 'nay', 'tepic'],
    estado: 'Nayarit',
  },
  {
    keywords: ['oaxaca', 'oax'],
    estado: 'Oaxaca',
  },
  {
    keywords: ['tabasco', 'tab', 'villahermosa'],
    estado: 'Tabasco',
  },
  {
    keywords: ['tlaxcala', 'tlax'],
    estado: 'Tlaxcala',
  },
  {
    keywords: ['zacatecas', 'zac', 'fresnillo'],
    estado: 'Zacatecas',
  },
];

const EXACT_ALIAS_MAP = new Map<string, EstadoMexico>();
const COMPACT_ALIAS_MAP = new Map<string, EstadoMexico>();

for (const st of ESTADOS_MEXICO) {
  const norm = normalizeEstadoToken(st);
  EXACT_ALIAS_MAP.set(norm, st);
  COMPACT_ALIAS_MAP.set(compactEstadoToken(st), st);
}

for (const entry of STATE_ALIASES) {
  for (const kw of entry.keywords) {
    const norm = normalizeEstadoToken(kw);
    if (norm && !EXACT_ALIAS_MAP.has(norm)) {
      EXACT_ALIAS_MAP.set(norm, entry.estado);
    }
    const compact = compactEstadoToken(kw);
    if (compact && !COMPACT_ALIAS_MAP.has(compact)) {
      COMPACT_ALIAS_MAP.set(compact, entry.estado);
    }
  }
}

export function isValidEstadoMexico(raw?: string | null): raw is EstadoMexico {
  if (!raw) return false;
  return (ESTADOS_MEXICO as readonly string[]).includes(raw.trim());
}

function matchSingleEstadoPart(rawPart: string): EstadoMexico | '' {
  const norm = normalizeEstadoToken(rawPart);
  if (!norm) return '';

  const exactCanonical = CANONICAL_BY_NORM.get(norm);
  if (exactCanonical) return exactCanonical;

  const exactAlias = EXACT_ALIAS_MAP.get(norm);
  if (exactAlias) return exactAlias;

  const compact = compactEstadoToken(rawPart);
  if (compact) {
    const compactMatch = COMPACT_ALIAS_MAP.get(compact);
    if (compactMatch) return compactMatch;
  }

  return '';
}

export function normalizeEstadoMexico(raw?: string | null): EstadoMexico | '' {
  const text = String(raw || '').trim();
  if (!text) return '';

  const direct = matchSingleEstadoPart(text);
  if (direct) return direct;

  // Handle combined values such as "CDMX, México", "Edo. Mex. / Toluca", or "Guadalajara, Jalisco"
  const parts = text
    .split(/[,/|·-]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 1) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const partNorm = normalizeEstadoToken(parts[i]);
      if (partNorm === 'mexico' || partNorm === 'mx' || partNorm === 'republica mexicana') {
        continue;
      }
      const matched = matchSingleEstadoPart(parts[i]);
      if (matched) return matched;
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
    const partNorm = normalizeEstadoToken(parts[i]);
    if (partNorm === 'mexico' || partNorm === 'mx' || partNorm === 'republica mexicana') {
      continue;
    }
    const direct = matchSingleEstadoPart(parts[i]);
    if (direct) return direct;
  }

  // Check full-text substring matches (longer names first to avoid Baja California vs Baja California Sur)
  const normToken = normalizeEstadoToken(norm);
  const orderedStates = [...ESTADOS_MEXICO].sort((a, b) => b.length - a.length);
  for (const st of orderedStates) {
    const stNorm = normalizeEstadoToken(st);
    if (normToken.includes(stNorm)) return st;
  }

  for (const entry of STATE_ALIASES) {
    for (const kw of entry.keywords) {
      const kwNorm = normalizeEstadoToken(kw);
      if (kwNorm.length >= 4 && normToken.includes(kwNorm)) return entry.estado;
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
  percentage: number;
}

export interface UsersByEstadoAuditRow {
  key: EstadoMexico | typeof SIN_ESTADO_FILTER;
  label: string;
  count: number;
  percentage: number;
  isUnassigned: boolean;
}

export interface UsersByEstadoAuditResult {
  byEstado: EstadoWorkshopCount[];
  rows: UsersByEstadoAuditRow[];
  countsMap: Record<string, number>;
  assignedCount: number;
  unassignedCount: number;
  totalUsers: number;
  isBalanced: boolean;
}

export function buildUsersByEstadoAudit<
  T extends { estado?: string | null; ubicacion?: string | null }
>(items: T[]): UsersByEstadoAuditResult {
  const countsMap: Record<string, number> = {};
  let assignedCount = 0;
  let unassignedCount = 0;

  for (const item of items) {
    const resolved = inferEstadoFromUbicacion(item.ubicacion, item.estado);
    if (resolved) {
      countsMap[resolved] = (countsMap[resolved] || 0) + 1;
      assignedCount += 1;
    } else {
      unassignedCount += 1;
    }
  }

  const totalUsers = items.length;
  const pct = (count: number) =>
    totalUsers > 0 ? Math.round((count / totalUsers) * 1000) / 10 : 0;

  const byEstado: EstadoWorkshopCount[] = Object.entries(countsMap)
    .map(([estado, count]) => ({
      estado: estado as EstadoMexico,
      count,
      percentage: pct(count),
    }))
    .sort((a, b) => b.count - a.count || a.estado.localeCompare(b.estado, 'es'));

  const rows: UsersByEstadoAuditRow[] = [
    ...byEstado.map((item) => ({
      key: item.estado,
      label: item.estado,
      count: item.count,
      percentage: item.percentage,
      isUnassigned: false,
    })),
    {
      key: SIN_ESTADO_FILTER,
      label: SIN_ESTADO_LABEL,
      count: unassignedCount,
      percentage: pct(unassignedCount),
      isUnassigned: true,
    },
  ];

  const sumRows = rows.reduce((acc, r) => acc + r.count, 0);

  return {
    byEstado,
    rows,
    countsMap,
    assignedCount,
    unassignedCount,
    totalUsers,
    isBalanced: sumRows === totalUsers && assignedCount + unassignedCount === totalUsers,
  };
}

export function countWorkshopsByEstado<
  T extends { estado?: string | null; ubicacion?: string | null }
>(items: T[]): UsersByEstadoAuditResult {
  return buildUsersByEstadoAudit(items);
}
