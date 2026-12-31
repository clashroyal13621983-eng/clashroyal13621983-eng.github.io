import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  ClipboardList,
  Clock,
  Coffee,
  Gamepad2,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  MonitorSmartphone,
  Moon,
  Palette,
  Settings,
  ShieldAlert,
  Sparkles,
  Sun,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isTransientNetworkError,
  OperationType,
} from './firebase';
import {
  ACCENT_COLOR_PRESETS,
  BACKGROUND_COLOR_PRESETS,
  BRAND_FONT_OPTIONS,
  BRAND_SIZE_OPTIONS,
  buildTournamentBracket,
  createDefaultCoPlayer,
  createInitialStations,
  DEFAULT_SHOP_SETTINGS,
  DEFAULT_STATION_COLORS,
  SCHEMA_LIMITS,
  SHOP_ICON_PATH,
  SURFACE_THEMES,
  UI_FONT_EN_OPTIONS,
  UI_FONT_FA_OPTIONS,
  getCardShortLabel,
  getPaymentMethodLabel,
  normalizePaymentMethod,
  type ActivityAlert,
  type AlarmSoundType,
  type AlertCategory,
  type BuffetMenuItem,
  type CoPlayerState,
  type CoffeeOrderPaymentStatus,
  type CoffeeOrderRecord,
  type CoffeeOrderStatus,
  type ControllerCount,
  type CreditEntryType,
  type CreditLedgerEntry,
  type CustomerRecord,
  type DailyRevenueOverrideEntry,
  type DailyRevenueOverridesMap,
  type DebtorRecord,
  type ExpenseCategory,
  type ExpenseRecord,
  type PaymentMethod,
  type RoundingMode,
  type RoundingStep,
  type SessionMode,
  type SharedAiEventRecord,
  type ShiftClosingRecord,
  type ShopSettings,
  type StationColorMap,
  type StationState,
  type SurfaceThemeId,
  type TournamentMatch,
  type TournamentRecord,
  type TournamentStatus,
  type TransactionRecord,
  type WaitlistEntry,
} from './types/gamenet';
import {
  formatDurationHMS,
  formatToman,
  getJalaliStamp,
  normalizeJalaliDateInput,
  normalizeJalaliTimeInput,
  toEnglishDigits,
} from './utils/jalali';
import {
  LOCAL_KEYS,
  clampBoundedRate,
  exportFullBackupJson,
  isValidBrandFontId,
  isValidBrandSizeId,
  isValidColorMode,
  isValidPrepaidMethod,
  isValidRoundingMode,
  isValidRoundingStep,
  isValidStationTitleSize,
  isValidUiFontEn,
  extractValidStationColorOverrides,
  isValidUiFontFa,
  migrateRatesAndFont,
  normalizeBackgroundId,
  persistAllDomainsDual,
  persistDualJson,
  persistDualString,
  persistStationColorsLocal,
  readAllIndexedDb,
  readLocalJson,
  readSavedStationColorsLocal,
  safeSetLocalStorage,
  sanitizeAlerts,
  sanitizeBankCards,
  sanitizeBuffetCart,
  sanitizeBuffetPrices,
  sanitizeCoPlayer,
  sanitizeCoffeeOrders,
  sanitizeColorHex,
  sanitizeCreditLedger,
  sanitizeCustomers,
  sanitizeDailyRevenueOverrides,
  sanitizeDebtors,
  sanitizeExpenses,
  sanitizeSettings,
  sanitizeShiftClosings,
  sanitizeStationColors,
  sanitizeStations,
  sanitizeTournaments,
  sanitizeTransactions,
  sanitizeWaitlist,
  sanitizeWebhookUrl,
  type LastBackupRecord,
  type PersistedAppData,
} from './utils/localPersistence';
import { dispatchDebtorSyncEvent } from './utils/debtorSync';
import {
  announceFiveMinutesLeft,
  announceTimeEnded,
  cancelPendingVoiceRepeats,
  isAudioAndSpeechUnlocked,
  playActionChime,
  playShortEndAlarm,
  playWarningBeep,
  stopStationAlarm,
  unlockAudioAndSpeech,
} from './utils/sound';
import { getContrastTextColor, hexToRgba } from './utils/theme';
import {
  isValidFirestoreDocId,
  syncWorkspaceCollectionsToCloud,
} from './utils/cloudSyncHelpers';
import {
  DEFAULT_CLOUD_DEBOUNCE_MS,
  cancelDebouncedWrite,
  cancelDebouncedWritesByPrefix,
  flushAllDebouncedWrites,
  hasPendingDebouncedWrite,
  scheduleDebouncedWrite,
} from './utils/debouncedCloudSync';
import { loadActiveFonts } from './utils/fontLoader';
import {
  useNetworkDiagnostics,
  type SyncChannelKey,
} from './hooks/useNetworkDiagnostics';
import { ArenaBackdrop } from './components/ArenaBackdrop';
import {
  ConsoleCard,
  computeCoPlayerMetrics,
  computeLiveSessionMetrics,
  type PrepaymentPayload,
} from './components/ConsoleCard';
import type {
  CheckoutLoyaltyPayload,
  CheckoutRequest,
  SplitPaymentParams,
} from './components/CheckoutModal';
import type { SettingsTabId } from './components/SettingsPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  BuffetFloatingCart,
  getMenuCatalogWithPrices,
  summarizeCartItems,
} from './components/BuffetFloatingCart';
import { DailyRevenueCard } from './components/DailyRevenueCard';
import { AiRobotAvatar, type AiAvatarMood } from './components/AiRobotAvatar';

const CheckoutModal = lazy(() =>
  import('./components/CheckoutModal').then((m) => ({ default: m.CheckoutModal })),
);
const SettingsPanel = lazy(() =>
  import('./components/SettingsPanel').then((m) => ({ default: m.SettingsPanel })),
);
const SyncModal = lazy(() =>
  import('./components/SyncModal').then((m) => ({ default: m.SyncModal })),
);
const BuffetPanel = lazy(() =>
  import('./components/BuffetPanel').then((m) => ({ default: m.BuffetPanel })),
);
const ManagerAuthModal = lazy(() =>
  import('./components/ManagerAuthModal').then((m) => ({ default: m.ManagerAuthModal })),
);
const StationBuffetModal = lazy(() =>
  import('./components/StationBuffetModal').then((m) => ({ default: m.StationBuffetModal })),
);
const TransferStationModal = lazy(() =>
  import('./components/TransferStationModal').then((m) => ({
    default: m.TransferStationModal,
  })),
);
const AiAssistantPanel = lazy(() =>
  import('./components/AiAssistantPanel').then((m) => ({
    default: m.AiAssistantPanel,
  })),
);
const ToolsHubModal = lazy(() =>
  import('./components/ToolsHubModal').then((m) => ({ default: m.ToolsHubModal })),
);

function detectInitialLiteMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = localStorage.getItem(LOCAL_KEYS.LITE_MODE);
    if (saved === '1') return true;
    if (saved === '0') return false;
  } catch {
    // Ignore storage read error
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const lowCores = typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4;
  const lowRam = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 3;
  const reducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return Boolean(lowRam || reducedMotion || (lowCores && /android|mobile/i.test(nav.userAgent)));
}

const ViewLoadingFallback: React.FC = () => (
  <div className="flex items-center justify-center gap-2 py-20 text-xs font-semibold text-slate-600 dark:text-slate-300">
    <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
    <span>در حال بارگذاری...</span>
  </div>
);

type ActiveView = 'main' | 'buffet' | 'settings';

function serializeCoPlayerPayload(cp?: CoPlayerState) {
  const clean = sanitizeCoPlayer(cp);
  return {
    status: clean.status,
    mode: clean.mode,
    startTimeMs: clean.startTimeMs,
    targetEndTimeMs: clean.targetEndTimeMs,
    durationMinutes: clean.durationMinutes,
    isPaused: clean.isPaused,
    pausedAtMs: clean.pausedAtMs,
    accumulatedPausedMs: clean.accumulatedPausedMs,
    customerName: clean.customerName.slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
    alert5Sent: Boolean(clean.alert5Sent),
    alertEndSent: Boolean(clean.alertEndSent),
  };
}

/**
 * Strictly timestamp-based station payload for Firestore.
 * Remaining/elapsed seconds are NEVER written to Firestore — every device
 * calculates live countdowns locally from startTimeMs/targetEndTimeMs/pausedAtMs.
 */
function buildFirestoreStationDocPayload(ownerId: string, nextStation: StationState) {
  const safeStart = Math.max(0, Math.round(Number(nextStation.startTimeMs) || 0));
  const safeEnd = Math.max(0, Math.round(Number(nextStation.targetEndTimeMs) || 0));
  const safeDur = Math.max(
    0,
    Math.min(
      SCHEMA_LIMITS.MAX_DURATION_MIN,
      Math.round(Number(nextStation.durationMinutes) || 0),
    ),
  );
  const safePausedAt = Math.max(0, Math.round(Number(nextStation.pausedAtMs) || 0));
  const safeAccumPaused = Math.max(
    0,
    Math.round(Number(nextStation.accumulatedPausedMs) || 0),
  );
  const rawCtrl = Number(nextStation.controllers);
  const safeControllers: ControllerCount =
    rawCtrl === 1 || rawCtrl === 3 || rawCtrl === 4 ? rawCtrl : 2;

  return {
    ownerId,
    stationNumber: nextStation.stationNumber,
    status:
      nextStation.status === 'running' || nextStation.status === 'alarm'
        ? nextStation.status
        : 'idle',
    mode: nextStation.mode === 'open' ? 'open' : 'timed',
    controllers: safeControllers,
    startTimeMs: safeStart,
    targetEndTimeMs: safeEnd,
    durationMinutes: safeDur,
    isPaused: Boolean(nextStation.isPaused),
    pausedAtMs: safePausedAt,
    accumulatedPausedMs: safeAccumPaused,
    alarmSound: nextStation.alarmSound,
    customerName: String(nextStation.customerName || '').slice(
      0,
      SCHEMA_LIMITS.CUSTOMER_NAME_MAX,
    ),
    roundingMode: isValidRoundingMode(nextStation.roundingMode)
      ? nextStation.roundingMode
      : 'none',
    manualAdjustment: Math.max(
      -SCHEMA_LIMITS.MAX_AMOUNT,
      Math.min(
        SCHEMA_LIMITS.MAX_AMOUNT,
        Math.round(Number(nextStation.manualAdjustment) || 0),
      ),
    ),
    buffetAmount: Math.max(
      0,
      Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Number(nextStation.buffetAmount) || 0),
    ),
    buffetSummary: String(nextStation.buffetSummary || '').slice(
      0,
      SCHEMA_LIMITS.BUFFET_SUMMARY_MAX,
    ),
    extraRounds: Math.max(
      0,
      Math.min(999, Math.floor(Number(nextStation.extraRounds) || 0)),
    ),
    coPlayer: serializeCoPlayerPayload(nextStation.coPlayer),
    prepaidAmount: Math.max(
      0,
      Math.min(
        SCHEMA_LIMITS.MAX_AMOUNT,
        Math.round(Number(nextStation.prepaidAmount) || 0),
      ),
    ),
    prepaidMethod: isValidPrepaidMethod(nextStation.prepaidMethod)
      ? nextStation.prepaidMethod
      : 'none',
    prepaidCashAmount: Math.max(
      0,
      Math.min(
        SCHEMA_LIMITS.MAX_AMOUNT,
        Math.round(Number(nextStation.prepaidCashAmount) || 0),
      ),
    ),
    prepaidCardId: String(nextStation.prepaidCardId || '').slice(0, 64),
    prepaidRef: String(nextStation.prepaidRef || '').slice(0, SCHEMA_LIMITS.POS_REF_MAX),
    alert5Sent: Boolean(nextStation.alert5Sent),
    alertEndSent: Boolean(nextStation.alertEndSent),
    updatedAt: serverTimestamp(),
  };
}

function getOrCreateLocalDeviceId(): string {
  if (typeof window === 'undefined') return 'dev_server';
  const existing = localStorage.getItem(LOCAL_KEYS.DEVICE_ID);
  if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) return existing;
  const generated = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  safeSetLocalStorage(LOCAL_KEYS.DEVICE_ID, generated);
  return generated;
}

function getOrDetectDeviceLabel(): string {
  if (typeof window === 'undefined') return 'سیستم کامپیوتر مغازه';
  const saved = localStorage.getItem(LOCAL_KEYS.DEVICE_LABEL)?.trim();
  if (saved) return saved.slice(0, SCHEMA_LIMITS.DEVICE_LABEL_MAX);
  const isMobile =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent,
    ) || window.innerWidth < 768;
  const detected = isMobile ? 'گوشی مدیر' : 'سیستم کامپیوتر مغازه';
  safeSetLocalStorage(LOCAL_KEYS.DEVICE_LABEL, detected);
  return detected;
}

