import { GoogleGenAI, Type } from '@google/genai';

export const GEMINI_DIRECT_MODEL = 'gemini-3.5-flash-lite';

export const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemini-2.5-flash-lite',
  'gemini-3-flash',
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
  configuracionHojas: string;
  cantidadHojas: number;
  anchoCm: number;
  altoCm: number;
  fijoSuperior?: GeminiSketchFijoSuperior;
  hojasDetalle?: GeminiSketchHojaItem[];
  observaciones: string;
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
    temperature?: number;
    responseMimeType: string;
    responseSchema: Record<string, unknown>;
  }
): Promise<{ text?: string; modelUsed: string }> {
  let lastError: unknown = null;
  for (let i = 0; i < GEMINI_FALLBACK_MODELS.length; i++) {
    const model = GEMINI_FALLBACK_MODELS[i];
    try {
      const config: Record<string, unknown> = {
        responseMimeType: request.responseMimeType,
        responseSchema: request.responseSchema,
      };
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
      const hasNext = i < GEMINI_FALLBACK_MODELS.length - 1;
      if (hasNext && isModelNotFoundOrUnavailableError(err)) {
        console.warn(`[GeminiClient] Modelo ${model} no disponible, probando respaldo ${GEMINI_FALLBACK_MODELS[i + 1]}...`);
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Ningún modelo Gemini disponible respondió al analizar el croquis.');
}

async function scanSketchViaBackendApi(cleanBase64Jpeg: string): Promise<GeminiSketchSchemaResponse> {
  const res = await fetch('/api/scan-sketch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: cleanBase64Jpeg,
      mimeType: 'image/jpeg',
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    result?: {
      tipo?: string;
      anchoCm?: number | null;
      altoCm?: number | null;
      hojas?: number;
      hojasDistribucion?: string;
      disposicionHojas?: string;
      fijoSuperior?: GeminiSketchFijoSuperior;
      hojasDetalle?: GeminiSketchHojaItem[];
      area?: string;
      notasFormateadas?: string;
    };
    data?: {
      tipo?: string;
      ancho?: number;
      alto?: number;
      hojas?: string;
      fijoSuperior?: GeminiSketchFijoSuperior;
      hojasDetalle?: GeminiSketchHojaItem[];
      area?: string;
      notas?: string;
    };
  };
  if (!res.ok || !payload.ok || (!payload.result && !payload.data)) {
    throw new Error(
      payload.error || `No se pudo analizar el croquis en el servidor (HTTP ${res.status}).`
    );
  }
  if (payload.result) {
    const r = payload.result;
    const hojasStr = String(r.hojasDistribucion || r.disposicionHojas || 'O-X').trim();
    return {
      tipo: String(r.tipo || 'Ventana Corrediza'),
      configuracionHojas: hojasStr || 'O-X',
      cantidadHojas: Math.max(1, Number(r.hojas) || 2),
      anchoCm: Number(r.anchoCm) || 0,
      altoCm: Number(r.altoCm) || 0,
      ...(r.fijoSuperior ? { fijoSuperior: r.fijoSuperior } : {}),
      ...(Array.isArray(r.hojasDetalle) ? { hojasDetalle: r.hojasDetalle } : {}),
      observaciones: [r.area ? `Área: ${r.area}` : '', r.notasFormateadas || '']
        .filter(Boolean)
        .join(' · '),
    };
  }
  const d = payload.data!;
  const anchoMm = Number(d.ancho) || 0;
  const altoMm = Number(d.alto) || 0;
  const hojasStr = String(d.hojas || 'O-X').trim();
  const tokens = hojasStr.split(/[-/\s]+/).filter(Boolean);
  return {
    tipo: String(d.tipo || 'Ventana Corrediza'),
    configuracionHojas: hojasStr || 'O-X',
    cantidadHojas: Math.max(1, tokens.length || 2),
    anchoCm: anchoMm > 0 ? Math.round((anchoMm / 10) * 10) / 10 : 0,
    altoCm: altoMm > 0 ? Math.round((altoMm / 10) * 10) / 10 : 0,
    ...(d.fijoSuperior ? { fijoSuperior: d.fijoSuperior } : {}),
    ...(Array.isArray(d.hojasDetalle) ? { hojasDetalle: d.hojasDetalle } : {}),
    observaciones: [d.area ? `Área: ${d.area}` : '', d.notas || ''].filter(Boolean).join(' · '),
  };
}

export async function analyzeSketchWithGemini(
  cleanBase64Jpeg: string
): Promise<GeminiSketchSchemaResponse> {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey && typeof fetch === 'function') {
    return scanSketchViaBackendApi(cleanBase64Jpeg);
  }

  const ai = getDirectGeminiClient();
  const prompt = [
    'Eres un técnico experto en cancelería de aluminio y vidrio en México.',
    'Analiza la fotografía de este croquis hecho a mano (o dibujo en libreta/pizarrón) de una ventana, puerta o cancel de aluminio.',
    'Reglas críticas:',
    '1. Identifica el tipo más cercano entre: "Ventana Corrediza", "Ventana Fija", "Ventana Abatible / Proyección", "Puerta", "Cancel de Baño", "Mosquitero abatible".',
    '2. Identifica la configuración de hojas usando nomenclatura mexicana estándar de taller (NUNCA separes los códigos AI ni AD en letras sueltas):',
    '   - O = Hoja Fija',
    '   - X = Hoja Corrediza / Móvil',
    '   - P = Hoja Proyección / Proyectante (abre hacia afuera desde abajo)',
    '   - AI = Abatible Izquierda (bisagra izquierda)',
    '   - AD = Abatible Derecha (bisagra derecha)',
    '   Ejemplos válidos: "O-X", "X-O", "X-X", "O-X-O", "O-X-X-O", "P", "O-P", "AI", "AD", "AI-AD", "O-AI-AD", "O".',
    '   Devuelve también el número total de hojas inferiores en cantidadHojas.',
    '3. Fijo superior / Montante (2 niveles verticales):',
    '   - Si el dibujo tiene un fijo horizontal arriba (travesaño / montante superior, ej. 50 cm arriba y hojas debajo de 285 cm para un alto total de 335 cm), devuelve fijoSuperior: { activo: true, alto: 50, divisiones: 1 } (en cm).',
    '   - Si NO tiene fijo superior, devuelve fijoSuperior: { activo: false, alto: 0, divisiones: 0 }.',
    '4. Anchos parciales por hoja inferior (hojasDetalle):',
    '   - Devuelve cada hoja inferior de izquierda a derecha en hojasDetalle con { tipo: "O"|"X"|"P"|"AI"|"AD", ancho: <cm> }.',
    '   - Si el croquis indica anchos distintos por hoja (ej. 146 cm izquierda y 90 cm derecha), respeta esos anchos exactos: [{ tipo: "AI", ancho: 146 }, { tipo: "AD", ancho: 90 }].',
    '   - Si todas las hojas son iguales, divide anchoCm entre cantidadHojas.',
    '5. Extrae ancho y alto TOTALES y conviértelos OBLIGATORIAMENTE a CENTÍMETROS (cm):',
    '   - Si el croquis dice milímetros (ej. 1500 x 1200 mm), divide entre 10 -> 150 x 120 cm.',
    '   - Si el croquis dice metros (ej. 1.50 x 1.20 m), multiplica por 100 -> 150 x 120 cm.',
    '   - Si ya está en cm (ej. 150 x 120), respétalo en cm.',
    '6. Incluye en observaciones cualquier nota escrita a mano (línea/serie, color, tipo de vidrio, mosquitero, recámara, dirección de apertura, etc.).',
    'Responde exclusivamente con el objeto JSON solicitado.',
  ].join('\n');

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      tipo: {
        type: Type.STRING,
        description:
          'Ventana Corrediza | Ventana Fija | Ventana Abatible / Proyección | Puerta | Cancel de Baño | Mosquitero abatible',
      },
      configuracionHojas: {
        type: Type.STRING,
        description:
          'Configuración de hojas inferiores separadas por guion: O-X, X-O, X-X, O-X-O, P, O-P, AI, AD, AI-AD, O-AI-AD, O.',
      },
      cantidadHojas: {
        type: Type.NUMBER,
        description: 'Cantidad total entera de hojas inferiores.',
      },
      anchoCm: {
        type: Type.NUMBER,
        description: 'Ancho total convertido a centímetros (cm).',
      },
      altoCm: {
        type: Type.NUMBER,
        description: 'Alto total convertido a centímetros (cm).',
      },
      fijoSuperior: {
        type: Type.OBJECT,
        description: 'Fijo / montante superior horizontal cuando existen 2 niveles verticales.',
        properties: {
          activo: { type: Type.BOOLEAN },
          alto: { type: Type.NUMBER, description: 'Altura del fijo superior en cm (0 si inactivo).' },
          divisiones: { type: Type.NUMBER, description: 'Divisiones verticales del fijo superior (1+ si activo, 0 si inactivo).' },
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
    },
    required: [
      'tipo',
      'configuracionHojas',
      'cantidadHojas',
      'anchoCm',
      'altoCm',
      'fijoSuperior',
      'hojasDetalle',
      'observaciones',
    ],
  };

  let rawText = '';
  try {
    const result = await generateWithFallbackModels(ai, {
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
      responseMimeType: 'application/json',
      responseSchema,
    });
    rawText = result.text || '';
  } catch (directErr) {
    if (typeof fetch === 'function') {
      try {
        return await scanSketchViaBackendApi(cleanBase64Jpeg);
      } catch {
        throw directErr;
      }
    }
    throw directErr;
  }

  if (!rawText.trim()) {
    throw new Error('Gemini devolvió una respuesta vacía al analizar el croquis.');
  }

  const parsed = JSON.parse(extractJsonText(rawText)) as Partial<GeminiSketchSchemaResponse>;
  return {
    tipo: String(parsed.tipo || 'Ventana Corrediza'),
    configuracionHojas: String(parsed.configuracionHojas || 'O-X'),
    cantidadHojas: Number(parsed.cantidadHojas) || 2,
    anchoCm: Number(parsed.anchoCm) || 0,
    altoCm: Number(parsed.altoCm) || 0,
    ...(parsed.fijoSuperior ? { fijoSuperior: parsed.fijoSuperior } : {}),
    ...(Array.isArray(parsed.hojasDetalle) ? { hojasDetalle: parsed.hojasDetalle } : {}),
    observaciones: String(parsed.observaciones || ''),
  };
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
