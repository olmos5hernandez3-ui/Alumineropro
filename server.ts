import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  computeUsageStats30d,
  isEligibleForCloudBackup,
  isUnassignedAutoTrialDevice,
  normalizeDeviceIdInput,
  validateActivationKey,
  verifyAdminPassword,
  verifyRecoveryPin,
  type CloudDeviceRecord,
} from './src/utils/alumineroLogic.ts';
import {
  normalizeScannedSketchPieces,
  normalizeScannedSketchResult,
} from './src/utils/levantamientoLogic.ts';
import {
  isSketchTimeoutError,
  SKETCH_GEMINI_MODELS,
  SKETCH_SCAN_TIMEOUT_MS,
  SKETCH_THINKING_BUDGET,
  SKETCH_TIMEOUT_USER_MESSAGE,
  withAbortableTimeout,
} from './src/utils/sketchScannerUtils.ts';
import {
  deduplicateCatalogItemsByPageAndKey,
  normalizeExtractedCatalogItem,
  parseRawBox2d,
  sortCatalogItemsReadingOrder,
  type ExtractedCatalogItem,
} from './src/utils/catalogImporterLogic.ts';

interface AdminKeyCloudRecord {
  id: string;
  cliente: string;
  deviceId: string;
  planLabel: string;
  dias: number | null;
  key: string;
  createdAt: number;
  expiresAt: number | null;
  revoked?: boolean;
  revokedAt?: number | null;
  linkedEmail?: string;
}

interface CloudLicensePayload {
  active: boolean;
  planCode: string;
  planLabel: string;
  expiresAt: number | null;
  activatedAt: number;
}

interface CloudAccountRecord {
  email: string;
  passwordSalt: string;
  passwordHash: string;
  activeDeviceId: string;
  activeSessionToken: string | null;
  licencia: CloudLicensePayload | null;
  backup: Record<string, unknown> | null;
  createdAt: number;
  updatedAt: number;
  lastBackedUpAt: number | null;
}

interface PushSubscriptionRecord {
  deviceId: string;
  subscription: {
    endpoint: string;
    expirationTime?: number | null;
    keys?: {
      p256dh?: string;
      auth?: string;
    };
  };
  updatedAt: number;
}

interface CloudDbShape {
  devices: Record<string, CloudDeviceRecord>;
  adminKeys: AdminKeyCloudRecord[];
  accounts: Record<string, CloudAccountRecord>;
  revokedKeys: Record<string, number>;
  blockedDevices: Record<string, number>;
  adminPasswordOverride?: string;
  pushVapidKeys?: {
    publicKey: string;
    privateKeyPem: string;
  };
  pushSubscriptions?: Record<string, PushSubscriptionRecord>;
  quoteReminders?: Record<string, unknown[]>;
  catalogVigenciaLabel?: string;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'devices-db.json');

function resolveServerPort(): number {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if ((arg === '--port' || arg === '-p') && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) return parsed;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) return parsed;
    }
  }
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  if (
    Number.isInteger(envPort) &&
    envPort > 0 &&
    envPort < 65536 &&
    (!nginxPort || envPort !== nginxPort || process.env.NODE_ENV === 'production')
  ) {
    return envPort;
  }
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT);
  if (Number.isInteger(defaultAppPort) && defaultAppPort > 0 && defaultAppPort < 65536) {
    return defaultAppPort;
  }
  return 3000;
}

const PORT = resolveServerPort();

function loadDb(): CloudDbShape {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<CloudDbShape>;
      const rawOverride = typeof parsed.adminPasswordOverride === 'string' ? parsed.adminPasswordOverride.trim() : '';
      const cleanOverride =
        rawOverride &&
        rawOverride !== 'TU_CONTRASEÑA_AQUI' &&
        rawOverride !== 'Olmos5Hernandes32026' &&
        rawOverride !== 'Olmos5hernandes32026'
          ? rawOverride
          : undefined;
      const adminKeys = Array.isArray(parsed.adminKeys) ? parsed.adminKeys : [];
      const revokedKeys: Record<string, number> =
        parsed.revokedKeys && typeof parsed.revokedKeys === 'object' ? { ...parsed.revokedKeys } : {};
      for (const k of adminKeys) {
        if (k && k.revoked && k.key) {
          const nk = String(k.key).trim().toUpperCase();
          if (nk && !revokedKeys[nk]) {
            revokedKeys[nk] = k.revokedAt || Date.now();
          }
        }
      }
      const blockedDevices: Record<string, number> =
        parsed.blockedDevices && typeof parsed.blockedDevices === 'object' ? { ...parsed.blockedDevices } : {};
      const devicesObj = parsed.devices && typeof parsed.devices === 'object' ? { ...parsed.devices } : {};
      let cleanedAutoTrials = false;
      for (const [devKey, devRec] of Object.entries(devicesObj)) {
        if (devRec && (devRec.blocked || devRec.planCode === 'BLOCKED')) {
          const normId = normalizeDeviceIdInput(devRec.deviceId || devKey);
          if (normId && !blockedDevices[normId]) {
            blockedDevices[normId] = devRec.blockedAt || devRec.updatedAt || Date.now();
          }
        } else if (devRec && !devRec.revoked && isUnassignedAutoTrialDevice(devRec)) {
          devicesObj[devKey] = {
            ...devRec,
            proActive: false,
            planCode: 'FREE',
            planLabel: 'Versión Gratuita',
            expiresAt: null,
            trialActive: false,
            adminAssigned: false,
          };
          cleanedAutoTrials = true;
        }
      }
      const loadedShape: CloudDbShape = {
        devices: devicesObj,
        adminKeys,
        accounts: parsed.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {},
        revokedKeys,
        blockedDevices,
        ...(cleanOverride ? { adminPasswordOverride: cleanOverride } : {}),
        ...(parsed.pushVapidKeys && parsed.pushVapidKeys.publicKey ? { pushVapidKeys: parsed.pushVapidKeys } : {}),
        pushSubscriptions:
          parsed.pushSubscriptions && typeof parsed.pushSubscriptions === 'object' ? parsed.pushSubscriptions : {},
        quoteReminders:
          parsed.quoteReminders && typeof parsed.quoteReminders === 'object' ? parsed.quoteReminders : {},
        ...(typeof parsed.catalogVigenciaLabel === 'string' && parsed.catalogVigenciaLabel.trim()
          ? { catalogVigenciaLabel: parsed.catalogVigenciaLabel.trim().slice(0, 140) }
          : {}),
      };
      if (cleanedAutoTrials) {
        try {
          saveDb(loadedShape);
        } catch {
          // ignore write failures during initial load
        }
      }
      return loadedShape;
    }
  } catch {
    // fallback to clean initial store if corrupted
  }
  return {
    devices: {},
    adminKeys: [],
    accounts: {},
    revokedKeys: {},
    blockedDevices: {},
    pushSubscriptions: {},
    quoteReminders: {},
  };
}

let dbFileExisted = fs.existsSync(DB_FILE);

function saveDb(dbToSave: CloudDbShape): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(dbToSave, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
  dbFileExisted = true;
}

const db: CloudDbShape = loadDb();

function syncExternalDbDeletion(): void {
  if (dbFileExisted && !fs.existsSync(DB_FILE)) {
    db.devices = {};
    db.adminKeys = [];
    db.accounts = {};
    db.revokedKeys = {};
    db.blockedDevices = {};
    delete db.adminPasswordOverride;
    dbFileExisted = false;
  }
}
const sseClients = new Set<Response>();

function normalizeEmail(raw: unknown): string {
  return String(raw || '').trim().toLowerCase();
}

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

