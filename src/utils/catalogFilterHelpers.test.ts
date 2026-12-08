import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBrandsForCategory,
  buildMainCategoryCounts,
  buildSubfamiliasForSelection,
  buildUnifiedCatalogItems,
  CATALOG_MAIN_CATEGORIES,
  CloudCatalogHerrajeDoc,
  CloudCatalogPerfilDoc,
  EXTRUSIONES_CANONICAL_BRAND_ID,
  EXTRUSIONES_CANONICAL_BRAND_LABEL,
  filterGuidedCatalog,
  filterUnifiedCatalog,
  formatCatalogCleanupSummary,
  matchesMultiWordCatalogQuery,
  normalizeCatalogBrand,
  normalizeCatalogSearchText,
  planCatalogCollectionCleanup,
} from './catalogFilterHelpers';
import { OFFICIAL_CATALOG_2026 } from './officialCatalog2026';

const SAMPLE_CROPPED_IMG =
  'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

test('normalizeCatalogBrand unifies EXTMET, extrucciones-metalicas, and extrusiones-metalicas under Extrusiones Metálicas', () => {
  const variants = [
    'extrusiones-metalicas',
    'extrucciones-metalicas',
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
      'Extrusiones Metálicas',
      `Failed brandLabel for ${variant}`
    );
  }

  assert.equal(normalizeCatalogBrand('Herralum 2026').brandLabel, 'Herralum');
  assert.equal(normalizeCatalogBrand('Indalum / EuroAlum').brandLabel, 'Indalum');
  assert.equal(normalizeCatalogBrand('Panorama / Cuprum').brandLabel, 'Cuprum');
  assert.equal(normalizeCatalogBrand('Perfiletto').brandLabel, 'Perfiletto');
});

test('normalizeCatalogSearchText and matchesMultiWordCatalogQuery ignore accents and quote marks', () => {
  assert.equal(normalizeCatalogSearchText('Chambrana 3"'), 'chambrana 3');
  assert.equal(normalizeCatalogSearchText('Línea Nacional 2”'), 'linea nacional 2');

  assert.equal(
    matchesMultiWordCatalogQuery(
      ['7826', 'Chambrana', 'Corrediza Serie 3"', 'Línea Nacional', EXTRUSIONES_CANONICAL_BRAND_LABEL],
      'Chambrana 3"'
    ),
    true
  );

  assert.equal(
    matchesMultiWordCatalogQuery(
      ['9073', 'Tapa Bolsa', 'Serie 3"', 'Línea Nacional', 'Extrusiones Metálicas'],
      'linea metalicas 9073'
    ),
    true
  );

  assert.equal(
    matchesMultiWordCatalogQuery(
      ['7826', 'Chambrana', 'Corrediza Serie 3"', 'Línea Nacional', 'Extrusiones Metálicas'],
      'Chambrana 2"'
    ),
    false
  );
});

test('buildUnifiedCatalogItems preserves ALL Firestore docs (including extrucciones-metalicas) and populates all 4 Step-1 categories', () => {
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
      imagenDataUrl: SAMPLE_CROPPED_IMG,
    },
    {
      docId: 'extrucciones-metalicas_9999',
      marca: 'extrucciones-metalicas',
      clave: '9999',
      nombre: 'Perfil Especial Guardado',
      serie: 'Serie 2"',
      imagenDataUrl: SAMPLE_CROPPED_IMG,
    },
  ];

  const cloudHerrajes: CloudCatalogHerrajeDoc[] = [
    {
      docId: 'herralum_h-901',
      marca: 'Herralum',
      clave: 'H-901',
      nombre: 'Carretilla Doble Reforzada',
      categoria: 'herrajes',
      familia: 'Carretillas',
      presentacion: 'Par',
      aplicacion: 'Corrediza Serie 3"',
      imagenDataUrl: SAMPLE_CROPPED_IMG,
    },
    {
      docId: 'sika_sil-100',
      marca: 'Sika',
      clave: 'SIL-100',
      nombre: 'Silicón Neutro Transparente',
      categoria: 'silicones',
      presentacion: 'Cartucho 300 ml',
      imagenDataUrl: SAMPLE_CROPPED_IMG,
    },
  ];

  const unified = buildUnifiedCatalogItems(OFFICIAL_CATALOG_2026, cloudPerfiles, cloudHerrajes);

  // All 4 main categories exist and have items
  assert.equal(CATALOG_MAIN_CATEGORIES.length, 4);
  const counts = buildMainCategoryCounts(unified);
  assert.ok(counts.perfiles > 0, 'Perfiles debe tener piezas');
  assert.ok(counts.herrajes > 0, 'Herrajes debe tener piezas');
  assert.ok(counts.selladores_viniles_mallas > 0, 'Selladores/Viniles/Mallas debe tener piezas');
  assert.ok(counts.vidrios_bano > 0, 'Vidrios y Baño debe tener piezas');

  // Saved Firestore doc with misspelled brand is NOT hidden — it appears under Extrusiones Metálicas
  const rescued = unified.find((it) => it.clave === '9999');
  assert.ok(rescued, 'No se debe ocultar la pieza 9999 guardada en Firestore');
  assert.equal(rescued.brandId, EXTRUSIONES_CANONICAL_BRAND_ID);
  assert.equal(rescued.brandLabel, 'Extrusiones Metálicas');
  assert.equal(rescued.mainCategory, 'perfiles');

  // Cloud silicone goes into selladores_viniles_mallas
  const silicone = unified.find((it) => it.clave === 'SIL-100');
  assert.ok(silicone);
  assert.equal(silicone.mainCategory, 'selladores_viniles_mallas');
  assert.equal(silicone.subfamilia, 'Selladores y Silicones');
});

