import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCatalogGlobalItemDocId,
  buildCatalogGlobalItemPayload,
  buildCatalogGlobalMetaPayload,
  buildUpdatedOfficialCatalogJsonPayload,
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
import {
  incrementAndSaveCatalogVersion,
  loadLocalCatalogVersion,
} from './storageHelpers';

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

test('buildCatalogGlobalItemPayload and hydrateGlobalCatalogDoc preserve WebP crop, publico=true, and schema compliance', () => {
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
  assert.equal(payload.publico, true);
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

test('buildCatalogGlobalMetaPayload produces valid public catalog_meta document', () => {
  const meta = buildCatalogGlobalMetaPayload({
    version: 44,
    totalItems: 120,
    totalWithImages: 85,
    publishedByEmail: 'admin@example.com',
    nowMs: 1700000001000,
  });
  assert.equal(meta.docId, 'catalog_meta');
  assert.equal(meta.docType, 'meta');
  assert.equal(meta.publico, true);
  assert.equal(meta.version, 44);
  assert.equal(meta.totalItems, 120);
  assert.equal(meta.totalWithImages, 85);
  assert.equal(formatCatalogVersionBadge(meta.version), 'Catálogo v44');
});

test('buildUpdatedOfficialCatalogJsonPayload preserves official marcas and embeds global crops backup', () => {
  const webpCrop = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const payload = buildUpdatedOfficialCatalogJsonPayload({
    baseJson: {
      catalogVersion: 42,
      marcas: [{ id: 'cuprum', nombre: 'Cuprum' }],
    },
    catalogVersion: 44,
    perfiles: [
      {
        docId: 'perfil_cuprum_7826',
        marca: 'Cuprum',
        clave: '7826',
        nombre: 'Riel Superior 3"',
        recorteUrl: webpCrop,
      },
    ],
    herrajes: [
      {
        docId: 'herraje_herralum_101',
        marca: 'Herralum',
        clave: '101',
        nombre: 'Jaladera H',
      },
    ],
    nowMs: 1700000005000,
  });

  assert.equal(payload.catalogVersion, 44);
  assert.equal(payload.globalCollection, 'catalogo_global');
  assert.equal(payload.publico, true);
  assert.equal(payload.resumenGlobal.totalItems, 2);
  assert.equal(payload.resumenGlobal.totalRecortesWebp, 1);
  assert.equal(payload.catalogoGlobal.perfiles.length, 1);
  assert.equal(payload.catalogoGlobal.perfiles[0].publico, true);
  assert.equal(payload.catalogoGlobal.perfiles[0].recorteUrl, webpCrop);
  assert.equal(payload.catalogoGlobal.herrajes.length, 1);
  assert.deepEqual(payload.marcas, [{ id: 'cuprum', nombre: 'Cuprum' }]);
});

test('incrementAndSaveCatalogVersion in storageHelpers unsticks v42 -> v43 -> v44 and persists publico=true', async () => {
  const store = new Map<string, string>([[CATALOG_VERSION_STORAGE_KEY, '42']]);
  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };

  try {
    let remoteState = { version: 42, totalItems: 10, totalWithImages: 5 };
    const writes: Array<Record<string, unknown>> = [];

    const first = await incrementAndSaveCatalogVersion({
      totalItems: 25,
      totalWithImages: 18,
      publishedByEmail: 'admin@example.com',
      nowMs: 1700000100000,
      readRemoteMeta: async () => remoteState,
      writeRemoteMeta: async (meta) => {
        writes.push({ ...meta });
        remoteState = {
          version: meta.version,
          totalItems: meta.totalItems,
          totalWithImages: meta.totalWithImages,
        };
      },
    });

    assert.equal(first.previousVersion, 42);
    assert.equal(first.version, 43);
    assert.equal(first.meta.publico, true);
    assert.equal(loadLocalCatalogVersion(), 43);
    assert.equal(store.get(CATALOG_VERSION_STORAGE_KEY), '43');

    const second = await incrementAndSaveCatalogVersion({
      totalItems: 26,
      totalWithImages: 20,
      publishedByEmail: 'admin@example.com',
      nowMs: 1700000200000,
      readRemoteMeta: async () => remoteState,
      writeRemoteMeta: async (meta) => {
        writes.push({ ...meta });
        remoteState = {
          version: meta.version,
          totalItems: meta.totalItems,
          totalWithImages: meta.totalWithImages,
        };
      },
    });

    assert.equal(second.previousVersion, 43);
    assert.equal(second.version, 44);
    assert.equal(second.meta.publico, true);
    assert.equal(loadLocalCatalogVersion(), 44);
    assert.equal(writes.length, 2);
    assert.equal(writes[0].version, 43);
    assert.equal(writes[1].version, 44);
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
    }
  }
});

test('project files reflect synchronized APP_VERSION v1.0.63 in app and sw.js, and catalogo_global rules with publico', () => {
  assert.equal(APP_VERSION, '1.0.63');
  assert.equal(CATALOG_GLOBAL_COLLECTION, 'catalogo_global');

  const officialJson = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public/catalogos/catalogos-oficiales.json'), 'utf8')
  ) as { catalogVersion?: number; globalCollection?: string };
  assert.equal(officialJson.catalogVersion, 43);
  assert.equal(officialJson.globalCollection, 'catalogo_global');

  const swContent = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(swContent, new RegExp(`const APP_VERSION = '${APP_VERSION.replace(/\./g, '\\.')}';`));

  const rulesContent = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  assert.match(rulesContent, /match \/catalogo_global\/\{docId\}/);
  assert.match(rulesContent, /'publico'/);
});
