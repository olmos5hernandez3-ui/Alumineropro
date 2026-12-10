import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  Clock,
  Copy,
  Crown,
  DollarSign,
  Download,
  Edit3,
  Eraser,
  ExternalLink,
  Gift,
  Globe,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  PieChart as PieChartIcon,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Store,
  Trash2,
  TrendingUp,
  Upload,
  UserCheck,
  Users,
  Video,
} from 'lucide-react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  type User,
} from 'firebase/auth';
import { collection, getDocsFromServer } from 'firebase/firestore';
import {
  auth,
  db,
  getLastGoogleRedirectOutcome,
  isFirebaseAdminUser,
  isFirestoreOfflineError,
  isFirestorePermissionDeniedError,
  signOutFirebase,
  subscribeFirebaseAuth,
} from '../firebase';
import { CollapsibleAccordion } from './CollapsibleAccordion';
import { AdminProveedoresTab } from './AdminProveedoresTab';
import {
  buildEstadoTrafficRanking,
  fetchVisitasPorEstadoCloud,
  type EstadoVisitRecord,
} from '../utils/estadoVisitTracker';

const LazyAdminCatalogImporterTab = React.lazy(() =>
  import('./AdminCatalogImporterTab').then((m) => ({ default: m.AdminCatalogImporterTab }))
);
import {
  downloadUpdatedOfficialCatalogJson,
  fetchCatalogImportHistory,
  fetchGlobalCatalogVersion,
  publishGlobalCatalogAndImages,
  type PublishGlobalCatalogProgress,
  type PublishGlobalCatalogResult,
} from '../utils/catalogCloudService';
import {
  FIRESTORE_QUOTA_NOTICE_EVENT,
  isFirestoreQuotaCircuitOpen,
  isFirestoreQuotaExceededError,
  markFirestoreQuotaExceeded,
  QUOTA_EXCEEDED_FRIENDLY_MESSAGE,
} from '../utils/smartFirestoreCache';
import {
  DEFAULT_CATALOG_VERSION,
  formatCatalogVersionBadge,
} from '../utils/catalogGlobalLogic';
import { loadLocalCatalogVersion } from '../utils/storageHelpers';
import {
  extractFirebaseAuthCode,
  formatAdminAuthDiagnostic,
  shouldAdminFallbackToRedirect,
  type AdminAuthDiagnostic,
} from '../utils/firebaseAuthHelpers';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AdminMessageItem,
  AdminMessageType,
  APP_VERSION,
  buildAdminWelcomeMessage,
  buildHistorialMaterialsPieData,
  buildMonthlyQuotesSeries,
  buildTopMaterialsSeries,
  buildUsersByEstadoAudit,
  buildWhatsAppDirectUrl,
  CloudDeviceRecord,
  DEFAULT_REFERENCE_PRICES,
  ESTADOS_MEXICO,
  filterAdminRecordsByResetBaseline,
  formatClientHeaderDisplay,
  formatCombinedClientLabel,
  formatMxPhoneDashed,
  generateActivationKey,
  generatePermanentTestKey,
  generateRandomMxPhonePlaceholder,
  identifyTestDevicesToClean,
  purgeLocalTestDeviceRecords,
  inferEstadoFromUbicacion,
  isColleaguePromoPlan,
  isFreeTestProRecord,
  isProActive,
  isUnassignedAutoTrialDevice,
  LineaId,
  LINEAS_CONFIG,
  normalizeDeviceIdInput,
  normalizeEstadoMexico,
  parseTutorialVideoUrl,
  parseWhatsappKeyRequestMessage,
  PLANS,
  ReferencePriceItem,
  ReferencePricesDoc,
  SIN_ESTADO_FILTER,
  SIN_ESTADO_LABEL,
  TODO_MEXICO_FILTER,
  TUTORIAL_VIDEO_CATEGORIES,
  TutorialVideoCategoryId,
  UsageStats30d,
} from '../utils/alumineroLogic';
import {
  AdminKeyRecord,
  AlumineroBackupPayload,
  compressImageToDataUrl,
  DEFAULT_CATALOG_VIGENCIA_LABEL,
  formatDateTimeExact,
  FormulaPersonalizada,
  LicenciaState,
  loadCotizacionesGuardadas,
  loadTutorialVideosCache,
  parseBackupPayload,
  ReferralHistoryRecord,
  saveTutorialVideosCache,
  TrabajoAntesDespuesItem,
  TutorialVideoItem,
  validateWhatsappNumber,
} from '../utils/storageHelpers';
import {
  computeActiveDevicesMetrics,
  computeAdminAudience7dAndTopSections,
  loadLocalSectionAnalytics,
} from '../utils/marginTrafficLight';
import {
  cleanupTestDevicesCloud,
  CloudSessionFeedItem,
  CloudUsuarioRecord,
  deleteAdminMessageCloud,
  deleteSingleUserPermanentlyCloud,
  deleteTutorialVideoCloud,
  fetchAdminMessagesOnce,
  fetchDeepHistoricalFirestoreRegistry,
  fetchLiveCloudUsuariosFromServer,
  fetchReferencePricesOnce,
  fetchTutorialVideosCloud,
  saveReferencePricesCloud,
  saveTutorialVideoCloud,
  sendAdminMessageCloud,
} from '../utils/cloudSync';
import {
  buildUnifiedAdminDevicesDirectory,
  clearAdminLocalTelemetry,
  countLocalTelemetryHits,
  filterUnifiedAdminDevices,
  formatDeviceLastSeenLabel,
  identifySafeTestCleanupPlan,
  isExplicitOrPatternTestDevice,
  isProtectedAdminAccount,
  mergeConsolidatedIntoLocalRegistry,
  purgeFakeEntriesFromLocalDeviceRegistry,
  removeDevicesFromLocalRegistry,
  UnifiedAdminDeviceRow,
  UnifiedPlanTier,
  upsertLocalDeviceRegistryEntry,
} from '../utils/adminDevicesLogic';
import {
  CLOUDFLARE_HEADERS_TXT,
  CLOUDFLARE_REDIRECTS_TXT,
  ensureJSZipLoaded,
  escapeInlineScriptContent,
  escapeInlineStyleContent,
  FALLBACK_MANIFEST_JSON,
  FALLBACK_SW_JS,
  injectDeviceSeedIntoHtml,
} from './Modals';

export interface AdminDashboardViewProps {
  deviceId: string;
  licencia: LicenciaState | null;
  adminKeys: AdminKeyRecord[];
  revokedDevicesMap: Record<string, number>;
  revokedKeys: string[];
  cloudDevices: CloudDeviceRecord[];
  cloudStats: UsageStats30d;
  cloudConnected: boolean;
  cloudRefreshing: boolean;
  cloudLastSyncAt: number | null;
  formulas: FormulaPersonalizada[];
  backupData: AlumineroBackupPayload;
  onExit: () => void;
  onActivateLic: (lic: LicenciaState) => void;
  onRecordAdminKey: (rec: AdminKeyRecord) => void;
  onDeleteAdminKey: (rec: AdminKeyRecord) => void;
  onRefreshCloud: () => Promise<void> | void;
  onCloudActivateDevice: (params: {
    deviceId: string;
    cliente: string;
    planCode: string;
    planLabel: string;
    expiresAt: number | null;
    key: string;
    dias: number | null;
    revoke?: boolean;
    recordKeyOnly?: boolean;
    resetPromoColega?: boolean;
  }) => Promise<boolean | void> | void;
  onRevokePromo: (targetDeviceId: string, keyCode?: string) => Promise<boolean | void> | void;
  onRevokeFreeAccess: (targetDeviceId: string, keyCode?: string) => Promise<boolean | void> | void;
  onResetPromoColega: (targetDeviceId: string) => Promise<boolean | void> | void;
  onImportFormulas: (list: FormulaPersonalizada[]) => void;
  onImportBackup: (payload: AlumineroBackupPayload) => void;
  sugerenciasWhatsapp: string;
  onSaveSugerenciasWhatsapp: (phone: string) => void;
  trabajosAntesDespues: TrabajoAntesDespuesItem[];
  onPublishTrabajoAprobado: (item: Omit<TrabajoAntesDespuesItem, 'id' | 'fecha' | 'aprobado'>) => void;
  onDeleteTrabajoAprobado: (id: string) => void;
  referralHistory: ReferralHistoryRecord[];
  onAddReferralRecord: (rec: Omit<ReferralHistoryRecord, 'id' | 'createdAt'>) => void;
  onDeleteReferralRecord: (id: string) => void;
  onResetCounters?: () => void;
  catalogVigenciaLabel?: string;
  onUpdateCatalogVigenciaLabel?: (next: string) => Promise<void> | void;
  onShowToast: (msg: string, topSuccess?: boolean) => void;
}

const ADMIN_COUNTERS_RESET_KEY = 'aluminero_admin_counters_reset_at_v2';

type AdminTabId = 'dashboard' | 'graficas' | 'claves' | 'referidos' | 'precios' | 'mensajes' | 'herramientas' | 'videos' | 'proveedores' | 'importador';
type PlanFilterId = 'todos' | 'gratis' | 'colega3d' | '30d' | '90d' | '365d' | 'bloqueados';
type ChartGranularity = 'week' | 'month';
type RegisteredDevicesFilterId = 'todos' | 'gratis' | 'prueba3d' | 'pro';

function getIsoWeekLabel(ts: number): { sortKey: string; label: string } {
  const d = new Date(ts);
  const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const wk = String(weekNo).padStart(2, '0');
  return {
    sortKey: `${utc.getUTCFullYear()}-W${wk}`,
    label: `Sem ${wk}`,
  };
}

function getMonthLabel(ts: number): { sortKey: string; label: string } {
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mm = d.getMonth();
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  return {
    sortKey: `${yyyy}-${String(mm + 1).padStart(2, '0')}`,
    label: `${months[mm]} ${String(yyyy).slice(2)}`,
  };
}

