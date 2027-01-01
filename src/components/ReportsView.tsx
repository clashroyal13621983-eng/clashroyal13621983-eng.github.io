import React, { useEffect, useMemo, useState } from 'react';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import {
  ArrowLeftRight,
  Banknote,
  CreditCard,
  FileSpreadsheet,
  History,
  Printer,
} from 'lucide-react';
import type {
  CurrencyUnit,
  Customer,
  LedgerRevision,
  LedgerTransaction,
} from '../types';
import type { ThemeMode } from '../hooks/useTheme';
import {
  exportReportExcel,
  fetchAllCustomerAuditData,
} from '../services/exportService';
import {
  formatMoney,
  formatPersianDate,
  getTodayISO,
  isOverdueCustomer,
} from '../utils/format';
import { MonthlyTrendChart } from './MonthlyTrendChart';

type ReportPeriod = 'all' | '30d' | '90d' | '180d' | '365d' | 'custom';

interface Props {
  uid: string;
  shopName: string;
  currency: CurrencyUnit;
  customers: Customer[];
  transactions: LedgerTransaction[];
  transactionsLoading: boolean;
  theme: ThemeMode;
  onSelectCustomer: (customerId: string) => void;
}

const PERIOD_LABELS: { key: ReportPeriod; label: string }[] = [
  { key: 'all', label: 'همه' },
  { key: '30d', label: '۳۰ روز اخیر' },
  { key: '90d', label: '۳ ماه' },
  { key: '180d', label: '۶ ماه' },
  { key: '365d', label: '۱ سال' },
  { key: 'custom', label: 'دلخواه' },
];

function subtractDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const ReportsView: React.FC<Props> = ({
  uid,
  shopName,
  currency,
  customers,
  transactions,
  transactionsLoading,
  theme,
  onSelectCustomer,
}) => {
  const [period, setPeriod] = useState<ReportPeriod>('all');
  const [fromDate, setFromDate] = useState(subtractDaysISO(30));
  const [toDate, setToDate] = useState(getTodayISO());
  const [revisions, setRevisions] = useState<LedgerRevision[]>([]);
  const [revisionsLoading, setRevisionsLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setRevisionsLoading(true);
    fetchAllCustomerAuditData(uid, customers)
      .then((list) => {
        if (!cancelled) {
          setRevisions(
            list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
          );
        }
      })
      .catch((err) => {
        console.error('Failed to load audit revisions:', err);
      })
      .finally(() => {
        if (!cancelled) setRevisionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, customers]);

  const { filteredTxs, periodLabel } = useMemo(() => {
    if (period === 'all') return { filteredTxs: transactions, periodLabel: 'تمام دوره‌ها' };
    const start =
      period === 'custom'
        ? fromDate
        : period === '30d'
          ? subtractDaysISO(30)
          : period === '90d'
            ? subtractDaysISO(90)
            : period === '180d'
              ? subtractDaysISO(180)
              : subtractDaysISO(365);
    const end = period === 'custom' ? toDate : getTodayISO();
    const list = transactions.filter((t) => t.date >= start && t.date <= end);
    const label =
      period === 'custom'
        ? `از ${formatPersianDate(start)} تا ${formatPersianDate(end)}`
        : PERIOD_LABELS.find((p) => p.key === period)?.label || 'بازه انتخابی';
    return { filteredTxs: list, periodLabel: label };
  }, [transactions, period, fromDate, toDate]);

  const summary = useMemo(() => {
    let debt = 0;
    let paid = 0;
    let cash = 0;
    let card = 0;
    let pos = 0;
    let activeCount = 0;
    let reversedCount = 0;

    for (const tx of filteredTxs) {
      if (tx.status === 'reversed') {
        reversedCount += 1;
        continue;
      }
      if (tx.entryKind === 'reversal') continue;
      activeCount += 1;
      if (tx.type === 'debt') {
        debt += tx.amount;
      } else {
        paid += tx.amount;
        if (tx.entryKind !== 'opening') {
          if (tx.paymentMethod === 'card_to_card') card += tx.amount;
          else if (tx.paymentMethod === 'pos') pos += tx.amount;
          else if (tx.paymentMethod === 'cash' || !tx.paymentMethod) cash += tx.amount;
        }
      }
    }

    const totalReceivable = customers.reduce((sum, c) => (c.balance > 0 ? sum + c.balance : sum), 0);
    const totalCreditToCustomers = customers.reduce(
      (sum, c) => (c.balance < 0 ? sum + Math.abs(c.balance) : sum),
      0
    );
    const overdueList = customers
      .filter((c) => isOverdueCustomer(c))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    return {
      debt,
      paid,
      net: debt - paid,
      cash,
      card,
      pos,
      activeCount,
      reversedCount,
      totalReceivable,
      totalCreditToCustomers,
      overdueList,
    };
  }, [filteredTxs, customers]);

  const pieData = useMemo(
    () =>
      [
        { name: 'نقدی', value: summary.cash, color: '#10b981' },
        { name: 'کارت به کارت', value: summary.card, color: '#0ea5e9' },
        { name: 'پوز کارت', value: summary.pos, color: '#14b8a6' },
      ].filter((d) => d.value > 0),
    [summary]
  );

  const custNameById = useMemo(
    () => new Map(customers.map((c) => [c.id, c.name])),
    [customers]
  );

  const handleExportExcel = () => {
    exportReportExcel({
      shopName,
      currency,
      periodLabel,
      customers,
      transactions: filteredTxs,
      revisions,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header + Export Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            گزارش‌های مالی و ممیزی
          </h1>
          <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
            تحلیل نسیه‌ها، تفکیک روش پرداخت، سوابق اصلاحات و خروجی Excel / PDF
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl glass-btn px-3.5 py-2 text-sm font-medium whitespace-nowrap min-h-[42px]"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>خروجی PDF / چاپ</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl glass-btn-primary px-4 py-2 text-sm font-medium whitespace-nowrap min-h-[42px]"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>خروجی Excel</span>
          </button>
        </div>
      </div>

      {/* Period Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center gap-3 no-print">
        <div className="inline-flex items-center gap-1 p-1 rounded-2xl glass-panel overflow-x-auto max-w-full">
          {PERIOD_LABELS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setPeriod(item.key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 min-h-[36px] glass-nav-item ${
                period === item.key ? 'glass-nav-item-active' : ''
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {period === 'custom' && (
          <div className="flex items-center gap-2 flex-wrap">
            <div className="space-y-0.5">
              <input
                type="date"
                dir="ltr"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="min-h-[40px] rounded-xl glass-input px-3 py-1.5 text-xs"
              />
              {fromDate && (
                <p className="text-[10px] text-slate-600 dark:text-slate-300 tabular-nums px-1">
                  {formatPersianDate(fromDate)}
                </p>
              )}
            </div>
            <span className="text-xs text-slate-700 dark:text-slate-300">تا</span>
            <div className="space-y-0.5">
              <input
                type="date"
                dir="ltr"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="min-h-[40px] rounded-xl glass-input px-3 py-1.5 text-xs"
              />
              {toDate && (
                <p className="text-[10px] text-slate-600 dark:text-slate-300 tabular-nums px-1">
                  {formatPersianDate(toDate)}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Summary KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-3xl glass-kpi p-5">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            نسیه معتبر دوره
          </p>
          <p className="mt-2 text-xl sm:text-2xl font-bold text-rose-700 dark:text-rose-300 tabular-nums">
            {formatMoney(summary.debt)}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{currency}</p>
        </div>

        <div className="rounded-3xl glass-kpi p-5">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            دریافتی معتبر دوره
          </p>
          <p className="mt-2 text-xl sm:text-2xl font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
            {formatMoney(summary.paid)}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{currency}</p>
        </div>

        <div className="rounded-3xl glass-kpi p-5">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            کل طلب فعلی از مشتریان
          </p>
          <p className="mt-2 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatMoney(summary.totalReceivable)}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            بستانکاری مشتریان: {formatMoney(summary.totalCreditToCustomers)} {currency}
          </p>
        </div>

        <div className="rounded-3xl glass-kpi p-5">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            اسناد معتبر / اصلاح‌شده
          </p>
          <p className="mt-2 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {new Intl.NumberFormat('fa-IR').format(summary.activeCount)}{' '}
            <span className="text-sm font-medium text-amber-700 dark:text-amber-300">
              / {new Intl.NumberFormat('fa-IR').format(summary.reversedCount)}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{periodLabel}</p>
        </div>
      </section>

      {/* Payment Method Breakdown + Donut Chart */}
      <section className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 rounded-3xl glass-panel p-5 sm:p-6 flex flex-col justify-between gap-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white pb-3 border-b border-slate-900/10 dark:border-white/10">
            تفکیک روش‌های تسویه حساب
          </h2>

          {pieData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-10 text-sm text-slate-600 dark:text-slate-300">
              در این بازه پرداختی ثبت نشده است.
            </div>
          ) : (
            <div dir="ltr" className="h-[210px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={84}
                    paddingAngle={4}
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} stroke="rgba(255,255,255,0.4)" />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => formatMoney(Number(val) || 0, currency)}
                    contentStyle={{
                      borderRadius: '14px',
                      border: '1px solid rgba(255,255,255,0.35)',
                      backgroundColor:
                        theme === 'dark' ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.88)',
                      backdropFilter: 'blur(16px)',
                      color: theme === 'dark' ? '#f8fafc' : '#0f172a',
                      direction: 'rtl',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-2xl bg-white/35 dark:bg-white/8 border border-white/55 dark:border-white/14 p-3 min-w-0">
              <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300">
                <Banknote className="w-3.5 h-3.5 shrink-0" />
                <span>نقدی</span>
              </div>
              <p className="mt-1 font-bold text-slate-900 dark:text-white tabular-nums truncate">
                {formatMoney(summary.cash)}
              </p>
            </div>
            <div className="rounded-2xl bg-white/35 dark:bg-white/8 border border-white/55 dark:border-white/14 p-3 min-w-0">
              <div className="flex items-center gap-1.5 text-sky-800 dark:text-sky-300">
                <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                <span>کارت‌ به‌ کارت</span>
              </div>
              <p className="mt-1 font-bold text-slate-900 dark:text-white tabular-nums truncate">
                {formatMoney(summary.card)}
              </p>
            </div>
            <div className="rounded-2xl bg-white/35 dark:bg-white/8 border border-white/55 dark:border-white/14 p-3 min-w-0">
              <div className="flex items-center gap-1.5 text-teal-800 dark:text-teal-300">
                <CreditCard className="w-3.5 h-3.5 shrink-0" />
                <span>پوز کارت</span>
              </div>
              <p className="mt-1 font-bold text-slate-900 dark:text-white tabular-nums truncate">
                {formatMoney(summary.pos)}
              </p>
            </div>
          </div>
        </div>

        {/* Overdue Debtors Aging Table */}
        <div className="lg:col-span-7 rounded-3xl glass-panel p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-900/10 dark:border-white/10">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              بدهکاران سررسید گذشته ({new Intl.NumberFormat('fa-IR').format(summary.overdueList.length)})
            </h2>
          </div>

          {summary.overdueList.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-10 text-sm text-slate-600 dark:text-slate-300">
              در حال حاضر بدهکار سررسید گذشته‌ای وجود ندارد.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-900/10 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <th className="py-2.5 px-3">نام مشتری</th>
                    <th className="py-2.5 px-3">تاریخ سررسید</th>
                    <th className="py-2.5 px-3 text-left">مانده بدهی ({currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/8 dark:divide-white/8">
                  {summary.overdueList.slice(0, 8).map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => onSelectCustomer(c.id)}
                      className="hover:bg-white/35 dark:hover:bg-white/8 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-3 font-medium text-slate-900 dark:text-white">
                        {c.name}
                      </td>
                      <td className="py-3 px-3 text-xs text-amber-700 dark:text-amber-300 tabular-nums whitespace-nowrap">
                        {formatPersianDate(c.dueDate)}
                      </td>
                      <td className="py-3 px-3 text-left font-bold text-rose-700 dark:text-rose-300 tabular-nums whitespace-nowrap">
                        {formatMoney(c.balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Reuse Monthly Trend Chart */}
      <MonthlyTrendChart
        transactions={transactions}
        loading={transactionsLoading}
        currency={currency}
        theme={theme}
      />

      {/* Revisions Audit Trail */}
      <section className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-900/10 dark:border-white/10">
          <History className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            سوابق اصلاحات و معکوس‌سازی‌ها ({new Intl.NumberFormat('fa-IR').format(revisions.length)})
          </h2>
        </div>

        {revisionsLoading ? (
          <div className="h-24 rounded-2xl bg-white/25 dark:bg-white/6 animate-pulse" />
        ) : revisions.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-600 dark:text-slate-300">
            هنوز هیچ سند اصلاحی یا معکوس‌سازی ثبت نشده است.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-900/10 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <th className="py-2.5 px-3">مشتری</th>
                  <th className="py-2.5 px-3">عملیات</th>
                  <th className="py-2.5 px-3">مبلغ قبلی / جدید</th>
                  <th className="py-2.5 px-3">دلیل ثبت‌شده</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/8 dark:divide-white/8">
                {revisions.slice(0, 20).map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => onSelectCustomer(r.customerId)}
                    className="hover:bg-white/35 dark:hover:bg-white/8 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      {custNameById.get(r.customerId) || 'مشتری'}
                    </td>
                    <td className="py-3 px-3 text-xs whitespace-nowrap">
                      <span
                        className={
                          r.action === 'reversal'
                            ? 'text-rose-700 dark:text-rose-300 font-semibold'
                            : 'text-amber-800 dark:text-amber-300 font-semibold'
                        }
                      >
                        {r.action === 'reversal' ? 'معکوس‌سازی' : 'اصلاحیه'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-xs tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200">
                      {formatMoney(r.previousAmount)} → {formatMoney(r.newAmount)} {currency}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300">
                      {r.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
