export type ControllerCount = 1 | 2 | 3 | 4;
export type SessionMode = 'timed' | 'open';
export type StationStatus = 'idle' | 'running' | 'alarm';
export type PaymentMethod = 'cash' | 'pos' | 'card_to_card';

export const PAYMENT_METHOD_OPTIONS: {
  id: PaymentMethod;
  label: string;
}[] = [
  { id: 'cash', label: 'نقدی' },
  { id: 'pos', label: 'پوز کارت' },
  { id: 'card_to_card', label: 'کارت به کارت' },
];

export function normalizePaymentMethod(val: unknown): PaymentMethod {
  if (val === 'pos' || val === 'card_to_card' || val === 'cash') {
    return val;
  }
  return 'cash';
}

export function getPaymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'pos':
      return 'پوز کارت';
    case 'card_to_card':
      return 'کارت به کارت';
    default:
      return 'نقدی';
  }
}

export type PosMode = 'manual' | 'local-bridge' | 'web-serial';
export type DebtorStatus = 'unpaid' | 'partial' | 'paid';
export type AlarmSoundType =
  | 'whistle'
  | 'stadium'
  | 'champions'
  | 'bell'
  | 'arcade'
  | 'gong'
  | 'siren'
  | 'goal'
  | 'chime'
  | 'sonar';
export type ColorMode = 'dark' | 'light';
export type SurfaceThemeId =
  | 'slate'
  | 'obsidian'
  | 'graphite'
  | 'emerald-dark'
  | 'crimson-dark';
export type BackgroundId =
  | 'solid-color'
  | 'custom-image'
  | 'arena-live'
  | 'ucl-stadium'
  | 'ps5-lounge'
  | 'fifa-pitch'
  | 'esports-stage'
  | 'lounge-dark'
  | 'console-duo'
  | 'neon-fifa-pitch'
  | 'gaming-lounge-vip'
  | 'trophy-cup-stage'
  | 'controller-closeup'
  | 'night-arena-crowd'
  | 'dark-industrial-lounge';
export type BrandFontId =
  | 'orbitron'
  | 'bebas'
  | 'black-ops'
  | 'audiowide'
  | 'cinzel';
export type BrandSizeId = 'sm' | 'md' | 'lg' | 'xl';
export type UiFontFaId =
  | 'rubik'
  | 'vazirmatn'
  | 'readex'
  | 'baloo'
  | 'lalezar'
  | 'el-messiri'
  | 'cairo'
  | 'ibm-plex-ar'
  | 'markazi'
  | 'noto-kufi';
export type UiFontEnId =
  | 'oxanium'
  | 'exo2'
  | 'chakra'
  | 'orbitron'
  | 'teko'
  | 'russo'
  | 'rajdhani'
  | 'saira'
  | 'jetbrains'
  | 'space-mono';
export type RoundingMode = 'none' | 'up' | 'down';
export type RoundingStep = 1000 | 5000 | 10000;

export const ROUNDING_STEP_OPTIONS: { value: RoundingStep; label: string }[] = [
  { value: 1000, label: '1,000 تومان' },
  { value: 5000, label: '5,000 تومان' },
  { value: 10000, label: '10,000 تومان' },
];

export type StationTitleSizeId = 'sm' | 'md' | 'lg' | 'xl';

export const STATION_TITLE_SIZE_OPTIONS: {
  id: StationTitleSizeId;
  label: string;
  className: string;
}[] = [
  { id: 'sm', label: 'کوچک', className: 'text-3xl sm:text-4xl' },
  { id: 'md', label: 'متوسط', className: 'text-4xl sm:text-5xl' },
  { id: 'lg', label: 'بزرگ', className: 'text-5xl sm:text-6xl' },
  { id: 'xl', label: 'خیلی بزرگ', className: 'text-6xl sm:text-[68px]' },
];

export type StationColorMap = Record<'1' | '2' | '3' | '4', string>;

export const DEFAULT_STATION_COLORS: StationColorMap = {
  '1': '#10b981', // سبز / فیروزه‌ای
  '2': '#3b82f6', // آبی
  '3': '#f59e0b', // نارنجی / کهربایی
  '4': '#a855f7', // بنفش
};

export const STATION_ACCENT_SWATCHES: { color: string; label: string }[] = [
  { color: '#10b981', label: 'سبز' },
  { color: '#84cc16', label: 'لیمویی' },
  { color: '#14b8a6', label: 'فیروزه‌ای' },
  { color: '#06b6d4', label: 'فیروزه روشن' },
  { color: '#3b82f6', label: 'آبی' },
  { color: '#6366f1', label: 'نیلی' },
  { color: '#a855f7', label: 'بنفش' },
  { color: '#ec4899', label: 'صورتی' },
  { color: '#f43f5e', label: 'قرمز' },
  { color: '#f97316', label: 'نارنجی' },
  { color: '#f59e0b', label: 'کهربایی' },
  { color: '#eab308', label: 'زرد' },
];

export interface BankCardConfig {
  id: string;
  label: string;
  cardNumber: string;
}

export type PrepaidMethod =
  | 'none'
  | 'cash'
  | 'pos'
  | 'card_to_card'
  | 'mixed_cash_pos'
  | 'mixed_cash_card';

