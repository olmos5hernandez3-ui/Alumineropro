import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  extractRealPhoneLast10,
  extractRealWorkshopNameKey,
  isGenericOrEmptyKeyValue,
  mergeAndDeduplicateHistoricalRecords,
  normalizeHistoricalFirestoreDoc,
} from './adminHistoricalSync';
import {
  buildUnifiedAdminDevicesDirectory,
  computeAdminExecutiveRetentionSummary,
  deduplicateWorkshopsByPhone,
} from './adminDevicesLogic';
import type { CloudDeviceRecord } from './alumineroLogic';
import type { CloudUsuarioRecord } from './cloudSync';

const ROOT = process.cwd();

test('Admin Dedup (1a): registerKey ignores empty and generic keys ("", SIN-ID, N/A, NULL, UNDEFINED, UNKNOWN, ADMIN)', () => {
  const genericValues = ['', '   ', 'SIN-ID', 'sin-id', 'N/A', 'n/a', 'NULL', 'null', 'UNDEFINED', 'UNKNOWN', 'ADMIN', 'admin'];
  for (const val of genericValues) {
    assert.equal(isGenericOrEmptyKeyValue(val), true, `Expected "${val}" to be ignored as generic/empty`);
  }
  assert.equal(isGenericOrEmptyKeyValue('ALM-ZCBZ'), false);
  assert.equal(isGenericOrEmptyKeyValue('uid-real-12345'), false);

  const now = Date.UTC(2026, 11, 20, 12, 0, 0);
  const rawRecords = [
    normalizeHistoricalFirestoreDoc('usuarios', 'uid-01', {
      uid: 'uid-01',
      deviceId: 'SIN-ID',
      id: 'ADMIN',
      tallerNombre: 'Aluminios del Centro',
      telefono: '5511223344',
      ultimaConexionMs: now - 1000,
    }, now),
    normalizeHistoricalFirestoreDoc('usuarios', 'uid-02', {
      uid: 'uid-02',
      deviceId: 'SIN-ID',
      id: 'N/A',
      tallerNombre: 'Vidriería Monterrey',
      telefono: '8122334455',
      ultimaConexionMs: now - 2000,
    }, now),
    normalizeHistoricalFirestoreDoc('usuarios', 'uid-03', {
      uid: 'uid-03',
      deviceId: 'NULL',
      id: 'UNDEFINED',
      tallerNombre: 'Canceleria Puebla',
      telefono: '2223344556',
      ultimaConexionMs: now - 3000,
    }, now),
    normalizeHistoricalFirestoreDoc('usuarios', 'uid-04', {
      uid: 'uid-04',
      deviceId: 'UNKNOWN',
      id: 'ADMIN',
      tallerNombre: 'Cristales Mérida',
      telefono: '9994455667',
      ultimaConexionMs: now - 4000,
    }, now),
    normalizeHistoricalFirestoreDoc('usuarios', 'uid-05', {
      uid: 'uid-05',
      deviceId: '',
      id: '',
      tallerNombre: 'Herrería y Aluminio Oaxaca',
      telefono: '9515566778',
      ultimaConexionMs: now - 5000,
    }, now),
  ].filter((r): r is NonNullable<typeof r> => Boolean(r));

  const res = mergeAndDeduplicateHistoricalRecords(rawRecords, now);
  assert.equal(res.devices.length, 5, 'All 5 distinct workshops with generic IDs must remain separate rows');
  const names = res.devices.map((d) => d.tallerNombre).sort();
  assert.deepEqual(names, [
    'Aluminios del Centro',
    'Canceleria Puebla',
    'Cristales Mérida',
    'Herrería y Aluminio Oaxaca',
    'Vidriería Monterrey',
  ]);
});

