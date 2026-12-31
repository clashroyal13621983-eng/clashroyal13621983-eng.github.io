import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coffee,
  Copy,
  CreditCard,
  Gift,
  Loader2,
  MessageCircle,
  Percent,
  Printer,
  ReceiptText,
  Split,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  PAYMENT_METHOD_OPTIONS,
  SCHEMA_LIMITS,
  formatCardNumber,
  getCardShortLabel,
  getPaymentMethodLabel,
  type CustomerRecord,
  type PaymentMethod,
  type ShopSettings,
  type StationState,
} from '../types/gamenet';
import {
  formatDurationHMS,
  formatToman,
  getJalaliStamp,
  toEnglishDigits,
} from '../utils/jalali';
import { buildWhatsAppShareUrl, copyTextSafely } from '../utils/messaging';
import { dispatchToPosTerminal } from '../utils/posTerminal';
import { getHourlyRate } from './ConsoleCard';

export interface CheckoutRequest {
  station: StationState;
  method: PaymentMethod | 'debt' | 'pos_debt';
  liveAmount: number;
  elapsedSeconds: number;
  coAmount?: number;
  coElapsedSeconds?: number;
}

export interface CheckoutLoyaltyPayload {
  discountAmount?: number;
  redeemedFreeHour?: boolean;
  customerId?: string | null;
  saveNewCustomer?: boolean;
  customerPhone?: string;
  addToCreditAccount?: boolean;
}

export interface SplitPaymentParams extends CheckoutLoyaltyPayload {
  station: StationState;
  cashAmount: number;
  posAmount: number;
  cardToCardAmount: number;
  debtAmount: number;
  elapsedSeconds: number;
  posRef: string;
  cardId?: string;
  cardLabel?: string;
  adjustmentAmount?: number;
  note: string;
  firstName: string;
  lastName: string;
  phone: string;
}

