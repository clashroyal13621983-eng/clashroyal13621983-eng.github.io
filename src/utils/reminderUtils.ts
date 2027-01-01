import type { BankCardInfo, CurrencyUnit, Customer, ReminderSettings, ReminderTone } from '../types';
import { LIMITS } from '../types';
import { formatMoney, formatPersianDate, toLatinDigits } from './format';

const CARD_SETTINGS_CACHE_PREFIX = 'daftar-hesab-reminder-cards-';

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: false,
  daysAfterDue: 3,
  repeatEveryDays: 7,
  minBalance: 0,
  tone: 'due',
  customTemplate: '',
  cardNumber: '',
  bankCards: [],
  defaultCardId: '',
};

export const REMINDER_TONE_OPTIONS: { key: ReminderTone; label: string }[] = [
  { key: 'friendly', label: 'دوستانه' },
  { key: 'due', label: 'سررسید' },
  { key: 'formal', label: 'رسمی' },
];

export const REMINDER_TOKENS: { token: string; label: string }[] = [
  { token: '{name}', label: 'نام مشتری' },
  { token: '{amount}', label: 'مبلغ مانده' },
  { token: '{dueDate}', label: 'تاریخ سررسید' },
  { token: '{{delay}}', label: 'مدت دیرکرد' },
  { token: '{{cardNumber}}', label: 'شماره کارت' },
  { token: '{shopName}', label: 'نام مغازه' },
  { token: '{shopPhone}', label: 'تلفن مغازه' },
];

/** Sanitizes and formats a bank card number as XXXX-XXXX-XXXX-XXXX using ASCII digits. */
export function sanitizeCardNumber(raw: string): string {
  const digits = toLatinDigits(raw || '').replace(/[^0-9]/g, '').slice(0, 16);
  if (!digits) return '';
  return digits.replace(/(.{4})(?=.)/g, '$1-').slice(0, LIMITS.CARD_NUMBER_MAX);
}

export function normalizeBankCards(raw?: unknown): BankCardInfo[] {
  if (!Array.isArray(raw)) return [];
  const out: BankCardInfo[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= LIMITS.MAX_BANK_CARDS) break;
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<BankCardInfo>;
    const number = sanitizeCardNumber(typeof obj.number === 'string' ? obj.number : '');
    if (!number) continue;
    const rawId = typeof obj.id === 'string' ? obj.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) : '';
    const id = rawId && !seen.has(rawId) ? rawId : `card_${out.length + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, LIMITS.CARD_LABEL_MAX) : '';
    out.push({ id, label, number });
  }
  return out;
}

export function resolveDefaultCardNumber(
  settings?: Pick<ReminderSettings, 'cardNumber' | 'bankCards' | 'defaultCardId'> | null
): string {
  if (!settings) return '';
  const cards = normalizeBankCards(settings.bankCards);
  if (cards.length > 0) {
    const picked = cards.find((c) => c.id === settings.defaultCardId) || cards[0];
    return picked.number;
  }
  return sanitizeCardNumber(settings.cardNumber || '');
}

export function normalizeReminderSettings(
  raw?: Partial<ReminderSettings> | null
): ReminderSettings {
  const tone: ReminderTone =
    raw?.tone === 'friendly' || raw?.tone === 'formal' ? raw.tone : 'due';
  const daysAfterDue = Math.min(180, Math.max(0, Math.round(Number(raw?.daysAfterDue ?? 3))));
  const repeatEveryDays = Math.min(90, Math.max(1, Math.round(Number(raw?.repeatEveryDays ?? 7))));
  const minBalance = Math.max(0, Math.round(Number(raw?.minBalance ?? 0)));

  const bankCards = normalizeBankCards(raw?.bankCards);
  const directCard = sanitizeCardNumber(typeof raw?.cardNumber === 'string' ? raw.cardNumber : '');
  const validDefaultId =
    bankCards.length > 0
      ? bankCards.some((c) => c.id === raw?.defaultCardId)
        ? String(raw?.defaultCardId)
        : bankCards[0].id
      : '';
  const cardNumber =
    bankCards.length > 0
      ? bankCards.find((c) => c.id === validDefaultId)?.number || bankCards[0].number
      : directCard;

  return {
    enabled: Boolean(raw?.enabled),
    daysAfterDue: Number.isFinite(daysAfterDue) ? daysAfterDue : 3,
    repeatEveryDays: Number.isFinite(repeatEveryDays) ? repeatEveryDays : 7,
    minBalance: Number.isFinite(minBalance) ? minBalance : 0,
    tone,
    customTemplate: typeof raw?.customTemplate === 'string' ? raw.customTemplate.slice(0, 500) : '',
    cardNumber,
    bankCards,
    defaultCardId: validDefaultId,
  };
}

export interface CachedCardSettings {
  cardNumber: string;
  bankCards: BankCardInfo[];
  defaultCardId: string;
}

export function loadCachedCardSettings(uid?: string | null): CachedCardSettings | null {
  try {
    const key = `${CARD_SETTINGS_CACHE_PREFIX}${uid || 'default'}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Partial<CachedCardSettings>;
    const normalized = normalizeReminderSettings({
      cardNumber: obj.cardNumber,
      bankCards: obj.bankCards,
      defaultCardId: obj.defaultCardId,
    });
    if (!normalized.cardNumber && (!normalized.bankCards || normalized.bankCards.length === 0)) {
      return null;
    }
    return {
      cardNumber: normalized.cardNumber || '',
      bankCards: normalized.bankCards || [],
      defaultCardId: normalized.defaultCardId || '',
    };
  } catch {
    return null;
  }
}

