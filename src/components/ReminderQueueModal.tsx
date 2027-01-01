import React, { useState } from 'react';
import { BellRing, Check, CheckCheck, Copy, MessageSquare, X } from 'lucide-react';
import type { CurrencyUnit, ReminderSettings } from '../types';
import { buildSmsHref, copyTextToClipboard, formatMoney, formatPersianDate, getTodayISO } from '../utils/format';
import { type EligibleReminder, renderReminderMessage } from '../utils/reminderUtils';

interface Props {
  items: EligibleReminder[];
  reminderSettings: ReminderSettings;
  shopName: string;
  shopPhone?: string;
  currency: CurrencyUnit;
  onMarkReminded: (customerId: string, dateISO: string) => Promise<void>;
  onClose: () => void;
}

export const ReminderQueueModal: React.FC<Props> = ({
  items,
  reminderSettings,
  shopName,
  shopPhone,
  currency,
  onMarkReminded,
  onClose,
}) => {
  const todayISO = getTodayISO();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmSmsId, setConfirmSmsId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2200);
    }
  };

  const handleMarkSent = async (customerId: string) => {
    if (busyId) return;
    setBusyId(customerId);
    setSaveError(null);
    try {
      await onMarkReminded(customerId, todayISO);
      setSentIds((prev) => ({ ...prev, [customerId]: true }));
    } catch {
      setSaveError('ذخیره تاریخ یادآوری انجام نشد. لطفاً دوباره تلاش کنید.');
    } finally {
      setBusyId(null);
    }
  };

  const visibleItems = items.filter((item) => !sentIds[item.customer.id]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/32 dark:bg-slate-950/55 backdrop-blur-md p-0 sm:p-4 animate-glass-fade"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="صف یادآوری سررسید بدهی"
    >
      <div
        className="w-full sm:max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl glass-sheet p-5 sm:p-6 pb-safe animate-glass-pop overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-slate-400/50 dark:bg-slate-600 mx-auto mb-2 sm:hidden shrink-0" />

        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-900/10 dark:border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-800 dark:text-amber-200 shrink-0">
              <BellRing className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                صف یادآوری سررسید امروز
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                {new Intl.NumberFormat('fa-IR').format(visibleItems.length)} مشتری واجد شرایط ارسال یادآور
              </p>
            </div>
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

        <div className="flex-1 min-h-0 overflow-y-auto py-3.5 space-y-3 pl-1">
          {visibleItems.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <CheckCheck className="w-10 h-10 mx-auto text-emerald-600 dark:text-emerald-400" />
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                تمام یادآورهای امروز رسیدگی شدند
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                این مشتریان تا {new Intl.NumberFormat('fa-IR').format(reminderSettings.repeatEveryDays)} روز آینده دوباره در صف قرار نمی‌گیرند.
              </p>
            </div>
          ) : (
            visibleItems.map(({ customer, daysOverdue }) => {
              const message = renderReminderMessage(
                customer,
                reminderSettings,
                shopName,
                shopPhone,
                currency,
                todayISO
              );
              const hasPhone = Boolean(customer.phone.trim());
              const smsHref = hasPhone ? buildSmsHref(customer.phone, message) : '#';

              return (
                <div
                  key={customer.id}
                  className="rounded-2xl bg-white/40 dark:bg-white/6 border border-white/65 dark:border-white/14 p-3.5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {customer.name}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {hasPhone ? (
                          <span dir="ltr">{customer.phone}</span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-300 font-medium">
                            بدون شماره تماس
                          </span>
                        )}
                        <span className="text-rose-700 dark:text-rose-300 font-semibold">
                          {daysOverdue === 0
                            ? 'سررسید امروز'
                            : `${new Intl.NumberFormat('fa-IR').format(daysOverdue)} روز تأخیر`}
                        </span>
                      </p>
                      {customer.lastRemindedDate && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          آخرین یادآوری: {formatPersianDate(customer.lastRemindedDate)}
                        </p>
                      )}
                    </div>
                    <div className="text-left shrink-0">
                      <p className="text-sm font-extrabold text-rose-700 dark:text-rose-300 tabular-nums">
                        {formatMoney(customer.balance)}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">{currency}</p>
                    </div>
                  </div>

                  <p className="rounded-xl bg-slate-900/5 dark:bg-black/25 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed max-h-24 overflow-y-auto">
                    {message}
                  </p>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopy(customer.id, message)}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1 rounded-xl glass-btn-primary text-xs font-semibold px-1.5"
                    >
                      {copiedId === customer.id ? (
                        <Check className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{copiedId === customer.id ? 'کپی شد' : 'کپی متن'}</span>
                    </button>
                    {hasPhone ? (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmSmsId((prev) => (prev === customer.id ? null : customer.id))
                        }
                        className="min-h-[38px] inline-flex items-center justify-center gap-1 rounded-xl glass-btn text-xs font-semibold"
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                        <span>اپ پیامک</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="min-h-[38px] inline-flex items-center justify-center gap-1 rounded-xl glass-btn text-xs font-semibold opacity-45"
                      >
                        بدون شماره
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === customer.id}
                      onClick={() => void handleMarkSent(customer.id)}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1 rounded-xl glass-btn !border-emerald-500/40 dark:!border-emerald-400/35 text-xs font-semibold text-emerald-900 dark:text-emerald-200 disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{busyId === customer.id ? '...' : 'ثبت ارسال'}</span>
                    </button>
                  </div>

                  {copiedId === customer.id && (
                    <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 text-center">
                      متن پیامک کپی شد
                    </p>
                  )}

                  {confirmSmsId === customer.id && hasPhone && (
                    <div className="rounded-xl border border-amber-400/50 bg-amber-500/12 p-2.5 space-y-2 text-[11px]">
                      <p className="font-semibold text-amber-950 dark:text-amber-100">
                        آیا برنامه پیامک گوشی باز شود؟
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <a
                          href={smsHref}
                          onClick={() => {
                            setConfirmSmsId(null);
                            void handleMarkSent(customer.id);
                          }}
                          className="min-h-[34px] inline-flex items-center justify-center gap-1 rounded-lg glass-btn-primary font-semibold"
                        >
                          <MessageSquare className="w-3 h-3 shrink-0" />
                          <span>بله، باز شود</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => setConfirmSmsId(null)}
                          className="min-h-[34px] rounded-lg glass-btn font-semibold"
                        >
                          انصراف
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {saveError && (
          <p className="text-[11px] text-center text-red-700 dark:text-red-300 pt-1 shrink-0 leading-relaxed">
            {saveError}
          </p>
        )}

        <p className="text-[11px] text-center text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-900/8 dark:border-white/8 shrink-0 leading-relaxed">
          متن پیامک با یک لمس کپی می‌شود. باز کردن اپ پیامک فقط پس از تأیید شما انجام خواهد شد.
        </p>
      </div>
    </div>
  );
};
