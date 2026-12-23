import {
  doc,
  serverTimestamp,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';
import {
  SCHEMA_LIMITS,
  normalizePaymentMethod,
  type CoffeeOrderRecord,
  type CreditLedgerEntry,
  type CustomerRecord,
  type DebtorRecord,
  type ExpenseRecord,
  type ShiftClosingRecord,
  type TournamentRecord,
  type TransactionRecord,
  type WaitlistEntry,
} from '../types/gamenet';
import { getJalaliStamp, toEnglishDigits } from './jalali';

const DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const JALALI_DATE_RE = /^[0-9]{4}\/[0-9]{2}\/[0-9]{2}$/;
const JALALI_MONTH_RE = /^[0-9]{4}\/[0-9]{2}$/;
const JALALI_TIME_RE = /^[0-9]{2}:[0-9]{2}:[0-9]{2}$/;

const BATCH_LIMIT = 300;

export function isValidFirestoreDocId(id: unknown): id is string {
  return typeof id === 'string' && DOC_ID_RE.test(id);
}

interface PendingWrite {
  ref: DocumentReference<DocumentData>;
  data: DocumentData | null; // null = delete
}

async function commitWriteOps(db: Firestore, ops: PendingWrite[]): Promise<void> {
  if (ops.length === 0) return;
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const chunk = ops.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.data === null) {
        batch.delete(op.ref);
      } else {
        batch.set(op.ref, op.data);
      }
    }
    try {
      await batch.commit();
    } catch {
      // Fall back to smaller individual writes so one already-existing immutable doc never blocks the rest
      for (const op of chunk) {
        try {
          const single = writeBatch(db);
          if (op.data === null) single.delete(op.ref);
          else single.set(op.ref, op.data);
          await single.commit();
        } catch {
          // Ignore single conflicting/invalid record
        }
      }
    }
  }
}