export function saveCachedCardSettings(
  uid: string | null | undefined,
  settings: Pick<ReminderSettings, 'cardNumber' | 'bankCards' | 'defaultCardId'>
): void {
  try {
    const key = `${CARD_SETTINGS_CACHE_PREFIX}${uid || 'default'}`;
    const bankCards = normalizeBankCards(settings.bankCards);
    const defaultCardId =
      bankCards.length > 0
        ? bankCards.some((c) => c.id === settings.defaultCardId)
          ? String(settings.defaultCardId)
          : bankCards[0].id
        : '';
    const cardNumber =
      bankCards.length > 0
        ? bankCards.find((c) => c.id === defaultCardId)?.number || bankCards[0].number
        : sanitizeCardNumber(settings.cardNumber || '');
    window.localStorage.setItem(
      key,
      JSON.stringify({ cardNumber, bankCards, defaultCardId })
    );
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
}

function parseISODateUTC(iso: string): number | null {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Positive number = days passed since `iso` up to `todayISO`. */
export function getDaysDiff(iso: string, todayISO: string): number | null {
  const start = parseISODateUTC(iso);
  const end = parseISODateUTC(todayISO);
  if (start === null || end === null) return null;
  return Math.floor((end - start) / 86_400_000);
}

/** Returns a human-readable Persian duration like "۱۰ روز" or "۰ روز". */
export function formatOverdueDuration(dueDateISO: string | undefined, todayISO: string): string {
  if (!dueDateISO) return 'ثبت نشده';
  const diff = getDaysDiff(dueDateISO, todayISO);
  if (diff === null) return 'ثبت نشده';
  const safeDays = Math.max(0, diff);
  return `${new Intl.NumberFormat('fa-IR').format(safeDays)} روز`;
}

export interface EligibleReminder {
  customer: Customer;
  daysOverdue: number;
  daysSinceLastReminder: number | null;
}

export function getEligibleReminderCustomers(
  customers: Customer[],
  settings: ReminderSettings,
  todayISO: string
): EligibleReminder[] {
  if (!settings.enabled) return [];

  const list: EligibleReminder[] = [];
  for (const c of customers) {
    if (c.balance <= 0) continue;
    if (settings.minBalance > 0 && c.balance < settings.minBalance) continue;
    if (!c.dueDate) continue;

    const daysOverdue = getDaysDiff(c.dueDate, todayISO);
    if (daysOverdue === null || daysOverdue < settings.daysAfterDue) continue;

    let daysSinceLastReminder: number | null = null;
    if (c.lastRemindedDate) {
      daysSinceLastReminder = getDaysDiff(c.lastRemindedDate, todayISO);
      if (daysSinceLastReminder !== null && daysSinceLastReminder < settings.repeatEveryDays) {
        continue;
      }
    }

    list.push({ customer: c, daysOverdue, daysSinceLastReminder });
  }

  return list.sort((a, b) => {
    if (b.daysOverdue !== a.daysOverdue) return b.daysOverdue - a.daysOverdue;
    return b.customer.balance - a.customer.balance;
  });
}

export function buildBuiltinReminderText(
  tone: ReminderTone,
  customer: Customer,
  shopName: string,
  shopPhone: string | undefined,
  currency: CurrencyUnit,
  options?: {
    todayISO?: string;
    cardNumber?: string;
  }
): string {
  const title = shopName.trim() || 'مغازه';
  const amountText = formatMoney(customer.balance, currency);
  const dueText = customer.dueDate ? formatPersianDate(customer.dueDate) : '';
  const diff = customer.dueDate && options?.todayISO ? getDaysDiff(customer.dueDate, options.todayISO) : null;
  const delayText = diff !== null && diff > 0 ? `${new Intl.NumberFormat('fa-IR').format(diff)} روز` : '';
  const cleanCard = sanitizeCardNumber(options?.cardNumber || '');
  const cardLine = cleanCard ? `\nشماره کارت جهت واریز: ${cleanCard}` : '';
  const phoneLine = shopPhone?.trim() ? `\nتلفن: ${shopPhone.trim()}` : '';

  switch (tone) {
    case 'friendly':
      return `سلام ${customer.name} عزیز،\nیادآوری دوستانه از طرف ${title}:\nمانده حساب شما ${amountText} است.${
        dueText
          ? `\nموعد تسویه: ${dueText}${delayText ? ` (${delayText} گذشته)` : ''}`
          : ''
      }${cardLine}\nممنون از همراهی شما.${phoneLine}`;
    case 'due':
      return `سلام ${customer.name} عزیز،\nمبلغ ${amountText} ${
        dueText
          ? delayText
            ? `از تاریخ ${dueText} تا امروز ${delayText} است که پرداخت نشده.`
            : `با سررسید ${dueText} از حساب شما باقی مانده است.`
          : 'از حساب شما نیاز به تسویه دارد.'
      }${cardLine}\nسپاس از شما، ${title}.${phoneLine}`;
    case 'formal':
      return `مشتری گرامی ${customer.name}\nمانده بدهی حساب شما در ${title} مبلغ ${amountText} می‌باشد.${
        dueText
          ? `\nتاریخ سررسید: ${dueText}${delayText ? ` (مدت دیرکرد: ${delayText})` : ''}`
          : ''
      }${cardLine}\nلطفاً جهت تسویه اقدام فرمایید.${phoneLine}`;
  }
}

export function renderReminderMessage(
  customer: Customer,
  settings: ReminderSettings,
  shopName: string,
  shopPhone: string | undefined,
  currency: CurrencyUnit,
  todayISO: string,
  overrideCardNumber?: string
): string {
  const effectiveCard =
    overrideCardNumber !== undefined
      ? sanitizeCardNumber(overrideCardNumber)
      : resolveDefaultCardNumber(settings);

  const template = settings.customTemplate.trim();
  if (!template) {
    return buildBuiltinReminderText(settings.tone, customer, shopName, shopPhone, currency, {
      todayISO,
      cardNumber: effectiveCard,
    });
  }

  const title = shopName.trim() || 'مغازه';
  const amountText = formatMoney(customer.balance, currency);
  const dueText = customer.dueDate ? formatPersianDate(customer.dueDate) : 'ثبت نشده';
  const diff = customer.dueDate ? getDaysDiff(customer.dueDate, todayISO) : null;
  const overdueNumText =
    diff !== null && diff > 0 ? new Intl.NumberFormat('fa-IR').format(diff) : '۰';
  const delayText = formatOverdueDuration(customer.dueDate, todayISO);
  const phoneText = shopPhone?.trim() || '';

  return template
    .replaceAll('{{delay}}', delayText)
    .replaceAll('{{overdueDays}}', delayText)
    .replaceAll('{delay}', delayText)
    .replaceAll('{overdueDays}', delayText)
    .replaceAll('{daysOverdue}', overdueNumText)
    .replaceAll('{{cardNumber}}', effectiveCard || 'ثبت نشده')
    .replaceAll('{{bankCard}}', effectiveCard || 'ثبت نشده')
    .replaceAll('{cardNumber}', effectiveCard || 'ثبت نشده')
    .replaceAll('{bankCard}', effectiveCard || 'ثبت نشده')
    .replaceAll('{{name}}', customer.name)
    .replaceAll('{name}', customer.name)
    .replaceAll('{{amount}}', amountText)
    .replaceAll('{amount}', amountText)
    .replaceAll('{{dueDate}}', dueText)
    .replaceAll('{dueDate}', dueText)
    .replaceAll('{{shopName}}', title)
    .replaceAll('{shopName}', title)
    .replaceAll('{{shopPhone}}', phoneText)
    .replaceAll('{shopPhone}', phoneText);
}