export function formatCardNumber(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1-');
}

export function getCardShortLabel(card: BankCardConfig): string {
  const digits = String(card.cardNumber || '').replace(/\D/g, '');
  const tail = digits.length >= 4 ? digits.slice(-4) : digits;
  const label = card.label.trim();
  if (label && tail) return `${label} (${tail})`;
  return label || (tail ? `کارت ${tail}` : 'کارت بانکی');
}

export const SHOP_ICON_PATH = '/src/assets/images/mrfifa_app_icon_1796971331928.jpg';

export const UI_FONT_FA_OPTIONS: {
  id: UiFontFaId;
  label: string;
  sample: string;
  fontFamily: string;
}[] = [
  {
    id: 'rubik',
    label: 'روبیک (Rubik)',
    sample: 'مدیریت حرفه‌ای گیم نت',
    fontFamily: '"Rubik", "Vazirmatn", system-ui, sans-serif',
  },
  {
    id: 'vazirmatn',
    label: 'وزیرمتن (Vazirmatn)',
    sample: 'خوانا، مدرن و استاندارد',
    fontFamily: '"Vazirmatn", system-ui, sans-serif',
  },
  {
    id: 'readex',
    label: 'ریدکس پرو (Readex Pro)',
    sample: 'شیک، هندسی و خوش‌خوان',
    fontFamily: '"Readex Pro", "Vazirmatn", system-ui, sans-serif',
  },
  {
    id: 'baloo',
    label: 'بالو (Baloo Bhaijaan 2)',
    sample: 'نرم، ورزشی و دوستانه',
    fontFamily: '"Baloo Bhaijaan 2", "Vazirmatn", system-ui, sans-serif',
  },
  {
    id: 'lalezar',
    label: 'لاله‌زار (Lalezar)',
    sample: 'تیتر گیمینگ و پرقدرت',
    fontFamily: '"Lalezar", "Vazirmatn", system-ui, sans-serif',
  },
  {
    id: 'el-messiri',
    label: 'المسیری (El Messiri)',
    sample: 'زیبا، فانتزی و خاص',
    fontFamily: '"El Messiri", "Vazirmatn", system-ui, sans-serif',
  },
  {
    id: 'cairo',
    label: 'قاهره (Cairo)',
    sample: 'متقارن، تمیز و دقیق',
    fontFamily: '"Cairo", "Vazirmatn", system-ui, sans-serif',
  },
  {
    id: 'ibm-plex-ar',
    label: 'آی‌بی‌ام پلکس',
    sample: 'صنعتی و مهندسی',
    fontFamily: '"IBM Plex Sans Arabic", "Vazirmatn", system-ui, sans-serif',
  },
  {
    id: 'markazi',
    label: 'مرکزی (Markazi)',
    sample: 'کلاسیک و باوقار',
    fontFamily: '"Markazi Text", "Vazirmatn", serif',
  },
  {
    id: 'noto-kufi',
    label: 'نوتو کوفی (Noto Kufi)',
    sample: 'مستحکم و مستطیلی',
    fontFamily: '"Noto Kufi Arabic", "Vazirmatn", system-ui, sans-serif',
  },
];

export const UI_FONT_EN_OPTIONS: {
  id: UiFontEnId;
  label: string;
  sample: string;
  fontFamily: string;
}[] = [
  {
    id: 'oxanium',
    label: 'Oxanium (گیمینگ مدرن)',
    sample: '1 2 3 4 · 120,000',
    fontFamily: '"Oxanium", "Orbitron", system-ui, sans-serif',
  },
  {
    id: 'exo2',
    label: 'Exo 2 (اسپرت پیشرفته)',
    sample: '1 2 3 4 · 01:45:20',
    fontFamily: '"Exo 2", system-ui, sans-serif',
  },
  {
    id: 'chakra',
    label: 'Chakra Petch (سای-فای)',
    sample: '1 2 3 4 · mrfifa',
    fontFamily: '"Chakra Petch", system-ui, sans-serif',
  },
  {
    id: 'orbitron',
    label: 'Orbitron (آینده‌نگر)',
    sample: '1 2 3 4 · PS5 PRO',
    fontFamily: '"Orbitron", system-ui, sans-serif',
  },
  {
    id: 'teko',
    label: 'Teko (استادیومی کشیده)',
    sample: '1 2 3 4 · 250,000',
    fontFamily: '"Teko", system-ui, sans-serif',
  },
  {
    id: 'russo',
    label: 'Russo One (بولد ورزشی)',
    sample: '1 2 3 4 · GOAL',
    fontFamily: '"Russo One", system-ui, sans-serif',
  },
  {
    id: 'rajdhani',
    label: 'Rajdhani (سریع و تیز)',
    sample: '1 2 3 4 · 18:30:00',
    fontFamily: '"Rajdhani", system-ui, sans-serif',
  },
  {
    id: 'saira',
    label: 'Saira Condensed (متراکم)',
    sample: '1 2 3 4 · 360,000',
    fontFamily: '"Saira Condensed", system-ui, sans-serif',
  },
  {
    id: 'jetbrains',
    label: 'JetBrains Mono (دیجیتالی دقیق)',
    sample: '1 2 3 4 · 00:59:59',
    fontFamily: '"JetBrains Mono", ui-monospace, monospace',
  },
  {
    id: 'space-mono',
    label: 'Space Mono (رترو مونو)',
    sample: '1 2 3 4 · 1404/12',
    fontFamily: '"Space Mono", ui-monospace, monospace',
  },
];

