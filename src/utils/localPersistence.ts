import {
  ALARM_SOUND_OPTIONS,
  BACKGROUND_OPTIONS,
  BRAND_FONT_OPTIONS,
  BRAND_SIZE_OPTIONS,
  BUFFET_MENU_ITEMS,
  createDefaultCoPlayer,
  createInitialStations,
  DEFAULT_SHOP_SETTINGS,
  DEFAULT_STATION_COLORS,
  normalizePaymentMethod,
  ROUNDING_STEP_OPTIONS,
  SCHEMA_LIMITS,
  STATION_TITLE_SIZE_OPTIONS,
  SURFACE_THEMES,
  UI_FONT_EN_OPTIONS,
  UI_FONT_FA_OPTIONS,
  type ActivityAlert,
  type AlarmSoundType,
  type AlertCategory,
  type BackgroundId,
  type BankCardConfig,
  type BrandFontId,
  type BrandSizeId,
  type CoffeeOrderPaymentStatus,
  type CoffeeOrderRecord,
  type CoffeeOrderStatus,
  type ColorMode,
  type ControllerCount,
  type CoPlayerState,
  type CreditEntryType,
  type CreditLedgerEntry,
  type CustomerRecord,
  type DailyDeviceOverride,
  type DailyRevenueOverrideEntry,
  type DailyRevenueOverridesMap,
  type DebtorRecord,
  type DebtorStatus,
  type ExpenseCategory,
  type ExpenseRecord,
  type PaymentMethod,
  type PrepaidMethod,
  type RoundingMode,
  type RoundingStep,
  type ShiftClosingRecord,
  type ShopSettings,
  type StationColorMap,
  type StationState,
  type StationTitleSizeId,
  type SurfaceThemeId,
  type TournamentMatch,
  type TournamentRecord,
  type TransactionRecord,
  type UiFontEnId,
  type UiFontFaId,
  type WaitlistEntry,
} from '../types/gamenet';
import { getJalaliStamp } from './jalali';

export const LOCAL_KEYS = {
  SETTINGS: 'mrfifa_settings_v1',
  STATIONS: 'mrfifa_stations_v1',
  TRANSACTIONS: 'mrfifa_transactions_v1',
  DEBTORS: 'mrfifa_debtors_v1',
  ALERTS: 'mrfifa_alerts_v1',
  BUFFET_CART: 'mrfifa_buffet_cart_v1',
  BUFFET_PRICES: 'mrfifa_buffet_prices_v1',
  COFFEE_ORDERS: 'mrfifa_coffee_orders_v1',
  WAITLIST: 'mrfifa_waitlist_v1',
  CUSTOMERS: 'mrfifa_customers_v1',
  EXPENSES: 'mrfifa_expenses_v1',
  SHIFT_CLOSINGS: 'mrfifa_shift_closings_v1',
  TOURNAMENTS: 'mrfifa_tournaments_v1',
  CREDIT_LEDGER: 'mrfifa_credit_ledger_v1',
  LINKED_SHOP: 'mrfifa_linked_shop_v1',
  DEVICE_ID: 'mrfifa_device_id_v1',
  DEVICE_LABEL: 'mrfifa_device_label_v1',
  CUSTOM_BG_IMAGE: 'mrfifa_custom_bg_image_v1',
  LITE_MODE: 'mrfifa_lite_mode_v1',
  NETWORK_EVENTS: 'mrfifa_network_events_v1',
  LAST_BACKUP_AT: 'mrfifa_last_backup_at_v1',
  KEEP_AWAKE: 'mrfifa_keep_awake_v1',
  VOICE_ANNOUNCED_FLAGS: 'mrfifa_voice_announced_v1',
  DEBTOR_SYNC_TOKEN: 'mrfifa_debtor_sync_token_v1',
  DEBTOR_SYNC_QUEUE: 'mrfifa_debtor_sync_queue_v1',
  DEBTOR_SYNC_LOG: 'mrfifa_debtor_sync_log_v1',
  DAILY_REVENUE_OVERRIDES: 'mrfifa_daily_revenue_overrides_v1',
  SHARED_AI_EVENTS: 'mrfifa_shared_ai_events_v1',
  STATION_COLORS: 'mrfifa_station_colors_v1',
} as const;

export interface LastBackupRecord {
  timestampMs: number;
  jalaliDate: string;
  jalaliTime: string;
}

const IDB_DB_NAME = 'mrfifa_gamenet_db';
const IDB_STORE_NAME = 'kv';
const IDB_VERSION = 1;

interface IndexedDbEntry {
  key: string;
  value: unknown;
  updatedAt: number;
}

export interface PersistedAppData {
  settings: ShopSettings;
  stations: StationState[];
  transactions: TransactionRecord[];
  debtors: DebtorRecord[];
  alerts: ActivityAlert[];
  buffetCart: Record<string, number>;
  buffetPriceOverrides: Record<string, number>;
  coffeeOrders: CoffeeOrderRecord[];
  waitlist?: WaitlistEntry[];
  customers?: CustomerRecord[];
  expenses?: ExpenseRecord[];
  shiftClosings?: ShiftClosingRecord[];
  tournaments?: TournamentRecord[];
  creditLedger?: CreditLedgerEntry[];
  customBgImage: string;
}

export interface MrFifaBackupFile {
  app: 'MRFIFA_GAME';
  schemaVersion: 1;
  exportedAtIso: string;
  exportedAtJalali: string;
  data: PersistedAppData;
}

export function isValidBackgroundId(val: unknown): val is BackgroundId {
  return (
    val === 'solid-color' ||
    val === 'custom-image' ||
    (typeof val === 'string' &&
      BACKGROUND_OPTIONS.some((item) => item.id === val))
  );
}

export function normalizeBackgroundId(val: unknown): BackgroundId {
  if (isValidBackgroundId(val)) return val;
  if (typeof val === 'string' && val.startsWith('anim-')) {
    return 'solid-color';
  }
  return DEFAULT_SHOP_SETTINGS.backgroundId;
}

export function isValidBrandFontId(val: unknown): val is BrandFontId {
  return (
    typeof val === 'string' &&
    BRAND_FONT_OPTIONS.some((item) => item.id === val)
  );
}

export function isValidBrandSizeId(val: unknown): val is BrandSizeId {
  return (
    typeof val === 'string' &&
    BRAND_SIZE_OPTIONS.some((item) => item.id === val)
  );
}

export function isValidRoundingStep(val: unknown): val is RoundingStep {
  return ROUNDING_STEP_OPTIONS.some((item) => item.value === Number(val));
}

export function isValidRoundingMode(val: unknown): val is RoundingMode {
  return val === 'none' || val === 'up' || val === 'down';
}

export function isValidUiFontFa(val: unknown): val is UiFontFaId {
  return (
    typeof val === 'string' &&
    UI_FONT_FA_OPTIONS.some((item) => item.id === val)
  );
}

export function isValidUiFontEn(val: unknown): val is UiFontEnId {
  return (
    typeof val === 'string' &&
    UI_FONT_EN_OPTIONS.some((item) => item.id === val)
  );
}

export function isValidColorMode(val: unknown): val is ColorMode {
  return val === 'dark' || val === 'light';
}