test('Step 2 brands and Step 3 subfamilias dynamically scope to selected category and global search spans all categories', () => {
  const cloudHerrajes: CloudCatalogHerrajeDoc[] = [
    {
      docId: 'sika_sil-200',
      marca: 'Sika',
      clave: 'SIL-200',
      nombre: 'Sellador Acrílico Profesional',
      categoria: 'selladores',
      imagenDataUrl: SAMPLE_CROPPED_IMG,
    },
  ];
  const unified = buildUnifiedCatalogItems(OFFICIAL_CATALOG_2026, [], cloudHerrajes);

  // Step 2: Sika appears in selladores_viniles_mallas, NOT in perfiles
  const perfilBrands = buildBrandsForCategory(unified, 'perfiles');
  const selladorBrands = buildBrandsForCategory(unified, 'selladores_viniles_mallas');
  assert.equal(perfilBrands.some((b) => b.nombre === 'Sika'), false);
  assert.equal(selladorBrands.some((b) => b.nombre === 'Sika'), true);

  // Step 2: Only one canonical Extrusiones Metálicas brand entry
  const extBrands = perfilBrands.filter((b) => b.id === EXTRUSIONES_CANONICAL_BRAND_ID);
  assert.equal(extBrands.length, 1);
  assert.equal(extBrands[0].nombre, 'Extrusiones Metálicas');

  // Step 3: Dynamic subfamilias for perfiles vs herrajes
  const perfilChips = buildSubfamiliasForSelection(unified, 'perfiles', 'all');
  assert.ok(perfilChips.some((c) => c.label === 'Serie 3"' || c.label === 'Bolsa'));

  const herrajeChips = buildSubfamiliasForSelection(unified, 'herrajes', 'all');
  assert.ok(herrajeChips.some((c) => c.label === 'Carretillas'));
  assert.ok(herrajeChips.some((c) => c.label === 'Chapas'));

  // Guided filter respects Step 1 + Step 2 + Step 3
  const onlyCarretillas = filterGuidedCatalog({
    items: unified,
    mainCategory: 'herrajes',
    brandId: 'all',
    subfamilia: 'Carretillas',
    globalQuery: '',
  });
  assert.ok(onlyCarretillas.length > 0);
  assert.ok(onlyCarretillas.every((it) => it.mainCategory === 'herrajes' && it.subfamilia === 'Carretillas'));

  // Global search finds Sika even when active Step 1 is perfiles
  const globalRes = filterGuidedCatalog({
    items: unified,
    mainCategory: 'perfiles',
    brandId: EXTRUSIONES_CANONICAL_BRAND_ID,
    subfamilia: 'Bolsa',
    globalQuery: 'sellador acrilico sika',
  });
  assert.equal(globalRes.some((it) => it.clave === 'SIL-200'), true);

  // Backwards-compatible filterUnifiedCatalog still works cleanly
  const compat = filterUnifiedCatalog({
    items: unified,
    brandId: 'all',
    query: 'SIL-200',
  });
  assert.equal(compat.length, 1);
});

