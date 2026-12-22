import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  APP_VERSION,
  APP_VERSION_HISTORY,
  APP_VERSION_LABEL,
  APP_VERSION_SHORT,
} from './appVersion';
import { shouldRenderQuickStartHero } from './homeModeLogic';
import {
  buildFormalPdfQuoteWhatsappMessage,
  buildFormalPdfQuoteWhatsappUrl,
  buildInteractiveQuoteWhatsappMessage,
  buildPresupuestoInteractivoFromHoja,
  buildSendInteractiveQuoteToClientWhatsappUrl,
  normalizeWhatsappClientGreeting,
} from './presupuestoInteractivo';
import {
  FREE_BRANDING_FOOTER_TEXT,
  shouldShowFreeBrandingFooter,
  TICKET_LOGO_CONTAINER_STYLE,
  TICKET_PNG_HEIGHT,
  TICKET_PNG_WIDTH,
} from './reciboPngExport';
import { DEFAULT_TALLER, type HojaState } from './storageHelpers';

const ROOT = process.cwd();

function makeSampleHoja(proyecto = 'Carlos Pérez'): HojaState {
  return {
    proyecto,
    clienteTel: '5512345678',
    clienteDir: 'Av. Reforma 123',
    descuentoPct: 0,
    incluirIva: true,
    anticipoPct: 50,
    vigenciaDias: 15,
    tiempoEntrega: '5 a 7 días hábiles',
    partidas: [
      {
        id: 'p-1',
        etiqueta: 'Ventana Sala',
        area: 'Sala',
        linea: 'l3',
        color: 'natural',
        vidrio: 'claro6',
        apertura: 'corrediza',
        anchoCm: 150,
        altoCm: 120,
        cantidad: 1,
        totalLinea: 4850,
        cobrarMinM2: true,
      } as unknown as HojaState['partidas'][number],
    ],
  };
}

test('v1.0.97 (1): Ticket PNG header logo container uses rounded-2xl, #f1f5f9 bg, light padding, 2px rgba(255,255,255,0.75) border, and soft shadow for Anticipo and Liquidación Total (1080×1350)', () => {
  assert.equal(TICKET_PNG_WIDTH, 1080);
  assert.equal(TICKET_PNG_HEIGHT, 1350);
  assert.equal(TICKET_LOGO_CONTAINER_STYLE.backgroundColor, '#f1f5f9');
  assert.equal(TICKET_LOGO_CONTAINER_STYLE.borderWidth, 2);
  assert.equal(TICKET_LOGO_CONTAINER_STYLE.borderColor, 'rgba(255, 255, 255, 0.75)');
  assert.equal(TICKET_LOGO_CONTAINER_STYLE.borderCss, '2px solid rgba(255, 255, 255, 0.75)');
  assert.equal(TICKET_LOGO_CONTAINER_STYLE.radiusClass, 'rounded-2xl');
  assert.ok(TICKET_LOGO_CONTAINER_STYLE.canvasPadding >= 8);
  assert.ok(TICKET_LOGO_CONTAINER_STYLE.shadowBlur > 0);

  const exportSrc = fs.readFileSync(path.resolve(ROOT, 'src/utils/reciboPngExport.ts'), 'utf-8');
  assert.ok(exportSrc.includes('TICKET_LOGO_CONTAINER_STYLE.backgroundColor'));
  assert.ok(exportSrc.includes('TICKET_LOGO_CONTAINER_STYLE.borderColor'));
  assert.ok(exportSrc.includes('TICKET_LOGO_CONTAINER_STYLE.borderWidth'));
  assert.ok(exportSrc.includes('TICKET_LOGO_CONTAINER_STYLE.shadowColor'));

  const modalSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/TicketPagoModal.tsx'), 'utf-8');
  assert.ok(modalSrc.includes('data-testid="ticket-header-logo-container"'));
  assert.ok(modalSrc.includes('rounded-2xl'));
  assert.ok(modalSrc.includes('bg-[#f1f5f9]'));
  assert.ok(modalSrc.includes('border-[2px] border-[rgba(255,255,255,0.75)]'));
  assert.ok(modalSrc.includes('shadow-md'));
});

