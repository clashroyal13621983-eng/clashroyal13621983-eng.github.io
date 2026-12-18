import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  LogIn,
  MessageCircle,
  MonitorSmartphone,
  RefreshCw,
  Unlink,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { SCHEMA_LIMITS } from '../types/gamenet';
import { buildWhatsAppShareUrl, copyTextSafely } from '../utils/messaging';
import { getContrastTextColor, hexToRgba } from '../utils/theme';

interface SyncModalProps {
  open: boolean;
  onClose: () => void;
  userEmail: string | null;
  userUid: string | null;
  linkedShopId: string;
  coOwnerEmail: string;
  themeColor: string;
  authBusy: boolean;
  isOnline?: boolean;
  liteMode?: boolean;
  onToggleLiteMode?: () => void;
  onSignIn: () => Promise<void>;
  onSaveCoOwnerEmail: (email: string) => Promise<void>;
  onLinkShopId: (shopId: string) => void;
}

export const SyncModal: React.FC<SyncModalProps> = ({
  open,
  onClose,
  userEmail,
  userUid,
  linkedShopId,
  coOwnerEmail,
  themeColor,
  authBusy,
  isOnline = true,
  liteMode = false,
  onToggleLiteMode,
  onSignIn,
  onSaveCoOwnerEmail,
  onLinkShopId,
}) => {
  const [secondEmail, setSecondEmail] = useState(coOwnerEmail);
  const [joinCodeInput, setJoinCodeInput] = useState(linkedShopId);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [savedEmailMsg, setSavedEmailMsg] = useState(false);

  useEffect(() => {
    setSecondEmail(coOwnerEmail);
    setJoinCodeInput(linkedShopId);
  }, [coOwnerEmail, linkedShopId, open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const accentFg = getContrastTextColor(themeColor);
  const effectiveShopId = linkedShopId || userUid || '';
  const isLinkedToOther = Boolean(linkedShopId && userUid && linkedShopId !== userUid);
  const directLink =
    typeof window !== 'undefined' && effectiveShopId
      ? `${window.location.origin}${window.location.pathname}?shop=${encodeURIComponent(effectiveShopId)}`
      : '';
  const whatsappUrl = directLink
    ? buildWhatsAppShareUrl(
        '',
        `لینک اتصال مستقیم گیم‌نت MRFIFA GAME (گوشی و سیستم همزمان):\n${directLink}`,
      )
    : '';

  const handleCopy = async (text: string, type: 'code' | 'link') => {
    if (!text) return;
    const ok = await copyTextSafely(text);
    if (ok) {
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 2000);
    }
  };

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveCoOwnerEmail(
      secondEmail.trim().toLowerCase().slice(0, SCHEMA_LIMITS.CO_OWNER_EMAIL_MAX),
    );
    setSavedEmailMsg(true);
    window.setTimeout(() => setSavedEmailMsg(false), 2200);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput.trim();
    if (!cleaned) return;
    onLinkShopId(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ارتباط همزمان کامپیوتر و گوشی"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white/95 dark:bg-[#101826]/95 backdrop-blur-xl border border-slate-200 dark:border-white/15 rounded-2xl overflow-hidden shadow-2xl max-h-[90dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200/80 dark:border-white/10 gap-2">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-sm sm:text-base min-w-0">
            <MonitorSmartphone className="w-5 h-5 shrink-0" style={{ color: themeColor }} />
            <span className="truncate">همگام‌سازی همزمان کامپیوتر و گوشی</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto text-xs">
          {!isOnline ? (
            <div className="flex items-start gap-2.5 bg-amber-500/15 dark:bg-amber-950/40 border border-amber-500/45 rounded-xl p-3 text-amber-900 dark:text-amber-200 leading-relaxed">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>
                اتصال اینترنت برقرار نیست. همه تغییرات شما در حافظه همین دستگاه ذخیره می‌شوند و به محض وصل شدن اینترنت، خودکار بین گوشی و کامپیوتر همگام خواهند شد.
              </span>
            </div>
          ) : null}

          {/* Current Connection State */}
          {!userUid ? (
            <div className="bg-amber-500/15 dark:bg-amber-950/35 border border-amber-500/40 rounded-xl p-4 space-y-3">
              <div className="text-sm font-bold text-amber-800 dark:text-amber-200">
                حساب ابری هنوز متصل نشده است
              </div>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                در حال حاضر اطلاعات فقط روی همین دستگاه ذخیره می‌شود. برای اینکه هر تغییری روی کامپیوتر یا گوشی بلافاصله روی دستگاه دیگر هم اعمال شود، با حساب گوگل وارد شوید (داده‌های فعلی شما خودکار منتقل می‌شوند).
              </p>
              <button
                type="button"
                disabled={authBusy}
                onClick={onSignIn}
                style={{ backgroundColor: themeColor, color: accentFg }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer hover:brightness-110 active:scale-95 transition-all"
              >
                <LogIn className="w-4 h-4" />
                <span>ورود با گوگل و فعال‌سازی همگام‌سازی زنده</span>
              </button>
            </div>
          ) : (
            <div className="bg-emerald-500/15 dark:bg-emerald-950/30 border border-emerald-500/40 rounded-xl p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                  <RefreshCw className="w-4 h-4" />
                  <span>
                    {isOnline ? 'همگام‌سازی لحظه‌ای دوطرفه فعال است' : 'متصل (در انتظار اینترنت)'}
                  </span>
                </span>
                <span className="font-digits text-[11px] text-slate-600 dark:text-slate-300">
                  {userEmail}
                </span>
              </div>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                تمام تغییرات شامل ۴ دستگاه و وقت هم‌بازی، قیمت‌ها و سفارش‌های بوفه و کافه، تسویه‌ها و گزارش‌ها، حساب اعتباری و بدهکاران، صف انتظار، صندوق و هزینه‌ها، تورنمنت و تنظیمات ظاهری به‌صورت آنی بین گوشی و کامپیوتر همگام می‌شوند.
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                فقط تصویر پس‌زمینه سفارشی آپلودی و تنظیم «حالت سبک» به‌صورت مجزا روی هر دستگاه نگهداری می‌شوند.
              </p>
            </div>
          )}

          {/* Method 1: Same Google Account */}
          <div className="bg-slate-100/85 dark:bg-black/35 border border-slate-300/75 dark:border-white/10 rounded-xl p-4 space-y-2.5">
            <div className="font-bold text-slate-900 dark:text-white text-sm">
              روش اول (ساده‌ترین حالت)
            </div>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
              همین لینک را روی گوشی یا سیستم دوم باز کنید و با{' '}
              <span className="font-semibold text-slate-900 dark:text-white">همین ایمیل گوگل</span> وارد شوید؛ دو دستگاه خودکار به هم وصل می‌شوند.
            </p>
            {directLink ? (
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(directLink, 'link')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-300 dark:border-white/15 text-slate-800 dark:text-slate-100 cursor-pointer font-medium"
                >
                  {copiedType === 'link' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedType === 'link' ? 'لینک کپی شد!' : 'کپی لینک مستقیم گوشی'}
                  </span>
                </button>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>ارسال در واتساپ</span>
                </a>
              </div>
            ) : null}
          </div>

          {/* Method 2: Different Google Accounts */}
          {userUid ? (
            <div className="bg-slate-100/85 dark:bg-black/35 border border-slate-300/75 dark:border-white/10 rounded-xl p-4 space-y-4">
              <div className="font-bold text-slate-900 dark:text-white text-sm">
                روش دوم (اگر جیمیل گوشی و کامپیوتر متفاوت است)
              </div>

              {!isLinkedToOther ? (
                <>
                  <div className="space-y-2">
                    <div className="text-slate-600 dark:text-slate-400">
                      ۱. کد اتصال مغازه شما (این کد را در گوشی وارد کنید):
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <code className="flex-1 min-w-0 bg-white dark:bg-black/50 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 font-digits text-xs text-slate-800 dark:text-slate-200 truncate">
                        {userUid}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(userUid, 'code')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-300 dark:border-white/15 text-slate-800 dark:text-slate-200 cursor-pointer shrink-0"
                      >
                        {copiedType === 'code' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedType === 'code' ? 'کپی شد' : 'کپی کد'}</span>
                      </button>
                    </div>
                  </div>

                  <form
                    onSubmit={handleSaveEmail}
                    className="space-y-2 pt-2 border-t border-slate-300/70 dark:border-white/10"
                  >
                    <label className="block">
                      <span className="block text-slate-700 dark:text-slate-300 mb-1.5">
                        ۲. ایمیل جیمیل مجاز دستگاه دوم (گوشی):
                      </span>
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <input
                          type="email"
                          dir="ltr"
                          maxLength={SCHEMA_LIMITS.CO_OWNER_EMAIL_MAX}
                          value={secondEmail}
                          onChange={(e) => setSecondEmail(e.target.value)}
                          placeholder="phone.account@gmail.com"
                          className="flex-1 min-w-0 w-full bg-white dark:bg-black/50 border border-slate-300 dark:border-white/15 rounded-xl px-3 py-2 font-digits text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 dark:focus:border-white/40"
                        />
                        <button
                          type="submit"
                          style={{ backgroundColor: themeColor, color: accentFg }}
                          className="w-full sm:w-auto px-3.5 py-2 rounded-xl font-bold cursor-pointer hover:brightness-110 shrink-0"
                        >
                          ثبت دسترسی
                        </button>
                      </div>
                    </label>
                    {savedEmailMsg ? (
                      <div className="text-emerald-600 dark:text-emerald-400 font-medium">
                        دسترسی ایمیل دوم ذخیره شد.
                      </div>
                    ) : null}
                  </form>
                </>
              ) : null}

              {/* Join another PC/Shop workspace from Phone */}
              <form
                onSubmit={handleJoinSubmit}
                className="space-y-2 pt-2 border-t border-slate-300/70 dark:border-white/10"
              >
                <label className="block">
                  <span className="block text-slate-700 dark:text-slate-300 mb-1.5">
                    اتصال به کد مغازه دیگر (در گوشی وارد کنید):
                  </span>
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value)}
                      placeholder="کد اتصال دریافتی از کامپیوتر..."
                      className="flex-1 min-w-0 w-full bg-white dark:bg-black/50 border border-slate-300 dark:border-white/15 rounded-xl px-3 py-2 font-digits text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 dark:focus:border-white/40"
                    />
                    <button
                      type="submit"
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer shrink-0"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>اتصال</span>
                    </button>
                  </div>
                </label>

                {isLinkedToOther ? (
                  <button
                    type="button"
                    onClick={() => {
                      setJoinCodeInput('');
                      onLinkShopId('');
                    }}
                    className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300 hover:text-amber-600 dark:hover:text-amber-200 cursor-pointer pt-1"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>قطع اتصال و بازگشت به مغازه خودم</span>
                  </button>
                ) : null}
              </form>
            </div>
          ) : null}

          {onToggleLiteMode ? (
            <div className="flex items-center justify-between gap-3 bg-slate-100/85 dark:bg-black/35 border border-slate-300/75 dark:border-white/10 rounded-xl p-3.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <Zap
                  className="w-4 h-4 shrink-0 mt-0.5"
                  style={{ color: liteMode ? themeColor : undefined }}
                />
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white">
                    حالت سبک (فقط روی همین دستگاه)
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    افکت‌های شیشه‌ای و تصویر پس‌زمینه را غیرفعال می‌کند تا در گوشی‌ها و سیستم‌های ضعیف بسیار روان اجرا شود.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleLiteMode}
                style={
                  liteMode
                    ? {
                        backgroundColor: hexToRgba(themeColor, 0.2),
                        borderColor: hexToRgba(themeColor, 0.6),
                        color: themeColor,
                      }
                    : undefined
                }
                className={`px-3 py-1.5 rounded-lg border text-xs font-bold shrink-0 cursor-pointer ${
                  liteMode
                    ? ''
                    : 'bg-white dark:bg-white/5 border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-300'
                }`}
              >
                {liteMode ? 'فعال' : 'خاموش'}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
