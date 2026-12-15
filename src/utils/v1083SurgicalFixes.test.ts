import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';
import {
  enqueueOfflineCotizacion,
  flushOfflineCotizacionesQueue,
  isPermissionOrPermanentSyncError,
  loadOfflineCotizacionesQueue,
  type StorageLike,
} from './offlineSyncQueue';
import {
  ADMIN_VITALICIO_EMAIL,
  isAdminVitalicioEmail,
  resolveGlobalFullAccess,
  resolvePlanBadgeText,
} from './fullAccessLogic';
import {
  calcularDespiece,
  formatLicenseCountdownBadge,
  getToleranciasDefaultParaLinea,
} from './alumineroLogic';
import { calcularModulacionCortes, getPerfilesBaseModulacion } from './modulacionLogic';
import {
  loadCotizacionesGuardadas,
  saveCotizacionesGuardadas,
  syncCotizacionInteractiveMetadata,
  type CotizacionGuardada,
} from './storageHelpers';
import {
  buildPartidasForModulacionFromCotizacion,
  buildPresupuestoInteractivoFromCotizacionGuardada,
} from './cotizacionToModulacion';
import { DEFAULT_TALLER } from './storageHelpers';

const ROOT = process.cwd();

function createMemoryStorage(): StorageLike & Pick<Storage, 'getItem' | 'setItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

test('1. Offline queue unsticks cleanly on Firestore save and drops permission-denied items instead of looping', async () => {
  const storage = createMemoryStorage();
  enqueueOfflineCotizacion(
    {
      key: 'cotizacion:COT-8301',
      action: 'save_cotizacion',
      cotizacionId: 'cot-8301',
      folio: 'COT-8301',
      cliente: 'Residencial Norte',
      total: 14800,
      estado: 'enviada',
    },
    storage
  );
  enqueueOfflineCotizacion(
    {
      key: 'cotizacion:COT-8302',
      action: 'save_cotizacion',
      cotizacionId: 'cot-8302',
      folio: 'COT-8302',
      cliente: 'Local Centro',
      total: 9200,
      estado: 'enviada',
    },
    storage
  );

  // Partial flush: one succeeds, one hits permission-denied -> both cleared (no infinite loop!)
  const res = await flushOfflineCotizacionesQueue(
    async () => ({
      ok: true,
      syncedKeys: ['cotizacion:COT-8301'],
      dropKeys: ['cotizacion:COT-8302'],
      permissionDenied: true,
    }),
    storage
  );
  assert.equal(res.flushedCount, 1);
  assert.equal(res.droppedCount, 1);
  assert.equal(res.remainingCount, 0);
  assert.equal(loadOfflineCotizacionesQueue(storage).length, 0);

  // Thrown Firestore permission-denied error must also clear queue rather than looping forever
  enqueueOfflineCotizacion(
    {
      key: 'cotizacion:COT-8303',
      action: 'save_cotizacion',
      folio: 'COT-8303',
    },
    storage
  );
  const permErr = Object.assign(new Error('Missing or insufficient permissions.'), {
    code: 'permission-denied',
  });
  assert.equal(isPermissionOrPermanentSyncError(permErr), true);
  const permRes = await flushOfflineCotizacionesQueue(async () => {
    throw permErr;
  }, storage);
  assert.equal(permRes.permissionDenied, true);
  assert.equal(permRes.remainingCount, 0);
  assert.equal(loadOfflineCotizacionesQueue(storage).length, 0);
});

test('2. Admin (olmos5hernandez3@gmail.com) and Firestore vitalicia licenses always display PRO • Vitalicio (never PRO · Cortesía)', () => {
  assert.equal(isAdminVitalicioEmail(ADMIN_VITALICIO_EMAIL), true);
  assert.equal(isAdminVitalicioEmail('OLMOS5HERNANDEZ3@GMAIL.COM'), true);

  // Admin even if device has a stale cortesía entry in localStorage/cortesiasMap
  const adminRes = resolveGlobalFullAccess({
    deviceId: 'ALM-ADMIN1',
    userEmail: ADMIN_VITALICIO_EMAIL,
    cortesiasMap: {
      'ALM-ADMIN1': {
        deviceId: 'ALM-ADMIN1',
        plan: 'vitalicia',
        tipo: 'prueba_gratis',
        active: true,
        key: 'AP-P-OLD',
        nota: 'old',
        updatedAt: Date.now(),
      },
    },
  });
  assert.equal(adminRes.hasFullAccess, true);
  assert.equal(adminRes.isVitalicia, true);
  assert.equal(adminRes.isCortesia, false);
  assert.equal(adminRes.badgeText, 'PRO • Vitalicio');

  // Firestore vitalicia user with a stale local cortesía entry -> still PRO • Vitalicio
  const vitaliciaCloudRes = resolveGlobalFullAccess({
    deviceId: 'ALM-VIT99',
    cloudDevice: {
      deviceId: 'ALM-VIT99',
      proActive: true,
      plan: 'vitalicia',
      isVitalicia: true,
      planCode: 'V',
      expiresAt: null,
    },
    cortesiasMap: {
      'ALM-VIT99': {
        deviceId: 'ALM-VIT99',
        plan: 'vitalicia',
        tipo: 'prueba_gratis',
        active: true,
        key: 'AP-P-VIT99',
        nota: 'cortesia',
        updatedAt: Date.now(),
      },
    },
  });
  assert.equal(vitaliciaCloudRes.hasFullAccess, true);
  assert.equal(vitaliciaCloudRes.isVitalicia, true);
  assert.equal(vitaliciaCloudRes.badgeText, 'PRO • Vitalicio');

  assert.equal(
    resolvePlanBadgeText(null, { hasFullAccess: true, isVitalicia: true, isCortesia: true }),
    'PRO • Vitalicio'
  );
  assert.equal(
    formatLicenseCountdownBadge({ plan: 'vitalicia', isVitalicia: true, cortesia: true, expiresAt: null }, null).text,
    'PRO • Vitalicio'
  );
});

