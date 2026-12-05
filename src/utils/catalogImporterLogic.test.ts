import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCleanWhiteBgFilter,
  applyHighContrastLineFilter,
  applySoftTechnicalContrastFilter,
  buildCatalogDocId,
  buildCatalogMergePayload,
  CATALOG_CROP_EXPORT_QUALITY,
  CATALOG_CROP_MAX_WIDTH,
  CATALOG_CROP_PADDING_PX,
  CATALOG_MAX_CONSECUTIVE_FAILURES,
  CATALOG_PAGE_DELAY_MS,
  CATALOG_PDF_JPEG_QUALITY,
  CATALOG_PDF_RENDER_SCALE,
  CATALOG_RATE_LIMIT_RETRY_MS,
  computeCompressedCropDimensions,
  computeFileFingerprintFallback,
  computeImportMergeSummary,
  computeRetryDelayMs,
  computeSafePdfRenderScale,
  detectBlankPageFromRgba,
  evaluateConsecutiveFailureState,
  findDuplicateCatalogImport,
  getPdfWorkerCdnUrl,
  isFailedZeroPiecesHistoryRecord,
  isPermanentAuthOrConfigError,
  isRateLimitError,
  normalizeBox2dToPixels,
  normalizeHerrajeCategoria,
  parseRawBox2d,
  partitionCatalogImportHistory,
  type CatalogImportHistoryRecord,
  type ExtractedCatalogItem,
} from './catalogImporterLogic';

test('deterministic doc IDs and herraje category normalization', () => {
  assert.equal(buildCatalogDocId('Extrusiones Metálicas', '9073'), 'extrusiones-metalicas_9073');
  assert.equal(buildCatalogDocId('Herralum', '1045 / B'), 'herralum_1045-b');
  assert.equal(normalizeHerrajeCategoria('Silicón Acético'), 'silicones');
  assert.equal(normalizeHerrajeCategoria('Malla Mosquitera Fibra'), 'malla_mosquitera');
  assert.equal(normalizeHerrajeCategoria('Felpa / Vinil'), 'viniles');
});

test('merge classification counts Nuevos vs Actualizar and omits prices/margins in merge payload', () => {
  const existing = new Set<string>(['extrusiones-metalicas_9073']);
  const items: ExtractedCatalogItem[] = [
    {
      tempId: '1',
      docId: 'extrusiones-metalicas_9073',
      mode: 'perfiles',
      marca: 'Extrusiones Metálicas',
      clave: '9073',
      nombre: 'Cabezal Serie 3"',
      serie: '3"',
      anchoPulg: '3"',
      anchoMm: 76.2,
      altoPulg: '1 1/2"',
      altoMm: 38.1,
      sourcePage: 4,
    },
    {
      tempId: '2',
      docId: 'extrusiones-metalicas_9074',
      mode: 'perfiles',
      marca: 'Extrusiones Metálicas',
      clave: '9074',
      nombre: 'Jamba Lateral',
      serie: '3"',
      sourcePage: 4,
    },
  ];

  const summary = computeImportMergeSummary(items, existing);
  assert.equal(summary.total, 2);
  assert.equal(summary.actualizar, 1);
  assert.equal(summary.nuevos, 1);

  const payload = buildCatalogMergePayload(items[0], 1700000000000, 'catalogo_em.pdf');
  assert.equal(payload.docId, 'extrusiones-metalicas_9073');
  assert.equal('precio' in payload, false);
  assert.equal('margen' in payload, false);
  assert.equal('precioLista' in payload, false);
});

