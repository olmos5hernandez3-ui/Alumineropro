import { GoogleGenAI, Type } from '@google/genai';
import {
  isSketchCancelledError,
  isSketchTimeoutError,
  SKETCH_GEMINI_MODELS,
  SKETCH_SCAN_TIMEOUT_MS,
  SKETCH_THINKING_BUDGET,
  withAbortableTimeout,
} from './sketchScannerUtils';

export const GEMINI_DIRECT_MODEL = 'gemini-2.5-flash';

export const GEMINI_FALLBACK_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
] as const;

export interface GeminiSketchFijoSuperior {
  activo: boolean;
  alto: number;
  divisiones: number;
}

export interface GeminiSketchHojaItem {
  tipo: string;
  ancho: number;
}

export interface GeminiSketchSchemaResponse {
  tipo: string;
  ubicacion?: string;
  area?: string;
  configuracionHojas: string;
  cantidadHojas: number;
  anchoCm: number | string;
  altoCm: number | string;
  fijoSuperior?: GeminiSketchFijoSuperior;
  hojasDetalle?: GeminiSketchHojaItem[];
  observaciones: string;
  confianza?: string;
}

export interface GeminiMultiSketchSchemaResponse {
  piezas: GeminiSketchSchemaResponse[];
}

export interface CostSavingSuggestionItem {
  titulo: string;
  lineaAlternativa: string;
  herrajeAlternativo: string;
  ahorroEstimadoPct: string;
  detalle: string;
}

export interface CostSavingAdvisorResponse {
  resumen: string;
  ahorroEstimadoGlobal: string;
  sugerencias: CostSavingSuggestionItem[];
}

export function resolveGeminiApiKey(): string {
  // Soporta tanto process.env.GEMINI_API_KEY (inyectado vía Vite define / AI Studio)
  // como import.meta.env.VITE_GEMINI_API_KEY (Cloudflare Pages / Vite estático).
  let key = '';
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    if (metaEnv?.VITE_GEMINI_API_KEY) {
      key = String(metaEnv.VITE_GEMINI_API_KEY).trim();
    }
  } catch {
    // ignore outside Vite
  }
  if (!key) {
    try {
      if (typeof process !== 'undefined' && process.env?.GEMINI_API_KEY) {
        key = String(process.env.GEMINI_API_KEY).trim();
      }
    } catch {
      // ignore in browser without process shim
    }
  }
  return key;
}

function getDirectGeminiClient(): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      'Falta configurar GEMINI_API_KEY o VITE_GEMINI_API_KEY en las variables de entorno del proyecto para usar Gemini directamente desde el cliente.'
    );
  }
  return new GoogleGenAI({ apiKey });
}

function extractJsonText(rawText: string): string {
  const trimmed = String(rawText || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export function isModelNotFoundOrUnavailableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  const status = (err as { status?: number; code?: number } | null)?.status ??
    (err as { status?: number; code?: number } | null)?.code;
  return (
    status === 404 ||
    status === 400 ||
    /NOT_FOUND|404|model.*not.*found|not.*supported.*for.*generateContent|deprecated|unavailable/i.test(
      msg
    )
  );
}

async function generateWithFallbackModels(
  ai: GoogleGenAI,
  request: {
    contents: unknown;
    systemInstruction?: string;
    temperature?: number;
    thinkingBudget?: number;
    responseMimeType: string;
    responseSchema: Record<string, unknown>;
    models?: readonly string[];
    abortSignal?: AbortSignal;
  }
): Promise<{ text?: string; modelUsed: string }> {
  const candidateModels =
    request.models && request.models.length > 0 ? request.models : GEMINI_FALLBACK_MODELS;
  let lastError: unknown = null;
  for (let i = 0; i < candidateModels.length; i++) {
    if (request.abortSignal?.aborted) {
      throw request.abortSignal.reason instanceof Error
        ? request.abortSignal.reason
        : new Error('La solicitud a Gemini fue cancelada por tiempo límite.');
    }
    const model = candidateModels[i];
    try {
      const config: Record<string, unknown> = {
        responseMimeType: request.responseMimeType,
        responseSchema: request.responseSchema,
      };
      if (request.systemInstruction) {
        config.systemInstruction = request.systemInstruction;
      }
      if (request.abortSignal) {
        config.abortSignal = request.abortSignal;
      }
      if (typeof request.thinkingBudget === 'number' && model.startsWith('gemini-2.5')) {
        config.thinkingConfig = { thinkingBudget: request.thinkingBudget };
      }
      // Gemini 4 models should not receive explicit temperature overrides
      if (typeof request.temperature === 'number' && !model.startsWith('gemini-4')) {
        config.temperature = request.temperature;
      }
      const response = await ai.models.generateContent({
        model,
        contents: request.contents as Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'],
        config,
      });
      return { text: response.text, modelUsed: model };
    } catch (err) {
      lastError = err;
      if (
        request.abortSignal?.aborted ||
        isSketchTimeoutError(err) ||
        isSketchCancelledError(err)
      ) {
        throw err;
      }
      const hasNext = i < candidateModels.length - 1;
      if (hasNext && isModelNotFoundOrUnavailableError(err)) {
        console.warn(`[GeminiClient] Modelo ${model} no disponible, probando respaldo ${candidateModels[i + 1]}...`);
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Ningún modelo Gemini disponible respondió al analizar el croquis.');
}

function mapRawPieceToSchemaItem(raw: Record<string, unknown>): GeminiSketchSchemaResponse {
  const hojasStr = String(
    raw.configuracionHojas ?? raw.hojasDistribucion ?? raw.disposicionHojas ?? raw.hojas ?? ''
  ).trim();
  const ubicacion = String(raw.ubicacion ?? raw.area ?? '').trim();
  const anchoVal =
    raw.anchoCm !== undefined
      ? raw.anchoCm
      : raw.ancho !== undefined
        ? raw.ancho
        : 0;
  const altoVal =
    raw.altoCm !== undefined
      ? raw.altoCm
      : raw.alto !== undefined
        ? raw.alto
        : 0;
  return {
    tipo: String(raw.tipo || (hojasStr ? 'Ventana Corrediza' : 'Ventana Fija')),
    ubicacion,
    area: ubicacion,
    configuracionHojas: hojasStr || 'O',
    cantidadHojas: Math.max(1, Number(raw.cantidadHojas ?? raw.hojas) || 1),
    anchoCm:
      typeof anchoVal === 'number' || typeof anchoVal === 'string'
        ? anchoVal
        : Number(anchoVal) || 0,
    altoCm:
      typeof altoVal === 'number' || typeof altoVal === 'string'
        ? altoVal
        : Number(altoVal) || 0,
    ...(raw.fijoSuperior && typeof raw.fijoSuperior === 'object'
      ? { fijoSuperior: raw.fijoSuperior as GeminiSketchFijoSuperior }
      : {}),
    ...(raw.fijoInferior && typeof raw.fijoInferior === 'object'
      ? { fijoInferior: raw.fijoInferior as GeminiSketchFijoSuperior }
      : {}),
    ...(Array.isArray(raw.hojasDetalle)
      ? { hojasDetalle: raw.hojasDetalle as GeminiSketchHojaItem[] }
      : {}),
    observaciones: String(raw.observaciones ?? raw.notasFormateadas ?? raw.notas ?? ''),
    ...(typeof raw.confianza === 'string' ? { confianza: raw.confianza } : {}),
  };
}

let sketchBackendApiUnavailable = false;

async function scanSketchViaBackendApi(
  cleanBase64Jpeg: string,
  signal?: AbortSignal
): Promise<GeminiMultiSketchSchemaResponse> {
  const res = await fetch('/api/scan-sketch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: cleanBase64Jpeg,
      mimeType: 'image/jpeg',
    }),
    signal,
  });
  const contentType = String(res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    const err = new Error(
      `El endpoint /api/scan-sketch devolvió ${contentType || 'contenido no JSON'} (HTTP ${res.status}).`
    ) as Error & { status?: number; backendUnavailable?: boolean };
    err.status = res.status;
    err.backendUnavailable = true;
    throw err;
  }

  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    detail?: string;
    errorCode?: string;
    piezas?: Array<Record<string, unknown>>;
    result?: Record<string, unknown>;
    data?: Record<string, unknown>;
  };
  if (!res.ok || !payload.ok || (!Array.isArray(payload.piezas) && !payload.result && !payload.data)) {
    const err = new Error(
      payload.error || `No se pudo analizar el croquis en el servidor (HTTP ${res.status}).`
    ) as Error & { status?: number; code?: string; detail?: string; backendUnavailable?: boolean };
    err.status = res.status;
    if (payload.errorCode) err.code = payload.errorCode;
    if (typeof payload.detail === 'string' && payload.detail.trim()) {
      err.detail = payload.detail.trim();
    }
    if (
      res.status === 404 ||
      res.status === 405 ||
      (res.status === 503 && payload.errorCode === 'MISSING_API_KEY')
    ) {
      err.backendUnavailable = true;
    }
    throw err;
  }
  if (Array.isArray(payload.piezas) && payload.piezas.length > 0) {
    return {
      piezas: payload.piezas.map((item) => mapRawPieceToSchemaItem(item)),
    };
  }
  if (payload.result) {
    return {
      piezas: [mapRawPieceToSchemaItem(payload.result)],
    };
  }
  const d = payload.data!;
  const anchoMm = Number(d.ancho) || 0;
  const altoMm = Number(d.alto) || 0;
  return {
    piezas: [
      mapRawPieceToSchemaItem({
        ...d,
        anchoCm: anchoMm > 0 ? Math.round((anchoMm / 10) * 10) / 10 : 0,
        altoCm: altoMm > 0 ? Math.round((altoMm / 10) * 10) / 10 : 0,
      }),
    ],
  };
}

