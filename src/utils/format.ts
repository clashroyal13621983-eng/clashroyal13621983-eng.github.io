import type { CurrencyUnit, Customer, PaymentMethod } from '../types';

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toLatinDigits(input: string): string {
  let out = input;
  for (let i = 0; i < 10; i++) {
    out = out.replaceAll(PERSIAN_DIGITS[i], String(i));
    out = out.replaceAll(ARABIC_DIGITS[i], String(i));
  }
  return out;
}

export function sanitizePhone(input: string): string {
  return toLatinDigits(input)
    .replace(/[^0-9+\-\s]/g, '')
    .trim()
    .slice(0, 20);
}

export function parseNumericInput(input: string): number {
  const clean = toLatinDigits(input).replace(/[^0-9]/g, '');
  if (!clean) return 0;
  const num = Number(clean);
  return Number.isFinite(num) ? num : 0;
}

export function formatMoney(amount: number, currency?: CurrencyUnit): string {
  const abs = Math.round(Math.abs(amount));
  const formatted = new Intl.NumberFormat('fa-IR').format(abs);
  return currency ? `${formatted} ${currency}` : formatted;
}

export function formatInputWithCommas(raw: string): string {
  const clean = toLatinDigits(raw).replace(/[^0-9]/g, '');
  if (!clean) return '';
  return Number(clean).toLocaleString('en-US');
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatPersianDate(isoDate: string): string {
  if (!isoDate || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(isoDate)) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d, 12, 0, 0);
  if (Number.isNaN(dateObj.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(dateObj);
  } catch {
    return isoDate;
  }
}

export function formatPersianDateTime(dateInput: Date = new Date()): string {
  const dateObj = Number.isNaN(dateInput.getTime()) ? new Date() : dateInput;
  try {
    const datePart = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dateObj);
    const timePart = new Intl.DateTimeFormat('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(dateObj);
    return `${datePart} - ${timePart}`;
  } catch {
    return `${getTodayISO()} ${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}`;
  }
}

export interface JalaliMonthBucket {
  key: string; // e.g. "1405-10"
  shortLabel: string; // e.g. "دی"
  fullLabel: string; // e.g. "دی ۱۴۰۵"
}

export function getJalaliMonthKey(isoDate: string): string | null {
  if (!isoDate || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d, 12, 0, 0);
  if (Number.isNaN(dateObj.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(dateObj);
    const jy = parts.find((p) => p.type === 'year')?.value;
    const jm = parts.find((p) => p.type === 'month')?.value;
    if (!jy || !jm) return null;
    return `${jy}-${jm.padStart(2, '0')}`;
  } catch {
    return `${y}-${String(m).padStart(2, '0')}`;
  }
}

export function buildRecentJalaliMonths(count: number, refDate = new Date()): JalaliMonthBucket[] {
  const seen = new Set<string>();
  const buckets: JalaliMonthBucket[] = [];
  const cursor = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate(), 12, 0, 0);

  // Step backward in safe increments to collect unique Jalali months accurately
  for (let i = 0; i < count * 35 + 40 && buckets.length < count; i++) {
    const iso = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
    const key = getJalaliMonthKey(iso);
    if (key && !seen.has(key)) {
      seen.add(key);
      let shortLabel = key;
      let fullLabel = key;
      try {
        shortLabel = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
          month: 'short',
        }).format(cursor);
        fullLabel = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
          month: 'long',
          year: 'numeric',
        }).format(cursor);
      } catch {
        // Fallback keeps numeric key
      }
      buckets.push({ key, shortLabel, fullLabel });
    }
    cursor.setDate(cursor.getDate() - 10);
  }

  return buckets.reverse();
}

export function formatCompactMoney(amount: number): string {
  const abs = Math.abs(amount);
  const nf = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 });
  if (abs === 0) return '۰';
  if (abs >= 1_000_000_000) return `${nf.format(abs / 1_000_000_000)} م‌ر`;
  if (abs >= 1_000_000) return `${nf.format(abs / 1_000_000)} م`;
  if (abs >= 1_000) return `${nf.format(abs / 1_000)} هـ`;
  return new Intl.NumberFormat('fa-IR').format(Math.round(abs));
}

export function isOverdueCustomer(customer: Customer, todayISO = getTodayISO()): boolean {
  return Boolean(customer.balance > 0 && customer.dueDate && customer.dueDate < todayISO);
}

export function isDueTodayCustomer(customer: Customer, todayISO = getTodayISO()): boolean {
  return Boolean(customer.balance > 0 && customer.dueDate && customer.dueDate === todayISO);
}

export function getBalanceLabel(balance: number): {
  text: string;
  tone: 'debt' | 'credit' | 'settled';
} {
  if (balance > 0) return { text: 'بدهکار', tone: 'debt' };
  if (balance < 0) return { text: 'بستانکار', tone: 'credit' };
  return { text: 'تسویه شده', tone: 'settled' };
}

export function getPaymentMethodLabel(method?: PaymentMethod): string | null {
  switch (method) {
    case 'cash':
      return 'نقدی';
    case 'card_to_card':
      return 'کارت به کارت';
    case 'pos':
      return 'پوز کارت';
    default:
      return null;
  }
}

export function getReminderMessage(
  customer: Customer,
  shopName: string,
  currency: CurrencyUnit
): string {
  const title = shopName.trim() || 'مغازه';
  const amountText = formatMoney(customer.balance, currency);
  const dueLine = customer.dueDate ? `\nموعد تسویه: ${formatPersianDate(customer.dueDate)}` : '';
  return `سلام ${customer.name} عزیز،\nیادآوری دوستانه از طرف ${title}:\nمانده حساب شما مبلغ ${amountText} می‌باشد.${dueLine}\nبا تشکر از همراهی شما.`;
}

export function buildSmsHref(phone: string, message: string): string {
  const clean = sanitizePhone(phone).replace(/\s+/g, '');
  return `sms:${clean}?body=${encodeURIComponent(message)}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for restricted iframes / HTTP contexts
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function buildTelHref(phone: string): string {
  const clean = sanitizePhone(phone).replace(/\s+/g, '');
  return `tel:${clean}`;
}

export function exportCustomersCSV(
  customers: Customer[],
  currency: CurrencyUnit,
  shopName: string
): void {
  const header = [
    'نام مشتری',
    'شماره تماس',
    'آدرس',
    `مانده حساب (${currency})`,
    `کل نسیه (${currency})`,
    `کل پرداختی (${currency})`,
    'تعداد تراکنش',
    'تاریخ سررسید',
    'آخرین فعالیت',
    'یادداشت',
  ];

  const escapeCell = (val: string | number) => {
    if (typeof val === 'number') {
      return `"${String(Number.isFinite(val) ? val : 0)}"`;
    }
    const raw = String(val ?? '');
    const neutralized = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${neutralized.replaceAll('"', '""')}"`;
  };

  const rows = customers.map((c) => [
    c.name,
    c.phone,
    c.address,
    c.balance,
    c.totalDebt,
    c.totalPaid,
    c.transactionCount,
    c.dueDate ? formatPersianDate(c.dueDate) : '',
    c.lastTransactionDate ? formatPersianDate(c.lastTransactionDate) : '',
    c.notes,
  ]);

  const csvContent =
    '\uFEFF' + [header, ...rows].map((row) => row.map(escapeCell).join(',')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName = (shopName || 'daftar-hesab').replace(/\s+/g, '-');
  link.setAttribute('href', url);
  link.setAttribute('download', `${safeName}-${getTodayISO()}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
