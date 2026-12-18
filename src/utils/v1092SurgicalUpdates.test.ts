import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  FREE_QUOTES_LIMIT,
  FREE_QUOTE_LIMIT_MODAL_COPY,
  QUICK_EXAMPLE_BUTTON_LABEL,
  QUICK_EXAMPLE_DEMO_BADGE,
  QUICK_EXAMPLE_WINDOW_PRESET,
  computeFreeQuotesUsedCount,
  evaluateFreeQuoteGate,
  formatFreeQuotesIndicator,
  hasUnlimitedQuotesAccess,
  syncFreeQuotesUsedOnSave,
} from './freeQuoteLimitLogic';
import {
  buildMxWhatsappUrl,
  buildUnifiedAdminDevicesDirectory,
  computeAdminExecutiveRetentionSummary,
  computeWorkshopRetention,
  deduplicateWorkshopsByPhone,
  normalizeMxPhone10,
} from './adminDevicesLogic';
import { APP_VERSION, APP_VERSION_SHORT } from './appVersion';
import type { CloudDeviceRecord } from './alumineroLogic';

test('v1.0.92 Req 1: Free 3-quote limit blocks 4th quote while preserving PRO and Promo Colega unlimited access', () => {
  assert.equal(FREE_QUOTES_LIMIT, 3);
  assert.equal(
    FREE_QUOTE_LIMIT_MODAL_COPY.title,
    '¡Completaste tus 3 cotizaciones gratis de prueba!'
  );
  assert.equal(
    FREE_QUOTE_LIMIT_MODAL_COPY.text,
    'Ya viste cuánto tiempo y material te ahorra Aluminero Pro. Activa tu Plan PRO para seguir cotizando sin límites.'
  );
  assert.equal(FREE_QUOTE_LIMIT_MODAL_COPY.primaryButton, 'Ver Planes PRO');

  // Discreet indicator format
  assert.equal(formatFreeQuotesIndicator(0), 'Plan Gratuito: 0 de 3 cotizaciones usadas');
  assert.equal(formatFreeQuotesIndicator(2), 'Plan Gratuito: 2 de 3 cotizaciones usadas');
  assert.equal(formatFreeQuotesIndicator(5), 'Plan Gratuito: 3 de 3 cotizaciones usadas');

  // Free user can create 1st, 2nd, 3rd quote; 4th is blocked
  assert.equal(
    evaluateFreeQuoteGate({ hasUnlimitedAccess: false, usedCount: 0 }).allowed,
    true
  );
  assert.equal(
    evaluateFreeQuoteGate({ hasUnlimitedAccess: false, usedCount: 2 }).allowed,
    true
  );
  const fourth = evaluateFreeQuoteGate({
    hasUnlimitedAccess: false,
    usedCount: 3,
  });
  assert.equal(fourth.allowed, false);
  assert.equal(fourth.reachedLimit, true);
  assert.equal(fourth.remaining, 0);

  // Existing quote remains editable/viewable without being blocked
  assert.equal(
    evaluateFreeQuoteGate({ hasUnlimitedAccess: false, usedCount: 3, isUpdatingExisting: true }).allowed,
    true
  );

  // Plan PRO & Promo Colega (3 días) keep unlimited quotes
  const futureMs = Date.now() + 2 * 24 * 60 * 60 * 1000;
  assert.equal(
    hasUnlimitedQuotesAccess({
      proActive: true,
      licencia: {
        active: true,
        expiresAt: futureMs,
        planCode: 'M',
        planLabel: 'PRO 30 días',
        activatedAt: Date.now(),
      },
    }),
    true
  );
  assert.equal(
    hasUnlimitedQuotesAccess({
      proActive: false,
      isTrialActive: true,
      licencia: {
        active: true,
        expiresAt: futureMs,
        planCode: 'G',
        planLabel: 'Promo Colega 3 días',
        activatedAt: Date.now(),
      },
    }),
    true
  );
  assert.equal(
    evaluateFreeQuoteGate({ hasUnlimitedAccess: true, usedCount: 25 }).allowed,
    true
  );
});