export function clampBoundedRate(val: unknown, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(SCHEMA_LIMITS.MAX_RATE, n));
}

export function normalizeValidHexColor(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  if (/^#[0-9a-fA-F]{8}$/.test(trimmed)) {
    return trimmed.slice(0, 7).toLowerCase();
  }
  return null;
}

export function sanitizeColorHex(val: unknown, fallback: string): string {
  return normalizeValidHexColor(val) ?? normalizeValidHexColor(fallback) ?? '#10b981';
}

export function migrateRatesAndFont(
  rawRate2: unknown,
  rawRate3: unknown,
  rawRate4: unknown,
  rawUiFontFa: unknown,
): {
  rate2Controllers: number;
  rate3Controllers: number;
  rate4Controllers: number;
  uiFontFa: UiFontFaId;
  ratesMigrated: boolean;
} {
  const r2 = clampBoundedRate(rawRate2, DEFAULT_SHOP_SETTINGS.rate2Controllers);
  const r3 = clampBoundedRate(rawRate3, DEFAULT_SHOP_SETTINGS.rate3Controllers);
  const r4 = clampBoundedRate(rawRate4, DEFAULT_SHOP_SETTINGS.rate4Controllers);
  const isLegacyRates = r2 === 120000 && r3 === 150000 && r4 === 180000;
  const uiFontFa: UiFontFaId =
    rawUiFontFa === 'rubik'
      ? 'vazirmatn'
      : isValidUiFontFa(rawUiFontFa)
        ? rawUiFontFa
        : DEFAULT_SHOP_SETTINGS.uiFontFa;

  return {
    rate2Controllers: isLegacyRates ? 100000 : r2,
    rate3Controllers: isLegacyRates ? 130000 : r3,
    rate4Controllers: isLegacyRates ? 160000 : r4,
    uiFontFa,
    ratesMigrated: isLegacyRates,
  };
}

function normalizeControllerCount(val: unknown): ControllerCount {
  const n = Number(val);
  if (n === 1 || n === 2 || n === 3 || n === 4) return n;
  return 2;
}

function normalizeAlarmSound(val: unknown, fallback: AlarmSoundType): AlarmSoundType {
  if (typeof val === 'string' && ALARM_SOUND_OPTIONS.some((a) => a.id === val)) {
    return val as AlarmSoundType;
  }
  return fallback;
}

export function isValidStationTitleSize(val: unknown): val is StationTitleSizeId {
  return (
    typeof val === 'string' &&
    STATION_TITLE_SIZE_OPTIONS.some((opt) => opt.id === val)
  );
}

export function extractValidStationColorOverrides(
  raw: unknown,
): Partial<StationColorMap> {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const out: Partial<StationColorMap> = {};
  for (const key of ['1', '2', '3', '4'] as const) {
    const valid = normalizeValidHexColor(src[key]);
    if (valid) out[key] = valid;
  }
  return out;
}

export function sanitizeStationColors(
  raw: unknown,
  fallbackColors?: Partial<StationColorMap>,
): StationColorMap {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const fb = fallbackColors || {};
  return {
    '1': sanitizeColorHex(src['1'], fb['1'] || DEFAULT_STATION_COLORS['1']),
    '2': sanitizeColorHex(src['2'], fb['2'] || DEFAULT_STATION_COLORS['2']),
    '3': sanitizeColorHex(src['3'], fb['3'] || DEFAULT_STATION_COLORS['3']),
    '4': sanitizeColorHex(src['4'], fb['4'] || DEFAULT_STATION_COLORS['4']),
  };
}

export function readSavedStationColorsLocal(): Partial<StationColorMap> {
  const fromDedicated = extractValidStationColorOverrides(
    readLocalJson<unknown>(LOCAL_KEYS.STATION_COLORS, null),
  );
  const fromSettingsRaw = readLocalJson<Record<string, unknown> | null>(
    LOCAL_KEYS.SETTINGS,
    null,
  );
  const fromSettings = extractValidStationColorOverrides(
    fromSettingsRaw?.stationColors ?? fromSettingsRaw?.deviceColors,
  );
  return {
    ...fromSettings,
    ...fromDedicated,
  };
}

export function persistStationColorsLocal(colors: StationColorMap): void {
  const normalized = sanitizeStationColors(colors);
  persistDualJson(LOCAL_KEYS.STATION_COLORS, normalized);
}

export function sanitizeBankCards(raw: unknown): BankCardConfig[] {
  if (!Array.isArray(raw)) return [];
  const out: BankCardConfig[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Partial<BankCardConfig>;
    const rawId = String(c.id || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64);
    const id = rawId || `card_${out.length + 1}`;
    if (seen.has(id)) continue;
    const label = String(c.label || '').trim().slice(0, 60);
    const cardNumber = String(c.cardNumber || '')
      .replace(/\D/g, '')
      .slice(0, 16);
    if (!label && !cardNumber) continue;
    seen.add(id);
    out.push({ id, label: label || 'کارت بانکی', cardNumber });
    if (out.length >= 10) break;
  }
  return out;
}

export function isValidPrepaidMethod(val: unknown): val is PrepaidMethod {
  return (
    val === 'none' ||
    val === 'cash' ||
    val === 'pos' ||
    val === 'card_to_card' ||
    val === 'mixed_cash_pos' ||
    val === 'mixed_cash_card'
  );
}

