import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, Banknote, CreditCard, X } from 'lucide-react';
import { findDuplicateTransaction } from '../services/ledgerService';
import type {
  AllocationInput,
  CurrencyUnit,
  Customer,
  CustomerInput,
  LedgerTransaction,
  PaymentAllocation,
  SettlementMethod,
  TransactionInput,
  TransactionType,
} from '../types';
import { LIMITS } from '../types';
import {
  formatInputWithCommas,
  formatMoney,
  formatPersianDate,
  getTodayISO,
  parseNumericInput,
  sanitizePhone,
  toLatinDigits,
} from '../utils/format';
import { GlassSelect } from './GlassSelect';

const PAYMENT_METHOD_OPTIONS: {
  key: SettlementMethod;
  label: string;
  placeholder: string;
  icon: React.ReactNode;
}[] = [
  {
    key: 'cash',
    label: 'نقدی',
    placeholder: 'مثلاً: دریافت نقدی در صندوق',
    icon: <Banknote className="w-4 h-4 shrink-0" />,
  },
  {
    key: 'card_to_card',
    label: 'کارت به کارت',
    placeholder: 'مثلاً: ۴ رقم آخر یا شماره پیگیری',
    icon: <ArrowLeftRight className="w-4 h-4 shrink-0" />,
  },
  {
    key: 'pos',
    label: 'پوز کارت',
    placeholder: 'مثلاً: رسید دستگاه کارت‌خوان',
    icon: <CreditCard className="w-4 h-4 shrink-0" />,
  },
];

// Shared responsive Frosted Glass Bottom Sheet / Modal shell
const Sheet: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, onClose, children }) => (
  <div
    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/32 dark:bg-slate-950/55 backdrop-blur-md p-0 sm:p-4 animate-glass-fade"
    onClick={onClose}
    role="dialog"
    aria-modal="true"
  >
    <div
      className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl glass-sheet p-5 sm:p-6 pb-safe animate-glass-pop"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="w-10 h-1 rounded-full bg-slate-400/50 dark:bg-slate-600 mx-auto mb-3 sm:hidden" />
      <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-900/8 dark:border-white/10">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl glass-btn"
          aria-label="بستن"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="mt-4">{children}</div>
    </div>
  </div>
);

function normalizeForDuplicate(value: string): string {
  return value.trim().replace(/\s+/g, ' ').replace(/ي/g, 'ی').replace(/ك/g, 'ک').toLowerCase();
}

function phoneDigitsOnly(value: string): string {
  return toLatinDigits(value).replace(/\D/g, '');
}

