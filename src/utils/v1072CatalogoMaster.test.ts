import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import {
  buildCatalogoMasterDocPayload,
  CATALOGO_MASTER_COLLECTION,
  CATALOGO_MASTER_DOC_ID,
  CATALOGO_MASTER_PATH,
  MAX_CATALOGO_MASTER_BYTES,
  MAX_CATALOGO_MASTER_JSON_CHARS,
  parseCatalogoMasterDoc,
  preserveCachedImagesOnMasterItems,
} from './catalogoMasterLogic';
import type { CloudCatalogHerrajeDoc, CloudCatalogPerfilDoc } from './catalogFilterHelpers';
import type { DiscountRuleRecord } from './discountRulesLogic';
import {
  calcularDespiece,
  getToleranciasDefaultParaLinea,
  parseAdminUrlShortcut,
  verifyAdminPassword,
  verifyRecoveryPin,
} from './alumineroLogic';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('v1.0.74 version, public/sw.js, Admin Panel credentials and cutting formulas remain intact', () => {
  assert.equal(APP_VERSION, '1.0.74');
  assert.equal(APP_VERSION_LABEL, 'v1.0.74');

  const sw = readRepoFile('public/sw.js');
  assert.match(sw, /^const APP_VERSION = '1\.0\.74';/m);

  const pkg = JSON.parse(readRepoFile('package.json'));
  assert.equal(pkg.version, '1.0.74');

  const manifest = JSON.parse(readRepoFile('public/manifest.json'));
  assert.equal(manifest.version, '1.0.74');

  const html = readRepoFile('index.html');
  assert.ok(html.includes('content="v1.0.74"'));
  assert.ok(html.includes('/sw.js?v=1.0.74'));
  assert.ok(html.includes('aluminero-pro-v1.0.74'));

  // Mandatory Surgical Rule #1: Admin credentials & URL shortcut untouched
  assert.equal(verifyAdminPassword('1983'), true);
  assert.equal(verifyRecoveryPin('Olmos0310'), true);
  assert.equal(parseAdminUrlShortcut('?Admin=OlmosHer1983'), true);

  // Mandatory Surgical Rule #3: Existing cutting formulas untouched
  const res = calcularDespiece({
    linea: '3',
    apertura: 'corrediza',
    anchoCm: 240,
    altoCm: 120,
    cantidad: 1,
    vidrio: 'claro6',
    color: 'natural',
    hojas: 3,
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    tolerancias: getToleranciasDefaultParaLinea('3'),
  });
  assert.ok(res.perfiles.length > 0);
  const rielRow = res.perfiles.find((p) => p.perfilId === 'alumer_7828');
  assert.ok(rielRow);
  assert.equal(rielRow.medidaCm, 237.2);
});