test('duplicate PDF detection via fingerprint or filename+size+pages ignores failed 0-piece imports', () => {
  const history: CatalogImportHistoryRecord[] = [
    {
      id: 'imp-failed-nacional',
      fileName: 'catalogo_nacional (1).pdf',
      fileSizeBytes: 8_400_000,
      totalPages: 51,
      fileFingerprint: 'sha256:failed51',
      marca: 'Nacional',
      mode: 'perfiles',
      piezasRegistradas: 0,
      nuevosCount: 0,
      actualizadosCount: 0,
      uploadedAt: 1700000001000,
    },
    {
      id: 'imp-1',
      fileName: 'Catalogo_Extrusiones_2026.pdf',
      fileSizeBytes: 5_242_880,
      totalPages: 51,
      fileFingerprint: 'sha256:abc123',
      marca: 'Extrusiones Metálicas',
      mode: 'perfiles',
      piezasRegistradas: 142,
      nuevosCount: 142,
      actualizadosCount: 0,
      uploadedAt: 1700000000000,
    },
  ];

  // Failed 0-piece attempt for catalogo_nacional (1).pdf must NOT trigger duplicate alert
  const failedDup = findDuplicateCatalogImport(
    history,
    'sha256:failed51',
    'catalogo_nacional (1).pdf',
    8_400_000,
    51
  );
  assert.equal(failedDup, null);

  // Partitioning flags failed 0-piece entries for automatic Firestore deletion
  const partitioned = partitionCatalogImportHistory(history);
  assert.equal(partitioned.failed.length, 1);
  assert.equal(partitioned.failed[0].fileName, 'catalogo_nacional (1).pdf');
  assert.equal(partitioned.valid.length, 1);
  assert.equal(partitioned.valid[0].id, 'imp-1');
  assert.equal(isFailedZeroPiecesHistoryRecord(history[0]), true);
  assert.equal(isFailedZeroPiecesHistoryRecord(history[1]), false);

  const dupByHash = findDuplicateCatalogImport(history, 'sha256:abc123', 'otro.pdf', 100, 1);
  assert.equal(dupByHash?.id, 'imp-1');

  const dupByMeta = findDuplicateCatalogImport(
    history,
    computeFileFingerprintFallback('Catalogo_Extrusiones_2026.pdf', 5_242_880, 51),
    'Catalogo_Extrusiones_2026.pdf',
    5_242_880,
    51
  );
  assert.equal(dupByMeta?.id, 'imp-1');

  const notDup = findDuplicateCatalogImport(history, 'sha256:zzz', 'Herralum_2026.pdf', 120000, 12);
  assert.equal(notDup, null);
});

test('PDF worker CDN URL, mobile render scale/JPEG quality, rate limit 429 delay, and 3-consecutive-failure abort', () => {
  assert.equal(CATALOG_PDF_RENDER_SCALE, 1.5);
  assert.equal(CATALOG_PDF_JPEG_QUALITY, 0.85);
  assert.equal(CATALOG_PAGE_DELAY_MS, 1500);
  assert.equal(CATALOG_RATE_LIMIT_RETRY_MS, 5000);
  assert.equal(CATALOG_MAX_CONSECUTIVE_FAILURES, 3);

  assert.equal(
    getPdfWorkerCdnUrl('6.5.438'),
    'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs'
  );
  assert.equal(computeSafePdfRenderScale(612, 792), 1.5);
  assert.equal(computeSafePdfRenderScale(4000, 3000), 0.6);

  const err429 = Object.assign(new Error('RESOURCE_EXHAUSTED: Quota exceeded'), { status: 429 });
  assert.equal(isRateLimitError(err429), true);
  assert.equal(computeRetryDelayMs(err429, 1), 5000);
  assert.equal(isPermanentAuthOrConfigError(new Error('API_KEY_INVALID')), true);
  assert.equal(isPermanentAuthOrConfigError(err429), false);

  const f1 = evaluateConsecutiveFailureState(0, false);
  assert.deepEqual(f1, { consecutiveFailures: 1, shouldAbort: false });
  const f2 = evaluateConsecutiveFailureState(f1.consecutiveFailures, false);
  assert.deepEqual(f2, { consecutiveFailures: 2, shouldAbort: false });
  const reset = evaluateConsecutiveFailureState(f2.consecutiveFailures, true);
  assert.deepEqual(reset, { consecutiveFailures: 0, shouldAbort: false });
  const f3 = evaluateConsecutiveFailureState(2, false);
  assert.deepEqual(f3, { consecutiveFailures: 3, shouldAbort: true });
});

test('blank page detection, box_2d cropping, and high-contrast / clean-white image filters', () => {
  const blank = new Uint8ClampedArray(400).fill(255);
  assert.equal(detectBlankPageFromRgba(blank, 1).isBlank, true);

  // Pixel 0: light-gray watermark (200,200,200) -> pure white (255)
  // Pixel 1: dark technical line (30,30,30) -> crisp dark ink (16)
  const sample = new Uint8ClampedArray([200, 200, 200, 255, 30, 30, 30, 255]);
  const lineFiltered = applyHighContrastLineFilter(sample, 165);
  assert.equal(lineFiltered[0], 255);
  assert.equal(lineFiltered[4], 16);

  // Pixel 0: near-white scan background (240,238,236) -> pure white (255)
  // Pixel 1: red silicone tube detail (200,40,40) -> preserved
  const productSample = new Uint8ClampedArray([240, 238, 236, 255, 200, 40, 40, 255]);
  const cleanBg = applyCleanWhiteBgFilter(productSample);
  assert.equal(cleanBg[0], 255);
  assert.equal(cleanBg[4], 200);
  assert.equal(cleanBg[5], 40);

  const crop = normalizeBox2dToPixels([100, 200, 500, 800], 1000, 1000, 0);
  assert.deepEqual(crop, { sx: 200, sy: 100, sw: 600, sh: 400 });
});