export const BRAND_FONT_OPTIONS: {
  id: BrandFontId;
  label: string;
  className: string;
}[] = [
  { id: 'orbitron', label: 'مدرن گیمینگ', className: 'font-brand-orbitron' },
  { id: 'bebas', label: 'استادیومی کشیده', className: 'font-brand-bebas' },
  { id: 'black-ops', label: 'ورزشی قدرتمند', className: 'font-brand-black-ops' },
  { id: 'audiowide', label: 'الکترونیک', className: 'font-brand-audiowide' },
  { id: 'cinzel', label: 'کلاسیک لوکس', className: 'font-brand-cinzel' },
];

export const BRAND_SIZE_OPTIONS: {
  id: BrandSizeId;
  label: string;
  className: string;
}[] = [
  { id: 'sm', label: 'کوچک', className: 'text-base sm:text-3xl' },
  { id: 'md', label: 'متوسط', className: 'text-lg sm:text-4xl' },
  { id: 'lg', label: 'بزرگ', className: 'text-xl sm:text-5xl' },
  { id: 'xl', label: 'خیلی بزرگ', className: 'text-xl sm:text-6xl' },
];

export const BRAND_COLOR_PRESETS: { color: string; label: string }[] = [
  { color: '#ffffff', label: 'سفید درخشان' },
  { color: '#10b981', label: 'سبز زمردی' },
  { color: '#fbbf24', label: 'طلایی قهرمانی' },
  { color: '#38bdf8', label: 'آبی آسمانی' },
  { color: '#f43f5e', label: 'قرمز یاقوتی' },
  { color: '#c084fc', label: 'بنفش روشن' },
  { color: '#e2e8f0', label: 'نقره‌ای' },
];

export const BACKGROUND_COLOR_PRESETS: { color: string; label: string }[] = [
  { color: '#000000', label: 'مشکی مطلق' },
  { color: '#080d14', label: 'سرمه‌ای شب' },
  { color: '#0a1628', label: 'سرمه‌ای تیره' },
  { color: '#111827', label: 'خاکستری تیره' },
  { color: '#18181b', label: 'ذغالی مدرن' },
  { color: '#051b14', label: 'سبز تیره' },
  { color: '#1c0a12', label: 'زرشکی تیره' },
  { color: '#f1f5f9', label: 'روشن مینیمال' },
];

export const BACKGROUND_OPTIONS: {
  id: BackgroundId;
  label: string;
  image: string;
  kind: 'image';
}[] = [
  {
    id: 'arena-live',
    label: 'استادیوم و سالن گیمینگ',
    image: '/src/assets/images/gamenet_live_arena_1796970019669.jpg',
    kind: 'image',
  },
  {
    id: 'neon-fifa-pitch',
    label: 'ورزشگاه شبانه کنار کرنر',
    image: '/src/assets/images/bg_neon_fifa_pitch_1796972260968.jpg',
    kind: 'image',
  },
  {
    id: 'gaming-lounge-vip',
    label: 'اتاق VIP دو مانیتور گیم‌نت',
    image: '/src/assets/images/bg_gaming_lounge_vip_1796972259721.jpg',
    kind: 'image',
  },
  {
    id: 'trophy-cup-stage',
    label: 'جام قهرمانی روی استیج',
    image: '/src/assets/images/bg_trophy_cup_stage_1796972259819.jpg',
    kind: 'image',
  },
  {
    id: 'controller-closeup',
    label: 'نمای ماکرو دو دسته حرفه‌ای',
    image: '/src/assets/images/bg_controller_closeup_1796972260403.jpg',
    kind: 'image',
  },
  {
    id: 'night-arena-crowd',
    label: 'جایگاه ویژه رو به زمین شبانه',
    image: '/src/assets/images/bg_night_arena_crowd_1796972262760.jpg',
    kind: 'image',
  },
  {
    id: 'dark-industrial-lounge',
    label: 'سالن مدرن بتن و چوب با فوتبال',
    image: '/src/assets/images/bg_dark_industrial_lounge_1796972262958.jpg',
    kind: 'image',
  },
  {
    id: 'ucl-stadium',
    label: 'ورزشگاه شبانه لیگ قهرمانان',
    image: '/src/assets/images/bg_ucl_stadium_1796970928831.jpg',
    kind: 'image',
  },
  {
    id: 'ps5-lounge',
    label: 'سالن VIP پلی‌استیشن',
    image: '/src/assets/images/bg_ps5_lounge_1796970930223.jpg',
    kind: 'image',
  },
  {
    id: 'fifa-pitch',
    label: 'چمن خیس استادیوم',
    image: '/src/assets/images/bg_fifa_pitch_1796970929451.jpg',
    kind: 'image',
  },
  {
    id: 'esports-stage',
    label: 'استیج مسابقات گیمینگ',
    image: '/src/assets/images/bg_esports_arena_1796970929188.jpg',
    kind: 'image',
  },
  {
    id: 'lounge-dark',
    label: 'گیم‌نت مدرن تاریک',
    image: '/src/assets/images/gamenet_stadium_backdrop_1796968356122.jpg',
    kind: 'image',
  },
  {
    id: 'console-duo',
    label: 'میز کنسول و دسته‌ها',
    image: '/src/assets/images/console_station_card_1796968355718.jpg',
    kind: 'image',
  },
];