export function sanitizeSettings(raw: unknown): ShopSettings {
  const src =
    raw && typeof raw === 'object' ? (raw as Partial<ShopSettings>) : {};
  const migrated = migrateRatesAndFont(
    src.rate2Controllers,
    src.rate3Controllers,
    src.rate4Controllers,
    src.uiFontFa,
  );
  const surfaceTheme: SurfaceThemeId =
    src.surfaceTheme &&
    Object.prototype.hasOwnProperty.call(SURFACE_THEMES, src.surfaceTheme)
      ? src.surfaceTheme
      : DEFAULT_SHOP_SETTINGS.surfaceTheme;
  const posMode =
    src.posMode === 'local-bridge' || src.posMode === 'web-serial'
      ? src.posMode
      : 'manual';

  return {
    ...DEFAULT_SHOP_SETTINGS,
    ...src,
    rate2Controllers: migrated.rate2Controllers,
    rate3Controllers: migrated.rate3Controllers,
    rate4Controllers: migrated.rate4Controllers,
    dailyCostPerConsole: clampBoundedRate(
      src.dailyCostPerConsole,
      DEFAULT_SHOP_SETTINGS.dailyCostPerConsole,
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
    posMode,
    posEndpoint: String(
      src.posEndpoint ?? DEFAULT_SHOP_SETTINGS.posEndpoint,
    ).slice(0, SCHEMA_LIMITS.POS_ENDPOINT_MAX),
    soundEnabled: Boolean(
      src.soundEnabled ?? DEFAULT_SHOP_SETTINGS.soundEnabled,
    ),
    voiceAlertsEnabled: Boolean(
      src.voiceAlertsEnabled ?? DEFAULT_SHOP_SETTINGS.voiceAlertsEnabled ?? true,
    ),
    voiceGender: src.voiceGender === 'female' ? 'female' : 'male',
    voiceName:
      typeof src.voiceName === 'string' ? src.voiceName.trim().slice(0, 160) : '',
    voiceRepeatMode: src.voiceRepeatMode === 'alarm' ? 'alarm' : 'once',
    themeColor: sanitizeColorHex(
      src.themeColor,
      DEFAULT_SHOP_SETTINGS.themeColor,
    ),
    surfaceTheme,
    backgroundId: normalizeBackgroundId(src.backgroundId),
    bgColor: sanitizeColorHex(
      src.bgColor,
      DEFAULT_SHOP_SETTINGS.bgColor || '#080d14',
    ),
    brandColor: sanitizeColorHex(
      src.brandColor,
      DEFAULT_SHOP_SETTINGS.brandColor,
    ),
    brandFont: isValidBrandFontId(src.brandFont)
      ? src.brandFont
      : DEFAULT_SHOP_SETTINGS.brandFont,
    brandSize: isValidBrandSizeId(src.brandSize)
      ? src.brandSize
      : DEFAULT_SHOP_SETTINGS.brandSize,
    uiFontFa: migrated.uiFontFa,
    uiFontEn: isValidUiFontEn(src.uiFontEn)
      ? src.uiFontEn
      : DEFAULT_SHOP_SETTINGS.uiFontEn,
    coOwnerEmail: String(src.coOwnerEmail || '')
      .trim()
      .toLowerCase()
      .slice(0, SCHEMA_LIMITS.CO_OWNER_EMAIL_MAX),
    tamperAlertsEnabled: Boolean(
      src.tamperAlertsEnabled ?? DEFAULT_SHOP_SETTINGS.tamperAlertsEnabled,
    ),
    colorMode: isValidColorMode(src.colorMode)
      ? src.colorMode
      : DEFAULT_SHOP_SETTINGS.colorMode,
    statsPinHash:
      typeof src.statsPinHash === 'string'
        ? src.statsPinHash.slice(0, 128)
        : '',
    loyaltyHoursTarget: Math.max(
      SCHEMA_LIMITS.LOYALTY_HOURS_MIN,
      Math.min(
        SCHEMA_LIMITS.LOYALTY_HOURS_MAX,
        Math.round(
          Number(src.loyaltyHoursTarget ?? DEFAULT_SHOP_SETTINGS.loyaltyHoursTarget ?? 10) || 10,
        ),
      ),
    ),
    stationColors: sanitizeStationColors(src.stationColors),
    stationTitleSize: isValidStationTitleSize(src.stationTitleSize)
      ? src.stationTitleSize
      : DEFAULT_SHOP_SETTINGS.stationTitleSize ?? 'lg',
    bankCards: sanitizeBankCards(src.bankCards),
    debtorSyncEnabled: Boolean(src.debtorSyncEnabled ?? false),
    debtorWebhookUrl: sanitizeWebhookUrl(src.debtorWebhookUrl),
  };
}

export function sanitizeWebhookUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim().slice(0, 300);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const proto = parsed.protocol.toLowerCase();
    if (proto === 'https:') return trimmed;
    if (proto === 'http:') {
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host.startsWith('192.168.') ||
        host.startsWith('10.') ||
        host.endsWith('.local')
      ) {
        return trimmed;
      }
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeDailyRevenueOverrides(
  raw: unknown,
): DailyRevenueOverridesMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: DailyRevenueOverridesMap = {};
  const clamp = (v: unknown): number | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return undefined;
    return Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, n));
  };
  for (const [dateKey, entryRaw] of Object.entries(raw as Record<string, unknown>)) {
    if (!dateKey || dateKey.length > 20 || !entryRaw || typeof entryRaw !== 'object') {
      continue;
    }
    const e = entryRaw as Partial<DailyRevenueOverrideEntry>;
    const devices: Partial<Record<'1' | '2' | '3' | '4', DailyDeviceOverride>> = {};
    const srcDevs =
      e.devices && typeof e.devices === 'object'
        ? (e.devices as Record<string, unknown>)
        : {};
    for (const k of ['1', '2', '3', '4'] as const) {
      const dRaw = srcDevs[k];
      if (!dRaw || typeof dRaw !== 'object') continue;
      const d = dRaw as Partial<DailyDeviceOverride>;
      const clean: DailyDeviceOverride = {};
      const pos = clamp(d.pos);
      const cash = clamp(d.cash);
      const cardToCard = clamp(d.cardToCard);
      const debt = clamp(d.debt);
      const cardAndPos = clamp(d.cardAndPos);
      const cashAndPos = clamp(d.cashAndPos);
      if (pos !== undefined) clean.pos = pos;
      if (cash !== undefined) clean.cash = cash;
      if (cardToCard !== undefined) clean.cardToCard = cardToCard;
      if (debt !== undefined) clean.debt = debt;
      if (cardAndPos !== undefined) clean.cardAndPos = cardAndPos;
      if (cashAndPos !== undefined) clean.cashAndPos = cashAndPos;
      if (d.updatedJalaliDate) {
        clean.updatedJalaliDate = String(d.updatedJalaliDate).slice(0, 20);
      }
      if (d.updatedJalaliTime) {
        clean.updatedJalaliTime = String(d.updatedJalaliTime).slice(0, 16);
      }
      if (Object.keys(clean).length > 0) {
        devices[k] = clean;
      }
    }
    const rawProfit = e.manualProfitOverride;
    const manualProfitOverride =
      rawProfit === null || rawProfit === undefined
        ? null
        : Number.isFinite(Number(rawProfit))
          ? Math.max(
              -SCHEMA_LIMITS.MAX_AMOUNT,
              Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(rawProfit))),
            )
          : null;
    out[dateKey] = {
      jalaliDate: String(e.jalaliDate || dateKey).slice(0, 20),
      devices,
      manualProfitOverride,
      updatedJalaliDate: e.updatedJalaliDate
        ? String(e.updatedJalaliDate).slice(0, 20)
        : undefined,
      updatedJalaliTime: e.updatedJalaliTime
        ? String(e.updatedJalaliTime).slice(0, 16)
        : undefined,
    };
  }
  return out;
}

