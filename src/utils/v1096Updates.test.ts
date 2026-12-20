import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { APP_VERSION, APP_VERSION_HISTORY, APP_VERSION_LABEL, APP_VERSION_SHORT } from './appVersion';
import { shouldShowQuickExampleButton } from './freeQuoteLimitLogic';
import { hasActiveHomeLicense, shouldRenderQuickStartHero } from './homeModeLogic';
import {
  buildChronologicalPaymentHistory,
  deduplicateLocationSegments,
  formatMxWhatsappPairs,
  formatPartidasCountLabel,
  FREE_BRANDING_FOOTER_TEXT,
  isProjectLiquidated,
  LIQUIDACION_BADGE_TEXT,
  LIQUIDACION_ENTREGA_LABEL,
  LIQUIDACION_FOOTER_NOTE,
  LIQUIDACION_HERO_LABEL,
  LIQUIDACION_SALDO_LABEL,
  LIQUIDACION_SUBTITLE,
  resolveTicketVisualSpec,
  sanitizeConceptoPartidas,
  shouldShowFreeBrandingFooter,
  TICKET_PNG_HEIGHT,
  TICKET_PNG_WIDTH,
} from './reciboPngExport';
import type { PagoProyectoRecord } from './finanzasLogic';

function makePago(partial: Partial<PagoProyectoRecord> & { id: string; folio: string; monto: number; createdAt: number }): PagoProyectoRecord {
  const totalProyectoSnapshot = partial.totalProyectoSnapshot ?? 10000;
  const pagadoAcumuladoSnapshot = partial.pagadoAcumuladoSnapshot ?? partial.monto;
  const pagadoPrevioSnapshot = partial.pagadoPrevioSnapshot ?? Math.max(0, pagadoAcumuladoSnapshot - partial.monto);
  return {
    id: partial.id,
    folio: partial.folio,
    cotizacionId: partial.cotizacionId ?? 'COT-96',
    cotizacionFolio: partial.cotizacionFolio ?? 'COT-2026-096',
    clienteNombre: partial.clienteNombre ?? 'Arq. Laura Mendoza',
    proyectoConcepto: partial.proyectoConcepto ?? 'Ventanería residencial (3 partidas)',
    tipo: partial.tipo ?? 'abono',
    metodoPago: partial.metodoPago ?? 'transferencia',
    monto: partial.monto,
    totalProyectoSnapshot,
    pagadoPrevioSnapshot,
    pagadoAcumuladoSnapshot,
    saldoPendienteSnapshot: partial.saldoPendienteSnapshot ?? Math.max(0, totalProyectoSnapshot - pagadoAcumuladoSnapshot),
    fecha: partial.fecha ?? '2026-06-15',
    fechaHoraIso: partial.fechaHoraIso ?? '2026-06-15T12:00:00.000Z',
    fechaEntregaEstimada: partial.fechaEntregaEstimada ?? '2026-06-30',
    createdAt: partial.createdAt,
  };
}

