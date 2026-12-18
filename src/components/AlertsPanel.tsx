import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Clock,
  CreditCard,
  Gamepad2,
  Laptop,
  Play,
  Settings,
  ShieldAlert,
  Smartphone,
  Trash2,
  Users,
  Volume2,
  Wallet,
} from 'lucide-react';
import {
  SCHEMA_LIMITS,
  type ActivityAlert,
  type AlertCategory,
  type ShopSettings,
} from '../types/gamenet';
import { playActionChime } from '../utils/sound';
import { getContrastTextColor, hexToRgba } from '../utils/theme';

interface AlertsPanelProps {
  alerts: ActivityAlert[];
  settings: ShopSettings;
  localDeviceId: string;
  localDeviceLabel: string;
  onChangeDeviceLabel: (label: string) => void;
  onToggleTamperAlerts: (enabled: boolean) => Promise<void>;
  onDeleteAlert: (alertId: string) => Promise<void>;
  onClearAllAlerts: () => Promise<void>;
}

const DEVICE_PRESET_LABELS = [
  'سیستم کامپیوتر مغازه',
  'گوشی مدیر',
  'گوشی دوم مغازه',
  'تبلت صندوق',
];

function getCategoryMeta(category: AlertCategory): {
  label: string;
  colorClass: string;
  Icon: React.FC<{ className?: string }>;
} {
  switch (category) {
    case 'time':
      return {
        label: 'زمان و توقف',
        colorClass: 'text-amber-800 dark:text-amber-300 bg-amber-500/15 border-amber-500/35',
        Icon: Clock,
      };
    case 'controllers':
      return {
        label: 'تعداد دسته',
        colorClass: 'text-sky-800 dark:text-sky-300 bg-sky-500/15 border-sky-500/35',
        Icon: Gamepad2,
      };
    case 'session':
      return {
        label: 'شروع / لغو / پایان',
        colorClass: 'text-rose-800 dark:text-rose-300 bg-rose-500/15 border-rose-500/35',
        Icon: Play,
      };
    case 'rounding':
      return {
        label: 'گرد کردن مبلغ',
        colorClass: 'text-purple-800 dark:text-purple-300 bg-purple-500/15 border-purple-500/35',
        Icon: CreditCard,
      };
    case 'debtor':
      return {
        label: 'بدهکاران',
        colorClass: 'text-orange-800 dark:text-orange-300 bg-orange-500/15 border-orange-500/35',
        Icon: Users,
      };
    case 'transaction':
      return {
        label: 'تسویه / حذف تراکنش',
        colorClass: 'text-emerald-800 dark:text-emerald-300 bg-emerald-500/15 border-emerald-500/35',
        Icon: CreditCard,
      };
    case 'waitlist':
      return {
        label: 'صف انتظار',
        colorClass: 'text-cyan-800 dark:text-cyan-300 bg-cyan-500/15 border-cyan-500/35',
        Icon: Clock,
      };
    case 'customer':
      return {
        label: 'باشگاه مشتریان',
        colorClass: 'text-emerald-800 dark:text-emerald-300 bg-emerald-500/15 border-emerald-500/35',
        Icon: Users,
      };
    case 'expense':
      return {
        label: 'هزینه روزانه',
        colorClass: 'text-rose-800 dark:text-rose-300 bg-rose-500/15 border-rose-500/35',
        Icon: CreditCard,
      };
    case 'shift':
      return {
        label: 'بستن صندوق / شیفت',
        colorClass: 'text-amber-800 dark:text-amber-300 bg-amber-500/15 border-amber-500/35',
        Icon: ShieldAlert,
      };
    case 'tournament':
      return {
        label: 'تورنمنت فیفا',
        colorClass: 'text-amber-800 dark:text-amber-300 bg-amber-500/15 border-amber-500/35',
        Icon: Gamepad2,
      };
    case 'credit':
      return {
        label: 'حساب اعتباری / واریز',
        colorClass: 'text-emerald-800 dark:text-emerald-300 bg-emerald-500/15 border-emerald-500/35',
        Icon: Wallet,
      };
    default:
      return {
        label: 'نرخ و تنظیمات',
        colorClass: 'text-indigo-800 dark:text-indigo-300 bg-indigo-500/15 border-indigo-500/35',
        Icon: Settings,
      };
  }
}

