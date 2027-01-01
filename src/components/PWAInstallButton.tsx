import React, { useState } from 'react';
import { Download, Monitor, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface Props {
  variant?: 'header' | 'card' | 'sidebar';
}

export const PWAInstallButton: React.FC<Props> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <p className="text-sm text-emerald-700 dark:text-emerald-400 font-medium">
          این برنامه روی دستگاه شما نصب شده است.
        </p>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  const label = isInstallable
    ? 'نصب اپلیکیشن'
    : isIOS
      ? 'نصب روی آیفون'
      : 'راهنمای نصب';

  const buttonClass =
    variant === 'card'
      ? 'inline-flex items-center justify-center gap-2 rounded-xl glass-btn-primary px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 min-h-[44px]'
      : variant === 'sidebar'
        ? 'w-full inline-flex items-center justify-center gap-2 rounded-xl glass-btn !border-emerald-600/30 dark:!border-emerald-400/25 !text-emerald-900 dark:!text-emerald-200 px-3 py-2 text-sm font-medium whitespace-nowrap min-h-[42px]'
        : 'inline-flex items-center justify-center gap-1.5 rounded-xl glass-btn px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 min-h-[38px]';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClass}>
        <Download className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/35 dark:bg-slate-950/55 backdrop-blur-md p-0 sm:p-4 animate-glass-fade"
          onClick={() => setShowGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl glass-sheet p-6 pb-safe animate-glass-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between gap-4">
              <h3
                id="pwa-guide-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                نصب دفتر حساب روی گوشی و سیستم
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl glass-btn"
                aria-label="بستن"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {isIOS ? (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                    <Share className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span>مراحل نصب در آیفون / آیپد (Safari)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 pr-1">
                    <li>در نوار پایین مرورگر سافاری دکمه اشتراک‌گذاری (Share) را بزنید.</li>
                    <li>
                      به پایین بروید و گزینه{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        Add to Home Screen
                      </strong>{' '}
                      را انتخاب کنید.
                    </li>
                    <li>روی Add بزنید تا آیکون دفتر حساب روی صفحه اصلی گوشی قرار گیرد.</li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="space-y-1.5 pb-4 border-b border-slate-900/10 dark:border-white/10">
                    <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                      <Smartphone className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      <span>اندروید (Chrome)</span>
                    </div>
                    <p>
                      منوی سه‌نقطه مرورگر را باز کنید و گزینه{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        Install app
                      </strong>{' '}
                      یا <strong className="text-slate-900 dark:text-slate-100">نصب برنامه</strong> را بزنید.
                    </p>
                  </div>
                  <div className="space-y-1.5 pb-4 border-b border-slate-900/10 dark:border-white/10">
                    <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                      <Share className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      <span>آیفون (Safari)</span>
                    </div>
                    <p>
                      دکمه Share را بزنید و سپس{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        Add to Home Screen
                      </strong>{' '}
                      را انتخاب کنید.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                      <Monitor className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      <span>کامپیوتر / لپ‌تاپ (Chrome یا Edge)</span>
                    </div>
                    <p>
                      از انتهای نوار آدرس مرورگر، آیکون نصب (صفحه به همراه فلش) را کلیک کنید تا به‌صورت نرم‌افزار مستقل نصب شود.
                    </p>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full rounded-xl glass-btn-primary py-2.5 text-sm font-medium min-h-[44px]"
            >
              متوجه شدم
            </button>
          </div>
        </div>
      )}
    </>
  );
};
