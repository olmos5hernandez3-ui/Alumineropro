import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLANS,
  CATALOGO_PERFILES,
  HERRAJES_INVENTARIO_CATALOGO,
  calcularDespiece,
  calcularCotizacion,
  generateActivationKey,
  validateActivationKey,
  isProActive,
  FREE_TRIAL_MS,
  getTrialCountdown,
  isFeatureProRequired,
  getOfficialShareUrl,
  consolidarMaterialesObra,
  parseNotaACotizacion,
  LINEAS_CONFIG,
  normalizeLineaId,
  ADMIN_ACCESS_PASSWORD,
  ADMIN_RECOVERY_PIN,
  verifyAdminPassword,
  verifyRecoveryPin,
  computeUsageStats30d,
  buildDailyUsageSeries30d,
  formatCountdownTimer,
  isEligibleForCloudBackup,
  normalizeDeviceIdInput,
  formatActivationKeyInput,
  validatePiezaDimensiones,
  validateRealisticOpeningDimensions,
  generateRandomMxPhonePlaceholder,
  MEXICO_ALUMINUM_CATEGORIES,
  MEXICO_ALUMINUM_SYSTEMS,
  isOneYearProPlan,
  computeSalesAnalytics,
  validateLevantamientoRequiredFields,
  filterAdminRecordsByResetBaseline,
  VIDRIOS_CONFIG,
  LEV_MIN_CM,
  LEV_MAX_CM,
  validateLevantamientoStrictRange,
  isTallerOnboardingComplete,
  GUIDED_TUTORIAL_STEPS,
  parseTutorialVideoUrl,
  TUTORIAL_VIDEO_CATEGORIES,
  FREE_ASSISTANT_DAILY_LIMIT,
  computeAssistantDailyQuotaState,
  parseReferralFromSearch,
  buildHojaShoppingList,
  buildHojaShoppingListWhatsAppText,
  GOOGLE_CLOUD_PERSUASIVE_TIP,
  resolvePerfilTramoPriceFromInventory,
  APP_VERSION,
  APP_VERSION_LABEL,
  type AperturaVentanaId,
} from './alumineroLogic';
import {
  MODULACION_MODELOS,
  MODULACION_SERIES,
  MODULACION_SUBLINEAS,
  calcularModulacionCortes,
  buildPartidaFromModulacion,
  optimizarTramos1D,
  aggregateModulacionJobs,
} from './modulacionLogic';
import { optimizarVidrio2D } from './glassOptimizer2D';
import {
  DEFAULT_CONTRATO_CLAUSES,
  DEFAULT_CONTRATO_CLIENTE,
  DEFAULT_PDF_HEADER,
  DEFAULT_TALLER,
  filterCotizacionesByEstado,
  formatContratoFolio,
  formatCotizacionFolio,
  formatWhatsappUrlDigits,
  getSavedCurrentCotizacionFolio,
  issueNextCotizacionFolio,
  KEYS,
  loadClientes,
  loadCotizacionReminders,
  loadCotizacionesGuardadas,
  loadSugerenciasWhatsapp,
  loadTaller,
  peekNextCotizacionFolio,
  recordCotizacionGuardada,
  sanitizeWhatsappNumber,
  saveCotizacionReminders,
  saveSugerenciasWhatsapp,
  saveSugerenciasWhatsappValidated,
  saveTaller,
  updateCotizacionEstado,
  upsertCliente,
  validateWhatsappNumber,
} from './storageHelpers';
import {
  buildHistorialPdfReport,
  buildPdfHeaderSpec,
  clampLogoZoomPct,
  computePdfLogoMetrics,
  normalizeLogoAlign,
  PDF_HEADER_THEMES,
  resolvePdfHeaderConfig,
} from './pdfHeaderUtils';
import {
  buildBridgePayloadFromPieza,
  buildLevantamientoWhatsappText,
  LEV_COLOR_VIDRIO_OPTS,
  LEV_KEYS,
  LEV_TIPOS,
  mergeLevantamientosBackup,
  normalizeLevantamientoDraft,
  resolveHojasFromLevantamiento,
  resolveLineaFromLevantamiento,
} from './levantamientoLogic';
import {
  computeCorredizaLeafTranslateX,
  computeSimProgressFromElapsed,
  SIM_CLOSE_MS,
  SIM_CYCLE_MS,
  SIM_OPEN_MS,
  SIM_PAUSE_OPEN_MS,
} from './blueprintMotion';
import {
  clearHistoryOverlayStack,
  consumeTopHistoryOverlay,
  getHistoryOverlayDepth,
  pushHistoryOverlay,
  removeHistoryOverlay,
} from './historyOverlayStack';
import {
  buildQuoteReminderNotificationPayload,
  computeReminderDueAt,
  createCotizacionReminder,
  formatReminderRelativeTime,
  getDueCotizacionReminders,
  getPushPermissionGuide,
  markReminderNotified,
  parseSwPushPayload,
  partitionCotizacionReminders,
  requestPushNotificationPermission,
  snoozeCotizacionReminder,
  updateCotizacionReminderStatus,
} from './pushReminders';

test('1. Puerta Línea Europea solicita exactamente 6 escuadras por puerta (4 hoja 45° + 2 marco sup.)', () => {
  const despiece1 = calcularDespiece({
    linea: 'puerta-europea',
    anchoCm: 90,
    altoCm: 210,
    color: 'negro',
    vidrio: 'claro6',
    hojas: 1,
    apertura: 'abatible',
    sentidoPuerta: 'izq',
    puertaIntermedio: true,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['puerta-europea'].toleranciasDefault,
  });

  assert.equal(despiece1.escuadrasCount, 6);
  const esc = despiece1.herrajes.find((h) => h.nombre.toLowerCase().includes('escuadra'));
  assert.ok(esc, 'Debe incluir fila de escuadras');
  assert.equal(esc.cantidad, 6);
  assert.match(esc.detalle, /4 para la hoja a 45° \+ 2 para esquinas superiores del marco/);

  const despiece3 = calcularDespiece({
    linea: 'puerta-europea',
    anchoCm: 90,
    altoCm: 210,
    color: 'negro',
    vidrio: 'claro6',
    hojas: 1,
    apertura: 'abatible',
    sentidoPuerta: 'der',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 3,
    tolerancias: LINEAS_CONFIG['puerta-europea'].toleranciasDefault,
  });
  assert.equal(despiece3.escuadrasCount, 18);
});

test('2. Base de datos de perfiles Alumer incluye Fijo 3", Corrediza 3", Puerta Batiente y Cancel para Baño', () => {
  const byId = new Map(CATALOGO_PERFILES.map((p) => [p.id, p]));

  // Fijo 3"
  for (const id of [
    'alumer_9135',
    'alumer_9112',
    'alumer_9136',
    'alumer_10235',
    'alumer_10237',
    'alumer_7316',
    'alumer_9114',
    'alumer_7315',
    'alumer_9115',
  ] as const) {
    assert.ok(byId.get(id), `Falta perfil Fijo 3": ${id}`);
  }
  assert.match(byId.get('alumer_9135')!.dimensiones, /76\.20 × 44\.45 mm/);
  assert.match(byId.get('alumer_9112')!.dimensiones, /32\.11 × 19\.05 mm/);
  assert.match(byId.get('alumer_9115')!.dimensiones, /76\.20 × 76\.20 mm/);

  // Corrediza 3"
  for (const id of [
    'jamba',
    'riel',
    'cabecero',
    'traslape',
    'cerco',
    'zoclo2v',
    'cabezal',
    'alumer_9382',
    'alumer_9382c',
    'alumer_7828',
  ] as const) {
    assert.ok(byId.get(id), `Falta perfil Corrediza 3": ${id}`);
  }
  assert.match(byId.get('alumer_9382c')!.nombre, /9382 C/);
  assert.match(byId.get('alumer_7828')!.nombre, /7818/);

  // Puerta Batiente
  for (const id of [
    'alumer_9207',
    'alumer_9204',
    'alumer_5844',
    'alumer_5060',
    'alumer_9183',
    'alumer_9187',
    'alumer_8550',
    'alumer_6370',
    'alumer_9184',
    'alumer_12756',
    'alumer_11032',
  ] as const) {
    assert.ok(byId.get(id), `Falta perfil Puerta Batiente: ${id}`);
  }
  assert.match(byId.get('alumer_9187')!.dimensiones, /42\.42 × 78\.99 mm/);
  assert.match(byId.get('alumer_12756')!.dimensiones, /56\.54 × 25\.40 mm/);

  // Cancel para Baño
  for (const id of [
    'alumer_11174',
    'alumer_11386',
    'alumer_11387',
    'alumer_11035',
    'alumer_11046',
    'alumer_11173',
  ] as const) {
    assert.ok(byId.get(id), `Falta perfil Cancel Baño: ${id}`);
  }
  assert.match(byId.get('alumer_11174')!.dimensiones, /42\.09 × 50\.80 mm/);
  assert.match(byId.get('alumer_11173')!.dimensiones, /15\.87 × 50\.80 mm/);
});

test('3. Los 7 tipos de apertura de ventana y Cancel para Baño calculan su despiece y respetan regla PRO', () => {
  // Regla PRO: 1a pieza de Corrediza en Línea 3" y Línea 2" es gratuita
  assert.equal(isFeatureProRequired('3', 'corrediza', 1), false);
  assert.equal(isFeatureProRequired('3', 'corrediza', 2), true);
  assert.equal(isFeatureProRequired('2', 'corrediza', 1), false);
  assert.equal(isFeatureProRequired('cancel-bano', 'corrediza', 1), true);

  const nuevasAperturas: AperturaVentanaId[] = [
    'fija',
    'guillotina',
    'abatible',
    'banderola',
    'oscilobatiente',
    'plegable',
  ];

  for (const ap of nuevasAperturas) {
    assert.equal(isFeatureProRequired('3', ap, 1), true, `${ap} debe requerir licencia PRO`);
    const d = calcularDespiece({
      linea: '3',
      anchoCm: 140,
      altoCm: 120,
      color: 'blanco',
      vidrio: 'filtrasol6',
      hojas: ap === 'plegable' ? 3 : 2,
      apertura: ap,
      sentidoPuerta: 'izq',
      puertaIntermedio: false,
      puertaEconomica: false,
      invertido: false,
      cantidad: 1,
      tolerancias: LINEAS_CONFIG['3'].toleranciasDefault,
    });
    assert.ok(d.perfiles.length >= 2, `${ap} debe generar cortes de perfiles`);
    assert.ok(d.vidrios.length >= 1, `${ap} debe generar cálculo de vidrio`);
    assert.ok(d.herrajes.length >= 1, `${ap} debe generar lista de herrajes`);

    if (ap === 'fija') {
      assert.ok(d.perfiles.some((p) => p.perfilId === 'alumer_9135'), 'Fija debe usar Bolsa 9135');
      assert.ok(d.perfiles.some((p) => p.perfilId === 'alumer_9112'), 'Fija debe usar Junquillo 9112');
    }
    if (ap === 'guillotina') {
      assert.ok(d.herrajes.some((h) => h.nombre.toLowerCase().includes('balance')));
    }
    if (ap === 'banderola') {
      assert.ok(d.herrajes.some((h) => h.nombre.toLowerCase().includes('proyectante')));
    }
    if (ap === 'oscilobatiente') {
      assert.ok(d.herrajes.some((h) => h.nombre.toLowerCase().includes('oscilobatiente')));
    }
    if (ap === 'plegable') {
      assert.ok(d.herrajes.some((h) => h.nombre.toLowerCase().includes('plegable')));
    }
  }

  // Cancel para Baño con estilo lujo
  const cancel = calcularDespiece({
    linea: 'cancel-bano',
    anchoCm: 150,
    altoCm: 190,
    color: 'natural',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    cancelEstilo: 'lujo',
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['cancel-bano'].toleranciasDefault,
  });
  assert.ok(cancel.perfiles.some((p) => p.perfilId === 'alumer_11174'));
  assert.ok(cancel.perfiles.some((p) => p.perfilId === 'alumer_11387'));
  assert.ok(cancel.perfiles.some((p) => p.perfilId === 'alumer_11173'));
});

test('4. Mosquitero Fijo y Corredizo calculan perfiles, Tela Mosquitera (m²), Cola de rata (m) y Carretillas', () => {
  const fijo = calcularDespiece({
    linea: 'mosq-fijo',
    anchoCm: 100,
    altoCm: 120,
    color: 'blanco',
    vidrio: 'claro6',
    hojas: 1,
    apertura: 'fija',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['mosq-fijo'].toleranciasDefault,
  });

  assert.ok(fijo.perfiles.some((p) => p.perfilId === 'mosq_marco'));
  assert.ok(fijo.telaMosquiteraM2 > 1.2);
  assert.ok(fijo.colaDeRataM > 4.4);
  assert.equal(fijo.carretillasMosq, 0);

  const corredizo = calcularDespiece({
    linea: 'mosq-corredizo',
    anchoCm: 150,
    altoCm: 120,
    color: 'madera',
    vidrio: 'claro6',
    hojas: 1,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 2,
    tolerancias: LINEAS_CONFIG['mosq-corredizo'].toleranciasDefault,
  });

  assert.ok(corredizo.perfiles.some((p) => p.perfilId === 'riel_mosq'));
  assert.equal(corredizo.carretillasMosq, 4);
});

test('5. Planes G/M/Q/A, claves de reposición por días exactos y enlace oficial https://pages.dev', () => {
  assert.equal(PLANS.length, 4);
  assert.deepEqual(
    PLANS.map((p) => p.code),
    ['G', 'M', 'Q', 'A']
  );

  const giftPlan = PLANS.find((p) => p.idx === 0)!;
  assert.equal(giftPlan.label, 'Promoción 3 Días (Regalo)');
  assert.equal(giftPlan.adminOnly, true);
  assert.equal(PLANS.filter((p) => !p.adminOnly).length, 3);

  const keyG = generateActivationKey('ALM-TEST', 0);
  assert.match(keyG, /^AP-G-[A-Z0-9]{6}$/);
  assert.equal(validateActivationKey('ALM-TEST', keyG).ok, true);

  const keyQ = generateActivationKey('ALM-TEST', 2);
  assert.match(keyQ, /^AP-Q-[A-Z0-9]{6}$/);
  const resQ = validateActivationKey('ALM-TEST', keyQ);
  assert.equal(resQ.ok, true);
  assert.equal(resQ.plan?.price, '$799 MXN');

  // Reposición de días exactos (equipo perdido)
  const keyCustom = generateActivationKey('ALM-NUEVO', 1, 18);
  assert.match(keyCustom, /^AP-D18-[A-Z0-9]{6}$/);
  const resCustom = validateActivationKey('ALM-NUEVO', keyCustom);
  assert.equal(resCustom.ok, true);
  assert.equal(resCustom.customDays, 18);
  assert.equal(resCustom.plan?.ms, 18 * 24 * 60 * 60 * 1000);
  assert.equal(validateActivationKey('ALM-OTRO', keyCustom).ok, false);

  const now = 1_700_000_000_000;
  assert.equal(isProActive({ active: true, expiresAt: now + giftPlan.ms! }, now), true);
  assert.equal(isProActive({ active: true, expiresAt: now - 1 }, now), false);

  assert.equal(FREE_TRIAL_MS, 72 * 60 * 60 * 1000);
  const trialExpires = now + FREE_TRIAL_MS;
  assert.equal(getTrialCountdown(trialExpires, now).label, 'Prueba PRO · 2d 23h');
  assert.equal(getTrialCountdown(trialExpires, now + 2 * 60 * 60 * 1000).label, 'Prueba PRO · 2d 21h');
  assert.equal(getTrialCountdown(trialExpires, now + 49 * 60 * 60 * 1000).label, 'Prueba PRO · 0d 22h');
  const expiredTrial = getTrialCountdown(trialExpires, trialExpires);
  assert.equal(expiredTrial.active, false);
  assert.equal(expiredTrial.label, 'Activar PRO');

  assert.equal(getOfficialShareUrl(), 'https://alumineropro.pages.dev');
});

test('6. Conversión de Nota de Obra en 1 clic e inventario de 6 carretillas + consolidado', () => {
  const parsedGuillotina = parseNotaACotizacion({
    titulo: 'Ventana guillotina — Cocina',
    texto: 'Medidas 145 x 120 cm en acabado blanco con filtrasol 6 mm',
  });
  assert.equal(parsedGuillotina.linea, '3');
  assert.equal(parsedGuillotina.apertura, 'guillotina');
  assert.equal(parsedGuillotina.anchoCm, 145);
  assert.equal(parsedGuillotina.altoCm, 120);
  assert.equal(parsedGuillotina.color, 'blanco');
  assert.equal(parsedGuillotina.vidrio, 'filtrasol6');

  const parsedCancel = parseNotaACotizacion({
    titulo: 'Cancel para baño — Recámara principal',
    texto: '160x195 negro',
  });
  assert.equal(parsedCancel.linea, 'cancel-bano');
  assert.equal(parsedCancel.anchoCm, 160);
  assert.equal(parsedCancel.altoCm, 195);
  assert.equal(parsedCancel.color, 'negro');

  const carretillas = HERRAJES_INVENTARIO_CATALOGO.filter((h) => h.categoria === 'Carretillas');
  assert.equal(carretillas.length, 6);

  const despiece = calcularDespiece({
    linea: '3',
    anchoCm: 120,
    altoCm: 100,
    color: 'natural',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['3'].toleranciasDefault,
  });

  const cot = calcularCotizacion({
    linea: '3',
    anchoCm: 120,
    altoCm: 100,
    color: 'natural',
    vidrio: 'claro6',
    modoPrecio: 'm2',
    precioInput: 2850,
    cantidad: 1,
    cobrarMinM2: false,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: 15,
    precioListaTramo: 850,
    despiece,
  });

  assert.equal(cot.areaRealM2, 1.2);
  assert.equal(cot.totalFinal, 3420);

  const cons = consolidarMaterialesObra(
    [
      {
        id: 'p1',
        categoria: 'ventanas',
        linea: '3',
        area: 'Sala',
        etiqueta: 'V1',
        anchoCm: 120,
        altoCm: 100,
        color: 'natural',
        vidrio: 'claro6',
        hojas: 2,
        apertura: 'corrediza',
        sentidoPuerta: 'izq',
        puertaIntermedio: false,
        puertaEconomica: false,
        invertido: false,
        cantidad: 1,
        modoPrecio: 'm2',
        precioInput: 2850,
        cobrarMinM2: false,
        extraPct: 0,
        totalLinea: cot.totalFinal,
        despiece,
      },
    ],
    { '3__cabezal__natural': 2 },
    { '3__cabezal__natural': 1 }
  );

  const cab = cons.find((r) => r.perfilId === 'cabezal');
  assert.ok(cab);
  assert.equal(cab.tramosDisponibles, 1);
  assert.equal(cab.tramosFaltantes, 0);
});

test('7. Validación de contraseña por defecto 1983 del Panel de Administrador con .trim() y PIN maestro 202699', () => {
  assert.equal(ADMIN_ACCESS_PASSWORD, '1983');
  assert.equal(verifyAdminPassword('1983'), true);
  assert.equal(verifyAdminPassword('  1983  '), true);
  assert.equal(verifyAdminPassword(''), false);
  assert.equal(verifyAdminPassword('TU_CONTRASEÑA_AQUI'), false);
  assert.equal(verifyAdminPassword('Olmos5Hernandes32026'), false);
  // Si existiera un residuo viejo 'TU_CONTRASEÑA_AQUI' se ignora y sigue aplicando la clave inicial 1983
  assert.equal(verifyAdminPassword('1983', 'TU_CONTRASEÑA_AQUI'), true);
  // Contraseña personalizada guardada tras recuperación con PIN se mantiene activa
  assert.equal(verifyAdminPassword('  NuevaClave2026 ', 'NuevaClave2026'), true);
  assert.equal(verifyAdminPassword('1983', 'NuevaClave2026'), false);

  assert.equal(ADMIN_RECOVERY_PIN, '202699');
  assert.equal(verifyRecoveryPin('202699'), true);
  assert.equal(verifyRecoveryPin(' 202699 '), true);
  assert.equal(verifyRecoveryPin('123456'), false);
});

test('8. Cálculo de estadísticas de usuarios activos, uso promedio y serie diaria de 30 días (Recharts)', () => {
  const now = new Date('2026-11-18T12:00:00Z').getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  const sampleDevices = [
    {
      deviceId: 'ALM-AAA1',
      cliente: 'Taller Norte',
      deviceLabel: 'Android',
      firstSeenAt: now - 10 * dayMs,
      lastSeenAt: now - 1 * dayMs,
      totalSessions: 12,
      totalMinutes: 45,
      activeDays: ['2026-11-15', '2026-11-16', '2026-11-17'],
      proActive: true,
      planCode: 'M',
      planLabel: '30 Días',
      expiresAt: now + 20 * dayMs,
      lastKey: 'AP-M-123456',
      updatedAt: now - 1 * dayMs,
    },
    {
      deviceId: 'ALM-BBB2',
      cliente: 'Taller Sur',
      deviceLabel: 'iPhone',
      firstSeenAt: now - 5 * dayMs,
      lastSeenAt: now - 2 * dayMs,
      totalSessions: 4,
      totalMinutes: 15,
      activeDays: ['2026-11-16'],
      proActive: false,
      planCode: 'FREE',
      planLabel: 'Gratuito',
      expiresAt: null,
      lastKey: '',
      updatedAt: now - 2 * dayMs,
    },
    {
      deviceId: 'ALM-OLD3',
      cliente: 'Inactivo',
      deviceLabel: 'Desktop',
      firstSeenAt: now - 50 * dayMs,
      lastSeenAt: now - 40 * dayMs,
      totalSessions: 99,
      totalMinutes: 500,
      activeDays: ['2026-10-05'],
      proActive: true,
      planCode: 'Q',
      planLabel: '90 Días',
      expiresAt: now - 1 * dayMs, // ya expiró
      lastKey: 'AP-Q-OLD',
      updatedAt: now - 40 * dayMs,
    },
  ];
  const stats = computeUsageStats30d(sampleDevices, now);

  assert.equal(stats.totalDevices, 3);
  assert.equal(stats.activeUsers30d, 2);
  assert.equal(stats.proActiveDevices, 1);
  assert.equal(stats.avgMinutesPerUser30d, 30);
  assert.equal(stats.avgSessionsPerUser30d, 8);
  assert.equal(stats.avgActiveDaysPerUser30d, 2);

  const series = buildDailyUsageSeries30d(sampleDevices, now);
  assert.equal(series.length, 30);
  const nov16 = series.find((p) => p.date === '2026-11-16');
  assert.ok(nov16);
  assert.equal(nov16.activeUsers, 2);
  assert.equal(nov16.avgMinutes, 15);
});

test('9. Categoría Viniles, expansión de chapas/jaladeras/escuadras y consolidado con sobrantes < 6m', () => {
  const viniles = HERRAJES_INVENTARIO_CATALOGO.filter((h) => h.categoria === 'Viniles');
  assert.ok(viniles.length >= 8, 'Debe incluir varios modelos y tamaños de Viniles');
  assert.ok(viniles.some((v) => v.nombre.includes('#10')));
  assert.ok(viniles.some((v) => v.nombre.toLowerCase().includes('cola de rata')));

  const jaladerasChapas = HERRAJES_INVENTARIO_CATALOGO.filter(
    (h) => h.categoria === 'Jaladeras y Chapas'
  );
  assert.ok(jaladerasChapas.length >= 16, 'Debe incluir varios modelos y colores de chapas y jaladeras');
  assert.ok(jaladerasChapas.some((j) => (j.color || '').includes('Bronce')));
  assert.ok(jaladerasChapas.some((j) => (j.color || '').includes('Níquel')));

  const escuadras = HERRAJES_INVENTARIO_CATALOGO.filter(
    (h) => h.categoria === 'Tornillería y Escuadras' && h.nombre.toLowerCase().includes('escuadra')
  );
  assert.ok(escuadras.length >= 6, 'Debe incluir varios modelos de escuadras');

  const despiece = calcularDespiece({
    linea: '3',
    anchoCm: 120,
    altoCm: 100,
    color: 'natural',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['3'].toleranciasDefault,
  });

  const cons = consolidarMaterialesObra(
    [
      {
        id: 'p-sob',
        categoria: 'ventanas',
        linea: '3',
        area: 'Sala',
        etiqueta: 'V1',
        anchoCm: 120,
        altoCm: 100,
        color: 'natural',
        vidrio: 'claro6',
        hojas: 2,
        apertura: 'corrediza',
        sentidoPuerta: 'izq',
        puertaIntermedio: false,
        puertaEconomica: false,
        invertido: false,
        cantidad: 1,
        modoPrecio: 'm2',
        precioInput: 2850,
        cobrarMinM2: false,
        extraPct: 0,
        totalLinea: 3420,
        despiece,
      },
    ],
    {},
    {},
    [{ linea: '3', perfilId: 'cabezal', color: 'natural', largoM: 2.5, cantidad: 2 }]
  );

  const cab = cons.find((r) => r.perfilId === 'cabezal');
  assert.ok(cab);
  assert.equal(cab.metrosSobrantesDisponibles, 5);
});

test('10. Línea Panorámica y perfiles asociados eliminados por completo y respaldo para IDs legados', () => {
  assert.equal('panoramica' in LINEAS_CONFIG, false);
  assert.equal(
    HERRAJES_INVENTARIO_CATALOGO.some((h) => h.nombre.toLowerCase().includes('panorám') || h.id.includes('panoram')),
    false
  );
  assert.equal(normalizeLineaId('panoramica'), '3');
  assert.equal(normalizeLineaId('europea'), 'europea');
});

test('11. Modulación y Cortes: modelos, series, secciones agrupadas, mosquitero y envío a Hoja de Cotización', () => {
  assert.equal(MODULACION_MODELOS.filter((m) => m.categoria === 'ventanas').length, 6);
  assert.equal(MODULACION_MODELOS.filter((m) => m.categoria === 'puertas').length, 2);
  assert.equal(MODULACION_SERIES.length, 9);
  assert.equal(MODULACION_SUBLINEAS.length, 3);

  const sinMosq = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'economica-hermetica',
    anchoCm: 120,
    altoCm: 100,
  });
  // Contramarco (3) + Hoja Fija (3) + Hoja Móvil (3) = 9
  assert.equal(sinMosq.perfiles.length, 9);
  assert.equal(sinMosq.perfiles.filter((p) => p.seccion === 'contramarco').length, 3);
  assert.equal(sinMosq.perfiles.filter((p) => p.seccion === 'hoja-fija').length, 3);
  assert.equal(sinMosq.perfiles.filter((p) => p.seccion === 'hoja-movil').length, 3);
  assert.ok(sinMosq.vidrios.length >= 1, 'Debe calcular vidrios de la modulación');

  const contramarco = sinMosq.perfiles.find((p) => p.id === 'contramarco');
  assert.ok(contramarco);
  assert.equal(contramarco.medidaCm, 120);
  assert.equal(contramarco.cantidad, 1);

  const conMosq = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: true,
    serieId: 'serie-70',
    sublineaId: 'gran-vista-hermetica',
    anchoCm: 150,
    altoCm: 120,
  });
  assert.equal(conMosq.perfiles.length, 12);
  assert.equal(conMosq.perfiles.filter((p) => p.seccion === 'mosquitero').length, 3);
  assert.ok(conMosq.totalAluminioM > sinMosq.totalAluminioM);

  const partida = buildPartidaFromModulacion(conMosq);
  assert.equal(partida.area, 'Modulación y Cortes');
  assert.equal(partida.despiece.perfiles.length, 12);
  assert.ok(partida.despiece.vidrios.length >= 1);
  assert.ok(partida.totalLinea > 0);
});

test('12. Optimizador 1D de Tramos (6.10 m): prioriza sobrantes compatibles de taller y detecta sobrantes guardables', () => {
  const calc = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    conMosquitero: false,
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 140,
    altoCm: 110,
  });

  // 1 sobrante compatible de jamba (2.40 m) y 1 de cabezal (1.50 m) en Línea 3"
  const opt = optimizarTramos1D({
    perfiles: calc.perfiles,
    lineaCompatible: '3',
    sobrantesInventario: [
      {
        id: 'sob-1',
        marca: 'Alumer',
        linea: '3',
        perfilId: 'jamba',
        color: 'natural',
        largoM: 2.4,
        cantidad: 1,
        fecha: 'hoy',
      },
      {
        id: 'sob-2',
        marca: 'Cuprum',
        linea: '3',
        perfilId: 'cabezal',
        color: 'natural',
        largoM: 1.5,
        cantidad: 1,
        fecha: 'hoy',
      },
    ],
  });

  assert.ok(opt.grupos.length >= 4);
  assert.equal(opt.sobrantesInventarioUsados, 2, 'Debe priorizar los 2 sobrantes compatibles antes de pedir tramos 6.10 m');

  const grupoJamba = opt.grupos.find((g) => g.perfilId === 'jamba');
  assert.ok(grupoJamba);
  assert.equal(grupoJamba.sobrantesUsados, 1);
  assert.equal(grupoJamba.tramos610Requeridos, 0, 'Con sobrante de 2.40 m cubren las 2 jambas de ~106.8 cm sin abrir tramo nuevo');

  assert.ok(opt.sobrantesGeneradosGuardables.length >= 1, 'Tramos de 6.10 m deben reportar retazos reutilizables >= 15 cm');
});

test('13. Optimizador de Corte de Vidrio 2D: algoritmo guillotina, kerf 3 mm, rotación 90°, merma y alerta de faltantes', () => {
  const res = optimizarVidrio2D({
    piezas: [
      { id: 'v1', etiqueta: 'Sala', tipoNombre: 'Claro 6 mm', anchoCm: 140, altoCm: 100, cantidad: 1 },
      { id: 'v2', etiqueta: 'Comedor', tipoNombre: 'Claro 6 mm', anchoCm: 140, altoCm: 100, cantidad: 1 },
      { id: 'v3', etiqueta: 'Cocina', tipoNombre: 'Claro 6 mm', anchoCm: 120, altoCm: 90, cantidad: 2 },
    ],
    hojasInventario: [
      {
        id: 'hv-1',
        tipoNombre: 'Claro 6 mm',
        espesorMm: 6,
        anchoCm: 260,
        altoCm: 180,
        cantidad: 1,
        fecha: 'hoy',
      },
    ],
    grosorCorteMm: 3,
    permitirRotacion: true,
    hojaRespaldo: { tipoNombre: 'Claro 6 mm', anchoCm: 260, altoCm: 180 },
  });

  assert.equal(res.hojasInventarioUsadas, 1);
  assert.ok(res.hojasFaltantes >= 1, '1 sola hoja no alcanza para 4 vidrios grandes; debe alertar hoja(s) faltante(s)');
  assert.ok(res.resumenFaltanteTexto && res.resumenFaltanteTexto.includes('falta'));
  assert.ok(res.aprovechamientoPct > 0 && res.aprovechamientoPct <= 100);
  assert.equal(Math.round((res.aprovechamientoPct + res.mermaPct) * 10) / 10, 100);
  assert.ok(res.secuenciaGlobal.length >= 4, 'Debe emitir pasos de corte guillotina (Vertical X / Horizontal Y)');
  assert.equal(res.piezasNoCaben.length, 0);
});

import {
  esMaterialDireccional,
  getRellenoLabel,
  getRellenoPrecioM2,
  getRellenoPriceKey,
  PANEL_RELLENO_CATALOGO,
  RELLENO_CATEGORIAS_META,
} from './alumineroLogic';

test('14. Panel de Relleno 5 categorías, espesores, precios editables y sobrecosto en cotización', () => {
  assert.equal(RELLENO_CATEGORIAS_META.length, 5);
  assert.ok(PANEL_RELLENO_CATALOGO.some((r) => r.categoria === 'espejo' && r.id === 'esp-plata'));
  assert.ok(PANEL_RELLENO_CATALOGO.some((r) => r.categoria === 'plastico' && r.id === 'plas-gota'));
  assert.ok(PANEL_RELLENO_CATALOGO.some((r) => r.categoria === 'duela' && r.id === 'duela-doble'));

  const sel = { categoria: 'espejo' as const, materialId: 'esp-plata', espesorMm: 4 };
  assert.equal(getRellenoLabel(sel), 'Espejo Plata 4 mm');
  assert.equal(getRellenoPrecioM2(sel), 680);

  const customMap = { [getRellenoPriceKey('esp-plata', 4)]: 840 };
  assert.equal(getRellenoPrecioM2(sel, customMap), 840);

  const d = calcularDespiece({
    linea: '3',
    anchoCm: 100,
    altoCm: 100,
    color: 'natural',
    vidrio: 'claro6',
    relleno: { categoria: 'plastico', materialId: 'plas-gota', espesorMm: 3 },
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: true,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: { ...LINEAS_CONFIG['3'].toleranciasDefault },
  });
  assert.equal(d.vidrios[0].espesorLabel, 'Acrílico Gota de Agua / Llovizna 3 mm');
  assert.equal(d.vidrios[0].permitirRotacion, false);

  const cotCustom = calcularCotizacion({
    linea: '3',
    anchoCm: 100,
    altoCm: 100,
    color: 'natural',
    vidrio: 'claro6',
    relleno: sel,
    rellenoPrecioM2: 840,
    modoPrecio: 'm2',
    precioInput: 2850,
    cantidad: 1,
    cobrarMinM2: false,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: 40,
    precioListaTramo: 1450,
    despiece: d,
  });
  assert.equal(cotCustom.extraVidrioM2, 400);
  assert.equal(cotCustom.totalFinal, 3250);
});

test('15. Optimizador 1D: descuento de disco 3.5 mm por corte y umbral de sobrante útil 45 cm vs Merma', () => {
  const perfiles = [
    {
      id: 'cabezal-test',
      perfilId: 'cabezal' as const,
      codigo: 'AL-7836',
      nombre: 'Cabezal',
      rol: 'Cabezal superior',
      orientacion: 'horizontal' as const,
      seccion: 'contramarco' as const,
      formulaTexto: 'A',
      medidaCm: 290,
      medidaM: 2.9,
      cantidad: 2,
      cantidadLabel: 'x2',
      totalMetros: 5.8,
      angulo: '90°' as const,
    },
  ];
  const opt = optimizarTramos1D({ perfiles, lineaCompatible: '3' });
  const g = opt.grupos[0];
  assert.equal(g.barras.length, 1);
  // 2 cortes de 290 = 580 cm + 2 * 0.35 cm (disco) = 580.70 cm -> sobrante = 610 - 580.7 = 29.3 cm < 45 cm -> Merma
  assert.equal(g.barras[0].desperdicioDiscoCm, 0.7);
  assert.equal(g.barras[0].sobranteCm, 29.3);
  assert.equal(g.barras[0].esMerma, true);
  assert.equal(g.mermaTotalCm, 29.3);
  assert.equal(opt.sobrantesGeneradosGuardables.length, 0);

  // Con cortes más cortos que dejan >= 45 cm, debe guardarse como sobrante útil
  const optUtil = optimizarTramos1D({
    perfiles: [{ ...perfiles[0], medidaCm: 250, medidaM: 2.5, totalMetros: 5.0 }],
    lineaCompatible: '3',
  });
  assert.equal(optUtil.grupos[0].barras[0].esMerma, false);
  assert.equal(optUtil.sobrantesGeneradosGuardables.length, 1);
  assert.ok(optUtil.sobrantesGeneradosGuardables[0].largoCm >= 45);
});

test('16. Optimizador 2D: igualdad estricta material+espesor y bloqueo automático de giro 90° en plásticos direccionales', () => {
  const res = optimizarVidrio2D({
    piezas: [
      { id: 'c4', etiqueta: 'Ventana', tipoNombre: 'Claro 4 mm', anchoCm: 80, altoCm: 60, cantidad: 1 },
      { id: 'pl', etiqueta: 'Cancel Baño', tipoNombre: 'Acrílico Gota de Agua / Llovizna 3 mm', anchoCm: 60, altoCm: 150, cantidad: 1 },
    ],
    hojasInventario: [
      {
        id: 'hv-c6',
        categoria: 'vidrio',
        tipoNombre: 'Claro 6 mm',
        espesorMm: 6,
        anchoCm: 260,
        altoCm: 180,
        cantidad: 1,
        fecha: 'hoy',
      },
      {
        id: 'hv-pl',
        categoria: 'plastico',
        tipoNombre: 'Acrílico Gota de Agua / Llovizna 3 mm',
        espesorMm: 3,
        anchoCm: 183,
        altoCm: 122,
        cantidad: 1,
        fecha: 'hoy',
      },
    ],
    grosorCorteMm: 3,
    permitirRotacion: true,
    hojaRespaldo: { tipoNombre: 'Claro 4 mm', anchoCm: 183, altoCm: 122 },
  });

  // Claro 4 mm no debe usar hoja Claro 6 mm; debe pedir hoja faltante de Claro 4 mm
  const panelC4 = res.paneles.find((p) => p.tipoNombre === 'Claro 4 mm');
  assert.ok(panelC4);
  assert.equal(panelC4.origen, 'faltante');
  assert.equal(res.hojasFaltantes, 1);
  assert.ok(res.resumenFaltanteTexto && res.resumenFaltanteTexto.includes('Claro 4 mm'));

  // Plástico direccional 60×150 no cabe verticalmente en 183×122 sin rotar porque alto 150 > 122
  assert.equal(esMaterialDireccional('Acrílico Gota de Agua / Llovizna 3 mm'), true);
  assert.equal(res.piezasNoCaben.length, 1);
  assert.equal(res.piezasNoCaben[0].etiqueta, 'Cancel Baño');
});

test('17. Contrato: folio CONT-YYYY-NNN, 4 cláusulas base y ubicación del taller', () => {
  assert.equal(formatContratoFolio(1, 2026), 'CONT-2026-001');
  assert.equal(formatContratoFolio(14, 2026), 'CONT-2026-014');
  assert.ok('ubicacion' in DEFAULT_TALLER);
  assert.ok(DEFAULT_CONTRATO_CLAUSES.anticipo.includes('compra de material a medida'));
  assert.ok(DEFAULT_CONTRATO_CLAUSES.entrega.includes('pago del anticipo'));
  assert.ok(DEFAULT_CONTRATO_CLAUSES.condicionesVano.includes('vanos terminados'));
  assert.ok(DEFAULT_CONTRATO_CLAUSES.garantia.includes('rotura de cristales'));
  assert.equal(DEFAULT_CONTRATO_CLIENTE.clausulaCondicionesVano, DEFAULT_CONTRATO_CLAUSES.condicionesVano);
});

test('18. Contador en retroceso en tiempo real y elegibilidad de respaldo en nube (90 días y 1 año)', () => {
  const now = 1_750_000_000_000;
  const twoDays18h45m = ((2 * 24 + 18) * 60 + 45) * 60 * 1000;

  const activeCountdown = formatCountdownTimer(now + twoDays18h45m, now);
  assert.equal(activeCountdown.expired, false);
  assert.equal(activeCountdown.label, '⏳ 2d 18h 45m');

  const shortCountdown = formatCountdownTimer(now + 45_000, now);
  assert.equal(shortCountdown.expired, false);
  assert.equal(shortCountdown.label, '⏳ 0m 45s');

  const expiredCountdown = formatCountdownTimer(now - 1000, now);
  assert.equal(expiredCountdown.expired, true);
  assert.equal(expiredCountdown.label, 'Expirado');

  const lifetimeCountdown = formatCountdownTimer(null, now);
  assert.equal(lifetimeCountdown.expired, false);
  assert.equal(lifetimeCountdown.label, '⏳ Vitalicia');

  // Prueba de 3 días / Gratis / 30 días NO elegibles; 90 días y 1 año SÍ elegibles
  assert.equal(isEligibleForCloudBackup(null, false, now), false);
  assert.equal(isEligibleForCloudBackup(null, true, now), false);
  assert.equal(
    isEligibleForCloudBackup(
      { active: true, planCode: 'G', planLabel: 'Promoción 3 Días (Regalo)', expiresAt: now + 86_400_000 },
      true,
      now
    ),
    false
  );
  assert.equal(
    isEligibleForCloudBackup(
      { active: true, planCode: 'M', planLabel: '30 Días ($329 MXN)', expiresAt: now + 30 * 86_400_000 },
      false,
      now
    ),
    false
  );
  assert.equal(
    isEligibleForCloudBackup(
      { active: true, planCode: 'Q', planLabel: '90 Días ($799 MXN)', expiresAt: now + 90 * 86_400_000 },
      false,
      now
    ),
    true
  );
  assert.equal(
    isEligibleForCloudBackup(
      { active: true, planCode: 'A', planLabel: '1 Año / 365 Días ($1,499 MXN)', expiresAt: now + 365 * 86_400_000 },
      false,
      now
    ),
    true
  );
  // Expirado no es elegible
  assert.equal(
    isEligibleForCloudBackup(
      { active: true, planCode: 'Q', planLabel: '90 Días ($799 MXN)', expiresAt: now - 1000 },
      false,
      now
    ),
    false
  );
});

test('19. Normalización de ID de equipo, formato automático con guiones en clave y conteo exacto de PRO activos', () => {
  // normalizeDeviceIdInput
  assert.equal(normalizeDeviceIdInput('9x2k'), 'ALM-9X2K');
  assert.equal(normalizeDeviceIdInput('alm9x2k'), 'ALM-9X2K');
  assert.equal(normalizeDeviceIdInput('  alm-9x2k  '), 'ALM-9X2K');
  assert.equal(normalizeDeviceIdInput('', 'ALM-FALL'), 'ALM-FALL');

  // formatActivationKeyInput: inserción automática de guiones y borrado fluido
  assert.equal(formatActivationKeyInput('ap'), 'AP-');
  assert.equal(formatActivationKeyInput('apm', 'AP-'), 'AP-M-');
  assert.equal(formatActivationKeyInput('apm123abc', 'AP-M-123AB'), 'AP-M-123ABC');
  assert.equal(formatActivationKeyInput('AP-M', 'AP-M-'), 'AP-M');
  assert.equal(formatActivationKeyInput('AP', 'AP-'), 'AP');
  assert.equal(formatActivationKeyInput('ap-d18-ab12cd'), 'AP-D18-AB12CD');
  assert.equal(formatActivationKeyInput('apd18ab12cd'), 'AP-D18-AB12CD');

  // computeUsageStats30d excluye revocados y FREE incluso si tuvieran proActive residual
  const now = 1_760_000_000_000;
  const stats = computeUsageStats30d(
    [
      {
        deviceId: 'ALM-PRO1',
        cliente: 'Activo',
        deviceLabel: 'Android',
        firstSeenAt: now - 1000,
        lastSeenAt: now,
        totalSessions: 2,
        totalMinutes: 10,
        activeDays: ['2026-11-18'],
        proActive: true,
        planCode: 'M',
        planLabel: '30 Días',
        expiresAt: now + 86_400_000,
        lastKey: 'AP-M-AAAAAA',
        updatedAt: now,
      },
      {
        deviceId: 'ALM-REV1',
        cliente: 'Revocado',
        deviceLabel: 'Android',
        firstSeenAt: now - 1000,
        lastSeenAt: now,
        totalSessions: 2,
        totalMinutes: 10,
        activeDays: ['2026-11-18'],
        proActive: true,
        revoked: true,
        planCode: 'REVOKED',
        planLabel: 'Revocada',
        expiresAt: now + 86_400_000,
        lastKey: 'AP-G-BBBBBB',
        updatedAt: now,
      },
      {
        deviceId: 'ALM-FREE1',
        cliente: 'Gratis',
        deviceLabel: 'iPhone',
        firstSeenAt: now - 1000,
        lastSeenAt: now,
        totalSessions: 1,
        totalMinutes: 5,
        activeDays: ['2026-11-18'],
        proActive: true, // dato residual inconsistente
        planCode: 'FREE',
        planLabel: 'Versión Gratuita',
        expiresAt: null,
        lastKey: '',
        updatedAt: now,
      },
      {
        deviceId: 'ALM-BLK1',
        cliente: 'Bloqueado',
        deviceLabel: 'Android',
        firstSeenAt: now - 1000,
        lastSeenAt: now,
        totalSessions: 1,
        totalMinutes: 5,
        activeDays: ['2026-11-18'],
        proActive: true, // dato residual inconsistente
        blocked: true,
        planCode: 'BLOCKED',
        planLabel: 'Bloqueado',
        expiresAt: now + 86_400_000,
        lastKey: '',
        updatedAt: now,
      },
    ],
    now
  );
  assert.equal(stats.totalDevices, 4);
  assert.equal(stats.proActiveDevices, 1);
});

test('20. Inicio en Versión Gratuita y detección de pruebas automáticas sin clave ni asignación Admin', async () => {
  const { isUnassignedAutoTrialDevice } = await import('./alumineroLogic.ts');

  // Dispositivo que obtuvo prueba automática antigua sin clave ni asignación del Admin
  assert.equal(
    isUnassignedAutoTrialDevice({
      lastKey: '',
      adminAssigned: false,
      trialActive: true,
      planCode: 'G',
      proActive: true,
    }),
    true
  );

  // Dispositivo nuevo en Versión Gratuita no es prueba automática
  assert.equal(
    isUnassignedAutoTrialDevice({
      lastKey: '',
      adminAssigned: false,
      trialActive: false,
      planCode: 'FREE',
      proActive: false,
    }),
    false
  );

  // Dispositivo con clave válida generada por Admin (ej. 3 días) SÍ está autorizado
  assert.equal(
    isUnassignedAutoTrialDevice({
      lastKey: 'AP-G-123456',
      adminAssigned: false,
      trialActive: true,
      planCode: 'G',
      proActive: true,
    }),
    false
  );

  // Dispositivo activado directamente desde el Panel Admin SÍ está autorizado
  assert.equal(
    isUnassignedAutoTrialDevice({
      lastKey: '',
      adminAssigned: true,
      trialActive: true,
      planCode: 'G',
      proActive: true,
    }),
    false
  );
});

test('21. Teléfono de cliente con guiones automáticos, borrado fluido y encabezado combinado', async () => {
  const {
    formatClientPhoneInput,
    formatCombinedClientLabel,
    formatClientHeaderDisplay,
  } = await import('./alumineroLogic.ts');

  // Auto-guiones progresivos XXX-XXX-XXXX
  assert.equal(formatClientPhoneInput('555'), '555');
  assert.equal(formatClientPhoneInput('5551'), '555-1');
  assert.equal(formatClientPhoneInput('555123'), '555-123');
  assert.equal(formatClientPhoneInput('5551234567'), '555-123-4567');
  assert.equal(formatClientPhoneInput('555-123-456799'), '555-123-4567');

  // Borrado fluido cuando el cursor retrocede justo sobre un guion
  assert.equal(formatClientPhoneInput('555-123', '555-123-'), '555-12');
  assert.equal(formatClientPhoneInput('555', '555-'), '55');

  // Nombre y teléfono combinados para tarjetas del historial
  assert.equal(formatCombinedClientLabel('  Juan Pérez  ', '5551234567'), 'Juan Pérez · 555-123-4567');
  assert.equal(formatClientHeaderDisplay('Juan Pérez · 5551234567'), 'Juan Pérez · 555-123-4567');
  assert.equal(formatClientHeaderDisplay('Juan Pérez 5551234567'), 'Juan Pérez · 555-123-4567');
  assert.equal(formatClientHeaderDisplay(''), 'Cliente sin nombre');
});

test('22. Obras Aprobadas: cálculo de metros comprometidos, metros libres del tramo de 6 m y resumen total', async () => {
  const { calcularMetrosObraAprobada, resumirObrasAprobadas } = await import('./alumineroLogic.ts');

  const medioTramo = calcularMetrosObraAprobada(0.5);
  assert.equal(medioTramo.metrosComprometidos, 3);
  assert.equal(medioTramo.metrosLibres, 3);
  assert.equal(medioTramo.tramosAsignados, 1);
  assert.equal(medioTramo.resumenTexto, '3.00 m comprometidos · 3.00 m libres del tramo de 6 m');

  const unTramo = calcularMetrosObraAprobada(1);
  assert.equal(unTramo.metrosComprometidos, 6);
  assert.equal(unTramo.metrosLibres, 0);
  assert.equal(unTramo.tramosAsignados, 1);
  assert.equal(unTramo.resumenTexto, '6.00 m comprometidos · 0.00 m libres');

  const unoYMedio = calcularMetrosObraAprobada(1.5);
  assert.equal(unoYMedio.metrosComprometidos, 9);
  assert.equal(unoYMedio.metrosLibres, 3);
  assert.equal(unoYMedio.tramosAsignados, 2);

  const resumen = resumirObrasAprobadas([{ tramos: 0.5 }, { tramos: 1 }, { tramos: 1.5 }]);
  assert.equal(resumen.totalApartados, 3);
  assert.equal(resumen.totalTramos, 3);
  assert.equal(resumen.totalMetrosComprometidos, 18);
  assert.equal(resumen.totalMetrosLibres, 6);
});

test('23. Bodega Tramos completos (6.10 m): conserva Color (Blanco/Negro/Madera) y Marca sin agrupar como Natural', async () => {
  const {
    makeInventarioKey,
    parseInventarioKey,
    getInventarioTramosPorPerfilColor,
    descontarInventarioPorPerfilColor,
  } = await import('./alumineroLogic.ts');

  const kBlancoAlumer = makeInventarioKey('3', 'cabezal', 'blanco', 'Alumer');
  const kNegroCuprum = makeInventarioKey('3', 'cabezal', 'negro', 'Cuprum');
  const kMaderaAlumer = makeInventarioKey('3', 'cabezal', 'madera', 'Alumer');
  const kNegroAlumer = makeInventarioKey('3', 'cabezal', 'negro', 'Alumer');

  assert.equal(kBlancoAlumer, '3__cabezal__blanco__Alumer');
  assert.equal(kNegroCuprum, '3__cabezal__negro__Cuprum');
  assert.equal(kMaderaAlumer, '3__cabezal__madera__Alumer');

  assert.deepEqual(parseInventarioKey(kBlancoAlumer), {
    linea: '3',
    perfilId: 'cabezal',
    color: 'blanco',
    marca: 'Alumer',
  });
  assert.deepEqual(parseInventarioKey(kNegroCuprum), {
    linea: '3',
    perfilId: 'cabezal',
    color: 'negro',
    marca: 'Cuprum',
  });
  assert.deepEqual(parseInventarioKey('3__jamba__madera'), {
    linea: '3',
    perfilId: 'jamba',
    color: 'madera',
    marca: '',
  });

  const inv: Record<string, number> = {
    [kBlancoAlumer]: 2,
    [kNegroCuprum]: 3,
    [kNegroAlumer]: 1,
    [kMaderaAlumer]: 4,
  };

  // Natural debe ser 0 (no debe colapsar otros colores hacia Natural)
  assert.equal(getInventarioTramosPorPerfilColor(inv, '3', 'cabezal', 'natural'), 0);
  assert.equal(getInventarioTramosPorPerfilColor(inv, '3', 'cabezal', 'blanco'), 2);
  assert.equal(getInventarioTramosPorPerfilColor(inv, '3', 'cabezal', 'negro'), 4);
  assert.equal(getInventarioTramosPorPerfilColor(inv, '3', 'cabezal', 'madera'), 4);

  // Descuento solo afecta el color solicitado
  const despues = descontarInventarioPorPerfilColor(inv, '3', 'cabezal', 'negro', 2);
  assert.equal(getInventarioTramosPorPerfilColor(despues, '3', 'cabezal', 'negro'), 2);
  assert.equal(getInventarioTramosPorPerfilColor(despues, '3', 'cabezal', 'blanco'), 2);
  assert.equal(getInventarioTramosPorPerfilColor(despues, '3', 'cabezal', 'madera'), 4);
});

test('24. Confirmación obligatoria de correo para activar PIN de 90 días y 1 año', async () => {
  const {
    keyRequiresCloudEmailConfirmation,
    isShortPlanKeyPrefix,
    validateCloudBackupEmailPair,
  } = await import('./alumineroLogic.ts');

  // Claves de 90 días (Q), 1 año (A) y >= 90 días personalizados (D90/D365) requieren correo confirmado
  assert.equal(keyRequiresCloudEmailConfirmation('AP-Q-1A2B3C'), true);
  assert.equal(keyRequiresCloudEmailConfirmation('AP-A-9Z8Y7X'), true);
  assert.equal(keyRequiresCloudEmailConfirmation('AP-D90-123456'), true);
  assert.equal(keyRequiresCloudEmailConfirmation('AP-D365-123456'), true);

  // Claves cortas (3 días G, 30 días M, D15) no son obligatorias
  assert.equal(keyRequiresCloudEmailConfirmation('AP-G-123456'), false);
  assert.equal(keyRequiresCloudEmailConfirmation('AP-M-123456'), false);
  assert.equal(isShortPlanKeyPrefix('AP-M-123456'), true);
  assert.equal(isShortPlanKeyPrefix('AP-G-123456'), true);
  assert.equal(isShortPlanKeyPrefix('AP-Q-123456'), false);

  // Validación de formato y coincidencia exacta
  assert.equal(validateCloudBackupEmailPair('', '').status, 'empty');
  assert.equal(validateCloudBackupEmailPair('correo-malo', 'correo-malo').status, 'invalid_format');
  assert.equal(validateCloudBackupEmailPair('taller@ejemplo.com', '').status, 'pending_confirm');

  const mismatch = validateCloudBackupEmailPair('taller@ejemplo.com', 'otro@ejemplo.com');
  assert.equal(mismatch.status, 'mismatch');
  assert.equal(mismatch.message, 'Los correos no coinciden');

  const ok = validateCloudBackupEmailPair('  Taller@Ejemplo.COM ', 'taller@ejemplo.com');
  assert.equal(ok.status, 'confirmed');
  assert.equal(ok.normalizedEmail, 'taller@ejemplo.com');
  assert.equal(ok.message, 'Correo confirmado');
});

test('25. Invitación estilo Spotify: URL con ?ref y &promo, parser y mensaje de WhatsApp de 3 días', async () => {
  const {
    buildReferralInviteUrl,
    parseReferralFromSearch,
    buildColleaguePromoWhatsappMessage,
    buildColleaguePromoWhatsappUrl,
  } = await import('./alumineroLogic.ts');

  const url = buildReferralInviteUrl('Taller Olmos', 17);
  assert.equal(url, 'https://alumineropro.pages.dev/?ref=Taller+Olmos&promo=17');

  const parsed = parseReferralFromSearch('?ref=Taller%20Olmos&promo=17');
  assert.deepEqual(parsed, { refName: 'Taller Olmos', promoNumber: 17 });
  assert.equal(parseReferralFromSearch(''), null);
  assert.equal(parseReferralFromSearch('?promo=5'), null);

  const msg = buildColleaguePromoWhatsappMessage('Taller Olmos', 'ALM-9X2K', 17);
  assert.equal(
    msg,
    'Hola, me llegó este mensaje de un colega (Taller Olmos) para probar Aluminero Pro. Mi ID de equipo es: ALM-9X2K (Promoción enviada #17). ¿Me compartes mi código de 3 días gratis?'
  );

  const wa10 = buildColleaguePromoWhatsappUrl('5512345678', 'Taller Olmos', 'ALM-9X2K', 17);
  assert.ok(wa10.startsWith('https://wa.me/525512345678?text='));
  assert.ok(decodeURIComponent(wa10).includes('Promoción enviada #17'));

  const waEmpty = buildColleaguePromoWhatsappUrl('', 'Taller Olmos', 'ALM-9X2K', 17);
  assert.ok(waEmpty.startsWith('https://wa.me/?text='));
});

test('26. Levantamiento Rápido: sobrescribe aluminero_hoja_v1.proyecto y propaga área sin conservar modo edición', async () => {
  const {
    LEV_KEYS,
    overwriteHojaProyectoInStorage,
    buildBridgePayloadFromPieza,
    cmFromUnit,
  } = await import('./levantamientoLogic.ts');

  const store = new Map<string, string>();
  store.set(
    LEV_KEYS.hoja,
    JSON.stringify({
      proyecto: 'Cliente Anterior / Default',
      partidas: [{ id: 'p-1', area: 'Patio', totalLinea: 1500 }],
      descuentoPct: 10,
      incluirIva: true,
    })
  );

  const mockStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  assert.equal(overwriteHojaProyectoInStorage('  Carlos Mendoza  ', mockStorage), true);
  const updatedHoja = JSON.parse(store.get(LEV_KEYS.hoja)!);
  assert.equal(updatedHoja.proyecto, 'Carlos Mendoza');
  assert.equal(updatedHoja.partidas.length, 1);
  assert.equal(updatedHoja.descuentoPct, 10);
  assert.equal(updatedHoja.incluirIva, true);

  assert.equal(cmFromUnit('1.5', 'm'), 150);

  const p1 = buildBridgePayloadFromPieza(
    {
      id: 'lv-1',
      tipo: 'Ventana Corrediza',
      area: 'Sala',
      anchoCm: 150,
      altoCm: 100,
      cant: 1,
      notas: '',
      foto: '',
    },
    'Carlos Mendoza',
    'cotizacion'
  );
  assert.equal(p1.unsupportedInModulacion, false);
  assert.equal(p1.payload?.cliente, 'Carlos Mendoza');
  assert.equal(p1.payload?.area, 'Sala');
  assert.equal(p1.payload?.etiqueta, '');

  const p2 = buildBridgePayloadFromPieza(
    {
      id: 'lv-2',
      tipo: 'Ventana Fija',
      area: 'Cocina',
      anchoCm: 120,
      altoCm: 80,
      cant: 2,
      notas: '',
      foto: '',
    },
    'Carlos Mendoza',
    'cotizacion'
  );
  assert.equal(p2.payload?.area, 'Cocina');
  assert.equal(p2.payload?.apertura, 'fija');

  const pUnsupported = buildBridgePayloadFromPieza(
    {
      id: 'lv-3',
      tipo: 'Cancel / Otro',
      area: 'Baño',
      anchoCm: 140,
      altoCm: 190,
      cant: 1,
      notas: '',
      foto: '',
    },
    'Carlos Mendoza',
    'modulacion'
  );
  assert.equal(pUnsupported.unsupportedInModulacion, true);
  assert.equal(pUnsupported.payload, null);
});

test('34. sanitizeWhatsappNumber y validateWhatsappNumber exigen exactamente 10 dígitos obligatorios y rechazan formatos inválidos', () => {
  // Formatos válidos con o sin separadores -> normalizados a exactamente 10 dígitos
  assert.equal(sanitizeWhatsappNumber('5512345678'), '5512345678');
  assert.equal(sanitizeWhatsappNumber('55 1234 5678'), '5512345678');
  assert.equal(sanitizeWhatsappNumber('555-123-4567'), '5551234567');
  assert.equal(sanitizeWhatsappNumber('(555) 123-4567'), '5551234567');
  assert.equal(sanitizeWhatsappNumber('  55.1234.5678  '), '5512345678');
  assert.equal(formatWhatsappUrlDigits('55-1234-5678'), '525512345678');

  // Formatos inválidos -> sanitizeWhatsappNumber devuelve '' y validateWhatsappNumber entrega error descriptivo
  for (const invalidInput of [
    '',
    '   ',
    '12345',
    '551234567',
    '12345678901',
    '5215512345678',
    '+52 55 1234 5678',
    '55abc12345',
    '5512345678a',
  ]) {
    assert.equal(sanitizeWhatsappNumber(invalidInput), '');
    const res = validateWhatsappNumber(invalidInput);
    assert.equal(res.valid, false);
    assert.equal(res.digits, '');
    assert.ok(res.error && res.error.length > 10);
  }

  // Simular localStorage para validar que no se guarda ni sobreescribe con formatos inválidos
  const store = new Map<string, string>();
  const prevLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };

  try {
    const okSave = saveSugerenciasWhatsappValidated('(55) 1234-5678');
    assert.equal(okSave.ok, true);
    assert.equal(okSave.digits, '5512345678');
    assert.equal(loadSugerenciasWhatsapp(), '5512345678');

    // Intento inválido no debe sobreescribir ni borrar el número válido almacenado
    const badSaveShort = saveSugerenciasWhatsappValidated('12345');
    assert.equal(badSaveShort.ok, false);
    assert.match(badSaveShort.error || '', /10 dígitos/);
    assert.equal(loadSugerenciasWhatsapp(), '5512345678');

    const badSaveLada = saveSugerenciasWhatsapp('5215512345678');
    assert.equal(badSaveLada, '5512345678');
    assert.equal(loadSugerenciasWhatsapp(), '5512345678');

    // Limpieza explícita con cadena vacía sí limpia
    assert.equal(saveSugerenciasWhatsapp(''), '');
    assert.equal(loadSugerenciasWhatsapp(), '');
  } finally {
    if (prevLocalStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = prevLocalStorage;
    }
  }
});

test('35. validatePiezaDimensiones exige ancho y alto mayores a 0 cm y hasta 1,200 cm', () => {
  // Valores válidos físicamente posibles (> 0 y <= 1200)
  assert.equal(validatePiezaDimensiones(120, 100).valid, true);
  assert.equal(validatePiezaDimensiones(0.5, 599.5).valid, true);
  assert.equal(validatePiezaDimensiones(850, 240).valid, true);
  assert.equal(validatePiezaDimensiones(1200, 1200).valid, true);
  assert.equal(validatePiezaDimensiones(20, 210).valid, true);

  // Valores <= 0 son sospechosos
  for (const [w, h] of [
    [0, 100],
    [120, 0],
    [-10, 100],
    [120, -5],
    [0, 0],
  ]) {
    const res = validatePiezaDimensiones(w, h);
    assert.equal(res.valid, false);
    assert.match(res.error || '', /mayores a 0 cm/);
  }

  // Valores > 1200 son sospechosos
  for (const [w, h] of [
    [1200.5, 100],
    [120, 1201],
    [1500, 100],
    [120, 1800],
  ]) {
    const res = validatePiezaDimensiones(w, h);
    assert.equal(res.valid, false);
    assert.match(res.error || '', /1,200 cm/);
  }

  // Valores no finitos
  assert.equal(validatePiezaDimensiones(Number.NaN, 100).valid, false);
  assert.equal(validatePiezaDimensiones(120, Number.POSITIVE_INFINITY).valid, false);
});

test('36. Recordatorios Push de cotizaciones pendientes: creación, vencimiento, cooldown, posponer y estados', () => {
  const baseNow = 1_700_000_000_000;

  // Rechaza proyecto vacío o teléfono inválido
  const emptyProj = createCotizacionReminder({
    proyecto: '   ',
    total: 5000,
    partidasCount: 2,
    dueAt: baseNow + 60_000,
    now: baseNow,
  });
  assert.equal(emptyProj.ok, false);

  const badPhone = createCotizacionReminder({
    proyecto: 'Casa López',
    total: 5000,
    partidasCount: 2,
    telefonoCliente: '12345',
    dueAt: baseNow + 60_000,
    now: baseNow,
  });
  assert.equal(badPhone.ok, false);

  // Crea recordatorio válido normalizando teléfono a 10 dígitos
  const r1Res = createCotizacionReminder({
    id: 'rem-due',
    proyecto: 'Casa Sr. Ramírez',
    total: 12500.5,
    partidasCount: 3,
    telefonoCliente: '(55) 1234-5678',
    nota: 'Confirmar anticipo 50%',
    dueAt: baseNow - 5 * 60_000,
    now: baseNow - 60 * 60_000,
  });
  assert.equal(r1Res.ok, true);
  if (!r1Res.ok) return;
  assert.equal(r1Res.reminder.telefonoCliente, '5512345678');
  assert.equal(r1Res.reminder.status, 'pendiente');

  const due24h = computeReminderDueAt('24h', baseNow);
  assert.equal(due24h, baseNow + 24 * 60 * 60 * 1000);
  const r2Res = createCotizacionReminder({
    id: 'rem-future',
    proyecto: 'Residencia Lomas',
    total: 24000,
    partidasCount: 5,
    dueAt: due24h,
    now: baseNow,
  });
  assert.equal(r2Res.ok, true);
  if (!r2Res.ok) return;

  // Solo el vencido pendiente debe aparecer en getDueCotizacionReminders
  const dueList = getDueCotizacionReminders([r1Res.reminder, r2Res.reminder], baseNow);
  assert.equal(dueList.length, 1);
  assert.equal(dueList[0].id, 'rem-due');

  // Después de notificar, respeta cooldown
  const notified = markReminderNotified(r1Res.reminder, baseNow);
  assert.equal(getDueCotizacionReminders([notified, r2Res.reminder], baseNow + 60_000).length, 0);
  // Al vencer el cooldown (4 h), vuelve a considerarse pendiente por notificar
  assert.equal(
    getDueCotizacionReminders([notified, r2Res.reminder], baseNow + 4 * 60 * 60 * 1000 + 1).length,
    1
  );

  // Posponer 1 día mueve dueAt al futuro y reinicia lastNotifiedAt
  const snoozed = snoozeCotizacionReminder(notified, undefined, baseNow);
  assert.equal(snoozed.snoozeCount, 1);
  assert.equal(snoozed.lastNotifiedAt, null);
  assert.ok(snoozed.dueAt >= baseNow + 24 * 60 * 60 * 1000);
  assert.equal(getDueCotizacionReminders([snoozed], baseNow + 1000).length, 0);

  // Cambio de estado a aprobada lo mueve a completed
  const approved = updateCotizacionReminderStatus(snoozed, 'aprobada');
  const part = partitionCotizacionReminders([approved, r2Res.reminder], baseNow);
  assert.equal(part.due.length, 0);
  assert.equal(part.upcoming.length, 1);
  assert.equal(part.completed.length, 1);
  assert.equal(part.completed[0].status, 'aprobada');

  const relOverdue = formatReminderRelativeTime(baseNow - 15 * 60_000, baseNow);
  assert.equal(relOverdue.isOverdue, true);
  assert.match(relOverdue.label, /Vencido hace 15 min/);
});

test('37. Payloads de Service Worker Push, parser SW y persistencia de recordatorios en localStorage', () => {
  const created = createCotizacionReminder({
    id: 'rem-sw-1',
    proyecto: 'Local Comercial Centro',
    total: 8900,
    partidasCount: 2,
    nota: 'Cotización con IVA',
    dueAt: 1_700_000_000_000,
    now: 1_699_990_000_000,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const swPayload = buildQuoteReminderNotificationPayload(created.reminder);
  assert.equal(swPayload.title, 'Seguimiento pendiente: Local Comercial Centro');
  assert.match(swPayload.body, /8,900\.00/);
  assert.match(swPayload.body, /2 partidas/);
  assert.equal(swPayload.tag, 'aluminero-quote-rem-sw-1');
  assert.equal(swPayload.data.reminderId, 'rem-sw-1');
  assert.equal(swPayload.actions.length, 2);
  assert.equal(swPayload.actions[0].action, 'open-quote');
  assert.equal(swPayload.actions[1].action, 'snooze-1d');

  // Parser SW tolera JSON serializado, texto plano o estructura vacía
  const parsedJson = parseSwPushPayload(JSON.stringify(swPayload));
  assert.equal(parsedJson.title, swPayload.title);
  assert.equal(parsedJson.data.reminderId, 'rem-sw-1');

  const parsedText = parseSwPushPayload('Revisar cotización de Sr. Pérez');
  assert.equal(parsedText.body, 'Revisar cotización de Sr. Pérez');
  assert.equal(parsedText.data.type, 'quote-followup');

  // Persistencia simulada en localStorage
  const store = new Map<string, string>();
  const prevLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  try {
    saveCotizacionReminders([created.reminder]);
    const loaded = loadCotizacionReminders();
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].id, 'rem-sw-1');
    assert.equal(loaded[0].proyecto, 'Local Comercial Centro');
  } finally {
    if (prevLocalStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = prevLocalStorage;
    }
  }
});

test('38. Personalización de encabezado PDF: temas, logo, contacto, eslogan y modos cotización/técnico/contrato', () => {
  const defaultSpec = buildPdfHeaderSpec(DEFAULT_TALLER, 'cotizacion', { dateLabel: '21/11/2026' });
  assert.equal(defaultSpec.theme.id, 'navy');
  assert.equal(defaultSpec.showLogo, false);
  assert.equal(defaultSpec.headline, 'COTIZACIÓN DE ALUMINIO Y VIDRIO');
  assert.equal(defaultSpec.contactParts.length, 0);
  assert.equal(defaultSpec.headerHeightMm, 30);

  const customTaller = {
    ...DEFAULT_TALLER,
    nombre: 'Aluminios del Valle',
    tel: '55 8899 1122',
    ubicacion: 'Av. Reforma 120, Puebla',
    logoDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    pdfHeader: {
      mostrarLogo: true,
      mostrarContacto: true,
      eslogan: 'Cancelería Residencial y Vidrio Templado',
      email: 'ventas@aluminiosdelvalle.mx',
      sitioWeb: '@aluminiosdelvalle',
      rfc: 'alva900101abc',
      colorTema: 'emerald' as const,
      tituloCotizacion: 'Presupuesto Formal',
    },
  };

  const quoteSpec = buildPdfHeaderSpec(customTaller, 'cotizacion', { dateLabel: '21/11/2026' });
  assert.equal(quoteSpec.theme.id, 'emerald');
  assert.deepEqual(quoteSpec.theme.bgRgb, PDF_HEADER_THEMES.emerald.bgRgb);
  assert.equal(quoteSpec.showLogo, true);
  assert.equal(quoteSpec.headline, 'Aluminios del Valle');
  assert.equal(quoteSpec.documentLabel, 'PRESUPUESTO FORMAL');
  assert.equal(quoteSpec.eslogan, 'Cancelería Residencial y Vidrio Templado');
  assert.deepEqual(quoteSpec.contactParts, [
    'Tel: 55 8899 1122',
    'ventas@aluminiosdelvalle.mx',
    'Av. Reforma 120, Puebla',
    '@aluminiosdelvalle',
    'RFC: ALVA900101ABC',
  ]);
  assert.equal(quoteSpec.headerHeightMm, 37);
  assert.equal(quoteSpec.bodyStartY, 46);

  const techSpec = buildPdfHeaderSpec(customTaller, 'tecnico', { dateLabel: '21/11/2026' });
  assert.equal(techSpec.headline, 'Aluminios del Valle');
  assert.equal(techSpec.documentLabel, 'ORDEN TÉCNICA DE CORTE');

  const contractSpec = buildPdfHeaderSpec(customTaller, 'contrato', { dateLabel: '21/11/2026' });
  assert.equal(contractSpec.headline, 'CONTRATO DE PRESTACIÓN DE SERVICIOS');
  assert.equal(contractSpec.workshopName, 'Aluminios del Valle');
  assert.equal(contractSpec.headerHeightMm, 38);

  // Al ocultar logo y contacto en toggles, el logo/contacto dejan de mostrarse sin borrar los datos
  const hiddenSpec = buildPdfHeaderSpec(
    {
      ...customTaller,
      pdfHeader: {
        ...customTaller.pdfHeader,
        mostrarLogo: false,
        mostrarContacto: false,
      },
    },
    'cotizacion'
  );
  assert.equal(hiddenSpec.showLogo, false);
  assert.equal(hiddenSpec.contactParts.length, 0);

  // Color desconocido cae limpiamente a navy
  const normalized = resolvePdfHeaderConfig({
    ...DEFAULT_TALLER,
    pdfHeader: { colorTema: 'invalid-theme' as never },
  });
  assert.equal(normalized.colorTema, DEFAULT_PDF_HEADER.colorTema);
});

test('39. loadTaller mantiene compatibilidad retroactiva al cargar talleres sin pdfHeader en localStorage', () => {
  const store = new Map<string, string>();
  const prevLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };

  try {
    // Caso 1: registro antiguo guardado sin propiedad pdfHeader
    store.set(
      'aluminero_taller_v1',
      JSON.stringify({
        nombre: 'Taller Clásico',
        tel: '2223334455',
        ubicacion: 'Puebla',
      })
    );
    const legacyLoaded = loadTaller();
    assert.equal(legacyLoaded.nombre, 'Taller Clásico');
    assert.equal(legacyLoaded.pdfHeader?.mostrarLogo, true);
    assert.equal(legacyLoaded.pdfHeader?.mostrarContacto, true);
    assert.equal(legacyLoaded.pdfHeader?.colorTema, 'navy');

    // Caso 2: guardado y lectura con personalización parcial
    saveTaller({
      ...legacyLoaded,
      pdfHeader: {
        ...legacyLoaded.pdfHeader,
        colorTema: 'blue',
        email: 'contacto@clasico.mx',
      },
    });
    const updatedLoaded = loadTaller();
    assert.equal(updatedLoaded.pdfHeader?.colorTema, 'blue');
    assert.equal(updatedLoaded.pdfHeader?.email, 'contacto@clasico.mx');
    assert.equal(updatedLoaded.pdfHeader?.mostrarLogo, true);
  } finally {
    if (prevLocalStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = prevLocalStorage;
    }
  }
});

test('40. Escalado (zoom), alineación (izq/centro/der) y conservación de aspecto del logotipo PDF en distintos formatos', () => {
  // Clamp y normalización segura
  assert.equal(clampLogoZoomPct(undefined), 100);
  assert.equal(clampLogoZoomPct(25), 60);
  assert.equal(clampLogoZoomPct(260), 150);
  assert.equal(clampLogoZoomPct(124.6), 125);
  assert.equal(normalizeLogoAlign('center'), 'center');
  assert.equal(normalizeLogoAlign('right'), 'right');
  assert.equal(normalizeLogoAlign('invalid'), 'left');

  // Logo cuadrado (1:1) al 60%, 100% y 150%
  const sq60 = computePdfLogoMetrics({ naturalWidth: 300, naturalHeight: 300, zoomPct: 60, align: 'left' });
  const sq100 = computePdfLogoMetrics({ naturalWidth: 300, naturalHeight: 300, zoomPct: 100, align: 'left' });
  const sq150 = computePdfLogoMetrics({ naturalWidth: 300, naturalHeight: 300, zoomPct: 150, align: 'left' });
  assert.equal(sq100.drawW, sq100.drawH);
  assert.ok(sq60.frameW < sq100.frameW);
  assert.ok(sq150.frameW > sq100.frameW);

  // Logo horizontal panorámico (3:1): conserva relación de aspecto sin superar el ancho máximo
  const wideLeft = computePdfLogoMetrics({ naturalWidth: 600, naturalHeight: 200, zoomPct: 100, align: 'left' });
  assert.equal(wideLeft.aspectRatio, 3);
  assert.ok(wideLeft.drawW <= 42);
  assert.ok(Math.abs(wideLeft.drawW / wideLeft.drawH - 3) < 0.05);

  const wideCenter = computePdfLogoMetrics({ naturalWidth: 600, naturalHeight: 200, zoomPct: 120, align: 'center' });
  assert.ok(wideCenter.drawW > wideLeft.drawW);
  assert.ok(wideCenter.drawW <= 72);

  // Logo vertical alto (1:2): conserva proporción vertical
  const tallRight = computePdfLogoMetrics({ naturalWidth: 150, naturalHeight: 300, zoomPct: 100, align: 'right' });
  assert.equal(tallRight.aspectRatio, 0.5);
  assert.ok(Math.abs(tallRight.drawW / tallRight.drawH - 0.5) < 0.05);

  // Altura del encabezado crece automáticamente para evitar cortes al centrar o ampliar el logo
  const tallerConLogo = {
    ...DEFAULT_TALLER,
    nombre: 'Vidrios Norte',
    logoDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    pdfHeader: {
      mostrarLogo: true,
      logoZoomPct: 140,
      logoAlign: 'center' as const,
    },
  };
  const centerSpec = buildPdfHeaderSpec(tallerConLogo, 'cotizacion', {
    dateLabel: '21/11/2026',
    naturalLogoWidth: 400,
    naturalLogoHeight: 200,
  });
  assert.equal(centerSpec.logoAlign, 'center');
  assert.equal(centerSpec.logoZoomPct, 140);
  assert.ok(centerSpec.headerHeightMm >= 46);
  assert.equal(centerSpec.bodyStartY, centerSpec.headerHeightMm + 9);

  // Valores por defecto en resolvePdfHeaderConfig
  const resolved = resolvePdfHeaderConfig({ ...DEFAULT_TALLER, pdfHeader: {} });
  assert.equal(resolved.logoZoomPct, 100);
  assert.equal(resolved.logoAlign, 'left');
});

test('41. Reporte de Historial de Cotizaciones para exportación a PDF calcula filas, piezas y total acumulado', () => {
  const emptyReport = buildHistorialPdfReport([]);
  assert.equal(emptyReport.totalCotizaciones, 0);
  assert.equal(emptyReport.totalPiezas, 0);
  assert.equal(emptyReport.montoAcumulado, 0);

  const histSpec = buildPdfHeaderSpec(
    { ...DEFAULT_TALLER, nombre: 'Taller Central' },
    'historial',
    { dateLabel: '21/11/2026' }
  );
  assert.equal(histSpec.documentLabel, 'HISTORIAL DE COTIZACIONES');
  assert.equal(histSpec.headline, 'Taller Central');

  const report = buildHistorialPdfReport([
    {
      id: 'h-1',
      referencia: 'Sala Residencia Norte',
      fecha: '20/11/2026',
      linea: '3',
      anchoCm: 150,
      altoCm: 120,
      color: 'natural',
      cantidad: 2,
      total: 10260,
    },
    {
      id: 'h-2',
      referencia: 'Puerta Acceso Principal',
      fecha: '21/11/2026',
      linea: 'puerta-abatible',
      anchoCm: 95,
      altoCm: 215,
      color: 'negro',
      cantidad: 1,
      total: 7965.75,
    },
  ]);

  assert.equal(report.totalCotizaciones, 2);
  assert.equal(report.totalPiezas, 3);
  assert.equal(report.montoAcumulado, 18225.75);
  assert.match(report.montoAcumuladoFormatted, /18,225\.75/);
  assert.equal(report.rows[0].index, 1);
  assert.equal(report.rows[0].referencia, 'Sala Residencia Norte');
  assert.match(report.rows[0].especificacion, /150×120 cm/);
  assert.equal(report.rows[1].index, 2);
  assert.match(report.rows[1].especificacion, /95×215 cm/);
  assert.match(report.rows[1].totalFormatted, /7,965\.75/);
});

test('42. Guía de activación de notificaciones Push (default, denied, granted, unsupported/iOS) y solicitud de permisos', async () => {
  const guideDefaultPending = getPushPermissionGuide(
    { supported: true, swSupported: true, pushSupported: true, permission: 'default' },
    { swReady: true, pendingCount: 3 }
  );
  assert.equal(guideDefaultPending.status, 'default');
  assert.equal(guideDefaultPending.needsAction, true);
  assert.equal(guideDefaultPending.canRequestDirectly, true);
  assert.match(guideDefaultPending.headline, /3 cotización\(es\) pendiente\(s\)/);
  assert.equal(guideDefaultPending.steps.length, 3);
  assert.equal(guideDefaultPending.ctaLabel, 'Activar notificaciones Push');

  const guideDenied = getPushPermissionGuide(
    { supported: true, swSupported: true, pushSupported: true, permission: 'denied' },
    { swReady: false, pendingCount: 2 }
  );
  assert.equal(guideDenied.status, 'denied');
  assert.equal(guideDenied.needsAction, true);
  assert.equal(guideDenied.canRequestDirectly, false);
  assert.match(guideDenied.headline, /2 seguimiento\(s\) pendiente\(s\)/);
  assert.match(guideDenied.steps[0], /candado/i);
  assert.equal(guideDenied.ctaLabel, 'Verificar permiso ahora');

  const guideGranted = getPushPermissionGuide(
    { supported: true, swSupported: true, pushSupported: true, permission: 'granted' },
    { swReady: true, pendingCount: 4 }
  );
  assert.equal(guideGranted.status, 'granted');
  assert.equal(guideGranted.needsAction, false);
  assert.equal(guideGranted.badgeLabel, 'Push SW Activo ✓');
  assert.match(guideGranted.description, /4 seguimiento\(s\) pendiente\(s\)/);
  assert.equal(guideGranted.ctaLabel, null);

  const guideIosBrowser = getPushPermissionGuide(
    { supported: false, swSupported: false, pushSupported: false, permission: 'unsupported' },
    { isAppleMobile: true, isStandalone: false }
  );
  assert.equal(guideIosBrowser.status, 'unsupported');
  assert.equal(guideIosBrowser.needsAction, true);
  assert.match(guideIosBrowser.headline, /iOS/);
  assert.equal(guideIosBrowser.steps.length, 3);

  const guideUnsupportedDesktop = getPushPermissionGuide(
    { supported: false, swSupported: false, pushSupported: false, permission: 'unsupported' },
    { isAppleMobile: false, isStandalone: false }
  );
  assert.equal(guideUnsupportedDesktop.needsAction, false);
  assert.equal(guideUnsupportedDesktop.steps.length, 0);

  assert.equal(await requestPushNotificationPermission(), 'unsupported');

  const g = globalThis as Record<string, unknown>;
  const prevWindow = g.window;
  const prevNotification = g.Notification;
  try {
    const fakeNotification = {
      permission: 'default' as NotificationPermission,
      requestPermission: (cb?: (perm: NotificationPermission) => void) => {
        fakeNotification.permission = 'granted';
        if (cb) cb('granted');
        return Promise.resolve('granted' as NotificationPermission);
      },
    };
    g.Notification = fakeNotification;
    g.window = { Notification: fakeNotification };
    const requested = await requestPushNotificationPermission();
    assert.equal(requested, 'granted');
  } finally {
    if (prevWindow === undefined) delete g.window;
    else g.window = prevWindow;
    if (prevNotification === undefined) delete g.Notification;
    else g.Notification = prevNotification;
  }
});

test('53. Folio de cotización COT-AAAA-NNN: peek no incrementa y solo issue avanza el contador', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  assert.equal(formatCotizacionFolio(1, 2026), 'COT-2026-001');
  assert.equal(peekNextCotizacionFolio(2026, mockStorage), 'COT-2026-001');
  assert.equal(peekNextCotizacionFolio(2026, mockStorage), 'COT-2026-001');
  assert.equal(store.get(KEYS.COT_COUNTER), undefined);

  const issued1 = issueNextCotizacionFolio(2026, mockStorage);
  assert.equal(issued1, 'COT-2026-001');
  assert.equal(store.get(KEYS.COT_ACTUAL), 'COT-2026-001');
  assert.equal(getSavedCurrentCotizacionFolio(2026, mockStorage), 'COT-2026-001');
  assert.equal(peekNextCotizacionFolio(2026, mockStorage), 'COT-2026-002');

  const issued2 = issueNextCotizacionFolio(2026, mockStorage);
  assert.equal(issued2, 'COT-2026-002');
  assert.equal(store.get(KEYS.COT_ACTUAL), 'COT-2026-002');
});

test('54. Encabezado PDF no repite Fecha junto a Tel y separa ubicacionLine', () => {
  const spec = buildPdfHeaderSpec(
    {
      ...DEFAULT_TALLER,
      nombre: 'Aluminios del Centro',
      tel: '735-163-1532',
      ubicacion: 'Av. Reforma #120, Col. Centro',
    },
    'cotizacion',
    { dateLabel: '19/11/2026' }
  );
  assert.equal(spec.ubicacionLine, 'Av. Reforma #120, Col. Centro');
  assert.ok(spec.contactPrimary.includes('Tel: 735-163-1532'));
  assert.equal(spec.contactPrimary.toLowerCase().includes('fecha:'), false);
});

test('55. Libreta de clientes (aluminero_clientes_v1) y Historial de cotizaciones (estados + filtro)', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  upsertCliente(
    { nombre: 'Cliente General', telefono: '000', direccion: 'Nada' },
    mockStorage
  );
  assert.equal(loadClientes(mockStorage).length, 0);

  upsertCliente(
    { nombre: 'Sr. Juan Pérez', telefono: '735-163-1532', direccion: 'Col. Centro #45' },
    mockStorage
  );
  upsertCliente(
    { nombre: 'Sr. Juan Pérez', telefono: '735-999-0000' },
    mockStorage
  );
  const clients = loadClientes(mockStorage);
  assert.equal(clients.length, 1);
  assert.equal(clients[0].telefono, '735-999-0000');
  assert.equal(clients[0].direccion, 'Col. Centro #45');

  recordCotizacionGuardada(
    {
      folio: 'COT-2026-001',
      fecha: '19/11/2026',
      cliente: 'Sr. Juan Pérez',
      total: 12500,
      piezasCount: 3,
    },
    mockStorage
  );
  recordCotizacionGuardada(
    {
      folio: 'COT-2026-002',
      fecha: '19/11/2026',
      cliente: 'Arq. Laura Gómez',
      total: 8400,
      piezasCount: 2,
    },
    mockStorage
  );
  const saved = loadCotizacionesGuardadas(mockStorage);
  assert.equal(saved.length, 2);
  assert.equal(saved[0].estado, 'enviada');

  const updated = updateCotizacionEstado(saved[0].id, 'aprobada', mockStorage);
  assert.equal(filterCotizacionesByEstado(updated, 'aprobada').length, 1);
  assert.equal(filterCotizacionesByEstado(updated, 'enviada').length, 1);
});

test('56. Levantamiento: migración ref -> direccion, fusión JSON sin duplicados y resumen WhatsApp', () => {
  assert.equal(LEV_KEYS.activo, 'aluminero_lev_activo_v1');
  const migrated = normalizeLevantamientoDraft({
    id: 'lv-1',
    cliente: 'Sr. Carlos',
    ref: 'Av. Juárez 88',
    fecha: '19/11/2026',
    piezas: [{ id: 'p-1', tipo: 'Ventana Corrediza', area: 'Sala', anchoCm: 120, altoCm: 100, cant: 1, notas: '', foto: '' }],
  });
  assert.equal(migrated.direccion, 'Av. Juárez 88');

  const merged = mergeLevantamientosBackup(
    [migrated],
    [
      { ...migrated, telefono: '735-111-2233' },
      {
        id: 'lv-2',
        cliente: 'Sra. Ana',
        telefono: '555-123-4567',
        direccion: 'Col. Norte',
        fecha: '20/11/2026',
        piezas: [{ id: 'p-2', tipo: 'Puerta', area: 'Entrada', anchoCm: 90, altoCm: 210, cant: 1, notas: '', foto: '' }],
      },
    ]
  );
  assert.equal(merged.merged.length, 2);
  assert.equal(merged.addedCount, 1);
  assert.equal(merged.updatedCount, 1);

  const wa = buildLevantamientoWhatsappText({
    ...migrated,
    telefono: '735-111-2233',
  });
  assert.match(wa, /Teléfono: 735-111-2233/);
  assert.match(wa, /Dirección: Av\. Juárez 88/);
});

test('57. Plano corredizo 2 y 3 hojas recorre 100% de leafW y ciclo rAF respeta pausas', () => {
  const leafW = 130;
  assert.equal(
    computeCorredizaLeafTranslateX({ numHojas: 2, idx: 1, leafW, t: 1, invertido: false, slideOffset: -90 }),
    -130
  );
  assert.equal(
    computeCorredizaLeafTranslateX({ numHojas: 2, idx: 0, leafW, t: 1, invertido: true, slideOffset: 90 }),
    130
  );
  assert.equal(
    computeCorredizaLeafTranslateX({ numHojas: 3, idx: 1, leafW: 86, t: 1, invertido: false, slideOffset: -90 }),
    -86
  );

  assert.equal(computeSimProgressFromElapsed(0), 0);
  assert.equal(computeSimProgressFromElapsed(SIM_OPEN_MS + 200), 100);
  assert.equal(computeSimProgressFromElapsed(SIM_OPEN_MS + SIM_PAUSE_OPEN_MS + SIM_CLOSE_MS + 100), 0);
  assert.equal(computeSimProgressFromElapsed(SIM_CYCLE_MS), 0);
});

test('58. Pila LIFO de capas de historial cierra solo la capa superior (PDF sheet -> visor -> firma)', () => {
  clearHistoryOverlayStack();
  const closed: string[] = [];

  pushHistoryOverlay('pdf-sheet', () => closed.push('sheet'));
  const viewerTok = pushHistoryOverlay('pdf-viewer', () => closed.push('viewer'));
  pushHistoryOverlay('signature-pad', () => closed.push('signature'));

  assert.equal(getHistoryOverlayDepth(), 3);
  assert.equal(consumeTopHistoryOverlay(), true);
  assert.deepEqual(closed, ['signature']);
  assert.equal(getHistoryOverlayDepth(), 2);

  // Remover por token sin afectar otras capas
  removeHistoryOverlay(viewerTok);
  assert.equal(getHistoryOverlayDepth(), 1);

  assert.equal(consumeTopHistoryOverlay(), true);
  assert.deepEqual(closed, ['signature', 'sheet']);
  assert.equal(consumeTopHistoryOverlay(), false);
});

test('59. Análisis de Ventas: ticket promedio, tasa de aprobación y materiales más consumidos', () => {
  const res = computeSalesAnalytics({
    cotizacionesGuardadas: [
      {
        id: 'q1',
        folio: 'COT-2026-001',
        fecha: '20/11/2026',
        cliente: 'Casa Sur',
        total: 15000,
        piezasCount: 4,
        estado: 'aprobada',
        materiales: [
          { id: 'cabezal', nombre: 'Cabezal 3" (7836)', codigo: '7836', linea: 'Línea 3"', cantidad: 6, unidad: 'tramos' },
          { id: 'riel', nombre: 'Riel 3" (7857)', codigo: '7857', linea: 'Línea 3"', cantidad: 4, unidad: 'tramos' },
        ],
      },
      {
        id: 'q2',
        folio: 'COT-2026-002',
        fecha: '21/11/2026',
        cliente: 'Depto Centro',
        total: 25000,
        piezasCount: 5,
        estado: 'aprobada',
        materiales: [
          { id: 'cabezal', nombre: 'Cabezal 3" (7836)', codigo: '7836', linea: 'Línea 3"', cantidad: 8, unidad: 'tramos' },
          { id: 'jamba', nombre: 'Jamba 3" (7825)', codigo: '7825', linea: 'Línea 3"', cantidad: 10, unidad: 'tramos' },
        ],
      },
      {
        id: 'q3',
        folio: 'COT-2026-003',
        fecha: '21/11/2026',
        cliente: 'No aprobada',
        total: 99000,
        piezasCount: 10,
        estado: 'enviada',
        materiales: [
          { id: 'ignorado', nombre: 'Perfil Ignorado', linea: 'Línea 2"', cantidad: 99, unidad: 'tramos' },
        ],
      },
      {
        id: 'q4',
        folio: 'COT-2026-004',
        fecha: '21/11/2026',
        cliente: 'Rechazada',
        total: 50000,
        piezasCount: 2,
        estado: 'rechazada',
      },
    ],
  });

  assert.equal(res.approvedCount, 2);
  assert.equal(res.sentCount, 1);
  assert.equal(res.rejectedCount, 1);
  assert.equal(res.approvalRatePct, 50);
  assert.equal(res.totalApprovedRevenue, 40000);
  assert.equal(res.averageTicket, 20000);
  assert.equal(res.minTicket, 15000);
  assert.equal(res.maxTicket, 25000);
  assert.equal(res.topMaterials[0].nombre, 'Cabezal 3" (7836)');
  assert.equal(res.topMaterials[0].cantidad, 14);
  assert.equal(res.topMaterials[1].nombre, 'Jamba 3" (7825)');
  assert.equal(res.topMaterials[1].cantidad, 10);
  assert.ok(!res.topMaterials.some((m) => m.nombre === 'Perfil Ignorado'));
});

test('60. Levantamiento Rápido: validación realista bloquea 10×11 cm y acepta medidas de obra reales', () => {
  const absurd = validateRealisticOpeningDimensions(10, 11, 'Ventana Corrediza');
  assert.equal(absurd.valid, false);
  assert.ok(absurd.error && absurd.error.length > 10);

  const tinyWindow = validateRealisticOpeningDimensions(25, 25, 'Ventana Corrediza');
  assert.equal(tinyWindow.valid, false);

  const goodWindow = validateRealisticOpeningDimensions(120, 100, 'Ventana Corrediza');
  assert.equal(goodWindow.valid, true);

  const tinyDoor = validateRealisticOpeningDimensions(40, 120, 'Puerta Batiente');
  assert.equal(tinyDoor.valid, false);

  const goodDoor = validateRealisticOpeningDimensions(90, 210, 'Puerta Batiente');
  assert.equal(goodDoor.valid, true);

  const giant = validateRealisticOpeningDimensions(750, 200, 'Ventana Fija');
  assert.equal(giant.valid, false);
});

test('61. Teléfono placeholder aleatorio MX (10 dígitos, nunca 735-163-1532)', () => {
  for (let i = 0; i < 15; i += 1) {
    const ph = generateRandomMxPhonePlaceholder(() => (i * 0.13 + 0.05) % 0.99);
    const digits = ph.replace(/\D/g, '');
    assert.equal(digits.length, 10);
    assert.ok(!ph.includes('735-163-1532') && !digits.includes('7351631532'));
  }
});

test('62. Catálogo completo de líneas de aluminio en México y detección de plan 1 año', () => {
  const cats = new Set(MEXICO_ALUMINUM_CATEGORIES.map((c) => c.id));
  assert.ok(cats.has('nacional'));
  assert.ok(cats.has('espanola'));
  assert.ok(cats.has('europea'));
  assert.ok(cats.has('estructural'));

  const nombres = MEXICO_ALUMINUM_SYSTEMS.map((s) => s.nombre).join(' | ');
  for (const token of ['1 ⅜"', '1 ½"', '2"', '3"', '4"', '4 ½"', '1400', '3500', '4000', '4600', '10000', 'Muro Cortina', 'PTR', 'V-Slot']) {
    assert.ok(nombres.includes(token), `Falta sistema comercial: ${token}`);
  }

  assert.equal(
    resolveLineaFromLevantamiento({ id: '1', tipo: 'Ventana Corrediza', area: 'Sala', anchoCm: 120, altoCm: 100, cant: 1, notas: '', foto: '', lineaPerfil: 'Línea Española 4600' }).linea,
    'europea'
  );
  assert.equal(
    resolveLineaFromLevantamiento({ id: '2', tipo: 'Ventana Corrediza', area: 'Sala', anchoCm: 120, altoCm: 100, cant: 1, notas: '', foto: '', lineaPerfil: 'Eurovent Serie 70' }).linea,
    'europea'
  );
  assert.equal(
    resolveLineaFromLevantamiento({ id: '3', tipo: 'Ventana Corrediza', area: 'Sala', anchoCm: 120, altoCm: 100, cant: 1, notas: '', foto: '', lineaPerfil: 'Nacional 2"' }).linea,
    '2'
  );

  assert.equal(isOneYearProPlan({ planCode: 'A' }), true);
  assert.equal(isOneYearProPlan({ planCode: 'M' }), false);
  assert.equal(isOneYearProPlan({ dias: 365 }), true);
  assert.equal(isOneYearProPlan({ planLabel: 'Plan 1 Año PRO' }), true);
});

test('63. Vidrio claro por defecto en todos los catálogos de vidrio', () => {
  assert.equal(VIDRIOS_CONFIG.claro6.nombre, 'Vidrio claro 6 mm');
  assert.equal(VIDRIOS_CONFIG.claro4.nombre, 'Vidrio claro 4 mm');
  const flotClaro = PANEL_RELLENO_CATALOGO.find((p) => p.id === 'flot-claro');
  assert.equal(flotClaro?.nombre, 'Vidrio claro');
  assert.equal(LEV_COLOR_VIDRIO_OPTS[0].label, 'Vidrio claro');
});

test('64. Validación específica de campos faltantes al agregar medidas en Levantamiento Rápido', () => {
  const allMissing = validateLevantamientoRequiredFields({
    cliente: '   ',
    anchoRaw: '',
    altoRaw: '',
    lineaPerfil: 'Línea 3"',
  });
  assert.equal(allMissing.valid, false);
  assert.deepEqual(allMissing.missingFields, ['Nombre del cliente', 'Ancho', 'Alto']);
  assert.equal(allMissing.firstMissingKey, 'cliente');
  assert.match(allMissing.message, /Nombre del cliente, Ancho y Alto/);

  const onlyAlto = validateLevantamientoRequiredFields({
    cliente: 'Juan Pérez',
    anchoRaw: '120',
    altoRaw: '0',
    lineaPerfil: 'Línea 3"',
  });
  assert.equal(onlyAlto.valid, false);
  assert.deepEqual(onlyAlto.missingFields, ['Alto']);
  assert.equal(onlyAlto.firstMissingKey, 'alto');
  assert.match(onlyAlto.message, /Alto/);

  const customPerfilMissing = validateLevantamientoRequiredFields({
    cliente: 'Juan Pérez',
    anchoRaw: '120',
    altoRaw: '100',
    lineaPerfil: 'Otra',
    lineaPerfilOtro: '  ',
  });
  assert.equal(customPerfilMissing.valid, false);
  assert.equal(customPerfilMissing.firstMissingKey, 'lineaPerfilOtro');

  const ok = validateLevantamientoRequiredFields({
    cliente: 'Juan Pérez',
    anchoRaw: '120',
    altoRaw: '100',
    lineaPerfil: 'Línea 3"',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.missingFields.length, 0);
});

test('65. Mosquitero abatible disponible en Levantamiento y con despiece completo', () => {
  assert.ok(LEV_TIPOS.includes('Mosquitero abatible'));
  assert.ok(LINEAS_CONFIG['mosq-abatible']);
  assert.equal(LINEAS_CONFIG['mosq-abatible'].esMosquitero, true);

  const resolved = resolveLineaFromLevantamiento({
    id: 'm1',
    tipo: 'Mosquitero abatible',
    area: 'Puerta patio',
    anchoCm: 95,
    altoCm: 210,
    cant: 1,
    notas: '',
    foto: '',
  });
  assert.equal(resolved.linea, 'mosq-abatible');
  assert.equal(resolved.apertura, 'abatible');

  const d = calcularDespiece({
    linea: 'mosq-abatible',
    anchoCm: 95,
    altoCm: 210,
    color: 'blanco',
    vidrio: 'claro6',
    hojas: 1,
    apertura: 'abatible',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 2,
    tolerancias: LINEAS_CONFIG['mosq-abatible'].toleranciasDefault,
  });
  assert.ok(d.perfiles.some((p) => p.perfilId === 'mosq_marco'));
  assert.ok(d.perfiles.some((p) => p.perfilId === 'alumer_5844'));
  assert.ok(d.herrajes.some((h) => h.nombre.toLowerCase().includes('bisagra')));
  assert.ok(d.telaMosquiteraM2 > 0);
  assert.ok(d.colaDeRataM > 0);
});

test('66. Modulación multi-trabajo consolida perfiles, tramos 6.10m y TODOS los vidrios seleccionados', () => {
  const res = aggregateModulacionJobs([
    {
      id: 'j1',
      etiqueta: 'Sala · Ventana Corrediza',
      modeloId: 'win-corrediza',
      conMosquitero: false,
      serieId: 'linea-3',
      sublineaId: 'comercial-hermetica',
      anchoCm: 150,
      altoCm: 120,
      cantidad: 2,
      vidrioLabel: 'Claro 6 mm',
    },
    {
      id: 'j2',
      etiqueta: 'Recámara · Ventana Fija',
      modeloId: 'win-fija',
      conMosquitero: false,
      serieId: 'linea-3',
      sublineaId: 'economica-hermetica',
      anchoCm: 100,
      altoCm: 100,
      cantidad: 1,
      vidrioLabel: 'Filtrasol 6 mm',
    },
    {
      id: 'j3',
      etiqueta: 'Patio · Mosquitero abatible',
      modeloId: 'win-abatible',
      conMosquitero: true,
      serieId: 'linea-3',
      sublineaId: 'economica-hermetica',
      anchoCm: 90,
      altoCm: 205,
      cantidad: 1,
      sinVidrio: true,
    },
  ]);

  assert.equal(res.totalTrabajos, 3);
  assert.equal(res.totalPiezas, 4);
  assert.equal(res.items.length, 3);
  assert.equal(res.vidriosConsolidados.length, 2, 'Debe consolidar vidrios de Sala y Recámara y omitir el sinVidrio');
  assert.equal(res.vidriosConsolidados[0].pzas, 4, '2 hojas × cantidad 2 = 4 vidrios en Sala');
  assert.equal(res.vidriosConsolidados[1].pzas, 1);
  assert.ok(res.perfilesConsolidados.length > 15);
  assert.ok(res.totalAluminioM > 15);
});

test('67. Panel Admin: filtro baseline de reinicio de contadores a 0 conserva solo actividad posterior', () => {
  const baseline = 1_770_000_000_000;
  const rows = [
    { id: 'old1', updatedAt: baseline - 5000, lastSeenAt: baseline - 5000 },
    { id: 'old2', createdAt: baseline },
    { id: 'new1', updatedAt: baseline + 1000 },
  ];
  const filtered = filterAdminRecordsByResetBaseline(rows, baseline);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'new1');
  assert.equal(filterAdminRecordsByResetBaseline(rows, 0).length, 3);
});

test('68. Levantamiento Rápido: validación estricta de rango [15 cm, 1,200 cm]', () => {
  assert.equal(LEV_MIN_CM, 15);
  assert.equal(LEV_MAX_CM, 1200);

  assert.equal(validateLevantamientoStrictRange(15, 15).valid, true);
  assert.equal(validateLevantamientoStrictRange(120, 210).valid, true);
  assert.equal(validateLevantamientoStrictRange(850, 240).valid, true);
  assert.equal(validateLevantamientoStrictRange(1200, 1200).valid, true);

  const tooSmallW = validateLevantamientoStrictRange(14.9, 120);
  assert.equal(tooSmallW.valid, false);
  assert.match(tooSmallW.error || '', /15 cm/);

  const tooSmallH = validateLevantamientoStrictRange(120, 10);
  assert.equal(tooSmallH.valid, false);
  assert.match(tooSmallH.error || '', /15 cm/);

  const tooLargeW = validateLevantamientoStrictRange(1201, 120);
  assert.equal(tooLargeW.valid, false);
  assert.match(tooLargeW.error || '', /1,?200 cm/);

  const tooLargeH = validateLevantamientoStrictRange(120, 1250);
  assert.equal(tooLargeH.valid, false);
  assert.match(tooLargeH.error || '', /1,?200 cm/);

  // También integrada dentro de validateRealisticOpeningDimensions
  assert.equal(validateRealisticOpeningDimensions(10, 100, 'Ventana Corrediza').valid, false);
  assert.equal(validateRealisticOpeningDimensions(100, 1250, 'Puerta Abatible').valid, false);
});

test('69. Onboarding obligatorio de Mi Taller y parseo dinámico de referidos (?ref & ?refName)', () => {
  assert.equal(isTallerOnboardingComplete({ nombre: '', responsable: '', tel: '' }), false);
  assert.equal(isTallerOnboardingComplete({ nombre: 'Aluminios Sur', responsable: '', tel: '5512345678' }), false);
  assert.equal(isTallerOnboardingComplete({ nombre: 'Aluminios Sur', responsable: 'Carlos', tel: '123' }), false);
  assert.equal(
    isTallerOnboardingComplete({ nombre: 'Aluminios Sur', responsable: 'Carlos Ruiz', tel: '55 1234 5678' }),
    true
  );

  const refWithTaller = parseReferralFromSearch('?ref=ALM-REF1&refName=Taller%20Norte&promo=3');
  assert.ok(refWithTaller);
  assert.equal(refWithTaller.refName, 'Taller Norte');
  assert.equal(refWithTaller.promoNumber, 3);
});

test('70. Tutorial interactivo de 4 pasos conserva los textos exactos solicitados', () => {
  assert.equal(GUIDED_TUTORIAL_STEPS.length, 4);
  assert.equal(GUIDED_TUTORIAL_STEPS[0].title, 'Levantamiento rápido en campo');
  assert.equal(GUIDED_TUTORIAL_STEPS[1].title, 'Modulación y cortes exactos');
  assert.equal(GUIDED_TUTORIAL_STEPS[2].title, 'Control de inventario y pedacería');
  assert.equal(GUIDED_TUTORIAL_STEPS[3].title, 'Presupuestos en PDF por WhatsApp');
});

test('71. Video Tutoriales: parser de YouTube, Vimeo, Google Drive y MP4 directo + 4 categorías', () => {
  assert.equal(TUTORIAL_VIDEO_CATEGORIES.length, 4);

  const yt = parseTutorialVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(yt.valid, true);
  assert.equal(yt.provider, 'youtube');
  assert.match(yt.embedUrl, /youtube\.com\/embed\/dQw4w9WgXcQ/);

  const ytShort = parseTutorialVideoUrl('https://youtu.be/dQw4w9WgXcQ');
  assert.equal(ytShort.valid, true);
  assert.equal(ytShort.provider, 'youtube');

  const vimeo = parseTutorialVideoUrl('https://vimeo.com/123456789');
  assert.equal(vimeo.valid, true);
  assert.equal(vimeo.provider, 'vimeo');
  assert.match(vimeo.embedUrl, /player\.vimeo\.com\/video\/123456789/);

  const drive = parseTutorialVideoUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing');
  assert.equal(drive.valid, true);
  assert.equal(drive.provider, 'gdrive');
  assert.match(drive.embedUrl, /\/preview$/);

  const mp4 = parseTutorialVideoUrl('https://cdn.ejemplo.com/videos/corte-linea-3.mp4');
  assert.equal(mp4.valid, true);
  assert.equal(mp4.provider, 'mp4');

  const bad = parseTutorialVideoUrl('javascript:alert(1)');
  assert.equal(bad.valid, false);
});

test('72. Asistente flotante: límite diario gratuito (3 consultas/día) e ilimitado para PRO', () => {
  assert.equal(FREE_ASSISTANT_DAILY_LIMIT, 3);
  const today = '2026-11-23';

  const freeStart = computeAssistantDailyQuotaState(null, today, false);
  assert.equal(freeStart.remaining, 3);
  assert.equal(freeStart.isLimited, true);
  assert.equal(freeStart.canSend, true);

  const freeTwo = computeAssistantDailyQuotaState({ dateKey: today, count: 2 }, today, false);
  assert.equal(freeTwo.remaining, 1);
  assert.equal(freeTwo.canSend, true);

  const freeExhausted = computeAssistantDailyQuotaState({ dateKey: today, count: 3 }, today, false);
  assert.equal(freeExhausted.remaining, 0);
  assert.equal(freeExhausted.canSend, false);

  const nextDayReset = computeAssistantDailyQuotaState({ dateKey: '2026-11-22', count: 3 }, today, false);
  assert.equal(nextDayReset.remaining, 3);
  assert.equal(nextDayReset.canSend, true);

  const proState = computeAssistantDailyQuotaState({ dateKey: today, count: 99 }, today, true);
  assert.equal(proState.isLimited, false);
  assert.equal(proState.canSend, true);
});

test('73. Teléfono mexicano automático XXX-XXX-XX-XX y contador TopBar de días/horas sin texto truncado', async () => {
  const { formatMxPhoneDashed, formatLicenseCountdownBadge } = await import('./alumineroLogic.ts');

  assert.equal(formatMxPhoneDashed('8237822818'), '823-782-28-18');
  assert.equal(formatMxPhoneDashed('823-782-28-1899'), '823-782-28-18');
  assert.equal(formatMxPhoneDashed('82378'), '823-78');
  assert.equal(formatMxPhoneDashed('8237822'), '823-782-2');
  assert.equal(formatMxPhoneDashed(''), '');

  const now = 1_760_000_000_000;
  const oneYearLeft = ((364 * 24) + 23) * 60 * 60 * 1000 + 120_000;
  assert.equal(
    formatLicenseCountdownBadge(
      { active: true, planCode: 'A', planLabel: '1 Año PRO', expiresAt: now + oneYearLeft },
      null,
      now
    ).text,
    'PRO · 1 Año · 364d 23h'
  );
  assert.equal(
    formatLicenseCountdownBadge(
      null,
      now + 50 * 3600 * 1000 + 60_000,
      now
    ).text,
    'Prueba PRO · 2d 2h'
  );
  assert.equal(formatLicenseCountdownBadge(null, null, now).text, 'Versión Gratuita');
});

test('74. Solicitud WhatsApp con datos de Mi Taller + Parser 1-Clic Admin + Mensajes de Bienvenida y Clave Sola', async () => {
  const {
    buildColleaguePromoWhatsappMessage,
    parseWhatsappKeyRequestMessage,
    buildAdminWelcomeMessage,
  } = await import('./alumineroLogic.ts');

  const msg = buildColleaguePromoWhatsappMessage('Taller Sur', 'ALM-9X2K', 9, {
    tallerNombre: 'Aluminios del Norte',
    tallerTel: '823-782-28-18',
    referredById: 'ALM-SUR1',
  });
  assert.match(msg, /ID de equipo: ALM-9X2K/);
  assert.match(msg, /Taller \/ Cliente: Aluminios del Norte/);
  assert.match(msg, /WhatsApp: 823-782-28-18/);
  assert.match(msg, /Invitado por: Taller Sur/);

  const parsed = parseWhatsappKeyRequestMessage(msg);
  assert.equal(parsed.hasValidDeviceId, true);
  assert.equal(parsed.deviceId, 'ALM-9X2K');
  assert.equal(parsed.cliente, 'Aluminios del Norte');
  assert.equal(parsed.telefonoDigits, '8237822818');
  assert.equal(parsed.planCode, 'G');

  const invalid = parseWhatsappKeyRequestMessage('Hola quiero activar la app');
  assert.equal(invalid.hasValidDeviceId, false);
  assert.equal(invalid.deviceId, '');

  const welcome = buildAdminWelcomeMessage({
    cliente: 'Aluminios del Norte',
    planCode: 'G',
    planLabel: 'Promoción 3 Días (Regalo)',
    deviceId: 'ALM-9X2K',
    dias: 3,
  });
  assert.match(welcome, /Aluminios del Norte/);
  assert.match(welcome, /ALM-9X2K/);
  assert.equal(welcome.includes('AP-G-'), false, 'El mensaje 1 de bienvenida NO debe mezclar la clave');
});

test('75. Fórmulas exactas de corte de taller: Línea 2", Línea 3" (2h/3h/doble corr.), Cancel Baño y Puertas 1h/2h + Duela', () => {
  // Línea 2" 2 hojas: A=120, H=100
  const l2 = calcularDespiece({
    linea: '2',
    anchoCm: 120,
    altoCm: 100,
    color: 'blanco',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['2'].toleranciasDefault,
  });
  assert.equal(l2.perfiles.find((p) => p.perfilId === 'jamba')?.medidaCm, 98.4); // 100 - 1.6
  assert.equal(l2.perfiles.find((p) => p.perfilId === 'riel')?.medidaCm, 120.0); // Ancho exacto
  assert.equal(l2.perfiles.find((p) => p.perfilId === 'zoclo2v')?.medidaCm, 52.0); // (120 - 16) / 2
  assert.equal(l2.perfiles.find((p) => p.nombre.includes('Hoja Fija') && p.perfilId === 'cerco')?.medidaCm, 97.2); // 100 - 2.8
  assert.equal(l2.perfiles.find((p) => p.nombre.includes('Corrediza') && p.perfilId === 'cerco')?.medidaCm, 96.2); // 100 - 3.8

  // Línea 3" 3 hojas con doble corrediza: A=240, H=150
  const l3 = calcularDespiece({
    linea: '3',
    anchoCm: 240,
    altoCm: 150,
    color: 'negro',
    vidrio: 'claro6',
    hojas: 3,
    apertura: 'corrediza',
    dobleCorrediza: true,
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['3'].toleranciasDefault,
  });
  assert.equal(l3.perfiles.find((p) => p.perfilId === 'jamba')?.medidaCm, 147.4); // 150 - 2.6
  assert.equal(l3.perfiles.find((p) => p.perfilId === 'alumer_7828')?.medidaCm, 237.2); // 240 - 2.8
  assert.equal(l3.perfiles.find((p) => p.perfilId === 'zoclo2v')?.medidaCm, 72.0); // (240 - 24) / 3

  // Puerta abatible 2 hojas 100% Ciega Duela: A=180, H=210
  const puerta2h = calcularDespiece({
    linea: 'puerta-abatible',
    anchoCm: 180,
    altoCm: 210,
    color: 'blanco',
    vidrio: 'claro6',
    hojas: 2,
    puertaDobleHoja: true,
    puertaRellenoModo: 'ciega_duela',
    duelaAnchoUtilCm: 10,
    apertura: 'abatible',
    sentidoPuerta: 'izq',
    puertaIntermedio: true,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['puerta-abatible'].toleranciasDefault,
  });
  assert.equal(puerta2h.perfiles.find((p) => p.perfilId === 'alumer_5844')?.medidaCm, 207.4); // 210 - 2.6
  assert.equal(puerta2h.perfiles.find((p) => p.perfilId === 'alumer_9204')?.medidaCm, 206.0); // 210 - 4.0
  assert.equal(puerta2h.perfiles.find((p) => p.perfilId === 'alumer_9204')?.pzas, 4);
  assert.equal(puerta2h.perfiles.find((p) => p.perfilId === 'alumer_9207')?.medidaCm, 73.3); // round1((180 - 33.5)/2) = 73.3
  const duela = puerta2h.perfiles.find((p) => (p.nombre || '').toLowerCase().includes('duela')) || puerta2h.vidrios.find((v) => (v.nombre || '').toLowerCase().includes('duela'));
  assert.ok(duela, 'Puerta ciega duela debe calcular tiras de duela');
});

test('76. Optimizador 6.10 m (605 cm útil, 0.4 cm kerf, 60 cm sobrante usable vs merma real)', async () => {
  const { optimizarPartidasTramos1D } = await import('./modulacionLogic.ts');
  const d = calcularDespiece({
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
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['3'].toleranciasDefault,
  });

  const opt = optimizarPartidasTramos1D([
    {
      id: 'p1',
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
      cantidad: 1,
      modoPrecio: 'm2',
      precioInput: 2850,
      cobrarMinM2: false,
      extraPct: 0,
      totalLinea: 5130,
      despiece: d,
    },
  ]);

  assert.equal(opt.largoBarraCm, 610);
  assert.equal(opt.largoUtilCm, 605);
  assert.equal(opt.kerfCm, 0.4);
  assert.equal(opt.minSobranteGuardableCm, 60);
  assert.ok(opt.tramos610Totales >= 1);
  // Con sobrantes >= 60 cm (usables), mermaRealPct debe ser 0% (no contar retazos usables como merma)
  assert.equal(opt.mermaRealPct, 0);
  assert.ok(opt.sobrantesGeneradosGuardables.length >= 1);
});

test('77. Ajuste masivo de precios por porcentaje (Aluminio, Vidrio, Herrajes, Todo)', async () => {
  const { applyBulkPriceAdjustment } = await import('./alumineroLogic.ts');

  const alumOnly = applyBulkPriceAdjustment({
    category: 'aluminio',
    pct: 10,
    precioListaTramo: 1000,
    tarifasBase: { '3': 2800 },
    rellenoPreciosM2: { 'flot-claro__6': 500 },
    herrajesPrecios: { 'ref-her-carr3': 100 },
  });
  assert.equal(alumOnly.precioListaTramo, 1100);
  assert.equal(alumOnly.tarifasBase['3'], 3080);
  assert.equal(alumOnly.rellenoPreciosM2['flot-claro__6'], 500);
  assert.equal(alumOnly.herrajesPrecios['ref-her-carr3'], 100);

  const allDown = applyBulkPriceAdjustment({
    category: 'todo',
    pct: -10,
    precioListaTramo: 1000,
    tarifasBase: { '3': 2000 },
    rellenoPreciosM2: { 'flot-claro__6': 500 },
    herrajesPrecios: { 'ref-her-carr3': 100 },
  });
  assert.equal(allDown.precioListaTramo, 900);
  assert.equal(allDown.tarifasBase['3'], 1800);
  assert.equal(allDown.rellenoPreciosM2['flot-claro__6'], 450);
  assert.equal(allDown.herrajesPrecios['ref-her-carr3'], 90);
});

test('78. Carátulas por nivel de suscripción: Básica y Navideña en Gratis/3d; Ejecutiva e Industrial PRO en Planes PRO pagados', async () => {
  const { getUnlockedSkinsForLicense, isSkinUnlockedForLicense } = await import('./storageHelpers.ts');

  // Gratis: Básica y Navideña desbloqueadas; Ejecutiva e Industrial PRO bloqueadas
  assert.deepEqual(getUnlockedSkinsForLicense(null, false), ['basica', 'navidena']);
  assert.equal(isSkinUnlockedForLicense('navidena', null, false), true);
  assert.equal(isSkinUnlockedForLicense('ejecutiva', null, false), false);
  assert.equal(isSkinUnlockedForLicense('industrial', null, false), false);

  // Prueba PRO 3 días (G): mantiene Básica + Navideña
  const trialLic = {
    active: true,
    planCode: 'G',
    planLabel: 'Promoción 3 Días (Regalo)',
    expiresAt: Date.now() + 86_400_000,
    activatedAt: Date.now(),
  };
  assert.deepEqual(getUnlockedSkinsForLicense(trialLic, true), ['basica', 'navidena']);
  assert.equal(isSkinUnlockedForLicense('industrial', trialLic, true), false);

  // Plan PRO pagado (M/Q/A): desbloquea Básica, Navideña, Ejecutiva e Industrial PRO
  const paidLic = {
    active: true,
    planCode: 'M',
    planLabel: '30 Días PRO',
    expiresAt: Date.now() + 30 * 86_400_000,
    activatedAt: Date.now(),
  };
  assert.deepEqual(getUnlockedSkinsForLicense(paidLic, true), [
    'basica',
    'navidena',
    'ejecutiva',
    'industrial',
  ]);
});

test('79. Acceso de Administrador acepta contraseña 1983, override personalizado y PIN de recuperación 202699', async () => {
  const { verifyAdminAccessCredential } = await import('./alumineroLogic.ts');

  assert.deepEqual(verifyAdminAccessCredential('1983'), { ok: true, viaRecoveryPin: false });
  assert.deepEqual(verifyAdminAccessCredential('  1983  '), { ok: true, viaRecoveryPin: false });
  assert.deepEqual(verifyAdminAccessCredential('202699'), { ok: true, viaRecoveryPin: true });
  assert.deepEqual(verifyAdminAccessCredential(' 202699 '), { ok: true, viaRecoveryPin: true });
  assert.deepEqual(verifyAdminAccessCredential('0000'), { ok: false, viaRecoveryPin: false });
  assert.deepEqual(verifyAdminAccessCredential(''), { ok: false, viaRecoveryPin: false });

  // Con override personalizado, el override y el PIN maestro 202699 siguen permitiendo acceso inmediato
  assert.deepEqual(verifyAdminAccessCredential('MiClavePro26', 'MiClavePro26'), {
    ok: true,
    viaRecoveryPin: false,
  });
  assert.deepEqual(verifyAdminAccessCredential('202699', 'MiClavePro26'), {
    ok: true,
    viaRecoveryPin: true,
  });
  assert.deepEqual(verifyAdminAccessCredential('1983', 'MiClavePro26'), {
    ok: false,
    viaRecoveryPin: false,
  });
});

test('80. HomeMenuLayout: normalización segura y reordenamiento drag-and-drop dentro y entre secciones', async () => {
  const {
    ALL_HOME_MENU_CARD_IDS,
    DEFAULT_HOME_MENU_LAYOUT,
    isDefaultHomeMenuLayout,
    moveHomeMenuCard,
    normalizeHomeMenuLayout,
  } = await import('./alumineroLogic.ts');

  // Normalización sobre entradas inválidas o incompletas devuelve todas las tarjetas sin duplicados
  const fallback = normalizeHomeMenuLayout(null);
  assert.equal(isDefaultHomeMenuLayout(fallback), true);
  assert.equal(
    fallback.principal.length + fallback.herramientas.length,
    ALL_HOME_MENU_CARD_IDS.length
  );

  const partial = normalizeHomeMenuLayout({
    principal: ['puertas', 'puertas', 'desconocida' as never],
    herramientas: ['notas'],
  });
  const combined = [...partial.principal, ...partial.herramientas];
  assert.equal(combined.length, ALL_HOME_MENU_CARD_IDS.length);
  assert.equal(new Set(combined).size, ALL_HOME_MENU_CARD_IDS.length);
  assert.equal(partial.principal[0], 'puertas');
  assert.equal(partial.herramientas[0], 'notas');

  // Reordenar dentro de la misma sección (principal)
  const firstDefault = DEFAULT_HOME_MENU_LAYOUT.principal[0];
  const reorderedSame = moveHomeMenuCard(DEFAULT_HOME_MENU_LAYOUT, 'puertas', 'principal', 0);
  assert.equal(reorderedSame.principal[0], 'puertas');
  assert.equal(reorderedSame.principal[1], firstDefault);
  assert.equal(isDefaultHomeMenuLayout(reorderedSame), false);

  // Mover tarjeta entre secciones (herramientas -> principal)
  const movedUp = moveHomeMenuCard(reorderedSame, 'notas', 'principal', 1);
  assert.equal(movedUp.principal[1], 'notas');
  assert.equal(movedUp.herramientas.includes('notas'), false);
  assert.equal(
    movedUp.principal.length + movedUp.herramientas.length,
    ALL_HOME_MENU_CARD_IDS.length
  );

  // Mover tarjeta de principal -> herramientas con índice fuera de rango (clamping)
  const movedDown = moveHomeMenuCard(movedUp, 'ventanas', 'herramientas', 999);
  assert.equal(movedDown.principal.includes('ventanas'), false);
  assert.equal(movedDown.herramientas[movedDown.herramientas.length - 1], 'ventanas');
  assert.equal(
    movedDown.principal.length + movedDown.herramientas.length,
    ALL_HOME_MENU_CARD_IDS.length
  );
});

test('81. Seguro de respaldo privado ?Admin=OlmosHer1983 es estricto en mayúsculas y minúsculas', async () => {
  const { parseAdminUrlShortcut } = await import('./alumineroLogic.ts');
  assert.equal(parseAdminUrlShortcut('?Admin=OlmosHer1983'), true);
  assert.equal(parseAdminUrlShortcut('?foo=1&Admin=OlmosHer1983&bar=2'), true);
  assert.equal(parseAdminUrlShortcut('?admin=OlmosHer1983'), false);
  assert.equal(parseAdminUrlShortcut('?Admin=olmosher1983'), false);
  assert.equal(parseAdminUrlShortcut('?Admin=1983'), false);
  assert.equal(parseAdminUrlShortcut(''), false);
});

test('82. getHomeMenuTier asigna vista vertical fija (free), 2 páginas fijas (30d/90d) y 2 páginas editables (1 año/permanente)', async () => {
  const { getHomeMenuTier } = await import('./alumineroLogic.ts');
  const now = 1_800_000_000_000;
  const DAY = 86_400_000;

  assert.equal(getHomeMenuTier(null, false, now), 'free');
  // 3 días de cortesía / colega => free
  assert.equal(
    getHomeMenuTier(
      { active: true, planCode: 'G', planLabel: 'Cortesía 3 días', activatedAt: now, expiresAt: now + 3 * DAY },
      true,
      now
    ),
    'free'
  );
  // 30 días PRO => pro_paged
  assert.equal(
    getHomeMenuTier(
      { active: true, planCode: 'M', planLabel: '30 Días PRO', activatedAt: now, expiresAt: now + 30 * DAY },
      true,
      now
    ),
    'pro_paged'
  );
  // 90 días PRO => pro_paged
  assert.equal(
    getHomeMenuTier(
      { active: true, planCode: 'Q', planLabel: '90 Días PRO', activatedAt: now, expiresAt: now + 90 * DAY },
      true,
      now
    ),
    'pro_paged'
  );
  // 1 Año PRO => pro_annual
  assert.equal(
    getHomeMenuTier(
      { active: true, planCode: 'A', planLabel: '1 Año PRO', activatedAt: now, expiresAt: now + 365 * DAY },
      true,
      now
    ),
    'pro_annual'
  );
  // PRO Permanente sin costo => pro_annual
  assert.equal(
    getHomeMenuTier(
      { active: true, planCode: 'P', planLabel: 'PRO Permanente (Prueba / Cortesía)', activatedAt: now, expiresAt: null },
      true,
      now
    ),
    'pro_annual'
  );
});

test('83. generatePermanentTestKey y validateActivationKey validan claves permanentes AP-P-XXXXXX sin vencimiento', async () => {
  const { generatePermanentTestKey, validateActivationKey } = await import('./alumineroLogic.ts');
  const devId = 'ALM-TEST99';
  const permKey = generatePermanentTestKey(devId);
  assert.match(permKey, /^AP-P-[A-Z0-9]{6}$/);

  const okRes = validateActivationKey(devId, permKey);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.isFreeTestPro, true);
  assert.equal(okRes.plan?.code, 'P');
  assert.equal(okRes.plan?.ms, null);

  const wrongDev = validateActivationKey('ALM-OTRO11', permKey);
  assert.equal(wrongDev.ok, false);
});

test('84. isFreeTestProRecord distingue licencias PRO permanentes de prueba/cortesía frente a planes pagados', async () => {
  const { isFreeTestProRecord } = await import('./alumineroLogic.ts');
  assert.equal(isFreeTestProRecord({ tipo: 'prueba_gratis' }), true);
  assert.equal(isFreeTestProRecord({ planCode: 'P' }), true);
  assert.equal(isFreeTestProRecord({ key: 'AP-P-123456' }), true);
  assert.equal(isFreeTestProRecord({ planLabel: 'PRO Permanente (Prueba / Cortesía)' }), true);
  assert.equal(isFreeTestProRecord({ tipo: 'pagado', planCode: 'M', key: 'AP-M-123456', planLabel: '30 Días PRO' }), false);
  assert.equal(isFreeTestProRecord({ tipo: 'pagado', planCode: 'A', key: 'AP-A-999999', planLabel: '1 Año PRO' }), false);
});

test('85. Carátulas y sub-variantes desbloqueadas por plan (Free/3d: Básica+Navideña; PRO pagado/permanente: todas)', async () => {
  const { getUnlockedSkinsForLicense, normalizeSkinVariantForSkin } = await import('./storageHelpers.ts');
  const now = Date.now();
  const DAY = 86_400_000;

  assert.deepEqual(getUnlockedSkinsForLicense(null, false), ['basica', 'navidena']);
  assert.deepEqual(
    getUnlockedSkinsForLicense(
      { active: true, planCode: 'G', planLabel: 'Cortesía 3 días', activatedAt: now, expiresAt: now + 3 * DAY },
      true
    ),
    ['basica', 'navidena']
  );
  assert.deepEqual(
    getUnlockedSkinsForLicense(
      { active: true, planCode: 'M', planLabel: '30 Días PRO', activatedAt: now, expiresAt: now + 30 * DAY },
      true
    ),
    ['basica', 'navidena', 'ejecutiva', 'industrial']
  );
  assert.deepEqual(
    getUnlockedSkinsForLicense(
      { active: true, planCode: 'P', planLabel: 'PRO Permanente (Prueba / Cortesía)', activatedAt: now, expiresAt: null, tipo: 'prueba_gratis' },
      true
    ),
    ['basica', 'navidena', 'ejecutiva', 'industrial']
  );

  assert.equal(normalizeSkinVariantForSkin('ejecutiva', 'verde'), 'verde');
  assert.equal(normalizeSkinVariantForSkin('ejecutiva', 'naranja'), 'naranja');
  assert.equal(normalizeSkinVariantForSkin('ejecutiva', 'bronce'), 'default');
  assert.equal(normalizeSkinVariantForSkin('industrial', 'bronce'), 'bronce');
  assert.equal(normalizeSkinVariantForSkin('industrial', 'dorada'), 'dorada');
  assert.equal(normalizeSkinVariantForSkin('industrial', 'plateada'), 'plateada');
  assert.equal(normalizeSkinVariantForSkin('navidena', 'dorada'), 'default');
});

test('86. optimizarPartidasTramos1D calcula totalCortes por tramo sin duplicar cortes cuando partida.cantidad > 1', async () => {
  const { optimizarPartidasTramos1D } = await import('./modulacionLogic.ts');
  const despiece = calcularDespiece({
    linea: '3',
    anchoCm: 120,
    altoCm: 100,
    color: 'natural',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 2,
    tolerancias: LINEAS_CONFIG['3'].toleranciasDefault,
  });

  const res = optimizarPartidasTramos1D([
    {
      id: 'p-qty2',
      categoria: 'ventanas',
      linea: '3',
      area: 'Sala',
      etiqueta: 'V-Doble',
      anchoCm: 120,
      altoCm: 100,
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
      precioInput: 2850,
      cobrarMinM2: false,
      extraPct: 0,
      totalLinea: 6840,
      despiece,
    },
  ]);

  const cabezalGrupo = res.grupos.find((g) => g.perfilId === 'cabezal');
  assert.ok(cabezalGrupo, 'Debe existir grupo de cabezal');
  // calcularDespiece con cantidad=2 ya produce 2 piezas de cabezal (no debe multiplicarse otra vez por 2)
  assert.equal(cabezalGrupo.barras.length, 1);
  assert.equal(cabezalGrupo.barras[0].totalCortes, 2);
  assert.equal(cabezalGrupo.barras[0].cortes.length, 2);
  assert.ok(cabezalGrupo.barras[0].usadoCm > 235 && cabezalGrupo.barras[0].sobranteCm > 350);
});

test('87. Catálogo de Perfiles México incluye explícitamente marca Perfileto y sistemas vigentes', async () => {
  const { CATALOGO_MARCAS_MEXICO, CATALOGO_PERFILES } = await import('./alumineroLogic.ts');
  assert.ok(CATALOGO_MARCAS_MEXICO.includes('Perfileto'), 'Perfileto debe estar en CATALOGO_MARCAS_MEXICO');
  assert.ok(CATALOGO_MARCAS_MEXICO.includes('Herralum'), 'Herralum debe estar en CATALOGO_MARCAS_MEXICO');
  const perfiletoItems = CATALOGO_PERFILES.filter((p) =>
    `${p.marcaCatalogo || ''} ${p.codigoRef || ''}`.toLowerCase().includes('perfileto')
  );
  assert.ok(perfiletoItems.length >= 6, 'Debe haber múltiples perfiles con marca Perfileto');
  assert.ok(CATALOGO_PERFILES.some((p) => p.sistemaCatalogo === 'Serie 1400'), 'Debe incluir Serie 1400');
  assert.ok(CATALOGO_PERFILES.some((p) => p.familia === 'cancel'), 'Debe incluir Cancel de Baño');
});

test('88. consolidarMaterialesObra cruza existencias reales de Mi Inventario incluyendo marca Perfileto y marcasEnBodega', async () => {
  const { makeInventarioKey } = await import('./alumineroLogic.ts');
  const despiece = calcularDespiece({
    linea: '3',
    anchoCm: 150,
    altoCm: 120,
    color: 'blanco',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['3'].toleranciasDefault,
  });

  const kPerfileto = makeInventarioKey('3', 'cabezal', 'blanco', 'Perfileto');
  const cons = consolidarMaterialesObra(
    [
      {
        id: 'p-inv',
        categoria: 'ventanas',
        linea: '3',
        area: 'Recámara',
        etiqueta: 'V1',
        anchoCm: 150,
        altoCm: 120,
        color: 'blanco',
        vidrio: 'claro6',
        hojas: 2,
        apertura: 'corrediza',
        sentidoPuerta: 'izq',
        puertaIntermedio: false,
        puertaEconomica: false,
        invertido: false,
        cantidad: 1,
        modoPrecio: 'm2',
        precioInput: 2850,
        cobrarMinM2: false,
        extraPct: 0,
        totalLinea: 5130,
        despiece,
      },
    ],
    { [kPerfileto]: 3 },
    {}
  );

  const cab = cons.find((r) => r.perfilId === 'cabezal');
  assert.ok(cab);
  assert.equal(cab.tramosEnBodega, 3);
  assert.equal(cab.tramosDisponibles, 3);
  assert.equal(cab.tramosFaltantes, 0);
  assert.ok(cab.marcasEnBodega?.includes('Perfileto'));
});

test('89. buildCompactExistenciasList filtra estrictamente existencias > 0 en perfiles, herrajes y vidrio', async () => {
  const { buildCompactExistenciasList, makeInventarioKey } = await import('./alumineroLogic.ts');
  const kPos = makeInventarioKey('3', 'cabezal', 'natural', 'Perfileto');
  const kZero = makeInventarioKey('3', 'jamba', 'negro', 'Cuprum');
  const firstHerrajeId = HERRAJES_INVENTARIO_CATALOGO[0].id;
  const secondHerrajeId = HERRAJES_INVENTARIO_CATALOGO[1].id;

  const items = buildCompactExistenciasList(
    { [kPos]: 4, [kZero]: 0 },
    { [firstHerrajeId]: 12, [secondHerrajeId]: 0 },
    [
      { id: 'v-ok', tipoNombre: 'Claro 6 mm', anchoCm: 260, altoCm: 180, cantidad: 2 },
      { id: 'v-0', tipoNombre: 'Filtrasol 6 mm', anchoCm: 260, altoCm: 180, cantidad: 0 },
    ]
  );

  assert.equal(items.length, 3);
  assert.ok(items.every((i) => i.cantidad > 0));
  assert.equal(items.filter((i) => i.tipo === 'perfil').length, 1);
  assert.equal(items.filter((i) => i.tipo === 'herraje').length, 1);
  assert.equal(items.filter((i) => i.tipo === 'vidrio').length, 1);
  assert.equal(items.find((i) => i.tipo === 'perfil')?.marca, 'Perfileto');
});

test('90. buildMonthlyQuotesSeries y buildTopMaterialsSeries agregan métricas mensuales y materiales top para Admin Recharts', async () => {
  const { buildMonthlyQuotesSeries, buildTopMaterialsSeries } = await import('./alumineroLogic.ts');
  const now = new Date('2026-11-20T12:00:00Z').getTime();

  const historial = [
    { id: 'h1', fecha: '2026-11-05', total: 12000, linea: '3' as const, color: 'negro' as const, cantidad: 2 },
    { id: 'h2', fecha: '2026-10-15', total: 8500, linea: '3' as const, color: 'natural' as const, cantidad: 3 },
  ];
  const cotizaciones = [
    {
      id: 'q1',
      fecha: '2026-11-10',
      createdAt: now - 5 * 86_400_000,
      total: 15000,
      partidas: [
        { linea: 'europea' as const, color: 'blanco' as const, cantidad: 1 } as never,
      ],
    },
  ];

  const monthly = buildMonthlyQuotesSeries(historial, cotizaciones, now);
  assert.equal(monthly.length, 6);
  const totalQuotes = monthly.reduce((acc, m) => acc + m.cotizaciones, 0);
  assert.equal(totalQuotes, 3);

  const topMaterials = buildTopMaterialsSeries(historial, cotizaciones, {});
  assert.ok(topMaterials.length >= 2);
  assert.equal(topMaterials[0].usos, 5);
  assert.ok(topMaterials[0].nombre.includes('3'));
});

test('91. Escáner de Croquis IA: normaliza X/O, convierte mm/m a cm, mapea tipo y formatea notas de taller', async () => {
  const {
    normalizeLeafDisposition,
    convertSketchDimensionToCm,
    mapSketchTypeToLevantamientoTipo,
    normalizeScannedSketchResult,
    SKETCH_SCANNER_OFFLINE_MESSAGE,
  } = await import('./levantamientoLogic.ts');

  assert.equal(normalizeLeafDisposition('o-x-o'), 'OXO');
  assert.equal(normalizeLeafDisposition('0 x 0'), 'OXO');
  assert.equal(normalizeLeafDisposition('O / X / X / O'), 'OXXO');

  // Conversión de unidades a cm
  assert.equal(convertSketchDimensionToCm(1500, 'mm'), 150);
  assert.equal(convertSketchDimensionToCm('1.85', 'm'), 185);
  assert.equal(convertSketchDimensionToCm('120', 'cm'), 120);
  // Heurística cuando viene como número en metros o mm sin etiqueta
  assert.equal(convertSketchDimensionToCm(1.5, 'cm', true), 150);
  assert.equal(convertSketchDimensionToCm(2100, 'cm', true), 210);
  assert.equal(convertSketchDimensionToCm(0, 'cm', true), null);

  // Mapeo de tipos
  assert.equal(mapSketchTypeToLevantamientoTipo('Ventana proyectante', ''), 'Ventana Abatible / Proyección');
  assert.equal(mapSketchTypeToLevantamientoTipo('Puerta abatible', ''), 'Puerta');
  assert.equal(mapSketchTypeToLevantamientoTipo('Cancel de baño', 'OX'), 'Cancel / Otro');
  assert.equal(mapSketchTypeToLevantamientoTipo('Ventana', 'OO'), 'Ventana Fija');
  assert.equal(mapSketchTypeToLevantamientoTipo('Ventana', 'OX'), 'Ventana Corrediza');

  // Resultado completo normalizado
  const res = normalizeScannedSketchResult({
    tipo: 'Ventana Corrediza',
    hojas: 3,
    disposicionHojas: 'O-X-O',
    anchoCm: 2400, // el modelo devolvió mm por error -> debe corregirse a 240 cm
    altoCm: 1.2, // el modelo devolvió metros por error -> debe corregirse a 120 cm
    unidadDetectada: 'mm',
    area: 'Sala',
    notas: 'Con mosquitero en hoja central',
    confianza: 'alta',
  });

  assert.equal(res.tipo, 'Ventana Corrediza');
  assert.equal(res.hojas, 3);
  assert.equal(res.disposicionHojas, 'OXO');
  assert.equal(res.hojasCorredizas, 1);
  assert.equal(res.hojasFijas, 2);
  assert.equal(res.anchoCm, 240);
  assert.equal(res.altoCm, 120);
  assert.equal(res.area, 'Sala');
  assert.equal(res.confianza, 'alta');
  assert.ok(res.notasFormateadas.includes('O-X-O'));
  assert.ok(res.notasFormateadas.includes('1 corrediza (X)'));
  assert.ok(res.notasFormateadas.includes('2 fijas (O)'));
  assert.ok(SKETCH_SCANNER_OFFLINE_MESSAGE.toLowerCase().includes('internet'));
});

test('92. Ayuda y Preguntas Frecuentes: contiene exactamente las 5 preguntas clave y respuestas de taller', async () => {
  const { WORKSHOP_FAQ_ITEMS } = await import('../components/HelpFaqModal.tsx');

  assert.equal(WORKSHOP_FAQ_ITEMS.length, 5);
  assert.equal(WORKSHOP_FAQ_ITEMS[0].question, '¿Funciona sin internet?');
  assert.ok(WORKSHOP_FAQ_ITEMS[0].answer.includes('en plena obra aunque no tengas datos ni Wi-Fi'));

  assert.equal(WORKSHOP_FAQ_ITEMS[1].question, '¿Qué marcas y líneas incluye?');
  assert.ok(WORKSHOP_FAQ_ITEMS[1].answer.includes('Edición 2026–2027'));
  assert.ok(WORKSHOP_FAQ_ITEMS[1].answer.includes('Panorama, Cuprum, Indalum, EuroAlum, Alugama, Extrusiones Metálicas, Perfiletto y Herralum 2026'));

  assert.equal(WORKSHOP_FAQ_ITEMS[2].question, '¿Con qué precios cotiza?');
  assert.ok(WORKSHOP_FAQ_ITEMS[2].answer.includes('proveedor local'));

  assert.equal(WORKSHOP_FAQ_ITEMS[3].question, '¿Sirve para puertas y ventanas complejas?');
  assert.ok(WORKSHOP_FAQ_ITEMS[3].answer.includes('oscilobatientes'));

  assert.equal(WORKSHOP_FAQ_ITEMS[4].question, '¿Tengo que pagar cada mes a la fuerza?');
  assert.ok(WORKSHOP_FAQ_ITEMS[4].answer.includes('30 días ($369)'));
  assert.ok(WORKSHOP_FAQ_ITEMS[4].answer.includes('90 días ($989)'));
  assert.ok(WORKSHOP_FAQ_ITEMS[4].answer.includes('1 Año completo ($1,799 MXN)'));
});

test('93. EuroAlum 2500 (2 hojas, corte 45°): fórmulas oficiales de perfiles, vidrio y 12 escuadras', async () => {
  const { calcularDespiece } = await import('./alumineroLogic.ts');
  // 120 × 100 cm -> H = 1200 mm, V = 1000 mm
  const res = calcularDespiece({
    anchoCm: 120,
    altoCm: 100,
    cantidad: 1,
    linea: 'euroalum-2500',
    color: 'natural',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    puertaIntermedio: false,
    puertaEconomica: false,
    sentidoPuerta: 'der',
    invertido: false,
    tolerancias: { marcoH: 0, hojaV: 0, hojaH: 0, vidAncho: 0, vidAlto: 0 },
  });

  const findPerfil = (code: string) => res.perfiles.filter((p) => p.nombre.includes(code));
  // Riel 1695: H×2 = 120 cm, V×2 = 100 cm (45°)
  const rieles = findPerfil('1695');
  assert.equal(rieles.length, 2);
  assert.ok(rieles.some((p) => Math.abs(p.medidaCm - 120) < 0.01 && p.pzas === 2 && p.angulo === '45°'));
  assert.ok(rieles.some((p) => Math.abs(p.medidaCm - 100) < 0.01 && p.pzas === 2 && p.angulo === '45°'));

  // Hoja 1699: ((1200-4)/2)/10 = 59.8 cm ×4, (1000-63)/10 = 93.7 cm ×4 (45°)
  const hojas = findPerfil('1699');
  assert.equal(hojas.length, 2);
  assert.ok(hojas.some((p) => Math.abs(p.medidaCm - 59.8) < 0.01 && p.pzas === 4 && p.angulo === '45°'));
  assert.ok(hojas.some((p) => Math.abs(p.medidaCm - 93.7) < 0.01 && p.pzas === 4 && p.angulo === '45°'));

  // Traslape 1619: (1000-65)/10 = 93.5 cm ×2 (90°)
  const traslape = findPerfil('1619');
  assert.equal(traslape.length, 1);
  assert.ok(Math.abs(traslape[0].medidaCm - 93.5) < 0.01);
  assert.equal(traslape[0].pzas, 2);
  assert.equal(traslape[0].angulo, '90°');

  // Vidrio: ((1200-215)/2)/10 = 49.25 cm × (1000-170)/10 = 83.0 cm (2 pzas)
  assert.equal(res.vidrios.length, 1);
  assert.ok(Math.abs(res.vidrios[0].anchoCm - 49.25) < 0.01);
  assert.ok(Math.abs(res.vidrios[0].altoCm - 83.0) < 0.01);
  assert.equal(res.vidrios[0].pzas, 2);

  // 12 escuadras de unión 45° (4 marco + 8 hojas)
  const escuadras = res.herrajes.find((h) => h.nombre.toLowerCase().includes('escuadra'));
  assert.ok(escuadras);
  assert.equal(escuadras.cantidad, 12);
});

test('94. EuroAlum 2800 (2 hojas, 90°) y EuroAlum 3800 (2 hojas, 90°): fórmulas exactas de corte y vidrio', async () => {
  const { calcularDespiece } = await import('./alumineroLogic.ts');
  const baseInput = {
    anchoCm: 120,
    altoCm: 100,
    cantidad: 1,
    color: 'negro' as const,
    vidrio: 'claro6' as const,
    hojas: 2 as const,
    apertura: 'corrediza' as const,
    puertaIntermedio: false,
    puertaEconomica: false,
    sentidoPuerta: 'der' as const,
    invertido: false,
    tolerancias: { marcoH: 0, hojaV: 0, hojaH: 0, vidAncho: 0, vidAlto: 0 },
  };

  // --- EuroAlum 2800 ---
  const r2800 = calcularDespiece({ ...baseInput, linea: 'euroalum-2800' });
  const p28 = (code: string) => r2800.perfiles.find((p) => p.nombre.includes(code));
  assert.ok(Math.abs((p28('12150')?.medidaCm ?? 0) - 118.8) < 0.01);
  assert.equal(p28('12150')?.pzas, 1);
  assert.ok(Math.abs((p28('12151')?.medidaCm ?? 0) - 118.8) < 0.01);
  assert.equal(p28('12151')?.pzas, 1);
  assert.ok(Math.abs((p28('12152')?.medidaCm ?? 0) - 100) < 0.01);
  assert.equal(p28('12152')?.pzas, 2);
  assert.ok(Math.abs((p28('12153')?.medidaCm ?? 0) - 57.75) < 0.01);
  assert.equal(p28('12153')?.pzas, 4);
  assert.ok(Math.abs((p28('12154')?.medidaCm ?? 0) - 95.6) < 0.01);
  assert.equal(p28('12154')?.pzas, 2);
  assert.ok(Math.abs((p28('12155')?.medidaCm ?? 0) - 95.6) < 0.01);
  assert.equal(p28('12155')?.pzas, 2);
  assert.ok(r2800.perfiles.every((p) => p.angulo === '90°'));
  assert.ok(Math.abs(r2800.vidrios[0].anchoCm - 52.95) < 0.01);
  assert.ok(Math.abs(r2800.vidrios[0].altoCm - 87.0) < 0.01);
  assert.equal(r2800.vidrios[0].pzas, 2);

  // --- EuroAlum 3800 ---
  const r3800 = calcularDespiece({ ...baseInput, linea: 'euroalum-3800' });
  const p38 = (code: string) => r3800.perfiles.find((p) => p.nombre.includes(code));
  assert.ok(Math.abs((p38('12263')?.medidaCm ?? 0) - 117.5) < 0.01);
  assert.equal(p38('12263')?.pzas, 2);
  assert.ok(Math.abs((p38('12208')?.medidaCm ?? 0) - 100) < 0.01);
  assert.equal(p38('12208')?.pzas, 2);
  assert.ok(Math.abs((p38('12240')?.medidaCm ?? 0) - 54.9) < 0.01);
  assert.equal(p38('12240')?.pzas, 4);
  assert.ok(Math.abs((p38('12288')?.medidaCm ?? 0) - 93.2) < 0.01);
  assert.equal(p38('12288')?.pzas, 2);
  assert.ok(Math.abs((p38('12297')?.medidaCm ?? 0) - 93.2) < 0.01);
  assert.equal(p38('12297')?.pzas, 2);
  assert.ok(Math.abs((p38('12301')?.medidaCm ?? 0) - 120) < 0.01);
  assert.equal(p38('12301')?.pzas, 1);
  assert.ok(r3800.perfiles.every((p) => p.angulo === '90°'));
  assert.ok(Math.abs(r3800.vidrios[0].anchoCm - 50.1) < 0.01);
  assert.ok(Math.abs(r3800.vidrios[0].altoCm - 80.9) < 0.01);
  assert.equal(r3800.vidrios[0].pzas, 2);
});

test('95. Catálogo Oficial 2026–2027: 5 marcas oficiales, claves reales sin códigos ficticios y tablas EuroAlum', async () => {
  const {
    OFFICIAL_BRANDS_2026,
    OFFICIAL_CATALOG_2026,
    OFFICIAL_EUROALUM_CUT_TABLES,
    DEFAULT_CATALOG_VIGENCIA_LABEL,
    filterOfficialCatalog,
  } = await import('./officialCatalog2026.ts');
  const { CATALOGO_PERFILES } = await import('./alumineroLogic.ts');

  assert.equal(
    DEFAULT_CATALOG_VIGENCIA_LABEL,
    'Catálogos Oficiales Vigentes 2026 • Próxima Actualización Anual: 2027'
  );
  assert.equal(OFFICIAL_BRANDS_2026.length, 5);
  assert.equal(OFFICIAL_EUROALUM_CUT_TABLES.length, 3);

  // Claves clave presentes en OFFICIAL_CATALOG_2026
  const requiredClaves = [
    '39073',
    '73971',
    '69135',
    '67826',
    '628407',
    '13614',
    '1695',
    '12150',
    '12263',
    'A-2501',
    '6001',
    '68500',
    '10001',
    '2008',
    '138201700',
    '1068149079',
    '1305 Bacalar',
  ];
  for (const clave of requiredClaves) {
    assert.ok(
      OFFICIAL_CATALOG_2026.some((item) => item.clave === clave || item.clave.includes(clave)),
      `Falta clave oficial en catálogo 2026: ${clave}`
    );
  }

  // Búsqueda por marca y texto funciona incluyendo Perfileto/Perfiletto
  assert.ok(filterOfficialCatalog('perfiletto', '').length >= 15);
  assert.ok(filterOfficialCatalog('all', '12263').some((i) => i.clave === '12263'));
  assert.ok(filterOfficialCatalog('all', 'Bacalar').some((i) => i.brandId === 'herralum'));

  // Ninguna clave ficticia heredada debe existir en CATALOGO_PERFILES
  const allRuntimeClaves = CATALOGO_PERFILES.map((p) => p.codigoRef);
  for (const fake of ['PF-301', 'PF-302', 'PF-CB01', 'EU-3501', 'EU-7012', 'HER-1500', '2401', '1401']) {
    assert.ok(!allRuntimeClaves.includes(fake), `Se encontró clave ficticia residual: ${fake}`);
  }
});

test('96. normalizeCatalogVigenciaLabel conserva vigencia 2026–2027 por defecto y acepta edición de Admin', async () => {
  const { normalizeCatalogVigenciaLabel, DEFAULT_CATALOG_VIGENCIA_LABEL } = await import('./storageHelpers.ts');

  assert.equal(normalizeCatalogVigenciaLabel(''), DEFAULT_CATALOG_VIGENCIA_LABEL);
  assert.equal(normalizeCatalogVigenciaLabel('   '), DEFAULT_CATALOG_VIGENCIA_LABEL);
  assert.equal(
    normalizeCatalogVigenciaLabel('Catálogos Oficiales Vigentes 2027 • Próxima Actualización Anual: 2028'),
    'Catálogos Oficiales Vigentes 2027 • Próxima Actualización Anual: 2028'
  );
});

test('97. applyBulkExistenciasPriceAdjustment aplica incremento y descuento masivo sobre múltiples materiales y sincroniza herrajesPrecios', async () => {
  const {
    buildCompactExistenciasList,
    makeInventarioKey,
    resolveExistenciaUnitPrice,
    applyBulkExistenciasPriceAdjustment,
  } = await import('./alumineroLogic.ts');

  const kPerfil = makeInventarioKey('3', 'cabezal', 'natural', 'Perfileto');
  const herrajeId = HERRAJES_INVENTARIO_CATALOGO[0].id;
  const compactItems = buildCompactExistenciasList(
    { [kPerfil]: 4 },
    { [herrajeId]: 6 },
    [{ id: 'v-bulk-1', tipoNombre: 'Claro 6 mm', anchoCm: 260, altoCm: 180, cantidad: 3 }]
  );

  assert.equal(compactItems.length, 3);
  const perfilItem = compactItems.find((i) => i.tipo === 'perfil')!;
  const herrajeItem = compactItems.find((i) => i.tipo === 'herraje')!;
  const vidrioItem = compactItems.find((i) => i.tipo === 'vidrio')!;

  const baseCtx = {
    inventarioPreciosUnitarios: {
      [perfilItem.id]: 400,
      [vidrioItem.id]: 1000,
    },
    herrajesPrecios: {
      [herrajeId]: 200,
    },
  };

  assert.equal(resolveExistenciaUnitPrice(perfilItem, baseCtx).price, 400);
  assert.equal(resolveExistenciaUnitPrice(herrajeItem, baseCtx).price, 200);
  assert.equal(resolveExistenciaUnitPrice(vidrioItem, baseCtx).price, 1000);

  // Incremento masivo +10% sobre perfil y herraje
  const incRes = applyBulkExistenciasPriceAdjustment({
    selectedItems: [perfilItem, herrajeItem],
    mode: 'incremento',
    pct: 10,
    ctx: baseCtx,
  });
  assert.equal(incRes.updatedCount, 2);
  assert.equal(incRes.signedPct, 10);
  assert.equal(incRes.inventarioPreciosUnitarios[perfilItem.id], 440);
  assert.equal(incRes.inventarioPreciosUnitarios[herrajeItem.id], 220);
  assert.equal(incRes.herrajesPrecios[herrajeId], 220);
  assert.equal(incRes.inventarioPreciosUnitarios[vidrioItem.id], 1000);

  // Descuento masivo -15% sobre todos
  const discRes = applyBulkExistenciasPriceAdjustment({
    selectedItems: [perfilItem, herrajeItem, vidrioItem],
    mode: 'descuento',
    pct: 15,
    ctx: {
      inventarioPreciosUnitarios: incRes.inventarioPreciosUnitarios,
      herrajesPrecios: incRes.herrajesPrecios,
    },
  });
  assert.equal(discRes.updatedCount, 3);
  assert.equal(discRes.signedPct, -15);
  assert.equal(discRes.inventarioPreciosUnitarios[perfilItem.id], 374);
  assert.equal(discRes.inventarioPreciosUnitarios[herrajeItem.id], 187);
  assert.equal(discRes.herrajesPrecios[herrajeId], 187);
  assert.equal(discRes.inventarioPreciosUnitarios[vidrioItem.id], 850);

  // Tope máximo de descuento 90% (no permite precios negativos o cero)
  const clampedDisc = applyBulkExistenciasPriceAdjustment({
    selectedItems: [vidrioItem],
    mode: 'descuento',
    pct: 150,
    ctx: baseCtx,
  });
  assert.equal(clampedDisc.signedPct, -90);
  assert.equal(clampedDisc.inventarioPreciosUnitarios[vidrioItem.id], 100);
});

test('98. SKIN_VARIANTS_BY_SKIN define acabados descansados para Ejecutiva (4) e Industrial PRO (6)', async () => {
  const { SKIN_VARIANTS_BY_SKIN } = await import('./storageHelpers.ts');

  assert.deepEqual(
    SKIN_VARIANTS_BY_SKIN.ejecutiva.map((v) => ({ id: v.id, label: v.label })),
    [
      { id: 'default', label: 'Azul' },
      { id: 'naranja', label: 'Naranja' },
      { id: 'verde', label: 'Verde' },
      { id: 'negro_anodizado', label: 'Negro Anodizado' },
    ]
  );

  assert.deepEqual(
    SKIN_VARIANTS_BY_SKIN.industrial.map((v) => ({ id: v.id, label: v.label })),
    [
      { id: 'dorada', label: 'Oro' },
      { id: 'plateada', label: 'Plata' },
      { id: 'bronce', label: 'Bronce' },
      { id: 'default', label: 'Verde' },
      { id: 'champagne', label: 'Champagne' },
      { id: 'cristal_tintex', label: 'Cristal Tintex' },
    ]
  );

  for (const list of Object.values(SKIN_VARIANTS_BY_SKIN)) {
    for (const variant of list) {
      assert.match(variant.swatchBg, /^#[0-9A-Fa-f]{6}$/);
      assert.ok(!variant.swatchBg.includes('gradient'));
    }
  }
});

test('99. Versión centralizada APP_VERSION=1.0.40 sincronizada con public/sw.js con skipWaiting forzado en install y limpieza de cachés en activate', async () => {
  const { readFileSync } = await import('node:fs');
  const { APP_VERSION, APP_VERSION_LABEL } = await import('./alumineroLogic.ts');
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');

  const swSource = readFileSync('public/sw.js', 'utf8');
  assert.match(swSource, /const APP_VERSION\s*=\s*['"]1\.0\.41['"]/);
  assert.match(swSource, /const CACHE_NAME\s*=\s*`aluminero-pro-v\$\{APP_VERSION\}`/);

  // Verificar que install llama self.skipWaiting() para forzar actualización inmediata de cachés bloqueadas
  const installMatch = swSource.match(/self\.addEventListener\(\s*['"]install['"][\s\S]*?\n\}\);/);
  assert.ok(installMatch, 'Debe existir el evento install en public/sw.js');
  const installNoComments = installMatch[0].replace(/\/\/.*$/gm, '');
  assert.equal(
    /self\.skipWaiting\s*\(/.test(installNoComments),
    true,
    'install debe llamar self.skipWaiting() para forzar actualización inmediata'
  );

  // Verificar que activate limpia cachés antiguas, reclama clientes y message escucha SKIP_WAITING
  assert.match(swSource, /caches\.delete\(key\)/);
  assert.match(swSource, /self\.clients\.claim\(\)/);
  assert.match(swSource, /msg\.type === ['"]SKIP_WAITING['"][\s\S]*?self\.skipWaiting\(\)/);
});

test('100. analyzeHojaProfileWasteVsInventory detecta cobertura de inventario, alto desperdicio y stock en acabado alterno', async () => {
  const { analyzeHojaProfileWasteVsInventory } = await import('./modulacionLogic.ts');
  const { calcularDespiece } = await import('./alumineroLogic.ts');

  const d1 = calcularDespiece({
    linea: '3',
    anchoCm: 140,
    altoCm: 120,
    color: 'natural',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['3'].toleranciasDefault,
  });
  const d2 = calcularDespiece({
    linea: '3',
    anchoCm: 90,
    altoCm: 80,
    color: 'negro',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['3'].toleranciasDefault,
  });

  const partidas = [
    {
      id: 'p1',
      categoria: 'ventanas' as const,
      linea: '3' as const,
      area: 'Sala',
      etiqueta: 'V-1',
      anchoCm: 140,
      altoCm: 120,
      color: 'natural' as const,
      vidrio: 'claro6' as const,
      hojas: 2,
      apertura: 'corrediza' as const,
      sentidoPuerta: 'izq' as const,
      puertaIntermedio: false,
      puertaEconomica: false,
      invertido: false,
      cantidad: 1,
      modoPrecio: 'm2' as const,
      precioInput: 2600,
      cobrarMinM2: false,
      extraPct: 0,
      totalLinea: 4368,
      despiece: d1,
    },
    {
      id: 'p2',
      categoria: 'ventanas' as const,
      linea: '3' as const,
      area: 'Baño',
      etiqueta: 'V-2',
      anchoCm: 90,
      altoCm: 80,
      color: 'negro' as const,
      vidrio: 'claro6' as const,
      hojas: 2,
      apertura: 'corrediza' as const,
      sentidoPuerta: 'izq' as const,
      puertaIntermedio: false,
      puertaEconomica: false,
      invertido: false,
      cantidad: 1,
      modoPrecio: 'm2' as const,
      precioInput: 2600,
      cobrarMinM2: false,
      extraPct: 0,
      totalLinea: 2400,
      despiece: d2,
    },
  ];

  // Stock en inventario: cabezal y jamba 3" en natural (cubre V-1 y sirve como stock alterno para V-2 negro)
  const inventario: Record<string, number> = {
    '3__cabezal__natural': 3,
    '3__jamba__natural': 3,
    '3__riel__natural': 2,
  };

  const analysis = analyzeHojaProfileWasteVsInventory(partidas, inventario);
  assert.ok(analysis.grupos.length >= 6);
  assert.ok(analysis.tramosCubiertosInventario >= 3, 'Debe detectar cobertura de inventario para perfiles 3" natural');
  assert.ok(analysis.perfilesAltoDesperdicio.length > 0, 'Debe detectar perfiles con bajo aprovechamiento (<70%)');
  assert.equal(analysis.puedeOptimizarse, true);
  assert.ok(
    analysis.sugerencias.some((s) => s.id === 'inv-coverage'),
    'Debe sugerir aprovechar tramos existentes en bodega'
  );
  assert.ok(
    analysis.sugerencias.some((s) => s.id === 'alt-color-inventory'),
    'Debe detectar stock disponible en otro acabado dentro de Mi Inventario'
  );
  assert.ok(
    analysis.sugerencias.some((s) => s.id === 'fragmented-finishes'),
    'Debe detectar fragmentación de acabados (natural + negro) con bajo uso por barra'
  );
});

test('101. buildLeanFreeDeviceUpdatePayload respeta estrictamente las llaves permitidas por firestore.rules', async () => {
  const { buildLeanFreeDeviceUpdatePayload } = await import('./cloudSync.ts');
  const allowedKeys = new Set([
    'cliente',
    'tallerNombre',
    'nombreTaller',
    'tallerResponsable',
    'tallerWhatsapp',
    'ubicacion',
    'deviceLabel',
    'termsAcceptedAt',
    'preferredTheme',
    'preferredSkin',
    'preferredSkinVariant',
    'lastSeenAt',
    'ultimaConexion',
    'totalSessions',
    'totalMinutes',
    'activeDays',
    'updatedAt',
    'plan',
  ]);
  const payload = buildLeanFreeDeviceUpdatePayload({
    cliente: 'Taller El Maestro',
    tallerNombre: 'Taller El Maestro',
    tallerResponsable: 'Juan Pérez',
    tallerWhatsapp: '3312345678',
    ubicacion: 'Guadalajara, Jal.',
    deviceLabel: 'Teléfono Android',
    termsAcceptedAt: 1_765_000_000_000,
    lastSeenAt: 1_765_000_000_000,
    totalSessions: 3,
    totalMinutes: 12,
    activeDays: ['2026-11-26'],
  });
  for (const key of Object.keys(payload)) {
    assert.ok(allowedKeys.has(key), `Llave no permitida en update gratuito de Firestore: ${key}`);
  }
  assert.equal(payload.plan, 'gratis');
  assert.equal(payload.tallerNombre, 'Taller El Maestro');
});

test('102. AdminDashboardView consulta devices con getDocsFromServer + snapshot.size y App.tsx monitorea SW ready/waiting', async () => {
  const { readFileSync } = await import('node:fs');
  const adminSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminSrc, /getDocsFromServer\(collection\(db,\s*['"]devices['"]\)\)/);
  assert.match(adminSrc, /snapshot\.size/);
  assert.match(adminSrc, /Nube actualizada:/);

  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /navigator\.serviceWorker\.ready/);
  assert.match(appSrc, /reg\.waiting/);
  assert.match(appSrc, /SKIP_WAITING/);
  assert.match(appSrc, /controllerchange/);
  assert.match(appSrc, /¡Hay una nueva actualización disponible!/);
  assert.match(appSrc, /Actualizar ahora/);
  assert.match(appSrc, /Más tarde/);
});

test('103. Historial de sesiones y detección de dispositivo/navegador para colección usuarios', async () => {
  const {
    createSessionHistoryEntry,
    detectBrowserAndDeviceInfo,
    mergeSessionHistoryList,
  } = await import('./cloudSync.ts');

  const androidChrome = detectBrowserAndDeviceInfo(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/128.0.0.0 Mobile Safari/537.36'
  );
  assert.equal(androidChrome.dispositivo, 'Teléfono Android');
  assert.equal(androidChrome.navegador, 'Chrome');

  const winEdge = detectBrowserAndDeviceInfo(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36 Edg/128.0.0.0'
  );
  assert.equal(winEdge.dispositivo, 'PC Windows');
  assert.equal(winEdge.navegador, 'Edge');

  const baseTs = 1_765_000_000_000;
  const e1 = createSessionHistoryEntry(baseTs, androidChrome.label);
  const eDup = createSessionHistoryEntry(baseTs + 5_000, androidChrome.label);
  const e2 = createSessionHistoryEntry(baseTs + 60_000, winEdge.label);

  assert.match(e1.fecha, /^\d{2}\/\d{2}\/\d{4}$/);
  assert.match(e1.hora, /^\d{2}:\d{2}:\d{2}$/);

  let list = mergeSessionHistoryList([], e1, 30);
  list = mergeSessionHistoryList(list, eDup, 30);
  assert.equal(list.length, 1, 'Debe evitar duplicados dentro de la misma ventana de 20s');

  list = mergeSessionHistoryList(list, e2, 30);
  assert.equal(list.length, 2);

  // Tope máximo de 30 entradas para cumplir reglas de Firestore
  for (let i = 0; i < 40; i++) {
    list = mergeSessionHistoryList(
      list,
      createSessionHistoryEntry(baseTs + (i + 5) * 60_000, 'PC Windows · Chrome'),
      30
    );
  }
  assert.equal(list.length, 30);
});

test('104. public/sw.js usa CACHE_NAME unificado aluminero-pro-v1.0.40, limpia cachés en activate y ejecuta skipWaiting en install y SKIP_WAITING', async () => {
  const { readFileSync } = await import('node:fs');
  const swSrc = readFileSync('public/sw.js', 'utf8');

  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.match(swSrc, /const CACHE_NAME = `aluminero-pro-v\$\{APP_VERSION\}`;/);
  assert.doesNotMatch(swSrc, /CACHE_VERSION/, 'No deben quedar referencias sueltas a CACHE_VERSION');
  assert.match(swSrc, /keys\.filter\(\(key\) => key !== CACHE_NAME\)\.map\(\(key\) => caches\.delete\(key\)\)/);
  assert.match(swSrc, /self\.clients\.claim\(\)/);
  assert.match(swSrc, /msg\.type === 'SKIP_WAITING'[\s\S]*self\.skipWaiting\(\)/);

  // Verificar que install llama self.skipWaiting() para forzar renovación de cachés obsoletas
  const installBlockMatch = swSrc.match(/self\.addEventListener\('install'[\s\S]*?\n\}\);/);
  assert.ok(installBlockMatch, 'Debe existir listener install en sw.js');
  assert.match(
    installBlockMatch[0],
    /self\.skipWaiting\(\)/,
    'install debe llamar self.skipWaiting() para actualizar la caché de inmediato'
  );
});

test('105. Bloque 1 y 2: modal legal bloqueante, colección usuarios en Firestore/Admin y acceso Admin intacto', async () => {
  const { readFileSync } = await import('node:fs');

  const gateSrc = readFileSync('src/components/UnifiedWorkshopGateModal.tsx', 'utf8');
  assert.match(gateSrc, /He leído y acepto los Términos, Condiciones y Aviso de Privacidad/);
  assert.match(gateSrc, /blocking\s*=\s*false/);
  assert.match(gateSrc, /btn-gate-open-aviso-legal/);
  assert.match(gateSrc, /btn-gate-open-privacidad/);

  const cloudSrc = readFileSync('src/utils/cloudSync.ts', 'utf8');
  assert.match(cloudSrc, /setDoc\(doc\(db,\s*'usuarios',\s*effectiveUid\)/);
  assert.match(cloudSrc, /ultimaConexion\s*[:=]\s*serverTimestamp\(\)/);
  assert.match(cloudSrc, /getDocsFromServer\(collection\(db,\s*'usuarios'\)\)/);

  const adminSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminSrc, /fetchLiveCloudUsuariosFromServer/);
  assert.match(adminSrc, /Sincronizando nube\.\.\./);
  assert.match(adminSrc, /usuarios registrados/);
  assert.match(adminSrc, /admin-cloud-usuarios-section/);

  const rulesSrc = readFileSync('firestore.rules', 'utf8');
  assert.match(rulesSrc, /match \/usuarios\/\{uid\}/);
  assert.match(rulesSrc, /val is timestamp/);

  // Verificar que AdminGateModal sigue intacto con su acceso de administrador
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('144. Escáner IA solo guarda bosquejo técnico limpio, PDF e Interactivo con bloque bancario ocultable y Aprobación en 1 Toque, Serie 1400 Proyección 4 perfiles reales (4 tramos 6.10 m en 52x76.5 cm), Inicio limpio y SW v1.0.40', async () => {
  const { readFileSync } = await import('node:fs');
  const { APP_VERSION, APP_VERSION_LABEL, LINEAS_CONFIG } = await import('./alumineroLogic');
  const {
    buildCleanTechnicalSketchSvgDataUrl,
    isCleanTechnicalSketchDataUrl,
    sanitizePartidaFotoDataUrl,
  } = await import('./levantamientoSelection');
  const {
    buildApprovalWhatsappMessage,
    hasTallerBankData,
  } = await import('./presupuestoInteractivo');
  const {
    calcularModulacionCortes,
    formatResumenPerfilesCortes,
    optimizarTramos1D,
  } = await import('./modulacionLogic');

  // 1. Escáner IA nunca guarda la foto cruda de la libreta; genera únicamente bosquejo vectorial limpio sobre fondo blanco
  const cleanSketchUrl = buildCleanTechnicalSketchSvgDataUrl({
    anchoCm: 236,
    altoCm: 335,
    hojas: 'AI-AD',
    tipo: 'Ventana Abatible / Proyección',
    fijoSuperior: { activo: true, alto: 50, divisiones: 1 },
    hojasDetalle: [
      { tipo: 'AI', ancho: 146 },
      { tipo: 'AD', ancho: 90 },
    ],
    unit: 'cm',
  });
  assert.equal(isCleanTechnicalSketchDataUrl(cleanSketchUrl), true);
  const decodedSvg = decodeURIComponent(cleanSketchUrl);
  assert.match(decodedSvg, /fill="#FFFFFF"/);
  assert.match(decodedSvg, />O</);
  assert.match(decodedSvg, />AI</);
  assert.match(decodedSvg, />AD</);
  assert.match(decodedSvg, /236 cm/);
  assert.match(decodedSvg, /335 cm/);

  // Foto cruda de cámara/libreta de Escáner IA se bloquea automáticamente
  const fakeNotebookJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  assert.equal(isCleanTechnicalSketchDataUrl(fakeNotebookJpeg), false);
  assert.equal(sanitizePartidaFotoDataUrl(fakeNotebookJpeg, true), undefined);
  assert.equal(sanitizePartidaFotoDataUrl(cleanSketchUrl, true), cleanSketchUrl);

  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  assert.doesNotMatch(levSrc, /foto:\s*thumbDataUrl/);
  assert.match(levSrc, /buildCleanTechnicalSketchSvgDataUrl/);
  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /sanitizePartidaFotoDataUrl\(p\.foto,\s*p\.origenEscanerIa\)/);

  // 2. Bloque Datos Bancarios (oculto cuando vacío) + Aprobación Rápida en 1 Toque en PDF y Vista Interactiva
  assert.equal(hasTallerBankData({ banco: '', titularCuenta: '', clabeTarjeta: '' }), false);
  assert.equal(hasTallerBankData({ banco: 'BBVA', titularCuenta: '', clabeTarjeta: '' }), true);
  assert.equal(
    buildApprovalWhatsappMessage('COT-0108', 8450),
    '¡Hola! Ya revisé y apruebo la cotización Folio #COT-0108 por $8,450.00. Te envío mi comprobante de anticipo.'
  );

  const pdfSrc = readFileSync('src/utils/pdfExport.ts', 'utf8');
  assert.match(pdfSrc, /DATOS PARA DEPÓSITO \/ TRANSFERENCIA DE ANTICIPO/);
  assert.doesNotMatch(pdfSrc, /APROBACIÓN RÁPIDA EN 1 TOQUE/);
  assert.match(pdfSrc, /hasTallerBankData\(taller\)/);

  const interactiveSrc = readFileSync('src/components/PresupuestoInteractivoView.tsx', 'utf8');
  assert.match(interactiveSrc, /Datos para Depósito \/ Transferencia de Anticipo/);
  assert.match(interactiveSrc, /✅ Aprobar Presupuesto en 1 Toque/);
  assert.doesNotMatch(interactiveSrc, /Aún no has capturado tu Banco o CLABE/);

  const previewModalSrc = readFileSync('src/components/PdfPreviewModal.tsx', 'utf8');
  assert.match(previewModalSrc, /id="pdf-preview-datos-bancarios"/);
  assert.doesNotMatch(previewModalSrc, /id="pdf-preview-aprobacion-rapida"/);

  // 3. Serie 1400 Ventana Proyección 52 × 76.5 cm: estrictamente 4 perfiles reales con mosquitero (16 cortes, 4 tramos 6.10 m)
  const modProyMosq = calcularModulacionCortes({
    modeloId: 'win-proyeccion',
    conMosquitero: true,
    serieId: 'serie-1400',
    sublineaId: 'comercial-hermetica',
    anchoCm: 52,
    altoCm: 76.5,
    hojas: 1,
    distribucionHojas: 'P',
  });
  const distinctIdsMosq = [...new Set(modProyMosq.perfiles.map((p) => p.perfilId))];
  assert.deepEqual(distinctIdsMosq, [
    's1400_marco_1401',
    's1400_hoja_1402',
    's1400_junquillo_1405',
    'mosq_marco',
  ]);
  for (const row of modProyMosq.perfiles) {
    assert.equal(row.cantidad, 2, `Cada orientación de ${row.nombre} debe llevar exactamente 2 piezas`);
  }
  assert.equal(formatResumenPerfilesCortes(modProyMosq.perfiles), '4 perfiles distintos (16 cortes en total)');

  const optMosq = optimizarTramos1D({
    perfiles: modProyMosq.perfiles,
    lineaCompatible: '1400',
    colorCompatible: 'blanco',
  });
  assert.equal(optMosq.grupos.length, 4, 'Debe agrupar estrictamente 4 perfiles distintos');
  assert.equal(optMosq.tramos610Totales, 4, 'Ventana 52x76.5 cm con mosquitero debe requerir exactamente 4 tramos de 6.10 m, nunca 6');
  for (const g of optMosq.grupos) {
    assert.equal(g.tramos610Requeridos, 1, `Cada perfil (${g.perfilNombre}) cabe en 1 solo tramo de 6.10 m`);
  }

  // Sin mosquitero: estrictamente 3 perfiles reales (12 cortes, 3 tramos 6.10 m)
  const modProySinMosq = calcularModulacionCortes({
    modeloId: 'win-proyeccion',
    conMosquitero: false,
    serieId: 'serie-1400',
    sublineaId: 'comercial-hermetica',
    anchoCm: 52,
    altoCm: 76.5,
    hojas: 1,
    distribucionHojas: 'P',
  });
  assert.deepEqual([...new Set(modProySinMosq.perfiles.map((p) => p.perfilId))], [
    's1400_marco_1401',
    's1400_hoja_1402',
    's1400_junquillo_1405',
  ]);
  assert.equal(formatResumenPerfilesCortes(modProySinMosq.perfiles), '3 perfiles distintos (12 cortes)');
  const optSinMosq = optimizarTramos1D({
    perfiles: modProySinMosq.perfiles,
    lineaCompatible: '1400',
    colorCompatible: 'blanco',
  });
  assert.equal(optSinMosq.tramos610Totales, 3);

  const modViewSrc = readFileSync('src/components/ModulacionCortesView.tsx', 'utf8');
  assert.match(modViewSrc, /formatResumenPerfilesCortes\(effectivePerfiles\)/);
  assert.doesNotMatch(modViewSrc, />\s*Total perfiles\s*</);

  // 4. Inicio limpio: sin círculos blancos numerados en botones Básico y sin insignia verde "Invitado por:" en Inicio
  const menuSrc = readFileSync('src/components/MainMenuView.tsx', 'utf8');
  assert.doesNotMatch(menuSrc, /id="badge-menu-referred-by"/);
  assert.doesNotMatch(menuSrc, /stepBadgeTextClass/);
  assert.doesNotMatch(menuSrc, /w-6 h-6 rounded-full bg-white/);

  // 5. SW v1.0.40 y Reglas de Oro intactas
  const swText = readFileSync('public/sw.js', 'utf8');
  assert.match(swText, /const APP_VERSION = '1\.0\.41';/);
  const indexHtml = readFileSync('index.html', 'utf8');
  assert.match(indexHtml, /content="v1\.0\.41"/);
  assert.match(indexHtml, /href="\/manifest\.json\?v=1\.0\.41"/);
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('106. Acceso libre al inicio y disparador único del modal legal/registro al entrar a Cotización o Cortes', async () => {
  const { readFileSync } = await import('node:fs');
  const appSrc = readFileSync('src/App.tsx', 'utf8');
  const firebaseSrc = readFileSync('src/firebase.ts', 'utf8');

  // Sin bloqueo inicial al abrir la app
  assert.doesNotMatch(
    appSrc,
    /isStartupGateBlocking/,
    'No debe existir bloqueo inicial al abrir la aplicación'
  );
  assert.match(appSrc, /<UnifiedWorkshopGateModal[\s\S]*open=\{unifiedGateTarget !== null\}/);
  assert.match(appSrc, /<UnifiedWorkshopGateModal[\s\S]*blocking=\{false\}/);

  // Disparador en Cotización (Ventanas/Puertas, Hoja, Levantamiento) y Cortes (Modulación, Vidrio 2D)
  assert.match(appSrc, /requestActiveToolAccess\(\s*['"]hoja['"]/);
  assert.match(appSrc, /requestActiveToolAccess\(\s*['"]levantamiento['"]/);
  assert.match(appSrc, /requestActiveToolAccess\(\s*['"]modulacion['"]/);
  assert.match(appSrc, /requestActiveToolAccess\(\s*['"]vidrio['"]/);
  assert.match(appSrc, /'trabajo-ventanas'/);
  assert.match(appSrc, /'trabajo-puertas'/);

  // Google signInWithPopup + manejo de errores de ventana emergente intacto
  const authHelpersSrc = readFileSync('src/utils/firebaseAuthHelpers.ts', 'utf8');
  assert.match(firebaseSrc, /signInWithPopup\(auth,\s*provider\)/);
  assert.match(firebaseSrc, /formatFirebaseAuthError/);
  assert.match(authHelpersSrc, /auth\/popup-blocked/);
  assert.match(authHelpersSrc, /auth\/popup-closed-by-user/);
});

test('107. Google Auth sincrónico con signInWithPopup en onClick, respaldo exclusivo auth/popup-blocked, ● Nube Conectada y getDocs(devices)', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    formatFirebaseAuthError,
    shouldAdminFallbackToRedirect,
  } = await import('./firebaseAuthHelpers.ts');

  // Respaldo a signInWithRedirect ÚNICAMENTE para auth/popup-blocked (incluso en móvil/PWA)
  assert.equal(
    shouldAdminFallbackToRedirect({ code: 'auth/popup-blocked' }, { isMobileOrPwa: true }),
    true
  );
  assert.equal(
    shouldAdminFallbackToRedirect({ code: 'auth/popup-blocked' }, { isMobileOrPwa: false }),
    true
  );
  for (const nonRedirectCode of [
    'auth/popup-closed-by-user',
    'auth/cancelled-popup-request',
    'auth/unauthorized-domain',
    'auth/network-request-failed',
    'auth/operation-not-supported-in-this-environment',
    'auth/unknown',
  ]) {
    assert.equal(
      shouldAdminFallbackToRedirect({ code: nonRedirectCode }, { isMobileOrPwa: true }),
      false,
      `${nonRedirectCode} NO debe redirigir con signInWithRedirect`
    );
    assert.equal(
      formatFirebaseAuthError({ code: nonRedirectCode }).shouldFallbackToRedirect,
      false,
      `formatFirebaseAuthError(${nonRedirectCode}).shouldFallbackToRedirect debe ser false`
    );
  }
  assert.equal(
    formatFirebaseAuthError({ code: 'auth/popup-blocked' }).shouldFallbackToRedirect,
    true
  );

  // Verificar src/firebase.ts: sin rama móvil previa a signInWithPopup y respaldo exclusivo en auth/popup-blocked
  const firebaseSrc = readFileSync('src/firebase.ts', 'utf8');
  assert.doesNotMatch(firebaseSrc, /if\s*\(\s*isMobileOrStandalonePwa\(\)\s*\)/);
  assert.match(firebaseSrc, /export function connectGoogleAccountWithFallback\(\)/);
  assert.match(firebaseSrc, /if\s*\(\s*info\.code === 'auth\/popup-blocked'\s*\)/);

  // Verificar AdminDashboardView.tsx: handler sincrónico, signInWithPopup directo, ● Nube Conectada, getDocs(collection(db, 'devices'))
  const adminSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminSrc, /const handleToggleFirebaseGoogleAuth = \(\) => \{/);
  assert.match(adminSrc, /onClick=\{handleToggleFirebaseGoogleAuth\}/);
  assert.match(adminSrc, /const popupPromise = signInWithPopup\(auth,\s*provider\)/);
  assert.match(adminSrc, /if\s*\(\s*code === 'auth\/popup-blocked'\s*\)/);
  assert.match(adminSrc, /● Nube Conectada/);
  assert.match(adminSrc, /getDocs\(collection\(db,\s*'devices'\)\)/);

  // Verificar App.tsx: handleConnectGoogle sincrónico, signInWithPopup directo, ● Nube Conectada, getDocs(collection(db, 'devices'))
  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /const handleConnectGoogle = \(\) => \{/);
  assert.match(appSrc, /const popupPromise = signInWithPopup\(auth,\s*provider\)/);
  assert.match(appSrc, /if\s*\(\s*code === 'auth\/popup-blocked'\s*\)/);
  assert.match(appSrc, /● Nube Conectada/);
  assert.match(appSrc, /getDocs\(collection\(db,\s*'devices'\)\)/);

  // Verificar que los botones en TopBarAndDrawer y Modals muestran ● Nube Conectada
  const drawerSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.match(drawerSrc, /● Nube Conectada/);
  const modalsSrc = readFileSync('src/components/Modals.tsx', 'utf8');
  assert.match(modalsSrc, /● Nube Conectada/);

  // Verificar seguridad de Admin intacta
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('108. Top 3 materiales frecuentes en inicio, texto/subtítulo de Google y promo 3 días PRO por 3 referidos con caja de regalo', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    GOOGLE_CONNECT_CTA_LABEL,
    GOOGLE_CONNECT_BENEFIT_SUBTITLE,
    REFERRAL_3D_GIFT_TARGET,
    REFERRAL_3D_GIFT_DAYS,
    analyzeFrequentHistorialMaterials,
    countRegisteredReferralsForDevice,
    canShowFreeReferral3DaysPromo,
    isReferralGiftReadyToOpen,
    buildReferral3DaysInviteLink,
    buildReferral3DaysWhatsappUrl,
    buildReferral3DaysGiftLicense,
    isProActive,
  } = await import('./alumineroLogic.ts');

  // 1. Copy exacto del botón Google y subtítulo de respaldo en la nube
  assert.equal(GOOGLE_CONNECT_CTA_LABEL, 'Conectar con Google (Recomendado)');
  assert.equal(
    GOOGLE_CONNECT_BENEFIT_SUBTITLE,
    'Respalda tus cotizaciones y protege tu licencia PRO en la nube para no perder tus datos si cambias de celular o borras el navegador.'
  );

  // 2. Top 3 materiales más usados del historial + cotizaciones guardadas
  const frequent = analyzeFrequentHistorialMaterials(
    [
      { linea: '3', color: 'blanco', cantidad: 4, anchoCm: 150, altoCm: 120, referencia: 'Vidrio Filtrasol 6mm' },
      { linea: '3', color: 'blanco', cantidad: 2, anchoCm: 140, altoCm: 110, referencia: 'Vidrio Filtrasol 6mm' },
      { linea: '2', color: 'negro', cantidad: 3, anchoCm: 100, altoCm: 100, referencia: 'Vidrio claro 6mm' },
      { linea: 'esp', color: 'natural', cantidad: 1, anchoCm: 180, altoCm: 140, referencia: '' },
    ],
    [
      {
        materiales: [
          { nombre: 'Vidrio Templado 9mm', cantidad: 2, unidad: 'm2' },
        ],
      },
    ],
    3
  );
  assert.equal(frequent.length, 3);
  assert.equal(frequent[0].linea, '3');
  assert.equal(frequent[0].color, 'blanco');
  assert.equal(frequent[0].count, 6);
  assert.ok(frequent.some((f) => f.kind === 'vidrio' && /filtrasol/i.test(f.title)));
  assert.equal(analyzeFrequentHistorialMaterials([], [], 3).length, 0);

  // 3. Dinámica de 3 referidos -> 3 días PRO gratis (1 sola vez por ID de Equipo)
  assert.equal(REFERRAL_3D_GIFT_TARGET, 3);
  assert.equal(REFERRAL_3D_GIFT_DAYS, 3);

  assert.equal(canShowFreeReferral3DaysPromo(false, false), true);
  assert.equal(canShowFreeReferral3DaysPromo(true, false), false, 'Oculto si ya es PRO');
  assert.equal(canShowFreeReferral3DaysPromo(false, true), false, 'Oculto si ya canjeó su prueba de 3 días');

  const count = countRegisteredReferralsForDevice(
    'ALM-HOST1',
    [
      { referrerId: 'ALM-HOST1', referredDeviceId: 'ALM-COL1' },
      { referrerId: 'alm-host1', referredDeviceId: 'ALM-COL2' },
      { referrerId: 'ALM-HOST1', referredDeviceId: 'ALM-COL1' }, // duplicado
      { referrerId: 'ALM-HOST1', referredDeviceId: 'ALM-HOST1' }, // auto-referido
    ],
    [
      { deviceId: 'ALM-COL3', referredBy: 'ALM-HOST1' },
      { deviceId: 'ALM-COL2', referredBy: 'ALM-HOST1' }, // duplicado con local
    ]
  );
  assert.equal(count, 3);

  assert.equal(isReferralGiftReadyToOpen(2, false, false), false);
  assert.equal(isReferralGiftReadyToOpen(3, false, false), true);
  assert.equal(isReferralGiftReadyToOpen(3, true, false), false);
  assert.equal(isReferralGiftReadyToOpen(3, false, true), false);

  const inviteLink = buildReferral3DaysInviteLink('ALM-HOST1', 'https://alumineropro.pages.dev');
  assert.equal(inviteLink, 'https://alumineropro.pages.dev/?ref=ALM-HOST1');
  const waUrl = buildReferral3DaysWhatsappUrl('ALM-HOST1', 'Taller Norte', 'https://alumineropro.pages.dev');
  assert.match(waUrl, /^https:\/\/wa\.me\/\?text=/);
  assert.match(decodeURIComponent(waUrl), /ALM-HOST1/);

  const now = 1_780_000_000_000;
  const giftLic = buildReferral3DaysGiftLicense('ALM-HOST1', now);
  assert.equal(giftLic.active, true);
  assert.equal(giftLic.planCode, 'G');
  assert.equal(giftLic.expiresAt, now + 3 * 24 * 60 * 60 * 1000);
  assert.equal(isProActive(giftLic, now + 1000), true);
  assert.equal(isProActive(giftLic, now + 4 * 24 * 60 * 60 * 1000), false);

  // 4. Verificación en componentes de UI: Google button + subtítulo, Banner en Inicio y Menú, Modal de regalo y Admin intacto
  const gateSrc = readFileSync('src/components/UnifiedWorkshopGateModal.tsx', 'utf8');
  assert.match(gateSrc, /GOOGLE_CONNECT_CTA_LABEL/);
  assert.match(gateSrc, /GOOGLE_CONNECT_BENEFIT_SUBTITLE/);

  const drawerSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.match(drawerSrc, /GOOGLE_CONNECT_CTA_LABEL/);
  assert.match(drawerSrc, /GOOGLE_CONNECT_BENEFIT_SUBTITLE/);
  assert.match(drawerSrc, /ReferralPromoBanner/);
  assert.match(drawerSrc, /variant="drawer"/);

  const modalsSrc = readFileSync('src/components/Modals.tsx', 'utf8');
  assert.match(modalsSrc, /Conectar con Google \(Recomendado\)/);
  assert.match(modalsSrc, /Respalda tus cotizaciones y protege tu licencia PRO en la nube/);

  const mainMenuSrc = readFileSync('src/components/MainMenuView.tsx', 'utf8');
  assert.match(mainMenuSrc, /ReferralPromoBanner/);
  assert.match(mainMenuSrc, /variant="home"/);
  const invViewSrc = readFileSync('src/components/InventarioView.tsx', 'utf8');
  assert.match(invViewSrc, /acc-inv-top3-materiales/);

  const promoBannerSrc = readFileSync('src/components/ReferralPromoBanner.tsx', 'utf8');
  assert.match(promoBannerSrc, /Activa tus 3 Días PRO Gratis de bienvenida \(Sin costo\)/);
  assert.match(promoBannerSrc, /Invita a 3 colegas y gana \+5 días PRO extra/);
  assert.match(promoBannerSrc, /Compartir invitación por WhatsApp/);
  assert.match(promoBannerSrc, /de \{target\} invitados registrados/);

  const giftModalSrc = readFileSync('src/components/ReferralGiftRewardModal.tsx', 'utf8');
  assert.match(giftModalSrc, /¡Felicidades! Acabas de obtener 3 días gratis para usar la Versión PRO\./);
  assert.match(giftModalSrc, /Adquiere por lo menos el Plan de 30 Días PRO/);
  assert.match(giftModalSrc, /Ver planes y desbloquear recompensas/);
  assert.match(giftModalSrc, /Usar mis 3 días gratis ahora/);

  // 5. Verificar que Admin Login y SW v1.0.20 permanecen completamente intactos
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41'/);
  assert.match(swSrc, /aluminero-pro-v\$\{APP_VERSION\}/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('109. Prompt 1: Escáner IA de croquis (1024px JPEG 0.8 + mm JSON), Tramos de 6.10 ya acomodados y Notas Modo Lectura', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    stripBase64DataUrlPrefix,
    formatHojasDashed,
    normalizeScannedSketchResult,
  } = await import('./levantamientoLogic.ts');
  const {
    formatMmWithCommas,
    buildTramos610AcomodadosCards,
    buildDespieceTramos1D,
  } = await import('./modulacionLogic.ts');

  // 1. Limpieza de base64 (elimina prefijo data:image/jpeg;base64,)
  assert.equal(
    stripBase64DataUrlPrefix('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
    '/9j/4AAQSkZJRg=='
  );
  assert.equal(
    stripBase64DataUrlPrefix('  data:image/png;base64,iVBORw0KGgo=  '),
    'iVBORw0KGgo='
  );
  assert.equal(stripBase64DataUrlPrefix('ABC123=='), 'ABC123==');

  // 2. Normalización de distribución de hojas con guiones (O-X, X-O, O-X-O, X-X)
  assert.equal(formatHojasDashed('OX'), 'O-X');
  assert.equal(formatHojasDashed('x-o'), 'X-O');
  assert.equal(formatHojasDashed('OXO'), 'O-X-O');
  assert.equal(formatHojasDashed('X X'), 'X-X');
  assert.equal(formatHojasDashed('O'), 'O');

  // 3. Normalización de respuesta JSON estricta en milímetros desde Gemini Vision
  const normMm = normalizeScannedSketchResult({
    tipo: 'Ventana Corrediza',
    ancho: 1500,
    alto: 1200,
    hojas: 'O-X',
    unidadDetectada: 'mm',
    area: 'Sala',
    confianza: 'alta',
  });
  assert.equal(normMm.tipo, 'Ventana Corrediza');
  assert.equal(normMm.anchoMm, 1500);
  assert.equal(normMm.altoMm, 1200);
  assert.equal(normMm.anchoCm, 150);
  assert.equal(normMm.altoCm, 120);
  assert.equal(normMm.hojasDistribucion, 'O-X');
  assert.equal(normMm.disposicionHojas, 'OX');
  assert.equal(normMm.hojas, 2);

  // 4. Formato de milímetros con comas y construcción de tarjetas "✓ Tramos de 6.10 ya acomodados"
  assert.equal(formatMmWithCommas(1652), '1,652');
  assert.equal(formatMmWithCommas(4384), '4,384');

  const despiece = calcularDespiece({
    linea: '3',
    anchoCm: 120,
    altoCm: 100,
    color: 'natural',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 2,
    tolerancias: LINEAS_CONFIG['3'].toleranciasDefault,
  });
  const opt1D = buildDespieceTramos1D(despiece.perfiles, 'Ventana 120x100');
  assert.ok(opt1D.grupos.length > 0);

  const cards = buildTramos610AcomodadosCards(opt1D, { defaultAcabado: 'Natural' });
  assert.ok(cards.length > 0);
  const firstCard = cards[0];
  assert.match(firstCard.headerLeft, /· Natural$/);
  assert.match(firstCard.headerRight, /^\d+ barras? de 6\.10 m$/);
  assert.match(firstCard.subtitulo, /^\d+ piezas? · [\d,]+ mm netos · sobrante [\d,]+ mm$/);
  assert.ok(firstCard.barras.length >= 1);
  assert.match(firstCard.barras[0].resumenTexto, /^Barra 1: [\d +]+ · sobra [\d,]+ mm$/);
  assert.ok(
    firstCard.barras[0].piezas.every((p) => p.mm > 0 && p.widthPct > 0 && p.widthPct <= 100)
  );

  // 5. Verificación estática de requisitos clave en los archivos modificados
  const tramosCompSrc = readFileSync('src/components/Tramos610AcomodadosSection.tsx', 'utf8');
  assert.match(tramosCompSrc, /✓ Tramos de 6\.10 ya acomodados/);
  assert.match(tramosCompSrc, /#1b7a9c/);

  const serverSrc = readFileSync('server.ts', 'utf8');
  assert.match(serverSrc, /gemini-2\.5-flash/);
  assert.match(serverSrc, /responseMimeType:\s*'application\/json'/);
  assert.match(serverSrc, /base64Clean/);

  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  assert.match(levSrc, /maxWidth\s*=\s*1280/);
  assert.match(levSrc, /'image\/jpeg',\s*0\.8/);
  assert.match(levSrc, /stripBase64DataUrlPrefix/);
  assert.match(levSrc, /analyzeSketchWithGemini/);
  assert.doesNotMatch(levSrc, /fetch\(['"`]\/api\/scan-sketch/);
  assert.match(levSrc, /Tramos610AcomodadosSection/);
  assert.match(levSrc, /id="lv-hojas"/);

  const notasSrc = readFileSync('src/components/NotasAndCatalogoViews.tsx', 'utf8');
  assert.match(notasSrc, /Modo Lectura/);
  assert.match(notasSrc, /btn-notas-modo-lectura/);
  assert.match(notasSrc, /notas-modo-lectura-view/);

  const trabajoSrc = readFileSync('src/components/TrabajoView.tsx', 'utf8');
  assert.match(trabajoSrc, /Tramos610AcomodadosSection/);
  const hojaSrc = readFileSync('src/components/HojaCotizacionView.tsx', 'utf8');
  assert.match(hojaSrc, /Tramos610AcomodadosSection/);
  const modSrc = readFileSync('src/components/ModulacionCortesView.tsx', 'utf8');
  assert.match(modSrc, /Tramos610AcomodadosSection/);

  // 6. Reglas de oro intactas: SW v1.0.20 y Admin Login sin tocar
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41'/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('110. Prompt 2: Carátulas plastas (9 combinaciones), 7 personajes transparentes, Firma Portal, Contrato Tabs, Semáforo de Margen PRO y Admin Activos Ahora + getDocsFromServer', async () => {
  const { readFileSync } = await import('node:fs');
  const { computeMarginTrafficLight, computeActiveDevicesMetrics } = await import(
    './marginTrafficLight.ts'
  );

  // 1. Semáforo de Margen — lógica pura y umbrales exactos (<18% rojo, 18%-29.9% amarillo, >=30% verde)
  const loss = computeMarginTrafficLight({ precioCliente: 1000, costoBase: 1200 });
  assert.equal(loss.status, 'rojo');
  assert.equal(loss.label, 'Muy por debajo del margen');
  assert.equal(loss.gananciaNeta, -200);

  const low = computeMarginTrafficLight({ precioCliente: 1000, costoBase: 880 }); // 12%
  assert.equal(low.status, 'rojo');
  assert.equal(low.label, 'Muy por debajo del margen');

  const midLow = computeMarginTrafficLight({ precioCliente: 1000, costoBase: 820 }); // 18%
  assert.equal(midLow.status, 'amarillo');
  assert.equal(midLow.label, 'Un poco por debajo');

  const midHigh = computeMarginTrafficLight({ precioCliente: 1000, costoBase: 701 }); // 29.9%
  assert.equal(midHigh.status, 'amarillo');
  assert.equal(midHigh.label, 'Un poco por debajo');

  const okExact = computeMarginTrafficLight({
    precioCliente: 1000,
    costoBase: 600,
    flete: 50,
    herrajesExtra: 50,
  }); // 30%
  assert.equal(okExact.status, 'verde');
  assert.equal(okExact.label, 'Cumples tu margen');
  assert.equal(okExact.gananciaNeta, 300);

  // 2. Métricas de Actividad en Tiempo Real (Activos ahora: 15m, 24h, 7d, 30d y 24 barras min 6%)
  const now = Date.UTC(2026, 10, 27, 12, 0, 0);
  const metrics = computeActiveDevicesMetrics(
    [
      { lastSeenAt: now - 5 * 60 * 1000 }, // 5 min ago -> 15m, 24h, 7d, 30d
      { lastSeenAt: now - 2 * 60 * 60 * 1000 }, // 2h ago -> 24h, 7d, 30d
      { lastSeenAt: now - 3 * 24 * 60 * 60 * 1000 }, // 3d ago -> 7d, 30d
      { lastSeenAt: now - 20 * 24 * 60 * 60 * 1000 }, // 20d ago -> 30d
      { lastSeenAt: now - 45 * 24 * 60 * 60 * 1000 }, // 45d ago -> none
    ],
    now
  );
  assert.equal(metrics.activos15m, 1);
  assert.equal(metrics.activos24h, 2);
  assert.equal(metrics.activos7d, 3);
  assert.equal(metrics.activos30d, 4);
  assert.equal(metrics.hourly24.length, 24);
  assert.ok(metrics.hourly24.every((b) => b.heightPct >= 6 && b.heightPct <= 100));

  // 3. Carátulas descansadas (CSS variables unificadas + acabados de aluminio)
  const cssSrc = readFileSync('src/index.css', 'utf8');
  assert.match(cssSrc, /--sk-bg:\s*#0f1218;/);
  assert.match(cssSrc, /--sk-hero:\s*#9e2a2b;/);
  assert.match(cssSrc, /--sk-hero:\s*#3b6ef5;/);
  assert.match(cssSrc, /--sk-hero:\s*#2e8b57;/);
  assert.match(cssSrc, /--sk-accent:\s*#d96b27;/);
  assert.match(cssSrc, /--sk-accent:\s*#c59638;/);
  assert.match(cssSrc, /--sk-accent:\s*#94a3b8;/);
  assert.match(cssSrc, /--sk-accent:\s*#a46b3e;/);
  assert.match(cssSrc, /#btn-floating-assistant/);

  // 4. 7 Personajes Asistentes + Switch + Keys
  const charSrc = readFileSync('src/components/AssistantCharacters.tsx', 'utf8');
  for (const id of ['robot', 'gatito', 'perrito', 'puerquito', 'gallito', 'castor', 'buho']) {
    assert.ok(charSrc.includes(`'${id}'`), `Debe existir el personaje ${id}`);
  }
  assert.match(charSrc, /aluminero-avatar-visible/);
  assert.match(charSrc, /aluminero-avatar-pos/);

  const drawerSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.match(drawerSrc, /Mostrar personaje asistente/);
  assert.match(drawerSrc, /4 acabados: Azul, Naranja, Verde y Negro Anodizado/);
  assert.match(drawerSrc, /rounded-full/);

  // 5. Modal de Firma con createPortal y orden de botones Aplicar -> Limpiar -> Cancelar
  const sigSrc = readFileSync('src/components/SignaturePadModal.tsx', 'utf8');
  assert.match(sigSrc, /createPortal\(/);
  const idxApply = sigSrc.indexOf('id="btn-signature-apply"');
  const idxClear = sigSrc.indexOf('id="btn-signature-clear"');
  const idxCancel = sigSrc.indexOf('id="btn-signature-cancel"');
  assert.ok(idxApply > 0 && idxClear > idxApply && idxCancel > idxClear);

  // 6. ContratoModal con pestañas Vista Documento y Vista PDF
  const contratoSrc = readFileSync('src/components/ContratoModal.tsx', 'utf8');
  assert.match(contratoSrc, /Vista Documento/);
  assert.match(contratoSrc, /Vista PDF/);
  assert.match(contratoSrc, /buildPdfContratoServicioFile/);

  // 7. Semáforo de Margen 100% oculto en Gratis (PRO/Admin only)
  const marginCardSrc = readFileSync('src/components/MarginTrafficLightCard.tsx', 'utf8');
  assert.match(marginCardSrc, /if\s*\(!props\.proActive\s*&&\s*!props\.isAdmin\)\s*\{\s*return\s+null;\s*\}/);

  // 8. AdminDashboardView con getDocsFromServer(collection(db, 'usuarios')) + snapshot.size + EN LÍNEA AHORA
  const adminDashSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminDashSrc, /getDocsFromServer\(collection\(db,\s*'usuarios'\)\)/);
  assert.match(adminDashSrc, /snapshot\.size/);
  assert.match(adminDashSrc, /EN LÍNEA AHORA/);
  assert.match(adminDashSrc, /Total Registrados/);
  assert.match(adminDashSrc, /Versión Gratuita/);
});

test('111. Botón de tema en TopBar, Acordeones desplegables y Dibujo digitalizado con selección múltiple para cortes 6.10 m', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    parseHojasBlueprint,
    formatCotaMedida,
    syncSelectedPiezaIds,
    togglePiezaSelection,
    toggleSelectAllPiezas,
    filterSelectedPiezasForCut,
  } = await import('./levantamientoSelection.ts');

  // 1. Parseo de plano digitalizado (X corrediza con flecha, O fija, puerta/abatible)
  const ox = parseHojasBlueprint('O-X', 'Ventana Corrediza');
  assert.equal(ox.length, 2);
  assert.equal(ox[0].code, 'O');
  assert.equal(ox[1].code, 'X');
  assert.equal(ox[1].arrowDir, 'left');

  const xo = parseHojasBlueprint('X-O', 'Ventana Corrediza');
  assert.equal(xo[0].code, 'X');
  assert.equal(xo[0].arrowDir, 'right');
  assert.equal(xo[1].code, 'O');

  const oxo = parseHojasBlueprint('O-X-O', 'Ventana Corrediza');
  assert.equal(oxo.length, 3);
  assert.deepEqual(oxo.map((l) => l.code), ['O', 'X', 'O']);

  const fija = parseHojasBlueprint('', 'Ventana Fija');
  assert.deepEqual(fija.map((l) => l.code), ['O']);

  const puerta = parseHojasBlueprint('', 'Puerta');
  assert.deepEqual(puerta.map((l) => l.code), ['A']);

  // 2. Formato limpio de cotas de plano
  assert.equal(formatCotaMedida(132, 'cm'), '132 cm');
  assert.equal(formatCotaMedida(147.9, 'cm'), '147.9 cm');
  assert.equal(formatCotaMedida(150, 'mm'), '1,500 mm');
  assert.equal(formatCotaMedida(132, 'm'), '1.32 m');

  // 3. Selección múltiple y filtrado para tramos de 6.10 m
  const mockPiezas = [
    {
      id: 'p1',
      tipo: 'Ventana Corrediza',
      area: 'Sala',
      anchoCm: 132,
      altoCm: 147.9,
      cant: 1,
      hojas: 'O-X',
      notas: '',
      foto: '',
    },
    {
      id: 'p2',
      tipo: 'Ventana Corrediza',
      area: 'Recámara',
      anchoCm: 180,
      altoCm: 120,
      cant: 1,
      hojas: 'O-X-O',
      notas: '',
      foto: '',
    },
  ];
  let sel = syncSelectedPiezaIds(['p1'], mockPiezas, ['p2']);
  assert.deepEqual(sel, ['p1', 'p2']);

  sel = togglePiezaSelection(sel, 'p1');
  assert.deepEqual(sel, ['p2']);
  assert.deepEqual(
    filterSelectedPiezasForCut(mockPiezas, sel).map((p) => p.id),
    ['p2']
  );

  // Seleccionar todas / Ninguna
  sel = toggleSelectAllPiezas(sel, mockPiezas);
  assert.deepEqual(sel, ['p1', 'p2']);
  sel = toggleSelectAllPiezas(sel, mockPiezas);
  assert.deepEqual(sel, []);
  assert.equal(filterSelectedPiezasForCut(mockPiezas, sel).length, 0);

  // 4. Botón directo de tema claro/oscuro en TopBar conectado en App.tsx
  const topBarSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.match(topBarSrc, /id="btn-top-theme-toggle"/);
  assert.match(topBarSrc, /onToggleTheme\?: \(\) => void/);
  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /onToggleTheme=\{handleToggleTheme\}/);

  // 5. Acordeones desplegables en Levantamiento Rápido, Hoja y Trabajo + Dibujo SVG + selección múltiple
  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  assert.match(levSrc, /id="acc-lev-scanner"/);
  assert.match(levSrc, /📷 Escáner de Croquis con IA/);
  assert.match(levSrc, /Toca para escanear dibujo con cámara o foto/);
  assert.match(levSrc, /id="acc-lev-manual"/);
  assert.match(levSrc, /Captura tipo, ancho, alto y acabado/);
  assert.match(levSrc, /id="acc-lev-piezas"/);
  assert.match(levSrc, /id="btn-lev-select-all-cut"/);
  assert.match(levSrc, /id="acc-lev-tramos-610"/);
  assert.match(levSrc, /DigitalWindowDrawingSvg/);
  assert.match(levSrc, /filterSelectedPiezasForCut/);

  const hojaSrc = readFileSync('src/components/HojaCotizacionView.tsx', 'utf8');
  assert.match(hojaSrc, /CollapsibleAccordion/);
  assert.match(hojaSrc, /id="acc-hoja-cliente"/);
  assert.match(hojaSrc, /id="acc-hoja-condiciones"/);

  const trabajoSrc = readFileSync('src/components/TrabajoView.tsx', 'utf8');
  assert.match(trabajoSrc, /CollapsibleAccordion/);
  assert.match(trabajoSrc, /id="acc-trabajo-tramos-610"/);

  // 6. Reglas de oro: SW sincronizado en 1.0.20 y Admin Login intacto
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41'/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('112. Avatares 3D con halo azul/cobre, animaciones reactivas, Web Audio API, silencio en selector y enlace de selección múltiple 6.10 m', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    computeDragTiltDegrees,
    getCharacterQuickGreeting,
    getCharacterCelebrationText,
    playAssistantSound,
    AVATAR_SOUND_KEY,
    ASSISTANT_CELEBRATE_EVENT_NAME,
  } = await import('./assistantEffects.ts');

  // 1. Física pura de inclinación al arrastrar (dirección y límite [-22°, +22°])
  assert.equal(computeDragTiltDegrees(0, 0), 0);
  assert.ok(computeDragTiltDegrees(8, 0) > 0, 'Debe inclinarse a la derecha');
  assert.ok(computeDragTiltDegrees(-8, 0) < 0, 'Debe inclinarse a la izquierda');
  assert.equal(computeDragTiltDegrees(120, 50), 22);
  assert.equal(computeDragTiltDegrees(-120, -50), -22);

  // 2. Saludos y mensajes de celebración para los 5 personajes principales
  const mainChars = ['gatito', 'perrito', 'gallito', 'puerquito', 'robot'] as const;
  for (const id of mainChars) {
    assert.ok(getCharacterQuickGreeting(id).length > 8);
    assert.ok(getCharacterCelebrationText(id, 'piece').length > 8);
    assert.ok(getCharacterCelebrationText(id, 'quote').length > 8);
    // Silenciado explícitamente nunca reproduce ni lanza excepción
    assert.equal(playAssistantSound(id, 'tap', false), false);
    assert.equal(playAssistantSound(id, 'drop', false), false);
    assert.equal(playAssistantSound(id, 'celebrate', false), false);
  }
  assert.equal(AVATAR_SOUND_KEY, 'aluminero-avatar-sound');
  assert.equal(ASSISTANT_CELEBRATE_EVENT_NAME, 'aluminero:assistant-celebrate');

  // 3. Robot 3D azul oficial (/avatars/robot.png) + avatares PNG transparentes desde /avatars/*.png + sombra de contacto y destellos
  const charSrc = readFileSync('src/components/AssistantCharacters.tsx', 'utf8');
  assert.match(charSrc, /\/avatars\/robot\.png/);
  assert.match(charSrc, /\/avatars\/gatito\.png/);
  assert.match(charSrc, /\/avatars\/perrito\.png/);
  assert.match(charSrc, /\/avatars\/puerquito\.png/);
  assert.match(charSrc, /\/avatars\/gallito\.png/);
  assert.match(charSrc, /drop-shadow\(0 8px 12px rgba\(0,0,0,0\.48\)\)/);
  assert.match(charSrc, /assistant-sparkles/);

  // 4. Audio MP3 real para los personajes (gato, perro, gallo, cerdo, robot)
  const fxSrc = readFileSync('src/utils/assistantEffects.ts', 'utf8');
  assert.match(fxSrc, /gato-miau\.mp3/);
  assert.match(fxSrc, /perro\.mp3/);
  assert.match(fxSrc, /gallo\.mp3/);
  assert.match(fxSrc, /cerdo\.mp3/);
  assert.match(fxSrc, /robot\.mp3/);

  // 5. Interactividad en FloatingAssistant + switch de sonido en SideDrawer + celebración en App y Levantamiento
  const floatSrc = readFileSync('src/components/FloatingAssistant.tsx', 'utf8');
  assert.match(floatSrc, /AVATAR_POS_KEY/);
  assert.match(floatSrc, /computeDragTiltDegrees/);
  assert.match(floatSrc, /assistant-drop-bounce/);
  assert.match(floatSrc, /assistant-celebrate-jump/);
  assert.match(floatSrc, /assistant-idle-float/);
  assert.match(floatSrc, /playAssistantSound/);

  const drawerSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.match(drawerSrc, /id="btn-drawer-avatar-sound-switch"/);
  assert.match(drawerSrc, /saveAvatarSoundEnabled/);

  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  assert.match(levSrc, /filterSelectedPiezasForCut/);
  assert.match(levSrc, /dispatchAssistantCelebrate\('piece'\)/);

  // 6. Login del administrador intacto
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('113. Prompt 2: Ajuste de precios de un golpe (%) con filtro por acabado, confirmación y Deshacer + Generador de Publicidad + SW v1.0.5', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    ACABADOS_AJUSTE_OPTIONS,
    applyOneShotPriceAdjustment,
    buildBulkAdjustmentConfirmMessage,
    generateWorkshopAds,
    getAcabadoCurrentPrice,
    PUBLICIDAD_SERVICIOS,
    restoreUndoSnapshot,
  } = await import('./tallerTools.ts');
  const { APP_VERSION, APP_VERSION_LABEL } = await import('./alumineroLogic.ts');

  // 1. Opciones de acabado/color y confirmación segura
  assert.ok(ACABADOS_AJUSTE_OPTIONS.some((o) => o.id === 'todos'));
  assert.ok(ACABADOS_AJUSTE_OPTIONS.some((o) => o.id === 'blanco'));
  assert.ok(ACABADOS_AJUSTE_OPTIONS.some((o) => o.id === 'natural'));
  assert.ok(ACABADOS_AJUSTE_OPTIONS.some((o) => o.id === 'negro'));
  assert.ok(ACABADOS_AJUSTE_OPTIONS.some((o) => o.id === 'champagne'));

  const confirmMsg = buildBulkAdjustmentConfirmMessage(10, 'todos', 'aluminio');
  assert.match(confirmMsg, /¿Seguro que deseas ajustar todos los precios seleccionados/);
  assert.match(confirmMsg, /\+10%/);

  // 2. Ajuste masivo sobre TODOS los perfiles (+10%) y Deshacer exacto
  const baseSnapshot = {
    precioListaTramo: 680,
    tarifasBase: { '2': 1800, '3': 2200 },
    rellenoPreciosM2: { 'flot-claro__6': 650 },
    herrajesPrecios: { 'ref-her-carr3': 85 },
    preciosPorAcabado: { blanco: 760 },
  };
  const allRes = applyOneShotPriceAdjustment({
    pct: 10,
    acabadoFilter: 'todos',
    category: 'aluminio',
    tallerSnapshot: baseSnapshot,
  });
  assert.equal(allRes.nextPatch.precioListaTramo, 748);
  assert.equal(allRes.nextPatch.tarifasBase?.['2'], 1980);
  assert.equal(allRes.nextPatch.tarifasBase?.['3'], 2420);
  assert.equal(allRes.nextPatch.preciosPorAcabado?.blanco, 836);
  assert.equal(allRes.formattedPct, '+10%');

  const restoredAll = restoreUndoSnapshot(allRes.undoSnapshot);
  assert.equal(restoredAll.precioListaTramo, 680);
  assert.equal(restoredAll.tarifasBase?.['2'], 1800);
  assert.equal(restoredAll.preciosPorAcabado?.blanco, 760);

  // 3. Ajuste filtrado a un Acabado específico (Blanco -5%) sin tocar el precio base ni otros colores
  const finishRes = applyOneShotPriceAdjustment({
    pct: -5,
    acabadoFilter: 'blanco',
    category: 'aluminio',
    tallerSnapshot: baseSnapshot,
  });
  assert.equal(finishRes.nextPatch.precioListaTramo, undefined);
  assert.equal(finishRes.nextPatch.preciosPorAcabado?.blanco, 722);
  assert.equal(finishRes.updatedCount, 1);
  assert.equal(
    getAcabadoCurrentPrice('blanco', 680, finishRes.nextPatch.preciosPorAcabado),
    722
  );
  const restoredFinish = restoreUndoSnapshot(finishRes.undoSnapshot);
  assert.equal(restoredFinish.preciosPorAcabado?.blanco, 760);

  // 4. Generador de Publicidad para tu Taller (5 servicios exactos + 2 textos + URLs WhatsApp)
  assert.deepEqual(
    PUBLICIDAD_SERVICIOS.map((s) => s.label),
    [
      'Ventanas de aluminio',
      'Puertas y zaguanes',
      'Canceles de baño (templado/acrílico)',
      'Domos y techumbres',
      'Mosquiteros / Reparaciones',
    ]
  );

  for (const srv of PUBLICIDAD_SERVICIOS) {
    const ads = generateWorkshopAds({
      servicio: srv.id,
      ciudadZona: 'Cuautla, Morelos y alrededores',
      telefono: '735 555 0199',
      tallerNombre: 'Aluminios del Sur',
    });
    assert.ok(ads.facebookMarketplaceText.includes('Cuautla, Morelos y alrededores'));
    assert.ok(ads.facebookMarketplaceText.includes('735 555 0199'));
    assert.ok(ads.facebookMarketplaceText.includes('medidas a la orden'));
    assert.ok(ads.facebookMarketplaceText.toLowerCase().includes('cotización sin compromiso'));
    assert.ok(ads.whatsappStatusText.includes('Cuautla, Morelos y alrededores'));
    assert.ok(ads.whatsappStatusText.includes('735 555 0199'));
    assert.ok(ads.whatsappStatusText.length < ads.facebookMarketplaceText.length);
    assert.ok(ads.whatsappShareUrlFb.startsWith('https://wa.me/?text='));
    assert.ok(ads.whatsappShareUrlStatus.startsWith('https://wa.me/?text='));
  }

  // 5. Verificación UI y versión v1.0.20 + TopBar toggle + Admin Login intacto
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');

  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41'/);

  const tallerSrc = readFileSync('src/components/TallerView.tsx', 'utf8');
  assert.match(tallerSrc, /⚡ Ajuste de precios de un golpe \(%\)/);
  assert.match(tallerSrc, /id="sel-bulk-acabado"/);
  assert.match(tallerSrc, /id="bulk-adjust-confirm-box"/);
  assert.match(tallerSrc, /id="btn-undo-bulk-pct"/);
  assert.match(tallerSrc, /PublicidadTallerCard/);

  const pubSrc = readFileSync('src/components/PublicidadTallerCard.tsx', 'utf8');
  assert.match(pubSrc, /📢 Publicidad para tu Taller/);
  assert.match(pubSrc, /✓ Copiado/);
  assert.match(pubSrc, /Compartir directo en WhatsApp/);
  assert.doesNotMatch(pubSrc, /window\.open\(/);
  assert.doesNotMatch(pubSrc, /window\.confirm\(/);

  const topBarSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.match(topBarSrc, /id="btn-top-theme-toggle"/);

  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('114. Rediseño visual descansado de carátulas + 3 acabados de aluminio + búsqueda con debounce y filtro de material/serie en CatalogoView + SW v1.0.6', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    CATALOG_MATERIAL_SERIES_OPTIONS,
    filterOfficialCatalogAdvanced,
  } = await import('./catalogFilterHelpers.ts');
  const {
    SKIN_VARIANTS_BY_SKIN,
    normalizeSkinVariantForSkin,
  } = await import('./storageHelpers.ts');
  const { APP_VERSION } = await import('./alumineroLogic.ts');

  // 1. Filtro avanzado por tipo de material o serie en CatalogoView
  assert.ok(CATALOG_MATERIAL_SERIES_OPTIONS.length >= 6);
  const euroItems = filterOfficialCatalogAdvanced({
    brandId: 'all',
    query: '',
    materialSeries: 'euroalum-espanola',
  });
  assert.ok(euroItems.length > 0, 'Debe retornar perfiles EuroAlum / Española');

  const cancelItems = filterOfficialCatalogAdvanced({
    brandId: 'all',
    query: '',
    materialSeries: 'puertas-canceles',
  });
  assert.ok(cancelItems.length > 0, 'Debe retornar puertas y canceles de baño');

  const herrajesItems = filterOfficialCatalogAdvanced({
    brandId: 'all',
    query: '',
    materialSeries: 'herrajes-viniles',
  });
  assert.ok(herrajesItems.length > 0, 'Debe retornar herrajes y viniles');

  const queryAndSeries = filterOfficialCatalogAdvanced({
    brandId: 'all',
    query: '12263',
    materialSeries: 'euroalum-espanola',
  });
  assert.ok(queryAndSeries.some((it) => it.clave === '12263'));

  // 2. Nuevos acabados de aluminio en SKIN_VARIANTS_BY_SKIN y normalización
  assert.equal(SKIN_VARIANTS_BY_SKIN.ejecutiva.length, 4);
  assert.equal(SKIN_VARIANTS_BY_SKIN.industrial.length, 6);
  assert.equal(normalizeSkinVariantForSkin('ejecutiva', 'negro_anodizado'), 'negro_anodizado');
  assert.equal(normalizeSkinVariantForSkin('industrial', 'champagne'), 'champagne');
  assert.equal(normalizeSkinVariantForSkin('industrial', 'cristal_tintex'), 'cristal_tintex');

  // 3. Variables CSS descansadas y los 3 nuevos acabados exactos en src/index.css
  const cssSrc = readFileSync('src/index.css', 'utf8');
  for (const hex of [
    '#0f1218',
    '#181d27',
    '#3b6ef5',
    '#e07a3c',
    '#0d1726',
    '#132136',
    '#eab354',
    '#9e2a2b',
    '#0e1420',
    '#121316',
    '#d96b27',
    '#101614',
    '#2e8b57',
    '#0b0c0e',
    '#14161a',
    '#cbd5e1',
    '#c59638',
    '#11141a',
    '#94a3b8',
    '#131211',
    '#a46b3e',
    '#101513',
    '#3d8b5e',
    '#131315',
    '#cbb692',
    '#0e1518',
    '#14967f',
  ]) {
    assert.ok(cssSrc.includes(hex), `src/index.css debe incluir el tono exacto ${hex}`);
  }
  assert.match(cssSrc, /border-left:\s*3px solid var\(--sk-accent/);
  assert.match(cssSrc, /border:\s*1\.5px solid var\(--sk-lev-border/);

  // 4. Debounce y filtro de material/serie en NotasAndCatalogoViews.tsx
  const catSrc = readFileSync('src/components/NotasAndCatalogoViews.tsx', 'utf8');
  assert.match(catSrc, /useDebouncedValue/);
  assert.match(catSrc, /id="select-catalog-material-serie"/);
  assert.match(catSrc, /cat-mat-chip-/);
  assert.match(catSrc, /filterOfficialCatalogAdvanced/);

  // 5. Versión v1.0.20 y Admin Login completamente intacto
  assert.equal(APP_VERSION, '1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41'/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('115. Personajes 3D PNG transparentes (/avatars/*.png), Alumi-Bot 3D SVG parpadeante 92x92, globo inteligente sin recorte, interruptor aluminero-avatar-tips, acordeón Hoja 2 líneas y SW v1.0.20', async () => {
  const { existsSync, readFileSync } = await import('node:fs');
  const {
    AVATAR_TIPS_KEY,
    AVATAR_TIPS_EVENT_NAME,
    computeSmartBubblePosition,
    loadAvatarTipsEnabled,
  } = await import('./assistantEffects.ts');
  const { APP_VERSION } = await import('./alumineroLogic.ts');

  // 1. Posicionamiento inteligente del globo emergente en las 4 esquinas (sin cortarse, margen >= 12px, max-w 240px)
  const topLeftMobile = computeSmartBubblePosition({
    avatarX: 10,
    avatarY: 80,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.equal(topLeftMobile.horizontalSide, 'right');
  assert.equal(topLeftMobile.verticalSide, 'below');
  assert.ok(topLeftMobile.left >= 12, 'Margen izquierdo mínimo 12px');
  assert.ok(topLeftMobile.left + topLeftMobile.width <= 390 - 12, 'No debe salirse del borde derecho');
  assert.ok(topLeftMobile.width <= 240, 'Ancho máximo 240px');
  assert.ok(topLeftMobile.top !== null && topLeftMobile.top > 80, 'Debe abrir debajo cuando y < 180');
  assert.equal(topLeftMobile.bottom, null);

  const bottomLeftMobile = computeSmartBubblePosition({
    avatarX: 12,
    avatarY: 740,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.equal(bottomLeftMobile.horizontalSide, 'right');
  assert.equal(bottomLeftMobile.verticalSide, 'above');
  assert.ok(bottomLeftMobile.left >= 12);
  assert.equal(bottomLeftMobile.top, null);
  assert.ok(bottomLeftMobile.bottom !== null && bottomLeftMobile.bottom > 0);

  const topRightDesktop = computeSmartBubblePosition({
    avatarX: 1340,
    avatarY: 90,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(topRightDesktop.horizontalSide, 'left');
  assert.equal(topRightDesktop.verticalSide, 'below');
  assert.ok(topRightDesktop.left + topRightDesktop.width <= 1440 - 12);
  assert.ok(topRightDesktop.top !== null && topRightDesktop.top > 90);

  const bottomRightDesktop = computeSmartBubblePosition({
    avatarX: 1348,
    avatarY: 806,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(bottomRightDesktop.horizontalSide, 'left');
  assert.equal(bottomRightDesktop.verticalSide, 'above');
  assert.ok(bottomRightDesktop.left + bottomRightDesktop.width <= 1440 - 12);
  assert.ok(bottomRightDesktop.bottom !== null && bottomRightDesktop.bottom > 0);

  // 2. Clave y valor por defecto del interruptor de sugerencias automáticas
  assert.equal(AVATAR_TIPS_KEY, 'aluminero-avatar-tips');
  assert.equal(AVATAR_TIPS_EVENT_NAME, 'aluminero-avatar-tips');
  assert.equal(loadAvatarTipsEnabled(), true);

  const drawerSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.match(drawerSrc, /id="btn-drawer-avatar-tips-switch"/);
  assert.match(drawerSrc, /Sugerencias y recordatorios automáticos/);
  assert.match(drawerSrc, /Avisar cotizaciones pendientes y guías de uso/);
  const idxVis = drawerSrc.indexOf('id="btn-drawer-avatar-visible-switch"');
  const idxSnd = drawerSrc.indexOf('id="btn-drawer-avatar-sound-switch"');
  const idxTip = drawerSrc.indexOf('id="btn-drawer-avatar-tips-switch"');
  const idxGrid = drawerSrc.indexOf('id="drawer-avatar-grid"');
  assert.ok(idxVis > 0 && idxSnd > idxVis && idxTip > idxSnd && idxGrid > idxTip);

  const floatSrc = readFileSync('src/components/FloatingAssistant.tsx', 'utf8');
  assert.match(floatSrc, /computeSmartBubblePosition/);
  assert.match(floatSrc, /AVATAR_TIPS_EVENT_NAME/);
  assert.match(floatSrc, /max-w-\[240px\]/);

  // 3. Reacomodo en Hoja de Cotización: encabezado vertical en 2 líneas
  const hojaSrc = readFileSync('src/components/HojaCotizacionView.tsx', 'utf8');
  assert.match(hojaSrc, /id="acc-hoja-cliente"[\s\S]*headerLayout="stacked"/);
  const accSrc = readFileSync('src/components/CollapsibleAccordion.tsx', 'utf8');
  assert.match(accSrc, /headerLayout\?: 'inline' \| 'stacked'/);

  // 4. Imágenes PNG transparentes de los animales en public/avatars/ y precacheadas en public/sw.js (robot usa AlumiBot3DSvg clásico)
  const expectedAvatars = [
    'castor',
    'buho',
    'gatito',
    'perrito',
    'puerquito',
    'gallito',
  ];
  const swSrc = readFileSync('public/sw.js', 'utf8');
  const charSrc = readFileSync('src/components/AssistantCharacters.tsx', 'utf8');
  for (const name of expectedAvatars) {
    assert.ok(existsSync(`public/avatars/${name}.png`), `Debe existir public/avatars/${name}.png`);
    assert.ok(swSrc.includes(`'/avatars/${name}.png'`), `sw.js debe cachear /avatars/${name}.png`);
    assert.ok(charSrc.includes(`'/avatars/${name}.png'`), `AssistantCharacters debe mapear /avatars/${name}.png`);
  }
  assert.match(charSrc, /bg-transparent/);
  assert.match(charSrc, /object-contain/);
  assert.match(charSrc, /drop-shadow\(0 8px 12px rgba\(0,0,0,0\.48\)\)/);

  // 4b. Alumi-Bot 3D SVG parpadeante 92x92 + 6 personajes PNG con zoom scale-[1.45] en 92x92 overflow-visible
  assert.match(floatSrc, /w-\[92px\] h-\[92px\] overflow-visible/);
  assert.match(floatSrc, /size=\{92\}/);
  assert.match(floatSrc, /avatarWidth:\s*92/);
  assert.match(floatSrc, /avatarHeight:\s*92/);
  assert.match(drawerSrc, /w-16 h-16 p-0/);
  assert.match(drawerSrc, /size=\{64\}/);
  assert.match(charSrc, /\/avatars\/robot\.png/);
  assert.match(charSrc, /assistant-body-breathe/);
  assert.match(charSrc, /scale-\[1\.45\]/);
  assert.match(charSrc, /w-\[92px\] h-\[92px\]/);

  // 5. SW v1.0.20 y Admin Login intacto
  assert.equal(APP_VERSION, '1.0.41');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41'/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('116. Validación en tiempo real de límites estándar por línea en Levantamiento + títulos visibles (#F8FAFC / #CBD5E1) + Robot parpadeante 84px', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    evaluateLevantamientoLineLimits,
    getAluminumLineStandardLimits,
  } = await import('./levantamientoLogic.ts');

  // 1. Límites estándar por línea de aluminio
  const lim2 = getAluminumLineStandardLimits('Línea 2"', 'Ventana Corrediza');
  assert.equal(lim2.maxAnchoCm, 200);
  assert.equal(lim2.maxAltoCm, 160);

  const ok2 = evaluateLevantamientoLineLimits(150, 120, 'Línea 2"', 'Ventana Corrediza');
  assert.equal(ok2.hasWarning, false);
  assert.equal(ok2.message, null);

  const over2 = evaluateLevantamientoLineLimits(240, 180, 'Línea 2"', 'Ventana Corrediza');
  assert.equal(over2.hasWarning, true);
  assert.equal(over2.anchoExceeded, true);
  assert.equal(over2.altoExceeded, true);
  assert.match(over2.message || '', /200 cm/);
  assert.match(over2.message || '', /160 cm/);

  // Misma medida 240x180 sí entra en Línea 3" estándar (300x240)
  const ok3 = evaluateLevantamientoLineLimits(240, 180, 'Línea 3"', 'Ventana Corrediza');
  assert.equal(ok3.hasWarning, false);

  // Pero 340x250 sí advierte en Línea 3" y se resuelve en Europea (360x260)
  const over3 = evaluateLevantamientoLineLimits(340, 250, 'Línea 3"', 'Ventana Corrediza');
  assert.equal(over3.hasWarning, true);
  assert.equal(over3.anchoExceeded, true);
  assert.equal(over3.altoExceeded, true);

  const okEuro = evaluateLevantamientoLineLimits(340, 250, 'Línea Europea', 'Ventana Corrediza');
  assert.equal(okEuro.hasWarning, false);

  // Batiente Alumer / Puerta (min 65x180, max 240x250)
  const lowDoor = evaluateLevantamientoLineLimits(55, 210, 'Batiente Alumer', 'Puerta');
  assert.equal(lowDoor.hasWarning, true);
  assert.equal(lowDoor.anchoBelowMin, true);

  const overDoor = evaluateLevantamientoLineLimits(260, 270, 'Batiente Alumer', 'Puerta');
  assert.equal(overDoor.hasWarning, true);
  assert.equal(overDoor.anchoExceeded, true);
  assert.equal(overDoor.altoExceeded, true);

  // 2. Conexión en tiempo real en LevantamientoRapido.tsx
  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  assert.match(levSrc, /evaluateLevantamientoLineLimits/);
  assert.match(levSrc, /id="lv-line-limit-warning"/);

  // 3. Títulos superiores nítidos (#F8FAFC / text-slate-50 y #CBD5E1 / text-slate-300)
  const topSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.match(topSrc, /id="title-ap"[\s\S]*text-slate-50/);
  const menuSrc = readFileSync('src/components/MainMenuView.tsx', 'utf8');
  assert.match(menuSrc, /id="menu-welcome-heading"[\s\S]*dark:text-slate-300/);
  const cssSrc = readFileSync('src/index.css', 'utf8');
  assert.match(cssSrc, /html\[data-theme="dark"\] header #title-ap[\s\S]*#F8FAFC !important/);
  assert.match(cssSrc, /html\[data-theme="dark"\] #view-menu #menu-welcome-heading[\s\S]*#CBD5E1 !important/);
});

test('117. Alumi-Bot 3D SVG oficial (92px, casco LED, visor parpadeante 3.5s, medidor láser 0.6s) + Modo Oscuro Descansado sin paneles blancos (#161B22 / #1E2530 / #222936 / #1D4ED8)', async () => {
  const { readFileSync } = await import('node:fs');
  const { APP_VERSION } = await import('./alumineroLogic.ts');

  const cssSrc = readFileSync('src/index.css', 'utf8');
  // Paleta descansada en modo oscuro: tarjetas #161B22 / #2A3241, inputs #1E2530 / #F1F5F9 / #64748B / #334155,
  // botones sin seleccionar #222936 / #CBD5E1, activos #1D4ED8 / #FFFFFF
  for (const token of [
    '#161B22',
    '#2A3241',
    '#1E2530',
    '#F1F5F9',
    '#64748B',
    '#334155',
    '#222936',
    '#CBD5E1',
    '#1D4ED8',
    'data-preserve-light="true"',
  ]) {
    assert.ok(cssSrc.includes(token), `src/index.css debe definir ${token} para el modo oscuro descansado`);
  }

  // Animaciones CSS de Alumi-Bot 3D
  assert.match(cssSrc, /@keyframes alumibotEyeBlink/);
  assert.match(cssSrc, /alumibotEyeBlink\s+3\.5s/);
  assert.match(cssSrc, /@keyframes alumibotWaveHand/);
  assert.match(cssSrc, /@keyframes alumibotThrusterPulse/);
  assert.match(cssSrc, /@keyframes alumibotLaserFlash/);
  assert.match(cssSrc, /alumibotLaserFlash\s+0\.6s/);

  // Alumi-Bot 3D oficial PNG (/avatars/robot.png) con fondo 100% transparente
  const charSrc = readFileSync('src/components/AssistantCharacters.tsx', 'utf8');
  assert.match(charSrc, /\/avatars\/robot\.png/);
  assert.match(charSrc, /label:\s*'Alumi-Bot'/);
  assert.match(charSrc, /assistant-body-breathe/);
  assert.match(charSrc, /w-\[92px\] h-\[92px\]/);

  // Destello láser al tocar en FloatingAssistant.tsx
  const floatSrc = readFileSync('src/components/FloatingAssistant.tsx', 'utf8');
  assert.match(floatSrc, /laserFlashActive/);
  assert.match(floatSrc, /triggerLaserFlash/);
  assert.match(floatSrc, /laserFlash=\{/);

  // Reglas de oro intactas: SW v1.0.20 y Admin Login sin tocar
  assert.equal(APP_VERSION, '1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41'/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('118. Tour guiado paso a paso para usuarios nuevos (Levantamiento Rápido + Hoja de Cotización) y escudo anti-clic fantasma de 300 ms en FloatingAssistant + SW v1.0.20', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    ONBOARDING_TOUR_KEY,
    ONBOARDING_TOUR_STEPS,
    shouldAutoStartOnboardingTour,
    computeTourPopoverLayout,
  } = await import('./onboardingTour.ts');
  const {
    GHOST_CLICK_SHIELD_MS,
    isGhostClickShieldActive,
    shouldBlockGhostClickTarget,
  } = await import('./assistantEffects.ts');
  const { APP_VERSION } = await import('./alumineroLogic.ts');

  // 1. Pasos del tour guiado: Levantamiento Rápido (#lev-entry) y Hoja de Cotización (#btn-menu-hoja)
  assert.equal(ONBOARDING_TOUR_KEY, 'aluminero_onboarding_tour_done_v1');
  assert.equal(ONBOARDING_TOUR_STEPS.length, 2);
  assert.equal(ONBOARDING_TOUR_STEPS[0].id, 'levantamiento');
  assert.equal(ONBOARDING_TOUR_STEPS[0].targetSelector, '#lev-entry');
  assert.equal(ONBOARDING_TOUR_STEPS[1].id, 'hoja-cotizacion');
  assert.equal(ONBOARDING_TOUR_STEPS[1].targetSelector, '#btn-menu-hoja');

  // Auto-activación únicamente en primera visita limpia en el menú principal
  assert.equal(
    shouldAutoStartOnboardingTour({
      completed: false,
      currentView: 'menu',
      splashVisible: false,
      hasBlockingModal: false,
      reorderMode: false,
    }),
    true
  );
  assert.equal(
    shouldAutoStartOnboardingTour({
      completed: true,
      currentView: 'menu',
      splashVisible: false,
      hasBlockingModal: false,
      reorderMode: false,
    }),
    false
  );
  assert.equal(
    shouldAutoStartOnboardingTour({
      completed: false,
      currentView: 'trabajo',
      splashVisible: false,
      hasBlockingModal: false,
      reorderMode: false,
    }),
    false
  );
  assert.equal(
    shouldAutoStartOnboardingTour({
      completed: false,
      currentView: 'menu',
      splashVisible: false,
      hasBlockingModal: true,
      reorderMode: false,
    }),
    false
  );

  // Cálculo seguro del popover del tour en móvil y escritorio
  const layoutBelow = computeTourPopoverLayout(
    { top: 180, left: 16, width: 358, height: 84 },
    { width: 390, height: 844 }
  );
  assert.equal(layoutBelow.placement, 'below');
  assert.ok(layoutBelow.left >= 14);
  assert.ok(layoutBelow.left + layoutBelow.width <= 390 - 14);
  assert.ok(layoutBelow.top > 264);

  const layoutAbove = computeTourPopoverLayout(
    { top: 690, left: 16, width: 358, height: 90 },
    { width: 390, height: 844 }
  );
  assert.equal(layoutAbove.placement, 'above');
  assert.ok(layoutAbove.top < 690);

  // 2. Escudo anti-clic fantasma de 300 ms
  assert.equal(GHOST_CLICK_SHIELD_MS, 300);
  assert.equal(isGhostClickShieldActive(1300, 1100), true);
  assert.equal(isGhostClickShieldActive(1300, 1299), true);
  assert.equal(isGhostClickShieldActive(1300, 1300), false);
  assert.equal(isGhostClickShieldActive(1300, 1450), false);

  const insideTarget = {
    closest: (sel: string) => (sel === '#floating-assistant-root' ? {} : null),
  } as unknown as EventTarget;
  const outsideTarget = {
    closest: () => null,
  } as unknown as EventTarget;
  assert.equal(shouldBlockGhostClickTarget(insideTarget), false);
  assert.equal(shouldBlockGhostClickTarget(outsideTarget), true);

  // 3. Verificación estática de aislamiento táctil/puntero, z-[9999] y touch-action en FloatingAssistant.tsx
  const floatSrc = readFileSync('src/components/FloatingAssistant.tsx', 'utf8');
  assert.match(floatSrc, /z-\[9999\]/);
  assert.match(floatSrc, /select-none/);
  assert.match(floatSrc, /touchAction:\s*'none'/);
  assert.match(floatSrc, /touchAction:\s*'auto'/);
  assert.match(floatSrc, /onTouchStart=/);
  assert.match(floatSrc, /onTouchEnd=/);
  assert.match(floatSrc, /activateGhostClickShield/);
  assert.match(floatSrc, /stopImmediatePropagation/);
  assert.match(floatSrc, /e\.preventDefault\(\)/);
  assert.match(floatSrc, /e\.stopPropagation\(\)/);

  // 4. Montaje de OnboardingTour en App.tsx y reglas de oro intactas (SW v1.0.20 + Admin Login)
  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /<OnboardingTour/);
  assert.equal(APP_VERSION, '1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41'/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('119. Robot 3 vistas integradas, Chat Guía offline, selector rápido 7 personajes, Web Audio API audible (0.35-0.55), marcadores Imagen en catálogo y SW v1.0.20', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const {
    resolveRobotPose,
    ASSISTANT_QUICK_CHIPS,
    answerAssistantQuestion,
    CATALOG_PLACEHOLDER_KEY_BY_FAMILIA,
  } = await import('./assistantGuideLogic.ts');
  const {
    ASSISTANT_AUDIO_GAIN_TAP,
    ASSISTANT_AUDIO_GAIN_LONGPRESS,
    ASSISTANT_AUDIO_GAIN_DROP,
    ASSISTANT_AUDIO_GAIN_CELEBRATE,
  } = await import('./assistantEffects.ts');
  const { APP_VERSION, CATALOGO_PERFILES } = await import('./alumineroLogic.ts');

  // 1. Robot 3 poses dinámicas (classic, waving, technical)
  assert.equal(resolveRobotPose({ currentView: 'menu', open: false }), 'classic');
  assert.equal(resolveRobotPose({ currentView: 'menu', open: true }), 'waving');
  assert.equal(resolveRobotPose({ currentView: 'menu', hopActive: true }), 'waving');
  assert.equal(resolveRobotPose({ currentView: 'menu', celebrating: true }), 'waving');
  assert.equal(resolveRobotPose({ currentView: 'trabajo', open: false }), 'technical');
  assert.equal(resolveRobotPose({ currentView: 'modulacion', open: false }), 'technical');
  assert.equal(resolveRobotPose({ currentView: 'vidrio', open: false }), 'technical');
  assert.equal(resolveRobotPose({ currentView: 'hoja', open: false }), 'technical');
  assert.equal(resolveRobotPose({ currentView: 'levantamiento', open: false }), 'technical');
  assert.equal(resolveRobotPose({ currentView: 'menu', gestureActive: true }), 'technical');

  // 2. Chat Guía offline con 4 chips rápidos y respuestas de 3 pasos
  assert.equal(ASSISTANT_QUICK_CHIPS.length, 4);
  for (const chip of ASSISTANT_QUICK_CHIPS) {
    const ans = answerAssistantQuestion(chip.query);
    assert.equal(ans.steps.length, 3);
    assert.ok(ans.answer.length > 20);
    assert.ok(ans.target.length > 0);
  }
  assert.equal(answerAssistantQuestion('¿Cómo hago una cotización?').target, 'hoja');
  assert.equal(answerAssistantQuestion('Sacar descuentos de ventana corrediza').target, 'ventanas');
  assert.equal(answerAssistantQuestion('Acomodar cortes en barras de 6.10 m').target, 'modulacion');
  assert.equal(answerAssistantQuestion('Escanear dibujo con cámara IA').target, 'levantamiento');
  assert.equal(answerAssistantQuestion('Cómo cotizar puerta batiente').target, 'puertas');
  assert.equal(answerAssistantQuestion('duda general sin palabras clave').steps.length, 3);

  // 3. Motor Web Audio API con ganancia audible [0.35, 0.55] y sintetizadores reales por personaje
  for (const g of [
    ASSISTANT_AUDIO_GAIN_TAP,
    ASSISTANT_AUDIO_GAIN_LONGPRESS,
    ASSISTANT_AUDIO_GAIN_DROP,
    ASSISTANT_AUDIO_GAIN_CELEBRATE,
  ]) {
    assert.ok(g >= 0.35 && g <= 0.55, `Gain ${g} debe estar entre 0.35 y 0.55`);
  }
  const fxSrc = readFileSync('src/utils/assistantEffects.ts', 'utf8');
  assert.match(fxSrc, /export function unlockAssistantAudio/);
  assert.match(fxSrc, /CAT_PURR_SOUND_FILE/);
  assert.match(fxSrc, /gato-ronroneo\.mp3/);
  assert.match(fxSrc, /castor\.mp3/);
  assert.match(fxSrc, /buho\.mp3/);
  assert.match(fxSrc, /gallo\.mp3/);
  assert.match(fxSrc, /cerdo\.mp3/);
  assert.match(fxSrc, /robot\.mp3/);
  assert.match(fxSrc, /new Audio\(/);

  // 4. FloatingAssistant.tsx: selector rápido, botón sonido, 2 pestañas, guía 3 pasos y escudo anti-clic fantasma intacto
  const floatSrc = readFileSync('src/components/FloatingAssistant.tsx', 'utf8');
  assert.match(floatSrc, /id="assistant-quick-avatar-bar"/);
  assert.match(floatSrc, /id="btn-assistant-modal-sound-toggle"/);
  assert.match(floatSrc, /💬 Pregúntale al Asistente/);
  assert.match(floatSrc, /📩 Sugerir material al Admin/);
  assert.match(floatSrc, /Ir al apartado y guiarme →/);
  assert.match(floatSrc, /id="assistant-step-guide-card"/);
  assert.match(floatSrc, /unlockAssistantAudio/);
  assert.match(floatSrc, /robotPose=\{robotPose\}/);
  assert.match(floatSrc, /z-\[9999\]/);
  assert.match(floatSrc, /activateGhostClickShield/);

  // 5. AssistantCharacters.tsx: único Robot 3D oficial (/avatars/robot.png)
  const charSrc = readFileSync('src/components/AssistantCharacters.tsx', 'utf8');
  assert.match(charSrc, /\/avatars\/robot\.png/);
  assert.match(charSrc, /data-avatar-src=\{imageSrc\}/);

  // 6. Imágenes placeholder de alta calidad (Imagen) cubriendo todas las familias del catálogo
  const familias = Array.from(new Set(CATALOGO_PERFILES.map((p) => p.familia)));
  for (const fam of familias) {
    assert.ok(CATALOG_PLACEHOLDER_KEY_BY_FAMILIA[fam], `Falta marcador Imagen para familia ${fam}`);
  }
  const placeholderFiles = [
    'src/assets/images/perfil_corrediza_3_1795797438601.jpg',
    'src/assets/images/perfil_europea_serie_1795797440901.jpg',
    'src/assets/images/perfil_puerta_batiente_1795797441174.jpg',
    'src/assets/images/perfil_cancel_bano_1795797441749.jpg',
    'src/assets/images/perfil_mosquitero_marco_1795797442119.jpg',
  ];
  for (const fp of placeholderFiles) {
    assert.equal(existsSync(fp), true, `Debe existir la imagen generada ${fp}`);
  }
  const catSrc = readFileSync('src/components/NotasAndCatalogoViews.tsx', 'utf8');
  assert.match(catSrc, /getCatalogProfilePlaceholder/);
  assert.match(catSrc, /referrerPolicy="no-referrer"/);
  const modalSrc = readFileSync('src/components/Modals.tsx', 'utf8');
  assert.match(modalSrc, /getCatalogProfilePlaceholder/);
  assert.match(modalSrc, /data-perfil-modal-placeholder/);

  // 7. Reglas de oro intactas: SW v1.0.20 y Admin Login sin tocar
  assert.equal(APP_VERSION, '1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41'/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('120. Validación naranja con LINEAS_CONFIG[linea].toleranciasDefault en Levantamiento, activación directa 3 días PRO, bono +5 días por 3 colegas y globo robot oculto en bienvenida/tutorial (SW v1.0.20)', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    APP_VERSION,
    LINEAS_CONFIG,
    buildWelcome3DaysTrialLicense,
    applyReferral5DaysBonusToLicense,
    resolveHomePromoCardMode,
    isReferral5DaysBonusReady,
    formatLicenseCountdownBadge,
    REFERRAL_BONUS_5D_TARGET,
  } = await import('./alumineroLogic.ts');
  const { evaluateLevantamientoLineLimits } = await import('./levantamientoLogic.ts');

  // 1. Validación en tiempo real usando LINEAS_CONFIG[linea].toleranciasDefault
  const warnOver3 = evaluateLevantamientoLineLimits(340, 220, 'Línea 3"', 'Ventana');
  assert.equal(warnOver3.hasWarning, true);
  assert.equal(warnOver3.anchoExceeded, true);
  assert.equal(warnOver3.lineaId, '3');
  assert.deepEqual(warnOver3.toleranciasDefault, LINEAS_CONFIG['3'].toleranciasDefault);
  assert.ok(warnOver3.message && warnOver3.message.includes('Tolerancias base'));

  const warnSmallTol = evaluateLevantamientoLineLimits(12, 14, 'Línea 2"', 'Ventana');
  assert.equal(warnSmallTol.hasWarning, true);
  assert.equal(warnSmallTol.toleranceConflict, true);
  assert.equal(warnSmallTol.lineaId, '2');
  assert.deepEqual(warnSmallTol.toleranciasDefault, LINEAS_CONFIG['2'].toleranciasDefault);

  const okStd = evaluateLevantamientoLineLimits(150, 120, 'Línea 3"', 'Ventana');
  assert.equal(okStd.hasWarning, false);
  assert.equal(okStd.lineaId, '3');

  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  assert.match(levSrc, /id="lv-line-limit-warning"/);
  assert.match(levSrc, /rgba\(234, 88, 12, 0\.14\)/);
  assert.match(levSrc, /#fdba74/);
  assert.match(levSrc, /data-linea-id=\{lineWarn\.lineaId\}/);

  // 2. Activación directa 3 días PRO gratis de bienvenida (1 toque) + insignia 'PRO Prueba (3 días)'
  const now = 1_750_000_000_000;
  const welcomeLic = buildWelcome3DaysTrialLicense('ALU-TEST-120', now);
  assert.equal(welcomeLic.active, true);
  assert.equal(welcomeLic.planCode, 'G');
  assert.equal(welcomeLic.planLabel, 'PRO Prueba (3 días)');
  assert.equal(welcomeLic.expiresAt, now + 3 * 24 * 60 * 60 * 1000);

  const badge = formatLicenseCountdownBadge(welcomeLic, null, now + 1000);
  assert.equal(badge.isPro, true);
  assert.equal(badge.isTrial, true);
  assert.equal(badge.text, 'PRO Prueba (3 días)');

  // 3. Transición Paso 1 -> Paso 2 -> Oculto en la tarjeta de inicio
  assert.equal(
    resolveHomePromoCardMode({
      proActive: false,
      welcomeTrialUsed: false,
      referral5dBonusClaimed: false,
      isLifetimePro: false,
    }),
    'welcome_3d'
  );
  assert.equal(
    resolveHomePromoCardMode({
      proActive: true,
      welcomeTrialUsed: true,
      referral5dBonusClaimed: false,
      isLifetimePro: false,
    }),
    'referral_5d'
  );
  assert.equal(
    resolveHomePromoCardMode({
      proActive: true,
      welcomeTrialUsed: true,
      referral5dBonusClaimed: true,
      isLifetimePro: false,
    }),
    'hidden'
  );
  assert.equal(
    resolveHomePromoCardMode({
      proActive: true,
      welcomeTrialUsed: false,
      referral5dBonusClaimed: false,
      isLifetimePro: true,
    }),
    'hidden'
  );

  // 4. Bono automático de +5 días PRO extra al alcanzar 3 colegas registrados
  assert.equal(REFERRAL_BONUS_5D_TARGET, 3);
  assert.equal(isReferral5DaysBonusReady(2, true, false), false);
  assert.equal(isReferral5DaysBonusReady(3, false, false), false);
  assert.equal(isReferral5DaysBonusReady(3, true, false), true);
  assert.equal(isReferral5DaysBonusReady(3, true, true), false);

  const extendedFromTrial = applyReferral5DaysBonusToLicense(welcomeLic, 'ALU-TEST-120', now + 60_000);
  assert.equal(extendedFromTrial.expiresAt, welcomeLic.expiresAt! + 5 * 24 * 60 * 60 * 1000);

  const fromExpired = applyReferral5DaysBonusToLicense(null, 'ALU-TEST-120', now);
  assert.equal(fromExpired.expiresAt, now + 5 * 24 * 60 * 60 * 1000);
  assert.equal(fromExpired.planCode, 'D5');

  const lifetimeLic = {
    active: true,
    planCode: 'V',
    planLabel: 'Vitalicia',
    expiresAt: null,
    activatedAt: now,
    activatedKey: 'V-LIFETIME',
    deviceId: 'ALU-TEST-120',
  };
  const extendedLifetime = applyReferral5DaysBonusToLicense(lifetimeLic, 'ALU-TEST-120', now);
  assert.equal(extendedLifetime.expiresAt, null);

  // 5. Verificar textos exactos en ColleagueReferralWelcomeModal, ReferralPromoBanner y ocultamiento de Robot/globo
  const modalsSrc = readFileSync('src/components/Modals.tsx', 'utf8');
  assert.match(modalsSrc, /🎁 Activar mis 3 Días PRO Gratis ahora/);
  assert.match(modalsSrc, /Continuar en versión gratuita limitada/);
  assert.match(modalsSrc, /369 MXN|369/);

  const bannerSrc = readFileSync('src/components/ReferralPromoBanner.tsx', 'utf8');
  assert.match(bannerSrc, /🎁 Activa tus 3 Días PRO Gratis de bienvenida \(Sin costo\)/);
  assert.match(bannerSrc, /Activar Prueba PRO Gratis \(3 días\)/);
  assert.match(bannerSrc, /🚀 Invita a 3 colegas y gana \+5 días PRO extra/);

  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /!isReferralWelcomeShowing && \(/);
  assert.match(appSrc, /suppressAutoBubble=\{onboardingTourOpen \|\| isInteractiveTutorialVisible\}/);

  const floatSrc = readFileSync('src/components/FloatingAssistant.tsx', 'utf8');
  assert.match(floatSrc, /suppressAutoBubble\?: boolean/);
  assert.match(floatSrc, /!suppressAutoBubble && \(gestureBanner \|\| \(tipsEnabled && activeTip\)\)/);

  // 6. Reglas de oro intactas: SW v1.0.20 + Admin Login sin tocar
  assert.equal(APP_VERSION, '1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41'/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('121. Lista de compras simplificada WhatsApp, mensaje Google Nube, 6 personajes extra + partículas, Optimizador 6.10 m exacto/color, acordeones y edición de fórmulas en sitio (SW v1.0.20)', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const { APP_VERSION, APP_VERSION_LABEL } = await import('./alumineroLogic');
  const { ASSISTANT_CHARACTERS } = await import('../components/AssistantCharacters');
  const { answerAssistantQuestion } = await import('./assistantGuideLogic');
  const { ASSISTANT_TAP_PARTICLES } = await import('./assistantEffects');

  // 1. Lista de compras simplificada basada en inventario de la cotización + texto WhatsApp
  const partidaBase = calcularDespiece({
    linea: '3',
    color: 'natural',
    vidrio: 'claro6',
    anchoCm: 150,
    altoCm: 120,
    cantidad: 2,
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    tolerancias: { ...LINEAS_CONFIG['3'].toleranciasDefault },
  });
  const partidasMock = [
    {
      id: 'p-shop-1',
      referencia: 'Ventana Sala',
      tipo: 'ventana' as const,
      linea: '3' as const,
      color: 'natural' as const,
      vidrio: 'claro6' as const,
      anchoCm: 150,
      altoCm: 120,
      cantidad: 2,
      hojas: 2,
      conMosquitero: true,
      despiece: partidaBase,
      total: 4200,
      subtotal: 3620.69,
      iva: 579.31,
      areaM2: 3.6,
      precioM2: 1166.67,
    },
  ];
  const consolidated = consolidarMaterialesObra(partidasMock as any, {}, {});
  const listAll = buildHojaShoppingList(
    { proyecto: 'Casa López', cliente: 'Juan López', folio: 'COT-001', partidas: partidasMock as any },
    consolidated
  );
  assert.ok(listAll.perfiles.length > 0, 'Debe listar perfiles requeridos');
  assert.ok(listAll.totalTramosAComprar > 0, 'Debe calcular tramos 6.10m a comprar');
  assert.ok(listAll.vidrios.length > 0, 'Debe incluir vidrio consolidado');
  assert.ok(listAll.herrajes.length > 0, 'Debe incluir herrajes consolidados');

  // Simular que todos los perfiles existen en bodega para verificar que tramosAComprar = 0
  const fullInv: Record<string, number> = {};
  for (const r of consolidated) {
    fullInv[`3__${r.perfilId}__natural`] = r.tramosRequeridos + 2;
  }
  const consolidatedWithStock = consolidarMaterialesObra(partidasMock as any, fullInv, {});
  const listWithStock = buildHojaShoppingList(
    { proyecto: 'Casa López', cliente: 'Juan López', partidas: partidasMock as any },
    consolidatedWithStock
  );
  assert.equal(listWithStock.totalTramosAComprar, 0, 'Si hay stock suficiente en bodega, no debe pedir perfiles faltantes');

  const waText = buildHojaShoppingListWhatsAppText(listAll, {
    onlyMissing: false,
    tallerNombre: 'Aluminios del Norte',
    includeVidrios: true,
    includeHerrajes: true,
  });
  assert.match(waText, /LISTA DE COMPRAS/);
  assert.match(waText, /ALUMINIOS DEL NORTE/);
  assert.match(waText, /Casa López/);
  assert.match(waText, /Juan López/);
  assert.match(waText, /PERFILES DE ALUMINIO/);
  assert.match(waText, /VIDRIOS \/ PANELES/);
  assert.match(waText, /HERRAJES Y CONSUMIBLES/);

  const modListaSrc = readFileSync('src/components/ModulacionCortesView.tsx', 'utf8');
  assert.match(modListaSrc, /id="btn-mod-lista-compras-wa"/);
  assert.match(modListaSrc, /id="modal-mod-lista-compras"/);
  assert.match(modListaSrc, /buildWhatsAppDirectUrl/);

  // 2. Mensaje persuasivo de Respaldo en la Nube (Google) con ortografía profesional
  assert.equal(
    GOOGLE_CLOUD_PERSUASIVE_TIP,
    '¡Que no se te pierdan tus cotizaciones! Así como alguna vez perdiste el lápiz, tu cuaderno o el último papelito donde anotaste las medidas del cliente, conéctate con el botón de Google para que todos tus apuntes y proyectos queden guardados seguros en la nube.'
  );
  const floatSrc = readFileSync('src/components/FloatingAssistant.tsx', 'utf8');
  const modalsSrc = readFileSync('src/components/Modals.tsx', 'utf8');
  const gateSrc = readFileSync('src/components/UnifiedWorkshopGateModal.tsx', 'utf8');
  const drawerSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.match(floatSrc, /GOOGLE_CLOUD_PERSUASIVE_TIP/);
  assert.match(floatSrc, /id="assistant-cloud-backup-tip"/);
  assert.match(modalsSrc, /id="cloud-backup-google-persuasive-tip"/);
  assert.match(gateSrc, /id="unified-gate-google-persuasive-tip"/);
  assert.match(drawerSrc, /id="drawer-google-persuasive-tip"/);
  const guideCloud = answerAssistantQuestion('cómo guardar respaldo en google nube para no perder medidas');
  assert.ok(guideCloud.answer.includes('¡Que no se te pierdan tus cotizaciones!'));

  // 3. Personajes extra 3D (oso, perezoso, conejita, zorro, lobo, changuito) + sonidos + partículas de herramientas
  const extraIds = ['oso', 'perezoso', 'conejita', 'zorro', 'lobo', 'changuito'] as const;
  assert.ok(ASSISTANT_CHARACTERS.length >= 13, 'Debe tener al menos 13 personajes seleccionables');
  for (const cid of extraIds) {
    assert.ok(
      ASSISTANT_CHARACTERS.some((c) => c.id === cid),
      `Debe existir el personaje ${cid} en ASSISTANT_CHARACTERS`
    );
    assert.equal(existsSync(`public/avatars/${cid}.png`), true, `Debe existir /public/avatars/${cid}.png`);
  }
  assert.ok(ASSISTANT_TAP_PARTICLES.includes('🔩') && ASSISTANT_TAP_PARTICLES.includes('🔧'));
  assert.match(floatSrc, /id="assistant-tool-particles"/);
  assert.match(floatSrc, /activateGhostClickShield/);

  // 4. Paso 5 Optimizador 6.10 m: matemáticas exactas con decimales + filtro estricto de color + ajusteDescuentos
  const makeCorteRow = (
    id: string,
    seccion: 'contramarco' | 'hoja-movil',
    perfilId: 'cerco' | 'jamba',
    codigo: string,
    nombre: string,
    medidaCm: number,
    cantidad: number,
    color: 'natural' | 'negro'
  ) => ({
    id,
    seccion,
    perfilId,
    codigo,
    nombre,
    rol: nombre,
    orientacion: 'vertical' as const,
    cantidad,
    cantidadLabel: `${cantidad} pzas`,
    formulaTexto: 'Exacto',
    medidaCm,
    medidaM: medidaCm / 100,
    totalMetros: (medidaCm * cantidad) / 100,
    angulo: '90°' as const,
    color,
  });

  const optExact0 = optimizarTramos1D({
    perfiles: [makeCorteRow('r-exact-1', 'hoja-movil', 'cerco', '3004', 'Cerco chapa', 144.7, 2, 'natural')],
    sobrantesInventario: [
      // Sobrante de otro color ('blanco') que NO debe mezclarse con 'natural'
      {
        id: 'sob-blanco-wrong',
        linea: '3',
        perfilId: 'cerco',
        color: 'blanco',
        largoM: 3.5,
        cantidad: 3,
        fecha: '2026-11-28',
      },
    ],
    lineaCompatible: '3',
    colorCompatible: 'natural',
    largoBarraCm: 610,
    despuntePorExtremoCm: 0,
    kerfCm: 0,
    minSobranteGuardableCm: 60,
  });
  assert.equal(optExact0.sobrantesInventarioUsados, 0, 'No debe usar sobrante blanco en proyecto natural');
  assert.equal(optExact0.tramos610Totales, 1);
  assert.equal(optExact0.grupos.length, 1);
  assert.equal(optExact0.grupos[0].color, 'natural');
  assert.equal(optExact0.grupos[0].barras[0].sobranteCm, 320.6, '610 - 2*144.7 debe dar sobrante exacto 320.6 cm');

  // Con disco 3.5 mm (0.35 cm) en 2 cortes de sierra (2 * 0.35 = 0.70 cm): usado(289.4) + disco(0.70) + sobrante(319.9) = 610.0
  const optExactKerf = optimizarTramos1D({
    perfiles: [makeCorteRow('r-exact-2', 'hoja-movil', 'cerco', '3004', 'Cerco chapa', 144.7, 2, 'natural')],
    sobrantesInventario: [],
    lineaCompatible: '3',
    colorCompatible: 'natural',
    largoBarraCm: 610,
    despuntePorExtremoCm: 0,
    kerfCm: 0.35,
    minSobranteGuardableCm: 60,
  });
  const bKerf = optExactKerf.grupos[0].barras[0];
  assert.equal(bKerf.sobranteCm, 319.9, '610 - 289.4 - (2 * 0.35) = 319.9 cm exactos');
  assert.equal(Math.round((bKerf.usadoCm + bKerf.desperdicioDiscoCm + bKerf.sobranteCm) * 10) / 10, 610);

  // Separación estricta por color cuando hay perfiles iguales de distinto acabado
  const optTwoColors = optimizarTramos1D({
    perfiles: [
      makeCorteRow('r-nat', 'contramarco', 'jamba', '3002', 'Jamba', 120, 2, 'natural'),
      makeCorteRow('r-neg', 'contramarco', 'jamba', '3002', 'Jamba', 120, 2, 'negro'),
    ],
    sobrantesInventario: [],
    lineaCompatible: '3',
    largoBarraCm: 610,
    despuntePorExtremoCm: 0,
    kerfCm: 0,
  });
  assert.equal(optTwoColors.grupos.length, 2, 'Natural y Negro no deben mezclarse en la misma barra 6.10 m');

  // aggregateModulacionJobs propaga ajusteDescuentos y color
  const multiAgg = aggregateModulacionJobs(
    [
      {
        id: 'job-1',
        etiqueta: 'Ventana 1',
        modeloId: 'win-corrediza',
        conMosquitero: false,
        serieId: 'linea-3',
        sublineaId: 'comercial-hermetica',
        anchoCm: 150,
        altoCm: 120,
        cantidad: 1,
        color: 'negro',
      },
    ],
    { l3JambaAlto: 5.5 }
  );
  const jambaRow = multiAgg.perfilesConsolidados.find((p) => p.perfilId === 'jamba');
  assert.ok(jambaRow, 'Debe existir jamba en el consolidado');
  assert.equal(jambaRow.medidaCm, 114.5, 'Debe aplicar ajusteDescuentos l3JambaAlto=5.5 (120 - 5.5 = 114.5)');
  assert.equal(jambaRow.color, 'negro');

  // 5. Edición de fórmulas en Mi Taller sin borrar + Acordeones en módulos
  const tallerSrc = readFileSync('src/components/TallerView.tsx', 'utf8');
  assert.match(tallerSrc, /id="acc-taller-formulas"/);
  assert.match(tallerSrc, /id="acc-taller-historial"/);
  assert.match(tallerSrc, /btn-editar-formula-/);
  assert.match(modalsSrc, /editingFormula\?: FormulaPersonalizada \| null/);
  assert.match(modalsSrc, /Guardar Cambios/);
  assert.match(modalsSrc, /id="sel-formula-linea"/);
  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  assert.match(levSrc, /id="acc-lev-cliente"/);
  const modSrc = readFileSync('src/components/ModulacionCortesView.tsx', 'utf8');
  assert.match(modSrc, /id="acc-mod-cliente"/);
  assert.match(modSrc, /id="acc-mod-trabajos"/);
  assert.match(modSrc, /id="sel-mod-color"/);
  const invSrc = readFileSync('src/components/InventarioView.tsx', 'utf8');
  assert.match(invSrc, /id="acc-inv-resumen-bodega"/);
  assert.match(invSrc, /id="acc-inv-obras-aprobadas"/);

  // 6. Reglas de oro intactas: SW v1.0.20 + Admin Login sin tocar + precios $369 intactos
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41'/);
  assert.match(swSrc, /\/avatars\/oso\.png/);
  assert.match(swSrc, /\/avatars\/lobo\.png/);
  const monthlyPlan = PLANS.find((p) => p.code === 'M');
  assert.equal(monthlyPlan?.price, '$329 MXN');
  assert.match(modalsSrc, /369/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('122. TallerView.tsx limpio con 7 CollapsibleAccordion, hooks en nivel superior, maxConsumo bajo salesAnalytics, Pencil+X en fórmulas, cierre con PublicidadTallerCard+Respaldo JSON y SW v1.0.20', async () => {
  const { readFileSync } = await import('node:fs');
  const { APP_VERSION } = await import('./alumineroLogic');
  const tallerSrc = readFileSync('src/components/TallerView.tsx', 'utf8');

  // 1. Imports y Hooks limpios en nivel superior
  assert.match(tallerSrc, /import \{ CollapsibleAccordion \} from '\.\/CollapsibleAccordion';/);
  for (const stateName of [
    'metricasOpen',
    'identidadOpen',
    'tarifasOpen',
    'descuentosOpen',
    'formulasOpen',
    'historialOpen',
    'respaldoOpen',
  ]) {
    assert.match(tallerSrc, new RegExp(`const \\[${stateName},`));
  }
  const salesIdx = tallerSrc.indexOf('const salesAnalytics = useMemo(');
  const maxConsumoIdx = tallerSrc.indexOf(
    'const maxConsumo = Math.max(1, ...salesAnalytics.topMaterials.map((m) => m.cantidad));'
  );
  assert.ok(salesIdx > 0 && maxConsumoIdx > salesIdx, 'maxConsumo debe declararse justo debajo de salesAnalytics');
  assert.ok(maxConsumoIdx - salesIdx < 400, 'maxConsumo debe ubicarse inmediatamente después de salesAnalytics');

  // 2. Los 7 acordiones colapsables presentes
  for (const accId of [
    'acc-taller-metricas',
    'acc-taller-identidad',
    'acc-taller-tarifas',
    'acc-taller-descuentos',
    'acc-taller-formulas',
    'acc-taller-historial',
    'acc-taller-respaldo',
  ]) {
    assert.match(tallerSrc, new RegExp(`id="${accId}"`));
  }

  // 3. Botón Editar (Pencil) junto al botón Eliminar (X) en Mis Fórmulas de Corte
  assert.match(tallerSrc, /id=\{`btn-editar-formula-\$\{f\.id\}`\}/);
  assert.match(tallerSrc, /<Pencil className="w-3\.5 h-3\.5"/);
  assert.match(tallerSrc, /id=\{`btn-eliminar-formula-\$\{f\.id\}`\}/);
  assert.match(tallerSrc, /<X className="w-3\.5 h-3\.5"/);

  // 4. Cierre limpio con PublicidadTallerCard, acordeón de Respaldo JSON y };
  const pubIdx = tallerSrc.lastIndexOf('<PublicidadTallerCard');
  const backupIdx = tallerSrc.lastIndexOf('id="acc-taller-respaldo"');
  assert.ok(pubIdx > 0 && backupIdx > pubIdx, 'PublicidadTallerCard debe preceder al acordeón de Respaldo JSON al cierre');
  assert.match(tallerSrc.trimEnd(), /<\/CollapsibleAccordion>\s*\)\s*\}\s*<\/section>\s*\);\s*\};$/);

  // 5. Versión SW 1.0.20 sincronizada y Admin Login intacto
  assert.equal(APP_VERSION, '1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
});

test('123. Badge verde/rojo con umbral en Inventario, acordeón cerrado + 3 robots + animaciones + AudioContext auto-resume, Semáforo sin huecos (<18/18-29/>=30), Limpiar equipos de prueba y SW v1.0.20', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    APP_VERSION,
    APP_VERSION_LABEL,
    DEFAULT_INVENTARIO_MIN_THRESHOLD,
    sanitizeInventoryMinThreshold,
    getPerfilStockBadgeStatus,
    identifyTestDevicesToClean,
  } = await import('./alumineroLogic');
  const {
    computeMarginTrafficLight,
    MARGIN_TRAFFIC_LIGHT_LEGEND,
  } = await import('./marginTrafficLight.ts');

  // 1. Inventario de perfiles: umbral configurable opcional (0 por defecto) + badge verde/rojo
  assert.equal(DEFAULT_INVENTARIO_MIN_THRESHOLD, 0);
  assert.equal(sanitizeInventoryMinThreshold(5), 5);
  assert.equal(sanitizeInventoryMinThreshold(0), 0);
  assert.equal(sanitizeInventoryMinThreshold(-4), 0);
  assert.equal(sanitizeInventoryMinThreshold(9999), 999);
  assert.equal(getPerfilStockBadgeStatus(2, 3).level, 'low');
  assert.equal(getPerfilStockBadgeStatus(2, 3).isLow, true);
  assert.equal(getPerfilStockBadgeStatus(3, 3).level, 'ok');
  assert.equal(getPerfilStockBadgeStatus(3, 3).isLow, false);
  assert.equal(getPerfilStockBadgeStatus(4, 5).level, 'low');
  assert.equal(getPerfilStockBadgeStatus(5, 5).level, 'ok');
  assert.equal(getPerfilStockBadgeStatus(0, 0).level, 'none');
  const invSrc = readFileSync('src/components/InventarioView.tsx', 'utf8');
  assert.match(invSrc, /id="inv-min-threshold-bar"/);
  assert.match(invSrc, /id="inp-inv-min-threshold"/);
  assert.match(invSrc, /data-stock-badge=\{stockBadge\.level\}/);
  assert.match(invSrc, /bg-red-500\/15 border-red-400\/70/);
  assert.match(invSrc, /bg-emerald-500\/15 border-emerald-400\/70/);

  // 2. Acordeón de personajes cerrado por defecto, 1 único robot oficial + todos los animales y Web Audio auto-resume
  const floatingSrc = readFileSync('src/components/FloatingAssistant.tsx', 'utf8');
  assert.match(floatingSrc, /id="acc-assistant-character-picker"/);
  assert.match(floatingSrc, /const \[avatarPickerOpen, setAvatarPickerOpen\] = useState(?:<boolean>)?\(false\);/);
  const gallerySrc = readFileSync('src/components/AssistantCharacterGallery.tsx', 'utf8');
  assert.match(floatingSrc, /initAssistantAudioAutoUnlock|assistantEffects/);
  assert.match(gallerySrc, /btn-quick-avatar-/);
  const charsSrc = readFileSync('src/components/AssistantCharacters.tsx', 'utf8');
  assert.match(charsSrc, /ROBOT_VARIANT_OPTIONS/);
  assert.match(charsSrc, /id:\s*'classic'/);
  assert.match(charsSrc, /\/avatars\/robot\.png/);
  assert.match(charsSrc, /Castor Ingeniero/);
  for (const charId of [
    'robot',
    'gatito',
    'perrito',
    'puerquito',
    'gallito',
    'castor',
    'buho',
    'perezoso',
    'conejita',
    'zorro',
    'lobo',
    'oso',
    'changuito',
  ]) {
    assert.match(charsSrc, new RegExp(`id:\\s*'${charId}'`));
  }
  assert.match(charsSrc, /assistant-body-breathe/);
  assert.match(charsSrc, /assistant-rig-tail-base/);
  const cssSrc = readFileSync('src/index.css', 'utf8');
  assert.match(cssSrc, /\.assistant-hand-sway/);
  assert.match(cssSrc, /\.assistant-tail-wag/);
  const effectsSrc = readFileSync('src/utils/assistantEffects.ts', 'utf8');
  assert.match(effectsSrc, /export function initAssistantAudioAutoUnlock/);
  assert.match(effectsSrc, /new Audio\(/);
  const drawerSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.match(drawerSrc, /btn-drawer-avatar-/);

  // 3. Semáforo de Margen: rangos sin huecos (<18% rojo, 18-29.9% amarillo brillante, >=30% verde) + leyenda clara
  assert.equal(MARGIN_TRAFFIC_LIGHT_LEGEND, '<18% Bajo · 18–29% Justo · ≥30% Óptimo');
  assert.equal(computeMarginTrafficLight({ precioCliente: 1000, costoBase: 821 }).status, 'rojo'); // 17.9%
  const yellowStart = computeMarginTrafficLight({ precioCliente: 1000, costoBase: 820 }); // 18.0%
  assert.equal(yellowStart.status, 'amarillo');
  assert.equal(yellowStart.colorHex, '#fbbf24');
  const yellowMid = computeMarginTrafficLight({ precioCliente: 1000, costoBase: 760 }); // 24.0%
  assert.equal(yellowMid.status, 'amarillo');
  const yellowEnd = computeMarginTrafficLight({ precioCliente: 1000, costoBase: 701 }); // 29.9%
  assert.equal(yellowEnd.status, 'amarillo');
  const greenStart = computeMarginTrafficLight({ precioCliente: 1000, costoBase: 700 }); // 30.0%
  assert.equal(greenStart.status, 'verde');
  const semaforoSrc = readFileSync('src/components/MarginTrafficLightCard.tsx', 'utf8');
  assert.match(semaforoSrc, /bg-amber-400/);
  assert.match(semaforoSrc, /MARGIN_TRAFFIC_LIGHT_LEGEND/);
  assert.match(semaforoSrc, /formatMXN\(result\.gananciaNeta\)/);

  // 4. Limpiar equipos de prueba: lógica segura preservando equipo actual y clientes PRO pagados
  const nowMs = Date.UTC(2026, 10, 28, 12, 0, 0);
  const cleanupPlan = identifyTestDevicesToClean({
    currentDeviceId: 'DEV-ADMIN-0001',
    currentUserUid: 'uid-admin-1',
    nowMs,
    devices: [
      {
        deviceId: 'DEV-ADMIN-0001',
        cliente: 'Mi PC Admin',
        proActive: true,
        ownerUid: 'uid-admin-1',
        lastSeenAt: nowMs - 60_000,
      },
      {
        deviceId: 'DEV-PRO-REAL01',
        cliente: 'Taller Cliente Real',
        proActive: true,
        planCode: 'A',
        planLabel: 'PRO Anual',
        expiresAt: nowMs + 86_400_000 * 60,
        lastSeenAt: nowMs - 86_400_000 * 2,
      },
      {
        deviceId: 'DEV-TEST-QA001',
        cliente: 'Test QA Browser',
        proActive: false,
        lastSeenAt: nowMs - 3_600_000,
      },
      {
        deviceId: 'DEV-TRIAL-0002',
        cliente: 'Usuario Demo',
        proActive: true,
        planCode: 'P',
        planLabel: 'Prueba gratis 3 días',
        lastSeenAt: nowMs - 86_400_000,
      },
      {
        deviceId: 'DEV-DUP-OLD001',
        cliente: 'Taller Repetido',
        linkedEmail: 'repetido@taller.mx',
        proActive: false,
        lastSeenAt: nowMs - 86_400_000 * 5,
      },
      {
        deviceId: 'DEV-DUP-NEW002',
        cliente: 'Taller Repetido',
        linkedEmail: 'repetido@taller.mx',
        proActive: false,
        lastSeenAt: nowMs - 30_000,
      },
    ],
    adminKeys: [
      { id: 'k-real', deviceId: 'DEV-PRO-REAL01', cliente: 'Cliente Real', planLabel: 'PRO Mensual', key: 'AP-M-REAL1' },
      { id: 'k-test', deviceId: 'DEV-TEST-QA001', cliente: 'Prueba QA', planLabel: 'Prueba gratis', key: 'AP-P-TEST1' },
    ],
  });
  assert.ok(!cleanupPlan.removableDeviceIds.includes('DEV-ADMIN-0001'), 'Nunca debe borrar el equipo actual');
  assert.ok(cleanupPlan.keptDeviceIds.includes('DEV-ADMIN-0001'));
  assert.ok(!cleanupPlan.removableDeviceIds.includes('DEV-PRO-REAL01'), 'Nunca debe borrar un cliente PRO pagado activo');
  assert.ok(cleanupPlan.removableDeviceIds.includes('DEV-TEST-QA001'), 'Debe incluir equipos nombrados test/qa');
  assert.ok(cleanupPlan.removableDeviceIds.includes('DEV-TRIAL-0002'), 'Debe incluir equipos de prueba gratis');
  assert.ok(cleanupPlan.removableDeviceIds.includes('DEV-DUP-OLD001'), 'Debe limpiar duplicados viejos conservando el más reciente');
  assert.ok(!cleanupPlan.removableDeviceIds.includes('DEV-DUP-NEW002'), 'Debe conservar la sesión más reciente del duplicado');
  assert.ok(cleanupPlan.removableAdminKeyIds.includes('k-test'));
  assert.ok(!cleanupPlan.removableAdminKeyIds.includes('k-real'));
  const adminDashSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminDashSrc, /id="btn-admin-cleanup-test-devices"/);
  assert.match(adminDashSrc, /id="modal-confirm-cleanup-test-devices"/);
  assert.match(adminDashSrc, /Limpiar equipos de prueba/);
  const cloudSyncSrc = readFileSync('src/utils/cloudSync.ts', 'utf8');
  assert.match(cloudSyncSrc, /export (async function|const) cleanupTestDevicesCloud/);

  // 5. Versión PWA v1.0.20 y reglas de oro intactas (Admin Login + tarifas base sin alterar)
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('124. Ventana corrediza 2 hojas O-X vs X-X (despiece exacto sin fijo, etiquetas Hoja/PDF/6.10m), stockMinimoPerfiles en TallerConfig con alerta visual y SW v1.0.20', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    APP_VERSION,
    APP_VERSION_LABEL,
    calcularDespiece,
    getConfiguracionHojasLabel,
    getPerfilesBajoStockMinimo,
    LINEAS_CONFIG,
    makeInventarioKey,
    resolveConfiguracionHojasCorrediza,
  } = await import('./alumineroLogic');
  const { optimizarPartidasTramos1D } = await import('./modulacionLogic');
  const { DEFAULT_TALLER } = await import('./storageHelpers');

  // 1. Resolución de configuración y etiquetas O-X vs X-X
  assert.equal(
    resolveConfiguracionHojasCorrediza({ apertura: 'corrediza', hojas: 2 }),
    'fijo-corredizo'
  );
  assert.equal(
    resolveConfiguracionHojasCorrediza({
      apertura: 'corrediza',
      hojas: 2,
      configuracionHojas: 'dos-corredizas',
    }),
    'dos-corredizas'
  );
  assert.equal(
    resolveConfiguracionHojasCorrediza({
      apertura: 'corrediza',
      hojas: 2,
      dobleCorrediza: true,
    }),
    'dos-corredizas'
  );
  assert.equal(
    getConfiguracionHojasLabel({
      categoria: 'ventanas',
      linea: '3',
      apertura: 'corrediza',
      hojas: 2,
      configuracionHojas: 'fijo-corredizo',
    }),
    '1 Fijo + 1 Corredizo (O-X)'
  );
  assert.equal(
    getConfiguracionHojasLabel({
      categoria: 'ventanas',
      linea: '2',
      apertura: 'corrediza',
      hojas: 2,
      configuracionHojas: 'dos-corredizas',
    }),
    '2 Hojas Corredizas (X-X)'
  );

  // 2. Despiece exacto Línea 3" — 2 Corredizas (X-X) vs 1 Fijo + 1 Corredizo (O-X)
  const baseL3 = {
    linea: '3' as const,
    anchoCm: 150,
    altoCm: 120,
    color: 'natural' as const,
    vidrio: 'claro6' as const,
    hojas: 2,
    apertura: 'corrediza' as const,
    sentidoPuerta: 'izq' as const,
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: { ...LINEAS_CONFIG['3'].toleranciasDefault },
  };

  const despXX_L3 = calcularDespiece({ ...baseL3, configuracionHojas: 'dos-corredizas', dobleCorrediza: true });
  assert.equal(
    despXX_L3.perfiles.some((p) => /Hoja Fija/i.test(p.nombre)),
    false,
    '2 Corredizas (X-X) NO debe incluir ningún perfil de Hoja Fija'
  );
  const cercoXX = despXX_L3.perfiles.find((p) => p.perfilId === 'cerco');
  const traslapeXX = despXX_L3.perfiles.find((p) => p.perfilId === 'traslape');
  const cabezalHXX = despXX_L3.perfiles.find((p) => p.perfilId === 'cabecero');
  const zocloHXX = despXX_L3.perfiles.find((p) => p.perfilId === 'zoclo2v');
  assert.equal(cercoXX?.pzas, 2, 'X-X debe llevar 2 cercos laterales de hoja corrediza');
  assert.equal(cercoXX?.medidaCm, 116.3, 'X-X cerco debe usar descuento de hoja corrediza (120 - 3.7 = 116.3)');
  assert.equal(traslapeXX?.pzas, 2, 'X-X debe llevar 2 traslapes centrales móviles');
  assert.equal(traslapeXX?.medidaCm, 116.3, 'X-X traslape debe usar descuento de hoja corrediza (120 - 3.7 = 116.3)');
  assert.equal(cabezalHXX?.pzas, 2, 'X-X debe llevar 2 cabezales de hoja corrediza');
  assert.equal(cabezalHXX?.medidaCm, 66, '(150 - 18) / 2 = 66 cm');
  assert.equal(zocloHXX?.pzas, 2, 'X-X debe llevar 2 zoclos de hoja corrediza');
  assert.equal(zocloHXX?.medidaCm, 66);
  assert.equal(despXX_L3.herrajes.find((h) => /Carretilla/i.test(h.nombre))?.cantidad, 4, 'X-X lleva 4 carretillas (2 por hoja)');
  assert.equal(despXX_L3.herrajes.find((h) => /Jaladera/i.test(h.nombre))?.cantidad, 2, 'X-X lleva 2 jaladeras (1 por hoja)');

  // Despiece exacto Línea 2" — 2 Corredizas (X-X)
  const despXX_L2 = calcularDespiece({
    ...baseL3,
    linea: '2',
    anchoCm: 120,
    altoCm: 100,
    configuracionHojas: 'dos-corredizas',
    dobleCorrediza: true,
    tolerancias: { ...LINEAS_CONFIG['2'].toleranciasDefault },
  });
  assert.equal(despXX_L2.perfiles.some((p) => /Hoja Fija/i.test(p.nombre)), false);
  assert.equal(despXX_L2.perfiles.find((p) => p.perfilId === 'cerco')?.pzas, 2);
  assert.equal(despXX_L2.perfiles.find((p) => p.perfilId === 'cerco')?.medidaCm, 96.2); // 100 - 3.8
  assert.equal(despXX_L2.perfiles.find((p) => p.perfilId === 'traslape')?.pzas, 2);
  assert.equal(despXX_L2.perfiles.find((p) => p.perfilId === 'traslape')?.medidaCm, 96.2);
  assert.equal(despXX_L2.perfiles.find((p) => p.perfilId === 'cabecero')?.pzas, 2);
  assert.equal(despXX_L2.perfiles.find((p) => p.perfilId === 'zoclo2v')?.pzas, 2);

  // Despiece intacto para 1 Fijo + 1 Corredizo (O-X)
  const despOX_L3 = calcularDespiece({ ...baseL3, configuracionHojas: 'fijo-corredizo', dobleCorrediza: false });
  assert.equal(despOX_L3.perfiles.find((p) => p.nombre.includes('Cerco Hoja Fija'))?.pzas, 1);
  assert.equal(despOX_L3.perfiles.find((p) => p.nombre.includes('Cerco Hoja Fija'))?.medidaCm, 117.3);
  assert.equal(despOX_L3.perfiles.find((p) => p.nombre.includes('Cerco Hoja Corrediza'))?.pzas, 1);
  assert.equal(despOX_L3.perfiles.find((p) => p.nombre.includes('Cerco Hoja Corrediza'))?.medidaCm, 116.3);
  assert.equal(despOX_L3.herrajes.find((h) => /Carretilla/i.test(h.nombre))?.cantidad, 2);
  assert.equal(despOX_L3.herrajes.find((h) => /Jaladera/i.test(h.nombre))?.cantidad, 1);

  // 3. Optimizador 6.10 m incluye la etiqueta 2 Hojas Corredizas (X-X)
  const optXX = optimizarPartidasTramos1D([
    {
      id: 'p-xx-1',
      categoria: 'ventanas',
      linea: '3',
      area: 'Sala',
      etiqueta: 'V1',
      anchoCm: 150,
      altoCm: 120,
      color: 'natural',
      vidrio: 'claro6',
      hojas: 2,
      apertura: 'corrediza',
      configuracionHojas: 'dos-corredizas',
      dobleCorrediza: true,
      sentidoPuerta: 'izq',
      puertaIntermedio: false,
      puertaEconomica: false,
      invertido: false,
      cantidad: 1,
      modoPrecio: 'm2',
      precioInput: 2200,
      cobrarMinM2: true,
      extraPct: 0,
      totalLinea: 3960,
      despiece: despXX_L3,
    },
  ]);
  const allOptNames = optXX.grupos.flatMap((g) => g.barras.flatMap((b) => b.cortes.map((z) => z.nombre)));
  assert.ok(
    allOptNames.some((n) => n.includes('2 Hojas Corredizas (X-X)')),
    'El Despiece 6.10 m debe mostrar la etiqueta 2 Hojas Corredizas (X-X)'
  );

  // 4. UI en TrabajoView, HojaCotizacionView, App.tsx y PDF Orden de Producción
  const trabajoSrc = readFileSync('src/components/TrabajoView.tsx', 'utf8');
  assert.match(trabajoSrc, /id="selector-config-hojas-corrediza"/);
  assert.match(trabajoSrc, /id="btn-config-hojas-ox"/);
  assert.match(trabajoSrc, /id="btn-config-hojas-xx"/);
  assert.match(trabajoSrc, /1 Fijo \+ 1 Corredizo \(O-X\)/);
  assert.match(trabajoSrc, /2 Corredizas \(X-X\)/);
  const hojaSrc = readFileSync('src/components/HojaCotizacionView.tsx', 'utf8');
  assert.match(hojaSrc, /getConfiguracionHojasLabel/);
  const pdfSrc = readFileSync('src/utils/pdfExport.ts', 'utf8');
  assert.match(pdfSrc, /getConfiguracionHojasLabel/);
  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /configuracionHojas:/);

  // 5. TallerConfig.stockMinimoPerfiles (0 = desactivado por defecto) + alerta visual de stock bajo
  assert.equal(DEFAULT_TALLER.stockMinimoPerfiles, 0);
  const kLow = makeInventarioKey('3', 'cabezal', 'natural', 'Cuprum');
  const kOk = makeInventarioKey('3', 'riel', 'natural', 'Cuprum');
  const lowAlerts = getPerfilesBajoStockMinimo({ [kLow]: 2, [kOk]: 6 }, 5);
  assert.equal(lowAlerts.length, 1);
  assert.equal(lowAlerts[0].perfilId, 'cabezal');
  assert.equal(lowAlerts[0].cantidad, 2);
  assert.equal(lowAlerts[0].threshold, 5);
  assert.equal(lowAlerts[0].faltante, 3);
  const tallerViewSrc = readFileSync('src/components/TallerView.tsx', 'utf8');
  assert.match(tallerViewSrc, /id="card-taller-stock-minimo"/);
  assert.match(tallerViewSrc, /id="inp-taller-stock-minimo"/);
  assert.match(tallerViewSrc, /id="taller-low-stock-alert"/);
  const invViewSrc = readFileSync('src/components/InventarioView.tsx', 'utf8');
  assert.match(invViewSrc, /id="inv-low-stock-alert-banner"/);
  assert.match(invViewSrc, /stockMinimoPerfiles/);

  // 6. Caché PWA v1.0.20 sincronizada y Admin Login / tarifas base intactas
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('125. Tolerancias predeterminadas por línea en TallerConfig, color visible en Mi Inventario, separación estricta perfilId+linea+color en Despiece/Optimizador 6.10m, 6 insumos sellador/remache pop y SW v1.0.20', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    APP_VERSION,
    APP_VERSION_LABEL,
    buildCompactExistenciasList,
    calcularCotizacion,
    calcularDespiece,
    consolidarMaterialesObra,
    DEFAULT_REFERENCE_PRICES,
    descontarInventarioPorPerfilColor,
    getHerrajeCatalogPrice,
    getToleranciasDefaultParaLinea,
    HERRAJES_INVENTARIO_CATALOGO,
    LINEAS_CONFIG,
    makeInventarioKey,
    resolveExistenciaUnitPrice,
  } = await import('./alumineroLogic');
  const {
    buildTramos610AcomodadosCards,
    optimizarPartidasTramos1D,
  } = await import('./modulacionLogic');
  const { DEFAULT_TALLER } = await import('./storageHelpers');

  // 1. Tolerancias predeterminadas por línea en TallerConfig
  assert.deepEqual(DEFAULT_TALLER.toleranciasPorLinea, {});
  const factoryL2 = getToleranciasDefaultParaLinea('2', {});
  assert.deepEqual(factoryL2, LINEAS_CONFIG['2'].toleranciasDefault);
  const customL2 = getToleranciasDefaultParaLinea('2', {
    '2': { marcoH: 4.8, hojaV: 3.5, hojaH: 6.0, vidAncho: 4.5, vidAlto: 14.0 },
  });
  assert.equal(customL2.marcoH, 4.8);
  assert.equal(customL2.hojaV, 3.5);
  assert.equal(customL2.hojaH, 6.0);
  assert.equal(customL2.vidAncho, 4.5);
  assert.equal(customL2.vidAlto, 14.0);
  // Otra línea sin personalización conserva sus valores de fábrica
  assert.deepEqual(
    getToleranciasDefaultParaLinea('europea', {
      '2': { marcoH: 4.8, hojaV: 3.5, hojaH: 6.0, vidAncho: 4.5, vidAlto: 14.0 },
    }),
    LINEAS_CONFIG.europea.toleranciasDefault
  );

  // 2. Color visible en Mi Inventario (buildCompactExistenciasList + UI badges)
  const keyNeg3 = makeInventarioKey('3', 'cabezal', 'negro', 'Cuprum');
  const keyNat3 = makeInventarioKey('3', 'cabezal', 'natural', 'Cuprum');
  const keyBl2 = makeInventarioKey('2', 'cabezal', 'blanco', 'Alumer');
  const compactList = buildCompactExistenciasList(
    { [keyNeg3]: 5, [keyNat3]: 4, [keyBl2]: 2 },
    {},
    []
  );
  const itemNeg = compactList.find((x) => x.inventarioKey === keyNeg3);
  assert.equal(itemNeg?.color, 'negro');
  assert.equal(itemNeg?.linea, '3');
  assert.match(itemNeg?.subtitulo || '', /Negro/);

  // 3. Separación estricta perfilId + linea + color en Despiece Total, Descuento Inventario y Optimizador 6.10 m
  const despL3Neg = calcularDespiece({
    linea: '3',
    anchoCm: 150,
    altoCm: 120,
    color: 'negro',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: { ...LINEAS_CONFIG['3'].toleranciasDefault },
  });
  const despL3Nat = calcularDespiece({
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
    cantidad: 1,
    tolerancias: { ...LINEAS_CONFIG['3'].toleranciasDefault },
  });
  const despL2Neg = calcularDespiece({
    linea: '2',
    anchoCm: 120,
    altoCm: 100,
    color: 'negro',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: { ...LINEAS_CONFIG['2'].toleranciasDefault },
  });

  const makePartida = (id: string, linea: '3' | '2', color: 'negro' | 'natural', desp: typeof despL3Neg) => ({
    id,
    categoria: 'ventanas' as const,
    linea,
    area: 'Sala',
    etiqueta: id,
    anchoCm: 150,
    altoCm: 120,
    color,
    vidrio: 'claro6' as const,
    hojas: 2,
    apertura: 'corrediza' as const,
    sentidoPuerta: 'izq' as const,
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    modoPrecio: 'm2' as const,
    precioInput: 2850,
    cobrarMinM2: true,
    extraPct: 0,
    totalLinea: 5130,
    despiece: desp,
  });

  const partidaL3Neg = makePartida('V-L3-NEG', '3', 'negro', despL3Neg);
  const partidaL3Nat = makePartida('V-L3-NAT', '3', 'natural', despL3Nat);
  const partidaL2Neg = makePartida('V-L2-NEG', '2', 'negro', despL2Neg);

  // Inventario con SOLO perfiles Naturales y Blancos — una ventana Negra NO debe jalar ni descontar tramos
  const invOnlyNatBl: Record<string, number> = {
    [makeInventarioKey('3', 'cabezal', 'natural', 'Cuprum')]: 10,
    [makeInventarioKey('3', 'cabezal', 'blanco', 'Cuprum')]: 10,
  };
  const consNegOnly = consolidarMaterialesObra([partidaL3Neg], invOnlyNatBl, {});
  const rowCabezalNeg = consNegOnly.find((r) => r.perfilId === 'cabezal');
  assert.equal(rowCabezalNeg?.color, 'negro');
  assert.equal(rowCabezalNeg?.linea, '3');
  assert.equal(rowCabezalNeg?.tramosDisponibles, 0, 'Ventana Negra nunca debe jalar tramos Naturales o Blancos');
  assert.equal(rowCabezalNeg?.tramosFaltantes, rowCabezalNeg?.tramosRequeridos);

  const afterDeductWrong = descontarInventarioPorPerfilColor(invOnlyNatBl, '3', 'cabezal', 'negro', 2);
  assert.equal(afterDeductWrong[makeInventarioKey('3', 'cabezal', 'natural', 'Cuprum')], 10, 'Nunca debe descontar tramos Naturales para ventana Negra');
  assert.equal(afterDeductWrong[makeInventarioKey('3', 'cabezal', 'blanco', 'Cuprum')], 10, 'Nunca debe descontar tramos Blancos para ventana Negra');

  const invWithNeg: Record<string, number> = {
    ...invOnlyNatBl,
    [makeInventarioKey('3', 'cabezal', 'negro', 'Cuprum')]: 5,
  };
  const afterDeductNeg = descontarInventarioPorPerfilColor(invWithNeg, '3', 'cabezal', 'negro', 2);
  assert.equal(afterDeductNeg[makeInventarioKey('3', 'cabezal', 'negro', 'Cuprum')], 3, 'Debe descontar exactamente 2 tramos Negros');
  assert.equal(afterDeductNeg[makeInventarioKey('3', 'cabezal', 'natural', 'Cuprum')], 10);
  assert.equal(afterDeductNeg[makeInventarioKey('3', 'cabezal', 'blanco', 'Cuprum')], 10);

  // Optimizador 6.10 m: L3 Negro, L3 Natural y L2 Negro deben generar 3 grupos de cabezal separados (perfilId + linea + color)
  const optStrict = optimizarPartidasTramos1D(
    [partidaL3Neg, partidaL3Nat, partidaL2Neg],
    [
      // Sobrante Blanco de L3 y sobrante Negro de L2 no deben contaminar L3 Negro
      { id: 'sob-l3-bl', linea: '3', perfilId: 'cabezal', color: 'blanco', largoM: 3.0, cantidad: 2, fecha: '2026-11-29' },
    ]
  );
  assert.equal(optStrict.sobrantesInventarioUsados, 0, 'Sobrante blanco no debe usarse en partidas negras ni naturales');
  const cabezalGroups = optStrict.grupos.filter((g) => g.perfilId === 'cabezal');
  assert.equal(cabezalGroups.length, 3, 'Debe separar exactamente L3 Negro, L3 Natural y L2 Negro');
  const keysCabezal = new Set(cabezalGroups.map((g) => `${g.linea}__${g.perfilId}__${g.color}`));
  assert.equal(keysCabezal.has('3__cabezal__negro'), true);
  assert.equal(keysCabezal.has('3__cabezal__natural'), true);
  assert.equal(keysCabezal.has('2__cabezal__negro'), true);

  const visualCards = buildTramos610AcomodadosCards(optStrict);
  const cardL3Neg = visualCards.find((c) => c.perfilId === 'cabezal' && c.linea === '3' && c.color === 'negro');
  const cardL2Neg = visualCards.find((c) => c.perfilId === 'cabezal' && c.linea === '2' && c.color === 'negro');
  assert.ok(cardL3Neg && cardL3Neg.acabado === 'Negro' && cardL3Neg.lineaNombre?.includes('3"'));
  assert.ok(cardL2Neg && cardL2Neg.acabado === 'Negro' && cardL2Neg.lineaNombre?.includes('2"'));

  // 4. Los 6 insumos/herrajes nuevos en catálogo, precios de referencia y cotizador
  const expectedNewSupplies = [
    { id: 'sellador_acrilico_blanco', nombre: 'Sellador Acrílico / Silicón Blanco', unidad: 'cartucho' },
    { id: 'sellador_acrilico_negro', nombre: 'Sellador Acrílico / Silicón Negro', unidad: 'cartucho' },
    { id: 'remache_pop_46_blanco', nombre: 'Remache Pop 46 Blanco', unidad: 'caja / ciento' },
    { id: 'remache_pop_46_negro', nombre: 'Remache Pop 46 Negro', unidad: 'caja / ciento' },
    { id: 'remache_pop_56_blanco', nombre: 'Remache Pop 56 Blanco', unidad: 'caja / ciento' },
    { id: 'remache_pop_56_negro', nombre: 'Remache Pop 56 Negro', unidad: 'caja / ciento' },
  ];
  for (const sup of expectedNewSupplies) {
    const found = HERRAJES_INVENTARIO_CATALOGO.find((h) => h.id === sup.id);
    assert.ok(found, `Debe existir ${sup.nombre} en HERRAJES_INVENTARIO_CATALOGO`);
    assert.equal(found.nombre, sup.nombre);
    assert.equal(found.unidad, sup.unidad);
    assert.ok(found.descripcion && found.descripcion.length > 10, `Debe incluir descripción para ${sup.nombre}`);
    assert.ok((found.precioSugerido || 0) > 0, `Debe incluir precio sugerido para ${sup.nombre}`);
    assert.equal(getHerrajeCatalogPrice(found, { [sup.id]: 199 }), 199, 'Debe respetar precio editable de taller');
    assert.ok(
      DEFAULT_REFERENCE_PRICES.items.some((r) => r.id === sup.id),
      `Debe existir ${sup.id} en DEFAULT_REFERENCE_PRICES`
    );
  }

  // Verificar resolveExistenciaUnitPrice y suma en calcularCotizacion
  const existHer = buildCompactExistenciasList({}, { sellador_acrilico_negro: 3 }, [])[0];
  assert.equal(
    resolveExistenciaUnitPrice(existHer, { herrajesPrecios: { sellador_acrilico_negro: 130 } }).price,
    130
  );
  const cotBase = calcularCotizacion({
    linea: '3',
    anchoCm: 150,
    altoCm: 120,
    color: 'negro',
    vidrio: 'claro6',
    modoPrecio: 'm2',
    precioInput: 2850,
    cantidad: 1,
    cobrarMinM2: true,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: 15,
    precioListaTramo: 850,
    despiece: despL3Neg,
  });
  const cotWithSupplies = calcularCotizacion({
    linea: '3',
    anchoCm: 150,
    altoCm: 120,
    color: 'negro',
    vidrio: 'claro6',
    modoPrecio: 'm2',
    precioInput: 2850,
    cantidad: 1,
    cobrarMinM2: true,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: 15,
    precioListaTramo: 850,
    despiece: despL3Neg,
    herrajesAdicionales: [
      { id: 'sellador_acrilico_negro', nombre: 'Sellador Acrílico / Silicón Negro', unidad: 'cartucho', cantidad: 2, precioUnitario: 105 },
      { id: 'remache_pop_46_negro', nombre: 'Remache Pop 46 Negro', unidad: 'caja / ciento', cantidad: 1, precioUnitario: 120 },
    ],
  });
  assert.equal(cotWithSupplies.herrajesAdicionalesMonto, 330);
  assert.equal(cotWithSupplies.totalFinal, cotBase.totalFinal + 330);

  // 5. Verificación UI en TallerView, InventarioView, HojaCotizacionView, Tramos610AcomodadosSection y TrabajoView
  const tallerSrc = readFileSync('src/components/TallerView.tsx', 'utf8');
  assert.match(tallerSrc, /id="card-taller-tolerancias-linea"/);
  assert.match(tallerSrc, /id="sel-taller-tol-linea"/);
  assert.match(tallerSrc, /id="card-taller-catalogo-herrajes"/);
  const invSrc = readFileSync('src/components/InventarioView.tsx', 'utf8');
  assert.match(invSrc, /data-color-badge=/);
  assert.match(invSrc, /data-herraje-price=/);
  const hojaSrc = readFileSync('src/components/HojaCotizacionView.tsx', 'utf8');
  assert.match(hojaSrc, /data-despiece-color=/);
  const tramosSrc = readFileSync('src/components/Tramos610AcomodadosSection.tsx', 'utf8');
  assert.match(tramosSrc, /data-tramo-card-color=/);
  assert.match(tramosSrc, /data-tramo-card-linea=/);
  const trabajoSrc = readFileSync('src/components/TrabajoView.tsx', 'utf8');
  assert.match(trabajoSrc, /id="card-herrajes-adicionales-cotizador"/);
  assert.match(trabajoSrc, /id="sel-cotizador-herraje-extra"/);

  // 6. SW v1.0.20 + Admin Login y tarifas base predeterminadas intactas
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('126. Contador superior derecho en tarjetas #view-menu .menu-grid-card, Robot 3D completo sin overlays fantasma + audio 13 personajes sin solapamiento, Vitalicio sin banner PRO, Mi Taller/Seguimiento colapsados y SW v1.0.20', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    APP_VERSION,
    APP_VERSION_LABEL,
    LINEAS_CONFIG,
    isEligibleForCloudBackup,
  } = await import('./alumineroLogic');
  const {
    ASSISTANT_CHARACTERS,
    ROBOT_VARIANT_OPTIONS,
    loadSelectedRobotVariant,
  } = await import('../components/AssistantCharacters');
  const {
    ASSISTANT_AUDIO_FADE_SEC,
    stopCurrentAssistantSound,
    playAssistantSound,
  } = await import('./assistantEffects');

  // 1. #view-menu .menu-grid-card sin globos azules flotantes de conteo, conservando contador PIEZAS en #btn-menu-hoja
  const menuSrc = readFileSync('src/components/MainMenuView.tsx', 'utf8');
  assert.match(menuSrc, /id="view-menu"/);
  assert.match(menuSrc, /menu-grid-card/);
  assert.doesNotMatch(menuSrc, /data-pending-quote-badge/);
  assert.doesNotMatch(menuSrc, /data-pending-partidas-badge/);
  assert.match(menuSrc, /id="btn-menu-hoja"/);
  assert.match(menuSrc, /\{hojaPiezasCount\} pzas/);

  // 2. Personajes: único Robot 3D azul (/avatars/robot.png) + 12 personajes animales con rig multicapa + audio MP3 real sin solapamiento
  assert.equal(ASSISTANT_CHARACTERS.length, 13);
  assert.equal(ROBOT_VARIANT_OPTIONS.length, 1);
  assert.equal(ROBOT_VARIANT_OPTIONS[0].id, 'classic');
  assert.equal(loadSelectedRobotVariant(), 'classic');

  const charSrc = readFileSync('src/components/AssistantCharacters.tsx', 'utf8');
  assert.doesNotMatch(charSrc, /data-character-motion-svg="tail-layer"/, 'No debe existir cola fantasma SVG sobre personajes 3D');
  assert.doesNotMatch(charSrc, /data-character-motion-svg="eye-hand-layer"/, 'No deben existir ojos geométricos planos SVG sobre personajes 3D');
  assert.match(charSrc, /\/avatars\/robot\.png/, 'El robot oficial debe usar /avatars/robot.png');
  assert.match(charSrc, /data-character-shadow="ground"/);
  assert.match(charSrc, /useNaturalBlink/);
  assert.match(charSrc, /CHARACTER_LAYER_RIGS/);

  assert.equal(ASSISTANT_AUDIO_FADE_SEC, 0.03);
  assert.equal(typeof stopCurrentAssistantSound, 'function');
  assert.equal(playAssistantSound('gatito', 'purr', false), false);
  const fxSrc = readFileSync('src/utils/assistantEffects.ts', 'utf8');
  assert.match(fxSrc, /export function stopCurrentAssistantSound/);
  assert.match(fxSrc, /gato-ronroneo\.mp3/);
  assert.match(fxSrc, /changuito\.mp3/);
  assert.match(fxSrc, /lobo\.mp3/);

  const cssSrc = readFileSync('src/index.css', 'utf8');
  assert.match(cssSrc, /assistant-motion-gatito/);
  assert.match(cssSrc, /assistant-motion-robot/);
  assert.match(cssSrc, /assistant-purring/);
  assert.match(cssSrc, /assistant-natural-blink/);
  assert.match(cssSrc, /prefers-reduced-motion: reduce/);

  // 3. Plan Vitalicio / PRO activo oculta promos de actualización PRO en CloudBackupModal y SideDrawer
  assert.equal(
    isEligibleForCloudBackup({ active: true, expiresAt: null, planCode: 'V', planLabel: 'Plan Vitalicio' }, false),
    true
  );
  assert.equal(
    isEligibleForCloudBackup({ active: true, expiresAt: Date.now() + 86400000, planCode: 'VITALICIO', planLabel: 'Licencia Vitalicia' }, false),
    true
  );
  assert.equal(
    isEligibleForCloudBackup({ active: true, expiresAt: Date.now() + 86400000 * 30, planCode: 'M', planLabel: 'Plan Mensual' }, false),
    false
  );
  const modalsSrc = readFileSync('src/components/Modals.tsx', 'utf8');
  assert.match(modalsSrc, /id="cloud-backup-vitalicio-status"/);
  assert.match(modalsSrc, /data-cloud-status="active-pro"/);
  assert.match(modalsSrc, /!effectiveEligible && !showRecoveryLogin/);

  // 4. Mi Taller sin tarjeta Apariencia y todos los acordeones cerrados por defecto + Seguimiento cerrado en Hoja
  const tallerSrc = readFileSync('src/components/TallerView.tsx', 'utf8');
  assert.doesNotMatch(tallerSrc, /id="card-taller-apariencia"/, 'Tarjeta Apariencia y Carátula debe quedar eliminada');
  assert.match(tallerSrc, /id="acc-taller-ajuste-masivo"/);
  for (const stateName of [
    'metricasOpen',
    'ajusteMasivoOpen',
    'tarifasOpen',
    'descuentosOpen',
    'formulasOpen',
    'historialOpen',
    'respaldoOpen',
  ]) {
    assert.match(tallerSrc, new RegExp(`const \\[${stateName},\\s*set\\w+\\]\\s*=\\s*useState\\(false\\)`));
  }
  const pubSrc = readFileSync('src/components/PublicidadTallerCard.tsx', 'utf8');
  assert.match(pubSrc, /const \[open, setOpen\] = useState\(false\);/);
  const hojaSrc = readFileSync('src/components/HojaCotizacionView.tsx', 'utf8');
  assert.match(hojaSrc, /const \[seguimientoOpen, setSeguimientoOpen\] = useState\(false\);/);
  assert.match(hojaSrc, /id="acc-hoja-seguimiento-recordatorios"/);

  // 5. SW v1.0.20 + Reglas de oro intactas
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('127. Robot Clásico SVG restaurado, rig multicapa natural con clip-path y MP3 reales, fórmula exacta Zoclo (Ancho - desc)/hojas, Cabezal === Riel sin diferencia de 2 mm, Catálogos Oficiales JSON y SW v1.0.20', async () => {
  const { existsSync, readFileSync, statSync } = await import('node:fs');
  const {
    APP_VERSION,
    APP_VERSION_LABEL,
    LINEAS_CONFIG,
    calcularMedidaZocloCorredizo,
    calcularDespiece,
  } = await import('./alumineroLogic');
  const { calcularModulacionCortes, MODULACION_SERIES, MODULACION_SUBLINEAS } = await import('./modulacionLogic');
  const {
    ASSISTANT_CHARACTERS,
    ROBOT_VARIANT_OPTIONS,
    CHARACTER_LAYER_RIGS,
    loadSelectedRobotVariant,
  } = await import('../components/AssistantCharacters');
  const {
    ASSISTANT_SOUND_FILES,
    CAT_PURR_SOUND_FILE,
    ASSISTANT_AUDIO_FADE_MS,
    resolveAssistantSoundUrl,
    playAssistantSound,
    stopCurrentAssistantSound,
  } = await import('./assistantEffects');

  // 1. Único Robot 3D oficial (/avatars/robot.png) sin variantes duplicadas
  assert.equal(ROBOT_VARIANT_OPTIONS.length, 1);
  assert.deepEqual(
    ROBOT_VARIANT_OPTIONS.map((v) => v.id),
    ['classic']
  );
  assert.equal(loadSelectedRobotVariant(), 'classic');
  const charSrc = readFileSync('src/components/AssistantCharacters.tsx', 'utf8');
  assert.match(charSrc, /\/avatars\/robot\.png/);
  assert.doesNotMatch(charSrc, /const AlumiBot3DSvg/);

  // 2. Rig multicapa natural en los 12 personajes animales + CSS cubic-bezier sin sincronización
  assert.equal(Object.keys(CHARACTER_LAYER_RIGS).length, 12);
  for (const rig of Object.values(CHARACTER_LAYER_RIGS)) {
    assert.ok(rig.tailAngleDeg >= 12 && rig.tailAngleDeg <= 25, 'Ángulo de cola debe estar en ±12–25°');
    assert.equal(rig.eyes.length, 2);
    assert.match(rig.eyelidGradient, /linear-gradient/);
  }
  for (const layerName of ['body', 'tail-base', 'tail-tip', 'head', 'ears', 'tool-arm', 'eyelids']) {
    assert.match(charSrc, new RegExp(`data-character-layer="${layerName}"`));
  }
  assert.match(charSrc, /--rig-gaze-x/);
  assert.match(charSrc, /--rig-gaze-y/);
  const cssSrc = readFileSync('src/index.css', 'utf8');
  for (const cls of [
    '.assistant-rig-body',
    '.assistant-rig-head',
    '.assistant-rig-ears',
    '.assistant-rig-tail-base',
    '.assistant-rig-tail-tip',
    '.assistant-rig-arm',
    '.assistant-rig-arm-lift',
    '.assistant-rig-tap-bounce',
    '.assistant-rig-paused',
  ]) {
    assert.ok(cssSrc.includes(cls), `src/index.css debe definir ${cls}`);
  }
  assert.match(cssSrc, /assistantRigTailBase[\s\S]*cubic-bezier/);
  assert.match(cssSrc, /assistantRigTailTip[\s\S]*cubic-bezier/);

  // 3. Archivos MP3 reales en public/assets/sounds/ + reproducción con new Audio() + caché en sw.js
  assert.equal(ASSISTANT_AUDIO_FADE_MS, 30);
  assert.equal(typeof stopCurrentAssistantSound, 'function');
  assert.equal(resolveAssistantSoundUrl('gatito', 'purr'), CAT_PURR_SOUND_FILE);
  assert.equal(resolveAssistantSoundUrl('gatito', 'tap'), '/assets/sounds/gato-miau.mp3');
  assert.equal(playAssistantSound('gatito', 'tap', false), false);
  const swSrc = readFileSync('public/sw.js', 'utf8');
  const allMp3Urls = Array.from(new Set([...Object.values(ASSISTANT_SOUND_FILES), CAT_PURR_SOUND_FILE]));
  assert.ok(allMp3Urls.length >= 14, 'Deben existir los 14 archivos MP3 reales (13 personajes + ronroneo)');
  for (const mp3Url of allMp3Urls) {
    const filePath = `public${mp3Url}`;
    assert.ok(existsSync(filePath), `Falta archivo real ${filePath}`);
    assert.ok(statSync(filePath).size > 1000, `${filePath} debe ser un MP3 válido no vacío`);
    assert.ok(swSrc.includes(`'${mp3Url}'`), `sw.js debe precachear ${mp3Url}`);
  }
  assert.equal(ASSISTANT_CHARACTERS.length, 13);

  // 4. Fórmula exacta de Zoclo corredizo: (Ancho total - descuento) / hojas
  assert.equal(calcularMedidaZocloCorredizo(100, 18, 2), 41);
  assert.equal(calcularMedidaZocloCorredizo(100, 16, 2), 42);
  assert.equal(calcularMedidaZocloCorredizo(150, 24, 3), 42);

  const findZoclo = <T extends { perfilId: string; nombre?: string; medidaCm: number }>(arr: T[]) =>
    arr.find((p) => p.perfilId === 'zoclo2v' || p.perfilId === 'zoclo' || (p.nombre || '').toLowerCase().includes('zoclo'));

  const baseTrabajo = {
    vidrio: 'claro6' as const,
    color: 'natural' as const,
    cantidad: 1,
    sentidoPuerta: 'izq' as const,
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
  };

  const dL3 = calcularDespiece({
    ...baseTrabajo,
    linea: '3',
    anchoCm: 100,
    altoCm: 120,
    hojas: 2,
    apertura: 'corrediza',
    tolerancias: LINEAS_CONFIG['3'].toleranciasDefault,
  });
  const zocloL3 = findZoclo(dL3.perfiles);
  assert.ok(zocloL3, 'Debe existir perfil zoclo en Línea 3"');
  assert.equal(zocloL3!.medidaCm, 41, 'Línea 3" 100cm 2 hojas: (100 - 18) / 2 = 41 cm');

  const dL3Custom = calcularDespiece({
    ...baseTrabajo,
    linea: '3',
    anchoCm: 100,
    altoCm: 120,
    hojas: 2,
    apertura: 'corrediza',
    tolerancias: { ...LINEAS_CONFIG['3'].toleranciasDefault, hojaH: 20 },
  });
  const zocloL3Custom = findZoclo(dL3Custom.perfiles);
  assert.equal(zocloL3Custom?.medidaCm, 40, 'Con hojaH personalizado 20 cm: (100 - 20) / 2 = 40 cm');

  const dL2 = calcularDespiece({
    ...baseTrabajo,
    linea: '2',
    anchoCm: 100,
    altoCm: 120,
    hojas: 2,
    apertura: 'corrediza',
    tolerancias: LINEAS_CONFIG['2'].toleranciasDefault,
  });
  const zocloL2 = findZoclo(dL2.perfiles);
  assert.equal(zocloL2?.medidaCm, 42, 'Línea 2" 100cm 2 hojas: (100 - 16) / 2 = 42 cm');

  const dEur = calcularDespiece({
    ...baseTrabajo,
    linea: 'europea',
    anchoCm: 120,
    altoCm: 120,
    hojas: 2,
    apertura: 'corrediza',
    tolerancias: { ...LINEAS_CONFIG.europea.toleranciasDefault, hojaH: 18 },
  });
  const zocloEur = findZoclo(dEur.perfiles);
  assert.equal(zocloEur?.medidaCm, 51, 'Europea 120cm hojaH=18 2 hojas: (120 - 18) / 2 = 51 cm');

  // 5. Cabezal y Riel exactamente iguales (0 mm de diferencia) en TODAS las líneas corredizas
  for (const lineaId of ['2', '3', 'europea'] as const) {
    const res = calcularDespiece({
      ...baseTrabajo,
      linea: lineaId,
      anchoCm: 145,
      altoCm: 120,
      hojas: 2,
      apertura: 'corrediza',
      tolerancias: LINEAS_CONFIG[lineaId].toleranciasDefault,
    });
    const cab = res.perfiles.find((p) => p.perfilId === 'cabezal');
    const riel = res.perfiles.find((p) => p.perfilId === 'riel');
    assert.ok(cab && riel, `Debe existir cabezal y riel en línea ${lineaId}`);
    assert.equal(cab!.medidaCm, riel!.medidaCm, `Cabezal y Riel deben ser idénticos en línea ${lineaId}`);
  }

  for (const serie of MODULACION_SERIES) {
    for (const sub of MODULACION_SUBLINEAS) {
      const modRes = calcularModulacionCortes({
        modeloId: 'win-corrediza',
        serieId: serie.id,
        sublineaId: sub.id,
        anchoCm: 100,
        altoCm: 120,
        conMosquitero: false,
      });
      if (serie.id === 'serie-4600') {
        const marcoH = modRes.perfiles.find((p) => p.id === 's4600_marco_h');
        const marcoV = modRes.perfiles.find((p) => p.id === 's4600_marco_v');
        assert.ok(marcoH && marcoV, 'Serie 4600 Monumental debe incluir marco horizontal y vertical 4601');
        assert.equal(marcoH!.medidaCm, 100);
        assert.equal(marcoV!.medidaCm, 120);
        continue;
      }
      const cab = modRes.perfiles.find((p) => p.perfilId === 'cabezal');
      const riel = modRes.perfiles.find((p) => p.perfilId === 'riel');
      assert.ok(cab && riel, `Modulación ${serie.id}/${sub.id} debe incluir cabezal y riel`);
      assert.equal(
        cab!.medidaCm,
        riel!.medidaCm,
        `Modulación ${serie.id}/${sub.id}: Cabezal (${cab!.medidaCm}) debe ser igual a Riel (${riel!.medidaCm})`
      );
      if (serie.id === 'linea-3' && sub.id === 'economica-hermetica') {
        const zoc = findZoclo(modRes.perfiles);
        assert.equal(zoc?.medidaCm, 41, 'Modulación Línea 3" económica 100cm => (100 - 18)/2 = 41 cm');
      }
    }
  }

  // 6. Catálogos Oficiales JSON completos + Acordeón colapsable en CatalogoView
  const jsonPath = 'public/catalogos/catalogos-oficiales.json';
  assert.ok(existsSync(jsonPath), 'Debe existir public/catalogos/catalogos-oficiales.json');
  const catalogJson = JSON.parse(readFileSync(jsonPath, 'utf8')) as {
    marcas: Array<{
      id: string;
      marca: string;
      linea: string;
      enlacesOficiales: Array<{ titulo: string; url: string }>;
      series: Array<{ id: string; nombre: string }>;
    }>;
  };
  assert.equal(catalogJson.marcas.length, 6);
  const euroalum = catalogJson.marcas.find((m) => m.id === 'indalum-euroalum');
  const extmetEsp = catalogJson.marcas.find((m) => m.id === 'extmet-linea-espanola');
  const extmetInd = catalogJson.marcas.find((m) => m.id === 'extmet-industrial-eme-v02');
  assert.ok(euroalum && euroalum.series.length >= 8 && euroalum.enlacesOficiales.length >= 3);
  assert.ok(extmetEsp && extmetEsp.series.length >= 23);
  assert.ok(extmetInd && extmetInd.series.length >= 12);
  const allSeriesNames = catalogJson.marcas.flatMap((m) => m.series.map((s) => s.nombre)).join(' | ');
  for (const required of [
    'Euroalum 2500',
    'Euroalum 4500',
    'Fijos Euroalum 4000 y 4500',
    'Serie Corrediza 8500',
    'Catálogo de Acabados LE V2026',
    'Serie Elevable 10500',
    'Serie Abatible 6500 RPT',
    'Louver Clipable Griglia',
    'Lama Móvil',
    'Ángulo Lados Iguales',
    'Tubo Cuadrado (Esquinas Cuadradas y Esquinas Redondas)',
    'Canales (Perfiles "U")',
    'Doble Tee',
    'Hexágonos',
    'Varilla Cuadrada',
  ]) {
    assert.ok(allSeriesNames.includes(required), `catalogos-oficiales.json debe incluir "${required}"`);
  }
  const catViewSrc = readFileSync('src/components/NotasAndCatalogoViews.tsx', 'utf8');
  assert.match(catViewSrc, /id="acc-catalogo-oficiales-json"/);
  assert.match(catViewSrc, /id="inp-buscar-catalogo-oficial"/);
  assert.match(catViewSrc, /\/catalogos\/catalogos-oficiales\.json/);
  assert.ok(swSrc.includes("'/catalogos/catalogos-oficiales.json'"), 'sw.js debe precachear catalogos-oficiales.json');

  // 7. Versión SW v1.0.20 y reglas de oro intactas
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('128. Encabezado ancho completo en Catálogo Oficial, stock mínimo opcional por pieza frecuente (0 global), acordiones colapsables cerrados por defecto y precisión de corte (Zoclo, Cabezal===Riel, 2 Corredizas X-X) + SW v1.0.21', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    APP_VERSION,
    APP_VERSION_LABEL,
    DEFAULT_INVENTARIO_MIN_THRESHOLD,
    LINEAS_CONFIG,
    calcularDespiece,
    calcularMedidaZocloCorredizo,
    getAlertasStockBajoTaller,
    getItemEffectiveMinStock,
    getPerfilesBajoStockMinimo,
    getPerfilStockBadgeStatus,
    makeHerrajeAlertKey,
    makeInventarioKey,
    sanitizeInventoryMinThreshold,
  } = await import('./alumineroLogic');
  const { calcularModulacionCortes } = await import('./modulacionLogic');
  const { DEFAULT_TALLER } = await import('./storageHelpers');

  // 1. Encabezado de Catálogo Oficial reorganizado a ancho completo + margen inferior + acordiones cerrados
  const catSrc = readFileSync('src/components/NotasAndCatalogoViews.tsx', 'utf8');
  assert.match(catSrc, /id="view-catalogo" className="screen-animate pb-6"/);
  assert.match(catSrc, /id="catalogo-header-top-row"/);
  const topRowIdx = catSrc.indexOf('id="catalogo-header-top-row"');
  const sugBtnIdx = catSrc.indexOf('id="btn-catalogo-sugerencias"');
  const h1Idx = catSrc.indexOf('Catálogo Oficial de Perfiles y Herrajes (México)');
  assert.ok(topRowIdx > 0 && sugBtnIdx > topRowIdx && h1Idx > sugBtnIdx, 'Botón Sugerir y badges deben ir en fila superior arriba del título principal');
  assert.match(catSrc, /const \[euroalumTablesOpen, setEuroalumTablesOpen\] = useState\(false\);/);
  assert.match(catSrc, /const \[lineasMexicoOpen, setLineasMexicoOpen\] = useState\(false\);/);
  assert.match(catSrc, /const \[herrajesTallerOpen, setHerrajesTallerOpen\] = useState\(false\);/);
  assert.match(catSrc, /id="acc-catalogo-fotos-taller"/);
  assert.match(catSrc, /id="acc-catalogo-herrajes-taller"/);

  // 2. Stock mínimo opcional únicamente en piezas elegidas (0 por defecto en todo el catálogo)
  assert.equal(DEFAULT_INVENTARIO_MIN_THRESHOLD, 0);
  assert.equal(DEFAULT_TALLER.stockMinimoPerfiles, 0);
  assert.equal(sanitizeInventoryMinThreshold(0), 0);
  assert.equal(getPerfilStockBadgeStatus(0, 0).level, 'none');
  const keyPerfilFreq = makeInventarioKey('3', 'riel', 'natural', 'Cuprum');
  const keyPerfilOther = makeInventarioKey('3', 'cabezal', 'natural', 'Cuprum');
  const keyHerrajeFreq = makeHerrajeAlertKey('sellador_acrilico_blanco');

  // Sin configurar alertas por pieza, 0 alertas por defecto aunque inventario tenga cantidades bajas
  assert.equal(
    getPerfilesBajoStockMinimo({ [keyPerfilFreq]: 1, [keyPerfilOther]: 0 }, 0).length,
    0,
    'Por defecto (0) no debe inundar la pantalla con alertas'
  );
  assert.equal(
    getAlertasStockBajoTaller({
      inventario: { [keyPerfilFreq]: 1, [keyPerfilOther]: 0 },
      inventarioHerrajes: { sellador_acrilico_blanco: 1 },
      alertasMap: {},
      globalThreshold: 0,
    }).length,
    0
  );

  // Al marcar únicamente 1 perfil y 1 herraje como frecuentes con mínimo de alerta, solo esos alertan
  const alertasMap = {
    [keyPerfilFreq]: { frecuente: true, minStock: 4 },
    [keyHerrajeFreq]: { frecuente: true, minStock: 6 },
  };
  assert.equal(getItemEffectiveMinStock(keyPerfilFreq, alertasMap, 0), 4);
  assert.equal(getItemEffectiveMinStock(keyPerfilOther, alertasMap, 0), 0);
  const selectiveAlerts = getAlertasStockBajoTaller({
    inventario: { [keyPerfilFreq]: 2, [keyPerfilOther]: 0 },
    inventarioHerrajes: { sellador_acrilico_blanco: 3, sellador_acrilico_negro: 0 },
    alertasMap,
    globalThreshold: 0,
  });
  assert.equal(selectiveAlerts.length, 2);
  assert.ok(selectiveAlerts.some((a) => a.tipo === 'perfil' && a.itemKey === keyPerfilFreq && a.faltante === 2));
  assert.ok(selectiveAlerts.some((a) => a.tipo === 'herraje' && a.itemKey === keyHerrajeFreq && a.faltante === 3));

  // 3. Acordiones colapsables cerrados por defecto en Inventario, Taller y Panel Admin
  const invSrc = readFileSync('src/components/InventarioView.tsx', 'utf8');
  assert.match(invSrc, /const \[accBulkPriceOpen, setAccBulkPriceOpen\] = useState\(false\);/);
  assert.match(invSrc, /const \[accResumenBodegaOpen, setAccResumenBodegaOpen\] = useState\(false\);/);
  assert.match(invSrc, /const \[accObrasAprobadasOpen, setAccObrasAprobadasOpen\] = useState\(false\);/);
  assert.match(invSrc, /id="acc-inv-bulk-price"/);
  assert.match(invSrc, /id="btn-existencias-filter-frecuentes"/);
  assert.match(invSrc, /id="btn-perfiles-filter-frecuentes"/);
  assert.match(invSrc, /id="btn-herrajes-filter-frecuentes"/);

  const tallerSrc = readFileSync('src/components/TallerView.tsx', 'utf8');
  assert.match(tallerSrc, /const \[publicidadOpen, setPublicidadOpen\] = useState\(false\);/);
  assert.match(tallerSrc, /id="acc-taller-publicidad"/);

  const adminSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminSrc, /import \{ CollapsibleAccordion \} from '\.\/CollapsibleAccordion';/);
  assert.match(adminSrc, /const \[accCloudUsuariosOpen, setAccCloudUsuariosOpen\] = useState\(false\);/);
  assert.match(adminSrc, /const \[accAuditoriaUsuariosOpen, setAccAuditoriaUsuariosOpen\] = useState\(false\);/);
  assert.match(adminSrc, /const \[accHerramientasRespaldoOpen, setAccHerramientasRespaldoOpen\] = useState\(false\);/);
  assert.match(adminSrc, /const \[accGaleriaAntesDespuesOpen, setAccGaleriaAntesDespuesOpen\] = useState\(false\);/);

  // 4. Estabilización matemática: Zoclo exacto, Cabezal === Riel (0 mm) y 2 Corredizas (X-X) en ambos motores
  assert.equal(calcularMedidaZocloCorredizo(100, 18, 2), 41);
  for (const linea of ['2', '3', 'europea', 'cancel-bano'] as const) {
    const res = calcularDespiece({
      linea,
      anchoCm: 100,
      altoCm: 100,
      color: 'natural',
      vidrio: 'claro6',
      hojas: 2,
      apertura: 'corrediza',
      configuracionHojas: 'dos-corredizas',
      sentidoPuerta: 'izq',
      puertaIntermedio: false,
      puertaEconomica: false,
      invertido: false,
      cantidad: 1,
      tolerancias: { ...LINEAS_CONFIG[linea].toleranciasDefault },
    });
    const cab = res.perfiles.find((c) => c.perfilId === (linea === 'cancel-bano' ? 'alumer_11174' : 'cabezal'));
    const riel = res.perfiles.find((c) => c.perfilId === (linea === 'cancel-bano' ? 'alumer_11387' : 'riel'));
    assert.ok(cab && riel, `Línea ${linea} debe incluir Cabezal/Riel Superior y Riel/Guía Inferior`);
    assert.equal(cab.medidaCm, riel.medidaCm, `Línea ${linea}: Cabezal (${cab.medidaCm}) debe igualar Riel (${riel.medidaCm})`);
    if (linea !== 'cancel-bano') {
      assert.ok(
        !res.perfiles.some((c) => /hoja fija|perfil fijo/i.test(c.nombre)),
        `Línea ${linea} en 2 Corredizas (X-X) NO debe incluir perfil fijo`
      );
    }
  }
  const modXX = calcularModulacionCortes({
    modeloId: 'win-corrediza',
    serieId: 'linea-3',
    sublineaId: 'comercial-hermetica',
    anchoCm: 100,
    altoCm: 100,
    conMosquitero: false,
    configuracionHojas: 'dos-corredizas',
  });
  const modCab = modXX.perfiles.find((c) => c.id === 'contramarco');
  const modRiel = modXX.perfiles.find((c) => c.id === 'riel');
  assert.ok(modCab && modRiel);
  assert.equal(modCab.medidaCm, modRiel.medidaCm, 'Modulación: Cabezal y Riel deben tener 0 mm de diferencia');
  assert.ok(!modXX.perfiles.some((c) => c.seccion === 'hoja-fija'), 'Modulación X-X no debe incluir sección hoja-fija');
  assert.equal(modXX.perfiles.find((c) => c.id === 'zoclo_movil')?.cantidad, 2);
  assert.equal(modXX.perfiles.find((c) => c.id === 'cerco_movil')?.cantidad, 2);

  // 5. SW v1.0.21 + Admin Login y tarifas base intactos
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('129. Indicador dinámico de partidas + animación fade-in y espaciado móvil en #view-menu .menu-grid-card, corrección de ContratoModal (top fijo + scrollTo(0,0), alto contraste Paso 1, barra sticky superior con pestañas/firmas/PDF) y SW v1.0.22', async () => {
  const { readFileSync } = await import('node:fs');
  const { APP_VERSION, APP_VERSION_LABEL, LINEAS_CONFIG } = await import('./alumineroLogic');

  // 1. #view-menu .menu-grid-card: indicador dinámico de partidas pendientes + fade-in + espaciado móvil
  const menuSrc = readFileSync('src/components/MainMenuView.tsx', 'utf8');
  const appSrc = readFileSync('src/App.tsx', 'utf8');
  const cssSrc = readFileSync('src/index.css', 'utf8');

  assert.match(appSrc, /hojaPartidasCount=\{hoja\.partidas\.length\}/);
  assert.doesNotMatch(menuSrc, /data-pending-partidas-badge/);
  assert.match(menuSrc, /--menu-card-delay/);
  assert.match(cssSrc, /@keyframes menuGridCardFadeIn/);
  assert.match(cssSrc, /#view-menu \.menu-grid-card\s*\{[\s\S]*animation:\s*menuGridCardFadeIn/);

  // 2. ContratoModal: posicionamiento fijo arriba + scrollTo(0,0), alto contraste Paso 1 y barra fija superior
  const contratoSrc = readFileSync('src/components/ContratoModal.tsx', 'utf8');
  assert.match(
    contratoSrc,
    /fixed inset-0 z-50 overflow-y-auto bg-slate-950\/80 flex items-start justify-center p-2 sm:p-4/
  );
  assert.match(contratoSrc, /window\.scrollTo\(0,\s*0\)/);
  assert.match(contratoSrc, /overlayRef\.current\.scrollTo\(0,\s*0\)/);
  assert.match(contratoSrc, /id="contrato-setup-pagos-box"/);
  assert.match(contratoSrc, /contrato-pagos-dark-box/);
  assert.match(contratoSrc, /text-slate-100/);
  assert.match(contratoSrc, /text-emerald-400/);
  assert.match(contratoSrc, /id="contrato-entrega-legible"/);
  assert.match(contratoSrc, /id="contrato-sticky-topbar"/);
  assert.match(contratoSrc, /sticky top-0 z-20/);
  assert.match(cssSrc, /#modal-contrato \.contrato-pagos-dark-box/);
  assert.match(cssSrc, /color-scheme:\s*light !important/);

  // Verificar que Vista Documento, Vista PDF, Firma Prestador, Firma Cliente y Descargar PDF están dentro de la barra fija superior
  const stickyStart = contratoSrc.indexOf('id="contrato-sticky-topbar"');
  const docAreaStart = contratoSrc.indexOf('id="contrato-print-area"');
  assert.ok(stickyStart > 0 && docAreaStart > stickyStart);
  const stickySection = contratoSrc.slice(stickyStart, docAreaStart);
  assert.match(stickySection, /id="btn-contrato-tab-documento"/);
  assert.match(stickySection, /id="btn-contrato-tab-pdf"/);
  assert.match(stickySection, /id="btn-contrato-firmar-prestador"/);
  assert.match(stickySection, /id="btn-contrato-firmar-cliente"/);
  assert.match(stickySection, /id="btn-contrato-pdf"/);

  // 3. SW v1.0.22 + Admin Login y tarifas base predeterminadas intactos
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('130. Focus Mode .menu-grid-card (padding compacto, badge negativo, flex-col), Escáner Croquis directo @google/genai (sin /api/scan-sketch), Lista Mostrador Kit Completo + IA Ahorro, Portal de Proveedores + Pedidos Vitalicio y Admin intacto (SW v1.0.23)', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    APP_VERSION,
    APP_VERSION_LABEL,
    LINEAS_CONFIG,
    buildKitCompletoMostrador,
    buildOrdenMostradorWhatsappText,
    calcularDespiece,
    consolidarMaterialesObra,
    isVitalicioLicense,
  } = await import('./alumineroLogic');
  const { normalizeScannedSketchResult } = await import('./levantamientoLogic');
  const {
    PEDIDO_PROVEEDOR_STEPS,
    buildMissingOrderItemsFromKit,
    buildOfficialSupplierCatalogTemplates,
    generateProveedorCode,
    getPedidoProgressIndex,
    normalizeProveedorCode,
    validateClabeSpei,
  } = await import('./proveedoresService');

  // 1. Focus Mode en #view-menu .menu-grid-card
  const menuSrc = readFileSync('src/components/MainMenuView.tsx', 'utf8');
  assert.match(menuSrc, /!overflow-visible/);
  assert.match(menuSrc, /flex flex-col justify-between/);
  assert.match(menuSrc, /p-2\.5 sm:p-3\.5/);
  assert.doesNotMatch(menuSrc, /data-pending-partidas-badge/);

  // 2. Escáner de Croquis con IA directo en cliente (1280px, gemini-3.5-flash-lite + fallback)
  const viteSrc = readFileSync('vite.config.ts', 'utf8');
  assert.match(viteSrc, /process\.env\.GEMINI_API_KEY/);
  const geminiClientSrc = readFileSync('src/utils/geminiClient.ts', 'utf8');
  assert.match(geminiClientSrc, /@google\/genai/);
  assert.match(geminiClientSrc, /gemini-3\.5-flash-lite/);
  assert.match(geminiClientSrc, /VITE_GEMINI_API_KEY/);
  assert.match(geminiClientSrc, /process\.env\.GEMINI_API_KEY/);
  assert.match(geminiClientSrc, /analyzeSketchWithGemini/);
  assert.match(geminiClientSrc, /suggestCostSavingsWithGemini/);

  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  assert.doesNotMatch(levSrc, /\/api\/scan-sketch/);
  assert.match(levSrc, /analyzeSketchWithGemini/);
  assert.match(levSrc, /maxWidth\s*=\s*1280/);

  const normScanMm = normalizeScannedSketchResult({
    tipo: 'ventana_corrediza',
    configuracionHojas: 'X-X',
    cantidadHojas: 2,
    anchoCm: 1500,
    altoCm: 1200,
    observaciones: 'Croquis en mm con dos hojas móviles',
  });
  assert.equal(normScanMm.tipo, 'Ventana Corrediza');
  assert.equal(normScanMm.anchoCm, 150);
  assert.equal(normScanMm.altoCm, 120);
  assert.equal(normScanMm.hojas, 2);
  assert.equal(normScanMm.hojasDistribucion, 'X-X');
  assert.equal(normScanMm.hojasCorredizas, 2);

  const normScanMeters = normalizeScannedSketchResult({
    tipo: 'puerta',
    anchoCm: 0.9,
    altoCm: 2.1,
    cantidadHojas: 1,
  });
  assert.equal(normScanMeters.tipo, 'Puerta');
  assert.equal(normScanMeters.anchoCm, 90);
  assert.equal(normScanMeters.altoCm, 210);

  // 3. Lista Inteligente de Mostrador (Kit Completo: perfiles + herrajes/escuadras/felpas/viniles)
  const desp = calcularDespiece({
    linea: '3',
    anchoCm: 140,
    altoCm: 120,
    color: 'negro',
    vidrio: 'claro6',
    hojas: 2,
    configuracionHojas: 'dos-corredizas',
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 2,
    tolerancias: { ...LINEAS_CONFIG['3'].toleranciasDefault },
  });
  const hojaSample = {
    folio: 'COT-130',
    fecha: '2026-11-30',
    cliente: 'Cliente Prueba',
    telefono: '5511223344',
    proyecto: 'Casa Lomas',
    notas: '',
    incluirIva: false,
    porcentajeAnticipo: 50,
    partidas: [
      {
        id: 'p-130',
        etiqueta: 'Ventana Sala',
        area: 'Sala',
        categoria: 'ventanas' as const,
        linea: '3' as const,
        lineaNombre: LINEAS_CONFIG['3'].nombre,
        apertura: 'corrediza' as const,
        anchoCm: 140,
        altoCm: 120,
        hojas: 2,
        configuracionHojas: 'dos-corredizas' as const,
        sentidoPuerta: 'izq' as const,
        puertaIntermedio: false,
        puertaEconomica: false,
        color: 'negro' as const,
        colorNombre: 'Negro',
        vidrio: 'claro6' as const,
        vidrioNombre: 'Claro 6 mm',
        cantidad: 2,
        areaM2: 1.68,
        areaCobradaM2: 1.68,
        modoPrecio: 'm2' as const,
        precioUnitarioM2: 2400,
        precioInput: 2400,
        invertido: false,
        cobrarMinM2: true,
        extraPct: 0,
        totalLinea: 9600,
        costoMaterialEstimado: 6400,
        gananciaLibre: 3200,
        margenPct: 33.3,
        despiece: desp,
      },
    ],
  };
  const consolidado = consolidarMaterialesObra(hojaSample.partidas, {}, {});
  const kit = buildKitCompletoMostrador(hojaSample, consolidado, {});
  assert.ok(kit.perfiles.length > 0, 'Kit mostrador incluye perfiles de aluminio');
  assert.ok(kit.accesorios.length > 0, 'Kit mostrador incluye herrajes/escuadras/felpas/viniles');
  assert.ok(
    kit.accesorios.some((h) => h.categoria === 'Felpa'),
    'Kit mostrador incluye felpa perimetral'
  );
  assert.ok(
    kit.accesorios.some((h) => h.categoria === 'Vinil'),
    'Kit mostrador incluye vinil de acristalamiento'
  );
  assert.ok(
    kit.accesorios.some((h) => h.categoria === 'Escuadra'),
    'Kit mostrador incluye escuadras / tornillería de armado'
  );
  assert.ok(
    kit.perfiles.every((p) => p.claveOficial && /negro/i.test(p.colorAcabado) && p.faltante >= 0),
    'Cada perfil del kit muestra clave oficial, color y faltante'
  );
  const ordenTxt = buildOrdenMostradorWhatsappText(kit, {
    tallerNombre: 'Taller Demo',
  });
  assert.match(ordenTxt, /ORDEN DE MOSTRADOR|ORDEN COMPLETA/i);
  assert.match(ordenTxt, /PERFILES DE ALUMINIO/i);
  assert.match(ordenTxt, /HERRAJES|ACCESORIOS/i);
  assert.match(ordenTxt, /Negro/);

  const missingItems = buildMissingOrderItemsFromKit(kit);
  assert.ok(missingItems.length > 0, 'Se generan partidas faltantes para enviar a proveedor');

  // 4. Licencia Vitalicio + Portal de Proveedores + Seguimiento de Pedidos
  assert.equal(isVitalicioLicense(null), false);
  assert.equal(
    isVitalicioLicense({
      active: true,
      planCode: 'M',
      planLabel: 'PRO Mensual',
      expiresAt: Date.now() + 86400000,
      tipo: 'pagado',
    }),
    false
  );
  assert.equal(
    isVitalicioLicense({
      active: true,
      planCode: 'P',
      planLabel: 'PRO Vitalicio',
      expiresAt: null,
      tipo: 'pagado',
    }),
    true
  );
  assert.equal(
    isVitalicioLicense({
      active: true,
      planCode: 'P',
      planLabel: 'Prueba Gratis',
      expiresAt: null,
      tipo: 'prueba_gratis',
    }),
    false
  );

  const code = generateProveedorCode('Aluminios del Centro');
  assert.match(code, /^PROV-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(normalizeProveedorCode(` ${code.toLowerCase()} `), code);
  assert.equal(validateClabeSpei('012180001234567890'), true);
  assert.equal(validateClabeSpei('12345'), false);
  assert.equal(PEDIDO_PROVEEDOR_STEPS.length, 4);
  assert.equal(getPedidoProgressIndex('Enviado'), 0);
  assert.equal(getPedidoProgressIndex('Recibido'), 1);
  assert.equal(getPedidoProgressIndex('En preparación'), 1);
  assert.equal(getPedidoProgressIndex('Listo para entrega'), 2);
  assert.equal(getPedidoProgressIndex('Entregado'), 3);

  const catalogTemplates = buildOfficialSupplierCatalogTemplates();
  assert.ok(catalogTemplates.length >= 10, 'Portal de proveedores ofrece claves oficiales pre-cargadas');

  // Verificar existencia de componentes, botones y reglas Firestore
  const hojaSrc = readFileSync('src/components/HojaCotizacionView.tsx', 'utf8');
  assert.match(hojaSrc, /id="hoja-kit-completo-mostrador"/);
  assert.match(hojaSrc, /id="btn-copiar-orden-mostrador"/);
  assert.match(hojaSrc, /id="btn-ia-bajar-costo"/);
  assert.match(hojaSrc, /PedidosProveedoresPanel/);

  const drawerSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.match(drawerSrc, /id="btn-drawer-portal-proveedores"/);
  assert.match(drawerSrc, /id="btn-drawer-brand-secret"/);

  const adminDashSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminDashSrc, /id:\s*'proveedores',\s*label:\s*'Proveedores'/);
  assert.match(adminDashSrc, /AdminProveedoresTab/);

  const rulesSrc = readFileSync('firestore.rules', 'utf8');
  assert.match(rulesSrc, /match \/proveedores\/\{proveedorId\}/);
  assert.match(rulesSrc, /match \/pedidos_proveedores\/\{pedidoId\}/);

  // 5. SW v1.0.23 + Admin Login (?Admin=OlmosHer1983, 5 clics) y tarifas base predeterminadas intactos
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /PortalProveedoresView/);
  assert.match(appSrc, /isVitalicio=\{isVitalicioLicense\(licencia\)\}/);
});

test('131. Optimización de rendimiento PWA (lazy loading, memoización, Firestore batching + onSnapshot solo en Admin, WebP upload) + Catálogos Oficiales Indalum Euroalum / EXTMET Línea Española / EME V02 + SW v1.0.24', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const { APP_VERSION, APP_VERSION_LABEL, LINEAS_CONFIG } = await import('./alumineroLogic');
  const { resolveCompressedImageDataUrl } = await import('./storageHelpers');
  const {
    enqueueDeviceAnalyticsHeartbeat,
    getPendingAnalyticsQueueSize,
  } = await import('./cloudSync');

  // 1. WebP upload helper prefers image/webp and falls back cleanly if WebP isn't supported
  const webpResult = resolveCompressedImageDataUrl(
    {
      toDataURL: (mime) =>
        mime === 'image/webp' ? 'data:image/webp;base64,UklGRh4AAABXRUJQ' : 'data:image/jpeg;base64,/9j/',
    },
    0.8,
    false
  );
  assert.ok(webpResult.startsWith('data:image/webp;base64,'), 'Debe priorizar image/webp al subir fotos nuevas');

  const pngFallback = resolveCompressedImageDataUrl(
    {
      toDataURL: (mime) =>
        mime === 'image/png' ? 'data:image/png;base64,iVBORw0KGgo=' : 'data:image/png;base64,iVBORw0KGgo=',
    },
    0.8,
    true
  );
  assert.ok(pngFallback.startsWith('data:image/png;base64,'), 'Debe hacer fallback limpio a PNG cuando tiene transparencia y el navegador no soporta WebP');

  const jpegFallback = resolveCompressedImageDataUrl(
    {
      toDataURL: (mime) =>
        mime === 'image/jpeg' ? 'data:image/jpeg;base64,/9j/4AAQ' : 'data:image/png;base64,fallback',
    },
    0.8,
    false
  );
  assert.ok(jpegFallback.startsWith('data:image/jpeg;base64,'), 'Debe hacer fallback limpio a JPEG sin transparencia si no hay WebP');

  // 2. Firestore analytics batching queue coalesces heartbeats per device and uses writeBatch
  enqueueDeviceAnalyticsHeartbeat({
    deviceId: 'test-batch-device-131',
    cliente: 'Taller Prueba Batch',
    minutesDelta: 1,
  });
  enqueueDeviceAnalyticsHeartbeat({
    deviceId: 'test-batch-device-131',
    cliente: 'Taller Prueba Batch',
    minutesDelta: 1,
  });
  assert.ok(getPendingAnalyticsQueueSize() >= 1, 'La cola de analítica debe acumular heartbeats por dispositivo');

  const cloudSyncSrc = readFileSync('src/utils/cloudSync.ts', 'utf8');
  assert.match(cloudSyncSrc, /writeBatch/);
  assert.match(cloudSyncSrc, /export async function flushAnalyticsBatch/);
  assert.match(cloudSyncSrc, /export async function fetchReferencePricesOnce/);
  assert.match(cloudSyncSrc, /export async function fetchAdminMessagesOnce/);

  // 3. Lazy loading (agrupado en lazyViews.ts) & Admin-only onSnapshot in App.tsx, FloatingAssistant.tsx, HojaCotizacionView.tsx, TrabajoView.tsx, TallerView.tsx, LevantamientoRapido.tsx
  const appSrc = readFileSync('src/App.tsx', 'utf8');
  const lazyViewsSrc = readFileSync('src/components/lazyViews.ts', 'utf8');
  assert.match(lazyViewsSrc, /export const AdminDashboardView = lazy\(/);
  assert.match(lazyViewsSrc, /export const LevantamientoRapido = lazy\(/);
  assert.match(appSrc, /from '\.\/components\/lazyViews'/);
  assert.match(appSrc, /if \(displayedView !== 'admin'\) return;/);
  assert.match(appSrc, /fetchReferencePricesOnce\(\)/);
  assert.match(appSrc, /fetchAdminMessagesOnce\(\)/);
  assert.match(appSrc, /enqueueDeviceAnalyticsHeartbeat\(/);

  const floatingSrc = readFileSync('src/components/FloatingAssistant.tsx', 'utf8');
  assert.match(floatingSrc, /RobotClassicImmediate[\s\S]*from '\.\/RobotClassicImmediate'/);
  assert.match(floatingSrc, /const LazyExtraAssistantCharacter = lazy\(/);
  assert.match(floatingSrc, /const LazyAssistantCharacterGallery = lazy\(/);
  assert.match(floatingSrc, /import\('\.\.\/utils\/assistantEffects'\)/);
  assert.ok(existsSync('src/components/RobotClassicImmediate.tsx'));
  assert.ok(existsSync('src/components/AssistantCharacterGallery.tsx'));
  assert.ok(existsSync('src/utils/assistantUiHelpers.ts'));

  const hojaSrc = readFileSync('src/components/HojaCotizacionView.tsx', 'utf8');
  assert.match(hojaSrc, /const LazyContratoModal = lazy\(/);
  assert.match(hojaSrc, /const LazyPdfPreviewModal = lazy\(/);
  const modLazySrc = readFileSync('src/components/ModulacionCortesView.tsx', 'utf8');
  assert.match(modLazySrc, /await import\('\.\.\/utils\/pdfExport'\)/);
  assert.match(hojaSrc, /await import\('\.\.\/utils\/geminiClient'\)/);
  assert.match(hojaSrc, /const consolidado = useMemo\(/);

  const trabajoSrc = readFileSync('src/components/TrabajoView.tsx', 'utf8');
  assert.match(trabajoSrc, /await import\('\.\.\/utils\/pdfExport'\)/);
  assert.ok(!trabajoSrc.includes("import { generarPdfTecnico } from '../utils/pdfExport'"));

  const tallerSrc = readFileSync('src/components/TallerView.tsx', 'utf8');
  assert.match(tallerSrc, /import\('\.\.\/utils\/pdfExport'\)/);

  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  assert.match(levSrc, /await import\('\.\.\/utils\/geminiClient'\)/);

  // 4. Catálogos Oficiales JSON — exact Indalum Euroalum, EXTMET Línea Española & EXTMET Industrial EME V02 URLs
  const catalogRaw = readFileSync('public/catalogos/catalogos-oficiales.json', 'utf8');
  const catalogJson = JSON.parse(catalogRaw) as {
    version: string;
    marcas: Array<{
      id: string;
      enlacesOficiales: Array<{ titulo: string; url: string }>;
      series: Array<{ id: string; nombre: string; enlaceFicha: string; enlacesPdf?: Array<{ label: string; url: string }> }>;
    }>;
  };
  assert.equal(catalogJson.version, '2026.3');
  for (const exactUrl of [
    'https://indalum.com.mx/descargas/Indalum-Catalogo-Linea-Euroalum.pdf',
    'https://indalum.com.mx/descargas/Indalum-Folleto-Euroalum.pdf',
    'https://indalum.com.mx/descargas/Indalum-Catalogo-Herrajes-y-Accesorios-Euroalum.pdf',
    'https://lineaespanola.com/wp-content/uploads/2025/01/Serie-8500-Catalogo-Comercial-0725-web.pdf',
    'https://lineaespanola.com/wp-content/uploads/2025/07/Serie-8500-Catalogo-Tecnico-0725-web.pdf',
    'https://lineaespanola.com/wp-content/uploads/2025/01/Serie-4000-Catalogo-Comercial-0725-web.pdf',
    'https://lineaespanola.com/wp-content/uploads/2025/07/Serie-4000-Catalogo-Tecnico-0725-web.pdf',
    'https://lineaespanola.com/wp-content/uploads/2026/08/01-Catalogo-Comercial-Serie-Corrediza-7000-Rev.01_2026.08-Web.pdf',
    'https://lineaespanola.com/wp-content/uploads/2026/04/Ficha-Lambirn-Extrusiones-Metalicas.pdf',
    'https://lineaespanola.com/wp-content/uploads/2026/06/Ficha-tecnica-comercial-Zoclo-de-Alumino-CM.pdf',
    'https://lineaespanola.com/wp-content/uploads/2026/08/01-Catalogo-Acabados-LE-V2026-CM.pdf',
    'https://lineaespanola.com/wp-content/uploads/2024/12/Catalogo-serie-1400-2023.pdf',
    'https://lineaespanola.com/wp-content/uploads/2024/12/Catalogo-serie-6000-2023.pdf',
    'https://lineaespanola.com/wp-content/uploads/2024/12/Catalogo-serie-3500-2023.pdf',
    'https://lineaespanola.com/wp-content/uploads/2024/12/Catalogo-serie-3600-2023.pdf',
    'https://lineaespanola.com/wp-content/uploads/2025/01/Serie-Corrediza-4600-RPT-070224_01.pdf',
    'https://lineaespanola.com/wp-content/uploads/2024/12/Catalogo-serie-10000-2023.pdf',
    'https://lineaespanola.com/wp-content/uploads/2024/12/Catalogo-serie-6400-2023.pdf',
    'https://lineaespanola.com/wp-content/uploads/2024/12/Catalogo-serie-10500-2023.pdf',
    'https://lineaespanola.com/wp-content/uploads/2025/01/Serie-Abatible-6500-RPT-111223_01.pdf',
    'https://lineaespanola.com/wp-content/uploads/2025/01/Catalogo-2500-RPT-2022-temp.pdf',
    'https://lineaespanola.com/wp-content/uploads/2025/01/Catalogo-2400-RPT-2022.pdf',
    'https://lineaespanola.com/wp-content/uploads/2025/01/Catalogo_Fachadas_Extrusiones_Metalicas-V02.pdf',
    'https://lineaespanola.com/wp-content/uploads/2025/01/Catalogo-de-herrajes-090725-web.pdf',
    'https://lineaespanola.com/wp-content/uploads/2025/01/Cortina-Antihuracan-2023-A.pdf',
    'https://lineaespanola.com/wp-content/uploads/2025/01/Ficha-tecnica-griglia-correccion-compressed.pdf',
    'https://lineaespanola.com/wp-content/uploads/2025/01/00-Ficha-Tecnica-Lama-Movil-p_web.pdf',
  ]) {
    assert.ok(catalogRaw.includes(exactUrl), `catalogos-oficiales.json debe incluir URL oficial exacta: ${exactUrl}`);
  }

  const extmetEsp = catalogJson.marcas.find((m) => m.id === 'extmet-linea-espanola');
  const s8500 = extmetEsp?.series.find((s) => s.id === 'extmet-corrediza-8500');
  const s4000 = extmetEsp?.series.find((s) => s.id === 'extmet-abatible-4000');
  assert.equal(s8500?.enlacesPdf?.length, 2, 'Serie Corrediza 8500 debe incluir PDF Comercial y PDF Técnico');
  assert.equal(s4000?.enlacesPdf?.length, 2, 'Serie Abatible 4000 debe incluir PDF Comercial y PDF Técnico');

  // 5. SW v1.0.24 synced + tarifas base & Admin Login intact
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('132. Indicador online/offline en TopBar, medidas estándar vidrio 2.60 m, Línea 1400, buscador Existencias y modal Encabezado PDF sincronizado (v1.0.25)', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    APP_VERSION,
    APP_VERSION_LABEL,
    LINEAS_CONFIG,
    STANDARD_GLASS_SHEET_PRESETS,
    calcularDespiece,
    normalizeLineaId,
  } = await import('./alumineroLogic');

  // 1. Indicador offline en TopBar (se retiró la píldora verde Wi-Fi 'En línea' en v1.0.36 para dejar espacio al título completo)
  const topBarSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.doesNotMatch(topBarSrc, /id="topbar-connection-status"/);
  assert.doesNotMatch(topBarSrc, /data-connection-status="online"/);
  assert.match(topBarSrc, /data-connection-status="offline"/);
  const pwaHookSrc = readFileSync('src/utils/usePWAInstall.ts', 'utf8');
  assert.match(pwaHookSrc, /window\.addEventListener\('online'/);
  assert.match(pwaHookSrc, /window\.addEventListener\('offline'/);

  // 2. Medidas estándar de hojas de vidrio de 2.60 m en Optimizador e Inventario
  const expected260: Array<[number, number]> = [
    [260, 100],
    [260, 120],
    [260, 140],
    [260, 180],
    [260, 230],
  ];
  for (const [w, h] of expected260) {
    assert.ok(
      STANDARD_GLASS_SHEET_PRESETS.some((p) => p.w === w && p.h === h),
      `STANDARD_GLASS_SHEET_PRESETS debe incluir ${w}x${h} cm`
    );
  }
  const vidrioOptSrc = readFileSync('src/components/VidrioOptimizerView.tsx', 'utf8');
  const invSrc = readFileSync('src/components/InventarioView.tsx', 'utf8');
  assert.match(vidrioOptSrc, /STANDARD_GLASS_SHEET_PRESETS/);
  assert.match(invSrc, /STANDARD_GLASS_SHEET_PRESETS/);

  // 3. Línea 1400 (Serie 1400) disponible en Cotizador, Inventario y Fórmulas sin alterar tarifas base
  assert.ok(LINEAS_CONFIG['1400'], 'LINEAS_CONFIG debe incluir la clave 1400');
  assert.match(LINEAS_CONFIG['1400'].nombre, /Línea 1400 \(Serie 1400\)/);
  assert.equal(normalizeLineaId('1400'), '1400');
  assert.equal(normalizeLineaId('serie-1400'), '1400');
  const desp1400 = calcularDespiece({
    linea: '1400',
    anchoCm: 150,
    altoCm: 120,
    cantidad: 1,
    color: 'natural',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    tolerancias: LINEAS_CONFIG['1400'].toleranciasDefault,
  });
  assert.ok(desp1400.perfiles.length > 0, 'calcularDespiece debe calcular perfiles para Línea 1400');
  const trabajoSrc = readFileSync('src/components/TrabajoView.tsx', 'utf8');
  assert.match(trabajoSrc, /'1400'/);
  assert.match(trabajoSrc, /id="sel-trabajo-linea-serie"/);
  assert.match(invSrc, /'1400'/);
  assert.match(invSrc, /id="sel-inv-linea-serie"/);
  // Tarifas base existentes intactas
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);

  // 4. Buscador rápido de perfiles y captura simultánea de Existencia + Stock Mínimo Sugerido
  assert.match(invSrc, /id="inv-existencias-quick-capture"/);
  assert.match(invSrc, /id="inp-existencias-perfil-search"/);
  assert.match(invSrc, /id="inp-existencias-quick-tramos"/);
  assert.match(invSrc, /id="inp-existencias-quick-sobrante-m"/);
  assert.match(invSrc, /id="inp-existencias-quick-min-stock"/);
  assert.match(invSrc, /Cantidad sugerida en stock \(Mínimo\)/);

  // 5. Modal Personalizar Encabezado PDF (Logo y Contacto) con layout fijo + scroll interno + sincronización Cotización/Contrato
  const pdfHeaderModalSrc = readFileSync('src/components/PdfHeaderCustomizer.tsx', 'utf8');
  assert.match(
    pdfHeaderModalSrc,
    /fixed inset-0 z-\[10050\] flex items-center justify-center p-4 bg-black\/75 backdrop-blur-sm/
  );
  assert.match(
    pdfHeaderModalSrc,
    /w-full max-w-md max-h-\[88vh\] flex flex-col rounded-2xl overflow-hidden/
  );
  assert.match(pdfHeaderModalSrc, /flex-1 overflow-y-auto p-4 space-y-4/);
  assert.match(pdfHeaderModalSrc, /shrink-0 p-4 border-t/);
  assert.match(pdfHeaderModalSrc, /Personalizar Encabezado PDF \(Logo y Contacto\)/);
  assert.match(pdfHeaderModalSrc, /createPortal\(/);

  const hojaSrc = readFileSync('src/components/HojaCotizacionView.tsx', 'utf8');
  const contratoSrc = readFileSync('src/components/ContratoModal.tsx', 'utf8');
  assert.match(hojaSrc, /<LazyContratoModal[\s\S]*onUpdateTaller=\{onUpdateTaller\}/);
  assert.match(contratoSrc, /PdfHeaderCustomizerModal/);
  assert.match(contratoSrc, /id="btn-contrato-personalizar-encabezado"/);
  assert.match(contratoSrc, /id="btn-contrato-setup-personalizar-encabezado"/);
  assert.match(contratoSrc, /taller\.pdfHeader/);

  // 6. Versión PWA v1.0.25 sincronizada y Admin Login intacto
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('133. Catálogo 32 Estados de México, Bolsa de Materiales comunitaria, Ventana de Protección/Proyección y reglas Firestore (v1.0.26)', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    ESTADOS_MEXICO,
    TODO_MEXICO_FILTER,
    isValidEstadoMexico,
    normalizeEstadoMexico,
    inferEstadoFromUbicacion,
    formatEstadoMunicipio,
    countWorkshopsByEstado,
  } = await import('./mexicoStates.ts');

  // 1. Catálogo oficial de los 32 Estados de México
  assert.equal(ESTADOS_MEXICO.length, 32, 'Debe contener exactamente los 32 estados de México');
  assert.equal(new Set(ESTADOS_MEXICO).size, 32, 'No debe haber estados duplicados');
  assert.equal(isValidEstadoMexico('Morelos'), true);
  assert.equal(isValidEstadoMexico('Ciudad de México'), true);
  assert.equal(isValidEstadoMexico('Estado de México'), true);
  assert.equal(isValidEstadoMexico('Narnia'), false);

  assert.equal(normalizeEstadoMexico('cdmx'), 'Ciudad de México');
  assert.equal(normalizeEstadoMexico('edomex'), 'Estado de México');
  assert.equal(normalizeEstadoMexico('nuevo leon'), 'Nuevo León');
  assert.equal(normalizeEstadoMexico('yucatan'), 'Yucatán');
  assert.equal(inferEstadoFromUbicacion('Cuernavaca, Morelos'), 'Morelos');
  assert.equal(inferEstadoFromUbicacion('Zapopan, Jal.'), 'Jalisco');
  assert.equal(formatEstadoMunicipio('Morelos', 'Cuernavaca'), 'Cuernavaca, Morelos');

  const counts = countWorkshopsByEstado([
    { estado: 'Morelos' },
    { ubicacion: 'Jiutepec, Morelos' },
    { estado: 'Jalisco' },
    { ubicacion: 'Monterrey, Nuevo León' },
    { ubicacion: '' },
  ]);
  assert.equal(counts.countsMap['Morelos'], 2);
  assert.equal(counts.countsMap['Jalisco'], 1);
  assert.equal(counts.countsMap['Nuevo León'], 1);
  assert.equal(counts.unassignedCount, 1);
  assert.equal(counts.byEstado[0]?.estado, 'Morelos');
  assert.equal(counts.byEstado[0]?.count, 2);

  // 2. Nuevos modelos de ventana (Protección y Proyección) + Guillotina y Oscilobatiente intactos
  const baseParams = {
    tipo: 'ventana' as const,
    anchoCm: 120,
    altoCm: 120,
    cantidad: 1,
    hojas: 2 as const,
    vidrio: 'claro6' as const,
    color: 'blanco' as const,
    mosquitero: false,
    tipoPuerta: 'batiente' as const,
    sentidoPuerta: 'izq' as const,
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
  };

  for (const linea of ['3', '1400', 'europea'] as const) {
    const tol = LINEAS_CONFIG[linea].toleranciasDefault;
    const despProt = calcularDespiece({
      ...baseParams,
      linea,
      apertura: 'proteccion',
      tolerancias: tol,
    });
    assert.ok(
      despProt.perfiles.some((p) => /barrote|tubular/i.test(p.nombre)),
      `Ventana de Protección (${linea}) debe incluir barrotes tubulares`
    );
    assert.ok(
      despProt.herrajes.some((h) => /soporte|remache|anclaje/i.test(h.nombre)),
      `Ventana de Protección (${linea}) debe incluir soportes/anclajes`
    );

    const despProy = calcularDespiece({
      ...baseParams,
      linea,
      apertura: 'proyeccion',
      tolerancias: tol,
    });
    assert.ok(
      despProy.herrajes.some((h) => /brazo.*proyecci[oó]n/i.test(h.nombre)),
      `Ventana de Proyección (${linea}) debe incluir brazos de proyección`
    );
    assert.ok(
      despProy.herrajes.some((h) => /cremona|manija/i.test(h.nombre)),
      `Ventana de Proyección (${linea}) debe incluir cremona o manija`
    );

    const despGuill = calcularDespiece({
      ...baseParams,
      linea,
      apertura: 'guillotina',
      tolerancias: tol,
    });
    assert.ok(
      despGuill.herrajes.some((h) => /balance|contrapeso/i.test(h.nombre)),
      `Ventana de Guillotina (${linea}) debe mantenerse intacta con balances`
    );

    const despOsc = calcularDespiece({
      ...baseParams,
      linea,
      apertura: 'oscilobatiente',
      tolerancias: tol,
    });
    assert.ok(
      despOsc.herrajes.some((h) => /oscilobatiente/i.test(h.nombre)),
      `Ventana Oscilobatiente (${linea}) debe mantenerse intacta con kit oscilobatiente`
    );
  }

  // 3. Lógica de Bolsa de Materiales (TTL 30 días, estado vacío inteligente con fallback a Todo México, WhatsApp)
  const {
    MARKETPLACE_TTL_DAYS,
    MARKETPLACE_TTL_MS,
    isMarketplacePostActive,
    getMarketplaceDaysRemaining,
    filterMarketplacePosts,
    buildMarketplaceWhatsAppUrl,
    validateMarketplaceDraft,
    isMarketplacePostAuthor,
  } = await import('./marketplaceService.ts');

  assert.equal(MARKETPLACE_TTL_DAYS, 30);
  const now = 1_770_000_000_000;
  const activePostMorelos = {
    id: 'mkt-morelos-1',
    tipo: 'venta' as const,
    categoria: 'perfiles' as const,
    titulo: '4 tramos Riel Superior 3" Blanco Cuprum',
    marcaLinea: 'Cuprum 3"',
    claveMedida: '3011 · 6.10 m',
    colorAcabado: 'Blanco',
    cantidad: '4 tramos',
    precioMxn: 1400,
    descripcion: 'Nuevos sin rayones',
    estado: 'Morelos' as const,
    municipio: 'Cuernavaca',
    whatsapp: '7771234567',
    autorNombre: 'Taller Olmos',
    autorTaller: 'Aluminio Olmos',
    autorUid: 'uid-author-1',
    autorDeviceId: 'ALM-TEST01',
    estatus: 'activo' as const,
    createdAt: now - 5 * 24 * 60 * 60 * 1000,
    expiresAt: now - 5 * 24 * 60 * 60 * 1000 + MARKETPLACE_TTL_MS,
    updatedAt: now - 5 * 24 * 60 * 60 * 1000,
  };
  const expiredPost = {
    ...activePostMorelos,
    id: 'mkt-expired-1',
    createdAt: now - 35 * 24 * 60 * 60 * 1000,
    expiresAt: now - 5 * 24 * 60 * 60 * 1000,
  };
  const closedPost = {
    ...activePostMorelos,
    id: 'mkt-closed-1',
    estatus: 'cerrado' as const,
  };

  assert.equal(isMarketplacePostActive(activePostMorelos, now), true);
  assert.equal(isMarketplacePostActive(expiredPost, now), false, 'Publicaciones mayores a 30 días deben expirar');
  assert.equal(isMarketplacePostActive(closedPost, now), false, 'Publicaciones cerradas deben ocultarse');
  assert.equal(getMarketplaceDaysRemaining(activePostMorelos, now), 25);

  const matchMorelos = filterMarketplacePosts([activePostMorelos, expiredPost, closedPost], {
    estado: 'Morelos',
    tipo: 'venta',
    nowMs: now,
  });
  assert.equal(matchMorelos.isFallbackToTodoMexico, false);
  assert.equal(matchMorelos.items.length, 1);

  const fallbackYucatan = filterMarketplacePosts([activePostMorelos, expiredPost, closedPost], {
    estado: 'Yucatán',
    tipo: 'venta',
    nowMs: now,
  });
  assert.equal(fallbackYucatan.isFallbackToTodoMexico, true, 'Estado sin publicaciones debe activar fallback a Todo México');
  assert.equal(fallbackYucatan.stateActiveCount, 0);
  assert.equal(fallbackYucatan.items.length, 1, 'Debe mostrar publicaciones activas de Todo México debajo del banner');

  const todoMexicoRes = filterMarketplacePosts([activePostMorelos], {
    estado: TODO_MEXICO_FILTER,
    nowMs: now,
  });
  assert.equal(todoMexicoRes.isFallbackToTodoMexico, false);
  assert.equal(todoMexicoRes.items.length, 1);

  const waUrl = buildMarketplaceWhatsAppUrl(activePostMorelos, 'Taller Central');
  assert.match(waUrl, /^https:\/\/wa\.me\/527771234567\?text=/);
  assert.equal(isMarketplacePostAuthor(activePostMorelos, 'uid-author-1', 'ALM-OTHER'), true);
  assert.equal(isMarketplacePostAuthor(activePostMorelos, '', 'ALM-TEST01'), true);
  assert.equal(isMarketplacePostAuthor(activePostMorelos, 'uid-other', 'ALM-OTHER'), false);

  const draftCheckOk = validateMarketplaceDraft({
    tipo: 'venta',
    categoria: 'perfiles',
    titulo: 'Sobro Riel 3 pulgadas',
    marcaLinea: 'Cuprum',
    claveMedida: '3011',
    colorAcabado: 'Blanco',
    cantidad: '3 tramos',
    precioMxn: 900,
    estado: 'Morelos',
    municipio: 'Cuernavaca',
    whatsapp: '7771234567',
  });
  assert.equal(draftCheckOk.ok, true);
  assert.equal(draftCheckOk.estado, 'Morelos');

  // 4. Verificación estática de vistas, Admin, Blueprint, Firestore Rules y seguridad intacta
  const bolsaSrc = readFileSync('src/components/BolsaMaterialesView.tsx', 'utf8');
  assert.match(bolsaSrc, /id="sel-bolsa-estado-filter"/);
  assert.match(bolsaSrc, /id="bolsa-empty-state-banner"/);
  assert.match(bolsaSrc, /Aún no hay publicaciones en /);
  assert.match(bolsaSrc, /Contactar \/ Hacer Propuesta por WhatsApp/);
  assert.match(bolsaSrc, /Marcar como Vendido/);

  const adminDashSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminDashSrc, /id="admin-talleres-por-estado"/);
  assert.match(adminDashSrc, /id="sel-admin-estado-filter"/);

  const rulesSrc = readFileSync('firestore.rules', 'utf8');
  assert.match(rulesSrc, /match \/marketplace_materiales\/\{postId\}/);
  assert.match(rulesSrc, /isValidMarketplaceMaterialDoc/);

  const blueprintSrc = readFileSync('firebase-blueprint.json', 'utf8');
  assert.match(blueprintSrc, /"MarketplaceMaterial"/);
  assert.match(blueprintSrc, /"\/marketplace_materiales\/\{postId\}"/);

  // 5. Versión PWA v1.0.27, tarifas base y Admin Login intactos
  const { APP_VERSION, APP_VERSION_LABEL } = await import('./alumineroLogic');
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('134. Existencias sin traslapes, búsqueda en tiempo real en Catálogo de Perfiles y gestión completa en Bolsa de Materiales (v1.0.27)', async () => {
  const {
    computeMarketplacePriceUpdate,
    getMyClosedMarketplacePosts,
    isMarketplacePostActive,
    filterMarketplacePosts,
    MARKETPLACE_TTL_MS,
  } = await import('./marketplaceService');
  const { APP_VERSION, APP_VERSION_LABEL, LINEAS_CONFIG } = await import('./alumineroLogic');

  // 1. Lógica pura de baja de precio ("Precio rebajado")
  const lowered = computeMarketplacePriceUpdate(
    { precioMxn: 1850, precioAnteriorMxn: null, precioRebajado: false },
    1500
  );
  assert.equal(lowered.precioMxn, 1500);
  assert.equal(lowered.precioAnteriorMxn, 1850);
  assert.equal(lowered.precioRebajado, true);

  // Segunda baja conserva el precio original más alto
  const loweredAgain = computeMarketplacePriceUpdate(lowered, 1300);
  assert.equal(loweredAgain.precioMxn, 1300);
  assert.equal(loweredAgain.precioAnteriorMxn, 1850);
  assert.equal(loweredAgain.precioRebajado, true);

  // Subir el precio por encima del original quita la insignia de rebaja
  const raised = computeMarketplacePriceUpdate(loweredAgain, 2000);
  assert.equal(raised.precioMxn, 2000);
  assert.equal(raised.precioAnteriorMxn, null);
  assert.equal(raised.precioRebajado, false);

  // 2. Desaparición automática del tablero público e historial privado del autor
  const now = Date.now();
  const basePost = {
    tipo: 'venta' as const,
    categoria: 'perfiles' as const,
    titulo: 'Riel 3 pulgadas blanco',
    marcaLinea: 'Cuprum Línea 3"',
    claveMedida: '3011',
    colorAcabado: 'Blanco',
    cantidad: '4 tramos',
    precioMxn: 1500,
    descripcion: '',
    estado: 'Morelos' as const,
    municipio: 'Cuernavaca',
    whatsapp: '7771234567',
    autorNombre: 'Carlos',
    autorTaller: 'Taller Central',
    autorUid: 'uid-autor-1',
    autorDeviceId: 'ALM-OWN01',
    createdAt: now - 5000,
    expiresAt: now + MARKETPLACE_TTL_MS,
    updatedAt: now - 1000,
  };

  const postsSample = [
    { ...basePost, id: 'p-activo', estatus: 'activo' as const },
    { ...basePost, id: 'p-vendido', estatus: 'vendido' as const, closedAt: now - 500 },
    { ...basePost, id: 'p-comprado', tipo: 'compra' as const, estatus: 'comprado' as const, closedAt: now - 300 },
    { ...basePost, id: 'p-retirado', estatus: 'retirado' as const, closedAt: now - 100 },
    {
      ...basePost,
      id: 'p-ajeno-cerrado',
      autorUid: 'uid-otro',
      autorDeviceId: 'ALM-OTRO',
      estatus: 'vendido' as const,
      closedAt: now - 50,
    },
  ];

  assert.equal(isMarketplacePostActive(postsSample[0], now), true);
  assert.equal(isMarketplacePostActive(postsSample[1], now), false);
  assert.equal(isMarketplacePostActive(postsSample[2], now), false);
  assert.equal(isMarketplacePostActive(postsSample[3], now), false);

  const publicFiltered = filterMarketplacePosts(postsSample, {
    estado: 'Morelos',
    tipo: 'todos',
    nowMs: now,
  });
  assert.equal(publicFiltered.items.length, 1);
  assert.equal(publicFiltered.items[0].id, 'p-activo');

  const myClosed = getMyClosedMarketplacePosts(postsSample, 'uid-autor-1', 'ALM-OWN01');
  assert.equal(myClosed.length, 3, 'Solo debe incluir las 3 publicaciones cerradas del propio autor');
  assert.deepEqual(
    myClosed.map((p) => p.id),
    ['p-retirado', 'p-comprado', 'p-vendido']
  );

  // 3. Verificación estática de correcciones UI y reglas Firestore
  const { readFileSync } = await import('node:fs');
  const invSrc = readFileSync('src/components/InventarioView.tsx', 'utf8');
  assert.match(invSrc, /data-existencia-row=/);
  assert.match(invSrc, /flex flex-wrap items-center gap-1\.5/);
  assert.match(invSrc, /data-linea-badge=/);
  assert.match(invSrc, /id="inp-inv-catalogo-perfiles-search"/);

  const catSrc = readFileSync('src/components/NotasAndCatalogoViews.tsx', 'utf8');
  assert.match(catSrc, /id="input-official-catalog-search"/);
  assert.match(catSrc, /expandedAllBrands/);

  const bolsaSrc = readFileSync('src/components/BolsaMaterialesView.tsx', 'utf8');
  assert.match(bolsaSrc, /scrollIntoView\(\{\s*behavior:\s*'smooth'/);
  assert.match(bolsaSrc, /ring-2 ring-emerald-400/);
  assert.match(bolsaSrc, /ring-2 ring-sky-400/);
  assert.match(bolsaSrc, /Precio rebajado/);
  assert.match(bolsaSrc, /Bajar precio \/ Editar oferta/);
  assert.match(bolsaSrc, /Quitar \/ Retirar oferta/);
  assert.match(bolsaSrc, /Marcar como Vendido/);
  assert.match(bolsaSrc, /Marcar como Comprado \/ Conseguido/);
  assert.match(bolsaSrc, /id="acc-bolsa-mis-cerradas"/);
  assert.match(bolsaSrc, /Mis publicaciones cerradas/);

  const rulesSrc = readFileSync('firestore.rules', 'utf8');
  assert.match(rulesSrc, /precioAnteriorMxn/);
  assert.match(rulesSrc, /precioRebajado/);
  assert.match(rulesSrc, /'vendido', 'comprado', 'retirado', 'cerrado'/);

  // 4. Versión v1.0.27 y tarifas base intactas
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
});

test('135. Existencias layout 2 niveles (360px), transferencia fiel de Levantamiento (Serie 1400, Proyección O, precios inventario) y permission-denied silencioso en Admin (v1.0.31)', async () => {
  // 1. Levantamiento Rápido -> Española S-1400 + Ventana Abatible / Proyección (O) + Mosquitero Fijo
  const piezaProy = {
    id: 'lev-p1',
    tipo: 'Ventana Abatible / Proyección',
    area: 'Baño Principal',
    anchoCm: 80,
    altoCm: 60,
    cant: 1,
    lineaPerfil: 'Española S-1400',
    colorAluminio: 'Blanco',
    colorVidrio: 'Filtrasol',
    mosquitero: 'Mosquitero Fijo',
    hojas: 'O',
    notas: 'Brazo de proyección reforzado',
    foto: '',
  };

  const resolved = resolveLineaFromLevantamiento(piezaProy);
  assert.equal(resolved.linea, '1400', 'Española S-1400 debe resolver exactamente a línea 1400');
  assert.equal(resolved.apertura, 'proyeccion', 'Ventana Abatible / Proyección debe resolver apertura proyeccion');
  assert.equal(resolved.modelo, 'win-proyeccion');
  assert.equal(resolved.serieMod, 'serie-1400', 'Debe mapear a serie-1400 en Modulación');

  const hojasProy = resolveHojasFromLevantamiento(piezaProy, resolved.apertura);
  assert.equal(hojasProy.hojas, 1, 'Proyección debe transferir 1 hoja (O), nunca O-X');
  assert.equal(hojasProy.configuracionHojas, undefined);

  const bridgeRes = buildBridgePayloadFromPieza(piezaProy, 'Cliente Demo', 'cotizacion');
  assert.equal(bridgeRes.unsupportedInModulacion, false);
  assert.ok(bridgeRes.payload);
  assert.equal(bridgeRes.payload.linea, '1400');
  assert.equal(bridgeRes.payload.apertura, 'proyeccion');
  assert.equal(bridgeRes.payload.hojas, 1);
  assert.equal(bridgeRes.payload.color, 'blanco');
  assert.equal(bridgeRes.payload.vidrio, 'filtrasol6');
  assert.equal(bridgeRes.payload.conMosquitero, true);
  assert.match(bridgeRes.payload.notas || '', /Mosquitero Fijo/);
  assert.match(bridgeRes.payload.notas || '', /Brazo de proyección/);

  // Corrediza conserva distribución real de hojas (X-X vs O-X vs O-X-O)
  const hojasXX = resolveHojasFromLevantamiento(
    { tipo: 'Ventana Corrediza', hojas: 'X-X' },
    'corrediza'
  );
  assert.equal(hojasXX.hojas, 2);
  assert.equal(hojasXX.configuracionHojas, 'dos-corredizas');

  const hojasOXO = resolveHojasFromLevantamiento(
    { tipo: 'Ventana Corrediza', hojas: 'O-X-O' },
    'corrediza'
  );
  assert.equal(hojasOXO.hojas, 3);

  // Modulación serie-1400 + win-proyeccion genera partida con línea '1400', apertura 'proyeccion', hojas 1, color y notas
  const calcMod = calcularModulacionCortes({
    modeloId: 'win-proyeccion',
    conMosquitero: true,
    serieId: 'serie-1400',
    sublineaId: 'comercial-hermetica',
    anchoCm: 80,
    altoCm: 60,
  });
  const partidaMod = buildPartidaFromModulacion(calcMod, {}, {
    color: 'blanco',
    vidrio: 'filtrasol6',
    area: 'Baño Principal',
    notas: 'Mosquitero Fijo · Brazo de proyección',
  });
  assert.equal(partidaMod.linea, '1400');
  assert.equal(partidaMod.apertura, 'proyeccion');
  assert.equal(partidaMod.hojas, 1);
  assert.equal(partidaMod.color, 'blanco');
  assert.equal(partidaMod.vidrio, 'filtrasol6');
  assert.equal(partidaMod.area, 'Baño Principal');
  assert.match(partidaMod.notas || '', /Mosquitero Fijo/);

  // 2. Prioridad de precio unitario actualizado en Mi Inventario (perfilId + linea + color)
  const despiece1400 = calcularDespiece({
    linea: '1400',
    anchoCm: 100,
    altoCm: 100,
    color: 'blanco',
    vidrio: 'claro6',
    hojas: 1,
    apertura: 'proyeccion',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['1400'].toleranciasDefault,
  });
  assert.ok(despiece1400.perfiles.length > 0);
  const firstPerfilId = despiece1400.perfiles[0].perfilId;
  const invPrices: Record<string, number> = {
    [`perfil:1400__${firstPerfilId}__blanco__Cuprum`]: 1450,
  };
  const resolvedUnit = resolvePerfilTramoPriceFromInventory({
    perfilId: firstPerfilId,
    linea: '1400',
    color: 'blanco',
    inventarioPreciosUnitarios: invPrices,
    fallbackTramoNeto: 600,
  });
  assert.equal(resolvedUnit.fromInventory, true);
  assert.equal(resolvedUnit.price, 1450);

  const cotSinInv = calcularCotizacion({
    linea: '1400',
    anchoCm: 100,
    altoCm: 100,
    color: 'blanco',
    vidrio: 'claro6',
    modoPrecio: 'm2',
    precioInput: 3150,
    cantidad: 1,
    cobrarMinM2: false,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: 0,
    precioListaTramo: 600,
    despiece: despiece1400,
  });
  const cotConInv = calcularCotizacion({
    linea: '1400',
    anchoCm: 100,
    altoCm: 100,
    color: 'blanco',
    vidrio: 'claro6',
    modoPrecio: 'm2',
    precioInput: 3150,
    cantidad: 1,
    cobrarMinM2: false,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: 0,
    precioListaTramo: 600,
    despiece: despiece1400,
    inventarioPreciosUnitarios: invPrices,
  });
  assert.ok(
    cotConInv.costoMaterialEstimado > cotSinInv.costoMaterialEstimado,
    'El costo estimado debe reflejar el precio unitario actualizado del perfil en Mi Inventario'
  );

  // 3. Verificación estática de Existencias (layout 2 niveles), Admin permission-denied silencioso y PWA v1.0.31
  const { readFileSync } = await import('node:fs');
  const invSrc = readFileSync('src/components/InventarioView.tsx', 'utf8');
  assert.match(invSrc, /Nivel superior: Checkbox \+ Nombre completo \+ Insignia de Color/);
  assert.match(invSrc, /Nivel inferior: Píldora de Línea \+ Precio por tramo/);
  assert.match(invSrc, /data-existencia-price=/);
  assert.match(invSrc, /flex flex-col gap-1\.5 min-w-0/);

  const adminSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminSrc, /devicesPermissionNotice/);
  assert.match(adminSrc, /id="admin-devices-permission-notice"/);
  assert.match(adminSrc, /id="admin-auditoria-permission-notice"/);
  assert.match(
    adminSrc,
    /if \(isFirestorePermissionDeniedError\(err\)\) \{\s*const inlineMsg[\s\S]*?setDevicesPermissionNotice\(inlineMsg\);\s*return;\s*\}/,
    'permission-denied debe manejarse silenciosamente sin lanzar toast global ni banner global de error'
  );

  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  const { APP_VERSION, APP_VERSION_LABEL } = await import('./alumineroLogic');
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');

  // Admin Login y tarifas base predeterminadas intactos
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
});

test('136. Tarjetas página 2/2 en 2 filas compactas sin apilado vertical, 2 acordeones de analítica en AdminDashboardView, único Robot 3D oficial (/avatars/robot.png) + 12 animales intactos y SW v1.0.31', async () => {
  const { existsSync, readFileSync } = await import('node:fs');
  const { APP_VERSION, APP_VERSION_LABEL, LINEAS_CONFIG } = await import('./alumineroLogic');
  const {
    computeActiveDevicesMetrics,
    computeAdminAudience7dAndTopSections,
    SECTION_ANALYTICS_LABELS,
  } = await import('./marginTrafficLight');
  const { ASSISTANT_CHARACTERS, AVATAR_IMAGE_PATHS } = await import('../components/AssistantCharacters');

  // 1. Tarjetas de pantalla principal (página 2/2: Bolsa de Materiales e Historial de Cotizaciones)
  const menuSrc = readFileSync('src/components/MainMenuView.tsx', 'utf8');
  const bolsaSlice = menuSrc.slice(menuSrc.indexOf("case 'bolsa':"), menuSrc.indexOf('const renderSectionGrid'));
  assert.match(bolsaSlice, /flex flex-col justify-between gap-2 w-full h-auto min-h-\[120px\]/);
  assert.doesNotMatch(bolsaSlice, /\bh-full\b/);
  assert.match(bolsaSlice, /whitespace-nowrap shrink-0[\s\S]*Comunidad/);
  assert.match(bolsaSlice, /w-full[\s\S]*break-normal whitespace-normal[\s\S]*Bolsa de Materiales/);

  const cotSlice = menuSrc.slice(menuSrc.indexOf("case 'cotizaciones':"), menuSrc.indexOf("case 'videos':"));
  assert.match(cotSlice, /flex flex-col justify-between gap-2 w-full h-auto min-h-\[120px\]/);
  assert.doesNotMatch(cotSlice, /\bh-full\b/);
  assert.match(cotSlice, /whitespace-nowrap shrink-0[\s\S]*Folios/);
  assert.match(cotSlice, /w-full[\s\S]*break-normal whitespace-normal[\s\S]*Historial de Cotizaciones/);
  assert.match(menuSrc, /grid grid-cols-2 items-start/);

  // 2. Lógica pura y UI de los 2 bloques de analítica en AdminDashboardView (envueltos en CollapsibleAccordion)
  const now = new Date('2026-06-15T14:30:00Z').getTime();
  const sampleDevices: Array<{ lastSeenAt: number; sectionVisits?: Record<string, number> }> = [
    { lastSeenAt: now - 2 * 60 * 1000, sectionVisits: { levantamiento: 5, bolsa: 3 } }, // 2 min (en línea, 15m, 24h, 7d, 30d)
    { lastSeenAt: now - 10 * 60 * 1000, sectionVisits: { levantamiento: 2, cotizador: 4 } }, // 10 min (15m, 24h, 7d, 30d)
    { lastSeenAt: now - 3 * 60 * 60 * 1000, sectionVisits: { inventario: 6 } }, // 3h (24h, 7d, 30d)
    { lastSeenAt: now - 4 * 24 * 60 * 60 * 1000, sectionVisits: { vidrio: 2, admin: 99 } }, // 4d (7d, 30d; admin ignorado)
    { lastSeenAt: now - 20 * 24 * 60 * 60 * 1000 }, // 20d (solo 30d)
  ];
  const onlineMetrics = computeActiveDevicesMetrics(sampleDevices, now);
  assert.equal(onlineMetrics.enLineaAhora, 1);
  assert.equal(onlineMetrics.totalConectados, 5);
  assert.equal(onlineMetrics.activos15m, 2);
  assert.equal(onlineMetrics.activos24h, 3);
  assert.equal(onlineMetrics.activos7d, 4);
  assert.equal(onlineMetrics.activos30d, 5);
  assert.equal(onlineMetrics.hourly24.length, 24);

  const audience7d = computeAdminAudience7dAndTopSections(sampleDevices, null, now);
  assert.equal(audience7d.hourly7d.length, 24);
  assert.equal(audience7d.totalHits7d, 4);
  assert.equal(audience7d.topSections[0].id, 'levantamiento');
  assert.equal(audience7d.topSections[0].label, SECTION_ANALYTICS_LABELS.levantamiento);
  assert.equal(audience7d.topSections[0].visits, 7);
  assert.ok(!audience7d.topSections.some((s) => s.id === 'admin'), 'Admin no debe aparecer en apartados más visitados');

  const adminSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminSrc, /id="acc-admin-en-linea-ahora"/);
  assert.match(adminSrc, /EN LÍNEA AHORA/);
  assert.match(adminSrc, /Total conectados:/);
  assert.match(adminSrc, /id="acc-admin-audiencia-apartados"/);
  assert.match(adminSrc, /AUDIENCIA POR HORA · 7 DÍAS/);
  assert.match(adminSrc, /APARTADOS MÁS VISITADOS/);
  assert.match(adminSrc, /id="admin-audiencia-7d-chart"/);
  assert.match(adminSrc, /id="admin-apartados-visitados-list"/);

  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /recordLocalSectionVisit\(currentView\)/);

  // 3. Único Robot 3D oficial (public/avatars/robot.png) sin variantes duplicadas + todos los animales conservados
  assert.equal(existsSync('public/avatars/robot.png'), true, 'Debe existir public/avatars/robot.png');
  assert.equal(AVATAR_IMAGE_PATHS.robot, '/avatars/robot.png');
  assert.equal(ASSISTANT_CHARACTERS.length, 13);
  const robotEntries = ASSISTANT_CHARACTERS.filter((c) => c.id === 'robot' || /robot|bot/i.test(c.label));
  assert.equal(robotEntries.length, 1, 'Solo debe existir un único robot en la galería');
  assert.equal(robotEntries[0].imageSrc, '/avatars/robot.png');

  for (const animalId of [
    'perezoso',
    'gatito',
    'perrito',
    'puerquito',
    'gallito',
    'castor',
    'buho',
    'conejita',
    'zorro',
    'lobo',
    'oso',
    'changuito',
  ]) {
    assert.ok(
      ASSISTANT_CHARACTERS.some((c) => c.id === animalId),
      `El personaje animal ${animalId} debe permanecer intacto`
    );
  }

  const robotImmSrc = readFileSync('src/components/RobotClassicImmediate.tsx', 'utf8');
  assert.match(robotImmSrc, /\/avatars\/robot\.png/);
  assert.doesNotMatch(robotImmSrc, /data-robot-svg="alumi-bot-3d"/);

  const gallerySrc = readFileSync('src/components/AssistantCharacterGallery.tsx', 'utf8');
  assert.doesNotMatch(gallerySrc, /Vistas de Alumi-Bot Clásico/);
  assert.doesNotMatch(gallerySrc, /btn-quick-robot-/);

  const drawerSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.doesNotMatch(drawerSrc, /drawer-robot-variants-grid/);
  assert.doesNotMatch(drawerSrc, /Vistas de Alumi-Bot Clásico/);

  // 4. PWA caché v1.0.31 con /avatars/robot.png + Reglas de oro intactas
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.match(swSrc, /'\/avatars\/robot\.png'/);
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('137. Línea 1400 Proyección / Abatible: 4 junquillos reales (2H + 2V), 1 Cabezal PP 9207 para 1 hoja, escalado 2+ hojas, nuevo Robot PNG y SW v1.0.31', async () => {
  const { readFileSync } = await import('node:fs');
  // 1. Ventana Proyección 1 hoja (tipología O) en Línea 1400 · 120 × 100 cm
  const desp1H = calcularDespiece({
    linea: '1400',
    anchoCm: 120,
    altoCm: 100,
    color: 'blanco',
    vidrio: 'claro6',
    hojas: 1,
    apertura: 'proyeccion',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['1400'].toleranciasDefault,
  });

  // Cerco liso (marco perimetral Serie 1400): 2 horizontales + 2 verticales
  const marcoH = desp1H.perfiles.find((p) => p.perfilId === 's1400_marco_1401' && /Horiz/i.test(p.nombre));
  const marcoV = desp1H.perfiles.find((p) => p.perfilId === 's1400_marco_1401' && /Vert/i.test(p.nombre));
  assert.ok(marcoH && marcoV);
  assert.equal(marcoH.pzas, 2);
  assert.equal(marcoH.medidaCm, 116);
  assert.equal(marcoV.pzas, 2);
  assert.equal(marcoV.medidaCm, 100);

  // Hoja lisa 45° Serie 1400: 2 horizontales + 2 verticales (sin perfiles de puerta 9207/5844/9204/9187)
  const hojaH1 = desp1H.perfiles.find((p) => p.perfilId === 's1400_hoja_1402' && /Horiz/i.test(p.nombre));
  const hojaV1 = desp1H.perfiles.find((p) => p.perfilId === 's1400_hoja_1402' && /Vert/i.test(p.nombre));
  assert.ok(hojaH1 && hojaV1);
  assert.equal(hojaH1.pzas, 2);
  assert.equal(hojaH1.medidaCm, 110);
  assert.equal(hojaV1.pzas, 2);
  assert.equal(hojaV1.medidaCm, 95.8);

  // Ningún perfil de puerta (9207, 5844, 9204, 9187)
  for (const doorId of ['alumer_9207', 'alumer_5844', 'alumer_9204', 'alumer_9187']) {
    assert.equal(desp1H.perfiles.some((p) => p.perfilId === doorId), false);
  }

  // Junquillo Serie 1400: exactamente 4 junquillos reales (2 horizontales + 2 verticales con medidas distintas)
  const junquillos1H = desp1H.perfiles.filter((p) => p.perfilId === 's1400_junquillo_1405');
  assert.equal(junquillos1H.length, 2, 'Debe separar Junquillo Horizontal y Junquillo Vertical');
  const junqH1 = junquillos1H.find((p) => /Horizontal/i.test(p.nombre));
  const junqV1 = junquillos1H.find((p) => /Vertical/i.test(p.nombre));
  assert.ok(junqH1 && junqV1);
  assert.equal(junqH1.pzas, 2);
  assert.equal(junqV1.pzas, 2);
  assert.equal(junqH1.pzas + junqV1.pzas, 4, 'En 1 hoja debe generar exactamente 4 junquillos reales, nunca 8');
  assert.equal(junqH1.medidaCm, 102); // 110.0 - 8.0
  assert.equal(junqV1.medidaCm, 86.8); // 95.8 - 9.0
  assert.notEqual(junqH1.medidaCm, junqV1.medidaCm);

  // 2. Ventana Abatible 1 hoja en Línea 1400 · 90 × 120 cm
  const despAbat1H = calcularDespiece({
    linea: '1400',
    anchoCm: 90,
    altoCm: 120,
    color: 'natural',
    vidrio: 'claro6',
    hojas: 1,
    apertura: 'abatible',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['1400'].toleranciasDefault,
  });
  const hojaAbatH = despAbat1H.perfiles.find((p) => p.perfilId === 's1400_hoja_1402' && /Horiz/i.test(p.nombre));
  assert.equal(hojaAbatH?.pzas, 2);
  assert.equal(hojaAbatH?.medidaCm, 80); // 90 - 10
  const junqAbatTotal = despAbat1H.perfiles
    .filter((p) => p.perfilId === 's1400_junquillo_1405')
    .reduce((acc, p) => acc + p.pzas, 0);
  assert.equal(junqAbatTotal, 4);

  // 3. Ventana Proyección 2 hojas proyectables en Línea 1400 · multiplica hojas y junquillos por 2
  const desp2H = calcularDespiece({
    linea: '1400',
    anchoCm: 120,
    altoCm: 100,
    color: 'blanco',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'proyeccion',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: LINEAS_CONFIG['1400'].toleranciasDefault,
  });
  assert.equal(desp2H.perfiles.find((p) => p.perfilId === 's1400_marco_1401' && /Horiz/i.test(p.nombre))?.pzas, 2);
  assert.equal(desp2H.perfiles.find((p) => p.perfilId === 's1400_hoja_1402' && /Vert/i.test(p.nombre))?.pzas, 4);
  assert.equal(desp2H.perfiles.find((p) => p.perfilId === 's1400_hoja_1402' && /Horiz/i.test(p.nombre))?.pzas, 4);
  assert.equal(desp2H.perfiles.find((p) => p.perfilId === 's1400_hoja_1402' && /Horiz/i.test(p.nombre))?.medidaCm, 55);
  const junqH2 = desp2H.perfiles.find((p) => p.perfilId === 's1400_junquillo_1405' && /Horizontal/i.test(p.nombre));
  const junqV2 = desp2H.perfiles.find((p) => p.perfilId === 's1400_junquillo_1405' && /Vertical/i.test(p.nombre));
  assert.equal(junqH2?.pzas, 4);
  assert.equal(junqV2?.pzas, 4);
  assert.equal(junqH2?.medidaCm, 47); // 55.0 - 8.0
  assert.equal(junqV2?.medidaCm, 86.8); // 95.8 - 9.0

  // 4. UI reinicia a 1 hoja al seleccionar Proyección/Abatible + PNG del robot actualizado + SW v1.0.31
  const trabajoSrc = readFileSync('src/components/TrabajoView.tsx', 'utf8');
  assert.match(trabajoSrc, /esHojaUnicaDefault/);
  assert.match(trabajoSrc, /data-hojas-proy/);
  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  assert.match(levSrc, /resolveHojasFromLevantamiento\(/);

  const robotPng = readFileSync('public/avatars/robot.png');
  assert.equal(robotPng[0], 0x89);
  assert.equal(robotPng[1], 0x50);
  const pngWidth = robotPng.readUInt32BE(16);
  const pngHeight = robotPng.readUInt32BE(20);
  assert.equal(pngWidth, 512);
  assert.equal(pngHeight, 512);

  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
});

test('138. Modal de confirmación Limpiar equipos de prueba portaleado sobre robot/acordeones, protección Vitalicio/usuarios reales, limpieza segura localStorage y SW v1.0.31', async () => {
  const { readFileSync } = await import('node:fs');
  const { APP_VERSION, identifyTestDevicesToClean, purgeLocalTestDeviceRecords } = await import('./alumineroLogic.ts');

  const nowMs = Date.UTC(2026, 11, 2, 10, 0, 0);
  const plan = identifyTestDevicesToClean({
    currentDeviceId: 'DEV-ADMIN-MAIN',
    currentUserUid: 'uid-admin-olmos',
    nowMs,
    devices: [
      {
        deviceId: 'DEV-ADMIN-MAIN',
        cliente: 'Admin Principal',
        proActive: true,
        planCode: 'V',
        planLabel: 'Vitalicio',
        ownerUid: 'uid-admin-olmos',
        lastSeenAt: nowMs - 10_000,
      },
      {
        deviceId: 'DEV-VITAL-OTHER',
        cliente: 'Taller Socio Vitalicio',
        proActive: true,
        planCode: 'V',
        planLabel: 'PRO Vitalicio',
        lastSeenAt: nowMs - 86_400_000 * 3,
      },
      {
        deviceId: 'DEV-REAL-USER01',
        cliente: 'Aluminio del Norte',
        linkedEmail: 'contacto@aluminiodelnorte.mx',
        proActive: false,
        totalSessions: 4,
        lastSeenAt: nowMs - 86_400_000,
      },
      {
        deviceId: 'DEV-TEST-TEMP01',
        cliente: 'Prueba QA Celular',
        proActive: false,
        lastSeenAt: nowMs - 120_000,
      },
      {
        deviceId: 'DEV-DEMO-TRIAL2',
        cliente: 'Usuario Demo',
        proActive: true,
        planCode: 'P',
        planLabel: 'Prueba gratis 3 días',
        lastSeenAt: nowMs - 86_400_000,
      },
    ],
    adminKeys: [
      { id: 'k-vital', deviceId: 'DEV-VITAL-OTHER', cliente: 'Socio Vitalicio', planLabel: 'Vitalicio', key: 'AP-V-99999' },
      { id: 'k-test-1', deviceId: 'DEV-TEST-TEMP01', cliente: 'Prueba QA', planLabel: 'Prueba gratis', key: 'AP-P-11111' },
    ],
  });

  // Conserva Admin, Vitalicio y usuarios reales registrados
  assert.ok(!plan.removableDeviceIds.includes('DEV-ADMIN-MAIN'));
  assert.ok(!plan.removableDeviceIds.includes('DEV-VITAL-OTHER'));
  assert.ok(!plan.removableDeviceIds.includes('DEV-REAL-USER01'));
  assert.ok(!plan.removableAdminKeyIds.includes('k-vital'));

  // Elimina únicamente equipos y claves de prueba/temporales
  assert.ok(plan.removableDeviceIds.includes('DEV-TEST-TEMP01'));
  assert.ok(plan.removableDeviceIds.includes('DEV-DEMO-TRIAL2'));
  assert.ok(plan.removableAdminKeyIds.includes('k-test-1'));

  // Limpieza segura de localStorage: borra solo claves de equipos de prueba, jamás Admin ni licencia ni usuarios reales
  const mockStoreData = new Map<string, string>([
    ['aluminero_first_seen_v1_DEV-ADMIN-MAIN', '1000'],
    ['aluminero_license_v1', '{"planCode":"V"}'],
    ['aluminero_registered_user_profile_v1', '{"nombreCompleto":"Admin"}'],
    ['aluminero_first_seen_v1_DEV-TEST-TEMP01', '2000'],
    ['aluminero_sessions_v1_DEV-TEST-TEMP01', '1'],
    ['aluminero_device_created_cloud_v1_DEV-DEMO-TRIAL2', '1'],
  ]);
  const mockStorage = {
    removeItem(k: string) {
      mockStoreData.delete(k);
    },
  };
  const removedLocalCount = purgeLocalTestDeviceRecords({
    deviceIds: ['DEV-ADMIN-MAIN', 'DEV-TEST-TEMP01', 'DEV-DEMO-TRIAL2'],
    keepDeviceId: 'DEV-ADMIN-MAIN',
    storage: mockStorage,
  });
  assert.ok(removedLocalCount > 0);
  assert.ok(mockStoreData.has('aluminero_first_seen_v1_DEV-ADMIN-MAIN'), 'Jamás debe borrar claves del equipo Admin');
  assert.ok(mockStoreData.has('aluminero_license_v1'), 'Jamás debe tocar la licencia Vitalicia');
  assert.ok(mockStoreData.has('aluminero_registered_user_profile_v1'), 'Jamás debe borrar el perfil registrado');
  assert.ok(!mockStoreData.has('aluminero_first_seen_v1_DEV-TEST-TEMP01'));
  assert.ok(!mockStoreData.has('aluminero_sessions_v1_DEV-TEST-TEMP01'));
  assert.ok(!mockStoreData.has('aluminero_device_created_cloud_v1_DEV-DEMO-TRIAL2'));

  // Verificación estructural del portal modal en AdminDashboardView + SW v1.0.31
  const adminSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminSrc, /import\s*\{\s*createPortal\s*\}\s*from\s*'react-dom'/);
  assert.match(adminSrc, /createPortal\(modalNode,\s*document\.body\)/);
  assert.match(adminSrc, /fixed inset-0 z-\[9999\] flex items-center justify-center p-4 bg-black\/80 overflow-y-auto/);
  assert.match(adminSrc, /window\.scrollTo\(0,\s*0\)/);
  assert.match(adminSrc, /Limpieza segura completada:/);
  assert.match(adminSrc, /purgeLocalTestDeviceRecords\(/);

  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.equal(APP_VERSION, '1.0.41');
});

test('139. Cuestionario Rápido de Bienvenida (3 pasos, alumpro_quiz_done, sin duplicarse en cuentas/Vitalicio), Sugerencias Inteligentes de Sobrantes en Modulación y SW v1.0.32', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    APP_VERSION,
    APP_VERSION_LABEL,
    calcularDespiece,
    LINEAS_CONFIG,
  } = await import('./alumineroLogic');
  const {
    getOnboardingQuizOption,
    ONBOARDING_QUIZ_OPTIONS,
    ONBOARDING_QUIZ_SKIP_LABEL,
    ONBOARDING_QUIZ_STEP1_TITLE,
    ONBOARDING_QUIZ_STEP3_CTA,
    ONBOARDING_QUIZ_STEP3_SUMMARY,
    ONBOARDING_QUIZ_STORAGE_KEY,
    shouldShowOnboardingQuiz,
  } = await import('./onboardingQuizLogic');
  const { analyzeSobrantesForCurrentQuote } = await import('./sobrantesMatcher');

  // 1. Clave de persistencia y copy exacto del Cuestionario Rápido de 3 pasos
  assert.equal(ONBOARDING_QUIZ_STORAGE_KEY, 'alumpro_quiz_done');
  assert.equal(
    ONBOARDING_QUIZ_STEP1_TITLE,
    '¿Qué te hace perder más tiempo o dinero hoy en tu taller?'
  );
  assert.equal(ONBOARDING_QUIZ_SKIP_LABEL, 'Saltar directo a la app');
  assert.equal(
    ONBOARDING_QUIZ_STEP3_SUMMARY,
    'Diagnóstico listo · Listo para ahorrar material y tiempo desde tu primera ventana'
  );
  assert.equal(ONBOARDING_QUIZ_STEP3_CTA, 'Entrar y activar mi prueba PRO gratis');
  assert.equal(ONBOARDING_QUIZ_OPTIONS.length, 3);

  assert.equal(
    getOnboardingQuizOption('retazos').label,
    'Desperdiciar retazos de barras de 6.10 m'
  );
  assert.equal(
    getOnboardingQuizOption('retazos').solutionBody,
    'El Optimizador 6.10 m acomoda tus cortes automáticamente para que compres solo los tramos exactos.'
  );
  assert.equal(
    getOnboardingQuizOption('libreta').label,
    'Tardar horas cotizando en libreta'
  );
  assert.equal(
    getOnboardingQuizOption('libreta').solutionBody,
    'Cotiza ventanas y puertas en menos de 2 minutos y manda el PDF con el logo de tu taller.'
  );
  assert.equal(
    getOnboardingQuizOption('precio').label,
    'Cobrar muy barato por no calcular bien'
  );
  assert.equal(
    getOnboardingQuizOption('precio').solutionBody,
    'Mete tus precios reales de proveedor y deja que el Semáforo de Margen cuide tu ganancia.'
  );

  // 2. Reglas de visibilidad del Cuestionario: solo usuarios nuevos en primera visita
  const baseFresh = {
    quizDone: false,
    proActive: false,
    isVitalicio: false,
    hasRegisteredAccount: false,
    hasFirebaseUser: false,
    isAdminFlow: false,
    hasBlockingOverlay: false,
    search: '',
  };
  assert.equal(shouldShowOnboardingQuiz(baseFresh), true);
  assert.equal(shouldShowOnboardingQuiz({ ...baseFresh, quizDone: true }), false);
  assert.equal(shouldShowOnboardingQuiz({ ...baseFresh, proActive: true }), false);
  assert.equal(shouldShowOnboardingQuiz({ ...baseFresh, isVitalicio: true }), false);
  assert.equal(shouldShowOnboardingQuiz({ ...baseFresh, hasRegisteredAccount: true }), false);
  assert.equal(shouldShowOnboardingQuiz({ ...baseFresh, hasFirebaseUser: true }), false);
  assert.equal(shouldShowOnboardingQuiz({ ...baseFresh, isAdminFlow: true }), false);
  assert.equal(shouldShowOnboardingQuiz({ ...baseFresh, hasBlockingOverlay: true }), false);
  assert.equal(
    shouldShowOnboardingQuiz({ ...baseFresh, search: '?Admin=OlmosHer1983' }),
    false
  );
  assert.equal(
    shouldShowOnboardingQuiz({ ...baseFresh, search: '?autostart=1' }),
    false
  );

  // 3. Análisis inteligente de sobrantes contra partidas de la cotización actual
  const despL3Nat = calcularDespiece({
    linea: '3',
    anchoCm: 120,
    altoCm: 100,
    color: 'natural',
    vidrio: 'claro6',
    hojas: 2,
    apertura: 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    tolerancias: { ...LINEAS_CONFIG['3'].toleranciasDefault },
  });
  const partidaSala = {
    id: 'p-sala-1',
    categoria: 'ventanas' as const,
    linea: '3' as const,
    area: 'Ventana Sala',
    etiqueta: 'Ventana Corrediza 120×100',
    anchoCm: 120,
    altoCm: 100,
    color: 'natural' as const,
    vidrio: 'claro6' as const,
    hojas: 2,
    apertura: 'corrediza' as const,
    sentidoPuerta: 'izq' as const,
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    cantidad: 1,
    modoPrecio: 'm2' as const,
    precioInput: 2850,
    cobrarMinM2: true,
    extraPct: 0,
    totalLinea: 3420,
    despiece: despL3Nat,
  };

  const sobrantesTest = [
    // Compatible: Cabezal Línea 3 Natural de 1.50 m (cubre 1 pieza de cabezal ~117 cm)
    {
      id: 'sob-match-cabezal',
      linea: '3' as const,
      perfilId: 'cabezal' as const,
      color: 'natural' as const,
      largoM: 1.5,
      cantidad: 1,
      nota: 'Retazo obra norte',
      fecha: '02/12/2026',
    },
    // Incompatible por color: Cabezal Línea 3 BLANCO (jamás debe mezclarse con Natural)
    {
      id: 'sob-wrong-color',
      linea: '3' as const,
      perfilId: 'cabezal' as const,
      color: 'blanco' as const,
      largoM: 2.5,
      cantidad: 2,
      fecha: '02/12/2026',
    },
    // Incompatible por largo insuficiente: Jamba Línea 3 Natural de 0.40 m (no alcanza 100 cm)
    {
      id: 'sob-too-short',
      linea: '3' as const,
      perfilId: 'jamba' as const,
      color: 'natural' as const,
      largoM: 0.4,
      cantidad: 3,
      fecha: '02/12/2026',
    },
  ];

  const analysis = analyzeSobrantesForCurrentQuote({
    sobrantes: sobrantesTest,
    partidas: [partidaSala],
    activePerfiles: [],
    activeLinea: '3',
    activeColor: 'natural',
    kerfCm: 0.3,
  });

  assert.equal(analysis.totalSobrantesInventario, 3);
  assert.equal(analysis.totalSobrantesAprovechables, 1);
  assert.equal(analysis.sugerencias[0].sobranteId, 'sob-match-cabezal');
  assert.equal(analysis.sugerencias[0].color, 'natural');
  assert.ok(analysis.totalPiezasSugeridas >= 1);
  assert.ok(analysis.totalMetrosAhorrados > 1.0);
  assert.equal(
    analysis.sugerencias.some((s) => s.sobranteId === 'sob-wrong-color'),
    false,
    'Nunca debe sugerir sobrantes de distinto color'
  );
  assert.equal(
    analysis.sugerencias.some((s) => s.sobranteId === 'sob-too-short'),
    false,
    'Nunca debe sugerir sobrantes más cortos que las piezas requeridas'
  );

  // Sin sobrantes devuelve estado vacío limpio
  const emptyAnalysis = analyzeSobrantesForCurrentQuote({
    sobrantes: [],
    partidas: [partidaSala],
    activePerfiles: [],
    activeLinea: '3',
    activeColor: 'natural',
  });
  assert.equal(emptyAnalysis.totalSobrantesAprovechables, 0);
  assert.equal(emptyAnalysis.sugerencias.length, 0);

  // 4. Verificación estructural de componentes, PWA v1.0.32 y reglas de oro intactas
  const quizModalSrc = readFileSync('src/components/OnboardingQuizModal.tsx', 'utf8');
  assert.match(quizModalSrc, /createPortal/);
  assert.match(quizModalSrc, /\/avatars\/robot\.png/);
  assert.match(quizModalSrc, /id="modal-onboarding-quiz"/);
  assert.match(quizModalSrc, /id="btn-onboarding-quiz-skip"/);
  assert.match(quizModalSrc, /id="btn-onboarding-quiz-activate"/);

  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /<OnboardingQuizModal/);
  assert.match(appSrc, /handleActivateWelcome3DaysTrial\(\)/);
  assert.match(appSrc, /partidas=\{hoja\.partidas\}/);

  const modSrc = readFileSync('src/components/ModulacionCortesView.tsx', 'utf8');
  assert.match(modSrc, /<SobrantesSugerenciasSection/);
  assert.match(modSrc, /analyzeSobrantesForCurrentQuote/);

  const sobSectionSrc = readFileSync('src/components/SobrantesSugerenciasSection.tsx', 'utf8');
  assert.match(sobSectionSrc, /id="mod-sobrantes-sugerencias-section"/);
  assert.match(sobSectionSrc, /Aprovechamiento de Sobrantes en Inventario/);

  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');

  // Reglas de oro intactas: AdminGateModal y tarifas base predeterminadas (2850, 2250, 4100)
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
});

test('140. Modo Fácil/Completo, eliminación de globo azul en Home, Escáner IA gemini-3.5-flash-lite, nomenclaturas P/O-P/AI/AD/AI-AD, Serie 1400 fiel en Modulación, precio real por perfiles sin factor 1.08, PWA/Loader dinámico y SW v1.0.34', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    APP_VERSION,
    APP_VERSION_LABEL,
    LINEAS_CONFIG,
    TRAMO_STD_CM,
    calcularCotizacion,
    calcularDespiece,
    makeInventarioKey,
    round2,
  } = await import('./alumineroLogic');
  const {
    EASY_MODE_CARDS,
    EASY_WELCOME_DISMISSED_KEY,
    HOME_MODE_STORAGE_KEY,
    dismissEasyWelcomeBanner,
    isEasyWelcomeBannerDismissed,
    loadHomeMode,
    saveHomeMode,
  } = await import('./homeModeLogic');
  const {
    buildBridgePayloadFromPieza,
    normalizeScannedSketchResult,
    resolveHojasFromLevantamiento,
    resolveLineaFromLevantamiento,
  } = await import('./levantamientoLogic');
  const { calcularModulacionCortes, buildPartidaFromModulacion } = await import('./modulacionLogic');

  // 1. Modo Fácil / Modo Completo con persistencia limpia en storage
  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => {
      mem.set(k, String(v));
    },
  };
  assert.equal(loadHomeMode(mockStorage), 'easy');
  assert.equal(EASY_MODE_CARDS.length, 3);
  assert.equal(isEasyWelcomeBannerDismissed(mockStorage), false);
  saveHomeMode('full', mockStorage);
  assert.equal(mem.get(HOME_MODE_STORAGE_KEY), 'full');
  assert.equal(loadHomeMode(mockStorage), 'full');
  dismissEasyWelcomeBanner(mockStorage);
  assert.equal(mem.get(EASY_WELCOME_DISMISSED_KEY), '1');
  assert.equal(isEasyWelcomeBannerDismissed(mockStorage), true);

  // MainMenuView: Modo Fácil, banner de bienvenida, 3 tarjetas numeradas y cero globo azul flotante en tarjetas de módulo
  const menuSrc = readFileSync('src/components/MainMenuView.tsx', 'utf8');
  assert.match(menuSrc, /id="menu-home-mode-toggle"/);
  assert.match(menuSrc, /id="btn-home-mode-easy"/);
  assert.match(menuSrc, /id="btn-home-mode-full"/);
  assert.match(menuSrc, /id="easy-mode-welcome-banner"/);
  assert.match(menuSrc, /id="btn-easy-welcome-dismiss"/);
  assert.match(menuSrc, /id=\{`btn-easy-card-\$\{card\.id\}`\}/);
  assert.match(menuSrc, /id="btn-easy-switch-to-full"/);
  assert.doesNotMatch(menuSrc, /data-pending-partidas-badge/);
  assert.doesNotMatch(menuSrc, /MenuPendingPartidasBadge/);
  assert.match(menuSrc, /id="btn-menu-hoja"/);
  assert.match(menuSrc, /\{hojaPiezasCount\} pzas/);

  // 2. Escáner IA con gemini-3.5-flash-lite + cadena fallback y soporte P / O-P / AI / AD / AI-AD
  const geminiSrc = readFileSync('src/utils/geminiClient.ts', 'utf8');
  const serverSrc = readFileSync('server.ts', 'utf8');
  assert.match(geminiSrc, /'gemini-3\.5-flash-lite'/);
  assert.match(geminiSrc, /GEMINI_FALLBACK_MODELS/);
  assert.match(serverSrc, /'gemini-3\.5-flash-lite'/);

  const scanProy = normalizeScannedSketchResult({
    tipo: 'ventana_proyeccion',
    configuracionHojas: 'O-P',
    cantidadHojas: 2,
    anchoCm: 140,
    altoCm: 110,
  });
  assert.equal(scanProy.tipo, 'Ventana Abatible / Proyección');
  assert.equal(scanProy.hojasDistribucion, 'O-P');
  assert.equal(scanProy.hojas, 2);

  const scanAbatDer = normalizeScannedSketchResult({
    tipo: 'ventana_abatible',
    configuracionHojas: 'AD',
    cantidadHojas: 1,
    anchoCm: 80,
    altoCm: 120,
  });
  assert.equal(scanAbatDer.hojasDistribucion, 'AD');

  const hInfoAd = resolveHojasFromLevantamiento(
    {
      tipo: 'Ventana Abatible / Proyección',
      hojas: 'AD',
    },
    'abatible'
  );
  assert.equal(hInfoAd.hojas, 1);
  assert.equal(hInfoAd.distribucionHojas, 'AD');
  assert.equal(hInfoAd.sentidoPuerta, 'der');

  // 3. Transferencia fiel Levantamiento -> Modulación Serie 1400 Proyección (sin perfiles 2"/3" ni duplicados)
  const piezaS1400 = {
    id: 'p-s1400-1',
    area: 'Recámara',
    tipo: 'Ventana Abatible / Proyección' as const,
    lineaPerfil: 'Española S-1400',
    hojas: 'P',
    anchoCm: 60,
    altoCm: 80,
    cant: 1,
    unidad: 'cm' as const,
    colorAluminio: 'Blanco',
    colorVidrio: 'Vidrio claro',
    mosquitero: 'Sin mosquitero',
    notas: '',
    foto: '',
  };
  const resolvedS1400 = resolveLineaFromLevantamiento(piezaS1400);
  assert.equal(resolvedS1400.linea, '1400');
  assert.equal(resolvedS1400.serieMod, 'serie-1400');
  assert.equal(resolvedS1400.modelo, 'win-proyeccion');

  const bridgeRes = buildBridgePayloadFromPieza(piezaS1400, 'Cliente Prueba', 'modulacion');
  assert.equal(bridgeRes.unsupportedInModulacion, false);
  const bridgePayload = bridgeRes.payload!;
  assert.equal(bridgePayload.linea, '1400');
  assert.equal(bridgePayload.serieMod, 'serie-1400');
  assert.equal(bridgePayload.modelo, 'win-proyeccion');
  assert.equal(bridgePayload.distribucionHojas, 'P');
  assert.equal(bridgePayload.hojas, 1);

  const modS1400 = calcularModulacionCortes({
    modeloId: 'win-proyeccion',
    conMosquitero: false,
    serieId: 'serie-1400',
    sublineaId: 'comercial-hermetica',
    anchoCm: 60,
    altoCm: 80,
    hojas: 1,
    distribucionHojas: 'P',
  });
  const modIds = modS1400.perfiles.map((r) => r.perfilId);
  assert.ok(modIds.includes('s1400_marco_1401'));
  assert.ok(modIds.includes('s1400_hoja_1402'));
  assert.ok(modIds.includes('s1400_junquillo_1405'));
  for (const forbidden of [
    'cabezal',
    'jamba',
    'riel',
    'cerco',
    'traslape',
    'alumer_9207',
    'alumer_5844',
    'alumer_9204',
    'alumer_9187',
  ]) {
    assert.equal(modIds.includes(forbidden as never), false, `Serie 1400 no debe usar perfil ${forbidden}`);
  }
  const hojaS1400Rows = modS1400.perfiles.filter((r) => r.perfilId === 's1400_hoja_1402');
  assert.equal(
    hojaS1400Rows.reduce((acc, r) => acc + r.cantidad, 0),
    4,
    'Hoja lisa 45° debe sumar exactamente 4 piezas (2H + 2V) para 1 hoja'
  );
  const junquilloS1400Rows = modS1400.perfiles.filter((r) => r.perfilId === 's1400_junquillo_1405');
  const totalJunquillosS1400 = junquilloS1400Rows.reduce((acc, r) => acc + r.cantidad, 0);
  assert.equal(totalJunquillosS1400, 4, 'Junquillo Serie 1400 debe sumar exactamente 4 piezas (2H + 2V) para 1 hoja');

  // 4. Precio real por perfiles sin factor oculto * 1.08 y con precios de usuario
  const despS1400 = calcularDespiece({
    linea: '1400',
    anchoCm: 60,
    altoCm: 80,
    color: 'blanco',
    vidrio: 'claro6',
    hojas: 1,
    apertura: 'proyeccion',
    sentidoPuerta: 'izq',
    puertaIntermedio: true,
    puertaEconomica: false,
    cancelEstilo: 'semilujo',
    invertido: false,
    cantidad: 1,
    tolerancias: { ...LINEAS_CONFIG['1400'].toleranciasDefault },
  });
  const customPrices: Record<string, number> = {};
  for (const cut of despS1400.perfiles) {
    customPrices[makeInventarioKey('1400', cut.perfilId, 'blanco')] = 610; // exacto $100/m
  }
  const cotReal = calcularCotizacion({
    linea: '1400',
    anchoCm: 60,
    altoCm: 80,
    color: 'blanco',
    vidrio: 'claro6',
    modoPrecio: 'perfiles',
    precioInput: 0,
    cantidad: 1,
    cobrarMinM2: false,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: 0,
    precioListaTramo: 610,
    utilidadManoObraPct: 40,
    apertura: 'proyeccion',
    despiece: despS1400,
    inventarioPreciosUnitarios: customPrices,
  });
  const expectedAlumReal = round2(
    despS1400.perfiles.reduce((acc, c) => acc + ((c.medidaCm * c.pzas) / 100) * (610 / (TRAMO_STD_CM / 100)), 0)
  );
  const realAlum = cotReal.costoAluminioReal ?? 0;
  assert.ok(
    Math.abs(realAlum - expectedAlumReal) <= 1,
    `Costo real de aluminio (${realAlum}) debe coincidir con metros exactos × $/m (${expectedAlumReal}) sin factor 1.08`
  );
  assert.equal((cotReal.desglosePerfiles ?? []).length, despS1400.perfiles.length);
  const expectedBaseCost = round2(realAlum + (cotReal.costoVidrioReal ?? 0) + (cotReal.costoHerrajesReal ?? 0));
  const expectedFinal = round2(expectedBaseCost * 1.4);
  assert.ok(Math.abs(cotReal.totalFinal - expectedFinal) <= 1, 'Total en modo perfiles debe ser costo real × (1 + utilidad%)');

  const partidaModReal = buildPartidaFromModulacion(modS1400, {}, {
    color: 'blanco',
    vidrio: 'claro6',
    modoPrecio: 'perfiles',
    utilidadManoObraPct: 35,
    inventarioPreciosUnitarios: customPrices,
  });
  assert.equal(partidaModReal.modoPrecio, 'perfiles');
  assert.ok(partidaModReal.totalLinea > 0);

  // 5. PWA manifest root-relative, #app-loader dinámico, lazyViews agrupado y SW v1.0.34
  const manifestJson = JSON.parse(readFileSync('public/manifest.json', 'utf8'));
  assert.equal(manifestJson.start_url, '/');
  assert.equal(manifestJson.scope, '/');
  assert.ok(manifestJson.icons.every((ic: { src: string }) => ic.src.startsWith('/')));

  const indexHtml = readFileSync('index.html', 'utf8');
  assert.match(indexHtml, /href="\/manifest\.json\?v=1\.0\.41"/);
  assert.match(indexHtml, /__alumineroHideLoader/);
  assert.match(indexHtml, /effectiveType/);
  assert.match(indexHtml, /register\('\/sw\.js',\s*\{\s*scope:\s*'\/'/);

  const mainTsx = readFileSync('src/main.tsx', 'utf8');
  assert.match(mainTsx, /__alumineroHideLoader/);

  const lazyBarrel = readFileSync('src/components/lazyViews.ts', 'utf8');
  assert.match(lazyBarrel, /ModulacionCortesView/);
  assert.match(lazyBarrel, /LevantamientoRapido/);

  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');

  // Reglas de oro intactas
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
});

test('141. Datos Bancarios para Anticipo en Mi Taller, Presupuesto Interactivo con Aprobación en 1 Toque, script de compatibilidad Vite, Firestore Rules y SW v1.0.34', async () => {
  const { readFileSync } = await import('node:fs');
  const { APP_VERSION, APP_VERSION_LABEL, LINEAS_CONFIG } = await import('./alumineroLogic');
  const {
    buildApprovalWhatsappMessage,
    buildApprovalWhatsappUrl,
    buildInteractiveQuoteShareUrl,
    buildPresupuestoInteractivoFromHoja,
    buildQuestionWhatsappUrl,
    computeAnticipoSugerido,
    decodePresupuestoCompactToken,
    encodePresupuestoCompactToken,
    formatClabeDisplay,
    parseInteractiveQuoteFromSearch,
  } = await import('./presupuestoInteractivo');
  const {
    DEFAULT_TALLER,
    markCotizacionAprobadaPorCliente,
    recordCotizacionGuardada,
  } = await import('./storageHelpers');

  // 1. Datos Bancarios para Anticipo en Mi Taller, Firestore Rules y Blueprint
  assert.equal(DEFAULT_TALLER.banco, '');
  assert.equal(DEFAULT_TALLER.titularCuenta, '');
  assert.equal(DEFAULT_TALLER.clabeTarjeta, '');

  const tallerViewSrc = readFileSync('src/components/TallerView.tsx', 'utf8');
  assert.match(tallerViewSrc, /acc-taller-datos-bancarios/);
  assert.match(tallerViewSrc, /inp-taller-banco/);
  assert.match(tallerViewSrc, /inp-taller-titular/);
  assert.match(tallerViewSrc, /inp-taller-clabe/);

  const firestoreRulesSrc = readFileSync('firestore.rules', 'utf8');
  assert.match(firestoreRulesSrc, /'banco', 'titularCuenta', 'clabeTarjeta'/);
  assert.match(firestoreRulesSrc, /match \/presupuestos_interactivos\/\{quoteId\}/);
  assert.match(firestoreRulesSrc, /aprobado_cliente/);

  const blueprintJson = JSON.parse(readFileSync('firebase-blueprint.json', 'utf8'));
  assert.ok(blueprintJson.entities.TallerDoc.properties.banco);
  assert.ok(blueprintJson.entities.TallerDoc.properties.titularCuenta);
  assert.ok(blueprintJson.entities.TallerDoc.properties.clabeTarjeta);
  assert.ok(blueprintJson.entities.PresupuestoInteractivo);
  assert.ok(blueprintJson.firestore['/presupuestos_interactivos/{quoteId}']);

  // 2. Presupuesto Interactivo: construcción, CLABE, anticipo, token compacto y WhatsApp
  assert.equal(formatClabeDisplay('012180001234567890'), '012 180 00123456789 0');
  assert.equal(formatClabeDisplay('4152313812345678'), '4152 3138 1234 5678');
  assert.deepEqual(computeAnticipoSugerido(12500, 50), {
    anticipoPct: 50,
    anticipoSugerido: 6250,
  });

  const interactiveDoc = buildPresupuestoInteractivoFromHoja({
    hoja: {
      proyecto: 'Casa Morales',
      clienteTel: '5512345678',
      clienteDir: 'Av. Reforma 120',
      partidas: [
        {
          id: 'p-1',
          etiqueta: 'Ventana Sala',
          linea: '3',
          anchoCm: 150,
          altoCm: 120,
          color: 'blanco',
          vidrio: 'claro6',
          cantidad: 2,
          totalLinea: 10260,
        } as unknown as Parameters<typeof buildPresupuestoInteractivoFromHoja>[0]['hoja']['partidas'][number],
      ],
      descuentoPct: 0,
      incluirIva: false,
      anticipoPct: 50,
      vigenciaDias: 15,
      tiempoEntrega: '5 días hábiles',
    },
    taller: {
      ...DEFAULT_TALLER,
      nombre: 'Aluminio Del Valle',
      tel: '5587654321',
      banco: 'BBVA',
      titularCuenta: 'Juan Pérez López',
      clabeTarjeta: '012180001234567890',
    },
    folio: 'COT-0042',
    now: 1764720000000,
  });

  assert.equal(interactiveDoc.folio, 'COT-0042');
  assert.equal(interactiveDoc.estatus, 'enviado');
  assert.equal(interactiveDoc.total, 10260);
  assert.equal(interactiveDoc.anticipoSugerido, 5130);
  assert.equal(interactiveDoc.banco, 'BBVA');
  assert.equal(interactiveDoc.titularCuenta, 'Juan Pérez López');
  assert.equal(interactiveDoc.clabeTarjeta, '012180001234567890');

  const compactToken = encodePresupuestoCompactToken(interactiveDoc);
  const decodedDoc = decodePresupuestoCompactToken(compactToken);
  assert.ok(decodedDoc, 'El token compacto debe decodificarse correctamente');
  assert.equal(decodedDoc.folio, 'COT-0042');
  assert.equal(decodedDoc.total, 10260);
  assert.equal(decodedDoc.banco, 'BBVA');
  assert.equal(decodedDoc.clabeTarjeta, '012180001234567890');
  assert.equal(decodedDoc.partidas.length, 1);

  const shareUrl = buildInteractiveQuoteShareUrl({
    doc: interactiveDoc,
    origin: 'https://alumineropro.pages.dev',
    publishedInCloud: true,
  });
  assert.ok(!shareUrl.includes('&p='), 'El enlace corto no debe incluir el payload Base64 &p=');
  assert.equal(shareUrl, `https://alumineropro.pages.dev/?cot=${interactiveDoc.id}`);
  const parsedQs = parseInteractiveQuoteFromSearch(new URL(shareUrl).search);
  assert.equal(parsedQs.id, interactiveDoc.id);

  const waMsg = buildApprovalWhatsappMessage('COT-0042', 10260);
  assert.equal(
    waMsg,
    '¡Hola! Ya revisé y apruebo la cotización Folio #COT-0042 por $10,260.00. Te envío mi comprobante de anticipo.'
  );
  const waApproveUrl = buildApprovalWhatsappUrl({
    folio: 'COT-0042',
    total: 10260,
    tallerTel: '5587654321',
  });
  assert.match(waApproveUrl, /^https:\/\/wa\.me\/525587654321\?text=/);
  assert.ok(decodeURIComponent(waApproveUrl).includes(waMsg));

  const waQuestionUrl = buildQuestionWhatsappUrl({
    folio: 'COT-0042',
    tallerNombre: 'Aluminio Del Valle',
    tallerTel: '5587654321',
  });
  assert.match(waQuestionUrl, /^https:\/\/wa\.me\/525587654321\?text=/);

  // Marcado como Aprobada por el cliente en historial local
  const memStore = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memStore.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memStore.set(k, v);
    },
  };
  recordCotizacionGuardada(
    {
      folio: 'COT-0042',
      fecha: '03/12/2026',
      cliente: 'Casa Morales',
      total: 10260,
    },
    mockStorage
  );
  const approvedList = markCotizacionAprobadaPorCliente(
    {
      folio: 'COT-0042',
      presupuestoInteractivoId: interactiveDoc.id,
      aprobadaPorClienteAt: 1764720500000,
    },
    mockStorage
  );
  assert.equal(approvedList[0].estado, 'aprobada');
  assert.equal(approvedList[0].aprobadaPorCliente, true);
  assert.equal(approvedList[0].aprobadaPorClienteAt, 1764720500000);

  // 3. Botones en HojaCotizacionView, PdfPreviewModal y PresupuestoInteractivoView
  const hojaSrc = readFileSync('src/components/HojaCotizacionView.tsx', 'utf8');
  assert.match(hojaSrc, /btn-hoja-cotizacion-interactiva/);
  assert.match(hojaSrc, /Enviar Cotización Interactiva \(Aprobar en 1 toque\)/);

  const pdfModalSrc = readFileSync('src/components/PdfPreviewModal.tsx', 'utf8');
  assert.match(pdfModalSrc, /btn-pdf-viewer-interactive/);
  assert.match(pdfModalSrc, /Enviar Cotización Interactiva \(Aprobar en 1 toque\)/);

  const interactiveViewSrc = readFileSync('src/components/PresupuestoInteractivoView.tsx', 'utf8');
  assert.match(interactiveViewSrc, /btn-presupuesto-copiar-clabe/);
  assert.match(interactiveViewSrc, /Copiar CLABE/);
  assert.match(interactiveViewSrc, /btn-presupuesto-aprobar/);
  assert.match(interactiveViewSrc, /Aprobar Presupuesto/);
  assert.match(interactiveViewSrc, /btn-presupuesto-preguntar/);
  assert.match(interactiveViewSrc, /Preguntar por WhatsApp/);

  // 4. Script de compatibilidad Vite + package.json
  const { runViteDependencyCheck } = await import('../../scripts/check-vite-deps.mjs');
  const depCheck = runViteDependencyCheck();
  assert.equal(depCheck.ok, true, `Conflictos de dependencias Vite detectados: ${depCheck.issues.join('; ')}`);
  const pkgJson = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(pkgJson.scripts['check:deps'], 'node scripts/check-vite-deps.mjs');
  assert.ok(pkgJson.dependencies['@tailwindcss/vite']);
  assert.ok(pkgJson.dependencies['@vitejs/plugin-react']);

  // 5. SW v1.0.34 y Reglas de Oro intactas
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
});

test('142. Selector Básico/Experto con botones sólidos, croquis con fijoSuperior + anchos proporcionales + tokens AI/AD intactos, pastel Recharts de materiales desde historial y SW v1.0.36', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    APP_VERSION,
    APP_VERSION_LABEL,
    buildHistorialMaterialsPieData,
  } = await import('./alumineroLogic');
  const {
    getLeafTokenLabel,
    normalizeScannedSketchResult,
    parseLeafTokens,
  } = await import('./levantamientoLogic');
  const { computeProportionalLeafWidths, parseHojasBlueprint } = await import(
    './levantamientoSelection'
  );

  // 1. Selector Básico/Experto, ocultamiento de "Invitado por:" en Básico, botones en color plasta y margen inferior
  const menuSrc = readFileSync('src/components/MainMenuView.tsx', 'utf8');
  assert.match(menuSrc, /id="btn-home-mode-easy"[\s\S]*?>\s*Básico\s*<\/button>/);
  assert.match(menuSrc, /id="btn-home-mode-full"[\s\S]*?>\s*Experto\s*<\/button>/);
  assert.doesNotMatch(menuSrc, /id="badge-menu-referred-by"/);
  assert.match(menuSrc, /#1D4ED8/);
  assert.match(menuSrc, /#047857/);
  assert.match(menuSrc, /#B45309/);
  assert.match(menuSrc, /pb-4/);
  assert.match(menuSrc, /Cambia a modo Experto/);

  // 2. Tokenizer de hojas sin romper AI / AD ni O-AI-AD + etiquetas exactas
  assert.deepEqual(parseLeafTokens('O-AI-AD'), ['O', 'AI', 'AD']);
  assert.deepEqual(parseLeafTokens('O-P'), ['O', 'P']);
  assert.deepEqual(parseLeafTokens('AI-AD'), ['AI', 'AD']);
  assert.equal(getLeafTokenLabel('O'), 'Fijo');
  assert.equal(getLeafTokenLabel('X'), 'Corrediza');
  assert.equal(getLeafTokenLabel('P'), 'Proyección');
  assert.equal(getLeafTokenLabel('AI'), 'Abatible Izq.');
  assert.equal(getLeafTokenLabel('AD'), 'Abatible Der.');

  // LevantamientoRapido ya no usa disposicionHojas.split('')
  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  assert.doesNotMatch(levSrc, /disposicionHojas\.split\(['"]['"]\)/);
  assert.match(levSrc, /getLeafTokenLabel\(tok\)/);
  assert.match(levSrc, /sketch-chip-fijo-superior/);

  // 3. Fijo superior (2 niveles) y anchos parciales reales en normalizeScannedSketchResult (cm y mm)
  const scanTransomCm = normalizeScannedSketchResult({
    tipo: 'Ventana Abatible / Proyección',
    anchoCm: 236,
    altoCm: 335,
    configuracionHojas: 'AI-AD',
    fijoSuperior: { activo: true, alto: 50, divisiones: 1 },
    hojasDetalle: [
      { tipo: 'AI', ancho: 146 },
      { tipo: 'AD', ancho: 90 },
    ],
  });
  assert.equal(scanTransomCm.fijoSuperior.activo, true);
  assert.equal(scanTransomCm.fijoSuperior.alto, 50);
  assert.equal(scanTransomCm.fijoSuperior.divisiones, 1);
  assert.equal(scanTransomCm.hojasDetalle.length, 2);
  assert.deepEqual(scanTransomCm.hojasDetalle[0], { tipo: 'AI', ancho: 146 });
  assert.deepEqual(scanTransomCm.hojasDetalle[1], { tipo: 'AD', ancho: 90 });
  assert.equal(scanTransomCm.hojasDistribucion, 'AI-AD');

  const scanTransomMm = normalizeScannedSketchResult({
    tipo: 'Ventana Abatible / Proyección',
    anchoMm: 2360,
    altoMm: 3350,
    unidadDetectada: 'mm',
    fijoSuperior: { activo: true, alto: 500, divisiones: 2 },
    hojas: [
      { tipo: 'AI', ancho: 1460 },
      { tipo: 'AD', ancho: 900 },
    ],
  });
  assert.equal(scanTransomMm.anchoCm, 236);
  assert.equal(scanTransomMm.altoCm, 335);
  assert.equal(scanTransomMm.fijoSuperior.activo, true);
  assert.equal(scanTransomMm.fijoSuperior.alto, 50);
  assert.equal(scanTransomMm.fijoSuperior.divisiones, 2);
  assert.equal(scanTransomMm.hojasDetalle[0].ancho, 146);
  assert.equal(scanTransomMm.hojasDetalle[1].ancho, 90);

  // Anchos proporcionales en DigitalWindowDrawingSvg (146 cm > 90 cm)
  const bpLeaves = parseHojasBlueprint('AI-AD', 'Ventana Abatible / Proyección', scanTransomCm.hojasDetalle);
  assert.equal(bpLeaves.length, 2);
  assert.equal(bpLeaves[0].code, 'AI');
  assert.equal(bpLeaves[1].code, 'AD');
  const pxWidths = computeProportionalLeafWidths(bpLeaves, 200);
  assert.ok(pxWidths[0] > pxWidths[1] * 1.4, `Esperado ancho 146 > 90 proporcional, recibido ${pxWidths}`);

  const svgSrc = readFileSync('src/components/DigitalWindowDrawingSvg.tsx', 'utf8');
  assert.match(svgSrc, /svg-fijo-superior/);
  assert.match(svgSrc, /svg-cotas-anchos-parciales/);
  assert.match(svgSrc, /svg-cotas-altos-parciales/);

  // Escáner IA (geminiClient.ts y server.ts) incluye fijoSuperior y hojasDetalle en schema
  const geminiSrc = readFileSync('src/utils/geminiClient.ts', 'utf8');
  const serverSrc = readFileSync('server.ts', 'utf8');
  assert.match(geminiSrc, /fijoSuperior/);
  assert.match(geminiSrc, /hojasDetalle/);
  assert.match(serverSrc, /fijoSuperior/);
  assert.match(serverSrc, /hojasDetalle/);

  // 4. Pastel Recharts de Materiales más usados desde historial en AdminDashboardView
  const pieEmpty = buildHistorialMaterialsPieData([]);
  assert.equal(pieEmpty.length, 0);

  const pieSlices = buildHistorialMaterialsPieData([
    { linea: '3', color: 'blanco', cantidad: 4 },
    { linea: '3', color: 'blanco', cantidad: 2 },
    { linea: '1400', color: 'negro', cantidad: 3 },
    { linea: '2', color: 'natural', cantidad: 1 },
  ]);
  assert.equal(pieSlices.length, 3);
  assert.equal(pieSlices[0].cantidadTotal, 6);
  assert.equal(pieSlices[0].registros, 2);
  assert.equal(pieSlices[0].porcentaje, 60);
  assert.equal(pieSlices[1].cantidadTotal, 3);
  assert.equal(pieSlices[1].porcentaje, 30);
  assert.equal(pieSlices[2].cantidadTotal, 1);
  assert.equal(pieSlices[2].porcentaje, 10);

  const adminSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminSrc, /id="admin-historial-materials-pie-section"/);
  assert.match(adminSrc, /buildHistorialMaterialsPieData/);
  assert.match(adminSrc, /Materiales más usados del historial/);

  // 5. SW v1.0.36 y Reglas de Oro intactas
  const swText = readFileSync('public/sw.js', 'utf8');
  assert.match(swText, /const APP_VERSION = '1\.0\.41';/);
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
});

test('143. Barra superior limpia sin píldora Wi-Fi (título completo Aluminero Pro), modal de Asistente reorganizado con chip compacto, accesos 2x2 y textarea inferior, y SW v1.0.36', async () => {
  const { readFileSync } = await import('node:fs');
  const { APP_VERSION, APP_VERSION_LABEL, LINEAS_CONFIG } = await import('./alumineroLogic');

  // 1. TopBar sin píldora verde Wi-Fi online y con título completo sin truncate
  const topBarSrc = readFileSync('src/components/TopBarAndDrawer.tsx', 'utf8');
  assert.doesNotMatch(topBarSrc, /id="topbar-connection-status"/);
  assert.doesNotMatch(topBarSrc, /data-connection-status="online"/);
  assert.doesNotMatch(topBarSrc, /<Wifi\b/);
  assert.match(topBarSrc, /id="topbar-offline-badge"/);
  assert.match(topBarSrc, /id="topbar-pending-sync-badge"/);
  const titleMatch = topBarSrc.match(/<span[\s\S]*?id="title-ap"[\s\S]*?>/);
  assert.ok(titleMatch, 'Debe existir el título #title-ap en TopBarAndDrawer');
  assert.match(titleMatch[0], /whitespace-nowrap/);
  assert.doesNotMatch(titleMatch[0], /\btruncate\b/);

  // 2. Modal del Asistente reorganizado: encabezado compacto con chip "Cambiar asistente ↻",
  // pestañas delgadas, 4 accesos rápidos 2x2 al centro y textarea autoajustable al fondo
  const assistantSrc = readFileSync('src/components/FloatingAssistant.tsx', 'utf8');
  assert.match(assistantSrc, /id="acc-assistant-character-picker"/);
  assert.match(assistantSrc, /Cambiar asistente ↻/);
  assert.match(assistantSrc, /id="assistant-tabs-bar"/);
  assert.match(assistantSrc, /💬 Pregúntale al Asistente/);
  assert.match(assistantSrc, /📩 Sugerir material al Admin/);
  assert.match(assistantSrc, /ASSISTANT_QUICK_CHIPS\.map/);
  const { ASSISTANT_QUICK_CHIPS } = await import('./assistantGuideLogic.ts');
  assert.deepEqual(
    ASSISTANT_QUICK_CHIPS.map((c) => c.label),
    ['¿Cómo cotizar?', 'Descuentos ventana', 'Cortes 6.10 m', 'Guardar en la nube']
  );
  assert.match(assistantSrc, /<textarea[\s\S]*?id="inp-assistant-question"/);
  assert.match(assistantSrc, /rows=\{2\}/);
  assert.match(assistantSrc, /id="btn-assistant-ask"/);

  // Verificar orden vertical dentro de #panel-assistant-guide: accesos 2x2 ANTES del formulario de escritura
  const panelIdx = assistantSrc.indexOf('id="panel-assistant-guide"');
  const chipsIdx = assistantSrc.indexOf('id="assistant-quick-chips"', panelIdx);
  const formIdx = assistantSrc.indexOf('id="form-assistant-guide"', panelIdx);
  assert.ok(panelIdx > 0 && chipsIdx > panelIdx && formIdx > chipsIdx, 'Los 4 accesos rápidos deben ir arriba del cuadro de escritura inferior');

  // 3. SW v1.0.36 y Reglas de Oro intactas (Admin Login, Firebase Auth y tarifas base)
  const swText = readFileSync('public/sw.js', 'utf8');
  assert.match(swText, /const APP_VERSION = '1\.0\.41';/);
  const indexHtml = readFileSync('index.html', 'utf8');
  assert.match(indexHtml, /content="v1\.0\.41"/);
  assert.match(indexHtml, /href="\/manifest\.json\?v=1\.0\.41"/);
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
});

test('145. Catálogo Extrusiones Metálicas Línea Nacional completo (168 perfiles en 20 series), dibujo CAD stroke-width 1.5 y cotas duales Pulgadas/[mm] stroke-width 0.8, Línea Española intacta y SW v1.0.40', async () => {
  const { readFileSync } = await import('node:fs');
  const { APP_VERSION, APP_VERSION_LABEL, LINEAS_CONFIG } = await import('./alumineroLogic');
  const { EXTRUSIONES_METALICAS_NACIONAL_ITEMS } = await import('./extrusionesNacionalData');
  const {
    OFFICIAL_CATALOG_2026,
    filterOfficialCatalog,
    formatOfficialDimensionsLabel,
  } = await import('./officialCatalog2026');

  // 1. Verificar exactamente 169 perfiles reales en 20 series de Línea Nacional (incluyendo 7818 compartido en Serie 2" y Serie 3")
  assert.equal(
    EXTRUSIONES_METALICAS_NACIONAL_ITEMS.length,
    169,
    'Extrusiones Metálicas Línea Nacional debe contener exactamente 169 perfiles reales'
  );

  const expectedSeries: Array<[string, number]> = [
    ['Bolsa Serie 1 1/2"', 6],
    ['Bolsa Serie 2"', 9],
    ['Bolsa Serie 3"', 9],
    ['Corrediza Serie 1 3/8"', 5],
    ['Corrediza Serie 1 1/2"', 4],
    ['Corrediza Serie 2"', 15],
    ['Corrediza Serie 3"', 18],
    ['Baños (Línea Nacional)', 9],
    ['Batientes (Línea Nacional)', 6],
    ['Serie Puerta (Línea Nacional)', 6],
    ['Ventila Proyección (Línea Nacional)', 3],
    ['Mosquiteros (Línea Nacional)', 5],
    ['Línea Sifón', 6],
    ['Portavidrios y Vitrinas', 5],
    ['Ángulos, Tees y Soleras', 11],
    ['Duelas y Molduras', 7],
    ['Pasamanos y Zoclos Herculite', 8],
    ['Louver, Repizones y Celosías', 7],
    ['Tubos Cuadrados y Rectangulares', 15],
    ['Fachada Serie Comercial y Unitizada 350', 15],
  ];
  assert.equal(expectedSeries.length, 20);
  assert.equal(
    expectedSeries.reduce((acc, [, n]) => acc + n, 0),
    169
  );

  for (const [seriesName, expectedCount] of expectedSeries) {
    const inSeries = EXTRUSIONES_METALICAS_NACIONAL_ITEMS.filter((i) => i.linea === seriesName);
    assert.equal(
      inSeries.length,
      expectedCount,
      `La serie "${seriesName}" debe tener ${expectedCount} perfiles (encontrados: ${inSeries.length})`
    );
  }

  // 167 perfiles con acotación Pulg/[mm] + 2 mecanismos de celosía (G-28 y G-457, Tramo 6.05 m)
  const uniqueIds = new Set(EXTRUSIONES_METALICAS_NACIONAL_ITEMS.map((i) => i.id));
  assert.equal(uniqueIds.size, 169, 'Todos los IDs de perfiles nacionales deben ser únicos');

  let dimensionedCount = 0;
  for (const item of EXTRUSIONES_METALICAS_NACIONAL_ITEMS) {
    assert.equal(item.brandId, 'extrusiones-metalicas');
    assert.equal(item.subcategoria, 'Línea Nacional');
    if (item.clave === 'G-28' || item.clave === 'G-457') {
      assert.equal(item.largoUnidad, 'Tramo 6.05 m');
    } else {
      assert.ok(item.dimensions, `Perfil ${item.clave} debe incluir dimensions`);
      const label = formatOfficialDimensionsLabel(item.dimensions);
      assert.ok(
        label !== null && label.includes('"') && label.includes('mm]'),
        `Perfil ${item.clave} debe formatear Pulg y [mm]: ${label}`
      );
      dimensionedCount += 1;
    }
  }
  assert.equal(dimensionedCount, 167);

  // 2. Spot-checks exactos en las 20 series (incluyendo tramos 6.05 m, diámetros y notas de cota)
  const byClave = (clave: string, linea?: string) =>
    EXTRUSIONES_METALICAS_NACIONAL_ITEMS.find(
      (i) => i.clave === clave && (!linea || i.linea === linea)
    );

  assert.equal(byClave('9073')?.dimensions?.anchoIn, '1.412"');
  assert.equal(byClave('9073')?.dimensions?.anchoMm, '[35.86 mm]');
  assert.equal(byClave('9073')?.dimensions?.altoIn, '1.084"');
  assert.equal(byClave('9073')?.dimensions?.altoMm, '[27.53 mm]');
  assert.equal(byClave('9073BC')?.dimensions?.altoIn, '0.880"');
  assert.equal(byClave('9086BC')?.dimensions?.altoMm, '[22.35 mm]');
  assert.equal(byClave('9135BC')?.dimensions?.anchoIn, '3.000"');
  assert.equal(byClave('11044', 'Corrediza Serie 2"')?.dimensions?.anchoIn, '0.530"');
  assert.equal(byClave('5280')?.dimensions?.anchoIn, '1.415"');
  assert.equal(byClave('11068')?.dimensions?.altoMm, '[25.70 mm]');
  assert.equal(byClave('7819')?.dimensions?.anchoMm, '[71.55 mm]');
  assert.equal(byClave('7825')?.dimensions?.altoIn, '2.929"');
  assert.equal(byClave('7826')?.dimensions?.altoIn, '1.250"');
  assert.equal(byClave('10237')?.dimensions?.anchoIn, '2.878"');
  assert.equal(byClave('11174')?.dimensions?.anchoIn, '1.626"');
  assert.equal(byClave('5844')?.dimensions?.anchoIn, '2.000"');
  assert.equal(byClave('9204')?.dimensions?.altoIn, '2.121"');
  assert.equal(byClave('8936')?.dimensions?.anchoIn, '2.000"');
  assert.equal(byClave('6533')?.dimensions?.anchoIn, '0.500"');
  assert.equal(byClave('10465')?.dimensions?.altoIn, '3.615"');
  assert.equal(byClave('3316')?.dimensions?.anchoIn, '1.000"');
  assert.equal(byClave('1301')?.dimensions?.anchoIn, '0.500"');
  assert.equal(byClave('8')?.dimensions?.anchoIn, '2.000"');
  assert.equal(byClave('6617')?.dimensions?.altoIn, '0.240"');
  assert.equal(byClave('033')?.dimensions?.anchoIn, '1.800"');
  assert.equal(byClave('23896')?.dimensions?.diametroIn, '2.360"');
  assert.equal(byClave('23896')?.dimensions?.diametroMm, '[59.94 mm]');
  assert.equal(byClave('8327')?.dimensions?.anchoIn, '1.750"');
  assert.equal(byClave('7671')?.dimensions?.anchoIn, '5.004"');
  assert.equal(byClave('G-28')?.largoUnidad, 'Tramo 6.05 m');
  assert.equal(byClave('G-457')?.largoUnidad, 'Tramo 6.05 m');
  assert.equal(byClave('2350')?.dimensions?.anchoIn, '0.500"');
  assert.equal(byClave('11122')?.dimensions?.anchoIn, '3.000"');
  assert.equal(byClave('11417')?.dimensions?.anchoIn, '2.500"');
  assert.equal(byClave('5472')?.dimensions?.notaCota, 'Ceja 0.380" [9.65 mm]');
  assert.equal(byClave('5231')?.dimensions?.anchoIn, '2.072"');
  assert.equal(byClave('5232')?.dimensions?.altoMm, '[156.70 mm]');

  // 3. Línea Española intacta dentro de Extrusiones Metálicas y buscador soporta clave y medida
  const extmetAll = filterOfficialCatalog('extrusiones-metalicas', '');
  assert.ok(extmetAll.length >= 168 + 20, `Extrusiones Metálicas debe incluir 168 nacionales + Línea Española (total: ${extmetAll.length})`);
  assert.ok(extmetAll.some((i) => i.clave === '3501' && i.subcategoria === 'Línea Española'));
  assert.ok(extmetAll.some((i) => i.clave === '6001' && i.subcategoria === 'Línea Española'));
  assert.ok(extmetAll.some((i) => i.clave === '10001' && i.subcategoria === 'Línea Española'));
  assert.ok(filterOfficialCatalog('extrusiones-metalicas', '35.86 mm').some((i) => i.clave === '9073'));
  assert.ok(filterOfficialCatalog('extrusiones-metalicas', 'G-28').some((i) => i.clave === 'G-28'));

  // 4. Estilo técnico CAD en OfficialProfileSvg.tsx (trazo 1.5, cota 0.8 con topes perpendiculares y Pulgadas arriba / [mm] abajo)
  const svgSrc = readFileSync('src/components/OfficialProfileSvg.tsx', 'utf8');
  assert.match(svgSrc, /const sw = 1\.5;/);
  assert.match(svgSrc, /const dimSw = 0\.8;/);
  assert.match(svgSrc, /data-cad-stroke="1\.5"/);
  assert.match(svgSrc, /data-cad-dim-stroke="0\.8"/);
  assert.match(svgSrc, /data-cad-dimension="ancho"/);
  assert.match(svgSrc, /data-cad-dimension="alto"/);
  assert.match(svgSrc, /data-cad-dimension="diametro"/);
  assert.match(svgSrc, /Topes perpendiculares/);

  const catViewSrc = readFileSync('src/components/NotasAndCatalogoViews.tsx', 'utf8');
  assert.match(catViewSrc, /formatOfficialDimensionsLabel\(item\.dimensions\)/);
  assert.match(catViewSrc, /dimensions=\{zoomOfficialItem\.dimensions\}/);
  assert.match(catViewSrc, /id="official-zoom-dimensions"/);

  // 5. SW v1.0.40 y Reglas de Oro intactas (Admin Login, Firebase Auth y tarifas base predeterminadas)
  const swText = readFileSync('public/sw.js', 'utf8');
  assert.match(swText, /const APP_VERSION = '1\.0\.41';/);
  const indexHtml = readFileSync('index.html', 'utf8');
  assert.match(indexHtml, /content="v1\.0\.41"/);
  assert.match(indexHtml, /href="\/manifest\.json\?v=1\.0\.41"/);
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.match(adminGateSrc, /verifyAdminAccessCredential|Panel de Administrador/);
  assert.ok(OFFICIAL_CATALOG_2026.length > 250);
});

test('146. Acordeón Especificaciones en Levantamiento, Guardar/Editar Mi Taller, Top-3 en Inventario, Cotización 4 botones + PDF limpio, Semáforo sin desborde, Admin unificado con lista de equipos/acciones directas y SW v1.0.40', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    buildUnifiedAdminDevicesDirectory,
    filterUnifiedAdminDevices,
    formatDeviceLastSeenLabel,
    identifySafeTestCleanupPlan,
  } = await import('./adminDevicesLogic');
  const { sanitizeWhatsappDigits } = await import('./presupuestoInteractivo');

  // 1. Levantamiento Rápido: acordeón colapsable cerrado por defecto con resumen activo
  const levSrc = readFileSync('src/components/LevantamientoRapido.tsx', 'utf8');
  assert.match(levSrc, /const \[accEspecificacionesOpen, setAccEspecificacionesOpen\] = useState(?:<boolean>)?\(false\);/);
  assert.match(levSrc, /id="acc-lev-especificaciones"/);
  assert.match(levSrc, /⚙️ Especificaciones \(Línea · Color · Vidrio · Mosquitero\)/);
  assert.match(levSrc, /id="lev-especificaciones-summary"/);

  // 2. Mi Taller: botones Guardar Datos del Taller (azul) + confirmación + bloqueo lectura + Editar Datos
  const tallerSrc = readFileSync('src/components/TallerView.tsx', 'utf8');
  assert.match(tallerSrc, /id="btn-taller-guardar-datos"/);
  assert.match(tallerSrc, /💾 Guardar Datos del Taller/);
  assert.match(tallerSrc, /✅ Datos guardados correctamente/);
  assert.match(tallerSrc, /id="btn-taller-editar-datos"/);
  assert.match(tallerSrc, /✏️ Editar Datos/);

  // 3. Tus 3 Materiales Más Usados movido de Home a Inventario (acordeón cerrado por defecto)
  const menuSrc = readFileSync('src/components/MainMenuView.tsx', 'utf8');
  assert.doesNotMatch(menuSrc, /section-home-frequent-materials/);
  const invSrc = readFileSync('src/components/InventarioView.tsx', 'utf8');
  assert.match(invSrc, /id="acc-inv-top3-materiales"/);
  assert.match(invSrc, /const \[accTop3MaterialesOpen, setAccTop3MaterialesOpen\] = useState(?:<boolean>)?\(false\);/);

  // 4. Hoja de Cotización simplificada (4 botones principales en grid 2x2) + 3 herramientas movidas a Modulación
  const hojaSrc = readFileSync('src/components/HojaCotizacionView.tsx', 'utf8');
  assert.match(hojaSrc, /id="hoja-main-actions"/);
  assert.match(hojaSrc, /id="btn-generar-pdf-cliente"/);
  assert.match(hojaSrc, /id="btn-hoja-cotizacion-interactiva"/);
  assert.match(hojaSrc, /id="btn-hoja-whatsapp-resumen"/);
  assert.match(hojaSrc, /id="btn-generar-contrato"/);
  assert.doesNotMatch(hojaSrc, /id="btn-personalizar-encabezado-pdf"/);
  assert.doesNotMatch(hojaSrc, /id="btn-hoja-editar-encabezado-inline"/);
  assert.doesNotMatch(hojaSrc, /id="btn-generar-pdf-orden-taller"/);
  assert.doesNotMatch(hojaSrc, /id="btn-hoja-lista-compras-wa"/);

  const modSrc = readFileSync('src/components/ModulacionCortesView.tsx', 'utf8');
  assert.match(modSrc, /id="mod-herramientas-taller-cotizacion"/);
  assert.match(modSrc, /id="btn-mod-despiece-total-obra"/);
  assert.match(modSrc, /id="btn-mod-pdf-orden-taller"/);
  assert.match(modSrc, /id="btn-mod-lista-compras-wa"/);

  // 5. Semáforo de margen sin desborde horizontal + sanitización de WhatsApp + reducción espacio inferior
  const semaforoSrc = readFileSync('src/components/MarginTrafficLightCard.tsx', 'utf8');
  assert.match(semaforoSrc, /data-testid="semaforo-legend"/);
  assert.match(semaforoSrc, /overflow-hidden/);
  assert.equal(sanitizeWhatsappDigits('55-1234-5678'), '525512345678');
  assert.equal(sanitizeWhatsappDigits('+52 (33) 9876 5432'), '523398765432');

  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /mx-auto pt-5 pb-6 box-border overflow-x-hidden/);

  // 6. Admin: contadores unificados deduplicados, limpieza segura y lista detallada de equipos
  const now = Date.UTC(2026, 11, 4, 12, 0, 0);
  const { devices, kpis } = buildUnifiedAdminDevicesDirectory({
    nowMs: now,
    selfDeviceId: 'ALM-ADMIN01',
    selfTallerNombre: 'Aluminio Admin',
    cloudDevices: [
      {
        deviceId: 'ALM-FREE01',
        cliente: 'Taller Nuevo Gratis',
        tallerNombre: 'Taller Nuevo Gratis',
        deviceLabel: 'Android',
        firstSeenAt: now - 3600_000,
        lastSeenAt: now - 1000,
        totalSessions: 2,
        totalMinutes: 5,
        activeDays: ['2026-12-04'],
        proActive: false,
        plan: 'gratis',
        planCode: 'FREE',
        planLabel: 'Versión Gratuita',
        status: 'free',
        expiresAt: null,
        lastKey: '',
        updatedAt: now - 1000,
      },
      {
        deviceId: 'ALM-TRIAL1',
        cliente: 'Ventanas Norte',
        tallerNombre: 'Ventanas Norte',
        deviceLabel: 'iPhone',
        firstSeenAt: now - 86400_000,
        lastSeenAt: now - 2000,
        totalSessions: 4,
        totalMinutes: 20,
        activeDays: ['2026-12-04'],
        proActive: true,
        trialActive: true,
        promo_colega_usada: true,
        plan: 'pro',
        planCode: 'G',
        planLabel: 'Prueba Colega 3 días PRO',
        status: 'pro',
        expiresAt: now + 36 * 3600_000,
        lastKey: 'AP-G-TEST',
        updatedAt: now - 2000,
      },
      {
        deviceId: 'ALM-PRO30',
        cliente: 'Canceles Sur',
        tallerNombre: 'Canceles Sur',
        deviceLabel: 'PC',
        firstSeenAt: now - 5 * 86400_000,
        lastSeenAt: now - 3000,
        totalSessions: 12,
        totalMinutes: 90,
        activeDays: ['2026-12-04'],
        proActive: true,
        plan: 'pro',
        planCode: 'M',
        planLabel: 'PRO 30 días',
        status: 'pro',
        expiresAt: now + 20 * 86400_000,
        lastKey: 'AP-M-PAID',
        updatedAt: now - 3000,
      },
      {
        deviceId: 'ALM-DEMO99',
        cliente: 'Demo Test',
        tallerNombre: 'Demo Test',
        deviceLabel: 'Web',
        firstSeenAt: now - 5000,
        lastSeenAt: now - 5000,
        totalSessions: 1,
        totalMinutes: 1,
        activeDays: ['2026-12-04'],
        proActive: false,
        plan: 'gratis',
        planCode: 'FREE',
        planLabel: 'Versión Gratuita',
        status: 'free',
        expiresAt: null,
        lastKey: '',
        updatedAt: now - 5000,
        isTest: true,
      },
    ],
    // Duplicado en usuarios (mismo deviceId ALM-FREE01) debe deduplicarse a 1 solo ID
    serverUsuarios: [
      {
        uid: 'uid-free-01',
        deviceId: 'ALM-FREE01',
        nombreCompleto: 'Taller Nuevo Gratis',
        tallerNombre: 'Taller Nuevo Gratis',
        correo: 'gratis@example.com',
        dispositivo: 'Android',
        authProvider: 'google',
        plan: 'gratis',
        termsAccepted: true,
        fechaRegistroMs: now - 3600_000,
        ultimaConexionMs: now - 500,
        totalSesiones: 3,
        historialSesiones: [],
      },
    ],
    adminKeys: [],
    localRegistry: [],
  });

  // 5 IDs únicos deduplicados: ADMIN01 + FREE01 + TRIAL1 + PRO30 + DEMO99
  assert.equal(devices.length, 5);
  assert.equal(kpis.totalUsers, 5);
  assert.equal(kpis.gratis, 3); // ADMIN01 (free), FREE01, DEMO99
  assert.equal(kpis.colega3d, 1); // TRIAL1
  assert.equal(kpis.colegaUsadaTotal, 1);
  assert.equal(kpis.totalProPaid, 1); // PRO30
  assert.equal(kpis.pro30, 1);
  assert.equal(kpis.gratis + kpis.totalProIncluyendoPrueba, kpis.totalUsers);

  const trialRow = devices.find((d) => d.deviceId === 'ALM-TRIAL1');
  assert.ok(trialRow);
  assert.equal(trialRow.simpleStatus, 'prueba3d');
  assert.equal(trialRow.trialHoursRemaining, 36);
  assert.match(formatDeviceLastSeenLabel(now), /\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/);

  // Filtro y búsqueda
  assert.equal(filterUnifiedAdminDevices(devices, { query: 'Canceles', statusFilter: 'todos' }).length, 1);
  assert.equal(filterUnifiedAdminDevices(devices, { statusFilter: 'prueba3d' }).length, 1);
  assert.equal(filterUnifiedAdminDevices(devices, { statusFilter: 'pro' }).length, 1);
  assert.equal(filterUnifiedAdminDevices(devices, { statusFilter: 'gratis' }).length, 3);

  // Limpieza segura: elimina SOLO ALM-DEMO99 (isTest: true) + telemetría local; protege FREE01, TRIAL1, PRO30 y ADMIN01
  const cleanupPlan = identifySafeTestCleanupPlan({
    devices,
    adminKeys: [],
    selfDeviceId: 'ALM-ADMIN01',
    localTelemetryHits: 76,
  });
  assert.deepEqual(cleanupPlan.removableDeviceIds, ['ALM-DEMO99']);
  assert.equal(cleanupPlan.localTelemetryHits, 76);
  assert.equal(cleanupPlan.protectedCount, 4);

  // Verificación de Firestore Rules (sin clock-skew block + isTest permitido) y AdminDashboardView UI
  const rulesSrc = readFileSync('firestore.rules', 'utf8');
  assert.match(rulesSrc, /val <= 4102444800000/);
  assert.match(rulesSrc, /'isTest'/);
  const adminSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminSrc, /id="admin-registered-devices-panel"/);
  assert.match(adminSrc, /id="btn-admin-cleanup-test-devices-top"/);
  assert.match(adminSrc, /🎁 Dar 3 días PRO/);
  assert.match(adminSrc, /🚫 Revocar PRO \/ Prueba/);

  // SW v1.0.40 + Reglas de Oro intactas
  const swText = readFileSync('public/sw.js', 'utf8');
  assert.match(swText, /const APP_VERSION = '1\.0\.41';/);
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
});

test('147. Arranque a prueba de fallos en cuentas Firebase/Firestore: normalización segura de datos corruptos/legacy, PRO Vitalicia, ErrorBoundary raíz con reparación local y SW v1.0.40 con skipWaiting', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    toFiniteTimestamp,
    normalizeLicenciaState,
    normalizeHojaState,
    normalizeHistorialList,
    normalizeCotizacionesGuardadasList,
    normalizeNumberRecord,
    normalizePerfilFotosMap,
    normalizeTallerTarifasBase,
    normalizeCloudBackupPayload,
    sanitizeTallerPartial,
  } = await import('./safeHydration.ts');
  const { analyzeFrequentHistorialMaterials, APP_VERSION, APP_VERSION_LABEL, LINEAS_CONFIG } = await import('./alumineroLogic.ts');

  // 1. Firestore Timestamp ({ seconds, nanoseconds } y toMillis()) se normaliza a epoch ms sin fallar
  assert.equal(toFiniteTimestamp({ seconds: 1700000000, nanoseconds: 500_000_000 }), 1700000000500);
  assert.equal(toFiniteTimestamp({ toMillis: () => 1765000000000 }), 1765000000000);
  assert.equal(toFiniteTimestamp(null), null);
  assert.equal(toFiniteTimestamp('fecha-invalida'), null);

  // 2. Licencia PRO Vitalicia con Firestore Timestamp y expiresAt: null se preserva intacta
  const licVitalicia = normalizeLicenciaState({
    planCode: 'V',
    expiresAt: null,
    activatedAt: { seconds: 1760000000, nanoseconds: 0 },
    adminAssigned: true,
    clientLabel: 'Taller Vitalicio',
    keyCode: 'PRO-V-1234',
  });
  assert.ok(licVitalicia);
  assert.equal(licVitalicia.planCode, 'V');
  assert.equal(licVitalicia.expiresAt, null);
  assert.equal(licVitalicia.activatedAt, 1760000000000);
  assert.equal(licVitalicia.adminAssigned, true);

  // 3. Hoja con partidas legacy/corruptas (null, sin params, sin despiece) nunca revienta
  const hoja = normalizeHojaState({
    proyecto: 'Casa Norte',
    partidas: [
      null,
      { id: 'legacy-1', referencia: 'Ventana Vieja', linea: '3', total: 3500 },
      'dato-corrupto',
    ],
  });
  assert.equal(hoja.proyecto, 'Casa Norte');
  assert.equal(hoja.partidas.length, 1);
  assert.equal(hoja.partidas[0].id, 'legacy-1');
  assert.equal(hoja.partidas[0].etiqueta, 'Ventana Vieja');
  assert.equal(hoja.partidas[0].linea, '3');
  assert.ok(hoja.partidas[0].anchoCm > 0);
  assert.ok(hoja.partidas[0].altoCm > 0);
  assert.ok(Array.isArray(hoja.partidas[0].despiece.perfiles));
  assert.equal(hoja.partidas[0].totalLinea, 3500);

  // 4. Historial y cotizaciones corruptas no rompen analyzeFrequentHistorialMaterials
  const histNorm = normalizeHistorialList({ legacy: true });
  assert.deepEqual(histNorm, []);
  const cotsNorm = normalizeCotizacionesGuardadasList([
    null,
    { folio: 'COT-99', materiales: 'no-es-arreglo', partidas: 'tampoco', total: 'abc' },
  ]);
  assert.equal(cotsNorm.length, 1);
  assert.deepEqual(cotsNorm[0].materiales, []);
  assert.equal(cotsNorm[0].total, 0);

  assert.doesNotThrow(() => {
    const freq = analyzeFrequentHistorialMaterials(
      'corrupto' as unknown as never[],
      [{ folio: 'COT-1', materiales: null }] as unknown as never[],
      3
    );
    assert.ok(Array.isArray(freq));
  });

  // 5. Inventario / fotos / tarifasBase corruptos regresan objetos limpios y preservan tarifas base predeterminadas
  assert.deepEqual(normalizeNumberRecord(['bad', 123]), {});
  assert.deepEqual(normalizeNumberRecord({ '3__cabezal__natural': 4, malo: -5, nan: 'x' }), {
    '3__cabezal__natural': 4,
  });
  assert.deepEqual(normalizePerfilFotosMap(null), {});
  assert.deepEqual(normalizePerfilFotosMap(['invalido']), {});
  assert.deepEqual(normalizeTallerTarifasBase(null), {});
  assert.deepEqual(normalizeTallerTarifasBase({ '3': 3100, invalida: 999, '2': -50 }), { '3': 3100 });

  const tallerParcial = sanitizeTallerPartial({
    nombre: 'Taller Cloud',
    tarifasBase: 'corrupto',
    personalizaciones: 'corrupto',
  });
  assert.equal(tallerParcial.nombre, 'Taller Cloud');
  assert.equal(tallerParcial.tarifasBase, undefined);

  // 6. Respaldo en la nube corrupto se normaliza por completo
  const backupNorm = normalizeCloudBackupPayload(
    {
      licencia: { planCode: 'V', expiresAt: null, adminAssigned: true },
      hoja: { partidas: [null, { id: 'p-1', linea: '2' }] },
      inventario: 'corrupto',
      historial: { broken: true },
      cotizacionesGuardadas: 'no-array',
      sobrantes: null,
      hojasVidrio: 123,
      obrasAprobadas: 'malo',
      notas: 999,
      formulas: 'malo',
    },
    {
      nombre: '',
      telefono: '',
      direccion: '',
      vigenciaDias: 8,
      anticipoPct: 50,
      clausulaAnticipo: 'Anticipo',
      clausulaEntrega: 'Entrega',
      clausulaCondicionesVano: 'Vano',
      clausulaGarantia: 'Garantia',
    }
  );
  assert.ok(backupNorm);
  assert.equal(backupNorm.licencia?.planCode, 'V');
  assert.equal(backupNorm.hoja?.partidas.length, 1);
  assert.deepEqual(backupNorm.inventario, {});
  assert.deepEqual(backupNorm.historial, []);
  assert.deepEqual(backupNorm.cotizacionesGuardadas, []);
  assert.deepEqual(backupNorm.sobrantes, []);
  assert.deepEqual(backupNorm.hojasVidrio, []);
  assert.deepEqual(backupNorm.obrasAprobadas, []);
  assert.deepEqual(backupNorm.notas, []);
  assert.deepEqual(backupNorm.formulas, []);

  // 7. ErrorBoundary raíz en App.tsx + botón "🔄 Reparar datos locales y recargar" + ErrorBoundary.tsx
  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /<ErrorBoundary[\s\S]*isRoot/);
  assert.match(appSrc, /function AppContent\(/);

  const ebSrc = readFileSync('src/components/ErrorBoundary.tsx', 'utf8');
  assert.match(ebSrc, /id="error-boundary-details"/);
  assert.match(ebSrc, /id="btn-error-repair-reload"/);
  assert.match(ebSrc, /🔄 Reparar datos locales y recargar/);
  assert.match(ebSrc, /repairCorruptLocalDataAndReload/);
  assert.match(ebSrc, /__alumineroHideLoader/);

  // 8. SW v1.0.40 con skipWaiting en install, clients.claim en activate, index.html sincronizado y Reglas de Oro intactas
  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.match(swSrc, /self\.skipWaiting\(\)/);
  assert.match(swSrc, /self\.clients\.claim\(\)/);
  const indexHtml = readFileSync('index.html', 'utf8');
  assert.match(indexHtml, /content="v1\.0\.41"/);
  assert.match(indexHtml, /href="\/manifest\.json\?v=1\.0\.41"/);
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.ok(adminGateSrc.length > 100);
});

test('148. Recuperación histórica multi-colección en Firestore (~240 usuarios deduplicados por deviceId/uid/id/email), botón Sincronizar historial de Firestore, reglas allow list sin isValidId y SW v1.0.41', async () => {
  const { readFileSync } = await import('node:fs');
  const { APP_VERSION, APP_VERSION_LABEL, LINEAS_CONFIG } = await import('./alumineroLogic');
  const {
    HISTORICAL_USER_COLLECTIONS,
    mergeAndDeduplicateHistoricalRecords,
    normalizeHistoricalFirestoreDoc,
  } = await import('./adminHistoricalSync');
  const {
    buildUnifiedAdminDevicesDirectory,
    LOCAL_DEVICE_REGISTRY_MAX_ENTRIES,
  } = await import('./adminDevicesLogic');

  const now = Date.UTC(2026, 11, 5, 12, 0, 0);

  // 1. Todas las colecciones históricas deben estar registradas en el escáner
  for (const col of [
    'devices',
    'usuarios',
    'users',
    'talleres',
    'accounts',
    'equipos',
    'subscribers',
    'suscripciones',
    'analytics',
    'activity',
    'adminKeys',
    'blockedDevices',
  ]) {
    assert.ok(
      (HISTORICAL_USER_COLLECTIONS as readonly string[]).includes(col),
      `Falta la colección histórica ${col} en HISTORICAL_USER_COLLECTIONS`
    );
  }

  // 2. Construir padrón histórico simulado de 240 usuarios reales repartidos en colecciones legacy + duplicados intencionales
  //    - 180 Gratis (en users / usuarios / equipos / talleres / analytics / activity)
  //    - 20 Prueba Colega (3 días) activos
  //    - 40 PRO Pagados activos (20 de 30d, 10 de 90d, 10 de 1 Año / Vitalicia)
  //    Total esperado deduplicado = 240
  const rawNormalized: Array<NonNullable<ReturnType<typeof normalizeHistoricalFirestoreDoc>>> = [];
  const pushNorm = (
    col: (typeof HISTORICAL_USER_COLLECTIONS)[number],
    docId: string,
    data: Record<string, unknown>
  ) => {
    const rec = normalizeHistoricalFirestoreDoc(col, docId, data, now);
    assert.ok(rec, `Debe normalizar doc ${col}/${docId}`);
    rawNormalized.push(rec);
  };

  for (let i = 1; i <= 240; i++) {
    const devId = `ALM-HIST-${String(i).padStart(4, '0')}`;
    const uid = `uid-hist-${String(i).padStart(4, '0')}`;
    const email = `taller${i}@aluminero.mx`;
    const lastTs = now - i * 3600 * 1000; // orden determinístico descendente
    const firstTs = lastTs - 30 * 86400 * 1000;

    if (i <= 40) {
      // PRO pagados (divididos en subscribers, suscripciones, devices, accounts)
      const planCode = i <= 20 ? 'M' : i <= 30 ? 'Q' : 'A';
      const planLabel = i <= 20 ? 'PRO 30 días' : i <= 30 ? 'PRO 90 días' : 'PRO 1 Año';
      const col = i % 2 === 0 ? 'subscribers' : 'suscripciones';
      pushNorm(col, `sub-${i}`, {
        deviceId: devId,
        uid,
        email,
        tallerNombre: `Taller PRO ${i}`,
        proActive: true,
        planCode,
        planLabel,
        expiresAt: now + 20 * 86400 * 1000,
        createdAt: { seconds: Math.floor(firstTs / 1000), nanoseconds: 0 },
        lastSeenAt: { seconds: Math.floor(lastTs / 1000), nanoseconds: 0 },
      });
      // Duplicado intencional en `users` por UID + email (con mayúsculas)
      pushNorm('users', uid, {
        uid,
        email: email.toUpperCase(),
        nombreTaller: `Taller PRO ${i}`,
        createdAt: firstTs - 86400 * 1000,
        updatedAt: lastTs - 1000,
      });
      // Duplicado intencional en `activity` por deviceId
      pushNorm('activity', `evt-${i}`, {
        equipoId: devId,
        timestamp: lastTs,
      });
    } else if (i <= 60) {
      // Prueba Colega (3 días) activos
      pushNorm('devices', devId, {
        deviceId: devId,
        ownerUid: uid,
        linkedEmail: email,
        tallerNombre: `Taller Colega ${i}`,
        proActive: true,
        planCode: 'G',
        planLabel: 'Prueba Colega 3 días',
        promo_colega_usada: true,
        expiresAt: now + 48 * 3600 * 1000,
        firstSeenAt: firstTs,
        lastSeenAt: lastTs,
      });
      // Duplicado en `usuarios`
      pushNorm('usuarios', uid, {
        uid,
        correo: email,
        deviceId: devId,
        nombreCompleto: `Colega ${i}`,
        plan: 'pro',
        fechaRegistroMs: firstTs,
        ultimaConexionMs: lastTs,
      });
    } else {
      // 180 usuarios gratuitos repartidos en colecciones legacy (equipos, users, usuarios, talleres, accounts, analytics)
      const mod = i % 6;
      if (mod === 0) {
        pushNorm('equipos', devId, {
          deviceId: devId,
          tallerNombre: `Aluminio Legacy ${i}`,
          plan: 'gratis',
          createdAt: firstTs,
          lastSeenAt: lastTs,
        });
      } else if (mod === 1) {
        pushNorm('users', uid, {
          uid,
          email,
          nombreTaller: `Taller User ${i}`,
          createdAt: firstTs,
          updatedAt: lastTs,
        });
        // Duplicado en `talleres` por mismo uid
        pushNorm('talleres', uid, {
          uid,
          nombre: `Taller User ${i}`,
          tel: '5512345678',
          estado: 'Jalisco',
          createdAt: firstTs,
          updatedAt: lastTs,
        });
      } else if (mod === 2) {
        pushNorm('usuarios', uid, {
          uid,
          deviceId: devId,
          correo: email,
          tallerNombre: `Taller Usuario ${i}`,
          plan: 'gratis',
          fechaRegistroMs: firstTs,
          ultimaConexionMs: lastTs,
        });
      } else if (mod === 3) {
        pushNorm('accounts', email, {
          ownerUid: uid,
          email,
          activeDeviceId: devId,
          createdAt: firstTs,
          updatedAt: lastTs,
        });
      } else if (mod === 4) {
        pushNorm('analytics', `ana-${i}`, {
          device_id: devId,
          userEmail: email,
          timestamp: lastTs,
        });
      } else {
        pushNorm('activity', `act-${i}`, {
          userId: uid,
          email,
          createdAt: new Date(lastTs).toISOString(),
        });
      }
    }
  }

  const consolidated = mergeAndDeduplicateHistoricalRecords(rawNormalized, now);
  assert.equal(
    consolidated.devices.length,
    240,
    `Debe reconstruir exactamente 240 usuarios únicos sin duplicados (obtuvo ${consolidated.devices.length})`
  );
  assert.ok(
    consolidated.mergedDuplicatesCount >= 100,
    'Debe haber fusionado los duplicados cruzados entre colecciones'
  );
  // Ordenado por última actividad descendente
  assert.ok(
    consolidated.devices[0].lastSeenAt >= consolidated.devices[consolidated.devices.length - 1].lastSeenAt
  );
  // Verifica preferencia de ID ALM-... cuando se fusiona users/{uid} + subscribers/{sub}
  assert.equal(consolidated.devices[0].deviceId, 'ALM-HIST-0001');
  assert.equal(consolidated.devices[0].linkedEmail, 'taller1@aluminero.mx');

  // 3. buildUnifiedAdminDevicesDirectory con el padrón consolidado + sin pérdida al guardar en localStorage (>= 2000)
  assert.ok(LOCAL_DEVICE_REGISTRY_MAX_ENTRIES >= 2000);
  const unified = buildUnifiedAdminDevicesDirectory({
    cloudDevices: [],
    historicalRecords: consolidated.devices,
    serverUsuarios: [],
    adminKeys: [],
    localRegistry: [],
    selfDeviceId: 'ALM-HIST-0001',
    nowMs: now,
  });

  assert.equal(unified.kpis.totalUsers, 240, 'TOTAL REGISTRADOS debe ser exactamente 240');
  assert.equal(unified.kpis.gratis, 180, 'VERSIÓN GRATUITA debe ser 180');
  assert.equal(unified.kpis.colega3d, 20, 'PRUEBA COLEGA (3 DÍAS) debe ser 20');
  assert.equal(unified.kpis.totalProPaid, 40, 'PLANES PRO ACTIVOS debe ser 40');
  assert.equal(unified.kpis.pro30, 20);
  assert.equal(unified.kpis.pro90, 10);
  assert.equal(unified.kpis.pro365, 10);
  assert.equal(unified.devices.length, 240, 'Lista detallada debe contener los 240 equipos históricos');
  assert.equal(unified.devices[0].deviceId, 'ALM-HIST-0001');

  // 4. Verificación estática de AdminDashboardView, cloudSync, firestore.rules, blueprint y SW v1.0.41
  const adminSrc = readFileSync('src/components/AdminDashboardView.tsx', 'utf8');
  assert.match(adminSrc, /id="btn-admin-sync-firestore-history"/);
  assert.match(adminSrc, /🔄 Sincronizar historial de Firestore/);
  assert.match(adminSrc, /fetchDeepHistoricalFirestoreRegistry\(\)/);
  assert.match(adminSrc, /mergeConsolidatedIntoLocalRegistry\(/);

  const cloudSyncSrc = readFileSync('src/utils/cloudSync.ts', 'utf8');
  assert.match(cloudSyncSrc, /export async function fetchDeepHistoricalFirestoreRegistry/);
  assert.match(cloudSyncSrc, /Promise\.allSettled/);

  const rulesSrc = readFileSync('firestore.rules', 'utf8');
  assert.match(rulesSrc, /match \/usuarios\/\{uid\}\s*\{\s*allow get:[\s\S]*?allow list:\s*if isAdmin\(\)/);
  assert.match(rulesSrc, /match \/devices\/\{deviceId\}\s*\{\s*allow get:[\s\S]*?allow list:\s*if isAdmin\(\)/);
  assert.match(rulesSrc, /match \/users\/\{userId\}\s*\{\s*allow get:[\s\S]*?allow list:\s*if isAdmin\(\)/);
  for (const legacyCol of ['equipos', 'subscribers', 'suscripciones', 'analytics', 'activity']) {
    assert.match(
      rulesSrc,
      new RegExp(`match \\/${legacyCol}\\/\\{docId\\}[\\s\\S]*?allow list:\\s*if isAdmin\\(\\);`),
      `firestore.rules debe habilitar lectura list admin para colección histórica ${legacyCol}`
    );
  }

  const swSrc = readFileSync('public/sw.js', 'utf8');
  assert.match(swSrc, /const APP_VERSION = '1\.0\.41';/);
  assert.match(swSrc, /self\.skipWaiting\(\)/);
  assert.match(swSrc, /self\.clients\.claim\(\)/);
  const indexHtml = readFileSync('index.html', 'utf8');
  assert.match(indexHtml, /content="v1\.0\.41"/);
  assert.match(indexHtml, /href="\/manifest\.json\?v=1\.0\.41"/);
  assert.equal(APP_VERSION, '1.0.41');
  assert.equal(APP_VERSION_LABEL, 'v1.0.41');

  // Reglas de Oro intactas (AdminGateModal y tarifas base predeterminadas)
  assert.equal(LINEAS_CONFIG['3'].tarifaBaseDefault, 2850);
  assert.equal(LINEAS_CONFIG['2'].tarifaBaseDefault, 2250);
  assert.equal(LINEAS_CONFIG.europea.tarifaBaseDefault, 4100);
  const adminGateSrc = readFileSync('src/components/AdminGateModal.tsx', 'utf8');
  assert.ok(adminGateSrc.length > 100);
});