export function sanitizeStations(raw: unknown): StationState[] {
  const defaults = createInitialStations();
  const list = Array.isArray(raw) ? raw : [];
  return defaults.map((def, idx) => {
    const candidate =
      (list.find(
        (item) =>
          item &&
          typeof item === 'object' &&
          Number((item as Partial<StationState>).stationNumber) ===
            def.stationNumber,
      ) as Partial<StationState> | undefined) ||
      (list[idx] && typeof list[idx] === 'object'
        ? (list[idx] as Partial<StationState>)
        : undefined);

    if (!candidate) return def;

    const status =
      candidate.status === 'running' || candidate.status === 'alarm'
        ? candidate.status
        : 'idle';
    const mode = candidate.mode === 'open' ? 'open' : 'timed';
    const startTimeMs = Math.max(0, Number(candidate.startTimeMs) || 0);
    const targetEndTimeMs = Math.max(0, Number(candidate.targetEndTimeMs) || 0);
    const durationMinutes = Math.max(
      0,
      Math.min(
        SCHEMA_LIMITS.MAX_DURATION_MIN,
        Math.round(Number(candidate.durationMinutes) || 0),
      ),
    );
    const isActive = status !== 'idle' && startTimeMs > 0;

    return {
      stationNumber: def.stationNumber,
      status: isActive ? status : 'idle',
      mode,
      controllers: normalizeControllerCount(candidate.controllers),
      startTimeMs: isActive ? startTimeMs : 0,
      targetEndTimeMs: isActive && mode === 'timed' ? targetEndTimeMs : 0,
      durationMinutes: isActive
        ? mode === 'open'
          ? 0
          : Math.max(1, durationMinutes || 60)
        : 60,
      isPaused: isActive ? Boolean(candidate.isPaused) : false,
      pausedAtMs:
        isActive && candidate.isPaused
          ? Math.max(0, Number(candidate.pausedAtMs) || 0)
          : 0,
      accumulatedPausedMs: isActive
        ? Math.max(0, Number(candidate.accumulatedPausedMs) || 0)
        : 0,
      alarmSound: normalizeAlarmSound(candidate.alarmSound, def.alarmSound),
      customerName: String(candidate.customerName || '').slice(
        0,
        SCHEMA_LIMITS.CUSTOMER_NAME_MAX,
      ),
      roundingMode: isValidRoundingMode(candidate.roundingMode)
        ? candidate.roundingMode
        : 'none',
      manualAdjustment: isActive
        ? Math.max(
            -SCHEMA_LIMITS.MAX_AMOUNT,
            Math.min(
              SCHEMA_LIMITS.MAX_AMOUNT,
              Math.round(Number(candidate.manualAdjustment) || 0),
            ),
          )
        : 0,
      buffetAmount: Math.max(
        0,
        Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Number(candidate.buffetAmount) || 0),
      ),
      buffetSummary: String(candidate.buffetSummary || '').slice(
        0,
        SCHEMA_LIMITS.BUFFET_SUMMARY_MAX,
      ),
      extraRounds: isActive
        ? Math.max(0, Math.min(999, Math.floor(Number(candidate.extraRounds) || 0)))
        : 0,
      coPlayer: sanitizeCoPlayer(candidate.coPlayer),
      prepaidAmount: isActive
        ? Math.max(
            0,
            Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(candidate.prepaidAmount) || 0)),
          )
        : 0,
      prepaidMethod:
        isActive && isValidPrepaidMethod(candidate.prepaidMethod)
          ? candidate.prepaidMethod
          : 'none',
      prepaidCashAmount: isActive
        ? Math.max(
            0,
            Math.min(
              SCHEMA_LIMITS.MAX_AMOUNT,
              Math.round(Number(candidate.prepaidCashAmount) || 0),
            ),
          )
        : 0,
      prepaidCardId: isActive
        ? String(candidate.prepaidCardId || '').slice(0, 64)
        : '',
      prepaidRef: isActive
        ? String(candidate.prepaidRef || '').slice(0, SCHEMA_LIMITS.POS_REF_MAX)
        : '',
      alert5Sent: isActive ? Boolean(candidate.alert5Sent) : false,
      alertEndSent: isActive ? Boolean(candidate.alertEndSent) : false,
    };
  });
}

export function sanitizeCoPlayer(raw: unknown): CoPlayerState {
  const def = createDefaultCoPlayer();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return def;
  }
  const c = raw as Partial<CoPlayerState>;
  const status =
    c.status === 'running' || c.status === 'alarm' ? c.status : 'idle';
  const mode = c.mode === 'open' ? 'open' : 'timed';
  const startTimeMs = Math.max(0, Number(c.startTimeMs) || 0);
  const targetEndTimeMs = Math.max(0, Number(c.targetEndTimeMs) || 0);
  const durationMinutes = Math.max(
    0,
    Math.min(
      SCHEMA_LIMITS.MAX_DURATION_MIN,
      Math.round(Number(c.durationMinutes) || 0),
    ),
  );
  const active = status !== 'idle' && startTimeMs > 0;
  return {
    status: active ? status : 'idle',
    mode,
    startTimeMs: active ? startTimeMs : 0,
    targetEndTimeMs: active && mode === 'timed' ? targetEndTimeMs : 0,
    durationMinutes: active
      ? mode === 'open'
        ? 0
        : Math.max(1, durationMinutes || 60)
      : 60,
    isPaused: active ? Boolean(c.isPaused) : false,
    pausedAtMs:
      active && c.isPaused ? Math.max(0, Number(c.pausedAtMs) || 0) : 0,
    accumulatedPausedMs: active
      ? Math.max(0, Number(c.accumulatedPausedMs) || 0)
      : 0,
    customerName: String(c.customerName || '').slice(
      0,
      SCHEMA_LIMITS.CUSTOMER_NAME_MAX,
    ),
    alert5Sent: active ? Boolean(c.alert5Sent) : false,
    alertEndSent: active ? Boolean(c.alertEndSent) : false,
  };
}

export function sanitizeTransactions(raw: unknown): TransactionRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: TransactionRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Partial<TransactionRecord>;
    const id = typeof t.id === 'string' && t.id.trim() ? t.id.trim() : '';
    if (!id) continue;
    const rawStation = Number(t.stationNumber);
    const stationNumber = (
      rawStation >= 0 && rawStation <= 4 ? Math.round(rawStation) : 0
    ) as 0 | 1 | 2 | 3 | 4;
    const type =
      t.type === 'debt_payment' || t.type === 'buffet' || t.type === 'coffee'
        ? t.type
        : 'session';
    const mode =
      t.mode === 'open' ||
      t.mode === 'debt' ||
      t.mode === 'buffet' ||
      t.mode === 'coffee'
        ? t.mode
        : 'timed';

    valid.push({
      id: id.slice(0, 100),
      stationNumber,
      type,
      controllers: normalizeControllerCount(t.controllers),
      mode,
      startTimeMs: Math.max(0, Number(t.startTimeMs) || 0),
      endTimeMs: Math.max(0, Number(t.endTimeMs) || 0),
      durationSeconds: Math.max(0, Number(t.durationSeconds) || 0),
      amount: Math.max(
        0,
        Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Number(t.amount) || 0),
      ),
      paymentMethod: normalizePaymentMethod(t.paymentMethod),
      posRef: String(t.posRef || '').slice(0, SCHEMA_LIMITS.POS_REF_MAX),
      jalaliDate: String(t.jalaliDate || '').slice(0, 20),
      jalaliMonth: String(t.jalaliMonth || '').slice(0, 16),
      jalaliTime: String(t.jalaliTime || '').slice(0, 16),
      note: String(t.note || '').slice(0, SCHEMA_LIMITS.TX_NOTE_MAX),
      cardId: typeof t.cardId === 'string' ? t.cardId.slice(0, 64) : '',
      cardLabel: typeof t.cardLabel === 'string' ? t.cardLabel.slice(0, 60) : '',
      adjustmentAmount: Number.isFinite(Number(t.adjustmentAmount))
        ? Math.max(
            -SCHEMA_LIMITS.MAX_AMOUNT,
            Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(t.adjustmentAmount))),
          )
        : 0,
    });
  }
  return valid;
}

