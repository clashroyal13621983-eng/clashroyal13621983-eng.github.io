import type { CurrencyUnit, Customer, LedgerTransaction, SharedAiContext } from '../types';
import {
  formatMoney,
  formatPersianDate,
  getPaymentMethodLabel,
  getTodayISO,
  isOverdueCustomer,
} from './format';

function daysBetweenISO(olderISO: string, newerISO: string): number {
  const [y1, m1, d1] = olderISO.split('-').map(Number);
  const [y2, m2, d2] = newerISO.split('-').map(Number);
  const t1 = new Date(y1, m1 - 1, d1, 12, 0, 0).getTime();
  const t2 = new Date(y2, m2 - 1, d2, 12, 0, 0).getTime();
  if (Number.isNaN(t1) || Number.isNaN(t2)) return 0;
  return Math.max(0, Math.floor((t2 - t1) / 86_400_000));
}

export interface AssistantCustomerSnapshot {
  id: string;
  name: string;
  hasPhone: boolean;
  totalDebtFormatted: string;
  totalPaidFormatted: string;
  remainingBalance: number;
  remainingBalanceFormatted: string;
  status: 'بدهکار' | 'تسویه شده' | 'بستانکار';
  dueDateJalali: string | null;
  isOverdue: boolean;
  overdueDays: number;
  hasNeverPaid: boolean;
  oldestDebtDateJalali: string | null;
  daysSinceOldestDebt: number | null;
  overOneMonthDebtor: boolean;
  lastActivityDateJalali: string | null;
  lastPaymentDateJalali: string | null;
  lastPaymentAmountFormatted: string | null;
  paymentCount: number;
  latePaymentCount: number;
  frequentLatePayer: boolean;
}

export interface AssistantSnapshot {
  appId: 'debtors';
  todayISO: string;
  todayJalali: string;
  currency: CurrencyUnit;
  connectedSources: {
    debtors: true;
    mrfifa: boolean;
  };
  mrfifaNote: string;
  summary: {
    totalCustomers: number;
    debtorCount: number;
    settledCount: number;
    creditCount: number;
    overdueCount: number;
    overOneMonthCount: number;
    neverPaidDebtorCount: number;
    totalRemainingFormatted: string;
    totalPaidFormatted: string;
    highestDebtor: { name: string; remainingBalanceFormatted: string } | null;
    todaysNewDebtorCount: number;
    todaysNewDebtCount: number;
    todaysNewDebtTotalFormatted: string;
    todaysPaymentCount: number;
    todaysPaymentTotalFormatted: string;
  };
  customers: AssistantCustomerSnapshot[];
  oldestDebts: {
    customerName: string;
    amountFormatted: string;
    dateJalali: string;
    daysAgo: number;
    description: string;
  }[];
  todaysNewDebts: {
    customerName: string;
    amountFormatted: string;
    description: string;
  }[];
  todaysPayments: {
    customerName: string;
    amountFormatted: string;
    methodLabel: string;
    description: string;
  }[];
  dataAvailability: {
    transactionsLoaded: boolean;
    hasDueDates: boolean;
    hasEnoughHistoryForLatePattern: boolean;
    note: string;
  };
}

/**
 * Deterministic read-only financial context builder.
 * Every balance, count, daily debt/payment sum, and last payment date is computed
 * strictly in TypeScript from verified app data so the AI model never guesses or calculates.
 */
