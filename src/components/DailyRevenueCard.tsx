import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  BarChart3,
  Check,
  Clock,
  Coffee,
  CreditCard,
  Fingerprint,
  Gamepad2,
  KeyRound,
  Lock,
  ShieldCheck,
  Unlock,
  Wallet,
} from 'lucide-react';
import {
  SURFACE_THEMES,
  getPaymentMethodLabel,
  type PaymentMethod,
  type ShopSettings,
} from '../types/gamenet';
import { formatToman, toEnglishDigits } from '../utils/jalali';
import {
  clearRegisteredBiometric,
  detectMobileDevice,
  getLocalPinHash,
  hashPinCode,
  hasRegisteredBiometric,
  isPlatformBiometricAvailable,
  isValidPinFormat,
  registerBiometricCredential,
  setLocalPinHash,
  verifyPinCode,
} from '../utils/securityLock';
import { getContrastTextColor, hexToRgba } from '../utils/theme';
import { ManagerAuthModal } from './ManagerAuthModal';

export interface TodayRevenueEntry {
  id: string;
  time: string;
  label: string;
  amount: number;
  paymentMethod?: PaymentMethod;
  posRef?: string;
}

export interface TodayRevenueSummary {
  total: number;
  consoleRevenue: number;
  buffetAndCoffee: number;
  debtRevenue: number;
  cashTotal: number;
  posTotal: number;
  cardToCardTotal: number;
  consoleTotals: Record<1 | 2 | 3 | 4, number>;
  txCount: number;
  recentEntries: TodayRevenueEntry[];
}

interface DailyRevenueCardProps {
  settings: ShopSettings;
  todayStats: TodayRevenueSummary;
  jalaliDate: string;
  onUpdatePinHash: (nextHash: string) => Promise<void>;
  onOpenFullReports: () => void;
}

