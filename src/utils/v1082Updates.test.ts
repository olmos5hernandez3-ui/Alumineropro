import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APP_VERSION,
  APP_VERSION_LABEL,
} from './appVersion';
import {
  buildApprovalWhatsappUrl,
  deleteLocalPresupuestoInteractivo,
  FALLBACK_APPROVAL_WHATSAPP_DIGITS,
  loadLocalPresupuestosInteractivos,
  saveLocalPresupuestoInteractivo,
  type PresupuestoInteractivoDoc,
} from './presupuestoInteractivo';
import {
  deleteCotizacionGuardada,
  loadCotizacionesGuardadas,
  saveCotizacionesGuardadas,
  syncCotizacionInteractiveMetadata,
  type CotizacionGuardada,
} from './storageHelpers';
import { formatQuoteViewsBadge } from './presupuestoAcabadosLogic';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

function createMockStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

test('v1.0.82: version and cache synchronized across all app files', () => {
  assert.equal(APP_VERSION, '1.0.82');
  assert.equal(APP_VERSION_LABEL, 'v1.0.82');

  const sw = fs.readFileSync(path.join(rootDir, 'public/sw.js'), 'utf8');
  assert.match(sw, /const APP_VERSION = '1\.0\.82';/);

  const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'public/manifest.json'), 'utf8'));
  assert.equal(manifest.version, '1.0.82');

  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '1.0.82');

  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  assert.match(html, /<meta name="app-version" content="v1\.0\.82"/);
  assert.match(html, /aluminero-pro-v1\.0\.82/);
  assert.match(html, /\/sw\.js\?v=1\.0\.82/);

  const viteCfg = fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8');
  assert.match(viteCfg, /return '1\.0\.82';/);
});

test('v1.0.82: public view increment uses exact docId, increment(1), ultimaVista, and valid Firestore rules', () => {
  const cloudSyncSrc = fs.readFileSync(path.join(rootDir, 'src/utils/cloudSync.ts'), 'utf8');
  assert.match(cloudSyncSrc, /function toExactQuoteDocId/);
  assert.match(cloudSyncSrc, /vistas:\s*increment\(1\)/);
  assert.match(cloudSyncSrc, /ultimaVista:\s*now/);
  assert.match(cloudSyncSrc, /export async function deletePresupuestoInteractivoCloud/);

  const rulesSrc = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf8');
  assert.match(rulesSrc, /match \/presupuestos_interactivos\/\{quoteId\}/);
  assert.match(rulesSrc, /affectedKeys\(\)\.hasOnly\(\[\s*'vistas',\s*'primeraVista',\s*'ultimaVista',\s*'updatedAt'\s*\]\)/);
  assert.match(rulesSrc, /incoming\(\)\.estatus in \['aprobado_cliente', 'Aprobada'\]/);

  const storage = createMockStorage();
  const seed: CotizacionGuardada[] = [
    {
      id: 'cot-1',
      folio: '#COT-9E7B13',
      fecha: '14/12/2026',
      cliente: 'Cliente Prueba',
      total: 12500,
      estado: 'enviada',
      presupuestoInteractivoId: 'COT-9E7B13',
      vistas: 0,
      createdAt: 1765739000000,
    },
  ];
  saveCotizacionesGuardadas(seed, storage);
  assert.equal(formatQuoteViewsBadge(0).label, '👁️ Sin abrir');

  const updated = syncCotizacionInteractiveMetadata(
    [
      {
        presupuestoInteractivoId: 'COT-9E7B13',
        folio: 'COT-9E7B13',
        vistas: 1,
        primeraVista: 1765740000000,
        ultimaVista: 1765740000000,
        estatus: 'Aprobada',
      },
    ],
    storage
  );
  assert.equal(updated[0].vistas, 1);
  assert.equal(updated[0].ultimaVista, 1765740000000);
  assert.equal(updated[0].estado, 'aprobada');
  assert.equal(formatQuoteViewsBadge(updated[0].vistas).label, '👁️ Vista 1 vez');
});

