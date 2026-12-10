import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import {
  ADMIN_PROTECTED_EMAIL,
  buildUnifiedAdminDevicesDirectory,
  hasValidWorkshopPhone,
  identifySafeTestCleanupPlan,
  isExplicitOrPatternTestDevice,
  isProtectedAdminAccount,
} from './adminDevicesLogic';

const ROOT = process.cwd();

test('1. Version v1.0.65 is synchronized across appVersion, package.json, manifest.json, sw.js, index.html, and vite.config.ts', () => {
  assert.equal(APP_VERSION, '1.0.65');
  assert.equal(APP_VERSION_LABEL, 'v1.0.65');

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    version?: string;
  };
  assert.equal(pkg.version, '1.0.65');

  const manifest = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8')
  ) as { version?: string };
  assert.equal(manifest.version, '1.0.65');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /const APP_VERSION = '1\.0\.65';/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /meta name="app-version" content="v1\.0\.65"/);
  assert.match(html, /manifest\.json\?v=1\.0\.65/);
  assert.match(html, /aluminero-pro-v1\.0\.65/);
  assert.match(html, /sw\.js\?v=1\.0\.65/);

  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
  assert.match(viteCfg, /return '1\.0\.65';/);
});

test('2. Fake/demo users and invalid-phone test entries are flagged while olmos5hernandez3@gmail.com and real valid-phone workshops are strictly protected', () => {
  assert.equal(ADMIN_PROTECTED_EMAIL, 'olmos5hernandez3@gmail.com');

  // Admin account is NEVER flagged even without phone
  assert.equal(
    isProtectedAdminAccount({
      deviceId: 'ALM-ADMIN01',
      linkedEmail: 'olmos5hernandez3@gmail.com',
    }),
    true
  );
  assert.equal(
    isExplicitOrPatternTestDevice({
      deviceId: 'ALM-ADMIN01',
      linkedEmail: 'olmos5hernandez3@gmail.com',
      tallerNombre: 'Taller Móvil',
      telefono: '',
      requireValidPhone: true,
    }),
    false
  );

  // Valid vs fake phones
  assert.equal(hasValidWorkshopPhone('33-4892-7104'), true);
  assert.equal(hasValidWorkshopPhone('551-234-56-78'), false);
  assert.equal(hasValidWorkshopPhone('558-765-43-21'), false);
  assert.equal(hasValidWorkshopPhone('331-234-56-78'), false);
  assert.equal(hasValidWorkshopPhone(''), false);
  assert.equal(hasValidWorkshopPhone('12345'), false);

  // All requested fake/demo names & phones are flagged
  const fakeCases = [
    { deviceId: 'ALM-DEMO01', tallerNombre: 'Taller Demo', telefono: '33-4892-7104' },
    { deviceId: 'ALM-NORT01', tallerNombre: 'Aluminio del Norte', telefono: '33-4892-7104' },
    { deviceId: 'ALM-NORT02', tallerNombre: 'Aluminios del Norte', telefono: '33-4892-7104' },
    { deviceId: 'ALM-VALL01', tallerNombre: 'Aluminio Del Valle', telefono: '33-4892-7104' },
    { deviceId: 'ALM-SINC01', tallerNombre: 'Aluminios Sincronizados', telefono: '33-4892-7104' },
    { deviceId: 'ALM-MOVI01', tallerNombre: 'Taller Móvil', telefono: '33-4892-7104' },
    { deviceId: 'ALM-ADMIN01', tallerNombre: 'Admin Test', telefono: '' },
    { deviceId: 'ALM-PHN001', tallerNombre: 'Taller X', telefono: '551-234-56-78' },
    { deviceId: 'ALM-PHN002', tallerNombre: 'Taller Y', telefono: '558-765-43-21' },
    { deviceId: 'ALM-PHN003', tallerNombre: 'Taller Z', telefono: '331-234-56-78' },
    { deviceId: 'ALM-NOPH01', tallerNombre: 'Sin Teléfono', telefono: '' },
  ];

  for (const c of fakeCases) {
    assert.equal(
      isExplicitOrPatternTestDevice({ ...c, requireValidPhone: true }),
      true,
      `Expected fake record ${c.deviceId} (${c.tallerNombre}) to be flagged`
    );
  }

  // Real workshop with valid phone is NEVER flagged
  assert.equal(
    isExplicitOrPatternTestDevice({
      deviceId: 'ALM-REAL99',
      tallerNombre: 'Aluminios Guadalajara',
      telefono: '33-4892-7104',
      requireValidPhone: true,
    }),
    false
  );

  // Full cleanup plan check with buildUnifiedAdminDevicesDirectory
  const now = Date.now();
  const dir = buildUnifiedAdminDevicesDirectory({
    cloudDevices: [
      {
        deviceId: 'ALM-OWNER1',
        deviceLabel: 'Web Admin',
        cliente: 'Admin Principal',
        linkedEmail: 'olmos5hernandez3@gmail.com',
        firstSeenAt: now - 10000,
        lastSeenAt: now,
        updatedAt: now,
        totalSessions: 5,
        totalMinutes: 30,
        activeDays: ['2026-04-01'],
        proActive: true,
        planCode: 'PRO',
        planLabel: 'Admin',
        expiresAt: null,
        lastKey: '',
      },
      {
        deviceId: 'ALM-REAL88',
        deviceLabel: 'Android',
        cliente: 'Cristales Jalisco — Tel: 33-4892-7104',
        tallerNombre: 'Cristales Jalisco',
        tallerWhatsapp: '33-4892-7104',
        firstSeenAt: now - 10000,
        lastSeenAt: now,
        updatedAt: now,
        totalSessions: 3,
        totalMinutes: 15,
        activeDays: ['2026-04-01'],
        proActive: false,
        planCode: 'FREE',
        planLabel: 'Gratis',
        expiresAt: null,
        lastKey: '',
      },
      {
        deviceId: 'ALM-DEMO01',
        deviceLabel: 'Web',
        cliente: 'Taller Demo — Tel: 551-234-56-78',
        tallerNombre: 'Taller Demo',
        tallerWhatsapp: '551-234-56-78',
        firstSeenAt: now - 10000,
        lastSeenAt: now,
        updatedAt: now,
        totalSessions: 1,
        totalMinutes: 1,
        activeDays: [],
        proActive: false,
        planCode: 'FREE',
        planLabel: 'Gratis',
        expiresAt: null,
        lastKey: '',
      },
      {
        deviceId: 'ALM-NORT01',
        deviceLabel: 'Web',
        cliente: 'Aluminios del Norte — Tel: 558-765-43-21',
        tallerNombre: 'Aluminios del Norte',
        tallerWhatsapp: '558-765-43-21',
        firstSeenAt: now - 10000,
        lastSeenAt: now,
        updatedAt: now,
        totalSessions: 1,
        totalMinutes: 1,
        activeDays: [],
        proActive: false,
        planCode: 'FREE',
        planLabel: 'Gratis',
        expiresAt: null,
        lastKey: '',
      },
      {
        deviceId: 'ALM-NOTEL1',
        deviceLabel: 'Web',
        cliente: 'Taller Sin Telefono',
        tallerNombre: 'Taller Sin Telefono',
        tallerWhatsapp: '',
        firstSeenAt: now - 10000,
        lastSeenAt: now,
        updatedAt: now,
        totalSessions: 1,
        totalMinutes: 1,
        activeDays: [],
        proActive: false,
        planCode: 'FREE',
        planLabel: 'Gratis',
        expiresAt: null,
        lastKey: '',
      },
    ],
    adminKeys: [],
    selfDeviceId: 'ALM-OWNER1',
    nowMs: now,
  });

  const plan = identifySafeTestCleanupPlan({
    devices: dir.devices,
    adminKeys: [],
    selfDeviceId: 'ALM-OWNER1',
  });

  assert.equal(plan.removableDeviceIds.includes('ALM-OWNER1'), false);
  assert.equal(plan.removableDeviceIds.includes('ALM-REAL88'), false);
  assert.equal(plan.removableDeviceIds.includes('ALM-DEMO01'), true);
  assert.equal(plan.removableDeviceIds.includes('ALM-NORT01'), true);
  assert.equal(plan.removableDeviceIds.includes('ALM-NOTEL1'), true);
  assert.equal(plan.protectedCount, 2);
});

