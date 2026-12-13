import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import {
  DEFAULT_HOJA_CONDITIONS,
  DEFAULT_TALLER,
  loadHoja,
  sanitizeAnticipoPct,
} from './storageHelpers';
import {
  aggregateModulacionJobs,
  calcularModulacionCortes,
  resolveHerramientasTallerPartidas,
} from './modulacionLogic';
import { computeBlueprintFijosLayout } from './blueprintFijos';
import {
  calcularDespiece,
  getToleranciasDefaultParaLinea,
  PLANS,
  verifyAdminPassword,
  verifyRecoveryPin,
  type PartidaObra,
} from './alumineroLogic';

const ROOT = path.resolve(process.cwd());

test('v1.0.78 Fix 1: Quick Anticipo selector & Mi Taller default percentage', () => {
  // sanitizeAnticipoPct clamps cleanly and falls back when invalid
  assert.equal(sanitizeAnticipoPct(50), 50);
  assert.equal(sanitizeAnticipoPct(60), 60);
  assert.equal(sanitizeAnticipoPct(100), 100);
  assert.equal(sanitizeAnticipoPct(0), 0);
  assert.equal(sanitizeAnticipoPct(130), 100);
  assert.equal(sanitizeAnticipoPct(-15), 0);
  assert.equal(sanitizeAnticipoPct(undefined, 60), 60);
  assert.equal(sanitizeAnticipoPct('not-a-number', 30), 30);

  // DEFAULT_TALLER carries anticipoDefaultPct = 50
  assert.equal(DEFAULT_TALLER.anticipoDefaultPct, 50);

  // loadHoja honors custom taller default when storage is absent
  const hoja60 = loadHoja(60);
  assert.equal(hoja60.anticipoPct, 60);
  const hojaDefault = loadHoja();
  assert.equal(hojaDefault.anticipoPct, DEFAULT_HOJA_CONDITIONS.anticipoPct);

  // Verify HojaCotizacionView has quick anticipo selector buttons & synced input
  const hojaViewSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/HojaCotizacionView.tsx'),
    'utf8'
  );
  assert.ok(hojaViewSrc.includes('id="hoja-anticipo-summary-card"'));
  assert.ok(hojaViewSrc.includes('id="hoja-anticipo-quick-selector"'));
  assert.ok(hojaViewSrc.includes('id={`btn-anticipo-preset-${pct}`}'));
  assert.ok(hojaViewSrc.includes('id="btn-anticipo-preset-custom"'));
  assert.ok(hojaViewSrc.includes('id="inp-hoja-anticipo-quick"'));
  assert.ok(hojaViewSrc.includes('id="inp-hoja-anticipo"'));

  // Verify TallerView has default anticipo configuration card
  const tallerViewSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/TallerView.tsx'),
    'utf8'
  );
  assert.ok(tallerViewSrc.includes('id="card-taller-anticipo-default"'));
  assert.ok(tallerViewSrc.includes('id="inp-taller-anticipo-default"'));
  assert.ok(tallerViewSrc.includes('id="btn-taller-guardar-anticipo"'));
});

