import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  CakeSlice,
  Check,
  CheckCircle2,
  Citrus,
  Clock,
  Coffee,
  Cookie,
  CupSoda,
  Droplets,
  Edit3,
  Flame,
  Gamepad2,
  GlassWater,
  Minus,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  Wine,
} from 'lucide-react';
import {
  BUFFET_CATEGORIES,
  BUFFET_MENU_ITEMS,
  SURFACE_THEMES,
  type BuffetCategoryId,
  type BuffetItemIconKey,
  type BuffetMenuItem,
  type CoffeeOrderPaymentStatus,
  type CoffeeOrderRecord,
  type CoffeeOrderStatus,
  type PaymentMethod,
  type ShopSettings,
  type StationState,
} from '../types/gamenet';
import { formatToman, toEnglishDigits } from '../utils/jalali';
import { getContrastTextColor, hexToRgba } from '../utils/theme';

interface BuffetPanelProps {
  settings: ShopSettings;
  stations: StationState[];
  cartQuantities: Record<string, number>;
  priceOverrides: Record<string, number>;
  coffeeOrders: CoffeeOrderRecord[];
  selectedStation: 1 | 2 | 3 | 4;
  onSelectStation: (stationNumber: 1 | 2 | 3 | 4) => void;
  onUpdateCartQty: (itemId: string, delta: number) => void;
  onUpdateItemPrice: (itemId: string, price: number) => void;
  onResetAllPrices: () => void;
  onQuickStandaloneCoffee: (params: {
    item: BuffetMenuItem;
    price: number;
    stationNumber: 0 | 1 | 2 | 3 | 4;
    paymentStatus: CoffeeOrderPaymentStatus;
    customerName: string;
  }) => Promise<void>;
  onAdvanceCoffeeStatus: (
    orderId: string,
    nextStatus: CoffeeOrderStatus,
  ) => Promise<void>;
  onSettleCoffeeOrder: (
    order: CoffeeOrderRecord,
    method: PaymentMethod,
  ) => Promise<void>;
  onDeleteCoffeeOrder: (orderId: string) => Promise<void>;
  onBackToConsoles: () => void;
}

function renderItemIcon(iconKey: BuffetItemIconKey, className = 'w-4 h-4') {
  switch (iconKey) {
    case 'espresso':
      return <Flame className={className} />;
    case 'americano':
    case 'latte':
    case 'cappuccino':
      return <Coffee className={className} />;
    case 'chocolate-cake':
    case 'vanilla-cake':
      return <CakeSlice className={className} />;
    case 'koloocheh':
    case 'biscuit':
      return <Cookie className={className} />;
    case 'juice':
      return <Citrus className={className} />;
    case 'soda':
      return <CupSoda className={className} />;
    case 'delster':
      return <Wine className={className} />;
    case 'water':
      return <Droplets className={className} />;
    default:
      return <GlassWater className={className} />;
  }
}

function getCategoryIcon(id: BuffetCategoryId, className = 'w-4 h-4') {
  if (id === 'coffee') return <Coffee className={className} />;
  if (id === 'pastry') return <CakeSlice className={className} />;
  return <CupSoda className={className} />;
}

const COFFEE_STATUS_META: Record<
  CoffeeOrderStatus,
  { label: string; nextLabel?: string; nextStatus?: CoffeeOrderStatus; badgeClass: string }
> = {
  queued: {
    label: 'در صف قهوه‌ساز',
    nextLabel: 'شروع آماده‌سازی',
    nextStatus: 'preparing',
    badgeClass:
      'bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-400/45',
  },
  preparing: {
    label: 'در حال آماده‌سازی',
    nextLabel: 'آماده تحویل شد',
    nextStatus: 'ready',
    badgeClass:
      'bg-sky-500/20 text-sky-800 dark:text-sky-200 border-sky-400/45',
  },
  ready: {
    label: 'آماده تحویل',
    nextLabel: 'تحویل به مشتری',
    nextStatus: 'delivered',
    badgeClass:
      'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-400/45',
  },
  delivered: {
    label: 'تحویل داده شد',
    badgeClass:
      'bg-slate-500/20 text-slate-700 dark:text-slate-300 border-slate-400/35',
  },
};

