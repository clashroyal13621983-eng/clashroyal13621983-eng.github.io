import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const GEMINI_MODEL = 'gemini-helium';
const MAX_AMOUNT = 500_000_000;

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;

function checkRateLimit(clientKey: string): boolean {
  const now = Date.now();
  if (rateBuckets.size > 500) {
    for (const [key, bucket] of rateBuckets.entries()) {
      if (bucket.resetAt <= now) rateBuckets.delete(key);
    }
  }
  const existing = rateBuckets.get(clientKey);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(clientKey, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (existing.count >= RATE_MAX_REQUESTS) {
    return false;
  }
  existing.count += 1;
  return true;
}

function getConfiguredGeminiKey(): string {
  const raw = String(process.env.GEMINI_API_KEY || '').trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') return '';
  return raw;
}

interface DebtorSnapshotItem {
  id: string;
  firstName: string;
  lastName: string;
  amount: number;
  originalAmount: number;
  stationNumber: number;
  jalaliDate: string;
  status: string;
  note: string;
  isOverdue: boolean;
}

interface TodayRevenueInput {
  jalaliDate: string;
  total: number;
  cash: number;
  pos: number;
  cardToCard: number;
  debt: number;
  transactionsCount: number;
  expensesToday: number;
  dailyConsoleCost: number;
  netProfit: number;
  manualProfitOverride: number | null;
  activeStationsCount: number;
  todayDebtorsCount: number;
}

interface ProposedActionOutput {
  kind: 'add_debt' | 'edit_debt' | 'settle_debt';
  debtorId?: string;
  firstName: string;
  lastName: string;
  amount: number;
  previousAmount?: number;
  paymentMethod?: 'cash' | 'pos' | 'card_to_card';
  note: string;
  reason: string;
}

function clampMoney(value: unknown): number {
  const n = Math.round(Number(value) || 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_AMOUNT, n));
}

function cleanText(value: unknown, maxLen: number): string {
  return String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function sanitizeDebtorList(raw: unknown): DebtorSnapshotItem[] {
  if (!Array.isArray(raw)) return [];
  const out: DebtorSnapshotItem[] = [];
  for (const item of raw.slice(0, 150)) {
    if (!item || typeof item !== 'object') continue;
    const d = item as Record<string, unknown>;
    const id = cleanText(d.id, 100);
    const firstName = cleanText(d.firstName, 60);
    if (!id && !firstName) continue;
    out.push({
      id,
      firstName: firstName || 'مشتری',
      lastName: cleanText(d.lastName, 60),
      amount: clampMoney(d.amount),
      originalAmount: clampMoney(d.originalAmount ?? d.amount),
      stationNumber: Math.max(0, Math.min(4, Math.round(Number(d.stationNumber) || 0))),
      jalaliDate: cleanText(d.jalaliDate, 16),
      status: d.status === 'paid' || d.status === 'partial' ? d.status : 'unpaid',
      note: cleanText(d.note, 100),
      isOverdue: Boolean(d.isOverdue),
    });
  }
  return out;
}

function sanitizeRevenue(raw: unknown): TodayRevenueInput {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawNet = Math.round(Number(r.netProfit) || 0);
  const netProfit = Number.isFinite(rawNet)
    ? Math.max(-MAX_AMOUNT, Math.min(MAX_AMOUNT, rawNet))
    : 0;
  const rawManual = r.manualProfitOverride;
  const manualProfitOverride =
    rawManual === null || rawManual === undefined || rawManual === ''
      ? null
      : Number.isFinite(Number(rawManual))
        ? Math.max(-MAX_AMOUNT, Math.min(MAX_AMOUNT, Math.round(Number(rawManual))))
        : null;
  return {
    jalaliDate: cleanText(r.jalaliDate, 16),
    total: clampMoney(r.total),
    cash: clampMoney(r.cash),
    pos: clampMoney(r.pos),
    cardToCard: clampMoney(r.cardToCard),
    debt: clampMoney(r.debt),
    transactionsCount: Math.max(0, Math.min(10000, Math.floor(Number(r.transactionsCount) || 0))),
    expensesToday: clampMoney(r.expensesToday),
    dailyConsoleCost: clampMoney(r.dailyConsoleCost),
    netProfit,
    manualProfitOverride,
    activeStationsCount: Math.max(0, Math.min(4, Math.floor(Number(r.activeStationsCount) || 0))),
    todayDebtorsCount: Math.max(0, Math.min(1000, Math.floor(Number(r.todayDebtorsCount) || 0))),
  };
}

function sanitizeRecentEvents(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    const src = e.sourceProgram === 'debtor_ledger' ? 'دفتر بدهکاران' : 'MRFIFA';
    const type = cleanText(e.type, 50);
    const summary = cleanText(e.summary, 140);
    if (type || summary) {
      out.push(`[${src}] ${type}${summary ? `: ${summary}` : ''}`);
    }
  }
  return out;
}

