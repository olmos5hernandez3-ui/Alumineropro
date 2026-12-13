import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildAcabadosConfigFromTaller,
  buildAcabadosSeleccion,
  formatQuoteViewsLabel,
  shouldTrackInteractiveQuoteView,
} from './presupuestoAcabadosLogic.ts';
import {
  buildApprovalWhatsappMessage,
  buildPresupuestoInteractivoFromHoja,
  recalculatePresupuestoWithAcabados,
  type PresupuestoInteractivoDoc,
} from './presupuestoInteractivo.ts';
import {
  DEFAULT_TALLER,
  markCotizacionAprobadaPorCliente,
  recordCotizacionGuardada,
  syncCotizacionInteractiveMetadata,
} from './storageHelpers.ts';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion.ts';

const ROOT = process.cwd();

test('1. View tracking: ignores logged-in admin, counts external visitor, deduplicates session', () => {
  const tracked = new Set<string>();

  assert.equal(
    shouldTrackInteractiveQuoteView({
      quoteId: 'COT-ABC123',
      isAdminLoggedIn: true,
      alreadyTrackedIds: tracked,
    }),
    false
  );

  assert.equal(
    shouldTrackInteractiveQuoteView({
      quoteId: 'COT-ABC123',
      isAdminLoggedIn: false,
      alreadyTrackedIds: tracked,
    }),
    true
  );

  tracked.add('COT-ABC123');
  assert.equal(
    shouldTrackInteractiveQuoteView({
      quoteId: 'COT-ABC123',
      isAdminLoggedIn: false,
      alreadyTrackedIds: tracked,
    }),
    false
  );

  assert.equal(formatQuoteViewsLabel(0), '');
  assert.equal(formatQuoteViewsLabel(1), 'Vista 1 vez');
  assert.equal(formatQuoteViewsLabel(5), 'Vista 5 veces');
});

test('2. Interactive finish selector: uses Mi Taller prices, recalculates live without drift, includes selection in approval WhatsApp', () => {
  const customTaller = {
    ...DEFAULT_TALLER,
    utilidadManoObraPct: 35,
    preciosPorAcabado: {
      ...DEFAULT_TALLER.preciosPorAcabado,
      natural: 700,
      blanco: 820,
      negro: 920,
      madera: 1180,
    },
    rellenoPreciosM2: {
      ...DEFAULT_TALLER.rellenoPreciosM2,
      'flot-claro__4': 420,
      'flot-claro__6': 580,
      'flot-filtrasol__6': 760,
      'flot-tintex__6': 790,
    },
    herrajesPrecios: {
      ...DEFAULT_TALLER.herrajesPrecios,
      carretilla_ventana: 55,
      jaladera_ventana: 65,
      brazo_proyeccion: 290,
      manija_proyeccion: 145,
      escuadra_armado: 25,
    },
  };

  const config = buildAcabadosConfigFromTaller({
    taller: customTaller,
    colorBase: 'natural',
    vidrioBase: 'claro6',
    aperturaBase: 'corrediza',
  });
  assert.ok(config.coloresExtraM2.negro > 0);
  assert.equal(config.vidriosPrecioM2.filtrasol6, 760);
  assert.ok(config.aperturaDeltaUnidad.proyeccion > 0);

  const doc: PresupuestoInteractivoDoc = buildPresupuestoInteractivoFromHoja({
    id: 'COT-FINISH01',
    folio: 'COT-2026-0099',
    taller: customTaller,
    hoja: {
      proyecto: 'Cliente Prueba',
      clienteTel: '5665310723',
      clienteDir: 'Av. Reforma 100',
      descuentoPct: 10,
      incluirIva: true,
      anticipoPct: 50,
      vigenciaDias: 15,
      tiempoEntrega: '5 a 7 días hábiles',
      partidas: [
        {
          id: 'item-1',
          etiqueta: 'Ventana Corrediza 2 Hojas',
          area: 'Sala',
          linea: 'l3',
          color: 'natural',
          vidrio: 'claro6',
          apertura: 'corrediza',
          anchoCm: 150,
          altoCm: 120,
          cantidad: 2,
          totalLinea: 4800,
          cobrarMinM2: false,
        } as unknown as import('./storageHelpers.ts').HojaState['partidas'][number],
      ],
    },
    permitirCambioAcabados: true,
  });

  assert.equal(doc.permitirCambioAcabados, true);
  assert.ok(doc.acabadosConfig);
  const baseTotal = doc.total;
  assert.ok(baseTotal > 0);

  const upgradedSelection = buildAcabadosSeleccion({
    color: 'negro',
    vidrio: 'filtrasol6',
    apertura: 'proyeccion',
  });
  const upgraded = recalculatePresupuestoWithAcabados(doc, upgradedSelection);
  assert.ok(upgraded.total > baseTotal, 'Upgraded finishes must increase live total');
  assert.equal(upgraded.acabadosSeleccionados?.colorLabel, 'Negro');
  assert.equal(upgraded.acabadosSeleccionados?.vidrioLabel, 'Filtrasol 6 mm');
  assert.equal(upgraded.acabadosSeleccionados?.aperturaLabel, 'Proyección');

  const returnedToBase = recalculatePresupuestoWithAcabados(
    upgraded,
    buildAcabadosSeleccion({
      color: 'natural',
      vidrio: 'claro6',
      apertura: 'corrediza',
    })
  );
  assert.equal(returnedToBase.total, baseTotal, 'Returning to initial finishes must match base total with zero drift');

  const waMsg = buildApprovalWhatsappMessage(
    upgraded.folio,
    upgraded.total,
    upgraded.acabadosSeleccionados
  );
  assert.ok(waMsg.includes('Negro'));
  assert.ok(waMsg.includes('Filtrasol 6 mm'));
  assert.ok(waMsg.includes('Proyección'));
});