export const ALARM_SOUND_OPTIONS: { id: AlarmSoundType; label: string }[] = [
  { id: 'whistle', label: 'سوت بلند داور فوتبال' },
  { id: 'stadium', label: 'بوق پرقدرت استادیوم' },
  { id: 'champions', label: 'شیپور قهرمانی لیگ' },
  { id: 'goal', label: 'فریاد بوق گل + سوت' },
  { id: 'bell', label: 'زنگ برنجی رومیزی قوی' },
  { id: 'arcade', label: 'افکت آرکید و پیروزی' },
  { id: 'gong', label: 'گنگ کوبنده پایان راند' },
  { id: 'siren', label: 'آژیر هشدار دوگانه' },
  { id: 'chime', label: 'زنگ دیجیتال شفاف' },
  { id: 'sonar', label: 'پینگ سونار پرقدرت' },
];

export const ACCENT_COLOR_PRESETS: { color: string; label: string }[] = [
  { color: '#10b981', label: 'سبز استادیوم' },
  { color: '#0ea5e9', label: 'آبی فیروزه‌ای' },
  { color: '#f59e0b', label: 'طلایی قهرمانی' },
  { color: '#ef4444', label: 'قرمز آتشین' },
  { color: '#a855f7', label: 'بنفش گیمینگ' },
  { color: '#f97316', label: 'نارنجی انرژی' },
  { color: '#ec4899', label: 'سرخابی نئون' },
  { color: '#e2e8f0', label: 'نقره‌ای روشن' },
];

export const SURFACE_THEMES: Record<
  SurfaceThemeId,
  {
    label: string;
    cardBg: string;
    headerBg: string;
    pageBg: string;
    lightCardBg: string;
    lightHeaderBg: string;
    lightPageBg: string;
  }
> = {
  slate: {
    label: 'سرمه‌ای تیره',
    cardBg: 'rgba(15, 23, 36, 0.16)',
    headerBg: 'rgba(8, 13, 20, 0.24)',
    pageBg: '#080d14',
    lightCardBg: 'rgba(255, 255, 255, 0.18)',
    lightHeaderBg: 'rgba(255, 255, 255, 0.26)',
    lightPageBg: '#f1f5f9',
  },
  obsidian: {
    label: 'مشکی مطلق',
    cardBg: 'rgba(12, 12, 15, 0.18)',
    headerBg: 'rgba(7, 7, 9, 0.26)',
    pageBg: '#060608',
    lightCardBg: 'rgba(250, 250, 252, 0.19)',
    lightHeaderBg: 'rgba(255, 255, 255, 0.28)',
    lightPageBg: '#f4f4f5',
  },
  graphite: {
    label: 'ذغالی مدرن',
    cardBg: 'rgba(24, 24, 29, 0.16)',
    headerBg: 'rgba(16, 16, 20, 0.24)',
    pageBg: '#101014',
    lightCardBg: 'rgba(248, 250, 252, 0.18)',
    lightHeaderBg: 'rgba(255, 255, 255, 0.26)',
    lightPageBg: '#eef2f6',
  },
  'emerald-dark': {
    label: 'چمن شبانه',
    cardBg: 'rgba(9, 24, 20, 0.16)',
    headerBg: 'rgba(5, 15, 12, 0.24)',
    pageBg: '#050f0c',
    lightCardBg: 'rgba(240, 253, 244, 0.2)',
    lightHeaderBg: 'rgba(247, 254, 249, 0.28)',
    lightPageBg: '#ecfdf5',
  },
  'crimson-dark': {
    label: 'زرشکی تیره',
    cardBg: 'rgba(26, 13, 19, 0.16)',
    headerBg: 'rgba(16, 8, 12, 0.24)',
    pageBg: '#10080c',
    lightCardBg: 'rgba(255, 245, 247, 0.2)',
    lightHeaderBg: 'rgba(255, 250, 251, 0.28)',
    lightPageBg: '#fff1f2',
  },
};

export const SCHEMA_LIMITS = {
  CUSTOMER_NAME_MAX: 80,
  FIRST_NAME_MAX: 60,
  LAST_NAME_MAX: 60,
  PHONE_MIN: 4,
  PHONE_MAX: 20,
  POS_REF_MAX: 60,
  POS_ENDPOINT_MAX: 200,
  TX_NOTE_MAX: 120,
  DEBTOR_NOTE_MAX: 150,
  CO_OWNER_EMAIL_MAX: 120,
  DEVICE_ID_MAX: 64,
  DEVICE_LABEL_MAX: 60,
  ALERT_TITLE_MAX: 80,
  ALERT_DETAILS_MAX: 180,
  BUFFET_SUMMARY_MAX: 200,
  COFFEE_ITEMS_MAX: 200,
  MAX_AMOUNT: 500000000,
  MAX_RATE: 100000000,
  MAX_DURATION_MIN: 1440,
  EXPENSE_TITLE_MAX: 100,
  OPERATOR_NAME_MAX: 60,
  SHIFT_LABEL_MAX: 40,
  TOURNAMENT_TITLE_MAX: 80,
  TOURNAMENT_PRIZE_MAX: 120,
  LOYALTY_HOURS_MIN: 1,
  LOYALTY_HOURS_MAX: 100,
} as const;

