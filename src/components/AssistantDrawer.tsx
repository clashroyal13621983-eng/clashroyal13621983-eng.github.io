import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Loader2,
  MessageSquare,
  Mic,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  CurrencyUnit,
  Customer,
  PaymentMethod,
  SharedAiContext,
  SharedAiEventType,
  TransactionInput,
} from '../types';
import type { AssistantActionProposal, AssistantQaResponse } from '../types/assistant';
import { useMonthlyTransactions } from '../hooks/useMonthlyTransactions';
import { usePersianVoice } from '../hooks/usePersianVoice';
import { publishSharedAiEvent } from '../services/sharedSyncService';
import { authenticatedFetch } from '../utils/authFetch';
import {
  buildAssistantSnapshot,
  detectDuplicateTransaction,
  matchCustomerByName,
} from '../utils/assistantContext';
import {
  buildSmsHref,
  copyTextToClipboard,
  formatMoney,
  formatPersianDate,
  getPaymentMethodLabel,
  getTodayISO,
} from '../utils/format';
import { GlassSelect } from './GlassSelect';

interface Props {
  uid: string;
  customers: Customer[];
  shopName: string;
  shopPhone?: string;
  currency: CurrencyUnit;
  sharedAiContext?: SharedAiContext | null;
  onExecuteTransaction?: (customer: Customer, input: TransactionInput) => Promise<void>;
  onExecuteUpdateCustomer?: (
    customer: Customer,
    updates: { phone?: string; notes?: string }
  ) => Promise<void>;
}

type AssistantTab = 'qa' | 'sms';
type SmsTone = 'friendly' | 'gentle' | 'formal';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  proposal?: AssistantActionProposal;
  proposalStatus?: 'pending' | 'confirmed' | 'cancelled';
}

const QUICK_PROMPTS = [
  'امروز چند نفر بدهکار شده‌اند؟',
  'مجموع بدهی‌های جدید امروز چقدر است؟',
  'در حال حاضر چند مشتری بدهکار دارم؟',
  'چه کسی امروز بدهی‌اش را پرداخت کرده؟',
  'چه کسی بیشترین بدهی را دارد؟',
  'بدهی‌ها را تحلیل کن و پیشنهاد پیگیری بده.',
];

const TONE_OPTIONS: { key: SmsTone; label: string }[] = [
  { key: 'friendly', label: 'دوستانه' },
  { key: 'gentle', label: 'یادآوری ملایم' },
  { key: 'formal', label: 'رسمی' },
];

function createIdempotencyKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

