import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import {
  calcularDespiece,
  formatLicenseCountdownBadge,
  getHomeMenuTier,
  getToleranciasDefaultParaLinea,
  isEligibleForCloudBackup,
  isUnassignedAutoTrialDevice,
  parseAdminUrlShortcut,
  verifyAdminPassword,
  verifyRecoveryPin,
  type CloudDeviceRecord,
} from './alumineroLogic';
import {
  hasExplicitFullAccessFlag,
  hasFullAccessFromRecord,
  resolveGlobalFullAccess,
  resolvePlanBadgeText,
  shouldBypassAllGates,
} from './fullAccessLogic';
import { normalizeLicenciaState, PRESERVE_KEYS_ON_REPAIR } from './safeHydration';
import { getUnlockedSkinsForLicense } from './storageHelpers';
import {
  hasActivePlanForLevantamientoOutput,
  shouldRequireRegistrationForLevantamientoOutput,
} from './levantamientoLogic';

const ROOT = process.cwd();

test('v1.0.74 version, public/sw.js, Admin Panel credentials, cutting formulas, and preserved keys remain intact', () => {
  assert.equal(APP_VERSION, '1.0.74');
  assert.equal(APP_VERSION_LABEL, 'v1.0.74');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /const APP_VERSION = '1\.0\.74';/);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    version?: string;
  };
  assert.equal(pkg.version, '1.0.74');

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8')) as {
    version?: string;
  };
  assert.equal(manifest.version, '1.0.74');

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('content="v1.0.74"'));
  assert.ok(html.includes('/sw.js?v=1.0.74'));
  assert.ok(html.includes('aluminero-pro-v1.0.74'));

  // Regla quirúrgica 1: Credenciales y rutas del Panel de Administrador intactas
  assert.equal(verifyAdminPassword('1983'), true);
  assert.equal(verifyRecoveryPin('Olmos0310'), true);
  assert.equal(parseAdminUrlShortcut('?Admin=OlmosHer1983'), true);

  // Regla quirúrgica 2: Claves críticas preservadas al limpiar caché
  assert.ok(PRESERVE_KEYS_ON_REPAIR.has('aluminero_device_id_v1'));
  assert.ok(PRESERVE_KEYS_ON_REPAIR.has('aluminero_licencia_v1'));
  assert.ok(PRESERVE_KEYS_ON_REPAIR.has('aluminero_cortesias_vitalicias_v1'));
  assert.ok(PRESERVE_KEYS_ON_REPAIR.has('aluminero_inventario_v1'));
  assert.ok(PRESERVE_KEYS_ON_REPAIR.has('aluminero_taller_v1'));

  // Regla quirúrgica 3: Fórmulas matemáticas y descuentos de corte sin alteración
  const despiece = calcularDespiece({
    linea: '3',
    anchoCm: 240,
    altoCm: 120,
    color: 'natural',
    vidrio: 'claro6',
    hojas: 3,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: getToleranciasDefaultParaLinea('3'),
  });
  const rielRow = despiece.perfiles.find((p) => p.perfilId === 'alumer_7828');
  assert.ok(rielRow);
  assert.equal(rielRow.medidaCm, 237.2);
});

