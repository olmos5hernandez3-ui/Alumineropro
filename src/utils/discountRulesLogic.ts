import { slugifyCatalogToken } from './catalogImporterLogic';

export type DiscountRuleAbertura = 'corrediza' | 'proyeccion' | 'abatible' | 'fijo' | 'bano';

export type DiscountRulePerfil =
  | 'riel'
  | 'cabezal'
  | 'jamba'
  | 'cerco'
  | 'traslape'
  | 'zoclo'
  | 'hoja'
  | 'junquillo'
  | 'mosquitero';

export const DISCOUNT_RULE_ABERTURAS: Array<{ id: DiscountRuleAbertura; label: string }> = [
  { id: 'corrediza', label: 'Corrediza' },
  { id: 'proyeccion', label: 'Proyección' },
  { id: 'abatible', label: 'Abatible' },
  { id: 'fijo', label: 'Fijo' },
  { id: 'bano', label: 'Baño / Cancel' },
];

export const DISCOUNT_RULE_PERFILES: Array<{ id: DiscountRulePerfil; label: string }> = [
  { id: 'riel', label: 'Riel' },
  { id: 'cabezal', label: 'Cabezal' },
  { id: 'jamba', label: 'Jamba' },
  { id: 'cerco', label: 'Cerco' },
  { id: 'traslape', label: 'Traslape' },
  { id: 'zoclo', label: 'Zoclo' },
  { id: 'hoja', label: 'Hoja' },
  { id: 'junquillo', label: 'Junquillo' },
  { id: 'mosquitero', label: 'Mosquitero' },
];

export interface DiscountRuleRecord {
  tempId?: string;
  docId: string;
  linea: string;
  tipoAbertura: DiscountRuleAbertura;
  perfil: DiscountRulePerfil;
  formulaTexto: string;
  descuentoAnchoMm: number | null;
  descuentoAltoMm: number | null;
  cantidadPiezas: number;
  activo: boolean;
  marca?: string;
  notas?: string;
  sourceFile?: string;
  sourcePage?: number;
  createdAt?: number;
  updatedAt?: number;
}

export const DISCOUNT_RULES_UPDATED_EVENT = 'aluminero:discount-rules-updated';

let activeCloudDiscountRulesCache: DiscountRuleRecord[] = [];

export function setActiveCloudDiscountRules(rules: DiscountRuleRecord[]): void {
  activeCloudDiscountRulesCache = Array.isArray(rules) ? [...rules] : [];
}

export function getActiveCloudDiscountRules(): DiscountRuleRecord[] {
  return activeCloudDiscountRulesCache;
}

function normToken(raw: unknown): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/["”″'’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeDiscountAbertura(raw: unknown): DiscountRuleAbertura {
  const n = normToken(raw);
  if (n.includes('proyecc')) return 'proyeccion';
  if (n.includes('abatib') || n.includes('batiente')) return 'abatible';
  if (n.includes('fij')) return 'fijo';
  if (n.includes('bano') || n.includes('cancel') || n.includes('regadera')) return 'bano';
  return 'corrediza';
}

export function normalizeDiscountPerfil(raw: unknown): DiscountRulePerfil {
  const n = normToken(raw);
  if (n.includes('mosquiter')) return 'mosquitero';
  if (n.includes('junquillo')) return 'junquillo';
  if (n.includes('traslape')) return 'traslape';
  if (n.includes('zoclo') || n.includes('soclo')) return 'zoclo';
  if (n.includes('cabezal') || n.includes('cabecero')) return 'cabezal';
  if (n.includes('jamba')) return 'jamba';
  if (n.includes('riel')) return 'riel';
  if (n.includes('hoja')) return 'hoja';
  if (n.includes('cerco') || n.includes('marco')) return 'cerco';
  return 'cerco';
}

export function buildDiscountRuleDocId(
  linea: string,
  tipoAbertura: DiscountRuleAbertura,
  perfil: DiscountRulePerfil
): string {
  const l = slugifyCatalogToken(linea).slice(0, 68);
  const a = slugifyCatalogToken(tipoAbertura).slice(0, 24);
  const p = slugifyCatalogToken(perfil).slice(0, 24);
  return `${l}_${a}_${p}`;
}

function parseNullableNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.round(raw * 100) / 100;
  }
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(',', '.');
    if (!cleaned) return null;
    const match = cleaned.match(/-?\d+(?:\.\d+)?/);
    if (!match) return null;
    const num = Number(match[0]);
    if (Number.isFinite(num)) return Math.round(num * 100) / 100;
  }
  return null;
}

export function normalizeExtractedDiscountRule(
  raw: Record<string, unknown>,
  context: {
    marca?: string;
    defaultLinea?: string;
    sourcePage?: number;
    index?: number;
    tempId?: string;
  } = {}
): DiscountRuleRecord | null {
  if (!raw || typeof raw !== 'object') return null;

  const linea = String(raw.linea || raw.serie || context.defaultLinea || '').trim();
  const rawPerfil = raw.perfil ?? raw.nombre ?? raw.componente;
  if (!linea && !rawPerfil) return null;

  const safeLinea = (linea || 'Línea General').slice(0, 120);
  const tipoAbertura = normalizeDiscountAbertura(raw.tipoAbertura ?? raw.abertura ?? raw.tipo);
  const perfil = normalizeDiscountPerfil(rawPerfil);
  const formulaTexto = String(raw.formulaTexto ?? raw.formula ?? '').trim().slice(0, 200);
  const descuentoAnchoMm = parseNullableNumber(raw.descuentoAnchoMm ?? raw.descuentoAncho);
  const descuentoAltoMm = parseNullableNumber(raw.descuentoAltoMm ?? raw.descuentoAlto);

  const rawCant = Number(raw.cantidadPiezas ?? raw.cantidad ?? raw.piezas);
  const cantidadPiezas =
    Number.isFinite(rawCant) && rawCant >= 1 ? Math.min(64, Math.max(1, Math.round(rawCant))) : 2;

  if (!formulaTexto && descuentoAnchoMm === null && descuentoAltoMm === null) {
    return null;
  }

  const docId = buildDiscountRuleDocId(safeLinea, tipoAbertura, perfil);
  const idx = context.index ?? 0;
  const page = Math.max(1, Number(raw.sourcePage ?? context.sourcePage) || 1);

  return {
    tempId: context.tempId || `rule_p${page}_${idx}_${Date.now()}`,
    docId,
    linea: safeLinea,
    tipoAbertura,
    perfil,
    formulaTexto,
    descuentoAnchoMm,
    descuentoAltoMm,
    cantidadPiezas,
    activo: raw.activo === false ? false : true,
    marca: String(raw.marca || context.marca || '').trim().slice(0, 120) || undefined,
    notas: String(raw.notas || '').trim().slice(0, 240) || undefined,
    sourcePage: page,
    sourceFile: typeof raw.sourceFile === 'string' ? raw.sourceFile.trim().slice(0, 200) : undefined,
  };
}

export function buildDiscountRuleMergePayload(
  rule: DiscountRuleRecord,
  now: number = Date.now(),
  sourceFileName?: string
): Record<string, unknown> {
  const linea = String(rule.linea || 'Línea General').trim().slice(0, 120);
  const tipoAbertura = normalizeDiscountAbertura(rule.tipoAbertura);
  const perfil = normalizeDiscountPerfil(rule.perfil);
  const docId = buildDiscountRuleDocId(linea, tipoAbertura, perfil);
  const cantidadPiezas = Math.min(64, Math.max(1, Math.round(Number(rule.cantidadPiezas) || 2)));

  const payload: Record<string, unknown> = {
    docId,
    linea,
    tipoAbertura,
    perfil,
    formulaTexto: String(rule.formulaTexto || '').trim().slice(0, 200),
    cantidadPiezas,
    activo: rule.activo !== false,
    updatedAt: now,
  };

  if (
    typeof rule.descuentoAnchoMm === 'number' &&
    Number.isFinite(rule.descuentoAnchoMm) &&
    rule.descuentoAnchoMm >= -5000 &&
    rule.descuentoAnchoMm <= 5000
  ) {
    payload.descuentoAnchoMm = Math.round(rule.descuentoAnchoMm * 100) / 100;
  } else {
    payload.descuentoAnchoMm = null;
  }

  if (
    typeof rule.descuentoAltoMm === 'number' &&
    Number.isFinite(rule.descuentoAltoMm) &&
    rule.descuentoAltoMm >= -5000 &&
    rule.descuentoAltoMm <= 5000
  ) {
    payload.descuentoAltoMm = Math.round(rule.descuentoAltoMm * 100) / 100;
  } else {
    payload.descuentoAltoMm = null;
  }

  if (rule.marca && rule.marca.trim()) {
    payload.marca = rule.marca.trim().slice(0, 120);
  }
  if (rule.notas && rule.notas.trim()) {
    payload.notas = rule.notas.trim().slice(0, 240);
  }
  if (sourceFileName && sourceFileName.trim()) {
    payload.sourceFile = sourceFileName.trim().slice(0, 200);
  } else if (rule.sourceFile && rule.sourceFile.trim()) {
    payload.sourceFile = rule.sourceFile.trim().slice(0, 200);
  }
  if (typeof rule.sourcePage === 'number' && Number.isFinite(rule.sourcePage) && rule.sourcePage >= 1) {
    payload.sourcePage = Math.round(rule.sourcePage);
  }

  return payload;
}

