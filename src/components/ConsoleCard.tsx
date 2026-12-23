import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Bell,
  BellOff,
  Clock,
  Coffee,
  Coins,
  CreditCard,
  Gamepad2,
  Infinity as InfinityIcon,
  Minus,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  User,
  UserPlus,
  Volume2,
  Wallet,
  X,
} from 'lucide-react';
import {
  ALARM_SOUND_OPTIONS,
  DEFAULT_STATION_COLORS,
  SCHEMA_LIMITS,
  STATION_ACCENT_SWATCHES,
  STATION_TITLE_SIZE_OPTIONS,
  SURFACE_THEMES,
  createDefaultCoPlayer,
  formatCardNumber,
  getCardShortLabel,
  type AlarmSoundType,
  type ControllerCount,
  type PaymentMethod,
  type PrepaidMethod,
  type RoundingMode,
  type SessionMode,
  type ShopSettings,
  type StationState,
} from '../types/gamenet';
import {
  formatClockHMS,
  formatDurationHMS,
  formatToman,
  toEnglishDigits,
} from '../utils/jalali';
import { playEndAlarm } from '../utils/sound';
import { getContrastTextColor, hexToRgba } from '../utils/theme';

export interface PrepaymentPayload {
  amount: number;
  method: PrepaidMethod;
  cashAmount: number;
  otherAmount: number;
  cardId: string;
  cardLabel: string;
  posRef: string;
}

interface ConsoleCardProps {
  station: StationState;
  nowMs: number;
  settings: ShopSettings;
  onStart: (
    stationNumber: 1 | 2 | 3 | 4,
    mode: SessionMode,
    controllers: ControllerCount,
    durationMinutes: number,
    customerName: string,
    prepayment?: PrepaymentPayload,
  ) => void;
  onUpdateControllers: (
    stationNumber: 1 | 2 | 3 | 4,
    controllers: ControllerCount,
  ) => void;
  onChangeAlarmSound: (
    stationNumber: 1 | 2 | 3 | 4,
    alarmSound: AlarmSoundType,
  ) => void;
  onChangeRoundingMode: (
    stationNumber: 1 | 2 | 3 | 4,
    roundingMode: RoundingMode,
  ) => void;
  onTogglePause: (stationNumber: 1 | 2 | 3 | 4) => void;
  onExtendTime: (stationNumber: 1 | 2 | 3 | 4, addMinutes: number) => void;
  onChangeExtraRounds?: (stationNumber: 1 | 2 | 3 | 4, delta: number) => void;
  onSilenceAlarm: (stationNumber: 1 | 2 | 3 | 4) => void;
  onCancelSession: (stationNumber: 1 | 2 | 3 | 4) => void;
  onStartCoPlayer: (
    stationNumber: 1 | 2 | 3 | 4,
    mode: SessionMode,
    durationMinutes: number,
    customerName: string,
  ) => void;
  onToggleCoPlayerPause: (stationNumber: 1 | 2 | 3 | 4) => void;
  onExtendCoPlayerTime: (stationNumber: 1 | 2 | 3 | 4, addMinutes: number) => void;
  onSilenceCoPlayerAlarm: (stationNumber: 1 | 2 | 3 | 4) => void;
  onResetCoPlayer: (stationNumber: 1 | 2 | 3 | 4) => void;
  onClearStationBuffet?: (stationNumber: 1 | 2 | 3 | 4) => void;
  onOpenBuffetForStation?: (stationNumber: 1 | 2 | 3 | 4) => void;
  onRequestTransfer?: (stationNumber: 1 | 2 | 3 | 4) => void;
  onChangeStationColor?: (stationNumber: 1 | 2 | 3 | 4, color: string) => void;
  onRequestCheckout: (
    station: StationState,
    method: PaymentMethod | 'debt',
    liveAmount: number,
    elapsedSeconds: number,
    coAmount: number,
    coElapsedSeconds: number,
  ) => void;
}

export function getHourlyRate(
  controllers: ControllerCount,
  settings: ShopSettings,
): number {
  if (controllers === 3) return settings.rate3Controllers;
  if (controllers === 4) return settings.rate4Controllers;
  return settings.rate2Controllers;
}

export function applyRounding(
  amount: number,
  mode: RoundingMode,
  step: number,
): number {
  if (amount <= 0 || mode === 'none' || step <= 0) return amount;
  if (mode === 'up') {
    return Math.ceil(amount / step) * step;
  }
  return Math.floor(amount / step) * step;
}

export function computeLiveSessionMetrics(
  station: StationState,
  nowMs: number,
  settings: ShopSettings,
): {
  elapsedSeconds: number;
  remainingSeconds: number;
  overtimeSeconds: number;
  exactAmount: number;
  overtimeAmount: number;
  liveAmount: number;
  hourlyRate: number;
  overtimeHourlyRate: number;
} {
  const hourlyRate = getHourlyRate(station.controllers, settings);
  const overtimeHourlyRate =
    settings.overtimeRatePerHour > 0 ? settings.overtimeRatePerHour : hourlyRate;

  if (station.status === 'idle' || !station.startTimeMs) {
    return {
      elapsedSeconds: 0,
      remainingSeconds: 0,
      overtimeSeconds: 0,
      exactAmount: 0,
      overtimeAmount: 0,
      liveAmount: 0,
      hourlyRate,
      overtimeHourlyRate,
    };
  }

  const effectiveNow =
    station.isPaused && station.pausedAtMs > 0 ? station.pausedAtMs : nowMs;
  const activeElapsedMs = Math.max(
    0,
    effectiveNow - station.startTimeMs - (station.accumulatedPausedMs || 0),
  );
  const elapsedSeconds = Math.floor(activeElapsedMs / 1000);

  let remainingSeconds = 0;
  let overtimeSeconds = 0;

  if (station.mode === 'timed' && station.targetEndTimeMs > 0) {
    const diffMs = station.targetEndTimeMs - effectiveNow;
    if (diffMs > 0) {
      remainingSeconds = Math.ceil(diffMs / 1000);
    } else {
      overtimeSeconds = Math.floor(Math.abs(diffMs) / 1000);
    }
  }

  const baseSeconds = Math.max(0, elapsedSeconds - overtimeSeconds);
  const rawBaseAmount = (baseSeconds / 3600) * hourlyRate;
  const rawOvertimeAmount = (overtimeSeconds / 3600) * overtimeHourlyRate;
  const rawTotal = rawBaseAmount + rawOvertimeAmount;

  const exactAmount = elapsedSeconds === 0 ? 0 : Math.round(rawTotal / 100) * 100;
  const overtimeAmount =
    overtimeSeconds === 0 ? 0 : Math.round(rawOvertimeAmount / 100) * 100;
  const liveAmount = applyRounding(
    exactAmount,
    station.roundingMode || 'none',
    settings.roundingStep || 5000,
  );

  return {
    elapsedSeconds,
    remainingSeconds,
    overtimeSeconds,
    exactAmount,
    overtimeAmount,
    liveAmount,
    hourlyRate,
    overtimeHourlyRate,
  };
}

export function getCoPlayerHourlyRate(settings: ShopSettings): number {
  const explicit = Number(settings.coPlayerRatePerHour) || 0;
  if (explicit > 0) return explicit;
  return Math.max(0, settings.rate3Controllers - settings.rate2Controllers);
}

export function computeCoPlayerMetrics(
  station: StationState,
  nowMs: number,
  settings: ShopSettings,
): {
  elapsedSeconds: number;
  remainingSeconds: number;
  overtimeSeconds: number;
  liveAmount: number;
  hourlyRate: number;
} {
  const hourlyRate = getCoPlayerHourlyRate(settings);
  const cp = station.coPlayer || createDefaultCoPlayer();
  if (cp.status === 'idle' || !cp.startTimeMs) {
    return {
      elapsedSeconds: 0,
      remainingSeconds: 0,
      overtimeSeconds: 0,
      liveAmount: 0,
      hourlyRate,
    };
  }

  const effectiveNow = cp.isPaused && cp.pausedAtMs > 0 ? cp.pausedAtMs : nowMs;
  const activeElapsedMs = Math.max(
    0,
    effectiveNow - cp.startTimeMs - (cp.accumulatedPausedMs || 0),
  );
  const elapsedSeconds = Math.floor(activeElapsedMs / 1000);

  let remainingSeconds = 0;
  let overtimeSeconds = 0;

  if (cp.mode === 'timed' && cp.targetEndTimeMs > 0) {
    const diffMs = cp.targetEndTimeMs - effectiveNow;
    if (diffMs > 0) {
      remainingSeconds = Math.ceil(diffMs / 1000);
    } else {
      overtimeSeconds = Math.floor(Math.abs(diffMs) / 1000);
    }
  }

  const rawTotal = (elapsedSeconds / 3600) * hourlyRate;
  const liveAmount = elapsedSeconds === 0 ? 0 : Math.round(rawTotal / 100) * 100;

  return {
    elapsedSeconds,
    remainingSeconds,
    overtimeSeconds,
    liveAmount,
    hourlyRate,
  };
}

