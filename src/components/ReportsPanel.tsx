import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Calendar,
  Check,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  LineChart as LineChartIcon,
  Loader2,
  Pencil,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  PAYMENT_METHOD_OPTIONS,
  SCHEMA_LIMITS,
  formatCardNumber,
  getCardShortLabel,
  getPaymentMethodLabel,
  normalizePaymentMethod,
  type PaymentMethod,
  type ShopSettings,
  type TransactionRecord,
} from '../types/gamenet';
import {
  formatDurationHMS,
  formatJalaliMonthLabel,
  formatToman,
  getJalaliStamp,
  pad2,
  toEnglishDigits,
} from '../utils/jalali';
import {
  exportReportToExcel,
  exportReportToPdf,
  type ReportExportPayload,
} from '../utils/reportExport';
import { hexToRgba } from '../utils/theme';

interface ReportsPanelProps {
  transactions: TransactionRecord[];
  settings: ShopSettings;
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
}

function getPreviousJalaliMonths(currentMonth: string, count = 6): string[] {
  const [yStr, mStr] = currentMonth.split('/');
  let y = Number(yStr) || 1404;
  let m = Number(mStr) || 1;
  const list: string[] = [];
  for (let i = 0; i < count; i++) {
    list.unshift(`${y}/${pad2(m)}`);
    m -= 1;
    if (m < 1) {
      m = 12;
      y -= 1;
    }
  }
  return list;
}

function getJalaliMonthDaysCount(
  monthKey: string,
  transactions: TransactionRecord[],
): number {
  const [yStr, mStr] = monthKey.split('/');
  const y = Number(yStr) || 1404;
  const m = Number(mStr) || 1;
  if (m <= 6) return 31;
  if (m <= 11) return 30;
  // Standard 33-year Jalali leap cycle check + fallback if day 30 exists in transactions
  const isLeap = [1, 5, 9, 13, 17, 22, 26, 30].includes(y % 33);
  if (isLeap) return 30;
  const hasDay30 = transactions.some((t) => t.jalaliDate === `${monthKey}/30`);
  return hasDay30 ? 30 : 29;
}

interface RevenueChartDatum {
  jalaliDate?: string;
  label?: string;
  cash: number;
  pos: number;
  cardToCard: number;
  total: number;
  txCount: number;
}

