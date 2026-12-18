import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  CreditCard,
  Plus,
  Receipt,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  EXPENSE_CATEGORY_OPTIONS,
  PAYMENT_METHOD_OPTIONS,
  SCHEMA_LIMITS,
  getExpenseCategoryLabel,
  getPaymentMethodLabel,
  type ExpenseCategory,
  type ExpenseRecord,
  type PaymentMethod,
  type ShiftClosingRecord,
  type TransactionRecord,
} from '../types/gamenet';
import { formatToman, getJalaliStamp, toEnglishDigits } from '../utils/jalali';
import { copyTextSafely } from '../utils/messaging';

interface CashboxPanelProps {
  transactions: TransactionRecord[];
  expenses: ExpenseRecord[];
  shiftClosings: ShiftClosingRecord[];
  localDeviceLabel: string;
  onAddExpense: (params: {
    title: string;
    category: ExpenseCategory;
    amount: number;
    paymentMethod: PaymentMethod;
    note: string;
  }) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
  onAddShiftClosing: (
    params: Omit<ShiftClosingRecord, 'id' | 'jalaliDate' | 'jalaliTime' | 'createdAtMs'>,
  ) => Promise<void>;
  onDeleteShiftClosing: (shiftId: string) => Promise<void>;
}

const OPENING_CASH_STORAGE_KEY = 'mrfifa_opening_cash_v1';
const SHIFT_PRESETS = ['شیفت صبح', 'شیفت عصر', 'پایان شب'] as const;

function formatSignedToman(val: number, showPlus = false): string {
  const rounded = Math.round(val);
  if (rounded < 0) return `-${formatToman(Math.abs(rounded))}`;
  if (rounded > 0 && showPlus) return `+${formatToman(rounded)}`;
  return formatToman(rounded);
}

