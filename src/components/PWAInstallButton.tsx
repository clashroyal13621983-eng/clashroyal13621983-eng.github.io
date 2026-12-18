import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
  Zap,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { copyTextSafely } from '../utils/messaging';
import { getContrastTextColor, hexToRgba } from '../utils/theme';

interface PWAInstallButtonProps {
  accent?: string;
  liteMode?: boolean;
  onToggleLiteMode?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  accent = '#10b981',
  liteMode = false,
  onToggleLiteMode,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showModal, setShowModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!showModal) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowModal(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [showModal]);

  if (isInstalled) {
    return null;
  }

  const accentFg = getContrastTextColor(accent);
  const isInIframe =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();
  const currentUrl =
    typeof window !== 'undefined' ? window.location.href : '';

  const handlePrimaryClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowModal(true);
      }
      return;
    }
    setShowModal(true);
  };

  const handleCopyUrl = async () => {
    if (!currentUrl) return;
    const ok = await copyTextSafely(currentUrl);
    if (ok) {
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handlePrimaryClick}
        style={{
          borderColor: hexToRgba(accent, 0.45),
          backgroundColor: hexToRgba(accent, 0.14),
        }}
        className="inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl border text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-100 hover:brightness-110 transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
        title="نصب اپلیکیشن کم‌حجم روی گوشی و کامپیوتر"
      >
        <Download className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
        <span className="sm:hidden">نصب اپ</span>
        <span className="hidden sm:inline">نصب اپلیکیشن</span>
      </button>

      {showModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="نصب اپلیکیشن روی گوشی و کامپیوتر"
          onClick={() => setShowModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0f1724] p-4 sm:p-5 shadow-2xl text-right max-h-[90dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/pwa-192x192.png"
                  alt="لوگوی mrfifa"
                  className="w-11 h-11 rounded-xl border border-slate-300 dark:border-white/20 object-cover shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                    نصب نسخه کم‌حجم mrfifa
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    قابل نصب روی اندروید، آیفون، ویندوز و مک (با حالت آفلاین)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 transition cursor-pointer shrink-0"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-3.5 space-y-3 overflow-y-auto text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              {isInstallable ? (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await install();
                    if (ok) setShowModal(false);
                  }}
                  style={{ backgroundColor: accent, color: accentFg }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 px-4 text-xs sm:text-sm font-extrabold shadow-sm hover:brightness-110 active:scale-95 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>نصب مستقیم همین الان</span>
                </button>
              ) : null}

              {isInIframe && currentUrl ? (
                <div className="rounded-xl bg-amber-500/15 dark:bg-amber-950/35 border border-amber-500/40 p-3 space-y-2">
                  <p className="text-[11px] text-amber-900 dark:text-amber-200">
                    برای فعال شدن دکمه نصب در مرورگر، ابتدا این لینک را مستقیم در مرورگر Chrome (اندروید/ویندوز) یا Safari (آیفون) باز کنید:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyUrl}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-white/10 border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white font-semibold cursor-pointer"
                    >
                      {copiedUrl ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedUrl ? 'لینک کپی شد' : 'کپی لینک برنامه'}</span>
                    </button>
                    <a
                      href={currentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-semibold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>باز کردن مستقیم</span>
                    </a>
                  </div>
                </div>
              ) : null}

              <div
                className={`rounded-xl border p-3 space-y-1.5 ${
                  !isIOS
                    ? 'bg-slate-100/90 dark:bg-white/5 border-emerald-500/35'
                    : 'bg-slate-100/60 dark:bg-white/5 border-slate-200 dark:border-white/10'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <Smartphone className="w-4 h-4 shrink-0" style={{ color: accent }} />
                  <span>گوشی اندروید (Chrome)</span>
                </div>
                <p className="text-[11px] flex items-start gap-1.5">
                  <MoreVertical className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-70" />
                  <span>
                    منوی سه‌نقطه بالای کروم را بزنید و گزینه{' '}
                    <strong className="text-slate-900 dark:text-white">Install app</strong> یا{' '}
                    <strong className="text-slate-900 dark:text-white">Add to Home screen</strong> را انتخاب کنید.
                  </span>
                </p>
              </div>

              <div
                className={`rounded-xl border p-3 space-y-1.5 ${
                  isIOS
                    ? 'bg-slate-100/90 dark:bg-white/5 border-emerald-500/35'
                    : 'bg-slate-100/60 dark:bg-white/5 border-slate-200 dark:border-white/10'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <Smartphone className="w-4 h-4 shrink-0" style={{ color: accent }} />
                  <span>آیفون و آیپد (Safari)</span>
                </div>
                <p className="text-[11px] flex items-start gap-1.5">
                  <Share className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-70" />
                  <span>
                    دکمه <strong className="text-slate-900 dark:text-white">Share</strong> را بزنید و سپس{' '}
                    <PlusSquare className="w-3 h-3 inline mx-0.5" />
                    <strong className="text-slate-900 dark:text-white">Add to Home Screen</strong> را انتخاب کنید.
                  </span>
                </p>
              </div>

              <div className="rounded-xl bg-slate-100/75 dark:bg-white/5 border border-slate-200 dark:border-white/10 p-3 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                  <Monitor className="w-4 h-4 shrink-0" style={{ color: accent }} />
                  <span>کامپیوتر ویندوز / مک (Chrome یا Edge)</span>
                </div>
                <p className="text-[11px]">
                  روی آیکون نصب (مانیتور/فلش) در سمت راست نوار آدرس مرورگر کلیک کنید و{' '}
                  <strong className="text-slate-900 dark:text-white">Install</strong> را بزنید تا مثل یک برنامه مستقل با آیکون روی دسکتاپ باز شود.
                </p>
              </div>

              {onToggleLiteMode ? (
                <div className="flex items-center justify-between gap-2.5 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200 dark:border-white/10 p-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Zap
                      className="w-4 h-4 shrink-0"
                      style={{ color: liteMode ? accent : undefined }}
                    />
                    <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                      حالت سبک (مناسب گوشی و سیستم ضعیف)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleLiteMode}
                    style={
                      liteMode
                        ? {
                            backgroundColor: hexToRgba(accent, 0.2),
                            borderColor: hexToRgba(accent, 0.6),
                            color: accent,
                          }
                        : undefined
                    }
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold shrink-0 cursor-pointer ${
                      liteMode
                        ? ''
                        : 'bg-white dark:bg-white/5 border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {liteMode ? 'فعال' : 'خاموش'}
                  </button>
                </div>
              ) : null}

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                نکته: پس از نصب، برنامه بسیار کم‌حجم ذخیره می‌شود و اگر اینترنت قطع شود همچنان باز می‌ماند؛ به محض وصل شدن اینترنت اطلاعات بین گوشی و سیستم همگام می‌شوند.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowModal(false)}
              style={{ backgroundColor: accent, color: accentFg }}
              className="mt-4 w-full rounded-xl py-2.5 text-xs sm:text-sm font-bold shadow-sm hover:brightness-110 transition active:scale-95 cursor-pointer"
            >
              بستن
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
};
