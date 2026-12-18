import type * as XLSXTypes from 'xlsx';
import {
  getPaymentMethodLabel,
  normalizePaymentMethod,
  type TransactionRecord,
} from '../types/gamenet';
import { formatDurationHMS, formatToman } from './jalali';

export interface PerConsoleExportRow {
  stationNumber: 1 | 2 | 3 | 4;
  sessions: number;
  durationSeconds: number;
  cash: number;
  pos: number;
  cardToCard: number;
  revenue: number;
  overhead: number;
  profit: number;
}

export interface MonthlyExportRow {
  monthKey: string;
  label: string;
  cash: number;
  pos: number;
  cardToCard: number;
  total: number;
  netProfit: number;
  txCount: number;
}

export interface ReportExportPayload {
  periodMode: 'daily' | 'monthly';
  periodLabel: string;
  fileSlug: string;
  methodFilterLabel: string;
  generatedAtLabel: string;
  summary: {
    totalRevenue: number;
    totalCash: number;
    totalPos: number;
    totalCardToCard: number;
    totalCost: number;
    netProfit: number;
    totalSeconds: number;
    sessionCount: number;
    daysCount: number;
  };
  perConsoleRows: PerConsoleExportRow[];
  monthlySeries: MonthlyExportRow[];
  transactions: TransactionRecord[];
}

function setSheetRtl(ws: XLSXTypes.WorkSheet) {
  ws['!views'] = [{ RTL: true }];
}

