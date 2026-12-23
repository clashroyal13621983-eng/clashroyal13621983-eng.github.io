import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Coffee,
  Gamepad2,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import {
  DEFAULT_STATION_COLORS,
  createDefaultCoPlayer,
  type ShopSettings,
  type StationState,
} from '../types/gamenet';
import {
  computeCoPlayerMetrics,
  computeLiveSessionMetrics,
} from './ConsoleCard';
import {
  formatClockHMS,
  formatDurationHMS,
  formatToman,
} from '../utils/jalali';
import { getContrastTextColor, hexToRgba } from '../utils/theme';

interface TransferStationModalProps {
  sourceStation: StationState | null;
  stations: StationState[];
  nowMs: number;
  settings: ShopSettings;
  onClose: () => void;
  onConfirmTransfer: (
    fromNumber: 1 | 2 | 3 | 4,
    toNumber: 1 | 2 | 3 | 4,
  ) => Promise<void>;
}

export const TransferStationModal: React.FC<TransferStationModalProps> = ({
  sourceStation,
  stations,
  nowMs,
  settings,
  onClose,
  onConfirmTransfer,
}) => {
  const [selectedTarget, setSelectedTarget] = useState<1 | 2 | 3 | 4 | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);

  const isOpen = Boolean(sourceStation && sourceStation.status !== 'idle');
  const sourceNumber = sourceStation?.stationNumber ?? null;

  useEffect(() => {
    setSelectedTarget(null);
    setSubmitting(false);
  }, [sourceNumber, isOpen]);

  useEffect(() => {
    if (!selectedTarget) return;
    const target = stations.find((s) => s.stationNumber === selectedTarget);
    if (!target || target.status !== 'idle') {
      setSelectedTarget(null);
    }
  }, [selectedTarget, stations]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!sourceStation || sourceStation.status === 'idle') return null;

  const isDark = settings.colorMode !== 'light';
  const accent = settings.themeColor || '#10b981';
  const accentFg = getContrastTextColor(accent);

  const metrics = computeLiveSessionMetrics(sourceStation, nowMs, settings);
  const coPlayer = sourceStation.coPlayer || createDefaultCoPlayer();
  const coMetrics = computeCoPlayerMetrics(sourceStation, nowMs, settings);
  const isCoActive =
    coPlayer.status === 'running' || coPlayer.status === 'alarm';

  const buffetAmount = Math.max(0, Number(sourceStation.buffetAmount) || 0);
  const prepaidAmount = Math.max(
    0,
    Math.round(Number(sourceStation.prepaidAmount) || 0),
  );
  const extraRounds = Math.max(
    0,
    Math.floor(Number(sourceStation.extraRounds) || 0),
  );
  const extraRoundPrice = Math.max(0, Number(settings.extraRoundPrice) || 0);
  const totalBillAmount =
    metrics.liveAmount +
    coMetrics.liveAmount +
    buffetAmount +
    extraRounds * extraRoundPrice;

  const otherStations = stations.filter(
    (s) => s.stationNumber !== sourceStation.stationNumber,
  );
  const freeStations = otherStations.filter((s) => s.status === 'idle');

  const handleConfirm = async () => {
    if (submitting || !selectedTarget) return;
    setSubmitting(true);
    try {
      await onConfirmTransfer(sourceStation.stationNumber, selectedTarget);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`جابجایی مشتری از دستگاه ${sourceStation.stationNumber}`}
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: isDark
            ? 'rgba(13, 19, 31, 0.96)'
            : 'rgba(255, 255, 255, 0.97)',
        }}
        className="w-full max-w-md max-h-[90dvh] flex flex-col border border-white/35 dark:border-white/20 rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-slate-200/80 dark:border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: hexToRgba(accent, 0.18), color: accent }}
            >
              <ArrowLeftRight className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                جابجایی از دستگاه{' '}
                <span className="font-digits">{sourceStation.stationNumber}</span>
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                میز یا دستگاه آزاد مقصد را انتخاب کنید
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="بستن پنجره جابجایی"
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center bg-slate-200/75 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3.5 overflow-y-auto">
          {/* Source Session Summary */}
          <div className="rounded-xl border border-slate-200/85 dark:border-white/12 bg-slate-100/75 dark:bg-black/35 p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white min-w-0 truncate">
                <Gamepad2 className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                <span className="truncate">
                  دستگاه{' '}
                  <span className="font-digits font-black">
                    {sourceStation.stationNumber}
                  </span>{' '}
                  ({sourceStation.controllers} دسته)
                </span>
              </span>
              <span
                className="font-digits font-black text-sm shrink-0"
                style={{ color: isDark ? '#34d399' : '#047857' }}
              >
                {formatToman(totalBillAmount)}{' '}
                <span className="text-[10px] font-semibold">تومان</span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="flex items-center justify-between gap-1 rounded-lg bg-white/70 dark:bg-white/5 px-2.5 py-1.5 border border-slate-200/70 dark:border-white/10">
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400">
                  <Clock className="w-3 h-3" />
                  <span>
                    {sourceStation.isPaused
                      ? 'متوقف'
                      : sourceStation.mode === 'open'
                        ? 'سپری‌شده'
                        : metrics.overtimeSeconds > 0
                          ? 'وقت اضافه'
                          : 'باقیمانده'}
                  </span>
                </span>
                <span className="font-digits font-extrabold text-slate-900 dark:text-white">
                  {sourceStation.mode === 'open'
                    ? formatDurationHMS(metrics.elapsedSeconds)
                    : metrics.overtimeSeconds > 0
                      ? `+${formatDurationHMS(metrics.overtimeSeconds)}`
                      : formatDurationHMS(metrics.remainingSeconds)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-1 rounded-lg bg-white/70 dark:bg-white/5 px-2.5 py-1.5 border border-slate-200/70 dark:border-white/10">
                <span className="text-slate-600 dark:text-slate-400">ساعت پایان</span>
                <span className="font-digits font-extrabold text-slate-900 dark:text-white">
                  {sourceStation.mode === 'open'
                    ? 'آزاد'
                    : formatClockHMS(sourceStation.targetEndTimeMs)}
                </span>
              </div>
            </div>

            {sourceStation.customerName.trim() ||
            isCoActive ||
            buffetAmount > 0 ||
            prepaidAmount > 0 ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-slate-200/70 dark:border-white/10 text-[11px] text-slate-700 dark:text-slate-300">
                {sourceStation.customerName.trim() ? (
                  <span className="inline-flex items-center gap-1">
                    <User className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                    <span className="font-semibold">
                      {sourceStation.customerName.trim()}
                    </span>
                  </span>
                ) : null}
                {prepaidAmount > 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-semibold font-digits">
                    پیش‌پرداخت: {formatToman(prepaidAmount)} ت
                  </span>
                ) : null}
                {isCoActive ? (
                  <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300 font-semibold">
                    <UserPlus className="w-3 h-3" />
                    <span>
                      هم‌بازی:{' '}
                      <span className="font-digits">
                        {coPlayer.mode === 'open'
                          ? formatDurationHMS(coMetrics.elapsedSeconds)
                          : coMetrics.overtimeSeconds > 0
                            ? `+${formatDurationHMS(coMetrics.overtimeSeconds)}`
                            : formatDurationHMS(coMetrics.remainingSeconds)}
                      </span>
                    </span>
                  </span>
                ) : null}
                {buffetAmount > 0 ? (
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold">
                    <Coffee className="w-3 h-3" />
                    <span>
                      بوفه:{' '}
                      <span className="font-digits">
                        {formatToman(buffetAmount)}
                      </span>
                    </span>
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Destination List */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
              انتخاب میز/دستگاه مقصد
            </div>

            {freeStations.length === 0 ? (
              <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 dark:bg-amber-500/10 px-3 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                <span>
                  در حال حاضر همه دستگاه‌ها مشغول هستند و میز آزادی برای جابجایی وجود ندارد.
                </span>
              </div>
            ) : (
              <div className="space-y-1.5">
                {otherStations.map((st) => {
                  const isFree = st.status === 'idle';
                  const isSelected = selectedTarget === st.stationNumber;
                  const targetKey = String(st.stationNumber) as '1' | '2' | '3' | '4';
                  const targetColor =
                    settings.stationColors?.[targetKey] ||
                    DEFAULT_STATION_COLORS[targetKey] ||
                    accent;
                  const statusLabel = isFree
                    ? 'آزاد — آماده انتقال'
                    : st.status === 'alarm'
                      ? 'مشغول (پایان وقت)'
                      : st.isPaused
                        ? 'مشغول (متوقف)'
                        : 'مشغول';

                  return (
                    <button
                      key={st.stationNumber}
                      type="button"
                      disabled={!isFree || submitting}
                      onClick={() => {
                        if (isFree) setSelectedTarget(st.stationNumber);
                      }}
                      style={
                        isSelected
                          ? {
                              borderColor: accent,
                              backgroundColor: hexToRgba(
                                accent,
                                isDark ? 0.18 : 0.12,
                              ),
                            }
                          : undefined
                      }
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-right transition-all ${
                        isSelected
                          ? 'shadow-sm cursor-pointer'
                          : isFree
                            ? 'bg-white/70 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.09] border-slate-300/80 dark:border-white/15 cursor-pointer'
                            : 'bg-slate-100/50 dark:bg-white/[0.02] border-slate-200/60 dark:border-white/8 opacity-45 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-digits font-black text-sm shrink-0 ${
                            isSelected
                              ? ''
                              : isFree
                                ? 'border'
                                : 'bg-slate-200/80 dark:bg-white/10 text-slate-500 dark:text-slate-400'
                          }`}
                          style={
                            isSelected
                              ? { backgroundColor: targetColor, color: getContrastTextColor(targetColor) }
                              : isFree
                                ? {
                                    backgroundColor: hexToRgba(targetColor, isDark ? 0.2 : 0.14),
                                    borderColor: hexToRgba(targetColor, 0.5),
                                    color: isDark ? targetColor : '#0f172a',
                                  }
                                : undefined
                          }
                        >
                          {st.stationNumber}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                            دستگاه{' '}
                            <span className="font-digits">{st.stationNumber}</span>
                          </div>
                          <div
                            className={`text-[11px] truncate ${
                              isFree
                                ? 'text-emerald-700 dark:text-emerald-300 font-medium'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {statusLabel}
                          </div>
                        </div>
                      </div>

                      {isSelected ? (
                        <CheckCircle2
                          className="w-5 h-5 shrink-0"
                          style={{ color: accent }}
                        />
                      ) : isFree ? (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 shrink-0">
                          آزاد
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 shrink-0">
                          مشغول
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
            تمامی اطلاعات شامل زمان دقیق، مبلغ، نام مشتری، بوفه و وقت نفر دوم بدون کم شدن حتی یک ثانیه منتقل می‌شود و درآمد تکراری ثبت نخواهد شد.
          </p>
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 px-4 py-3 border-t border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-black/25">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/80 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-45"
          >
            انصراف
          </button>
          <button
            type="button"
            disabled={!selectedTarget || submitting}
            onClick={handleConfirm}
            style={
              selectedTarget && !submitting
                ? { backgroundColor: accent, color: accentFg }
                : undefined
            }
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl text-xs sm:text-sm font-extrabold transition-all ${
              selectedTarget && !submitting
                ? 'shadow-md hover:brightness-110 active:scale-[0.98] cursor-pointer'
                : 'bg-slate-200 dark:bg-white/10 text-slate-400 dark:text-slate-500 cursor-not-allowed'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
            <span>
              {submitting
                ? 'در حال جابجایی...'
                : selectedTarget
                  ? `تایید جابجایی به دستگاه ${selectedTarget}`
                  : 'تایید جابجایی'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
