export const JALALI_MONTH_NAMES: Record<string, string> = {
  '01': 'فروردین',
  '02': 'اردیبهشت',
  '03': 'خرداد',
  '04': 'تیر',
  '05': 'مرداد',
  '06': 'شهریور',
  '07': 'مهر',
  '08': 'آبان',
  '09': 'آذر',
  '10': 'دی',
  '11': 'بهمن',
  '12': 'اسفند',
};

export function toEnglishDigits(input: string | number): string {
  const str = String(input);
  return str
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

export function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function gregorianToJalali(gy: number, gm: number, gd: number): [number, number, number] {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    355666 +
    365 * gy +
    Math.floor((gy2 + 3) / 4) -
    Math.floor((gy2 + 99) / 100) +
    Math.floor((gy2 + 399) / 400) +
    gd +
    gdm[gm - 1];
  let jy = -1595 + 33 * Math.floor(days / 12053);
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    jy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return [jy, jm, jd];
}

export function getJalaliStamp(date: Date = new Date()): {
  jalaliDate: string;
  jalaliMonth: string;
  jalaliTime: string;
} {
  const [jy, jm, jd] = gregorianToJalali(
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
  );
  const jalaliDate = `${jy}/${pad2(jm)}/${pad2(jd)}`;
  const jalaliMonth = `${jy}/${pad2(jm)}`;
  const jalaliTime = `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
  return { jalaliDate, jalaliMonth, jalaliTime };
}

export function formatClockHMS(epochMs: number): string {
  if (!epochMs || epochMs <= 0) return '--:--:--';
  const d = new Date(epochMs);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function formatDurationHMS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

export function formatToman(amount: number): string {
  const rounded = Math.max(0, Math.round(amount));
  return new Intl.NumberFormat('en-US').format(rounded);
}

export function formatJalaliMonthLabel(jalaliMonth: string): string {
  const [y, m] = jalaliMonth.split('/');
  const monthName = JALALI_MONTH_NAMES[m] ?? m;
  return `${monthName} ${y}`;
}

export function normalizeJalaliDateInput(raw: string): string | null {
  const cleaned = toEnglishDigits(raw || '')
    .trim()
    .replace(/-/g, '/')
    .replace(/\./g, '/')
    .replace(/\s+/g, '');
  const match = cleaned.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1300 || year > 1500) return null;
  if (month < 1 || month > 12) return null;
  const maxDay = month <= 6 ? 31 : 30;
  if (day < 1 || day > maxDay) return null;
  return `${year}/${pad2(month)}/${pad2(day)}`;
}

export function normalizeJalaliTimeInput(raw: string): string | null {
  const cleaned = toEnglishDigits(raw || '').trim().replace(/\s+/g, '');
  const match = cleaned.match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] !== undefined ? Number(match[3]) : 0;
  if (hour < 0 || hour > 23) return null;
  if (minute < 0 || minute > 59) return null;
  if (second < 0 || second > 59) return null;
  return `${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;
}