test('Admin Dedup (1b): Never merges records with distinct real 10-digit phones or distinct real workshop names without sharing exact same valid deviceId, even if email or altId matches', () => {
  assert.equal(extractRealPhoneLast10('+52 55 1122-3344'), '5511223344');
  assert.equal(extractRealPhoneLast10('0000000000'), '');
  assert.equal(extractRealWorkshopNameKey('Administrador', ''), '');
  assert.equal(extractRealWorkshopNameKey('Aluminios Juárez', ''), 'aluminios juarez');

  const now = Date.UTC(2026, 11, 20, 12, 0, 0);

  // Two distinct workshops sharing the same email AND same secondary altId, with distinct real phones -> MUST NOT merge
  const distinctPhonesSameEmail = [
    normalizeHistoricalFirestoreDoc('usuarios', 'u-phone-1', {
      uid: 'u-phone-1',
      id: 'SHARED-ALT-99',
      email: 'compartido@taller.mx',
      tallerNombre: 'Taller Norte Real',
      telefono: '+52 33 4589 2017',
      ultimaConexionMs: now - 1000,
    }, now),
    normalizeHistoricalFirestoreDoc('usuarios', 'u-phone-2', {
      uid: 'u-phone-2',
      id: 'SHARED-ALT-99',
      email: 'compartido@taller.mx',
      tallerNombre: 'Taller Sur Real',
      telefono: '+52 55 8899 7766',
      ultimaConexionMs: now - 2000,
    }, now),
  ].filter((r): r is NonNullable<typeof r> => Boolean(r));

  const phoneMergeRes = mergeAndDeduplicateHistoricalRecords(distinctPhonesSameEmail, now);
  assert.equal(phoneMergeRes.devices.length, 2, 'Distinct real phones must stay as 2 separate rows even with same email & altId');

  // Two distinct workshop names with no phones, sharing email, without sharing exact same valid deviceId -> MUST NOT merge
  const distinctNamesSameEmail = [
    normalizeHistoricalFirestoreDoc('usuarios', 'u-name-1', {
      uid: 'u-name-1',
      deviceId: 'ALM-AAAA',
      email: 'compartido@taller.mx',
      tallerNombre: 'Canceleria Alfa',
      ultimaConexionMs: now - 1000,
    }, now),
    normalizeHistoricalFirestoreDoc('usuarios', 'u-name-2', {
      uid: 'u-name-2',
      deviceId: 'ALM-BBBB',
      email: 'compartido@taller.mx',
      tallerNombre: 'Canceleria Beta',
      ultimaConexionMs: now - 2000,
    }, now),
  ].filter((r): r is NonNullable<typeof r> => Boolean(r));

  const nameMergeRes = mergeAndDeduplicateHistoricalRecords(distinctNamesSameEmail, now);
  assert.equal(nameMergeRes.devices.length, 2, 'Distinct real workshop names with different deviceIds must not merge by email');
});

