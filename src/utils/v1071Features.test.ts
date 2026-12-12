import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import {
  CATALOGO_PERFILES,
  calcularDespiece,
  getToleranciasDefaultParaLinea,
  parseAdminUrlShortcut,
  verifyAdminPassword,
  verifyRecoveryPin,
} from './alumineroLogic';
import {
  buildMarcoPerimetralL3Optimization,
  buildTramos610AcomodadosCards,
  calcularModulacionCortes,
  getPerfilesBaseModulacion,
  optimizarTramos1D,
} from './modulacionLogic';
import {
  mergeCatalogDocsById,
  parseAndValidateCatalogBackupJson,
} from './catalogJsonRestore';
import {
  buildInteractiveQuoteShareUrl,
  buildPresupuestoInteractivoFromHoja,
  generatePresupuestoInteractivoId,
  INTERACTIVE_QUOTE_PUBLIC_ORIGIN,
  parseInteractiveQuoteFromSearch,
} from './presupuestoInteractivo';
import { DEFAULT_TALLER, type HojaState } from './storageHelpers';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('v1.0.74 version & public/sw.js synchronized, and Admin Panel access/credentials untouched', () => {
  assert.equal(APP_VERSION, '1.0.74');
  assert.equal(APP_VERSION_LABEL, 'v1.0.74');

  const sw = readRepoFile('public/sw.js');
  assert.match(sw, /^const APP_VERSION = '1\.0\.74';/m);
  assert.ok(sw.includes("'/icon-192.png'"));
  assert.ok(sw.includes("'/icon-512.png'"));

  const pkg = JSON.parse(readRepoFile('package.json'));
  assert.equal(pkg.version, '1.0.74');

  const manifest = JSON.parse(readRepoFile('public/manifest.json'));
  assert.equal(manifest.version, '1.0.74');

  const html = readRepoFile('index.html');
  assert.ok(html.includes('content="v1.0.74"'));
  assert.ok(html.includes('/sw.js?v=1.0.74'));
  assert.ok(html.includes('aluminero-pro-v1.0.74'));

  // Mandatory Surgical Rule #1: Admin credentials and shortcuts untouched
  assert.equal(verifyAdminPassword('1983'), true);
  assert.equal(verifyRecoveryPin('Olmos0310'), true);
  assert.equal(parseAdminUrlShortcut('?Admin=OlmosHer1983'), true);
});

test('1. Corrediza Serie 3" uses 7818 Riel Adaptador (27.51 x 9.75 mm) and Jamba label syncs to 7826 · Jamba (7826)', () => {
  // Catalog entry keeps internal ID alumer_7828 for inventory continuity while updating code/name/dims to 7818
  const rielAdaptador = CATALOGO_PERFILES.find((p) => p.id === 'alumer_7828');
  assert.ok(rielAdaptador);
  assert.equal(rielAdaptador.nombre, 'Riel Adaptador (7818)');
  assert.match(rielAdaptador.codigoRef, /7818/);
  assert.match(rielAdaptador.dimensiones, /27\.51/);
  assert.match(rielAdaptador.dimensiones, /9\.75/);

  // Despiece Corrediza 3" (3 hojas) emits Riel Adaptador (7818) with unchanged cut math (240 - 2.8 = 237.2)
  const despiece3 = calcularDespiece({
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
  const rielRow = despiece3.perfiles.find((p) => p.perfilId === 'alumer_7828');
  assert.ok(rielRow);
  assert.equal(rielRow.nombre, 'Riel Adaptador (7818)');
  assert.equal(rielRow.medidaCm, 237.2);

  // Modulación base & calculated cuts use 7818 Riel Adaptador
  const baseMarco3 = getPerfilesBaseModulacion('win-corrediza', false, 'fijo-corredizo', 'linea-3', {
    hojas: 3,
  }).filter((p) => p.seccion === 'contramarco');
  assert.ok(baseMarco3.some((p) => p.codigo === '7818' && p.nombre === 'Riel Adaptador'));
  assert.equal(baseMarco3.some((p) => p.codigo === '7828'), false);

  const calc3 = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 240,
    altoCm: 120,
    hojas: 3,
  });
  assert.ok(calc3.perfiles.some((r) => r.codigo === '7818' && r.perfilId === 'alumer_7828'));
  assert.equal(calc3.perfiles.some((r) => r.codigo === '7828'), false);

  // 6.10 m bar optimization syncs Jamba label to 7826 · Jamba (7826) when brand code is 7826
  const optRes = optimizarTramos1D({
    perfiles: [
      {
        id: 't-jamba',
        perfilId: 'jamba',
        codigo: '7826',
        nombre: 'Jamba (7825)',
        rol: 'Jamba',
        seccion: 'contramarco',
        orientacion: 'vertical',
        medidaCm: 120,
        medidaM: 1.2,
        cantidad: 2,
        cantidadLabel: '2 pzas',
        angulo: '90°',
        formulaTexto: 'Alto - 0 cm',
        totalMetros: 2.4,
      },
      {
        id: 't-7818',
        perfilId: 'alumer_7828',
        codigo: '7818',
        nombre: 'Riel Adaptador (7818)',
        rol: 'Riel Adaptador',
        seccion: 'contramarco',
        orientacion: 'horizontal',
        medidaCm: 237.2,
        medidaM: 2.372,
        cantidad: 1,
        cantidadLabel: '1 pza',
        angulo: '90°',
        formulaTexto: 'Ancho - 2.8 cm',
        totalMetros: 2.372,
      },
    ],
  });
  const jambaTramo = optRes.grupos.find((t) => t.perfilId === 'jamba');
  assert.ok(jambaTramo);
  assert.equal(jambaTramo.codigo, '7826');
  assert.equal(jambaTramo.perfilNombre, 'Jamba (7826)');

  const cards = buildTramos610AcomodadosCards(optRes);
  const jambaCard = cards.find((c) => c.perfilId === 'jamba');
  assert.ok(jambaCard);
  assert.equal(jambaCard.codigo, '7826');
  assert.equal(jambaCard.perfilNombre, 'Jamba (7826)');

  const calc3Em = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 240,
    altoCm: 120,
    hojas: 3,
    brandId: 'extrusiones-metalicas',
  });
  const marcoL3Opt = buildMarcoPerimetralL3Optimization({
    perfiles: calc3Em.perfiles,
    brandId: 'extrusiones-metalicas',
  });
  assert.ok(
    marcoL3Opt.perfilesMarco.some(
      (g) => g.codigo === '7818' && g.nombre === 'Riel Adaptador (7818)'
    )
  );
  assert.ok(marcoL3Opt.perfilesMarco.some((g) => g.codigo === '7826'));

  // Modal Plano de Extrusión displays exact hundredth dimensions (27.51 mm / 1.083" × 9.75 mm / 0.384")
  const zoomSrc = readRepoFile('src/components/PerfilZoomModal.tsx');
  assert.ok(zoomSrc.includes('formatMm'));
  assert.ok(zoomSrc.includes('widthLabel'));
  assert.ok(zoomSrc.includes('heightLabel'));
  const svgSrc = readRepoFile('src/components/PerfilSectionSvg.tsx');
  assert.ok(svgSrc.includes('data-profile-svg="riel-adaptador-7818"'));
});

