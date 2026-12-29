import type { DebtorRecord, ShopSettings } from '../types/gamenet';
import { getJalaliStamp } from './jalali';
import { LOCAL_KEYS, sanitizeDebtors, sanitizeWebhookUrl } from './localPersistence';

export type DebtorSyncEventType =
  | 'debtor.created'
  | 'debtor.updated'
  | 'debtor.settled'
  | 'debtor.deleted'
  | 'debtor.bulk_sync'
  | 'sync.test';

export interface DebtorSyncPayload {
  source: 'MRFIFA_GAME';
  schemaVersion: 1;
  event: DebtorSyncEventType;
  eventId: string;
  sentAtIso: string;
  jalaliDate: string;
  jalaliTime: string;
  debtor?: DebtorRecord;
  debtors?: DebtorRecord[];
  meta?: {
    totalDebtors?: number;
    openDebtTotal?: number;
    paidAmount?: number;
    paymentMethod?: string;
    note?: string;
  };
}

export interface DebtorSyncQueueItem {
  id: string;
  url: string;
  payload: DebtorSyncPayload;
  attempts: number;
  createdAtMs: number;
  lastError: string;
}

export interface DebtorSyncLogEntry {
  id: string;
  event: DebtorSyncEventType;
  ok: boolean;
  statusCode?: number;
  message: string;
  jalaliDate: string;
  jalaliTime: string;
  createdAtMs: number;
}

export interface DebtorSyncResult {
  ok: boolean;
  queued?: boolean;
  statusCode?: number;
  message: string;
}

const MAX_QUEUE_ITEMS = 100;
const MAX_LOG_ITEMS = 30;
const SYNC_EVENT_NAME = 'mrfifa-debtor-sync-updated';

function emitSyncStateChanged(): void {
  try {
    window.dispatchEvent(new CustomEvent(SYNC_EVENT_NAME));
  } catch {
    // ignore in non-browser contexts
  }
}

export function subscribeDebtorSyncUpdates(cb: () => void): () => void {
  const handler = () => cb();
  window.addEventListener(SYNC_EVENT_NAME, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(SYNC_EVENT_NAME, handler);
    window.removeEventListener('storage', handler);
  };
}

export function getLocalDebtorSyncToken(): string {
  try {
    return String(localStorage.getItem(LOCAL_KEYS.DEBTOR_SYNC_TOKEN) || '').trim();
  } catch {
    return '';
  }
}

export function setLocalDebtorSyncToken(token: string): void {
  try {
    const clean = String(token || '').trim().slice(0, 256);
    if (clean) {
      localStorage.setItem(LOCAL_KEYS.DEBTOR_SYNC_TOKEN, clean);
    } else {
      localStorage.removeItem(LOCAL_KEYS.DEBTOR_SYNC_TOKEN);
    }
    emitSyncStateChanged();
  } catch {
    // ignore storage errors
  }
}

export function getDebtorSyncQueue(): DebtorSyncQueueItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEYS.DEBTOR_SYNC_QUEUE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_QUEUE_ITEMS) : [];
  } catch {
    return [];
  }
}

function saveDebtorSyncQueue(items: DebtorSyncQueueItem[]): void {
  try {
    localStorage.setItem(
      LOCAL_KEYS.DEBTOR_SYNC_QUEUE,
      JSON.stringify(items.slice(0, MAX_QUEUE_ITEMS)),
    );
    emitSyncStateChanged();
  } catch {
    // ignore
  }
}

export function clearDebtorSyncQueue(): void {
  saveDebtorSyncQueue([]);
}

export function getDebtorSyncLogs(): DebtorSyncLogEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEYS.DEBTOR_SYNC_LOG);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_LOG_ITEMS) : [];
  } catch {
    return [];
  }
}

