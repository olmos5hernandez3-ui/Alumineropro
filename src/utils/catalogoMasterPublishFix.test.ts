import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { isCatalogResidueDoc } from './catalogImporterLogic';
import {
  buildCatalogoMasterDocPayload,
  MAX_CATALOGO_MASTER_BYTES,
  MAX_CATALOGO_MASTER_JSON_CHARS,
  parseCatalogoMasterDoc,
} from './catalogoMasterLogic';
import type { CloudCatalogHerrajeDoc, CloudCatalogPerfilDoc } from './catalogFilterHelpers';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('1. catalogCloudService has zero always-truthy if (isCatalogResidueDoc(...)) calls without .isResidue', () => {
  const src = readRepoFile('src/utils/catalogCloudService.ts');

  // Catch any direct truthiness check on the object returned by isCatalogResidueDoc(...)
  assert.doesNotMatch(
    src,
    /if\s*\(\s*isCatalogResidueDoc\([^)]*\)\s*\)/,
    'isCatalogResidueDoc(...) returns an object and must NEVER be used directly as an if condition'
  );

  // Confirm publishGlobalCatalogAndImages checks ?.isResidue
  const publishStart = src.indexOf('export async function publishGlobalCatalogAndImages');
  const publishEnd = src.indexOf('export async function downloadUpdatedOfficialCatalogJson', publishStart);
  assert.ok(publishStart >= 0 && publishEnd > publishStart);
  const publishBody = src.slice(publishStart, publishEnd);

  const residueMatches = publishBody.match(/isCatalogResidueDoc\([^)]*\)\?\.isResidue/g) || [];
  assert.ok(
    residueMatches.length >= 2,
    `Expected at least 2 isCatalogResidueDoc(...)?.isResidue checks in publishGlobalCatalogAndImages, found ${residueMatches.length}`
  );
});

test('2. publishGlobalCatalogAndImages reads source collections catalogo_perfiles and catalogo_herrajes unconditionally before saveCatalogoMasterDoc', () => {
  const src = readRepoFile('src/utils/catalogCloudService.ts');
  const publishStart = src.indexOf('export async function publishGlobalCatalogAndImages');
  const publishEnd = src.indexOf('export async function downloadUpdatedOfficialCatalogJson', publishStart);
  assert.ok(publishStart >= 0 && publishEnd > publishStart);
  const publishBody = src.slice(publishStart, publishEnd);

  const perfilesReadIdx = publishBody.indexOf('collection(db, CATALOG_PERFILES_COLLECTION)');
  const herrajesReadIdx = publishBody.indexOf('collection(db, CATALOG_HERRAJES_COLLECTION)');
  const saveMasterIdx = publishBody.indexOf('saveCatalogoMasterDoc(');
  const legacyEmptyGuardIdx = publishBody.indexOf('existingGlobal.perfiles.length === 0');

  assert.ok(perfilesReadIdx > 0, 'publishGlobalCatalogAndImages must read CATALOG_PERFILES_COLLECTION');
  assert.ok(herrajesReadIdx > 0, 'publishGlobalCatalogAndImages must read CATALOG_HERRAJES_COLLECTION');
  assert.ok(saveMasterIdx > perfilesReadIdx, 'CATALOG_PERFILES_COLLECTION must be read before saveCatalogoMasterDoc');
  assert.ok(saveMasterIdx > herrajesReadIdx, 'CATALOG_HERRAJES_COLLECTION must be read before saveCatalogoMasterDoc');
  assert.ok(
    legacyEmptyGuardIdx === -1 || (perfilesReadIdx < legacyEmptyGuardIdx && herrajesReadIdx < legacyEmptyGuardIdx),
    'Source collection reads must run BEFORE any empty-master legacy guard so existing catalogo_master is rebuilt with all active perfiles'
  );
});

test('3. End-user single-document read architecture remains intact (fetchCloudCatalogPerfiles, fetchCloudCatalogHerrajes, fetchGlobalCatalogSnapshot)', () => {
  const src = readRepoFile('src/utils/catalogCloudService.ts');
  for (const fnName of [
    'fetchCloudCatalogPerfiles',
    'fetchCloudCatalogHerrajes',
    'fetchGlobalCatalogSnapshot',
  ]) {
    const start = src.indexOf(`export async function ${fnName}`);
    assert.ok(start >= 0, `Expected ${fnName}`);
    const nextExport = src.indexOf('\nexport ', start + 20);
    const body = src
      .slice(start, nextExport > start ? nextExport : start + 2000)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');

    assert.ok(
      body.includes('fetchCatalogoMasterDoc('),
      `${fnName} must continue reading from config/catalogo_master via fetchCatalogoMasterDoc`
    );
    assert.ok(
      !body.includes('getDocs(') && !body.includes('getDocsFromServer('),
      `${fnName} must NOT scan full collections on end-user opens`
    );
  }
});

