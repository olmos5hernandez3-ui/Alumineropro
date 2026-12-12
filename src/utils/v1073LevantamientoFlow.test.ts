import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import {
  hasActivePlanForLevantamientoOutput,
  LEVANTAMIENTO_OUTPUT_REGISTER_SUBTITLE,
  shouldRequireRegistrationForLevantamientoOutput,
} from './levantamientoLogic';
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

  // Mandatory Surgical Rule #1: Admin panel credentials & URL shortcut untouched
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
  const rielRow = res.perfiles.find((p) => p.perfilId === 'alumer_7828');
  assert.ok(rielRow);
  assert.equal(rielRow.medidaCm, 237.2);
});

test('hasActivePlanForLevantamientoOutput & shouldRequireRegistrationForLevantamientoOutput validate all plan states accurately', () => {
  const now = 1_770_000_000_000;

  // Unregistered free user -> requires registration on output
  assert.equal(
    hasActivePlanForLevantamientoOutput({ isPro: false, plan: 'gratis', isRegistered: false }, now),
    false
  );
  assert.equal(
    shouldRequireRegistrationForLevantamientoOutput(
      { isPro: false, plan: 'gratis', isRegistered: false },
      now
    ),
    true
  );

  // Registered free user -> already registered, does NOT re-prompt
  assert.equal(
    shouldRequireRegistrationForLevantamientoOutput(
      { isPro: false, plan: 'gratis', isRegistered: true },
      now
    ),
    false
  );

  // Active plan flags bypass registration modal immediately (even if unregistered)
  assert.equal(shouldRequireRegistrationForLevantamientoOutput({ isPro: true, isRegistered: false }, now), false);
  assert.equal(shouldRequireRegistrationForLevantamientoOutput({ plan: 'vitalicia', isRegistered: false }, now), false);
  assert.equal(shouldRequireRegistrationForLevantamientoOutput({ plan: 'pro', isRegistered: false }, now), false);
  assert.equal(shouldRequireRegistrationForLevantamientoOutput({ tipo: 'prueba_gratis', isRegistered: false }, now), false);
  assert.equal(shouldRequireRegistrationForLevantamientoOutput({ cortesia: true, isRegistered: false }, now), false);

  // Active license object variants bypass registration modal
  assert.equal(
    shouldRequireRegistrationForLevantamientoOutput(
      {
        isRegistered: false,
        licencia: { active: true, plan: 'vitalicia', tipo: 'prueba_gratis', expiresAt: null },
      },
      now
    ),
    false
  );
  assert.equal(
    shouldRequireRegistrationForLevantamientoOutput(
      {
        isRegistered: false,
        licencia: { active: true, plan: 'pro', expiresAt: now + 86_400_000 },
      },
      now
    ),
    false
  );

  // Expired license without registration -> requires registration
  assert.equal(
    shouldRequireRegistrationForLevantamientoOutput(
      {
        isRegistered: false,
        licencia: { active: true, plan: 'pro', expiresAt: now - 1000 },
      },
      now
    ),
    true
  );
});

test('Levantamiento Rápido entry is unblocked and registration modal triggers only on final output actions with required subtitle', () => {
  const appSrc = readRepoFile('src/App.tsx');
  const levSrc = readRepoFile('src/components/LevantamientoRapido.tsx');
  const gateSrc = readRepoFile('src/components/UnifiedWorkshopGateModal.tsx');
  const legalSrc = readRepoFile('src/components/LegalModal.tsx');

  // Exact required subtitle
  assert.equal(
    LEVANTAMIENTO_OUTPUT_REGISTER_SUBTITLE,
    'Registra tu taller gratis para descargar el PDF, enviarlo por WhatsApp o pasarlo a cotización'
  );

  // Entry from MainMenuView and FloatingAssistant opens Levantamiento directly (no gate)
  assert.ok(appSrc.includes('onOpenLevantamiento={openLevantamientoLazy}'));
  assert.ok(!appSrc.includes("requestActiveToolAccess('levantamiento'"));

  // LevantamientoRapido receives onRequireRegistration and wraps final outputs
  assert.ok(appSrc.includes('onRequireRegistration={requestRegistrationForAction}'));
  assert.ok(levSrc.includes('runOutputWithRegistration'));
  assert.ok(levSrc.includes('LEVANTAMIENTO_OUTPUT_REGISTER_SUBTITLE'));

  // UnifiedWorkshopGateModal supports customSubtitle and sits above #lev-root (z-index 10040)
  assert.ok(gateSrc.includes('customSubtitle?: string;'));
  assert.ok(gateSrc.includes('id="unified-workshop-gate-subtitle"'));
  assert.ok(gateSrc.includes('z-[10060]'));
  assert.ok(legalSrc.includes('z-[10070]'));
});
