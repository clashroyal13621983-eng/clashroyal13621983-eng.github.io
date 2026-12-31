import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  Gamepad2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AiProposedDebtorAction,
  DailyRevenueOverridesMap,
  DebtorRecord,
  ExpenseRecord,
  PaymentMethod,
  SharedAiEventRecord,
  TransactionRecord,
} from '../types/gamenet';
import { formatToman, getJalaliStamp, toEnglishDigits } from '../utils/jalali';
import { AiRobotAvatar, type AiAvatarMood } from './AiRobotAvatar';

interface AiAssistantPanelProps {
  debtors: DebtorRecord[];
  transactions: TransactionRecord[];
  expenses?: ExpenseRecord[];
  dailyCostPerConsole?: number;
  revenueOverrides?: DailyRevenueOverridesMap;
  activeStationsCount?: number;
  sharedEvents: SharedAiEventRecord[];
  themeColor: string;
  isSignedIn: boolean;
  isOnline?: boolean;
  isRefreshingData?: boolean;
  lastSyncedLabel?: string;
  onMoodChange?: (mood: AiAvatarMood) => void;
  onRefreshAllData?: () => Promise<void>;
  onClose?: () => void;
  onAddDebtor: (params: {
    firstName: string;
    lastName: string;
    phone: string;
    amount: number;
    stationNumber: 0 | 1 | 2 | 3 | 4;
    note: string;
  }) => Promise<void>;
  onEditDebtor?: (
    debtorId: string,
    updates: {
      firstName: string;
      lastName: string;
      phone: string;
      amount: number;
      originalAmount: number;
      stationNumber: 0 | 1 | 2 | 3 | 4;
      durationSeconds: number;
      jalaliDate?: string;
      jalaliTime?: string;
      note: string;
    },
  ) => Promise<void>;
  onSettleDebtor: (
    debtor: DebtorRecord,
    paidAmount: number,
    method: PaymentMethod,
    posRef?: string,
    cardId?: string,
  ) => Promise<void>;
  onSyncAllDebtorsToShared?: () => Promise<number>;
  onEmitSharedAiEvent?: (type: string, payload: Record<string, unknown>) => Promise<void>;
}

const QUICK_PROMPTS = [
  'امروز چند نفر بدهکار شدند؟',
  'جمع سود امروز چقدر بود؟',
  'مجموع بدهی‌های تسویه‌نشده چقدر است؟',
  'بیشترین بدهی مال کیست؟',
  'درآمد امروز به تفکیک نقدی، پوز و کارت‌به‌کارت چقدر بوده؟',
  'وضعیت امروز چطور بوده؟ خلاصه بده',
];

const AI_HISTORY_STORAGE_KEY = 'mrfifa_ai_chat_history_v1';

interface AiChatHistoryEntry {
  id: string;
  question: string;
  answer: string;
  timeLabel: string;
}

function readAiChatHistory(): AiChatHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(AI_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is AiChatHistoryEntry =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.id === 'string' &&
              typeof item.question === 'string' &&
              typeof item.answer === 'string',
          ),
      )
      .slice(0, 8);
  } catch {
    return [];
  }
}

function writeAiChatHistory(entries: AiChatHistoryEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      AI_HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, 8)),
    );
  } catch {
    // Ignore quota errors
  }
}