export function sanitizeDebtors(raw: unknown): DebtorRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: DebtorRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const d = item as Partial<DebtorRecord>;
    const id = typeof d.id === 'string' && d.id.trim() ? d.id.trim() : '';
    if (!id) continue;
    const rawStation = Number(d.stationNumber);
    const stationNumber = (
      rawStation >= 0 && rawStation <= 4 ? Math.round(rawStation) : 0
    ) as 0 | 1 | 2 | 3 | 4;
    const status: DebtorStatus =
      d.status === 'paid' || d.status === 'partial' ? d.status : 'unpaid';
    const amount = Math.max(
      0,
      Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Number(d.amount) || 0),
    );
    const originalAmount = Math.max(
      amount,
      Math.min(
        SCHEMA_LIMITS.MAX_AMOUNT,
        Number(d.originalAmount ?? amount) || 0,
      ),
    );
    const settledMethod: PaymentMethod | 'none' =
      d.settledMethod === 'cash' ||
      d.settledMethod === 'pos' ||
      d.settledMethod === 'card_to_card'
        ? d.settledMethod
        : 'none';
    valid.push({
      id: id.slice(0, 100),
      firstName: String(d.firstName || '').slice(0, SCHEMA_LIMITS.FIRST_NAME_MAX),
      lastName: String(d.lastName || '').slice(0, SCHEMA_LIMITS.LAST_NAME_MAX),
      phone: String(d.phone || '').slice(0, SCHEMA_LIMITS.PHONE_MAX),
      amount,
      originalAmount,
      stationNumber,
      durationSeconds: Math.max(
        0,
        Math.min(864000, Math.round(Number(d.durationSeconds) || 0)),
      ),
      jalaliDate: String(d.jalaliDate || '').slice(0, 20),
      jalaliTime: String(d.jalaliTime || '').slice(0, 16),
      status,
      note: String(d.note || '').slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
      settledMethod,
      settledCardId: typeof d.settledCardId === 'string' ? d.settledCardId.slice(0, 64) : '',
      settledRef: typeof d.settledRef === 'string' ? d.settledRef.slice(0, SCHEMA_LIMITS.POS_REF_MAX) : '',
    });
  }
  return valid;
}

const VALID_ALERT_CATEGORIES: AlertCategory[] = [
  'time',
  'controllers',
  'session',
  'rounding',
  'settings',
  'debtor',
  'transaction',
  'buffet',
  'coffee',
  'waitlist',
  'customer',
  'expense',
  'shift',
  'tournament',
  'credit',
];

export function sanitizeAlerts(raw: unknown): ActivityAlert[] {
  if (!Array.isArray(raw)) return [];
  const valid: ActivityAlert[] = [];
  for (const item of raw.slice(0, 150)) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Partial<ActivityAlert>;
    const id = typeof a.id === 'string' && a.id.trim() ? a.id.trim() : '';
    if (!id) continue;
    const rawStation = Number(a.stationNumber);
    const stationNumber = (
      rawStation >= 0 && rawStation <= 4 ? Math.round(rawStation) : 0
    ) as 0 | 1 | 2 | 3 | 4;
    const category = VALID_ALERT_CATEGORIES.includes(a.category as AlertCategory)
      ? (a.category as AlertCategory)
      : 'session';
    valid.push({
      id: id.slice(0, 100),
      deviceId: String(a.deviceId || '').slice(0, SCHEMA_LIMITS.DEVICE_ID_MAX),
      deviceLabel: String(a.deviceLabel || 'دستگاه').slice(
        0,
        SCHEMA_LIMITS.DEVICE_LABEL_MAX,
      ),
      stationNumber,
      category,
      actionTitle: String(a.actionTitle || '').slice(
        0,
        SCHEMA_LIMITS.ALERT_TITLE_MAX,
      ),
      details: String(a.details || '').slice(
        0,
        SCHEMA_LIMITS.ALERT_DETAILS_MAX,
      ),
      jalaliDate: String(a.jalaliDate || '').slice(0, 20),
      jalaliTime: String(a.jalaliTime || '').slice(0, 16),
      createdAtMs: Math.max(0, Number(a.createdAtMs) || 0),
    });
  }
  return valid;
}

export function sanitizeBuffetCart(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const validIds = new Set(BUFFET_MENU_ITEMS.map((item) => item.id));
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!validIds.has(k)) continue;
    const qty = Math.floor(Number(v) || 0);
    if (qty > 0 && qty <= 999) {
      out[k] = qty;
    }
  }
  return out;
}

export function sanitizeBuffetPrices(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const validIds = new Set(BUFFET_MENU_ITEMS.map((item) => item.id));
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!validIds.has(k)) continue;
    const price = Math.round(Number(v));
    if (Number.isFinite(price) && price >= 0 && price <= SCHEMA_LIMITS.MAX_AMOUNT) {
      out[k] = price;
    }
  }
  return out;
}

export function sanitizeCoffeeOrders(raw: unknown): CoffeeOrderRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: CoffeeOrderRecord[] = [];
  for (const item of raw.slice(0, 120)) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Partial<CoffeeOrderRecord>;
    const id = typeof c.id === 'string' && c.id.trim() ? c.id.trim() : '';
    if (!id) continue;
    const rawStation = Number(c.stationNumber);
    const stationNumber = (
      rawStation >= 0 && rawStation <= 4 ? Math.round(rawStation) : 0
    ) as 0 | 1 | 2 | 3 | 4;
    const status: CoffeeOrderStatus =
      c.status === 'preparing' ||
      c.status === 'ready' ||
      c.status === 'delivered'
        ? c.status
        : 'queued';
    const paymentStatus: CoffeeOrderPaymentStatus =
      c.paymentStatus === 'paid_cash' ||
      c.paymentStatus === 'paid_pos' ||
      c.paymentStatus === 'paid_card_to_card' ||
      c.paymentStatus === 'added_to_station'
        ? c.paymentStatus
        : 'unpaid';

    valid.push({
      id: id.slice(0, 100),
      stationNumber,
      customerName: String(c.customerName || '').slice(
        0,
        SCHEMA_LIMITS.CUSTOMER_NAME_MAX,
      ),
      itemsSummary: String(c.itemsSummary || '').slice(
        0,
        SCHEMA_LIMITS.COFFEE_ITEMS_MAX,
      ),
      totalAmount: Math.max(
        0,
        Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Number(c.totalAmount) || 0),
      ),
      status,
      paymentStatus,
      jalaliDate: String(c.jalaliDate || '').slice(0, 20),
      jalaliTime: String(c.jalaliTime || '').slice(0, 16),
      note: String(c.note || '').slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
      createdAtMs: Math.max(0, Number(c.createdAtMs) || 0),
    });
  }
  return valid;
}