export async function analyzeSketchWithGemini(
  cleanBase64Jpeg: string,
  options?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<GeminiMultiSketchSchemaResponse> {
  const timeoutMs = options?.timeoutMs ?? SKETCH_SCAN_TIMEOUT_MS;
  return withAbortableTimeout(
    async (signal) => {
      // 1. Intentar primero el endpoint de servidor (/api/scan-sketch) cuando el backend JSON está activo
      if (!sketchBackendApiUnavailable && typeof fetch === 'function') {
        try {
          return await scanSketchViaBackendApi(cleanBase64Jpeg, signal);
        } catch (backendErr) {
          if (
            signal.aborted ||
            isSketchTimeoutError(backendErr) ||
            isSketchCancelledError(backendErr)
          ) {
            throw backendErr;
          }
          const flagged = backendErr as { backendUnavailable?: boolean } | null;
          const shouldFallback = Boolean(flagged?.backendUnavailable) || backendErr instanceof TypeError;
          if (shouldFallback && resolveGeminiApiKey()) {
            sketchBackendApiUnavailable = true;
          } else {
            throw backendErr;
          }
        }
      }

      const ai = getDirectGeminiClient();
  const systemInstruction =
    'Eres un técnico maestro aluminiero experto en lectura de fotografías de libreta (tanto fotos directas de cámara de celular con perspectiva/sombras/márgenes como imágenes subidas de galería). ' +
    'REGLA CRÍTICA DE SEGMENTACIÓN MÚLTIPLE: Antes de responder, inspecciona los 4 cuadrantes de toda la fotografía (arriba-izquierda, arriba-derecha, abajo-izquierda, abajo-derecha) y cuenta TODOS los croquis independientes de ventanas, puertas o canceles dibujados en la hoja. ' +
    'Si hay 2, 3, 4 o más dibujos separados en la misma foto, DEBES devolver TODOS y cada uno como elementos separados dentro de `piezas: [...]`. JAMÁS te detengas en el primer croquis ni fusiones dos dibujos distintos en uno solo.';
  const prompt = [
    'Eres un técnico experto en cancelería de aluminio y vidrio en México.',
    'Analiza TODA la fotografía de esta hoja de libreta / croquis hechos a mano (incluso si fue tomada directo con cámara de celular con fondo de mesa, renglones, inclinación o sombras), recorriendo TODOS los cuadrantes de arriba hacia abajo y de izquierda a derecha.',
    'Reglas críticas:',
    '1. MULTI-CROQUIS OBLIGATORIO: Extrae TODAS las ventanas, puertas o canceles separados que aparezcan en la hoja (pueden ser 1, 2, 3, 4 o más croquis en una misma página) dentro del arreglo `piezas: [...]`. Nunca te quedes solo con la primera ventana ni omitas ningún dibujo separado.',
    '2. UBICACIÓN: Si hay texto manuscrito anotado junto, encima o debajo de un dibujo (ej. "Sala", "Baño", "Recámara 1", "Cocina", "Patio"), colócalo en `ubicacion` de esa pieza (o "" si no aparece texto).',
    '3. RECTÁNGULO SIN LETRAS: Si un croquis no tiene letra X, O, P, AI ni AD adentro (es solo un rectángulo con medidas), asígnalo por defecto como tipo: "Ventana Fija", configuracionHojas: "O", cantidadHojas: 1.',
    '4. Nomenclatura mexicana estándar de taller (NUNCA separes los códigos AI ni AD en letras sueltas):',
    '   - O = Hoja Fija',
    '   - X = Hoja Corrediza / Móvil',
    '   - P = Hoja Proyección / Proyectante (abre hacia afuera desde abajo)',
    '   - AI = Abatible Izquierda (bisagra izquierda)',
    '   - AD = Abatible Derecha (bisagra derecha)',
    '   Ejemplos válidos: "O", "O-X", "X-O", "X-X", "O-X-O", "O-X-X-O", "P", "O-P", "AI", "AD", "AI-AD", "O-AI-AD".',
    '5. Fijo superior / Montante (2 niveles verticales):',
    '   - Si el dibujo tiene un fijo horizontal arriba (ej. 50 cm arriba y hojas debajo de 285 cm para un alto total de 335 cm), devuelve fijoSuperior: { activo: true, alto: 50, divisiones: 1 } (en cm).',
    '   - Si NO tiene fijo superior, devuelve fijoSuperior: { activo: false, alto: 0, divisiones: 0 }.',
    '6. Anchos parciales por hoja inferior (hojasDetalle):',
    '   - Devuelve cada hoja inferior de izquierda a derecha en hojasDetalle con { tipo: "O"|"X"|"P"|"AI"|"AD", ancho: <cm> }.',
    '   - Si el croquis indica anchos distintos por hoja, respeta esos anchos exactos.',
    '7. UNIDADES MIXTAS: Convierte SIEMPRE cada cota de manera independiente a CENTÍMETROS (cm) respetando decimales (ej. 77.5, 57.5):',
    '   - Si el ancho dice "77 cm" y el alto dice "1.18 mts", convierte ambos a centímetros -> anchoCm: 77, altoCm: 118.',
    '   - Si una cota dice milímetros (ej. 1500 mm), divide entre 10 -> 150 cm.',
    '   - Si una cota dice metros (ej. 1.18 mts o 1.20 m), multiplica por 100 -> 118 cm o 120 cm.',
    '   - Si ya está en cm (ej. 77 cm, 77.5 cm, 57.5), déjala en cm.',
    '8. Incluye en observaciones cualquier nota adicional escrita junto a esa pieza (línea/serie, color, tipo de vidrio, mosquitero, etc.).',
    'Responde exclusivamente con el objeto JSON `{ "piezas": [...] }` solicitado.',
  ].join('\n');

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      piezas: {
        type: Type.ARRAY,
        description:
          'Todas las ventanas, puertas o canceles separados visibles en la hoja, ordenados de arriba hacia abajo y de izquierda a derecha.',
        items: {
          type: Type.OBJECT,
          properties: {
            tipo: {
              type: Type.STRING,
              description:
                'Ventana Fija | Ventana Corrediza | Ventana Abatible / Proyección | Puerta | Cancel de Baño | Mosquitero abatible. Por defecto "Ventana Fija" si no hay letras X/O/P adentro.',
            },
            ubicacion: {
              type: Type.STRING,
              description:
                'Habitación o ubicación anotada junto al dibujo (ej. "Sala", "Baño", "Recámara 1"), o "" si no tiene texto.',
            },
            configuracionHojas: {
              type: Type.STRING,
              description:
                'Configuración de hojas inferiores separadas por guion: O, O-X, X-O, X-X, O-X-O, P, O-P, AI, AD, AI-AD, O-AI-AD. Usa "O" si el rectángulo no tiene letras adentro.',
            },
            cantidadHojas: {
              type: Type.NUMBER,
              description: 'Cantidad total entera de hojas inferiores (1 para fija simple).',
            },
            anchoCm: {
              type: Type.NUMBER,
              description: 'Ancho total convertido a centímetros (cm), ej. 77, 77.5, 120, 57.5.',
            },
            altoCm: {
              type: Type.NUMBER,
              description: 'Alto total convertido a centímetros (cm), ej. 118, 117, 57.5.',
            },
            fijoSuperior: {
              type: Type.OBJECT,
              description: 'Fijo / montante superior horizontal cuando existen 2 niveles verticales.',
              properties: {
                activo: { type: Type.BOOLEAN },
                alto: { type: Type.NUMBER, description: 'Altura del fijo superior en cm (0 si inactivo).' },
                divisiones: {
                  type: Type.NUMBER,
                  description: 'Divisiones verticales del fijo superior (1+ si activo, 0 si inactivo).',
                },
              },
              required: ['activo', 'alto', 'divisiones'],
            },
            hojasDetalle: {
              type: Type.ARRAY,
              description: 'Lista ordenada de hojas inferiores de izquierda a derecha con su tipo y ancho individual en cm.',
              items: {
                type: Type.OBJECT,
                properties: {
                  tipo: { type: Type.STRING, description: 'O | X | P | AI | AD' },
                  ancho: { type: Type.NUMBER, description: 'Ancho individual de esta hoja en cm.' },
                },
                required: ['tipo', 'ancho'],
              },
            },
            observaciones: {
              type: Type.STRING,
              description: 'Notas adicionales legibles en el croquis.',
            },
            confianza: {
              type: Type.STRING,
              description: '"alta", "media" o "baja".',
            },
          },
          required: [
            'tipo',
            'ubicacion',
            'configuracionHojas',
            'cantidadHojas',
            'anchoCm',
            'altoCm',
            'fijoSuperior',
            'hojasDetalle',
            'observaciones',
          ],
        },
      },
    },
    required: ['piezas'],
  };

      let rawText = '';
      const result = await generateWithFallbackModels(ai, {
        models: SKETCH_GEMINI_MODELS,
        abortSignal: signal,
        systemInstruction,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: 'image/jpeg',
                  data: cleanBase64Jpeg,
                },
              },
              { text: prompt },
            ],
          },
        ],
        temperature: 0.1,
        thinkingBudget: SKETCH_THINKING_BUDGET,
        responseMimeType: 'application/json',
        responseSchema,
      });
      rawText = result.text || '';

      if (!rawText.trim()) {
        throw new Error('Gemini devolvió una respuesta vacía al analizar el croquis.');
      }

      const parsed = JSON.parse(extractJsonText(rawText)) as
        | {
            piezas?: Array<Record<string, unknown>>;
            ventanas?: Array<Record<string, unknown>>;
            croquis?: Array<Record<string, unknown>>;
            items?: Array<Record<string, unknown>>;
          }
        | Array<Record<string, unknown>>
        | Record<string, unknown>;
      const rawPiezas = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as { piezas?: unknown }).piezas)
          ? (parsed as { piezas: Array<Record<string, unknown>> }).piezas
          : Array.isArray((parsed as { ventanas?: unknown }).ventanas)
            ? (parsed as { ventanas: Array<Record<string, unknown>> }).ventanas
            : Array.isArray((parsed as { croquis?: unknown }).croquis)
              ? (parsed as { croquis: Array<Record<string, unknown>> }).croquis
              : Array.isArray((parsed as { items?: unknown }).items)
                ? (parsed as { items: Array<Record<string, unknown>> }).items
                : [parsed as Record<string, unknown>];

      return {
        piezas: rawPiezas.map((item) => mapRawPieceToSchemaItem(item)),
      };
    },
    {
      timeoutMs,
      externalSignal: options?.signal,
    }
  );
}

