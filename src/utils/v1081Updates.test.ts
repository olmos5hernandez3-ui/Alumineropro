import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildPresupuestoInteractivoFromHoja,
  buildSendInteractiveQuoteToClientWhatsappUrl,
  buildWhatsappPhoneDigits,
  recalculatePresupuestoWithAcabados,
  splitClientPhoneForWhatsapp,
} from './presupuestoInteractivo';
import {
  formatQuoteViewsBadge,
  shouldTrackInteractiveQuoteView,
} from './presupuestoAcabadosLogic';
import { DEFAULT_TALLER } from './storageHelpers';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';

const ROOT = process.cwd();

test('1. View tracking increments vistas + ultimaVista on external open and updates Historial badge', () => {
  const tracked = new Set<string>();
  assert.equal(
    shouldTrackInteractiveQuoteView({
      quoteId: 'COT-EXT081',
      isAdminLoggedIn: false,
      alreadyTrackedIds: tracked,
    }),
    true
  );
  assert.equal(
    shouldTrackInteractiveQuoteView({
      quoteId: 'COT-EXT081',
      isAdminLoggedIn: true,
      alreadyTrackedIds: tracked,
    }),
    false
  );

  const badgeUnopened = formatQuoteViewsBadge(0, null);
  assert.equal(badgeUnopened.label, '👁️ Sin abrir');

  const badgeOpenedOnce = formatQuoteViewsBadge(1, 1797186581000);
  assert.equal(badgeOpenedOnce.label, '👁️ Vista 1 vez');
  assert.ok(badgeOpenedOnce.ultimaVistaLabel.length > 0);

  const cloudSyncSrc = fs.readFileSync(path.join(ROOT, 'src/utils/cloudSync.ts'), 'utf-8');
  assert.ok(cloudSyncSrc.includes('vistas: increment(1)'));
  assert.ok(cloudSyncSrc.includes('ultimaVista: now'));
  assert.ok(cloudSyncSrc.includes('getDocFromServer(ref)'));
});

test('2. Finish selector recalculates subtotal, total, and anticipo live even without prebuilt acabadosConfig', () => {
  const baseDoc = buildPresupuestoInteractivoFromHoja({
    id: 'COT-FIN081',
    folio: 'COT-2026-0081',
    taller: {
      ...DEFAULT_TALLER,
      utilidadManoObraPct: 35,
      preciosPorAcabado: {
        ...DEFAULT_TALLER.preciosPorAcabado,
        natural: 700,
        negro: 950,
      },
      rellenoPreciosM2: {
        ...DEFAULT_TALLER.rellenoPreciosM2,
        'flot-claro__6': 520,
        'flot-filtrasol__6': 780,
      },
    },
    hoja: {
      proyecto: 'Casa Prueba 81',
      clienteTel: '',
      clienteDir: 'Av. Juárez 45',
      descuentoPct: 0,
      incluirIva: true,
      anticipoPct: 50,
      vigenciaDias: 15,
      tiempoEntrega: '5 a 7 días hábiles',
      partidas: [
        {
          id: 'p-1',
          etiqueta: 'Ventana Sala',
          area: 'Sala',
          linea: 'l3',
          color: 'natural',
          vidrio: 'claro6',
          apertura: 'corrediza',
          anchoCm: 150,
          altoCm: 120,
          cantidad: 1,
          totalLinea: 3600,
          cobrarMinM2: false,
        } as unknown as import('./storageHelpers').HojaState['partidas'][number],
      ],
    },
    permitirCambioAcabados: true,
  });

  const updated = recalculatePresupuestoWithAcabados(baseDoc, {
    color: 'negro',
    vidrio: 'filtrasol6',
    apertura: 'proyeccion',
  });
  assert.ok(updated.subtotal > baseDoc.subtotal);
  assert.ok(updated.total > baseDoc.total);
  assert.ok(updated.anticipoSugerido > baseDoc.anticipoSugerido);
  assert.equal(updated.acabadosSeleccionados?.color, 'negro');
  assert.equal(updated.acabadosSeleccionados?.vidrio, 'filtrasol6');
  assert.equal(updated.acabadosSeleccionados?.apertura, 'proyeccion');

  // Fallback when acabadosConfig is absent on an older doc
  const withoutConfig = { ...baseDoc, acabadosConfig: null };
  const recalculatedFallback = recalculatePresupuestoWithAcabados(withoutConfig, {
    color: 'madera',
    vidrio: 'tintex6',
    apertura: 'proyeccion',
  });
  assert.equal(recalculatedFallback.acabadosSeleccionados?.color, 'madera');
  assert.ok(recalculatedFallback.total > baseDoc.total);
});