export function sanitizeWaitlist(raw: unknown): WaitlistEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: WaitlistEntry[] = [];
  for (const item of raw.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const w = item as Partial<WaitlistEntry>;
    const id = typeof w.id === 'string' && w.id.trim() ? w.id.trim() : '';
    const customerName = String(w.customerName || '')
      .trim()
      .slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX);
    if (!id || !customerName) continue;
    valid.push({
      id: id.slice(0, 100),
      customerName,
      phone: String(w.phone || '').slice(0, SCHEMA_LIMITS.PHONE_MAX),
      controllers: normalizeControllerCount(w.controllers),
      preferredMinutes: Math.max(
        0,
        Math.min(SCHEMA_LIMITS.MAX_DURATION_MIN, Math.round(Number(w.preferredMinutes) || 0)),
      ),
      note: String(w.note || '').slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
      jalaliDate: String(w.jalaliDate || '').slice(0, 20),
      jalaliTime: String(w.jalaliTime || '').slice(0, 16),
      createdAtMs: Math.max(0, Number(w.createdAtMs) || 0),
    });
  }
  return valid;
}

export function sanitizeCustomers(raw: unknown): CustomerRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: CustomerRecord[] = [];
  for (const item of raw.slice(0, 500)) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Partial<CustomerRecord>;
    const id = typeof c.id === 'string' && c.id.trim() ? c.id.trim() : '';
    const name = String(c.name || '')
      .trim()
      .slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX);
    if (!id || !name) continue;
    const rawBalance = Math.round(Number(c.accountBalance) || 0);
    const accountBalance = Number.isFinite(rawBalance)
      ? Math.max(-SCHEMA_LIMITS.MAX_AMOUNT, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, rawBalance))
      : 0;
    valid.push({
      id: id.slice(0, 100),
      name,
      phone: String(c.phone || '').slice(0, SCHEMA_LIMITS.PHONE_MAX),
      parentPhone: String(c.parentPhone || '').slice(0, SCHEMA_LIMITS.PHONE_MAX),
      accountBalance,
      visitsCount: Math.max(0, Math.floor(Number(c.visitsCount) || 0)),
      totalPlayedMinutes: Math.max(0, Math.floor(Number(c.totalPlayedMinutes) || 0)),
      loyaltyMinutes: Math.max(0, Math.floor(Number(c.loyaltyMinutes) || 0)),
      totalSpent: Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT * 20, Math.round(Number(c.totalSpent) || 0))),
      freeHoursRedeemed: Math.max(0, Math.floor(Number(c.freeHoursRedeemed) || 0)),
      defaultDiscountPercent: Math.max(
        0,
        Math.min(100, Math.round(Number(c.defaultDiscountPercent) || 0)),
      ),
      note: String(c.note || '').slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
      lastVisitJalali: String(c.lastVisitJalali || '').slice(0, 20),
      createdAtMs: Math.max(0, Number(c.createdAtMs) || 0),
    });
  }
  return valid;
}

export function sanitizeCreditLedger(raw: unknown): CreditLedgerEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: CreditLedgerEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 600)) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<CreditLedgerEntry>;
    const id = typeof e.id === 'string' && e.id.trim() ? e.id.trim().slice(0, 100) : '';
    const customerId =
      typeof e.customerId === 'string' && e.customerId.trim()
        ? e.customerId.trim().slice(0, 100)
        : '';
    const customerName = String(e.customerName || '')
      .trim()
      .slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX);
    const amount = Math.max(
      0,
      Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(e.amount) || 0)),
    );
    if (!id || !customerId || !customerName || amount <= 0 || seen.has(id)) continue;
    seen.add(id);
    const type: CreditEntryType =
      e.type === 'credit' || e.type === 'parent_deposit' ? e.type : 'charge';
    const rawBalanceAfter = Math.round(Number(e.balanceAfter) || 0);
    const balanceAfter = Number.isFinite(rawBalanceAfter)
      ? Math.max(-SCHEMA_LIMITS.MAX_AMOUNT, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, rawBalanceAfter))
      : 0;
    const paymentMethod =
      e.paymentMethod === 'cash' ||
      e.paymentMethod === 'pos' ||
      e.paymentMethod === 'card_to_card'
        ? e.paymentMethod
        : 'none';
    const rawStation = Number(e.stationNumber);
    const stationNumber = (
      rawStation >= 0 && rawStation <= 4 ? Math.round(rawStation) : 0
    ) as 0 | 1 | 2 | 3 | 4;
    valid.push({
      id,
      customerId,
      customerName,
      type,
      amount,
      balanceAfter,
      paymentMethod,
      callerPhone: String(e.callerPhone || '').slice(0, SCHEMA_LIMITS.PHONE_MAX),
      note: String(e.note || '').slice(0, SCHEMA_LIMITS.ALERT_DETAILS_MAX),
      status: 'confirmed',
      stationNumber,
      jalaliDate: String(e.jalaliDate || '').slice(0, 20),
      jalaliTime: String(e.jalaliTime || '').slice(0, 16),
      createdAtMs: Math.max(0, Number(e.createdAtMs) || 0),
    });
  }
  valid.sort((a, b) => b.createdAtMs - a.createdAtMs);
  return valid.slice(0, 500);
}

const VALID_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'buffet_stock',
  'maintenance',
  'utilities',
  'rent',
  'salary',
  'other',
];

export function sanitizeExpenses(raw: unknown): ExpenseRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: ExpenseRecord[] = [];
  for (const item of raw.slice(0, 500)) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<ExpenseRecord>;
    const id = typeof e.id === 'string' && e.id.trim() ? e.id.trim() : '';
    const title = String(e.title || '')
      .trim()
      .slice(0, SCHEMA_LIMITS.EXPENSE_TITLE_MAX);
    const amount = Math.max(
      0,
      Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(e.amount) || 0)),
    );
    if (!id || !title || amount <= 0) continue;
    const category = VALID_EXPENSE_CATEGORIES.includes(e.category as ExpenseCategory)
      ? (e.category as ExpenseCategory)
      : 'other';
    valid.push({
      id: id.slice(0, 100),
      title,
      category,
      amount,
      paymentMethod: normalizePaymentMethod(e.paymentMethod),
      jalaliDate: String(e.jalaliDate || '').slice(0, 20),
      jalaliMonth: String(e.jalaliMonth || '').slice(0, 16),
      jalaliTime: String(e.jalaliTime || '').slice(0, 16),
      note: String(e.note || '').slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
      createdAtMs: Math.max(0, Number(e.createdAtMs) || 0),
    });
  }
  return valid;
}