test('v1.0.96: QuickStartHero only renders for free plan in easy mode, never for active licenses', () => {
  const now = Date.now();
  const future = now + 30 * 24 * 60 * 60 * 1000;
  const past = now - 24 * 60 * 60 * 1000;

  // Free plan in easy mode -> shows QuickStartHero
  assert.equal(
    shouldRenderQuickStartHero({
      homeMode: 'easy',
      proActive: false,
      hasFullAccess: false,
      hasActiveLicense: false,
      licencia: { active: false, plan: 'gratis' },
      nowMs: now,
    }),
    true
  );

  // Free plan in full (Experto) mode -> does NOT show QuickStartHero
  assert.equal(
    shouldRenderQuickStartHero({
      homeMode: 'full',
      proActive: false,
      hasFullAccess: false,
      hasActiveLicense: false,
      licencia: { active: false, plan: 'gratis' },
      nowMs: now,
    }),
    false
  );

  // Expired license -> treated as free plan, shows QuickStartHero in easy mode
  assert.equal(
    hasActiveHomeLicense({
      proActive: false,
      hasFullAccess: false,
      licencia: { active: true, plan: 'pro', planCode: 'M', expiresAt: past },
      nowMs: now,
    }),
    false
  );
  assert.equal(
    shouldRenderQuickStartHero({
      homeMode: 'easy',
      proActive: false,
      hasFullAccess: false,
      licencia: { active: true, plan: 'pro', planCode: 'M', expiresAt: past },
      nowMs: now,
    }),
    true
  );

  // Active PRO license -> NEVER renders QuickStartHero
  assert.equal(
    shouldRenderQuickStartHero({
      homeMode: 'easy',
      proActive: true,
      licencia: { active: true, plan: 'pro', planCode: 'M', expiresAt: future },
      nowMs: now,
    }),
    false
  );

  // Socio Fundador -> NEVER renders QuickStartHero
  assert.equal(
    shouldRenderQuickStartHero({
      homeMode: 'easy',
      licencia: { active: true, plan: 'vitalicia', planCode: 'SOCIO_FUNDADOR', planLabel: 'Socio Fundador', expiresAt: null },
      nowMs: now,
    }),
    false
  );

  // Cortesía PRO -> NEVER renders QuickStartHero
  assert.equal(
    shouldRenderQuickStartHero({
      homeMode: 'easy',
      licencia: { active: true, plan: 'pro', cortesia: true, planLabel: 'PRO Cortesía', expiresAt: future },
      nowMs: now,
    }),
    false
  );

  // Vitalicia / perpetua -> NEVER renders QuickStartHero
  assert.equal(
    shouldRenderQuickStartHero({
      homeMode: 'easy',
      isVitalicia: true,
      licencia: { active: true, plan: 'vitalicia', isVitalicia: true, planCode: 'V', expiresAt: null },
      nowMs: now,
    }),
    false
  );
});

test('v1.0.96: Ver ejemplo rápido button is completely removed from QuickStartHero, MainMenuView, and App', () => {
  assert.equal(shouldShowQuickExampleButton({ proActive: false, hasHandler: true }), false);
  assert.equal(shouldShowQuickExampleButton({ proActive: true, hasHandler: true }), false);

  const rootDir = process.cwd();
  const quickStartSrc = fs.readFileSync(path.resolve(rootDir, 'src/components/QuickStartHero.tsx'), 'utf-8');
  const mainMenuSrc = fs.readFileSync(path.resolve(rootDir, 'src/components/MainMenuView.tsx'), 'utf-8');
  const appSrc = fs.readFileSync(path.resolve(rootDir, 'src/App.tsx'), 'utf-8');

  assert.equal(quickStartSrc.includes('btn-home-quick-example'), false);
  assert.equal(quickStartSrc.includes('Ver ejemplo rápido'), false);
  assert.equal(mainMenuSrc.includes('btn-home-quick-example'), false);
  assert.equal(mainMenuSrc.includes('Ver ejemplo rápido'), false);
  assert.equal(mainMenuSrc.includes('onOpenQuickExample'), false);
  assert.equal(appSrc.includes('onOpenQuickExample='), false);
});

