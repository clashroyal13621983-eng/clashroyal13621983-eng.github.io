import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  ChevronLeft,
  Copy,
  MessageSquare,
  Plus,
  Search,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import type { CurrencyUnit, Customer, CustomerFilter, CustomerSort } from '../types';
import {
  formatMoney,
  formatPersianDate,
  getBalanceLabel,
  getTodayISO,
  isOverdueCustomer,
  toLatinDigits,
} from '../utils/format';
import { GlassSelect } from './GlassSelect';

interface Props {
  customers: Customer[];
  currency: CurrencyUnit;
  loading: boolean;
  initialFilter?: CustomerFilter;
  onSelectCustomer: (customerId: string) => void;
  onAddCustomer: () => void;
  onQuickTransaction: () => void;
  onQuickAddTx: (customer: Customer, type: 'debt' | 'payment') => void;
  onOpenReminder: (customer: Customer) => void;
  onCopyReminderSms?: (customer: Customer) => void;
  eligibleReminderCount?: number;
  onOpenReminderQueue?: () => void;
  hasMoreCustomers?: boolean;
  loadingMoreCustomers?: boolean;
  onLoadMoreCustomers?: () => void;
}

export const CustomersView: React.FC<Props> = ({
  customers,
  currency,
  loading,
  initialFilter = 'all',
  onSelectCustomer,
  onAddCustomer,
  onQuickTransaction,
  onQuickAddTx,
  onOpenReminder,
  onCopyReminderSms,
  eligibleReminderCount = 0,
  onOpenReminderQueue,
  hasMoreCustomers = false,
  loadingMoreCustomers = false,
  onLoadMoreCustomers,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CustomerFilter>(initialFilter);
  const [sortBy, setSortBy] = useState<CustomerSort>('balanceDesc');
  const todayISO = getTodayISO();

  const { counts, totals } = useMemo(() => {
    let debtors = 0;
    let overdue = 0;
    let credit = 0;
    let settled = 0;
    let totalRemaining = 0;
    let totalPaid = 0;

    for (const c of customers) {
      if (c.balance > 0) {
        debtors++;
        totalRemaining += c.balance;
      }
      if (isOverdueCustomer(c, todayISO)) overdue++;
      if (c.balance < 0) credit++;
      if (c.balance === 0) settled++;
      totalPaid += c.totalPaid;
    }

    return {
      counts: { all: customers.length, debtors, overdue, credit, settled },
      totals: { totalRemaining, totalPaid, debtors },
    };
  }, [customers, todayISO]);

  const filterItems = useMemo(() => {
    const items: { key: CustomerFilter; label: string }[] = [
      { key: 'all', label: 'همه' },
      { key: 'debtors', label: 'بدهکاران' },
    ];
    if (counts.overdue > 0 || filter === 'overdue') {
      items.push({ key: 'overdue', label: 'سررسید گذشته' });
    }
    if (counts.credit > 0 || filter === 'credit') {
      items.push({ key: 'credit', label: 'بستانکاران' });
    }
    items.push({ key: 'settled', label: 'تسویه شده' });
    return items;
  }, [counts.overdue, counts.credit, filter]);

  const filtered = useMemo(() => {
    const q = toLatinDigits(search.trim().toLowerCase());
    const result = customers.filter((c) => {
      if (filter === 'debtors' && c.balance <= 0) return false;
      if (filter === 'overdue' && !isOverdueCustomer(c, todayISO)) return false;
      if (filter === 'credit' && c.balance >= 0) return false;
      if (filter === 'settled' && c.balance !== 0) return false;

      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q)
      );
    });

    return result.sort((a, b) => {
      if (sortBy === 'balanceDesc') return b.balance - a.balance;
      if (sortBy === 'name') return a.name.localeCompare(b.name, 'fa');
      if (sortBy === 'dueDate') {
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (a.lastTransactionDate !== b.lastTransactionDate) {
        return (b.lastTransactionDate || '').localeCompare(a.lastTransactionDate || '');
      }
      return (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0);
    });
  }, [customers, filter, search, sortBy, todayISO]);

  // Smooth enter/exit reconciliation for customer cards & table rows
  const EXIT_DURATION_MS = 240;
  type RenderPhase = 'entering' | 'entered' | 'exiting';
  interface RenderedCustomer {
    customer: Customer;
    phase: RenderPhase;
    staggerIdx: number;
  }

  const [renderedItems, setRenderedItems] = useState<RenderedCustomer[]>(() =>
    filtered.map((customer, i) => ({
      customer,
      phase: 'entering',
      staggerIdx: Math.min(i, 8),
    }))
  );
  const hasEnteringItems = renderedItems.some((i) => i.phase === 'entering');
  const hasExitingItems = renderedItems.some((i) => i.phase === 'exiting');

  useEffect(() => {
    if (loading) {
      setRenderedItems([]);
      return;
    }

    const nextMap = new Map(filtered.map((c) => [c.id, c]));

    setRenderedItems((prev) => {
      const prevById = new Map(prev.map((item) => [item.customer.id, item]));
      const merged: RenderedCustomer[] = [];
      let enterCount = 0;

      // Keep active items in their new sorted order
      for (const c of filtered) {
        const existing = prevById.get(c.id);
        if (!existing) {
          merged.push({
            customer: c,
            phase: 'entering',
            staggerIdx: Math.min(enterCount, 8),
          });
          enterCount += 1;
        } else {
          merged.push({
            customer: c,
            phase: existing.phase === 'exiting' ? 'entered' : existing.phase,
            staggerIdx: existing.staggerIdx,
          });
        }
      }

      // Preserve departing items briefly so they animate out smoothly
      for (let i = 0; i < prev.length; i++) {
        const item = prev[i];
        if (!nextMap.has(item.customer.id)) {
          const insertAt = Math.min(i, merged.length);
          merged.splice(insertAt, 0, {
            ...item,
            phase: 'exiting',
          });
        }
      }

      return merged;
    });
  }, [filtered, loading]);

  useEffect(() => {
    if (!hasEnteringItems) return;
    const timer = window.setTimeout(() => {
      setRenderedItems((prev) =>
        prev.some((i) => i.phase === 'entering')
          ? prev.map((i) => (i.phase === 'entering' ? { ...i, phase: 'entered' } : i))
          : prev
      );
    }, 620);
    return () => window.clearTimeout(timer);
  }, [hasEnteringItems]);

  useEffect(() => {
    if (!hasExitingItems) return;
    const timer = window.setTimeout(() => {
      setRenderedItems((prev) => prev.filter((i) => i.phase !== 'exiting'));
    }, EXIT_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [hasExitingItems]);

  return (
    <div className="space-y-5">
      {/* Compact Quick Action Strip (redundant بدهکاران مغازه title removed) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-200 tabular-nums flex items-center gap-2">
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.75)]" />
          <span>
            {new Intl.NumberFormat('fa-IR').format(totals.debtors)} نفر بدهکار از{' '}
            {new Intl.NumberFormat('fa-IR').format(customers.length)} مشتری
          </span>
        </p>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onAddCustomer}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl glass-btn px-4 py-2 text-sm font-semibold whitespace-nowrap min-h-[44px]"
          >
            <UserPlus className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
            <span>مشتری جدید</span>
          </button>
          <button
            type="button"
            onClick={onQuickTransaction}
            disabled={customers.length === 0}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl glass-btn-primary disabled:opacity-50 px-4 sm:px-5 py-2 text-sm font-semibold whitespace-nowrap min-h-[44px]"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>ثبت بدهی / پرداخت</span>
          </button>
        </div>
      </div>

      {/* Luminous Tinted 3-Card Summary Strip */}
      <section className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="rounded-2xl sm:rounded-3xl glass-kpi glass-kpi-rose p-3.5 sm:p-5 hover:-translate-y-0.5">
          <div className="flex items-center justify-between gap-2 relative z-10">
            <p className="text-[11px] sm:text-xs font-semibold text-rose-900/80 dark:text-rose-200/90">
              باقی‌مانده بدهی‌ها
            </p>
            <span className="hidden sm:flex w-8 h-8 rounded-xl bg-rose-500/18 border border-rose-400/35 items-center justify-center text-rose-700 dark:text-rose-300 shrink-0">
              <TrendingDown className="w-4 h-4" />
            </span>
          </div>
          <p className="relative z-10 mt-2 text-base sm:text-2xl font-extrabold text-rose-700 dark:text-rose-300 tabular-nums truncate">
            {formatMoney(totals.totalRemaining)}
          </p>
          <p className="relative z-10 text-[10px] sm:text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            {currency}
          </p>
        </div>

        <div className="rounded-2xl sm:rounded-3xl glass-kpi glass-kpi-emerald p-3.5 sm:p-5 hover:-translate-y-0.5">
          <div className="flex items-center justify-between gap-2 relative z-10">
            <p className="text-[11px] sm:text-xs font-semibold text-emerald-950/80 dark:text-emerald-200/90">
              مجموع پرداختی
            </p>
            <span className="hidden sm:flex w-8 h-8 rounded-xl bg-emerald-500/18 border border-emerald-400/35 items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <p className="relative z-10 mt-2 text-base sm:text-2xl font-extrabold text-emerald-800 dark:text-emerald-300 tabular-nums truncate">
            {formatMoney(totals.totalPaid)}
          </p>
          <p className="relative z-10 text-[10px] sm:text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            {currency}
          </p>
        </div>

        <div className="rounded-2xl sm:rounded-3xl glass-kpi glass-kpi-indigo p-3.5 sm:p-5 hover:-translate-y-0.5">
          <div className="flex items-center justify-between gap-2 relative z-10">
            <p className="text-[11px] sm:text-xs font-semibold text-indigo-950/80 dark:text-indigo-200/90">
              مشتریان بدهکار
            </p>
            <span className="hidden sm:flex w-8 h-8 rounded-xl bg-indigo-500/18 border border-indigo-400/35 items-center justify-center text-indigo-700 dark:text-indigo-300 shrink-0">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <p className="relative z-10 mt-2 text-base sm:text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {new Intl.NumberFormat('fa-IR').format(totals.debtors)}{' '}
            <span className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300">
              نفر
            </span>
          </p>
          <p className="relative z-10 text-[10px] sm:text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
            {counts.overdue > 0
              ? `${new Intl.NumberFormat('fa-IR').format(counts.overdue)} سررسید گذشته`
              : 'همه حساب‌ها به‌روز'}
          </p>
        </div>
      </section>

      {/* Compact Auto-Detected Due-Date Reminder Queue Banner */}
      {eligibleReminderCount > 0 && onOpenReminderQueue && (
        <button
          type="button"
          onClick={onOpenReminderQueue}
          className="w-full rounded-2xl glass-panel !border-amber-400/50 dark:!border-amber-400/35 bg-amber-500/10 hover:bg-amber-500/16 px-4 py-3 flex items-center justify-between gap-3 transition-colors text-right"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-800 dark:text-amber-200 shrink-0">
              <BellRing className="w-4 h-4" />
            </span>
            <p className="text-xs sm:text-sm font-semibold text-amber-950 dark:text-amber-100 truncate tabular-nums">
              {new Intl.NumberFormat('fa-IR').format(eligibleReminderCount)} مشتری در صف یادآوری سررسید امروز
            </p>
          </div>
          <span className="text-xs font-bold text-amber-800 dark:text-amber-200 whitespace-nowrap shrink-0 flex items-center gap-1">
            <span>ارسال یادآور</span>
            <ChevronLeft className="w-4 h-4" />
          </span>
        </button>
      )}

      {/* Fast Search + Simple Filter Pills */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3 relative z-20">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی سریع نام یا شماره مشتری..."
            className="w-full min-h-[44px] rounded-xl glass-input pr-10 pl-3 py-2 text-sm placeholder:text-slate-500"
          />
        </div>

        <div className="flex items-center gap-2 overflow-visible flex-wrap sm:flex-nowrap">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl glass-panel overflow-x-auto max-w-full">
            {filterItems.map((item) => {
              const active = filter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFilter(item.key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 min-h-[36px] glass-nav-item ${
                    active ? 'glass-nav-item-active' : ''
                  }`}
                >
                  {item.label} ({new Intl.NumberFormat('fa-IR').format(counts[item.key])})
                </button>
              );
            })}
          </div>

          <GlassSelect<CustomerSort>
            value={sortBy}
            onChange={setSortBy}
            ariaLabel="مرتب‌سازی"
            prefix="مرتب‌سازی"
            className="shrink-0 min-w-[175px]"
            options={[
              { value: 'balanceDesc', label: 'بیشترین بدهی' },
              { value: 'recent', label: 'جدیدترین فعالیت' },
              { value: 'name', label: 'حروف الفبا' },
              { value: 'dueDate', label: 'تاریخ سررسید' },
            ]}
          />
        </div>
      </div>

      {/* Clear Debtors List Table (Desktop & Mobile) */}
      <section className="rounded-3xl glass-panel overflow-hidden relative z-10">
        {loading ? (
          <div className="p-6 space-y-4 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-14 rounded-xl bg-slate-900/6 dark:bg-white/6" />
            ))}
          </div>
        ) : filtered.length === 0 && renderedItems.length === 0 ? (
          <div className="px-6 py-14 text-center animate-glass-pop">
            <p className="text-base font-semibold text-slate-900 dark:text-white">
              {customers.length === 0 ? 'هنوز مشتری ثبت نشده است' : 'مشتری با این مشخصات پیدا نشد'}
            </p>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              {customers.length === 0
                ? 'با زدن «مشتری جدید» نام، شماره و بدهی مشتری را ثبت کنید.'
                : 'عبارت جستجو یا فیلتر انتخاب‌شده را تغییر دهید.'}
            </p>
            {customers.length === 0 && (
              <button
                type="button"
                onClick={onAddCustomer}
                className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl glass-btn-primary px-5 py-2.5 text-sm font-medium min-h-[44px]"
              >
                <UserPlus className="w-4 h-4" />
                <span>ثبت اولین مشتری</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table: Name, Total Debt, Paid, Remaining Balance, Fast Actions */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-900/10 dark:border-white/10 bg-white/25 dark:bg-white/5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <th className="py-3.5 px-5">نام مشتری</th>
                    <th className="py-3.5 px-4 text-left">کل بدهی</th>
                    <th className="py-3.5 px-4 text-left">پرداخت‌شده</th>
                    <th className="py-3.5 px-4 text-left">مانده ({currency})</th>
                    <th className="py-3.5 px-5 text-left">ثبت سریع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/8 dark:divide-white/8 text-sm">
                  {renderedItems.map(({ customer: c, phase, staggerIdx }) => {
                    const status = getBalanceLabel(c.balance);
                    const overdue = isOverdueCustomer(c, todayISO);
                    const animClass =
                      phase === 'entering'
                        ? `debtor-row-enter debtor-stagger-${staggerIdx}`
                        : phase === 'exiting'
                          ? 'debtor-row-exit'
                          : '';
                    return (
                      <tr
                        key={c.id}
                        onClick={() => phase !== 'exiting' && onSelectCustomer(c.id)}
                        className={`hover:bg-white/35 dark:hover:bg-white/8 cursor-pointer transition-colors ${animClass}`}
                      >
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              aria-hidden="true"
                              className={`w-10 h-10 rounded-2xl shrink-0 flex items-center justify-center text-sm font-extrabold border shadow-sm ${
                                overdue
                                  ? 'bg-gradient-to-br from-amber-400/30 to-rose-400/25 border-amber-400/45 text-amber-900 dark:text-amber-200'
                                  : status.tone === 'debt'
                                    ? 'bg-gradient-to-br from-rose-400/28 to-pink-400/20 border-rose-400/40 text-rose-800 dark:text-rose-200'
                                    : status.tone === 'credit'
                                      ? 'bg-gradient-to-br from-emerald-400/28 to-teal-400/20 border-emerald-400/40 text-emerald-900 dark:text-emerald-200'
                                      : 'bg-gradient-to-br from-slate-300/40 to-sky-200/30 border-white/60 dark:border-white/15 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {c.name.trim().charAt(0) || 'م'}
                            </span>
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 dark:text-white truncate max-w-[220px]">
                                {c.name}
                              </p>
                              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums flex items-center gap-2">
                                {c.phone && <span dir="ltr">{c.phone}</span>}
                                {overdue ? (
                                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                    سررسید گذشته
                                  </span>
                                ) : c.dueDate && c.balance > 0 ? (
                                  <span>سررسید {formatPersianDate(c.dueDate)}</span>
                                ) : !c.phone ? (
                                  <span>{status.text}</span>
                                ) : null}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-left text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap">
                          {formatMoney(c.totalDebt)}
                        </td>
                        <td className="py-3.5 px-4 text-left text-emerald-800 dark:text-emerald-300 font-medium tabular-nums whitespace-nowrap">
                          {formatMoney(c.totalPaid)}
                        </td>
                        <td className="py-3.5 px-4 text-left whitespace-nowrap">
                          <p
                            className={`font-bold tabular-nums ${
                              status.tone === 'debt'
                                ? 'text-rose-700 dark:text-rose-300'
                                : status.tone === 'credit'
                                  ? 'text-emerald-800 dark:text-emerald-300'
                                  : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {formatMoney(c.balance)}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {status.text}
                          </p>
                        </td>
                        <td
                          className="py-3.5 px-5 text-left whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onQuickAddTx(c, 'debt')}
                              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-rose-400/50 dark:border-rose-400/35 bg-rose-500/14 backdrop-blur-md text-rose-800 dark:text-rose-200 hover:bg-rose-500/24 active:scale-[0.96] transition-all"
                            >
                              + بدهی
                            </button>
                            <button
                              type="button"
                              onClick={() => onQuickAddTx(c, 'payment')}
                              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-emerald-500/45 dark:border-emerald-400/35 bg-emerald-500/14 backdrop-blur-md text-emerald-900 dark:text-emerald-200 hover:bg-emerald-500/24 active:scale-[0.96] transition-all"
                            >
                              پرداخت
                            </button>
                            {c.balance > 0 && (
                              <>
                                {onCopyReminderSms && (
                                  <button
                                    type="button"
                                    onClick={() => onCopyReminderSms(c)}
                                    className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg glass-btn text-emerald-800 dark:text-emerald-300"
                                    title="کپی متن پیامک"
                                    aria-label="کپی متن پیامک"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onOpenReminder(c)}
                                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg glass-btn"
                                  title="پیش‌نمایش یادآور پیامکی"
                                  aria-label="پیش‌نمایش یادآور پیامکی"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Simple Cards: Instant Name, Total Debt, Paid, Remaining & 1-tap buttons */}
            <div className="md:hidden">
              {renderedItems.map(({ customer: c, phase, staggerIdx }) => {
                const status = getBalanceLabel(c.balance);
                const overdue = isOverdueCustomer(c, todayISO);
                const shellClass =
                  phase === 'entering'
                    ? `debtor-card-shell debtor-card-enter debtor-stagger-${staggerIdx}`
                    : phase === 'exiting'
                      ? 'debtor-card-shell debtor-card-exit'
                      : 'debtor-card-shell';
                return (
                  <div key={c.id} className={shellClass}>
                    <div className="debtor-card-inner">
                      <div className="p-4 space-y-3 transition-colors active:bg-white/25 dark:active:bg-white/6">
                    <button
                      type="button"
                      onClick={() => phase !== 'exiting' && onSelectCustomer(c.id)}
                      className="w-full flex items-center justify-between gap-3 text-right"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          aria-hidden="true"
                          className={`w-10 h-10 rounded-2xl shrink-0 flex items-center justify-center text-sm font-extrabold border shadow-sm ${
                            overdue
                              ? 'bg-gradient-to-br from-amber-400/30 to-rose-400/25 border-amber-400/45 text-amber-900 dark:text-amber-200'
                              : status.tone === 'debt'
                                ? 'bg-gradient-to-br from-rose-400/28 to-pink-400/20 border-rose-400/40 text-rose-800 dark:text-rose-200'
                                : status.tone === 'credit'
                                  ? 'bg-gradient-to-br from-emerald-400/28 to-teal-400/20 border-emerald-400/40 text-emerald-900 dark:text-emerald-200'
                                  : 'bg-gradient-to-br from-slate-300/40 to-sky-200/30 border-white/60 dark:border-white/15 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {c.name.trim().charAt(0) || 'م'}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[15px] font-bold text-slate-900 dark:text-white truncate">
                            {c.name}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums flex items-center gap-2">
                            {c.phone && <span dir="ltr">{c.phone}</span>}
                            <span
                              className={`inline-flex items-center gap-1 ${
                                overdue
                                  ? 'text-amber-700 dark:text-amber-300 font-semibold'
                                  : status.tone === 'debt'
                                    ? 'text-rose-700 dark:text-rose-300'
                                    : status.tone === 'credit'
                                      ? 'text-emerald-800 dark:text-emerald-300'
                                      : ''
                              }`}
                            >
                              {overdue && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
                              {overdue ? 'سررسید گذشته' : status.text}
                            </span>
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-left">
                          <p
                            className={`text-base font-bold tabular-nums ${
                              status.tone === 'debt'
                                ? 'text-rose-700 dark:text-rose-300'
                                : status.tone === 'credit'
                                  ? 'text-emerald-800 dark:text-emerald-300'
                                  : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {formatMoney(c.balance)}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            مانده ({currency})
                          </p>
                        </div>
                        <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
                      </div>
                    </button>

                    <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                      <div className="flex items-center gap-3 text-slate-600 dark:text-slate-300 tabular-nums">
                        <span>بدهی: {formatMoney(c.totalDebt)}</span>
                        <span className="text-emerald-800 dark:text-emerald-300">
                          پرداختی: {formatMoney(c.totalPaid)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onQuickAddTx(c, 'debt')}
                          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-rose-400/50 bg-rose-500/14 text-rose-800 dark:text-rose-200"
                        >
                          + بدهی
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickAddTx(c, 'payment')}
                          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-emerald-500/45 bg-emerald-500/14 text-emerald-900 dark:text-emerald-200"
                        >
                          پرداخت
                        </button>
                        {c.balance > 0 && (
                          <>
                            {onCopyReminderSms && (
                              <button
                                type="button"
                                onClick={() => onCopyReminderSms(c)}
                                className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg glass-btn text-emerald-800 dark:text-emerald-300"
                                title="کپی متن پیامک"
                                aria-label="کپی متن پیامک"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenReminder(c)}
                              className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg glass-btn"
                              title="پیش‌نمایش یادآور پیامکی"
                              aria-label="پیش‌نمایش یادآور پیامکی"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
        {hasMoreCustomers && onLoadMoreCustomers && (
          <div className="px-5 py-3.5 border-t border-slate-900/8 dark:border-white/8 text-center">
            <button
              type="button"
              disabled={loadingMoreCustomers}
              onClick={onLoadMoreCustomers}
              className="min-h-[40px] px-5 rounded-xl glass-btn text-xs font-semibold disabled:opacity-60"
            >
              {loadingMoreCustomers ? 'در حال بارگذاری...' : 'بارگذاری مشتریان بیشتر'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
