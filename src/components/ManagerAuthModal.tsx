import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Delete,
  Eye,
  EyeOff,
  Fingerprint,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { type ShopSettings } from '../types/gamenet';
import { toEnglishDigits } from '../utils/jalali';
import {
  authenticateBiometricCredential,
  detectMobileDevice,
  getLocalPinHash,
  hasRegisteredBiometric,
  isPlatformBiometricAvailable,
  isValidPinFormat,
  registerBiometricCredential,
  verifyPinCode,
} from '../utils/securityLock';
import { getContrastTextColor, hexToRgba } from '../utils/theme';

interface ManagerAuthModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  settings: ShopSettings;
  onSuccess: () => void;
  onClose: () => void;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
] as const;

export const ManagerAuthModal: React.FC<ManagerAuthModalProps> = ({
  open,
  title = 'احراز هویت مدیر',
  subtitle,
  settings,
  onSuccess,
  onClose,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [pinVisible, setPinVisible] = useState(false);
  const [authError, setAuthError] = useState('');
  const [shakeTick, setShakeTick] = useState(0);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownUntilMs, setCooldownUntilMs] = useState(0);
  const [cooldownRemainingSec, setCooldownRemainingSec] = useState(0);

  const [isMobile] = useState(() => detectMobileDevice());
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioRegistered, setBioRegistered] = useState(() =>
    hasRegisteredBiometric(),
  );
  const [bioBusy, setBioBusy] = useState(false);

  const isDark = settings.colorMode !== 'light';
  const accent = settings.themeColor || '#10b981';
  const accentFg = getContrastTextColor(accent);
  const activeHash = (settings.statsPinHash || getLocalPinHash()).trim();
  const isUsingDefaultPin = !activeHash;

  useEffect(() => {
    let active = true;
    void isPlatformBiometricAvailable().then((supported) => {
      if (active) setBioAvailable(supported);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setPinInput('');
    setAuthError('');
    setBioRegistered(hasRegisteredBiometric());
  }, [open]);

  useEffect(() => {
    if (cooldownUntilMs <= Date.now()) {
      setCooldownRemainingSec(0);
      return;
    }
    const updateCountdown = () => {
      const rem = Math.max(0, Math.ceil((cooldownUntilMs - Date.now()) / 1000));
      setCooldownRemainingSec(rem);
    };
    updateCountdown();
    const timer = window.setInterval(updateCountdown, 500);
    return () => window.clearInterval(timer);
  }, [cooldownUntilMs]);

  const completeAuth = useCallback(() => {
    setPinInput('');
    setAuthError('');
    setFailedAttempts(0);
    setCooldownUntilMs(0);
    onSuccess();
  }, [onSuccess]);

  const handleBiometricAction = async () => {
    if (bioBusy) return;
    setBioBusy(true);
    setAuthError('');
    try {
      if (!bioRegistered) {
        const reg = await registerBiometricCredential('مدیر گیم نت mrfifa');
        if (reg.ok) {
          setBioRegistered(true);
          completeAuth();
        } else if (reg.error) {
          setAuthError(reg.error);
        }
      } else {
        const res = await authenticateBiometricCredential();
        if (res.ok) {
          completeAuth();
        } else {
          if (res.needsRegistration) {
            setBioRegistered(false);
            const reg = await registerBiometricCredential('مدیر گیم نت mrfifa');
            if (reg.ok) {
              setBioRegistered(true);
              completeAuth();
              return;
            }
            if (reg.error) {
              setAuthError(reg.error);
              return;
            }
          }
          if (res.error) setAuthError(res.error);
        }
      }
    } finally {
      setBioBusy(false);
    }
  };

  const triggerWrongPin = useCallback(
    (msg: string) => {
      const nextAttempts = failedAttempts + 1;
      setFailedAttempts(nextAttempts);
      setShakeTick((t) => t + 1);
      setPinInput('');
      if (nextAttempts >= 5) {
        setCooldownUntilMs(Date.now() + 15000);
        setAuthError(
          'تعداد تلاش‌های اشتباه زیاد بود. لطفاً ۱۵ ثانیه صبر کنید.',
        );
      } else {
        setAuthError(msg);
      }
    },
    [failedAttempts],
  );

  const attemptVerifyPin = useCallback(
    async (candidate: string, autoCheck = false) => {
      if (cooldownUntilMs > Date.now()) return;
      const clean = toEnglishDigits(candidate).trim();
      if (!isValidPinFormat(clean)) {
        if (!autoCheck) {
          triggerWrongPin('رمز باید بین ۴ تا ۶ رقم باشد.');
        }
        return;
      }

      const ok = await verifyPinCode(clean, settings.statsPinHash);
      if (ok) {
        completeAuth();
      } else if (!autoCheck) {
        triggerWrongPin('رمز عبور نادرست است. دوباره تلاش کنید.');
      }
    },
    [cooldownUntilMs, settings.statsPinHash, completeAuth, triggerWrongPin],
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (cooldownUntilMs > Date.now()) return;
      setAuthError('');
      setPinInput((prev) => {
        if (prev.length >= 6) return prev;
        const next = `${prev}${digit}`;
        if (next.length >= 4) {
          void attemptVerifyPin(next, true);
        }
        return next;
      });
    },
    [cooldownUntilMs, attemptVerifyPin],
  );

  const handleBackspace = useCallback(() => {
    setAuthError('');
    setPinInput((prev) => prev.slice(0, -1));
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        void attemptVerifyPin(pinInput, false);
        return;
      }
      const normalizedKey = toEnglishDigits(e.key);
      if (/^\d$/.test(normalizedKey)) {
        e.preventDefault();
        appendDigit(normalizedKey);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, pinInput, appendDigit, handleBackspace, attemptVerifyPin, onClose]);

  const resolvedSubtitle =
    subtitle ||
    (isMobile
      ? 'احراز هویت با اثر انگشت گوشی یا رمز عبور مدیر'
      : 'رمز عبور ۴ تا ۶ رقمی مدیر را وارد کنید');

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="manager-auth-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            key="manager-auth-dialog"
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: isDark
                ? 'rgba(13, 19, 31, 0.92)'
                : 'rgba(255, 255, 255, 0.94)',
            }}
            className="w-full max-w-md rounded-2xl border border-white/35 dark:border-white/20 shadow-2xl backdrop-blur-xl p-5 space-y-4 text-right"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/30 dark:border-white/15"
                  style={{
                    backgroundColor: hexToRgba(accent, 0.18),
                    color: accent,
                  }}
                >
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                    {title}
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                    {resolvedSubtitle}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="بستن پنجره قفل"
                onClick={onClose}
                className="p-2 rounded-xl bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isMobile || bioAvailable ? (
              <div className="rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-300/70 dark:border-white/15 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-800 dark:text-slate-100">
                    احراز هویت بیومتریک گوشی (WebAuthn)
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {bioRegistered ? 'اثر انگشت ثبت شده' : 'نیاز به ثبت اولیه'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={bioBusy}
                  onClick={handleBiometricAction}
                  style={{ backgroundColor: accent, color: accentFg }}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-extrabold shadow-md hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
                >
                  <Fingerprint className="w-5 h-5 shrink-0" />
                  <span>
                    {bioBusy
                      ? 'در حال بررسی حسگر...'
                      : bioRegistered
                        ? 'باز کردن با اثر انگشت / چهره'
                        : 'فعال‌سازی و ورود با اثر انگشت'}
                  </span>
                </button>
              </div>
            ) : null}

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  ورود با رمز عددی مدیر (PIN)
                </span>
                {isUsingDefaultPin ? (
                  <span className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                    رمز پیش‌فرض:{' '}
                    <span className="font-digits font-black">1234</span>
                  </span>
                ) : null}
              </div>

              <motion.div
                key={shakeTick}
                animate={
                  shakeTick > 0 ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }
                }
                transition={{ duration: 0.35 }}
                className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/45 border border-slate-300 dark:border-white/15"
              >
                <div dir="ltr" className="flex items-center gap-2 mx-auto">
                  {[0, 1, 2, 3, 4, 5].map((slot) => {
                    const char = pinInput[slot];
                    const active = slot === pinInput.length;
                    return (
                      <div
                        key={slot}
                        style={active ? { borderColor: accent } : undefined}
                        className={`w-9 h-10 rounded-lg border flex items-center justify-center font-digits tabular-nums text-lg font-black transition-colors ${
                          char
                            ? 'bg-white dark:bg-white/10 border-slate-400 dark:border-white/30 text-slate-900 dark:text-white'
                            : 'bg-white/40 dark:bg-black/30 border-slate-300/70 dark:border-white/10 text-slate-400'
                        }`}
                      >
                        {char ? (pinVisible ? char : '•') : ''}
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  aria-label={pinVisible ? 'مخفی کردن رمز' : 'نمایش رمز'}
                  onClick={() => setPinVisible((v) => !v)}
                  className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer shrink-0"
                >
                  {pinVisible ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </motion.div>

              {authError ? (
                <div className="text-xs font-semibold text-rose-600 dark:text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                  {authError}
                  {cooldownRemainingSec > 0 ? (
                    <span className="font-digits mr-1">
                      ({cooldownRemainingSec} ثانیه)
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div dir="ltr" className="grid grid-cols-3 gap-2">
                {KEYPAD_ROWS.flat().map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    disabled={cooldownRemainingSec > 0}
                    onClick={() => appendDigit(digit)}
                    className="min-h-[46px] rounded-xl bg-slate-100/90 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 border border-slate-300/80 dark:border-white/15 font-digits tabular-nums text-lg font-extrabold text-slate-900 dark:text-white transition-all active:scale-95 cursor-pointer disabled:opacity-45"
                  >
                    {digit}
                  </button>
                ))}

                <button
                  type="button"
                  disabled={cooldownRemainingSec > 0 || pinInput.length === 0}
                  onClick={handleBackspace}
                  aria-label="پاک کردن رقم آخر"
                  className="min-h-[46px] rounded-xl bg-slate-200/80 dark:bg-white/5 hover:bg-slate-300 dark:hover:bg-white/15 border border-slate-300/80 dark:border-white/15 flex items-center justify-center text-slate-700 dark:text-slate-200 transition-all active:scale-95 cursor-pointer disabled:opacity-40"
                >
                  <Delete className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  disabled={cooldownRemainingSec > 0}
                  onClick={() => appendDigit('0')}
                  className="min-h-[46px] rounded-xl bg-slate-100/90 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 border border-slate-300/80 dark:border-white/15 font-digits tabular-nums text-lg font-extrabold text-slate-900 dark:text-white transition-all active:scale-95 cursor-pointer disabled:opacity-45"
                >
                  0
                </button>

                <button
                  type="button"
                  disabled={cooldownRemainingSec > 0 || pinInput.length < 4}
                  onClick={() => void attemptVerifyPin(pinInput, false)}
                  style={
                    pinInput.length >= 4 && cooldownRemainingSec === 0
                      ? { backgroundColor: accent, color: accentFg }
                      : undefined
                  }
                  className={`min-h-[46px] rounded-xl text-xs font-extrabold flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer ${
                    pinInput.length >= 4 && cooldownRemainingSec === 0
                      ? 'shadow-md hover:brightness-110'
                      : 'bg-slate-200/80 dark:bg-white/5 border border-slate-300/80 dark:border-white/15 text-slate-500 dark:text-slate-400 disabled:opacity-50'
                  }`}
                >
                  <Unlock className="w-4 h-4" />
                  <span>تایید</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
};
