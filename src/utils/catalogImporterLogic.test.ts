import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCleanWhiteBgFilter,
  applyHighContrastLineFilter,
  buildCatalogDocId,
  buildCatalogMergePayload,
  computeFileFingerprintFallback,
  computeImportMergeSummary,
  detectBlankPageFromRgba,
  findDuplicateCatalogImport,
  normalizeBox2dToPixels,
  normalizeHerrajeCategoria,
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

test('duplicate PDF detection via fingerprint or filename+size+pages', () => {
  const history: CatalogImportHistoryRecord[] = [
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

test('blank page detection, box_2d cropping, and high-contrast / clean-white image filters', () => {
  const blank = new Uint8ClampedArray(400).fill(255);
  assert.equal(detectBlankPageFromRgba(blank, 1).isBlank, true);

  // Pixel 0: light-gray watermark (200,200,200) -> pure white (255)
  // Pixel 1: dark technical line (30,30,30) -> dark ink (18)
  const sample = new Uint8ClampedArray([200, 200, 200, 255, 30, 30, 30, 255]);
  const lineFiltered = applyHighContrastLineFilter(sample, 165);
  assert.equal(lineFiltered[0], 255);
  assert.equal(lineFiltered[4], 18);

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