test('v1.0.96: Ticket de Liquidación Total activates automatically when Math.max(0, total - totalAbonado) < 0.01', () => {
  assert.equal(TICKET_PNG_WIDTH, 1080);
  assert.equal(TICKET_PNG_HEIGHT, 1350);

  // Partial payment stays anticipo/abono
  assert.equal(isProjectLiquidated(10000, 5000), false);
  const partialSpec = resolveTicketVisualSpec({
    totalProyecto: 10000,
    totalAbonado: 5000,
    tipo: 'anticipo',
  });
  assert.equal(partialSpec.isLiquidacion, false);
  assert.equal(partialSpec.mode, 'anticipo');
  assert.equal(partialSpec.subtitle, 'Ticket de Anticipo');
  assert.equal(partialSpec.badgeText, null);
  assert.equal(partialSpec.saldoPendiente, 5000);

  // Zero total is NOT liquidated
  assert.equal(isProjectLiquidated(0, 0), false);

  // Exact match or < 1 cent floating-point residual triggers liquidacion even if tipo was 'abono'
  assert.equal(isProjectLiquidated(10000, 10000), true);
  assert.equal(isProjectLiquidated(10000, 9999.995), true);
  assert.equal(isProjectLiquidated(10000, 10000.5), true);

  const liqSpec = resolveTicketVisualSpec({
    totalProyecto: 10000,
    totalAbonado: 10000,
    tipo: 'abono',
  });
  assert.equal(liqSpec.isLiquidacion, true);
  assert.equal(liqSpec.mode, 'liquidacion');
  assert.equal(liqSpec.subtitle, LIQUIDACION_SUBTITLE);
  assert.equal(liqSpec.subtitle, 'Ticket de Liquidación Total');
  assert.equal(liqSpec.badgeText, LIQUIDACION_BADGE_TEXT);
  assert.equal(liqSpec.badgeText, 'Proyecto liquidado');
  assert.equal(liqSpec.heroAmountLabel, LIQUIDACION_HERO_LABEL);
  assert.equal(liqSpec.heroAmountLabel, 'Pago de liquidación hoy');
  assert.equal(liqSpec.saldoColumnLabel, LIQUIDACION_SALDO_LABEL);
  assert.equal(liqSpec.saldoColumnLabel, 'Saldo pendiente');
  assert.equal(liqSpec.saldoPendiente, 0);
  assert.equal(liqSpec.fechaEntregaLabel, LIQUIDACION_ENTREGA_LABEL);
  assert.equal(liqSpec.fechaEntregaLabel, 'Fecha de entrega / cierre');
  assert.equal(liqSpec.footerNote, LIQUIDACION_FOOTER_NOTE);
  assert.equal(
    liqSpec.footerNote,
    'Proyecto liquidado en su totalidad. Gracias por su preferencia.'
  );
});

test('v1.0.96: Chronological payment history lists all payments oldest -> newest summing exact to total', () => {
  const p1 = makePago({ id: 'p1', folio: 'REC-001', tipo: 'anticipo', metodoPago: 'transferencia', monto: 4000, pagadoAcumuladoSnapshot: 4000, saldoPendienteSnapshot: 6000, createdAt: 1000 });
  const p2 = makePago({ id: 'p2', folio: 'REC-002', tipo: 'abono', metodoPago: 'efectivo', monto: 2000, pagadoAcumuladoSnapshot: 6000, saldoPendienteSnapshot: 4000, createdAt: 2000 });
  const p3 = makePago({ id: 'p3', folio: 'REC-003', tipo: 'abono', metodoPago: 'tarjeta', monto: 1500, pagadoAcumuladoSnapshot: 7500, saldoPendienteSnapshot: 2500, createdAt: 3000 });
  const p4 = makePago({ id: 'p4', folio: 'REC-004', tipo: 'liquidacion', metodoPago: 'transferencia', monto: 2500, pagadoAcumuladoSnapshot: 10000, saldoPendienteSnapshot: 0, createdAt: 4000 });
  const otherQuotePago = makePago({ id: 'other', folio: 'REC-009', cotizacionId: 'COT-OTHER', monto: 999, createdAt: 2500 });

  // Unsorted input with duplicate folio and unrelated quote payment
  const fullList = buildChronologicalPaymentHistory(p4, [p3, p1, p4, otherQuotePago, p2]);
  assert.deepEqual(
    fullList.map((p) => p.folio),
    ['REC-001', 'REC-002', 'REC-003', 'REC-004']
  );
  const sum = fullList.reduce((acc, p) => acc + p.monto, 0);
  assert.equal(sum, 10000);

  // Opening an older receipt only includes payments up to that receipt
  const historicalSlice = buildChronologicalPaymentHistory(p2, [p4, p3, p2, p1]);
  assert.deepEqual(
    historicalSlice.map((p) => p.folio),
    ['REC-001', 'REC-002']
  );
});

