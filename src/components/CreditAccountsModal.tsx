import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Loader2,
  MessageCircle,
  MessageSquare,
  Phone,
  PhoneCall,
  PlusCircle,
  Search,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  PAYMENT_METHOD_OPTIONS,
  SCHEMA_LIMITS,
  getPaymentMethodLabel,
  type ActivityAlert,
  type CreditEntryType,
  type CreditLedgerEntry,
  type CustomerRecord,
  type PaymentMethod,
  type ShopSettings,
} from '../types/gamenet';
import { formatToman, getJalaliStamp, toEnglishDigits } from '../utils/jalali';
import {
  buildDebtReminderMessage,
  buildSmsShareUrl,
  buildWhatsAppShareUrl,
} from '../utils/messaging';
import { getContrastTextColor } from '../utils/theme';

export interface CreditAccountsModalProps {
  open: boolean;
  onClose: () => void;
  settings: ShopSettings;
  customers: CustomerRecord[];
  creditLedger: CreditLedgerEntry[];
  alerts: ActivityAlert[];
  onCreateCustomer: (params: {
    name: string;
    phone: string;
    parentPhone: string;
    initialType: 'none' | 'charge' | 'credit';
    initialAmount: number;
    note: string;
    requestToken: string;
  }) => Promise<{ ok: boolean; error?: string; customerId?: string }>;
  onRecordMovement: (params: {
    customerId: string;
    type: Extract<CreditEntryType, 'charge' | 'credit'>;
    amount: number;
    note: string;
    requestToken: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onConfirmParentDeposit: (params: {
    customerId: string;
    amount: number;
    callerPhone: string;
    paymentMethod: PaymentMethod;
    posRef: string;
    note: string;
    recordInRevenue: boolean;
    requestToken: string;
  }) => Promise<{ ok: boolean; error?: string; balanceAfter?: number }>;
}

type BalanceFilter = 'all' | 'debt' | 'settled' | 'credit';
type ActiveDrawer = { customerId: string; mode: 'deposit' | 'adjust' } | null;

function makeRequestToken(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function parseMoneyInput(raw: string): number {
  const digits = toEnglishDigits(raw || '').replace(/[^\d]/g, '');
  if (!digits) return 0;
  return Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, Number(digits) || 0));
}

function formatBalanceText(balance: number): string {
  if (balance < 0) return `بدهکار ${formatToman(Math.abs(balance))} تومان`;
  if (balance > 0) return `اعتبار +${formatToman(balance)} تومان`;
  return 'تسویه‌شده';
}

export const CreditAccountsModal: React.FC<CreditAccountsModalProps> = ({
  open,
  onClose,
  settings,
  customers,
  creditLedger,
  alerts,
  onCreateCustomer,
  onRecordMovement,
  onConfirmParentDeposit,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<BalanceFilter>('all');
  const [showNewForm, setShowNewForm] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  // New customer form state
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newParentPhone, setNewParentPhone] = useState('');
  const [newInitialType, setNewInitialType] = useState<'none' | 'charge' | 'credit'>('none');
  const [newInitialAmount, setNewInitialAmount] = useState('');
  const [newNote, setNewNote] = useState('');
  const [newError, setNewError] = useState('');
  const [newSubmitting, setNewSubmitting] = useState(false);
  const [newToken, setNewToken] = useState<string>(makeRequestToken);

  // Inline drawer state (deposit confirmation or manual charge/credit)
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>(null);
  const [expandedHistory, setExpandedHistory] = useState<Record<string, boolean>>({});

  // Parent deposit form state
  const [depAmount, setDepAmount] = useState('');
  const [depCallerPhone, setDepCallerPhone] = useState('');
  const [depMethod, setDepMethod] = useState<PaymentMethod>('cash');
  const [depPosRef, setDepPosRef] = useState('');
  const [depNote, setDepNote] = useState('');
  const [depRecordRevenue, setDepRecordRevenue] = useState(true);
  const [depToken, setDepToken] = useState<string>(makeRequestToken);
  const [depSubmitting, setDepSubmitting] = useState(false);
  const [depError, setDepError] = useState('');
  const [depConfirmed, setDepConfirmed] = useState<{
    amount: number;
    balanceAfter: number;
  } | null>(null);

  // Manual charge / credit form state
  const [adjType, setAdjType] = useState<Extract<CreditEntryType, 'charge' | 'credit'>>('charge');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjNote, setAdjNote] = useState('');
  const [adjToken, setAdjToken] = useState<string>(makeRequestToken);
  const [adjSubmitting, setAdjSubmitting] = useState(false);
  const [adjError, setAdjError] = useState('');
  const [adjSuccessMsg, setAdjSuccessMsg] = useState('');

