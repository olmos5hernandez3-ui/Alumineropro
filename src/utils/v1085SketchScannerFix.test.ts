import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeResizedDimensions,
  extractSketchTechnicalErrorMessage,
  formatSketchScanErrorMessage,
  isSketchCancelledError,
  isSketchTimeoutError,
  SKETCH_GEMINI_MODEL,
  SKETCH_GEMINI_MODELS,
  SKETCH_JPEG_QUALITY,
  SKETCH_MAX_DIMENSION_PX,
  SKETCH_SCAN_TIMEOUT_MS,
  SKETCH_THINKING_BUDGET,
  SketchCompressionError,
  SketchScanCancelledError,
  SketchScanTimeoutError,
  withAbortableTimeout,
} from './sketchScannerUtils';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';

const ROOT = process.cwd();

test('1. Sketch compression constants & dimension resizing strictly cap longest side at 768px and JPEG 0.65', () => {
  assert.equal(SKETCH_MAX_DIMENSION_PX, 768);
  assert.equal(SKETCH_JPEG_QUALITY, 0.65);
  assert.equal(SKETCH_SCAN_TIMEOUT_MS, 45_000);
  assert.equal(SKETCH_THINKING_BUDGET, 0);
  assert.equal(SKETCH_GEMINI_MODEL, 'gemini-2.5-flash');
  assert.equal(SKETCH_GEMINI_MODELS[0], 'gemini-2.5-flash');

  // Landscape mobile camera photo (4000x3000 -> 768x576)
  const landscape = computeResizedDimensions(4000, 3000);
  assert.equal(landscape.width, 768);
  assert.equal(landscape.height, 576);
  assert.equal(landscape.scaled, true);
  assert.ok(Math.max(landscape.width, landscape.height) <= 768);

  // Portrait mobile camera photo (3000x4000 -> 576x768)
  const portrait = computeResizedDimensions(3000, 4000);
  assert.equal(portrait.width, 576);
  assert.equal(portrait.height, 768);
  assert.equal(portrait.scaled, true);
  assert.ok(Math.max(portrait.width, portrait.height) <= 768);

  // Square image > 768
  const square = computeResizedDimensions(2048, 2048);
  assert.equal(square.width, 768);
  assert.equal(square.height, 768);
  assert.equal(square.scaled, true);

  // Small image is never upscaled
  const small = computeResizedDimensions(640, 480);
  assert.equal(small.width, 640);
  assert.equal(small.height, 480);
  assert.equal(small.scaled, false);

  // Invalid dimensions throw SketchCompressionError
  assert.throws(() => computeResizedDimensions(0, 100), SketchCompressionError);
  assert.throws(() => computeResizedDimensions(-50, 100), SketchCompressionError);
  assert.throws(() => computeResizedDimensions(Number.NaN, 100), SketchCompressionError);
});

test('2. withAbortableTimeout resolves fast tasks and aborts slow tasks immediately on timeout', async () => {
  // Fast task succeeds
  let receivedSignal: AbortSignal | null = null;
  const okVal = await withAbortableTimeout(
    async (signal) => {
      receivedSignal = signal;
      return 'ok-sketch';
    },
    { timeoutMs: 250 }
  );
  assert.equal(okVal, 'ok-sketch');
  assert.ok(receivedSignal);
  assert.equal((receivedSignal as AbortSignal).aborted, false);

  // Hanging task rejects strictly at timeout and aborts AbortSignal
  let slowSignal: AbortSignal | null = null;
  const start = Date.now();
  await assert.rejects(
    () =>
      withAbortableTimeout(
        (signal) => {
          slowSignal = signal;
          return new Promise(() => {
            // intentionally never resolves
          });
        },
        { timeoutMs: 60 }
      ),
    (err: unknown) => {
      assert.ok(err instanceof SketchScanTimeoutError);
      assert.equal(isSketchTimeoutError(err), true);
      return true;
    }
  );
  const elapsed = Date.now() - start;
  assert.ok(elapsed < 500, `Expected quick timeout rejection, got ${elapsed}ms`);
  assert.ok(slowSignal);
  assert.equal((slowSignal as AbortSignal).aborted, true);

  // External cancellation aborts immediately
  const external = new AbortController();
  setTimeout(() => external.abort(new SketchScanCancelledError()), 20);
  await assert.rejects(
    () =>
      withAbortableTimeout(
        () => new Promise(() => {}),
        { timeoutMs: 5000, externalSignal: external.signal }
      ),
    (err: unknown) => {
      assert.equal(isSketchCancelledError(err), true);
      return true;
    }
  );
});

