import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  MessageCircle,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Smartphone,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import type {
  BankCardConfig,
  DebtorRecord,
  PaymentMethod,
  ShopSettings,
} from '../types/gamenet';
import { DebtorSyncCard } from './DebtorSyncCard';
import {
  PAYMENT_METHOD_OPTIONS,
  SCHEMA_LIMITS,
  formatCardNumber,
  getCardShortLabel,
  getPaymentMethodLabel,
} from '../types/gamenet';
import {
  formatDurationHMS,
  formatToman,
  getJalaliStamp,
  normalizeJalaliDateInput,
  normalizeJalaliTimeInput,
  toEnglishDigits,
} from '../utils/jalali';
import {
  buildDebtReminderMessage,
  buildSmsShareUrl,
  buildWhatsAppShareUrl,
  copyTextSafely,
} from '../utils/messaging';

interface DebtorsPanelProps {
  debtors: DebtorRecord[];
  bankCards?: BankCardConfig[];
  settings?: ShopSettings;
  onImportDebtors?: (debtors: DebtorRecord[]) => Promise<void> | void;
  onOpenSyncSettings?: () => void;
  onAddDebtor: (params: {
    firstName: string;
    lastName: string;
    phone: string;
    amount: number;
    stationNumber: 0 | 1 | 2 | 3 | 4;
    durationSeconds?: number;
    jalaliDate?: string;
    jalaliTime?: string;
    note: string;
  }) => Promise<void>;
  onEditDebtor?: (
    debtorId: string,
    updates: {
      firstName: string;
      lastName: string;
      phone: string;
      amount: number;
      originalAmount: number;
      stationNumber: 0 | 1 | 2 | 3 | 4;
      durationSeconds: number;
      jalaliDate?: string;
      jalaliTime?: string;
      note: string;
    },
  ) => Promise<void>;
  onSettleDebtor: (
    debtor: DebtorRecord,
    paidAmount: number,
    method: PaymentMethod,
    posRef?: string,
    cardId?: string,
  ) => Promise<void>;
  onDeleteDebtor: (debtorId: string) => Promise<void>;
}