function formatCompactTomanAxis(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '0';
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}K`;
  }
  return String(Math.round(value));
}

function parseTooltipIndex(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) {
    return raw;
  }
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return null;
}

const RevenueChartTooltip: React.FC<{
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: RevenueChartDatum }>;
  accent: string;
}> = ({ active, payload, accent }) => {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;

  const heading = item.jalaliDate ? `تاریخ ${item.jalaliDate}` : item.label || '';

  return (
    <div
      dir="rtl"
      className="min-w-[190px] rounded-xl border border-slate-300/80 dark:border-white/20 bg-white/95 dark:bg-[#0b1220]/95 backdrop-blur-md p-2.5 shadow-xl text-[11px] space-y-1.5"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-1">
        <span className="font-bold text-slate-900 dark:text-white font-digits">
          {heading}
        </span>
        <span className="font-digits text-slate-500 dark:text-slate-400">
          {item.txCount} تراکنش
        </span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: accent }}
          />
          <span>نقدی</span>
        </span>
        <span className="font-digits font-semibold text-slate-900 dark:text-white">
          {formatToman(item.cash)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
          <span className="w-2 h-2 rounded-full bg-sky-500" />
          <span>پوز کارت</span>
        </span>
        <span className="font-digits font-semibold text-slate-900 dark:text-white">
          {formatToman(item.pos)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
          <span className="w-2 h-2 rounded-full bg-violet-500" />
          <span>کارت به کارت</span>
        </span>
        <span className="font-digits font-semibold text-slate-900 dark:text-white">
          {formatToman(item.cardToCard)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-slate-200 dark:border-white/10 pt-1">
        <span className="font-semibold text-slate-900 dark:text-white">جمع کل</span>
        <span className="font-digits font-bold text-emerald-700 dark:text-emerald-300">
          {formatToman(item.total)} تومان
        </span>
      </div>
    </div>
  );
};

export const ReportsPanel: React.FC<ReportsPanelProps> = ({
  transactions,
  settings,
  onDeleteTransaction,
  onUpdateTransaction,
}) => {
  const todayStamp = getJalaliStamp(new Date());
  const [periodMode, setPeriodMode] = useState<'daily' | 'monthly'>('daily');
  const [selectedDate, setSelectedDate] = useState<string>(todayStamp.jalaliDate);
  const [selectedMonth, setSelectedMonth] = useState<string>(todayStamp.jalaliMonth);
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [dailyChartType, setDailyChartType] = useState<'bar' | 'line'>('bar');
  const [monthlyChartType, setMonthlyChartType] = useState<'bar' | 'line'>('bar');
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editPosRef, setEditPosRef] = useState('');
  const [editCardId, setEditCardId] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  const accent = settings.themeColor || '#10b981';
  const isLight = (settings.colorMode ?? 'dark') === 'light';
  const chartGridStroke = isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(255, 255, 255, 0.09)';
  const chartAxisTickColor = isLight ? '#475569' : '#94a3b8';
  const chartCursorFill = isLight ? 'rgba(15, 23, 42, 0.05)' : 'rgba(255, 255, 255, 0.05)';
  const glassCard =
    'bg-white/18 dark:bg-[#0f1724]/18 glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl';
  const glassInner =
    'bg-white/40 dark:bg-black/35 border border-white/35 dark:border-white/15 rounded-xl';

  const availableDates = useMemo(() => {
    const set = new Set<string>([todayStamp.jalaliDate]);
    transactions.forEach((t) => set.add(t.jalaliDate));
    return Array.from(set).sort().reverse();
  }, [transactions, todayStamp.jalaliDate]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>([todayStamp.jalaliMonth]);
    transactions.forEach((t) => set.add(t.jalaliMonth));
    return Array.from(set).sort().reverse();
  }, [transactions, todayStamp.jalaliMonth]);

  const periodTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (periodMode === 'daily') {
        return t.jalaliDate === selectedDate;
      }
      return t.jalaliMonth === selectedMonth;
    });
  }, [transactions, periodMode, selectedDate, selectedMonth]);

  const filteredTransactions = useMemo(() => {
    if (methodFilter === 'all') return periodTransactions;
    return periodTransactions.filter(
      (t) => normalizePaymentMethod(t.paymentMethod) === methodFilter,
    );
  }, [periodTransactions, methodFilter]);

  const summary = useMemo(() => {
    let totalRevenue = 0;
    let totalCash = 0;
    let totalPos = 0;
    let totalCardToCard = 0;
    let totalSeconds = 0;

    periodTransactions.forEach((t) => {
      totalRevenue += t.amount;
      totalSeconds += t.durationSeconds;
      const m = normalizePaymentMethod(t.paymentMethod);
      if (m === 'pos') totalPos += t.amount;
      else if (m === 'card_to_card') totalCardToCard += t.amount;
      else totalCash += t.amount;
    });

    const daysCount =
      periodMode === 'daily'
        ? 1
        : Math.max(1, new Set(periodTransactions.map((t) => t.jalaliDate)).size);
    const totalCost = settings.dailyCostPerConsole * 4 * daysCount;
    const netProfit = totalRevenue - totalCost;

    return {
      totalRevenue,
      totalCash,
      totalPos,
      totalCardToCard,
      totalSeconds,
      totalCost,
      netProfit,
      daysCount,
      sessionCount: periodTransactions.length,
    };
  }, [periodTransactions, periodMode, settings.dailyCostPerConsole]);

  const bankCards = settings.bankCards || [];

  const bankCardBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { id: string; label: string; total: number; count: number }
    >();
    bankCards.forEach((card) => {
      map.set(card.id, {
        id: card.id,
        label: getCardShortLabel(card),
        total: 0,
        count: 0,
      });
    });

    periodTransactions.forEach((tx) => {
      if (normalizePaymentMethod(tx.paymentMethod) !== 'card_to_card') return;
      const key = (tx.cardId || '').trim() || '__unspecified__';
      const existing = map.get(key);
      if (existing) {
        existing.total += tx.amount;
        existing.count += 1;
      } else {
        map.set(key, {
          id: key,
          label:
            key === '__unspecified__'
              ? 'کارت مشخص‌نشده / قدیمی'
              : tx.cardLabel?.trim() || 'کارت حذف‌شده',
          total: tx.amount,
          count: 1,
        });
      }
    });

    const rows = Array.from(map.values()).filter(
      (r) => r.total > 0 || bankCards.some((c) => c.id === r.id),
    );
    const total = rows.reduce((s, r) => s + r.total, 0);
    return { rows, total };
  }, [periodTransactions, bankCards]);

  const perConsoleStats = useMemo(() => {
    const rows = ([1, 2, 3, 4] as const).map((num) => {
      const list = periodTransactions.filter((t) => t.stationNumber === num);
      const revenue = list.reduce((s, t) => s + t.amount, 0);
      const cash = list
        .filter((t) => normalizePaymentMethod(t.paymentMethod) === 'cash')
        .reduce((s, t) => s + t.amount, 0);
      const pos = list
        .filter((t) => normalizePaymentMethod(t.paymentMethod) === 'pos')
        .reduce((s, t) => s + t.amount, 0);
      const cardToCard = list
        .filter((t) => normalizePaymentMethod(t.paymentMethod) === 'card_to_card')
        .reduce((s, t) => s + t.amount, 0);
      const durationSeconds = list.reduce((s, t) => s + t.durationSeconds, 0);
      const overhead = settings.dailyCostPerConsole * summary.daysCount;
      const profit = revenue - overhead;
      return {
        stationNumber: num,
        sessions: list.length,
        durationSeconds,
        cash,
        pos,
        cardToCard,
        revenue,
        overhead,
        profit,
      };
    });
    const maxRevenue = Math.max(1, ...rows.map((r) => r.revenue));
    const maxAbsProfit = Math.max(1, ...rows.map((r) => Math.abs(r.profit)));
    const totalStationsRev = rows.reduce((s, r) => s + r.revenue, 0);
    return { rows, maxRevenue, maxAbsProfit, totalStationsRev };
  }, [periodTransactions, settings.dailyCostPerConsole, summary.daysCount]);

  // Monthly Comparative Revenue Series (last 6 months + any older recorded months)
  const monthlyComparison = useMemo(() => {
    const monthSet = new Set<string>(getPreviousJalaliMonths(todayStamp.jalaliMonth, 6));
    transactions.forEach((t) => {
      if (t.jalaliMonth) monthSet.add(t.jalaliMonth);
    });
    const sortedMonths = Array.from(monthSet).sort().slice(-8);

    const series = sortedMonths.map((monthKey) => {
      const list = transactions.filter((t) => t.jalaliMonth === monthKey);
      const cash = list
        .filter((t) => normalizePaymentMethod(t.paymentMethod) === 'cash')
        .reduce((s, t) => s + t.amount, 0);
      const pos = list
        .filter((t) => normalizePaymentMethod(t.paymentMethod) === 'pos')
        .reduce((s, t) => s + t.amount, 0);
      const cardToCard = list
        .filter((t) => normalizePaymentMethod(t.paymentMethod) === 'card_to_card')
        .reduce((s, t) => s + t.amount, 0);
      const total = cash + pos + cardToCard;
      const activeDays = new Set(list.map((t) => t.jalaliDate)).size;
      const cost = settings.dailyCostPerConsole * 4 * activeDays;
      const netProfit = total - cost;
      const label = formatJalaliMonthLabel(monthKey);
      return {
        monthKey,
        label,
        shortLabel: label.split(' ')[0] || label,
        cash,
        pos,
        cardToCard,
        total,
        netProfit,
        txCount: list.length,
      };
    });

    const maxMonthTotal = Math.max(1, ...series.map((m) => m.total));

    const currentIdx = series.findIndex((m) => m.monthKey === selectedMonth);
    const currentItem = currentIdx >= 0 ? series[currentIdx] : series[series.length - 1];
    const prevItem = currentIdx > 0 ? series[currentIdx - 1] : null;
    const growthPct =
      prevItem && prevItem.total > 0 && currentItem
        ? Math.round(((currentItem.total - prevItem.total) / prevItem.total) * 100)
        : null;

    return { series, maxMonthTotal, growthPct };
  }, [transactions, todayStamp.jalaliMonth, selectedMonth, settings.dailyCostPerConsole]);

  const activeHoveredItem = useMemo(
    () =>
      monthlyComparison.series.find((m) => m.monthKey === hoveredMonth) ||
      monthlyComparison.series.find((m) => m.monthKey === selectedMonth) ||
      monthlyComparison.series[monthlyComparison.series.length - 1],
    [hoveredMonth, monthlyComparison.series, selectedMonth],
  );

  // Day-by-Day Comparative Revenue Series for the selected month
  const dailyTrendInMonth = useMemo(() => {
    const daysCount = getJalaliMonthDaysCount(selectedMonth, transactions);
    const dayMap = new Map<
      string,
      { cash: number; pos: number; cardToCard: number; total: number; txCount: number }
    >();

    transactions.forEach((t) => {
      if (t.jalaliMonth !== selectedMonth) return;
      const existing = dayMap.get(t.jalaliDate) || {
        cash: 0,
        pos: 0,
        cardToCard: 0,
        total: 0,
        txCount: 0,
      };
      const m = normalizePaymentMethod(t.paymentMethod);
      if (m === 'pos') existing.pos += t.amount;
      else if (m === 'card_to_card') existing.cardToCard += t.amount;
      else existing.cash += t.amount;
      existing.total += t.amount;
      existing.txCount += 1;
      dayMap.set(t.jalaliDate, existing);
    });

    const days = Array.from({ length: daysCount }, (_, idx) => {
      const dayNum = idx + 1;
      const dayLabel = pad2(dayNum);
      const jalaliDate = `${selectedMonth}/${dayLabel}`;
      const bucket = dayMap.get(jalaliDate) || {
        cash: 0,
        pos: 0,
        cardToCard: 0,
        total: 0,
        txCount: 0,
      };
      return {
        dayNum,
        dayLabel,
        jalaliDate,
        ...bucket,
      };
    });

    const maxDayTotal = Math.max(1, ...days.map((d) => d.total));
    const monthTotal = days.reduce((s, d) => s + d.total, 0);
    const activeDays = days.filter((d) => d.total > 0);
    const avgActiveDay =
      activeDays.length > 0 ? Math.round(monthTotal / activeDays.length) : 0;
    const peakDay =
      activeDays.length > 0
        ? activeDays.reduce((best, cur) => (cur.total > best.total ? cur : best))
        : null;

    return {
      days,
      maxDayTotal,
      monthTotal,
      activeDaysCount: activeDays.length,
      avgActiveDay,
      peakDay,
    };
  }, [selectedMonth, transactions]);

  const activeHoveredDay = useMemo(() => {
    if (hoveredDay) {
      const match = dailyTrendInMonth.days.find((d) => d.jalaliDate === hoveredDay);
      if (match) return match;
    }
    if (periodMode === 'daily') {
      const selectedMatch = dailyTrendInMonth.days.find(
        (d) => d.jalaliDate === selectedDate,
      );
      if (selectedMatch) return selectedMatch;
    }
    const todayMatch = dailyTrendInMonth.days.find(
      (d) => d.jalaliDate === todayStamp.jalaliDate,
    );
    return (
      todayMatch ||
      dailyTrendInMonth.peakDay ||
      dailyTrendInMonth.days[0]
    );
  }, [
    hoveredDay,
    dailyTrendInMonth.days,
    dailyTrendInMonth.peakDay,
    periodMode,
    selectedDate,
    todayStamp.jalaliDate,
  ]);

  const buildExportPayload = (): ReportExportPayload => {
    const nowStamp = getJalaliStamp(new Date());
    const periodLabel =
      periodMode === 'daily'
        ? selectedDate
        : formatJalaliMonthLabel(selectedMonth);
    const fileSlug =
      periodMode === 'daily'
        ? selectedDate.replace(/\//g, '-')
        : selectedMonth.replace(/\//g, '-');
    const methodFilterLabel =
      methodFilter === 'all' ? 'همه روش‌ها' : getPaymentMethodLabel(methodFilter);

    return {
      periodMode,
      periodLabel,
      fileSlug,
      methodFilterLabel,
      generatedAtLabel: `${nowStamp.jalaliDate} — ${nowStamp.jalaliTime}`,
      summary,
      perConsoleRows: perConsoleStats.rows,
      monthlySeries: monthlyComparison.series,
      transactions: filteredTransactions,
    };
  };

  const handleExportExcel = async () => {
    if (exportingExcel) return;
    setExportError(null);
    setExportingExcel(true);
    try {
      await exportReportToExcel(buildExportPayload());
    } catch {
      setExportError(
        'ساخت فایل اکسل ناموفق بود. در صورت آفلاین بودن، یک‌بار با اینترنت متصل امتحان کنید یا از خروجی CSV استفاده نمایید.',
      );
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPdf = async () => {
    if (exportingPdf) return;
    setExportError(null);
    setExportingPdf(true);
    try {
      await exportReportToPdf(buildExportPayload());
    } catch {
      setExportError(
        'ساخت فایل PDF ناموفق بود. در صورت آفلاین بودن، یک‌بار با اینترنت متصل امتحان کنید.',
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'تاریخ شمسی',
      'ساعت',
      'دستگاه',
      'نوع',
      'دسته',
      'مدت (ثانیه)',
      'روش پرداخت',
      'کد پیگیری / ۴ رقم کارت',
      'مبلغ (تومان)',
      'توضیحات',
    ];
    const rows = filteredTransactions.map((t) => [
      t.jalaliDate,
      t.jalaliTime,
      t.stationNumber === 0 ? 'بدهی/بوفه' : String(t.stationNumber),
      t.type === 'debt_payment'
        ? 'تسویه بدهی'
        : t.type === 'buffet'
          ? 'بوفه'
          : t.type === 'coffee'
            ? 'قهوه'
            : 'بازی',
      String(t.controllers),
      String(t.durationSeconds),
      getPaymentMethodLabel(t.paymentMethod),
      t.posRef
        ? t.cardLabel
          ? `${t.cardLabel} (${t.posRef})`
          : t.posRef
        : t.cardLabel || '-',
      String(t.amount),
      t.note || '-',
    ]);
    const escapeCsvCell = (value: string): string => {
      const normalized = String(value ?? '').replace(/\r?\n/g, ' ');
      if (/[",]/.test(normalized)) {
        return `"${normalized.replace(/"/g, '""')}"`;
      }
      return normalized;
    };
    const csv =
      '\uFEFF' + [headers, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mrfifa-report-${periodMode === 'daily' ? selectedDate : selectedMonth}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0 w-full">
      {/* Filter Toolbar */}
      <div className={`${glassCard} p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4 min-w-0`}>
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto min-w-0">
          <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-black/40 rounded-xl border border-slate-300/80 dark:border-white/10">
            <button
              type="button"
              onClick={() => setPeriodMode('daily')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all active:scale-95 cursor-pointer ${
                periodMode === 'daily'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              گزارش روزانه
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('monthly')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all active:scale-95 cursor-pointer ${
                periodMode === 'monthly'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              گزارش ماهانه
            </button>
          </div>

          <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
            <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {periodMode === 'daily' ? (
              <select
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full sm:w-auto min-w-0 bg-white/85 dark:bg-black/45 border border-slate-300/85 dark:border-white/15 rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-digits text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              >
                {availableDates.map((d) => (
                  <option
                    key={d}
                    value={d}
                    className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white"
                  >
                    {d === todayStamp.jalaliDate ? `${d} (امروز)` : d}
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full sm:w-auto min-w-0 bg-white/85 dark:bg-black/45 border border-slate-300/85 dark:border-white/15 rounded-xl px-2.5 sm:px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              >
                {availableMonths.map((m) => (
                  <option
                    key={m}
                    value={m}
                    className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white"
                  >
                    {formatJalaliMonthLabel(m)}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-black/40 rounded-xl border border-slate-300/80 dark:border-white/10">
            {(
              [
                { id: 'all', label: 'همه' },
                ...PAYMENT_METHOD_OPTIONS.map((o) => ({ id: o.id, label: o.label })),
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setMethodFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  methodFilter === f.id
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exportingExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 dark:bg-emerald-600/20 hover:bg-emerald-500/25 dark:hover:bg-emerald-600/35 border border-emerald-500/40 text-xs font-semibold text-emerald-800 dark:text-emerald-200 transition-all active:scale-95 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {exportingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-300" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            )}
            <span>خروجی اکسل</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exportingPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 dark:bg-rose-600/20 hover:bg-rose-500/25 dark:hover:bg-rose-600/35 border border-rose-500/40 text-xs font-semibold text-rose-800 dark:text-rose-200 transition-all active:scale-95 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {exportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600 dark:text-rose-300" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            )}
            <span>خروجی PDF</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredTransactions.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-200/75 dark:bg-white/5 hover:bg-slate-300/80 dark:hover:bg-white/10 border border-slate-300/80 dark:border-white/10 text-xs text-slate-800 dark:text-slate-200 transition-all active:scale-95 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {exportError ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 dark:bg-amber-950/35 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          <span>{exportError}</span>
          <button
            type="button"
            onClick={() => setExportError(null)}
            aria-label="بستن پیام خطا"
            className="p-1 rounded-lg hover:bg-amber-500/20 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : null}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className={`${glassCard} p-4`}>
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>کل درآمد {periodMode === 'daily' ? 'روز' : 'ماه'}</span>
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-digits text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              {formatToman(summary.totalRevenue)}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400">تومان</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400 font-digits">
            {summary.sessionCount} تراکنش · {formatDurationHMS(summary.totalSeconds)}
          </div>
        </div>

        <div className={`${glassCard} p-4`}>
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>جمع تسویه نقدی</span>
            <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-digits text-xl sm:text-2xl font-bold text-emerald-700 dark:text-emerald-400">
              {formatToman(summary.totalCash)}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400">تومان</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
            سهم نقدی:{' '}
            <span className="font-digits">
              {summary.totalRevenue > 0
                ? Math.round((summary.totalCash / summary.totalRevenue) * 100)
                : 0}
              %
            </span>
          </div>
        </div>

        <div className={`${glassCard} !border-sky-500/35 p-4`}>
          <div className="flex items-center justify-between text-xs text-sky-700 dark:text-sky-300">
            <span>جمع پوز کارت</span>
            <CreditCard className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-digits text-xl sm:text-2xl font-bold text-sky-700 dark:text-sky-300">
              {formatToman(summary.totalPos)}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400">تومان</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
            سهم پوز:{' '}
            <span className="font-digits">
              {summary.totalRevenue > 0
                ? Math.round((summary.totalPos / summary.totalRevenue) * 100)
                : 0}
              %
            </span>
          </div>
        </div>

        <div className={`${glassCard} !border-violet-500/35 p-4`}>
          <div className="flex items-center justify-between text-xs text-violet-700 dark:text-violet-300">
            <span>جمع کارت به کارت</span>
            <ArrowLeftRight className="w-4 h-4 text-violet-600 dark:text-violet-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-digits text-xl sm:text-2xl font-bold text-violet-700 dark:text-violet-300">
              {formatToman(summary.totalCardToCard)}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400">تومان</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
            سهم کارت به کارت:{' '}
            <span className="font-digits">
              {summary.totalRevenue > 0
                ? Math.round((summary.totalCardToCard / summary.totalRevenue) * 100)
                : 0}
              %
            </span>
          </div>
        </div>

        <div className={`${glassCard} p-4`}>
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>سود خالص کل</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-500">پس از کسر هزینه</span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span
              className={`font-digits text-xl sm:text-2xl font-bold ${
                summary.netProfit >= 0
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {formatToman(summary.netProfit)}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400">تومان</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400 font-digits">
            هزینه کسرشده: {formatToman(summary.totalCost)} تومان
          </div>
        </div>
      </div>

      {/* Comparative Daily Trend Chart (Recharts Bar / Line) for Selected Month */}
      <div className={`${glassCard} p-3.5 sm:p-5 space-y-3.5 min-w-0`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-200/80 dark:border-white/10 pb-3">
          <div className="flex items-center gap-2 min-w-0">
            {dailyChartType === 'bar' ? (
              <BarChart3
                className="w-5 h-5 shrink-0"
                style={{ color: isLight ? '#047857' : accent }}
              />
            ) : (
              <LineChartIcon
                className="w-5 h-5 shrink-0"
                style={{ color: isLight ? '#047857' : accent }}
              />
            )}
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                نمودار {dailyChartType === 'bar' ? 'میله‌ای' : 'خطی'} درآمد روزانه ماه
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                روند فروش روزانه در {formatJalaliMonthLabel(selectedMonth)} (کلیک روی هر روز برای مشاهده جزئیات)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-black/40 rounded-xl border border-slate-300/80 dark:border-white/10">
              <button
                type="button"
                onClick={() => setDailyChartType('bar')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  dailyChartType === 'bar'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>میله‌ای</span>
              </button>
              <button
                type="button"
                onClick={() => setDailyChartType('line')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  dailyChartType === 'line'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <LineChartIcon className="w-3.5 h-3.5" />
                <span>خطی</span>
              </button>
            </div>

            <select
              aria-label="انتخاب ماه برای نمودار روند روزانه"
              value={selectedMonth}
              onChange={(e) => {
                setSelectedMonth(e.target.value);
                setHoveredDay(null);
              }}
              className="bg-white/85 dark:bg-black/45 border border-slate-300/85 dark:border-white/15 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              {availableMonths.map((m) => (
                <option
                  key={m}
                  value={m}
                  className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white"
                >
                  {formatJalaliMonthLabel(m)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Month Highlights Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className={`${glassInner} px-3 py-2 flex items-center justify-between gap-2`}>
            <span className="text-slate-600 dark:text-slate-400">جمع کل این ماه:</span>
            <span className="font-digits font-bold text-slate-900 dark:text-white">
              {formatToman(dailyTrendInMonth.monthTotal)} تومان
            </span>
          </div>
          <div className={`${glassInner} px-3 py-2 flex items-center justify-between gap-2`}>
            <span className="text-slate-600 dark:text-slate-400">میانگین روزهای فعال:</span>
            <span
              className="font-digits font-bold"
              style={{ color: isLight ? '#047857' : accent }}
            >
              {formatToman(dailyTrendInMonth.avgActiveDay)} تومان
            </span>
          </div>
          <div className={`${glassInner} px-3 py-2 flex items-center justify-between gap-2`}>
            <span className="text-slate-600 dark:text-slate-400">پرفروش‌ترین روز:</span>
            <span className="font-digits font-bold text-amber-700 dark:text-amber-300 truncate">
              {dailyTrendInMonth.peakDay
                ? `روز ${dailyTrendInMonth.peakDay.dayNum} (${formatToman(dailyTrendInMonth.peakDay.total)})`
                : 'ثبت نشده'}
            </span>
          </div>
        </div>

        {/* Selected / Hovered Day Snapshot Readout */}
        {activeHoveredDay ? (
          <div className={`flex flex-wrap items-center justify-between gap-2.5 ${glassInner} px-3.5 py-2 text-xs`}>
            <div className="font-semibold text-slate-900 dark:text-white">
              تاریخ{' '}
              <span className="font-digits font-bold">{activeHoveredDay.jalaliDate}</span>{' '}
              <span className="font-digits text-slate-600 dark:text-slate-400 font-normal">
                ({activeHoveredDay.txCount} تراکنش)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              <span className="text-emerald-700 dark:text-emerald-300">
                نقدی:{' '}
                <span className="font-digits font-bold">
                  {formatToman(activeHoveredDay.cash)}
                </span>
              </span>
              <span className="text-sky-700 dark:text-sky-300">
                پوز کارت:{' '}
                <span className="font-digits font-bold">
                  {formatToman(activeHoveredDay.pos)}
                </span>
              </span>
              <span className="text-violet-700 dark:text-violet-300">
                کارت به کارت:{' '}
                <span className="font-digits font-bold">
                  {formatToman(activeHoveredDay.cardToCard)}
                </span>
              </span>
              <span className="text-slate-900 dark:text-white">
                جمع:{' '}
                <span className="font-digits font-bold">
                  {formatToman(activeHoveredDay.total)} تومان
                </span>
              </span>
            </div>
          </div>
        ) : null}

        {/* Recharts Daily Revenue Chart (1..30/31) */}
        <div className="w-full h-[240px] sm:h-[260px]" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            {dailyChartType === 'bar' ? (
              <BarChart
                data={dailyTrendInMonth.days}
                margin={{ top: 10, right: 8, left: 0, bottom: 2 }}
                onMouseMove={(state) => {
                  const idx = parseTooltipIndex(state?.activeTooltipIndex);
                  if (idx !== null && dailyTrendInMonth.days[idx]) {
                    setHoveredDay(dailyTrendInMonth.days[idx].jalaliDate);
                  }
                }}
                onMouseLeave={() => setHoveredDay(null)}
                onClick={(state) => {
                  const idx = parseTooltipIndex(state?.activeTooltipIndex);
                  if (idx !== null && dailyTrendInMonth.days[idx]) {
                    setPeriodMode('daily');
                    setSelectedDate(dailyTrendInMonth.days[idx].jalaliDate);
                  }
                }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={chartGridStroke}
                />
                <XAxis
                  dataKey="dayNum"
                  tick={{ fill: chartAxisTickColor, fontSize: 10 }}
                  axisLine={{ stroke: chartGridStroke }}
                  tickLine={false}
                  interval={1}
                />
                <YAxis
                  tickFormatter={formatCompactTomanAxis}
                  tick={{ fill: chartAxisTickColor, fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                />
                <Tooltip
                  cursor={{ fill: chartCursorFill }}
                  content={<RevenueChartTooltip accent={accent} />}
                />
                <Bar
                  dataKey="cash"
                  stackId="dailyRev"
                  fill={accent}
                  radius={[0, 0, 2, 2]}
                  maxBarSize={18}
                  cursor="pointer"
                />
                <Bar
                  dataKey="pos"
                  stackId="dailyRev"
                  fill="#0ea5e9"
                  maxBarSize={18}
                  cursor="pointer"
                />
                <Bar
                  dataKey="cardToCard"
                  stackId="dailyRev"
                  fill="#8b5cf6"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={18}
                  cursor="pointer"
                />
              </BarChart>
            ) : (
              <LineChart
                data={dailyTrendInMonth.days}
                margin={{ top: 10, right: 10, left: 0, bottom: 2 }}
                onMouseMove={(state) => {
                  const idx = parseTooltipIndex(state?.activeTooltipIndex);
                  if (idx !== null && dailyTrendInMonth.days[idx]) {
                    setHoveredDay(dailyTrendInMonth.days[idx].jalaliDate);
                  }
                }}
                onMouseLeave={() => setHoveredDay(null)}
                onClick={(state) => {
                  const idx = parseTooltipIndex(state?.activeTooltipIndex);
                  if (idx !== null && dailyTrendInMonth.days[idx]) {
                    setPeriodMode('daily');
                    setSelectedDate(dailyTrendInMonth.days[idx].jalaliDate);
                  }
                }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={chartGridStroke}
                />
                <XAxis
                  dataKey="dayNum"
                  tick={{ fill: chartAxisTickColor, fontSize: 10 }}
                  axisLine={{ stroke: chartGridStroke }}
                  tickLine={false}
                  interval={1}
                />
                <YAxis
                  tickFormatter={formatCompactTomanAxis}
                  tick={{ fill: chartAxisTickColor, fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                />
                <Tooltip
                  cursor={{ stroke: chartAxisTickColor, strokeDasharray: '3 3' }}
                  content={<RevenueChartTooltip accent={accent} />}
                />
                <Line
                  type="monotone"
                  dataKey="total"
                  stroke={accent}
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: accent, strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: accent, stroke: '#ffffff', strokeWidth: 1.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="pos"
                  stroke="#0ea5e9"
                  strokeWidth={1.75}
                  dot={false}
                  activeDot={{ r: 4, fill: '#0ea5e9' }}
                />
                <Line
                  type="monotone"
                  dataKey="cardToCard"
                  stroke="#8b5cf6"
                  strokeWidth={1.75}
                  dot={false}
                  activeDot={{ r: 4, fill: '#8b5cf6' }}
                />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400 pt-1 border-t border-slate-200/80 dark:border-white/10">
          <span>
            {dailyTrendInMonth.activeDaysCount} روز دارای فروش از {dailyTrendInMonth.days.length} روز ماه
          </span>
          <div className="flex flex-wrap items-center gap-4">
            {dailyChartType === 'bar' ? (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm"
                  style={{ backgroundColor: accent }}
                />
                <span>نقدی</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm"
                  style={{ backgroundColor: accent }}
                />
                <span>جمع کل روز</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" />
              <span>پوز کارت</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-violet-500" />
              <span>کارت به کارت</span>
            </span>
          </div>
        </div>
      </div>

      {/* Comparative Monthly Revenue Chart + Per-Console Profit Visual Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch min-w-0">
        {/* Monthly Comparative Revenue Chart (Recharts Bar / Line) */}
        <div className={`lg:col-span-7 min-w-0 ${glassCard} p-3.5 sm:p-5 flex flex-col justify-between space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/10 pb-3">
            <div className="flex items-center gap-2">
              {monthlyChartType === 'bar' ? (
                <BarChart3
                  className="w-5 h-5"
                  style={{ color: isLight ? '#047857' : accent }}
                />
              ) : (
                <LineChartIcon
                  className="w-5 h-5"
                  style={{ color: isLight ? '#047857' : accent }}
                />
              )}
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  نمودار {monthlyChartType === 'bar' ? 'میله‌ای' : 'خطی'} درآمد ماهانه
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  مقایسه ۶ ماه اخیر (روی هر ماه کلیک کنید تا گزارش تفکیکی آن ماه نمایش داده شود)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {monthlyComparison.growthPct !== null ? (
                <div
                  className={`text-xs font-semibold font-digits ${
                    monthlyComparison.growthPct >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {monthlyComparison.growthPct >= 0 ? '+' : ''}
                  {monthlyComparison.growthPct}% نسبت به ماه قبل
                </div>
              ) : null}

              <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-black/40 rounded-xl border border-slate-300/80 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setMonthlyChartType('bar')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    monthlyChartType === 'bar'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>میله‌ای</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMonthlyChartType('line')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    monthlyChartType === 'line'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <LineChartIcon className="w-3.5 h-3.5" />
                  <span>خطی</span>
                </button>
              </div>
            </div>
          </div>

          {/* Active Month Snapshot Readout */}
          {activeHoveredItem ? (
            <div className={`flex flex-wrap items-center justify-between gap-3 ${glassInner} px-3.5 py-2.5 text-xs`}>
              <div className="font-semibold text-slate-900 dark:text-white">
                {activeHoveredItem.label}{' '}
                <span className="font-digits text-slate-600 dark:text-slate-400 font-normal">
                  ({activeHoveredItem.txCount} تراکنش)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                <span className="text-emerald-700 dark:text-emerald-300">
                  نقدی:{' '}
                  <span className="font-digits font-bold">
                    {formatToman(activeHoveredItem.cash)}
                  </span>
                </span>
                <span className="text-sky-700 dark:text-sky-300">
                  پوز کارت:{' '}
                  <span className="font-digits font-bold">
                    {formatToman(activeHoveredItem.pos)}
                  </span>
                </span>
                <span className="text-violet-700 dark:text-violet-300">
                  کارت به کارت:{' '}
                  <span className="font-digits font-bold">
                    {formatToman(activeHoveredItem.cardToCard)}
                  </span>
                </span>
                <span className="text-slate-900 dark:text-white">
                  جمع:{' '}
                  <span className="font-digits font-bold">
                    {formatToman(activeHoveredItem.total)}
                  </span>
                </span>
              </div>
            </div>
          ) : null}

          {/* Recharts Monthly Comparative Chart (last 6 months) */}
          {(() => {
            const monthlySeries = monthlyComparison.series.slice(-6);
            return (
              <div className="w-full h-[230px] sm:h-[250px]" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  {monthlyChartType === 'bar' ? (
                    <BarChart
                      data={monthlySeries}
                      margin={{ top: 10, right: 8, left: 0, bottom: 2 }}
                      onMouseMove={(state) => {
                        const idx = parseTooltipIndex(state?.activeTooltipIndex);
                        if (idx !== null && monthlySeries[idx]) {
                          setHoveredMonth(monthlySeries[idx].monthKey);
                        }
                      }}
                      onMouseLeave={() => setHoveredMonth(null)}
                      onClick={(state) => {
                        const idx = parseTooltipIndex(state?.activeTooltipIndex);
                        if (idx !== null && monthlySeries[idx]) {
                          setPeriodMode('monthly');
                          setSelectedMonth(monthlySeries[idx].monthKey);
                        }
                      }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke={chartGridStroke}
                      />
                      <XAxis
                        dataKey="shortLabel"
                        tick={{ fill: chartAxisTickColor, fontSize: 11 }}
                        axisLine={{ stroke: chartGridStroke }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={formatCompactTomanAxis}
                        tick={{ fill: chartAxisTickColor, fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        width={46}
                      />
                      <Tooltip
                        cursor={{ fill: chartCursorFill }}
                        content={<RevenueChartTooltip accent={accent} />}
                      />
                      <Bar
                        dataKey="cash"
                        stackId="monthlyRev"
                        fill={accent}
                        radius={[0, 0, 3, 3]}
                        maxBarSize={42}
                        cursor="pointer"
                      />
                      <Bar
                        dataKey="pos"
                        stackId="monthlyRev"
                        fill="#0ea5e9"
                        maxBarSize={42}
                        cursor="pointer"
                      />
                      <Bar
                        dataKey="cardToCard"
                        stackId="monthlyRev"
                        fill="#8b5cf6"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={42}
                        cursor="pointer"
                      />
                    </BarChart>
                  ) : (
                    <LineChart
                      data={monthlySeries}
                      margin={{ top: 10, right: 12, left: 0, bottom: 2 }}
                      onMouseMove={(state) => {
                        const idx = parseTooltipIndex(state?.activeTooltipIndex);
                        if (idx !== null && monthlySeries[idx]) {
                          setHoveredMonth(monthlySeries[idx].monthKey);
                        }
                      }}
                      onMouseLeave={() => setHoveredMonth(null)}
                      onClick={(state) => {
                        const idx = parseTooltipIndex(state?.activeTooltipIndex);
                        if (idx !== null && monthlySeries[idx]) {
                          setPeriodMode('monthly');
                          setSelectedMonth(monthlySeries[idx].monthKey);
                        }
                      }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke={chartGridStroke}
                      />
                      <XAxis
                        dataKey="shortLabel"
                        tick={{ fill: chartAxisTickColor, fontSize: 11 }}
                        axisLine={{ stroke: chartGridStroke }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={formatCompactTomanAxis}
                        tick={{ fill: chartAxisTickColor, fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        width={46}
                      />
                      <Tooltip
                        cursor={{ stroke: chartAxisTickColor, strokeDasharray: '3 3' }}
                        content={<RevenueChartTooltip accent={accent} />}
                      />
                      <Line
                        type="monotone"
                        dataKey="total"
                        stroke={accent}
                        strokeWidth={2.5}
                        dot={{ r: 3.5, fill: accent, strokeWidth: 0 }}
                        activeDot={{ r: 6, fill: accent, stroke: '#ffffff', strokeWidth: 1.5 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="pos"
                        stroke="#0ea5e9"
                        strokeWidth={1.75}
                        dot={{ r: 2.5, fill: '#0ea5e9', strokeWidth: 0 }}
                        activeDot={{ r: 4.5, fill: '#0ea5e9' }}
                      />
                      <Line
                        type="monotone"
                        dataKey="cardToCard"
                        stroke="#8b5cf6"
                        strokeWidth={1.75}
                        dot={{ r: 2.5, fill: '#8b5cf6', strokeWidth: 0 }}
                        activeDot={{ r: 4.5, fill: '#8b5cf6' }}
                      />
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>
            );
          })()}

          <div className="flex flex-wrap items-center justify-end gap-4 text-[11px] text-slate-600 dark:text-slate-400 pt-1 border-t border-slate-200/80 dark:border-white/10">
            {monthlyChartType === 'bar' ? (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm"
                  style={{ backgroundColor: accent }}
                />
                <span>نقدی</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm"
                  style={{ backgroundColor: accent }}
                />
                <span>جمع کل ماه</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" />
              <span>پوز کارت</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-violet-500" />
              <span>کارت به کارت</span>
            </span>
          </div>
        </div>

        {/* Per-Console Profit Breakdown Visual Cards (Consoles 1 to 4) */}
        <div className={`lg:col-span-5 min-w-0 ${glassCard} p-3.5 sm:p-5 flex flex-col justify-between space-y-4`}>
          <div className="border-b border-slate-200/80 dark:border-white/10 pb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                سهم و سود تفکیکی هر دستگاه (1 تا 4)
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                مقایسه درآمد، تعداد بازی و سود خالص در{' '}
                {periodMode === 'daily'
                  ? selectedDate
                  : formatJalaliMonthLabel(selectedMonth)}
              </p>
            </div>
          </div>

          <div className="space-y-3.5 flex-1 flex flex-col justify-center">
            {perConsoleStats.rows.map((row) => {
              const revPct = Math.round(
                (row.revenue / perConsoleStats.maxRevenue) * 100,
              );
              const sharePct =
                perConsoleStats.totalStationsRev > 0
                  ? Math.round(
                      (row.revenue / perConsoleStats.totalStationsRev) * 100,
                    )
                  : 0;
              return (
                <div
                  key={row.stationNumber}
                  className={`${glassInner} p-3 space-y-2`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-7 h-7 rounded-md font-digits font-black text-sm flex items-center justify-center border border-slate-300/80 dark:border-white/15"
                        style={{
                          backgroundColor: hexToRgba(accent, 0.16),
                          color: isLight ? '#0f172a' : accent,
                        }}
                      >
                        {row.stationNumber}
                      </span>
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          دستگاه <span className="font-digits">{row.stationNumber}</span>
                        </div>
                        <div className="text-[10px] text-slate-600 dark:text-slate-400 font-digits">
                          {row.sessions} بازی · {formatDurationHMS(row.durationSeconds)} · سهم{' '}
                          {sharePct}%
                        </div>
                      </div>
                    </div>

                    <div className="text-left">
                      <div
                        className={`font-digits font-bold text-xs ${
                          row.profit >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        سود: {formatToman(row.profit)}
                      </div>
                      <div className="text-[10px] font-digits text-slate-600 dark:text-slate-400">
                        فروش: {formatToman(row.revenue)}
                      </div>
                    </div>
                  </div>

                  {/* Proportional Cash + POS + Card-to-Card Revenue Bar */}
                  <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-black/55 overflow-hidden flex">
                    {row.revenue > 0 ? (
                      <div
                        className="h-full flex transition-all duration-300"
                        style={{ width: `${Math.max(4, revPct)}%` }}
                      >
                        {row.cash > 0 ? (
                          <div
                            className="h-full"
                            style={{
                              width: `${Math.round((row.cash / row.revenue) * 100)}%`,
                              backgroundColor: accent,
                            }}
                          />
                        ) : null}
                        {row.pos > 0 ? (
                          <div
                            className="h-full bg-sky-500"
                            style={{
                              width: `${Math.round((row.pos / row.revenue) * 100)}%`,
                            }}
                          />
                        ) : null}
                        {row.cardToCard > 0 ? (
                          <div
                            className="h-full bg-violet-500"
                            style={{
                              width: `${Math.round((row.cardToCard / row.revenue) * 100)}%`,
                            }}
                          />
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Per-Console Profit Breakdown Table (Consoles 1 to 4) */}
      <div className={`${glassCard} overflow-hidden min-w-0`}>
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            جدول کامل آمار و سود هر دستگاه (
            {periodMode === 'daily'
              ? selectedDate
              : formatJalaliMonthLabel(selectedMonth)}
            )
          </h3>
          <span className="text-xs text-slate-600 dark:text-slate-400">
            شماره دستگاه‌ها از <span className="font-digits">1</span> تا{' '}
            <span className="font-digits">4</span>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right">
            <thead className="bg-slate-100/90 dark:bg-black/35 text-slate-600 dark:text-slate-400 border-b border-slate-200/80 dark:border-white/10">
              <tr>
                <th className="py-3 px-4 font-medium">دستگاه</th>
                <th className="py-3 px-4 font-medium">تعداد بازی</th>
                <th className="py-3 px-4 font-medium">مجموع زمان</th>
                <th className="py-3 px-4 font-medium">نقدی</th>
                <th className="py-3 px-4 font-medium">پوز کارت</th>
                <th className="py-3 px-4 font-medium">کارت به کارت</th>
                <th className="py-3 px-4 font-medium">کل درآمد</th>
                <th className="py-3 px-4 font-medium">هزینه برق/استهلاک</th>
                <th className="py-3 px-4 font-medium">سود خالص</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/75 dark:divide-white/10">
              {perConsoleStats.rows.map((row) => (
                <tr
                  key={row.stationNumber}
                  className="hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.02]"
                >
                  <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                    دستگاه <span className="font-digits">{row.stationNumber}</span>
                  </td>
                  <td className="py-3 px-4 font-digits text-slate-700 dark:text-slate-200">
                    {row.sessions}
                  </td>
                  <td className="py-3 px-4 font-digits text-slate-600 dark:text-slate-300">
                    {formatDurationHMS(row.durationSeconds)}
                  </td>
                  <td className="py-3 px-4 font-digits text-emerald-700 dark:text-emerald-300">
                    {formatToman(row.cash)}
                  </td>
                  <td className="py-3 px-4 font-digits text-sky-700 dark:text-sky-300">
                    {formatToman(row.pos)}
                  </td>
                  <td className="py-3 px-4 font-digits text-violet-700 dark:text-violet-300">
                    {formatToman(row.cardToCard)}
                  </td>
                  <td className="py-3 px-4 font-digits font-semibold text-slate-900 dark:text-white">
                    {formatToman(row.revenue)}
                  </td>
                  <td className="py-3 px-4 font-digits text-slate-600 dark:text-slate-400">
                    {formatToman(row.overhead)}
                  </td>
                  <td
                    className={`py-3 px-4 font-digits font-bold ${
                      row.profit >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatToman(row.profit)} تومان
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Per-Bank-Card Card-to-Card Breakdown */}
      {bankCardBreakdown.rows.length > 0 ? (
        <div className={`${glassCard} p-4 sm:p-5 space-y-3 min-w-0`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/10 pb-2.5">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                جمع واریزی کارت به کارت به تفکیک هر شماره کارت
              </h3>
            </div>
            <span className="font-digits text-xs font-bold text-violet-700 dark:text-violet-300">
              جمع کل: {formatToman(bankCardBreakdown.total)} تومان
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {bankCardBreakdown.rows.map((row) => (
              <div
                key={row.id}
                className={`${glassInner} px-3.5 py-2.5 flex items-center justify-between gap-2`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {row.label}
                  </div>
                  <div className="text-[11px] font-digits text-slate-600 dark:text-slate-400">
                    {row.count} تراکنش
                  </div>
                </div>
                <div className="text-left shrink-0">
                  <div className="font-digits text-sm font-black text-violet-700 dark:text-violet-300">
                    {formatToman(row.total)}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    تومان
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Detailed Transaction History */}
      <div className={`${glassCard} overflow-hidden min-w-0`}>
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">ریز تراکنش‌های ثبت‌شده</h3>
          <span className="font-digits text-xs text-slate-600 dark:text-slate-400">
            {filteredTransactions.length} مورد
          </span>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-600 dark:text-slate-400">
            هنوز تراکنشی برای این بازه زمانی ثبت نشده است.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-100/90 dark:bg-black/35 text-slate-600 dark:text-slate-400 border-b border-slate-200/80 dark:border-white/10">
                <tr>
                  <th className="py-2.5 px-4 font-medium">تاریخ و ساعت</th>
                  <th className="py-2.5 px-4 font-medium">بخش</th>
                  <th className="py-2.5 px-4 font-medium">دسته / مدت</th>
                  <th className="py-2.5 px-4 font-medium">روش پرداخت</th>
                  <th className="py-2.5 px-4 font-medium">کد پیگیری / ۴ رقم کارت</th>
                  <th className="py-2.5 px-4 font-medium">مبلغ</th>
                  <th className="py-2.5 px-4 font-medium">توضیحات</th>
                  <th className="py-2.5 px-4 font-medium"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/75 dark:divide-white/10">
                {filteredTransactions.map((tx) => {
                  const normalizedMethod = normalizePaymentMethod(tx.paymentMethod);
                  const canEdit =
                    Boolean(onUpdateTransaction) &&
                    (normalizedMethod === 'pos' ||
                      normalizedMethod === 'card_to_card');
                  const isEditing = editingTxId === tx.id;
                  return (
                  <tr
                    key={tx.id}
                    className="hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.02]"
                  >
                    <td className="py-2.5 px-4 font-digits text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {tx.jalaliDate} · {tx.jalaliTime}
                    </td>
                    <td className="py-2.5 px-4 text-slate-900 dark:text-white whitespace-nowrap">
                      {tx.type === 'debt_payment' ? (
                        'تسویه بدهی'
                      ) : tx.type === 'buffet' ? (
                        tx.stationNumber > 0
                          ? `بوفه (دستگاه ${tx.stationNumber})`
                          : 'بوفه و کافه'
                      ) : tx.type === 'coffee' ? (
                        tx.stationNumber > 0
                          ? `بار قهوه (دستگاه ${tx.stationNumber})`
                          : 'بار قهوه'
                      ) : (
                        <>
                          دستگاه <span className="font-digits">{tx.stationNumber}</span>
                        </>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-digits text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {tx.type === 'debt_payment' ||
                      tx.type === 'buffet' ||
                      tx.type === 'coffee'
                        ? '-'
                        : `${tx.controllers} دسته · ${formatDurationHMS(tx.durationSeconds)}`}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={
                          normalizedMethod === 'pos'
                            ? 'text-sky-700 dark:text-sky-300 font-medium'
                            : normalizedMethod === 'card_to_card'
                              ? 'text-violet-700 dark:text-violet-300 font-medium'
                              : 'text-emerald-700 dark:text-emerald-300 font-medium'
                        }
                      >
                        {getPaymentMethodLabel(normalizedMethod)}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-digits text-slate-600 dark:text-slate-400">
                      {isEditing ? (
                        <div className="space-y-1 min-w-[140px]">
                          {normalizedMethod === 'card_to_card' &&
                          bankCards.length > 0 ? (
                            <select
                              value={editCardId}
                              onChange={(e) => setEditCardId(e.target.value)}
                              className="w-full bg-white dark:bg-black/55 border border-slate-300 dark:border-white/20 rounded-lg px-2 py-1 text-[11px] text-slate-900 dark:text-white"
                            >
                              <option value="">بدون انتخاب کارت</option>
                              {bankCards.map((c) => (
                                <option
                                  key={c.id}
                                  value={c.id}
                                  className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white"
                                >
                                  {c.label ? `${c.label} — ` : ''}
                                  {formatCardNumber(c.cardNumber)}
                                </option>
                              ))}
                            </select>
                          ) : null}
                          <input
                            type="text"
                            maxLength={SCHEMA_LIMITS.POS_REF_MAX}
                            value={editPosRef}
                            onChange={(e) =>
                              setEditPosRef(toEnglishDigits(e.target.value))
                            }
                            placeholder="کد پیگیری / ۴ رقم"
                            className="w-full bg-white dark:bg-black/55 border border-slate-300 dark:border-white/20 rounded-lg px-2 py-1 text-[11px] font-digits text-slate-900 dark:text-white"
                          />
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <div>{tx.posRef || '-'}</div>
                          {tx.cardLabel ? (
                            <div className="text-[10px] text-violet-700 dark:text-violet-300">
                              {tx.cardLabel}
                            </div>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-digits font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="text"
                          inputMode="numeric"
                          value={editAmount}
                          onChange={(e) =>
                            setEditAmount(
                              toEnglishDigits(e.target.value).replace(/[^\d]/g, ''),
                            )
                          }
                          className="w-28 bg-white dark:bg-black/55 border border-emerald-500/60 rounded-lg px-2 py-1 text-xs font-digits font-bold text-emerald-700 dark:text-emerald-300"
                        />
                      ) : (
                        `${formatToman(tx.amount)} تومان`
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 max-w-[180px]">
                      {isEditing ? (
                        <input
                          type="text"
                          maxLength={SCHEMA_LIMITS.TX_NOTE_MAX}
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder="توضیحات..."
                          className="w-full min-w-[130px] bg-white dark:bg-black/55 border border-slate-300 dark:border-white/20 rounded-lg px-2 py-1 text-[11px] text-slate-900 dark:text-white"
                        />
                      ) : (
                        <span className="block truncate">{tx.note || '-'}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-left whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={editSaving}
                            onClick={async () => {
                              if (!onUpdateTransaction) return;
                              const nextAmt = Math.min(
                                SCHEMA_LIMITS.MAX_AMOUNT,
                                Math.max(
                                  0,
                                  Number(
                                    toEnglishDigits(editAmount).replace(/[^\d]/g, ''),
                                  ) || 0,
                                ),
                              );
                              const chosenCard =
                                normalizedMethod === 'card_to_card'
                                  ? bankCards.find((c) => c.id === editCardId) || null
                                  : null;
                              setEditSaving(true);
                              try {
                                await onUpdateTransaction(tx.id, {
                                  amount: nextAmt,
                                  posRef: toEnglishDigits(editPosRef)
                                    .trim()
                                    .slice(0, SCHEMA_LIMITS.POS_REF_MAX),
                                  cardId: chosenCard?.id || '',
                                  cardLabel: chosenCard
                                    ? getCardShortLabel(chosenCard)
                                    : '',
                                  note: editNote
                                    .trim()
                                    .slice(0, SCHEMA_LIMITS.TX_NOTE_MAX),
                                });
                                setEditingTxId(null);
                              } finally {
                                setEditSaving(false);
                              }
                            }}
                            title="ذخیره ویرایش"
                            className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTxId(null)}
                            title="انصراف"
                            className="p-1.5 rounded-lg bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTxId(tx.id);
                                setEditAmount(String(tx.amount));
                                setEditPosRef(tx.posRef || '');
                                setEditCardId(tx.cardId || '');
                                setEditNote(tx.note || '');
                              }}
                              title="ویرایش مبلغ و اطلاعات پوز/کارت"
                              className="p-1 rounded text-slate-500 hover:text-sky-600 dark:hover:text-sky-300 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => onDeleteTransaction(tx.id)}
                            title="حذف تراکنش"
                            className="p-1 rounded text-slate-500 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
