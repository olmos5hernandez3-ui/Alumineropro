import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import {
  ASSISTANT_DIALOGS_ENABLED_TOAST,
  ASSISTANT_DIALOGS_MUTED_TOAST,
  ASSISTANT_MULTI_TAP_WINDOW_MS,
  ASSISTANT_TAP_TOAST_DURATION_MS,
  classifyAssistantMultiTap,
  PREVIEW_MODAL_VISIBILITY_EVENT,
} from './assistantUiHelpers';
import {
  buildBridgePayloadFromPieza,
  formatVidrioLabelForModulacion,
  LEV_COLOR_ALUMINIO_OPTS,
  LEV_COLOR_VIDRIO_OPTS,
  normalizeLevColorAluminioLabel,
  normalizeLevColorVidrioLabel,
  resolveColorAluminioFromLevantamiento,
  resolveVidrioFromLevantamiento,
} from './levantamientoLogic';
import {
  normalizeLicenciaState,
  PRESERVE_KEYS_ON_REPAIR,
} from './safeHydration';
import {
  verifyAdminPassword,
  verifyRecoveryPin,
  parseAdminUrlShortcut,
} from './alumineroLogic';
import { KEYS } from './storageHelpers';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('v1.0.71 version and public/sw.js are synchronized and Admin credentials remain untouched', () => {
  assert.equal(APP_VERSION, '1.0.71');
  assert.equal(APP_VERSION_LABEL, 'v1.0.71');

  const sw = readRepoFile('public/sw.js');
  assert.match(sw, /^const APP_VERSION = '1\.0\.71';/m);
  const pkg = JSON.parse(readRepoFile('package.json'));
  assert.equal(pkg.version, '1.0.71');
  const manifest = JSON.parse(readRepoFile('public/manifest.json'));
  assert.equal(manifest.version, '1.0.71');
  const html = readRepoFile('index.html');
  assert.ok(html.includes('content="v1.0.71"'));
  assert.ok(html.includes('/sw.js?v=1.0.71'));

  // Regla quirúrgica #1: acceso y credenciales de Admin intactos
  assert.equal(verifyAdminPassword('1983'), true);
  assert.equal(verifyRecoveryPin('Olmos0310'), true);
  assert.equal(parseAdminUrlShortcut('?Admin=OlmosHer1983'), true);
});

test('1. Quote and Contract Preview use full-screen h-[100dvh] flex-col overflow-hidden layout, responsive tables, fixed bottom action bars, and hide floating assistant', () => {
  const pdfSrc = readRepoFile('src/components/PdfPreviewModal.tsx');
  assert.ok(pdfSrc.includes('h-[100dvh]'));
  assert.ok(pdfSrc.includes('flex flex-col overflow-hidden'));
  assert.ok(pdfSrc.includes('flex-1 overflow-y-auto px-3 py-3'));
  assert.ok(pdfSrc.includes('table-fixed'));
  assert.ok(!pdfSrc.includes('min-w-[520px]'));
  assert.ok(pdfSrc.includes('shrink-0 border-t border-slate-700/80 bg-slate-900/95 backdrop-blur px-3 py-2.5 z-30'));
  assert.ok(pdfSrc.includes('grid grid-cols-2 gap-2'));
  assert.ok(pdfSrc.includes('WhatsApp / Compartir'));
  assert.ok(pdfSrc.includes('Descargar PDF'));
  assert.ok(pdfSrc.includes('✅ Enviar Cotización Interactiva (1 toque)'));
  assert.ok(pdfSrc.includes(PREVIEW_MODAL_VISIBILITY_EVENT));

  const contratoSrc = readRepoFile('src/components/ContratoModal.tsx');
  assert.ok(contratoSrc.includes('h-[100dvh]'));
  assert.ok(contratoSrc.includes('overflow-hidden flex flex-col'));
  assert.ok(contratoSrc.includes('flex-1 overflow-y-auto px-3 py-3'));
  assert.ok(contratoSrc.includes('table-fixed'));
  assert.ok(!contratoSrc.includes('min-w-[560px]'));
  assert.ok(contratoSrc.includes('shrink-0 border-t border-slate-700/80 bg-slate-900/95 backdrop-blur px-3 py-2.5 z-30'));
  assert.ok(contratoSrc.includes(PREVIEW_MODAL_VISIBILITY_EVENT));
});

