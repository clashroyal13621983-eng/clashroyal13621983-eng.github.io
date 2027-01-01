import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  DatabaseBackup,
  Download,
  Fingerprint,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Upload,
} from 'lucide-react';
import type {
  CurrencyUnit,
  Customer,
  ReminderSettings,
  SharedAiContext,
  ShopSettings,
} from '../types';
import { LIMITS } from '../types';
import type { ThemeMode } from '../hooks/useTheme';
import {
  exportFullBackup,
  getLastBackupDate,
  parseBackupFile,
  restoreBackupMerge,
  type BackupFileData,
} from '../services/exportService';
import { exportCustomersCSV, formatPersianDate } from '../utils/format';
import { PWAInstallButton } from './PWAInstallButton';
import { ReminderSettingsCard } from './ReminderSettingsCard';

interface Props {
  user: User;
  settings: ShopSettings | null;
  customers: Customer[];
  theme: ThemeMode;
  hasPin: boolean;
  biometricEnabled: boolean;
  biometricSupported: boolean;
  onSetPin: (pin: string) => Promise<void>;
  onEnableBiometric: () => Promise<void>;
  onDisableBiometric: () => void;
  onClearPin: () => void;
  onLockNow: () => void;
  onToggleTheme: () => void;
  onSaveSettings: (payload: {
    shopName: string;
    ownerName: string;
    shopPhone: string;
    currency: CurrencyUnit;
  }) => Promise<void>;
  onSaveReminderSettings: (next: ReminderSettings) => Promise<void>;
  reminderSettings?: ReminderSettings;
  eligibleReminderCount: number;
  onOpenReminderQueue: () => void;
  sharedDebtorsCount?: number;
  sharedAiContext?: SharedAiContext | null;
  syncingMigration?: boolean;
  onSyncAllSharedDebtors?: () => Promise<{ migratedCount: number; skippedCount: number }>;
  onSignOut: () => Promise<void>;
}

