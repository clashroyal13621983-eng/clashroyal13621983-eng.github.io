import type { PosMode } from '../types/gamenet';

export interface PosPaymentResult {
  success: boolean;
  posRef: string;
  message: string;
  requiresManualConfirm?: boolean;
}

export interface PosConnectionTestResult {
  ok: boolean;
  message: string;
}

interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  writable?: WritableStream<Uint8Array>;
  readable?: ReadableStream<Uint8Array>;
  close: () => Promise<void>;
}

interface SerialNavigator extends Navigator {
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
    getPorts?: () => Promise<SerialPortLike[]>;
  };
}

export async function testPosConnection(params: {
  mode: PosMode;
  endpoint: string;
}): Promise<PosConnectionTestResult> {
  if (params.mode === 'manual') {
    return {
      ok: true,
      message: 'حالت ثبت مستقیم فعال است؛ پس از کشیدن کارت در دستگاه پوز، مبلغ و شماره پیگیری را ثبت کنید.',
    };
  }

  if (params.mode === 'local-bridge') {
    const targetUrl = params.endpoint.trim();
    if (!targetUrl) {
      return {
        ok: false,
        message: 'لطفاً آدرس سرویس PC-POS محلی (مثلاً http://localhost:8080/api/pos/pay) را وارد کنید.',
      };
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const response = await fetch(targetUrl, {
        method: 'OPTIONS',
        signal: controller.signal,
      }).catch(() =>
        fetch(targetUrl, {
          method: 'GET',
          signal: controller.signal,
        }),
      );
      window.clearTimeout(timer);
      if (response.ok || response.status === 204 || response.status === 405) {
        return {
          ok: true,
          message: `سرویس شبکه PC-POS در آدرس ${targetUrl} پاسخگو و آماده ارسال مبلغ است.`,
        };
      }
      return {
        ok: false,
        message: `سرویس در دسترس است اما کد وضعیت ${response.status} برگرداند.`,
      };
    } catch {
      window.clearTimeout(timer);
      return {
        ok: false,
        message: 'سرویس PC-POS روی این آدرس پیدا نشد؛ مطمئن شوید نرم‌افزار واسط کارت‌خوان روی سیستم باز است.',
      };
    }
  }

  const nav = navigator as SerialNavigator;
  if (!nav.serial) {
    return {
      ok: false,
      message: 'مرورگر فعلی از Web Serial پشتیبانی نمی‌کند. از مرورگر Chrome یا Edge استفاده کنید.',
    };
  }

  try {
    const port = await nav.serial.requestPort();
    await port.open({ baudRate: 115200 });
    await port.close();
    return {
      ok: true,
      message: 'پورت سریال USB کارت‌خوان پوز با موفقیت شناسایی و تست شد.',
    };
  } catch {
    return {
      ok: false,
      message: 'پورت کارت‌خوان انتخاب نشد یا دسترسی به پورت USB برقرار نگردید.',
    };
  }
}

export async function dispatchToPosTerminal(params: {
  mode: PosMode;
  endpoint: string;
  amountToman: number;
  stationNumber: number;
}): Promise<PosPaymentResult> {
  const amountRials = Math.max(0, Math.round(params.amountToman)) * 10;

  if (params.mode === 'manual') {
    return {
      success: true,
      posRef: '',
      message: 'مبلغ آماده تایید روی دستگاه پوز است.',
      requiresManualConfirm: true,
    };
  }

  if (params.mode === 'local-bridge') {
    const targetUrl = params.endpoint.trim();
    if (!targetUrl) {
      return {
        success: false,
        posRef: '',
        message: 'آدرس سرویس پوز (PC-POS) در تنظیمات وارد نشده است.',
        requiresManualConfirm: true,
      };
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: amountRials,
          amountRials,
          amountToman: Math.round(params.amountToman),
          stationNumber: params.stationNumber,
          terminalType: 'PC-POS',
          merchant: 'mrfifa',
        }),
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);

      if (!response.ok) {
        return {
          success: false,
          posRef: '',
          message: `پاسخ خطای پوز (${response.status}) — می‌توانید دستی تایید کنید.`,
          requiresManualConfirm: true,
        };
      }

      const data = (await response.json().catch(() => ({}))) as {
        referenceNumber?: string;
        rrn?: string;
        traceNo?: string;
        ResponseCode?: string;
        success?: boolean;
      };
      const ref =
        data.referenceNumber ||
        data.rrn ||
        data.traceNo ||
        `POS-${Date.now().toString().slice(-6)}`;
      const isOk =
        data.success !== false &&
        (!data.ResponseCode || data.ResponseCode === '00');
      return {
        success: isOk,
        posRef: String(ref).slice(0, 60),
        message: isOk
          ? 'تراکنش با موفقیت از پوز دریافت و تایید شد.'
          : `پوز پاسخ خطا برگرداند (کد ${data.ResponseCode || 'نامشخص'}).`,
        requiresManualConfirm: !isOk,
      };
    } catch {
      window.clearTimeout(timeoutId);
      return {
        success: false,
        posRef: '',
        message: 'سرویس محلی پوز در دسترس نبود؛ می‌توانید مبلغ را روی پوز بکشید و دستی ثبت کنید.',
        requiresManualConfirm: true,
      };
    }
  }

  if (params.mode === 'web-serial') {
    const nav = navigator as SerialNavigator;
    if (!nav.serial) {
      return {
        success: false,
        posRef: '',
        message: 'مرورگر از پورت سریال USB پشتیبانی نمی‌کند؛ تایید دستی انجام دهید.',
        requiresManualConfirm: true,
      };
    }

    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: 115200 });
      if (port.writable) {
        const writer = port.writable.getWriter();
        const payload = `AMT:${amountRials};ST:${params.stationNumber};APP:mrfifa\r\n`;
        await writer.write(new TextEncoder().encode(payload));
        writer.releaseLock();
      }

      let serialRef = '';
      if (port.readable) {
        const reader = port.readable.getReader();
        try {
          const readWithTimeout = Promise.race([
            reader.read(),
            new Promise<{ value?: Uint8Array; done: boolean }>((resolve) =>
              window.setTimeout(() => resolve({ done: true }), 2500),
            ),
          ]);
          const { value } = await readWithTimeout;
          if (value) {
            const text = new TextDecoder().decode(value).trim();
            const match = text.match(/(?:RRN|TRACE|REF)[:=\s]*([A-Za-z0-9-]{4,20})/i);
            if (match?.[1]) serialRef = match[1];
          }
        } finally {
          reader.releaseLock();
        }
      }

      await port.close();
      return {
        success: true,
        posRef: serialRef || `COM-${Date.now().toString().slice(-6)}`,
        message: serialRef
          ? `پاسخ پوز با کد پیگیری ${serialRef} دریافت شد.`
          : 'مبلغ به پورت سریال پوز ارسال شد. پس از کشیدن کارت روی پوز ثبت کنید.',
        requiresManualConfirm: !serialRef,
      };
    } catch {
      return {
        success: false,
        posRef: '',
        message: 'پورت سریال انتخاب نشد یا اتصال برقرار نگردید.',
        requiresManualConfirm: true,
      };
    }
  }

  return {
    success: true,
    posRef: '',
    message: 'آماده ثبت تراکنش پوز.',
    requiresManualConfirm: true,
  };
}