test('2. Admin courtesy PRO ($0 MXN) is isolated in AdminCortesiaProSection, writes plan=vitalicia & tipo=prueba_gratis & active=true & serverTimestamp(), and preserves license/device/inventory keys on cache repair', () => {
  const cortesiaSrc = readRepoFile('src/components/AdminCortesiaProSection.tsx');
  assert.ok(cortesiaSrc.includes('cortesiaDeviceId'));
  assert.ok(cortesiaSrc.includes('cortesiaNota'));
  assert.ok(cortesiaSrc.includes('isActivatingCortesia'));
  assert.ok(cortesiaSrc.includes('activatePermanentCortesiaInCloud'));
  assert.ok(cortesiaSrc.includes('✅ Licencia PRO Permanente activada'));

  const cloudSrc = readRepoFile('src/utils/cloudSync.ts');
  assert.ok(cloudSrc.includes('signInAnonymously(auth)'));
  assert.ok(cloudSrc.includes("plan: 'vitalicia'"));
  assert.ok(cloudSrc.includes("tipo: 'prueba_gratis'"));
  assert.ok(cloudSrc.includes('active: true'));
  assert.ok(cloudSrc.includes('updatedAt: serverTimestamp()'));

  const rulesSrc = readRepoFile('firestore.rules');
  assert.ok(rulesSrc.includes("'vitalicia'"));
  assert.ok(rulesSrc.includes("'tipo'"));
  assert.ok(rulesSrc.includes("'active'"));
  assert.ok(rulesSrc.includes('isValidServerOrMsTimestamp(data.updatedAt)'));

  // Persistencia de estado vitalicia / prueba_gratis y exclusión de limpieza de caché
  const hydrated = normalizeLicenciaState({
    active: true,
    plan: 'vitalicia',
    planCode: 'P',
    planLabel: 'PRO Permanente (Prueba / Cortesía)',
    expiresAt: null,
    activatedAt: Date.now(),
    tipo: 'prueba_gratis',
  });
  assert.equal(hydrated?.plan, 'vitalicia');
  assert.equal(hydrated?.tipo, 'prueba_gratis');
  assert.equal(hydrated?.active, true);

  assert.equal(PRESERVE_KEYS_ON_REPAIR.has(KEYS.DEVICE_ID), true);
  assert.equal(PRESERVE_KEYS_ON_REPAIR.has(KEYS.LICENCIA), true);
  assert.equal(PRESERVE_KEYS_ON_REPAIR.has(KEYS.CORTESIAS_VITALICIAS), true);
  assert.equal(PRESERVE_KEYS_ON_REPAIR.has(KEYS.INVENTARIO), true);
  assert.equal(PRESERVE_KEYS_ON_REPAIR.has(KEYS.TALLER), true);
});

test('3. FloatingAssistant multi-tap classifier supports 1 tap (open), 2 taps (mute dialogs), and 3 taps (enable dialogs) within 500ms window and 2s toast', () => {
  assert.equal(ASSISTANT_MULTI_TAP_WINDOW_MS, 500);
  assert.equal(ASSISTANT_TAP_TOAST_DURATION_MS, 2000);
  assert.equal(classifyAssistantMultiTap(1), 'open_modal');
  assert.equal(classifyAssistantMultiTap(2), 'mute_dialogs');
  assert.equal(classifyAssistantMultiTap(3), 'enable_dialogs');
  assert.equal(classifyAssistantMultiTap(4), 'enable_dialogs');
  assert.equal(
    ASSISTANT_DIALOGS_MUTED_TOAST,
    '🔇 Diálogos del asistente desactivados (3 toques para activar)'
  );
  assert.equal(
    ASSISTANT_DIALOGS_ENABLED_TOAST,
    '💬 Diálogos del asistente activados'
  );

  const floatSrc = readRepoFile('src/components/FloatingAssistant.tsx');
  assert.ok(floatSrc.includes('classifyAssistantMultiTap'));
  assert.ok(floatSrc.includes('saveAvatarTipsEnabledSync'));
  assert.ok(floatSrc.includes('PREVIEW_MODAL_VISIBILITY_EVENT'));
  assert.ok(floatSrc.includes('floating-assistant-tap-toast'));
});