export type BuffetCategoryId = 'coffee' | 'pastry' | 'drinks';

export type BuffetItemIconKey =
  | 'espresso'
  | 'americano'
  | 'latte'
  | 'cappuccino'
  | 'chocolate-cake'
  | 'vanilla-cake'
  | 'koloocheh'
  | 'biscuit'
  | 'juice'
  | 'soda'
  | 'delster'
  | 'water';

export interface BuffetMenuItem {
  id: string;
  name: string;
  subtitle: string;
  category: BuffetCategoryId;
  defaultPrice: number;
  image: string;
  iconKey: BuffetItemIconKey;
  isCoffee: boolean;
}

export const BUFFET_CATEGORIES: {
  id: BuffetCategoryId;
  label: string;
  description: string;
}[] = [
  {
    id: 'coffee',
    label: 'قهوه',
    description: 'اسپرسو، آمریکانو، لاته و کاپوچینو (قابل ثبت جداگانه برای بار قهوه)',
  },
  {
    id: 'pastry',
    label: 'کیک و کلوچه',
    description: 'انواع کیک تازه، کلوچه سنتی و بیسکویت',
  },
  {
    id: 'drinks',
    label: 'نوشیدنی‌های ساده',
    description: 'آب میوه، نوشابه، دلستر خنک و آب معدنی',
  },
];

export const BUFFET_MENU_ITEMS: BuffetMenuItem[] = [
  // 1. Coffee
  {
    id: 'coffee-espresso',
    name: 'اسپرسو',
    subtitle: 'شات تازه دبل رست‌تیره',
    category: 'coffee',
    defaultPrice: 55000,
    image: '/src/assets/images/buffet_espresso_1796981016289.jpg',
    iconKey: 'espresso',
    isCoffee: true,
  },
  {
    id: 'coffee-americano',
    name: 'آمریکانو',
    subtitle: 'اسپرسو رقیق‌شده داغ',
    category: 'coffee',
    defaultPrice: 65000,
    image: '/src/assets/images/buffet_espresso_1796981016289.jpg',
    iconKey: 'americano',
    isCoffee: true,
  },
  {
    id: 'coffee-latte',
    name: 'لاته',
    subtitle: 'شیر بخاردهی‌شده با فوم لطیف',
    category: 'coffee',
    defaultPrice: 85000,
    image: '/src/assets/images/buffet_latte_cappuccino_1796981017450.jpg',
    iconKey: 'latte',
    isCoffee: true,
  },
  {
    id: 'coffee-cappuccino',
    name: 'کاپوچینو',
    subtitle: 'فوم غلیظ و پودر کاکائو',
    category: 'coffee',
    defaultPrice: 80000,
    image: '/src/assets/images/buffet_latte_cappuccino_1796981017450.jpg',
    iconKey: 'cappuccino',
    isCoffee: true,
  },
  // 2. Pastry / Cake & Cookies
  {
    id: 'pastry-choco-cake',
    name: 'کیک شکلاتی',
    subtitle: 'اسلایس کیک خیس شکلاتی',
    category: 'pastry',
    defaultPrice: 75000,
    image: '/src/assets/images/buffet_cake_1796981015737.jpg',
    iconKey: 'chocolate-cake',
    isCoffee: false,
  },
  {
    id: 'pastry-vanilla-cake',
    name: 'کیک وانیلی و کارامل',
    subtitle: 'اسلایس کیک نرم عصرانه',
    category: 'pastry',
    defaultPrice: 70000,
    image: '/src/assets/images/buffet_cake_1796981015737.jpg',
    iconKey: 'vanilla-cake',
    isCoffee: false,
  },
  {
    id: 'pastry-koloocheh',
    name: 'کلوچه گردویی',
    subtitle: 'کلوچه تازه با مغز گردو',
    category: 'pastry',
    defaultPrice: 45000,
    image: '/src/assets/images/buffet_cookies_1796981017803.jpg',
    iconKey: 'koloocheh',
    isCoffee: false,
  },
  {
    id: 'pastry-biscuit',
    name: 'بیسکویت و کوکی',
    subtitle: 'کوکی شکلاتی و بیسکویت ترد',
    category: 'pastry',
    defaultPrice: 40000,
    image: '/src/assets/images/buffet_cookies_1796981017803.jpg',
    iconKey: 'biscuit',
    isCoffee: false,
  },
  // 3. Simple Drinks
  {
    id: 'drink-juice',
    name: 'آب میوه',
    subtitle: 'آب میوه خنک طبیعی / قوطی',
    category: 'drinks',
    defaultPrice: 50000,
    image: '/src/assets/images/buffet_juice_water_1796981018311.jpg',
    iconKey: 'juice',
    isCoffee: false,
  },
  {
    id: 'drink-soda',
    name: 'نوشابه',
    subtitle: 'نوشابه خنک قوطی / شیشه',
    category: 'drinks',
    defaultPrice: 35000,
    image: '/src/assets/images/buffet_soda_delster_1796981017399.jpg',
    iconKey: 'soda',
    isCoffee: false,
  },
  {
    id: 'drink-delster',
    name: 'دلستر',
    subtitle: 'ماءالشعیر خنک طعم‌دار',
    category: 'drinks',
    defaultPrice: 45000,
    image: '/src/assets/images/buffet_soda_delster_1796981017399.jpg',
    iconKey: 'delster',
    isCoffee: false,
  },
  {
    id: 'drink-water',
    name: 'آب معدنی',
    subtitle: 'آب معدنی خنک ۵۰۰ میلی‌لیتر',
    category: 'drinks',
    defaultPrice: 15000,
    image: '/src/assets/images/buffet_juice_water_1796981018311.jpg',
    iconKey: 'water',
    isCoffee: false,
  },
];