export const DebtorsPanel: React.FC<DebtorsPanelProps> = ({
  debtors,
  bankCards = [],
  settings,
  onImportDebtors,
  onOpenSyncSettings,
  onAddDebtor,
  onEditDebtor,
  onSettleDebtor,
  onDeleteDebtor,
}) => {
  const initialStamp = useMemo(() => getJalaliStamp(new Date()), []);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [stationNumber, setStationNumber] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [durationMinutes, setDurationMinutes] = useState('');
  const [customDate, setCustomDate] = useState(initialStamp.jalaliDate);
  const [customTime, setCustomTime] = useState(initialStamp.jalaliTime);
  const [note, setNote] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'open' | 'paid'>('open');
  const [formError, setFormError] = useState('');
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [settleBusy, setSettleBusy] = useState(false);
  const [partialAmount, setPartialAmount] = useState<string>('');
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('cash');
  const [settleRef, setSettleRef] = useState<string>('');
  const [settleCardId, setSettleCardId] = useState<string>('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editStationNumber, setEditStationNumber] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [editDurationMinutes, setEditDurationMinutes] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [reminderId, setReminderId] = useState<string | null>(null);
  const [reminderText, setReminderText] = useState<string>('');
  const [copiedReminderId, setCopiedReminderId] = useState<string | null>(null);

  const nowStamp = getJalaliStamp(new Date());

  const openCount = useMemo(
    () => debtors.filter((d) => d.status !== 'paid').length,
    [debtors],
  );
  const paidCount = useMemo(
    () => debtors.filter((d) => d.status === 'paid').length,
    [debtors],
  );

  const totalOpenDebt = useMemo(
    () =>
      debtors
        .filter((d) => d.status !== 'paid')
        .reduce((sum, d) => sum + d.amount, 0),
    [debtors],
  );

  const filteredDebtors = useMemo(() => {
    const q = toEnglishDigits(searchQuery.trim().toLowerCase());
    return debtors.filter((d) => {
      if (filterStatus === 'open' && d.status === 'paid') return false;
      if (filterStatus === 'paid' && d.status !== 'paid') return false;
      if (!q) return true;
      const fullName = `${d.firstName} ${d.lastName}`.toLowerCase();
      return (
        fullName.includes(q) ||
        toEnglishDigits(d.phone).includes(q) ||
        d.jalaliDate.includes(q) ||
        (d.note || '').toLowerCase().includes(q)
      );
    });
  }, [debtors, filterStatus, searchQuery]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createBusy) return;
    setFormError('');
    const numAmount = Number(toEnglishDigits(amount).replace(/[^\d]/g, '')) || 0;
    const cleanPhone = toEnglishDigits(phone).trim();

    if (!firstName.trim()) {
      setFormError('نام مشتری را وارد کنید.');
      return;
    }
    if (numAmount <= 0 || numAmount > SCHEMA_LIMITS.MAX_AMOUNT) {
      setFormError('مبلغ بدهی معتبر وارد کنید.');
      return;
    }
    const freshStamp = getJalaliStamp(new Date());
    const finalDate = customDate.trim()
      ? normalizeJalaliDateInput(customDate)
      : freshStamp.jalaliDate;
    if (!finalDate) {
      setFormError('تاریخ شمسی نامعتبر است (فرمت صحیح: 1404/01/15).');
      return;
    }
    const finalTime = customTime.trim()
      ? normalizeJalaliTimeInput(customTime)
      : freshStamp.jalaliTime;
    if (!finalTime) {
      setFormError('ساعت نامعتبر است (فرمت صحیح: 14:30 یا 14:30:00).');
      return;
    }
    const mins = Number(toEnglishDigits(durationMinutes).replace(/[^\d]/g, '')) || 0;

    setCreateBusy(true);
    try {
      await onAddDebtor({
        firstName: firstName.trim().slice(0, SCHEMA_LIMITS.FIRST_NAME_MAX),
        lastName: lastName.trim().slice(0, SCHEMA_LIMITS.LAST_NAME_MAX),
        phone: cleanPhone.slice(0, SCHEMA_LIMITS.PHONE_MAX),
        amount: numAmount,
        stationNumber,
        durationSeconds: mins > 0 ? Math.min(86400 * 7, mins * 60) : 0,
        jalaliDate: finalDate,
        jalaliTime: finalTime,
        note: note.trim().slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
      });

      const resetStamp = getJalaliStamp(new Date());
      setFirstName('');
      setLastName('');
      setPhone('');
      setAmount('');
      setStationNumber(0);
      setDurationMinutes('');
      setCustomDate(resetStamp.jalaliDate);
      setCustomTime(resetStamp.jalaliTime);
      setNote('');
    } finally {
      setCreateBusy(false);
    }
  };

  const glassCard =
    'bg-white/18 dark:bg-[#0f1724]/18 glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl';
  const glassInput =
    'bg-white/55 dark:bg-black/45 border border-white/40 dark:border-white/15 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 transition-colors';

  return (
    <div className="space-y-6">
      {/* Top Summary Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`${glassCard} !border-amber-500/40 p-4`}>
          <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">
            جمع کل بدهی تسویه‌نشده
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-digits text-2xl font-black text-amber-600 dark:text-amber-400">
              {formatToman(totalOpenDebt)}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400">تومان</span>
          </div>
        </div>
        <div className={`${glassCard} p-4`}>
          <div className="text-xs text-slate-600 dark:text-slate-400">تعداد بدهکاران فعال</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-digits text-2xl font-bold text-slate-900 dark:text-white">
              {debtors.filter((d) => d.status !== 'paid').length}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400">نفر</span>
          </div>
        </div>
        <div className={`${glassCard} p-4`}>
          <div className="text-xs text-slate-600 dark:text-slate-400">تاریخ و زمان شمسی فعلی</div>
          <div className="mt-1.5 font-digits text-lg font-semibold text-emerald-700 dark:text-emerald-400">
            {nowStamp.jalaliDate} · {nowStamp.jalaliTime}
          </div>
        </div>
      </div>

      {/* Compact Debtor Software Sync Bar (Webhook + JSON) */}
      <DebtorSyncCard
        compact
        debtors={debtors}
        settings={settings}
        onImportDebtors={onImportDebtors}
        onOpenSettings={onOpenSyncSettings}
      />

      {/* Main Split: New Debtor Form + Ledger Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Add Debtor Form */}
        <form
          onSubmit={handleCreate}
          className={`lg:col-span-4 ${glassCard} p-5 space-y-4`}
        >
          <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/10 pb-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">ثبت بدهکار جدید</h2>
            <span className="font-digits text-xs text-slate-600 dark:text-slate-400">
              {nowStamp.jalaliDate}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">نام</span>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.FIRST_NAME_MAX}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="مثلاً علی"
                className={`w-full ${glassInput} px-3 py-2 text-xs`}
              />
            </label>
            <label className="block">
              <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                نام خانوادگی (اختیاری)
              </span>
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.LAST_NAME_MAX}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="مثلاً رضایی"
                className={`w-full ${glassInput} px-3 py-2 text-xs`}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                شماره تلفن (اختیاری)
              </span>
              <input
                type="tel"
                maxLength={SCHEMA_LIMITS.PHONE_MAX}
                value={phone}
                onChange={(e) => setPhone(toEnglishDigits(e.target.value))}
                placeholder="09123456789"
                className={`w-full ${glassInput} px-3 py-2 text-xs font-digits`}
              />
            </label>
            <label className="block">
              <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                مدت بازی (دقیقه، اختیاری)
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={durationMinutes}
                onChange={(e) =>
                  setDurationMinutes(toEnglishDigits(e.target.value).replace(/[^\d]/g, ''))
                }
                placeholder="مثلاً 60"
                className={`w-full ${glassInput} px-3 py-2 text-xs font-digits`}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                مبلغ بدهی (تومان)
              </span>
              <input
                type="text"
                inputMode="numeric"
                required
                value={amount}
                onChange={(e) => setAmount(toEnglishDigits(e.target.value))}
                placeholder="150000"
                className="w-full bg-white/85 dark:bg-black/45 border border-slate-300/85 dark:border-white/15 rounded-xl px-3 py-2 text-xs font-digits text-amber-700 dark:text-amber-300 focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </label>
            <label className="block">
              <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">دستگاه</span>
              <select
                value={stationNumber}
                onChange={(e) =>
                  setStationNumber(Number(e.target.value) as 0 | 1 | 2 | 3 | 4)
                }
                className={`w-full ${glassInput} px-3 py-2 text-xs`}
              >
                <option value={0} className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white">عمومی / بوفه</option>
                <option value={1} className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white">دستگاه 1</option>
                <option value={2} className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white">دستگاه 2</option>
                <option value={3} className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white">دستگاه 3</option>
                <option value={4} className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white">دستگاه 4</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                تاریخ شمسی
              </span>
              <input
                type="text"
                dir="ltr"
                value={customDate}
                onChange={(e) => setCustomDate(toEnglishDigits(e.target.value))}
                placeholder={nowStamp.jalaliDate}
                className={`w-full ${glassInput} px-3 py-2 text-xs font-digits text-center`}
              />
            </label>
            <label className="block">
              <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                ساعت (اختیاری)
              </span>
              <input
                type="text"
                dir="ltr"
                value={customTime}
                onChange={(e) => setCustomTime(toEnglishDigits(e.target.value))}
                placeholder={nowStamp.jalaliTime}
                className={`w-full ${glassInput} px-3 py-2 text-xs font-digits text-center`}
              />
            </label>
          </div>

          <label className="block">
            <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
              توضیحات (اختیاری)
            </span>
            <input
              type="text"
              maxLength={SCHEMA_LIMITS.DEBTOR_NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="بابت بازی FIFA یا نوشیدنی..."
              className={`w-full ${glassInput} px-3 py-2 text-xs`}
            />
          </label>

          {formError ? (
            <div className="text-xs text-red-700 dark:text-red-400 bg-red-500/10 dark:bg-red-950/40 border border-red-500/30 rounded-xl px-3 py-2">
              {formError}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={createBusy}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-all active:scale-95 cursor-pointer shadow-sm disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>ثبت در دفتر بدهکاران</span>
          </button>
        </form>

        {/* Debtors List */}
        <div className={`lg:col-span-8 min-w-0 ${glassCard} overflow-hidden`}>
          <div className="p-3.5 sm:p-4 border-b border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
              <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو نام، نام خانوادگی، تلفن یا تاریخ..."
                className={`w-full ${glassInput} pr-9 pl-3 py-2 text-xs placeholder:text-slate-400 dark:placeholder:text-slate-500`}
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-black/40 rounded-xl border border-slate-300/80 dark:border-white/10">
              {(
                [
                  { id: 'all', label: `همه (${debtors.length})` },
                  { id: 'open', label: `تسویه‌نشده (${openCount})` },
                  { id: 'paid', label: `تسویه‌شده (${paidCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterStatus(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all active:scale-95 whitespace-nowrap cursor-pointer ${
                    filterStatus === tab.id
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredDebtors.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <UserCheck className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
              <p className="text-sm text-slate-700 dark:text-slate-300">
                موردی در لیست بدهکاران یافت نشد.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-500">
                می‌توانید از فرم کنار صفحه یا از دکمه «ثبت بدهکار» در ستون هر دستگاه بدهکار اضافه کنید.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/75 dark:divide-white/10">
              {filteredDebtors.map((d) => {
                const isSettling = settlingId === d.id;
                const isReminding = reminderId === d.id;
                const isEditing = editingId === d.id;
                const settledCard = d.settledCardId
                  ? bankCards.find((c) => c.id === d.settledCardId)
                  : null;
                return (
                  <div
                    key={d.id}
                    className="p-3.5 sm:p-4 space-y-3 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.02]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold text-slate-900 dark:text-white">
                          <span>
                            {d.firstName} {d.lastName}
                          </span>
                          {d.phone ? (
                            <>
                              <span className="text-slate-400 dark:text-slate-500">·</span>
                              <span className="font-digits text-xs font-medium text-slate-700 dark:text-slate-300">
                                {d.phone}
                              </span>
                            </>
                          ) : null}
                          {d.stationNumber > 0 ? (
                            <>
                              <span className="text-slate-400 dark:text-slate-500">·</span>
                              <span className="text-xs font-normal text-slate-600 dark:text-slate-400">
                                دستگاه <span className="font-digits">{d.stationNumber}</span>
                              </span>
                            </>
                          ) : null}
                          {d.durationSeconds && d.durationSeconds > 0 ? (
                            <>
                              <span className="text-slate-400 dark:text-slate-500">·</span>
                              <span className="inline-flex items-center gap-1 text-xs font-digits font-medium text-cyan-700 dark:text-cyan-300">
                                <Clock className="w-3 h-3" />
                                {formatDurationHMS(d.durationSeconds)}
                              </span>
                            </>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                          <span>تاریخ شمسی:</span>
                          <span className="font-digits text-slate-800 dark:text-slate-200">
                            {d.jalaliDate}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>ساعت:</span>
                          <span className="font-digits text-slate-800 dark:text-slate-200">
                            {d.jalaliTime}
                          </span>
                          {d.status === 'paid' &&
                          d.settledMethod &&
                          d.settledMethod !== 'none' ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                                تسویه با {getPaymentMethodLabel(d.settledMethod)}
                                {settledCard ? ` (${getCardShortLabel(settledCard)})` : ''}
                                {d.settledRef ? ` · پیگیری: ${d.settledRef}` : ''}
                              </span>
                            </>
                          ) : null}
                          {d.note ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-700 dark:text-slate-300">{d.note}</span>
                            </>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                        <div className="text-left">
                          <div
                            className={`font-digits text-base font-bold ${
                              d.status === 'paid'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {d.status === 'paid'
                              ? 'تسویه‌شده'
                              : `${formatToman(d.amount)} تومان`}
                          </div>
                          {d.status === 'partial' ? (
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 font-digits">
                              از {formatToman(d.originalAmount)}
                            </div>
                          ) : d.status === 'paid' && d.originalAmount > 0 ? (
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 font-digits">
                              {formatToman(d.originalAmount)} تومان
                            </div>
                          ) : null}
                        </div>

                        {onEditDebtor ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditing) {
                                setEditingId(null);
                              } else {
                                setReminderId(null);
                                setSettlingId(null);
                                setConfirmDeleteId(null);
                                setEditingId(d.id);
                                setEditFirstName(d.firstName);
                                setEditLastName(d.lastName || '');
                                setEditPhone(d.phone || '');
                                setEditAmount(
                                  String(d.status === 'paid' ? d.originalAmount : d.amount),
                                );
                                setEditStationNumber(d.stationNumber);
                                setEditDurationMinutes(
                                  d.durationSeconds && d.durationSeconds > 0
                                    ? String(Math.round(d.durationSeconds / 60))
                                    : '',
                                );
                                setEditDate(d.jalaliDate || '');
                                setEditTime(d.jalaliTime || '');
                                setEditNote(d.note || '');
                                setEditError('');
                              }
                            }}
                            title="ویرایش بدهکار"
                            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                              isEditing
                                ? 'bg-amber-500/25 border-amber-500 text-amber-800 dark:text-amber-200'
                                : 'border-slate-300/60 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-300 hover:bg-amber-500/10'
                            }`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        ) : null}

                        {d.status !== 'paid' ? (
                          <>
                            {d.phone ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isReminding) {
                                    setReminderId(null);
                                  } else {
                                    setSettlingId(null);
                                    setEditingId(null);
                                    setConfirmDeleteId(null);
                                    setReminderId(d.id);
                                    setCopiedReminderId(null);
                                    setReminderText(
                                      buildDebtReminderMessage({
                                        firstName: d.firstName,
                                        lastName: d.lastName,
                                        amount: d.amount,
                                        jalaliDate: d.jalaliDate,
                                        note: d.note,
                                      }),
                                    );
                                  }
                                }}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-all active:scale-95 cursor-pointer ${
                                  isReminding
                                    ? 'bg-sky-600/25 border-sky-500 text-sky-800 dark:text-sky-200'
                                    : 'bg-sky-500/12 dark:bg-sky-600/15 hover:bg-sky-500/22 dark:hover:bg-sky-600/30 border-sky-500/35 text-sky-800 dark:text-sky-300'
                                }`}
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>یادآوری</span>
                              </button>
                            ) : null}

                            <button
                              type="button"
                              onClick={() => {
                                if (isSettling) {
                                  setSettlingId(null);
                                } else {
                                  setReminderId(null);
                                  setEditingId(null);
                                  setConfirmDeleteId(null);
                                  setSettlingId(d.id);
                                  setPartialAmount(String(d.amount));
                                  setSettleMethod('cash');
                                  setSettleRef('');
                                  setSettleCardId(bankCards[0]?.id || '');
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 dark:bg-emerald-600/20 hover:bg-emerald-500/25 dark:hover:bg-emerald-600/35 border border-emerald-500/40 text-xs font-medium text-emerald-800 dark:text-emerald-300 transition-all active:scale-95 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>تسویه شد</span>
                            </button>
                          </>
                        ) : null}

                        {confirmDeleteId === d.id ? (
                          <div className="inline-flex items-center gap-1 bg-rose-500/15 border border-rose-500/45 rounded-lg px-1.5 py-1">
                            <button
                              type="button"
                              onClick={async () => {
                                setConfirmDeleteId(null);
                                await onDeleteDebtor(d.id);
                              }}
                              className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                            >
                              حذف شود
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-0.5 rounded text-[11px] text-slate-700 dark:text-slate-200 hover:bg-black/10 cursor-pointer"
                            >
                              لغو
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setSettlingId(null);
                              setReminderId(null);
                              setConfirmDeleteId(d.id);
                            }}
                            title="حذف ردیف"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditing && onEditDebtor ? (
                      <div className="bg-amber-500/10 dark:bg-amber-950/20 border border-amber-500/35 rounded-xl p-3 space-y-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-amber-800 dark:text-amber-200">
                            ویرایش اطلاعات بدهکار
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1 rounded hover:bg-black/10 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <input
                            type="text"
                            maxLength={SCHEMA_LIMITS.FIRST_NAME_MAX}
                            value={editFirstName}
                            onChange={(e) => setEditFirstName(e.target.value)}
                            placeholder="نام"
                            className={`${glassInput} px-2.5 py-1.5 text-xs`}
                          />
                          <input
                            type="text"
                            maxLength={SCHEMA_LIMITS.LAST_NAME_MAX}
                            value={editLastName}
                            onChange={(e) => setEditLastName(e.target.value)}
                            placeholder="نام خانوادگی (اختیاری)"
                            className={`${glassInput} px-2.5 py-1.5 text-xs`}
                          />
                          <input
                            type="tel"
                            maxLength={SCHEMA_LIMITS.PHONE_MAX}
                            value={editPhone}
                            onChange={(e) =>
                              setEditPhone(toEnglishDigits(e.target.value))
                            }
                            placeholder="تلفن (اختیاری)"
                            className={`${glassInput} px-2.5 py-1.5 text-xs font-digits`}
                          />
                          <input
                            type="text"
                            inputMode="numeric"
                            value={editAmount}
                            onChange={(e) =>
                              setEditAmount(
                                toEnglishDigits(e.target.value).replace(/[^\d]/g, ''),
                              )
                            }
                            placeholder="مبلغ بدهی"
                            className={`${glassInput} px-2.5 py-1.5 text-xs font-digits font-bold`}
                          />
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <select
                            value={editStationNumber}
                            onChange={(e) =>
                              setEditStationNumber(
                                Number(e.target.value) as 0 | 1 | 2 | 3 | 4,
                              )
                            }
                            className={`${glassInput} px-2.5 py-1.5 text-xs`}
                          >
                            <option value={0} className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white">عمومی / بوفه</option>
                            <option value={1} className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white">دستگاه 1</option>
                            <option value={2} className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white">دستگاه 2</option>
                            <option value={3} className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white">دستگاه 3</option>
                            <option value={4} className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white">دستگاه 4</option>
                          </select>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={editDurationMinutes}
                            onChange={(e) =>
                              setEditDurationMinutes(
                                toEnglishDigits(e.target.value).replace(/[^\d]/g, ''),
                              )
                            }
                            placeholder="مدت بازی (دقیقه)"
                            className={`${glassInput} px-2.5 py-1.5 text-xs font-digits`}
                          />
                          <input
                            type="text"
                            dir="ltr"
                            value={editDate}
                            onChange={(e) => setEditDate(toEnglishDigits(e.target.value))}
                            placeholder="تاریخ (1404/01/15)"
                            className={`${glassInput} px-2.5 py-1.5 text-xs font-digits text-center`}
                          />
                          <input
                            type="text"
                            dir="ltr"
                            value={editTime}
                            onChange={(e) => setEditTime(toEnglishDigits(e.target.value))}
                            placeholder="ساعت (14:30:00)"
                            className={`${glassInput} px-2.5 py-1.5 text-xs font-digits text-center`}
                          />
                        </div>
                        <input
                          type="text"
                          maxLength={SCHEMA_LIMITS.DEBTOR_NOTE_MAX}
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder="توضیحات"
                          className={`w-full ${glassInput} px-2.5 py-1.5 text-xs`}
                        />
                        {editError ? (
                          <div className="text-[11px] text-rose-600 dark:text-rose-300 font-semibold">
                            {editError}
                          </div>
                        ) : null}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={editSaving}
                            onClick={async () => {
                              const fn = editFirstName.trim();
                              const nextAmt =
                                Number(
                                  toEnglishDigits(editAmount).replace(/[^\d]/g, ''),
                                ) || 0;
                              if (!fn) {
                                setEditError('نام مشتری را وارد کنید.');
                                return;
                              }
                              if (nextAmt <= 0 || nextAmt > SCHEMA_LIMITS.MAX_AMOUNT) {
                                setEditError('مبلغ بدهی معتبر وارد کنید.');
                                return;
                              }
                              const normDate = normalizeJalaliDateInput(editDate);
                              if (!normDate) {
                                setEditError(
                                  'تاریخ شمسی نامعتبر است (فرمت صحیح: 1404/01/15).',
                                );
                                return;
                              }
                              const normTime = editTime.trim()
                                ? normalizeJalaliTimeInput(editTime)
                                : d.jalaliTime;
                              if (!normTime) {
                                setEditError(
                                  'ساعت نامعتبر است (فرمت صحیح: 14:30 یا 14:30:00).',
                                );
                                return;
                              }
                              const mins =
                                Number(
                                  toEnglishDigits(editDurationMinutes).replace(
                                    /[^\d]/g,
                                    '',
                                  ),
                                ) || 0;
                              setEditSaving(true);
                              setEditError('');
                              try {
                                const isPaidRow = d.status === 'paid';
                                await onEditDebtor(d.id, {
                                  firstName: fn.slice(0, SCHEMA_LIMITS.FIRST_NAME_MAX),
                                  lastName: editLastName
                                    .trim()
                                    .slice(0, SCHEMA_LIMITS.LAST_NAME_MAX),
                                  phone: toEnglishDigits(editPhone)
                                    .trim()
                                    .slice(0, SCHEMA_LIMITS.PHONE_MAX),
                                  amount: isPaidRow ? 0 : nextAmt,
                                  originalAmount: isPaidRow
                                    ? nextAmt
                                    : Math.max(d.originalAmount, nextAmt),
                                  stationNumber: editStationNumber,
                                  durationSeconds:
                                    mins > 0 ? Math.min(86400 * 7, mins * 60) : 0,
                                  jalaliDate: normDate,
                                  jalaliTime: normTime,
                                  note: editNote
                                    .trim()
                                    .slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
                                });
                                setEditingId(null);
                              } finally {
                                setEditSaving(false);
                              }
                            }}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            ذخیره تغییرات
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-3 py-1.5 rounded-lg bg-slate-200/80 dark:bg-white/10 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            انصراف
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {isReminding ? (
                      <div className="bg-sky-50/90 dark:bg-sky-950/25 border border-sky-400/35 dark:border-sky-500/30 rounded-xl p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-sky-900 dark:text-sky-200">
                          <span>متن آماده یادآوری بدهی (قابل ویرایش)</span>
                          <span className="font-digits text-slate-600 dark:text-slate-400">
                            {d.phone}
                          </span>
                        </div>
                        <textarea
                          rows={4}
                          value={reminderText}
                          onChange={(e) => setReminderText(e.target.value)}
                          className="w-full bg-white/90 dark:bg-black/50 border border-slate-300/85 dark:border-white/15 rounded-lg p-2.5 text-xs leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 resize-y"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await copyTextSafely(reminderText);
                              if (ok) {
                                setCopiedReminderId(d.id);
                                window.setTimeout(() => {
                                  setCopiedReminderId((curr) => (curr === d.id ? null : curr));
                                }, 2000);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-200/90 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/15 text-xs font-bold text-slate-800 dark:text-white transition-colors cursor-pointer"
                          >
                            {copiedReminderId === d.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedReminderId === d.id ? 'کپی شد!' : 'کپی متن'}</span>
                          </button>

                          <a
                            href={buildWhatsAppShareUrl(d.phone, reminderText)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>واتساپ</span>
                          </a>

                          <a
                            href={buildSmsShareUrl(d.phone, reminderText)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white transition-colors"
                          >
                            <Smartphone className="w-3.5 h-3.5" />
                            <span>پیامک</span>
                          </a>
                        </div>
                      </div>
                    ) : null}

                    {isSettling ? (
                      <div className="bg-slate-100/85 dark:bg-black/40 border border-slate-300/75 dark:border-white/10 rounded-xl p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <label className="flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs text-slate-700 dark:text-slate-300 w-full sm:w-auto">
                            <span>مبلغ پرداختی:</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={partialAmount}
                              onChange={(e) =>
                                setPartialAmount(toEnglishDigits(e.target.value))
                              }
                              className="w-full sm:w-32 bg-white/85 dark:bg-black/50 border border-slate-300/85 dark:border-white/15 rounded-lg px-2.5 py-1.5 text-xs font-digits text-emerald-700 dark:text-emerald-300 focus:outline-none focus:border-emerald-500"
                            />
                          </label>

                          <div
                            role="radiogroup"
                            aria-label="روش پرداخت بدهی"
                            className="grid grid-cols-3 gap-1.5 flex-1 min-w-[230px]"
                          >
                            {PAYMENT_METHOD_OPTIONS.map((opt) => {
                              const isSelected = settleMethod === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  role="radio"
                                  aria-checked={isSelected}
                                  onClick={() => setSettleMethod(opt.id)}
                                  className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                                    isSelected
                                      ? 'bg-emerald-600/20 dark:bg-emerald-500/25 border-emerald-600 dark:border-emerald-400 text-emerald-800 dark:text-emerald-200 shadow-sm'
                                      : 'bg-white/75 dark:bg-white/5 border-slate-300/80 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-white/10'
                                  }`}
                                >
                                  {opt.id === 'cash' ? (
                                    <Wallet className="w-3.5 h-3.5 shrink-0" />
                                  ) : opt.id === 'pos' ? (
                                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                                  ) : (
                                    <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span>{opt.label}</span>
                                </button>
                              );
                            })}
                          </div>

                          <button
                            type="button"
                            disabled={settleBusy}
                            onClick={async () => {
                              if (settleBusy) return;
                              const pay = Math.min(
                                d.amount,
                                Math.max(
                                  1,
                                  Number(
                                    toEnglishDigits(partialAmount).replace(/[^\d]/g, ''),
                                  ) || d.amount,
                                ),
                              );
                              const cleanedRef =
                                settleMethod === 'pos' ||
                                settleMethod === 'card_to_card'
                                  ? toEnglishDigits(settleRef)
                                      .trim()
                                      .slice(0, SCHEMA_LIMITS.POS_REF_MAX)
                                  : '';
                              const chosenCardId =
                                settleMethod === 'card_to_card'
                                  ? settleCardId || bankCards[0]?.id || ''
                                  : '';
                              setSettleBusy(true);
                              try {
                                await onSettleDebtor(
                                  d,
                                  pay,
                                  settleMethod,
                                  cleanedRef,
                                  chosenCardId || undefined,
                                );
                                setSettlingId(null);
                                setSettleRef('');
                              } finally {
                                setSettleBusy(false);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              ثبت پرداخت ({getPaymentMethodLabel(settleMethod)})
                            </span>
                          </button>
                        </div>

                        {settleMethod === 'card_to_card' ||
                        settleMethod === 'pos' ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {settleMethod === 'card_to_card' &&
                            bankCards.length > 0 ? (
                              <label className="block text-xs text-slate-700 dark:text-slate-300">
                                <span className="block mb-1 text-[11px]">
                                  کارت بانکی مقصد
                                </span>
                                <select
                                  value={settleCardId || bankCards[0]?.id || ''}
                                  onChange={(e) => setSettleCardId(e.target.value)}
                                  className="w-full bg-white/85 dark:bg-black/50 border border-slate-300/85 dark:border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                                >
                                  {bankCards.map((card) => (
                                    <option
                                      key={card.id}
                                      value={card.id}
                                      className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white"
                                    >
                                      {card.label ? `${card.label} — ` : ''}
                                      {formatCardNumber(card.cardNumber)}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            ) : null}
                            <label className="block text-xs text-slate-700 dark:text-slate-300">
                              <span className="block mb-1 text-[11px]">
                                {settleMethod === 'pos'
                                  ? 'شماره پیگیری پوز (اختیاری)'
                                  : '۴ رقم آخر کارت یا شماره پیگیری (اختیاری)'}
                              </span>
                              <input
                                type="text"
                                value={settleRef}
                                onChange={(e) =>
                                  setSettleRef(toEnglishDigits(e.target.value))
                                }
                                maxLength={SCHEMA_LIMITS.POS_REF_MAX}
                                placeholder="مثلاً 6037 یا کد پیگیری"
                                className="w-full bg-white/85 dark:bg-black/50 border border-slate-300/85 dark:border-white/15 rounded-lg px-2.5 py-1.5 text-xs font-digits text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                              />
                            </label>
                          </div>
                        ) : null}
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