test('Master condition grants hasFullAccess/isPro for ALL 6 required flags across React state, localStorage, and Firestore', () => {
  const now = Date.now();
  const sixConditions: Array<{ label: string; rec: Record<string, unknown> }> = [
    { label: "plan === 'vitalicia'", rec: { plan: 'vitalicia' } },
    { label: "plan === 'pro'", rec: { plan: 'pro' } },
    { label: "tipo === 'prueba_gratis'", rec: { tipo: 'prueba_gratis' } },
    { label: 'cortesia === true', rec: { cortesia: true } },
    { label: 'isVitalicia === true', rec: { isVitalicia: true } },
    { label: 'isPro === true', rec: { isPro: true } },
  ];

  for (const c of sixConditions) {
    // 1) Evaluación directa del registro
    assert.equal(hasExplicitFullAccessFlag(c.rec), true, `Flag explícito falló para ${c.label}`);
    assert.equal(hasFullAccessFromRecord(c.rec, now), true, `hasFullAccessFromRecord falló para ${c.label}`);

    // 2) Hidratación desde localStorage (normalizeLicenciaState no debe descartarlo)
    const normalized = normalizeLicenciaState(c.rec);
    assert.ok(normalized, `normalizeLicenciaState descartó ${c.label}`);
    assert.equal(normalized?.active, true, `active debe ser true para ${c.label}`);

    // 3) Resolución desde estado React
    const fromReact = resolveGlobalFullAccess({
      deviceId: 'ALM-TEST01',
      licencia: c.rec,
      now,
    });
    assert.equal(fromReact.hasFullAccess, true, `React hasFullAccess falló para ${c.label}`);
    assert.equal(fromReact.isPro, true, `React isPro falló para ${c.label}`);
    assert.notEqual(fromReact.badgeText, 'Versión Gratuita', `Badge React no debe ser Versión Gratuita para ${c.label}`);
    assert.equal(shouldBypassAllGates(fromReact.hasFullAccess), true);

    // 4) Resolución desde localStorage raw sin estado React
    const fromLocal = resolveGlobalFullAccess({
      deviceId: 'ALM-TEST01',
      licencia: null,
      rawLocalLicencia: c.rec,
      now,
    });
    assert.equal(fromLocal.hasFullAccess, true, `localStorage hasFullAccess falló para ${c.label}`);
    assert.notEqual(fromLocal.badgeText, 'Versión Gratuita');

    // 5) Resolución desde Firestore devices/{deviceId} sin licencia local
    const fromCloud = resolveGlobalFullAccess({
      deviceId: 'ALM-TEST01',
      licencia: null,
      cloudDevice: {
        deviceId: 'ALM-TEST01',
        proActive: false,
        planCode: 'FREE',
        planLabel: 'Versión Gratuita',
        expiresAt: null,
        ...c.rec,
      } as Partial<CloudDeviceRecord>,
      now,
    });
    assert.equal(fromCloud.hasFullAccess, true, `Firestore hasFullAccess falló para ${c.label}`);
    assert.notEqual(fromCloud.badgeText, 'Versión Gratuita');
  }
});

test('Cortesías map (aluminero_cortesias_vitalicias_v1) unlocks 100% of app with PRO · Cortesía badge even without local licencia', () => {
  const res = resolveGlobalFullAccess({
    deviceId: 'ALM-CORT99',
    licencia: null,
    rawLocalLicencia: null,
    cortesiasMap: {
      'ALM-CORT99': {
        deviceId: 'ALM-CORT99',
        plan: 'vitalicia',
        tipo: 'prueba_gratis',
        active: true,
        key: 'AP-P-CORT99',
        nota: 'Cortesía interna',
        updatedAt: Date.now(),
      },
    },
  });

  assert.equal(res.hasFullAccess, true);
  assert.equal(res.isPro, true);
  assert.equal(res.isCortesia, true);
  assert.equal(res.isVitalicia, true);
  assert.equal(res.isTimedTrial, false);
  assert.equal(res.badgeText, 'PRO · Cortesía');
  assert.ok(res.effectiveLicencia);
  assert.equal(res.effectiveLicencia?.cortesia, true);
  assert.equal(res.effectiveLicencia?.tipo, 'prueba_gratis');
});

test('TopBar badge displays PRO · Vitalicia or PRO · Cortesía and never reverts to Versión Gratuita', () => {
  const now = Date.now();
  assert.equal(
    formatLicenseCountdownBadge({ plan: 'vitalicia', expiresAt: null }, null, now).text,
    'PRO · Vitalicia'
  );
  assert.equal(
    formatLicenseCountdownBadge({ isVitalicia: true, expiresAt: null }, null, now).text,
    'PRO · Vitalicia'
  );
  assert.equal(
    formatLicenseCountdownBadge({ tipo: 'prueba_gratis', expiresAt: null }, null, now).text,
    'PRO · Cortesía'
  );
  assert.equal(
    formatLicenseCountdownBadge({ cortesia: true, expiresAt: null }, null, now).text,
    'PRO · Cortesía'
  );
  assert.equal(
    resolvePlanBadgeText(null, { hasFullAccess: true, isVitalicia: true, isCortesia: false }, now),
    'PRO · Vitalicia'
  );
  assert.equal(
    resolvePlanBadgeText(null, { hasFullAccess: true, isVitalicia: false, isCortesia: true }, now),
    'PRO · Cortesía'
  );
  // Versión gratuita sin banderas sí mantiene 'Versión Gratuita'
  assert.equal(
    resolvePlanBadgeText(null, { hasFullAccess: false, isVitalicia: false, isCortesia: false }, now),
    'Versión Gratuita'
  );
});

