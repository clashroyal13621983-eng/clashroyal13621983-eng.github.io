import React, { useEffect, useState } from 'react';
import { Delete, Fingerprint, Loader2, Lock } from 'lucide-react';
import { AmbientBackground } from './AmbientBackground';

interface Props {
  biometricEnabled: boolean;
  biometricSupported: boolean;
  onVerifyPin: (pin: string) => Promise<boolean>;
  onVerifyBiometric: () => Promise<{ ok: boolean; error?: string }>;
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export const PinLockScreen: React.FC<Props> = ({
  biometricEnabled,
  biometricSupported,
  onVerifyPin,
  onVerifyBiometric,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [bioChecking, setBioChecking] = useState(false);

  const canUseBiometric = biometricEnabled && biometricSupported;

  const handleDigit = (d: string) => {
    if (pin.length >= 6 || checking || bioChecking) return;
    setError(null);
    setPin((prev) => prev + d);
  };

  const handleBackspace = () => {
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const handleSubmit = async () => {
    if (pin.length < 4 || checking || bioChecking) return;
    setChecking(true);
    setError(null);
    const ok = await onVerifyPin(pin);
    setChecking(false);
    if (!ok) {
      setError('رمز وارد شده اشتباه است.');
      setPin('');
    }
  };

  const handleFingerprint = async () => {
    if (!canUseBiometric || bioChecking || checking) return;
    setError(null);
    setBioChecking(true);
    const result = await onVerifyBiometric();
    setBioChecking(false);
    if (!result.ok && result.error) {
      setError(result.error);
    }
  };

  // Support physical keyboard input on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        setError(null);
        setPin((prev) => (prev.length < 6 ? prev + e.key : prev));
      } else if (e.key === 'Backspace') {
        setError(null);
        setPin((prev) => prev.slice(0, -1));
      } else if (e.key === 'Enter' && pin.length >= 4 && !checking && !bioChecking) {
        void handleSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="min-h-screen app-atmosphere flex items-center justify-center p-4">
      <AmbientBackground />
      <div className="w-full max-w-xs rounded-3xl glass-sheet p-6 sm:p-7 text-center space-y-5 animate-glass-pop">
        <div className="w-14 h-14 mx-auto rounded-2xl glass-nav-item-active flex items-center justify-center border border-white/60 shadow-lg">
          <Lock className="w-6 h-6" />
        </div>
        <div>
          <h1 className="brand-wordmark text-xl font-black text-slate-900 dark:text-white flex items-baseline justify-center gap-1.5">
            <span>بدهکاران</span>
            <span dir="ltr" className="brand-wordmark-latin text-xl font-extrabold tracking-wide">
              mrfifa
            </span>
          </h1>
          <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            {canUseBiometric
              ? 'با رمز شخصی یا اثر انگشت دستگاه وارد شوید'
              : 'برای ورود، رمز شخصی خود را وارد کنید'}
          </p>
        </div>

        {/* Optional Fingerprint Unlock Trigger */}
        {canUseBiometric && (
          <button
            type="button"
            disabled={bioChecking || checking}
            onClick={() => void handleFingerprint()}
            className="w-full min-h-[48px] rounded-2xl glass-btn !border-emerald-500/45 dark:!border-emerald-400/35 !bg-emerald-500/14 hover:!bg-emerald-500/22 inline-flex items-center justify-center gap-2 text-sm font-bold text-emerald-900 dark:text-emerald-200 disabled:opacity-60"
          >
            {bioChecking ? (
              <Loader2 className="w-5 h-5 animate-spin shrink-0" />
            ) : (
              <Fingerprint className="w-5 h-5 shrink-0" />
            )}
            <span>{bioChecking ? 'در انتظار تأیید اثر انگشت...' : 'باز کردن با اثر انگشت'}</span>
          </button>
        )}

        {/* Masked PIN indicator dots */}
        <div className="flex items-center justify-center gap-3 min-h-[24px]" dir="ltr">
          {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
            <span
              key={i}
              className={`w-3.5 h-3.5 rounded-full transition-all duration-150 ${
                i < pin.length
                  ? 'bg-emerald-600 dark:bg-emerald-400 scale-110 shadow-[0_0_10px_rgba(16,185,129,0.6)]'
                  : 'bg-slate-900/15 dark:bg-white/20 border border-white/50 dark:border-white/25'
              }`}
            />
          ))}
        </div>

        {error && (
          <p className="rounded-xl border border-rose-300/60 dark:border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-800 dark:text-rose-200 leading-relaxed">
            {error}
          </p>
        )}

        {/* Frosted glass keypad */}
        <div className="grid grid-cols-3 gap-2.5" dir="ltr">
          {DIGITS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDigit(d)}
              className="h-14 rounded-2xl glass-btn text-lg font-bold tabular-nums"
            >
              {new Intl.NumberFormat('fa-IR').format(Number(d))}
            </button>
          ))}
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="پاک کردن"
            className="h-14 rounded-2xl glass-btn flex items-center justify-center"
          >
            <Delete className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-14 rounded-2xl glass-btn text-lg font-bold tabular-nums"
          >
            ۰
          </button>
          <button
            type="button"
            disabled={pin.length < 4 || checking || bioChecking}
            onClick={() => void handleSubmit()}
            className="h-14 rounded-2xl glass-btn-primary text-xs font-bold disabled:opacity-45"
          >
            {checking ? '...' : 'ورود'}
          </button>
        </div>
      </div>
    </div>
  );
};