test('3. Linea 3 sliding windows (2, 3, 4 hojas) without fijo use Zoclo (7835) top & bottom by default, keeping 7836 only with fijo or toggle OFF', () => {
  for (const hojas of [2, 3, 4]) {
    // Sin fijo (por defecto usarZocloArribaAbajoL3 = true) -> Zoclo 7835 arriba y abajo, cero 7836
    const despieceSinFijo = calcularDespiece({
      linea: '3',
      anchoCm: 200,
      altoCm: 120,
      color: 'natural',
      vidrio: 'claro6',
      hojas,
      apertura: 'corrediza',
      sentidoPuerta: 'izq',
      puertaIntermedio: false,
      puertaEconomica: false,
      invertido: false,
      cantidad: 1,
      tolerancias: getToleranciasDefaultParaLinea('3'),
    });
    assert.equal(
      despieceSinFijo.perfiles.some((p) => /7836/.test(p.nombre)),
      false,
      `Ventana L3 ${hojas} hojas sin fijo NO debe incluir Cabezal 7836`
    );
    const zocloRow = despieceSinFijo.perfiles.find((p) => /7835/.test(p.nombre));
    assert.ok(zocloRow, `Ventana L3 ${hojas} hojas sin fijo debe incluir Zoclo 7835`);
    assert.equal(
      zocloRow.pzas,
      hojas * 2,
      `Ventana L3 ${hojas} hojas sin fijo debe llevar ${hojas * 2} piezas de Zoclo 7835`
    );

    // Con fijo superior -> mantiene Cabezal 7836 arriba
    const despieceConFijoSup = calcularDespiece({
      linea: '3',
      anchoCm: 200,
      altoCm: 160,
      color: 'natural',
      vidrio: 'claro6',
      hojas,
      apertura: 'corrediza',
      sentidoPuerta: 'izq',
      puertaIntermedio: false,
      puertaEconomica: false,
      invertido: false,
      cantidad: 1,
      fijoSuperior: { activo: true, alto: 40 },
      tolerancias: getToleranciasDefaultParaLinea('3'),
    });
    assert.equal(
      despieceConFijoSup.perfiles.some((p) => /7836/.test(p.nombre)),
      true,
      `Ventana L3 ${hojas} hojas con fijo superior DEBE incluir Cabezal 7836`
    );

    // Con interruptor desactivado (usarZocloArribaAbajoL3 = false) -> mantiene Cabezal 7836
    const despieceToggleOff = calcularDespiece({
      linea: '3',
      anchoCm: 200,
      altoCm: 120,
      color: 'natural',
      vidrio: 'claro6',
      hojas,
      apertura: 'corrediza',
      sentidoPuerta: 'izq',
      puertaIntermedio: false,
      puertaEconomica: false,
      invertido: false,
      cantidad: 1,
      usarZocloArribaAbajoL3: false,
      tolerancias: getToleranciasDefaultParaLinea('3'),
    });
    assert.equal(
      despieceToggleOff.perfiles.some((p) => /7836/.test(p.nombre)),
      true,
      `Ventana L3 ${hojas} hojas con toggle OFF DEBE incluir Cabezal 7836`
    );
  }

  // Modulacion logic: 2 hojas sin fijo -> 4 piezas de 7835 y cero 7836
  const modPerfiles = getPerfilesBaseModulacion('win-corrediza', false, 'fijo-corredizo', 'linea-3', {
    hojas: 2,
  });
  assert.equal(modPerfiles.some((p) => p.codigo === '7836'), false);
  const total7835 = modPerfiles
    .filter((p) => p.codigo === '7835')
    .reduce((acc, p) => acc + p.cantidad, 0);
  assert.equal(total7835, 4);

  const modCalcConFijo = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 180,
    altoCm: 120,
    hojas: 2,
    tieneFijoSupInf: true,
  });
  assert.equal(modCalcConFijo.perfiles.some((p) => p.codigo === '7836'), true);
});

