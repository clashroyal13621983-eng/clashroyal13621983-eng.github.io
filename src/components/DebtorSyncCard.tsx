import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  RefreshCw,
  Send,
  Settings2,
  Trash2,
  Upload,
  Webhook,
  AlertCircle,
} from 'lucide-react';
import type { DebtorRecord, ShopSettings } from '../types/gamenet';
import {
  clearDebtorSyncQueue,
  exportDebtorsSyncJson,
  getDebtorSyncLogs,
  getDebtorSyncQueue,
  getLocalDebtorSyncToken,
  isDebtorSyncConfigured,
  parseImportedDebtorsJson,
  retryDebtorSyncQueue,
  setLocalDebtorSyncToken,
  subscribeDebtorSyncUpdates,
  syncAllDebtors,
  testDebtorWebhook,
  type DebtorSyncLogEntry,
  type DebtorSyncQueueItem,
} from '../utils/debtorSync';
import { copyTextSafely } from '../utils/messaging';
import { sanitizeWebhookUrl } from '../utils/localPersistence';

interface DebtorSyncCardProps {
  debtors: DebtorRecord[];
  settings?: ShopSettings;
  compact?: boolean;
  onSaveSyncSettings?: (updates: {
    debtorSyncEnabled: boolean;
    debtorWebhookUrl: string;
  }) => Promise<void> | void;
  onImportDebtors?: (debtors: DebtorRecord[]) => Promise<void> | void;
  onOpenSettings?: () => void;
}