export function buildAssistantSnapshot(
  customers: Customer[],
  transactions: LedgerTransaction[],
  currency: CurrencyUnit,
  transactionsLoaded: boolean,
  sharedAiContext?: SharedAiContext | null
): AssistantSnapshot {
  const todayISO = getTodayISO();
  const custById = new Map(customers.map((c) => [c.id, c]));

  const txByCustomer = new Map<string, LedgerTransaction[]>();
  for (const tx of transactions) {
    const arr = txByCustomer.get(tx.customerId) || [];
    arr.push(tx);
    txByCustomer.set(tx.customerId, arr);
  }

  let totalRemaining = 0;
  let totalPaid = 0;
  let debtorCount = 0;
  let settledCount = 0;
  let creditCount = 0;
  let overdueCount = 0;
  let overOneMonthCount = 0;
  let neverPaidDebtorCount = 0;
  let hasDueDates = false;
  let customersWithMultiplePayments = 0;

  const customerSnapshots: AssistantCustomerSnapshot[] = [];
  const activeDebtsAll: {
    customerName: string;
    amount: number;
    dateISO: string;
    description: string;
  }[] = [];

  for (const c of customers) {
    const cTxs = txByCustomer.get(c.id) || [];
    const activeDebts = cTxs
      .filter((t) => t.type === 'debt' && t.status !== 'reversed' && t.entryKind !== 'reversal')
      .sort((a, b) => a.date.localeCompare(b.date));
    const activePayments = cTxs
      .filter(
        (t) =>
          t.type === 'payment' &&
          t.status !== 'reversed' &&
          t.entryKind !== 'reversal' &&
          t.entryKind !== 'opening'
      )
      .sort((a, b) => b.date.localeCompare(a.date));

    if (activePayments.length >= 2) customersWithMultiplePayments += 1;
    if (c.dueDate) hasDueDates = true;

    const overdue = isOverdueCustomer(c, todayISO);
    const overdueDays = overdue && c.dueDate ? daysBetweenISO(c.dueDate, todayISO) : 0;

    let oldestDebtISO: string | null = null;
    if (c.balance > 0 && activeDebts.length > 0) {
      oldestDebtISO = activeDebts[0].date;
      for (const d of activeDebts) {
        activeDebtsAll.push({
          customerName: c.name,
          amount: d.amount,
          dateISO: d.date,
          description: d.description || 'بدهی',
        });
      }
    }

    const daysSinceOldestDebt = oldestDebtISO ? daysBetweenISO(oldestDebtISO, todayISO) : null;
    const overOneMonth = Boolean(
      c.balance > 0 && daysSinceOldestDebt !== null && daysSinceOldestDebt >= 30
    );

    const lastPayment = activePayments[0] || null;

    let latePaymentCount = 0;
    if (activePayments.length >= 2 && activeDebts.length > 0) {
      const sortedAll = [...activeDebts, ...activePayments].sort((a, b) =>
        a.date.localeCompare(b.date)
      );
      let openDebtDate: string | null = null;
      for (const entry of sortedAll) {
        if (entry.type === 'debt' && !openDebtDate) {
          openDebtDate = entry.date;
        } else if (entry.type === 'payment' && openDebtDate) {
          if (daysBetweenISO(openDebtDate, entry.date) > 30) {
            latePaymentCount += 1;
          }
          openDebtDate = null;
        }
      }
    }

    if (c.balance > 0) {
      debtorCount += 1;
      totalRemaining += c.balance;
      if (overdue) overdueCount += 1;
      if (overOneMonth) overOneMonthCount += 1;
      if (c.totalPaid === 0) neverPaidDebtorCount += 1;
    } else if (c.balance < 0) {
      creditCount += 1;
    } else {
      settledCount += 1;
    }
    totalPaid += c.totalPaid;

    customerSnapshots.push({
      id: c.id,
      name: c.name,
      hasPhone: Boolean(c.phone.trim()),
      totalDebtFormatted: formatMoney(c.totalDebt, currency),
      totalPaidFormatted: formatMoney(c.totalPaid, currency),
      remainingBalance: c.balance,
      remainingBalanceFormatted: formatMoney(c.balance, currency),
      status: c.balance > 0 ? 'بدهکار' : c.balance < 0 ? 'بستانکار' : 'تسویه شده',
      dueDateJalali: c.dueDate ? formatPersianDate(c.dueDate) : null,
      isOverdue: overdue,
      overdueDays,
      hasNeverPaid: c.balance > 0 && c.totalPaid === 0,
      oldestDebtDateJalali: oldestDebtISO ? formatPersianDate(oldestDebtISO) : null,
      daysSinceOldestDebt,
      overOneMonthDebtor: overOneMonth,
      lastActivityDateJalali: c.lastTransactionDate ? formatPersianDate(c.lastTransactionDate) : null,
      lastPaymentDateJalali: lastPayment ? formatPersianDate(lastPayment.date) : null,
      lastPaymentAmountFormatted: lastPayment ? formatMoney(lastPayment.amount, currency) : null,
      paymentCount: activePayments.length,
      latePaymentCount,
      frequentLatePayer: latePaymentCount >= 2,
    });
  }

  customerSnapshots.sort((a, b) => b.remainingBalance - a.remainingBalance);

  const highest = customerSnapshots.find((c) => c.remainingBalance > 0) || null;

  const todaysNewDebtsRaw = transactions.filter(
    (t) =>
      t.type === 'debt' &&
      t.date === todayISO &&
      t.status !== 'reversed' &&
      t.entryKind !== 'reversal'
  );
  const todaysNewDebtorIds = new Set(todaysNewDebtsRaw.map((t) => t.customerId));
  const todaysNewDebtTotal = todaysNewDebtsRaw.reduce((sum, d) => sum + d.amount, 0);
  const todaysNewDebts = todaysNewDebtsRaw.map((d) => ({
    customerName: custById.get(d.customerId)?.name || 'مشتری',
    amountFormatted: formatMoney(d.amount, currency),
    description: d.description || 'بدهی جدید',
  }));

  const todaysPaymentsList = transactions
    .filter(
      (t) =>
        t.type === 'payment' &&
        t.date === todayISO &&
        t.status !== 'reversed' &&
        t.entryKind !== 'reversal' &&
        t.entryKind !== 'opening'
    )
    .map((t) => ({
      customerName: custById.get(t.customerId)?.name || 'مشتری',
      amount: t.amount,
      amountFormatted: formatMoney(t.amount, currency),
      methodLabel: getPaymentMethodLabel(t.paymentMethod) || 'نقدی',
      description: t.description || '',
    }));

  const todaysPaymentTotal = todaysPaymentsList.reduce((sum, p) => sum + p.amount, 0);

  const oldestDebts = activeDebtsAll
    .sort((a, b) => a.dateISO.localeCompare(b.dateISO))
    .slice(0, 12)
    .map((d) => ({
      customerName: d.customerName,
      amountFormatted: formatMoney(d.amount, currency),
      dateJalali: formatPersianDate(d.dateISO),
      daysAgo: daysBetweenISO(d.dateISO, todayISO),
      description: d.description,
    }));

  const hasEnoughHistoryForLatePattern = customersWithMultiplePayments > 0;

  return {
    appId: 'debtors',
    todayISO,
    todayJalali: formatPersianDate(todayISO),
    currency,
    connectedSources: {
      debtors: true,
      mrfifa: Boolean(sharedAiContext?.mrfifaSummary?.trim()),
    },
    mrfifaNote: sharedAiContext?.mrfifaSummary?.trim()
      ? `خلاصه زنده دریافت‌شده از نرم‌افزار MRFIFA: ${sharedAiContext.mrfifaSummary.trim()}`
      : 'کانال همگام‌سازی زنده با MRFIFA فعال است، اما هنوز خلاصه فعالیت جدیدی از سمت MRFIFA ثبت نشده است.',
    summary: {
      totalCustomers: customers.length,
      debtorCount,
      settledCount,
      creditCount,
      overdueCount,
      overOneMonthCount,
      neverPaidDebtorCount,
      totalRemainingFormatted: formatMoney(totalRemaining, currency),
      totalPaidFormatted: formatMoney(totalPaid, currency),
      highestDebtor: highest
        ? {
            name: highest.name,
            remainingBalanceFormatted: highest.remainingBalanceFormatted,
          }
        : null,
      todaysNewDebtorCount: todaysNewDebtorIds.size,
      todaysNewDebtCount: todaysNewDebtsRaw.length,
      todaysNewDebtTotalFormatted: formatMoney(todaysNewDebtTotal, currency),
      todaysPaymentCount: todaysPaymentsList.length,
      todaysPaymentTotalFormatted: formatMoney(todaysPaymentTotal, currency),
    },
    customers: customerSnapshots.slice(0, 150),
    oldestDebts,
    todaysNewDebts,
    todaysPayments: todaysPaymentsList.map(
      ({ customerName, amountFormatted, methodLabel, description }) => ({
        customerName,
        amountFormatted,
        methodLabel,
        description,
      })
    ),
    dataAvailability: {
      transactionsLoaded,
      hasDueDates,
      hasEnoughHistoryForLatePattern,
      note: hasEnoughHistoryForLatePattern
        ? 'تاریخچه کافی برای بررسی تأخیرهای تکراری موجود است.'
        : 'سابقه کافی از پرداخت‌های چندمرحله‌ای برای تشخیص بدحسابی تکراری هنوز ثبت نشده است.',
    },
  };
}

/** Deterministic matching of a Persian customer name mentioned in a voice/text command. */
export function matchCustomerByName(customers: Customer[], rawName: string): Customer | null {
  const clean = rawName.trim().toLowerCase();
  if (!clean) return null;
  const exact = customers.find((c) => c.name.trim().toLowerCase() === clean);
  if (exact) return exact;
  const partial = customers.filter(
    (c) =>
      c.name.trim().toLowerCase().includes(clean) || clean.includes(c.name.trim().toLowerCase())
  );
  return partial.length === 1 ? partial[0] : null;
}

/** Prevent duplicate financial entries when the user repeats or double-confirms a command. */
export function detectDuplicateTransaction(
  transactions: LedgerTransaction[],
  customerId: string,
  type: 'debt' | 'payment',
  amount: number,
  dateISO: string
): LedgerTransaction | null {
  return (
    transactions.find(
      (t) =>
        t.customerId === customerId &&
        t.type === type &&
        t.amount === Math.round(amount) &&
        t.date === dateISO &&
        t.status !== 'reversed' &&
        t.entryKind !== 'reversal'
    ) ?? null
  );
}