const AssistantPanelContent: React.FC<Props & { onClose: () => void }> = ({
  uid,
  customers,
  shopName,
  shopPhone,
  currency,
  sharedAiContext,
  onExecuteTransaction,
  onExecuteUpdateCustomer,
  onClose,
}) => {
  // Fetch live per-customer transactions ONLY while the assistant window is open
  const { transactions, loading: txLoading } = useMonthlyTransactions(uid, customers);

  const {
    recording,
    transcribing,
    recordingSeconds,
    voiceError,
    setVoiceError,
    startRecording,
    stopRecording,
    speakingMessageId,
    loadingAudioId,
    playbackRate,
    playSpeech,
    stopAudio,
    cyclePlaybackRate,
  } = usePersianVoice();

  const [tab, setTab] = useState<AssistantTab>('qa');

  // Q&A + explicit-confirmation action state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const [executingKey, setExecutingKey] = useState<string | null>(null);
  const [executedKeys, setExecutedKeys] = useState<Set<string>>(() => new Set());
  const [overrideCustomerIds, setOverrideCustomerIds] = useState<Record<string, string>>({});

  // SMS Writer state
  const debtors = useMemo(
    () => customers.filter((c) => c.balance > 0).sort((a, b) => b.balance - a.balance),
    [customers]
  );
  const [selectedDebtorId, setSelectedDebtorId] = useState(debtors[0]?.id || '');
  const [tone, setTone] = useState<SmsTone>('gentle');
  const [smsDraft, setSmsDraft] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [smsError, setSmsError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmSmsOpen, setConfirmSmsOpen] = useState(false);

  const snapshot = useMemo(
    () => buildAssistantSnapshot(customers, transactions, currency, !txLoading, sharedAiContext),
    [customers, transactions, currency, txLoading, sharedAiContext]
  );

  const selectedDebtor = debtors.find((d) => d.id === selectedDebtorId) || debtors[0] || null;
  const selectedSnapshot = selectedDebtor
    ? snapshot.customers.find((s) => s.id === selectedDebtor.id) || null
    : null;

  const handleMicToggle = () => {
    if (recording) {
      stopRecording();
      return;
    }
    setQaError(null);
    void startRecording((transcript) => {
      // Put recognized Persian text directly into the editable input box BEFORE sending
      setQuestion((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
    });
  };

  const handleAsk = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || asking || recording || transcribing) return;
    setQaError(null);
    setVoiceError(null);
    stopAudio();
    setQuestion('');

    const userMsg: ChatMessage = {
      id: `u-${createIdempotencyKey()}`,
      role: 'user',
      text: clean,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setAsking(true);

    try {
      const response = await authenticatedFetch('/api/assistant', {
        method: 'POST',
        body: JSON.stringify({
          appId: 'debtors',
          mode: 'qa',
          shopName,
          currency,
          question: clean,
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          context: snapshot,
        }),
      });
      const data = (await response.json()) as AssistantQaResponse;
      if (!response.ok || !data.text) {
        setQaError(data.error || 'پاسخی از دستیار دریافت نشد.');
        return;
      }

      let proposal: AssistantActionProposal | undefined;
      if (data.proposedAction) {
        const raw = data.proposedAction;
        const matched = matchCustomerByName(customers, raw.customerName);
        const todayISO = getTodayISO();
        let duplicateWarning: string | null = null;
        if (
          matched &&
          (raw.actionType === 'add_debt' || raw.actionType === 'add_payment') &&
          raw.amount
        ) {
          const dup = detectDuplicateTransaction(
            transactions,
            matched.id,
            raw.actionType === 'add_debt' ? 'debt' : 'payment',
            raw.amount,
            todayISO
          );
          if (dup) {
            duplicateWarning = `هشدار ثبت تکراری: یک ${
              dup.type === 'debt' ? 'بدهی' : 'پرداخت'
            } مشابه به مبلغ ${formatMoney(dup.amount, currency)} امروز برای «${
              matched.name
            }» ثبت شده است.`;
          }
        }
        proposal = {
          idempotencyKey: createIdempotencyKey(),
          actionType: raw.actionType,
          customerId: matched?.id,
          customerName: matched?.name || raw.customerName,
          amount: raw.amount,
          paymentMethod: raw.paymentMethod,
          description: raw.description,
          date: todayISO,
          phone: raw.phone,
          notes: raw.notes,
          duplicateWarning,
        };
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${createIdempotencyKey()}`,
          role: 'assistant',
          text: data.text!,
          proposal,
          proposalStatus: proposal ? 'pending' : undefined,
        },
      ]);

      if (/خلاصه|تحلیل|گزارش|وضعیت|بدهکار|مجموع|بیشترین/.test(clean)) {
        void publishSharedAiEvent(uid, 'summarize_debtors', {
          activeDebtors: snapshot.summary.debtorCount,
          totalRemainingFormatted: snapshot.summary.totalRemainingFormatted,
          todaysNewDebtCount: snapshot.summary.todaysNewDebtCount,
          todaysPaymentCount: snapshot.summary.todaysPaymentCount,
          question: clean.slice(0, 120),
        });
      }
    } catch {
      setQaError('خطا در ارتباط با سرور دستیار هوشمند.');
    } finally {
      setAsking(false);
    }
  };

  const handleConfirmProposal = async (msgId: string, proposal: AssistantActionProposal) => {
    if (executingKey || executedKeys.has(proposal.idempotencyKey)) return;
    const chosenId = overrideCustomerIds[proposal.idempotencyKey] || proposal.customerId;
    const customer = customers.find((c) => c.id === chosenId) || null;
    if (!customer) {
      setQaError('لطفاً ابتدا مشتری دقیق را از لیست انتخاب کنید.');
      return;
    }

    setQaError(null);
    setExecutingKey(proposal.idempotencyKey);
    try {
      if (proposal.actionType === 'add_debt' || proposal.actionType === 'add_payment') {
        if (!onExecuteTransaction || !proposal.amount) {
          throw new Error('امکان ثبت این تراکنش در دسترس نیست.');
        }
        const txType = proposal.actionType === 'add_debt' ? 'debt' : 'payment';
        const method: PaymentMethod =
          txType === 'debt' ? 'none' : proposal.paymentMethod || 'cash';
        await onExecuteTransaction(customer, {
          type: txType,
          paymentMethod: method,
          amount: proposal.amount,
          description:
            proposal.description ||
            (txType === 'debt' ? 'ثبت بدهی با تأیید مدیر' : 'ثبت پرداخت با تأیید مدیر'),
          date: proposal.date || getTodayISO(),
          idempotencyKey: proposal.idempotencyKey,
        });
        const balanceAfter =
          txType === 'debt'
            ? customer.balance + proposal.amount
            : customer.balance - proposal.amount;
        const eventType: SharedAiEventType =
          txType === 'debt'
            ? 'add_debt'
            : balanceAfter <= 0
              ? 'settle_debt'
              : 'add_payment';
        void publishSharedAiEvent(uid, eventType, {
          customerId: customer.id,
          customerName: customer.name,
          amount: proposal.amount,
          balanceAfter,
          paymentMethod: method,
          description: proposal.description || '',
        });
      } else {
        if (!onExecuteUpdateCustomer) {
          throw new Error('امکان ویرایش مشتری در دسترس نیست.');
        }
        await onExecuteUpdateCustomer(customer, {
          phone: proposal.phone,
          notes: proposal.notes,
        });
        void publishSharedAiEvent(uid, 'update_customer', {
          customerId: customer.id,
          customerName: customer.name,
          phone: proposal.phone ?? customer.phone,
          notes: proposal.notes ?? customer.notes,
        });
      }

      setExecutedKeys((prev) => new Set(prev).add(proposal.idempotencyKey));
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, proposalStatus: 'confirmed' } : m))
      );
    } catch (err) {
      setQaError(err instanceof Error ? err.message : 'ثبت عملیات ناموفق بود.');
    } finally {
      setExecutingKey(null);
    }
  };

  const handleCancelProposal = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, proposalStatus: 'cancelled' } : m))
    );
  };

  const handleDraftSms = async () => {
    if (!selectedDebtor || drafting) return;
    setSmsError(null);
    setCopied(false);
    setDrafting(true);

    try {
      const response = await authenticatedFetch('/api/assistant', {
        method: 'POST',
        body: JSON.stringify({
          appId: 'debtors',
          mode: 'sms',
          shopName,
          shopPhone: shopPhone || '',
          currency,
          tone,
          customer: {
            name: selectedDebtor.name,
            remainingFormatted: formatMoney(selectedDebtor.balance, currency),
            totalDebtFormatted: formatMoney(selectedDebtor.totalDebt, currency),
            totalPaidFormatted: formatMoney(selectedDebtor.totalPaid, currency),
            dueDateJalali: selectedDebtor.dueDate
              ? formatPersianDate(selectedDebtor.dueDate)
              : '',
            isOverdue: Boolean(selectedSnapshot?.isOverdue),
            hasNeverPaid: Boolean(selectedSnapshot?.hasNeverPaid),
            daysSinceOldestDebt: selectedSnapshot?.daysSinceOldestDebt ?? null,
          },
        }),
      });
      const data = (await response.json()) as { text?: string; error?: string };
      if (!response.ok || !data.text) {
        setSmsError(data.error || 'خطا در تولید متن پیامک.');
        return;
      }
      setSmsDraft(data.text);
      setCopied(false);
      setConfirmSmsOpen(false);
    } catch {
      setSmsError('خطا در ارتباط با سرور دستیار هوشمند.');
    } finally {
      setDrafting(false);
    }
  };

  const handleCopySms = async () => {
    if (!smsDraft.trim()) return;
    const ok = await copyTextToClipboard(smsDraft);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const formatRateFa = (rate: number) => `${new Intl.NumberFormat('fa-IR').format(rate)}×`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-end sm:justify-start bg-slate-950/28 dark:bg-slate-950/50 backdrop-blur-sm p-0 sm:p-5 animate-glass-fade no-print"
      onClick={() => {
        stopAudio();
        if (recording) stopRecording();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="دستیار هوشمند"
    >
      <div
        className="w-full sm:w-[420px] h-[86vh] sm:h-[610px] max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl glass-sheet p-4 sm:p-5 pb-safe animate-glass-pop overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-900/10 dark:border-white/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-emerald-500/18 border border-emerald-500/35 flex items-center justify-center text-emerald-800 dark:text-emerald-200 shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                دستیار هوشمند و صوتی فارسی
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                {sharedAiContext?.mrfifaSummary?.trim()
                  ? 'بدهکاران و MRFIFA متصل · تأیید اجباری'
                  : 'همگام‌سازی زنده با MRFIFA فعال · تأیید اجباری'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopAudio();
              if (recording) stopRecording();
              onClose();
            }}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl glass-btn shrink-0"
            aria-label="بستن دستیار"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-900/8 dark:bg-white/8 border border-white/45 dark:border-white/12 mt-3 shrink-0">
          <button
            type="button"
            onClick={() => setTab('qa')}
            className={`min-h-[36px] rounded-xl text-xs font-semibold glass-nav-item ${
              tab === 'qa' ? 'glass-nav-item-active' : ''
            }`}
          >
            پرسش و تحلیل
          </button>
          <button
            type="button"
            onClick={() => setTab('sms')}
            className={`min-h-[36px] rounded-xl text-xs font-semibold glass-nav-item ${
              tab === 'sms' ? 'glass-nav-item-active' : ''
            }`}
          >
            پیامک‌نویس هوشمند
          </button>
        </div>

        {tab === 'qa' ? (
          <div className="flex-1 min-h-0 flex flex-col mt-3 gap-2.5">
            {txLoading && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5 px-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>در حال خواندن سابقه بدهی‌ها و پرداخت‌ها...</span>
              </p>
            )}

            {sharedAiContext?.mrfifaSummary?.trim() && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] text-emerald-900 dark:text-emerald-200 leading-relaxed shrink-0">
                <span className="font-bold">خلاصه MRFIFA: </span>
                <span>{sharedAiContext.mrfifaSummary}</span>
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pl-1">
              {messages.length === 0 && (
                <div className="space-y-2.5 py-2">
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    به فارسی معمولی تایپ کنید یا با دکمه میکروفون صحبت کنید (متن قبل از ارسال قابل ویرایش است):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_PROMPTS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => void handleAsk(p)}
                        className="text-right px-3 py-1.5 rounded-xl glass-btn text-xs font-medium leading-snug"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg) => {
                const isSpeaking = speakingMessageId === msg.id;
                const isLoadingAudio = loadingAudioId === msg.id;
                const prop = msg.proposal;
                const matchedId = prop
                  ? overrideCustomerIds[prop.idempotencyKey] || prop.customerId || ''
                  : '';

                return (
                  <div key={msg.id} className="space-y-2">
                    <div
                      className={`rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words ${
                        msg.role === 'user'
                          ? 'bg-emerald-600/85 text-white mr-6 border border-emerald-300/35'
                          : 'bg-white/45 dark:bg-white/8 text-slate-900 dark:text-slate-100 ml-3 border border-white/60 dark:border-white/14'
                      }`}
                    >
                      {msg.text}

                      {/* Voice Playback Controls on assistant messages */}
                      {msg.role === 'assistant' && (
                        <div className="mt-2 pt-2 border-t border-slate-900/8 dark:border-white/10 flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            disabled={isLoadingAudio}
                            onClick={() => void playSpeech(msg.id, msg.text)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/45 dark:bg-white/10 hover:bg-white/70 dark:hover:bg-white/16 border border-white/60 dark:border-white/15 text-[11px] font-semibold text-slate-800 dark:text-slate-100 transition-colors"
                          >
                            {isLoadingAudio ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : isSpeaking ? (
                              <VolumeX className="w-3 h-3 text-rose-600 dark:text-rose-300" />
                            ) : (
                              <Volume2 className="w-3 h-3 text-emerald-700 dark:text-emerald-300" />
                            )}
                            <span>
                              {isLoadingAudio
                                ? 'آماده‌سازی...'
                                : isSpeaking
                                  ? 'قطع صدا'
                                  : 'پخش صوتی'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={cyclePlaybackRate}
                            title="تغییر سرعت خواندن"
                            className="px-2 py-1 rounded-lg bg-white/35 dark:bg-white/6 border border-white/55 dark:border-white/12 text-[11px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums"
                          >
                            سرعت {formatRateFa(playbackRate)}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Explicit Confirmation Card for Proposed Financial/Customer Actions */}
                    {prop && msg.proposalStatus === 'pending' && (
                      <div className="rounded-2xl border border-amber-400/55 bg-amber-500/12 dark:bg-amber-500/14 p-3.5 space-y-2.5 text-xs">
                        <div className="flex items-center gap-1.5 font-bold text-amber-950 dark:text-amber-200">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>
                            تأیید پیش از اجرا:{' '}
                            {prop.actionType === 'add_debt'
                              ? 'ثبت بدهی جدید'
                              : prop.actionType === 'add_payment'
                                ? 'ثبت پرداخت جدید'
                                : 'ویرایش اطلاعات مشتری'}
                          </span>
                        </div>

                        {!prop.customerId && (
                          <div className="space-y-1">
                            <span className="text-[11px] text-amber-900 dark:text-amber-200 font-medium">
                              مشتری «{prop.customerName}» دقیقاً مطابقت نداشت؛ انتخاب کنید:
                            </span>
                            <GlassSelect<string>
                              value={matchedId}
                              onChange={(id) =>
                                setOverrideCustomerIds((prev) => ({
                                  ...prev,
                                  [prop.idempotencyKey]: id,
                                }))
                              }
                              ariaLabel="انتخاب مشتری"
                              options={customers.map((c) => ({
                                value: c.id,
                                label: c.name,
                                sublabel: `مانده: ${formatMoney(c.balance, currency)}`,
                              }))}
                            />
                          </div>
                        )}

                        <div className="space-y-1 text-slate-800 dark:text-slate-100 leading-relaxed">
                          <p>
                            مشتری: <strong>{customers.find((c) => c.id === matchedId)?.name || prop.customerName}</strong>
                          </p>
                          {(prop.actionType === 'add_debt' || prop.actionType === 'add_payment') &&
                            prop.amount && (
                              <p className="tabular-nums">
                                مبلغ: <strong>{formatMoney(prop.amount, currency)}</strong>
                                {prop.actionType === 'add_payment' && (
                                  <> · روش: {getPaymentMethodLabel(prop.paymentMethod || 'cash')}</>
                                )}
                              </p>
                            )}
                          {prop.description && <p>توضیح: {prop.description}</p>}
                          {prop.phone && (
                            <p>
                              شماره جدید: <strong dir="ltr">{prop.phone}</strong>
                            </p>
                          )}
                          {prop.notes && <p>یادداشت جدید: {prop.notes}</p>}
                        </div>

                        {prop.duplicateWarning && (
                          <p className="rounded-xl bg-rose-500/15 border border-rose-400/45 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800 dark:text-rose-200">
                            {prop.duplicateWarning}
                          </p>
                        )}

                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            disabled={!matchedId || executingKey === prop.idempotencyKey}
                            onClick={() => void handleConfirmProposal(msg.id, prop)}
                            className="min-h-[38px] rounded-xl glass-btn-primary text-xs font-bold disabled:opacity-50"
                          >
                            {executingKey === prop.idempotencyKey
                              ? 'در حال ثبت...'
                              : 'تأیید و ثبت'}
                          </button>
                          <button
                            type="button"
                            disabled={executingKey === prop.idempotencyKey}
                            onClick={() => handleCancelProposal(msg.id)}
                            className="min-h-[38px] rounded-xl glass-btn text-xs font-semibold"
                          >
                            انصراف
                          </button>
                        </div>
                      </div>
                    )}

                    {prop && msg.proposalStatus === 'confirmed' && (
                      <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 px-2 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>این عملیات با تأیید شما ثبت شد.</span>
                      </p>
                    )}

                    {prop && msg.proposalStatus === 'cancelled' && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 px-2">
                        عملیات لغو شد و هیچ تغییری ثبت نگردید.
                      </p>
                    )}
                  </div>
                );
              })}

              {asking && (
                <div className="rounded-2xl px-3.5 py-2.5 text-xs bg-white/35 dark:bg-white/6 text-slate-700 dark:text-slate-200 ml-12 inline-flex items-center gap-2 border border-white/50 dark:border-white/12">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>در حال بررسی حساب‌ها...</span>
                </div>
              )}
            </div>

            {(qaError || voiceError) && (
              <p className="rounded-xl border border-red-300/70 dark:border-red-500/40 bg-red-500/12 px-3 py-2 text-xs text-red-800 dark:text-red-200 shrink-0 leading-relaxed">
                {qaError || voiceError}
              </p>
            )}

            {(recording || transcribing) && (
              <div className="rounded-xl bg-emerald-500/14 border border-emerald-500/35 px-3 py-1.5 text-[11px] font-semibold text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2 shrink-0 tabular-nums">
                <span className="flex items-center gap-2">
                  {recording ? (
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                  ) : (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>
                    {recording
                      ? `در حال شنیدن صدای فارسی (${new Intl.NumberFormat('fa-IR').format(recordingSeconds)} ثانیه)...`
                      : 'در حال تبدیل گفتار فارسی به متن...'}
                  </span>
                </span>
                {recording && (
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="underline font-bold"
                  >
                    پایان ضبط
                  </button>
                )}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAsk(question);
              }}
              className="flex items-center gap-2 pt-2 border-t border-slate-900/10 dark:border-white/10 shrink-0"
            >
              <button
                type="button"
                disabled={asking || transcribing}
                onClick={handleMicToggle}
                className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl shrink-0 transition-all ${
                  recording
                    ? 'glass-btn-danger animate-pulse'
                    : 'glass-btn text-emerald-800 dark:text-emerald-300'
                }`}
                aria-label={recording ? 'توقف ضبط صدا' : 'ضبط سؤال صوتی فارسی'}
                title={recording ? 'توقف ضبط صدا' : 'پرسیدن سؤال با صدا (fa-IR)'}
              >
                {recording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-4 h-4" />}
              </button>

              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="سؤال یا دستور فارسی (قابل ویرایش)..."
                disabled={asking || recording}
                className="flex-1 min-h-[42px] rounded-xl glass-input px-3 py-2 text-xs sm:text-sm placeholder:text-slate-500"
              />

              <button
                type="submit"
                disabled={asking || recording || transcribing || !question.trim()}
                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl glass-btn-primary disabled:opacity-50 shrink-0"
                aria-label="ارسال سؤال"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto mt-3 space-y-3.5 pl-0.5">
            {debtors.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-600 dark:text-slate-300">
                در حال حاضر هیچ مشتری بدهکاری وجود ندارد.
              </p>
            ) : (
              <>
                <div className="space-y-1.5 relative z-30">
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    انتخاب مشتری بدهکار
                  </span>
                  <GlassSelect<string>
                    value={selectedDebtor?.id || ''}
                    onChange={(id) => {
                      setSelectedDebtorId(id);
                      setSmsDraft('');
                      setSmsError(null);
                      setCopied(false);
                      setConfirmSmsOpen(false);
                    }}
                    ariaLabel="انتخاب مشتری بدهکار"
                    options={debtors.map((d) => ({
                      value: d.id,
                      label: d.name,
                      sublabel: `مانده: ${formatMoney(d.balance, currency)}`,
                    }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    لحن پیامک
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-900/8 dark:bg-white/8 border border-white/45 dark:border-white/12">
                    {TONE_OPTIONS.map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setTone(t.key)}
                        className={`min-h-[34px] rounded-xl text-[11px] font-semibold glass-nav-item ${
                          tone === t.key ? 'glass-nav-item-active' : ''
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={drafting || !selectedDebtor}
                  onClick={() => void handleDraftSms()}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl glass-btn-primary disabled:opacity-50 text-xs sm:text-sm font-medium"
                >
                  {drafting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{drafting ? 'در حال نگارش...' : 'پیشنهاد متن پیامک'}</span>
                </button>

                {smsError && (
                  <p className="rounded-xl border border-red-300/70 dark:border-red-500/40 bg-red-500/12 px-3 py-2 text-xs text-red-800 dark:text-red-200 leading-relaxed">
                    {smsError}
                  </p>
                )}

                {smsDraft && (
                  <div className="space-y-2.5 pt-1">
                    <textarea
                      rows={5}
                      value={smsDraft}
                      onChange={(e) => {
                        setSmsDraft(e.target.value);
                        setCopied(false);
                        setConfirmSmsOpen(false);
                      }}
                      className="w-full rounded-2xl glass-input px-3.5 py-2.5 text-sm leading-relaxed"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopySms()}
                        className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl glass-btn-primary text-xs font-semibold"
                      >
                        {copied ? (
                          <Check className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{copied ? 'متن پیامک کپی شد' : 'کپی متن پیامک'}</span>
                      </button>
                      {selectedDebtor?.phone.trim() ? (
                        <button
                          type="button"
                          onClick={() => setConfirmSmsOpen((prev) => !prev)}
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl glass-btn text-xs font-semibold"
                        >
                          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                          <span>ارسال در پیامک</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl glass-btn text-xs font-semibold opacity-50 cursor-not-allowed"
                        >
                          شماره ثبت نشده
                        </button>
                      )}
                    </div>
                    {confirmSmsOpen && selectedDebtor?.phone.trim() && (
                      <div className="rounded-2xl border border-amber-400/50 bg-amber-500/12 p-3 space-y-2 text-xs">
                        <p className="font-semibold text-amber-950 dark:text-amber-100 leading-relaxed">
                          آیا می‌خواهید برنامه پیامک گوشی باز شود؟
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <a
                            href={buildSmsHref(selectedDebtor.phone, smsDraft)}
                            onClick={() => setConfirmSmsOpen(false)}
                            className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl glass-btn-primary text-xs font-semibold"
                          >
                            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                            <span>بله، باز شود</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => setConfirmSmsOpen(false)}
                            className="min-h-[38px] rounded-xl glass-btn text-xs font-semibold"
                          >
                            انصراف
                          </button>
                        </div>
                      </div>
                    )}
                    {copied && (
                      <p className="text-xs font-semibold text-center text-emerald-800 dark:text-emerald-300">
                        متن پیامک کپی شد
                      </p>
                    )}
                    <p className="text-[11px] text-center text-slate-600 dark:text-slate-300 leading-relaxed">
                      متن پیامک بدون باز کردن خودکار برنامه پیامک کپی می‌شود. باز کردن اپ پیامک فقط با تأیید شما انجام می‌شود.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const AssistantDrawer: React.FC<Props & { onClose: () => void }> = (props) => (
  <AssistantPanelContent {...props} />
);