export type CoffeeOrderStatus = 'queued' | 'preparing' | 'ready' | 'delivered';
export type CoffeeOrderPaymentStatus =
  | 'paid_cash'
  | 'paid_pos'
  | 'paid_card_to_card'
  | 'added_to_station'
  | 'unpaid';

export interface CoffeeOrderRecord {
  id: string;
  stationNumber: 0 | 1 | 2 | 3 | 4;
  customerName: string;
  itemsSummary: string;
  totalAmount: number;
  status: CoffeeOrderStatus;
  paymentStatus: CoffeeOrderPaymentStatus;
  jalaliDate: string;
  jalaliTime: string;
  note: string;
  createdAtMs: number;
}

export type VoiceGender = 'male' | 'female';
export type VoiceRepeatMode = 'once' | 'alarm';

export interface ShopSettings {
  rate2Controllers: number;
  rate3Controllers: number;
  rate4Controllers: number;
  dailyCostPerConsole: number;
  posMode: PosMode;
  posEndpoint: string;
  soundEnabled: boolean;
  voiceAlertsEnabled?: boolean;
  voiceGender?: VoiceGender;
  voiceName?: string;
  voiceRepeatMode?: VoiceRepeatMode;
  themeColor: string;
  surfaceTheme: SurfaceThemeId;
  backgroundId: BackgroundId;
  bgColor?: string;
  brandColor: string;
  brandFont: BrandFontId;
  brandSize: BrandSizeId;
  uiFontFa: UiFontFaId;
  uiFontEn: UiFontEnId;
  overtimeRatePerHour: number;
  extraRoundPrice: number;
  coPlayerRatePerHour: number;
  roundingStep: RoundingStep;
  coOwnerEmail: string;
  tamperAlertsEnabled: boolean;
  colorMode: ColorMode;
  statsPinHash?: string;
  loyaltyHoursTarget?: number;
  stationColors?: StationColorMap;
  stationTitleSize?: StationTitleSizeId;
  bankCards?: BankCardConfig[];
  debtorSyncEnabled?: boolean;
  debtorWebhookUrl?: string;
}

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  rate2Controllers: 100000,
  rate3Controllers: 130000,
  rate4Controllers: 160000,
  dailyCostPerConsole: 0,
  posMode: 'manual',
  posEndpoint: 'http://localhost:8080/api/pos/pay',
  soundEnabled: true,
  voiceAlertsEnabled: true,
  voiceGender: 'male',
  voiceName: '',
  voiceRepeatMode: 'once',
  themeColor: '#10b981',
  surfaceTheme: 'slate',
  backgroundId: 'solid-color',
  bgColor: '#080d14',
  brandColor: '#ffffff',
  brandFont: 'orbitron',
  brandSize: 'lg',
  uiFontFa: 'vazirmatn',
  uiFontEn: 'oxanium',
  overtimeRatePerHour: 0,
  extraRoundPrice: 30000,
  coPlayerRatePerHour: 30000,
  roundingStep: 5000,
  coOwnerEmail: '',
  tamperAlertsEnabled: true,
  colorMode: 'dark',
  statsPinHash: '',
  loyaltyHoursTarget: 10,
  stationColors: { ...DEFAULT_STATION_COLORS },
  stationTitleSize: 'lg',
  bankCards: [],
  debtorSyncEnabled: false,
  debtorWebhookUrl: '',
};

export interface DailyDeviceAmounts {
  pos: number;
  cash: number;
  cardToCard: number;
  debt: number;
  cardAndPos: number;
  cashAndPos: number;
}

export interface DailyDeviceOverride {
  pos?: number;
  cash?: number;
  cardToCard?: number;
  debt?: number;
  cardAndPos?: number;
  cashAndPos?: number;
  updatedJalaliDate?: string;
  updatedJalaliTime?: string;
}

export interface DailyRevenueOverrideEntry {
  jalaliDate: string;
  devices: Partial<Record<'1' | '2' | '3' | '4', DailyDeviceOverride>>;
  manualProfitOverride?: number | null;
  updatedJalaliDate?: string;
  updatedJalaliTime?: string;
}

export type DailyRevenueOverridesMap = Record<string, DailyRevenueOverrideEntry>;

