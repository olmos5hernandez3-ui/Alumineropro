import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateProcessedPagesForFile,
  applyCleanWhiteBgFilter,
  applyHighContrastLineFilter,
  applySoftTechnicalContrastFilter,
  buildCatalogDocId,
  buildCatalogHistoryDocId,
  buildCatalogMergePayload,
  buildPagesToProcessPlan,
  CATALOG_AUTOSAVE_PAGE_INTERVAL,
  CATALOG_CROP_EXPORT_QUALITY,
  CATALOG_CROP_MAX_WIDTH,
  CATALOG_CROP_PADDING_PX,
  CATALOG_DAILY_QUOTA_LIMIT,
  CATALOG_DAILY_QUOTA_RESET_MS,
  CATALOG_DAILY_SCAN_LIMIT,
  CATALOG_DAILY_VOLUME_PAUSE_PCT,
  CATALOG_DAILY_VOLUME_WARN_PCT,
  CATALOG_MAX_CONSECUTIVE_FAILURES,
  CATALOG_PAGE_DELAY_MS,
  CATALOG_PDF_JPEG_QUALITY,
  CATALOG_PDF_RENDER_SCALE,
  CATALOG_RATE_LIMIT_RETRY_MS,
  classifyCatalogExtractedItemMode,
  compressPagesToRanges,
  computeCompressedCropDimensions,
  computeFileFingerprintFallback,
  computeImportMergeSummary,
  computeMissingPageRanges,
  computeRangeProgressPct,
  computeRetryDelayMs,
  computeSafePdfRenderScale,
  createEmptyDailyCatalogQuota,
  deduplicateCatalogItemsByPageAndKey,
  detectBlankPageFromRgba,
  detectPerfilRolSistema,
  evaluateConsecutiveFailureState,
  evaluateDailyCatalogQuotaStatus,
  expandPageRangesToSet,
  extractDimensionalCalloutsFromText,
  findDuplicateCatalogImport,
  formatProcessedPageRangesLabel,
  formatQuotaExhaustedMessage,
  formatSistemaRolVinculo,
  getPdfWorkerCdnUrl,
  groupPerfilesBySerieAndRol,
  HERRAJE_FAMILIAS,
  inferHerrajeCategoriaFromFamilia,
  isDecorativeSideBannerBox2d,
  isDefiniteHardwareAccessoryItem,
  isExtrusionCatalogBrand,
  isFailedZeroPiecesHistoryRecord,
  isLikelyIndexOrNoiseCatalogItem,
  isPermanentAuthOrConfigError,
  isRateLimitError,
  mergeProcessedPageRanges,
  normalizeBox2dToPixels,
  normalizeDailyCatalogQuotaState,
  normalizeExtractedCatalogItem,
  normalizeHerrajeCategoria,
  normalizeHerrajeFamilia,
  normalizeProfileMedidasString,
  parseRawBox2d,
  partitionCatalogImportHistory,
  partitionCatalogItemsByMode,
  PERFIL_ROLES_SISTEMA,
  PROFILE_MEDIDAS_FALLBACK,
  recordDailyCatalogScan,
  resolveCatalogPageRange,
  sanitizeProfileSerieSystemName,
  shouldTriggerCatalogAutosave,
  sortCatalogItemsReadingOrder,
  suggestNextPendingPage,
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

  // A record with tracked processedPageRanges is preserved even if cover/index yielded 0 pieces
  assert.equal(
    isFailedZeroPiecesHistoryRecord({
      piezasRegistradas: 0,
      processedPageRanges: ['1-15'],
      processedPagesCount: 15,
    }),
    false
  );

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
  assert.equal(CATALOG_AUTOSAVE_PAGE_INTERVAL, 15);
  assert.equal(CATALOG_DAILY_QUOTA_LIMIT, 500);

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

  const sample = new Uint8ClampedArray([200, 200, 200, 255, 30, 30, 30, 255]);
  const lineFiltered = applyHighContrastLineFilter(sample, 165);
  assert.equal(lineFiltered[0], 255);
  assert.equal(lineFiltered[4], 16);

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

  const crop1000 = normalizeBox2dToPixels([100, 200, 500, 800], 1000, 1000);
  assert.deepEqual(crop1000, { sx: 188, sy: 88, sw: 624, sh: 424 });

  const crop01 = normalizeBox2dToPixels([0.1, 0.2, 0.5, 0.8], 1000, 1000);
  assert.deepEqual(crop01, { sx: 188, sy: 88, sw: 624, sh: 424 });

  const edgeCrop = normalizeBox2dToPixels([0, 0, 100, 100], 1000, 1000, 12);
  assert.deepEqual(edgeCrop, { sx: 0, sy: 0, sw: 112, sh: 112 });

  assert.deepEqual(parseRawBox2d(['10', '20', '300', '400']), [10, 20, 300, 400]);
  assert.deepEqual(parseRawBox2d({ ymin: 0.1, xmin: 0.2, ymax: 0.6, xmax: 0.9 }), [
    0.1,
    0.2,
    0.6,
    0.9,
  ]);
  assert.equal(parseRawBox2d(undefined), undefined);

  assert.deepEqual(computeCompressedCropDimensions(640, 480, 320, 360), { outW: 320, outH: 240 });
  assert.deepEqual(computeCompressedCropDimensions(200, 150, 320, 360), { outW: 200, outH: 150 });
});