export function sanitizeShiftClosings(raw: unknown): ShiftClosingRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: ShiftClosingRecord[] = [];
  const clampAmt = (v: unknown) =>
    Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(v) || 0)));
  const clampSigned = (v: unknown) =>
    Math.max(
      -SCHEMA_LIMITS.MAX_AMOUNT,
      Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(v) || 0)),
    );
  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Partial<ShiftClosingRecord>;
    const id = typeof s.id === 'string' && s.id.trim() ? s.id.trim() : '';
    const operatorName = String(s.operatorName || '')
      .trim()
      .slice(0, SCHEMA_LIMITS.OPERATOR_NAME_MAX);
    const shiftLabel = String(s.shiftLabel || 'پایان شیفت')
      .trim()
      .slice(0, SCHEMA_LIMITS.SHIFT_LABEL_MAX);
    if (!id || !operatorName) continue;
    valid.push({
      id: id.slice(0, 100),
      operatorName,
      shiftLabel: shiftLabel || 'پایان شیفت',
      openingCash: clampAmt(s.openingCash),
      cashIncome: clampAmt(s.cashIncome),
      posIncome: clampAmt(s.posIncome),
      cardToCardIncome: clampAmt(s.cardToCardIncome),
      totalIncome: clampAmt(s.totalIncome),
      cashExpenses: clampAmt(s.cashExpenses),
      totalExpenses: clampAmt(s.totalExpenses),
      expectedCashInDrawer: clampSigned(s.expectedCashInDrawer),
      countedCash: clampAmt(s.countedCash),
      cashDifference: clampSigned(s.cashDifference),
      netProfit: clampSigned(s.netProfit),
      transactionsCount: Math.max(0, Math.floor(Number(s.transactionsCount) || 0)),
      note: String(s.note || '').slice(0, SCHEMA_LIMITS.ALERT_DETAILS_MAX),
      jalaliDate: String(s.jalaliDate || '').slice(0, 20),
      jalaliTime: String(s.jalaliTime || '').slice(0, 16),
      createdAtMs: Math.max(0, Number(s.createdAtMs) || 0),
    });
  }
  return valid;
}

export function sanitizeTournaments(raw: unknown): TournamentRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: TournamentRecord[] = [];
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Partial<TournamentRecord>;
    const id = typeof t.id === 'string' && t.id.trim() ? t.id.trim() : '';
    const title = String(t.title || '')
      .trim()
      .slice(0, SCHEMA_LIMITS.TOURNAMENT_TITLE_MAX);
    const size: 4 | 8 = Number(t.size) === 8 ? 8 : 4;
    if (!id || !title || !Array.isArray(t.players) || !Array.isArray(t.matches)) {
      continue;
    }
    const expectedMatches = size === 8 ? 7 : 3;
    if (t.players.length !== size || t.matches.length !== expectedMatches) continue;
    const players = t.players.map((p, idx) =>
      (String(p || '').trim() || `بازیکن ${idx + 1}`).slice(
        0,
        SCHEMA_LIMITS.CUSTOMER_NAME_MAX,
      ),
    );
    const matches: TournamentMatch[] = t.matches.map((m, idx) => {
      const mm = (m && typeof m === 'object' ? m : {}) as Partial<TournamentMatch>;
      const r = Number(mm.round);
      const round: 1 | 2 | 3 = r === 2 ? 2 : r === 3 ? 3 : 1;
      return {
        id: String(mm.id || `m_${idx}`).slice(0, 24),
        round,
        slot: Math.max(0, Math.min(3, Math.floor(Number(mm.slot) || 0))),
        playerA: String(mm.playerA || '').slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
        playerB: String(mm.playerB || '').slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
        scoreA: Math.max(-1, Math.min(99, Math.floor(Number(mm.scoreA ?? -1)))),
        scoreB: Math.max(-1, Math.min(99, Math.floor(Number(mm.scoreB ?? -1)))),
        winner: String(mm.winner || '').slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
      };
    });
    valid.push({
      id: id.slice(0, 100),
      title,
      size,
      entryFee: Math.max(
        0,
        Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Math.round(Number(t.entryFee) || 0)),
      ),
      prizeNote: String(t.prizeNote || '').slice(
        0,
        SCHEMA_LIMITS.TOURNAMENT_PRIZE_MAX,
      ),
      status: t.status === 'finished' ? 'finished' : 'active',
      champion: String(t.champion || '').slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
      players,
      matches,
      jalaliDate: String(t.jalaliDate || '').slice(0, 20),
      createdAtMs: Math.max(0, Number(t.createdAtMs) || 0),
    });
  }
  return valid;
}

export function safeSetLocalStorage(key: string, rawValue: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(key, rawValue);
    return true;
  } catch {
    return false;
  }
}

export function safeRemoveLocalStorage(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}

