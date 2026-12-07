import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCatalogGlobalItemDocId,
  buildCatalogGlobalItemPayload,
  buildCatalogGlobalMetaPayload,
  CATALOG_GLOBAL_COLLECTION,
  CATALOG_GLOBAL_META_DOC_ID,
  CATALOG_VERSION_STORAGE_KEY,
  computeNextCatalogVersion,
  DEFAULT_CATALOG_VERSION,
  formatCatalogVersionBadge,
  hydrateGlobalCatalogDoc,
  parseCatalogVersionNumber,
  resolveCatalogItemImageSrc,
  shouldDownloadGlobalCatalog,
} from './catalogGlobalLogic';
import { buildUnifiedCatalogItems } from './catalogFilterHelpers';
import { APP_VERSION } from './alumineroLogic';

const ROOT = process.cwd();

test('parseCatalogVersionNumber handles numeric, v-prefixed, and semver values', () => {
  assert.equal(parseCatalogVersionNumber(43), 43);
  assert.equal(parseCatalogVersionNumber('43'), 43);
  assert.equal(parseCatalogVersionNumber('v44'), 44);
  assert.equal(parseCatalogVersionNumber('Catálogo v45'), 45);
  assert.equal(parseCatalogVersionNumber('1.0.43'), 43);
  assert.equal(parseCatalogVersionNumber(''), 0);
  assert.equal(parseCatalogVersionNumber(null), 0);
});

test('computeNextCatalogVersion unsticks v42 -> v43 and auto-increments versionActual + 1', () => {
  assert.equal(DEFAULT_CATALOG_VERSION, 43);
  // Stuck at v42 or fresh cloud -> jumps straight to 43
  assert.equal(computeNextCatalogVersion(0, 0), 43);
  assert.equal(computeNextCatalogVersion(42, 42), 43);
  assert.equal(computeNextCatalogVersion(0, 42), 43);
  // Already at v43 -> next publish increments to v44, then v45
  assert.equal(computeNextCatalogVersion(43, 43), 44);
  assert.equal(computeNextCatalogVersion(44, 43), 45);
  assert.equal(computeNextCatalogVersion(43, 46), 47);
});

test('shouldDownloadGlobalCatalog triggers auto-download whenever cloudVersion > alumpro_catalog_version', () => {
  assert.equal(CATALOG_VERSION_STORAGE_KEY, 'alumpro_catalog_version');
  assert.equal(
    shouldDownloadGlobalCatalog({ cloudVersion: 43, localVersion: 42, hasCachedItems: true }),
    true
  );
  assert.equal(
    shouldDownloadGlobalCatalog({ cloudVersion: 44, localVersion: 43, hasCachedItems: true }),
    true
  );
  assert.equal(
    shouldDownloadGlobalCatalog({ cloudVersion: 43, localVersion: 0, hasCachedItems: false }),
    true
  );
  assert.equal(
    shouldDownloadGlobalCatalog({ cloudVersion: 43, localVersion: 43, hasCachedItems: false }),
    true
  );
  assert.equal(
    shouldDownloadGlobalCatalog({ cloudVersion: 43, localVersion: 43, hasCachedItems: true }),
    false
  );
});

test('resolveCatalogItemImageSrc gives absolute priority to real crops (recorteUrl / imageUrl / imagenDataUrl) over custom/SVG', () => {
  const webpCrop = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const cdnCrop = 'https://cdn.example.com/crops/perfil-7826.webp';
  const legacyData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
  const workshopPhoto = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQ==';

  // recorteUrl wins over everything else
  assert.equal(
    resolveCatalogItemImageSrc(
      { recorteUrl: webpCrop, imageUrl: cdnCrop, imagenDataUrl: legacyData },
      workshopPhoto
    ),
    webpCrop
  );

  // imageUrl wins if recorteUrl is missing or broken
  assert.equal(
    resolveCatalogItemImageSrc(
      { recorteUrl: webpCrop, imageUrl: cdnCrop, imagenDataUrl: legacyData },
      workshopPhoto,
      new Set([webpCrop])
    ),
    cdnCrop
  );

  // imagenDataUrl wins over workshop photo
  assert.equal(
    resolveCatalogItemImageSrc({ imagenDataUrl: legacyData }, workshopPhoto),
    legacyData
  );

  // Falls back to null (SVG fallback) only when no valid non-broken image exists
  assert.equal(resolveCatalogItemImageSrc({}, undefined), null);
  assert.equal(resolveCatalogItemImageSrc({ recorteUrl: 'not-an-image' }), null);
});