export interface CoPlayerState {
  status: StationStatus;
  mode: SessionMode;
  startTimeMs: number;
  targetEndTimeMs: number;
  durationMinutes: number;
  isPaused: boolean;
  pausedAtMs: number;
  accumulatedPausedMs: number;
  customerName: string;
  alert5Sent?: boolean;
  alertEndSent?: boolean;
}

export const createDefaultCoPlayer = (): CoPlayerState => ({
  status: 'idle',
  mode: 'timed',
  startTimeMs: 0,
  targetEndTimeMs: 0,
  durationMinutes: 60,
  isPaused: false,
  pausedAtMs: 0,
  accumulatedPausedMs: 0,
  customerName: '',
  alert5Sent: false,
  alertEndSent: false,
});

export interface StationState {
  stationNumber: 1 | 2 | 3 | 4;
  status: StationStatus;
  mode: SessionMode;
  controllers: ControllerCount;
  startTimeMs: number;
  targetEndTimeMs: number;
  durationMinutes: number;
  isPaused: boolean;
  pausedAtMs: number;
  accumulatedPausedMs: number;
  alarmSound: AlarmSoundType;
  customerName: string;
  roundingMode: RoundingMode;
  manualAdjustment?: number;
  buffetAmount: number;
  buffetSummary: string;
  extraRounds: number;
  coPlayer: CoPlayerState;
  prepaidAmount?: number;
  prepaidMethod?: PrepaidMethod;
  prepaidCashAmount?: number;
  prepaidCardId?: string;
  prepaidRef?: string;
  alert5Sent?: boolean;
  alertEndSent?: boolean;
}

const DEFAULT_ALARMS: Record<1 | 2 | 3 | 4, AlarmSoundType> = {
  1: 'whistle',
  2: 'bell',
  3: 'arcade',
  4: 'stadium',
};

export const createInitialStations = (): StationState[] =>
  ([1, 2, 3, 4] as const).map((num) => ({
    stationNumber: num,
    status: 'idle',
    mode: 'timed',
    controllers: 2,
    startTimeMs: 0,
    targetEndTimeMs: 0,
    durationMinutes: 60,
    isPaused: false,
    pausedAtMs: 0,
    accumulatedPausedMs: 0,
    alarmSound: DEFAULT_ALARMS[num],
    customerName: '',
    roundingMode: 'none',
    manualAdjustment: 0,
    buffetAmount: 0,
    buffetSummary: '',
    extraRounds: 0,
    coPlayer: createDefaultCoPlayer(),
    alert5Sent: false,
    alertEndSent: false,
    prepaidAmount: 0,
    prepaidMethod: 'none',
    prepaidCashAmount: 0,
    prepaidCardId: '',
    prepaidRef: '',
  }));

export interface TransactionRecord {
  id: string;
  stationNumber: 0 | 1 | 2 | 3 | 4;
  type: 'session' | 'debt_payment' | 'buffet' | 'coffee';
  controllers: ControllerCount;
  mode: 'timed' | 'open' | 'debt' | 'buffet' | 'coffee';
  startTimeMs: number;
  endTimeMs: number;
  durationSeconds: number;
  amount: number;
  paymentMethod: PaymentMethod;
  posRef: string;
  jalaliDate: string;
  jalaliMonth: string;
  jalaliTime: string;
  note: string;
  cardId?: string;
  cardLabel?: string;
  adjustmentAmount?: number;
}

export interface DebtorRecord {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  amount: number;
  originalAmount: number;
  stationNumber: 0 | 1 | 2 | 3 | 4;
  durationSeconds?: number;
  jalaliDate: string;
  jalaliTime: string;
  status: DebtorStatus;
  note: string;
  dueDate?: string;
  sourceProgram?: 'mrfifa' | 'debtor_ledger';
  lastUpdatedBy?: string;
  settledMethod?: PaymentMethod | 'none';
  settledCardId?: string;
  settledRef?: string;
}

export interface SharedAiEventRecord {
  id: string;
  type: string;
  payload: string;
  sourceProgram: 'mrfifa' | 'debtor_ledger';
  lastUpdatedBy?: string;
  createdAtMs: number;
}

export interface AiProposedDebtorAction {
  kind: 'add_debt' | 'edit_debt' | 'settle_debt';
  debtorId?: string;
  firstName: string;
  lastName: string;
  amount: number;
  previousAmount?: number;
  paymentMethod?: 'cash' | 'pos' | 'card_to_card';
  note: string;
  reason: string;
}

export type AlertCategory =
  | 'time'
  | 'controllers'
  | 'session'
  | 'rounding'
  | 'settings'
  | 'debtor'
  | 'transaction'
  | 'buffet'
  | 'coffee'
  | 'waitlist'
  | 'customer'
  | 'expense'
  | 'shift'
  | 'tournament'
  | 'credit';

export interface ActivityAlert {
  id: string;
  deviceId: string;
  deviceLabel: string;
  stationNumber: 0 | 1 | 2 | 3 | 4;
  category: AlertCategory;
  actionTitle: string;
  details: string;
  jalaliDate: string;
  jalaliTime: string;
  createdAtMs: number;
}

