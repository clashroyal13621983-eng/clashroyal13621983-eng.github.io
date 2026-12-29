import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Copy,
  Edit3,
  RotateCcw,
  Save,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  DEFAULT_STATION_COLORS,
  SCHEMA_LIMITS,
  getPaymentMethodLabel,
  type DailyDeviceAmounts,
  type DailyDeviceOverride,
  type DailyRevenueOverrideEntry,
  type DailyRevenueOverridesMap,
  type DebtorRecord,
  type ExpenseRecord,
  type ShiftClosingRecord,
  type StationColorMap,
  type TransactionRecord,
} from '../types/gamenet';
import { formatToman, getJalaliStamp, toEnglishDigits } from '../utils/jalali';
import { copyTextSafely } from '../utils/messaging';
import { hexToRgba } from '../utils/theme';

interface CashboxPanelProps {
  transactions: TransactionRecord[];
  debtors?: DebtorRecord[];
  stationColors?: StationColorMap;
  dailyCostPerConsole?: number;
  revenueOverrides?: DailyRevenueOverridesMap;
  onSaveRevenueOverride?: (
    dateKey: string,
    entry: DailyRevenueOverrideEntry,
  ) => Promise<void> | void;
  // Kept optional for backwards-compatible callers; unused in the redesigned panel
  expenses?: ExpenseRecord[];
  shiftClosings?: ShiftClosingRecord[];
  onAddExpense?: (data: unknown) => Promise<void> | void;
  onDeleteExpense?: (id: string) => Promise<void> | void;
  onCloseShift?: (data: unknown) => Promise<void> | void;
}

const STATION_KEYS = ['1', '2', '3', '4'] as const;
type StationKey = (typeof STATION_KEYS)[number];

const FIELD_META: {
  key: keyof DailyDeviceAmounts;
  label: string;
  accentClass: string;
}[] = [
  { key: 'pos', label: 'پوز کارت', accentClass: 'text-sky-700 dark:text-sky-300' },
  { key: 'cash', label: 'نقدی', accentClass: 'text-emerald-700 dark:text-emerald-300' },
  {
    key: 'cardToCard',
    label: 'کارت به کارت',
    accentClass: 'text-indigo-700 dark:text-indigo-300',
  },
  {
    key: 'debt',
    label: 'بدهکاری',
    accentClass: 'text-rose-700 dark:text-rose-300',
  },
  {
    key: 'cardAndPos',
    label: 'کارت به کارت و پوز کارت (ترکیبی)',
    accentClass: 'text-violet-700 dark:text-violet-300',
  },
  {
    key: 'cashAndPos',
    label: 'نقدی و پوز کارت (ترکیبی)',
    accentClass: 'text-amber-700 dark:text-amber-300',
  },
];

function emptyAmounts(): DailyDeviceAmounts {
  return {
    pos: 0,
    cash: 0,
    cardToCard: 0,
    debt: 0,
    cardAndPos: 0,
    cashAndPos: 0,
  };
}

function sumDeviceAmounts(a: DailyDeviceAmounts): number {
  return a.pos + a.cash + a.cardToCard + a.debt + a.cardAndPos + a.cashAndPos;
}

function parseMoney(val: string): number {
  const n = Math.round(Number(toEnglishDigits(val).replace(/[^\d]/g, '')) || 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AMOUNT, n));
}

function parseSignedMoney(val: string): number {
  const clean = toEnglishDigits(val).trim();
  const isNeg = clean.startsWith('-') || clean.startsWith('−');
  const abs = parseMoney(clean);
  return isNeg ? -abs : abs;
}