interface CheckoutModalProps {
  request: CheckoutRequest | null;
  settings: ShopSettings;
  customers?: CustomerRecord[];
  onClose: () => void;
  onConfirmPayment: (
    params: {
      station: StationState;
      method: PaymentMethod;
      finalAmount: number;
      elapsedSeconds: number;
      posRef: string;
      cardId?: string;
      cardLabel?: string;
      adjustmentAmount?: number;
      note: string;
    } & CheckoutLoyaltyPayload,
  ) => Promise<void>;
  onConfirmDebtor: (
    params: {
      station: StationState;
      firstName: string;
      lastName: string;
      phone: string;
      amount: number;
      elapsedSeconds?: number;
      note: string;
    } & CheckoutLoyaltyPayload,
  ) => Promise<void>;
  onConfirmSplitPayment?: (params: SplitPaymentParams) => Promise<void>;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  request,
  settings,
  customers = [],
  onClose,
  onConfirmPayment,
  onConfirmDebtor,
  onConfirmSplitPayment,
}) => {
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>('cash');
  const [isSplit, setIsSplit] = useState<boolean>(false);
  const [splitCash, setSplitCash] = useState<string>('0');
  const [splitPos, setSplitPos] = useState<string>('0');
  const [splitCard, setSplitCard] = useState<string>('0');
  const [splitDebt, setSplitDebt] = useState<string>('0');
  const [finalAmount, setFinalAmount] = useState<string>('0');
  const [showDiscount, setShowDiscount] = useState<boolean>(false);
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>('amount');
  const [discountInput, setDiscountInput] = useState<string>('');
  const [redeemFreeHour, setRedeemFreeHour] = useState<boolean>(false);
  const [saveNewCustomer, setSaveNewCustomer] = useState<boolean>(false);
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [addToCreditAccount, setAddToCreditAccount] = useState<boolean>(true);
  const [posRef, setPosRef] = useState<string>('');
  const [selectedCardId, setSelectedCardId] = useState<string>('');
  const [roundToFullHour, setRoundToFullHour] = useState<boolean>(false);
  const [manualAdjAmount, setManualAdjAmount] = useState<number>(0);
  const [customAdjInput, setCustomAdjInput] = useState<string>('');
  const [customAdjSign, setCustomAdjSign] = useState<1 | -1>(1);
  const [posMessage, setPosMessage] = useState<string>('');
  const [posLoading, setPosLoading] = useState<boolean>(false);
  const [note, setNote] = useState<string>('');
  const [firstName, setFirstName] = useState<string>('');
  const [lastName, setLastName] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [showReceipt, setShowReceipt] = useState<boolean>(false);
  const [copiedReceipt, setCopiedReceipt] = useState<boolean>(false);

  const customersRef = useRef<CustomerRecord[]>(customers);
  customersRef.current = customers;
  const settingsRef = useRef<ShopSettings>(settings);
  settingsRef.current = settings;

  const loyaltyTargetHours = Math.max(
    SCHEMA_LIMITS.LOYALTY_HOURS_MIN,
    Math.min(
      SCHEMA_LIMITS.LOYALTY_HOURS_MAX,
      Math.round(Number(settings.loyaltyHoursTarget) || 10),
    ),
  );
  const loyaltyTargetMinutes = loyaltyTargetHours * 60;

  useEffect(() => {
    if (!request) return;
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [request, submitting, onClose]);

  useEffect(() => {
    if (!request) return;
    setSelectedMethod(
      request.method === 'pos' || request.method === 'card_to_card' || request.method === 'pos_debt'
        ? request.method === 'pos_debt'
          ? 'pos'
          : request.method
        : 'cash',
    );
    setIsSplit(request.method === 'pos_debt');
    setSplitCash('0');
    setSplitPos('0');
    setSplitCard('0');
    setSplitDebt('0');

    const latestSettings = settingsRef.current;
    const coAmt = Math.max(0, Number.isFinite(Number(request.coAmount)) ? Number(request.coAmount) : 0);
    const coSecs = Math.max(0, Number.isFinite(Number(request.coElapsedSeconds)) ? Math.floor(Number(request.coElapsedSeconds)) : 0);
    const safeLiveAmt = Math.max(0, Number.isFinite(Number(request.liveAmount)) ? Number(request.liveAmount) : 0);
    const buffetAmt = Math.max(0, Number(request.station.buffetAmount) || 0);
    const extraRoundsCount = Math.max(
      0,
      Math.floor(Number(request.station.extraRounds) || 0),
    );
    const extraRoundUnit = Math.max(0, Number(latestSettings.extraRoundPrice) || 0);
    const extraRoundsAmt = extraRoundsCount * extraRoundUnit;
    const prepaidAmt = Math.max(
      0,
      Math.round(Number(request.station.prepaidAmount) || 0),
    );
    const subtotal = Math.max(
      0,
      Math.round(safeLiveAmt + coAmt + buffetAmt + extraRoundsAmt),
    );

    const rawCustomer = (request.station.customerName || '').trim();
    const matched = rawCustomer
      ? customersRef.current.find(
          (c) => c.name.trim().toLowerCase() === rawCustomer.toLowerCase(),
        )
      : undefined;

    const targetMins =
      Math.max(
        SCHEMA_LIMITS.LOYALTY_HOURS_MIN,
        Math.min(
          SCHEMA_LIMITS.LOYALTY_HOURS_MAX,
          Math.round(Number(latestSettings.loyaltyHoursTarget) || 10),
        ),
      ) * 60;
    const hasFreeHour = matched ? matched.loyaltyMinutes >= targetMins : false;
    const vipPct = matched
      ? Math.max(0, Math.min(100, Math.round(matched.defaultDiscountPercent || 0)))
      : 0;

    const initialStationAdj = Math.round(Number(request.station.manualAdjustment) || 0);
    setRoundToFullHour(false);
    setManualAdjAmount(initialStationAdj);
    setCustomAdjInput('');
    setCustomAdjSign(1);
    const cards = latestSettings.bankCards || [];
    setSelectedCardId(request.station.prepaidCardId || cards[0]?.id || '');

    setRedeemFreeHour(false);
    let initialNet = Math.max(0, subtotal - prepaidAmt + initialStationAdj);
    if (vipPct > 0) {
      setDiscountType('percent');
      setDiscountInput(String(vipPct));
      setShowDiscount(true);
      const vipDiscount = Math.round((subtotal * vipPct) / 100);
      initialNet = Math.max(0, subtotal - vipDiscount - prepaidAmt + initialStationAdj);
      setFinalAmount(String(initialNet));
    } else {
      setDiscountType('amount');
      setDiscountInput('');
      setShowDiscount(hasFreeHour);
      setFinalAmount(String(initialNet));
    }

    if (request.method === 'pos_debt') {
      const halfPos = Math.floor(initialNet / 2);
      setSplitCash('0');
      setSplitCard('0');
      setSplitPos(String(halfPos));
      setSplitDebt(String(Math.max(0, initialNet - halfPos)));
    }

    setSaveNewCustomer(false);
    setCustomerPhone(matched?.phone || '');
    setAddToCreditAccount(true);
    setPosRef('');
    setPosMessage('');
    const coName = request.station.coPlayer?.customerName?.trim();
    const partsNote = [
      rawCustomer,
      coAmt > 0 || coSecs > 0
        ? `هم‌بازی${coName ? ` (${coName})` : ''}: ${formatDurationHMS(coSecs)} (${formatToman(coAmt)} ت)`
        : '',
      extraRoundsAmt > 0
        ? `${extraRoundsCount} دست وقت اضافه (${formatToman(extraRoundsAmt)} ت)`
        : '',
      buffetAmt > 0 && request.station.buffetSummary
        ? `بوفه: ${request.station.buffetSummary}`
        : buffetAmt > 0
          ? `بوفه (${formatToman(buffetAmt)} تومان)`
          : '',
      prepaidAmt > 0
        ? `کسر پیش‌پرداخت: ${formatToman(prepaidAmt)} ت`
        : '',
    ]
      .filter(Boolean)
      .join(' | ');
    setNote(partsNote.slice(0, SCHEMA_LIMITS.TX_NOTE_MAX));
    const parts = rawCustomer.split(/\s+/);
    setFirstName(parts[0] || '');
    setLastName(parts.slice(1).join(' ') || '');
    setPhone(matched?.phone || '');
    setErrorMsg('');
    setPosLoading(false);
    setSubmitting(false);
    setShowReceipt(false);
    setCopiedReceipt(false);
  }, [request]);

  const rawCustomerName = (request?.station.customerName || '').trim();
  const matchedCustomer = useMemo(() => {
    if (!rawCustomerName) return null;
    const target = rawCustomerName.toLowerCase();
    return (
      customers.find((c) => c.name.trim().toLowerCase() === target) || null
    );
  }, [customers, rawCustomerName]);

  if (!request) return null;

  const isDebt = request.method === 'debt';
  const activeMethod: PaymentMethod = selectedMethod;
  const splitEnabled = !isDebt && isSplit && Boolean(onConfirmSplitPayment);
  const coAmt = Math.max(0, Number(request.coAmount) || 0);
  const coSecs = Math.max(0, Number(request.coElapsedSeconds) || 0);
  const buffetAmt = Math.max(0, Number(request.station.buffetAmount) || 0);
  const extraCount = Math.max(
    0,
    Math.floor(Number(request.station.extraRounds) || 0),
  );
  const extraUnit = Math.max(0, Number(settings.extraRoundPrice) || 0);
  const extraAmt = extraCount * extraUnit;
  const prepaidAmt = Math.max(
    0,
    Math.round(Number(request.station.prepaidAmount) || 0),
  );
  const bankCards = settings.bankCards || [];
  const selectedCard =
    bankCards.find((c) => c.id === selectedCardId) || bankCards[0] || null;
  const safeRequestLive = Math.max(
    0,
    Number.isFinite(Number(request.liveAmount)) ? Number(request.liveAmount) : 0,
  );
  const safeRequestElapsed = Math.max(
    0,
    Number.isFinite(Number(request.elapsedSeconds))
      ? Math.floor(Number(request.elapsedSeconds))
      : 0,
  );
  const elapsedMinutes = safeRequestElapsed / 60;
  const isInHourRoundingWindow = elapsedMinutes >= 48 && elapsedMinutes <= 51;
  const freeHourValue = Math.max(
    0,
    Math.round(getHourlyRate(request.station.controllers, settings)),
  );
  const effectiveLiveAmount =
    roundToFullHour && isInHourRoundingWindow
      ? Math.max(safeRequestLive, freeHourValue)
      : safeRequestLive;
  const baseSubtotal = Math.max(
    0,
    Math.round(effectiveLiveAmount + coAmt + buffetAmt + extraAmt),
  );
  const hasBreakdown =
    coAmt > 0 ||
    coSecs > 0 ||
    buffetAmt > 0 ||
    extraAmt > 0 ||
    prepaidAmt > 0 ||
    manualAdjAmount !== 0 ||
    roundToFullHour;

  const freeHoursAvailable = matchedCustomer
    ? Math.floor((matchedCustomer.loyaltyMinutes || 0) / loyaltyTargetMinutes)
    : 0;
  const loyaltyRemainderMinutes = matchedCustomer
    ? (matchedCustomer.loyaltyMinutes || 0) % loyaltyTargetMinutes
    : 0;

  const computeDiscountBreakdown = (
    useFree: boolean,
    dType: 'amount' | 'percent',
    dInput: string,
    subOverride?: number,
    adjOverride?: number,
  ) => {
    const sub = subOverride ?? baseSubtotal;
    const adj = adjOverride ?? manualAdjAmount;
    const freeDisc = useFree ? Math.min(sub, freeHourValue) : 0;
    const afterFree = Math.max(0, sub - freeDisc);
    const rawNum = Number(toEnglishDigits(dInput).replace(/[^\d]/g, '')) || 0;
    const manualDisc =
      dType === 'percent'
        ? Math.round((afterFree * Math.min(100, rawNum)) / 100)
        : Math.min(afterFree, rawNum);
    const totalDisc = Math.min(sub, freeDisc + manualDisc);
    return {
      freeDisc,
      manualDisc,
      totalDisc,
      net: Math.max(
        0,
        Math.min(SCHEMA_LIMITS.MAX_AMOUNT, sub - totalDisc - prepaidAmt + adj),
      ),
    };
  };

  const discountBreakdown = computeDiscountBreakdown(
    redeemFreeHour,
    discountType,
    discountInput,
  );
  const totalDiscount = discountBreakdown.totalDisc;

  const recalcFinalAmount = (
    useFree: boolean,
    dType: 'amount' | 'percent',
    dInput: string,
    subOverride?: number,
    adjOverride?: number,
  ) => {
    const next = computeDiscountBreakdown(useFree, dType, dInput, subOverride, adjOverride);
    setFinalAmount(String(next.net));
  };

  const parseMoney = (val: string) =>
    Math.max(
      0,
      Math.min(
        SCHEMA_LIMITS.MAX_AMOUNT,
        Number(toEnglishDigits(val).replace(/[^\d]/g, '')) || 0,
      ),
    );

  const parsedAmount = parseMoney(finalAmount);
  const cashLeg = parseMoney(splitCash);
  const posLeg = parseMoney(splitPos);
  const cardLeg = parseMoney(splitCard);
  const debtLeg = parseMoney(splitDebt);
  const splitSum = cashLeg + posLeg + cardLeg + debtLeg;
  const splitRemaining = parsedAmount - splitSum;

  const stamp = getJalaliStamp(new Date());

  const getSelectedCardPayload = (needsCard: boolean) =>
    needsCard && selectedCard
      ? {
          cardId: selectedCard.id,
          cardLabel: getCardShortLabel(selectedCard),
        }
      : {};

  const buildNoteWithAdjustments = (baseNote: string): string => {
    const tags: string[] = [];
    if (roundToFullHour && isInHourRoundingWindow) {
      tags.push('رند زمان به ۱ ساعت');
    }
    if (manualAdjAmount !== 0) {
      tags.push(
        `تعدیل دستی: ${manualAdjAmount > 0 ? '+' : '−'}${formatToman(Math.abs(manualAdjAmount))} ت`,
      );
    }
    const merged = [baseNote.trim(), ...tags].filter(Boolean).join(' | ');
    return merged.slice(0, SCHEMA_LIMITS.TX_NOTE_MAX);
  };

  const buildLoyaltyPayload = (): CheckoutLoyaltyPayload => ({
    discountAmount: totalDiscount,
    redeemedFreeHour: redeemFreeHour && freeHoursAvailable > 0,
    customerId: matchedCustomer?.id ?? null,
    saveNewCustomer: !matchedCustomer && Boolean(rawCustomerName) && saveNewCustomer,
    customerPhone: toEnglishDigits(customerPhone || phone)
      .trim()
      .slice(0, SCHEMA_LIMITS.PHONE_MAX),
    addToCreditAccount,
  });

  const buildReceiptText = (): string => {
    const lines = [
      `فاکتور گیم‌نت MRFIFA GAME — دستگاه ${request.station.stationNumber}`,
      `تاریخ: ${stamp.jalaliDate} — ساعت: ${stamp.jalaliTime}`,
      rawCustomerName ? `مشتری: ${rawCustomerName}` : '',
      `نفر اول (${request.station.controllers} دسته / ${formatDurationHMS(request.elapsedSeconds)}${roundToFullHour && isInHourRoundingWindow ? ' · رند به ۱ ساعت' : ''}): ${formatToman(effectiveLiveAmount)} تومان`,
      coAmt > 0 || coSecs > 0
        ? `وقت نفر دوم / هم‌بازی (${formatDurationHMS(coSecs)}): ${formatToman(coAmt)} تومان`
        : '',
      extraAmt > 0
        ? `وقت اضافه (${extraCount} دست): ${formatToman(extraAmt)} تومان`
        : '',
      buffetAmt > 0
        ? `بوفه${request.station.buffetSummary ? ` (${request.station.buffetSummary})` : ''}: ${formatToman(buffetAmt)} تومان`
        : '',
      redeemFreeHour && discountBreakdown.freeDisc > 0
        ? `امتیاز ۱ ساعت رایگان باشگاه مشتریان: -${formatToman(discountBreakdown.freeDisc)} تومان`
        : '',
      discountBreakdown.manualDisc > 0
        ? `تخفیف${discountType === 'percent' ? ` (${discountInput}%)` : ''}: -${formatToman(discountBreakdown.manualDisc)} تومان`
        : '',
      prepaidAmt > 0
        ? `پیش‌پرداخت ثبت‌شده قبل شروع: -${formatToman(prepaidAmt)} تومان`
        : '',
      manualAdjAmount !== 0
        ? `تعدیل / گرد کردن دستی: ${manualAdjAmount > 0 ? '+' : '−'}${formatToman(Math.abs(manualAdjAmount))} تومان`
        : '',
      isDebt
        ? 'روش تسویه: ثبت در دفتر بدهکاران'
        : splitEnabled
          ? 'روش تسویه: پرداخت ترکیبی'
          : `روش تسویه: ${getPaymentMethodLabel(activeMethod)}`,
      splitEnabled && cashLeg > 0 ? `  - نقدی: ${formatToman(cashLeg)} تومان` : '',
      splitEnabled && posLeg > 0 ? `  - پوز کارت: ${formatToman(posLeg)} تومان` : '',
      splitEnabled && cardLeg > 0
        ? `  - کارت به کارت: ${formatToman(cardLeg)} تومان`
        : '',
      splitEnabled && debtLeg > 0 ? `  - بدهکار: ${formatToman(debtLeg)} تومان` : '',
      ((!isDebt && !splitEnabled && activeMethod === 'card_to_card') ||
        (splitEnabled && cardLeg > 0)) &&
      selectedCard
        ? `کارت مقصد: ${getCardShortLabel(selectedCard)}`
        : '',
      posRef.trim() ? `شماره پیگیری / کارت: ${posRef.trim()}` : '',
      `مبلغ نهایی قابل پرداخت: ${formatToman(parsedAmount)} تومان`,
    ].filter(Boolean);
    return lines.join('\n');
  };

  const handleCopyReceipt = async () => {
    const ok = await copyTextSafely(buildReceiptText());
    if (ok) {
      setCopiedReceipt(true);
      window.setTimeout(() => setCopiedReceipt(false), 2000);
    }
  };

  const handleTriggerPos = async () => {
    setPosLoading(true);
    setPosMessage('');
    const res = await dispatchToPosTerminal({
      mode: settings.posMode,
      endpoint: settings.posEndpoint,
      amountToman: parsedAmount,
      stationNumber: request.station.stationNumber,
    });
    setPosLoading(false);
    setPosMessage(res.message);
    if (res.posRef) {
      setPosRef(res.posRef);
    }
    if (res.success && !res.requiresManualConfirm) {
      setSubmitting(true);
      try {
        await onConfirmPayment({
          station: request.station,
          method: 'pos',
          finalAmount: parsedAmount,
          elapsedSeconds: safeRequestElapsed,
          posRef: res.posRef,
          adjustmentAmount: manualAdjAmount || undefined,
          note: buildNoteWithAdjustments(note),
          ...buildLoyaltyPayload(),
        });
      } catch (err) {
        console.error('POS checkout confirmation failed:', err);
        setErrorMsg('خطا در ثبت تسویه حساب پوز. لطفاً دوباره تلاش کنید.');
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleToggleSplit = () => {
    setErrorMsg('');
    if (!isSplit) {
      setSplitCash(activeMethod === 'cash' ? String(parsedAmount) : '0');
      setSplitPos(activeMethod === 'pos' ? String(parsedAmount) : '0');
      setSplitCard(activeMethod === 'card_to_card' ? String(parsedAmount) : '0');
      setSplitDebt('0');
      setIsSplit(true);
    } else {
      setIsSplit(false);
    }
  };

  const applyMixedPreset = (secondLeg: 'pos' | 'card' | 'pos_debt') => {
    setErrorMsg('');
    if (secondLeg === 'pos_debt') {
      const halfPos = Math.floor(parsedAmount / 2);
      const remainder = Math.max(0, parsedAmount - halfPos);
      setSplitCash('0');
      setSplitCard('0');
      setSplitPos(String(halfPos));
      setSplitDebt(String(remainder));
      setIsSplit(true);
      return;
    }
    const halfCash = Math.floor(parsedAmount / 2);
    const remainder = Math.max(0, parsedAmount - halfCash);
    setSplitCash(String(halfCash));
    setSplitPos(secondLeg === 'pos' ? String(remainder) : '0');
    setSplitCard(secondLeg === 'card' ? String(remainder) : '0');
    setSplitDebt('0');
    setIsSplit(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');
    const loyaltyPayload = buildLoyaltyPayload();
    const finalNote = buildNoteWithAdjustments(note);

    if (isDebt) {
      if (!firstName.trim()) {
        setErrorMsg('نام مشتری/بدهکار را وارد کنید.');
        return;
      }
      const cleanPhone = toEnglishDigits(phone).trim();
      setSubmitting(true);
      try {
        await onConfirmDebtor({
          station: request.station,
          firstName: firstName.trim().slice(0, SCHEMA_LIMITS.FIRST_NAME_MAX),
          lastName: lastName.trim().slice(0, SCHEMA_LIMITS.LAST_NAME_MAX),
          phone: cleanPhone.slice(0, SCHEMA_LIMITS.PHONE_MAX),
          amount: parsedAmount,
          elapsedSeconds: safeRequestElapsed,
          note: finalNote.slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
          ...loyaltyPayload,
        });
      } catch (err) {
        console.error('Debtor checkout failed:', err);
        setErrorMsg('خطا در ثبت بدهکار.');
        setSubmitting(false);
      }
      return;
    }

    if (splitEnabled && onConfirmSplitPayment && parsedAmount > 0) {
      if (splitRemaining !== 0) {
        setErrorMsg(
          splitRemaining > 0
            ? `مبلغ ${formatToman(splitRemaining)} تومان هنوز تقسیم نشده است.`
            : `جمع مبالغ ${formatToman(Math.abs(splitRemaining))} تومان بیشتر از مبلغ نهایی است.`,
        );
        return;
      }
      if (debtLeg > 0 && !firstName.trim()) {
        setErrorMsg('برای بخش بدهکار، نام را وارد کنید.');
        return;
      }
      setSubmitting(true);
      try {
        await onConfirmSplitPayment({
          station: request.station,
          cashAmount: cashLeg,
          posAmount: posLeg,
          cardToCardAmount: cardLeg,
          debtAmount: debtLeg,
          elapsedSeconds: safeRequestElapsed,
          posRef:
            posLeg > 0 || cardLeg > 0
              ? toEnglishDigits(posRef).trim().slice(0, SCHEMA_LIMITS.POS_REF_MAX)
              : '',
          ...getSelectedCardPayload(cardLeg > 0),
          adjustmentAmount: manualAdjAmount || undefined,
          note: finalNote,
          firstName: firstName.trim().slice(0, SCHEMA_LIMITS.FIRST_NAME_MAX),
          lastName: lastName.trim().slice(0, SCHEMA_LIMITS.LAST_NAME_MAX),
          phone: toEnglishDigits(phone).trim().slice(0, SCHEMA_LIMITS.PHONE_MAX),
          ...loyaltyPayload,
        });
      } catch (err) {
        console.error('Split checkout failed:', err);
        setErrorMsg('خطا در ثبت پرداخت ترکیبی.');
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      await onConfirmPayment({
        station: request.station,
        method: activeMethod,
        finalAmount: parsedAmount,
        elapsedSeconds: safeRequestElapsed,
        posRef:
          activeMethod === 'pos' || activeMethod === 'card_to_card'
            ? toEnglishDigits(posRef).trim().slice(0, SCHEMA_LIMITS.POS_REF_MAX)
            : '',
        ...getSelectedCardPayload(activeMethod === 'card_to_card'),
        adjustmentAmount: manualAdjAmount || undefined,
        note: finalNote,
        ...loyaltyPayload,
      });
    } catch (err) {
      console.error('Payment checkout failed:', err);
      setErrorMsg('خطا در ثبت تسویه حساب.');
      setSubmitting(false);
    }
  };

  const title = isDebt
    ? `ثبت بدهکار — دستگاه ${request.station.stationNumber}`
    : splitEnabled
      ? `پرداخت ترکیبی — دستگاه ${request.station.stationNumber}`
      : activeMethod === 'pos'
        ? `تسویه پوز کارت — دستگاه ${request.station.stationNumber}`
        : activeMethod === 'card_to_card'
          ? `تسویه کارت به کارت — دستگاه ${request.station.stationNumber}`
          : `تسویه نقدی — دستگاه ${request.station.stationNumber}`;

  const renderMethodIcon = (method: PaymentMethod, className: string) => {
    if (method === 'pos') return <CreditCard className={className} />;
    if (method === 'card_to_card') return <ArrowLeftRight className={className} />;
    return <Wallet className={className} />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-white/90 dark:bg-[#101826]/92 backdrop-blur-xl border border-slate-200 dark:border-white/15 rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200/80 dark:border-white/10 sticky top-0 bg-white/95 dark:bg-[#101826]/95 backdrop-blur-xl z-10">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-sm sm:text-base min-w-0">
            {isDebt ? (
              <UserPlus className="w-5 h-5 text-amber-500 dark:text-amber-400 shrink-0" />
            ) : activeMethod === 'pos' ? (
              <CreditCard className="w-5 h-5 text-sky-500 dark:text-sky-400 shrink-0" />
            ) : (
              renderMethodIcon(
                activeMethod,
                'w-5 h-5 text-emerald-500 dark:text-emerald-400 shrink-0',
              )
            )}
            <span className="truncate">{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          {/* Session Summary Strip */}
          <div className="grid grid-cols-3 gap-2 bg-slate-100/85 dark:bg-black/35 border border-slate-300/70 dark:border-white/10 rounded-xl p-3 text-xs">
            <div>
              <div className="text-slate-500 dark:text-slate-400">مدت بازی نفر اول</div>
              <div className="font-digits font-semibold text-slate-900 dark:text-white mt-0.5">
                {formatDurationHMS(request.elapsedSeconds)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">تعداد دسته</div>
              <div className="font-digits font-semibold text-slate-900 dark:text-white mt-0.5">
                {request.station.controllers} دسته
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">تاریخ شمسی</div>
              <div className="font-digits font-semibold text-slate-900 dark:text-white mt-0.5">
                {stamp.jalaliDate}
              </div>
            </div>
          </div>

          {hasBreakdown ? (
            <div className="rounded-xl bg-amber-500/15 dark:bg-amber-500/10 border border-amber-400/35 p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                <span>
                  هزینه نفر اول (<span className="font-digits">{formatDurationHMS(request.elapsedSeconds)}</span>
                  {roundToFullHour && isInHourRoundingWindow ? ' · رند ۱ ساعت' : ''}):
                </span>
                <span className="font-digits font-bold">
                  {formatToman(effectiveLiveAmount)} تومان
                </span>
              </div>
              {coAmt > 0 || coSecs > 0 ? (
                <div className="flex items-center justify-between gap-2 text-cyan-800 dark:text-cyan-300">
                  <span className="inline-flex items-center gap-1 truncate">
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      نفر دوم / هم‌بازی (<span className="font-digits">{formatDurationHMS(coSecs)}</span>):
                    </span>
                  </span>
                  <span className="font-digits font-bold shrink-0">
                    +{formatToman(coAmt)} تومان
                  </span>
                </div>
              ) : null}
              {extraAmt > 0 ? (
                <div className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-300">
                  <span className="truncate">
                    دست وقت اضافه (<span className="font-digits">{extraCount}</span> دست ×{' '}
                    <span className="font-digits">{formatToman(extraUnit)}</span>):
                  </span>
                  <span className="font-digits font-bold shrink-0">
                    +{formatToman(extraAmt)} تومان
                  </span>
                </div>
              ) : null}
              {buffetAmt > 0 ? (
                <div className="flex items-center justify-between gap-2 text-amber-800 dark:text-amber-300">
                  <span className="inline-flex items-center gap-1 truncate">
                    <Coffee className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      بوفه ({request.station.buffetSummary || 'سفارش دستگاه'}):
                    </span>
                  </span>
                  <span className="font-digits font-bold shrink-0">
                    +{formatToman(buffetAmt)} تومان
                  </span>
                </div>
              ) : null}
              {prepaidAmt > 0 ? (
                <div className="flex items-center justify-between gap-2 text-sky-800 dark:text-sky-300 pt-1 border-t border-amber-400/25">
                  <span>کسر پیش‌پرداخت قبلی (ثبت‌شده قبل شروع):</span>
                  <span className="font-digits font-bold shrink-0">
                    -{formatToman(prepaidAmt)} تومان
                  </span>
                </div>
              ) : null}
              {manualAdjAmount > 0 ? (
                <div className="flex items-center justify-between gap-2 text-violet-800 dark:text-violet-300">
                  <span>تعدیل / گرد کردن دستی:</span>
                  <span className="font-digits font-bold shrink-0">
                    +{formatToman(manualAdjAmount)} تومان
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}

          {isInHourRoundingWindow ? (
            <button
              type="button"
              onClick={() => {
                const next = !roundToFullHour;
                setRoundToFullHour(next);
                const nextLive = next
                  ? Math.max(request.liveAmount, freeHourValue)
                  : request.liveAmount;
                const nextSub = Math.max(
                  0,
                  Math.round(nextLive + coAmt + buffetAmt + extraAmt),
                );
                recalcFinalAmount(
                  redeemFreeHour,
                  discountType,
                  discountInput,
                  nextSub,
                  manualAdjAmount,
                );
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                roundToFullHour
                  ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                  : 'bg-amber-500/12 hover:bg-amber-500/22 border-amber-500/40 text-amber-800 dark:text-amber-200'
              }`}
            >
              <span>
                {roundToFullHour
                  ? 'لغو گرد کردن به ۱ ساعت کامل'
                  : 'گرد کردن زمان (۴۸ تا ۵۱ دقیقه) به ۱ ساعت کامل'}
              </span>
              <span className="font-digits shrink-0">
                {formatToman(freeHourValue)} ت
              </span>
            </button>
          ) : null}

          {/* Compact Collapsible Discount & Loyalty Row */}
          <div className="rounded-xl border border-slate-300/75 dark:border-white/10 bg-slate-100/70 dark:bg-white/[0.03] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowDiscount((v) => !v)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                {freeHoursAvailable > 0 ? (
                  <Gift className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                ) : (
                  <Percent className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                <span className="truncate">
                  تخفیف / امتیاز مشتری
                  {matchedCustomer ? ` (${matchedCustomer.name})` : ''}
                </span>
                {freeHoursAvailable > 0 ? (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold font-digits shrink-0">
                    {freeHoursAvailable} ساعت رایگان
                  </span>
                ) : totalDiscount > 0 ? (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold font-digits shrink-0">
                    -{formatToman(totalDiscount)} ت
                  </span>
                ) : null}
              </span>
              {showDiscount ? (
                <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
            </button>

            {showDiscount ? (
              <div className="px-3 pb-3 pt-1.5 border-t border-slate-200/80 dark:border-white/10 space-y-2.5 text-xs">
                {matchedCustomer ? (
                  <div className="rounded-lg bg-emerald-500/10 dark:bg-emerald-950/30 border border-emerald-500/25 p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-800 dark:text-emerald-300">
                        <Award className="w-3.5 h-3.5" />
                        <span>عضو باشگاه مشتریان</span>
                      </span>
                      <span className="font-digits text-slate-600 dark:text-slate-300">
                        امتیاز: {(loyaltyRemainderMinutes / 60).toFixed(1)} از {loyaltyTargetHours} ساعت
                      </span>
                    </div>
                    {freeHoursAvailable > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          const next = !redeemFreeHour;
                          setRedeemFreeHour(next);
                          recalcFinalAmount(next, discountType, discountInput);
                        }}
                        className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                          redeemFreeHour
                            ? 'bg-amber-500 text-slate-950 border-amber-400'
                            : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 border-amber-500/40'
                        }`}
                      >
                        <Gift className="w-3.5 h-3.5" />
                        <span>
                          {redeemFreeHour
                            ? `لغو ۱ ساعت رایگان (-${formatToman(discountBreakdown.freeDisc)} ت)`
                            : `اعمال ۱ ساعت رایگان (-${formatToman(Math.min(baseSubtotal, freeHourValue))} ت)`}
                        </span>
                      </button>
                    ) : null}
                  </div>
                ) : rawCustomerName ? (
                  <div className="space-y-1.5">
                    <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveNewCustomer}
                        onChange={(e) => setSaveNewCustomer(e.target.checked)}
                        className="rounded border-slate-400 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>ذخیره «{rawCustomerName}» در مشتریان ثابت (ثبت امتیاز)</span>
                    </label>
                    {saveNewCustomer ? (
                      <input
                        type="tel"
                        maxLength={SCHEMA_LIMITS.PHONE_MAX}
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(toEnglishDigits(e.target.value))}
                        placeholder="شماره تماس (اختیاری)"
                        className="w-full bg-white dark:bg-black/45 border border-slate-300 dark:border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] font-digits text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                      />
                    ) : null}
                  </div>
                ) : null}

                <div className="flex items-center gap-1.5">
                  <div className="grid grid-cols-2 p-0.5 rounded-lg bg-slate-200/80 dark:bg-black/40 border border-slate-300/75 dark:border-white/10 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountType('amount');
                        recalcFinalAmount(redeemFreeHour, 'amount', discountInput);
                      }}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        discountType === 'amount'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      تومان
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountType('percent');
                        const capped = String(
                          Math.min(
                            100,
                            Number(toEnglishDigits(discountInput).replace(/[^\d]/g, '')) || 0,
                          ) || '',
                        );
                        setDiscountInput(capped);
                        recalcFinalAmount(redeemFreeHour, 'percent', capped);
                      }}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        discountType === 'percent'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      درصد %
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={discountInput}
                    onChange={(e) => {
                      const raw = toEnglishDigits(e.target.value).replace(/[^\d]/g, '');
                      const next =
                        discountType === 'percent' && raw
                          ? String(Math.min(100, Number(raw)))
                          : raw;
                      setDiscountInput(next);
                      recalcFinalAmount(redeemFreeHour, discountType, next);
                    }}
                    placeholder={discountType === 'percent' ? 'مثلاً 10' : 'مبلغ تخفیف'}
                    className="flex-1 min-w-0 bg-white dark:bg-black/45 border border-slate-300 dark:border-white/15 rounded-lg px-2.5 py-1.5 text-xs font-digits text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                  {totalDiscount > 0 ? (
                    <span className="text-[11px] font-digits font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                      -{formatToman(totalDiscount)}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          {/* Payment Method Selector (1. نقدی | 2. پوز کارت | 3. کارت به کارت) */}
          {!isDebt ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  روش پرداخت
                </span>
                {onConfirmSplitPayment ? (
                  <button
                    type="button"
                    onClick={handleToggleSplit}
                    style={
                      splitEnabled
                        ? ({ '--chip-glow': 'rgba(16, 185, 129, 0.55)' } as React.CSSProperties)
                        : undefined
                    }
                    className={`pay-chip inline-flex items-center gap-1 px-2.5 py-1 border text-[11px] font-bold cursor-pointer ${
                      splitEnabled
                        ? 'pay-chip-active bg-emerald-600/20 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                        : 'bg-slate-100/80 dark:bg-white/5 border-slate-300/75 dark:border-white/12 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Split className="w-3 h-3" />
                    <span>{splitEnabled ? 'بازگشت به پرداخت تکی' : 'پرداخت ترکیبی'}</span>
                  </button>
                ) : null}
              </div>

              {onConfirmSplitPayment ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyMixedPreset('pos')}
                    className="pay-chip py-1.5 px-2.5 bg-sky-500/12 hover:bg-sky-500/22 border border-sky-500/35 text-[10.5px] font-bold text-sky-800 dark:text-sky-200 cursor-pointer truncate"
                  >
                    نصف نقد + نصف پوز
                  </button>
                  <button
                    type="button"
                    onClick={() => applyMixedPreset('card')}
                    className="pay-chip py-1.5 px-2.5 bg-violet-500/12 hover:bg-violet-500/22 border border-violet-500/35 text-[10.5px] font-bold text-violet-800 dark:text-violet-200 cursor-pointer truncate"
                  >
                    نصف نقد + نصف کارت
                  </button>
                  <button
                    type="button"
                    onClick={() => applyMixedPreset('pos_debt')}
                    className="pay-chip py-1.5 px-2.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-[10.5px] font-bold text-amber-800 dark:text-amber-200 cursor-pointer truncate"
                  >
                    پوز کارت + بدهکار
                  </button>
                </div>
              ) : null}

              {!splitEnabled ? (
                <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="روش پرداخت">
                  {PAYMENT_METHOD_OPTIONS.map((opt) => {
                    const isActive = activeMethod === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={isActive}
                        onClick={() => {
                          setSelectedMethod(opt.id);
                          setPosMessage('');
                        }}
                        style={
                          isActive
                            ? ({ '--chip-glow': 'rgba(16, 185, 129, 0.58)' } as React.CSSProperties)
                            : undefined
                        }
                        className={`pay-chip min-w-0 inline-flex items-center justify-center gap-1.5 py-2.5 px-2.5 border text-xs font-bold cursor-pointer ${
                          isActive
                            ? 'pay-chip-active bg-emerald-600/20 dark:bg-emerald-500/22 border-emerald-600 dark:border-emerald-400 text-emerald-800 dark:text-emerald-100 ring-1 ring-emerald-500/40'
                            : 'bg-slate-100/80 dark:bg-white/5 border-slate-300/80 dark:border-white/12 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10'
                        }`}
                      >
                        {renderMethodIcon(opt.id, 'w-3.5 h-3.5 shrink-0')}
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl bg-emerald-500/10 dark:bg-emerald-950/25 border border-emerald-500/35 p-3 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        {
                          key: 'cash',
                          label: 'نقدی',
                          value: splitCash,
                          num: cashLeg,
                          setter: setSplitCash,
                        },
                        {
                          key: 'pos',
                          label: 'پوز کارت',
                          value: splitPos,
                          num: posLeg,
                          setter: setSplitPos,
                        },
                        {
                          key: 'card',
                          label: 'کارت به کارت',
                          value: splitCard,
                          num: cardLeg,
                          setter: setSplitCard,
                        },
                        {
                          key: 'debt',
                          label: 'بدهکار (نسیه)',
                          value: splitDebt,
                          num: debtLeg,
                          setter: setSplitDebt,
                        },
                      ] as const
                    ).map((field) => (
                      <div key={field.key} className="space-y-1">
                        <div className="flex items-center justify-between gap-1 text-[11px]">
                          <span className="text-slate-700 dark:text-slate-200 font-semibold">
                            {field.label}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              field.setter(String(Math.max(0, field.num + splitRemaining)))
                            }
                            className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                          >
                            باقیمانده
                          </button>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={field.value}
                          onChange={(e) => {
                            const cleaned = toEnglishDigits(e.target.value).replace(/[^\d]/g, '');
                            field.setter(cleaned);
                            const v = parseMoney(cleaned);
                            if (cashLeg === 0 && cardLeg === 0) {
                              if (field.key === 'pos') {
                                setSplitDebt(String(Math.max(0, parsedAmount - v)));
                              } else if (field.key === 'debt') {
                                setSplitPos(String(Math.max(0, parsedAmount - v)));
                              }
                            }
                          }}
                          className="w-full bg-white dark:bg-black/50 border border-slate-300 dark:border-white/15 rounded-lg px-2.5 py-1.5 text-xs font-digits font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    ))}
                  </div>
                  <div
                    className={`flex items-center justify-between text-[11px] font-bold px-2.5 py-1.5 rounded-lg border ${
                      splitRemaining === 0
                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
                        : splitRemaining > 0
                          ? 'bg-amber-500/15 border-amber-500/35 text-amber-800 dark:text-amber-200'
                          : 'bg-rose-500/15 border-rose-500/35 text-rose-800 dark:text-rose-200'
                    }`}
                  >
                    <span>
                      {splitRemaining === 0
                        ? 'تراز شد — آماده ثبت'
                        : splitRemaining > 0
                          ? 'مانده برای تقسیم:'
                          : 'مبلغ اضافی:'}
                    </span>
                    <span className="font-digits">
                      {formatToman(Math.abs(splitRemaining))} تومان
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {/* Editable Final Amount + Up/Down Rounding Controls */}
          <div className="space-y-2">
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                مبلغ نهایی (تومان)
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={finalAmount}
                onChange={(e) => setFinalAmount(toEnglishDigits(e.target.value))}
                className="w-full bg-white dark:bg-black/45 border border-slate-300 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-lg font-digits font-bold text-emerald-700 dark:text-emerald-400 focus:outline-none focus:border-emerald-500"
              />
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                معادل <span className="font-digits">{formatToman(parsedAmount * 10)}</span> ریال
              </span>
            </label>

            {/* Unlimited Free-form Add / Subtract Adjustment */}
            <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/75 dark:border-white/10 p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  گرد کردن / افزودن یا کسر دستی (بدون محدودیت):
                </span>
                <div className="inline-flex items-center gap-1 rounded-lg bg-slate-200/80 dark:bg-black/40 p-0.5">
                  <button
                    type="button"
                    onClick={() => setCustomAdjSign(1)}
                    className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                      customAdjSign === 1
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    + افزودن
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomAdjSign(-1)}
                    className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                      customAdjSign === -1
                        ? 'bg-rose-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    − کسر
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="مبلغ دلخواه به تومان (مثلاً 3500 یا 15000)"
                  value={customAdjInput}
                  onChange={(e) =>
                    setCustomAdjInput(toEnglishDigits(e.target.value).replace(/[^\d]/g, ''))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const delta = parseMoney(customAdjInput) * customAdjSign;
                      if (delta !== 0) {
                        const nextFinal = Math.max(
                          0,
                          Math.min(SCHEMA_LIMITS.MAX_AMOUNT, parsedAmount + delta),
                        );
                        setManualAdjAmount((prev) => prev + delta);
                        setFinalAmount(String(nextFinal));
                        if (isSplit && cashLeg === 0 && cardLeg === 0) {
                          const halfPos = Math.floor(nextFinal / 2);
                          setSplitPos(String(halfPos));
                          setSplitDebt(String(Math.max(0, nextFinal - halfPos)));
                        }
                        setCustomAdjInput('');
                      }
                    }
                  }}
                  className="flex-1 min-w-0 bg-white dark:bg-black/45 border border-slate-300 dark:border-white/15 rounded-lg px-2.5 py-1.5 text-xs font-digits font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  disabled={parseMoney(customAdjInput) <= 0}
                  onClick={() => {
                    const delta = parseMoney(customAdjInput) * customAdjSign;
                    if (delta !== 0) {
                      const nextFinal = Math.max(
                        0,
                        Math.min(SCHEMA_LIMITS.MAX_AMOUNT, parsedAmount + delta),
                      );
                      setManualAdjAmount((prev) => prev + delta);
                      setFinalAmount(String(nextFinal));
                      if (isSplit && cashLeg === 0 && cardLeg === 0) {
                        const halfPos = Math.floor(nextFinal / 2);
                        setSplitPos(String(halfPos));
                        setSplitDebt(String(Math.max(0, nextFinal - halfPos)));
                      }
                      setCustomAdjInput('');
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold text-white transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    customAdjSign === 1
                      ? 'bg-emerald-600 hover:bg-emerald-500'
                      : 'bg-rose-600 hover:bg-rose-500'
                  }`}
                >
                  اعمال
                </button>
              </div>
              {manualAdjAmount !== 0 ? (
                <div
                  className={`flex items-center justify-between text-[11px] rounded-lg px-2.5 py-1 border ${
                    manualAdjAmount > 0
                      ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/25'
                      : 'text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/25'
                  }`}
                >
                  <span>
                    تعدیل دستی اعمال‌شده:{' '}
                    <span className="font-digits font-bold">
                      {manualAdjAmount > 0 ? '+' : '−'}
                      {formatToman(Math.abs(manualAdjAmount))} تومان
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const prevAdj = manualAdjAmount;
                      const nextFinal = Math.max(0, parsedAmount - prevAdj);
                      setManualAdjAmount(0);
                      setFinalAmount(String(nextFinal));
                      if (isSplit && cashLeg === 0 && cardLeg === 0) {
                        const halfPos = Math.floor(nextFinal / 2);
                        setSplitPos(String(halfPos));
                        setSplitDebt(String(Math.max(0, nextFinal - halfPos)));
                      }
                    }}
                    className="font-bold underline cursor-pointer"
                  >
                    بازنشانی
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {/* POS Terminal Bridge Action */}
          {!isDebt && !splitEnabled && activeMethod === 'pos' ? (
            <div className="space-y-3 bg-sky-500/10 dark:bg-sky-950/30 border border-sky-500/30 rounded-xl p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-sky-800 dark:text-sky-200">
                  حالت پوز:{' '}
                  <span className="font-semibold">
                    {settings.posMode === 'local-bridge'
                      ? 'اتصال شبکه PC-POS'
                      : settings.posMode === 'web-serial'
                        ? 'کابل USB / پورت سریال'
                        : 'کارت‌خوان مستقل'}
                  </span>
                </div>
                {settings.posMode !== 'manual' ? (
                  <button
                    type="button"
                    disabled={posLoading}
                    onClick={handleTriggerPos}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {posLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CreditCard className="w-3.5 h-3.5" />
                    )}
                    <span>ارسال مبلغ به کارت‌خوان پوز</span>
                  </button>
                ) : (
                  <span className="text-[11px] font-digits text-sky-700 dark:text-sky-300 font-semibold">
                    {formatToman(parsedAmount * 10)} ریال
                  </span>
                )}
              </div>

              {posMessage ? (
                <p className="text-xs text-sky-700 dark:text-sky-300">{posMessage}</p>
              ) : settings.posMode === 'manual' ? (
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  برای ارسال خودکار مبلغ به کارت‌خوان، از بخش تنظیمات حالت «شبکه PC-POS» یا «کابل USB» را فعال کنید.
                </p>
              ) : null}

              <label className="block">
                <span className="block text-[11px] text-slate-700 dark:text-slate-300 mb-1">
                  شماره پیگیری پوز (اختیاری)
                </span>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.POS_REF_MAX}
                  placeholder="مثلاً 4821"
                  value={posRef}
                  onChange={(e) => setPosRef(toEnglishDigits(e.target.value))}
                  className="w-full bg-white dark:bg-black/45 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 text-xs font-digits text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
              </label>
            </div>
          ) : null}

          {/* Card-to-Card Bank Card Selector & Optional Reference Field */}
          {!isDebt && !splitEnabled && activeMethod === 'card_to_card' ? (
            <div className="space-y-2.5 bg-emerald-500/10 dark:bg-emerald-950/25 border border-emerald-500/35 rounded-xl p-3.5">
              {bankCards.length > 0 ? (
                <label className="block">
                  <span className="block text-xs font-medium text-emerald-800 dark:text-emerald-200 mb-1.5">
                    کارت بانکی مقصد
                  </span>
                  <select
                    value={selectedCard?.id || ''}
                    onChange={(e) => setSelectedCardId(e.target.value)}
                    className="w-full bg-white dark:bg-black/45 border border-emerald-400/50 dark:border-emerald-500/35 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  >
                    {bankCards.map((card) => (
                      <option
                        key={card.id}
                        value={card.id}
                        className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white"
                      >
                        {card.label ? `${card.label} — ` : ''}
                        {formatCardNumber(card.cardNumber)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className="block">
                <span className="block text-xs font-medium text-emerald-800 dark:text-emerald-200 mb-1.5">
                  ۴ رقم آخر کارت یا شماره پیگیری (اختیاری)
                </span>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.POS_REF_MAX}
                  placeholder="مثلاً 4821 یا کد پیگیری انتقال"
                  value={posRef}
                  onChange={(e) => setPosRef(toEnglishDigits(e.target.value))}
                  className="w-full bg-white dark:bg-black/45 border border-emerald-400/50 dark:border-emerald-500/35 rounded-xl px-3 py-2 text-xs font-digits text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </label>
            </div>
          ) : null}

          {/* Split POS / Card-to-Card bank card & optional ref */}
          {splitEnabled && (posLeg > 0 || cardLeg > 0) ? (
            <div className="space-y-2">
              {cardLeg > 0 && bankCards.length > 0 ? (
                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    کارت بانکی مقصد (سهم کارت به کارت)
                  </span>
                  <select
                    value={selectedCard?.id || ''}
                    onChange={(e) => setSelectedCardId(e.target.value)}
                    className="w-full bg-white dark:bg-black/45 border border-slate-300 dark:border-white/15 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  >
                    {bankCards.map((card) => (
                      <option
                        key={card.id}
                        value={card.id}
                        className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white"
                      >
                        {card.label ? `${card.label} — ` : ''}
                        {formatCardNumber(card.cardNumber)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ۴ رقم آخر کارت یا شماره پیگیری (اختیاری)
                </span>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.POS_REF_MAX}
                  placeholder="مثلاً 4821"
                  value={posRef}
                  onChange={(e) => setPosRef(toEnglishDigits(e.target.value))}
                  className="w-full bg-white dark:bg-black/45 border border-slate-300 dark:border-white/15 rounded-xl px-3 py-2 text-xs font-digits text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </label>
            </div>
          ) : null}

          {/* Debtor Extra Fields */}
          {isDebt || (splitEnabled && debtLeg > 0) ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">نام</span>
                  <input
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.FIRST_NAME_MAX}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full bg-white dark:bg-black/45 border border-slate-300 dark:border-white/15 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                    نام خانوادگی (اختیاری)
                  </span>
                  <input
                    type="text"
                    maxLength={SCHEMA_LIMITS.LAST_NAME_MAX}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full bg-white dark:bg-black/45 border border-slate-300 dark:border-white/15 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                </label>
              </div>
              <label className="block">
                <span className="block text-xs text-slate-700 dark:text-slate-300 mb-1">
                  شماره تلفن (اختیاری)
                </span>
                <input
                  type="tel"
                  maxLength={SCHEMA_LIMITS.PHONE_MAX}
                  placeholder="09123456789"
                  value={phone}
                  onChange={(e) => setPhone(toEnglishDigits(e.target.value))}
                  className="w-full bg-white dark:bg-black/45 border border-slate-300 dark:border-white/15 rounded-xl px-3 py-2 text-xs font-digits text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                />
              </label>
              <div className="rounded-xl bg-emerald-500/10 dark:bg-emerald-950/25 border border-emerald-500/30 px-3 py-2 space-y-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-emerald-900 dark:text-emerald-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addToCreditAccount}
                    onChange={(e) => setAddToCreditAccount(e.target.checked)}
                    className="rounded border-emerald-500/60 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>افزودن به حساب اعتباری مشتری</span>
                </label>
                {matchedCustomer ? (
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 pr-5 font-digits">
                    مانده فعلی «{matchedCustomer.name}»:{' '}
                    {(matchedCustomer.accountBalance || 0) < 0 ? (
                      <span className="font-bold text-amber-700 dark:text-amber-300">
                        بدهکار {formatToman(Math.abs(matchedCustomer.accountBalance || 0))} ت
                      </span>
                    ) : (matchedCustomer.accountBalance || 0) > 0 ? (
                      <span className="font-bold text-emerald-700 dark:text-emerald-300">
                        اعتبار +{formatToman(matchedCustomer.accountBalance || 0)} ت
                      </span>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400">تسویه‌شده</span>
                    )}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 pr-5">
                    در صورت نبودن پروفایل، حساب اعتباری به‌طور خودکار ایجاد می‌شود.
                  </div>
                )}
              </div>
            </div>
          ) : null}

          <label className="block">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              توضیحات (اختیاری)
            </span>
            <input
              type="text"
              maxLength={SCHEMA_LIMITS.TX_NOTE_MAX}
              placeholder="یادداشت کوتاه..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full bg-white dark:bg-black/45 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </label>

          {errorMsg ? (
            <div className="text-xs text-red-700 dark:text-red-400 bg-red-500/15 dark:bg-red-950/40 border border-red-500/35 rounded-xl px-3 py-2">
              {errorMsg}
            </div>
          ) : null}

          {/* Printable / Copyable Customer Receipt Drawer */}
          <div className="space-y-2 pt-1 border-t border-slate-200/80 dark:border-white/10">
            <button
              type="button"
              onClick={() => setShowReceipt((v) => !v)}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-100/90 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-300/80 dark:border-white/15 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              <ReceiptText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{showReceipt ? 'بستن خلاصه رسید مشتری' : 'چاپ رسید / خلاصه برای مشتری'}</span>
            </button>

            {showReceipt ? (
              <div className="space-y-2">
                <div
                  id="mrfifa-printable-receipt"
                  className="rounded-xl bg-white dark:bg-black/60 border border-slate-300 dark:border-white/20 p-3.5 text-xs text-slate-900 dark:text-slate-100 space-y-2"
                >
                  <div className="flex items-center justify-between border-b border-dashed border-slate-300 dark:border-white/20 pb-2">
                    <span className="font-black tracking-wide text-sm">MRFIFA GAME</span>
                    <span className="font-digits font-bold text-slate-600 dark:text-slate-300">
                      دستگاه {request.station.stationNumber}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                    <span>تاریخ: <span className="font-digits">{stamp.jalaliDate}</span></span>
                    <span>ساعت: <span className="font-digits">{stamp.jalaliTime}</span></span>
                  </div>
                  {request.station.customerName?.trim() ? (
                    <div className="text-[11px] text-slate-700 dark:text-slate-300">
                      نام مشتری: <span className="font-bold">{request.station.customerName.trim()}</span>
                    </div>
                  ) : null}
                  <div className="border-t border-dashed border-slate-300 dark:border-white/20 pt-2 space-y-1">
                    <div className="flex items-center justify-between">
                      <span>
                        نفر اول (<span className="font-digits">{request.station.controllers}</span> دسته ·{' '}
                        <span className="font-digits">{formatDurationHMS(request.elapsedSeconds)}</span>)
                      </span>
                      <span className="font-digits font-bold">{formatToman(effectiveLiveAmount)} ت</span>
                    </div>
                    {coAmt > 0 || coSecs > 0 ? (
                      <div className="flex items-center justify-between">
                        <span>
                          نفر دوم / هم‌بازی (<span className="font-digits">{formatDurationHMS(coSecs)}</span>)
                        </span>
                        <span className="font-digits font-bold">{formatToman(coAmt)} ت</span>
                      </div>
                    ) : null}
                    {extraAmt > 0 ? (
                      <div className="flex items-center justify-between">
                        <span>
                          وقت اضافه (<span className="font-digits">{extraCount}</span> دست)
                        </span>
                        <span className="font-digits font-bold">{formatToman(extraAmt)} ت</span>
                      </div>
                    ) : null}
                    {buffetAmt > 0 ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          بوفه ({request.station.buffetSummary || 'سفارش'})
                        </span>
                        <span className="font-digits font-bold shrink-0">{formatToman(buffetAmt)} ت</span>
                      </div>
                    ) : null}
                    {redeemFreeHour && discountBreakdown.freeDisc > 0 ? (
                      <div className="flex items-center justify-between text-amber-700 dark:text-amber-300">
                        <span>۱ ساعت رایگان وفاداری</span>
                        <span className="font-digits font-bold">
                          -{formatToman(discountBreakdown.freeDisc)} ت
                        </span>
                      </div>
                    ) : null}
                    {discountBreakdown.manualDisc > 0 ? (
                      <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                        <span>
                          تخفیف{discountType === 'percent' ? ` (${discountInput}%)` : ''}
                        </span>
                        <span className="font-digits font-bold">
                          -{formatToman(discountBreakdown.manualDisc)} ت
                        </span>
                      </div>
                    ) : null}
                    {prepaidAmt > 0 ? (
                      <div className="flex items-center justify-between text-sky-700 dark:text-sky-300">
                        <span>پیش‌پرداخت قبلی</span>
                        <span className="font-digits font-bold">
                          -{formatToman(prepaidAmt)} ت
                        </span>
                      </div>
                    ) : null}
                    {manualAdjAmount > 0 ? (
                      <div className="flex items-center justify-between text-violet-700 dark:text-violet-300">
                        <span>تعدیل / گرد کردن دستی</span>
                        <span className="font-digits font-bold">
                          +{formatToman(manualAdjAmount)} ت
                        </span>
                      </div>
                    ) : null}
                  </div>
                  <div className="border-t border-dashed border-slate-300 dark:border-white/20 pt-2 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">
                        روش پرداخت:{' '}
                        {isDebt
                          ? 'بدهکار'
                          : splitEnabled
                            ? 'ترکیبی'
                            : getPaymentMethodLabel(activeMethod)}
                        {posRef.trim() ? ` (${posRef.trim()})` : ''}
                      </span>
                      <span className="font-digits text-sm font-black text-emerald-700 dark:text-emerald-400">
                        {formatToman(parsedAmount)} تومان
                      </span>
                    </div>
                    {splitEnabled ? (
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300 font-digits">
                        {cashLeg > 0 ? <span>نقدی: {formatToman(cashLeg)} ت</span> : null}
                        {posLeg > 0 ? <span>پوز: {formatToman(posLeg)} ت</span> : null}
                        {cardLeg > 0 ? <span>کارت: {formatToman(cardLeg)} ت</span> : null}
                        {debtLeg > 0 ? <span>بدهکار: {formatToman(debtLeg)} ت</span> : null}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyReceipt}
                    className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/15 text-[11px] font-bold text-slate-800 dark:text-white cursor-pointer"
                  >
                    {copiedReceipt ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate">{copiedReceipt ? 'کپی شد!' : 'کپی رسید'}</span>
                  </button>
                  <a
                    href={buildWhatsAppShareUrl(
                      phone || customerPhone || matchedCustomer?.phone || '',
                      buildReceiptText(),
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold text-white"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">واتساپ</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-[11px] font-bold text-white cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">چاپ</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="submit"
              disabled={submitting || (splitEnabled && parsedAmount > 0 && splitRemaining !== 0)}
              className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold text-white transition-all active:scale-95 cursor-pointer disabled:opacity-60 ${
                isDebt
                  ? 'bg-amber-600 hover:bg-amber-500'
                  : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>
                {isDebt
                  ? 'ثبت در لیست بدهکاران'
                  : splitEnabled
                    ? 'تایید پرداخت ترکیبی'
                    : activeMethod === 'pos'
                      ? 'تایید و ثبت در پوز'
                      : activeMethod === 'card_to_card'
                        ? 'تایید تسویه کارت به کارت'
                        : 'تایید تسویه نقدی'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-200/80 dark:bg-white/5 hover:bg-slate-300 dark:hover:bg-white/10 border border-slate-300 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
            >
              انصراف
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