export const DebtorSyncCard: React.FC<DebtorSyncCardProps> = ({
  debtors,
  settings,
  compact = false,
  onSaveSyncSettings,
  onImportDebtors,
  onOpenSettings,
}) => {
  const [enabled, setEnabled] = useState<boolean>(
    Boolean(settings?.debtorSyncEnabled),
  );
  const [webhookUrl, setWebhookUrl] = useState<string>(
    settings?.debtorWebhookUrl || '',
  );
  const [token, setToken] = useState<string>(() => getLocalDebtorSyncToken());
  const [queue, setQueue] = useState<DebtorSyncQueueItem[]>(() =>
    getDebtorSyncQueue(),
  );
  const [logs, setLogs] = useState<DebtorSyncLogEntry[]>(() =>
    getDebtorSyncLogs(),
  );
  const [busyAction, setBusyAction] = useState<string>('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null,
  );
  const [copiedJson, setCopiedJson] = useState<boolean>(false);

  useEffect(() => {
    setEnabled(Boolean(settings?.debtorSyncEnabled));
    setWebhookUrl(settings?.debtorWebhookUrl || '');
  }, [settings?.debtorSyncEnabled, settings?.debtorWebhookUrl]);

  useEffect(() => {
    const refresh = () => {
      setQueue(getDebtorSyncQueue());
      setLogs(getDebtorSyncLogs());
      setToken(getLocalDebtorSyncToken());
    };
    return subscribeDebtorSyncUpdates(refresh);
  }, []);

  const configured = settings ? isDebtorSyncConfigured(settings) : false;

  const flash = (ok: boolean, msg: string) => {
    setFeedback({ ok, msg });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const handleSaveConfig = async () => {
    if (!onSaveSyncSettings) return;
    const trimmed = webhookUrl.trim();
    const safe = trimmed ? sanitizeWebhookUrl(trimmed) : '';
    if (trimmed && !safe) {
      flash(
        false,
        'آدرس Webhook معتبر نیست. از https:// یا آدرس شبکه محلی (مثل localhost / 192.168.x.x) استفاده کنید.',
      );
      return;
    }
    setBusyAction('save');
    try {
      setLocalDebtorSyncToken(token);
      await onSaveSyncSettings({
        debtorSyncEnabled: enabled,
        debtorWebhookUrl: safe,
      });
      flash(true, 'تنظیمات همگام‌سازی نرم‌افزار بدهکاران ذخیره شد.');
    } finally {
      setBusyAction('');
    }
  };

  const handleTest = async () => {
    const urlToUse = (webhookUrl || settings?.debtorWebhookUrl || '').trim();
    if (!urlToUse) {
      flash(false, 'ابتدا آدرس Webhook را وارد کنید.');
      return;
    }
    setLocalDebtorSyncToken(token);
    setBusyAction('test');
    try {
      const res = await testDebtorWebhook(urlToUse);
      flash(res.ok, res.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleSyncAll = async () => {
    const urlToUse = (webhookUrl || settings?.debtorWebhookUrl || '').trim();
    if (!urlToUse) {
      flash(false, 'ابتدا در تنظیمات آدرس Webhook نرم‌افزار بدهکاران را ثبت کنید.');
      return;
    }
    setLocalDebtorSyncToken(token);
    setBusyAction('sync');
    try {
      const res = await syncAllDebtors(urlToUse, debtors);
      flash(res.ok, res.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleRetryQueue = async () => {
    setBusyAction('retry');
    try {
      const res = await retryDebtorSyncQueue(
        webhookUrl || settings?.debtorWebhookUrl || '',
      );
      if (res.sent === 0 && res.failed === 0) {
        flash(true, 'صف ارسال مجدد خالی است.');
      } else {
        flash(
          res.failed === 0,
          `نتیجه صف: ${res.sent} مورد ارسال شد، ${res.failed} مورد باقی مانده.`,
        );
      }
    } finally {
      setBusyAction('');
    }
  };

  const handleCopyJson = async () => {
    const json = exportDebtorsSyncJson(debtors);
    const ok = await copyTextSafely(json);
    if (ok) {
      setCopiedJson(true);
      flash(true, 'خروجی JSON بدهکاران کپی شد.');
      window.setTimeout(() => setCopiedJson(false), 2000);
    } else {
      flash(false, 'کپی انجام نشد.');
    }
  };

  const handleDownloadJson = () => {
    try {
      const json = exportDebtorsSyncJson(debtors);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mrfifa-debtors-sync-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash(true, 'فایل JSON بدهکاران دانلود شد.');
    } catch {
      flash(false, 'خطا در دانلود فایل JSON.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportDebtors) return;
    setBusyAction('import');
    try {
      const text = await file.text();
      const parsed = parseImportedDebtorsJson(text);
      if (parsed.error) {
        flash(false, parsed.error);
        return;
      }
      await onImportDebtors(parsed.debtors);
      flash(true, `${parsed.debtors.length} رکورد بدهکار با موفقیت وارد و ادغام شد.`);
    } catch {
      flash(false, 'خطا در وارد کردن فایل JSON.');
    } finally {
      setBusyAction('');
    }
  };

  if (compact) {
    return (
      <div className="rounded-2xl border border-indigo-500/35 bg-indigo-500/10 dark:bg-indigo-950/25 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Webhook className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                هوش مصنوعی / همگام‌سازی نرم‌افزار بدهکاران
              </div>
              <div className="text-[10.5px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                <span
                  className={`inline-block w-2 h-2 rounded-full ${
                    configured ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
                <span>
                  {configured ? 'Webhook فعال' : 'فقط خروجی/ورودی JSON (Webhook غیرفعال)'}
                </span>
                {queue.length > 0 ? (
                  <span className="text-amber-700 dark:text-amber-300 font-bold">
                    · {queue.length} مورد در صف ارسال
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {configured ? (
              <button
                type="button"
                disabled={busyAction !== ''}
                onClick={handleSyncAll}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'sync' ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Send className="w-3 h-3" />
                )}
                <span>ارسال همه</span>
              </button>
            ) : null}
            {queue.length > 0 ? (
              <button
                type="button"
                disabled={busyAction !== ''}
                onClick={handleRetryQueue}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3 h-3" />
                <span>تلاش صف ({queue.length})</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-white text-[11px] font-bold cursor-pointer"
            >
              {copiedJson ? (
                <Check className="w-3 h-3 text-emerald-400" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>کپی JSON</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-200/85 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-800 dark:text-slate-100 text-[11px] font-bold cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>دانلود JSON</span>
            </button>
            {onImportDebtors ? (
              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/35 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold cursor-pointer">
                <Upload className="w-3 h-3" />
                <span>ورود JSON</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={handleImportFile}
                />
              </label>
            ) : null}
            {onOpenSettings ? (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-500/40 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-500/15 text-[11px] font-bold cursor-pointer"
              >
                <Settings2 className="w-3 h-3" />
                <span>تنظیمات</span>
              </button>
            ) : null}
          </div>
        </div>
        {feedback ? (
          <div
            className={`text-[11px] font-bold px-2.5 py-1.5 rounded-lg border ${
              feedback.ok
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-500/15 border-rose-500/35 text-rose-800 dark:text-rose-200'
            }`}
          >
            {feedback.msg}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="glass-card-surface rounded-2xl border border-slate-300/75 dark:border-white/10 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <Webhook className="w-5 h-5 text-indigo-500 dark:text-indigo-400 shrink-0" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              هوش مصنوعی / همگام‌سازی نرم‌افزار بدهکاران مغازه
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              ارسال خودکار ایجاد، ویرایش، تسویه و حذف بدهکاران از طریق Webhook و تبادل فایل JSON
            </p>
          </div>
        </div>
        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="w-4 h-4 accent-indigo-600 rounded"
          />
          <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
            فعال‌سازی همگام‌سازی خودکار
          </span>
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            آدرس Webhook نرم‌افزار بدهکاران
          </span>
          <input
            type="url"
            dir="ltr"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://example.com/api/debtors-webhook"
            className="w-full bg-white/80 dark:bg-black/45 border border-slate-300/80 dark:border-white/15 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
          />
          <span className="block text-[10.5px] text-slate-500 dark:text-slate-400">
            فقط آدرس‌های https:// یا شبکه محلی (localhost / 192.168.x.x) پذیرفته می‌شوند.
          </span>
        </label>

        <label className="block space-y-1">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            کلید امنیتی / توکن همگام‌سازی (فقط روی همین دستگاه)
          </span>
          <input
            type="password"
            dir="ltr"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="اختیاری — در فضای ابری ذخیره نمی‌شود"
            className="w-full bg-white/80 dark:bg-black/45 border border-slate-300/80 dark:border-white/15 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
          />
          <span className="block text-[10.5px] text-slate-500 dark:text-slate-400">
            برای امنیت بیشتر فقط در LocalStorage همین مرورگر نگهداری می‌شود و در Firestore ذخیره نمی‌گردد.
          </span>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busyAction !== ''}
          onClick={handleSaveConfig}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {busyAction === 'save' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5" />
          )}
          <span>ذخیره تنظیمات همگام‌سازی</span>
        </button>

        <button
          type="button"
          disabled={busyAction !== ''}
          onClick={handleTest}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {busyAction === 'test' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Webhook className="w-3.5 h-3.5" />
          )}
          <span>تست اتصال Webhook</span>
        </button>

        <button
          type="button"
          disabled={busyAction !== ''}
          onClick={handleSyncAll}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {busyAction === 'sync' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Send className="w-3.5 h-3.5" />
          )}
          <span>همگام‌سازی کامل ({debtors.length})</span>
        </button>

        <button
          type="button"
          onClick={handleCopyJson}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 dark:bg-white/10 dark:hover:bg-white/15 text-white text-xs font-bold cursor-pointer"
        >
          {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>کپی JSON</span>
        </button>

        <button
          type="button"
          onClick={handleDownloadJson}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-200/85 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-800 dark:text-slate-100 text-xs font-bold cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>دانلود JSON</span>
        </button>

        {onImportDebtors ? (
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 text-xs font-bold cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>ورود از JSON</span>
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleImportFile}
            />
          </label>
        ) : null}
      </div>

      {queue.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-500/10 border border-amber-500/35 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          <span className="font-bold">
            {queue.length} رویداد بدهکاری در صف ارسال مجدد (آفلاین یا خطای موقت) قرار دارد.
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busyAction !== ''}
              onClick={handleRetryQueue}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>ارسال مجدد</span>
            </button>
            <button
              type="button"
              onClick={() => {
                clearDebtorSyncQueue();
                flash(true, 'صف ارسال مجدد پاک شد.');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-700 dark:text-rose-200 text-[11px] font-bold cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>پاک کردن صف</span>
            </button>
          </div>
        </div>
      ) : null}

      {feedback ? (
        <div
          className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold border ${
            feedback.ok
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-500/15 border-rose-500/35 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.msg}</span>
        </div>
      ) : null}

      {logs.length > 0 ? (
        <div className="space-y-1.5 pt-2 border-t border-slate-200/80 dark:border-white/10">
          <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
            آخرین وضعیت ارسال‌ها:
          </div>
          <div className="max-h-32 overflow-y-auto space-y-1">
            {logs.slice(0, 8).map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] px-2.5 py-1 rounded-lg bg-slate-100/80 dark:bg-black/30 border border-slate-200/80 dark:border-white/5"
              >
                <span className={item.ok ? 'text-emerald-700 dark:text-emerald-300 font-bold' : 'text-rose-700 dark:text-rose-300 font-bold'}>
                  {item.ok ? 'موفق' : 'ناموفق'} · {item.message}
                </span>
                <span className="font-digits text-slate-500 dark:text-slate-400">
                  {item.jalaliDate} {item.jalaliTime}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
};