test('v1.0.78 Fix 2: Herramientas de Taller resolves checked multi-jobs, hoja partidas, or active piece fallback', () => {
  const sampleDespiece = calcularDespiece({
    linea: '3',
    anchoCm: 150,
    altoCm: 120,
    color: 'negro',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: true,
    puertaEconomica: false,
    invertido: false,
    cantidad: 2,
    tolerancias: getToleranciasDefaultParaLinea('3'),
  });

  const sampleHojaPartida: PartidaObra = {
    id: 'p-1',
    categoria: 'ventanas',
    linea: '3',
    area: 'Sala',
    etiqueta: 'V-01',
    anchoCm: 150,
    altoCm: 120,
    color: 'negro',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: true,
    puertaEconomica: false,
    invertido: false,
    cantidad: 2,
    modoPrecio: 'perfiles',
    precioInput: 2800,
    cobrarMinM2: true,
    extraPct: 0,
    totalLinea: 5600,
    despiece: sampleDespiece,
  };

  const calculoPrincipal = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 120,
    altoCm: 100,
  });

  const multiJobResult = aggregateModulacionJobs([
    {
      id: 'job-1',
      etiqueta: 'Ventana Recámara',
      modeloId: 'win-corrediza',
      conMosquitero: false,
      serieId: 'linea-3',
      sublineaId: 'comercial-hermetica',
      anchoCm: 180,
      altoCm: 140,
      cantidad: 2,
    },
    {
      id: 'job-2',
      etiqueta: 'Puerta Patio',
      modeloId: 'door-batiente',
      conMosquitero: false,
      serieId: 'linea-3',
      sublineaId: 'comercial-hermetica',
      anchoCm: 90,
      altoCm: 210,
      cantidad: 1,
    },
  ]);

  // Case A: Checked multi-jobs from Modulación take precedence in auto mode
  const fromChecked = resolveHerramientasTallerPartidas({
    hojaPartidas: [sampleHojaPartida],
    multiJobResult,
    calculoPrincipal,
    preferredSource: 'auto',
  });
  assert.equal(fromChecked.source, 'seleccionadas');
  assert.equal(fromChecked.partidas.length, 2);
  assert.equal(
    fromChecked.partidas.reduce((sum, p) => sum + p.cantidad, 0),
    3
  );
  assert.ok(fromChecked.partidas[0].despiece.perfiles.length > 0);
  assert.ok(fromChecked.partidas[1].despiece.perfiles.length > 0);

  // Case B: Explicitly choosing 'cotizacion' returns Hoja partidas
  const fromHoja = resolveHerramientasTallerPartidas({
    hojaPartidas: [sampleHojaPartida],
    multiJobResult,
    calculoPrincipal,
    preferredSource: 'cotizacion',
  });
  assert.equal(fromHoja.source, 'cotizacion');
  assert.equal(fromHoja.partidas.length, 1);
  assert.equal(
    fromHoja.partidas.reduce((sum, p) => sum + p.cantidad, 0),
    2
  );

  // Case C: Empty Hoja + no checked jobs falls back to active piece in Modulación
  const fromActive = resolveHerramientasTallerPartidas({
    hojaPartidas: [],
    multiJobResult: null,
    calculoPrincipal,
  });
  assert.equal(fromActive.source, 'modulacion');
  assert.equal(fromActive.partidas.length, 1);
  assert.equal(
    fromActive.partidas.reduce((sum, p) => sum + p.cantidad, 0),
    1
  );

  // Verify all 3 Herramientas de Taller buttons exist & are wired in ModulacionCortesView
  const modSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/ModulacionCortesView.tsx'),
    'utf8'
  );
  assert.ok(modSrc.includes('id="btn-mod-despiece-total-obra"'));
  assert.ok(modSrc.includes('id="btn-mod-pdf-orden-taller"'));
  assert.ok(modSrc.includes('id="btn-mod-lista-compras-wa"'));
  assert.ok(modSrc.includes('resolveHerramientasTallerPartidas'));
});

test('v1.0.78 Fix 3: BlueprintSvg layout computes proportional side, top, and bottom fixed panels with cotas', () => {
  // No fijos
  const plain = computeBlueprintFijosLayout({
    anchoCm: 200,
    altoCm: 150,
    innerX: 80,
    innerY: 50,
    innerW: 260,
    innerH: 220,
  });
  assert.equal(plain.hasAnyFijo, false);
  assert.equal(plain.fijoSuperiorRect, null);
  assert.equal(plain.fijoInferiorRect, null);
  assert.equal(plain.fijoIzquierdoRect, null);
  assert.equal(plain.fijoDerechoRect, null);
  assert.equal(plain.mainRect.x, 80);
  assert.equal(plain.mainRect.y, 50);
  assert.equal(plain.mainRect.w, 260);
  assert.equal(plain.mainRect.h, 220);

  // Combined left + right + top + bottom fijos
  const full = computeBlueprintFijosLayout({
    anchoCm: 240,
    altoCm: 200,
    innerX: 80,
    innerY: 50,
    innerW: 260,
    innerH: 220,
    fijoIzquierdo: { activo: true, ancho: 50 },
    fijoDerecho: { activo: true, ancho: 40 },
    fijoSuperior: { activo: true, alto: 45 },
    fijoInferior: { activo: true, alto: 35 },
  });
  assert.equal(full.hasAnyFijo, true);
  assert.equal(full.hasHorizontalFijos, true);
  assert.equal(full.hasVerticalFijos, true);
  assert.ok(full.fijoIzquierdoRect);
  assert.ok(full.fijoDerechoRect);
  assert.ok(full.fijoSuperiorRect);
  assert.ok(full.fijoInferiorRect);

  // Exact cm partition sums back to total ancho/alto
  assert.equal(
    full.fijoIzquierdoRect.anchoCm + full.mainRect.anchoCm + full.fijoDerechoRect.anchoCm,
    240
  );
  assert.equal(
    full.fijoSuperiorRect.altoCm + full.mainRect.altoCm + full.fijoInferiorRect.altoCm,
    200
  );

  // Pixel partitions fill innerW & innerH with zero gap/overlap
  assert.equal(
    full.fijoIzquierdoRect.w + full.mainRect.w + full.fijoDerechoRect.w,
    260
  );
  assert.equal(
    full.fijoSuperiorRect.h + full.mainRect.h + full.fijoInferiorRect.h,
    220
  );
  // Left fixed panel is proportionally wider than right fixed panel (50 cm > 40 cm)
  assert.ok(full.fijoIzquierdoRect.w > full.fijoDerechoRect.w);
  // Top fixed panel is proportionally taller than bottom fixed panel (45 cm > 35 cm)
  assert.ok(full.fijoSuperiorRect.h > full.fijoInferiorRect.h);
  // Partial dimension segments emitted for horizontal & vertical cotas
  assert.deepEqual(
    full.horizontalSegments.map((s) => [s.kind, s.cm]),
    [
      ['izq', 50],
      ['main', 150],
      ['der', 40],
    ]
  );
  assert.deepEqual(
    full.verticalSegments.map((s) => [s.kind, s.cm]),
    [
      ['sup', 45],
      ['main', 120],
      ['inf', 35],
    ]
  );

  // Verify BlueprintSvg renders all 4 fixed panels & cotas
  const svgSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/BlueprintSvg.tsx'),
    'utf8'
  );
  assert.ok(svgSrc.includes('computeBlueprintFijosLayout'));
  assert.ok(svgSrc.includes("'blueprint-fijo-superior'"));
  assert.ok(svgSrc.includes("'blueprint-fijo-inferior'"));
  assert.ok(svgSrc.includes("'blueprint-fijo-izquierdo'"));
  assert.ok(svgSrc.includes("'blueprint-fijo-derecho'"));
  assert.ok(svgSrc.includes('data-testid="blueprint-cotas-verticales"'));
  assert.ok(svgSrc.includes('data-testid="blueprint-cotas-horizontales"'));
});