test('4. Filtering 221 valid cloud profiles + residue docs with isCatalogResidueDoc(d)?.isResidue packs all 221 into config/catalogo_master with versionActual & updatedAt', () => {
  const validImg = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const rawPerfiles: Array<{ id: string; data: Record<string, unknown> }> = [];

  for (let i = 0; i < 221; i += 1) {
    rawPerfiles.push({
      id: `extrusiones-metalicas_${1000 + i}`,
      data: {
        docId: `extrusiones-metalicas_${1000 + i}`,
        marca: 'Extrusiones Metálicas',
        clave: `${1000 + i}`,
        nombre: `Perfil Aluminio ${1000 + i}`,
        serie: 'Serie 3"',
        linea: 'Línea Nacional',
        imagenDataUrl: validImg,
      },
    });
  }

  // Add 3 residue docs that MUST be filtered out
  rawPerfiles.push(
    {
      id: 'extrusiones-metalicas_bad_no_img',
      data: { marca: 'Extrusiones Metálicas', clave: 'BAD1', nombre: 'Perfil sin imagen', imagenDataUrl: '' },
    },
    {
      id: 'extrusiones-metalicas_bad_no_name',
      data: { marca: 'Extrusiones Metálicas', clave: 'BAD2', nombre: 'Sin nombre', imagenDataUrl: validImg },
    },
    {
      id: 'extrucciones-metalicas_9999',
      data: { marca: 'Extrucciones Metálicas', clave: '9999', nombre: 'Perfil mal escrito', imagenDataUrl: validImg },
    }
  );

  const filteredPerfiles: CloudCatalogPerfilDoc[] = [];
  for (const entry of rawPerfiles) {
    const d = entry.data;
    const docForCheck = {
      ...d,
      docId: String(d.docId || entry.id),
      imagenDataUrl: d.imagenDataUrl ?? d.recorteUrl ?? d.imageUrl,
    };
    if (isCatalogResidueDoc(docForCheck)?.isResidue) continue;
    filteredPerfiles.push({
      docId: String(d.docId || entry.id),
      marca: String(d.marca || 'Proveedor'),
      clave: String(d.clave || ''),
      nombre: String(d.nombre || ''),
      serie: typeof d.serie === 'string' ? d.serie : undefined,
      linea: typeof d.linea === 'string' ? d.linea : undefined,
      recorteUrl: typeof d.imagenDataUrl === 'string' ? d.imagenDataUrl : undefined,
      sourceCollection: 'catalogo_perfiles',
    });
  }

  assert.equal(filteredPerfiles.length, 221, 'All 221 valid cloud profiles must pass isCatalogResidueDoc()?.isResidue');

  const herrajes: CloudCatalogHerrajeDoc[] = [
    {
      docId: 'herralum_1040',
      marca: 'Herralum',
      clave: '1040',
      nombre: 'Carretilla doble balero',
      categoria: 'herrajes',
      recorteUrl: validImg,
    },
  ];

  const publishedAt = 1797903600000;
  const masterPayload = buildCatalogoMasterDocPayload({
    versionActual: 50,
    updatedAt: publishedAt,
    perfiles: filteredPerfiles,
    herrajes,
    formulas: [],
    publishedByEmail: 'olmos5hernandez3@gmail.com',
  });

  assert.equal(masterPayload.versionActual, 50);
  assert.equal(masterPayload.updatedAt, publishedAt);
  assert.equal(masterPayload.totalPerfiles, 221);
  assert.equal(masterPayload.totalHerrajes, 1);
  assert.ok(new TextEncoder().encode(masterPayload.catalogoJson).length <= MAX_CATALOGO_MASTER_BYTES);
  assert.ok(masterPayload.catalogoJson.length <= MAX_CATALOGO_MASTER_JSON_CHARS);

  const parsed = parseCatalogoMasterDoc(masterPayload as unknown as Record<string, unknown>);
  assert.ok(parsed);
  assert.equal(parsed.versionActual, 50);
  assert.equal(parsed.updatedAt, publishedAt);
  assert.equal(parsed.perfiles.length, 221);
  assert.equal(parsed.herrajes.length, 1);
  assert.equal(parsed.perfiles[0].sourceCollection, 'catalogo_perfiles');
});