test('buildCatalogGlobalItemPayload and hydrateGlobalCatalogDoc preserve WebP crop and schema compliance', () => {
  const webpCrop = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const docId = buildCatalogGlobalItemDocId('perfil', 'Extrusiones Metálicas', '7826');
  assert.match(docId, /^[a-zA-Z0-9_-]{3,128}$/);
  assert.notEqual(docId, CATALOG_GLOBAL_META_DOC_ID);

  const payload = buildCatalogGlobalItemPayload(
    {
      itemType: 'perfil',
      marca: 'Extrusiones Metálicas',
      clave: '7826',
      nombre: 'Riel Superior 3"',
      serie: '3"',
      recorteUrl: webpCrop,
      anchoMm: 76.2,
    },
    43,
    1700000000000
  );

  assert.equal(payload.docId, docId);
  assert.equal(payload.docType, 'item');
  assert.equal(payload.itemType, 'perfil');
  assert.equal(payload.catalogVersion, 43);
  assert.equal(payload.recorteUrl, webpCrop);
  assert.equal(payload.imagenDataUrl, undefined);

  const hydrated = hydrateGlobalCatalogDoc(docId, payload);
  assert.ok(hydrated && hydrated.kind === 'perfil');
  assert.equal(hydrated.doc.recorteUrl, webpCrop);
  assert.equal(hydrated.doc.imageUrl, webpCrop);
  assert.equal(hydrated.doc.imagenDataUrl, webpCrop);

  // Cross-attaches real crop into unified catalog
  const unified = buildUnifiedCatalogItems([], [hydrated.doc], [], {
    includeWorkshopBase: false,
    includeGlassBase: false,
    includeHerrajesBase: false,
  });
  assert.equal(unified.length, 1);
  assert.equal(unified[0].recorteUrl, webpCrop);
  assert.equal(unified[0].imageUrl, webpCrop);
});

test('buildCatalogGlobalMetaPayload produces valid catalog_meta document', () => {
  const meta = buildCatalogGlobalMetaPayload({
    version: 44,
    totalItems: 120,
    totalWithImages: 85,
    publishedByEmail: 'admin@example.com',
    nowMs: 1700000001000,
  });
  assert.equal(meta.docId, 'catalog_meta');
  assert.equal(meta.docType, 'meta');
  assert.equal(meta.version, 44);
  assert.equal(meta.totalItems, 120);
  assert.equal(meta.totalWithImages, 85);
  assert.equal(formatCatalogVersionBadge(meta.version), 'Catálogo v44');
});

test('project files reflect unstuck v43 catalog, sw.js v1.0.52, and catalogo_global rules', () => {
  assert.equal(APP_VERSION, '1.0.43');
  assert.equal(CATALOG_GLOBAL_COLLECTION, 'catalogo_global');

  const officialJson = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public/catalogos/catalogos-oficiales.json'), 'utf8')
  ) as { catalogVersion?: number; globalCollection?: string };
  assert.equal(officialJson.catalogVersion, 43);
  assert.equal(officialJson.globalCollection, 'catalogo_global');

  const swContent = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(swContent, /const APP_VERSION = '1\.0\.52';/);

  const rulesContent = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  assert.match(rulesContent, /match \/catalogo_global\/\{docId\}/);
});