export async function suggestCostSavingsWithGemini(payload: {
  proyecto: string;
  totalMXN: number;
  partidasResumen: string[];
  perfilesResumen: string[];
  herrajesResumen: string[];
}): Promise<CostSavingAdvisorResponse> {
  const ai = getDirectGeminiClient();
  const prompt = [
    'Eres un asesor maestro aluminiero y comprador experto en cancelería de aluminio en México (Cuprum, Indalum, Extrusiones Metálicas, Perfileto, Herralum, Panorama, Alumer).',
    'El usuario quiere saber "¿Cómo bajar el costo de este armado?" SIN sacrificar seguridad estructural.',
    'Analiza el despiece y cotización actual y propone 3 a 4 alternativas concretas y compatibles en el mercado mexicano:',
    '- Sugiere cambios a líneas compatibles más económicas cuando aplique (ej. Línea 3" a Línea 2" en claros pequeños <=1.50 m, Europea Serie 70 a Serie 50 o Nacional 3", Puerta Pesada a Puerta Económica en interiores).',
    '- Sugiere herrajes, escuadras, felpas o viniles compatibles más económicos (ej. carretilla tándem nacional vs europea, jaladera de embutir estándar vs chapa multipunto en ventanas secundarias).',
    '- Sugiere optimización de acabados/colores o vidrio cuando ayude a reducir costo.',
    '',
    `Proyecto: ${payload.proyecto || 'Cotización actual'}`,
    `Total actual aproximado: $${Math.round(payload.totalMXN)} MXN`,
    'Partidas:',
    ...payload.partidasResumen.slice(0, 12),
    'Perfiles requeridos:',
    ...payload.perfilesResumen.slice(0, 15),
    'Herrajes, escuadras, felpas y viniles:',
    ...payload.herrajesResumen.slice(0, 15),
  ].join('\n');

  const result = await generateWithFallbackModels(ai, {
    contents: prompt,
    temperature: 0.35,
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        resumen: {
          type: Type.STRING,
          description: 'Diagnóstico breve de 1-2 frases sobre dónde está el mayor potencial de ahorro.',
        },
        ahorroEstimadoGlobal: {
          type: Type.STRING,
          description: 'Rango estimado de ahorro total, ej. "12% – 20% aprox."',
        },
        sugerencias: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              titulo: { type: Type.STRING },
              lineaAlternativa: { type: Type.STRING },
              herrajeAlternativo: { type: Type.STRING },
              ahorroEstimadoPct: { type: Type.STRING },
              detalle: { type: Type.STRING },
            },
            required: [
              'titulo',
              'lineaAlternativa',
              'herrajeAlternativo',
              'ahorroEstimadoPct',
              'detalle',
            ],
          },
        },
      },
      required: ['resumen', 'ahorroEstimadoGlobal', 'sugerencias'],
    },
  });

  const rawText = result.text || '';
  if (!rawText.trim()) {
    throw new Error('Gemini devolvió una respuesta vacía al generar recomendaciones de ahorro.');
  }

  const parsed = JSON.parse(extractJsonText(rawText)) as Partial<CostSavingAdvisorResponse>;
  return {
    resumen: String(parsed.resumen || 'Alternativas sugeridas para optimizar el costo del armado.'),
    ahorroEstimadoGlobal: String(parsed.ahorroEstimadoGlobal || '10% – 18% aprox.'),
    sugerencias: Array.isArray(parsed.sugerencias)
      ? parsed.sugerencias.map((s) => ({
          titulo: String(s?.titulo || 'Optimización sugerida'),
          lineaAlternativa: String(s?.lineaAlternativa || 'Misma línea'),
          herrajeAlternativo: String(s?.herrajeAlternativo || 'Herraje compatible'),
          ahorroEstimadoPct: String(s?.ahorroEstimadoPct || '5% – 12%'),
          detalle: String(s?.detalle || ''),
        }))
      : [],
  };
}