test('box_2d normalization auto-detects 0-1 and 0-1000 scales with 12px padding and edge clamping', () => {
  assert.equal(CATALOG_CROP_PADDING_PX, 12);
  assert.equal(CATALOG_CROP_MAX_WIDTH, 320);
  assert.equal(CATALOG_CROP_EXPORT_QUALITY, 0.82);

  // 0-1000 scale with default 12px padding
  const crop1000 = normalizeBox2dToPixels([100, 200, 500, 800], 1000, 1000);
  assert.deepEqual(crop1000, { sx: 188, sy: 88, sw: 624, sh: 424 });

  // 0-1 scale (previously rejected!) with default 12px padding
  const crop01 = normalizeBox2dToPixels([0.1, 0.2, 0.5, 0.8], 1000, 1000);
  assert.deepEqual(crop01, { sx: 188, sy: 88, sw: 624, sh: 424 });

  // Clamping at canvas edge
  const edgeCrop = normalizeBox2dToPixels([0, 0, 100, 100], 1000, 1000, 12);
  assert.deepEqual(edgeCrop, { sx: 0, sy: 0, sw: 112, sh: 112 });

  // parseRawBox2d handles string arrays and object forms
  assert.deepEqual(parseRawBox2d(['10', '20', '300', '400']), [10, 20, 300, 400]);
  assert.deepEqual(parseRawBox2d({ ymin: 0.1, xmin: 0.2, ymax: 0.6, xmax: 0.9 }), [
    0.1,
    0.2,
    0.6,
    0.9,
  ]);
  assert.equal(parseRawBox2d(undefined), undefined);

  // Compressed output caps width at 320px preserving aspect ratio
  assert.deepEqual(computeCompressedCropDimensions(640, 480, 320, 360), { outW: 320, outH: 240 });
  assert.deepEqual(computeCompressedCropDimensions(200, 150, 320, 360), { outW: 200, outH: 150 });
});

test('soft technical contrast filter preserves pure white bg, crisp dark ink, and midtone anti-aliased strokes', () => {
  // Pixel 0: paper background (232,232,232) -> #FFFFFF (255)
  // Pixel 1: fine anti-aliased cota stroke (130,130,130) -> preserved mid-dark gray (not erased!)
  // Pixel 2: black technical line (25,25,25) -> deep black ink (18)
  const sample = new Uint8ClampedArray([
    232, 232, 232, 255,
    130, 130, 130, 255,
    25, 25, 25, 255,
  ]);
  const out = applySoftTechnicalContrastFilter(sample, 224, 70);
  assert.equal(out[0], 255);
  assert.equal(out[1], 255);
  assert.equal(out[2], 255);
  assert.ok(out[4] > 16 && out[4] < 200, `expected preserved midtone stroke, got ${out[4]}`);
  assert.equal(out[8], 16);
});

test('smart merge updates existing pieces (9073, 9075) filling imagenDataUrl without duplicates or overwriting prices', () => {
  const existing = new Set<string>([
    buildCatalogDocId('Extrusiones Metálicas', '9073'),
    buildCatalogDocId('Extrusiones Metálicas', '9075'),
  ]);
  const items: ExtractedCatalogItem[] = [
    {
      tempId: 'r1',
      docId: buildCatalogDocId('Extrusiones Metálicas', '9073'),
      mode: 'perfiles',
      marca: 'Extrusiones Metálicas',
      clave: '9073',
      nombre: 'Cabezal Serie 3"',
      serie: '3"',
      imagenDataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
      sourcePage: 2,
    },
    {
      tempId: 'r2',
      docId: buildCatalogDocId('Extrusiones Metálicas', '9075'),
      mode: 'perfiles',
      marca: 'Extrusiones Metálicas',
      clave: '9075',
      nombre: 'Zoclo Serie 3"',
      serie: '3"',
      imagenDataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
      sourcePage: 2,
    },
  ];

  const summary = computeImportMergeSummary(items, existing);
  assert.equal(summary.total, 2);
  assert.equal(summary.actualizar, 2);
  assert.equal(summary.nuevos, 0);

  const p9073 = buildCatalogMergePayload(items[0], 1700000000000, 'catalogo_em.pdf');
  assert.equal(p9073.docId, 'extrusiones-metalicas_9073');
  assert.equal(p9073.imagenDataUrl, 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4');
  assert.equal('precio' in p9073, false);
});

