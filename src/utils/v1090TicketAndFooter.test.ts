import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION, APP_VERSION_HISTORY, APP_VERSION_LABEL, APP_VERSION_SHORT } from './appVersion';
import {
  buildReciboPagoPngFilename,
  getActiveAnticipoQuickPct,
  shareTicketVisualViaWhatsApp,
} from './reciboPngExport';

test('getActiveAnticipoQuickPct resalta 50% o 60% según el monto y limpia ambos al editar manualmente', () => {
  // Caso por defecto al abrir Ticket de Anticipo con 60% sugerido ($6,000 de $10,000)
  assert.equal(
    getActiveAnticipoQuickPct({
      montoStr: '6000',
      totalProyecto: 10000,
      saldoPendiente: 10000,
      preferredPct: 60,
    }),
    60
  );

  // Al tocar 50% ($5,000 de $10,000)
  assert.equal(
    getActiveAnticipoQuickPct({
      montoStr: '5000',
      totalProyecto: 10000,
      saldoPendiente: 10000,
      preferredPct: 50,
    }),
    50
  );

  // Al editar manualmente con un monto distinto al 50% o 60%
  assert.equal(
    getActiveAnticipoQuickPct({
      montoStr: '4250',
      totalProyecto: 10000,
      saldoPendiente: 10000,
      preferredPct: null,
    }),
    null
  );

  // Monto vacío o cero regresa ambos botones a estado neutro
  assert.equal(
    getActiveAnticipoQuickPct({
      montoStr: '',
      totalProyecto: 10000,
      saldoPendiente: 10000,
    }),
    null
  );
  assert.equal(
    getActiveAnticipoQuickPct({
      montoStr: '0',
      totalProyecto: 10000,
      saldoPendiente: 10000,
    }),
    null
  );

  // Con decimales exactos (ej. $12,345.67 -> 50% = $6,172.84, 60% = $7,407.40)
  assert.equal(
    getActiveAnticipoQuickPct({
      montoStr: '6172.84',
      totalProyecto: 12345.67,
      saldoPendiente: 12345.67,
    }),
    50
  );
  assert.equal(
    getActiveAnticipoQuickPct({
      montoStr: '7407.4',
      totalProyecto: 12345.67,
      saldoPendiente: 12345.67,
    }),
    60
  );

  // Si el saldo pendiente es menor al 50% (ambos botones se acotan al saldo), desempata con preferredPct
  assert.equal(
    getActiveAnticipoQuickPct({
      montoStr: '2000',
      totalProyecto: 10000,
      saldoPendiente: 2000,
      preferredPct: 50,
    }),
    50
  );
  assert.equal(
    getActiveAnticipoQuickPct({
      montoStr: '2000',
      totalProyecto: 10000,
      saldoPendiente: 2000,
      preferredPct: 60,
    }),
    60
  );
});

test('buildReciboPagoPngFilename genera nombres PNG limpios sin acentos', () => {
  assert.equal(
    buildReciboPagoPngFilename('REC-001', 'Residencial Las Palmas · Torre Álamo'),
    'REC-001-residencial-las-palmas-torre-alamo.png'
  );
  assert.equal(buildReciboPagoPngFilename('', ''), 'REC-001-cliente.png');
});

test('shareTicketVisualViaWhatsApp usa Web Share API con archivo en móvil y no ejecuta respaldo de escritorio', async () => {
  const blob = new Blob(['png-bytes'], { type: 'image/png' });
  const file = new File([blob], 'REC-001-cliente.png', { type: 'image/png' });
  let sharedPayload: ShareData | null = null;
  let downloaded = false;
  let openedWa = false;

  const outcome = await shareTicketVisualViaWhatsApp({
    file,
    blob,
    filename: 'REC-001-cliente.png',
    title: 'Comprobante REC-001 — Juan Pérez',
    text: 'Resumen del comprobante REC-001',
    phone: '5512345678',
    nav: {
      canShare: (data) => Boolean(data?.files && data.files.length === 1),
      share: async (data) => {
        sharedPayload = data;
      },
    },
    onDownload: () => {
      downloaded = true;
    },
    onOpenWhatsApp: () => {
      openedWa = true;
    },
  });

  assert.equal(outcome.mode, 'native-share');
  assert.ok(sharedPayload);
  assert.equal((sharedPayload as ShareData).files?.[0]?.name, 'REC-001-cliente.png');
  assert.equal((sharedPayload as ShareData).text, 'Resumen del comprobante REC-001');
  assert.equal(downloaded, false);
  assert.equal(openedWa, false);
});