test('Admin Dedup (1c): 14 usuarios + 7 devices with local ALM-ZCBZ "Administrador" never overwrites other real names/phones and updates all counters from the real resulting list', () => {
  const now = Date.UTC(2026, 11, 20, 12, 0, 0);

  const makeDevice = (overrides: Partial<CloudDeviceRecord>): CloudDeviceRecord => ({
    deviceId: 'ALM-BASE',
    cliente: 'Taller Base',
    deviceLabel: 'Chrome',
    firstSeenAt: now - 5 * 86_400_000,
    lastSeenAt: now - 1000,
    ultimaConexion: now - 1000,
    totalSessions: 2,
    totalMinutes: 10,
    activeDays: ['2026-12-18'],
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

  const makeUsuario = (overrides: Partial<CloudUsuarioRecord> & { uid: string }): CloudUsuarioRecord => ({
    nombreCompleto: 'Taller Usuario',
    correo: '',
    dispositivo: 'Chrome',
    authProvider: 'google',
    plan: 'gratis',
    termsAccepted: true,
    termsAcceptedAt: now - 86_400_000,
    fechaRegistroMs: now - 2 * 86_400_000,
    ultimaConexionMs: now - 5000,
    totalSesiones: 1,
    historialSesiones: [],
    ...overrides,
  });

  // 7 devices (including local admin ALM-ZCBZ + 6 real workshops across plans)
  const cloudDevices: CloudDeviceRecord[] = [
    makeDevice({
      deviceId: 'ALM-ZCBZ',
      cliente: 'Administrador',
      tallerNombre: 'Administrador',
      tallerWhatsapp: '7351631532',
      linkedEmail: 'olmos5hernandez3@gmail.com',
      proActive: true,
      plan: 'pro',
      planCode: 'A',
      planLabel: 'PRO 1 Año',
      expiresAt: null,
    }),
    makeDevice({
      deviceId: 'ALM-D001',
      tallerNombre: 'Aluminios Reforma',
      tallerWhatsapp: '5511002201',
      proActive: true,
      plan: 'pro',
      planCode: 'M',
      planLabel: 'PRO 30 días',
      expiresAt: now + 20 * 86_400_000,
    }),
    makeDevice({
      deviceId: 'ALM-D002',
      tallerNombre: 'Vidrios Guadalajara',
      tallerWhatsapp: '3322003302',
      proActive: true,
      plan: 'pro',
      planCode: 'G',
      planLabel: 'Prueba Colega 3 días',
      expiresAt: now + 2 * 86_400_000,
    }),
    makeDevice({
      deviceId: 'ALM-D003',
      tallerNombre: 'Canceles Monterrey',
      tallerWhatsapp: '8133004403',
      cotizacionesUsadas: 3,
    }),
    makeDevice({
      deviceId: 'ALM-D004',
      tallerNombre: 'Cristales Puebla',
      tallerWhatsapp: '2244005504',
      blocked: true,
      planCode: 'BLOCKED',
      planLabel: 'Bloqueado',
      status: 'blocked',
    }),
    makeDevice({
      deviceId: 'ALM-D005',
      tallerNombre: 'Taller Querétaro',
      tallerWhatsapp: '4425006605',
      cotizacionesUsadas: 1,
    }),
    makeDevice({
      deviceId: 'ALM-D006',
      tallerNombre: 'Aluminio León',
      tallerWhatsapp: '4776007706',
      proActive: true,
      plan: 'pro',
      planCode: 'Q',
      planLabel: 'PRO 90 días',
      expiresAt: now + 60 * 86_400_000,
    }),
  ];

  // 14 usuarios:
  // - 4 linked to existing devices (ALM-D001..D004)
  // - 10 additional real workshops (some with SIN-ID, ADMIN, N/A, or sharing admin email, but with their own real names/phones!)
  const serverUsuarios: CloudUsuarioRecord[] = [
    makeUsuario({ uid: 'uid-d1', deviceId: 'ALM-D001', tallerNombre: 'Aluminios Reforma', telefono: '5511002201', plan: 'pro' }),
    makeUsuario({ uid: 'uid-d2', deviceId: 'ALM-D002', tallerNombre: 'Vidrios Guadalajara', telefono: '3322003302', plan: 'pro' }),
    makeUsuario({ uid: 'uid-d3', deviceId: 'ALM-D003', tallerNombre: 'Canceles Monterrey', telefono: '8133004403' }),
    makeUsuario({ uid: 'uid-d4', deviceId: 'ALM-D004', tallerNombre: 'Cristales Puebla', telefono: '2244005504' }),
    makeUsuario({ uid: 'uid-u05', deviceId: 'SIN-ID', correo: 'olmos5hernandez3@gmail.com', tallerNombre: 'Aluminios Toluca', telefono: '7221001105' }),
    makeUsuario({ uid: 'uid-u06', deviceId: 'SIN-ID', correo: 'olmos5hernandez3@gmail.com', tallerNombre: 'Vidriería Morelia', telefono: '4431001106' }),
    makeUsuario({ uid: 'uid-u07', deviceId: 'ADMIN', tallerNombre: 'Cristales Veracruz', telefono: '2291001107' }),
    makeUsuario({ uid: 'uid-u08', deviceId: 'N/A', tallerNombre: 'Taller Mérida Sur', telefono: '9991001108' }),
    makeUsuario({ uid: 'uid-u09', deviceId: 'NULL', tallerNombre: 'Aluminios Tijuana', telefono: '6641001109' }),
    makeUsuario({ uid: 'uid-u10', deviceId: 'UNDEFINED', tallerNombre: 'Canceles Hermosillo', telefono: '6621001110' }),
    makeUsuario({ uid: 'uid-u11', deviceId: 'UNKNOWN', tallerNombre: 'Vidrios Chihuahua', telefono: '6141001111' }),
    makeUsuario({ uid: 'uid-u12', deviceId: '', tallerNombre: 'Taller Saltillo', telefono: '8441001112' }),
    makeUsuario({ uid: 'uid-u13', deviceId: '', tallerNombre: 'Aluminios Cancún', telefono: '' }),
    makeUsuario({ uid: 'uid-u14', deviceId: 'SIN-ID', tallerNombre: 'Taller Aguascalientes', telefono: '4491001114' }),
  ];

  const dir = buildUnifiedAdminDevicesDirectory({
    cloudDevices,
    serverUsuarios,
    adminKeys: [],
    localRegistry: [],
    selfDeviceId: 'ALM-ZCBZ',
    selfTallerNombre: 'Administrador',
    selfTallerTel: '7351631532',
    nowMs: now,
  });

  const master = deduplicateWorkshopsByPhone(dir.devices);
  // 7 devices + 10 distinct extra usuarios = 17 distinct workshops
  assert.equal(master.length, 17, `Expected 17 distinct workshops, got ${master.length}`);

  // None of the 16 non-admin workshops may have their name or phone overwritten by Administrador / 735-163-1532
  const toluca = master.find((r) => r.tallerNombre === 'Aluminios Toluca');
  assert.ok(toluca, 'Aluminios Toluca must remain separate from ALM-ZCBZ even when sharing email and SIN-ID');
  assert.equal(toluca.phoneDigits10, '7221001105');

  const morelia = master.find((r) => r.tallerNombre === 'Vidriería Morelia');
  assert.ok(morelia, 'Vidriería Morelia must remain separate');
  assert.equal(morelia.phoneDigits10, '4431001106');

  const adminRows = master.filter((r) => r.tallerNombre === 'Administrador');
  assert.equal(adminRows.length, 1, 'Only ALM-ZCBZ should carry the Administrador label');
  assert.equal(adminRows[0].deviceId, 'ALM-ZCBZ');

  // Verify all counters derive cleanly from master
  const summary = computeAdminExecutiveRetentionSummary(master, 3);
  assert.equal(summary.totalWorkshops, 17);
  assert.equal(summary.activeProPaidCount, 3); // ALM-ZCBZ (1 Año) + ALM-D001 (30d) + ALM-D006 (90d)
  assert.equal(summary.pro30Count, 1);
  assert.equal(summary.pro90Count, 1);
  assert.equal(summary.pro365Count, 1);
  assert.equal(summary.activeColegaCount, 1); // ALM-D002
  assert.equal(summary.blockedCount, 1); // ALM-D004
  assert.equal(summary.freeCount, 12); // ALM-D003, ALM-D005 + 10 extra usuarios
  assert.equal(summary.freeCapReachedCount, 1); // ALM-D003 (3/3)
  assert.equal(
    summary.freeCount + summary.activeColegaCount + summary.activeProPaidCount + summary.blockedCount,
    summary.totalWorkshops
  );
});

test('Admin UI (2): Collapsible numbered accordions, uniform space-y-4 & gap-2.5, pb-24 clearance, read-only fetch, and untouched AdminGateModal/catalogo_master', () => {
  const adminSrc = fs.readFileSync(path.join(ROOT, 'src/components/AdminDashboardView.tsx'), 'utf-8');

  // pb-24 on main container so floating assistant robot does not cover text or Salir al Inicio
  assert.match(adminSrc, /id="view-admin-dashboard"\s+className="[^"]*\bpb-24\b/);

  // Uniform spacing: space-y-4 between blocks and gap-2.5 in top buttons grid
  assert.match(adminSrc, /<div className="space-y-4">/);
  assert.match(adminSrc, /grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-2\.5/);

  // 3 collapsible numbered accordion buttons with smooth transitions
  assert.ok(adminSrc.includes('id="btn-accordion-admin-resumen"'));
  assert.ok(adminSrc.includes('id="btn-accordion-admin-directorio"'));
  assert.ok(adminSrc.includes('id="btn-accordion-admin-trafico"'));
  assert.ok(adminSrc.includes('transition-[grid-template-rows,opacity]'));

  // No auto-deletion of Firestore users/devices during fetchDevicesFromServerDirect
  assert.equal(adminSrc.includes('demo-sweep-v1066'), false);
  assert.equal(adminSrc.includes('autoPurgedSignatureRef'), false);

  // Permanent guard: catalog still reads from config/catalogo_master
  const catalogMasterSrc = fs.readFileSync(path.join(ROOT, 'src/utils/catalogoMasterLogic.ts'), 'utf-8');
  assert.ok(catalogMasterSrc.includes('catalogo_master'));
  assert.ok(catalogMasterSrc.includes('catalogoJson'));
});
