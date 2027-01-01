import React, { useMemo, useState } from 'react';
import { Check, Copy, MessageSquare, X } from 'lucide-react';
import type { CurrencyUnit, Customer, ReminderSettings, ReminderTone } from '../types';
import { buildSmsHref, copyTextToClipboard, formatMoney, getTodayISO } from '../utils/format';
import {
  buildBuiltinReminderText,
  DEFAULT_REMINDER_SETTINGS,
  normalizeBankCards,
  REMINDER_TONE_OPTIONS,
  renderReminderMessage,
  resolveDefaultCardNumber,
} from '../utils/reminderUtils';

interface Props {
  customer: Customer;
  shopName: string;
  shopPhone?: string;
  currency: CurrencyUnit;
  reminderSettings?: ReminderSettings;
  onMarkReminded?: (customerId: string, dateISO: string) => Promise<void>;
  onClose: () => void;
}

export const SmsReminderModal: React.FC<Props> = ({
  customer,
  shopName,
  shopPhone,
  currency,
  reminderSettings,
  onMarkReminded,
  onClose,
}) => {
  const effectiveSettings = reminderSettings ?? DEFAULT_REMINDER_SETTINGS;
  const todayISO = getTodayISO();
  const bankCards = useMemo(
    () => normalizeBankCards(effectiveSettings.bankCards),
    [effectiveSettings.bankCards]
  );
  const initialCardNumber = useMemo(
    () => resolveDefaultCardNumber(effectiveSettings),
    [effectiveSettings]
  );
  const [selectedCardNumber, setSelectedCardNumber] = useState(initialCardNumber);

  const initialTemplate: ReminderTone = customer.dueDate
    ? effectiveSettings.tone
    : effectiveSettings.tone === 'due'
      ? 'friendly'
      : effectiveSettings.tone;

  const [selectedTemplate, setSelectedTemplate] = useState<ReminderTone>(initialTemplate);
  const [message, setMessage] = useState(() =>
    effectiveSettings.customTemplate.trim()
      ? renderReminderMessage(
          customer,
          effectiveSettings,
          shopName,
          shopPhone,
          currency,
          todayISO,
          initialCardNumber
        )
      : buildBuiltinReminderText(initialTemplate, customer, shopName, shopPhone, currency, {
          todayISO,
          cardNumber: initialCardNumber,
        })
  );
  const [copied, setCopied] = useState(false);
  const [confirmOpenSms, setConfirmOpenSms] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const hasPhone = Boolean(customer.phone.trim());
  const smsHref = useMemo(
    () => (hasPhone ? buildSmsHref(customer.phone, message) : '#'),
    [hasPhone, customer.phone, message]
  );

  const handleSelectTemplate = (key: ReminderTone) => {
    setSelectedTemplate(key);
    setMessage(
      buildBuiltinReminderText(key, customer, shopName, shopPhone, currency, {
        todayISO,
        cardNumber: selectedCardNumber,
      })
    );
    setCopied(false);
  };

  const handleSelectCard = (cardNum: string) => {
    setSelectedCardNumber(cardNum);
    setMessage(
      effectiveSettings.customTemplate.trim()
        ? renderReminderMessage(
            customer,
            effectiveSettings,
            shopName,
            shopPhone,
            currency,
            todayISO,
            cardNum
          )
        : buildBuiltinReminderText(selectedTemplate, customer, shopName, shopPhone, currency, {
            todayISO,
            cardNumber: cardNum,
          })
    );
    setCopied(false);
  };

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(message);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/32 dark:bg-slate-950/55 backdrop-blur-md p-0 sm:p-4 animate-glass-fade"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="یادآور پیامکی بدهی"
    >
      <div
        className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl glass-sheet p-5 sm:p-6 pb-safe animate-glass-pop space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-slate-400/50 dark:bg-slate-600 mx-auto mb-1 sm:hidden" />

        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-900/10 dark:border-white/10">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
              یادآور پیامکی بدهی
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl glass-btn shrink-0"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Customer summary */}
        <div className="rounded-2xl bg-white/35 dark:bg-white/6 border border-white/60 dark:border-white/14 p-3.5 flex items-center justify-between gap-3 text-sm">
          <div className="min-w-0">
            <p className="font-bold text-slate-900 dark:text-white truncate">{customer.name}</p>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
              {hasPhone ? (
                <span dir="ltr">{customer.phone}</span>
              ) : (
                <span className="text-amber-700 dark:text-amber-300">
                  شماره تماس ثبت نشده است
                </span>
              )}
            </p>
          </div>
          <div className="text-left shrink-0">
            <p className="text-sm font-bold text-rose-700 dark:text-rose-300 tabular-nums">
              {formatMoney(customer.balance)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{currency}</p>
          </div>
        </div>

        {/* Ready-made template pills */}
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            انتخاب متن آماده
          </span>
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-900/8 dark:bg-white/8 border border-white/45 dark:border-white/12">
            {REMINDER_TONE_OPTIONS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => handleSelectTemplate(item.key)}
                className={`min-h-[38px] rounded-xl text-xs font-semibold glass-nav-item ${
                  selectedTemplate === item.key ? 'glass-nav-item-active' : ''
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Optional bank card selector when multiple cards are configured */}
        {bankCards.length > 1 && (
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              انتخاب شماره کارت
            </span>
            <div className="flex flex-wrap gap-1.5">
              {bankCards.map((c) => {
                const active = c.number === selectedCardNumber;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectCard(c.number)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors ${
                      active
                        ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-900 dark:text-emerald-200'
                        : 'bg-white/30 dark:bg-white/6 border-white/55 dark:border-white/12 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span>{c.label || 'کارت'}: </span>
                    <span dir="ltr" className="font-mono tabular-nums">
                      {c.number.slice(-4)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Editable SMS body */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="sms-reminder-text"
              className="font-semibold text-slate-700 dark:text-slate-200"
            >
              متن پیامک (قابل ویرایش)
            </label>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {new Intl.NumberFormat('fa-IR').format(message.length)} کاراکتر
            </span>
          </div>
          <textarea
            id="sms-reminder-text"
            rows={5}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              setCopied(false);
            }}
            className="w-full rounded-2xl glass-input px-3.5 py-3 text-sm leading-relaxed"
          />
        </div>

        {/* Actions: Primary Copy Text + Optional Confirmed SMS App Launch */}
        <div className="space-y-2.5 pt-1">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl glass-btn-primary text-sm font-medium"
            >
              {copied ? (
                <Check className="w-4 h-4 shrink-0" />
              ) : (
                <Copy className="w-4 h-4 shrink-0" />
              )}
              <span>{copied ? 'متن پیامک کپی شد' : 'کپی متن پیامک'}</span>
            </button>
            {hasPhone ? (
              <button
                type="button"
                onClick={() => setConfirmOpenSms((prev) => !prev)}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl glass-btn text-sm font-medium"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>ارسال در پیامک</span>
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl glass-btn text-sm font-medium opacity-50 cursor-not-allowed"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>شماره ثبت نشده</span>
              </button>
            )}
          </div>

          {confirmOpenSms && hasPhone && (
            <div className="rounded-2xl border border-amber-400/50 bg-amber-500/12 p-3 space-y-2 text-xs">
              <p className="font-semibold text-amber-950 dark:text-amber-100 leading-relaxed">
                آیا می‌خواهید برنامه پیامک گوشی با متن بالا باز شود؟
              </p>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={smsHref}
                  onClick={() => {
                    setConfirmOpenSms(false);
                    if (onMarkReminded) {
                      setSaveError(null);
                      void onMarkReminded(customer.id, todayISO).catch(() => {
                        setSaveError('ذخیره تاریخ یادآوری انجام نشد. اتصال اینترنت را بررسی کنید.');
                      });
                    }
                  }}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl glass-btn-primary text-xs font-semibold"
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  <span>بله، باز شود</span>
                </a>
                <button
                  type="button"
                  onClick={() => setConfirmOpenSms(false)}
                  className="min-h-[38px] rounded-xl glass-btn text-xs font-semibold"
                >
                  انصراف
                </button>
              </div>
            </div>
          )}
        </div>

        {copied && (
          <p className="text-xs font-semibold text-center text-emerald-800 dark:text-emerald-300">
            متن پیامک کپی شد
          </p>
        )}

        {saveError && (
          <p className="text-[11px] text-center text-red-700 dark:text-red-300 leading-relaxed">
            {saveError}
          </p>
        )}

        <p className="text-[11px] text-center text-slate-600 dark:text-slate-300 leading-relaxed">
          متن پیامک بدون باز کردن خودکار برنامه پیامک کپی می‌شود. باز کردن اپ پیامک فقط با تأیید شما انجام می‌شود.
        </p>
      </div>
    </div>
  );
};
