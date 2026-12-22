import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildMainCategoryCounts,
  buildUnifiedCatalogItems,
  classifyUnifiedMainCategory,
  computeRawCatalogServerBreakdown,
  formatRawCatalogServerBreakdown,
  inspectRawPerfilDocTags,
  isPerfilDocFromCollectionOrModeA,
  type CloudCatalogHerrajeDoc,
  type CloudCatalogPerfilDoc,
} from './catalogFilterHelpers';
import {
  formatUsersReadOnlyDiagnosticSummary,
  USERS_LIST_DIAGNOSTIC_COLLECTIONS,
  USERS_LIST_LINKED_COLLECTION,
  USERS_LIST_PRIMARY_COLLECTION,
  type UsersReadOnlyDiagnosticReport,
} from './usersReadOnlyDiagnostic';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('1. All 221 profiles from catalogo_perfiles / Mode A classify into Perfiles de Aluminio even without categoria or with uppercase/accent variants and without images', () => {
  const perfiles: CloudCatalogPerfilDoc[] = [];
  const rawRecords: Array<Record<string, unknown>> = [];

  const categoryVariants = [
    undefined,
    '',
    'PERFILES DE ALUMINIO',
    'Perfíl de Alumínio',
    'perfiles_aluminio',
    'ALUMINIO',
    'selladores', // even if mislabeled in catalogo_perfiles, sourceCollection wins
  ];
  const brands = ['Extrusiones Metálicas', 'Cuprum', 'Indalum', 'Perfiletto', 'Aluplast'];
  const seriesList = ['Serie 2"', 'Serie 3"', 'Española 1400', 'Serie 70', 'Eurovent Classic', 'Puerta Batiente'];

  for (let i = 0; i < 221; i += 1) {
    const marca = brands[i % brands.length];
    const serie = seriesList[Math.floor(i / brands.length) % seriesList.length];
    // Intentionally repeat numeric claves across distinct series/lines and brands
    const clave = `${1000 + (i % 15)}`;
    const linea = `${serie} · Variante ${Math.floor(i / 30) + 1}`;
    const doc: CloudCatalogPerfilDoc = {
      docId: `perfil_${i}_${clave}`,
      marca,
      clave,
      nombre: `Perfil Técnico ${i + 1}`,
      serie,
      linea,
      categoria: categoryVariants[i % categoryVariants.length],
      modo: i % 3 === 0 ? 'Modo A: Perfiles de Aluminio' : undefined,
      sourceCollection: 'catalogo_perfiles',
      // Deliberately omit recorteUrl on most items to ensure no silent image-drop
      recorteUrl: i < 10 ? 'https://cdn.example.com/perfil.webp' : undefined,
    };
    perfiles.push(doc);
    rawRecords.push(doc as unknown as Record<string, unknown>);
  }

  const herrajes: CloudCatalogHerrajeDoc[] = [
    {
      docId: 'herralum_1',
      marca: 'Herralum',
      clave: 'H-01',
      nombre: 'Carretilla doble',
      categoria: 'herrajes',
    },
    {
      docId: 'herralum_2',
      marca: 'Herralum',
      clave: 'S-01',
      nombre: 'Silicón estructural neutro',
      categoria: 'selladores',
    },
    {
      docId: 'herralum_3',
      marca: 'Herralum',
      clave: 'B-01',
      nombre: 'Sistema Corredizo Baño Bacalar',
      categoria: 'vidrios_bano',
    },
  ];

  const unified = buildUnifiedCatalogItems([], perfiles, herrajes, {
    includeWorkshopBase: false,
    includeGlassBase: false,
    includeHerrajesBase: false,
    requireValidImage: false,
  });

  const counts = buildMainCategoryCounts(unified);
  assert.equal(counts.perfiles, 221, 'Todos los 221 perfiles deben aparecer en Perfiles de Aluminio');
  assert.equal(counts.herrajes, 1);
  assert.equal(counts.selladores_viniles_mallas, 1);
  assert.equal(counts.vidrios_bano, 1);

  const breakdown = computeRawCatalogServerBreakdown({
    perfilesDocs: perfiles,
    herrajesDocs: herrajes,
    source: 'server',
    detectedPerfilLabels: inspectRawPerfilDocTags(rawRecords),
  });
  assert.equal(breakdown.perfiles, 221);
  assert.equal(breakdown.herrajes, 1);
  assert.equal(breakdown.otros, 2);
  assert.equal(
    formatRawCatalogServerBreakdown(breakdown),
    'Perfiles: 221 · Herrajes: 1 · Otros: 2'
  );
  assert.ok(
    (breakdown.detectedPerfilLabels || []).some((l) => l.includes('categoria:(sin campo)')),
    'Debe reportar documentos sin campo categoria en el diagnóstico de etiquetas'
  );
});