test('v1.0.82: buildApprovalWhatsappUrl includes fallback 525665310723 and finishes, and opens automatically on approve', () => {
  assert.equal(FALLBACK_APPROVAL_WHATSAPP_DIGITS, '525665310723');

  const urlWithFallback = buildApprovalWhatsappUrl({
    folio: 'COT-9E7B13',
    total: 14800,
    tallerTel: '',
    acabadosSeleccionados: {
      color: 'negro',
      colorLabel: 'Negro Mate',
      vidrio: 'tintex6',
      vidrioLabel: 'Tintex 6mm',
      apertura: 'corrediza',
      aperturaLabel: 'Corrediza',
    },
  });
  assert.ok(urlWithFallback.startsWith('https://wa.me/525665310723?text='));
  const decoded = decodeURIComponent(urlWithFallback.split('?text=')[1]);
  assert.match(decoded, /COT-9E7B13/);
  assert.match(decoded, /Negro Mate/);
  assert.match(decoded, /Tintex 6mm/);
  assert.match(decoded, /comprobante de anticipo/i);

  const urlWithCustomTel = buildApprovalWhatsappUrl({
    folio: 'COT-0042',
    total: 10260,
    tallerTel: '5587654321',
  });
  assert.ok(urlWithCustomTel.startsWith('https://wa.me/525587654321?text='));

  const viewSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/PresupuestoInteractivoView.tsx'),
    'utf8'
  );
  assert.match(viewSrc, /if \(mode === 'standalone' && approvalAnchorRef\.current\)/);
  assert.match(viewSrc, /approvalAnchorRef\.current\.href = finalWaUrl;/);
  assert.match(viewSrc, /approvalAnchorRef\.current\.click\(\);/);
});

test('v1.0.82: approval card forces dark green text (#064e3b / #14532d) on light green background (#ecfdf5)', () => {
  const viewSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/PresupuestoInteractivoView.tsx'),
    'utf8'
  );
  assert.match(viewSrc, /id="presupuesto-interactivo-approved-banner"/);
  assert.match(viewSrc, /bg-\[#ecfdf5\] text-\[#064e3b\]/);
  assert.match(viewSrc, /text-\[#14532d\]/);

  const cssSrc = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');
  assert.match(cssSrc, /#presupuesto-interactivo-approved-banner[\s\S]*background-color:\s*#ecfdf5 !important;/);
  assert.match(cssSrc, /#presupuesto-interactivo-approved-banner[\s\S]*color:\s*#064e3b !important;/);
});

test('v1.0.82: deleteCotizacionGuardada and deleteLocalPresupuestoInteractivo remove canceled quotes permanently', () => {
  const storage = createMockStorage();
  const list: CotizacionGuardada[] = [
    {
      id: 'q-keep',
      folio: 'COT-KEEP01',
      fecha: '14/12/2026',
      cliente: 'Cliente Activo',
      total: 9000,
      estado: 'enviada',
      createdAt: 1765739000000,
    },
    {
      id: 'q-del',
      folio: 'COT-DEL002',
      fecha: '14/12/2026',
      cliente: 'Cliente Prueba',
      total: 3500,
      estado: 'rechazada',
      presupuestoInteractivoId: 'COT-DEL002',
      createdAt: 1765739000000,
    },
  ];
  saveCotizacionesGuardadas(list, storage);
  const interactiveDoc: PresupuestoInteractivoDoc = {
    id: 'COT-DEL002',
    folio: 'COT-DEL002',
    fechaLabel: '14/12/2026',
    estatus: 'enviado',
    tallerNombre: 'Taller Demo',
    tallerTel: '5665310723',
    clienteNombre: 'Cliente Prueba',
    partidas: [],
    subtotal: 3500,
    descuentoPct: 0,
    descuentoVal: 0,
    incluirIva: false,
    ivaVal: 0,
    total: 3500,
    anticipoPct: 50,
    anticipoSugerido: 1750,
    vigenciaDias: 15,
    tiempoEntrega: '5 días',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  saveLocalPresupuestoInteractivo(interactiveDoc, storage);
  assert.ok(loadLocalPresupuestosInteractivos(storage)['COT-DEL002']);

  const deletedLocal = deleteLocalPresupuestoInteractivo('COT-DEL002', storage);
  assert.equal(deletedLocal, true);
  assert.equal(loadLocalPresupuestosInteractivos(storage)['COT-DEL002'], undefined);

  const remaining = deleteCotizacionGuardada('q-del', storage);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, 'q-keep');
  assert.equal(loadCotizacionesGuardadas(storage).length, 1);

  const histSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/HistorialCotizacionesView.tsx'),
    'utf8'
  );
  assert.match(histSrc, /data-action="eliminar-cotizacion"/);
  assert.match(histSrc, /data-action="confirmar-eliminar-cotizacion"/);
  assert.match(histSrc, /deletePresupuestoInteractivoCloud/);
});
