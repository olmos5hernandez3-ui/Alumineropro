import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  APP_VERSION,
  APP_VERSION_LABEL,
  CATALOGO_PERFILES,
  parseAdminUrlShortcut,
  verifyAdminPassword,
  verifyRecoveryPin,
} from './alumineroLogic';
import {
  ADMIN_PROTECTED_EMAIL,
  hasValidWorkshopPhone,
  isExplicitOrPatternTestDevice,
  isFakePhoneSequence,
  isProtectedAdminAccount,
  validateWorkshopRegistrationPhone,
} from './adminDevicesLogic';
import { resolveSlidingBrandProfileSet } from './brandSlidingProfiles';
import { computeCombinedCatalogPerfilesCount } from './catalogFilterHelpers';
import { isProductionVisitOrigin } from './estadoVisitTracker';
import { loadHomeMode, normalizeHomeMode } from './homeModeLogic';
import { GENTLE_ESTADO_NOTICE_TEXT } from './userEstadoLogic';

const ROOT_DIR = path.resolve(process.cwd());

describe('v1.0.66 — 5 cambios puntuales y seguridad sin regresiones', () => {
  it('1. Inicio por defecto (Pág. 1 · Principal) y aviso amable de Estado no bloqueante', () => {
    assert.equal(normalizeHomeMode(undefined), 'full');
    assert.equal(loadHomeMode(), 'full');
    assert.equal(
      GENTLE_ESTADO_NOTICE_TEXT,
      'Selecciona tu Estado para comprar o vender perfiles y retazos con otros colegas de tu zona'
    );

    const appSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/App.tsx'), 'utf-8');
    assert.match(appSrc, /if \(typeof window === 'undefined'\) return 'menu';/);
    assert.match(appSrc, /if \(sp\.get\('view'\) === 'trabajo'\) return 'trabajo';[\s\S]*?return 'menu';/);

    const mainMenuSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/MainMenuView.tsx'), 'utf-8');
    assert.match(mainMenuSrc, /id="home-gentle-estado-notice"/);
    assert.match(mainMenuSrc, /id="sel-home-quick-estado"/);
    assert.match(mainMenuSrc, /id="btn-dismiss-home-estado-notice"/);
  });

  it('2. Conteo real combinado en tarjeta Catálogo Perfiles (precargados + Firestore deduplicados)', () => {
    const baseOnly = computeCombinedCatalogPerfilesCount({
      preloadedCount: CATALOGO_PERFILES.length,
      globalPerfiles: [],
      cloudPerfiles: [],
    });
    assert.equal(baseOnly, CATALOGO_PERFILES.length);

    const withScanned = computeCombinedCatalogPerfilesCount({
      preloadedCount: CATALOGO_PERFILES.length,
      globalPerfiles: [
        { docId: 'perfil_extmet_7826', marca: 'Extrusiones Metálicas', clave: '7826' },
        { docId: 'perfil_extmet_9957', marca: 'Extrusiones Metálicas', clave: '9957' },
      ],
      cloudPerfiles: [
        // Duplicado del anterior (misma marca y clave, distinto docId)
        { docId: 'extmet_7826', marca: 'EXTMET', clave: '7826' },
        // Nuevo perfil solo en catalogo_perfiles
        { docId: 'cuprum_4501', marca: 'Cuprum', clave: '4501' },
      ],
    });
    assert.equal(withScanned, CATALOGO_PERFILES.length + 3);
  });

  it('3. Colores Esmeralda y Azul Cielo en barras 6.10 m (Paso 5) y corrección Riel (9957)', () => {
    const tramosSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/Tramos610AcomodadosSection.tsx'),
      'utf-8'
    );
    assert.match(tramosSrc, /bg-emerald-600 text-white/);
    assert.match(tramosSrc, /bg-sky-200 border border-sky-400/);

    const rielEntry = CATALOGO_PERFILES.find((p) => p.id === 'riel');
    assert.ok(rielEntry, 'Debe existir el perfil riel en CATALOGO_PERFILES');
    assert.equal(rielEntry.nombre, 'Riel (9957)');
    assert.match(rielEntry.codigoRef, /9957/);

    const default3Set = resolveSlidingBrandProfileSet({ brandId: 'cuprum', serie: '3' });
    assert.equal(default3Set.marco.riel.codigo, '9957');
  });

  it('4. Limpieza de demos (334-892-71-04 Aluminios Jalisco, 551-234-56-78, 558-765-43-21), bloqueo de teléfonos falsos y visitas solo en producción', () => {
    // Demos detectados para eliminación definitiva
    assert.equal(
      isExplicitOrPatternTestDevice({
        deviceId: 'ALM-JAL99',
        tallerNombre: 'Aluminios Jalisco',
        telefono: '334-892-71-04',
      }),
      true
    );
    assert.equal(
      isExplicitOrPatternTestDevice({
        deviceId: 'ALM-CDMX1',
        tallerNombre: 'Taller Real',
        telefono: '551-234-56-78',
      }),
      true
    );
    assert.equal(
      isExplicitOrPatternTestDevice({
        deviceId: 'ALM-CDMX2',
        tallerNombre: 'Taller Real',
        telefono: '558-765-43-21',
      }),
      true
    );

    // Secuencias falsas bloqueadas en registro
    for (const fakePhone of [
      '12345678',
      '00000000',
      '11111111',
      '55-1234-5678',
      '55-8765-4321',
      '334-892-71-04',
      '9999999999',
    ]) {
      assert.equal(isFakePhoneSequence(fakePhone), true, `Debe detectar secuencia falsa: ${fakePhone}`);
      assert.equal(
        validateWorkshopRegistrationPhone(fakePhone).ok,
        false,
        `Debe rechazar en registro: ${fakePhone}`
      );
    }

    // Teléfono real válido debe aceptarse
    assert.equal(validateWorkshopRegistrationPhone('735-163-15-32').ok, true);
    assert.equal(hasValidWorkshopPhone('735-163-15-32'), true);

    // Cuenta Admin siempre protegida
    assert.equal(
      isProtectedAdminAccount({ email: ADMIN_PROTECTED_EMAIL, deviceId: 'ALM-ANY' }),
      true
    );
    assert.equal(
      isExplicitOrPatternTestDevice({
        deviceId: 'ALM-ADMIN01',
        linkedEmail: ADMIN_PROTECTED_EMAIL,
      }),
      false
    );

    // visitas_por_estado: SOLO producción alumineropro.pages.dev
    assert.equal(isProductionVisitOrigin('alumineropro.pages.dev'), true);
    assert.equal(isProductionVisitOrigin('localhost'), false);
    assert.equal(isProductionVisitOrigin('127.0.0.1'), false);
    assert.equal(isProductionVisitOrigin('ai.studio'), false);
    assert.equal(isProductionVisitOrigin('foo.webcontainer.io'), false);
    assert.equal(isProductionVisitOrigin('demo-preview.pages.dev'), false);
    assert.equal(isProductionVisitOrigin(''), false);
  });

  it('5. Versión oficial v1.0.66 sincronizada en toda la app y acceso Admin intacto', () => {
    assert.equal(APP_VERSION, '1.0.66');
    assert.equal(APP_VERSION_LABEL, 'v1.0.66');

    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf-8'));
    assert.equal(pkg.version, '1.0.66');

    const manifest = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'public/manifest.json'), 'utf-8')
    );
    assert.equal(manifest.version, '1.0.66');

    const sw = fs.readFileSync(path.join(ROOT_DIR, 'public/sw.js'), 'utf-8');
    assert.match(sw, /const APP_VERSION = '1\.0\.66';/);

    const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf-8');
    assert.match(indexHtml, /name="app-version" content="v1\.0\.66"/);
    assert.match(indexHtml, /manifest\.json\?v=1\.0\.66/);
    assert.match(indexHtml, /aluminero-pro-v1\.0\.66/);
    assert.match(indexHtml, /\/sw\.js\?v=1\.0\.66/);

    // Acceso Admin intacto: contraseña 1983, PIN maestro Olmos0310, URL ?Admin=OlmosHer1983
    assert.equal(verifyAdminPassword('1983'), true);
    assert.equal(verifyRecoveryPin('Olmos0310'), true);
    assert.equal(parseAdminUrlShortcut('?Admin=OlmosHer1983'), true);
  });
});