test('planCatalogCollectionCleanup normalizes brands, keeps richest duplicate (cropped image + measures), backfills missing fields, and formats exact summary', () => {
  const plan = planCatalogCollectionCleanup({
    collectionType: 'perfiles',
    nowMs: 1730000000000,
    docs: [
      // Duplicate group 1: EXTMET incomplete (no image) vs extrucciones-metalicas (with cropped image + measures) vs Extrusiones Metálicas (no image, has price)
      {
        docId: 'extmet_7826',
        data: {
          docId: 'extmet_7826',
          marca: 'EXTMET',
          clave: '7826',
          nombre: 'Chambrana',
          updatedAt: 1700000000000,
        },
      },
      {
        docId: 'extrucciones-metalicas_7826',
        data: {
          docId: 'extrucciones-metalicas_7826',
          marca: 'extrucciones-metalicas',
          clave: '7826',
          nombre: 'Chambrana Bolsa 3"',
          anchoPulg: '3"',
          anchoMm: 76.2,
          altoPulg: '1 1/2"',
          altoMm: 38.1,
          imagenDataUrl: SAMPLE_CROPPED_IMG,
          updatedAt: 1710000000000,
        },
      },
      {
        docId: 'extrusiones-metalicas_7826_copy',
        data: {
          docId: 'extrusiones-metalicas_7826_copy',
          marca: 'Extrusiones Metálicas',
          clave: '7826',
          nombre: 'Chambrana 3"',
          precio: 540,
          serie: 'Serie 3"',
          updatedAt: 1720000000000,
        },
      },
      // Singleton needing only brand normalization
      {
        docId: 'herralum_2004',
        data: {
          docId: 'herralum_2004',
          marca: 'Herralum 2026',
          clave: '2004',
          nombre: 'Perfil Guía',
          imagenDataUrl: SAMPLE_CROPPED_IMG,
          updatedAt: 1715000000000,
        },
      },
      // Already clean singleton (should NOT trigger update or delete)
      {
        docId: 'cuprum_1401',
        data: {
          docId: 'cuprum_1401',
          marca: 'Cuprum',
          clave: '1401',
          nombre: 'Marco Serie 1400',
          imagenDataUrl: SAMPLE_CROPPED_IMG,
          updatedAt: 1715000000000,
        },
      },
    ],
  });

  // 2 duplicates deleted from group 7826
  assert.equal(plan.duplicadosEliminados, 2);
  assert.deepEqual(plan.deletes.sort(), ['extmet_7826', 'extrusiones-metalicas_7826_copy']);

  // Winner of group 7826 is the one with cropped image + dimensions
  const winnerUpdate = plan.updates.find((u) => u.docId === 'extrucciones-metalicas_7826');
  assert.ok(winnerUpdate, 'El ganador con imagen y medidas debe conservarse y normalizarse');
  assert.equal(winnerUpdate.payload.docId, 'extrucciones-metalicas_7826');
  assert.equal(winnerUpdate.payload.marca, 'Extrusiones Metálicas');
  // Backfilled price and serie from duplicate copy!
  assert.equal(winnerUpdate.payload.precio, 540);
  assert.equal(winnerUpdate.payload.serie, 'Serie 3"');

  // Herralum 2026 normalized to Herralum
  const herralumUpdate = plan.updates.find((u) => u.docId === 'herralum_2004');
  assert.ok(herralumUpdate);
  assert.equal(herralumUpdate.payload.marca, 'Herralum');

  // Already clean Cuprum doc untouched
  assert.equal(plan.updates.some((u) => u.docId === 'cuprum_1401'), false);

  // Summary format matches required copy
  assert.equal(
    formatCatalogCleanupSummary({
      duplicadosEliminados: plan.duplicadosEliminados,
      marcasUnificadas: plan.marcasUnificadas,
    }),
    `✅ Limpieza lista: ${plan.duplicadosEliminados} duplicados eliminados, ${plan.marcasUnificadas} marcas unificadas`
  );
});

test('public catalog mode excludes generic local example pieces and hides items without valid cropped images', () => {
  const validWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const cloudPerfiles: CloudCatalogPerfilDoc[] = [
    {
      docId: 'extrusiones-metalicas_9073',
      marca: 'Extrusiones Metálicas',
      clave: '9073',
      nombre: 'Bolsa Serie 3"',
      serie: '3"',
      recorteUrl: validWebp,
    },
    {
      docId: 'indalum_sin_img',
      marca: 'Indalum',
      clave: '8888',
      nombre: 'Perfil sin imagen',
      serie: '2"',
    },
  ];
  const cloudHerrajes: CloudCatalogHerrajeDoc[] = [
    {
      docId: 'herralum_2035',
      marca: 'Herralum',
      clave: '2035',
      nombre: 'Bisagra Hidráulica',
      familia: 'Bisagras',
      categoria: 'herrajes',
      recorteUrl: validWebp,
    },
    {
      docId: 'herralum_sin_img',
      marca: 'Herralum',
      clave: '9999',
      nombre: 'Herraje sin recorte',
      familia: 'Bisagras',
      categoria: 'herrajes',
      recorteUrl: '',
    },
  ];

  const publicItems = buildUnifiedCatalogItems([], cloudPerfiles, cloudHerrajes, {
    includeWorkshopBase: false,
    includeGlassBase: false,
    includeHerrajesBase: false,
    requireValidImage: true,
  });

  assert.equal(publicItems.length, 2);
  assert.deepEqual(
    publicItems.map((i) => i.clave).sort(),
    ['2035', '9073']
  );
  assert.equal(publicItems.every((i) => Boolean(i.recorteUrl)), true);
  assert.equal(publicItems.some((i) => i.clave === '8888' || i.clave === '9999'), false);
});

