import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Edit3,
  History,
  MessageSquare,
  Minus,
  Phone,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  CurrencyUnit,
  Customer,
  LedgerRevision,
  LedgerTransaction,
  PaymentAllocation,
} from '../types';
import {
  buildTelHref,
  formatMoney,
  formatPersianDate,
  getBalanceLabel,
  getPaymentMethodLabel,
  getTodayISO,
  isOverdueCustomer,
  toLatinDigits,
} from '../utils/format';

type LedgerFilter = 'all' | 'debt' | 'payment';

const LEDGER_FILTER_ITEMS: { key: LedgerFilter; label: string }[] = [
  { key: 'all', label: 'همه' },
  { key: 'debt', label: 'بدهی‌ها' },
  { key: 'payment', label: 'پرداخت‌ها' },
];

interface Props {
  customer: Customer;
  transactions: LedgerTransaction[];
  allocations: PaymentAllocation[];
  revisions: LedgerRevision[];
  loading: boolean;
  currency: CurrencyUnit;
  onBack: () => void;
  onEditCustomer: () => void;
  onDeleteCustomer: () => void;
  onAddTransaction: (type: 'debt' | 'payment') => void;
  onViewReceipt: (tx: LedgerTransaction) => void;
  onCorrectTransaction: (tx: LedgerTransaction) => void;
  onOpenReminder: () => void;
  hasMoreTransactions?: boolean;
  loadingMoreTransactions?: boolean;
  onLoadMoreTransactions?: () => void;
}

