import { formatToman, toEnglishDigits } from './jalali';

export function normalizeIranPhoneForWhatsApp(rawPhone: string): string {
  const digits = toEnglishDigits(rawPhone || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('98') && digits.length >= 12) return digits;
  if (digits.startsWith('0') && digits.length === 11) return `98${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith('9')) return `98${digits}`;
  return digits.length >= 8 ? digits : '';
}

export function buildWhatsAppShareUrl(phone: string, text: string): string {
  const encoded = encodeURIComponent(text);
  const waPhone = normalizeIranPhoneForWhatsApp(phone);
  return waPhone ? `https://wa.me/${waPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildSmsShareUrl(phone: string, text: string): string {
  const digits = toEnglishDigits(phone || '').replace(/[^\d+]/g, '');
  const encoded = encodeURIComponent(text);
  return digits ? `sms:${digits}?body=${encoded}` : `sms:?body=${encoded}`;
}

export function buildDebtReminderMessage(params: {
  firstName: string;
  lastName?: string;
  amount: number;
  jalaliDate: string;
  note?: string;
}): string {
  const name = params.firstName.trim() || 'دوست عزیز';
  const lines = [
    `سلام ${name} جان، وقت بخیر`,
    'یادآوری محترمانه از گیم‌نت MRFIFA GAME:',
    `مبلغ باقی‌مانده حساب شما${params.jalaliDate ? ` (تاریخ ${params.jalaliDate})` : ''} برابر با ${formatToman(params.amount)} تومان است.`,
    params.note?.trim() ? `بابت: ${params.note.trim()}` : '',
    'در صورت امکان برای تسویه (نقدی یا کارت به کارت) هماهنگ بفرمایید.',
    'ممنون از همراهی شما.',
  ].filter(Boolean);
  return lines.join('\n');
}

export async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