test('3. WhatsApp interactive quote link has no hardcoded phone, supports editable +52 prefix and empty contact picker', () => {
  const doc = buildPresupuestoInteractivoFromHoja({
    id: 'COT-WA081',
    folio: 'COT-2026-0082',
    taller: DEFAULT_TALLER,
    hoja: {
      proyecto: 'Cliente Sin Tel',
      clienteTel: '',
      clienteDir: '',
      descuentoPct: 0,
      incluirIva: false,
      anticipoPct: 50,
      vigenciaDias: 15,
      tiempoEntrega: '5 días',
      partidas: [
        {
          id: 'p-1',
          etiqueta: 'Ventana',
          area: 'Recámara',
          linea: 'l2',
          color: 'natural',
          vidrio: 'claro6',
          apertura: 'corrediza',
          anchoCm: 100,
          altoCm: 100,
          cantidad: 1,
          totalLinea: 2000,
          cobrarMinM2: true,
        } as unknown as import('./storageHelpers').HojaState['partidas'][number],
      ],
    },
  });

  const shareUrl = 'https://alumineropro.pages.dev/?cot=COT-WA081';

  // Empty phone -> opens general WhatsApp contact picker (no fixed number!)
  const generalUrl = buildSendInteractiveQuoteToClientWhatsappUrl({
    doc,
    shareUrl,
    recipientPhone: '',
    countryPrefix: '+52',
  });
  assert.ok(generalUrl.startsWith('https://wa.me/?text='));
  assert.equal(generalUrl.includes('5665310723'), false);

  // User types 10-digit client phone with default +52
  const mxUrl = buildSendInteractiveQuoteToClientWhatsappUrl({
    doc,
    shareUrl,
    recipientPhone: '33 1234 5678',
    countryPrefix: '+52',
  });
  assert.ok(mxUrl.startsWith('https://wa.me/523312345678?text='));

  // User edits international prefix (e.g. +1)
  const usUrl = buildSendInteractiveQuoteToClientWhatsappUrl({
    doc,
    shareUrl,
    recipientPhone: '5551234567',
    countryPrefix: '+1',
  });
  assert.ok(usUrl.startsWith('https://wa.me/15551234567?text='));

  // Helper splitClientPhoneForWhatsapp & buildWhatsappPhoneDigits
  assert.deepEqual(splitClientPhoneForWhatsapp(''), { prefix: '+52', localNumber: '' });
  assert.deepEqual(splitClientPhoneForWhatsapp('+52 3312345678'), {
    prefix: '+52',
    localNumber: '3312345678',
  });
  assert.equal(buildWhatsappPhoneDigits({ prefix: '+52', phone: '' }), '');
  assert.equal(buildWhatsappPhoneDigits({ prefix: '+52', phone: '523312345678' }), '523312345678');
});

test('4. Cache & app version explicitly updated to v1.0.81 across all versioned files', () => {
  assert.equal(APP_VERSION, '1.0.81');
  assert.equal(APP_VERSION_LABEL, 'v1.0.81');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf-8');
  assert.ok(sw.includes("const APP_VERSION = '1.0.81';"));

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf-8'));
  assert.equal(manifest.version, '1.0.81');

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
  assert.equal(pkg.version, '1.0.81');

  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
  assert.ok(indexHtml.includes('content="v1.0.81"'));
  assert.ok(indexHtml.includes("expectedCache = 'aluminero-pro-v1.0.81'"));
  assert.ok(indexHtml.includes('/sw.js?v=1.0.81'));

  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf-8');
  assert.ok(viteCfg.includes("return '1.0.81';"));
});
