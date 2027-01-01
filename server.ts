import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const CHAT_MODEL = 'gemini-helium';
const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const TTS_MODEL = 'gemini-3.8-flash-lite-tts';

const MAX_AUDIO_BASE64_LEN = 11_000_000; // ~8MB binary audio cap

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/aac',
  'audio/flac',
]);

// Module-scope Gemini clients (audio/TTS requires v1beta on SDK >= 2.x/3.x)
function getApiKey(): string | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return apiKey;
}

const initialKey = getApiKey();
const sharedAi = initialKey
  ? new GoogleGenAI({
      apiKey: initialKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const sharedAudioAi = initialKey
  ? new GoogleGenAI({
      apiKey: initialKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

function getAiClients(): { ai: GoogleGenAI; audioAi: GoogleGenAI } | null {
  if (sharedAi && sharedAudioAi) {
    return { ai: sharedAi, audioAi: sharedAudioAi };
  }
  const key = getApiKey();
  if (!key) return null;
  return {
    ai: new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    }),
    audioAi: new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    }),
  };
}

function safeClip(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

function buildQaSystemInstruction(
  appId: 'debtors' | 'mrfifa',
  shopName: string,
  currency: string
): string {
  const appLabel = appId === 'mrfifa' ? 'MRFIFA' : `مدیریت بدهکاران (${shopName})`;
  return [
    `تو دستیار هوشمند مشترک نرم‌افزارهای «مدیریت بدهکاران» و «MRFIFA» هستی و در حال حاضر برای نرم‌افزار «${appLabel}» پاسخ می‌دهی.`,
    `تمام پاسخ‌ها را به فارسی ساده، طبیعی، محترمانه، دقیق و کوتاه بنویس. گفتار محاوره‌ای فارسی ایران (مثل «چقد بدهی داره؟»، «کی امروز پول داده؟»، «دویست تومن بزن به حساب علی») را دقیق بفهم.`,
    `واحد پول پیش‌فرض «${currency}» است.`,
    `قوانین قطعی:`,
    `۱. فقط از اعداد و اطلاعات از پیش محاسبه‌شده در JSON زیر استفاده کن. هیچ نام، مبلغ، تاریخ یا پرداختی را حدس نزن، تغییر نده یا محاسبه مجدد ذهنی انجام نده.`,
    `۲. وضعیت اتصال منابع اطلاعات در JSON مشخص است: اکنون فقط نرم‌افزار بدهکاران متصل است (connectedSources.debtors = true) و MRFIFA هنوز متصل نیست (connectedSources.mrfifa = false). اگر کاربر درباره تعداد مراجعه‌کنندگان یا فعالیت MRFIFA پرسید، شفاف اعلام کن که MRFIFA هنوز متصل نشده و فقط زیرساخت اتصال آماده است.`,
    `۳. اگر اطلاعات کافی برای پاسخ (مثلاً سابقه قدیمی پرداخت) موجود نیست، صریح اعلام کن.`,
    `۴. امنیت مالی: تو هرگز اجازه حذف، ویرایش یا ثبت مستقیم در پایگاه داده را نداری. اگر کاربر درخواست ثبت بدهی جدید، ثبت پرداخت جدید یا ویرایش اطلاعات مشتری (شماره، یادداشت یا سررسید) را داشت، در فیلد proposedAction اطلاعات استخراج‌شده را دقیق برگردان و در فیلد reply بنویس که پیش‌نویس عملیات برای بررسی و تأیید صریح شما آماده شده است.`,
    `۵. اگر کاربر درخواست حذف مشتری یا حذف بدهی/پرداخت کرد، proposedAction را null بگذار و محترمانه بگو حذف اطلاعات فقط مستقیماً توسط مدیر از داخل پرونده مشتری انجام می‌شود.`,
    `۶. برای پرسش‌های عادی و گزارش‌ها، proposedAction را حتماً null بگذار.`,
    `۷. فقط متن ساده و خوانا (با خطوط کوتاه و علامت «•») در reply بنویس و از نشانه‌های Markdown مثل ** یا # یا * استفاده نکن.`,
  ].join('\n');
}

function buildSmsSystemInstruction(
  shopName: string,
  currency: string,
  tone: 'friendly' | 'gentle' | 'formal'
): string {
  const toneGuide =
    tone === 'friendly'
      ? 'لحن دوستانه، صمیمی و محترمانه مناسب مشتری همیشگی مغازه محلی.'
      : tone === 'formal'
        ? 'لحن رسمی، کوتاه، شفاف و محترمانه.'
        : 'لحن بسیار ملایم و غیرتند صرفاً برای یادآوری آرام بدهی.';

  return [
    `تو یک نویسنده متن پیامک محترمانه فارسی برای مغازه «${shopName}» هستی.`,
    toneGuide,
    `قوانین قطعی:`,
    `۱. فقط متن نهایی پیامک را برگردان (بدون هیچ توضیح اضافه، بدون علامت نقل قول، بدون Markdown).`,
    `۲. حتماً نام دقیق مشتری و مبلغ دقیق بدهی به ${currency} را عیناً از اطلاعات ارائه‌شده در متن بیاور.`,
    `۳. اگر تاریخ سررسید شمسی موجود بود، می‌توانی محترمانه به آن اشاره کنی.`,
    `۴. متن کوتاه، خوانا و مناسب پیامک واقعی (حدود ۳ تا ۵ خط) باشد.`,
  ].join('\n');
}

const QA_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'پاسخ فارسی ساده و دقیق بدون Markdown.',
    },
    proposedAction: {
      type: 'object',
      nullable: true,
      description:
        'فقط وقتی کاربر صریحاً دستور ثبت بدهی، ثبت پرداخت یا ویرایش مشخصات مشتری داده پر شود؛ در غیر این صورت null.',
      properties: {
        actionType: {
          type: 'string',
          enum: ['add_debt', 'add_payment', 'update_customer'],
        },
        customerName: {
          type: 'string',
          description: 'نام دقیق مشتری مطابق لیست مشتریان یا گفته کاربر.',
        },
        amount: {
          type: 'number',
          description: 'مبلغ عددی دقیق (مثلاً ۲۰۰ هزار تومان = 200000).',
        },
        paymentMethod: {
          type: 'string',
          enum: ['cash', 'card_to_card', 'pos'],
          description: 'روش پرداخت اگر ذکر شده (نقدی=cash، کارت به کارت=card_to_card، پوز=pos).',
        },
        description: {
          type: 'string',
          description: 'توضیح یا دلیل کوتاه بدهی/پرداخت.',
        },
        phone: {
          type: 'string',
          description: 'شماره تماس جدید در حالت update_customer.',
        },
        notes: {
          type: 'string',
          description: 'یادداشت جدید در حالت update_customer.',
        },
      },
      required: ['actionType', 'customerName'],
    },
  },
  required: ['reply'],
};

