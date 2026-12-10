import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  APP_VERSION,
  APP_VERSION_LABEL,
  parseAdminUrlShortcut,
  verifyAdminPassword,
  verifyRecoveryPin,
} from './alumineroLogic';
import {
  EXTRUSIONES_METALICAS_NACIONAL_ITEMS,
  RIEL_ADAPTADOR_7818_COMPAT_NOTE,
} from './extrusionesNacionalData';
import { OFFICIAL_CATALOG_2026 } from './officialCatalog2026';
import {
  buildSubfamiliasForSelection,
  buildUnifiedCatalogItems,
  cloudPerfilDocToUnifiedItem,
  filterGuidedCatalog,
} from './catalogFilterHelpers';
import { filterBrandLinePreviewItems } from './brandLineCatalogLogic';

const ROOT_DIR = path.resolve(process.cwd());

describe('v1.0.67 — Sincronización de catálogos Firestore y perfil 7818 compartido en Serie 2" y Serie 3"', () => {
  it('1. Perfil 7818 Riel Adaptador existe en Corrediza Serie 2" y Serie 3" con dimensiones exactas y nota de compatibilidad', () => {
    const expectedNote = 'Compatible con Corrediza Serie 2" y Serie 3"';
    assert.equal(RIEL_ADAPTADOR_7818_COMPAT_NOTE, expectedNote);

    const itemS2 = EXTRUSIONES_METALICAS_NACIONAL_ITEMS.find(
      (i) => i.clave === '7818' && i.linea === 'Corrediza Serie 2"'
    );
    const itemS3 = EXTRUSIONES_METALICAS_NACIONAL_ITEMS.find(
      (i) => i.clave === '7818' && i.linea === 'Corrediza Serie 3"'
    );

    assert.ok(itemS2, '7818 Riel Adaptador debe existir en Corrediza Serie 2"');
    assert.ok(itemS3, '7818 Riel Adaptador debe existir en Corrediza Serie 3"');

    for (const item of [itemS2, itemS3]) {
      assert.equal(item.brandId, 'extrusiones-metalicas');
      assert.equal(item.nombre, 'Riel Adaptador');
      assert.equal(item.largoUnidad, 'Tramo 6.10 m');
      assert.equal(item.dimensions?.anchoIn, '1.083"');
      assert.equal(item.dimensions?.anchoMm, '[27.51 mm]');
      assert.equal(item.dimensions?.altoIn, '0.384"');
      assert.equal(item.dimensions?.altoMm, '[9.75 mm]');
      assert.equal(item.notasTaller, expectedNote);
    }

    // Disponible en preview por marca/línea tanto para Corrediza Serie 2" como para Corrediza Serie 3"
    const unifiedOfficial = buildUnifiedCatalogItems(OFFICIAL_CATALOG_2026, [], [], {
      includeWorkshopBase: false,
      includeGlassBase: false,
      includeHerrajesBase: false,
    });

    const previewS2 = filterBrandLinePreviewItems({
      items: unifiedOfficial,
      brandId: 'extrusiones-metalicas',
      lineaOrLabel: 'Corrediza Serie 2"',
      maxPerfiles: 30,
    });
    const previewS3 = filterBrandLinePreviewItems({
      items: unifiedOfficial,
      brandId: 'extrusiones-metalicas',
      lineaOrLabel: 'Corrediza Serie 3"',
      maxPerfiles: 30,
    });

    assert.ok(
      previewS2.perfiles.some((e) => e.item.clave === '7818'),
      '7818 debe aparecer en vista previa de Extrusiones Metálicas Serie 2"'
    );
    assert.ok(
      previewS3.perfiles.some((e) => e.item.clave === '7818'),
      '7818 debe aparecer en vista previa de Extrusiones Metálicas Serie 3"'
    );

    // También en catálogo guiado / documentos nube de Extrusiones Metálicas
    const cloud7818 = cloudPerfilDocToUnifiedItem({
      docId: 'extrusiones_metalicas_7818',
      marca: 'Extrusiones Metálicas',
      clave: '7818',
      nombre: 'Riel Adaptador',
      serie: 'Corrediza Serie 2"',
      anchoPulg: '1.083"',
      anchoMm: 27.51,
      altoPulg: '0.384"',
      altoMm: 9.75,
      imagenDataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
    });
    assert.ok(cloud7818);
    assert.equal(cloud7818.notasTaller, expectedNote);

    const subfamilias = buildSubfamiliasForSelection(
      [cloud7818],
      'perfiles',
      'extrusiones-metalicas'
    );
    assert.ok(subfamilias.some((s) => s.id === 'Serie 2"'));
    assert.ok(subfamilias.some((s) => s.id === 'Serie 3"'));

    const filteredS2 = filterGuidedCatalog({
      items: [cloud7818],
      mainCategory: 'perfiles',
      brandId: 'extrusiones-metalicas',
      subfamilia: 'Serie 2"',
      globalQuery: '',
    });
    const filteredS3 = filterGuidedCatalog({
      items: [cloud7818],
      mainCategory: 'perfiles',
      brandId: 'extrusiones-metalicas',
      subfamilia: 'Serie 3"',
      globalQuery: '',
    });
    assert.equal(filteredS2.length, 1);
    assert.equal(filteredS3.length, 1);
  });

  it('2. Lecturas de catálogos Firestore no bloquean por falta de Firebase Auth ni auto-borran historial', () => {
    const firebaseSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/firebase.ts'), 'utf-8');
    assert.match(firebaseSrc, /signInAnonymously/);
    assert.match(firebaseSrc, /export async function ensureFirestoreReadAuth/);
    assert.match(firebaseSrc, /export async function tryAnonymousFallbackAuth/);

    const cloudSvcSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/utils/catalogCloudService.ts'),
      'utf-8'
    );
    // fetchCatalogImportHistory, fetchCloudCatalogPerfiles, fetchCloudCatalogHerrajes y fetchExistingCatalogIds
    // deben usar runFirestoreReadWithFallback sin lanzar AUTH_REQUIRED ni borrar registros al leer
    assert.match(cloudSvcSrc, /async function runFirestoreReadWithFallback[\s\S]{0,220}ensureFirestoreReadAuth\(\)/);
    assert.match(cloudSvcSrc, /tryAnonymousFallbackAuth\(\)/);
    assert.match(
      cloudSvcSrc,
      /export async function fetchCatalogImportHistory[\s\S]{0,1400}runFirestoreReadWithFallback/
    );
    assert.doesNotMatch(
      cloudSvcSrc,
      /export async function fetchCatalogImportHistory[\s\S]*?purgeFailedCatalogImportHistoryRecords\(records\)/
    );
    assert.match(
      cloudSvcSrc,
      /export async function fetchCloudCatalogPerfiles[\s\S]{0,1400}runFirestoreReadWithFallback/
    );
    assert.match(
      cloudSvcSrc,
      /export async function fetchCloudCatalogHerrajes[\s\S]{0,1400}runFirestoreReadWithFallback/
    );

    const adminTabSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/AdminCatalogImporterTab.tsx'),
      'utf-8'
    );
    assert.doesNotMatch(
      adminTabSrc,
      /Inicia sesión como Administrador en Firebase para sincronizar el historial en la nube/
    );

    const catalogoViewSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/NotasAndCatalogoViews.tsx'),
      'utf-8'
    );
    assert.doesNotMatch(catalogoViewSrc, /const loadSignedInCloudCatalogs = async \(\) => \{\s*if \(!auth\.currentUser\) return;/);

    const rulesSrc = fs.readFileSync(path.join(ROOT_DIR, 'firestore.rules'), 'utf-8');
    assert.match(
      rulesSrc,
      /match \/catalogo_perfiles\/\{docId\}\s*\{\s*allow get: if isValidId\(docId\);\s*allow list: if true;/
    );
    assert.match(
      rulesSrc,
      /match \/catalogo_herrajes\/\{docId\}\s*\{\s*allow get: if isValidId\(docId\);\s*allow list: if true;/
    );
    assert.match(
      rulesSrc,
      /match \/historial_importaciones_catalogo\/\{importId\}\s*\{\s*allow get: if isValidId\(importId\);\s*allow list: if true;/
    );
  });

  it('3. Versión sincronizada en toda la app y acceso Admin intacto', () => {
    assert.equal(APP_VERSION, '1.0.68');
    assert.equal(APP_VERSION_LABEL, 'v1.0.68');

    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf-8'));
    assert.equal(pkg.version, APP_VERSION);

    const manifest = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'public/manifest.json'), 'utf-8')
    );
    assert.equal(manifest.version, APP_VERSION);

    const sw = fs.readFileSync(path.join(ROOT_DIR, 'public/sw.js'), 'utf-8');
    assert.match(sw, new RegExp(`const APP_VERSION = '${APP_VERSION.replace(/\./g, '\\.')}';`));

    const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf-8');
    const escapedVer = APP_VERSION.replace(/\./g, '\\.');
    assert.match(indexHtml, new RegExp(`name="app-version" content="v${escapedVer}"`));
    assert.match(indexHtml, new RegExp(`manifest\\.json\\?v=${escapedVer}`));
    assert.match(indexHtml, new RegExp(`aluminero-pro-v${escapedVer}`));
    assert.match(indexHtml, new RegExp(`\\/sw\\.js\\?v=${escapedVer}`));

    const viteCfg = fs.readFileSync(path.join(ROOT_DIR, 'vite.config.ts'), 'utf-8');
    assert.match(viteCfg, new RegExp(`return '${escapedVer}';`));

    // Acceso Admin 100% intacto
    assert.equal(verifyAdminPassword('1983'), true);
    assert.equal(verifyRecoveryPin('Olmos0310'), true);
    assert.equal(parseAdminUrlShortcut('?Admin=OlmosHer1983'), true);
  });
});