test('v1.0.78 Fix 4: DESCUENTOS and COTIZACIÓN tabs have vibrant #2563eb active contrast in Dark & Light modes', () => {
  const trabajoSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/TrabajoView.tsx'),
    'utf8'
  );
  assert.ok(trabajoSrc.includes('id="work-mode-tabs"'));
  assert.ok(trabajoSrc.includes('id="wtab-btn-descuentos"'));
  assert.ok(trabajoSrc.includes('id="wtab-btn-cotizacion"'));
  assert.ok(trabajoSrc.includes('bg-[#2563eb] text-white font-extrabold'));
  assert.ok(trabajoSrc.includes('data-active={workTab === \'descuentos\' ? \'true\' : \'false\'}'));
  assert.ok(trabajoSrc.includes('data-active={workTab === \'cotizacion\' ? \'true\' : \'false\'}'));

  const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  assert.ok(cssSrc.includes('#work-mode-tabs button[data-active="true"]'));
  assert.ok(cssSrc.includes('background-color: #2563eb !important;'));
  assert.ok(cssSrc.includes('color: #ffffff !important;'));
  assert.ok(cssSrc.includes('html[data-theme="light"] #work-mode-tabs'));
  assert.ok(cssSrc.includes('html[data-theme="dark"] #work-mode-tabs'));
});

test('v1.0.78 Invariants: Cache version v1.0.78 synced, cutting formulas, PRO plans, Admin PIN, and firestore.rules intact', () => {
  assert.equal(APP_VERSION, '1.0.78');
  assert.equal(APP_VERSION_LABEL, 'v1.0.78');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /^const APP_VERSION = '1\.0\.78';/m);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    version: string;
  };
  assert.equal(pkg.version, '1.0.78');
  const manifest = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8')
  ) as { version?: string };
  assert.equal(manifest.version, '1.0.78');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /content="v1\.0\.78"/);
  assert.match(html, /\/sw\.js\?v=1\.0\.78/);
  assert.match(html, /aluminero-pro-v1\.0\.78/);

  // Serie 4600 Monumental exact cuts 100x100 unchanged
  const s4600 = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'serie-4600',
    sublineaId: 'comercial-hermetica',
    anchoCm: 100,
    altoCm: 100,
  });
  assert.equal(s4600.totalAluminioM, 11.57);
  assert.equal(s4600.perfiles.find((p) => p.id === 's4600_hoja_v')?.medidaCm, 93);
  assert.equal(s4600.perfiles.find((p) => p.id === 's4600_tapa_central')?.medidaCm, 92.7);
  assert.equal(s4600.vidrios[0].altoCm, 82.4);
  assert.equal(s4600.vidrios[0].anchoCm, 39.4);

  // PRO plans intact
  assert.equal(PLANS.find((p) => p.code === 'M')?.price, '$329 MXN');
  assert.equal(PLANS.find((p) => p.code === 'Q')?.price, '$799 MXN');
  assert.equal(PLANS.find((p) => p.code === 'A')?.price, '$1,499 MXN');

  // Admin credentials intact
  assert.equal(verifyAdminPassword('1983'), true);
  assert.equal(verifyRecoveryPin('Olmos0310'), true);

  // firestore.rules intact
  const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  assert.ok(rules.includes('rules_version'));
  assert.ok(rules.includes('match /databases/{database}/documents'));
});