export const DailyRevenueCard: React.FC<DailyRevenueCardProps> = ({
  settings,
  todayStats,
  jalaliDate,
  onUpdatePinHash,
  onOpenFullReports,
}) => {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [showUnlockModal, setShowUnlockModal] = useState(false);

  const [isMobile] = useState(() => detectMobileDevice());
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioRegistered, setBioRegistered] = useState(() => hasRegisteredBiometric());

  // Inline PIN change panel inside unlocked card
  const [showPinEditor, setShowPinEditor] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinSaveMsg, setPinSaveMsg] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [pinSaving, setPinSaving] = useState(false);

  const isDark = settings.colorMode !== 'light';
  const accent = settings.themeColor || '#10b981';
  const accentFg = getContrastTextColor(accent);
  const surface = SURFACE_THEMES[settings.surfaceTheme] ?? SURFACE_THEMES.slate;
  const activeHash = (settings.statsPinHash || getLocalPinHash()).trim();
  const isUsingDefaultPin = !activeHash;

  React.useEffect(() => {
    let active = true;
    void isPlatformBiometricAvailable().then((supported) => {
      if (active) setBioAvailable(supported);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleLockAgain = () => {
    setIsUnlocked(false);
    setShowPinEditor(false);
    setPinSaveMsg(null);
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
  };

  const openLockDialog = () => {
    setBioRegistered(hasRegisteredBiometric());
    setShowUnlockModal(true);
  };

  const handleSaveNewPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinSaveMsg(null);
    const curClean = toEnglishDigits(currentPin).trim();
    const newClean = toEnglishDigits(newPin).trim();
    const confClean = toEnglishDigits(confirmPin).trim();

    if (!(await verifyPinCode(curClean, settings.statsPinHash))) {
      setPinSaveMsg({ ok: false, text: 'رمز فعلی اشتباه است.' });
      return;
    }
    if (!isValidPinFormat(newClean)) {
      setPinSaveMsg({
        ok: false,
        text: 'رمز جدید باید ۴ تا ۶ رقم عددی باشد.',
      });
      return;
    }
    if (newClean !== confClean) {
      setPinSaveMsg({
        ok: false,
        text: 'تکرار رمز جدید با رمز واردشده یکسان نیست.',
      });
      return;
    }

    setPinSaving(true);
    try {
      const nextHash = await hashPinCode(newClean);
      setLocalPinHash(nextHash);
      await onUpdatePinHash(nextHash);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinSaveMsg({
        ok: true,
        text: 'رمز جدید با موفقیت ثبت و همگام‌سازی شد.',
      });
      window.setTimeout(() => {
        setShowPinEditor(false);
        setPinSaveMsg(null);
      }, 1500);
    } finally {
      setPinSaving(false);
    }
  };

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        {!isUnlocked ? (
          <motion.section
            key="revenue-locked"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            aria-label="آمار روزانه درآمد"
            style={{ backgroundColor: isDark ? surface.cardBg : surface.lightCardBg }}
            className="glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl px-3.5 sm:px-5 py-3 sm:py-3.5 w-full max-w-full min-w-0 overflow-hidden shadow-lg"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="relative w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border border-white/35 dark:border-white/20 shadow-sm"
                  style={{
                    backgroundColor: hexToRgba(accent, isDark ? 0.18 : 0.14),
                    color: accent,
                  }}
                >
                  <Wallet className="w-5 h-5" />
                  <span
                    className="absolute -bottom-1 -left-1 w-5 h-5 rounded-md flex items-center justify-center border border-white/40 dark:border-white/20 bg-white/90 dark:bg-slate-900/95 shadow-sm"
                    style={{ color: accent }}
                  >
                    <BarChart3 className="w-3 h-3" />
                  </span>
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                      آمار روزانه درآمد
                    </h2>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>محافظت‌شده</span>
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                    تاریخ امروز: <span className="font-digits font-semibold">{jalaliDate}</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={openLockDialog}
                style={{
                  background: `linear-gradient(135deg, ${accent}, ${hexToRgba(accent, 0.85)})`,
                  color: accentFg,
                }}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-extrabold shadow-md hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                {isMobile && bioAvailable ? (
                  <Fingerprint className="w-4 h-4 shrink-0" />
                ) : (
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {isMobile
                    ? 'مشاهده آمار (اثر انگشت / رمز)'
                    : 'مشاهده آمار روزانه (ورود با رمز)'}
                </span>
              </button>
            </div>
          </motion.section>
        ) : (
          <motion.section
            key="revenue-unlocked"
            initial={{ opacity: 0, y: 10, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.99 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            aria-label="گزارش بازشده آمار روزانه درآمد"
            style={{ backgroundColor: isDark ? surface.cardBg : surface.lightCardBg }}
            className="glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl p-4 sm:p-5 space-y-4 w-full max-w-full min-w-0 overflow-hidden shadow-xl"
          >
            {/* Header Row with Lock & Change PIN Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-300/60 dark:border-white/15">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border border-white/35 dark:border-white/20"
                  style={{
                    backgroundColor: hexToRgba(accent, 0.18),
                    color: accent,
                  }}
                >
                  <Wallet className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                      آمار روزانه درآمد
                    </h2>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <Unlock className="w-3 h-3" />
                      <span>قفل باز است</span>
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 flex flex-wrap items-center gap-2">
                    <span className="font-digits font-semibold">{jalaliDate}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-digits">{todayStats.txCount} تراکنش ثبت‌شده امروز</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowPinEditor((v) => !v);
                    setPinSaveMsg(null);
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/60 dark:bg-white/10 hover:bg-white/80 dark:hover:bg-white/15 border border-slate-300/70 dark:border-white/15 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" style={{ color: accent }} />
                  <span>تغییر رمز</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenFullReports}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/60 dark:bg-white/10 hover:bg-white/80 dark:hover:bg-white/15 border border-slate-300/70 dark:border-white/15 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <BarChart3 className="w-3.5 h-3.5" style={{ color: accent }} />
                  <span>گزارش کامل</span>
                </button>

                <button
                  type="button"
                  onClick={handleLockAgain}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-bold text-rose-700 dark:text-rose-200 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>قفل مجدد</span>
                </button>
              </div>
            </div>

            {/* Collapsible PIN & Biometric Management Drawer */}
            <AnimatePresence initial={false}>
              {showPinEditor ? (
                <motion.form
                  key="pin-editor"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleSaveNewPin}
                  className="rounded-xl bg-white/55 dark:bg-black/35 border border-slate-300/75 dark:border-white/15 p-3.5 sm:p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      تغییر رمز عددی ورود به آمار (۴ تا ۶ رقم)
                    </div>
                    {isUsingDefaultPin ? (
                      <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                        رمز فعلی پیش‌فرض: <span className="font-digits font-bold">1234</span>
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
                      className="w-full px-3 py-2 rounded-lg bg-white/80 dark:bg-black/50 border border-slate-300 dark:border-white/15 text-sm font-digits font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={newPin}
                      onChange={(e) => setNewPin(toEnglishDigits(e.target.value))}
                      placeholder="رمز جدید (۴ تا ۶ رقم)"
                      className="w-full px-3 py-2 rounded-lg bg-white/80 dark:bg-black/50 border border-slate-300 dark:border-white/15 text-sm font-digits font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(toEnglishDigits(e.target.value))}
                      placeholder="تکرار رمز جدید"
                      className="w-full px-3 py-2 rounded-lg bg-white/80 dark:bg-black/50 border border-slate-300 dark:border-white/15 text-sm font-digits font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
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
                              setPinSaveMsg({
                                ok: true,
                                text: 'اثر انگشت این دستگاه با موفقیت ثبت شد.',
                              });
                            } else if (reg.error) {
                              setPinSaveMsg({ ok: false, text: reg.error });
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/15 text-[11px] font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                        >
                          <Fingerprint className="w-3.5 h-3.5" style={{ color: accent }} />
                          <span>
                            {bioRegistered ? 'ثبت مجدد اثر انگشت گوشی' : 'فعال‌سازی اثر انگشت گوشی'}
                          </span>
                        </button>
                      ) : null}
                      {pinSaveMsg ? (
                        <span
                          className={`text-xs font-bold ${
                            pinSaveMsg.ok
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-rose-600 dark:text-rose-300'
                          }`}
                        >
                          {pinSaveMsg.text}
                        </span>
                      ) : null}
                    </div>

                    <button
                      type="submit"
                      disabled={pinSaving}
                      style={{ backgroundColor: accent, color: accentFg }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold shadow-sm hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>ذخیره رمز جدید</span>
                    </button>
                  </div>
                </motion.form>
              ) : null}
            </AnimatePresence>

            {/* Daily Revenue Details Directly Beneath «آمار روزانه درآمد» */}
            <div className="space-y-3">
              <div className="bg-white/45 dark:bg-black/35 border border-white/40 dark:border-white/15 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span
                    className="font-digits tabular-nums text-2xl sm:text-3xl font-black"
                    style={{ color: isDark ? '#ffffff' : '#0f172a' }}
                  >
                    {formatToman(todayStats.total)}
                  </span>
                  <span className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300">
                    تومان
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                    <Gamepad2 className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                    <span>بازی دستگاه‌ها:</span>
                    <span className="font-digits font-extrabold text-slate-900 dark:text-white">
                      {formatToman(todayStats.consoleRevenue)}
                    </span>
                  </span>

                  <span className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                    <Coffee className="w-3.5 h-3.5 shrink-0" />
                    <span>بوفه و کافه:</span>
                    <span className="font-digits font-extrabold">
                      {formatToman(todayStats.buffetAndCoffee)}
                    </span>
                  </span>

                  {todayStats.debtRevenue > 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                      <span>تسویه بدهی:</span>
                      <span className="font-digits font-extrabold">
                        {formatToman(todayStats.debtRevenue)}
                      </span>
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Payment Method Totals (نقدی / پوز کارت / کارت به کارت) */}
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/30 rounded-xl px-2.5 py-2 flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-200 font-semibold truncate">
                    <Wallet className="w-3.5 h-3.5 shrink-0" />
                    <span>نقدی</span>
                  </span>
                  <span className="font-digits font-extrabold text-emerald-900 dark:text-emerald-100">
                    {formatToman(todayStats.cashTotal)}
                  </span>
                </div>
                <div className="bg-sky-500/10 dark:bg-sky-500/15 border border-sky-500/30 rounded-xl px-2.5 py-2 flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 text-sky-800 dark:text-sky-200 font-semibold truncate">
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                    <span>پوز کارت</span>
                  </span>
                  <span className="font-digits font-extrabold text-sky-900 dark:text-sky-100">
                    {formatToman(todayStats.posTotal)}
                  </span>
                </div>
                <div className="bg-violet-500/10 dark:bg-violet-500/15 border border-violet-500/30 rounded-xl px-2.5 py-2 flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 text-violet-800 dark:text-violet-200 font-semibold truncate">
                    <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                    <span>کارت به کارت</span>
                  </span>
                  <span className="font-digits font-extrabold text-violet-900 dark:text-violet-100">
                    {formatToman(todayStats.cardToCardTotal)}
                  </span>
                </div>
              </div>

              {/* Per-Console Daily Revenue Breakdown (دستگاه ۱ تا ۴) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {([1, 2, 3, 4] as const).map((num) => (
                  <div
                    key={num}
                    className="bg-white/40 dark:bg-black/30 border border-white/40 dark:border-white/15 rounded-xl px-2.5 py-2 flex items-center justify-between gap-1.5"
                  >
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200 truncate">
                      <Gamepad2 className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                      <span>دستگاه <span className="font-digits">{num}</span></span>
                    </span>
                    <span className="font-digits font-extrabold text-slate-900 dark:text-white">
                      {formatToman(todayStats.consoleTotals?.[num] ?? 0)}
                    </span>
                  </div>
                ))}
              </div>

              {todayStats.recentEntries.length > 0 ? (
                <div className="bg-white/35 dark:bg-black/25 border border-white/35 dark:border-white/15 rounded-xl divide-y divide-slate-200/70 dark:divide-white/10">
                  {todayStats.recentEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="inline-flex items-center gap-1 font-digits text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                          <Clock className="w-3 h-3" />
                          {entry.time}
                        </span>
                        <span className="text-slate-800 dark:text-slate-200 font-medium truncate">
                          {entry.label}
                        </span>
                        {entry.paymentMethod ? (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                              entry.paymentMethod === 'pos'
                                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                : entry.paymentMethod === 'card_to_card'
                                  ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {getPaymentMethodLabel(entry.paymentMethod)}
                            {entry.paymentMethod === 'card_to_card' && entry.posRef
                              ? ` (${entry.posRef})`
                              : ''}
                          </span>
                        ) : null}
                      </div>
                      <span
                        className="font-digits font-bold shrink-0"
                        style={{ color: isDark ? accent : '#047857' }}
                      >
                        {formatToman(entry.amount)} تومان
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-white/30 dark:bg-black/25 border border-white/30 dark:border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-400 text-center">
                  هنوز درآمدی برای امروز ثبت نشده است.
                </div>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <ManagerAuthModal
        open={showUnlockModal}
        title="قفل امنیتی آمار روزانه درآمد"
        settings={settings}
        onSuccess={() => {
          setIsUnlocked(true);
          setShowUnlockModal(false);
        }}
        onClose={() => setShowUnlockModal(false)}
      />
    </>
  );
};