test('3. formatSketchScanErrorMessage returns 45s timeout notice and exact technicalDetail for API/network/quota errors', () => {
  const timeoutFmt = formatSketchScanErrorMessage(new SketchScanTimeoutError(45_000));
  assert.equal(timeoutFmt.isTimeout, true);
  assert.match(timeoutFmt.message, /45 segundos/i);
  assert.match(timeoutFmt.message, /Reintentar/i);
  assert.match(timeoutFmt.technicalDetail, /45 segundos/i);

  const compFmt = formatSketchScanErrorMessage(new SketchCompressionError('Canvas failed'));
  assert.equal(compFmt.isCompression, true);
  assert.equal(compFmt.technicalDetail, 'Canvas failed');

  const netFmt = formatSketchScanErrorMessage(new TypeError('Failed to fetch'));
  assert.equal(netFmt.isNetwork, true);
  assert.match(netFmt.message, /red|conexi[oó]n/i);
  assert.equal(netFmt.technicalDetail, 'Failed to fetch');

  const quotaErr = Object.assign(
    new Error('Se alcanzó el límite temporal de solicitudes de la IA (cuota 429).'),
    { detail: '429 RESOURCE_EXHAUSTED: Quota exceeded for gemini-2.5-flash' }
  );
  const quotaFmt = formatSketchScanErrorMessage(quotaErr);
  assert.equal(
    quotaFmt.technicalDetail,
    '429 RESOURCE_EXHAUSTED: Quota exceeded for gemini-2.5-flash'
  );
  assert.equal(
    extractSketchTechnicalErrorMessage(quotaErr),
    '429 RESOURCE_EXHAUSTED: Quota exceeded for gemini-2.5-flash'
  );

  const keyErr = new Error('API_KEY_INVALID: API key not valid');
  const keyFmt = formatSketchScanErrorMessage(keyErr);
  assert.equal(keyFmt.technicalDetail, 'API_KEY_INVALID: API key not valid');

  const cancelFmt = formatSketchScanErrorMessage(new SketchScanCancelledError());
  assert.equal(cancelFmt.isCancelled, true);
  assert.equal(cancelFmt.technicalDetail, '');
  assert.match(cancelFmt.message, /cancelado/i);
});

test('4. LevantamientoRapido, geminiClient, and server wire 768px/0.65 compression, thinkingBudget: 0, 45s timeout, error detail line, finally reset, e.target.value clear, and Reintentar button', () => {
  const levSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/LevantamientoRapido.tsx'),
    'utf-8'
  );
  assert.ok(levSrc.includes('SKETCH_MAX_DIMENSION_PX'));
  assert.ok(levSrc.includes('SKETCH_JPEG_QUALITY'));
  assert.ok(levSrc.includes('SKETCH_SCAN_TIMEOUT_MS'));
  assert.ok(levSrc.includes('withAbortableTimeout('));
  assert.ok(levSrc.includes('setSketchScanning(false);'));
  assert.ok(levSrc.includes("e.target.value = '';"));
  assert.ok(levSrc.includes('id="btn-sketch-retry"'));
  assert.ok(levSrc.includes('id="sketch-scan-error-detail"'));
  assert.ok(levSrc.includes('Reintentar'));
  assert.ok(levSrc.includes('id="btn-sketch-cancel-scan"'));
  assert.ok(levSrc.includes('máx. 45 seg'));

  const geminiSrc = fs.readFileSync(
    path.join(ROOT, 'src/utils/geminiClient.ts'),
    'utf-8'
  );
  assert.ok(geminiSrc.includes('SKETCH_GEMINI_MODELS'));
  assert.ok(geminiSrc.includes('SKETCH_THINKING_BUDGET'));
  assert.ok(geminiSrc.includes('thinkingBudget'));
  assert.ok(geminiSrc.includes('config.thinkingConfig = { thinkingBudget: request.thinkingBudget }'));
  assert.ok(geminiSrc.includes("responseMimeType: 'application/json'"));
  assert.ok(geminiSrc.includes('withAbortableTimeout('));
  assert.ok(geminiSrc.includes('abortSignal: signal'));

  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf-8');
  assert.ok(serverSrc.includes('SKETCH_GEMINI_MODELS'));
  assert.ok(serverSrc.includes('SKETCH_THINKING_BUDGET'));
  assert.ok(serverSrc.includes('thinkingConfig: { thinkingBudget: SKETCH_THINKING_BUDGET }'));
  assert.ok(serverSrc.includes("responseMimeType: 'application/json'"));
  assert.ok(serverSrc.includes('withAbortableTimeout('));
  assert.ok(serverSrc.includes('abortSignal: signal'));
  assert.ok(serverSrc.includes('const errCode = isSketchTimeoutError(err)'));
});

test('5. Cache and app version set to v1.0.85 in sw.js, index.html, appVersion.ts, manifest.json, package.json, and vite.config.ts', () => {
  assert.equal(APP_VERSION, '1.0.85');
  assert.equal(APP_VERSION_LABEL, 'v1.0.85');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf-8');
  assert.ok(sw.includes("const APP_VERSION = '1.0.85';"));

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
  assert.ok(html.includes('content="v1.0.85"'));
  assert.ok(html.includes('aluminero-pro-v1.0.85'));
  assert.ok(html.includes('/sw.js?v=1.0.85'));

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf-8'));
  assert.equal(manifest.version, '1.0.85');

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
  assert.equal(pkg.version, '1.0.85');

  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf-8');
  assert.ok(viteCfg.includes("return '1.0.85';"));
});
