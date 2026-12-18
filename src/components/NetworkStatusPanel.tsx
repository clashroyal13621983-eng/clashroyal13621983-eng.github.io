import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Database,
  Loader2,
  LogIn,
  MonitorSmartphone,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  formatPersianDurationShort,
  type NetworkDiagnosticsState,
  type NetworkEventRecord,
} from '../hooks/useNetworkDiagnostics';
import { getJalaliStamp } from '../utils/jalali';
import { getContrastTextColor, hexToRgba } from '../utils/theme';

interface NetworkStatusPanelProps {
  diagnostics: NetworkDiagnosticsState;
  isSignedIn: boolean;
  userEmail: string | null;
  isLinkedToOther: boolean;
  localDeviceLabel: string;
  themeColor: string;
  liteMode: boolean;
  onToggleLiteMode?: () => void;
  onOpenSyncModal?: () => void;
  onSignIn?: () => Promise<void>;
}

type HistoryFilter = 'all' | 'outages' | 'sync';

function formatRelativeTime(tsMs: number | null, nowMs: number): string {
  if (!tsMs) return 'هنوز ثبت نشده';
  const diffSec = Math.max(0, Math.floor((nowMs - tsMs) / 1000));
  if (diffSec < 10) return 'هم‌اکنون';
  if (diffSec < 60) return `${diffSec} ثانیه پیش`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} دقیقه پیش`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} ساعت پیش`;
  return `${Math.floor(hours / 24)} روز پیش`;
}

function getEffectiveTypeLabel(type?: string): string {
  switch (type) {
    case '4g':
      return '4G / پرسرعت';
    case '3g':
      return '3G / متوسط';
    case '2g':
      return '2G / ضعیف';
    case 'slow-2g':
      return 'بسیار ضعیف';
    default:
      return type ? type.toUpperCase() : 'نامشخص';
  }
}

