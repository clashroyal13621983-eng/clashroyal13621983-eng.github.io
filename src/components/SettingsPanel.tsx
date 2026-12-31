import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bell,
  Bot,
  Calculator,
  Check,
  Clock,
  CreditCard,
  Database,
  DollarSign,
  Download,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  Megaphone,
  Monitor,
  Moon,
  Palette,
  Save,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  Type,
  Upload,
  Users,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  ACCENT_COLOR_PRESETS,
  BACKGROUND_COLOR_PRESETS,
  BRAND_COLOR_PRESETS,
  BRAND_FONT_OPTIONS,
  BRAND_SIZE_OPTIONS,
  DEFAULT_STATION_COLORS,
  ROUNDING_STEP_OPTIONS,
  SCHEMA_LIMITS,
  SHOP_ICON_PATH,
  STATION_ACCENT_SWATCHES,
  STATION_TITLE_SIZE_OPTIONS,
  SURFACE_THEMES,
  UI_FONT_EN_OPTIONS,
  UI_FONT_FA_OPTIONS,
  formatCardNumber,
  type ActivityAlert,
  type BackgroundId,
  type BankCardConfig,
  type BrandFontId,
  type BrandSizeId,
  type ColorMode,
  type DailyRevenueOverrideEntry,
  type DailyRevenueOverridesMap,
  type DebtorRecord,
  type ExpenseCategory,
  type ExpenseRecord,
  type VoiceGender,
  type VoiceRepeatMode,
  type PaymentMethod,
  type PosMode,
  type RoundingStep,
  type SharedAiEventRecord,
  type ShiftClosingRecord,
  type ShopSettings,
  type StationColorMap,
  type StationTitleSizeId,
  type SurfaceThemeId,
  type TransactionRecord,
  type UiFontEnId,
  type UiFontFaId,
} from '../types/gamenet';
import { formatToman, toEnglishDigits } from '../utils/jalali';
import {
  parseAndSanitizeBackupFile,
  type LastBackupRecord,
  type PersistedAppData,
} from '../utils/localPersistence';
import { testPosConnection } from '../utils/posTerminal';
import {
  clearRegisteredBiometric,
  getLocalPinHash,
  hashPinCode,
  hasRegisteredBiometric,
  isPlatformBiometricAvailable,
  isValidPinFormat,
  registerBiometricCredential,
  setLocalPinHash,
  verifyPinCode,
} from '../utils/securityLock';
import {
  announceVoiceTest,
  getAvailableSystemVoices,
  getPersianVoiceInfo,
  playEndAlarm,
} from '../utils/sound';
import { loadAllFontPreviews } from '../utils/fontLoader';
import { getContrastTextColor, hexToRgba } from '../utils/theme';
import type { NetworkDiagnosticsState } from '../hooks/useNetworkDiagnostics';
import { AlertsPanel } from './AlertsPanel';
import { CashboxPanel } from './CashboxPanel';
import { DebtorsPanel } from './DebtorsPanel';
import { DebtorSyncCard } from './DebtorSyncCard';

const ReportsPanel = lazy(() =>
  import('./ReportsPanel').then((m) => ({ default: m.ReportsPanel })),
);
const NetworkStatusPanel = lazy(() =>
  import('./NetworkStatusPanel').then((m) => ({ default: m.NetworkStatusPanel })),
);
const AiAssistantPanel = lazy(() =>
  import('./AiAssistantPanel').then((m) => ({ default: m.AiAssistantPanel })),
);

export type SettingsTabId =
  | 'general'
  | 'debtors'
  | 'ai'
  | 'cashbox'
  | 'reports'
  | 'alerts'
  | 'network';

interface SettingsPanelProps {
  settings: ShopSettings;
  customBgImage: string;
  transactions: TransactionRecord[];
  debtors: DebtorRecord[];
  expenses: ExpenseRecord[];
  shiftClosings: ShiftClosingRecord[];
  alerts: ActivityAlert[];
  coffeeOrdersCount: number;
  activeStationsCount: number;
  unreadAlertsCount: number;
  localDeviceId: string;
  localDeviceLabel: string;
  initialTab?: SettingsTabId;
  onChangeDeviceLabel: (label: string) => void;
  onPreviewSettings?: (next: ShopSettings) => void;
  onSaveSettings: (next: ShopSettings) => Promise<void>;
  onUploadCustomBgImage: (dataUrl: string) => void;
  onRemoveCustomBgImage: () => void;
  onExportBackup: () => string;
  onRestoreBackup: (data: PersistedAppData) => Promise<void>;
  onDeleteTransaction: (txId: string) => Promise<void>;
  onUpdateTransaction?: (
    txId: string,
    updates: {
      amount: number;
      posRef: string;
      cardId: string;
      cardLabel: string;
      note: string;
    },
  ) => Promise<void>;
  onAddDebtor: (params: {
    firstName: string;
    lastName: string;
    phone: string;
    amount: number;
    stationNumber: 0 | 1 | 2 | 3 | 4;
    durationSeconds?: number;
    jalaliDate?: string;
    jalaliTime?: string;
    note: string;
  }) => Promise<void>;
  onEditDebtor?: (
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
  ) => Promise<void>;
  onSettleDebtor: (
    debtor: DebtorRecord,
    paidAmount: number,
    method: PaymentMethod,
    posRef?: string,
    cardId?: string,
  ) => Promise<void>;
  onDeleteDebtor: (debtorId: string) => Promise<void>;
  onImportDebtors?: (debtors: DebtorRecord[]) => Promise<void>;
  sharedAiEvents?: SharedAiEventRecord[];
  onSyncAllDebtorsToShared?: () => Promise<number>;
  onEmitSharedAiEvent?: (type: string, payload: Record<string, unknown>) => Promise<void>;
  revenueOverrides?: DailyRevenueOverridesMap;
  onSaveRevenueOverride?: (
    dateKey: string,
    entry: DailyRevenueOverrideEntry,
  ) => Promise<void>;
  onAddExpense?: (params: {
    title: string;
    category: ExpenseCategory;
    amount: number;
    paymentMethod: PaymentMethod;
    note: string;
  }) => Promise<void>;
  onDeleteExpense?: (expenseId: string) => Promise<void>;
  onAddShiftClosing?: (
    params: Omit<ShiftClosingRecord, 'id' | 'jalaliDate' | 'jalaliTime' | 'createdAtMs'>,
  ) => Promise<void>;
  onDeleteShiftClosing?: (shiftId: string) => Promise<void>;
  onDeleteAlert: (alertId: string) => Promise<void>;
  onClearAllAlerts: () => Promise<void>;
  onMarkAlertsRead: () => void;
  onBackToConsoles: () => void;
  onLockManager?: () => void;
  networkDiagnostics?: NetworkDiagnosticsState;
  isSignedIn?: boolean;
  userEmail?: string | null;
  isLinkedToOther?: boolean;
  liteMode?: boolean;
  onToggleLiteMode?: () => void;
  keepAwake?: boolean;
  keepAwakeSupported?: boolean;
  onToggleKeepAwake?: () => void;
  lastBackupAt?: LastBackupRecord | null;
  onOpenSyncModal?: () => void;
  onSignIn?: () => Promise<void>;
}

