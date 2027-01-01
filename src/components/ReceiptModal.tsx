import React, { useState } from 'react';
import { Check, Copy, Printer, X } from 'lucide-react';
import type { CurrencyUnit, Customer, LedgerTransaction } from '../types';
import { formatMoney, formatPersianDate, getPaymentMethodLabel } from '../utils/format';

interface Props {
  customer: Customer;
  transaction: LedgerTransaction;
  shopName: string;
  shopPhone?: string;
  ownerName?: string;
  currency: CurrencyUnit;
  onClose: () => void;
}

export const ReceiptModal: React.FC<Props> = ({
  customer,
  transaction,
  shopName,
  shopPhone,
  ownerName,
  currency,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  const isDebt = transaction.type === 'debt';
  const methodLabel = !isDebt ? getPaymentMethodLabel(transaction.paymentMethod) || 'نقدی' : null;
  const refCode = transaction.id.slice(0, 8).toUpperCase();

  const kindLabel =
    transaction.entryKind === 'opening'
      ? 'ثبت مانده اولیه'
      : transaction.entryKind === 'reversal'
        ? 'سند معکوس‌سازی'
        : transaction.entryKind === 'adjustment'
          ? 'سند اصلاحیه'
          : isDebt
            ? 'رسید خرید نسیه (بدهکاری)'
            : 'رسید دریافت وجه (تسویه)';

  const textSummary = [
    `${shopName}${shopPhone ? ` (${shopPhone})` : ''}`,
    `${kindLabel}`,
    `شماره سند: ${refCode}`,
    `تاریخ: ${formatPersianDate(transaction.date)}`,
    `مشتری: ${customer.name}`,
    methodLabel ? `روش پرداخت: ${methodLabel}` : null,
    `مبلغ: ${formatMoney(transaction.amount, currency)}`,
    transaction.description ? `شرح: ${transaction.description}` : null,
    transaction.reason ? `دلیل اصلاح/معکوس: ${transaction.reason}` : null,
    `مانده فعلی حساب: ${formatMoney(Math.abs(customer.balance), currency)} ${
      customer.balance > 0 ? '(بدهکار)' : customer.balance < 0 ? '(بستانکار)' : '(تسویه شده)'
    }`,
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(textSummary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/35 dark:bg-slate-950/60 backdrop-blur-md p-0 sm:p-4 animate-glass-fade print-receipt-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="رسید رسمی"
    >
      <div
        className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl glass-sheet p-5 sm:p-6 pb-safe animate-glass-pop print-receipt-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-900/10 dark:border-white/10 no-print">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            رسید و سند مالی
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

        {/* Printable Receipt Body */}
        <div className="mt-4 rounded-2xl bg-white/45 dark:bg-white/6 border border-white/65 dark:border-white/15 p-5 space-y-4">
          <div className="text-center space-y-1 pb-3 border-b border-dashed border-slate-900/20 dark:border-white/20">
            <p className="text-lg font-bold text-slate-900 dark:text-white">{shopName}</p>
            {(ownerName || shopPhone) && (
              <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                {[ownerName, shopPhone].filter(Boolean).join(' · ')}
              </p>
            )}
            <p
              className={`pt-1 text-xs font-semibold ${
                transaction.status === 'reversed'
                  ? 'text-slate-500 line-through'
                  : isDebt
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-emerald-800 dark:text-emerald-300'
              }`}
            >
              {kindLabel}
              {transaction.status === 'reversed' ? ' (معکوس شده)' : ''}
            </p>
          </div>

          <div className="space-y-2.5 text-xs sm:text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-600 dark:text-slate-300">شماره پیگیری سند</span>
              <span dir="ltr" className="font-mono font-semibold text-slate-900 dark:text-white">
                #{refCode}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-600 dark:text-slate-300">تاریخ ثبت</span>
              <span className="font-medium text-slate-900 dark:text-white tabular-nums">
                {formatPersianDate(transaction.date)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-600 dark:text-slate-300">نام مشتری</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {customer.name}
              </span>
            </div>
            {customer.phone && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-600 dark:text-slate-300">شماره تماس</span>
                <span dir="ltr" className="font-medium text-slate-900 dark:text-white tabular-nums">
                  {customer.phone}
                </span>
              </div>
            )}
            {methodLabel && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-600 dark:text-slate-300">روش تسویه</span>
                <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                  {methodLabel}
                </span>
              </div>
            )}
            {transaction.description && (
              <div className="flex items-start justify-between gap-3">
                <span className="text-slate-600 dark:text-slate-300 shrink-0">شرح / بابت</span>
                <span className="font-medium text-slate-900 dark:text-white text-left break-words">
                  {transaction.description}
                </span>
              </div>
            )}
            {transaction.reason && (
              <div className="flex items-start justify-between gap-3">
                <span className="text-slate-600 dark:text-slate-300 shrink-0">دلیل اصلاحیه</span>
                <span className="font-medium text-amber-800 dark:text-amber-300 text-left break-words">
                  {transaction.reason}
                </span>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-dashed border-slate-900/20 dark:border-white/20 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                مبلغ سند
              </span>
              <span
                className={`text-lg font-bold tabular-nums ${
                  isDebt
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-emerald-800 dark:text-emerald-300'
                }`}
              >
                {formatMoney(transaction.amount, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-600 dark:text-slate-300">مانده فعلی حساب</span>
              <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatMoney(Math.abs(customer.balance), currency)}{' '}
                {customer.balance > 0 ? '(بدهکار)' : customer.balance < 0 ? '(بستانکار)' : '(تسویه)'}
              </span>
            </div>
          </div>

          <p className="text-center text-[11px] text-slate-500 dark:text-slate-400 pt-2">
            شناسه کامل: <span dir="ltr" className="font-mono">{transaction.id}</span>
          </p>
        </div>

        {/* Actions */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 no-print">
          <button
            type="button"
            onClick={handlePrintPdf}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl glass-btn-primary text-sm font-medium"
          >
            <Printer className="w-4 h-4" />
            <span>چاپ / ذخیره PDF</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl glass-btn text-sm font-medium"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'کپی شد' : 'کپی متن رسید'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
