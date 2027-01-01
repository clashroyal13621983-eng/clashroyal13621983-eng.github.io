import React, { useState } from 'react';
import { ArrowLeftRight, Banknote, CreditCard, RotateCcw, X } from 'lucide-react';
import type {
  CurrencyUnit,
  LedgerTransaction,
  SettlementMethod,
  TransactionType,
} from '../types';
import { LIMITS } from '../types';
import {
  formatInputWithCommas,
  formatMoney,
  formatPersianDate,
  getTodayISO,
  parseNumericInput,
} from '../utils/format';

interface Props {
  transaction: LedgerTransaction;
  currency: CurrencyUnit;
  onReverse: (reason: string) => Promise<void>;
  onAdjust: (
    payload: {
      type: TransactionType;
      paymentMethod: SettlementMethod | 'none';
      amount: number;
      description: string;
      date: string;
    },
    reason: string
  ) => Promise<void>;
  onClose: () => void;
}

const METHODS: { key: SettlementMethod; label: string; icon: React.ReactNode }[] = [
  { key: 'cash', label: 'نقدی', icon: <Banknote className="w-4 h-4" /> },
  { key: 'card_to_card', label: 'کارت به کارت', icon: <ArrowLeftRight className="w-4 h-4" /> },
  { key: 'pos', label: 'پوز کارت', icon: <CreditCard className="w-4 h-4" /> },
];

/**
 * Non-destructive immutable ledger correction dialog:
 * enforces a mandatory reason and either reverses the entry or posts a
 * reversal + replacement adjustment while keeping full audit history intact.
 */