test('3. AdminDashboardView has individual trash delete buttons with confirmation and cloudSync deletes user collections only without touching catalogs', () => {
  const dashSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/AdminDashboardView.tsx'),
    'utf8'
  );
  assert.match(dashSrc, /data-action="delete-user"/);
  assert.match(dashSrc, /data-action="delete-cloud-usuario"/);
  assert.match(dashSrc, /data-action="delete-audit-user"/);
  assert.match(dashSrc, /type:\s*'deleteUserPermanent'/);
  assert.match(dashSrc, /¿Eliminar usuario permanentemente\?/);
  assert.match(dashSrc, /deleteSingleUserPermanentlyCloud/);
  assert.match(dashSrc, /purgeFakeEntriesFromLocalDeviceRegistry/);

  const cloudSrc = fs.readFileSync(path.join(ROOT, 'src/utils/cloudSync.ts'), 'utf8');
  assert.match(cloudSrc, /export async function deleteSingleUserPermanentlyCloud/);
  // Must NEVER delete any catalog collection
  assert.doesNotMatch(
    cloudSrc,
    /deleteDoc\(doc\(db,\s*['"](catalogo_global|catalogo_perfiles|catalogo_imagenes|catalogos)['"]/
  );
});

test('4. Paso 5 unifies Tramos optimization into single white card view with scanned thumbnail, fixes mobile brand/unit wrap, prevents KPI word breaks, and styles Paso 5 tabs with clear border & contrast', () => {
  const modSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/ModulacionCortesView.tsx'),
    'utf8'
  );
  // Duplicate dark blocks removed from Paso 5
  assert.doesNotMatch(modSrc, /<MarcoPerimetralL3OptimizationCard/);
  assert.doesNotMatch(modSrc, /optimizacion1D\.grupos\.map/);
  // Single clean Tramos610AcomodadosSection receives real scanned Firestore photo resolver
  assert.match(modSrc, /id="mod-tramos-610-acomodados"/);
  assert.match(modSrc, /getPerfilFotoUrl=\{\(card\) =>\s*getRealCropUrl/);
  // Mobile-safe brand + unit selector wrap and whitespace-nowrap
  assert.match(modSrc, /flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0 max-w-full/);
  assert.match(modSrc, /id="btn-mod-unit-m"[\s\S]*?whitespace-nowrap/);
  // Bordered high-contrast Paso 5 tabs
  assert.match(modSrc, /id="btn-mod-tab-cortes"[\s\S]*?border-2/);
  assert.match(modSrc, /id="btn-mod-tab-tramos"[\s\S]*?border-2/);
  assert.match(modSrc, /bg-blue-600 border-blue-400 text-white/);
  // Prevent narrow KPI label/figure wrapping
  assert.match(modSrc, /whitespace-nowrap">\s*Aprovechamiento/);

  const tramosSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/Tramos610AcomodadosSection.tsx'),
    'utf8'
  );
  assert.match(tramosSrc, /import \{ PerfilSectionSvg \} from '\.\/PerfilSectionSvg';/);
  assert.match(tramosSrc, /data-tramo-zoom-thumb=\{card\.codigo\}/);
  assert.match(tramosSrc, /data-preserve-light="true"/);
  assert.match(tramosSrc, /whitespace-nowrap/);
});

test('5. Admin security rule remains 100% intact (1983, Olmos0310, ?Admin=OlmosHer1983, 5 drawer clicks)', async () => {
  const {
    ADMIN_ACCESS_PASSWORD,
    ADMIN_MASTER_RECOVERY_PIN,
    ADMIN_URL_BACKUP_SECRET,
    verifyAdminAccessCredential,
    verifyRecoveryPin,
  } = await import('./alumineroLogic');

  assert.equal(ADMIN_URL_BACKUP_SECRET, 'OlmosHer1983');
  assert.equal(ADMIN_ACCESS_PASSWORD, '1983');
  assert.equal(ADMIN_MASTER_RECOVERY_PIN, 'Olmos0310');
  assert.deepEqual(verifyAdminAccessCredential('1983'), { ok: true, viaRecoveryPin: false });
  assert.equal(verifyRecoveryPin('Olmos0310'), true);

  const gateSrc = fs.readFileSync(path.join(ROOT, 'src/components/AdminGateModal.tsx'), 'utf8');
  const drawerSrc = fs.readFileSync(path.join(ROOT, 'src/components/TopBarAndDrawer.tsx'), 'utf8');
  assert.ok(gateSrc.length > 500);
  assert.match(drawerSrc, /handleDrawerBrandSecretClick/);
});
