export const SKETCH_MAX_DIMENSION_PX = 768;
export const SKETCH_JPEG_QUALITY = 0.65;
export const SKETCH_SCAN_TIMEOUT_MS = 45_000;
export const SKETCH_COMPRESSION_TIMEOUT_MS = 10_000;
export const SKETCH_THINKING_BUDGET = 0;

export const SKETCH_GEMINI_MODEL = 'gemini-2.5-flash';

export const SKETCH_GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
] as const;

export const SKETCH_TIMEOUT_USER_MESSAGE =
  'El análisis del croquis tardó más de 45 segundos o la conexión está inestable. Revisa tu señal y presiona Reintentar.';

export const SKETCH_COMPRESSION_USER_MESSAGE =
  'No se pudo comprimir o procesar la foto del croquis en tu dispositivo. Intenta tomar la foto de nuevo o elegir otra imagen.';

export const SKETCH_NETWORK_USER_MESSAGE =
  'Error de red al conectar con el escáner de croquis IA. Verifica tu conexión a internet y presiona Reintentar.';

export class SketchCompressionError extends Error {
  readonly code = 'SKETCH_COMPRESSION_ERROR';
  constructor(message = SKETCH_COMPRESSION_USER_MESSAGE) {
    super(message);
    this.name = 'SketchCompressionError';
  }
}

export class SketchScanTimeoutError extends Error {
  readonly code = 'SKETCH_SCAN_TIMEOUT';
  readonly timeoutMs: number;
  constructor(
    timeoutMs = SKETCH_SCAN_TIMEOUT_MS,
    message = SKETCH_TIMEOUT_USER_MESSAGE
  ) {
    super(message);
    this.name = 'SketchScanTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

export class SketchScanCancelledError extends Error {
  readonly code = 'SKETCH_SCAN_CANCELLED';
  constructor(message = 'Escaneo cancelado por el usuario.') {
    super(message);
    this.name = 'SketchScanCancelledError';
  }
}

/**
 * Calcula las nuevas dimensiones de una imagen asegurando que su lado mayor
 * nunca supere `maxDimension` (por defecto 768px) y sin agrandar imágenes pequeñas.
 */
export function computeResizedDimensions(
  width: number,
  height: number,
  maxDimension = SKETCH_MAX_DIMENSION_PX
): { width: number; height: number; scaled: boolean } {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new SketchCompressionError(
      'Las dimensiones de la imagen seleccionada no son válidas.'
    );
  }
  const safeMax = Math.max(1, Math.round(maxDimension || SKETCH_MAX_DIMENSION_PX));
  const longestSide = Math.max(width, height);
  if (longestSide <= safeMax) {
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
      scaled: false,
    };
  }
  const scale = safeMax / longestSide;
  const targetW = Math.min(safeMax, Math.max(1, Math.round(width * scale)));
  const targetH = Math.min(safeMax, Math.max(1, Math.round(height * scale)));
  return {
    width: targetW,
    height: targetH,
    scaled: true,
  };
}

/**
 * Ejecuta una operación asíncrona con tiempo límite estricto combinando
 * AbortController y Promise.race, liberando temporizadores y listeners en finally.
 */