export const ConsoleCard: React.FC<ConsoleCardProps> = ({
  station,
  nowMs,
  settings,
  onStart,
  onUpdateControllers,
  onChangeAlarmSound,
  onChangeRoundingMode,
  onTogglePause,
  onExtendTime,
  onChangeExtraRounds,
  onSilenceAlarm,
  onCancelSession,
  onStartCoPlayer,
  onToggleCoPlayerPause,
  onExtendCoPlayerTime,
  onSilenceCoPlayerAlarm,
  onResetCoPlayer,
  onClearStationBuffet,
  onOpenBuffetForStation,
  onRequestTransfer,
  onChangeStationColor,
  onRequestCheckout,
}) => {
  const [draftMode, setDraftMode] = useState<SessionMode>('timed');
  const [draftControllers, setDraftControllers] = useState<ControllerCount>(
    station.controllers,
  );
  const [draftHours, setDraftHours] = useState<string>('1');
  const [draftMinutes, setDraftMinutes] = useState<string>('00');
  const [draftCustomer, setDraftCustomer] = useState<string>('');
  const [startPulse, setStartPulse] = useState<boolean>(false);
  const [launchBurst, setLaunchBurst] = useState<boolean>(false);
  const prevStatusRef = useRef(station.status);
  const startSubmitLockRef = useRef(false);

  // Co-Player / Second Player independent draft state
  const [coExpanded, setCoExpanded] = useState<boolean>(false);
  const [coDraftMode, setCoDraftMode] = useState<SessionMode>('timed');
  const [coDraftMinutes, setCoDraftMinutes] = useState<string>('60');
  const [coDraftName, setCoDraftName] = useState<string>('');
  const coSubmitLockRef = useRef(false);

  // Prepayment before starting session state
  const [prepaidOpen, setPrepaidOpen] = useState<boolean>(false);
  const [prepaidMethod, setPrepaidMethod] = useState<PrepaidMethod>('none');
  const [prepaidTotalDraft, setPrepaidTotalDraft] = useState<string>('');
  const [prepaidCashDraft, setPrepaidCashDraft] = useState<string>('');
  const [prepaidOtherDraft, setPrepaidOtherDraft] = useState<string>('');
  const [prepaidCardId, setPrepaidCardId] = useState<string>('');
  const [prepaidRef, setPrepaidRef] = useState<string>('');
  const [colorPickerOpen, setColorPickerOpen] = useState<boolean>(false);

  const isDark = settings.colorMode !== 'light';

  useEffect(() => {
    if (!colorPickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setColorPickerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [colorPickerOpen]);

  const resetIdleDrafts = (controllersOverride?: ControllerCount) => {
    setDraftMode('timed');
    setDraftHours('1');
    setDraftMinutes('00');
    setDraftCustomer('');
    setPrepaidOpen(false);
    setPrepaidMethod('none');
    setPrepaidTotalDraft('');
    setPrepaidCashDraft('');
    setPrepaidOtherDraft('');
    setPrepaidCardId('');
    setPrepaidRef('');
    if (controllersOverride) {
      setDraftControllers(controllersOverride);
    }
  };

  useEffect(() => {
    if (station.status === 'idle' && prevStatusRef.current !== 'idle') {
      resetIdleDrafts(station.controllers);
      setCoExpanded(false);
    }
    if (station.status === 'running' && prevStatusRef.current === 'idle') {
      setLaunchBurst(true);
      const t = window.setTimeout(() => setLaunchBurst(false), 680);
      prevStatusRef.current = station.status;
      return () => window.clearTimeout(t);
    }
    prevStatusRef.current = station.status;
  }, [station.status, station.controllers]);

  const stationKey = String(station.stationNumber) as '1' | '2' | '3' | '4';
  const accent =
    settings.stationColors?.[stationKey] ||
    DEFAULT_STATION_COLORS[stationKey] ||
    settings.themeColor ||
    '#10b981';
  const accentFg = getContrastTextColor(accent);
  const titleSizeClass =
    STATION_TITLE_SIZE_OPTIONS.find((opt) => opt.id === settings.stationTitleSize)
      ?.className || 'text-5xl sm:text-6xl';
  const bankCards = settings.bankCards || [];
  const surface = SURFACE_THEMES[settings.surfaceTheme] ?? SURFACE_THEMES.slate;
  const cardBg = isDark ? surface.cardBg : surface.lightCardBg;
  const roundingStep = settings.roundingStep || 5000;
  const roundingMode: RoundingMode = station.roundingMode || 'none';

  const activeControllers =
    station.status === 'idle' ? draftControllers : station.controllers;
  const activeRate = getHourlyRate(activeControllers, settings);

  const metrics = computeLiveSessionMetrics(station, nowMs, settings);
  const coPlayer = station.coPlayer || createDefaultCoPlayer();
  const coMetrics = computeCoPlayerMetrics(station, nowMs, settings);
  const isRunning = station.status === 'running';
  const isAlarm = station.status === 'alarm';
  const isActive = isRunning || isAlarm;
  const isCoActive = coPlayer.status === 'running' || coPlayer.status === 'alarm';
  const isCoAlarm = coPlayer.status === 'alarm';

  // Last 5-minute red warning flags (for Player 1 and Player 2 independently)
  const isP1Warning =
    isRunning &&
    !station.isPaused &&
    station.mode === 'timed' &&
    metrics.remainingSeconds > 0 &&
    metrics.remainingSeconds <= 300;

  const isCoWarning =
    coPlayer.status === 'running' &&
    !coPlayer.isPaused &&
    coPlayer.mode === 'timed' &&
    coMetrics.remainingSeconds > 0 &&
    coMetrics.remainingSeconds <= 300;

  useEffect(() => {
    if (station.status === 'idle') {
      startSubmitLockRef.current = false;
    }
    if (coPlayer.status === 'idle') {
      coSubmitLockRef.current = false;
    }
  }, [station.status, coPlayer.status]);

  const parsedHours = Math.max(
    0,
    Math.min(24, Math.floor(Number(toEnglishDigits(draftHours)) || 0)),
  );
  const parsedMins = Math.max(
    0,
    Math.min(
      SCHEMA_LIMITS.MAX_DURATION_MIN,
      Math.floor(Number(toEnglishDigits(draftMinutes)) || 0),
    ),
  );
  const totalDraftMinutes = Math.max(
    1,
    Math.min(SCHEMA_LIMITS.MAX_DURATION_MIN, parsedHours * 60 + parsedMins),
  );

  // Real-time automatic price estimate when changing duration or controllers in idle mode
  const estimatedDraftAmount =
    Math.round(((totalDraftMinutes * 60) / 3600) * activeRate / 100) * 100;

  const isDraftCustomized =
    draftMode !== 'timed' ||
    draftHours !== '1' ||
    draftMinutes !== '00' ||
    draftControllers !== 2 ||
    draftCustomer.trim() !== '';

  const handlePresetClick = (mins: number) => {
    setDraftMode('timed');
    setDraftHours(String(Math.floor(mins / 60)));
    setDraftMinutes(String(mins % 60).padStart(2, '0'));
  };

  const parseMoneyLocal = (val: string) =>
    Math.max(
      0,
      Math.min(
        SCHEMA_LIMITS.MAX_AMOUNT,
        Number(toEnglishDigits(val).replace(/[^\d]/g, '')) || 0,
      ),
    );

  const isMixedPrepaid =
    prepaidMethod === 'mixed_cash_pos' || prepaidMethod === 'mixed_cash_card';
  const needsPrepaidCard =
    prepaidMethod === 'card_to_card' || prepaidMethod === 'mixed_cash_card';
  const needsPrepaidRef =
    prepaidMethod === 'pos' ||
    prepaidMethod === 'card_to_card' ||
    prepaidMethod === 'mixed_cash_pos' ||
    prepaidMethod === 'mixed_cash_card';

  const handleSelectPrepaidMethod = (next: PrepaidMethod) => {
    setPrepaidMethod(next);
    if (next === 'none') {
      setPrepaidTotalDraft('');
      setPrepaidCashDraft('');
      setPrepaidOtherDraft('');
      setPrepaidRef('');
      return;
    }
    const baseTotal =
      parseMoneyLocal(prepaidTotalDraft) ||
      (draftMode === 'timed' ? estimatedDraftAmount : activeRate);
    setPrepaidTotalDraft(baseTotal > 0 ? String(baseTotal) : '');
    if (next === 'mixed_cash_pos' || next === 'mixed_cash_card') {
      const half = Math.floor(baseTotal / 2);
      setPrepaidCashDraft(String(half));
      setPrepaidOtherDraft(String(baseTotal - half));
    }
    if (
      (next === 'card_to_card' || next === 'mixed_cash_card') &&
      !prepaidCardId &&
      bankCards.length > 0
    ) {
      setPrepaidCardId(bankCards[0].id);
    }
  };

  const handleStartClick = () => {
    if (isActive || startSubmitLockRef.current) return;
    startSubmitLockRef.current = true;
    setStartPulse(true);
    window.setTimeout(() => setStartPulse(false), 360);
    const mins = draftMode === 'open' ? 0 : totalDraftMinutes;
    const customer = draftCustomer.trim().slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX);

    let prepayment: PrepaymentPayload | undefined;
    if (prepaidMethod !== 'none') {
      const cashAmt = isMixedPrepaid ? parseMoneyLocal(prepaidCashDraft) : 0;
      const otherAmt = isMixedPrepaid ? parseMoneyLocal(prepaidOtherDraft) : 0;
      const totalAmt = isMixedPrepaid
        ? cashAmt + otherAmt
        : parseMoneyLocal(prepaidTotalDraft);
      if (totalAmt > 0) {
        const chosenCard = needsPrepaidCard
          ? bankCards.find((c) => c.id === prepaidCardId) || null
          : null;
        prepayment = {
          amount: totalAmt,
          method: prepaidMethod,
          cashAmount: prepaidMethod === 'cash' ? totalAmt : cashAmt,
          otherAmount:
            prepaidMethod === 'pos' || prepaidMethod === 'card_to_card'
              ? totalAmt
              : otherAmt,
          cardId: chosenCard?.id || '',
          cardLabel: chosenCard ? getCardShortLabel(chosenCard) : '',
          posRef: needsPrepaidRef
            ? toEnglishDigits(prepaidRef).trim().slice(0, SCHEMA_LIMITS.POS_REF_MAX)
            : '',
        };
      }
    }

    onStart(
      station.stationNumber,
      draftMode,
      draftControllers,
      mins,
      customer,
      prepayment,
    );
    resetIdleDrafts();
  };

  const parsedCoDraftMinutes = Math.max(
    1,
    Math.min(
      SCHEMA_LIMITS.MAX_DURATION_MIN,
      Math.floor(Number(toEnglishDigits(coDraftMinutes)) || 60),
    ),
  );

  const handleStartCoPlayerClick = () => {
    if (isCoActive || coSubmitLockRef.current) return;
    coSubmitLockRef.current = true;
    const mins = coDraftMode === 'open' ? 0 : parsedCoDraftMinutes;
    const name = coDraftName.trim().slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX);
    onStartCoPlayer(station.stationNumber, coDraftMode, mins, name);
    setCoDraftName('');
  };

  const handleControllerSelect = (count: ControllerCount) => {
    if (station.status === 'idle') {
      setDraftControllers(count);
    } else {
      onUpdateControllers(station.stationNumber, count);
    }
  };

  const cardBorderColor =
    isAlarm || isCoAlarm || isP1Warning || isCoWarning
      ? 'rgba(244, 63, 94, 0.85)'
      : isRunning
        ? station.isPaused
          ? 'rgba(245, 158, 11, 0.78)'
          : hexToRgba(accent, 0.65)
        : isDark
          ? 'rgba(255, 255, 255, 0.22)'
          : 'rgba(255, 255, 255, 0.58)';

  // Status Badge Logic (Green = آزاد, Red = در حال استفاده, Amber = متوقف‌شده, Pulsing Red = پایان زمان)
  const statusConfig = isAlarm
    ? {
        label: 'پایان زمان',
        dotClass: 'bg-white animate-ping',
        badgeClass:
          'bg-rose-600/95 text-white border-rose-300/70 shadow-sm shadow-rose-900/40 animate-alarm-blink',
      }
    : isP1Warning
      ? {
          label: '۵ دقیقه پایانی',
          dotClass: 'bg-white animate-ping',
          badgeClass:
            'bg-rose-600/90 text-white border-rose-300/60 shadow-sm',
        }
      : isRunning && station.isPaused
        ? {
            label: 'متوقف‌شده',
            dotClass: 'bg-amber-400',
            badgeClass:
              'bg-amber-500/25 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 border-amber-500/50 backdrop-blur-md',
          }
        : isRunning
          ? {
              label: 'در حال استفاده',
              dotClass: 'bg-rose-500 animate-pulse',
              badgeClass:
                'bg-rose-500/20 dark:bg-rose-500/25 text-rose-800 dark:text-rose-200 border-rose-500/50 backdrop-blur-md',
            }
          : {
              label: 'آزاد',
              dotClass: 'bg-emerald-500',
              badgeClass:
                'bg-emerald-500/20 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-500/45 backdrop-blur-md',
            };

  const buffetAmount = Math.max(0, Number(station.buffetAmount) || 0);
  const extraRounds = Math.max(0, Math.floor(Number(station.extraRounds) || 0));
  const extraRoundPrice = Math.max(0, Number(settings.extraRoundPrice) || 0);
  const extraRoundsAmount = extraRounds * extraRoundPrice;
  const prepaidAmount = Math.max(0, Math.round(Number(station.prepaidAmount) || 0));
  const totalBillAmount =
    metrics.liveAmount + coMetrics.liveAmount + buffetAmount + extraRoundsAmount;
  const remainingDueAmount = Math.max(0, totalBillAmount - prepaidAmount);

  return (
    <motion.section
      aria-label={`دستگاه ${station.stationNumber}`}
      animate={
        launchBurst
          ? { scale: [1, 1.022, 0.995, 1] }
          : { scale: 1 }
      }
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      style={{
        backgroundColor: cardBg,
        borderColor: cardBorderColor,
        borderTopColor: accent,
      }}
      className={`font-card-fa glass-card-surface relative z-[1] min-w-0 w-full max-w-full flex-1 h-full flex flex-col border border-t-[3px] rounded-2xl overflow-hidden transition-colors duration-300 ${
        isAlarm ? 'ring-1 ring-rose-400/60' : ''
      } ${launchBurst ? 'animate-start-aura' : ''}`}
    >
      {/* Visual header banner with pure large centered Station Number & corner Status Badge */}
      <div className="relative min-h-[76px] sm:min-h-[86px] w-full overflow-hidden border-b border-white/20 dark:border-white/15 shrink-0 flex items-center justify-center">
        <img
          src="/src/assets/images/console_station_card_1796968355718.jpg"
          alt={String(station.stationNumber)}
          referrerPolicy="no-referrer"
          className={`absolute inset-0 h-full w-full object-cover transition-all duration-500 ease-out group-hover/card:scale-105 ${
            isDark ? 'opacity-45 group-hover/card:opacity-60' : 'opacity-25 group-hover/card:opacity-35'
          }`}
        />
        <div
          className="absolute inset-0"
          style={{
            background: isDark
              ? `radial-gradient(circle at 50% 50%, ${hexToRgba(accent, 0.34)} 0%, rgba(8, 13, 20, 0.78) 68%, rgba(8, 13, 20, 0.9) 100%)`
              : `radial-gradient(circle at 50% 50%, ${hexToRgba(accent, 0.24)} 0%, rgba(255, 255, 255, 0.8) 70%, rgba(241, 245, 249, 0.92) 100%)`,
          }}
        />

        {onChangeStationColor ? (
          <button
            type="button"
            onClick={() => setColorPickerOpen((prev) => !prev)}
            title="رنگ‌آمیزی سریع"
            aria-label={`تغییر رنگ دستگاه ${station.stationNumber}`}
            aria-expanded={colorPickerOpen}
            style={{
              borderColor: hexToRgba(accent, colorPickerOpen ? 0.85 : 0.45),
              backgroundColor: colorPickerOpen
                ? hexToRgba(accent, isDark ? 0.3 : 0.22)
                : isDark
                  ? 'rgba(8, 13, 20, 0.58)'
                  : 'rgba(255, 255, 255, 0.78)',
            }}
            className="absolute top-2 right-2 z-10 inline-flex items-center justify-center w-7 h-7 rounded-lg border backdrop-blur-sm transition-all duration-150 hover:scale-105 active:scale-95 cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5" style={{ color: accent }} />
          </button>
        ) : (
          <span
            aria-hidden="true"
            className="absolute top-2 right-2.5 z-10 w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
            style={{
              backgroundColor: accent,
              boxShadow: `0 0 8px ${hexToRgba(accent, 0.8)}`,
            }}
          />
        )}

        <div
          className={`absolute top-2 left-2 z-10 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold shrink-0 leading-none ${statusConfig.badgeClass}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusConfig.dotClass}`} />
          <span>{statusConfig.label}</span>
        </div>

        <h2
          aria-label={String(station.stationNumber)}
          style={{
            color: accent,
            textShadow: isDark
              ? `0 2px 14px ${hexToRgba(accent, 0.6)}, 0 1px 2px rgba(0,0,0,0.8)`
              : `0 2px 10px ${hexToRgba(accent, 0.32)}, 0 1px 0 rgba(255,255,255,0.85)`,
          }}
          className={`relative z-10 font-card-digits ${titleSizeClass} font-black leading-none tracking-tight text-center select-none px-12 py-2`}
        >
          {station.stationNumber}
        </h2>
      </div>

      {/* Collapsible quick accent color picker */}
      <AnimatePresence initial={false}>
        {onChangeStationColor && colorPickerOpen && (
          <motion.div
            key="quick-color-tray"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden border-b border-white/15 shrink-0"
            style={{
              backgroundColor: isDark
                ? 'rgba(8, 13, 20, 0.62)'
                : 'rgba(241, 245, 249, 0.85)',
            }}
          >
            <div className="px-2.5 py-2 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-100">
                  <Palette className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                  <span>رنگ تأکید سریع</span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeStationColor(
                        station.stationNumber,
                        DEFAULT_STATION_COLORS[stationKey],
                      )
                    }
                    title="بازنشانی به رنگ پیش‌فرض"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-slate-300/60 dark:border-white/15 text-[10px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>پیش‌فرض</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setColorPickerOpen(false)}
                    aria-label="بستن انتخاب رنگ"
                    className="inline-flex items-center justify-center w-5 h-5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div className="flex items-center flex-wrap gap-1.5">
                {STATION_ACCENT_SWATCHES.map((swatch) => {
                  const active = accent.toLowerCase() === swatch.color.toLowerCase();
                  return (
                    <button
                      key={swatch.color}
                      type="button"
                      title={swatch.label}
                      aria-label={`رنگ ${swatch.label}`}
                      onClick={() =>
                        onChangeStationColor(station.stationNumber, swatch.color)
                      }
                      style={{
                        backgroundColor: swatch.color,
                        boxShadow: active
                          ? `0 0 0 2px ${isDark ? '#0b1220' : '#ffffff'}, 0 0 0 4px ${swatch.color}`
                          : undefined,
                      }}
                      className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                        active ? 'scale-110' : 'hover:scale-110 opacity-90 hover:opacity-100'
                      }`}
                    />
                  );
                })}

                <label
                  title="انتخاب رنگ دلخواه"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-slate-300/60 dark:border-white/20 bg-white/50 dark:bg-black/35 text-[10px] font-bold text-slate-800 dark:text-slate-200 cursor-pointer hover:bg-white/75 dark:hover:bg-white/10 transition-colors mr-auto"
                >
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(accent) ? accent : DEFAULT_STATION_COLORS[stationKey]}
                    onChange={(e) =>
                      onChangeStationColor(station.stationNumber, e.target.value)
                    }
                    className="w-3.5 h-3.5 rounded-sm border-0 bg-transparent p-0 cursor-pointer"
                  />
                  <span>دلخواه</span>
                </label>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Main Column Body */}
      <div className="flex-1 min-w-0 flex flex-col justify-between p-2.5 sm:p-3 gap-1.5 sm:gap-2">
        {/* Controller Count Selector (1 / 2 / 3 / 4 controllers) */}
        <div className="space-y-1 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] text-slate-800 dark:text-slate-200 min-w-0">
            <span className="flex items-center gap-1 font-semibold shrink-0">
              <Gamepad2 className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
              <span>تعداد دسته</span>
            </span>
            <span className="text-slate-700 dark:text-slate-300 truncate font-medium">
              ساعتی{' '}
              <span className="font-card-digits text-xs sm:text-sm font-black text-slate-950 dark:text-white">
                {formatToman(activeRate)}
              </span>{' '}
              تومان
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1 p-0.5 bg-white/35 dark:bg-black/35 rounded-lg border border-white/35 dark:border-white/15">
            {([1, 2, 3, 4] as ControllerCount[]).map((cnt) => {
              const selected = activeControllers === cnt;
              return (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => handleControllerSelect(cnt)}
                  style={
                    selected
                      ? { backgroundColor: accent, color: accentFg }
                      : undefined
                  }
                  className={`min-w-0 py-1 px-0.5 rounded-md text-[11px] font-bold transition-all duration-150 active:scale-95 whitespace-nowrap cursor-pointer ${
                    selected
                      ? 'shadow-sm'
                      : 'text-slate-800 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  <span className="font-card-digits font-extrabold">{cnt}</span> دسته
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact End-of-Time Alarm Selector & Test */}
        <div className="flex items-center gap-1.5 bg-white/35 dark:bg-black/35 border border-white/35 dark:border-white/15 rounded-lg px-2 py-1 min-w-0">
          <Bell className="w-3 h-3 shrink-0 text-amber-500 dark:text-amber-400" />
          <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0">
            زنگ:
          </span>
          <select
            aria-label={`نوع زنگ ${station.stationNumber}`}
            value={station.alarmSound}
            onChange={(e) =>
              onChangeAlarmSound(
                station.stationNumber,
                e.target.value as AlarmSoundType,
              )
            }
            className="flex-1 min-w-0 w-full truncate bg-transparent text-[11px] font-semibold text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
          >
            {ALARM_SOUND_OPTIONS.map((opt) => (
              <option
                key={opt.id}
                value={opt.id}
                className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white"
              >
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            title="پخش تست زنگ"
            onClick={() => playEndAlarm(station.alarmSound)}
            className="p-1 rounded-md bg-white/50 dark:bg-white/10 hover:bg-white/80 dark:hover:bg-white/20 text-slate-800 dark:text-slate-100 transition-colors shrink-0 cursor-pointer"
          >
            <Volume2 className="w-3 h-3" />
          </button>
        </div>

        {/* IDLE vs ACTIVE MODE CONTROLS with smooth AnimatePresence enter/exit */}
        <AnimatePresence mode="wait" initial={false}>
        {!isActive ? (
          <motion.div
            key="idle"
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-1.5 flex-1 flex flex-col justify-between min-w-0"
          >
            <div className="space-y-1.5 min-w-0">
              {/* Mode Switch: Timed vs Open Free Time */}
              <div className="grid grid-cols-2 gap-1 p-0.5 bg-white/35 dark:bg-black/35 rounded-lg border border-white/35 dark:border-white/15">
                <button
                  type="button"
                  onClick={() => setDraftMode('timed')}
                  style={
                    draftMode === 'timed'
                      ? { backgroundColor: accent, color: accentFg }
                      : undefined
                  }
                  className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] font-bold transition-all duration-150 active:scale-95 whitespace-nowrap cursor-pointer ${
                    draftMode === 'timed'
                      ? 'shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Clock className="w-3 h-3 shrink-0" />
                  <span>زمان مشخص</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDraftMode('open')}
                  style={
                    draftMode === 'open'
                      ? { backgroundColor: accent, color: accentFg }
                      : undefined
                  }
                  className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] font-bold transition-all duration-150 active:scale-95 whitespace-nowrap cursor-pointer ${
                    draftMode === 'open'
                      ? 'shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <InfinityIcon className="w-3 h-3 shrink-0" />
                  <span>وقت آزاد</span>
                </button>
              </div>

              <AnimatePresence mode="wait" initial={false}>
              {draftMode === 'timed' ? (
                <motion.div
                  key="draft-timed"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-1.5 min-w-0"
                >
                  <div className="grid grid-cols-5 gap-1">
                    {[30, 60, 90, 120, 180].map((mins) => {
                      const activePreset = totalDraftMinutes === mins;
                      return (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => handlePresetClick(mins)}
                          style={
                            activePreset
                              ? {
                                  backgroundColor: hexToRgba(accent, isDark ? 0.32 : 0.2),
                                  borderColor: hexToRgba(accent, 0.85),
                                  color: isDark ? '#ffffff' : '#0f172a',
                                }
                              : undefined
                          }
                          className={`min-w-0 py-1 px-0.5 rounded-md text-[11px] font-card-digits font-bold transition-all duration-150 active:scale-95 border cursor-pointer whitespace-nowrap ${
                            activePreset
                              ? 'shadow-sm'
                              : 'bg-white/35 dark:bg-black/30 border-white/35 dark:border-white/15 text-slate-800 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10'
                          }`}
                        >
                          {mins}m
                        </button>
                      );
                    })}
                  </div>

                  {/* Compact Inline Hour & Minute inputs */}
                  <div className="grid grid-cols-2 gap-1.5 min-w-0" dir="ltr">
                    <label className="flex items-center justify-between gap-1 bg-white/55 dark:bg-black/40 border border-white/45 dark:border-white/20 rounded-lg px-2 py-1 min-w-0 focus-within:border-emerald-500">
                      <span className="text-[11px] text-slate-700 dark:text-slate-300 font-semibold shrink-0">
                        ساعت
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        size={1}
                        maxLength={2}
                        aria-label="ساعت"
                        value={draftHours}
                        onChange={(e) => {
                          const clean = toEnglishDigits(e.target.value).replace(/[^\d]/g, '');
                          setDraftHours(clean);
                        }}
                        className="w-11 min-w-0 bg-transparent text-sm sm:text-base font-card-digits font-black text-center text-slate-950 dark:text-white focus:outline-none"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-1 bg-white/55 dark:bg-black/40 border border-white/45 dark:border-white/20 rounded-lg px-2 py-1 min-w-0 focus-within:border-emerald-500">
                      <span className="text-[11px] text-slate-700 dark:text-slate-300 font-semibold shrink-0">
                        دقیقه
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        size={1}
                        maxLength={3}
                        aria-label="دقیقه"
                        value={draftMinutes}
                        onChange={(e) => {
                          const clean = toEnglishDigits(e.target.value).replace(/[^\d]/g, '');
                          setDraftMinutes(clean);
                        }}
                        className="w-11 min-w-0 bg-transparent text-sm sm:text-base font-card-digits font-black text-center text-slate-950 dark:text-white focus:outline-none"
                      />
                    </label>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="draft-open"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed text-slate-800 dark:text-slate-100"
                  style={{
                    backgroundColor: hexToRgba(accent, isDark ? 0.16 : 0.14),
                    borderColor: hexToRgba(accent, 0.4),
                  }}
                >
                  در حالت <span className="font-bold">وقت آزاد</span> امکان <span className="font-bold">توقف موقت</span> و ادامه در هر زمان وجود دارد.
                </motion.div>
              )}
              </AnimatePresence>

              {/* Compact Live Auto Price Preview */}
              <div className="rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-1.5 bg-white/45 dark:bg-black/35 border-white/40 dark:border-white/15">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-800 dark:text-slate-200 min-w-0 truncate">
                  <Coins className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                  <span className="truncate">
                    {draftMode === 'timed' ? (
                      <>
                        قیمت (<span className="font-card-digits font-extrabold">{totalDraftMinutes}</span> دقیقه)
                      </>
                    ) : (
                      'نرخ لحظه‌ای'
                    )}
                  </span>
                </span>
                <div className="flex items-baseline gap-1 shrink-0">
                  <span
                    className="font-card-digits text-sm sm:text-base font-black"
                    style={{ color: isDark ? '#34d399' : '#047857' }}
                  >
                    {formatToman(draftMode === 'timed' ? estimatedDraftAmount : activeRate)}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                    {draftMode === 'timed' ? 'تومان' : 'تومان/س'}
                  </span>
                </div>
              </div>

              {buffetAmount > 0 ? (
                <div className="rounded-lg border border-amber-400/40 bg-amber-500/15 dark:bg-amber-500/10 px-2.5 py-1 flex items-center justify-between gap-1.5 text-[11px]">
                  <div className="min-w-0 flex items-center gap-1">
                    <Coffee className="w-3 h-3 text-amber-500 shrink-0" />
                    <span className="truncate text-slate-800 dark:text-amber-100 font-semibold">
                      بوفه: {station.buffetSummary || 'سفارش'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-card-digits font-extrabold text-amber-700 dark:text-amber-300">
                      +{formatToman(buffetAmount)}
                    </span>
                    {onClearStationBuffet ? (
                      <button
                        type="button"
                        onClick={() => onClearStationBuffet(station.stationNumber)}
                        title="حذف حساب بوفه از این دستگاه"
                        className="p-0.5 rounded hover:bg-black/15 dark:hover:bg-white/15 text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="relative">
                <User className="w-3 h-3 text-slate-500 dark:text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  list="mrfifa-customers-list"
                  maxLength={SCHEMA_LIMITS.CUSTOMER_NAME_MAX}
                  placeholder="نام مشتری (اختیاری)"
                  value={draftCustomer}
                  onChange={(e) => setDraftCustomer(e.target.value)}
                  className="w-full bg-white/50 dark:bg-black/35 border border-white/40 dark:border-white/15 rounded-lg pr-7 pl-2.5 py-1.5 text-[11px] text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 dark:focus:border-white/35"
                />
              </div>

              {/* Prepayment before starting session */}
              <div
                className="rounded-lg border px-2 py-1.5 bg-white/35 dark:bg-black/30"
                style={{
                  borderColor:
                    prepaidMethod !== 'none'
                      ? hexToRgba(accent, 0.7)
                      : isDark
                        ? 'rgba(255,255,255,0.14)'
                        : 'rgba(148,163,184,0.35)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    const nextOpen = !prepaidOpen;
                    setPrepaidOpen(nextOpen);
                    if (nextOpen && prepaidMethod === 'none') {
                      handleSelectPrepaidMethod('cash');
                    }
                  }}
                  className="w-full flex items-center justify-between gap-1 text-[10px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1 truncate">
                    <Wallet className="w-3 h-3 shrink-0" style={{ color: accent }} />
                    <span className="truncate">تسویه / پیش‌پرداخت قبل شروع</span>
                  </span>
                  <span
                    className="font-card-digits text-[10px] font-extrabold shrink-0"
                    style={{ color: prepaidMethod !== 'none' ? accent : undefined }}
                  >
                    {prepaidMethod !== 'none'
                      ? `${formatToman(
                          isMixedPrepaid
                            ? parseMoneyLocal(prepaidCashDraft) + parseMoneyLocal(prepaidOtherDraft)
                            : parseMoneyLocal(prepaidTotalDraft),
                        )} ت`
                      : prepaidOpen
                        ? 'بستن'
                        : 'اختیاری'}
                  </span>
                </button>

                {prepaidOpen ? (
                  <div className="mt-1.5 pt-1.5 border-t border-white/25 dark:border-white/10 space-y-1.5">
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'none', label: 'ندارد' },
                          { id: 'cash', label: 'نقدی' },
                          { id: 'pos', label: 'پوز کارت' },
                          { id: 'card_to_card', label: 'کارت‌به‌کارت' },
                          { id: 'mixed_cash_pos', label: 'نصف نقد+پوز' },
                          { id: 'mixed_cash_card', label: 'نصف نقد+کارت' },
                        ] as { id: PrepaidMethod; label: string }[]
                      ).map((opt) => {
                        const active = prepaidMethod === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleSelectPrepaidMethod(opt.id)}
                            style={
                              active
                                ? { backgroundColor: accent, color: accentFg }
                                : undefined
                            }
                            className={`py-1 px-1 rounded text-[9px] font-bold border transition-colors cursor-pointer truncate ${
                              active
                                ? 'border-transparent shadow-sm'
                                : 'bg-white/45 dark:bg-black/35 border-white/30 dark:border-white/10 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {prepaidMethod !== 'none' ? (
                      isMixedPrepaid ? (
                        <div className="grid grid-cols-2 gap-1">
                          <label className="block">
                            <span className="block text-[9px] text-slate-600 dark:text-slate-400 mb-0.5">
                              نقدی (ت)
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              dir="ltr"
                              value={prepaidCashDraft}
                              onChange={(e) =>
                                setPrepaidCashDraft(
                                  toEnglishDigits(e.target.value).replace(/[^\d]/g, ''),
                                )
                              }
                              className="w-full bg-white/70 dark:bg-black/45 border border-white/40 dark:border-white/15 rounded px-1.5 py-1 text-[10px] font-card-digits font-bold text-slate-900 dark:text-white focus:outline-none"
                            />
                          </label>
                          <label className="block">
                            <span className="block text-[9px] text-slate-600 dark:text-slate-400 mb-0.5">
                              {prepaidMethod === 'mixed_cash_pos' ? 'پوز (ت)' : 'کارت (ت)'}
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              dir="ltr"
                              value={prepaidOtherDraft}
                              onChange={(e) =>
                                setPrepaidOtherDraft(
                                  toEnglishDigits(e.target.value).replace(/[^\d]/g, ''),
                                )
                              }
                              className="w-full bg-white/70 dark:bg-black/45 border border-white/40 dark:border-white/15 rounded px-1.5 py-1 text-[10px] font-card-digits font-bold text-slate-900 dark:text-white focus:outline-none"
                            />
                          </label>
                        </div>
                      ) : (
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          placeholder="مبلغ پیش‌پرداخت (تومان)"
                          value={prepaidTotalDraft}
                          onChange={(e) =>
                            setPrepaidTotalDraft(
                              toEnglishDigits(e.target.value).replace(/[^\d]/g, ''),
                            )
                          }
                          className="w-full bg-white/70 dark:bg-black/45 border border-white/40 dark:border-white/15 rounded px-2 py-1 text-[10px] font-card-digits font-bold text-slate-900 dark:text-white focus:outline-none"
                        />
                      )
                    ) : null}

                    {needsPrepaidCard && bankCards.length > 0 ? (
                      <select
                        aria-label="کارت بانکی مقصد پیش‌پرداخت"
                        value={prepaidCardId}
                        onChange={(e) => setPrepaidCardId(e.target.value)}
                        className="w-full bg-white/75 dark:bg-black/50 border border-white/40 dark:border-white/15 rounded px-1.5 py-1 text-[10px] font-semibold text-slate-900 dark:text-white focus:outline-none"
                      >
                        {bankCards.map((c) => (
                          <option
                            key={c.id}
                            value={c.id}
                            className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white"
                          >
                            {getCardShortLabel(c)}
                            {c.cardNumber ? ` — ${formatCardNumber(c.cardNumber)}` : ''}
                          </option>
                        ))}
                      </select>
                    ) : null}

                    {needsPrepaidRef ? (
                      <input
                        type="text"
                        maxLength={SCHEMA_LIMITS.POS_REF_MAX}
                        placeholder="شماره پیگیری / ۴ رقم کارت (اختیاری)"
                        value={prepaidRef}
                        onChange={(e) => setPrepaidRef(toEnglishDigits(e.target.value))}
                        className="w-full bg-white/65 dark:bg-black/40 border border-white/35 dark:border-white/15 rounded px-2 py-1 text-[10px] font-card-digits text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none"
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Primary Solid Start Order Button (strictly locked when active) */}
            <div className="space-y-1.5 pt-0.5 min-w-0">
              <button
                type="button"
                disabled={isActive}
                onClick={handleStartClick}
                style={{
                  backgroundImage: `linear-gradient(135deg, ${accent} 0%, ${hexToRgba(accent, 0.85)} 100%)`,
                  color: accentFg,
                  boxShadow: `0 8px 20px ${hexToRgba(accent, 0.34)}`,
                }}
                className={`w-full min-h-[42px] inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl text-sm font-extrabold tracking-tight border border-white/25 hover:brightness-110 active:scale-[0.97] transition-all duration-150 whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  startPulse ? 'animate-start-click' : ''
                }`}
              >
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>شروع سفارش</span>
              </button>

              <div className="grid grid-cols-2 gap-1.5 min-w-0">
                <button
                  type="button"
                  disabled
                  title="پس از شروع سفارش فعال می‌شود"
                  className="min-w-0 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border bg-white/25 dark:bg-white/[0.06] border-white/25 dark:border-white/10 text-slate-500 dark:text-slate-400 text-[11px] font-semibold cursor-not-allowed whitespace-nowrap"
                >
                  <Pause className="w-3 h-3 shrink-0" />
                  <span>توقف</span>
                </button>

                <button
                  type="button"
                  title="ریست تنظیمات پیش‌فرض"
                  disabled={!isDraftCustomized}
                  onClick={() => resetIdleDrafts(2)}
                  className={`min-w-0 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-all duration-150 active:scale-95 whitespace-nowrap ${
                    isDraftCustomized
                      ? 'bg-white/45 dark:bg-white/15 hover:bg-white/70 dark:hover:bg-white/25 border-white/50 dark:border-white/20 text-slate-900 dark:text-white cursor-pointer'
                      : 'bg-white/20 dark:bg-white/[0.04] border-white/20 dark:border-white/10 text-slate-500 dark:text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <RotateCcw className="w-3 h-3 shrink-0" />
                  <span>ریست</span>
                </button>
              </div>
            </div>
          </motion.div>
        ) : (
          /* COMPACT ACTIVE / ALARM MODE DISPLAY */
          <motion.div
            key="active"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-1.5 flex-1 flex flex-col justify-between min-w-0"
          >
            <div className="space-y-1.5 min-w-0">
              {station.customerName ? (
                <div className="text-[11px] text-slate-700 dark:text-slate-300 flex items-center justify-between border-b border-slate-200/80 dark:border-white/10 pb-1">
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <User className="w-3 h-3" />
                    <span>مشتری</span>
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white truncate max-w-[160px]">
                    {station.customerName}
                  </span>
                </div>
              ) : null}

              {/* Compact Start & End Clock */}
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <div className="bg-white/40 dark:bg-black/35 border border-white/40 dark:border-white/15 rounded-lg px-2 py-1.5 flex items-center justify-between gap-1 min-w-0">
                  <span className="text-slate-600 dark:text-slate-400 shrink-0">شروع</span>
                  <span className="font-card-digits text-xs sm:text-sm font-extrabold text-slate-950 dark:text-white truncate">
                    {formatClockHMS(station.startTimeMs)}
                  </span>
                </div>
                <div className="bg-white/40 dark:bg-black/35 border border-white/40 dark:border-white/15 rounded-lg px-2 py-1.5 flex items-center justify-between gap-1 min-w-0">
                  <span className="text-slate-600 dark:text-slate-400 shrink-0">پایان</span>
                  <span className="font-card-digits text-xs sm:text-sm font-extrabold text-slate-950 dark:text-white truncate">
                    {station.mode === 'open'
                      ? 'آزاد'
                      : formatClockHMS(station.targetEndTimeMs)}
                  </span>
                </div>
              </div>

              {/* Compact Live Timer Box with Pause/Stop & Reset + 5-min Red Warning */}
              <div
                className={`rounded-xl p-2 sm:p-2.5 border min-w-0 transition-colors ${
                  isAlarm
                    ? 'bg-rose-500/20 dark:bg-rose-950/60 border-rose-500/75 animate-alarm-blink'
                    : isP1Warning
                      ? 'bg-rose-500/18 dark:bg-rose-950/50 border-rose-500/80 ring-1 ring-rose-500/40'
                      : station.isPaused
                        ? 'bg-amber-500/20 dark:bg-amber-950/40 border-amber-500/60'
                        : 'bg-white/45 dark:bg-black/40 border-white/45 dark:border-white/15'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 text-[11px] text-slate-700 dark:text-slate-300 mb-1">
                  <span className="inline-flex items-center gap-1 font-semibold truncate">
                    <Clock
                      className="w-3 h-3 shrink-0"
                      style={{ color: isP1Warning || isAlarm ? '#f43f5e' : accent }}
                    />
                    <span
                      className={`truncate ${
                        isP1Warning ? 'text-rose-700 dark:text-rose-300 font-extrabold' : ''
                      }`}
                    >
                      {station.isPaused
                        ? 'متوقف‌شده'
                        : station.mode === 'open'
                          ? 'سپری‌شده'
                          : metrics.overtimeSeconds > 0
                            ? 'وقت اضافه'
                            : isP1Warning
                              ? '۵ دقیقه پایانی!'
                              : 'باقیمانده'}
                    </span>
                  </span>
                  <span className="font-card-digits text-[11px] font-bold text-slate-700 dark:text-slate-300 shrink-0">
                    کل: {formatDurationHMS(metrics.elapsedSeconds)}
                  </span>
                </div>

                <div
                  className={`font-card-digits text-2xl sm:text-3xl font-black leading-none tracking-tight mb-2 ${
                    isAlarm || isP1Warning
                      ? 'text-rose-600 dark:text-rose-400'
                      : station.isPaused
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-slate-950 dark:text-white'
                  }`}
                >
                  {station.mode === 'open'
                    ? formatDurationHMS(metrics.elapsedSeconds)
                    : metrics.overtimeSeconds > 0
                      ? `+${formatDurationHMS(metrics.overtimeSeconds)}`
                      : formatDurationHMS(metrics.remainingSeconds)}
                </div>

                <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => onTogglePause(station.stationNumber)}
                    className={`min-w-0 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] sm:text-xs font-extrabold border shadow-sm transition-all duration-150 active:scale-95 cursor-pointer ${
                      station.isPaused
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-300'
                        : 'bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-300'
                    }`}
                  >
                    {station.isPaused ? (
                      <>
                        <Play className="w-3 h-3 fill-current shrink-0" />
                        <span className="truncate">ادامه</span>
                      </>
                    ) : (
                      <>
                        <Pause className="w-3 h-3 shrink-0" />
                        <span className="truncate">توقف</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onCancelSession(station.stationNumber)}
                    className="min-w-0 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-[11px] sm:text-xs font-bold text-rose-800 dark:text-rose-200 transition-all duration-150 active:scale-95 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3 shrink-0" />
                    <span className="truncate">ریست</span>
                  </button>
                </div>

                {onRequestTransfer ? (
                  <button
                    type="button"
                    onClick={() => onRequestTransfer(station.stationNumber)}
                    title="جابجایی مشتری و زمان فعال به میز آزاد دیگر"
                    className="mt-1.5 w-full min-w-0 inline-flex items-center justify-center gap-1.5 py-1 px-2 rounded-lg bg-white/55 dark:bg-white/[0.07] hover:bg-white/80 dark:hover:bg-white/[0.14] border border-slate-300/75 dark:border-white/15 text-[11px] font-semibold text-slate-800 dark:text-slate-200 transition-all duration-150 active:scale-[0.98] cursor-pointer"
                  >
                    <ArrowLeftRight
                      className="w-3 h-3 shrink-0"
                      style={{ color: accent }}
                    />
                    <span className="truncate">جابجایی به میز دیگر</span>
                  </button>
                ) : null}

                {metrics.overtimeSeconds > 0 ? (
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-rose-700 dark:text-rose-300 font-semibold">
                    <span>وقت اضافه:</span>
                    <span className="font-card-digits font-extrabold">
                      +{formatToman(metrics.overtimeAmount)} تومان
                    </span>
                  </div>
                ) : null}

                <div className="mt-2 pt-1.5 border-t border-white/30 dark:border-white/15 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                      <Coins className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                      <span>
                        {buffetAmount > 0 || extraRoundsAmount > 0 || coMetrics.liveAmount > 0
                          ? 'جمع کل دستگاه'
                          : 'حساب لحظه‌ای'}
                      </span>
                    </span>
                    <div className="flex items-baseline gap-1">
                      <span
                        className="font-card-digits text-lg sm:text-xl font-black"
                        style={{ color: isDark ? '#34d399' : '#047857' }}
                      >
                        {formatToman(totalBillAmount)}
                      </span>
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">تومان</span>
                    </div>
                  </div>

                  {isCoActive ? (
                    <div className="rounded-md bg-sky-500/15 dark:bg-sky-500/10 border border-sky-400/35 px-2 py-1 text-[10px] flex items-center justify-between gap-1.5 text-sky-900 dark:text-sky-200">
                      <span className="truncate font-semibold">
                        نفر اول {formatToman(metrics.liveAmount)} + هم‌بازی{' '}
                        {formatToman(coMetrics.liveAmount)}
                      </span>
                      <span className="font-card-digits font-extrabold shrink-0">
                        +{formatToman(coMetrics.liveAmount)} ت
                      </span>
                    </div>
                  ) : null}

                  {extraRounds > 0 ? (
                    <div className="rounded-md bg-emerald-500/15 dark:bg-emerald-500/10 border border-emerald-400/35 px-2 py-1 text-[10px] flex items-center justify-between gap-1.5 text-emerald-800 dark:text-emerald-300">
                      <span className="truncate font-semibold">
                        وقت اضافه: <span className="font-card-digits font-extrabold">{extraRounds}</span> دست ({formatToman(extraRoundPrice)})
                      </span>
                      <span className="font-card-digits font-extrabold shrink-0">
                        +{formatToman(extraRoundsAmount)} ت
                      </span>
                    </div>
                  ) : null}

                  {buffetAmount > 0 ? (
                    <div className="rounded-md bg-amber-500/15 dark:bg-amber-500/10 border border-amber-400/35 px-2 py-1 text-[10px] flex items-center justify-between gap-1.5 text-amber-800 dark:text-amber-300">
                      <span className="inline-flex items-center gap-1 truncate">
                        <Coffee className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          بازی {formatToman(metrics.liveAmount)} + بوفه {formatToman(buffetAmount)}
                        </span>
                      </span>
                      {onClearStationBuffet ? (
                        <button
                          type="button"
                          onClick={() => onClearStationBuffet(station.stationNumber)}
                          title="پاک کردن هزینه بوفه دستگاه"
                          className="p-0.5 rounded hover:bg-black/15 dark:hover:bg-white/15 cursor-pointer shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  {prepaidAmount > 0 ? (
                    <div
                      className="rounded-md border px-2 py-1 text-[10px] flex items-center justify-between gap-1.5 font-bold"
                      style={{
                        backgroundColor: hexToRgba(accent, isDark ? 0.14 : 0.1),
                        borderColor: hexToRgba(accent, 0.45),
                        color: isDark ? '#ffffff' : '#0f172a',
                      }}
                    >
                      <span className="truncate font-card-digits">
                        پیش‌پرداخت: -{formatToman(prepaidAmount)} ت
                      </span>
                      <span className="font-card-digits shrink-0">
                        مانده: {formatToman(remainingDueAmount)} ت
                      </span>
                    </div>
                  ) : null}

                  {roundingMode !== 'none' && metrics.exactAmount !== metrics.liveAmount ? (
                    <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                      <span>بدون گرد:</span>
                      <span className="font-card-digits">
                        {formatToman(metrics.exactAmount)} تومان
                      </span>
                    </div>
                  ) : null}

                  {/* Compact Per-Station Rounding Up / Exact / Down Toggle */}
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      title={`گرد به بالا به مضرب ${formatToman(roundingStep)} تومان`}
                      onClick={() =>
                        onChangeRoundingMode(
                          station.stationNumber,
                          roundingMode === 'up' ? 'none' : 'up',
                        )
                      }
                      style={
                        roundingMode === 'up'
                          ? { backgroundColor: accent, color: accentFg }
                          : undefined
                      }
                      className={`min-w-0 inline-flex items-center justify-center gap-0.5 py-1 px-1 rounded-md text-[10px] font-medium border transition-colors cursor-pointer ${
                        roundingMode === 'up'
                          ? 'border-transparent'
                          : 'bg-slate-100/80 dark:bg-white/5 hover:bg-white dark:hover:bg-white/10 border-slate-300/70 dark:border-white/10 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <ArrowUp className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">گرد بالا</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeRoundingMode(station.stationNumber, 'none')}
                      className={`min-w-0 py-1 px-1 rounded-md text-[10px] font-medium border transition-colors cursor-pointer ${
                        roundingMode === 'none'
                          ? 'bg-slate-800 text-white dark:bg-white/20 dark:text-white border-slate-800 dark:border-white/30'
                          : 'bg-slate-100/80 dark:bg-white/5 hover:bg-white dark:hover:bg-white/10 border-slate-300/70 dark:border-white/10 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      دقیق
                    </button>
                    <button
                      type="button"
                      title={`گرد به پایین به مضرب ${formatToman(roundingStep)} تومان`}
                      onClick={() =>
                        onChangeRoundingMode(
                          station.stationNumber,
                          roundingMode === 'down' ? 'none' : 'down',
                        )
                      }
                      style={
                        roundingMode === 'down'
                          ? { backgroundColor: accent, color: accentFg }
                          : undefined
                      }
                      className={`min-w-0 inline-flex items-center justify-center gap-0.5 py-1 px-1 rounded-md text-[10px] font-medium border transition-colors cursor-pointer ${
                        roundingMode === 'down'
                          ? 'border-transparent'
                          : 'bg-slate-100/80 dark:bg-white/5 hover:bg-white dark:hover:bg-white/10 border-slate-300/70 dark:border-white/10 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <ArrowDown className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">گرد پایین</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Alarm silence & Quick extend */}
              {isAlarm ? (
                <button
                  type="button"
                  onClick={() => onSilenceAlarm(station.stationNumber)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-all active:scale-95 cursor-pointer"
                >
                  <BellOff className="w-3.5 h-3.5" />
                  <span>قطع زنگ پایان</span>
                </button>
              ) : null}

              {onChangeExtraRounds ? (
                <div className="rounded-lg bg-slate-100/80 dark:bg-black/35 border border-slate-300/75 dark:border-white/10 px-2 py-1.5 flex items-center justify-between gap-1.5 text-[11px]">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      دست وقت اضافه
                    </div>
                    <div className="font-card-digits text-[10px] text-slate-500 dark:text-slate-400">
                      هر دست: {formatToman(extraRoundPrice)} ت
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={extraRounds === 0}
                      onClick={() => onChangeExtraRounds(station.stationNumber, -1)}
                      aria-label="کم کردن دست وقت اضافه"
                      className="w-6 h-6 rounded-md bg-white/75 dark:bg-white/10 hover:bg-rose-500/20 border border-slate-300/70 dark:border-white/15 flex items-center justify-center text-slate-800 dark:text-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="font-card-digits font-black text-xs min-w-[38px] text-center text-slate-900 dark:text-white">
                      {extraRounds} دست
                    </span>
                    <button
                      type="button"
                      onClick={() => onChangeExtraRounds(station.stationNumber, 1)}
                      aria-label="افزودن یک دست وقت اضافه"
                      style={{ backgroundColor: accent, color: accentFg }}
                      className="h-6 px-2 rounded-md text-[10px] font-extrabold inline-flex items-center gap-0.5 hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>۱ دست</span>
                    </button>
                  </div>
                </div>
              ) : null}

              {station.mode === 'timed' ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onExtendTime(station.stationNumber, 15)}
                    className="min-w-0 inline-flex items-center justify-center gap-1 py-1 px-2 rounded-lg bg-slate-100/85 dark:bg-white/5 hover:bg-white dark:hover:bg-white/10 border border-slate-300/75 dark:border-white/10 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-all active:scale-95 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 shrink-0" />
                    <span className="font-card-digits">15</span> دقیقه
                  </button>
                  <button
                    type="button"
                    onClick={() => onExtendTime(station.stationNumber, 30)}
                    className="min-w-0 inline-flex items-center justify-center gap-1 py-1 px-2 rounded-lg bg-slate-100/85 dark:bg-white/5 hover:bg-white dark:hover:bg-white/10 border border-slate-300/75 dark:border-white/10 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-all active:scale-95 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 shrink-0" />
                    <span className="font-card-digits">30</span> دقیقه
                  </button>
                </div>
              ) : null}
              {/* Independent Co-Player / Second Player Section (وقت نفر دوم / هم‌بازی) */}
              <div
                className={`rounded-xl border transition-colors min-w-0 ${
                  isCoAlarm
                    ? 'bg-rose-500/20 dark:bg-rose-950/55 border-rose-500/80 animate-alarm-blink'
                    : isCoWarning
                      ? 'bg-rose-500/15 dark:bg-rose-950/45 border-rose-500/75'
                      : isCoActive
                        ? 'bg-sky-500/10 dark:bg-sky-950/30 border-sky-400/40'
                        : 'bg-white/30 dark:bg-black/30 border-white/35 dark:border-white/15'
                }`}
              >
                {!isCoActive ? (
                  <div className="p-2">
                    <button
                      type="button"
                      onClick={() => setCoExpanded((v) => !v)}
                      className="w-full flex items-center justify-between gap-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <UserPlus className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                        <span className="truncate">وقت نفر دوم / هم‌بازی</span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/50 dark:bg-white/10 text-slate-700 dark:text-slate-200 shrink-0">
                        <Plus className="w-2.5 h-2.5" />
                        <span>{coExpanded ? 'بستن' : 'افزودن'}</span>
                      </span>
                    </button>

                    {coExpanded ? (
                      <div className="mt-2 pt-2 border-t border-slate-300/60 dark:border-white/10 space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-300">
                          <span>نرخ هم‌بازی:</span>
                          <span className="font-card-digits font-extrabold">
                            {formatToman(coMetrics.hourlyRate)} ت/ساعت
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-1 p-0.5 bg-white/40 dark:bg-black/35 rounded-lg border border-white/35 dark:border-white/15">
                          <button
                            type="button"
                            onClick={() => setCoDraftMode('timed')}
                            style={
                              coDraftMode === 'timed'
                                ? { backgroundColor: accent, color: accentFg }
                                : undefined
                            }
                            className={`py-1 px-1 rounded text-[10px] font-bold cursor-pointer ${
                              coDraftMode === 'timed'
                                ? 'shadow-sm'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            زمان مشخص
                          </button>
                          <button
                            type="button"
                            onClick={() => setCoDraftMode('open')}
                            style={
                              coDraftMode === 'open'
                                ? { backgroundColor: accent, color: accentFg }
                                : undefined
                            }
                            className={`py-1 px-1 rounded text-[10px] font-bold cursor-pointer ${
                              coDraftMode === 'open'
                                ? 'shadow-sm'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            وقت آزاد
                          </button>
                        </div>

                        {coDraftMode === 'timed' ? (
                          <div className="flex items-center gap-1">
                            {[30, 60, 90].map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setCoDraftMinutes(String(m))}
                                className={`flex-1 py-1 rounded text-[10px] font-card-digits font-bold border cursor-pointer ${
                                  parsedCoDraftMinutes === m
                                    ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-900 dark:text-emerald-200'
                                    : 'bg-white/45 dark:bg-black/30 border-white/35 dark:border-white/15 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {m}m
                              </button>
                            ))}
                            <input
                              type="text"
                              inputMode="numeric"
                              dir="ltr"
                              maxLength={3}
                              aria-label="دقیقه نفر دوم"
                              value={coDraftMinutes}
                              onChange={(e) =>
                                setCoDraftMinutes(
                                  toEnglishDigits(e.target.value).replace(/[^\d]/g, ''),
                                )
                              }
                              className="w-12 py-1 px-1 rounded bg-white/65 dark:bg-black/45 border border-white/45 dark:border-white/20 text-[11px] font-card-digits font-black text-center text-slate-900 dark:text-white focus:outline-none"
                            />
                          </div>
                        ) : null}

                        <input
                          type="text"
                          maxLength={SCHEMA_LIMITS.CUSTOMER_NAME_MAX}
                          placeholder="نام هم‌بازی (اختیاری)"
                          value={coDraftName}
                          onChange={(e) => setCoDraftName(e.target.value)}
                          className="w-full bg-white/55 dark:bg-black/35 border border-white/40 dark:border-white/15 rounded-lg px-2 py-1 text-[10px] text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none"
                        />

                        <button
                          type="button"
                          onClick={handleStartCoPlayerClick}
                          style={{ backgroundColor: accent, color: accentFg }}
                          className="w-full inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-extrabold shadow-sm hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>شروع وقت نفر دوم</span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="inline-flex items-center gap-1 font-extrabold text-slate-900 dark:text-white truncate">
                        <UserPlus
                          className="w-3 h-3 shrink-0"
                          style={{
                            color: isCoAlarm || isCoWarning ? '#f43f5e' : accent,
                          }}
                        />
                        <span className="truncate">
                          نفر دوم{coPlayer.customerName ? ` (${coPlayer.customerName})` : ''}
                        </span>
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold shrink-0 ${
                          isCoAlarm || isCoWarning
                            ? 'bg-rose-600 text-white'
                            : coPlayer.isPaused
                              ? 'bg-amber-500/25 text-amber-800 dark:text-amber-200'
                              : 'bg-sky-500/20 text-sky-800 dark:text-sky-200'
                        }`}
                      >
                        {isCoAlarm
                          ? 'پایان وقت'
                          : isCoWarning
                            ? '۵ دقیقه پایانی'
                            : coPlayer.isPaused
                              ? 'متوقف'
                              : coPlayer.mode === 'open'
                                ? 'وقت آزاد'
                                : 'فعال'}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`font-card-digits text-base sm:text-lg font-black leading-none ${
                          isCoAlarm || isCoWarning
                            ? 'text-rose-600 dark:text-rose-400'
                            : coPlayer.isPaused
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-slate-950 dark:text-white'
                        }`}
                      >
                        {coPlayer.mode === 'open'
                          ? formatDurationHMS(coMetrics.elapsedSeconds)
                          : coMetrics.overtimeSeconds > 0
                            ? `+${formatDurationHMS(coMetrics.overtimeSeconds)}`
                            : formatDurationHMS(coMetrics.remainingSeconds)}
                      </span>
                      <span
                        className="font-card-digits text-xs font-black"
                        style={{ color: isDark ? '#34d399' : '#047857' }}
                      >
                        {formatToman(coMetrics.liveAmount)} ت
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleCoPlayerPause(station.stationNumber)}
                        className={`inline-flex items-center justify-center gap-1 py-1 px-1.5 rounded-md text-[10px] font-bold cursor-pointer ${
                          coPlayer.isPaused
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-amber-500 text-slate-950'
                        }`}
                      >
                        {coPlayer.isPaused ? (
                          <>
                            <Play className="w-2.5 h-2.5 fill-current" />
                            <span>ادامه</span>
                          </>
                        ) : (
                          <>
                            <Pause className="w-2.5 h-2.5" />
                            <span>توقف</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onResetCoPlayer(station.stationNumber)}
                        className="inline-flex items-center justify-center gap-1 py-1 px-1.5 rounded-md bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/45 text-[10px] font-bold text-rose-800 dark:text-rose-200 cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>ریست</span>
                      </button>
                    </div>

                    {coPlayer.mode === 'timed' ? (
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onExtendCoPlayerTime(station.stationNumber, 15)
                          }
                          className="inline-flex items-center justify-center gap-0.5 py-1 px-1.5 rounded bg-white/50 dark:bg-white/10 hover:bg-white/75 dark:hover:bg-white/15 border border-white/40 dark:border-white/15 text-[10px] font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <span className="font-card-digits">15</span>د هم‌بازی
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onExtendCoPlayerTime(station.stationNumber, 30)
                          }
                          className="inline-flex items-center justify-center gap-0.5 py-1 px-1.5 rounded bg-white/50 dark:bg-white/10 hover:bg-white/75 dark:hover:bg-white/15 border border-white/40 dark:border-white/15 text-[10px] font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <span className="font-card-digits">30</span>د هم‌بازی
                        </button>
                      </div>
                    ) : null}

                    {isCoAlarm ? (
                      <button
                        type="button"
                        onClick={() =>
                          onSilenceCoPlayerAlarm(station.stationNumber)
                        }
                        className="w-full inline-flex items-center justify-center gap-1 py-1 px-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-extrabold cursor-pointer"
                      >
                        <BellOff className="w-3 h-3" />
                        <span>قطع زنگ نفر دوم</span>
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            </div>

            {/* Compact Checkout Action Buttons: 1. Cash, 2. POS Card, 3. Card-to-Card, Debtor, Buffet */}
            <div className="space-y-1.5 pt-0.5">
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onRequestCheckout(
                      station,
                      'cash',
                      metrics.liveAmount,
                      metrics.elapsedSeconds,
                      coMetrics.liveAmount,
                      coMetrics.elapsedSeconds,
                    )
                  }
                  style={{ backgroundColor: accent, color: accentFg }}
                  className="min-w-0 inline-flex items-center justify-center gap-1 py-2 px-1.5 rounded-xl text-[11px] font-bold shadow-sm hover:brightness-110 active:scale-95 transition-all whitespace-nowrap cursor-pointer"
                >
                  <Wallet className="w-3 h-3 shrink-0" />
                  <span className="truncate">نقدی</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onRequestCheckout(
                      station,
                      'pos',
                      metrics.liveAmount,
                      metrics.elapsedSeconds,
                      coMetrics.liveAmount,
                      coMetrics.elapsedSeconds,
                    )
                  }
                  className="min-w-0 inline-flex items-center justify-center gap-1 py-2 px-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold shadow-sm active:scale-95 transition-all whitespace-nowrap cursor-pointer"
                >
                  <CreditCard className="w-3 h-3 shrink-0" />
                  <span className="truncate">پوز کارت</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onRequestCheckout(
                      station,
                      'card_to_card',
                      metrics.liveAmount,
                      metrics.elapsedSeconds,
                      coMetrics.liveAmount,
                      coMetrics.elapsedSeconds,
                    )
                  }
                  className="min-w-0 inline-flex items-center justify-center gap-1 py-2 px-1 rounded-xl bg-slate-800 hover:bg-slate-700 dark:bg-white/10 dark:hover:bg-white/15 border border-slate-700/80 dark:border-white/20 text-white text-[10px] sm:text-[11px] font-bold shadow-sm active:scale-95 transition-all whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeftRight className="w-3 h-3 shrink-0 text-emerald-400" />
                  <span className="truncate">کارت به کارت</span>
                </button>
              </div>
              <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onRequestCheckout(
                      station,
                      'debt',
                      metrics.liveAmount,
                      metrics.elapsedSeconds,
                      coMetrics.liveAmount,
                      coMetrics.elapsedSeconds,
                    )
                  }
                  className="min-w-0 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-slate-100/85 dark:bg-white/5 hover:bg-white dark:hover:bg-white/10 border border-slate-300/75 dark:border-white/10 text-[11px] font-semibold text-slate-700 dark:text-slate-300 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
                >
                  <UserPlus className="w-3 h-3 shrink-0" />
                  <span className="truncate">بدهکار (حساب دفتری)</span>
                </button>

                {onOpenBuffetForStation ? (
                  <button
                    type="button"
                    onClick={() => onOpenBuffetForStation(station.stationNumber)}
                    className="min-w-0 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[11px] font-bold text-amber-800 dark:text-amber-200 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
                  >
                    <Coffee className="w-3 h-3 shrink-0" />
                    <span className="truncate">+ بوفه</span>
                  </button>
                ) : null}
              </div>
            </div>
          </motion.div>
        )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
};