type ExprToken =
  | { kind: 'num'; value: number }
  | { kind: 'op'; value: '+' | '-' | '*' | '/' }
  | { kind: 'lparen' }
  | { kind: 'rparen' };

/**
 * Safely evaluates a discount formula string (without `eval`) into centimeters (cm).
 * Supports expressions such as:
 * - `(Ancho - 18 cm) / 2`
 * - `(Ancho - 180 mm) / 2`
 * - `Alto - 4.5 cm`
 * - `H - 28 mm`
 * - `(W - 14.2) ÷ 2`
 */
export function evaluateDiscountFormulaCm(
  formulaTexto: string,
  anchoCm: number,
  altoCm: number,
  numHojas: number = 2
): number | null {
  const raw = String(formulaTexto || '').trim();
  if (!raw) return null;

  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/÷/g, '/')
    .replace(/[×·]/g, '*')
    .replace(/,/g, '.');

  const defaultMmHint = /\bmm\b/i.test(cleaned) && !/\bcm\b/i.test(cleaned);
  const tokens: ExprToken[] = [];
  let i = 0;

  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ kind: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'rparen' });
      i += 1;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ kind: 'op', value: ch });
      i += 1;
      continue;
    }

    // Number with optional unit (mm / cm / m)
    const numMatch = cleaned.slice(i).match(/^(\d+(?:\.\d+)?)\s*(mm|cm|m)?\b/i);
    if (numMatch) {
      let val = Number(numMatch[1]);
      const unit = (numMatch[2] || '').toLowerCase();
      // Only convert unit when preceded by + or - (not divisor like `/ 2`)
      const prev = tokens[tokens.length - 1];
      const isMultiplicativeFactor = prev?.kind === 'op' && (prev.value === '/' || prev.value === '*');
      if (!isMultiplicativeFactor) {
        if (unit === 'mm' || (!unit && defaultMmHint && val >= 5)) {
          val = val / 10;
        } else if (unit === 'm') {
          val = val * 100;
        }
      }
      tokens.push({ kind: 'num', value: val });
      i += numMatch[0].length;
      continue;
    }

    // Variables: Ancho / Alto / Hojas / W / H / V / L / A
    const wordMatch = cleaned.slice(i).match(/^[a-zA-Z_]+/);
    if (wordMatch) {
      const w = wordMatch[0].toLowerCase();
      if (w === 'ancho' || w === 'width' || w === 'w' || w === 'a' || w === 'base') {
        tokens.push({ kind: 'num', value: anchoCm });
      } else if (w === 'alto' || w === 'altura' || w === 'height' || w === 'v' || w === 'l') {
        tokens.push({ kind: 'num', value: altoCm });
      } else if (w === 'h') {
        // In EuroAlum cut tables, H = Horizontal (Ancho) when paired with V; otherwise check if V appears
        const usesV = /\bv\b/i.test(cleaned);
        tokens.push({ kind: 'num', value: usesV ? anchoCm : altoCm });
      } else if (w === 'hojas' || w === 'hoja' || w === 'n') {
        tokens.push({ kind: 'num', value: Math.max(1, numHojas) });
      } else if (w === 'cm' || w === 'mm' || w === 'm') {
        // Standalone unit word after expression -> ignore
      } else {
        return null;
      }
      i += wordMatch[0].length;
      continue;
    }

    // Unknown token -> bail cleanly
    return null;
  }

  if (tokens.length === 0) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpression = (): number => {
    let left = parseTerm();
    while (peek()?.kind === 'op' && (peek() as { kind: 'op'; value: string }).value.match(/[+-]/)) {
      const op = (consume() as { kind: 'op'; value: '+' | '-' }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseFactor();
    while (peek()?.kind === 'op' && (peek() as { kind: 'op'; value: string }).value.match(/[*/]/)) {
      const op = (consume() as { kind: 'op'; value: '*' | '/' }).value;
      const right = parseFactor();
      if (op === '/') {
        if (Math.abs(right) < 1e-6) return NaN;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  };

  const parseFactor = (): number => {
    const tok = peek();
    if (!tok) return NaN;
    if (tok.kind === 'op' && (tok.value === '+' || tok.value === '-')) {
      consume();
      const val = parseFactor();
      return tok.value === '-' ? -val : val;
    }
    if (tok.kind === 'lparen') {
      consume();
      const inner = parseExpression();
      if (peek()?.kind !== 'rparen') return NaN;
      consume();
      return inner;
    }
    if (tok.kind === 'num') {
      consume();
      return tok.value;
    }
    return NaN;
  };

  const result = parseExpression();
  if (pos !== tokens.length || !Number.isFinite(result) || result <= 0) {
    return null;
  }
  return Math.round(result * 10) / 10;
}

const HORIZONTAL_PERFILES = new Set<DiscountRulePerfil>(['riel', 'cabezal', 'zoclo']);
const VERTICAL_PERFILES = new Set<DiscountRulePerfil>(['jamba', 'cerco', 'traslape']);

export function computeDiscountRuleLengthCm(
  rule: DiscountRuleRecord,
  anchoCm: number,
  altoCm: number,
  numHojas: number = 2,
  orientationHint?: 'horizontal' | 'vertical'
): number | null {
  if (rule.formulaTexto && rule.formulaTexto.trim()) {
    const fromFormula = evaluateDiscountFormulaCm(rule.formulaTexto, anchoCm, altoCm, numHojas);
    if (fromFormula !== null && fromFormula >= 5) {
      return fromFormula;
    }
  }

  const descW =
    typeof rule.descuentoAnchoMm === 'number' && Number.isFinite(rule.descuentoAnchoMm)
      ? rule.descuentoAnchoMm / 10
      : null;
  const descH =
    typeof rule.descuentoAltoMm === 'number' && Number.isFinite(rule.descuentoAltoMm)
      ? rule.descuentoAltoMm / 10
      : null;

  const preferHorizontal =
    orientationHint === 'horizontal' ||
    (orientationHint !== 'vertical' &&
      (HORIZONTAL_PERFILES.has(rule.perfil) || (descW !== null && descH === null)));

  const preferVertical =
    orientationHint === 'vertical' ||
    (orientationHint !== 'horizontal' &&
      (VERTICAL_PERFILES.has(rule.perfil) || (descH !== null && descW === null)));

  if (preferHorizontal && descW !== null) {
    const raw =
      rule.perfil === 'zoclo' || (rule.perfil === 'cabezal' && rule.tipoAbertura === 'corrediza' && numHojas >= 2)
        ? (anchoCm - descW) / Math.max(1, numHojas)
        : anchoCm - descW;
    return raw >= 5 ? Math.round(raw * 10) / 10 : null;
  }

  if (preferVertical && descH !== null) {
    const raw = altoCm - descH;
    return raw >= 5 ? Math.round(raw * 10) / 10 : null;
  }

  if (descW !== null) {
    const raw = anchoCm - descW;
    return raw >= 5 ? Math.round(raw * 10) / 10 : null;
  }
  if (descH !== null) {
    const raw = altoCm - descH;
    return raw >= 5 ? Math.round(raw * 10) / 10 : null;
  }

  return null;
}

/**
 * Protects the fixed 4-profile Ventana de Proyección rules (`Cerco liso`, `Hoja lisa`,
 * `Junquillo`, and `Mosquitero fijo`) from being overwritten by generic or imported rules.
 */
export function isProtectedProyeccion4PerfilCase(
  lineaId: string,
  apertura?: string,
  tipoTrabajo?: string
): boolean {
  const ap = normToken(apertura);
  const tt = normToken(tipoTrabajo);
  const ln = normToken(lineaId);
  if (ap === 'proyeccion') return true;
  if (tt.includes('proyeccion')) return true;
  if ((ln === '1400' || ln === 'serie-1400') && (ap === 'proyeccion' || ap === 'abatible')) {
    return true;
  }
  return false;
}

export function doesRuleMatchLineaAndAbertura(
  rule: DiscountRuleRecord,
  lineaId: string,
  apertura?: string,
  tipoTrabajo?: string
): boolean {
  if (rule.activo === false) return false;

  // Match abertura first
  const tt = normToken(tipoTrabajo);
  const ap = normToken(apertura);
  let targetAbertura: DiscountRuleAbertura = 'corrediza';
  if (tt.includes('cancel') || lineaId === 'cancel-bano') {
    targetAbertura = 'bano';
  } else if (ap === 'proyeccion') {
    targetAbertura = 'proyeccion';
  } else if (ap === 'abatible' || tt.includes('puerta')) {
    targetAbertura = 'abatible';
  } else if (ap === 'fija' || ap === 'fijo' || lineaId === 'fijo3') {
    targetAbertura = 'fijo';
  } else {
    targetAbertura = 'corrediza';
  }

  if (rule.tipoAbertura !== targetAbertura) return false;

  // Match línea
  const rl = normToken(rule.linea);
  const ln = normToken(lineaId);

  if (ln === '2' || ln === 'linea-2') {
    return (
      rl === '2' ||
      /\b2\b/.test(rl) ||
      rl.includes('linea 2') ||
      rl.includes('nacional 2') ||
      rl.includes('serie 2')
    );
  }
  if (ln === '3' || ln === 'linea-3' || ln === 'fijo3') {
    return (
      rl === '3' ||
      /\b3\b/.test(rl) ||
      rl.includes('linea 3') ||
      rl.includes('nacional 3') ||
      rl.includes('serie 3')
    );
  }
  if (ln === '1400' || ln === 'serie-1400') {
    return rl.includes('1400');
  }
  if (ln === 'europea' || ln === 'euroalum-2500' || ln === 'euroalum-2800' || ln === 'euroalum-3800') {
    if (ln.includes('2500')) return rl.includes('2500');
    if (ln.includes('2800')) return rl.includes('2800');
    if (ln.includes('3800')) return rl.includes('3800');
    return rl.includes('europ') || rl.includes('espanol') || rl.includes('euroalum');
  }
  if (ln === 'cancel-bano' || ln === 'cancel-bano-lujo') {
    return rl.includes('bano') || rl.includes('cancel');
  }
  if (ln === '10000' || ln === 'monumental') {
    return rl.includes('10000') || rl.includes('monumental');
  }
  if (ln === 'serie-70' || ln === 'serie-80' || ln === 'serie-100') {
    return rl.includes(ln.replace('serie-', ''));
  }

  return rl.includes(ln) || ln.includes(rl);
}

export function classifyDespieceRowToDiscountPerfil(
  perfilId: string,
  nombre: string,
  orientacion?: 'horizontal' | 'vertical'
): DiscountRulePerfil | null {
  const hay = normToken(`${perfilId} ${nombre}`);
  if (hay.includes('mosquiter')) return 'mosquitero';
  if (hay.includes('junquillo')) return 'junquillo';
  if (hay.includes('intermedio') || hay.includes('9082') || hay.includes('9382')) return null;
  if (hay.includes('traslape')) return 'traslape';
  if (hay.includes('zoclo') || hay.includes('soclo')) return 'zoclo';
  if (hay.includes('riel')) return 'riel';
  if (
    (hay.includes('cabezal') && hay.includes('hoja')) ||
    (hay.includes('7836') && !hay.includes('marco'))
  ) {
    return 'zoclo';
  }
  if (
    (orientacion === 'horizontal' &&
      (hay.includes('cabezal') || hay.includes('cabecero') || hay.includes('superior'))) ||
    hay.includes('cabezal de marco') ||
    hay.includes('jamba superior')
  ) {
    return 'cabezal';
  }
  if (hay.includes('jamba')) return 'jamba';
  if (hay.includes('cabezal') || hay.includes('cabecero')) return 'cabezal';
  if (hay.includes('cerco')) return 'cerco';
  if (hay.includes('hoja')) return 'hoja';
  return null;
}

export interface DiscountApplicableRow {
  perfilId: string;
  nombre: string;
  funcion?: string;
  rol?: string;
  pzas?: number;
  cantidad?: number;
  medidaCm: number;
  orientacion?: 'horizontal' | 'vertical';
}

/**
 * Applies active Firestore discount rules (`reglas_descuento_lineas`) to calculated
 * despiece profile rows BEFORE generic fallback dimensions are used, while strictly
 * protecting Ventana de Proyección's 4 fixed profiles (`Cerco liso`, `Hoja lisa`,
 * `Junquillo`, and `Mosquitero fijo`).
 */
export function applyCloudDiscountRulesToPerfiles<T extends DiscountApplicableRow>(
  perfiles: T[],
  context: {
    lineaId: string;
    apertura?: string;
    tipoTrabajo?: string;
    anchoCm: number;
    altoCm: number;
    numHojas?: number;
    cantidad?: number;
    rules?: DiscountRuleRecord[];
  }
): { perfiles: T[]; appliedRuleIds: string[] } {
  const rules = context.rules ?? activeCloudDiscountRulesCache;
  if (!Array.isArray(rules) || rules.length === 0) {
    return { perfiles, appliedRuleIds: [] };
  }

  // Strictly preserve fixed 4-profile Ventana de Proyección rules
  if (isProtectedProyeccion4PerfilCase(context.lineaId, context.apertura, context.tipoTrabajo)) {
    return { perfiles, appliedRuleIds: [] };
  }

  const matchingRules = rules.filter((r) =>
    doesRuleMatchLineaAndAbertura(r, context.lineaId, context.apertura, context.tipoTrabajo)
  );
  if (matchingRules.length === 0) {
    return { perfiles, appliedRuleIds: [] };
  }

  const byPerfil = new Map<DiscountRulePerfil, DiscountRuleRecord>();
  for (const r of matchingRules) {
    byPerfil.set(r.perfil, r);
  }

  const appliedRuleIds: string[] = [];
  const qty = Math.max(1, Number(context.cantidad) || 1);
  const numHojas = Math.max(1, Number(context.numHojas) || 2);

  const updated = perfiles.map((row) => {
    const key = classifyDespieceRowToDiscountPerfil(row.perfilId, row.nombre, row.orientacion);
    if (!key) return row;
    const rule = byPerfil.get(key);
    if (!rule) return row;

    const computedCm = computeDiscountRuleLengthCm(
      rule,
      context.anchoCm,
      context.altoCm,
      numHojas,
      row.orientacion
    );
    if (computedCm === null) return row;

    if (!appliedRuleIds.includes(rule.docId)) {
      appliedRuleIds.push(rule.docId);
    }

    const formulaTag = rule.formulaTexto
      ? `Regla PDF: ${rule.formulaTexto}`
      : `Regla PDF (${rule.linea})`;

    const next: T = {
      ...row,
      medidaCm: computedCm,
    };

    if (typeof row.pzas === 'number' && rule.cantidadPiezas > 0) {
      next.pzas = rule.cantidadPiezas * qty;
    }
    if (typeof row.cantidad === 'number' && rule.cantidadPiezas > 0) {
      next.cantidad = rule.cantidadPiezas * qty;
    }
    if (typeof row.funcion === 'string') {
      next.funcion = row.funcion.includes('Regla PDF:')
        ? row.funcion
        : `${row.funcion} · ${formulaTag}`;
    }
    if (typeof row.rol === 'string') {
      next.rol = row.rol.includes('Regla PDF:') ? row.rol : `${row.rol} · ${formulaTag}`;
    }

    return next;
  });

  return { perfiles: updated, appliedRuleIds };
}
