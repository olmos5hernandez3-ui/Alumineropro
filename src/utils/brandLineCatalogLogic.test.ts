import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildAvailableBrandOptions,
  extractLineMatchSignature,
  filterBrandLinePreviewItems,
  filterLineasByBrand,
  getLevLineaOptionsForBrand,
  getWorkLineIdsForBrand,
  loadPreferredBrand,
  MIS_MARCA_STORAGE_KEY,
  resolveCanonicalBrandId,
  savePreferredBrand,
  UNIVERSAL_BRAND_ID,
} from './brandLineCatalogLogic';
import { buildUnifiedCatalogItems } from './catalogFilterHelpers';
import { OFFICIAL_CATALOG_2026 } from './officialCatalog2026';
import { LINEAS_CONFIG, type LineaId } from './alumineroLogic';
import { LEV_LINEA_PERFIL_OPTS } from './levantamientoLogic';

const ROOT = process.cwd();

test('buildAvailableBrandOptions loads brands dynamically from catalogos-oficiales.json and cloud brands', () => {
  const officialJson = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public/catalogos/catalogos-oficiales.json'), 'utf8')
  ) as { marcas?: Array<{ id?: string; marca?: string; linea?: string; resumen?: string }> };

  const opts = buildAvailableBrandOptions({
    officialJsonMarcas: officialJson.marcas,
    cloudBrands: ['Aluminio Azteca', 'EXTMET', 'Cuprum'],
  });

  assert.equal(opts[0].id, UNIVERSAL_BRAND_ID);
  assert.ok(opts.some((b) => b.id === 'extrusiones-metalicas'));
  assert.ok(opts.some((b) => b.id === 'indalum-euroalum'));
  assert.ok(opts.some((b) => b.id === 'panorama-cuprum'));
  assert.ok(opts.some((b) => b.id === 'perfiletto'));
  assert.ok(opts.some((b) => b.id === 'herralum'));
  // Dynamic cloud brand included without duplicating EXTMET or Cuprum
  assert.ok(opts.some((b) => b.label === 'Aluminio Azteca'));
  const extmetMatches = opts.filter((b) => b.id === 'extrusiones-metalicas');
  assert.equal(extmetMatches.length, 1);
});

test('brand preference persists cleanly in localStorage via loadPreferredBrand/savePreferredBrand', () => {
  const store = new Map<string, string>();
  const mockStorage: Pick<Storage, 'getItem' | 'setItem'> = {
    getItem: (k) => (store.has(k) ? store.get(k)! : null),
    setItem: (k, v) => {
      store.set(k, v);
    },
  };

  assert.equal(loadPreferredBrand(mockStorage), UNIVERSAL_BRAND_ID);
  const saved = savePreferredBrand('Indalum', mockStorage);
  assert.equal(saved, 'indalum-euroalum');
  assert.equal(store.get(MIS_MARCA_STORAGE_KEY), 'indalum-euroalum');
  assert.equal(loadPreferredBrand(mockStorage), 'indalum-euroalum');
  assert.equal(resolveCanonicalBrandId('Todas'), UNIVERSAL_BRAND_ID);
});

test('brand selection filters WorkLines, Cotizador Lineas, and Levantamiento chips accurately', () => {
  // Indalum includes EuroAlum 2500/2800/3800
  const indalumWork = getWorkLineIdsForBrand('indalum-euroalum');
  assert.ok(indalumWork && indalumWork.has('euroalum-2500'));
  assert.ok(indalumWork && !indalumWork.has('serie-8500'));

  // Extrusiones Metálicas includes Serie 4600 & 8500 but not EuroAlum 2500
  const extmetWork = getWorkLineIdsForBrand('extrusiones-metalicas');
  assert.ok(extmetWork && extmetWork.has('serie-8500'));
  assert.ok(extmetWork && !extmetWork.has('euroalum-2500'));

  // Universal leaves all worklines unrestricted
  assert.equal(getWorkLineIdsForBrand(UNIVERSAL_BRAND_ID), null);

  // Cotizador Linea filtering
  const allVentanaIds: LineaId[] = ['3', '2', '1400', 'europea', 'euroalum-2500', 'euroalum-2800', 'euroalum-3800'];
  const allVentanas = allVentanaIds.map((id) => LINEAS_CONFIG[id]);
  const indalumCot = filterLineasByBrand(allVentanas, 'indalum-euroalum');
  assert.equal(indalumCot.isFiltered, true);
  assert.equal(indalumCot.items[0].id, 'euroalum-2500');
  assert.ok(!indalumCot.items.some((l) => l.id === 'europea'));

  const cuprumCot = filterLineasByBrand(allVentanas, 'panorama-cuprum');
  assert.ok(cuprumCot.items.some((l) => l.id === '3'));
  assert.ok(cuprumCot.items.some((l) => l.id === 'europea'));
  assert.ok(!cuprumCot.items.some((l) => l.id === 'euroalum-2500'));

  // Levantamiento chips tailored to Indalum show EuroAlum 2500/2800/3800
  const levIndalum = getLevLineaOptionsForBrand('indalum-euroalum', LEV_LINEA_PERFIL_OPTS);
  assert.ok(levIndalum.some((o) => o.label === 'EuroAlum 2500'));
});