function hashAccountPassword(password: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyAccountPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function buildEmailByDeviceMap(): Map<string, string> {
  const map = new Map<string, string>();
  for (const acc of Object.values(db.accounts)) {
    if (acc && acc.activeDeviceId && acc.email) {
      map.set(acc.activeDeviceId.trim().toUpperCase(), acc.email);
    }
  }
  return map;
}

function isKeyRevokedInDb(keyRaw?: string | null): boolean {
  const cleanKey = String(keyRaw || '').trim().toUpperCase();
  if (!cleanKey) return false;
  if (db.revokedKeys[cleanKey]) return true;
  return db.adminKeys.some((k) => k.key.trim().toUpperCase() === cleanKey && Boolean(k.revoked));
}

function normalizeDevicesSnapshot(now = Date.now()) {
  const emailByDevice = buildEmailByDeviceMap();
  const list: CloudDeviceRecord[] = Object.values(db.devices).map((d) => {
    const normId = normalizeDeviceIdInput(d.deviceId);
    const linkedEmail = emailByDevice.get(normId) || d.linkedEmail;
    const isBlocked = Boolean(d.blocked || d.planCode === 'BLOCKED' || db.blockedDevices[normId]);
    const unassignedTrial = !isBlocked && !d.revoked && isUnassignedAutoTrialDevice(d);
    const expired = d.proActive && d.expiresAt !== null && d.expiresAt <= now;
    const isNonProPlan =
      isBlocked ||
      unassignedTrial ||
      Boolean(d.revoked) ||
      d.planCode === 'FREE' ||
      d.planCode === 'REVOKED' ||
      d.planCode === 'BLOCKED' ||
      d.planCode === 'SESSION_MOVED';
    return {
      ...d,
      ...(linkedEmail ? { linkedEmail } : {}),
      blocked: isBlocked,
      ...(isBlocked
        ? { planCode: 'BLOCKED', planLabel: 'Bloqueado', expiresAt: null }
        : unassignedTrial
          ? {
              planCode: 'FREE',
              planLabel: 'Versión Gratuita',
              expiresAt: null,
              trialActive: false,
              adminAssigned: false,
            }
          : {}),
      proActive: isNonProPlan || expired ? false : d.proActive,
    };
  });
  list.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  const adminKeysWithEmail = db.adminKeys.slice(0, 100).map((k) => {
    const normId = k.deviceId.trim().toUpperCase();
    const linkedEmail = emailByDevice.get(normId) || db.devices[normId]?.linkedEmail || k.linkedEmail;
    return linkedEmail ? { ...k, linkedEmail } : k;
  });
  const stats = computeUsageStats30d(list, now);
  return {
    devices: list,
    adminKeys: adminKeysWithEmail,
    revokedKeys: Object.keys(db.revokedKeys),
    stats,
    serverTime: now,
  };
}

function setNoCacheHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function broadcastSync(): void {
  if (sseClients.size === 0) return;
  const payload = JSON.stringify({ type: 'sync', ...normalizeDevicesSnapshot() });
  const frame = `event: sync\ndata: ${payload}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.options('/api/{*splat}', (_req: Request, res: Response) => {
    setNoCacheHeaders(res);
    res.status(204).end();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    setNoCacheHeaders(res);
    res.json({ ok: true, serverTime: Date.now(), connectedListeners: sseClients.size });
  });

  app.post('/api/scan-sketch', async (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    try {
      const body = (req.body || {}) as {
        imageBase64?: unknown;
        mimeType?: unknown;
      };
      const rawData = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      if (!rawData) {
        res.status(400).json({
          ok: false,
          errorCode: 'MISSING_IMAGE',
          error: 'No se recibió ninguna imagen del croquis.',
        });
        return;
      }

      // Aceptar tanto cadena base64 limpia como data URL (removiendo el prefijo data:image/...;base64,)
      let mimeType =
        typeof body.mimeType === 'string' && body.mimeType.trim()
          ? body.mimeType.trim().toLowerCase()
          : 'image/jpeg';
      let base64Clean = rawData;
      const dataUrlMatch = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(rawData);
      if (dataUrlMatch) {
        mimeType = dataUrlMatch[1].toLowerCase();
        base64Clean = dataUrlMatch[2].trim();
      }
      base64Clean = base64Clean.replace(/\s+/g, '');

      const allowedMimes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
      if (!allowedMimes.has(mimeType)) {
        res.status(400).json({
          ok: false,
          errorCode: 'UNSUPPORTED_MIME',
          error: 'Formato de imagen no compatible. Usa JPG, PNG o WEBP.',
        });
        return;
      }
      if (mimeType === 'image/jpg') mimeType = 'image/jpeg';

      // Validar tamaño aproximado (máximo ~10 MB en base64)
      if (base64Clean.length > 14_000_000) {
        res.status(413).json({
          ok: false,
          errorCode: 'PAYLOAD_TOO_LARGE',
          error: 'La foto es demasiado pesada. Intenta tomarla más cerca o reducirla.',
        });
        return;
      }

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        console.error('[scan-sketch] GEMINI_API_KEY no configurada en el servidor.');
        res.status(503).json({
          ok: false,
          errorCode: 'MISSING_API_KEY',
          error: 'El servicio de escáner IA no tiene configurada la API Key de Gemini en el servidor.',
        });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

      const systemInstruction =
        'Eres un experto maestro aluminiero y cancelero en México. Analizas fotografías de hojas de libreta (incluyendo fotos tomadas directo con cámara de celular con márgenes, inclinación, renglones o sombras) con uno o VARIOS croquis dibujados a mano o fotos de ventanas, puertas y canceles de aluminio/vidrio. ' +
        'REGLA MULTI-CROQUIS OBLIGATORIA: Antes de emitir tu JSON, recorre los 4 cuadrantes completos de la fotografía (arriba-izquierda, arriba-derecha, abajo-izquierda, abajo-derecha), cuenta TODOS los croquis independientes visibles en la hoja (pueden ser 1, 2, 3, 4 o más croquis en una misma página) y devuelve TODOS como elementos separados en `piezas: [...]`. JAMÁS te detengas tras leer el primer croquis ni combines dos dibujos separados en uno solo. ' +
        'UBICACIÓN: Si hay texto anotado junto, encima o debajo de cada dibujo (ej. "Sala", "Baño", "Recámara 1", "Cocina", "Patio"), colócalo en el campo ubicacion de esa pieza; si no hay texto, devuelve "". ' +
        'UNIDADES MIXTAS: Normaliza automáticamente unidades mixtas dentro de una misma pieza convirtiendo SIEMPRE cada cota de manera independiente a CENTÍMETROS (cm) con decimales exactos (ej. si el ancho dice "77 cm" y el alto dice "1.18 mts", devuelve anchoCm: 77 y altoCm: 118; "77.5 cm" -> 77.5; "57.5" -> 57.5; "1200 mm" -> 120; "1.20 m" -> 120). ' +
        'RECTÁNGULO SIN LETRAS: Si un croquis es solo un rectángulo con medidas y NO tiene letra X, O, P, AI ni AD adentro ni flechas de apertura, asígnalo por defecto como tipo: "Ventana Fija", configuracionHojas: "O", hojas: "O", cantidadHojas: 1. ' +
        'NOMENCLATURA DE TALLER: "X" o flecha horizontal (↔, →, ←) indica hoja CORREDIZA ("X"); "O", círculo o "F" indica hoja FIJA ("O"); "P" o triángulo apuntando arriba indica hoja de PROYECCIÓN ("P"); "AI" indica ABATIBLE IZQUIERDA y "AD" indica ABATIBLE DERECHA. Nunca separes los códigos "AI" ni "AD" en letras individuales. ' +
        'FIJO SUPERIOR Y HOJAS PARCIALES: Si un dibujo tiene montante/fijo horizontal superior, indica fijoSuperior: { activo: true, alto: <en cm>, divisiones: <1 o más> }; de lo contrario { activo: false, alto: 0, divisiones: 0 }. Si muestra anchos parciales distintos por hoja inferior, devuélvelos en hojasDetalle: [{ tipo, ancho }] en cm. ' +
        'Si alguna medida no es legible en la imagen, devuelve 0 en ese campo y confianza "baja".';

      const promptText =
        'Recorre TODOS los cuadrantes de la fotografía (arriba a abajo, izquierda a derecha, ignorando fondo de mesa, renglones o sombras de cámara) y extrae TODAS las ventanas, puertas o canceles separados que aparezcan en la hoja (2, 3, 4 o más si existen; nunca te quedes solo con el primero). ' +
        'Devuelve estrictamente un JSON válido con el arreglo `piezas: [...]`, donde cada elemento incluye: ' +
        '1) tipo ("Ventana Fija", "Ventana Corrediza", "Ventana Abatible / Proyección", "Puerta", "Mosquitero abatible", o "Cancel / Otro"; si no tiene letra X/O/P adentro usa "Ventana Fija"), ' +
        '2) ubicacion (texto anotado junto a ese dibujo, ej. "Sala", "Baño", "Recámara 1", o ""), ' +
        '3) anchoCm (medida horizontal total normalizada a CENTÍMETROS, aceptando decimales como 77.5 o 57.5), ' +
        '4) altoCm (medida vertical total normalizada a CENTÍMETROS, ej. 1.18 mts -> 118, 117 cm -> 117), ' +
        '5) configuracionHojas (distribución separada por guion usando O, X, P, AI, AD; si no hay letras adentro usa "O"), ' +
        '6) cantidadHojas (entero de hojas inferiores; 1 si es Ventana Fija simple), ' +
        '7) fijoSuperior: { activo: boolean, alto: número en cm (0 si inactivo), divisiones: entero }, ' +
        '8) hojasDetalle: [{ tipo: "O"|"X"|"P"|"AI"|"AD", ancho: número en cm }], ' +
        '9) observaciones (notas breves de taller de esa pieza), y ' +
        '10) confianza ("alta", "media" o "baja").';

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          piezas: {
            type: Type.ARRAY,
            description:
              'Todas las ventanas, puertas o canceles dibujados por separado en la hoja, ordenados de arriba hacia abajo y de izquierda a derecha.',
            items: {
              type: Type.OBJECT,
              properties: {
                tipo: { type: Type.STRING },
                ubicacion: { type: Type.STRING },
                anchoCm: { type: Type.NUMBER },
                altoCm: { type: Type.NUMBER },
                configuracionHojas: { type: Type.STRING },
                cantidadHojas: { type: Type.NUMBER },
                fijoSuperior: {
                  type: Type.OBJECT,
                  properties: {
                    activo: { type: Type.BOOLEAN },
                    alto: { type: Type.NUMBER },
                    divisiones: { type: Type.NUMBER },
                  },
                  required: ['activo', 'alto', 'divisiones'],
                },
                hojasDetalle: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      tipo: { type: Type.STRING },
                      ancho: { type: Type.NUMBER },
                    },
                    required: ['tipo', 'ancho'],
                  },
                },
                observaciones: { type: Type.STRING },
                confianza: { type: Type.STRING },
              },
              required: [
                'tipo',
                'ubicacion',
                'anchoCm',
                'altoCm',
                'configuracionHojas',
                'cantidadHojas',
                'fijoSuperior',
                'hojasDetalle',
              ],
            },
          },
        },
        required: ['piezas'],
      };

      const contentsPayload = {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Clean,
            },
          },
          {
            text: promptText,
          },
        ],
      };

      const scanModelCandidates = SKETCH_GEMINI_MODELS;
      const reqAbortController = new AbortController();
      const onReqClose = () => {
        if (!res.writableEnded) {
          reqAbortController.abort();
        }
      };
      req.on('close', onReqClose);

      let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
      try {
        response = await withAbortableTimeout(
          async (signal) => {
            let lastModelErr: unknown = null;
            for (let i = 0; i < scanModelCandidates.length; i++) {
              if (signal.aborted) {
                throw signal.reason instanceof Error
                  ? signal.reason
                  : new Error(SKETCH_TIMEOUT_USER_MESSAGE);
              }
              const candidateModel = scanModelCandidates[i];
              try {
                return await ai.models.generateContent({
                  model: candidateModel,
                  contents: contentsPayload,
                  config: {
                    abortSignal: signal,
                    systemInstruction,
                    ...(candidateModel.startsWith('gemini-2.5')
                      ? { thinkingConfig: { thinkingBudget: SKETCH_THINKING_BUDGET } }
                      : candidateModel.startsWith('gemini-4')
                        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                        : {}),
                    responseMimeType: 'application/json',
                    responseSchema,
                  },
                });
              } catch (modelErr) {
                lastModelErr = modelErr;
                if (signal.aborted || isSketchTimeoutError(modelErr)) {
                  throw modelErr;
                }
                const errMsg = modelErr instanceof Error ? modelErr.message : String(modelErr || '');
                const errStatus = (modelErr as { status?: number } | null)?.status;
                const isUnavailable =
                  errStatus === 404 ||
                  /NOT_FOUND|404|model.*not.*found|not.*supported|deprecated|unavailable/i.test(errMsg);
                if (isUnavailable && i < scanModelCandidates.length - 1) {
                  console.warn(
                    `[scan-sketch] ${candidateModel} no disponible (${errStatus || '404'}), reintentando con ${scanModelCandidates[i + 1]}...`
                  );
                  continue;
                }
                throw modelErr;
              }
            }
            throw lastModelErr instanceof Error
              ? lastModelErr
              : new Error('No se encontró un modelo Gemini disponible para escanear el croquis.');
          },
          {
            timeoutMs: SKETCH_SCAN_TIMEOUT_MS,
            timeoutMessage: SKETCH_TIMEOUT_USER_MESSAGE,
            externalSignal: reqAbortController.signal,
          }
        );
      } finally {
        req.off('close', onReqClose);
      }
      if (!response) {
        throw new Error('No se encontró un modelo Gemini disponible para escanear el croquis.');
      }

      const rawText = (response.text || '').trim();
      const textOutput = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      if (!textOutput) {
        res.status(502).json({
          ok: false,
          errorCode: 'EMPTY_MODEL_RESPONSE',
          error: 'La IA no devolvió datos legibles del croquis. Intenta con una foto más clara o captura las medidas manualmente.',
        });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(textOutput) as Record<string, unknown>;
      } catch (parseErr) {
        console.error('[scan-sketch] Respuesta JSON inválida de Gemini:', textOutput.slice(0, 300), parseErr);
        res.status(502).json({
          ok: false,
          errorCode: 'INVALID_JSON_RESPONSE',
          error: 'La IA devolvió un formato inesperado al leer el croquis. Intenta con otra foto o captura manualmente.',
        });
        return;
      }

      const rawMultiList = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.piezas)
          ? parsed.piezas
          : Array.isArray(parsed.ventanas)
            ? parsed.ventanas
            : Array.isArray(parsed.croquis)
              ? parsed.croquis
              : Array.isArray(parsed.items)
                ? parsed.items
                : null;
      const normalizedPiezas = rawMultiList
        ? normalizeScannedSketchPieces({ piezas: rawMultiList })
        : [
            normalizeScannedSketchResult({
              ...parsed,
              ...(parsed.anchoCm === undefined && parsed.ancho !== undefined
                ? { ancho: parsed.ancho }
                : {}),
              ...(parsed.altoCm === undefined && parsed.alto !== undefined
                ? { alto: parsed.alto }
                : {}),
            }),
          ];

      if (normalizedPiezas.length === 0) {
        res.status(502).json({
          ok: false,
          errorCode: 'NO_SKETCHES_FOUND',
          error: 'No se detectaron croquis con medidas en la fotografía. Intenta con una foto más nítida.',
        });
        return;
      }

      res.json({
        ok: true,
        raw: parsed,
        piezas: normalizedPiezas,
        result: normalizedPiezas[0],
      });
    } catch (err) {
      if (res.headersSent) return;
      const errObj = err as { status?: number; code?: string; message?: string } | null;
      const errMsg = err instanceof Error ? err.message : String(err || 'Error desconocido');
      const errCode = isSketchTimeoutError(err)
        ? 'TIMEOUT'
        : String(errObj?.status || errObj?.code || 'UPSTREAM_ERROR');
      console.error('[scan-sketch] Error al analizar croquis:', errCode, errMsg);

      let userMessage = `Error al analizar el croquis (${errCode}). Verifica tu conexión o captura las medidas manualmente.`;
      let httpStatus = 502;
      if (isSketchTimeoutError(err)) {
        httpStatus = 504;
        userMessage = SKETCH_TIMEOUT_USER_MESSAGE;
      } else if (/API_KEY_INVALID|PERMISSION_DENIED|403|401|API key not valid/i.test(errMsg) || errObj?.status === 403 || errObj?.status === 401) {
        httpStatus = 502;
        userMessage = 'Error de API Key de Gemini en el servidor (clave inválida o sin permisos). Puedes seguir capturando tus medidas manualmente.';
      } else if (/RESOURCE_EXHAUSTED|429|quota/i.test(errMsg) || errObj?.status === 429) {
        httpStatus = 429;
        userMessage = 'Se alcanzó el límite temporal de solicitudes de la IA (cuota 429). Intenta en unos momentos o captura las medidas manualmente.';
      } else if (/fetch failed|ENOTFOUND|ETIMEDOUT|ECONNRESET|network/i.test(errMsg)) {
        httpStatus = 504;
        userMessage = 'Error de red al conectar con Gemini Vision. Verifica tu conexión o captura las medidas manualmente.';
      }

      res.status(httpStatus).json({
        ok: false,
        errorCode: errCode,
        detail: errMsg.slice(0, 260),
        error: userMessage,
      });
    }
  });

  function ensureVapidPublicKey(): string {
    if (db.pushVapidKeys?.publicKey && db.pushVapidKeys?.privateKeyPem) {
      return db.pushVapidKeys.publicKey;
    }
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const jwk = publicKey.export({ format: 'jwk' }) as { x?: string; y?: string };
    const xBuf = Buffer.from(String(jwk.x || ''), 'base64url');
    const yBuf = Buffer.from(String(jwk.y || ''), 'base64url');
    const rawUncompressed = Buffer.concat([Buffer.from([0x04]), xBuf, yBuf]);
    const publicKeyBase64Url = rawUncompressed.toString('base64url');
    const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
    db.pushVapidKeys = { publicKey: publicKeyBase64Url, privateKeyPem };
    saveDb(db);
    return publicKeyBase64Url;
  }

  app.get('/api/push/vapid-public-key', (_req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const publicKey = ensureVapidPublicKey();
    res.json({ ok: true, publicKey });
  });

  app.post('/api/push/subscribe', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const body = (req.body || {}) as {
      deviceId?: string;
      subscription?: PushSubscriptionRecord['subscription'];
    };
    const deviceId = normalizeDeviceIdInput(String(body.deviceId || ''));
    const endpoint = String(body.subscription?.endpoint || '').trim();
    if (!deviceId || !endpoint) {
      res.status(400).json({ ok: false, error: 'deviceId y subscription.endpoint requeridos' });
      return;
    }
    if (!db.pushSubscriptions) db.pushSubscriptions = {};
    db.pushSubscriptions[deviceId] = {
      deviceId,
      subscription: {
        endpoint,
        expirationTime: body.subscription?.expirationTime ?? null,
        keys: body.subscription?.keys,
      },
      updatedAt: Date.now(),
    };
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/push/unsubscribe', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const body = (req.body || {}) as { deviceId?: string };
    const deviceId = normalizeDeviceIdInput(String(body.deviceId || ''));
    if (deviceId && db.pushSubscriptions && deviceId in db.pushSubscriptions) {
      delete db.pushSubscriptions[deviceId];
      saveDb(db);
    }
    res.json({ ok: true });
  });

  app.post('/api/push/reminders', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const body = (req.body || {}) as { deviceId?: string; reminders?: unknown[] };
    const deviceId = normalizeDeviceIdInput(String(body.deviceId || ''));
    if (!deviceId || !Array.isArray(body.reminders)) {
      res.status(400).json({ ok: false, error: 'deviceId y reminders requeridos' });
      return;
    }
    if (!db.quoteReminders) db.quoteReminders = {};
    db.quoteReminders[deviceId] = body.reminders.slice(0, 100);
    saveDb(db);
    res.json({ ok: true, count: db.quoteReminders[deviceId].length });
  });

  app.get('/api/devices/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.flushHeaders?.();

    sseClients.add(res);

    const initialPayload = JSON.stringify({ type: 'sync', ...normalizeDevicesSnapshot() });
    res.write(`event: sync\ndata: ${initialPayload}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.get('/api/devices', (_req: Request, res: Response) => {
    setNoCacheHeaders(res);
    res.json(normalizeDevicesSnapshot());
  });

  app.get('/api/devices/:deviceId', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    const id = String(req.params.deviceId || '').trim().toUpperCase();
    const now = Date.now();
    const found = db.devices[id] || null;
    const device = found && found.proActive && found.expiresAt !== null && found.expiresAt <= now
      ? { ...found, proActive: false }
      : found;
    res.json({
      device,
      ...normalizeDevicesSnapshot(now),
    });
  });

  app.post('/api/devices/verify-status', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const body = (req.body || {}) as {
      deviceId?: string;
      activatedKey?: string;
    };
    const deviceId = normalizeDeviceIdInput(String(body.deviceId || ''));
    if (!deviceId) {
      res.status(400).json({ ok: false, error: 'deviceId requerido' });
      return;
    }

    const now = Date.now();
    const cleanKey = String(body.activatedKey || '').trim().toUpperCase();
    const existing = db.devices[deviceId] || null;
    const existsInCloud = Boolean(existing);
    const keyRevoked = isKeyRevokedInDb(cleanKey);
    const isBlocked = Boolean(existing?.blocked || existing?.planCode === 'BLOCKED' || db.blockedDevices[deviceId]);
    const deviceRevoked = Boolean(existing?.revoked || existing?.planCode === 'REVOKED');
    const sessionMoved = existing?.planCode === 'SESSION_MOVED';
    const expired = Boolean(existing && existing.expiresAt !== null && existing.expiresAt <= now);

    if (isBlocked && existing && (!existing.blocked || existing.planCode !== 'BLOCKED')) {
      db.devices[deviceId] = {
        ...existing,
        proActive: false,
        planCode: 'BLOCKED',
        planLabel: 'Bloqueado',
        expiresAt: null,
        revoked: true,
        revokedAt: existing.revokedAt ?? now,
        blocked: true,
        blockedAt: existing.blockedAt ?? db.blockedDevices[deviceId] ?? now,
        trialActive: false,
        updatedAt: now,
      };
      saveDb(db);
      broadcastSync();
    } else if (keyRevoked && existing && !existing.revoked) {
      db.devices[deviceId] = {
        ...existing,
        proActive: false,
        planCode: 'FREE',
        planLabel: 'Promoción revocada / Versión Gratuita',
        expiresAt: null,
        revoked: true,
        revokedAt: now,
        trialActive: false,
        updatedAt: now,
      };
      saveDb(db);
      broadcastSync();
    } else if (existing && !deviceRevoked && isUnassignedAutoTrialDevice(existing)) {
      db.devices[deviceId] = {
        ...existing,
        proActive: false,
        planCode: 'FREE',
        planLabel: 'Versión Gratuita',
        expiresAt: null,
        trialActive: false,
        adminAssigned: false,
        updatedAt: now,
      };
      saveDb(db);
      broadcastSync();
    } else if (existing && existing.trialActive && expired && existing.proActive) {
      db.devices[deviceId] = {
        ...existing,
        proActive: false,
        planCode: 'FREE',
        planLabel: 'Versión Gratuita',
        expiresAt: null,
        trialActive: false,
        updatedAt: now,
      };
      saveDb(db);
      broadcastSync();
    }

    const latestDevice = db.devices[deviceId] || null;
    const hasValidAssignment = Boolean(
      latestDevice && (String(latestDevice.lastKey || '').trim() || latestDevice.adminAssigned)
    );
    const effectivePro = Boolean(
      latestDevice &&
      hasValidAssignment &&
      !isBlocked &&
      !keyRevoked &&
      !deviceRevoked &&
      !sessionMoved &&
      !expired &&
      latestDevice.planCode !== 'FREE' &&
      latestDevice.proActive
    );

    res.json({
      ok: true,
      existsInCloud,
      hasValidAssignment,
      adminAssigned: Boolean(latestDevice?.adminAssigned),
      blocked: isBlocked,
      revoked: keyRevoked || deviceRevoked || isBlocked,
      keyRevoked,
      expired,
      sessionMoved,
      proActive: effectivePro,
      planCode: isBlocked ? 'BLOCKED' : latestDevice?.planCode || 'FREE',
      planLabel: isBlocked ? 'Bloqueado' : latestDevice?.planLabel || 'Versión Gratuita',
      expiresAt: isBlocked ? null : latestDevice?.expiresAt ?? null,
      device: latestDevice,
      ...normalizeDevicesSnapshot(now),
    });
  });

  app.post('/api/devices/:deviceId/activate-key', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const deviceId = normalizeDeviceIdInput(String(req.params.deviceId || ''));
    if (!deviceId) {
      res.status(400).json({ ok: false, error: 'deviceId requerido' });
      return;
    }

    const body = (req.body || {}) as {
      key?: string;
      planCode?: string;
      planLabel?: string;
      expiresAt?: number | null;
      cliente?: string;
      deviceLabel?: string;
    };

    const cleanKey = String(body.key || '').trim().toUpperCase();
    if (!cleanKey) {
      res.status(400).json({ ok: false, error: 'Clave requerida' });
      return;
    }

    if (isKeyRevokedInDb(cleanKey)) {
      res.status(403).json({
        ok: false,
        revoked: true,
        error: 'Este código de activación fue revocado por el administrador y ya no puede utilizarse.',
      });
      return;
    }

    const keyValidation = validateActivationKey(deviceId, cleanKey);
    if (!keyValidation.ok) {
      res.status(400).json({
        ok: false,
        error: keyValidation.error || 'La clave no corresponde a este ID de equipo.',
      });
      return;
    }

    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const existing = db.devices[deviceId];
    const activeDaysSet = new Set<string>(Array.isArray(existing?.activeDays) ? existing.activeDays : []);
    activeDaysSet.add(today);

    const emailByDevice = buildEmailByDeviceMap();
    const linkedEmail = emailByDevice.get(deviceId) || existing?.linkedEmail;
    const planCode = String(body.planCode || 'M');
    const planLabel = String(body.planLabel || 'PRO');
    const expiresAt = body.expiresAt ?? null;
    const valid = expiresAt === null || expiresAt > now;

    db.devices[deviceId] = {
      deviceId,
      cliente: typeof body.cliente === 'string' && body.cliente.trim()
        ? body.cliente.trim().slice(0, 80)
        : existing?.cliente || '',
      deviceLabel: typeof body.deviceLabel === 'string' && body.deviceLabel.trim()
        ? body.deviceLabel.trim().slice(0, 60)
        : existing?.deviceLabel || 'Navegador Web',
      firstSeenAt: existing?.firstSeenAt ?? now,
      lastSeenAt: now,
      totalSessions: existing?.totalSessions ?? 1,
      totalMinutes: existing?.totalMinutes ?? 1,
      activeDays: Array.from(activeDaysSet).sort().slice(-60),
      proActive: valid,
      planCode,
      planLabel,
      expiresAt,
      lastKey: cleanKey,
      updatedAt: now,
      revoked: false,
      revokedAt: null,
      trialActive: planCode === 'G',
      adminAssigned: Boolean(existing?.adminAssigned),
      ...(linkedEmail ? { linkedEmail } : {}),
    };

    saveDb(db);
    broadcastSync();

    res.json({
      ok: true,
      device: db.devices[deviceId],
      ...normalizeDevicesSnapshot(now),
    });
  });

  app.post('/api/devices/register', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const body = (req.body || {}) as {
      deviceId?: string;
      cliente?: string;
      deviceLabel?: string;
      eventType?: 'open' | 'heartbeat' | 'license_sync';
      minutesDelta?: number;
      trialActive?: boolean;
      trialExpiresAt?: number | null;
      licencia?: {
        active?: boolean;
        planCode?: string;
        planLabel?: string;
        expiresAt?: number | null;
        activatedAt?: number;
        activatedKey?: string;
      } | null;
    };

    const deviceId = normalizeDeviceIdInput(String(body.deviceId || ''));
    if (!deviceId) {
      res.status(400).json({ error: 'deviceId requerido' });
      return;
    }

    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const existing = db.devices[deviceId];
    const eventType = body.eventType || 'open';

    const activeDaysSet = new Set<string>(Array.isArray(existing?.activeDays) ? existing.activeDays : []);
    activeDaysSet.add(today);
    const activeDays = Array.from(activeDaysSet).sort().slice(-60);

    const minsDelta = Math.max(0, Math.min(15, Number(body.minutesDelta ?? (eventType === 'open' ? 1 : 0)) || 0));
    const sessionsDelta = eventType === 'open' ? 1 : 0;

    let proActive = existing?.proActive ?? false;
    let planCode = existing?.planCode ?? 'FREE';
    let planLabel = existing?.planLabel ?? 'Versión Gratuita';
    let expiresAt: number | null = existing?.expiresAt ?? null;
    let updatedAt = existing?.updatedAt ?? now;
    let revoked = Boolean(existing?.revoked || existing?.planCode === 'REVOKED');
    let revokedAt: number | null = existing?.revokedAt ?? null;
    let blocked = Boolean(existing?.blocked || existing?.planCode === 'BLOCKED' || db.blockedDevices[deviceId]);
    let blockedAt: number | null = existing?.blockedAt ?? db.blockedDevices[deviceId] ?? null;
    let trialActive = Boolean(existing?.trialActive);
    let adminAssigned = Boolean(existing?.adminAssigned);
    let lastKey = existing?.lastKey || '';

    const cleanLicKey = String(body.licencia?.activatedKey || '').trim().toUpperCase();
    const submittedKeyRevoked = isKeyRevokedInDb(cleanLicKey);
    const hasValidNonRevokedKey = Boolean(
      cleanLicKey && !submittedKeyRevoked && validateActivationKey(deviceId, cleanLicKey).ok
    );
    const clientActivatedAt = Number(body.licencia?.activatedAt || 0);
    const deviceLockedByRevocation =
      revoked && (submittedKeyRevoked || !cleanLicKey || (revokedAt ?? updatedAt) >= clientActivatedAt);

    if (blocked) {
      proActive = false;
      planCode = 'BLOCKED';
      planLabel = 'Bloqueado';
      expiresAt = null;
      revoked = true;
      revokedAt = revokedAt ?? now;
      blocked = true;
      blockedAt = blockedAt ?? now;
      trialActive = false;
      adminAssigned = false;
    } else if (submittedKeyRevoked || deviceLockedByRevocation) {
      proActive = false;
      planCode = 'FREE';
      planLabel = 'Promoción revocada / Versión Gratuita';
      expiresAt = null;
      revoked = true;
      revokedAt = revokedAt ?? now;
      trialActive = false;
      adminAssigned = false;
      if (cleanLicKey && !lastKey) lastKey = cleanLicKey;
    } else if (existing?.planCode === 'SESSION_MOVED' && clientActivatedAt <= (existing.updatedAt ?? 0)) {
      proActive = false;
      planCode = 'SESSION_MOVED';
      planLabel = existing.planLabel;
      expiresAt = null;
      trialActive = false;
      adminAssigned = false;
    } else if (eventType === 'license_sync') {
      if (body.licencia && body.licencia.active && (hasValidNonRevokedKey || adminAssigned)) {
        proActive = body.licencia.expiresAt === null || body.licencia.expiresAt === undefined || body.licencia.expiresAt > now;
        planCode = String(body.licencia.planCode || 'M');
        planLabel = String(body.licencia.planLabel || 'PRO');
        expiresAt = body.licencia.expiresAt ?? null;
        revoked = false;
        revokedAt = null;
        trialActive = planCode === 'G';
        if (cleanLicKey) lastKey = cleanLicKey;
      } else {
        proActive = false;
        planCode = 'FREE';
        planLabel = 'Versión Gratuita';
        expiresAt = null;
        trialActive = false;
        adminAssigned = false;
      }
      updatedAt = now;
    } else if (body.licencia && body.licencia.active) {
      const serverHasNewerDecision = existing && existing.updatedAt > clientActivatedAt + 1000;
      if (!serverHasNewerDecision && hasValidNonRevokedKey && (!existing || !existing.revoked)) {
        proActive = body.licencia.expiresAt === null || body.licencia.expiresAt === undefined || body.licencia.expiresAt > now;
        planCode = String(body.licencia.planCode || 'M');
        planLabel = String(body.licencia.planLabel || 'PRO');
        expiresAt = body.licencia.expiresAt ?? null;
        updatedAt = Math.max(updatedAt, clientActivatedAt || now);
        revoked = false;
        revokedAt = null;
        trialActive = planCode === 'G';
        lastKey = cleanLicKey;
      }
    } else if (!existing) {
      proActive = false;
      planCode = 'FREE';
      planLabel = 'Versión Gratuita';
      expiresAt = null;
      updatedAt = now;
      revoked = false;
      revokedAt = null;
      trialActive = false;
      adminAssigned = false;
    } else if (isUnassignedAutoTrialDevice({ lastKey, adminAssigned, trialActive, planCode, proActive })) {
      proActive = false;
      planCode = 'FREE';
      planLabel = 'Versión Gratuita';
      expiresAt = null;
      trialActive = false;
      adminAssigned = false;
    } else if (existing.trialActive && existing.expiresAt !== null && existing.expiresAt <= now) {
      proActive = false;
      planCode = 'FREE';
      planLabel = 'Versión Gratuita';
      expiresAt = null;
      trialActive = false;
    }

    if (proActive && expiresAt !== null && expiresAt <= now) {
      proActive = false;
    }

    const clienteClean = typeof body.cliente === 'string' && body.cliente.trim()
      ? body.cliente.trim().slice(0, 80)
      : existing?.cliente || '';

    const labelClean = typeof body.deviceLabel === 'string' && body.deviceLabel.trim()
      ? body.deviceLabel.trim().slice(0, 60)
      : existing?.deviceLabel || 'Navegador Web';

    const emailByDevice = buildEmailByDeviceMap();
    const linkedEmail = emailByDevice.get(deviceId) || existing?.linkedEmail;

    const nextRecord: CloudDeviceRecord = {
      deviceId,
      cliente: clienteClean,
      deviceLabel: labelClean,
      firstSeenAt: existing?.firstSeenAt ?? now,
      lastSeenAt: now,
      totalSessions: (existing?.totalSessions ?? 0) + sessionsDelta,
      totalMinutes: (existing?.totalMinutes ?? 0) + minsDelta,
      activeDays,
      proActive,
      planCode,
      planLabel,
      expiresAt,
      lastKey,
      updatedAt,
      revoked,
      revokedAt,
      blocked,
      blockedAt,
      trialActive,
      adminAssigned,
      ...(linkedEmail ? { linkedEmail } : {}),
    };

    db.devices[deviceId] = nextRecord;
    saveDb(db);
    broadcastSync();

    res.json({
      device: nextRecord,
      ...normalizeDevicesSnapshot(now),
    });
  });

  app.post('/api/devices/:deviceId/license', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const deviceId = normalizeDeviceIdInput(String(req.params.deviceId || ''));
    if (!deviceId) {
      res.status(400).json({ error: 'deviceId requerido' });
      return;
    }

    const body = (req.body || {}) as {
      cliente?: string;
      planCode?: string;
      planLabel?: string;
      expiresAt?: number | null;
      key?: string;
      dias?: number | null;
      revoke?: boolean;
      block?: boolean;
      recordKeyOnly?: boolean;
    };

    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const existing = db.devices[deviceId];
    const activeDaysSet = new Set<string>(Array.isArray(existing?.activeDays) ? existing.activeDays : []);
    if (!existing) activeDaysSet.add(today);

    const clienteClean = typeof body.cliente === 'string' && body.cliente.trim()
      ? body.cliente.trim().slice(0, 80)
      : existing?.cliente || 'Cliente sin nombre';

    const existingEmail = buildEmailByDeviceMap().get(deviceId) || existing?.linkedEmail;
    const isBlock = Boolean(body.block);
    const isRevoke = Boolean(body.revoke);
    const bodyKeyClean = body.key ? String(body.key).trim().toUpperCase() : '';

    if (isBlock) {
      db.blockedDevices[deviceId] = now;
      if (bodyKeyClean) {
        db.revokedKeys[bodyKeyClean] = now;
      }
      if (existing?.lastKey) {
        const prevKey = existing.lastKey.trim().toUpperCase();
        if (prevKey) db.revokedKeys[prevKey] = now;
      }
      db.adminKeys = db.adminKeys.map((k) => {
        if (normalizeDeviceIdInput(k.deviceId) === deviceId || (bodyKeyClean && k.key.trim().toUpperCase() === bodyKeyClean)) {
          const nk = k.key.trim().toUpperCase();
          if (nk) db.revokedKeys[nk] = now;
          return { ...k, revoked: true, revokedAt: now };
        }
        return k;
      });
      for (const acc of Object.values(db.accounts)) {
        if (acc && normalizeDeviceIdInput(acc.activeDeviceId) === deviceId) {
          acc.licencia = null;
          acc.updatedAt = now;
        }
      }
      db.devices[deviceId] = {
        deviceId,
        cliente: clienteClean === 'Cliente sin nombre' && existing?.cliente ? existing.cliente : clienteClean,
        deviceLabel: existing?.deviceLabel || 'Equipo Remoto',
        firstSeenAt: existing?.firstSeenAt ?? now,
        lastSeenAt: existing?.lastSeenAt ?? now,
        totalSessions: existing?.totalSessions ?? 0,
        totalMinutes: existing?.totalMinutes ?? 0,
        activeDays: Array.from(activeDaysSet).sort().slice(-60),
        proActive: false,
        planCode: 'BLOCKED',
        planLabel: 'Bloqueado',
        expiresAt: null,
        lastKey: bodyKeyClean || existing?.lastKey || '',
        updatedAt: now,
        revoked: true,
        revokedAt: now,
        blocked: true,
        blockedAt: now,
        trialActive: false,
        adminAssigned: false,
        ...(existingEmail ? { linkedEmail: existingEmail } : {}),
      };
    } else if (isRevoke) {
      delete db.blockedDevices[deviceId];
      // Marcar el código pasado, el último código del dispositivo y cualquier código en historial de ese dispositivo como revocados en db.revokedKeys
      if (bodyKeyClean) {
        db.revokedKeys[bodyKeyClean] = now;
      }
      if (existing?.lastKey) {
        const prevKey = existing.lastKey.trim().toUpperCase();
        if (prevKey) db.revokedKeys[prevKey] = now;
      }
      db.adminKeys = db.adminKeys.map((k) => {
        if (normalizeDeviceIdInput(k.deviceId) === deviceId || (bodyKeyClean && k.key.trim().toUpperCase() === bodyKeyClean)) {
          const nk = k.key.trim().toUpperCase();
          if (nk) db.revokedKeys[nk] = now;
          return { ...k, revoked: true, revokedAt: now };
        }
        return k;
      });
      for (const acc of Object.values(db.accounts)) {
        if (acc && normalizeDeviceIdInput(acc.activeDeviceId) === deviceId) {
          acc.licencia = null;
          acc.updatedAt = now;
        }
      }
      db.devices[deviceId] = {
        deviceId,
        cliente: clienteClean === 'Cliente sin nombre' && existing?.cliente ? existing.cliente : clienteClean,
        deviceLabel: existing?.deviceLabel || 'Equipo Remoto',
        firstSeenAt: existing?.firstSeenAt ?? now,
        lastSeenAt: existing?.lastSeenAt ?? now,
        totalSessions: existing?.totalSessions ?? 0,
        totalMinutes: existing?.totalMinutes ?? 0,
        activeDays: Array.from(activeDaysSet).sort().slice(-60),
        proActive: false,
        planCode: 'FREE',
        planLabel: 'Promoción revocada / Versión Gratuita',
        expiresAt: null,
        lastKey: bodyKeyClean || existing?.lastKey || '',
        updatedAt: now,
        revoked: true,
        revokedAt: now,
        blocked: false,
        blockedAt: null,
        trialActive: false,
        adminAssigned: false,
        ...(existingEmail ? { linkedEmail: existingEmail } : {}),
      };
    } else {
      if (bodyKeyClean) {
        delete db.revokedKeys[bodyKeyClean];
        const keyRec: AdminKeyCloudRecord = {
          id: `ak-${now}-${Math.random().toString(36).slice(2, 6)}`,
          cliente: clienteClean,
          deviceId,
          planLabel: String(body.planLabel || 'PRO'),
          dias: body.dias ?? null,
          key: bodyKeyClean,
          createdAt: now,
          expiresAt: body.expiresAt ?? null,
          revoked: false,
          revokedAt: null,
          ...(existingEmail ? { linkedEmail: existingEmail } : {}),
        };
        db.adminKeys = [keyRec, ...db.adminKeys.filter((k) => k.key !== keyRec.key || k.deviceId !== deviceId)].slice(0, 100);
      }

      if (!body.recordKeyOnly) {
        delete db.blockedDevices[deviceId];
        const planCode = String(body.planCode || 'M');
        db.devices[deviceId] = {
          deviceId,
          cliente: clienteClean === 'Cliente sin nombre' && existing?.cliente ? existing.cliente : clienteClean,
          deviceLabel: existing?.deviceLabel || 'Equipo Remoto',
          firstSeenAt: existing?.firstSeenAt ?? now,
          lastSeenAt: existing?.lastSeenAt ?? now,
          totalSessions: existing?.totalSessions ?? 0,
          totalMinutes: existing?.totalMinutes ?? 0,
          activeDays: Array.from(activeDaysSet).sort().slice(-60),
          proActive: true,
          planCode,
          planLabel: String(body.planLabel || 'PRO'),
          expiresAt: body.expiresAt ?? null,
          lastKey: bodyKeyClean || existing?.lastKey || '',
          updatedAt: now,
          revoked: false,
          revokedAt: null,
          blocked: false,
          blockedAt: null,
          trialActive: planCode === 'G',
          adminAssigned: true,
          ...(existingEmail ? { linkedEmail: existingEmail } : {}),
        };
      } else if (!existing) {
        db.devices[deviceId] = {
          deviceId,
          cliente: clienteClean,
          deviceLabel: 'Pendiente de conexión',
          firstSeenAt: now,
          lastSeenAt: now,
          totalSessions: 0,
          totalMinutes: 0,
          activeDays: [today],
          proActive: false,
          planCode: 'FREE',
          planLabel: 'Versión Gratuita',
          expiresAt: null,
          lastKey: bodyKeyClean,
          updatedAt: now,
          revoked: false,
          revokedAt: null,
          blocked: false,
          blockedAt: null,
          trialActive: false,
          adminAssigned: false,
          ...(existingEmail ? { linkedEmail: existingEmail } : {}),
        };
      } else if (bodyKeyClean) {
        db.devices[deviceId] = {
          ...existing,
          cliente: clienteClean !== 'Cliente sin nombre' ? clienteClean : existing.cliente,
          lastKey: bodyKeyClean,
          revoked: false,
          revokedAt: null,
          ...(existingEmail ? { linkedEmail: existingEmail } : {}),
        };
      }
    }

    saveDb(db);
    broadcastSync();

    res.json({
      device: db.devices[deviceId] || null,
      ...normalizeDevicesSnapshot(now),
    });
  });

  app.post('/api/admin-keys/delete', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const body = (req.body || {}) as {
      id?: string;
      deviceId?: string;
      key?: string;
      deleteDevice?: boolean;
    };
    const idClean = typeof body.id === 'string' ? body.id.trim() : '';
    const deviceClean = normalizeDeviceIdInput(String(body.deviceId || ''));
    const keyClean = typeof body.key === 'string' ? body.key.trim().toUpperCase() : '';
    const deleteDevice = Boolean(body.deleteDevice);

    if (!idClean && !deviceClean) {
      res.status(400).json({ error: 'Se requiere id o deviceId' });
      return;
    }

    let changed = false;
    const beforeLen = db.adminKeys.length;
    db.adminKeys = db.adminKeys.filter((item) => {
      if (idClean && item.id === idClean) return false;
      if (deleteDevice && deviceClean && normalizeDeviceIdInput(item.deviceId) === deviceClean) {
        return false;
      }
      if (
        deviceClean &&
        keyClean &&
        normalizeDeviceIdInput(item.deviceId) === deviceClean &&
        item.key.trim().toUpperCase() === keyClean
      ) {
        return false;
      }
      return true;
    });
    if (db.adminKeys.length !== beforeLen) {
      changed = true;
    }

    if (deleteDevice && deviceClean) {
      if (deviceClean in db.devices) {
        delete db.devices[deviceClean];
        changed = true;
      }
      if (deviceClean in db.blockedDevices) {
        delete db.blockedDevices[deviceClean];
        changed = true;
      }
    }

    if (changed) {
      saveDb(db);
      broadcastSync();
    }

    res.json({
      ok: true,
      ...normalizeDevicesSnapshot(Date.now()),
    });
  });

  app.post('/api/admin/verify', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const body = (req.body || {}) as { password?: string };
    const candidate = String(body.password || '').trim();
    if (!verifyAdminPassword(candidate, db.adminPasswordOverride)) {
      res.status(401).json({ ok: false, error: 'Contraseña incorrecta' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/reset-password', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const body = (req.body || {}) as { pin?: string; newPassword?: string };
    const pin = String(body.pin || '').trim();
    const newPassword = String(body.newPassword || '').trim();
    if (!verifyRecoveryPin(pin)) {
      res.status(403).json({ ok: false, error: 'PIN de recuperación incorrecto' });
      return;
    }
    if (newPassword.length < 4) {
      res.status(400).json({ ok: false, error: 'La nueva contraseña debe tener al menos 4 caracteres' });
      return;
    }
    db.adminPasswordOverride = newPassword;
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/account/register', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const body = (req.body || {}) as {
      email?: string;
      password?: string;
      deviceId?: string;
      licencia?: CloudLicensePayload | null;
      backup?: Record<string, unknown> | null;
    };

    const email = normalizeEmail(body.email);
    const password = String(body.password || '');
    const deviceId = String(body.deviceId || '').trim().toUpperCase();
    const now = Date.now();

    if (!isValidEmailFormat(email)) {
      res.status(400).json({ ok: false, error: 'Ingresa un correo electrónico válido.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ ok: false, error: 'La contraseña debe tener al menos 6 caracteres.' });
      return;
    }
    if (!deviceId) {
      res.status(400).json({ ok: false, error: 'ID de dispositivo requerido.' });
      return;
    }
    if (db.accounts[email]) {
      res.status(409).json({
        ok: false,
        error: 'Este correo ya tiene una cuenta registrada. Usa "Iniciar sesión" para recuperar tu respaldo.',
      });
      return;
    }

    const lic = body.licencia ?? null;
    if (!isEligibleForCloudBackup(lic, false, now)) {
      res.status(403).json({
        ok: false,
        error: 'El respaldo en la nube es un beneficio exclusivo de los planes PRO de 90 días y 1 año.',
      });
      return;
    }

    const { salt, hash } = hashAccountPassword(password);
    const sessionToken = crypto.randomBytes(24).toString('hex');
    const cleanLic: CloudLicensePayload = {
      active: true,
      planCode: String(lic!.planCode),
      planLabel: String(lic!.planLabel),
      expiresAt: lic!.expiresAt ?? null,
      activatedAt: Number(lic!.activatedAt || now),
    };

    db.accounts[email] = {
      email,
      passwordSalt: salt,
      passwordHash: hash,
      activeDeviceId: deviceId,
      activeSessionToken: sessionToken,
      licencia: cleanLic,
      backup: body.backup && typeof body.backup === 'object' ? body.backup : null,
      createdAt: now,
      updatedAt: now,
      lastBackedUpAt: body.backup ? now : null,
    };

    const existingDev = db.devices[deviceId];
    const today = new Date(now).toISOString().slice(0, 10);
    db.devices[deviceId] = {
      deviceId,
      cliente: existingDev?.cliente || '',
      deviceLabel: existingDev?.deviceLabel || 'Navegador Web',
      firstSeenAt: existingDev?.firstSeenAt ?? now,
      lastSeenAt: now,
      totalSessions: existingDev?.totalSessions ?? 1,
      totalMinutes: existingDev?.totalMinutes ?? 1,
      activeDays: Array.isArray(existingDev?.activeDays) && existingDev.activeDays.length > 0
        ? existingDev.activeDays
        : [today],
      proActive: true,
      planCode: cleanLic.planCode,
      planLabel: cleanLic.planLabel,
      expiresAt: cleanLic.expiresAt,
      lastKey: existingDev?.lastKey || '',
      updatedAt: now,
      revoked: false,
      adminAssigned: true,
      linkedEmail: email,
    };

    db.adminKeys = db.adminKeys.map((k) =>
      k.deviceId.trim().toUpperCase() === deviceId ? { ...k, linkedEmail: email } : k
    );

    saveDb(db);
    broadcastSync();

    res.json({
      ok: true,
      email,
      sessionToken,
      licencia: cleanLic,
      lastBackedUpAt: db.accounts[email].lastBackedUpAt,
      snapshot: normalizeDevicesSnapshot(now),
    });
  });

  app.post('/api/account/login', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const body = (req.body || {}) as {
      email?: string;
      password?: string;
      deviceId?: string;
      licencia?: CloudLicensePayload | null;
    };

    const email = normalizeEmail(body.email);
    const password = String(body.password || '');
    const deviceId = String(body.deviceId || '').trim().toUpperCase();
    const now = Date.now();

    if (!isValidEmailFormat(email) || !password || !deviceId) {
      res.status(400).json({ ok: false, error: 'Ingresa tu correo y contraseña completos.' });
      return;
    }

    const acc = db.accounts[email];
    if (!acc || !verifyAccountPassword(password, acc.passwordSalt, acc.passwordHash)) {
      res.status(401).json({ ok: false, error: 'Correo o contraseña incorrectos.' });
      return;
    }

    const accountLicValid = isEligibleForCloudBackup(acc.licencia, false, now);
    const clientLicValid = isEligibleForCloudBackup(body.licencia ?? null, false, now);
    const effectiveLic: CloudLicensePayload | null = accountLicValid
      ? acc.licencia
      : clientLicValid
        ? {
            active: true,
            planCode: String(body.licencia!.planCode),
            planLabel: String(body.licencia!.planLabel),
            expiresAt: body.licencia!.expiresAt ?? null,
            activatedAt: Number(body.licencia!.activatedAt || now),
          }
        : null;

    if (!effectiveLic) {
      res.status(403).json({
        ok: false,
        error: 'Tu plan PRO de 90 días o 1 año expiró o fue revocado. Activa un plan vigente para recuperar tu cuenta.',
      });
      return;
    }

    const prevDeviceId =
      acc.activeDeviceId && acc.activeDeviceId.trim().toUpperCase() !== deviceId
        ? acc.activeDeviceId.trim().toUpperCase()
        : null;

    if (prevDeviceId) {
      const prevDev = db.devices[prevDeviceId];
      db.devices[prevDeviceId] = {
        deviceId: prevDeviceId,
        cliente: prevDev?.cliente || 'Cliente sin nombre',
        deviceLabel: prevDev?.deviceLabel || 'Equipo anterior',
        firstSeenAt: prevDev?.firstSeenAt ?? now,
        lastSeenAt: prevDev?.lastSeenAt ?? now,
        totalSessions: prevDev?.totalSessions ?? 1,
        totalMinutes: prevDev?.totalMinutes ?? 1,
        activeDays: Array.isArray(prevDev?.activeDays) ? prevDev.activeDays : [],
        proActive: false,
        planCode: 'SESSION_MOVED',
        planLabel: 'Sesión cerrada (iniciada en otro celular)',
        expiresAt: null,
        lastKey: '',
        updatedAt: now,
        revoked: false,
      };
    }

    const sessionToken = crypto.randomBytes(24).toString('hex');
    const restoredLic: CloudLicensePayload = {
      ...effectiveLic,
      activatedAt: now,
    };
    acc.activeDeviceId = deviceId;
    acc.activeSessionToken = sessionToken;
    acc.licencia = restoredLic;
    acc.updatedAt = now;

    const currentDev = db.devices[deviceId];
    const today = new Date(now).toISOString().slice(0, 10);
    db.devices[deviceId] = {
      deviceId,
      cliente: currentDev?.cliente || '',
      deviceLabel: currentDev?.deviceLabel || 'Navegador Web',
      firstSeenAt: currentDev?.firstSeenAt ?? now,
      lastSeenAt: now,
      totalSessions: currentDev?.totalSessions ?? 1,
      totalMinutes: currentDev?.totalMinutes ?? 1,
      activeDays: Array.isArray(currentDev?.activeDays) && currentDev.activeDays.length > 0
        ? currentDev.activeDays
        : [today],
      proActive: true,
      planCode: restoredLic.planCode,
      planLabel: restoredLic.planLabel,
      expiresAt: restoredLic.expiresAt,
      lastKey: currentDev?.lastKey || '',
      updatedAt: now,
      revoked: false,
      adminAssigned: true,
      linkedEmail: email,
    };

    db.adminKeys = db.adminKeys.map((k) =>
      k.deviceId.trim().toUpperCase() === deviceId ? { ...k, linkedEmail: email } : k
    );

    saveDb(db);
    broadcastSync();

    res.json({
      ok: true,
      email,
      sessionToken,
      licencia: restoredLic,
      backup: acc.backup,
      lastBackedUpAt: acc.lastBackedUpAt,
      replacedPreviousDevice: Boolean(prevDeviceId),
      snapshot: normalizeDevicesSnapshot(now),
    });
  });

  app.post('/api/account/backup', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const body = (req.body || {}) as {
      email?: string;
      sessionToken?: string;
      deviceId?: string;
      licencia?: CloudLicensePayload | null;
      backup?: Record<string, unknown> | null;
    };

    const email = normalizeEmail(body.email);
    const sessionToken = String(body.sessionToken || '').trim();
    const deviceId = String(body.deviceId || '').trim().toUpperCase();
    const now = Date.now();

    const acc = db.accounts[email];
    if (!acc || !acc.activeSessionToken || acc.activeSessionToken !== sessionToken || acc.activeDeviceId !== deviceId) {
      res.status(401).json({
        ok: false,
        sessionExpired: true,
        error: 'Tu sesión se cerró porque iniciaste sesión en otro celular.',
      });
      return;
    }

    const effectiveValid =
      isEligibleForCloudBackup(acc.licencia, false, now) ||
      isEligibleForCloudBackup(body.licencia ?? null, false, now);
    if (!effectiveValid) {
      res.status(403).json({
        ok: false,
        error: 'Tu plan de 90 días o 1 año no está vigente.',
      });
      return;
    }

    if (body.backup && typeof body.backup === 'object') {
      acc.backup = body.backup;
      acc.lastBackedUpAt = now;
    }
    if (body.licencia && isEligibleForCloudBackup(body.licencia, false, now)) {
      acc.licencia = body.licencia;
    }
    acc.updatedAt = now;
    saveDb(db);

    res.json({ ok: true, updatedAt: now });
  });

  app.post('/api/account/session-check', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const body = (req.body || {}) as {
      email?: string;
      sessionToken?: string;
      deviceId?: string;
    };
    const email = normalizeEmail(body.email);
    const sessionToken = String(body.sessionToken || '').trim();
    const deviceId = String(body.deviceId || '').trim().toUpperCase();

    const acc = db.accounts[email];
    if (!acc || !acc.activeSessionToken || acc.activeSessionToken !== sessionToken || acc.activeDeviceId !== deviceId) {
      res.status(401).json({
        ok: false,
        sessionExpired: true,
        error: 'Tu sesión se cerró porque abriste tu cuenta en otro dispositivo.',
      });
      return;
    }

    res.json({ ok: true, lastBackedUpAt: acc.lastBackedUpAt });
  });

  app.post('/api/account/logout', (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    syncExternalDbDeletion();
    const body = (req.body || {}) as {
      email?: string;
      sessionToken?: string;
      deviceId?: string;
    };
    const email = normalizeEmail(body.email);
    const sessionToken = String(body.sessionToken || '').trim();
    const deviceId = String(body.deviceId || '').trim().toUpperCase();

    const acc = db.accounts[email];
    if (acc && acc.activeSessionToken === sessionToken && acc.activeDeviceId === deviceId) {
      acc.activeSessionToken = null;
      acc.updatedAt = Date.now();
      saveDb(db);
    }

    res.json({ ok: true });
  });

  const DEFAULT_CATALOG_VIGENCIA =
    'Catálogos Oficiales Vigentes 2026 • Próxima Actualización Anual: 2027';

  app.get('/api/config/catalog-vigencia', (_req: Request, res: Response) => {
    syncExternalDbDeletion();
    res.json({
      ok: true,
      label: db.catalogVigenciaLabel?.trim() || DEFAULT_CATALOG_VIGENCIA,
    });
  });

  app.post('/api/config/catalog-vigencia', (req: Request, res: Response) => {
    syncExternalDbDeletion();
    const raw = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 140) : '';
    const finalLabel = raw || DEFAULT_CATALOG_VIGENCIA;
    db.catalogVigenciaLabel = finalLabel;
    saveDb(db);
    res.json({ ok: true, label: finalLabel });
  });

  // =========================================================================
  // IMPORTADOR INTELIGENTE DE CATÁLOGOS (GEMINI VISION SERVER-SIDE)
  // =========================================================================
  app.post('/api/admin/extract-catalog-page', async (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    try {
      const body = (req.body || {}) as {
        imageBase64?: string;
        mimeType?: string;
        mode?: 'perfiles' | 'herrajes';
        marca?: string;
        pageNumber?: number;
      };

      const mode = body.mode === 'herrajes' ? 'herrajes' : 'perfiles';
      const marca = String(body.marca || '').trim().slice(0, 120) || 'Proveedor General';
      const pageNumber = Math.max(1, Math.round(Number(body.pageNumber) || 1));
      const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
      const mimeType =
        typeof body.mimeType === 'string' && body.mimeType.startsWith('image/')
          ? body.mimeType
          : 'image/jpeg';

      if (!cleanBase64 || cleanBase64.length < 100) {
        res.status(400).json({ ok: false, error: 'Imagen de página inválida o vacía.' });
        return;
      }
      if (cleanBase64.length > 14_000_000) {
        res.status(413).json({ ok: false, error: 'La imagen de la página supera el tamaño máximo permitido.' });
        return;
      }

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({
          ok: false,
          errorCode: 'MISSING_API_KEY',
          error: 'GEMINI_API_KEY no está configurada en el servidor.',
        });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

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
            'REGLA OBLIGATORIA DE LECTURA EXHAUSTIVA EN PÁGINAS DENSAS (CERO OMISIONES Y CERO DUPLICADOS): NO aceleres ni saltes piezas en láminas densas. Barre la página COMPLETA en orden de lectura estricto: de ARRIBA HACIA ABAJO por filas y de IZQUIERDA A DERECHA por columnas, inspeccionando cada cuadrante y cada tabla de la lámina. Extrae ABSOLUTAMENTE TODAS las secciones transversales y claves presentes en la hoja (aunque haya 5, 6, 7, 8 o más perfiles en una misma lámina). JAMÁS te detengas en los primeros 1–3 perfiles ni agrupes dos dibujos en un mismo box_2d. Si un mismo perfil (misma clave) aparece tanto en dibujo técnico como en tabla dentro de la misma página, combínalo en UN SOLO objeto sin duplicar la clave. ' +
            'REGLA DE DETECCIÓN AUTOMÁTICA DE HERRAJES / ACCESORIOS: Aunque el usuario haya abierto el Modo A (Perfiles de Aluminio), si esta página completa corresponde a herrajes o accesorios (carretillas, bisagras, jaladeras, chapas, cerraduras, pasadores, brazos de proyección, escuadras, felpas, viniles, selladores, empaques, tornillería) marca esPaginaHerrajes: true y tipoDetectado: "herraje" (llenando familia y categoria); si en una lámina mixta aparece algún herraje/accesorio real junto a perfiles, marca solo ese artículo como tipoDetectado: "herraje". Los perfiles extruidos de aluminio en barra de 6.10 m deben mantenerse SIEMPRE como tipoDetectado: "perfil". ' +
            'REGLA DE ROL EN EL SISTEMA VINCULADO A LA SERIE/LÍNEA: Para cada perfil extruido (tipoDetectado: "perfil"), detecta automáticamente desde el nombre/encabezado su rolSistema usando EXACTAMENTE una de estas etiquetas: "Marco / Chambrana", "Riel", "Cerco", "Traslape", "Zoclo", "Cabezal", "Junquillo", "Mosquitero", "Batiente" o "Tubo/Ángulo", y vincúlalo con su SERIE / LÍNEA real en el campo serie (ej. "Corrediza Serie 1 1/2\\"", "Corrediza Serie 2\\"", "Corrediza Serie 3\\"", "Ventila Proyección", "Bolsa Serie 1 1/2\\"", "Serie 1400", "Eurovent") para que el sistema sepa qué perfiles trabajan juntos en cada línea. ' +
            'REGLA CRÍTICA DE SEPARACIÓN ENTRE "medidas" Y "serie": ' +
            '- medidas (OBLIGATORIO para perfiles — NUNCA VACÍO): Extrae EXCLUSIVAMENTE aquí las acotaciones dimensionales del plano técnico o tabla (ancho y alto externos en Pulg y mm, ej. "1 1/2\\" [38.1 mm] x 1 3/4\\" [44.45 mm]", "3\\" [76.2 mm] x 1 1/2\\" [38.1 mm]") y llena también anchoPulg, anchoMm, altoPulg y altoMm. JAMÁS metas cotas dentro de serie. ' +
            '- serie (SOLO NOMBRE DEL SISTEMA / LÍNEA): Coloca ÚNICAMENTE el nombre del sistema arquitectónico o encabezado de sección (ej. "Corrediza Serie 1 1/2\\"", "Corrediza Serie 2\\"", "Corrediza Serie 3\\"", "Ventila Proyección", "Bolsa Serie 1 1/2\\""). JAMÁS metas acotaciones dimensionales (mm, AxB, cotas de tabla) dentro de serie. ' +
            'Para cada pieza extrae: tipoDetectado ("perfil" o "herraje"), clave (código exacto, ej. "7518", "9953", "11044", "9073"), nombre (nombre limpio con mayúscula inicial impreso debajo o junto al dibujo), etiqueta (texto exacto debajo del dibujo), serie (únicamente nombre del sistema/línea), rolSistema (para perfiles), medidas (acotaciones en Pulg [mm] para perfiles o presentación para herrajes), anchoPulg, anchoMm, altoPulg, altoMm, largoBarra ("6.10 m" para perfiles), familia/categoria/acabadosColores/aplicacion (si es herraje) y el campo OBLIGATORIO box_2d: [ymin, xmin, ymax, xmax] en escala entera normalizada de 0 a 1000. ' +
            'REGLA CRÍTICA DE CLAVE Y NOMBRE: NUNCA dejes clave ni nombre vacíos. Si el texto impreso debajo del dibujo dice por ejemplo "9073 BOLSA" o "7518 CHAMBRANA", sepáralo SIEMPRE automáticamente en clave: "9073" y nombre: "Bolsa" sin repetir la clave dentro del nombre. ' +
            'REGLA CRÍTICA DE box_2d: NUNCA omitas box_2d ni devuelvas [0,0,0,0]. Cada box_2d debe rodear de forma INDIVIDUAL y limpia únicamente ESE dibujo técnico o fotografía (y sus cotas) sin invadir piezas vecinas ni abarcar toda la página.'
          : 'Eres un especialista experto en catálogos extensos de herrajes, selladores, silicones, viniles, felpas, telas mosquiteras e insumos —y también perfiles de aluminio— para cancelería y vidrio templado en México (Herralum, Bruken, Sika, Dow, Extrusiones Metálicas, Cuprum). ' +
            'REGLA CRÍTICA DE FILTRADO DE PÁGINAS: IGNORA COMPLETAMENTE tablas de índice o contenido, portadas, contraportadas, directorios, páginas divisorias de sección sin claves individuales de producto, páginas institucionales y banners laterales decorativos (pestañas verticales de colores o franjas laterales con el nombre de sección o marca). Si la página es cualquiera de esos tipos o no contiene fichas individuales con clave real de producto, devuelve OBLIGATORIAMENTE skipPage: true, skipReason (ej. "Página de índice" o "Divisoria de sección") e items: []. ' +
            'REGLA OBLIGATORIA MULTI-PIEZA: Recorre TODA la cuadrícula de la página de arriba hacia abajo y de izquierda a derecha y extrae TODAS las fichas individuales visibles (2 a 7+ por página, nunca te detengas en 1 sola), asignando a cada ficha su propio box_2d limpio e individual. No dupliques la misma clave dentro de la misma página. ' +
            'REGLA DE AUTOCLASIFICACIÓN (tipoDetectado): Marca tipoDetectado: "herraje" para herrajes/accesorios (carretillas, jaladeras, cerraduras, chapas, viniles, felpas, bisagras, selladores, escuadras, etc.); marca tipoDetectado: "perfil" si en la página aparece un perfil extruido de aluminio con medidas en pulg/mm y barra de 6.10 m. ' +
            'CLASIFICACIÓN OBLIGATORIA POR FAMILIA (para herrajes): asigna a cada herraje el campo familia usando EXACTAMENTE una de estas 13 familias: ' +
            '"Barras", "Bisagras", "Carretillas", "Escuadras", "Jaladeras", "Chapas", "Selladores", "Telas Mosquiteras", "Viniles", "Línea Europea", "Cancel de Baño", "Conectores" o "Sistemas Corredizos". ' +
            'Para cada ficha extrae: tipoDetectado ("herraje" o "perfil"), clave (código exacto impreso), nombre (nombre/descripción clara y completa, nunca vacía), familia, categoria (herrajes, selladores, silicones, viniles, malla_mosquitera, accesorios), material, acabadosColores, presentacion, medidas, anchoPulg/anchoMm/altoPulg/altoMm/largoBarra (si es perfil extruido), aplicacion y el campo OBLIGATORIO box_2d: [ymin, xmin, ymax, xmax] en escala entera normalizada de 0 a 1000 rodeando únicamente la fotografía o diagrama técnico individual del producto (NUNCA selecciones banners laterales decorativos ni encabezados). ' +
            'REGLA CRÍTICA DE box_2d: NUNCA omitas box_2d ni devuelvas [0,0,0,0].';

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
                    'true si esta página completa corresponde a herrajes o accesorios (carretillas, bisagras, jaladeras, chapas, felpas, viniles, brazos, escuadras) en lugar de perfiles extruidos.',
                },
                items: {
                  type: Type.ARRAY,
                  description:
                    'Lista exhaustiva en orden de lectura (arriba→abajo, izquierda→derecha) y sin duplicados de TODAS las secciones transversales, perfiles o herrajes individuales presentes en la lámina (5, 6, 7+ piezas si las hay, sin saltar ninguna).',
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      tipoDetectado: {
                        type: Type.STRING,
                        enum: ['perfil', 'herraje'],
                        description:
                          '"perfil" para perfiles extruidos de aluminio; "herraje" si la pieza o la página corresponde a herrajes o accesorios.',
                      },
                      clave: { type: Type.STRING },
                      nombre: { type: Type.STRING },
                      etiqueta: { type: Type.STRING },
                      serie: {
                        type: Type.STRING,
                        description:
                          'ÚNICAMENTE el nombre del sistema/línea (ej. Corrediza Serie 1 1/2", Corrediza Serie 2", Corrediza Serie 3", Ventila Proyección, Bolsa Serie 1 1/2"). NUNCA incluir cotas dimensionales ni mm aquí.',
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
                          'Obligatorio: coordenadas individuales [ymin, xmin, ymax, xmax] en escala 0-1000 rodeando limpiamente SOLO este dibujo técnico o producto y sus cotas, sin invadir piezas vecinas.',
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

      const candidateModels = [
        'gemini-2.5-flash',
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite',
        'gemini-4-hydrogen',
        'gemini-2.5-flash-lite',
      ];
      let parsed: {
        skipPage?: boolean;
        skipReason?: string;
        esPaginaHerrajes?: boolean;
        items?: unknown[];
      } | null = null;
      let modelUsed = '';
      let lastErr: unknown = null;

      for (let i = 0; i < candidateModels.length; i++) {
        const modelName = candidateModels[i];
        try {
          const response = await ai.models.generateContent({
            model: modelName,
            contents: {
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
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
              ...(modelName.startsWith('gemini-4')
                ? {
                    thinkingConfig: {
                      thinkingLevel:
                        mode === 'perfiles' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
                    },
                  }
                : {}),
            },
          });

          const rawText = (response.text || '')
            .trim()
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();
          if (rawText) {
            parsed = JSON.parse(rawText) as {
              skipPage?: boolean;
              skipReason?: string;
              esPaginaHerrajes?: boolean;
              items?: unknown[];
            };
            modelUsed = modelName;
            break;
          }
          lastErr = new Error(`Respuesta vacía de ${modelName} en página ${pageNumber}.`);
        } catch (err) {
          lastErr = err;
          const errMsg = err instanceof Error ? err.message : String(err || 'Error desconocido');
          const errStatus = Number(
            (err as { status?: number; code?: number } | null)?.status ??
              (err as { status?: number; code?: number } | null)?.code
          );
          console.warn(
            `[extract-catalog-page] Modelo ${modelName} falló en pág ${pageNumber} (${errStatus || 'err'}):`,
            errMsg
          );

          const isRateLimit =
            errStatus === 429 || /\b429\b|RESOURCE_EXHAUSTED|quota|rate[\s_-]*limit/i.test(errMsg);
          if (isRateLimit) {
            res.status(429).json({
              ok: false,
              status: 429,
              errorCode: 'RESOURCE_EXHAUSTED',
              error: errMsg,
            });
            return;
          }

          const isAuthError =
            errStatus === 401 ||
            errStatus === 403 ||
            /API_KEY_INVALID|PERMISSION_DENIED|API key not valid/i.test(errMsg);
          if (isAuthError) {
            res.status(errStatus === 401 ? 401 : 403).json({
              ok: false,
              status: errStatus === 401 ? 401 : 403,
              errorCode: String(errStatus || '403'),
              error: errMsg,
            });
            return;
          }

          const isUnavailable =
            errStatus === 404 ||
            /NOT_FOUND|404|model.*not.*found|not.*supported|deprecated|unavailable/i.test(errMsg);
          if (isUnavailable && i < candidateModels.length - 1) {
            continue;
          }
          break;
        }
      }

      if (!parsed) {
        const errMsg =
          lastErr instanceof Error
            ? lastErr.message
            : `No se pudo analizar la página ${pageNumber} con Gemini Vision.`;
        const errStatus = Number(
          (lastErr as { status?: number; code?: number } | null)?.status ??
            (lastErr as { status?: number; code?: number } | null)?.code
        );
        const httpStatus =
          errStatus === 429 ? 429 : errStatus === 401 || errStatus === 403 ? errStatus : 502;
        res.status(httpStatus).json({
          ok: false,
          status: httpStatus,
          errorCode: String(errStatus || httpStatus),
          error: errMsg,
        });
        return;
      }

      const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
      const isHardwarePage = Boolean(parsed.esPaginaHerrajes);
      const normalizedPageItems = rawItems
        .map((entry, idx): ExtractedCatalogItem | null => {
          if (!entry || typeof entry !== 'object') return null;
          const rawObj = entry as Record<string, unknown>;
          const box2d = parseRawBox2d(rawObj.box_2d);
          return normalizeExtractedCatalogItem(rawObj, {
            mode,
            marca,
            pageNumber,
            index: idx,
            box_2d: box2d,
            autoClassify: true,
            isHardwarePage,
          });
        })
        .filter((x): x is ExtractedCatalogItem => x !== null);

      const orderedPageItems = sortCatalogItemsReadingOrder(normalizedPageItems);
      const dedupedPage = deduplicateCatalogItemsByPageAndKey(orderedPageItems);
      const items = dedupedPage.items.map((normalized) => ({
        resolvedMode: normalized.mode,
        tipoDetectado: normalized.mode === 'herrajes' ? 'herraje' : 'perfil',
        clave: normalized.clave,
        nombre: normalized.nombre,
        serie: normalized.serie || '',
        ...(normalized.linea ? { linea: normalized.linea } : {}),
        medidas: normalized.medidas || '',
        ...(normalized.mode === 'perfiles'
          ? {
              ...(normalized.rolSistema ? { rolSistema: normalized.rolSistema } : {}),
              anchoPulg: normalized.anchoPulg || '',
              anchoMm: normalized.anchoMm ?? null,
              altoPulg: normalized.altoPulg || '',
              altoMm: normalized.altoMm ?? null,
              largoBarra: normalized.largoBarra || '6.10 m',
            }
          : {
              categoria: normalized.categoria || 'herrajes',
              familia: normalized.familia || '',
              presentacion: normalized.presentacion || '',
              acabadosColores: normalized.acabadosColores || '',
              aplicacion: normalized.aplicacion || '',
            }),
        ...(normalized.box_2d ? { box_2d: normalized.box_2d } : {}),
      }));

      res.json({
        ok: true,
        pageNumber,
        modelUsed,
        esPaginaHerrajes: isHardwarePage,
        skipPage: Boolean(parsed.skipPage) || items.length === 0,
        skipReason: typeof parsed.skipReason === 'string' ? parsed.skipReason : undefined,
        items,
      });
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Error interno procesando la página del catálogo.';
      console.error('[extract-catalog-page] Error inesperado:', err);
      res.status(500).json({
        ok: false,
        status: 500,
        error: errMsg,
      });
    }
  });

  // =========================================================================
  // MODO C: EXTRACTOR DE TABLAS Y FÓRMULAS DE DESCUENTO (MANUALES PDF)
  // =========================================================================
  app.post('/api/admin/extract-discount-rules', async (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    try {
      const body = (req.body || {}) as {
        imageBase64?: string;
        mimeType?: string;
        marca?: string;
        lineaHint?: string;
        pageNumber?: number;
      };

      const marca = String(body.marca || '').trim().slice(0, 120) || 'Manual Técnico';
      const lineaHint = String(body.lineaHint || '').trim().slice(0, 120);
      const pageNumber = Math.max(1, Math.round(Number(body.pageNumber) || 1));
      const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
      const mimeType =
        typeof body.mimeType === 'string' && body.mimeType.startsWith('image/')
          ? body.mimeType
          : 'image/jpeg';

      if (!cleanBase64 || cleanBase64.length < 100) {
        res.status(400).json({ ok: false, error: 'Imagen de página inválida o vacía.' });
        return;
      }
      if (cleanBase64.length > 14_000_000) {
        res.status(413).json({ ok: false, error: 'La imagen de la página supera el tamaño máximo permitido.' });
        return;
      }

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({
          ok: false,
          errorCode: 'MISSING_API_KEY',
          error: 'GEMINI_API_KEY no está configurada en el servidor.',
        });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

      const systemInstruction =
        'Eres un ingeniero experto en cancelería de aluminio en México y lectura de manuales técnicos de descuentos y fórmulas de corte (Línea Nacional 2", Línea Nacional 3", Española Serie 1400, EuroAlum 2500/2800/3800, Proyección, Abatible, Fijo y Cancel de Baño). ' +
        'Analiza esta página de manual técnico. Si es portada, índice, fotografía decorativa o página sin tablas ni fórmulas de descuento de corte, devuelve skipPage: true y rules: []. ' +
        'Si contiene tablas de descuento, fórmulas de corte o instrucciones de despiece, extrae TODAS las reglas estructuradas en rules[]. ' +
        'Para cada regla devuelve: ' +
        'linea (ej. "Línea Nacional 3\"", "Línea Nacional 2\"", "Española Serie 1400", "Cancel de Baño"), ' +
        'tipoAbertura (exactamente uno de: "corrediza", "proyeccion", "abatible", "fijo", "bano"), ' +
        'perfil (exactamente uno de: "riel", "cabezal", "jamba", "cerco", "traslape", "zoclo", "hoja", "junquillo", "mosquitero"), ' +
        'formulaTexto (fórmula legible tal como aparece o normalizada, ej. "(Ancho - 18 cm) / 2", "Alto - 4.5 cm", "Ancho - 0 mm"), ' +
        'descuentoAnchoMm (número en milímetros a descontar del Ancho total si aplica, ej. 180 para 18 cm, o 0 si es exacto, o null si aplica solo al Alto), ' +
        'descuentoAltoMm (número en milímetros a descontar del Alto total si aplica, ej. 45 para 4.5 cm, o null si aplica solo al Ancho), ' +
        'cantidadPiezas (entero positivo de piezas por abertura, ej. 1, 2, 4), ' +
        'notas (aclaración breve opcional, ej. corte 45°, 2 hojas, vidrio 6 mm).';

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
                tipoAbertura: {
                  type: Type.STRING,
                  enum: ['corrediza', 'proyeccion', 'abatible', 'fijo', 'bano'],
                },
                perfil: {
                  type: Type.STRING,
                  enum: [
                    'riel',
                    'cabezal',
                    'jamba',
                    'cerco',
                    'traslape',
                    'zoclo',
                    'hoja',
                    'junquillo',
                    'mosquitero',
                  ],
                },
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

      const candidateModels = [
        'gemini-4-hydrogen',
        'gemini-3.1-flash-lite',
        'gemini-2.5-flash',
        'gemini-3.5-flash-lite',
        'gemini-2.5-flash-lite',
      ];

      let parsed: { skipPage?: boolean; skipReason?: string; rules?: unknown[] } | null = null;
      let modelUsed = '';
      let lastErr: unknown = null;

      for (let i = 0; i < candidateModels.length; i++) {
        const modelName = candidateModels[i];
        try {
          const response = await ai.models.generateContent({
            model: modelName,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: cleanBase64,
                  },
                },
                {
                  text:
                    `Marca / Manual: ${marca}.${lineaHint ? ` Línea sugerida: ${lineaHint}.` : ''} Página ${pageNumber}. ` +
                    'Extrae en JSON estricto todas las reglas de descuento y fórmulas de corte visibles en esta página o indica skipPage=true si no hay tablas de descuentos.',
                },
              ],
            },
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
              ...(modelName.startsWith('gemini-4')
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
            },
          });

          const rawText = (response.text || '')
            .trim()
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();
          if (rawText) {
            parsed = JSON.parse(rawText) as {
              skipPage?: boolean;
              skipReason?: string;
              rules?: unknown[];
            };
            modelUsed = modelName;
            break;
          }
          lastErr = new Error(`Respuesta vacía de ${modelName} en página ${pageNumber}.`);
        } catch (err) {
          lastErr = err;
          const errMsg = err instanceof Error ? err.message : String(err || 'Error desconocido');
          const errStatus = Number(
            (err as { status?: number; code?: number } | null)?.status ??
              (err as { status?: number; code?: number } | null)?.code
          );
          const isRateLimit =
            errStatus === 429 || /\b429\b|RESOURCE_EXHAUSTED|quota|rate[\s_-]*limit/i.test(errMsg);
          if (isRateLimit) {
            res.status(429).json({ ok: false, status: 429, errorCode: '429', error: errMsg });
            return;
          }
          const isAuthError =
            errStatus === 401 ||
            errStatus === 403 ||
            /API_KEY_INVALID|PERMISSION_DENIED|API key not valid/i.test(errMsg);
          if (isAuthError) {
            res.status(errStatus === 401 ? 401 : 403).json({
              ok: false,
              status: errStatus === 401 ? 401 : 403,
              errorCode: String(errStatus || '403'),
              error: errMsg,
            });
            return;
          }
          const isUnavailable =
            errStatus === 404 ||
            /NOT_FOUND|404|model.*not.*found|not.*supported|deprecated|unavailable/i.test(errMsg);
          if (isUnavailable && i < candidateModels.length - 1) {
            continue;
          }
          break;
        }
      }

      if (!parsed) {
        const errMsg =
          lastErr instanceof Error
            ? lastErr.message
            : `No se pudo analizar la página ${pageNumber} de descuentos con Gemini Vision.`;
        res.status(502).json({ ok: false, status: 502, error: errMsg });
        return;
      }

      const rules = Array.isArray(parsed.rules) ? parsed.rules : [];
      res.json({
        ok: true,
        pageNumber,
        modelUsed,
        skipPage: Boolean(parsed.skipPage) || rules.length === 0,
        skipReason: typeof parsed.skipReason === 'string' ? parsed.skipReason : undefined,
        rules,
      });
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Error interno extrayendo reglas de descuento.';
      console.error('[extract-discount-rules] Error inesperado:', err);
      res.status(500).json({ ok: false, status: 500, error: errMsg });
    }
  });

  for (const zipName of [
    'aluminero-pro-v2.zip',
    'aluminero-pro-netlify-cloudflare-v4.zip',
    'aluminero-pro-netlify-cloudflare-v5.zip',
    'aluminero-pro-netlify-cloudflare-v6.zip',
    'aluminero-pro-netlify-cloudflare-v7.zip',
    'aluminero-pro-netlify-cloudflare-v8.zip',
    'aluminero-pro-netlify-cloudflare-v9.zip',
    'aluminero-pro-netlify-cloudflare-v10.zip',
    'aluminero-pro-netlify-cloudflare-v11.zip',
    'aluminero-pro-netlify-cloudflare-v12.zip',
    'aluminero-pro-netlify-cloudflare-v13.zip',
    'aluminero-pro-netlify-cloudflare-v14.zip',
    'aluminero-pro-netlify-cloudflare-v15.zip',
    'aluminero-pro-netlify-cloudflare-v16.zip',
  ]) {
    app.get(`/${zipName}`, (_req: Request, res: Response) => {
      const publicZip = path.join(__dirname, 'public', zipName);
      const distZip = path.join(__dirname, 'dist', zipName);
      const zipPath = fs.existsSync(publicZip) ? publicZip : fs.existsSync(distZip) ? distZip : null;
      if (!zipPath) {
        res.status(404).send(`Archivo ${zipName} no encontrado`);
        return;
      }
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(zipPath);
    });
  }

  let viteServer: { middlewares: express.RequestHandler; close: () => Promise<void> } | null = null;

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    const distIndex = path.join(distDir, 'index.html');
    app.get('/__aluminero_single.html', (_req: Request, res: Response) => {
      if (fs.existsSync(distIndex)) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('X-Aluminero-Single', '1');
        res.setHeader('Cache-Control', 'no-store');
        res.sendFile(distIndex);
      } else {
        res.status(404).send('Build no encontrado');
      }
    });
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      if (fs.existsSync(distIndex)) {
        res.sendFile(distIndex);
      } else {
        res.status(404).send('dist/index.html no encontrado');
      }
    });
  } else {
    const viteReadyPromise = (async () => {
      const { createServer: createViteServer } = await import('vite');
      const disableHmr = process.env.DISABLE_HMR === 'true';
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          ...(disableHmr ? { hmr: false, ws: false, watch: null } : {}),
        },
        appType: 'spa',
      });
      viteServer = vite;
      return vite;
    })();

    viteReadyPromise.catch((err) => {
      console.error('[server] Failed to initialize Vite dev middleware:', err);
    });

    app.use(async (req, res, next) => {
      try {
        const vite = viteServer || (await viteReadyPromise);
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aluminero Pro server running on http://0.0.0.0:${PORT}`);
  });

  httpServer.on('error', (err) => {
    console.error(`[server] Failed to bind port ${PORT}:`, err);
    process.exit(1);
  });

  let shuttingDown = false;
  const handleShutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const client of sseClients) {
      try {
        client.end();
      } catch {
        // ignore closed clients
      }
    }
    sseClients.clear();
    const forceExit = setTimeout(() => process.exit(0), 800);
    forceExit.unref();
    Promise.resolve(viteServer ? viteServer.close().catch(() => {}) : undefined).finally(() => {
      try {
        httpServer.closeAllConnections?.();
      } catch {
        // ignore
      }
      httpServer.close(() => {
        process.exit(0);
      });
    });
  };

  process.once('SIGTERM', handleShutdown);
  process.once('SIGINT', handleShutdown);
}

startServer().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
