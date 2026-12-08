import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import {
  ESTADOS_MEXICO,
  SIN_ESTADO_FILTER,
  SIN_ESTADO_LABEL,
  buildUsersByEstadoAudit,
  normalizeEstadoMexico,
} from './mexicoStates';
import {
  MISSING_ESTADO_MODAL_CTA,
  MISSING_ESTADO_MODAL_TITLE,
  REGISTER_ESTADO_BENEFIT_NOTE,
  shouldPromptMissingEstado,
  validateRegistrationEstado,
} from './userEstadoLogic';

const ROOT = process.cwd();

test('1. App version v1.0.59 is synchronized across all runtime, PWA, SW, and metadata files', () => {
  assert.equal(APP_VERSION, '1.0.59');
  assert.equal(APP_VERSION_LABEL, 'v1.0.59');

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version?: string };
  assert.equal(pkg.version, '1.0.59');

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8')) as { version?: string };
  assert.equal(manifest.version, '1.0.59');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /const APP_VERSION = '1\.0\.59';/);
  assert.match(sw, /caches\.delete\(key\)/);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /content="v1\.0\.59"/);
  assert.match(html, /manifest\.json\?v=1\.0\.59/);
  assert.match(html, /sw\.js\?v=1\.0\.59/);
});

test('2. normalizeEstadoMexico groups CDMX, Edomex, case, accents, punctuation, and official names while rejecting invalid inputs', () => {
  assert.equal(ESTADOS_MEXICO.length, 32);

  // CDMX variants
  for (const variant of [
    'CDMX',
    'cdmx',
    'C.D.M.X.',
    'Ciudad de México',
    'ciudad de mexico',
    'CIUDAD DE MEXICO',
    'Cd. de México',
    'DF',
    'D.F.',
    'Distrito Federal',
    'CDMX, México',
  ]) {
    assert.equal(normalizeEstadoMexico(variant), 'Ciudad de México', `Expected CDMX variant "${variant}" to normalize`);
  }

  // Estado de México variants
  for (const variant of [
    'Edomex',
    'EDOMEX',
    'edo. mex.',
    'Edo Mex',
    'Edo. de México',
    'Estado de Mexico',
    'ESTADO DE MÉXICO',
    'Estado de Mex',
  ]) {
    assert.equal(normalizeEstadoMexico(variant), 'Estado de México', `Expected Edomex variant "${variant}" to normalize`);
  }

  // Accents, casing, abbreviations, and official long names
  assert.equal(normalizeEstadoMexico('nuevo leon'), 'Nuevo León');
  assert.equal(normalizeEstadoMexico('N.L.'), 'Nuevo León');
  assert.equal(normalizeEstadoMexico('michoacan'), 'Michoacán');
  assert.equal(normalizeEstadoMexico('Michoacán de Ocampo'), 'Michoacán');
  assert.equal(normalizeEstadoMexico('Veracruz de Ignacio de la Llave'), 'Veracruz');
  assert.equal(normalizeEstadoMexico('Coahuila de Zaragoza'), 'Coahuila');
  assert.equal(normalizeEstadoMexico('Q.Roo'), 'Quintana Roo');
  assert.equal(normalizeEstadoMexico('S.L.P.'), 'San Luis Potosí');
  assert.equal(normalizeEstadoMexico('YUCATAN'), 'Yucatán');
  assert.equal(normalizeEstadoMexico('Queretaro'), 'Querétaro');

  // Empty and invalid values must remain unassigned ('')
  for (const invalid of ['', '   ', null, undefined, 'N/A', 'Sin estado', 'asdf123', 'Estados Unidos', 'México']) {
    assert.equal(normalizeEstadoMexico(invalid), '', `Expected invalid "${String(invalid)}" to return empty string`);
  }
});

test('3. buildUsersByEstadoAudit reconciles 100% of users with explicit "Sin estado asignado" category', () => {
  const sampleUsers = [
    { estado: 'CDMX' },
    { estado: 'ciudad de mexico' },
    { estado: 'D.F.' },
    { estado: 'Edomex' },
    { estado: 'ESTADO DE MEXICO' },
    { estado: 'edo. mex.' },
    { estado: 'nuevo leon' },
    { estado: 'Jalisco' },
    { estado: '', ubicacion: 'Guadalajara, Jal.' },
    { estado: '' },
    { estado: '   ' },
    { estado: 'N/A' },
    { estado: 'valor-invalido-xyz' },
    { estado: null },
  ];

  const audit = buildUsersByEstadoAudit(sampleUsers);
  assert.equal(audit.totalUsers, sampleUsers.length);
  assert.equal(audit.isBalanced, true);
  assert.equal(audit.countsMap['Ciudad de México'], 3);
  assert.equal(audit.countsMap['Estado de México'], 3);
  assert.equal(audit.countsMap['Jalisco'], 2);
  assert.equal(audit.countsMap['Nuevo León'], 1);
  assert.equal(audit.assignedCount, 9);
  assert.equal(audit.unassignedCount, 5);
  assert.equal(audit.assignedCount + audit.unassignedCount, sampleUsers.length);

  const unassignedRow = audit.rows.find((r) => r.key === SIN_ESTADO_FILTER);
  assert.ok(unassignedRow, 'Debe incluir explícitamente la fila "Sin estado asignado"');
  assert.equal(unassignedRow?.label, SIN_ESTADO_LABEL);
  assert.equal(unassignedRow?.label, 'Sin estado asignado');
  assert.equal(unassignedRow?.count, 5);
  assert.equal(unassignedRow?.isUnassigned, true);

  const sumAllRows = audit.rows.reduce((sum, r) => sum + r.count, 0);
  assert.equal(sumAllRows, sampleUsers.length, 'La suma de todos los estados + Sin estado asignado debe ser 100% del total');
});