function sanitizeProposedAction(
  raw: unknown,
  debtors: DebtorSnapshotItem[],
): ProposedActionOutput | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const kind =
    a.kind === 'add_debt' || a.kind === 'edit_debt' || a.kind === 'settle_debt'
      ? a.kind
      : null;
  if (!kind) return null;

  const amount = clampMoney(a.amount);
  let firstName = cleanText(a.firstName, 60);
  let lastName = cleanText(a.lastName, 60);
  const rawId = cleanText(a.debtorId, 100);

  if (kind === 'settle_debt' || kind === 'edit_debt') {
    const pool = kind === 'settle_debt' ? debtors.filter((d) => d.status !== 'paid') : debtors;
    const targetFull = `${firstName} ${lastName}`.trim();
    let matched: DebtorSnapshotItem | undefined;
    if (rawId) {
      matched = pool.find((d) => d.id === rawId);
    }
    if (!matched && targetFull.length > 0) {
      const exactMatches = pool.filter(
        (d) => `${d.firstName} ${d.lastName}`.trim() === targetFull,
      );
      if (exactMatches.length === 1) {
        matched = exactMatches[0];
      } else if (exactMatches.length === 0) {
        const partialMatches = pool.filter((d) => {
          const full = `${d.firstName} ${d.lastName}`.trim();
          return full.includes(targetFull) || (lastName.length > 0 && d.firstName === firstName && d.lastName === lastName);
        });
        if (partialMatches.length === 1) {
          matched = partialMatches[0];
        }
      }
    }
    if (!matched) {
      return null;
    }
    firstName = matched.firstName;
    lastName = matched.lastName;
    if (kind === 'edit_debt') {
      if (amount < 0) return null;
      return {
        kind: 'edit_debt',
        debtorId: matched.id,
        firstName,
        lastName,
        amount,
        previousAmount: matched.amount,
        note: cleanText(a.note, 120) || matched.note || 'ویرایش با تأیید مدیر از دستیار هوش مصنوعی',
        reason: cleanText(a.reason, 180) || 'پیشنهاد ویرایش مبلغ بدهی در دفتر مشترک',
      };
    }
    const finalSettleAmount = amount > 0 ? Math.min(amount, matched.amount) : matched.amount;
    if (finalSettleAmount <= 0) return null;
    const paymentMethod =
      a.paymentMethod === 'pos' || a.paymentMethod === 'card_to_card'
        ? a.paymentMethod
        : 'cash';
    return {
      kind: 'settle_debt',
      debtorId: matched.id,
      firstName,
      lastName,
      amount: finalSettleAmount,
      previousAmount: matched.amount,
      paymentMethod,
      note: cleanText(a.note, 120) || 'تسویه با تأیید مدیر از دستیار هوش مصنوعی',
      reason: cleanText(a.reason, 180) || 'پیشنهاد تسویه بدهی مشتری',
    };
  }

  if (!firstName || amount <= 0) return null;
  return {
    kind: 'add_debt',
    firstName,
    lastName,
    amount,
    note: cleanText(a.note, 120) || 'ثبت بدهی با تأیید مدیر از دستیار هوش مصنوعی',
    reason: cleanText(a.reason, 180) || 'پیشنهاد ثبت بدهی جدید در دفتر مشترک',
  };
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    answer: {
      type: 'string',
      description: 'پاسخ کامل، دقیق، کوتاه و راست‌چین به زبان فارسی برای مدیر گیم‌نت.',
    },
    proposedAction: {
      type: ['object', 'null'],
      description: 'فقط زمانی مقدار بگیرد که مدیر صریحاً درخواست ثبت بدهی جدید، ویرایش مبلغ بدهی، یا تسویه بدهی یک شخص مشخص را داده باشد. در سوالات تحلیلی یا آماری null برگردان.',
      properties: {
        kind: { type: 'string', enum: ['add_debt', 'edit_debt', 'settle_debt'] },
        debtorId: { type: 'string' },
        firstName: { type: 'string' },
        lastName: { type: 'string' },
        amount: { type: 'number' },
        paymentMethod: { type: 'string', enum: ['cash', 'pos', 'card_to_card'] },
        note: { type: 'string' },
        reason: { type: 'string' },
      },
      required: ['kind', 'firstName', 'amount'],
    },
  },
  required: ['answer'],
};

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '160kb' }));