function sanitizeProposedAction(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const actionType = obj.actionType;
  if (actionType !== 'add_debt' && actionType !== 'add_payment' && actionType !== 'update_customer') {
    return null;
  }
  const customerName = safeClip(obj.customerName, 100);
  if (!customerName) return null;

  const result: Record<string, unknown> = { actionType, customerName };
  if (actionType === 'add_debt' || actionType === 'add_payment') {
    const amount = Number(obj.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000) {
      return null;
    }
    result.amount = Math.round(amount);
    if (
      actionType === 'add_payment' &&
      (obj.paymentMethod === 'cash' ||
        obj.paymentMethod === 'card_to_card' ||
        obj.paymentMethod === 'pos')
    ) {
      result.paymentMethod = obj.paymentMethod;
    }
    const description = safeClip(obj.description, 250);
    if (description) result.description = description;
  } else {
    const phone = safeClip(obj.phone, 20);
    const notes = safeClip(obj.notes, 300);
    if (!phone && !notes) return null;
    if (phone) result.phone = phone;
    if (notes) result.notes = notes;
  }
  return result;
}

function mapGeminiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 502,
      message:
        'کلید سرویس هوش مصنوعی معتبر نیست. لطفاً تنظیمات کلید (Settings > Secrets) را بررسی کنید.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'سهمیه استفاده از سرویس هوش مصنوعی موقتاً تمام شده است. لطفاً کمی بعد دوباره تلاش کنید.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 502,
      message: 'مدل درخواستی هوش مصنوعی یا صوتی در حال حاضر در دسترس نیست.',
    };
  }
  return {
    status: 502,
    message: 'ارتباط با دستیار هوشمند ناموفق بود. لطفاً چند لحظه بعد دوباره تلاش کنید.',
  };
}