const QUICK_PLAN_OPTIONS = [
  { id: 'colega', label: 'Colega 3 días', planIdx: 0, code: 'G', days: 3, fullLabel: 'Regalo / Promo Colega 3 días' },
  { id: '30d', label: 'PRO 30 días', planIdx: 1, code: 'M', days: 30, fullLabel: 'Promo 30 Días PRO' },
  { id: '90d', label: 'PRO 90 días', planIdx: 2, code: 'Q', days: 90, fullLabel: 'Plan 90 Días PRO' },
  { id: '365d', label: 'PRO 1 Año', planIdx: 3, code: 'A', days: 365, fullLabel: 'Plan 1 Año PRO' },
];

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  deviceId,
  licencia,
  adminKeys,
  revokedDevicesMap,
  revokedKeys,
  cloudDevices,
  cloudConnected,
  cloudRefreshing,
  cloudLastSyncAt,
  formulas,
  backupData,
  onExit,
  onActivateLic,
  onRecordAdminKey,
  onDeleteAdminKey,
  onRefreshCloud,
  onCloudActivateDevice,
  onRevokePromo,
  onRevokeFreeAccess,
  onResetPromoColega,
  onImportFormulas,
  onImportBackup,
  sugerenciasWhatsapp,
  onSaveSugerenciasWhatsapp,
  trabajosAntesDespues,
  onPublishTrabajoAprobado,
  onDeleteTrabajoAprobado,
  referralHistory,
  onAddReferralRecord,
  onDeleteReferralRecord,
  onResetCounters,
  catalogVigenciaLabel,
  onUpdateCatalogVigenciaLabel,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTabId>('dashboard');
  const [vigenciaDraft, setVigenciaDraft] = useState<string>(
    () => catalogVigenciaLabel || DEFAULT_CATALOG_VIGENCIA_LABEL
  );
  const [vigenciaSaving, setVigenciaSaving] = useState(false);

  useEffect(() => {
    if (catalogVigenciaLabel) {
      setVigenciaDraft(catalogVigenciaLabel);
    }
  }, [catalogVigenciaLabel]);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [countersResetAt, setCountersResetAt] = useState<number>(() => {
    try {
      const saved = window.localStorage.getItem(ADMIN_COUNTERS_RESET_KEY);
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
      }
      // Por defecto 0 para mostrar en tiempo real todos los dispositivos en Firestore (Gratuitos y PRO)
      return 0;
    } catch {
      return 0;
    }
  });
  const [confirmResetCounters, setConfirmResetCounters] = useState(false);
  const [confirmCleanupTestDevicesOpen, setConfirmCleanupTestDevicesOpen] = useState(false);
  const [cleanupTestDevicesBusy, setCleanupTestDevicesBusy] = useState(false);
  useEffect(() => {
    if (!confirmCleanupTestDevicesOpen) return;
    try {
      window.scrollTo(0, 0);
    } catch {
      // ignore
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !cleanupTestDevicesBusy) {
        setConfirmCleanupTestDevicesOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmCleanupTestDevicesOpen, cleanupTestDevicesBusy]);
  const [searchQuery, setSearchQuery] = useState('');
  const [planFilter, setPlanFilter] = useState<PlanFilterId>('todos');
  const [estadoFilter, setEstadoFilter] = useState<string>(TODO_MEXICO_FILTER);
  const [registeredDevicesSearch, setRegisteredDevicesSearch] = useState('');
  const [registeredDevicesStatusFilter, setRegisteredDevicesStatusFilter] =
    useState<RegisteredDevicesFilterId>('todos');
  const [localDeviceRegistry, setLocalDeviceRegistry] = useState<CloudDeviceRecord[]>(() =>
    purgeFakeEntriesFromLocalDeviceRegistry(deviceId).kept
  );
  const autoPurgedSignatureRef = useRef<string>('');
  const [telemetryRefreshTick, setTelemetryRefreshTick] = useState(0);
  const [chartGranularity, setChartGranularity] = useState<ChartGranularity>('week');
  const [expandedUserDevId, setExpandedUserDevId] = useState<string | null>(null);
  const [expandedActionDevId, setExpandedActionDevId] = useState<string | null>(null);
  const [accEnLineaAhoraOpen, setAccEnLineaAhoraOpen] = useState(true);
  const [accAudiencia7dOpen, setAccAudiencia7dOpen] = useState(false);
  const [accCloudUsuariosOpen, setAccCloudUsuariosOpen] = useState(false);
  const [accAuditoriaUsuariosOpen, setAccAuditoriaUsuariosOpen] = useState(false);
  const [accHerramientasRespaldoOpen, setAccHerramientasRespaldoOpen] = useState(false);
  const [accGaleriaAntesDespuesOpen, setAccGaleriaAntesDespuesOpen] = useState(false);
  const [busyDeviceId, setBusyDeviceId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [phonePlaceholder] = useState<string>(() => generateRandomMxPhonePlaceholder());
  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const [firebaseAuthBusy, setFirebaseAuthBusy] = useState(false);
  const [firebaseAuthDiagnostic, setFirebaseAuthDiagnostic] = useState<AdminAuthDiagnostic | null>(
    null
  );
  const [serverDevicesCount, setServerDevicesCount] = useState<number | null>(null);
  const [serverDevicesList, setServerDevicesList] = useState<CloudDeviceRecord[] | null>(null);
  const [historicalFirestoreDevices, setHistoricalFirestoreDevices] = useState<CloudDeviceRecord[] | null>(null);
  const [historicalSyncMeta, setHistoricalSyncMeta] = useState<{
    totalUnique: number;
    rawRecordsScanned: number;
    mergedDuplicatesCount: number;
    collectionsWithData: string[];
    syncedAt: number;
  } | null>(null);
  const [historicalSyncBusy, setHistoricalSyncBusy] = useState(false);
  const [serverUsuariosCount, setServerUsuariosCount] = useState<number | null>(null);
  const [serverUsuariosList, setServerUsuariosList] = useState<CloudUsuarioRecord[] | null>(null);
  const [serverRecentSessions, setServerRecentSessions] = useState<CloudSessionFeedItem[]>([]);
  const [cloudUsuariosSubTab, setCloudUsuariosSubTab] = useState<'usuarios' | 'sesiones'>('usuarios');
  const [cloudUsuariosSearch, setCloudUsuariosSearch] = useState('');
  const [serverSyncBusy, setServerSyncBusy] = useState(false);
  const [serverLastSyncAt, setServerLastSyncAt] = useState<number | null>(null);
  const [serverSyncFeedback, setServerSyncFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    syncedAt: number;
  } | null>(null);
  const [globalCatalogVersion, setGlobalCatalogVersion] = useState<number>(() =>
    Math.max(loadLocalCatalogVersion(), DEFAULT_CATALOG_VERSION)
  );
  const [publishGlobalBusy, setPublishGlobalBusy] = useState(false);
  const [publishGlobalProgress, setPublishGlobalProgress] =
    useState<PublishGlobalCatalogProgress | null>(null);
  const [devicesPermissionNotice, setDevicesPermissionNotice] = useState<string | null>(null);
  const lastSyncedAdminUidRef = useRef<string | null>(null);
  const onRefreshCloudRef = useRef(onRefreshCloud);
  onRefreshCloudRef.current = onRefreshCloud;
  const onShowToastRef = useRef(onShowToast);
  onShowToastRef.current = onShowToast;

  useEffect(() => {
    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ version?: number }>).detail;
      if (detail?.version && detail.version > 0) {
        setGlobalCatalogVersion(detail.version);
      } else {
        setGlobalCatalogVersion(Math.max(loadLocalCatalogVersion(), DEFAULT_CATALOG_VERSION));
      }
    };
    window.addEventListener('aluminero:cloud-catalog-updated', onUpdated);
    return () => {
      window.removeEventListener('aluminero:cloud-catalog-updated', onUpdated);
    };
  }, []);

  const [lastPublishedGlobalResult, setLastPublishedGlobalResult] =
    useState<PublishGlobalCatalogResult | null>(null);
  const [downloadingOfficialJson, setDownloadingOfficialJson] = useState(false);

  const handlePublishGlobalCatalogFromAdmin = async () => {
    if (publishGlobalBusy) return;
    setPublishGlobalBusy(true);
    setPublishGlobalProgress({
      stage: 'Sincronizando perfiles y recortes WebP a catalogo_global...',
      done: 0,
      total: 1,
    });
    setServerSyncFeedback(null);
    try {
      const res = await publishGlobalCatalogAndImages({
        onProgress: (p) => setPublishGlobalProgress(p),
      });
      setGlobalCatalogVersion(res.version);
      setLastPublishedGlobalResult(res);
      const msg = `Catálogo v${res.version} publicado globalmente (${res.totalPublished} piezas · ${res.totalWithImages} recortes WebP) para todos los usuarios.`;
      setServerSyncFeedback({
        type: 'success',
        message: msg,
        syncedAt: Date.now(),
      });
      onShowToast(`✅ ${msg}`, true);
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'AUTH_REQUIRED'
          ? 'Conecta tu cuenta Google de Administrador para publicar el catálogo global.'
          : err instanceof Error
            ? err.message
            : 'No se pudo publicar el catálogo global en Firestore.';
      setServerSyncFeedback({
        type: 'error',
        message: msg,
        syncedAt: Date.now(),
      });
      onShowToast(msg);
    } finally {
      setPublishGlobalBusy(false);
      setPublishGlobalProgress(null);
    }
  };

  const handleDownloadOfficialCatalogJsonFromAdmin = async () => {
    if (downloadingOfficialJson) return;
    setDownloadingOfficialJson(true);
    try {
      const exported = await downloadUpdatedOfficialCatalogJson({
        version: lastPublishedGlobalResult?.version || globalCatalogVersion,
        perfiles: lastPublishedGlobalResult?.perfiles,
        herrajes: lastPublishedGlobalResult?.herrajes,
      });
      onShowToast(
        `✅ Descargado catalogos-oficiales.json (v${exported.version} · ${exported.totalItems} piezas, ${exported.totalWithImages} recortes WebP).`,
        true
      );
    } catch (err) {
      onShowToast(
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el respaldo catalogos-oficiales.json.'
      );
    } finally {
      setDownloadingOfficialJson(false);
    }
  };

  const fetchDevicesFromServerDirect = async (options?: {
    silent?: boolean;
    deepHistory?: boolean;
  }) => {
    if (serverSyncBusy || historicalSyncBusy) return;
    setServerSyncBusy(true);
    if (options?.deepHistory) {
      setHistoricalSyncBusy(true);
      // Limpiar cualquier corte de reinicio local que oculte registros históricos
      setCountersResetAt(0);
      try {
        window.localStorage.setItem(ADMIN_COUNTERS_RESET_KEY, '0');
      } catch {
        // ignore storage quota issues
      }
    }
    if (!options?.silent) {
      setServerSyncFeedback(null);
    }
    try {
      // Optimización v1.0.68:
      // - Evita doble lectura de /usuarios (solo fetchLiveCloudUsuariosFromServer)
      // - El escaneo profundo de 12 colecciones (fetchDeepHistoricalFirestoreRegistry) se ejecuta
      //   ÚNICAMENTE cuando el usuario pulsa "Sincronizar historial de Firestore" (deepHistory: true).
      const [usuariosRes, devicesRes, historicalRes] = await Promise.all([
        fetchLiveCloudUsuariosFromServer(),
        getDocsFromServer(collection(db, 'devices'))
          .then((snapshot) => ({
            ok: true as const,
            size: snapshot.size,
            devices: snapshot.docs.map((docSnap) => {
              const data = docSnap.data() as CloudDeviceRecord;
              const devId = normalizeDeviceIdInput(data?.deviceId || docSnap.id) || docSnap.id;
              return {
                ...data,
                deviceId: devId,
              };
            }),
          }))
          .catch((err) => ({ ok: false as const, err })),
        options?.deepHistory
          ? fetchDeepHistoricalFirestoreRegistry()
          : Promise.resolve({
              ok: false as const,
              devices: [] as CloudDeviceRecord[],
              rawRecordsScanned: 0,
              mergedDuplicatesCount: 0,
              collectionsWithData: [] as string[],
              allPermissionDenied: false,
              isQuotaExceeded: false,
            }),
      ]);

      // Sincronizar cachés complementarios bajo demanda al pulsar los botones manuales
      if (options?.deepHistory) {
        void fetchCatalogImportHistory(true).catch(() => {});
      } else if (!options?.silent) {
        void fetchGlobalCatalogVersion(true)
          .then((meta) => {
            if (meta?.version) {
              setGlobalCatalogVersion(Math.max(meta.version, DEFAULT_CATALOG_VERSION));
            }
          })
          .catch(() => {});
      }

      const quotaHit =
        Boolean(historicalRes.isQuotaExceeded) ||
        (!devicesRes.ok && isFirestoreQuotaExceededError(devicesRes.err)) ||
        (!usuariosRes.ok &&
          isFirestoreQuotaExceededError(new Error(usuariosRes.errorMessage || '')));

      if (quotaHit && !usuariosRes.ok && !devicesRes.ok && !historicalRes.ok) {
        markFirestoreQuotaExceeded();
        setServerSyncFeedback({
          type: 'error',
          message: QUOTA_EXCEEDED_FRIENDLY_MESSAGE,
          syncedAt: Date.now(),
        });
        if (!options?.silent) {
          onShowToastRef.current(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
        }
        return;
      }

      if (!usuariosRes.ok && !devicesRes.ok && !historicalRes.ok) {
        if (historicalRes.allPermissionDenied) {
          throw Object.assign(new Error('permission-denied'), { code: 'permission-denied' });
        }
        throw (!devicesRes.ok ? devicesRes.err : null) || new Error(usuariosRes.errorMessage || 'Error al consultar Firebase');
      }

      setDevicesPermissionNotice(null);
      const syncedNow = Date.now();
      let resolvedCount = 0;

      // Depuración automática y permanente de registros ficticios / de prueba / sin teléfono válido
      // (protegiendo siempre la cuenta Admin olmos5hernandez3@gmail.com y talleres reales con teléfono válido)
      let cleanServerDevices = devicesRes.ok ? devicesRes.devices : null;
      let cleanHistoricalDevices = historicalRes.ok ? historicalRes.devices : null;
      let cleanServerUsuarios = usuariosRes.ok ? usuariosRes.usuarios : null;

      if (isFirebaseAdminUser(auth.currentUser)) {
        const selfUid = auth.currentUser?.uid || null;
        const candidateDir = buildUnifiedAdminDevicesDirectory({
          cloudDevices: cleanServerDevices || cloudDevices,
          historicalRecords: cleanHistoricalDevices,
          serverUsuarios: cleanServerUsuarios,
          adminKeys,
          localRegistry: localDeviceRegistry,
          selfDeviceId: deviceId,
          selfTallerNombre: backupData.taller?.nombre,
          selfTallerTel: backupData.taller?.tel,
          selfTallerEstado: backupData.taller?.estado,
          selfTallerMunicipio: backupData.taller?.municipio,
          selfTallerUbicacion: backupData.taller?.ubicacion,
          selfClienteDefault: backupData.taller?.clienteDefault,
          selfLicencia: licencia,
          revokedDevicesMap,
          revokedKeys,
          countersResetAt: 0,
          nowMs: syncedNow,
        });
        const autoPlan = identifySafeTestCleanupPlan({
          devices: candidateDir.devices,
          adminKeys,
          selfDeviceId: deviceId,
          localTelemetryHits: 0,
        });
        const fakeUsuarioUids = (cleanServerUsuarios || [])
          .filter((u) => {
            if (
              isProtectedAdminAccount({
                deviceId: u.deviceId || u.uid,
                linkedEmail: u.correo,
                uid: u.uid,
                selfDeviceId: deviceId,
                selfUid,
              })
            ) {
              return false;
            }
            const normDev = normalizeDeviceIdInput(u.deviceId || u.uid || '');
            if (normDev && autoPlan.removableDeviceIds.includes(normDev)) return true;
            return isExplicitOrPatternTestDevice({
              deviceId: u.deviceId || u.uid || '',
              tallerNombre: u.tallerNombre,
              cliente: u.nombreCompleto,
              telefono: u.telefono,
              linkedEmail: u.correo,
              requireValidPhone: true,
            });
          })
          .map((u) => u.uid);

        const purgeSig = [
          ...autoPlan.removableDeviceIds,
          ...autoPlan.removableAdminKeyIds,
          ...fakeUsuarioUids,
          'demo-sweep-v1066',
        ]
          .sort()
          .join('|');

        if (purgeSig) {
          const removeDevSet = new Set(autoPlan.removableDeviceIds);
          const removeKeySet = new Set(autoPlan.removableAdminKeyIds);
          const removeUidSet = new Set(fakeUsuarioUids);

          if (autoPurgedSignatureRef.current !== purgeSig) {
            autoPurgedSignatureRef.current = purgeSig;
            try {
              await cleanupTestDevicesCloud({
                deviceIds: autoPlan.removableDeviceIds,
                adminKeyIds: autoPlan.removableAdminKeyIds,
                usuarioUids: fakeUsuarioUids,
                keepDeviceId: deviceId,
                keepUid: selfUid,
                sweepKnownDemos: true,
              });
            } catch {
              // Continuar depurando estado local aunque falle algún borrado parcial
            }
            if (autoPlan.removableDeviceIds.length > 0) {
              purgeLocalTestDeviceRecords({
                deviceIds: autoPlan.removableDeviceIds,
                keepDeviceId: deviceId,
              });
              removeDevicesFromLocalRegistry(autoPlan.removableDeviceIds);
            }
            for (const rec of adminKeys) {
              if (removeKeySet.has(rec.id)) {
                onDeleteAdminKey(rec);
              }
            }
          }

          if (cleanServerDevices) {
            cleanServerDevices = cleanServerDevices.filter(
              (d) =>
                isProtectedAdminAccount({
                  deviceId: d.deviceId,
                  linkedEmail: d.linkedEmail,
                  uid: d.ownerUid,
                  selfDeviceId: deviceId,
                  selfUid,
                }) || !removeDevSet.has(normalizeDeviceIdInput(d.deviceId || ''))
            );
          }
          if (cleanHistoricalDevices) {
            cleanHistoricalDevices = cleanHistoricalDevices.filter(
              (d) =>
                isProtectedAdminAccount({
                  deviceId: d.deviceId,
                  linkedEmail: d.linkedEmail,
                  uid: d.ownerUid,
                  selfDeviceId: deviceId,
                  selfUid,
                }) || !removeDevSet.has(normalizeDeviceIdInput(d.deviceId || ''))
            );
          }
          if (cleanServerUsuarios) {
            cleanServerUsuarios = cleanServerUsuarios.filter(
              (u) =>
                isProtectedAdminAccount({
                  deviceId: u.deviceId || u.uid,
                  linkedEmail: u.correo,
                  uid: u.uid,
                  selfDeviceId: deviceId,
                  selfUid,
                }) ||
                (!removeUidSet.has(u.uid) &&
                  !removeDevSet.has(normalizeDeviceIdInput(u.deviceId || u.uid || '')))
            );
          }
        }
      }

      if (cleanServerUsuarios) {
        setServerUsuariosCount(cleanServerUsuarios.length);
        resolvedCount = Math.max(resolvedCount, cleanServerUsuarios.length);
        setServerUsuariosList(cleanServerUsuarios);
        setServerRecentSessions(usuariosRes.ok ? usuariosRes.recentSessions : []);
      }

      if (cleanServerDevices) {
        setServerDevicesCount(cleanServerDevices.length);
        setServerDevicesList(cleanServerDevices);
        resolvedCount = Math.max(resolvedCount, cleanServerDevices.length);
      }

      const incomingToPersist: CloudDeviceRecord[] = [];
      if (cleanHistoricalDevices) {
        setHistoricalFirestoreDevices(cleanHistoricalDevices);
        setHistoricalSyncMeta({
          totalUnique: cleanHistoricalDevices.length,
          rawRecordsScanned: historicalRes.ok ? historicalRes.rawRecordsScanned : cleanHistoricalDevices.length,
          mergedDuplicatesCount: historicalRes.ok ? historicalRes.mergedDuplicatesCount : 0,
          collectionsWithData: historicalRes.ok ? historicalRes.collectionsWithData : [],
          syncedAt: syncedNow,
        });
        incomingToPersist.push(...cleanHistoricalDevices);
        resolvedCount = Math.max(resolvedCount, cleanHistoricalDevices.length);
      }
      if (cleanServerDevices && cleanServerDevices.length > 0) {
        incomingToPersist.push(...cleanServerDevices);
      }

      // Persistir localmente el padrón histórico consolidado únicamente con usuarios reales válidos
      if (incomingToPersist.length > 0) {
        mergeConsolidatedIntoLocalRegistry(incomingToPersist, syncedNow);
      }
      const purgedLocal = purgeFakeEntriesFromLocalDeviceRegistry(deviceId).kept;
      setLocalDeviceRegistry(purgedLocal);
      resolvedCount = Math.max(resolvedCount, purgedLocal.length);

      setServerLastSyncAt(syncedNow);

      const colsSummary =
        historicalRes.ok && historicalRes.collectionsWithData.length > 0
          ? ` · Colecciones: ${historicalRes.collectionsWithData.join(', ')}`
          : '';
      const okMsg = options?.deepHistory
        ? `Nube actualizada: ${resolvedCount} ${
            resolvedCount === 1 ? 'usuario histórico recuperado' : 'usuarios históricos recuperados'
          }${colsSummary}`
        : `Nube actualizada: ${resolvedCount} ${
            resolvedCount === 1 ? 'usuario registrado' : 'usuarios registrados'
          }${colsSummary}`;
      if (!options?.silent) {
        setServerSyncFeedback({
          type: 'success',
          message: okMsg,
          syncedAt: syncedNow,
        });
        onShowToastRef.current(okMsg, true);
      }

      // Sincronizar también colecciones complementarias en App.tsx (claves, revocados, bloqueados)
      try {
        await onRefreshCloudRef.current();
      } catch {
        // Ignorar error secundario si la lectura principal de servidor ya tuvo éxito
      }
    } catch (err) {
      if (isFirestorePermissionDeniedError(err)) {
        const inlineMsg = isFirebaseAdminUser(auth.currentUser)
          ? 'Consulta en la nube sin permisos (permission-denied) para usuarios/dispositivos. Reconecta tu cuenta Google de Administrador si deseas recargar los registros.'
          : 'Conecta tu cuenta Google de Administrador para consultar la lista en la nube de usuarios y dispositivos.';
        setDevicesPermissionNotice(inlineMsg);
        return;
      }
      if (isFirestoreQuotaExceededError(err)) {
        markFirestoreQuotaExceeded();
        setServerSyncFeedback({
          type: 'error',
          message: QUOTA_EXCEEDED_FRIENDLY_MESSAGE,
          syncedAt: Date.now(),
        });
        if (!options?.silent) {
          onShowToastRef.current(QUOTA_EXCEEDED_FRIENDLY_MESSAGE);
        }
        return;
      }
      const errCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMsg = err instanceof Error ? err.message : String(err || 'Error desconocido');
      let friendlyMsg = `Error al sincronizar nube${errCode ? ` (${errCode})` : ''}: ${rawMsg}`;
      if (isFirestoreOfflineError(err) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        friendlyMsg = 'Sin conexión con Firebase. Verifica tu internet e intenta presionar "Sincronizar historial de Firestore" nuevamente.';
      }
      if (!options?.silent) {
        setServerSyncFeedback({
          type: 'error',
          message: friendlyMsg,
          syncedAt: Date.now(),
        });
        onShowToastRef.current(friendlyMsg);
      }
    } finally {
      setServerSyncBusy(false);
      setHistoricalSyncBusy(false);
    }
  };
  const handleSyncHistoricalFirestore = () => {
    void fetchDevicesFromServerDirect({ silent: false, deepHistory: true });
  };
  const fetchDevicesFromServerRef = useRef(fetchDevicesFromServerDirect);
  fetchDevicesFromServerRef.current = fetchDevicesFromServerDirect;

  useEffect(() => {
    let active = true;

    const handleAuthenticatedAdminUser = (user: User, showSuccessToast = false) => {
      if (!active) return;
      setFirebaseUser(user);
      setFirebaseAuthDiagnostic(null);
      if (isFirebaseAdminUser(user)) {
        if (lastSyncedAdminUidRef.current !== user.uid) {
          lastSyncedAdminUidRef.current = user.uid;
          if (showSuccessToast) {
            onShowToastRef.current('Conectado en Nube como Administrador', true);
          }
        }
      } else if (showSuccessToast) {
        onShowToastRef.current(
          'Sesión iniciada, pero solo el correo de Administrador tiene acceso completo a Firestore.'
        );
      }
    };

    const unsub = subscribeFirebaseAuth((user) => {
      if (!active) return;
      if (user) {
        handleAuthenticatedAdminUser(user, false);
      } else {
        lastSyncedAdminUidRef.current = null;
        setFirebaseUser(null);
      }
    });

    // Al montar AdminDashboardView, recibir resultado de signInWithRedirect en móvil / PWA
    void (async () => {
      try {
        const redirectCred = await getRedirectResult(auth);
        if (!active) return;
        if (redirectCred?.user) {
          handleAuthenticatedAdminUser(redirectCred.user, true);
          return;
        }
        // Si App.tsx consumió getRedirectResult antes de montar el panel, respetar resultado/error
        const cachedOutcome = getLastGoogleRedirectOutcome();
        if (cachedOutcome?.status === 'signed_in') {
          handleAuthenticatedAdminUser(cachedOutcome.user, false);
        } else if (cachedOutcome?.status === 'error' && !auth.currentUser) {
          const diag = formatAdminAuthDiagnostic({
            code: cachedOutcome.code,
            message: cachedOutcome.message,
          });
          setFirebaseAuthDiagnostic(diag);
        }
      } catch (redirectErr) {
        if (!active) return;
        const diag = formatAdminAuthDiagnostic(redirectErr);
        setFirebaseAuthDiagnostic(diag);
        onShowToastRef.current(diag.fullMessage);
      }
    })();

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const isFirebaseAdminSignedIn = isFirebaseAdminUser(firebaseUser);
  const isAdminCloudOnline = cloudConnected || isFirebaseAdminSignedIn;

  const handleToggleFirebaseGoogleAuth = () => {
    if (firebaseAuthBusy) return;
    setFirebaseAuthDiagnostic(null);

    if (firebaseUser) {
      setFirebaseAuthBusy(true);
      void signOutFirebase()
        .then(() => {
          lastSyncedAdminUidRef.current = null;
          setFirebaseUser(null);
          onShowToast('Sesión de nube desconectada');
        })
        .catch((err) => {
          const diag = formatAdminAuthDiagnostic(err);
          setFirebaseAuthDiagnostic(diag);
          onShowToast(diag.fullMessage);
        })
        .finally(() => {
          setFirebaseAuthBusy(false);
        });
      return;
    }

    // Invocar signInWithPopup de forma 100% sincrónica directamente dentro del onClick
    // (sin ningún async/await previo) para evitar bloqueos de popup en navegadores móviles.
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const popupPromise = signInWithPopup(auth, provider);

    setFirebaseAuthBusy(true);

    void popupPromise
      .then(async (cred) => {
        const signedUser = cred.user;
        // Actualizar de inmediato el estado del usuario en pantalla ("● Nube Conectada" + correo)
        setFirebaseUser(signedUser);
        setFirebaseAuthDiagnostic(null);
        lastSyncedAdminUidRef.current = signedUser.uid;
        onShowToast(
          `● Nube Conectada${signedUser.email ? ` · ${signedUser.email}` : ''}`,
          true
        );

        // Optimización v1.0.68: si ya existe copia local de dispositivos, evitar lectura automática
        // hasta que el administrador presione "Actualizar Nube" o "Sincronizar historial de Firestore".
        if (isFirebaseAdminUser(signedUser) && localDeviceRegistry.length === 0) {
          void fetchDevicesFromServerDirect({ silent: true, deepHistory: false });
        }
      })
      .catch(async (popupErr) => {
        const code = extractFirebaseAuthCode(popupErr);
        // Usar signInWithRedirect ÚNICAMENTE como respaldo si el error es exactamente auth/popup-blocked
        if (code === 'auth/popup-blocked') {
          try {
            onShowToast('Ventana emergente bloqueada. Redirigiendo a Google...');
            await signInWithRedirect(auth, provider);
            return;
          } catch (redirectErr) {
            const redDiag = formatAdminAuthDiagnostic(redirectErr);
            setFirebaseAuthDiagnostic(redDiag);
            onShowToast(redDiag.fullMessage);
            return;
          }
        }

        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          onShowToast('Ventana de Google cerrada antes de completar el inicio de sesión.');
          return;
        }

        const diag = formatAdminAuthDiagnostic(popupErr);
        setFirebaseAuthDiagnostic(diag);
        onShowToast(`${diag.fullMessage} (${diag.code})`);
      })
      .finally(() => {
        setFirebaseAuthBusy(false);
      });
  };

  // Confirmations
  const [pendingAction, setPendingAction] = useState<
    | { type: 'revokePromo'; deviceId: string; cliente: string; keyCode?: string }
    | { type: 'blockFree'; deviceId: string; cliente: string; keyCode?: string }
    | { type: 'resetColega'; deviceId: string; cliente: string }
    | { type: 'deleteRecord'; rec: AdminKeyRecord }
    | {
        type: 'deleteUserPermanent';
        deviceId?: string;
        uid?: string;
        linkedEmail?: string;
        cliente: string;
        rec?: AdminKeyRecord;
      }
    | null
  >(null);

  const handlePermanentDeleteUser = async (target: {
    deviceId?: string;
    uid?: string;
    linkedEmail?: string;
    cliente: string;
    rec?: AdminKeyRecord;
  }) => {
    const selfUid = firebaseUser?.uid || auth.currentUser?.uid || null;
    if (
      isProtectedAdminAccount({
        deviceId: target.deviceId,
        linkedEmail: target.linkedEmail,
        uid: target.uid,
        selfDeviceId: deviceId,
        selfUid,
      })
    ) {
      onShowToast('La cuenta de Administrador está protegida y no puede eliminarse.');
      return;
    }

    const normTargetDev = normalizeDeviceIdInput(target.deviceId || target.rec?.deviceId || '');
    const targetUid = (target.uid || '').trim();
    const busyKey = normTargetDev || targetUid || target.cliente;
    setBusyDeviceId(busyKey);

    try {
      const matchingKeyRecs = adminKeys.filter(
        (k) =>
          (target.rec && k.id === target.rec.id) ||
          (normTargetDev && normalizeDeviceIdInput(k.deviceId || '') === normTargetDev)
      );
      const adminKeyIds = Array.from(
        new Set([
          ...matchingKeyRecs.map((k) => k.id),
          ...(target.rec?.id ? [target.rec.id] : []),
        ])
      );

      const res = await deleteSingleUserPermanentlyCloud({
        deviceId: normTargetDev || null,
        uid: targetUid || null,
        linkedEmail: target.linkedEmail || null,
        adminKeyIds,
        keepDeviceId: deviceId,
        keepUid: selfUid,
      });

      if (normTargetDev) {
        purgeLocalTestDeviceRecords({
          deviceIds: [normTargetDev],
          keepDeviceId: deviceId,
        });
        const nextLocal = removeDevicesFromLocalRegistry([normTargetDev]);
        setLocalDeviceRegistry(nextLocal);
      }

      for (const rec of matchingKeyRecs) {
        onDeleteAdminKey(rec);
      }
      if (target.rec && !matchingKeyRecs.some((k) => k.id === target.rec?.id)) {
        onDeleteAdminKey(target.rec);
      }

      setServerDevicesList((prev) => {
        if (!prev) return prev;
        const next = prev.filter((d) => {
          const dNorm = normalizeDeviceIdInput(d.deviceId || '');
          if (normTargetDev && dNorm === normTargetDev) return false;
          if (targetUid && d.ownerUid === targetUid) return false;
          return true;
        });
        setServerDevicesCount(next.length);
        return next;
      });

      setHistoricalFirestoreDevices((prev) =>
        prev
          ? prev.filter((d) => {
              const dNorm = normalizeDeviceIdInput(d.deviceId || '');
              if (normTargetDev && dNorm === normTargetDev) return false;
              if (targetUid && d.ownerUid === targetUid) return false;
              return true;
            })
          : prev
      );

      setServerUsuariosList((prev) => {
        if (!prev) return prev;
        const next = prev.filter((u) => {
          if (targetUid && u.uid === targetUid) return false;
          const uNorm = normalizeDeviceIdInput(u.deviceId || u.uid || '');
          if (normTargetDev && uNorm === normTargetDev) return false;
          return true;
        });
        setServerUsuariosCount(next.length);
        return next;
      });

      setExpandedUserDevId((prev) => (prev && prev === normTargetDev ? null : prev));
      setNowTick(Date.now());
      onShowToast(
        res.cloudSynced
          ? `Registro "${target.cliente}" eliminado permanentemente de Firestore y del panel.`
          : `Registro "${target.cliente}" eliminado del estado local.`,
        true
      );
      try {
        await onRefreshCloud();
      } catch {
        // conservar confirmación de borrado
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo eliminar el registro.';
      onShowToast(msg);
    } finally {
      setBusyDeviceId(null);
    }
  };

  // Key generator tab state
  const [clienteNombre, setClienteNombre] = useState('');
  const [clienteTelefono, setClienteTelefono] = useState('');
  const [targetDevice, setTargetDevice] = useState(deviceId);
  const [planIdx, setPlanIdx] = useState<number>(1);
  const [customDaysStr, setCustomDaysStr] = useState('');
  const [generatedKey, setGeneratedKey] = useState('');
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteModalText, setPasteModalText] = useState('');
  const [pasteAutoGen, setPasteAutoGen] = useState(true);
  const [confirmDirectCloudOpen, setConfirmDirectCloudOpen] = useState(false);

  // Permanent free PRO (pruebas / cortesías) state — $0 MXN, tipo: 'prueba_gratis'
  const [permTestDeviceId, setPermTestDeviceId] = useState(deviceId);
  const [permTestLabel, setPermTestLabel] = useState('');
  const [permTestBusy, setPermTestBusy] = useState(false);
  const [permTestGeneratedKey, setPermTestGeneratedKey] = useState('');

  // Reference Prices tab state
  const [refPricesDoc, setRefPricesDoc] = useState<ReferencePricesDoc>(() => ({
    ...DEFAULT_REFERENCE_PRICES,
    items: DEFAULT_REFERENCE_PRICES.items.map((i) => ({ ...i })),
  }));
  const [refSaving, setRefSaving] = useState(false);
  const importRefPricesInputRef = useRef<HTMLInputElement>(null);

  // Admin Messages / Avisos tab state
  const [adminMessages, setAdminMessages] = useState<AdminMessageItem[]>([]);
  const [msgTitle, setMsgTitle] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [msgType, setMsgType] = useState<AdminMessageType>('aviso');
  const [msgTargetMode, setMsgTargetMode] = useState<'all' | 'individual'>('all');
  const [msgTargetDeviceId, setMsgTargetDeviceId] = useState('');
  const [msgSending, setMsgSending] = useState(false);

  // Referrals tab state
  const [refSearch, setRefSearch] = useState('');
  const [manualReferrerId, setManualReferrerId] = useState('');
  const [manualReferredId, setManualReferredId] = useState('');
  const [manualReferredName, setManualReferredName] = useState('');
  const [manualPlanCode, setManualPlanCode] = useState<'M' | 'Q' | 'A' | 'G'>('M');

  // Tools / Backup tab state
  const [downloadingHtml, setDownloadingHtml] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [waSugerenciasInput, setWaSugerenciasInput] = useState(sugerenciasWhatsapp);
  const [waSugerenciasError, setWaSugerenciasError] = useState('');
  const [adTitulo, setAdTitulo] = useState('');
  const [adLinea, setAdLinea] = useState('Línea Nacional 3"');
  const [adDesc, setAdDesc] = useState('');
  const [adAntesUrl, setAdAntesUrl] = useState('');
  const [adDespuesUrl, setAdDespuesUrl] = useState('');
  const importFormulasRef = useRef<HTMLInputElement>(null);
  const importBackupRef = useRef<HTMLInputElement>(null);
  const adminAntesRef = useRef<HTMLInputElement>(null);
  const adminDespuesRef = useRef<HTMLInputElement>(null);
  const importVideosJsonRef = useRef<HTMLInputElement>(null);

  // Video Tutoriales Firestore state
  const [adminVideos, setAdminVideos] = useState<TutorialVideoItem[]>(() => loadTutorialVideosCache());
  const [vidEditingId, setVidEditingId] = useState<string | null>(null);
  const [vidTitle, setVidTitle] = useState('');
  const [vidDesc, setVidDesc] = useState('');
  const [vidCategory, setVidCategory] = useState<TutorialVideoCategoryId>('primeros-pasos');
  const [vidUrl, setVidUrl] = useState('');
  const [vidSaving, setVidSaving] = useState(false);

  // Optimización v1.0.68: cero listeners onSnapshot y cero escaneos masivos al montar el Panel Admin.
  // Cada sección lee su caché local de 12h primero y solo consulta Firestore bajo demanda al abrir esa pestaña.
  useEffect(() => {
    let active = true;
    if (activeTab === 'videos') {
      void fetchTutorialVideosCloud(false)
        .then((items) => {
          if (!active) return;
          setAdminVideos(items);
          saveTutorialVideosCache(items);
        })
        .catch(() => {});
    } else if (activeTab === 'precios') {
      void fetchReferencePricesOnce(false)
        .then((doc) => {
          if (!active) return;
          if (doc && Array.isArray(doc.items) && doc.items.length > 0) {
            setRefPricesDoc(doc);
          }
        })
        .catch(() => {});
    } else if (activeTab === 'mensajes') {
      void fetchAdminMessagesOnce(false)
        .then((items) => {
          if (!active) return;
          setAdminMessages(items);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [activeTab]);

  useEffect(() => {
    if (isFirestoreQuotaCircuitOpen()) {
      setServerSyncFeedback((prev) =>
        prev ?? {
          type: 'error',
          message: QUOTA_EXCEEDED_FRIENDLY_MESSAGE,
          syncedAt: Date.now(),
        }
      );
    }
    const onQuotaNotice = (ev: Event) => {
      const detail = (ev as CustomEvent<{ message?: string }>).detail;
      setServerSyncFeedback({
        type: 'error',
        message: detail?.message || QUOTA_EXCEEDED_FRIENDLY_MESSAGE,
        syncedAt: Date.now(),
      });
    };
    window.addEventListener(FIRESTORE_QUOTA_NOTICE_EVENT, onQuotaNotice);
    const timer = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => {
      window.removeEventListener(FIRESTORE_QUOTA_NOTICE_EVENT, onQuotaNotice);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    setWaSugerenciasInput(sugerenciasWhatsapp);
  }, [sugerenciasWhatsapp]);

  const revokedKeysSet = useMemo(
    () => new Set(revokedKeys.map((k) => k.trim().toUpperCase())),
    [revokedKeys]
  );

  const activeReferralHistory = useMemo(
    () => filterAdminRecordsByResetBaseline(referralHistory, countersResetAt),
    [referralHistory, countersResetAt]
  );

  const handleConfirmResetCounters = () => {
    const ts = Date.now();
    setCountersResetAt(ts);
    try {
      window.localStorage.setItem(ADMIN_COUNTERS_RESET_KEY, String(ts));
    } catch {
      // ignore storage quota errors
    }
    onResetCounters?.();
    setConfirmResetCounters(false);
    onShowToast('Contadores estadísticos reiniciados a 0. Se actualizarán con cada nuevo registro real.', true);
  };

  const activeCloudDevices = useMemo(
    () => (serverDevicesList !== null ? serverDevicesList : cloudDevices),
    [serverDevicesList, cloudDevices]
  );

  // Fuente única unificada y deduplicada de dispositivos únicos
  // (todas las colecciones históricas de Firestore + devices + usuarios + adminKeys + registro local)
  const unifiedDirectory = useMemo(
    () =>
      buildUnifiedAdminDevicesDirectory({
        cloudDevices: activeCloudDevices,
        historicalRecords: historicalFirestoreDevices,
        serverUsuarios: serverUsuariosList,
        adminKeys,
        localRegistry: localDeviceRegistry,
        selfDeviceId: deviceId,
        selfTallerNombre: backupData.taller?.nombre,
        selfTallerTel: backupData.taller?.tel,
        selfTallerEstado: backupData.taller?.estado,
        selfTallerMunicipio: backupData.taller?.municipio,
        selfTallerUbicacion: backupData.taller?.ubicacion,
        selfClienteDefault: backupData.taller?.clienteDefault,
        selfLicencia: licencia,
        revokedDevicesMap,
        revokedKeys,
        countersResetAt,
        nowMs: nowTick,
      }),
    [
      activeCloudDevices,
      historicalFirestoreDevices,
      serverUsuariosList,
      adminKeys,
      localDeviceRegistry,
      deviceId,
      backupData.taller,
      licencia,
      revokedDevicesMap,
      revokedKeys,
      countersResetAt,
      nowTick,
    ]
  );

  const auditUsers = unifiedDirectory.devices;
  const kpis = unifiedDirectory.kpis;

  // Actividad reciente calculada sobre el padrón completo deduplicado (histórico + nube en vivo)
  const activityMetricsSource = useMemo<CloudDeviceRecord[]>(() => {
    if (auditUsers.length > 0) {
      return auditUsers.map((u) => ({
        deviceId: u.deviceId,
        cliente: u.clienteRaw,
        deviceLabel: u.deviceLabel,
        firstSeenAt: u.firstSeenAt,
        lastSeenAt: u.lastSeenAt,
        ultimaConexion: u.lastSeenAt,
        totalSessions: 1,
        totalMinutes: 1,
        activeDays: [],
        proActive: u.hasActivePro,
        planCode: u.planCode,
        planLabel: u.planLabel,
        expiresAt: u.expiresAt,
        lastKey: u.keyCode,
        updatedAt: u.lastSeenAt,
      }));
    }
    return activeCloudDevices;
  }, [auditUsers, activeCloudDevices]);

  const activeDevicesMetrics = useMemo(
    () => computeActiveDevicesMetrics(activityMetricsSource, nowTick),
    [activityMetricsSource, nowTick]
  );

  const audience7dMetrics = useMemo(
    () => computeAdminAudience7dAndTopSections(activityMetricsSource, loadLocalSectionAnalytics(), nowTick),
    [activityMetricsSource, nowTick, activeTab, telemetryRefreshTick]
  );

  const filteredRegisteredDevices = useMemo(
    () =>
      filterUnifiedAdminDevices(auditUsers, {
        query: registeredDevicesSearch,
        statusFilter: registeredDevicesStatusFilter,
      }),
    [auditUsers, registeredDevicesSearch, registeredDevicesStatusFilter]
  );

  // Chart 1 & 2: Plan distribution (Bars + Donut)
  const planDistributionData = useMemo(
    () => [
      { name: 'Gratis', usuarios: kpis.gratis, color: '#64748b' },
      { name: 'Colega 3d', usuarios: kpis.colega3d, color: '#10b981' },
      { name: 'PRO 30d', usuarios: kpis.pro30, color: '#3b82f6' },
      { name: 'PRO 90d', usuarios: kpis.pro90, color: '#8b5cf6' },
      { name: 'PRO 1 Año', usuarios: kpis.pro365, color: '#f59e0b' },
      ...(kpis.otrosPro > 0 ? [{ name: 'Otros PRO', usuarios: kpis.otrosPro, color: '#06b6d4' }] : []),
    ],
    [kpis]
  );

  // Chart 4: Colleague 3-day single-use security breakdown
  const colleagueAuditData = useMemo(() => {
    let convertedToPro = 0;
    let available = 0;
    for (const u of auditUsers) {
      if (u.promoColegaUsed && u.hasActivePro && u.tier !== 'colega3d') {
        convertedToPro++;
      }
      if (!u.promoColegaUsed && !u.isBlocked) {
        available++;
      }
    }
    return [
      { name: 'Activos hoy (3d)', cantidad: kpis.colega3d, color: '#10b981' },
      { name: 'Ya la usaron (total)', cantidad: kpis.colegaUsadaTotal, color: '#f59e0b' },
      { name: 'Pasaron a PRO', cantidad: convertedToPro, color: '#3b82f6' },
      { name: 'Aún disponible', cantidad: available, color: '#64748b' },
    ];
  }, [auditUsers, kpis.colega3d, kpis.colegaUsadaTotal]);

  const analyticsRates = useMemo(() => {
    const proRate = kpis.totalUsers > 0 ? Math.round((kpis.totalProPaid / kpis.totalUsers) * 100) : 0;
    const colegaUsageRate =
      kpis.totalUsers > 0 ? Math.round((kpis.colegaUsadaTotal / kpis.totalUsers) * 100) : 0;
    const estimatedProValue = kpis.pro30 * 369 + kpis.pro90 * 989 + kpis.pro365 * 1799;
    const paidKeysIssued = filterAdminRecordsByResetBaseline(adminKeys, countersResetAt).filter(
      (k) => !isFreeTestProRecord({ tipo: k.tipo, planLabel: k.planLabel, keyCode: k.key })
    ).length;
    return {
      proRate,
      colegaUsageRate,
      estimatedProValue,
      totalKeysIssued: paidKeysIssued,
    };
  }, [kpis, adminKeys, countersResetAt]);

  // Chart 2: Promo activations per week or month
  const activationsSeriesData = useMemo(() => {
    const events: { ts: number; isColleague: boolean }[] = [];
    const seenSigs = new Set<string>();
    const filteredKeys = filterAdminRecordsByResetBaseline(adminKeys, countersResetAt);

    for (const k of filteredKeys) {
      if (!k.createdAt) continue;
      const sig = `${normalizeDeviceIdInput(k.deviceId)}::${k.createdAt}`;
      seenSigs.add(sig);
      events.push({
        ts: k.createdAt,
        isColleague: isColleaguePromoPlan(null, k.dias, k.key),
      });
    }

    for (const u of auditUsers) {
      if (u.fechaActivacionColega) {
        const sig = `${u.deviceId}::colega::${Math.floor(u.fechaActivacionColega / 60000)}`;
        if (!seenSigs.has(sig)) {
          seenSigs.add(sig);
          events.push({ ts: u.fechaActivacionColega, isColleague: true });
        }
      }
      if (u.hasActivePro && u.tier !== 'colega3d' && u.activatedAt && u.historyKeys.length === 0) {
        events.push({ ts: u.activatedAt, isColleague: false });
      }
    }

    const buckets = new Map<string, { sortKey: string; label: string; total: number; colega: number; pagos: number }>();

    // Seed last 6 periods so chart always has clean X-axis structure even with low data
    const now = Date.now();
    const periodCount = chartGranularity === 'week' ? 8 : 6;
    for (let i = periodCount - 1; i >= 0; i--) {
      const refTs =
        chartGranularity === 'week'
          ? now - i * 7 * 24 * 60 * 60 * 1000
          : new Date(new Date(now).getFullYear(), new Date(now).getMonth() - i, 15).getTime();
      const b = chartGranularity === 'week' ? getIsoWeekLabel(refTs) : getMonthLabel(refTs);
      if (!buckets.has(b.sortKey)) {
        buckets.set(b.sortKey, { sortKey: b.sortKey, label: b.label, total: 0, colega: 0, pagos: 0 });
      }
    }

    for (const ev of events) {
      const b = chartGranularity === 'week' ? getIsoWeekLabel(ev.ts) : getMonthLabel(ev.ts);
      const entry = buckets.get(b.sortKey) || {
        sortKey: b.sortKey,
        label: b.label,
        total: 0,
        colega: 0,
        pagos: 0,
      };
      entry.total += 1;
      if (ev.isColleague) entry.colega += 1;
      else entry.pagos += 1;
      buckets.set(b.sortKey, entry);
    }

    return Array.from(buckets.values())
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .slice(-10);
  }, [adminKeys, auditUsers, chartGranularity, countersResetAt]);

  // Conteo directo en tiempo real desde Firestore `devices` usando getDocsFromServer (snapshot.size)
  const cloudRealtimeCounts = useMemo(() => {
    const now = nowTick;
    let gratis = 0;
    let pro = 0;
    for (const dev of activeCloudDevices) {
      const isProDev = Boolean(
        !dev.blocked &&
          !dev.revoked &&
          dev.planCode !== 'BLOCKED' &&
          dev.planCode !== 'REVOKED' &&
          !isUnassignedAutoTrialDevice(dev) &&
          (dev.plan === 'pro' || (dev.proActive && (dev.expiresAt === null || dev.expiresAt > now)))
      );
      if (isProDev) pro += 1;
      else gratis += 1;
    }
    const total = serverDevicesCount !== null ? serverDevicesCount : activeCloudDevices.length;
    return { total, gratis, pro };
  }, [activeCloudDevices, serverDevicesCount, nowTick]);

  // Gráficas Recharts: Cotizaciones generadas por mes y Materiales más utilizados
  const savedQuotesForCharts = useMemo(
    () => loadCotizacionesGuardadas(),
    [activeTab, (backupData.historial || []).length, nowTick]
  );

  const monthlyQuotesChartData = useMemo(
    () => buildMonthlyQuotesSeries(backupData.historial || [], savedQuotesForCharts),
    [savedQuotesForCharts, backupData.historial]
  );

  const topMaterialsChartData = useMemo(
    () =>
      buildTopMaterialsSeries(
        backupData.historial || [],
        savedQuotesForCharts,
        backupData.inventario || {}
      ),
    [savedQuotesForCharts, backupData.historial, backupData.inventario]
  );

  const historialMaterialsPieData = useMemo(
    () => buildHistorialMaterialsPieData(backupData.historial || []),
    [backupData.historial]
  );

  // Auditoría normalizada al 100% de Usuarios por Estado (32 Estados de México + "Sin estado asignado")
  const workshopsByEstado = useMemo(
    () =>
      buildUsersByEstadoAudit(
        auditUsers.map((u) => ({
          estado: u.estado,
          ubicacion: u.ubicacion,
        }))
      ),
    [auditUsers]
  );

  // Tráfico Real por Estado (Visitantes Automáticos desde Firestore `visitas_por_estado` + espejo local)
  const [estadoVisitsRecords, setEstadoVisitsRecords] = useState<EstadoVisitRecord[]>([]);
  const [estadoVisitsSource, setEstadoVisitsSource] = useState<'cloud' | 'local'>('local');
  const [estadoVisitsLoading, setEstadoVisitsLoading] = useState<boolean>(false);

  const loadEstadoVisitsTraffic = useCallback(async (forceRefresh: boolean = false) => {
    setEstadoVisitsLoading(true);
    try {
      const res = await fetchVisitasPorEstadoCloud(forceRefresh);
      setEstadoVisitsRecords(res.records);
      setEstadoVisitsSource(res.source);
    } finally {
      setEstadoVisitsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'graficas') return;
    void loadEstadoVisitsTraffic(false);
  }, [activeTab, loadEstadoVisitsTraffic]);

  const estadoTrafficSummary = useMemo(
    () => buildEstadoTrafficRanking(estadoVisitsRecords),
    [estadoVisitsRecords]
  );

  // Filtered audit users
  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditUsers.filter((u) => {
      if (planFilter === 'gratis' && u.tier !== 'gratis') return false;
      if (planFilter === 'colega3d' && u.tier !== 'colega3d') return false;
      if (planFilter === '30d' && u.tier !== '30d') return false;
      if (planFilter === '90d' && u.tier !== '90d') return false;
      if (planFilter === '365d' && u.tier !== '365d') return false;
      if (planFilter === 'bloqueados' && u.tier !== 'bloqueado') return false;

      const resolvedUserEstado =
        normalizeEstadoMexico(u.estado) || inferEstadoFromUbicacion(u.ubicacion);
      if (estadoFilter === SIN_ESTADO_FILTER && Boolean(resolvedUserEstado)) return false;
      if (
        estadoFilter !== TODO_MEXICO_FILTER &&
        estadoFilter !== SIN_ESTADO_FILTER &&
        resolvedUserEstado !== estadoFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        u.deviceId.toLowerCase().includes(q) ||
        u.clienteDisplay.toLowerCase().includes(q) ||
        u.clienteRaw.toLowerCase().includes(q) ||
        u.linkedEmail.toLowerCase().includes(q) ||
        u.planLabel.toLowerCase().includes(q) ||
        resolvedUserEstado.toLowerCase().includes(q) ||
        u.estado.toLowerCase().includes(q) ||
        u.municipio.toLowerCase().includes(q)
      );
    });
  }, [auditUsers, searchQuery, planFilter, estadoFilter]);

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
    } catch {
      // ignore
    }
    setCopiedId(id);
    onShowToast(`ID ${id} copiado`, true);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  };

  // Quick plan change/renewal for any user in audit list
  const handleQuickAssignPlan = async (
    targetUser: (typeof auditUsers)[number],
    opt: (typeof QUICK_PLAN_OPTIONS)[number]
  ) => {
    setBusyDeviceId(targetUser.deviceId);
    try {
      const now = Date.now();
      const key = generateActivationKey(targetUser.deviceId, opt.planIdx, null);
      const expiresAt = now + opt.days * 24 * 60 * 60 * 1000;
      const cleanCliente = targetUser.clienteRaw || targetUser.clienteDisplay || 'Cliente';

      onRecordAdminKey({
        id: `ak-${now}`,
        cliente: cleanCliente,
        deviceId: targetUser.deviceId,
        planLabel: opt.fullLabel,
        dias: opt.days,
        key,
        createdAt: now,
        expiresAt,
      });

      if (targetUser.isSelf) {
        onActivateLic({
          active: true,
          planCode: opt.code,
          planLabel: opt.fullLabel,
          expiresAt,
          activatedAt: now,
          activatedKey: key,
          adminAssigned: true,
        });
      }

      const ok = await onCloudActivateDevice({
        deviceId: targetUser.deviceId,
        cliente: cleanCliente,
        planCode: opt.code,
        planLabel: opt.fullLabel,
        expiresAt,
        key,
        dias: opt.days,
        revoke: false,
        recordKeyOnly: false,
      });

      if (ok === false) {
        onShowToast(`Error al conectar con la nube para actualizar a ${targetUser.deviceId}`);
      } else {
        onShowToast(`Plan "${opt.label}" asignado a ${targetUser.deviceId}`, true);
        setExpandedActionDevId(null);
      }
    } finally {
      setBusyDeviceId(null);
    }
  };

  // Acción directa por fila: 🎁 Dar 3 días PRO (72h) en Firestore y estado local
  const handleDirectGrant3DaysPro = async (targetUser: UnifiedAdminDeviceRow) => {
    setBusyDeviceId(targetUser.deviceId);
    try {
      const now = Date.now();
      const expiresAt = now + 72 * 60 * 60 * 1000;
      const key = generateActivationKey(targetUser.deviceId, 0, 3);
      const planLabel = 'Prueba Colega 3 días PRO';
      const cleanCliente = targetUser.tallerNombre || targetUser.clienteRaw || targetUser.clienteDisplay || 'Cliente';

      onRecordAdminKey({
        id: `ak-3d-${now}`,
        cliente: cleanCliente,
        deviceId: targetUser.deviceId,
        planLabel,
        dias: 3,
        key,
        createdAt: now,
        expiresAt,
      });

      const updatedRegistry = upsertLocalDeviceRegistryEntry({
        deviceId: targetUser.deviceId,
        cliente: cleanCliente,
        tallerNombre: targetUser.tallerNombre || undefined,
        nombreTaller: targetUser.tallerNombre || undefined,
        proActive: true,
        trialActive: true,
        plan: 'pro',
        planCode: 'G',
        planLabel,
        status: 'pro',
        expiresAt,
        lastKey: key,
        revoked: false,
        revokedAt: null,
        blocked: false,
        blockedAt: null,
        adminAssigned: true,
        promo_colega_usada: true,
        fecha_activacion_colega: now,
        updatedAt: now,
        lastSeenAt: Math.max(targetUser.lastSeenAt, now),
      });
      setLocalDeviceRegistry(updatedRegistry);

      setServerDevicesList((prev) => {
        if (!prev) return prev;
        const norm = normalizeDeviceIdInput(targetUser.deviceId);
        let found = false;
        const next = prev.map((d) => {
          if (normalizeDeviceIdInput(d.deviceId) !== norm) return d;
          found = true;
          return {
            ...d,
            proActive: true,
            trialActive: true,
            plan: 'pro' as const,
            planCode: 'G',
            planLabel,
            status: 'pro' as const,
            expiresAt,
            lastKey: key,
            revoked: false,
            revokedAt: null,
            blocked: false,
            blockedAt: null,
            adminAssigned: true,
            promo_colega_usada: true,
            fecha_activacion_colega: now,
            updatedAt: now,
          };
        });
        return found ? next : prev;
      });

      if (targetUser.isSelf) {
        onActivateLic({
          active: true,
          planCode: 'G',
          planLabel,
          expiresAt,
          activatedAt: now,
          activatedKey: key,
          adminAssigned: true,
        });
      }

      const ok = await onCloudActivateDevice({
        deviceId: targetUser.deviceId,
        cliente: cleanCliente,
        planCode: 'G',
        planLabel,
        expiresAt,
        key,
        dias: 3,
        revoke: false,
        recordKeyOnly: false,
      });

      setNowTick(Date.now());
      if (ok === false) {
        onShowToast(`3 días PRO activados localmente para ${targetUser.deviceId} (conecta Google Admin para sincronizar en Firestore)`, true);
      } else {
        onShowToast(`🎁 3 días PRO (72h) activados para ${targetUser.deviceId}`, true);
      }
    } finally {
      setBusyDeviceId(null);
    }
  };

  // Acción directa por fila: 🚫 Revocar PRO / Prueba (regresa de inmediato a plan gratuito)
  const handleDirectRevokeDevice = async (targetUser: UnifiedAdminDeviceRow) => {
    setBusyDeviceId(targetUser.deviceId);
    try {
      const now = Date.now();
      const updatedRegistry = upsertLocalDeviceRegistryEntry({
        deviceId: targetUser.deviceId,
        cliente: targetUser.tallerNombre || targetUser.clienteRaw || 'Sin nombre de taller',
        tallerNombre: targetUser.tallerNombre || undefined,
        nombreTaller: targetUser.tallerNombre || undefined,
        proActive: false,
        trialActive: false,
        plan: 'gratis',
        planCode: 'FREE',
        planLabel: 'Versión Gratuita',
        status: 'free',
        expiresAt: null,
        revoked: true,
        revokedAt: now,
        blocked: false,
        blockedAt: null,
        adminAssigned: false,
        updatedAt: now,
      });
      setLocalDeviceRegistry(updatedRegistry);

      setServerDevicesList((prev) => {
        if (!prev) return prev;
        const norm = normalizeDeviceIdInput(targetUser.deviceId);
        return prev.map((d) =>
          normalizeDeviceIdInput(d.deviceId) === norm
            ? {
                ...d,
                proActive: false,
                trialActive: false,
                plan: 'gratis' as const,
                planCode: 'FREE',
                planLabel: 'Versión Gratuita',
                status: 'free' as const,
                expiresAt: null,
                revoked: true,
                revokedAt: now,
                adminAssigned: false,
                updatedAt: now,
              }
            : d
        );
      });

      await onRevokePromo(targetUser.deviceId, targetUser.keyCode || undefined);
      setNowTick(Date.now());
      onShowToast(`🚫 Plan revocado: ${targetUser.deviceId} regresó a plan gratuito`, true);
    } finally {
      setBusyDeviceId(null);
    }
  };

  // Key generator helpers
  const parsedCustomDays = customDaysStr.trim()
    ? Math.max(1, Math.min(3650, Math.round(Number(customDaysStr) || 0)))
    : null;

  const refreshKeyPreview = (
    dev = targetDevice,
    idx = planIdx,
    days = parsedCustomDays,
    name = clienteNombre,
    phone = clienteTelefono
  ) => {
    if (!name.trim() || phone.replace(/\D/g, '').length === 0) {
      setGeneratedKey('');
      return '';
    }
    const cleanDev = normalizeDeviceIdInput(dev, deviceId);
    const key = generateActivationKey(cleanDev, idx, days);
    setGeneratedKey(key);
    return key;
  };

  const applyParsedWhatsappText = (rawText: string, autoGenerate: boolean): boolean => {
    const parsed = parseWhatsappKeyRequestMessage(rawText);
    if (!parsed.hasValidDeviceId || !parsed.deviceId) {
      onShowToast('No se detectó un ID de equipo válido, verifica el mensaje');
      return false;
    }
    const nextCliente = parsed.cliente || clienteNombre || 'Cliente Taller';
    const nextPhone = parsed.telefono ? formatMxPhoneDashed(parsed.telefono) : clienteTelefono;
    const nextPlanIdx = typeof parsed.planIdx === 'number' ? parsed.planIdx : planIdx;

    setClienteNombre(nextCliente);
    setClienteTelefono(nextPhone);
    setTargetDevice(parsed.deviceId);
    setPlanIdx(nextPlanIdx);
    setCustomDaysStr('');

    if (autoGenerate) {
      const key = generateActivationKey(parsed.deviceId, nextPlanIdx, null);
      setGeneratedKey(key);
      const now = Date.now();
      const plan = PLANS.find((p) => p.idx === nextPlanIdx) || PLANS[0];
      const expiresAt = now + plan.days * 24 * 60 * 60 * 1000;
      const cleanCliente = formatCombinedClientLabel(nextCliente, nextPhone || '0000000000');
      onRecordAdminKey({
        id: `ak-${now}`,
        cliente: cleanCliente,
        deviceId: parsed.deviceId,
        planLabel: plan.label,
        dias: plan.days,
        key,
        createdAt: now,
        expiresAt,
        tipo: 'pagado',
      });
      void Promise.resolve(
        onCloudActivateDevice({
          deviceId: parsed.deviceId,
          cliente: cleanCliente,
          planCode: plan.code,
          planLabel: plan.label,
          expiresAt,
          key,
          dias: plan.days,
          recordKeyOnly: true,
        })
      ).catch(() => false);
      void navigator.clipboard.writeText(key).catch(() => {});
      onShowToast(`Clave ${key} generada, copiada y registrada para ${parsed.deviceId}`, true);
    } else {
      const preview = generateActivationKey(parsed.deviceId, nextPlanIdx, null);
      setGeneratedKey(preview);
      onShowToast(`Datos extraídos para ${parsed.deviceId}`, true);
    }
    return true;
  };

  const handleOneClickClipboardPaste = async (autoGenerate: boolean) => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt && txt.trim()) {
        applyParsedWhatsappText(txt, autoGenerate);
        return;
      }
    } catch {
      // Clipboard read blocked — fall back to manual paste modal
    }
    setPasteAutoGen(autoGenerate);
    setPasteModalText('');
    setPasteModalOpen(true);
  };

  const handleClearKeyForm = () => {
    setClienteNombre('');
    setClienteTelefono('');
    setTargetDevice('');
    setCustomDaysStr('');
    setGeneratedKey('');
    onShowToast('Formulario de claves limpiado');
  };

  const handleActivatePermanentTestPro = async () => {
    const cleanTarget = normalizeDeviceIdInput(permTestDeviceId, deviceId);
    if (!cleanTarget) {
      onShowToast('Escribe un ID de Equipo válido (ej. ALM-XXXX)');
      return;
    }
    setPermTestBusy(true);
    try {
      const now = Date.now();
      const key = generatePermanentTestKey(cleanTarget);
      const planLabel = 'PRO Permanente (Prueba / Cortesía)';
      const cleanNota = permTestLabel.trim() || 'Prueba interna / Cortesía';
      const isSelf = cleanTarget === deviceId.trim().toUpperCase();

      onRecordAdminKey({
        id: `ak-test-${now}`,
        cliente: `${cleanNota} · $0 MXN`,
        deviceId: cleanTarget,
        planLabel,
        dias: null,
        key,
        createdAt: now,
        expiresAt: null,
        tipo: 'prueba_gratis',
      });

      if (isSelf) {
        onActivateLic({
          active: true,
          planCode: 'P',
          planLabel,
          expiresAt: null,
          activatedAt: now,
          activatedKey: key,
          adminAssigned: true,
          tipo: 'prueba_gratis',
        });
      }

      setPermTestGeneratedKey(key);
      void navigator.clipboard.writeText(key).catch(() => {});

      void Promise.resolve(
        onCloudActivateDevice({
          deviceId: cleanTarget,
          cliente: `${cleanNota} · $0 MXN`,
          planCode: 'P',
          planLabel,
          expiresAt: null,
          key,
          dias: null,
          revoke: false,
          recordKeyOnly: false,
        })
      ).catch(() => false);

      onShowToast(
        `PRO Permanente ($0 · Prueba/Cortesía) activado para ${cleanTarget}. No suma a ventas.`,
        true
      );
    } finally {
      setPermTestBusy(false);
    }
  };

  const openWhatsappLink = (phone: string, text: string) => {
    const url = buildWhatsAppDirectUrl(phone, text);
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleSaveRefPricesCloud = async () => {
    setRefSaving(true);
    try {
      const ok = await saveReferencePricesCloud({
        updatedLabel: refPricesDoc.updatedLabel.trim() || 'Actualizado esta semana',
        nota: refPricesDoc.nota.trim(),
        items: refPricesDoc.items,
      });
      if (ok) {
        onShowToast('Precios de referencia publicados en Firestore', true);
      } else {
        onShowToast('No se pudieron guardar los precios en la nube');
      }
    } finally {
      setRefSaving(false);
    }
  };

  const handleExportRefPricesJson = () => {
    const blob = new Blob([JSON.stringify(refPricesDoc, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `precios-referencia-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    onShowToast('Precios de referencia exportados a JSON', true);
  };

  const handleImportRefPricesFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.csv')) {
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        const imported: ReferencePriceItem[] = [];
        lines.slice(1).forEach((line, idx) => {
          const cols = line.split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
          if (cols.length >= 4) {
            const cat = (['aluminio', 'vidrio', 'herrajes'].includes(cols[0])
              ? cols[0]
              : 'aluminio') as ReferencePriceItem['categoria'];
            const precio = Math.max(1, Number(cols[3]) || 0);
            if (cols[1] && precio > 0) {
              imported.push({
                id: `ref-csv-${Date.now()}-${idx}`,
                categoria: cat,
                nombre: cols[1],
                unidad: cols[2] || 'pza',
                precioSugerido: precio,
              });
            }
          }
        });
        if (imported.length === 0) {
          onShowToast('CSV sin filas válidas (formato: categoria,nombre,unidad,precioSugerido)');
          return;
        }
        setRefPricesDoc((prev) => ({ ...prev, items: imported }));
        onShowToast(`${imported.length} precios importados desde CSV`, true);
      } else {
        const parsed = JSON.parse(text) as Partial<ReferencePricesDoc>;
        if (!Array.isArray(parsed.items) || parsed.items.length === 0) {
          onShowToast('Archivo JSON sin lista de items válida');
          return;
        }
        setRefPricesDoc((prev) => ({
          updatedAt: Date.now(),
          updatedLabel: parsed.updatedLabel || prev.updatedLabel,
          nota: parsed.nota ?? prev.nota,
          items: parsed.items as ReferencePriceItem[],
        }));
        onShowToast(`${parsed.items.length} precios cargados desde JSON`, true);
      }
    } catch {
      onShowToast('No se pudo leer el archivo importado');
    }
  };

  const handleSendAdminMessage = async () => {
    const cleanTitle = msgTitle.trim();
    const cleanBody = msgBody.trim();
    if (!cleanTitle || !cleanBody) {
      onShowToast('Escribe el título y el cuerpo del mensaje');
      return;
    }
    const cleanDev = msgTargetMode === 'individual' ? normalizeDeviceIdInput(msgTargetDeviceId) : '';
    if (msgTargetMode === 'individual' && !cleanDev) {
      onShowToast('Selecciona o escribe el ID de equipo destinatario');
      return;
    }
    setMsgSending(true);
    try {
      const targetUser = auditUsers.find((u) => u.deviceId === cleanDev);
      const ok = await sendAdminMessageCloud({
        titulo: cleanTitle,
        cuerpo: cleanBody,
        tipo: msgType,
        targetMode: msgTargetMode,
        targetDeviceId: msgTargetMode === 'individual' ? cleanDev : undefined,
        targetLabel:
          msgTargetMode === 'individual'
            ? targetUser
              ? `${targetUser.clienteDisplay} (${cleanDev})`
              : cleanDev
            : 'Todos los usuarios',
      });
      if (ok) {
        setMsgTitle('');
        setMsgBody('');
        setMsgTargetDeviceId('');
        onShowToast(
          msgTargetMode === 'all'
            ? 'Aviso general enviado a todos los usuarios'
            : `Mensaje enviado a ${cleanDev}`,
          true
        );
      } else {
        onShowToast('Error al enviar el mensaje a Firestore');
      }
    } finally {
      setMsgSending(false);
    }
  };

  const handleActivateDirect = async () => {
    if (!clienteNombre.trim() || clienteTelefono.replace(/\D/g, '').length === 0) {
      onShowToast('Escribe el nombre y teléfono del cliente para activar');
      return;
    }
    const cleanTarget = normalizeDeviceIdInput(targetDevice, deviceId);
    if (!cleanTarget) {
      onShowToast('Escribe el ID de Equipo destino');
      return;
    }
    const key = refreshKeyPreview(cleanTarget, planIdx, parsedCustomDays);
    const now = Date.now();
    const plan = PLANS.find((p) => p.idx === planIdx) || PLANS[0];
    const dias = parsedCustomDays ?? plan.days;
    const planLabel = parsedCustomDays ? `Reposición ${parsedCustomDays} días` : plan.label;
    const planCode = parsedCustomDays ? `D${parsedCustomDays}` : plan.code;
    const expiresAt = now + dias * 24 * 60 * 60 * 1000;
    const isSelf = cleanTarget === deviceId.trim().toUpperCase();
    const cleanCliente = formatCombinedClientLabel(clienteNombre, clienteTelefono);

    onRecordAdminKey({
      id: `ak-${now}`,
      cliente: cleanCliente,
      deviceId: cleanTarget,
      planLabel,
      dias,
      key,
      createdAt: now,
      expiresAt,
    });

    if (isSelf) {
      onActivateLic({
        active: true,
        planCode,
        planLabel,
        expiresAt,
        activatedAt: now,
        activatedKey: key,
        adminAssigned: true,
      });
    }

    const ok = await onCloudActivateDevice({
      deviceId: cleanTarget,
      cliente: cleanCliente,
      planCode,
      planLabel,
      expiresAt,
      key,
      dias,
      revoke: false,
      recordKeyOnly: false,
    });

    if (ok === false) {
      onShowToast(`No se pudo conectar con la nube para activar a ${cleanTarget}`);
      return;
    }
    setClienteNombre('');
    setClienteTelefono('');
    setCustomDaysStr('');
    setGeneratedKey('');
    onShowToast(`Plan "${planLabel}" activado en la nube para ${cleanTarget}`, true);
  };

  // HTML / Cloudflare ZIP export helpers (preserving 100% of previous Admin tools)
  const buildCompleteStandaloneHtml = async (): Promise<string> => {
    let rawHtml = '';
    try {
      const res = await fetch('/__aluminero_single.html', { cache: 'no-store' });
      if (res.ok) {
        const candidate = await res.text();
        if (
          res.headers.get('x-aluminero-single') === '1' ||
          (/<script[^>]+type=["']module["'][^>]*>[\s\S]{1500,}/i.test(candidate) &&
            !candidate.includes('src="/src/main.tsx"'))
        ) {
          rawHtml = candidate;
        }
      }
    } catch {
      // fallback
    }

    let baseHtml = rawHtml;
    if (!baseHtml) {
      const docToSerialize = document.documentElement.cloneNode(true) as HTMLElement;
      docToSerialize.querySelectorAll('script, style, link').forEach((el) => {
        const src = (el.getAttribute('src') || el.getAttribute('href') || '').toLowerCase();
        const viteId = (el.getAttribute('data-vite-dev-id') || '').toLowerCase();
        if (src.includes('/@vite') || src.includes('@react-refresh') || src.includes('/src/main.tsx') || viteId.length > 0) {
          el.remove();
        }
      });
      const rootEl = docToSerialize.querySelector('#root');
      if (rootEl) rootEl.innerHTML = '';
      docToSerialize.querySelectorAll('script').forEach((sEl) => {
        if (!sEl.getAttribute('src') && sEl.textContent) {
          sEl.textContent = escapeInlineScriptContent(sEl.textContent);
        }
      });
      docToSerialize.querySelectorAll('style').forEach((stEl) => {
        if (stEl.textContent) {
          stEl.textContent = escapeInlineStyleContent(stEl.textContent);
        }
      });
      baseHtml = `<!doctype html>\n${docToSerialize.outerHTML}`;
    }

    return injectDeviceSeedIntoHtml(baseHtml, backupData);
  };

  const handleDownloadStandaloneHtml = async () => {
    setDownloadingHtml(true);
    try {
      const finalHtml = await buildCompleteStandaloneHtml();
      const blob = new Blob([finalHtml], { type: 'text/html;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = 'index.html';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
      onShowToast('Archivo index.html completo descargado', true);
    } catch {
      onShowToast('No se pudo generar la descarga de index.html');
    } finally {
      setDownloadingHtml(false);
    }
  };

  const handleDownloadCloudflareZip = async () => {
    setDownloadingZip(true);
    try {
      const fetchText = async (path: string, fallback: string) => {
        try {
          const r = await fetch(path, { cache: 'no-store' });
          if (r.ok) {
            const t = await r.text();
            if (t.trim() && !t.trim().startsWith('<!')) return t;
          }
        } catch {
          // fallback
        }
        return fallback;
      };
      const iconFiles = [
        'icon.svg',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-192x192.png',
        'pwa-maskable-512x512.png',
        'apple-touch-icon.png',
      ];
      const [JSZip, fullHtml, manifestText, swText, iconBlobs] = await Promise.all([
        ensureJSZipLoaded(),
        buildCompleteStandaloneHtml(),
        fetchText('/manifest.json', FALLBACK_MANIFEST_JSON),
        fetchText('/sw.js', FALLBACK_SW_JS),
        Promise.all(
          iconFiles.map(async (name) => {
            try {
              const r = await fetch(`/${name}`, { cache: 'no-store' });
              if (!r.ok || (r.headers.get('content-type') || '').includes('text/html')) return null;
              return await r.blob();
            } catch {
              return null;
            }
          })
        ),
      ]);
      const zip = new JSZip();
      zip.file('index.html', fullHtml);
      zip.file('manifest.json', manifestText);
      zip.file('sw.js', swText);
      zip.file('_headers', CLOUDFLARE_HEADERS_TXT);
      zip.file('_redirects', CLOUDFLARE_REDIRECTS_TXT);
      iconFiles.forEach((name, i) => {
        if (iconBlobs[i]) zip.file(name, iconBlobs[i]!);
      });
      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const blobUrl = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = 'aluminero_cloudflare.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
      onShowToast('Paquete aluminero_cloudflare.zip descargado', true);
    } catch {
      onShowToast('No se pudo generar aluminero_cloudflare.zip');
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleExportBackupJson = () => {
    try {
      const payload: AlumineroBackupPayload = {
        ...backupData,
        app: 'Aluminero Pro',
        version: 1,
        exportedAt: new Date().toISOString(),
      };
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `aluminero-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
      onShowToast('Respaldo JSON descargado', true);
    } catch {
      onShowToast('No se pudo exportar el respaldo');
    }
  };

  const handleImportBackupFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseBackupPayload(text);
      if (!parsed) {
        onShowToast('El archivo JSON de respaldo no es válido');
        return;
      }
      onImportBackup(parsed);
      onShowToast('Respaldo completo restaurado correctamente', true);
    } catch {
      onShowToast('Error al leer el archivo de respaldo');
    }
  };

  const handleExportFormulasJson = () => {
    const blob = new Blob([JSON.stringify(formulas, null, 2)], { type: 'application/json;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = 'aluminero-formulas.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    onShowToast(`Exportadas ${formulas.length} fórmula(s)`, true);
  };

  const handleImportFormulasFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const rawList = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { formulas?: unknown[] }).formulas)
          ? (parsed as { formulas: unknown[] }).formulas
          : null;
      if (!rawList) {
        onShowToast('El archivo JSON no contiene fórmulas válidas');
        return;
      }
      const validLineas = new Set(Object.keys(LINEAS_CONFIG));
      const normalized: FormulaPersonalizada[] = [];
      rawList.forEach((item, idx) => {
        if (!item || typeof item !== 'object') return;
        const obj = item as Record<string, unknown>;
        const nombre = typeof obj.nombre === 'string' ? obj.nombre.trim() : '';
        const tol = obj.tolerancias as Record<string, unknown> | undefined;
        if (!nombre || !tol) return;
        normalized.push({
          id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `f-imp-${Date.now()}-${idx}`,
          nombre,
          linea: typeof obj.linea === 'string' && validLineas.has(obj.linea) ? (obj.linea as LineaId) : '3',
          tolerancias: {
            marcoH: Math.max(0, Number(tol.marcoH) || 0),
            hojaV: Math.max(0, Number(tol.hojaV) || 0),
            hojaH: Math.max(0, Number(tol.hojaH) || 0),
            vidAncho: Math.max(0, Number(tol.vidAncho) || 0),
            vidAlto: Math.max(0, Number(tol.vidAlto) || 0),
          },
        });
      });
      if (normalized.length === 0) {
        onShowToast('No se encontraron fórmulas válidas');
        return;
      }
      onImportFormulas(normalized);
      onShowToast(`Importadas ${normalized.length} fórmula(s)`, true);
    } catch {
      onShowToast('Archivo JSON inválido');
    }
  };

  const filteredReferrals = useMemo(() => {
    const q = refSearch.trim().toLowerCase();
    if (!q) return activeReferralHistory;
    return activeReferralHistory.filter(
      (r) =>
        r.referrerId.toLowerCase().includes(q) ||
        r.referredDeviceId.toLowerCase().includes(q) ||
        (r.referredName || '').toLowerCase().includes(q) ||
        r.planLabel.toLowerCase().includes(q)
    );
  }, [referralHistory, refSearch]);

  const uniqueReferrersCount = useMemo(
    () => new Set(referralHistory.map((r) => r.referrerId.trim().toUpperCase())).size,
    [referralHistory]
  );

  const tierBadgeMeta = (tier: UnifiedPlanTier, planLabel: string) => {
    switch (tier) {
      case 'bloqueado':
        return { text: 'Bloqueado', cls: 'bg-red-500/20 text-red-300 border-red-500/45' };
      case 'colega3d':
        return { text: 'Promo Colega 3 días', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45' };
      case '30d':
        return { text: 'PRO 30 días', cls: 'bg-blue-500/20 text-blue-200 border-blue-400/45' };
      case '90d':
        return { text: 'PRO 90 días', cls: 'bg-violet-500/20 text-violet-200 border-violet-400/45' };
      case '365d':
        return { text: 'PRO 1 Año', cls: 'bg-amber-500/20 text-amber-200 border-amber-400/50' };
      case 'otros_pro':
        return { text: planLabel || 'PRO Activo', cls: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45' };
      default:
        return { text: 'Versión Gratuita', cls: 'bg-slate-700/60 text-slate-200 border-slate-600/70' };
    }
  };

  return (
    <section
      id="view-admin-dashboard"
      className="w-full max-w-[1400px] mx-auto pb-6 text-slate-100 screen-animate"
    >
      {/* Cabecera Full-Screen del Panel de Administrador */}
      <div className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-5 sm:p-6 shadow-xl mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 border border-blue-400/40 flex items-center justify-center text-white shrink-0 shadow-md">
              <ShieldCheck className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="m-0 text-[20px] sm:text-[24px] font-extrabold text-white tracking-tight leading-tight">
                  Panel de Administrador
                </h1>
                <span
                  id="admin-app-version"
                  className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-bold mono"
                >
                  v{APP_VERSION}
                </span>
                <span
                  id="admin-catalog-version-badge"
                  className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[11px] font-black tabular-nums"
                >
                  {formatCatalogVersionBadge(globalCatalogVersion)}
                </span>
              </div>
              <p className="m-0 mt-1 text-[12.5px] sm:text-[13.5px] text-slate-300 leading-snug">
                Gestión centralizada de licencias PRO, usuarios, gráficas, precios de referencia, avisos y video tutoriales
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2.5 text-[11.5px] text-slate-400">
                <span
                  id="admin-cloud-status-badge"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border font-semibold ${
                    firebaseUser || isAdminCloudOnline || serverDevicesCount !== null
                      ? 'bg-emerald-950/60 border-emerald-500/45 text-emerald-200'
                      : 'bg-slate-800 border-slate-700 text-slate-200'
                  }`}
                >
                  {serverSyncBusy || cloudRefreshing
                    ? 'Sincronizando...'
                    : firebaseUser || isAdminCloudOnline || serverDevicesCount !== null
                      ? '● Nube Conectada'
                      : 'Modo Local'}
                </span>
                {firebaseUser?.email && (
                  <span
                    id="admin-cloud-user-email"
                    className="text-slate-200 font-semibold truncate max-w-[240px]"
                  >
                    {firebaseUser.email}
                  </span>
                )}
                {(serverLastSyncAt || cloudLastSyncAt) && (
                  <span className="mono">
                    Últ. sinc.: {formatDateTimeExact(serverLastSyncAt || cloudLastSyncAt || Date.now())}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              id="btn-admin-publish-global-catalog"
              onClick={() => void handlePublishGlobalCatalogFromAdmin()}
              disabled={publishGlobalBusy}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[12px] inline-flex items-center gap-2 cursor-pointer shadow-md transition-colors disabled:opacity-60"
            >
              {publishGlobalBusy ? (
                <RefreshCw className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
              ) : (
                <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {publishGlobalBusy && publishGlobalProgress
                  ? `Publicando (${publishGlobalProgress.done}/${publishGlobalProgress.total})...`
                  : 'Publicar recortes y catálogo global'}
              </span>
            </button>
            <button
              type="button"
              id="btn-admin-download-official-catalog-json"
              onClick={() => void handleDownloadOfficialCatalogJsonFromAdmin()}
              disabled={publishGlobalBusy || downloadingOfficialJson}
              title="Descargar catalogos-oficiales.json actualizado como respaldo del repositorio"
              className="min-h-[42px] px-3 py-2 rounded-xl border border-emerald-400/45 bg-slate-800/90 hover:bg-slate-700 text-emerald-100 font-bold text-[12px] inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {downloadingOfficialJson ? 'Generando JSON...' : 'Respaldar JSON'}
              </span>
            </button>
            <button
              type="button"
              id="btn-admin-google-auth"
              onClick={handleToggleFirebaseGoogleAuth}
              disabled={firebaseAuthBusy}
              className={`min-h-[42px] px-3.5 py-2 rounded-xl border font-bold text-[12px] inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60 ${
                firebaseUser
                  ? 'border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100'
                  : 'border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-100'
              }`}
            >
              {firebaseUser ? (
                <LogOut className="w-4 h-4" aria-hidden="true" />
              ) : (
                <LogIn className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {firebaseAuthBusy
                  ? 'Conectando...'
                  : firebaseUser
                    ? 'Desconectar Google'
                    : 'Conectar Google'}
              </span>
            </button>
            <button
              type="button"
              id="btn-admin-sync-firestore-history"
              onClick={handleSyncHistoricalFirestore}
              disabled={serverSyncBusy || historicalSyncBusy || cloudRefreshing}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-emerald-400/50 bg-emerald-600/25 hover:bg-emerald-600/35 text-emerald-100 font-extrabold text-[12px] inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
            >
              {historicalSyncBusy && (
                <RefreshCw className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
              )}
              <span>
                {historicalSyncBusy
                  ? 'Sincronizando historial...'
                  : '🔄 Sincronizar historial de Firestore'}
              </span>
            </button>
            <button
              type="button"
              id="btn-admin-refresh-cloud"
              onClick={() => void fetchDevicesFromServerDirect({ silent: false })}
              disabled={serverSyncBusy || cloudRefreshing}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-100 font-bold text-[12px] inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
            >
              <RefreshCw
                className={`w-4 h-4 ${serverSyncBusy || cloudRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{serverSyncBusy || cloudRefreshing ? 'Sincronizando nube...' : 'Actualizar Nube'}</span>
            </button>
            <button
              type="button"
              id="btn-admin-exit"
              onClick={onExit}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-white font-bold text-[12px] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Salir al Inicio</span>
            </button>
          </div>
        </div>

        {serverSyncFeedback && (
          <div
            id="admin-cloud-sync-feedback"
            role={serverSyncFeedback.type === 'error' ? 'alert' : 'status'}
            className={`mt-3.5 rounded-xl border px-3.5 py-2.5 text-[12px] font-bold flex items-center justify-between gap-3 ${
              serverSyncFeedback.type === 'success'
                ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-100'
                : 'border-rose-500/50 bg-rose-950/60 text-rose-100'
            }`}
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              {serverSyncFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
              )}
              <span className="leading-snug">{serverSyncFeedback.message}</span>
            </span>
            <button
              type="button"
              onClick={() => setServerSyncFeedback(null)}
              className="px-2 py-1 rounded-lg bg-slate-900/60 hover:bg-slate-800 text-slate-200 text-[11px] font-bold cursor-pointer shrink-0"
            >
              Cerrar
            </button>
          </div>
        )}

        {firebaseAuthDiagnostic && (
          <div
            id="admin-google-auth-diagnostic"
            role="alert"
            className="mt-3.5 rounded-xl border border-rose-500/50 bg-rose-950/60 px-3.5 py-3 text-[12px] text-rose-100 flex items-start justify-between gap-3"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 font-extrabold text-rose-100">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
                <span>{firebaseAuthDiagnostic.summary}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                <span className="px-2 py-0.5 rounded-md bg-rose-900/80 border border-rose-500/40 text-rose-100 mono">
                  Código: {firebaseAuthDiagnostic.code}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-slate-900/80 border border-slate-700 text-sky-200 mono break-all">
                  Dominio: {firebaseAuthDiagnostic.hostname}
                </span>
              </div>
              <p className="m-0 text-[11.5px] text-rose-200/90 leading-snug">
                {firebaseAuthDiagnostic.detail}
              </p>
            </div>
            <button
              type="button"
              aria-label="Cerrar diagnóstico de Firebase"
              onClick={() => setFirebaseAuthDiagnostic(null)}
              className="px-2 py-1 rounded-lg bg-rose-900/60 hover:bg-rose-800/80 text-rose-100 text-[11px] font-bold cursor-pointer shrink-0"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* Acción Principal Compacta: Generar Claves PRO (naranja translúcido, navegación directa) */}
        <div className="mt-4 pt-3.5 border-t border-slate-800 flex flex-col gap-2.5">
          <button
            type="button"
            role="tab"
            id="tab-admin-claves"
            aria-selected={activeTab === 'claves'}
            onClick={() => setActiveTab('claves')}
            className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 cursor-pointer transition-all ${
              activeTab === 'claves'
                ? 'bg-orange-500/30 border-orange-400 text-orange-50 ring-1 ring-orange-400/50 shadow-sm'
                : 'bg-orange-500/20 border-orange-500/50 hover:bg-orange-500/30 text-orange-100'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <KeyRound className="w-4 h-4 text-orange-300 shrink-0" aria-hidden="true" />
              <span className="text-[14px] font-black tracking-tight text-orange-100 truncate">
                Generar Claves PRO
              </span>
            </span>
            <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-500/25 border border-orange-400/45 text-orange-100 text-[11px] font-extrabold">
              <span>{activeTab === 'claves' ? 'Activo' : 'Abrir'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </button>

          {/* Navegación secundaria con etiquetas cortas y legibles (Métricas movida a Mi Taller) */}
          <div
            role="tablist"
            aria-label="Páginas secundarias de administración"
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-2"
          >
            {(
              [
                { id: 'dashboard', label: 'Usuarios', icon: Users },
                { id: 'graficas', label: 'Gráficas', icon: BarChart3 },
                { id: 'precios', label: 'Precios Ref.', icon: DollarSign },
                { id: 'proveedores', label: 'Proveedores', icon: Store },
                { id: 'importador', label: '📥 Catálogos', icon: Upload },
                { id: 'mensajes', label: `Avisos (${adminMessages.length})`, icon: Bell },
                { id: 'referidos', label: `Referidos (${activeReferralHistory.length})`, icon: Gift },
                { id: 'herramientas', label: 'Respaldos', icon: Settings },
                { id: 'videos', label: 'Videos', icon: Video },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`tab-admin-${tab.id}`}
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-[12px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all text-center leading-tight ${
                    active
                      ? 'border-blue-500 bg-blue-600 text-white shadow-md'
                      : 'border-slate-700/80 bg-slate-800/70 hover:bg-slate-800 text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ==================== PÁGINA 1: RESUMEN KPI Y AUDITORÍA DETALLADA DE USUARIOS ==================== */}
      {activeTab === 'dashboard' && (
        <div className="flex flex-col gap-6">
          {/* 1. Acordeón de Analítica en Tiempo Real: EN LÍNEA AHORA */}
          <CollapsibleAccordion
            id="acc-admin-en-linea-ahora"
            title="🟢 EN LÍNEA AHORA"
            summary={`${activeDevicesMetrics.enLineaAhora} en línea · ${activeDevicesMetrics.totalConectados} conectados · 15 min: ${activeDevicesMetrics.activos15m} · Hoy 24h: ${activeDevicesMetrics.activos24h}`}
            open={accEnLineaAhoraOpen}
            onToggle={() => setAccEnLineaAhoraOpen((v) => !v)}
            tone="dark"
            className="border-emerald-500/60"
          >
            <div
              id="kpi-card-activos-ahora"
              className="rounded-xl border border-emerald-500/45 bg-slate-950/70 p-3.5 sm:p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="relative flex h-3 w-3 shrink-0" aria-hidden="true">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
                    </span>
                    <span className="text-[12px] font-extrabold uppercase tracking-wider text-emerald-300">
                      EN LÍNEA AHORA
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-[10.5px] font-extrabold mono">
                      Total conectados: {activeDevicesMetrics.totalConectados}
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-2.5">
                    <span
                      id="kpi-val-en-linea-ahora"
                      className="mono text-[34px] font-black text-white leading-none"
                    >
                      {activeDevicesMetrics.enLineaAhora}
                    </span>
                    <span className="text-[12px] text-emerald-200/90 font-semibold">
                      equipos en línea (últimos 5 min)
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 w-full sm:w-auto">
                  <div className="rounded-xl bg-slate-900/90 border border-emerald-500/40 px-3 py-2 text-center">
                    <div className="text-[10.5px] font-bold text-slate-400">15 min</div>
                    <div
                      id="kpi-val-activos-ahora"
                      className="mono text-[18px] font-extrabold text-emerald-300 mt-0.5"
                    >
                      {activeDevicesMetrics.activos15m}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-900/90 border border-slate-700/80 px-3 py-2 text-center">
                    <div className="text-[10.5px] font-bold text-slate-400">Hoy (24 h)</div>
                    <div className="mono text-[18px] font-extrabold text-teal-300 mt-0.5">
                      {activeDevicesMetrics.activos24h}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-900/90 border border-slate-700/80 px-3 py-2 text-center">
                    <div className="text-[10.5px] font-bold text-slate-400">7 días</div>
                    <div className="mono text-[18px] font-extrabold text-sky-300 mt-0.5">
                      {activeDevicesMetrics.activos7d}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-900/90 border border-slate-700/80 px-3 py-2 text-center">
                    <div className="text-[10.5px] font-bold text-slate-400">30 días</div>
                    <div className="mono text-[18px] font-extrabold text-amber-300 mt-0.5">
                      {activeDevicesMetrics.activos30d}
                    </div>
                  </div>
                </div>
              </div>

              {/* Mini-gráfica de 24 barras (1 por hora, derecha = hora actual, altura mín 6%) */}
              <div className="mt-4 pt-3 border-t border-slate-800">
                <div
                  id="kpi-activos-hourly-chart"
                  className="h-14 flex items-end gap-[3px]"
                  aria-label="Última conexión por hora en las últimas 24 horas"
                >
                  {activeDevicesMetrics.hourly24.map((bucket) => (
                    <div
                      key={bucket.hourIndex}
                      title={`${bucket.hourLabel}: ${bucket.count} equipo(s)`}
                      className="flex-1 h-full flex items-end"
                    >
                      <div
                        style={{ height: `${bucket.heightPct}%` }}
                        className={`w-full rounded-t-[3px] transition-all ${
                          bucket.count > 0
                            ? bucket.hourIndex === 23
                              ? 'bg-emerald-400'
                              : 'bg-emerald-500/80'
                            : 'bg-slate-700/70'
                        }`}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-1.5 text-[10.5px] font-semibold text-slate-400 text-right">
                  Última conexión por hora · últimas 24 h (izq. más antiguo)
                </div>
              </div>
            </div>
          </CollapsibleAccordion>

          {/* 1.5 Acordeón de Analítica: AUDIENCIA POR HORA · 7 DÍAS / APARTADOS MÁS VISITADOS */}
          <CollapsibleAccordion
            id="acc-admin-audiencia-apartados"
            title="📊 AUDIENCIA POR HORA · 7 DÍAS / APARTADOS MÁS VISITADOS"
            summary={`Hora pico: ${audience7dMetrics.peakHourLabel} · ${audience7dMetrics.totalHits7d} registro(s) 7d · ${audience7dMetrics.topSections.length} apartado(s)`}
            open={accAudiencia7dOpen}
            onToggle={() => setAccAudiencia7dOpen((v) => !v)}
            tone="dark"
            className="border-sky-500/45"
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Audiencia por hora · últimos 7 días */}
              <div className="rounded-xl border border-slate-700/80 bg-slate-950/75 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="m-0 text-[13px] font-extrabold uppercase tracking-wider text-sky-300">
                      AUDIENCIA POR HORA · 7 DÍAS
                    </h3>
                    <p className="m-0 mt-0.5 text-[11px] text-slate-400">
                      Actividad acumulada por franja horaria (00:00 – 23:00)
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-sky-500/15 border border-sky-400/40 text-sky-200 text-[10.5px] font-extrabold mono shrink-0">
                    Pico: {audience7dMetrics.peakHourLabel} ({audience7dMetrics.peakHourCount})
                  </span>
                </div>

                <div
                  id="admin-audiencia-7d-chart"
                  className="h-24 flex items-end gap-[3px]"
                  aria-label="Audiencia por hora en los últimos 7 días"
                >
                  {audience7dMetrics.hourly7d.map((bucket) => {
                    const isPeak =
                      audience7dMetrics.peakHourCount > 0 &&
                      bucket.count === audience7dMetrics.peakHourCount;
                    return (
                      <div
                        key={bucket.hourIndex}
                        title={`${bucket.hourLabel}: ${bucket.count} actividad(es) en 7 días`}
                        className="flex-1 h-full flex items-end"
                      >
                        <div
                          style={{ height: `${bucket.heightPct}%` }}
                          className={`w-full rounded-t-[3px] transition-all ${
                            isPeak
                              ? 'bg-amber-400'
                              : bucket.count > 0
                                ? 'bg-sky-500/85'
                                : 'bg-slate-700/60'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10px] font-bold text-slate-400 mono">
                  <span>00h</span>
                  <span>06h</span>
                  <span>12h</span>
                  <span>18h</span>
                  <span>23h</span>
                </div>
              </div>

              {/* Apartados más visitados */}
              <div className="rounded-xl border border-slate-700/80 bg-slate-950/75 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="m-0 text-[13px] font-extrabold uppercase tracking-wider text-amber-300">
                      APARTADOS MÁS VISITADOS
                    </h3>
                    <p className="m-0 mt-0.5 text-[11px] text-slate-400">
                      Ranking de módulos con mayor uso registrado
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[10.5px] font-extrabold mono shrink-0">
                    {audience7dMetrics.totalSectionVisits} visita(s)
                  </span>
                </div>

                {audience7dMetrics.topSections.length === 0 ? (
                  <p className="m-0 py-6 text-center text-[11.5px] text-slate-400 border border-dashed border-slate-700 rounded-xl">
                    Aún no hay visitas a apartados registradas. Se acumularán automáticamente conforme los talleres naveguen en la app.
                  </p>
                ) : (
                  <div id="admin-apartados-visitados-list" className="flex flex-col gap-2">
                    {audience7dMetrics.topSections.map((sec, idx) => (
                      <div key={sec.id} className="flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-2 text-[11.5px]">
                          <span className="font-bold text-slate-200 truncate">
                            <span className="mono text-slate-400 mr-1.5">#{idx + 1}</span>
                            {sec.label}
                          </span>
                          <span className="mono font-extrabold text-sky-300 shrink-0">
                            {sec.visits}{' '}
                            <span className="text-slate-400 font-semibold">({sec.pct}%)</span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                          <div
                            style={{ width: `${Math.max(4, sec.pct)}%` }}
                            className={`h-full rounded-full ${
                              idx === 0
                                ? 'bg-amber-400'
                                : idx === 1
                                  ? 'bg-sky-400'
                                  : 'bg-emerald-500/80'
                            }`}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </CollapsibleAccordion>

          {/* 2. Tarjetas KPI principales (fuente única deduplicada) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            <div
              id="kpi-card-usuarios-nube"
              className="rounded-2xl border border-sky-500/45 bg-slate-900/95 p-4 shadow-md"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-bold uppercase tracking-wider text-sky-300">
                  Total Registrados
                </span>
                <Users className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
              </div>
              <div
                id="kpi-val-usuarios-nube"
                className="mt-2 mono text-[28px] font-extrabold text-white leading-none"
              >
                {kpis.totalUsers}
              </div>
              <p className="m-0 mt-1 text-[11px] text-slate-400">
                Histórico deduplicado (IDs / UIDs / correos)
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold">
                <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-600 text-slate-200 mono">
                  Gratis: {kpis.gratis}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 mono">
                  PRO: {kpis.totalProIncluyendoPrueba}
                </span>
              </div>
              <div className="mt-1.5 text-[10.5px] text-slate-400 mono">
                Actividad reciente · 24h: {activeDevicesMetrics.activos24h} · 7d: {activeDevicesMetrics.activos7d} · 30d: {activeDevicesMetrics.activos30d}
              </div>
              {historicalSyncMeta && historicalSyncMeta.collectionsWithData.length > 0 && (
                <div className="mt-1 text-[10px] text-emerald-300/90 font-semibold truncate">
                  Fuentes: {historicalSyncMeta.collectionsWithData.join(', ')}
                </div>
              )}
              {countersResetAt > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      window.localStorage.setItem(ADMIN_COUNTERS_RESET_KEY, '0');
                    } catch {
                      // ignore
                    }
                    setCountersResetAt(0);
                    onShowToast('Mostrando todos los usuarios históricos en la nube', true);
                  }}
                  className="mt-1.5 text-[10.5px] font-bold text-sky-300 hover:underline bg-transparent border-0 p-0 cursor-pointer"
                >
                  Mostrar historial completo
                </button>
              )}
            </div>

            <div id="kpi-card-version-gratuita" className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 shadow-md">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-bold uppercase tracking-wider text-slate-400">
                  Versión Gratuita
                </span>
                <UserCheck className="w-4 h-4 text-slate-300 shrink-0" aria-hidden="true" />
              </div>
              <div id="kpi-val-version-gratuita" className="mt-2 mono text-[28px] font-extrabold text-slate-100 leading-none">
                {kpis.gratis}
              </div>
              <p className="m-0 mt-1.5 text-[11.5px] text-slate-400">
                Equipos únicos sin plan PRO ni prueba activa{kpis.bloqueados > 0 ? ` · ${kpis.bloqueados} bloqueado(s)` : ''}
              </p>
            </div>

            <div id="kpi-card-prueba-colega" className="rounded-2xl border border-emerald-500/35 bg-slate-900/95 p-4 shadow-md">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-bold uppercase tracking-wider text-emerald-300">
                  Prueba Colega (3 días)
                </span>
                <Gift className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              </div>
              <div id="kpi-val-prueba-colega" className="mt-2 mono text-[28px] font-extrabold text-emerald-300 leading-none">
                {kpis.colega3d}
              </div>
              <p className="m-0 mt-1.5 text-[11.5px] text-slate-300">
                Activos hoy · <strong className="mono text-emerald-200">{kpis.colegaUsadaTotal}</strong> ID(s) ya la usaron
              </p>
            </div>

            <div id="kpi-card-planes-pro-activos" className="rounded-2xl border border-amber-500/40 bg-slate-900/95 p-4 shadow-md">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-bold uppercase tracking-wider text-amber-300">
                  Planes PRO Activos
                </span>
                <Crown className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              </div>
              <div id="kpi-val-planes-pro-activos" className="mt-2 mono text-[28px] font-extrabold text-amber-300 leading-none">
                {kpis.totalProPaid}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold">
                <span className="px-2 py-0.5 rounded-md bg-blue-500/20 border border-blue-400/40 text-blue-200 mono">
                  30d: {kpis.pro30}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-violet-500/20 border border-violet-400/40 text-violet-200 mono">
                  90d: {kpis.pro90}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 mono">
                  1 Año: {kpis.pro365}
                </span>
              </div>
            </div>
          </div>

          {/* 2.2 Lista Detallada de Equipos / IDs Registrados (visible debajo de las 4 tarjetas) */}
          <div
            id="admin-registered-devices-panel"
            className="rounded-2xl border border-slate-700/90 bg-slate-900/95 p-4 shadow-lg space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <h2 className="m-0 text-[15.5px] font-extrabold text-white flex items-center gap-2">
                  <span>📋 Equipos / IDs Registrados</span>
                  <span className="px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-200 mono text-[12px]">
                    {auditUsers.length}
                  </span>
                </h2>
                <p className="m-0 mt-0.5 text-[11.5px] text-slate-400">
                  Padrón histórico consolidado ordenado por última actividad · Acciones directas de 3 días PRO o revocación por equipo
                </p>
              </div>
              <button
                type="button"
                id="btn-admin-cleanup-test-devices-top"
                disabled={cleanupTestDevicesBusy}
                onClick={() => setConfirmCleanupTestDevicesOpen(true)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-amber-500/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-extrabold text-[12px] cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <span>🧹 Limpiar datos de prueba</span>
              </button>
            </div>

            {/* Buscador + Filtros rápidos */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="inp-admin-registered-devices-search"
                type="search"
                value={registeredDevicesSearch}
                onChange={(e) => setRegisteredDevicesSearch(e.target.value)}
                placeholder="Buscar por ID (ALM-XXXX), correo o nombre del taller..."
                className="flex-1 min-h-[40px] rounded-xl border border-slate-700 bg-slate-950/90 px-3 text-[12.5px] text-white placeholder-slate-500 font-semibold"
              />
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'todos', label: 'Todos', count: auditUsers.length },
                    { id: 'gratis', label: 'Gratis', count: kpis.gratis },
                    { id: 'prueba3d', label: 'Prueba 3 días', count: kpis.colega3d },
                    { id: 'pro', label: 'PRO', count: kpis.totalProPaid + kpis.pruebasGratis },
                  ] as const
                ).map((tab) => {
                  const active = registeredDevicesStatusFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      id={`btn-admin-devices-filter-${tab.id}`}
                      onClick={() => setRegisteredDevicesStatusFilter(tab.id)}
                      className={`min-h-[38px] px-3 py-1 rounded-xl border text-[11.5px] font-extrabold cursor-pointer transition-colors ${
                        active
                          ? 'bg-sky-600 border-sky-400 text-white'
                          : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {tab.label} ({tab.count})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Lista detallada de equipos */}
            {filteredRegisteredDevices.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-center text-[12.5px] text-slate-400">
                No se encontraron equipos con ese criterio de búsqueda o filtro.
              </div>
            ) : (
              <div className="flex flex-col gap-2 max-h-[440px] overflow-y-auto pr-1">
                {filteredRegisteredDevices.map((row) => {
                  const isBusy = busyDeviceId === row.deviceId;
                  const statusBadge =
                    row.simpleStatus === 'prueba3d'
                      ? {
                          text: `Prueba 3 días · vence en ${row.trialHoursRemaining ?? 72} h`,
                          cls: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200',
                        }
                      : row.simpleStatus === 'pro'
                        ? {
                            text: `PRO Activo${row.planLabel ? ` · ${row.planLabel}` : ''}`,
                            cls: 'bg-amber-500/20 border-amber-400/50 text-amber-200',
                          }
                        : row.simpleStatus === 'bloqueado'
                          ? {
                              text: 'Bloqueado',
                              cls: 'bg-rose-500/20 border-rose-400/50 text-rose-200',
                            }
                          : {
                              text: 'Gratis',
                              cls: 'bg-slate-700/70 border-slate-500/60 text-slate-200',
                            };
                  return (
                    <div
                      key={row.deviceId}
                      data-registered-device-id={row.deviceId}
                      data-device-status={row.simpleStatus}
                      className="rounded-xl border border-slate-700/80 bg-slate-950/80 p-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCopyId(row.deviceId)}
                            title="Copiar ID del equipo"
                            className="mono px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-200 font-extrabold text-[12px] cursor-pointer"
                          >
                            {copiedId === row.deviceId ? '✓ Copiado' : row.deviceId}
                          </button>
                          <strong className="text-[13px] font-extrabold text-white truncate max-w-[260px]">
                            {row.tallerNombre || row.nombreSolo}
                          </strong>
                          {row.isSelf && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-200 text-[10px] font-extrabold">
                              Este equipo
                            </span>
                          )}
                          {row.isTest && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-extrabold">
                              Prueba
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span
                            data-testid="device-status-badge"
                            className={`px-2 py-0.5 rounded-md border font-extrabold ${statusBadge.cls}`}
                          >
                            {statusBadge.text}
                          </span>
                          <span className="text-slate-400 mono">
                            Última actividad: {formatDeviceLastSeenLabel(row.lastSeenAt)}
                          </span>
                          {row.linkedEmail && (
                            <span className="text-sky-300/90 mono truncate max-w-[220px]">
                              {row.linkedEmail}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          data-action="grant-3d"
                          disabled={isBusy}
                          onClick={() => void handleDirectGrant3DaysPro(row)}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-[11.5px] cursor-pointer whitespace-nowrap"
                        >
                          🎁 Dar 3 días PRO
                        </button>
                        <button
                          type="button"
                          data-action="revoke"
                          disabled={isBusy || row.simpleStatus === 'gratis'}
                          onClick={() => void handleDirectRevokeDevice(row)}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-rose-500/60 bg-rose-950/60 hover:bg-rose-900/70 disabled:opacity-40 text-rose-100 font-extrabold text-[11.5px] cursor-pointer whitespace-nowrap"
                        >
                          🚫 Revocar PRO / Prueba
                        </button>
                        {!row.isProtectedAdmin && !row.isSelf && (
                          <button
                            type="button"
                            data-action="delete-user"
                            disabled={isBusy}
                            title={`Eliminar permanentemente a ${row.tallerNombre || row.nombreSolo}`}
                            aria-label={`Eliminar permanentemente a ${row.tallerNombre || row.nombreSolo}`}
                            onClick={() =>
                              setPendingAction({
                                type: 'deleteUserPermanent',
                                deviceId: row.deviceId,
                                uid: row.ownerUid,
                                linkedEmail: row.linkedEmail,
                                cliente: row.tallerNombre || row.nombreSolo || row.deviceId,
                                rec: row.deleteRecord,
                              })
                            }
                            className="min-h-[36px] min-w-[36px] px-2.5 py-1.5 rounded-xl border border-red-500/55 bg-red-950/65 hover:bg-red-600 hover:border-red-400 disabled:opacity-40 text-red-200 hover:text-white font-extrabold text-[11.5px] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="hidden sm:inline">Eliminar</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Acceso rápido hacia la página dedicada de Gráficas y Analíticas */}
          <div className="rounded-2xl border border-blue-500/35 bg-gradient-to-r from-slate-900 via-blue-950/50 to-slate-900 p-4 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/40 flex items-center justify-center text-blue-300 shrink-0">
                <BarChart3 className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <strong className="block text-[14.5px] font-extrabold text-white">
                  Página dedicada de Gráficas y Analíticas
                </strong>
                <span className="block text-[12px] text-slate-300">
                  Visualiza distribución por plan (barras y pastel), tendencias semanales/mensuales y auditoría de Promo Colega en pantalla amplia
                </span>
              </div>
            </div>
            <button
              type="button"
              id="btn-open-admin-graficas"
              onClick={() => setActiveTab('graficas')}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-[12.5px] inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors shadow-md"
            >
              <span>Abrir Gráficas</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* 2.5 Registro de Usuarios en la Nube (`usuarios`) e Historial de Sesiones */}
          <CollapsibleAccordion
            id="admin-cloud-usuarios-section"
            title={`☁️ Usuarios Registrados en la Nube e Historial de Sesiones (${serverUsuariosList ? serverUsuariosList.length : 0})`}
            summary={`Consulta directa al servidor Firebase (colección usuarios) · ${serverRecentSessions.length} sesiones recientes`}
            open={accCloudUsuariosOpen}
            onToggle={() => setAccCloudUsuariosOpen((v) => !v)}
            tone="dark"
            className="border-sky-500/40"
          >
            <div className="space-y-3.5">
              {devicesPermissionNotice && (
                <div
                  id="admin-devices-permission-notice"
                  role="status"
                  className="rounded-xl border border-amber-400/40 bg-amber-950/40 px-3 py-2 text-[11.5px] font-semibold text-amber-100 flex items-center justify-between gap-2"
                >
                  <span className="leading-snug">{devicesPermissionNotice}</span>
                  <button
                    type="button"
                    onClick={() => setDevicesPermissionNotice(null)}
                    className="px-2 py-0.5 rounded-lg bg-amber-900/50 hover:bg-amber-800/60 text-amber-100 text-[10.5px] font-bold cursor-pointer shrink-0"
                  >
                    Ocultar
                  </button>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  id="btn-cloud-subtab-usuarios"
                  onClick={() => setCloudUsuariosSubTab('usuarios')}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-[12px] font-extrabold cursor-pointer transition-colors ${
                    cloudUsuariosSubTab === 'usuarios'
                      ? 'bg-sky-600 border-sky-400 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  Usuarios ({serverUsuariosList ? serverUsuariosList.length : 0})
                </button>
                <button
                  type="button"
                  id="btn-cloud-subtab-sesiones"
                  onClick={() => setCloudUsuariosSubTab('sesiones')}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-[12px] font-extrabold cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                    cloudUsuariosSubTab === 'sesiones'
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Historial de Sesiones ({serverRecentSessions.length})</span>
                </button>
              </div>

            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                id="inp-admin-cloud-usuarios-search"
                value={cloudUsuariosSearch}
                onChange={(e) => setCloudUsuariosSearch(e.target.value)}
                placeholder="Buscar por nombre, correo, UID o dispositivo..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-700 bg-slate-950/80 text-white text-[12.5px] font-medium placeholder:text-slate-400 focus:border-sky-400 focus:outline-none"
              />
            </div>

            {cloudUsuariosSubTab === 'usuarios' ? (
              serverUsuariosList === null ? (
                <div className="p-4 rounded-xl border border-slate-700/80 bg-slate-950/60 text-[12.5px] text-slate-300 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <span>
                    Conecta tu cuenta Google de Administrador y presiona <strong>Actualizar Nube</strong> para cargar los usuarios reales registrados en Firebase.
                  </span>
                  <button
                    type="button"
                    onClick={() => void fetchDevicesFromServerDirect({ silent: false })}
                    disabled={serverSyncBusy}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-[12px] cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    {serverSyncBusy ? 'Sincronizando nube...' : 'Cargar ahora'}
                  </button>
                </div>
              ) : (() => {
                const q = cloudUsuariosSearch.trim().toLowerCase();
                const filtered = serverUsuariosList.filter((u) => {
                  if (!q) return true;
                  return (
                    u.nombreCompleto.toLowerCase().includes(q) ||
                    u.correo.toLowerCase().includes(q) ||
                    u.uid.toLowerCase().includes(q) ||
                    u.dispositivo.toLowerCase().includes(q)
                  );
                });
                if (filtered.length === 0) {
                  return (
                    <div className="p-4 rounded-xl border border-slate-700/80 bg-slate-950/60 text-[12.5px] text-slate-300 text-center">
                      No se encontraron usuarios registrados con ese criterio.
                    </div>
                  );
                }
                return (
                  <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                    {filtered.map((u) => (
                      <div
                        key={u.uid}
                        className="p-3 rounded-xl border border-slate-700/80 bg-slate-950/75 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="text-[13.5px] font-extrabold text-white truncate">
                              {u.nombreCompleto}
                            </strong>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10.5px] font-extrabold uppercase ${
                                u.authProvider === 'google'
                                  ? 'bg-sky-500/20 border border-sky-400/40 text-sky-200'
                                  : 'bg-slate-800 border border-slate-600 text-slate-200'
                              }`}
                            >
                              {u.authProvider === 'google' ? 'Google' : 'Manual'}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-[10.5px] font-bold mono">
                              {u.totalSesiones} {u.totalSesiones === 1 ? 'sesión' : 'sesiones'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-300">
                            {u.correo && (
                              <span className="inline-flex items-center gap-1 break-all">
                                <Mail className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                                {u.correo}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1">
                              <Smartphone className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                              {u.navegador ? `${u.dispositivo} · ${u.navegador}` : u.dispositivo}
                            </span>
                            <span className="mono text-[11px] text-slate-400">UID: {u.uid}</span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                          <div className="text-[11px] text-slate-300 sm:text-right space-y-0.5 mono">
                            <div>Registro: {formatDateTimeExact(u.fechaRegistroMs)}</div>
                            <div className="text-emerald-300 font-bold">
                              Última: {formatDateTimeExact(u.ultimaConexionMs)}
                            </div>
                          </div>
                          {!isProtectedAdminAccount({
                            deviceId: u.deviceId || u.uid,
                            linkedEmail: u.correo,
                            uid: u.uid,
                            selfDeviceId: deviceId,
                            selfUid: firebaseUser?.uid || null,
                          }) && (
                            <button
                              type="button"
                              data-action="delete-cloud-usuario"
                              disabled={busyDeviceId === (normalizeDeviceIdInput(u.deviceId || '') || u.uid)}
                              title={`Eliminar usuario ${u.nombreCompleto || u.correo || u.uid}`}
                              aria-label={`Eliminar usuario ${u.nombreCompleto || u.correo || u.uid}`}
                              onClick={() =>
                                setPendingAction({
                                  type: 'deleteUserPermanent',
                                  deviceId: u.deviceId || undefined,
                                  uid: u.uid,
                                  linkedEmail: u.correo || undefined,
                                  cliente: u.nombreCompleto || u.correo || u.uid,
                                })
                              }
                              className="min-h-[36px] min-w-[36px] px-2.5 py-1.5 rounded-xl border border-red-500/55 bg-red-950/65 hover:bg-red-600 hover:border-red-400 disabled:opacity-40 text-red-200 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()
            ) : (
              (() => {
                const q = cloudUsuariosSearch.trim().toLowerCase();
                const filteredSessions = serverRecentSessions.filter((s) => {
                  if (!q) return true;
                  return (
                    s.nombreCompleto.toLowerCase().includes(q) ||
                    s.correo.toLowerCase().includes(q) ||
                    s.dispositivo.toLowerCase().includes(q) ||
                    s.fecha.toLowerCase().includes(q)
                  );
                });
                if (filteredSessions.length === 0) {
                  return (
                    <div className="p-4 rounded-xl border border-slate-700/80 bg-slate-950/60 text-[12.5px] text-slate-300 text-center">
                      Aún no hay sesiones cargadas. Presiona <strong>Actualizar Nube</strong> para ver el historial reciente.
                    </div>
                  );
                }
                return (
                  <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
                    {filteredSessions.map((s, idx) => (
                      <div
                        key={`${s.uid}-${s.timestamp}-${idx}`}
                        className="px-3 py-2 rounded-xl border border-slate-700/70 bg-slate-950/75 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-[12px]"
                      >
                        <div className="min-w-0 flex flex-wrap items-center gap-2">
                          <strong className="text-white font-bold truncate">{s.nombreCompleto}</strong>
                          {s.correo && (
                            <span className="text-slate-400 text-[11px] truncate">{s.correo}</span>
                          )}
                          <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-200 text-[10.5px] font-semibold">
                            {s.dispositivo}
                          </span>
                        </div>
                        <div className="mono text-[11px] font-bold text-emerald-300 shrink-0">
                          {s.fecha} · {s.hora}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()
            )}
            </div>
          </CollapsibleAccordion>

          {/* 2.5. Tráfico Real por Estado (Visitantes Automáticos) — siempre visible */}
          <section
            id="admin-trafico-real-estado"
            aria-label="Tráfico Real por Estado (Visitantes Automáticos)"
            className="p-4 sm:p-5 rounded-2xl border border-emerald-500/45 bg-slate-900/95 shadow-lg flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <div className="flex flex-wrap items-center gap-2 text-[14px] font-extrabold text-emerald-300">
                  <MapPin className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Tráfico Real por Estado (Visitantes Automáticos)</span>
                  <span
                    id="admin-trafico-real-total-badge"
                    className="px-2 py-0.5 rounded-md border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 text-[11px] font-bold mono"
                  >
                    {estadoTrafficSummary.totalVisitas} visita(s) · {estadoTrafficSummary.totalEstados} estado(s)
                  </span>
                  <span className="px-2 py-0.5 rounded-md border border-slate-700 bg-slate-950 text-slate-300 text-[10.5px] font-bold">
                    {estadoVisitsSource === 'cloud' ? 'Firestore en vivo' : 'Registro local'}
                  </span>
                </div>
                <span className="text-[11.5px] text-slate-400">
                  Detección silenciosa automática al entrar (cero fricción, sin doble conteo por sesión) ordenada de mayor a menor.
                </span>
              </div>
              <button
                type="button"
                id="btn-refresh-trafico-estado"
                disabled={estadoVisitsLoading}
                onClick={() => void loadEstadoVisitsTraffic(true)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-emerald-500/40 bg-emerald-950/50 hover:bg-emerald-900/60 text-emerald-200 text-[11.5px] font-extrabold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${estadoVisitsLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{estadoVisitsLoading ? 'Actualizando...' : 'Actualizar tráfico'}</span>
              </button>
            </div>

            {estadoTrafficSummary.rows.length === 0 ? (
              <div className="p-3 rounded-lg border border-slate-800 bg-slate-950/70 text-[12px] text-slate-400">
                Aún no hay visitas automáticas registradas por estado. Cada visitante nuevo sumará automáticamente al entrar a la app.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {estadoTrafficSummary.rows.map((row, idx) => (
                  <div
                    key={row.estadoId}
                    data-estado-traffic-row={row.estadoId}
                    className="flex flex-col gap-1.5 px-3 py-2 rounded-xl border border-slate-800/90 bg-slate-950/75"
                  >
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 rounded-md bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 text-[10.5px] font-black mono inline-flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="font-extrabold text-white truncate">{row.estado}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-[11.5px]">
                        <span className="font-black text-emerald-300 mono">
                          {row.visitas} {row.visitas === 1 ? 'visita' : 'visitas'}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-sky-300 font-bold mono text-[10.5px]">
                          {row.percentage.toFixed(1)}%
                        </span>
                        {row.ultimaVisita > 0 && (
                          <span className="hidden sm:inline text-[10.5px] text-slate-400 mono">
                            {formatDeviceLastSeenLabel(row.ultimaVisita)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-sky-400 transition-all duration-300"
                        style={{ width: `${Math.max(4, Math.min(100, row.relativeBarPct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3. Sección Inferior: Relación y Auditoría Detallada de Usuarios */}
          <CollapsibleAccordion
            id="acc-admin-auditoria-usuarios"
            title={`📊 Relación y Auditoría de Usuarios (${filteredUsers.length})`}
            summary="Control de promociones activadas, bloqueo de uso único de Promo Colega y gestión directa de planes"
            open={accAuditoriaUsuariosOpen}
            onToggle={() => setAccAuditoriaUsuariosOpen((v) => !v)}
            tone="dark"
          >
            {devicesPermissionNotice && (
              <div
                id="admin-auditoria-permission-notice"
                role="status"
                className="mb-3 rounded-xl border border-amber-400/40 bg-amber-950/40 px-3 py-2 text-[11.5px] font-semibold text-amber-100 leading-snug"
              >
                {devicesPermissionNotice}
              </div>
            )}
            <div className="flex flex-col md:flex-row md:items-center md:justify-end gap-3 mb-4">
              {/* Buscador rápido + Limpiar equipos de prueba */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
                <button
                  type="button"
                  id="btn-admin-cleanup-test-devices"
                  disabled={cleanupTestDevicesBusy}
                  onClick={() => {
                    try {
                      window.scrollTo(0, 0);
                    } catch {
                      // ignore
                    }
                    setConfirmCleanupTestDevicesOpen(true);
                  }}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-extrabold text-[12px] inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <Eraser className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {cleanupTestDevicesBusy ? 'Limpiando...' : 'Limpiar equipos de prueba'}
                  </span>
                </button>
                <div className="relative w-full md:w-[290px]">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    id="inp-admin-audit-search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por ID, nombre o correo..."
                    className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white placeholder-slate-400 text-[13px] focus:outline-none focus:border-sky-400"
                  />
                </div>
              </div>
            </div>

            {/* Filtros por tipo de plan */}
            <div className="flex flex-wrap gap-1.5 mb-3 pb-3 border-b border-slate-800">
              {(
                [
                  { id: 'todos', label: `Todos (${kpis.totalUsers})` },
                  { id: 'gratis', label: `Gratis (${kpis.gratis})` },
                  { id: 'colega3d', label: `Colega 3d (${kpis.colega3d})` },
                  { id: '30d', label: `30d (${kpis.pro30})` },
                  { id: '90d', label: `90d (${kpis.pro90})` },
                  { id: '365d', label: `1 Año (${kpis.pro365})` },
                  { id: 'bloqueados', label: `Bloqueados (${kpis.bloqueados})` },
                ] as const
              ).map((f) => {
                const active = planFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    id={`btn-admin-filter-${f.id}`}
                    onClick={() => setPlanFilter(f.id)}
                    className={`min-h-[36px] px-3 py-1 rounded-xl border text-[12px] font-extrabold cursor-pointer transition-colors ${
                      active
                        ? 'border-sky-400 bg-sky-500/25 text-white'
                        : 'border-slate-700 bg-slate-800/60 hover:bg-slate-800 text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            {/* Auditoría y desglose 100% normalizado de Usuarios por Estado (32 Estados de México + Sin estado asignado) */}
            <div
              id="admin-talleres-por-estado"
              className="mb-4 p-3.5 rounded-xl border border-slate-700/80 bg-slate-950/75 flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-[12.5px] font-extrabold text-sky-200">
                    <MapPin className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                    <span>
                      Usuarios por Estado ({workshopsByEstado.byEstado.length} estados con actividad)
                    </span>
                    <span
                      id="admin-estado-audit-summary"
                      className="px-2 py-0.5 rounded-md border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 text-[10.5px] font-bold mono"
                    >
                      {workshopsByEstado.assignedCount} con estado + {workshopsByEstado.unassignedCount}{' '}
                      sin estado = {workshopsByEstado.totalUsers} (100%)
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Variantes normalizadas (CDMX/Ciudad de México, Edomex/Estado de México, acentos y mayúsculas) · Ningún usuario queda oculto
                  </span>
                </div>
                <select
                  id="sel-admin-estado-filter"
                  aria-label="Filtrar usuarios por Estado de México"
                  value={estadoFilter}
                  onChange={(e) => setEstadoFilter(e.target.value)}
                  className="min-h-[36px] px-3 rounded-lg border border-slate-700 bg-slate-900 text-white text-[12px] font-bold"
                >
                  <option value={TODO_MEXICO_FILTER}>
                    Todo México ({workshopsByEstado.totalUsers})
                  </option>
                  {ESTADOS_MEXICO.map((st) => {
                    const c = workshopsByEstado.countsMap[st] || 0;
                    return (
                      <option key={st} value={st}>
                        {st} ({c})
                      </option>
                    );
                  })}
                  <option value={SIN_ESTADO_FILTER}>
                    {SIN_ESTADO_LABEL} ({workshopsByEstado.unassignedCount})
                  </option>
                </select>
              </div>

              {/* Accesos rápidos de filtro incluyendo explícitamente "Sin estado asignado" */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setEstadoFilter(TODO_MEXICO_FILTER)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold cursor-pointer ${
                    estadoFilter === TODO_MEXICO_FILTER
                      ? 'border-sky-400 bg-sky-500/25 text-white'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  Todo México · <span className="mono">{workshopsByEstado.totalUsers}</span>
                </button>
                {workshopsByEstado.byEstado.map((item) => {
                  const active = estadoFilter === item.estado;
                  return (
                    <button
                      key={item.estado}
                      type="button"
                      onClick={() =>
                        setEstadoFilter(active ? TODO_MEXICO_FILTER : item.estado)
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold cursor-pointer ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                          : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {item.estado} · <span className="mono text-sky-300">{item.count}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  id="btn-admin-filter-sin-estado"
                  onClick={() =>
                    setEstadoFilter(
                      estadoFilter === SIN_ESTADO_FILTER ? TODO_MEXICO_FILTER : SIN_ESTADO_FILTER
                    )
                  }
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold cursor-pointer ${
                    estadoFilter === SIN_ESTADO_FILTER
                      ? 'border-amber-400 bg-amber-500/30 text-amber-100'
                      : workshopsByEstado.unassignedCount > 0
                        ? 'border-amber-500/45 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {SIN_ESTADO_LABEL} ·{' '}
                  <span className="mono">{workshopsByEstado.unassignedCount}</span>
                </button>
              </div>

              {/* Tabla de auditoría completa por estado (Suma = 100% del total registrado) */}
              {workshopsByEstado.totalUsers > 0 && (
                <div
                  id="admin-usuarios-por-estado-table"
                  className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden"
                >
                  <div className="max-h-[220px] overflow-y-auto divide-y divide-slate-800/80">
                    {workshopsByEstado.rows.map((row) => {
                      const active = estadoFilter === row.key;
                      const barWidth =
                        workshopsByEstado.totalUsers > 0
                          ? Math.max(row.count > 0 ? 3 : 0, Math.round((row.count / workshopsByEstado.totalUsers) * 100))
                          : 0;
                      return (
                        <button
                          key={row.key}
                          type="button"
                          onClick={() =>
                            setEstadoFilter(active ? TODO_MEXICO_FILTER : row.key)
                          }
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer border-0 ${
                            active
                              ? 'bg-sky-500/20'
                              : row.isUnassigned
                                ? 'bg-amber-950/20 hover:bg-amber-950/35'
                                : 'bg-transparent hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="min-w-0 flex-1 flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2 text-[11.5px] font-bold">
                              <span
                                className={`truncate ${
                                  row.isUnassigned ? 'text-amber-200 font-extrabold' : 'text-slate-100'
                                }`}
                              >
                                {row.label}
                              </span>
                              <span className="mono text-[11.5px] font-extrabold text-white shrink-0">
                                {row.count}{' '}
                                <span className="text-slate-400 font-semibold">
                                  ({row.percentage}%)
                                </span>
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  row.isUnassigned ? 'bg-amber-400' : 'bg-sky-400'
                                }`}
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="px-3 py-2 bg-slate-950/90 border-t border-slate-800 flex items-center justify-between text-[11px] font-extrabold text-slate-300">
                    <span>Total auditado (Estados + {SIN_ESTADO_LABEL})</span>
                    <span className="mono text-emerald-300">
                      {workshopsByEstado.rows.reduce((sum, r) => sum + r.count, 0)} /{' '}
                      {workshopsByEstado.totalUsers} (100%)
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Lista compacta desplegable (acordeón) por usuario */}
            {filteredUsers.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-[13px]">
                No se encontraron usuarios que coincidan con el filtro seleccionado.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {filteredUsers.map((user) => {
                  const badge = tierBadgeMeta(user.tier, user.planLabel);
                  const isRowOpen = expandedUserDevId === user.deviceId;
                  const isPlanPickerOpen = expandedActionDevId === user.deviceId;
                  const isBusy = busyDeviceId === user.deviceId;

                  return (
                    <div
                      key={user.deviceId}
                      data-admin-user-row={user.deviceId}
                      data-expanded={isRowOpen ? 'true' : 'false'}
                      className={`rounded-xl border transition-colors ${
                        isRowOpen
                          ? 'border-sky-500/50 bg-slate-950/95'
                          : 'border-slate-700/80 bg-slate-950/75 hover:border-slate-600'
                      }`}
                    >
                      {/* Fila colapsada compacta: ID, Nombre, Teléfono, Tipo de promoción y botón individual de borrar */}
                      <div className="flex items-center gap-1.5 pr-2">
                        <button
                          type="button"
                          id={`btn-admin-user-row-${user.deviceId}`}
                          aria-expanded={isRowOpen}
                          onClick={() =>
                            setExpandedUserDevId((prev) =>
                              prev === user.deviceId ? null : user.deviceId
                            )
                          }
                          className="flex-1 min-w-0 px-3.5 py-3 text-left flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 cursor-pointer bg-transparent border-0"
                        >
                          <div className="min-w-0 flex-1 grid grid-cols-1 sm:grid-cols-12 gap-1.5 sm:gap-2.5 items-center">
                            <div className="sm:col-span-3 flex items-center gap-1.5 min-w-0">
                              <span className="mono text-[12.5px] font-extrabold text-sky-300 bg-sky-500/15 border border-sky-400/35 px-2 py-0.5 rounded-md truncate">
                                {user.deviceId}
                              </span>
                            </div>
                            <div className="sm:col-span-4 min-w-0">
                              <strong className="block text-[13.5px] text-white font-extrabold truncate">
                                {user.nombreSolo}
                              </strong>
                            </div>
                            <div className="sm:col-span-3 min-w-0">
                              <span className="mono text-[12px] text-slate-300 font-semibold truncate block">
                                {user.telefonoDisplay}
                              </span>
                            </div>
                            <div className="sm:col-span-2 flex items-center sm:justify-end">
                              <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-extrabold whitespace-nowrap ${badge.cls}`}>
                                {badge.text}
                              </span>
                            </div>
                          </div>

                          <ChevronDown
                            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                              isRowOpen ? 'rotate-180 text-sky-300' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                        {!user.isProtectedAdmin && !user.isSelf && (
                          <button
                            type="button"
                            data-action="delete-audit-user"
                            disabled={isBusy}
                            title={`Eliminar permanentemente a ${user.tallerNombre || user.nombreSolo}`}
                            aria-label={`Eliminar permanentemente a ${user.tallerNombre || user.nombreSolo}`}
                            onClick={() =>
                              setPendingAction({
                                type: 'deleteUserPermanent',
                                deviceId: user.deviceId,
                                uid: user.ownerUid,
                                linkedEmail: user.linkedEmail,
                                cliente: user.tallerNombre || user.nombreSolo || user.deviceId,
                                rec: user.deleteRecord,
                              })
                            }
                            className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg border border-red-500/45 bg-red-950/60 hover:bg-red-600 hover:border-red-400 disabled:opacity-40 text-red-200 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {/* Detalles desplegables al hacer clic en la fila */}
                      {isRowOpen && (
                        <div className="px-3.5 pb-4 pt-3 border-t border-slate-800/90 flex flex-col gap-3">
                          {/* Metadatos rápidos + Copiar ID + Promo Colega */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                              <button
                                type="button"
                                onClick={() => void handleCopyId(user.deviceId)}
                                className="min-h-[30px] px-2.5 py-0.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Copy className="w-3 h-3" aria-hidden="true" />
                                {copiedId === user.deviceId ? 'Copiado' : 'Copiar ID'}
                              </button>
                              {user.isSelf && (
                                <span className="px-2 py-0.5 rounded-md bg-blue-500/20 border border-blue-400/40 text-blue-200 text-[10.5px] font-extrabold">
                                  Este equipo
                                </span>
                              )}
                              {user.linkedEmail && (
                                <span className="text-sky-300/90 break-all">{user.linkedEmail}</span>
                              )}
                              <span className="text-slate-400">{user.deviceLabel}</span>
                            </div>

                            {user.promoColegaUsed ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-400/45 bg-amber-500/15 text-amber-200 text-[11px] font-bold">
                                <CheckCircle2 className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                                Promo Colega 3d: Consumida
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800/80 text-slate-300 text-[11px] font-semibold">
                                Promo Colega 3d: Disponible
                              </span>
                            )}
                          </div>

                          {/* Fechas exactas */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[12px]">
                            <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-3 py-2">
                              <span className="block text-[10px] uppercase tracking-wider font-bold text-slate-400">
                                Activación Plan Actual
                              </span>
                              <strong className="mono text-slate-100 font-bold text-[11.5px]">
                                {formatDateTimeExact(user.activatedAt)}
                              </strong>
                            </div>
                            <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-3 py-2">
                              <span className="block text-[10px] uppercase tracking-wider font-bold text-slate-400">
                                Vencimiento Plan Actual
                              </span>
                              <strong className="mono text-slate-100 font-bold text-[11.5px]">
                                {user.hasActivePro
                                  ? user.expiresAt === null
                                    ? 'Vitalicia'
                                    : formatDateTimeExact(user.expiresAt)
                                  : 'Sin plan PRO activo'}
                              </strong>
                            </div>
                            <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-3 py-2">
                              <span className="block text-[10px] uppercase tracking-wider font-bold text-slate-400">
                                Fecha Promo Colega 3d
                              </span>
                              <strong className="mono text-amber-200 font-bold text-[11.5px]">
                                {user.promoColegaUsed
                                  ? formatDateTimeExact(user.fechaActivacionColega)
                                  : 'No utilizada'}
                              </strong>
                            </div>
                          </div>

                          {/* Historial de promociones activadas */}
                          {user.historyKeys.length > 0 && (
                            <div className="rounded-lg bg-slate-900/60 border border-slate-800/80 px-3 py-2">
                              <span className="block text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-1.5">
                                Historial de Promociones ({user.historyKeys.length})
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {user.historyKeys.slice(0, 6).map((hk) => (
                                  <span
                                    key={hk.id}
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                                      hk.revoked
                                        ? 'border-red-500/35 bg-red-500/10 text-red-300 line-through'
                                        : 'border-slate-700 bg-slate-800 text-slate-200'
                                    }`}
                                  >
                                    <span>{hk.planLabel}</span>
                                    <span className="mono text-slate-400 text-[10px]">
                                      · {formatDateTimeExact(hk.createdAt)}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Acciones: Cambiar Plan, Revocar / Denegar, Eliminar */}
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setExpandedActionDevId((prev) =>
                                  prev === user.deviceId ? null : user.deviceId
                                )
                              }
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[12px] cursor-pointer transition-colors disabled:opacity-60"
                            >
                              {isPlanPickerOpen ? 'Ocultar planes' : 'Cambiar Plan'}
                            </button>

                            {user.hasActivePro && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setPendingAction({
                                    type: 'revokePromo',
                                    deviceId: user.deviceId,
                                    cliente: user.clienteDisplay,
                                    keyCode: user.keyCode || undefined,
                                  })
                                }
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-bold text-[12px] cursor-pointer transition-colors"
                              >
                                Revocar a Gratis
                              </button>
                            )}

                            {user.promoColegaUsed && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setPendingAction({
                                    type: 'resetColega',
                                    deviceId: user.deviceId,
                                    cliente: user.clienteDisplay,
                                  })
                                }
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-emerald-400/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-bold text-[12px] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                Restablecer Promo Colega
                              </button>
                            )}

                            {!user.isBlocked && !user.isSelf && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setPendingAction({
                                    type: 'blockFree',
                                    deviceId: user.deviceId,
                                    cliente: user.clienteDisplay,
                                    keyCode: user.keyCode || undefined,
                                  })
                                }
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-red-500/45 bg-red-500/15 hover:bg-red-500/25 text-red-200 font-bold text-[12px] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                Denegar / Bloquear
                              </button>
                            )}

                            {!user.isProtectedAdmin && !user.isSelf && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setPendingAction({
                                    type: 'deleteUserPermanent',
                                    deviceId: user.deviceId,
                                    uid: user.ownerUid,
                                    linkedEmail: user.linkedEmail,
                                    cliente: user.tallerNombre || user.nombreSolo || user.deviceId,
                                    rec: user.deleteRecord,
                                  })
                                }
                                className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-red-500/45 bg-red-950/50 hover:bg-red-600 hover:border-red-400 text-red-200 hover:text-white font-bold text-[12px] inline-flex items-center gap-1 cursor-pointer transition-colors ml-auto"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                Eliminar
                              </button>
                            )}
                          </div>

                          {/* Selector rápido inline de plan */}
                          {isPlanPickerOpen && (
                            <div className="mt-1 p-3 rounded-xl border border-blue-500/40 bg-slate-900 flex flex-col gap-2">
                              <span className="text-[11.5px] font-bold text-blue-200">
                                Selecciona el plan a asignar inmediatamente en la nube para{' '}
                                <strong className="mono text-white">{user.deviceId}</strong>:
                              </span>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                {QUICK_PLAN_OPTIONS.map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleQuickAssignPlan(user, opt)}
                                    className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-600 bg-slate-800 hover:bg-blue-600 hover:border-blue-400 text-white font-extrabold text-[12px] cursor-pointer transition-colors disabled:opacity-50"
                                  >
                                    {isBusy ? 'Aplicando...' : opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CollapsibleAccordion>
        </div>
      )}

      {/* ==================== PÁGINA 2 (DEDICADA): GRÁFICAS Y ANALÍTICAS ==================== */}
      {activeTab === 'graficas' && (
        <div id="admin-page-graficas" className="flex flex-col gap-6">
          {/* Cabecera de la página de Gráficas + Indicadores Ejecutivos */}
          <div className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-5 sm:p-6 shadow-md">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
              <div>
                <h2 className="m-0 text-[18px] sm:text-[20px] font-extrabold text-white flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-blue-400" aria-hidden="true" />
                  <span>Gráficas y Analíticas de Licencias</span>
                </h2>
                <p className="m-0 mt-1 text-[12.5px] text-slate-400">
                  Panorama completo de planes activos, evolución de activaciones y control de uso único de Promo Colega
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-[12px] inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Volver a Usuarios</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              <div className="rounded-xl border border-blue-500/35 bg-slate-950/75 p-4">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-blue-300">
                  Conversión a PRO Pagado
                </span>
                <div className="mt-1.5 mono text-[26px] font-extrabold text-white leading-none">
                  {analyticsRates.proRate}%
                </div>
                <span className="block mt-1.5 text-[11.5px] text-slate-400">
                  {kpis.totalProPaid} de {kpis.totalUsers} equipos registrados
                </span>
              </div>

              <div className="rounded-xl border border-emerald-500/35 bg-slate-950/75 p-4">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  Adopción Promo Colega 3d
                </span>
                <div className="mt-1.5 mono text-[26px] font-extrabold text-emerald-300 leading-none">
                  {analyticsRates.colegaUsageRate}%
                </div>
                <span className="block mt-1.5 text-[11.5px] text-slate-400">
                  {kpis.colegaUsadaTotal} equipo(s) ya consumieron su prueba
                </span>
              </div>

              <div className="rounded-xl border border-amber-500/35 bg-slate-950/75 p-4">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Valor Activo Planes PRO
                </span>
                <div className="mt-1.5 mono text-[26px] font-extrabold text-amber-300 leading-none">
                  ${analyticsRates.estimatedProValue.toLocaleString('es-MX')}
                </div>
                <span className="block mt-1.5 text-[11.5px] text-slate-400">
                  MXN en planes activos ($369 / $989 / $1,799)
                </span>
              </div>

              <div className="rounded-xl border border-violet-500/35 bg-slate-950/75 p-4">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-violet-300">
                  Historial de Claves y Referidos
                </span>
                <div className="mt-1.5 mono text-[26px] font-extrabold text-violet-200 leading-none">
                  {analyticsRates.totalKeysIssued}
                </div>
                <span className="block mt-1.5 text-[11.5px] text-slate-400">
                  Claves emitidas · {referralHistory.length} referido(s)
                </span>
              </div>
            </div>
          </div>

          {/* Fila 1: Gráfica de Barras + Gráfica de Pastel (Dona) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Gráfica 1: Distribución de Planes Activos (Barras) */}
            <div className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-5 sm:p-6 shadow-md">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="m-0 text-[16px] font-extrabold text-white">
                    Distribución de Planes Activos
                  </h3>
                  <p className="m-0 mt-0.5 text-[12px] text-slate-400">
                    Comparativa directa: Gratis vs Colega 3d vs PRO 30d / 90d / 1 Año
                  </p>
                </div>
                <BarChart3 className="w-5 h-5 text-blue-400 shrink-0" aria-hidden="true" />
              </div>
              <div className="w-full h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={planDistributionData} margin={{ top: 12, right: 16, left: -12, bottom: 6 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: '#cbd5e1', fontSize: 11.5, fontWeight: 700 }}
                      axisLine={{ stroke: 'rgba(148,163,184,0.25)' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: '#94a3b8', fontSize: 11.5 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid rgba(148,163,184,0.3)',
                        borderRadius: '12px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="usuarios" name="Usuarios" radius={[8, 8, 0, 0]} maxBarSize={54} isAnimationActive={false}>
                      {planDistributionData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Gráfica 2: Proporción por Plan (Pastel / Dona) */}
            <div className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-5 sm:p-6 shadow-md">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="m-0 text-[16px] font-extrabold text-white">
                    Participación por Nivel de Plan
                  </h3>
                  <p className="m-0 mt-0.5 text-[12px] text-slate-400">
                    Porcentaje que representa cada suscripción sobre el total activo
                  </p>
                </div>
                <PieChartIcon className="w-5 h-5 text-violet-400 shrink-0" aria-hidden="true" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div className="w-full h-[250px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={
                          planDistributionData.some((d) => d.usuarios > 0)
                            ? planDistributionData.filter((d) => d.usuarios > 0)
                            : [{ name: 'Sin datos', usuarios: 1, color: '#334155' }]
                        }
                        dataKey="usuarios"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={56}
                        outerRadius={92}
                        paddingAngle={3}
                        isAnimationActive={false}
                      >
                        {(planDistributionData.some((d) => d.usuarios > 0)
                          ? planDistributionData.filter((d) => d.usuarios > 0)
                          : [{ name: 'Sin datos', usuarios: 1, color: '#334155' }]
                        ).map((entry) => (
                          <Cell key={entry.name} fill={entry.color} stroke="rgba(15,23,42,0.85)" strokeWidth={2} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid rgba(148,163,184,0.3)',
                          borderRadius: '12px',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="flex flex-col gap-2">
                  {planDistributionData.map((entry) => {
                    const pct = kpis.totalUsers > 0 ? Math.round((entry.usuarios / kpis.totalUsers) * 100) : 0;
                    return (
                      <div
                        key={entry.name}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/75 border border-slate-800"
                      >
                        <span className="inline-flex items-center gap-2 text-[12.5px] font-bold text-slate-200">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: entry.color }}
                            aria-hidden="true"
                          />
                          {entry.name}
                        </span>
                        <span className="mono text-[12.5px] font-extrabold text-white">
                          {entry.usuarios}{' '}
                          <span className="text-slate-400 font-semibold">({pct}%)</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Fila 2: Gráfica Grande de Tendencia de Activaciones por Semana / Mes */}
          <div className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-5 sm:p-6 shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="m-0 text-[16px] font-extrabold text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-sky-400" aria-hidden="true" />
                  <span>Nuevas Activaciones de Promociones</span>
                </h3>
                <p className="m-0 mt-0.5 text-[12px] text-slate-400">
                  Evolución temporal de pruebas Promo Colega (3 días) frente a suscripciones PRO pagadas
                </p>
              </div>
              <div className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 p-1">
                <button
                  type="button"
                  id="btn-chart-granularity-week"
                  onClick={() => setChartGranularity('week')}
                  className={`px-3 py-1.5 rounded-lg text-[11.5px] font-extrabold cursor-pointer transition-colors ${
                    chartGranularity === 'week'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Por Semana
                </button>
                <button
                  type="button"
                  id="btn-chart-granularity-month"
                  onClick={() => setChartGranularity('month')}
                  className={`px-3 py-1.5 rounded-lg text-[11.5px] font-extrabold cursor-pointer transition-colors ${
                    chartGranularity === 'month'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Por Mes
                </button>
              </div>
            </div>

            <div className="w-full h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={activationsSeriesData} margin={{ top: 12, right: 16, left: -10, bottom: 6 }}>
                  <defs>
                    <linearGradient id="gradProPagos" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.55} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.05} />
                    </linearGradient>
                    <linearGradient id="gradColega" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.55} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#cbd5e1', fontSize: 11.5, fontWeight: 700 }}
                    axisLine={{ stroke: 'rgba(148,163,184,0.25)' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#94a3b8', fontSize: 11.5 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid rgba(148,163,184,0.3)',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="pagos"
                    name="Planes PRO (30d/90d/1Año)"
                    stroke="#3b82f6"
                    strokeWidth={2.5}
                    fill="url(#gradProPagos)"
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="colega"
                    name="Promo Colega (3d)"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fill="url(#gradColega)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-end gap-5 text-[12px] text-slate-300">
              <span className="inline-flex items-center gap-2 font-semibold">
                <span className="w-3 h-3 rounded-full bg-blue-500" aria-hidden="true" />
                Planes PRO (30d / 90d / 1 Año)
              </span>
              <span className="inline-flex items-center gap-2 font-semibold">
                <span className="w-3 h-3 rounded-full bg-emerald-500" aria-hidden="true" />
                Promo Colega (3 días)
              </span>
            </div>
          </div>

          {/* Fila 3: Auditoría Visual Promo Colega + Desglose de Planes PRO Pagados */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Gráfica 4: Control de Uso Único Promo Colega */}
            <div className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-5 sm:p-6 shadow-md">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="m-0 text-[16px] font-extrabold text-white">
                    Seguridad Uso Único · Promo Colega (3 días)
                  </h3>
                  <p className="m-0 mt-0.5 text-[12px] text-slate-400">
                    Seguimiento de equipos con bandera permanente promo_colega_usada
                  </p>
                </div>
                <Gift className="w-5 h-5 text-emerald-400 shrink-0" aria-hidden="true" />
              </div>

              <div className="w-full h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={colleagueAuditData}
                    layout="vertical"
                    margin={{ top: 6, right: 20, left: 16, bottom: 6 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" horizontal={false} />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fill: '#94a3b8', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={132}
                      tick={{ fill: '#e2e8f0', fontSize: 11.5, fontWeight: 700 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid rgba(148,163,184,0.3)',
                        borderRadius: '12px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="cantidad" name="Equipos" radius={[0, 8, 8, 0]} maxBarSize={32} isAnimationActive={false}>
                      {colleagueAuditData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Gráfica 5: Desglose visual de Suscripciones PRO Pagadas */}
            <div className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-5 sm:p-6 shadow-md flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="m-0 text-[16px] font-extrabold text-white">
                    Desglose de Planes PRO Pagados
                  </h3>
                  <p className="m-0 mt-0.5 text-[12px] text-slate-400">
                    Volumen activo y referencia de ingresos según tarifas de lanzamiento
                  </p>
                </div>
                <Crown className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
              </div>

              <div className="flex flex-col gap-3.5">
                {[
                  {
                    label: 'Promo 30 Días PRO ($369 MXN)',
                    count: kpis.pro30,
                    amount: kpis.pro30 * 369,
                    barColor: 'bg-blue-500',
                    textColor: 'text-blue-300',
                  },
                  {
                    label: 'Plan 90 Días PRO ($989 MXN)',
                    count: kpis.pro90,
                    amount: kpis.pro90 * 989,
                    barColor: 'bg-violet-500',
                    textColor: 'text-violet-300',
                  },
                  {
                    label: 'Plan 1 Año PRO ($1,799 MXN)',
                    count: kpis.pro365,
                    amount: kpis.pro365 * 1799,
                    barColor: 'bg-amber-500',
                    textColor: 'text-amber-300',
                  },
                ].map((row) => {
                  const pct =
                    kpis.totalProPaid > 0 ? Math.round((row.count / kpis.totalProPaid) * 100) : 0;
                  return (
                    <div
                      key={row.label}
                      className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[12.5px] font-bold">
                        <span className="text-slate-100">{row.label}</span>
                        <span className={`mono font-extrabold ${row.textColor}`}>
                          {row.count} activo(s) · ${row.amount.toLocaleString('es-MX')} MXN
                        </span>
                      </div>
                      <div className="mt-2 h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${row.barColor} transition-all duration-300`}
                          style={{ width: `${Math.max(row.count > 0 ? 6 : 0, pct)}%` }}
                        />
                      </div>
                      <div className="mt-1 text-right text-[11px] text-slate-400 mono">
                        {pct}% de los planes PRO pagados
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Fila 4: Cotizaciones generadas por mes y Materiales más utilizados (Recharts) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Gráfica 6: Cotizaciones generadas por mes */}
            <div
              id="admin-chart-cotizaciones-mes"
              className="rounded-2xl border border-sky-500/35 bg-slate-900/95 p-5 sm:p-6 shadow-md"
            >
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="m-0 text-[16px] font-extrabold text-white">
                    Cotizaciones generadas por mes
                  </h3>
                  <p className="m-0 mt-0.5 text-[12px] text-slate-400">
                    Volumen mensual de cotizaciones emitidas en los últimos 6 meses
                  </p>
                </div>
                <BarChart3 className="w-5 h-5 text-sky-400 shrink-0" aria-hidden="true" />
              </div>

              <div className="w-full h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={monthlyQuotesChartData}
                    margin={{ top: 10, right: 16, left: -10, bottom: 6 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                    <XAxis
                      dataKey="mes"
                      tick={{ fill: '#cbd5e1', fontSize: 11.5, fontWeight: 700 }}
                      axisLine={{ stroke: 'rgba(148,163,184,0.25)' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: '#94a3b8', fontSize: 11.5 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(56,189,248,0.10)' }}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid rgba(56,189,248,0.45)',
                        borderRadius: '12px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                      labelStyle={{ color: '#f8fafc', fontWeight: 700, marginBottom: '2px' }}
                      itemStyle={{ color: '#7dd3fc', fontWeight: 600 }}
                      formatter={(value, name) =>
                        name === 'montoTotal'
                          ? [`$${Number(value || 0).toLocaleString('es-MX')} MXN`, 'Monto acumulado']
                          : [Number(value || 0), 'Cotizaciones']
                      }
                    />
                    <Bar
                      dataKey="cotizaciones"
                      name="Cotizaciones"
                      fill="#38bdf8"
                      radius={[8, 8, 0, 0]}
                      maxBarSize={40}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-300">
                <span>
                  Total últimos 6 meses:{' '}
                  <strong className="mono text-sky-300">
                    {monthlyQuotesChartData.reduce((a, b) => a + b.cotizaciones, 0)} cotizaciones
                  </strong>
                </span>
                <span className="mono text-emerald-300 font-bold">
                  $
                  {monthlyQuotesChartData
                    .reduce((a, b) => a + b.montoTotal, 0)
                    .toLocaleString('es-MX')}{' '}
                  MXN
                </span>
              </div>
            </div>

            {/* Gráfica 7: Materiales más utilizados */}
            <div
              id="admin-chart-materiales-top"
              className="rounded-2xl border border-emerald-500/35 bg-slate-900/95 p-5 sm:p-6 shadow-md"
            >
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="m-0 text-[16px] font-extrabold text-white">
                    Materiales más utilizados
                  </h3>
                  <p className="m-0 mt-0.5 text-[12px] text-slate-400">
                    Perfiles y líneas con mayor demanda en cotizaciones, despieces e inventario
                  </p>
                </div>
                <TrendingUp className="w-5 h-5 text-emerald-400 shrink-0" aria-hidden="true" />
              </div>

              {topMaterialsChartData.length === 0 ? (
                <div className="h-[260px] flex flex-col items-center justify-center text-center px-4 rounded-xl border border-dashed border-slate-700 bg-slate-950/60">
                  <p className="m-0 text-[13px] font-bold text-slate-300">
                    Sin materiales registrados todavía
                  </p>
                  <p className="m-0 mt-1 text-[11.5px] text-slate-400">
                    Al generar cotizaciones o registrar existencias en Mi Inventario, verás aquí el ranking en tiempo real.
                  </p>
                </div>
              ) : (
                <div className="w-full h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={topMaterialsChartData}
                      layout="vertical"
                      margin={{ top: 6, right: 20, left: 10, bottom: 6 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(148,163,184,0.16)"
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fill: '#94a3b8', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="nombre"
                        width={136}
                        tick={{ fill: '#e2e8f0', fontSize: 11, fontWeight: 700 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(16,185,129,0.12)' }}
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid rgba(16,185,129,0.45)',
                          borderRadius: '12px',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                        labelStyle={{ color: '#f8fafc', fontWeight: 700, marginBottom: '2px' }}
                        itemStyle={{ color: '#6ee7b7', fontWeight: 600 }}
                        formatter={(value) => [Number(value || 0), 'Usos / partidas']}
                      />
                      <Bar
                        dataKey="usos"
                        name="Usos"
                        radius={[0, 8, 8, 0]}
                        maxBarSize={26}
                        isAnimationActive={false}
                      >
                        {topMaterialsChartData.map((entry, idx) => {
                          const palette = [
                            '#10b981',
                            '#38bdf8',
                            '#6366f1',
                            '#f59e0b',
                            '#14b8a6',
                            '#ec4899',
                            '#8b5cf6',
                            '#06b6d4',
                          ];
                          return <Cell key={entry.nombre} fill={palette[idx % palette.length]} />;
                        })}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Fila 5: Gráfica de Pastel de Materiales más utilizados desde Historial (Recharts PieChart) */}
          <div
            id="admin-historial-materials-pie-section"
            className="rounded-2xl border border-cyan-500/35 bg-slate-900/95 p-5 sm:p-6 shadow-md"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="m-0 text-[16px] font-extrabold text-white">
                  Materiales más usados del historial
                </h3>
                <p className="m-0 mt-0.5 text-[12px] text-slate-400">
                  Distribución proporcional de líneas y acabados registrados en el historial de cotizaciones
                </p>
              </div>
              <PieChartIcon className="w-5 h-5 text-cyan-400 shrink-0" aria-hidden="true" />
            </div>

            {historialMaterialsPieData.length === 0 ? (
              <div className="h-[240px] flex flex-col items-center justify-center text-center px-4 rounded-xl border border-dashed border-slate-700 bg-slate-950/60">
                <p className="m-0 text-[13px] font-bold text-slate-300">
                  Aún no hay materiales en el historial de cotizaciones
                </p>
                <p className="m-0 mt-1 text-[11.5px] text-slate-400">
                  Cuando guardes o emitas cotizaciones en el historial, verás aquí el pastel de líneas y acabados más frecuentes.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                <div className="lg:col-span-5 w-full h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={historialMaterialsPieData}
                        dataKey="cantidadTotal"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={96}
                        paddingAngle={3}
                        isAnimationActive={false}
                      >
                        {historialMaterialsPieData.map((slice) => (
                          <Cell
                            key={slice.key}
                            fill={slice.fill}
                            stroke="rgba(15,23,42,0.88)"
                            strokeWidth={2}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid rgba(56,189,248,0.45)',
                          borderRadius: '12px',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                        itemStyle={{ color: '#e2e8f0', fontWeight: 700 }}
                        formatter={(value, _name, item) => {
                          const payload = item?.payload as { registros?: number; porcentaje?: number } | undefined;
                          const regs = payload?.registros ?? 0;
                          const pct = payload?.porcentaje ?? 0;
                          return [
                            `${Number(value || 0)} pzas (${pct}% · ${regs} ${regs === 1 ? 'cot.' : 'cots.'})`,
                            'Frecuencia',
                          ];
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="lg:col-span-7 flex flex-col gap-2">
                  {historialMaterialsPieData.map((slice) => (
                    <div
                      key={slice.key}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-950/75 border border-slate-800"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: slice.fill }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-bold text-slate-100 truncate">
                            {slice.name}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {slice.registros} {slice.registros === 1 ? 'registro' : 'registros'} en historial
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="mono text-[13px] font-extrabold text-white">
                          {slice.cantidadTotal} pzas
                        </span>
                        <span className="mono ml-2 text-[12px] font-bold text-cyan-300">
                          ({slice.porcentaje}%)
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Gráfica Geográfica: Usuarios por Estado (Normalizados + Sin estado asignado = 100%) */}
          <div
            id="admin-chart-usuarios-por-estado"
            className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-5 sm:p-6 shadow-md"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="m-0 text-[16px] font-extrabold text-white flex items-center gap-2">
                  <MapPin className="w-4.5 h-4.5 text-sky-400 shrink-0" aria-hidden="true" />
                  <span>Usuarios por Estado (Auditoría Geográfica 100%)</span>
                </h3>
                <p className="m-0 mt-0.5 text-[12px] text-slate-400">
                  Normaliza CDMX/Ciudad de México, Edomex/Estado de México, mayúsculas y acentos · Incluye explícitamente{' '}
                  <strong className="text-amber-300">{SIN_ESTADO_LABEL}</strong>
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 text-[11.5px] font-extrabold mono">
                {workshopsByEstado.assignedCount} con estado + {workshopsByEstado.unassignedCount}{' '}
                sin estado = {workshopsByEstado.totalUsers}
              </span>
            </div>

            {workshopsByEstado.totalUsers === 0 ? (
              <div className="py-8 text-center text-slate-400 text-[13px]">
                Aún no hay usuarios registrados para auditar por estado.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-7 w-full" style={{ height: Math.max(240, Math.min(460, workshopsByEstado.rows.length * 34 + 40)) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={workshopsByEstado.rows}
                      layout="vertical"
                      margin={{ top: 6, right: 20, left: 10, bottom: 6 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" horizontal={false} />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fill: '#94a3b8', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="label"
                        width={145}
                        tick={{ fill: '#e2e8f0', fontSize: 11.5, fontWeight: 700 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid rgba(148,163,184,0.3)',
                          borderRadius: '12px',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                        formatter={(value, _name, item) => {
                          const pctVal = (item?.payload as { percentage?: number } | undefined)?.percentage ?? 0;
                          return [`${Number(value || 0)} usuarios (${pctVal}%)`, 'Registrados'];
                        }}
                      />
                      <Bar dataKey="count" name="Usuarios" radius={[0, 6, 6, 0]} maxBarSize={22} isAnimationActive={false}>
                        {workshopsByEstado.rows.map((entry) => (
                          <Cell
                            key={entry.key}
                            fill={entry.isUnassigned ? '#f59e0b' : '#38bdf8'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="lg:col-span-5 flex flex-col gap-1.5 max-h-[380px] overflow-y-auto pr-1">
                  {workshopsByEstado.rows.map((row) => (
                    <div
                      key={row.key}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
                        row.isUnassigned
                          ? 'bg-amber-950/35 border-amber-500/45'
                          : 'bg-slate-950/75 border-slate-800'
                      }`}
                    >
                      <span
                        className={`text-[12px] font-bold truncate ${
                          row.isUnassigned ? 'text-amber-200' : 'text-slate-100'
                        }`}
                      >
                        {row.label}
                      </span>
                      <span className="mono text-[12px] font-extrabold text-white shrink-0">
                        {row.count}{' '}
                        <span className="text-slate-400 font-semibold">({row.percentage}%)</span>
                      </span>
                    </div>
                  ))}
                  <div className="mt-1 flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-[12px] font-extrabold text-emerald-200">
                    <span>Total verificado</span>
                    <span className="mono">
                      {workshopsByEstado.rows.reduce((sum, r) => sum + r.count, 0)} /{' '}
                      {workshopsByEstado.totalUsers} (100%)
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: GENERADOR DE CLAVES Y LICENCIAS ==================== */}
      {activeTab === 'claves' && (
        <div className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 sm:p-6 shadow-md max-w-3xl pb-8">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="m-0 text-[17px] font-extrabold text-white">
                Generador de Claves de Activación PRO
              </h2>
              <p className="m-0 mt-1 text-[12.5px] text-slate-400">
                Pega el mensaje de solicitud de WhatsApp en 1 clic, genera la clave o actívala en la nube.
              </p>
            </div>
          </div>

          {/* Barra rápida: Pegar 1 Clic (genera, copia y guarda) + Limpiar */}
          <div className="mt-4 p-3 rounded-xl border border-emerald-500/40 bg-emerald-950/30 flex flex-wrap items-center gap-2">
            <button
              type="button"
              id="btn-admin-paste-generate"
              onClick={() => void handleOneClickClipboardPaste(true)}
              className="flex-1 min-w-[210px] min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[12.5px] inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              <ClipboardPaste className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Pegar mensaje y Generar Clave (1 Clic)</span>
            </button>
            <button
              type="button"
              id="btn-admin-clear-key"
              onClick={handleClearKeyForm}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 font-bold text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Limpiar</span>
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11.5px] font-bold text-slate-300 mb-1">
                Nombre del cliente / Taller *
              </label>
              <input
                type="text"
                id="inp-admin-cliente"
                value={clienteNombre}
                onChange={(e) => {
                  setClienteNombre(e.target.value);
                  refreshKeyPreview(targetDevice, planIdx, parsedCustomDays, e.target.value, clienteTelefono);
                }}
                placeholder="Ej. Taller Hermanos López"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-bold text-slate-300 mb-1">
                Teléfono WhatsApp *
              </label>
              <input
                type="tel"
                id="inp-admin-tel"
                inputMode="numeric"
                value={clienteTelefono}
                onChange={(e) => {
                  const formatted = formatMxPhoneDashed(e.target.value);
                  setClienteTelefono(formatted);
                  refreshKeyPreview(targetDevice, planIdx, parsedCustomDays, clienteNombre, formatted);
                }}
                placeholder={phonePlaceholder}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white mono text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-bold text-slate-300 mb-1">
                ID de Equipo destino
              </label>
              <input
                type="text"
                id="inp-admin-device"
                value={targetDevice}
                onChange={(e) => {
                  const upper = e.target.value.toUpperCase();
                  setTargetDevice(upper);
                  refreshKeyPreview(upper, planIdx, parsedCustomDays, clienteNombre, clienteTelefono);
                }}
                placeholder="ALM-XXXX"
                className="mono w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-sky-300 font-bold text-[13.5px]"
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-bold text-slate-300 mb-1">
                Días exactos de reposición (opcional)
              </label>
              <input
                type="number"
                min={1}
                max={3650}
                value={customDaysStr}
                onChange={(e) => {
                  setCustomDaysStr(e.target.value);
                  const d = e.target.value.trim()
                    ? Math.max(1, Math.min(3650, Math.round(Number(e.target.value) || 0)))
                    : null;
                  refreshKeyPreview(targetDevice, planIdx, d, clienteNombre, clienteTelefono);
                }}
                placeholder="Dejar vacío para usar plan"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
              />
            </div>
          </div>

          <div className="mt-4">
            <span className="block text-[11.5px] font-bold text-slate-300 mb-1.5">
              Plan a otorgar
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PLANS.map((p) => (
                <button
                  key={p.idx}
                  type="button"
                  onClick={() => {
                    setPlanIdx(p.idx);
                    setCustomDaysStr('');
                    refreshKeyPreview(targetDevice, p.idx, null, clienteNombre, clienteTelefono);
                  }}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-[12px] font-extrabold cursor-pointer transition-all ${
                    !parsedCustomDays && planIdx === p.idx
                      ? 'border-blue-400 bg-blue-600 text-white'
                      : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Panel Destacado Verde de Envío Rápido en 2 Mensajes */}
          {generatedKey && (() => {
            const activePlan = PLANS.find((p) => p.idx === planIdx) || PLANS[0];
            const diasVal = parsedCustomDays ?? activePlan.days;
            const planLabelVal = parsedCustomDays ? `Reposición ${parsedCustomDays} días` : activePlan.label;
            const planCodeVal = parsedCustomDays ? `D${parsedCustomDays}` : activePlan.code;
            const cleanDev = normalizeDeviceIdInput(targetDevice, deviceId);
            const welcomeText = buildAdminWelcomeMessage({
              cliente: clienteNombre || 'Colega',
              deviceId: cleanDev,
              planCode: planCodeVal,
              planLabel: planLabelVal,
              dias: diasVal,
            });
            return (
              <div
                id="admin-quick-send-panel"
                className="mt-4 p-4 rounded-2xl border-2 border-emerald-400/60 bg-emerald-950/45 flex flex-col gap-3 shadow-lg"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="block text-[10.5px] uppercase tracking-wider font-black text-emerald-300">
                      ✅ Envío Rápido WhatsApp (2 Mensajes)
                    </span>
                    <strong className="mono text-[18px] text-white tracking-wider">
                      {generatedKey}
                    </strong>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold mono">
                    {cleanDev} · {planLabelVal}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      id="btn-admin-wa-welcome"
                      onClick={() => openWhatsappLink(clienteTelefono, welcomeText)}
                      className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>1. Enviar Bienvenida a WhatsApp</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(welcomeText).catch(() => {});
                        onShowToast('Mensaje de bienvenida copiado', true);
                      }}
                      aria-label="Copiar bienvenida"
                      className="min-w-[42px] min-h-[44px] rounded-xl border border-emerald-400/50 bg-emerald-900/60 hover:bg-emerald-800 text-emerald-100 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Copy className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      id="btn-admin-wa-key-only"
                      onClick={() => openWhatsappLink(clienteTelefono, generatedKey)}
                      className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-teal-400 hover:bg-teal-300 text-slate-950 font-black text-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>2. Enviar Clave Sola a WhatsApp</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(generatedKey).catch(() => {});
                        onShowToast(`Clave sola ${generatedKey} copiada`, true);
                      }}
                      aria-label="Copiar clave sola"
                      className="min-w-[42px] min-h-[44px] rounded-xl border border-teal-400/50 bg-teal-900/60 hover:bg-teal-800 text-teal-100 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Copy className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="mt-4 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              id="btn-admin-activate-cloud-trigger"
              onClick={() => {
                if (!clienteNombre.trim() || clienteTelefono.replace(/\D/g, '').length === 0) {
                  onShowToast('Escribe el nombre y teléfono del cliente para activar');
                  return;
                }
                const cleanTarget = normalizeDeviceIdInput(targetDevice, deviceId);
                if (!cleanTarget) {
                  onShowToast('Escribe el ID de Equipo destino');
                  return;
                }
                setConfirmDirectCloudOpen(true);
              }}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-[13px] cursor-pointer shadow-md"
            >
              Activar Directo en la Nube
            </button>
          </div>

          {/* Sección dedicada: Planes PRO Permanentes sin costo (Pruebas / Cortesías — $0 MXN) */}
          <div
            id="admin-permanent-test-pro-section"
            className="mt-6 pt-5 border-t border-slate-700/80"
          >
            <div className="rounded-2xl border border-violet-400/45 bg-violet-950/25 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-[10.5px] font-black uppercase tracking-wider text-violet-300">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    Pruebas Internas / Cortesías ($0 MXN)
                  </span>
                  <h3 className="m-0 mt-0.5 text-[15.5px] font-extrabold text-white">
                    Planes PRO Permanentes sin costo
                  </h3>
                  <p className="m-0 mt-1 text-[12px] text-slate-300 leading-snug">
                    Activa acceso PRO permanente (<span className="mono font-bold text-violet-200">tipo: prueba_gratis</span>) por ID de Equipo para tus pruebas o cortesías. Nunca suma a ventas, ingresos ni a Conversión a PRO Pagado.
                  </p>
                </div>
                {kpis.pruebasGratis > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-violet-500/20 border border-violet-400/40 text-violet-200 text-[11px] font-extrabold mono shrink-0">
                    {kpis.pruebasGratis} cortesía(s) activa(s)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="inp-admin-perm-device" className="block text-[11.5px] font-bold text-slate-300 mb-1">
                    ID de Equipo destino *
                  </label>
                  <input
                    id="inp-admin-perm-device"
                    type="text"
                    value={permTestDeviceId}
                    onChange={(e) => setPermTestDeviceId(e.target.value.toUpperCase())}
                    placeholder="ALM-XXXX"
                    className="mono w-full min-h-[42px] px-3 py-2 rounded-xl border border-violet-400/40 bg-slate-950 text-violet-200 font-bold text-[13.5px]"
                  />
                </div>
                <div>
                  <label htmlFor="inp-admin-perm-cliente" className="block text-[11.5px] font-bold text-slate-300 mb-1">
                    Nota / Etiqueta (opcional)
                  </label>
                  <input
                    id="inp-admin-perm-cliente"
                    type="text"
                    value={permTestLabel}
                    onChange={(e) => setPermTestLabel(e.target.value)}
                    placeholder="Ej. Teléfono de pruebas / Cortesía"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
                  />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  id="btn-admin-activate-perm-test"
                  disabled={permTestBusy}
                  onClick={() => void handleActivatePermanentTestPro()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-[13px] inline-flex items-center justify-center gap-2 cursor-pointer shadow-md disabled:opacity-60"
                >
                  <Crown className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{permTestBusy ? 'Activando...' : 'Activar PRO Permanente ($0 MXN)'}</span>
                </button>

                {permTestGeneratedKey && (
                  <div
                    id="admin-perm-test-key-result"
                    className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-violet-400/50 bg-slate-950/90 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="block text-[10px] font-bold uppercase text-violet-300">
                        Clave Permanente ($0 · prueba_gratis)
                      </span>
                      <strong className="mono text-[13.5px] text-white">{permTestGeneratedKey}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(permTestGeneratedKey).catch(() => {});
                        onShowToast(`Clave permanente ${permTestGeneratedKey} copiada`, true);
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg bg-violet-600/30 hover:bg-violet-600/50 border border-violet-400/50 text-violet-100 text-[11px] font-bold cursor-pointer"
                    >
                      Copiar
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: REFERIDOS ==================== */}
      {activeTab === 'referidos' && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="rounded-2xl border border-emerald-500/35 bg-slate-900/95 p-4">
              <span className="text-[11px] uppercase tracking-wider font-bold text-emerald-300">
                Total Referidos Registrados
              </span>
              <div className="mt-1 mono text-[28px] font-extrabold text-white">
                {referralHistory.length}
              </div>
            </div>
            <div className="rounded-2xl border border-sky-500/35 bg-slate-900/95 p-4">
              <span className="text-[11px] uppercase tracking-wider font-bold text-sky-300">
                Colegas Referidores Únicos
              </span>
              <div className="mt-1 mono text-[28px] font-extrabold text-white">
                {uniqueReferrersCount}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 sm:p-5">
            <h2 className="m-0 text-[15px] font-extrabold text-white">
              Registrar Referido Manualmente
            </h2>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                value={manualReferrerId}
                onChange={(e) => setManualReferrerId(e.target.value.toUpperCase())}
                placeholder="ID Referidor (ej. ALM-1A2B)"
                className="mono min-h-[40px] px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white text-[12.5px]"
              />
              <input
                type="text"
                value={manualReferredId}
                onChange={(e) => setManualReferredId(e.target.value.toUpperCase())}
                placeholder="ID Nuevo Cliente"
                className="mono min-h-[40px] px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white text-[12.5px]"
              />
              <input
                type="text"
                value={manualReferredName}
                onChange={(e) => setManualReferredName(e.target.value)}
                placeholder="Nombre del cliente"
                className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white text-[12.5px]"
              />
              <select
                value={manualPlanCode}
                onChange={(e) => setManualPlanCode(e.target.value as 'M' | 'Q' | 'A' | 'G')}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white text-[12.5px]"
              >
                <option value="M">Promo 30 Días ($369 MXN)</option>
                <option value="Q">Plan 90 Días ($989 MXN)</option>
                <option value="A">Plan 1 Año ($1,799 MXN)</option>
                <option value="G">Promo Colega 3 días ($0)</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!manualReferrerId.trim() || !manualReferredId.trim()) {
                  onShowToast('Ingresa el ID del referidor y el ID del cliente referido');
                  return;
                }
                const metaMap = {
                  M: { label: 'Promo 30 Días PRO', amount: '$369 MXN' },
                  Q: { label: 'Plan 90 Días PRO', amount: '$989 MXN' },
                  A: { label: 'Plan 1 Año PRO', amount: '$1,799 MXN' },
                  G: { label: 'Promo Colega 3 días', amount: '$0 MXN' },
                };
                onAddReferralRecord({
                  referrerId: manualReferrerId.trim(),
                  referredDeviceId: manualReferredId.trim(),
                  referredName: manualReferredName.trim(),
                  planCode: manualPlanCode,
                  planLabel: metaMap[manualPlanCode].label,
                  amountLabel: metaMap[manualPlanCode].amount,
                });
                setManualReferrerId('');
                setManualReferredId('');
                setManualReferredName('');
                onShowToast('Referido registrado en el historial', true);
              }}
              className="mt-3 min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-[12.5px] cursor-pointer"
            >
              Guardar Registro de Referido
            </button>
          </div>

          <div className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 mb-3">
              <h3 className="m-0 text-[15px] font-extrabold text-white">
                Historial de Referidos ({filteredReferrals.length})
              </h3>
              <input
                type="text"
                value={refSearch}
                onChange={(e) => setRefSearch(e.target.value)}
                placeholder="Filtrar por ID o nombre..."
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-950 text-white text-[12.5px] w-full sm:w-[260px]"
              />
            </div>

            {filteredReferrals.length === 0 ? (
              <p className="text-[13px] text-slate-400 text-center py-6 m-0">
                Aún no hay referidos registrados.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {filteredReferrals.map((ref) => (
                  <div
                    key={ref.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-bold text-white">
                        Colega <span className="mono text-emerald-300">{ref.referrerId}</span> → Cliente{' '}
                        <span className="mono text-sky-300">{ref.referredDeviceId}</span>
                        {ref.referredName ? ` (${ref.referredName})` : ''}
                      </div>
                      <div className="text-[11.5px] text-slate-400 mt-0.5">
                        {ref.planLabel} {ref.amountLabel ? `· ${ref.amountLabel}` : ''} ·{' '}
                        <span className="mono">{formatDateTimeExact(ref.createdAt)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteReferralRecord(ref.id)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 text-red-200 text-[11.5px] font-bold cursor-pointer"
                    >
                      Eliminar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: HERRAMIENTAS, RESPALDO Y PUBLICACIÓN ==================== */}
      {activeTab === 'herramientas' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {/* Respaldo completo y Fórmulas */}
          <CollapsibleAccordion
            id="acc-admin-herramientas-respaldo"
            title="💾 Respaldo JSON, Fórmulas y Publicación"
            summary={`Respaldo total, ${formulas.length} fórmulas, exportación Cloudflare Pages y WhatsApp de sugerencias`}
            open={accHerramientasRespaldoOpen}
            onToggle={() => setAccHerramientasRespaldoOpen((v) => !v)}
            tone="dark"
          >
            <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExportBackupJson}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-[12.5px] cursor-pointer"
              >
                Exportar Respaldo JSON
              </button>
              <button
                type="button"
                onClick={() => importBackupRef.current?.click()}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-white font-bold text-[12.5px] cursor-pointer"
              >
                Restaurar Respaldo JSON
              </button>
              <input
                ref={importBackupRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportBackupFile(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={handleExportFormulasJson}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-white font-bold text-[12.5px] cursor-pointer"
              >
                Exportar Fórmulas ({formulas.length})
              </button>
              <button
                type="button"
                onClick={() => importFormulasRef.current?.click()}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-white font-bold text-[12.5px] cursor-pointer"
              >
                Importar Fórmulas JSON
              </button>
              <input
                ref={importFormulasRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportFormulasFile(f);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="pt-3 mt-1 border-t border-slate-800 flex flex-col gap-2">
              <h3 className="m-0 text-[13.5px] font-extrabold text-white">
                Publicación Cloudflare Pages / HTML
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={downloadingHtml}
                  onClick={() => void handleDownloadStandaloneHtml()}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-emerald-500/45 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-100 font-bold text-[12.5px] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  {downloadingHtml ? 'Generando...' : 'Descargar index.html'}
                </button>
                <button
                  type="button"
                  disabled={downloadingZip}
                  onClick={() => void handleDownloadCloudflareZip()}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-sky-500/45 bg-sky-600/20 hover:bg-sky-600/30 text-sky-100 font-bold text-[12.5px] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  {downloadingZip ? 'Empaquetando...' : 'Descargar Cloudflare ZIP'}
                </button>
              </div>
            </div>

            <div className="pt-3 mt-1 border-t border-slate-800">
              <label className="block text-[12.5px] font-extrabold text-white mb-1.5">
                WhatsApp para Sugerencias (10 dígitos)
              </label>
              <div className="flex gap-2">
                <input
                  type="tel"
                  value={waSugerenciasInput}
                  onChange={(e) => {
                    setWaSugerenciasInput(e.target.value);
                    setWaSugerenciasError('');
                  }}
                  placeholder={phonePlaceholder.replace(/-/g, '')}
                  className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!waSugerenciasInput.trim()) {
                      onSaveSugerenciasWhatsapp('');
                      setWaSugerenciasError('');
                      onShowToast('WhatsApp de sugerencias limpiado');
                      return;
                    }
                    const check = validateWhatsappNumber(waSugerenciasInput);
                    if (!check.valid) {
                      setWaSugerenciasError(check.error || 'Número inválido');
                      return;
                    }
                    onSaveSugerenciasWhatsapp(check.digits);
                    setWaSugerenciasError('');
                    onShowToast('Número de WhatsApp guardado', true);
                  }}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-[12.5px] cursor-pointer"
                >
                  Guardar
                </button>
              </div>
              {waSugerenciasError && (
                <p className="m-0 mt-1 text-[11.5px] text-red-400 font-semibold">
                  {waSugerenciasError}
                </p>
              )}
            </div>

            {/* Zona de mantenimiento: Reiniciar contadores estadísticos a 0 (con confirmación de seguridad) */}
            <div className="pt-3 mt-1 border-t border-slate-800">
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/5 p-3 flex flex-col gap-2">
                <div className="text-[12px] font-extrabold text-amber-200 flex items-center gap-1.5">
                  <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Reinicio de contadores del panel</span>
                </div>
                <p className="m-0 text-[11.5px] text-slate-300 leading-snug">
                  Reinicia la línea base de métricas estadísticas en este panel a 0 sin borrar datos de tus clientes en Firestore.
                </p>
                {!confirmResetCounters ? (
                  <button
                    type="button"
                    id="btn-admin-reset-counters"
                    onClick={() => setConfirmResetCounters(true)}
                    className="self-start min-h-[38px] px-3.5 py-1.5 rounded-xl border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 text-amber-100 font-bold text-[12px] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reiniciar contadores a 0</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-500/50 bg-rose-950/60 px-3 py-2">
                    <span className="text-[11.5px] font-bold text-rose-100">
                      ¿Confirmas poner todos los contadores en 0?
                    </span>
                    <button
                      type="button"
                      id="btn-admin-reset-counters-confirm"
                      onClick={handleConfirmResetCounters}
                      className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-[11.5px] cursor-pointer border-0"
                    >
                      Sí, reiniciar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetCounters(false)}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11.5px] cursor-pointer border border-slate-600"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            </div>
            </div>
          </CollapsibleAccordion>

          {/* Galería Antes y Después */}
          <CollapsibleAccordion
            id="acc-admin-galeria-antes-despues"
            title={`🖼️ Galería Antes y Después (${trabajosAntesDespues.length})`}
            summary="Publica o elimina fotografías de trabajos reales aprobados para la galería"
            open={accGaleriaAntesDespuesOpen}
            onToggle={() => setAccGaleriaAntesDespuesOpen((v) => !v)}
            tone="dark"
          >
            <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={adTitulo}
                onChange={(e) => setAdTitulo(e.target.value)}
                placeholder="Título del trabajo"
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-950 text-white text-[12.5px]"
              />
              <input
                type="text"
                value={adLinea}
                onChange={(e) => setAdLinea(e.target.value)}
                placeholder='Línea (ej. Línea Nacional 3")'
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-950 text-white text-[12.5px]"
              />
            </div>
            <textarea
              value={adDesc}
              onChange={(e) => setAdDesc(e.target.value)}
              rows={2}
              placeholder="Descripción breve del trabajo instalado..."
              className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white text-[12.5px]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => adminAntesRef.current?.click()}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-600 bg-slate-800 text-slate-200 text-[12px] font-bold cursor-pointer"
              >
                {adAntesUrl ? '✓ Foto Antes cargada' : 'Subir Foto Antes'}
              </button>
              <button
                type="button"
                onClick={() => adminDespuesRef.current?.click()}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-600 bg-slate-800 text-slate-200 text-[12px] font-bold cursor-pointer"
              >
                {adDespuesUrl ? '✓ Foto Después cargada' : 'Subir Foto Después'}
              </button>
              <input
                ref={adminAntesRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const url = await compressImageToDataUrl(f, 600, 0.78).catch(() => '');
                    if (url) setAdAntesUrl(url);
                  }
                  e.target.value = '';
                }}
              />
              <input
                ref={adminDespuesRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const url = await compressImageToDataUrl(f, 600, 0.78).catch(() => '');
                    if (url) setAdDespuesUrl(url);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => {
                  if (!adTitulo.trim()) {
                    onShowToast('Escribe el título del trabajo antes de publicar');
                    return;
                  }
                  onPublishTrabajoAprobado({
                    titulo: adTitulo.trim(),
                    descripcion: adDesc.trim() || 'Trabajo aprobado de taller.',
                    lineaNombre: adLinea.trim() || 'Aluminio',
                    antesImgUrl: adAntesUrl || undefined,
                    despuesImgUrl: adDespuesUrl || undefined,
                  });
                  setAdTitulo('');
                  setAdDesc('');
                  setAdAntesUrl('');
                  setAdDespuesUrl('');
                  onShowToast('Trabajo publicado en Galería', true);
                }}
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[12px] font-extrabold cursor-pointer ml-auto"
              >
                Publicar Trabajo
              </button>
            </div>

            <div className="mt-1 max-h-[220px] overflow-y-auto flex flex-col gap-2 pr-1">
              {trabajosAntesDespues.map((t) => (
                <div
                  key={t.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <strong className="block text-[12.5px] text-white truncate">{t.titulo}</strong>
                    <span className="block text-[11px] text-slate-400 truncate">
                      {t.lineaNombre} · {t.fecha}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteTrabajoAprobado(t.id)}
                    className="min-h-[30px] px-2.5 py-1 rounded-lg bg-red-500/15 border border-red-500/40 text-red-200 text-[11px] font-bold cursor-pointer shrink-0"
                  >
                    Quitar
                  </button>
                </div>
              ))}
            </div>
            </div>
          </CollapsibleAccordion>
        </div>
      )}

      {/* ==================== TAB 5: GESTIÓN DE VIDEO TUTORIALES (FIRESTORE) ==================== */}
      {activeTab === 'videos' && (
        <div id="admin-tab-videos-content" className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 text-[15px] font-extrabold text-white flex items-center gap-2">
                <Video className="w-4 h-4 text-sky-400" aria-hidden="true" />
                <span>{vidEditingId ? 'Editar Video Tutorial' : 'Publicar Video Tutorial'}</span>
              </h2>
              {vidEditingId && (
                <button
                  type="button"
                  onClick={() => {
                    setVidEditingId(null);
                    setVidTitle('');
                    setVidDesc('');
                    setVidUrl('');
                  }}
                  className="text-[11.5px] font-bold text-slate-300 underline cursor-pointer bg-transparent border-0"
                >
                  Cancelar edición
                </button>
              )}
            </div>
            <p className="m-0 text-[12px] text-slate-400 leading-snug">
              Los videos publicados aquí se sincronizan en tiempo real con Firestore (<span className="mono">tutorial_videos</span>) para todos los usuarios.
            </p>

            <div>
              <label htmlFor="admin-vid-title" className="block text-[11.5px] font-bold text-slate-300 mb-1">
                Título del video *
              </label>
              <input
                id="admin-vid-title"
                type="text"
                value={vidTitle}
                onChange={(e) => setVidTitle(e.target.value)}
                placeholder="Ej. Cómo cotizar una ventana 3 pulgadas"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
              />
            </div>

            <div>
              <label htmlFor="admin-vid-category" className="block text-[11.5px] font-bold text-slate-300 mb-1">
                Categoría *
              </label>
              <select
                id="admin-vid-category"
                value={vidCategory}
                onChange={(e) => setVidCategory(e.target.value as TutorialVideoCategoryId)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
              >
                {TUTORIAL_VIDEO_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="admin-vid-url" className="block text-[11.5px] font-bold text-slate-300 mb-1">
                Enlace de YouTube, Vimeo, Google Drive o MP4 *
              </label>
              <input
                id="admin-vid-url"
                type="url"
                value={vidUrl}
                onChange={(e) => setVidUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
              />
              {vidUrl.trim() && (
                <div className="mt-1 text-[11px] font-bold">
                  {parseTutorialVideoUrl(vidUrl).valid ? (
                    <span className="text-emerald-400">
                      ✓ Fuente válida detectada ({parseTutorialVideoUrl(vidUrl).provider.toUpperCase()})
                    </span>
                  ) : (
                    <span className="text-rose-400">
                      ✕ Ingresa un enlace válido de YouTube, Vimeo, Google Drive o archivo MP4/WebM
                    </span>
                  )}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="admin-vid-desc" className="block text-[11.5px] font-bold text-slate-300 mb-1">
                Descripción breve
              </label>
              <textarea
                id="admin-vid-desc"
                rows={2}
                value={vidDesc}
                onChange={(e) => setVidDesc(e.target.value)}
                placeholder="Resumen práctico de lo que aprenderá el aluminero..."
                className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white text-[12.5px]"
              />
            </div>

            <button
              type="button"
              id="btn-admin-save-video"
              disabled={vidSaving}
              onClick={async () => {
                if (!vidTitle.trim()) {
                  onShowToast('Escribe el título del video tutorial');
                  return;
                }
                const parsed = parseTutorialVideoUrl(vidUrl);
                if (!parsed.valid) {
                  onShowToast('Ingresa una URL válida de YouTube, Vimeo, Google Drive o MP4');
                  return;
                }
                setVidSaving(true);
                try {
                  const id = vidEditingId || `vid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                  const nextItem: TutorialVideoItem = {
                    id,
                    titulo: vidTitle.trim(),
                    descripcion: vidDesc.trim(),
                    categoria: vidCategory,
                    url: vidUrl.trim(),
                    orden: adminVideos.length + 1,
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                  };
                  const ok = await saveTutorialVideoCloud(nextItem);
                  setAdminVideos((prev) => {
                    const updated = [nextItem, ...prev.filter((v) => v.id !== id)];
                    saveTutorialVideosCache(updated);
                    return updated;
                  });
                  setVidEditingId(null);
                  setVidTitle('');
                  setVidDesc('');
                  setVidUrl('');
                  onShowToast(
                    ok
                      ? 'Video publicado y sincronizado en Firestore'
                      : 'Video guardado localmente (sincronizará al volver la red)',
                    true
                  );
                } finally {
                  setVidSaving(false);
                }
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-[13px] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{vidSaving ? 'Guardando...' : vidEditingId ? 'Actualizar Video' : 'Publicar en Video Tutoriales'}</span>
            </button>

            <div className="pt-2 border-t border-slate-800 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([JSON.stringify(adminVideos, null, 2)], { type: 'application/json' });
                  const u = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = u;
                  a.download = 'aluminero-video-tutoriales.json';
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  window.setTimeout(() => URL.revokeObjectURL(u), 1500);
                  onShowToast(`Exportados ${adminVideos.length} video(s)`, true);
                }}
                className="flex-1 min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Exportar JSON</span>
              </button>
              <button
                type="button"
                onClick={() => importVideosJsonRef.current?.click()}
                className="flex-1 min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Importar JSON</span>
              </button>
              <input
                ref={importVideosJsonRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  try {
                    const arr = JSON.parse(await f.text()) as unknown;
                    if (!Array.isArray(arr)) {
                      onShowToast('Formato JSON inválido');
                      return;
                    }
                    let count = 0;
                    for (const raw of arr) {
                      if (!raw || typeof raw !== 'object') continue;
                      const obj = raw as Record<string, unknown>;
                      const titulo = String(obj.titulo || obj.title || '').trim();
                      const url = String(obj.url || '').trim();
                      if (!titulo || !parseTutorialVideoUrl(url).valid) continue;
                      const rawCat = obj.categoria ?? obj.category;
                      const matchedCat = TUTORIAL_VIDEO_CATEGORIES.find(
                        (c) => c.id === rawCat || c.label === rawCat
                      );
                      const categoria: TutorialVideoCategoryId = matchedCat ? matchedCat.id : 'primeros-pasos';
                      await saveTutorialVideoCloud({
                        id: String(obj.id || `vid_${Date.now()}_${count}`),
                        titulo,
                        descripcion: String(obj.descripcion || obj.description || '').trim(),
                        categoria,
                        url,
                        orden: Number(obj.orden) || count + 1,
                        createdAt: Date.now(),
                      });
                      count++;
                    }
                    onShowToast(`Importados ${count} video(s) tutoriales`, true);
                  } catch {
                    onShowToast('No se pudo leer el JSON de videos');
                  }
                }}
              />
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 text-[15px] font-extrabold text-white">
                Catálogo Publicado ({adminVideos.length})
              </h2>
              <span className="text-[11px] font-bold text-slate-400">
                Sincronización en vivo Firestore
              </span>
            </div>

            {adminVideos.length === 0 ? (
              <div className="p-6 rounded-xl border border-slate-800 bg-slate-950/60 text-center text-[12.5px] text-slate-400">
                Aún no hay videos tutoriales publicados. Agrega tu primer enlace en el formulario izquierdo.
              </div>
            ) : (
              <div className="flex flex-col gap-2.5 max-h-[460px] overflow-y-auto pr-1">
                {adminVideos.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="inline-block px-2 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 text-sky-300 text-[10px] font-extrabold mb-1">
                        {TUTORIAL_VIDEO_CATEGORIES.find((c) => c.id === v.categoria)?.label || v.categoria}
                      </span>
                      <strong className="block text-[13.5px] text-white truncate">{v.titulo}</strong>
                      {v.descripcion && (
                        <p className="m-0 mt-0.5 text-[11.5px] text-slate-400 line-clamp-2">{v.descripcion}</p>
                      )}
                      <a
                        href={v.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 mt-1 text-[11px] text-sky-400 hover:underline break-all"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{v.url}</span>
                      </a>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setVidEditingId(v.id);
                          setVidTitle(v.titulo);
                          setVidDesc(v.descripcion || '');
                          setVidCategory(v.categoria);
                          setVidUrl(v.url);
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteTutorialVideoCloud(v.id);
                          setAdminVideos((prev) => {
                            const updated = prev.filter((item) => item.id !== v.id);
                            saveTutorialVideosCache(updated);
                            return updated;
                          });
                          onShowToast('Video eliminado del catálogo');
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 text-red-200 text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Eliminar</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB: PRECIOS DE REFERENCIA (FIRESTORE) Y VIGENCIA CATÁLOGOS ==================== */}
      {activeTab === 'precios' && (
        <div id="admin-panel-precios" className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 sm:p-6 shadow-md flex flex-col gap-5">
          {/* Control de Insignia de Vigencia Anual de Catálogos Oficiales */}
          <div
            id="admin-catalog-vigencia-card"
            className="rounded-2xl border border-emerald-500/40 bg-emerald-950/30 p-4 flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="m-0 text-[15px] font-extrabold text-emerald-200">
                  Insignia de Vigencia Anual de Catálogos Oficiales (2026–2027)
                </h3>
                <p className="m-0 mt-0.5 text-[12px] text-slate-300">
                  Edita el año o texto de actualización que se muestra en la cabecera del Catálogo y en el selector de marcas del Cotizador cuando subas los catálogos 2027.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-emerald-400/50 bg-emerald-500/15 text-emerald-100 text-[11px] font-extrabold">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                <span>{vigenciaDraft.trim() || DEFAULT_CATALOG_VIGENCIA_LABEL}</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="input-admin-catalog-vigencia"
                type="text"
                maxLength={140}
                value={vigenciaDraft}
                onChange={(e) => setVigenciaDraft(e.target.value)}
                placeholder={DEFAULT_CATALOG_VIGENCIA_LABEL}
                className="flex-1 min-w-[240px] min-h-[42px] px-3 rounded-xl border border-emerald-500/40 bg-slate-950 text-white text-[13px] font-semibold"
              />
              <button
                type="button"
                id="btn-admin-save-catalog-vigencia"
                disabled={vigenciaSaving}
                onClick={async () => {
                  if (!onUpdateCatalogVigenciaLabel) return;
                  setVigenciaSaving(true);
                  try {
                    await onUpdateCatalogVigenciaLabel(vigenciaDraft);
                  } finally {
                    setVigenciaSaving(false);
                  }
                }}
                className="min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 text-[12.5px] font-black cursor-pointer"
              >
                {vigenciaSaving ? 'Guardando...' : 'Guardar Vigencia'}
              </button>
              <button
                type="button"
                id="btn-admin-reset-catalog-vigencia"
                disabled={vigenciaSaving}
                onClick={async () => {
                  setVigenciaDraft(DEFAULT_CATALOG_VIGENCIA_LABEL);
                  if (!onUpdateCatalogVigenciaLabel) return;
                  setVigenciaSaving(true);
                  try {
                    await onUpdateCatalogVigenciaLabel(DEFAULT_CATALOG_VIGENCIA_LABEL);
                  } finally {
                    setVigenciaSaving(false);
                  }
                }}
                className="min-h-[42px] px-3 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[12px] font-bold cursor-pointer"
              >
                Restaurar 2026–2027
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="m-0 text-[18px] font-extrabold text-white flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-emerald-400" aria-hidden="true" />
                <span>Precios de Referencia de Mercado (MXN)</span>
              </h2>
              <p className="m-0 mt-1 text-[12.5px] text-slate-400">
                Publica precios semanales sugeridos visibles para usuarios con Prueba o Licencia PRO desde Mi Taller.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportRefPricesJson}
                className="min-h-[38px] px-3 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Exportar JSON</span>
              </button>
              <button
                type="button"
                onClick={() => importRefPricesInputRef.current?.click()}
                className="min-h-[38px] px-3 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Importar CSV/JSON</span>
              </button>
              <input
                ref={importRefPricesInputRef}
                type="file"
                accept=".json,.csv,application/json,text/csv"
                onChange={handleImportRefPricesFile}
                className="hidden"
              />
              <button
                type="button"
                id="btn-admin-save-ref-prices"
                disabled={refSaving}
                onClick={() => void handleSaveRefPricesCloud()}
                className="min-h-[38px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 text-[12.5px] font-black cursor-pointer"
              >
                {refSaving ? 'Guardando...' : 'Publicar en la Nube'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11.5px] font-bold text-slate-300 mb-1">
                Etiqueta de semana / fecha
              </label>
              <input
                type="text"
                value={refPricesDoc.updatedLabel}
                onChange={(e) =>
                  setRefPricesDoc((prev) => ({ ...prev, updatedLabel: e.target.value }))
                }
                placeholder="Ej. Actualizado Semana 47 · Nov 2026"
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-bold text-slate-300 mb-1">
                Nota / Deslinde para talleres
              </label>
              <input
                type="text"
                value={refPricesDoc.nota}
                onChange={(e) => setRefPricesDoc((prev) => ({ ...prev, nota: e.target.value }))}
                placeholder="Valores promedio orientativos en México"
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-700 rounded-xl">
            <table className="w-full text-left border-collapse text-[12px] min-w-[520px]">
              <thead>
                <tr className="bg-slate-800/80 border-b border-slate-700 text-slate-300">
                  <th className="p-2.5">Categoría</th>
                  <th className="p-2.5">Concepto / Perfil</th>
                  <th className="p-2.5">Unidad</th>
                  <th className="p-2.5 text-right">Precio Sugerido ($ MXN)</th>
                </tr>
              </thead>
              <tbody>
                {refPricesDoc.items.map((item, idx) => (
                  <tr key={item.id} className="border-b border-slate-800 last:border-b-0">
                    <td className="p-2">
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10.5px] uppercase font-bold text-sky-300">
                        {item.categoria}
                      </span>
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        value={item.nombre}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRefPricesDoc((prev) => ({
                            ...prev,
                            items: prev.items.map((it, i) => (i === idx ? { ...it, nombre: val } : it)),
                          }));
                        }}
                        className="w-full min-h-[34px] px-2 rounded-lg border border-slate-700 bg-slate-950 text-white text-[12px]"
                      />
                    </td>
                    <td className="p-2 text-slate-300 mono">{item.unidad}</td>
                    <td className="p-2 text-right">
                      <input
                        type="number"
                        min={1}
                        step={5}
                        value={item.precioSugerido}
                        onChange={(e) => {
                          const num = Math.max(1, Number(e.target.value) || 0);
                          setRefPricesDoc((prev) => ({
                            ...prev,
                            items: prev.items.map((it, i) =>
                              i === idx ? { ...it, precioSugerido: num } : it
                            ),
                          }));
                        }}
                        className="w-[100px] min-h-[34px] px-2 rounded-lg border border-slate-700 bg-slate-950 text-emerald-300 font-extrabold mono text-right"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB: PROVEEDORES (CÓDIGOS ÚNICOS) ==================== */}
      {activeTab === 'proveedores' && (
        <AdminProveedoresTab onShowToast={onShowToast} />
      )}

      {activeTab === 'importador' && (
        <React.Suspense
          fallback={
            <div className="p-8 rounded-2xl border border-slate-700/80 bg-slate-900/90 text-center text-slate-300 text-[13px] font-bold">
              Cargando escáner PDF e importador de catálogos bajo demanda...
            </div>
          }
        >
          <LazyAdminCatalogImporterTab onShowToast={onShowToast} />
        </React.Suspense>
      )}

      {/* ==================== TAB: MENSAJES / AVISOS ==================== */}
      {activeTab === 'mensajes' && (
        <div id="admin-panel-mensajes" className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <div className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 sm:p-6 shadow-md flex flex-col gap-3.5">
            <div>
              <h2 className="m-0 text-[18px] font-extrabold text-white flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-sky-400" aria-hidden="true" />
                <span>Enviar Aviso o Mensaje a Usuarios</span>
              </h2>
              <p className="m-0 mt-1 text-[12.5px] text-slate-400">
                Envía un aviso general a todos los talleres o un mensaje directo a un ID de equipo específico.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                id="btn-msg-target-all"
                onClick={() => setMsgTargetMode('all')}
                className={`min-h-[40px] rounded-xl border text-[12px] font-extrabold cursor-pointer ${
                  msgTargetMode === 'all'
                    ? 'border-blue-400 bg-blue-600 text-white'
                    : 'border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                📢 Todos los usuarios
              </button>
              <button
                type="button"
                id="btn-msg-target-one"
                onClick={() => setMsgTargetMode('individual')}
                className={`min-h-[40px] rounded-xl border text-[12px] font-extrabold cursor-pointer ${
                  msgTargetMode === 'individual'
                    ? 'border-blue-400 bg-blue-600 text-white'
                    : 'border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                🎯 Usuario específico
              </button>
            </div>

            {msgTargetMode === 'individual' && (
              <div>
                <label className="block text-[11.5px] font-bold text-slate-300 mb-1">
                  ID de Equipo destinatario
                </label>
                <input
                  type="text"
                  list="admin-devices-datalist"
                  value={msgTargetDeviceId}
                  onChange={(e) => setMsgTargetDeviceId(e.target.value.toUpperCase())}
                  placeholder="Ej. ALM-XXXX"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-700 bg-slate-950 text-sky-300 mono font-bold text-[13px]"
                />
                <datalist id="admin-devices-datalist">
                  {auditUsers.map((u) => (
                    <option key={u.deviceId} value={u.deviceId}>
                      {u.clienteDisplay}
                    </option>
                  ))}
                </datalist>
              </div>
            )}

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'aviso', label: '🔔 Aviso' },
                  { id: 'promo', label: '🎁 Promo' },
                  { id: 'soporte', label: '🛠️ Soporte' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMsgType(t.id)}
                  className={`min-h-[36px] rounded-xl border text-[12px] font-bold cursor-pointer ${
                    msgType === t.id
                      ? 'border-emerald-400 bg-emerald-600 text-white'
                      : 'border-slate-700 bg-slate-800 text-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[11.5px] font-bold text-slate-300 mb-1">Título *</label>
              <input
                type="text"
                id="inp-admin-msg-title"
                value={msgTitle}
                onChange={(e) => setMsgTitle(e.target.value)}
                placeholder="Ej. Nueva lista de precios de aluminio"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
              />
            </div>

            <div>
              <label className="block text-[11.5px] font-bold text-slate-300 mb-1">
                Mensaje / Cuerpo *
              </label>
              <textarea
                id="inp-admin-msg-body"
                rows={4}
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder="Escribe aquí el aviso o mensaje para tus usuarios..."
                className="w-full p-3 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
              />
            </div>

            <button
              type="button"
              id="btn-admin-send-msg"
              disabled={msgSending}
              onClick={() => void handleSendAdminMessage()}
              className="min-h-[46px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-extrabold text-[13.5px] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>{msgSending ? 'Enviando...' : 'Publicar Aviso / Mensaje'}</span>
            </button>
          </div>

          <div className="rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 sm:p-6 shadow-md">
            <h3 className="m-0 text-[16px] font-extrabold text-white mb-3">
              Mensajes Enviados ({adminMessages.length})
            </h3>
            {adminMessages.length === 0 ? (
              <p className="m-0 text-[12.5px] text-slate-400 p-5 text-center border border-dashed border-slate-700 rounded-xl">
                Aún no has enviado avisos o mensajes a los usuarios.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5 max-h-[440px] overflow-y-auto pr-1">
                {adminMessages.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl border border-slate-700/80 bg-slate-950/70 flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span className="px-2 py-0.5 rounded bg-blue-500/20 border border-blue-400/40 text-blue-200 text-[10px] font-extrabold uppercase">
                          {m.tipo}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold">
                          {m.targetMode === 'all' ? 'Todos' : m.targetLabel || m.targetDeviceId}
                        </span>
                      </div>
                      <strong className="block text-[13.5px] text-white">{m.titulo}</strong>
                      <p className="m-0 mt-0.5 text-[12px] text-slate-300 whitespace-pre-line">{m.cuerpo}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteAdminMessageCloud(m.id);
                        onShowToast('Aviso eliminado');
                      }}
                      aria-label={`Eliminar aviso ${m.titulo}`}
                      className="min-w-[34px] min-h-[34px] rounded-lg border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 text-red-200 inline-flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal de pegado manual (fallback cuando el navegador bloquea clipboard.readText) */}
      {pasteModalOpen && (
        <div
          id="modal-admin-manual-paste"
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPasteModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 text-white shadow-2xl">
            <h3 className="m-0 text-[16px] font-extrabold">Pegar mensaje de WhatsApp</h3>
            <p className="m-0 mt-1 text-[12px] text-slate-300">
              Pega aquí el mensaje recibido del cliente para extraer automáticamente Taller, Teléfono, Plan e ID de Equipo.
            </p>
            <textarea
              id="inp-admin-manual-paste-text"
              rows={5}
              autoFocus
              value={pasteModalText}
              onChange={(e) => setPasteModalText(e.target.value)}
              placeholder="Pega aquí el texto de WhatsApp..."
              className="mt-3 w-full p-3 rounded-xl border border-slate-700 bg-slate-950 text-white text-[13px]"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasteModalOpen(false)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-700 bg-slate-800 text-slate-200 font-bold text-[12.5px] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                id="btn-admin-extract-manual"
                onClick={() => {
                  const ok = applyParsedWhatsappText(pasteModalText, pasteAutoGen);
                  if (ok) setPasteModalOpen(false);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[12.5px] cursor-pointer"
              >
                Extraer datos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación obligatoria para Activar Directo en la Nube */}
      {confirmDirectCloudOpen && (() => {
        const plan = PLANS.find((p) => p.idx === planIdx) || PLANS[0];
        const planLabelVal = parsedCustomDays ? `Reposición ${parsedCustomDays} días` : plan.label;
        const cleanDev = normalizeDeviceIdInput(targetDevice, deviceId);
        return (
          <div
            id="modal-confirm-direct-cloud"
            className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setConfirmDirectCloudOpen(false);
            }}
          >
            <div className="w-full max-w-md rounded-2xl border border-blue-500/50 bg-slate-900 p-5 text-white shadow-2xl">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <h3 className="m-0 text-[16px] font-extrabold">
                    ¿Realmente quieres activar esta licencia en la nube?
                  </h3>
                  <div className="mt-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800 text-[12.5px] space-y-1">
                    <div>
                      <span className="text-slate-400">ID de Equipo: </span>
                      <strong className="mono text-sky-300">{cleanDev}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">Taller / Cliente: </span>
                      <strong className="text-white">{clienteNombre} ({clienteTelefono})</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">Plan: </span>
                      <strong className="text-emerald-300">{planLabelVal}</strong>
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  id="btn-cancel-direct-cloud"
                  onClick={() => setConfirmDirectCloudOpen(false)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-700 bg-slate-800 text-slate-200 font-bold text-[12.5px] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  id="btn-confirm-direct-cloud"
                  onClick={async () => {
                    setConfirmDirectCloudOpen(false);
                    await handleActivateDirect();
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-[12.5px] cursor-pointer"
                >
                  Sí, confirmar activación
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Diálogo in-app de confirmación de acciones críticas (portaleado a document.body para centrado real) */}
      {pendingAction && (() => {
        const confirmNode = (
          <div
            id="modal-confirm-pending-action"
            className="fixed inset-0 z-[9999] bg-slate-950/80 flex items-center justify-center p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPendingAction(null);
            }}
          >
            <div className="my-auto w-full max-w-md max-h-[88vh] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 text-white shadow-2xl">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="m-0 text-[16px] font-extrabold">
                    {pendingAction.type === 'revokePromo' && '¿Revocar plan y pasar a Versión Gratuita?'}
                    {pendingAction.type === 'blockFree' && '¿Bloquear acceso completo a este equipo?'}
                    {pendingAction.type === 'resetColega' && '¿Restablecer permiso de Promo Colega?'}
                    {pendingAction.type === 'deleteRecord' && '¿Eliminar registro del historial?'}
                    {pendingAction.type === 'deleteUserPermanent' && '¿Eliminar usuario permanentemente?'}
                  </h3>
                  <p className="m-0 mt-1.5 text-[12.5px] text-slate-300 leading-relaxed">
                    {pendingAction.type === 'revokePromo' &&
                      `El equipo ${pendingAction.deviceId} (${pendingAction.cliente}) perderá su licencia activa y regresará a Versión Gratuita. Su bandera promo_colega_usada se conserva intacta.`}
                    {pendingAction.type === 'blockFree' &&
                      `El equipo ${pendingAction.deviceId} (${pendingAction.cliente}) quedará bloqueado inmediatamente en la nube.`}
                    {pendingAction.type === 'resetColega' &&
                      `Se restablecerá manualmente promo_colega_usada = false para el equipo ${pendingAction.deviceId} (${pendingAction.cliente}), permitiéndole usar nuevamente una prueba de 3 días si así lo autorizas.`}
                    {pendingAction.type === 'deleteRecord' &&
                      `Se eliminará el registro de ${pendingAction.rec.deviceId} del panel de administración.`}
                    {pendingAction.type === 'deleteUserPermanent' &&
                      `Se eliminará de forma permanente el registro de "${pendingAction.cliente}"${pendingAction.deviceId ? ` (${pendingAction.deviceId})` : ''} en Firestore y en el panel de administración. Esta acción no afecta ningún catálogo escaneado.`}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  id="btn-cancel-pending-action"
                  onClick={() => setPendingAction(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-700 bg-slate-800 text-slate-200 font-bold text-[12.5px] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  id="btn-confirm-pending-action"
                  onClick={async () => {
                    const act = pendingAction;
                    setPendingAction(null);
                    if (act.type === 'revokePromo') {
                      await onRevokePromo(act.deviceId, act.keyCode);
                    } else if (act.type === 'blockFree') {
                      await onRevokeFreeAccess(act.deviceId, act.keyCode);
                    } else if (act.type === 'resetColega') {
                      await onResetPromoColega(act.deviceId);
                    } else if (act.type === 'deleteRecord') {
                      onDeleteAdminKey(act.rec);
                    } else if (act.type === 'deleteUserPermanent') {
                      await handlePermanentDeleteUser(act);
                    }
                  }}
                  className={`min-h-[40px] px-4 py-2 rounded-xl font-extrabold text-[12.5px] cursor-pointer ${
                    pendingAction.type === 'resetColega'
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                      : 'bg-red-600 hover:bg-red-500 text-white'
                  }`}
                >
                  {pendingAction.type === 'deleteUserPermanent' ? 'Eliminar permanentemente' : 'Confirmar'}
                </button>
              </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(confirmNode, document.body) : confirmNode;
      })()}
      {/* Diálogo in-app de confirmación: Limpiar datos de prueba (portaleado a document.body) */}
      {confirmCleanupTestDevicesOpen && (() => {
        const localHits = countLocalTelemetryHits();
        const plan = identifySafeTestCleanupPlan({
          devices: auditUsers,
          adminKeys,
          selfDeviceId: deviceId,
          localTelemetryHits: localHits,
        });
        const selfUidModal = firebaseUser?.uid || auth.currentUser?.uid || null;
        const removeDevSetModal = new Set(plan.removableDeviceIds);
        const modalFakeUsuarioUids = (serverUsuariosList || [])
          .filter((u) => {
            if (
              isProtectedAdminAccount({
                deviceId: u.deviceId || u.uid,
                linkedEmail: u.correo,
                uid: u.uid,
                selfDeviceId: deviceId,
                selfUid: selfUidModal,
              })
            ) {
              return false;
            }
            const normDev = normalizeDeviceIdInput(u.deviceId || u.uid || '');
            if (normDev && removeDevSetModal.has(normDev)) return true;
            return isExplicitOrPatternTestDevice({
              deviceId: u.deviceId || u.uid || '',
              tallerNombre: u.tallerNombre,
              cliente: u.nombreCompleto,
              telefono: u.telefono,
              linkedEmail: u.correo,
              requireValidPhone: true,
            });
          })
          .map((u) => u.uid);
        const totalTargets =
          plan.removableDeviceIds.length +
          plan.removableAdminKeyIds.length +
          modalFakeUsuarioUids.length +
          (plan.localTelemetryHits > 0 ? 1 : 0);
        const modalNode = (
          <div
            id="modal-confirm-cleanup-test-devices"
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar limpieza de datos de prueba"
            onClick={(e) => {
              if (e.target === e.currentTarget && !cleanupTestDevicesBusy) {
                setConfirmCleanupTestDevicesOpen(false);
              }
            }}
          >
            <div className="my-auto w-full max-w-md rounded-2xl border border-amber-500/60 bg-slate-900 p-5 text-white shadow-2xl">
              <div className="flex items-start gap-3">
                <Eraser className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <h3 className="m-0 text-[16px] font-extrabold text-white">
                    🧹 ¿Limpiar datos de prueba?
                  </h3>
                  <p className="m-0 mt-1.5 text-[12.5px] text-slate-200 leading-relaxed">
                    {totalTargets > 0 ? (
                      <>
                        Se detectaron{' '}
                        <strong className="text-amber-300">
                          {Math.max(plan.removableDeviceIds.length, modalFakeUsuarioUids.length)} registro(s) de prueba
                        </strong>
                        {plan.removableAdminKeyIds.length > 0
                          ? `, ${plan.removableAdminKeyIds.length} clave(s) de prueba`
                          : ''}
                        {plan.localTelemetryHits > 0
                          ? ` y ${plan.localTelemetryHits} evento(s) de telemetría local del equipo Admin`
                          : ''}
                        . Se eliminarán únicamente registros marcados como prueba y métricas locales
                        de prueba, <strong>sin tocar nunca</strong> usuarios reales externos,
                        suscripciones PRO activas ni códigos de prueba asignados reales (
                        <span className="mono text-sky-300">{plan.protectedCount} protegido(s)</span>).
                      </>
                    ) : (
                      <>
                        No se encontraron registros ni telemetría de prueba para eliminar. Tu cuenta
                        actual (<span className="mono text-sky-300">{deviceId}</span>), tus
                        suscripciones activas y todos los usuarios reales están intactos.
                      </>
                    )}
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  id="btn-cancel-cleanup-test-devices"
                  disabled={cleanupTestDevicesBusy}
                  onClick={() => setConfirmCleanupTestDevicesOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-[12.5px] cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  id="btn-confirm-cleanup-test-devices"
                  disabled={cleanupTestDevicesBusy || totalTargets === 0}
                  onClick={async () => {
                    setCleanupTestDevicesBusy(true);
                    try {
                      const removeDevSet = new Set(plan.removableDeviceIds);
                      const removeKeySet = new Set(plan.removableAdminKeyIds);
                      const selfUid = selfUidModal;
                      const fakeUsuarioUids = modalFakeUsuarioUids;
                      const fakeUsuarioUidSet = new Set(fakeUsuarioUids);

                      const res = await cleanupTestDevicesCloud({
                        deviceIds: plan.removableDeviceIds,
                        adminKeyIds: plan.removableAdminKeyIds,
                        usuarioUids: fakeUsuarioUids,
                        keepDeviceId: deviceId,
                        keepUid: selfUid,
                        sweepKnownDemos: true,
                      });
                      // Limpiar registros temporales locales y telemetría de prueba del Admin
                      purgeLocalTestDeviceRecords({
                        deviceIds: plan.removableDeviceIds,
                        keepDeviceId: deviceId,
                      });
                      removeDevicesFromLocalRegistry(plan.removableDeviceIds);
                      const nextLocalReg = purgeFakeEntriesFromLocalDeviceRegistry(deviceId).kept;
                      setLocalDeviceRegistry(nextLocalReg);
                      const clearedTelemetryHits = clearAdminLocalTelemetry();
                      setTelemetryRefreshTick((t) => t + 1);

                      for (const rec of adminKeys) {
                        if (removeKeySet.has(rec.id)) {
                          onDeleteAdminKey(rec);
                        }
                      }
                      setServerDevicesList((prev) => {
                        if (!prev) return prev;
                        const next = prev.filter(
                          (d) =>
                            isProtectedAdminAccount({
                              deviceId: d.deviceId,
                              linkedEmail: d.linkedEmail,
                              uid: d.ownerUid,
                              selfDeviceId: deviceId,
                              selfUid,
                            }) || !removeDevSet.has(normalizeDeviceIdInput(d.deviceId || ''))
                        );
                        setServerDevicesCount(next.length);
                        return next;
                      });
                      setHistoricalFirestoreDevices((prev) =>
                        prev
                          ? prev.filter(
                              (d) =>
                                isProtectedAdminAccount({
                                  deviceId: d.deviceId,
                                  linkedEmail: d.linkedEmail,
                                  uid: d.ownerUid,
                                  selfDeviceId: deviceId,
                                  selfUid,
                                }) || !removeDevSet.has(normalizeDeviceIdInput(d.deviceId || ''))
                            )
                          : prev
                      );
                      setServerUsuariosList((prev) => {
                        if (!prev) return prev;
                        const next = prev.filter(
                          (u) =>
                            isProtectedAdminAccount({
                              deviceId: u.deviceId || u.uid,
                              linkedEmail: u.correo,
                              uid: u.uid,
                              selfDeviceId: deviceId,
                              selfUid,
                            }) ||
                            (!fakeUsuarioUidSet.has(u.uid) &&
                              !removeDevSet.has(normalizeDeviceIdInput(u.deviceId || u.uid || '')))
                        );
                        setServerUsuariosCount(next.length);
                        return next;
                      });
                      setNowTick(Date.now());
                      const summaryParts: string[] = [];
                      const removedRecordsCount =
                        plan.removableDeviceIds.length +
                        plan.removableAdminKeyIds.length +
                        fakeUsuarioUids.filter((uid) => !removeDevSet.has(normalizeDeviceIdInput(uid))).length;
                      if (removedRecordsCount > 0) {
                        summaryParts.push(`${removedRecordsCount} registro(s) de prueba`);
                      }
                      if (clearedTelemetryHits > 0) {
                        summaryParts.push(`${clearedTelemetryHits} evento(s) de telemetría local`);
                      }
                      setConfirmCleanupTestDevicesOpen(false);
                      onShowToast(
                        res.cloudSynced
                          ? `Limpieza segura completada: ${summaryParts.join(' y ')} eliminados. Contadores recalculados.`
                          : `Limpieza local completada: ${summaryParts.join(' y ')} eliminados. Contadores recalculados.`,
                        true
                      );
                      try {
                        await onRefreshCloud();
                      } catch {
                        // no sobrescribir el mensaje de limpieza completada
                      }
                    } catch (err) {
                      const msg = err instanceof Error ? err.message : 'Error al limpiar datos de prueba';
                      onShowToast(msg);
                    } finally {
                      setCleanupTestDevicesBusy(false);
                    }
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[12.5px] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {cleanupTestDevicesBusy ? 'Eliminando...' : 'Confirmar limpieza'}
                </button>
              </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
      })()}
    </section>
  );
};
