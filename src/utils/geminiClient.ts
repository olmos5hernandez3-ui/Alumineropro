import { GoogleGenAI, Type } from '@google/genai';

export const GEMINI_DIRECT_MODEL = 'gemini-2.5-flash';

export interface GeminiSketchSchemaResponse {
  tipo: string;
  configuracionHojas: string;
  cantidadHojas: number;
  anchoCm: number;
  altoCm: number;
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

export async function analyzeSketchWithGemini(
  cleanBase64Jpeg: string
): Promise<GeminiSketchSchemaResponse> {
  const ai = getDirectGeminiClient();
  const prompt = [
    'Eres un técnico experto en cancelería de aluminio y vidrio en México.',
    'Analiza la fotografía de este croquis hecho a mano (o dibujo en libreta/pizarrón) de una ventana, puerta o cancel de aluminio.',
    'Reglas críticas:',
    '1. Identifica el tipo más cercano entre: "Ventana Corrediza", "Ventana Fija", "Puerta Abatible", "Cancel de Baño", "Proyectante".',
    '2. Identifica la configuración de hojas usando notación mexicana estándar (O = Fija, X = Corrediza/Móvil), por ejemplo "O-X", "X-O", "X-X", "O-X-O", "O-X-X-O", y el número total en cantidadHojas.',
    '3. Extrae ancho y alto TOTALES y conviértelos OBLIGATORIAMENTE a CENTÍMETROS (cm):',
    '   - Si el croquis dice milímetros (ej. 1500 x 1200 mm), divide entre 10 -> 150 x 120 cm.',
    '   - Si el croquis dice metros (ej. 1.50 x 1.20 m), multiplica por 100 -> 150 x 120 cm.',
    '   - Si ya está en cm (ej. 150 x 120), respétalo en cm.',
    '4. Incluye en observaciones cualquier nota escrita a mano (color, tipo de vidrio, mosquitero, recámara, dirección de apertura, etc.).',
    'Responde exclusivamente con el objeto JSON solicitado.',
  ].join('\n');

  const response = await ai.models.generateContent({
    model: GEMINI_DIRECT_MODEL,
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
    config: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          tipo: {
            type: Type.STRING,
            description:
              'Ventana Corrediza | Ventana Fija | Puerta Abatible | Cancel de Baño | Proyectante',
          },
          configuracionHojas: {
            type: Type.STRING,
            description: 'Configuración de hojas en formato O-X, X-O, X-X, O-X-O, etc.',
          },
          cantidadHojas: {
            type: Type.NUMBER,
            description: 'Cantidad total entera de hojas.',
          },
          anchoCm: {
            type: Type.NUMBER,
            description: 'Ancho total convertido a centímetros (cm).',
          },
          altoCm: {
            type: Type.NUMBER,
            description: 'Alto total convertido a centímetros (cm).',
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
          'observaciones',
        ],
      },
    },
  });

  const rawText = response.text || '';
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

  const response = await ai.models.generateContent({
    model: GEMINI_DIRECT_MODEL,
    contents: prompt,
    config: {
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
    },
  });

  const rawText = response.text || '';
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
