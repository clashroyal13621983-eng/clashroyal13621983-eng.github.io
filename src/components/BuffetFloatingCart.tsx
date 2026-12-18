import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coffee,
  CreditCard,
  Gamepad2,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  BUFFET_MENU_ITEMS,
  PAYMENT_METHOD_OPTIONS,
  SCHEMA_LIMITS,
  SURFACE_THEMES,
  getPaymentMethodLabel,
  type BuffetMenuItem,
  type CoffeeOrderPaymentStatus,
  type PaymentMethod,
  type ShopSettings,
  type StationState,
} from '../types/gamenet';
import { formatToman, toEnglishDigits } from '../utils/jalali';
import { getContrastTextColor, hexToRgba } from '../utils/theme';

export interface BuffetCartItem {
  item: BuffetMenuItem;
  price: number;
  quantity: number;
}

interface BuffetFloatingCartProps {
  items: BuffetCartItem[];
  stations: StationState[];
  settings: ShopSettings;
  selectedStation: 1 | 2 | 3 | 4;
  onSelectStation: (stationNumber: 1 | 2 | 3 | 4) => void;
  onUpdateQty: (itemId: string, delta: number) => void;
  onClearCart: () => void;
  onAttachToStation: (
    stationNumber: 1 | 2 | 3 | 4,
    alsoSendCoffeeToQueue: boolean,
  ) => Promise<void>;
  onDirectCheckout: (method: PaymentMethod, posRef?: string) => Promise<void>;
  onCreateCoffeeOrder: (params: {
    stationNumber: 0 | 1 | 2 | 3 | 4;
    paymentStatus: CoffeeOrderPaymentStatus;
    customerName: string;
  }) => Promise<void>;
}