export async function exportReportToExcel(
  payload: ReportExportPayload,
): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };

  const reportTitle =
    payload.periodMode === 'daily'
      ? `گزارش روزانه گیم نت mrfifa — ${payload.periodLabel}`
      : `گزارش ماهانه گیم نت mrfifa — ${payload.periodLabel}`;

  // Sheet 1: Summary & Per-Console Breakdown
  const summaryRows: (string | number)[][] = [
    [reportTitle],
    ['تاریخ تهیه گزارش', payload.generatedAtLabel, 'فیلتر پرداخت', payload.methodFilterLabel],
    [],
    ['شاخص مالی', 'مقدار', 'واحد'],
    ['کل درآمد دوره', payload.summary.totalRevenue, 'تومان'],
    ['جمع تسویه نقدی', payload.summary.totalCash, 'تومان'],
    ['جمع پوز کارت', payload.summary.totalPos, 'تومان'],
    ['جمع کارت به کارت', payload.summary.totalCardToCard, 'تومان'],
    ['هزینه کسرشده دوره', payload.summary.totalCost, 'تومان'],
    ['سود خالص کل', payload.summary.netProfit, 'تومان'],
    ['تعداد کل تراکنش‌ها', payload.summary.sessionCount, 'مورد'],
    ['مجموع زمان بازی', formatDurationHMS(payload.summary.totalSeconds), 'ساعت'],
    [],
    ['آمار تفکیکی دستگاه‌های 1 تا 4'],
    [
      'دستگاه',
      'تعداد بازی',
      'مجموع زمان',
      'نقدی (تومان)',
      'پوز کارت (تومان)',
      'کارت به کارت (تومان)',
      'کل درآمد (تومان)',
      'هزینه کسرشده (تومان)',
      'سود خالص (تومان)',
    ],
    ...payload.perConsoleRows.map((row) => [
      `دستگاه ${row.stationNumber}`,
      row.sessions,
      formatDurationHMS(row.durationSeconds),
      row.cash,
      row.pos,
      row.cardToCard,
      row.revenue,
      row.overhead,
      row.profit,
    ]),
    [
      'جمع کل دستگاه‌ها',
      payload.perConsoleRows.reduce((s, r) => s + r.sessions, 0),
      formatDurationHMS(
        payload.perConsoleRows.reduce((s, r) => s + r.durationSeconds, 0),
      ),
      payload.perConsoleRows.reduce((s, r) => s + r.cash, 0),
      payload.perConsoleRows.reduce((s, r) => s + r.pos, 0),
      payload.perConsoleRows.reduce((s, r) => s + r.cardToCard, 0),
      payload.perConsoleRows.reduce((s, r) => s + r.revenue, 0),
      payload.perConsoleRows.reduce((s, r) => s + r.overhead, 0),
      payload.perConsoleRows.reduce((s, r) => s + r.profit, 0),
    ],
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 24 },
    { wch: 18 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 20 },
    { wch: 18 },
  ];
  setSheetRtl(wsSummary);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'خلاصه و دستگاه‌ها');

  // Sheet 2: Transactions Ledger
  const txHeader = [
    'ردیف',
    'تاریخ شمسی',
    'ساعت',
    'بخش / دستگاه',
    'نوع تراکنش',
    'تعداد دسته',
    'مدت زمان',
    'روش پرداخت',
    'کد پیگیری / ۴ رقم کارت',
    'مبلغ (تومان)',
    'توضیحات',
  ];
  const txRows = payload.transactions.map((t, idx) => [
    idx + 1,
    t.jalaliDate,
    t.jalaliTime,
    t.stationNumber === 0
      ? t.type === 'buffet'
        ? 'بوفه و کافه'
        : t.type === 'coffee'
          ? 'بار قهوه'
          : 'تسویه بدهی'
      : `دستگاه ${t.stationNumber}`,
    t.type === 'debt_payment'
      ? 'تسویه بدهی'
      : t.type === 'buffet'
        ? 'سفارش بوفه'
        : t.type === 'coffee'
          ? 'سفارش قهوه'
          : 'جلسه بازی',
    t.type === 'session' ? t.controllers : '-',
    t.type === 'session' ? formatDurationHMS(t.durationSeconds) : '-',
    getPaymentMethodLabel(t.paymentMethod),
    t.posRef || '-',
    t.amount,
    t.note || '-',
  ]);
  const wsTx = XLSX.utils.aoa_to_sheet([txHeader, ...txRows]);
  wsTx['!cols'] = [
    { wch: 8 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
    { wch: 14 },
    { wch: 12 },
    { wch: 14 },
    { wch: 16 },
    { wch: 22 },
    { wch: 16 },
    { wch: 28 },
  ];
  setSheetRtl(wsTx);
  XLSX.utils.book_append_sheet(wb, wsTx, 'ریز تراکنش‌ها');

  // Sheet 3: Monthly Comparison
  if (payload.monthlySeries.length > 0) {
    const monthlyHeader = [
      'ماه شمسی',
      'تعداد تراکنش',
      'نقدی (تومان)',
      'پوز کارت (تومان)',
      'کارت به کارت (تومان)',
      'کل درآمد (تومان)',
      'سود خالص (تومان)',
    ];
    const monthlyRows = payload.monthlySeries.map((m) => [
      m.label,
      m.txCount,
      m.cash,
      m.pos,
      m.cardToCard,
      m.total,
      m.netProfit,
    ]);
    const wsMonthly = XLSX.utils.aoa_to_sheet([monthlyHeader, ...monthlyRows]);
    wsMonthly['!cols'] = [
      { wch: 20 },
      { wch: 14 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
    ];
    setSheetRtl(wsMonthly);
    XLSX.utils.book_append_sheet(wb, wsMonthly, 'مقایسه ماهانه');
  }

  const safeSlug = payload.fileSlug.replace(/[^\w\u0600-\u06FF-]+/g, '-');
  XLSX.writeFile(wb, `mrfifa-${payload.periodMode}-${safeSlug}.xlsx`);
}

// ============================================================================
// High-DPI Canvas-to-PDF Generator (Native browser RTL Persian + English digits)
// ============================================================================

const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN_X = 64;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FONT_FA = '"Vazirmatn", "Rubik", "Tahoma", system-ui, sans-serif';
const FONT_NUM = '"Oxanium", "JetBrains Mono", "Vazirmatn", sans-serif';

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function drawCellText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  w: number,
  opts: {
    align?: 'right' | 'center' | 'left';
    color?: string;
    font?: string;
    ltr?: boolean;
  } = {},
) {
  ctx.save();
  ctx.font = opts.font || `500 18px ${FONT_FA}`;
  ctx.fillStyle = opts.color || '#0f172a';
  ctx.textBaseline = 'middle';
  ctx.direction = opts.ltr ? 'ltr' : 'rtl';
  const safe = fitText(ctx, text, Math.max(12, w - 12));
  if (opts.align === 'center') {
    ctx.textAlign = 'center';
    ctx.fillText(safe, x + w / 2, y);
  } else if (opts.align === 'left') {
    ctx.textAlign = 'left';
    ctx.fillText(safe, x + 8, y);
  } else {
    ctx.textAlign = 'right';
    ctx.fillText(safe, x + w - 8, y);
  }
  ctx.restore();
}