export const BuffetPanel: React.FC<BuffetPanelProps> = ({
  settings,
  stations,
  cartQuantities,
  priceOverrides,
  coffeeOrders,
  selectedStation,
  onSelectStation,
  onUpdateCartQty,
  onUpdateItemPrice,
  onResetAllPrices,
  onQuickStandaloneCoffee,
  onAdvanceCoffeeStatus,
  onSettleCoffeeOrder,
  onDeleteCoffeeOrder,
  onBackToConsoles,
}) => {
  const [subTab, setSubTab] = useState<'menu' | 'coffee-bar'>('menu');
  const [activeCategory, setActiveCategory] = useState<'all' | BuffetCategoryId>('all');
  const [editingPrices, setEditingPrices] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [coffeeTargetStation, setCoffeeTargetStation] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [coffeeCustomerName, setCoffeeCustomerName] = useState('');
  const [coffeeToast, setCoffeeToast] = useState('');

  const isDark = settings.colorMode !== 'light';
  const accent = settings.themeColor || '#10b981';
  const accentFg = getContrastTextColor(accent);
  const surface = SURFACE_THEMES[settings.surfaceTheme] ?? SURFACE_THEMES.slate;

  const catalog = useMemo(
    () =>
      BUFFET_MENU_ITEMS.map((item) => ({
        ...item,
        price:
          typeof priceOverrides[item.id] === 'number' && priceOverrides[item.id] >= 0
            ? priceOverrides[item.id]
            : item.defaultPrice,
      })),
    [priceOverrides],
  );

  const visibleCategories = useMemo(() => {
    if (activeCategory === 'all') return BUFFET_CATEGORIES;
    return BUFFET_CATEGORIES.filter((c) => c.id === activeCategory);
  }, [activeCategory]);

  const activeCoffeeCount = useMemo(
    () => coffeeOrders.filter((o) => o.status !== 'delivered').length,
    [coffeeOrders],
  );

  const totalCartItems = useMemo(
    () => Object.values(cartQuantities).reduce((s, n) => s + (n > 0 ? n : 0), 0),
    [cartQuantities],
  );

  const handleQuickCoffee = async (
    item: BuffetMenuItem & { price: number },
    paymentStatus: CoffeeOrderPaymentStatus,
  ) => {
    const st =
      coffeeTargetStation > 0
        ? stations.find((s) => s.stationNumber === coffeeTargetStation)
        : undefined;
    await onQuickStandaloneCoffee({
      item,
      price: item.price,
      stationNumber: coffeeTargetStation,
      paymentStatus,
      customerName: coffeeCustomerName.trim() || st?.customerName || '',
    });
    setCoffeeCustomerName('');
    setCoffeeToast(`سفارش جداگانه «${item.name}» به صف قهوه‌ساز اضافه شد`);
    window.setTimeout(() => setCoffeeToast(''), 2600);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-4 sm:space-y-5 pb-20"
    >
      {/* Top Buffet Glass Header Card */}
      <div
        style={{ backgroundColor: isDark ? surface.cardBg : surface.lightCardBg }}
        className="glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl p-3.5 sm:p-5 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 shadow-md border border-white/25"
              style={{ backgroundColor: hexToRgba(accent, 0.2), color: accent }}
            >
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black text-slate-900 dark:text-white truncate">
                بوفه و کافه mrfifa
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                سفارش قهوه، کیک و نوشیدنی با اتصال مستقیم به فاکتور دستگاه‌ها
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setEditingPrices((v) => !v)}
              style={
                editingPrices
                  ? { backgroundColor: accent, color: accentFg }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer whitespace-nowrap ${
                editingPrices
                  ? 'border-transparent shadow-sm'
                  : 'bg-white/45 dark:bg-white/5 hover:bg-white/75 dark:hover:bg-white/10 border-white/40 dark:border-white/15 text-slate-800 dark:text-slate-100'
              }`}
            >
              {editingPrices ? <Check className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
              <span>{editingPrices ? 'اتمام ویرایش قیمت' : 'ویرایش قیمت‌ها'}</span>
            </button>

            <button
              type="button"
              onClick={onBackToConsoles}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/45 dark:bg-white/5 hover:bg-white/75 dark:hover:bg-white/10 border border-white/40 dark:border-white/15 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-all cursor-pointer whitespace-nowrap"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>بازگشت به دستگاه‌ها</span>
            </button>
          </div>
        </div>

        {/* Sub-Tabs + Target Console Quick Picker */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/25 dark:border-white/10">
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white/35 dark:bg-black/35 border border-white/35 dark:border-white/15">
            <button
              type="button"
              onClick={() => setSubTab('menu')}
              style={
                subTab === 'menu'
                  ? { backgroundColor: accent, color: accentFg }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                subTab === 'menu'
                  ? 'shadow-sm'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>منوی بوفه و کافه</span>
              {totalCartItems > 0 ? (
                <span className="font-digits px-1.5 py-0.5 rounded bg-black/20 text-[10px] leading-none">
                  {totalCartItems}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => setSubTab('coffee-bar')}
              style={
                subTab === 'coffee-bar'
                  ? { backgroundColor: accent, color: accentFg }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                subTab === 'coffee-bar'
                  ? 'shadow-sm'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <Coffee className="w-3.5 h-3.5" />
              <span>سفارش جداگانه قهوه (بار)</span>
              {activeCoffeeCount > 0 ? (
                <span className="font-digits px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black leading-none">
                  {activeCoffeeCount}
                </span>
              ) : null}
            </button>
          </div>

          {/* Active Target Console Selector */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 font-semibold">
              <Gamepad2 className="w-3.5 h-3.5" style={{ color: accent }} />
              <span>دستگاه مقصد سبد:</span>
            </span>
            <div className="flex items-center gap-1">
              {stations.map((st) => {
                const isSelected = selectedStation === st.stationNumber;
                return (
                  <button
                    key={st.stationNumber}
                    type="button"
                    onClick={() => onSelectStation(st.stationNumber)}
                    style={
                      isSelected
                        ? { backgroundColor: accent, color: accentFg }
                        : undefined
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-digits font-extrabold border transition-all cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'border-transparent shadow-sm'
                        : 'bg-white/40 dark:bg-black/30 border-white/35 dark:border-white/15 text-slate-800 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-white/10'
                    }`}
                  >
                    {st.stationNumber}
                    {st.status !== 'idle' ? ' ●' : ''}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {coffeeToast ? (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card-surface rounded-xl border border-amber-400/50 bg-amber-500/20 px-4 py-2.5 text-xs font-bold text-amber-900 dark:text-amber-100 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-amber-500 shrink-0" />
          <span>{coffeeToast}</span>
        </motion.div>
      ) : null}

      <AnimatePresence mode="wait" initial={false}>
        {subTab === 'menu' ? (
          <motion.div
            key="buffet-menu-view"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-4 sm:space-y-5"
          >
            {/* Category Filter Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveCategory('all')}
                  style={
                    activeCategory === 'all'
                      ? { backgroundColor: accent, color: accentFg }
                      : undefined
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    activeCategory === 'all'
                      ? 'border-transparent shadow-sm'
                      : 'bg-white/35 dark:bg-black/35 border-white/35 dark:border-white/15 text-slate-800 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>همه دسته‌ها</span>
                </button>
                {BUFFET_CATEGORIES.map((cat) => {
                  const active = activeCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveCategory(cat.id)}
                      style={
                        active
                          ? { backgroundColor: accent, color: accentFg }
                          : undefined
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-transparent shadow-sm'
                          : 'bg-white/35 dark:bg-black/35 border-white/35 dark:border-white/15 text-slate-800 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10'
                      }`}
                    >
                      {getCategoryIcon(cat.id, 'w-3.5 h-3.5')}
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>

              {editingPrices ? (
                <button
                  type="button"
                  onClick={onResetAllPrices}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-xs font-bold text-rose-700 dark:text-rose-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>بازنشانی قیمت‌های پیش‌فرض</span>
                </button>
              ) : null}
            </div>

            {/* Category Sections */}
            {visibleCategories.map((category) => {
              const items = catalog.filter((i) => i.category === category.id);
              return (
                <section
                  key={category.id}
                  style={{
                    backgroundColor: isDark ? surface.cardBg : surface.lightCardBg,
                  }}
                  className="glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl p-3.5 sm:p-5 space-y-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/25 dark:border-white/10">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center border border-white/25"
                        style={{
                          backgroundColor: hexToRgba(
                            category.id === 'coffee' ? '#f59e0b' : accent,
                            0.18,
                          ),
                          color: category.id === 'coffee' ? '#f59e0b' : accent,
                        }}
                      >
                        {getCategoryIcon(category.id, 'w-4 h-4')}
                      </div>
                      <div>
                        <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                          {category.label}
                        </h2>
                        <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300">
                          {category.description}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {items.map((item) => {
                      const qty = cartQuantities[item.id] || 0;
                      const isImgBroken = brokenImages[item.id];
                      return (
                        <div
                          key={item.id}
                          className={`rounded-2xl border p-3 flex flex-col justify-between gap-3 transition-all duration-200 ${
                            qty > 0
                              ? 'bg-white/55 dark:bg-black/45 shadow-md'
                              : 'bg-white/35 dark:bg-black/30 border-white/35 dark:border-white/15 hover:bg-white/50 dark:hover:bg-black/40'
                          }`}
                          style={
                            qty > 0
                              ? { borderColor: hexToRgba(accent, 0.65) }
                              : undefined
                          }
                        >
                          {/* Top Row: Thumbnail Photo/Icon + Name & Price */}
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="relative w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-xl overflow-hidden border border-white/30 dark:border-white/15 bg-slate-900/80 shrink-0 shadow-sm">
                              {!isImgBroken ? (
                                <img
                                  src={item.image}
                                  alt={item.name}
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setBrokenImages((prev) => ({
                                      ...prev,
                                      [item.id]: true,
                                    }))
                                  }
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div
                                  className="w-full h-full flex items-center justify-center"
                                  style={{
                                    background: `linear-gradient(135deg, ${hexToRgba(
                                      accent,
                                      0.25,
                                    )}, rgba(15, 23, 42, 0.9))`,
                                  }}
                                >
                                  {renderItemIcon(item.iconKey, 'w-7 h-7 text-white')}
                                </div>
                              )}
                              <div className="absolute bottom-1 right-1 w-6 h-6 rounded-lg bg-black/70 backdrop-blur-md border border-white/20 flex items-center justify-center text-white">
                                {renderItemIcon(
                                  item.iconKey,
                                  'w-3.5 h-3.5 text-amber-300',
                                )}
                              </div>
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <h3 className="text-sm sm:text-base font-extrabold text-slate-950 dark:text-white truncate">
                                {item.name}
                              </h3>
                              <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-1">
                                {item.subtitle}
                              </p>
                              {editingPrices ? (
                                <div className="pt-0.5">
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    dir="ltr"
                                    value={item.price}
                                    onChange={(e) => {
                                      const val = Number(
                                        toEnglishDigits(e.target.value).replace(
                                          /[^\d]/g,
                                          '',
                                        ),
                                      );
                                      onUpdateItemPrice(
                                        item.id,
                                        Number.isFinite(val) ? val : 0,
                                      );
                                    }}
                                    className="w-full rounded-lg bg-white/80 dark:bg-black/60 border border-emerald-400/60 px-2 py-1 text-xs font-digits font-bold text-slate-900 dark:text-white focus:outline-none"
                                  />
                                </div>
                              ) : (
                                <div className="flex items-baseline gap-1 pt-0.5">
                                  <span
                                    className="font-digits text-sm sm:text-base font-black"
                                    style={{ color: isDark ? '#34d399' : '#047857' }}
                                  >
                                    {formatToman(item.price)}
                                  </span>
                                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                    تومان
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Quantity Stepper (- / count / +) + Optional Separate Coffee Action */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 bg-white/40 dark:bg-black/35 border border-white/35 dark:border-white/10 rounded-xl p-1">
                              <button
                                type="button"
                                disabled={qty === 0}
                                onClick={() => onUpdateCartQty(item.id, -1)}
                                aria-label={`کاهش تعداد ${item.name}`}
                                className={`w-9 h-9 rounded-lg flex items-center justify-center transition-all active:scale-95 ${
                                  qty > 0
                                    ? 'bg-rose-500/20 hover:bg-rose-500/35 text-rose-700 dark:text-rose-200 cursor-pointer'
                                    : 'opacity-40 text-slate-500 cursor-not-allowed'
                                }`}
                              >
                                <Minus className="w-4 h-4" />
                              </button>

                              <span className="font-digits text-base font-black text-slate-950 dark:text-white min-w-[2rem] text-center">
                                {qty}
                              </span>

                              <button
                                type="button"
                                onClick={() => onUpdateCartQty(item.id, 1)}
                                style={{ backgroundColor: accent, color: accentFg }}
                                aria-label={`افزایش تعداد ${item.name}`}
                                className="w-9 h-9 rounded-lg flex items-center justify-center shadow-sm hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>

                            {item.isCoffee ? (
                              <button
                                type="button"
                                onClick={() => handleQuickCoffee(item, 'unpaid')}
                                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[11px] font-bold text-amber-800 dark:text-amber-200 transition-all active:scale-[0.98] cursor-pointer"
                              >
                                <Coffee className="w-3.5 h-3.5 shrink-0" />
                                <span>ثبت فوری در صف قهوه</span>
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </motion.div>
        ) : (
          /* DEDICATED COFFEE BAR & FUTURE COFFEE MACHINE QUEUE */
          <motion.div
            key="coffee-bar-view"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-4"
          >
            {/* Quick Separate Coffee Order Station */}
            <div
              style={{ backgroundColor: isDark ? surface.cardBg : surface.lightCardBg }}
              className="glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl p-4 sm:p-5 space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <Coffee className="w-4 h-4 text-amber-500" />
                    <span>ثبت سفارش مستقل قهوه (آماده اتصال به دستگاه قهوه‌ساز)</span>
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    سفارش‌های قهوه به صورت مجزا در این بخش ثبت و پیگیری می‌شوند تا مدیریت قهوه‌ساز مستقل باشد.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    انتخاب مشتری / دستگاه:
                  </span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {([0, 1, 2, 3, 4] as const).map((num) => {
                      const active = coffeeTargetStation === num;
                      return (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setCoffeeTargetStation(num)}
                          style={
                            active
                              ? { backgroundColor: accent, color: accentFg }
                              : undefined
                          }
                          className={`py-2 px-1 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                            active
                              ? 'border-transparent shadow-sm'
                              : 'bg-white/40 dark:bg-black/35 border-white/35 dark:border-white/15 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {num === 0 ? 'حضوری' : `د ${num}`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="block space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    نام سفارش‌دهنده (اختیاری):
                  </span>
                  <input
                    type="text"
                    value={coffeeCustomerName}
                    onChange={(e) => setCoffeeCustomerName(e.target.value)}
                    placeholder="مثلاً میز ۲ / علی"
                    className="w-full bg-white/50 dark:bg-black/40 border border-white/40 dark:border-white/15 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-amber-400"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {catalog
                  .filter((i) => i.isCoffee)
                  .map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl bg-white/40 dark:bg-black/35 border border-white/35 dark:border-white/15 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
                          {item.name}
                        </span>
                        <span className="font-digits text-xs font-black text-emerald-700 dark:text-emerald-400">
                          {formatToman(item.price)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() => handleQuickCoffee(item, 'unpaid')}
                          className="py-1.5 px-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-extrabold cursor-pointer transition"
                        >
                          ثبت در صف
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickCoffee(item, 'paid_cash')}
                          className="py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer transition"
                        >
                          نقدی + صف
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            {/* Active Coffee Queue List */}
            <div
              style={{ backgroundColor: isDark ? surface.cardBg : surface.lightCardBg }}
              className="glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  صف سفارش‌های قهوه ({coffeeOrders.length})
                </h3>
              </div>

              {coffeeOrders.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-600 dark:text-slate-300">
                  هنوز سفارش قهوه‌ای در صف ثبت نشده است. از دکمه‌های بالا می‌توانید سفارش قهوه ثبت کنید.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {coffeeOrders.map((order) => {
                    const meta = COFFEE_STATUS_META[order.status];
                    const isPaid =
                      order.paymentStatus === 'paid_cash' ||
                      order.paymentStatus === 'paid_pos' ||
                      order.paymentStatus === 'paid_card_to_card' ||
                      order.paymentStatus === 'added_to_station';
                    return (
                      <div
                        key={order.id}
                        className="rounded-xl bg-white/45 dark:bg-black/35 border border-white/35 dark:border-white/15 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-sm font-extrabold text-slate-950 dark:text-white truncate">
                              {order.itemsSummary}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5">
                              <span>
                                {order.stationNumber > 0
                                  ? `دستگاه ${order.stationNumber}`
                                  : 'سفارش حضوری'}
                              </span>
                              {order.customerName ? (
                                <>
                                  <span>·</span>
                                  <span>{order.customerName}</span>
                                </>
                              ) : null}
                              <span>·</span>
                              <span className="font-digits inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {order.jalaliTime}
                              </span>
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold shrink-0 ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/25 dark:border-white/10">
                          <div className="flex items-center gap-2">
                            <span className="font-digits text-sm font-black text-emerald-700 dark:text-emerald-400">
                              {formatToman(order.totalAmount)} تومان
                            </span>
                            <span className="text-[11px] text-slate-600 dark:text-slate-300">
                              {order.paymentStatus === 'paid_pos'
                                ? '(پوز کارت)'
                                : order.paymentStatus === 'paid_card_to_card'
                                  ? '(کارت به کارت)'
                                  : order.paymentStatus === 'paid_cash'
                                    ? '(نقدی)'
                                    : order.paymentStatus === 'added_to_station'
                                      ? '(روی فاکتور دستگاه)'
                                      : '(در انتظار پرداخت)'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {!isPaid ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onSettleCoffeeOrder(order, 'cash')}
                                  className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  نقدی
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSettleCoffeeOrder(order, 'pos')}
                                  className="px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  پوز کارت
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSettleCoffeeOrder(order, 'card_to_card')
                                  }
                                  className="px-2 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  کارت به کارت
                                </button>
                              </>
                            ) : null}

                            {meta.nextStatus ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onAdvanceCoffeeStatus(order.id, meta.nextStatus!)
                                }
                                style={{ backgroundColor: accent, color: accentFg }}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer hover:brightness-110"
                              >
                                {meta.nextLabel}
                              </button>
                            ) : null}

                            <button
                              type="button"
                              onClick={() => onDeleteCoffeeOrder(order.id)}
                              title="حذف سفارش"
                              className="p-1 rounded-lg text-slate-500 hover:text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