export const CorrectionModal: React.FC<Props> = ({
  transaction,
  currency,
  onReverse,
  onAdjust,
  onClose,
}) => {
  const [mode, setMode] = useState<'adjustment' | 'reversal'>('adjustment');
  const [type, setType] = useState<TransactionType>(transaction.type);
  const [paymentMethod, setPaymentMethod] = useState<SettlementMethod>(
    transaction.paymentMethod && transaction.paymentMethod !== 'none'
      ? transaction.paymentMethod
      : 'cash'
  );
  const [amountRaw, setAmountRaw] = useState(transaction.amount.toLocaleString('en-US'));
  const [date, setDate] = useState(transaction.date || getTodayISO());
  const [description, setDescription] = useState(transaction.description || '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!reason.trim()) {
      setError('لطفاً دلیل اصلاح یا معکوس‌سازی را یادداشت کنید.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'reversal') {
        await onReverse(reason.trim());
      } else {
        const numericAmount = parseNumericInput(amountRaw);
        if (numericAmount <= 0 || numericAmount > LIMITS.AMOUNT_MAX) {
          setError('مبلغ اصلاحی نامعتبر است.');
          setBusy(false);
          return;
        }
        await onAdjust(
          {
            type,
            paymentMethod: type === 'payment' ? paymentMethod : 'none',
            amount: numericAmount,
            description: description.trim().slice(0, LIMITS.TX_DESC_MAX),
            date,
          },
          reason.trim()
        );
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ثبت اصلاحیه');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/35 dark:bg-slate-950/60 backdrop-blur-md p-0 sm:p-4 animate-glass-fade"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl glass-sheet p-5 sm:p-6 pb-safe animate-glass-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-900/10 dark:border-white/10">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            اصلاح یا معکوس‌سازی سند (با سابقه)
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl glass-btn"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          <div className="rounded-2xl bg-amber-500/12 border border-amber-500/30 p-3.5 text-xs text-slate-800 dark:text-slate-200 leading-relaxed space-y-1">
            <p className="font-semibold text-amber-800 dark:text-amber-300">
              سند اصلی هرگز حذف یا بازنویسی نمی‌شود
            </p>
            <p className="tabular-nums">
              سند فعلی: {transaction.type === 'debt' ? 'نسیه' : 'تسویه'} به مبلغ{' '}
              <strong>{formatMoney(transaction.amount, currency)}</strong> در تاریخ{' '}
              {formatPersianDate(transaction.date)}. برای شفافیت مالی، یک سند معکوس
              {mode === 'adjustment' ? ' و یک سند اصلاحیه جدید' : ''} ثبت خواهد شد.
            </p>
          </div>

          {error && (
            <p className="rounded-xl border border-red-300/60 bg-red-500/12 px-3 py-2 text-xs text-red-800 dark:text-red-200">
              {error}
            </p>
          )}

          {/* Action mode toggle */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-900/8 dark:bg-white/8 border border-white/45 dark:border-white/12 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setMode('adjustment')}
              className={`min-h-[40px] rounded-xl text-xs sm:text-sm font-semibold glass-nav-item ${
                mode === 'adjustment' ? 'glass-nav-item-active' : ''
              }`}
            >
              اصلاح با سند جدید
            </button>
            <button
              type="button"
              onClick={() => setMode('reversal')}
              className={`min-h-[40px] rounded-xl text-xs sm:text-sm font-semibold glass-nav-item ${
                mode === 'reversal' ? 'glass-btn-danger' : ''
              }`}
            >
              فقط معکوس (ابطال)
            </button>
          </div>

          {mode === 'adjustment' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-900/8 dark:bg-white/8 border border-white/45 dark:border-white/12">
                <button
                  type="button"
                  onClick={() => setType('debt')}
                  className={`min-h-[38px] rounded-xl text-xs font-semibold transition-all ${
                    type === 'debt'
                      ? 'glass-btn-danger'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  نسیه (بدهی)
                </button>
                <button
                  type="button"
                  onClick={() => setType('payment')}
                  className={`min-h-[38px] rounded-xl text-xs font-semibold transition-all ${
                    type === 'payment'
                      ? 'glass-btn-primary'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  تسویه (پرداخت)
                </button>
              </div>

              {type === 'payment' && (
                <div className="grid grid-cols-3 gap-2">
                  {METHODS.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setPaymentMethod(m.key)}
                      className={`min-h-[46px] rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold backdrop-blur-md transition-all ${
                        paymentMethod === m.key
                          ? 'glass-nav-item-active'
                          : 'bg-white/30 dark:bg-white/6 border-white/55 dark:border-white/14 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {m.icon}
                      <span>{m.label}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="adj-amount" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    مبلغ اصلاح‌شده ({currency}) *
                  </label>
                  <input
                    id="adj-amount"
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={amountRaw}
                    onChange={(e) => setAmountRaw(formatInputWithCommas(e.target.value))}
                    className="w-full min-h-[44px] rounded-xl glass-input px-3.5 py-2 text-sm font-bold text-right tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="adj-date" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    تاریخ اصلاح‌شده
                  </label>
                  <input
                    id="adj-date"
                    type="date"
                    dir="ltr"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl glass-input px-3.5 py-2 text-sm"
                  />
                  {date && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                      شمسی: {formatPersianDate(date)}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="adj-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  شرح اصلاح‌شده
                </label>
                <input
                  id="adj-desc"
                  type="text"
                  maxLength={LIMITS.TX_DESC_MAX}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl glass-input px-3.5 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="corr-reason" className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
              دلیل اصلاح یا معکوس‌سازی *
            </label>
            <textarea
              id="corr-reason"
              rows={2}
              required
              maxLength={LIMITS.REASON_MAX}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="مثلاً: مبلغ اشتباه تایپ شده بود / ثبت تکراری"
              className="w-full rounded-xl glass-input px-3.5 py-2 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-400"
            />
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={busy}
              className={`flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold disabled:opacity-60 ${
                mode === 'reversal' ? 'glass-btn-danger' : 'glass-btn-primary'
              }`}
            >
              <RotateCcw className="w-4 h-4" />
              <span>
                {busy
                  ? 'در حال ثبت...'
                  : mode === 'reversal'
                    ? 'ثبت معکوس‌سازی'
                    : 'ثبت سند اصلاحیه'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[46px] px-5 rounded-xl glass-btn text-sm font-medium"
            >
              انصراف
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