export const AlertsPanel: React.FC<AlertsPanelProps> = ({
  alerts,
  settings,
  localDeviceId,
  localDeviceLabel,
  onChangeDeviceLabel,
  onToggleTamperAlerts,
  onDeleteAlert,
  onClearAllAlerts,
}) => {
  const [scopeFilter, setScopeFilter] = useState<'all' | 'consoles' | 'other'>('all');
  const [stationFilter, setStationFilter] = useState<0 | 1 | 2 | 3 | 4 | 'all'>('all');
  const [notifPermission, setNotifPermission] = useState<string>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission;
    }
    return 'unsupported';
  });
  const [customDeviceName, setCustomDeviceName] = useState(localDeviceLabel);

  const themeColor = settings.themeColor || '#10b981';
  const accentFg = getContrastTextColor(themeColor);
  const isLight = (settings.colorMode ?? 'dark') === 'light';
  const iconAccent = isLight ? '#047857' : themeColor;

  const glassCard =
    'bg-white/18 dark:bg-[#0f1724]/18 glass-card-surface border border-white/35 dark:border-white/20 rounded-2xl';
  const glassInner =
    'bg-white/40 dark:bg-black/35 border border-white/35 dark:border-white/15 rounded-xl';

  const filteredAlerts = useMemo(() => {
    return alerts.filter((item) => {
      if (scopeFilter === 'consoles' && item.stationNumber === 0) return false;
      if (scopeFilter === 'other' && item.stationNumber !== 0) return false;
      if (stationFilter !== 'all' && item.stationNumber !== stationFilter) {
        return false;
      }
      return true;
    });
  }, [alerts, scopeFilter, stationFilter]);

  const handleRequestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPermission('unsupported');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
    } catch {
      setNotifPermission('denied');
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0 w-full">
      {/* Control Card */}
      <div className={`${glassCard} p-3.5 sm:p-5 space-y-4 sm:space-y-5 min-w-0`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/10 pb-3.5">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-rose-500 dark:text-rose-400 shrink-0" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                هشدار لحظه‌ای دستکاری و تغییرات روی گوشی
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                هر تغییری در زمان دستگاه‌ها، تعداد دسته‌ها، لغو جلسه، مبالغ یا تنظیمات روی کامپیوتر مغازه انجام شود، همان لحظه روی گوشی شما اخطار می‌آید
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => playActionChime('alert')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-200/80 dark:bg-black/40 hover:bg-slate-300/80 dark:hover:bg-white/10 border border-slate-300/80 dark:border-white/15 text-xs font-semibold text-slate-900 dark:text-slate-100 transition-all active:scale-95 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
              <span>تست صدای اخطار</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleTamperAlerts(!settings.tamperAlertsEnabled)}
              style={
                settings.tamperAlertsEnabled
                  ? { backgroundColor: themeColor, color: accentFg }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                settings.tamperAlertsEnabled
                  ? 'shadow-sm'
                  : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300/80 dark:border-white/10'
              }`}
            >
              <BellRing className="w-3.5 h-3.5" />
              <span>
                {settings.tamperAlertsEnabled
                  ? 'هشدار زنده روی گوشی فعال است'
                  : 'هشدار زنده غیرفعال است'}
              </span>
            </button>
          </div>
        </div>

        {/* Device Identity & Browser Notification Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* This Device Name */}
          <div className={`${glassInner} p-4 space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                {localDeviceLabel.includes('گوشی') ? (
                  <Smartphone className="w-4 h-4" style={{ color: iconAccent }} />
                ) : (
                  <Laptop className="w-4 h-4" style={{ color: iconAccent }} />
                )}
                <span>نام این دستگاه در گزارش هشدارها</span>
              </div>
              <span className="text-[11px] font-digits text-slate-500 dark:text-slate-500">
                ID: {localDeviceId.slice(-6)}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {DEVICE_PRESET_LABELS.map((preset) => {
                const active = localDeviceLabel === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setCustomDeviceName(preset);
                      onChangeDeviceLabel(preset);
                    }}
                    style={
                      active
                        ? {
                            borderColor: themeColor,
                            backgroundColor: hexToRgba(themeColor, 0.18),
                          }
                        : undefined
                    }
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'text-slate-900 dark:text-white font-semibold'
                        : 'border-slate-300/75 dark:border-white/10 bg-white/80 dark:bg-black/40 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-white/5'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.DEVICE_LABEL_MAX}
                value={customDeviceName}
                onChange={(e) => setCustomDeviceName(e.target.value)}
                placeholder="مثلاً: سیستم صندوق یا گوشی مدیر"
                className="flex-1 min-w-0 w-full bg-white/85 dark:bg-black/45 border border-slate-300/85 dark:border-white/15 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 dark:focus:border-white/40"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = customDeviceName.trim();
                  if (clean) onChangeDeviceLabel(clean);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300/80 dark:hover:bg-white/15 border border-slate-300/80 dark:border-white/15 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
              >
                ثبت نام
              </button>
            </div>
          </div>

          {/* Push / Browser Notifications on Phone */}
          <div className={`${glassInner} p-4 flex flex-col justify-between gap-3`}>
            <div>
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                نوتیفیکیشن مرورگر گوشی (حتی وقتی در پس‌زمینه است)
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                روی گوشی این دکمه را بزنید و دسترسی اعلان را تایید کنید تا علاوه بر بنر و زنگ داخل نرم‌افزار، اعلان سیستمی هم روی گوشی دریافت کنید.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-700 dark:text-slate-300">
                وضعیت اعلان:{' '}
                <span className="font-semibold text-slate-900 dark:text-white">
                  {notifPermission === 'granted'
                    ? 'فعال (مجاز)'
                    : notifPermission === 'denied'
                    ? 'مسدود در مرورگر'
                    : notifPermission === 'unsupported'
                    ? 'اعلان داخل صفحه فعال است'
                    : 'در انتظار تایید'}
                </span>
              </span>

              {notifPermission !== 'granted' && notifPermission !== 'unsupported' ? (
                <button
                  type="button"
                  onClick={handleRequestBrowserNotifications}
                  style={{ backgroundColor: themeColor, color: accentFg }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-95 cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>فعال‌سازی اعلان گوشی</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Live History Log */}
      <div className={`${glassCard} p-3.5 sm:p-5 space-y-4 min-w-0`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/10 pb-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              تاریخچه لحظه‌ای تغییرات و دستکاری‌ها (
              <span className="font-digits">{filteredAlerts.length}</span> مورد)
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              تغییرات غیرقابل ویرایش هستند تا هیچ‌کس نتواند گزارش دستکاری را تغییر دهد
            </p>
          </div>

          {alerts.length > 0 ? (
            <button
              type="button"
              onClick={onClearAllAlerts}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-semibold text-rose-800 dark:text-rose-200 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>پاک کردن لیست</span>
            </button>
          ) : null}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'همه موارد' },
                { id: 'consoles', label: 'فقط دستگاه‌ها' },
                { id: 'other', label: 'تنظیمات و مالی' },
              ] as const
            ).map((tab) => {
              const active = scopeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setScopeFilter(tab.id);
                    if (tab.id === 'other') setStationFilter(0);
                    else if (tab.id === 'consoles' && stationFilter === 0) {
                      setStationFilter('all');
                    } else if (tab.id === 'all') {
                      setStationFilter('all');
                    }
                  }}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-slate-900/40 dark:border-white/50 bg-slate-900/10 dark:bg-white/10 text-slate-900 dark:text-white font-semibold'
                      : 'border-slate-300/75 dark:border-white/10 bg-slate-100/80 dark:bg-black/30 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {scopeFilter !== 'other' ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-600 dark:text-slate-400 ml-1">فیلتر دستگاه:</span>
              {(['all', 1, 2, 3, 4] as const).map((num) => {
                const active = stationFilter === num;
                return (
                  <button
                    key={String(num)}
                    type="button"
                    onClick={() => setStationFilter(num)}
                    style={
                      active
                        ? { backgroundColor: themeColor, color: accentFg }
                        : undefined
                    }
                    className={`px-2.5 py-1 rounded-lg border text-xs font-digits font-bold transition-colors cursor-pointer ${
                      active
                        ? 'border-transparent'
                        : 'border-slate-300/75 dark:border-white/10 bg-slate-100/80 dark:bg-black/30 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-white/5'
                    }`}
                  >
                    {num === 'all' ? 'همه' : num}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* List */}
        {filteredAlerts.length === 0 ? (
          <div className="text-center py-10 text-xs text-slate-600 dark:text-slate-400 bg-slate-100/80 dark:bg-black/25 rounded-xl border border-slate-300/75 dark:border-white/5">
            هنوز هیچ تغییر یا دستکاری ثبت نشده است.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pl-1">
            {filteredAlerts.map((item) => {
              const meta = getCategoryMeta(item.category);
              const Icon = meta.Icon;
              const isFromThisDevice = item.deviceId === localDeviceId;
              return (
                <div
                  key={item.id}
                  className="bg-slate-100/85 dark:bg-black/40 border border-slate-300/75 dark:border-white/10 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 font-digits font-black text-base ${
                        item.stationNumber > 0
                          ? 'bg-rose-500/15 border-rose-500/35 text-rose-700 dark:text-rose-200'
                          : 'bg-indigo-500/15 border-indigo-500/35 text-indigo-700 dark:text-indigo-200'
                      }`}
                    >
                      {item.stationNumber > 0 ? item.stationNumber : <Settings className="w-4 h-4" />}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {item.stationNumber > 0 ? (
                            <>
                              دستگاه <span className="font-digits">{item.stationNumber}</span> —{' '}
                            </>
                          ) : null}
                          {item.actionTitle}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${meta.colorClass}`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{meta.label}</span>
                        </span>
                      </div>

                      {item.details ? (
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {item.details}
                        </p>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
                        <span>
                          تغییر از:{' '}
                          <span className="text-slate-800 dark:text-slate-200 font-medium">
                            {item.deviceLabel}
                          </span>
                          {isFromThisDevice ? ' (همین دستگاه)' : ' (دستگاه دیگر)'}
                        </span>
                        <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">
                          ·
                        </span>
                        <span className="font-digits text-slate-700 dark:text-slate-300">
                          {item.jalaliDate} — {item.jalaliTime}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    title="حذف این مورد"
                    onClick={() => onDeleteAlert(item.id)}
                    className="p-2 rounded-lg bg-white/70 dark:bg-white/5 hover:bg-rose-500/15 dark:hover:bg-rose-500/20 border border-slate-300/80 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
