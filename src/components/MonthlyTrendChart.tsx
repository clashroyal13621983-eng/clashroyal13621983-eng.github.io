import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, TrendingUp } from 'lucide-react';
import type { CurrencyUnit, LedgerTransaction } from '../types';
import type { ThemeMode } from '../hooks/useTheme';
import {
  buildRecentJalaliMonths,
  formatCompactMoney,
  formatMoney,
  getJalaliMonthKey,
} from '../utils/format';

type RangeMonths = 6 | 12;
type ChartMode = 'bar' | 'area';

interface MonthlyDatum {
  key: string;
  label: string;
  fullLabel: string;
  debt: number;
  payment: number;
}

interface Props {
  transactions: LedgerTransaction[];
  loading: boolean;
  currency: CurrencyUnit;
  theme: ThemeMode;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    dataKey?: string;
    value?: number;
    payload?: MonthlyDatum;
  }>;
  currency: CurrencyUnit;
}

const GlassTooltip: React.FC<CustomTooltipProps> = ({ active, payload, currency }) => {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;
  const net = datum.debt - datum.payment;

  return (
    <div
      dir="rtl"
      className="rounded-2xl glass-sheet px-4 py-3 text-xs space-y-2 min-w-[188px] shadow-xl"
    >
      <p className="font-bold text-slate-900 dark:text-white border-b border-slate-900/10 dark:border-white/12 pb-1.5">
        {datum.fullLabel}
      </p>
      <div className="space-y-1.5 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
            نسیه (بدهی)
          </span>
          <span className="font-bold text-rose-700 dark:text-rose-300">
            {formatMoney(datum.debt, currency)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            پرداختی (تسویه)
          </span>
          <span className="font-bold text-emerald-800 dark:text-emerald-300">
            {formatMoney(datum.payment, currency)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 pt-1.5 border-t border-slate-900/10 dark:border-white/10">
          <span className="text-slate-600 dark:text-slate-300">تغییر خالص</span>
          <span
            className={`font-bold ${
              net > 0
                ? 'text-rose-700 dark:text-rose-300'
                : net < 0
                  ? 'text-emerald-800 dark:text-emerald-300'
                  : 'text-slate-700 dark:text-slate-200'
            }`}
          >
            {net > 0 ? '+ ' : net < 0 ? '− ' : ''}
            {formatMoney(Math.abs(net))}
          </span>
        </div>
      </div>
    </div>
  );
};

export const MonthlyTrendChart: React.FC<Props> = ({
  transactions,
  loading,
  currency,
  theme,
}) => {
  const [range, setRange] = useState<RangeMonths>(6);
  const [mode, setMode] = useState<ChartMode>('bar');

  const isDark = theme === 'dark';

  const { data, periodDebt, periodPayment, hasData } = useMemo(() => {
    const months = buildRecentJalaliMonths(range);
    const map = new Map<string, MonthlyDatum>();
    for (const m of months) {
      map.set(m.key, {
        key: m.key,
        label: m.shortLabel,
        fullLabel: m.fullLabel,
        debt: 0,
        payment: 0,
      });
    }

    let debtSum = 0;
    let paidSum = 0;
    for (const tx of transactions) {
      const mKey = getJalaliMonthKey(tx.date);
      if (!mKey) continue;
      const bucket = map.get(mKey);
      if (!bucket) continue;
      if (tx.type === 'debt') {
        bucket.debt += tx.amount;
        debtSum += tx.amount;
      } else {
        bucket.payment += tx.amount;
        paidSum += tx.amount;
      }
    }

    return {
      data: months.map((m) => map.get(m.key)!),
      periodDebt: debtSum,
      periodPayment: paidSum,
      hasData: debtSum > 0 || paidSum > 0,
    };
  }, [transactions, range]);

  const axisColor = isDark ? 'rgba(226, 232, 240, 0.72)' : 'rgba(15, 23, 42, 0.72)';
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(15, 23, 42, 0.09)';

  return (
    <section className="rounded-3xl glass-panel p-5 sm:p-6 space-y-5 min-w-0">
      {/* Header + Glass Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-900/10 dark:border-white/10">
        <div className="space-y-1 min-w-0">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            روند مالی ماهانه
          </h2>
          <p className="text-xs text-slate-700 dark:text-slate-300">
            مقایسه نسیه‌های ثبت‌شده و پرداختی‌های دریافتی ({range === 6 ? '۶ ماه اخیر' : '۱۲ ماه اخیر'})
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {/* Range toggle */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-900/8 dark:bg-white/8 border border-white/45 dark:border-white/12 backdrop-blur-md">
            {([6, 12] as RangeMonths[]).map((val) => {
              const active = range === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => setRange(val)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap min-h-[32px] glass-nav-item ${
                    active ? 'glass-nav-item-active' : ''
                  }`}
                >
                  {val === 6 ? '۶ ماه' : '۱۲ ماه'}
                </button>
              );
            })}
          </div>

          {/* Chart mode toggle */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-900/8 dark:bg-white/8 border border-white/45 dark:border-white/12 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setMode('bar')}
              aria-label="نمودار میله‌ای"
              title="نمودار میله‌ای"
              className={`p-1.5 rounded-lg min-h-[32px] min-w-[32px] flex items-center justify-center glass-nav-item ${
                mode === 'bar' ? 'glass-nav-item-active' : ''
              }`}
            >
              <BarChart3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMode('area')}
              aria-label="نمودار روندی"
              title="نمودار روندی"
              className={`p-1.5 rounded-lg min-h-[32px] min-w-[32px] flex items-center justify-center glass-nav-item ${
                mode === 'area' ? 'glass-nav-item-active' : ''
              }`}
            >
              <TrendingUp className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Period Summary & Legend Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.55)] shrink-0" />
            <span className="text-slate-700 dark:text-slate-300">نسیه دوره:</span>
            <span className="font-bold text-rose-700 dark:text-rose-300 tabular-nums">
              {formatMoney(periodDebt, currency)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.55)] shrink-0" />
            <span className="text-slate-700 dark:text-slate-300">پرداختی دوره:</span>
            <span className="font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
              {formatMoney(periodPayment, currency)}
            </span>
          </div>
        </div>
        <span className="text-slate-600 dark:text-slate-300 tabular-nums">
          واحد محور: {currency}
        </span>
      </div>

      {/* Chart Canvas */}
      {loading ? (
        <div className="h-[260px] sm:h-[290px] rounded-2xl bg-white/25 dark:bg-white/6 animate-pulse" />
      ) : !hasData ? (
        <div className="h-[220px] rounded-2xl bg-white/20 dark:bg-white/4 border border-white/45 dark:border-white/10 flex flex-col items-center justify-center text-center px-6">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            در {range === 6 ? '۶ ماه اخیر' : '۱۲ ماه اخیر'} تراکنشی ثبت نشده است
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            با ثبت اولین نسیه یا تسویه، نمودار ماهانه به‌صورت خودکار و زنده نمایش داده می‌شود.
          </p>
        </div>
      ) : (
        <div dir="ltr" className="w-full h-[260px] sm:h-[290px] min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            {mode === 'bar' ? (
              <BarChart
                data={data}
                margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
                barGap={6}
              >
                <defs>
                  <linearGradient id="debtBarGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f43f5e" stopOpacity={0.95} />
                    <stop offset="100%" stopColor="#be123c" stopOpacity={0.78} />
                  </linearGradient>
                  <linearGradient id="paidBarGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.95} />
                    <stop offset="100%" stopColor="#0d9488" stopOpacity={0.78} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 4" vertical={false} stroke={gridColor} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: axisColor, fontSize: 12, fontFamily: 'Vazirmatn, sans-serif' }}
                  dy={6}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={54}
                  tickFormatter={(v: number) => formatCompactMoney(v)}
                  tick={{ fill: axisColor, fontSize: 11, fontFamily: 'Vazirmatn, sans-serif' }}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.38)', radius: 12 }}
                  content={<GlassTooltip currency={currency} />}
                />
                <Bar
                  dataKey="debt"
                  name="نسیه"
                  fill="url(#debtBarGrad)"
                  radius={[8, 8, 2, 2]}
                  maxBarSize={26}
                />
                <Bar
                  dataKey="payment"
                  name="پرداختی"
                  fill="url(#paidBarGrad)"
                  radius={[8, 8, 2, 2]}
                  maxBarSize={26}
                />
              </BarChart>
            ) : (
              <AreaChart
                data={data}
                margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="debtAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f43f5e" stopOpacity={isDark ? 0.42 : 0.34} />
                    <stop offset="100%" stopColor="#f43f5e" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="paidAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={isDark ? 0.42 : 0.34} />
                    <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 4" vertical={false} stroke={gridColor} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: axisColor, fontSize: 12, fontFamily: 'Vazirmatn, sans-serif' }}
                  dy={6}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={54}
                  tickFormatter={(v: number) => formatCompactMoney(v)}
                  tick={{ fill: axisColor, fontSize: 11, fontFamily: 'Vazirmatn, sans-serif' }}
                />
                <Tooltip
                  cursor={{ stroke: isDark ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.22)', strokeDasharray: '4 4' }}
                  content={<GlassTooltip currency={currency} />}
                />
                <Area
                  type="monotone"
                  dataKey="debt"
                  name="نسیه"
                  stroke="#f43f5e"
                  strokeWidth={2.5}
                  fill="url(#debtAreaGrad)"
                  activeDot={{ r: 5, fill: '#f43f5e', stroke: '#fff', strokeWidth: 2 }}
                />
                <Area
                  type="monotone"
                  dataKey="payment"
                  name="پرداختی"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#paidAreaGrad)"
                  activeDot={{ r: 5, fill: '#10b981', stroke: '#fff', strokeWidth: 2 }}
                />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
};