export const CashboxPanel: React.FC<CashboxPanelProps> = ({
  transactions,
  expenses,
  shiftClosings,
  localDeviceLabel,
  onAddExpense,
  onDeleteExpense,
  onAddShiftClosing,
  onDeleteShiftClosing,
}) => {
  const [period, setPeriod] = useState<'today' | 'month'>('today');

  // Expense form state
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('buffet_stock');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('cash');
  const [expNote, setExpNote] = useState('');
  const [expError, setExpError] = useState('');
  const [expSaving, setExpSaving] = useState(false);

  // Shift closing form state
  const [operatorName, setOperatorName] = useState(localDeviceLabel || 'اپراتور شیفت');
  const [shiftLabel, setShiftLabel] = useState<string>('پایان شب');
  const [openingCash, setOpeningCash] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(OPENING_CASH_STORAGE_KEY);
      return saved && /^\d+$/.test(saved) ? saved : '0';
    } catch {
      return '0';
    }
  });
  const [countedCash, setCountedCash] = useState<string>('');
  const [shiftNote, setShiftNote] = useState<string>('');
  const [shiftError, setShiftError] = useState('');
  const [shiftSaving, setShiftSaving] = useState(false);
  const [copiedShiftId, setCopiedShiftId] = useState<string | null>(null);

  const nowStamp = getJalaliStamp(new Date());
  const todayDate = nowStamp.jalaliDate;
  const currentMonth = nowStamp.jalaliMonth;

  const parseMoney = (val: string) =>
    Math.max(
      0,
      Math.min(
        SCHEMA_LIMITS.MAX_AMOUNT,
        Number(toEnglishDigits(val).replace(/[^\d]/g, '')) || 0,
      ),
    );

  const openingCashNum = parseMoney(openingCash);

  const todayStats = useMemo(() => {
    let cashIncome = 0;
    let posIncome = 0;
    let cardToCardIncome = 0;
    let transactionsCount = 0;
    for (const tx of transactions) {
      if (tx.jalaliDate !== todayDate) continue;
      transactionsCount += 1;
      if (tx.paymentMethod === 'pos') posIncome += tx.amount;
      else if (tx.paymentMethod === 'card_to_card') cardToCardIncome += tx.amount;
      else cashIncome += tx.amount;
    }
    let cashExpenses = 0;
    let totalExpenses = 0;
    for (const ex of expenses) {
      if (ex.jalaliDate !== todayDate) continue;
      totalExpenses += ex.amount;
      if (ex.paymentMethod === 'cash') cashExpenses += ex.amount;
    }
    const totalIncome = cashIncome + posIncome + cardToCardIncome;
    return {
      cashIncome,
      posIncome,
      cardToCardIncome,
      totalIncome,
      cashExpenses,
      totalExpenses,
      netProfit: totalIncome - totalExpenses,
      transactionsCount,
    };
  }, [transactions, expenses, todayDate]);

  const periodStats = useMemo(() => {
    if (period === 'today') return todayStats;
    let cashIncome = 0;
    let posIncome = 0;
    let cardToCardIncome = 0;
    let transactionsCount = 0;
    for (const tx of transactions) {
      if (tx.jalaliMonth !== currentMonth) continue;
      transactionsCount += 1;
      if (tx.paymentMethod === 'pos') posIncome += tx.amount;
      else if (tx.paymentMethod === 'card_to_card') cardToCardIncome += tx.amount;
      else cashIncome += tx.amount;
    }
    let cashExpenses = 0;
    let totalExpenses = 0;
    for (const ex of expenses) {
      if (ex.jalaliMonth !== currentMonth) continue;
      totalExpenses += ex.amount;
      if (ex.paymentMethod === 'cash') cashExpenses += ex.amount;
    }
    const totalIncome = cashIncome + posIncome + cardToCardIncome;
    return {
      cashIncome,
      posIncome,
      cardToCardIncome,
      totalIncome,
      cashExpenses,
      totalExpenses,
      netProfit: totalIncome - totalExpenses,
      transactionsCount,
    };
  }, [period, todayStats, transactions, expenses, currentMonth]);

  const visibleExpenses = useMemo(
    () =>
      expenses
        .filter((ex) =>
          period === 'today'
            ? ex.jalaliDate === todayDate
            : ex.jalaliMonth === currentMonth,
        )
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [expenses, period, todayDate, currentMonth],
  );

  const expectedCashInDrawer =
    openingCashNum + todayStats.cashIncome - todayStats.cashExpenses;
  const hasCountedInput = toEnglishDigits(countedCash).replace(/[^\d]/g, '').length > 0;
  const countedCashNum = parseMoney(countedCash);
  const cashDifference = countedCashNum - expectedCashInDrawer;

  const handleOpeningCashChange = (val: string) => {
    const cleaned = toEnglishDigits(val).replace(/[^\d]/g, '');
    setOpeningCash(cleaned);
    try {
      window.localStorage.setItem(OPENING_CASH_STORAGE_KEY, cleaned || '0');
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpError('');
    const title = expTitle.trim().slice(0, SCHEMA_LIMITS.EXPENSE_TITLE_MAX);
    const amount = parseMoney(expAmount);
    if (!title) {
      setExpError('عنوان هزینه را وارد کنید.');
      return;
    }
    if (amount < 1) {
      setExpError('مبلغ هزینه باید حداقل ۱ تومان باشد.');
      return;
    }
    setExpSaving(true);
    try {
      await onAddExpense({
        title,
        category: expCategory,
        amount,
        paymentMethod: expMethod,
        note: expNote.trim().slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
      });
      setExpTitle('');
      setExpAmount('');
      setExpMethod('cash');
      setExpNote('');
    } catch {
      setExpError('خطا در ثبت هزینه.');
    } finally {
      setExpSaving(false);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setShiftError('');
    const op = operatorName.trim().slice(0, SCHEMA_LIMITS.OPERATOR_NAME_MAX);
    const label = shiftLabel.trim().slice(0, SCHEMA_LIMITS.SHIFT_LABEL_MAX);
    if (!op) {
      setShiftError('نام تحویل‌دهنده / اپراتور را وارد کنید.');
      return;
    }
    if (!label) {
      setShiftError('عنوان شیفت را وارد کنید.');
      return;
    }
    if (!hasCountedInput) {
      setShiftError('مبلغ نقدی شمارش‌شده داخل صندوق را وارد کنید.');
      return;
    }
    setShiftSaving(true);
    try {
      await onAddShiftClosing({
        operatorName: op,
        shiftLabel: label,
        openingCash: openingCashNum,
        cashIncome: todayStats.cashIncome,
        posIncome: todayStats.posIncome,
        cardToCardIncome: todayStats.cardToCardIncome,
        totalIncome: todayStats.totalIncome,
        cashExpenses: todayStats.cashExpenses,
        totalExpenses: todayStats.totalExpenses,
        expectedCashInDrawer,
        countedCash: countedCashNum,
        cashDifference,
        netProfit: todayStats.netProfit,
        transactionsCount: todayStats.transactionsCount,
        note: shiftNote.trim().slice(0, SCHEMA_LIMITS.ALERT_DETAILS_MAX),
      });
      setCountedCash('');
      setShiftNote('');
    } catch {
      setShiftError('خطا در ثبت گزارش بستن صندوق.');
    } finally {
      setShiftSaving(false);
    }
  };

  const handleCopyShiftSummary = async (s: ShiftClosingRecord) => {
    const diffLabel =
      s.cashDifference === 0
        ? 'تراز کامل (0)'
        : s.cashDifference > 0
          ? `اضافی (+${formatToman(s.cashDifference)} تومان)`
          : `کسری (-${formatToman(Math.abs(s.cashDifference))} تومان)`;
    const text = [
      `گزارش بستن صندوق MRFIFA GAME`,
      `تاریخ: ${s.jalaliDate} — ساعت: ${s.jalaliTime}`,
      `شیفت: ${s.shiftLabel} | اپراتور: ${s.operatorName}`,
      `-------------------------`,
      `موجودی اول شیفت (تنخواه): ${formatToman(s.openingCash)} تومان`,
      `درآمد نقدی: ${formatToman(s.cashIncome)} تومان`,
      `درآمد پوز کارت: ${formatToman(s.posIncome)} تومان`,
      `درآمد کارت به کارت: ${formatToman(s.cardToCardIncome)} تومان`,
      `جمع کل درآمد: ${formatToman(s.totalIncome)} تومان (${s.transactionsCount} تراکنش)`,
      `هزینه نقدی: ${formatToman(s.cashExpenses)} تومان | کل هزینه‌ها: ${formatToman(s.totalExpenses)} تومان`,
      `سود خالص واقعی: ${formatSignedToman(s.netProfit)} تومان`,
      `-------------------------`,
      `نقدی مورد انتظار صندوق: ${formatSignedToman(s.expectedCashInDrawer)} تومان`,
      `نقدی شمارش‌شده: ${formatToman(s.countedCash)} تومان`,
      `وضعیت صندوق: ${diffLabel}`,
      s.note ? `توضیحات: ${s.note}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const ok = await copyTextSafely(text);
    if (ok) {
      setCopiedShiftId(s.id);
      window.setTimeout(() => {
        setCopiedShiftId((curr) => (curr === s.id ? null : curr));
      }, 2000);
    }
  };

  const glassCard =
    'bg-white/18 dark:bg-[#0f1724]/18 glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl';
  const glassInput =
    'bg-white/55 dark:bg-black/45 border border-white/40 dark:border-white/15 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 transition-colors';

  return (
    <div className="space-y-6">
      {/* Period toggle + date */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-black/40 rounded-xl border border-slate-300/80 dark:border-white/10">
          {(
            [
              { id: 'today', label: `امروز (${todayDate})` },
              { id: 'month', label: `این ماه (${currentMonth})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPeriod(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold font-digits transition-all cursor-pointer ${
                period === item.id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-600 dark:text-slate-400">
          فرم بستن شیفت همیشه بر اساس آمار امروز (<span className="font-digits">{todayDate}</span>) محاسبه می‌شود.
        </span>
      </div>

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`${glassCard} p-4 space-y-1.5`}>
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>جمع درآمد</span>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="font-digits text-xl font-bold text-emerald-700 dark:text-emerald-400">
            {formatToman(periodStats.totalIncome)}{' '}
            <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">تومان</span>
          </div>
          <div className="text-[11px] font-digits text-slate-600 dark:text-slate-400 truncate">
            نقد: {formatToman(periodStats.cashIncome)} · پوز: {formatToman(periodStats.posIncome)} · کارت:{' '}
            {formatToman(periodStats.cardToCardIncome)}
          </div>
        </div>

        <div className={`${glassCard} p-4 space-y-1.5`}>
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>کل هزینه‌ها</span>
            <TrendingDown className="w-4 h-4 text-rose-500" />
          </div>
          <div className="font-digits text-xl font-bold text-rose-600 dark:text-rose-400">
            {formatToman(periodStats.totalExpenses)}{' '}
            <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">تومان</span>
          </div>
          <div className="text-[11px] font-digits text-slate-600 dark:text-slate-400">
            نقدی: {formatToman(periodStats.cashExpenses)} · بانکی:{' '}
            {formatToman(Math.max(0, periodStats.totalExpenses - periodStats.cashExpenses))}
          </div>
        </div>

        <div className={`${glassCard} p-4 space-y-1.5`}>
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>سود خالص واقعی</span>
            <Calculator className="w-4 h-4 text-sky-500" />
          </div>
          <div
            className={`font-digits text-xl font-bold ${
              periodStats.netProfit >= 0
                ? 'text-sky-700 dark:text-sky-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatSignedToman(periodStats.netProfit)}{' '}
            <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">تومان</span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400">
            درآمد منهای کل هزینه‌های ثبت‌شده
          </div>
        </div>

        <div className={`${glassCard} p-4 space-y-1.5`}>
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>نقدی مورد انتظار صندوق (امروز)</span>
            <Wallet className="w-4 h-4 text-amber-500" />
          </div>
          <div
            className={`font-digits text-xl font-bold ${
              expectedCashInDrawer >= 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatSignedToman(expectedCashInDrawer)}{' '}
            <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">تومان</span>
          </div>
          <div className="text-[11px] font-digits text-slate-600 dark:text-slate-400">
            تنخواه + نقدی امروز − هزینه نقدی امروز
          </div>
        </div>
      </div>

      {/* Main Split: Expenses (left/first) + Shift Closing (right/second) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Expenses Column */}
        <div className="lg:col-span-5 space-y-4">
          <form onSubmit={handleCreateExpense} className={`${glassCard} p-4 sm:p-5 space-y-3.5`}>
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/10 pb-2.5">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
                <Receipt className="w-4 h-4 text-rose-500" />
                <span>ثبت هزینه جدید</span>
              </h3>
              <span className="font-digits text-[11px] text-slate-500 dark:text-slate-400">
                {todayDate}
              </span>
            </div>

            <label className="block">
              <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                عنوان هزینه
              </span>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.EXPENSE_TITLE_MAX}
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                placeholder="مثلاً خرید دانه قهوه یا تعمیر آنالوگ دسته"
                className={`w-full ${glassInput} px-3 py-2 text-xs`}
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                  دسته‌بندی
                </span>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                  className={`w-full ${glassInput} px-2.5 py-2 text-xs`}
                >
                  {EXPENSE_CATEGORY_OPTIONS.map((opt) => (
                    <option
                      key={opt.id}
                      value={opt.id}
                      className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                  مبلغ (تومان)
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(toEnglishDigits(e.target.value).replace(/[^\d]/g, ''))}
                  placeholder="120000"
                  className={`w-full ${glassInput} px-3 py-2 text-xs font-digits font-bold text-rose-700 dark:text-rose-300`}
                />
              </label>
            </div>

            <div className="space-y-1">
              <span className="block text-xs text-slate-700 dark:text-slate-300">
                پرداخت از محل
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {PAYMENT_METHOD_OPTIONS.map((opt) => {
                  const active = expMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExpMethod(opt.id)}
                      className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-600/20 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                          : 'bg-white/60 dark:bg-white/5 border-slate-300/75 dark:border-white/10 text-slate-600 dark:text-slate-300'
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
            </div>

            <label className="block">
              <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                توضیحات (اختیاری)
              </span>
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.DEBTOR_NOTE_MAX}
                value={expNote}
                onChange={(e) => setExpNote(e.target.value)}
                placeholder="یادداشت کوتاه..."
                className={`w-full ${glassInput} px-3 py-2 text-xs`}
              />
            </label>

            {expError ? (
              <div className="text-xs text-red-700 dark:text-red-400 bg-red-500/15 border border-red-500/30 rounded-xl px-3 py-2">
                {expError}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={expSaving}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold transition-all active:scale-95 cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>{expSaving ? 'در حال ثبت...' : 'ثبت هزینه'}</span>
            </button>
          </form>

          {/* Expenses list */}
          <div className={`${glassCard} overflow-hidden`}>
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
              <span>لیست هزینه‌های {period === 'today' ? 'امروز' : 'این ماه'}</span>
              <span className="font-digits text-slate-500 dark:text-slate-400">
                {visibleExpenses.length} مورد
              </span>
            </div>
            {visibleExpenses.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                هنوز هزینه‌ای برای این بازه ثبت نشده است.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/75 dark:divide-white/10 max-h-80 overflow-y-auto">
                {visibleExpenses.map((ex) => (
                  <div
                    key={ex.id}
                    className="p-3 flex items-center justify-between gap-2 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.02]"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {ex.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                        <span>{getExpenseCategoryLabel(ex.category)}</span>
                        <span>·</span>
                        <span>{getPaymentMethodLabel(ex.paymentMethod)}</span>
                        <span>·</span>
                        <span className="font-digits">
                          {period === 'month' ? `${ex.jalaliDate} ` : ''}
                          {ex.jalaliTime.slice(0, 5)}
                        </span>
                      </div>
                      {ex.note ? (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {ex.note}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-digits text-xs font-bold text-rose-600 dark:text-rose-400">
                        -{formatToman(ex.amount)} ت
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteExpense(ex.id)}
                        title="حذف هزینه"
                        className="p-1 rounded-lg text-slate-500 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Shift Closing Column */}
        <div className="lg:col-span-7 space-y-4">
          <form onSubmit={handleCloseShift} className={`${glassCard} p-4 sm:p-5 space-y-4`}>
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/10 pb-2.5">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-emerald-500" />
                <span>بستن صندوق و تحویل شیفت</span>
              </h3>
              <span className="font-digits text-[11px] text-slate-500 dark:text-slate-400">
                {nowStamp.jalaliDate} · {nowStamp.jalaliTime.slice(0, 5)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                  نام اپراتور / تحویل‌دهنده
                </span>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.OPERATOR_NAME_MAX}
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className={`w-full ${glassInput} px-3 py-2 text-xs`}
                />
              </label>

              <div className="space-y-1">
                <span className="block text-xs text-slate-700 dark:text-slate-300">
                  عنوان شیفت
                </span>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.SHIFT_LABEL_MAX}
                  value={shiftLabel}
                  onChange={(e) => setShiftLabel(e.target.value)}
                  className={`w-full ${glassInput} px-3 py-2 text-xs`}
                />
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {SHIFT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setShiftLabel(preset)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer ${
                        shiftLabel === preset
                          ? 'bg-emerald-600/20 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                          : 'bg-white/50 dark:bg-white/5 border-slate-300/70 dark:border-white/10 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-100/80 dark:bg-black/35 border border-slate-300/70 dark:border-white/10 p-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">درآمد نقدی امروز</div>
                <div className="font-digits font-bold text-slate-900 dark:text-white mt-0.5">
                  {formatToman(todayStats.cashIncome)} ت
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">درآمد پوز کارت</div>
                <div className="font-digits font-bold text-slate-900 dark:text-white mt-0.5">
                  {formatToman(todayStats.posIncome)} ت
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">کارت به کارت</div>
                <div className="font-digits font-bold text-slate-900 dark:text-white mt-0.5">
                  {formatToman(todayStats.cardToCardIncome)} ت
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">هزینه نقدی امروز</div>
                <div className="font-digits font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                  -{formatToman(todayStats.cashExpenses)} ت
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">تعداد تراکنش امروز</div>
                <div className="font-digits font-bold text-slate-900 dark:text-white mt-0.5">
                  {todayStats.transactionsCount}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">موجودی مورد انتظار</div>
                <div className="font-digits font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                  {formatSignedToman(expectedCashInDrawer)} ت
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                  تنخواه اول شیفت (تومان)
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={openingCash}
                  onChange={(e) => handleOpeningCashChange(e.target.value)}
                  className={`w-full ${glassInput} px-3 py-2 text-xs font-digits font-bold`}
                />
              </label>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-700 dark:text-slate-300">
                    نقدی شمارش‌شده صندوق (تومان)
                  </span>
                  <button
                    type="button"
                    onClick={() => setCountedCash(String(Math.max(0, expectedCashInDrawer)))}
                    className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                  >
                    برابر مورد انتظار
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={countedCash}
                  onChange={(e) =>
                    setCountedCash(toEnglishDigits(e.target.value).replace(/[^\d]/g, ''))
                  }
                  placeholder={String(Math.max(0, expectedCashInDrawer))}
                  className={`w-full ${glassInput} px-3 py-2 text-sm font-digits font-bold text-emerald-700 dark:text-emerald-300`}
                />
              </div>
            </div>

            {hasCountedInput ? (
              <div
                className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between text-xs font-bold ${
                  cashDifference === 0
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
                    : cashDifference > 0
                      ? 'bg-sky-500/15 border-sky-500/40 text-sky-800 dark:text-sky-200'
                      : 'bg-rose-500/15 border-rose-500/40 text-rose-800 dark:text-rose-200'
                }`}
              >
                <span>
                  {cashDifference === 0
                    ? 'تراز صندوق کامل است'
                    : cashDifference > 0
                      ? 'اضافی صندوق:'
                      : 'کسری صندوق:'}
                </span>
                <span className="font-digits text-sm">
                  {formatSignedToman(cashDifference, true)} تومان
                </span>
              </div>
            ) : null}

            <label className="block">
              <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                توضیحات تحویل شیفت (اختیاری)
              </span>
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.ALERT_DETAILS_MAX}
                value={shiftNote}
                onChange={(e) => setShiftNote(e.target.value)}
                placeholder="نکته برای شیفت بعدی یا توضیح اختلاف صندوق..."
                className={`w-full ${glassInput} px-3 py-2 text-xs`}
              />
            </label>

            {shiftError ? (
              <div className="text-xs text-red-700 dark:text-red-400 bg-red-500/15 border border-red-500/30 rounded-xl px-3 py-2">
                {shiftError}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={shiftSaving}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition-all active:scale-95 cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{shiftSaving ? 'در حال ثبت...' : 'ثبت بستن صندوق و تحویل شیفت'}</span>
            </button>
          </form>

          {/* Shift Closings History */}
          <div className={`${glassCard} overflow-hidden`}>
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
              <span>تاریخچه تحویل شیفت (غیرقابل ویرایش)</span>
              <span className="font-digits text-slate-500 dark:text-slate-400">
                {shiftClosings.length} گزارش
              </span>
            </div>
            {shiftClosings.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                هنوز هیچ گزارشی برای بستن صندوق ثبت نشده است.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/75 dark:divide-white/10 max-h-96 overflow-y-auto">
                {[...shiftClosings]
                  .sort((a, b) => b.createdAtMs - a.createdAtMs)
                  .map((s) => (
                    <div key={s.id} className="p-3.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {s.shiftLabel}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-700 dark:text-slate-300">{s.operatorName}</span>
                          <span className="text-slate-400">·</span>
                          <span className="font-digits text-[11px] text-slate-500 dark:text-slate-400">
                            {s.jalaliDate} — {s.jalaliTime.slice(0, 5)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold font-digits ${
                              s.cashDifference === 0
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : s.cashDifference > 0
                                  ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {s.cashDifference === 0
                              ? 'تراز'
                              : s.cashDifference > 0
                                ? `اضافی ${formatSignedToman(s.cashDifference, true)}`
                                : `کسری ${formatSignedToman(s.cashDifference)}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyShiftSummary(s)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/15 text-[11px] font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                          >
                            {copiedShiftId === s.id ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedShiftId === s.id ? 'کپی شد' : 'کپی'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteShiftClosing(s.id)}
                            title="حذف گزارش شیفت"
                            className="p-1 rounded-lg text-slate-500 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-digits text-slate-600 dark:text-slate-400">
                        <span>درآمد: {formatToman(s.totalIncome)} ت</span>
                        <span>هزینه: {formatToman(s.totalExpenses)} ت</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          سود خالص: {formatSignedToman(s.netProfit)} ت
                        </span>
                        <span>مورد انتظار: {formatSignedToman(s.expectedCashInDrawer)} ت</span>
                        <span>شمارش‌شده: {formatToman(s.countedCash)} ت</span>
                      </div>
                      {s.note ? (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          توضیح: {s.note}
                        </div>
                      ) : null}
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