test('v1.0.92 Req 2: 1-click Quick Example preset uses canonical 3" sliding window 2.00 x 1.50 m without consuming free quotes', () => {
  assert.equal(
    QUICK_EXAMPLE_BUTTON_LABEL,
    '⚡ Ver ejemplo rápido (Ventana 2.00 x 1.50 m)'
  );
  assert.equal(QUICK_EXAMPLE_DEMO_BADGE, 'Ejemplo de demostración');
  assert.equal(QUICK_EXAMPLE_WINDOW_PRESET.anchoCm, 200);
  assert.equal(QUICK_EXAMPLE_WINDOW_PRESET.altoCm, 150);
  assert.equal(QUICK_EXAMPLE_WINDOW_PRESET.linea, '3');
  assert.equal(QUICK_EXAMPLE_WINDOW_PRESET.categoria, 'ventanas');
  assert.equal(QUICK_EXAMPLE_WINDOW_PRESET.apertura, 'corrediza');

  // Demo example bypasses gate even at 3/3 and never increments used count
  const demoGate = evaluateFreeQuoteGate({
    hasUnlimitedAccess: false,
    usedCount: 3,
    isDemoExample: true,
  });
  assert.equal(demoGate.allowed, true);

  const memMap = new Map<string, string>([['aluminero_free_quotes_used_v1', '1']]);
  const mockStorage = {
    getItem: (k: string) => memMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memMap.set(k, v);
    },
  };

  const countAfterDemo = syncFreeQuotesUsedOnSave({
    cotizacionesGuardadas: [{ folio: 'COT-001', cliente: 'Cliente 1' }, { folio: 'DEMO-001', isDemoExample: true }],
    isDemoExample: true,
    storage: mockStorage,
  });
  assert.equal(countAfterDemo, 1);

  // Demo-tagged quote records are ignored when counting used free quotes
  const countIgnoringDemo = computeFreeQuotesUsedCount({
    cotizacionesGuardadas: [
      { folio: 'COT-001', cliente: 'Cliente Real' },
      { folio: 'DEMO-1', isDemoExample: true },
      { folio: 'COT-002', cliente: 'Ejemplo de demostración' },
    ],
    persistedCount: 0,
  });
  assert.equal(countIgnoringDemo, 1);
});