function jalaliToApproxDays(jalaliDate: string): number | null {
  const cleaned = toEnglishDigits(jalaliDate || '').trim();
  const match = cleaned.match(/^(\d{4})\/(\d{2})\/(\d{2})$/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const monthDays = m <= 6 ? (m - 1) * 31 : 6 * 31 + (m - 7) * 30;
  return y * 365 + monthDays + d;
}

function isDebtorOverdue(debtor: DebtorRecord, todayJalali: string): boolean {
  if (debtor.status === 'paid' || debtor.amount <= 0) return false;
  const todayDays = jalaliToApproxDays(todayJalali);
  if (todayDays === null) return false;
  if (debtor.dueDate) {
    const dueDays = jalaliToApproxDays(debtor.dueDate);
    if (dueDays !== null && dueDays < todayDays) return true;
  }
  const createdDays = jalaliToApproxDays(debtor.jalaliDate);
  if (createdDays !== null && todayDays - createdDays >= 30) return true;
  return false;
}

function getEventTypeLabel(type: string): string {
  switch (type) {
    case 'debtor.created':
      return 'ثبت بدهکار';
    case 'debtor.updated':
      return 'ویرایش بدهکار';
    case 'debtor.settled':
      return 'تسویه بدهی';
    case 'debtor.deleted':
      return 'حذف بدهکار';
    case 'debtor.bulk_sync':
      return 'همگام‌سازی گروهی';
    case 'ai.analysis':
      return 'تحلیل هوش مصنوعی';
    case 'ai.action_confirmed':
      return 'تأیید اقدام هوشمند';
    default:
      return type;
  }
}

function summarizeEventPayload(rawPayload: string): string {
  if (!rawPayload) return '';
  try {
    const parsed = JSON.parse(rawPayload) as Record<string, unknown>;
    if (typeof parsed.summary === 'string' && parsed.summary.trim()) {
      return parsed.summary.trim();
    }
    if (typeof parsed.name === 'string' && parsed.amount !== undefined) {
      return `${parsed.name} — ${formatToman(Number(parsed.amount) || 0)} تومان`;
    }
    if (typeof parsed.question === 'string') {
      return parsed.question.slice(0, 90);
    }
    if (typeof parsed.count === 'number') {
      return `${parsed.count} پرونده همگام‌سازی شد`;
    }
  } catch {
    return rawPayload.slice(0, 120);
  }
  return rawPayload.slice(0, 120);
}

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({
  debtors,
  transactions,
  expenses = [],
  dailyCostPerConsole = 0,
  revenueOverrides,
  activeStationsCount = 0,
  sharedEvents,
  themeColor,
  isSignedIn,
  isOnline = true,
  isRefreshingData = false,
  lastSyncedLabel = '',
  onMoodChange,
  onRefreshAllData,
  onClose,
  onAddDebtor,
  onEditDebtor,
  onSettleDebtor,
  onSyncAllDebtorsToShared,
  onEmitSharedAiEvent,
}) => {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isApplyingAction, setIsApplyingAction] = useState(false);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [proposedAction, setProposedAction] = useState<AiProposedDebtorAction | null>(null);
  const [serverKeyConfigured, setServerKeyConfigured] = useState<boolean | null>(null);
  const [recentHappy, setRecentHappy] = useState(false);
  const [copiedAnswer, setCopiedAnswer] = useState(false);
  const [lastFailedQuestion, setLastFailedQuestion] = useState('');
  const [chatHistory, setChatHistory] = useState<AiChatHistoryEntry[]>(() =>
    readAiChatHistory(),
  );

  const todayStamp = useMemo(() => getJalaliStamp(new Date()), []);
  const todayJalali = todayStamp.jalaliDate;

  const activeMood: AiAvatarMood = useMemo(() => {
    if (isLoading || isRefreshingData || isApplyingAction) return 'thinking';
    if (!isOnline || Boolean(errorMsg)) return 'error';
    if (recentHappy || Boolean(answer)) return 'happy';
    return 'idle';
  }, [isLoading, isRefreshingData, isApplyingAction, isOnline, errorMsg, recentHappy, answer]);

  useEffect(() => {
    onMoodChange?.(activeMood);
  }, [activeMood, onMoodChange]);

  useEffect(() => {
    if (!recentHappy) return;
    const t = window.setTimeout(() => setRecentHappy(false), 3800);
    return () => window.clearTimeout(t);
  }, [recentHappy]);

  useEffect(() => {
    let active = true;
    fetch('/api/ai/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (active && data && typeof data.configured === 'boolean') {
          setServerKeyConfigured(data.configured);
        }
      })
      .catch(() => {
        // Ignore silent health check errors
      });
    return () => {
      active = false;
    };
  }, []);

  const summary = useMemo(() => {
    const activeDebtors = debtors.filter((d) => d.status !== 'paid' && d.amount > 0);
    const todayDebtors = debtors.filter((d) => d.jalaliDate === todayJalali);
    const totalDebt = activeDebtors.reduce((sum, d) => sum + d.amount, 0);
    const overdueList = activeDebtors.filter((d) => isDebtorOverdue(d, todayJalali));
    const largest = activeDebtors.reduce<DebtorRecord | null>(
      (best, cur) => (!best || cur.amount > best.amount ? cur : best),
      null,
    );

    const todayTx = transactions.filter((t) => t.jalaliDate === todayJalali);
    let cash = 0;
    let pos = 0;
    let cardToCard = 0;
    for (const tx of todayTx) {
      if (tx.paymentMethod === 'cash') cash += tx.amount;
      else if (tx.paymentMethod === 'pos') pos += tx.amount;
      else if (tx.paymentMethod === 'card_to_card') cardToCard += tx.amount;
    }

    const todayOverride = revenueOverrides?.[todayJalali];
    let overrideCash = 0;
    let overridePos = 0;
    let overrideCardToCard = 0;
    let overrideDebt = 0;
    let hasDeviceOverride = false;
    if (todayOverride?.devices) {
      for (const devKey of ['1', '2', '3', '4'] as const) {
        const d = todayOverride.devices[devKey];
        if (!d) continue;
        hasDeviceOverride = true;
        overrideCash += Number(d.cash || 0) + Math.round(Number(d.cashAndPos || 0) / 2);
        overridePos +=
          Number(d.pos || 0) +
          Math.round(Number(d.cashAndPos || 0) / 2) +
          Math.round(Number(d.cardAndPos || 0) / 2);
        overrideCardToCard +=
          Number(d.cardToCard || 0) + Math.round(Number(d.cardAndPos || 0) / 2);
        overrideDebt += Number(d.debt || 0);
      }
    }

    const finalCash = hasDeviceOverride ? overrideCash : cash;
    const finalPos = hasDeviceOverride ? overridePos : pos;
    const finalCardToCard = hasDeviceOverride ? overrideCardToCard : cardToCard;
    const todayDebtRecorded = hasDeviceOverride
      ? overrideDebt
      : todayDebtors.reduce((sum, d) => sum + (d.originalAmount || d.amount), 0);
    const totalRevenue = finalCash + finalPos + finalCardToCard;

    const expensesToday = expenses
      .filter((e) => e.jalaliDate === todayJalali)
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const dailyConsoleCost = Math.max(0, Math.round(dailyCostPerConsole || 0)) * 4;
    const manualProfitOverride =
      typeof todayOverride?.manualProfitOverride === 'number' &&
      Number.isFinite(todayOverride.manualProfitOverride)
        ? Math.round(todayOverride.manualProfitOverride)
        : null;
    const netProfit =
      manualProfitOverride !== null
        ? manualProfitOverride
        : totalRevenue - expensesToday - dailyConsoleCost;

    return {
      activeCount: activeDebtors.length,
      todayDebtorsCount: todayDebtors.length,
      totalDebt,
      overdueCount: overdueList.length,
      largest,
      netProfit,
      manualProfitOverride,
      todayRevenue: {
        jalaliDate: todayJalali,
        total: totalRevenue,
        cash: finalCash,
        pos: finalPos,
        cardToCard: finalCardToCard,
        debt: todayDebtRecorded,
        transactionsCount: todayTx.length,
        expensesToday,
        dailyConsoleCost,
        netProfit,
        manualProfitOverride,
        activeStationsCount,
        todayDebtorsCount: todayDebtors.length,
      },
    };
  }, [debtors, transactions, expenses, dailyCostPerConsole, revenueOverrides, activeStationsCount, todayJalali]);

  const handleAsk = async (promptText?: string) => {
    const finalQuestion = (promptText ?? question).trim();
    if (!finalQuestion) {
      setErrorMsg('لطفاً سؤال یا دستور مالی خود را وارد کنید.');
      return;
    }
    if (isLoading) return;

    setErrorMsg('');
    setNoticeMsg('');
    setProposedAction(null);
    setIsLoading(true);
    if (promptText) setQuestion(promptText);

    try {
      const response = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: finalQuestion,
          debtors: debtors.slice(0, 150).map((d) => ({
            id: d.id,
            firstName: d.firstName,
            lastName: d.lastName,
            amount: d.amount,
            originalAmount: d.originalAmount,
            stationNumber: d.stationNumber,
            jalaliDate: d.jalaliDate,
            status: d.status,
            note: d.note,
            isOverdue: isDebtorOverdue(d, todayJalali),
          })),
          todayRevenue: summary.todayRevenue,
          recentEvents: sharedEvents.slice(0, 12).map((ev) => ({
            sourceProgram: ev.sourceProgram,
            type: ev.type,
            summary: summarizeEventPayload(ev.payload),
          })),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        answer?: string;
        proposedAction?: AiProposedDebtorAction | null;
        error?: string;
      };

      if (!response.ok) {
        if (response.status === 503) setServerKeyConfigured(false);
        setLastFailedQuestion(finalQuestion);
        setErrorMsg(
          data.error || 'خطا در ارتباط با دستیار هوش مصنوعی. لطفاً دوباره تلاش کنید.',
        );
        return;
      }

      const finalAnswer = String(data.answer || '').trim();
      setServerKeyConfigured(true);
      setLastFailedQuestion('');
      setAnswer(finalAnswer);
      setProposedAction(data.proposedAction ?? null);
      setRecentHappy(true);
      if (finalAnswer) {
        const nowStamp = getJalaliStamp(new Date());
        const nextEntry: AiChatHistoryEntry = {
          id: `ai_${Date.now()}`,
          question: finalQuestion.slice(0, 240),
          answer: finalAnswer.slice(0, 1800),
          timeLabel: nowStamp.jalaliTime,
        };
        setChatHistory((prev) => {
          const next = [nextEntry, ...prev].slice(0, 8);
          writeAiChatHistory(next);
          return next;
        });
      }

      if (onEmitSharedAiEvent) {
        void onEmitSharedAiEvent('ai.analysis', {
          question: finalQuestion.slice(0, 120),
          hasProposedAction: Boolean(data.proposedAction),
          summary: `تحلیل مالی: ${finalQuestion.slice(0, 70)}`,
        });
      }
    } catch {
      setLastFailedQuestion(finalQuestion);
      setErrorMsg(
        'اتصال به سرور هوش مصنوعی برقرار نشد. لطفاً وضعیت اینترنت را بررسی کنید.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyAnswer = async () => {
    if (!answer) return;
    try {
      await navigator.clipboard.writeText(answer);
      setCopiedAnswer(true);
      window.setTimeout(() => setCopiedAnswer(false), 1800);
    } catch {
      // Clipboard API may be blocked in restricted iframes
    }
  };

  const handleClearHistory = () => {
    setChatHistory([]);
    writeAiChatHistory([]);
  };

  const handleConfirmAction = async () => {
    if (!proposedAction || isApplyingAction) return;
    setIsApplyingAction(true);
    setErrorMsg('');
    setNoticeMsg('');

    try {
      const fullName = `${proposedAction.firstName} ${proposedAction.lastName}`.trim();
      if (proposedAction.kind === 'add_debt') {
        await onAddDebtor({
          firstName: proposedAction.firstName,
          lastName: proposedAction.lastName || '',
          phone: '',
          amount: proposedAction.amount,
          stationNumber: 0,
          note: proposedAction.note || 'ثبت از طریق دستیار هوش مصنوعی',
        });
        setNoticeMsg(
          `بدهی جدید برای «${fullName}» به مبلغ ${formatToman(proposedAction.amount)} تومان ثبت و در shared_debtors همگام‌سازی شد.`,
        );
        if (onEmitSharedAiEvent) {
          void onEmitSharedAiEvent('ai.action_confirmed', {
            action: 'add_debt',
            name: fullName,
            amount: proposedAction.amount,
            summary: `تأیید ثبت بدهی برای ${fullName} (${formatToman(proposedAction.amount)} تومان)`,
          });
        }
      } else if (proposedAction.kind === 'edit_debt') {
        if (!onEditDebtor) {
          setErrorMsg('قابلیت ویرایش بدهی در این نما فعال نیست.');
          return;
        }
        const target = debtors.find(
          (d) =>
            (proposedAction.debtorId && d.id === proposedAction.debtorId) ||
            `${d.firstName} ${d.lastName}`.trim() === fullName,
        );
        if (!target) {
          setErrorMsg('پرونده بدهکار مورد نظر در فهرست فعلی پیدا نشد.');
          return;
        }
        const newAmount = Math.max(0, Math.round(proposedAction.amount));
        await onEditDebtor(target.id, {
          firstName: target.firstName,
          lastName: target.lastName,
          phone: target.phone,
          amount: newAmount,
          originalAmount: Math.max(newAmount, target.originalAmount || 0),
          stationNumber: target.stationNumber,
          durationSeconds: target.durationSeconds || 0,
          jalaliDate: target.jalaliDate,
          jalaliTime: target.jalaliTime,
          note: proposedAction.note || target.note,
        });
        setNoticeMsg(
          `بدهی «${fullName}» به مبلغ ${formatToman(newAmount)} تومان ویرایش و در shared_debtors همگام‌سازی شد.`,
        );
        if (onEmitSharedAiEvent) {
          void onEmitSharedAiEvent('ai.action_confirmed', {
            action: 'edit_debt',
            name: fullName,
            amount: newAmount,
            previousAmount: target.amount,
            summary: `تأیید ویرایش بدهی ${fullName} به ${formatToman(newAmount)} تومان`,
          });
        }
      } else if (proposedAction.kind === 'settle_debt') {
        const target = debtors.find(
          (d) =>
            (proposedAction.debtorId && d.id === proposedAction.debtorId) ||
            `${d.firstName} ${d.lastName}`.trim() === fullName,
        );
        if (!target) {
          setErrorMsg('پرونده بدهکار مورد نظر در فهرست فعلی پیدا نشد.');
          return;
        }
        const payAmount = Math.min(target.amount, Math.max(0, proposedAction.amount));
        if (payAmount <= 0) {
          setErrorMsg('این بدهکار بدهی فعالی برای تسویه ندارد.');
          return;
        }
        const method: PaymentMethod = proposedAction.paymentMethod || 'cash';
        await onSettleDebtor(target, payAmount, method);
        setNoticeMsg(
          `تسویه بدهی «${fullName}» به مبلغ ${formatToman(payAmount)} تومان ثبت و در shared_debtors همگام‌سازی شد.`,
        );
        if (onEmitSharedAiEvent) {
          void onEmitSharedAiEvent('ai.action_confirmed', {
            action: 'settle_debt',
            name: fullName,
            amount: payAmount,
            paymentMethod: method,
            summary: `تأیید تسویه بدهی ${fullName} (${formatToman(payAmount)} تومان)`,
          });
        }
      }
      setProposedAction(null);
    } catch {
      setErrorMsg('ثبت اقدام تأییدشده با خطا مواجه شد. لطفاً دوباره تلاش کنید.');
    } finally {
      setIsApplyingAction(false);
    }
  };

  const handleBulkSync = async () => {
    if (!onSyncAllDebtorsToShared || isSyncingAll) return;
    setIsSyncingAll(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const count = await onSyncAllDebtorsToShared();
      setNoticeMsg(`${count} پرونده بدهکار با دفتر مشترک همگام‌سازی شد.`);
    } catch {
      setErrorMsg('همگام‌سازی گروهی بدهکاران انجام نشد.');
    } finally {
      setIsSyncingAll(false);
    }
  };

  const glassCard =
    'bg-white/25 dark:bg-[#0f1724]/35 glass-card-surface border border-white/40 dark:border-white/15 rounded-2xl';
  const glassInner =
    'bg-white/50 dark:bg-black/35 border border-white/40 dark:border-white/12 rounded-xl';
  const glassInput =
    'bg-white/65 dark:bg-black/45 border border-white/45 dark:border-white/15 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-sky-500 dark:focus:border-sky-400/70 transition-colors';

  const methodLabels: Record<string, string> = {
    cash: 'نقدی',
    pos: 'پوز کارت',
    card_to_card: 'کارت به کارت',
  };

  return (
    <div className="space-y-3.5 sm:space-y-4" dir="rtl">
      {/* Header Card */}
      <div className={`${glassCard} p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2.5`}>
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center shrink-0 border border-white/25 bg-slate-950/45 backdrop-blur-md shadow-[0_0_22px_rgba(16,185,129,0.28)]"
          >
            <AiRobotAvatar mood={activeMood} size="md" accentColor={themeColor} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>دستیار هوش مصنوعی</span>
              <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            </h2>
            <p className="text-[10px] sm:text-xs text-slate-600 dark:text-slate-300 mt-0.5 flex flex-wrap items-center gap-x-2">
              <span>همگام با «دفتر بدهکاران مغازه» و آمار لحظه‌ای صندوق</span>
              {lastSyncedLabel ? (
                <span className="font-digits text-emerald-700 dark:text-emerald-300 font-semibold">
                  · {lastSyncedLabel}
                </span>
              ) : null}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {onRefreshAllData ? (
            <button
              type="button"
              onClick={() => void onRefreshAllData()}
              disabled={isRefreshingData}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-800 dark:text-emerald-200 disabled:opacity-50 transition-all active:scale-95 cursor-pointer"
            >
              {isRefreshingData ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>رفرش و همگام‌سازی</span>
            </button>
          ) : null}
          {isSignedIn && onSyncAllDebtorsToShared ? (
            <button
              type="button"
              onClick={() => void handleBulkSync()}
              disabled={isSyncingAll || debtors.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-800 dark:text-sky-200 disabled:opacity-50 transition-all active:scale-95 cursor-pointer"
            >
              {isSyncingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ArrowLeftRight className="w-3.5 h-3.5" />
              )}
              <span>ارسال به دفتر مشترک</span>
            </button>
          ) : null}
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن دستیار هوش مصنوعی"
              className="p-1.5 rounded-xl bg-slate-200/80 dark:bg-white/10 hover:bg-rose-500/20 text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-300 border border-slate-300/70 dark:border-white/15 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </div>
      </div>

      {isRefreshingData ? (
        <div className="px-3.5 py-2 rounded-xl border border-sky-500/35 bg-sky-500/12 text-sky-900 dark:text-sky-200 text-[11px] font-semibold flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span>در حال بازخوانی آمار، تایمرها، صندوق و دریافت آخرین بدهکاران از دفتر مشترک...</span>
        </div>
      ) : null}

      {/* Config notice only when server reports missing secret */}
      {serverKeyConfigured === false ? (
        <div className="p-3 rounded-2xl border border-amber-500/45 bg-amber-500/12 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
          <p className="leading-6">
            کلید رایگان <span className="font-mono font-bold">GEMINI_API_KEY</span> در بخش{' '}
            <span className="font-bold">Settings &gt; Secrets</span> برنامه هنوز تنظیم نشده است. پس از افزودن آن، دستیار به‌طور خودکار آماده پاسخ‌گویی خواهد شد.
          </p>
        </div>
      ) : null}

      {/* Summary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 sm:gap-2.5">
        <div className={`${glassInner} p-2.5 sm:p-3`}>
          <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-300 mb-1">
            <Users className="w-3.5 h-3.5 text-amber-500" />
            <span>بدهکاران امروز</span>
          </div>
          <div className="text-base sm:text-lg font-black font-digits text-slate-900 dark:text-white">
            {summary.todayDebtorsCount} نفر
          </div>
        </div>

        <div className={`${glassInner} p-2.5 sm:p-3`}>
          <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-300 mb-1">
            <Wallet className="w-3.5 h-3.5 text-rose-500" />
            <span>بدهی تسویه‌نشده</span>
          </div>
          <div className="text-xs sm:text-sm font-black font-digits text-rose-600 dark:text-rose-300">
            {formatToman(summary.totalDebt)} ت
          </div>
          <div className="text-[10px] font-digits text-slate-500 dark:text-slate-400">
            {summary.activeCount} نفر فعال
            {summary.overdueCount > 0 ? ` · ${summary.overdueCount} سررسیدگذشته` : ''}
          </div>
        </div>

        <div className={`${glassInner} p-2.5 sm:p-3`}>
          <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-300 mb-1">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
            <span>سود خالص امروز</span>
          </div>
          <div
            className={`text-xs sm:text-sm font-black font-digits ${
              summary.netProfit >= 0
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-rose-600 dark:text-rose-300'
            }`}
          >
            {summary.netProfit < 0 ? '-' : ''}
            {formatToman(Math.abs(summary.netProfit))} ت
          </div>
          {summary.manualProfitOverride !== null ? (
            <div className="text-[10px] text-sky-700 dark:text-sky-300">سود دستی</div>
          ) : null}
        </div>

        <div className={`${glassInner} p-2.5 sm:p-3`}>
          <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-300 mb-1">
            <Clock className="w-3.5 h-3.5 text-sky-500" />
            <span>درآمد امروز</span>
          </div>
          <div className="text-xs sm:text-sm font-black font-digits text-slate-900 dark:text-white">
            {formatToman(summary.todayRevenue.total)} ت
          </div>
          <div className="text-[9px] font-digits text-slate-500 dark:text-slate-400 truncate">
            ن:{formatToman(summary.todayRevenue.cash)} · پ:{formatToman(summary.todayRevenue.pos)} · ک:{formatToman(summary.todayRevenue.cardToCard)}
          </div>
        </div>

        <div className={`${glassInner} p-2.5 sm:p-3 col-span-2 lg:col-span-1`}>
          <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-300 mb-1">
            <Gamepad2 className="w-3.5 h-3.5 text-violet-500" />
            <span>وضعیت دستگاه‌ها</span>
          </div>
          <div className="text-base sm:text-lg font-black font-digits text-violet-700 dark:text-violet-300">
            {activeStationsCount} / 4 فعال
          </div>
        </div>
      </div>

      {/* Question Input & Quick Prompts */}
      <div className={`${glassCard} p-3.5 sm:p-4 space-y-3`}>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={isLoading}
              onClick={() => void handleAsk(chip)}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-white/55 dark:bg-black/35 hover:bg-sky-500/15 dark:hover:bg-sky-500/20 border border-white/40 dark:border-white/15 hover:border-sky-400/50 text-slate-800 dark:text-slate-200 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          <label
            htmlFor="ai-question-input"
            className="block text-xs font-bold text-slate-800 dark:text-slate-200"
          >
            پرسش یا دستور مالی مدیر
          </label>
          <textarea
            id="ai-question-input"
            dir="rtl"
            rows={2}
            maxLength={1200}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleAsk();
              }
            }}
            placeholder="مثال: «جمع سود امروز چقدر بود؟»، «۵۰,۰۰۰ تومان بدهی به اسم علی رضایی ثبت کن»، «بدهی علی را به ۳۰,۰۰۰ ویرایش کن» یا «بدهی رضا را تسویه کن»..."
            className={`${glassInput} w-full p-2.5 sm:p-3 text-xs sm:text-sm leading-6 resize-y min-h-[72px]`}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              ثبت، ویرایش یا تسویه بدهی تنها پس از تأیید شما در دفتر مشترک (shared_debtors) اعمال می‌شود.
            </span>
            <button
              type="button"
              onClick={() => void handleAsk()}
              disabled={isLoading || !question.trim()}
              style={{ backgroundColor: themeColor }}
              className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-black text-white shadow-lg disabled:opacity-55 transition-all active:scale-95 cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>در حال تحلیل...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>ارسال و تحلیل</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Error / Notice banners */}
      {errorMsg ? (
        <div className="p-3 rounded-2xl border border-rose-500/45 bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs sm:text-sm flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-500" />
            <p className="leading-6 whitespace-pre-line">{errorMsg}</p>
          </div>
          {lastFailedQuestion ? (
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void handleAsk(lastFailedQuestion)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/35 text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" />
              <span>تلاش مجدد</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {noticeMsg ? (
        <div className="p-3 rounded-2xl border border-emerald-500/45 bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 text-xs sm:text-sm flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-500" />
          <p className="leading-6">{noticeMsg}</p>
        </div>
      ) : null}

      {/* RTL Response Viewer */}
      <div className={`${glassCard} p-3.5 sm:p-4 space-y-3`}>
        <div className="flex items-center justify-between gap-2 text-xs font-black text-slate-800 dark:text-slate-100">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-emerald-500" />
            <span>پاسخ دستیار هوش مصنوعی</span>
          </div>
          <div className="flex items-center gap-2">
            {answer && !isLoading ? (
              <button
                type="button"
                onClick={() => void handleCopyAnswer()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-200/75 dark:bg-white/10 hover:bg-slate-300/80 dark:hover:bg-white/20 text-[10px] font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                title="کپی متن پاسخ"
              >
                {copiedAnswer ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-500" />
                    <span>کپی شد</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>کپی پاسخ</span>
                  </>
                )}
              </button>
            ) : null}
            {activeMood === 'thinking' ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-600 dark:text-sky-300">
                <span>در حال بررسی</span>
                <span className="inline-flex gap-0.5">
                  <span className="w-1 h-1 rounded-full bg-sky-400 ai-bot-dot" />
                  <span className="w-1 h-1 rounded-full bg-emerald-400 ai-bot-dot [animation-delay:180ms]" />
                  <span className="w-1 h-1 rounded-full bg-sky-400 ai-bot-dot [animation-delay:360ms]" />
                </span>
              </span>
            ) : activeMood === 'happy' && answer ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>آماده</span>
              </span>
            ) : activeMood === 'error' ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 dark:text-rose-300">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>نیاز به بررسی اتصال</span>
              </span>
            ) : null}
          </div>
        </div>

        <div
          dir="rtl"
          className={`${glassInner} p-3.5 sm:p-4 min-h-[112px] text-xs sm:text-sm leading-7 text-slate-900 dark:text-slate-100 whitespace-pre-line text-right`}
        >
          {isLoading || isRefreshingData ? (
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 py-2">
              <AiRobotAvatar mood="thinking" size="lg" accentColor={themeColor} />
              <div className="text-center sm:text-right space-y-1">
                <div className="flex items-center justify-center sm:justify-start gap-2 text-xs sm:text-sm font-black text-sky-700 dark:text-sky-200">
                  <span>در حال بررسی اطلاعات و پیدا کردن جواب...</span>
                  <span className="inline-flex gap-1" aria-hidden="true">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-400 ai-bot-dot" />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 ai-bot-dot [animation-delay:180ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 ai-bot-dot [animation-delay:360ms]" />
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  آمار لحظه‌ای صندوق، سفارش‌ها و بدهکاران از دفتر مشترک (shared_debtors) بررسی می‌شود.
                </p>
              </div>
            </div>
          ) : !isOnline && !answer ? (
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 py-2 text-amber-800 dark:text-amber-200">
              <AiRobotAvatar mood="error" size="md" accentColor={themeColor} />
              <p className="text-xs sm:text-sm font-semibold text-center sm:text-right">
                اینترنت در دسترس نیست. لطفاً اتصال را بررسی کنید و دوباره امتحان کنید.
              </p>
            </div>
          ) : answer ? (
            <div className="flex items-start gap-3">
              <div className="hidden sm:block pt-0.5 shrink-0">
                <AiRobotAvatar
                  mood={errorMsg ? 'error' : 'happy'}
                  size="sm"
                  accentColor={themeColor}
                />
              </div>
              <div className="min-w-0 flex-1 whitespace-pre-line">{answer}</div>
            </div>
          ) : errorMsg ? (
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 py-1 text-rose-700 dark:text-rose-200">
              <AiRobotAvatar mood="error" size="md" accentColor={themeColor} />
              <p className="text-xs sm:text-sm font-semibold text-center sm:text-right">
                {errorMsg}
              </p>
            </div>
          ) : (
            <span className="text-slate-500 dark:text-slate-400 text-xs">
              سؤال خود را در کادر بالا بنویسید یا یکی از سوالات سریع را بزنید تا پاسخ دقیق بر اساس داده‌های لحظه‌ای نمایش داده شود.
            </span>
          )}
        </div>

        {/* Pending Proposed Action Confirmation Card */}
        {proposedAction ? (
          <div className="p-3.5 rounded-2xl border border-amber-500/50 bg-amber-500/12 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs sm:text-sm font-black text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                {proposedAction.kind === 'edit_debt' ? (
                  <Edit3 className="w-4 h-4" />
                ) : null}
                <span>
                  {proposedAction.kind === 'add_debt'
                    ? 'در انتظار تأیید مدیر: ثبت بدهی جدید'
                    : proposedAction.kind === 'edit_debt'
                      ? 'در انتظار تأیید مدیر: ویرایش مبلغ بدهی'
                      : 'در انتظار تأیید مدیر: تسویه بدهی'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setProposedAction(null)}
                className="p-1 rounded-lg hover:bg-black/10 text-amber-800 dark:text-amber-200 cursor-pointer"
                aria-label="لغو پیشنهاد"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-white/50 dark:bg-black/30">
                <span className="text-slate-500 dark:text-slate-400 block text-[10px]">
                  نام مشتری
                </span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {`${proposedAction.firstName} ${proposedAction.lastName}`.trim()}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-white/50 dark:bg-black/30">
                <span className="text-slate-500 dark:text-slate-400 block text-[10px]">
                  {proposedAction.kind === 'edit_debt' ? 'مبلغ قبلی → مبلغ جدید' : 'مبلغ'}
                </span>
                <span className="font-black font-digits text-slate-900 dark:text-white">
                  {proposedAction.kind === 'edit_debt' &&
                  typeof proposedAction.previousAmount === 'number'
                    ? `${formatToman(proposedAction.previousAmount)} → ${formatToman(proposedAction.amount)} ت`
                    : `${formatToman(proposedAction.amount)} تومان`}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-white/50 dark:bg-black/30">
                <span className="text-slate-500 dark:text-slate-400 block text-[10px]">
                  {proposedAction.kind === 'settle_debt' ? 'روش تسویه' : 'توضیحات'}
                </span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {proposedAction.kind === 'settle_debt'
                    ? methodLabels[proposedAction.paymentMethod || 'cash'] || 'نقدی'
                    : proposedAction.note}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-amber-900/90 dark:text-amber-100/90 leading-5">
              دلیل پیشنهاد: {proposedAction.reason}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isApplyingAction}
                onClick={() => void handleConfirmAction()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-md disabled:opacity-50 transition-all active:scale-95 cursor-pointer"
              >
                {isApplyingAction ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>تأیید و ثبت در دفتر مشترک</span>
              </button>
              <button
                type="button"
                disabled={isApplyingAction}
                onClick={() => setProposedAction(null)}
                className="px-4 py-2 rounded-xl bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300/80 dark:hover:bg-white/20 text-slate-800 dark:text-slate-200 text-xs font-bold transition-all cursor-pointer"
              >
                لغو
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Recent Conversation History */}
      {chatHistory.length > 0 ? (
        <div className={`${glassCard} p-3.5 sm:p-4 space-y-2.5`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-black text-slate-800 dark:text-slate-100">
              <Clock className="w-4 h-4 text-sky-500" />
              <span>آخرین پرسش‌ها و پاسخ‌ها</span>
            </div>
            <button
              type="button"
              onClick={handleClearHistory}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-200/70 dark:bg-white/10 hover:bg-rose-500/20 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-300 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>پاک کردن تاریخچه</span>
            </button>
          </div>
          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
            {chatHistory.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setQuestion(item.question);
                  setAnswer(item.answer);
                  setErrorMsg('');
                }}
                className={`${glassInner} w-full text-right px-3 py-2 hover:border-sky-400/45 transition-colors cursor-pointer`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-900 dark:text-slate-100 truncate">
                    {item.question}
                  </span>
                  <span className="text-[10px] font-digits text-slate-500 dark:text-slate-400 shrink-0">
                    {item.timeLabel}
                  </span>
                </div>
                <p className="text-[10.5px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                  {item.answer}
                </p>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Shared Cross-App Events Feed */}
      <div className={`${glassCard} p-3.5 sm:p-4 space-y-2.5`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black text-slate-800 dark:text-slate-100">
            <ArrowLeftRight className="w-4 h-4 text-emerald-500" />
            <span>رویدادهای مشترک بین MRFIFA و دفتر بدهکاران</span>
          </div>
          <span className="text-[10px] font-digits text-slate-600 dark:text-slate-400">
            {sharedEvents.length} رویداد
          </span>
        </div>

        {sharedEvents.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isSignedIn
              ? 'هنوز رویداد مشترکی ثبت نشده است. با ثبت، ویرایش، تسویه یا تحلیل، رویدادها اینجا همگام می‌شوند.'
              : 'برای همگام‌سازی زنده با برنامه «دفتر بدهکاران مغازه»، با حساب گوگل وارد شوید.'}
          </p>
        ) : (
          <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
            {sharedEvents.slice(0, 12).map((ev) => (
              <div
                key={ev.id}
                className={`${glassInner} px-3 py-1.5 flex items-center justify-between gap-2 text-xs`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        ev.sourceProgram === 'debtor_ledger'
                          ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                          : 'bg-sky-500/20 text-sky-800 dark:text-sky-200'
                      }`}
                    >
                      {ev.sourceProgram === 'debtor_ledger'
                        ? 'دفتر بدهکاران'
                        : 'MRFIFA'}
                    </span>
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {getEventTypeLabel(ev.type)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                    {summarizeEventPayload(ev.payload)}
                  </p>
                </div>
                <span className="text-[10px] font-digits text-slate-500 dark:text-slate-400 shrink-0">
                  {ev.createdAtMs > 0
                    ? new Date(ev.createdAtMs).toLocaleTimeString('fa-IR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