export const CATALOG_VISION_MODELS = [
  'gemini-2.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemini-2.5-flash-lite',
] as const;

export interface CatalogPageExtractionResult {
  skipPage: boolean;
  skipReason?: string;
  esPaginaHerrajes?: boolean;
  items: Array<Record<string, unknown>>;
  modelUsed?: string;
}

let catalogBackendApiUnavailable = false;

function buildStatusError(message: string, status?: number): Error & { status?: number } {
  const err = new Error(message) as Error & { status?: number };
  if (typeof status === 'number' && Number.isFinite(status)) {
    err.status = status;
  }
  return err;
}

async function extractCatalogPageDirectWithGemini(params: {
  cleanBase64: string;
  mimeType: string;
  mode: 'perfiles' | 'herrajes';
  marca: string;
  pageNumber: number;
}): Promise<CatalogPageExtractionResult> {
  const { cleanBase64, mimeType, mode, marca, pageNumber } = params;
  const ai = getDirectGeminiClient();

  const modeBFamiliasEnum = [
    'Barras',
    'Bisagras',
    'Carretillas',
    'Escuadras',
    'Jaladeras',
    'Chapas',
    'Selladores',
    'Telas Mosquiteras',
    'Viniles',
    'Línea Europea',
    'Cancel de Baño',
    'Conectores',
    'Sistemas Corredizos',
  ];

  const systemInstruction =
    mode === 'perfiles'
      ? 'Eres un ingeniero experto en extrusión y catálogos técnicos de perfiles de aluminio arquitectónico en México (Cuprum, Indalum, Extrusiones Metálicas, Eurovent, Alumer, Panorama, Perfiletto). ' +
        'Analiza esta página de catálogo con MÁXIMA EXHAUSTIVIDAD y SIN PRISA. Si es portada, contraportada, índice general, página institucional/texto sin dibujos técnicos ni productos, o página en blanco, devuelve skipPage: true y items: []. ' +
        'REGLA OBLIGATORIA DE LECTURA EXHAUSTIVA EN PÁGINAS DENSAS (CERO OMISIONES Y CERO DUPLICADOS): NO aceleres ni saltes piezas en láminas densas. Barre la página COMPLETA en orden de lectura estricto: de ARRIBA HACIA ABAJO por filas y de IZQUIERDA A DERECHA por columnas, inspeccionando cada cuadrante y cada tabla de la lámina. Extrae ABSOLUTAMENTE TODAS las secciones transversales y claves presentes en la hoja (aunque haya 5, 6, 7, 8 o más perfiles en una misma lámina). JAMÁS te detengas en los primeros 1–3 perfiles ni agrupes dos dibujos en un mismo box_2d. Si un mismo perfil (misma clave) aparece tanto en dibujo como en tabla en la misma página, combínalo en UN SOLO objeto sin duplicar la clave. ' +
        'REGLA DE DETECCIÓN AUTOMÁTICA DE HERRAJES / ACCESORIOS: Aunque estés en Modo A (Perfiles de Aluminio), si la página completa corresponde a herrajes o accesorios (carretillas, bisagras, jaladeras, chapas, cerraduras, pasadores, brazos de proyección, escuadras, felpas, viniles, selladores, empaques) marca esPaginaHerrajes: true y tipoDetectado: "herraje" (llenando familia y categoria); si en una lámina mixta aparece algún herraje/accesorio real junto a perfiles, clasifica ese artículo como tipoDetectado: "herraje". Los perfiles extruidos de aluminio en barra de 6.10 m deben mantenerse SIEMPRE como tipoDetectado: "perfil". ' +
        'REGLA DE ROL EN EL SISTEMA VINCULADO A LA SERIE/LÍNEA: Para cada perfil extruido (tipoDetectado: "perfil"), detecta automáticamente desde el nombre/encabezado su rolSistema usando EXACTAMENTE una de estas etiquetas: "Marco / Chambrana", "Riel", "Cerco", "Traslape", "Zoclo", "Cabezal", "Junquillo", "Mosquitero", "Batiente" o "Tubo/Ángulo", y vincúlalo con su SERIE / LÍNEA real en el campo serie (ej. "Corrediza Serie 1 1/2\\"", "Corrediza Serie 2\\"", "Corrediza Serie 3\\"", "Ventila Proyección", "Bolsa Serie 1 1/2\\"", "Serie 1400"). ' +
        'REGLA CRÍTICA DE SEPARACIÓN ENTRE "medidas" Y "serie": ' +
        '- medidas (OBLIGATORIO para perfiles — NUNCA VACÍO): Extrae EXCLUSIVAMENTE aquí las acotaciones dimensionales del plano o tabla en formato anchoPulg" [anchoMm mm] x altoPulg" [altoMm mm] (ej. 1 1/2" [38.1 mm] x 1 3/4" [44.45 mm]) y llena también anchoPulg, anchoMm, altoPulg, altoMm. ' +
        '- serie (SOLO NOMBRE DEL SISTEMA): Coloca ÚNICAMENTE el nombre del sistema arquitectónico (ej. Corrediza Serie 1 1/2", Corrediza Serie 2", Corrediza Serie 3", Ventila Proyección, Bolsa Serie 1 1/2", Serie 1400). JAMÁS pongas cotas ni mm dentro de serie. ' +
        'Para cada pieza extrae: tipoDetectado ("perfil" o "herraje"), clave (código exacto), nombre (nombre limpio con mayúscula inicial), etiqueta (texto exacto debajo del dibujo), serie (solo nombre del sistema/línea), rolSistema (para perfiles), medidas (acotaciones en Pulg [mm] o presentación), anchoPulg, anchoMm, altoPulg, altoMm, largoBarra ("6.10 m" para perfiles), familia/categoria/acabadosColores/aplicacion (si es herraje) y el campo OBLIGATORIO box_2d: [ymin, xmin, ymax, xmax] en escala entera normalizada de 0 a 1000. ' +
        'REGLA CRÍTICA DE CLAVE Y NOMBRE: NUNCA dejes clave ni nombre vacíos. Si el texto impreso debajo del dibujo dice por ejemplo "9073 BOLSA" o "7518 CHAMBRANA", sepáralo SIEMPRE en clave y nombre sin repetir la clave dentro del nombre. ' +
        'REGLA CRÍTICA DE box_2d: NUNCA omitas box_2d ni devuelvas [0,0,0,0]. Cada box_2d debe rodear de forma INDIVIDUAL y limpia únicamente ESE dibujo técnico o producto y sus cotas sin invadir piezas vecinas.'
      : 'Eres un especialista experto en catálogos extensos de herrajes, selladores, silicones, viniles, felpas, telas mosquiteras e insumos —y también perfiles de aluminio— para cancelería y vidrio templado en México (Herralum, Bruken, Sika, Dow, Extrusiones Metálicas, Cuprum). ' +
        'REGLA CRÍTICA DE FILTRADO DE PÁGINAS: IGNORA COMPLETAMENTE tablas de índice o contenido, portadas, contraportadas, directorios, páginas divisorias de sección sin claves individuales de producto, páginas institucionales y banners laterales decorativos. Si la página es cualquiera de esos tipos o no contiene fichas individuales con clave real de producto, devuelve OBLIGATORIAMENTE skipPage: true, skipReason e items: []. ' +
        'REGLA OBLIGATORIA MULTI-PIEZA: Recorre TODA la cuadrícula de la página de arriba hacia abajo y de izquierda a derecha y extrae TODAS las fichas individuales visibles (2 a 7+ por página, nunca te detengas en 1 sola), asignando a cada ficha su propio box_2d limpio e individual sin duplicar claves en la misma página. ' +
        'REGLA DE AUTOCLASIFICACIÓN (tipoDetectado): Marca tipoDetectado: "herraje" para herrajes/accesorios (carretillas, jaladeras, cerraduras, viniles, felpas, bisagras, selladores, escuadras); marca tipoDetectado: "perfil" si es un perfil extruido de aluminio con medidas en pulg/mm y barra de 6.10 m. ' +
        'CLASIFICACIÓN OBLIGATORIA POR FAMILIA (para herrajes): asigna familia usando EXACTAMENTE una de estas 13 familias: ' +
        '"Barras", "Bisagras", "Carretillas", "Escuadras", "Jaladeras", "Chapas", "Selladores", "Telas Mosquiteras", "Viniles", "Línea Europea", "Cancel de Baño", "Conectores" o "Sistemas Corredizos". ' +
        'Para cada ficha extrae: tipoDetectado, clave, nombre, familia, categoria, material, acabadosColores, presentacion, medidas, anchoPulg/anchoMm/altoPulg/altoMm/largoBarra (si es perfil), aplicacion y el campo OBLIGATORIO box_2d: [ymin, xmin, ymax, xmax] (0-1000) rodeando únicamente la fotografía o diagrama técnico individual del producto.';

  const responseSchema =
    mode === 'perfiles'
      ? {
          type: Type.OBJECT,
          properties: {
            skipPage: { type: Type.BOOLEAN },
            skipReason: { type: Type.STRING },
            esPaginaHerrajes: {
              type: Type.BOOLEAN,
              description:
                'true si esta página completa corresponde a herrajes o accesorios en lugar de perfiles extruidos.',
            },
            items: {
              type: Type.ARRAY,
              description:
                'Lista exhaustiva en orden de lectura (arriba→abajo, izquierda→derecha) y sin duplicados de TODAS las secciones transversales, perfiles o herrajes individuales presentes en la página (5, 6, 7+ elementos sin omitir ninguno).',
              items: {
                type: Type.OBJECT,
                properties: {
                  tipoDetectado: {
                    type: Type.STRING,
                    enum: ['perfil', 'herraje'],
                    description:
                      '"perfil" para perfiles extruidos de aluminio; "herraje" si la pieza o la página es de herrajes/accesorios.',
                  },
                  clave: { type: Type.STRING },
                  nombre: { type: Type.STRING },
                  etiqueta: { type: Type.STRING },
                  serie: {
                    type: Type.STRING,
                    description:
                      'ÚNICAMENTE el nombre del sistema/línea (ej. Corrediza Serie 1 1/2", Corrediza Serie 2", Corrediza Serie 3", Ventila Proyección). NUNCA incluir cotas dimensionales ni mm aquí.',
                  },
                  rolSistema: {
                    type: Type.STRING,
                    description:
                      'Rol en el sistema detectado para perfiles: Marco / Chambrana, Riel, Cerco, Traslape, Zoclo, Cabezal, Junquillo, Mosquitero, Batiente o Tubo/Ángulo.',
                  },
                  medidas: {
                    type: Type.STRING,
                    description:
                      'OBLIGATORIO para perfiles (nunca vacío): acotaciones dimensionales del plano o tabla en formato Pulg [mm] (ej. 1 1/2" [38.1 mm] x 1 3/4" [44.45 mm]).',
                  },
                  anchoPulg: { type: Type.STRING },
                  anchoMm: { type: Type.NUMBER },
                  altoPulg: { type: Type.STRING },
                  altoMm: { type: Type.NUMBER },
                  largoBarra: { type: Type.STRING },
                  familia: { type: Type.STRING },
                  categoria: { type: Type.STRING },
                  presentacion: { type: Type.STRING },
                  acabadosColores: { type: Type.STRING },
                  aplicacion: { type: Type.STRING },
                  box_2d: {
                    type: Type.ARRAY,
                    description:
                      'Obligatorio: coordenadas individuales [ymin, xmin, ymax, xmax] en escala 0-1000 rodeando limpiamente SOLO este dibujo técnico o producto y sus cotas sin invadir piezas vecinas.',
                    items: { type: Type.NUMBER },
                  },
                },
                required: ['tipoDetectado', 'clave', 'nombre', 'serie', 'medidas', 'box_2d'],
              },
            },
          },
          required: ['skipPage', 'items'],
        }
      : {
          type: Type.OBJECT,
          properties: {
            skipPage: { type: Type.BOOLEAN },
            skipReason: { type: Type.STRING },
            items: {
              type: Type.ARRAY,
              description:
                'Lista exhaustiva de TODAS las fichas individuales visibles en la página (extraer todos los productos sin omitir ninguno).',
              items: {
                type: Type.OBJECT,
                properties: {
                  tipoDetectado: {
                    type: Type.STRING,
                    enum: ['herraje', 'perfil'],
                    description:
                      '"herraje" para accesorios/herrajes; "perfil" si es perfil extruido de aluminio en barra de 6.10 m con medidas en pulg/mm.',
                  },
                  clave: { type: Type.STRING },
                  nombre: { type: Type.STRING },
                  etiqueta: { type: Type.STRING },
                  familia: {
                    type: Type.STRING,
                    enum: modeBFamiliasEnum,
                    description:
                      'Familia exacta según el encabezado de página del catálogo de herrajes.',
                  },
                  serie: { type: Type.STRING },
                  categoria: { type: Type.STRING },
                  material: { type: Type.STRING },
                  medidas: { type: Type.STRING },
                  anchoPulg: { type: Type.STRING },
                  anchoMm: { type: Type.NUMBER },
                  altoPulg: { type: Type.STRING },
                  altoMm: { type: Type.NUMBER },
                  largoBarra: { type: Type.STRING },
                  presentacion: { type: Type.STRING },
                  acabadosColores: { type: Type.STRING },
                  aplicacion: { type: Type.STRING },
                  box_2d: {
                    type: Type.ARRAY,
                    description:
                      'Obligatorio: coordenadas individuales [ymin, xmin, ymax, xmax] en escala 0-1000 rodeando la fotografía o diagrama técnico individual del producto (sin banners laterales).',
                    items: { type: Type.NUMBER },
                  },
                },
                required: ['tipoDetectado', 'clave', 'nombre', 'familia', 'categoria', 'box_2d'],
              },
            },
          },
          required: ['skipPage', 'items'],
        };

  let lastError: unknown = null;
  for (let i = 0; i < CATALOG_VISION_MODELS.length; i++) {
    const model = CATALOG_VISION_MODELS[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: cleanBase64,
                },
              },
              {
                text:
                  `Marca / Proveedor: ${marca}. Página ${pageNumber}. ` +
                  'IMPORTANTE — LECTURA EXHAUSTIVA SIN SALTAR PIEZAS: Barre la hoja COMPLETA de arriba hacia abajo y de izquierda a derecha, revisando todas las filas, columnas y tablas. Extrae en JSON estricto TODAS las secciones transversales, claves o productos visibles en esta página (aunque haya 5, 6, 7 o más piezas en la misma lámina; NO aceleres ni te detengas en los primeros), o indica skipPage=true si es portada/índice/vacía. ' +
                  (mode === 'perfiles'
                    ? 'Para CADA perfil individual (sin duplicar la misma clave en la hoja): separa clave y nombre (ej. "7518 CHAMBRANA" -> clave "7518", nombre "Chambrana"), asigna rolSistema exacto (Marco / Chambrana, Riel, Cerco, Traslape, Zoclo, Cabezal, Junquillo, Mosquitero, Batiente o Tubo/Ángulo), coloca en serie ÚNICAMENTE el nombre del sistema/línea (ej. Corrediza Serie 1 1/2", Corrediza Serie 2", Corrediza Serie 3", Ventila Proyección), coloca en medidas TODAS las acotaciones del plano/tabla en Pulg [mm] y su box_2d individual [ymin, xmin, ymax, xmax] (0-1000). Si la página o alguna pieza corresponde a herrajes/accesorios (carretillas, bisagras, jaladeras, chapas, felpas, viniles, brazos, escuadras), clasifícala automáticamente con tipoDetectado="herraje" (y esPaginaHerrajes=true si toda la hoja es de herrajes).'
                    : 'Ignora tablas de índice, portadas, páginas divisorias sin claves y banners laterales. Extrae TODAS las fichas individuales sin duplicar claves, con Clave real, Nombre/Descripción, tipoDetectado ("herraje" o "perfil"), familia exacta, material/acabados y box_2d individual [ymin, xmin, ymax, xmax] (0-1000).'),
              },
            ],
          },
        ],
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema,
        },
      });

      const rawText = (response.text || '').trim();
      if (!rawText) {
        lastError = new Error(`Respuesta vacía de ${model} en página ${pageNumber}.`);
        continue;
      }
      const parsed = JSON.parse(extractJsonText(rawText)) as {
        skipPage?: boolean;
        skipReason?: string;
        esPaginaHerrajes?: boolean;
        items?: Array<Record<string, unknown>>;
      };
      const items = Array.isArray(parsed.items) ? parsed.items : [];
      return {
        skipPage: Boolean(parsed.skipPage) || items.length === 0,
        skipReason: typeof parsed.skipReason === 'string' ? parsed.skipReason : undefined,
        esPaginaHerrajes: Boolean(parsed.esPaginaHerrajes),
        items,
        modelUsed: model,
      };
    } catch (err) {
      lastError = err;
      const hasNext = i < CATALOG_VISION_MODELS.length - 1;
      if (hasNext && isModelNotFoundOrUnavailableError(err)) {
        console.warn(
          `[CatalogImporter] Modelo ${model} no disponible, probando respaldo ${CATALOG_VISION_MODELS[i + 1]}...`
        );
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`No se pudo analizar la página ${pageNumber} con Gemini Vision.`);
}

