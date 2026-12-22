import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  AdminMessageItem,
  analyzeFrequentHistorialMaterials,
  APP_VERSION,
  applyReferral5DaysBonusToLicense,
  buildColleaguePromoWhatsappUrl,
  buildWelcome3DaysTrialLicense,
  calcularCotizacion,
  calcularDespiece,
  canShowFreeReferral3DaysPromo,
  CATALOGO_PERFILES,
  CategoriaTrabajo,
  CloudDeviceRecord,
  computeUsageStats30d,
  countRegisteredReferralsForDevice,
  descontarInventarioPorPerfilColor,
  type FrequentMaterialSuggestion,
  getDefaultRellenoFromVidrio,
  getRellenoLabel,
  getRellenoPrecioM2,
  getRellenoPriceKey,
  getToleranciasDefaultParaLinea,
  HomePromoCardMode,
  isColleaguePromoPlan,
  isEligibleForCloudBackup,
  isFeatureProRequired,
  isOneYearProPlan,
  isProActive,
  isReferral5DaysBonusReady,
  isTallerOnboardingComplete,
  isUnassignedAutoTrialDevice,
  isVitalicioLicense,
  LINEAS_CONFIG,
  LineaId,
  normalizeDeviceIdInput,
  normalizeLineaId,
  parseNotaACotizacion,
  parseReferralFromSearch,
  PartidaObra,
  PerfilCatalogoId,
  PROMO_COLEGA_ALREADY_USED_ERROR,
  REFERRAL_BONUS_5D_TARGET,
  ReferencePricesDoc,
  resolveHomePromoCardMode,
  round2,
  ToleranciasCorte,
  TrabajoParams,
  UsageStats30d,
  validatePiezaDimensiones,
  cloneHomeMenuLayout,
  DEFAULT_HOME_MENU_LAYOUT,
  getHomeMenuTier,
  EstadoMexico,
  formatEstadoMunicipio,
  HomeMenuLayout,
  normalizeEstadoMexico,
  normalizeHomeMenuLayout,
  parseAdminUrlShortcut,
} from './utils/alumineroLogic';
import {
  activateKeyInCloud,
  checkCloudAccountSession,
  CloudSyncSnapshot,
  deleteAdminKeyInCloud,
  detectDeviceLabel,
  enqueueDeviceAnalyticsHeartbeat,
  fetchAdminMessagesOnce,
  fetchCloudDevicesState,
  fetchCurrentUserCloudEstado,
  fetchPresupuestoInteractivoCloud,
  fetchReferencePricesOnce,
  fetchTallerProfileFromCloud,
  flushAnalyticsBatch,
  flushPendingCloudDeviceSync,
  flushPendingCloudUsuarioSync,
  loginCloudAccount,
  logoutCloudAccount,
  recordPresupuestoInteractivoViewCloud,
  registerCloudAccount,
  saveHomeMenuLayoutToCloud,
  syncDeviceToCloud,
  syncTallerProfileToCloud,
  syncUsuarioToCloud,
  updateDeviceLicenseInCloud,
  updateUserProfileEstadoInCloud,
  uploadCloudAccountBackup,
  verifyDeviceStatusInCloud,
  publishPresupuestoInteractivoCloudDetailed,
} from './utils/cloudSync';
import {
  loadLocalPresupuestosInteractivos,
  parseInteractiveQuoteFromSearch,
  PresupuestoInteractivoDoc,
  saveLocalPresupuestoInteractivo,
} from './utils/presupuestoInteractivo';
import {
  loadGastosTaller,
  loadPagosTaller,
  notifyFinanzasUpdated,
  saveGastosTaller,
  savePagosTaller,
  type GastoTallerRecord,
  type PagoProyectoRecord,
} from './utils/finanzasLogic';
import {
  buildPartidasForModulacionFromCotizacion,
  buildPresupuestoInteractivoFromCotizacionGuardada,
} from './utils/cotizacionToModulacion';
import { buildEditableHojaFromCotizacionConPreciosVigentes } from './utils/historialCotizacionActions';
import { PresupuestoInteractivoView } from './components/PresupuestoInteractivoView';
import { sanitizePartidaFotoDataUrl } from './utils/levantamientoSelection';
import { onAuthStateChanged } from 'firebase/auth';
import {
  fetchActiveDiscountRules,
  fetchCloudCatalogPerfiles,
  fetchGlobalCatalogSnapshot,
  fetchGlobalCatalogVersion,
} from './utils/catalogCloudService';
import {
  computeCombinedCatalogPerfilesCount,
  type CloudCatalogPerfilDoc,
} from './utils/catalogFilterHelpers';
import { shouldDownloadGlobalCatalog } from './utils/catalogGlobalLogic';
import { validateWorkshopRegistrationPhone } from './utils/adminDevicesLogic';
import {
  DISCOUNT_RULES_UPDATED_EVENT,
  setActiveCloudDiscountRules,
  type DiscountRuleRecord,
} from './utils/discountRulesLogic';
import {
  hasExplicitFullAccessFlag,
  hasFullAccessFromRecord,
  resolveGlobalFullAccess,
  shouldBypassAllGates,
} from './utils/fullAccessLogic';
import {
  computeFreeQuotesUsedCount,
  evaluateFreeQuoteGate,
  hasUnlimitedQuotesAccess,
  QUICK_EXAMPLE_WINDOW_PRESET,
  syncFreeQuotesUsedOnSave,
} from './utils/freeQuoteLimitLogic';
import { FreeQuoteLimitModal } from './components/FreeQuoteLimitModal';
import { recordLocalSectionVisit } from './utils/marginTrafficLight';
import { shouldShowFreeBrandingFooter } from './utils/reciboPngExport';
import { resolveFunnelPlanType, trackFunnelEvent } from './utils/funnelMetrics';
import {
  scheduleWorkshopBackgroundSync,
  type WorkshopSyncLocalState,
} from './utils/workshopSync';
import { FINANZAS_UPDATED_EVENT } from './utils/finanzasLogic';
import {
  addReferralHistoryRecord,
  AdminKeyRecord,
  AlumineroBackupPayload,
  buildAdminKeySignature,
  captureReferredByFromSearch,
  captureReferredByNameFromSearch,
  clearLegacyAdminKeys,
  clearTrialStart,
  CloudAccountBackupPayload,
  CloudAccountSession,
  compressImageToDataUrl,
  ContratoClienteInfo,
  CotizacionGuardada,
  DEFAULT_CONTRATO_CLIENTE,
  DEFAULT_HOJA_CONDITIONS,
  DEFAULT_TALLER,
  FormulaPersonalizada,
  getOrCreateDeviceId,
  getPerfilFotoUrl,
  HistorialItem,
  HojaState,
  HojaVidrioItem,
  LicenciaState,
  loadAdminKeys,
  loadAccessBlocked,
  loadCloudAccountSession,
  loadContratoCliente,
  deleteCotizacionGuardada,
  loadCotizacionesGuardadas,
  loadCotizacionReminders,
  loadDeletedAdminKeySigs,
  loadFormulas,
  loadHistorial,
  loadHoja,
  loadHojasVidrio,
  loadInventario,
  loadInventarioHerrajes,
  loadLicencia,
  loadRawLicenciaRecord,
  loadNotas,
  loadObrasAprobadas,
  loadPerfilFotos,
  loadReferralHistory,
  loadRegisteredUserProfile,
  loadRevokedDevicesMap,
  loadSavedColleagueReferral,
  loadSobrantes,
  loadSobrantesVidrio,
  loadSugerenciasWhatsapp,
  loadTaller,
  loadTrabajosAntesDespues,
  loadTrialRevoked,
  NotaObra,
  ObraAprobadaApartado,
  openExternalLinkSafe,
  PartidaObraExtended,
  PerfilFotosMap,
  ReferralHistoryRecord,
  RegisteredUserLocalProfile,
  sanitizeAnticipoPct,
  sanitizeWhatsappNumber,
  saveAdminKeys,
  saveAccessBlocked,
  saveCloudAccountSession,
  saveColleagueReferral,
  saveContratoCliente,
  saveRegisteredUserProfile,
  saveCotizacionesGuardadas,
  saveCotizacionReminders,
  saveDeletedAdminKeySigs,
  SavedColleagueReferral,
  AppSkin,
  AppSkinVariant,
  AppTheme,
  getSystemPrefersDark,
  getUnlockedSkinsForLicense,
  isSkinUnlockedForLicense,
  resolveAppTheme,
  ResolvedAppTheme,
  loadAdminMessagesCache,
  loadCortesiasVitalicias,
  loadLegalDisclaimerAccepted,
  loadPromoColegaUsage,
  loadReferral5dBonus,
  loadReadAdminMessageIds,
  loadReferencePricesCache,
  loadSkin,
  loadSkinVariant,
  markAdminMessageIdRead,
  normalizeSkinVariantForSkin,
  PromoColegaUsageRecord,
  Referral5dBonusRecord,
  saveAdminMessagesCache,
  saveFormulas,
  saveHistorial,
  saveHoja,
  saveHojasVidrio,
  saveInventario,
  saveInventarioHerrajes,
  saveLicencia,
  saveLegalDisclaimerAccepted,
  saveNotas,
  saveObrasAprobadas,
  savePerfilFotos,
  savePromoColegaUsage,
  saveReferral5dBonus,
  saveReferencePricesCache,
  saveReferralHistory,
  saveRevokedDevicesMap,
  saveSkin,
  saveSkinVariant,
  recordCotizacionGuardada,
  syncCotizacionInteractiveMetadata,
  saveSobrantes,
  saveSobrantesVidrio,
  saveSugerenciasWhatsapp,
  saveTaller,
  saveTermsAcceptedAt,
  saveTheme,
  saveTrabajosAntesDespues,
  saveTrialRevoked,
  loadGuidedTutorialSeen,
  saveGuidedTutorialSeen,
  loadHomeMenuLayout,
  saveHomeMenuLayout,
  loadCatalogVigenciaLabel,
  saveCatalogVigenciaLabel,
  loadGlobalCatalogCache,
  loadGlobalCatalogCacheAsync,
  loadLocalCatalogVersion,
  saveGlobalCatalogCache,
  loadTheme,
  SobranteItem,
  SobranteVidrioItem,
  TallerConfig,
  TrabajoAntesDespuesItem,
  upsertCliente,
} from './utils/storageHelpers';
import {
  approveQuoteAndDeductInventory,
  buildSobranteAddedAlert,
  ensureSobrantePerfilFolios,
  ensureSobranteVidrioFolios,
  getNextSobrantePerfilFolio,
  getNextSobranteVidrioFolio,
  releaseQuoteCommitments,
  reserveQuoteMaterials,
  type DeduccionResumen,
  type QuoteMaterialPlan,
} from './utils/sobrantesWorkflow';
import {
  consumeTopHistoryOverlay,
  registerModalHistoryOverlay,
} from './utils/historyOverlayStack';
import { isRunningInIframe } from './utils/iframeEnv';

const LazyHistorialContratoModal = lazy(() =>
  import('./components/ContratoModal').then((m) => ({ default: m.ContratoModal }))
);
import {
  computeReminderDueAt,
  CotizacionReminder,
  CotizacionReminderStatus,
  createCotizacionReminder,
  dispatchQuoteReminderNotification,
  getDueCotizacionReminders,
  getNotificationCapability,
  getReadyServiceWorkerRegistration,
  markReminderNotified,
  partitionCotizacionReminders,
  requestPushNotificationPermission,
  snoozeCotizacionReminder,
  subscribeBrowserPushOptional,
  syncRemindersToServer,
  updateCotizacionReminderStatus,
} from './utils/pushReminders';
import { RemindersModal } from './components/CotizacionRemindersPanel';
import { esMaterialDireccional, PiezaVidrioInput } from './utils/glassOptimizer2D';
import { aggregateModulacionJobs } from './utils/modulacionLogic';
import { useOnlineStatus, usePWAInstall } from './utils/usePWAInstall';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  auth,
  consumeGoogleRedirectResult,
  ensureFirestoreReadAuth,
  isFirebaseAdminUser,
  signOutFirebase,
  subscribeFirebaseAuth,
} from './firebase';
import {
  FIRESTORE_QUOTA_NOTICE_EVENT,
  hasFreshSmartCacheSync,
  QUOTA_EXCEEDED_FRIENDLY_MESSAGE,
  writeSmartCache,
} from './utils/smartFirestoreCache';
import {
  extractFirebaseAuthCode,
  formatFirebaseAuthError,
} from './utils/firebaseAuthHelpers';
import {
  enqueueOfflineCotizacion,
  flushOfflineCotizacionesQueue,
  loadOfflineCotizacionesQueue,
  OFFLINE_SYNC_QUEUE_EVENT,
  type OfflineCotizacionQueueItem,
} from './utils/offlineSyncQueue';
import {
  getScreenTransitionClasses,
  SCREEN_EXIT_DURATION_MS,
  type NavTransitionDir,
  type ScreenTransitionPhase,
} from './utils/screenTransition';
import { ScreenId, SideDrawer, TopBar } from './components/TopBarAndDrawer';
import { MainMenuView } from './components/MainMenuView';
import { TrabajoView } from './components/TrabajoView';
import { AdminGateModal } from './components/AdminGateModal';
import { InteractiveTutorialModal } from './components/InteractiveTutorialModal';
import { OnboardingQuizModal } from './components/OnboardingQuizModal';
import { UnifiedWorkshopGateModal } from './components/UnifiedWorkshopGateModal';
import { MissingEstadoModal } from './components/MissingEstadoModal';
import {
  dismissGentleEstadoNotice,
  isGentleEstadoNoticeDismissed,
  shouldPromptMissingEstado,
} from './utils/userEstadoLogic';
import { ImageCropModal, type ImageCropResult } from './components/ImageCropModal';
import { MisLineasModal } from './components/MisLineasSelector';
import {
  loadMisLineas,
  saveMisLineas,
  WorkLineId,
} from './utils/misLineasLogic';
import {
  loadOnboardingQuizDone,
  saveOnboardingQuizDone,
} from './utils/onboardingQuizLogic';
import {
  AdminModal,
  CloudBackupModal,
  ColleagueReferralWelcomeModal,
  FormulaModal,
  PerfilModal,
  PRO_PAYMENT_CONFIG,
  ProModal,
  PwaInstallGuideModal,
  RecomendarModal,
  SugerenciasModal,
} from './components/Modals';
import { FloatingAssistant } from './components/FloatingAssistant';
import { OnboardingTour } from './components/OnboardingTour';
import { ReferralGiftRewardModal } from './components/ReferralGiftRewardModal';
import { UsersReadOnlyDiagnosticBlock } from './components/UsersReadOnlyDiagnosticBlock';
import {
  loadOnboardingTourCompleted,
  saveOnboardingTourCompleted,
} from './utils/onboardingTour';

const NAVIDENA_SNOW_FLAKES = [
  { left: '6%', size: 4, duration: '11s', delay: '0s', drift: '14px' },
  { left: '14%', size: 3, duration: '14s', delay: '-4s', drift: '-12px' },
  { left: '23%', size: 5, duration: '12.5s', delay: '-2s', drift: '18px' },
  { left: '34%', size: 3.5, duration: '15s', delay: '-7s', drift: '-10px' },
  { left: '46%', size: 4, duration: '11.8s', delay: '-1s', drift: '16px' },
  { left: '58%', size: 5, duration: '13.4s', delay: '-6s', drift: '-15px' },
  { left: '69%', size: 3, duration: '16s', delay: '-3s', drift: '12px' },
  { left: '78%', size: 4.5, duration: '12s', delay: '-8s', drift: '-14px' },
  { left: '87%', size: 3.5, duration: '14.5s', delay: '-5s', drift: '10px' },
  { left: '94%', size: 4, duration: '13s', delay: '-2.5s', drift: '-12px' },
] as const;

const NAVIDENA_TWINKLES = [
  { left: '11%', top: '14%', size: 5, delay: '0.2s' },
  { left: '28%', top: '8%', size: 4, delay: '1.1s' },
  { left: '72%', top: '11%', size: 5, delay: '0.6s' },
  { left: '89%', top: '20%', size: 4, delay: '1.8s' },
  { left: '19%', top: '68%', size: 4, delay: '2.1s' },
  { left: '83%', top: '74%', size: 5, delay: '0.9s' },
] as const;

import {
  AdminDashboardView,
  BolsaMaterialesView,
  CatalogoView,
  HistorialCotizacionesView,
  HojaCotizacionView,
  InventarioView,
  LevantamientoRapido,
  ModulacionCortesView,
  NotasView,
  PortalProveedoresView,
  TallerView,
  VideoTutorialesView,
  VidrioOptimizerView,
} from './components/lazyViews';
import {
  getCachedDetectedEstado,
  trackSilentEstadoVisitOnce,
} from './utils/estadoVisitTracker';
import { AnnualCelebrationOverlay } from './components/AnnualCelebrationOverlay';
import { FloatingInstallButton } from './components/FloatingInstallButton';
import { CalculadoraModal } from './components/CalculadoraModal';
import {
  AlumBridgePayload,
  hasActivePlanForLevantamientoOutput,
  LevantamientoDraft,
  LevantamientoPieza,
  mergePiezaSpecsAndNotes,
  normalizeLevantamientoDraft,
  overwriteHojaProyectoInStorage,
  resolveColorAluminioFromLevantamiento,
  resolveLineaFromLevantamiento,
  resolveHojasFromLevantamiento,
  resolveMosquiteroFromLevantamiento,
  resolveVidrioFromLevantamiento,
} from './utils/levantamientoLogic';

import { ErrorBoundary } from './components/ErrorBoundary';
import {
  normalizeCloudBackupPayload,
  normalizeHojaState,
  normalizeLicenciaState,
  safeArray,
  safeRecord,
  sanitizeTallerPartial,
} from './utils/safeHydration';
import { AntesDespuesModal } from './components/AntesDespuesModal';
import { AvisoPrivacidadView, TerminosCondicionesView } from './components/LegalViews';
import { LegalDocType, LegalModal } from './components/LegalModal';
import { HelpFaqModal } from './components/HelpFaqModal';

function createInitialParams(
  linea: LineaId = '3',
  toleranciasPorLinea?: Partial<Record<LineaId, ToleranciasCorte>>
): TrabajoParams {
  const cfg = LINEAS_CONFIG[linea];
  return {
    linea,
    anchoCm: cfg.categoria === 'puertas' ? 90 : 120,
    altoCm: cfg.categoria === 'puertas' ? 210 : cfg.esCancelBano ? 190 : 100,
    color: 'natural',
    vidrio: 'claro6',
    relleno: getDefaultRellenoFromVidrio('claro6'),
    hojas: 2,
    apertura: linea === 'mosq-fijo' ? 'fija' : 'corrediza',
    sentidoPuerta: 'izq',
    puertaIntermedio: true,
    puertaEconomica: false,
    cancelEstilo: 'semilujo',
    invertido: false,
    cantidad: 1,
    herrajesAdicionales: [],
    tolerancias: getToleranciasDefaultParaLinea(linea, toleranciasPorLinea),
  };
}

function safeBootRead<T>(loader: () => T, fallback: T): T {
  try {
    return loader();
  } catch {
    return fallback;
  }
}

function AppContent() {
  const [deviceId] = useState<string>(() => safeBootRead(() => getOrCreateDeviceId(), 'ALM-LOCAL'));
  const [trialRevoked, setTrialRevoked] = useState<boolean>(() =>
    safeBootRead(() => loadTrialRevoked(), false)
  );
  const [accessBlocked, setAccessBlocked] = useState<boolean>(() =>
    safeBootRead(() => loadAccessBlocked(), false)
  );
  const [revokedDevicesMap, setRevokedDevicesMap] = useState<Record<string, number>>(() =>
    safeBootRead(() => loadRevokedDevicesMap(), {})
  );
  const [licencia, setLicencia] = useState<LicenciaState | null>(() => {
    try {
      const loaded = normalizeLicenciaState(loadLicencia());
      const rawLocal = loadRawLicenciaRecord();
      const cortesiasMap = loadCortesiasVitalicias();
      const bootFullAccess = resolveGlobalFullAccess({
        deviceId,
        licencia: loaded,
        rawLocalLicencia: rawLocal,
        cortesiasMap,
      });
      if (bootFullAccess.hasFullAccess && bootFullAccess.effectiveLicencia) {
        return bootFullAccess.effectiveLicencia;
      }
      if (!loaded || !loaded.active) return null;
      const hasAuthorization = Boolean(
        loaded.activatedKey?.trim() || loaded.adminAssigned || hasExplicitFullAccessFlag(loaded)
      );
      if (!hasAuthorization || !isProActive(loaded)) {
        return null;
      }
      return loaded;
    } catch {
      return null;
    }
  });
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(() =>
    safeBootRead(() => auth.currentUser, null)
  );
  const [cloudSelfDevice, setCloudSelfDevice] = useState<CloudDeviceRecord | null>(null);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [modAutoOpenDespieceToken, setModAutoOpenDespieceToken] = useState<number>(0);

  const fullAccess = useMemo(
    () =>
      safeBootRead(
        () =>
          resolveGlobalFullAccess({
            deviceId,
            userEmail: firebaseUser?.email || auth.currentUser?.email || null,
            isAdmin: isFirebaseAdminUser(firebaseUser || auth.currentUser),
            licencia,
            rawLocalLicencia: loadRawLicenciaRecord(),
            cloudDevice: cloudSelfDevice,
            cortesiasMap: loadCortesiasVitalicias(),
            now: nowTs,
          }),
        {
          hasFullAccess: false,
          isPro: false,
          isVitalicia: false,
          isCortesia: false,
          isTimedTrial: false,
          source: 'none' as const,
          effectiveLicencia: null,
          badgeText: '',
        }
      ),
    [deviceId, firebaseUser, licencia, cloudSelfDevice, nowTs]
  );

  const hasFullAccess = fullAccess.hasFullAccess;
  const isPro = hasFullAccess;
  const effectiveLicencia = fullAccess.effectiveLicencia ?? licencia;
  const hasPaidOrManualPro = useMemo(
    () => hasFullAccess || isProActive(effectiveLicencia, nowTs),
    [hasFullAccess, effectiveLicencia, nowTs]
  );
  const isTrialActive = fullAccess.isTimedTrial;
  const trialExpiresAt = useMemo<number | null>(
    () => (isTrialActive ? (effectiveLicencia?.expiresAt ?? null) : null),
    [isTrialActive, effectiveLicencia]
  );
  const proActive = hasFullAccess || isPro || hasPaidOrManualPro;
  const hasUnlimitedQuotes = useMemo(
    () =>
      hasUnlimitedQuotesAccess({
        proActive,
        hasFullAccess,
        isTrialActive,
        licencia: effectiveLicencia,
        nowMs: nowTs,
      }),
    [proActive, hasFullAccess, isTrialActive, effectiveLicencia, nowTs]
  );

  const showFreeBrandingFooter = useMemo(
    () =>
      shouldShowFreeBrandingFooter({
        proActive,
        hasFullAccess,
        isVitalicia: fullAccess.isVitalicia,
        licencia: effectiveLicencia,
        nowMs: nowTs,
      }),
    [proActive, hasFullAccess, fullAccess.isVitalicia, effectiveLicencia, nowTs]
  );

  const funnelPlanType = useMemo(
    () =>
      resolveFunnelPlanType({
        proActive,
        hasFullAccess,
        isTrialActive,
        isVitalicia: fullAccess.isVitalicia,
        licencia: effectiveLicencia,
        nowMs: nowTs,
      }),
    [proActive, hasFullAccess, isTrialActive, fullAccess.isVitalicia, effectiveLicencia, nowTs]
  );

  useEffect(() => {
    const nextExpiry = hasPaidOrManualPro ? (effectiveLicencia?.expiresAt ?? null) : null;
    if (nextExpiry === null) return;
    const delay = nextExpiry - Date.now();
    if (delay <= 0) {
      setNowTs(Date.now());
      return;
    }
    // JavaScript setTimeout máximo ~24.8 días; acotamos para evitar desbordamiento de 32 bits
    const boundedDelay = Math.min(delay + 50, 2_147_483_000);
    const timer = window.setTimeout(() => {
      setNowTs(Date.now());
    }, boundedDelay);
    return () => window.clearTimeout(timer);
  }, [hasPaidOrManualPro, effectiveLicencia, nowTs]);

  type GlobalModalId =
    | 'drawer'
    | 'pro'
    | 'cloudBackup'
    | 'recomendar'
    | 'sugerencias'
    | 'tutorial'
    | 'faq'
    | 'calculadora'
    | 'antesDespues'
    | 'adminAuth'
    | 'adminModal'
    | 'installGuide'
    | 'formula'
    | 'perfil'
    | 'referralWelcome'
    | 'reminders'
    | 'levBatchConfirm';

  type SubModalId = 'contrato' | 'zoomPerfil' | null;

  interface NavFrame {
    depth: number;
    view: ScreenId;
    workTab: 'descuentos' | 'cotizacion';
    invTab: 'existencias' | 'sobrantes' | 'perfiles' | 'vidrios' | 'herrajes';
    catalogoTab: 'perfiles' | 'herrajes';
    modStep: 1 | 2 | 3 | 4 | 5;
    modPaso5Tab: 'cortes' | 'tramos';
    modMosqOpen: boolean;
    globalModals: GlobalModalId[];
    perfilModalId: PerfilCatalogoId | null;
    subModal: SubModalId;
  }

  const BASE_FRAME: NavFrame = {
    depth: 0,
    view: 'menu',
    workTab: 'descuentos',
    invTab: 'existencias',
    catalogoTab: 'perfiles',
    modStep: 1,
    modPaso5Tab: 'cortes',
    modMosqOpen: false,
    globalModals: [],
    perfilModalId: null,
    subModal: null,
  };

  // Rastreo persistente de referidos (?ref=[ID_DEL_USUARIO]&refName=[NOMBRE_DEL_TALLER]) en localStorage
  // (ignora auto-referidos si coincide con el deviceId de este mismo equipo)
  const [referredById] = useState<string | null>(() => {
    const search = typeof window !== 'undefined' ? window.location.search : '';
    return captureReferredByFromSearch(search, deviceId);
  });
  const [referredByName] = useState<string | null>(() => {
    const search = typeof window !== 'undefined' ? window.location.search : '';
    return captureReferredByNameFromSearch(search, deviceId);
  });
  const [autostartSkip] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return new URLSearchParams(window.location.search).get('autostart') === '1';
    } catch {
      return false;
    }
  });
  const [guidedTutorialAutoOpen, setGuidedTutorialAutoOpen] = useState<boolean>(false);
  const [referralHistory, setReferralHistory] = useState<ReferralHistoryRecord[]>(() =>
    loadReferralHistory()
  );

  // Invitación estilo Spotify (?ref=[ID_O_Nombre]&promo=[NumeroPromo])
  // Se inicializa antes de globalModals y navFramesRef para garantizar que la pantalla verde
  // de invitación aparezca SIEMPRE desde el primer frame antes de cualquier aviso PWA.
  const [savedColleagueReferral] = useState<SavedColleagueReferral | null>(() => {
    const parsedFromUrl =
      typeof window !== 'undefined' ? parseReferralFromSearch(window.location.search) : null;
    if (
      parsedFromUrl &&
      parsedFromUrl.refName.trim().toUpperCase() !== deviceId.trim().toUpperCase()
    ) {
      const nextRef: SavedColleagueReferral = {
        refName: parsedFromUrl.refName,
        promoNumber: parsedFromUrl.promoNumber,
        savedAt: Date.now(),
      };
      saveColleagueReferral(nextRef);
      return nextRef;
    }
    return loadSavedColleagueReferral();
  });
  const [initialReferralActive] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const parsed = parseReferralFromSearch(window.location.search);
    return Boolean(
      parsed && parsed.refName.trim().toUpperCase() !== deviceId.trim().toUpperCase()
    );
  });

  const initialLandingView: ScreenId = (() => {
    if (typeof window === 'undefined') return 'menu';
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('view') === 'trabajo') return 'trabajo';
    } catch {
      // ignore
    }
    return 'menu';
  })();

  const [detectedVisitorEstado, setDetectedVisitorEstado] = useState<string>(() =>
    getCachedDetectedEstado()
  );

  useEffect(() => {
    let active = true;
    void trackSilentEstadoVisitOnce().then((res) => {
      if (active && res.estadoMexico) {
        setDetectedVisitorEstado(res.estadoMexico);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const [currentView, setCurrentView] = useState<ScreenId>(initialLandingView);
  useEffect(() => {
    recordLocalSectionVisit(currentView);
  }, [currentView]);
  const [workTab, setWorkTab] = useState<'descuentos' | 'cotizacion'>('descuentos');
  const [invTab, setInvTab] = useState<'existencias' | 'sobrantes' | 'perfiles' | 'vidrios' | 'herrajes'>('existencias');
  const [catalogoTab, setCatalogoTab] = useState<'perfiles' | 'herrajes'>('perfiles');
  const [unifiedGateTarget, setUnifiedGateTarget] = useState<null | {
    tool:
      | 'levantamiento'
      | 'hoja'
      | 'modulacion'
      | 'vidrio'
      | 'trabajo-ventanas'
      | 'trabajo-puertas'
      | 'inventario'
      | 'bolsa'
      | 'proveedores'
      | 'custom-action';
    label: string;
    subtitle?: string;
  }>(null);
  const pendingGateCallbackRef = useRef<(() => void) | null>(null);
  const [modStep, setModStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [modPaso5Tab, setModPaso5Tab] = useState<'cortes' | 'tramos'>('cortes');
  const [modMosqOpen, setModMosqOpen] = useState<boolean>(false);
  const [globalModals, setGlobalModals] = useState<GlobalModalId[]>(() =>
    initialReferralActive && !proActive && Boolean(savedColleagueReferral)
      ? ['referralWelcome']
      : []
  );
  const [perfilModalId, setPerfilModalId] = useState<PerfilCatalogoId | null>(null);
  const [navTransitionDir, setNavTransitionDir] = useState<NavTransitionDir>('none');
  const [displayedView, setDisplayedView] = useState<ScreenId>(initialLandingView);
  const [screenTransitionPhase, setScreenTransitionPhase] =
    useState<ScreenTransitionPhase>('idle');
  const screenExitTimerRef = useRef<number | null>(null);
  const screenEnterRafRef = useRef<number | null>(null);
  const screenEnterRaf2Ref = useRef<number | null>(null);

  const initialFrame: NavFrame = { ...BASE_FRAME, view: initialLandingView };
  const initialFrameRef = useRef<NavFrame>(initialFrame);
  const navFramesRef = useRef<NavFrame[]>(
    initialReferralActive && !proActive && Boolean(savedColleagueReferral)
      ? [initialFrame, { ...initialFrame, depth: 1, globalModals: ['referralWelcome'] }]
      : [initialFrame]
  );
  const pendingInternalBackSyncRef = useRef<number>(0);
  const closeSubModalRef = useRef<(() => void) | null>(null);
  const historyInitializedRef = useRef<boolean>(false);

  const currentViewRef = useRef<ScreenId>(currentView);
  currentViewRef.current = currentView;
  const displayedViewRef = useRef<ScreenId>(displayedView);
  displayedViewRef.current = displayedView;

  useEffect(() => {
    if (currentView === displayedViewRef.current) return;

    if (screenExitTimerRef.current !== null) {
      window.clearTimeout(screenExitTimerRef.current);
      screenExitTimerRef.current = null;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      displayedViewRef.current = currentView;
      setDisplayedView(currentView);
      setScreenTransitionPhase('idle');
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
      return;
    }

    setScreenTransitionPhase('exiting');

    screenExitTimerRef.current = window.setTimeout(() => {
      screenExitTimerRef.current = null;
      displayedViewRef.current = currentView;
      setDisplayedView(currentView);
      setScreenTransitionPhase('entering');
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    }, SCREEN_EXIT_DURATION_MS);

    return () => {
      if (screenExitTimerRef.current !== null) {
        window.clearTimeout(screenExitTimerRef.current);
        screenExitTimerRef.current = null;
      }
    };
  }, [currentView]);

  useEffect(() => {
    if (screenTransitionPhase !== 'entering') return;

    screenEnterRafRef.current = window.requestAnimationFrame(() => {
      screenEnterRafRef.current = null;
      screenEnterRaf2Ref.current = window.requestAnimationFrame(() => {
        screenEnterRaf2Ref.current = null;
        setScreenTransitionPhase('idle');
      });
    });

    return () => {
      if (screenEnterRafRef.current !== null) {
        window.cancelAnimationFrame(screenEnterRafRef.current);
        screenEnterRafRef.current = null;
      }
      if (screenEnterRaf2Ref.current !== null) {
        window.cancelAnimationFrame(screenEnterRaf2Ref.current);
        screenEnterRaf2Ref.current = null;
      }
    };
  }, [screenTransitionPhase]);

  const registerCloseSubModal = useCallback((fn: (() => void) | null) => {
    closeSubModalRef.current = fn;
  }, []);

  const [taller, setTaller] = useState<TallerConfig>(() =>
    safeBootRead(() => loadTaller(), { ...DEFAULT_TALLER })
  );
  const [misLineas, setMisLineas] = useState<WorkLineId[]>(() =>
    safeBootRead(() => loadMisLineas(), [])
  );
  const [misLineasModalOpen, setMisLineasModalOpen] = useState<boolean>(false);
  const handleUpdateMisLineas = useCallback((next: WorkLineId[]) => {
    const saved = saveMisLineas(next);
    setMisLineas(saved);
  }, []);
  const [categoria, setCategoria] = useState<CategoriaTrabajo>('ventanas');
  const [params, setParams] = useState<TrabajoParams>(() =>
    safeBootRead(
      () => createInitialParams('3', taller?.toleranciasPorLinea),
      createInitialParams('3')
    )
  );
  const [hoja, setHoja] = useState<HojaState>(() =>
    safeBootRead(
      () => loadHoja(taller?.anticipoDefaultPct),
      normalizeHojaState({})
    )
  );
  const [contratoCliente, setContratoCliente] = useState<ContratoClienteInfo>(() =>
    safeBootRead(() => loadContratoCliente(), { ...DEFAULT_CONTRATO_CLIENTE })
  );
  const [inventario, setInventario] = useState<Record<string, number>>(() =>
    safeBootRead(() => loadInventario(), {})
  );
  const [inventarioHerrajes, setInventarioHerrajes] = useState<Record<string, number>>(() =>
    safeBootRead(() => loadInventarioHerrajes(), {})
  );
  const [sobrantes, setSobrantes] = useState<SobranteItem[]>(() =>
    safeBootRead(() => ensureSobrantePerfilFolios(loadSobrantes()), [])
  );
  const [sobrantesVidrio, setSobrantesVidrio] = useState<SobranteVidrioItem[]>(() =>
    safeBootRead(() => ensureSobranteVidrioFolios(loadSobrantesVidrio()), [])
  );
  const [contratoDesdeHistorial, setContratoDesdeHistorial] = useState<{
    hoja: HojaState;
    cliente: ContratoClienteInfo;
    cotizacionFolio: string;
  } | null>(null);
  const [hojasVidrio, setHojasVidrio] = useState<HojaVidrioItem[]>(() =>
    safeBootRead(() => loadHojasVidrio(), [])
  );
  const [vidrioPiezasDraft, setVidrioPiezasDraft] = useState<PiezaVidrioInput[]>([]);
  const [obrasAprobadas, setObrasAprobadas] = useState<ObraAprobadaApartado[]>(() =>
    safeBootRead(() => loadObrasAprobadas(), [])
  );
  const [notas, setNotas] = useState<NotaObra[]>(() => safeBootRead(() => loadNotas(), []));
  const [historial, setHistorial] = useState<HistorialItem[]>(() =>
    safeBootRead(() => loadHistorial(), [])
  );
  const [formulas, setFormulas] = useState<FormulaPersonalizada[]>(() =>
    safeBootRead(() => loadFormulas(), [])
  );
  const [selectedFormulaId, setSelectedFormulaId] = useState<string>('std');
  const [editingFormula, setEditingFormula] = useState<FormulaPersonalizada | null>(null);
  const [perfilFotos, setPerfilFotos] = useState<PerfilFotosMap>(() =>
    safeBootRead(() => loadPerfilFotos(), {})
  );
  const [adminKeys, setAdminKeys] = useState<AdminKeyRecord[]>(() =>
    safeBootRead(() => loadAdminKeys(), [])
  );

  // Cotización controls in TrabajoView
  const [modoPrecio, setModoPrecio] = useState<'m2' | 'base' | 'perfiles'>('m2');
  const [precioInput, setPrecioInput] = useState<number>(
    () => (taller?.tarifasBase && taller.tarifasBase['3']) ?? LINEAS_CONFIG['3'].tarifaBaseDefault
  );
  const [cobrarMinM2, setCobrarMinM2] = useState(false);
  const [incluirIva, setIncluirIva] = useState<boolean>(() => Boolean(taller?.ivaPorDefecto));
  const [areaText, setAreaText] = useState('');
  const [etiquetaPieza, setEtiquetaPieza] = useState('');
  const [extraPct, setExtraPct] = useState(0);
  const [referencia, setReferencia] = useState('');
  const [editingPartidaId, setEditingPartidaId] = useState<string | null>(null);

  // Modals & UI (controlados desde la pila unificada NavFrame + popstate)
  const [legalAccepted, setLegalAccepted] = useState<boolean>(() =>
    safeBootRead(() => loadLegalDisclaimerAccepted(), false)
  );
  const [registeredUserProfile, setRegisteredUserProfile] =
    useState<RegisteredUserLocalProfile | null>(() =>
      safeBootRead(() => loadRegisteredUserProfile(), null)
    );
  const [cloudEstadoCheckDone, setCloudEstadoCheckDone] = useState<boolean>(false);
  const [cloudProfileEstado, setCloudProfileEstado] = useState<string>('');
  const [savingMissingEstado, setSavingMissingEstado] = useState<boolean>(false);
  const [missingEstadoDismissed, setMissingEstadoDismissed] = useState<boolean>(() =>
    safeBootRead(() => isGentleEstadoNoticeDismissed(), false)
  );
  const pendingGoogleEstadoRef = useRef<string>('');
  const [adminShortcutOnBoot] = useState<boolean>(() =>
    typeof window !== 'undefined' ? parseAdminUrlShortcut(window.location.search) : false
  );
  const [standaloneQuoteId, setStandaloneQuoteId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return parseInteractiveQuoteFromSearch(window.location.search).id;
  });
  const [standaloneQuoteDoc, setStandaloneQuoteDoc] = useState<PresupuestoInteractivoDoc | null>(
    () => {
      if (typeof window === 'undefined') return null;
      const parsed = parseInteractiveQuoteFromSearch(window.location.search);
      if (!parsed.id) return null;
      const localMap = loadLocalPresupuestosInteractivos();
      return localMap[parsed.id] || parsed.fallbackDoc || null;
    }
  );
  const [standaloneQuoteLoading, setStandaloneQuoteLoading] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const parsed = parseInteractiveQuoteFromSearch(window.location.search);
    return Boolean(parsed.id);
  });
  const [themePreference, setThemePreference] = useState<AppTheme>(() =>
    safeBootRead(() => loadTheme(), 'dark')
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    safeBootRead(() => getSystemPrefersDark(), true)
  );
  const resolvedTheme: ResolvedAppTheme = useMemo(
    () => resolveAppTheme(themePreference, systemPrefersDark),
    [themePreference, systemPrefersDark]
  );
  const [skin, setSkin] = useState<AppSkin>(() => safeBootRead(() => loadSkin(), 'basica'));
  const [skinVariant, setSkinVariant] = useState<AppSkinVariant>(() =>
    safeBootRead(() => loadSkinVariant(loadSkin()), 'default')
  );
  const [annualCelebrationOpen, setAnnualCelebrationOpen] = useState(false);
  const [referralGiftModalOpen, setReferralGiftModalOpen] = useState(false);
  const [promoColegaUsage, setPromoColegaUsage] = useState<PromoColegaUsageRecord>(() =>
    safeBootRead(() => loadPromoColegaUsage(deviceId), {
      deviceId,
      promo_colega_usada: false,
      fecha_activacion_colega: null,
    })
  );
  const [referral5dBonus, setReferral5dBonus] = useState<Referral5dBonusRecord>(() =>
    safeBootRead(() => loadReferral5dBonus(deviceId), {
      deviceId,
      claimed: false,
      claimedAt: null,
    })
  );
  const autoReferral5dAppliedRef = useRef(false);
  const [referencePrices, setReferencePrices] = useState<ReferencePricesDoc | null>(() =>
    safeBootRead(() => loadReferencePricesCache(), null)
  );
  const [adminMessages, setAdminMessages] = useState<AdminMessageItem[]>(() =>
    safeBootRead(() => loadAdminMessagesCache(), [])
  );
  const [readAdminMessageIds, setReadAdminMessageIds] = useState<string[]>(() =>
    safeBootRead(() => loadReadAdminMessageIds(), [])
  );
  const [legalModalDoc, setLegalModalDoc] = useState<LegalDocType>(null);
  const [exitConfirmOpen, setExitConfirmOpen] = useState<boolean>(false);
  const [sessionEnded, setSessionEnded] = useState<boolean>(false);
  const pwa = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [installFabDismissed, setInstallFabDismissed] = useState(false);
  const [trabajosAntesDespues, setTrabajosAntesDespues] = useState<TrabajoAntesDespuesItem[]>(() =>
    safeBootRead(() => loadTrabajosAntesDespues(), [])
  );
  const [sugerenciasWhatsapp, setSugerenciasWhatsapp] = useState<string>(() =>
    safeBootRead(() => loadSugerenciasWhatsapp(), '')
  );
  const [cloudAccountSession, setCloudAccountSession] = useState<CloudAccountSession | null>(() =>
    safeBootRead(() => loadCloudAccountSession(), null)
  );
  const [cloudAccountSyncing, setCloudAccountSyncing] = useState(false);
  const [homeGlobalPerfiles, setHomeGlobalPerfiles] = useState<CloudCatalogPerfilDoc[]>(() =>
    safeBootRead(() => {
      const cached = loadGlobalCatalogCache();
      return Array.isArray(cached?.perfiles) ? cached.perfiles : [];
    }, [])
  );
  const [homeCloudPerfiles, setHomeCloudPerfiles] = useState<CloudCatalogPerfilDoc[]>([]);

  useEffect(() => {
    let active = true;
    const loadCatalogCounts = async (forceRefreshGlobal: boolean) => {
      try {
        const cached = await loadGlobalCatalogCacheAsync();
        const cachedPerfiles = Array.isArray(cached?.snapshot?.perfiles)
          ? cached.snapshot.perfiles
          : [];
        if (active && cachedPerfiles.length > 0) {
          setHomeGlobalPerfiles(cachedPerfiles);
        }

        const isGlobalCacheFresh =
          cachedPerfiles.length > 0 && hasFreshSmartCacheSync('catalogo_global');
        if (forceRefreshGlobal || !isGlobalCacheFresh) {
          const localVer = loadLocalCatalogVersion();
          const meta = await fetchGlobalCatalogVersion(forceRefreshGlobal);
          const needsDownload =
            forceRefreshGlobal ||
            cachedPerfiles.length === 0 ||
            shouldDownloadGlobalCatalog({
              cloudVersion: meta.version,
              localVersion: localVer,
              hasCachedItems: cachedPerfiles.length > 0,
            });
          if (needsDownload) {
            const snap = await fetchGlobalCatalogSnapshot(forceRefreshGlobal);
            if (active && snap.perfiles.length > 0) {
              setHomeGlobalPerfiles(snap.perfiles);
              saveGlobalCatalogCache({
                version: snap.version,
                updatedAt: snap.updatedAt,
                perfiles: snap.perfiles,
                herrajes: snap.herrajes,
              });
            }
          }
        }
      } catch {
        // Fallback silencioso a caché local / perfiles precargados
      }

      try {
        const cloudDocs = await fetchCloudCatalogPerfiles(forceRefreshGlobal);
        if (active && cloudDocs.length > 0) {
          setHomeCloudPerfiles(cloudDocs);
        }
      } catch {
        // Non-blocking: preserve previously loaded profiles
      }
    };

    void loadCatalogCounts(false);
    const handleCatalogUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ fromLocalCacheUpdate?: boolean }>).detail;
      void loadCatalogCounts(!detail?.fromLocalCacheUpdate);
    };
    window.addEventListener('aluminero:cloud-catalog-updated', handleCatalogUpdated);
    return () => {
      active = false;
      window.removeEventListener('aluminero:cloud-catalog-updated', handleCatalogUpdated);
    };
  }, []);

  const catalogoPerfilesTotalCount = useMemo(
    () =>
      computeCombinedCatalogPerfilesCount({
        preloadedCount: CATALOGO_PERFILES.length,
        globalPerfiles: homeGlobalPerfiles,
        cloudPerfiles: homeCloudPerfiles,
      }),
    [homeGlobalPerfiles, homeCloudPerfiles]
  );

  const [googleAuthLoading, setGoogleAuthLoading] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);
  const [offlineSyncQueue, setOfflineSyncQueue] = useState<OfflineCotizacionQueueItem[]>(() =>
    safeBootRead(() => loadOfflineCotizacionesQueue(), [])
  );
  const [syncingOfflineQueue, setSyncingOfflineQueue] = useState(false);
  const syncingOfflineQueueRef = useRef(false);
  const hojaMountedRef = useRef(false);
  const persistMountedRef = useRef<Record<string, boolean>>({});
  const [cotizacionReminders, setCotizacionReminders] = useState<CotizacionReminder[]>(() =>
    safeBootRead(() => loadCotizacionReminders(), [])
  );
  const [highlightedReminderId, setHighlightedReminderId] = useState<string | null>(null);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    safeBootRead(() => getNotificationCapability().permission, 'unsupported')
  );
  const [cotizacionesCount, setCotizacionesCount] = useState<number>(() =>
    safeBootRead(() => loadCotizacionesGuardadas().length, 0)
  );
  const [freeQuotesUsed, setFreeQuotesUsed] = useState<number>(() =>
    safeBootRead(
      () => computeFreeQuotesUsedCount({ cotizacionesGuardadas: loadCotizacionesGuardadas() }),
      0
    )
  );
  const [freeQuoteLimitModalOpen, setFreeQuoteLimitModalOpen] = useState<boolean>(false);
  const [saveQuoteTrialOfferOpen, setSaveQuoteTrialOfferOpen] = useState<boolean>(false);
  const firstQuoteCalculatedTrackedRef = useRef<boolean>(false);
  const [isDemoExampleActive, setIsDemoExampleActive] = useState<boolean>(false);
  const [demoAutoOpenTramosToken, setDemoAutoOpenTramosToken] = useState<number>(0);
  const [pendingLevBatch, setPendingLevBatch] = useState<{
    draft: LevantamientoDraft;
    partidas: PartidaObraExtended[];
    skippedProCount: number;
  } | null>(null);

  const drawerOpen = globalModals.includes('drawer');
  const proModalOpen = globalModals.includes('pro');
  const cloudBackupOpen = globalModals.includes('cloudBackup');
  const recomendarOpen = globalModals.includes('recomendar');
  const sugerenciasOpen = globalModals.includes('sugerencias');
  const tutorialOpen = globalModals.includes('tutorial');
  const faqOpen = globalModals.includes('faq');
  const calculadoraOpen = globalModals.includes('calculadora');
  const antesDespuesOpen = globalModals.includes('antesDespues');
  const adminAuthOpen = globalModals.includes('adminAuth');
  const adminModalOpen = globalModals.includes('adminModal');
  const installGuideOpen = globalModals.includes('installGuide');
  const formulaModalOpen = globalModals.includes('formula');
  const referralWelcomeOpen = globalModals.includes('referralWelcome');
  const remindersModalOpen = globalModals.includes('reminders');
  const levBatchConfirmOpen = globalModals.includes('levBatchConfirm');

  const isReferralWelcomeShowing =
    referralWelcomeOpen && !proActive && Boolean(savedColleagueReferral);

  const handleClaimColleaguePromo = () => {
    const refName = savedColleagueReferral?.refName || referredByName || 'Colega';
    const promoNumber = savedColleagueReferral?.promoNumber || 1;
    const url = buildColleaguePromoWhatsappUrl('525665310723', refName, deviceId, promoNumber, {
      tallerNombre: taller.nombre,
      tallerTel: taller.tel,
      referredById: referredById || savedColleagueReferral?.refName || null,
    });
    openExternalLinkSafe(url);
    showToast('Abriendo WhatsApp con el Administrador para solicitar tu PIN...', true);
  };

  const unlockedSkins = useMemo(
    () => getUnlockedSkinsForLicense(effectiveLicencia, proActive),
    [effectiveLicencia, proActive]
  );

  const unreadAdminMessages = useMemo(() => {
    try {
      const normDev = String(deviceId || '').trim().toUpperCase();
      const safeMsgs = safeArray<AdminMessageItem>(adminMessages);
      const safeReadIds = safeArray<string>(readAdminMessageIds);
      return safeMsgs.filter((m) => {
        if (!m || typeof m !== 'object' || typeof m.id !== 'string') return false;
        if (safeReadIds.includes(m.id)) return false;
        if (m.targetMode === 'individual') {
          return Boolean(
            typeof m.targetDeviceId === 'string' && m.targetDeviceId.trim().toUpperCase() === normDev
          );
        }
        return true;
      });
    } catch {
      return [];
    }
  }, [adminMessages, readAdminMessageIds, deviceId]);

  const handleMarkAdminMessageRead = useCallback((id: string) => {
    const next = markAdminMessageIdRead(id);
    setReadAdminMessageIds(next);
  }, []);

  const handleSelectTheme = useCallback((nextTheme: AppTheme) => {
    saveTheme(nextTheme);
    setThemePreference(nextTheme);
  }, []);

  const handleToggleTheme = useCallback(() => {
    const next: AppTheme = resolvedTheme === 'dark' ? 'light' : 'dark';
    saveTheme(next);
    setThemePreference(next);
  }, [resolvedTheme]);

  const homeMenuTier = useMemo(
    () => getHomeMenuTier(effectiveLicencia, proActive),
    [effectiveLicencia, proActive]
  );

  const handleSelectSkin = useCallback((nextSkin: AppSkin) => {
    setSkin(nextSkin);
    const nextVariant = loadSkinVariant(nextSkin);
    setSkinVariant(nextVariant);
    const skinNames: Record<AppSkin, string> = {
      basica: 'Básica',
      navidena: 'Navideña',
      ejecutiva: 'Ejecutiva',
      industrial: 'Industrial PRO',
    };
    showToastRef.current(`Carátula "${skinNames[nextSkin]}" aplicada en toda la app`, true);
  }, []);

  const handleSelectSkinVariant = useCallback(
    (variant: AppSkinVariant, targetSkin?: AppSkin) => {
      const effectiveSkin = targetSkin ?? skin;
      const normalized = normalizeSkinVariantForSkin(effectiveSkin, variant);
      if (effectiveSkin !== skin) {
        saveSkin(effectiveSkin);
        setSkin(effectiveSkin);
      }
      saveSkinVariant(effectiveSkin, normalized);
      setSkinVariant(normalized);
      const variantLabelMap: Record<AppSkinVariant, string> = {
        default: effectiveSkin === 'industrial' ? 'Verde' : 'Azul',
        verde: 'Verde',
        naranja: 'Naranja',
        negro_anodizado: 'Negro Anodizado',
        plateada: 'Plata',
        dorada: 'Oro',
        bronce: 'Bronce',
        champagne: 'Champagne',
        cristal_tintex: 'Cristal Tintex',
      };
      showToastRef.current(
        `Acabado "${variantLabelMap[normalized]}" aplicado`,
        true
      );
    },
    [skin]
  );

  const [homeMenuLayout, setHomeMenuLayout] = useState<HomeMenuLayout>(() =>
    safeBootRead(() => loadHomeMenuLayout(), cloneHomeMenuLayout(DEFAULT_HOME_MENU_LAYOUT))
  );
  const [homeReorderMode, setHomeReorderMode] = useState<boolean>(false);

  useEffect(() => {
    if (homeMenuTier !== 'pro_annual') {
      setHomeReorderMode(false);
    }
  }, [homeMenuTier]);

  // Entrada 100% directa sin modales bloqueantes ni cuestionarios de bienvenida al abrir la app
  const [, setOnboardingQuizDone] = useState<boolean>(() =>
    safeBootRead(() => loadOnboardingQuizDone(), false)
  );
  const onboardingQuizOpen = false;

  const handleSkipOnboardingQuiz = useCallback(() => {
    saveOnboardingQuizDone(true);
    setOnboardingQuizDone(true);
  }, []);

  // Tour guiado paso a paso (solo bajo demanda manual desde ayuda; nunca bloquea al abrir)
  const [, setOnboardingTourCompleted] = useState<boolean>(() =>
    safeBootRead(() => loadOnboardingTourCompleted(), false)
  );
  const [onboardingTourOpen, setOnboardingTourOpen] = useState(false);

  const handleCompleteOnboardingTour = useCallback(() => {
    saveOnboardingTourCompleted(true);
    setOnboardingTourCompleted(true);
    setOnboardingTourOpen(false);
  }, []);

  const handleChangeHomeMenuLayout = useCallback((next: HomeMenuLayout) => {
    const saved = saveHomeMenuLayout(next);
    setHomeMenuLayout(saved);
  }, []);

  const handleResetHomeMenuLayout = useCallback(() => {
    const saved = saveHomeMenuLayout(cloneHomeMenuLayout(DEFAULT_HOME_MENU_LAYOUT));
    setHomeMenuLayout(saved);
    showToastRef.current('Orden predeterminado restaurado', true);
  }, []);

  const [catalogVigenciaLabel, setCatalogVigenciaLabel] = useState<string>(() =>
    safeBootRead(() => loadCatalogVigenciaLabel(), '')
  );

  useEffect(() => {
    let active = true;
    fetch('/api/config/catalog-vigencia')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || typeof data.label !== 'string') return;
        const saved = saveCatalogVigenciaLabel(data.label);
        setCatalogVigenciaLabel(saved);
      })
      .catch(() => {
        // offline fallback: mantener valor en localStorage
      });
    return () => {
      active = false;
    };
  }, []);

  const handleUpdateCatalogVigenciaLabel = useCallback(async (nextLabel: string) => {
    const saved = saveCatalogVigenciaLabel(nextLabel);
    setCatalogVigenciaLabel(saved);
    try {
      await fetch('/api/config/catalog-vigencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: saved }),
      });
    } catch {
      // guardado local ya aplicado
    }
    showToastRef.current('Etiqueta de vigencia de catálogos actualizada', true);
  }, []);

  const [toast, setToast] = useState<{ msg: string; topSuccess: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const licenciaRef = useRef<LicenciaState | null>(licencia);
  licenciaRef.current = licencia;
  const trialRevokedRef = useRef<boolean>(trialRevoked);
  trialRevokedRef.current = trialRevoked;
  const accessBlockedRef = useRef<boolean>(accessBlocked);
  accessBlockedRef.current = accessBlocked;
  const setAccessBlockedSync = (blocked: boolean) => {
    accessBlockedRef.current = blocked;
    saveAccessBlocked(blocked);
    setAccessBlocked(blocked);
  };
  const isTrialActiveRef = useRef<boolean>(isTrialActive);
  isTrialActiveRef.current = isTrialActive;
  const trialExpiresAtRef = useRef<number | null>(trialExpiresAt);
  trialExpiresAtRef.current = trialExpiresAt;
  const cloudAccountSessionRef = useRef<CloudAccountSession | null>(cloudAccountSession);
  cloudAccountSessionRef.current = cloudAccountSession;
  const skipNextAutoBackupRef = useRef<boolean>(false);
  const deletedAdminKeySigsRef = useRef<Set<string>>(
    new Set(safeBootRead(() => loadDeletedAdminKeySigs(), []))
  );
  const revokedKeysRef = useRef<Set<string>>(new Set());

  const isCloudBackupEligible = useMemo(
    () =>
      fullAccess.isVitalicia ||
      fullAccess.isCortesia ||
      isEligibleForCloudBackup(effectiveLicencia, isTrialActive, nowTs),
    [fullAccess.isVitalicia, fullAccess.isCortesia, effectiveLicencia, isTrialActive, nowTs]
  );

  const [cloudDevices, setCloudDevices] = useState<CloudDeviceRecord[]>([]);
  const [revokedKeys, setRevokedKeys] = useState<string[]>([]);
  const [cloudStats, setCloudStats] = useState<UsageStats30d>(() => computeUsageStats30d([]));
  const [cloudConnected, setCloudConnected] = useState(false);
  const [cloudRefreshing, setCloudRefreshing] = useState(false);
  const [cloudLastSyncAt, setCloudLastSyncAt] = useState<number | null>(null);

  // Estado para actualización manual interactiva del Service Worker (PWA)
  const [swWaitingWorker, setSwWaitingWorker] = useState<ServiceWorker | null>(null);
  const [swUpdateDismissed, setSwUpdateDismissed] = useState(false);
  const [swUpdateApplying, setSwUpdateApplying] = useState(false);
  const swReloadingRef = useRef(false);
  const swUserRequestedUpdateRef = useRef(false);
  const swWaitingWorkerRef = useRef<ServiceWorker | null>(null);
  swWaitingWorkerRef.current = swWaitingWorker;

  const showToast = useCallback((msg: string, topSuccess = false) => {
    setToast({ msg, topSuccess });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  const handleRemoteSessionClosed = () => {
    const hadSession = Boolean(cloudAccountSessionRef.current);
    if (cloudAccountSessionRef.current) {
      saveCloudAccountSession(null);
      setCloudAccountSession(null);
    }
    if (licenciaRef.current?.active) {
      saveLicencia(null);
      setLicencia(null);
    }
    if (hadSession) {
      showToast('Sesión cerrada automáticamente porque abriste tu cuenta en otro celular.');
    }
  };

  const buildCurrentCloudBackup = (): CloudAccountBackupPayload => ({
    licencia: licenciaRef.current,
    hoja,
    historial,
    cotizacionesGuardadas: loadCotizacionesGuardadas(),
    contratoCliente,
    inventario,
    inventarioHerrajes,
    sobrantes,
    hojasVidrio,
    obrasAprobadas,
    notas,
    formulas,
    homeMenuLayout,
    pagosTaller: loadPagosTaller(),
    gastosTaller: loadGastosTaller(),
    updatedAt: Date.now(),
  });

  const revokeLocalProAccess = (opts?: { showMessage?: boolean; markTrialRevoked?: boolean; customMsg?: string }) => {
    clearTrialStart();
    const hadProOrTrial = Boolean(licenciaRef.current?.active);
    if (licenciaRef.current) {
      licenciaRef.current = null;
      saveLicencia(null);
      setLicencia(null);
    }
    if (cloudAccountSessionRef.current) {
      cloudAccountSessionRef.current = null;
      saveCloudAccountSession(null);
      setCloudAccountSession(null);
    }
    if (opts?.markTrialRevoked !== false && !trialRevokedRef.current) {
      trialRevokedRef.current = true;
      isTrialActiveRef.current = false;
      saveTrialRevoked(true);
      setTrialRevoked(true);
    }
    if (opts?.showMessage && hadProOrTrial) {
      showToast(opts.customMsg || 'Tu promoción o licencia fue revocada. Regresaste a la Versión Gratuita.');
    }
  };

  const applyCloudSnapshot = (snap: CloudSyncSnapshot | null) => {
    if (!snap || typeof snap !== 'object') return;
    try {
      const safeDevices = safeArray<CloudDeviceRecord>(snap.devices).filter(
        (d) => Boolean(d && typeof d === 'object' && typeof d.deviceId === 'string')
      );
      setCloudDevices(safeDevices);
      setCloudStats(
        snap.stats && typeof snap.stats === 'object'
          ? snap.stats
          : computeUsageStats30d(safeDevices)
      );
      setCloudLastSyncAt(
        typeof snap.serverTime === 'number' && Number.isFinite(snap.serverTime)
          ? snap.serverTime
          : Date.now()
      );

      if (Array.isArray(snap.revokedKeys)) {
        const normalizedKeys = snap.revokedKeys
          .map((k) => (typeof k === 'string' ? k.trim().toUpperCase() : ''))
          .filter(Boolean);
        revokedKeysRef.current = new Set(normalizedKeys);
        setRevokedKeys(normalizedKeys);
      }

      if (Array.isArray(snap.adminKeys)) {
        const deletedSigs = deletedAdminKeySigsRef.current;
        const nowMs = Date.now();
        setAdminKeys((prev) => {
          const safePrev = safeArray<AdminKeyRecord>(prev);
          const prevBySig = new Map(safePrev.map((p) => [buildAdminKeySignature(p), p]));
          const bySig = new Map<string, AdminKeyRecord>();
          for (const k of snap.adminKeys) {
            if (!k || typeof k !== 'object') continue;
            const safeKeyStr = typeof k.key === 'string' ? k.key.trim().toUpperCase() : '';
            const safeCreatedAt = typeof k.createdAt === 'number' && Number.isFinite(k.createdAt) ? k.createdAt : nowMs;
            const sig = buildAdminKeySignature(k);
            if (!deletedSigs.has(sig)) {
              const localRec = prevBySig.get(sig);
              const mergedRevoked = Boolean(
                k.revoked ||
                (safeKeyStr && revokedKeysRef.current.has(safeKeyStr)) ||
                (localRec?.revoked && (localRec.revokedAt ?? 0) >= safeCreatedAt)
              );
              bySig.set(sig, {
                ...k,
                key: safeKeyStr,
                createdAt: safeCreatedAt,
                revoked: mergedRevoked,
                revokedAt: k.revokedAt ?? localRec?.revokedAt ?? null,
              });
            }
          }
          for (const k of safePrev) {
            const sig = buildAdminKeySignature(k);
            if (!deletedSigs.has(sig) && !bySig.has(sig) && nowMs - (k.createdAt || 0) < 10_000) {
              bySig.set(sig, k);
            }
          }
          const next = Array.from(bySig.values())
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
            .slice(0, 80);
          saveAdminKeys(next);
          return next;
        });
      }

      const localLicBefore = licenciaRef.current;
      const localKeyUpper = String(localLicBefore?.activatedKey || '').trim().toUpperCase();
      if (localKeyUpper && revokedKeysRef.current.has(localKeyUpper)) {
        revokeLocalProAccess({ showMessage: true, markTrialRevoked: true });
        return;
      }

      const normSelfId = String(deviceId || '').trim().toUpperCase();
      const myCloudRec = safeDevices.find(
        (d) => String(d.deviceId || '').trim().toUpperCase() === normSelfId
      );
      if (myCloudRec) {
        setCloudSelfDevice(myCloudRec);
        // Sincroniza la bandera permanente promo_colega_usada desde Firestore hacia el respaldo local
        if (myCloudRec.promo_colega_usada === true) {
          const savedUsage = savePromoColegaUsage(
            deviceId,
            true,
            myCloudRec.fecha_activacion_colega ?? myCloudRec.updatedAt ?? Date.now()
          );
          setPromoColegaUsage(savedUsage);
        } else if (
          myCloudRec.promo_colega_usada === false &&
          myCloudRec.fecha_activacion_colega === null
        ) {
          const resetUsage = savePromoColegaUsage(deviceId, false, null);
          setPromoColegaUsage(resetUsage);
        }
        const localLic = licenciaRef.current;
        const now = Date.now();
        const isSessionMoved = myCloudRec.planCode === 'SESSION_MOVED';
        const isCloudBlocked = Boolean(myCloudRec.blocked || myCloudRec.planCode === 'BLOCKED');
        const isCloudRevoked = Boolean(myCloudRec.revoked || myCloudRec.planCode === 'REVOKED');
        const isPlainLocalTrial = isUnassignedAutoTrialDevice(myCloudRec);
        const hasCloudFullAccessFlag = hasExplicitFullAccessFlag(myCloudRec);
        const hasCloudAssignment = Boolean(
          myCloudRec.adminAssigned ||
            String(myCloudRec.lastKey || '').trim() ||
            hasCloudFullAccessFlag
        );
        const isCloudLifetime = Boolean(
          myCloudRec.plan === 'vitalicia' ||
            myCloudRec.isVitalicia === true ||
            myCloudRec.expiresAt === null
        );
        const cloudProValid =
          !isCloudBlocked &&
          !isSessionMoved &&
          !isCloudRevoked &&
          !isPlainLocalTrial &&
          hasCloudAssignment &&
          (hasCloudFullAccessFlag || (myCloudRec.planCode !== 'FREE' && myCloudRec.proActive)) &&
          (isCloudLifetime || (typeof myCloudRec.expiresAt === 'number' && myCloudRec.expiresAt > now));

        const localHasProtectedFullAccess = Boolean(
          hasExplicitFullAccessFlag(localLic) ||
            hasExplicitFullAccessFlag(loadRawLicenciaRecord()) ||
            loadCortesiasVitalicias()[normSelfId]?.active
        );

        if (isCloudBlocked) {
          setAccessBlockedSync(true);
          revokeLocalProAccess({ showMessage: false, markTrialRevoked: true });
        } else {
          if (accessBlockedRef.current) setAccessBlockedSync(false);
          if (isSessionMoved) {
            if (cloudAccountSessionRef.current || localLic?.active) {
              handleRemoteSessionClosed();
            }
          } else if (isCloudRevoked) {
            revokeLocalProAccess({ showMessage: true, markTrialRevoked: true });
          } else if (cloudProValid) {
            const cloudIsCortesia = Boolean(
              myCloudRec.cortesia === true || myCloudRec.tipo === 'prueba_gratis'
            );
            const cloudIsVitalicia = Boolean(
              myCloudRec.plan === 'vitalicia' || myCloudRec.isVitalicia === true || isCloudLifetime
            );
            const resolvedPlanCode =
              myCloudRec.planCode && myCloudRec.planCode !== 'FREE'
                ? myCloudRec.planCode
                : cloudIsCortesia
                  ? 'P'
                  : 'V';
            const resolvedPlanLabel =
              myCloudRec.planLabel && myCloudRec.planLabel !== 'Versión Gratuita'
                ? myCloudRec.planLabel
                : cloudIsCortesia
                  ? 'PRO · Cortesía'
                  : 'PRO · Vitalicia';
            const needsSync =
              !localLic?.active ||
              localLic.planCode !== resolvedPlanCode ||
              localLic.expiresAt !== myCloudRec.expiresAt ||
              localLic.plan !== myCloudRec.plan ||
              localLic.tipo !== myCloudRec.tipo ||
              Boolean(localLic.cortesia) !== cloudIsCortesia ||
              Boolean(localLic.isVitalicia) !== cloudIsVitalicia ||
              (Boolean(myCloudRec.lastKey) && localLic.activatedKey !== myCloudRec.lastKey);
            if (needsSync) {
              const syncedLic = normalizeLicenciaState({
                active: true,
                plan: myCloudRec.plan ?? (cloudIsVitalicia ? 'vitalicia' : 'pro'),
                planCode: resolvedPlanCode,
                planLabel: resolvedPlanLabel,
                expiresAt: myCloudRec.expiresAt ?? null,
                activatedAt: myCloudRec.updatedAt || now,
                ...(myCloudRec.lastKey ? { activatedKey: myCloudRec.lastKey } : {}),
                ...(myCloudRec.adminAssigned || hasCloudFullAccessFlag ? { adminAssigned: true } : {}),
                ...(myCloudRec.tipo ? { tipo: myCloudRec.tipo } : {}),
                ...(cloudIsCortesia ? { cortesia: true } : {}),
                ...(cloudIsVitalicia ? { isVitalicia: true } : {}),
                isPro: true,
              });
              if (syncedLic) {
                trialRevokedRef.current = false;
                licenciaRef.current = syncedLic;
                saveTrialRevoked(false);
                setTrialRevoked(false);
                saveLicencia(syncedLic);
                setLicencia(syncedLic);
              }
            }
          } else if (!cloudProValid && localLic?.active && !localHasProtectedFullAccess) {
            revokeLocalProAccess({
              showMessage: true,
              markTrialRevoked: false,
              customMsg: 'Tu licencia PRO no está activa en la nube. Regresaste a la Versión Gratuita.',
            });
          }
        }
      }
    } catch (err) {
      console.warn('[Aluminero Pro] Error controlado al hidratar snapshot de nube:', err);
    }
  };

  const verifyAndSyncClientStatus = async () => {
    try {
      const res = await verifyDeviceStatusInCloud({
        deviceId,
        activatedKey: licenciaRef.current?.activatedKey,
      });
      if (!res || !res.ok || res.offline) return;
      clearTrialStart();

      if (res.device) {
        setCloudSelfDevice(res.device);
      }

      if (Array.isArray(res.revokedKeys)) {
        const normalizedKeys = res.revokedKeys
          .map((k) => (typeof k === 'string' ? k.trim().toUpperCase() : ''))
          .filter(Boolean);
        revokedKeysRef.current = new Set(normalizedKeys);
        setRevokedKeys(normalizedKeys);
      }

      const normSelfId = String(deviceId || '').trim().toUpperCase();
      const localHasProtectedFullAccess = Boolean(
        hasExplicitFullAccessFlag(licenciaRef.current) ||
          hasExplicitFullAccessFlag(loadRawLicenciaRecord()) ||
          loadCortesiasVitalicias()[normSelfId]?.active
      );

      if (res.blocked) {
        setAccessBlockedSync(true);
        revokeLocalProAccess({ showMessage: false, markTrialRevoked: true });
      } else {
        if (accessBlockedRef.current) setAccessBlockedSync(false);
        if (res.sessionMoved) {
          handleRemoteSessionClosed();
        } else if (res.revoked || res.keyRevoked) {
          revokeLocalProAccess({ showMessage: true, markTrialRevoked: true });
        } else if (res.device && (res.proActive || hasFullAccessFromRecord(res.device))) {
          const dev = res.device;
          const devIsCortesia = Boolean(dev.cortesia === true || dev.tipo === 'prueba_gratis');
          const devIsVitalicia = Boolean(
            dev.plan === 'vitalicia' || dev.isVitalicia === true || dev.expiresAt === null
          );
          const syncedLic = normalizeLicenciaState({
            active: true,
            plan: dev.plan ?? (devIsVitalicia ? 'vitalicia' : 'pro'),
            planCode:
              dev.planCode && dev.planCode !== 'FREE'
                ? dev.planCode
                : devIsCortesia
                  ? 'P'
                  : 'V',
            planLabel:
              dev.planLabel && dev.planLabel !== 'Versión Gratuita'
                ? dev.planLabel
                : devIsCortesia
                  ? 'PRO · Cortesía'
                  : 'PRO · Vitalicia',
            expiresAt: dev.expiresAt ?? null,
            activatedAt: dev.updatedAt || Date.now(),
            ...(dev.lastKey ? { activatedKey: dev.lastKey } : {}),
            ...(dev.adminAssigned || hasExplicitFullAccessFlag(dev) ? { adminAssigned: true } : {}),
            ...(dev.tipo ? { tipo: dev.tipo } : {}),
            ...(devIsCortesia ? { cortesia: true } : {}),
            ...(devIsVitalicia ? { isVitalicia: true } : {}),
            isPro: true,
          });
          if (syncedLic) {
            const cur = licenciaRef.current;
            const changed =
              !cur?.active ||
              cur.planCode !== syncedLic.planCode ||
              cur.expiresAt !== syncedLic.expiresAt ||
              cur.plan !== syncedLic.plan ||
              cur.tipo !== syncedLic.tipo ||
              Boolean(cur.cortesia) !== Boolean(syncedLic.cortesia) ||
              Boolean(cur.isVitalicia) !== Boolean(syncedLic.isVitalicia);
            if (changed) {
              trialRevokedRef.current = false;
              licenciaRef.current = syncedLic;
              saveTrialRevoked(false);
              setTrialRevoked(false);
              saveLicencia(syncedLic);
              setLicencia(syncedLic);
            }
          }
        } else if (res.existsInCloud === false || res.hasValidAssignment === false) {
          if (licenciaRef.current?.active && !localHasProtectedFullAccess) {
            revokeLocalProAccess({
              showMessage: true,
              markTrialRevoked: false,
              customMsg: 'Tu licencia no está registrada en la nube. Regresaste a la Versión Gratuita.',
            });
          }
        } else if (!res.proActive) {
          if (licenciaRef.current?.active && !localHasProtectedFullAccess) {
            revokeLocalProAccess({
              showMessage: true,
              markTrialRevoked: false,
              customMsg: res.expired
                ? 'Tu licencia o promoción expiró. Regresaste a la Versión Gratuita.'
                : 'Tu licencia PRO no está activa en la nube. Regresaste a la Versión Gratuita.',
            });
          }
        }
      }

      if (res.devices && res.stats) {
        applyCloudSnapshot({
          devices: res.devices,
          adminKeys: res.adminKeys || [],
          revokedKeys: res.revokedKeys,
          stats: res.stats,
          serverTime: res.serverTime || Date.now(),
          device: res.device,
        });
      }
    } catch (err) {
      console.warn('[Aluminero Pro] Error controlado en verifyAndSyncClientStatus:', err);
    }
  };

  const refreshCloudNow = async () => {
    setCloudRefreshing(true);
    try {
      await verifyAndSyncClientStatus();
      const snap = await fetchCloudDevicesState();
      applyCloudSnapshot(snap);
    } finally {
      setCloudRefreshing(false);
    }
  };

  const [levModuleLoaded, setLevModuleLoaded] = useState(false);

  const openLevantamientoLazy = useCallback(() => {
    if (levModuleLoaded && window.__alumLev && window.__alumLev.open !== openLevantamientoLazy) {
      window.__alumLev.open();
      return;
    }
    setLevModuleLoaded(true);
  }, [levModuleLoaded]);

  useEffect(() => {
    if (levModuleLoaded) return;
    window.__alumLev = { open: openLevantamientoLazy };
    return () => {
      if (window.__alumLev?.open === openLevantamientoLazy) {
        delete window.__alumLev;
      }
    };
  }, [levModuleLoaded, openLevantamientoLazy]);

  useEffect(() => {
    let active = true;
    clearLegacyAdminKeys();
    clearTrialStart();
    const label = detectDeviceLabel();

    void (async () => {
      try {
        if (!hasFreshSmartCacheSync('device_status_check')) {
          await verifyAndSyncClientStatus();
          writeSmartCache('device_status_check', { checkedAt: Date.now() });
        }
        if (!active) return;
        const snap = await syncDeviceToCloud({
          deviceId,
          cliente: String(hoja.proyecto || '').trim() || taller.nombre || '',
          tallerNombre: taller.nombre || '',
          tallerResponsable: taller.responsable || '',
          tallerWhatsapp: taller.tel || '',
          ubicacion: taller.ubicacion || '',
          deviceLabel: label,
          eventType: 'open',
          minutesDelta: 1,
          trialActive: Boolean(licenciaRef.current?.active && licenciaRef.current.planCode === 'G'),
          trialExpiresAt:
            licenciaRef.current?.active && licenciaRef.current.planCode === 'G'
              ? licenciaRef.current.expiresAt
              : null,
          licencia: licenciaRef.current,
          cotizacionesUsadas: computeFreeQuotesUsedCount({
            cotizacionesGuardadas: loadCotizacionesGuardadas(),
          }),
        });
        if (active) applyCloudSnapshot(snap);
      } catch (err) {
        console.warn('[Aluminero Pro] Error controlado en sincronización inicial:', err);
      }
    })();

    const heartbeatId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      enqueueDeviceAnalyticsHeartbeat({
        deviceId,
        cliente: String(hoja.proyecto || '').trim() || taller.nombre || '',
        tallerNombre: taller.nombre || '',
        tallerWhatsapp: taller.tel || '',
        ubicacion: taller.ubicacion || '',
        deviceLabel: label,
        minutesDelta: 1,
      });
    }, 60_000);

    const handleResumeCheck = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        void flushAnalyticsBatch();
      }
    };
    const handlePageHideFlush = () => {
      void flushAnalyticsBatch();
    };
    document.addEventListener('visibilitychange', handleResumeCheck);
    window.addEventListener('pagehide', handlePageHideFlush);

    return () => {
      active = false;
      window.clearInterval(heartbeatId);
      document.removeEventListener('visibilitychange', handleResumeCheck);
      window.removeEventListener('pagehide', handlePageHideFlush);
      void flushAnalyticsBatch();
    };
  }, [deviceId]);

  // Lectura ligera con caché local inteligente TTL 12h (sin listeners onSnapshot activos)
  useEffect(() => {
    let active = true;
    void fetchReferencePricesOnce(false)
      .then((doc) => {
        if (!active || !doc || typeof doc !== 'object') return;
        setReferencePrices(doc);
        saveReferencePricesCache(doc);
      })
      .catch((err) => {
        console.warn('[Aluminero Pro] Error controlado al cargar precios de referencia:', err);
      });
    void fetchAdminMessagesOnce(false)
      .then((items) => {
        if (!active) return;
        const safeItems = safeArray<AdminMessageItem>(items);
        setAdminMessages(safeItems);
        saveAdminMessagesCache(safeItems);
      })
      .catch((err) => {
        console.warn('[Aluminero Pro] Error controlado al cargar mensajes admin:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  // Aviso amigable global cuando Firestore reporta cuota diaria excedida (sin bucles de reintento)
  useEffect(() => {
    let lastShownAt = 0;
    const handleQuotaNotice = (ev: Event) => {
      const now = Date.now();
      if (now - lastShownAt < 15_000) return;
      lastShownAt = now;
      const detail = (ev as CustomEvent<{ message?: string }>).detail;
      showToast(detail?.message || QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
    };
    window.addEventListener(FIRESTORE_QUOTA_NOTICE_EVENT, handleQuotaNotice);
    return () => {
      window.removeEventListener(FIRESTORE_QUOTA_NOTICE_EVENT, handleQuotaNotice);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const syncSystemTheme = (ev?: MediaQueryListEvent) => {
      setSystemPrefersDark(typeof ev?.matches === 'boolean' ? ev.matches : mq.matches);
    };
    syncSystemTheme();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', syncSystemTheme);
      return () => mq.removeEventListener('change', syncSystemTheme);
    }
    mq.addListener(syncSystemTheme);
    return () => mq.removeListener(syncSystemTheme);
  }, []);

  useEffect(() => {
    if (persistMountedRef.current.theme) {
      saveTheme(themePreference);
    } else {
      persistMountedRef.current.theme = true;
    }
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    document.documentElement.setAttribute('data-color-mode', resolvedTheme);
    document.documentElement.setAttribute('data-theme-preference', themePreference);
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
    document.documentElement.style.colorScheme = resolvedTheme;
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', resolvedTheme === 'dark' ? '#090d16' : '#FFFFFF');
    }
    const metaAppleStatusBar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (metaAppleStatusBar) {
      metaAppleStatusBar.setAttribute('content', resolvedTheme === 'dark' ? 'black-translucent' : 'default');
    }
  }, [themePreference, resolvedTheme]);

  useEffect(() => {
    const allowed = isSkinUnlockedForLicense(skin, licencia, proActive);
    const effectiveSkin: AppSkin = allowed ? skin : 'basica';
    if (effectiveSkin !== skin) {
      setSkin('basica');
    }
    const effectiveVariant: AppSkinVariant = normalizeSkinVariantForSkin(effectiveSkin, skinVariant);
    if (skinVariant !== effectiveVariant) {
      setSkinVariant(effectiveVariant);
    }
    if (persistMountedRef.current.skin) {
      saveSkin(effectiveSkin);
      saveSkinVariant(effectiveSkin, effectiveVariant);
    } else {
      persistMountedRef.current.skin = true;
    }
    document.documentElement.setAttribute('data-skin', effectiveSkin);
    document.documentElement.setAttribute('data-skin-variant', effectiveVariant);
  }, [skin, skinVariant, licencia, proActive]);

  const tallerOnboardingComplete = useMemo(
    () => isTallerOnboardingComplete(taller),
    [taller]
  );

  useEffect(() => {
    if (!standaloneQuoteId) {
      setStandaloneQuoteLoading(false);
      return;
    }
    let cancelled = false;
    setStandaloneQuoteLoading(true);
    void ensureFirestoreReadAuth()
      .catch(() => false)
      .then(() => fetchPresupuestoInteractivoCloud(standaloneQuoteId))
      .then(async (cloudDoc) => {
        if (cancelled) return;
        const targetDoc = cloudDoc || loadLocalPresupuestosInteractivos()[standaloneQuoteId] || null;
        if (cloudDoc) {
          saveLocalPresupuestoInteractivo(cloudDoc);
          setStandaloneQuoteDoc(cloudDoc);
        }
        if (cloudDoc) {
          const exactDocId = cloudDoc.id || standaloneQuoteId;
          const viewRes = await recordPresupuestoInteractivoViewCloud(exactDocId, cloudDoc);
          if (!cancelled && viewRes?.tracked) {
            setStandaloneQuoteDoc((prev) => {
              const baseDoc = prev && prev.id === exactDocId ? prev : cloudDoc;
              const withViews: PresupuestoInteractivoDoc = {
                ...baseDoc,
                id: exactDocId,
                vistas: viewRes.vistas,
                primeraVista: viewRes.primeraVista,
                ultimaVista: viewRes.ultimaVista,
              };
              saveLocalPresupuestoInteractivo(withViews);
              return withViews;
            });
            syncCotizacionInteractiveMetadata([
              {
                presupuestoInteractivoId: exactDocId,
                folio: cloudDoc.folio,
                vistas: viewRes.vistas,
                primeraVista: viewRes.primeraVista,
                ultimaVista: viewRes.ultimaVista,
              },
            ]);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
            }
          }
        } else if (targetDoc) {
          setStandaloneQuoteDoc(targetDoc);
          const exactDocId = targetDoc.id || standaloneQuoteId;
          // Even if opened from local/fallback cache, attempt view increment in Firestore if doc exists
          const viewRes = await recordPresupuestoInteractivoViewCloud(exactDocId, targetDoc);
          if (!cancelled && viewRes?.tracked) {
            setStandaloneQuoteDoc((prev) => {
              const baseDoc = prev && prev.id === targetDoc.id ? prev : targetDoc;
              const withViews: PresupuestoInteractivoDoc = {
                ...baseDoc,
                vistas: viewRes.vistas,
                primeraVista: viewRes.primeraVista,
                ultimaVista: viewRes.ultimaVista,
              };
              saveLocalPresupuestoInteractivo(withViews);
              return withViews;
            });
          }
        }
      })
      .finally(() => {
        if (!cancelled) setStandaloneQuoteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [standaloneQuoteId]);

  useEffect(() => {
    if (!firebaseUser?.uid) {
      setCloudEstadoCheckDone(true);
      setCloudProfileEstado('');
      return;
    }
    let cancelled = false;
    setCloudEstadoCheckDone(false);

    void Promise.all([fetchTallerProfileFromCloud(), fetchCurrentUserCloudEstado()])
      .then(([rawRemote, cloudEstadoRes]) => {
        if (cancelled) return;
        const remote = rawRemote ? sanitizeTallerPartial(rawRemote) : {};
        const normalizedCloudEstado =
          normalizeEstadoMexico(cloudEstadoRes?.estado) ||
          normalizeEstadoMexico(remote.estado) ||
          '';
        setCloudProfileEstado(normalizedCloudEstado);
        setCloudEstadoCheckDone(true);

        setTaller((prev) => {
          const nextBanco = prev.banco || remote.banco || '';
          const nextTitular = prev.titularCuenta || remote.titularCuenta || '';
          const nextClabe = prev.clabeTarjeta || remote.clabeTarjeta || '';
          const prevValidEstado = normalizeEstadoMexico(prev.estado);
          const nextEstado = prevValidEstado || normalizedCloudEstado || '';
          const nextMunicipio = prev.municipio || remote.municipio || '';
          const nextUbicacion =
            prev.ubicacion ||
            formatEstadoMunicipio(nextEstado, nextMunicipio, remote.ubicacion) ||
            '';
          const nextTarifasBase =
            remote.tarifasBase && Object.keys(remote.tarifasBase).length > 0
              ? { ...remote.tarifasBase, ...(prev.tarifasBase || {}) }
              : prev.tarifasBase;
          const nextRellenoPreciosM2 =
            remote.rellenoPreciosM2 && Object.keys(remote.rellenoPreciosM2).length > 0
              ? { ...remote.rellenoPreciosM2, ...(prev.rellenoPreciosM2 || {}) }
              : prev.rellenoPreciosM2;
          const nextAjustesColorPerfilPct =
            remote.ajustesColorPerfilPct && Object.keys(remote.ajustesColorPerfilPct).length > 0
              ? { ...remote.ajustesColorPerfilPct, ...(prev.ajustesColorPerfilPct || {}) }
              : prev.ajustesColorPerfilPct;
          const nextPreciosPorAcabado =
            remote.preciosPorAcabado && Object.keys(remote.preciosPorAcabado).length > 0
              ? { ...remote.preciosPorAcabado, ...(prev.preciosPorAcabado || {}) }
              : prev.preciosPorAcabado;
          const nextHerrajesPrecios =
            remote.herrajesPrecios && Object.keys(remote.herrajesPrecios).length > 0
              ? { ...remote.herrajesPrecios, ...(prev.herrajesPrecios || {}) }
              : prev.herrajesPrecios;
          const nextDescDistribuidorPct =
            prev.descDistribuidorPct === DEFAULT_TALLER.descDistribuidorPct &&
            typeof remote.descDistribuidorPct === 'number'
              ? remote.descDistribuidorPct
              : prev.descDistribuidorPct;
          const nextPrecioListaTramo =
            prev.precioListaTramo === DEFAULT_TALLER.precioListaTramo &&
            typeof remote.precioListaTramo === 'number'
              ? remote.precioListaTramo
              : prev.precioListaTramo;
          const nextUtilidadManoObraPct =
            (prev.utilidadManoObraPct ?? DEFAULT_TALLER.utilidadManoObraPct) ===
              DEFAULT_TALLER.utilidadManoObraPct &&
            typeof remote.utilidadManoObraPct === 'number'
              ? remote.utilidadManoObraPct
              : prev.utilidadManoObraPct;

          const tariffsChanged =
            nextTarifasBase !== prev.tarifasBase ||
            nextRellenoPreciosM2 !== prev.rellenoPreciosM2 ||
            nextAjustesColorPerfilPct !== prev.ajustesColorPerfilPct ||
            nextPreciosPorAcabado !== prev.preciosPorAcabado ||
            nextHerrajesPrecios !== prev.herrajesPrecios ||
            nextDescDistribuidorPct !== prev.descDistribuidorPct ||
            nextPrecioListaTramo !== prev.precioListaTramo ||
            nextUtilidadManoObraPct !== prev.utilidadManoObraPct;

          if (
            !tariffsChanged &&
            nextBanco === (prev.banco || '') &&
            nextTitular === (prev.titularCuenta || '') &&
            nextClabe === (prev.clabeTarjeta || '') &&
            nextEstado === (prev.estado || '') &&
            nextMunicipio === (prev.municipio || '') &&
            nextUbicacion === (prev.ubicacion || '')
          ) {
            return prev;
          }
          return {
            ...prev,
            banco: nextBanco,
            titularCuenta: nextTitular,
            clabeTarjeta: nextClabe,
            estado: nextEstado,
            municipio: nextMunicipio,
            ubicacion: nextUbicacion,
            descDistribuidorPct: nextDescDistribuidorPct,
            precioListaTramo: nextPrecioListaTramo,
            utilidadManoObraPct: nextUtilidadManoObraPct,
            tarifasBase: nextTarifasBase,
            rellenoPreciosM2: nextRellenoPreciosM2,
            ajustesColorPerfilPct: nextAjustesColorPerfilPct,
            preciosPorAcabado: nextPreciosPorAcabado,
            herrajesPrecios: nextHerrajesPrecios,
          };
        });
        if (remote.tarifasBase && Object.keys(remote.tarifasBase).length > 0 && !editingPartidaId) {
          setPrecioInput((currPrice) => {
            const currentLineDefault = LINEAS_CONFIG[params.linea]?.tarifaBaseDefault;
            const localOverride = taller.tarifasBase?.[params.linea];
            if (localOverride !== undefined) return localOverride;
            const remoteRate = remote.tarifasBase?.[params.linea];
            if (typeof remoteRate === 'number' && remoteRate > 0 && currPrice === currentLineDefault) {
              return remoteRate;
            }
            return currPrice;
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setCloudEstadoCheckDone(true);
        }
        console.warn('[Aluminero Pro] Error controlado al hidratar taller desde Firestore:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser?.uid]);

  useEffect(() => {
    if (persistMountedRef.current.taller) {
      saveTaller(taller);
    } else {
      persistMountedRef.current.taller = true;
    }
    const hasCustomTarifas =
      Object.keys(taller.tarifasBase || {}).length > 0 ||
      Object.keys(taller.rellenoPreciosM2 || {}).length > 0 ||
      Object.keys(taller.ajustesColorPerfilPct || {}).length > 0 ||
      taller.descDistribuidorPct !== DEFAULT_TALLER.descDistribuidorPct ||
      taller.precioListaTramo !== DEFAULT_TALLER.precioListaTramo ||
      (taller.utilidadManoObraPct ?? DEFAULT_TALLER.utilidadManoObraPct) !==
        DEFAULT_TALLER.utilidadManoObraPct;
    if (
      isTallerOnboardingComplete(taller) ||
      taller.banco ||
      taller.titularCuenta ||
      taller.clabeTarjeta ||
      hasCustomTarifas
    ) {
      void syncTallerProfileToCloud({
        deviceId,
        nombre: taller.nombre,
        responsable: taller.responsable || '',
        tel: taller.tel || '',
        estado: taller.estado || '',
        municipio: taller.municipio || '',
        ubicacion: taller.ubicacion || '',
        banco: taller.banco || '',
        titularCuenta: taller.titularCuenta || '',
        clabeTarjeta: taller.clabeTarjeta || '',
        clienteDefault: taller.clienteDefault || '',
        descDistribuidorPct: taller.descDistribuidorPct,
        precioListaTramo: taller.precioListaTramo,
        utilidadManoObraPct: taller.utilidadManoObraPct ?? DEFAULT_TALLER.utilidadManoObraPct,
        tarifasBase: taller.tarifasBase as Record<string, number>,
        rellenoPreciosM2: taller.rellenoPreciosM2,
        ajustesColorPerfilPct: taller.ajustesColorPerfilPct as Record<string, number>,
        preciosPorAcabado: taller.preciosPorAcabado as Record<string, number>,
        herrajesPrecios: taller.herrajesPrecios,
        termsAcceptedAt: taller.termsAcceptedAt ?? null,
        preferredTheme: resolvedTheme,
        preferredSkin: skin,
        preferredSkinVariant: normalizeSkinVariantForSkin(skin, skinVariant),
      });
    }
  }, [taller, deviceId, resolvedTheme, skin, skinVariant]);

  useEffect(() => {
    if (!hojaMountedRef.current) {
      hojaMountedRef.current = true;
      return;
    }
    saveHoja(hoja);
    const offlineNow = !isOnline || (typeof navigator !== 'undefined' && !navigator.onLine);
    const partidasList = Array.isArray(hoja?.partidas) ? hoja.partidas : [];
    if (offlineNow && partidasList.length > 0) {
      const totalAprox = partidasList.reduce((acc, p) => acc + (Number(p?.totalLinea) || 0), 0);
      enqueueOfflineCotizacion({
        key: 'hoja:draft',
        action: 'save_hoja_draft',
        cliente: hoja.proyecto || 'Hoja de Cotización',
        total: totalAprox,
      });
    }
  }, [hoja, isOnline]);

  useEffect(() => {
    if (!persistMountedRef.current.contratoCliente) {
      persistMountedRef.current.contratoCliente = true;
      return;
    }
    saveContratoCliente(contratoCliente);
  }, [contratoCliente]);

  useEffect(() => {
    if (!persistMountedRef.current.inventario) {
      persistMountedRef.current.inventario = true;
      return;
    }
    saveInventario(inventario);
  }, [inventario]);

  useEffect(() => {
    if (!persistMountedRef.current.inventarioHerrajes) {
      persistMountedRef.current.inventarioHerrajes = true;
      return;
    }
    saveInventarioHerrajes(inventarioHerrajes);
  }, [inventarioHerrajes]);

  useEffect(() => {
    if (!persistMountedRef.current.sobrantes) {
      persistMountedRef.current.sobrantes = true;
      return;
    }
    saveSobrantes(sobrantes);
  }, [sobrantes]);

  useEffect(() => {
    if (!persistMountedRef.current.sobrantesVidrio) {
      persistMountedRef.current.sobrantesVidrio = true;
      return;
    }
    saveSobrantesVidrio(sobrantesVidrio);
  }, [sobrantesVidrio]);

  useEffect(() => {
    if (!persistMountedRef.current.hojasVidrio) {
      persistMountedRef.current.hojasVidrio = true;
      return;
    }
    saveHojasVidrio(hojasVidrio);
  }, [hojasVidrio]);

  useEffect(() => {
    if (!persistMountedRef.current.obrasAprobadas) {
      persistMountedRef.current.obrasAprobadas = true;
      return;
    }
    saveObrasAprobadas(obrasAprobadas);
  }, [obrasAprobadas]);

  useEffect(() => {
    if (!persistMountedRef.current.notas) {
      persistMountedRef.current.notas = true;
      return;
    }
    saveNotas(notas);
  }, [notas]);

  useEffect(() => {
    if (!persistMountedRef.current.historial) {
      persistMountedRef.current.historial = true;
      return;
    }
    saveHistorial(historial);
  }, [historial]);

  useEffect(() => {
    if (!persistMountedRef.current.formulas) {
      persistMountedRef.current.formulas = true;
      return;
    }
    saveFormulas(formulas);
  }, [formulas]);

  useEffect(() => {
    if (!persistMountedRef.current.perfilFotos) {
      persistMountedRef.current.perfilFotos = true;
      return;
    }
    savePerfilFotos(perfilFotos);
  }, [perfilFotos]);

  useEffect(() => {
    if (!persistMountedRef.current.adminKeys) {
      persistMountedRef.current.adminKeys = true;
      return;
    }
    saveAdminKeys(adminKeys);
  }, [adminKeys]);

  useEffect(() => {
    if (!persistMountedRef.current.trabajosAntesDespues) {
      persistMountedRef.current.trabajosAntesDespues = true;
      return;
    }
    saveTrabajosAntesDespues(trabajosAntesDespues);
  }, [trabajosAntesDespues]);

  useEffect(() => {
    if (!persistMountedRef.current.cloudAccountSession) {
      persistMountedRef.current.cloudAccountSession = true;
      return;
    }
    saveCloudAccountSession(cloudAccountSession);
  }, [cloudAccountSession]);

  useEffect(() => {
    if (!persistMountedRef.current.cotizacionReminders) {
      persistMountedRef.current.cotizacionReminders = true;
      return;
    }
    saveCotizacionReminders(cotizacionReminders);
    void syncRemindersToServer(deviceId, cotizacionReminders);
  }, [cotizacionReminders, deviceId]);

  const cotizacionRemindersRef = useRef<CotizacionReminder[]>(cotizacionReminders);
  cotizacionRemindersRef.current = cotizacionReminders;

  useEffect(() => {
    let active = true;
    const checkDueReminders = async () => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;
      const now = Date.now();
      const due = getDueCotizacionReminders(cotizacionRemindersRef.current, now);
      if (due.length === 0) return;

      const notifiedIds = new Set<string>();
      for (const rem of due.slice(0, 3)) {
        const res = await dispatchQuoteReminderNotification(rem);
        if (res.ok) {
          notifiedIds.add(rem.id);
        }
      }
      if (active && notifiedIds.size > 0) {
        const ts = Date.now();
        setCotizacionReminders((prev) =>
          prev.map((item) => (notifiedIds.has(item.id) ? markReminderNotified(item, ts) : item))
        );
      }
    };

    void checkDueReminders();
    const intervalId = window.setInterval(() => {
      void checkDueReminders();
    }, 30_000);

    const refreshPermAndCheck = () => {
      setPushPermission(getNotificationCapability().permission);
      if (document.visibilityState === 'visible') {
        void checkDueReminders();
      }
    };
    window.addEventListener('focus', refreshPermAndCheck);
    document.addEventListener('visibilitychange', refreshPermAndCheck);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshPermAndCheck);
      document.removeEventListener('visibilitychange', refreshPermAndCheck);
    };
  }, []);

  // Verificación periódica de candado de 1 dispositivo cuando existe cuenta vinculada
  useEffect(() => {
    if (!cloudAccountSession) return;
    let active = true;

    const verifySession = async () => {
      const cur = cloudAccountSessionRef.current;
      if (!cur) return;
      const res = await checkCloudAccountSession({
        email: cur.email,
        sessionToken: cur.sessionToken,
        deviceId,
      });
      if (!active) return;
      if (res.sessionExpired) {
        handleRemoteSessionClosed();
      }
    };

    void verifySession();
    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void verifySession();
    }, 45_000);

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void verifySession();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [cloudAccountSession?.sessionToken, deviceId]);

  // Respaldo automático en la nube (exclusivo 90 días y 1 año) al modificar cotizaciones o inventario
  useEffect(() => {
    if (!cloudAccountSession || !isCloudBackupEligible) return;
    if (skipNextAutoBackupRef.current) {
      skipNextAutoBackupRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      const curSession = cloudAccountSessionRef.current;
      if (!curSession) return;
      if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        if (hoja.partidas.length > 0) {
          enqueueOfflineCotizacion({
            key: 'hoja:draft',
            action: 'save_hoja_draft',
            cliente: hoja.proyecto || 'Hoja de Cotización',
          });
        }
        return;
      }
      void uploadCloudAccountBackup({
        email: curSession.email,
        sessionToken: curSession.sessionToken,
        deviceId,
        licencia: licenciaRef.current,
        backup: buildCurrentCloudBackup(),
      }).then((res) => {
        if (res.sessionExpired) {
          handleRemoteSessionClosed();
          return;
        }
        if (res.ok && res.updatedAt) {
          setCloudAccountSession((prev) =>
            prev && prev.sessionToken === curSession.sessionToken
              ? { ...prev, lastBackedUpAt: res.updatedAt ?? Date.now() }
              : prev
          );
        } else if (res.offline && hoja.partidas.length > 0) {
          enqueueOfflineCotizacion({
            key: 'hoja:draft',
            action: 'save_hoja_draft',
            cliente: hoja.proyecto || 'Hoja de Cotización',
          });
        }
      });
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [
    cloudAccountSession?.sessionToken,
    isCloudBackupEligible,
    deviceId,
    licencia,
    hoja,
    historial,
    contratoCliente,
    inventario,
    inventarioHerrajes,
    sobrantes,
    hojasVidrio,
    obrasAprobadas,
    notas,
    formulas,
    homeMenuLayout,
  ]);

  const [cloudDiscountRules, setCloudDiscountRules] = useState<DiscountRuleRecord[]>([]);

  useEffect(() => {
    let active = true;
    const loadRules = async (forceRefresh = false) => {
      const rules = await fetchActiveDiscountRules(forceRefresh);
      if (!active) return;
      setActiveCloudDiscountRules(rules);
      setCloudDiscountRules(rules);
    };
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user && !hasFreshSmartCacheSync('reglas_descuento_lineas')) {
        void loadRules(false);
      }
    });
    const onRulesUpdated = () => {
      void loadRules(false);
    };
    window.addEventListener(DISCOUNT_RULES_UPDATED_EVENT, onRulesUpdated);
    void loadRules(false);
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener(DISCOUNT_RULES_UPDATED_EVENT, onRulesUpdated);
    };
  }, []);

  const despiece = useMemo(() => {
    try {
      return calcularDespiece({
        ...params,
        ajusteDescuentos: taller?.ajusteDescuentos,
        reglasDescuento: cloudDiscountRules,
      });
    } catch {
      return calcularDespiece(createInitialParams('3'));
    }
  }, [params, taller?.ajusteDescuentos, cloudDiscountRules]);
  const cot = useMemo(() => {
    try {
      return calcularCotizacion({
        linea: params.linea,
        anchoCm: params.anchoCm,
        altoCm: params.altoCm,
        color: params.color,
        vidrio: params.vidrio,
        relleno: params.relleno,
        rellenoPrecioM2: getRellenoPrecioM2(
          params.relleno,
          taller?.rellenoPreciosM2,
          params.vidrio
        ),
        rellenoPreciosM2: taller?.rellenoPreciosM2,
        ajustesColorPerfilPct: taller?.ajustesColorPerfilPct,
        modoPrecio,
        precioInput,
        cantidad: params.cantidad,
        cobrarMinM2,
        incluirIva,
        extraPct,
        descDistribuidorPct: taller?.descDistribuidorPct ?? DEFAULT_TALLER.descDistribuidorPct,
        precioListaTramo: taller?.precioListaTramo ?? DEFAULT_TALLER.precioListaTramo,
        utilidadManoObraPct: taller?.utilidadManoObraPct,
        apertura: params.apertura,
        despiece,
        herrajesAdicionales: params.herrajesAdicionales,
        inventarioPreciosUnitarios: taller?.inventarioPreciosUnitarios,
        herrajesPrecios: taller?.herrajesPrecios,
      });
    } catch {
      const fallbackParams = createInitialParams('3');
      return calcularCotizacion({
        linea: fallbackParams.linea,
        anchoCm: fallbackParams.anchoCm,
        altoCm: fallbackParams.altoCm,
        color: fallbackParams.color,
        vidrio: fallbackParams.vidrio,
        relleno: fallbackParams.relleno,
        modoPrecio: 'm2',
        precioInput: LINEAS_CONFIG['3'].tarifaBaseDefault,
        cantidad: 1,
        cobrarMinM2: false,
        incluirIva: false,
        extraPct: 0,
        descDistribuidorPct: DEFAULT_TALLER.descDistribuidorPct,
        precioListaTramo: DEFAULT_TALLER.precioListaTramo,
        apertura: fallbackParams.apertura,
        despiece,
      });
    }
  }, [
    params,
    modoPrecio,
    precioInput,
    cobrarMinM2,
    incluirIva,
    extraPct,
    taller?.descDistribuidorPct,
    taller?.precioListaTramo,
    taller?.utilidadManoObraPct,
    taller?.rellenoPreciosM2,
    taller?.ajustesColorPerfilPct,
    taller?.inventarioPreciosUnitarios,
    taller?.herrajesPrecios,
    despiece,
  ]);

  const canActivateWelcome3Days =
    !proActive && !hasFullAccess && !promoColegaUsage.promo_colega_usada;

  const handleTrackTrialModalOpened = useCallback(() => {
    trackFunnelEvent('trial_modal_opened', funnelPlanType);
  }, [funnelPlanType]);

  const handleTrackProWhatsappClicked = useCallback(() => {
    trackFunnelEvent('pro_whatsapp_clicked', funnelPlanType);
  }, [funnelPlanType]);

  useEffect(() => {
    if (displayedView === 'trabajo' && cot.totalFinal > 0 && !firstQuoteCalculatedTrackedRef.current) {
      firstQuoteCalculatedTrackedRef.current = true;
      trackFunnelEvent('first_quote_calculated', funnelPlanType);
    }
  }, [displayedView, cot.totalFinal, funnelPlanType]);

  useEffect(() => {
    if (freeQuoteLimitModalOpen) {
      trackFunnelEvent('trial_modal_opened', funnelPlanType);
    }
  }, [freeQuoteLimitModalOpen, funnelPlanType]);

  useEffect(() => {
    if (saveQuoteTrialOfferOpen) {
      trackFunnelEvent('trial_modal_opened', funnelPlanType);
    }
  }, [saveQuoteTrialOfferOpen, funnelPlanType]);

  // Respaldo automático en segundo plano para recuperación al cambiar de celular (solo con sesión iniciada)
  useEffect(() => {
    if (!firebaseUser?.uid) return;
    scheduleWorkshopBackgroundSync({
      deviceId,
      licencia: licenciaRef.current,
      taller,
      hoja,
      historial,
      inventario,
      inventarioHerrajes,
      hojasVidrio,
      obrasAprobadas,
      sobrantes,
      sobrantesVidrio,
      formulas,
      notas,
    });
  }, [
    firebaseUser?.uid,
    deviceId,
    taller,
    hoja,
    historial,
    inventario,
    inventarioHerrajes,
    hojasVidrio,
    obrasAprobadas,
    sobrantes,
    sobrantesVidrio,
    formulas,
    notas,
    cotizacionesCount,
  ]);

  useEffect(() => {
    if (!firebaseUser?.uid || typeof window === 'undefined') return;
    const onWorkshopDataChanged = () => {
      scheduleWorkshopBackgroundSync({
        deviceId,
        licencia: licenciaRef.current,
        taller,
        hoja,
        historial,
        inventario,
        inventarioHerrajes,
        hojasVidrio,
        obrasAprobadas,
        sobrantes,
        sobrantesVidrio,
        formulas,
        notas,
      });
    };
    window.addEventListener(FINANZAS_UPDATED_EVENT, onWorkshopDataChanged);
    window.addEventListener('aluminero:cotizaciones-updated', onWorkshopDataChanged);
    return () => {
      window.removeEventListener(FINANZAS_UPDATED_EVENT, onWorkshopDataChanged);
      window.removeEventListener('aluminero:cotizaciones-updated', onWorkshopDataChanged);
    };
  }, [
    firebaseUser?.uid,
    deviceId,
    taller,
    hoja,
    historial,
    inventario,
    inventarioHerrajes,
    hojasVidrio,
    obrasAprobadas,
    sobrantes,
    sobrantesVidrio,
    formulas,
    notas,
  ]);

  const handleWorkshopStateRestored = useCallback((restored: WorkshopSyncLocalState) => {
    setTaller(restored.taller);
    setHoja(restored.hoja);
    setHistorial(restored.historial);
    setInventario(restored.inventario);
    setInventarioHerrajes(restored.inventarioHerrajes);
    setHojasVidrio(restored.hojasVidrio);
    setObrasAprobadas(restored.obrasAprobadas);
    setSobrantes(restored.sobrantes);
    setSobrantesVidrio(restored.sobrantesVidrio);
    setFormulas(restored.formulas);
    setNotas(restored.notas);
    setCotizacionesCount(restored.cotizacionesGuardadas.length);
  }, []);

  const applyFrameState = useCallback(
    (
      next: NavFrame,
      prev?: NavFrame | null,
      dir: 'none' | 'back' | 'forward' = 'none',
      skipScroll = false
    ) => {
      currentViewRef.current = next.view;
      if (prev && prev.view !== next.view) {
        setNavTransitionDir(dir);
      }
      setCurrentView(next.view);
      setWorkTab(next.workTab);
      setInvTab(next.invTab);
      setCatalogoTab(next.catalogoTab);
      setModStep(next.modStep);
      setModPaso5Tab(next.modPaso5Tab);
      setModMosqOpen(next.modMosqOpen);
      setGlobalModals(next.globalModals);
      setPerfilModalId(next.perfilModalId);

      if (next.subModal === null && (!prev || prev.subModal !== null)) {
        closeSubModalRef.current?.();
      }

      if (!skipScroll && prev && prev.view === next.view && prev.modStep !== next.modStep) {
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0, behavior: 'instant' });
        }
      }
    },
    []
  );

  const getHistoryViewName = (frame: NavFrame): string => {
    if (
      frame.depth <= 0 &&
      frame.view === 'menu' &&
      frame.globalModals.length === 0 &&
      !frame.subModal
    ) {
      return 'root';
    }
    if (frame.subModal) return `${frame.view}:${frame.subModal}`;
    if (frame.globalModals.length > 0) {
      return `${frame.view}:modal:${frame.globalModals[frame.globalModals.length - 1]}`;
    }
    return frame.view;
  };

  const pushNavFrame = useCallback(
    (patch: Partial<NavFrame>) => {
      const cur =
        navFramesRef.current[navFramesRef.current.length - 1] || initialFrameRef.current;
      const next: NavFrame = {
        ...cur,
        ...patch,
        depth: cur.depth + 1,
      };
      navFramesRef.current = [...navFramesRef.current, next];
      applyFrameState(next, cur, 'forward');
      if (typeof window !== 'undefined' && window.history?.pushState) {
        try {
          window.history.pushState(
            {
              internalStep: true,
              view: getHistoryViewName(next),
              app: 'aluminero-pro',
              depth: next.depth,
              subModal: next.subModal,
              modal: next.globalModals[next.globalModals.length - 1] || null,
            },
            ''
          );
        } catch {
          // Ignorar si history.pushState está restringido en el navegador
        }
      }
    },
    [applyFrameState]
  );

  const replaceNavFrame = useCallback(
    (patch: Partial<NavFrame>) => {
      const frames = navFramesRef.current;
      const cur = frames[frames.length - 1] || initialFrameRef.current;
      const next: NavFrame = {
        ...cur,
        ...patch,
        depth: cur.depth,
      };
      const updated = [...frames];
      updated[updated.length - 1] = next;
      navFramesRef.current = updated;
      applyFrameState(next, cur);
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        try {
          window.history.replaceState(
            {
              internalStep: next.depth > 0,
              view: getHistoryViewName(next),
              app: 'aluminero-pro',
              depth: next.depth,
              subModal: next.subModal,
              modal: next.globalModals[next.globalModals.length - 1] || null,
            },
            ''
          );
        } catch {
          // Ignorar
        }
      }
    },
    [applyFrameState]
  );

  const requestBack = useCallback(() => {
    // 1. Primero consumir cualquier capa/modal local registrada (Visor PDF, Hoja PDF, Vista previa de Contrato, etc.)
    if (consumeTopHistoryOverlay()) {
      return;
    }
    if (navFramesRef.current.length <= 1) {
      return;
    }
    const prev = navFramesRef.current[navFramesRef.current.length - 1];
    const nextFrames = navFramesRef.current.slice(0, -1);
    const next = nextFrames[nextFrames.length - 1] || initialFrameRef.current;
    navFramesRef.current = nextFrames;
    applyFrameState(next, prev, 'back');

    if (
      typeof window !== 'undefined' &&
      window.history?.back &&
      window.history.state?.internalStep === true
    ) {
      try {
        pendingInternalBackSyncRef.current += 1;
        window.history.back();
      } catch {
        pendingInternalBackSyncRef.current = Math.max(0, pendingInternalBackSyncRef.current - 1);
      }
    }
  }, [applyFrameState]);

  const navigateTo = useCallback(
    (view: ScreenId, extraPatch?: Partial<NavFrame>) => {
      const cur =
        navFramesRef.current[navFramesRef.current.length - 1] || initialFrameRef.current;
      if (cur.view === view && cur.globalModals.length === 0 && cur.subModal === null && !extraPatch) {
        return;
      }
      if (view === 'menu' && !extraPatch) {
        if (
          cur.depth === 0 &&
          cur.view === 'menu' &&
          cur.globalModals.length === 0 &&
          cur.subModal === null
        ) {
          return;
        }
        navFramesRef.current = [BASE_FRAME];
        applyFrameState(BASE_FRAME, cur, 'back');
        if (typeof window !== 'undefined' && window.history?.replaceState) {
          try {
            window.history.replaceState(
              {
                internalStep: false,
                view: 'root',
                app: 'aluminero-pro',
                depth: 0,
              },
              ''
            );
          } catch {
            // Ignorar
          }
        }
        return;
      }
      pushNavFrame({
        view,
        workTab: extraPatch?.workTab ?? (view === 'trabajo' ? 'descuentos' : cur.workTab),
        invTab: extraPatch?.invTab ?? (view === 'inventario' ? 'existencias' : cur.invTab),
        catalogoTab: extraPatch?.catalogoTab ?? (view === 'catalogo' ? 'perfiles' : cur.catalogoTab),
        modStep: extraPatch?.modStep ?? (view === 'modulacion' ? 1 : cur.modStep),
        modPaso5Tab: extraPatch?.modPaso5Tab ?? (view === 'modulacion' ? 'cortes' : cur.modPaso5Tab),
        modMosqOpen: extraPatch?.modMosqOpen ?? false,
        globalModals: [],
        perfilModalId: null,
        subModal: null,
        ...extraPatch,
      });
    },
    [applyFrameState, pushNavFrame]
  );

  const goHome = useCallback(() => {
    const cur =
      navFramesRef.current[navFramesRef.current.length - 1] || initialFrameRef.current;
    navFramesRef.current = [BASE_FRAME];
    applyFrameState(BASE_FRAME, cur, 'back');
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      try {
        window.history.replaceState(
          {
            internalStep: false,
            view: 'root',
            app: 'aluminero-pro',
            depth: 0,
          },
          ''
        );
      } catch {
        // Ignorar
      }
    }
  }, [applyFrameState]);

  const handleToggleHomeReorderFromDrawer = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        if (homeMenuTier !== 'pro_annual') return;
        setHomeReorderMode(true);
        goHome();
      } else {
        setHomeReorderMode(false);
        showToastRef.current('Apartados bloqueados');
      }
    },
    [homeMenuTier, goHome]
  );

  const handleSaveAndLockHomeMenuLayout = useCallback(
    (nextLayout: HomeMenuLayout) => {
      const saved = saveHomeMenuLayout(nextLayout);
      setHomeMenuLayout(saved);
      setHomeReorderMode(false);
      showToastRef.current('Orden guardado y apartados bloqueados', true);

      // Persistir también el orden personalizado en Firestore
      void saveHomeMenuLayoutToCloud(deviceId, saved);

      const curSession = cloudAccountSessionRef.current;
      if (
        curSession &&
        isCloudBackupEligible &&
        isOnline &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        skipNextAutoBackupRef.current = true;
        void uploadCloudAccountBackup({
          email: curSession.email,
          sessionToken: curSession.sessionToken,
          deviceId,
          licencia: licenciaRef.current,
          backup: {
            ...buildCurrentCloudBackup(),
            homeMenuLayout: saved,
            updatedAt: Date.now(),
          },
        }).then((res) => {
          if (res.sessionExpired) {
            handleRemoteSessionClosed();
            return;
          }
          if (res.ok && res.updatedAt) {
            setCloudAccountSession((prev) =>
              prev && prev.sessionToken === curSession.sessionToken
                ? { ...prev, lastBackedUpAt: res.updatedAt ?? Date.now() }
                : prev
            );
          }
        });
      }
    },
    [isCloudBackupEligible, isOnline, deviceId, buildCurrentCloudBackup]
  );

  const openGlobalModal = useCallback(
    (modalId: GlobalModalId) => {
      const cur = navFramesRef.current[navFramesRef.current.length - 1] || BASE_FRAME;
      if (cur.globalModals[cur.globalModals.length - 1] === modalId) return;
      const nextModals = [...cur.globalModals.filter((m) => m !== modalId), modalId];
      pushNavFrame({ globalModals: nextModals });
    },
    [pushNavFrame]
  );

  // Seguro de respaldo privado por URL: ?Admin=OlmosHer1983 (sensible a mayúsculas/minúsculas)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!parseAdminUrlShortcut(window.location.search)) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('Admin');
      const cleanedPath = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(window.history.state, '', cleanedPath || '/');
    } catch {
      // ignorar si el navegador restringe history.replaceState
    }
    openGlobalModal('adminAuth');
  }, [openGlobalModal]);

  const openModalFromDrawer = useCallback(
    (modalId: GlobalModalId) => {
      const cur = navFramesRef.current[navFramesRef.current.length - 1] || BASE_FRAME;
      const withoutDrawer = cur.globalModals.filter((m) => m !== 'drawer' && m !== modalId);
      const nextModals = [...withoutDrawer, modalId];
      if (cur.globalModals.includes('drawer') && cur.depth > 0) {
        replaceNavFrame({ globalModals: nextModals });
      } else {
        pushNavFrame({ globalModals: nextModals });
      }
    },
    [pushNavFrame, replaceNavFrame]
  );

  const openScreenFromDrawer = useCallback(
    (view: ScreenId) => {
      const cur = navFramesRef.current[navFramesRef.current.length - 1] || BASE_FRAME;
      if (cur.globalModals.includes('drawer') && cur.depth > 0) {
        replaceNavFrame({
          view,
          globalModals: [],
          perfilModalId: null,
          subModal: null,
        });
      } else {
        navigateTo(view);
      }
    },
    [navigateTo, replaceNavFrame]
  );

  const replaceGlobalModal = useCallback(
    (fromModal: GlobalModalId, toModal: GlobalModalId) => {
      const cur = navFramesRef.current[navFramesRef.current.length - 1] || BASE_FRAME;
      const nextModals = [...cur.globalModals.filter((m) => m !== fromModal && m !== toModal), toModal];
      if (cur.globalModals.includes(fromModal) && cur.depth > 0) {
        replaceNavFrame({ globalModals: nextModals });
      } else {
        pushNavFrame({ globalModals: nextModals });
      }
    },
    [pushNavFrame, replaceNavFrame]
  );

  const openPerfilModal = useCallback(
    (id: PerfilCatalogoId) => {
      const cur = navFramesRef.current[navFramesRef.current.length - 1] || BASE_FRAME;
      const nextModals = [...cur.globalModals.filter((m) => m !== 'perfil'), 'perfil'] as GlobalModalId[];
      pushNavFrame({ globalModals: nextModals, perfilModalId: id });
    },
    [pushNavFrame]
  );

  const replaceSubModalWithPerfil = useCallback(
    (id: PerfilCatalogoId) => {
      const cur = navFramesRef.current[navFramesRef.current.length - 1] || BASE_FRAME;
      const nextModals = [...cur.globalModals.filter((m) => m !== 'perfil'), 'perfil'] as GlobalModalId[];
      if (cur.subModal !== null && cur.depth > 0) {
        replaceNavFrame({ subModal: null, globalModals: nextModals, perfilModalId: id });
      } else {
        pushNavFrame({ subModal: null, globalModals: nextModals, perfilModalId: id });
      }
    },
    [pushNavFrame, replaceNavFrame]
  );

  useEffect(() => {
    if (!historyInitializedRef.current) {
      historyInitializedRef.current = true;
      if (
        initialReferralActive &&
        !proActive &&
        Boolean(savedColleagueReferral) &&
        !navFramesRef.current[navFramesRef.current.length - 1]?.globalModals.includes('referralWelcome')
      ) {
        const rootBase = initialFrameRef.current;
        const refFrame: NavFrame = {
          ...rootBase,
          depth: 1,
          globalModals: ['referralWelcome'],
        };
        navFramesRef.current = [rootBase, refFrame];
        applyFrameState(refFrame, rootBase);
      }
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        try {
          window.history.replaceState(
            {
              internalStep: false,
              view: 'root',
              app: 'aluminero-pro',
              depth: 0,
            },
            ''
          );
        } catch {
          // Ignorar si history API está restringida
        }
      }
    }

    if (typeof window === 'undefined' || !window.history?.pushState) {
      return;
    }

    const commitBackFrameSync = (targetFrame: NavFrame, prevFrame: NavFrame) => {
      flushSync(() => {
        applyFrameState(targetFrame, prevFrame, 'none', true);
      });
      if (
        prevFrame.view !== targetFrame.view ||
        prevFrame.modStep !== targetFrame.modStep
      ) {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    };

    const handlePopState = (event: PopStateEvent) => {
      if (pendingInternalBackSyncRef.current > 0) {
        pendingInternalBackSyncRef.current -= 1;
        if (
          navFramesRef.current.length <= 1 &&
          (!event.state || event.state.view === 'root' || event.state.internalStep === false)
        ) {
          try {
            window.history.pushState(
              { internalStep: false, view: 'root', app: 'aluminero-pro', depth: 0 },
              ''
            );
          } catch {
            // Ignorar
          }
        }
        return;
      }

      if (consumeTopHistoryOverlay()) {
        return;
      }

      const rootFrame = navFramesRef.current[0] || initialFrameRef.current;
      const prevFrame = navFramesRef.current[navFramesRef.current.length - 1] || rootFrame;

      if (navFramesRef.current.length > 1) {
        // Retroceder ESTRICTAMENTE 1 pantalla/paso/modal a la vez (nunca saltar directo al Menú Inicio)
        const targetDepth = Math.max(0, navFramesRef.current.length - 2);
        const targetFrame = navFramesRef.current[targetDepth] || rootFrame;
        navFramesRef.current = navFramesRef.current.slice(0, targetDepth + 1);
        commitBackFrameSync(targetFrame, prevFrame);

        if (navFramesRef.current.length === 1) {
          try {
            window.history.pushState(
              { internalStep: false, view: 'root', app: 'aluminero-pro', depth: 0 },
              ''
            );
          } catch {
            // Ignorar
          }
        }
        return;
      }

      navFramesRef.current = [rootFrame];
      commitBackFrameSync(rootFrame, prevFrame);
      try {
        window.history.pushState(
          { internalStep: false, view: 'root', app: 'aluminero-pro', depth: 0 },
          ''
        );
      } catch {
        // Ignorar
      }
      if (!accessBlockedRef.current) {
        showToastRef.current('Ya estás en el inicio · Presiona de nuevo para salir');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [applyFrameState, initialReferralActive]);

  // Sincronización con botón Atrás (popstate) para modales independientes de App
  useEffect(() => {
    if (!unifiedGateTarget) return;
    return registerModalHistoryOverlay('unified-gate-modal', () => {
      pendingGateCallbackRef.current = null;
      setUnifiedGateTarget(null);
    });
  }, [unifiedGateTarget]);

  useEffect(() => {
    if (!misLineasModalOpen) return;
    return registerModalHistoryOverlay('mis-lineas-modal', () => setMisLineasModalOpen(false));
  }, [misLineasModalOpen]);

  useEffect(() => {
    if (!referralGiftModalOpen) return;
    return registerModalHistoryOverlay('referral-gift-modal', () => setReferralGiftModalOpen(false));
  }, [referralGiftModalOpen]);

  useEffect(() => {
    if (!annualCelebrationOpen) return;
    return registerModalHistoryOverlay('annual-celebration-modal', () => setAnnualCelebrationOpen(false));
  }, [annualCelebrationOpen]);

  useEffect(() => {
    if (!legalModalDoc) return;
    return registerModalHistoryOverlay('legal-modal', () => setLegalModalDoc(null));
  }, [legalModalDoc]);

  useEffect(() => {
    if (!exitConfirmOpen) return;
    return registerModalHistoryOverlay('exit-confirm-modal', () => setExitConfirmOpen(false));
  }, [exitConfirmOpen]);

  useEffect(() => {
    if (!onboardingTourOpen) return;
    return registerModalHistoryOverlay('onboarding-tour-modal', () => setOnboardingTourOpen(false));
  }, [onboardingTourOpen]);

  useEffect(() => {
    if (!freeQuoteLimitModalOpen) return;
    return registerModalHistoryOverlay('free-quote-limit-modal', () =>
      setFreeQuoteLimitModalOpen(false)
    );
  }, [freeQuoteLimitModalOpen]);

  // Gesto táctil nativo de deslizar desde el borde izquierdo (Swipe-Back) en Modulación, Cortes y demás pantallas
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let startX = 0;
    let startY = 0;
    let tracking = false;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        tracking = false;
        return;
      }
      const touch = e.touches[0];
      // Solo activar desde el borde izquierdo (<= 36px) para no interferir con scroll horizontal de tablas/planos
      if (touch.clientX <= 36) {
        startX = touch.clientX;
        startY = touch.clientY;
        tracking = true;
      } else {
        tracking = false;
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!tracking || e.changedTouches.length === 0) return;
      tracking = false;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (dx >= 65 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (currentViewRef.current !== 'menu' || navFramesRef.current.length > 1) {
          requestBack();
        }
      }
    };

    const onTouchCancel = () => {
      tracking = false;
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [requestBack]);

  const handleSelectLinea = (lineaId: LineaId) => {
    const cfg = LINEAS_CONFIG[lineaId];
    if (cfg.pro && !proActive) {
      openGlobalModal('pro');
      return;
    }
    setCategoria(cfg.categoria);
    setParams((prev) => ({
      ...prev,
      linea: lineaId,
      anchoCm:
        cfg.categoria === 'puertas' && prev.linea.startsWith('puerta')
          ? prev.anchoCm
          : cfg.categoria === 'puertas'
            ? 90
            : prev.anchoCm,
      altoCm:
        cfg.categoria === 'puertas' && prev.linea.startsWith('puerta')
          ? prev.altoCm
          : cfg.categoria === 'puertas'
            ? 210
            : cfg.esCancelBano
              ? 190
              : prev.altoCm,
      apertura:
        lineaId === 'mosq-fijo'
          ? 'fija'
          : lineaId === 'mosq-abatible'
            ? 'abatible'
            : lineaId === 'mosq-corredizo' || lineaId === 'cancel-bano'
              ? 'corrediza'
              : prev.apertura,
      tolerancias: getToleranciasDefaultParaLinea(lineaId, taller.toleranciasPorLinea),
    }));
    const baseRate = taller.tarifasBase[lineaId] ?? cfg.tarifaBaseDefault;
    setPrecioInput(baseRate);
    setSelectedFormulaId('std');
  };

  const enterTrabajoDirect = useCallback(
    (cat: CategoriaTrabajo) => {
      if (cat === 'puertas' && !proActive) {
        openGlobalModal('pro');
        return;
      }
      setIsDemoExampleActive(false);
      setCategoria(cat);
      const defaultLine: LineaId = cat === 'puertas' ? 'puerta-europea' : '3';
      if (LINEAS_CONFIG[params.linea].categoria !== cat) {
        const cfg = LINEAS_CONFIG[defaultLine];
        setParams(createInitialParams(defaultLine, taller.toleranciasPorLinea));
        setPrecioInput(taller.tarifasBase[defaultLine] ?? cfg.tarifaBaseDefault);
      }
      navigateTo('trabajo');
    },
    [proActive, openGlobalModal, params.linea, taller.tarifasBase, taller.toleranciasPorLinea, navigateTo]
  );

  const handleOpenQuickExample = useCallback(() => {
    const preset = QUICK_EXAMPLE_WINDOW_PRESET;
    const cfg = LINEAS_CONFIG[preset.linea];
    setCategoria(preset.categoria);
    setEditingPartidaId(null);
    setParams({
      ...createInitialParams(preset.linea, taller.toleranciasPorLinea),
      linea: preset.linea,
      apertura: preset.apertura,
      anchoCm: preset.anchoCm,
      altoCm: preset.altoCm,
      hojas: preset.hojas,
      configuracionHojas: preset.configuracionHojas,
      dobleCorrediza: preset.dobleCorrediza,
      color: preset.color,
      vidrio: preset.vidrio,
      relleno: getDefaultRellenoFromVidrio(preset.vidrio),
      cantidad: preset.cantidad,
    });
    setPrecioInput(taller.tarifasBase[preset.linea] ?? cfg.tarifaBaseDefault);
    setAreaText(preset.areaText);
    setEtiquetaPieza(preset.etiquetaPieza);
    setSelectedFormulaId('std');
    setIsDemoExampleActive(true);
    setDemoAutoOpenTramosToken((t) => t + 1);
    navigateTo('trabajo', { workTab: 'descuentos' });
  }, [taller.tarifasBase, taller.toleranciasPorLinea, navigateTo]);

  const isUserRegisteredAndAccepted = Boolean(
    legalAccepted &&
      (registeredUserProfile !== null ||
        firebaseUser !== null ||
        tallerOnboardingComplete ||
        ((taller?.nombre ?? '').trim().length >= 2 &&
          (Boolean(taller?.correo?.trim()) || (taller?.tel || '').replace(/\D/g, '').length >= 8)))
  );

  const needsFirstTimeWorkshopGate = hasFullAccess ? false : !isUserRegisteredAndAccepted;

  useEffect(() => {
    if (hasFullAccess && unifiedGateTarget !== null) {
      pendingGateCallbackRef.current = null;
      setUnifiedGateTarget(null);
    }
  }, [hasFullAccess, unifiedGateTarget]);

  const handleSaveQuickEstado = useCallback(
    async (selectedEstado: EstadoMexico) => {
      const validEstado = normalizeEstadoMexico(selectedEstado);
      if (!validEstado) return;
      setSavingMissingEstado(true);
      try {
        const nextUbicacion = formatEstadoMunicipio(
          validEstado,
          taller.municipio,
          taller.ubicacion
        );
        const nextTaller: TallerConfig = {
          ...taller,
          estado: validEstado,
          ubicacion: nextUbicacion,
        };
        saveTaller(nextTaller);
        setTaller(nextTaller);
        setCloudProfileEstado(validEstado);

        if (isUserRegisteredAndAccepted || firebaseUser?.uid) {
          const uid =
            firebaseUser?.uid || registeredUserProfile?.uid || deviceId;
          const nombreCompleto =
            firebaseUser?.displayName?.trim() ||
            registeredUserProfile?.nombreCompleto ||
            nextTaller.responsable?.trim() ||
            nextTaller.nombre?.trim() ||
            'Usuario Aluminero Pro';
          const correo =
            firebaseUser?.email?.trim().toLowerCase() ||
            registeredUserProfile?.correo ||
            nextTaller.correo ||
            '';
          const authProvider: 'google' | 'manual' = firebaseUser
            ? 'google'
            : registeredUserProfile?.authProvider || 'manual';

          await Promise.allSettled([
            syncUsuarioToCloud({
              uid,
              nombreCompleto,
              correo,
              tallerNombre: nextTaller.nombre || nombreCompleto,
              telefono: nextTaller.tel || '',
              estado: validEstado,
              municipio: nextTaller.municipio || '',
              ubicacion: nextUbicacion,
              deviceId,
              authProvider,
              plan: proActive ? 'pro' : 'gratis',
              termsAccepted: true,
              termsAcceptedAt:
                registeredUserProfile?.termsAcceptedAt ||
                nextTaller.termsAcceptedAt ||
                Date.now(),
              recordSession: false,
            }),
            syncTallerProfileToCloud({
              deviceId,
              nombre: nextTaller.nombre || nombreCompleto,
              responsable: nextTaller.responsable || nombreCompleto,
              tel: nextTaller.tel || '',
              estado: validEstado,
              municipio: nextTaller.municipio || '',
              ubicacion: nextUbicacion,
              banco: nextTaller.banco || '',
              titularCuenta: nextTaller.titularCuenta || '',
              clabeTarjeta: nextTaller.clabeTarjeta || '',
              clienteDefault: nextTaller.clienteDefault || '',
              termsAcceptedAt: nextTaller.termsAcceptedAt ?? Date.now(),
              preferredTheme: resolvedTheme,
              preferredSkin: skin,
              preferredSkinVariant: normalizeSkinVariantForSkin(skin, skinVariant),
            }),
            syncDeviceToCloud({
              deviceId,
              cliente: nextTaller.nombre || nombreCompleto,
              tallerNombre: nextTaller.nombre || nombreCompleto,
              tallerResponsable: nextTaller.responsable || nombreCompleto,
              tallerWhatsapp: nextTaller.tel || '',
              estado: validEstado,
              municipio: nextTaller.municipio || '',
              ubicacion: nextUbicacion,
              termsAcceptedAt: nextTaller.termsAcceptedAt ?? Date.now(),
              deviceLabel: detectDeviceLabel(),
              eventType: 'open',
              minutesDelta: 0,
              licencia: licenciaRef.current,
            }),
            updateUserProfileEstadoInCloud({
              estado: validEstado,
              ubicacion: nextUbicacion,
            }),
          ]);
        }

        showToast(`¡Listo! Tu Estado quedó conectado en ${validEstado}.`, true);
      } finally {
        setSavingMissingEstado(false);
      }
    },
    [
      taller,
      isUserRegisteredAndAccepted,
      firebaseUser,
      registeredUserProfile,
      deviceId,
      proActive,
      resolvedTheme,
      skin,
      skinVariant,
    ]
  );

  const executeActiveTool = useCallback(
    (
      tool:
        | 'levantamiento'
        | 'hoja'
        | 'modulacion'
        | 'vidrio'
        | 'trabajo-ventanas'
        | 'trabajo-puertas'
        | 'inventario'
        | 'bolsa'
        | 'proveedores'
        | 'custom-action'
    ) => {
      if (tool === 'custom-action') {
        const cb = pendingGateCallbackRef.current;
        pendingGateCallbackRef.current = null;
        if (cb) cb();
        return;
      }
      if (tool === 'levantamiento') {
        window.__alumLev?.open();
      } else if (tool === 'hoja') {
        navigateTo('hoja');
      } else if (tool === 'modulacion') {
        navigateTo('modulacion');
      } else if (tool === 'vidrio') {
        navigateTo('vidrio');
      } else if (tool === 'trabajo-ventanas') {
        enterTrabajoDirect('ventanas');
      } else if (tool === 'trabajo-puertas') {
        enterTrabajoDirect('puertas');
      } else if (tool === 'inventario') {
        navigateTo('inventario');
      } else if (tool === 'bolsa') {
        navigateTo('bolsa');
      } else if (tool === 'proveedores') {
        navigateTo('proveedores');
      }
    },
    [navigateTo, enterTrabajoDirect]
  );

  const requestActiveToolAccess = useCallback(
    (
      tool:
        | 'levantamiento'
        | 'hoja'
        | 'modulacion'
        | 'vidrio'
        | 'trabajo-ventanas'
        | 'trabajo-puertas'
        | 'inventario'
        | 'bolsa'
        | 'proveedores',
      label: string
    ) => {
      // Acceso libre al proceso de medición en Levantamiento Rápido para todos los usuarios
      if (tool === 'levantamiento') {
        openLevantamientoLazy();
        return;
      }
      // Desbloqueo total directo para cuentas Vitalicia / PRO / Cortesía sin pedir registro
      if (shouldBypassAllGates(hasFullAccess)) {
        executeActiveTool(tool);
        return;
      }
      if (needsFirstTimeWorkshopGate) {
        pendingGateCallbackRef.current = null;
        setUnifiedGateTarget({ tool, label });
        return;
      }
      executeActiveTool(tool);
    },
    [hasFullAccess, needsFirstTimeWorkshopGate, executeActiveTool, openLevantamientoLazy]
  );

  const requestRegistrationForAction = useCallback(
    (label: string, onAllowed: () => void, customSubtitle?: string) => {
      if (shouldBypassAllGates(hasFullAccess)) {
        onAllowed();
        return;
      }
      const currentLic = licenciaRef.current ?? effectiveLicencia;
      const cortesiasMap = loadCortesiasVitalicias();
      const normDeviceId = deviceId.trim().toUpperCase();
      const hasCortesia = Boolean(
        cortesiasMap[normDeviceId]?.active ||
          currentLic?.cortesia === true ||
          currentLic?.tipo === 'prueba_gratis'
      );
      const hasActivePlan = hasActivePlanForLevantamientoOutput({
        hasFullAccess,
        isPro: proActive,
        isVitalicia: fullAccess.isVitalicia,
        proActive,
        plan: currentLic?.plan,
        tipo: currentLic?.tipo,
        cortesia: hasCortesia,
        licencia: currentLic,
      });
      if (hasActivePlan) {
        onAllowed();
        return;
      }
      if (needsFirstTimeWorkshopGate) {
        pendingGateCallbackRef.current = onAllowed;
        setUnifiedGateTarget({ tool: 'custom-action', label, subtitle: customSubtitle });
        return;
      }
      onAllowed();
    },
    [
      hasFullAccess,
      fullAccess.isVitalicia,
      needsFirstTimeWorkshopGate,
      proActive,
      effectiveLicencia,
      deviceId,
    ]
  );

  const handleEntrarTrabajo = (cat: CategoriaTrabajo) => {
    if (cat === 'puertas') {
      if (shouldBypassAllGates(hasFullAccess)) {
        enterTrabajoDirect('puertas');
        return;
      }
      if (needsFirstTimeWorkshopGate) {
        requestActiveToolAccess('trabajo-puertas', 'Cotización y Cortes (Puertas)');
        return;
      }
      if (!proActive) {
        openGlobalModal('pro');
        return;
      }
      enterTrabajoDirect('puertas');
      return;
    }
    // Entrada 100% libre al cotizador/despiece de ventanas (Línea 2" y 3")
    enterTrabajoDirect('ventanas');
  };

  const handleEntrarHoja = () => {
    // Permite armar partidas libremente y solicita registro solo al descargar PDF o guardar proyecto
    navigateTo('hoja');
  };

  const frequentHistorialMaterials = useMemo(() => {
    try {
      return analyzeFrequentHistorialMaterials(
        safeArray(historial),
        safeArray(loadCotizacionesGuardadas()),
        3
      );
    } catch {
      return [];
    }
  }, [historial, cotizacionesCount]);

  const registeredReferralsCount = useMemo(
    () => countRegisteredReferralsForDevice(deviceId, referralHistory, cloudDevices),
    [deviceId, referralHistory, cloudDevices]
  );

  const showFreeReferral3DaysPromo = useMemo(
    () => (hasFullAccess ? false : canShowFreeReferral3DaysPromo(proActive, promoColegaUsage.promo_colega_usada)),
    [hasFullAccess, proActive, promoColegaUsage.promo_colega_usada]
  );

  const homePromoMode: HomePromoCardMode = useMemo(() => {
    if (hasFullAccess && !isTrialActive) return 'hidden';
    return resolveHomePromoCardMode({
      proActive,
      welcomeTrialUsed: promoColegaUsage.promo_colega_usada,
      referral5dBonusClaimed: referral5dBonus.claimed,
      isLifetimePro: Boolean(
        fullAccess.isVitalicia ||
          fullAccess.isCortesia ||
          (effectiveLicencia?.active && effectiveLicencia.expiresAt === null)
      ),
    });
  }, [
    hasFullAccess,
    isTrialActive,
    proActive,
    promoColegaUsage.promo_colega_usada,
    referral5dBonus.claimed,
    fullAccess.isVitalicia,
    fullAccess.isCortesia,
    effectiveLicencia,
  ]);

  const handleQuickCreateFromFrequentMaterial = useCallback(
    (item: FrequentMaterialSuggestion) => {
      if (item.categoria === 'puertas' && !hasFullAccess && !proActive) {
        openGlobalModal('pro');
        return;
      }
      const nextParams = createInitialParams(item.linea, taller.toleranciasPorLinea);
      if (item.color) {
        nextParams.color = item.color;
      }
      if (item.anchoCm && item.anchoCm > 0) {
        nextParams.anchoCm = item.anchoCm;
      }
      if (item.altoCm && item.altoCm > 0) {
        nextParams.altoCm = item.altoCm;
      }
      if (item.vidrioLabel) {
        const lowerVid = item.vidrioLabel.toLowerCase();
        if (lowerVid.includes('filtrasol')) nextParams.vidrio = 'filtrasol6';
        else if (lowerVid.includes('tintex')) nextParams.vidrio = 'tintex6';
        else if (lowerVid.includes('4') && lowerVid.includes('mm')) nextParams.vidrio = 'claro4';
        else if (lowerVid.includes('6') && lowerVid.includes('mm')) nextParams.vidrio = 'claro6';
      }
      const cfg = LINEAS_CONFIG[item.linea];
      setEditingPartidaId(null);
      setCategoria(item.categoria);
      setParams(nextParams);
      setPrecioInput(taller.tarifasBase[item.linea] ?? cfg.tarifaBaseDefault);
      setReferencia(item.vidrioLabel || '');
      if (!hasFullAccess && needsFirstTimeWorkshopGate) {
        requestActiveToolAccess(
          item.categoria === 'puertas' ? 'trabajo-puertas' : 'trabajo-ventanas',
          `Cotización rápida · ${item.title}`
        );
        return;
      }
      navigateTo('trabajo');
      showToast(`Listo para crear nueva pieza con ${item.title}`, true);
    },
    [
      hasFullAccess,
      proActive,
      openGlobalModal,
      taller.tarifasBase,
      taller.toleranciasPorLinea,
      needsFirstTimeWorkshopGate,
      requestActiveToolAccess,
      navigateTo,
    ]
  );

  const handleActivateWelcome3DaysTrial = useCallback(() => {
    if (promoColegaUsage.promo_colega_usada) {
      if (isReferralWelcomeShowing) {
        goHome();
      }
      showToast(PROMO_COLEGA_ALREADY_USED_ERROR);
      return;
    }

    const now = Date.now();
    const trialLic = buildWelcome3DaysTrialLicense(deviceId, now);
    const savedUsage = savePromoColegaUsage(deviceId, true, now);
    setPromoColegaUsage(savedUsage);

    saveTrialRevoked(false);
    setTrialRevoked(false);
    licenciaRef.current = trialLic;
    saveLicencia(trialLic);
    setLicencia(trialLic);

    if (
      referredById &&
      referredById.trim().toUpperCase() !== deviceId.trim().toUpperCase()
    ) {
      const updatedRefs = addReferralHistoryRecord({
        referrerId: referredById,
        referredDeviceId: deviceId,
        referredName: taller.nombre || hoja.proyecto.trim() || '',
        planCode: trialLic.planCode,
        planLabel: trialLic.planLabel,
        amountLabel: '$0 MXN',
      });
      setReferralHistory(updatedRefs);
    }

    if (drawerOpen) {
      requestBack();
    }

    if (isReferralWelcomeShowing) {
      goHome();
      if (!isRunningInIframe() && typeof window !== 'undefined' && window.location.search.includes('ref=')) {
        window.setTimeout(() => {
          try {
            const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
            window.history.replaceState(
              window.history.state || { app: 'aluminero-pro', depth: 0, view: 'menu' },
              document.title,
              cleanUrl
            );
          } catch {
            // ignorar si history.replaceState no está permitido
          }
        }, 80);
      }
    }

    showToast('🎁 ¡PRO Prueba (3 días) activado en tu equipo!', true);

    void syncDeviceToCloud({
      deviceId,
      cliente: taller.nombre || 'Mi Taller',
      tallerNombre: taller.nombre || 'Mi Taller',
      tallerResponsable: taller.responsable || taller.nombre || '',
      tallerWhatsapp: taller.tel || '',
      ubicacion: taller.ubicacion || '',
      deviceLabel: detectDeviceLabel(),
      eventType: 'license_sync',
      minutesDelta: 0,
      licencia: trialLic,
    });
  }, [
    promoColegaUsage.promo_colega_usada,
    isReferralWelcomeShowing,
    goHome,
    deviceId,
    referredById,
    taller.nombre,
    taller.responsable,
    taller.tel,
    taller.ubicacion,
    hoja.proyecto,
    drawerOpen,
    requestBack,
  ]);

  const handleOpenReferralGift = useCallback(() => {
    if (referral5dBonus.claimed) {
      showToast('Ya recibiste tu bono de +5 días PRO extra por invitar a 3 colegas.');
      return;
    }
    if (registeredReferralsCount < REFERRAL_BONUS_5D_TARGET) {
      showToast(
        `Invita a ${REFERRAL_BONUS_5D_TARGET} colegas a registrarse para ganar +5 días PRO extra (${registeredReferralsCount}/${REFERRAL_BONUS_5D_TARGET}).`
      );
      return;
    }

    const now = Date.now();
    const extendedLic = applyReferral5DaysBonusToLicense(licenciaRef.current, deviceId, now);
    const savedBonus = saveReferral5dBonus(deviceId, true, now);
    setReferral5dBonus(savedBonus);
    autoReferral5dAppliedRef.current = true;

    saveTrialRevoked(false);
    setTrialRevoked(false);
    licenciaRef.current = extendedLic;
    saveLicencia(extendedLic);
    setLicencia(extendedLic);

    if (drawerOpen) {
      requestBack();
    }
    setReferralGiftModalOpen(true);

    void syncDeviceToCloud({
      deviceId,
      cliente: taller.nombre || 'Mi Taller',
      tallerNombre: taller.nombre || 'Mi Taller',
      tallerResponsable: taller.responsable || taller.nombre || '',
      tallerWhatsapp: taller.tel || '',
      ubicacion: taller.ubicacion || '',
      deviceLabel: detectDeviceLabel(),
      eventType: 'license_sync',
      minutesDelta: 0,
      licencia: extendedLic,
    });
  }, [
    referral5dBonus.claimed,
    registeredReferralsCount,
    deviceId,
    drawerOpen,
    requestBack,
    taller.nombre,
    taller.responsable,
    taller.tel,
    taller.ubicacion,
  ]);

  // Bono automático: al alcanzar 3 colegas registrados tras activar/usar los 3 días de bienvenida, suma +5 días PRO extra
  useEffect(() => {
    if (autoReferral5dAppliedRef.current) return;
    if (
      !isReferral5DaysBonusReady(
        registeredReferralsCount,
        promoColegaUsage.promo_colega_usada,
        referral5dBonus.claimed
      )
    ) {
      return;
    }
    autoReferral5dAppliedRef.current = true;
    const now = Date.now();
    const extendedLic = applyReferral5DaysBonusToLicense(licenciaRef.current, deviceId, now);
    const savedBonus = saveReferral5dBonus(deviceId, true, now);
    setReferral5dBonus(savedBonus);

    saveTrialRevoked(false);
    setTrialRevoked(false);
    licenciaRef.current = extendedLic;
    saveLicencia(extendedLic);
    setLicencia(extendedLic);
    setReferralGiftModalOpen(true);
    showToast('🚀 ¡3 colegas registrados! Sumamos +5 días PRO extra a tu vigencia.', true);

    void syncDeviceToCloud({
      deviceId,
      cliente: taller.nombre || 'Mi Taller',
      tallerNombre: taller.nombre || 'Mi Taller',
      tallerResponsable: taller.responsable || taller.nombre || '',
      tallerWhatsapp: taller.tel || '',
      ubicacion: taller.ubicacion || '',
      deviceLabel: detectDeviceLabel(),
      eventType: 'license_sync',
      minutesDelta: 0,
      licencia: extendedLic,
    });
  }, [
    registeredReferralsCount,
    promoColegaUsage.promo_colega_usada,
    referral5dBonus.claimed,
    deviceId,
    taller.nombre,
    taller.responsable,
    taller.tel,
    taller.ubicacion,
  ]);

  const handleEntrarInventario = (
    tab?: 'existencias' | 'sobrantes' | 'perfiles' | 'vidrios' | 'herrajes'
  ) => {
    if (shouldBypassAllGates(hasFullAccess)) {
      navigateTo('inventario', tab ? { invTab: tab } : undefined);
      return;
    }
    if (needsFirstTimeWorkshopGate) {
      requestRegistrationForAction('Inventario de Taller', () => {
        navigateTo('inventario', tab ? { invTab: tab } : undefined);
      });
      return;
    }
    navigateTo('inventario', tab ? { invTab: tab } : undefined);
  };

  const handleEmitirCotizacionConReserva = useCallback(
    (input: {
      folio: string;
      fecha: string;
      cliente: string;
      telefono?: string;
      direccion?: string;
      total: number;
      plan: QuoteMaterialPlan;
      materiales: Array<{
        id?: string;
        nombre: string;
        codigo?: string;
        linea?: string;
        cantidad: number;
        unidad?: string;
      }>;
      presupuestoInteractivoId?: string;
    }): CotizacionGuardada => {
      const reserved = reserveQuoteMaterials({
        folio: input.folio,
        cliente: input.cliente,
        plan: input.plan,
        sobrantesPerfil: sobrantes,
        sobrantesVidrio,
        obrasAprobadas,
      });
      setSobrantes(reserved.nextSobrantesPerfil);
      setSobrantesVidrio(reserved.nextSobrantesVidrio);
      setObrasAprobadas(reserved.nextObrasAprobadas);

      const savedList = recordCotizacionGuardada({
        folio: input.folio,
        fecha: input.fecha,
        cliente: input.cliente,
        telefono: input.telefono,
        direccion: input.direccion,
        total: input.total,
        piezasCount: hoja.partidas.length,
        materiales: input.materiales,
        partidas: hoja.partidas,
        descuentoPct: hoja.descuentoPct,
        incluirIva: hoja.incluirIva,
        anticipoPct: hoja.anticipoPct,
        vigenciaDias: hoja.vigenciaDias,
        tiempoEntrega: hoja.tiempoEntrega,
        compromisosTramos: input.plan.compromisosTramos,
        compromisosSobrantesPerfil: input.plan.compromisosSobrantesPerfil,
        compromisosSobrantesVidrio: input.plan.compromisosSobrantesVidrio,
        inventarioDescontado: false,
        presupuestoInteractivoId: input.presupuestoInteractivoId,
        estado: 'enviada',
      });
      setCotizacionesCount(savedList.length);
      const nextUsed = syncFreeQuotesUsedOnSave({
        cotizacionesGuardadas: savedList,
        isDemoExample: false,
      });
      setFreeQuotesUsed(nextUsed);
      if (canActivateWelcome3Days) {
        setSaveQuoteTrialOfferOpen(true);
      }
      void syncDeviceToCloud({
        deviceId,
        cliente: String(hoja.proyecto || '').trim() || taller.nombre || '',
        tallerNombre: taller.nombre || '',
        tallerResponsable: taller.responsable || '',
        tallerWhatsapp: taller.tel || '',
        ubicacion: taller.ubicacion || '',
        deviceLabel: detectDeviceLabel(),
        eventType: 'heartbeat',
        minutesDelta: 0,
        licencia: licenciaRef.current,
        cotizacionesUsadas: nextUsed,
      });
      const created =
        savedList.find((c) => c.folio === input.folio) || savedList[0];
      const totalApartados =
        input.plan.compromisosTramos.length +
        input.plan.compromisosSobrantesPerfil.length +
        input.plan.compromisosSobrantesVidrio.length;
      showToast(
        totalApartados > 0
          ? `🟡 Cotización #${input.folio} en espera · 🔒 ${totalApartados} material(es)/sobrante(s) comprometidos`
          : `🟡 Cotización #${input.folio} guardada en espera`,
        true
      );
      return created;
    },
    [sobrantes, sobrantesVidrio, obrasAprobadas, hoja, showToast]
  );

  const handleAprobarCotizacionConDescuento = useCallback(
    (cotizacion: CotizacionGuardada): DeduccionResumen | null => {
      const result = approveQuoteAndDeductInventory({
        cotizacion,
        inventario,
        sobrantesPerfil: sobrantes,
        sobrantesVidrio,
        obrasAprobadas,
      });

      setInventario(result.nextInventario);
      setSobrantes(result.nextSobrantesPerfil);
      setSobrantesVidrio(result.nextSobrantesVidrio);
      setObrasAprobadas(result.nextObrasAprobadas);

      const now = Date.now();
      const updatedList = loadCotizacionesGuardadas().map((c) =>
        c.id === cotizacion.id || c.folio === cotizacion.folio
          ? {
              ...c,
              estado: 'aprobada' as const,
              inventarioDescontado: true,
              aprobadaAt: now,
            }
          : c
      );
      saveCotizacionesGuardadas(updatedList);
      setCotizacionesCount(updatedList.length);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
      }

      const { resumen } = result;
      showToast(
        resumen.alreadyDeducted
          ? `🟢 Cotización #${cotizacion.folio} aprobada · Lista para generar Contrato`
          : `🟢 Cotización #${cotizacion.folio} aprobada · Descontados ${resumen.tramosDescontados} tramo(s) y sobrantes comprometidos`,
        true
      );
      return resumen;
    },
    [inventario, sobrantes, sobrantesVidrio, obrasAprobadas, showToast]
  );

  const handleRechazarCotizacionYLiberar = useCallback(
    (cotizacion: CotizacionGuardada) => {
      const released = releaseQuoteCommitments({
        folio: cotizacion.folio,
        sobrantesPerfil: sobrantes,
        sobrantesVidrio,
        obrasAprobadas,
      });
      setSobrantes(released.nextSobrantesPerfil);
      setSobrantesVidrio(released.nextSobrantesVidrio);
      setObrasAprobadas(released.nextObrasAprobadas);

      const now = Date.now();
      const updatedList = loadCotizacionesGuardadas().map((c) =>
        c.id === cotizacion.id || c.folio === cotizacion.folio
          ? {
              ...c,
              estado: 'rechazada' as const,
              canceladaAt: now,
            }
          : c
      );
      saveCotizacionesGuardadas(updatedList);
      setCotizacionesCount(updatedList.length);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
      }
      showToast(
        `🔴 Cotización #${cotizacion.folio} cancelada · Perfiles y sobrantes liberados al inventario`
      );
    },
    [sobrantes, sobrantesVidrio, obrasAprobadas, showToast]
  );

  const handleEliminarCotizacionDefinitiva = useCallback(
    (cotizacion: CotizacionGuardada) => {
      const updatedList = deleteCotizacionGuardada(cotizacion.id);
      setCotizacionesCount(updatedList.length);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
      }
      showToast(`🗑️ Cotización #${cotizacion.folio} eliminada definitivamente`);
    },
    [showToast]
  );

  const handleCargarCotizacionEnModulacion = useCallback(
    (cotizacion: CotizacionGuardada) => {
      const localInteractiveMap = loadLocalPresupuestosInteractivos();
      const cleanFolio = String(cotizacion.folio || '').trim().replace(/^#+/, '').toUpperCase();
      const interactiveDoc =
        (cotizacion.presupuestoInteractivoId
          ? localInteractiveMap[cotizacion.presupuestoInteractivoId]
          : null) ||
        Object.values(localInteractiveMap).find(
          (q) => String(q.folio || '').trim().replace(/^#+/, '').toUpperCase() === cleanFolio
        ) ||
        null;

      const { partidas, acabadosAplicados } = buildPartidasForModulacionFromCotizacion({
        cotizacion,
        interactiveDoc,
        toleranciasPorLinea: taller.toleranciasPorLinea,
        ajusteDescuentos: taller.ajusteDescuentos,
      });

      if (partidas.length === 0) {
        showToast(
          `La cotización ${cotizacion.folio} no contiene partidas detalladas para optimizar cortes.`
        );
        return;
      }

      setHoja((prev) => ({
        ...prev,
        proyecto: cotizacion.cliente || prev.proyecto,
        clienteTel: cotizacion.telefono || prev.clienteTel,
        clienteDir: cotizacion.direccion || prev.clienteDir,
        partidas,
        descuentoPct: cotizacion.descuentoPct ?? prev.descuentoPct,
        incluirIva: cotizacion.incluirIva ?? prev.incluirIva,
        anticipoPct: cotizacion.anticipoPct ?? prev.anticipoPct,
        vigenciaDias: cotizacion.vigenciaDias ?? prev.vigenciaDias,
        tiempoEntrega: cotizacion.tiempoEntrega ?? prev.tiempoEntrega,
      }));
      setModAutoOpenDespieceToken((n) => n + 1);
      navigateTo('modulacion');
      const acabNote = acabadosAplicados?.colorLabel
        ? ` (${[acabadosAplicados.colorLabel, acabadosAplicados.vidrioLabel].filter(Boolean).join(' · ')})`
        : '';
      showToast(
        `📐 ${partidas.length} partida(s) de ${cotizacion.folio}${acabNote} cargadas en Modulación y Corte (6.10 m)`,
        true
      );
    },
    [taller.toleranciasPorLinea, taller.ajusteDescuentos, navigateTo, showToast]
  );

  const handleEditarActualizarCotizacion = useCallback(
    (cotizacion: CotizacionGuardada) => {
      const localMap = loadLocalPresupuestosInteractivos();
      const cleanFolio = String(cotizacion.folio || '').trim().replace(/^#+/, '').toUpperCase();
      const interactiveDoc =
        (cotizacion.presupuestoInteractivoId
          ? localMap[cotizacion.presupuestoInteractivoId]
          : null) ||
        Object.values(localMap).find(
          (q) => String(q.folio || '').trim().replace(/^#+/, '').toUpperCase() === cleanFolio
        ) ||
        null;

      const result = buildEditableHojaFromCotizacionConPreciosVigentes({
        cotizacion,
        interactiveDoc,
        taller,
        cobrarMinM2Default: cobrarMinM2,
      });

      if (result.partidasCount === 0) {
        showToast(
          `La cotización ${cotizacion.folio} no tiene partidas detalladas para cargar en la Hoja.`
        );
        return;
      }

      setHoja(result.hoja);
      setContratoCliente((prev) => ({
        ...prev,
        nombre: result.cliente.nombre || prev.nombre,
        telefono: result.cliente.telefono ?? prev.telefono,
        direccion: result.cliente.direccion ?? prev.direccion,
        anticipoPct: result.cliente.anticipoPct ?? prev.anticipoPct,
        vigenciaDias: 8,
      }));
      navigateTo('hoja');
      showToast(
        `✏️ Copia editable de ${cotizacion.folio} cargada (${result.partidasCount} partida(s) recalculadas con precios vigentes de Mi Taller).`,
        true
      );
    },
    [taller, cobrarMinM2, navigateTo, showToast]
  );

  const handleGenerarContratoDesdeCotizacion = useCallback(
    (cotizacion: CotizacionGuardada) => {
      const partidasParaContrato =
        Array.isArray(cotizacion.partidas) && cotizacion.partidas.length > 0
          ? cotizacion.partidas
          : hoja.partidas;
      const hojaSnapshot: HojaState = {
        proyecto: cotizacion.cliente || hoja.proyecto || 'Cliente General',
        clienteTel: cotizacion.telefono || hoja.clienteTel || contratoCliente.telefono,
        clienteDir: cotizacion.direccion || hoja.clienteDir || contratoCliente.direccion,
        partidas: partidasParaContrato,
        descuentoPct: cotizacion.descuentoPct ?? hoja.descuentoPct ?? 0,
        incluirIva: cotizacion.incluirIva ?? hoja.incluirIva ?? false,
        anticipoPct: cotizacion.anticipoPct ?? hoja.anticipoPct ?? contratoCliente.anticipoPct,
        vigenciaDias: cotizacion.vigenciaDias ?? hoja.vigenciaDias ?? contratoCliente.vigenciaDias,
        tiempoEntrega: cotizacion.tiempoEntrega ?? hoja.tiempoEntrega,
      };
      const clienteSnapshot: ContratoClienteInfo = {
        ...contratoCliente,
        nombre: cotizacion.cliente || contratoCliente.nombre,
        telefono: cotizacion.telefono || contratoCliente.telefono,
        direccion: cotizacion.direccion || contratoCliente.direccion,
      };
      setContratoDesdeHistorial({
        hoja: hojaSnapshot,
        cliente: clienteSnapshot,
        cotizacionFolio: cotizacion.folio,
      });
    },
    [hoja, contratoCliente]
  );

  const handleAgregarObra = () => {
    const dimCheck = validatePiezaDimensiones(params.anchoCm, params.altoCm);
    if (!dimCheck.valid) {
      showToast(
        dimCheck.error ||
          'Medidas sospechosas: el ancho y el alto deben ser mayores a 0 y menores a 600 cm.'
      );
      return;
    }

    const nuevaPartida: PartidaObra = {
      id:
        editingPartidaId ||
        `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      categoria,
      linea: params.linea,
      area: areaText.trim() || 'General',
      etiqueta: etiquetaPieza.trim(),
      anchoCm: params.anchoCm,
      altoCm: params.altoCm,
      color: params.color,
      vidrio: params.vidrio,
      relleno: params.relleno,
      hojas: params.hojas,
      apertura: params.apertura,
      configuracionHojas:
        params.apertura === 'corrediza' && params.hojas === 2
          ? params.configuracionHojas || (params.dobleCorrediza ? 'dos-corredizas' : 'fijo-corredizo')
          : 'fijo-corredizo',
      dobleCorrediza:
        params.apertura === 'corrediza' && params.hojas === 2
          ? Boolean(params.dobleCorrediza || params.configuracionHojas === 'dos-corredizas')
          : false,
      sentidoPuerta: params.sentidoPuerta,
      puertaIntermedio: params.puertaIntermedio,
      puertaEconomica: params.puertaEconomica,
      cancelEstilo: params.cancelEstilo,
      invertido: params.invertido,
      cantidad: params.cantidad,
      modoPrecio,
      precioInput,
      cobrarMinM2,
      extraPct,
      herrajesAdicionales: params.herrajesAdicionales?.length ? params.herrajesAdicionales : undefined,
      ...(params.fijoSuperior?.activo ? { fijoSuperior: params.fijoSuperior } : {}),
      ...(params.fijoInferior?.activo ? { fijoInferior: params.fijoInferior } : {}),
      ...(params.fijoIzquierdo?.activo ? { fijoIzquierdo: params.fijoIzquierdo } : {}),
      ...(params.fijoDerecho?.activo ? { fijoDerecho: params.fijoDerecho } : {}),
      ...(params.usarZocloArribaAbajoL3 !== undefined
        ? { usarZocloArribaAbajoL3: params.usarZocloArribaAbajoL3 }
        : {}),
      totalLinea: cot.totalFinal,
      despiece,
    };

    setHoja((prev) => {
      if (editingPartidaId) {
        return {
          ...prev,
          partidas: prev.partidas.map((item) => (item.id === editingPartidaId ? nuevaPartida : item)),
        };
      }
      return { ...prev, partidas: [...prev.partidas, nuevaPartida] };
    });

    showToast(
      editingPartidaId
        ? 'Partida actualizada en Hoja de Cotización'
        : 'Pieza agregada a Hoja de Cotización',
      true
    );
    setEditingPartidaId(null);
    setEtiquetaPieza('');
  };

  const handleEditarPartida = (p: PartidaObra) => {
    const safeLinea = normalizeLineaId(p.linea);
    setCategoria(p.categoria);
    setParams({
      linea: safeLinea,
      anchoCm: p.anchoCm,
      altoCm: p.altoCm,
      color: p.color,
      vidrio: p.vidrio,
      relleno: p.relleno || getDefaultRellenoFromVidrio(p.vidrio),
      hojas: p.hojas,
      apertura: p.apertura,
      configuracionHojas:
        p.configuracionHojas || (p.dobleCorrediza ? 'dos-corredizas' : 'fijo-corredizo'),
      dobleCorrediza: Boolean(p.dobleCorrediza || p.configuracionHojas === 'dos-corredizas'),
      sentidoPuerta: p.sentidoPuerta,
      puertaIntermedio: p.puertaIntermedio,
      puertaEconomica: p.puertaEconomica,
      cancelEstilo: p.cancelEstilo || 'semilujo',
      invertido: p.invertido,
      cantidad: p.cantidad,
      herrajesAdicionales: Array.isArray(p.herrajesAdicionales) ? p.herrajesAdicionales : [],
      fijoSuperior: p.fijoSuperior?.activo ? p.fijoSuperior : undefined,
      fijoInferior: p.fijoInferior?.activo ? p.fijoInferior : undefined,
      fijoIzquierdo: p.fijoIzquierdo?.activo ? p.fijoIzquierdo : undefined,
      fijoDerecho: p.fijoDerecho?.activo ? p.fijoDerecho : undefined,
      usarZocloArribaAbajoL3: p.usarZocloArribaAbajoL3 ?? true,
      tolerancias: getToleranciasDefaultParaLinea(safeLinea, taller.toleranciasPorLinea),
    });
    setModoPrecio(p.modoPrecio);
    setPrecioInput(p.precioInput);
    setCobrarMinM2(p.cobrarMinM2);
    setExtraPct(p.extraPct);
    setAreaText(p.area);
    setEtiquetaPieza(p.etiqueta);
    setEditingPartidaId(p.id);
    navigateTo('trabajo');
  };

  const handleConvertirNota = (nota: NotaObra) => {
    const parsed = parseNotaACotizacion(nota);
    if (isFeatureProRequired(parsed.linea, parsed.apertura, 1) && !proActive) {
      showToast('Esta línea o tipo de apertura detectado requiere Licencia PRO');
      openGlobalModal('pro');
      return;
    }
    const cfg = LINEAS_CONFIG[parsed.linea];
    setCategoria(cfg.categoria);
    setParams((prev) => ({
      ...prev,
      linea: parsed.linea,
      apertura: parsed.apertura,
      anchoCm: parsed.anchoCm,
      altoCm: parsed.altoCm,
      color: parsed.color,
      vidrio: parsed.vidrio,
      relleno: getDefaultRellenoFromVidrio(parsed.vidrio),
      tolerancias: getToleranciasDefaultParaLinea(parsed.linea, taller.toleranciasPorLinea),
    }));
    setPrecioInput(taller.tarifasBase[parsed.linea] ?? cfg.tarifaBaseDefault);
    setAreaText(parsed.area);
    setEtiquetaPieza(parsed.etiqueta);
    navigateTo('trabajo');
    showToast(`Nota convertida: ${cfg.nombre} (${parsed.apertura})`, true);
  };

  const [perfilCropTarget, setPerfilCropTarget] = useState<{
    perfilId: PerfilCatalogoId;
    nombre: string;
    codigoRef?: string;
    imageSrc: string;
  } | null>(null);

  const handleUploadPerfilFoto = async (id: PerfilCatalogoId, file: File) => {
    try {
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') resolve(reader.result);
          else reject(new Error('No se pudo leer la foto'));
        };
        reader.onerror = () => reject(new Error('No se pudo leer la foto'));
        reader.readAsDataURL(file);
      });
      const perfil = CATALOGO_PERFILES.find((p) => p.id === id);
      setPerfilCropTarget({
        perfilId: id,
        nombre: perfil?.nombre || id,
        codigoRef: perfil?.codigoRef,
        imageSrc: rawDataUrl,
      });
    } catch {
      showToast('Error al cargar la imagen para recortar');
    }
  };

  const handleOpenPerfilCrop = (id: PerfilCatalogoId) => {
    const existingUrl = getPerfilFotoUrl(perfilFotos, id, params.linea);
    if (!existingUrl) {
      showToast('Primero sube una foto real para recortar o ajustar');
      return;
    }
    const perfil = CATALOGO_PERFILES.find((p) => p.id === id);
    setPerfilCropTarget({
      perfilId: id,
      nombre: perfil?.nombre || id,
      codigoRef: perfil?.codigoRef,
      imageSrc: existingUrl,
    });
  };

  const handleConfirmPerfilCrop = (result: ImageCropResult) => {
    if (!perfilCropTarget) return;
    const targetId = perfilCropTarget.perfilId;
    setPerfilFotos((prev) => ({
      ...prev,
      [targetId]: result.dataUrl,
      [`${params.linea}__${targetId}`]: result.dataUrl,
    }));
    setPerfilCropTarget(null);
    showToast(
      `Foto recortada (${result.aspect} · ${result.width}×${result.height} px) guardada para catálogo y cotización`,
      true
    );
  };

  const handleRemovePerfilFoto = (id: PerfilCatalogoId) => {
    setPerfilFotos((prev) => {
      const next = { ...prev };
      delete next[id];
      for (const k of Object.keys(next)) {
        if (k.endsWith(`__${id}`)) {
          delete next[k];
        }
      }
      return next;
    });
    showToast('Foto real removida');
  };

  const handleInstallApp = async (fromDrawer = false) => {
    if (pwa.isInstalled || isReferralWelcomeShowing) return;
    if (pwa.canPromptNative) {
      const outcome = await pwa.install();
      if (outcome === 'accepted') {
        if (fromDrawer) requestBack();
        showToast('Aluminero Pro instalada en tu dispositivo', true);
        return;
      }
      if (outcome === 'dismissed') {
        if (fromDrawer) requestBack();
        return;
      }
    }
    if (fromDrawer) {
      openModalFromDrawer('installGuide');
    } else {
      openGlobalModal('installGuide');
    }
  };

  const handleImportBackup = (payload: AlumineroBackupPayload) => {
    const importedPhotosCount = Object.keys(payload.perfilFotos || {}).length;
    if (importedPhotosCount > 0) {
      setPerfilFotos((prev) => ({ ...prev, ...payload.perfilFotos }));
    }
    if (Array.isArray(payload.notas) && payload.notas.length > 0) {
      setNotas((prev) => {
        const byId = new Map(prev.map((n) => [n.id, n]));
        for (const n of payload.notas!) {
          if (n && n.id) byId.set(n.id, n);
        }
        return Array.from(byId.values());
      });
    }
    if (payload.taller) {
      setTaller((prev) => ({
        ...prev,
        ...payload.taller,
        tarifasBase: { ...prev.tarifasBase, ...(payload.taller?.tarifasBase || {}) },
        rellenoPreciosM2: {
          ...(prev.rellenoPreciosM2 || {}),
          ...(payload.taller?.rellenoPreciosM2 || {}),
        },
        ajustesColorPerfilPct: {
          ...(prev.ajustesColorPerfilPct || {}),
          ...(payload.taller?.ajustesColorPerfilPct || {}),
        },
      }));
    }
    if (Array.isArray(payload.formulas) && payload.formulas.length > 0) {
      setFormulas((prev) => {
        const byId = new Map(prev.map((f) => [f.id, f]));
        for (const f of payload.formulas!) {
          if (f && f.id) byId.set(f.id, f);
        }
        return Array.from(byId.values());
      });
    }
    if (payload.inventario) {
      setInventario((prev) => ({ ...prev, ...payload.inventario }));
    }
    if (payload.inventarioHerrajes) {
      setInventarioHerrajes((prev) => ({ ...prev, ...payload.inventarioHerrajes }));
    }
    if (Array.isArray(payload.sobrantes) && payload.sobrantes.length > 0) {
      setSobrantes((prev) => {
        const byId = new Map(prev.map((s) => [s.id, s]));
        for (const s of payload.sobrantes!) {
          if (s && s.id) byId.set(s.id, s);
        }
        return Array.from(byId.values());
      });
    }
    if (Array.isArray(payload.hojasVidrio) && payload.hojasVidrio.length > 0) {
      setHojasVidrio((prev) => {
        const byId = new Map(prev.map((hv) => [hv.id, hv]));
        for (const hv of payload.hojasVidrio!) {
          if (hv && hv.id) byId.set(hv.id, hv);
        }
        return Array.from(byId.values());
      });
    }
    if (Array.isArray(payload.obrasAprobadas) && payload.obrasAprobadas.length > 0) {
      setObrasAprobadas((prev) => {
        const byId = new Map(prev.map((o) => [o.id, o]));
        for (const o of payload.obrasAprobadas!) {
          if (o && o.id) byId.set(o.id, o);
        }
        return Array.from(byId.values());
      });
    }
    if (Array.isArray(payload.historial) && payload.historial.length > 0) {
      setHistorial((prev) => {
        const byId = new Map(prev.map((h) => [h.id, h]));
        for (const h of payload.historial!) {
          if (h && h.id) byId.set(h.id, h);
        }
        return Array.from(byId.values());
      });
    }

    if (typeof payload.sugerenciasWhatsapp === 'string') {
      const cleanWa = saveSugerenciasWhatsapp(payload.sugerenciasWhatsapp);
      setSugerenciasWhatsapp(cleanWa);
    }

    if (Array.isArray(payload.trabajosAntesDespues) && payload.trabajosAntesDespues.length > 0) {
      setTrabajosAntesDespues((prev) => {
        const byId = new Map(prev.map((t) => [t.id, t]));
        for (const t of payload.trabajosAntesDespues!) {
          if (t && t.id) byId.set(t.id, t);
        }
        return Array.from(byId.values());
      });
    }

    if (Array.isArray(payload.recordatorios) && payload.recordatorios.length > 0) {
      setCotizacionReminders((prev) => {
        const byId = new Map(prev.map((r) => [r.id, r]));
        for (const r of payload.recordatorios!) {
          if (r && r.id) byId.set(r.id, r);
        }
        return Array.from(byId.values());
      });
    }

    let finanzasRestored = false;
    if (Array.isArray(payload.pagosTaller) && payload.pagosTaller.length > 0) {
      const existing = loadPagosTaller();
      const byId = new Map<string, PagoProyectoRecord>(existing.map((p) => [p.id, p]));
      for (const rawPago of payload.pagosTaller) {
        const p = rawPago as Partial<PagoProyectoRecord> | null;
        if (p && typeof p.id === 'string' && p.id && typeof p.monto === 'number') {
          byId.set(p.id, p as PagoProyectoRecord);
          finanzasRestored = true;
        }
      }
      savePagosTaller(Array.from(byId.values()));
    }
    if (Array.isArray(payload.gastosTaller) && payload.gastosTaller.length > 0) {
      const existing = loadGastosTaller();
      const byId = new Map<string, GastoTallerRecord>(existing.map((g) => [g.id, g]));
      for (const rawGasto of payload.gastosTaller) {
        const g = rawGasto as Partial<GastoTallerRecord> | null;
        if (g && typeof g.id === 'string' && g.id && typeof g.monto === 'number') {
          byId.set(g.id, g as GastoTallerRecord);
          finanzasRestored = true;
        }
      }
      saveGastosTaller(Array.from(byId.values()));
    }
    if (finanzasRestored) {
      notifyFinanzasUpdated();
    }

    const notasRestored = payload.notas?.length || 0;
    showToast(
      `Respaldo importado: ${importedPhotosCount} fotos de perfiles y ${notasRestored} notas restauradas`,
      true
    );
  };

  useEffect(() => {
    const syncQuotesCount = () => {
      const list = loadCotizacionesGuardadas();
      setCotizacionesCount(list.length);
      const nextUsed = syncFreeQuotesUsedOnSave({
        cotizacionesGuardadas: list,
        isDemoExample: false,
      });
      setFreeQuotesUsed(nextUsed);
    };
    window.addEventListener('aluminero:cotizaciones-updated', syncQuotesCount);
    window.addEventListener('focus', syncQuotesCount);
    return () => {
      window.removeEventListener('aluminero:cotizaciones-updated', syncQuotesCount);
      window.removeEventListener('focus', syncQuotesCount);
    };
  }, []);

  const completeGoogleUserRegistration = useCallback(
    (user: FirebaseUser) => {
      const now = Date.now();
      saveLegalDisclaimerAccepted(true);
      setLegalAccepted(true);
      saveTermsAcceptedAt(now);

      const emailClean = (user.email || '').trim().toLowerCase();
      const emailPrefix = emailClean.split('@')[0] || 'Mi Taller';
      const resolvedNombre =
        taller.nombre?.trim() && taller.nombre !== 'Mi Taller de Aluminio'
          ? taller.nombre.trim()
          : user.displayName?.trim() || emailPrefix;
      const resolvedResponsable =
        taller.responsable?.trim() || user.displayName?.trim() || resolvedNombre;
      const resolvedEstado =
        normalizeEstadoMexico(pendingGoogleEstadoRef.current) ||
        normalizeEstadoMexico(taller.estado) ||
        '';
      pendingGoogleEstadoRef.current = '';
      const resolvedUbicacion =
        formatEstadoMunicipio(resolvedEstado, taller.municipio, taller.ubicacion) ||
        taller.ubicacion ||
        '';
      const nextTaller: TallerConfig = {
        ...taller,
        nombre: resolvedNombre,
        responsable: resolvedResponsable,
        correo: emailClean || taller.correo || '',
        estado: resolvedEstado,
        ubicacion: resolvedUbicacion,
        termsAcceptedAt: taller.termsAcceptedAt || now,
      };
      if (resolvedEstado) {
        setCloudProfileEstado(resolvedEstado);
      }
      saveTaller(nextTaller);
      setTaller(nextTaller);

      const savedProfile = saveRegisteredUserProfile({
        uid: user.uid,
        nombreCompleto: user.displayName?.trim() || resolvedNombre,
        correo: emailClean || nextTaller.correo || '',
        authProvider: 'google',
        registeredAt: registeredUserProfile?.registeredAt || now,
        termsAcceptedAt: nextTaller.termsAcceptedAt || now,
      });
      setRegisteredUserProfile(savedProfile);

      void syncUsuarioToCloud({
        uid: user.uid,
        nombreCompleto: savedProfile.nombreCompleto,
        correo: savedProfile.correo,
        tallerNombre: nextTaller.nombre,
        telefono: nextTaller.tel || '',
        estado: nextTaller.estado || '',
        municipio: nextTaller.municipio || '',
        ubicacion: nextTaller.ubicacion || '',
        deviceId,
        authProvider: 'google',
        plan: proActive ? 'pro' : 'gratis',
        termsAccepted: true,
        termsAcceptedAt: savedProfile.termsAcceptedAt,
        recordSession: true,
      });

      void syncTallerProfileToCloud({
        deviceId,
        nombre: nextTaller.nombre,
        responsable: nextTaller.responsable || nextTaller.nombre,
        tel: nextTaller.tel || '',
        estado: nextTaller.estado || '',
        municipio: nextTaller.municipio || '',
        ubicacion: nextTaller.ubicacion || '',
        banco: nextTaller.banco || '',
        titularCuenta: nextTaller.titularCuenta || '',
        clabeTarjeta: nextTaller.clabeTarjeta || '',
        clienteDefault: nextTaller.clienteDefault || '',
        termsAcceptedAt: nextTaller.termsAcceptedAt || now,
        preferredTheme: resolvedTheme,
        preferredSkin: skin,
        preferredSkinVariant: normalizeSkinVariantForSkin(skin, skinVariant),
      });

      void syncDeviceToCloud({
        deviceId,
        cliente: nextTaller.nombre,
        tallerNombre: nextTaller.nombre,
        tallerResponsable: nextTaller.responsable || nextTaller.nombre,
        tallerWhatsapp: nextTaller.tel || '',
        estado: nextTaller.estado || '',
        municipio: nextTaller.municipio || '',
        ubicacion: nextTaller.ubicacion || '',
        termsAcceptedAt: nextTaller.termsAcceptedAt || now,
        deviceLabel: detectDeviceLabel(),
        eventType: 'open',
        minutesDelta: 0,
        licencia: licenciaRef.current,
      });

      if (
        referredById &&
        referredById.trim().toUpperCase() !== deviceId.trim().toUpperCase()
      ) {
        const normRef = referredById.trim().toUpperCase();
        const normDev = deviceId.trim().toUpperCase();
        const alreadyLogged = loadReferralHistory().some(
          (r) =>
            r.referrerId.trim().toUpperCase() === normRef &&
            r.referredDeviceId.trim().toUpperCase() === normDev
        );
        if (!alreadyLogged) {
          const updatedRefs = addReferralHistoryRecord({
            referrerId: referredById,
            referredDeviceId: deviceId,
            referredName: nextTaller.nombre || emailPrefix,
            planCode: 'REG',
            planLabel: 'Registro gratis',
            amountLabel: '$0 MXN',
          });
          setReferralHistory(updatedRefs);
        }
      }
    },
    [deviceId, taller, resolvedTheme, skin, skinVariant, proActive, registeredUserProfile?.registeredAt, referredById]
  );

  // Al abrir la app con un usuario ya registrado, registra automáticamente la sesión en Firestore (`usuarios`)
  const startupUsuarioSessionSyncedRef = useRef(false);
  useEffect(() => {
    if (startupUsuarioSessionSyncedRef.current) return;
    if (!isUserRegisteredAndAccepted) return;
    startupUsuarioSessionSyncedRef.current = true;
    const uid =
      firebaseUser?.uid ||
      registeredUserProfile?.uid ||
      deviceId;
    const nombreCompleto =
      firebaseUser?.displayName?.trim() ||
      registeredUserProfile?.nombreCompleto ||
      taller.responsable?.trim() ||
      taller.nombre?.trim() ||
      'Usuario Aluminero Pro';
    const correo =
      firebaseUser?.email?.trim().toLowerCase() ||
      registeredUserProfile?.correo ||
      taller.correo ||
      '';
    const authProvider: 'google' | 'manual' =
      firebaseUser ? 'google' : registeredUserProfile?.authProvider || 'manual';

    void syncUsuarioToCloud({
      uid,
      nombreCompleto,
      correo,
      tallerNombre: taller.nombre || nombreCompleto,
      telefono: taller.tel || '',
      estado: taller.estado || '',
      municipio: taller.municipio || '',
      ubicacion: taller.ubicacion || '',
      deviceId,
      authProvider,
      plan: proActive ? 'pro' : 'gratis',
      termsAccepted: true,
      termsAcceptedAt:
        registeredUserProfile?.termsAcceptedAt || taller.termsAcceptedAt || Date.now(),
      recordSession: true,
    });
  }, [
    isUserRegisteredAndAccepted,
    firebaseUser,
    registeredUserProfile,
    deviceId,
    taller.nombre,
    taller.responsable,
    taller.correo,
    taller.tel,
    taller.estado,
    taller.municipio,
    taller.ubicacion,
    taller.termsAcceptedAt,
    proActive,
  ]);

  const completeGoogleUserRef = useRef(completeGoogleUserRegistration);
  completeGoogleUserRef.current = completeGoogleUserRegistration;
  const executeActiveToolRef = useRef(executeActiveTool);
  executeActiveToolRef.current = executeActiveTool;

  // Sincronización reactiva del estado de autenticación con Google (incluyendo retorno de signInWithRedirect)
  useEffect(() => {
    const unsub = subscribeFirebaseAuth((user) => {
      try {
        setFirebaseUser(user);
        if (user) {
          setGoogleAuthError(null);
        }
      } catch (err) {
        console.warn('[Aluminero Pro] Error controlado en listener Firebase Auth:', err);
      }
    });
    void consumeGoogleRedirectResult()
      .then((result) => {
        if (!result) return;
        if (result.status === 'signed_in') {
          setFirebaseUser(result.user);
          setGoogleAuthError(null);
          completeGoogleUserRef.current(result.user);
          showToast(
            `Conectado en Nube${result.user.email ? `: ${result.user.email}` : ''}`,
            true
          );
          try {
            const pendingTool = window.sessionStorage.getItem('ap_pending_google_tool') as
              | 'levantamiento'
              | 'hoja'
              | 'modulacion'
              | 'vidrio'
              | 'trabajo-ventanas'
              | 'trabajo-puertas'
              | null;
            if (pendingTool) {
              window.sessionStorage.removeItem('ap_pending_google_tool');
              setUnifiedGateTarget(null);
              executeActiveToolRef.current(pendingTool);
            }
          } catch {
            // ignore
          }
        } else if (result.status === 'error') {
          const detailed = result.code ? `[${result.code}] ${result.message}` : result.message;
          setGoogleAuthError(detailed);
          showToast(detailed);
        }
      })
      .catch((err) => {
        console.warn('[Aluminero Pro] Error controlado en consumeGoogleRedirectResult:', err);
      });
    return () => unsub();
  }, []);

  // Suscripción reactiva a la cola persistente de cotizaciones offline
  useEffect(() => {
    const refreshQueue = () => setOfflineSyncQueue(loadOfflineCotizacionesQueue());
    refreshQueue();
    window.addEventListener(OFFLINE_SYNC_QUEUE_EVENT, refreshQueue);
    window.addEventListener('storage', refreshQueue);
    return () => {
      window.removeEventListener(OFFLINE_SYNC_QUEUE_EVENT, refreshQueue);
      window.removeEventListener('storage', refreshQueue);
    };
  }, []);

  const lastAutoOfflineFlushAtRef = useRef<number>(0);

  const handleFlushOfflineCotizacionesQueue = async (opts?: {
    manual?: boolean;
    silentIfUnlinked?: boolean;
  }) => {
    if (syncingOfflineQueueRef.current) return;
    const pending = loadOfflineCotizacionesQueue();
    if (pending.length === 0) {
      if (opts?.manual) {
        showToast('Todas tus cotizaciones ya están sincronizadas', true);
      }
      return;
    }

    const offlineNow = !isOnline || (typeof navigator !== 'undefined' && !navigator.onLine);
    if (offlineNow) {
      if (opts?.manual) {
        showToast(
          `Sin conexión a internet · ${pending.length} cotización(es) permanecen en cola persistente`
        );
      }
      return;
    }

    syncingOfflineQueueRef.current = true;
    setSyncingOfflineQueue(true);
    try {
      const result = await flushOfflineCotizacionesQueue(async (items) => {
        const syncedKeys: string[] = [];
        const dropKeys: string[] = [];
        let sawOffline = false;
        let sawPermissionError = false;
        let lastErr = '';

        const savedQuotes = loadCotizacionesGuardadas();
        const localInteractiveMap = loadLocalPresupuestosInteractivos();
        let updatedSavedQuotes = false;
        const nextSavedQuotes = [...savedQuotes];

        for (const item of items) {
          const cleanItemFolio = String(item.folio || '').trim().replace(/^#+/, '').toUpperCase();
          const quoteIdx = nextSavedQuotes.findIndex(
            (q) =>
              (item.cotizacionId && q.id === item.cotizacionId) ||
              (cleanItemFolio &&
                String(q.folio || '').trim().replace(/^#+/, '').toUpperCase() === cleanItemFolio)
          );
          const matchedQuote = quoteIdx >= 0 ? nextSavedQuotes[quoteIdx] : null;

          // If it's a draft-only item or the quote was deleted locally, clear it cleanly
          if (item.action === 'save_hoja_draft' || (!matchedQuote && !cleanItemFolio)) {
            syncedKeys.push(item.key);
            continue;
          }

          let interactiveDoc: PresupuestoInteractivoDoc | null =
            (matchedQuote?.presupuestoInteractivoId
              ? localInteractiveMap[matchedQuote.presupuestoInteractivoId]
              : null) ||
            (cleanItemFolio
              ? Object.values(localInteractiveMap).find(
                  (d) =>
                    String(d.folio || '').trim().replace(/^#+/, '').toUpperCase() ===
                    cleanItemFolio
                ) || null
              : null);

          if (!interactiveDoc && matchedQuote) {
            interactiveDoc = buildPresupuestoInteractivoFromCotizacionGuardada({
              cotizacion: matchedQuote,
              taller,
              deviceId,
              ownerUid: auth.currentUser?.uid,
            });
            saveLocalPresupuestoInteractivo(interactiveDoc);
          }

          if (!interactiveDoc) {
            // Stale queue entry referencing a quote that no longer exists locally
            dropKeys.push(item.key);
            continue;
          }

          const pubRes = await publishPresupuestoInteractivoCloudDetailed({
            ...interactiveDoc,
            deviceId: interactiveDoc.deviceId || deviceId,
            ownerUid: interactiveDoc.ownerUid || auth.currentUser?.uid,
          });

          if (pubRes.ok) {
            syncedKeys.push(item.key);
            if (matchedQuote && quoteIdx >= 0 && pubRes.docId && !matchedQuote.presupuestoInteractivoId) {
              nextSavedQuotes[quoteIdx] = {
                ...matchedQuote,
                presupuestoInteractivoId: pubRes.docId,
              };
              updatedSavedQuotes = true;
            }
          } else if (pubRes.offline) {
            sawOffline = true;
            lastErr = pubRes.error || 'Sin conexión a internet';
          } else if (pubRes.permissionDenied) {
            // Trap permission errors cleanly so the queue never gets stuck in an infinite loop
            sawPermissionError = true;
            dropKeys.push(item.key);
            lastErr = pubRes.error || 'Permisos insuficientes en Firestore';
          } else if (item.attempts >= 2) {
            dropKeys.push(item.key);
            lastErr = pubRes.error || 'No se pudo subir esta cotización';
          } else {
            lastErr = pubRes.error || 'Error temporal al sincronizar con Firestore';
          }
        }

        if (updatedSavedQuotes) {
          saveCotizacionesGuardadas(nextSavedQuotes);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
          }
        }

        // Also sync CloudAccount backup if the user has an active backup session
        const curSession = cloudAccountSessionRef.current;
        if (curSession && !sawOffline) {
          try {
            const res = await uploadCloudAccountBackup({
              email: curSession.email,
              sessionToken: curSession.sessionToken,
              deviceId,
              licencia: licenciaRef.current,
              backup: buildCurrentCloudBackup(),
            });
            if (res.sessionExpired) {
              handleRemoteSessionClosed();
            } else if (res.ok) {
              const ts = res.updatedAt || Date.now();
              setCloudAccountSession((prev) =>
                prev && prev.sessionToken === curSession.sessionToken
                  ? { ...prev, lastBackedUpAt: ts }
                  : prev
              );
            }
          } catch {
            // Backup failure must not block or loop Firestore quote sync
          }
        }

        const allHandled = syncedKeys.length + dropKeys.length >= items.length;
        return {
          ok: allHandled && !sawOffline,
          syncedKeys,
          dropKeys,
          offline: sawOffline,
          permissionDenied: sawPermissionError,
          error: lastErr || undefined,
        };
      });

      setOfflineSyncQueue(loadOfflineCotizacionesQueue());
      if (result.flushedCount > 0) {
        showToast(
          `✓ ${result.flushedCount} cotización(es) sincronizada(s) en Firestore`,
          true
        );
      } else if (result.permissionDenied && opts?.manual) {
        showToast(
          'Cola liberada · Inicia sesión con tu cuenta para respaldar nuevas cotizaciones en la nube'
        );
      } else if (result.ok && opts?.manual) {
        showToast('Cola offline sincronizada correctamente', true);
      } else if (!result.ok && opts?.manual) {
        showToast(result.error || 'No se pudo sincronizar la cola en este momento');
      }
    } finally {
      syncingOfflineQueueRef.current = false;
      setSyncingOfflineQueue(false);
    }
  };

  // Vacía automáticamente la cola persistente al recuperar internet o al iniciar sesión
  useEffect(() => {
    if (!isOnline) return;
    if (offlineSyncQueue.length === 0) return;
    const now = Date.now();
    if (now - lastAutoOfflineFlushAtRef.current < 4000) return;
    const timer = window.setTimeout(() => {
      lastAutoOfflineFlushAtRef.current = Date.now();
      void handleFlushOfflineCotizacionesQueue({ silentIfUnlinked: true });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [isOnline, offlineSyncQueue.length, cloudAccountSession?.sessionToken, firebaseUser?.uid]);

  const handleConnectGoogle = (preselectedEstado?: string) => {
    if (googleAuthLoading) return;
    const normPreEstado = normalizeEstadoMexico(preselectedEstado);
    if (normPreEstado) {
      pendingGoogleEstadoRef.current = normPreEstado;
    }
    if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      const msg = 'Sin conexión a internet para conectar con Google. Revisa tu red e intenta de nuevo.';
      setGoogleAuthError(msg);
      showToast(msg);
      return;
    }

    if (unifiedGateTarget?.tool) {
      try {
        window.sessionStorage.setItem('ap_pending_google_tool', unifiedGateTarget.tool);
      } catch {
        // ignore
      }
    }

    // Invocar signInWithPopup de forma 100% sincrónica directamente en el gesto de clic
    // (sin ningún async/await previo) para evitar bloqueos de ventana emergente en móviles.
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const popupPromise = signInWithPopup(auth, provider);

    setGoogleAuthLoading(true);
    setGoogleAuthError(null);

    void popupPromise
      .then(async (cred) => {
        const signedUser = cred.user;
        // Actualizar de inmediato el estado del usuario en pantalla ("● Nube Conectada" + correo)
        setFirebaseUser(signedUser);
        setCloudConnected(true);
        setGoogleAuthError(null);
        completeGoogleUserRegistration(signedUser);
        showToast(
          `● Nube Conectada${signedUser.email ? `: ${signedUser.email}` : ''}`,
          true
        );

        // Optimización v1.0.68: no escanear la colección /devices al iniciar sesión con Google.
        // Los registros de administración se consultan únicamente bajo demanda desde "Actualizar Nube".

        if (!hasFullAccess && !proActive && !promoColegaUsage.promo_colega_usada) {
          handleActivateWelcome3DaysTrial();
        }
        if (unifiedGateTarget?.tool) {
          const targetTool = unifiedGateTarget.tool;
          setUnifiedGateTarget(null);
          try {
            window.sessionStorage.removeItem('ap_pending_google_tool');
          } catch {
            // ignore
          }
          executeActiveTool(targetTool);
        }
        if (loadOfflineCotizacionesQueue().length > 0 && cloudAccountSessionRef.current) {
          void handleFlushOfflineCotizacionesQueue({ silentIfUnlinked: true });
        }
      })
      .catch(async (popupErr) => {
        const code = extractFirebaseAuthCode(popupErr);
        // Usar signInWithRedirect ÚNICAMENTE como respaldo si el error es exactamente auth/popup-blocked
        if (code === 'auth/popup-blocked') {
          try {
            showToast('Ventana emergente bloqueada. Redirigiendo a Google...');
            await signInWithRedirect(auth, provider);
            return;
          } catch (redirectErr) {
            const redInfo = formatFirebaseAuthError(redirectErr);
            const detailed = redInfo.code ? `[${redInfo.code}] ${redInfo.message}` : redInfo.message;
            setGoogleAuthError(detailed);
            showToast(detailed);
            return;
          }
        }
        const info = formatFirebaseAuthError(popupErr);
        const detailed = info.code ? `[${info.code}] ${info.message}` : info.message;
        setGoogleAuthError(detailed);
        showToast(detailed);
      })
      .finally(() => {
        setGoogleAuthLoading(false);
      });
  };

  const handleDisconnectGoogle = async () => {
    if (googleAuthLoading) return;
    setGoogleAuthLoading(true);
    setGoogleAuthError(null);
    try {
      await signOutFirebase();
      setFirebaseUser(null);
      showToast('Sesión de Google desconectada');
    } catch {
      showToast('No se pudo cerrar la sesión de Google');
    } finally {
      setGoogleAuthLoading(false);
    }
  };

  const handleSetHojaProyectoFromLev = useCallback(
    (cliente: string, telefono?: string, direccion?: string) => {
      const clean = String(cliente || '').trim();
      const tel = String(telefono || '').trim();
      const dir = String(direccion || '').trim();
      if (!clean) return;
      overwriteHojaProyectoInStorage(clean);
      setHoja((prev) => {
        const next: HojaState = {
          ...prev,
          proyecto: clean,
          ...(tel ? { clienteTel: tel } : {}),
          ...(dir ? { clienteDir: dir } : {}),
        };
        saveHoja(next);
        return next;
      });
      setContratoCliente((prev) => ({
        ...prev,
        nombre: clean,
        ...(tel ? { telefono: tel } : {}),
        ...(dir ? { direccion: dir } : {}),
      }));
    },
    []
  );

  const commitBatchPartidasToHoja = useCallback(
    (
      mode: 'replace' | 'append',
      draft: LevantamientoDraft,
      partidas: PartidaObraExtended[],
      skippedProCount: number
    ) => {
      const norm = normalizeLevantamientoDraft(draft);
      const cli = norm.cliente.trim();
      const tel = (norm.telefono || '').trim();
      const dir = (norm.direccion || '').trim();
      if (cli) {
        upsertCliente({ nombre: cli, telefono: tel, direccion: dir });
      }
      setHoja((prev) => {
        const next: HojaState = {
          ...prev,
          proyecto: cli || prev.proyecto,
          clienteTel: tel || prev.clienteTel,
          clienteDir: dir || prev.clienteDir,
          partidas: mode === 'replace' ? partidas : [...prev.partidas, ...partidas],
        };
        saveHoja(next);
        return next;
      });
      setContratoCliente((prev) => ({
        ...prev,
        nombre: cli || prev.nombre,
        telefono: tel || prev.telefono,
        direccion: dir || prev.direccion,
      }));
      setPendingLevBatch(null);
      navigateTo('hoja');
      if (skippedProCount > 0) {
        showToast(
          `${partidas.length} partida(s) agregada(s). ${skippedProCount} pieza(s) PRO omitida(s) en versión gratuita.`,
          true
        );
      } else {
        showToast(`${partidas.length} partida(s) enviada(s) a Hoja de Cotización`, true);
      }
    },
    [navigateTo, showToast]
  );

  const handleBatchSendToHojaFromLev = useCallback(
    (rawDraft: LevantamientoDraft) => {
      const draft = normalizeLevantamientoDraft(rawDraft);
      const partidas: PartidaObraExtended[] = [];
      let skippedProCount = 0;

      for (const p of draft.piezas) {
        const dimCheck = validatePiezaDimensiones(p.anchoCm, p.altoCm);
        if (!dimCheck.valid) continue;
        const resolved = resolveLineaFromLevantamiento(p);
        const lineaCfg = LINEAS_CONFIG[resolved.linea];
        if (!lineaCfg) continue;

        const apertura =
          resolved.apertura || (lineaCfg.categoria === 'puertas' ? 'abatible' : 'corrediza');
        const qty = Math.max(1, Number(p.cant) || 1);
        const effectiveProActive = hasFullAccess || proActive || isProActive(licenciaRef.current);
        if (!effectiveProActive && (lineaCfg.pro || isFeatureProRequired(resolved.linea, apertura, qty))) {
          skippedProCount += 1;
          continue;
        }

        const color = resolveColorAluminioFromLevantamiento(p.colorAluminio);
        const { vidrio, relleno } = resolveVidrioFromLevantamiento(p.colorVidrio);
        const hojasInfo = resolveHojasFromLevantamiento(p, apertura);
        const pieceNotas = mergePiezaSpecsAndNotes(p);
        const pieceParams: TrabajoParams = {
          linea: resolved.linea,
          anchoCm: p.anchoCm,
          altoCm: p.altoCm,
          color,
          vidrio,
          relleno,
          hojas: hojasInfo.hojas,
          configuracionHojas: hojasInfo.configuracionHojas,
          apertura,
          sentidoPuerta: hojasInfo.sentidoPuerta || 'izq',
          puertaIntermedio: true,
          puertaEconomica: false,
          cancelEstilo: 'semilujo',
          invertido: false,
          cantidad: qty,
          ...(p.fijoSuperior?.activo ? { fijoSuperior: p.fijoSuperior } : {}),
          ...(p.fijoInferior?.activo ? { fijoInferior: p.fijoInferior } : {}),
          ...(p.fijoIzquierdo?.activo ? { fijoIzquierdo: p.fijoIzquierdo } : {}),
          ...(p.fijoDerecho?.activo ? { fijoDerecho: p.fijoDerecho } : {}),
          tolerancias: getToleranciasDefaultParaLinea(resolved.linea, taller.toleranciasPorLinea),
        };
        const pieceDespiece = calcularDespiece({
          ...pieceParams,
          ajusteDescuentos: taller.ajusteDescuentos,
        });
        const piecePrecioInput = taller.tarifasBase[resolved.linea] ?? lineaCfg.tarifaBaseDefault;
        const pieceCot = calcularCotizacion({
          linea: resolved.linea,
          anchoCm: p.anchoCm,
          altoCm: p.altoCm,
          color,
          vidrio,
          relleno,
          rellenoPrecioM2: getRellenoPrecioM2(relleno, taller.rellenoPreciosM2, vidrio),
          rellenoPreciosM2: taller.rellenoPreciosM2,
          ajustesColorPerfilPct: taller.ajustesColorPerfilPct,
          modoPrecio: 'perfiles',
          precioInput: piecePrecioInput,
          cantidad: qty,
          cobrarMinM2,
          incluirIva: false,
          extraPct: 0,
          descDistribuidorPct: taller.descDistribuidorPct,
          precioListaTramo: taller.precioListaTramo,
          utilidadManoObraPct: taller.utilidadManoObraPct,
          apertura,
          despiece: pieceDespiece,
          inventarioPreciosUnitarios: taller.inventarioPreciosUnitarios,
          herrajesPrecios: taller.herrajesPrecios,
        });

        partidas.push({
          id: `p-lev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          categoria: lineaCfg.categoria,
          linea: resolved.linea,
          area: p.area.trim() || 'General',
          etiqueta: hojasInfo.distribucionHojas
            ? `${p.tipo || 'Ventana'} (${hojasInfo.distribucionHojas})`
            : p.tipo || '',
          anchoCm: p.anchoCm,
          altoCm: p.altoCm,
          color,
          vidrio,
          relleno,
          hojas: hojasInfo.hojas,
          configuracionHojas: hojasInfo.configuracionHojas,
          apertura,
          sentidoPuerta: hojasInfo.sentidoPuerta || 'izq',
          puertaIntermedio: true,
          puertaEconomica: false,
          cancelEstilo: 'semilujo',
          invertido: false,
          cantidad: qty,
          modoPrecio: 'perfiles',
          precioInput: pieceCot.precioPorDespieceReal ?? pieceCot.totalFinal,
          cobrarMinM2,
          extraPct: 0,
          totalLinea: pieceCot.totalFinal,
          despiece: pieceDespiece,
          notas: pieceNotas || undefined,
          fotoDataUrl: sanitizePartidaFotoDataUrl(p.foto, p.origenEscanerIa),
          ...(p.origenEscanerIa ? { origenEscanerIa: true } : {}),
          ...(hojasInfo.distribucionHojas ? { distribucionHojas: hojasInfo.distribucionHojas } : {}),
          ...(p.fijoSuperior?.activo ? { fijoSuperior: p.fijoSuperior } : {}),
          ...(p.fijoInferior?.activo ? { fijoInferior: p.fijoInferior } : {}),
          ...(p.fijoIzquierdo?.activo ? { fijoIzquierdo: p.fijoIzquierdo } : {}),
          ...(p.fijoDerecho?.activo ? { fijoDerecho: p.fijoDerecho } : {}),
          ...(p.hojasDetalle && p.hojasDetalle.length > 0 ? { hojasDetalle: p.hojasDetalle } : {}),
        });
      }

      if (partidas.length === 0) {
        if (skippedProCount > 0) {
          showToast('Las piezas seleccionadas requieren Licencia PRO.');
          openGlobalModal('pro');
        } else {
          showToast('No se encontraron piezas válidas para enviar a la Hoja.');
        }
        return;
      }

      if (hoja.partidas.length > 0) {
        setPendingLevBatch({ draft, partidas, skippedProCount });
        openGlobalModal('levBatchConfirm');
      } else {
        commitBatchPartidasToHoja('replace', draft, partidas, skippedProCount);
      }
    },
    [
      cobrarMinM2,
      commitBatchPartidasToHoja,
      hoja.partidas.length,
      openGlobalModal,
      proActive,
      showToast,
      taller.ajusteDescuentos,
      taller.descDistribuidorPct,
      taller.herrajesPrecios,
      taller.inventarioPreciosUnitarios,
      taller.precioListaTramo,
      taller.rellenoPreciosM2,
      taller.tarifasBase,
      taller.toleranciasPorLinea,
      taller.utilidadManoObraPct,
    ]
  );

  const alumBridgeHandlerRef = useRef<{
    apply: (p: AlumBridgePayload) => void;
    setProyecto: (cliente: string) => void;
  }>({
    apply: () => {},
    setProyecto: () => {},
  });

  alumBridgeHandlerRef.current = {
    setProyecto: (cliente: string) => {
      handleSetHojaProyectoFromLev(cliente);
    },
    apply: (p: AlumBridgePayload) => {
      if (typeof p.cliente === 'string' && p.cliente.trim()) {
        handleSetHojaProyectoFromLev(p.cliente);
      }

      // 2) Salir siempre del modo 'Editando partida existente de la Hoja' y actualizar área/etiqueta de la pieza
      setEditingPartidaId(null);
      setAreaText(typeof p.area === 'string' ? p.area.trim() : '');
      setEtiquetaPieza(typeof p.etiqueta === 'string' ? p.etiqueta.trim() : '');

      if (p.destino === 'modulacion') {
        window.__alumModPending = p;
        window.dispatchEvent(new CustomEvent('alum-mod-apply'));
        if (currentViewRef.current === 'modulacion') {
          replaceNavFrame({ modStep: 5, modPaso5Tab: 'cortes' });
        } else {
          navigateTo('modulacion', { modStep: 5, modPaso5Tab: 'cortes' });
        }
        return;
      }

      const cfg = LINEAS_CONFIG[p.linea];
      if (!cfg) return;
      if (cfg.pro && !proActive) {
        openGlobalModal('pro');
        return;
      }
      handleSelectLinea(p.linea);
      setParams((prev) => ({
        ...prev,
        ...(p.marcaPerfil ? { marca: p.marcaPerfil } : {}),
        anchoCm: p.ancho,
        altoCm: p.alto,
        cantidad: p.cant,
        ...(p.apertura ? { apertura: p.apertura } : {}),
        ...(typeof p.hojas === 'number' && p.hojas >= 1 ? { hojas: p.hojas } : {}),
        configuracionHojas: p.configuracionHojas,
        ...(p.sentidoPuerta ? { sentidoPuerta: p.sentidoPuerta } : {}),
        ...(p.color ? { color: p.color } : {}),
        ...(p.vidrio ? { vidrio: p.vidrio } : {}),
        ...(p.relleno ? { relleno: p.relleno } : {}),
        fijoSuperior: p.fijoSuperior?.activo ? p.fijoSuperior : undefined,
        fijoInferior: p.fijoInferior?.activo ? p.fijoInferior : undefined,
        fijoIzquierdo: p.fijoIzquierdo?.activo ? p.fijoIzquierdo : undefined,
        fijoDerecho: p.fijoDerecho?.activo ? p.fijoDerecho : undefined,
      }));
      if (p.destino === 'cotizacion') {
        setModoPrecio('perfiles');
      }
      if (typeof p.notas === 'string') {
        setReferencia(p.notas);
      }
      const targetWorkTab = p.destino === 'cotizacion' ? 'cotizacion' : 'descuentos';
      if (currentViewRef.current === 'trabajo') {
        replaceNavFrame({ workTab: targetWorkTab });
      } else {
        navigateTo('trabajo', { workTab: targetWorkTab });
      }
    },
  };

  useEffect(() => {
    window.__alumBridge = {
      apply: (p: AlumBridgePayload) => alumBridgeHandlerRef.current.apply(p),
      setProyecto: (cliente: string) => alumBridgeHandlerRef.current.setProyecto(cliente),
    };
    return () => {
      delete window.__alumBridge;
    };
  }, []);

  const safeHojaPartidas = safeArray<PartidaObraExtended>(hoja?.partidas);
  const hojaPiezasCount = safeHojaPartidas.reduce(
    (acc, p) => acc + (p && Number.isFinite(Number(p.cantidad)) ? Number(p.cantidad) : 0),
    0
  );
  const hojaTotalAprox = useMemo(() => {
    const sub = safeHojaPartidas.reduce(
      (a, p) => a + (p && Number.isFinite(Number(p.totalLinea)) ? Number(p.totalLinea) : 0),
      0
    );
    const desc = sub * ((Number(hoja?.descuentoPct) || 0) / 100);
    const base = sub - desc;
    return hoja?.incluirIva ? base * 1.16 : base;
  }, [hoja, safeHojaPartidas]);

  const inventarioTramosTotal = round2(
    Object.values(safeRecord(inventario)).reduce<number>((acc, v) => acc + (Number(v) || 0), 0)
  );
  const hojasVidrioTotalCount = safeArray<HojaVidrioItem>(hojasVidrio).reduce(
    (acc, h) => acc + (h ? Math.max(0, Number(h.cantidad) || 0) : 0),
    0
  );

  const reminderSummary = useMemo(() => {
    const part = partitionCotizacionReminders(cotizacionReminders);
    return {
      dueCount: part.due.length,
      pendingCount: part.due.length + part.upcoming.length,
    };
  }, [cotizacionReminders]);

  const handleAddReminder = useCallback((rem: CotizacionReminder) => {
    setCotizacionReminders((prev) => [rem, ...prev.filter((r) => r.id !== rem.id)].slice(0, 100));
  }, []);

  const handleUpdateReminderStatus = useCallback(
    (id: string, status: CotizacionReminderStatus) => {
      setCotizacionReminders((prev) =>
        prev.map((r) => (r.id === id ? updateCotizacionReminderStatus(r, status) : r))
      );
      showToast(
        status === 'aprobada'
          ? 'Cotización marcada como aprobada'
          : status === 'seguimiento'
            ? 'Seguimiento marcado como atendido'
            : 'Recordatorio actualizado',
        true
      );
    },
    [showToast]
  );

  const handleSnoozeReminder = useCallback(
    (id: string) => {
      setCotizacionReminders((prev) =>
        prev.map((r) => (r.id === id ? snoozeCotizacionReminder(r) : r))
      );
      showToast('Recordatorio pospuesto 1 día', true);
    },
    [showToast]
  );

  const handleDeleteReminder = useCallback(
    (id: string) => {
      setCotizacionReminders((prev) => prev.filter((r) => r.id !== id));
      showToast('Recordatorio eliminado');
    },
    [showToast]
  );

  const handleRequestPushPermission = useCallback(async () => {
    const perm = await requestPushNotificationPermission();
    setPushPermission(getNotificationCapability().permission);
    if (perm === 'granted') {
      await getReadyServiceWorkerRegistration();
      await subscribeBrowserPushOptional(deviceId);
    }
    return perm;
  }, [deviceId]);

  const handleNotifyReminderNow = useCallback(
    async (rem: CotizacionReminder) => {
      const res = await dispatchQuoteReminderNotification(rem);
      if (res.ok) {
        setCotizacionReminders((prev) =>
          prev.map((r) => (r.id === rem.id ? markReminderNotified(r) : r))
        );
        showToast(
          res.via === 'service-worker'
            ? `Notificación enviada vía Service Worker para "${rem.proyecto}"`
            : `Notificación enviada para "${rem.proyecto}"`,
          true
        );
      } else {
        showToast(res.error || 'No se pudo enviar la notificación');
      }
    },
    [showToast]
  );

  const handleTestPushNotification = useCallback(async () => {
    const sampleRes = createCotizacionReminder({
      id: 'test-sw-push',
      proyecto: hoja.proyecto.trim() || taller.nombre || 'Cotización de prueba',
      total: hojaTotalAprox > 0 ? hojaTotalAprox : 4850,
      partidasCount: hojaPiezasCount > 0 ? hojaPiezasCount : 2,
      nota: 'Prueba de notificación push Service Worker',
      dueAt: Date.now(),
    });
    if (!sampleRes.ok) return;
    const res = await dispatchQuoteReminderNotification(sampleRes.reminder);
    if (res.ok) {
      showToast('Notificación de prueba enviada por Service Worker', true);
    } else {
      showToast(res.error || 'Activa los permisos de notificación primero');
    }
  }, [hoja.proyecto, hojaPiezasCount, hojaTotalAprox, showToast, taller.nombre]);

  const handleScheduleHistorialReminder = useCallback(
    (item: HistorialItem) => {
      const created = createCotizacionReminder({
        proyecto: item.referencia,
        total: item.total,
        partidasCount: item.cantidad,
        nota: `${LINEAS_CONFIG[item.linea]?.nombre || item.linea} · ${item.anchoCm}×${item.altoCm} cm`,
        dueAt: computeReminderDueAt('24h'),
      });
      if (!created.ok) {
        showToast(created.error);
        return;
      }
      handleAddReminder(created.reminder);
      const cap = getNotificationCapability();
      setPushPermission(cap.permission);
      if (cap.supported && cap.permission !== 'granted') {
        setHighlightedReminderId(created.reminder.id);
        openGlobalModal('reminders');
        showToast(
          `Seguimiento programado para "${item.referencia}". Activa las notificaciones Push para recibir el aviso.`
        );
      } else {
        showToast(`Seguimiento en 24 h programado para "${item.referencia}"`, true);
      }
    },
    [handleAddReminder, openGlobalModal, showToast]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const paramsUrl = new URLSearchParams(window.location.search);
    const remId = paramsUrl.get('reminderId');
    const remAction = paramsUrl.get('reminderAction');
    const viewParam = paramsUrl.get('view');

    if (remAction === 'snooze-1d' && remId) {
      handleSnoozeReminder(remId);
    } else if (viewParam === 'hoja' || remId) {
      if (remId) setHighlightedReminderId(remId);
      if (proActive) {
        navigateTo('hoja');
      } else {
        openGlobalModal('reminders');
      }
    }

    if (isRunningInIframe() || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; action?: string; reminderId?: string } | null;
      if (!data || data.type !== 'SW_REMINDER_ACTION') return;
      if (data.action === 'snooze-1d' && data.reminderId) {
        handleSnoozeReminder(data.reminderId);
        return;
      }
      if (data.reminderId) {
        setHighlightedReminderId(data.reminderId);
      }
      if (proActive) {
        navigateTo('hoja');
      } else {
        openGlobalModal('reminders');
      }
      showToast('Abriendo seguimiento de cotización pendiente', true);
    };

    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, [handleSnoozeReminder, navigateTo, openGlobalModal, proActive, showToast]);

  // Monitoreo interactivo de actualizaciones del Service Worker usando navigator.serviceWorker.ready
  useEffect(() => {
    if (
      isRunningInIframe() ||
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !/^https?:$/i.test(window.location.protocol)
    ) {
      return;
    }

    let cancelled = false;
    let activeRegistration: ServiceWorkerRegistration | null = null;
    let detachUpdateFound: (() => void) | null = null;

    const notifyWaitingWorker = (worker: ServiceWorker | null | undefined) => {
      if (cancelled || !worker) return;
      setSwWaitingWorker(worker);
    };

    const bindRegistration = (reg: ServiceWorkerRegistration) => {
      if (cancelled) return;
      activeRegistration = reg;

      if (reg.waiting) {
        notifyWaitingWorker(reg.waiting);
      }

      const onUpdateFound = () => {
        const installing = reg.installing;
        if (!installing) return;
        const onStateChange = () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            notifyWaitingWorker(reg.waiting || installing);
          }
        };
        installing.addEventListener('statechange', onStateChange);
      };

      reg.addEventListener('updatefound', onUpdateFound);
      detachUpdateFound = () => {
        reg.removeEventListener('updatefound', onUpdateFound);
      };
    };

    let hadControllerAtMount = Boolean(navigator.serviceWorker.controller);

    const triggerAutoReload = () => {
      if (swReloadingRef.current) return;
      try {
        const now = Date.now();
        const last = Number(sessionStorage.getItem('aluminero_sw_auto_reload_ts') || '0');
        if (last && now - last < 5000 && !swUserRequestedUpdateRef.current) return;
        sessionStorage.setItem('aluminero_sw_auto_reload_ts', String(now));
      } catch {
        // ignore storage errors
      }
      swReloadingRef.current = true;
      window.location.reload();
    };

    const onControllerChange = () => {
      if (!hadControllerAtMount && !swUserRequestedUpdateRef.current) {
        hadControllerAtMount = true;
        return;
      }
      triggerAutoReload();
    };

    const onSwActivatedMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object' || data.type !== 'SW_ACTIVATED') return;
      const activatedVersion = typeof data.version === 'string' ? data.version.trim() : '';
      if (activatedVersion && activatedVersion !== APP_VERSION) {
        triggerAutoReload();
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    navigator.serviceWorker.addEventListener('message', onSwActivatedMessage);

    // Purgar cachés antiguas al actualizar versión (v1.0.63+) para forzar recursos y catálogo frescos en dispositivos
    try {
      const lastRecordedVersion = localStorage.getItem('aluminero_last_app_version_v1');
      if (lastRecordedVersion !== APP_VERSION) {
        const expectedCacheName = `alumineropro-v${APP_VERSION}`;
        if ('caches' in window) {
          window.caches
            .keys()
            .then((keys) =>
              Promise.all(
                keys
                  .filter(
                    (key) =>
                      key !== expectedCacheName &&
                      (key.startsWith('alumineropro-') || key.startsWith('aluminero-pro-'))
                  )
                  .map((key) => window.caches.delete(key))
              )
            )
            .catch(() => {});
        }
        try {
          navigator.serviceWorker.controller?.postMessage({ type: 'PURGE_OLD_CACHES' });
        } catch {
          // ignore postMessage errors
        }
        try {
          localStorage.removeItem('alumpro_catalog_global_cache_v1');
          localStorage.removeItem('alumpro_catalog_version');
        } catch {
          // ignore storage cleanup errors
        }
        localStorage.setItem('aluminero_last_app_version_v1', APP_VERSION);
      }
    } catch {
      // ignore storage errors
    }

    // Asegurar registro del SW actualizado y monitorear mediante navigator.serviceWorker.ready
    const targetSwUrl = `/sw.js?v=${encodeURIComponent(APP_VERSION)}`;
    navigator.serviceWorker
      .getRegistration('/')
      .then((existing) => {
        const activeScriptUrl =
          existing?.active?.scriptURL || existing?.waiting?.scriptURL || existing?.installing?.scriptURL || '';
        const needsVersionedRegister = !existing || !activeScriptUrl.includes(`v=${APP_VERSION}`);
        if (needsVersionedRegister && !cancelled) {
          return navigator.serviceWorker
            .register(targetSwUrl, {
              scope: '/',
              updateViaCache: 'none',
            })
            .then((reg) => {
              if (reg?.waiting) {
                try {
                  reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                } catch {
                  // ignore postMessage errors
                }
              }
              reg?.update().catch(() => {});
              return reg;
            })
            .catch(() => existing);
        }
        if (existing?.waiting) {
          try {
            existing.waiting.postMessage({ type: 'SKIP_WAITING' });
          } catch {
            // ignore postMessage errors
          }
        }
        existing?.update().catch(() => {});
        return existing;
      })
      .catch(() => undefined);

    navigator.serviceWorker.ready
      .then((registration) => {
        if (cancelled) return;
        bindRegistration(registration);
        registration.update().catch(() => {});
      })
      .catch(() => {});

    const triggerUpdateCheck = () => {
      if (cancelled || !activeRegistration) return;
      if (activeRegistration.waiting) {
        notifyWaitingWorker(activeRegistration.waiting);
      }
      activeRegistration.update().catch(() => {});
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') triggerUpdateCheck();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', triggerUpdateCheck);
    window.addEventListener('online', triggerUpdateCheck);

    return () => {
      cancelled = true;
      detachUpdateFound?.();
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      navigator.serviceWorker.removeEventListener('message', onSwActivatedMessage);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', triggerUpdateCheck);
      window.removeEventListener('online', triggerUpdateCheck);
    };
  }, []);

  // Reintentar automáticamente registros de usuario pendientes en Firestore cuando vuelva la conexión
  useEffect(() => {
    const flushPending = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void flushPendingCloudDeviceSync(licenciaRef.current);
      void flushPendingCloudUsuarioSync();
    };
    flushPending();
    window.addEventListener('online', flushPending);
    return () => window.removeEventListener('online', flushPending);
  }, []);

  const handleApplyPwaUpdate = useCallback(() => {
    const waiting = swWaitingWorkerRef.current;
    swUserRequestedUpdateRef.current = true;
    setSwUpdateApplying(true);
    if (waiting) {
      try {
        waiting.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        window.location.reload();
        return;
      }
      window.setTimeout(() => {
        if (!swReloadingRef.current && waiting.state === 'activated') {
          swReloadingRef.current = true;
          window.location.reload();
        }
      }, 2500);
    } else {
      window.location.reload();
    }
  }, []);

  const handleDismissPwaUpdate = useCallback(() => {
    setSwUpdateDismissed(true);
  }, []);

  const screenTitleMap: Record<ScreenId, string> = {
    menu: 'Aluminero Pro',
    trabajo: (LINEAS_CONFIG[params.linea] || LINEAS_CONFIG['3']).nombre,
    hoja: 'Hoja de Cotización',
    cotizaciones: 'Historial de Cotizaciones',
    taller: 'Mi Taller y Precios',
    notas: 'Notas de Obra',
    modulacion: 'Modulación y Cortes',
    vidrio: 'Optimizador de Vidrio 2D',
    inventario: 'Mi Inventario de Taller',
    catalogo: 'Catálogo de Perfiles',
    videos: 'Video Tutoriales',
    proveedores: 'Portal de Proveedores',
    bolsa: 'Bolsa de Materiales',
    terminos: 'Términos y Condiciones',
    privacidad: 'Aviso de Privacidad',
    admin: 'Panel de Administrador',
  };

  const isInteractiveTutorialVisible = guidedTutorialAutoOpen || tutorialOpen;

  const handleCloseInteractiveTutorial = () => {
    saveGuidedTutorialSeen(true);
    setGuidedTutorialAutoOpen(false);
    if (tutorialOpen) requestBack();
  };

  const currentBackupPayload: AlumineroBackupPayload = {
    app: 'Aluminero Pro',
    version: 1,
    exportedAt: new Date().toISOString(),
    perfilFotos,
    notas,
    taller,
    formulas,
    inventario,
    inventarioHerrajes,
    sobrantes,
    hojasVidrio,
    obrasAprobadas,
    historial,
    sugerenciasWhatsapp,
    trabajosAntesDespues,
    recordatorios: cotizacionReminders,
    pagosTaller: safeBootRead(() => loadPagosTaller(), []),
    gastosTaller: safeBootRead(() => loadGastosTaller(), []),
  };

  if (sessionEnded) {
    return (
      <div
        id="view-session-ended"
        className={`min-h-screen w-full flex items-center justify-center p-5 ${
          resolvedTheme === 'light' ? 'bg-[#F1F5F9] text-slate-900' : 'bg-[#0B1120] text-slate-100'
        }`}
      >
        <div
          className={`w-full max-w-[400px] rounded-2xl border p-6 text-center shadow-2xl ${
            resolvedTheme === 'light'
              ? 'bg-white border-slate-200 text-slate-900'
              : 'bg-slate-900/95 border-slate-700 text-slate-100'
          }`}
        >
          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-400 flex items-center justify-center text-[26px]">
            ✓
          </div>
          <h1 className="m-0 text-[20px] font-extrabold">Sesión finalizada</h1>
          <p className="m-0 mt-2 text-[13.5px] opacity-80 leading-relaxed">
            Ya puedes cerrar la aplicación de forma segura. Tus datos de taller, inventario y cotizaciones quedan guardados en tu equipo.
          </p>
          <button
            type="button"
            id="btn-reenter-app"
            onClick={() => {
              setExitConfirmOpen(false);
              setSessionEnded(false);
            }}
            className="mt-5 w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[14px] cursor-pointer shadow-lg"
          >
            Volver a entrar
          </button>
        </div>
      </div>
    );
  }

  // Entrada libre en Modo Gratuito: sin pantallas previas bloqueantes al abrir la app.
  // El modal unificado 'Aviso Legal, Deslinde y Registro de Taller' se muestra únicamente
  // la primera vez que el usuario gratuito entra a Levantamiento Rápido, Hoja de Cotización u Optimizar Cortes.

  if (standaloneQuoteId) {
    if (standaloneQuoteDoc) {
      const belongsToCurrentWorkshop =
        !standaloneQuoteDoc.ownerUid ||
        (Boolean(firebaseUser?.uid) && standaloneQuoteDoc.ownerUid === firebaseUser?.uid) ||
        (Boolean(deviceId) &&
          (standaloneQuoteDoc.deviceId === deviceId ||
            standaloneQuoteDoc.ownerUid === `device_${deviceId}`)) ||
        (Boolean(taller?.nombre) &&
          (standaloneQuoteDoc?.tallerNombre ?? '').trim().toLowerCase() ===
            (taller?.nombre ?? '').trim().toLowerCase());
      const hydratedStandaloneDoc: PresupuestoInteractivoDoc =
        belongsToCurrentWorkshop &&
        !standaloneQuoteDoc.banco &&
        !standaloneQuoteDoc.titularCuenta &&
        !standaloneQuoteDoc.clabeTarjeta &&
        Boolean(
          (taller.banco || '').trim() ||
            (taller.titularCuenta || '').trim() ||
            (taller.clabeTarjeta || '').trim()
        )
          ? {
              ...standaloneQuoteDoc,
              banco: (taller.banco || '').trim() || undefined,
              titularCuenta: (taller.titularCuenta || '').trim() || undefined,
              clabeTarjeta: (taller.clabeTarjeta || '').trim() || undefined,
            }
          : standaloneQuoteDoc;
      return (
        <>
          <PresupuestoInteractivoView
            doc={hydratedStandaloneDoc}
            mode="standalone"
            onApproved={(updated) => {
              setStandaloneQuoteDoc(updated);
            }}
            onBackToApp={() => {
              setStandaloneQuoteId(null);
              setStandaloneQuoteDoc(null);
              if (!isRunningInIframe() && typeof window !== 'undefined') {
                try {
                  const url = new URL(window.location.href);
                  url.searchParams.delete('cot');
                  url.searchParams.delete('presupuesto');
                  url.searchParams.delete('p');
                  window.history.replaceState({}, '', url.toString());
                } catch {
                  // ignore history error
                }
              }
            }}
            onShowToast={showToast}
          />
          {toast && (
            <div
              role="status"
              aria-live="polite"
              className={`pointer-events-none fixed left-1/2 -translate-x-1/2 z-[10000] px-4 py-2.5 rounded-xl text-[13.5px] font-bold shadow-2xl max-w-[90vw] text-center ${
                toast.topSuccess
                  ? 'top-4 bg-emerald-600 text-white border border-emerald-400/60 toast-slide-down'
                  : 'bottom-6 bg-slate-900/95 text-white border border-slate-700'
              }`}
            >
              {toast.msg}
            </div>
          )}
        </>
      );
    }
    return (
      <div className="min-h-screen w-full bg-slate-950 text-white flex items-center justify-center p-5">
        <div className="max-w-[420px] w-full rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center space-y-3 shadow-2xl">
          <h1 className="m-0 text-[18px] font-black">
            {standaloneQuoteLoading ? 'Cargando presupuesto interactivo...' : 'Presupuesto no encontrado'}
          </h1>
          <p className="m-0 text-[13px] text-slate-300">
            {standaloneQuoteLoading
              ? 'Obteniendo los detalles de tu cotización y datos para transferencia.'
              : 'Este enlace pudo haber caducado o estar incompleto. Solicita un nuevo enlace al taller.'}
          </p>
          {!standaloneQuoteLoading && (
            <button
              type="button"
              onClick={() => setStandaloneQuoteId(null)}
              className="mt-2 min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[13px] cursor-pointer"
            >
              Abrir Aluminero Pro
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative min-h-screen w-full max-w-[100vw] overflow-x-hidden box-border transition-colors ${
        resolvedTheme === 'light'
          ? 'bg-[#F1F5F9] text-slate-900'
          : skin !== 'basica'
            ? 'bg-transparent text-slate-100'
            : 'bg-[#0B1120] text-slate-100'
      }`}
    >
      {skin === 'navidena' && (
        <div className="navidena-snow-overlay" aria-hidden="true">
          {NAVIDENA_SNOW_FLAKES.map((flake, idx) => (
            <span
              key={`snow-${idx}`}
              className="navidena-snow-flake"
              style={
                {
                  left: flake.left,
                  width: `${flake.size}px`,
                  height: `${flake.size}px`,
                  animationDuration: flake.duration,
                  animationDelay: flake.delay,
                  '--snow-drift': flake.drift,
                } as React.CSSProperties
              }
            />
          ))}
          {NAVIDENA_TWINKLES.map((tw, idx) => (
            <span
              key={`twinkle-${idx}`}
              className="navidena-twinkle"
              style={{
                left: tw.left,
                top: tw.top,
                width: `${tw.size}px`,
                height: `${tw.size}px`,
                animationDelay: tw.delay,
              }}
            />
          ))}
        </div>
      )}
      <TopBar
        currentView={currentView}
        title={screenTitleMap[currentView]}
        proActive={proActive}
        hasFullAccess={hasFullAccess}
        planBadgeText={fullAccess.badgeText}
        licencia={effectiveLicencia}
        trialExpiresAt={trialExpiresAt}
        theme={resolvedTheme}
        isOnline={isOnline}
        pendingSyncCount={offlineSyncQueue.length}
        syncingOfflineQueue={syncingOfflineQueue}
        unreadMessagesCount={unreadAdminMessages.length}
        onBack={requestBack}
        onGoHome={goHome}
        onOpenPro={() => openGlobalModal('pro')}
        onOpenDrawer={() => openGlobalModal('drawer')}
        onOpenCalculadora={() => openGlobalModal('calculadora')}
        onToggleTheme={handleToggleTheme}
        onRequestExit={() => setExitConfirmOpen(true)}
        onClickOfflineStatus={() => {
          if (!isOnline) {
            showToast(
              offlineSyncQueue.length > 0
                ? `Modo sin internet activo · ${offlineSyncQueue.length} cotización(es) en cola para sincronizar`
                : 'Modo sin internet activo · Tus cotizaciones se guardan localmente y se sincronizarán al volver la red'
            );
          } else if (offlineSyncQueue.length > 0) {
            void handleFlushOfflineCotizacionesQueue({ manual: true });
          }
        }}
        onOpenMessages={() => {
          if (currentView !== 'menu') goHome();
          if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />

      <main
        className={`w-full ${
          displayedView === 'admin' ? 'max-w-[1440px] px-4 sm:px-6 lg:px-8' : 'max-w-[1120px] px-3 sm:px-4'
        } mx-auto pt-5 pb-6 box-border overflow-x-hidden`}
      >
        {!isOnline ? (
          <div
            id="offline-banner"
            role="status"
            aria-live="polite"
            className="mb-3 px-3.5 py-2.5 rounded-xl border border-rose-400 bg-rose-100 text-rose-950 dark:border-rose-400/70 dark:bg-rose-600/20 dark:text-rose-100 text-[12px] font-bold flex flex-wrap items-center justify-between gap-2 shadow-sm"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-rose-600 dark:bg-rose-400 shrink-0" aria-hidden="true" />
              <span>
                Sin conexión a internet · Modo offline activo.{' '}
                {offlineSyncQueue.length > 0
                  ? `${offlineSyncQueue.length} cotización(es) en cola persistente para sincronizar automáticamente al reconectar.`
                  : 'Tus cálculos, cotizaciones e inventario siguen guardándose localmente.'}
              </span>
            </div>
          </div>
        ) : offlineSyncQueue.length > 0 ? (
          <div
            id="offline-pending-sync-banner"
            role="status"
            aria-live="polite"
            className="mb-3 px-3.5 py-2.5 rounded-xl border border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-400/70 dark:bg-amber-500/20 dark:text-amber-100 text-[12px] font-bold flex flex-wrap items-center justify-between gap-2 shadow-sm"
          >
            <span>
              {syncingOfflineQueue
                ? `Sincronizando ${offlineSyncQueue.length} cotización(es) guardada(s) sin conexión...`
                : `Conexión restablecida · ${offlineSyncQueue.length} cotización(es) pendiente(s) de sincronizar en la nube.`}
            </span>
            <button
              type="button"
              id="btn-retry-offline-sync"
              disabled={syncingOfflineQueue}
              onClick={() => void handleFlushOfflineCotizacionesQueue({ manual: true })}
              className="px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11.5px] font-extrabold cursor-pointer disabled:opacity-60 shrink-0"
            >
              {syncingOfflineQueue ? 'Sincronizando...' : 'Sincronizar ahora'}
            </button>
          </div>
        ) : null}

        <ErrorBoundary resetKey={displayedView} onGoHome={goHome}>
        <Suspense
          fallback={
            <div className="p-8 rounded-2xl border border-slate-700/70 bg-slate-900/90 text-center text-slate-300 text-[13px] font-bold">
              Cargando módulo...
            </div>
          }
        >
        <div
          id="screen-transition-stage"
          data-view={displayedView}
          data-transition-phase={screenTransitionPhase}
          data-transition-dir={navTransitionDir}
          className={getScreenTransitionClasses(screenTransitionPhase, navTransitionDir)}
        >
        {displayedView === 'menu' && (
          <MainMenuView
            proActive={proActive}
            hojaPiezasCount={hojaPiezasCount}
            hojaPartidasCount={safeHojaPartidas.length}
            hojaTotal={hojaTotalAprox}
            inventarioTramosTotal={inventarioTramosTotal}
            hojasVidrioCount={hojasVidrioTotalCount}
            notasCount={(notas ?? []).length}
            cotizacionesCount={cotizacionesCount}
            savedReferral={savedColleagueReferral}
            referredById={referredById}
            referredByName={referredByName}
            promoColegaUsed={promoColegaUsage.promo_colega_usada}
            pendingRemindersCount={reminderSummary.pendingCount}
            dueRemindersCount={reminderSummary.dueCount}
            pushPermission={pushPermission}
            unreadAdminMessages={unreadAdminMessages}
            onMarkAdminMessageRead={handleMarkAdminMessageRead}
            onClaimColleaguePromo={handleClaimColleaguePromo}
            onOpenColleagueInvite={() => openGlobalModal('recomendar')}
            onOpenPro={() => openGlobalModal('pro')}
            onEntrarTrabajo={handleEntrarTrabajo}
            onEntrarHoja={handleEntrarHoja}
            onEntrarInventario={() => handleEntrarInventario()}
            onGoToView={(view) => {
              if (view === 'modulacion') {
                requestActiveToolAccess('modulacion', 'Optimizar Cortes');
                return;
              }
              if (view === 'vidrio') {
                requestActiveToolAccess('vidrio', 'Optimizar Cortes (Vidrio 2D)');
                return;
              }
              if (view === 'bolsa') {
                requestActiveToolAccess('bolsa', 'Bolsa de Materiales');
                return;
              }
              if (view === 'proveedores') {
                requestActiveToolAccess('proveedores', 'Portal de Proveedores');
                return;
              }
              navigateTo(view);
            }}
            onOpenAntesDespues={() => openGlobalModal('antesDespues')}
            onOpenLevantamiento={openLevantamientoLazy}
            onOpenReminders={() => openGlobalModal('reminders')}
            menuTier={homeMenuTier}
            menuLayout={homeMenuLayout}
            reorderMode={homeReorderMode}
            onChangeMenuLayout={handleChangeHomeMenuLayout}
            onSaveAndLockLayout={handleSaveAndLockHomeMenuLayout}
            onResetMenuLayout={handleResetHomeMenuLayout}
            onForceExitReorderMode={() => setHomeReorderMode(false)}
            frequentMaterials={frequentHistorialMaterials}
            onQuickCreateFromFrequentMaterial={handleQuickCreateFromFrequentMaterial}
            deviceId={deviceId}
            tallerNombre={taller.nombre}
            showFreeReferral3DaysPromo={showFreeReferral3DaysPromo}
            homePromoMode={homePromoMode}
            registeredReferralsCount={registeredReferralsCount}
            onActivateWelcome3Days={handleActivateWelcome3DaysTrial}
            onOpenReferralGift={handleOpenReferralGift}
            onReferralShareFeedback={() =>
              showToast('Abriendo WhatsApp para invitar a un colega...', true)
            }
            catalogoPerfilesTotalCount={catalogoPerfilesTotalCount}
            currentEstado={taller.estado || cloudProfileEstado}
            detectedVisitorEstado={detectedVisitorEstado}
            onQuickSelectEstado={handleSaveQuickEstado}
            savingEstado={savingMissingEstado}
            hasUnlimitedQuotes={hasUnlimitedQuotes}
            hasActiveLicense={!showFreeBrandingFooter}
            freeQuotesUsed={freeQuotesUsed}
          />
        )}

        {displayedView === 'trabajo' && (
          <TrabajoView
            categoria={categoria}
            params={params}
            despiece={despiece}
            cot={cot}
            modoPrecio={modoPrecio}
            precioInput={precioInput}
            cobrarMinM2={cobrarMinM2}
            incluirIva={incluirIva}
            areaText={areaText}
            etiquetaPieza={etiquetaPieza}
            extraPct={extraPct}
            referencia={referencia}
            proActive={proActive}
            hojaCount={hojaPiezasCount}
            editingPartidaId={editingPartidaId}
            taller={taller}
            formulas={formulas}
            selectedFormulaId={selectedFormulaId}
            perfilFotos={perfilFotos}
            workTab={workTab}
            catalogVigenciaLabel={catalogVigenciaLabel}
            misLineas={misLineas}
            onOpenMisLineasModal={() => setMisLineasModalOpen(true)}
            onChangeWorkTab={(tab) => {
              if (tab !== workTab) pushNavFrame({ workTab: tab });
            }}
            onChangeParams={(patch) => setParams((prev) => ({ ...prev, ...patch }))}
            onSelectLinea={handleSelectLinea}
            onChangeModoPrecio={setModoPrecio}
            onChangeUtilidadManoObraPct={(pct) =>
              setTaller((prev) => ({ ...prev, utilidadManoObraPct: pct }))
            }
            onChangePrecioInput={setPrecioInput}
            onChangeCobrarMinM2={setCobrarMinM2}
            onChangeIncluirIva={setIncluirIva}
            onChangeAreaText={setAreaText}
            onChangeEtiquetaPieza={setEtiquetaPieza}
            onChangeExtraPct={setExtraPct}
            onChangeReferencia={setReferencia}
            onAgregarObra={handleAgregarObra}
            onCancelarEdicion={() => setEditingPartidaId(null)}
            onGuardarHistorial={() => {
              const gate = evaluateFreeQuoteGate({
                hasUnlimitedAccess: hasUnlimitedQuotes,
                usedCount: freeQuotesUsed,
              });
              if (!gate.allowed) {
                setFreeQuoteLimitModalOpen(true);
                return;
              }
              requestRegistrationForAction('Guardar proyecto en historial', () => {
                const ref =
                  referencia.trim() || `${LINEAS_CONFIG[params.linea].nombre} ${params.anchoCm}×${params.altoCm}`;
                setHistorial((prev) => [
                  {
                    id: `h-${Date.now()}`,
                    referencia: ref,
                    fecha: new Date().toLocaleDateString('es-MX'),
                    linea: params.linea,
                    anchoCm: params.anchoCm,
                    altoCm: params.altoCm,
                    color: params.color,
                    cantidad: params.cantidad,
                    total: cot.totalFinal,
                  },
                  ...prev,
                ]);
                setReferencia('');
                showToast('Cotización guardada en historial', true);
                if (canActivateWelcome3Days) {
                  setSaveQuoteTrialOfferOpen(true);
                }
              });
            }}
            onRequireRegistration={requestRegistrationForAction}
            hasUnlimitedQuotes={hasUnlimitedQuotes}
            freeQuotesUsed={freeQuotesUsed}
            onOpenFreeQuoteLimitModal={() => setFreeQuoteLimitModalOpen(true)}
            isDemoExample={isDemoExampleActive}
            demoAutoOpenTramosToken={demoAutoOpenTramosToken}
            onExitDemoExample={() => setIsDemoExampleActive(false)}
            onGoHoja={handleEntrarHoja}
            onOpenPro={() => openGlobalModal('pro')}
            onOpenPerfilModal={openPerfilModal}
            onOpenFormulaModal={() => openGlobalModal('formula')}
            onSelectFormulaId={setSelectedFormulaId}
            onUpdateRellenoPrecioM2={(materialId, espesorMm, price) => {
              const key = getRellenoPriceKey(materialId, espesorMm);
              setTaller((prev) => ({
                ...prev,
                rellenoPreciosM2: {
                  ...(prev.rellenoPreciosM2 || {}),
                  [key]: price,
                },
              }));
              showToast('Precio m² del panel actualizado', true);
            }}
            onOpenGlassOptimizerFromJobs={(jobs: LevantamientoPieza[]) => {
              const agg = aggregateModulacionJobs(
                jobs.map((p) => {
                  const m = resolveLineaFromLevantamiento(p);
                  return {
                    id: p.id,
                    etiqueta: p.area ? `${p.tipo} (${p.area})` : p.tipo,
                    modeloId: m.modelo || 'win-corrediza',
                    conMosquitero: resolveMosquiteroFromLevantamiento(p.mosquitero),
                    serieId: m.serieMod,
                    sublineaId: 'comercial-hermetica',
                    anchoCm: Math.max(20, Number(p.anchoCm) || 120),
                    altoCm: Math.max(20, Number(p.altoCm) || 120),
                    cantidad: Math.max(1, Number(p.cant) || 1),
                    vidrioLabel: p.colorVidrio || 'Claro 6mm',
                    sinVidrio:
                      String(p.colorVidrio || '').toLowerCase().includes('sin vidrio') ||
                      String(p.tipo || '').toLowerCase().includes('mosquitero'),
                  };
                })
              );
              const imported: PiezaVidrioInput[] = agg.vidriosConsolidados.map((v, idx) => ({
                id: `v-trab-${Date.now()}-${idx}`,
                etiqueta: v.nombre,
                tipoNombre: v.espesorLabel || 'Claro 6mm',
                anchoCm: v.anchoCm,
                altoCm: v.altoCm,
                cantidad: Math.max(1, v.pzas),
                permitirRotacion: !esMaterialDireccional(v.espesorLabel || 'Claro 6mm'),
              }));
              if (imported.length === 0) {
                showToast('Los trabajos seleccionados no llevan vidrio');
                return;
              }
              setVidrioPiezasDraft(imported);
              navigateTo('vidrio');
              showToast(`${imported.length} corte(s) de vidrio enviados al Optimizador 2D`, true);
            }}
            onShowToast={showToast}
          />
        )}

        {displayedView === 'hoja' && (
          <HojaCotizacionView
            hoja={hoja}
            taller={taller}
            contratoCliente={contratoCliente}
            inventario={inventario}
            inventarioHerrajes={inventarioHerrajes}
            sobrantes={sobrantes}
            sobrantesVidrio={sobrantesVidrio}
            obrasAprobadas={obrasAprobadas}
            perfilFotos={perfilFotos}
            proActive={proActive}
            hasFullAccess={hasFullAccess}
            isVitalicio={isVitalicioLicense(licencia)}
            deviceId={deviceId}
            isAdmin={Boolean(licencia?.adminAssigned || adminShortcutOnBoot)}
            onRequireRegistration={requestRegistrationForAction}
            hasUnlimitedQuotes={hasUnlimitedQuotes}
            freeQuotesUsed={freeQuotesUsed}
            onOpenFreeQuoteLimitModal={() => setFreeQuoteLimitModalOpen(true)}
            showFreeBrandingFooter={showFreeBrandingFooter}
            canActivateWelcome3Days={canActivateWelcome3Days}
            onActivateWelcome3Days={handleActivateWelcome3DaysTrial}
            onTrialOfferOpened={handleTrackTrialModalOpened}
            onOpenProModal={() => openGlobalModal('pro')}
            onUpdateHoja={(patch) => setHoja((prev) => ({ ...prev, ...patch }))}
            onUpdateTaller={(patch) => setTaller((prev) => ({ ...prev, ...patch }))}
            onUpdateContratoCliente={(patch) =>
              setContratoCliente((prev) => ({ ...prev, ...patch }))
            }
            onEditarPartida={handleEditarPartida}
            onEliminarPartida={(id) =>
              setHoja((prev) => ({ ...prev, partidas: prev.partidas.filter((p) => p.id !== id) }))
            }
            onVaciarHoja={() =>
              setHoja((prev) => ({
                ...prev,
                partidas: [],
                incluirIva: Boolean(taller.ivaPorDefecto),
                anticipoPct: sanitizeAnticipoPct(
                  taller.anticipoDefaultPct,
                  DEFAULT_HOJA_CONDITIONS.anticipoPct
                ),
              }))
            }
            onAgregarPieza={() => handleEntrarTrabajo('ventanas')}
            onApartarStockObra={(rows) => {
              const nombreObra = hoja.proyecto.trim() || `Obra ${new Date().toLocaleDateString('es-MX')}`;
              const nuevos: ObraAprobadaApartado[] = rows.map((r) => ({
                id: `apr-${Date.now()}-${r.key}`,
                proyecto: nombreObra,
                key: r.key,
                linea: r.linea,
                perfilId: r.perfilId,
                color: r.color,
                tramos: r.tramosRequeridos,
                fecha: new Date().toLocaleDateString('es-MX'),
              }));
              setObrasAprobadas((prev) => [...prev, ...nuevos]);
              showToast(`Stock apartado para "${nombreObra}"`, true);
            }}
            onDescontarInventarioObra={(rows) => {
              setInventario((prev) => {
                let next = { ...prev };
                for (const r of rows) {
                  next = descontarInventarioPorPerfilColor(
                    next,
                    r.linea,
                    r.perfilId,
                    r.color,
                    r.tramosRequeridos
                  );
                }
                return next;
              });
              showToast('Material descontado de tu inventario', true);
            }}
            onAddSobrante={(item) => {
              const folio = item.folioEtiqueta || getNextSobrantePerfilFolio(sobrantes);
              setSobrantes((prev) => [
                {
                  ...item,
                  folioEtiqueta: folio,
                  id: `sob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  fecha: new Date().toLocaleDateString('es-MX'),
                },
                ...prev,
              ]);
              showToast(buildSobranteAddedAlert(folio, item.ubicacionTaller), true);
            }}
            onEmitirCotizacionConReserva={handleEmitirCotizacionConReserva}
            onAprobarCotizacionActual={handleAprobarCotizacionConDescuento}
            onIrAHistorialCotizaciones={() => navigateTo('cotizaciones')}
            onOpenGlassOptimizer={() => {
              const imported: PiezaVidrioInput[] = [];
              for (const part of hoja.partidas) {
                const partQty = Math.max(1, Number(part.cantidad) || 1);
                const fallbackTipo = part.relleno
                  ? getRellenoLabel(part.relleno, part.vidrio)
                  : undefined;
                for (const vid of part.despiece?.vidrios || []) {
                  if (vid.tipo !== 'vidrio') continue;
                  const tipoFinal = vid.espesorLabel || fallbackTipo || 'Claro 6 mm';
                  imported.push({
                    id: `v-hoja-${part.id}-${imported.length}`,
                    etiqueta: part.etiqueta || part.area || 'Pieza',
                    tipoNombre: tipoFinal,
                    anchoCm: vid.anchoCm,
                    altoCm: vid.altoCm,
                    cantidad: Math.max(1, vid.pzas * partQty),
                    permitirRotacion:
                      typeof vid.permitirRotacion === 'boolean'
                        ? vid.permitirRotacion
                        : !esMaterialDireccional(tipoFinal),
                  });
                }
              }
              if (imported.length > 0) {
                setVidrioPiezasDraft(imported);
              }
              navigateTo('vidrio');
            }}
            onPushSubModal={(sub) => pushNavFrame({ subModal: sub })}
            onRequestBack={requestBack}
            onRegisterCloseSubModal={registerCloseSubModal}
            reminders={cotizacionReminders}
            highlightedReminderId={highlightedReminderId}
            onAddReminder={handleAddReminder}
            onUpdateReminderStatus={handleUpdateReminderStatus}
            onSnoozeReminder={handleSnoozeReminder}
            onDeleteReminder={handleDeleteReminder}
            onNotifyReminderNow={handleNotifyReminderNow}
            onTestPushNotification={handleTestPushNotification}
            onRequestPushPermission={handleRequestPushPermission}
            onShowToast={showToast}
          />
        )}

        {displayedView === 'taller' && (
          <TallerView
            taller={taller}
            inventario={inventario}
            proActive={proActive}
            formulas={formulas}
            historial={historial}
            backupData={currentBackupPayload}
            onImportBackup={handleImportBackup}
            onUpdateTaller={(patch) => {
              const prevDefaultAnticipo = sanitizeAnticipoPct(
                taller.anticipoDefaultPct,
                DEFAULT_HOJA_CONDITIONS.anticipoPct
              );
              const nextDefaultAnticipo =
                patch.anticipoDefaultPct !== undefined
                  ? sanitizeAnticipoPct(patch.anticipoDefaultPct, DEFAULT_HOJA_CONDITIONS.anticipoPct)
                  : undefined;
              const normalizedPatch =
                nextDefaultAnticipo !== undefined
                  ? { ...patch, anticipoDefaultPct: nextDefaultAnticipo }
                  : patch;
              setTaller((prev) => {
                const next = { ...prev, ...normalizedPatch };
                saveTaller(next);
                if (patch.toleranciasPorLinea && selectedFormulaId === 'std' && !editingPartidaId) {
                  setParams((curr) => ({
                    ...curr,
                    tolerancias: getToleranciasDefaultParaLinea(
                      curr.linea,
                      next.toleranciasPorLinea
                    ),
                  }));
                }
                return next;
              });
              if (patch.tarifasBase !== undefined && !editingPartidaId) {
                const updatedLineRate =
                  patch.tarifasBase[params.linea] ?? LINEAS_CONFIG[params.linea].tarifaBaseDefault;
                setPrecioInput(updatedLineRate);
              }
              if (nextDefaultAnticipo !== undefined) {
                setHoja((prevHoja) => {
                  if (
                    prevHoja.partidas.length === 0 ||
                    prevHoja.anticipoPct === undefined ||
                    prevHoja.anticipoPct === prevDefaultAnticipo
                  ) {
                    return { ...prevHoja, anticipoPct: nextDefaultAnticipo };
                  }
                  return prevHoja;
                });
              }
            }}
            onRestablecerTarifas={() => {
              setTaller((prev) => {
                const next = { ...prev, tarifasBase: {} };
                saveTaller(next);
                return next;
              });
              if (!editingPartidaId) {
                setPrecioInput(LINEAS_CONFIG[params.linea].tarifaBaseDefault);
              }
              showToast('Tarifas restablecidas');
            }}
            onOpenPro={() => openGlobalModal('pro')}
            onEntrarInventario={() => handleEntrarInventario()}
            onEntrarBolsa={() => navigateTo('bolsa')}
            onOpenFormulaModal={() => {
              setEditingFormula(null);
              openGlobalModal('formula');
            }}
            onEditarFormula={(formula) => {
              setEditingFormula(formula);
              openGlobalModal('formula');
            }}
            onEliminarFormula={(id) => setFormulas((prev) => prev.filter((f) => f.id !== id))}
            onEliminarHistorial={(id) => setHistorial((prev) => prev.filter((h) => h.id !== id))}
            onLimpiarHistorial={() => setHistorial([])}
            onScheduleHistorialReminder={handleScheduleHistorialReminder}
            onOpenReminders={() => openGlobalModal('reminders')}
            pendingRemindersCount={reminderSummary.pendingCount}
            skin={skin}
            skinVariant={skinVariant}
            unlockedSkins={unlockedSkins}
            onSelectSkin={handleSelectSkin}
            onSelectSkinVariant={handleSelectSkinVariant}
            colorMode={resolvedTheme}
            onToggleColorMode={handleToggleTheme}
            referencePrices={referencePrices}
            misLineas={misLineas}
            onUpdateMisLineas={handleUpdateMisLineas}
            showFreeBrandingFooter={showFreeBrandingFooter}
            isCloudSignedIn={Boolean(firebaseUser?.uid)}
            onWorkshopStateRestored={handleWorkshopStateRestored}
            onShowToast={showToast}
          />
        )}

        {displayedView === 'cotizaciones' && (
          <HistorialCotizacionesView
            isOnline={isOnline}
            taller={taller}
            deviceId={deviceId}
            onSyncPendingQueue={() => void handleFlushOfflineCotizacionesQueue({ manual: true })}
            onGoHoja={handleEntrarHoja}
            onAprobarCotizacion={handleAprobarCotizacionConDescuento}
            onRechazarCotizacion={handleRechazarCotizacionYLiberar}
            onEliminarCotizacion={handleEliminarCotizacionDefinitiva}
            onGenerarContrato={handleGenerarContratoDesdeCotizacion}
            onCargarEnModulacion={handleCargarCotizacionEnModulacion}
            onEditarActualizarCotizacion={handleEditarActualizarCotizacion}
            showFreeBrandingFooter={showFreeBrandingFooter}
            onShowToast={showToast}
          />
        )}

        {displayedView === 'inventario' && (
          <InventarioView
              inventario={inventario}
              inventarioHerrajes={inventarioHerrajes}
              sobrantes={sobrantes}
              sobrantesVidrio={sobrantesVidrio}
              hojasVidrio={hojasVidrio}
              obrasAprobadas={obrasAprobadas}
              hojaCount={hojaPiezasCount}
              perfilFotos={perfilFotos}
              invTab={invTab}
              onChangeInvTab={(tab) => {
                if (tab !== invTab) pushNavFrame({ invTab: tab });
              }}
              onSetInventario={(key, tramos) =>
                setInventario((prev) => {
                  const next = { ...prev };
                  const clean = Math.max(0, Math.round((Number(tramos) || 0) * 10000) / 10000);
                  if (clean <= 0) {
                    delete next[key];
                  } else {
                    next[key] = clean;
                  }
                  return next;
                })
              }
              onSetInventarioHerraje={(id, qty) =>
                setInventarioHerrajes((prev) => ({ ...prev, [id]: qty }))
              }
              onAddSobrante={(item) => {
                const folio = item.folioEtiqueta || getNextSobrantePerfilFolio(sobrantes);
                setSobrantes((prev) => [
                  {
                    ...item,
                    folioEtiqueta: folio,
                    id: `sob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    fecha: new Date().toLocaleDateString('es-MX'),
                  },
                  ...prev,
                ]);
                showToast(buildSobranteAddedAlert(folio, item.ubicacionTaller), true);
              }}
              onUpdateSobranteQty={(id, cantidad) =>
                setSobrantes((prev) =>
                  prev.map((s) => (s.id === id ? { ...s, cantidad: Math.max(1, cantidad) } : s))
                )
              }
              onDeleteSobrante={(id) => {
                setSobrantes((prev) => prev.filter((s) => s.id !== id));
                showToast('Sobrante de perfil eliminado');
              }}
              onAddSobranteVidrio={(item) => {
                const folio = item.folioEtiqueta || getNextSobranteVidrioFolio(sobrantesVidrio);
                setSobrantesVidrio((prev) => [
                  {
                    ...item,
                    folioEtiqueta: folio,
                    id: `svid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    fecha: new Date().toLocaleDateString('es-MX'),
                  },
                  ...prev,
                ]);
                showToast(buildSobranteAddedAlert(folio, item.ubicacionTaller), true);
              }}
              onUpdateSobranteVidrioQty={(id, cantidad) =>
                setSobrantesVidrio((prev) =>
                  prev.map((v) => (v.id === id ? { ...v, cantidad: Math.max(1, cantidad) } : v))
                )
              }
              onDeleteSobranteVidrio={(id) => {
                setSobrantesVidrio((prev) => prev.filter((v) => v.id !== id));
                showToast('Sobrante de vidrio eliminado');
              }}
              onAddHojaVidrio={(item) => {
                setHojasVidrio((prev) => [
                  {
                    ...item,
                    id: `hv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    fecha: new Date().toLocaleDateString('es-MX'),
                  },
                  ...prev,
                ]);
                showToast(`Hoja ${item.tipoNombre} (${item.anchoCm}×${item.altoCm} cm) agregada`, true);
              }}
              onUpdateHojaVidrioQty={(id, cantidad) =>
                setHojasVidrio((prev) =>
                  prev.map((h) => (h.id === id ? { ...h, cantidad: Math.max(1, cantidad) } : h))
                )
              }
              onDeleteHojaVidrio={(id) => {
                setHojasVidrio((prev) => prev.filter((h) => h.id !== id));
                showToast('Hoja de vidrio eliminada');
              }}
              onLimpiarInventario={() => {
                setInventario({});
                showToast('Inventario puesto en 0');
              }}
              onAgregarApartado={(item) => {
                setObrasAprobadas((prev) => [
                  ...prev,
                  { ...item, id: `apr-${Date.now()}`, fecha: new Date().toLocaleDateString('es-MX') },
                ]);
                showToast('Tramos apartados en obra aprobada', true);
              }}
              onEliminarApartado={(id) => setObrasAprobadas((prev) => prev.filter((o) => o.id !== id))}
              onGoCatalogo={() => navigateTo('catalogo')}
              onGoHoja={handleEntrarHoja}
              onGoVidrioOptimizer={() => navigateTo('vidrio')}
              onOpenPerfilModal={openPerfilModal}
              onPushSubModal={(sub) => pushNavFrame({ subModal: sub })}
              onRequestBack={requestBack}
              onRegisterCloseSubModal={registerCloseSubModal}
              onReplaceSubModalWithPerfil={replaceSubModalWithPerfil}
              existenciasPriceCtx={{
                inventarioPreciosUnitarios: taller.inventarioPreciosUnitarios || {},
                precioListaTramo: taller.precioListaTramo,
                rellenoPreciosM2: taller.rellenoPreciosM2 || {},
                herrajesPrecios: taller.herrajesPrecios || {},
              }}
              stockMinimoPerfiles={taller.stockMinimoPerfiles}
              onUpdateStockMinimoPerfiles={(nextThreshold) =>
                setTaller((prev) => ({
                  ...prev,
                  stockMinimoPerfiles: nextThreshold,
                }))
              }
              inventarioAlertas={taller.inventarioAlertas || {}}
              onUpdateInventarioAlertas={(nextAlertas) =>
                setTaller((prev) => ({
                  ...prev,
                  inventarioAlertas: nextAlertas,
                }))
              }
              onSaveExistenciasPrices={({ inventarioPreciosUnitarios, herrajesPrecios }) => {
                setTaller((prev) => ({
                  ...prev,
                  inventarioPreciosUnitarios,
                  herrajesPrecios,
                }));
              }}
              frequentMaterials={frequentHistorialMaterials}
              onQuickCreateFromFrequentMaterial={handleQuickCreateFromFrequentMaterial}
              misLineas={misLineas}
              onOpenMisLineasModal={() => setMisLineasModalOpen(true)}
              onShowToast={showToast}
            />
        )}

        {displayedView === 'notas' && (
          <NotasView
            notas={notas}
            onAddNota={(n) =>
              setNotas((prev) => [
                { ...n, id: `nota-${Date.now()}`, fecha: new Date().toLocaleString('es-MX') },
                ...prev,
              ])
            }
            onUpdateNota={(updated) =>
              setNotas((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
            }
            onDeleteNota={(id) => setNotas((prev) => prev.filter((n) => n.id !== id))}
            onConvertirNota={handleConvertirNota}
            onShowToast={showToast}
          />
        )}

        {displayedView === 'modulacion' && (
          <ModulacionCortesView
              tarifasBase={taller.tarifasBase}
              proActive={proActive}
              sobrantes={sobrantes}
              partidas={hoja.partidas}
              autoOpenDespieceToken={modAutoOpenDespieceToken}
              ajusteDescuentos={taller.ajusteDescuentos}
              optimizadorConfig={taller.optimizador}
              inventarioPreciosUnitarios={taller.inventarioPreciosUnitarios}
              herrajesPrecios={taller.herrajesPrecios}
              utilidadManoObraPct={taller.utilidadManoObraPct}
              descDistribuidorPct={taller.descDistribuidorPct}
              precioListaTramo={taller.precioListaTramo}
              catalogVigenciaLabel={catalogVigenciaLabel}
              hoja={hoja}
              taller={taller}
              inventario={inventario}
              obrasAprobadas={obrasAprobadas}
              misLineas={misLineas}
              onOpenMisLineasModal={() => setMisLineasModalOpen(true)}
              step={modStep}
              paso5Tab={modPaso5Tab}
              mosquiteroModalOpen={modMosqOpen}
              onNavigateModState={(patch) =>
                pushNavFrame({
                  ...(patch.step !== undefined ? { modStep: patch.step } : {}),
                  ...(patch.paso5Tab !== undefined ? { modPaso5Tab: patch.paso5Tab } : {}),
                  ...(patch.mosquiteroModalOpen !== undefined
                    ? { modMosqOpen: patch.mosquiteroModalOpen }
                    : {}),
                })
              }
              onPushSubModal={(sub) => pushNavFrame({ subModal: sub })}
              onRequestBack={requestBack}
              onRegisterCloseSubModal={registerCloseSubModal}
              onAddSobrante={(item) => {
                setSobrantes((prev) => [
                  {
                    ...item,
                    id: `sob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    fecha: new Date().toLocaleDateString('es-MX'),
                  },
                  ...prev,
                ]);
              }}
              onSendToHoja={(partida, goToHoja) => {
                const dimCheck = validatePiezaDimensiones(partida.anchoCm, partida.altoCm);
                if (!dimCheck.valid) {
                  showToast(
                    dimCheck.error ||
                      'Medidas sospechosas: el ancho y el alto deben ser mayores a 0 y menores a 600 cm.'
                  );
                  return false;
                }
                setHoja((prev) => ({
                  ...prev,
                  partidas: [...prev.partidas, partida],
                }));
                if (goToHoja) {
                  navigateTo('hoja');
                }
                return true;
              }}
              onSendVidriosToOptimizer={(vidrios) => {
                const piezas: PiezaVidrioInput[] = vidrios
                  .filter((v) => v.tipo === 'vidrio')
                  .map((v, idx) => {
                    const tipoFinal = v.espesorLabel || 'Claro 6 mm';
                    return {
                      id: `v-mod-${Date.now()}-${idx}`,
                      etiqueta: v.nombre,
                      tipoNombre: tipoFinal,
                      anchoCm: v.anchoCm,
                      altoCm: v.altoCm,
                      cantidad: v.pzas,
                      permitirRotacion:
                        typeof v.permitirRotacion === 'boolean'
                          ? v.permitirRotacion
                          : !esMaterialDireccional(tipoFinal),
                    };
                  });
                if (piezas.length > 0) {
                  setVidrioPiezasDraft(piezas);
                }
                navigateTo('vidrio');
              }}
              onShowToast={showToast}
            />
        )}

        {displayedView === 'vidrio' && (
          <VidrioOptimizerView
            hojasVidrio={hojasVidrio}
            hojaPartidas={hoja.partidas}
            piezasIniciales={vidrioPiezasDraft}
            onGoInventarioVidrios={() => handleEntrarInventario('vidrios')}
            onShowToast={showToast}
          />
        )}

        {displayedView === 'catalogo' && (
          <CatalogoView
            perfilFotos={perfilFotos}
            catalogoTab={catalogoTab}
            catalogVigenciaLabel={catalogVigenciaLabel}
            misLineas={misLineas}
            onOpenMisLineasModal={() => setMisLineasModalOpen(true)}
            onSelectLineaFromCatalog={(linea) => {
              setCategoria('ventanas');
              handleSelectLinea(linea);
              navigateTo('trabajo');
              showToast(`Serie ${LINEAS_CONFIG[linea].nombre} cargada en Cotizador`, true);
            }}
            onChangeCatalogoTab={(tab) => {
              if (tab !== catalogoTab) pushNavFrame({ catalogoTab: tab });
            }}
            onOpenPerfilModal={openPerfilModal}
            onUploadPerfilFoto={handleUploadPerfilFoto}
            onRemovePerfilFoto={handleRemovePerfilFoto}
            onCropPerfilFoto={handleOpenPerfilCrop}
            onOpenSugerencias={() => openGlobalModal('sugerencias')}
          />
        )}

        {displayedView === 'videos' && (
          <Suspense
            fallback={
              <div className="p-8 rounded-2xl border border-slate-700/70 bg-slate-900/90 text-center text-slate-300 text-[13px] font-bold">
                Cargando Video Tutoriales...
              </div>
            }
          >
            <VideoTutorialesView onShowToast={showToast} />
          </Suspense>
        )}

        {displayedView === 'proveedores' && (
          <Suspense
            fallback={
              <div className="p-8 rounded-2xl border border-slate-700/70 bg-slate-900/90 text-center text-slate-300 text-[13px] font-bold">
                Cargando Portal de Proveedores...
              </div>
            }
          >
            <PortalProveedoresView onBack={requestBack} onShowToast={showToast} />
          </Suspense>
        )}

        {displayedView === 'bolsa' && (
          <Suspense
            fallback={
              <div className="p-8 rounded-2xl border border-slate-700/70 bg-slate-900/90 text-center text-slate-300 text-[13px] font-bold">
                Cargando Bolsa de Materiales...
              </div>
            }
          >
            <BolsaMaterialesView
              taller={taller}
              deviceId={deviceId}
              userUid={firebaseUser?.uid || null}
              currentEstado={taller.estado || cloudProfileEstado}
              detectedVisitorEstado={detectedVisitorEstado}
              onQuickSelectEstado={handleSaveQuickEstado}
              savingEstado={savingMissingEstado}
              onBack={requestBack}
              onShowToast={showToast}
            />
          </Suspense>
        )}

        {displayedView === 'terminos' && (
          <TerminosCondicionesView onBack={requestBack} />
        )}

        {displayedView === 'privacidad' && (
          <AvisoPrivacidadView onBack={requestBack} />
        )}

        {displayedView === 'admin' && (
          <Suspense
            fallback={
              <div className="p-8 rounded-2xl border border-slate-700/70 bg-slate-900/90 text-center text-slate-300 text-[13px] font-bold">
                Cargando Panel de Administrador...
              </div>
            }
          >
          <>
          <UsersReadOnlyDiagnosticBlock />
          <AdminDashboardView
            deviceId={deviceId}
            catalogVigenciaLabel={catalogVigenciaLabel}
            onUpdateCatalogVigenciaLabel={handleUpdateCatalogVigenciaLabel}
            licencia={licencia}
            adminKeys={adminKeys}
            revokedDevicesMap={revokedDevicesMap}
            revokedKeys={revokedKeys}
            cloudDevices={cloudDevices}
            cloudStats={cloudStats}
            cloudConnected={cloudConnected}
            cloudRefreshing={cloudRefreshing}
            cloudLastSyncAt={cloudLastSyncAt}
            selfCotizacionesUsadas={freeQuotesUsed}
            formulas={formulas}
            backupData={{
              app: 'Aluminero Pro',
              version: 1,
              exportedAt: new Date().toISOString(),
              perfilFotos,
              notas,
              taller,
              formulas,
              inventario,
              inventarioHerrajes,
              sobrantes,
              hojasVidrio,
              obrasAprobadas,
              historial,
              sugerenciasWhatsapp,
              trabajosAntesDespues,
              recordatorios: cotizacionReminders,
            }}
            onExit={goHome}
            onRefreshCloud={refreshCloudNow}
            onCloudActivateDevice={async (payload) => {
              const normTarget = normalizeDeviceIdInput(payload.deviceId, deviceId);
              if (!payload.revoke && !payload.recordKeyOnly) {
                if (normTarget === deviceId.trim().toUpperCase()) {
                  setAccessBlockedSync(false);
                }
                setRevokedDevicesMap((prev) => {
                  if (!(normTarget in prev)) return prev;
                  const next = { ...prev };
                  delete next[normTarget];
                  saveRevokedDevicesMap(next);
                  return next;
                });
                if (payload.key) {
                  const nk = payload.key.trim().toUpperCase();
                  revokedKeysRef.current.delete(nk);
                  setRevokedKeys((prev) => prev.filter((k) => k.trim().toUpperCase() !== nk));
                }
                if (
                  normTarget === deviceId.trim().toUpperCase() &&
                  isColleaguePromoPlan(payload.planCode, payload.dias ?? null, payload.key)
                ) {
                  setPromoColegaUsage(savePromoColegaUsage(deviceId, true, Date.now()));
                }
              }
              const snap = await updateDeviceLicenseInCloud({ ...payload, deviceId: normTarget });
              applyCloudSnapshot(snap);
              return Boolean(snap);
            }}
            onActivateLic={(lic) => {
              setAccessBlockedSync(false);
              saveTrialRevoked(false);
              setTrialRevoked(false);
              const assignedLic: LicenciaState = { ...lic, adminAssigned: true };
              saveLicencia(assignedLic);
              setLicencia(assignedLic);
              if (isColleaguePromoPlan(lic.planCode, null, lic.activatedKey)) {
                setPromoColegaUsage(savePromoColegaUsage(deviceId, true, lic.activatedAt || Date.now()));
              }
              if (isOneYearProPlan(assignedLic)) {
                setAnnualCelebrationOpen(true);
              }
            }}
            onRecordAdminKey={(rec) => {
              const sig = buildAdminKeySignature(rec);
              if (deletedAdminKeySigsRef.current.has(sig)) {
                deletedAdminKeySigsRef.current.delete(sig);
                saveDeletedAdminKeySigs(Array.from(deletedAdminKeySigsRef.current));
              }
              const normDev = rec.deviceId.trim().toUpperCase();
              const normKey = rec.key.trim().toUpperCase();
              revokedKeysRef.current.delete(normKey);
              setRevokedKeys((prev) => prev.filter((k) => k.trim().toUpperCase() !== normKey));
              setRevokedDevicesMap((prev) => {
                if (!(normDev in prev)) return prev;
                const next = { ...prev };
                delete next[normDev];
                saveRevokedDevicesMap(next);
                return next;
              });
              setAdminKeys((prev) => {
                const next = [
                  { ...rec, revoked: false, revokedAt: null },
                  ...prev.filter((item) => buildAdminKeySignature(item) !== sig),
                ];
                saveAdminKeys(next);
                return next;
              });
            }}
            onDeleteAdminKey={async (rec) => {
              const normDev = normalizeDeviceIdInput(rec.deviceId);
              if (rec.key) {
                const sig = buildAdminKeySignature(rec);
                deletedAdminKeySigsRef.current.add(sig);
                saveDeletedAdminKeySigs(Array.from(deletedAdminKeySigsRef.current));
                setAdminKeys((prev) => {
                  const next = prev.filter(
                    (item) =>
                      item.id !== rec.id &&
                      buildAdminKeySignature(item) !== sig &&
                      normalizeDeviceIdInput(item.deviceId) !== normDev
                  );
                  saveAdminKeys(next);
                  return next;
                });
              } else {
                setAdminKeys((prev) => {
                  const next = prev.filter((item) => normalizeDeviceIdInput(item.deviceId) !== normDev);
                  saveAdminKeys(next);
                  return next;
                });
              }
              setCloudDevices((prev) =>
                prev.filter((d) => normalizeDeviceIdInput(d.deviceId) !== normDev)
              );
              try {
                const snap = await deleteAdminKeyInCloud({
                  id: rec.id,
                  deviceId: normDev,
                  key: rec.key || '',
                  deleteDevice: true,
                });
                if (snap) applyCloudSnapshot(snap);
              } catch (err) {
                console.error('Error al borrar en nube:', err);
              }
              showToast('Usuario eliminado del historial');
            }}
            onRevokePromo={async (targetDeviceId, keyCode) => {
              const normTarget = normalizeDeviceIdInput(targetDeviceId, deviceId);
              const now = Date.now();
              const matchedDeviceKey = cloudDevices.find(
                (d) => normalizeDeviceIdInput(d.deviceId) === normTarget
              )?.lastKey;
              const resolvedKey = (keyCode || matchedDeviceKey || '').trim().toUpperCase();
              if (resolvedKey) {
                revokedKeysRef.current.add(resolvedKey);
                setRevokedKeys((prev) => (prev.includes(resolvedKey) ? prev : [...prev, resolvedKey]));
              }
              setAdminKeys((prev) => {
                const next = prev.map((item) =>
                  normalizeDeviceIdInput(item.deviceId) === normTarget
                    ? { ...item, revoked: true, revokedAt: now }
                    : item
                );
                saveAdminKeys(next);
                return next;
              });
              setRevokedDevicesMap((prev) => {
                const next = { ...prev, [normTarget]: now };
                saveRevokedDevicesMap(next);
                return next;
              });
              if (normTarget === deviceId.trim().toUpperCase()) {
                setAccessBlockedSync(false);
                revokeLocalProAccess({ showMessage: false, markTrialRevoked: true });
              }
              const snap = await updateDeviceLicenseInCloud({
                deviceId: normTarget,
                key: resolvedKey || undefined,
                revoke: true,
              }).catch(() => null);
              applyCloudSnapshot(snap);
              showToast(
                snap
                  ? `Plan revocado en la nube para ${normTarget}. Regresó a Versión Gratuita.`
                  : 'Error al conectar con la nube para revocar.'
              );
              return Boolean(snap);
            }}
            onRevokeFreeAccess={async (targetDeviceId, keyCode) => {
              const normTarget = normalizeDeviceIdInput(targetDeviceId, deviceId);
              const now = Date.now();
              const matchedDeviceKey = cloudDevices.find(
                (d) => normalizeDeviceIdInput(d.deviceId) === normTarget
              )?.lastKey;
              const resolvedKey = (keyCode || matchedDeviceKey || '').trim().toUpperCase();
              if (resolvedKey) {
                revokedKeysRef.current.add(resolvedKey);
                setRevokedKeys((prev) => (prev.includes(resolvedKey) ? prev : [...prev, resolvedKey]));
              }
              setRevokedDevicesMap((prev) => {
                const next = { ...prev, [normTarget]: now };
                saveRevokedDevicesMap(next);
                return next;
              });
              if (normTarget === deviceId.trim().toUpperCase()) {
                setAccessBlockedSync(true);
                revokeLocalProAccess({ showMessage: false, markTrialRevoked: true });
              }
              const snap = await updateDeviceLicenseInCloud({
                deviceId: normTarget,
                key: resolvedKey || undefined,
                block: true,
              }).catch(() => null);
              applyCloudSnapshot(snap);
              showToast(
                snap
                  ? `Acceso bloqueado en la nube para ${normTarget}.`
                  : 'Error al conectar con la nube para bloquear.'
              );
              return Boolean(snap);
            }}
            onResetPromoColega={async (targetDeviceId) => {
              const normTarget = normalizeDeviceIdInput(targetDeviceId, deviceId);
              if (normTarget === deviceId.trim().toUpperCase()) {
                setPromoColegaUsage(savePromoColegaUsage(deviceId, false, null));
              }
              const snap = await updateDeviceLicenseInCloud({
                deviceId: normTarget,
                resetPromoColega: true,
              }).catch(() => null);
              applyCloudSnapshot(snap);
              showToast(
                snap
                  ? `Permiso de Promo Colega restablecido manualmente para ${normTarget}.`
                  : 'No se pudo conectar con la nube para restablecer el permiso.',
                Boolean(snap)
              );
              return Boolean(snap);
            }}
            onImportFormulas={(imported) => {
              setFormulas((prev) => {
                const byId = new Map(prev.map((f) => [f.id, f]));
                for (const f of imported) byId.set(f.id, f);
                const next = Array.from(byId.values());
                saveFormulas(next);
                return next;
              });
            }}
            onImportBackup={handleImportBackup}
            sugerenciasWhatsapp={sugerenciasWhatsapp}
            onSaveSugerenciasWhatsapp={(phone) => {
              const clean = saveSugerenciasWhatsapp(phone.trim());
              setSugerenciasWhatsapp(clean);
            }}
            trabajosAntesDespues={trabajosAntesDespues}
            onPublishTrabajoAprobado={(item) => {
              setTrabajosAntesDespues((prev) => [
                {
                  ...item,
                  id: `ad-${Date.now()}`,
                  fecha: new Date().toLocaleDateString('es-MX'),
                  aprobado: true,
                },
                ...prev,
              ]);
            }}
            onDeleteTrabajoAprobado={(id) => {
              setTrabajosAntesDespues((prev) => prev.filter((t) => t.id !== id));
              showToast('Trabajo eliminado de la galería');
            }}
            referralHistory={referralHistory}
            onAddReferralRecord={(rec) => {
              const updated = addReferralHistoryRecord(rec);
              setReferralHistory(updated);
            }}
            onDeleteReferralRecord={(id) => {
              setReferralHistory((prev) => {
                const next = prev.filter((item) => item.id !== id);
                saveReferralHistory(next);
                return next;
              });
              showToast('Registro de referido eliminado');
            }}
            onResetCounters={() => {
              setAdminKeys([]);
              saveAdminKeys([]);
              setReferralHistory([]);
              saveReferralHistory([]);
            }}
            onShowToast={showToast}
          />
          </>
          </Suspense>
        )}
        </div>
        </Suspense>
        </ErrorBoundary>
      </main>

      <footer
        id="app-main-footer"
        className="print:hidden w-full max-w-[1120px] mx-auto px-4 pb-6 pt-2 text-center text-[11px] font-semibold text-slate-400/80 select-none"
      >
        Aluminero Pro • v{APP_VERSION}
      </footer>

      <SideDrawer
        open={drawerOpen}
        proActive={proActive}
        hasFullAccess={hasFullAccess}
        planBadgeText={fullAccess.badgeText}
        isTrialActive={isTrialActive}
        licencia={effectiveLicencia}
        deviceId={deviceId}
        theme={resolvedTheme}
        themePreference={themePreference}
        skin={skin}
        skinVariant={skinVariant}
        cloudAccountEmail={cloudAccountSession?.email || null}
        isCloudBackupEligible={isCloudBackupEligible}
        googleUserEmail={firebaseUser?.email || null}
        googleAuthLoading={googleAuthLoading}
        googleAuthError={googleAuthError}
        pendingSyncCount={offlineSyncQueue.length}
        onSelectTheme={handleSelectTheme}
        onToggleTheme={handleToggleTheme}
        onSelectSkin={handleSelectSkin}
        onSelectSkinVariant={handleSelectSkinVariant}
        onConnectGoogle={handleConnectGoogle}
        onDisconnectGoogle={handleDisconnectGoogle}
        onClearGoogleAuthError={() => setGoogleAuthError(null)}
        onClose={requestBack}
        onOpenPro={() => openModalFromDrawer('pro')}
        onOpenCloudBackup={() => openModalFromDrawer('cloudBackup')}
        onOpenRecomendar={() => openModalFromDrawer('recomendar')}
        onOpenSugerencias={() => openModalFromDrawer('sugerencias')}
        onOpenTutorial={() => openModalFromDrawer('tutorial')}
        onOpenFaq={() => openModalFromDrawer('faq')}
        onOpenLegal={(doc) => {
          if (doc === 'deslinde') {
            requestBack();
            setLegalModalDoc('deslinde');
          } else {
            openScreenFromDrawer(doc);
          }
        }}
        showInstallApp={!pwa.isInstalled}
        onInstallApp={() => void handleInstallApp(true)}
        pendingRemindersCount={reminderSummary.pendingCount}
        dueRemindersCount={reminderSummary.dueCount}
        onOpenReminders={() => openModalFromDrawer('reminders')}
        onOpenCotizaciones={() => openScreenFromDrawer('cotizaciones')}
        onOpenVideos={() => openScreenFromDrawer('videos')}
        onOpenProveedores={() => openScreenFromDrawer('proveedores')}
        onOpenBolsa={() => openScreenFromDrawer('bolsa')}
        onOpenAdminSecret={() => openModalFromDrawer('adminAuth')}
        tallerOnboardingComplete={tallerOnboardingComplete}
        canOrganizeHomeMenu={homeMenuTier === 'pro_annual'}
        homeReorderMode={homeReorderMode}
        onToggleHomeReorderMode={handleToggleHomeReorderFromDrawer}
        tallerNombre={taller.nombre}
        showFreeReferral3DaysPromo={showFreeReferral3DaysPromo}
        homePromoMode={homePromoMode}
        registeredReferralsCount={registeredReferralsCount}
        onActivateWelcome3Days={handleActivateWelcome3DaysTrial}
        onOpenReferralGift={handleOpenReferralGift}
        onReferralShareFeedback={() =>
          showToast('Abriendo WhatsApp para invitar a un colega...', true)
        }
      />

      <LegalModal
        docType={legalModalDoc}
        onClose={() => setLegalModalDoc(null)}
        onSwitchDoc={(next) => setLegalModalDoc(next)}
      />

      {exitConfirmOpen && (
        <div
          id="modal-exit-confirm"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar salida de Aluminero Pro"
          className="fixed inset-0 z-[9985] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setExitConfirmOpen(false);
          }}
        >
          <div className="w-full max-w-[360px] max-h-[88vh] overflow-y-auto rounded-2xl bg-white text-slate-900 p-5 shadow-2xl border border-slate-200 text-center">
            <h2 className="m-0 text-[18px] font-extrabold text-slate-900">
              ¿Deseas salir de Aluminero Pro?
            </h2>
            <p className="m-0 mt-2 text-[13px] text-slate-600 leading-relaxed">
              Tus cotizaciones, inventario y datos de taller permanecen guardados en tu equipo.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                id="btn-exit-cancel"
                onClick={() => setExitConfirmOpen(false)}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[13.5px] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                id="btn-exit-confirm"
                onClick={() => {
                  setExitConfirmOpen(false);
                  try {
                    window.close();
                  } catch {
                    // ignorar si el navegador bloquea window.close()
                  }
                  setSessionEnded(true);
                }}
                className="min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-[13.5px] cursor-pointer shadow"
              >
                Salir
              </button>
            </div>
          </div>
        </div>
      )}

      <ErrorBoundary
        isModal
        resetKey={proModalOpen}
        title="No se pudo abrir la ventana de Licencia PRO"
        onGoHome={goHome}
      >
      <ProModal
        open={proModalOpen}
        deviceId={deviceId}
        licencia={effectiveLicencia}
        proActive={proActive}
        hasFullAccess={hasFullAccess}
        planBadgeText={fullAccess.badgeText}
        promoColegaUsed={promoColegaUsage.promo_colega_usada}
        trialExpiresAt={trialExpiresAt}
        whatsappNumber={sugerenciasWhatsapp}
        defaultEmail={cloudAccountSession?.email || licencia?.linkedEmail || ''}
        tallerNombre={taller.nombre}
        tallerTel={taller.tel}
        referredById={referredById}
        onClose={requestBack}
        onWhatsappProClick={handleTrackProWhatsappClicked}
        onActivateLic={async (lic) => {
          const normKey = (lic.activatedKey || '').trim().toUpperCase();
          const isColleague3d = isColleaguePromoPlan(lic.planCode, null, normKey);

          // Validación estricta de uso único en almacenamiento local
          if (isColleague3d && promoColegaUsage.promo_colega_usada) {
            return {
              ok: false,
              error: PROMO_COLEGA_ALREADY_USED_ERROR,
            };
          }

          if (normKey && revokedKeysRef.current.has(normKey)) {
            return {
              ok: false,
              error: 'Este código de activación fue revocado por el administrador y ya no puede utilizarse.',
            };
          }

          // Activación inmediata en local: nunca bloquear al usuario esperando red o reglas de Firestore
          if (isColleague3d) {
            const savedUsage = savePromoColegaUsage(deviceId, true, lic.activatedAt || Date.now());
            setPromoColegaUsage(savedUsage);
          }

          saveTrialRevoked(false);
          setTrialRevoked(false);
          setRevokedDevicesMap((prev) => {
            const norm = deviceId.trim().toUpperCase();
            if (!(norm in prev)) return prev;
            const next = { ...prev };
            delete next[norm];
            saveRevokedDevicesMap(next);
            return next;
          });
          licenciaRef.current = lic;
          saveLicencia(lic);
          setLicencia(lic);
          if (isOneYearProPlan(lic)) {
            setAnnualCelebrationOpen(true);
          }

          // Registrar automáticamente en el historial local de referidos si fue invitado por un colega
          if (
            referredById &&
            referredById.trim().toUpperCase() !== deviceId.trim().toUpperCase()
          ) {
            const amountByCode: Record<string, string> = {
              M: '$369 MXN',
              Q: '$989 MXN',
              A: '$1,799 MXN',
              G: '$0 MXN',
              V: 'Vitalicia',
            };
            const updatedRefs = addReferralHistoryRecord({
              referrerId: referredById,
              referredDeviceId: deviceId,
              referredName: taller.nombre || hoja.proyecto.trim() || '',
              planCode: lic.planCode,
              planLabel: lic.planLabel,
              amountLabel: amountByCode[lic.planCode] || '',
            });
            setReferralHistory(updatedRefs);
          }

          // Registro en segundo plano hacia Firebase Firestore (no bloquea ni cancela la activación local)
          void (async () => {
            try {
              const cloudRes = await activateKeyInCloud({
                deviceId,
                key: normKey,
                planCode: lic.planCode,
                planLabel: lic.planLabel,
                expiresAt: lic.expiresAt,
                cliente: hoja.proyecto.trim() || taller.nombre || '',
                deviceLabel: detectDeviceLabel(),
                linkedEmail: lic.linkedEmail,
              });

              if (cloudRes.ok && cloudRes.devices && cloudRes.stats) {
                applyCloudSnapshot({
                  devices: cloudRes.devices,
                  adminKeys: cloudRes.adminKeys || [],
                  revokedKeys: cloudRes.revokedKeys,
                  stats: cloudRes.stats,
                  serverTime: cloudRes.serverTime || Date.now(),
                  device: cloudRes.device,
                });
              } else {
                const snap = await syncDeviceToCloud({
                  deviceId,
                  cliente: hoja.proyecto.trim() || taller.nombre || '',
                  deviceLabel: detectDeviceLabel(),
                  eventType: 'license_sync',
                  licencia: lic,
                });
                applyCloudSnapshot(snap);
              }
            } catch (err) {
              console.warn('[Aluminero Pro] Registro en segundo plano de licencia omitido:', err);
            }
          })();

          return { ok: true };
        }}
        onDeactivateLic={() => {
          saveLicencia(null);
          setLicencia(null);
          void syncDeviceToCloud({
            deviceId,
            cliente: hoja.proyecto.trim() || taller.nombre || '',
            deviceLabel: detectDeviceLabel(),
            eventType: 'license_sync',
            licencia: null,
          }).then(applyCloudSnapshot);
          showToast('Licencia desactivada');
        }}
        onShowToast={showToast}
      />
      </ErrorBoundary>

      <AdminGateModal
        open={adminAuthOpen}
        onClose={requestBack}
        onSuccess={() => {
          // Cierra el diálogo de contraseña de inmediato y abre directamente AdminDashboardView
          replaceNavFrame({ view: 'admin', globalModals: [] });
        }}
      />

      <AdminModal
        open={adminModalOpen}
        deviceId={deviceId}
        licencia={licencia}
        isTrialActive={isTrialActive}
        trialExpiresAt={trialExpiresAt}
        adminKeys={adminKeys}
        revokedDevicesMap={revokedDevicesMap}
        revokedKeys={revokedKeys}
        formulas={formulas}
        backupData={{
          app: 'Aluminero Pro',
          version: 1,
          exportedAt: new Date().toISOString(),
          perfilFotos,
          notas,
          taller,
          formulas,
          inventario,
          inventarioHerrajes,
          sobrantes,
          hojasVidrio,
          obrasAprobadas,
          historial,
          sugerenciasWhatsapp,
          trabajosAntesDespues,
          recordatorios: cotizacionReminders,
        }}
        cloudDevices={cloudDevices}
        cloudStats={cloudStats}
        cloudConnected={cloudConnected}
        cloudRefreshing={cloudRefreshing}
        cloudLastSyncAt={cloudLastSyncAt}
        onRefreshCloud={refreshCloudNow}
        onCloudActivateDevice={async (payload) => {
          const normTarget = normalizeDeviceIdInput(payload.deviceId, deviceId);
          if (!payload.revoke && !payload.block && !payload.recordKeyOnly) {
            if (normTarget === deviceId.trim().toUpperCase()) {
              setAccessBlockedSync(false);
            }
            setRevokedDevicesMap((prev) => {
              if (!(normTarget in prev)) return prev;
              const next = { ...prev };
              delete next[normTarget];
              saveRevokedDevicesMap(next);
              return next;
            });
            if (payload.key) {
              const nk = payload.key.trim().toUpperCase();
              revokedKeysRef.current.delete(nk);
              setRevokedKeys((prev) => prev.filter((k) => k.trim().toUpperCase() !== nk));
            }
          }
          const snap = await updateDeviceLicenseInCloud({ ...payload, deviceId: normTarget });
          applyCloudSnapshot(snap);
          return Boolean(snap);
        }}
        onClose={requestBack}
        onActivateLic={(lic) => {
          setAccessBlockedSync(false);
          saveTrialRevoked(false);
          setTrialRevoked(false);
          setRevokedDevicesMap((prev) => {
            const norm = deviceId.trim().toUpperCase();
            if (!(norm in prev)) return prev;
            const next = { ...prev };
            delete next[norm];
            saveRevokedDevicesMap(next);
            return next;
          });
          if (lic.activatedKey) {
            const nk = lic.activatedKey.trim().toUpperCase();
            revokedKeysRef.current.delete(nk);
            setRevokedKeys((prev) => prev.filter((k) => k.trim().toUpperCase() !== nk));
          }
          const assignedLic: LicenciaState = { ...lic, adminAssigned: true };
          saveLicencia(assignedLic);
          setLicencia(assignedLic);
          if (isOneYearProPlan(assignedLic)) {
            setAnnualCelebrationOpen(true);
          }
        }}
        onRecordAdminKey={(rec) => {
          const sig = buildAdminKeySignature(rec);
          if (deletedAdminKeySigsRef.current.has(sig)) {
            deletedAdminKeySigsRef.current.delete(sig);
            saveDeletedAdminKeySigs(Array.from(deletedAdminKeySigsRef.current));
          }
          const normDev = rec.deviceId.trim().toUpperCase();
          const normKey = rec.key.trim().toUpperCase();
          revokedKeysRef.current.delete(normKey);
          setRevokedKeys((prev) => prev.filter((k) => k.trim().toUpperCase() !== normKey));
          setRevokedDevicesMap((prev) => {
            if (!(normDev in prev)) return prev;
            const next = { ...prev };
            delete next[normDev];
            saveRevokedDevicesMap(next);
            return next;
          });
          setAdminKeys((prev) => {
            const next = [
              { ...rec, revoked: false, revokedAt: null },
              ...prev.filter((item) => buildAdminKeySignature(item) !== sig),
            ];
            saveAdminKeys(next);
            return next;
          });
        }}
        onDeleteAdminKey={async (rec) => {
          const normDev = normalizeDeviceIdInput(rec.deviceId);
          if (rec.key) {
            const sig = buildAdminKeySignature(rec);
            deletedAdminKeySigsRef.current.add(sig);
            saveDeletedAdminKeySigs(Array.from(deletedAdminKeySigsRef.current));
            setAdminKeys((prev) => {
              const next = prev.filter(
                (item) =>
                  item.id !== rec.id &&
                  buildAdminKeySignature(item) !== sig &&
                  normalizeDeviceIdInput(item.deviceId) !== normDev
              );
              saveAdminKeys(next);
              return next;
            });
          } else {
            setAdminKeys((prev) => {
              const next = prev.filter((item) => normalizeDeviceIdInput(item.deviceId) !== normDev);
              saveAdminKeys(next);
              return next;
            });
          }
          setCloudDevices((prev) =>
            prev.filter((d) => normalizeDeviceIdInput(d.deviceId) !== normDev)
          );
          if (normDev === deviceId.trim().toUpperCase()) {
            setAccessBlockedSync(false);
          }
          try {
            const snap = await deleteAdminKeyInCloud({
              id: rec.id,
              deviceId: normDev,
              key: rec.key || '',
              deleteDevice: true,
            });
            if (snap) {
              applyCloudSnapshot(snap);
            }
          } catch (err) {
            console.error('Error al borrar en nube:', err);
          }
          showToast('Usuario eliminado de la lista de historial');
        }}
        onRevokeDevicePromo={async (targetDeviceId, keyRecordId, keyCode) => {
          const normTarget = normalizeDeviceIdInput(targetDeviceId, deviceId);
          const now = Date.now();
          const matchedHistoryKey = adminKeys.find(
            (item) =>
              (keyRecordId ? item.id === keyRecordId : normalizeDeviceIdInput(item.deviceId) === normTarget) &&
              !item.revoked
          )?.key;
          const matchedDeviceKey = cloudDevices.find(
            (d) => normalizeDeviceIdInput(d.deviceId) === normTarget
          )?.lastKey;
          const resolvedKey = (keyCode || matchedHistoryKey || matchedDeviceKey || '').trim().toUpperCase();

          if (resolvedKey) {
            revokedKeysRef.current.add(resolvedKey);
            setRevokedKeys((prev) => (prev.includes(resolvedKey) ? prev : [...prev, resolvedKey]));
          }

          setAdminKeys((prev) => {
            const next = prev.map((item) => {
              const matchesTarget =
                normalizeDeviceIdInput(item.deviceId) === normTarget ||
                (keyRecordId ? item.id === keyRecordId : false) ||
                (resolvedKey ? item.key.trim().toUpperCase() === resolvedKey : false);
              if (!matchesTarget) return item;
              return { ...item, revoked: true, revokedAt: now };
            });
            saveAdminKeys(next);
            return next;
          });

          setRevokedDevicesMap((prev) => {
            const next = { ...prev, [normTarget]: now };
            saveRevokedDevicesMap(next);
            return next;
          });

          const selfKeyUpper = (licenciaRef.current?.activatedKey || '').trim().toUpperCase();
          if (
            normTarget === deviceId.trim().toUpperCase() ||
            (resolvedKey && selfKeyUpper === resolvedKey)
          ) {
            setAccessBlockedSync(false);
            revokeLocalProAccess({ showMessage: false, markTrialRevoked: true });
          }

          setCloudDevices((prev) =>
            prev.map((d) =>
              normalizeDeviceIdInput(d.deviceId) === normTarget
                ? {
                    ...d,
                    proActive: false,
                    revoked: true,
                    revokedAt: now,
                    blocked: false,
                    blockedAt: null,
                    planCode: 'FREE',
                    planLabel: 'Versión Gratuita',
                    status: 'free',
                    expiresAt: null,
                    trialActive: false,
                    adminAssigned: false,
                    updatedAt: now,
                  }
                : d
            )
          );

          let snap: CloudSyncSnapshot | null = null;
          try {
            snap = await updateDeviceLicenseInCloud({
              deviceId: normTarget,
              key: resolvedKey || undefined,
              revoke: true,
            });
          } catch (err) {
            console.error('Error al revocar promoción en la nube:', err);
            snap = null;
          }
          applyCloudSnapshot(snap);
          if (snap) {
            showToast('Promoción revocada en la nube. El usuario regresó a Versión Gratuita.');
          } else {
            showToast('Error al conectar con la nube para revocar la promoción.');
          }
          return Boolean(snap);
        }}
        onRevokeFreeAccess={async (targetDeviceId, keyCode) => {
          const normTarget = normalizeDeviceIdInput(targetDeviceId, deviceId);
          const now = Date.now();
          const matchedDeviceKey = cloudDevices.find(
            (d) => normalizeDeviceIdInput(d.deviceId) === normTarget
          )?.lastKey;
          const resolvedKey = (keyCode || matchedDeviceKey || '').trim().toUpperCase();

          if (resolvedKey) {
            revokedKeysRef.current.add(resolvedKey);
            setRevokedKeys((prev) => (prev.includes(resolvedKey) ? prev : [...prev, resolvedKey]));
          }

          setAdminKeys((prev) => {
            const next = prev.map((item) =>
              normalizeDeviceIdInput(item.deviceId) === normTarget
                ? { ...item, revoked: true, revokedAt: now }
                : item
            );
            saveAdminKeys(next);
            return next;
          });

          setRevokedDevicesMap((prev) => {
            const next = { ...prev, [normTarget]: now };
            saveRevokedDevicesMap(next);
            return next;
          });

          setCloudDevices((prev) =>
            prev.map((d) =>
              normalizeDeviceIdInput(d.deviceId) === normTarget
                ? {
                    ...d,
                    proActive: false,
                    revoked: true,
                    revokedAt: now,
                    blocked: true,
                    blockedAt: now,
                    planCode: 'BLOCKED',
                    planLabel: 'Bloqueado',
                    status: 'blocked',
                    expiresAt: null,
                  }
                : d
            )
          );

          if (normTarget === deviceId.trim().toUpperCase()) {
            setAccessBlockedSync(true);
            revokeLocalProAccess({ showMessage: false, markTrialRevoked: true });
          }

          let snap: CloudSyncSnapshot | null = null;
          try {
            snap = await updateDeviceLicenseInCloud({
              deviceId: normTarget,
              key: resolvedKey || undefined,
              block: true,
            });
          } catch (err) {
            console.error('Error al revocar acceso en la nube:', err);
            snap = null;
          }
          applyCloudSnapshot(snap);
          if (snap) {
            showToast('Acceso gratuito revocado. El usuario verá un aviso de acceso suspendido.');
          } else {
            showToast('Error al conectar con la nube para revocar el acceso.');
          }
          return Boolean(snap);
        }}
        onImportFormulas={(imported) => {
          setFormulas((prev) => {
            const byId = new Map(prev.map((f) => [f.id, f]));
            for (const f of imported) {
              byId.set(f.id, f);
            }
            const next = Array.from(byId.values());
            saveFormulas(next);
            return next;
          });
        }}
        onImportBackup={handleImportBackup}
        sugerenciasWhatsapp={sugerenciasWhatsapp}
        onSaveSugerenciasWhatsapp={(phone) => {
          if (!phone.trim()) {
            const clean = saveSugerenciasWhatsapp('');
            setSugerenciasWhatsapp(clean);
            return;
          }
          const clean = saveSugerenciasWhatsapp(phone);
          setSugerenciasWhatsapp(clean);
        }}
        trabajosAntesDespues={trabajosAntesDespues}
        onPublishTrabajoAprobado={(item) => {
          setTrabajosAntesDespues((prev) => [
            {
              ...item,
              id: `ad-${Date.now()}`,
              fecha: new Date().toLocaleDateString('es-MX'),
              aprobado: true,
            },
            ...prev,
          ]);
        }}
        onDeleteTrabajoAprobado={(id) => {
          setTrabajosAntesDespues((prev) => prev.filter((t) => t.id !== id));
          showToast('Trabajo eliminado de la galería');
        }}
        referralHistory={referralHistory}
        onAddReferralRecord={(rec) => {
          const updated = addReferralHistoryRecord(rec);
          setReferralHistory(updated);
        }}
        onDeleteReferralRecord={(id) => {
          setReferralHistory((prev) => {
            const next = prev.filter((item) => item.id !== id);
            saveReferralHistory(next);
            return next;
          });
          showToast('Registro de referido eliminado');
        }}
        onShowToast={showToast}
      />

      <RecomendarModal
        open={recomendarOpen}
        deviceId={deviceId}
        defaultSenderName={taller.nombre || taller.responsable || ''}
        referralHistory={referralHistory}
        onClose={requestBack}
        onShowToast={showToast}
      />

      <ColleagueReferralWelcomeModal
        open={isReferralWelcomeShowing}
        referral={savedColleagueReferral}
        referredById={referredById}
        deviceId={deviceId}
        whatsappNumber={sugerenciasWhatsapp}
        onActivateWelcome3Days={handleActivateWelcome3DaysTrial}
        onExploreFree={() => {
          goHome();
          if (!isRunningInIframe() && typeof window !== 'undefined' && window.location.search.includes('ref=')) {
            window.setTimeout(() => {
              try {
                const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
                window.history.replaceState(
                  window.history.state || { app: 'aluminero-pro', depth: 0, view: 'menu' },
                  document.title,
                  cleanUrl
                );
              } catch {
                // ignorar si history.replaceState no está permitido
              }
            }, 80);
          }
        }}
        onShowToast={showToast}
      />

      <OnboardingQuizModal
        open={onboardingQuizOpen}
        onSkip={handleSkipOnboardingQuiz}
        onActivateFreeProTrial={() => {
          saveOnboardingQuizDone(true);
          setOnboardingQuizDone(true);
          handleActivateWelcome3DaysTrial();
        }}
      />

      <SugerenciasModal
        open={sugerenciasOpen}
        whatsappNumber={sugerenciasWhatsapp}
        deviceId={deviceId}
        onClose={requestBack}
        onShowToast={showToast}
      />

      <CalculadoraModal
        open={calculadoraOpen}
        proActive={proActive}
        isAdmin={Boolean(licencia?.adminAssigned || adminShortcutOnBoot)}
        onClose={requestBack}
        onShowToast={showToast}
      />

      {antesDespuesOpen && (
        <ErrorBoundary
          isModal
          resetKey={antesDespuesOpen}
          title="No se pudo abrir la Galería Antes y Después"
          onGoHome={goHome}
        >
          <AntesDespuesModal
            open={antesDespuesOpen}
            trabajos={trabajosAntesDespues}
            whatsappNumber={sugerenciasWhatsapp}
            deviceId={deviceId}
            onSavePersonalTrabajo={(item) => {
              setTrabajosAntesDespues((prev) => [
                {
                  ...item,
                  id: `ad-per-${Date.now()}`,
                  fecha: new Date().toLocaleDateString('es-MX'),
                  aprobado: true,
                  esPersonal: true,
                },
                ...prev,
              ]);
              showToast('Trabajo guardado en tu galería personal (sin internet)', true);
            }}
            onDeletePersonalTrabajo={(id) => {
              setTrabajosAntesDespues((prev) => prev.filter((t) => t.id !== id));
              showToast('Trabajo eliminado de tu galería');
            }}
            onClose={requestBack}
            onShowToast={showToast}
          />
        </ErrorBoundary>
      )}

      <InteractiveTutorialModal
        open={isInteractiveTutorialVisible}
        onClose={handleCloseInteractiveTutorial}
        onFinish={handleCloseInteractiveTutorial}
        onOpenVidrioOptimizer={() => {
          handleCloseInteractiveTutorial();
          requestActiveToolAccess('vidrio', 'Optimizar Cortes (Vidrio 2D)');
        }}
      />

      <HelpFaqModal
        open={faqOpen}
        theme={resolvedTheme}
        onClose={requestBack}
      />

      <MisLineasModal
        open={misLineasModalOpen}
        selectedLineas={misLineas}
        onClose={() => setMisLineasModalOpen(false)}
        onSave={(next) => {
          handleUpdateMisLineas(next);
          showToast(
            next.length > 0
              ? `Mis Líneas de Trabajo guardadas (${next.length})`
              : 'Filtro limpiado: ahora verás todas las líneas',
            true
          );
        }}
      />

      <UnifiedWorkshopGateModal
        open={!hasFullAccess && unifiedGateTarget !== null}
        hasFullAccess={hasFullAccess}
        blocking={false}
        targetToolLabel={unifiedGateTarget?.label || 'Cotización y Cortes'}
        customSubtitle={unifiedGateTarget?.subtitle}
        taller={taller}
        detectedEstado={detectedVisitorEstado}
        googleAuthLoading={googleAuthLoading}
        googleAuthError={googleAuthError}
        onOpenLegalDoc={(docType) => setLegalModalDoc(docType)}
        onContinueWithGoogle={handleConnectGoogle}
        onClose={() => {
          pendingGateCallbackRef.current = null;
          setUnifiedGateTarget(null);
        }}
        onSaveManual={({ nombre, correo, tel, estado, municipio, ubicacion, termsAcceptedAt }) => {
          const phoneGuard = validateWorkshopRegistrationPhone(tel || taller.tel || '', 8);
          if (!phoneGuard.ok) {
            showToast(
              phoneGuard.error || 'Ingresa un número de WhatsApp real para completar el registro.',
              false
            );
            return;
          }
          const acceptedTs = termsAcceptedAt || Date.now();
          saveLegalDisclaimerAccepted(true);
          setLegalAccepted(true);
          saveTermsAcceptedAt(acceptedTs);
          const resolvedResponsable = taller.responsable?.trim() || nombre;
          const resolvedEstado = estado || taller.estado || '';
          const resolvedMunicipio = municipio || taller.municipio || '';
          const resolvedUbicacion =
            ubicacion ||
            [resolvedMunicipio, resolvedEstado].filter(Boolean).join(', ') ||
            taller.ubicacion ||
            '';
          const nextTaller: TallerConfig = {
            ...taller,
            nombre,
            responsable: resolvedResponsable,
            correo,
            tel: tel || taller.tel || '',
            estado: resolvedEstado,
            municipio: resolvedMunicipio,
            ubicacion: resolvedUbicacion,
            termsAcceptedAt: acceptedTs,
          };
          saveTaller(nextTaller);
          setTaller(nextTaller);

          const savedProfile = saveRegisteredUserProfile({
            uid: deviceId,
            nombreCompleto: nombre,
            correo,
            authProvider: 'manual',
            registeredAt: acceptedTs,
            termsAcceptedAt: acceptedTs,
          });
          setRegisteredUserProfile(savedProfile);

          void syncUsuarioToCloud({
            uid: deviceId,
            nombreCompleto: nombre,
            correo,
            tallerNombre: nombre,
            telefono: tel || taller.tel || '',
            estado: resolvedEstado,
            municipio: resolvedMunicipio,
            ubicacion: resolvedUbicacion,
            deviceId,
            authProvider: 'manual',
            plan: proActive ? 'pro' : 'gratis',
            termsAccepted: true,
            termsAcceptedAt: acceptedTs,
            recordSession: true,
          });

          void syncTallerProfileToCloud({
            deviceId,
            nombre,
            responsable: resolvedResponsable,
            tel: tel || taller.tel || '',
            estado: resolvedEstado,
            municipio: resolvedMunicipio,
            ubicacion: resolvedUbicacion,
            banco: taller.banco || '',
            titularCuenta: taller.titularCuenta || '',
            clabeTarjeta: taller.clabeTarjeta || '',
            clienteDefault: taller.clienteDefault || '',
            termsAcceptedAt: acceptedTs,
            preferredTheme: resolvedTheme,
            preferredSkin: skin,
            preferredSkinVariant: normalizeSkinVariantForSkin(skin, skinVariant),
          });
          void syncDeviceToCloud({
            deviceId,
            cliente: nombre,
            tallerNombre: nombre,
            tallerResponsable: resolvedResponsable,
            tallerWhatsapp: tel || taller.tel || '',
            estado: resolvedEstado,
            municipio: resolvedMunicipio,
            ubicacion: resolvedUbicacion,
            termsAcceptedAt: acceptedTs,
            deviceLabel: detectDeviceLabel(),
            eventType: 'open',
            minutesDelta: 0,
            licencia: licenciaRef.current,
          });

          if (
            referredById &&
            referredById.trim().toUpperCase() !== deviceId.trim().toUpperCase()
          ) {
            const normRef = referredById.trim().toUpperCase();
            const normDev = deviceId.trim().toUpperCase();
            const alreadyLogged = loadReferralHistory().some(
              (r) =>
                r.referrerId.trim().toUpperCase() === normRef &&
                r.referredDeviceId.trim().toUpperCase() === normDev
            );
            if (!alreadyLogged) {
              const updatedRefs = addReferralHistoryRecord({
                referrerId: referredById,
                referredDeviceId: deviceId,
                referredName: nombre,
                planCode: 'REG',
                planLabel: 'Registro gratis',
                amountLabel: '$0 MXN',
              });
              setReferralHistory(updatedRefs);
            }
          }

          const targetTool = unifiedGateTarget?.tool;
          setUnifiedGateTarget(null);
          if (!hasFullAccess && !proActive && !promoColegaUsage.promo_colega_usada) {
            handleActivateWelcome3DaysTrial();
          } else {
            showToast(`¡Bienvenido, ${nombre}! Registro guardado en la nube.`, true);
          }
          if (targetTool) {
            executeActiveTool(targetTool);
          }
        }}
      />

      <MissingEstadoModal
        open={
          !missingEstadoDismissed &&
          shouldPromptMissingEstado({
            isUserRegistered: isUserRegisteredAndAccepted,
            isStandaloneQuote: Boolean(standaloneQuoteId),
            isAdminView: displayedView === 'admin',
            isAdminGateOpen: adminAuthOpen || (adminShortcutOnBoot && displayedView === 'admin'),
            isUnifiedGateOpen: unifiedGateTarget !== null,
            hasFirebaseUser: Boolean(firebaseUser?.uid),
            cloudEstadoCheckDone,
            localEstado: taller.estado,
            cloudEstado: cloudProfileEstado,
          })
        }
        saving={savingMissingEstado}
        initialEstado={taller.estado || cloudProfileEstado}
        onDismiss={() => {
          dismissGentleEstadoNotice();
          setMissingEstadoDismissed(true);
        }}
        onSaveEstado={handleSaveQuickEstado}
      />

      <CloudBackupModal
        open={cloudBackupOpen}
        deviceId={deviceId}
        licencia={effectiveLicencia}
        session={cloudAccountSession}
        isEligible={isCloudBackupEligible}
        proActive={proActive}
        syncing={cloudAccountSyncing}
        googleUserEmail={firebaseUser?.email || null}
        googleAuthLoading={googleAuthLoading}
        googleAuthError={googleAuthError}
        pendingSyncCount={offlineSyncQueue.length}
        isOnline={isOnline}
        onConnectGoogle={handleConnectGoogle}
        onDisconnectGoogle={handleDisconnectGoogle}
        onClearGoogleAuthError={() => setGoogleAuthError(null)}
        onClose={requestBack}
        onOpenProPlans={() => openGlobalModal('pro')}
        onRegisterAccount={async (email, password) => {
          const res = await registerCloudAccount({
            email,
            password,
            deviceId,
            licencia: licenciaRef.current,
            backup: buildCurrentCloudBackup(),
          });
          if (!res.ok || !res.sessionToken) {
            return { ok: false, error: res.error || 'No se pudo vincular la cuenta.' };
          }
          const nextSession: CloudAccountSession = {
            email: res.email || email,
            sessionToken: res.sessionToken,
            linkedDeviceId: deviceId,
            lastBackedUpAt: res.lastBackedUpAt ?? Date.now(),
          };
          saveCloudAccountSession(nextSession);
          setCloudAccountSession(nextSession);
          if (res.snapshot) applyCloudSnapshot(res.snapshot);
          showToast(`Correo ${nextSession.email} vinculado y respaldo guardado en la nube`, true);
          return { ok: true };
        }}
        onLoginAccount={async (email, password) => {
          const res = await loginCloudAccount({
            email,
            password,
            deviceId,
            licencia: licenciaRef.current,
          });
          if (!res.ok || !res.sessionToken) {
            return { ok: false, error: res.error || 'No se pudo iniciar sesión.' };
          }

          skipNextAutoBackupRef.current = true;
          saveTrialRevoked(false);
          setTrialRevoked(false);
          setRevokedDevicesMap((prev) => {
            const norm = deviceId.trim().toUpperCase();
            if (!(norm in prev)) return prev;
            const next = { ...prev };
            delete next[norm];
            saveRevokedDevicesMap(next);
            return next;
          });

          if (res.licencia) {
            const restoredLic = normalizeLicenciaState({ ...res.licencia, adminAssigned: true });
            if (restoredLic) {
              saveLicencia(restoredLic);
              setLicencia(restoredLic);
            }
          }

          if (res.backup) {
            try {
              const safeBackup = normalizeCloudBackupPayload(res.backup, DEFAULT_CONTRATO_CLIENTE);
              if (safeBackup) {
                if (safeBackup.hoja) {
                  setHoja(safeBackup.hoja);
                }
                if (Array.isArray(safeBackup.historial)) {
                  setHistorial(safeBackup.historial);
                }
                if (Array.isArray(safeBackup.cotizacionesGuardadas)) {
                  saveCotizacionesGuardadas(safeBackup.cotizacionesGuardadas);
                  setCotizacionesCount(safeBackup.cotizacionesGuardadas.length);
                  window.dispatchEvent(new CustomEvent('aluminero:cotizaciones-updated'));
                }
                if (safeBackup.contratoCliente) {
                  setContratoCliente(safeBackup.contratoCliente);
                }
                if (safeBackup.inventario) {
                  setInventario(safeBackup.inventario);
                }
                if (safeBackup.inventarioHerrajes) {
                  setInventarioHerrajes(safeBackup.inventarioHerrajes);
                }
                if (Array.isArray(safeBackup.sobrantes)) {
                  setSobrantes(safeBackup.sobrantes);
                }
                if (Array.isArray(safeBackup.hojasVidrio)) {
                  setHojasVidrio(safeBackup.hojasVidrio);
                }
                if (Array.isArray(safeBackup.obrasAprobadas)) {
                  setObrasAprobadas(safeBackup.obrasAprobadas);
                }
                if (Array.isArray(safeBackup.notas)) {
                  setNotas(safeBackup.notas);
                }
                if (Array.isArray(safeBackup.formulas)) {
                  setFormulas(safeBackup.formulas);
                }
                if (safeBackup.homeMenuLayout) {
                  setHomeMenuLayout(saveHomeMenuLayout(normalizeHomeMenuLayout(safeBackup.homeMenuLayout)));
                }
                let cloudFinanzasUpdated = false;
                if (Array.isArray(safeBackup.pagosTaller) && safeBackup.pagosTaller.length > 0) {
                  const existing = loadPagosTaller();
                  const byId = new Map<string, PagoProyectoRecord>(existing.map((p) => [p.id, p]));
                  for (const rawPago of safeBackup.pagosTaller) {
                    const p = rawPago as Partial<PagoProyectoRecord> | null;
                    if (p && typeof p.id === 'string' && p.id && typeof p.monto === 'number') {
                      byId.set(p.id, p as PagoProyectoRecord);
                      cloudFinanzasUpdated = true;
                    }
                  }
                  savePagosTaller(Array.from(byId.values()));
                }
                if (Array.isArray(safeBackup.gastosTaller) && safeBackup.gastosTaller.length > 0) {
                  const existing = loadGastosTaller();
                  const byId = new Map<string, GastoTallerRecord>(existing.map((g) => [g.id, g]));
                  for (const rawGasto of safeBackup.gastosTaller) {
                    const g = rawGasto as Partial<GastoTallerRecord> | null;
                    if (g && typeof g.id === 'string' && g.id && typeof g.monto === 'number') {
                      byId.set(g.id, g as GastoTallerRecord);
                      cloudFinanzasUpdated = true;
                    }
                  }
                  saveGastosTaller(Array.from(byId.values()));
                }
                if (cloudFinanzasUpdated) {
                  notifyFinanzasUpdated();
                }
              }
            } catch (backupErr) {
              console.warn('[Aluminero Pro] Error controlado al restaurar respaldo de nube:', backupErr);
            }
          }

          const nextSession: CloudAccountSession = {
            email: res.email || email,
            sessionToken: res.sessionToken,
            linkedDeviceId: deviceId,
            lastBackedUpAt: res.lastBackedUpAt ?? Date.now(),
          };
          saveCloudAccountSession(nextSession);
          setCloudAccountSession(nextSession);
          if (res.snapshot) applyCloudSnapshot(res.snapshot);
          showToast(
            res.replacedPreviousDevice
              ? 'Cuenta restaurada en este equipo. Se cerró la sesión en el celular anterior.'
              : 'Cuenta iniciada y respaldo restaurado en la nube',
            true
          );
          return { ok: true };
        }}
        onSyncNow={async () => {
          if (!cloudAccountSession) return;
          setCloudAccountSyncing(true);
          try {
            const res = await uploadCloudAccountBackup({
              email: cloudAccountSession.email,
              sessionToken: cloudAccountSession.sessionToken,
              deviceId,
              licencia: licenciaRef.current,
              backup: buildCurrentCloudBackup(),
            });
            if (res.sessionExpired) {
              handleRemoteSessionClosed();
              return;
            }
            if (res.ok) {
              const ts = res.updatedAt || Date.now();
              setCloudAccountSession((prev) => (prev ? { ...prev, lastBackedUpAt: ts } : prev));
              if (loadOfflineCotizacionesQueue().length > 0) {
                await flushOfflineCotizacionesQueue(async () => ({ ok: true }));
                setOfflineSyncQueue(loadOfflineCotizacionesQueue());
              }
              showToast('Respaldo de cotizaciones e inventario guardado en la nube', true);
            } else {
              showToast(res.error || 'No se pudo respaldar en la nube');
            }
          } finally {
            setCloudAccountSyncing(false);
          }
        }}
        onLogout={async () => {
          if (cloudAccountSession) {
            await logoutCloudAccount({
              email: cloudAccountSession.email,
              sessionToken: cloudAccountSession.sessionToken,
              deviceId,
            });
          }
          saveCloudAccountSession(null);
          setCloudAccountSession(null);
          showToast('Sesión de respaldo en la nube cerrada en este equipo');
        }}
      />

      <PwaInstallGuideModal
        open={installGuideOpen && !pwa.isInstalled && !isReferralWelcomeShowing}
        isIOS={pwa.isIOS}
        onClose={requestBack}
      />

      <FormulaModal
        open={formulaModalOpen}
        linea={params.linea}
        tolerancias={params.tolerancias}
        formulas={formulas}
        editingFormula={editingFormula}
        onClose={() => {
          setEditingFormula(null);
          requestBack();
        }}
        onSaveFormula={(nombre, linea, tolerancias) => {
          const newId = `f-${Date.now()}`;
          setFormulas((prev) => [...prev, { id: newId, nombre, linea, tolerancias }]);
          setSelectedFormulaId(newId);
          setParams((prev) => ({ ...prev, tolerancias: { ...tolerancias } }));
          setEditingFormula(null);
          showToast('Fórmula personalizada guardada', true);
        }}
        onUpdateFormula={(id, nombre, linea, tolerancias) => {
          setFormulas((prev) =>
            prev.map((f) => (f.id === id ? { ...f, nombre, linea, tolerancias } : f))
          );
          if (selectedFormulaId === id) {
            setParams((prev) => ({ ...prev, tolerancias: { ...tolerancias } }));
          }
          setEditingFormula(null);
          showToast(`Fórmula "${nombre}" actualizada`, true);
        }}
        onApplyFormula={(f) => {
          setSelectedFormulaId(f.id);
          setParams((prev) => ({ ...prev, tolerancias: { ...f.tolerancias } }));
          showToast(`Fórmula "${f.nombre}" aplicada`, true);
        }}
        onDeleteFormula={(id) => {
          setFormulas((prev) => prev.filter((f) => f.id !== id));
          if (editingFormula?.id === id) setEditingFormula(null);
          if (selectedFormulaId === id) {
            setSelectedFormulaId('std');
            setParams((prev) => ({
              ...prev,
              tolerancias: getToleranciasDefaultParaLinea(prev.linea, taller.toleranciasPorLinea),
            }));
          }
          showToast('Fórmula eliminada');
        }}
      />

      <PerfilModal
        perfilId={globalModals.includes('perfil') ? perfilModalId : null}
        fotoRealUrl={perfilModalId ? getPerfilFotoUrl(perfilFotos, perfilModalId, params.linea) : undefined}
        onClose={requestBack}
        onUploadFoto={handleUploadPerfilFoto}
        onRemoveFoto={handleRemovePerfilFoto}
        onCropExistingFoto={handleOpenPerfilCrop}
      />

      <ImageCropModal
        open={Boolean(perfilCropTarget)}
        imageSrc={perfilCropTarget?.imageSrc ?? null}
        title={
          perfilCropTarget
            ? `Recortar foto: ${perfilCropTarget.nombre}`
            : 'Recortar foto de perfil'
        }
        subtitle={
          perfilCropTarget?.codigoRef
            ? `${perfilCropTarget.codigoRef} · Ajusta a 1:1 o 4:3 para tarjetas del Catálogo y Cotización`
            : 'Ajusta a 1:1 o 4:3 para tarjetas del Catálogo y Cotización'
        }
        defaultAspect="1:1"
        defaultFilter="none"
        maxWidth={320}
        quality={0.82}
        allowPhotoReplace={true}
        onCancel={() => setPerfilCropTarget(null)}
        onConfirm={handleConfirmPerfilCrop}
      />

      <RemindersModal
        open={remindersModalOpen}
        onClose={requestBack}
        reminders={cotizacionReminders}
        defaultProyecto={hoja?.proyecto || ''}
        defaultTotal={hojaTotalAprox}
        defaultPartidasCount={safeHojaPartidas.length}
        defaultTelefono={hoja?.clienteTel || contratoCliente?.telefono || ''}
        tallerNombre={taller?.nombre || ''}
        highlightedReminderId={highlightedReminderId}
        onAddReminder={handleAddReminder}
        onUpdateStatus={handleUpdateReminderStatus}
        onSnoozeReminder={handleSnoozeReminder}
        onDeleteReminder={handleDeleteReminder}
        onNotifyNow={handleNotifyReminderNow}
        onTestPushNotification={handleTestPushNotification}
        onRequestPermission={handleRequestPushPermission}
        onShowToast={showToast}
      />

      <FloatingInstallButton
        visible={
          currentView === 'menu' &&
          !homeReorderMode &&
          !pwa.isInstalled &&
          !installFabDismissed &&
          !accessBlocked &&
          !isReferralWelcomeShowing &&
          !onboardingQuizOpen
        }
        onInstall={() => void handleInstallApp(false)}
        onDismiss={() => setInstallFabDismissed(true)}
      />

      {!(currentView === 'menu' && homeReorderMode) && !onboardingQuizOpen && !isReferralWelcomeShowing && (
        <FloatingAssistant
          whatsappNumber={sugerenciasWhatsapp}
          deviceId={deviceId}
          skin={skin}
          skinVariant={skinVariant}
          proActive={proActive}
          currentView={displayedView}
          hasPendingQuote={safeHojaPartidas.length > 0}
          partidasCount={safeHojaPartidas.length}
          historialCount={(historial ?? []).length}
          hasPendingLev={
            Boolean(pendingLevBatch) ||
            (() => {
              try {
                const raw = window.localStorage.getItem('aluminero_levantamiento_borrador_v1');
                if (!raw) return false;
                const parsed = JSON.parse(raw);
                return Array.isArray(parsed?.piezas) && parsed.piezas.length > 0;
              } catch {
                return false;
              }
            })()
          }
          onNavigateView={(v) => navigateTo(v)}
          onNavigateGuideTarget={(target) => {
            if (target === 'ventanas') {
              handleEntrarTrabajo('ventanas');
            } else if (target === 'puertas') {
              handleEntrarTrabajo('puertas');
            } else if (target === 'hoja') {
              handleEntrarHoja();
            } else if (target === 'levantamiento') {
              openLevantamientoLazy();
            } else if (target === 'modulacion') {
              requestActiveToolAccess('modulacion', 'Optimizar Cortes');
            }
          }}
          onOpenLevantamiento={() => window.__alumLev?.open()}
          onOpenTutorial={() => openGlobalModal('tutorial')}
          onOpenPro={() => openGlobalModal('pro')}
          googleConnected={Boolean(firebaseUser)}
          onConnectGoogle={handleConnectGoogle}
          suppressAutoBubble={onboardingTourOpen || isInteractiveTutorialVisible}
          onShowToast={showToast}
        />
      )}

      <AnnualCelebrationOverlay
        open={annualCelebrationOpen}
        onClose={() => setAnnualCelebrationOpen(false)}
        onApplyIndustrialSkin={() => {
          setSkin('industrial');
          saveSkin('industrial');
          showToast('¡Carátula Industrial Pro (1 Año) activada en toda la app!', true);
        }}
      />

      <ReferralGiftRewardModal
        open={referralGiftModalOpen}
        bonusDays={5}
        onViewPlans={() => {
          setReferralGiftModalOpen(false);
          openGlobalModal('pro');
        }}
        onUseFreeDaysNow={() => {
          setReferralGiftModalOpen(false);
          showToast('¡Disfruta tus +5 días PRO extra sumados a tu vigencia!', true);
        }}
      />

      <OnboardingTour
        open={onboardingTourOpen}
        onFinish={handleCompleteOnboardingTour}
        onSkip={handleCompleteOnboardingTour}
      />

      {levModuleLoaded && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-[9970] bg-slate-950/75 flex items-center justify-center p-4">
              <div className="rounded-2xl bg-[#0b1526] border border-sky-400/40 text-white px-5 py-4 text-[13px] font-extrabold shadow-2xl">
                Cargando Levantamiento Rápido y Escáner...
              </div>
            </div>
          }
        >
          <LevantamientoRapido
            autoOpen={true}
            proActive={proActive}
            isAdmin={Boolean(licencia?.adminAssigned || adminShortcutOnBoot)}
            onSetHojaProyecto={handleSetHojaProyectoFromLev}
            onBatchSendToHoja={handleBatchSendToHojaFromLev}
            onOpenModulacion={() => navigateTo('modulacion', { modStep: 1 })}
            onRequireRegistration={requestRegistrationForAction}
            onShowToast={showToast}
          />
        </Suspense>
      )}

      {levBatchConfirmOpen && pendingLevBatch && (
        <div
          id="modal-lev-batch-confirm"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar envío de levantamiento a Hoja de Cotización"
          className="fixed inset-0 z-[9980] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-[420px] max-h-[88vh] overflow-y-auto rounded-2xl bg-white text-slate-900 p-5 shadow-2xl border border-slate-200">
            <h2 className="m-0 text-[18px] font-extrabold text-slate-900">
              Ya hay partidas en tu Hoja
            </h2>
            <p className="m-0 mt-2 text-[13px] text-slate-600 leading-relaxed">
              Tu Hoja de Cotización tiene actualmente{' '}
              <strong>{safeHojaPartidas.length} partida(s)</strong>. Se enviarán{' '}
              <strong>{(pendingLevBatch.partidas ?? []).length} nueva(s)</strong> desde el levantamiento de{' '}
              <strong>{pendingLevBatch.draft?.cliente || 'Cliente General'}</strong>.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                id="btn-lev-batch-replace"
                onClick={() => {
                  const batch = pendingLevBatch;
                  requestBack();
                  commitBatchPartidasToHoja(
                    'replace',
                    batch.draft,
                    batch.partidas,
                    batch.skippedProCount
                  );
                }}
                className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[13.5px] cursor-pointer"
              >
                Reemplazar partidas actuales
              </button>
              <button
                type="button"
                id="btn-lev-batch-append"
                onClick={() => {
                  const batch = pendingLevBatch;
                  requestBack();
                  commitBatchPartidasToHoja(
                    'append',
                    batch.draft,
                    batch.partidas,
                    batch.skippedProCount
                  );
                }}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[13.5px] cursor-pointer"
              >
                Agregar a las existentes
              </button>
              <button
                type="button"
                id="btn-lev-batch-cancel"
                onClick={() => {
                  setPendingLevBatch(null);
                  requestBack();
                }}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[13px] cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {accessBlocked && !adminModalOpen && !adminAuthOpen && currentView !== 'admin' && (
        <div
          id="modal-access-suspended"
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-[9990] bg-slate-950/95 backdrop-blur-sm flex items-center justify-center p-5"
        >
          <div className="w-full max-w-[400px] max-h-[88vh] overflow-y-auto rounded-2xl bg-white text-slate-900 p-6 shadow-2xl border border-red-200 text-center">
            <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center text-[28px]">
              ⛔
            </div>
            <h2 className="m-0 text-[19px] font-extrabold text-slate-900">Acceso suspendido</h2>
            <p className="m-0 mt-2 text-[13.5px] text-slate-600 leading-relaxed">
              El acceso a Aluminero Pro para este equipo (
              <span className="mono font-bold text-slate-800">{deviceId}</span>) fue suspendido por el administrador.
            </p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  await verifyAndSyncClientStatus();
                  if (accessBlockedRef.current) {
                    showToast('El acceso de este equipo sigue suspendido.');
                  } else {
                    showToast('Acceso restablecido', true);
                  }
                }}
                className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-[13.5px] cursor-pointer"
              >
                Verificar estado
              </button>
              <button
                type="button"
                onClick={() => openGlobalModal('adminAuth')}
                className="text-[11.5px] font-semibold text-slate-500 hover:text-slate-800 bg-transparent border-0 py-1 cursor-pointer"
              >
                Acceso Administrador
              </button>
            </div>
          </div>
        </div>
      )}

      {swWaitingWorker && !swUpdateDismissed && (
        <div
          id="pwa-update-modal"
          role="alertdialog"
          aria-live="polite"
          aria-label="Actualización disponible de Aluminero Pro"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[10050] w-[min(440px,calc(100vw-24px))] rounded-2xl border border-blue-400/50 bg-[#0B1528]/95 backdrop-blur-md text-white p-4 shadow-2xl"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/25 border border-blue-400/40 text-sky-300 flex items-center justify-center shrink-0 text-[18px]">
              🔄
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-extrabold text-white leading-snug">
                ¡Hay una nueva actualización disponible!
              </div>
              <p className="m-0 mt-0.5 text-[12px] text-slate-300 leading-snug">
                Aluminero Pro • v{APP_VERSION} tiene mejoras listas para aplicar sin perder tus datos locales.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  id="btn-pwa-update-now"
                  disabled={swUpdateApplying}
                  onClick={handleApplyPwaUpdate}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-70 text-white text-[12.5px] font-extrabold border border-blue-400/50 cursor-pointer shadow-md"
                >
                  {swUpdateApplying ? 'Actualizando...' : 'Actualizar ahora'}
                </button>
                <button
                  type="button"
                  id="btn-pwa-update-later"
                  disabled={swUpdateApplying}
                  onClick={handleDismissPwaUpdate}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-200 text-[12.5px] font-bold border border-slate-600 cursor-pointer"
                >
                  Más tarde
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {contratoDesdeHistorial && (
        <ErrorBoundary
          resetKey={contratoDesdeHistorial.cotizacionFolio}
          title="No se pudo abrir el editor de Contrato"
          onGoHome={() => setContratoDesdeHistorial(null)}
        >
          <Suspense
            fallback={
              <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4">
                <div className="rounded-2xl bg-white text-slate-900 px-5 py-4 text-[13px] font-extrabold shadow-xl">
                  Cargando Contrato de Cotización #{contratoDesdeHistorial.cotizacionFolio}...
                </div>
              </div>
            }
          >
            <LazyHistorialContratoModal
              open={Boolean(contratoDesdeHistorial)}
              hoja={contratoDesdeHistorial.hoja}
              taller={taller}
              cliente={contratoDesdeHistorial.cliente}
              onUpdateCliente={(patch) => {
                setContratoCliente((prev) => ({ ...prev, ...patch }));
                setContratoDesdeHistorial((prev) =>
                  prev ? { ...prev, cliente: { ...prev.cliente, ...patch } } : prev
                );
              }}
              onUpdateProyecto={(proyecto) =>
                setContratoDesdeHistorial((prev) =>
                  prev ? { ...prev, hoja: { ...prev.hoja, proyecto } } : prev
                )
              }
              onToggleIva={(incluirIva) =>
                setContratoDesdeHistorial((prev) =>
                  prev ? { ...prev, hoja: { ...prev.hoja, incluirIva } } : prev
                )
              }
              onUpdateTaller={(patch) => setTaller((prev) => ({ ...prev, ...patch }))}
              onClose={() => setContratoDesdeHistorial(null)}
              onShowToast={showToast}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      <FreeQuoteLimitModal
        open={freeQuoteLimitModalOpen}
        usedCount={freeQuotesUsed}
        deviceId={deviceId}
        canActivateWelcome3Days={canActivateWelcome3Days}
        onActivateWelcome3Days={() => {
          setFreeQuoteLimitModalOpen(false);
          handleActivateWelcome3DaysTrial();
        }}
        onWhatsappClick={handleTrackProWhatsappClicked}
        onClose={() => setFreeQuoteLimitModalOpen(false)}
        onOpenProPlans={() => openGlobalModal('pro')}
      />

      {saveQuoteTrialOfferOpen && canActivateWelcome3Days && (
        <div
          id="modal-contextual-trial-save-quote"
          role="dialog"
          aria-modal="false"
          aria-label="Activa tus 3 Días PRO Gratis"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[9500] w-[min(94vw,460px)] rounded-2xl border border-amber-300 bg-gradient-to-br from-[#0B2545] to-[#1D4ED8] text-white p-4 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="m-0 text-[13.5px] font-black leading-snug">
                🎁 Activa tus 3 Días PRO Gratis
              </p>
              <p className="m-0 mt-1 text-[11.5px] text-blue-100 leading-snug">
                Desbloquea cotizaciones ilimitadas, respaldo en la nube y documentos 100% marca blanca sin marca al pie.
              </p>
            </div>
            <button
              type="button"
              id="btn-close-contextual-trial-save-quote"
              onClick={() => setSaveQuoteTrialOfferOpen(false)}
              aria-label="Cerrar oferta de prueba"
              className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 text-white border-0 font-bold text-[14px] cursor-pointer shrink-0"
            >
              ×
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setSaveQuoteTrialOfferOpen(false)}
              className="min-h-[36px] px-3 rounded-xl border border-white/30 bg-transparent hover:bg-white/10 text-white text-[12px] font-bold cursor-pointer"
            >
              Ahora no
            </button>
            <button
              type="button"
              id="btn-contextual-trial-save-quote-activate"
              onClick={() => {
                setSaveQuoteTrialOfferOpen(false);
                handleActivateWelcome3DaysTrial();
              }}
              className="min-h-[36px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[12.5px] font-black border-0 cursor-pointer shadow-md"
            >
              Activar 3 Días PRO Gratis
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className={`pointer-events-none fixed left-1/2 -translate-x-1/2 z-[10000] px-4 py-2.5 rounded-xl text-[13.5px] font-bold shadow-2xl max-w-[90vw] text-center ${
            toast.topSuccess
              ? 'top-[70px] bg-gradient-to-br from-green-600 to-green-700 text-white border border-green-300 toast-slide-down'
              : 'bottom-5 bg-slate-900 text-white border border-slate-600'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary isRoot title="Aluminero Pro detectó un error al cargar">
      <AppContent />
    </ErrorBoundary>
  );
}