test('Firestore & local sync helpers never wipe Vitalicia/PRO/Cortesía devices as unassigned auto-trials', () => {
  assert.equal(
    isUnassignedAutoTrialDevice({
      lastKey: '',
      adminAssigned: false,
      trialActive: false,
      planCode: 'FREE',
      proActive: true,
      plan: 'vitalicia',
    }),
    false
  );
  assert.equal(
    isUnassignedAutoTrialDevice({
      lastKey: '',
      adminAssigned: false,
      trialActive: false,
      planCode: 'P',
      proActive: true,
      tipo: 'prueba_gratis',
    }),
    false
  );
  assert.equal(
    isUnassignedAutoTrialDevice({
      lastKey: '',
      adminAssigned: false,
      trialActive: false,
      planCode: 'V',
      proActive: true,
      cortesia: true,
    }),
    false
  );
  assert.equal(
    isUnassignedAutoTrialDevice({
      lastKey: '',
      adminAssigned: false,
      trialActive: false,
      planCode: 'V',
      proActive: true,
      isVitalicia: true,
    }),
    false
  );
  assert.equal(
    isUnassignedAutoTrialDevice({
      lastKey: '',
      adminAssigned: false,
      trialActive: false,
      planCode: 'PRO',
      proActive: true,
      isPro: true,
    }),
    false
  );
});

test('Vitalicia and Cortesía unlock all 4 skins, pro_annual menu tier, cloud backup, and Levantamiento output without registration', () => {
  const vitaliciaLic = normalizeLicenciaState({ plan: 'vitalicia' })!;
  const cortesiaLic = normalizeLicenciaState({ tipo: 'prueba_gratis', cortesia: true })!;

  assert.deepEqual(getUnlockedSkinsForLicense(vitaliciaLic, true), [
    'basica',
    'navidena',
    'ejecutiva',
    'industrial',
  ]);
  assert.deepEqual(getUnlockedSkinsForLicense(cortesiaLic, true), [
    'basica',
    'navidena',
    'ejecutiva',
    'industrial',
  ]);
  assert.equal(getHomeMenuTier(vitaliciaLic, true), 'pro_annual');
  assert.equal(getHomeMenuTier(cortesiaLic, true), 'pro_annual');
  assert.equal(isEligibleForCloudBackup(vitaliciaLic, false), true);
  assert.equal(isEligibleForCloudBackup(cortesiaLic, false), true);

  assert.equal(
    hasActivePlanForLevantamientoOutput({ isVitalicia: true, isRegistered: false }),
    true
  );
  assert.equal(
    shouldRequireRegistrationForLevantamientoOutput({
      hasFullAccess: true,
      isRegistered: false,
    }),
    false
  );
  assert.equal(
    shouldRequireRegistrationForLevantamientoOutput({
      licencia: { isVitalicia: true },
      isRegistered: false,
    }),
    false
  );
});

test('Blocked or revoked cloud status still overrides full access when explicitly revoked by admin', () => {
  const blockedRes = resolveGlobalFullAccess({
    deviceId: 'ALM-BLK01',
    licencia: { plan: 'vitalicia', isVitalicia: true },
    cloudDevice: {
      deviceId: 'ALM-BLK01',
      blocked: true,
      planCode: 'BLOCKED',
      proActive: false,
    },
  });
  assert.equal(blockedRes.hasFullAccess, false);
  assert.equal(blockedRes.badgeText, 'Versión Gratuita');
});

test('App.tsx, UnifiedWorkshopGateModal, TopBarAndDrawer, and PedidosProveedoresPanel wire hasFullAccess bypasses cleanly', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /resolveGlobalFullAccess/);
  assert.match(appSrc, /const needsFirstTimeWorkshopGate = hasFullAccess \? false : !isUserRegisteredAndAccepted;/);
  assert.match(appSrc, /if \(shouldBypassAllGates\(hasFullAccess\)\)/);
  assert.match(appSrc, /open=\{!hasFullAccess && unifiedGateTarget !== null\}/);
  assert.match(appSrc, /hasFullAccess=\{hasFullAccess\}/);
  assert.match(appSrc, /isVitalicio=\{isVitalicioLicense\(licencia\)\}/);

  const gateSrc = fs.readFileSync(path.join(ROOT, 'src/components/UnifiedWorkshopGateModal.tsx'), 'utf8');
  assert.match(gateSrc, /if \(hasFullAccess\) return null;/);

  const pedidosSrc = fs.readFileSync(path.join(ROOT, 'src/components/PedidosProveedoresPanel.tsx'), 'utf8');
  assert.match(pedidosSrc, /const effectiveFullAccess = Boolean\(isVitalicio \|\| hasFullAccess\);/);
});