export async function withAbortableTimeout<T>(
  task: (signal: AbortSignal) => Promise<T>,
  options: {
    timeoutMs?: number;
    timeoutMessage?: string;
    externalSignal?: AbortSignal;
  } = {}
): Promise<T> {
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : SKETCH_SCAN_TIMEOUT_MS;
  const timeoutMessage = options.timeoutMessage || SKETCH_TIMEOUT_USER_MESSAGE;

  const controller = new AbortController();
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let onExternalAbort: (() => void) | null = null;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    if (options.externalSignal?.aborted) {
      const reason = options.externalSignal.reason;
      const err =
        reason instanceof Error ? reason : new SketchScanCancelledError();
      controller.abort(err);
      reject(err);
      return;
    }

    if (options.externalSignal) {
      onExternalAbort = () => {
        const reason = options.externalSignal?.reason;
        const err =
          reason instanceof Error ? reason : new SketchScanCancelledError();
        controller.abort(err);
        reject(err);
      };
      options.externalSignal.addEventListener('abort', onExternalAbort, {
        once: true,
      });
    }

    timerId = setTimeout(() => {
      const timeoutErr = new SketchScanTimeoutError(timeoutMs, timeoutMessage);
      controller.abort(timeoutErr);
      reject(timeoutErr);
    }, timeoutMs);
  });

  try {
    const taskPromise = Promise.resolve().then(() => task(controller.signal));
    // Evitar UnhandledPromiseRejection si la tarea rechaza después de que venza el timeout
    taskPromise.catch(() => {});
    return await Promise.race([taskPromise, timeoutPromise]);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
    if (options.externalSignal && onExternalAbort) {
      options.externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export function isSketchTimeoutError(err: unknown): boolean {
  if (err instanceof SketchScanTimeoutError) return true;
  if (!err || typeof err !== 'object') return false;
  const rec = err as { name?: string; code?: string; message?: string };
  if (rec.code === 'SKETCH_SCAN_TIMEOUT' || rec.code === 'TIMEOUT') return true;
  if (rec.name === 'TimeoutError' || rec.name === 'SketchScanTimeoutError') {
    return true;
  }
  const msg = String(rec.message || '');
  return /tiempo l[ií]mite|timed out|timeout|ETIMEDOUT|tard[oó] m[aá]s de|tard[oó] demasiado/i.test(
    msg
  );
}

export function isSketchCancelledError(err: unknown): boolean {
  if (err instanceof SketchScanCancelledError) return true;
  if (!err || typeof err !== 'object') return false;
  const rec = err as { name?: string; code?: string };
  return rec.code === 'SKETCH_SCAN_CANCELLED';
}

export function extractSketchTechnicalErrorMessage(err: unknown): string {
  if (err && typeof err === 'object') {
    const rec = err as {
      detail?: unknown;
      message?: unknown;
      code?: unknown;
      status?: unknown;
      name?: unknown;
    };
    const detailStr = typeof rec.detail === 'string' ? rec.detail.trim() : '';
    if (detailStr) return detailStr;
    const msgStr = typeof rec.message === 'string' ? rec.message.trim() : '';
    if (msgStr) return msgStr;
    const parts = [rec.name, rec.code, rec.status]
      .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
      .map((v) => String(v).trim());
    if (parts.length > 0) return parts.join(' ');
  }
  if (typeof err === 'string' && err.trim()) {
    return err.trim();
  }
  return '';
}

export function formatSketchScanErrorMessage(err: unknown): {
  message: string;
  technicalDetail: string;
  isTimeout: boolean;
  isCompression: boolean;
  isNetwork: boolean;
  isCancelled: boolean;
} {
  const technicalDetail = extractSketchTechnicalErrorMessage(err);

  if (isSketchCancelledError(err)) {
    return {
      message: 'Escaneo cancelado. Puedes tomar o subir otra foto cuando gustes.',
      technicalDetail: '',
      isTimeout: false,
      isCompression: false,
      isNetwork: false,
      isCancelled: true,
    };
  }

  if (err instanceof SketchCompressionError) {
    return {
      message: err.message || SKETCH_COMPRESSION_USER_MESSAGE,
      technicalDetail,
      isTimeout: false,
      isCompression: true,
      isNetwork: false,
      isCancelled: false,
    };
  }

  if (isSketchTimeoutError(err)) {
    return {
      message:
        err instanceof SketchScanTimeoutError && err.message
          ? err.message
          : SKETCH_TIMEOUT_USER_MESSAGE,
      technicalDetail: technicalDetail || 'TIMEOUT',
      isTimeout: true,
      isCompression: false,
      isNetwork: false,
      isCancelled: false,
    };
  }

  const rawMsg =
    err instanceof Error && err.message
      ? err.message.trim()
      : typeof err === 'string' && err.trim()
        ? err.trim()
        : '';

  const errName =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';

  if (errName === 'AbortError') {
    return {
      message: SKETCH_TIMEOUT_USER_MESSAGE,
      technicalDetail: technicalDetail || 'AbortError',
      isTimeout: true,
      isCompression: false,
      isNetwork: false,
      isCancelled: false,
    };
  }

  if (
    err instanceof TypeError ||
    /failed to fetch|networkerror|load failed|fetch failed|enotfound|econnreset|err_internet_disconnected|offline/i.test(
      rawMsg
    )
  ) {
    return {
      message: SKETCH_NETWORK_USER_MESSAGE,
      technicalDetail: technicalDetail || rawMsg || 'NetworkError',
      isTimeout: false,
      isCompression: false,
      isNetwork: true,
      isCancelled: false,
    };
  }

  return {
    message:
      rawMsg ||
      'No se pudo analizar el croquis con IA. Verifica tu conexión y presiona Reintentar.',
    technicalDetail,
    isTimeout: false,
    isCompression: false,
    isNetwork: false,
    isCancelled: false,
  };
}
