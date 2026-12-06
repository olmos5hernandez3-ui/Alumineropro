import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUnifiedBrandTabs,
  buildUnifiedCatalogItems,
  CloudCatalogHerrajeDoc,
  CloudCatalogPerfilDoc,
  EXTRUSIONES_CANONICAL_BRAND_ID,
  EXTRUSIONES_CANONICAL_BRAND_LABEL,
  filterUnifiedCatalog,
  matchesMultiWordCatalogQuery,
  normalizeCatalogBrand,
  normalizeCatalogSearchText,
} from './catalogFilterHelpers';
import {
  isCatalogResidueDoc,
  isExtrusionesMetalicasDoc,
} from './catalogImporterLogic';
import { OFFICIAL_CATALOG_2026 } from './officialCatalog2026';

test('normalizeCatalogBrand groups extrusiones-metalicas, EXTMET and Extrusiones Metálicas under one canonical brand', () => {
  const variants = [
    'extrusiones-metalicas',
    'EXTMET',
    'Extrusiones Metálicas',
    'Extrusiones Metalicas',
    'Extrusiones Metálicas (Línea Nacional)',
  ];

  for (const variant of variants) {
    const res = normalizeCatalogBrand(variant);
    assert.equal(res.brandId, EXTRUSIONES_CANONICAL_BRAND_ID, `Failed brandId for ${variant}`);
    assert.equal(
      res.brandLabel,
      EXTRUSIONES_CANONICAL_BRAND_LABEL,
      `Failed brandLabel for ${variant}`
    );
  }

  assert.equal(normalizeCatalogBrand('Indalum').brandId, 'indalum-euroalum');
  assert.equal(normalizeCatalogBrand('Cuprum').brandId, 'panorama-cuprum');
});

test('normalizeCatalogSearchText strips accents, case and quote marks', () => {
  assert.equal(normalizeCatalogSearchText('Chambrana 3"'), 'chambrana 3');
  assert.equal(normalizeCatalogSearchText('Línea Nacional 2”'), 'linea nacional 2');
});

test('matchesMultiWordCatalogQuery matches combined Clave + Nombre + Serie + Línea + Marca', () => {
  // Name is Chambrana and serie is Corrediza Serie 3"
  assert.equal(
    matchesMultiWordCatalogQuery(
      ['7826', 'Chambrana', 'Corrediza Serie 3"', 'Línea Nacional', EXTRUSIONES_CANONICAL_BRAND_LABEL],
      'Chambrana 3"'
    ),
    true
  );

  // Clave + Nombre across tokens
  assert.equal(
    matchesMultiWordCatalogQuery(
      ['7826', 'Bolsa Fijo', 'Corrediza Serie 3"', 'Línea Nacional', EXTRUSIONES_CANONICAL_BRAND_LABEL],
      '7826 bolsa'
    ),
    true
  );

  // Accent-insensitive & case-insensitive multi-word match
  assert.equal(
    matchesMultiWordCatalogQuery(
      ['9073', 'Tapa Bolsa', 'Serie 3"', 'Línea Nacional', 'Extrusiones Metálicas (Línea Nacional)'],
      'linea metalicas 9073'
    ),
    true
  );

  // Fails if one token does not match any field
  assert.equal(
    matchesMultiWordCatalogQuery(
      ['7826', 'Chambrana', 'Corrediza Serie 3"', 'Línea Nacional', EXTRUSIONES_CANONICAL_BRAND_LABEL],
      'Chambrana 2"'
    ),
    false
  );
});

