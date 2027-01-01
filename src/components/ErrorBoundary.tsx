import React from 'react';
import { RotateCcw } from 'lucide-react';
import { AmbientBackground } from './AmbientBackground';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = 'خطایی در اجرای برنامه رخ داد.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed.error && parsed.error.includes('Quota exceeded')) {
        readable = 'سقف مصرف روزانه پایگاه داده ابری تکمیل شده است. لطفاً فردا دوباره تلاش کنید.';
      } else if (parsed.error && parsed.error.includes('permission')) {
        readable = 'دسترسی به این اطلاعات مجاز نبود. لطفاً دوباره وارد حساب خود شوید.';
      }
    } catch {
      if (error.message && error.message.length < 180) {
        readable = error.message;
      }
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error): void {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen app-atmosphere flex items-center justify-center px-4">
          <AmbientBackground />
          <div className="w-full max-w-md rounded-3xl glass-sheet p-7 text-center animate-glass-pop">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              مشکل در بارگذاری دفتر حساب
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl glass-btn-primary px-5 py-2.5 text-sm font-medium whitespace-nowrap min-h-[44px]"
            >
              <RotateCcw className="w-4 h-4" />
              تلاش مجدد
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
