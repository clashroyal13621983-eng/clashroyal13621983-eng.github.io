import React, { useMemo } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  Plus,
  UserPlus,
} from 'lucide-react';
import type { CurrencyUnit, Customer, LedgerTransaction } from '../types';
import type { ThemeMode } from '../hooks/useTheme';
import {
  formatMoney,
  formatPersianDate,
  getPaymentMethodLabel,
  getTodayISO,
  isDueTodayCustomer,
  isOverdueCustomer,
} from '../utils/format';
import { MonthlyTrendChart } from './MonthlyTrendChart';

interface Props {
  customers: Customer[];
  currency: CurrencyUnit;
  loading: boolean;
  monthlyTransactions: LedgerTransaction[];
  monthlyLoading: boolean;
  theme: ThemeMode;
  onSelectCustomer: (customerId: string) => void;
  onAddCustomer: () => void;
  onQuickTransaction: () => void;
  onViewAllCustomers: (filter?: 'all' | 'debtors' | 'overdue') => void;
}

export const DashboardView: React.FC<Props> = ({
  customers,
  currency,
  loading,
  monthlyTransactions,
  monthlyLoading,
  theme,
  onSelectCustomer,
  onAddCustomer,
  onQuickTransaction,
  onViewAllCustomers,
}) => {
  const todayISO = getTodayISO();

  const stats = useMemo(() => {
    let totalReceivable = 0;
    let totalPaid = 0;
    let activeDebtors = 0;
    let overdueCount = 0;

    for (const c of customers) {
      if (c.balance > 0) {
        totalReceivable += c.balance;
        activeDebtors += 1;
        if (isOverdueCustomer(c, todayISO)) overdueCount += 1;
      }
      totalPaid += c.totalPaid;
    }

    return { totalReceivable, totalPaid, activeDebtors, overdueCount };
  }, [customers, todayISO]);

  const topDebtors = useMemo(() => {
    return customers
      .filter((c) => c.balance > 0)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 5);
  }, [customers]);

  const maxDebt = topDebtors[0]?.balance || 1;

  const urgentReminders = useMemo(() => {
    return customers
      .filter((c) => isOverdueCustomer(c, todayISO) || isDueTodayCustomer(c, todayISO))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 4);
  }, [customers, todayISO]);

  const recentActivity = useMemo(() => {
    return customers
      .filter((c) => c.lastTransactionType !== 'none' && c.lastTransactionDate)
      .sort((a, b) => {
        if (a.lastTransactionDate !== b.lastTransactionDate) {
          return b.lastTransactionDate.localeCompare(a.lastTransactionDate);
        }
        const ta = a.updatedAt?.toMillis?.() ?? 0;
        const tb = b.updatedAt?.toMillis?.() ?? 0;
        return tb - ta;
      })
      .slice(0, 6);
  }, [customers]);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-3xl glass-panel" />
          ))}
        </div>
        <div className="h-64 rounded-3xl glass-panel" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header row with primary actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            خلاصه حساب‌ها
          </h1>
          <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
            وضعیت طلب‌ها، پرداخت‌ها و یادآوری سررسیدهای مغازه
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onAddCustomer}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl glass-btn px-3.5 py-2 text-sm font-medium whitespace-nowrap min-h-[42px]"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span>مشتری جدید</span>
          </button>
          <button
            type="button"
            onClick={onQuickTransaction}
            disabled={customers.length === 0}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl glass-btn-primary disabled:opacity-50 px-4 py-2 text-sm font-medium whitespace-nowrap min-h-[42px]"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>ثبت تراکنش</span>
          </button>
        </div>
      </div>

      {/* 3 Elevated Frosted Glass KPI Cards with 3D depth */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-3xl glass-kpi p-5 sm:p-6 hover:-translate-y-1">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">کل طلب از مشتریان</p>
          <p className="mt-2.5 text-2xl sm:text-[1.85rem] font-bold text-red-700 dark:text-red-300 tabular-nums tracking-tight">
            {formatMoney(stats.totalReceivable)}{' '}
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {currency}
            </span>
          </p>
          <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300 tabular-nums">
            از {new Intl.NumberFormat('fa-IR').format(stats.activeDebtors)} بدهکار فعال
          </p>
        </div>

        <div className="rounded-3xl glass-kpi p-5 sm:p-6 hover:-translate-y-1">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">مجموع دریافتی‌ها</p>
          <p className="mt-2.5 text-2xl sm:text-[1.85rem] font-bold text-emerald-800 dark:text-emerald-300 tabular-nums tracking-tight">
            {formatMoney(stats.totalPaid)}{' '}
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {currency}
            </span>
          </p>
          <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300 tabular-nums">
            مجموع {new Intl.NumberFormat('fa-IR').format(customers.length)} پرونده مشتری
          </p>
        </div>

        <button
          type="button"
          onClick={() => onViewAllCustomers(stats.overdueCount > 0 ? 'overdue' : 'debtors')}
          className="rounded-3xl glass-kpi p-5 sm:p-6 text-right hover:-translate-y-1 active:scale-[0.985]"
        >
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            سررسیدهای نیازمند پیگیری
          </p>
          <p
            className={`mt-2.5 text-2xl sm:text-[1.85rem] font-bold tabular-nums tracking-tight ${
              stats.overdueCount > 0
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {new Intl.NumberFormat('fa-IR').format(stats.overdueCount)}{' '}
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">نفر</span>
          </p>
          <p className="mt-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1">
            <span>مشاهده لیست</span>
            <ChevronLeft className="w-3.5 h-3.5" />
          </p>
        </button>
      </section>

      {customers.length === 0 ? (
        <section className="rounded-3xl glass-panel px-6 py-14 text-center">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            دفتر شما هنوز خالی است
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
            اولین مشتری خود را ثبت کنید تا بتوانید خریدهای نسیه، تسویه‌های نقدی/کارت به کارت/پوز و یادآوری سررسید را روی گوشی و سیستم پیگیری کنید.
          </p>
          <button
            type="button"
            onClick={onAddCustomer}
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl glass-btn-primary px-5 py-2.5 text-sm font-medium min-h-[44px]"
          >
            <UserPlus className="w-4 h-4" />
            <span>ثبت اولین مشتری</span>
          </button>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Monthly Debt vs Payment Trend Chart (Recharts) */}
          <MonthlyTrendChart
            transactions={monthlyTransactions}
            loading={monthlyLoading}
            currency={currency}
            theme={theme}
          />

          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Top Debtors Chart / Bars */}
            <section className="lg:col-span-7 rounded-3xl glass-panel p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-900/8 dark:border-white/8">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                بیشترین بدهی‌ها
              </h2>
              <button
                type="button"
                onClick={() => onViewAllCustomers('debtors')}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
              >
                همه بدهکاران
              </button>
            </div>

            {topDebtors.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                در حال حاضر هیچ مشتری بدهکاری ندارید.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {topDebtors.map((c) => {
                  const pct = Math.max(4, Math.round((c.balance / maxDebt) * 100));
                  const overdue = isOverdueCustomer(c, todayISO);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectCustomer(c.id)}
                      className="w-full text-right group block"
                    >
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 truncate transition-colors">
                            {c.name}
                          </span>
                          {overdue && (
                            <span className="text-xs text-amber-600 dark:text-amber-400 shrink-0">
                              سررسید گذشته
                            </span>
                          )}
                        </div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                          {formatMoney(c.balance, currency)}
                        </span>
                      </div>
                      <div className="mt-2 h-2.5 w-full rounded-full bg-slate-900/12 dark:bg-white/12 p-0.5 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            overdue
                              ? 'bg-gradient-to-l from-amber-500 to-orange-500 shadow-xs'
                              : 'bg-gradient-to-l from-red-500 to-rose-500 shadow-xs'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Urgent Reminders inline below if any */}
            {urgentReminders.length > 0 && (
              <div className="mt-6 pt-5 border-t border-slate-900/8 dark:border-white/8">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-400 mb-3">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>موعدهای گذشته و امروز</span>
                </div>
                <div className="divide-y divide-slate-900/6 dark:divide-white/6">
                  {urgentReminders.map((c) => {
                    const isToday = isDueTodayCustomer(c, todayISO);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onSelectCustomer(c.id)}
                        className="w-full py-3 flex items-center justify-between gap-3 text-right hover:bg-white/35 dark:hover:bg-white/10 rounded-2xl px-2.5 -mx-2.5 transition-colors min-h-[48px]"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {c.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {isToday ? 'موعد امروز' : 'سررسید گذشته'} · {formatPersianDate(c.dueDate)}
                          </p>
                        </div>
                        <span className="text-sm font-semibold text-amber-700 dark:text-amber-400 tabular-nums shrink-0">
                          {formatMoney(c.balance, currency)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Recent Activity Feed */}
          <section className="lg:col-span-5 rounded-3xl glass-panel p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-900/8 dark:border-white/8">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                آخرین فعالیت‌ها
              </h2>
              <button
                type="button"
                onClick={() => onViewAllCustomers('all')}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
              >
                همه مشتریان
              </button>
            </div>

            {recentActivity.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                هنوز تراکنشی ثبت نشده است.
              </p>
            ) : (
              <div className="divide-y divide-slate-900/6 dark:divide-white/6">
                {recentActivity.map((c) => {
                  const isPayment = c.lastTransactionType === 'payment';
                  const methodLabel = isPayment ? getPaymentMethodLabel(c.lastTransactionMethod) : null;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectCustomer(c.id)}
                      className="w-full py-3.5 flex items-center justify-between gap-3 text-right hover:bg-white/35 dark:hover:bg-white/10 rounded-2xl px-2.5 -mx-2.5 transition-colors min-h-[56px]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 backdrop-blur-md border ${
                            isPayment
                              ? 'bg-emerald-500/18 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                              : 'bg-red-500/18 border-red-400/35 text-red-700 dark:text-red-200'
                          }`}
                        >
                          {isPayment ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {c.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {isPayment ? 'تسویه' : 'نسیه'}
                            {methodLabel ? ` (${methodLabel})` : ''} ·{' '}
                            {formatPersianDate(c.lastTransactionDate)}
                            {c.lastTransactionNote ? ` · ${c.lastTransactionNote}` : ''}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-sm font-semibold tabular-nums shrink-0 ${
                          isPayment
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {isPayment ? '−' : '+'} {formatMoney(c.lastTransactionAmount)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
          </div>
        </div>
      )}
    </div>
  );
};