export interface WaitlistEntry {
  id: string;
  customerName: string;
  phone: string;
  controllers: ControllerCount;
  preferredMinutes: number;
  note: string;
  jalaliDate: string;
  jalaliTime: string;
  createdAtMs: number;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  parentPhone?: string;
  /** Signed balance in Toman: negative = debt (بدهکار), 0 = settled, positive = credit (طلبکار) */
  accountBalance?: number;
  visitsCount: number;
  totalPlayedMinutes: number;
  loyaltyMinutes: number;
  totalSpent: number;
  freeHoursRedeemed: number;
  defaultDiscountPercent: number;
  note: string;
  lastVisitJalali: string;
  createdAtMs: number;
}

export type CreditEntryType = 'charge' | 'credit' | 'parent_deposit';

export interface CreditLedgerEntry {
  id: string;
  customerId: string;
  customerName: string;
  type: CreditEntryType;
  amount: number;
  balanceAfter: number;
  paymentMethod: PaymentMethod | 'none';
  callerPhone: string;
  note: string;
  status: 'confirmed';
  stationNumber: 0 | 1 | 2 | 3 | 4;
  jalaliDate: string;
  jalaliTime: string;
  createdAtMs: number;
}

export type ExpenseCategory =
  | 'buffet_stock'
  | 'maintenance'
  | 'utilities'
  | 'rent'
  | 'salary'
  | 'other';

export const EXPENSE_CATEGORY_OPTIONS: {
  id: ExpenseCategory;
  label: string;
}[] = [
  { id: 'buffet_stock', label: 'خرید بوفه و کافه' },
  { id: 'maintenance', label: 'تعمیر دسته و دستگاه' },
  { id: 'utilities', label: 'آب، برق، گاز و اینترنت' },
  { id: 'rent', label: 'اجاره و شارژ' },
  { id: 'salary', label: 'حقوق و دستمزد' },
  { id: 'other', label: 'سایر هزینه‌ها' },
];

export function getExpenseCategoryLabel(cat: ExpenseCategory): string {
  return (
    EXPENSE_CATEGORY_OPTIONS.find((item) => item.id === cat)?.label ??
    'سایر هزینه‌ها'
  );
}

export interface ExpenseRecord {
  id: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  paymentMethod: PaymentMethod;
  jalaliDate: string;
  jalaliMonth: string;
  jalaliTime: string;
  note: string;
  createdAtMs: number;
}

export interface ShiftClosingRecord {
  id: string;
  operatorName: string;
  shiftLabel: string;
  openingCash: number;
  cashIncome: number;
  posIncome: number;
  cardToCardIncome: number;
  totalIncome: number;
  cashExpenses: number;
  totalExpenses: number;
  expectedCashInDrawer: number;
  countedCash: number;
  cashDifference: number;
  netProfit: number;
  transactionsCount: number;
  note: string;
  jalaliDate: string;
  jalaliTime: string;
  createdAtMs: number;
}

export interface TournamentMatch {
  id: string;
  round: 1 | 2 | 3;
  slot: number;
  playerA: string;
  playerB: string;
  scoreA: number;
  scoreB: number;
  winner: string;
}

export type TournamentStatus = 'active' | 'finished';

export interface TournamentRecord {
  id: string;
  title: string;
  size: 4 | 8;
  entryFee: number;
  prizeNote: string;
  status: TournamentStatus;
  champion: string;
  players: string[];
  matches: TournamentMatch[];
  jalaliDate: string;
  createdAtMs: number;
}

export function buildTournamentBracket(
  size: 4 | 8,
  players: string[],
): TournamentMatch[] {
  const padded = Array.from({ length: size }, (_, i) =>
    String(players[i] || `بازیکن ${i + 1}`).trim() || `بازیکن ${i + 1}`,
  );
  const matches: TournamentMatch[] = [];
  if (size === 4) {
    matches.push(
      {
        id: 'r1_m0',
        round: 1,
        slot: 0,
        playerA: padded[0],
        playerB: padded[1],
        scoreA: -1,
        scoreB: -1,
        winner: '',
      },
      {
        id: 'r1_m1',
        round: 1,
        slot: 1,
        playerA: padded[2],
        playerB: padded[3],
        scoreA: -1,
        scoreB: -1,
        winner: '',
      },
      {
        id: 'r2_m0',
        round: 2,
        slot: 0,
        playerA: '',
        playerB: '',
        scoreA: -1,
        scoreB: -1,
        winner: '',
      },
    );
  } else {
    for (let i = 0; i < 4; i++) {
      matches.push({
        id: `r1_m${i}`,
        round: 1,
        slot: i,
        playerA: padded[i * 2],
        playerB: padded[i * 2 + 1],
        scoreA: -1,
        scoreB: -1,
        winner: '',
      });
    }
    matches.push(
      {
        id: 'r2_m0',
        round: 2,
        slot: 0,
        playerA: '',
        playerB: '',
        scoreA: -1,
        scoreB: -1,
        winner: '',
      },
      {
        id: 'r2_m1',
        round: 2,
        slot: 1,
        playerA: '',
        playerB: '',
        scoreA: -1,
        scoreB: -1,
        winner: '',
      },
      {
        id: 'r3_m0',
        round: 3,
        slot: 0,
        playerA: '',
        playerB: '',
        scoreA: -1,
        scoreB: -1,
        winner: '',
      },
    );
  }
  return matches;
}