test('v1.0.97 (2): Interactive budget WhatsApp message omits all amounts and percentages and handles empty client name', () => {
  const url = 'https://alumineropro.pages.dev/?cot=COT-97ABCD';
  const msgWithClient = buildInteractiveQuoteWhatsappMessage({
    nombreCliente: 'Carlos Pérez',
    folio: 'COT-042',
    nombreTaller: 'Aluminio Hernández',
    urlPresupuestoInteractivo: url,
  });

  assert.equal(
    msgWithClient,
    [
      '¡Hola Carlos Pérez! 👋',
      'Te comparto tu presupuesto interactivo *Folio #COT-042* de *Aluminio Hernández*.',
      'Dale clic al enlace para ver el detalle, copiar los datos de anticipo y aprobarlo en 1 toque 👇',
      url,
    ].join('\n')
  );
  assert.equal(msgWithClient.includes('$'), false);
  assert.equal(msgWithClient.includes('%'), false);

  const msgEmptyClient = buildInteractiveQuoteWhatsappMessage({
    nombreCliente: '',
    folio: '#COT-042',
    nombreTaller: 'Aluminio Hernández',
    urlPresupuestoInteractivo: url,
  });
  assert.ok(msgEmptyClient.startsWith('¡Hola! 👋\n'));
  assert.equal(msgEmptyClient.includes('$'), false);
  assert.equal(msgEmptyClient.includes('%'), false);

  // Full URL builder from PresupuestoInteractivoDoc (including Cliente General fallback)
  const docWithoutClient = buildPresupuestoInteractivoFromHoja({
    hoja: makeSampleHoja(''),
    taller: { ...DEFAULT_TALLER, nombre: 'Taller Norte' },
    folio: 'COT-097',
  });
  const waUrl = buildSendInteractiveQuoteToClientWhatsappUrl({
    doc: docWithoutClient,
    shareUrl: url,
    recipientPhone: '5512345678',
    countryPrefix: '+52',
  });
  assert.ok(waUrl.startsWith('https://wa.me/525512345678?text='));
  const decoded = decodeURIComponent(waUrl.split('?text=')[1] || '');
  assert.equal(
    decoded,
    [
      '¡Hola! 👋',
      'Te comparto tu presupuesto interactivo *Folio #COT-097* de *Taller Norte*.',
      'Dale clic al enlace para ver el detalle, copiar los datos de anticipo y aprobarlo en 1 toque 👇',
      url,
    ].join('\n')
  );
  assert.equal(decoded.includes('$'), false);
  assert.equal(decoded.includes('%'), false);
});

test('v1.0.97 (2): Formal PDF WhatsApp message omits all amounts and percentages in both navigator.share and wa.me fallback', () => {
  assert.equal(normalizeWhatsappClientGreeting(''), '¡Hola! 👋');
  assert.equal(normalizeWhatsappClientGreeting('   '), '¡Hola! 👋');
  assert.equal(normalizeWhatsappClientGreeting('Cliente General'), '¡Hola! 👋');
  assert.equal(normalizeWhatsappClientGreeting('Arq. Sofía Ruiz'), '¡Hola Arq. Sofía Ruiz! 👋');

  const msgNamed = buildFormalPdfQuoteWhatsappMessage({
    nombreCliente: 'Arq. Sofía Ruiz',
    folio: 'COT-2026-097',
    nombreTaller: 'Vidrios del Valle',
  });
  assert.equal(
    msgNamed,
    [
      '¡Hola Arq. Sofía Ruiz! 👋',
      'Te envío tu cotización formal en PDF (*Folio #COT-2026-097*) de *Vidrios del Valle*.',
      'Quedo atento a tus comentarios o confirmación para agendar fabricación.',
    ].join('\n')
  );
  assert.equal(msgNamed.includes('$'), false);
  assert.equal(msgNamed.includes('%'), false);

  const msgEmpty = buildFormalPdfQuoteWhatsappMessage({
    nombreCliente: '',
    folio: 'COT-2026-097',
    nombreTaller: 'Vidrios del Valle',
  });
  assert.ok(msgEmpty.startsWith('¡Hola! 👋\n'));
  assert.equal(msgEmpty.includes('$'), false);
  assert.equal(msgEmpty.includes('%'), false);

  const waUrl = buildFormalPdfQuoteWhatsappUrl({
    nombreCliente: 'Arq. Sofía Ruiz',
    folio: 'COT-2026-097',
    nombreTaller: 'Vidrios del Valle',
    telefono: '3311223344',
  });
  assert.ok(waUrl.startsWith('https://wa.me/523311223344?text='));
  assert.equal(decodeURIComponent(waUrl.split('?text=')[1] || ''), msgNamed);

  const pdfModalSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/PdfPreviewModal.tsx'), 'utf-8');
  assert.ok(pdfModalSrc.includes('buildFormalPdfQuoteWhatsappMessage'));
  assert.ok(pdfModalSrc.includes('buildFormalPdfQuoteWhatsappUrl'));
  assert.ok(pdfModalSrc.includes('text: pdfWhatsappText'));
  assert.equal(pdfModalSrc.includes('te comparto la cotización ${res.folio} por ${formatMXN'), false);
});