// Load Firebase projectId from config without JSON import attributes so both tsx and Node 22 work identically
function loadFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: unknown };
    const id = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
    if (!id || id === 'remixed-project-id') return null;
    return id;
  } catch {
    return null;
  }
}

const firebaseProjectId = loadFirebaseProjectId();
const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;
const adminAuth = adminApp ? getAdminAuth(adminApp) : null;

interface AuthenticatedRequest extends express.Request {
  authUid?: string;
}

// Per-UID sliding-window in-memory rate limiter
function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, number[]>();

  // Periodically prune stale buckets to keep memory bounded
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((t) => now - t < windowMs);
      if (fresh.length === 0) buckets.delete(key);
      else buckets.set(key, fresh);
    }
  }, Math.max(windowMs, 60_000));
  cleanup.unref();

  return (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction): void => {
    const key = req.authUid || req.ip || 'anonymous';
    const now = Date.now();
    const recent = (buckets.get(key) || []).filter((t) => now - t < windowMs);
    if (recent.length >= maxRequests) {
      res.status(429).json({
        error: 'تعداد درخواست‌های شما در این دقیقه زیاد است. لطفاً کمی صبر کنید و دوباره تلاش کنید.',
      });
      return;
    }
    recent.push(now);
    buckets.set(key, recent);
    next();
  };
}

const qaRateLimit = createRateLimiter(25, 60_000);
const transcribeRateLimit = createRateLimiter(12, 60_000);
const ttsRateLimit = createRateLimiter(25, 60_000);

