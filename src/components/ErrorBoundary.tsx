import React from 'react';
import { AlertTriangle, ChevronDown, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

function getFriendlyErrorSummary(rawMessage: string): string {
  const trimmed = rawMessage.trim();
  if (!trimmed) {
    return 'خطای غیرمنتظره‌ای در نمایش یا پردازش اطلاعات رخ داد.';
  }
  let inner = trimmed;
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: unknown; operationType?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        inner = parsed.error;
      }
    } catch {
      // Keep raw message if JSON parsing fails
    }
  }
  const lower = inner.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return 'دسترسی به این بخش از پایگاه داده ابری مجاز نیست. از ورود با حساب صحیح اطمینان حاصل کنید.';
  }
  if (lower.includes('network') || lower.includes('offline') || lower.includes('failed to fetch')) {
    return 'ارتباط با اینترنت یا سرور با اختلال مواجه شد. لطفاً اتصال خود را بررسی کنید.';
  }
  if (lower.includes('chunk') || lower.includes('dynamically imported module')) {
    return 'بارگذاری بخشی از برنامه کامل نشد. یک‌بار بارگذاری مجدد صفحه مشکل را برطرف می‌کند.';
  }
  return 'ارتباط با پایگاه داده یا پردازش اطلاعات با خطا مواجه شد. می‌توانید دوباره تلاش کنید یا صفحه را بازنشانی نمایید.';
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'خطای غیرمنتظره‌ای رخ داد.',
    };
  }

  render() {
    if (this.state.hasError) {
      const summary = getFriendlyErrorSummary(this.state.message);
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#080d14] text-slate-100 flex items-center justify-center p-6"
        >
          <div className="max-w-lg w-full bg-[#101826] border border-red-500/30 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-red-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-bold">خطا در اجرای برنامه</h2>
            </div>

            <p className="text-sm text-slate-200 leading-relaxed">{summary}</p>

            <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 text-xs text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>نگران نباشید؛ داده‌ها و تایمرهای ذخیره‌شده در حافظه دستگاه شما امن هستند.</span>
            </div>

            {this.state.message ? (
              <details className="group bg-black/40 border border-white/10 rounded-xl overflow-hidden">
                <summary className="flex items-center justify-between px-3 py-2 text-xs text-slate-400 cursor-pointer select-none hover:text-slate-200">
                  <span>مشاهده جزئیات فنی خطا</span>
                  <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" />
                </summary>
                <div
                  dir="ltr"
                  className="px-3 pb-3 pt-1 text-[11px] font-mono text-slate-400 overflow-x-auto break-words border-t border-white/5 max-h-40 overflow-y-auto"
                >
                  {this.state.message}
                </div>
              </details>
            ) : null}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>بارگذاری مجدد</span>
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 text-sm font-medium transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>تلاش مجدد</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