app.get('/api/ai/health', (_req: Request, res: Response) => {
  res.json({
    configured: Boolean(getConfiguredGeminiKey()),
    model: GEMINI_MODEL,
  });
});

app.post('/api/ai/analyze', async (req: Request, res: Response) => {
  const clientIp = String(req.ip || req.socket.remoteAddress || 'local');
  if (!checkRateLimit(clientIp)) {
    res.status(429).json({
      error: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً یک دقیقه صبر کرده و دوباره تلاش کنید.',
    });
    return;
  }

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.length > 0) {
    try {
      const originHost = new URL(origin).host;
      const reqHost = String(req.headers.host || '');
      const allowedLocal =
        originHost.startsWith('localhost') ||
        originHost.startsWith('127.0.0.1') ||
        originHost.endsWith('.run.app');
      if (reqHost && originHost !== reqHost && !allowedLocal) {
        res.status(403).json({ error: 'درخواست از مبدا غیرمجاز مسدود شد.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'مبدا درخواست نامعتبر است.' });
      return;
    }
  }

  const apiKey = getConfiguredGeminiKey();
  if (!apiKey) {
    res.status(503).json({
      error:
        'کلید Gemini API هنوز در بخش Secrets برنامه تنظیم نشده است. لطفاً مقدار GEMINI_API_KEY را در Settings > Secrets قرار دهید و دوباره تلاش کنید.',
    });
    return;
  }

  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const question = cleanText(body.question, 1200);
  if (!question) {
    res.status(400).json({ error: 'لطفاً سؤال یا دستور مالی خود را وارد کنید.' });
    return;
  }

  const debtors = sanitizeDebtorList(body.debtors);
  const activeDebtors = debtors.filter((d) => d.status !== 'paid' && d.amount > 0);
  const paidDebtors = debtors.filter((d) => d.status === 'paid' || d.amount === 0);
  const overdueDebtors = activeDebtors.filter((d) => d.isOverdue);
  const totalDebt = activeDebtors.reduce((sum, d) => sum + d.amount, 0);
  const largestDebtor = activeDebtors.reduce<DebtorSnapshotItem | null>(
    (best, cur) => (!best || cur.amount > best.amount ? cur : best),
    null,
  );
  const todayRevenue = sanitizeRevenue(body.todayRevenue);
  const recentEvents = sanitizeRecentEvents(body.recentEvents);

  const todayDebtorsNames = debtors
    .filter((d) => todayRevenue.jalaliDate && d.jalaliDate === todayRevenue.jalaliDate)
    .slice(0, 30)
    .map((d) => ({
      name: `${d.firstName} ${d.lastName}`.trim(),
      amountToman: d.amount,
      status: d.status,
    }));

  const computedSummary = {
    todayJalaliDate: todayRevenue.jalaliDate || 'نامشخص',
    activeDebtorsCount: activeDebtors.length,
    paidDebtorsCount: paidDebtors.length,
    overdueDebtorsCount: overdueDebtors.length,
    totalActiveDebtToman: totalDebt,
    todayDebtorsList: todayDebtorsNames,
    largestDebtor: largestDebtor
      ? {
          id: largestDebtor.id,
          name: `${largestDebtor.firstName} ${largestDebtor.lastName}`.trim(),
          amountToman: largestDebtor.amount,
          jalaliDate: largestDebtor.jalaliDate,
        }
      : null,
    todayRevenue,
  };

  const debtorsLines = activeDebtors.slice(0, 80).map((d) => ({
    id: d.id,
    name: `${d.firstName} ${d.lastName}`.trim(),
    amount: d.amount,
    originalAmount: d.originalAmount,
    date: d.jalaliDate,
    status: d.status,
    overdue: d.isOverdue,
    note: d.note,
  }));

  const systemInstruction = [
    'تو «دستیار مالی هوشمند MRFIFA GAME» هستی که به دفتر مشترک «دفتر بدهکاران مغازه» (shared_debtors) متصل است.',
    'همیشه فقط به زبان فارسی روان، محترمانه، دقیق و راست‌چین پاسخ بده.',
    'همه مبالغ به تومان هستند و باید با جداکننده سه‌رقمی نمایش داده شوند (مثال: 50,000 تومان).',
    'فقط از داده‌های واقعی ارائه شده (درآمد نقدی/پوز/کارت‌به‌کارت، هزینه‌ها، سود خالص امروز، بدهکاران امروز و بدهکاران تسویه‌نشده) استفاده کن و هرگز عدد یا نام مشتری را حدس نزن یا اختراع نکن.',
    'اگر مدیر صریحاً دستور «اضافه کردن/ثبت بدهی» (`add_debt`)، «ویرایش/تغییر مبلغ بدهی» (`edit_debt`) یا «تسویه/صفر کردن بدهی» (`settle_debt`) یک شخص مشخص را داد، فیلد proposedAction را با جزئیات دقیق پر کن و در answer بنویس که پیش از ثبت نهایی در دفتر مشترک، منتظر تأیید مدیر هستی.',
    'برای ویرایش یا تسویه بدهی، حتماً id دقیق بدهکار را از فهرست بدهکاران انتخاب کن. اگر نام بدهکار مبهم بود یا پیدا نشد، proposedAction را null بگذار و در پاسخ فارسی توضیح بده.',
    'برای سوالات تحلیلی، آماری یا خلاصه امروز، proposedAction را حتماً null بگذار.',
    'در متن پاسخ از تگ HTML یا مارک‌داون پیچیده استفاده نکن؛ فقط پاراگراف ساده یا خط‌تیره کوتاه.',
  ].join('\n');

  const inputPrompt = [
    `سؤال یا دستور مدیر:\n${question}`,
    `\nخلاصه محاسبه‌شده فعلی:\n${JSON.stringify(computedSummary)}`,
    `\nلیست بدهکاران فعال (حداکثر ۸۰ نفر):\n${JSON.stringify(debtorsLines)}`,
    recentEvents.length > 0
      ? `\nآخرین رویدادهای همگام‌سازی بین MRFIFA و دفتر بدهکاران:\n${recentEvents.join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: systemInstruction,
      input: inputPrompt,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: RESPONSE_SCHEMA,
      },
      store: false,
    });

    const rawText = String(interaction.output_text || '').trim();
    if (!rawText) {
      res.status(502).json({
        error: 'پاسخی از سرویس Gemini دریافت نشد. لطفاً دوباره تلاش کنید.',
      });
      return;
    }

    let parsedAnswer = rawText;
    let parsedAction: ProposedActionOutput | null = null;
    try {
      const json = JSON.parse(rawText) as Record<string, unknown>;
      if (typeof json.answer === 'string' && json.answer.trim()) {
        parsedAnswer = json.answer.trim().slice(0, 4000);
      }
      parsedAction = sanitizeProposedAction(json.proposedAction, debtors);
    } catch {
      parsedAnswer = rawText.slice(0, 4000);
    }

    res.json({
      answer: parsedAnswer,
      proposedAction: parsedAction,
      model: GEMINI_MODEL,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const statusCandidate =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: unknown }).status)
        : 0;
    const lower = message.toLowerCase();

    if (
      statusCandidate === 429 ||
      lower.includes('429') ||
      lower.includes('quota') ||
      lower.includes('resource_exhausted') ||
      lower.includes('rate limit')
    ) {
      res.status(429).json({
        error:
          'سهمیه رایگان Gemini API تمام شده یا محدودیت تعداد درخواست در دقیقه فعال شده است. لطفاً کمی بعد دوباره تلاش کنید.',
      });
      return;
    }

    if (
      statusCandidate === 401 ||
      statusCandidate === 403 ||
      lower.includes('api_key_invalid') ||
      lower.includes('api key not valid') ||
      lower.includes('permission denied') ||
      lower.includes('unauthorized')
    ) {
      res.status(403).json({
        error:
          'کلید Gemini API نامعتبر است یا دسترسی آن محدود شده است. لطفاً مقدار GEMINI_API_KEY را در Settings > Secrets بررسی کنید.',
      });
      return;
    }

    console.error('[AI proxy error]', statusCandidate || 'err', message.slice(0, 240));
    res.status(502).json({
      error:
        'خطا در ارتباط با سرویس هوش مصنوعی Gemini. لطفاً لحظاتی دیگر دوباره تلاش کنید.',
    });
  }
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'مسیر API پیدا نشد.' });
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const distIndex = path.join(distDir, 'index.html');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
    }
    app.get(/.*/, (_req: Request, res: Response) => {
      if (fs.existsSync(distIndex)) {
        res.sendFile(distIndex);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MRFIFA GAME server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