test('4. Canceled quote (rechazada) stays rechazada even when interactive metadata has prior client approval', () => {
  const storage = createMemoryStorage();
  const approvedAt = 1700000000000;
  const canceladaAt = 1700000050000;
  const quote: CotizacionGuardada = {
    id: 'cot-cancel-1',
    folio: 'COT-8310',
    fecha: '14/12/2026',
    cliente: 'Cliente Prueba',
    total: 5500,
    estado: 'rechazada',
    canceladaAt,
    presupuestoInteractivoId: 'COT-ABC123',
    createdAt: approvedAt - 10000,
  };
  saveCotizacionesGuardadas([quote], storage);

  const synced = syncCotizacionInteractiveMetadata(
    [
      {
        presupuestoInteractivoId: 'COT-ABC123',
        folio: 'COT-8310',
        vistas: 3,
        ultimaVista: canceladaAt + 1000,
        estatus: 'aprobado_cliente',
        aprobadaPorClienteAt: approvedAt,
      },
    ],
    storage
  );
  const found = synced.find((c) => c.id === 'cot-cancel-1');
  assert.ok(found);
  assert.equal(found.estado, 'rechazada', 'No debe revertir una cotización cancelada a aprobada');
  assert.equal(found.vistas, 3, 'Debe seguir actualizando el contador de vistas');
  assert.equal(loadCotizacionesGuardadas(storage)[0].estado, 'rechazada');
  assert.equal(loadCotizacionesGuardadas(storage)[0].vistas, 3);
});

test('5. Loading a quote from Historial to Modulación applies client-selected finishes and recalculates despiece', () => {
  const baseDespiece = calcularDespiece({
    linea: '3',
    anchoCm: 150,
    altoCm: 120,
    color: 'natural',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 2,
    tolerancias: getToleranciasDefaultParaLinea('3'),
  });

  const cot: CotizacionGuardada = {
    id: 'cot-mod-1',
    folio: 'COT-8320',
    fecha: '14/12/2026',
    cliente: 'Casa Pedregal',
    total: 12000,
    estado: 'aprobada',
    createdAt: Date.now(),
    acabadosSeleccionados: {
      colorLabel: 'Negro Mate',
      vidrioLabel: 'Tintex 6 mm',
      aperturaLabel: 'Doble Corrediza (X-X)',
    },
    partidas: [
      {
        id: 'p-1',
        categoria: 'ventanas',
        linea: '3',
        area: 'Sala',
        etiqueta: 'Ventana Sala',
        anchoCm: 150,
        altoCm: 120,
        color: 'natural',
        vidrio: 'claro6',
        hojas: 2,
        apertura: 'corrediza',
        sentidoPuerta: 'izq',
        puertaIntermedio: false,
        puertaEconomica: false,
        invertido: false,
        cantidad: 2,
        modoPrecio: 'm2',
        precioInput: 2200,
        cobrarMinM2: false,
        extraPct: 0,
        totalLinea: 12000,
        despiece: baseDespiece,
      },
    ],
  };

  const built = buildPartidasForModulacionFromCotizacion({ cotizacion: cot });
  assert.equal(built.partidas.length, 1);
  assert.equal(built.partidas[0].color, 'negro');
  assert.equal(built.partidas[0].vidrio, 'tintex6');
  assert.equal(built.partidas[0].dobleCorrediza, true);
  assert.equal(built.partidas[0].configuracionHojas, 'dos-corredizas');
  assert.ok(built.partidas[0].despiece.perfiles.some((p) => /7835/.test(p.nombre)));

  const doc = buildPresupuestoInteractivoFromCotizacionGuardada({
    cotizacion: cot,
    taller: DEFAULT_TALLER,
    deviceId: 'ALM-TEST83',
  });
  assert.match(doc.id, /^COT-[A-Z0-9]{6,10}$/);
  assert.equal(doc.folio, 'COT-8320');
  assert.equal(doc.partidas.length, 1);
});

test('6. Version and cache are explicitly bumped to v1.0.83 across all app manifests and service worker', () => {
  assert.equal(APP_VERSION, '1.0.83');
  assert.equal(APP_VERSION_LABEL, 'v1.0.83');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /const APP_VERSION = '1\.0\.83';/);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    version?: string;
  };
  assert.equal(pkg.version, '1.0.83');

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8')) as {
    version?: string;
  };
  assert.equal(manifest.version, '1.0.83');

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('content="v1.0.83"'));
  assert.ok(html.includes('aluminero-pro-v1.0.83'));
  assert.ok(html.includes('/sw.js?v=1.0.83'));
});