test('v1.0.92 Req 3: Admin Master Directory deduplicates workshops by valid 10-digit phone, builds wa.me/52 URLs, and computes retention + 3/3 cap', () => {
  assert.equal(normalizeMxPhone10('+52 33 4589-2017'), '3345892017');
  assert.equal(normalizeMxPhone10('Sin teléfono'), '');
  assert.equal(normalizeMxPhone10('1111111111'), '');
  assert.equal(buildMxWhatsappUrl('3345892017'), 'https://wa.me/523345892017');
  assert.equal(buildMxWhatsappUrl(''), null);

  const singleRet = computeWorkshopRetention({
    activeDays: ['2026-12-10'],
    firstSeenAt: Date.UTC(2026, 11, 10, 10, 0),
    lastSeenAt: Date.UTC(2026, 11, 10, 12, 0),
  });
  assert.equal(singleRet.isRecurrent, false);
  assert.equal(singleRet.retentionLabel, '1 visita');

  const recRet = computeWorkshopRetention({
    activeDays: ['2026-12-10', '2026-12-12', '2026-12-14'],
    firstSeenAt: Date.UTC(2026, 11, 10, 10, 0),
    lastSeenAt: Date.UTC(2026, 11, 14, 15, 0),
  });
  assert.equal(recRet.isRecurrent, true);
  assert.equal(recRet.activeDaysCount, 3);
  assert.equal(recRet.retentionLabel, 'Recurrente 3 días');

  const now = Date.now();
  const baseDev = (overrides: Partial<CloudDeviceRecord>): CloudDeviceRecord => ({
    deviceId: 'ALM-0001',
    cliente: 'Taller Base',
    deviceLabel: 'Chrome',
    firstSeenAt: now - 3 * 86_400_000,
    lastSeenAt: now - 1000,
    ultimaConexion: now - 1000,
    totalSessions: 2,
    totalMinutes: 10,
    activeDays: ['2026-12-15'],
    proActive: false,
    plan: 'gratis',
    planCode: 'FREE',
    planLabel: 'Versión Gratuita',
    status: 'free',
    expiresAt: null,
    lastKey: '',
    updatedAt: now - 1000,
    revoked: false,
    blocked: false,
    trialActive: false,
    adminAssigned: false,
    ...overrides,
  });

  const dir = buildUnifiedAdminDevicesDirectory({
    cloudDevices: [
      baseDev({
        deviceId: 'ALM-1001',
        tallerNombre: 'Aluminios Jalisco',
        tallerWhatsapp: '33-4589-2017',
        estado: 'Jalisco',
        firstSeenAt: Date.UTC(2026, 11, 10, 12, 0),
        lastSeenAt: Date.UTC(2026, 11, 10, 15, 0),
        activeDays: ['2026-12-10'],
        cotizacionesUsadas: 2,
      }),
      // Duplicate phone on second device — should consolidate into 1 workshop row with union of activeDays & max cotizacionesUsadas
      baseDev({
        deviceId: 'ALM-1002',
        tallerNombre: 'Aluminios Jalisco',
        tallerWhatsapp: '+52 33 4589 2017',
        estado: 'Jalisco',
        firstSeenAt: Date.UTC(2026, 11, 12, 12, 0),
        lastSeenAt: Date.UTC(2026, 11, 12, 15, 0),
        activeDays: ['2026-12-12'],
        cotizacionesUsadas: 3,
      }),
      // Workshop with PRO plan
      baseDev({
        deviceId: 'ALM-2001',
        tallerNombre: 'Canceleria Norte',
        tallerWhatsapp: '81-2945-6789',
        estado: 'Nuevo León',
        proActive: true,
        plan: 'pro',
        planCode: 'M',
        planLabel: 'PRO 30 días',
        expiresAt: now + 20 * 86_400_000,
        firstSeenAt: Date.UTC(2026, 11, 10, 12, 0),
        lastSeenAt: Date.UTC(2026, 11, 11, 12, 0),
        activeDays: ['2026-12-10', '2026-12-11'],
        cotizacionesUsadas: 12,
      }),
      // Two different workshops without phone — MUST NOT merge!
      baseDev({
        deviceId: 'ALM-3001',
        tallerNombre: 'Taller A Sin Tel',
        tallerWhatsapp: '',
        firstSeenAt: Date.UTC(2026, 11, 14, 12, 0),
        lastSeenAt: Date.UTC(2026, 11, 14, 13, 0),
        activeDays: ['2026-12-14'],
        cotizacionesUsadas: 1,
      }),
      baseDev({
        deviceId: 'ALM-3002',
        tallerNombre: 'Taller B Sin Tel',
        tallerWhatsapp: '',
        firstSeenAt: Date.UTC(2026, 11, 15, 12, 0),
        lastSeenAt: Date.UTC(2026, 11, 15, 13, 0),
        activeDays: ['2026-12-15'],
        cotizacionesUsadas: 0,
      }),
    ],
    localRegistry: [],
    adminKeys: [],
    revokedDevicesMap: {},
    revokedKeys: [],
    selfDeviceId: '',
    nowMs: now,
  });

  const deduped = deduplicateWorkshopsByPhone(dir.devices);
  // 5 raw devices -> 4 unique workshops (ALM-1001 + ALM-1002 merged, ALM-3001 & ALM-3002 kept separate)
  assert.equal(deduped.length, 4);

  const jalisco = deduped.find((r) => r.phoneDigits10 === '3345892017');
  assert.ok(jalisco);
  assert.equal(jalisco.duplicateCount, 2);
  assert.equal(jalisco.cotizacionesUsadas, 3);
  assert.equal(jalisco.isRecurrent, true);
  assert.equal(jalisco.retentionLabel, 'Recurrente 2 días');
  assert.equal(jalisco.whatsappUrl, 'https://wa.me/523345892017');

  const execSummary = computeAdminExecutiveRetentionSummary(deduped, 3);
  assert.equal(execSummary.totalWorkshops, 4);
  assert.equal(execSummary.activeProPaidCount, 1);
  assert.equal(execSummary.freeCount, 3);
  assert.equal(execSummary.recurrentCount, 2);
  assert.equal(execSummary.singleVisitCount, 2);
  assert.equal(execSummary.freeCapReachedCount, 1);
});

test('v1.0.92 Req 4: Global version is 1.0.92 across config files without repeated parentheses in footer', () => {
  assert.equal(APP_VERSION, '1.0.92');
  assert.equal(APP_VERSION_SHORT, 'v92');

  const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
  assert.equal(pkg.version, '1.0.92');

  const manifest = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'public/manifest.json'), 'utf8'));
  assert.equal(manifest.version, '1.0.92');

  const sw = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8');
  assert.match(sw, /const APP_VERSION = '1\.0\.92';/);

  const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.match(html, /meta name="app-version" content="v1\.0\.92"/);

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes('Aluminero Pro • v{APP_VERSION}'));
  assert.ok(!appSrc.includes('(v{APP_VERSION})'));
});