function createA4PageCanvas(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return { canvas, ctx };
}

function drawPageHeader(
  ctx: CanvasRenderingContext2D,
  payload: ReportExportPayload,
  compact: boolean,
): number {
  const headerH = compact ? 92 : 126;
  ctx.save();
  ctx.fillStyle = '#0b1726';
  ctx.fillRect(0, 0, PAGE_W, headerH);
  ctx.fillStyle = '#10b981';
  ctx.fillRect(0, headerH - 5, PAGE_W, 5);

  // Brand title on left
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${compact ? 30 : 38}px "Orbitron", ${FONT_NUM}`;
  ctx.fillText('MRFIFA', MARGIN_X, compact ? 45 : 52);

  if (!compact) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = `500 15px ${FONT_FA}`;
    ctx.fillText('GameNet Management Report', MARGIN_X, 90);
  }

  // Persian title & metadata on right
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${compact ? 24 : 30}px ${FONT_FA}`;
  const titleText =
    payload.periodMode === 'daily'
      ? `گزارش مالی روزانه — ${payload.periodLabel}`
      : `گزارش مالی ماهانه — ${payload.periodLabel}`;
  ctx.fillText(titleText, PAGE_W - MARGIN_X, compact ? 45 : 46);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = `500 16px ${FONT_FA}`;
  if (!compact) {
    ctx.fillText(
      `روش پرداخت: ${payload.methodFilterLabel}   |   تاریخ صدور: ${payload.generatedAtLabel}`,
      PAGE_W - MARGIN_X,
      88,
    );
  }
  ctx.restore();
  return headerH + 26;
}

function drawPageFooter(
  ctx: CanvasRenderingContext2D,
  pageIndex: number,
  totalPages: number,
) {
  ctx.save();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, PAGE_H - 58);
  ctx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 58);
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#64748b';
  ctx.font = `500 15px ${FONT_FA}`;
  ctx.textAlign = 'right';
  ctx.fillText('گیم‌نت mrfifa — خروجی رسمی گزارش مالی', PAGE_W - MARGIN_X, PAGE_H - 34);

  ctx.textAlign = 'left';
  ctx.font = `600 15px ${FONT_FA}`;
  ctx.fillText(`صفحه ${pageIndex} از ${totalPages}`, MARGIN_X, PAGE_H - 34);
  ctx.restore();
}