export async function extractCatalogPageWithGemini(params: {
  imageBase64: string;
  mimeType?: string;
  mode: 'perfiles' | 'herrajes';
  marca: string;
  pageNumber: number;
}): Promise<CatalogPageExtractionResult> {
  const mimeType = params.mimeType || 'image/jpeg';
  const rawBase64 = String(params.imageBase64 || '').trim();
  const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
  if (!cleanBase64 || cleanBase64.length < 100) {
    throw buildStatusError('La imagen renderizada de la página está vacía o corrupta.', 400);
  }

  // 1. Try server-side Express route first when available (keeps key server-side in full-stack deploys)
  if (!catalogBackendApiUnavailable && typeof fetch === 'function') {
    let shouldFallbackToDirect = false;
    let backendFailureMessage = '';
    try {
      const resp = await fetch('/api/admin/extract-catalog-page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: rawBase64,
          mimeType,
          mode: params.mode,
          marca: params.marca,
          pageNumber: params.pageNumber,
        }),
      });

      const contentType = String(resp.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        // Static hosting (e.g. Cloudflare Pages _redirects) returns HTML instead of JSON API
        shouldFallbackToDirect = true;
        backendFailureMessage = `El endpoint /api/admin/extract-catalog-page devolvió ${contentType || 'contenido no JSON'} (HTTP ${resp.status}).`;
      } else {
        const json = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          skipPage?: boolean;
          skipReason?: string;
          esPaginaHerrajes?: boolean;
          items?: Array<Record<string, unknown>>;
          modelUsed?: string;
          errorCode?: string;
          status?: number;
          error?: string;
        };

        if (resp.ok && json.ok) {
          const items = Array.isArray(json.items) ? json.items : [];
          return {
            skipPage: Boolean(json.skipPage) || items.length === 0,
            skipReason: typeof json.skipReason === 'string' ? json.skipReason : undefined,
            esPaginaHerrajes: Boolean(json.esPaginaHerrajes),
            items,
            modelUsed: json.modelUsed,
          };
        }

        if (
          resp.status === 404 ||
          resp.status === 405 ||
          (resp.status === 503 && json.errorCode === 'MISSING_API_KEY')
        ) {
          shouldFallbackToDirect = true;
          backendFailureMessage = json.error || `HTTP ${resp.status}`;
        } else {
          const status = Number(json.status || resp.status) || resp.status;
          throw buildStatusError(json.error || `HTTP ${status}`, status);
        }
      }
    } catch (err) {
      if (err instanceof TypeError) {
        shouldFallbackToDirect = true;
        backendFailureMessage = err.message;
      } else {
        throw err;
      }
    }

    if (shouldFallbackToDirect) {
      const directKey = resolveGeminiApiKey();
      if (directKey) {
        catalogBackendApiUnavailable = true;
      } else {
        throw buildStatusError(
          backendFailureMessage ||
            'No hay backend /api/admin/extract-catalog-page disponible ni GEMINI_API_KEY configurada.',
          503
        );
      }
    }
  }

  // 2. Fallback to the same direct @google/genai client used by Escáner IA de Levantamiento Rápido
  return extractCatalogPageDirectWithGemini({
    cleanBase64,
    mimeType,
    mode: params.mode,
    marca: params.marca,
    pageNumber: params.pageNumber,
  });
}

