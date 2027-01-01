import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Check, Copy, CreditCard, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type {
  BankCardInfo,
  CurrencyUnit,
  Customer,
  ReminderSettings,
  ReminderTone,
} from '../types';
import { LIMITS } from '../types';
import { copyTextToClipboard, getTodayISO, toLatinDigits } from '../utils/format';
import {
  normalizeReminderSettings,
  REMINDER_TOKENS,
  REMINDER_TONE_OPTIONS,
  renderReminderMessage,
  sanitizeCardNumber,
} from '../utils/reminderUtils';

interface Props {
  settings: ReminderSettings | undefined;
  shopName: string;
  shopPhone?: string;
  currency: CurrencyUnit;
  sampleCustomer?: Customer | null;
  eligibleCount: number;
  onSave: (next: ReminderSettings) => Promise<void>;
  onOpenQueue?: () => void;
}

const DAY_AFTER_PRESETS = [0, 1, 3, 7, 14, 30];
const REPEAT_PRESETS = [1, 3, 7, 14, 30];

export const ReminderSettingsCard: React.FC<Props> = ({
  settings,
  shopName,
  shopPhone,
  currency,
  sampleCustomer,
  eligibleCount,
  onSave,
  onOpenQueue,
}) => {
  const normalized = useMemo(() => normalizeReminderSettings(settings), [settings]);

  const [enabled, setEnabled] = useState(normalized.enabled);
  const [daysAfterDue, setDaysAfterDue] = useState(String(normalized.daysAfterDue));
  const [repeatEveryDays, setRepeatEveryDays] = useState(String(normalized.repeatEveryDays));
  const [minBalance, setMinBalance] = useState(
    normalized.minBalance > 0 ? String(normalized.minBalance) : ''
  );
  const [tone, setTone] = useState<ReminderTone>(normalized.tone);
  const [customTemplate, setCustomTemplate] = useState(normalized.customTemplate);
  const [cardNumber, setCardNumber] = useState(normalized.cardNumber || '');
  const [bankCards, setBankCards] = useState<BankCardInfo[]>(normalized.bankCards || []);
  const [defaultCardId, setDefaultCardId] = useState(normalized.defaultCardId || '');
  const [newCardLabel, setNewCardLabel] = useState('');
  const [newCardNumber, setNewCardNumber] = useState('');
  const [showAddCard, setShowAddCard] = useState(false);
  const templateRef = useRef<HTMLTextAreaElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [previewCopied, setPreviewCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEnabled(normalized.enabled);
    setDaysAfterDue(String(normalized.daysAfterDue));
    setRepeatEveryDays(String(normalized.repeatEveryDays));
    setMinBalance(normalized.minBalance > 0 ? String(normalized.minBalance) : '');
    setTone(normalized.tone);
    setCustomTemplate(normalized.customTemplate);
    setCardNumber(normalized.cardNumber || '');
    setBankCards(normalized.bankCards || []);
    setDefaultCardId(normalized.defaultCardId || '');
  }, [normalized]);

  const draftSettings: ReminderSettings = useMemo(
    () =>
      normalizeReminderSettings({
        enabled,
        daysAfterDue: Number(toLatinDigits(daysAfterDue)) || 0,
        repeatEveryDays: Number(toLatinDigits(repeatEveryDays)) || 7,
        minBalance: Number(toLatinDigits(minBalance).replace(/[^0-9]/g, '')) || 0,
        tone,
        customTemplate,
        cardNumber,
        bankCards,
        defaultCardId,
      }),
    [enabled, daysAfterDue, repeatEveryDays, minBalance, tone, customTemplate, cardNumber, bankCards, defaultCardId]
  );

  const previewText = useMemo(() => {
    const todayISO = getTodayISO();
    const tenDaysAgo = (() => {
      const [y, m, d] = todayISO.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d - 10));
      return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
        dt.getUTCDate()
      ).padStart(2, '0')}`;
    })();
    const demo: Customer = sampleCustomer
      ? {
          ...sampleCustomer,
          dueDate: sampleCustomer.dueDate || tenDaysAgo,
        }
      : {
          id: 'preview',
          ownerId: 'preview',
          name: 'علی رضایی',
          phone: '09120000000',
          address: '',
          notes: '',
          balance: 250_000,
          totalDebt: 250_000,
          totalPaid: 0,
          transactionCount: 1,
          dueDate: tenDaysAgo,
          lastTransactionType: 'debt',
          lastTransactionAmount: 250_000,
          lastTransactionNote: '',
          lastTransactionDate: tenDaysAgo,
        };
    return renderReminderMessage(demo, draftSettings, shopName, shopPhone, currency, todayISO);
  }, [sampleCustomer, draftSettings, shopName, shopPhone, currency]);

  const handleAddCard = () => {
    const formatted = sanitizeCardNumber(newCardNumber);
    if (!formatted) return;
    const label = newCardLabel.trim().slice(0, LIMITS.CARD_LABEL_MAX);
    const id = `card_${Date.now().toString(36)}`;
    let nextCards: BankCardInfo[] = [...bankCards];
    // Preserve any single direct card entered earlier before switching to multi-card list
    if (nextCards.length === 0 && cardNumber.trim()) {
      const primaryFormatted = sanitizeCardNumber(cardNumber);
      if (primaryFormatted) {
        nextCards.push({ id: `card_main`, label: 'کارت اصلی', number: primaryFormatted });
      }
    }
    if (nextCards.length >= LIMITS.MAX_BANK_CARDS) return;
    nextCards.push({ id, label, number: formatted });
    setBankCards(nextCards);
    if (!defaultCardId) {
      setDefaultCardId(nextCards[0].id);
      setCardNumber(nextCards[0].number);
    }
    setNewCardLabel('');
    setNewCardNumber('');
    setShowAddCard(false);
    setSavedNotice(false);
  };

  const handleSelectDefaultCard = (id: string) => {
    setDefaultCardId(id);
    const found = bankCards.find((c) => c.id === id);
    if (found) setCardNumber(found.number);
    setSavedNotice(false);
  };

  const handleRemoveCard = (id: string) => {
    const nextCards = bankCards.filter((c) => c.id !== id);
    setBankCards(nextCards);
    if (nextCards.length === 0) {
      setDefaultCardId('');
      setCardNumber('');
    } else if (defaultCardId === id) {
      setDefaultCardId(nextCards[0].id);
      setCardNumber(nextCards[0].number);
    }
    setSavedNotice(false);
  };

  const handleInsertToken = (token: string) => {
    const el = templateRef.current;
    const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : customTemplate.length;
    const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : customTemplate.length;
    const before = customTemplate.slice(0, start);
    const after = customTemplate.slice(end);
    const next = `${before}${token}${after}`.slice(0, LIMITS.REMINDER_TEMPLATE_MAX);
    const nextCursor = Math.min(before.length + token.length, next.length);

    setCustomTemplate(next);
    setSavedNotice(false);

    if (el) {
      window.requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    setError(null);
    try {
      await onSave(draftSettings);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2600);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ذخیره تنظیمات یادآور ناموفق بود.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-900/10 dark:border-white/10">
        <div className="flex items-center gap-2">
          <BellRing className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            تنظیمات یادآورهای خودکار سررسید بدهی
          </h2>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => {
            setEnabled((prev) => !prev);
            setSavedNotice(false);
          }}
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold min-h-[36px] transition-all border ${
            enabled
              ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-900 dark:text-emerald-200'
              : 'glass-btn text-slate-700 dark:text-slate-300'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              enabled ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.75)]' : 'bg-slate-400'
            }`}
          />
          <span>{enabled ? 'فعال' : 'غیرفعال'}</span>
        </button>
      </div>

      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
        مشتریانی که سررسید بدهی‌شان گذشته بر اساس قوانین زیر به‌صورت خودکار در{' '}
        <strong>صف یادآوری امروز</strong> قرار می‌گیرند. به‌دلیل متصل نبودن درگاه پیامکی، ارسال نهایی با یک لمس از طریق برنامه پیامک گوشی و با تأیید شما انجام می‌شود.
      </p>

      {error && (
        <p className="rounded-xl border border-red-300/70 dark:border-red-500/40 bg-red-500/12 px-3 py-2 text-xs text-red-800 dark:text-red-200">
          {error}
        </p>
      )}

      {enabled && eligibleCount > 0 && onOpenQueue && (
        <div className="rounded-2xl bg-amber-500/12 border border-amber-400/40 px-3.5 py-2.5 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-amber-900 dark:text-amber-200 tabular-nums">
            اکنون {new Intl.NumberFormat('fa-IR').format(eligibleCount)} مشتری در صف یادآوری امروز قرار دارند.
          </span>
          <button
            type="button"
            onClick={onOpenQueue}
            className="shrink-0 rounded-xl glass-btn !border-amber-400/50 px-3 py-1.5 text-xs font-bold text-amber-900 dark:text-amber-200"
          >
            مشاهده صف
          </button>
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label
            htmlFor="rem-days-after"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            شروع یادآوری (روز پس از سررسید)
          </label>
          <input
            id="rem-days-after"
            type="number"
            min={0}
            max={180}
            inputMode="numeric"
            value={daysAfterDue}
            onChange={(e) => {
              setDaysAfterDue(e.target.value);
              setSavedNotice(false);
            }}
            className="w-full min-h-[42px] rounded-xl glass-input px-3.5 py-2 text-sm tabular-nums"
          />
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {DAY_AFTER_PRESETS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setDaysAfterDue(String(d));
                  setSavedNotice(false);
                }}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  Number(daysAfterDue) === d
                    ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-900 dark:text-emerald-200'
                    : 'bg-white/30 dark:bg-white/6 border-white/55 dark:border-white/12 text-slate-700 dark:text-slate-300'
                }`}
              >
                {d === 0 ? 'روز سررسید' : `${new Intl.NumberFormat('fa-IR').format(d)} روز`}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="rem-repeat"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            حداقل فاصله بین دو یادآور (روز)
          </label>
          <input
            id="rem-repeat"
            type="number"
            min={1}
            max={90}
            inputMode="numeric"
            value={repeatEveryDays}
            onChange={(e) => {
              setRepeatEveryDays(e.target.value);
              setSavedNotice(false);
            }}
            className="w-full min-h-[42px] rounded-xl glass-input px-3.5 py-2 text-sm tabular-nums"
          />
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {REPEAT_PRESETS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setRepeatEveryDays(String(d));
                  setSavedNotice(false);
                }}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  Number(repeatEveryDays) === d
                    ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-900 dark:text-emerald-200'
                    : 'bg-white/30 dark:bg-white/6 border-white/55 dark:border-white/12 text-slate-700 dark:text-slate-300'
                }`}
              >
                هر {new Intl.NumberFormat('fa-IR').format(d)} روز
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="rem-min-balance"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            حداقل مبلغ بدهی ({currency}) — اختیاری
          </label>
          <input
            id="rem-min-balance"
            type="text"
            inputMode="numeric"
            dir="ltr"
            value={minBalance}
            onChange={(e) => {
              setMinBalance(toLatinDigits(e.target.value).replace(/[^0-9]/g, ''));
              setSavedNotice(false);
            }}
            placeholder="0 (همه بدهکاران)"
            className="w-full min-h-[42px] rounded-xl glass-input px-3.5 py-2 text-sm text-right tabular-nums placeholder:text-slate-400"
          />
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            لحن پیش‌فرض پیامک
          </span>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900/8 dark:bg-white/8 border border-white/45 dark:border-white/12 min-h-[42px]">
            {REMINDER_TONE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setTone(opt.key);
                  setSavedNotice(false);
                }}
                className={`rounded-lg text-xs font-semibold glass-nav-item ${
                  tone === opt.key ? 'glass-nav-item-active' : ''
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bank card number for SMS reminders (supports multiple cards with default selection) */}
      <div className="rounded-2xl border border-white/55 dark:border-white/12 bg-white/25 dark:bg-white/5 p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="rem-card-number"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <CreditCard className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
            <span>شماره کارت (برای پیامک)</span>
          </label>
          {bankCards.length < LIMITS.MAX_BANK_CARDS && (
            <button
              type="button"
              onClick={() => setShowAddCard((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/40 dark:bg-white/8 border border-white/60 dark:border-white/14 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-white/60 dark:hover:bg-white/14 transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>{showAddCard ? 'بستن' : 'افزودن کارت دیگر'}</span>
            </button>
          )}
        </div>

        {bankCards.length === 0 ? (
          <input
            id="rem-card-number"
            type="text"
            inputMode="numeric"
            dir="ltr"
            maxLength={LIMITS.CARD_NUMBER_MAX}
            value={cardNumber}
            onChange={(e) => {
              setCardNumber(sanitizeCardNumber(e.target.value));
              setSavedNotice(false);
            }}
            placeholder="6037-9975-1234-5678"
            className="w-full min-h-[42px] rounded-xl glass-input px-3.5 py-2 text-sm text-center font-mono tracking-wider tabular-nums placeholder:text-slate-400"
          />
        ) : (
          <div className="space-y-1.5">
            {bankCards.map((c) => {
              const isDefault = c.id === (defaultCardId || bankCards[0]?.id);
              return (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 border transition-colors ${
                    isDefault
                      ? 'bg-emerald-500/16 border-emerald-500/45 text-emerald-950 dark:text-emerald-100'
                      : 'bg-white/30 dark:bg-white/6 border-white/55 dark:border-white/12 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectDefaultCard(c.id)}
                    className="flex-1 min-w-0 flex items-center justify-between gap-2 text-right"
                  >
                    <span className="text-xs font-semibold truncate">
                      {c.label || 'کارت بانکی'}
                      {isDefault && (
                        <span className="mr-1.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          (پیش‌فرض)
                        </span>
                      )}
                    </span>
                    <span dir="ltr" className="text-xs font-mono tracking-wide tabular-nums shrink-0">
                      {c.number}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveCard(c.id)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300 transition-colors shrink-0"
                    aria-label="حذف شماره کارت"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {showAddCard && (
          <div className="grid sm:grid-cols-[1fr_1.4fr_auto] gap-2 pt-1">
            <input
              type="text"
              maxLength={LIMITS.CARD_LABEL_MAX}
              value={newCardLabel}
              onChange={(e) => setNewCardLabel(e.target.value)}
              placeholder="نام بانک (مثلاً ملی)"
              className="min-h-[38px] rounded-xl glass-input px-3 py-1.5 text-xs placeholder:text-slate-400"
            />
            <input
              type="text"
              inputMode="numeric"
              dir="ltr"
              maxLength={LIMITS.CARD_NUMBER_MAX}
              value={newCardNumber}
              onChange={(e) => setNewCardNumber(sanitizeCardNumber(e.target.value))}
              placeholder="6037-9975-1234-5678"
              className="min-h-[38px] rounded-xl glass-input px-3 py-1.5 text-xs text-center font-mono tracking-wider tabular-nums placeholder:text-slate-400"
            />
            <button
              type="button"
              disabled={!sanitizeCardNumber(newCardNumber)}
              onClick={handleAddCard}
              className="min-h-[38px] px-3.5 rounded-xl glass-btn-primary text-xs font-semibold disabled:opacity-45"
            >
              ثبت کارت
            </button>
          </div>
        )}

        <p className="text-[11px] text-slate-600 dark:text-slate-300">
          شماره کارت پیش‌فرض در متغیر <span dir="ltr" className="font-mono">{'{{cardNumber}}'}</span> (یا <span dir="ltr" className="font-mono">{'{{bankCard}}'}</span>) و در متن‌های آماده پیامک قرار می‌گیرد.
        </p>
      </div>

      {/* Optional custom SMS template */}
      <div className="space-y-2 pt-1">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="rem-template"
            className="text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            متن دلخواه پیامک (اختیاری — در صورت خالی بودن از متن آماده استفاده می‌شود)
          </label>
          {customTemplate && (
            <button
              type="button"
              onClick={() => {
                setCustomTemplate('');
                setSavedNotice(false);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>بازگشت به متن آماده</span>
            </button>
          )}
        </div>
        <textarea
          ref={templateRef}
          id="rem-template"
          rows={3}
          maxLength={LIMITS.REMINDER_TEMPLATE_MAX}
          value={customTemplate}
          onChange={(e) => {
            setCustomTemplate(e.target.value);
            setSavedNotice(false);
          }}
          placeholder="مثال: سلام {name} عزیز، مبلغ {amount} از تاریخ {dueDate} تا امروز {{delay}} است که پرداخت نشده. لطفاً به شماره کارت {{cardNumber}} واریز کنید. سپاس از شما {shopName}"
          className="w-full rounded-2xl glass-input px-3.5 py-2.5 text-sm leading-relaxed placeholder:text-slate-400"
        />
        <div className="flex flex-wrap gap-1.5">
          {REMINDER_TOKENS.map((t) => (
            <button
              key={t.token}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleInsertToken(t.token)}
              className="px-2 py-1 rounded-lg bg-white/35 dark:bg-white/6 border border-white/55 dark:border-white/12 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-white/55 dark:hover:bg-white/12 transition-colors"
            >
              + {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live Preview */}
      <div className="rounded-2xl bg-white/30 dark:bg-black/20 border border-white/55 dark:border-white/12 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            پیش‌نمایش پیامک:
          </p>
          <button
            type="button"
            onClick={() => {
              void copyTextToClipboard(previewText).then((ok) => {
                if (ok) {
                  setPreviewCopied(true);
                  window.setTimeout(() => setPreviewCopied(false), 2200);
                }
              });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/45 dark:bg-white/8 hover:bg-white/65 dark:hover:bg-white/14 border border-white/60 dark:border-white/14 text-[11px] font-semibold text-emerald-900 dark:text-emerald-200 transition-colors"
          >
            {previewCopied ? (
              <Check className="w-3 h-3 shrink-0" />
            ) : (
              <Copy className="w-3 h-3 shrink-0" />
            )}
            <span>{previewCopied ? 'متن پیامک کپی شد' : 'کپی متن پیامک'}</span>
          </button>
        </div>
        <p className="text-xs text-slate-800 dark:text-slate-100 whitespace-pre-line leading-relaxed">
          {previewText}
        </p>
      </div>

      <div className="pt-1 flex items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 rounded-xl glass-btn-primary disabled:opacity-60 px-5 py-2.5 text-sm font-medium min-h-[42px]"
        >
          {savedNotice ? <Check className="w-4 h-4" /> : null}
          <span>
            {saving ? 'در حال ذخیره...' : savedNotice ? 'تنظیمات ذخیره شد' : 'ذخیره تنظیمات یادآور'}
          </span>
        </button>
      </div>
    </form>
  );
};