test('soft technical contrast filter preserves pure white bg, crisp dark ink, and midtone anti-aliased strokes', () => {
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

test('Gemini Vision field variant normalization maps codigo/code/id, name/descripcion/titulo, linea/categoria, and medidas', async () => {
  const {
    formatCatalogMedidas,
    formatCatalogProfileName,
    normalizeExtractedCatalogItem,
    parseMedidasToDimensions,
    splitProfileCodeAndName,
  } = await import('./catalogImporterLogic');

  assert.equal(formatCatalogProfileName('BOLSA'), 'Bolsa');
  assert.equal(formatCatalogProfileName('TAPA BOLSA'), 'Tapa Bolsa');
  assert.equal(formatCatalogProfileName('ESCALONADO'), 'Escalonado');
  assert.equal(formatCatalogProfileName('JUNQUILLO'), 'Junquillo');
  assert.equal(formatCatalogProfileName('RIEL SUPERIOR DE 3"'), 'Riel Superior de 3"');
  assert.equal(formatCatalogProfileName('Cabezal Serie 3"'), 'Cabezal Serie 3"');

  assert.deepEqual(splitProfileCodeAndName('9073 BOLSA'), { clave: '9073', nombre: 'Bolsa' });
  assert.deepEqual(splitProfileCodeAndName('9075 TAPA BOLSA'), {
    clave: '9075',
    nombre: 'Tapa Bolsa',
  });
  assert.deepEqual(splitProfileCodeAndName('EM-9076 - ESCALONADO'), {
    clave: 'EM-9076',
    nombre: 'Escalonado',
  });
  assert.equal(splitProfileCodeAndName('3" BOLSA'), null);

  const fromVariants = normalizeExtractedCatalogItem(
    {
      codigo: '9075',
      descripcion: 'TAPA BOLSA',
      linea: '3"',
      anchoPulg: '3',
      anchoMm: 76.2,
      altoPulg: '1 1/2',
      altoMm: 38.1,
    },
    { mode: 'perfiles', marca: 'Extrusiones Metálicas', pageNumber: 3, index: 0 }
  );
  assert.ok(fromVariants);
  assert.equal(fromVariants.clave, '9075');
  assert.equal(fromVariants.nombre, 'Tapa Bolsa');
  assert.equal(fromVariants.serie, '3"');
  assert.equal(fromVariants.medidas, '3" [76.2 mm] x 1 1/2" [38.1 mm]');

  const fromBottomLabel = normalizeExtractedCatalogItem(
    {
      clave: '9073',
      nombre: '',
      etiqueta: '9073 BOLSA',
      categoria: 'Serie 3"',
      anchoPulg: '1 3/4"',
      anchoMm: 44.5,
      altoPulg: '1"',
      altoMm: 25.4,
    },
    { mode: 'perfiles', marca: 'Extrusiones Metálicas', pageNumber: 2, index: 1 }
  );
  assert.ok(fromBottomLabel);
  assert.equal(fromBottomLabel.clave, '9073');
  assert.equal(fromBottomLabel.nombre, 'Bolsa');
  assert.equal(fromBottomLabel.serie, 'Serie 3"');
  assert.equal(fromBottomLabel.medidas, '1 3/4" [44.5 mm] x 1" [25.4 mm]');

  const fromCombinedClave = normalizeExtractedCatalogItem(
    {
      code: '9073 BOLSA',
      name: '',
      medidas: '3" [76.2 mm] x 1 1/4" [31.8 mm]',
    },
    { mode: 'perfiles', marca: 'Indalum', pageNumber: 5, index: 0 }
  );
  assert.ok(fromCombinedClave);
  assert.equal(fromCombinedClave.clave, '9073');
  assert.equal(fromCombinedClave.nombre, 'Bolsa');
  assert.equal(fromCombinedClave.anchoPulg, '3"');
  assert.equal(fromCombinedClave.anchoMm, 76.2);
  assert.equal(fromCombinedClave.altoPulg, '1 1/4"');
  assert.equal(fromCombinedClave.altoMm, 31.8);

  const fromIdAndTitulo = normalizeExtractedCatalogItem(
    {
      id: '9080',
      titulo: '9080 JUNQUILLO',
      serie: '2"',
    },
    { mode: 'perfiles', marca: 'Cuprum', pageNumber: 6, index: 2 }
  );
  assert.ok(fromIdAndTitulo);
  assert.equal(fromIdAndTitulo.clave, '9080');
  assert.equal(fromIdAndTitulo.nombre, 'Junquillo');

  const edited = { ...fromBottomLabel, medidas: '2 1/2" [63.5 mm] x 1" [25.4 mm]' };
  const parsed = parseMedidasToDimensions(edited.medidas);
  assert.deepEqual(parsed, {
    anchoPulg: '2 1/2"',
    anchoMm: 63.5,
    altoPulg: '1"',
    altoMm: 25.4,
  });
  const payload = buildCatalogMergePayload(edited, 1700000000000, 'catalogo.pdf');
  assert.equal('medidas' in payload, false);
  assert.equal(payload.anchoPulg, '2 1/2"');
  assert.equal(payload.anchoMm, 63.5);
  assert.equal(payload.altoPulg, '1"');
  assert.equal(payload.altoMm, 25.4);

  assert.equal(
    formatCatalogMedidas({ anchoPulg: '3"', anchoMm: 76.2, altoPulg: '1 1/2"', altoMm: 38.1 }),
    '3" [76.2 mm] x 1 1/2" [38.1 mm]'
  );
});

test('page range resolution and progress calculation for 300+ page catalogs (e.g. Herralum 316 páginas)', () => {
  assert.deepEqual(resolveCatalogPageRange(316, '', ''), {
    startPage: 1,
    endPage: 316,
    pageCount: 316,
    isCustomRange: false,
  });

  assert.deepEqual(resolveCatalogPageRange(316, '40', '98'), {
    startPage: 40,
    endPage: 98,
    pageCount: 59,
    isCustomRange: true,
  });

  assert.deepEqual(resolveCatalogPageRange(316, 40, ''), {
    startPage: 40,
    endPage: 316,
    pageCount: 277,
    isCustomRange: true,
  });

  assert.deepEqual(resolveCatalogPageRange(316, 450, 120), {
    startPage: 120,
    endPage: 316,
    pageCount: 197,
    isCustomRange: true,
  });

  assert.equal(computeRangeProgressPct(39, 40, 98), 0);
  assert.equal(computeRangeProgressPct(40, 40, 98), 2);
  assert.equal(computeRangeProgressPct(69, 40, 98), 51);
  assert.equal(computeRangeProgressPct(98, 40, 98), 100);
});

test('Mode B classifies all 13 exact Herralum hardware families, filters index/divider/side-banner noise, and merges familia cleanly', () => {
  assert.deepEqual([...HERRAJE_FAMILIAS], [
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
  ]);

  // Every canonical family round-trips cleanly
  for (const fam of HERRAJE_FAMILIAS) {
    assert.equal(normalizeHerrajeFamilia(fam), fam);
  }

  // Legacy aliases normalize to canonical 13 families
  assert.equal(normalizeHerrajeFamilia('Bisagras y Pivotes'), 'Bisagras');
  assert.equal(normalizeHerrajeFamilia('Chapas y Seguros'), 'Chapas');
  assert.equal(normalizeHerrajeFamilia('Selladores y Silicones'), 'Selladores');
  assert.equal(normalizeHerrajeFamilia('Viniles y Empaques'), 'Viniles');
  assert.equal(normalizeHerrajeFamilia('Conectores y Clipos'), 'Conectores');

  // Keyword classification & Firestore categoria mapping
  assert.equal(normalizeHerrajeFamilia('', 'Bisagra hidráulica de piso'), 'Bisagras');
  assert.equal(normalizeHerrajeFamilia('', 'Carretilla doble balero tandem'), 'Carretillas');
  assert.equal(normalizeHerrajeFamilia('', 'Silicón estructural neutro'), 'Selladores');
  assert.equal(inferHerrajeCategoriaFromFamilia('Selladores', 'Silicón neutro'), 'silicones');
  assert.equal(inferHerrajeCategoriaFromFamilia('Selladores', 'Sellador poliuretano'), 'selladores');
  assert.equal(inferHerrajeCategoriaFromFamilia('Telas Mosquiteras', ''), 'malla_mosquitera');
  assert.equal(inferHerrajeCategoriaFromFamilia('Viniles', ''), 'viniles');

  // Index / TOC / divider / dotted-line / missing-clave / decorative side banner rows are ignored
  assert.equal(
    isLikelyIndexOrNoiseCatalogItem({ clave: 'Pág. 40', nombre: 'Bisagras' }, 'herrajes'),
    true
  );
  assert.equal(
    isLikelyIndexOrNoiseCatalogItem({ clave: '', nombre: 'Índice General' }, 'herrajes'),
    true
  );
  assert.equal(
    isLikelyIndexOrNoiseCatalogItem({ clave: '', nombre: 'Cancel de Baño' }, 'herrajes'),
    true
  );
  assert.equal(
    isLikelyIndexOrNoiseCatalogItem({ clave: '', nombre: 'Bisagra de acero' }, 'herrajes'),
    true
  );
  assert.equal(
    isLikelyIndexOrNoiseCatalogItem({ clave: '40', nombre: 'Bisagras ........ 40' }, 'herrajes'),
    true
  );
  // Left/right decorative edge vertical side banners are rejected
  assert.equal(isDecorativeSideBannerBox2d([40, 0, 960, 85]), true);
  assert.equal(isDecorativeSideBannerBox2d([20, 910, 980, 1000]), true);
  // Thin decorative header/footer band rejected
  assert.equal(isDecorativeSideBannerBox2d([0, 20, 45, 980]), true);
  // Normal product photo box is accepted
  assert.equal(isDecorativeSideBannerBox2d([180, 120, 420, 380]), false);
  assert.equal(
    normalizeExtractedCatalogItem(
      {
        clave: 'BANNER-1',
        nombre: 'HERRALUM',
        familia: 'Bisagras',
        box_2d: [10, 0, 980, 75],
      },
      { mode: 'herrajes', marca: 'Herralum', pageNumber: 41, index: 0 }
    ),
    null
  );

  // Valid Herralum product cards (2035, 2001114NI, 1096000) normalize with canonical familia & material+acabados
  const item1 = normalizeExtractedCatalogItem(
    {
      clave: '2035',
      nombre: 'BISAGRA HIDRÁULICA DE PISO',
      familia: 'Bisagras y Pivotes',
      material: 'Acero Inoxidable 304',
      acabadosColores: 'Satín / Negro Mate',
      aplicacion: 'Puertas de cristal templado 10–12 mm',
      box_2d: [150, 140, 420, 410],
    },
    { mode: 'herrajes', marca: 'Herralum', pageNumber: 42, index: 0 }
  );
  assert.ok(item1);
  assert.equal(item1.docId, 'herralum_2035');
  assert.equal(item1.familia, 'Bisagras');
  assert.equal(item1.categoria, 'herrajes');
  assert.equal(item1.acabadosColores, 'Acero Inoxidable 304 · Satín / Negro Mate');

  const item2 = normalizeExtractedCatalogItem(
    {
      clave: '2001114NI',
      nombre: 'Jaladera Tubular H',
      familia: 'Jaladeras',
      material: 'Acero Inoxidable',
      acabadosColores: 'Níquel Satín',
    },
    { mode: 'herrajes', marca: 'Herralum', pageNumber: 65, index: 1 }
  );
  assert.ok(item2);
  assert.equal(item2.docId, 'herralum_2001114ni');
  assert.equal(item2.familia, 'Jaladeras');

  const item3 = normalizeExtractedCatalogItem(
    {
      clave: '1096000',
      nombre: 'Conector Muro-Vidrio 90°',
      familia: 'Conectores y Clipos',
      acabadosColores: 'Cromo',
    },
    { mode: 'herrajes', marca: 'Herralum', pageNumber: 88, index: 2 }
  );
  assert.ok(item3);
  assert.equal(item3.docId, 'herralum_1096000');
  assert.equal(item3.familia, 'Conectores');

  const payload = buildCatalogMergePayload(item1, 1700000000000, 'Catalogo_Herralum_316p.pdf');
  assert.equal(payload.docId, 'herralum_2035');
  assert.equal(payload.familia, 'Bisagras');
  assert.equal(payload.categoria, 'herrajes');
  assert.equal('precio' in payload, false);
  assert.equal('margen' in payload, false);
});

test('page memory compression, next pending page suggestion, and skip-already-read range planner', () => {
  // Compress & expand round-trip
  assert.deepEqual(compressPagesToRanges([1, 2, 3, 4, 5, 10, 12, 13, 14, 14, 0, 999], 316), [
    '1-5',
    '10',
    '12-14',
  ]);
  const expanded = expandPageRangesToSet(['1-5', '10', '12-14'], 316);
  assert.deepEqual(Array.from(expanded).sort((a, b) => a - b), [1, 2, 3, 4, 5, 10, 12, 13, 14]);

  // Merging consecutive runs across days
  const merged = mergeProcessedPageRanges(['1-45'], [46, 47, 48, 60, 61], 316);
  assert.deepEqual(merged, { ranges: ['1-48', '60-61'], count: 50, lastProcessedPage: 61 });
  assert.equal(formatProcessedPageRangesLabel(merged.ranges), '1–48, 60–61');

  // Suggest next pending page across scenarios
  assert.deepEqual(suggestNextPendingPage(new Set(), 316), {
    nextPendingPage: 1,
    pendingCount: 316,
    allPagesProcessed: false,
  });
  assert.equal(suggestNextPendingPage(expandPageRangesToSet(['1-45'], 316), 316).nextPendingPage, 46);
  assert.equal(suggestNextPendingPage(expandPageRangesToSet(['40-98'], 316), 316).nextPendingPage, 99);
  assert.equal(suggestNextPendingPage(expandPageRangesToSet(['40-316'], 316), 316).nextPendingPage, 1);
  assert.deepEqual(suggestNextPendingPage(expandPageRangesToSet(['1-316'], 316), 316), {
    nextPendingPage: 1,
    pendingCount: 0,
    allPagesProcessed: true,
  });

  // Multi-record aggregation for same 316-page Herralum PDF
  const history: CatalogImportHistoryRecord[] = [
    {
      id: 'hist_herrajes_1',
      fileName: 'Herralum_2026.pdf',
      fileSizeBytes: 24_500_000,
      totalPages: 316,
      fileFingerprint: 'sha256:herralum316',
      marca: 'Herralum',
      mode: 'herrajes',
      piezasRegistradas: 120,
      nuevosCount: 120,
      actualizadosCount: 0,
      uploadedAt: 1700000000000,
      processedPageRanges: ['1-45'],
      processedPagesCount: 45,
      lastProcessedPage: 45,
    },
    {
      id: 'hist_herrajes_2',
      fileName: 'Herralum_2026.pdf',
      fileSizeBytes: 24_500_000,
      totalPages: 316,
      fileFingerprint: 'sha256:herralum316',
      marca: 'Herralum',
      mode: 'herrajes',
      piezasRegistradas: 80,
      nuevosCount: 80,
      actualizadosCount: 0,
      uploadedAt: 1700086400000,
      processedPageRanges: ['46-90'],
      processedPagesCount: 45,
      lastProcessedPage: 90,
    },
  ];
  const mem = aggregateProcessedPagesForFile(
    history,
    'sha256:herralum316',
    'Herralum_2026.pdf',
    24_500_000,
    316
  );
  assert.equal(mem.hasPageMemory, true);
  assert.equal(mem.processedCount, 90);
  assert.equal(mem.pendingCount, 226);
  assert.equal(mem.nextPendingPage, 91);
  assert.deepEqual(mem.ranges, ['1-90']);
  assert.equal(mem.allPagesProcessed, false);

  // Plan with skipPreviouslyProcessed=true skips pages 85..90 and schedules 91..100
  const planSkip = buildPagesToProcessPlan({
    startPage: 85,
    endPage: 100,
    previouslyProcessedPages: mem.processedPages,
    skipPreviouslyProcessed: true,
  });
  assert.equal(planSkip.skippedAlreadyProcessed.length, 6);
  assert.deepEqual(planSkip.pagesToProcess, [91, 92, 93, 94, 95, 96, 97, 98, 99, 100]);

  // Plan with skipPreviouslyProcessed=false processes full requested range
  const planForce = buildPagesToProcessPlan({
    startPage: 85,
    endPage: 90,
    previouslyProcessedPages: mem.processedPages,
    skipPreviouslyProcessed: false,
  });
  assert.equal(planForce.skippedAlreadyProcessed.length, 0);
  assert.deepEqual(planForce.pagesToProcess, [85, 86, 87, 88, 89, 90]);
});

test('15-page autosave trigger, deterministic history doc ID, and exact 429 quota exhausted message', () => {
  assert.equal(shouldTriggerCatalogAutosave(0), false);
  assert.equal(shouldTriggerCatalogAutosave(14), false);
  assert.equal(shouldTriggerCatalogAutosave(15), true);
  assert.equal(shouldTriggerCatalogAutosave(16), true);

  const histDocId = buildCatalogHistoryDocId('sha256:Herralum/316+abc', 'herrajes');
  assert.match(histDocId, /^[a-zA-Z0-9_-]{3,128}$/);
  assert.equal(histDocId, buildCatalogHistoryDocId('sha256:Herralum/316+abc', 'herrajes'));

  assert.equal(
    formatQuotaExhaustedMessage(46),
    '⚠️ Límite diario de cuota IA alcanzado (500 peticiones/día). Guarda tu avance actual y continúa mañana desde la página 46.'
  );
});

test('daily quota monitor tracks 300 scans/day, triggers yellow warning at 75%, auto-pauses at 90%, and auto-resets every 24h', () => {
  assert.equal(CATALOG_DAILY_SCAN_LIMIT, 300);
  assert.equal(CATALOG_DAILY_VOLUME_WARN_PCT, 75);
  assert.equal(CATALOG_DAILY_VOLUME_PAUSE_PCT, 90);

  const t0 = 1_750_000_000_000;
  let state = createEmptyDailyCatalogQuota(t0);

  // 120 scans -> 40% OK
  state = recordDailyCatalogScan(
    state,
    { scans: 120, piecesExtracted: 480, payloadBytes: 24 * 1024 * 1024, estimatedTokens: 210_000 },
    t0 + 60_000
  );
  const eval120 = evaluateDailyCatalogQuotaStatus(state, t0 + 60_000);
  assert.equal(eval120.scansToday, 120);
  assert.equal(eval120.scansRemaining, 180);
  assert.equal(eval120.scansSummaryLabel, '120 / 300 escaneos hoy — Quedan 180');
  assert.equal(eval120.level, 'ok');
  assert.equal(eval120.isWarning, false);
  assert.equal(eval120.shouldAutoPause, false);

  // 225 scans -> 75% yellow warning
  state = recordDailyCatalogScan(
    state,
    { scans: 105, piecesExtracted: 420, payloadBytes: 20 * 1024 * 1024, estimatedTokens: 200_000 },
    t0 + 120_000
  );
  const eval225 = evaluateDailyCatalogQuotaStatus(state, t0 + 120_000);
  assert.equal(eval225.scansToday, 225);
  assert.equal(eval225.scansRemaining, 75);
  assert.equal(eval225.scansPct, 75);
  assert.equal(eval225.level, 'warning');
  assert.equal(eval225.isWarning, true);
  assert.equal(eval225.shouldAutoPause, false);

  // 270 scans -> 90% automatic safe pause
  state = recordDailyCatalogScan(
    state,
    { scans: 45, piecesExtracted: 200, payloadBytes: 10 * 1024 * 1024, estimatedTokens: 90_000 },
    t0 + 180_000
  );
  const eval270 = evaluateDailyCatalogQuotaStatus(state, t0 + 180_000);
  assert.equal(eval270.scansToday, 270);
  assert.equal(eval270.scansRemaining, 30);
  assert.equal(eval270.effectiveLoadPct >= 90, true);
  assert.equal(eval270.level, 'paused');
  assert.equal(eval270.shouldAutoPause, true);

  // 24 hours later -> automatic reset to 0 / 300
  const after24h = normalizeDailyCatalogQuotaState(state, t0 + CATALOG_DAILY_QUOTA_RESET_MS);
  assert.equal(after24h.scansToday, 0);
  assert.equal(after24h.piecesExtractedToday, 0);
  assert.equal(after24h.payloadBytesToday, 0);
  assert.equal(after24h.estimatedTokensToday, 0);
  const evalReset = evaluateDailyCatalogQuotaStatus(after24h, t0 + CATALOG_DAILY_QUOTA_RESET_MS);
  assert.equal(evalReset.scansSummaryLabel, '0 / 300 escaneos hoy — Quedan 300');
  assert.equal(evalReset.level, 'ok');
});

test('computeMissingPageRanges identifies exact unread gaps (e.g. 295/316 -> Faltan págs: 19-39)', () => {
  const herralumPartial = computeMissingPageRanges(['1-18', '40-316'], 316);
  assert.equal(herralumPartial.totalPages, 316);
  assert.equal(herralumPartial.processedCount, 295);
  assert.equal(herralumPartial.missingCount, 21);
  assert.deepEqual(herralumPartial.missingRanges, ['19-39']);
  assert.equal(herralumPartial.chipLabel, 'Faltan págs: 19-39');
  assert.equal(herralumPartial.firstMissingStart, 19);
  assert.equal(herralumPartial.firstMissingEnd, 39);
  assert.equal(herralumPartial.allProcessed, false);

  const multiGap = computeMissingPageRanges(['1-10', '20-30'], 35);
  assert.deepEqual(multiGap.missingRanges, ['11-19', '31-35']);
  assert.equal(multiGap.chipLabel, 'Faltan págs: 11-19, 31-35');
  assert.equal(multiGap.firstMissingStart, 11);
  assert.equal(multiGap.firstMissingEnd, 19);

  const complete = computeMissingPageRanges(['1-316'], 316);
  assert.equal(complete.allProcessed, true);
  assert.equal(complete.missingCount, 0);
  assert.equal(complete.firstMissingStart, null);
});

test('multi-profile PDF page extraction keeps all extrusion catalog pieces as Perfiles de Aluminio while Mode B hardware catalogs classify Herrajes e Insumos', () => {
  // Mode A: Extrusion catalog page with 7 items (including tricky profile names like Tope, Clip, Adaptador de Vinil, Recibidor de Cerradura)
  const rawExtrusionPageItems: Array<Record<string, unknown>> = [
    {
      tipoDetectado: 'perfil',
      etiqueta: '7518 CHAMBRANA',
      serie: 'Corrediza Serie 2"',
      medidas: '2" [50.8 mm] x 1 1/2" [38.1 mm]',
      largoBarra: '6.10 m',
      box_2d: [80, 50, 310, 320],
    },
    {
      tipoDetectado: 'perfil',
      etiqueta: '9953 RIEL',
      serie: 'Corrediza Serie 2"',
      anchoPulg: '2"',
      anchoMm: 50.8,
      largoBarra: '6.10 m',
      box_2d: [80, 360, 310, 640],
    },
    {
      tipoDetectado: 'perfil',
      clave: '11044',
      nombre: 'ZOCLO CABEZAL',
      serie: 'Corrediza Serie 2"',
      medidas: '2" [50.8 mm] x 1" [25.4 mm]',
      box_2d: [80, 680, 310, 950],
    },
    {
      clave: '7862',
      nombre: 'CHAMBRANA CON MOSQUITERO',
      serie: 'Corrediza Serie 3"',
      medidas: '3" [76.2 mm] x 1 3/4" [44.45 mm]',
      largoBarra: '6.10 m',
      box_2d: [380, 50, 620, 320],
    },
    {
      // Even if Gemini mistakenly tagged an extrusion piece as 'herraje' or its name mentions tope/clip/vinil/cerradura,
      // extrusion catalog items in Mode A MUST stay classified as Perfiles de Aluminio
      tipoDetectado: 'herraje',
      clave: '9088',
      nombre: 'TOPE DE PUERTA EXTRUIDO',
      serie: 'Bolsa Serie 1 1/2"',
      medidas: '1 1/2" [38.1 mm] x 3/4" [19.05 mm]',
      box_2d: [380, 360, 620, 640],
    },
    {
      tipoDetectado: 'herraje',
      clave: '9089',
      nombre: 'CLIP ADAPTADOR DE VINIL',
      serie: 'Bolsa Serie 1 1/2"',
      anchoMm: 38.1,
      altoMm: 19.05,
      box_2d: [380, 680, 620, 950],
    },
    {
      tipoDetectado: 'herraje',
      clave: '9090',
      nombre: 'RECIBIDOR DE CERRADURA',
      serie: 'Corrediza Serie 3"',
      medidas: '3" [76.2 mm] x 1" [25.4 mm]',
      box_2d: [680, 50, 920, 320],
    },
  ];

  const normalizedExtrusion = rawExtrusionPageItems
    .map((raw, idx) => {
      const box = parseRawBox2d(raw.box_2d);
      assert.ok(box, `El elemento ${idx} debe conservar box_2d individual`);
      const pixelRect = normalizeBox2dToPixels(box, 1200, 1600, CATALOG_CROP_PADDING_PX);
      assert.ok(pixelRect && pixelRect.sw > 50 && pixelRect.sh > 50);
      return normalizeExtractedCatalogItem(raw, {
        mode: 'perfiles',
        marca: 'Extrusiones Metálicas',
        pageNumber: 12,
        index: idx,
        box_2d: box,
        autoClassify: true,
      });
    })
    .filter((x): x is ExtractedCatalogItem => Boolean(x));

  assert.equal(normalizedExtrusion.length, 7, 'Debe extraer TODOS los 7 elementos individuales de la página sin detenerse en 1');

  const { perfiles, herrajes } = partitionCatalogItemsByMode(normalizedExtrusion);
  assert.equal(perfiles.length, 7, 'TODAS las piezas de catálogos de extrusión deben clasificarse como Perfiles de Aluminio');
  assert.equal(herrajes.length, 0, 'Ninguna pieza de catálogo de extrusión debe reclasificarse como Herrajes');
  assert.ok(perfiles.every((p) => p.largoBarra === '6.10 m'));
  assert.ok(perfiles.every((p) => Boolean(p.medidas && p.medidas.trim().length > 0)));

  // Extrusion catalog brand recognition
  assert.equal(isExtrusionCatalogBrand('Extrusiones Metálicas'), true);
  assert.equal(isExtrusionCatalogBrand('Cuprum'), true);
  assert.equal(isExtrusionCatalogBrand('Indalum'), true);
  assert.equal(isExtrusionCatalogBrand('Alumer'), true);
  assert.equal(isExtrusionCatalogBrand('Herralum'), false);
  assert.equal(isExtrusionCatalogBrand('Bruken'), false);

  // Mode B (Herralum) still classifies hardware as 'herrajes' and explicit 6.10 m aluminum rails as 'perfiles'
  assert.equal(
    classifyCatalogExtractedItemMode(
      { clave: '9957', nombre: 'Riel 3"', medidas: '3" [76.2 mm]', largoBarra: '6.10 m' },
      'herrajes',
      { marca: 'Herralum' }
    ),
    'perfiles'
  );
  assert.equal(
    classifyCatalogExtractedItemMode(
      { clave: 'FLP-75', nombre: 'Felpa gris 7x5 con aleta central', presentacion: 'rollo 100 m' },
      'herrajes',
      { marca: 'Herralum' }
    ),
    'herrajes'
  );
  assert.equal(
    classifyCatalogExtractedItemMode(
      { clave: 'CER-30', nombre: 'Cerradura de gancho para puerta corrediza' },
      'herrajes',
      { marca: 'Herralum' }
    ),
    'herrajes'
  );
  // Extrusion brand even if passed with fallbackMode='herrajes' stays 'perfiles'
  assert.equal(
    classifyCatalogExtractedItemMode(
      { clave: '9088', nombre: 'Tope con felpa' },
      'herrajes',
      { marca: 'Extrusiones Metálicas' }
    ),
    'perfiles'
  );
});

test('Mode A profile parser extracts drawing/table dimensions exclusively into medidas (never empty) and keeps only clean system name in SERIE / LÍNEA', () => {
  // 1. Dimensions leaked into `serie` alongside system name -> separated cleanly
  const fromMixedSerie = normalizeExtractedCatalogItem(
    {
      clave: '9073',
      nombre: 'BOLSA',
      serie: 'Bolsa Serie 1 1/2" · 1 1/2" [38.1 mm] x 1 3/4" [44.45 mm]',
      medidas: '',
    },
    { mode: 'perfiles', marca: 'Extrusiones Metálicas', pageNumber: 4, index: 0 }
  );
  assert.ok(fromMixedSerie);
  assert.equal(fromMixedSerie.serie, 'Bolsa Serie 1 1/2"');
  assert.equal(fromMixedSerie.medidas, '1 1/2" [38.1 mm] x 1 3/4" [44.45 mm]');
  assert.equal(fromMixedSerie.anchoPulg, '1 1/2"');
  assert.equal(fromMixedSerie.anchoMm, 38.1);
  assert.equal(fromMixedSerie.altoPulg, '1 3/4"');
  assert.equal(fromMixedSerie.altoMm, 44.45);

  // 2. Parenthesized mm dimensions inside `serie` -> stripped from serie, formatted into Pulg [mm] in medidas
  const fromParenSerie = normalizeExtractedCatalogItem(
    {
      clave: '7857',
      nombre: 'RIEL',
      serie: 'Corrediza Serie 3" (76.2 mm x 38.1 mm)',
    },
    { mode: 'perfiles', marca: 'Cuprum', pageNumber: 7, index: 1 }
  );
  assert.ok(fromParenSerie);
  assert.equal(fromParenSerie.serie, 'Corrediza Serie 3"');
  assert.equal(fromParenSerie.medidas, '3" [76.2 mm] x 1 1/2" [38.1 mm]');
  assert.equal(fromParenSerie.anchoMm, 76.2);
  assert.equal(fromParenSerie.altoMm, 38.1);

  // 3. Gemini dumped ONLY dimensions into `serie`, with clean system name in `linea`
  const fromDimsOnlyInSerie = normalizeExtractedCatalogItem(
    {
      clave: '9075',
      nombre: 'TAPA BOLSA',
      serie: '1 1/2" [38.1 mm] x 1 1/4" [31.75 mm]',
      linea: 'Bolsa Serie 1 1/2"',
      medidas: '',
    },
    { mode: 'perfiles', marca: 'Extrusiones Metálicas', pageNumber: 4, index: 2 }
  );
  assert.ok(fromDimsOnlyInSerie);
  assert.equal(fromDimsOnlyInSerie.serie, 'Bolsa Serie 1 1/2"');
  assert.equal(fromDimsOnlyInSerie.medidas, '1 1/2" [38.1 mm] x 1 1/4" [31.75 mm]');

  // 4. Gemini omitted `medidas` completely, leaving only `serie: 'Bolsa Serie 1 1/2"'` -> medidas is NOT empty
  const fromMissingMedidasWithSerie = normalizeExtractedCatalogItem(
    {
      clave: '9076',
      nombre: 'ESCALONADO',
      serie: 'Bolsa Serie 1 1/2"',
      medidas: '',
    },
    { mode: 'perfiles', marca: 'Extrusiones Metálicas', pageNumber: 4, index: 3 }
  );
  assert.ok(fromMissingMedidasWithSerie);
  assert.equal(fromMissingMedidasWithSerie.serie, 'Bolsa Serie 1 1/2"');
  assert.equal(fromMissingMedidasWithSerie.medidas, '1 1/2" [38.1 mm]');
  assert.equal(fromMissingMedidasWithSerie.anchoPulg, '1 1/2"');
  assert.equal(fromMissingMedidasWithSerie.anchoMm, 38.1);

  // 5. Completely unannotated profile -> medidas falls back to non-empty sentinel, Firestore payload avoids garbage in anchoPulg
  const fromUnannotated = normalizeExtractedCatalogItem(
    {
      clave: '8801',
      nombre: 'MOLDURA ESPECIAL',
      serie: 'Línea Española',
      medidas: '',
    },
    { mode: 'perfiles', marca: 'Indalum', pageNumber: 9, index: 0 }
  );
  assert.ok(fromUnannotated);
  assert.equal(fromUnannotated.serie, 'Línea Española');
  assert.equal(fromUnannotated.medidas, PROFILE_MEDIDAS_FALLBACK);
  const unannotatedPayload = buildCatalogMergePayload(fromUnannotated, 1700000000000);
  assert.equal(unannotatedPayload.anchoPulg, '');

  // 6. Direct helper checks
  assert.equal(normalizeProfileMedidasString('76.2 x 38.1 mm'), '3" [76.2 mm] x 1 1/2" [38.1 mm]');
  assert.equal(normalizeProfileMedidasString('1 1/2" x 1 3/4"'), '1 1/2" [38.1 mm] x 1 3/4" [44.45 mm]');
  assert.equal(extractDimensionalCalloutsFromText('Bolsa Serie 1 1/2"'), '');
  assert.equal(sanitizeProfileSerieSystemName('Corrediza Serie 3" · 76.2 x 38.1 mm'), 'Corrediza Serie 3"');
});

test('deduplicateCatalogItemsByPageAndKey automatically deduplicates marca + clave within the same page while merging richest crop, medidas, and serie', () => {
  const realCrop = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const rawList: ExtractedCatalogItem[] = [
    {
      tempId: 'p4_0',
      docId: buildCatalogDocId('Extrusiones Metálicas', '9073'),
      mode: 'perfiles',
      marca: 'Extrusiones Metálicas',
      clave: '9073',
      nombre: 'Bolsa',
      serie: 'Bolsa Serie 1 1/2"',
      medidas: '1 1/2" [38.1 mm]',
      anchoPulg: '1 1/2"',
      anchoMm: 38.1,
      imagenDataUrl: realCrop,
      box_2d: [100, 100, 350, 350],
      sourcePage: 4,
    },
    {
      // Duplicate marca + clave on SAME page 4 (e.g. from specification table) with richer 2D medidas & no image
      tempId: 'p4_1',
      docId: buildCatalogDocId('extrusiones metalicas', '9073'),
      mode: 'perfiles',
      marca: 'extrusiones metalicas',
      clave: '9073',
      nombre: 'Pieza 9073',
      serie: '',
      medidas: '1 1/2" [38.1 mm] x 1 3/4" [44.45 mm]',
      anchoPulg: '1 1/2"',
      anchoMm: 38.1,
      altoPulg: '1 3/4"',
      altoMm: 44.45,
      sourcePage: 4,
    },
    {
      // Different clave on SAME page 4 -> kept
      tempId: 'p4_2',
      docId: buildCatalogDocId('Extrusiones Metálicas', '9075'),
      mode: 'perfiles',
      marca: 'Extrusiones Metálicas',
      clave: '9075',
      nombre: 'Tapa Bolsa',
      serie: 'Bolsa Serie 1 1/2"',
      medidas: '1 1/2" [38.1 mm] x 1 1/4" [31.75 mm]',
      sourcePage: 4,
    },
    {
      // Same marca + clave on DIFFERENT page 8 -> kept (in-page deduplication only)
      tempId: 'p8_0',
      docId: buildCatalogDocId('Extrusiones Metálicas', '9073'),
      mode: 'perfiles',
      marca: 'Extrusiones Metálicas',
      clave: '9073',
      nombre: 'Bolsa',
      serie: 'Bolsa Serie 1 1/2"',
      medidas: '1 1/2" [38.1 mm] x 1 3/4" [44.45 mm]',
      sourcePage: 8,
    },
  ];

  const deduped = deduplicateCatalogItemsByPageAndKey(rawList);
  assert.equal(deduped.removedDuplicatesCount, 1);
  assert.equal(deduped.items.length, 3);

  const merged9073Page4 = deduped.items[0];
  assert.equal(merged9073Page4.clave, '9073');
  assert.equal(merged9073Page4.sourcePage, 4);
  assert.equal(merged9073Page4.nombre, 'Bolsa', 'Conservar nombre limpio en lugar de genérico');
  assert.equal(merged9073Page4.serie, 'Bolsa Serie 1 1/2"');
  assert.equal(merged9073Page4.imagenDataUrl, realCrop, 'Conservar recorte de imagen válido');
  assert.equal(
    merged9073Page4.medidas,
    '1 1/2" [38.1 mm] x 1 3/4" [44.45 mm]',
    'Fusionar acotaciones más completas de la tabla/plano'
  );
  assert.equal(merged9073Page4.altoMm, 44.45);
});

test('Mode A automatically detects all 10 Rol en el Sistema values, links them to SERIE / LÍNEA, and preserves rolSistema in Firestore merge payload', () => {
  assert.equal(PERFIL_ROLES_SISTEMA.length, 10);

  const roleCases: Array<{ nombre: string; serie: string; expected: string }> = [
    { nombre: 'Chambrana Escalón', serie: 'Corrediza Serie 3"', expected: 'Marco / Chambrana' },
    { nombre: 'Riel Inferior', serie: 'Corrediza Serie 3"', expected: 'Riel' },
    { nombre: 'Cerco Chapa', serie: 'Corrediza Serie 2"', expected: 'Cerco' },
    { nombre: 'Traslape Central', serie: 'Corrediza Serie 2"', expected: 'Traslape' },
    { nombre: 'Zoclo Reforzado', serie: 'Corrediza Serie 3"', expected: 'Zoclo' },
    { nombre: 'Cabezal Superior', serie: 'Corrediza Serie 1 1/2"', expected: 'Cabezal' },
    { nombre: 'Junquillo Vidrio 6 mm', serie: 'Ventila Proyección', expected: 'Junquillo' },
    { nombre: 'Bastidor Mosquitero', serie: 'Corrediza Serie 3"', expected: 'Mosquitero' },
    { nombre: 'Hoja Batiente Proyección', serie: 'Ventila Proyección', expected: 'Batiente' },
    { nombre: 'Tubo Rectangular 2x1', serie: 'Complementos', expected: 'Tubo/Ángulo' },
  ];

  const normalizedItems: ExtractedCatalogItem[] = roleCases.map((tc, idx) => {
    assert.equal(detectPerfilRolSistema({ nombre: tc.nombre, serie: tc.serie }), tc.expected);
    const item = normalizeExtractedCatalogItem(
      {
        clave: `${7500 + idx}`,
        nombre: tc.nombre,
        serie: tc.serie,
        medidas: '3" [76.2 mm] x 1 1/2" [38.1 mm]',
      },
      { mode: 'perfiles', marca: 'Cuprum', pageNumber: 12, index: idx }
    );
    assert.ok(item);
    assert.equal(item.mode, 'perfiles');
    assert.equal(item.rolSistema, tc.expected);
    const payload = buildCatalogMergePayload(item, 1700000000000);
    assert.equal(payload.rolSistema, tc.expected);
    assert.equal('precio' in payload, false);
    return item;
  });

  assert.equal(
    formatSistemaRolVinculo('Corrediza Serie 3"', 'Riel'),
    'Corrediza Serie 3" → Riel'
  );

  const groups = groupPerfilesBySerieAndRol(normalizedItems);
  const serie3Group = groups.find((g) => g.serie === 'Corrediza Serie 3"');
  assert.ok(serie3Group);
  assert.equal(serie3Group.count, 4);
  assert.deepEqual(
    serie3Group.roles.map((r) => r.rol).sort(),
    ['Marco / Chambrana', 'Mosquitero', 'Riel', 'Zoclo']
  );
});

test('sortCatalogItemsReadingOrder orders dense 6-profile sheet strictly top-to-bottom and left-to-right', () => {
  const denseSheet = [
    { clave: 'F', box_2d: [640, 540, 920, 940] as [number, number, number, number] },
    { clave: 'B', box_2d: [90, 520, 310, 920] as [number, number, number, number] },
    { clave: 'D', box_2d: [365, 515, 590, 910] as [number, number, number, number] },
    { clave: 'A', box_2d: [80, 60, 300, 460] as [number, number, number, number] },
    { clave: 'E', box_2d: [630, 70, 910, 470] as [number, number, number, number] },
    { clave: 'C', box_2d: [350, 65, 580, 465] as [number, number, number, number] },
  ];

  const ordered = sortCatalogItemsReadingOrder(denseSheet);
  assert.deepEqual(
    ordered.map((x) => x.clave),
    ['A', 'B', 'C', 'D', 'E', 'F']
  );
});

test('Mode A automatically classifies hardware/accessories pages and standalone hardware items as Herrajes without misclassifying extruded profiles', () => {
  const hwPageItem = normalizeExtractedCatalogItem(
    {
      tipoDetectado: 'herraje',
      clave: 'CAR-200',
      nombre: 'Carretilla tándem nylon para corrediza',
      serie: 'Herrajes y Accesorios',
      familia: 'Carretillas',
      presentacion: 'juego de 2 piezas',
    },
    {
      mode: 'perfiles',
      marca: 'Indalum',
      pageNumber: 42,
      index: 0,
      autoClassify: true,
      isHardwarePage: true,
    }
  );
  assert.ok(hwPageItem);
  assert.equal(hwPageItem.mode, 'herrajes');
  assert.equal(hwPageItem.familia, 'Carretillas');

  const brazoItem = normalizeExtractedCatalogItem(
    {
      tipoDetectado: 'herraje',
      clave: 'BZ-12',
      nombre: 'Brazo de proyección acero inoxidable 12"',
      serie: 'Ventila Proyección',
      presentacion: 'par',
    },
    {
      mode: 'perfiles',
      marca: 'Cuprum',
      pageNumber: 19,
      index: 1,
      autoClassify: true,
    }
  );
  assert.ok(brazoItem);
  assert.equal(brazoItem.mode, 'herrajes');

  assert.equal(
    isDefiniteHardwareAccessoryItem({
      clave: '7518',
      nombre: 'Chambrana Serie 3"',
      serie: 'Corrediza Serie 3"',
      medidas: '3" [76.2 mm] x 1 1/2" [38.1 mm]',
    }),
    false
  );
});