test('buildCatalogoMasterDocPayload + parseCatalogoMasterDoc round-trip perfiles, herrajes, formulas and metadata', () => {
  assert.equal(CATALOGO_MASTER_COLLECTION, 'config');
  assert.equal(CATALOGO_MASTER_DOC_ID, 'catalogo_master');
  assert.equal(CATALOGO_MASTER_PATH, 'config/catalogo_master');

  const perfiles: CloudCatalogPerfilDoc[] = [
    {
      docId: 'alumer_7826',
      marca: 'Alumer',
      clave: '7826',
      nombre: 'Jamba 3"',
      serie: 'Serie 3"',
      linea: 'Nacional 3"',
      rolSistema: 'jamba',
      anchoMm: 76.2,
      altoMm: 28.5,
      recorteUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
      updatedAt: 1760000000000,
    },
  ];
  const herrajes: CloudCatalogHerrajeDoc[] = [
    {
      docId: 'herralum_1040',
      marca: 'Herralum',
      clave: '1040',
      nombre: 'Carretilla doble balero',
      categoria: 'herrajes',
      familia: 'Carretillas',
      presentacion: 'Pieza',
      recorteUrl: 'https://cdn.example.com/herralum-1040.webp',
      updatedAt: 1760000000000,
    },
  ];
  const formulas: DiscountRuleRecord[] = [
    {
      docId: 'nacional_3_corrediza_cerco',
      linea: 'Nacional 3"',
      tipoAbertura: 'corrediza',
      perfil: 'cerco',
      formulaTexto: 'Alto - 4.2 cm',
      descuentoAnchoMm: 0,
      descuentoAltoMm: 42,
      cantidadPiezas: 2,
      activo: true,
      marca: 'Alumer',
    },
  ];

  const payload = buildCatalogoMasterDocPayload({
    versionActual: 47,
    updatedAt: 1760000123456,
    perfiles,
    herrajes,
    formulas,
    publishedByEmail: 'olmos5hernandez3@gmail.com',
  });

  assert.equal(payload.docId, 'catalogo_master');
  assert.equal(payload.publico, true);
  assert.equal(payload.versionActual, 47);
  assert.equal(payload.updatedAt, 1760000123456);
  assert.equal(payload.totalPerfiles, 1);
  assert.equal(payload.totalHerrajes, 1);
  assert.equal(payload.totalFormulas, 1);
  assert.equal(payload.totalItems, 2);
  assert.equal(payload.totalWithImages, 2);
  assert.equal(payload.imagesOmittedForSizeLimit, 0);
  assert.equal(payload.publishedByEmail, 'olmos5hernandez3@gmail.com');

  const parsed = parseCatalogoMasterDoc(payload as unknown as Record<string, unknown>);
  assert.ok(parsed);
  assert.equal(parsed.versionActual, 47);
  assert.equal(parsed.updatedAt, 1760000123456);
  assert.equal(parsed.perfiles.length, 1);
  assert.equal(parsed.herrajes.length, 1);
  assert.equal(parsed.formulas.length, 1);
  assert.equal(parsed.perfiles[0].clave, '7826');
  assert.equal(parsed.perfiles[0].recorteUrl, perfiles[0].recorteUrl);
  assert.equal(parsed.herrajes[0].clave, '1040');
  assert.equal(parsed.herrajes[0].recorteUrl, 'https://cdn.example.com/herralum-1040.webp');
  assert.equal(parsed.formulas[0].docId, 'nacional_3_corrediza_cerco');
  assert.equal(parsed.formulas[0].descuentoAltoMm, 42);
});

test('1,547+ items with heavy inline images fit safely inside single Firestore doc (< 880 KB) without losing any item or formula', () => {
  const bigInlineImg = `data:image/webp;base64,${'A'.repeat(1600)}`;
  const smallInlineImg = `data:image/webp;base64,${'B'.repeat(200)}`;
  const perfiles: CloudCatalogPerfilDoc[] = [];
  const herrajes: CloudCatalogHerrajeDoc[] = [];

  for (let i = 0; i < 1200; i += 1) {
    perfiles.push({
      docId: `cuprum_p${i}`,
      marca: 'Cuprum',
      clave: `P-${i}`,
      nombre: `Perfil Técnico ${i}`,
      linea: 'Serie 70',
      recorteUrl: i < 400 ? bigInlineImg : i < 700 ? smallInlineImg : 'https://cdn.example.com/p.webp',
    });
  }
  for (let i = 0; i < 347; i += 1) {
    herrajes.push({
      docId: `herralum_h${i}`,
      marca: 'Herralum',
      clave: `H-${i}`,
      nombre: `Herraje ${i}`,
      categoria: 'herrajes',
      recorteUrl: i < 150 ? bigInlineImg : 'https://cdn.example.com/h.webp',
    });
  }
  const formulas: DiscountRuleRecord[] = [
    {
      docId: 'serie_70_corrediza_jamba',
      linea: 'Serie 70',
      tipoAbertura: 'corrediza',
      perfil: 'jamba',
      formulaTexto: 'Alto - 0 cm',
      descuentoAnchoMm: 0,
      descuentoAltoMm: 0,
      cantidadPiezas: 2,
      activo: true,
    },
  ];

  const payload = buildCatalogoMasterDocPayload({
    versionActual: 48,
    updatedAt: 1760000999000,
    perfiles,
    herrajes,
    formulas,
  });

  const utf8Bytes = new TextEncoder().encode(payload.catalogoJson).length;
  assert.ok(
    utf8Bytes <= MAX_CATALOGO_MASTER_BYTES,
    `Expected UTF-8 bytes (${utf8Bytes}) <= ${MAX_CATALOGO_MASTER_BYTES}`
  );
  assert.ok(payload.catalogoJson.length <= MAX_CATALOGO_MASTER_JSON_CHARS);
  assert.equal(payload.totalPerfiles, 1200);
  assert.equal(payload.totalHerrajes, 347);
  assert.equal(payload.totalItems, 1547);
  assert.equal(payload.totalFormulas, 1);
  assert.ok(payload.imagesOmittedForSizeLimit > 0);

  const parsed = parseCatalogoMasterDoc(payload as unknown as Record<string, unknown>);
  assert.ok(parsed);
  assert.equal(parsed.perfiles.length, 1200);
  assert.equal(parsed.herrajes.length, 347);
  assert.equal(parsed.formulas.length, 1);

  // External https:// URLs are never stripped
  assert.equal(parsed.perfiles[900].recorteUrl, 'https://cdn.example.com/p.webp');
  assert.equal(parsed.herrajes[250].recorteUrl, 'https://cdn.example.com/h.webp');

  // Local IndexedDB image preservation restores any stripped inline crop
  const restored = preserveCachedImagesOnMasterItems(parsed.perfiles, perfiles);
  assert.equal(restored[0].recorteUrl, bigInlineImg);
});