export const CashboxPanel: React.FC<CashboxPanelProps> = ({
  transactions,
  debtors = [],
  stationColors,
  dailyCostPerConsole = 0,
  revenueOverrides = {},
  onSaveRevenueOverride,
}) => {
  const nowStamp = getJalaliStamp(new Date());
  const todayDate = nowStamp.jalaliDate;

  const [selectedDate, setSelectedDate] = useState<string>(todayDate);
  const [editingStation, setEditingStation] = useState<StationKey | null>(null);
  const [draftFields, setDraftFields] = useState<Record<keyof DailyDeviceAmounts, string>>({
    pos: '0',
    cash: '0',
    cardToCard: '0',
    debt: '0',
    cardAndPos: '0',
    cashAndPos: '0',
  });
  const [editingProfit, setEditingProfit] = useState<boolean>(false);
  const [draftProfit, setDraftProfit] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [copiedReport, setCopiedReport] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string>('');

  const availableDates = useMemo(() => {
    const set = new Set<string>([todayDate]);
    for (const tx of transactions) {
      if (tx.jalaliDate) set.add(tx.jalaliDate);
    }
    for (const d of debtors) {
      if (d.jalaliDate) set.add(d.jalaliDate);
    }
    for (const key of Object.keys(revenueOverrides)) {
      if (key) set.add(key);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [todayDate, transactions, debtors, revenueOverrides]);

  const dateTransactions = useMemo(
    () => transactions.filter((t) => t.jalaliDate === selectedDate),
    [transactions, selectedDate],
  );

  const dateDebtors = useMemo(
    () => debtors.filter((d) => d.jalaliDate === selectedDate),
    [debtors, selectedDate],
  );

  const autoByStation = useMemo(() => {
    const result: Record<StationKey, DailyDeviceAmounts> = {
      '1': emptyAmounts(),
      '2': emptyAmounts(),
      '3': emptyAmounts(),
      '4': emptyAmounts(),
    };
    const lastTimestamp: Record<StationKey, { date: string; time: string; ms: number }> = {
      '1': { date: selectedDate, time: '', ms: 0 },
      '2': { date: selectedDate, time: '', ms: 0 },
      '3': { date: selectedDate, time: '', ms: 0 },
      '4': { date: selectedDate, time: '', ms: 0 },
    };

    const grouped = new Map<string, TransactionRecord[]>();
    let standaloneTotal = 0;

    for (const tx of dateTransactions) {
      if (tx.stationNumber === 0) {
        standaloneTotal += tx.amount;
        continue;
      }
      const key = String(tx.stationNumber) as StationKey;
      if (tx.endTimeMs >= lastTimestamp[key].ms) {
        lastTimestamp[key] = {
          date: tx.jalaliDate,
          time: tx.jalaliTime,
          ms: tx.endTimeMs,
        };
      }
      const batchId =
        tx.endTimeMs > 0
          ? `${tx.stationNumber}_${tx.endTimeMs}`
          : tx.id;
      const list = grouped.get(batchId) || [];
      list.push(tx);
      grouped.set(batchId, list);
    }

    for (const legs of grouped.values()) {
      const stationKey = String(legs[0].stationNumber) as StationKey;
      const bucket = result[stationKey];
      const hasPos = legs.some((l) => l.paymentMethod === 'pos');
      const hasCard = legs.some((l) => l.paymentMethod === 'card_to_card');
      const hasCash = legs.some((l) => l.paymentMethod === 'cash');
      const sumAll = legs.reduce((s, l) => s + l.amount, 0);

      if (legs.length > 1 && hasCard && hasPos && !hasCash) {
        bucket.cardAndPos += sumAll;
      } else if (legs.length > 1 && hasCash && hasPos && !hasCard) {
        bucket.cashAndPos += sumAll;
      } else if (legs.length === 1 && legs[0].note.includes('ترکیبی: کارت به کارت + پوز')) {
        bucket.cardAndPos += legs[0].amount;
      } else if (legs.length === 1 && legs[0].note.includes('ترکیبی: نقدی + پوز')) {
        bucket.cashAndPos += legs[0].amount;
      } else if (hasCard && hasPos && hasCash) {
        // Mixed 3-way payment: keep cash+pos grouped if present, card separately
        const cashSum = legs.filter((l) => l.paymentMethod === 'cash').reduce((s, l) => s + l.amount, 0);
        const posSum = legs.filter((l) => l.paymentMethod === 'pos').reduce((s, l) => s + l.amount, 0);
        const cardSum = legs.filter((l) => l.paymentMethod === 'card_to_card').reduce((s, l) => s + l.amount, 0);
        bucket.cashAndPos += cashSum + posSum;
        bucket.cardToCard += cardSum;
      } else {
        for (const l of legs) {
          if (l.paymentMethod === 'pos') bucket.pos += l.amount;
          else if (l.paymentMethod === 'card_to_card') bucket.cardToCard += l.amount;
          else bucket.cash += l.amount;
        }
      }
    }

    for (const d of dateDebtors) {
      if (d.stationNumber >= 1 && d.stationNumber <= 4) {
        const key = String(d.stationNumber) as StationKey;
        const debtVal = Math.max(0, Number(d.originalAmount ?? d.amount) || 0);
        result[key].debt += debtVal;
        if (!lastTimestamp[key].time && d.jalaliTime) {
          lastTimestamp[key].time = d.jalaliTime;
        }
      }
    }

    return { result, lastTimestamp, standaloneTotal };
  }, [dateTransactions, dateDebtors, selectedDate]);

  const activeOverrideEntry = revenueOverrides[selectedDate];

  const effectiveByStation = useMemo(() => {
    const out: Record<StationKey, DailyDeviceAmounts> = {
      '1': { ...autoByStation.result['1'] },
      '2': { ...autoByStation.result['2'] },
      '3': { ...autoByStation.result['3'] },
      '4': { ...autoByStation.result['4'] },
    };
    for (const k of STATION_KEYS) {
      const ov = activeOverrideEntry?.devices?.[k];
      if (!ov) continue;
      for (const f of FIELD_META) {
        if (typeof ov[f.key] === 'number') {
          out[k][f.key] = ov[f.key] as number;
        }
      }
    }
    return out;
  }, [autoByStation, activeOverrideEntry]);

  const totals = useMemo(() => {
    let allStationsTotal = 0;
    const byStation: Record<StationKey, number> = {
      '1': 0,
      '2': 0,
      '3': 0,
      '4': 0,
    };
    for (const k of STATION_KEYS) {
      const s = sumDeviceAmounts(effectiveByStation[k]);
      byStation[k] = s;
      allStationsTotal += s;
    }
    const baseDailyCost = Math.max(0, Math.round(Number(dailyCostPerConsole) || 0)) * 4;
    const autoProfit = allStationsTotal + autoByStation.standaloneTotal - baseDailyCost;
    const hasProfitOverride =
      typeof activeOverrideEntry?.manualProfitOverride === 'number';
    const effectiveProfit = hasProfitOverride
      ? (activeOverrideEntry.manualProfitOverride as number)
      : autoProfit;
    return {
      byStation,
      allStationsTotal,
      autoProfit,
      effectiveProfit,
      hasProfitOverride,
      baseDailyCost,
    };
  }, [effectiveByStation, autoByStation.standaloneTotal, dailyCostPerConsole, activeOverrideEntry]);

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 2500);
  };

  const openEditStation = (key: StationKey) => {
    const vals = effectiveByStation[key];
    setDraftFields({
      pos: String(vals.pos),
      cash: String(vals.cash),
      cardToCard: String(vals.cardToCard),
      debt: String(vals.debt),
      cardAndPos: String(vals.cardAndPos),
      cashAndPos: String(vals.cashAndPos),
    });
    setEditingStation(key);
  };

  const handleSaveStationEdit = async (key: StationKey) => {
    if (!onSaveRevenueOverride) return;
    setSaving(true);
    try {
      const stamp = getJalaliStamp(new Date());
      const devOverride: DailyDeviceOverride = {
        pos: parseMoney(draftFields.pos),
        cash: parseMoney(draftFields.cash),
        cardToCard: parseMoney(draftFields.cardToCard),
        debt: parseMoney(draftFields.debt),
        cardAndPos: parseMoney(draftFields.cardAndPos),
        cashAndPos: parseMoney(draftFields.cashAndPos),
        updatedJalaliDate: stamp.jalaliDate,
        updatedJalaliTime: stamp.jalaliTime,
      };
      const nextEntry: DailyRevenueOverrideEntry = {
        jalaliDate: selectedDate,
        devices: {
          ...(activeOverrideEntry?.devices || {}),
          [key]: devOverride,
        },
        manualProfitOverride: activeOverrideEntry?.manualProfitOverride ?? null,
        updatedJalaliDate: stamp.jalaliDate,
        updatedJalaliTime: stamp.jalaliTime,
      };
      await onSaveRevenueOverride(selectedDate, nextEntry);
      setEditingStation(null);
      showToast(`مبالغ دستگاه ${key} با موفقیت ذخیره شد.`);
    } finally {
      setSaving(false);
    }
  };

  const handleResetStationOverride = async (key: StationKey) => {
    if (!onSaveRevenueOverride) return;
    setSaving(true);
    try {
      const stamp = getJalaliStamp(new Date());
      const nextDevices = { ...(activeOverrideEntry?.devices || {}) };
      delete nextDevices[key];
      const nextEntry: DailyRevenueOverrideEntry = {
        jalaliDate: selectedDate,
        devices: nextDevices,
        manualProfitOverride: activeOverrideEntry?.manualProfitOverride ?? null,
        updatedJalaliDate: stamp.jalaliDate,
        updatedJalaliTime: stamp.jalaliTime,
      };
      await onSaveRevenueOverride(selectedDate, nextEntry);
      setEditingStation(null);
      showToast(`محاسبه دستگاه ${key} به حالت خودکار بازگشت.`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfitEdit = async () => {
    if (!onSaveRevenueOverride) return;
    setSaving(true);
    try {
      const stamp = getJalaliStamp(new Date());
      const nextEntry: DailyRevenueOverrideEntry = {
        jalaliDate: selectedDate,
        devices: { ...(activeOverrideEntry?.devices || {}) },
        manualProfitOverride: parseSignedMoney(draftProfit),
        updatedJalaliDate: stamp.jalaliDate,
        updatedJalaliTime: stamp.jalaliTime,
      };
      await onSaveRevenueOverride(selectedDate, nextEntry);
      setEditingProfit(false);
      showToast('سود امروز مغازه ذخیره شد.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetProfitOverride = async () => {
    if (!onSaveRevenueOverride) return;
    setSaving(true);
    try {
      const stamp = getJalaliStamp(new Date());
      const nextEntry: DailyRevenueOverrideEntry = {
        jalaliDate: selectedDate,
        devices: { ...(activeOverrideEntry?.devices || {}) },
        manualProfitOverride: null,
        updatedJalaliDate: stamp.jalaliDate,
        updatedJalaliTime: stamp.jalaliTime,
      };
      await onSaveRevenueOverride(selectedDate, nextEntry);
      setEditingProfit(false);
      showToast('سود امروز به محاسبه خودکار بازگشت.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyReport = async () => {
    const lines: string[] = [
      `گزارش درآمد امروز از دستگاه‌ها — MRFIFA GAME`,
      `تاریخ شمسی: ${selectedDate} | ساعت ثبت گزارش: ${nowStamp.jalaliTime}`,
      '────────────────────',
    ];
    for (const k of STATION_KEYS) {
      const data = effectiveByStation[k];
      lines.push(`دستگاه ${k} (جمع: ${formatToman(totals.byStation[k])} تومان):`);
      for (const f of FIELD_META) {
        lines.push(`  • ${f.label}: ${formatToman(data[f.key])} تومان`);
      }
      lines.push('');
    }
    if (autoByStation.standaloneTotal > 0) {
      lines.push(`بوفه / کافی‌شاپ مستقل: ${formatToman(autoByStation.standaloneTotal)} تومان`);
    }
    lines.push(`مجموع کل کارکرد همه دستگاه‌ها: ${formatToman(totals.allStationsTotal)} تومان`);
    lines.push(
      `مجموع سود امروز مغازه${totals.hasProfitOverride ? ' (ویرایش دستی)' : ''}: ${formatToman(totals.effectiveProfit)} تومان`,
    );
    const ok = await copyTextSafely(lines.join('\n'));
    if (ok) {
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 2000);
    }
  };

  const sortedDayTxs = useMemo(
    () =>
      [...dateTransactions].sort((a, b) => (b.endTimeMs || 0) - (a.endTimeMs || 0)),
    [dateTransactions],
  );

  return (
    <div className="space-y-4">
      {/* Header & Date Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/70 dark:border-white/10 rounded-2xl p-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
              درآمد امروز از دستگاه‌ها
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
              <Calendar className="w-3 h-3 shrink-0" />
              <span className="font-digits">{selectedDate}</span>
              <span>•</span>
              <Clock className="w-3 h-3 shrink-0" />
              <span className="font-digits">{nowStamp.jalaliTime}</span>
              {activeOverrideEntry?.updatedJalaliTime ? (
                <span className="text-amber-600 dark:text-amber-400 font-semibold">
                  (آخرین ویرایش دستی: {activeOverrideEntry.updatedJalaliDate}{' '}
                  {activeOverrideEntry.updatedJalaliTime})
                </span>
              ) : null}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            aria-label="انتخاب تاریخ شمسی"
            value={selectedDate}
            onChange={(e) => {
              setSelectedDate(e.target.value);
              setEditingStation(null);
              setEditingProfit(false);
            }}
            className="bg-white dark:bg-black/50 border border-slate-300 dark:border-white/15 rounded-xl px-2.5 py-1.5 text-xs font-digits font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
          >
            {availableDates.map((d) => (
              <option key={d} value={d} className="bg-white dark:bg-[#0f1724]">
                {d === todayDate ? `امروز (${d})` : d}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCopyReport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            {copiedReport ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>کپی شد</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>کپی گزارش روز</span>
              </>
            )}
          </button>
        </div>
      </div>

      {feedback ? (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-200">
          {feedback}
        </div>
      ) : null}

      {/* 4 Station Revenue Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {STATION_KEYS.map((key) => {
          const accent = stationColors?.[key] || DEFAULT_STATION_COLORS[key];
          const isEditing = editingStation === key;
          const ov = activeOverrideEntry?.devices?.[key];
          const hasOverride = Boolean(ov && Object.keys(ov).length > 0);
          const data = effectiveByStation[key];
          const total = totals.byStation[key];
          const lastStamp = autoByStation.lastTimestamp[key];
          const displayTime = ov?.updatedJalaliTime || lastStamp.time || '—';
          const displayDate = ov?.updatedJalaliDate || lastStamp.date || selectedDate;

          return (
            <div
              key={key}
              style={{
                borderColor: hexToRgba(accent, 0.45),
                borderTopColor: accent,
              }}
              className="rounded-2xl border border-t-[3px] bg-white/75 dark:bg-[#0d1420]/90 p-3.5 space-y-3 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    style={{
                      backgroundColor: hexToRgba(accent, 0.18),
                      color: accent,
                      borderColor: hexToRgba(accent, 0.45),
                    }}
                    className="w-9 h-9 rounded-xl border inline-flex items-center justify-center font-digits text-xl font-black shrink-0"
                  >
                    {key}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        دستگاه {key}
                      </h4>
                      {hasOverride ? (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                          ویرایش دستی
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400 font-digits">
                      {displayDate} · ساعت {displayTime}
                    </p>
                  </div>
                </div>

                {onSaveRevenueOverride ? (
                  isEditing ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSaveStationEdit(key)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Save className="w-3 h-3" />
                        <span>ذخیره</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingStation(null)}
                        className="p-1 rounded-lg bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200 cursor-pointer"
                        title="انصراف"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 shrink-0">
                      {hasOverride ? (
                        <button
                          type="button"
                          onClick={() => handleResetStationOverride(key)}
                          title="بازگشت به محاسبه خودکار"
                          className="p-1.5 rounded-lg bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => openEditStation(key)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-800 dark:text-slate-100 text-[11px] font-bold cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>ویرایش دستی</span>
                      </button>
                    </div>
                  )
                ) : null}
              </div>

              <div className="space-y-1.5">
                {FIELD_META.map((field) => (
                  <div
                    key={field.key}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100/80 dark:bg-black/35 border border-slate-200/80 dark:border-white/10 text-xs"
                  >
                    <span className={`font-semibold truncate ${field.accentClass}`}>
                      {field.label}
                    </span>
                    {isEditing ? (
                      <input
                        type="text"
                        inputMode="numeric"
                        value={draftFields[field.key]}
                        onChange={(e) =>
                          setDraftFields((prev) => ({
                            ...prev,
                            [field.key]: toEnglishDigits(e.target.value).replace(/[^\d]/g, ''),
                          }))
                        }
                        className="w-28 bg-white dark:bg-black/60 border border-emerald-500/60 rounded-md px-2 py-0.5 text-left text-xs font-digits font-bold text-slate-900 dark:text-white focus:outline-none"
                      />
                    ) : (
                      <span className="font-digits font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        {formatToman(data[field.key])}{' '}
                        <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                          تومان
                        </span>
                      </span>
                    )}
                  </div>
                ))}
              </div>

              <div
                style={{ backgroundColor: hexToRgba(accent, 0.12), borderColor: hexToRgba(accent, 0.3) }}
                className="flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-extrabold"
              >
                <span className="text-slate-800 dark:text-slate-100">
                  مجموع کارکرد دستگاه {key}:
                </span>
                <span style={{ color: accent }} className="font-digits text-sm font-black">
                  {isEditing
                    ? formatToman(
                        FIELD_META.reduce((s, f) => s + parseMoney(draftFields[f.key]), 0),
                      )
                    : formatToman(total)}{' '}
                  تومان
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Grand Totals & Editable Daily Profit */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 dark:bg-emerald-950/30 p-4 flex flex-col justify-between gap-2">
          <span className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
            مجموع کل کارکرد همه دستگاه‌ها ({selectedDate})
          </span>
          <div className="text-2xl font-digits font-black text-emerald-700 dark:text-emerald-300">
            {formatToman(totals.allStationsTotal)}{' '}
            <span className="text-xs font-semibold">تومان</span>
          </div>
          {autoByStation.standaloneTotal > 0 ? (
            <div className="text-[11px] text-slate-600 dark:text-slate-300">
              بوفه / کافی‌شاپ مستقل (خارج از دستگاه):{' '}
              <span className="font-digits font-bold">
                {formatToman(autoByStation.standaloneTotal)} تومان
              </span>
            </div>
          ) : null}
        </div>

        <div className="rounded-2xl border border-sky-500/40 bg-sky-500/10 dark:bg-sky-950/30 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-sky-800 dark:text-sky-200">
              مجموع سود امروز مغازه
              {totals.hasProfitOverride ? ' (ویرایش دستی)' : ''}
            </span>
            {onSaveRevenueOverride && !editingProfit ? (
              <div className="flex items-center gap-1">
                {totals.hasProfitOverride ? (
                  <button
                    type="button"
                    onClick={handleResetProfitOverride}
                    title="بازگشت به محاسبه خودکار"
                    className="p-1 rounded-lg bg-white/60 dark:bg-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setDraftProfit(String(totals.effectiveProfit));
                    setEditingProfit(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>ویرایش دستی</span>
                </button>
              </div>
            ) : null}
          </div>

          {editingProfit ? (
            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="text"
                value={draftProfit}
                onChange={(e) => setDraftProfit(e.target.value)}
                placeholder="مبلغ سود به تومان"
                className="flex-1 min-w-0 bg-white dark:bg-black/60 border border-sky-500 rounded-xl px-3 py-1.5 text-sm font-digits font-bold text-slate-900 dark:text-white focus:outline-none"
              />
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveProfitEdit}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                ذخیره
              </button>
              <button
                type="button"
                onClick={() => setEditingProfit(false)}
                className="p-1.5 rounded-xl bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="text-2xl font-digits font-black text-sky-700 dark:text-sky-300">
              {formatToman(totals.effectiveProfit)}{' '}
              <span className="text-xs font-semibold">تومان</span>
            </div>
          )}
          <div className="text-[11px] text-slate-600 dark:text-slate-300">
            محاسبه خودکار (کارکرد + بوفه − هزینه روزانه ۴ دستگاه):{' '}
            <span className="font-digits font-bold">
              {formatToman(totals.autoProfit)} تومان
            </span>
          </div>
        </div>
      </div>

      {/* Timestamped Records for Selected Jalali Date */}
      <div className="rounded-2xl border border-slate-300/70 dark:border-white/10 bg-slate-100/60 dark:bg-black/25 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
            ریز تراکنش‌های ثبت‌شده در {selectedDate}
          </h4>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-digits">
            {sortedDayTxs.length} تراکنش · {dateDebtors.length} بدهکاری
          </span>
        </div>

        {sortedDayTxs.length === 0 && dateDebtors.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4">
            هنوز تراکنش یا بدهکاری برای تاریخ {selectedDate} ثبت نشده است.
          </p>
        ) : (
          <div className="max-h-60 overflow-y-auto space-y-1.5 pr-0.5">
            {sortedDayTxs.map((tx) => (
              <div
                key={tx.id}
                className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/80 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 text-[11px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/10 font-bold text-slate-800 dark:text-slate-200 shrink-0">
                    {tx.stationNumber === 0 ? 'بوفه' : `دستگاه ${tx.stationNumber}`}
                  </span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                    {getPaymentMethodLabel(tx.paymentMethod)}
                  </span>
                  {tx.note ? (
                    <span className="text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                      {tx.note}
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-digits text-slate-500 dark:text-slate-400">
                    {tx.jalaliDate} · {tx.jalaliTime}
                  </span>
                  <span className="font-digits font-bold text-emerald-700 dark:text-emerald-300">
                    {formatToman(tx.amount)} ت
                  </span>
                </div>
              </div>
            ))}
            {dateDebtors.map((d) => (
              <div
                key={`debt_${d.id}`}
                className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-[11px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/20 font-bold text-rose-700 dark:text-rose-200 shrink-0">
                    {d.stationNumber === 0 ? 'متفرقه' : `دستگاه ${d.stationNumber}`}
                  </span>
                  <span className="font-semibold text-rose-700 dark:text-rose-200 shrink-0">
                    بدهکاری: {d.firstName} {d.lastName}
                  </span>
                  {d.note ? (
                    <span className="text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                      {d.note}
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-digits text-slate-500 dark:text-slate-400">
                    {d.jalaliDate} · {d.jalaliTime}
                  </span>
                  <span className="font-digits font-bold text-rose-700 dark:text-rose-300">
                    {formatToman(d.originalAmount)} ت
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