export interface DiscountRulesPageExtractionResult {
  skipPage: boolean;
  skipReason?: string;
  rules: Array<Record<string, unknown>>;
  modelUsed?: string;
}

async function extractDiscountRulesDirectWithGemini(params: {
  cleanBase64: string;
  mimeType: string;
  marca: string;
  lineaHint?: string;
  pageNumber: number;
}): Promise<DiscountRulesPageExtractionResult> {
  const { cleanBase64, mimeType, marca, lineaHint, pageNumber } = params;
  const ai = getDirectGeminiClient();

  const systemInstruction =
    'Eres un ingeniero experto en cancelería de aluminio en México y tablas técnicas de descuentos de corte (Línea Nacional 2", 3", Española Serie 1400, Proyección, Abatible, Fijo, Baño). ' +
    'Si la página es portada, índice o no contiene tablas/fórmulas de descuento, devuelve skipPage: true y rules: []. ' +
    'De lo contrario extrae cada regla en rules[] con: linea, tipoAbertura (corrediza|proyeccion|abatible|fijo|bano), perfil (riel|cabezal|jamba|cerco|traslape|zoclo|hoja|junquillo|mosquitero), formulaTexto (ej. "(Ancho - 18 cm) / 2"), descuentoAnchoMm, descuentoAltoMm, cantidadPiezas y notas.';

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      skipPage: { type: Type.BOOLEAN },
      skipReason: { type: Type.STRING },
      rules: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            linea: { type: Type.STRING },
            tipoAbertura: { type: Type.STRING },
            perfil: { type: Type.STRING },
            formulaTexto: { type: Type.STRING },
            descuentoAnchoMm: { type: Type.NUMBER, nullable: true },
            descuentoAltoMm: { type: Type.NUMBER, nullable: true },
            cantidadPiezas: { type: Type.INTEGER },
            notas: { type: Type.STRING },
          },
          required: ['linea', 'tipoAbertura', 'perfil', 'formulaTexto', 'cantidadPiezas'],
        },
      },
    },
    required: ['skipPage', 'rules'],
  };

  let lastError: unknown = null;
  for (let i = 0; i < GEMINI_FALLBACK_MODELS.length; i++) {
    const model = GEMINI_FALLBACK_MODELS[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType, data: cleanBase64 } },
              {
                text:
                  `Marca / Manual: ${marca}.${lineaHint ? ` Línea sugerida: ${lineaHint}.` : ''} Página ${pageNumber}. ` +
                  'Extrae todas las fórmulas y descuentos de corte en JSON estricto o indica skipPage=true.',
              },
            ],
          },
        ],
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema,
        },
      });
      const rawText = (response.text || '').trim();
      if (!rawText) {
        lastError = new Error(`Respuesta vacía de ${model} en página ${pageNumber}.`);
        continue;
      }
      const parsed = JSON.parse(extractJsonText(rawText)) as {
        skipPage?: boolean;
        skipReason?: string;
        rules?: Array<Record<string, unknown>>;
      };
      const rules = Array.isArray(parsed.rules) ? parsed.rules : [];
      return {
        skipPage: Boolean(parsed.skipPage) || rules.length === 0,
        skipReason: typeof parsed.skipReason === 'string' ? parsed.skipReason : undefined,
        rules,
        modelUsed: model,
      };
    } catch (err) {
      lastError = err;
      const hasNext = i < GEMINI_FALLBACK_MODELS.length - 1;
      if (hasNext && isModelNotFoundOrUnavailableError(err)) {
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`No se pudo analizar la página ${pageNumber} de descuentos.`);
}