test('filterBrandLinePreviewItems strictly filters profiles by Brand + Line and prioritizes WebP crops and key roles', () => {
  const webpCrop = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const unified = buildUnifiedCatalogItems(
    OFFICIAL_CATALOG_2026,
    [
      {
        docId: 'perfil_cuprum_7826_webp',
        marca: 'Cuprum',
        clave: '7826',
        nombre: 'Cabezal Contramarco Serie 3"',
        serie: '3"',
        linea: 'Serie 3"',
        recorteUrl: webpCrop,
      },
      {
        docId: 'perfil_indalum_1695_webp',
        marca: 'Indalum',
        clave: '1695',
        nombre: 'Riel Superior EuroAlum 2500',
        serie: '2500',
        linea: 'EuroAlum 2500',
        recorteUrl: webpCrop,
      },
    ],
    [
      {
        docId: 'herraje_indalum_carretilla_2500',
        marca: 'Indalum',
        clave: 'EA-CAR-25',
        nombre: 'Carretilla Doble EuroAlum 2500',
        familia: 'Carretillas',
        aplicacion: 'Corrediza EuroAlum 2500',
        recorteUrl: webpCrop,
      },
    ]
  );

  // Indalum + EuroAlum 2500: must ONLY return Indalum profiles (never Cuprum!)
  const indalumPreview = filterBrandLinePreviewItems({
    items: unified,
    brandId: 'indalum-euroalum',
    lineaOrLabel: 'euroalum-2500',
    tipoPieza: 'Ventana Corrediza',
  });
  assert.ok(indalumPreview.perfiles.length > 0);
  assert.ok(
    indalumPreview.perfiles.every((p) => p.item.brandId === 'indalum-euroalum'),
    'All preview profiles for Indalum must strictly belong to Indalum'
  );
  assert.equal(indalumPreview.perfiles[0].imageSrc, webpCrop);
  assert.ok(indalumPreview.herrajes.length > 0);
  assert.equal(indalumPreview.herrajes[0].item.clave, 'EA-CAR-25');
  assert.equal(indalumPreview.herrajes[0].roleLabel, 'Carretilla');

  // Cuprum + Línea 3": must ONLY return Cuprum profiles and prioritize WebP crop
  const cuprumPreview = filterBrandLinePreviewItems({
    items: unified,
    brandId: 'panorama-cuprum',
    lineaOrLabel: 'Línea 3"',
    tipoPieza: 'Ventana Corrediza',
  });
  assert.ok(cuprumPreview.perfiles.length > 0);
  assert.ok(cuprumPreview.perfiles.every((p) => p.item.brandId === 'panorama-cuprum'));
  assert.equal(cuprumPreview.perfiles[0].imageSrc, webpCrop);
  assert.ok(cuprumPreview.herrajes.length > 0);

  // Line signature extraction sanity
  assert.equal(extractLineMatchSignature('Española S-1400').bucket, 'serie-1400');
  assert.equal(extractLineMatchSignature('euroalum-2800').bucket, 'euroalum-2800');
  assert.equal(extractLineMatchSignature('Línea 2"').bucket, 'linea-2');
});