export const CustomerDetailView: React.FC<Props> = ({
  customer,
  transactions,
  allocations,
  revisions,
  loading,
  currency,
  onBack,
  onEditCustomer,
  onDeleteCustomer,
  onAddTransaction,
  onViewReceipt,
  onCorrectTransaction,
  onOpenReminder,
  hasMoreTransactions = false,
  loadingMoreTransactions = false,
  onLoadMoreTransactions,
}) => {
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>('all');
  const status = getBalanceLabel(customer.balance);
  const overdue = isOverdueCustomer(customer, getTodayISO());

  const allocatedByDebt = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of allocations) {
      map.set(a.debtTransactionId, (map.get(a.debtTransactionId) || 0) + a.amount);
    }
    return map;
  }, [allocations]);

  const rowsWithRunning = useMemo(() => {
    const asc = [...transactions].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return ta - tb;
    });
    let running = 0;
    const withBalance = asc.map((tx) => {
      running += tx.type === 'debt' ? tx.amount : -tx.amount;
      return { tx, runningBalance: running };
    });
    return withBalance.reverse();
  }, [transactions]);

  const filteredRows = useMemo(() => {
    const q = toLatinDigits(ledgerSearch.trim().toLowerCase());
    return rowsWithRunning.filter(({ tx }) => {
      if (ledgerFilter === 'debt' && tx.type !== 'debt') return false;
      if (ledgerFilter === 'payment' && tx.type !== 'payment') return false;
      if (!q) return true;
      return (
        (tx.description || '').toLowerCase().includes(q) ||
        (tx.reason || '').toLowerCase().includes(q) ||
        tx.id.toLowerCase().includes(q) ||
        String(tx.amount).includes(q)
      );
    });
  }, [rowsWithRunning, ledgerFilter, ledgerSearch]);

  return (
    <div className="space-y-5">
      {/* Top navigation & actions */}
      <div className="flex items-center justify-between gap-3 no-print">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium min-h-[40px] px-3 rounded-xl glass-btn"
        >
          <ArrowRight className="w-4 h-4" />
          <span>بازگشت به لیست</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl glass-btn"
            title="چاپ صورت‌حساب"
            aria-label="چاپ صورت‌حساب"
          >
            <Printer className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onEditCustomer}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl glass-btn"
            title="ویرایش مشخصات مشتری"
            aria-label="ویرایش مشخصات مشتری"
          >
            <Edit3 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onDeleteCustomer}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl glass-btn !border-red-300/70 dark:!border-red-500/35 !text-red-600 dark:!text-red-400"
            title="حذف پرونده مشتری"
            aria-label="حذف پرونده مشتری"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Customer Summary Frosted Card */}
      <section className="rounded-3xl glass-panel p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
              {customer.name}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span
                className={
                  overdue
                    ? 'text-amber-700 dark:text-amber-400 font-medium'
                    : status.tone === 'debt'
                      ? 'text-red-600 dark:text-red-400 font-medium'
                      : status.tone === 'credit'
                        ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                        : ''
                }
              >
                {overdue ? 'سررسید گذشته' : status.text}
              </span>
              {customer.phone && (
                <>
                  <span aria-hidden="true">·</span>
                  <span dir="ltr" className="tabular-nums">
                    {customer.phone}
                  </span>
                </>
              )}
              {customer.dueDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    موعد تسویه: {formatPersianDate(customer.dueDate)}
                  </span>
                </>
              )}
            </p>
            {(customer.address || customer.notes) && (
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-1 leading-relaxed">
                {[customer.address, customer.notes].filter(Boolean).join(' — ')}
              </p>
            )}
          </div>

          {/* Contact & Reminder quick actions */}
          <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
            {customer.phone && (
              <a
                href={buildTelHref(customer.phone)}
                className="inline-flex items-center gap-1.5 rounded-xl glass-btn px-3 py-2 text-xs font-medium min-h-[40px]"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>تماس</span>
              </a>
            )}
            {customer.balance > 0 && (
              <button
                type="button"
                onClick={onOpenReminder}
                className="inline-flex items-center gap-1.5 rounded-xl glass-btn-primary px-3.5 py-2 text-xs font-medium min-h-[40px]"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>یادآور پیامکی</span>
              </button>
            )}
          </div>
        </div>

        {/* Totals strip */}
        <div className="grid grid-cols-3 gap-4 pt-5 border-t border-slate-900/8 dark:border-white/10">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">کل نسیه</p>
            <p className="mt-1 text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatMoney(customer.totalDebt)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">کل پرداختی</p>
            <p className="mt-1 text-base sm:text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatMoney(customer.totalPaid)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">مانده فعلی ({currency})</p>
            <p
              className={`mt-1 text-base sm:text-lg font-bold tabular-nums ${
                status.tone === 'debt'
                  ? 'text-red-600 dark:text-red-400'
                  : status.tone === 'credit'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              {formatMoney(customer.balance)}
            </p>
          </div>
        </div>

        {/* Dual Primary Ledger Actions */}
        <div className="grid grid-cols-2 gap-3 pt-1 no-print">
          <button
            type="button"
            onClick={() => onAddTransaction('debt')}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl glass-btn-danger px-4 py-2.5 text-sm font-medium"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>ثبت بدهی</span>
          </button>
          <button
            type="button"
            onClick={() => onAddTransaction('payment')}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl glass-btn-primary px-4 py-2.5 text-sm font-medium"
          >
            <Minus className="w-4 h-4 shrink-0" />
            <span>ثبت پرداخت</span>
          </button>
        </div>
      </section>

      {/* Transactions Ledger Table */}
      <section className="rounded-3xl glass-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-900/8 dark:border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              گردش حساب ({new Intl.NumberFormat('fa-IR').format(filteredRows.length)}
              {filteredRows.length !== transactions.length
                ? ` از ${new Intl.NumberFormat('fa-IR').format(transactions.length)}`
                : ''}{' '}
              مورد)
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">مبالغ به {currency}</span>
          </div>

          {transactions.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 no-print">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder="جستجو در شرح، دلیل، مبلغ یا کد سند..."
                  className="w-full min-h-[38px] rounded-xl glass-input pr-9 pl-3 py-1.5 text-xs placeholder:text-slate-400"
                />
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-900/6 dark:bg-white/6 border border-white/45 dark:border-white/12 overflow-x-auto max-w-full">
                {LEDGER_FILTER_ITEMS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setLedgerFilter(item.key)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg whitespace-nowrap shrink-0 min-h-[30px] glass-nav-item ${
                      ledgerFilter === item.key ? 'glass-nav-item-active' : ''
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-11 rounded-xl bg-slate-900/6 dark:bg-white/6" />
            ))}
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {transactions.length === 0
                ? 'هنوز هیچ نسیه یا پرداختی برای این مشتری ثبت نشده است.'
                : 'تراکنشی با این جستجو یا فیلتر پیدا نشد.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-900/10 dark:border-white/10 bg-white/25 dark:bg-white/5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <th className="py-3.5 px-4 sm:px-5">تاریخ</th>
                  <th className="py-3.5 px-4">نوع و روش تسویه</th>
                  <th className="py-3.5 px-4 text-left">مبلغ</th>
                  <th className="py-3.5 px-4 text-left hidden sm:table-cell">مانده لحظه‌ای</th>
                  <th className="py-3.5 px-4 text-left no-print">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/8 dark:divide-white/8 text-sm">
                {filteredRows.map(({ tx, runningBalance }) => {
                  const isDebt = tx.type === 'debt';
                  const isReversed = tx.status === 'reversed';
                  const isReversalEntry = tx.entryKind === 'reversal';
                  const methodLabel = !isDebt ? getPaymentMethodLabel(tx.paymentMethod) : null;
                  const allocatedAmt = isDebt && !isReversed && !isReversalEntry ? allocatedByDebt.get(tx.id) || 0 : 0;
                  const remainingDebt = isDebt ? Math.max(0, tx.amount - allocatedAmt) : 0;

                  const kindSuffix =
                    tx.entryKind === 'opening'
                      ? ' · مانده اولیه'
                      : tx.entryKind === 'adjustment'
                        ? ' · اصلاحیه'
                        : isReversalEntry
                          ? ' · معکوس‌سازی'
                          : '';

                  return (
                    <tr
                      key={tx.id}
                      className={`hover:bg-white/35 dark:hover:bg-white/8 transition-colors ${
                        isReversed ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 sm:px-5 text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {formatPersianDate(tx.date)}
                      </td>
                      <td className="py-3.5 px-4 min-w-[160px]">
                        <p
                          className={`text-xs font-semibold ${
                            isReversed
                              ? 'text-slate-500 line-through'
                              : isDebt
                                ? 'text-rose-700 dark:text-rose-300'
                                : 'text-emerald-800 dark:text-emerald-300'
                          }`}
                        >
                          {isDebt ? 'نسیه (بدهی)' : 'تسویه (دریافت)'}
                          {methodLabel ? ` · ${methodLabel}` : ''}
                          {kindSuffix}
                          {isReversed ? ' (معکوس شده)' : ''}
                        </p>
                        {tx.description && (
                          <p className="text-sm text-slate-800 dark:text-slate-200 mt-0.5 break-words">
                            {tx.description}
                          </p>
                        )}
                        {tx.reason && (
                          <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5 break-words">
                            دلیل: {tx.reason}
                          </p>
                        )}
                        {allocatedAmt > 0 && (
                          <p className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-0.5 tabular-nums">
                            تخصیص‌یافته: {formatMoney(allocatedAmt)} —{' '}
                            {remainingDebt === 0 ? 'تسویه کامل' : `مانده: ${formatMoney(remainingDebt)}`}
                          </p>
                        )}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-left font-bold tabular-nums whitespace-nowrap ${
                          isReversed
                            ? 'text-slate-500 line-through'
                            : isDebt
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        {isDebt ? '+' : '−'} {formatMoney(tx.amount)}
                      </td>
                      <td className="py-3.5 px-4 text-left font-medium text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap hidden sm:table-cell">
                        {formatMoney(runningBalance)}
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap no-print">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onViewReceipt(tx)}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:text-emerald-800 dark:hover:text-emerald-300 hover:bg-white/50 dark:hover:bg-white/12 transition-colors"
                            title="مشاهده رسید و PDF"
                            aria-label="مشاهده رسید و PDF"
                          >
                            <Receipt className="w-4 h-4" />
                          </button>
                          {!isReversed && !isReversalEntry && (
                            <button
                              type="button"
                              onClick={() => onCorrectTransaction(tx)}
                              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:text-amber-800 dark:hover:text-amber-300 hover:bg-amber-500/14 transition-colors"
                              title="اصلاح یا معکوس‌سازی (با سابقه)"
                              aria-label="اصلاح یا معکوس‌سازی"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {hasMoreTransactions && onLoadMoreTransactions && (
          <div className="px-5 py-3.5 border-t border-slate-900/8 dark:border-white/8 text-center no-print">
            <button
              type="button"
              disabled={loadingMoreTransactions}
              onClick={onLoadMoreTransactions}
              className="min-h-[40px] px-5 rounded-xl glass-btn text-xs font-semibold disabled:opacity-60"
            >
              {loadingMoreTransactions ? 'در حال بارگذاری...' : 'بارگذاری تراکنش‌های قدیمی‌تر'}
            </button>
          </div>
        )}
      </section>

      {/* Revisions Audit Trail for this Customer */}
      {revisions.length > 0 && (
        <section className="rounded-3xl glass-panel p-5 space-y-3">
          <div className="flex items-center gap-2 pb-2.5 border-b border-slate-900/10 dark:border-white/10">
            <History className="w-4 h-4 text-amber-700 dark:text-amber-300" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              سوابق اصلاحات این پرونده ({new Intl.NumberFormat('fa-IR').format(revisions.length)})
            </h3>
          </div>
          <div className="divide-y divide-slate-900/8 dark:divide-white/8 text-xs">
            {revisions.map((r) => (
              <div key={r.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <div>
                  <span
                    className={`font-semibold ${
                      r.action === 'reversal'
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {r.action === 'reversal' ? 'معکوس‌سازی سند' : 'اصلاحیه سند'}
                  </span>
                  <span className="text-slate-600 dark:text-slate-300 mx-2">·</span>
                  <span className="text-slate-800 dark:text-slate-200">{r.reason}</span>
                </div>
                <span className="text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
                  {formatMoney(r.previousAmount)} → {formatMoney(r.newAmount)} {currency}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
