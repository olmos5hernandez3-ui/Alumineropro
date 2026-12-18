import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_VERSION,
  APP_VERSION_HISTORY,
  APP_VERSION_LABEL,
  APP_VERSION_SHORT,
} from './appVersion';
import {
  buildTicketWhatsappShortMessage,
  shareTicketVisualViaWhatsApp,
} from './reciboPngExport';

test('v1.0.91 Req 1: buildTicketWhatsappShortMessage genera una sola línea limpia sin bloque duplicado', () => {
  const msg = buildTicketWhatsappShortMessage({
    clienteNombre: 'Carlos Mendoza',
    folio: 'REC-014',
  });
  assert.equal(msg, 'Hola Carlos Mendoza, te comparto tu comprobante de pago (REC-014).');
  assert.equal(msg.includes('\n'), false);

  const fallbackMsg = buildTicketWhatsappShortMessage({ clienteNombre: '   ', folio: '' });
  assert.equal(fallbackMsg, 'Hola cliente, te comparto tu comprobante de pago (REC-001).');
});

test('v1.0.91 Req 1: En móvil (navigator.share) comparte únicamente files: [archivoTicket] sin texto debajo', async () => {
  const blob = new Blob(['png-ticket-data'], { type: 'image/png' });
  const archivoTicket = new File([blob], 'REC-014-carlos-mendoza.png', { type: 'image/png' });
  let capturedShareData: ShareData | null = null;
  let downloaded = false;
  let openedWa = false;

  const outcome = await shareTicketVisualViaWhatsApp({
    file: archivoTicket,
    blob,
    filename: 'REC-014-carlos-mendoza.png',
    folio: 'REC-014',
    clienteNombre: 'Carlos Mendoza',
    desktopText: 'Hola Carlos Mendoza, te comparto tu comprobante de pago (REC-014).',
    phone: '5512345678',
    nav: {
      canShare: (data) => Boolean(data?.files && data.files.length === 1),
      share: async (data) => {
        capturedShareData = data;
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
  assert.ok(capturedShareData);
  const payload = capturedShareData as ShareData;
  assert.deepEqual(Object.keys(payload), ['files']);
  assert.equal(payload.files?.length, 1);
  assert.equal(payload.files?.[0], archivoTicket);
  assert.equal(payload.text, undefined);
  assert.equal(payload.title, undefined);
  assert.equal(downloaded, false);
  assert.equal(openedWa, false);
});

test('v1.0.91 Req 1: Respaldo en escritorio descarga PNG y abre WhatsApp con una sola línea corta', async () => {
  const blob = new Blob(['png-ticket-data'], { type: 'image/png' });
  const archivoTicket = new File([blob], 'REC-015-laura-gomez.png', { type: 'image/png' });
  let downloadedFilename = '';
  let openedWaUrl = '';

  const outcome = await shareTicketVisualViaWhatsApp({
    file: archivoTicket,
    blob,
    filename: 'REC-015-laura-gomez.png',
    folio: 'REC-015',
    clienteNombre: 'Laura Gómez',
    phone: '3310203040',
    nav: {
      canShare: () => false,
    },
    onDownload: (_b, name) => {
      downloadedFilename = name;
    },
    onOpenWhatsApp: (url) => {
      openedWaUrl = url;
    },
  });

  assert.equal(outcome.mode, 'desktop-fallback');
  assert.equal(downloadedFilename, 'REC-015-laura-gomez.png');
  assert.ok(openedWaUrl.startsWith('https://wa.me/523310203040?text='));
  const decodedText = decodeURIComponent(openedWaUrl.split('?text=')[1] || '');
  assert.equal(decodedText, 'Hola Laura Gómez, te comparto tu comprobante de pago (REC-015).');
  assert.equal(decodedText.includes('\n'), false);
});

test('v1.0.91 Req 1: TicketPagoModal y FinanzasTallerPanel no envían el bloque largo de texto repetido', () => {
  const rootDir = process.cwd();
  const ticketModalSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/TicketPagoModal.tsx'),
    'utf-8'
  );
  const finanzasPanelSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/FinanzasTallerPanel.tsx'),
    'utf-8'
  );

  assert.equal(
    ticketModalSrc.includes('buildReciboPagoWhatsappText'),
    false,
    'TicketPagoModal no debe usar buildReciboPagoWhatsappText al compartir el ticket PNG'
  );
  assert.ok(ticketModalSrc.includes('buildPngReciboPagoFile'));
  assert.ok(ticketModalSrc.includes('shareTicketVisualViaWhatsApp'));
  assert.ok(ticketModalSrc.includes('buildTicketWhatsappShortMessage'));

  assert.equal(
    finanzasPanelSrc.includes('buildReciboPagoWhatsappText'),
    false,
    'FinanzasTallerPanel no debe reenviar el bloque largo de texto repetido en Comprobantes'
  );
  assert.ok(finanzasPanelSrc.includes('buildPngReciboPagoFile'));
  assert.ok(finanzasPanelSrc.includes('shareTicketVisualViaWhatsApp'));
  assert.ok(finanzasPanelSrc.includes('buildTicketWhatsappShortMessage'));
});

test('v1.0.91 Req 2: Versión global v1.0.91 sincronizada y pie de página limpio Aluminero Pro • v1.0.91', () => {
  assert.equal(APP_VERSION, '1.0.91');
  assert.equal(APP_VERSION_SHORT, 'v91');
  assert.equal(APP_VERSION_LABEL, 'v1.0.91');
  assert.equal(APP_VERSION_HISTORY[0]?.version, '1.0.91');

  const rootDir = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'public/manifest.json'), 'utf-8'));
  const swSrc = fs.readFileSync(path.join(rootDir, 'public/sw.js'), 'utf-8');
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');
  const viteCfg = fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf-8');
  const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.tsx'), 'utf-8');
  const drawerSrc = fs.readFileSync(path.join(rootDir, 'src/components/TopBarAndDrawer.tsx'), 'utf-8');

  assert.equal(pkg.version, '1.0.91');
  assert.equal(manifest.version, '1.0.91');
  assert.match(swSrc, /^const APP_VERSION = '1\.0\.91';/m);
  assert.match(indexHtml, /<meta name="app-version" content="v1\.0\.91" \/>/);
  assert.match(indexHtml, /aluminero-pro-v1\.0\.91/);
  assert.match(indexHtml, /\/sw\.js\?v=1\.0\.91/);
  assert.match(viteCfg, /return '1\.0\.91';/);

  assert.ok(appSrc.includes('Aluminero Pro • v{APP_VERSION}'));
  assert.equal(appSrc.includes('Aluminero Pro • v{APP_VERSION} ({APP_VERSION_SHORT})'), false);
  assert.ok(drawerSrc.includes('Aluminero Pro • v{APP_VERSION}'));
  assert.equal(drawerSrc.includes('Aluminero Pro • v{APP_VERSION} ({APP_VERSION_SHORT})'), false);
});
