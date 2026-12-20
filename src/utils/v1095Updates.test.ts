import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APP_VERSION } from './appVersion';
import {
  deduplicateLocationSegments,
  formatMxWhatsappPairs,
  formatPartidasCountLabel,
  FREE_BRANDING_FOOTER_TEXT,
  sanitizeConceptoPartidas,
  shouldShowFreeBrandingFooter,
  TICKET_PNG_HEIGHT,
  TICKET_PNG_WIDTH,
} from './reciboPngExport';
import {
  FUNNEL_STORAGE_KEY,
  loadFunnelEvents,
  resolveFunnelPlanType,
  trackFunnelEvent,
} from './funnelMetrics';
import {
  isProtectedActiveLicense,
  mergeCotizacionesWithoutDuplicates,
  mergePagosWithoutDuplicates,
  mergeWorkshopBackupSafe,
  parseWorkshopSyncBackup,
  type WorkshopSyncBackupPayload,
  type WorkshopSyncLocalState,
} from './workshopSync';
import { DEFAULT_HOJA_CONDITIONS, DEFAULT_TALLER } from './storageHelpers';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    dump() {
      return Object.fromEntries(store.entries());
    },
  };
}

test('1. Ticket de Anticipo 4:5 (1080x1350), MX WhatsApp en pares, ubicación deduplicada y concepto limpio', () => {
  assert.equal(TICKET_PNG_WIDTH, 1080);
  assert.equal(TICKET_PNG_HEIGHT, 1350);
  assert.equal(TICKET_PNG_WIDTH / TICKET_PNG_HEIGHT, 4 / 5);

  // WhatsApp México 10 dígitos en pares XX XXXX XXXX
  assert.equal(formatMxWhatsappPairs('5512345678'), '55 1234 5678');
  assert.equal(formatMxWhatsappPairs('+52 735 123 4567'), '73 5123 4567');
  assert.equal(formatMxWhatsappPairs('5215665310723'), '56 6531 0723');

  // Ubicación deduplicada
  assert.equal(
    deduplicateLocationSegments('Tlayacapan, Morelos, Morelos'),
    'Tlayacapan, Morelos'
  );
  assert.equal(
    deduplicateLocationSegments('Cuernavaca, cuernavaca, Morelos, MORELOS'),
    'Cuernavaca, Morelos'
  );

  // Concepto singular/plural real sin paréntesis dobles
  assert.equal(formatPartidasCountLabel(1), '1 partida');
  assert.equal(formatPartidasCountLabel(4), '4 partidas');
  assert.equal(
    sanitizeConceptoPartidas('Anticipo de cotización COT-2026-017 ((1 partida(s)))'),
    'Anticipo de cotización COT-2026-017 (1 partida)'
  );
  assert.equal(
    sanitizeConceptoPartidas('Anticipo de obra (3 partida(s))'),
    'Anticipo de obra (3 partidas)'
  );

  // Verificación estructural del diseño del ticket en modal y canvas
  const ticketModalSrc = readFileSync('src/components/TicketPagoModal.tsx', 'utf8');
  const reciboPngSrc = readFileSync('src/utils/reciboPngExport.ts', 'utf8');
  assert.match(ticketModalSrc, /whitespace-nowrap/);
  assert.match(ticketModalSrc, /Ticket de Anticipo/);
  assert.match(ticketModalSrc, /Anticipo recibido hoy/);
  assert.match(ticketModalSrc, /Total del proyecto/);
  assert.match(ticketModalSrc, /Saldo pendiente por liquidar/);
  assert.match(ticketModalSrc, /Abonos registrados/);
  assert.match(ticketModalSrc, /Firma Taller/);
  assert.match(ticketModalSrc, /Firma Cliente/);
  assert.match(ticketModalSrc, /btn-ticket-descargar-png/);
  assert.match(reciboPngSrc, /#0B2545/);
  assert.match(reciboPngSrc, /#1D4ED8/);
  assert.match(reciboPngSrc, /#64748b/);
});

test('2. Marca blanca abierta en 3 cotizaciones gratis y pie discreto condicional por licencia', () => {
  const now = 1_760_000_000_000;
  assert.equal(FREE_BRANDING_FOOTER_TEXT, 'Hecho con alumineropro.pages.dev');

  // Plan gratis -> muestra pie discreto
  assert.equal(
    shouldShowFreeBrandingFooter({
      proActive: false,
      hasFullAccess: false,
      isVitalicia: false,
      licencia: null,
      nowMs: now,
    }),
    true
  );

  // Licencia vencida -> vuelve a plan gratis -> muestra pie discreto
  assert.equal(
    shouldShowFreeBrandingFooter({
      proActive: false,
      hasFullAccess: false,
      licencia: {
        active: true,
        plan: 'pro',
        expiresAt: now - 10_000,
      },
      nowMs: now,
    }),
    true
  );

  // Plan PRO activo -> NO muestra pie
  assert.equal(
    shouldShowFreeBrandingFooter({
      proActive: true,
      hasFullAccess: false,
      licencia: {
        active: true,
        plan: 'pro',
        expiresAt: now + 86_400_000,
      },
      nowMs: now,
    }),
    false
  );

  // Socio fundador -> NO muestra pie
  assert.equal(
    shouldShowFreeBrandingFooter({
      proActive: false,
      hasFullAccess: false,
      licencia: {
        active: true,
        plan: 'vitalicia',
        planCode: 'SOCIO_FUNDADOR',
        expiresAt: null,
      },
      nowMs: now,
    }),
    false
  );

  // Vitalicia / Perpetua -> NO muestra pie
  assert.equal(
    shouldShowFreeBrandingFooter({
      proActive: false,
      hasFullAccess: true,
      isVitalicia: true,
      licencia: {
        active: true,
        plan: 'vitalicia',
        isVitalicia: true,
        expiresAt: null,
      },
      nowMs: now,
    }),
    false
  );

  // Cortesía -> NO muestra pie
  assert.equal(
    shouldShowFreeBrandingFooter({
      proActive: false,
      hasFullAccess: false,
      licencia: {
        active: true,
        plan: 'pro',
        cortesia: true,
        expiresAt: now + 86_400_000,
      },
      nowMs: now,
    }),
    false
  );

  // Edición de datos del taller abierta (sin candado PRO)
  const tallerViewSrc = readFileSync('src/components/TallerView.tsx', 'utf8');
  assert.doesNotMatch(tallerViewSrc, /Datos del Taller y Encabezado PDF\$\{!proActive/);
  const hojaSrc = readFileSync('src/components/HojaCotizacionView.tsx', 'utf8');
  assert.match(hojaSrc, /btn-hoja-editar-datos-taller/);

  // Pie condicional presente en PDF y vista previa
  const pdfExportSrc = readFileSync('src/utils/pdfExport.ts', 'utf8');
  const pdfPreviewSrc = readFileSync('src/components/PdfPreviewModal.tsx', 'utf8');
  assert.match(pdfExportSrc, /FREE_BRANDING_FOOTER_TEXT/);
  assert.match(pdfPreviewSrc, /FREE_BRANDING_FOOTER_TEXT/);
});

test('3. Pantalla inicial simplificada (QuickStartHero) y banner de prueba 3 días solo contextual', () => {
  const heroSrc = readFileSync('src/components/QuickStartHero.tsx', 'utf8');
  const menuSrc = readFileSync('src/components/MainMenuView.tsx', 'utf8');
  const pdfPreviewSrc = readFileSync('src/components/PdfPreviewModal.tsx', 'utf8');
  const limitModalSrc = readFileSync('src/components/FreeQuoteLimitModal.tsx', 'utf8');
  const appSrc = readFileSync('src/App.tsx', 'utf8');

  assert.match(heroSrc, /Cotiza tu ventana en 1 minuto/);
  assert.match(heroSrc, /Cotizar ahora gratis/);
  assert.match(heroSrc, /Ver cómo funciona/);
  assert.match(heroSrc, /useState\(false\)/);
  assert.match(heroSrc, /EASY_MODE_CARDS/);
  assert.match(heroSrc, /QUICK_EXAMPLE_BUTTON_LABEL/);

  // Retiro del banner permanente welcome_3d del inicio
  assert.match(menuSrc, /effectivePromoMode === 'referral_5d'/);
  assert.match(menuSrc, /<QuickStartHero/);

  // Mostrar prueba de 3 días contextualmente en PDF, guardar cotización y límite de 3 cotizaciones
  assert.match(pdfPreviewSrc, /Activa tus 3 Días PRO Gratis/);
  assert.match(limitModalSrc, /Activa tus 3 Días PRO Gratis/);
  assert.match(appSrc, /modal-contextual-trial-save-quote/);
});

test('4. Medición limpia del embudo (aluminero_funnel_v1) no bloqueante y aislada', () => {
  assert.equal(FUNNEL_STORAGE_KEY, 'aluminero_funnel_v1');
  const mem = createMemoryStorage({
    alum_lic_v1: '{"active":true,"isVitalicia":true}',
    alum_inv_v1: '{"l2_jamba":12}',
  });

  const e1 = trackFunnelEvent('first_quote_calculated', 'gratis', { storage: mem, nowMs: 1000 });
  const e2 = trackFunnelEvent('trial_modal_opened', 'prueba_3d', { storage: mem, nowMs: 2000 });
  const e3 = trackFunnelEvent('pro_whatsapp_clicked', 'pro', { storage: mem, nowMs: 3000 });

  assert.equal(e1?.event, 'first_quote_calculated');
  assert.equal(e1?.plan, 'gratis');
  assert.equal(e2?.event, 'trial_modal_opened');
  assert.equal(e2?.plan, 'prueba_3d');
  assert.equal(e3?.event, 'pro_whatsapp_clicked');
  assert.equal(e3?.plan, 'pro');

  const stored = loadFunnelEvents(mem);
  assert.equal(stored.length, 3);
  assert.deepEqual(
    stored.map((e) => e.event),
    ['first_quote_calculated', 'trial_modal_opened', 'pro_whatsapp_clicked']
  );

  // Nunca sobrescribe llaves existentes de licencia o inventario
  const dump = mem.dump();
  assert.equal(dump.alum_lic_v1, '{"active":true,"isVitalicia":true}');
  assert.equal(dump.alum_inv_v1, '{"l2_jamba":12}');

  // Clasificación de tipo de plan
  const now = 1_760_000_000_000;
  assert.equal(resolveFunnelPlanType({ proActive: false, licencia: null, nowMs: now }), 'gratis');
  assert.equal(
    resolveFunnelPlanType({
      proActive: true,
      isTrialActive: true,
      licencia: { active: true, plan: 'pro', planCode: 'PRUEBA_3D', expiresAt: now + 86_400_000 },
      nowMs: now,
    }),
    'prueba_3d'
  );
  assert.equal(
    resolveFunnelPlanType({
      proActive: true,
      licencia: { active: true, plan: 'pro', expiresAt: now + 86_400_000 },
      nowMs: now,
    }),
    'pro'
  );
  assert.equal(
    resolveFunnelPlanType({
      proActive: true,
      isVitalicia: true,
      licencia: { active: true, plan: 'vitalicia', isVitalicia: true, expiresAt: null },
      nowMs: now,
    }),
    'vitalicia'
  );

  // Tolerancia a errores de almacenamiento / sin red
  const failingStorage = {
    getItem() {
      throw new Error('QuotaExceededError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  assert.doesNotThrow(() => {
    const res = trackFunnelEvent('first_quote_calculated', 'gratis', { storage: failingStorage });
    assert.equal(res?.event, 'first_quote_calculated');
  });
});

test('5. Respaldo y recuperación (workshopSync) combina sin duplicar folios ni sobrescribir licencias protegidas o ID de equipo', () => {
  const now = 1_760_000_000_000;

  assert.equal(
    isProtectedActiveLicense({ active: true, plan: 'vitalicia', isVitalicia: true, expiresAt: null }, now),
    true
  );
  assert.equal(
    isProtectedActiveLicense({ active: true, plan: 'pro', cortesia: true, expiresAt: now + 86_400_000 }, now),
    true
  );

  // Deduplicación de folios de cotización
  const qMerge = mergeCotizacionesWithoutDuplicates(
    [{ id: 'q1', folio: 'COT-2026-017', fecha: '2026-03-01', createdAt: 1000, cliente: 'Ana', total: 5000, piezasCount: 2, estado: 'enviada' }],
    [
      { id: 'q-dup', folio: 'cot-2026-017', fecha: '2026-03-01', createdAt: 1000, cliente: 'Ana', total: 5000, piezasCount: 2, estado: 'enviada' },
      { id: 'q2', folio: 'COT-2026-018', fecha: '2026-03-02', createdAt: 2000, cliente: 'Luis', total: 7500, piezasCount: 3, estado: 'aprobada' },
    ]
  );
  assert.equal(qMerge.merged.length, 2);
  assert.equal(qMerge.addedCount, 1);

  // Deduplicación de abonos por folio REC-XXX preservando firmas
  const pMerge = mergePagosWithoutDuplicates(
    [
      {
        id: 'p1',
        folio: 'REC-001',
        cotizacionId: 'q1',
        cotizacionFolio: 'COT-2026-017',
        clienteNombre: 'Ana',
        proyectoConcepto: 'Anticipo',
        tipo: 'anticipo',
        monto: 2500,
        metodoPago: 'transferencia',
        fecha: '2026-03-01',
        fechaHoraIso: '2026-03-01T10:00:00Z',
        createdAt: 1000,
        totalProyectoSnapshot: 5000,
        pagadoPrevioSnapshot: 0,
        pagadoAcumuladoSnapshot: 2500,
        saldoPendienteSnapshot: 2500,
        firmaTallerDataUrl: 'data:image/png;base64,LOCAL',
      },
    ],
    [
      {
        id: 'p-dup',
        folio: 'rec-001',
        cotizacionId: 'q1',
        cotizacionFolio: 'COT-2026-017',
        clienteNombre: 'Ana',
        proyectoConcepto: 'Anticipo',
        tipo: 'anticipo',
        monto: 2500,
        metodoPago: 'transferencia',
        fecha: '2026-03-01',
        fechaHoraIso: '2026-03-01T10:00:00Z',
        createdAt: 1000,
        totalProyectoSnapshot: 5000,
        pagadoPrevioSnapshot: 0,
        pagadoAcumuladoSnapshot: 2500,
        saldoPendienteSnapshot: 2500,
        firmaClienteDataUrl: 'data:image/png;base64,CLIENT',
      },
      {
        id: 'p2',
        folio: 'REC-002',
        cotizacionId: 'q2',
        cotizacionFolio: 'COT-2026-018',
        clienteNombre: 'Luis',
        proyectoConcepto: 'Anticipo',
        tipo: 'anticipo',
        monto: 3000,
        metodoPago: 'efectivo',
        fecha: '2026-03-02',
        fechaHoraIso: '2026-03-02T11:00:00Z',
        createdAt: 2000,
        totalProyectoSnapshot: 7500,
        pagadoPrevioSnapshot: 0,
        pagadoAcumuladoSnapshot: 3000,
        saldoPendienteSnapshot: 4500,
      },
    ]
  );
  assert.equal(pMerge.merged.length, 2);
  assert.equal(pMerge.addedCount, 1);
  assert.equal(pMerge.maxReciboSeq, 2);
  const rec001 = pMerge.merged.find((p) => p.folio === 'REC-001');
  assert.equal(rec001?.firmaTallerDataUrl, 'data:image/png;base64,LOCAL');
  assert.equal(rec001?.firmaClienteDataUrl, 'data:image/png;base64,CLIENT');

  // Merge completo conserva licencia vitalicia + deviceId local
  const localState: WorkshopSyncLocalState = {
    deviceId: 'ALUM-LOCAL-9999',
    licencia: {
      active: true,
      plan: 'vitalicia',
      planCode: 'V',
      planLabel: 'Vitalicia',
      activatedAt: now - 10_000,
      isVitalicia: true,
      expiresAt: null,
      activatedKey: 'PERPETUA-KEY',
    },
    taller: { ...DEFAULT_TALLER, nombre: 'Taller Local' },
    cotizacionesGuardadas: [
      { id: 'q1', folio: 'COT-2026-001', fecha: '2026-03-01', createdAt: 1000, cliente: 'Ana', total: 4000, piezasCount: 1, estado: 'enviada' },
    ],
    hoja: {
      proyecto: '',
      partidas: [],
      descuentoPct: 0,
      incluirIva: false,
      anticipoPct: DEFAULT_HOJA_CONDITIONS.anticipoPct,
      vigenciaDias: DEFAULT_HOJA_CONDITIONS.vigenciaDias,
      tiempoEntrega: DEFAULT_HOJA_CONDITIONS.tiempoEntrega,
    },
    historial: [],
    pagosTaller: [],
    gastosTaller: [],
    reciboSeq: 1,
    inventario: { l2_jamba: 10 },
    inventarioHerrajes: { carretilla_l2: 8 },
    hojasVidrio: [],
    obrasAprobadas: [],
    sobrantes: [],
    sobrantesVidrio: [],
    formulas: [],
    notas: [],
    clientes: [],
  };

  const incoming: WorkshopSyncBackupPayload = {
    schemaVersion: 1,
    appVersion: APP_VERSION,
    exportedAt: now,
    sourceDeviceId: 'ALUM-OLD-PHONE-1111',
    taller: { ...DEFAULT_TALLER, nombre: 'Taller Respaldo', tel: '5511223344' },
    cotizacionesGuardadas: [
      { id: 'q1-dup', folio: 'COT-2026-001', fecha: '2026-03-01', createdAt: 1000, cliente: 'Ana', total: 4000, piezasCount: 1, estado: 'enviada' },
      { id: 'q2', folio: 'COT-2026-002', fecha: '2026-03-03', createdAt: 3000, cliente: 'Pedro', total: 9500, piezasCount: 2, estado: 'aprobada' },
    ],
    historial: [],
    pagosTaller: [],
    gastosTaller: [],
    reciboSeq: 4,
    firmas: { recibosFirmas: {} },
    inventario: { l2_jamba: 3, l3_riel: 6 },
    inventarioHerrajes: { jaladera: 5 },
    hojasVidrio: [],
    obrasAprobadas: [],
    sobrantes: [{ id: 'sob-1', linea: '2', perfilId: 'jamba', color: 'blanco', largoM: 1.45, cantidad: 2, fecha: '2026-03-02' }],
    sobrantesVidrio: [],
    formulas: [],
    notas: [],
    clientes: [],
    licenciaRef: { deviceId: 'ALUM-OLD-PHONE-1111', plan: 'gratis' },
  };

  const parsedRoundTrip = parseWorkshopSyncBackup(JSON.stringify(incoming));
  assert.ok(parsedRoundTrip);

  const { nextState, summary } = mergeWorkshopBackupSafe(localState, parsedRoundTrip!, now);
  assert.equal(nextState.deviceId, 'ALUM-LOCAL-9999');
  assert.equal(nextState.licencia?.isVitalicia, true);
  assert.equal(nextState.licencia?.activatedKey, 'PERPETUA-KEY');
  assert.equal(summary.preservedProtectedLicense, true);
  assert.equal(summary.preservedDeviceId, 'ALUM-LOCAL-9999');
  assert.equal(nextState.cotizacionesGuardadas.length, 2);
  assert.equal(summary.cotizacionesAgregadas, 1);
  assert.equal(nextState.inventario.l2_jamba, 10);
  assert.equal(nextState.inventario.l3_riel, 6);
  assert.equal(nextState.sobrantes.length, 1);
  assert.equal(nextState.reciboSeq, 4);

  // Reglas de Firestore protegen workshop_backups por propietario
  const rulesSrc = readFileSync('firestore.rules', 'utf8');
  assert.match(rulesSrc, /match \/workshop_backups\/\{userId\}/);
});

test('6. Fuente única de versión v1.0.95 y caché PWA alumineropro-v1.0.95 seguro', () => {
  assert.equal(APP_VERSION, '1.0.95');

  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  assert.equal(pkg.version, '1.0.95');

  const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8')) as {
    version: string;
    start_url: string;
  };
  assert.equal(manifest.version, '1.0.95');
  assert.equal(manifest.start_url, '/');

  const html = readFileSync('index.html', 'utf8');
  assert.match(html, /alumineropro-v1\.0\.95/);
  assert.match(html, /manifest\.json\?v=1\.0\.95/);

  const viteCfg = readFileSync('vite.config.ts', 'utf8');
  assert.match(viteCfg, /return\s+'1\.0\.95'/);
  assert.match(viteCfg, /alumineropro-v/);

  const sw = readFileSync('public/sw.js', 'utf8');
  assert.match(sw, /APP_VERSION = '1\.0\.95'/);
  assert.match(sw, /CACHE_NAME = `alumineropro-v\$\{APP_VERSION\}`/);
  assert.match(sw, /caches\.delete/);
  assert.match(sw, /skipWaiting\(\)/);
  assert.match(sw, /clients\.claim\(\)/);
  assert.doesNotMatch(sw, /localStorage\.clear|indexedDB\.deleteDatabase/);
});