function appendDebtorSyncLog(entry: Omit<DebtorSyncLogEntry, 'id'>): void {
  try {
    const current = getDebtorSyncLogs();
    const next: DebtorSyncLogEntry[] = [
      {
        ...entry,
        id: `sync_log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      },
      ...current,
    ].slice(0, MAX_LOG_ITEMS);
    localStorage.setItem(LOCAL_KEYS.DEBTOR_SYNC_LOG, JSON.stringify(next));
    emitSyncStateChanged();
  } catch {
    // ignore
  }
}

export function isDebtorSyncConfigured(
  settings: Pick<ShopSettings, 'debtorSyncEnabled' | 'debtorWebhookUrl'>,
): boolean {
  return Boolean(
    settings.debtorSyncEnabled && sanitizeWebhookUrl(settings.debtorWebhookUrl),
  );
}

export function buildDebtorSyncPayload(
  event: DebtorSyncEventType,
  data: {
    debtor?: DebtorRecord;
    debtors?: DebtorRecord[];
    meta?: DebtorSyncPayload['meta'];
  } = {},
): DebtorSyncPayload {
  const stamp = getJalaliStamp();
  return {
    source: 'MRFIFA_GAME',
    schemaVersion: 1,
    event,
    eventId: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    sentAtIso: new Date().toISOString(),
    jalaliDate: stamp.jalaliDate,
    jalaliTime: stamp.jalaliTime,
    ...(data.debtor ? { debtor: data.debtor } : {}),
    ...(data.debtors ? { debtors: data.debtors } : {}),
    ...(data.meta ? { meta: data.meta } : {}),
  };
}

async function postWebhookPayload(
  url: string,
  payload: DebtorSyncPayload,
): Promise<DebtorSyncResult> {
  const safeUrl = sanitizeWebhookUrl(url);
  if (!safeUrl) {
    return {
      ok: false,
      message: 'آدرس Webhook معتبر نیست (از https:// یا آدرس شبکه محلی استفاده کنید).',
    };
  }
  const token = getLocalDebtorSyncToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
    headers['X-MrFifa-Sync-Key'] = token;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(safeUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (res.ok) {
      return {
        ok: true,
        statusCode: res.status,
        message: 'ارسال با موفقیت انجام شد.',
      };
    }
    return {
      ok: false,
      statusCode: res.status,
      message: `پاسخ خطا از سرور مقصد (کد ${res.status}).`,
    };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      message: isAbort
        ? 'زمان انتظار برای پاسخ سرور به پایان رسید.'
        : 'اتصال به سرور مقصد برقرار نشد (احتمال قطعی اینترنت یا محدودیت CORS).',
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function dispatchDebtorSyncEvent(
  settings: Pick<ShopSettings, 'debtorSyncEnabled' | 'debtorWebhookUrl'>,
  event: DebtorSyncEventType,
  data: {
    debtor?: DebtorRecord;
    debtors?: DebtorRecord[];
    meta?: DebtorSyncPayload['meta'];
  } = {},
): Promise<DebtorSyncResult> {
  const safeUrl = sanitizeWebhookUrl(settings.debtorWebhookUrl);
  if (!settings.debtorSyncEnabled || !safeUrl) {
    return { ok: false, message: 'همگام‌سازی خودکار بدهکاران غیرفعال است.' };
  }

  const payload = buildDebtorSyncPayload(event, data);
  const stamp = getJalaliStamp();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const queue = getDebtorSyncQueue();
    queue.push({
      id: payload.eventId,
      url: safeUrl,
      payload,
      attempts: 0,
      createdAtMs: Date.now(),
      lastError: 'آفلاین — در صف ارسال مجدد ذخیره شد.',
    });
    saveDebtorSyncQueue(queue);
    appendDebtorSyncLog({
      event,
      ok: false,
      message: 'در صف ارسال مجدد ذخیره شد (آفلاین).',
      jalaliDate: stamp.jalaliDate,
      jalaliTime: stamp.jalaliTime,
      createdAtMs: Date.now(),
    });
    return { ok: false, queued: true, message: 'آفلاین — در صف ارسال قرار گرفت.' };
  }

  const result = await postWebhookPayload(safeUrl, payload);
  if (!result.ok) {
    const queue = getDebtorSyncQueue();
    queue.push({
      id: payload.eventId,
      url: safeUrl,
      payload,
      attempts: 1,
      createdAtMs: Date.now(),
      lastError: result.message,
    });
    saveDebtorSyncQueue(queue);
  }

  appendDebtorSyncLog({
    event,
    ok: result.ok,
    statusCode: result.statusCode,
    message: result.ok ? result.message : `${result.message} (در صف ذخیره شد)`,
    jalaliDate: stamp.jalaliDate,
    jalaliTime: stamp.jalaliTime,
    createdAtMs: Date.now(),
  });

  return { ...result, queued: !result.ok };
}

export async function testDebtorWebhook(
  webhookUrl: string,
): Promise<DebtorSyncResult> {
  const payload = buildDebtorSyncPayload('sync.test', {
    meta: { note: 'تست اتصال نرم‌افزار بدهکاران از MRFIFA GAME' },
  });
  const stamp = getJalaliStamp();
  const result = await postWebhookPayload(webhookUrl, payload);
  appendDebtorSyncLog({
    event: 'sync.test',
    ok: result.ok,
    statusCode: result.statusCode,
    message: result.message,
    jalaliDate: stamp.jalaliDate,
    jalaliTime: stamp.jalaliTime,
    createdAtMs: Date.now(),
  });
  return result;
}

export async function syncAllDebtors(
  webhookUrl: string,
  debtors: DebtorRecord[],
): Promise<DebtorSyncResult> {
  const openDebtTotal = debtors
    .filter((d) => d.status !== 'paid')
    .reduce((sum, d) => sum + d.amount, 0);
  const payload = buildDebtorSyncPayload('debtor.bulk_sync', {
    debtors,
    meta: {
      totalDebtors: debtors.length,
      openDebtTotal,
    },
  });
  const stamp = getJalaliStamp();
  const result = await postWebhookPayload(webhookUrl, payload);
  appendDebtorSyncLog({
    event: 'debtor.bulk_sync',
    ok: result.ok,
    statusCode: result.statusCode,
    message: result.ok
      ? `ارسال کامل ${debtors.length} رکورد بدهکار انجام شد.`
      : result.message,
    jalaliDate: stamp.jalaliDate,
    jalaliTime: stamp.jalaliTime,
    createdAtMs: Date.now(),
  });
  return result;
}

export async function retryDebtorSyncQueue(
  fallbackUrl?: string,
): Promise<{ sent: number; failed: number }> {
  const queue = getDebtorSyncQueue();
  if (queue.length === 0) return { sent: 0, failed: 0 };
  const remaining: DebtorSyncQueueItem[] = [];
  let sent = 0;
  let failed = 0;
  const stamp = getJalaliStamp();

  for (const item of queue) {
    const targetUrl = sanitizeWebhookUrl(item.url || fallbackUrl || '');
    if (!targetUrl) {
      failed += 1;
      remaining.push({ ...item, attempts: item.attempts + 1, lastError: 'آدرس Webhook نامعتبر است.' });
      continue;
    }
    const res = await postWebhookPayload(targetUrl, item.payload);
    if (res.ok) {
      sent += 1;
    } else {
      failed += 1;
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: res.message,
      });
    }
  }

  saveDebtorSyncQueue(remaining);
  appendDebtorSyncLog({
    event: 'debtor.bulk_sync',
    ok: failed === 0,
    message:
      failed === 0
        ? `ارسال مجدد صف کامل شد (${sent} مورد).`
        : `ارسال صف: ${sent} موفق، ${failed} باقی‌مانده.`,
    jalaliDate: stamp.jalaliDate,
    jalaliTime: stamp.jalaliTime,
    createdAtMs: Date.now(),
  });
  return { sent, failed };
}

export function exportDebtorsSyncJson(debtors: DebtorRecord[]): string {
  const stamp = getJalaliStamp();
  const openDebtTotal = debtors
    .filter((d) => d.status !== 'paid')
    .reduce((sum, d) => sum + d.amount, 0);
  return JSON.stringify(
    {
      source: 'MRFIFA_GAME',
      schemaVersion: 1,
      exportedAtIso: new Date().toISOString(),
      jalaliDate: stamp.jalaliDate,
      jalaliTime: stamp.jalaliTime,
      summary: {
        totalCount: debtors.length,
        openCount: debtors.filter((d) => d.status !== 'paid').length,
        openDebtTotal,
      },
      debtors,
    },
    null,
    2,
  );
}

export function parseImportedDebtorsJson(rawText: string): {
  debtors: DebtorRecord[];
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText);
    const listCandidate = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.debtors)
        ? parsed.debtors
        : Array.isArray(parsed?.data?.debtors)
          ? parsed.data.debtors
          : null;
    if (!listCandidate) {
      return {
        debtors: [],
        error: 'ساختار JSON معتبر نیست (آرایه debtors یافت نشد).',
      };
    }
    const stamp = getJalaliStamp();
    const normalized = listCandidate.map((item: unknown, idx: number) => {
      if (!item || typeof item !== 'object') return item;
      const obj = item as Record<string, unknown>;
      return {
        id:
          typeof obj.id === 'string' && obj.id.trim()
            ? obj.id.trim()
            : `imp_debt_${Date.now()}_${idx}`,
        firstName: String(obj.firstName || obj.name || 'مشتری').trim(),
        lastName: String(obj.lastName || '').trim(),
        phone: String(obj.phone || '').trim(),
        amount: Number(obj.amount ?? obj.remainingAmount ?? obj.debt ?? 0) || 0,
        originalAmount:
          Number(obj.originalAmount ?? obj.totalAmount ?? obj.amount ?? 0) || 0,
        stationNumber: Number(obj.stationNumber ?? 0) || 0,
        durationSeconds: Number(obj.durationSeconds ?? 0) || 0,
        jalaliDate: String(obj.jalaliDate || stamp.jalaliDate),
        jalaliTime: String(obj.jalaliTime || stamp.jalaliTime),
        status:
          obj.status === 'paid' || obj.status === 'partial'
            ? obj.status
            : 'unpaid',
        note: String(obj.note || 'وارد شده از فایل JSON'),
        settledMethod: obj.settledMethod || 'none',
        settledCardId: obj.settledCardId || '',
        settledRef: obj.settledRef || '',
      };
    });
    const clean = sanitizeDebtors(normalized);
    if (clean.length === 0) {
      return {
        debtors: [],
        error: 'هیچ رکورد بدهکار معتبری در فایل پیدا نشد.',
      };
    }
    return { debtors: clean };
  } catch {
    return {
      debtors: [],
      error: 'خطا در خواندن JSON — لطفاً ساختار فایل را بررسی کنید.',
    };
  }
}