export const BuffetFloatingCart: React.FC<BuffetFloatingCartProps> = ({
  items,
  stations,
  settings,
  selectedStation,
  onSelectStation,
  onUpdateQty,
  onClearCart,
  onAttachToStation,
  onDirectCheckout,
  onCreateCoffeeOrder,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [alsoQueueCoffee, setAlsoQueueCoffee] = useState(true);
  const [directMethod, setDirectMethod] = useState<PaymentMethod>('cash');
  const [directRef, setDirectRef] = useState('');
  const [feedback, setFeedback] = useState('');

  const isDark = settings.colorMode !== 'light';
  const accent = settings.themeColor || '#10b981';
  const accentFg = getContrastTextColor(accent);
  const surface = SURFACE_THEMES[settings.surfaceTheme] ?? SURFACE_THEMES.slate;

  const totalCount = items.reduce((sum, entry) => sum + entry.quantity, 0);
  const totalAmount = items.reduce(
    (sum, entry) => sum + entry.price * entry.quantity,
    0,
  );
  const coffeeItems = items.filter((entry) => entry.item.isCoffee);
  const coffeeCount = coffeeItems.reduce((sum, entry) => sum + entry.quantity, 0);
  const coffeeTotal = coffeeItems.reduce(
    (sum, entry) => sum + entry.price * entry.quantity,
    0,
  );

  if (totalCount === 0 && !feedback) {
    return null;
  }

  const showTempFeedback = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 2600);
  };

  const handleAttach = async () => {
    if (busy || totalCount === 0) return;
    setBusy(true);
    try {
      await onAttachToStation(selectedStation, alsoQueueCoffee && coffeeCount > 0);
      setExpanded(false);
      showTempFeedback(`به فاکتور دستگاه ${selectedStation} اضافه شد`);
    } finally {
      setBusy(false);
    }
  };

  const handleDirectPay = async (method: PaymentMethod) => {
    if (busy || totalCount === 0) return;
    setBusy(true);
    try {
      const cleanedRef =
        method === 'card_to_card'
          ? toEnglishDigits(directRef).trim().slice(0, SCHEMA_LIMITS.POS_REF_MAX)
          : '';
      await onDirectCheckout(method, cleanedRef);
      setDirectRef('');
      setDirectMethod('cash');
      setExpanded(false);
      showTempFeedback(`پرداخت ${getPaymentMethodLabel(method)} بوفه ثبت شد`);
    } finally {
      setBusy(false);
    }
  };

  const handleStandaloneCoffee = async (
    paymentStatus: 'paid_cash' | 'paid_pos' | 'paid_card_to_card' | 'unpaid',
  ) => {
    if (busy || coffeeCount === 0) return;
    setBusy(true);
    try {
      const targetStation = stations.find(
        (s) => s.stationNumber === selectedStation,
      );
      await onCreateCoffeeOrder({
        stationNumber: 0,
        paymentStatus,
        customerName: targetStation?.customerName || '',
      });
      setExpanded(false);
      showTempFeedback('سفارش قهوه جداگانه در صف بار ثبت شد');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed bottom-3 left-3 sm:bottom-5 sm:left-5 z-40 max-w-[calc(100vw-1.5rem)] sm:max-w-[360px]">
      <AnimatePresence mode="wait">
        {feedback && totalCount === 0 ? (
          <motion.div
            key="cart-toast"
            initial={{ opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="glass-card-surface flex items-center gap-2 rounded-2xl border border-emerald-400/50 bg-emerald-950/85 px-4 py-2.5 text-xs font-bold text-emerald-100 shadow-2xl"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{feedback}</span>
          </motion.div>
        ) : totalCount > 0 ? (
          <motion.div
            key="cart-box"
            layout
            initial={{ opacity: 0, y: 18, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.95 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            style={{
              backgroundColor: isDark
                ? 'rgba(12, 19, 31, 0.88)'
                : 'rgba(255, 255, 255, 0.92)',
              borderColor: hexToRgba(accent, 0.45),
            }}
            className="glass-card-surface border rounded-2xl overflow-hidden shadow-[0_18px_45px_rgba(0,0,0,0.45)] w-[min(350px,calc(100vw-1.5rem))]"
          >
            {/* Compact Corner Summary Header */}
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-right hover:bg-white/10 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-sm relative"
                  style={{ backgroundColor: accent, color: accentFg }}
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span className="font-digits absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black flex items-center justify-center shadow">
                    {totalCount}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                    سبد خرید بوفه ({totalCount} قلم)
                  </div>
                  <div className="font-digits text-xs sm:text-sm font-black text-emerald-700 dark:text-emerald-400">
                    {formatToman(totalAmount)} تومان
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300 shrink-0">
                <span className="text-[11px] font-semibold hidden sm:inline">
                  {expanded ? 'بستن' : 'فاکتور'}
                </span>
                {expanded ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronUp className="w-4 h-4" />
                )}
              </div>
            </button>

            {/* Expandable Cart Details & Actions */}
            <AnimatePresence initial={false}>
              {expanded ? (
                <motion.div
                  key="cart-body"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden border-t border-slate-200/70 dark:border-white/15"
                >
                  <div
                    className="p-3.5 space-y-3 max-h-[65dvh] overflow-y-auto"
                    style={{
                      backgroundColor: isDark
                        ? surface.cardBg
                        : surface.lightCardBg,
                    }}
                  >
                    {/* Itemized Cart Lines */}
                    <div className="space-y-1.5">
                      {items.map(({ item, price, quantity }) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-white/45 dark:bg-black/35 border border-white/35 dark:border-white/10 px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white truncate flex items-center gap-1">
                              <span>{item.name}</span>
                              {item.isCoffee ? (
                                <Coffee className="w-3 h-3 text-amber-500 shrink-0" />
                              ) : null}
                            </div>
                            <div className="font-digits text-[11px] text-slate-600 dark:text-slate-300">
                              {formatToman(price * quantity)} تومان
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.id, -1)}
                              className="w-6 h-6 rounded-lg bg-slate-200/80 dark:bg-white/10 hover:bg-rose-500/20 text-slate-800 dark:text-white flex items-center justify-center cursor-pointer"
                              aria-label={`کم کردن ${item.name}`}
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="font-digits font-extrabold text-xs w-5 text-center text-slate-900 dark:text-white">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.id, 1)}
                              className="w-6 h-6 rounded-lg bg-slate-200/80 dark:bg-white/10 hover:bg-emerald-500/25 text-slate-800 dark:text-white flex items-center justify-center cursor-pointer"
                              aria-label={`اضافه کردن ${item.name}`}
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Attach to Console Player Bill */}
                    <div className="rounded-xl bg-white/40 dark:bg-black/30 border border-white/35 dark:border-white/15 p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        <span className="inline-flex items-center gap-1">
                          <Gamepad2 className="w-3.5 h-3.5" style={{ color: accent }} />
                          <span>افزودن به فاکتور دستگاه:</span>
                        </span>
                        <button
                          type="button"
                          onClick={onClearCart}
                          className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>خالی کردن</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-4 gap-1">
                        {stations.map((st) => {
                          const active = selectedStation === st.stationNumber;
                          const isBusyStation = st.status !== 'idle';
                          return (
                            <button
                              key={st.stationNumber}
                              type="button"
                              onClick={() => onSelectStation(st.stationNumber)}
                              style={
                                active
                                  ? { backgroundColor: accent, color: accentFg }
                                  : undefined
                              }
                              className={`py-1.5 px-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer relative ${
                                active
                                  ? 'border-transparent shadow-sm'
                                  : 'bg-white/50 dark:bg-white/5 border-white/40 dark:border-white/10 text-slate-800 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-white/15'
                              }`}
                            >
                              <span className="font-digits">{st.stationNumber}</span>
                              {isBusyStation ? (
                                <span
                                  className="block text-[9px] opacity-85 truncate"
                                >
                                  فعال
                                </span>
                              ) : (
                                <span className="block text-[9px] opacity-65">آزاد</span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {coffeeCount > 0 ? (
                        <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer pt-0.5">
                          <input
                            type="checkbox"
                            checked={alsoQueueCoffee}
                            onChange={(e) => setAlsoQueueCoffee(e.target.checked)}
                            className="rounded accent-amber-500"
                          />
                          <span>
                            ارسال همزمان {coffeeCount} قهوه به صف دستگاه قهوه‌ساز
                          </span>
                        </label>
                      ) : null}

                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleAttach}
                        style={{ backgroundColor: accent, color: accentFg }}
                        className="w-full py-2 px-3 rounded-xl text-xs font-extrabold shadow-sm hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
                      >
                        افزودن به فاکتور دستگاه {selectedStation} (
                        <span className="font-digits">{formatToman(totalAmount)}</span>{' '}
                        تومان)
                      </button>
                    </div>

                    {/* Direct Walk-In Payment (1. نقدی, 2. پوز کارت, 3. کارت به کارت) */}
                    <div className="rounded-xl bg-white/40 dark:bg-black/30 border border-white/35 dark:border-white/15 p-2.5 space-y-2">
                      <div
                        role="radiogroup"
                        aria-label="روش پرداخت بوفه"
                        className="grid grid-cols-3 gap-1"
                      >
                        {PAYMENT_METHOD_OPTIONS.map((opt) => {
                          const isSelected = directMethod === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              disabled={busy}
                              onClick={() => setDirectMethod(opt.id)}
                              className={`inline-flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg border text-[11px] font-bold transition-all cursor-pointer disabled:opacity-60 ${
                                isSelected
                                  ? 'bg-emerald-600/20 dark:bg-emerald-500/25 border-emerald-600 dark:border-emerald-400 text-emerald-800 dark:text-emerald-200 shadow-sm'
                                  : 'bg-white/60 dark:bg-white/5 border-slate-300/80 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:bg-white/85 dark:hover:bg-white/10'
                              }`}
                            >
                              {opt.id === 'cash' ? (
                                <Wallet className="w-3 h-3 shrink-0" />
                              ) : opt.id === 'pos' ? (
                                <CreditCard className="w-3 h-3 shrink-0" />
                              ) : (
                                <ArrowLeftRight className="w-3 h-3 shrink-0" />
                              )}
                              <span className="truncate">{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {directMethod === 'card_to_card' ? (
                        <input
                          type="text"
                          value={directRef}
                          onChange={(e) =>
                            setDirectRef(toEnglishDigits(e.target.value))
                          }
                          maxLength={SCHEMA_LIMITS.POS_REF_MAX}
                          placeholder="۴ رقم آخر کارت یا شماره پیگیری (اختیاری)"
                          className="w-full bg-white/80 dark:bg-black/50 border border-slate-300/85 dark:border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] font-digits text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                        />
                      ) : null}

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDirectPay(directMethod)}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-sm transition-all active:scale-[0.98] cursor-pointer disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          تسویه آزاد ({getPaymentMethodLabel(directMethod)})
                        </span>
                      </button>
                    </div>

                    {/* Separate Coffee Order Action */}
                    {coffeeCount > 0 ? (
                      <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 dark:bg-amber-950/35 p-2.5 space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-amber-800 dark:text-amber-200">
                          <span className="inline-flex items-center gap-1">
                            <Coffee className="w-3.5 h-3.5" />
                            <span>ثبت جداگانه سفارش قهوه ({coffeeCount} مورد)</span>
                          </span>
                          <span className="font-digits">
                            {formatToman(coffeeTotal)} تومان
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleStandaloneCoffee('unpaid')}
                            className="py-1.5 px-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-extrabold transition cursor-pointer"
                          >
                            ارسال به صف
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleStandaloneCoffee('paid_cash')}
                            className="py-1.5 px-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-900 dark:text-emerald-200 text-[11px] font-bold transition cursor-pointer"
                          >
                            صف + نقدی
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleStandaloneCoffee('paid_pos')}
                            className="py-1.5 px-1.5 rounded-lg bg-white/60 dark:bg-white/10 hover:bg-white/80 dark:hover:bg-white/20 text-slate-900 dark:text-white text-[11px] font-bold transition cursor-pointer"
                          >
                            صف + پوز کارت
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleStandaloneCoffee('paid_card_to_card')
                            }
                            className="py-1.5 px-1.5 rounded-lg bg-white/60 dark:bg-white/10 hover:bg-white/80 dark:hover:bg-white/20 text-slate-900 dark:text-white text-[11px] font-bold transition cursor-pointer"
                          >
                            صف + کارت به کارت
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};

export function summarizeCartItems(items: BuffetCartItem[]): string {
  return items
    .filter((entry) => entry.quantity > 0)
    .map((entry) => `${entry.quantity}× ${entry.item.name}`)
    .join('، ');
}

export function getMenuCatalogWithPrices(
  priceOverrides: Record<string, number>,
): (BuffetMenuItem & { price: number })[] {
  return BUFFET_MENU_ITEMS.map((item) => ({
    ...item,
    price:
      typeof priceOverrides[item.id] === 'number' && priceOverrides[item.id] >= 0
        ? priceOverrides[item.id]
        : item.defaultPrice,
  }));
}