export async function extractDiscountRulesPageWithGemini(params: {
  imageBase64: string;
  mimeType?: string;
  marca: string;
  lineaHint?: string;
  pageNumber: number;
}): Promise<DiscountRulesPageExtractionResult> {
  const mimeType = params.mimeType || 'image/jpeg';
  const rawBase64 = String(params.imageBase64 || '').trim();
  const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
  if (!cleanBase64 || cleanBase64.length < 100) {
    throw buildStatusError('La imagen renderizada de la página está vacía o corrupta.', 400);
  }

  if (!catalogBackendApiUnavailable && typeof fetch === 'function') {
    let shouldFallbackToDirect = false;
    let backendFailureMessage = '';
    try {
      const resp = await fetch('/api/admin/extract-discount-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: rawBase64,
          mimeType,
          marca: params.marca,
          lineaHint: params.lineaHint,
          pageNumber: params.pageNumber,
        }),
      });
      const contentType = String(resp.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        shouldFallbackToDirect = true;
        backendFailureMessage = `HTTP ${resp.status}`;
      } else {
        const json = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          skipPage?: boolean;
          skipReason?: string;
          rules?: Array<Record<string, unknown>>;
          modelUsed?: string;
          errorCode?: string;
          status?: number;
          error?: string;
        };
        if (resp.ok && json.ok) {
          const rules = Array.isArray(json.rules) ? json.rules : [];
          return {
            skipPage: Boolean(json.skipPage) || rules.length === 0,
            skipReason: typeof json.skipReason === 'string' ? json.skipReason : undefined,
            rules,
            modelUsed: json.modelUsed,
          };
        }
        if (
          resp.status === 404 ||
          resp.status === 405 ||
          (resp.status === 503 && json.errorCode === 'MISSING_API_KEY')
        ) {
          shouldFallbackToDirect = true;
          backendFailureMessage = json.error || `HTTP ${resp.status}`;
        } else {
          const status = Number(json.status || resp.status) || resp.status;
          throw buildStatusError(json.error || `HTTP ${status}`, status);
        }
      }
    } catch (err) {
      if (err instanceof TypeError) {
        shouldFallbackToDirect = true;
        backendFailureMessage = err.message;
      } else {
        throw err;
      }
    }

    if (shouldFallbackToDirect) {
      const directKey = resolveGeminiApiKey();
      if (!directKey) {
        throw buildStatusError(
          backendFailureMessage ||
            'No hay backend /api/admin/extract-discount-rules disponible ni GEMINI_API_KEY configurada.',
          503
        );
      }
    }
  }

  return extractDiscountRulesDirectWithGemini({
    cleanBase64,
    mimeType,
    marca: params.marca,
    lineaHint: params.lineaHint,
    pageNumber: params.pageNumber,
  });
}