test('2b. History sync preserves view counts and client finish selection on approval', () => {
  const store = new Map<string, string>();
  const mockStorage: Pick<Storage, 'getItem' | 'setItem'> = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
  };

  recordCotizacionGuardada(
    {
      folio: 'COT-2026-0100',
      fecha: '13/12/2026',
      cliente: 'Ana López',
      total: 2200,
      presupuestoInteractivoId: 'COT-HIST01',
    },
    mockStorage
  );

  const withViews = syncCotizacionInteractiveMetadata(
    [
      {
        presupuestoInteractivoId: 'COT-HIST01',
        vistas: 4,
        primeraVista: 1700000001000,
        ultimaVista: 1700000005000,
      },
    ],
    mockStorage
  );
  assert.equal(withViews[0].vistas, 4);
  assert.equal(withViews[0].primeraVista, 1700000001000);
  assert.equal(withViews[0].ultimaVista, 1700000005000);

  const selection = buildAcabadosSeleccion({
    color: 'madera',
    vidrio: 'tintex6',
    apertura: 'proyeccion',
  });
  const approved = markCotizacionAprobadaPorCliente(
    {
      folio: 'COT-2026-0100',
      presupuestoInteractivoId: 'COT-HIST01',
      aprobadaPorClienteAt: 1700000009000,
      total: 3150,
      acabadosSeleccionados: selection,
    },
    mockStorage
  );
  assert.equal(approved[0].estado, 'aprobada');
  assert.equal(approved[0].aprobadaPorCliente, true);
  assert.equal(approved[0].total, 3150);
  assert.equal(approved[0].vistas, 4);
  assert.equal(approved[0].acabadosSeleccionados?.colorLabel, 'Madera');
});

test('3. Surgical phone replacement: 735 replaced by 56 6531 0723 and 525665310723 everywhere in UI & wa.me', () => {
  const filesToCheck = [
    'src/App.tsx',
    'src/components/TopBarAndDrawer.tsx',
    'src/components/Modals.tsx',
    'src/components/PublicidadTallerCard.tsx',
  ];

  for (const rel of filesToCheck) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf-8');
    assert.equal(/7351631532|735\s+163\s+1532|735\s+123\s+4567/.test(content), false, `${rel} still contains old 735 phone`);
  }

  const drawer = fs.readFileSync(path.join(ROOT, 'src/components/TopBarAndDrawer.tsx'), 'utf-8');
  assert.ok(drawer.includes('https://wa.me/525665310723'));
  assert.ok(drawer.includes('56 6531 0723'));

  const modals = fs.readFileSync(path.join(ROOT, 'src/components/Modals.tsx'), 'utf-8');
  assert.ok(modals.includes("whatsapp10Digits: '5665310723'"));
  assert.ok(modals.includes("'525665310723'"));

  const app = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
  assert.ok(app.includes("'525665310723'"));
});

test('4. 1-Year Plan ($1,799 MXN) highlighted with gold/blue classes & badge while Mercado Pago links stay intact', () => {
  const modals = fs.readFileSync(path.join(ROOT, 'src/components/Modals.tsx'), 'utf-8');
  const drawer = fs.readFileSync(path.join(ROOT, 'src/components/TopBarAndDrawer.tsx'), 'utf-8');

  assert.ok(modals.includes('⭐ RECOMENDADO • AHORRA 59%'));
  assert.ok(drawer.includes('⭐ RECOMENDADO • AHORRA 59%'));
  assert.ok(modals.includes('border-amber-400'));
  assert.ok(drawer.includes('border-amber-400'));

  // Mercado Pago links untouched
  assert.ok(modals.includes("mpLink30: 'https://mpago.la/2evqS3r'"));
  assert.ok(modals.includes("mpLink90: 'https://mpago.la/2xXek7s'"));
  assert.ok(modals.includes("mpLink365: 'https://mpago.la/335TCqb'"));
  assert.ok(drawer.includes('https://mpago.la/335TCqb'));
});

test('5. Cache & app version bumped cleanly to v1.0.79 across all versioned files', () => {
  assert.equal(APP_VERSION, '1.0.79');
  assert.equal(APP_VERSION_LABEL, 'v1.0.79');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf-8');
  assert.ok(sw.includes("const APP_VERSION = '1.0.79';"));

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf-8'));
  assert.equal(manifest.version, '1.0.79');

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
  assert.equal(pkg.version, '1.0.79');

  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
  assert.ok(indexHtml.includes('content="v1.0.79"'));
  assert.ok(indexHtml.includes("expectedCache = 'aluminero-pro-v1.0.79'"));
  assert.ok(indexHtml.includes('/sw.js?v=1.0.79'));
});
