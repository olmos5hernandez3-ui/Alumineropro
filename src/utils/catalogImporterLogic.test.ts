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
  computeRangeProgressPct,
  computeRetryDelayMs,
  computeSafePdfRenderScale,
  detectBlankPageFromRgba,
  evaluateConsecutiveFailureState,
  findDuplicateCatalogImport,
  getPdfWorkerCdnUrl,
  HERRAJE_FAMILIAS,
  inferHerrajeCategoriaFromFamilia,
  isFailedZeroPiecesHistoryRecord,
  isLikelyIndexOrNoiseCatalogItem,
  isPermanentAuthOrConfigError,
  isRateLimitError,
  normalizeBox2dToPixels,
  normalizeExtractedCatalogItem,
  normalizeHerrajeCategoria,
  normalizeHerrajeFamilia,
  parseRawBox2d,
  partitionCatalogImportHistory,
  resolveCatalogPageRange,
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

test('Gemini Vision field variant normalization maps codigo/code/id, name/descripcion/titulo, linea/categoria, and medidas', async () => {
  const {
    formatCatalogMedidas,
    formatCatalogProfileName,
    normalizeExtractedCatalogItem,
    parseMedidasToDimensions,
    splitProfileCodeAndName,
  } = await import('./catalogImporterLogic');

  // 1. All-caps profile names normalize cleanly to Spanish Title Case
  assert.equal(formatCatalogProfileName('BOLSA'), 'Bolsa');
  assert.equal(formatCatalogProfileName('TAPA BOLSA'), 'Tapa Bolsa');
  assert.equal(formatCatalogProfileName('ESCALONADO'), 'Escalonado');
  assert.equal(formatCatalogProfileName('JUNQUILLO'), 'Junquillo');
  assert.equal(formatCatalogProfileName('RIEL SUPERIOR DE 3"'), 'Riel Superior de 3"');
  assert.equal(formatCatalogProfileName('Cabezal Serie 3"'), 'Cabezal Serie 3"');

  // 2. Combined code + name splitting (e.g. "9073 BOLSA")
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

  // 3. Variant keys from Gemini Vision never leave fields empty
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

  // 4. Empty nombre with bottom label "9073 BOLSA" extracts clave "9073" and nombre "Bolsa"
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

  // 5. Combined string in clave or titulo strips redundant code cleanly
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

  // 6. medidas <-> Firestore payload sync without emitting non-whitelisted keys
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

  // 7. formatCatalogMedidas avoids double quotes when anchoPulg already includes "
  assert.equal(
    formatCatalogMedidas({ anchoPulg: '3"', anchoMm: 76.2, altoPulg: '1 1/2"', altoMm: 38.1 }),
    '3" [76.2 mm] x 1 1/2" [38.1 mm]'
  );
});

test('page range resolution and progress calculation for 300+ page catalogs (e.g. Herralum 316 páginas)', () => {
  // Empty bounds -> full catalog
  assert.deepEqual(resolveCatalogPageRange(316, '', ''), {
    startPage: 1,
    endPage: 316,
    pageCount: 316,
    isCustomRange: false,
  });

  // Custom block 40 -> 98 skipping cover & index (1..39)
  assert.deepEqual(resolveCatalogPageRange(316, '40', '98'), {
    startPage: 40,
    endPage: 98,
    pageCount: 59,
    isCustomRange: true,
  });

  // Only startPage set -> processes startPage..totalPages
  assert.deepEqual(resolveCatalogPageRange(316, 40, ''), {
    startPage: 40,
    endPage: 316,
    pageCount: 277,
    isCustomRange: true,
  });

  // Reversed bounds -> automatically swapped and clamped to totalPages
  assert.deepEqual(resolveCatalogPageRange(316, 450, 120), {
    startPage: 120,
    endPage: 316,
    pageCount: 197,
    isCustomRange: true,
  });

  // Range progress percentage
  assert.equal(computeRangeProgressPct(39, 40, 98), 0);
  assert.equal(computeRangeProgressPct(40, 40, 98), 2);
  assert.equal(computeRangeProgressPct(69, 40, 98), 51);
  assert.equal(computeRangeProgressPct(98, 40, 98), 100);
});

test('Mode B classifies all 13 Herralum hardware families, filters index/divider noise, and merges familia cleanly', () => {
  assert.equal(HERRAJE_FAMILIAS.length, 13);

  // Every canonical family round-trips cleanly
  for (const fam of HERRAJE_FAMILIAS) {
    assert.equal(normalizeHerrajeFamilia(fam), fam);
  }

  // Keyword classification & Firestore categoria mapping
  assert.equal(normalizeHerrajeFamilia('', 'Bisagra hidráulica de piso'), 'Bisagras y Pivotes');
  assert.equal(normalizeHerrajeFamilia('', 'Carretilla doble balero tandem'), 'Carretillas');
  assert.equal(normalizeHerrajeFamilia('', 'Silicón estructural neutro'), 'Selladores y Silicones');
  assert.equal(
    inferHerrajeCategoriaFromFamilia('Selladores y Silicones', 'Silicón neutro'),
    'silicones'
  );
  assert.equal(
    inferHerrajeCategoriaFromFamilia('Selladores y Silicones', 'Sellador poliuretano'),
    'selladores'
  );
  assert.equal(inferHerrajeCategoriaFromFamilia('Telas Mosquiteras', ''), 'malla_mosquitera');
  assert.equal(inferHerrajeCategoriaFromFamilia('Viniles y Empaques', ''), 'viniles');

  // Index / TOC / divider rows are ignored
  assert.equal(
    isLikelyIndexOrNoiseCatalogItem({ clave: 'Pág. 40', nombre: 'Bisagras y Pivotes' }, 'herrajes'),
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
    normalizeExtractedCatalogItem(
      { clave: 'Pág. 12', nombre: 'Índice de Contenido' },
      { mode: 'herrajes', marca: 'Herralum', pageNumber: 3, index: 0 }
    ),
    null
  );

  // Valid Herralum product cards (2035, 2001114NI, 1096000) normalize with familia & material+acabados
  const item1 = normalizeExtractedCatalogItem(
    {
      clave: '2035',
      nombre: 'BISAGRA HIDRÁULICA DE PISO',
      familia: 'Bisagras y Pivotes',
      material: 'Acero Inoxidable 304',
      acabadosColores: 'Satín / Negro Mate',
      aplicacion: 'Puertas de cristal templado 10–12 mm',
    },
    { mode: 'herrajes', marca: 'Herralum', pageNumber: 42, index: 0 }
  );
  assert.ok(item1);
  assert.equal(item1.docId, 'herralum_2035');
  assert.equal(item1.familia, 'Bisagras y Pivotes');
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
  assert.equal(item3.familia, 'Conectores y Clipos');

  // Merge payload includes familia & docId without price/margin fields
  const payload = buildCatalogMergePayload(item1, 1700000000000, 'Catalogo_Herralum_316p.pdf');
  assert.equal(payload.docId, 'herralum_2035');
  assert.equal(payload.familia, 'Bisagras y Pivotes');
  assert.equal(payload.categoria, 'herrajes');
  assert.equal('precio' in payload, false);
  assert.equal('margen' in payload, false);
});