test('v1.0.96: Ticket header helpers and free branding footer rules remain intact', () => {
  assert.equal(formatMxWhatsappPairs('5512345678'), '55 1234 5678');
  assert.equal(formatMxWhatsappPairs('+52 33 8899 1122'), '33 8899 1122');
  assert.equal(deduplicateLocationSegments('Guadalajara, Jalisco', 'Jalisco'), 'Guadalajara, Jalisco');
  assert.equal(formatPartidasCountLabel(1), '1 partida');
  assert.equal(formatPartidasCountLabel(3), '3 partidas');
  assert.equal(sanitizeConceptoPartidas('Ventana ((1 partida(s)))'), 'Ventana (1 partida)');
  assert.equal(sanitizeConceptoPartidas('Proyecto (3 partida(s))'), 'Proyecto (3 partidas)');
  assert.equal(FREE_BRANDING_FOOTER_TEXT, 'Hecho con alumineropro.pages.dev');

  // Branding footer only on free plan
  assert.equal(shouldShowFreeBrandingFooter({ proActive: false, hasFullAccess: false }), true);
  assert.equal(shouldShowFreeBrandingFooter({ proActive: true, hasFullAccess: false }), false);
  assert.equal(
    shouldShowFreeBrandingFooter({
      proActive: false,
      licencia: { active: true, plan: 'vitalicia', planCode: 'SOCIO_FUNDADOR', expiresAt: null },
    }),
    false
  );
  assert.equal(
    shouldShowFreeBrandingFooter({
      proActive: false,
      isVitalicia: true,
    }),
    false
  );
});

test('v1.0.96: Single-source version and PWA Service Worker cache alumineropro-v1.0.96 are synchronized safely', () => {
  assert.equal(APP_VERSION, '1.0.96');
  assert.equal(APP_VERSION_SHORT, 'v1.0.96');
  assert.equal(APP_VERSION_LABEL, 'v1.0.96');
  assert.equal(APP_VERSION_HISTORY[0]?.version, '1.0.96');

  const rootDir = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'package.json'), 'utf-8'));
  const manifest = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'public/manifest.json'), 'utf-8'));
  const swSrc = fs.readFileSync(path.resolve(rootDir, 'public/sw.js'), 'utf-8');
  const htmlSrc = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf-8');
  const viteSrc = fs.readFileSync(path.resolve(rootDir, 'vite.config.ts'), 'utf-8');

  assert.equal(pkg.version, '1.0.96');
  assert.equal(manifest.version, '1.0.96');
  assert.match(swSrc, /const\s+APP_VERSION\s*=\s*'1\.0\.96';/);
  assert.match(swSrc, /const\s+CACHE_NAME\s*=\s*`alumineropro-v\$\{APP_VERSION\}`;/);
  assert.match(swSrc, /caches\.delete/);
  assert.match(swSrc, /self\.skipWaiting\(\)/);
  assert.match(swSrc, /self\.clients\.claim\(\)/);
  assert.equal(swSrc.includes('localStorage.clear'), false);
  assert.equal(swSrc.includes('indexedDB.deleteDatabase'), false);

  assert.match(htmlSrc, /name="app-version"\s+content="v1\.0\.96"/);
  assert.match(htmlSrc, /expectedCache\s*=\s*'alumineropro-v1\.0\.96'/);
  assert.match(htmlSrc, /\/sw\.js\?v=1\.0\.96/);
  assert.match(viteSrc, /return\s+'1\.0\.96';/);
});