test('shareTicketVisualViaWhatsApp respeta cancelación (AbortError) del selector nativo sin abrir wa.me', async () => {
  const blob = new Blob(['png-bytes'], { type: 'image/png' });
  const file = new File([blob], 'REC-002-cliente.png', { type: 'image/png' });
  let downloaded = false;
  let openedWa = false;

  const outcome = await shareTicketVisualViaWhatsApp({
    file,
    blob,
    filename: 'REC-002-cliente.png',
    title: 'Comprobante REC-002',
    text: 'Resumen',
    phone: '5512345678',
    nav: {
      canShare: () => true,
      share: async () => {
        const err = new Error('User cancelled');
        err.name = 'AbortError';
        throw err;
      },
    },
    onDownload: () => {
      downloaded = true;
    },
    onOpenWhatsApp: () => {
      openedWa = true;
    },
  });

  assert.equal(outcome.mode, 'cancelled');
  assert.equal(downloaded, false);
  assert.equal(openedWa, false);
});

test('shareTicketVisualViaWhatsApp en escritorio descarga PNG automáticamente y abre wa.me con el resumen', async () => {
  const blob = new Blob(['png-bytes'], { type: 'image/png' });
  const file = new File([blob], 'REC-003-maria.png', { type: 'image/png' });
  let downloadedName = '';
  let openedWaUrl = '';
  let copiedText = '';

  const outcome = await shareTicketVisualViaWhatsApp({
    file,
    blob,
    filename: 'REC-003-maria.png',
    title: 'Comprobante REC-003 — María',
    text: 'Comprobante REC-003 por $6,000.00',
    phone: '5599887766',
    nav: {
      canShare: () => false,
      clipboard: {
        writeText: async (t) => {
          copiedText = t;
        },
      },
    },
    onDownload: (_b, name) => {
      downloadedName = name;
    },
    onOpenWhatsApp: (url) => {
      openedWaUrl = url;
    },
  });

  assert.equal(outcome.mode, 'desktop-fallback');
  assert.equal(downloadedName, 'REC-003-maria.png');
  assert.ok(openedWaUrl.startsWith('https://wa.me/525599887766?text='));
  assert.ok(decodeURIComponent(openedWaUrl).includes('Comprobante REC-003 por $6,000.00'));
  assert.equal(copiedText, 'Comprobante REC-003 por $6,000.00');
});

test('Versión v1.0.90 sincronizada y pie de página limpio sin duplicar "(v90)"', () => {
  assert.equal(APP_VERSION, '1.0.90');
  assert.equal(APP_VERSION_SHORT, 'v90');
  assert.equal(APP_VERSION_LABEL, 'v1.0.90');
  assert.equal(APP_VERSION_HISTORY[0]?.version, '1.0.90');

  const rootDir = process.cwd();
  const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.tsx'), 'utf-8');
  const drawerSrc = fs.readFileSync(path.join(rootDir, 'src/components/TopBarAndDrawer.tsx'), 'utf-8');
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'public/manifest.json'), 'utf-8'));
  const swSrc = fs.readFileSync(path.join(rootDir, 'public/sw.js'), 'utf-8');
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');

  assert.equal(pkg.version, '1.0.90');
  assert.equal(manifest.version, '1.0.90');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.90';/);
  assert.match(indexHtml, /content="v1\.0\.90"/);

  // Confirmar que ni el pie de página principal ni el del menú lateral duplican ({APP_VERSION_SHORT})
  assert.ok(
    appSrc.includes('Aluminero Pro • v{APP_VERSION}') &&
      !appSrc.includes('Aluminero Pro • v{APP_VERSION} ({APP_VERSION_SHORT})'),
    'El pie de página principal no debe duplicar la versión corta entre paréntesis'
  );
  assert.ok(
    drawerSrc.includes('Aluminero Pro • v{APP_VERSION}') &&
      !drawerSrc.includes('Aluminero Pro • v{APP_VERSION} ({APP_VERSION_SHORT})'),
    'El pie de página del menú lateral no debe duplicar la versión corta entre paréntesis'
  );
});