export const SettingsView: React.FC<Props> = ({
  user,
  settings,
  customers,
  theme,
  hasPin,
  biometricEnabled,
  biometricSupported,
  onSetPin,
  onEnableBiometric,
  onDisableBiometric,
  onClearPin,
  onLockNow,
  onToggleTheme,
  onSaveSettings,
  onSaveReminderSettings,
  reminderSettings,
  eligibleReminderCount,
  onOpenReminderQueue,
  sharedDebtorsCount = 0,
  sharedAiContext,
  syncingMigration = false,
  onSyncAllSharedDebtors,
  onSignOut,
}) => {
  const [shopName, setShopName] = useState(settings?.shopName || 'دفتر حساب');
  const [ownerName, setOwnerName] = useState(settings?.ownerName || user.displayName || '');
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);
  const [shopPhone, setShopPhone] = useState(settings?.shopPhone || '');
  const [currency, setCurrency] = useState<CurrencyUnit>(settings?.currency || 'تومان');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Backup & Restore state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(() => getLastBackupDate());
  const [backupBusy, setBackupBusy] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<BackupFileData | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  // PIN Lock state
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);

  // MRFIFA Shared Sync state
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setShopName(settings.shopName);
      setOwnerName(settings.ownerName);
      setShopPhone(settings.shopPhone);
      setCurrency(settings.currency);
    }
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSaveSettings({ shopName, ownerName, shopPhone, currency });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره تنظیمات');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadBackup = async () => {
    setBackupBusy(true);
    setBackupMsg(null);
    setError(null);
    try {
      await exportFullBackup(user.uid, settings, customers);
      setLastBackup(getLastBackupDate());
      setBackupMsg('فایل پشتیبان کامل با موفقیت ذخیره شد.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در تهیه نسخه پشتیبان');
    } finally {
      setBackupBusy(false);
    }
  };

  const handlePickRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setBackupMsg(null);
    try {
      const text = await file.text();
      const parsed = parseBackupFile(text);
      setPendingRestore(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فایل پشتیبان نامعتبر است.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setBackupBusy(true);
    setError(null);
    setBackupMsg(null);
    try {
      const result = await restoreBackupMerge(user.uid, pendingRestore);
      setPendingRestore(null);
      setBackupMsg(
        `بازیابی ایمن انجام شد: ${result.addedCustomers} مشتری و ${result.addedTransactions} تراکنش جدید اضافه شد (${result.skippedExisting} مورد تکراری بدون تغییر باقی ماند).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در بازیابی اطلاعات');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    setError(null);
    try {
      await onSetPin(newPin);
      setNewPin('');
      setPinMsg('رمز ورود شخصی روی این دستگاه فعال شد.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ثبت رمز ورود');
    }
  };

  const handleToggleBiometric = async () => {
    setPinMsg(null);
    setError(null);
    if (biometricEnabled) {
      onDisableBiometric();
      setPinMsg('ورود با اثر انگشت غیرفعال شد.');
      return;
    }
    try {
      await onEnableBiometric();
      setPinMsg('ورود با اثر انگشت دستگاه با موفقیت فعال شد.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فعال‌سازی اثر انگشت ناموفق بود.');
    }
  };

  const handleManualSharedSync = async () => {
    if (!onSyncAllSharedDebtors || syncingMigration) return;
    setSyncMsg(null);
    setError(null);
    try {
      const result = await onSyncAllSharedDebtors();
      setSyncMsg(
        result.migratedCount > 0
          ? `همگام‌سازی انجام شد: ${new Intl.NumberFormat('fa-IR').format(result.migratedCount)} بدهکار جدید ارسال شد (${new Intl.NumberFormat('fa-IR').format(result.skippedCount)} مورد از قبل موجود و بدون تغییر ماند).`
          : `تمام ${new Intl.NumberFormat('fa-IR').format(result.skippedCount)} پرونده از قبل در مجموعه مشترک همگام بود.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در همگام‌سازی بدهکاران مشترک');
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          تنظیمات و پشتیبان‌گیری
        </h1>
        <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
          مشخصات مغازه، حفظ اطلاعات، همگام‌سازی و رمز ورود
        </p>
      </div>

      {error && (
        <p className="rounded-2xl border border-red-300/70 dark:border-red-500/40 bg-red-500/12 px-4 py-3 text-sm text-red-800 dark:text-red-200 backdrop-blur-md">
          {error}
        </p>
      )}

      {/* Shop Profile Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4"
      >
        <h2 className="text-base font-bold text-slate-900 dark:text-white pb-3 border-b border-slate-900/10 dark:border-white/10">
          مشخصات مغازه
        </h2>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="shopName" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              نام مغازه / فروشگاه
            </label>
            <input
              id="shopName"
              type="text"
              required
              maxLength={LIMITS.SHOP_NAME_MAX}
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="w-full min-h-[42px] rounded-xl glass-input px-3.5 py-2 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ownerName" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              نام صاحب مغازه
            </label>
            <input
              id="ownerName"
              type="text"
              maxLength={LIMITS.OWNER_NAME_MAX}
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full min-h-[42px] rounded-xl glass-input px-3.5 py-2 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="shopPhone" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              شماره تماس مغازه (اختیاری)
            </label>
            <input
              id="shopPhone"
              type="tel"
              dir="ltr"
              maxLength={LIMITS.PHONE_MAX}
              value={shopPhone}
              onChange={(e) => setShopPhone(e.target.value)}
              placeholder="0912..."
              className="w-full min-h-[42px] rounded-xl glass-input px-3.5 py-2 text-sm text-right tabular-nums placeholder:text-slate-400"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              واحد پول
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-900/8 dark:bg-white/8 border border-white/45 dark:border-white/12 backdrop-blur-md min-h-[42px]">
              {(['تومان', 'ریال'] as CurrencyUnit[]).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => setCurrency(unit)}
                  className={`rounded-lg text-sm font-semibold glass-nav-item ${
                    currency === unit ? 'glass-nav-item-active' : ''
                  }`}
                >
                  {unit}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-2 flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-xl glass-btn-primary disabled:opacity-60 px-5 py-2.5 text-sm font-medium min-h-[42px]"
          >
            {savedNotice ? <Check className="w-4 h-4" /> : null}
            <span>{saving ? 'در حال ذخیره...' : savedNotice ? 'ذخیره شد' : 'ذخیره تغییرات'}</span>
          </button>
        </div>
      </form>

      {/* Automated Due-Date SMS Reminder Rules */}
      <ReminderSettingsCard
        settings={reminderSettings ?? settings?.reminderSettings}
        shopName={shopName}
        shopPhone={shopPhone}
        currency={currency}
        sampleCustomer={customers.find((c) => c.balance > 0) ?? null}
        eligibleCount={eligibleReminderCount}
        onSave={onSaveReminderSettings}
        onOpenQueue={onOpenReminderQueue}
      />

      {/* Personal Device PIN & Fingerprint Lock */}
      <section className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-900/10 dark:border-white/10">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              قفل برنامه (رمز و اثر انگشت)
            </h2>
          </div>
          {hasPin && (
            <button
              type="button"
              onClick={onLockNow}
              className="rounded-xl glass-btn px-3 py-1.5 text-xs font-semibold min-h-[36px]"
            >
              قفل فوری
            </button>
          )}
        </div>

        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          وضعیت رمز: <strong>{hasPin ? 'فعال' : 'غیرفعال'}</strong>. با فعال کردن رمز ۴ تا ۶ رقمی، برای باز کردن برنامه روی این دستگاه رمز درخواست می‌شود.
        </p>

        {pinMsg && (
          <p className="rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
            {pinMsg}
          </p>
        )}

        <form onSubmit={(e) => void handleSavePin(e)} className="flex flex-wrap items-center gap-2.5">
          <input
            type="password"
            inputMode="numeric"
            dir="ltr"
            maxLength={6}
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/[^0-9]/g, ''))}
            placeholder="رمز ۴ تا ۶ رقمی"
            className="w-44 min-h-[42px] rounded-xl glass-input px-3.5 py-2 text-sm text-center tabular-nums placeholder:text-slate-400"
          />
          <button
            type="submit"
            disabled={newPin.length < 4}
            className="rounded-xl glass-btn-primary disabled:opacity-50 px-4 py-2 text-sm font-medium min-h-[42px]"
          >
            {hasPin ? 'تغییر رمز' : 'فعال‌سازی رمز'}
          </button>
          {hasPin && (
            <button
              type="button"
              onClick={() => {
                onClearPin();
                setPinMsg('رمز ورود و قفل اثر انگشت غیرفعال شدند.');
              }}
              className="rounded-xl glass-btn !border-red-300/70 dark:!border-red-500/35 !text-red-700 dark:!text-red-300 px-4 py-2 text-sm font-medium min-h-[42px]"
            >
              حذف قفل
            </button>
          )}
        </form>

        {/* Biometric (WebAuthn Platform Fingerprint / Face ID) */}
        <div className="pt-4 border-t border-slate-900/10 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Fingerprint className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
              <span>باز کردن با اثر انگشت / تشخیص چهره</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {!biometricSupported
                ? 'این مرورگر یا پنجره از حسگر اثر انگشت وب پشتیبانی نمی‌کند؛ برای استفاده از اثر انگشت، برنامه را مستقیماً روی مرورگر گوشی یا سیستم (HTTPS) باز کنید.'
                : !hasPin
                  ? 'ابتدا یک رمز ۴ تا ۶ رقمی ثبت کنید تا به‌عنوان روش پشتیبان فعال باشد.'
                  : biometricEnabled
                    ? 'فعال است — هنگام باز کردن برنامه می‌توانید با اثر انگشت یا رمز وارد شوید.'
                    : 'غیرفعال — با زدن دکمه مقابل، اثر انگشت همین دستگاه را ثبت کنید.'}
            </p>
          </div>

          <button
            type="button"
            disabled={!biometricSupported || (!hasPin && !biometricEnabled)}
            onClick={() => void handleToggleBiometric()}
            className={`shrink-0 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold min-h-[42px] disabled:opacity-50 ${
              biometricEnabled
                ? 'glass-btn !border-rose-300/70 dark:!border-rose-500/35 !text-rose-700 dark:!text-rose-300'
                : 'glass-btn !border-emerald-500/45 dark:!border-emerald-400/35 !text-emerald-900 dark:!text-emerald-200'
            }`}
          >
            <Fingerprint className="w-4 h-4" />
            <span>{biometricEnabled ? 'غیرفعال کردن' : 'فعال‌سازی اثر انگشت'}</span>
          </button>
        </div>
      </section>

      {/* Full Backup & Conflict-Safe Restore */}
      <section className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-900/10 dark:border-white/10">
          <DatabaseBackup className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            پشتیبان‌گیری و بازیابی ایمن
          </h2>
        </div>

        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          نسخه پشتیبان کامل (JSON) شامل تمام مشتریان، تراکنش‌ها، تخصیص‌ها و سوابق اصلاحات است. هنگام بازیابی، موارد تکراری دوباره ثبت نمی‌شوند و اطلاعات فعلی حذف نخواهد شد.
          {lastBackup && (
            <span className="block mt-1 font-medium text-emerald-800 dark:text-emerald-300 tabular-nums">
              آخرین پشتیبان‌گیری: {formatPersianDate(lastBackup.slice(0, 10))}
            </span>
          )}
        </p>

        {backupMsg && (
          <p className="rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
            {backupMsg}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleDownloadBackup()}
            className="inline-flex items-center justify-center gap-2 rounded-xl glass-btn-primary disabled:opacity-50 px-4 py-2 text-sm font-medium min-h-[42px]"
          >
            <Download className="w-4 h-4" />
            <span>{backupBusy ? 'در حال آماده‌سازی...' : 'دانلود پشتیبان کامل'}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handlePickRestoreFile(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 rounded-xl glass-btn disabled:opacity-50 px-4 py-2 text-sm font-medium min-h-[42px]"
          >
            <Upload className="w-4 h-4" />
            <span>بازیابی از فایل</span>
          </button>

          <button
            type="button"
            disabled={customers.length === 0}
            onClick={() => exportCustomersCSV(customers, currency, shopName)}
            className="inline-flex items-center justify-center gap-2 rounded-xl glass-btn disabled:opacity-50 px-4 py-2 text-sm font-medium min-h-[42px]"
          >
            <Download className="w-4 h-4" />
            <span>لیست CSV</span>
          </button>
        </div>

        {pendingRestore && (
          <div className="rounded-2xl bg-amber-500/12 border border-amber-500/35 p-4 space-y-3 text-xs">
            <p className="font-semibold text-amber-900 dark:text-amber-200">
              پیش‌نمایش فایل پشتیبان (ادغام ایمن بدون حذف اطلاعات فعلی)
            </p>
            <p className="text-slate-800 dark:text-slate-200 tabular-nums">
              {pendingRestore.customers.length} مشتری · {pendingRestore.transactions.length} تراکنش ·{' '}
              {pendingRestore.allocations.length} تخصیص · {pendingRestore.revisions.length} اصلاحیه
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => void handleConfirmRestore()}
                className="rounded-xl glass-btn-primary px-4 py-2 text-xs font-semibold min-h-[38px]"
              >
                تأیید و ادغام ایمن
              </button>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="rounded-xl glass-btn px-4 py-2 text-xs font-semibold min-h-[38px]"
              >
                انصراف
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Two-Way Real-Time Sync with MRFIFA GAME */}
      <section className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-900/10 dark:border-white/10">
          <div className="flex items-center gap-2">
            <RefreshCw className={`w-4 h-4 text-emerald-700 dark:text-emerald-300 ${syncingMigration ? 'animate-spin' : ''}`} />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              همگام‌سازی دوطرفه با MRFIFA
            </h2>
          </div>
          <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums">
            {new Intl.NumberFormat('fa-IR').format(sharedDebtorsCount)} سند مشترک
          </span>
        </div>

        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          تغییرات مشتریان، بدهی‌ها و تسویه‌ها به‌صورت لحظه‌ای از طریق مجموعه مشترک <span dir="ltr" className="font-mono text-[11px]">shared_debtors</span> با برنامه MRFIFA همگام می‌شوند. در صورت قطع اینترنت، تغییرات در حافظه آفلاین دستگاه ذخیره و پس از اتصال ارسال می‌شوند.
        </p>

        {sharedAiContext && (
          <div className="rounded-2xl border border-white/55 dark:border-white/12 bg-white/35 dark:bg-white/6 p-3 space-y-1 text-xs leading-relaxed">
            <p className="font-semibold text-slate-900 dark:text-white">
              وضعیت مشترک هوش مصنوعی
            </p>
            <p className="text-slate-700 dark:text-slate-200">{sharedAiContext.summaryText}</p>
            {sharedAiContext.mrfifaSummary?.trim() && (
              <p className="text-emerald-800 dark:text-emerald-300 pt-1 border-t border-slate-900/8 dark:border-white/10">
                گزارش MRFIFA: {sharedAiContext.mrfifaSummary}
              </p>
            )}
          </div>
        )}

        {syncMsg && (
          <p className="rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
            {syncMsg}
          </p>
        )}

        {onSyncAllSharedDebtors && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={syncingMigration}
              onClick={() => void handleManualSharedSync()}
              className="inline-flex items-center justify-center gap-2 rounded-xl glass-btn disabled:opacity-50 px-4 py-2 text-sm font-medium min-h-[42px]"
            >
              <RefreshCw className={`w-4 h-4 ${syncingMigration ? 'animate-spin' : ''}`} />
              <span>
                {syncingMigration
                  ? 'در حال همگام‌سازی...'
                  : 'مهاجرت / همگام‌سازی همه بدهکاران'}
              </span>
            </button>
          </div>
        )}
      </section>

      {/* Install & Appearance */}
      <section className="rounded-3xl glass-panel divide-y divide-slate-900/10 dark:divide-white/10">
        <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              نصب روی گوشی و کامپیوتر
            </h2>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              برنامه را روی اندروید، آیفون یا ویندوز نصب کنید تا بدون مرورگر و حتی آفلاین استفاده کنید.
            </p>
          </div>
          <PWAInstallButton variant="card" />
        </div>

        <div className="p-5 sm:p-6 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              ظاهر برنامه
            </h2>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
              حالت فعلی: {theme === 'dark' ? 'تیره' : 'روشن'}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 rounded-xl glass-btn px-4 py-2 text-sm font-medium min-h-[42px] whitespace-nowrap"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{theme === 'dark' ? 'حالت روشن' : 'حالت تیره'}</span>
          </button>
        </div>
      </section>

      {/* Cloud Account */}
      <section className="rounded-3xl glass-panel p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'کاربر'}
              className="w-10 h-10 rounded-full object-cover shrink-0 border border-white/70 dark:border-white/20"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-emerald-500/18 text-emerald-900 dark:text-emerald-200 flex items-center justify-center font-semibold shrink-0">
              {(user.displayName || user.email || 'ک').slice(0, 1)}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
              {user.displayName || 'صاحب فروشگاه'}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 truncate" dir="ltr">
              {user.email}
            </p>
            <p
              className={`text-xs mt-0.5 inline-flex items-center gap-1 ${
                isOnline
                  ? 'text-emerald-800 dark:text-emerald-300'
                  : 'text-amber-800 dark:text-amber-300'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isOnline
                  ? 'متصل به همگام‌سازی ابری Firebase (با حافظه آفلاین IndexedDB)'
                  : 'حالت آفلاین فعال — تغییرات پس از اتصال به اینترنت همگام می‌شوند'}
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onSignOut()}
          className="inline-flex items-center justify-center gap-2 rounded-xl glass-btn !border-red-300/70 dark:!border-red-500/35 !text-red-700 dark:!text-red-300 px-4 py-2 text-sm font-medium min-h-[42px] whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4" />
          <span>خروج از حساب</span>
        </button>
      </section>
    </div>
  );
};