async function compressBgImageFile(file: File): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('خواندن فایل تصویر ناموفق بود.'));
    reader.readAsDataURL(file);
  });

  if (file.size <= 350 * 1024) {
    return rawUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxW = 1920;
      const maxH = 1080;
      const scale = Math.min(1, maxW / img.width, maxH / img.height);
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.84));
    };
    img.onerror = () => resolve(rawUrl);
    img.src = rawUrl;
  });
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  customBgImage,
  transactions,
  debtors,
  expenses,
  shiftClosings,
  alerts,
  coffeeOrdersCount,
  activeStationsCount,
  unreadAlertsCount,
  localDeviceId,
  localDeviceLabel,
  initialTab = 'general',
  onChangeDeviceLabel,
  onPreviewSettings,
  onSaveSettings,
  onUploadCustomBgImage,
  onRemoveCustomBgImage,
  onExportBackup,
  onRestoreBackup,
  onDeleteTransaction,
  onUpdateTransaction,
  onAddDebtor,
  onEditDebtor,
  onSettleDebtor,
  onDeleteDebtor,
  onImportDebtors,
  sharedAiEvents = [],
  onSyncAllDebtorsToShared,
  onEmitSharedAiEvent,
  revenueOverrides,
  onSaveRevenueOverride,
  onDeleteAlert,
  onClearAllAlerts,
  onMarkAlertsRead,
  onBackToConsoles,
  onLockManager,
  networkDiagnostics,
  isSignedIn = false,
  userEmail = null,
  isLinkedToOther = false,
  liteMode = false,
  onToggleLiteMode,
  keepAwake = false,
  keepAwakeSupported = false,
  onToggleKeepAwake,
  lastBackupAt = null,
  onOpenSyncModal,
  onSignIn,
}) => {
  const [sectionTab, setSectionTab] = useState<SettingsTabId>(initialTab);

  useEffect(() => {
    setSectionTab(initialTab);
  }, [initialTab]);
  const [rate2, setRate2] = useState(String(settings.rate2Controllers));
  const [rate3, setRate3] = useState(String(settings.rate3Controllers));
  const [rate4, setRate4] = useState(String(settings.rate4Controllers));
  const [overtimeRate, setOvertimeRate] = useState(
    String(settings.overtimeRatePerHour ?? 0),
  );
  const [extraRoundPrice, setExtraRoundPrice] = useState(
    String(settings.extraRoundPrice ?? 30000),
  );
  const [coPlayerRate, setCoPlayerRate] = useState(
    String(settings.coPlayerRatePerHour ?? 30000),
  );
  const [roundingStep, setRoundingStep] = useState<RoundingStep>(
    settings.roundingStep ?? 5000,
  );
  const [dailyCost, setDailyCost] = useState(String(settings.dailyCostPerConsole));
  const [posMode, setPosMode] = useState<PosMode>(settings.posMode);
  const [posEndpoint, setPosEndpoint] = useState(settings.posEndpoint);
  const [soundEnabled, setSoundEnabled] = useState(settings.soundEnabled);
  const [voiceAlertsEnabled, setVoiceAlertsEnabled] = useState(
    settings.voiceAlertsEnabled ?? true,
  );
  const [voiceGender, setVoiceGender] = useState<VoiceGender>(
    settings.voiceGender === 'female' ? 'female' : 'male',
  );
  const [voiceName, setVoiceName] = useState<string>(settings.voiceName || '');
  const [voiceRepeatMode, setVoiceRepeatMode] = useState<VoiceRepeatMode>(
    settings.voiceRepeatMode === 'alarm' ? 'alarm' : 'once',
  );
  const [systemVoices, setSystemVoices] = useState(() =>
    getAvailableSystemVoices(),
  );
  const [voiceInfo, setVoiceInfo] = useState(() =>
    getPersianVoiceInfo({
      gender: settings.voiceGender === 'female' ? 'female' : 'male',
      voiceName: settings.voiceName || '',
      repeatMode: settings.voiceRepeatMode === 'alarm' ? 'alarm' : 'once',
    }),
  );
  const [themeColor, setThemeColor] = useState(settings.themeColor);
  const [surfaceTheme, setSurfaceTheme] = useState<SurfaceThemeId>(
    settings.surfaceTheme,
  );
  const [backgroundId, setBackgroundId] = useState<BackgroundId>(
    settings.backgroundId,
  );
  const [bgColor, setBgColor] = useState<string>(settings.bgColor || '#080d14');
  const [bgHexDraft, setBgHexDraft] = useState<string>(settings.bgColor || '#080d14');
  const [bgUploadError, setBgUploadError] = useState<string>('');
  const bgSaveTimerRef = useRef<number | null>(null);
  const [brandColor, setBrandColor] = useState(settings.brandColor);
  const [brandFont, setBrandFont] = useState<BrandFontId>(settings.brandFont);
  const [brandSize, setBrandSize] = useState<BrandSizeId>(settings.brandSize);
  const [uiFontFa, setUiFontFa] = useState<UiFontFaId>(settings.uiFontFa);
  const [uiFontEn, setUiFontEn] = useState<UiFontEnId>(settings.uiFontEn);
  const [colorMode, setColorMode] = useState<ColorMode>(settings.colorMode ?? 'dark');
  const [stationColors, setStationColors] = useState<StationColorMap>(
    settings.stationColors || DEFAULT_STATION_COLORS,
  );
  const [stationTitleSize, setStationTitleSize] = useState<StationTitleSizeId>(
    settings.stationTitleSize || 'lg',
  );
  const [bankCards, setBankCards] = useState<BankCardConfig[]>(
    settings.bankCards || [],
  );
  const [newCardLabel, setNewCardLabel] = useState('');
  const [newCardNumber, setNewCardNumber] = useState('');
  const [cardError, setCardError] = useState('');
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editCardLabel, setEditCardLabel] = useState('');
  const [editCardNumber, setEditCardNumber] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [posTesting, setPosTesting] = useState(false);
  const [posTestResult, setPosTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [backupRestoring, setBackupRestoring] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pinSaving, setPinSaving] = useState(false);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioRegistered, setBioRegistered] = useState(() => hasRegisteredBiometric());

  useEffect(() => {
    if (sectionTab === 'general') {
      loadAllFontPreviews();
    }
  }, [sectionTab]);

  useEffect(() => {
    let active = true;
    void isPlatformBiometricAvailable().then((ok) => {
      if (active) setBioAvailable(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const syncVoiceInfo = () => {
      setSystemVoices(getAvailableSystemVoices());
      setVoiceInfo(
        getPersianVoiceInfo({
          gender: voiceGender,
          voiceName,
          repeatMode: voiceRepeatMode,
        }),
      );
    };
    syncVoiceInfo();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.addEventListener?.('voiceschanged', syncVoiceInfo);
        return () => {
          window.speechSynthesis.removeEventListener?.('voiceschanged', syncVoiceInfo);
        };
      } catch {
        // Ignore unsupported listener APIs
      }
    }
    return undefined;
  }, [voiceGender, voiceName, voiceRepeatMode]);

  useEffect(() => {
    setRate2(String(settings.rate2Controllers));
    setRate3(String(settings.rate3Controllers));
    setRate4(String(settings.rate4Controllers));
    setOvertimeRate(String(settings.overtimeRatePerHour ?? 0));
    setExtraRoundPrice(String(settings.extraRoundPrice ?? 30000));
    setCoPlayerRate(String(settings.coPlayerRatePerHour ?? 30000));
    setRoundingStep(settings.roundingStep ?? 5000);
    setDailyCost(String(settings.dailyCostPerConsole));
    setPosMode(settings.posMode);
    setPosEndpoint(settings.posEndpoint);
    setSoundEnabled(settings.soundEnabled);
    setVoiceAlertsEnabled(settings.voiceAlertsEnabled ?? true);
    setVoiceGender(settings.voiceGender === 'female' ? 'female' : 'male');
    setVoiceName(settings.voiceName || '');
    setVoiceRepeatMode(settings.voiceRepeatMode === 'alarm' ? 'alarm' : 'once');
    setThemeColor(settings.themeColor);
    setSurfaceTheme(settings.surfaceTheme);
    setBackgroundId(settings.backgroundId);
    const resolvedColor = settings.bgColor || '#080d14';
    setBgColor(resolvedColor);
    setBgHexDraft(resolvedColor);
    setBrandColor(settings.brandColor);
    setBrandFont(settings.brandFont);
    setBrandSize(settings.brandSize);
    setUiFontFa(settings.uiFontFa);
    setUiFontEn(settings.uiFontEn);
    setColorMode(settings.colorMode ?? 'dark');
    setStationColors(settings.stationColors || DEFAULT_STATION_COLORS);
    setStationTitleSize(settings.stationTitleSize || 'lg');
    setBankCards(settings.bankCards || []);
  }, [settings]);

  useEffect(() => {
    return () => {
      if (bgSaveTimerRef.current !== null) {
        window.clearTimeout(bgSaveTimerRef.current);
      }
    };
  }, []);

  const parseNum = (val: string, max: number) =>
    Math.max(
      0,
      Math.min(max, Number(toEnglishDigits(val).replace(/[^\d]/g, '')) || 0),
    );

  const buildCurrentSettings = (overrides?: Partial<ShopSettings>): ShopSettings => ({
    rate2Controllers: parseNum(rate2, SCHEMA_LIMITS.MAX_RATE),
    rate3Controllers: parseNum(rate3, SCHEMA_LIMITS.MAX_RATE),
    rate4Controllers: parseNum(rate4, SCHEMA_LIMITS.MAX_RATE),
    overtimeRatePerHour: parseNum(overtimeRate, SCHEMA_LIMITS.MAX_RATE),
    extraRoundPrice: parseNum(extraRoundPrice, SCHEMA_LIMITS.MAX_RATE),
    coPlayerRatePerHour: parseNum(coPlayerRate, SCHEMA_LIMITS.MAX_RATE),
    roundingStep,
    dailyCostPerConsole: parseNum(dailyCost, SCHEMA_LIMITS.MAX_RATE),
    posMode,
    posEndpoint: posEndpoint.trim().slice(0, SCHEMA_LIMITS.POS_ENDPOINT_MAX),
    soundEnabled,
    voiceAlertsEnabled,
    voiceGender,
    voiceName,
    voiceRepeatMode,
    themeColor,
    surfaceTheme,
    backgroundId,
    bgColor,
    brandColor,
    brandFont,
    brandSize,
    uiFontFa,
    uiFontEn,
    coOwnerEmail: settings.coOwnerEmail || '',
    tamperAlertsEnabled: settings.tamperAlertsEnabled ?? true,
    colorMode,
    statsPinHash: settings.statsPinHash || '',
    loyaltyHoursTarget: settings.loyaltyHoursTarget ?? 10,
    stationColors,
    stationTitleSize,
    bankCards,
    debtorSyncEnabled: settings.debtorSyncEnabled ?? false,
    debtorWebhookUrl: settings.debtorWebhookUrl || '',
    ...overrides,
  });

  useEffect(() => {
    setSectionTab(initialTab);
    if (initialTab === 'alerts') {
      onMarkAlertsRead();
    }
  }, [initialTab, onMarkAlertsRead]);

  const handleInstantUpdate = async (overrides: Partial<ShopSettings>) => {
    if (overrides.backgroundId) setBackgroundId(overrides.backgroundId);
    if (overrides.bgColor) {
      setBgColor(overrides.bgColor);
      setBgHexDraft(overrides.bgColor);
    }
    if (overrides.brandColor) setBrandColor(overrides.brandColor);
    if (overrides.brandFont) setBrandFont(overrides.brandFont);
    if (overrides.brandSize) setBrandSize(overrides.brandSize);
    if (overrides.uiFontFa) setUiFontFa(overrides.uiFontFa);
    if (overrides.uiFontEn) setUiFontEn(overrides.uiFontEn);
    if (overrides.roundingStep) setRoundingStep(overrides.roundingStep);
    if (overrides.colorMode) setColorMode(overrides.colorMode);
    if (overrides.stationColors) setStationColors(overrides.stationColors);
    if (overrides.stationTitleSize) setStationTitleSize(overrides.stationTitleSize);
    if (overrides.bankCards) setBankCards(overrides.bankCards);
    if (typeof overrides.voiceAlertsEnabled === 'boolean') {
      setVoiceAlertsEnabled(overrides.voiceAlertsEnabled);
    }
    if (overrides.voiceGender) {
      setVoiceGender(overrides.voiceGender);
    }
    if (typeof overrides.voiceName === 'string') {
      setVoiceName(overrides.voiceName);
    }
    if (overrides.voiceRepeatMode) {
      setVoiceRepeatMode(overrides.voiceRepeatMode);
    }
    await onSaveSettings(buildCurrentSettings(overrides));
  };

  const handleLiveBgColorChange = (rawColor: string, immediatePersist = false) => {
    const clean = rawColor.trim();
    setBgHexDraft(clean);
    if (!/^#[0-9a-fA-F]{6}$/.test(clean) && !/^#[0-9a-fA-F]{3}$/.test(clean)) {
      return;
    }
    setBgColor(clean);
    setBackgroundId('solid-color');
    const next = buildCurrentSettings({
      backgroundId: 'solid-color',
      bgColor: clean,
    });
    onPreviewSettings?.(next);

    if (bgSaveTimerRef.current !== null) {
      window.clearTimeout(bgSaveTimerRef.current);
      bgSaveTimerRef.current = null;
    }

    if (immediatePersist) {
      void onSaveSettings(next);
    } else {
      bgSaveTimerRef.current = window.setTimeout(() => {
        void onSaveSettings(next);
      }, 380);
    }
  };

  const handleCustomBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setBgUploadError('لطفاً فقط فایل تصویر (JPG, PNG, WEBP) انتخاب کنید.');
      return;
    }
    setBgUploadError('');
    try {
      const dataUrl = await compressBgImageFile(file);
      onUploadCustomBgImage(dataUrl);
      await handleInstantUpdate({ backgroundId: 'custom-image' });
    } catch {
      setBgUploadError('خطا در بارگذاری تصویر پس‌زمینه.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(buildCurrentSettings());
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const accentFg = getContrastTextColor(themeColor);
  const openDebtorsCount = debtors.filter((d) => d.status !== 'paid').length;
  const activeFontClass =
    BRAND_FONT_OPTIONS.find((f) => f.id === brandFont)?.className ||
    'font-brand-orbitron';
  const activeSizeClass =
    BRAND_SIZE_OPTIONS.find((s) => s.id === brandSize)?.className ||
    'text-3xl sm:text-5xl';

  const glassCard =
    'bg-white/18 dark:bg-[#0f1724]/18 glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl';
  const glassInner =
    'bg-white/40 dark:bg-black/35 border border-white/35 dark:border-white/15 rounded-xl';
  const glassInput =
    'bg-white/55 dark:bg-black/45 border border-white/40 dark:border-white/15 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 dark:focus:border-white/40 transition-colors';

  return (
    <div className="space-y-4 sm:space-y-6 max-w-5xl mx-auto w-full min-w-0">
      {/* Settings Header & Sub-Navigation */}
      <div className={`${glassCard} p-3 sm:p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 min-w-0`}>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
          <button
            type="button"
            onClick={() => setSectionTab('general')}
            style={
              sectionTab === 'general'
                ? { backgroundColor: themeColor, color: accentFg }
                : undefined
            }
            className={`min-w-0 inline-flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-sm font-semibold transition-all active:scale-95 cursor-pointer ${
              sectionTab === 'general'
                ? 'shadow-sm'
                : 'bg-slate-200/70 dark:bg-black/35 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-300/75 dark:border-white/10'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">نرخ، پوز و ظاهر</span>
          </button>

          <button
            type="button"
            onClick={() => setSectionTab('debtors')}
            style={
              sectionTab === 'debtors'
                ? { backgroundColor: themeColor, color: accentFg }
                : undefined
            }
            className={`min-w-0 inline-flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-sm font-semibold transition-all active:scale-95 cursor-pointer ${
              sectionTab === 'debtors'
                ? 'shadow-sm'
                : 'bg-slate-200/70 dark:bg-black/35 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-300/75 dark:border-white/10'
            }`}
          >
            <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">
              بدهکاران مغازه
              {openDebtorsCount > 0 ? (
                <span className="font-digits mr-1">({openDebtorsCount})</span>
              ) : null}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSectionTab('ai')}
            style={
              sectionTab === 'ai'
                ? { backgroundColor: themeColor, color: accentFg }
                : undefined
            }
            className={`min-w-0 inline-flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-sm font-semibold transition-all active:scale-95 cursor-pointer ${
              sectionTab === 'ai'
                ? 'shadow-sm'
                : 'bg-slate-200/70 dark:bg-black/35 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-300/75 dark:border-white/10'
            }`}
          >
            <Bot className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 text-sky-500 dark:text-sky-300" />
            <span className="truncate">دستیار هوش مصنوعی</span>
          </button>

          <button
            type="button"
            onClick={() => setSectionTab('cashbox')}
            style={
              sectionTab === 'cashbox'
                ? { backgroundColor: themeColor, color: accentFg }
                : undefined
            }
            className={`min-w-0 inline-flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-sm font-semibold transition-all active:scale-95 cursor-pointer ${
              sectionTab === 'cashbox'
                ? 'shadow-sm'
                : 'bg-slate-200/70 dark:bg-black/35 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-300/75 dark:border-white/10'
            }`}
          >
            <Calculator className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">درآمد امروز از دستگاه‌ها</span>
          </button>

          <button
            type="button"
            onClick={() => setSectionTab('reports')}
            style={
              sectionTab === 'reports'
                ? { backgroundColor: themeColor, color: accentFg }
                : undefined
            }
            className={`min-w-0 inline-flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-sm font-semibold transition-all active:scale-95 cursor-pointer ${
              sectionTab === 'reports'
                ? 'shadow-sm'
                : 'bg-slate-200/70 dark:bg-black/35 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-300/75 dark:border-white/10'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">گزارش و خروجی</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSectionTab('alerts');
              onMarkAlertsRead();
            }}
            style={
              sectionTab === 'alerts'
                ? { backgroundColor: themeColor, color: accentFg }
                : undefined
            }
            className={`min-w-0 inline-flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-sm font-semibold transition-all active:scale-95 cursor-pointer ${
              sectionTab === 'alerts'
                ? 'shadow-sm'
                : 'bg-slate-200/70 dark:bg-black/35 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-300/75 dark:border-white/10'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-500 dark:text-rose-400 shrink-0" />
            <span className="truncate">
              هشدار دستکاری
              {unreadAlertsCount > 0 ? (
                <span className="font-digits mr-1 px-1.5 py-0.5 rounded bg-rose-500 text-white text-[10px]">
                  {unreadAlertsCount}
                </span>
              ) : null}
            </span>
          </button>

          {networkDiagnostics ? (
            <button
              type="button"
              onClick={() => setSectionTab('network')}
              style={
                sectionTab === 'network'
                  ? { backgroundColor: themeColor, color: accentFg }
                  : undefined
              }
              className={`min-w-0 inline-flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-sm font-semibold transition-all active:scale-95 cursor-pointer ${
                sectionTab === 'network'
                  ? 'shadow-sm'
                  : 'bg-slate-200/70 dark:bg-black/35 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-300/75 dark:border-white/10'
              }`}
            >
              {networkDiagnostics.isOnline ? (
                <Wifi className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-500 dark:text-rose-400 shrink-0" />
              )}
              <span className="truncate">وضعیت شبکه</span>
              {!networkDiagnostics.isOnline ||
              networkDiagnostics.cloudState === 'error' ? (
                <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
              ) : networkDiagnostics.pendingChannelsCount > 0 ? (
                <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
              ) : sectionTab !== 'network' &&
                networkDiagnostics.cloudState === 'synced' ? (
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              ) : null}
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {onLockManager ? (
            <button
              type="button"
              onClick={onLockManager}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-bold text-rose-700 dark:text-rose-200 transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>قفل پنل مدیریت</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={onBackToConsoles}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-200/75 dark:bg-white/5 hover:bg-slate-300/80 dark:hover:bg-white/10 border border-slate-300/80 dark:border-white/15 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            <span>بازگشت به دستگاه‌ها</span>
          </button>
        </div>
      </div>

      {sectionTab === 'debtors' ? (
        <DebtorsPanel
          debtors={debtors}
          bankCards={bankCards}
          settings={settings}
          onImportDebtors={onImportDebtors}
          onOpenSyncSettings={() => setSectionTab('general')}
          onAddDebtor={onAddDebtor}
          onEditDebtor={onEditDebtor}
          onSettleDebtor={onSettleDebtor}
          onDeleteDebtor={onDeleteDebtor}
        />
      ) : null}

      {sectionTab === 'ai' ? (
        <Suspense
          fallback={
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-500 dark:text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>در حال بارگذاری دستیار هوش مصنوعی...</span>
            </div>
          }
        >
          <AiAssistantPanel
            debtors={debtors}
            transactions={transactions}
            expenses={expenses}
            dailyCostPerConsole={parseNum(dailyCost, SCHEMA_LIMITS.MAX_RATE)}
            revenueOverrides={revenueOverrides}
            activeStationsCount={activeStationsCount}
            sharedEvents={sharedAiEvents}
            themeColor={themeColor}
            isSignedIn={isSignedIn}
            onAddDebtor={onAddDebtor}
            onEditDebtor={onEditDebtor}
            onSettleDebtor={onSettleDebtor}
            onSyncAllDebtorsToShared={onSyncAllDebtorsToShared}
            onEmitSharedAiEvent={onEmitSharedAiEvent}
          />
        </Suspense>
      ) : null}

      {sectionTab === 'cashbox' ? (
        <CashboxPanel
          transactions={transactions}
          debtors={debtors}
          stationColors={stationColors}
          dailyCostPerConsole={parseNum(dailyCost, SCHEMA_LIMITS.MAX_RATE)}
          revenueOverrides={revenueOverrides}
          onSaveRevenueOverride={onSaveRevenueOverride}
        />
      ) : null}

      {sectionTab === 'reports' ? (
        <Suspense
          fallback={
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-500 dark:text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>در حال بارگذاری گزارش‌ها و نمودارها...</span>
            </div>
          }
        >
          <ReportsPanel
            transactions={transactions}
            settings={settings}
            onDeleteTransaction={onDeleteTransaction}
            onUpdateTransaction={onUpdateTransaction}
          />
        </Suspense>
      ) : null}

      {sectionTab === 'alerts' ? (
        <AlertsPanel
          alerts={alerts}
          settings={settings}
          localDeviceId={localDeviceId}
          localDeviceLabel={localDeviceLabel}
          onChangeDeviceLabel={onChangeDeviceLabel}
          onToggleTamperAlerts={(enabled) =>
            onSaveSettings(buildCurrentSettings({ tamperAlertsEnabled: enabled }))
          }
          onDeleteAlert={onDeleteAlert}
          onClearAllAlerts={onClearAllAlerts}
        />
      ) : null}

      {sectionTab === 'network' && networkDiagnostics ? (
        <Suspense
          fallback={
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-500 dark:text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>در حال بارگذاری وضعیت شبکه...</span>
            </div>
          }
        >
          <NetworkStatusPanel
            diagnostics={networkDiagnostics}
            isSignedIn={isSignedIn}
            userEmail={userEmail}
            isLinkedToOther={isLinkedToOther}
            localDeviceLabel={localDeviceLabel}
            themeColor={themeColor}
            liteMode={liteMode}
            onToggleLiteMode={onToggleLiteMode}
            onOpenSyncModal={onOpenSyncModal}
            onSignIn={onSignIn}
          />
        </Suspense>
      ) : null}

      {sectionTab === 'general' ? (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Dark / Light Mode Toggle Card */}
          <div className={`${glassCard} p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4`}>
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-slate-300/70 dark:border-white/15 bg-slate-100/85 dark:bg-black/40"
              >
                {colorMode === 'light' ? (
                  <Sun className="w-5 h-5 text-amber-500" />
                ) : (
                  <Moon className="w-5 h-5" style={{ color: themeColor }} />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  حالت نمایش (تاریک / روشن)
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  ظاهر کل نرم‌افزار را بین تم شب (Dark) و روز (Light) تغییر دهید
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/80 dark:bg-black/40 border border-slate-300/80 dark:border-white/10 rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => handleInstantUpdate({ colorMode: 'dark' })}
                style={
                  colorMode === 'dark'
                    ? { backgroundColor: themeColor, color: accentFg }
                    : undefined
                }
                className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all active:scale-95 cursor-pointer ${
                  colorMode === 'dark'
                    ? 'shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>حالت تاریک</span>
              </button>
              <button
                type="button"
                onClick={() => handleInstantUpdate({ colorMode: 'light' })}
                style={
                  colorMode === 'light'
                    ? { backgroundColor: themeColor, color: accentFg }
                    : undefined
                }
                className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all active:scale-95 cursor-pointer ${
                  colorMode === 'light'
                    ? 'shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>حالت روشن</span>
              </button>
            </div>
          </div>

          {/* Shop Header Brand Customizer */}
          <div className={`${glassCard} p-4 sm:p-5 space-y-5`}>
            <div className="flex items-center gap-2 border-b border-slate-200/80 dark:border-white/10 pb-3">
              <Type className="w-5 h-5" style={{ color: themeColor }} />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  تغییر رنگ، فونت و اندازه سرتیتر مغازه (mrfifa)
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  ظاهر نام مغازه و آیکون بالای صفحه را مطابق سلیقه خود تنظیم کنید
                </p>
              </div>
            </div>

            {/* Live Header Brand Preview */}
            <div className="rounded-xl bg-slate-900/90 dark:bg-black/45 border border-slate-300/50 dark:border-white/10 px-4 py-4 flex items-center justify-center gap-3.5 overflow-hidden">
              <img
                src={SHOP_ICON_PATH}
                alt="آیکون mrfifa"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-xl object-cover border border-white/20 shrink-0 shadow-lg"
              />
              <span
                className={`${activeFontClass} ${activeSizeClass} font-black tracking-[0.1em] uppercase leading-none whitespace-nowrap`}
                style={{
                  color: brandColor,
                  textShadow: `0 0 18px ${hexToRgba(brandColor, 0.45)}`,
                }}
              >
                mrfifa
              </span>
            </div>

            {/* Brand Title Color */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">رنگ سرتیتر مغازه</div>
              <div className="flex flex-wrap items-center gap-2">
                {BRAND_COLOR_PRESETS.map((preset) => {
                  const selected =
                    brandColor.toLowerCase() === preset.color.toLowerCase();
                  return (
                    <button
                      key={preset.color}
                      type="button"
                      onClick={() => handleInstantUpdate({ brandColor: preset.color })}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                        selected
                          ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white bg-slate-200 dark:bg-white/10 font-semibold'
                          : 'border-slate-300/75 dark:border-white/10 text-slate-700 dark:text-slate-300 bg-slate-100/80 dark:bg-black/30 hover:bg-white dark:hover:bg-white/5'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-slate-400/50 dark:border-white/25"
                        style={{ backgroundColor: preset.color }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}

                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-300/80 dark:border-white/15 bg-slate-100/80 dark:bg-black/40 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="color"
                    value={brandColor}
                    onChange={(e) =>
                      handleInstantUpdate({ brandColor: e.target.value })
                    }
                    className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
                  />
                  <span>رنگ دلخواه</span>
                  <span className="font-digits text-[11px] text-slate-500 dark:text-slate-400">
                    {brandColor}
                  </span>
                </label>
              </div>
            </div>

            {/* Brand Font Family */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">فونت سرتیتر مغازه</div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {BRAND_FONT_OPTIONS.map((font) => {
                  const selected = brandFont === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => handleInstantUpdate({ brandFont: font.id })}
                      style={
                        selected
                          ? {
                              borderColor: themeColor,
                              backgroundColor: hexToRgba(themeColor, 0.14),
                            }
                          : undefined
                      }
                      className={`p-3 rounded-xl border text-center transition-colors cursor-pointer ${
                        selected
                          ? 'text-slate-900 dark:text-white'
                          : 'border-slate-300/75 dark:border-white/10 text-slate-700 dark:text-slate-300 bg-slate-100/80 dark:bg-black/30 hover:bg-white dark:hover:bg-white/5'
                      }`}
                    >
                      <div
                        className={`${font.className} text-lg font-black tracking-wider uppercase`}
                        style={{
                          color:
                            selected && !(colorMode === 'light' && brandColor.toLowerCase() === '#ffffff')
                              ? brandColor
                              : undefined,
                        }}
                      >
                        mrfifa
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        {font.label}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Brand Font Size */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">اندازه فونت سرتیتر مغازه</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {BRAND_SIZE_OPTIONS.map((sz) => {
                  const selected = brandSize === sz.id;
                  return (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() => handleInstantUpdate({ brandSize: sz.id })}
                      style={
                        selected
                          ? { backgroundColor: themeColor, color: accentFg }
                          : undefined
                      }
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'border-transparent'
                          : 'border-slate-300/75 dark:border-white/10 text-slate-700 dark:text-slate-300 bg-slate-100/80 dark:bg-black/30 hover:bg-white dark:hover:bg-white/5'
                      }`}
                    >
                      {sz.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Global Persian & English Font Studio */}
          <div className={`${glassCard} p-4 sm:p-5 space-y-5`}>
            <div className="flex items-center gap-2 border-b border-slate-200/80 dark:border-white/10 pb-3">
              <Type className="w-5 h-5" style={{ color: themeColor }} />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  تغییر فونت تمام قسمت‌های برنامه و ستون‌ها (فارسی و انگلیسی)
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  با انتخاب هر فونت، نوشته ستون‌ها، ساعت‌ها، مبالغ، دکمه‌ها و تمام بخش‌های نرم‌افزار بلافاصله تغییر می‌کند
                </p>
              </div>
            </div>

            {/* Persian UI Font Grid (10 Fonts) */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                فونت نوشته‌های فارسی (کل برنامه و ستون‌ها — 10 فونت متنوع)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {UI_FONT_FA_OPTIONS.map((font) => {
                  const selected = uiFontFa === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => handleInstantUpdate({ uiFontFa: font.id })}
                      style={{
                        fontFamily: font.fontFamily,
                        ...(selected
                          ? {
                              borderColor: themeColor,
                              backgroundColor: hexToRgba(themeColor, 0.16),
                            }
                          : {}),
                      }}
                      className={`p-3 rounded-xl border text-right transition-colors cursor-pointer ${
                        selected
                          ? 'text-slate-900 dark:text-white'
                          : 'border-slate-300/75 dark:border-white/10 text-slate-800 dark:text-slate-200 bg-slate-100/80 dark:bg-black/35 hover:bg-white dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-sm font-bold truncate">
                          {font.label}
                        </span>
                        {selected ? (
                          <Check
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: themeColor }}
                          />
                        ) : null}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 truncate">
                        {font.sample}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* English / Numeric UI Font Grid (10 Fonts) */}
            <div className="space-y-2.5 pt-3 border-t border-slate-200/80 dark:border-white/10">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                فونت اعداد، شماره دستگاه‌ها و متون انگلیسی (کل برنامه و ستون‌ها — 10 فونت متنوع)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {UI_FONT_EN_OPTIONS.map((font) => {
                  const selected = uiFontEn === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => handleInstantUpdate({ uiFontEn: font.id })}
                      style={
                        selected
                          ? {
                              borderColor: themeColor,
                              backgroundColor: hexToRgba(themeColor, 0.16),
                            }
                          : undefined
                      }
                      className={`p-3 rounded-xl border text-right transition-colors cursor-pointer ${
                        selected
                          ? 'text-slate-900 dark:text-white'
                          : 'border-slate-300/75 dark:border-white/10 text-slate-800 dark:text-slate-200 bg-slate-100/80 dark:bg-black/35 hover:bg-white dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold truncate">
                          {font.label}
                        </span>
                        {selected ? (
                          <Check
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: themeColor }}
                          />
                        ) : null}
                      </div>
                      <div
                        dir="ltr"
                        className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1.5 truncate text-left tabular-nums"
                        style={{ fontFamily: font.fontFamily }}
                      >
                        {font.sample}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Static Background Color Picker & Optional Custom Image Upload */}
          <div className={`${glassCard} p-4 sm:p-5 space-y-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Palette className="w-5 h-5" style={{ color: themeColor }} />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    رنگ و تصویر پس‌زمینه ثابت (Static Background)
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    پس‌زمینه بدون انیمیشن و کاملاً ثابت است؛ هر رنگ دلخواه یا عکس ثابتی را انتخاب کنید تا فوراً روی کل برنامه (گوشی و کامپیوتر) اعمال شود
                  </p>
                </div>
              </div>
            </div>

            {/* 1. Solid Static Background Color Picker + Presets */}
            <div className={`${glassInner} p-3.5 sm:p-4 space-y-3`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  تک‌رنگ ثابت پس‌زمینه (Color Picker)
                </div>
                {backgroundId === 'solid-color' ? (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] font-bold"
                    style={{ color: colorMode === 'light' ? '#047857' : themeColor }}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>حالت تک‌رنگ فعال است</span>
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Interactive Color Picker + Editable Hex Code */}
                <label className="inline-flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-300/85 dark:border-white/20 bg-white/75 dark:bg-black/50 cursor-pointer shadow-sm">
                  <input
                    type="color"
                    aria-label="انتخابگر رنگ پس‌زمینه"
                    value={/^#[0-9a-fA-F]{6}$/.test(bgColor) ? bgColor : '#080d14'}
                    onChange={(e) => handleLiveBgColorChange(e.target.value, false)}
                    className="w-7 h-7 rounded-lg border-0 bg-transparent cursor-pointer shrink-0"
                  />
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    انتخاب رنگ دلخواه
                  </span>
                </label>

                <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/70 dark:bg-black/45">
                  <span className="text-[11px] text-slate-600 dark:text-slate-400">کد رنگ:</span>
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={9}
                    aria-label="کد هگز رنگ پس‌زمینه"
                    value={bgHexDraft}
                    onChange={(e) => handleLiveBgColorChange(e.target.value, false)}
                    placeholder="#080d14"
                    className="w-20 bg-transparent font-digits text-xs font-extrabold text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {BACKGROUND_COLOR_PRESETS.map((preset) => {
                  const selected =
                    backgroundId === 'solid-color' &&
                    bgColor.toLowerCase() === preset.color.toLowerCase();
                  return (
                    <button
                      key={preset.color}
                      type="button"
                      onClick={() => handleLiveBgColorChange(preset.color, true)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs transition-all cursor-pointer ${
                        selected
                          ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white bg-white/90 dark:bg-white/15 font-bold shadow-sm'
                          : 'border-slate-300/75 dark:border-white/15 text-slate-700 dark:text-slate-300 bg-white/50 dark:bg-black/35 hover:bg-white dark:hover:bg-white/10'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-md border border-slate-400/60 dark:border-white/30 shrink-0"
                        style={{ backgroundColor: preset.color }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Optional Custom Static Photo Upload */}
            <div className={`${glassInner} p-3.5 sm:p-4 space-y-3`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    آپلود عکس ثابت پس‌زمینه (اختیاری)
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    در صورت تمایل می‌توانید یک تصویر ثابت از گوشی یا کامپیوتر برای پس‌زمینه انتخاب کنید
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label
                    style={{ backgroundColor: themeColor, color: accentFg }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold shadow-sm hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>آپلود عکس پس‌زمینه</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleCustomBgUpload}
                      className="sr-only"
                    />
                  </label>

                  {customBgImage ? (
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveCustomBgImage();
                        if (backgroundId === 'custom-image') {
                          void handleInstantUpdate({ backgroundId: 'solid-color' });
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-bold text-rose-700 dark:text-rose-200 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف عکس</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {bgUploadError ? (
                <div className="text-xs text-rose-600 dark:text-rose-300 font-semibold">
                  {bgUploadError}
                </div>
              ) : null}

              {customBgImage ? (
                <button
                  type="button"
                  onClick={() => handleInstantUpdate({ backgroundId: 'custom-image' })}
                  className={`w-full sm:w-64 rounded-xl overflow-hidden border text-right transition-all cursor-pointer bg-slate-900 ${
                    backgroundId === 'custom-image'
                      ? 'border-slate-900 dark:border-white ring-1 ring-emerald-400'
                      : 'border-slate-300/75 dark:border-white/15 opacity-85 hover:opacity-100'
                  }`}
                >
                  <img
                    src={customBgImage}
                    alt="عکس پس‌زمینه آپلودشده"
                    className="w-full h-24 object-cover"
                  />
                  <div className="px-3 py-2 flex items-center justify-between gap-2 bg-white/95 dark:bg-[#0b111c]/95 text-xs font-semibold text-slate-900 dark:text-white">
                    <span>عکس آپلودشده شما (ثابت)</span>
                    {backgroundId === 'custom-image' ? (
                      <span
                        className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                        style={{ backgroundColor: themeColor, color: accentFg }}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    ) : null}
                  </div>
                </button>
              ) : null}
            </div>
          </div>

          {/* Theme & Color Customizer */}
          <div className={`${glassCard} p-4 sm:p-5 space-y-4`}>
            <div className="flex items-center gap-2 border-b border-slate-200/80 dark:border-white/10 pb-3">
              <Palette className="w-5 h-5" style={{ color: themeColor }} />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                شخصی‌سازی رنگ گزینه‌ها و پس‌زمینه پنل
              </h2>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">رنگ دکمه‌ها و گزینه‌های فعال</div>
              <div className="flex flex-wrap items-center gap-2.5">
                {ACCENT_COLOR_PRESETS.map((preset) => {
                  const selected =
                    themeColor.toLowerCase() === preset.color.toLowerCase();
                  return (
                    <button
                      key={preset.color}
                      type="button"
                      onClick={() => setThemeColor(preset.color)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                        selected
                          ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white bg-slate-200 dark:bg-white/10 font-semibold'
                          : 'border-slate-300/75 dark:border-white/10 text-slate-700 dark:text-slate-300 bg-slate-100/80 dark:bg-black/30 hover:bg-white dark:hover:bg-white/5'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-slate-400/50 dark:border-white/25"
                        style={{ backgroundColor: preset.color }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}

                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-300/80 dark:border-white/15 bg-slate-100/80 dark:bg-black/40 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="color"
                    value={themeColor}
                    onChange={(e) => setThemeColor(e.target.value)}
                    className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
                  />
                  <span>رنگ دلخواه</span>
                  <span className="font-digits text-[11px] text-slate-500 dark:text-slate-400">
                    {themeColor}
                  </span>
                </label>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">رنگ پس‌زمینه ستون‌ها و کارت‌ها</div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(Object.keys(SURFACE_THEMES) as SurfaceThemeId[]).map((id) => {
                  const item = SURFACE_THEMES[id];
                  const selected = surfaceTheme === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSurfaceTheme(id)}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                        selected
                          ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white bg-slate-200 dark:bg-white/10 font-semibold'
                          : 'border-slate-300/75 dark:border-white/10 text-slate-700 dark:text-slate-300 bg-slate-100/80 dark:bg-black/30 hover:bg-white dark:hover:bg-white/5'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded border border-slate-400/50 dark:border-white/20 shrink-0"
                        style={{ backgroundColor: colorMode === 'light' ? item.lightPageBg : item.pageBg }}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Per-Station Accent Colors & Station Title Font Size */}
          <div className={`${glassCard} p-4 sm:p-5 space-y-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Palette className="w-5 h-5" style={{ color: themeColor }} />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    رنگ‌بندی ستون هر دستگاه و اندازه عنوان
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    برای تشخیص سریع‌تر، هر دستگاه رنگ متمایز خود را دارد و اندازه تیتر بالای ستون قابل تنظیم است
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  void handleInstantUpdate({
                    stationColors: { ...DEFAULT_STATION_COLORS },
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-slate-200/80 dark:bg-white/5 hover:bg-slate-300 dark:hover:bg-white/10 border border-slate-300/80 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                بازگردانی رنگ‌های پیش‌فرض
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                اندازه فونت عدد بالای ستون (۱ تا ۴)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {STATION_TITLE_SIZE_OPTIONS.map((opt) => {
                  const selected = stationTitleSize === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        void handleInstantUpdate({ stationTitleSize: opt.id })
                      }
                      style={
                        selected
                          ? { backgroundColor: themeColor, color: accentFg }
                          : undefined
                      }
                      className={`py-2 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        selected
                          ? 'border-transparent shadow-sm'
                          : 'border-slate-300/75 dark:border-white/10 text-slate-700 dark:text-slate-300 bg-slate-100/80 dark:bg-black/30 hover:bg-white dark:hover:bg-white/5'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(['1', '2', '3', '4'] as const).map((key) => {
                const currentColor = (
                  stationColors[key] || DEFAULT_STATION_COLORS[key]
                ).toLowerCase();
                return (
                  <div
                    key={key}
                    className={`${glassInner} p-3 space-y-2.5`}
                    style={{ borderTopWidth: '3px', borderTopColor: currentColor }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-sm font-black"
                        style={{ color: currentColor }}
                      >
                        دستگاه شماره <span className="font-digits">{key}</span>
                      </span>
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="color"
                          aria-label={`رنگ دستگاه شماره ${key}`}
                          value={
                            /^#[0-9a-fA-F]{6}$/.test(currentColor)
                              ? currentColor
                              : DEFAULT_STATION_COLORS[key]
                          }
                          onChange={(e) => {
                            const nextColors = {
                              ...stationColors,
                              [key]: e.target.value.toLowerCase(),
                            };
                            void handleInstantUpdate({
                              stationColors: nextColors,
                            });
                          }}
                          className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {STATION_ACCENT_SWATCHES.map((swatch) => {
                        const isPick =
                          currentColor.toLowerCase() === swatch.color.toLowerCase();
                        return (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() => {
                              const nextColors = {
                                ...stationColors,
                                [key]: swatch.color,
                              };
                              void handleInstantUpdate({
                                stationColors: nextColors,
                              });
                            }}
                            title={swatch.label}
                            aria-label={`انتخاب رنگ ${swatch.label} برای دستگاه ${key}`}
                            className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                              isPick
                                ? 'scale-110 border-white ring-2 ring-white/50'
                                : 'border-black/20 hover:scale-110'
                            }`}
                            style={{ backgroundColor: swatch.color }}
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bank Cards Management (for Card-to-Card Payments & Reports) */}
          <div className={`${glassCard} p-4 sm:p-5 space-y-4`}>
            <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-violet-500 dark:text-violet-400" />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    مدیریت شماره کارت‌های بانکی (کارت به کارت)
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    تا ۱۰ کارت بانکی ثبت کنید تا در پرداخت کارت به کارت انتخاب شوند و جمع واریزی هر کارت در گزارش‌ها تفکیک شود
                  </p>
                </div>
              </div>
              <span className="font-digits text-xs text-slate-500 dark:text-slate-400">
                {bankCards.length}/10
              </span>
            </div>

            {bankCards.length > 0 ? (
              <div className="space-y-2">
                {bankCards.map((card) => {
                  const isEditing = editingCardId === card.id;
                  return (
                    <div
                      key={card.id}
                      className={`${glassInner} px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2`}
                    >
                      {isEditing ? (
                        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                          <input
                            type="text"
                            maxLength={40}
                            value={editCardLabel}
                            onChange={(e) => setEditCardLabel(e.target.value)}
                            placeholder="نام/عنوان کارت (مثلاً ملت)"
                            className={`flex-1 min-w-[120px] ${glassInput} px-2.5 py-1.5 text-xs`}
                          />
                          <input
                            type="text"
                            inputMode="numeric"
                            dir="ltr"
                            maxLength={24}
                            value={editCardNumber}
                            onChange={(e) =>
                              setEditCardNumber(
                                toEnglishDigits(e.target.value).replace(
                                  /[^\d\s-]/g,
                                  '',
                                ),
                              )
                            }
                            placeholder="6037-9971-..."
                            className={`flex-1 min-w-[160px] ${glassInput} px-2.5 py-1.5 text-xs font-digits`}
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const digits = toEnglishDigits(
                                editCardNumber,
                              ).replace(/[^\d]/g, '');
                              if (digits.length < 4) {
                                setCardError(
                                  'شماره کارت باید حداقل ۴ رقم داشته باشد.',
                                );
                                return;
                              }
                              setCardError('');
                              const nextCards = bankCards.map((c) =>
                                c.id === card.id
                                  ? {
                                      ...c,
                                      label: editCardLabel.trim().slice(0, 40),
                                      cardNumber: digits.slice(0, 20),
                                    }
                                  : c,
                              );
                              await handleInstantUpdate({
                                bankCards: nextCards,
                              });
                              setEditingCardId(null);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                          >
                            ذخیره
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCardId(null);
                              setCardError('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-200/80 dark:bg-white/10 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            انصراف
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {card.label || 'کارت بانکی'}
                            </div>
                            <div
                              dir="ltr"
                              className="font-digits text-xs text-violet-700 dark:text-violet-300 text-right mt-0.5"
                            >
                              {formatCardNumber(card.cardNumber)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCardId(card.id);
                                setEditCardLabel(card.label);
                                setEditCardNumber(card.cardNumber);
                                setCardError('');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-sky-500/12 hover:bg-sky-500/22 border border-sky-500/30 text-[11px] font-bold text-sky-700 dark:text-sky-200 cursor-pointer"
                            >
                              ویرایش
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const nextCards = bankCards.filter(
                                  (c) => c.id !== card.id,
                                );
                                await handleInstantUpdate({
                                  bankCards: nextCards,
                                });
                              }}
                              title="حذف کارت"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-slate-500 dark:text-slate-400 text-center py-3">
                هنوز کارت بانکی ثبت نشده است.
              </div>
            )}

            {bankCards.length < 10 ? (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-slate-200/80 dark:border-white/10">
                <input
                  type="text"
                  maxLength={40}
                  value={newCardLabel}
                  onChange={(e) => setNewCardLabel(e.target.value)}
                  placeholder="نام/بانک کارت (مثلاً ملی علی)"
                  className={`sm:col-span-4 ${glassInput} px-3 py-2 text-xs`}
                />
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={24}
                  value={newCardNumber}
                  onChange={(e) =>
                    setNewCardNumber(
                      toEnglishDigits(e.target.value).replace(/[^\d\s-]/g, ''),
                    )
                  }
                  placeholder="6037 9971 1234 5678"
                  className={`sm:col-span-6 ${glassInput} px-3 py-2 text-xs font-digits`}
                />
                <button
                  type="button"
                  onClick={async () => {
                    const digits = toEnglishDigits(newCardNumber).replace(
                      /[^\d]/g,
                      '',
                    );
                    if (digits.length < 4) {
                      setCardError(
                        'شماره کارت باید حداقل ۴ رقم (یا ۱۶ رقم) باشد.',
                      );
                      return;
                    }
                    setCardError('');
                    const nextCard: BankCardConfig = {
                      id: `card_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                      label:
                        newCardLabel.trim().slice(0, 40) ||
                        `کارت ${bankCards.length + 1}`,
                      cardNumber: digits.slice(0, 20),
                    };
                    await handleInstantUpdate({
                      bankCards: [...bankCards, nextCard],
                    });
                    setNewCardLabel('');
                    setNewCardNumber('');
                  }}
                  style={{ backgroundColor: themeColor, color: accentFg }}
                  className="sm:col-span-2 py-2 px-3 rounded-xl text-xs font-bold shadow-sm hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                >
                  افزودن کارت
                </button>
              </div>
            ) : null}

            {cardError ? (
              <div className="text-xs text-rose-600 dark:text-rose-300 font-semibold">
                {cardError}
              </div>
            ) : null}
          </div>

          {/* Hourly Rate Settings */}
          <div className={`${glassCard} p-4 sm:p-5 space-y-4`}>
            <div className="flex items-center gap-2 border-b border-slate-200/80 dark:border-white/10 pb-3">
              <DollarSign className="w-5 h-5" style={{ color: themeColor }} />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                تنظیمات نرخ ساعت دستگاه‌ها و هزینه روزانه
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block">
                <span className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  نرخ ساعتی ۱ و ۲ دسته (پایه)
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={rate2}
                  onChange={(e) => setRate2(toEnglishDigits(e.target.value))}
                  className={`w-full ${glassInput} px-3 py-2.5 text-base font-digits font-extrabold`}
                />
                <span className="block text-xs text-slate-700 dark:text-slate-300 mt-1 font-digits font-bold">
                  {formatToman(parseNum(rate2, SCHEMA_LIMITS.MAX_RATE))} تومان / ساعت
                </span>
              </label>

              <label className="block">
                <span className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  نرخ ساعتی ۳ دسته
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={rate3}
                  onChange={(e) => setRate3(toEnglishDigits(e.target.value))}
                  className={`w-full ${glassInput} px-3 py-2.5 text-base font-digits font-extrabold`}
                />
                <span className="block text-xs text-slate-700 dark:text-slate-300 mt-1 font-digits font-bold">
                  {formatToman(parseNum(rate3, SCHEMA_LIMITS.MAX_RATE))} تومان / ساعت
                </span>
              </label>

              <label className="block">
                <span className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  نرخ ساعتی ۴ دسته
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={rate4}
                  onChange={(e) => setRate4(toEnglishDigits(e.target.value))}
                  className={`w-full ${glassInput} px-3 py-2.5 text-base font-digits font-extrabold`}
                />
                <span className="block text-xs text-slate-700 dark:text-slate-300 mt-1 font-digits font-bold">
                  {formatToman(parseNum(rate4, SCHEMA_LIMITS.MAX_RATE))} تومان / ساعت
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-200/80 dark:border-white/10">
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  نرخ ساعتی نفر دوم / هم‌بازی (تومان / ساعت)
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={coPlayerRate}
                  onChange={(e) => setCoPlayerRate(toEnglishDigits(e.target.value))}
                  className={`w-full ${glassInput} px-3 py-2 text-sm font-digits font-semibold`}
                />
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {parseNum(coPlayerRate, SCHEMA_LIMITS.MAX_RATE) > 0 ? (
                    <span className="font-digits">
                      {formatToman(parseNum(coPlayerRate, SCHEMA_LIMITS.MAX_RATE))} تومان / ساعت (وقت هم‌بازی)
                    </span>
                  ) : (
                    'اگر 0 باشد، مابه‌التفاوت ۳ و ۲ دسته محاسبه می‌شود'
                  )}
                </span>
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  هزینه وقت اضافه (تومان / ساعت)
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={overtimeRate}
                  onChange={(e) => setOvertimeRate(toEnglishDigits(e.target.value))}
                  className={`w-full ${glassInput} px-3 py-2 text-sm font-digits font-semibold`}
                />
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {parseNum(overtimeRate, SCHEMA_LIMITS.MAX_RATE) > 0 ? (
                    <span className="font-digits">
                      {formatToman(parseNum(overtimeRate, SCHEMA_LIMITS.MAX_RATE))} تومان / ساعت پس از پایان وقت
                    </span>
                  ) : (
                    'اگر 0 باشد، وقت اضافه با نرخ عادی همان دسته حساب می‌شود'
                  )}
                </span>
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  هزینه هر دست وقت اضافه (تومان / هر دست)
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={extraRoundPrice}
                  onChange={(e) => setExtraRoundPrice(toEnglishDigits(e.target.value))}
                  className={`w-full ${glassInput} px-3 py-2 text-sm font-digits font-semibold`}
                />
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-digits">
                  {formatToman(parseNum(extraRoundPrice, SCHEMA_LIMITS.MAX_RATE))} تومان / هر دست (قابل افزودن روی کارت دستگاه)
                </span>
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  هزینه ثابت روزانه هر دستگاه (برق/استهلاک)
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={dailyCost}
                  onChange={(e) => setDailyCost(toEnglishDigits(e.target.value))}
                  className={`w-full ${glassInput} px-3 py-2 text-sm font-digits font-semibold`}
                />
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-digits">
                  {formatToman(parseNum(dailyCost, SCHEMA_LIMITS.MAX_RATE))} تومان / روز
                </span>
              </label>
            </div>
          </div>

          {/* Debtor Software Webhook / JSON Sync Configuration */}
          <DebtorSyncCard
            debtors={debtors}
            settings={settings}
            onSaveSyncSettings={async (updates) => {
              await handleInstantUpdate(updates);
            }}
            onImportDebtors={onImportDebtors}
          />

          {/* POS Terminal Connection Settings */}
          <div className={`${glassCard} p-4 sm:p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-sky-500 dark:text-sky-400" />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    ارتباط مستقیم با دستگاه پوز کارت (PC-POS)
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    ارسال خودکار مبلغ از نرم‌افزار به کارت‌خوان بانکی از طریق شبکه محلی یا کابل USB
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={posTesting}
                onClick={async () => {
                  setPosTesting(true);
                  setPosTestResult(null);
                  const res = await testPosConnection({
                    mode: posMode,
                    endpoint: posEndpoint,
                  });
                  setPosTestResult(res);
                  setPosTesting(false);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-xs font-semibold text-sky-700 dark:text-sky-200 transition-colors cursor-pointer disabled:opacity-60"
              >
                {posTesting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wifi className="w-3.5 h-3.5" />
                )}
                <span>تست ارتباط با پوز</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: 'manual',
                    title: 'ثبت مستقیم در پنل',
                    desc: 'ثبت دستی و جمع دقیق مبالغ کارت‌خوان پوز در طول روز',
                  },
                  {
                    id: 'local-bridge',
                    title: 'سرویس شبکه PC-POS',
                    desc: 'ارسال خودکار مبلغ به نرم‌افزار واسط پوز (به‌پرداخت، سامان، پارسیان، سداد)',
                  },
                  {
                    id: 'web-serial',
                    title: 'کابل USB / پورت سریال',
                    desc: 'اتصال مستقیم مرورگر به پورت COM کارت‌خوان بانکی',
                  },
                ] as const
              ).map((item) => {
                const active = posMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPosMode(item.id);
                      setPosTestResult(null);
                      handleInstantUpdate({ posMode: item.id });
                    }}
                    className={`text-right p-3.5 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/15 dark:bg-sky-950/45 border-sky-500/60 text-slate-900 dark:text-white'
                        : 'bg-slate-100/80 dark:bg-black/30 border-slate-300/75 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="text-xs font-bold">{item.title}</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {item.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            {posMode === 'local-bridge' ? (
              <div className="space-y-2">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    آدرس سرویس محلی PC-POS روی کامپیوتر (Endpoint URL)
                  </span>
                  <input
                    type="url"
                    maxLength={SCHEMA_LIMITS.POS_ENDPOINT_MAX}
                    value={posEndpoint}
                    onChange={(e) => setPosEndpoint(e.target.value)}
                    placeholder="http://localhost:8080/api/pos/pay"
                    className={`w-full ${glassInput} px-3 py-2 text-xs font-digits`}
                  />
                </label>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  مبلغ به ریال (<span className="font-digits">amountRials</span>) و شماره دستگاه به این آدرس <span className="font-digits">POST</span> می‌شود و کد پیگیری (<span className="font-digits">rrn / traceNo</span>) به‌صورت خودکار ثبت می‌گردد.
                </p>
              </div>
            ) : posMode === 'web-serial' ? (
              <div className={`text-[11px] text-slate-700 dark:text-slate-300 ${glassInner} px-3 py-2.5 leading-relaxed`}>
                کارت‌خوان را با کابل <span className="font-digits">USB / COM</span> به سیستم وصل کنید و روی <span className="font-semibold text-sky-600 dark:text-sky-300">تست ارتباط با پوز</span> بزنید تا مرورگر پورت دستگاه را شناسایی کند.
              </div>
            ) : null}

            {posTestResult ? (
              <div
                className={`text-xs rounded-xl px-3.5 py-2.5 border ${
                  posTestResult.ok
                    ? 'bg-emerald-500/15 dark:bg-emerald-950/35 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                    : 'bg-amber-500/15 dark:bg-amber-950/35 border-amber-500/35 text-amber-800 dark:text-amber-200'
                }`}
              >
                {posTestResult.message}
              </div>
            ) : null}
          </div>

          {/* Alarm Sound Global Master Mute */}
          <div className={`${glassCard} p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4`}>
            <div className="flex items-center gap-3">
              <Bell className="w-5 h-5 text-amber-500 dark:text-amber-400" />
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  وضعیت کلی زنگ پایان دستگاه‌ها
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  نوع صدای زنگ هر دستگاه به صورت جداگانه در ستون همان دستگاه قابل تغییر است
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => playEndAlarm('whistle')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300/80 dark:border-white/15 bg-slate-100/80 dark:bg-black/40 hover:bg-white dark:hover:bg-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
              >
                <Volume2 className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                <span>تست صدای بلند زنگ</span>
              </button>

              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                style={
                  soundEnabled
                    ? { backgroundColor: themeColor, color: accentFg }
                    : undefined
                }
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                  soundEnabled
                    ? 'shadow-sm'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-white/10'
                }`}
              >
                {soundEnabled ? 'زنگ پایان فعال است' : 'کل زنگ‌ها بی‌صداست'}
              </button>
            </div>
          </div>

          {/* Persian Voice Announcements (Web Speech API, fa-IR, full controls) */}
          <div className={`${glassCard} p-4 sm:p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Megaphone className="w-5 h-5 text-cyan-500 dark:text-cyan-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    اعلام صوتی فارسی
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    اعلام دقیق ۵ دقیقه مانده و پایان زمان میز (شامل وقت نفر دوم) با Web Speech API و ذخیره مستقل پرچم هر سفارش
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!voiceInfo.supported}
                  onClick={() => {
                    announceVoiceTest({
                      gender: voiceGender,
                      voiceName,
                      repeatMode: voiceRepeatMode,
                    });
                    setSystemVoices(getAvailableSystemVoices());
                    setVoiceInfo(
                      getPersianVoiceInfo({
                        gender: voiceGender,
                        voiceName,
                        repeatMode: voiceRepeatMode,
                      }),
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300/80 dark:border-white/15 bg-slate-100/80 dark:bg-black/40 hover:bg-white dark:hover:bg-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Volume2 className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />
                  <span>تست اعلام صوتی</span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={voiceAlertsEnabled}
                  onClick={() => {
                    const next = !voiceAlertsEnabled;
                    void handleInstantUpdate({ voiceAlertsEnabled: next });
                  }}
                  style={
                    voiceAlertsEnabled
                      ? { backgroundColor: themeColor, color: accentFg }
                      : undefined
                  }
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all active:scale-[0.97] cursor-pointer ${
                    voiceAlertsEnabled
                      ? 'shadow-sm'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-white/10'
                  }`}
                >
                  {voiceAlertsEnabled ? 'اعلام صوتی روشن است' : 'اعلام صوتی خاموش است'}
                </button>
              </div>
            </div>

            {!voiceInfo.supported ? (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-200">
                مرورگر این دستگاه از سیستم اعلام صوتی (Web Speech API) پشتیبانی نمی‌کند.
              </div>
            ) : !voiceInfo.hasAnyPersianVoice ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
                صدای فارسی (fa-IR) روی این دستگاه نصب نیست؛ در صورت نبود آن، مرورگر ممکن است پیام را بدون صدا یا با لهجه پیش‌فرض پخش کند. می‌توانید از تنظیمات سیستم‌عامل بسته صوتی فارسی اضافه کنید یا یک صدا را دستی از لیست پایین انتخاب نمایید.
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">
                صدای فعال: {voiceInfo.voiceName || 'پیش‌فرض فارسی'}{' '}
                {voiceGender === 'male'
                  ? voiceInfo.genderMatched
                    ? '(مرد فارسی)'
                    : '(تنظیم لحن بم‌تر مردانه)'
                  : voiceInfo.genderMatched
                    ? '(زن فارسی)'
                    : '(تنظیم لحن زیرتر زنانه)'}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              {/* Speaker Gender */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  صدای گوینده (مرد / زن)
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100/80 dark:bg-black/35 border border-slate-300/70 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() =>
                      void handleInstantUpdate({ voiceGender: 'male', voiceName: '' })
                    }
                    style={
                      voiceGender === 'male'
                        ? { backgroundColor: themeColor, color: accentFg }
                        : undefined
                    }
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all active:scale-[0.97] cursor-pointer ${
                      voiceGender === 'male'
                        ? 'shadow-sm'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                    }`}
                  >
                    مرد
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleInstantUpdate({ voiceGender: 'female', voiceName: '' })
                    }
                    style={
                      voiceGender === 'female'
                        ? { backgroundColor: themeColor, color: accentFg }
                        : undefined
                    }
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all active:scale-[0.97] cursor-pointer ${
                      voiceGender === 'female'
                        ? 'shadow-sm'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                    }`}
                  >
                    زن
                  </button>
                </div>
              </div>

              {/* Repeat / Alarm Mode */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  حالت زنگ / تکرار
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100/80 dark:bg-black/35 border border-slate-300/70 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => void handleInstantUpdate({ voiceRepeatMode: 'once' })}
                    style={
                      voiceRepeatMode === 'once'
                        ? { backgroundColor: themeColor, color: accentFg }
                        : undefined
                    }
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all active:scale-[0.97] cursor-pointer ${
                      voiceRepeatMode === 'once'
                        ? 'shadow-sm'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                    }`}
                  >
                    عادی (۱ بار)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleInstantUpdate({ voiceRepeatMode: 'alarm' })}
                    style={
                      voiceRepeatMode === 'alarm'
                        ? { backgroundColor: themeColor, color: accentFg }
                        : undefined
                    }
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all active:scale-[0.97] cursor-pointer ${
                      voiceRepeatMode === 'alarm'
                        ? 'shadow-sm'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                    }`}
                  >
                    حالت زنگ (۳ بار)
                  </button>
                </div>
              </div>

              {/* Installed System Voices Dropdown */}
              <div className="space-y-1.5">
                <label
                  htmlFor="mrfifa-voice-select"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  انتخاب از صداهای نصب‌شده سیستم
                </label>
                <select
                  id="mrfifa-voice-select"
                  disabled={!voiceInfo.supported}
                  value={voiceName}
                  onChange={(e) => void handleInstantUpdate({ voiceName: e.target.value })}
                  className="w-full rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/85 dark:bg-black/45 px-2.5 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500 disabled:opacity-50"
                >
                  <option value="" className="bg-white dark:bg-[#0f1724]">
                    خودکار ({voiceGender === 'male' ? 'اولویت مرد فارسی' : 'اولویت زن فارسی'})
                  </option>
                  {systemVoices.persian.length > 0 ? (
                    <optgroup label="صداهای فارسی (fa-IR)" className="bg-white dark:bg-[#0f1724]">
                      {systemVoices.persian.map((v) => (
                        <option
                          key={v.name}
                          value={v.name}
                          className="bg-white dark:bg-[#0f1724]"
                        >
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  {systemVoices.other.length > 0 ? (
                    <optgroup label="سایر صداهای سیستم" className="bg-white dark:bg-[#0f1724]">
                      {systemVoices.other.slice(0, 40).map((v) => (
                        <option
                          key={v.name}
                          value={v.name}
                          className="bg-white dark:bg-[#0f1724]"
                        >
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                </select>
              </div>
            </div>
          </div>

          {/* Per-Device Screen Wake Lock While Consoles Are Active */}
          {onToggleKeepAwake ? (
            <div className={`${glassCard} p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4`}>
              <div className="flex items-center gap-3">
                <Monitor className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    بیدار ماندن صفحه هنگام فعالیت دستگاه‌ها
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {keepAwakeSupported
                      ? 'تا زمانی که حداقل یک دستگاه فعال باشد، صفحه این گوشی یا سیستم خودکار قفل نمی‌شود (تنظیم اختصاصی همین دستگاه)'
                      : 'مرورگر این دستگاه از قابلیت بیدار نگه داشتن صفحه پشتیبانی نمی‌کند'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={!keepAwakeSupported}
                onClick={onToggleKeepAwake}
                style={
                  keepAwake && keepAwakeSupported
                    ? { backgroundColor: themeColor, color: accentFg }
                    : undefined
                }
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  keepAwake && keepAwakeSupported
                    ? 'shadow-sm'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-white/10'
                }`}
              >
                {!keepAwakeSupported
                  ? 'پشتیبانی نمی‌شود'
                  : keepAwake
                    ? 'روشن در این دستگاه'
                    : 'خاموش'}
              </button>
            </div>
          ) : null}

          {/* Manager Security PIN & Biometric Lock Card */}
          <div className={`${glassCard} p-4 sm:p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5 text-amber-500 dark:text-amber-400" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    رمز عبور مدیر، قفل تنظیمات و خروج از حساب
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    ورود به تنظیمات، تغییر تعرفه‌ها، آمار درآمد و خروج از حساب گوگل با این رمز محافظت می‌شوند
                  </p>
                </div>
              </div>

              {!(settings.statsPinHash || getLocalPinHash()).trim() ? (
                <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                  رمز پیش‌فرض فعلی: <span className="font-digits">1234</span>
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={currentPin}
                onChange={(e) => setCurrentPin(toEnglishDigits(e.target.value))}
                placeholder="رمز فعلی"
                className={`w-full ${glassInput} px-3 py-2 text-sm font-digits font-bold`}
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={newPin}
                onChange={(e) => setNewPin(toEnglishDigits(e.target.value))}
                placeholder="رمز جدید (۴ تا ۶ رقم)"
                className={`w-full ${glassInput} px-3 py-2 text-sm font-digits font-bold`}
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={confirmPin}
                onChange={(e) => setConfirmPin(toEnglishDigits(e.target.value))}
                placeholder="تکرار رمز جدید"
                className={`w-full ${glassInput} px-3 py-2 text-sm font-digits font-bold`}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {bioAvailable ? (
                  <button
                    type="button"
                    onClick={async () => {
                      clearRegisteredBiometric();
                      setBioRegistered(false);
                      const reg = await registerBiometricCredential('مدیر گیم نت mrfifa');
                      if (reg.ok) {
                        setBioRegistered(true);
                        setPinMsg({ ok: true, text: 'اثر انگشت این دستگاه با موفقیت ثبت شد.' });
                      } else if (reg.error) {
                        setPinMsg({ ok: false, text: reg.error });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/15 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <Fingerprint className="w-4 h-4" style={{ color: themeColor }} />
                    <span>{bioRegistered ? 'ثبت مجدد اثر انگشت گوشی' : 'فعال‌سازی اثر انگشت گوشی'}</span>
                  </button>
                ) : null}
                {pinMsg ? (
                  <span
                    className={`text-xs font-bold ${
                      pinMsg.ok
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-rose-600 dark:text-rose-300'
                    }`}
                  >
                    {pinMsg.text}
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                disabled={pinSaving}
                onClick={async () => {
                  setPinMsg(null);
                  const curClean = toEnglishDigits(currentPin).trim();
                  const newClean = toEnglishDigits(newPin).trim();
                  const confClean = toEnglishDigits(confirmPin).trim();
                  if (!(await verifyPinCode(curClean, settings.statsPinHash))) {
                    setPinMsg({ ok: false, text: 'رمز فعلی اشتباه است.' });
                    return;
                  }
                  if (!isValidPinFormat(newClean)) {
                    setPinMsg({ ok: false, text: 'رمز جدید باید ۴ تا ۶ رقم عددی باشد.' });
                    return;
                  }
                  if (newClean !== confClean) {
                    setPinMsg({ ok: false, text: 'تکرار رمز جدید مطابقت ندارد.' });
                    return;
                  }
                  setPinSaving(true);
                  try {
                    const nextHash = await hashPinCode(newClean);
                    setLocalPinHash(nextHash);
                    await onSaveSettings(buildCurrentSettings({ statsPinHash: nextHash }));
                    setCurrentPin('');
                    setNewPin('');
                    setConfirmPin('');
                    setPinMsg({ ok: true, text: 'رمز جدید مدیر با موفقیت ذخیره شد.' });
                  } finally {
                    setPinSaving(false);
                  }
                }}
                style={{ backgroundColor: themeColor, color: accentFg }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-sm hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                <span>تغییر رمز مدیر</span>
              </button>
            </div>
          </div>

          {/* Local Auto-Persistence, JSON Backup & File Restore */}
          <div className={`${glassCard} p-4 sm:p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
                  <Database className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    ذخیره‌سازی دائمی و پشتیبان‌گیری (JSON)
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    تمامی داده‌ها به‌صورت خودکار و هم‌زمان در حافظه محلی مرورگر (LocalStorage + IndexedDB) ذخیره می‌شوند.
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>ذخیره خودکار فعال</span>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className={`${glassInner} px-3 py-2`}>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  تراکنش‌ها و درآمد
                </div>
                <div className="font-digits text-sm font-black text-slate-900 dark:text-white mt-0.5">
                  {transactions.length} رکورد
                </div>
              </div>
              <div className={`${glassInner} px-3 py-2`}>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  پرونده بدهکاران
                </div>
                <div className="font-digits text-sm font-black text-slate-900 dark:text-white mt-0.5">
                  {debtors.length} نفر
                </div>
              </div>
              <div className={`${glassInner} px-3 py-2`}>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  سفارش‌های قهوه
                </div>
                <div className="font-digits text-sm font-black text-slate-900 dark:text-white mt-0.5">
                  {coffeeOrdersCount} سفارش
                </div>
              </div>
              <div className={`${glassInner} px-3 py-2`}>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  دستگاه‌های فعال
                </div>
                <div className="font-digits text-sm font-black text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {activeStationsCount} از ۴ دستگاه
                </div>
              </div>
            </div>

            {(() => {
              const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
              const isStale =
                lastBackupAt !== null &&
                Date.now() - lastBackupAt.timestampMs > SEVEN_DAYS_MS;
              const needsReminder = transactions.length > 0 && (!lastBackupAt || isStale);
              if (!lastBackupAt && !needsReminder) return null;
              return (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                    needsReminder
                      ? 'border-amber-500/40 bg-amber-500/10 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                      : 'border-emerald-500/30 bg-emerald-500/10 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-200'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    {lastBackupAt ? (
                      <span className="font-digits">
                        آخرین پشتیبان‌گیری: {lastBackupAt.jalaliDate} — {lastBackupAt.jalaliTime.slice(0, 5)}
                      </span>
                    ) : (
                      <span>هنوز فایل پشتیبان گرفته نشده است؛ پیشنهاد می‌شود هفته‌ای یک‌بار خروجی JSON بگیرید.</span>
                    )}
                  </span>
                  {isStale ? (
                    <span className="font-semibold">بیش از یک هفته گذشته است</span>
                  ) : null}
                </div>
              );
            })()}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  try {
                    const filename = onExportBackup();
                    setBackupFeedback({
                      ok: true,
                      message: `فایل پشتیبان با موفقیت آماده و دانلود شد: ${filename}`,
                    });
                  } catch {
                    setBackupFeedback({
                      ok: false,
                      message: 'خطا در ساخت فایل پشتیبان. لطفاً دوباره تلاش کنید.',
                    });
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold shadow-sm transition-all active:scale-95 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>پشتیبان‌گیری / خروجی JSON</span>
              </button>

              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300/80 dark:border-white/20 bg-slate-100/85 dark:bg-black/45 hover:bg-white dark:hover:bg-white/10 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-bold transition-all active:scale-95 cursor-pointer">
                {backupRestoring ? (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                ) : (
                  <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                )}
                <span>بازیابی از فایل</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  disabled={backupRestoring}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setBackupRestoring(true);
                    setBackupFeedback(null);
                    try {
                      const rawText = await file.text();
                      const parsed = parseAndSanitizeBackupFile(rawText);
                      if (!parsed.ok) {
                        setBackupFeedback({ ok: false, message: parsed.error });
                        return;
                      }
                      await onRestoreBackup(parsed.data);
                      const timeSuffix = parsed.summary.exportedAtJalali
                        ? ` (تاریخ بکاپ: ${parsed.summary.exportedAtJalali})`
                        : '';
                      setBackupFeedback({
                        ok: true,
                        message: `اطلاعات با موفقیت بازیابی و ذخیره شد${timeSuffix} — ${parsed.summary.transactionsCount} تراکنش، ${parsed.summary.debtorsCount} بدهکار و ${parsed.summary.coffeeOrdersCount} سفارش قهوه.`,
                      });
                    } catch {
                      setBackupFeedback({
                        ok: false,
                        message: 'خواندن فایل پشتیبان ناموفق بود.',
                      });
                    } finally {
                      setBackupRestoring(false);
                    }
                  }}
                />
              </label>
            </div>

            {backupFeedback ? (
              <div
                className={`text-xs rounded-xl px-3.5 py-2.5 border leading-relaxed ${
                  backupFeedback.ok
                    ? 'bg-emerald-500/15 dark:bg-emerald-950/35 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-500/15 dark:bg-rose-950/35 border-rose-500/35 text-rose-800 dark:text-rose-200'
                }`}
              >
                {backupFeedback.message}
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-between">
            {savedNotice ? (
              <span
                className="text-xs font-bold"
                style={{ color: colorMode === 'light' ? '#047857' : themeColor }}
              >
                تنظیمات با موفقیت ذخیره شد.
              </span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              style={{ backgroundColor: themeColor, color: accentFg }}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold shadow-md hover:brightness-110 active:scale-95 transition-all cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>ذخیره تنظیمات</span>
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
};