function clampNum(val: unknown, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function safeStamp(now = new Date()) {
  return getJalaliStamp(now);
}

function safeDate(val: unknown, fallback: string): string {
  return typeof val === 'string' && JALALI_DATE_RE.test(val) ? val : fallback;
}

function safeMonth(val: unknown, fallback: string): string {
  return typeof val === 'string' && JALALI_MONTH_RE.test(val) ? val : fallback;
}

function safeTime(val: unknown, fallback: string): string {
  return typeof val === 'string' && JALALI_TIME_RE.test(val) ? val : fallback;
}

function safeStationNum(val: unknown): 0 | 1 | 2 | 3 | 4 {
  const n = Number(val);
  return n === 1 || n === 2 || n === 3 || n === 4 ? n : 0;
}

function safeControllers(val: unknown): 1 | 2 | 3 | 4 {
  const n = Number(val);
  return n === 1 || n === 2 || n === 3 || n === 4 ? n : 2;
}

export interface SyncWorkspaceCollectionsParams {
  db: Firestore;
  workspaceId: string;
  transactions: TransactionRecord[];
  debtors: DebtorRecord[];
  coffeeOrders: CoffeeOrderRecord[];
  waitlist: WaitlistEntry[];
  customers: CustomerRecord[];
  expenses: ExpenseRecord[];
  shiftClosings: ShiftClosingRecord[];
  tournaments: TournamentRecord[];
  creditLedger: CreditLedgerEntry[];
  buffetPriceOverrides: Record<string, number>;
  previousBuffetPriceKeys?: string[];
  skipExistingIds?: {
    transactions?: Set<string>;
    debtors?: Set<string>;
    coffeeOrders?: Set<string>;
    waitlist?: Set<string>;
    customers?: Set<string>;
    expenses?: Set<string>;
    shiftClosings?: Set<string>;
    tournaments?: Set<string>;
    creditLedger?: Set<string>;
  };
}

/**
 * Uploads all operational collections to Firestore using strictly validated payloads
 * matching firestore.rules. Customers are committed before creditLedger to satisfy
 * the referential existsAfter(...) rule on creditLedger creation.
 */
export async function syncWorkspaceCollectionsToCloud(
  params: SyncWorkspaceCollectionsParams,
): Promise<void> {
  const { db, workspaceId, skipExistingIds } = params;
  if (!isValidFirestoreDocId(workspaceId)) return;

  const fallback = safeStamp();
  const baseOps: PendingWrite[] = [];

  // 1. Buffet price overrides (always overwrite / delete removed)
  const nextPriceKeys = new Set<string>();
  for (const [itemId, rawPrice] of Object.entries(params.buffetPriceOverrides || {})) {
    if (!isValidFirestoreDocId(itemId)) continue;
    nextPriceKeys.add(itemId);
    baseOps.push({
      ref: doc(db, 'workspaces', workspaceId, 'buffetPrices', itemId),
      data: {
        ownerId: workspaceId,
        price: clampNum(rawPrice, 0, SCHEMA_LIMITS.MAX_AMOUNT),
        updatedAt: serverTimestamp(),
      },
    });
  }
  for (const oldKey of params.previousBuffetPriceKeys || []) {
    if (!nextPriceKeys.has(oldKey) && isValidFirestoreDocId(oldKey)) {
      baseOps.push({
        ref: doc(db, 'workspaces', workspaceId, 'buffetPrices', oldKey),
        data: null,
      });
    }
  }

  // 2. Customers (committed before creditLedger)
  const knownCustomerIds = new Set<string>(skipExistingIds?.customers ?? []);
  for (const c of params.customers.slice(0, 250)) {
    if (!isValidFirestoreDocId(c.id)) continue;
    const name = String(c.name || '').trim().slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX);
    if (!name) continue;
    knownCustomerIds.add(c.id);
    if (skipExistingIds?.customers?.has(c.id)) continue;
    const lastVisit =
      typeof c.lastVisitJalali === 'string' &&
      (c.lastVisitJalali === '' || JALALI_DATE_RE.test(c.lastVisitJalali))
        ? c.lastVisitJalali
        : '';
    baseOps.push({
      ref: doc(db, 'workspaces', workspaceId, 'customers', c.id),
      data: {
        ownerId: workspaceId,
        name,
        phone: toEnglishDigits(c.phone || '').slice(0, SCHEMA_LIMITS.PHONE_MAX),
        parentPhone: toEnglishDigits(c.parentPhone || '').slice(0, SCHEMA_LIMITS.PHONE_MAX),
        accountBalance: clampNum(c.accountBalance ?? 0, -500000000, 500000000),
        visitsCount: clampNum(c.visitsCount, 0, 100000),
        totalPlayedMinutes: clampNum(c.totalPlayedMinutes, 0, 10000000),
        loyaltyMinutes: clampNum(c.loyaltyMinutes, 0, 10000000),
        totalSpent: clampNum(c.totalSpent, 0, 10000000000),
        freeHoursRedeemed: clampNum(c.freeHoursRedeemed, 0, 100000),
        defaultDiscountPercent: clampNum(c.defaultDiscountPercent, 0, 100),
        note: String(c.note || '').slice(0, 150),
        lastVisitJalali: lastVisit,
        createdAtMs: Math.max(0, Number(c.createdAtMs) || Date.now()),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
  }

  await commitWriteOps(db, baseOps);

  // 3. Remaining collections + creditLedger
  const ops: PendingWrite[] = [];

  for (const tx of params.transactions.slice(0, 300)) {
    if (!isValidFirestoreDocId(tx.id) || skipExistingIds?.transactions?.has(tx.id)) continue;
    const jDate = safeDate(tx.jalaliDate, fallback.jalaliDate);
    const txType =
      tx.type === 'session' ||
      tx.type === 'debt_payment' ||
      tx.type === 'buffet' ||
      tx.type === 'coffee'
        ? tx.type
        : 'session';
    const txMode =
      tx.mode === 'timed' ||
      tx.mode === 'open' ||
      tx.mode === 'debt' ||
      tx.mode === 'buffet' ||
      tx.mode === 'coffee'
        ? tx.mode
        : 'timed';
    ops.push({
      ref: doc(db, 'workspaces', workspaceId, 'transactions', tx.id),
      data: {
        ownerId: workspaceId,
        stationNumber: safeStationNum(tx.stationNumber),
        type: txType,
        controllers: safeControllers(tx.controllers),
        mode: txMode,
        startTimeMs: Math.max(0, Number(tx.startTimeMs) || 0),
        endTimeMs: Math.max(0, Number(tx.endTimeMs) || 0),
        durationSeconds: clampNum(tx.durationSeconds, 0, 864000),
        amount: clampNum(tx.amount, 0, 500000000),
        paymentMethod: normalizePaymentMethod(tx.paymentMethod),
        posRef: String(tx.posRef || '').slice(0, SCHEMA_LIMITS.POS_REF_MAX),
        jalaliDate: jDate,
        jalaliMonth: safeMonth(tx.jalaliMonth, jDate.slice(0, 7)),
        jalaliTime: safeTime(tx.jalaliTime, fallback.jalaliTime),
        note: String(tx.note || '').slice(0, SCHEMA_LIMITS.TX_NOTE_MAX),
        cardId: String(tx.cardId || '').slice(0, 64),
        cardLabel: String(tx.cardLabel || '').slice(0, 60),
        adjustmentAmount: clampNum(tx.adjustmentAmount ?? 0, -500000000, 500000000),
        createdAt: serverTimestamp(),
      },
    });
  }

  for (const deb of params.debtors.slice(0, 200)) {
    if (!isValidFirestoreDocId(deb.id) || skipExistingIds?.debtors?.has(deb.id)) continue;
    const firstName = String(deb.firstName || '').trim().slice(0, SCHEMA_LIMITS.FIRST_NAME_MAX);
    const lastName = String(deb.lastName || '').trim().slice(0, SCHEMA_LIMITS.LAST_NAME_MAX);
    const phone = toEnglishDigits(deb.phone || '').slice(0, SCHEMA_LIMITS.PHONE_MAX);
    if (!firstName) continue;
    const status =
      deb.status === 'unpaid' || deb.status === 'partial' || deb.status === 'paid'
        ? deb.status
        : 'unpaid';
    const settledMethod =
      deb.settledMethod === 'cash' ||
      deb.settledMethod === 'pos' ||
      deb.settledMethod === 'card_to_card'
        ? deb.settledMethod
        : 'none';
    ops.push({
      ref: doc(db, 'workspaces', workspaceId, 'debtors', deb.id),
      data: {
        ownerId: workspaceId,
        firstName,
        lastName,
        phone,
        amount: clampNum(deb.amount, 0, 500000000),
        originalAmount: clampNum(deb.originalAmount, 0, 500000000),
        stationNumber: safeStationNum(deb.stationNumber),
        durationSeconds: clampNum(deb.durationSeconds ?? 0, 0, 864000),
        jalaliDate: safeDate(deb.jalaliDate, fallback.jalaliDate),
        jalaliTime: safeTime(deb.jalaliTime, fallback.jalaliTime),
        status,
        note: String(deb.note || '').slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
        settledMethod,
        settledCardId: String(deb.settledCardId || '').slice(0, 64),
        settledRef: String(deb.settledRef || '').slice(0, SCHEMA_LIMITS.POS_REF_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
  }

  for (const order of params.coffeeOrders.slice(0, 100)) {
    if (!isValidFirestoreDocId(order.id) || skipExistingIds?.coffeeOrders?.has(order.id)) continue;
    const itemsSummary = String(order.itemsSummary || '').trim().slice(0, 200);
    if (!itemsSummary) continue;
    const status =
      order.status === 'queued' ||
      order.status === 'preparing' ||
      order.status === 'ready' ||
      order.status === 'delivered'
        ? order.status
        : 'queued';
    const paymentStatus =
      order.paymentStatus === 'paid_cash' ||
      order.paymentStatus === 'paid_pos' ||
      order.paymentStatus === 'paid_card_to_card' ||
      order.paymentStatus === 'added_to_station' ||
      order.paymentStatus === 'unpaid'
        ? order.paymentStatus
        : 'unpaid';
    ops.push({
      ref: doc(db, 'workspaces', workspaceId, 'coffeeOrders', order.id),
      data: {
        ownerId: workspaceId,
        stationNumber: safeStationNum(order.stationNumber),
        customerName: String(order.customerName || '').slice(0, 80),
        itemsSummary,
        totalAmount: clampNum(order.totalAmount, 0, 500000000),
        status,
        paymentStatus,
        jalaliDate: safeDate(order.jalaliDate, fallback.jalaliDate),
        jalaliTime: safeTime(order.jalaliTime, fallback.jalaliTime),
        note: String(order.note || '').slice(0, 150),
        createdAtMs: Math.max(0, Number(order.createdAtMs) || Date.now()),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
  }

  for (const w of params.waitlist.slice(0, 100)) {
    if (!isValidFirestoreDocId(w.id) || skipExistingIds?.waitlist?.has(w.id)) continue;
    const customerName = String(w.customerName || '').trim().slice(0, 80);
    if (!customerName) continue;
    ops.push({
      ref: doc(db, 'workspaces', workspaceId, 'waitlist', w.id),
      data: {
        ownerId: workspaceId,
        customerName,
        phone: toEnglishDigits(w.phone || '').slice(0, 20),
        controllers: safeControllers(w.controllers),
        preferredMinutes: clampNum(w.preferredMinutes, 0, 1440),
        note: String(w.note || '').slice(0, 150),
        jalaliDate: safeDate(w.jalaliDate, fallback.jalaliDate),
        jalaliTime: safeTime(w.jalaliTime, fallback.jalaliTime),
        createdAtMs: Math.max(0, Number(w.createdAtMs) || Date.now()),
        createdAt: serverTimestamp(),
      },
    });
  }

  for (const exp of params.expenses.slice(0, 250)) {
    if (!isValidFirestoreDocId(exp.id) || skipExistingIds?.expenses?.has(exp.id)) continue;
    const title = String(exp.title || '').trim().slice(0, 100);
    const amount = clampNum(exp.amount, 0, 500000000);
    if (!title || amount < 1) continue;
    const category =
      exp.category === 'buffet_stock' ||
      exp.category === 'maintenance' ||
      exp.category === 'utilities' ||
      exp.category === 'rent' ||
      exp.category === 'salary' ||
      exp.category === 'other'
        ? exp.category
        : 'other';
    const jDate = safeDate(exp.jalaliDate, fallback.jalaliDate);
    ops.push({
      ref: doc(db, 'workspaces', workspaceId, 'expenses', exp.id),
      data: {
        ownerId: workspaceId,
        title,
        category,
        amount,
        paymentMethod: normalizePaymentMethod(exp.paymentMethod),
        jalaliDate: jDate,
        jalaliMonth: safeMonth(exp.jalaliMonth, jDate.slice(0, 7)),
        jalaliTime: safeTime(exp.jalaliTime, fallback.jalaliTime),
        note: String(exp.note || '').slice(0, 150),
        createdAtMs: Math.max(0, Number(exp.createdAtMs) || Date.now()),
        createdAt: serverTimestamp(),
      },
    });
  }

  for (const sh of params.shiftClosings.slice(0, 100)) {
    if (!isValidFirestoreDocId(sh.id) || skipExistingIds?.shiftClosings?.has(sh.id)) continue;
    const operatorName = String(sh.operatorName || '').trim().slice(0, 60) || 'مدیر';
    const shiftLabel = String(sh.shiftLabel || '').trim().slice(0, 40) || 'شیفت';
    ops.push({
      ref: doc(db, 'workspaces', workspaceId, 'shiftClosings', sh.id),
      data: {
        ownerId: workspaceId,
        operatorName,
        shiftLabel,
        openingCash: clampNum(sh.openingCash, 0, 500000000),
        cashIncome: clampNum(sh.cashIncome, 0, 500000000),
        posIncome: clampNum(sh.posIncome, 0, 500000000),
        cardToCardIncome: clampNum(sh.cardToCardIncome, 0, 500000000),
        totalIncome: clampNum(sh.totalIncome, 0, 500000000),
        cashExpenses: clampNum(sh.cashExpenses, 0, 500000000),
        totalExpenses: clampNum(sh.totalExpenses, 0, 500000000),
        expectedCashInDrawer: clampNum(sh.expectedCashInDrawer, -500000000, 500000000),
        countedCash: clampNum(sh.countedCash, 0, 500000000),
        cashDifference: clampNum(sh.cashDifference, -500000000, 500000000),
        netProfit: clampNum(sh.netProfit, -500000000, 500000000),
        transactionsCount: clampNum(sh.transactionsCount, 0, 100000),
        note: String(sh.note || '').slice(0, 180),
        jalaliDate: safeDate(sh.jalaliDate, fallback.jalaliDate),
        jalaliTime: safeTime(sh.jalaliTime, fallback.jalaliTime),
        createdAtMs: Math.max(0, Number(sh.createdAtMs) || Date.now()),
        createdAt: serverTimestamp(),
      },
    });
  }

  for (const t of params.tournaments.slice(0, 30)) {
    if (!isValidFirestoreDocId(t.id) || skipExistingIds?.tournaments?.has(t.id)) continue;
    const title = String(t.title || '').trim().slice(0, 80);
    const size = t.size === 8 ? 8 : t.size === 4 ? 4 : null;
    if (!title || !size) continue;
    const players = Array.isArray(t.players)
      ? t.players.slice(0, size).map((p) => String(p || '').trim().slice(0, 80))
      : [];
    const expectedMatches = size === 4 ? 3 : 7;
    if (players.length !== size || players.some((p) => p.length === 0)) continue;
    if (!Array.isArray(t.matches) || t.matches.length !== expectedMatches) continue;
    const matches = t.matches.map((m) => ({
      id: String(m.id || 'm').slice(0, 24) || 'm',
      round: m.round === 1 || m.round === 2 || m.round === 3 ? m.round : 1,
      slot: m.slot === 0 || m.slot === 1 || m.slot === 2 || m.slot === 3 ? m.slot : 0,
      playerA: String(m.playerA || '').slice(0, 80),
      playerB: String(m.playerB || '').slice(0, 80),
      scoreA: clampNum(m.scoreA, -1, 99),
      scoreB: clampNum(m.scoreB, -1, 99),
      winner: String(m.winner || '').slice(0, 80),
    }));
    ops.push({
      ref: doc(db, 'workspaces', workspaceId, 'tournaments', t.id),
      data: {
        ownerId: workspaceId,
        title,
        size,
        entryFee: clampNum(t.entryFee, 0, 500000000),
        prizeNote: String(t.prizeNote || '').slice(0, 120),
        status: t.status === 'finished' ? 'finished' : 'active',
        champion: String(t.champion || '').slice(0, 80),
        players,
        matches,
        jalaliDate: safeDate(t.jalaliDate, fallback.jalaliDate),
        createdAtMs: Math.max(0, Number(t.createdAtMs) || Date.now()),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
  }

  for (const entry of params.creditLedger.slice(0, 300)) {
    if (!isValidFirestoreDocId(entry.id) || skipExistingIds?.creditLedger?.has(entry.id)) continue;
    if (!isValidFirestoreDocId(entry.customerId) || !knownCustomerIds.has(entry.customerId)) continue;
    const customerName = String(entry.customerName || '').trim().slice(0, 80);
    const amount = clampNum(entry.amount, 0, 500000000);
    if (!customerName || amount < 1) continue;
    const type =
      entry.type === 'charge' || entry.type === 'credit' || entry.type === 'parent_deposit'
        ? entry.type
        : 'charge';
    const paymentMethod =
      entry.paymentMethod === 'cash' ||
      entry.paymentMethod === 'pos' ||
      entry.paymentMethod === 'card_to_card' ||
      entry.paymentMethod === 'none'
        ? entry.paymentMethod
        : 'none';
    ops.push({
      ref: doc(db, 'workspaces', workspaceId, 'creditLedger', entry.id),
      data: {
        ownerId: workspaceId,
        customerId: entry.customerId,
        customerName,
        type,
        amount,
        balanceAfter: clampNum(entry.balanceAfter, -500000000, 500000000),
        paymentMethod,
        callerPhone: toEnglishDigits(entry.callerPhone || '').slice(0, 20),
        note: String(entry.note || '').slice(0, 180),
        status: 'confirmed',
        stationNumber: safeStationNum(entry.stationNumber),
        jalaliDate: safeDate(entry.jalaliDate, fallback.jalaliDate),
        jalaliTime: safeTime(entry.jalaliTime, fallback.jalaliTime),
        createdAtMs: Math.max(0, Number(entry.createdAtMs) || Date.now()),
        createdAt: serverTimestamp(),
      },
    });
  }

  await commitWriteOps(db, ops);
}