test('2. Admin JSON catalog backup parser validates structure, builds summary, and smart-merges without duplicates or data loss', () => {
  // Invalid JSON rejected gracefully
  assert.equal(parseAndValidateCatalogBackupJson('not json').ok, false);
  assert.equal(parseAndValidateCatalogBackupJson('{"empty":true}').ok, false);

  // Official backup format generated by "Respaldar JSON"
  const backupJson = JSON.stringify({
    catalogVersion: 45,
    catalogoGlobal: {
      perfiles: [
        {
          marca: 'Cuprum',
          clave: '7818',
          nombre: 'Riel Adaptador',
          serie: 'Serie 2" / 3"',
          anchoMm: 27.51,
          altoMm: 9.75,
        },
        {
          marca: 'Cuprum',
          clave: '7818',
          nombre: 'Riel Adaptador',
          recorteUrl: 'data:image/webp;base64,AAAA',
        },
        {
          marca: 'Extrusiones Metálicas',
          clave: '7826',
          nombre: 'Jamba 3"',
        },
      ],
      herrajes: [
        {
          marca: 'Herrajes Alum',
          clave: 'CAR-30',
          nombre: 'Carretilla Doble',
          categoria: 'herrajes',
        },
      ],
    },
    formulas: [
      {
        marca: 'Cuprum',
        linea: 'Corrediza 3"',
        tipoAbertura: 'ventana',
        perfil: 'jamba',
        formulaTexto: 'Alto - 0 mm',
        descuentoAltoMm: 0,
      },
    ],
  });

  const parsed = parseAndValidateCatalogBackupJson(backupJson);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.perfiles.length, 2, 'Duplicate clave inside backup must deduplicate');
  assert.equal(parsed.herrajes.length, 1);
  assert.equal(parsed.formulas.length, 1);
  assert.ok(
    parsed.summaryText.includes('Se encontraron 2 perfiles y 1 herrajes en el respaldo'),
    `Unexpected summary: ${parsed.summaryText}`
  );

  // Smart merge preserves prior records, avoids duplicates, and preserves existing images
  const existing: Array<{ docId: string; nombre: string; recorteUrl?: string }> = [
    { docId: 'cuprum_7818', nombre: 'Old 7818', recorteUrl: 'data:image/webp;base64,KEEP' },
    { docId: 'indalum_9001', nombre: 'Existing Prior Profile' },
  ];
  const incoming: Array<{ docId: string; nombre: string; recorteUrl?: string }> = [
    { docId: 'cuprum_7818', nombre: 'Riel Adaptador' },
    { docId: 'extrusiones-metalicas_7826', nombre: 'Jamba 3"' },
  ];
  const mergedRes = mergeCatalogDocsById(existing, incoming);
  assert.equal(mergedRes.nuevos, 1);
  assert.equal(mergedRes.actualizados, 1);
  assert.equal(mergedRes.merged.length, 3);
  assert.ok(mergedRes.merged.some((d) => d.docId === 'indalum_9001'), 'Must preserve prior data');
  const merged7818 = mergedRes.merged.find((d) => d.docId === 'cuprum_7818');
  assert.equal(merged7818?.recorteUrl, 'data:image/webp;base64,KEEP');

  // UI button & confirmation message exist in AdminCatalogImporterTab
  const importerSrc = readRepoFile('src/components/AdminCatalogImporterTab.tsx');
  assert.ok(importerSrc.includes('📂 Restaurar desde JSON'));
  assert.ok(importerSrc.includes('✅ Catálogo restaurado correctamente desde JSON'));
  assert.ok(importerSrc.includes('accept=".json,application/json"'));
});