export const NetworkStatusPanel: React.FC<NetworkStatusPanelProps> = ({
  diagnostics,
  isSignedIn,
  userEmail,
  isLinkedToOther,
  localDeviceLabel,
  themeColor,
  liteMode,
  onToggleLiteMode,
  onOpenSyncModal,
  onSignIn,
}) => {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Tick every 5s (or 1s while offline) only while this panel is mounted
  useEffect(() => {
    const interval = window.setInterval(
      () => setNowMs(Date.now()),
      diagnostics.isOnline ? 5000 : 1000,
    );
    return () => window.clearInterval(interval);
  }, [diagnostics.isOnline]);

  const accentFg = getContrastTextColor(themeColor);
  const glassCard =
    'bg-white/18 dark:bg-[#0f1724]/18 glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl';
  const glassInner =
    'bg-white/40 dark:bg-black/35 border border-white/35 dark:border-white/15 rounded-xl';

  const statusMeta = useMemo(() => {
    if (!diagnostics.isOnline) {
      return {
        label: 'آفلاین — ذخیره محلی فعال',
        badgeClass:
          'bg-rose-500/15 border-rose-500/45 text-rose-700 dark:text-rose-200',
        icon: <WifiOff className="w-4 h-4 text-rose-500 dark:text-rose-400" />,
      };
    }
    if (!isSignedIn || diagnostics.cloudState === 'disconnected') {
      return {
        label: 'آنلاین (بدون حساب ابری)',
        badgeClass:
          'bg-amber-500/15 border-amber-500/45 text-amber-800 dark:text-amber-200',
        icon: <CloudOff className="w-4 h-4 text-amber-500 dark:text-amber-400" />,
      };
    }
    if (diagnostics.cloudState === 'error') {
      return {
        label: 'خطا در همگام‌سازی ابری',
        badgeClass:
          'bg-rose-500/15 border-rose-500/45 text-rose-700 dark:text-rose-200',
        icon: <AlertTriangle className="w-4 h-4 text-rose-500 dark:text-rose-400" />,
      };
    }
    if (diagnostics.cloudState === 'syncing') {
      return {
        label:
          diagnostics.pendingChannelsCount > 0
            ? `در حال ارسال تغییرات (${diagnostics.pendingChannelsCount})`
            : 'در حال همگام‌سازی با سرور...',
        badgeClass:
          'bg-sky-500/15 border-sky-500/45 text-sky-800 dark:text-sky-200',
        icon: <Loader2 className="w-4 h-4 text-sky-500 animate-spin" />,
      };
    }
    return {
      label: 'متصل و کاملاً همگام',
      badgeClass:
        'bg-emerald-500/15 border-emerald-500/45 text-emerald-700 dark:text-emerald-300',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />,
    };
  }, [
    diagnostics.isOnline,
    diagnostics.cloudState,
    diagnostics.pendingChannelsCount,
    isSignedIn,
  ]);

  const filteredEvents = useMemo(() => {
    if (filter === 'outages') {
      return diagnostics.events.filter(
        (ev) => ev.kind === 'offline' || ev.kind === 'online',
      );
    }
    if (filter === 'sync') {
      return diagnostics.events.filter(
        (ev) =>
          ev.kind === 'cloud_synced' ||
          ev.kind === 'cloud_error' ||
          ev.kind === 'manual_check_ok' ||
          ev.kind === 'manual_check_fail',
      );
    }
    return diagnostics.events;
  }, [diagnostics.events, filter]);

  const currentOutageDuration =
    !diagnostics.isOnline && diagnostics.offlineSinceMs
      ? formatPersianDurationShort(Math.max(1000, nowMs - diagnostics.offlineSinceMs))
      : null;

  const lastSyncedStamp = diagnostics.lastSyncedAtMs
    ? getJalaliStamp(new Date(diagnostics.lastSyncedAtMs))
    : null;

  const renderEventIcon = (kind: NetworkEventRecord['kind']) => {
    switch (kind) {
      case 'offline':
        return <WifiOff className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />;
      case 'online':
        return <Wifi className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />;
      case 'cloud_synced':
        return <Cloud className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />;
      case 'cloud_error':
      case 'manual_check_fail':
        return <AlertTriangle className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />;
      case 'manual_check_ok':
        return <CheckCircle2 className="w-4 h-4 text-sky-500 dark:text-sky-400 shrink-0" />;
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Overview Header Card */}
      <div className={`${glassCard} p-4 sm:p-5 space-y-4`}>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 dark:border-white/10 pb-3.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
              {diagnostics.isOnline ? (
                <Wifi className="w-5 h-5" style={{ color: themeColor }} />
              ) : (
                <WifiOff className="w-5 h-5 text-rose-500 dark:text-rose-400" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                وضعیت اتصال شبکه و همگام‌سازی ابری
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                پایش قطعی‌های اینترنت، صف ارسال تغییرات آفلاین و وضعیت ارتباط لحظه‌ای با گوشی و سرور.
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold ${statusMeta.badgeClass}`}
          >
            {statusMeta.icon}
            <span>{statusMeta.label}</span>
          </span>
        </div>

        {/* 4 Summary KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className={`${glassInner} p-3 space-y-1`}>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" style={{ color: themeColor }} />
              <span>اینترنت این دستگاه</span>
            </div>
            <div
              className={`text-sm font-black ${
                diagnostics.isOnline
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-rose-600 dark:text-rose-300'
              }`}
            >
              {diagnostics.isOnline ? 'متصل (آنلاین)' : 'قطع (آفلاین)'}
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 font-digits">
              {currentOutageDuration
                ? `مدت قطعی فعلی: ${currentOutageDuration}`
                : diagnostics.lastPingMs
                  ? `پینگ سرور: ${diagnostics.lastPingMs} ms`
                  : diagnostics.connectionInfo?.effectiveType
                    ? getEffectiveTypeLabel(diagnostics.connectionInfo.effectiveType)
                    : 'بدون قطعی فعال'}
            </div>
          </div>

          <div className={`${glassInner} p-3 space-y-1`}>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5" style={{ color: themeColor }} />
              <span>همگام‌سازی ابری</span>
            </div>
            <div className="text-sm font-black text-slate-900 dark:text-white">
              {!isSignedIn
                ? 'غیرفعال (محلی)'
                : diagnostics.cloudState === 'synced'
                  ? `فعال (${diagnostics.connectedChannelsCount}/${diagnostics.channels.length})`
                  : diagnostics.cloudState === 'offline_cached'
                    ? 'حالت کش آفلاین'
                    : diagnostics.cloudState === 'error'
                      ? 'نیاز به بررسی'
                      : 'در حال اتصال...'}
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate font-digits">
              {isSignedIn
                ? userEmail || (isLinkedToOther ? 'متصل به مغازه دیگر' : 'حساب متصل')
                : 'فقط روی این دستگاه ذخیره می‌شود'}
            </div>
          </div>

          <div className={`${glassInner} p-3 space-y-1`}>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" style={{ color: themeColor }} />
              <span>آخرین همگام‌سازی</span>
            </div>
            <div className="text-sm font-black text-slate-900 dark:text-white">
              {isSignedIn
                ? formatRelativeTime(diagnostics.lastSyncedAtMs, nowMs)
                : '—'}
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 font-digits">
              {diagnostics.pendingChannelsCount > 0
                ? `${diagnostics.pendingChannelsCount} بخش در صف ارسال`
                : lastSyncedStamp
                  ? `ساعت ${lastSyncedStamp.jalaliTime}`
                  : isSignedIn
                    ? 'در انتظار پاسخ سرور'
                    : 'وارد گوگل شوید'}
            </div>
          </div>

          <div className={`${glassInner} p-3 space-y-1`}>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <WifiOff className="w-3.5 h-3.5 text-amber-500" />
              <span>قطعی‌های ثبت‌شده</span>
            </div>
            <div className="text-sm font-black text-slate-900 dark:text-white font-digits">
              {diagnostics.outageStats.totalCount} قطعی{' '}
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                (امروز: {diagnostics.outageStats.todayCount})
              </span>
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400">
              {diagnostics.outageStats.totalDurationMs > 0
                ? `مجموع قطعی: ${formatPersianDurationShort(diagnostics.outageStats.totalDurationMs)}`
                : 'بدون قطعی ثبت‌شده'}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={diagnostics.checking}
            onClick={() => void diagnostics.runConnectionCheck()}
            style={{ backgroundColor: themeColor, color: accentFg }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold shadow-sm hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-65"
          >
            {diagnostics.checking ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>تست اتصال و همگام‌سازی مجدد</span>
          </button>

          {!isSignedIn && onSignIn ? (
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300/80 dark:hover:bg-white/15 border border-slate-300/80 dark:border-white/15 text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
            >
              <LogIn className="w-4 h-4" style={{ color: themeColor }} />
              <span>ورود با گوگل برای اتصال گوشی</span>
            </button>
          ) : onOpenSyncModal ? (
            <button
              type="button"
              onClick={onOpenSyncModal}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300/80 dark:hover:bg-white/15 border border-slate-300/80 dark:border-white/15 text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
            >
              <MonitorSmartphone className="w-4 h-4" style={{ color: themeColor }} />
              <span>تنظیمات اتصال گوشی و سیستم</span>
            </button>
          ) : null}

          {onToggleLiteMode ? (
            <button
              type="button"
              onClick={onToggleLiteMode}
              style={
                liteMode
                  ? {
                      borderColor: hexToRgba(themeColor, 0.55),
                      backgroundColor: hexToRgba(themeColor, 0.14),
                    }
                  : undefined
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/60 dark:bg-black/30 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" style={{ color: liteMode ? themeColor : undefined }} />
              <span>{liteMode ? 'حالت سبک: روشن' : 'حالت سبک: خاموش'}</span>
            </button>
          ) : null}
        </div>

        {/* Manual check feedback */}
        {diagnostics.lastCheckMessage ? (
          <div
            className={`text-xs rounded-xl px-3.5 py-2.5 border leading-relaxed ${
              diagnostics.lastCheckMessage.ok
                ? 'bg-emerald-500/15 dark:bg-emerald-950/35 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-500/15 dark:bg-rose-950/35 border-rose-500/35 text-rose-800 dark:text-rose-200'
            }`}
          >
            {diagnostics.lastCheckMessage.text}
          </div>
        ) : null}

        {/* Contextual Banner */}
        {!diagnostics.isOnline ? (
          <div className="flex items-start gap-2.5 rounded-xl bg-amber-500/15 dark:bg-amber-950/35 border border-amber-500/40 p-3 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>
              اینترنت قطع است اما می‌توانید بدون وقفه به کار با دستگاه‌ها، بوفه و تسویه ادامه دهید. همه تغییرات در حافظه محلی (LocalStorage + IndexedDB + کش آفلاین ابری) ذخیره شده و به محض وصل شدن اینترنت به گوشی/سیستم دیگر ارسال می‌شوند.
            </span>
          </div>
        ) : diagnostics.lastCloudError ? (
          <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/15 dark:bg-rose-950/35 border border-rose-500/40 p-3 text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            <div className="min-w-0">
              <div className="font-bold">آخرین خطای همگام‌سازی:</div>
              <div className="font-digits text-[11px] break-all mt-0.5 opacity-90">
                {diagnostics.lastCloudError}
              </div>
            </div>
          </div>
        ) : null}

        {/* Device & Browser Network Details */}
        <div className={`${glassInner} px-3.5 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-700 dark:text-slate-300`}>
          <span>
            <strong className="text-slate-900 dark:text-white">نام این دستگاه:</strong>{' '}
            {localDeviceLabel}
          </span>
          <span>
            <strong className="text-slate-900 dark:text-white">حالت ذخیره:</strong>{' '}
            محلی دوگانه{isSignedIn ? ' + همگام‌سازی ابری' : ' (فقط محلی)'}
          </span>
          {isSignedIn ? (
            <span>
              <strong className="text-slate-900 dark:text-white">فضای کاری:</strong>{' '}
              {isLinkedToOther ? 'متصل به مغازه دیگر' : 'مغازه خودم'}
            </span>
          ) : null}
          {diagnostics.connectionInfo?.effectiveType ? (
            <span>
              <strong className="text-slate-900 dark:text-white">نوع شبکه:</strong>{' '}
              {getEffectiveTypeLabel(diagnostics.connectionInfo.effectiveType)}
            </span>
          ) : null}
          {typeof diagnostics.connectionInfo?.downlink === 'number' &&
          diagnostics.connectionInfo.downlink > 0 ? (
            <span className="font-digits">
              <strong className="text-slate-900 dark:text-white font-card-fa">
                سرعت تخمینی:
              </strong>{' '}
              {diagnostics.connectionInfo.downlink} Mbps
            </span>
          ) : null}
          {typeof diagnostics.connectionInfo?.rtt === 'number' &&
          diagnostics.connectionInfo.rtt > 0 ? (
            <span className="font-digits">
              <strong className="text-slate-900 dark:text-white font-card-fa">
                تأخیر شبکه:
              </strong>{' '}
              {diagnostics.connectionInfo.rtt} ms
            </span>
          ) : null}
        </div>
      </div>

      {/* Per-Channel Cloud Sync Status (only when signed in) */}
      {isSignedIn ? (
        <div className={`${glassCard} p-4 sm:p-5 space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4" style={{ color: themeColor }} />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                وضعیت همگام‌سازی بخش‌های مختلف ({diagnostics.channels.length} بخش)
              </h3>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              تصویر پس‌زمینه سفارشی و «حالت سبک» فقط روی هر دستگاه ذخیره می‌شوند.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {diagnostics.channels.map((ch) => {
              const badge = ch.hasError
                ? {
                    text: 'خطا',
                    cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
                  }
                : ch.hasPendingWrites
                  ? {
                      text: 'در صف ارسال',
                      cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35',
                    }
                  : ch.lastUpdatedMs === null
                    ? {
                        text: 'در انتظار...',
                        cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/25',
                      }
                    : ch.fromCache || !diagnostics.isOnline
                      ? {
                          text: 'کش محلی',
                          cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
                        }
                      : {
                          text: 'همگام (سرور)',
                          cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
                        };

              return (
                <div
                  key={ch.key}
                  className={`${glassInner} px-3 py-2 flex items-center justify-between gap-2 min-w-0`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {ch.label}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-digits">
                      {ch.key === 'settings'
                        ? ch.lastUpdatedMs
                          ? 'پیکربندی فعال'
                          : '—'
                        : `${ch.count} مورد`}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold whitespace-nowrap shrink-0 ${badge.cls}`}
                  >
                    {badge.text}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Outage & Sync History Log */}
      <div className={`${glassCard} p-4 sm:p-5 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              تاریخچه قطعی‌های اینترنت و همگام‌سازی (این دستگاه)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              تا ۴۰ رویداد اخیر روی همین دستگاه نگهداری می‌شود (بدون مصرف ترافیک یا سهمیه ابری).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'همه' },
                { id: 'outages', label: 'قطعی و وصل' },
                { id: 'sync', label: 'همگام‌سازی' },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  style={
                    active
                      ? { backgroundColor: themeColor, color: accentFg }
                      : undefined
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                    active
                      ? ''
                      : 'bg-slate-200/70 dark:bg-white/5 text-slate-700 dark:text-slate-300 border border-slate-300/70 dark:border-white/10'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}

            {diagnostics.events.length > 0 ? (
              <button
                type="button"
                onClick={diagnostics.clearEvents}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 cursor-pointer mr-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>پاک کردن</span>
              </button>
            ) : null}
          </div>
        </div>

        {filteredEvents.length === 0 ? (
          <div className={`${glassInner} py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400`}>
            هنوز قطعی اینترنت یا رویداد همگام‌سازی روی این دستگاه ثبت نشده است.
          </div>
        ) : (
          <div className="space-y-1.5 max-h-80 overflow-y-auto pl-1">
            {filteredEvents.map((ev) => (
              <div
                key={ev.id}
                className={`${glassInner} px-3 py-2.5 flex items-start justify-between gap-3 text-xs`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="mt-0.5">{renderEventIcon(ev.kind)}</div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {ev.title}
                      </span>
                      {ev.durationMs ? (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                          مدت قطعی: {formatPersianDurationShort(ev.durationMs)}
                        </span>
                      ) : null}
                    </div>
                    {ev.detail ? (
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed break-words">
                        {ev.detail}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="text-left font-digits text-[10px] text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                  <div>{ev.jalaliTime}</div>
                  <div>{ev.jalaliDate}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