test('Architecture guarantees 1 single Firestore read (config/catalogo_master) on client devices and admin writes on Publish & Restore', () => {
  const cloudService = readRepoFile('src/utils/catalogCloudService.ts');

  // Single-document master reader uses getDoc(doc(db, CATALOGO_MASTER_COLLECTION, CATALOGO_MASTER_DOC_ID))
  assert.ok(
    cloudService.includes('doc(db, CATALOGO_MASTER_COLLECTION, CATALOGO_MASTER_DOC_ID)'),
    'catalogCloudService must read/write config/catalogo_master via doc()'
  );
  assert.ok(cloudService.includes('export async function saveCatalogoMasterDoc('));
  assert.ok(cloudService.includes('export async function fetchCatalogoMasterDoc('));

  // Verify client sync functions delegate to fetchCatalogoMasterDoc instead of collection getDocs
  const clientFns = [
    'fetchGlobalCatalogVersion',
    'fetchGlobalCatalogSnapshot',
    'fetchCloudCatalogPerfiles',
    'fetchCloudCatalogHerrajes',
    'fetchActiveDiscountRules',
  ];
  for (const fnName of clientFns) {
    const start = cloudService.indexOf(`export async function ${fnName}`);
    assert.ok(start >= 0, `Expected ${fnName} in catalogCloudService.ts`);
    const nextExport = cloudService.indexOf('\nexport ', start + 20);
    const rawBody = cloudService.slice(start, nextExport > start ? nextExport : start + 2000);
    const codeOnly = rawBody
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    assert.ok(
      codeOnly.includes('fetchCatalogoMasterDoc('),
      `${fnName} must read via fetchCatalogoMasterDoc (1 single getDoc)`
    );
    assert.ok(
      !codeOnly.includes('getDocs('),
      `${fnName} must NOT call getDocs() on 1,500+ doc collections`
    );
  }

  // Publish and Restore both persist config/catalogo_master
  const publishStart = cloudService.indexOf('export async function publishGlobalCatalogAndImages');
  const publishEnd = cloudService.indexOf('export async function downloadUpdatedOfficialCatalogJson', publishStart);
  assert.ok(
    cloudService.slice(publishStart, publishEnd).includes('saveCatalogoMasterDoc('),
    'publishGlobalCatalogAndImages must write config/catalogo_master'
  );

  const restoreStart = cloudService.indexOf('export async function restoreCatalogFromBackupJson');
  assert.ok(
    cloudService.slice(restoreStart).includes('saveCatalogoMasterDoc('),
    'restoreCatalogFromBackupJson must write config/catalogo_master'
  );

  // Zero onSnapshot listeners
  assert.ok(!cloudService.includes('onSnapshot('));

  // Firestore rules allow public single-doc get ONLY on config/catalogo_master while protecting config/admin & list
  const rules = readRepoFile('firestore.rules');
  assert.ok(rules.includes('function isValidCatalogoMasterDoc(data)'));
  assert.ok(
    rules.includes("allow get: if isValidId(configId) && (configId == 'catalogo_master' || isAdmin());")
  );
  assert.ok(rules.includes('allow list: if isAdmin();'));
  assert.ok(rules.includes("(configId == 'catalogo_master' && isValidCatalogoMasterDoc(incoming()))"));
});