test('3. App icons (SVG, PNG 192/512, apple-touch-icon, manifest) depict sliding window with 45° corners, arrows, and NO "AP" letters', () => {
  const iconSvg = readRepoFile('public/icon.svg');
  assert.ok(iconSvg.includes('#0F294A') && iconSvg.includes('#1D4ED8'));
  assert.equal(/>AP</.test(iconSvg), false, 'public/icon.svg must not contain "AP" letters');
  assert.ok(iconSvg.includes('polyline'), 'Sliding arrows must be drawn on both sashes');
  assert.ok(iconSvg.includes('polygon points="64,76 448,76 420,104 92,104"'), '45° mitered top bar');

  const html = readRepoFile('index.html');
  assert.equal(/>AP</.test(html), false, 'index.html splash SVG must not contain "AP" letters');

  for (const assetPath of [
    'public/icon-192.png',
    'public/icon-512.png',
    'public/apple-touch-icon.png',
    'public/pwa-192x192.png',
    'public/pwa-512x512.png',
    'public/pwa-maskable-512x512.png',
  ]) {
    const abs = path.join(ROOT, assetPath);
    assert.ok(fs.existsSync(abs), `Missing icon file: ${assetPath}`);
    const stat = fs.statSync(abs);
    assert.ok(stat.size > 5000, `Icon file too small: ${assetPath} (${stat.size} bytes)`);
  }

  const manifest = JSON.parse(readRepoFile('public/manifest.json'));
  const iconSrcs = (manifest.icons as Array<{ src: string }>).map((i) => i.src);
  assert.ok(iconSrcs.includes('/icon-192.png'));
  assert.ok(iconSrcs.includes('/icon-512.png'));
});

test('4. Interactive quote links use clean short ID (?cot=COT-XXXXXX) with NO Base64 &p= parameter', () => {
  const shortId = generatePresupuestoInteractivoId('COT-2026-001');
  assert.match(shortId, /^COT-[0-9A-F]{6}$/, `Expected COT-XXXXXX format, got ${shortId}`);

  const sampleHoja: HojaState = {
    proyecto: 'Casa Lomas',
    partidas: [],
    descuentoPct: 0,
    incluirIva: false,
    anticipoPct: 50,
    vigenciaDias: 15,
    tiempoEntrega: '5 a 7 días hábiles',
  };
  const doc = buildPresupuestoInteractivoFromHoja({
    hoja: sampleHoja,
    taller: { ...DEFAULT_TALLER, nombre: 'App Aluminero Pro', tel: '5512345678' },
    folio: 'COT-2026-001',
    id: 'COT-8A4F2B',
  });

  const shareUrl = buildInteractiveQuoteShareUrl({ doc, publishedInCloud: true });
  assert.equal(shareUrl, `${INTERACTIVE_QUOTE_PUBLIC_ORIGIN}/?cot=COT-8A4F2B`);
  assert.equal(shareUrl, 'https://alumineropro.pages.dev/?cot=COT-8A4F2B');
  assert.equal(shareUrl.includes('&p='), false);
  assert.equal(shareUrl.includes('eyJ'), false);

  const parsed = parseInteractiveQuoteFromSearch('?cot=COT-8A4F2B');
  assert.equal(parsed.id, 'COT-8A4F2B');

  // Firestore rules allow get and device-backed create for COT-XXXXXX
  const rules = readRepoFile('firestore.rules');
  assert.ok(rules.includes('isSafeDevicePresupuestoCreate'));
  assert.ok(rules.includes("match /presupuestos_interactivos/{quoteId}"));
});

test('5. Interactive receipt mobile header uses flex-1 min-w-0 and text-base font-bold leading-tight break-words to avoid mid-word splits', () => {
  const viewSrc = readRepoFile('src/components/PresupuestoInteractivoView.tsx');
  assert.ok(viewSrc.includes('flex-1 min-w-0'));
  assert.ok(viewSrc.includes('text-base font-bold leading-tight text-white break-words'));
  assert.ok(viewSrc.includes('Folio #{cleanFolio}'));
});