async function requireVerifiedAuth(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
): Promise<void> {
  if (!adminAuth) {
    res.status(503).json({
      error: 'پیکربندی احراز هویت سرور کامل نیست.',
    });
    return;
  }

  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const token = match?.[1]?.trim();
  if (!token) {
    res.status(401).json({
      error: 'برای استفاده از دستیار هوشمند، ابتدا با حساب گوگل وارد شوید.',
    });
    return;
  }

  try {
    // verifyIdToken without revocation check needs no IAM roles and works on all Firebase projects
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.uid) {
      res.status(401).json({ error: 'نشست کاربری معتبر نیست.' });
      return;
    }
    if (decoded.email_verified === false) {
      res.status(403).json({ error: 'برای استفاده از دستیار هوشمند، ایمیل حساب شما باید تأیید شده باشد.' });
      return;
    }
    req.authUid = decoded.uid;
    next();
  } catch {
    res.status(401).json({
      error: 'نشست کاربری منقضی یا نامعتبر است. لطفاً دوباره وارد حساب خود شوید.',
    });
  }
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const smallJsonParser = express.json({ limit: '512kb' });
  const audioJsonParser = express.json({ limit: '12mb' });

  app.get('/api/assistant/status', (_req, res) => {
    const configured = Boolean(getAiClients());
    res.json({
      configured,
      authRequired: Boolean(adminAuth),
      chatModel: CHAT_MODEL,
      transcribeModel: TRANSCRIBE_MODEL,
      ttsModel: TTS_MODEL,
      connectedSources: {
        debtors: true,
        mrfifa: false,
      },
    });
  });

  // Independent Persian Speech-to-Text (does not rely on browser/OS Web Speech API)
  app.post(
    '/api/assistant/transcribe',
    requireVerifiedAuth,
    transcribeRateLimit,
    audioJsonParser,
    async (req, res) => {
    const clients = getAiClients();
    if (!clients) {
      res.status(503).json({
        error: 'سرویس تبدیل گفتار به متن هنوز تنظیم نشده است (GEMINI_API_KEY در بخش Secrets).',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const rawMime = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    const cleanMime = rawMime.split(';')[0].trim() || 'audio/webm';

    if (!audioBase64 || audioBase64.length > MAX_AUDIO_BASE64_LEN) {
      res.status(400).json({ error: 'فایل صوتی خالی یا بیش از حد طولانی است.' });
      return;
    }
    if (!ALLOWED_AUDIO_MIMES.has(cleanMime)) {
      res.status(400).json({ error: 'فرمت فایل صوتی پشتیبانی نمی‌شود.' });
      return;
    }

    try {
      const interaction = await clients.audioAi.interactions.create({
        model: TRANSCRIBE_MODEL,
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: cleanMime,
          },
          {
            type: 'text',
            text: 'این صدای فارسی ایران (fa-IR، ممکن است محاوره‌ای باشد) را دقیقاً به متن فارسی تبدیل کن. فقط متن گفته‌شده را برگردان و هیچ توضیح اضافه ننویس. اعداد و نام‌ها را دقیق بنویس.',
          },
        ],
        store: false,
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(422).json({ error: 'صدای واضحی تشخیص داده نشد. لطفاً دوباره صحبت کنید.' });
        return;
      }
      res.json({ text });
    } catch (err) {
      console.error('Assistant transcribe error:', err);
      const mapped = mapGeminiErrorMessage(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Persian Text-to-Speech (unary WAV file: 24kHz mono 16-bit)
  app.post(
    '/api/assistant/tts',
    requireVerifiedAuth,
    ttsRateLimit,
    smallJsonParser,
    async (req, res) => {
    const clients = getAiClients();
    if (!clients) {
      res.status(503).json({
        error: 'سرویس پخش صوتی هنوز تنظیم نشده است (GEMINI_API_KEY در بخش Secrets).',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const text = safeClip(body?.text, 1200);
    if (!text) {
      res.status(400).json({ error: 'متنی برای خواندن ارسال نشده است.' });
      return;
    }

    try {
      const interaction = await clients.audioAi.interactions.create({
        model: TTS_MODEL,
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Clear, natural, warm Iranian Persian assistant voice',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              voice: 'Kore',
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'تولید صدای فارسی انجام نشد.' });
        return;
      }
      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      console.error('Assistant TTS error:', err);
      const mapped = mapGeminiErrorMessage(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Shared Multi-App Assistant Endpoint (Debtors connected; MRFIFA adapter reserved)
  app.post(
    '/api/assistant',
    requireVerifiedAuth,
    qaRateLimit,
    smallJsonParser,
    async (req, res) => {
    const clients = getAiClients();
    if (!clients) {
      res.status(503).json({
        error:
          'سرویس هوش مصنوعی (GEMINI_API_KEY) هنوز روی سرور تنظیم نشده است. می‌توانید پس از ثبت کلید در بخش Secrets از دستیار هوشمند استفاده کنید.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'درخواست نامعتبر است.' });
      return;
    }

    const appId: 'debtors' | 'mrfifa' = body.appId === 'mrfifa' ? 'mrfifa' : 'debtors';
    const mode = body.mode === 'sms' ? 'sms' : 'qa';
    const shopName = safeClip(body.shopName, 100) || 'بدهکاران mrfifa';
    const shopPhone = safeClip(body.shopPhone, 24);
    const currency = body.currency === 'ریال' ? 'ریال' : 'تومان';

    try {
      if (mode === 'sms') {
        const customer = body.customer as Record<string, unknown> | undefined;
        if (!customer || typeof customer !== 'object') {
          res.status(400).json({ error: 'اطلاعات مشتری برای نگارش پیامک ارسال نشده است.' });
          return;
        }
        const toneRaw = safeClip(body.tone, 20);
        const tone: 'friendly' | 'gentle' | 'formal' =
          toneRaw === 'friendly' || toneRaw === 'formal' ? toneRaw : 'gentle';

        const smsContext = {
          shopName,
          shopPhone: shopPhone || undefined,
          currency,
          customerName: safeClip(customer.name, 100),
          remainingBalanceFormatted: safeClip(customer.remainingFormatted, 80),
          totalDebtFormatted: safeClip(customer.totalDebtFormatted, 80),
          totalPaidFormatted: safeClip(customer.totalPaidFormatted, 80),
          dueDateJalali: safeClip(customer.dueDateJalali, 40) || undefined,
          isOverdue: Boolean(customer.isOverdue),
          hasNeverPaid: Boolean(customer.hasNeverPaid),
          daysSinceOldestDebt:
            typeof customer.daysSinceOldestDebt === 'number'
              ? customer.daysSinceOldestDebt
              : null,
        };

        const interaction = await clients.ai.interactions.create({
          model: CHAT_MODEL,
          system_instruction: buildSmsSystemInstruction(shopName, currency, tone),
          input: `بر اساس اطلاعات زیر یک متن پیامک یادآوری بدهی بنویس:\n${JSON.stringify(smsContext)}`,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        });

        const text = interaction.output_text?.trim();
        if (!text) {
          res.status(502).json({ error: 'پاسخ خالی از سرویس هوش مصنوعی دریافت شد.' });
          return;
        }
        res.json({ text });
        return;
      }

      // Shared Read + Action-Proposal Mode
      const question = safeClip(body.question, 600);
      if (!question) {
        res.status(400).json({ error: 'لطفاً سؤال خود را وارد کنید.' });
        return;
      }

      const contextJson = JSON.stringify(body.context ?? {});
      if (contextJson.length > 220_000) {
        res.status(413).json({ error: 'حجم اطلاعات ارسالی بیش از حد مجاز است.' });
        return;
      }

      const rawHistory = Array.isArray(body.history) ? body.history : [];
      const history: ChatTurn[] = rawHistory
        .slice(-6)
        .map((item): ChatTurn => {
          const rec = item as Record<string, unknown>;
          return {
            role: rec?.role === 'assistant' ? 'assistant' : 'user',
            text: safeClip(rec?.text, 800),
          };
        })
        .filter((h) => h.text.length > 0);

      const historyText =
        history.length > 0
          ? `گفتگوی قبلی:\n${history
              .map((h) => `${h.role === 'user' ? 'مدیر' : 'دستیار'}: ${h.text}`)
              .join('\n')}\n\n`
          : '';

      const prompt = [
        `داده‌های واقعی و از پیش محاسبه‌شده نرم‌افزار (تنها منبع مجاز):`,
        contextJson,
        ``,
        `${historyText}پیام جدید مدیر: ${question}`,
      ].join('\n');

      const interaction = await clients.ai.interactions.create({
        model: CHAT_MODEL,
        system_instruction: buildQaSystemInstruction(appId, shopName, currency),
        input: prompt,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: QA_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'پاسخی از سرویس هوش مصنوعی دریافت نشد.' });
        return;
      }

      let parsedReply = rawText;
      let proposedAction: Record<string, unknown> | null = null;
      try {
        const parsed = JSON.parse(rawText) as { reply?: unknown; proposedAction?: unknown };
        if (typeof parsed.reply === 'string' && parsed.reply.trim()) {
          parsedReply = parsed.reply.trim();
        }
        proposedAction = sanitizeProposedAction(parsed.proposedAction);
      } catch {
        // Fallback: keep raw text cleanly if model returned plain text
      }

      res.json({
        text: parsedReply,
        proposedAction,
        connectedSources: {
          debtors: true,
          mrfifa: false,
        },
      });
    } catch (err) {
      console.error('Assistant API error:', err);
      const mapped = mapGeminiErrorMessage(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (!isProduction) {
    // Vite 8.3 injects /@vite/client with a WebSocket connection targeting port 24678
    // in middlewareMode even when hmr/ws are false, which triggers runtime WebSocket errors
    // in proxied preview iframes. Serve a clean no-WebSocket client shim preserving style
    // injection and module hot-context compatibility.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('App build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

void createServer();