test('4. Levantamiento Rápido includes all requested Profile Color and Glass Color options and preserves them into Cotizador and Modulación de Cortes', () => {
  const alumLabels = LEV_COLOR_ALUMINIO_OPTS.map((o) => o.label);
  assert.deepEqual(alumLabels, [
    'Natural (Anodizado)',
    'Blanco',
    'Negro',
    'Bronce / Champagne',
    'Madera / Sublimado',
    'Otro',
  ]);

  const vidrioLabels = LEV_COLOR_VIDRIO_OPTS.map((o) => o.label);
  assert.deepEqual(vidrioLabels, [
    'Claro (Transparente)',
    'Tintex (Verde)',
    'Filtrasol (Gris/Humo)',
    'Esmerilado / Satinado',
    'Reflecta / Bronce',
    'Sin vidrio (Solo estructura)',
  ]);

  assert.equal(resolveColorAluminioFromLevantamiento('Natural (Anodizado)'), 'natural');
  assert.equal(resolveColorAluminioFromLevantamiento('Blanco'), 'blanco');
  assert.equal(resolveColorAluminioFromLevantamiento('Negro'), 'negro');
  assert.equal(resolveColorAluminioFromLevantamiento('Bronce / Champagne'), 'madera');
  assert.equal(resolveColorAluminioFromLevantamiento('Madera / Sublimado'), 'madera');

  assert.equal(resolveVidrioFromLevantamiento('Claro (Transparente)').vidrio, 'claro6');
  assert.equal(resolveVidrioFromLevantamiento('Tintex (Verde)').vidrio, 'tintex6');
  assert.equal(resolveVidrioFromLevantamiento('Filtrasol (Gris/Humo)').vidrio, 'filtrasol6');
  assert.equal(resolveVidrioFromLevantamiento('Esmerilado / Satinado').relleno.materialId, 'temp-esmerilado');
  assert.equal(resolveVidrioFromLevantamiento('Reflecta / Bronce').relleno.materialId, 'flot-reflecta-azul');
  assert.equal(resolveVidrioFromLevantamiento('Sin vidrio (Solo estructura)').sinVidrio, true);

  // Normalizers handle legacy labels gracefully
  assert.equal(normalizeLevColorAluminioLabel('Natural'), 'Natural (Anodizado)');
  assert.equal(normalizeLevColorAluminioLabel('Madera'), 'Madera / Sublimado');
  assert.equal(normalizeLevColorVidrioLabel('Vidrio claro'), 'Claro (Transparente)');
  assert.equal(normalizeLevColorVidrioLabel('Sin vidrio'), 'Sin vidrio (Solo estructura)');

  // Bridge payload to Cotizador / Modulación preserves colorAluminio & colorVidrio
  const piezaDemo = {
    id: 'p-1',
    tipo: 'Ventana Corrediza',
    area: 'Sala',
    anchoCm: 150,
    altoCm: 120,
    cant: 2,
    lineaPerfil: 'Línea 3"',
    colorAluminio: 'Negro',
    colorVidrio: 'Tintex (Verde)',
    mosquitero: 'Sin mosquitero',
    notas: '',
    foto: '',
  };
  const cotBridge = buildBridgePayloadFromPieza(piezaDemo, 'Cliente Demo', 'cotizacion');
  assert.ok(cotBridge.payload);
  assert.equal(cotBridge.payload.color, 'negro');
  assert.equal(cotBridge.payload.colorAluminio, 'Negro');
  assert.equal(cotBridge.payload.vidrio, 'tintex6');
  assert.equal(cotBridge.payload.colorVidrio, 'Tintex (Verde)');

  const modBridge = buildBridgePayloadFromPieza(piezaDemo, 'Cliente Demo', 'modulacion');
  assert.ok(modBridge.payload);
  assert.equal(modBridge.payload.color, 'negro');
  assert.equal(modBridge.payload.colorAluminio, 'Negro');
  assert.equal(modBridge.payload.vidrio, 'tintex6');
  assert.equal(modBridge.payload.colorVidrio, 'Tintex (Verde)');

  assert.equal(formatVidrioLabelForModulacion('Tintex (Verde)'), 'Tintex (Verde) 6 mm');
  assert.equal(
    formatVidrioLabelForModulacion('Sin vidrio (Solo estructura)'),
    'Sin vidrio (Solo estructura)'
  );
});