export async function exportReportToPdf(
  payload: ReportExportPayload,
): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed even if font readiness rejects
    }
  }

  const pages: HTMLCanvasElement[] = [];
  let { canvas, ctx } = createA4PageCanvas();
  pages.push(canvas);
  let y = drawPageHeader(ctx, payload, false);

  // 1. KPI Summary Strip (5 cards from right to left)
  const kpiCards = [
    {
      label: payload.periodMode === 'daily' ? 'کل درآمد روز' : 'کل درآمد ماه',
      value: `${formatToman(payload.summary.totalRevenue)} تومان`,
      sub: `${payload.summary.sessionCount} تراکنش · ${formatDurationHMS(payload.summary.totalSeconds)}`,
      border: '#cbd5e1',
      bg: '#f8fafc',
      valColor: '#0f172a',
    },
    {
      label: 'جمع تسویه نقدی',
      value: `${formatToman(payload.summary.totalCash)} تومان`,
      sub: `سهم ${
        payload.summary.totalRevenue > 0
          ? Math.round((payload.summary.totalCash / payload.summary.totalRevenue) * 100)
          : 0
      }% از فروش`,
      border: '#bbf7d0',
      bg: '#f0fdf4',
      valColor: '#047857',
    },
    {
      label: 'جمع پوز کارت',
      value: `${formatToman(payload.summary.totalPos)} تومان`,
      sub: `سهم ${
        payload.summary.totalRevenue > 0
          ? Math.round((payload.summary.totalPos / payload.summary.totalRevenue) * 100)
          : 0
      }% از فروش`,
      border: '#bae6fd',
      bg: '#f0f9ff',
      valColor: '#0369a1',
    },
    {
      label: 'جمع کارت به کارت',
      value: `${formatToman(payload.summary.totalCardToCard)} تومان`,
      sub: `سهم ${
        payload.summary.totalRevenue > 0
          ? Math.round(
              (payload.summary.totalCardToCard / payload.summary.totalRevenue) *
                100,
            )
          : 0
      }% از فروش`,
      border: '#ddd6fe',
      bg: '#f5f3ff',
      valColor: '#6d28d9',
    },
    {
      label: 'سود خالص دوره',
      value: `${formatToman(payload.summary.netProfit)} تومان`,
      sub: `هزینه کسرشده: ${formatToman(payload.summary.totalCost)}`,
      border: '#cbd5e1',
      bg: '#f8fafc',
      valColor: payload.summary.netProfit >= 0 ? '#047857' : '#be123c',
    },
  ];

  const cardGap = 12;
  const cardW = (CONTENT_W - cardGap * 4) / 5;
  const cardH = 112;
  kpiCards.forEach((card, idx) => {
    // RTL visual order: card 0 on far right
    const cx = PAGE_W - MARGIN_X - cardW * (idx + 1) - cardGap * idx;
    ctx.save();
    drawRoundRect(ctx, cx, y, cardW, cardH, 12);
    ctx.fillStyle = card.bg;
    ctx.fill();
    ctx.strokeStyle = card.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#475569';
    ctx.font = `600 14px ${FONT_FA}`;
    ctx.fillText(fitText(ctx, card.label, cardW - 22), cx + cardW - 11, y + 14);

    ctx.fillStyle = card.valColor;
    ctx.font = `700 19px ${FONT_NUM}`;
    ctx.fillText(fitText(ctx, card.value, cardW - 22), cx + cardW - 11, y + 44);

    ctx.fillStyle = '#64748b';
    ctx.font = `500 12px ${FONT_FA}`;
    ctx.fillText(fitText(ctx, card.sub, cardW - 22), cx + cardW - 11, y + 82);
    ctx.restore();
  });
  y += cardH + 28;

  // 2. Per-Console Breakdown Table (Consoles 1 to 4)
  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 20px ${FONT_FA}`;
  ctx.fillText('آمار و سود تفکیکی هر دستگاه (1 تا 4)', PAGE_W - MARGIN_X, y + 12);
  ctx.restore();
  y += 34;

  // Columns defined from RIGHT to LEFT
  const consoleCols = [
    { label: 'دستگاه', w: 110, align: 'right' as const },
    { label: 'بازی', w: 68, align: 'center' as const },
    { label: 'مجموع زمان', w: 116, align: 'center' as const },
    { label: 'نقدی', w: 135, align: 'center' as const },
    { label: 'پوز کارت', w: 135, align: 'center' as const },
    { label: 'کارت به کارت', w: 135, align: 'center' as const },
    { label: 'کل درآمد', w: 140, align: 'center' as const },
    { label: 'هزینه دوره', w: 125, align: 'center' as const },
    { label: 'سود خالص', w: CONTENT_W - 964, align: 'left' as const },
  ];

  const drawRtlTableRow = (
    targetCtx: CanvasRenderingContext2D,
    rowY: number,
    rowH: number,
    cols: { w: number; align: 'right' | 'center' | 'left' }[],
    cells: { text: string; color?: string; font?: string; ltr?: boolean }[],
    bg: string,
    border = '#e2e8f0',
  ) => {
    targetCtx.save();
    targetCtx.fillStyle = bg;
    targetCtx.fillRect(MARGIN_X, rowY, CONTENT_W, rowH);
    targetCtx.strokeStyle = border;
    targetCtx.lineWidth = 1;
    targetCtx.strokeRect(MARGIN_X, rowY, CONTENT_W, rowH);

    let cursorRight = PAGE_W - MARGIN_X;
    cols.forEach((col, i) => {
      const colX = cursorRight - col.w;
      drawCellText(targetCtx, cells[i]?.text ?? '', colX, rowY + rowH / 2, col.w, {
        align: col.align,
        color: cells[i]?.color,
        font: cells[i]?.font,
        ltr: cells[i]?.ltr,
      });
      cursorRight = colX;
    });
    targetCtx.restore();
  };

  drawRtlTableRow(
    ctx,
    y,
    40,
    consoleCols,
    consoleCols.map((c) => ({
      text: c.label,
      color: '#ffffff',
      font: `700 15px ${FONT_FA}`,
    })),
    '#0f172a',
    '#0f172a',
  );
  y += 40;

  payload.perConsoleRows.forEach((row, idx) => {
    drawRtlTableRow(
      ctx,
      y,
      38,
      consoleCols,
      [
        { text: `دستگاه ${row.stationNumber}`, font: `700 15px ${FONT_FA}` },
        { text: String(row.sessions), font: `600 15px ${FONT_NUM}`, ltr: true },
        { text: formatDurationHMS(row.durationSeconds), font: `600 14px ${FONT_NUM}`, ltr: true },
        { text: formatToman(row.cash), color: '#047857', font: `600 15px ${FONT_NUM}`, ltr: true },
        { text: formatToman(row.pos), color: '#0369a1', font: `600 15px ${FONT_NUM}`, ltr: true },
        { text: formatToman(row.cardToCard), color: '#6d28d9', font: `600 15px ${FONT_NUM}`, ltr: true },
        { text: formatToman(row.revenue), font: `700 15px ${FONT_NUM}`, ltr: true },
        { text: formatToman(row.overhead), color: '#64748b', font: `500 14px ${FONT_NUM}`, ltr: true },
        {
          text: `${formatToman(row.profit)} ت`,
          color: row.profit >= 0 ? '#047857' : '#be123c',
          font: `700 15px ${FONT_FA}`,
        },
      ],
      idx % 2 === 0 ? '#ffffff' : '#f8fafc',
    );
    y += 38;
  });
  y += 28;

  // 3. Monthly Comparison Table (when monthly mode is active)
  if (payload.periodMode === 'monthly' && payload.monthlySeries.length > 0) {
    const recentMonths = payload.monthlySeries.slice(-6);
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 20px ${FONT_FA}`;
    ctx.fillText('مقایسه درآمد ماه‌های اخیر', PAGE_W - MARGIN_X, y + 12);
    ctx.restore();
    y += 34;

    const monthCols = [
      { label: 'ماه شمسی', w: 190, align: 'right' as const },
      { label: 'تعداد', w: 100, align: 'center' as const },
      { label: 'نقدی', w: 160, align: 'center' as const },
      { label: 'پوز کارت', w: 160, align: 'center' as const },
      { label: 'کارت به کارت', w: 160, align: 'center' as const },
      { label: 'کل درآمد', w: 170, align: 'center' as const },
      { label: 'سود خالص', w: CONTENT_W - 940, align: 'left' as const },
    ];

    drawRtlTableRow(
      ctx,
      y,
      38,
      monthCols,
      monthCols.map((c) => ({
        text: c.label,
        color: '#ffffff',
        font: `700 15px ${FONT_FA}`,
      })),
      '#1e293b',
      '#1e293b',
    );
    y += 38;

    recentMonths.forEach((m, idx) => {
      drawRtlTableRow(
        ctx,
        y,
        34,
        monthCols,
        [
          { text: m.label, font: `700 15px ${FONT_FA}` },
          { text: String(m.txCount), font: `600 15px ${FONT_NUM}`, ltr: true },
          { text: formatToman(m.cash), color: '#047857', font: `600 15px ${FONT_NUM}`, ltr: true },
          { text: formatToman(m.pos), color: '#0369a1', font: `600 15px ${FONT_NUM}`, ltr: true },
          { text: formatToman(m.cardToCard), color: '#6d28d9', font: `600 15px ${FONT_NUM}`, ltr: true },
          { text: formatToman(m.total), font: `700 15px ${FONT_NUM}`, ltr: true },
          {
            text: `${formatToman(m.netProfit)} ت`,
            color: m.netProfit >= 0 ? '#047857' : '#be123c',
            font: `700 15px ${FONT_FA}`,
          },
        ],
        idx % 2 === 0 ? '#ffffff' : '#f8fafc',
      );
      y += 34;
    });
    y += 28;
  }

  // 4. Transactions History Table (Paginated cleanly across A4 pages)
  const txCols = [
    { label: 'تاریخ و ساعت', w: 185, align: 'right' as const },
    { label: 'بخش', w: 130, align: 'center' as const },
    { label: 'دسته / مدت', w: 155, align: 'center' as const },
    { label: 'پرداخت', w: 115, align: 'center' as const },
    { label: 'پیگیری / کارت', w: 130, align: 'center' as const },
    { label: 'مبلغ (تومان)', w: 160, align: 'center' as const },
    { label: 'توضیحات', w: CONTENT_W - 875, align: 'left' as const },
  ];

  const ensureSpaceForRows = (neededHeight: number, repeatTxHeader: boolean) => {
    if (y + neededHeight <= PAGE_H - 80) return;
    const next = createA4PageCanvas();
    canvas = next.canvas;
    ctx = next.ctx;
    pages.push(canvas);
    y = drawPageHeader(ctx, payload, true);

    if (repeatTxHeader) {
      drawRtlTableRow(
        ctx,
        y,
        38,
        txCols,
        txCols.map((c) => ({
          text: c.label,
          color: '#ffffff',
          font: `700 15px ${FONT_FA}`,
        })),
        '#0f172a',
        '#0f172a',
      );
      y += 38;
    }
  };

  ensureSpaceForRows(115, false);

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 20px ${FONT_FA}`;
  ctx.fillText(
    `ریز تراکنش‌های ثبت‌شده (${payload.transactions.length} مورد)`,
    PAGE_W - MARGIN_X,
    y + 12,
  );
  ctx.restore();
  y += 34;

  drawRtlTableRow(
    ctx,
    y,
    38,
    txCols,
    txCols.map((c) => ({
      text: c.label,
      color: '#ffffff',
      font: `700 15px ${FONT_FA}`,
    })),
    '#0f172a',
    '#0f172a',
  );
  y += 38;

  if (payload.transactions.length === 0) {
    drawRtlTableRow(
      ctx,
      y,
      46,
      [{ w: CONTENT_W, align: 'center' }],
      [{ text: 'تراکنشی برای این بازه زمانی ثبت نشده است.', color: '#64748b' }],
      '#f8fafc',
    );
  } else {
    payload.transactions.forEach((tx, idx) => {
      ensureSpaceForRows(36, true);
      drawRtlTableRow(
        ctx,
        y,
        34,
        txCols,
        [
          {
            text: `${tx.jalaliDate}  ${tx.jalaliTime}`,
            font: `600 14px ${FONT_NUM}`,
            ltr: true,
          },
          {
            text:
              tx.type === 'debt_payment'
                ? 'تسویه بدهی'
                : tx.type === 'buffet'
                  ? 'بوفه و کافه'
                  : tx.type === 'coffee'
                    ? 'بار قهوه'
                    : `دستگاه ${tx.stationNumber}`,
            font: `600 15px ${FONT_FA}`,
          },
          {
            text:
              tx.type === 'session'
                ? `${tx.controllers} دسته · ${formatDurationHMS(tx.durationSeconds)}`
                : '-',
            font: `500 14px ${FONT_FA}`,
          },
          {
            text: getPaymentMethodLabel(tx.paymentMethod),
            color:
              normalizePaymentMethod(tx.paymentMethod) === 'pos'
                ? '#0369a1'
                : normalizePaymentMethod(tx.paymentMethod) === 'card_to_card'
                  ? '#6d28d9'
                  : '#047857',
            font: `700 14px ${FONT_FA}`,
          },
          {
            text: tx.posRef || '-',
            color: '#475569',
            font: `500 14px ${FONT_NUM}`,
            ltr: true,
          },
          {
            text: formatToman(tx.amount),
            font: `700 15px ${FONT_NUM}`,
            ltr: true,
          },
          {
            text: tx.note || '-',
            color: '#475569',
            font: `500 14px ${FONT_FA}`,
          },
        ],
        idx % 2 === 0 ? '#ffffff' : '#f8fafc',
      );
      y += 34;
    });
  }

  // Paint page footers on all generated pages
  const totalPages = pages.length;
  pages.forEach((pCanvas, idx) => {
    const pCtx = pCanvas.getContext('2d');
    if (pCtx) {
      drawPageFooter(pCtx, idx + 1, totalPages);
    }
  });

  // Compile A4 pages into a downloadable PDF (loaded on demand)
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pages.forEach((pCanvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = pCanvas.toDataURL('image/jpeg', 0.92);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const safeSlug = payload.fileSlug.replace(/[^\w\u0600-\u06FF-]+/g, '-');
  pdf.save(`mrfifa-${payload.periodMode}-${safeSlug}.pdf`);
}