export const CustomerModal: React.FC<{
  currency: CurrencyUnit;
  editingCustomer?: Customer | null;
  existingCustomers?: Customer[];
  onClose: () => void;
  onSubmit: (input: CustomerInput) => Promise<void>;
}> = ({ currency, editingCustomer, existingCustomers = [], onClose, onSubmit }) => {
  const [name, setName] = useState(editingCustomer?.name || '');
  const [phone, setPhone] = useState(editingCustomer?.phone || '');
  const [address, setAddress] = useState(editingCustomer?.address || '');
  const [notes, setNotes] = useState(editingCustomer?.notes || '');
  const [dueDate, setDueDate] = useState(editingCustomer?.dueDate || '');
  const [openingDebtRaw, setOpeningDebtRaw] = useState('');
  const [openingType, setOpeningType] = useState<TransactionType>('debt');
  const [openingNote, setOpeningNote] = useState('');
  const [showMore, setShowMore] = useState(() =>
    Boolean(editingCustomer && (editingCustomer.dueDate || editingCustomer.address || editingCustomer.notes))
  );
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const duplicateMatches = useMemo(() => {
    const cleanName = normalizeForDuplicate(name);
    const cleanPhone = phoneDigitsOnly(phone);
    if (!cleanName && cleanPhone.length < 7) return [];
    return existingCustomers.filter((c) => {
      if (editingCustomer && c.id === editingCustomer.id) return false;
      const sameName = Boolean(cleanName) && normalizeForDuplicate(c.name) === cleanName;
      const cPhone = phoneDigitsOnly(c.phone);
      const samePhone = cleanPhone.length >= 7 && cPhone.length >= 7 && cPhone === cleanPhone;
      return sameName || samePhone;
    });
  }, [name, phone, existingCustomers, editingCustomer]);

  useEffect(() => {
    setAllowDuplicate(false);
  }, [name, phone]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('لطفاً نام مشتری را وارد کنید.');
      return;
    }

    if (duplicateMatches.length > 0 && !allowDuplicate) {
      setAllowDuplicate(true);
      return;
    }

    setSaving(true);
    try {
      const openingDebt = editingCustomer ? 0 : parseNumericInput(openingDebtRaw);
      await onSubmit({
        name: name.trim().slice(0, LIMITS.CUSTOMER_NAME_MAX),
        phone: sanitizePhone(phone),
        address: address.trim().slice(0, LIMITS.ADDRESS_MAX),
        notes: notes.trim().slice(0, LIMITS.NOTES_MAX),
        dueDate: dueDate.trim(),
        openingDebt: openingDebt > 0 ? openingDebt : undefined,
        openingType: openingDebt > 0 ? openingType : undefined,
        openingNote: openingNote.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره اطلاعات مشتری');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full min-h-[44px] rounded-xl glass-input px-3.5 py-2 text-sm placeholder:text-slate-400';

  return (
    <Sheet
      title={editingCustomer ? 'ویرایش مشخصات مشتری' : 'ثبت مشتری جدید'}
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <p className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {error}
          </p>
        )}

        {duplicateMatches.length > 0 && (
          <div className="rounded-xl border border-amber-300/80 dark:border-amber-500/40 bg-amber-50/85 dark:bg-amber-950/40 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1">
              <p className="font-semibold">هشدار: مشتری مشابه در دفتر حساب وجود دارد</p>
              <p className="leading-relaxed">
                {duplicateMatches
                  .slice(0, 2)
                  .map((m) => (m.phone ? `${m.name} (${m.phone})` : m.name))
                  .join('، ')}
              </p>
              {allowDuplicate && (
                <p className="text-[11px] opacity-90">
                  اگر مطمئن هستید این شخص مشتری دیگری است، روی «ثبت با وجود تشابه» بزنید.
                </p>
              )}
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="cust-name" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            نام و نام خانوادگی *
          </label>
          <input
            id="cust-name"
            type="text"
            required
            autoFocus
            maxLength={LIMITS.CUSTOMER_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="مثلاً: رضا کریمی"
            className={inputClass}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="cust-phone" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            شماره تماس (اختیاری)
          </label>
          <input
            id="cust-phone"
            type="tel"
            dir="ltr"
            maxLength={LIMITS.PHONE_MAX}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="09123456789"
            className={`${inputClass} text-right tabular-nums`}
          />
        </div>

        {!editingCustomer && (
          <div className="pt-3 border-t border-slate-900/8 dark:border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="cust-opening" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                بدهی اولیه ({currency}) — اختیاری
              </label>
              <div className="inline-flex p-0.5 rounded-xl bg-slate-900/8 dark:bg-white/8 border border-white/45 dark:border-white/12">
                <button
                  type="button"
                  onClick={() => setOpeningType('debt')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-all ${
                    openingType === 'debt'
                      ? 'bg-rose-500/85 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  بدهکار
                </button>
                <button
                  type="button"
                  onClick={() => setOpeningType('payment')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-all ${
                    openingType === 'payment'
                      ? 'bg-emerald-600/90 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  بستانکار
                </button>
              </div>
            </div>
            <input
              id="cust-opening"
              type="text"
              inputMode="numeric"
              dir="ltr"
              value={openingDebtRaw}
              onChange={(e) => setOpeningDebtRaw(formatInputWithCommas(e.target.value))}
              placeholder="0"
              className={`${inputClass} text-right tabular-nums`}
            />
            {parseNumericInput(openingDebtRaw) > 0 && (
              <div className="space-y-1.5">
                <label htmlFor="cust-opening-note" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  دلیل / توضیح
                </label>
                <input
                  id="cust-opening-note"
                  type="text"
                  maxLength={LIMITS.TX_DESC_MAX}
                  value={openingNote}
                  onChange={(e) => setOpeningNote(e.target.value)}
                  placeholder="مثلاً: انتقال از دفتر کاغذی"
                  className={inputClass}
                />
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowMore((prev) => !prev)}
          className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline"
        >
          {showMore ? 'بستن اطلاعات تکمیلی' : '+ اطلاعات بیشتر (سررسید، آدرس، یادداشت)'}
        </button>

        {showMore && (
          <div className="space-y-3.5 pt-2 border-t border-slate-900/8 dark:border-white/10">
            <div className="space-y-1.5">
              <label htmlFor="cust-due" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                تاریخ سررسید (اختیاری)
              </label>
              <input
                id="cust-due"
                type="date"
                dir="ltr"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={inputClass}
              />
              {dueDate && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                  معادل شمسی: {formatPersianDate(dueDate)}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cust-address" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                آدرس (اختیاری)
              </label>
              <input
                id="cust-address"
                type="text"
                maxLength={LIMITS.ADDRESS_MAX}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="مثلاً: کوچه سوم، پلاک ۱۲"
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cust-notes" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                یادداشت (اختیاری)
              </label>
              <textarea
                id="cust-notes"
                rows={2}
                maxLength={LIMITS.NOTES_MAX}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl glass-input px-3.5 py-2 text-sm placeholder:text-slate-400"
              />
            </div>
          </div>
        )}

        <div className="flex items-center gap-2.5 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 min-h-[46px] rounded-xl glass-btn-primary disabled:opacity-60 text-sm font-medium"
          >
            {saving
              ? 'در حال ذخیره...'
              : duplicateMatches.length > 0 && allowDuplicate
                ? 'ثبت با وجود تشابه'
                : editingCustomer
                  ? 'ذخیره تغییرات'
                  : 'ثبت مشتری'}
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
    </Sheet>
  );
};

export const TransactionModal: React.FC<{
  uid?: string;
  customers: Customer[];
  initialCustomer?: Customer | null;
  initialType?: TransactionType;
  currency: CurrencyUnit;
  customerTransactions?: LedgerTransaction[];
  customerAllocations?: PaymentAllocation[];
  onClose: () => void;
  onSubmit: (customer: Customer, input: TransactionInput, nextDueDate?: string) => Promise<void>;
}> = ({
  uid,
  customers,
  initialCustomer,
  initialType = 'debt',
  currency,
  customerTransactions = [],
  customerAllocations = [],
  onClose,
  onSubmit,
}) => {
  const [selectedId, setSelectedId] = useState(
    initialCustomer?.id || customers[0]?.id || ''
  );
  const [type, setType] = useState<TransactionType>(initialType);
  const [paymentMethod, setPaymentMethod] = useState<SettlementMethod>('cash');
  const [amountRaw, setAmountRaw] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [nextDueDate, setNextDueDate] = useState(initialCustomer?.dueDate || '');
  const [allocMap, setAllocMap] = useState<Record<string, string>>({});
  const [showAllocations, setShowAllocations] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [duplicateTx, setDuplicateTx] = useState<LedgerTransaction | null>(null);
  const [checkingDuplicate, setCheckingDuplicate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Stable per-form-session idempotency key prevents accidental double-charge on retry/double-tap
  const idempotencyKeyRef = useRef<string>(
    `m-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  );

  const activeCustomer = customers.find((c) => c.id === selectedId) || initialCustomer || null;

  useEffect(() => {
    if (activeCustomer) {
      setNextDueDate(activeCustomer.dueDate || '');
    }
  }, [activeCustomer]);

  useEffect(() => {
    setDuplicateTx(null);
  }, [selectedId, type, amountRaw, date]);

  // Compute open (unpaid/partially paid) debts for allocation when customer ledger is available
  const openDebts = React.useMemo(() => {
    if (!initialCustomer || initialCustomer.id !== activeCustomer?.id) return [];
    const allocatedByDebt = new Map<string, number>();
    for (const a of customerAllocations) {
      allocatedByDebt.set(a.debtTransactionId, (allocatedByDebt.get(a.debtTransactionId) || 0) + a.amount);
    }
    return customerTransactions
      .filter((t) => t.type === 'debt' && t.status !== 'reversed' && t.entryKind !== 'reversal')
      .map((t) => {
        const allocated = allocatedByDebt.get(t.id) || 0;
        return { tx: t, remaining: Math.max(0, t.amount - allocated) };
      })
      .filter((item) => item.remaining > 0)
      .sort((a, b) => a.tx.date.localeCompare(b.tx.date));
  }, [initialCustomer, activeCustomer, customerTransactions, customerAllocations]);

  const numericAmount = parseNumericInput(amountRaw);
  const presetAmounts =
    currency === 'تومان'
      ? [50_000, 100_000, 250_000, 500_000]
      : [500_000, 1_000_000, 2_500_000, 5_000_000];

  const activeMethodOption = PAYMENT_METHOD_OPTIONS.find((m) => m.key === paymentMethod);

  const totalAllocatedInput = Object.values(allocMap).reduce(
    (sum, raw) => sum + parseNumericInput(raw),
    0
  );

  const handleAutoAllocateFIFO = () => {
    if (numericAmount <= 0 || openDebts.length === 0) return;
    let remainingPay = numericAmount;
    const next: Record<string, string> = {};
    for (const item of openDebts) {
      if (remainingPay <= 0) break;
      const take = Math.min(remainingPay, item.remaining);
      if (take > 0) {
        next[item.tx.id] = take.toLocaleString('en-US');
        remainingPay -= take;
      }
    }
    setAllocMap(next);
    setShowAllocations(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!activeCustomer) {
      setError('لطفاً مشتری را انتخاب کنید.');
      return;
    }
    if (numericAmount <= 0) {
      setError('مبلغ باید بزرگ‌تر از صفر باشد.');
      return;
    }
    if (numericAmount > LIMITS.AMOUNT_MAX) {
      setError('مبلغ وارد شده از حد مجاز بیشتر است.');
      return;
    }

    const allocations: AllocationInput[] = [];
    if (type === 'payment' && openDebts.length > 0) {
      if (totalAllocatedInput > numericAmount) {
        setError('مجموع مبالغ تخصیص‌یافته نمی‌تواند از مبلغ پرداخت بیشتر باشد.');
        return;
      }
      for (const item of openDebts) {
        const val = parseNumericInput(allocMap[item.tx.id] || '');
        if (val > 0) {
          if (val > item.remaining) {
            setError('مبلغ تخصیص به یک بدهی از مانده همان بدهی بیشتر است.');
            return;
          }
          allocations.push({ debtTransactionId: item.tx.id, amount: val });
        }
      }
    }

    // Warn before accidentally registering an identical transaction on the same day
    if (!duplicateTx) {
      const loaded =
        activeCustomer.id === initialCustomer?.id ? customerTransactions : undefined;
      if (uid) {
        setCheckingDuplicate(true);
        try {
          const found = await findDuplicateTransaction(
            uid,
            activeCustomer.id,
            type,
            numericAmount,
            date,
            loaded
          );
          if (found) {
            setDuplicateTx(found);
            return;
          }
        } finally {
          setCheckingDuplicate(false);
        }
      } else if (loaded && loaded.length > 0) {
        const found = loaded.find(
          (t) =>
            t.customerId === activeCustomer.id &&
            t.type === type &&
            t.amount === Math.round(numericAmount) &&
            t.date === date &&
            t.status !== 'reversed' &&
            t.entryKind !== 'reversal'
        );
        if (found) {
          setDuplicateTx(found);
          return;
        }
      }
    }

    setSaving(true);
    try {
      await onSubmit(
        activeCustomer,
        {
          type,
          paymentMethod: type === 'payment' ? paymentMethod : 'none',
          amount: numericAmount,
          description: description.trim().slice(0, LIMITS.TX_DESC_MAX),
          date,
          allocations: allocations.length > 0 ? allocations : undefined,
          idempotencyKey: idempotencyKeyRef.current,
        },
        nextDueDate
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ثبت تراکنش');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full min-h-[44px] rounded-xl glass-input px-3.5 py-2 text-sm placeholder:text-slate-400';

  return (
    <Sheet title="ثبت نسیه یا تسویه حساب" onClose={onClose}>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <p className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {error}
          </p>
        )}

        {duplicateTx && (
          <div className="rounded-xl border border-amber-300/80 dark:border-amber-500/40 bg-amber-50/85 dark:bg-amber-950/40 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1">
              <p className="font-semibold">هشدار ثبت تکراری</p>
              <p className="leading-relaxed tabular-nums">
                یک {duplicateTx.type === 'debt' ? 'بدهی' : 'پرداخت'} مشابه به مبلغ{' '}
                {formatMoney(duplicateTx.amount, currency)} در تاریخ{' '}
                {formatPersianDate(duplicateTx.date)}
                {duplicateTx.description ? ` (${duplicateTx.description})` : ''} قبلاً ثبت شده است.
              </p>
              <p className="text-[11px] opacity-90">
                اگر واقعاً تراکنش جدیدی است، روی «تأیید و ثبت مجدد» بزنید.
              </p>
            </div>
          </div>
        )}

        {/* Glass Segmented Type Selector */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-900/8 dark:bg-white/8 border border-white/45 dark:border-white/12 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setType('debt')}
            className={`min-h-[42px] rounded-xl text-sm font-semibold transition-all duration-150 active:scale-[0.97] ${
              type === 'debt'
                ? 'glass-btn-danger'
                : 'text-slate-700 dark:text-slate-300 hover:bg-white/35 dark:hover:bg-white/8'
            }`}
          >
            نسیه (افزایش بدهی)
          </button>
          <button
            type="button"
            onClick={() => setType('payment')}
            className={`min-h-[42px] rounded-xl text-sm font-semibold transition-all duration-150 active:scale-[0.97] ${
              type === 'payment'
                ? 'glass-btn-primary'
                : 'text-slate-700 dark:text-slate-300 hover:bg-white/35 dark:hover:bg-white/8'
            }`}
          >
            تسویه (دریافت وجه)
          </button>
        </div>

        {/* Settlement Method Selector (Cash / Card-to-Card / POS) */}
        {type === 'payment' && (
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              روش تسویه حساب
            </span>
            <div className="grid grid-cols-3 gap-2">
              {PAYMENT_METHOD_OPTIONS.map((opt) => {
                const active = paymentMethod === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setPaymentMethod(opt.key)}
                    className={`min-h-[56px] px-2 py-2 rounded-xl border flex flex-col items-center justify-center gap-1 text-xs font-semibold transition-all duration-150 active:scale-[0.96] whitespace-nowrap backdrop-blur-md ${
                      active
                        ? 'glass-nav-item-active'
                        : 'bg-white/32 dark:bg-white/6 border-white/60 dark:border-white/14 text-slate-700 dark:text-slate-200 hover:bg-white/50 dark:hover:bg-white/12'
                    }`}
                  >
                    {opt.icon}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Custom Frosted Glass Customer Selector when not locked */}
        {!initialCustomer && (
          <div className="space-y-1.5 relative z-30">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              انتخاب مشتری
            </span>
            <GlassSelect<string>
              value={selectedId}
              onChange={setSelectedId}
              ariaLabel="انتخاب مشتری"
              options={customers.map((c) => ({
                value: c.id,
                label: c.name,
                sublabel: `مانده: ${formatMoney(c.balance, currency)}`,
              }))}
            />
          </div>
        )}

        {/* Amount Input */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="tx-amount" className="font-medium text-slate-600 dark:text-slate-300">
              مبلغ ({currency}) *
            </label>
            {activeCustomer && type === 'payment' && activeCustomer.balance > 0 && (
              <button
                type="button"
                onClick={() => setAmountRaw(activeCustomer.balance.toLocaleString('en-US'))}
                className="text-emerald-700 dark:text-emerald-400 font-medium hover:underline tabular-nums"
              >
                تسویه کامل ({formatMoney(activeCustomer.balance)})
              </button>
            )}
          </div>
          <input
            id="tx-amount"
            type="text"
            inputMode="numeric"
            dir="ltr"
            required
            autoFocus
            value={amountRaw}
            onChange={(e) => setAmountRaw(formatInputWithCommas(e.target.value))}
            placeholder="0"
            className="w-full min-h-[50px] rounded-xl glass-input px-3.5 py-2 text-lg font-bold text-right tabular-nums placeholder:text-slate-400"
          />
          {numericAmount > 0 && (
            <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              معادل: {formatMoney(numericAmount, currency)}
            </p>
          )}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {presetAmounts.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setAmountRaw((numericAmount + val).toLocaleString('en-US'))}
                className="px-2.5 py-1.5 text-xs rounded-lg glass-btn tabular-nums"
              >
                + {formatMoney(val)}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="tx-desc" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            دلیل / شرح {type === 'debt' ? 'بدهی' : 'پرداخت'} (اختیاری)
          </label>
          <input
            id="tx-desc"
            type="text"
            maxLength={LIMITS.TX_DESC_MAX}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={
              type === 'debt'
                ? 'مثلاً: خرید برنج و روغن'
                : activeMethodOption?.placeholder || 'شرح پرداخت'
            }
            className={inputClass}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="tx-date" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            تاریخ {type === 'debt' ? 'بدهی' : 'پرداخت'}
          </label>
          <input
            id="tx-date"
            type="date"
            dir="ltr"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputClass}
          />
          {date && (
            <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              معادل شمسی: {formatPersianDate(date)}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowMoreOptions((prev) => !prev)}
          className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline"
        >
          {showMoreOptions ? 'بستن گزینه‌های بیشتر' : '+ تاریخ سررسید / گزینه‌های بیشتر'}
        </button>

        {showMoreOptions && (
          <div className="space-y-3 pt-2 border-t border-slate-900/8 dark:border-white/10">
            <div className="space-y-1.5">
              <label htmlFor="tx-due" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                بروزرسانی تاریخ سررسید (اختیاری)
              </label>
              <input
                id="tx-due"
                type="date"
                dir="ltr"
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
                className={inputClass}
              />
              {nextDueDate && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                  معادل شمسی: {formatPersianDate(nextDueDate)}
                </p>
              )}
            </div>

            {type === 'payment' && openDebts.length > 0 && (
              <div className="rounded-2xl bg-white/30 dark:bg-white/6 border border-white/55 dark:border-white/14 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowAllocations((prev) => !prev)}
                    className="text-xs font-semibold text-slate-800 dark:text-slate-100 hover:text-emerald-700 dark:hover:text-emerald-300"
                  >
                    {showAllocations
                      ? 'بستن تخصیص به بدهی‌ها'
                      : `تخصیص به بدهی‌های باز (${new Intl.NumberFormat('fa-IR').format(openDebts.length)})`}
                  </button>
                  <button
                    type="button"
                    disabled={numericAmount <= 0}
                    onClick={handleAutoAllocateFIFO}
                    className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:underline disabled:opacity-45"
                  >
                    تخصیص خودکار
                  </button>
                </div>

                {showAllocations && (
                  <div className="space-y-2 pt-2 border-t border-slate-900/10 dark:border-white/10 max-h-44 overflow-y-auto">
                    {openDebts.map(({ tx, remaining }) => (
                      <div key={tx.id} className="flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-white truncate">
                            {tx.description || 'بدهی'}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                            مانده: {formatMoney(remaining, currency)}
                          </p>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          placeholder="0"
                          value={allocMap[tx.id] || ''}
                          onChange={(e) =>
                            setAllocMap((prev) => ({
                              ...prev,
                              [tx.id]: formatInputWithCommas(e.target.value),
                            }))
                          }
                          className="w-28 min-h-[36px] rounded-lg glass-input px-2.5 py-1 text-xs text-right tabular-nums shrink-0"
                        />
                      </div>
                    ))}
                    {totalAllocatedInput > 0 && (
                      <p className="text-[11px] text-slate-700 dark:text-slate-200 tabular-nums pt-1">
                        جمع تخصیص: {formatMoney(totalAllocatedInput, currency)} از {formatMoney(numericAmount, currency)}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-2.5 pt-2">
          <button
            type="submit"
            disabled={saving || checkingDuplicate}
            className={`flex-1 min-h-[46px] rounded-xl text-sm font-medium disabled:opacity-60 ${
              type === 'debt' ? 'glass-btn-danger' : 'glass-btn-primary'
            }`}
          >
            {saving
              ? 'در حال ثبت...'
              : checkingDuplicate
                ? 'در حال بررسی...'
                : duplicateTx
                  ? 'تأیید و ثبت مجدد'
                  : type === 'debt'
                    ? 'ثبت نسیه'
                    : `ثبت تسویه (${activeMethodOption?.label || 'نقدی'})`}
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
    </Sheet>
  );
};

export const ConfirmModal: React.FC<{
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}> = ({ title, message, confirmLabel, onConfirm, onClose }) => {
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title={title} onClose={onClose}>
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{message}</p>
      <div className="mt-6 flex items-center gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleConfirm()}
          className="flex-1 min-h-[44px] rounded-xl glass-btn-danger disabled:opacity-60 text-sm font-medium"
        >
          {busy ? 'در حال انجام...' : confirmLabel}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] px-5 rounded-xl glass-btn text-sm font-medium"
        >
          انصراف
        </button>
      </div>
    </Sheet>
  );
};