  const anyBusy = newSubmitting || depSubmitting || adjSubmitting;
  const accent = settings.themeColor || '#10b981';
  const accentText = getContrastTextColor(accent);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !anyBusy) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, anyBusy, onClose]);

  const summary = useMemo(() => {
    let totalDebt = 0;
    let totalCredit = 0;
    let debtorsCount = 0;
    for (const c of customers) {
      const bal = Math.round(Number(c.accountBalance) || 0);
      if (bal < 0) {
        totalDebt += Math.abs(bal);
        debtorsCount += 1;
      } else if (bal > 0) {
        totalCredit += bal;
      }
    }
    return { totalDebt, totalCredit, debtorsCount };
  }, [customers]);

  const ledgerByCustomer = useMemo(() => {
    const map = new Map<string, CreditLedgerEntry[]>();
    for (const entry of creditLedger) {
      const list = map.get(entry.customerId);
      if (list) list.push(entry);
      else map.set(entry.customerId, [entry]);
    }
    return map;
  }, [creditLedger]);

  const creditAlerts = useMemo(
    () => alerts.filter((a) => a.category === 'credit').slice(0, 30),
    [alerts],
  );

  const filteredCustomers = useMemo(() => {
    const q = toEnglishDigits(search).trim().toLowerCase();
    const list = customers.filter((c) => {
      const bal = Math.round(Number(c.accountBalance) || 0);
      if (filter === 'debt' && bal >= 0) return false;
      if (filter === 'settled' && bal !== 0) return false;
      if (filter === 'credit' && bal <= 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        toEnglishDigits(c.phone || '').toLowerCase().includes(q) ||
        toEnglishDigits(c.parentPhone || '').toLowerCase().includes(q)
      );
    });
    list.sort((a, b) => {
      const ba = Math.round(Number(a.accountBalance) || 0);
      const bb = Math.round(Number(b.accountBalance) || 0);
      // Indebted first (most negative first), then positive credit (largest first), then settled
      const rank = (v: number) => (v < 0 ? 0 : v > 0 ? 1 : 2);
      const ra = rank(ba);
      const rb = rank(bb);
      if (ra !== rb) return ra - rb;
      if (ra === 0) return ba - bb;
      if (ra === 1) return bb - ba;
      return a.name.localeCompare(b.name, 'fa');
    });
    return list;
  }, [customers, filter, search]);

  if (!open) return null;

  const openDepositDrawer = (c: CustomerRecord) => {
    if (activeDrawer?.customerId === c.id && activeDrawer.mode === 'deposit') {
      setActiveDrawer(null);
      return;
    }
    const bal = Math.round(Number(c.accountBalance) || 0);
    setActiveDrawer({ customerId: c.id, mode: 'deposit' });
    setDepAmount(bal < 0 ? String(Math.abs(bal)) : '');
    setDepCallerPhone(c.parentPhone || '');
    setDepMethod('cash');
    setDepPosRef('');
    setDepNote('');
    setDepRecordRevenue(true);
    setDepToken(makeRequestToken());
    setDepError('');
    setDepConfirmed(null);
    setDepSubmitting(false);
  };

  const openAdjustDrawer = (c: CustomerRecord) => {
    if (activeDrawer?.customerId === c.id && activeDrawer.mode === 'adjust') {
      setActiveDrawer(null);
      return;
    }
    setActiveDrawer({ customerId: c.id, mode: 'adjust' });
    setAdjType('charge');
    setAdjAmount('');
    setAdjNote('');
    setAdjToken(makeRequestToken());
    setAdjError('');
    setAdjSuccessMsg('');
    setAdjSubmitting(false);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newSubmitting) return;
    setNewError('');
    const cleanName = newName.trim();
    const cleanPhone = toEnglishDigits(newPhone).trim();
    const cleanParent = toEnglishDigits(newParentPhone).trim();
    const parsedInitial = parseMoneyInput(newInitialAmount);

    if (!cleanName) {
      setNewError('نام مشتری را وارد کنید.');
      return;
    }
    if (cleanPhone.length < SCHEMA_LIMITS.PHONE_MIN) {
      setNewError('شماره تلفن معتبر (حداقل ۴ رقم) وارد کنید.');
      return;
    }
    if (newInitialType !== 'none' && parsedInitial <= 0) {
      setNewError('مبلغ اولیه معتبر (بیشتر از صفر) وارد کنید.');
      return;
    }

    setNewSubmitting(true);
    try {
      const res = await onCreateCustomer({
        name: cleanName.slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX),
        phone: cleanPhone.slice(0, SCHEMA_LIMITS.PHONE_MAX),
        parentPhone: cleanParent.slice(0, SCHEMA_LIMITS.PHONE_MAX),
        initialType: newInitialType,
        initialAmount: newInitialType === 'none' ? 0 : parsedInitial,
        note: newNote.trim().slice(0, SCHEMA_LIMITS.ALERT_DETAILS_MAX),
        requestToken: newToken,
      });
      if (!res.ok) {
        setNewError(res.error || 'خطا در ثبت مشتری جدید.');
        return;
      }
      setNewName('');
      setNewPhone('');
      setNewParentPhone('');
      setNewInitialType('none');
      setNewInitialAmount('');
      setNewNote('');
      setNewToken(makeRequestToken());
      setShowNewForm(false);
    } finally {
      setNewSubmitting(false);
    }
  };

  const handleDepositSubmit = async (e: React.FormEvent, customer: CustomerRecord) => {
    e.preventDefault();
    if (depSubmitting || depConfirmed) return;
    setDepError('');
    const amount = parseMoneyInput(depAmount);
    if (amount <= 0) {
      setDepError('مبلغ واریزی باید بیشتر از صفر باشد.');
      return;
    }
    setDepSubmitting(true);
    try {
      const res = await onConfirmParentDeposit({
        customerId: customer.id,
        amount,
        callerPhone: toEnglishDigits(depCallerPhone).trim().slice(0, SCHEMA_LIMITS.PHONE_MAX),
        paymentMethod: depMethod,
        posRef: toEnglishDigits(depPosRef).trim().slice(0, SCHEMA_LIMITS.POS_REF_MAX),
        note: depNote.trim().slice(0, SCHEMA_LIMITS.ALERT_DETAILS_MAX),
        recordInRevenue: depRecordRevenue,
        requestToken: depToken,
      });
      if (!res.ok) {
        setDepError(res.error || 'ثبت واریز انجام نشد. لطفاً دوباره بررسی کنید.');
        return;
      }
      const prevBal = Math.round(Number(customer.accountBalance) || 0);
      setDepConfirmed({
        amount,
        balanceAfter: res.balanceAfter ?? prevBal + amount,
      });
    } finally {
      setDepSubmitting(false);
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent, customer: CustomerRecord) => {
    e.preventDefault();
    if (adjSubmitting) return;
    setAdjError('');
    setAdjSuccessMsg('');
    const amount = parseMoneyInput(adjAmount);
    if (amount <= 0) {
      setAdjError('مبلغ باید بیشتر از صفر باشد.');
      return;
    }
    setAdjSubmitting(true);
    try {
      const res = await onRecordMovement({
        customerId: customer.id,
        type: adjType,
        amount,
        note: adjNote.trim().slice(0, SCHEMA_LIMITS.ALERT_DETAILS_MAX),
        requestToken: adjToken,
      });
      if (!res.ok) {
        setAdjError(res.error || 'خطا در ثبت تراکنش حساب.');
        return;
      }
      setAdjSuccessMsg(
        adjType === 'charge'
          ? `بدهی ${formatToman(amount)} تومان ثبت شد.`
          : `اعتبار ${formatToman(amount)} تومان ثبت شد.`,
      );
      setAdjAmount('');
      setAdjNote('');
      setAdjToken(makeRequestToken());
    } finally {
      setAdjSubmitting(false);
    }
  };

  const todayStamp = getJalaliStamp(new Date());
  const inputCls =
    'bg-white dark:bg-black/45 border border-slate-300 dark:border-white/15 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 transition-colors';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/65 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="حساب اعتباری مشتریان"
      onClick={(e) => {
        if (e.target === e.currentTarget && !anyBusy) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[90dvh] flex flex-col rounded-3xl bg-white/95 dark:bg-[#07110c]/95 backdrop-blur-2xl border border-slate-300/80 dark:border-emerald-500/25 shadow-2xl overflow-hidden text-right">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200/80 dark:border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/20 shadow-inner"
              style={{ backgroundColor: accent, color: accentText }}
            >
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                حساب اعتباری و بدهی مشتریان
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                ثبت بدهی، اعتبار و تأیید آنی واریز توسط اولیا با تماس تلفنی
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="بستن پنجره حساب اعتباری"
            disabled={anyBusy}
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-200/75 dark:bg-white/5 hover:bg-slate-300 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 dark:bg-amber-950/25 p-2.5 sm:p-3">
              <div className="text-[10px] sm:text-xs text-amber-800 dark:text-amber-300 font-medium">
                جمع بدهی (طلب مغازه)
              </div>
              <div className="text-sm sm:text-lg font-black font-digits text-amber-900 dark:text-amber-200 mt-0.5 truncate">
                {formatToman(summary.totalDebt)}{' '}
                <span className="text-[10px] sm:text-xs font-semibold">ت</span>
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 dark:bg-emerald-950/25 p-2.5 sm:p-3">
              <div className="text-[10px] sm:text-xs text-emerald-800 dark:text-emerald-300 font-medium">
                جمع اعتبار مشتریان
              </div>
              <div className="text-sm sm:text-lg font-black font-digits text-emerald-900 dark:text-emerald-200 mt-0.5 truncate">
                {formatToman(summary.totalCredit)}{' '}
                <span className="text-[10px] sm:text-xs font-semibold">ت</span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-300/75 dark:border-white/10 bg-slate-100/80 dark:bg-white/5 p-2.5 sm:p-3">
              <div className="text-[10px] sm:text-xs text-slate-600 dark:text-slate-400 font-medium">
                تعداد بدهکاران
              </div>
              <div className="text-sm sm:text-lg font-black font-digits text-slate-900 dark:text-white mt-0.5">
                {summary.debtorsCount}{' '}
                <span className="text-[10px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                  نفر از {customers.length}
                </span>
              </div>
            </div>
          </div>

          {/* Search, Filter & Action Bar */}
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="جستجوی نام مشتری یا شماره تماس..."
                  className={`w-full pr-9 pl-3 py-2 text-xs sm:text-sm ${inputCls}`}
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewForm((v) => !v);
                    setNewError('');
                    setNewToken(makeRequestToken());
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold shadow-sm transition-opacity hover:opacity-95 cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: accent, color: accentText }}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{showNewForm ? 'بستن فرم' : 'مشتری جدید'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowNotifications((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    showNotifications
                      ? 'bg-emerald-600/20 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                      : 'bg-slate-100/90 dark:bg-white/5 border-slate-300/80 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/10'
                  }`}
                >
                  <BellRing className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>اعلان‌های واریز</span>
                  {creditAlerts.length > 0 ? (
                    <span className="font-digits px-1.5 py-0.2 rounded bg-emerald-600 text-white text-[10px] font-black leading-4">
                      {creditAlerts.length}
                    </span>
                  ) : null}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `همه (${customers.length})` },
                  { id: 'debt', label: `بدهکار (${summary.debtorsCount})` },
                  {
                    id: 'credit',
                    label: `دارای اعتبار (${customers.filter((c) => (c.accountBalance || 0) > 0).length})`,
                  },
                  {
                    id: 'settled',
                    label: `تسویه‌شده (${customers.filter((c) => (c.accountBalance || 0) === 0).length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold font-digits transition-colors cursor-pointer ${
                    filter === tab.id
                      ? 'bg-emerald-600/20 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                      : 'bg-slate-100/75 dark:bg-white/5 border-slate-300/75 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Recent Deposit Notifications Feed */}
          {showNotifications ? (
            <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/5 dark:bg-emerald-950/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  <BellRing className="w-3.5 h-3.5" />
                  <span>تاریخچه اعلان‌های واریز و حساب اعتباری</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNotifications(false)}
                  className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  بستن
                </button>
              </div>
              {creditAlerts.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400 py-2 text-center">
                  هنوز اعلانی برای واریز اولیا ثبت نشده است.
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1.5 pl-1">
                  {creditAlerts.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-xl border border-emerald-500/25 bg-white/80 dark:bg-black/35 px-3 py-2 flex items-start gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {a.actionTitle}
                        </div>
                        {a.details ? (
                          <div className="text-[11px] text-slate-600 dark:text-slate-300">
                            {a.details}
                          </div>
                        ) : null}
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-digits">
                          {a.jalaliDate} · {a.jalaliTime}
                          {a.deviceLabel ? ` · ${a.deviceLabel}` : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* New Customer Form */}
          {showNewForm ? (
            <form
              onSubmit={handleCreateSubmit}
              className="rounded-2xl border border-emerald-500/35 bg-slate-100/90 dark:bg-emerald-950/20 p-3.5 sm:p-4 space-y-3"
            >
              <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>تعریف مشتری جدید در حساب اعتباری</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="block">
                  <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    نام و نام خانوادگی *
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.CUSTOMER_NAME_MAX}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="مثلاً علی رضایی"
                    className={`w-full px-3 py-2 text-xs ${inputCls}`}
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    شماره تلفن مشتری *
                  </span>
                  <input
                    type="tel"
                    required
                    maxLength={SCHEMA_LIMITS.PHONE_MAX}
                    value={newPhone}
                    onChange={(e) => setNewPhone(toEnglishDigits(e.target.value))}
                    placeholder="09123456789"
                    className={`w-full px-3 py-2 text-xs font-digits ${inputCls}`}
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                    شماره تماس اولیا (اختیاری)
                  </span>
                  <input
                    type="tel"
                    maxLength={SCHEMA_LIMITS.PHONE_MAX}
                    value={newParentPhone}
                    onChange={(e) => setNewParentPhone(toEnglishDigits(e.target.value))}
                    placeholder="شماره پدر یا مادر"
                    className={`w-full px-3 py-2 text-xs font-digits ${inputCls}`}
                  />
                </label>
              </div>

              <div className="space-y-2">
                <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  مانده اولیه حساب
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'none', label: 'بدون مانده (۰)' },
                      { id: 'charge', label: 'بدهی اولیه' },
                      { id: 'credit', label: 'اعتبار اولیه' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setNewInitialType(opt.id)}
                      className={`py-1.5 px-2 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                        newInitialType === opt.id
                          ? opt.id === 'charge'
                            ? 'bg-amber-500/20 border-amber-500 text-amber-900 dark:text-amber-200'
                            : 'bg-emerald-600/20 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                          : 'bg-white/70 dark:bg-black/30 border-slate-300 dark:border-white/10 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {newInitialType !== 'none' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      مبلغ اولیه (تومان) *
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={newInitialAmount}
                      onChange={(e) =>
                        setNewInitialAmount(toEnglishDigits(e.target.value).replace(/[^\d]/g, ''))
                      }
                      placeholder="مثلاً 100000"
                      className={`w-full px-3 py-2 text-xs font-digits ${inputCls}`}
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      توضیح کوتاه (اختیاری)
                    </span>
                    <input
                      type="text"
                      maxLength={SCHEMA_LIMITS.ALERT_DETAILS_MAX}
                      value={newNote}
                      onChange={(e) => setNewNote(e.target.value)}
                      placeholder="مثلاً بازی فیفا / شارژ اولیه"
                      className={`w-full px-3 py-2 text-xs ${inputCls}`}
                    />
                  </label>
                </div>
              ) : null}

              {newError ? (
                <div className="text-xs text-red-700 dark:text-red-400 bg-red-500/15 border border-red-500/35 rounded-xl px-3 py-2">
                  {newError}
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={newSubmitting}
                  onClick={() => setShowNewForm(false)}
                  className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={newSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: accent, color: accentText }}
                >
                  {newSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  <span>ذخیره مشتری</span>
                </button>
              </div>
            </form>
          ) : null}

          {/* Customer Accounts List */}
          {filteredCustomers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 py-10 px-4 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="text-sm font-bold text-slate-700 dark:text-slate-300">
                {customers.length === 0
                  ? 'هنوز مشتری‌ای در سیستم ثبت نشده است'
                  : 'مشتری‌ای با این فیلتر یا جستجو پیدا نشد'}
              </div>
              {customers.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  روی دکمه «مشتری جدید» کلیک کنید یا هنگام تسویه به صورت بدهکار، حساب مشتری به‌طور خودکار ایجاد می‌شود.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredCustomers.map((c) => {
                const bal = Math.round(Number(c.accountBalance) || 0);
                const entries = ledgerByCustomer.get(c.id) ?? [];
                const isDepositOpen =
                  activeDrawer?.customerId === c.id && activeDrawer.mode === 'deposit';
                const isAdjustOpen =
                  activeDrawer?.customerId === c.id && activeDrawer.mode === 'adjust';
                const isHistoryOpen = Boolean(expandedHistory[c.id]);

                const reminderPhone = c.parentPhone || c.phone || '';
                const reminderText =
                  bal < 0
                    ? buildDebtReminderMessage({
                        firstName: c.name,
                        amount: Math.abs(bal),
                        jalaliDate: todayStamp.jalaliDate,
                        note: 'حساب اعتباری',
                      })
                    : '';

                const previewDepositAmt = parseMoneyInput(depAmount);
                const previewAfterDeposit = bal + previewDepositAmt;
                const previewAdjAmt = parseMoneyInput(adjAmount);
                const previewAfterAdj =
                  adjType === 'charge' ? bal - previewAdjAmt : bal + previewAdjAmt;

                return (
                  <div
                    key={c.id}
                    className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 transition-colors ${
                      bal < 0
                        ? 'border-amber-500/35 bg-amber-500/[0.04] dark:bg-[#131108]/80'
                        : bal > 0
                          ? 'border-emerald-500/35 bg-emerald-500/[0.04] dark:bg-[#08160f]/80'
                          : 'border-slate-300/75 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.03]'
                    }`}
                  >
                    {/* Top Row: Identity & Balance */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                          {c.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 font-digits">
                          {c.phone ? (
                            <a
                              href={`tel:${toEnglishDigits(c.phone)}`}
                              className="inline-flex items-center gap-1 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                            >
                              <Phone className="w-3 h-3" />
                              <span dir="ltr">{c.phone}</span>
                            </a>
                          ) : (
                            <span className="text-slate-400">بدون شماره</span>
                          )}
                          {c.parentPhone ? (
                            <a
                              href={`tel:${toEnglishDigits(c.parentPhone)}`}
                              className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 hover:underline"
                            >
                              <PhoneCall className="w-3 h-3" />
                              <span>اولیا:</span>
                              <span dir="ltr">{c.parentPhone}</span>
                            </a>
                          ) : null}
                        </div>
                      </div>

                      <div
                        className={`px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-black font-digits shrink-0 ${
                          bal < 0
                            ? 'bg-amber-500/15 border-amber-500/45 text-amber-800 dark:text-amber-200'
                            : bal > 0
                              ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-800 dark:text-emerald-200'
                              : 'bg-slate-200/75 dark:bg-white/10 border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {formatBalanceText(bal)}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <button
                        type="button"
                        onClick={() => openDepositDrawer(c)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          isDepositOpen
                            ? 'bg-emerald-600 border-emerald-500 text-white'
                            : 'bg-emerald-600/15 hover:bg-emerald-600/25 border-emerald-500/45 text-emerald-900 dark:text-emerald-200'
                        }`}
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>تأیید واریز توسط اولیا / تماس</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openAdjustDrawer(c)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          isAdjustOpen
                            ? 'bg-amber-500/25 border-amber-500 text-amber-900 dark:text-amber-100'
                            : 'bg-slate-200/70 dark:bg-white/5 hover:bg-slate-300/75 dark:hover:bg-white/10 border-slate-300/80 dark:border-white/15 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                        <span>ثبت بدهی / اعتبار</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedHistory((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300/80 dark:border-white/15 bg-slate-200/50 dark:bg-white/5 hover:bg-slate-300/70 dark:hover:bg-white/10 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer font-digits"
                      >
                        <History className="w-3.5 h-3.5" />
                        <span>سوابق ({entries.length})</span>
                        {isHistoryOpen ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>

                      {bal < 0 ? (
                        <div className="flex items-center gap-1.5 mr-auto">
                          <a
                            href={buildWhatsAppShareUrl(reminderPhone, reminderText)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="ارسال یادآوری در واتساپ"
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-[11px] font-bold text-emerald-800 dark:text-emerald-300"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">واتساپ</span>
                          </a>
                          <a
                            href={buildSmsShareUrl(reminderPhone, reminderText)}
                            title="ارسال یادآوری پیامکی"
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-[11px] font-bold text-sky-800 dark:text-sky-300"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">پیامک</span>
                          </a>
                        </div>
                      ) : null}
                    </div>

                    {/* Inline Parent Deposit Confirmation Drawer */}
                    {isDepositOpen ? (
                      <form
                        onSubmit={(e) => handleDepositSubmit(e, c)}
                        className="rounded-xl border border-emerald-500/45 bg-emerald-500/[0.08] dark:bg-emerald-950/35 p-3 sm:p-3.5 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-black text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                            <PhoneCall className="w-3.5 h-3.5" />
                            <span>تأیید واریز تلفنی اولیا — {c.name}</span>
                          </div>
                          <button
                            type="button"
                            disabled={depSubmitting}
                            onClick={() => setActiveDrawer(null)}
                            className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {depConfirmed ? (
                          <div className="space-y-2.5">
                            <div className="rounded-xl border border-emerald-500 bg-emerald-600/20 px-3 py-2.5 flex items-start gap-2">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-300 shrink-0 mt-0.5" />
                              <div className="text-xs text-emerald-950 dark:text-emerald-100 space-y-0.5">
                                <div className="font-black font-digits">
                                  واریز {formatToman(depConfirmed.amount)} تومان تأیید و ثبت شد ✓
                                </div>
                                <div className="text-[11px] font-digits">
                                  مانده جدید حساب: {formatBalanceText(depConfirmed.balanceAfter)}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const latestBal = Math.round(Number(c.accountBalance) || 0);
                                  setDepConfirmed(null);
                                  setDepAmount(latestBal < 0 ? String(Math.abs(latestBal)) : '');
                                  setDepPosRef('');
                                  setDepNote('');
                                  setDepError('');
                                  setDepToken(makeRequestToken());
                                }}
                                className="px-3 py-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/10 text-xs font-bold text-emerald-900 dark:text-emerald-200 cursor-pointer"
                              >
                                ثبت واریز جدید
                              </button>
                              <button
                                type="button"
                                onClick={() => setActiveDrawer(null)}
                                className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                بستن
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <label className="block">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                    مبلغ واریزی (تومان) *
                                  </span>
                                  {bal < 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => setDepAmount(String(Math.abs(bal)))}
                                      className="text-[10px] font-bold font-digits text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                                    >
                                      تسویه کامل ({formatToman(Math.abs(bal))} ت)
                                    </button>
                                  ) : null}
                                </div>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  required
                                  value={depAmount}
                                  onChange={(e) =>
                                    setDepAmount(
                                      toEnglishDigits(e.target.value).replace(/[^\d]/g, ''),
                                    )
                                  }
                                  placeholder="مثلاً 100000"
                                  className={`w-full px-3 py-2 text-xs font-digits ${inputCls}`}
                                />
                              </label>
                              <label className="block">
                                <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                  شماره تماس اولیا / تماس‌گیرنده
                                </span>
                                <input
                                  type="tel"
                                  maxLength={SCHEMA_LIMITS.PHONE_MAX}
                                  value={depCallerPhone}
                                  onChange={(e) =>
                                    setDepCallerPhone(toEnglishDigits(e.target.value))
                                  }
                                  placeholder="شماره پدر یا مادر (اختیاری)"
                                  className={`w-full px-3 py-2 text-xs font-digits ${inputCls}`}
                                />
                              </label>
                            </div>

                            {/* Payment Method Selector: Exact Order 1. نقدی | 2. پوز کارت | 3. کارت به کارت */}
                            <div className="space-y-1.5">
                              <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                روش واریز
                              </span>
                              <div className="grid grid-cols-3 gap-1.5" role="radiogroup">
                                {PAYMENT_METHOD_OPTIONS.map((opt) => {
                                  const active = depMethod === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      role="radio"
                                      aria-checked={active}
                                      onClick={() => setDepMethod(opt.id)}
                                      className={`py-1.5 px-2 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                                        active
                                          ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm'
                                          : 'bg-white/80 dark:bg-black/35 border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:border-emerald-500/50'
                                      }`}
                                    >
                                      {getPaymentMethodLabel(opt.id)}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {depMethod === 'card_to_card' ? (
                              <label className="block">
                                <span className="block text-[11px] font-medium text-emerald-800 dark:text-emerald-200 mb-1">
                                  ۴ رقم آخر کارت یا شماره پیگیری (اختیاری)
                                </span>
                                <input
                                  type="text"
                                  maxLength={SCHEMA_LIMITS.POS_REF_MAX}
                                  value={depPosRef}
                                  onChange={(e) => setDepPosRef(toEnglishDigits(e.target.value))}
                                  placeholder="مثلاً 4821 یا کد پیگیری"
                                  className={`w-full px-3 py-1.5 text-xs font-digits ${inputCls}`}
                                />
                              </label>
                            ) : depMethod === 'pos' ? (
                              <label className="block">
                                <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                  شماره پیگیری پوز (اختیاری)
                                </span>
                                <input
                                  type="text"
                                  maxLength={SCHEMA_LIMITS.POS_REF_MAX}
                                  value={depPosRef}
                                  onChange={(e) => setDepPosRef(toEnglishDigits(e.target.value))}
                                  placeholder="مثلاً 4821"
                                  className={`w-full px-3 py-1.5 text-xs font-digits ${inputCls}`}
                                />
                              </label>
                            ) : null}

                            <label className="block">
                              <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                توضیح کوتاه (اختیاری)
                              </span>
                              <input
                                type="text"
                                maxLength={SCHEMA_LIMITS.ALERT_DETAILS_MAX}
                                value={depNote}
                                onChange={(e) => setDepNote(e.target.value)}
                                placeholder="مثلاً تماس پدر و اعلام واریز"
                                className={`w-full px-3 py-1.5 text-xs ${inputCls}`}
                              />
                            </label>

                            <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={depRecordRevenue}
                                onChange={(e) => setDepRecordRevenue(e.target.checked)}
                                className="rounded border-emerald-500/60 text-emerald-600 focus:ring-emerald-500"
                              />
                              <span>ثبت در آمار درآمد روزانه و صندوق</span>
                            </label>

                            {previewDepositAmt > 0 ? (
                              <div className="rounded-lg bg-white/75 dark:bg-black/35 border border-emerald-500/25 px-2.5 py-1.5 text-[11px] font-digits text-slate-700 dark:text-slate-200">
                                {previewAfterDeposit === 0
                                  ? 'پس از تأیید: حساب کاملاً تسویه می‌شود (۰ تومان).'
                                  : previewAfterDeposit < 0
                                    ? `پس از تأیید: باقی‌مانده بدهی ${formatToman(Math.abs(previewAfterDeposit))} تومان خواهد بود.`
                                    : bal < 0
                                      ? `پس از تأیید: بدهی تسویه شده و ${formatToman(previewAfterDeposit)} تومان به عنوان اعتبار (طلبکار) ثبت می‌شود.`
                                      : `پس از تأیید: مجموع اعتبار به +${formatToman(previewAfterDeposit)} تومان افزایش می‌یابد.`}
                              </div>
                            ) : null}

                            {depError ? (
                              <div className="text-xs text-red-700 dark:text-red-400 bg-red-500/15 border border-red-500/35 rounded-xl px-3 py-2">
                                {depError}
                              </div>
                            ) : null}

                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={depSubmitting}
                                onClick={() => setActiveDrawer(null)}
                                className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                انصراف
                              </button>
                              <button
                                type="submit"
                                disabled={depSubmitting || previewDepositAmt <= 0}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {depSubmitting ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                                <span>تأیید و کسر از حساب</span>
                              </button>
                            </div>
                          </>
                        )}
                      </form>
                    ) : null}

                    {/* Inline Manual Charge / Credit Drawer */}
                    {isAdjustOpen ? (
                      <form
                        onSubmit={(e) => handleAdjustSubmit(e, c)}
                        className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-black/35 p-3 sm:p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-slate-900 dark:text-white">
                            ثبت دستی بدهی یا اعتبار — {c.name}
                          </span>
                          <button
                            type="button"
                            disabled={adjSubmitting}
                            onClick={() => setActiveDrawer(null)}
                            className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setAdjType('charge')}
                            className={`py-1.5 px-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                              adjType === 'charge'
                                ? 'bg-amber-500/20 border-amber-500 text-amber-900 dark:text-amber-200'
                                : 'bg-slate-100 dark:bg-white/5 border-slate-300 dark:border-white/10 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            ثبت بدهی (نسیه)
                          </button>
                          <button
                            type="button"
                            onClick={() => setAdjType('credit')}
                            className={`py-1.5 px-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                              adjType === 'credit'
                                ? 'bg-emerald-600/20 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                                : 'bg-slate-100 dark:bg-white/5 border-slate-300 dark:border-white/10 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            افزایش اعتبار / شارژ
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            required
                            value={adjAmount}
                            onChange={(e) =>
                              setAdjAmount(toEnglishDigits(e.target.value).replace(/[^\d]/g, ''))
                            }
                            placeholder="مبلغ به تومان (مثلاً 100000)"
                            className={`w-full px-3 py-2 text-xs font-digits ${inputCls}`}
                          />
                          <input
                            type="text"
                            maxLength={SCHEMA_LIMITS.ALERT_DETAILS_MAX}
                            value={adjNote}
                            onChange={(e) => setAdjNote(e.target.value)}
                            placeholder="توضیح (مثلاً ۲ ساعت فیفا)"
                            className={`w-full px-3 py-2 text-xs ${inputCls}`}
                          />
                        </div>

                        {previewAdjAmt > 0 ? (
                          <div className="text-[11px] font-digits text-slate-600 dark:text-slate-300">
                            مانده جدید پس از ثبت: <span className="font-bold">{formatBalanceText(previewAfterAdj)}</span>
                          </div>
                        ) : null}

                        {adjError ? (
                          <div className="text-xs text-red-700 dark:text-red-400 bg-red-500/15 border border-red-500/35 rounded-xl px-3 py-1.5">
                            {adjError}
                          </div>
                        ) : null}
                        {adjSuccessMsg ? (
                          <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500/35 rounded-xl px-3 py-1.5 font-digits">
                            {adjSuccessMsg}
                          </div>
                        ) : null}

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={adjSubmitting}
                            onClick={() => setActiveDrawer(null)}
                            className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            بستن
                          </button>
                          <button
                            type="submit"
                            disabled={adjSubmitting || previewAdjAmt <= 0}
                            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-black text-white cursor-pointer disabled:opacity-50 ${
                              adjType === 'charge'
                                ? 'bg-amber-600 hover:bg-amber-500'
                                : 'bg-emerald-600 hover:bg-emerald-500'
                            }`}
                          >
                            {adjSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                            <span>{adjType === 'charge' ? 'ثبت بدهی' : 'ثبت اعتبار'}</span>
                          </button>
                        </div>
                      </form>
                    ) : null}

                    {/* Expandable Ledger History */}
                    {isHistoryOpen ? (
                      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-black/30 p-2.5 space-y-1.5">
                        {entries.length === 0 ? (
                          <div className="text-xs text-slate-500 dark:text-slate-400 text-center py-2">
                            هنوز گردش حسابی برای این مشتری ثبت نشده است.
                          </div>
                        ) : (
                          <div className="max-h-56 overflow-y-auto space-y-1.5 pl-1">
                            {entries.map((entry) => {
                              const isPositive = entry.type !== 'charge';
                              return (
                                <div
                                  key={entry.id}
                                  className="rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-50/90 dark:bg-white/[0.03] px-2.5 py-2 flex flex-wrap items-start justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                          entry.type === 'parent_deposit'
                                            ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                                            : entry.type === 'credit'
                                              ? 'bg-teal-500/20 text-teal-800 dark:text-teal-200'
                                              : 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                                        }`}
                                      >
                                        {entry.type === 'parent_deposit'
                                          ? 'واریز اولیا · تأیید شد ✓'
                                          : entry.type === 'credit'
                                            ? 'اعتبار / شارژ'
                                            : `بدهی${entry.stationNumber > 0 ? ` (میز ${entry.stationNumber})` : ''}`}
                                      </span>
                                      {entry.paymentMethod !== 'none' ? (
                                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                          {getPaymentMethodLabel(entry.paymentMethod)}
                                        </span>
                                      ) : null}
                                      {entry.callerPhone ? (
                                        <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-digits">
                                          تماس: <span dir="ltr">{entry.callerPhone}</span>
                                        </span>
                                      ) : null}
                                    </div>
                                    {entry.note ? (
                                      <div className="text-[11px] text-slate-700 dark:text-slate-300">
                                        {entry.note}
                                      </div>
                                    ) : null}
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-digits">
                                      {entry.jalaliDate} · {entry.jalaliTime}
                                    </div>
                                  </div>

                                  <div className="text-left shrink-0 font-digits space-y-0.5">
                                    <div
                                      className={`text-xs font-black ${
                                        isPositive
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : 'text-amber-700 dark:text-amber-400'
                                      }`}
                                      dir="ltr"
                                    >
                                      {isPositive ? '+' : '-'}
                                      {formatToman(entry.amount)}
                                    </div>
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                      {formatBalanceText(entry.balanceAfter)}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