test('4. shouldPromptMissingEstado triggers only for registered users without valid estado and never blocks Admin or unregistered users', () => {
  // Registered manual user with empty estado -> prompt!
  assert.equal(
    shouldPromptMissingEstado({
      isUserRegistered: true,
      isStandaloneQuote: false,
      isAdminView: false,
      isAdminGateOpen: false,
      isUnifiedGateOpen: false,
      hasFirebaseUser: false,
      cloudEstadoCheckDone: true,
      localEstado: '',
      cloudEstado: '',
    }),
    true
  );

  // Registered manual user with invalid estado -> prompt!
  assert.equal(
    shouldPromptMissingEstado({
      isUserRegistered: true,
      isStandaloneQuote: false,
      isAdminView: false,
      isAdminGateOpen: false,
      isUnifiedGateOpen: false,
      hasFirebaseUser: false,
      cloudEstadoCheckDone: true,
      localEstado: 'N/A',
      cloudEstado: '',
    }),
    true
  );

  // Registered Firebase user waiting for Firestore check -> do not flash modal yet
  assert.equal(
    shouldPromptMissingEstado({
      isUserRegistered: true,
      isStandaloneQuote: false,
      isAdminView: false,
      isAdminGateOpen: false,
      isUnifiedGateOpen: false,
      hasFirebaseUser: true,
      cloudEstadoCheckDone: false,
      localEstado: '',
      cloudEstado: '',
    }),
    false
  );

  // Registered Firebase user whose Firestore check returned empty estado -> prompt!
  assert.equal(
    shouldPromptMissingEstado({
      isUserRegistered: true,
      isStandaloneQuote: false,
      isAdminView: false,
      isAdminGateOpen: false,
      isUnifiedGateOpen: false,
      hasFirebaseUser: true,
      cloudEstadoCheckDone: true,
      localEstado: '',
      cloudEstado: '',
    }),
    true
  );

  // Registered Firebase user whose Firestore profile already has a valid estado -> do NOT prompt
  assert.equal(
    shouldPromptMissingEstado({
      isUserRegistered: true,
      isStandaloneQuote: false,
      isAdminView: false,
      isAdminGateOpen: false,
      isUnifiedGateOpen: false,
      hasFirebaseUser: true,
      cloudEstadoCheckDone: true,
      localEstado: '',
      cloudEstado: 'CDMX',
    }),
    false
  );

  // Admin view or Admin gate open -> NEVER block Admin access!
  assert.equal(
    shouldPromptMissingEstado({
      isUserRegistered: true,
      isStandaloneQuote: false,
      isAdminView: true,
      isAdminGateOpen: false,
      isUnifiedGateOpen: false,
      hasFirebaseUser: false,
      cloudEstadoCheckDone: true,
      localEstado: '',
      cloudEstado: '',
    }),
    false
  );
  assert.equal(
    shouldPromptMissingEstado({
      isUserRegistered: true,
      isStandaloneQuote: false,
      isAdminView: false,
      isAdminGateOpen: true,
      isUnifiedGateOpen: false,
      hasFirebaseUser: false,
      cloudEstadoCheckDone: true,
      localEstado: '',
      cloudEstado: '',
    }),
    false
  );

  // Brand-new unregistered user -> handled by registration form instead
  assert.equal(
    shouldPromptMissingEstado({
      isUserRegistered: false,
      isStandaloneQuote: false,
      isAdminView: false,
      isAdminGateOpen: false,
      isUnifiedGateOpen: false,
      hasFirebaseUser: false,
      cloudEstadoCheckDone: true,
      localEstado: '',
      cloudEstado: '',
    }),
    false
  );
});

test('5. validateRegistrationEstado requires one of the 32 official Mexican states and UI copy matches user request', () => {
  assert.equal(validateRegistrationEstado('').ok, false);
  assert.equal(validateRegistrationEstado('invalido').ok, false);
  const ok = validateRegistrationEstado('Jalisco');
  assert.equal(ok.ok, true);
  assert.equal(ok.estado, 'Jalisco');

  assert.equal(MISSING_ESTADO_MODAL_TITLE, '📍 ¡Conecta tu taller con colegas de tu estado!');
  assert.equal(MISSING_ESTADO_MODAL_CTA, 'Guardar mi estado y continuar');
  assert.equal(
    REGISTER_ESTADO_BENEFIT_NOTE,
    '¿Para qué pedimos tu estado? Para conectarte con talleres de tu zona y que puedas comprar o vender retazos y pedacería entre colegas sin intermediarios.'
  );

  const missingModalSrc = fs.readFileSync(path.join(ROOT, 'src/components/MissingEstadoModal.tsx'), 'utf8');
  assert.match(missingModalSrc, /vender tu pedacería y retazos buenos/);
  assert.match(missingModalSrc, /comprar material barato/);
  assert.match(missingModalSrc, /sin pagar fletes largos ni malbaratar por kilo/);
  assert.match(missingModalSrc, /MISSING_ESTADO_MODAL_TITLE/);
  assert.match(missingModalSrc, /MISSING_ESTADO_MODAL_CTA/);

  const registerModalSrc = fs.readFileSync(path.join(ROOT, 'src/components/UnifiedWorkshopGateModal.tsx'), 'utf8');
  assert.match(registerModalSrc, /REGISTER_ESTADO_BENEFIT_NOTE/);
  assert.match(registerModalSrc, /aria-required="true"/);
  assert.match(registerModalSrc, /validateRegistrationEstado/);
});