test('2. Profiles sharing the same clave across different serie/linea or different marca are NOT deduplicated away', () => {
  const sharedClaveDocs: CloudCatalogPerfilDoc[] = [
    {
      docId: 'ext_7825_s2',
      marca: 'Extrusiones Metálicas',
      clave: '7825',
      nombre: 'Jamba 2"',
      serie: 'Serie 2"',
      linea: 'Corrediza Serie 2"',
      sourceCollection: 'catalogo_perfiles',
    },
    {
      docId: 'ext_7825_s3',
      marca: 'Extrusiones Metálicas',
      clave: '7825',
      nombre: 'Jamba 3"',
      serie: 'Serie 3"',
      linea: 'Corrediza Serie 3"',
      sourceCollection: 'catalogo_perfiles',
    },
    {
      docId: 'ext_7825_puerta',
      marca: 'Extrusiones Metálicas',
      clave: '7825',
      nombre: 'Marco Bolsa 3"',
      serie: 'Bolsa 3"',
      linea: 'Bolsa 3"',
      sourceCollection: 'catalogo_perfiles',
    },
    {
      docId: 'cuprum_7825_s3',
      marca: 'Cuprum',
      clave: '7825',
      nombre: 'Jamba Cuprum 3"',
      serie: 'Serie 3"',
      linea: 'Corrediza Serie 3"',
      sourceCollection: 'catalogo_perfiles',
    },
  ];

  const unified = buildUnifiedCatalogItems([], sharedClaveDocs, [], {
    includeWorkshopBase: false,
    includeGlassBase: false,
    includeHerrajesBase: false,
    requireValidImage: false,
  });

  assert.equal(
    unified.length,
    4,
    'Los 4 perfiles con clave 7825 en distinta serie/línea o marca deben conservarse sin colapsar'
  );
  assert.ok(unified.every((u) => u.mainCategory === 'perfiles'));
});

test('3. Mode A / profile metadata detection handles uppercase, accents, missing categoria, and hardware-collection spillover', () => {
  assert.equal(isPerfilDocFromCollectionOrModeA({}, 'catalogo_perfiles'), true);
  assert.equal(isPerfilDocFromCollectionOrModeA({ modo: 'MODO A: PERFILES DE ALUMINIO' }), true);
  assert.equal(isPerfilDocFromCollectionOrModeA({ mode: 'perfiles' }), true);
  assert.equal(isPerfilDocFromCollectionOrModeA({ categoria: 'Perfíles de Alumínio' }), true);
  assert.equal(isPerfilDocFromCollectionOrModeA({ tipo: 'PERFIL' }), true);
  assert.equal(isPerfilDocFromCollectionOrModeA({ origen: 'Importador Modo A' }), true);
  assert.equal(isPerfilDocFromCollectionOrModeA({ categoria: 'herrajes' }), false);

  assert.equal(
    classifyUnifiedMainCategory({
      tipo: 'herraje',
      nombre: 'Perfil accidental en colección herrajes',
      modo: 'Modo A: Perfiles de Aluminio',
    }),
    'perfiles'
  );
});

test('4. Read-only users diagnostic formats raw server counts and contains ZERO write/delete Firestore calls', () => {
  assert.equal(USERS_LIST_PRIMARY_COLLECTION, 'usuarios');
  assert.equal(USERS_LIST_LINKED_COLLECTION, 'devices');
  assert.deepEqual(Array.from(USERS_LIST_DIAGNOSTIC_COLLECTIONS), ['usuarios', 'devices', 'users']);

  const report: UsersReadOnlyDiagnosticReport = {
    primaryCollection: 'usuarios',
    linkedCollection: 'devices',
    checkedAt: 1760000000000,
    method: 'getDocsFromServer',
    readOnly: true,
    collections: [
      {
        collectionName: 'usuarios',
        roleLabel: 'Listado principal de usuarios',
        ok: true,
        rawServerCount: 9,
      },
      {
        collectionName: 'devices',
        roleLabel: 'Equipos / licencias vinculados',
        ok: true,
        rawServerCount: 14,
      },
      {
        collectionName: 'users',
        roleLabel: 'Colección alterna users',
        ok: true,
        rawServerCount: 2,
      },
    ],
  };

  const formatted = formatUsersReadOnlyDiagnosticSummary(report);
  assert.equal(
    formatted,
    'Colección listado: usuarios (+devices) · Crudo servidor (getDocsFromServer): usuarios: 9 docs · devices: 14 docs · users: 2 docs'
  );

  // Strict read-only guard on diagnostic module, diagnostic UI block, and fetchCloudCatalogFromServerRaw
  const diagUtilSrc = readRepoFile('src/utils/usersReadOnlyDiagnostic.ts');
  const diagCompSrc = readRepoFile('src/components/UsersReadOnlyDiagnosticBlock.tsx');
  for (const [label, src] of [
    ['usersReadOnlyDiagnostic.ts', diagUtilSrc],
    ['UsersReadOnlyDiagnosticBlock.tsx', diagCompSrc],
  ]) {
    assert.ok(!/\bdeleteDoc\s*\(/.test(src), `${label} must NEVER call deleteDoc`);
    assert.ok(!/\bsetDoc\s*\(/.test(src), `${label} must NEVER call setDoc`);
    assert.ok(!/\bupdateDoc\s*\(/.test(src), `${label} must NEVER call updateDoc`);
  }
  assert.ok(diagUtilSrc.includes('getDocsFromServer('));

  const cloudServiceSrc = readRepoFile('src/utils/catalogCloudService.ts');
  const serverRawStart = cloudServiceSrc.indexOf('export async function fetchCloudCatalogFromServerRaw');
  assert.ok(serverRawStart > 0, 'fetchCloudCatalogFromServerRaw must exist');
  const serverRawBody = cloudServiceSrc.slice(serverRawStart);
  assert.ok(serverRawBody.includes('getDocsFromServer('));
  assert.ok(serverRawBody.includes('getDocFromServer('));
  assert.ok(!/\bdeleteDoc\s*\(/.test(serverRawBody), 'fetchCloudCatalogFromServerRaw must NEVER call deleteDoc');
  assert.ok(!/\bsetDoc\s*\(/.test(serverRawBody), 'fetchCloudCatalogFromServerRaw must NEVER call setDoc');
  assert.ok(!/\bupdateDoc\s*\(/.test(serverRawBody), 'fetchCloudCatalogFromServerRaw must NEVER call updateDoc');
});