test('buildUnifiedCatalogItems merges Firestore cloud perfiles & herrajes, excludes misspelled brand, and supports Línea Nacional filter', () => {
  const validImg = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const cloudPerfiles: CloudCatalogPerfilDoc[] = [
    {
      docId: 'extmet_7826',
      marca: 'EXTMET',
      clave: '7826',
      nombre: 'Bolsa Chambrana',
      serie: 'Corrediza Serie 3"',
      linea: 'Línea Nacional',
      anchoPulg: '3"',
      anchoMm: 76.2,
      altoPulg: '1 1/2"',
      altoMm: 38.1,
      imagenDataUrl: validImg,
    },
    {
      docId: 'extrucciones-metalicas_9999',
      marca: 'extrucciones-metalicas',
      clave: '9999',
      nombre: 'Residuo Mal Escrito',
      imagenDataUrl: validImg,
    },
  ];

  const cloudHerrajes: CloudCatalogHerrajeDoc[] = [
    {
      docId: 'herralum_h-901',
      marca: 'Herralum',
      clave: 'H-901',
      nombre: 'Carretilla Doble Reforzada',
      categoria: 'herrajes',
      presentacion: 'Par',
      aplicacion: 'Corrediza Serie 3"',
      imagenDataUrl: validImg,
    },
  ];

  const unified = buildUnifiedCatalogItems(OFFICIAL_CATALOG_2026, cloudPerfiles, cloudHerrajes);
  const brandTabs = buildUnifiedBrandTabs(unified);

  // Only one Extrusiones Metálicas tab with clean label
  const extTabs = brandTabs.filter((t) => t.id === EXTRUSIONES_CANONICAL_BRAND_ID);
  assert.equal(extTabs.length, 1);
  assert.equal(extTabs[0].nombre, 'Extrusiones Metálicas (Línea Nacional)');

  // Misspelled brand residue excluded from public catalog
  assert.equal(unified.some((it) => it.clave === '9999'), false);

  // Multi-word search finds cloud profile immediately without opening lower accordion
  const foundChambrana = filterUnifiedCatalog({
    items: unified,
    brandId: 'all',
    query: 'Chambrana 3"',
    tipo: 'perfil',
  });
  assert.equal(foundChambrana.some((it) => it.clave === '7826' && it.isCloud), true);

  const found7826Bolsa = filterUnifiedCatalog({
    items: unified,
    brandId: EXTRUSIONES_CANONICAL_BRAND_ID,
    query: '7826 bolsa',
    tipo: 'perfil',
    materialSeries: 'aluminio-nacional',
  });
  assert.equal(found7826Bolsa.length, 1);
  assert.equal(found7826Bolsa[0].imagenDataUrl, validImg);

  // Cloud herraje found immediately in herrajes filter
  const foundHerraje = filterUnifiedCatalog({
    items: unified,
    brandId: 'all',
    query: 'H-901 carretilla',
    tipo: 'herraje',
  });
  assert.equal(foundHerraje.length, 1);
  assert.equal(foundHerraje[0].nombre, 'Carretilla Doble Reforzada');
});

test('isCatalogResidueDoc selectively flags only missing image, missing name, or misspelled brand and NEVER flags valid pieces', () => {
  const validImg = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

  // Valid catalog item -> NOT residue
  const validRes = isCatalogResidueDoc({
    docId: 'extrusiones-metalicas_7826',
    marca: 'Extrusiones Metálicas',
    clave: '7826',
    nombre: 'Chambrana',
    imagenDataUrl: validImg,
  });
  assert.equal(validRes.isResidue, false);
  assert.deepEqual(validRes.reasons, []);

  // Missing image -> residue
  const noImg = isCatalogResidueDoc({
    docId: 'extrusiones-metalicas_7827',
    marca: 'Extrusiones Metálicas',
    clave: '7827',
    nombre: 'Riel Superior',
    imagenDataUrl: '',
  });
  assert.equal(noImg.isResidue, true);
  assert.ok(noImg.reasons.includes('sin-imagen'));

  // Missing name -> residue
  const noName = isCatalogResidueDoc({
    docId: 'indalum_100',
    marca: 'Indalum',
    clave: '100',
    nombre: '   ',
    imagenDataUrl: validImg,
  });
  assert.equal(noName.isResidue, true);
  assert.ok(noName.reasons.includes('sin-nombre'));

  // Misspelled brand -> residue even if image and name exist
  const badBrand = isCatalogResidueDoc({
    docId: 'extrucciones-metalicas_501',
    marca: 'extrucciones-metalicas',
    clave: '501',
    nombre: 'Jamba',
    imagenDataUrl: validImg,
  });
  assert.equal(badBrand.isResidue, true);
  assert.ok(badBrand.reasons.includes('marca-mal-escrita'));
});

test('isExtrusionesMetalicasDoc matches valid Extrusiones Metálicas docs and skips misspelled/other brands', () => {
  assert.equal(
    isExtrusionesMetalicasDoc({ docId: 'extrusiones-metalicas_7826', marca: 'Extrusiones Metálicas' }),
    true
  );
  assert.equal(isExtrusionesMetalicasDoc({ docId: 'extmet_9073', marca: 'EXTMET' }), true);
  assert.equal(
    isExtrusionesMetalicasDoc({ docId: 'extrucciones-metalicas_1', marca: 'extrucciones-metalicas' }),
    false
  );
  assert.equal(isExtrusionesMetalicasDoc({ docId: 'indalum_2501', marca: 'Indalum' }), false);
});