function buildFirestoreSettingsPayload(ownerId: string, src: ShopSettings) {
  const posMode =
    src.posMode === 'local-bridge' || src.posMode === 'web-serial'
      ? src.posMode
      : 'manual';
  const surfaceTheme: SurfaceThemeId =
    src.surfaceTheme && Object.prototype.hasOwnProperty.call(SURFACE_THEMES, src.surfaceTheme)
      ? src.surfaceTheme
      : DEFAULT_SHOP_SETTINGS.surfaceTheme;

  return {
    ownerId,
    rate2Controllers: clampBoundedRate(
      src.rate2Controllers,
      DEFAULT_SHOP_SETTINGS.rate2Controllers,
    ),
    rate3Controllers: clampBoundedRate(
      src.rate3Controllers,
      DEFAULT_SHOP_SETTINGS.rate3Controllers,
    ),
    rate4Controllers: clampBoundedRate(
      src.rate4Controllers,
      DEFAULT_SHOP_SETTINGS.rate4Controllers,
    ),
    overtimeRatePerHour: clampBoundedRate(
      src.overtimeRatePerHour,
      DEFAULT_SHOP_SETTINGS.overtimeRatePerHour,
    ),
    extraRoundPrice: clampBoundedRate(
      src.extraRoundPrice,
      DEFAULT_SHOP_SETTINGS.extraRoundPrice,
    ),
    coPlayerRatePerHour: clampBoundedRate(
      src.coPlayerRatePerHour,
      DEFAULT_SHOP_SETTINGS.coPlayerRatePerHour,
    ),
    roundingStep: isValidRoundingStep(src.roundingStep)
      ? src.roundingStep
      : DEFAULT_SHOP_SETTINGS.roundingStep,
    dailyCostPerConsole: clampBoundedRate(
      src.dailyCostPerConsole,
      DEFAULT_SHOP_SETTINGS.dailyCostPerConsole,
    ),
    posMode,
    posEndpoint: String(src.posEndpoint ?? '').slice(0, SCHEMA_LIMITS.POS_ENDPOINT_MAX),
    soundEnabled: Boolean(src.soundEnabled),
    voiceAlertsEnabled: Boolean(src.voiceAlertsEnabled ?? true),
    voiceGender: src.voiceGender === 'female' ? 'female' : 'male',
    voiceName:
      typeof src.voiceName === 'string' ? src.voiceName.trim().slice(0, 160) : '',
    voiceRepeatMode: src.voiceRepeatMode === 'alarm' ? 'alarm' : 'once',
    themeColor: sanitizeColorHex(src.themeColor, DEFAULT_SHOP_SETTINGS.themeColor),
    surfaceTheme,
    backgroundId: normalizeBackgroundId(src.backgroundId),
    bgColor: sanitizeColorHex(
      src.bgColor,
      DEFAULT_SHOP_SETTINGS.bgColor || '#080d14',
    ),
    brandColor: sanitizeColorHex(src.brandColor, DEFAULT_SHOP_SETTINGS.brandColor),
    brandFont: isValidBrandFontId(src.brandFont)
      ? src.brandFont
      : DEFAULT_SHOP_SETTINGS.brandFont,
    brandSize: isValidBrandSizeId(src.brandSize)
      ? src.brandSize
      : DEFAULT_SHOP_SETTINGS.brandSize,
    uiFontFa: isValidUiFontFa(src.uiFontFa)
      ? src.uiFontFa
      : DEFAULT_SHOP_SETTINGS.uiFontFa,
    uiFontEn: isValidUiFontEn(src.uiFontEn)
      ? src.uiFontEn
      : DEFAULT_SHOP_SETTINGS.uiFontEn,
    coOwnerEmail: String(src.coOwnerEmail || '')
      .trim()
      .toLowerCase()
      .slice(0, SCHEMA_LIMITS.CO_OWNER_EMAIL_MAX),
    tamperAlertsEnabled: Boolean(src.tamperAlertsEnabled ?? true),
    colorMode: isValidColorMode(src.colorMode)
      ? src.colorMode
      : DEFAULT_SHOP_SETTINGS.colorMode,
    statsPinHash: String(src.statsPinHash || '').slice(0, 128),
    loyaltyHoursTarget: Math.max(
      SCHEMA_LIMITS.LOYALTY_HOURS_MIN,
      Math.min(
        SCHEMA_LIMITS.LOYALTY_HOURS_MAX,
        Math.round(
          Number(src.loyaltyHoursTarget) ||
            DEFAULT_SHOP_SETTINGS.loyaltyHoursTarget ||
            10,
        ),
      ),
    ),
    stationColors: sanitizeStationColors(src.stationColors),
    stationTitleSize: isValidStationTitleSize(src.stationTitleSize)
      ? src.stationTitleSize
      : DEFAULT_SHOP_SETTINGS.stationTitleSize || 'lg',
    bankCards: sanitizeBankCards(src.bankCards),
    debtorSyncEnabled: Boolean(src.debtorSyncEnabled ?? false),
    debtorWebhookUrl: sanitizeWebhookUrl(src.debtorWebhookUrl),
    updatedAt: serverTimestamp(),
  };
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('main');
  const [settingsInitialTab, setSettingsInitialTab] =
    useState<SettingsTabId>('general');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showThemePicker, setShowThemePicker] = useState<boolean>(false);
  const [showSyncModal, setShowSyncModal] = useState<boolean>(false);
  const [showToolsModal, setShowToolsModal] = useState<boolean>(false);
  const [showAiModal, setShowAiModal] = useState<boolean>(false);
  const [aiRefreshing, setAiRefreshing] = useState<boolean>(false);
  const [aiMood, setAiMood] = useState<AiAvatarMood>('idle');
  const [aiLastSyncedLabel, setAiLastSyncedLabel] = useState<string>('');
  const aiOpenTimerRef = useRef<number | null>(null);
  const [localDeviceId] = useState<string>(() => getOrCreateLocalDeviceId());
  const [localDeviceLabel, setLocalDeviceLabel] = useState<string>(() =>
    getOrDetectDeviceLabel(),
  );
  const [linkedShopId, setLinkedShopId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('shop')?.trim();
      if (fromUrl && /^[a-zA-Z0-9_-]{1,128}$/.test(fromUrl)) {
        localStorage.setItem(LOCAL_KEYS.LINKED_SHOP, fromUrl);
        return fromUrl;
      }
      return localStorage.getItem(LOCAL_KEYS.LINKED_SHOP) || '';
    }
    return '';
  });

  const [settings, setSettings] = useState<ShopSettings>(() => {
    const base = sanitizeSettings(
      readLocalJson(LOCAL_KEYS.SETTINGS, DEFAULT_SHOP_SETTINGS),
    );
    const savedColors = readSavedStationColorsLocal();
    return {
      ...base,
      stationColors: sanitizeStationColors(savedColors, base.stationColors),
    };
  });
  const [customBgImage, setCustomBgImage] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return localStorage.getItem(LOCAL_KEYS.CUSTOM_BG_IMAGE) || '';
    } catch {
      return '';
    }
  });
  const [stations, setStations] = useState<StationState[]>(() =>
    sanitizeStations(readLocalJson(LOCAL_KEYS.STATIONS, createInitialStations())),
  );
  const [transactions, setTransactions] = useState<TransactionRecord[]>(() =>
    sanitizeTransactions(readLocalJson(LOCAL_KEYS.TRANSACTIONS, [])),
  );
  const [debtors, setDebtors] = useState<DebtorRecord[]>(() =>
    sanitizeDebtors(readLocalJson(LOCAL_KEYS.DEBTORS, [])),
  );
  const [sharedAiEvents, setSharedAiEvents] = useState<SharedAiEventRecord[]>(() => {
    const raw = readLocalJson<unknown[]>(LOCAL_KEYS.SHARED_AI_EVENTS, []);
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is SharedAiEventRecord => Boolean(item && typeof item === 'object' && 'id' in item))
      .slice(0, 60);
  });
  const [alerts, setAlerts] = useState<ActivityAlert[]>(() =>
    sanitizeAlerts(readLocalJson(LOCAL_KEYS.ALERTS, [])),
  );
  const [buffetCart, setBuffetCart] = useState<Record<string, number>>(() =>
    sanitizeBuffetCart(readLocalJson(LOCAL_KEYS.BUFFET_CART, {})),
  );
  const [buffetPriceOverrides, setBuffetPriceOverrides] = useState<
    Record<string, number>
  >(() => sanitizeBuffetPrices(readLocalJson(LOCAL_KEYS.BUFFET_PRICES, {})));
  const [coffeeOrders, setCoffeeOrders] = useState<CoffeeOrderRecord[]>(() =>
    sanitizeCoffeeOrders(readLocalJson(LOCAL_KEYS.COFFEE_ORDERS, [])),
  );
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>(() =>
    sanitizeWaitlist(readLocalJson(LOCAL_KEYS.WAITLIST, [])),
  );
  const [customers, setCustomers] = useState<CustomerRecord[]>(() =>
    sanitizeCustomers(readLocalJson(LOCAL_KEYS.CUSTOMERS, [])),
  );
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(() =>
    sanitizeExpenses(readLocalJson(LOCAL_KEYS.EXPENSES, [])),
  );
  const [shiftClosings, setShiftClosings] = useState<ShiftClosingRecord[]>(() =>
    sanitizeShiftClosings(readLocalJson(LOCAL_KEYS.SHIFT_CLOSINGS, [])),
  );
  const [tournaments, setTournaments] = useState<TournamentRecord[]>(() =>
    sanitizeTournaments(readLocalJson(LOCAL_KEYS.TOURNAMENTS, [])),
  );
  const [creditLedger, setCreditLedger] = useState<CreditLedgerEntry[]>(() =>
    sanitizeCreditLedger(readLocalJson(LOCAL_KEYS.CREDIT_LEDGER, [])),
  );
  const [dailyRevenueOverrides, setDailyRevenueOverrides] =
    useState<DailyRevenueOverridesMap>(() =>
      sanitizeDailyRevenueOverrides(
        readLocalJson(LOCAL_KEYS.DAILY_REVENUE_OVERRIDES, {}),
      ),
    );
  const dailyRevenueOverridesRef = useRef<DailyRevenueOverridesMap>(
    dailyRevenueOverrides,
  );
  dailyRevenueOverridesRef.current = dailyRevenueOverrides;
  const [idbReady, setIdbReady] = useState<boolean>(false);
  const [selectedBuffetStation, setSelectedBuffetStation] = useState<
    1 | 2 | 3 | 4
  >(1);
  const [liveToastAlerts, setLiveToastAlerts] = useState<ActivityAlert[]>([]);
  const [unreadAlertsCount, setUnreadAlertsCount] = useState<number>(0);

  const [checkoutReq, setCheckoutReq] = useState<CheckoutRequest | null>(null);
  const [buffetModalStationNumber, setBuffetModalStationNumber] = useState<
    1 | 2 | 3 | 4 | null
  >(null);
  const [transferSourceStationNumber, setTransferSourceStationNumber] =
    useState<1 | 2 | 3 | 4 | null>(null);
  const [managerUnlocked, setManagerUnlocked] = useState<boolean>(false);
  const [managerAuthPrompt, setManagerAuthPrompt] = useState<{
    action: 'settings' | 'signout';
    targetTab?: SettingsTabId;
    title: string;
  } | null>(null);
  const lastAlarmPingRef = useRef<Record<number, number>>({});
  const fiveMinBeepRef = useRef<Record<string, boolean>>({});
  const endAlarmPlayedRef = useRef<Record<string, boolean>>({});
  const lastStationWriteAtRef = useRef<Record<number, number>>({});
  const lastDebtorsWriteAtRef = useRef<number>(0);
  const checkoutInFlightRef = useRef<Set<number>>(new Set());
  const voiceAnnouncedRef = useRef<Record<string, number>>((() => {
    try {
      const raw = localStorage.getItem(LOCAL_KEYS.VOICE_ANNOUNCED_FLAGS);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const now = Date.now();
      const maxAgeMs = 48 * 60 * 60 * 1000;
      const cleaned: Record<string, number> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isFinite(v) && now - v < maxAgeMs) {
          cleaned[k] = v;
        }
      }
      return cleaned;
    } catch {
      return {};
    }
  })());
  const markVoiceAnnounced = useCallback((key: string) => {
    const now = Date.now();
    const maxAgeMs = 48 * 60 * 60 * 1000;
    const next: Record<string, number> = {};
    for (const [k, v] of Object.entries(voiceAnnouncedRef.current)) {
      if (now - v < maxAgeMs) next[k] = v;
    }
    next[key] = now;
    const entries = Object.entries(next);
    if (entries.length > 200) {
      entries.sort((a, b) => a[1] - b[1]);
      for (let i = 0; i < entries.length - 200; i++) {
        delete next[entries[i][0]];
      }
    }
    voiceAnnouncedRef.current = next;
    safeSetLocalStorage(LOCAL_KEYS.VOICE_ANNOUNCED_FLAGS, JSON.stringify(next));
  }, []);
  useEffect(() => {
    const unlock = () => {
      unlockAudioAndSpeech();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true, once: true });
    window.addEventListener('keydown', unlock, { passive: true, once: true });
    window.addEventListener('touchstart', unlock, { passive: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
  }, []);
  const autoOpenedAlarmRef = useRef<Record<string, boolean>>({});
  const migratedUidRef = useRef<string | null>(null);
  const settingsRef = useRef<ShopSettings>(settings);
  const stationsRef = useRef<StationState[]>(stations);
  const transactionsRef = useRef<TransactionRecord[]>(transactions);
  const debtorsRef = useRef<DebtorRecord[]>(debtors);
  const sharedAiEventsRef = useRef<SharedAiEventRecord[]>(sharedAiEvents);
  const alertsRef = useRef<ActivityAlert[]>(alerts);
  const waitlistRef = useRef<WaitlistEntry[]>(waitlist);
  const customersRef = useRef<CustomerRecord[]>(customers);
  const creditLedgerRef = useRef<CreditLedgerEntry[]>(creditLedger);
  const buffetPriceOverridesRef = useRef<Record<string, number>>(buffetPriceOverrides);
  const [liteMode, setLiteMode] = useState<boolean>(() => detectInitialLiteMode());
  const toggleLiteMode = useCallback(() => {
    setLiteMode((prev) => {
      const next = !prev;
      safeSetLocalStorage(LOCAL_KEYS.LITE_MODE, next ? '1' : '0');
      return next;
    });
  }, []);
  const keepAwakeSupported =
    typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const [keepAwake, setKeepAwake] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LOCAL_KEYS.KEEP_AWAKE) === '1';
    } catch {
      return false;
    }
  });
  const toggleKeepAwake = useCallback(() => {
    setKeepAwake((prev) => {
      const next = !prev;
      safeSetLocalStorage(LOCAL_KEYS.KEEP_AWAKE, next ? '1' : '0');
      return next;
    });
  }, []);
  const [lastBackupAt, setLastBackupAt] = useState<LastBackupRecord | null>(() => {
    const saved = readLocalJson<Partial<LastBackupRecord> | null>(
      LOCAL_KEYS.LAST_BACKUP_AT,
      null,
    );
    if (
      saved &&
      typeof saved.timestampMs === 'number' &&
      saved.timestampMs > 0 &&
      typeof saved.jalaliDate === 'string' &&
      typeof saved.jalaliTime === 'string'
    ) {
      return {
        timestampMs: saved.timestampMs,
        jalaliDate: saved.jalaliDate,
        jalaliTime: saved.jalaliTime,
      };
    }
    return null;
  });
  const inFlightCreditTokensRef = useRef<Set<string>>(new Set());
  const transferLockRef = useRef<boolean>(false);
  const quickBgSaveTimerRef = useRef<number | null>(null);
  const initialAlertsLoadedRef = useRef<boolean>(false);
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const listenerAttachedAtRef = useRef<number>(Date.now());
  const lastSettingsWriteAtRef = useRef<number>(0);
  const inFlightSettingsWriteCountRef = useRef<number>(0);
  const lastStationColorWriteAtRef = useRef<Record<'1' | '2' | '3' | '4', number>>({
    '1': 0,
    '2': 0,
    '3': 0,
    '4': 0,
  });
  const syncedMissingColorsToCloudRef = useRef<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('lite-mode', liteMode);
  }, [liteMode]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    stationsRef.current = stations;
  }, [stations]);

  useEffect(() => {
    transactionsRef.current = transactions;
  }, [transactions]);

  useEffect(() => {
    debtorsRef.current = debtors;
  }, [debtors]);

  useEffect(() => {
    alertsRef.current = alerts;
  }, [alerts]);

  useEffect(() => {
    waitlistRef.current = waitlist;
  }, [waitlist]);

  useEffect(() => {
    customersRef.current = customers;
  }, [customers]);

  useEffect(() => {
    creditLedgerRef.current = creditLedger;
  }, [creditLedger]);

  useEffect(() => {
    buffetPriceOverridesRef.current = buffetPriceOverrides;
  }, [buffetPriceOverrides]);

  // Flush any queued debounced Firestore writes before tab hide/switch or page unload
  useEffect(() => {
    const flushNow = () => {
      void flushAllDebouncedWrites();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
    };
  }, []);

  // Recover from IndexedDB on startup if any LocalStorage key was cleared or overflowed
  useEffect(() => {
    let active = true;
    (async () => {
      const idb = await readAllIndexedDb();
      if (!active) return;

      const missingInLs = (key: string) => {
        try {
          return localStorage.getItem(key) === null;
        } catch {
          return true;
        }
      };

      const idbSavedColors = extractValidStationColorOverrides(
        idb[LOCAL_KEYS.STATION_COLORS],
      );
      if (missingInLs(LOCAL_KEYS.SETTINGS) && idb[LOCAL_KEYS.SETTINGS] !== undefined) {
        const recoveredRaw = sanitizeSettings(idb[LOCAL_KEYS.SETTINGS]);
        const currentSavedColors = readSavedStationColorsLocal();
        const mergedColors = sanitizeStationColors(
          currentSavedColors,
          sanitizeStationColors(idbSavedColors, recoveredRaw.stationColors),
        );
        const recovered: ShopSettings = { ...recoveredRaw, stationColors: mergedColors };
        settingsRef.current = recovered;
        setSettings(recovered);
        safeSetLocalStorage(LOCAL_KEYS.SETTINGS, JSON.stringify(recovered));
        if (Object.keys(idbSavedColors).length > 0 || Object.keys(currentSavedColors).length > 0) {
          safeSetLocalStorage(LOCAL_KEYS.STATION_COLORS, JSON.stringify(mergedColors));
        }
      } else if (missingInLs(LOCAL_KEYS.STATION_COLORS) && Object.keys(idbSavedColors).length > 0) {
        const mergedColors = sanitizeStationColors(
          idbSavedColors,
          settingsRef.current.stationColors,
        );
        const nextWithColors: ShopSettings = {
          ...settingsRef.current,
          stationColors: mergedColors,
        };
        settingsRef.current = nextWithColors;
        setSettings(nextWithColors);
        safeSetLocalStorage(LOCAL_KEYS.SETTINGS, JSON.stringify(nextWithColors));
        safeSetLocalStorage(LOCAL_KEYS.STATION_COLORS, JSON.stringify(mergedColors));
      }
      if (missingInLs(LOCAL_KEYS.STATIONS) && idb[LOCAL_KEYS.STATIONS] !== undefined) {
        const recovered = sanitizeStations(idb[LOCAL_KEYS.STATIONS]);
        setStations(recovered);
        safeSetLocalStorage(LOCAL_KEYS.STATIONS, JSON.stringify(recovered));
      }
      if (
        missingInLs(LOCAL_KEYS.TRANSACTIONS) &&
        idb[LOCAL_KEYS.TRANSACTIONS] !== undefined
      ) {
        const recovered = sanitizeTransactions(idb[LOCAL_KEYS.TRANSACTIONS]);
        setTransactions(recovered);
        safeSetLocalStorage(LOCAL_KEYS.TRANSACTIONS, JSON.stringify(recovered));
      }
      if (missingInLs(LOCAL_KEYS.DEBTORS) && idb[LOCAL_KEYS.DEBTORS] !== undefined) {
        const recovered = sanitizeDebtors(idb[LOCAL_KEYS.DEBTORS]);
        setDebtors(recovered);
        safeSetLocalStorage(LOCAL_KEYS.DEBTORS, JSON.stringify(recovered));
      }
      if (missingInLs(LOCAL_KEYS.ALERTS) && idb[LOCAL_KEYS.ALERTS] !== undefined) {
        const recovered = sanitizeAlerts(idb[LOCAL_KEYS.ALERTS]);
        setAlerts(recovered);
        safeSetLocalStorage(LOCAL_KEYS.ALERTS, JSON.stringify(recovered));
      }
      if (
        missingInLs(LOCAL_KEYS.BUFFET_CART) &&
        idb[LOCAL_KEYS.BUFFET_CART] !== undefined
      ) {
        const recovered = sanitizeBuffetCart(idb[LOCAL_KEYS.BUFFET_CART]);
        setBuffetCart(recovered);
        safeSetLocalStorage(LOCAL_KEYS.BUFFET_CART, JSON.stringify(recovered));
      }
      if (
        missingInLs(LOCAL_KEYS.BUFFET_PRICES) &&
        idb[LOCAL_KEYS.BUFFET_PRICES] !== undefined
      ) {
        const recovered = sanitizeBuffetPrices(idb[LOCAL_KEYS.BUFFET_PRICES]);
        setBuffetPriceOverrides(recovered);
        safeSetLocalStorage(LOCAL_KEYS.BUFFET_PRICES, JSON.stringify(recovered));
      }
      if (
        missingInLs(LOCAL_KEYS.COFFEE_ORDERS) &&
        idb[LOCAL_KEYS.COFFEE_ORDERS] !== undefined
      ) {
        const recovered = sanitizeCoffeeOrders(idb[LOCAL_KEYS.COFFEE_ORDERS]);
        setCoffeeOrders(recovered);
        safeSetLocalStorage(LOCAL_KEYS.COFFEE_ORDERS, JSON.stringify(recovered));
      }
      if (missingInLs(LOCAL_KEYS.WAITLIST) && idb[LOCAL_KEYS.WAITLIST] !== undefined) {
        const recovered = sanitizeWaitlist(idb[LOCAL_KEYS.WAITLIST]);
        setWaitlist(recovered);
        safeSetLocalStorage(LOCAL_KEYS.WAITLIST, JSON.stringify(recovered));
      }
      if (missingInLs(LOCAL_KEYS.CUSTOMERS) && idb[LOCAL_KEYS.CUSTOMERS] !== undefined) {
        const recovered = sanitizeCustomers(idb[LOCAL_KEYS.CUSTOMERS]);
        setCustomers(recovered);
        safeSetLocalStorage(LOCAL_KEYS.CUSTOMERS, JSON.stringify(recovered));
      }
      if (missingInLs(LOCAL_KEYS.EXPENSES) && idb[LOCAL_KEYS.EXPENSES] !== undefined) {
        const recovered = sanitizeExpenses(idb[LOCAL_KEYS.EXPENSES]);
        setExpenses(recovered);
        safeSetLocalStorage(LOCAL_KEYS.EXPENSES, JSON.stringify(recovered));
      }
      if (
        missingInLs(LOCAL_KEYS.SHIFT_CLOSINGS) &&
        idb[LOCAL_KEYS.SHIFT_CLOSINGS] !== undefined
      ) {
        const recovered = sanitizeShiftClosings(idb[LOCAL_KEYS.SHIFT_CLOSINGS]);
        setShiftClosings(recovered);
        safeSetLocalStorage(LOCAL_KEYS.SHIFT_CLOSINGS, JSON.stringify(recovered));
      }
      if (
        missingInLs(LOCAL_KEYS.TOURNAMENTS) &&
        idb[LOCAL_KEYS.TOURNAMENTS] !== undefined
      ) {
        const recovered = sanitizeTournaments(idb[LOCAL_KEYS.TOURNAMENTS]);
        setTournaments(recovered);
        safeSetLocalStorage(LOCAL_KEYS.TOURNAMENTS, JSON.stringify(recovered));
      }
      if (
        missingInLs(LOCAL_KEYS.CREDIT_LEDGER) &&
        idb[LOCAL_KEYS.CREDIT_LEDGER] !== undefined
      ) {
        const recovered = sanitizeCreditLedger(idb[LOCAL_KEYS.CREDIT_LEDGER]);
        setCreditLedger(recovered);
        safeSetLocalStorage(LOCAL_KEYS.CREDIT_LEDGER, JSON.stringify(recovered));
      }
      if (
        missingInLs(LOCAL_KEYS.CUSTOM_BG_IMAGE) &&
        typeof idb[LOCAL_KEYS.CUSTOM_BG_IMAGE] === 'string' &&
        (idb[LOCAL_KEYS.CUSTOM_BG_IMAGE] as string).startsWith('data:image/')
      ) {
        const recoveredImg = idb[LOCAL_KEYS.CUSTOM_BG_IMAGE] as string;
        setCustomBgImage(recoveredImg);
        safeSetLocalStorage(LOCAL_KEYS.CUSTOM_BG_IMAGE, recoveredImg);
      }

      setIdbReady(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (liveToastAlerts.length === 0) return;
    const timer = window.setTimeout(() => {
      setLiveToastAlerts([]);
    }, 22000);
    return () => window.clearTimeout(timer);
  }, [liveToastAlerts]);

  useEffect(() => {
    if (!authError) return;
    const timer = window.setTimeout(() => setAuthError(null), 7000);
    return () => window.clearTimeout(timer);
  }, [authError]);

  useEffect(() => {
    const syncClock = () => setNowMs(Date.now());
    const id = window.setInterval(syncClock, 1000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncClock();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', syncClock);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', syncClock);
    };
  }, []);

  const stationActivitySummary = useMemo(() => {
    let activeCount = 0;
    const alarmNumbers: number[] = [];
    for (const st of stations) {
      const mainActive = st.status !== 'idle';
      const coActive = st.coPlayer?.status !== 'idle';
      if (mainActive || coActive) {
        activeCount += 1;
      }
      if (st.status === 'alarm' || st.coPlayer?.status === 'alarm') {
        alarmNumbers.push(st.stationNumber);
      }
    }
    return { activeCount, alarmNumbers };
  }, [stations]);

  const hasActiveConsole = stationActivitySummary.activeCount > 0;

  useEffect(() => {
    const defaultTitle = 'mrfifa — مدیریت گیم نت';
    if (stationActivitySummary.alarmNumbers.length > 0) {
      document.title = `🔴 زنگ! دستگاه ${stationActivitySummary.alarmNumbers.join('، ')} · mrfifa`;
    } else if (stationActivitySummary.activeCount > 0) {
      document.title = `(${stationActivitySummary.activeCount} فعال) ${defaultTitle}`;
    } else {
      document.title = defaultTitle;
    }
    return () => {
      document.title = defaultTitle;
    };
  }, [stationActivitySummary]);

  useEffect(() => {
    if (!hasActiveConsole) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasActiveConsole]);

  useEffect(() => {
    if (!keepAwake || !hasActiveConsole || !keepAwakeSupported) return;
    type WakeLockSentinelLike = { release: () => Promise<void> };
    const wakeLockApi = (
      navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      }
    ).wakeLock;
    if (!wakeLockApi) return;

    let cancelled = false;
    let sentinel: WakeLockSentinelLike | null = null;

    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        if (sentinel) return;
        const next = await wakeLockApi.request('screen');
        if (cancelled) {
          void next.release().catch(() => {});
          return;
        }
        sentinel = next;
      } catch {
        // Ignore browser rejection (e.g. battery saver or unsupported context)
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      } else {
        sentinel = null;
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (sentinel) {
        const toRelease = sentinel;
        sentinel = null;
        void toRelease.release().catch(() => {});
      }
    };
  }, [keepAwake, hasActiveConsole, keepAwakeSupported]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Dual-persist all app domains continuously to LocalStorage + IndexedDB
  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.SETTINGS, settings);
  }, [settings, idbReady]);

  useEffect(() => {
    const faEntry =
      UI_FONT_FA_OPTIONS.find((item) => item.id === settings.uiFontFa) ??
      UI_FONT_FA_OPTIONS[0];
    const enEntry =
      UI_FONT_EN_OPTIONS.find((item) => item.id === settings.uiFontEn) ??
      UI_FONT_EN_OPTIONS[0];
    document.documentElement.style.setProperty('--app-font-fa', faEntry.fontFamily);
    document.documentElement.style.setProperty('--app-font-en', enEntry.fontFamily);
    loadActiveFonts(settings.brandFont, settings.uiFontFa, settings.uiFontEn);
  }, [settings.brandFont, settings.uiFontFa, settings.uiFontEn]);

  useEffect(() => {
    const isDarkMode = settings.colorMode !== 'light';
    document.documentElement.classList.toggle('dark', isDarkMode);

    const surfaceEntry =
      SURFACE_THEMES[settings.surfaceTheme] ?? SURFACE_THEMES.slate;
    const rawBg = (settings.bgColor || '').trim();
    const activeBgColor = /^#[0-9a-fA-F]{3,8}$/.test(rawBg)
      ? rawBg
      : isDarkMode
        ? surfaceEntry.pageBg
        : surfaceEntry.lightPageBg;

    document.documentElement.style.backgroundColor = activeBgColor;
    document.body.style.backgroundColor = activeBgColor;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', activeBgColor);
    }
  }, [settings.colorMode, settings.bgColor, settings.surfaceTheme]);

  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.STATIONS, stations);
  }, [stations, idbReady]);

  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.TRANSACTIONS, transactions);
  }, [transactions, idbReady]);

  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.DEBTORS, debtors);
  }, [debtors, idbReady]);

  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.ALERTS, alerts.slice(0, 120));
  }, [alerts, idbReady]);

  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.BUFFET_CART, buffetCart);
  }, [buffetCart, idbReady]);

  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.BUFFET_PRICES, buffetPriceOverrides);
  }, [buffetPriceOverrides, idbReady]);

  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.COFFEE_ORDERS, coffeeOrders.slice(0, 100));
  }, [coffeeOrders, idbReady]);

  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.WAITLIST, waitlist.slice(0, 100));
  }, [waitlist, idbReady]);

  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.CUSTOMERS, customers.slice(0, 300));
  }, [customers, idbReady]);

  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.EXPENSES, expenses.slice(0, 300));
  }, [expenses, idbReady]);

  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.SHIFT_CLOSINGS, shiftClosings.slice(0, 120));
  }, [shiftClosings, idbReady]);

  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.TOURNAMENTS, tournaments.slice(0, 40));
  }, [tournaments, idbReady]);

  useEffect(() => {
    if (!idbReady) return;
    persistDualJson(LOCAL_KEYS.CREDIT_LEDGER, creditLedger.slice(0, 500));
  }, [creditLedger, idbReady]);

  const uid = user?.uid ?? null;
  const activeWorkspaceId = uid ? linkedShopId || uid : null;
  const {
    recordChannelSnapshot,
    recordChannelError,
    ...networkDiagnostics
  } = useNetworkDiagnostics({ activeWorkspaceId, authReady });
  const isOnline = networkDiagnostics.isOnline;
  const topSyncStatus: 'synced' | 'syncing' | 'offline' =
    !isOnline ||
    networkDiagnostics.cloudState === 'offline_cached' ||
    networkDiagnostics.cloudState === 'error' ||
    networkDiagnostics.cloudState === 'disconnected'
      ? 'offline'
      : networkDiagnostics.cloudState === 'syncing'
        ? 'syncing'
        : 'synced';

  // One-time safe migration of local data when first connecting own cloud workspace
  useEffect(() => {
    if (!authReady || !uid || activeWorkspaceId !== uid) return;
    if (migratedUidRef.current === uid) return;
    migratedUidRef.current = uid;

    (async () => {
      try {
        const settingsRef = doc(db, 'workspaces', uid, 'config', 'settings');
        const snap = await getDoc(settingsRef);
        if (!snap.exists()) {
          await setDoc(settingsRef, buildFirestoreSettingsPayload(uid, settings));

          const activeLocalStations = stations.filter(
            (s) => s.status !== 'idle' || (s.buffetAmount ?? 0) > 0,
          );
          for (const st of activeLocalStations) {
            await setDoc(
              doc(db, 'workspaces', uid, 'stations', String(st.stationNumber)),
              buildFirestoreStationDocPayload(uid, st),
            );
          }

          await syncWorkspaceCollectionsToCloud({
            db,
            workspaceId: uid,
            transactions,
            debtors,
            coffeeOrders,
            waitlist,
            customers,
            expenses,
            shiftClosings,
            tournaments,
            creditLedger,
            buffetPriceOverrides,
          });
        }
      } catch (err) {
        if (isTransientNetworkError(err)) {
          migratedUidRef.current = null;
          return;
        }
        handleFirestoreError(err, OperationType.WRITE, `workspaces/${uid}/config/settings`);
      }
    })();
    // Intentionally run once per signed-in uid
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, uid, activeWorkspaceId]);

  useEffect(() => {
    if (!authReady || !activeWorkspaceId) return;

    const handleSnapshotError = (
      channel: SyncChannelKey,
      err: unknown,
      op: OperationType,
      path: string,
    ) => {
      recordChannelError(channel, err);
      if (isTransientNetworkError(err)) {
        return;
      }
      handleFirestoreError(err, op, path);
    };

    const settingsPath = `workspaces/${activeWorkspaceId}/config/settings`;
    const unsubSettings = onSnapshot(
      doc(db, 'workspaces', activeWorkspaceId, 'config', 'settings'),
      { includeMetadataChanges: true },
      (snap) => {
        recordChannelSnapshot('settings', snap.metadata, snap.exists() ? 1 : 0);
        if (snap.exists()) {
          const d = snap.data();
          const migrated = migrateRatesAndFont(
            d.rate2Controllers,
            d.rate3Controllers,
            d.rate4Controllers,
            d.uiFontFa,
          );
          const nextSettings: ShopSettings = {
            rate2Controllers: migrated.rate2Controllers,
            rate3Controllers: migrated.rate3Controllers,
            rate4Controllers: migrated.rate4Controllers,
            overtimeRatePerHour: Number(
              d.overtimeRatePerHour ?? DEFAULT_SHOP_SETTINGS.overtimeRatePerHour,
            ),
            extraRoundPrice: Number(
              d.extraRoundPrice ?? DEFAULT_SHOP_SETTINGS.extraRoundPrice,
            ),
            coPlayerRatePerHour: Number(
              d.coPlayerRatePerHour ?? DEFAULT_SHOP_SETTINGS.coPlayerRatePerHour,
            ),
            roundingStep: isValidRoundingStep(d.roundingStep)
              ? (Number(d.roundingStep) as RoundingStep)
              : DEFAULT_SHOP_SETTINGS.roundingStep,
            dailyCostPerConsole: Number(d.dailyCostPerConsole ?? 0),
            posMode: d.posMode ?? 'manual',
            posEndpoint: String(d.posEndpoint ?? ''),
            soundEnabled: Boolean(d.soundEnabled ?? true),
            voiceAlertsEnabled: Boolean(d.voiceAlertsEnabled ?? true),
            voiceGender: d.voiceGender === 'female' ? 'female' : 'male',
            voiceName:
              typeof d.voiceName === 'string' ? d.voiceName.trim().slice(0, 160) : '',
            voiceRepeatMode: d.voiceRepeatMode === 'alarm' ? 'alarm' : 'once',
            themeColor: String(d.themeColor || DEFAULT_SHOP_SETTINGS.themeColor),
            surfaceTheme: (d.surfaceTheme || DEFAULT_SHOP_SETTINGS.surfaceTheme) as SurfaceThemeId,
            backgroundId: normalizeBackgroundId(d.backgroundId),
            bgColor: sanitizeColorHex(
              d.bgColor,
              DEFAULT_SHOP_SETTINGS.bgColor || '#080d14',
            ),
            brandColor:
              typeof d.brandColor === 'string' && d.brandColor.length >= 4
                ? d.brandColor
                : DEFAULT_SHOP_SETTINGS.brandColor,
            brandFont: isValidBrandFontId(d.brandFont)
              ? d.brandFont
              : DEFAULT_SHOP_SETTINGS.brandFont,
            brandSize: isValidBrandSizeId(d.brandSize)
              ? d.brandSize
              : DEFAULT_SHOP_SETTINGS.brandSize,
            uiFontFa: migrated.uiFontFa,
            uiFontEn: isValidUiFontEn(d.uiFontEn)
              ? d.uiFontEn
              : DEFAULT_SHOP_SETTINGS.uiFontEn,
            coOwnerEmail: String(d.coOwnerEmail || ''),
            tamperAlertsEnabled: Boolean(
              d.tamperAlertsEnabled ?? DEFAULT_SHOP_SETTINGS.tamperAlertsEnabled,
            ),
            colorMode: isValidColorMode(d.colorMode)
              ? d.colorMode
              : DEFAULT_SHOP_SETTINGS.colorMode,
            statsPinHash:
              typeof d.statsPinHash === 'string'
                ? d.statsPinHash.slice(0, 128)
                : '',
            loyaltyHoursTarget: Math.max(
              SCHEMA_LIMITS.LOYALTY_HOURS_MIN,
              Math.min(
                SCHEMA_LIMITS.LOYALTY_HOURS_MAX,
                Math.round(
                  Number(d.loyaltyHoursTarget) ||
                    DEFAULT_SHOP_SETTINGS.loyaltyHoursTarget ||
                    10,
                ),
              ),
            ),
            stationColors: (() => {
              const nowTs = Date.now();
              const localSaved = readSavedStationColorsLocal();
              const localCurrent = settingsRef.current.stationColors || DEFAULT_STATION_COLORS;
              const remoteOverrides = extractValidStationColorOverrides(
                d.stationColors ?? d.deviceColors,
              );
              const resolved: StationColorMap = { ...DEFAULT_STATION_COLORS };
              for (const k of ['1', '2', '3', '4'] as const) {
                const recentlyEdited =
                  nowTs - (lastStationColorWriteAtRef.current[k] || 0) < 10000;
                if (recentlyEdited) {
                  resolved[k] = sanitizeColorHex(localCurrent[k], DEFAULT_STATION_COLORS[k]);
                } else if (remoteOverrides[k]) {
                  resolved[k] = remoteOverrides[k]!;
                } else if (localSaved[k]) {
                  resolved[k] = localSaved[k]!;
                } else {
                  resolved[k] = sanitizeColorHex(localCurrent[k], DEFAULT_STATION_COLORS[k]);
                }
              }
              return resolved;
            })(),
            stationTitleSize: isValidStationTitleSize(d.stationTitleSize)
              ? d.stationTitleSize
              : DEFAULT_SHOP_SETTINGS.stationTitleSize || 'lg',
            bankCards: sanitizeBankCards(d.bankCards),
            debtorSyncEnabled: Boolean(d.debtorSyncEnabled ?? false),
            debtorWebhookUrl: sanitizeWebhookUrl(d.debtorWebhookUrl),
          };
          const elapsedSinceWrite = Date.now() - lastSettingsWriteAtRef.current;
          if (
            hasPendingDebouncedWrite('settings') ||
            inFlightSettingsWriteCountRef.current > 0 ||
            (snap.metadata.fromCache && elapsedSinceWrite < 15000) ||
            elapsedSinceWrite < 3000
          ) {
            return;
          }
          const resolvedStationColors: StationColorMap = sanitizeStationColors(
            nextSettings.stationColors,
          );
          const remoteOverrides = extractValidStationColorOverrides(
            d.stationColors ?? d.deviceColors,
          );
          const remoteMissingColors =
            Object.keys(remoteOverrides).length < 4 &&
            Object.keys(readSavedStationColorsLocal()).length > 0;
          const colorsChangedFromRef = (['1', '2', '3', '4'] as const).some(
            (k) =>
              (settingsRef.current.stationColors?.[k] || '').toLowerCase() !==
              resolvedStationColors[k].toLowerCase(),
          );
          settingsRef.current = nextSettings;
          setSettings(nextSettings);
          if (colorsChangedFromRef && Object.keys(remoteOverrides).length > 0) {
            persistStationColorsLocal(resolvedStationColors);
          }

          const hasLegacyAnimBg =
            typeof d.backgroundId === 'string' && d.backgroundId.startsWith('anim-');
          const needsColorBackfill =
            remoteMissingColors &&
            syncedMissingColorsToCloudRef.current !== activeWorkspaceId;
          if (
            (migrated.ratesMigrated || hasLegacyAnimBg || needsColorBackfill) &&
            activeWorkspaceId === uid
          ) {
            if (needsColorBackfill) {
              syncedMissingColorsToCloudRef.current = activeWorkspaceId;
            }
            void setDoc(
              doc(db, 'workspaces', activeWorkspaceId, 'config', 'settings'),
              buildFirestoreSettingsPayload(activeWorkspaceId, nextSettings),
            ).catch(() => {});
          }
        }
      },
      (err) => {
        handleSnapshotError('settings', err, OperationType.GET, settingsPath);
      },
    );

    const stationsPath = `workspaces/${activeWorkspaceId}/stations`;
    const stationsQuery = query(
      collection(db, 'workspaces', activeWorkspaceId, 'stations'),
      where('ownerId', '==', activeWorkspaceId),
      limit(4),
    );
    const unsubStations = onSnapshot(
      stationsQuery,
      { includeMetadataChanges: true },
      (snap) => {
        recordChannelSnapshot('stations', snap.metadata, snap.docs.length);
        const base = createInitialStations();
        snap.docs.forEach((docSnap) => {
          const d = docSnap.data();
          const num = Number(d.stationNumber) as 1 | 2 | 3 | 4;
          if (num >= 1 && num <= 4) {
            base[num - 1] = {
              ...base[num - 1],
              stationNumber: num,
              status: d.status || 'idle',
              mode: d.mode || 'timed',
              controllers: (Number(d.controllers) || 2) as ControllerCount,
              startTimeMs: Number(d.startTimeMs) || 0,
              targetEndTimeMs: Number(d.targetEndTimeMs) || 0,
              durationMinutes: Number(d.durationMinutes) || 0,
              isPaused: Boolean(d.isPaused ?? false),
              pausedAtMs: Number(d.pausedAtMs) || 0,
              accumulatedPausedMs: Number(d.accumulatedPausedMs) || 0,
              alarmSound: (d.alarmSound || base[num - 1].alarmSound) as AlarmSoundType,
              customerName: String(d.customerName || ''),
              roundingMode: isValidRoundingMode(d.roundingMode)
                ? d.roundingMode
                : 'none',
              manualAdjustment: Math.max(
                -SCHEMA_LIMITS.MAX_AMOUNT,
                Math.min(
                  SCHEMA_LIMITS.MAX_AMOUNT,
                  Math.round(Number(d.manualAdjustment) || 0),
                ),
              ),
              buffetAmount: Math.max(0, Number(d.buffetAmount) || 0),
              buffetSummary: String(d.buffetSummary || ''),
              extraRounds: Math.max(0, Math.min(999, Math.floor(Number(d.extraRounds) || 0))),
              coPlayer: sanitizeCoPlayer(d.coPlayer),
              prepaidAmount: Math.max(
                0,
                Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(d.prepaidAmount) || 0)),
              ),
              prepaidMethod: isValidPrepaidMethod(d.prepaidMethod)
                ? d.prepaidMethod
                : 'none',
              prepaidCashAmount: Math.max(
                0,
                Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(d.prepaidCashAmount) || 0)),
              ),
              prepaidCardId: String(d.prepaidCardId || '').slice(0, 64),
              prepaidRef: String(d.prepaidRef || '').slice(0, SCHEMA_LIMITS.POS_REF_MAX),
              alert5Sent: Boolean(d.alert5Sent),
              alertEndSent: Boolean(d.alertEndSent),
            };
          }
        });
        if (
          snap.metadata.fromCache &&
          snap.docs.length === 0 &&
          stationsRef.current.some(
            (s) =>
              s.status !== 'idle' ||
              (s.buffetAmount ?? 0) > 0 ||
              (s.prepaidAmount ?? 0) > 0 ||
              s.coPlayer?.status !== 'idle',
          )
        ) {
          return;
        }
        const currentLocal = stationsRef.current;
        const snapshotNow = Date.now();
        for (const num of [1, 2, 3, 4] as const) {
          const lastWriteAt = lastStationWriteAtRef.current[num] || 0;
          const elapsedSinceWrite = snapshotNow - lastWriteAt;
          const protectLocal =
            hasPendingDebouncedWrite(`station:${num}`) ||
            (snap.metadata.fromCache && elapsedSinceWrite < 5000) ||
            (snap.metadata.hasPendingWrites && elapsedSinceWrite < 3000) ||
            elapsedSinceWrite < 1500;
          if (protectLocal) {
            const localSt = currentLocal.find((s) => s.stationNumber === num);
            if (localSt) base[num - 1] = localSt;
          }
        }
        stationsRef.current = base;
        setStations(base);
      },
      (err) => {
        handleSnapshotError('stations', err, OperationType.LIST, stationsPath);
      },
    );

    const txPath = `workspaces/${activeWorkspaceId}/transactions`;
    const txQuery = query(
      collection(db, 'workspaces', activeWorkspaceId, 'transactions'),
      where('ownerId', '==', activeWorkspaceId),
      limit(200),
    );
    const unsubTx = onSnapshot(
      txQuery,
      { includeMetadataChanges: true },
      (snap) => {
        recordChannelSnapshot('transactions', snap.metadata, snap.docs.length);
        const list: TransactionRecord[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const txType: TransactionRecord['type'] =
            d.type === 'debt_payment' || d.type === 'buffet' || d.type === 'coffee'
              ? d.type
              : 'session';
          return {
            id: docSnap.id,
            stationNumber: (Number(d.stationNumber) || 0) as 0 | 1 | 2 | 3 | 4,
            type: txType,
            controllers: (Number(d.controllers) || 2) as ControllerCount,
            mode: d.mode || 'timed',
            startTimeMs: Number(d.startTimeMs) || 0,
            endTimeMs: Number(d.endTimeMs) || 0,
            durationSeconds: Number(d.durationSeconds) || 0,
            amount: Number(d.amount) || 0,
            paymentMethod: normalizePaymentMethod(d.paymentMethod),
            posRef: String(d.posRef || ''),
            jalaliDate: String(d.jalaliDate || ''),
            jalaliMonth: String(d.jalaliMonth || ''),
            jalaliTime: String(d.jalaliTime || ''),
            note: String(d.note || ''),
            cardId: typeof d.cardId === 'string' ? d.cardId.slice(0, 64) : undefined,
            cardLabel:
              typeof d.cardLabel === 'string' ? d.cardLabel.slice(0, 60) : undefined,
            adjustmentAmount:
              typeof d.adjustmentAmount === 'number' && Number.isFinite(d.adjustmentAmount)
                ? Math.round(d.adjustmentAmount)
                : undefined,
          };
        });
        list.sort((a, b) => b.endTimeMs - a.endTimeMs);
        setTransactions(list);
      },
      (err) => {
        handleSnapshotError('transactions', err, OperationType.LIST, txPath);
      },
    );

    const debtorsPath = `workspaces/${activeWorkspaceId}/debtors`;
    const debtorsQuery = query(
      collection(db, 'workspaces', activeWorkspaceId, 'debtors'),
      where('ownerId', '==', activeWorkspaceId),
      limit(200),
    );
    const unsubDebtors = onSnapshot(
      debtorsQuery,
      { includeMetadataChanges: true },
      (snap) => {
        recordChannelSnapshot('debtors', snap.metadata, snap.docs.length);
        const list: DebtorRecord[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            firstName: String(d.firstName || ''),
            lastName: String(d.lastName || ''),
            phone: String(d.phone || ''),
            amount: Number(d.amount) || 0,
            originalAmount: Number(d.originalAmount) || 0,
            stationNumber: (Number(d.stationNumber) || 0) as 0 | 1 | 2 | 3 | 4,
            jalaliDate: String(d.jalaliDate || ''),
            jalaliTime: String(d.jalaliTime || ''),
            status: d.status || 'unpaid',
            note: String(d.note || ''),
            durationSeconds:
              typeof d.durationSeconds === 'number' && Number.isFinite(d.durationSeconds)
                ? Math.max(0, Math.round(d.durationSeconds))
                : undefined,
            settledMethod:
              d.settledMethod === 'cash' ||
              d.settledMethod === 'pos' ||
              d.settledMethod === 'card_to_card'
                ? d.settledMethod
                : undefined,
            settledCardId:
              typeof d.settledCardId === 'string' && d.settledCardId
                ? d.settledCardId.slice(0, 64)
                : undefined,
            settledRef:
              typeof d.settledRef === 'string' && d.settledRef
                ? d.settledRef.slice(0, SCHEMA_LIMITS.POS_REF_MAX)
                : undefined,
          };
        });
        list.sort((a, b) =>
          `${b.jalaliDate} ${b.jalaliTime}`.localeCompare(
            `${a.jalaliDate} ${a.jalaliTime}`,
          ),
        );
        const elapsedSinceDebtorsWrite = Date.now() - lastDebtorsWriteAtRef.current;
        if (
          (snap.metadata.fromCache && list.length === 0 && debtorsRef.current.length > 0) ||
          (snap.metadata.fromCache && elapsedSinceDebtorsWrite < 5000) ||
          (snap.metadata.hasPendingWrites && elapsedSinceDebtorsWrite < 3000) ||
          elapsedSinceDebtorsWrite < 1500
        ) {
          return;
        }
        debtorsRef.current = list;
        setDebtors(list);
      },
      (err) => {
        handleSnapshotError('debtors', err, OperationType.LIST, debtorsPath);
      },
    );

    initialAlertsLoadedRef.current = false;
    seenAlertIdsRef.current = new Set();
    listenerAttachedAtRef.current = Date.now();

    const alertsPath = `workspaces/${activeWorkspaceId}/alerts`;
    const alertsQuery = query(
      collection(db, 'workspaces', activeWorkspaceId, 'alerts'),
      where('ownerId', '==', activeWorkspaceId),
      limit(150),
    );
    const unsubAlerts = onSnapshot(
      alertsQuery,
      { includeMetadataChanges: true },
      (snap) => {
        recordChannelSnapshot('alerts', snap.metadata, snap.docs.length);
        const list: ActivityAlert[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            deviceId: String(d.deviceId || ''),
            deviceLabel: String(d.deviceLabel || 'دستگاه نامشخص'),
            stationNumber: (Number(d.stationNumber) || 0) as 0 | 1 | 2 | 3 | 4,
            category: (d.category || 'session') as AlertCategory,
            actionTitle: String(d.actionTitle || ''),
            details: String(d.details || ''),
            jalaliDate: String(d.jalaliDate || ''),
            jalaliTime: String(d.jalaliTime || ''),
            createdAtMs: Number(d.createdAtMs) || 0,
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setAlerts(list);

        if (!initialAlertsLoadedRef.current) {
          initialAlertsLoadedRef.current = true;
          list.forEach((item) => seenAlertIdsRef.current.add(item.id));
          return;
        }

        const newlyArrived = list.filter(
          (item) => !seenAlertIdsRef.current.has(item.id),
        );
        newlyArrived.forEach((item) => seenAlertIdsRef.current.add(item.id));

        const remoteFresh = newlyArrived.filter(
          (item) =>
            item.deviceId !== localDeviceId &&
            item.createdAtMs >= listenerAttachedAtRef.current - 15000,
        );

        if (remoteFresh.length > 0 && settingsRef.current.tamperAlertsEnabled) {
          setLiveToastAlerts((prev) => [...remoteFresh, ...prev].slice(0, 4));
          setUnreadAlertsCount((prev) => prev + remoteFresh.length);
          const first = remoteFresh[0];
          if (settingsRef.current.soundEnabled) {
            playActionChime(first.category === 'credit' ? 'checkout' : 'alert');
          }
          if (
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            const titlePrefix =
              first.category === 'credit'
                ? 'اعلان واریز حساب اعتباری mrfifa'
                : first.stationNumber > 0
                  ? `هشدار تغییر دستگاه ${first.stationNumber}`
                  : 'هشدار تغییر تنظیمات mrfifa';
            try {
              new Notification(`${titlePrefix} — ${first.actionTitle}`, {
                body: `${first.details ? `${first.details} | ` : ''}${first.deviceLabel} (${first.jalaliTime})`,
                icon: SHOP_ICON_PATH,
              });
            } catch {
              // Ignore notification creation errors in restricted environments
            }
          }
        }
      },
      (err) => {
        handleSnapshotError('alerts', err, OperationType.LIST, alertsPath);
      },
    );

    const coffeePath = `workspaces/${activeWorkspaceId}/coffeeOrders`;
    const coffeeQuery = query(
      collection(db, 'workspaces', activeWorkspaceId, 'coffeeOrders'),
      where('ownerId', '==', activeWorkspaceId),
      limit(100),
    );
    const unsubCoffee = onSnapshot(
      coffeeQuery,
      { includeMetadataChanges: true },
      (snap) => {
        recordChannelSnapshot('coffeeOrders', snap.metadata, snap.docs.length);
        const list: CoffeeOrderRecord[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const status: CoffeeOrderStatus =
            d.status === 'preparing' ||
            d.status === 'ready' ||
            d.status === 'delivered'
              ? d.status
              : 'queued';
          const paymentStatus: CoffeeOrderPaymentStatus =
            d.paymentStatus === 'paid_cash' ||
            d.paymentStatus === 'paid_pos' ||
            d.paymentStatus === 'paid_card_to_card' ||
            d.paymentStatus === 'added_to_station'
              ? d.paymentStatus
              : 'unpaid';
          return {
            id: docSnap.id,
            stationNumber: (Number(d.stationNumber) || 0) as 0 | 1 | 2 | 3 | 4,
            customerName: String(d.customerName || ''),
            itemsSummary: String(d.itemsSummary || ''),
            totalAmount: Number(d.totalAmount) || 0,
            status,
            paymentStatus,
            jalaliDate: String(d.jalaliDate || ''),
            jalaliTime: String(d.jalaliTime || ''),
            note: String(d.note || ''),
            createdAtMs: Number(d.createdAtMs) || 0,
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setCoffeeOrders(list);
      },
      (err) => {
        handleSnapshotError('coffeeOrders', err, OperationType.LIST, coffeePath);
      },
    );

    const waitlistPath = `workspaces/${activeWorkspaceId}/waitlist`;
    const unsubWaitlist = onSnapshot(
      query(
        collection(db, 'workspaces', activeWorkspaceId, 'waitlist'),
        where('ownerId', '==', activeWorkspaceId),
        limit(100),
      ),
      { includeMetadataChanges: true },
      (snap) => {
        recordChannelSnapshot('waitlist', snap.metadata, snap.docs.length);
        const raw = snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
        setWaitlist(sanitizeWaitlist(raw));
      },
      (err) => {
        handleSnapshotError('waitlist', err, OperationType.LIST, waitlistPath);
      },
    );

    const customersPath = `workspaces/${activeWorkspaceId}/customers`;
    const unsubCustomers = onSnapshot(
      query(
        collection(db, 'workspaces', activeWorkspaceId, 'customers'),
        where('ownerId', '==', activeWorkspaceId),
        limit(250),
      ),
      { includeMetadataChanges: true },
      (snap) => {
        recordChannelSnapshot('customers', snap.metadata, snap.docs.length);
        const raw = snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
        setCustomers(sanitizeCustomers(raw));
      },
      (err) => {
        handleSnapshotError('customers', err, OperationType.LIST, customersPath);
      },
    );

    const expensesPath = `workspaces/${activeWorkspaceId}/expenses`;
    const unsubExpenses = onSnapshot(
      query(
        collection(db, 'workspaces', activeWorkspaceId, 'expenses'),
        where('ownerId', '==', activeWorkspaceId),
        limit(250),
      ),
      { includeMetadataChanges: true },
      (snap) => {
        recordChannelSnapshot('expenses', snap.metadata, snap.docs.length);
        const raw = snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
        setExpenses(sanitizeExpenses(raw));
      },
      (err) => {
        handleSnapshotError('expenses', err, OperationType.LIST, expensesPath);
      },
    );

    const shiftsPath = `workspaces/${activeWorkspaceId}/shiftClosings`;
    const unsubShiftClosings = onSnapshot(
      query(
        collection(db, 'workspaces', activeWorkspaceId, 'shiftClosings'),
        where('ownerId', '==', activeWorkspaceId),
        limit(100),
      ),
      { includeMetadataChanges: true },
      (snap) => {
        recordChannelSnapshot('shiftClosings', snap.metadata, snap.docs.length);
        const raw = snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
        setShiftClosings(sanitizeShiftClosings(raw));
      },
      (err) => {
        handleSnapshotError('shiftClosings', err, OperationType.LIST, shiftsPath);
      },
    );

    const tournamentsPath = `workspaces/${activeWorkspaceId}/tournaments`;
    const unsubTournaments = onSnapshot(
      query(
        collection(db, 'workspaces', activeWorkspaceId, 'tournaments'),
        where('ownerId', '==', activeWorkspaceId),
        limit(30),
      ),
      { includeMetadataChanges: true },
      (snap) => {
        recordChannelSnapshot('tournaments', snap.metadata, snap.docs.length);
        const raw = snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
        setTournaments(sanitizeTournaments(raw));
      },
      (err) => {
        handleSnapshotError('tournaments', err, OperationType.LIST, tournamentsPath);
      },
    );

    const creditLedgerPath = `workspaces/${activeWorkspaceId}/creditLedger`;
    const unsubCreditLedger = onSnapshot(
      query(
        collection(db, 'workspaces', activeWorkspaceId, 'creditLedger'),
        where('ownerId', '==', activeWorkspaceId),
        limit(300),
      ),
      { includeMetadataChanges: true },
      (snap) => {
        recordChannelSnapshot('creditLedger', snap.metadata, snap.docs.length);
        const raw = snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
        setCreditLedger(sanitizeCreditLedger(raw));
      },
      (err) => {
        handleSnapshotError('creditLedger', err, OperationType.LIST, creditLedgerPath);
      },
    );

    const buffetPricesPath = `workspaces/${activeWorkspaceId}/buffetPrices`;
    const unsubBuffetPrices = onSnapshot(
      query(
        collection(db, 'workspaces', activeWorkspaceId, 'buffetPrices'),
        where('ownerId', '==', activeWorkspaceId),
        limit(200),
      ),
      { includeMetadataChanges: true },
      (snap) => {
        recordChannelSnapshot('buffetPrices', snap.metadata, snap.docs.length);
        const raw: Record<string, unknown> = {};
        snap.docs.forEach((docSnap) => {
          raw[docSnap.id] = docSnap.data()?.price;
        });
        const merged = sanitizeBuffetPrices(raw);
        for (const [itemId, localPrice] of Object.entries(buffetPriceOverridesRef.current)) {
          if (hasPendingDebouncedWrite(`buffetPrice:${itemId}`)) {
            merged[itemId] = localPrice;
          }
        }
        buffetPriceOverridesRef.current = merged;
        setBuffetPriceOverrides(merged);
      },
      (err) => {
        handleSnapshotError('buffetPrices', err, OperationType.LIST, buffetPricesPath);
      },
    );

    const dailyRevenuePath = `workspaces/${activeWorkspaceId}/dailyRevenue`;
    const unsubDailyRevenue = onSnapshot(
      query(
        collection(db, 'workspaces', activeWorkspaceId, 'dailyRevenue'),
        where('ownerId', '==', activeWorkspaceId),
        limit(120),
      ),
      { includeMetadataChanges: true },
      (snap) => {
        const merged: DailyRevenueOverridesMap = {};
        snap.docs.forEach((docSnap) => {
          const data = docSnap.data();
          const dateKey = String(data?.jalaliDate || docSnap.id.replace(/-/g, '/'));
          if (typeof data?.dataJson === 'string') {
            try {
              const parsed = JSON.parse(data.dataJson);
              merged[dateKey] = parsed as DailyRevenueOverrideEntry;
            } catch {
              // ignore malformed doc
            }
          }
        });
        const sanitized = sanitizeDailyRevenueOverrides(merged);
        for (const [dateKey, localEntry] of Object.entries(dailyRevenueOverridesRef.current)) {
          if (hasPendingDebouncedWrite(`dailyRevenue:${dateKey.replace(/\//g, '-')}`)) {
            sanitized[dateKey] = localEntry;
          }
        }
        dailyRevenueOverridesRef.current = sanitized;
        setDailyRevenueOverrides(sanitized);
        safeSetLocalStorage(
          LOCAL_KEYS.DAILY_REVENUE_OVERRIDES,
          JSON.stringify(sanitized),
        );
      },
      (err) => {
        if (isTransientNetworkError(err)) return;
        try {
          handleFirestoreError(err, OperationType.LIST, dailyRevenuePath);
        } catch {
          // already logged
        }
      },
    );

    const sharedDebtorsPath = 'shared_debtors';
    const sharedDebtorsQuery = query(
      collection(db, 'shared_debtors'),
      where('ownerId', '==', activeWorkspaceId),
      limit(200),
    );
    const unsubSharedDebtors = onSnapshot(
      sharedDebtorsQuery,
      { includeMetadataChanges: true },
      (snap) => {
        const elapsedSinceDebtorsWrite = Date.now() - lastDebtorsWriteAtRef.current;
        if (
          (snap.metadata.fromCache && snap.docs.length === 0 && debtorsRef.current.length > 0) ||
          (snap.metadata.fromCache && elapsedSinceDebtorsWrite < 5000) ||
          elapsedSinceDebtorsWrite < 1500
        ) {
          return;
        }
        if (snap.docs.length === 0) return;
        const incomingById = new Map<string, DebtorRecord>();
        for (const docSnap of snap.docs) {
          const d = docSnap.data();
          const lastUpdatedBy =
            typeof d.lastUpdatedBy === 'string' ? d.lastUpdatedBy.slice(0, 64) : undefined;
          // Prevent echoing our own recent writes back as external updates
          if (lastUpdatedBy === 'mrfifa' && elapsedSinceDebtorsWrite < 5000) {
            continue;
          }
          const rec: DebtorRecord = {
            id: docSnap.id,
            firstName: String(d.firstName || 'مشتری'),
            lastName: String(d.lastName || ''),
            phone: String(d.phone || ''),
            amount: Number(d.amount) || 0,
            originalAmount: Number(d.originalAmount) || 0,
            stationNumber: (Number(d.stationNumber) || 0) as 0 | 1 | 2 | 3 | 4,
            jalaliDate: String(d.jalaliDate || ''),
            jalaliTime: String(d.jalaliTime || ''),
            status: d.status === 'paid' || d.status === 'partial' ? d.status : 'unpaid',
            note: String(d.note || ''),
            dueDate: typeof d.dueDate === 'string' && d.dueDate ? d.dueDate.slice(0, 16) : undefined,
            sourceProgram: d.sourceProgram === 'debtor_ledger' ? 'debtor_ledger' : 'mrfifa',
            lastUpdatedBy,
            durationSeconds:
              typeof d.durationSeconds === 'number' && Number.isFinite(d.durationSeconds)
                ? Math.max(0, Math.round(d.durationSeconds))
                : undefined,
            settledMethod:
              d.settledMethod === 'cash' ||
              d.settledMethod === 'pos' ||
              d.settledMethod === 'card_to_card'
                ? d.settledMethod
                : undefined,
            settledCardId:
              typeof d.settledCardId === 'string' && d.settledCardId
                ? d.settledCardId.slice(0, 64)
                : undefined,
            settledRef:
              typeof d.settledRef === 'string' && d.settledRef
                ? d.settledRef.slice(0, SCHEMA_LIMITS.POS_REF_MAX)
                : undefined,
          };
          incomingById.set(rec.id, rec);
        }
        if (incomingById.size === 0) return;
        const mergedMap = new Map<string, DebtorRecord>();
        for (const existing of debtorsRef.current) {
          mergedMap.set(existing.id, existing);
        }
        let changed = false;
        for (const [id, rec] of incomingById.entries()) {
          const prev = mergedMap.get(id);
          if (
            !prev ||
            prev.amount !== rec.amount ||
            prev.originalAmount !== rec.originalAmount ||
            prev.status !== rec.status ||
            prev.firstName !== rec.firstName ||
            prev.lastName !== rec.lastName ||
            prev.phone !== rec.phone ||
            prev.note !== rec.note ||
            prev.jalaliDate !== rec.jalaliDate ||
            prev.jalaliTime !== rec.jalaliTime ||
            prev.dueDate !== rec.dueDate ||
            prev.lastUpdatedBy !== rec.lastUpdatedBy
          ) {
            mergedMap.set(id, rec);
            changed = true;
          }
        }
        if (changed) {
          const merged = Array.from(mergedMap.values()).sort((a, b) =>
            `${b.jalaliDate} ${b.jalaliTime}`.localeCompare(
              `${a.jalaliDate} ${a.jalaliTime}`,
            ),
          );
          debtorsRef.current = merged;
          setDebtors(merged);
          persistDualJson(LOCAL_KEYS.DEBTORS, merged);
        }
      },
      (err) => {
        if (isTransientNetworkError(err)) return;
        try {
          handleFirestoreError(err, OperationType.LIST, sharedDebtorsPath);
        } catch {
          // already logged
        }
      },
    );

    const sharedEventsPath = 'shared_ai_events';
    const sharedEventsQuery = query(
      collection(db, 'shared_ai_events'),
      where('ownerId', '==', activeWorkspaceId),
      limit(60),
    );
    const unsubSharedEvents = onSnapshot(
      sharedEventsQuery,
      (snap) => {
        const list: SharedAiEventRecord[] = snap.docs.map((docSnap) => {
          const e = docSnap.data();
          const ts = e.createdAt as { toMillis?: () => number } | undefined;
          const payloadStr =
            typeof e.payload === 'string'
              ? e.payload
              : JSON.stringify(e.payload ?? {});
          return {
            id: docSnap.id,
            type: String(e.type || ''),
            payload: payloadStr.slice(0, 4000),
            sourceProgram:
              e.sourceProgram === 'debtor_ledger' ? 'debtor_ledger' : 'mrfifa',
            createdAtMs:
              ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        sharedAiEventsRef.current = list;
        setSharedAiEvents(list);
        persistDualJson(LOCAL_KEYS.SHARED_AI_EVENTS, list.slice(0, 60));
      },
      (err) => {
        if (isTransientNetworkError(err)) return;
        try {
          handleFirestoreError(err, OperationType.LIST, sharedEventsPath);
        } catch {
          // already logged
        }
      },
    );

    return () => {
      unsubSettings();
      unsubStations();
      unsubTx();
      unsubDebtors();
      unsubAlerts();
      unsubCoffee();
      unsubWaitlist();
      unsubCustomers();
      unsubExpenses();
      unsubShiftClosings();
      unsubTournaments();
      unsubCreditLedger();
      unsubBuffetPrices();
      unsubDailyRevenue();
      unsubSharedDebtors();
      unsubSharedEvents();
    };
  }, [authReady, activeWorkspaceId, localDeviceId, recordChannelSnapshot, recordChannelError]);

  const buildFirestoreStationPayload = useCallback(
    (ownerId: string, nextStation: StationState) =>
      buildFirestoreStationDocPayload(ownerId, nextStation),
    [],
  );

  const persistStation = useCallback(
    (nextStation: StationState, options?: { immediate?: boolean }) => {
      // Optimistic LocalStorage-first update (0ms UI latency, safe offline & across rapid refreshes)
      const nextStations = stationsRef.current.map((s) =>
        s.stationNumber === nextStation.stationNumber ? nextStation : s,
      );
      stationsRef.current = nextStations;
      setStations(nextStations);
      persistDualJson(LOCAL_KEYS.STATIONS, nextStations);

      if (!activeWorkspaceId) return Promise.resolve();
      const stationId = String(nextStation.stationNumber);
      const debounceKey = `station:${stationId}`;
      const path = `workspaces/${activeWorkspaceId}/stations/${stationId}`;
      lastStationWriteAtRef.current[nextStation.stationNumber] = Date.now();

      const writeToCloud = async () => {
        try {
          await setDoc(
            doc(db, 'workspaces', activeWorkspaceId, 'stations', stationId),
            buildFirestoreStationPayload(activeWorkspaceId, nextStation),
          );
        } catch (err) {
          if (isTransientNetworkError(err)) {
            return;
          }
          try {
            handleFirestoreError(err, OperationType.WRITE, path);
          } catch {
            // Already formatted and logged by handleFirestoreError
          }
        }
      };

      if (options?.immediate) {
        cancelDebouncedWrite(debounceKey);
        void writeToCloud().catch(() => {
          // Error already handled safely above
        });
        return Promise.resolve();
      }

      scheduleDebouncedWrite(debounceKey, writeToCloud, DEFAULT_CLOUD_DEBOUNCE_MS);
      return Promise.resolve();
    },
    [activeWorkspaceId, buildFirestoreStationPayload],
  );

  // End-of-time alarm, 5-minute red warning beep, and automatic checkout popup monitor
  useEffect(() => {
    const voicePrefs = {
      gender: settings.voiceGender === 'female' ? 'female' as const : 'male' as const,
      voiceName: settings.voiceName || '',
      repeatMode: settings.voiceRepeatMode === 'alarm' ? 'alarm' as const : 'once' as const,
    };

    stations.forEach((st) => {
      let nextSt: StationState = st;
      let changed = false;

      // 1) Player 1 warning (<= 5 min) & expiration
      if (
        st.status === 'running' &&
        st.mode === 'timed' &&
        !st.isPaused &&
        st.targetEndTimeMs > 0
      ) {
        const remMs = st.targetEndTimeMs - nowMs;
        if (remMs > 0 && remMs <= 300_000) {
          const warnKey = `p1:${st.stationNumber}:${st.targetEndTimeMs}`;
          if (!fiveMinBeepRef.current[warnKey]) {
            fiveMinBeepRef.current[warnKey] = true;
            if (settings.soundEnabled) playWarningBeep();
          }
          const voiceWarnKey = `voice:warn5:p1:${st.startTimeMs}:${st.targetEndTimeMs}`;
          if (!nextSt.alert5Sent && !voiceAnnouncedRef.current[voiceWarnKey]) {
            if (settings.voiceAlertsEnabled === false) {
              markVoiceAnnounced(voiceWarnKey);
              nextSt = { ...nextSt, alert5Sent: true };
              changed = true;
            } else if (isAudioAndSpeechUnlocked()) {
              markVoiceAnnounced(voiceWarnKey);
              nextSt = { ...nextSt, alert5Sent: true };
              changed = true;
              announceFiveMinutesLeft(st.stationNumber, false, voicePrefs);
            }
          }
        } else if (remMs <= 0) {
          const endAlarmKey = `p1:${st.stationNumber}:${st.startTimeMs}:${st.targetEndTimeMs}`;
          if (!endAlarmPlayedRef.current[endAlarmKey]) {
            endAlarmPlayedRef.current[endAlarmKey] = true;
            if (settings.soundEnabled) {
              playShortEndAlarm(
                `p1:${st.stationNumber}`,
                st.alarmSound,
                (st.stationNumber - 1) * 90,
              );
            }
          }
          const voiceEndKey = `voice:end:p1:${st.startTimeMs}:${st.targetEndTimeMs}`;
          if (!nextSt.alertEndSent && !voiceAnnouncedRef.current[voiceEndKey]) {
            if (settings.voiceAlertsEnabled === false) {
              markVoiceAnnounced(voiceEndKey);
              nextSt = { ...nextSt, alertEndSent: true };
            } else if (isAudioAndSpeechUnlocked()) {
              markVoiceAnnounced(voiceEndKey);
              nextSt = { ...nextSt, alertEndSent: true };
              announceTimeEnded(st.stationNumber, false, voicePrefs);
            }
          }
          lastAlarmPingRef.current[st.stationNumber] = nowMs;
          nextSt = { ...nextSt, status: 'alarm' };
          changed = true;

          const autoKey = `${st.stationNumber}:${st.targetEndTimeMs}`;
          if (!autoOpenedAlarmRef.current[autoKey] && !checkoutReq) {
            autoOpenedAlarmRef.current[autoKey] = true;
            const p1Metrics = computeLiveSessionMetrics(st, nowMs, settings);
            const coMetrics = computeCoPlayerMetrics(st, nowMs, settings);
            setCheckoutReq({
              station: nextSt,
              method: 'cash',
              liveAmount: p1Metrics.liveAmount,
              elapsedSeconds: p1Metrics.elapsedSeconds,
              coAmount: coMetrics.liveAmount,
              coElapsedSeconds: coMetrics.elapsedSeconds,
            });
          }
        }
      }

      // 2) Co-Player / Second Player warning (<= 5 min) & expiration
      const cp = nextSt.coPlayer || createDefaultCoPlayer();
      if (
        cp.status === 'running' &&
        cp.mode === 'timed' &&
        !cp.isPaused &&
        cp.targetEndTimeMs > 0
      ) {
        const coRemMs = cp.targetEndTimeMs - nowMs;
        if (coRemMs > 0 && coRemMs <= 300_000) {
          const coWarnKey = `p2:${st.stationNumber}:${cp.targetEndTimeMs}`;
          if (!fiveMinBeepRef.current[coWarnKey]) {
            fiveMinBeepRef.current[coWarnKey] = true;
            if (settings.soundEnabled) playWarningBeep();
          }
          const coVoiceWarnKey = `voice:warn5:p2:${cp.startTimeMs}:${cp.targetEndTimeMs}`;
          if (!cp.alert5Sent && !voiceAnnouncedRef.current[coVoiceWarnKey]) {
            if (settings.voiceAlertsEnabled === false) {
              markVoiceAnnounced(coVoiceWarnKey);
              nextSt = {
                ...nextSt,
                coPlayer: { ...cp, alert5Sent: true },
              };
              changed = true;
            } else if (isAudioAndSpeechUnlocked()) {
              markVoiceAnnounced(coVoiceWarnKey);
              nextSt = {
                ...nextSt,
                coPlayer: { ...cp, alert5Sent: true },
              };
              changed = true;
              announceFiveMinutesLeft(st.stationNumber, true, voicePrefs);
            }
          }
        } else if (coRemMs <= 0) {
          const coEndAlarmKey = `p2:${st.stationNumber}:${cp.startTimeMs}:${cp.targetEndTimeMs}`;
          if (!endAlarmPlayedRef.current[coEndAlarmKey]) {
            endAlarmPlayedRef.current[coEndAlarmKey] = true;
            if (settings.soundEnabled) {
              playShortEndAlarm(
                `p2:${st.stationNumber}`,
                st.alarmSound,
                (st.stationNumber - 1) * 90 + 60,
              );
            }
          }
          const coVoiceEndKey = `voice:end:p2:${cp.startTimeMs}:${cp.targetEndTimeMs}`;
          let nextCpAlertEnd = Boolean(cp.alertEndSent);
          if (!cp.alertEndSent && !voiceAnnouncedRef.current[coVoiceEndKey]) {
            if (settings.voiceAlertsEnabled === false) {
              markVoiceAnnounced(coVoiceEndKey);
              nextCpAlertEnd = true;
            } else if (isAudioAndSpeechUnlocked()) {
              markVoiceAnnounced(coVoiceEndKey);
              nextCpAlertEnd = true;
              announceTimeEnded(st.stationNumber, true, voicePrefs);
            }
          }
          lastAlarmPingRef.current[100 + st.stationNumber] = nowMs;
          nextSt = {
            ...nextSt,
            coPlayer: { ...cp, status: 'alarm', alertEndSent: nextCpAlertEnd },
          };
          changed = true;
        }
      }

      if (changed) {
        void persistStation(nextSt, { immediate: true });
      }
    });
  }, [nowMs, stations, settings, checkoutReq, persistStation, markVoiceAnnounced]);

  const handleSignIn = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (
        code !== 'auth/popup-closed-by-user' &&
        code !== 'auth/cancelled-popup-request'
      ) {
        if (code === 'auth/popup-blocked') {
          setAuthError('پنجره ورود گوگل توسط مرورگر مسدود شد. لطفاً اجازه باز شدن پنجره (Popup) را بدهید.');
        } else if (code === 'auth/network-request-failed') {
          setAuthError('ورود به حساب گوگل به دلیل قطعی اینترنت انجام نشد. اتصال خود را بررسی کنید.');
        } else {
          setAuthError('ورود به حساب گوگل با خطا مواجه شد. لطفاً دوباره تلاش کنید.');
        }
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const executeSignOut = async () => {
    setAuthBusy(true);
    try {
      await flushAllDebouncedWrites();
      await signOut(auth);
      setManagerUnlocked(false);
    } finally {
      setAuthBusy(false);
    }
  };

  const requestSignOut = () => {
    setManagerAuthPrompt({
      action: 'signout',
      title: 'احراز هویت برای خروج از حساب',
    });
  };

  const requestOpenSettings = (tab: SettingsTabId = 'general') => {
    if (managerUnlocked) {
      setSettingsInitialTab(tab);
      setActiveView('settings');
      if (tab === 'alerts') setUnreadAlertsCount(0);
      return;
    }
    setManagerAuthPrompt({
      action: 'settings',
      targetTab: tab,
      title: 'قفل امنیتی تنظیمات و تعرفه‌ها',
    });
  };

  const emitSharedAiEvent = useCallback(
    async (type: string, payloadObj: Record<string, unknown>) => {
      const safeType = String(type || 'ai.event').slice(0, 60);
      const safePayload = JSON.stringify(payloadObj ?? {}).slice(0, 4000);
      const eventId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const localRecord: SharedAiEventRecord = {
        id: eventId,
        type: safeType,
        payload: safePayload,
        sourceProgram: 'mrfifa',
        lastUpdatedBy: 'mrfifa',
        createdAtMs: Date.now(),
      };
      const nextList = [localRecord, ...sharedAiEventsRef.current].slice(0, 60);
      sharedAiEventsRef.current = nextList;
      setSharedAiEvents(nextList);
      persistDualJson(LOCAL_KEYS.SHARED_AI_EVENTS, nextList);

      if (!activeWorkspaceId) return;
      try {
        await setDoc(doc(db, 'shared_ai_events', eventId), {
          ownerId: activeWorkspaceId,
          type: safeType,
          payload: safePayload,
          sourceProgram: 'mrfifa',
          lastUpdatedBy: 'mrfifa',
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        if (!isTransientNetworkError(err)) {
          try {
            handleFirestoreError(err, OperationType.CREATE, `shared_ai_events/${eventId}`);
          } catch {
            // already logged
          }
        }
      }
    },
    [activeWorkspaceId],
  );

  const upsertSharedDebtor = useCallback(
    async (record: DebtorRecord) => {
      if (!activeWorkspaceId) return;
      const stamp = getJalaliStamp(new Date());
      const validDate = normalizeJalaliDateInput(record.jalaliDate) || stamp.jalaliDate;
      const validTime = normalizeJalaliTimeInput(record.jalaliTime) || stamp.jalaliTime;
      const safeStatus =
        record.status === 'paid' || record.status === 'partial'
          ? record.status
          : 'unpaid';
      const safeSettledMethod =
        record.settledMethod === 'cash' ||
        record.settledMethod === 'pos' ||
        record.settledMethod === 'card_to_card'
          ? record.settledMethod
          : 'none';
      const sharedRef = doc(db, 'shared_debtors', record.id);
      const baseFields = {
        ownerId: activeWorkspaceId,
        firstName: (record.firstName || 'مشتری').trim().slice(0, SCHEMA_LIMITS.FIRST_NAME_MAX) || 'مشتری',
        lastName: (record.lastName || '').trim().slice(0, SCHEMA_LIMITS.LAST_NAME_MAX),
        phone: toEnglishDigits(record.phone || '').trim().slice(0, SCHEMA_LIMITS.PHONE_MAX),
        amount: Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(record.amount) || 0))),
        originalAmount: Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(record.originalAmount ?? record.amount) || 0))),
        stationNumber: Math.max(0, Math.min(4, Math.round(Number(record.stationNumber) || 0))),
        ...(record.durationSeconds && record.durationSeconds > 0
          ? { durationSeconds: Math.min(864000, Math.round(record.durationSeconds)) }
          : {}),
        jalaliDate: validDate,
        jalaliTime: validTime,
        ...(record.dueDate ? { dueDate: record.dueDate.slice(0, 16) } : {}),
        status: safeStatus,
        note: (record.note || '').slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
        settledMethod: safeSettledMethod,
        settledCardId: (record.settledCardId || '').slice(0, 64),
        settledRef: (record.settledRef || '').slice(0, SCHEMA_LIMITS.POS_REF_MAX),
        sourceProgram: record.sourceProgram || 'mrfifa',
        lastUpdatedBy: 'mrfifa',
        updatedAt: serverTimestamp(),
      };
      try {
        const snap = await getDoc(sharedRef);
        if (snap.exists()) {
          await updateDoc(sharedRef, baseFields);
        } else {
          await setDoc(sharedRef, {
            ...baseFields,
            createdAt: serverTimestamp(),
          });
        }
      } catch (err) {
        if (!isTransientNetworkError(err)) {
          try {
            handleFirestoreError(err, OperationType.WRITE, `shared_debtors/${record.id}`);
          } catch {
            // already logged
          }
        }
      }
    },
    [activeWorkspaceId],
  );

  const deleteSharedDebtor = useCallback(
    async (debtorId: string) => {
      if (!activeWorkspaceId) return;
      try {
        await deleteDoc(doc(db, 'shared_debtors', debtorId));
      } catch (err) {
        if (!isTransientNetworkError(err)) {
          try {
            handleFirestoreError(err, OperationType.DELETE, `shared_debtors/${debtorId}`);
          } catch {
            // already logged
          }
        }
      }
    },
    [activeWorkspaceId],
  );

  const handleSyncAllDebtorsToShared = useCallback(async (): Promise<number> => {
    if (!activeWorkspaceId) return 0;
    const list = debtorsRef.current.slice(0, 200);
    for (const d of list) {
      await upsertSharedDebtor(d);
    }
    await emitSharedAiEvent('debtor.bulk_sync', {
      count: list.length,
      summary: `${list.length} پرونده بدهکار به دفتر مشترک همگام‌سازی شد`,
    });
    return list.length;
  }, [activeWorkspaceId, upsertSharedDebtor, emitSharedAiEvent]);

  const handleRefreshAllAndSyncShared = useCallback(async () => {
    setAiRefreshing(true);
    try {
      // 1) Immediately reload fresh state from LocalStorage
      const lsStations = sanitizeStations(
        readLocalJson(LOCAL_KEYS.STATIONS, stationsRef.current),
      );
      const lsTransactions = sanitizeTransactions(
        readLocalJson(LOCAL_KEYS.TRANSACTIONS, transactionsRef.current),
      );
      const lsDebtors = sanitizeDebtors(
        readLocalJson(LOCAL_KEYS.DEBTORS, debtorsRef.current),
      );
      const lsExpenses = sanitizeExpenses(
        readLocalJson(LOCAL_KEYS.EXPENSES, []),
      );
      const lsOverrides = sanitizeDailyRevenueOverrides(
        readLocalJson(LOCAL_KEYS.DAILY_REVENUE_OVERRIDES, dailyRevenueOverridesRef.current),
      );
      const lsShiftClosings = sanitizeShiftClosings(
        readLocalJson(LOCAL_KEYS.SHIFT_CLOSINGS, []),
      );
      const lsEventsRaw = readLocalJson<unknown[]>(LOCAL_KEYS.SHARED_AI_EVENTS, []);
      if (Array.isArray(lsEventsRaw) && lsEventsRaw.length > 0) {
        const cleanLsEvents = lsEventsRaw
          .filter(
            (item): item is SharedAiEventRecord =>
              Boolean(item && typeof item === 'object' && 'id' in item),
          )
          .slice(0, 60);
        sharedAiEventsRef.current = cleanLsEvents;
        setSharedAiEvents(cleanLsEvents);
      }
      if (lsStations.length === 4) {
        stationsRef.current = lsStations;
        setStations(lsStations);
      }
      if (lsTransactions.length >= transactionsRef.current.length) {
        transactionsRef.current = lsTransactions;
        setTransactions(lsTransactions);
      }
      if (lsDebtors.length > 0 && debtorsRef.current.length === 0) {
        debtorsRef.current = lsDebtors;
        setDebtors(lsDebtors);
      }
      if (lsExpenses.length > 0) setExpenses(lsExpenses);
      if (lsShiftClosings.length > 0) setShiftClosings(lsShiftClosings);
      if (Object.keys(lsOverrides).length > 0) {
        dailyRevenueOverridesRef.current = lsOverrides;
        setDailyRevenueOverrides(lsOverrides);
      }

      // 2) Pull latest data from Firestore + shared_debtors + shared_ai_events
      if (activeWorkspaceId && isOnline) {
        const [
          txSnap,
          debSnap,
          sharedDebSnap,
          expSnap,
          revSnap,
          evSnap,
        ] = await Promise.all([
          getDocs(
            query(
              collection(db, 'workspaces', activeWorkspaceId, 'transactions'),
              where('ownerId', '==', activeWorkspaceId),
              limit(250),
            ),
          ).catch(() => null),
          getDocs(
            query(
              collection(db, 'workspaces', activeWorkspaceId, 'debtors'),
              where('ownerId', '==', activeWorkspaceId),
              limit(200),
            ),
          ).catch(() => null),
          getDocs(
            query(
              collection(db, 'shared_debtors'),
              where('ownerId', '==', activeWorkspaceId),
              limit(200),
            ),
          ).catch(() => null),
          getDocs(
            query(
              collection(db, 'workspaces', activeWorkspaceId, 'expenses'),
              where('ownerId', '==', activeWorkspaceId),
              limit(200),
            ),
          ).catch(() => null),
          getDocs(
            query(
              collection(db, 'workspaces', activeWorkspaceId, 'dailyRevenue'),
              where('ownerId', '==', activeWorkspaceId),
              limit(60),
            ),
          ).catch(() => null),
          getDocs(
            query(
              collection(db, 'shared_ai_events'),
              where('ownerId', '==', activeWorkspaceId),
              limit(60),
            ),
          ).catch(() => null),
        ]);

        if (txSnap && !txSnap.empty) {
          const txList: TransactionRecord[] = sanitizeTransactions(
            txSnap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() })),
          );
          txList.sort((a, b) =>
            `${b.jalaliDate} ${b.jalaliTime}`.localeCompare(
              `${a.jalaliDate} ${a.jalaliTime}`,
            ),
          );
          transactionsRef.current = txList;
          setTransactions(txList);
          persistDualJson(LOCAL_KEYS.TRANSACTIONS, txList);
        }

        const mergedDebtors = new Map<string, DebtorRecord>();
        for (const d of debtorsRef.current) mergedDebtors.set(d.id, d);
        if (debSnap && !debSnap.empty) {
          for (const docSnap of debSnap.docs) {
            const d = docSnap.data();
            mergedDebtors.set(docSnap.id, {
              id: docSnap.id,
              firstName: String(d.firstName || 'مشتری'),
              lastName: String(d.lastName || ''),
              phone: String(d.phone || ''),
              amount: Number(d.amount) || 0,
              originalAmount: Number(d.originalAmount) || 0,
              stationNumber: (Number(d.stationNumber) || 0) as 0 | 1 | 2 | 3 | 4,
              jalaliDate: String(d.jalaliDate || ''),
              jalaliTime: String(d.jalaliTime || ''),
              status: d.status === 'paid' || d.status === 'partial' ? d.status : 'unpaid',
              note: String(d.note || ''),
              durationSeconds:
                typeof d.durationSeconds === 'number' ? Math.max(0, Math.round(d.durationSeconds)) : undefined,
              settledMethod:
                d.settledMethod === 'cash' || d.settledMethod === 'pos' || d.settledMethod === 'card_to_card'
                  ? d.settledMethod
                  : undefined,
              settledCardId: typeof d.settledCardId === 'string' && d.settledCardId ? d.settledCardId : undefined,
              settledRef: typeof d.settledRef === 'string' && d.settledRef ? d.settledRef : undefined,
            });
          }
        }
        // shared_debtors takes precedence when synced from debtor_ledger
        if (sharedDebSnap && !sharedDebSnap.empty) {
          for (const docSnap of sharedDebSnap.docs) {
            const d = docSnap.data();
            mergedDebtors.set(docSnap.id, {
              id: docSnap.id,
              firstName: String(d.firstName || 'مشتری'),
              lastName: String(d.lastName || ''),
              phone: String(d.phone || ''),
              amount: Number(d.amount) || 0,
              originalAmount: Number(d.originalAmount) || 0,
              stationNumber: (Number(d.stationNumber) || 0) as 0 | 1 | 2 | 3 | 4,
              jalaliDate: String(d.jalaliDate || ''),
              jalaliTime: String(d.jalaliTime || ''),
              status: d.status === 'paid' || d.status === 'partial' ? d.status : 'unpaid',
              note: String(d.note || ''),
              dueDate: typeof d.dueDate === 'string' && d.dueDate ? d.dueDate.slice(0, 16) : undefined,
              sourceProgram: d.sourceProgram === 'debtor_ledger' ? 'debtor_ledger' : 'mrfifa',
              lastUpdatedBy: typeof d.lastUpdatedBy === 'string' ? d.lastUpdatedBy.slice(0, 64) : undefined,
              durationSeconds:
                typeof d.durationSeconds === 'number' ? Math.max(0, Math.round(d.durationSeconds)) : undefined,
              settledMethod:
                d.settledMethod === 'cash' || d.settledMethod === 'pos' || d.settledMethod === 'card_to_card'
                  ? d.settledMethod
                  : undefined,
              settledCardId: typeof d.settledCardId === 'string' && d.settledCardId ? d.settledCardId : undefined,
              settledRef: typeof d.settledRef === 'string' && d.settledRef ? d.settledRef : undefined,
            });
          }
        }
        const finalDebtors = Array.from(mergedDebtors.values()).sort((a, b) =>
          `${b.jalaliDate} ${b.jalaliTime}`.localeCompare(
            `${a.jalaliDate} ${a.jalaliTime}`,
          ),
        );
        debtorsRef.current = finalDebtors;
        setDebtors(finalDebtors);
        persistDualJson(LOCAL_KEYS.DEBTORS, finalDebtors);

        if (expSnap && !expSnap.empty) {
          const expList = sanitizeExpenses(
            expSnap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() })),
          );
          setExpenses(expList);
          persistDualJson(LOCAL_KEYS.EXPENSES, expList.slice(0, 300));
        }

        if (revSnap && !revSnap.empty) {
          const mergedRev: Record<string, unknown> = { ...dailyRevenueOverridesRef.current };
          for (const docSnap of revSnap.docs) {
            const data = docSnap.data();
            const dateKey = String(data?.jalaliDate || docSnap.id.replace(/-/g, '/'));
            if (typeof data?.dataJson === 'string') {
              try {
                mergedRev[dateKey] = JSON.parse(data.dataJson);
              } catch {
                // ignore malformed entry
              }
            }
          }
          const cleanRev = sanitizeDailyRevenueOverrides(mergedRev);
          dailyRevenueOverridesRef.current = cleanRev;
          setDailyRevenueOverrides(cleanRev);
          safeSetLocalStorage(LOCAL_KEYS.DAILY_REVENUE_OVERRIDES, JSON.stringify(cleanRev));
        }

        if (evSnap && !evSnap.empty) {
          const evList: SharedAiEventRecord[] = evSnap.docs.map((docSnap) => {
            const e = docSnap.data();
            const ts = e.createdAt as { toMillis?: () => number } | undefined;
            return {
              id: docSnap.id,
              type: String(e.type || ''),
              payload:
                typeof e.payload === 'string'
                  ? e.payload.slice(0, 4000)
                  : JSON.stringify(e.payload ?? {}).slice(0, 4000),
              sourceProgram:
                e.sourceProgram === 'debtor_ledger' ? 'debtor_ledger' : 'mrfifa',
              lastUpdatedBy:
                typeof e.lastUpdatedBy === 'string' ? e.lastUpdatedBy.slice(0, 64) : undefined,
              createdAtMs:
                ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
            };
          });
          evList.sort((a, b) => b.createdAtMs - a.createdAtMs);
          sharedAiEventsRef.current = evList;
          setSharedAiEvents(evList);
          persistDualJson(LOCAL_KEYS.SHARED_AI_EVENTS, evList.slice(0, 60));
        }
      }

      const stamp = getJalaliStamp(new Date());
      setAiLastSyncedLabel(`به‌روزشده ${stamp.jalaliTime}`);
    } finally {
      setAiRefreshing(false);
    }
  }, [activeWorkspaceId, isOnline]);

  const handleOpenAiAssistant = useCallback(() => {
    setAiMood('thinking');
    if (aiOpenTimerRef.current !== null) {
      window.clearTimeout(aiOpenTimerRef.current);
      aiOpenTimerRef.current = null;
    }
    void handleRefreshAllAndSyncShared();
    // Brief moment so the standalone robot visibly enters thinking/scan mode before the modal appears
    aiOpenTimerRef.current = window.setTimeout(() => {
      aiOpenTimerRef.current = null;
      setShowAiModal(true);
    }, 380);
  }, [handleRefreshAllAndSyncShared]);

  useEffect(() => {
    if (!showAiModal) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAiModal(false);
        setAiMood(isOnline ? 'idle' : 'error');
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [showAiModal, isOnline]);

  useEffect(() => {
    return () => {
      if (aiOpenTimerRef.current !== null) {
        window.clearTimeout(aiOpenTimerRef.current);
      }
    };
  }, []);

  const recordActivityAlert = useCallback(
    async (params: {
      stationNumber: 0 | 1 | 2 | 3 | 4;
      category: AlertCategory;
      actionTitle: string;
      details: string;
    }) => {
      const now = new Date();
      const nowEpoch = now.getTime();
      const stamp = getJalaliStamp(now);
      const alertId = `alt_${nowEpoch}_${Math.random().toString(36).slice(2, 7)}`;
      const entry: ActivityAlert = {
        id: alertId,
        deviceId: localDeviceId.slice(0, SCHEMA_LIMITS.DEVICE_ID_MAX),
        deviceLabel: (localDeviceLabel || 'دستگاه').slice(
          0,
          SCHEMA_LIMITS.DEVICE_LABEL_MAX,
        ),
        stationNumber: params.stationNumber,
        category: params.category,
        actionTitle: params.actionTitle.slice(0, SCHEMA_LIMITS.ALERT_TITLE_MAX),
        details: params.details.slice(0, SCHEMA_LIMITS.ALERT_DETAILS_MAX),
        jalaliDate: stamp.jalaliDate,
        jalaliTime: stamp.jalaliTime,
        createdAtMs: nowEpoch,
      };
      seenAlertIdsRef.current.add(alertId);

      // Optimistic LocalStorage-first alert logging
      const nextAlerts = [entry, ...alertsRef.current].slice(0, 120);
      alertsRef.current = nextAlerts;
      setAlerts(nextAlerts);
      persistDualJson(LOCAL_KEYS.ALERTS, nextAlerts);

      if (!activeWorkspaceId) {
        return entry;
      }

      const path = `workspaces/${activeWorkspaceId}/alerts/${alertId}`;
      void setDoc(doc(db, 'workspaces', activeWorkspaceId, 'alerts', alertId), {
        ownerId: activeWorkspaceId,
        deviceId: entry.deviceId,
        deviceLabel: entry.deviceLabel,
        stationNumber: entry.stationNumber,
        category: entry.category,
        actionTitle: entry.actionTitle,
        details: entry.details,
        jalaliDate: entry.jalaliDate,
        jalaliTime: entry.jalaliTime,
        createdAtMs: entry.createdAtMs,
        createdAt: serverTimestamp(),
      }).catch((err) => {
        try {
          handleFirestoreError(err, OperationType.CREATE, path);
        } catch {
          // Already logged by handleFirestoreError
        }
      });
      return entry;
    },
    [activeWorkspaceId, localDeviceId, localDeviceLabel],
  );

  const resetStationToIdle = useCallback(
    async (stationNumber: 1 | 2 | 3 | 4) => {
      const st = stationsRef.current.find((s) => s.stationNumber === stationNumber);
      const fallbackSound: AlarmSoundType = st?.alarmSound || 'whistle';
      const fallbackControllers: ControllerCount = st?.controllers || 2;
      stopStationAlarm(`p1:${stationNumber}`);
      stopStationAlarm(`p2:${stationNumber}`);
      delete lastAlarmPingRef.current[stationNumber];
      delete lastAlarmPingRef.current[100 + stationNumber];
      for (const k of Object.keys(fiveMinBeepRef.current)) {
        if (k.startsWith(`p1:${stationNumber}:`) || k.startsWith(`p2:${stationNumber}:`)) {
          delete fiveMinBeepRef.current[k];
        }
      }
      for (const k of Object.keys(endAlarmPlayedRef.current)) {
        if (k.startsWith(`p1:${stationNumber}:`) || k.startsWith(`p2:${stationNumber}:`)) {
          delete endAlarmPlayedRef.current[k];
        }
      }
      for (const k of Object.keys(autoOpenedAlarmRef.current)) {
        if (k.startsWith(`${stationNumber}:`)) {
          delete autoOpenedAlarmRef.current[k];
        }
      }
      await persistStation(
        {
          stationNumber,
          status: 'idle',
          mode: 'timed',
          controllers: fallbackControllers,
          startTimeMs: 0,
          targetEndTimeMs: 0,
          durationMinutes: 60,
          isPaused: false,
          pausedAtMs: 0,
          accumulatedPausedMs: 0,
          alarmSound: fallbackSound,
          customerName: '',
          roundingMode: 'none',
          manualAdjustment: 0,
          buffetAmount: 0,
          buffetSummary: '',
          extraRounds: 0,
          coPlayer: createDefaultCoPlayer(),
          prepaidAmount: 0,
          prepaidMethod: 'none',
          prepaidCashAmount: 0,
          prepaidCardId: '',
          prepaidRef: '',
          alert5Sent: false,
          alertEndSent: false,
        },
        { immediate: true },
      );
    },
    [persistStation],
  );

  const handleCloseTransferModal = useCallback(() => {
    setTransferSourceStationNumber(null);
  }, []);

  const handleTransferStation = useCallback(
    async (fromNumber: 1 | 2 | 3 | 4, toNumber: 1 | 2 | 3 | 4) => {
      if (fromNumber === toNumber || transferLockRef.current) return;
      const currentStations = stationsRef.current;
      const source = currentStations.find((s) => s.stationNumber === fromNumber);
      const target = currentStations.find((s) => s.stationNumber === toNumber);
      if (
        !source ||
        !target ||
        source.status === 'idle' ||
        target.status !== 'idle'
      ) {
        return;
      }

      transferLockRef.current = true;
      try {
        const sourceBuffet = Math.max(0, Number(source.buffetAmount) || 0);
        const targetBuffet = Math.max(0, Number(target.buffetAmount) || 0);
        const mergedBuffetAmount = Math.min(
          SCHEMA_LIMITS.MAX_AMOUNT,
          sourceBuffet + targetBuffet,
        );
        const mergedBuffetSummary = [
          source.buffetSummary?.trim(),
          targetBuffet > 0 ? target.buffetSummary?.trim() : '',
        ]
          .filter(Boolean)
          .join(' + ')
          .slice(0, SCHEMA_LIMITS.BUFFET_SUMMARY_MAX);

        const nextTarget: StationState = {
          ...source,
          stationNumber: toNumber,
          alarmSound: target.alarmSound,
          buffetAmount: mergedBuffetAmount,
          buffetSummary: mergedBuffetSummary,
          coPlayer: sanitizeCoPlayer(source.coPlayer),
        };

        const nextSource: StationState = {
          stationNumber: fromNumber,
          status: 'idle',
          mode: 'timed',
          controllers: source.controllers,
          startTimeMs: 0,
          targetEndTimeMs: 0,
          durationMinutes: 60,
          isPaused: false,
          pausedAtMs: 0,
          accumulatedPausedMs: 0,
          alarmSound: source.alarmSound,
          customerName: '',
          roundingMode: 'none',
          manualAdjustment: 0,
          buffetAmount: 0,
          buffetSummary: '',
          extraRounds: 0,
          coPlayer: createDefaultCoPlayer(),
          prepaidAmount: 0,
          prepaidMethod: 'none',
          prepaidCashAmount: 0,
          prepaidCardId: '',
          prepaidRef: '',
        };

        // Migrate warning & alarm dedupe markers so timers continue without false re-alerts
        const nextFiveMin = { ...fiveMinBeepRef.current };
        for (const key of Object.keys(nextFiveMin)) {
          if (key.startsWith(`p1:${fromNumber}:`)) {
            nextFiveMin[`p1:${toNumber}:${key.slice(`p1:${fromNumber}:`.length)}`] =
              nextFiveMin[key];
            delete nextFiveMin[key];
          } else if (key.startsWith(`p2:${fromNumber}:`)) {
            nextFiveMin[`p2:${toNumber}:${key.slice(`p2:${fromNumber}:`.length)}`] =
              nextFiveMin[key];
            delete nextFiveMin[key];
          }
        }
        fiveMinBeepRef.current = nextFiveMin;

        const nextAutoOpened = { ...autoOpenedAlarmRef.current };
        for (const key of Object.keys(nextAutoOpened)) {
          if (key.startsWith(`${fromNumber}:`)) {
            nextAutoOpened[`${toNumber}:${key.slice(`${fromNumber}:`.length)}`] =
              nextAutoOpened[key];
            delete nextAutoOpened[key];
          }
        }
        autoOpenedAlarmRef.current = nextAutoOpened;

        if (lastAlarmPingRef.current[fromNumber] !== undefined) {
          lastAlarmPingRef.current[toNumber] = lastAlarmPingRef.current[fromNumber];
          delete lastAlarmPingRef.current[fromNumber];
        } else {
          delete lastAlarmPingRef.current[toNumber];
        }
        if (lastAlarmPingRef.current[100 + fromNumber] !== undefined) {
          lastAlarmPingRef.current[100 + toNumber] =
            lastAlarmPingRef.current[100 + fromNumber];
          delete lastAlarmPingRef.current[100 + fromNumber];
        } else {
          delete lastAlarmPingRef.current[100 + toNumber];
        }

        const nextStations = currentStations.map((st) => {
          if (st.stationNumber === toNumber) return nextTarget;
          if (st.stationNumber === fromNumber) return nextSource;
          return st;
        });

        stationsRef.current = nextStations;
        setStations(nextStations);
        persistDualJson(LOCAL_KEYS.STATIONS, nextStations);

        setCheckoutReq((prev) =>
          prev && prev.station.stationNumber === fromNumber
            ? { ...prev, station: nextTarget }
            : prev,
        );
        setBuffetModalStationNumber((prev) =>
          prev === fromNumber ? toNumber : prev,
        );
        setTransferSourceStationNumber(null);

        if (settingsRef.current.soundEnabled) {
          playActionChime('start');
        }

        if (activeWorkspaceId) {
          cancelDebouncedWrite(`station:${fromNumber}`);
          cancelDebouncedWrite(`station:${toNumber}`);
          const path = `workspaces/${activeWorkspaceId}/stations`;
          const batch = writeBatch(db);
          batch.set(
            doc(db, 'workspaces', activeWorkspaceId, 'stations', String(toNumber)),
            buildFirestoreStationPayload(activeWorkspaceId, nextTarget),
          );
          batch.set(
            doc(
              db,
              'workspaces',
              activeWorkspaceId,
              'stations',
              String(fromNumber),
            ),
            buildFirestoreStationPayload(activeWorkspaceId, nextSource),
          );
          void batch.commit().catch((err) => {
            try {
              handleFirestoreError(err, OperationType.WRITE, path);
            } catch {
              // Already logged by handleFirestoreError
            }
          });
        }

        const customerTag = source.customerName.trim()
          ? ` (${source.customerName.trim()})`
          : '';
        void recordActivityAlert({
          stationNumber: toNumber,
          category: 'session',
          actionTitle: `جابجایی مشتری از دستگاه ${fromNumber} به ${toNumber}`,
          details: `سفارش دستگاه ${fromNumber}${customerTag} با تمام زمان و حساب به دستگاه ${toNumber} منتقل شد`,
        });
      } finally {
        transferLockRef.current = false;
      }
    },
    [activeWorkspaceId, buildFirestoreStationPayload, recordActivityAlert],
  );

  const handleStartStation = async (
    stationNumber: 1 | 2 | 3 | 4,
    mode: SessionMode,
    controllers: ControllerCount,
    durationMinutes: number,
    customerName: string,
    prepayment?: PrepaymentPayload,
  ) => {
    const existing = stations.find((s) => s.stationNumber === stationNumber);
    // Double-start guard: prevent restarting an already active console
    if (existing && existing.status !== 'idle') return;
    const startMs = Date.now();
    const targetEndTimeMs =
      mode === 'open' ? 0 : startMs + durationMinutes * 60 * 1000;
    if (settings.soundEnabled) playActionChime('start');

    const safePrepaidAmt = prepayment
      ? Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(prepayment.amount)))
      : 0;
    const hasPrepay = Boolean(prepayment && safePrepaidAmt > 0 && prepayment.method !== 'none');
    const prepayMethod = hasPrepay && prepayment ? prepayment.method : 'none';
    const prepayCash = hasPrepay && prepayment ? Math.max(0, Math.min(safePrepaidAmt, Math.round(prepayment.cashAmount))) : 0;
    const prepayCardId = hasPrepay && prepayment?.cardId ? prepayment.cardId.slice(0, 64) : '';
    const prepayRef = hasPrepay && prepayment?.posRef ? toEnglishDigits(prepayment.posRef).trim().slice(0, SCHEMA_LIMITS.POS_REF_MAX) : '';

    await persistStation(
      {
        stationNumber,
        status: 'running',
        mode,
        controllers,
        startTimeMs: startMs,
        targetEndTimeMs,
        durationMinutes: mode === 'open' ? 0 : durationMinutes,
        isPaused: false,
        pausedAtMs: 0,
        accumulatedPausedMs: 0,
        alarmSound: existing?.alarmSound || 'whistle',
        customerName,
        roundingMode: 'none',
        buffetAmount: existing?.buffetAmount ?? 0,
        buffetSummary: existing?.buffetSummary ?? '',
        extraRounds: 0,
        coPlayer: existing?.coPlayer || createDefaultCoPlayer(),
        prepaidAmount: safePrepaidAmt,
        prepaidMethod: prepayMethod,
        prepaidCashAmount: prepayCash,
        prepaidCardId: prepayCardId,
        prepaidRef: prepayRef,
        alert5Sent: false,
        alertEndSent: false,
      },
      { immediate: true },
    );

    if (hasPrepay && prepayment) {
      const nowStamp = getJalaliStamp(new Date(startMs));
      const matchedCard = prepayCardId
        ? (settingsRef.current.bankCards || []).find((c) => c.id === prepayCardId)
        : undefined;
      const cardMeta = matchedCard
        ? { cardId: matchedCard.id, cardLabel: getCardShortLabel(matchedCard) }
        : {};
      const customerTag = customerName.trim() ? ` (${customerName.trim()})` : '';
      const baseNote = `پیش‌پرداخت دستگاه ${stationNumber}${customerTag}`.slice(
        0,
        SCHEMA_LIMITS.TX_NOTE_MAX,
      );

      if (prepayMethod === 'mixed_cash_pos' || prepayMethod === 'mixed_cash_card') {
        const secondMethod: PaymentMethod =
          prepayMethod === 'mixed_cash_pos' ? 'pos' : 'card_to_card';
        const secondAmt = Math.max(0, safePrepaidAmt - prepayCash);
        if (prepayCash > 0) {
          await createTransaction({
            stationNumber,
            type: 'session',
            controllers,
            mode,
            startTimeMs: startMs,
            endTimeMs: startMs,
            durationSeconds: 0,
            amount: prepayCash,
            paymentMethod: 'cash',
            posRef: '',
            jalaliDate: nowStamp.jalaliDate,
            jalaliMonth: nowStamp.jalaliMonth,
            jalaliTime: nowStamp.jalaliTime,
            note: `${baseNote} | نقدی`.slice(0, SCHEMA_LIMITS.TX_NOTE_MAX),
          });
        }
        if (secondAmt > 0) {
          await createTransaction({
            stationNumber,
            type: 'session',
            controllers,
            mode,
            startTimeMs: startMs,
            endTimeMs: startMs,
            durationSeconds: 0,
            amount: secondAmt,
            paymentMethod: secondMethod,
            posRef: prepayRef,
            jalaliDate: nowStamp.jalaliDate,
            jalaliMonth: nowStamp.jalaliMonth,
            jalaliTime: nowStamp.jalaliTime,
            note: `${baseNote} | ${getPaymentMethodLabel(secondMethod)}`.slice(
              0,
              SCHEMA_LIMITS.TX_NOTE_MAX,
            ),
            ...(secondMethod === 'card_to_card' ? cardMeta : {}),
          });
        }
      } else if (prepayMethod !== 'none') {
        await createTransaction({
          stationNumber,
          type: 'session',
          controllers,
          mode,
          startTimeMs: startMs,
          endTimeMs: startMs,
          durationSeconds: 0,
          amount: safePrepaidAmt,
          paymentMethod: prepayMethod,
          posRef: prepayMethod === 'cash' ? '' : prepayRef,
          jalaliDate: nowStamp.jalaliDate,
          jalaliMonth: nowStamp.jalaliMonth,
          jalaliTime: nowStamp.jalaliTime,
          note: baseNote,
          ...(prepayMethod === 'card_to_card' ? cardMeta : {}),
        });
      }
    }

    void recordActivityAlert({
      stationNumber,
      category: 'session',
      actionTitle:
        mode === 'open'
          ? 'شروع وقت آزاد'
          : `شروع زمان مشخص (${durationMinutes} دقیقه)`,
      details: `دستگاه ${stationNumber} با ${controllers} دسته${
        customerName.trim() ? ` برای «${customerName.trim()}»` : ''
      }${hasPrepay ? ` (پیش‌پرداخت: ${formatToman(safePrepaidAmt)} ت)` : ''} روشن شد`,
    });
  };

  const handleUpdateControllers = async (
    stationNumber: 1 | 2 | 3 | 4,
    controllers: ControllerCount,
  ) => {
    const st = stations.find((s) => s.stationNumber === stationNumber);
    if (!st || st.controllers === controllers) return;
    await persistStation({ ...st, controllers });
    void recordActivityAlert({
      stationNumber,
      category: 'controllers',
      actionTitle: `تغییر تعداد دسته به ${controllers} دسته`,
      details: `تعداد دسته دستگاه ${stationNumber} از ${st.controllers} به ${controllers} دسته تغییر یافت`,
    });
  };

  const handleChangeAlarmSound = async (
    stationNumber: 1 | 2 | 3 | 4,
    alarmSound: AlarmSoundType,
  ) => {
    const st = stations.find((s) => s.stationNumber === stationNumber);
    if (!st || st.alarmSound === alarmSound) return;
    await persistStation({ ...st, alarmSound });
    void recordActivityAlert({
      stationNumber,
      category: 'settings',
      actionTitle: 'تغییر صدای زنگ دستگاه',
      details: `صدای زنگ پایان دستگاه ${stationNumber} تغییر داده شد`,
    });
  };

  const handleChangeRoundingMode = async (
    stationNumber: 1 | 2 | 3 | 4,
    roundingMode: RoundingMode,
  ) => {
    const st = stations.find((s) => s.stationNumber === stationNumber);
    if (!st || st.roundingMode === roundingMode) return;
    await persistStation({ ...st, roundingMode });
    const modeLabel =
      roundingMode === 'up'
        ? 'گرد رو به بالا'
        : roundingMode === 'down'
        ? 'گرد رو به پایین'
        : 'مبلغ دقیق';
    void recordActivityAlert({
      stationNumber,
      category: 'rounding',
      actionTitle: `تغییر گرد کردن مبلغ (${modeLabel})`,
      details: `محاسبه مبلغ دستگاه ${stationNumber} روی حالت «${modeLabel}» قرار گرفت`,
    });
  };

  const handleChangeManualAdjustment = async (
    stationNumber: 1 | 2 | 3 | 4,
    manualAdjustment: number,
  ) => {
    const st = stationsRef.current.find((s) => s.stationNumber === stationNumber);
    if (!st) return;
    const clamped = Math.max(
      -SCHEMA_LIMITS.MAX_AMOUNT,
      Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(manualAdjustment) || 0)),
    );
    if ((st.manualAdjustment || 0) === clamped) return;
    await persistStation({ ...st, manualAdjustment: clamped });
    void recordActivityAlert({
      stationNumber,
      category: 'rounding',
      actionTitle:
        clamped === 0
          ? 'حذف تغییر دستی مبلغ'
          : `تغییر دستی مبلغ (${clamped > 0 ? '+' : '−'}${formatToman(Math.abs(clamped))} ت)`,
      details: `مبلغ تعدیل دستی دستگاه ${stationNumber} روی ${clamped > 0 ? '+' : ''}${formatToman(clamped)} تومان تنظیم شد`,
    });
  };

  const handleTogglePause = async (stationNumber: 1 | 2 | 3 | 4) => {
    const st = stationsRef.current.find((s) => s.stationNumber === stationNumber);
    if (!st || st.status === 'idle') return;
    const now = Date.now();

    if (!st.isPaused) {
      stopStationAlarm(`p1:${stationNumber}`);
      cancelPendingVoiceRepeats();
      await persistStation(
        {
          ...st,
          isPaused: true,
          pausedAtMs: now,
        },
        { immediate: true },
      );
      void recordActivityAlert({
        stationNumber,
        category: 'time',
        actionTitle: 'توقف موقت زمان (استپ)',
        details: `تایمر دستگاه ${stationNumber} متوقف شد`,
      });
    } else {
      const prevPausedAt = Math.max(0, Math.round(Number(st.pausedAtMs) || 0));
      const pauseDelta = prevPausedAt > 0 ? Math.max(0, now - prevPausedAt) : 0;
      const prevAccum = Math.max(0, Math.round(Number(st.accumulatedPausedMs) || 0));
      const prevTargetEnd = Math.max(0, Math.round(Number(st.targetEndTimeMs) || 0));
      await persistStation(
        {
          ...st,
          isPaused: false,
          pausedAtMs: 0,
          accumulatedPausedMs: prevAccum + pauseDelta,
          targetEndTimeMs:
            st.mode === 'timed' && prevTargetEnd > 0
              ? prevTargetEnd + pauseDelta
              : prevTargetEnd,
        },
        { immediate: true },
      );
      void recordActivityAlert({
        stationNumber,
        category: 'time',
        actionTitle: 'ادامه زمان (رفع استپ)',
        details: `تایمر دستگاه ${stationNumber} دوباره به کار افتاد`,
      });
    }
  };

  const handleExtendTime = async (
    stationNumber: 1 | 2 | 3 | 4,
    addMinutes: number,
  ) => {
    const st = stationsRef.current.find((s) => s.stationNumber === stationNumber);
    if (!st || st.status === 'idle' || st.mode !== 'timed') return;
    const referenceNow =
      st.isPaused && st.pausedAtMs > 0 ? st.pausedAtMs : Date.now();
    const baseEnd = Math.max(referenceNow, st.targetEndTimeMs);
    const nextEndMs = baseEnd + addMinutes * 60 * 1000;
    const nextRemMs = nextEndMs - referenceNow;
    if (nextRemMs > 0) {
      stopStationAlarm(`p1:${stationNumber}`);
      for (const k of Object.keys(endAlarmPlayedRef.current)) {
        if (k.startsWith(`p1:${stationNumber}:`)) {
          delete endAlarmPlayedRef.current[k];
        }
      }
    }
    await persistStation({
      ...st,
      status: 'running',
      targetEndTimeMs: nextEndMs,
      durationMinutes: Math.min(
        SCHEMA_LIMITS.MAX_DURATION_MIN,
        st.durationMinutes + addMinutes,
      ),
      alert5Sent: nextRemMs > 300_000 ? false : st.alert5Sent,
      alertEndSent: nextRemMs > 0 ? false : st.alertEndSent,
    });
    void recordActivityAlert({
      stationNumber,
      category: 'time',
      actionTitle: `تمدید زمان (+${addMinutes} دقیقه)`,
      details: `به زمان دستگاه ${stationNumber} مقدار ${addMinutes} دقیقه اضافه شد`,
    });
  };

  const handleChangeExtraRounds = async (
    stationNumber: 1 | 2 | 3 | 4,
    delta: number,
  ) => {
    const st = stations.find((s) => s.stationNumber === stationNumber);
    if (!st || st.status === 'idle') return;
    const prevRounds = Math.max(0, Math.floor(Number(st.extraRounds) || 0));
    const nextRounds = Math.max(0, Math.min(999, prevRounds + delta));
    if (nextRounds === prevRounds) return;
    await persistStation({ ...st, extraRounds: nextRounds });
    if (settings.soundEnabled && delta > 0) playActionChime('start');
    void recordActivityAlert({
      stationNumber,
      category: 'time',
      actionTitle: delta > 0 ? 'افزودن دست وقت اضافه' : 'کم کردن دست وقت اضافه',
      details: `تعداد دست وقت اضافه دستگاه ${stationNumber} روی ${nextRounds} دست تنظیم شد`,
    });
  };

  const handleSilenceAlarm = async (stationNumber: 1 | 2 | 3 | 4) => {
    const st = stationsRef.current.find((s) => s.stationNumber === stationNumber);
    if (!st) return;
    stopStationAlarm(`p1:${stationNumber}`);
    cancelPendingVoiceRepeats();
    await persistStation({ ...st, status: 'running' });
    void recordActivityAlert({
      stationNumber,
      category: 'session',
      actionTitle: 'قطع صدای زنگ پایان',
      details: `هشدار صوتی دستگاه ${stationNumber} خاموش شد`,
    });
  };

  const handleCancelSession = async (stationNumber: 1 | 2 | 3 | 4) => {
    const st = stationsRef.current.find((s) => s.stationNumber === stationNumber);
    if (!st) return;
    const elapsedSeconds =
      st.status !== 'idle' && st.startTimeMs > 0
        ? computeLiveSessionMetrics(st, Date.now(), settingsRef.current).elapsedSeconds
        : 0;
    const elapsedLabel = formatDurationHMS(elapsedSeconds);
    cancelPendingVoiceRepeats();
    setCheckoutReq((curr) =>
      curr && curr.station.stationNumber === stationNumber ? null : curr,
    );
    await resetStationToIdle(stationNumber);
    void recordActivityAlert({
      stationNumber,
      category: 'session',
      actionTitle: 'ریست سفارش بدون ثبت درآمد',
      details: `سفارش دستگاه ${stationNumber} (زمان سپری‌شده: ${elapsedLabel}) ریست و صفر شد؛ هیچ مبلغی به درآمد روزانه یا صندوق اضافه نشد`.slice(
        0,
        SCHEMA_LIMITS.ALERT_DETAILS_MAX,
      ),
    });
  };

  // --- Independent Co-Player / Second Player («وقت نفر دوم / هم‌بازی») Handlers ---
  const handleStartCoPlayer = async (
    stationNumber: 1 | 2 | 3 | 4,
    mode: SessionMode,
    durationMinutes: number,
    customerName: string,
  ) => {
    const st = stations.find((s) => s.stationNumber === stationNumber);
    if (!st || st.status === 'idle') return;
    const prevCp = st.coPlayer || createDefaultCoPlayer();
    if (prevCp.status !== 'idle') return;

    const startMs = Date.now();
    const targetEndTimeMs =
      mode === 'open' ? 0 : startMs + durationMinutes * 60 * 1000;
    if (settings.soundEnabled) playActionChime('start');

    await persistStation({
      ...st,
      coPlayer: {
        status: 'running',
        mode,
        startTimeMs: startMs,
        targetEndTimeMs,
        durationMinutes: mode === 'open' ? 0 : durationMinutes,
        isPaused: false,
        pausedAtMs: 0,
        accumulatedPausedMs: 0,
        customerName: customerName.trim().slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
        alert5Sent: false,
        alertEndSent: false,
      },
    });

    void recordActivityAlert({
      stationNumber,
      category: 'session',
      actionTitle: 'شروع وقت نفر دوم / هم‌بازی',
      details: `تایمر هم‌بازی دستگاه ${stationNumber} (${
        mode === 'open' ? 'وقت آزاد' : `${durationMinutes} دقیقه`
      }) روشن شد`,
    });
  };

  const handleToggleCoPlayerPause = async (stationNumber: 1 | 2 | 3 | 4) => {
    const st = stationsRef.current.find((s) => s.stationNumber === stationNumber);
    if (!st || st.coPlayer.status === 'idle') return;
    const cp = st.coPlayer;
    const now = Date.now();

    if (!cp.isPaused) {
      stopStationAlarm(`p2:${stationNumber}`);
      await persistStation({
        ...st,
        coPlayer: {
          ...cp,
          isPaused: true,
          pausedAtMs: now,
        },
      });
    } else {
      const pauseDelta = cp.pausedAtMs > 0 ? Math.max(0, now - cp.pausedAtMs) : 0;
      await persistStation({
        ...st,
        coPlayer: {
          ...cp,
          isPaused: false,
          pausedAtMs: 0,
          accumulatedPausedMs: (cp.accumulatedPausedMs || 0) + pauseDelta,
          targetEndTimeMs:
            cp.mode === 'timed' && cp.targetEndTimeMs > 0
              ? cp.targetEndTimeMs + pauseDelta
              : cp.targetEndTimeMs,
        },
      });
    }
  };

  const handleExtendCoPlayerTime = async (
    stationNumber: 1 | 2 | 3 | 4,
    addMinutes: number,
  ) => {
    const st = stationsRef.current.find((s) => s.stationNumber === stationNumber);
    if (!st || st.coPlayer.status === 'idle' || st.coPlayer.mode !== 'timed') return;
    const cp = st.coPlayer;
    const referenceNow = cp.isPaused && cp.pausedAtMs > 0 ? cp.pausedAtMs : Date.now();
    const baseEnd = Math.max(referenceNow, cp.targetEndTimeMs);
    const nextEndMs = baseEnd + addMinutes * 60 * 1000;
    const nextRemMs = nextEndMs - referenceNow;
    if (nextRemMs > 0) {
      stopStationAlarm(`p2:${stationNumber}`);
      for (const k of Object.keys(endAlarmPlayedRef.current)) {
        if (k.startsWith(`p2:${stationNumber}:`)) {
          delete endAlarmPlayedRef.current[k];
        }
      }
    }
    await persistStation({
      ...st,
      coPlayer: {
        ...cp,
        status: 'running',
        targetEndTimeMs: nextEndMs,
        durationMinutes: Math.min(
          SCHEMA_LIMITS.MAX_DURATION_MIN,
          cp.durationMinutes + addMinutes,
        ),
        alert5Sent: nextRemMs > 300_000 ? false : cp.alert5Sent,
        alertEndSent: nextRemMs > 0 ? false : cp.alertEndSent,
      },
    });
    void recordActivityAlert({
      stationNumber,
      category: 'time',
      actionTitle: `تمدید وقت هم‌بازی (+${addMinutes} دقیقه)`,
      details: `به زمان هم‌بازی دستگاه ${stationNumber} مقدار ${addMinutes} دقیقه اضافه شد`,
    });
  };

  const handleSilenceCoPlayerAlarm = async (stationNumber: 1 | 2 | 3 | 4) => {
    const st = stationsRef.current.find((s) => s.stationNumber === stationNumber);
    if (!st || st.coPlayer.status !== 'alarm') return;
    stopStationAlarm(`p2:${stationNumber}`);
    cancelPendingVoiceRepeats();
    await persistStation({
      ...st,
      coPlayer: { ...st.coPlayer, status: 'running' },
    });
  };

  const handleResetCoPlayer = async (stationNumber: 1 | 2 | 3 | 4) => {
    const st = stationsRef.current.find((s) => s.stationNumber === stationNumber);
    if (!st) return;
    stopStationAlarm(`p2:${stationNumber}`);
    if (st.coPlayer?.status === 'alarm') {
      cancelPendingVoiceRepeats();
    }
    delete lastAlarmPingRef.current[100 + stationNumber];
    for (const k of Object.keys(fiveMinBeepRef.current)) {
      if (k.startsWith(`p2:${stationNumber}:`)) {
        delete fiveMinBeepRef.current[k];
      }
    }
    for (const k of Object.keys(endAlarmPlayedRef.current)) {
      if (k.startsWith(`p2:${stationNumber}:`)) {
        delete endAlarmPlayedRef.current[k];
      }
    }
    await persistStation(
      {
        ...st,
        coPlayer: createDefaultCoPlayer(),
      },
      { immediate: true },
    );
    void recordActivityAlert({
      stationNumber,
      category: 'session',
      actionTitle: 'ریست وقت نفر دوم بدون ثبت درآمد',
      details: `وقت نفر دوم دستگاه ${stationNumber} ریست و صفر شد؛ هیچ مبلغی به درآمد روزانه یا صندوق اضافه نشد`.slice(
        0,
        SCHEMA_LIMITS.ALERT_DETAILS_MAX,
      ),
    });
  };

  const createTransaction = async (
    tx: Omit<TransactionRecord, 'id'>,
  ): Promise<void> => {
    const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const rawCtrl = Number(tx.controllers);
    const safeControllers: ControllerCount =
      rawCtrl === 1 || rawCtrl === 3 || rawCtrl === 4 ? rawCtrl : 2;
    const safeStationNum: 0 | 1 | 2 | 3 | 4 =
      tx.stationNumber >= 1 && tx.stationNumber <= 4
        ? (Math.floor(tx.stationNumber) as 1 | 2 | 3 | 4)
        : 0;
    const safeStart = Math.max(0, Math.round(Number(tx.startTimeMs) || 0));
    const safeEnd = Math.max(0, Math.round(Number(tx.endTimeMs) || Date.now()));
    const safeDuration = Math.max(
      0,
      Math.min(864000, Math.floor(Number(tx.durationSeconds) || 0)),
    );
    const safeAmount = Math.max(
      0,
      Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(tx.amount) || 0)),
    );
    const rawAdj = Number(tx.adjustmentAmount);
    const safeAdj =
      Number.isFinite(rawAdj) && Math.round(rawAdj) !== 0
        ? Math.max(
            -SCHEMA_LIMITS.MAX_AMOUNT,
            Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(rawAdj)),
          )
        : 0;
    const safePosRef = String(tx.posRef || '').slice(0, SCHEMA_LIMITS.POS_REF_MAX);
    const safeNote = String(tx.note || '').slice(0, SCHEMA_LIMITS.TX_NOTE_MAX);
    const safeMethod = normalizePaymentMethod(tx.paymentMethod);

    const nextRecord: TransactionRecord = {
      id: txId,
      ...tx,
      stationNumber: safeStationNum,
      controllers: safeControllers,
      startTimeMs: safeStart,
      endTimeMs: safeEnd,
      durationSeconds: safeDuration,
      amount: safeAmount,
      paymentMethod: safeMethod,
      posRef: safePosRef,
      note: safeNote,
      ...(safeAdj !== 0 ? { adjustmentAmount: safeAdj } : {}),
    };
    const nextTransactions = [nextRecord, ...transactionsRef.current];
    transactionsRef.current = nextTransactions;
    setTransactions(nextTransactions);
    persistDualJson(LOCAL_KEYS.TRANSACTIONS, nextTransactions);

    if (!activeWorkspaceId) {
      return;
    }
    const path = `workspaces/${activeWorkspaceId}/transactions/${txId}`;
    void setDoc(doc(db, 'workspaces', activeWorkspaceId, 'transactions', txId), {
      ownerId: activeWorkspaceId,
      stationNumber: safeStationNum,
      type: nextRecord.type,
      controllers: safeControllers,
      mode: nextRecord.mode,
      startTimeMs: safeStart,
      endTimeMs: safeEnd,
      durationSeconds: safeDuration,
      amount: safeAmount,
      paymentMethod: safeMethod,
      posRef: safePosRef,
      jalaliDate: nextRecord.jalaliDate,
      jalaliMonth: nextRecord.jalaliMonth,
      jalaliTime: nextRecord.jalaliTime,
      note: safeNote,
      ...(nextRecord.cardId ? { cardId: nextRecord.cardId.slice(0, 64) } : {}),
      ...(nextRecord.cardLabel ? { cardLabel: nextRecord.cardLabel.slice(0, 60) } : {}),
      ...(safeAdj !== 0 ? { adjustmentAmount: safeAdj } : {}),
      createdAt: serverTimestamp(),
    }).catch((err) => {
      if (isTransientNetworkError(err)) return;
      try {
        handleFirestoreError(err, OperationType.CREATE, path);
      } catch {
        // Already logged by handleFirestoreError
      }
    });
  };

  const accrueCustomerLoyalty = async (params: {
    customerId?: string | null;
    customerName: string;
    customerPhone?: string;
    saveNewCustomer?: boolean;
    elapsedSeconds: number;
    spentAmount: number;
    redeemedFreeHour?: boolean;
  }): Promise<string | null> => {
    const cleanName = (params.customerName || '')
      .trim()
      .slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX);
    const stamp = getJalaliStamp(new Date());
    const playedMinutes = Math.max(0, Math.round((params.elapsedSeconds || 0) / 60));
    const spent = Math.max(0, Math.round(params.spentAmount || 0));
    const targetHours = Math.max(
      SCHEMA_LIMITS.LOYALTY_HOURS_MIN,
      Math.min(
        SCHEMA_LIMITS.LOYALTY_HOURS_MAX,
        Math.round(Number(settingsRef.current.loyaltyHoursTarget) || 10),
      ),
    );
    const targetMinutes = targetHours * 60;

    const existing = params.customerId
      ? customersRef.current.find((c) => c.id === params.customerId)
      : undefined;

    if (existing) {
      const deduct = params.redeemedFreeHour ? targetMinutes : 0;
      const nextVisits = Math.min(100000, existing.visitsCount + 1);
      const nextTotalPlayed = Math.min(10000000, existing.totalPlayedMinutes + playedMinutes);
      const nextLoyalty = Math.max(
        0,
        Math.min(10000000, existing.loyaltyMinutes - deduct + playedMinutes),
      );
      const nextTotalSpent = Math.min(10000000000, existing.totalSpent + spent);
      const nextFreeRedeemed = Math.min(
        100000,
        existing.freeHoursRedeemed + (params.redeemedFreeHour ? 1 : 0),
      );

      const nextCustomers = customersRef.current.map((c) =>
        c.id === existing.id
          ? {
              ...c,
              visitsCount: nextVisits,
              totalPlayedMinutes: nextTotalPlayed,
              loyaltyMinutes: nextLoyalty,
              totalSpent: nextTotalSpent,
              freeHoursRedeemed: nextFreeRedeemed,
              lastVisitJalali: stamp.jalaliDate,
            }
          : c,
      );
      customersRef.current = nextCustomers;
      setCustomers(nextCustomers);
      persistDualJson(LOCAL_KEYS.CUSTOMERS, nextCustomers.slice(0, 300));

      if (activeWorkspaceId) {
        const path = `workspaces/${activeWorkspaceId}/customers/${existing.id}`;
        void updateDoc(doc(db, 'workspaces', activeWorkspaceId, 'customers', existing.id), {
          visitsCount: nextVisits,
          totalPlayedMinutes: nextTotalPlayed,
          loyaltyMinutes: nextLoyalty,
          totalSpent: nextTotalSpent,
          freeHoursRedeemed: nextFreeRedeemed,
          lastVisitJalali: stamp.jalaliDate,
          updatedAt: serverTimestamp(),
        }).catch((err) => {
          try {
            handleFirestoreError(err, OperationType.UPDATE, path);
          } catch {
            // Already logged by handleFirestoreError
          }
        });
      }
      return existing.id;
    }

    if (params.saveNewCustomer && cleanName) {
      const duplicate = customersRef.current.find(
        (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase(),
      );
      if (duplicate) return duplicate.id;
      const nowEpoch = Date.now();
      const customerId = `cust_${nowEpoch}_${Math.random().toString(36).slice(2, 7)}`;
      const cleanPhone = toEnglishDigits(params.customerPhone || '')
        .trim()
        .slice(0, SCHEMA_LIMITS.PHONE_MAX);
      const record: CustomerRecord = {
        id: customerId,
        name: cleanName,
        phone: cleanPhone,
        parentPhone: '',
        accountBalance: 0,
        visitsCount: 1,
        totalPlayedMinutes: playedMinutes,
        loyaltyMinutes: playedMinutes,
        totalSpent: spent,
        freeHoursRedeemed: 0,
        defaultDiscountPercent: 0,
        note: '',
        lastVisitJalali: stamp.jalaliDate,
        createdAtMs: nowEpoch,
      };
      const nextCustomers = [record, ...customersRef.current];
      customersRef.current = nextCustomers;
      setCustomers(nextCustomers);
      persistDualJson(LOCAL_KEYS.CUSTOMERS, nextCustomers.slice(0, 300));
      if (activeWorkspaceId) {
        const path = `workspaces/${activeWorkspaceId}/customers/${customerId}`;
        void setDoc(doc(db, 'workspaces', activeWorkspaceId, 'customers', customerId), {
          ownerId: activeWorkspaceId,
          name: record.name,
          phone: record.phone,
          parentPhone: '',
          accountBalance: 0,
          visitsCount: record.visitsCount,
          totalPlayedMinutes: record.totalPlayedMinutes,
          loyaltyMinutes: record.loyaltyMinutes,
          totalSpent: record.totalSpent,
          freeHoursRedeemed: record.freeHoursRedeemed,
          defaultDiscountPercent: record.defaultDiscountPercent,
          note: record.note,
          lastVisitJalali: record.lastVisitJalali,
          createdAtMs: record.createdAtMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) => {
          try {
            handleFirestoreError(err, OperationType.CREATE, path);
          } catch {
            // Already logged by handleFirestoreError
          }
        });
      }
      return customerId;
    }
    return null;
  };

  const handleConfirmPayment = async (
    params: {
      station: StationState;
      method: PaymentMethod;
      finalAmount: number;
      elapsedSeconds: number;
      posRef: string;
      cardId?: string;
      cardLabel?: string;
      adjustmentAmount?: number;
      note: string;
    } & CheckoutLoyaltyPayload,
  ) => {
    const stationNum = params.station.stationNumber;
    if (checkoutInFlightRef.current.has(stationNum)) return;
    checkoutInFlightRef.current.add(stationNum);
    try {
      const now = new Date();
      const stamp = getJalaliStamp(now);
      const prepaidAmt = Math.max(0, Number(params.station.prepaidAmount) || 0);
      const safeAmount = Math.max(
        0,
        Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(params.finalAmount) || 0)),
      );
      const safeElapsed = Math.max(
        0,
        Math.min(864000, Math.floor(Number(params.elapsedSeconds) || 0)),
      );

      stopStationAlarm(`p1:${stationNum}`);
      stopStationAlarm(`p2:${stationNum}`);
      cancelPendingVoiceRepeats();
      await createTransaction({
        stationNumber: stationNum,
        type: 'session',
        controllers: params.station.controllers,
        mode: params.station.mode,
        startTimeMs: Math.max(0, Math.round(Number(params.station.startTimeMs) || 0)),
        endTimeMs: now.getTime(),
        durationSeconds: safeElapsed,
        amount: safeAmount,
        paymentMethod: params.method,
        posRef: String(params.posRef || ''),
        jalaliDate: stamp.jalaliDate,
        jalaliMonth: stamp.jalaliMonth,
        jalaliTime: stamp.jalaliTime,
        note:
          safeAmount === 0 && prepaidAmt > 0 && !params.note
            ? 'تسویه کامل با پیش‌پرداخت قبلی'
            : String(params.note || ''),
        ...(params.method === 'card_to_card' && params.cardId
          ? { cardId: params.cardId, cardLabel: params.cardLabel || '' }
          : {}),
        ...(params.adjustmentAmount
          ? { adjustmentAmount: Math.round(Number(params.adjustmentAmount) || 0) }
          : {}),
      });

      await resetStationToIdle(stationNum);
      setCheckoutReq(null);

      try {
        await accrueCustomerLoyalty({
          customerId: params.customerId,
          customerName: params.station.customerName,
          customerPhone: params.customerPhone,
          saveNewCustomer: params.saveNewCustomer,
          elapsedSeconds: safeElapsed,
          spentAmount: safeAmount,
          redeemedFreeHour: params.redeemedFreeHour,
        });
      } catch (err) {
        console.warn('Loyalty accrual failed after checkout:', err);
      }

      if (settingsRef.current.soundEnabled) playActionChime('checkout');
      void recordActivityAlert({
        stationNumber: stationNum,
        category: 'transaction',
        actionTitle: `تسویه حساب (${getPaymentMethodLabel(params.method)})`,
        details: `دستگاه ${stationNum} به مبلغ ${formatToman(safeAmount)} تومان تسویه شد`,
      });
    } finally {
      checkoutInFlightRef.current.delete(stationNum);
    }
  };

  const handleConfirmSplitPayment = async (params: SplitPaymentParams) => {
    const stationNum = params.station.stationNumber;
    if (checkoutInFlightRef.current.has(stationNum)) return;
    checkoutInFlightRef.current.add(stationNum);
    try {
    const now = new Date();
    const nowEpoch = now.getTime();
    const stamp = getJalaliStamp(now);
    const currentSt =
      stationsRef.current.find((s) => s.stationNumber === stationNum) ?? params.station;
    const cleanedRef = toEnglishDigits(params.posRef || '')
      .trim()
      .slice(0, SCHEMA_LIMITS.POS_REF_MAX);
    const safeDuration = Math.max(
      0,
      Math.min(864000, Math.floor(Number(params.elapsedSeconds) || 0)),
    );
    const safeStart = Math.max(0, Math.round(Number(params.station.startTimeMs) || 0));
    const legs = (
      [
        { method: 'cash' as PaymentMethod, amount: Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(params.cashAmount) || 0))) },
        { method: 'pos' as PaymentMethod, amount: Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(params.posAmount) || 0))) },
        {
          method: 'card_to_card' as PaymentMethod,
          amount: Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(params.cardToCardAmount) || 0))),
        },
      ]
    ).filter((l) => l.amount > 0);
    const debtAmt = Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(params.debtAmount) || 0)));

    stopStationAlarm(`p1:${stationNum}`);
    stopStationAlarm(`p2:${stationNum}`);
    cancelPendingVoiceRepeats();
    delete lastAlarmPingRef.current[stationNum];
    delete lastAlarmPingRef.current[100 + stationNum];
    for (const k of Object.keys(fiveMinBeepRef.current)) {
      if (k.startsWith(`p1:${stationNum}:`) || k.startsWith(`p2:${stationNum}:`)) {
        delete fiveMinBeepRef.current[k];
      }
    }
    for (const k of Object.keys(endAlarmPlayedRef.current)) {
      if (k.startsWith(`p1:${stationNum}:`) || k.startsWith(`p2:${stationNum}:`)) {
        delete endAlarmPlayedRef.current[k];
      }
    }
    for (const k of Object.keys(autoOpenedAlarmRef.current)) {
      if (k.startsWith(`${stationNum}:`)) {
        delete autoOpenedAlarmRef.current[k];
      }
    }

    const idleStation: StationState = {
      stationNumber: stationNum,
      status: 'idle',
      mode: 'timed',
      controllers: currentSt.controllers,
      startTimeMs: 0,
      targetEndTimeMs: 0,
      durationMinutes: 60,
      isPaused: false,
      pausedAtMs: 0,
      accumulatedPausedMs: 0,
      alarmSound: currentSt.alarmSound,
      customerName: '',
      roundingMode: 'none',
      manualAdjustment: 0,
      buffetAmount: 0,
      buffetSummary: '',
      extraRounds: 0,
      coPlayer: createDefaultCoPlayer(),
      prepaidAmount: 0,
      prepaidMethod: 'none',
      prepaidCashAmount: 0,
      prepaidCardId: '',
      prepaidRef: '',
      alert5Sent: false,
      alertEndSent: false,
    };

    const hasCashLeg = legs.some((l) => l.method === 'cash');
    const hasPosLeg = legs.some((l) => l.method === 'pos');
    const hasCardLeg = legs.some((l) => l.method === 'card_to_card');
    const comboLabel =
      hasPosLeg && debtAmt > 0 && !hasCashLeg && !hasCardLeg
        ? 'ترکیبی: پوز + بدهکار'
        : hasCardLeg && hasPosLeg && !hasCashLeg
          ? 'ترکیبی: کارت به کارت + پوز کارت'
          : hasCashLeg && hasPosLeg && !hasCardLeg
            ? 'ترکیبی: نقدی + پوز کارت'
            : 'پرداخت ترکیبی';

    const baseNote = params.note.trim();
    const newTxRecords: TransactionRecord[] = legs.map((leg, idx) => ({
      id: `tx_${nowEpoch}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      stationNumber: stationNum,
      type: 'session',
      controllers: params.station.controllers,
      mode: params.station.mode,
      startTimeMs: safeStart,
      endTimeMs: nowEpoch,
      durationSeconds: idx === 0 ? safeDuration : 0,
      amount: leg.amount,
      paymentMethod: leg.method,
      posRef: leg.method === 'cash' ? '' : cleanedRef,
      jalaliDate: stamp.jalaliDate,
      jalaliMonth: stamp.jalaliMonth,
      jalaliTime: stamp.jalaliTime,
      note: (baseNote ? `${comboLabel} | ${baseNote}` : comboLabel).slice(
        0,
        SCHEMA_LIMITS.TX_NOTE_MAX,
      ),
      ...(leg.method === 'card_to_card' && params.cardId
        ? { cardId: params.cardId, cardLabel: params.cardLabel || '' }
        : {}),
      ...(idx === 0 && params.adjustmentAmount && Math.round(Number(params.adjustmentAmount) || 0) !== 0
        ? {
            adjustmentAmount: Math.max(
              -SCHEMA_LIMITS.MAX_AMOUNT,
              Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(params.adjustmentAmount) || 0)),
            ),
          }
        : {}),
    }));

    const newDebtorRecord: DebtorRecord | null =
      debtAmt > 0
        ? {
            id: `deb_${nowEpoch}_${Math.random().toString(36).slice(2, 7)}`,
            firstName: params.firstName.trim().slice(0, SCHEMA_LIMITS.FIRST_NAME_MAX),
            lastName: params.lastName.trim().slice(0, SCHEMA_LIMITS.LAST_NAME_MAX),
            phone: toEnglishDigits(params.phone).trim().slice(0, SCHEMA_LIMITS.PHONE_MAX),
            amount: debtAmt,
            originalAmount: debtAmt,
            stationNumber: stationNum,
            jalaliDate: stamp.jalaliDate,
            jalaliTime: stamp.jalaliTime,
            status: 'unpaid',
            note: (baseNote ? `باقیمانده ترکیبی | ${baseNote}` : 'باقیمانده پرداخت ترکیبی').slice(
              0,
              SCHEMA_LIMITS.DEBTOR_NOTE_MAX,
            ),
          }
        : null;

    // Optimistic LocalStorage-first commit so checkout feels instant even offline
    cancelDebouncedWrite(`station:${stationNum}`);
    if (newTxRecords.length > 0) {
      const nextTransactions = [...newTxRecords, ...transactionsRef.current];
      transactionsRef.current = nextTransactions;
      setTransactions(nextTransactions);
      persistDualJson(LOCAL_KEYS.TRANSACTIONS, nextTransactions);
    }
    if (newDebtorRecord) {
      lastDebtorsWriteAtRef.current = Date.now();
      const nextDebtors = [newDebtorRecord, ...debtorsRef.current];
      debtorsRef.current = nextDebtors;
      setDebtors(nextDebtors);
      persistDualJson(LOCAL_KEYS.DEBTORS, nextDebtors);
    }
    const nextStations = stationsRef.current.map((s) =>
      s.stationNumber === stationNum ? idleStation : s,
    );
    stationsRef.current = nextStations;
    setStations(nextStations);
    persistDualJson(LOCAL_KEYS.STATIONS, nextStations);

    lastStationWriteAtRef.current[stationNum] = Date.now();
    if (activeWorkspaceId) {
      const batch = writeBatch(db);
      for (const tx of newTxRecords) {
        batch.set(doc(db, 'workspaces', activeWorkspaceId, 'transactions', tx.id), {
          ownerId: activeWorkspaceId,
          stationNumber: tx.stationNumber,
          type: tx.type,
          controllers: tx.controllers,
          mode: tx.mode,
          startTimeMs: tx.startTimeMs,
          endTimeMs: tx.endTimeMs,
          durationSeconds: tx.durationSeconds,
          amount: tx.amount,
          paymentMethod: tx.paymentMethod,
          posRef: tx.posRef,
          jalaliDate: tx.jalaliDate,
          jalaliMonth: tx.jalaliMonth,
          jalaliTime: tx.jalaliTime,
          note: tx.note,
          ...(tx.cardId ? { cardId: tx.cardId.slice(0, 64) } : {}),
          ...(tx.cardLabel ? { cardLabel: tx.cardLabel.slice(0, 60) } : {}),
          ...(typeof tx.adjustmentAmount === 'number' && tx.adjustmentAmount !== 0
            ? { adjustmentAmount: Math.round(tx.adjustmentAmount) }
            : {}),
          createdAt: serverTimestamp(),
        });
      }
      if (newDebtorRecord) {
        batch.set(doc(db, 'workspaces', activeWorkspaceId, 'debtors', newDebtorRecord.id), {
          ownerId: activeWorkspaceId,
          firstName: newDebtorRecord.firstName,
          lastName: newDebtorRecord.lastName,
          phone: newDebtorRecord.phone,
          amount: newDebtorRecord.amount,
          originalAmount: newDebtorRecord.originalAmount,
          stationNumber: newDebtorRecord.stationNumber,
          durationSeconds: safeDuration,
          jalaliDate: newDebtorRecord.jalaliDate,
          jalaliTime: newDebtorRecord.jalaliTime,
          status: newDebtorRecord.status,
          note: newDebtorRecord.note,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(
        doc(db, 'workspaces', activeWorkspaceId, 'stations', String(stationNum)),
        buildFirestoreStationPayload(activeWorkspaceId, idleStation),
      );
      void batch.commit().catch((err) => {
        if (isTransientNetworkError(err)) return;
        try {
          handleFirestoreError(
            err,
            OperationType.WRITE,
            `workspaces/${activeWorkspaceId}/split-checkout`,
          );
        } catch {
          // Already logged by handleFirestoreError
        }
      });
    }

    if (newDebtorRecord) {
      void upsertSharedDebtor(newDebtorRecord);
      void emitSharedAiEvent('debtor.created', {
        debtorId: newDebtorRecord.id,
        name: `${newDebtorRecord.firstName} ${newDebtorRecord.lastName}`.trim(),
        amount: newDebtorRecord.amount,
        summary: `ثبت بدهکار از پرداخت ترکیبی: ${newDebtorRecord.firstName} ${newDebtorRecord.lastName} (${formatToman(newDebtorRecord.amount)} تومان)`.trim(),
      });
    }

    setCheckoutReq(null);

    const paidTotal = legs.reduce((sum, l) => sum + l.amount, 0);
    let resolvedCustomerId: string | null = null;
    try {
      resolvedCustomerId = await accrueCustomerLoyalty({
        customerId: params.customerId,
        customerName: params.station.customerName,
        customerPhone: params.customerPhone || params.phone,
        saveNewCustomer: params.saveNewCustomer,
        elapsedSeconds: safeDuration,
        spentAmount: paidTotal,
        redeemedFreeHour: params.redeemedFreeHour,
      });
    } catch (err) {
      console.warn('Loyalty accrual failed after split checkout:', err);
    }

    if (debtAmt > 0 && params.addToCreditAccount !== false) {
      try {
        const fullName = `${params.firstName.trim()} ${params.lastName.trim()}`.trim();
        await applyCustomerCreditMovement({
          customerId: resolvedCustomerId,
          allowAutoCreate: true,
          fallbackName: fullName || params.station.customerName,
          fallbackPhone: params.phone,
          type: 'charge',
          amount: debtAmt,
          paymentMethod: 'none',
          callerPhone: '',
          note: baseNote ? `باقیمانده ترکیبی | ${baseNote}` : 'باقیمانده پرداخت ترکیبی',
          stationNumber: stationNum,
          requestToken: `split_${stationNum}_${nowEpoch}`,
        });
      } catch (err) {
        console.warn('Credit movement failed after split checkout:', err);
      }
    }

    if (newDebtorRecord) {
      void dispatchDebtorSyncEvent(settingsRef.current, 'debtor.created', {
        debtor: newDebtorRecord,
        meta: { note: comboLabel },
      });
    }

    if (settingsRef.current.soundEnabled) playActionChime('checkout');
    const summaryParts = [
      ...legs.map((l) => `${getPaymentMethodLabel(l.method)}: ${formatToman(l.amount)}`),
      debtAmt > 0 ? `بدهکار: ${formatToman(debtAmt)}` : '',
    ].filter(Boolean);
    void recordActivityAlert({
      stationNumber: stationNum,
      category: 'transaction',
      actionTitle: 'تسویه پرداخت ترکیبی',
      details: `دستگاه ${stationNum} (${summaryParts.join(' | ')})`.slice(
        0,
        SCHEMA_LIMITS.ALERT_DETAILS_MAX,
      ),
    });
    } finally {
      checkoutInFlightRef.current.delete(stationNum);
    }
  };

  const handleAddDebtor = async (
    params: {
      firstName: string;
      lastName: string;
      phone: string;
      amount: number;
      stationNumber: 0 | 1 | 2 | 3 | 4;
      durationSeconds?: number;
      jalaliDate?: string;
      jalaliTime?: string;
      note: string;
    },
    silentAlert = false,
  ) => {
    const stamp = getJalaliStamp(new Date());
    const finalDate =
      (params.jalaliDate ? normalizeJalaliDateInput(params.jalaliDate) : null) ||
      stamp.jalaliDate;
    const finalTime =
      (params.jalaliTime ? normalizeJalaliTimeInput(params.jalaliTime) : null) ||
      stamp.jalaliTime;
    const debtorId = `deb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const safeDuration = Math.max(0, Math.min(86400 * 7, Math.round(params.durationSeconds || 0)));

    const safeAmount = Math.max(
      0,
      Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(params.amount) || 0)),
    );
    const safeFirst = String(params.firstName || '').trim().slice(0, SCHEMA_LIMITS.FIRST_NAME_MAX) || 'مشتری';
    const safeLast = String(params.lastName || '').trim().slice(0, SCHEMA_LIMITS.LAST_NAME_MAX);
    const safePhone = toEnglishDigits(params.phone || '').trim().slice(0, SCHEMA_LIMITS.PHONE_MAX);
    const safeNote = String(params.note || '').slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX);

    const nextRecord: DebtorRecord = {
      id: debtorId,
      firstName: safeFirst,
      lastName: safeLast,
      phone: safePhone,
      amount: safeAmount,
      originalAmount: safeAmount,
      stationNumber: params.stationNumber,
      durationSeconds: safeDuration || undefined,
      jalaliDate: finalDate,
      jalaliTime: finalTime,
      status: 'unpaid',
      note: safeNote,
    };
    lastDebtorsWriteAtRef.current = Date.now();
    const nextDebtors = [nextRecord, ...debtorsRef.current];
    debtorsRef.current = nextDebtors;
    setDebtors(nextDebtors);
    persistDualJson(LOCAL_KEYS.DEBTORS, nextDebtors);

    if (activeWorkspaceId) {
      const path = `workspaces/${activeWorkspaceId}/debtors/${debtorId}`;
      void setDoc(doc(db, 'workspaces', activeWorkspaceId, 'debtors', debtorId), {
        ownerId: activeWorkspaceId,
        firstName: safeFirst,
        lastName: safeLast,
        phone: safePhone,
        amount: safeAmount,
        originalAmount: safeAmount,
        stationNumber: params.stationNumber,
        ...(safeDuration > 0 ? { durationSeconds: safeDuration } : {}),
        jalaliDate: finalDate,
        jalaliTime: finalTime,
        status: 'unpaid',
        note: safeNote,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        if (isTransientNetworkError(err)) return;
        try {
          handleFirestoreError(err, OperationType.CREATE, path);
        } catch {
          // Already logged by handleFirestoreError
        }
      });
    }

    void upsertSharedDebtor(nextRecord);
    void emitSharedAiEvent('debtor.created', {
      debtorId: nextRecord.id,
      name: `${safeFirst} ${safeLast}`.trim(),
      amount: safeAmount,
      summary: `ثبت بدهکار: ${safeFirst} ${safeLast} (${formatToman(safeAmount)} تومان)`.trim(),
    });

    void dispatchDebtorSyncEvent(settingsRef.current, 'debtor.created', {
      debtor: nextRecord,
    });

    if (!silentAlert) {
      void recordActivityAlert({
        stationNumber: params.stationNumber,
        category: 'debtor',
        actionTitle: `ثبت بدهکار (${safeFirst} ${safeLast})`.trim().slice(0, SCHEMA_LIMITS.ALERT_TITLE_MAX),
        details: `مبلغ ${formatToman(safeAmount)} تومان در تاریخ ${finalDate} در دفتر بدهکاران ثبت شد`.slice(
          0,
          SCHEMA_LIMITS.ALERT_DETAILS_MAX,
        ),
      });
    }
  };

  const handleEditDebtor = async (
    debtorId: string,
    updates: {
      firstName: string;
      lastName: string;
      phone: string;
      amount: number;
      originalAmount: number;
      stationNumber: 0 | 1 | 2 | 3 | 4;
      durationSeconds: number;
      jalaliDate?: string;
      jalaliTime?: string;
      note: string;
    },
  ) => {
    const existing = debtorsRef.current.find((d) => d.id === debtorId);
    if (!existing) return;
    const isPaid = existing.status === 'paid';
    const cleanFirst =
      updates.firstName.trim().slice(0, SCHEMA_LIMITS.FIRST_NAME_MAX) || existing.firstName || 'مشتری';
    const cleanLast = updates.lastName.trim().slice(0, SCHEMA_LIMITS.LAST_NAME_MAX);
    const cleanPhone = toEnglishDigits(updates.phone).trim().slice(0, SCHEMA_LIMITS.PHONE_MAX);
    const cleanAmt = isPaid
      ? 0
      : Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(updates.amount)));
    const cleanOrig = Math.max(
      cleanAmt,
      Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(updates.originalAmount)),
    );
    const cleanDur = Math.max(0, Math.min(86400 * 7, Math.round(updates.durationSeconds || 0)));
    const cleanNote = updates.note.trim().slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX);
    const cleanDate =
      (updates.jalaliDate ? normalizeJalaliDateInput(updates.jalaliDate) : null) ||
      existing.jalaliDate ||
      getJalaliStamp(new Date()).jalaliDate;
    const cleanTime =
      (updates.jalaliTime ? normalizeJalaliTimeInput(updates.jalaliTime) : null) ||
      existing.jalaliTime ||
      getJalaliStamp(new Date()).jalaliTime;

    lastDebtorsWriteAtRef.current = Date.now();
    const nextDebtors = debtorsRef.current.map((d) =>
      d.id === debtorId
        ? {
            ...d,
            firstName: cleanFirst,
            lastName: cleanLast,
            phone: cleanPhone,
            amount: cleanAmt,
            originalAmount: cleanOrig,
            stationNumber: updates.stationNumber,
            durationSeconds: cleanDur,
            jalaliDate: cleanDate,
            jalaliTime: cleanTime,
            note: cleanNote,
          }
        : d,
    );
    debtorsRef.current = nextDebtors;
    setDebtors(nextDebtors);
    persistDualJson(LOCAL_KEYS.DEBTORS, nextDebtors);

    if (activeWorkspaceId) {
      const path = `workspaces/${activeWorkspaceId}/debtors/${debtorId}`;
      void updateDoc(doc(db, 'workspaces', activeWorkspaceId, 'debtors', debtorId), {
        firstName: cleanFirst,
        lastName: cleanLast,
        phone: cleanPhone,
        amount: cleanAmt,
        originalAmount: cleanOrig,
        stationNumber: updates.stationNumber,
        durationSeconds: cleanDur,
        jalaliDate: cleanDate,
        jalaliTime: cleanTime,
        note: cleanNote,
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        if (isTransientNetworkError(err)) return;
        try {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } catch {
          // Already logged by handleFirestoreError
        }
      });
    }

    const updatedDebtor = nextDebtors.find((d) => d.id === debtorId);
    if (updatedDebtor) {
      void upsertSharedDebtor(updatedDebtor);
      void emitSharedAiEvent('debtor.updated', {
        debtorId: updatedDebtor.id,
        name: `${updatedDebtor.firstName} ${updatedDebtor.lastName}`.trim(),
        amount: updatedDebtor.amount,
        summary: `ویرایش بدهکار: ${updatedDebtor.firstName} ${updatedDebtor.lastName} (${formatToman(updatedDebtor.amount)} تومان)`.trim(),
      });
      void dispatchDebtorSyncEvent(settingsRef.current, 'debtor.updated', {
        debtor: updatedDebtor,
      });
    }

    void recordActivityAlert({
      stationNumber: updates.stationNumber,
      category: 'debtor',
      actionTitle: `ویرایش پرونده بدهکار (${cleanFirst} ${cleanLast})`.trim().slice(0, SCHEMA_LIMITS.ALERT_TITLE_MAX),
      details: `مبلغ به ${formatToman(isPaid ? cleanOrig : cleanAmt)} تومان (${cleanDate}) به‌روزرسانی شد`.slice(
        0,
        SCHEMA_LIMITS.ALERT_DETAILS_MAX,
      ),
    });
  };

  const handleConfirmDebtorFromStation = async (
    params: {
      station: StationState;
      firstName: string;
      lastName: string;
      phone: string;
      amount: number;
      elapsedSeconds?: number;
      note: string;
    } & CheckoutLoyaltyPayload,
  ) => {
    const stationNum = params.station.stationNumber;
    if (checkoutInFlightRef.current.has(stationNum)) return;
    checkoutInFlightRef.current.add(stationNum);
    try {
      const elapsedSecs = Math.max(
        0,
        Math.min(864000, Math.floor(Number(params.elapsedSeconds ?? checkoutReq?.elapsedSeconds ?? 0) || 0)),
      );
      const safeAmount = Math.max(
        0,
        Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(params.amount) || 0)),
      );
      stopStationAlarm(`p1:${stationNum}`);
      stopStationAlarm(`p2:${stationNum}`);
      cancelPendingVoiceRepeats();
      await handleAddDebtor(
        {
          firstName: params.firstName,
          lastName: params.lastName,
          phone: params.phone,
          amount: safeAmount,
          stationNumber: stationNum,
          durationSeconds: elapsedSecs,
          note: params.note,
        },
        true,
      );
      await resetStationToIdle(stationNum);
      setCheckoutReq(null);

      let resolvedCustomerId: string | null = null;
      try {
        resolvedCustomerId = await accrueCustomerLoyalty({
          customerId: params.customerId,
          customerName: params.station.customerName,
          customerPhone: params.customerPhone || params.phone,
          saveNewCustomer: params.saveNewCustomer,
          elapsedSeconds: elapsedSecs,
          spentAmount: 0,
          redeemedFreeHour: params.redeemedFreeHour,
        });
      } catch (err) {
        console.warn('Loyalty accrual failed after debtor checkout:', err);
      }
      if (safeAmount > 0 && params.addToCreditAccount !== false) {
        try {
          const fullName = `${params.firstName.trim()} ${params.lastName.trim()}`.trim();
          await applyCustomerCreditMovement({
            customerId: resolvedCustomerId,
            allowAutoCreate: true,
            fallbackName: fullName || params.station.customerName,
            fallbackPhone: params.phone,
            type: 'charge',
            amount: safeAmount,
            paymentMethod: 'none',
            callerPhone: '',
            note: params.note || `بازی دستگاه ${stationNum}`,
            stationNumber: stationNum,
            requestToken: `debt_${stationNum}_${Date.now()}`,
          });
        } catch (err) {
          console.warn('Credit movement failed after debtor checkout:', err);
        }
      }
      void recordActivityAlert({
        stationNumber: stationNum,
        category: 'debtor',
        actionTitle: `انتقال بدهی (${params.firstName} ${params.lastName})`,
        details: `حساب دستگاه ${stationNum} به مبلغ ${formatToman(safeAmount)} تومان به بدهکاران منتقل شد`,
      });
    } finally {
      checkoutInFlightRef.current.delete(stationNum);
    }
  };

  const handleSettleDebtor = async (
    debtor: DebtorRecord,
    paidAmount: number,
    method: PaymentMethod,
    posRef = '',
    cardId = '',
  ) => {
    const remaining = Math.max(0, debtor.amount - paidAmount);
    const nextStatus: 'paid' | 'partial' = remaining === 0 ? 'paid' : 'partial';
    const now = new Date();
    const stamp = getJalaliStamp(now);
    const cleanedRef =
      method === 'pos' || method === 'card_to_card'
        ? toEnglishDigits(posRef).trim().slice(0, SCHEMA_LIMITS.POS_REF_MAX)
        : '';
    const matchedCard =
      method === 'card_to_card' && cardId
        ? (settingsRef.current.bankCards || []).find((c) => c.id === cardId)
        : undefined;
    const settledCardId = matchedCard?.id || '';
    const settledCardLabel = matchedCard ? getCardShortLabel(matchedCard) : '';

    lastDebtorsWriteAtRef.current = Date.now();
    const nextDebtors = debtorsRef.current.map((d) =>
      d.id === debtor.id
        ? {
            ...d,
            amount: remaining,
            status: nextStatus,
            settledMethod: method,
            settledCardId: settledCardId || undefined,
            settledRef: cleanedRef || undefined,
          }
        : d,
    );
    debtorsRef.current = nextDebtors;
    setDebtors(nextDebtors);
    persistDualJson(LOCAL_KEYS.DEBTORS, nextDebtors);

    if (activeWorkspaceId) {
      const path = `workspaces/${activeWorkspaceId}/debtors/${debtor.id}`;
      void updateDoc(doc(db, 'workspaces', activeWorkspaceId, 'debtors', debtor.id), {
        amount: remaining,
        status: nextStatus,
        note: debtor.note,
        settledMethod: method,
        settledCardId,
        settledRef: cleanedRef,
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        if (isTransientNetworkError(err)) return;
        try {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } catch {
          // Already logged by handleFirestoreError
        }
      });
    }

    await createTransaction({
      stationNumber: debtor.stationNumber,
      type: 'debt_payment',
      controllers: 2,
      mode: 'debt',
      startTimeMs: now.getTime(),
      endTimeMs: now.getTime(),
      durationSeconds: 0,
      amount: paidAmount,
      paymentMethod: method,
      posRef: cleanedRef,
      jalaliDate: stamp.jalaliDate,
      jalaliMonth: stamp.jalaliMonth,
      jalaliTime: stamp.jalaliTime,
      note: `تسویه بدهی ${debtor.firstName} ${debtor.lastName}`.trim(),
      ...(settledCardId
        ? { cardId: settledCardId, cardLabel: settledCardLabel }
        : {}),
    });

    const settledDebtor = nextDebtors.find((d) => d.id === debtor.id);
    if (settledDebtor) {
      void upsertSharedDebtor(settledDebtor);
      void emitSharedAiEvent('debtor.settled', {
        debtorId: settledDebtor.id,
        name: `${settledDebtor.firstName} ${settledDebtor.lastName}`.trim(),
        paidAmount,
        remainingAmount: settledDebtor.amount,
        paymentMethod: method,
        summary: `تسویه بدهی ${settledDebtor.firstName} ${settledDebtor.lastName} (${formatToman(paidAmount)} تومان)`.trim(),
      });
      void dispatchDebtorSyncEvent(settingsRef.current, 'debtor.settled', {
        debtor: settledDebtor,
        meta: { paidAmount, paymentMethod: method },
      });
    }

    void recordActivityAlert({
      stationNumber: debtor.stationNumber,
      category: 'debtor',
      actionTitle: `تسویه بدهی (${debtor.firstName} ${debtor.lastName})`,
      details: `مبلغ ${formatToman(paidAmount)} تومان (${getPaymentMethodLabel(method)}) ثبت شد`,
    });
  };

  const handleDeleteDebtor = async (debtorId: string) => {
    lastDebtorsWriteAtRef.current = Date.now();
    const target = debtorsRef.current.find((d) => d.id === debtorId);
    const nextDebtors = debtorsRef.current.filter((d) => d.id !== debtorId);
    debtorsRef.current = nextDebtors;
    setDebtors(nextDebtors);
    persistDualJson(LOCAL_KEYS.DEBTORS, nextDebtors);
    if (activeWorkspaceId) {
      const path = `workspaces/${activeWorkspaceId}/debtors/${debtorId}`;
      void deleteDoc(doc(db, 'workspaces', activeWorkspaceId, 'debtors', debtorId)).catch(
        (err) => {
          if (isTransientNetworkError(err)) return;
          try {
            handleFirestoreError(err, OperationType.DELETE, path);
          } catch {
            // Already logged by handleFirestoreError
          }
        },
      );
    }
    void deleteSharedDebtor(debtorId);
    if (target) {
      void emitSharedAiEvent('debtor.deleted', {
        debtorId,
        name: `${target.firstName} ${target.lastName}`.trim(),
        amount: target.amount,
        summary: `حذف پرونده بدهکار: ${target.firstName} ${target.lastName}`.trim(),
      });
      void dispatchDebtorSyncEvent(settingsRef.current, 'debtor.deleted', {
        debtor: target,
      });
    }
    void recordActivityAlert({
      stationNumber: target?.stationNumber ?? 0,
      category: 'debtor',
      actionTitle: 'حذف پرونده بدهکار',
      details: target
        ? `پرونده بدهی «${target.firstName} ${target.lastName}» (${formatToman(target.amount)} تومان) حذف شد`
        : 'یک پرونده بدهی حذف شد',
    });
  };

  const handleImportDebtors = async (imported: DebtorRecord[]) => {
    if (!imported.length) return;
    const byId = new Map<string, DebtorRecord>();
    for (const d of debtorsRef.current) byId.set(d.id, d);
    for (const d of imported) byId.set(d.id, d);
    const merged = Array.from(byId.values());
    lastDebtorsWriteAtRef.current = Date.now();
    debtorsRef.current = merged;
    setDebtors(merged);
    persistDualJson(LOCAL_KEYS.DEBTORS, merged);

    if (activeWorkspaceId) {
      const batch = writeBatch(db);
      for (const d of imported.slice(0, 200)) {
        batch.set(doc(db, 'workspaces', activeWorkspaceId, 'debtors', d.id), {
          ownerId: activeWorkspaceId,
          firstName: d.firstName.slice(0, SCHEMA_LIMITS.FIRST_NAME_MAX),
          lastName: d.lastName.slice(0, SCHEMA_LIMITS.LAST_NAME_MAX),
          phone: d.phone.slice(0, SCHEMA_LIMITS.PHONE_MAX),
          amount: d.amount,
          originalAmount: d.originalAmount,
          stationNumber: d.stationNumber,
          ...(d.durationSeconds ? { durationSeconds: d.durationSeconds } : {}),
          jalaliDate: d.jalaliDate,
          jalaliTime: d.jalaliTime,
          status: d.status,
          note: d.note.slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      void batch.commit().catch((err) => {
        if (isTransientNetworkError(err)) return;
        try {
          handleFirestoreError(
            err,
            OperationType.WRITE,
            `workspaces/${activeWorkspaceId}/debtors`,
          );
        } catch {
          // logged
        }
      });
    }
    for (const d of imported.slice(0, 200)) {
      void upsertSharedDebtor(d);
    }
  };

  const handleSaveDailyRevenueOverride = async (
    dateKey: string,
    entry: DailyRevenueOverrideEntry,
  ) => {
    const cleanDateKey = dateKey.replace(/[^0-9/]/g, '').slice(0, 20);
    const firestoreId = cleanDateKey.replace(/\//g, '-');
    const nextMap = sanitizeDailyRevenueOverrides({
      ...dailyRevenueOverridesRef.current,
      [cleanDateKey]: entry,
    });
    dailyRevenueOverridesRef.current = nextMap;
    setDailyRevenueOverrides(nextMap);
    safeSetLocalStorage(
      LOCAL_KEYS.DAILY_REVENUE_OVERRIDES,
      JSON.stringify(nextMap),
    );

    if (activeWorkspaceId && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(firestoreId)) {
      const path = `workspaces/${activeWorkspaceId}/dailyRevenue/${firestoreId}`;
      const jsonStr = JSON.stringify(nextMap[cleanDateKey] || entry).slice(0, 15500);
      scheduleDebouncedWrite(
        `dailyRevenue:${firestoreId}`,
        async () => {
          try {
            await setDoc(
              doc(db, 'workspaces', activeWorkspaceId, 'dailyRevenue', firestoreId),
              {
                ownerId: activeWorkspaceId,
                jalaliDate: cleanDateKey,
                dataJson: jsonStr,
                updatedAt: serverTimestamp(),
              },
            );
          } catch (err) {
            if (isTransientNetworkError(err)) return;
            try {
              handleFirestoreError(err, OperationType.WRITE, path);
            } catch {
              // logged
            }
          }
        },
        DEFAULT_CLOUD_DEBOUNCE_MS,
      );
    }
  };

  const handleUpdateTransaction = async (
    txId: string,
    updates: {
      amount: number;
      posRef: string;
      cardId: string;
      cardLabel: string;
      note: string;
    },
  ) => {
    const target = transactions.find((t) => t.id === txId);
    const cleanAmt = Math.max(
      0,
      Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(updates.amount || 0)),
    );
    const cleanRef = toEnglishDigits(updates.posRef || '')
      .trim()
      .slice(0, SCHEMA_LIMITS.POS_REF_MAX);
    const cleanCardId = String(updates.cardId || '').slice(0, 64);
    const cleanCardLabel = String(updates.cardLabel || '').slice(0, 60);
    const cleanNote = String(updates.note || '')
      .trim()
      .slice(0, SCHEMA_LIMITS.TX_NOTE_MAX);

    const nextTransactions = transactionsRef.current.map((t) =>
      t.id === txId
        ? {
            ...t,
            amount: cleanAmt,
            posRef: cleanRef,
            cardId: cleanCardId,
            cardLabel: cleanCardLabel,
            note: cleanNote,
          }
        : t,
    );
    transactionsRef.current = nextTransactions;
    setTransactions(nextTransactions);
    persistDualJson(LOCAL_KEYS.TRANSACTIONS, nextTransactions);

    if (activeWorkspaceId) {
      const path = `workspaces/${activeWorkspaceId}/transactions/${txId}`;
      void updateDoc(doc(db, 'workspaces', activeWorkspaceId, 'transactions', txId), {
        amount: cleanAmt,
        posRef: cleanRef,
        cardId: cleanCardId,
        cardLabel: cleanCardLabel,
        note: cleanNote,
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        try {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } catch {
          // Already logged by handleFirestoreError
        }
      });
    }

    void recordActivityAlert({
      stationNumber: target?.stationNumber ?? 0,
      category: 'transaction',
      actionTitle: 'ویرایش دستی تراکنش پوز/کارت',
      details: target
        ? `مبلغ از ${formatToman(target.amount)} به ${formatToman(cleanAmt)} تومان ویرایش شد`
        : `مبلغ به ${formatToman(cleanAmt)} تومان ویرایش شد`,
    });
  };

  const handleDeleteTransaction = async (txId: string) => {
    const target = transactionsRef.current.find((t) => t.id === txId);
    const nextTransactions = transactionsRef.current.filter((t) => t.id !== txId);
    transactionsRef.current = nextTransactions;
    setTransactions(nextTransactions);
    persistDualJson(LOCAL_KEYS.TRANSACTIONS, nextTransactions);
    if (activeWorkspaceId) {
      const path = `workspaces/${activeWorkspaceId}/transactions/${txId}`;
      void deleteDoc(doc(db, 'workspaces', activeWorkspaceId, 'transactions', txId)).catch(
        (err) => {
          try {
            handleFirestoreError(err, OperationType.DELETE, path);
          } catch {
            // Already logged by handleFirestoreError
          }
        },
      );
    }
    void recordActivityAlert({
      stationNumber: target?.stationNumber ?? 0,
      category: 'transaction',
      actionTitle: 'حذف تراکنش مالی',
      details: target
        ? `تراکنش ${formatToman(target.amount)} تومانی (${target.jalaliDate} ${target.jalaliTime}) حذف شد`
        : 'یک رکورد تراکنش از گزارش حذف شد',
    });
  };

  const handleSaveSettings = async (next: ShopSettings, immediate = false) => {
    const prev = settingsRef.current;
    const normalizedColors = sanitizeStationColors(
      next.stationColors,
      prev.stationColors,
    );
    const normalizedNext: ShopSettings = {
      ...next,
      stationColors: normalizedColors,
    };
    const nowTs = Date.now();
    const changedColorKeys = (['1', '2', '3', '4'] as const).filter(
      (k) =>
        (prev.stationColors?.[k] || DEFAULT_STATION_COLORS[k]).toLowerCase() !==
        normalizedColors[k].toLowerCase(),
    );
    lastSettingsWriteAtRef.current = nowTs;
    for (const k of changedColorKeys) {
      lastStationColorWriteAtRef.current[k] = nowTs;
    }

    // Optimistic LocalStorage-first save (instant on UI and survives reload immediately)
    settingsRef.current = normalizedNext;
    setSettings(normalizedNext);
    persistDualJson(LOCAL_KEYS.SETTINGS, normalizedNext);
    if (changedColorKeys.length > 0) {
      persistStationColorsLocal(normalizedColors);
    }

    const shouldFlushImmediately = immediate || changedColorKeys.length > 0;
    if (activeWorkspaceId) {
      const path = `workspaces/${activeWorkspaceId}/config/settings`;
      const writeSettings = async () => {
        inFlightSettingsWriteCountRef.current += 1;
        lastSettingsWriteAtRef.current = Date.now();
        try {
          await setDoc(
            doc(db, 'workspaces', activeWorkspaceId, 'config', 'settings'),
            buildFirestoreSettingsPayload(activeWorkspaceId, settingsRef.current),
          );
          lastSettingsWriteAtRef.current = Date.now();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, path);
        } finally {
          inFlightSettingsWriteCountRef.current = Math.max(
            0,
            inFlightSettingsWriteCountRef.current - 1,
          );
        }
      };
      if (shouldFlushImmediately) {
        cancelDebouncedWrite('settings');
        void writeSettings().catch(() => {
          // Already logged by handleFirestoreError
        });
      } else {
        scheduleDebouncedWrite('settings', writeSettings, DEFAULT_CLOUD_DEBOUNCE_MS);
      }
    }

    const changedParts: string[] = [];
    if (
      prev.rate2Controllers !== next.rate2Controllers ||
      prev.rate3Controllers !== next.rate3Controllers ||
      prev.rate4Controllers !== next.rate4Controllers
    ) {
      changedParts.push('نرخ ساعتی دسته‌ها');
    }
    if (
      prev.overtimeRatePerHour !== next.overtimeRatePerHour ||
      prev.extraRoundPrice !== next.extraRoundPrice ||
      prev.coPlayerRatePerHour !== next.coPlayerRatePerHour
    ) {
      changedParts.push('نرخ وقت اضافه و هم‌بازی');
    }
    if (prev.dailyCostPerConsole !== next.dailyCostPerConsole) {
      changedParts.push('هزینه روزانه');
    }
    if (prev.roundingStep !== next.roundingStep) {
      changedParts.push('گام گرد کردن مبلغ');
    }
    if (prev.soundEnabled !== next.soundEnabled) {
      changedParts.push(next.soundEnabled ? 'روشن کردن زنگ‌ها' : 'بی‌صدا کردن زنگ‌ها');
    }
    if (next.voiceAlertsEnabled === false) {
      cancelPendingVoiceRepeats();
    }
    if (Boolean(prev.voiceAlertsEnabled ?? true) !== Boolean(next.voiceAlertsEnabled ?? true)) {
      changedParts.push(
        next.voiceAlertsEnabled === false
          ? 'خاموش کردن اعلام صوتی فارسی'
          : 'روشن کردن اعلام صوتی فارسی',
      );
    }
    if (prev.posMode !== next.posMode || prev.posEndpoint !== next.posEndpoint) {
      changedParts.push('تنظیمات کارت‌خوان پوز');
    }
    if (prev.coOwnerEmail !== next.coOwnerEmail) {
      changedParts.push('ایمیل همگام‌سازی');
    }
    if (prev.tamperAlertsEnabled !== next.tamperAlertsEnabled) {
      changedParts.push(
        next.tamperAlertsEnabled
          ? 'فعال‌سازی هشدار زنده گوشی'
          : 'خاموش کردن هشدار زنده گوشی',
      );
    }

    if (changedParts.length > 0) {
      void recordActivityAlert({
        stationNumber: 0,
        category: 'settings',
        actionTitle: 'تغییر تنظیمات نرم‌افزار',
        details: `بخش‌های تغییر یافته: ${changedParts.join('، ')}`,
      });
    }
  };

  const handlePreviewSettings = (next: ShopSettings) => {
    setSettings(next);
    persistDualJson(LOCAL_KEYS.SETTINGS, next);
  };

  const handleQuickBgColorChange = (rawColor: string, immediate = false) => {
    const next: ShopSettings = {
      ...settingsRef.current,
      backgroundId: 'solid-color',
      bgColor: sanitizeColorHex(rawColor, DEFAULT_SHOP_SETTINGS.bgColor || '#080d14'),
    };
    if (quickBgSaveTimerRef.current !== null) {
      window.clearTimeout(quickBgSaveTimerRef.current);
      quickBgSaveTimerRef.current = null;
    }
    void handleSaveSettings(next, immediate);
  };

  const handleChangeStationColor = (
    stationNumber: 1 | 2 | 3 | 4,
    rawColor: string,
    immediate = true,
  ) => {
    const key = String(stationNumber) as '1' | '2' | '3' | '4';
    const current = settingsRef.current;
    const prevColors = sanitizeStationColors(current.stationColors);
    const clean = sanitizeColorHex(rawColor, prevColors[key] || DEFAULT_STATION_COLORS[key]);
    const colorChanged = prevColors[key].toLowerCase() !== clean.toLowerCase();

    if (!colorChanged && !immediate) return;

    const nextColors: StationColorMap = {
      ...prevColors,
      [key]: clean,
    };
    const next: ShopSettings = {
      ...current,
      stationColors: nextColors,
    };
    const nowTs = Date.now();
    lastSettingsWriteAtRef.current = nowTs;
    lastStationColorWriteAtRef.current[key] = nowTs;

    // Immediately update ref, React state, LocalStorage, and IndexedDB
    settingsRef.current = next;
    setSettings(next);
    persistDualJson(LOCAL_KEYS.SETTINGS, next);
    persistStationColorsLocal(nextColors);

    if (!activeWorkspaceId) return;

    const docRef = doc(db, 'workspaces', activeWorkspaceId, 'config', 'settings');
    const path = `workspaces/${activeWorkspaceId}/config/settings`;
    const writeStationColors = async () => {
      inFlightSettingsWriteCountRef.current += 1;
      lastSettingsWriteAtRef.current = Date.now();
      const latestColors = sanitizeStationColors(settingsRef.current.stationColors);
      try {
        try {
          await updateDoc(docRef, {
            stationColors: latestColors,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Document may not exist yet or may lack legacy required fields; write full validated doc
          await setDoc(
            docRef,
            buildFirestoreSettingsPayload(activeWorkspaceId, settingsRef.current),
          );
        }
        lastSettingsWriteAtRef.current = Date.now();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      } finally {
        inFlightSettingsWriteCountRef.current = Math.max(
          0,
          inFlightSettingsWriteCountRef.current - 1,
        );
      }
    };

    if (immediate) {
      cancelDebouncedWrite('settings');
      void writeStationColors().catch(() => {
        // Already logged by handleFirestoreError
      });
    } else {
      scheduleDebouncedWrite('settings', writeStationColors, 250);
    }
  };

  const handleUploadCustomBgImage = (dataUrl: string) => {
    persistDualString(LOCAL_KEYS.CUSTOM_BG_IMAGE, dataUrl);
    setCustomBgImage(dataUrl);
  };

  const handleRemoveCustomBgImage = () => {
    persistDualString(LOCAL_KEYS.CUSTOM_BG_IMAGE, '');
    setCustomBgImage('');
  };

  const handleAddWaitlist = async (params: {
    customerName: string;
    phone: string;
    controllers: ControllerCount;
    preferredMinutes: number;
    note: string;
  }) => {
    const nowEpoch = Date.now();
    const stamp = getJalaliStamp(new Date(nowEpoch));
    const entryId = `wl_${nowEpoch}_${Math.random().toString(36).slice(2, 7)}`;
    const entry: WaitlistEntry = {
      id: entryId,
      customerName: params.customerName.trim().slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
      phone: toEnglishDigits(params.phone).trim().slice(0, SCHEMA_LIMITS.PHONE_MAX),
      controllers: params.controllers,
      preferredMinutes: Math.max(
        0,
        Math.min(SCHEMA_LIMITS.MAX_DURATION_MIN, Math.round(params.preferredMinutes)),
      ),
      note: params.note.trim().slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
      jalaliDate: stamp.jalaliDate,
      jalaliTime: stamp.jalaliTime,
      createdAtMs: nowEpoch,
    };
    const nextWaitlist = [...waitlistRef.current, entry];
    waitlistRef.current = nextWaitlist;
    setWaitlist(nextWaitlist);
    persistDualJson(LOCAL_KEYS.WAITLIST, nextWaitlist.slice(0, 100));
    if (activeWorkspaceId) {
      const path = `workspaces/${activeWorkspaceId}/waitlist/${entryId}`;
      void setDoc(doc(db, 'workspaces', activeWorkspaceId, 'waitlist', entryId), {
        ownerId: activeWorkspaceId,
        customerName: entry.customerName,
        phone: entry.phone,
        controllers: entry.controllers,
        preferredMinutes: entry.preferredMinutes,
        note: entry.note,
        jalaliDate: entry.jalaliDate,
        jalaliTime: entry.jalaliTime,
        createdAtMs: entry.createdAtMs,
        createdAt: serverTimestamp(),
      }).catch((err) => {
        try {
          handleFirestoreError(err, OperationType.CREATE, path);
        } catch {
          // Already logged by handleFirestoreError
        }
      });
    }
    void recordActivityAlert({
      stationNumber: 0,
      category: 'waitlist',
      actionTitle: 'ثبت در صف انتظار',
      details: `«${entry.customerName}» (${entry.controllers} دسته) به صف انتظار اضافه شد`,
    });
  };

  const handleDeleteWaitlist = async (entryId: string) => {
    const nextWaitlist = waitlistRef.current.filter((e) => e.id !== entryId);
    waitlistRef.current = nextWaitlist;
    setWaitlist(nextWaitlist);
    persistDualJson(LOCAL_KEYS.WAITLIST, nextWaitlist.slice(0, 100));
    if (!activeWorkspaceId) return;
    const path = `workspaces/${activeWorkspaceId}/waitlist/${entryId}`;
    void deleteDoc(doc(db, 'workspaces', activeWorkspaceId, 'waitlist', entryId)).catch(
      (err) => {
        try {
          handleFirestoreError(err, OperationType.DELETE, path);
        } catch {
          // Already logged by handleFirestoreError
        }
      },
    );
  };

  const handleSeatWaitlist = async (
    entry: WaitlistEntry,
    stationNumber: 1 | 2 | 3 | 4,
  ) => {
    const mode: SessionMode = entry.preferredMinutes > 0 ? 'timed' : 'open';
    await handleStartStation(
      stationNumber,
      mode,
      entry.controllers,
      entry.preferredMinutes > 0 ? entry.preferredMinutes : 0,
      entry.customerName,
    );
    await handleDeleteWaitlist(entry.id);
    setShowToolsModal(false);
  };

  const handleAddCustomer = async (params: {
    name: string;
    phone: string;
    defaultDiscountPercent: number;
    note: string;
  }) => {
    const nowEpoch = Date.now();
    const customerId = `cust_${nowEpoch}_${Math.random().toString(36).slice(2, 7)}`;
    const record: CustomerRecord = {
      id: customerId,
      name: params.name.trim().slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
      phone: toEnglishDigits(params.phone).trim().slice(0, SCHEMA_LIMITS.PHONE_MAX),
      parentPhone: '',
      accountBalance: 0,
      visitsCount: 0,
      totalPlayedMinutes: 0,
      loyaltyMinutes: 0,
      totalSpent: 0,
      freeHoursRedeemed: 0,
      defaultDiscountPercent: Math.max(
        0,
        Math.min(100, Math.round(params.defaultDiscountPercent || 0)),
      ),
      note: params.note.trim().slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
      lastVisitJalali: '',
      createdAtMs: nowEpoch,
    };
    const nextCustomers = [record, ...customersRef.current];
    customersRef.current = nextCustomers;
    setCustomers(nextCustomers);
    persistDualJson(LOCAL_KEYS.CUSTOMERS, nextCustomers.slice(0, 300));
    if (activeWorkspaceId) {
      const path = `workspaces/${activeWorkspaceId}/customers/${customerId}`;
      void setDoc(doc(db, 'workspaces', activeWorkspaceId, 'customers', customerId), {
        ownerId: activeWorkspaceId,
        name: record.name,
        phone: record.phone,
        parentPhone: '',
        accountBalance: 0,
        visitsCount: 0,
        totalPlayedMinutes: 0,
        loyaltyMinutes: 0,
        totalSpent: 0,
        freeHoursRedeemed: 0,
        defaultDiscountPercent: record.defaultDiscountPercent,
        note: record.note,
        lastVisitJalali: '',
        createdAtMs: record.createdAtMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        try {
          handleFirestoreError(err, OperationType.CREATE, path);
        } catch {
          // Already logged by handleFirestoreError
        }
      });
    }
    void recordActivityAlert({
      stationNumber: 0,
      category: 'customer',
      actionTitle: 'ثبت مشتری ثابت',
      details: `«${record.name}» در باشگاه مشتریان ثبت شد`,
    });
  };

  const handleUpdateCustomer = async (
    customerId: string,
    params: {
      name: string;
      phone: string;
      defaultDiscountPercent: number;
      note: string;
    },
  ) => {
    const clean = {
      name: params.name.trim().slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
      phone: toEnglishDigits(params.phone).trim().slice(0, SCHEMA_LIMITS.PHONE_MAX),
      defaultDiscountPercent: Math.max(
        0,
        Math.min(100, Math.round(params.defaultDiscountPercent || 0)),
      ),
      note: params.note.trim().slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
    };
    const nextCustomers = customersRef.current.map((c) =>
      c.id === customerId ? { ...c, ...clean } : c,
    );
    customersRef.current = nextCustomers;
    setCustomers(nextCustomers);
    persistDualJson(LOCAL_KEYS.CUSTOMERS, nextCustomers.slice(0, 300));
    if (!activeWorkspaceId) return;
    const path = `workspaces/${activeWorkspaceId}/customers/${customerId}`;
    void updateDoc(doc(db, 'workspaces', activeWorkspaceId, 'customers', customerId), {
      name: clean.name,
      phone: clean.phone,
      defaultDiscountPercent: clean.defaultDiscountPercent,
      note: clean.note,
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch {
        // Already logged by handleFirestoreError
      }
    });
  };

  const handleDeleteCustomer = async (customerId: string) => {
    const nextCustomers = customersRef.current.filter((c) => c.id !== customerId);
    customersRef.current = nextCustomers;
    setCustomers(nextCustomers);
    persistDualJson(LOCAL_KEYS.CUSTOMERS, nextCustomers.slice(0, 300));
    if (!activeWorkspaceId) return;
    const path = `workspaces/${activeWorkspaceId}/customers/${customerId}`;
    void deleteDoc(doc(db, 'workspaces', activeWorkspaceId, 'customers', customerId)).catch(
      (err) => {
        try {
          handleFirestoreError(err, OperationType.DELETE, path);
        } catch {
          // Already logged by handleFirestoreError
        }
      },
    );
  };

  const applyCustomerCreditMovement = async (params: {
    customerId?: string | null;
    allowAutoCreate?: boolean;
    fallbackName?: string;
    fallbackPhone?: string;
    parentPhone?: string;
    type: CreditEntryType;
    amount: number;
    paymentMethod: PaymentMethod | 'none';
    posRef?: string;
    callerPhone: string;
    note: string;
    stationNumber?: 0 | 1 | 2 | 3 | 4;
    recordInRevenue?: boolean;
    requestToken: string;
  }): Promise<{
    ok: boolean;
    error?: string;
    customerId?: string;
    customerName?: string;
    amount?: number;
    balanceAfter?: number;
  }> => {
    const cleanAmount = Math.max(
      0,
      Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(params.amount) || 0)),
    );
    if (cleanAmount <= 0) {
      return { ok: false, error: 'مبلغ باید بیشتر از صفر باشد.' };
    }

    const sanitizedToken = toEnglishDigits(params.requestToken || '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 48);
    const entryId = `cl_${sanitizedToken || `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`}`;

    if (
      inFlightCreditTokensRef.current.has(entryId) ||
      creditLedgerRef.current.some((e) => e.id === entryId)
    ) {
      return { ok: false, error: 'این تراکنش قبلاً تأیید و ثبت شده است.' };
    }

    inFlightCreditTokensRef.current.add(entryId);
    try {
      const cleanFallbackName = (params.fallbackName || '')
        .trim()
        .slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX);
      const cleanFallbackPhone = toEnglishDigits(params.fallbackPhone || '')
        .trim()
        .slice(0, SCHEMA_LIMITS.PHONE_MAX);
      const cleanParentPhone = toEnglishDigits(params.parentPhone || '')
        .trim()
        .slice(0, SCHEMA_LIMITS.PHONE_MAX);
      const cleanCallerPhone = toEnglishDigits(params.callerPhone || '')
        .trim()
        .slice(0, SCHEMA_LIMITS.PHONE_MAX);
      const cleanNote = (params.note || '')
        .trim()
        .slice(0, SCHEMA_LIMITS.ALERT_DETAILS_MAX);
      const stationNumber = (params.stationNumber ?? 0) as 0 | 1 | 2 | 3 | 4;

      let existing = params.customerId
        ? customersRef.current.find((c) => c.id === params.customerId)
        : undefined;
      if (!existing && cleanFallbackName) {
        const lower = cleanFallbackName.toLowerCase();
        existing = customersRef.current.find((c) => c.name.trim().toLowerCase() === lower);
      }
      if (!existing && params.allowAutoCreate && cleanFallbackPhone.length >= SCHEMA_LIMITS.PHONE_MIN) {
        existing = customersRef.current.find(
          (c) => toEnglishDigits(c.phone || '').trim() === cleanFallbackPhone,
        );
      }

      if (!existing && (!params.allowAutoCreate || !cleanFallbackName)) {
        return { ok: false, error: 'پروفایل مشتری پیدا نشد.' };
      }

      const now = new Date();
      const nowEpoch = now.getTime();
      const stamp = getJalaliStamp(now);
      const delta = params.type === 'charge' ? -cleanAmount : cleanAmount;
      const prevBalance = existing ? Math.round(Number(existing.accountBalance) || 0) : 0;
      const nextBalance = Math.max(
        -SCHEMA_LIMITS.MAX_AMOUNT,
        Math.min(SCHEMA_LIMITS.MAX_AMOUNT, prevBalance + delta),
      );

      let targetCustomer: CustomerRecord;
      const isNewCustomer = !existing;
      if (existing) {
        targetCustomer = {
          ...existing,
          accountBalance: nextBalance,
          parentPhone: cleanParentPhone || existing.parentPhone || '',
        };
      } else {
        targetCustomer = {
          id: `cust_${nowEpoch}_${Math.random().toString(36).slice(2, 7)}`,
          name: cleanFallbackName,
          phone: cleanFallbackPhone,
          parentPhone: cleanParentPhone,
          accountBalance: nextBalance,
          visitsCount: 0,
          totalPlayedMinutes: 0,
          loyaltyMinutes: 0,
          totalSpent: 0,
          freeHoursRedeemed: 0,
          defaultDiscountPercent: 0,
          note: '',
          lastVisitJalali: stamp.jalaliDate,
          createdAtMs: nowEpoch,
        };
      }

      const cleanedRef =
        params.paymentMethod === 'pos' || params.paymentMethod === 'card_to_card'
          ? toEnglishDigits(params.posRef || '').trim().slice(0, SCHEMA_LIMITS.POS_REF_MAX)
          : '';
      const ledgerNote = (
        cleanedRef ? [cleanNote, `پیگیری: ${cleanedRef}`].filter(Boolean).join(' | ') : cleanNote
      ).slice(0, SCHEMA_LIMITS.ALERT_DETAILS_MAX);

      const ledgerEntry: CreditLedgerEntry = {
        id: entryId,
        customerId: targetCustomer.id,
        customerName: targetCustomer.name,
        type: params.type,
        amount: cleanAmount,
        balanceAfter: nextBalance,
        paymentMethod: params.paymentMethod,
        callerPhone: cleanCallerPhone,
        note: ledgerNote,
        status: 'confirmed',
        stationNumber,
        jalaliDate: stamp.jalaliDate,
        jalaliTime: stamp.jalaliTime,
        createdAtMs: nowEpoch,
      };

      const shouldRecordTx =
        params.type === 'parent_deposit' &&
        Boolean(params.recordInRevenue) &&
        (params.paymentMethod === 'cash' ||
          params.paymentMethod === 'pos' ||
          params.paymentMethod === 'card_to_card');

      const txRecord: TransactionRecord | null = shouldRecordTx
        ? {
            id: `tx_dep_${entryId.slice(3, 44)}`,
            stationNumber: 0,
            type: 'debt_payment',
            controllers: 1,
            mode: 'debt',
            startTimeMs: nowEpoch,
            endTimeMs: nowEpoch,
            durationSeconds: 0,
            amount: cleanAmount,
            paymentMethod: params.paymentMethod as PaymentMethod,
            posRef: cleanedRef,
            jalaliDate: stamp.jalaliDate,
            jalaliMonth: stamp.jalaliMonth,
            jalaliTime: stamp.jalaliTime,
            note: `واریز اولیا: ${targetCustomer.name}${cleanNote ? ` | ${cleanNote}` : ''}`.slice(
              0,
              SCHEMA_LIMITS.TX_NOTE_MAX,
            ),
          }
        : null;

      if (activeWorkspaceId) {
        const batch = writeBatch(db);
        const customerDocRef = doc(
          db,
          'workspaces',
          activeWorkspaceId,
          'customers',
          targetCustomer.id,
        );
        if (isNewCustomer) {
          batch.set(customerDocRef, {
            ownerId: activeWorkspaceId,
            name: targetCustomer.name,
            phone: targetCustomer.phone,
            parentPhone: targetCustomer.parentPhone || '',
            accountBalance: targetCustomer.accountBalance ?? 0,
            visitsCount: 0,
            totalPlayedMinutes: 0,
            loyaltyMinutes: 0,
            totalSpent: 0,
            freeHoursRedeemed: 0,
            defaultDiscountPercent: 0,
            note: '',
            lastVisitJalali: targetCustomer.lastVisitJalali,
            createdAtMs: targetCustomer.createdAtMs,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const updatePayload: Record<string, unknown> = {
            accountBalance: nextBalance,
            updatedAt: serverTimestamp(),
          };
          if (cleanParentPhone) {
            updatePayload.parentPhone = cleanParentPhone;
          }
          batch.update(customerDocRef, updatePayload);
        }

        batch.set(
          doc(db, 'workspaces', activeWorkspaceId, 'creditLedger', ledgerEntry.id),
          {
            ownerId: activeWorkspaceId,
            customerId: ledgerEntry.customerId,
            customerName: ledgerEntry.customerName,
            type: ledgerEntry.type,
            amount: ledgerEntry.amount,
            balanceAfter: ledgerEntry.balanceAfter,
            paymentMethod: ledgerEntry.paymentMethod,
            callerPhone: ledgerEntry.callerPhone,
            note: ledgerEntry.note,
            status: ledgerEntry.status,
            stationNumber: ledgerEntry.stationNumber,
            jalaliDate: ledgerEntry.jalaliDate,
            jalaliTime: ledgerEntry.jalaliTime,
            createdAtMs: ledgerEntry.createdAtMs,
            createdAt: serverTimestamp(),
          },
        );

        if (txRecord) {
          batch.set(doc(db, 'workspaces', activeWorkspaceId, 'transactions', txRecord.id), {
            ownerId: activeWorkspaceId,
            stationNumber: txRecord.stationNumber,
            type: txRecord.type,
            controllers: txRecord.controllers,
            mode: txRecord.mode,
            startTimeMs: txRecord.startTimeMs,
            endTimeMs: txRecord.endTimeMs,
            durationSeconds: txRecord.durationSeconds,
            amount: txRecord.amount,
            paymentMethod: txRecord.paymentMethod,
            posRef: txRecord.posRef,
            jalaliDate: txRecord.jalaliDate,
            jalaliMonth: txRecord.jalaliMonth,
            jalaliTime: txRecord.jalaliTime,
            note: txRecord.note,
            createdAt: serverTimestamp(),
          });
        }

        try {
          await batch.commit();
        } catch (err) {
          if (!isTransientNetworkError(err)) {
            try {
              handleFirestoreError(
                err,
                OperationType.WRITE,
                `workspaces/${activeWorkspaceId}/creditLedger/${ledgerEntry.id}`,
              );
            } catch {
              // Already logged by handleFirestoreError
            }
          }
          return { ok: false, error: 'ذخیره در فضای ابری با خطا مواجه شد.' };
        }
      }

      if (isNewCustomer) {
        customersRef.current = [targetCustomer, ...customersRef.current];
        setCustomers((prev) =>
          prev.some((c) => c.id === targetCustomer.id) ? prev : [targetCustomer, ...prev],
        );
      } else {
        customersRef.current = customersRef.current.map((c) =>
          c.id === targetCustomer.id ? targetCustomer : c,
        );
        setCustomers((prev) =>
          prev.map((c) => (c.id === targetCustomer.id ? targetCustomer : c)),
        );
      }

      creditLedgerRef.current = [ledgerEntry, ...creditLedgerRef.current].slice(0, 500);
      setCreditLedger((prev) =>
        prev.some((e) => e.id === ledgerEntry.id)
          ? prev
          : [ledgerEntry, ...prev].slice(0, 500),
      );

      if (txRecord && !activeWorkspaceId) {
        setTransactions((prev) =>
          prev.some((t) => t.id === txRecord.id) ? prev : [txRecord, ...prev],
        );
      }

      return {
        ok: true,
        customerId: targetCustomer.id,
        customerName: targetCustomer.name,
        amount: cleanAmount,
        balanceAfter: nextBalance,
      };
    } finally {
      inFlightCreditTokensRef.current.delete(entryId);
    }
  };

  const handleAddExpense = async (params: {
    title: string;
    category: ExpenseCategory;
    amount: number;
    paymentMethod: PaymentMethod;
    note: string;
  }) => {
    const nowEpoch = Date.now();
    const stamp = getJalaliStamp(new Date(nowEpoch));
    const expenseId = `exp_${nowEpoch}_${Math.random().toString(36).slice(2, 7)}`;
    const record: ExpenseRecord = {
      id: expenseId,
      title: params.title.trim().slice(0, SCHEMA_LIMITS.EXPENSE_TITLE_MAX),
      category: params.category,
      amount: Math.max(1, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(params.amount))),
      paymentMethod: params.paymentMethod,
      jalaliDate: stamp.jalaliDate,
      jalaliMonth: stamp.jalaliMonth,
      jalaliTime: stamp.jalaliTime,
      note: params.note.trim().slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
      createdAtMs: nowEpoch,
    };
    setExpenses((prev) => [record, ...prev]);
    if (activeWorkspaceId) {
      const path = `workspaces/${activeWorkspaceId}/expenses/${expenseId}`;
      try {
        await setDoc(doc(db, 'workspaces', activeWorkspaceId, 'expenses', expenseId), {
          ownerId: activeWorkspaceId,
          title: record.title,
          category: record.category,
          amount: record.amount,
          paymentMethod: record.paymentMethod,
          jalaliDate: record.jalaliDate,
          jalaliMonth: record.jalaliMonth,
          jalaliTime: record.jalaliTime,
          note: record.note,
          createdAtMs: record.createdAtMs,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }
    void recordActivityAlert({
      stationNumber: 0,
      category: 'expense',
      actionTitle: 'ثبت هزینه روزانه',
      details: `${record.title} — ${formatToman(record.amount)} تومان (${getPaymentMethodLabel(record.paymentMethod)})`,
    });
  };

  const handleDeleteExpense = async (expenseId: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
    if (!activeWorkspaceId) return;
    const path = `workspaces/${activeWorkspaceId}/expenses/${expenseId}`;
    try {
      await deleteDoc(doc(db, 'workspaces', activeWorkspaceId, 'expenses', expenseId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleAddShiftClosing = async (
    params: Omit<ShiftClosingRecord, 'id' | 'jalaliDate' | 'jalaliTime' | 'createdAtMs'>,
  ) => {
    const nowEpoch = Date.now();
    const stamp = getJalaliStamp(new Date(nowEpoch));
    const shiftId = `sh_${nowEpoch}_${Math.random().toString(36).slice(2, 7)}`;
    const clampSigned = (v: number) =>
      Math.max(-SCHEMA_LIMITS.MAX_AMOUNT, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(v)));
    const clampPos = (v: number) =>
      Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(v)));
    const record: ShiftClosingRecord = {
      id: shiftId,
      operatorName: params.operatorName.trim().slice(0, SCHEMA_LIMITS.OPERATOR_NAME_MAX),
      shiftLabel: params.shiftLabel.trim().slice(0, SCHEMA_LIMITS.SHIFT_LABEL_MAX),
      openingCash: clampPos(params.openingCash),
      cashIncome: clampPos(params.cashIncome),
      posIncome: clampPos(params.posIncome),
      cardToCardIncome: clampPos(params.cardToCardIncome),
      totalIncome: clampPos(params.totalIncome),
      cashExpenses: clampPos(params.cashExpenses),
      totalExpenses: clampPos(params.totalExpenses),
      expectedCashInDrawer: clampSigned(params.expectedCashInDrawer),
      countedCash: clampPos(params.countedCash),
      cashDifference: clampSigned(params.cashDifference),
      netProfit: clampSigned(params.netProfit),
      transactionsCount: Math.max(0, Math.min(100000, Math.round(params.transactionsCount))),
      note: params.note.trim().slice(0, SCHEMA_LIMITS.ALERT_DETAILS_MAX),
      jalaliDate: stamp.jalaliDate,
      jalaliTime: stamp.jalaliTime,
      createdAtMs: nowEpoch,
    };
    setShiftClosings((prev) => [record, ...prev]);
    if (activeWorkspaceId) {
      const path = `workspaces/${activeWorkspaceId}/shiftClosings/${shiftId}`;
      try {
        await setDoc(doc(db, 'workspaces', activeWorkspaceId, 'shiftClosings', shiftId), {
          ownerId: activeWorkspaceId,
          operatorName: record.operatorName,
          shiftLabel: record.shiftLabel,
          openingCash: record.openingCash,
          cashIncome: record.cashIncome,
          posIncome: record.posIncome,
          cardToCardIncome: record.cardToCardIncome,
          totalIncome: record.totalIncome,
          cashExpenses: record.cashExpenses,
          totalExpenses: record.totalExpenses,
          expectedCashInDrawer: record.expectedCashInDrawer,
          countedCash: record.countedCash,
          cashDifference: record.cashDifference,
          netProfit: record.netProfit,
          transactionsCount: record.transactionsCount,
          note: record.note,
          jalaliDate: record.jalaliDate,
          jalaliTime: record.jalaliTime,
          createdAtMs: record.createdAtMs,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }
    void recordActivityAlert({
      stationNumber: 0,
      category: 'shift',
      actionTitle: `بستن صندوق (${record.shiftLabel})`,
      details: `اپراتور: ${record.operatorName} | شمارش‌شده: ${formatToman(record.countedCash)} ت`,
    });
  };

  const handleDeleteShiftClosing = async (shiftId: string) => {
    setShiftClosings((prev) => prev.filter((s) => s.id !== shiftId));
    if (!activeWorkspaceId) return;
    const path = `workspaces/${activeWorkspaceId}/shiftClosings/${shiftId}`;
    try {
      await deleteDoc(doc(db, 'workspaces', activeWorkspaceId, 'shiftClosings', shiftId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleCreateTournament = async (params: {
    title: string;
    size: 4 | 8;
    entryFee: number;
    prizeNote: string;
    players: string[];
  }): Promise<string> => {
    const nowEpoch = Date.now();
    const stamp = getJalaliStamp(new Date(nowEpoch));
    const tournamentId = `trn_${nowEpoch}_${Math.random().toString(36).slice(2, 7)}`;
    const cleanPlayers = Array.from({ length: params.size }, (_, i) => {
      const p = String(params.players[i] || '')
        .trim()
        .slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX);
      return p || `بازیکن ${i + 1}`;
    });
    const matches = buildTournamentBracket(params.size, cleanPlayers);
    const record: TournamentRecord = {
      id: tournamentId,
      title: params.title.trim().slice(0, SCHEMA_LIMITS.TOURNAMENT_TITLE_MAX),
      size: params.size,
      entryFee: Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(params.entryFee))),
      prizeNote: params.prizeNote.trim().slice(0, SCHEMA_LIMITS.TOURNAMENT_PRIZE_MAX),
      status: 'active',
      champion: '',
      players: cleanPlayers,
      matches,
      jalaliDate: stamp.jalaliDate,
      createdAtMs: nowEpoch,
    };
    setTournaments((prev) => [record, ...prev]);
    if (activeWorkspaceId) {
      const path = `workspaces/${activeWorkspaceId}/tournaments/${tournamentId}`;
      try {
        await setDoc(doc(db, 'workspaces', activeWorkspaceId, 'tournaments', tournamentId), {
          ownerId: activeWorkspaceId,
          title: record.title,
          size: record.size,
          entryFee: record.entryFee,
          prizeNote: record.prizeNote,
          status: record.status,
          champion: record.champion,
          players: record.players,
          matches: record.matches,
          jalaliDate: record.jalaliDate,
          createdAtMs: record.createdAtMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }
    void recordActivityAlert({
      stationNumber: 0,
      category: 'tournament',
      actionTitle: 'ایجاد تورنمنت جدید',
      details: `${record.title} (${record.size} نفره)`,
    });
    return tournamentId;
  };

  const handleUpdateTournament = async (
    tournamentId: string,
    patch: {
      matches: TournamentMatch[];
      status: TournamentStatus;
      champion: string;
      prizeNote: string;
    },
  ) => {
    const cleanMatches: TournamentMatch[] = patch.matches.map((m) => ({
      id: String(m.id).slice(0, 24),
      round: m.round === 2 || m.round === 3 ? m.round : 1,
      slot: Math.max(0, Math.min(3, Math.floor(Number(m.slot) || 0))),
      playerA: String(m.playerA || '').slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
      playerB: String(m.playerB || '').slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
      scoreA: Math.max(-1, Math.min(99, Math.floor(Number(m.scoreA)))),
      scoreB: Math.max(-1, Math.min(99, Math.floor(Number(m.scoreB)))),
      winner: String(m.winner || '').slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
    }));
    const cleanStatus: TournamentStatus =
      patch.status === 'finished' ? 'finished' : 'active';
    const cleanChampion = String(patch.champion || '').slice(
      0,
      SCHEMA_LIMITS.CUSTOMER_NAME_MAX,
    );
    const cleanPrizeNote = String(patch.prizeNote || '').slice(
      0,
      SCHEMA_LIMITS.TOURNAMENT_PRIZE_MAX,
    );

    setTournaments((prev) =>
      prev.map((t) =>
        t.id === tournamentId
          ? {
              ...t,
              matches: cleanMatches,
              status: cleanStatus,
              champion: cleanChampion,
              prizeNote: cleanPrizeNote,
            }
          : t,
      ),
    );
    if (!activeWorkspaceId) return;
    const path = `workspaces/${activeWorkspaceId}/tournaments/${tournamentId}`;
    try {
      await updateDoc(doc(db, 'workspaces', activeWorkspaceId, 'tournaments', tournamentId), {
        matches: cleanMatches,
        status: cleanStatus,
        champion: cleanChampion,
        prizeNote: cleanPrizeNote,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteTournament = async (tournamentId: string) => {
    setTournaments((prev) => prev.filter((t) => t.id !== tournamentId));
    if (!activeWorkspaceId) return;
    const path = `workspaces/${activeWorkspaceId}/tournaments/${tournamentId}`;
    try {
      await deleteDoc(doc(db, 'workspaces', activeWorkspaceId, 'tournaments', tournamentId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleExportJsonBackup = () => {
    const filename = exportFullBackupJson({
      settings,
      stations,
      transactions,
      debtors,
      alerts,
      buffetCart,
      buffetPriceOverrides,
      coffeeOrders,
      waitlist,
      customers,
      expenses,
      shiftClosings,
      tournaments,
      creditLedger,
      customBgImage,
    });
    const now = new Date();
    const stamp = getJalaliStamp(now);
    const record: LastBackupRecord = {
      timestampMs: now.getTime(),
      jalaliDate: stamp.jalaliDate,
      jalaliTime: stamp.jalaliTime,
    };
    setLastBackupAt(record);
    safeSetLocalStorage(LOCAL_KEYS.LAST_BACKUP_AT, JSON.stringify(record));
    return filename;
  };

  const handleRestoreJsonBackup = async (restored: PersistedAppData) => {
    const prevPriceKeys = Object.keys(buffetPriceOverridesRef.current);
    const skipExistingIds = {
      transactions: new Set(transactions.map((t) => t.id)),
      debtors: new Set(debtors.map((d) => d.id)),
      coffeeOrders: new Set(coffeeOrders.map((c) => c.id)),
      waitlist: new Set(waitlist.map((w) => w.id)),
      customers: new Set(customersRef.current.map((c) => c.id)),
      expenses: new Set(expenses.map((e) => e.id)),
      shiftClosings: new Set(shiftClosings.map((s) => s.id)),
      tournaments: new Set(tournaments.map((t) => t.id)),
      creditLedger: new Set(creditLedgerRef.current.map((l) => l.id)),
    };

    setSettings(restored.settings);
    setStations(restored.stations);
    setTransactions(restored.transactions);
    setDebtors(restored.debtors);
    setAlerts(restored.alerts);
    setBuffetCart(restored.buffetCart);
    setBuffetPriceOverrides(restored.buffetPriceOverrides);
    setCoffeeOrders(restored.coffeeOrders);
    setWaitlist(restored.waitlist ?? []);
    setCustomers(restored.customers ?? []);
    setExpenses(restored.expenses ?? []);
    setShiftClosings(restored.shiftClosings ?? []);
    setTournaments(restored.tournaments ?? []);
    setCreditLedger(restored.creditLedger ?? []);
    setCustomBgImage(restored.customBgImage);

    await persistAllDomainsDual(restored);

    if (activeWorkspaceId) {
      cancelDebouncedWrite('settings');
      cancelDebouncedWritesByPrefix('station:');
      cancelDebouncedWritesByPrefix('buffetPrice:');
      try {
        await setDoc(
          doc(db, 'workspaces', activeWorkspaceId, 'config', 'settings'),
          buildFirestoreSettingsPayload(activeWorkspaceId, restored.settings),
        );
        for (const st of restored.stations) {
          await setDoc(
            doc(
              db,
              'workspaces',
              activeWorkspaceId,
              'stations',
              String(st.stationNumber),
            ),
            buildFirestoreStationDocPayload(activeWorkspaceId, st),
          );
        }
        await syncWorkspaceCollectionsToCloud({
          db,
          workspaceId: activeWorkspaceId,
          transactions: restored.transactions,
          debtors: restored.debtors,
          coffeeOrders: restored.coffeeOrders,
          waitlist: restored.waitlist ?? [],
          customers: restored.customers ?? [],
          expenses: restored.expenses ?? [],
          shiftClosings: restored.shiftClosings ?? [],
          tournaments: restored.tournaments ?? [],
          creditLedger: restored.creditLedger ?? [],
          buffetPriceOverrides: restored.buffetPriceOverrides ?? {},
          previousBuffetPriceKeys: prevPriceKeys,
          skipExistingIds,
        });
      } catch {
        // Ignore cloud sync errors during offline local restore
      }
    }

    if (settingsRef.current.soundEnabled) playActionChime('checkout');
    void recordActivityAlert({
      stationNumber: 0,
      category: 'settings',
      actionTitle: 'بازیابی فایل پشتیبان (JSON)',
      details: `تعداد ${restored.transactions.length} تراکنش و ${restored.debtors.length} بدهکار بازیابی شد`,
    });
  };

  const handleDeleteAlert = async (alertId: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== alertId));
    if (!activeWorkspaceId) return;
    const path = `workspaces/${activeWorkspaceId}/alerts/${alertId}`;
    try {
      await deleteDoc(doc(db, 'workspaces', activeWorkspaceId, 'alerts', alertId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleClearAllAlerts = async () => {
    const toDelete = [...alerts];
    setAlerts([]);
    setUnreadAlertsCount(0);
    setLiveToastAlerts([]);
    if (!activeWorkspaceId) return;
    for (const item of toDelete) {
      const path = `workspaces/${activeWorkspaceId}/alerts/${item.id}`;
      try {
        await deleteDoc(doc(db, 'workspaces', activeWorkspaceId, 'alerts', item.id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    }
  };

  const handleMarkAlertsRead = useCallback(() => {
    setUnreadAlertsCount(0);
  }, []);

  const handleChangeDeviceLabel = (label: string) => {
    const clean = label.trim().slice(0, SCHEMA_LIMITS.DEVICE_LABEL_MAX);
    if (!clean) return;
    localStorage.setItem(LOCAL_KEYS.DEVICE_LABEL, clean);
    setLocalDeviceLabel(clean);
  };

  const handleLinkShopId = (shopId: string) => {
    void flushAllDebouncedWrites();
    const clean = shopId.trim();
    if (clean) {
      localStorage.setItem(LOCAL_KEYS.LINKED_SHOP, clean);
    } else {
      localStorage.removeItem(LOCAL_KEYS.LINKED_SHOP);
    }
    setLinkedShopId(clean);
  };

  // --- Buffet & Coffee Bar Handlers ---
  const buffetCatalog = useMemo(
    () => getMenuCatalogWithPrices(buffetPriceOverrides),
    [buffetPriceOverrides],
  );

  const buffetCartItems = useMemo(() => {
    return buffetCatalog
      .map((item) => ({
        item,
        price: item.price,
        quantity: buffetCart[item.id] || 0,
      }))
      .filter((entry) => entry.quantity > 0);
  }, [buffetCatalog, buffetCart]);

  const buffetCartTotalCount = useMemo(
    () => buffetCartItems.reduce((sum, entry) => sum + entry.quantity, 0),
    [buffetCartItems],
  );

  const activeCoffeeQueueCount = useMemo(
    () => coffeeOrders.filter((o) => o.status !== 'delivered').length,
    [coffeeOrders],
  );

  const handleUpdateCartQty = (itemId: string, delta: number) => {
    setBuffetCart((prev) => {
      const nextVal = Math.max(0, (prev[itemId] || 0) + delta);
      if (nextVal === 0) {
        const clone = { ...prev };
        delete clone[itemId];
        return clone;
      }
      return { ...prev, [itemId]: nextVal };
    });
  };

  const handleClearBuffetCart = () => {
    setBuffetCart({});
  };

  const handleUpdateBuffetPrice = (itemId: string, price: number) => {
    const clean = Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(price)));
    const next = { ...buffetPriceOverridesRef.current, [itemId]: clean };
    buffetPriceOverridesRef.current = next;
    setBuffetPriceOverrides(next);
    persistDualJson(LOCAL_KEYS.BUFFET_PRICES, next);
    if (activeWorkspaceId && isValidFirestoreDocId(itemId)) {
      const path = `workspaces/${activeWorkspaceId}/buffetPrices/${itemId}`;
      scheduleDebouncedWrite(
        `buffetPrice:${itemId}`,
        async () => {
          try {
            await setDoc(doc(db, 'workspaces', activeWorkspaceId, 'buffetPrices', itemId), {
              ownerId: activeWorkspaceId,
              price: clean,
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, path);
          }
        },
        DEFAULT_CLOUD_DEBOUNCE_MS,
      );
    }
  };

  const handleResetBuffetPrices = () => {
    cancelDebouncedWritesByPrefix('buffetPrice:');
    const prevKeys = Object.keys(buffetPriceOverridesRef.current);
    buffetPriceOverridesRef.current = {};
    setBuffetPriceOverrides({});
    persistDualJson(LOCAL_KEYS.BUFFET_PRICES, {});
    if (activeWorkspaceId && prevKeys.length > 0) {
      const batch = writeBatch(db);
      for (const itemId of prevKeys) {
        if (isValidFirestoreDocId(itemId)) {
          batch.delete(doc(db, 'workspaces', activeWorkspaceId, 'buffetPrices', itemId));
        }
      }
      const path = `workspaces/${activeWorkspaceId}/buffetPrices`;
      void batch.commit().catch((err) => {
        try {
          handleFirestoreError(err, OperationType.DELETE, path);
        } catch {
          // Already logged by handleFirestoreError
        }
      });
    }
  };

  const createCoffeeOrderDoc = async (params: {
    stationNumber: 0 | 1 | 2 | 3 | 4;
    customerName: string;
    itemsSummary: string;
    totalAmount: number;
    paymentStatus: CoffeeOrderPaymentStatus;
    note: string;
  }) => {
    const now = new Date();
    const nowEpoch = now.getTime();
    const stamp = getJalaliStamp(now);
    const orderId = `cof_${nowEpoch}_${Math.random().toString(36).slice(2, 7)}`;

    const record: CoffeeOrderRecord = {
      id: orderId,
      stationNumber: params.stationNumber,
      customerName: params.customerName.slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
      itemsSummary: params.itemsSummary.slice(0, SCHEMA_LIMITS.COFFEE_ITEMS_MAX),
      totalAmount: Math.max(0, params.totalAmount),
      status: 'queued',
      paymentStatus: params.paymentStatus,
      jalaliDate: stamp.jalaliDate,
      jalaliTime: stamp.jalaliTime,
      note: params.note.slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
      createdAtMs: nowEpoch,
    };

    if (!activeWorkspaceId) {
      setCoffeeOrders((prev) => [record, ...prev].slice(0, 100));
    } else {
      const path = `workspaces/${activeWorkspaceId}/coffeeOrders/${orderId}`;
      try {
        await setDoc(doc(db, 'workspaces', activeWorkspaceId, 'coffeeOrders', orderId), {
          ownerId: activeWorkspaceId,
          stationNumber: record.stationNumber,
          customerName: record.customerName,
          itemsSummary: record.itemsSummary,
          totalAmount: record.totalAmount,
          status: record.status,
          paymentStatus: record.paymentStatus,
          jalaliDate: record.jalaliDate,
          jalaliTime: record.jalaliTime,
          note: record.note,
          createdAtMs: record.createdAtMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }

    if (
      params.paymentStatus === 'paid_cash' ||
      params.paymentStatus === 'paid_pos' ||
      params.paymentStatus === 'paid_card_to_card'
    ) {
      const resolvedMethod: PaymentMethod =
        params.paymentStatus === 'paid_pos'
          ? 'pos'
          : params.paymentStatus === 'paid_card_to_card'
            ? 'card_to_card'
            : 'cash';
      await createTransaction({
        stationNumber: params.stationNumber,
        type: 'coffee',
        controllers: 2,
        mode: 'coffee',
        startTimeMs: nowEpoch,
        endTimeMs: nowEpoch,
        durationSeconds: 0,
        amount: record.totalAmount,
        paymentMethod: resolvedMethod,
        posRef: '',
        jalaliDate: stamp.jalaliDate,
        jalaliMonth: stamp.jalaliMonth,
        jalaliTime: stamp.jalaliTime,
        note: `سفارش قهوه: ${record.itemsSummary}`.slice(0, SCHEMA_LIMITS.TX_NOTE_MAX),
      });
    }
  };

  const handleAttachBuffetToStation = async (
    stationNumber: 1 | 2 | 3 | 4,
    alsoSendCoffeeToQueue: boolean,
  ) => {
    if (buffetCartItems.length === 0) return;
    const st = stations.find((s) => s.stationNumber === stationNumber);
    if (!st) return;

    const cartTotal = buffetCartItems.reduce(
      (sum, entry) => sum + entry.price * entry.quantity,
      0,
    );
    const cartSummary = summarizeCartItems(buffetCartItems);
    const mergedSummary = st.buffetSummary
      ? `${st.buffetSummary} + ${cartSummary}`
      : cartSummary;

    await persistStation({
      ...st,
      buffetAmount: (st.buffetAmount ?? 0) + cartTotal,
      buffetSummary: mergedSummary.slice(0, SCHEMA_LIMITS.BUFFET_SUMMARY_MAX),
    });

    const coffeeEntries = buffetCartItems.filter((e) => e.item.isCoffee);
    if (alsoSendCoffeeToQueue && coffeeEntries.length > 0) {
      const coffeeTotal = coffeeEntries.reduce(
        (sum, entry) => sum + entry.price * entry.quantity,
        0,
      );
      await createCoffeeOrderDoc({
        stationNumber,
        customerName: st.customerName || '',
        itemsSummary: summarizeCartItems(coffeeEntries),
        totalAmount: coffeeTotal,
        paymentStatus: 'added_to_station',
        note: `افزوده شده به فاکتور دستگاه ${stationNumber}`,
      });
    }

    if (settings.soundEnabled) playActionChime('start');
    void recordActivityAlert({
      stationNumber,
      category: 'buffet',
      actionTitle: `افزودن بوفه به فاکتور دستگاه ${stationNumber}`,
      details: `${cartSummary} (${formatToman(cartTotal)} تومان)`,
    });
    setBuffetCart({});
  };

  const handleDirectBuffetCheckout = async (
    method: PaymentMethod,
    posRef = '',
  ) => {
    if (buffetCartItems.length === 0) return;
    const total = buffetCartItems.reduce(
      (sum, entry) => sum + entry.price * entry.quantity,
      0,
    );
    const summary = summarizeCartItems(buffetCartItems);
    const now = new Date();
    const stamp = getJalaliStamp(now);
    const cleanedRef =
      method === 'pos' || method === 'card_to_card'
        ? toEnglishDigits(posRef).trim().slice(0, SCHEMA_LIMITS.POS_REF_MAX)
        : '';

    await createTransaction({
      stationNumber: 0,
      type: 'buffet',
      controllers: 2,
      mode: 'buffet',
      startTimeMs: now.getTime(),
      endTimeMs: now.getTime(),
      durationSeconds: 0,
      amount: total,
      paymentMethod: method,
      posRef: cleanedRef,
      jalaliDate: stamp.jalaliDate,
      jalaliMonth: stamp.jalaliMonth,
      jalaliTime: stamp.jalaliTime,
      note: `بوفه: ${summary}`.slice(0, SCHEMA_LIMITS.TX_NOTE_MAX),
    });

    if (settings.soundEnabled) playActionChime('checkout');
    void recordActivityAlert({
      stationNumber: 0,
      category: 'buffet',
      actionTitle: `فروش بوفه (${getPaymentMethodLabel(method)})`,
      details: `${summary} به مبلغ ${formatToman(total)} تومان تسویه شد`,
    });
    setBuffetCart({});
  };

  const handleCreateCoffeeOrderFromCart = async (params: {
    stationNumber: 0 | 1 | 2 | 3 | 4;
    paymentStatus: CoffeeOrderPaymentStatus;
    customerName: string;
  }) => {
    const coffeeEntries = buffetCartItems.filter((e) => e.item.isCoffee);
    if (coffeeEntries.length === 0) return;
    const coffeeTotal = coffeeEntries.reduce(
      (sum, entry) => sum + entry.price * entry.quantity,
      0,
    );
    const coffeeSummary = summarizeCartItems(coffeeEntries);

    await createCoffeeOrderDoc({
      stationNumber: params.stationNumber,
      customerName: params.customerName,
      itemsSummary: coffeeSummary,
      totalAmount: coffeeTotal,
      paymentStatus: params.paymentStatus,
      note: 'ثبت مستقیم از سبد به بار قهوه',
    });

    if (settings.soundEnabled) playActionChime('start');
    void recordActivityAlert({
      stationNumber: params.stationNumber,
      category: 'coffee',
      actionTitle: 'ثبت سفارش جداگانه قهوه',
      details: `${coffeeSummary} (${formatToman(coffeeTotal)} تومان)`,
    });

    setBuffetCart((prev) => {
      const next = { ...prev };
      coffeeEntries.forEach((entry) => {
        delete next[entry.item.id];
      });
      return next;
    });
  };

  const handleQuickStandaloneCoffee = async (params: {
    item: BuffetMenuItem;
    price: number;
    stationNumber: 0 | 1 | 2 | 3 | 4;
    paymentStatus: CoffeeOrderPaymentStatus;
    customerName: string;
  }) => {
    await createCoffeeOrderDoc({
      stationNumber: params.stationNumber,
      customerName: params.customerName,
      itemsSummary: `1× ${params.item.name}`,
      totalAmount: params.price,
      paymentStatus: params.paymentStatus,
      note: 'سفارش تک‌نفره بار قهوه',
    });

    if (settings.soundEnabled) playActionChime('start');
    void recordActivityAlert({
      stationNumber: params.stationNumber,
      category: 'coffee',
      actionTitle: `سفارش قهوه: ${params.item.name}`,
      details: `${formatToman(params.price)} تومان${
        params.stationNumber > 0 ? ` — دستگاه ${params.stationNumber}` : ' — حضوری'
      }`,
    });
  };

  const handleAdvanceCoffeeStatus = async (
    orderId: string,
    nextStatus: CoffeeOrderStatus,
  ) => {
    if (!activeWorkspaceId) {
      setCoffeeOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o)),
      );
      return;
    }
    const path = `workspaces/${activeWorkspaceId}/coffeeOrders/${orderId}`;
    try {
      await updateDoc(doc(db, 'workspaces', activeWorkspaceId, 'coffeeOrders', orderId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleSettleCoffeeOrder = async (
    order: CoffeeOrderRecord,
    method: PaymentMethod,
  ) => {
    const paymentStatus: CoffeeOrderPaymentStatus =
      method === 'pos'
        ? 'paid_pos'
        : method === 'card_to_card'
          ? 'paid_card_to_card'
          : 'paid_cash';
    const now = new Date();
    const stamp = getJalaliStamp(now);

    if (!activeWorkspaceId) {
      setCoffeeOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, paymentStatus } : o)),
      );
    } else {
      const path = `workspaces/${activeWorkspaceId}/coffeeOrders/${order.id}`;
      try {
        await updateDoc(doc(db, 'workspaces', activeWorkspaceId, 'coffeeOrders', order.id), {
          paymentStatus,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    }

    await createTransaction({
      stationNumber: order.stationNumber,
      type: 'coffee',
      controllers: 2,
      mode: 'coffee',
      startTimeMs: order.createdAtMs || now.getTime(),
      endTimeMs: now.getTime(),
      durationSeconds: 0,
      amount: order.totalAmount,
      paymentMethod: method,
      posRef: '',
      jalaliDate: stamp.jalaliDate,
      jalaliMonth: stamp.jalaliMonth,
      jalaliTime: stamp.jalaliTime,
      note: `تسویه قهوه: ${order.itemsSummary}`.slice(0, SCHEMA_LIMITS.TX_NOTE_MAX),
    });

    if (settings.soundEnabled) playActionChime('checkout');
  };

  const handleDeleteCoffeeOrder = async (orderId: string) => {
    if (!activeWorkspaceId) {
      setCoffeeOrders((prev) => prev.filter((o) => o.id !== orderId));
      return;
    }
    const path = `workspaces/${activeWorkspaceId}/coffeeOrders/${orderId}`;
    try {
      await deleteDoc(doc(db, 'workspaces', activeWorkspaceId, 'coffeeOrders', orderId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleClearStationBuffet = async (stationNumber: 1 | 2 | 3 | 4) => {
    const st = stations.find((s) => s.stationNumber === stationNumber);
    if (!st) return;
    await persistStation({
      ...st,
      buffetAmount: 0,
      buffetSummary: '',
    });
  };

  const handleOpenBuffetForStation = (stationNumber: 1 | 2 | 3 | 4) => {
    setSelectedBuffetStation(stationNumber);
    setBuffetModalStationNumber(stationNumber);
  };

  const handleAttachSelectedBuffetItems = async (
    stationNumber: 1 | 2 | 3 | 4,
    selectedItems: { item: BuffetMenuItem; price: number; quantity: number }[],
    alsoSendCoffeeToQueue: boolean,
  ) => {
    if (selectedItems.length === 0) return;
    const st = stations.find((s) => s.stationNumber === stationNumber);
    if (!st) return;

    const cartTotal = selectedItems.reduce(
      (sum, entry) => sum + entry.price * entry.quantity,
      0,
    );
    const cartSummary = summarizeCartItems(selectedItems);
    const mergedSummary = st.buffetSummary
      ? `${st.buffetSummary} + ${cartSummary}`
      : cartSummary;

    await persistStation({
      ...st,
      buffetAmount: (st.buffetAmount ?? 0) + cartTotal,
      buffetSummary: mergedSummary.slice(0, SCHEMA_LIMITS.BUFFET_SUMMARY_MAX),
    });

    const coffeeEntries = selectedItems.filter((e) => e.item.isCoffee);
    if (alsoSendCoffeeToQueue && coffeeEntries.length > 0) {
      const coffeeTotal = coffeeEntries.reduce(
        (sum, entry) => sum + entry.price * entry.quantity,
        0,
      );
      await createCoffeeOrderDoc({
        stationNumber,
        customerName: st.customerName || '',
        itemsSummary: summarizeCartItems(coffeeEntries),
        totalAmount: coffeeTotal,
        paymentStatus: 'added_to_station',
        note: `افزوده شده به فاکتور دستگاه ${stationNumber}`,
      });
    }

    if (settings.soundEnabled) playActionChime('start');
    void recordActivityAlert({
      stationNumber,
      category: 'buffet',
      actionTitle: `افزودن بوفه به دستگاه ${stationNumber}`,
      details: `${cartSummary} (${formatToman(cartTotal)} تومان)`,
    });
  };

  const todayStamp = getJalaliStamp(new Date(nowMs));
  const todayStats = useMemo(() => {
    const list = transactions.filter((t) => t.jalaliDate === todayStamp.jalaliDate);
    let total = 0;
    let consoleRevenue = 0;
    let buffetAndCoffee = 0;
    let debtRevenue = 0;
    let cashTotal = 0;
    let posTotal = 0;
    let cardToCardTotal = 0;
    const consoleTotals: Record<1 | 2 | 3 | 4, number> = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
    };

    list.forEach((t) => {
      total += t.amount;
      const method = normalizePaymentMethod(t.paymentMethod);
      if (method === 'pos') posTotal += t.amount;
      else if (method === 'card_to_card') cardToCardTotal += t.amount;
      else cashTotal += t.amount;

      if (t.stationNumber >= 1 && t.stationNumber <= 4) {
        const sNum = t.stationNumber as 1 | 2 | 3 | 4;
        consoleTotals[sNum] += t.amount;
      }

      if (t.type === 'buffet' || t.type === 'coffee') {
        buffetAndCoffee += t.amount;
      } else if (t.type === 'debt_payment') {
        debtRevenue += t.amount;
      } else {
        consoleRevenue += t.amount;
      }
    });

    const recentEntries = [...list]
      .sort((a, b) => (b.endTimeMs || 0) - (a.endTimeMs || 0))
      .slice(0, 6)
      .map((t) => ({
        id: t.id,
        time: t.jalaliTime,
        label:
          t.type === 'coffee'
            ? t.note || 'سفارش کافی‌شاپ'
            : t.type === 'buffet'
              ? t.stationNumber > 0
                ? `بوفه (دستگاه ${t.stationNumber})`
                : t.note || 'فروش بوفه'
              : t.type === 'debt_payment'
                ? t.note || 'تسویه بدهی'
                : `بازی دستگاه ${t.stationNumber}${t.note ? ` — ${t.note}` : ''}`,
        amount: t.amount,
        paymentMethod: normalizePaymentMethod(t.paymentMethod),
        posRef: t.posRef || '',
      }));

    return {
      total,
      consoleRevenue,
      buffetAndCoffee,
      debtRevenue,
      cashTotal,
      posTotal,
      cardToCardTotal,
      consoleTotals,
      txCount: list.length,
      recentEntries,
    };
  }, [transactions, todayStamp.jalaliDate]);

  const isDark = settings.colorMode !== 'light';
  const accent = settings.themeColor || '#10b981';
  const accentFg = getContrastTextColor(accent);
  const surface = SURFACE_THEMES[settings.surfaceTheme] ?? SURFACE_THEMES.slate;
  const effectiveBrandColor =
    !isDark && (settings.brandColor || '#ffffff').toLowerCase() === '#ffffff'
      ? '#0f172a'
      : settings.brandColor || '#ffffff';
  const brandFontClass =
    BRAND_FONT_OPTIONS.find((f) => f.id === settings.brandFont)?.className ||
    'font-brand-orbitron';
  const brandSizeClass =
    BRAND_SIZE_OPTIONS.find((s) => s.id === settings.brandSize)?.className ||
    'text-3xl sm:text-5xl';

  return (
    <MotionConfig reducedMotion={liteMode ? 'always' : 'user'}>
    <div className="min-h-dvh w-full max-w-full overflow-x-clip flex flex-col text-slate-900 dark:text-slate-100 transition-colors duration-200">
      <ArenaBackdrop
        surfaceTheme={settings.surfaceTheme}
        backgroundId={settings.backgroundId}
        bgColor={settings.bgColor}
        customBgImage={customBgImage}
        colorMode={settings.colorMode}
        liteMode={liteMode}
      />

      {/* Clean Glass Header: Custom App Icon + Customizable Brand Title + Settings & Auth */}
      <header
        className="sticky top-0 z-30 backdrop-blur-[10px] border-b border-white/30 dark:border-white/15 w-full max-w-full overflow-x-clip transition-colors duration-200 shadow-sm"
        style={{ backgroundColor: isDark ? surface.headerBg : surface.lightHeaderBg }}
      >
        <div className="max-w-[1440px] w-full mx-auto px-2.5 sm:px-6 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-4 min-w-0">
          {/* App Emblem Icon + Customizable mrfifa Shop Title */}
          <button
            type="button"
            onClick={() => setActiveView('main')}
            className="group flex items-center gap-2 sm:gap-3.5 min-w-0 max-w-full overflow-hidden shrink cursor-pointer text-right"
          >
            <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl overflow-hidden border border-slate-300/80 dark:border-white/20 bg-slate-900/10 dark:bg-black/60 shrink-0 shadow-md">
              <img
                src={SHOP_ICON_PATH}
                alt="آیکون گیم نت mrfifa"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
              />
            </div>
            <span
              className={`${brandFontClass} ${brandSizeClass} font-black tracking-[0.07em] sm:tracking-[0.09em] uppercase leading-none transition-all truncate`}
              style={
                isDark
                  ? {
                      backgroundImage: `linear-gradient(135deg, #ffffff 0%, ${effectiveBrandColor} 58%, ${hexToRgba(accent, 0.95)} 100%)`,
                      WebkitBackgroundClip: 'text',
                      backgroundClip: 'text',
                      color: 'transparent',
                      filter: `drop-shadow(0 0 14px ${hexToRgba(accent, 0.42)}) drop-shadow(0 2px 6px rgba(0, 0, 0, 0.5))`,
                    }
                  : {
                      color: effectiveBrandColor,
                      textShadow: `0 2px 10px ${hexToRgba(effectiveBrandColor, 0.18)}`,
                    }
              }
            >
              mrfifa
            </span>
          </button>

          {/* Desktop Navigation Tabs + Settings, PWA Install & Auth Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="hidden md:inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/5 border border-slate-300/80 dark:border-white/15">
              <button
                type="button"
                onClick={() => setActiveView('main')}
                style={
                  activeView === 'main'
                    ? { backgroundColor: accent, color: accentFg }
                    : undefined
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeView === 'main'
                    ? 'shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                <span>دستگاه‌ها</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('buffet')}
                style={
                  activeView === 'buffet'
                    ? { backgroundColor: accent, color: accentFg }
                    : undefined
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeView === 'buffet'
                    ? 'shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                }`}
              >
                <Coffee className="w-3.5 h-3.5" />
                <span>بوفه و کافه</span>
                {buffetCartTotalCount + activeCoffeeQueueCount > 0 ? (
                  <span
                    className={`font-digits px-1.5 py-0.5 rounded text-[10px] leading-none font-black ${
                      activeView === 'buffet'
                        ? 'bg-black/25 text-white'
                        : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {buffetCartTotalCount + activeCoffeeQueueCount}
                  </span>
                ) : null}
              </button>
            </div>

            <button
              type="button"
              onClick={() => requestOpenSettings('network')}
              role="status"
              aria-live="polite"
              title={
                topSyncStatus === 'synced'
                  ? 'اتصال به سرور برقرار و همگام است — کلیک برای جزئیات شبکه'
                  : topSyncStatus === 'syncing'
                    ? 'در حال ارسال یا دریافت تغییرات با سرور ابری — کلیک برای جزئیات شبکه'
                    : 'آفلاین یا عدم اتصال به سرور — همه تغییرات در حافظه محلی ذخیره می‌شوند'
              }
              className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl border text-[10px] sm:text-[11px] font-bold whitespace-nowrap shrink-0 transition-all active:scale-95 cursor-pointer ${
                topSyncStatus === 'synced'
                  ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                  : topSyncStatus === 'syncing'
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-200 hover:bg-amber-500/25'
                    : 'border-rose-500/55 bg-rose-500/15 text-rose-700 dark:text-rose-200 hover:bg-rose-500/25'
              }`}
            >
              {topSyncStatus === 'synced' ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0 shadow-[0_0_8px_rgba(16,185,129,0.75)]" />
                  <span className="hidden sm:inline">متصل و همگام</span>
                  <span className="sm:hidden">متصل</span>
                </>
              ) : topSyncStatus === 'syncing' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500 dark:text-amber-300 shrink-0" />
                  <span className="hidden sm:inline">در حال همگام‌سازی...</span>
                  <span className="sm:hidden">همگام‌سازی...</span>
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                  <span className="hidden sm:inline">آفلاین (ذخیره محلی)</span>
                  <span className="sm:hidden">آفلاین</span>
                </>
              )}
            </button>

            <PWAInstallButton
              accent={accent}
              liteMode={liteMode}
              onToggleLiteMode={toggleLiteMode}
            />
            <button
              type="button"
              onClick={() => {
                if (activeView === 'settings') {
                  setActiveView('main');
                } else {
                  requestOpenSettings(unreadAlertsCount > 0 ? 'alerts' : 'general');
                }
              }}
              style={
                activeView === 'settings'
                  ? { backgroundColor: accent, color: accentFg }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-semibold transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'settings'
                  ? 'shadow-sm'
                  : 'bg-slate-200/75 dark:bg-white/5 hover:bg-slate-300/80 dark:hover:bg-white/10 border border-slate-300/80 dark:border-white/15 text-slate-800 dark:text-slate-100'
              }`}
            >
              {activeView === 'settings' ? (
                <>
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span className="sm:hidden">دستگاه‌ها</span>
                  <span className="hidden sm:inline">صفحه دستگاه‌ها</span>
                </>
              ) : (
                <>
                  {unreadAlertsCount > 0 ? (
                    <BellRing className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 animate-pulse" />
                  ) : !managerUnlocked ? (
                    <Lock className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                  ) : (
                    <Settings className="w-3.5 h-3.5" style={{ color: accent }} />
                  )}
                  <span>تنظیمات</span>
                  {unreadAlertsCount > 0 ? (
                    <span className="font-digits px-1.5 py-0.5 rounded bg-rose-500 text-white text-[10px] leading-none">
                      {unreadAlertsCount}
                    </span>
                  ) : null}
                </>
              )}
            </button>

            {user ? (
              <button
                type="button"
                disabled={authBusy}
                onClick={requestSignOut}
                className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-slate-200/75 dark:bg-white/5 hover:bg-slate-300/80 dark:hover:bg-white/10 border border-slate-300/80 dark:border-white/10 text-[11px] sm:text-xs font-medium text-slate-800 dark:text-slate-200 transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="sm:hidden">خروج</span>
                <span className="hidden sm:inline">خروج از حساب</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={authBusy}
                onClick={handleSignIn}
                style={{ backgroundColor: accent, color: accentFg }}
                className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold shadow-sm transition-all hover:brightness-110 active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span className="sm:hidden">ورود گوگل</span>
                <span className="hidden sm:inline">ورود با گوگل</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Live Remote Tamper Alert Banner */}
      {liveToastAlerts.length > 0 ? (
        <div className="fixed top-4 sm:top-6 left-1/2 -translate-x-1/2 z-[60] w-[min(94vw,520px)] space-y-2 pointer-events-auto">
          {liveToastAlerts.map((alertItem) => {
            const isCreditToast = alertItem.category === 'credit';
            return (
              <div
                key={alertItem.id}
                className={`rounded-2xl border backdrop-blur-xl shadow-2xl px-4 py-3 text-right ${
                  isCreditToast
                    ? 'border-emerald-500/75 bg-white/95 dark:bg-[#061c11]/95'
                    : 'border-rose-500/70 bg-white/95 dark:bg-[#1a0b12]/95'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 font-digits font-black ${
                        isCreditToast
                          ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-600 dark:text-emerald-300'
                          : 'bg-rose-500/20 border-rose-500/40 text-rose-600 dark:text-rose-300'
                      }`}
                    >
                      {isCreditToast ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : alertItem.stationNumber > 0 ? (
                        alertItem.stationNumber
                      ) : (
                        <ShieldAlert className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div
                        className={`text-xs font-bold ${
                          isCreditToast
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-rose-600 dark:text-rose-200'
                        }`}
                      >
                        {isCreditToast ? (
                          'تأیید واریز حساب اعتباری'
                        ) : (
                          <>
                            هشدار تغییر همین لحظه —{' '}
                            {alertItem.stationNumber > 0 ? (
                              <>
                                دستگاه{' '}
                                <span className="font-digits">
                                  {alertItem.stationNumber}
                                </span>
                              </>
                            ) : (
                              'تنظیمات و مالی'
                            )}
                          </>
                        )}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white font-digits">
                        {alertItem.actionTitle}
                      </div>
                      {alertItem.details ? (
                        <div className="text-xs text-slate-600 dark:text-slate-300 font-digits">
                          {alertItem.details}
                        </div>
                      ) : null}
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                        از: <span className="text-slate-800 dark:text-slate-200">{alertItem.deviceLabel}</span>{' '}
                        · <span className="font-digits">{alertItem.jalaliTime}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label="بستن اعلان"
                      onClick={() =>
                        setLiveToastAlerts((prev) =>
                          prev.filter((item) => item.id !== alertItem.id),
                        )
                      }
                      className="p-1 rounded-md bg-slate-200/70 dark:bg-white/5 hover:bg-slate-300 dark:hover:bg-white/15 text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        requestOpenSettings('alerts');
                        setLiveToastAlerts((prev) =>
                          prev.filter((item) => item.id !== alertItem.id),
                        );
                      }}
                      className={`px-2 py-1 rounded border text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                        isCreditToast
                          ? 'bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/45 text-emerald-800 dark:text-emerald-100'
                          : 'bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/40 text-rose-700 dark:text-rose-100'
                      }`}
                    >
                      {isCreditToast ? 'مشاهده حساب‌ها' : 'مشاهده جزئیات'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full min-w-0 overflow-x-clip mx-auto px-2.5 sm:px-6 py-3 sm:py-5 space-y-3 sm:space-y-5 pb-24">
        {/* Mobile Quick View Tabs (Consoles vs Buffet & Cafe) */}
        {activeView !== 'settings' ? (
          <div
            className="grid grid-cols-2 gap-2 md:hidden glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl p-1.5"
            style={{ backgroundColor: isDark ? surface.cardBg : surface.lightCardBg }}
          >
            <button
              type="button"
              onClick={() => setActiveView('main')}
              style={
                activeView === 'main'
                  ? { backgroundColor: accent, color: accentFg }
                  : undefined
              }
              className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeView === 'main'
                  ? 'shadow-sm'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-white/10'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
              <span>دستگاه‌ها</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('buffet')}
              style={
                activeView === 'buffet'
                  ? { backgroundColor: accent, color: accentFg }
                  : undefined
              }
              className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeView === 'buffet'
                  ? 'shadow-sm'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-white/10'
              }`}
            >
              <Coffee className="w-4 h-4" />
              <span>بوفه و کافه</span>
              {buffetCartTotalCount + activeCoffeeQueueCount > 0 ? (
                <span
                  className={`font-digits px-1.5 py-0.5 rounded text-[10px] leading-none font-black ${
                    activeView === 'buffet'
                      ? 'bg-black/25 text-white'
                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {buffetCartTotalCount + activeCoffeeQueueCount}
                </span>
              ) : null}
            </button>
          </div>
        ) : null}

        <AnimatePresence mode="wait" initial={false}>
          {activeView === 'main' ? (
            <motion.div
              key="view-main"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-3 sm:space-y-5"
            >
              {/* Live Hourly Rates, Jalali Clock, PC/Phone Sync & Quick Appearance Bar */}
              <div
                className="glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl px-3 sm:px-4 py-2 sm:py-2.5 space-y-2 w-full max-w-full min-w-0 overflow-visible"
                style={{ backgroundColor: isDark ? surface.cardBg : surface.lightCardBg }}
              >
                {/* Row 1: Hourly Rates on right + Standalone AI Robot Mascot on left (right under «خروج از حساب») */}
                <div className="flex items-center justify-between gap-3 min-w-0">
                  {/* Hourly Rates */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:gap-3.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-semibold">
                      <Gamepad2 className="w-4 h-4" style={{ color: accent }} />
                      <span>تعرفه ساعتی:</span>
                    </span>
                    <span>
                      <span className="font-digits font-black text-slate-950 dark:text-white">1</span> و{' '}
                      <span className="font-digits font-black text-slate-950 dark:text-white">2</span> دسته:{' '}
                      <span
                        className="font-digits text-sm sm:text-base font-black"
                        style={{ color: isDark ? '#34d399' : '#047857' }}
                      >
                        {formatToman(settings.rate2Controllers)}
                      </span>
                    </span>
                    <span aria-hidden="true" className="text-slate-400 dark:text-slate-500">
                      ·
                    </span>
                    <span>
                      <span className="font-digits font-black text-slate-950 dark:text-white">3</span> دسته:{' '}
                      <span
                        className="font-digits text-sm sm:text-base font-black"
                        style={{ color: isDark ? '#34d399' : '#047857' }}
                      >
                        {formatToman(settings.rate3Controllers)}
                      </span>
                    </span>
                    <span aria-hidden="true" className="text-slate-400 dark:text-slate-500">
                      ·
                    </span>
                    <span>
                      <span className="font-digits font-black text-slate-950 dark:text-white">4</span> دسته:{' '}
                      <span
                        className="font-digits text-sm sm:text-base font-black"
                        style={{ color: isDark ? '#34d399' : '#047857' }}
                      >
                        {formatToman(settings.rate4Controllers)}
                      </span>{' '}
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">تومان</span>
                    </span>
                  </div>

                  {/* Standalone clickable AI robot character directly under Sign Out (left side in RTL) */}
                  <button
                    type="button"
                    onClick={handleOpenAiAssistant}
                    aria-label="دستیار هوش مصنوعی"
                    title="کلیک برای رفرش داده‌ها، همگام‌سازی دفتر بدهکاران و گفتگوی هوش مصنوعی"
                    className="group relative inline-flex flex-col items-center justify-center shrink-0 sm:ml-4 bg-transparent border-0 p-0.5 rounded-full transition-transform duration-200 hover:scale-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 cursor-pointer"
                  >
                    <AiRobotAvatar
                      mood={
                        aiRefreshing
                          ? 'thinking'
                          : !isOnline
                            ? 'error'
                            : showAiModal || aiMood === 'thinking'
                              ? aiMood
                              : 'idle'
                      }
                      size="md"
                      accentColor={accent}
                    />
                    {aiRefreshing || aiMood === 'thinking' ? (
                      <span className="pointer-events-none absolute -bottom-3 left-1/2 -translate-x-1/2 z-[10] text-[9px] font-bold text-sky-600 dark:text-sky-300 leading-none whitespace-nowrap drop-shadow-[0_0_8px_rgba(56,189,248,0.65)]">
                        در حال بررسی...
                      </span>
                    ) : null}
                  </button>
                </div>

                {/* Row 2: Jalali Clock, Live PC/Phone Sync & Quick Color/Theme Toggle */}
                <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 text-xs sm:text-sm min-w-0 pt-2 border-t border-slate-200/50 dark:border-white/10">
                  <div className="inline-flex items-center gap-1.5 font-digits text-xs sm:text-sm text-slate-800 dark:text-slate-100 font-bold">
                    <Clock className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                    <span>{todayStamp.jalaliDate} · {todayStamp.jalaliTime}</span>
                  </div>
                    <button
                      type="button"
                      onClick={() => setShowSyncModal(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-200/75 dark:bg-white/5 hover:bg-slate-300/80 dark:hover:bg-white/10 border border-slate-300/80 dark:border-white/15 text-[11px] sm:text-xs text-slate-800 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          topSyncStatus === 'synced'
                            ? 'bg-emerald-500'
                            : topSyncStatus === 'syncing'
                              ? 'bg-amber-400 animate-pulse'
                              : 'bg-rose-500'
                        }`}
                      />
                      {topSyncStatus === 'syncing' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                      ) : (
                        <MonitorSmartphone className="w-3.5 h-3.5" style={{ color: accent }} />
                      )}
                      <span>
                        {activeWorkspaceId
                          ? topSyncStatus === 'synced'
                            ? 'متصل و همگام'
                            : topSyncStatus === 'syncing'
                              ? 'در حال همگام‌سازی...'
                              : 'آفلاین (ذخیره محلی)'
                          : 'اتصال گوشی و کامپیوتر'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowToolsModal(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-200/75 dark:bg-white/5 hover:bg-slate-300/80 dark:hover:bg-white/10 border border-slate-300/80 dark:border-white/15 text-[11px] sm:text-xs text-slate-800 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ClipboardList className="w-3.5 h-3.5" style={{ color: accent }} />
                      <span>صف و ابزارها</span>
                      {waitlist.length > 0 ? (
                        <span className="font-digits px-1.5 py-0.2 rounded bg-amber-500 text-slate-950 text-[10px] font-black leading-4">
                          {waitlist.length}
                        </span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowThemePicker((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-200/75 dark:bg-white/5 hover:bg-slate-300/80 dark:hover:bg-white/10 border border-slate-300/80 dark:border-white/15 text-[11px] sm:text-xs text-slate-800 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Palette className="w-3.5 h-3.5" style={{ color: accent }} />
                      <span>تغییر رنگ</span>
                    </button>
                    <button
                      type="button"
                      title={isDark ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک'}
                      onClick={() =>
                        handleSaveSettings({
                          ...settings,
                          colorMode: isDark ? 'light' : 'dark',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-200/75 dark:bg-white/5 hover:bg-slate-300/80 dark:hover:bg-white/10 border border-slate-300/80 dark:border-white/15 text-[11px] sm:text-xs text-slate-800 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {isDark ? (
                        <>
                          <Sun className="w-3.5 h-3.5 text-amber-400" />
                          <span>حالت روشن</span>
                        </>
                      ) : (
                        <>
                          <Moon className="w-3.5 h-3.5 text-slate-700" />
                          <span>حالت تاریک</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      title="فعال یا غیرفعال کردن حالت سبک برای گوشی و سیستم ضعیف"
                      onClick={toggleLiteMode}
                      style={
                        liteMode
                          ? {
                              borderColor: hexToRgba(accent, 0.6),
                              backgroundColor: hexToRgba(accent, 0.16),
                            }
                          : undefined
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] sm:text-xs transition-colors cursor-pointer whitespace-nowrap ${
                        liteMode
                          ? 'text-slate-900 dark:text-white font-semibold'
                          : 'bg-slate-200/75 dark:bg-white/5 hover:bg-slate-300/80 dark:hover:bg-white/10 border-slate-300/80 dark:border-white/15 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <Zap
                        className="w-3.5 h-3.5"
                        style={{ color: liteMode ? accent : undefined }}
                      />
                      <span>{liteMode ? 'حالت سبک: روشن' : 'حالت سبک'}</span>
                    </button>
                </div>

                {/* Quick Inline Color & Surface Customizer */}
                {showThemePicker ? (
                  <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-slate-500 dark:text-slate-400">رنگ دکمه‌ها:</span>
                      {ACCENT_COLOR_PRESETS.map((p) => {
                        const active = accent.toLowerCase() === p.color.toLowerCase();
                        return (
                          <button
                            key={p.color}
                            type="button"
                            title={p.label}
                            onClick={() =>
                              handleSaveSettings({ ...settings, themeColor: p.color })
                            }
                            className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                              active
                                ? 'border-slate-900 dark:border-white scale-110'
                                : 'border-slate-400/50 dark:border-white/25 hover:scale-105'
                            }`}
                            style={{ backgroundColor: p.color }}
                          />
                        );
                      })}
                      <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-100 dark:bg-black/40 border border-slate-300 dark:border-white/15 cursor-pointer">
                        <input
                          type="color"
                          value={accent}
                          onChange={(e) =>
                            handleSaveSettings({ ...settings, themeColor: e.target.value })
                          }
                          className="w-4 h-4 bg-transparent border-0 cursor-pointer"
                        />
                        <span className="text-[11px] text-slate-700 dark:text-slate-300">دلخواه</span>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-slate-500 dark:text-slate-400">رنگ پس‌زمینه:</span>
                      {BACKGROUND_COLOR_PRESETS.slice(0, 5).map((p) => {
                        const active =
                          settings.backgroundId === 'solid-color' &&
                          (settings.bgColor || '#080d14').toLowerCase() ===
                            p.color.toLowerCase();
                        return (
                          <button
                            key={p.color}
                            type="button"
                            title={p.label}
                            onClick={() => handleQuickBgColorChange(p.color, true)}
                            className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                              active
                                ? 'border-slate-900 dark:border-white scale-110'
                                : 'border-slate-400/60 dark:border-white/25 hover:scale-105'
                            }`}
                            style={{ backgroundColor: p.color }}
                          />
                        );
                      })}
                      <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-100 dark:bg-black/40 border border-slate-300 dark:border-white/15 cursor-pointer">
                        <input
                          type="color"
                          value={
                            /^#[0-9a-fA-F]{6}$/.test(settings.bgColor || '')
                              ? settings.bgColor
                              : '#080d14'
                          }
                          onChange={(e) => handleQuickBgColorChange(e.target.value, false)}
                          className="w-4 h-4 bg-transparent border-0 cursor-pointer"
                        />
                        <span className="text-[11px] text-slate-700 dark:text-slate-300">پس‌زمینه دلخواه</span>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-slate-500 dark:text-slate-400 ml-1">پس‌زمینه ستون‌ها:</span>
                      {(Object.keys(SURFACE_THEMES) as SurfaceThemeId[]).map((id) => {
                        const s = SURFACE_THEMES[id];
                        const active = settings.surfaceTheme === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() =>
                              handleSaveSettings({ ...settings, surfaceTheme: id })
                            }
                            className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors cursor-pointer ${
                              active
                                ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white bg-slate-200 dark:bg-white/15 font-semibold'
                                : 'border-slate-300/70 dark:border-white/10 text-slate-700 dark:text-slate-300 bg-white/60 dark:bg-black/30 hover:bg-white dark:hover:bg-white/5'
                            }`}
                          >
                            {s.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Independent Locked Daily Revenue Statistics Card on Main Dashboard */}
              <DailyRevenueCard
                settings={settings}
                todayStats={todayStats}
                jalaliDate={todayStamp.jalaliDate}
                onUpdatePinHash={async (nextHash) => {
                  await handleSaveSettings({
                    ...settings,
                    statsPinHash: nextHash,
                  });
                }}
                onOpenFullReports={() => {
                  requestOpenSettings('reports');
                }}
              />

              {/* 4 Console Columns: strictly 1-column stacked on mobile, 2 on tablet/medium, 4 on desktop */}
              <div className="console-cards-grid items-stretch">
                {stations.map((station, idx) => {
                  const isAlarm =
                    station.status === 'alarm' ||
                    station.coPlayer?.status === 'alarm';
                  const stationKey = String(station.stationNumber) as '1' | '2' | '3' | '4';
                  const stationAccent =
                    settings.stationColors?.[stationKey] ||
                    DEFAULT_STATION_COLORS[stationKey] ||
                    accent;
                  const glowColor = isAlarm
                    ? 'rgba(244, 63, 94, 0.65)'
                    : hexToRgba(stationAccent, 0.52);
                  const glowSoft = isAlarm
                    ? 'rgba(244, 63, 94, 0.3)'
                    : hexToRgba(stationAccent, 0.28);

                  return (
                    <motion.div
                      key={station.stationNumber}
                      initial={{ opacity: 0, y: 18, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{
                        duration: 0.34,
                        delay: idx * 0.055,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      style={
                        {
                          '--card-glow-color': glowColor,
                          '--card-glow-soft': glowSoft,
                        } as React.CSSProperties
                      }
                      className="group/card console-card-glow console-card-item relative flex flex-col rounded-[20px] min-w-0 w-full max-w-full"
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 z-[5] rounded-[20px] opacity-0 group-hover/card:opacity-100 transition-opacity duration-300 ease-out"
                        style={{
                          background: `radial-gradient(120% 80% at 50% 0%, ${glowSoft}, transparent 68%)`,
                          boxShadow: `inset 0 0 0 1px ${glowColor}`,
                        }}
                      />
                      <ConsoleCard
                        station={station}
                        nowMs={nowMs}
                        settings={settings}
                        onStart={handleStartStation}
                        onUpdateControllers={handleUpdateControllers}
                        onChangeAlarmSound={handleChangeAlarmSound}
                        onChangeRoundingMode={handleChangeRoundingMode}
                        onChangeManualAdjustment={handleChangeManualAdjustment}
                        onTogglePause={handleTogglePause}
                        onExtendTime={handleExtendTime}
                        onChangeExtraRounds={handleChangeExtraRounds}
                        onSilenceAlarm={handleSilenceAlarm}
                        onCancelSession={handleCancelSession}
                        onStartCoPlayer={handleStartCoPlayer}
                        onToggleCoPlayerPause={handleToggleCoPlayerPause}
                        onExtendCoPlayerTime={handleExtendCoPlayerTime}
                        onSilenceCoPlayerAlarm={handleSilenceCoPlayerAlarm}
                        onResetCoPlayer={handleResetCoPlayer}
                        onClearStationBuffet={handleClearStationBuffet}
                        onOpenBuffetForStation={handleOpenBuffetForStation}
                        onRequestTransfer={(num) =>
                          setTransferSourceStationNumber(num)
                        }
                        onChangeStationColor={handleChangeStationColor}
                        onRequestCheckout={(
                          st,
                          method,
                          liveAmount,
                          elapsedSeconds,
                          coAmount,
                          coElapsedSeconds,
                        ) =>
                          setCheckoutReq({
                            station: st,
                            method,
                            liveAmount,
                            elapsedSeconds,
                            coAmount,
                            coElapsedSeconds,
                          })
                        }
                      />
                    </motion.div>
                  );
                })}
              </div>
            </motion.div>
          ) : activeView === 'buffet' ? (
            <motion.div
              key="view-buffet"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              <Suspense fallback={<ViewLoadingFallback />}>
                <BuffetPanel
                  settings={settings}
                  stations={stations}
                  cartQuantities={buffetCart}
                  priceOverrides={buffetPriceOverrides}
                  coffeeOrders={coffeeOrders}
                  selectedStation={selectedBuffetStation}
                  onSelectStation={setSelectedBuffetStation}
                  onUpdateCartQty={handleUpdateCartQty}
                  onUpdateItemPrice={handleUpdateBuffetPrice}
                  onResetAllPrices={handleResetBuffetPrices}
                  onQuickStandaloneCoffee={handleQuickStandaloneCoffee}
                  onAdvanceCoffeeStatus={handleAdvanceCoffeeStatus}
                  onSettleCoffeeOrder={handleSettleCoffeeOrder}
                  onDeleteCoffeeOrder={handleDeleteCoffeeOrder}
                  onBackToConsoles={() => setActiveView('main')}
                />
              </Suspense>
            </motion.div>
          ) : (
            <motion.div
              key="view-settings"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              <Suspense fallback={<ViewLoadingFallback />}>
                <SettingsPanel
                  settings={settings}
                  customBgImage={customBgImage}
                  transactions={transactions}
                  debtors={debtors}
                  expenses={expenses}
                  shiftClosings={shiftClosings}
                  alerts={alerts}
                  coffeeOrdersCount={coffeeOrders.length}
                  activeStationsCount={
                    stations.filter((s) => s.status !== 'idle').length
                  }
                  unreadAlertsCount={unreadAlertsCount}
                  localDeviceId={localDeviceId}
                  localDeviceLabel={localDeviceLabel}
                  initialTab={settingsInitialTab}
                  onChangeDeviceLabel={handleChangeDeviceLabel}
                  onPreviewSettings={handlePreviewSettings}
                  onSaveSettings={handleSaveSettings}
                  onUploadCustomBgImage={handleUploadCustomBgImage}
                  onRemoveCustomBgImage={handleRemoveCustomBgImage}
                  onExportBackup={handleExportJsonBackup}
                  onRestoreBackup={handleRestoreJsonBackup}
                  onDeleteTransaction={handleDeleteTransaction}
                  onUpdateTransaction={handleUpdateTransaction}
                  onAddDebtor={handleAddDebtor}
                  onEditDebtor={handleEditDebtor}
                  onSettleDebtor={handleSettleDebtor}
                  onDeleteDebtor={handleDeleteDebtor}
                  onImportDebtors={handleImportDebtors}
                  sharedAiEvents={sharedAiEvents}
                  onSyncAllDebtorsToShared={handleSyncAllDebtorsToShared}
                  onEmitSharedAiEvent={emitSharedAiEvent}
                  revenueOverrides={dailyRevenueOverrides}
                  onSaveRevenueOverride={handleSaveDailyRevenueOverride}
                  onAddExpense={handleAddExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onAddShiftClosing={handleAddShiftClosing}
                  onDeleteShiftClosing={handleDeleteShiftClosing}
                  onDeleteAlert={handleDeleteAlert}
                  onClearAllAlerts={handleClearAllAlerts}
                  onMarkAlertsRead={handleMarkAlertsRead}
                  onBackToConsoles={() => setActiveView('main')}
                  onLockManager={() => {
                    setManagerUnlocked(false);
                    setActiveView('main');
                  }}
                  networkDiagnostics={networkDiagnostics}
                  isSignedIn={Boolean(uid)}
                  userEmail={user?.email ?? null}
                  isLinkedToOther={Boolean(linkedShopId && uid && linkedShopId !== uid)}
                  liteMode={liteMode}
                  onToggleLiteMode={toggleLiteMode}
                  keepAwake={keepAwake}
                  keepAwakeSupported={keepAwakeSupported}
                  onToggleKeepAwake={toggleKeepAwake}
                  lastBackupAt={lastBackupAt}
                  onOpenSyncModal={() => setShowSyncModal(true)}
                  onSignIn={handleSignIn}
                />
              </Suspense>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <Suspense fallback={null}>
        {checkoutReq ? (
          <CheckoutModal
            request={checkoutReq}
            settings={settings}
            customers={customers}
            onClose={() => setCheckoutReq(null)}
            onConfirmPayment={handleConfirmPayment}
            onConfirmDebtor={handleConfirmDebtorFromStation}
            onConfirmSplitPayment={handleConfirmSplitPayment}
          />
        ) : null}

        {showToolsModal ? (
          <ToolsHubModal
            open={showToolsModal}
            onClose={() => setShowToolsModal(false)}
            settings={settings}
            stations={stations}
            nowMs={nowMs}
            waitlist={waitlist}
            customers={customers}
            tournaments={tournaments}
            onAddWaitlist={handleAddWaitlist}
            onDeleteWaitlist={handleDeleteWaitlist}
            onSeatWaitlist={handleSeatWaitlist}
            onSaveCustomer={handleAddCustomer}
            onUpdateCustomer={handleUpdateCustomer}
            onDeleteCustomer={handleDeleteCustomer}
            onUpdateLoyaltyTarget={async (hours) => {
              await handleSaveSettings({ ...settings, loyaltyHoursTarget: hours });
            }}
            onCreateTournament={handleCreateTournament}
            onUpdateTournament={handleUpdateTournament}
            onDeleteTournament={handleDeleteTournament}
          />
        ) : null}

        {buffetModalStationNumber ? (
          <StationBuffetModal
            station={
              stations.find((s) => s.stationNumber === buffetModalStationNumber) ?? null
            }
            catalog={buffetCatalog}
            settings={settings}
            onClose={() => setBuffetModalStationNumber(null)}
            onAttachItemsToStation={handleAttachSelectedBuffetItems}
            onOpenFullBuffetPage={(stNum) => {
              setSelectedBuffetStation(stNum);
              setActiveView('buffet');
            }}
          />
        ) : null}

        {transferSourceStationNumber ? (
          <TransferStationModal
            sourceStation={
              stations.find(
                (s) => s.stationNumber === transferSourceStationNumber,
              ) ?? null
            }
            stations={stations}
            nowMs={nowMs}
            settings={settings}
            onClose={handleCloseTransferModal}
            onConfirmTransfer={handleTransferStation}
          />
        ) : null}

        {managerAuthPrompt ? (
          <ManagerAuthModal
            open={Boolean(managerAuthPrompt)}
            title={managerAuthPrompt.title || 'احراز هویت مدیر'}
            settings={settings}
            onSuccess={() => {
              const pending = managerAuthPrompt;
              setManagerAuthPrompt(null);
              if (!pending) return;
              if (pending.action === 'settings') {
                setManagerUnlocked(true);
                setSettingsInitialTab(pending.targetTab || 'general');
                setActiveView('settings');
                if (pending.targetTab === 'alerts') {
                  setUnreadAlertsCount(0);
                }
              } else if (pending.action === 'signout') {
                void executeSignOut();
              }
            }}
            onClose={() => setManagerAuthPrompt(null)}
          />
        ) : null}

        {showSyncModal ? (
          <SyncModal
            open={showSyncModal}
            onClose={() => setShowSyncModal(false)}
            userEmail={user?.email ?? null}
            userUid={uid}
            linkedShopId={linkedShopId}
            coOwnerEmail={settings.coOwnerEmail}
            themeColor={accent}
            authBusy={authBusy}
            isOnline={isOnline}
            liteMode={liteMode}
            onToggleLiteMode={toggleLiteMode}
            onSignIn={handleSignIn}
            onSaveCoOwnerEmail={async (email) => {
              await handleSaveSettings({ ...settings, coOwnerEmail: email });
            }}
            onLinkShopId={handleLinkShopId}
          />
        ) : null}

        {showAiModal ? (
          <div
            className="fixed inset-0 z-[75] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/60 backdrop-blur-md"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowAiModal(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setShowAiModal(false);
            }}
            role="dialog"
            aria-modal="true"
            aria-label="دستیار هوش مصنوعی"
          >
            <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl border border-white/30 dark:border-white/20 bg-white/80 dark:bg-[#0b1220]/88 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.45),0_0_40px_rgba(14,165,233,0.18)] p-3 sm:p-5">
              <AiAssistantPanel
                debtors={debtors}
                transactions={transactions}
                expenses={expenses}
                dailyCostPerConsole={settings.dailyCostPerConsole}
                revenueOverrides={dailyRevenueOverrides}
                activeStationsCount={stations.filter((s) => s.status !== 'idle').length}
                sharedEvents={sharedAiEvents}
                themeColor={accent}
                isSignedIn={Boolean(uid)}
                isOnline={isOnline}
                isRefreshingData={aiRefreshing}
                lastSyncedLabel={aiLastSyncedLabel}
                onMoodChange={setAiMood}
                onRefreshAllData={handleRefreshAllAndSyncShared}
                onClose={() => {
                  setShowAiModal(false);
                  setAiMood(isOnline ? 'idle' : 'error');
                }}
                onAddDebtor={handleAddDebtor}
                onEditDebtor={handleEditDebtor}
                onSettleDebtor={handleSettleDebtor}
                onSyncAllDebtorsToShared={handleSyncAllDebtorsToShared}
                onEmitSharedAiEvent={emitSharedAiEvent}
              />
            </div>
          </div>
        ) : null}
      </Suspense>

      {activeView !== 'settings' ? (
        <BuffetFloatingCart
          items={buffetCartItems}
          stations={stations}
          settings={settings}
          selectedStation={selectedBuffetStation}
          onSelectStation={setSelectedBuffetStation}
          onUpdateQty={handleUpdateCartQty}
          onClearCart={handleClearBuffetCart}
          onAttachToStation={handleAttachBuffetToStation}
          onDirectCheckout={handleDirectBuffetCheckout}
          onCreateCoffeeOrder={handleCreateCoffeeOrderFromCart}
        />
      ) : null}

      {authError || !isOnline ? (
        <div className="fixed bottom-3 left-3 z-[70] flex flex-col items-start gap-2 max-w-[min(92vw,420px)]">
          {authError ? (
            <div
              role="alert"
              className="inline-flex items-center gap-2 rounded-xl border border-rose-500/60 bg-rose-950/95 text-rose-100 px-3 py-2 text-[11px] font-semibold shadow-lg"
            >
              <span>{authError}</span>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                aria-label="بستن پیام خطا"
                className="p-0.5 rounded hover:bg-rose-800/70 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : null}
          {!isOnline ? (
            <button
              type="button"
              onClick={() => requestOpenSettings('network')}
              role="status"
              className="inline-flex items-center gap-2 rounded-xl border border-rose-500/60 bg-rose-950/95 hover:bg-rose-900 text-rose-100 px-3 py-2 text-[11px] font-semibold shadow-lg cursor-pointer transition-colors"
            >
              <WifiOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>آفلاین (ذخیره محلی) — تغییرات پس از اتصال خودکار همگام می‌شوند</span>
            </button>
          ) : null}
        </div>
      ) : null}

      <datalist id="mrfifa-customers-list">
        {customers.map((c) => (
          <option key={c.id} value={c.name} />
        ))}
      </datalist>
    </div>
    </MotionConfig>
  );
}