export function readLocalJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openPersistenceDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_DB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function writeIndexedDbValue(
  key: string,
  value: unknown,
): Promise<void> {
  const db = await openPersistenceDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      const entry: IndexedDbEntry = {
        key,
        value,
        updatedAt: Date.now(),
      };
      store.put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function removeIndexedDbValue(key: string): Promise<void> {
  const db = await openPersistenceDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function readAllIndexedDb(): Promise<Record<string, unknown>> {
  const db = await openPersistenceDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).getAll();
      req.onsuccess = () => {
        const result: Record<string, unknown> = {};
        const items = Array.isArray(req.result)
          ? (req.result as IndexedDbEntry[])
          : [];
        for (const item of items) {
          if (item && typeof item.key === 'string') {
            result[item.key] = item.value;
          }
        }
        resolve(result);
      };
      req.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}

export function persistDualJson<T>(key: string, value: T): void {
  try {
    safeSetLocalStorage(key, JSON.stringify(value));
  } catch {
    // Ignore serialization error
  }
  void writeIndexedDbValue(key, value);
}

export function persistDualString(key: string, value: string): void {
  if (value) {
    safeSetLocalStorage(key, value);
    void writeIndexedDbValue(key, value);
  } else {
    safeRemoveLocalStorage(key);
    void removeIndexedDbValue(key);
  }
}

export async function persistAllDomainsDual(
  data: PersistedAppData,
): Promise<void> {
  safeSetLocalStorage(LOCAL_KEYS.SETTINGS, JSON.stringify(data.settings));
  safeSetLocalStorage(
    LOCAL_KEYS.STATION_COLORS,
    JSON.stringify(sanitizeStationColors(data.settings.stationColors)),
  );
  safeSetLocalStorage(LOCAL_KEYS.STATIONS, JSON.stringify(data.stations));
  safeSetLocalStorage(
    LOCAL_KEYS.TRANSACTIONS,
    JSON.stringify(data.transactions),
  );
  safeSetLocalStorage(LOCAL_KEYS.DEBTORS, JSON.stringify(data.debtors));
  safeSetLocalStorage(
    LOCAL_KEYS.ALERTS,
    JSON.stringify(data.alerts.slice(0, 120)),
  );
  safeSetLocalStorage(LOCAL_KEYS.BUFFET_CART, JSON.stringify(data.buffetCart));
  safeSetLocalStorage(
    LOCAL_KEYS.BUFFET_PRICES,
    JSON.stringify(data.buffetPriceOverrides),
  );
  safeSetLocalStorage(
    LOCAL_KEYS.COFFEE_ORDERS,
    JSON.stringify(data.coffeeOrders.slice(0, 100)),
  );
  safeSetLocalStorage(
    LOCAL_KEYS.WAITLIST,
    JSON.stringify((data.waitlist ?? []).slice(0, 100)),
  );
  safeSetLocalStorage(
    LOCAL_KEYS.CUSTOMERS,
    JSON.stringify((data.customers ?? []).slice(0, 500)),
  );
  safeSetLocalStorage(
    LOCAL_KEYS.EXPENSES,
    JSON.stringify((data.expenses ?? []).slice(0, 500)),
  );
  safeSetLocalStorage(
    LOCAL_KEYS.SHIFT_CLOSINGS,
    JSON.stringify((data.shiftClosings ?? []).slice(0, 200)),
  );
  safeSetLocalStorage(
    LOCAL_KEYS.TOURNAMENTS,
    JSON.stringify((data.tournaments ?? []).slice(0, 50)),
  );
  safeSetLocalStorage(
    LOCAL_KEYS.CREDIT_LEDGER,
    JSON.stringify((data.creditLedger ?? []).slice(0, 500)),
  );
  if (data.customBgImage) {
    safeSetLocalStorage(LOCAL_KEYS.CUSTOM_BG_IMAGE, data.customBgImage);
  } else {
    safeRemoveLocalStorage(LOCAL_KEYS.CUSTOM_BG_IMAGE);
  }

  await Promise.all([
    writeIndexedDbValue(LOCAL_KEYS.SETTINGS, data.settings),
    writeIndexedDbValue(
      LOCAL_KEYS.STATION_COLORS,
      sanitizeStationColors(data.settings.stationColors),
    ),
    writeIndexedDbValue(LOCAL_KEYS.STATIONS, data.stations),
    writeIndexedDbValue(LOCAL_KEYS.TRANSACTIONS, data.transactions),
    writeIndexedDbValue(LOCAL_KEYS.DEBTORS, data.debtors),
    writeIndexedDbValue(LOCAL_KEYS.ALERTS, data.alerts.slice(0, 120)),
    writeIndexedDbValue(LOCAL_KEYS.BUFFET_CART, data.buffetCart),
    writeIndexedDbValue(LOCAL_KEYS.BUFFET_PRICES, data.buffetPriceOverrides),
    writeIndexedDbValue(LOCAL_KEYS.COFFEE_ORDERS, data.coffeeOrders.slice(0, 100)),
    writeIndexedDbValue(LOCAL_KEYS.WAITLIST, (data.waitlist ?? []).slice(0, 100)),
    writeIndexedDbValue(LOCAL_KEYS.CUSTOMERS, (data.customers ?? []).slice(0, 500)),
    writeIndexedDbValue(LOCAL_KEYS.EXPENSES, (data.expenses ?? []).slice(0, 500)),
    writeIndexedDbValue(
      LOCAL_KEYS.SHIFT_CLOSINGS,
      (data.shiftClosings ?? []).slice(0, 200),
    ),
    writeIndexedDbValue(LOCAL_KEYS.TOURNAMENTS, (data.tournaments ?? []).slice(0, 50)),
    writeIndexedDbValue(LOCAL_KEYS.CREDIT_LEDGER, (data.creditLedger ?? []).slice(0, 500)),
    data.customBgImage
      ? writeIndexedDbValue(LOCAL_KEYS.CUSTOM_BG_IMAGE, data.customBgImage)
      : removeIndexedDbValue(LOCAL_KEYS.CUSTOM_BG_IMAGE),
  ]);
}

export function exportFullBackupJson(data: PersistedAppData): string {
  const now = new Date();
  const stamp = getJalaliStamp(now);
  const payload: MrFifaBackupFile = {
    app: 'MRFIFA_GAME',
    schemaVersion: 1,
    exportedAtIso: now.toISOString(),
    exportedAtJalali: `${stamp.jalaliDate} ${stamp.jalaliTime}`,
    data: {
      settings: sanitizeSettings(data.settings),
      stations: sanitizeStations(data.stations),
      transactions: sanitizeTransactions(data.transactions),
      debtors: sanitizeDebtors(data.debtors),
      alerts: sanitizeAlerts(data.alerts),
      buffetCart: sanitizeBuffetCart(data.buffetCart),
      buffetPriceOverrides: sanitizeBuffetPrices(data.buffetPriceOverrides),
      coffeeOrders: sanitizeCoffeeOrders(data.coffeeOrders),
      waitlist: sanitizeWaitlist(data.waitlist),
      customers: sanitizeCustomers(data.customers),
      expenses: sanitizeExpenses(data.expenses),
      shiftClosings: sanitizeShiftClosings(data.shiftClosings),
      tournaments: sanitizeTournaments(data.tournaments),
      creditLedger: sanitizeCreditLedger(data.creditLedger),
      customBgImage:
        typeof data.customBgImage === 'string' &&
        data.customBgImage.startsWith('data:image/')
          ? data.customBgImage
          : '',
    },
  };

  const safeDate = stamp.jalaliDate.replace(/\//g, '-');
  const safeTime = stamp.jalaliTime.replace(/:/g, '-').slice(0, 5);
  const filename = `mrfifa-backup-${safeDate}_${safeTime}.json`;

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export function parseAndSanitizeBackupFile(rawText: string):
  | {
      ok: true;
      data: PersistedAppData;
      summary: {
        transactionsCount: number;
        debtorsCount: number;
        coffeeOrdersCount: number;
        activeStationsCount: number;
        exportedAtJalali: string;
      };
    }
  | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'فرمت فایل JSON معتبر نیست. لطفاً فایل پشتیبان صحیح را انتخاب کنید.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'ساختار فایل پشتیبان نامعتبر است.',
    };
  }

  const root = parsed as Record<string, unknown>;
  const rawData =
    root.data && typeof root.data === 'object' && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : root;

  const hasKnownKey =
    'settings' in rawData ||
    'stations' in rawData ||
    'transactions' in rawData ||
    'debtors' in rawData ||
    'coffeeOrders' in rawData ||
    'customers' in rawData ||
    'creditLedger' in rawData;

  if (!hasKnownKey) {
    return {
      ok: false,
      error:
        'این فایل متعلق به پشتیبان MRFIFA GAME نیست یا داده‌ای در آن وجود ندارد.',
    };
  }

  const sanitized: PersistedAppData = {
    settings: sanitizeSettings(rawData.settings),
    stations: sanitizeStations(rawData.stations),
    transactions: sanitizeTransactions(rawData.transactions),
    debtors: sanitizeDebtors(rawData.debtors),
    alerts: sanitizeAlerts(rawData.alerts),
    buffetCart: sanitizeBuffetCart(rawData.buffetCart),
    buffetPriceOverrides: sanitizeBuffetPrices(rawData.buffetPriceOverrides),
    coffeeOrders: sanitizeCoffeeOrders(rawData.coffeeOrders),
    waitlist: sanitizeWaitlist(rawData.waitlist),
    customers: sanitizeCustomers(rawData.customers),
    expenses: sanitizeExpenses(rawData.expenses),
    shiftClosings: sanitizeShiftClosings(rawData.shiftClosings),
    tournaments: sanitizeTournaments(rawData.tournaments),
    creditLedger: sanitizeCreditLedger(rawData.creditLedger),
    customBgImage:
      typeof rawData.customBgImage === 'string' &&
      rawData.customBgImage.startsWith('data:image/')
        ? rawData.customBgImage
        : '',
  };

  return {
    ok: true,
    data: sanitized,
    summary: {
      transactionsCount: sanitized.transactions.length,
      debtorsCount: sanitized.debtors.length,
      coffeeOrdersCount: sanitized.coffeeOrders.length,
      activeStationsCount: sanitized.stations.filter((s) => s.status !== 'idle')
        .length,
      exportedAtJalali:
        typeof root.exportedAtJalali === 'string' ? root.exportedAtJalali : '',
    },
  };
}