test('v1.0.97 (3): Estatus screen uses top cards as sole status filters with royal blue active border, removes duplicate pills, keeps search + compact Todas, and adds pb-24', () => {
  const estatusSrc = fs.readFileSync(
    path.resolve(ROOT, 'src/components/HistorialCotizacionesView.tsx'),
    'utf-8'
  );

  // Main container has pb-24 so floating assistant does not cover bottom content
  assert.match(estatusSrc, /<section\s+id="view-cotizaciones"\s+className="screen-animate pb-24">/);

  // Top cards are interactive buttons with royal blue (#1D4ED8) border on active
  assert.ok(estatusSrc.includes('id={`btn-estatus-card-${card.id}`}'));
  assert.ok(estatusSrc.includes('border-2 border-[#1D4ED8]'));
  assert.ok(estatusSrc.includes("id: 'enviada'"));
  assert.ok(estatusSrc.includes("id: 'aprobada'"));
  assert.ok(estatusSrc.includes("id: 'rechazada'"));

  // Duplicate pill row is completely removed
  assert.equal(estatusSrc.includes('En espera (${stats.enEspera})'), false);
  assert.equal(estatusSrc.includes('Aprobadas (${stats.aprobadas})'), false);
  assert.equal(estatusSrc.includes('Rechazadas / Canceladas (${stats.rechazadas})'), false);
  assert.equal(estatusSrc.includes('id={`btn-historial-tab-${tab.id}`}'), false);

  // Search input + compact Todas button remain
  assert.ok(estatusSrc.includes('placeholder="Buscar folio o cliente..."'));
  assert.ok(estatusSrc.includes('id="btn-historial-tab-todas"'));
  assert.match(estatusSrc, />\s*Todas\s*<\/button>/);
});

test('v1.0.97 (4): Version v1.0.97, PWA SW cache alumineropro-v1.0.97, and existing plan-gating rules stay intact', () => {
  assert.equal(APP_VERSION, '1.0.97');
  assert.equal(APP_VERSION_SHORT, 'v1.0.97');
  assert.equal(APP_VERSION_LABEL, 'v1.0.97');
  assert.equal(APP_VERSION_HISTORY[0]?.version, '1.0.97');

  const pkg = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'package.json'), 'utf-8'));
  const manifest = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'public/manifest.json'), 'utf-8'));
  const swSrc = fs.readFileSync(path.resolve(ROOT, 'public/sw.js'), 'utf-8');
  const htmlSrc = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf-8');
  const viteSrc = fs.readFileSync(path.resolve(ROOT, 'vite.config.ts'), 'utf-8');

  assert.equal(pkg.version, '1.0.97');
  assert.equal(manifest.version, '1.0.97');
  assert.match(swSrc, /^const\s+APP_VERSION\s*=\s*'1\.0\.97';/m);
  assert.match(swSrc, /const\s+CACHE_NAME\s*=\s*`alumineropro-v\$\{APP_VERSION\}`;/);
  assert.match(swSrc, /self\.skipWaiting\(\)/);
  assert.match(swSrc, /self\.clients\.claim\(\)/);
  assert.match(swSrc, /caches\.delete/);
  assert.equal(swSrc.includes('localStorage.clear'), false);
  assert.equal(swSrc.includes('indexedDB.deleteDatabase'), false);

  assert.match(htmlSrc, /name="app-version"\s+content="v1\.0\.97"/);
  assert.match(htmlSrc, /expectedCache\s*=\s*'alumineropro-v1\.0\.97'/);
  assert.match(htmlSrc, /\/sw\.js\?v=1\.0\.97/);
  assert.match(viteSrc, /return\s+'1\.0\.97';/);

  // Plan-gating preserved: QuickStartHero & free branding footer ONLY on free plan
  const now = Date.now();
  const future = now + 30 * 24 * 60 * 60 * 1000;
  assert.equal(
    shouldRenderQuickStartHero({
      homeMode: 'easy',
      proActive: false,
      hasFullAccess: false,
      licencia: { active: false, plan: 'gratis' },
      nowMs: now,
    }),
    true
  );
  assert.equal(
    shouldRenderQuickStartHero({
      homeMode: 'easy',
      proActive: true,
      licencia: { active: true, plan: 'pro', expiresAt: future },
      nowMs: now,
    }),
    false
  );
  assert.equal(
    shouldRenderQuickStartHero({
      homeMode: 'easy',
      licencia: { active: true, plan: 'vitalicia', planCode: 'SOCIO_FUNDADOR', expiresAt: null },
      nowMs: now,
    }),
    false
  );
  assert.equal(
    shouldRenderQuickStartHero({
      homeMode: 'easy',
      isVitalicia: true,
      licencia: { active: true, plan: 'vitalicia', isVitalicia: true, expiresAt: null },
      nowMs: now,
    }),
    false
  );

  assert.equal(FREE_BRANDING_FOOTER_TEXT, 'Hecho con alumineropro.pages.dev');
  assert.equal(shouldShowFreeBrandingFooter({ proActive: false, hasFullAccess: false }), true);
  assert.equal(shouldShowFreeBrandingFooter({ proActive: true }), false);
  assert.equal(
    shouldShowFreeBrandingFooter({
      licencia: { active: true, plan: 'vitalicia', planCode: 'SOCIO_FUNDADOR', expiresAt: null },
    }),
    false
  );
  assert.equal(shouldShowFreeBrandingFooter({ isVitalicia: true }), false);
});
