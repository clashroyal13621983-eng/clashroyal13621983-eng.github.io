import {
  collection,
  doc,
  documentId,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  type CurrencyUnit,
  type Customer,
  type CustomerInput,
  type LedgerTransaction,
  LIMITS,
  PATTERNS,
  type PaymentMethod,
  type ReminderSettings,
  type ShopSettings,
  type TransactionEntryKind,
  type TransactionInput,
} from '../types';
import { getTodayISO, sanitizePhone } from '../utils/format';
import { normalizeBankCards, sanitizeCardNumber } from '../utils/reminderUtils';

function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function assertValidDate(date: string, optional: boolean): string {
  const cleaned = date.trim().slice(0, LIMITS.DATE_LEN);
  if (optional && cleaned === '') return '';
  if (!PATTERNS.REQUIRED_DATE.test(cleaned)) {
    throw new Error('تاریخ وارد شده معتبر نیست.');
  }
  return cleaned;
}

function assertValidAmount(amount: number): number {
  const rounded = Math.round(Number(amount));
  if (!Number.isFinite(rounded) || rounded <= 0 || rounded > LIMITS.AMOUNT_MAX) {
    throw new Error('مبلغ باید عددی مثبت و معتبر باشد.');
  }
  return rounded;
}

function normalizePaymentMethod(type: 'debt' | 'payment', method?: PaymentMethod): PaymentMethod {
  if (type === 'debt') return 'none';
  if (method === 'cash' || method === 'card_to_card' || method === 'pos') return method;
  return 'cash';
}

function deriveIdempotentDocId(idempotencyKey?: string): string | null {
  if (!idempotencyKey) return null;
  const clean = idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 110);
  if (clean.length < 6) return null;
  return `tx_${clean}`;
}

/**
 * Cursor-paginated full fetch of all customers owned by `uid`.
 * Uses documentId() tie-breaking so >200 customers are never truncated.
 */
export async function fetchAllCustomerDocs(uid: string): Promise<QueryDocumentSnapshot[]> {
  const results: QueryDocumentSnapshot[] = [];
  let cursor: QueryDocumentSnapshot | null = null;
  const pageSize = 200;

  while (true) {
    const q: Query<DocumentData> = cursor
      ? query(
          collection(db, 'customers'),
          where('ownerId', '==', uid),
          orderBy(documentId()),
          startAfter(cursor),
          limit(pageSize)
        )
      : query(
          collection(db, 'customers'),
          where('ownerId', '==', uid),
          orderBy(documentId()),
          limit(pageSize)
        );
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    results.push(...snap.docs);
    if (snap.docs.length < pageSize) break;
    cursor = snap.docs[snap.docs.length - 1];
  }
  return results;
}

/**
 * Cursor-paginated full fetch of any customer subcollection ('transactions', 'allocations', 'revisions').
 * Ensures backup, restore, delete, and balance verification never stop at 200 records.
 */
export async function fetchAllSubcollectionDocs(
  uid: string,
  customerId: string,
  sub: 'transactions' | 'allocations' | 'revisions'
): Promise<QueryDocumentSnapshot[]> {
  const results: QueryDocumentSnapshot[] = [];
  let cursor: QueryDocumentSnapshot | null = null;
  const pageSize = 200;

  while (true) {
    const q: Query<DocumentData> = cursor
      ? query(
          collection(db, 'customers', customerId, sub),
          where('ownerId', '==', uid),
          orderBy(documentId()),
          startAfter(cursor),
          limit(pageSize)
        )
      : query(
          collection(db, 'customers', customerId, sub),
          where('ownerId', '==', uid),
          orderBy(documentId()),
          limit(pageSize)
        );
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    results.push(...snap.docs);
    if (snap.docs.length < pageSize) break;
    cursor = snap.docs[snap.docs.length - 1];
  }
  return results;
}

/**
 * Checks whether an active non-reversal transaction with identical type, amount, and date
 * already exists for this customer (used in manual forms to prevent accidental duplicates).
 */
export async function findDuplicateTransaction(
  uid: string,
  customerId: string,
  type: 'debt' | 'payment',
  amount: number,
  dateISO: string,
  loadedTransactions?: LedgerTransaction[]
): Promise<LedgerTransaction | null> {
  const targetAmount = Math.round(Number(amount));
  const checkList = (items: LedgerTransaction[]) =>
    items.find(
      (t) =>
        t.customerId === customerId &&
        t.type === type &&
        t.amount === targetAmount &&
        t.date === dateISO &&
        t.status !== 'reversed' &&
        t.entryKind !== 'reversal'
    ) ?? null;

  if (loadedTransactions && loadedTransactions.length > 0) {
    const hit = checkList(loadedTransactions);
    if (hit) return hit;
  }

  try {
    const docs = await fetchAllSubcollectionDocs(uid, customerId, 'transactions');
    const all: LedgerTransaction[] = docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<LedgerTransaction, 'id'>),
    }));
    return checkList(all);
  } catch {
    return null;
  }
}

export async function saveShopSettings(
  uid: string,
  payload: {
    shopName: string;
    ownerName: string;
    shopPhone: string;
    currency: CurrencyUnit;
  },
  isNew: boolean
): Promise<void> {
  const path = `shopSettings/${uid}`;
  const shopName = clip(payload.shopName, LIMITS.SHOP_NAME_MAX) || 'دفتر حساب';
  const ownerName = clip(payload.ownerName, LIMITS.OWNER_NAME_MAX);
  const shopPhone = sanitizePhone(payload.shopPhone);
  const currency: CurrencyUnit = payload.currency === 'ریال' ? 'ریال' : 'تومان';

  try {
    const ref = doc(db, 'shopSettings', uid);
    if (isNew) {
      await setDoc(ref, {
        ownerId: uid,
        shopName,
        ownerName,
        shopPhone,
        currency,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      } satisfies Record<string, unknown> as Omit<ShopSettings, 'createdAt' | 'updatedAt'> & {
        createdAt: ReturnType<typeof serverTimestamp>;
        updatedAt: ReturnType<typeof serverTimestamp>;
      });
    } else {
      await updateDoc(ref, {
        shopName,
        ownerName,
        shopPhone,
        currency,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function saveReminderSettings(
  uid: string,
  reminderSettings: ReminderSettings,
  isNew: boolean,
  fallback: { shopName: string; ownerName: string; shopPhone: string; currency: CurrencyUnit }
): Promise<void> {
  const path = `shopSettings/${uid}`;
  const cleanCards = normalizeBankCards(reminderSettings.bankCards);
  const validDefaultCardId =
    cleanCards.length > 0
      ? cleanCards.some((c) => c.id === reminderSettings.defaultCardId)
        ? String(reminderSettings.defaultCardId)
        : cleanCards[0].id
      : '';
  const cleanCardNumber =
    cleanCards.length > 0
      ? cleanCards.find((c) => c.id === validDefaultCardId)?.number || cleanCards[0].number
      : sanitizeCardNumber(reminderSettings.cardNumber || '');

  const clean: ReminderSettings = {
    enabled: Boolean(reminderSettings.enabled),
    daysAfterDue: Math.min(180, Math.max(0, Math.round(Number(reminderSettings.daysAfterDue) || 0))),
    repeatEveryDays: Math.min(
      90,
      Math.max(1, Math.round(Number(reminderSettings.repeatEveryDays) || 7))
    ),
    minBalance: Math.min(
      LIMITS.AMOUNT_MAX,
      Math.max(0, Math.round(Number(reminderSettings.minBalance) || 0))
    ),
    tone:
      reminderSettings.tone === 'friendly' || reminderSettings.tone === 'formal'
        ? reminderSettings.tone
        : 'due',
    customTemplate: clip(reminderSettings.customTemplate || '', LIMITS.REMINDER_TEMPLATE_MAX),
    cardNumber: cleanCardNumber,
    bankCards: cleanCards,
    defaultCardId: validDefaultCardId,
  };

  try {
    const ref = doc(db, 'shopSettings', uid);
    if (isNew) {
      await setDoc(ref, {
        ownerId: uid,
        shopName: clip(fallback.shopName, LIMITS.SHOP_NAME_MAX) || 'دفتر حساب',
        ownerName: clip(fallback.ownerName, LIMITS.OWNER_NAME_MAX),
        shopPhone: sanitizePhone(fallback.shopPhone),
        currency: fallback.currency === 'ریال' ? 'ریال' : 'تومان',
        reminderSettings: clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        reminderSettings: clean,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function markCustomerReminded(customerId: string, dateISO: string): Promise<void> {
  const cleanDate = assertValidDate(dateISO, false);
  const path = `customers/${customerId}`;
  try {
    await updateDoc(doc(db, 'customers', customerId), {
      lastRemindedDate: cleanDate,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createCustomer(uid: string, input: CustomerInput): Promise<string> {
  const name = clip(input.name, LIMITS.CUSTOMER_NAME_MAX);
  if (!name) throw new Error('نام مشتری الزامی است.');

  const phone = sanitizePhone(input.phone);
  const address = clip(input.address, LIMITS.ADDRESS_MAX);
  const notes = clip(input.notes, LIMITS.NOTES_MAX);
  const dueDate = assertValidDate(input.dueDate || '', true);

  const customerRef = doc(collection(db, 'customers'));
  const path = `customers/${customerRef.id}`;

  try {
    await setDoc(customerRef, {
      ownerId: uid,
      name,
      phone,
      address,
      notes,
      balance: 0,
      totalDebt: 0,
      totalPaid: 0,
      transactionCount: 0,
      dueDate,
      lastTransactionType: 'none',
      lastTransactionAmount: 0,
      lastTransactionNote: '',
      lastTransactionDate: '',
      lastTransactionMethod: 'none',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  // Record opening balance as an immutable ledger entry
  if (input.openingDebt && input.openingDebt > 0) {
    const emptyCustomer: Customer = {
      id: customerRef.id,
      ownerId: uid,
      name,
      phone,
      address,
      notes,
      balance: 0,
      totalDebt: 0,
      totalPaid: 0,
      transactionCount: 0,
      dueDate,
      lastTransactionType: 'none',
      lastTransactionAmount: 0,
      lastTransactionNote: '',
      lastTransactionDate: '',
    };
    const openingType = input.openingType === 'payment' ? 'payment' : 'debt';
    const defaultNote =
      openingType === 'payment' ? 'مانده بستانکار اولیه حساب' : 'مانده بدهکار اولیه حساب';
    await addTransaction(uid, emptyCustomer, {
      type: openingType,
      paymentMethod: 'none',
      entryKind: 'opening',
      amount: input.openingDebt,
      description: clip(input.openingNote || defaultNote, LIMITS.TX_DESC_MAX),
      date: getTodayISO(),
    });
  }

  return customerRef.id;
}

export async function updateCustomerProfile(
  customerId: string,
  input: Omit<CustomerInput, 'openingDebt' | 'openingType' | 'openingNote'>
): Promise<void> {
  const name = clip(input.name, LIMITS.CUSTOMER_NAME_MAX);
  if (!name) throw new Error('نام مشتری الزامی است.');

  const path = `customers/${customerId}`;
  try {
    await updateDoc(doc(db, 'customers', customerId), {
      name,
      phone: sanitizePhone(input.phone),
      address: clip(input.address, LIMITS.ADDRESS_MAX),
      notes: clip(input.notes, LIMITS.NOTES_MAX),
      dueDate: assertValidDate(input.dueDate || '', true),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addTransaction(
  uid: string,
  customer: Customer,
  input: TransactionInput,
  nextDueDate?: string
): Promise<string> {
  const amount = assertValidAmount(input.amount);
  const date = assertValidDate(input.date, false);
  const description = clip(input.description, LIMITS.TX_DESC_MAX);
  const type = input.type === 'payment' ? 'payment' : 'debt';
  const paymentMethod = normalizePaymentMethod(type, input.paymentMethod);
  const entryKind: TransactionEntryKind = input.entryKind || 'normal';
  const sanitizedDueDate = nextDueDate !== undefined ? assertValidDate(nextDueDate, true) : undefined;

  const deterministicId = deriveIdempotentDocId(input.idempotencyKey);
  const txCol = collection(db, 'customers', customer.id, 'transactions');
  const txRef = deterministicId ? doc(txCol, deterministicId) : doc(txCol);
  const custRef = doc(db, 'customers', customer.id);

  try {
    await runTransaction(db, async (tx) => {
      // Atomic read prevents stale balance overwrites when phone & desktop write concurrently
      const custSnap = await tx.get(custRef);
      if (!custSnap.exists()) {
        throw new Error('پرونده مشتری یافت نشد.');
      }
      const fresh = custSnap.data() as Omit<Customer, 'id'>;
      if (fresh.ownerId !== uid) {
        throw new Error('دسترسی به این پرونده مجاز نیست.');
      }

      // Idempotency guard: if a retry or double-click uses the same key, skip duplicate creation
      if (deterministicId) {
        const existingTx = await tx.get(txRef);
        if (existingTx.exists()) {
          return;
        }
      }

      tx.set(txRef, {
        ownerId: uid,
        customerId: customer.id,
        type,
        paymentMethod,
        entryKind,
        status: 'active',
        relatedTransactionId: '',
        reason: '',
        amount,
        description,
        date,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Optional atomic payment-to-debt allocations
      if (type === 'payment' && input.allocations && input.allocations.length > 0) {
        let totalAllocated = 0;
        for (const alloc of input.allocations) {
          const aAmt = Math.round(Number(alloc.amount));
          if (!Number.isFinite(aAmt) || aAmt <= 0 || !alloc.debtTransactionId) continue;
          if (totalAllocated + aAmt > amount) break;
          totalAllocated += aAmt;
          const allocRef = doc(collection(db, 'customers', customer.id, 'allocations'));
          tx.set(allocRef, {
            ownerId: uid,
            customerId: customer.id,
            paymentTransactionId: txRef.id,
            debtTransactionId: alloc.debtTransactionId,
            amount: aAmt,
            createdAt: serverTimestamp(),
          });
        }
      }

      const deltaBalance = type === 'debt' ? amount : -amount;
      const newTotalDebt = (Number(fresh.totalDebt) || 0) + (type === 'debt' ? amount : 0);
      const newTotalPaid = (Number(fresh.totalPaid) || 0) + (type === 'payment' ? amount : 0);
      const newBalance = Math.max(
        -LIMITS.AMOUNT_MAX,
        Math.min(LIMITS.AMOUNT_MAX, (Number(fresh.balance) || 0) + deltaBalance)
      );

      // Preserve the chronologically newest transaction preview even for backdated entries
      const shouldReplaceLatest =
        !fresh.lastTransactionDate || date >= fresh.lastTransactionDate;

      const updatePayload: Record<string, unknown> = {
        balance: newBalance,
        totalDebt: Math.min(LIMITS.AMOUNT_MAX, newTotalDebt),
        totalPaid: Math.min(LIMITS.AMOUNT_MAX, newTotalPaid),
        transactionCount: (Number(fresh.transactionCount) || 0) + 1,
        lastTransactionType: shouldReplaceLatest ? type : fresh.lastTransactionType,
        lastTransactionAmount: shouldReplaceLatest ? amount : fresh.lastTransactionAmount,
        lastTransactionNote: shouldReplaceLatest
          ? description.slice(0, LIMITS.LAST_NOTE_MAX)
          : fresh.lastTransactionNote,
        lastTransactionDate: shouldReplaceLatest ? date : fresh.lastTransactionDate,
        lastTransactionMethod: shouldReplaceLatest
          ? paymentMethod
          : fresh.lastTransactionMethod ?? 'none',
        updatedAt: serverTimestamp(),
      };

      if (sanitizedDueDate !== undefined) {
        updatePayload.dueDate = sanitizedDueDate;
      }

      tx.update(custRef, updatePayload);
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'پرونده مشتری یافت نشد.' || error.message === 'دسترسی به این پرونده مجاز نیست.')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `customers/${customer.id}/transactions`);
  }
  return txRef.id;
}

/**
 * Non-destructive reversal executed inside an atomic Firestore transaction:
 * locks the original entry as 'reversed' only once, prevents concurrent double-reversals,
 * posts a counter-entry + immutable audit revision, and adjusts fresh server totals atomically.
 */
export async function reverseTransaction(
  uid: string,
  customer: Customer,
  originalTx: LedgerTransaction,
  reasonInput: string,
  _allTransactions?: LedgerTransaction[]
): Promise<void> {
  if (originalTx.status === 'reversed') {
    throw new Error('این تراکنش قبلاً معکوس شده است.');
  }
  if (originalTx.entryKind === 'reversal') {
    throw new Error('سند معکوس‌سازی قابل معکوس کردن مجدد نیست.');
  }
  const reason = clip(reasonInput, LIMITS.REASON_MAX);
  if (!reason) {
    throw new Error('ثبت دلیل معکوس‌سازی الزامی است.');
  }

  const origRef = doc(db, 'customers', customer.id, 'transactions', originalTx.id);
  const reversalRef = doc(collection(db, 'customers', customer.id, 'transactions'));
  const revisionRef = doc(collection(db, 'customers', customer.id, 'revisions'));
  const custRef = doc(db, 'customers', customer.id);

  try {
    await runTransaction(db, async (tx) => {
      const [custSnap, origSnap] = await Promise.all([tx.get(custRef), tx.get(origRef)]);
      if (!custSnap.exists() || !origSnap.exists()) {
        throw new Error('سند یا پرونده مشتری یافت نشد.');
      }
      const freshCust = custSnap.data() as Omit<Customer, 'id'>;
      const freshOrig = origSnap.data() as Omit<LedgerTransaction, 'id'>;
      if (freshCust.ownerId !== uid || freshOrig.ownerId !== uid) {
        throw new Error('دسترسی به این سند مجاز نیست.');
      }
      if (freshOrig.status === 'reversed') {
        throw new Error('این تراکنش قبلاً معکوس شده است.');
      }
      if (freshOrig.entryKind === 'reversal') {
        throw new Error('سند معکوس‌سازی قابل معکوس کردن مجدد نیست.');
      }

      const counterType = freshOrig.type === 'debt' ? 'payment' : 'debt';
      const counterDesc = clip(
        `معکوس سند${freshOrig.description ? ` (${freshOrig.description})` : ''}`,
        LIMITS.TX_DESC_MAX
      );
      const deltaBalance = counterType === 'debt' ? freshOrig.amount : -freshOrig.amount;
      const nextBalance = Math.max(
        -LIMITS.AMOUNT_MAX,
        Math.min(LIMITS.AMOUNT_MAX, (Number(freshCust.balance) || 0) + deltaBalance)
      );
      const nextTotalDebt = Math.max(
        0,
        (Number(freshCust.totalDebt) || 0) - (freshOrig.type === 'debt' ? freshOrig.amount : 0)
      );
      const nextTotalPaid = Math.max(
        0,
        (Number(freshCust.totalPaid) || 0) - (freshOrig.type === 'payment' ? freshOrig.amount : 0)
      );

      tx.update(origRef, {
        status: 'reversed',
        updatedAt: serverTimestamp(),
      });
      tx.set(reversalRef, {
        ownerId: uid,
        customerId: customer.id,
        type: counterType,
        paymentMethod: counterType === 'payment' ? (freshOrig.paymentMethod || 'none') : 'none',
        entryKind: 'reversal',
        status: 'active',
        relatedTransactionId: originalTx.id,
        reason,
        amount: freshOrig.amount,
        description: counterDesc,
        date: getTodayISO(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(revisionRef, {
        ownerId: uid,
        customerId: customer.id,
        originalTransactionId: originalTx.id,
        reversalTransactionId: reversalRef.id,
        replacementTransactionId: '',
        action: 'reversal',
        reason,
        previousType: freshOrig.type,
        previousAmount: freshOrig.amount,
        newType: 'none',
        newAmount: 0,
        createdAt: serverTimestamp(),
      });
      tx.update(custRef, {
        balance: nextBalance,
        totalDebt: Math.min(LIMITS.AMOUNT_MAX, nextTotalDebt),
        totalPaid: Math.min(LIMITS.AMOUNT_MAX, nextTotalPaid),
        transactionCount: (Number(freshCust.transactionCount) || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('معکوس') ||
        error.message.includes('یافت نشد') ||
        error.message.includes('مجاز نیست'))
    ) {
      throw error;
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `customers/${customer.id}/transactions/${originalTx.id}`
    );
  }
}

/**
 * Non-destructive adjustment executed inside an atomic Firestore transaction:
 * locks the original entry as 'reversed' only once, appends counter + replacement entries,
 * records an immutable audit revision, and adjusts fresh server totals atomically.
 */
export async function adjustTransaction(
  uid: string,
  customer: Customer,
  originalTx: LedgerTransaction,
  input: Omit<TransactionInput, 'allocations'>,
  reasonInput: string,
  _allTransactions?: LedgerTransaction[]
): Promise<void> {
  if (originalTx.status === 'reversed') {
    throw new Error('این تراکنش قبلاً اصلاح یا معکوس شده است.');
  }
  if (originalTx.entryKind === 'reversal') {
    throw new Error('سند معکوس‌سازی قابل اصلاح نیست.');
  }
  const reason = clip(reasonInput, LIMITS.REASON_MAX);
  if (!reason) {
    throw new Error('ثبت دلیل اصلاحیه الزامی است.');
  }

  const amount = assertValidAmount(input.amount);
  const date = assertValidDate(input.date, false);
  const description = clip(input.description, LIMITS.TX_DESC_MAX);
  const type = input.type === 'payment' ? 'payment' : 'debt';
  const paymentMethod = normalizePaymentMethod(type, input.paymentMethod);

  const origRef = doc(db, 'customers', customer.id, 'transactions', originalTx.id);
  const reversalRef = doc(collection(db, 'customers', customer.id, 'transactions'));
  const replacementRef = doc(collection(db, 'customers', customer.id, 'transactions'));
  const revisionRef = doc(collection(db, 'customers', customer.id, 'revisions'));
  const custRef = doc(db, 'customers', customer.id);

  try {
    await runTransaction(db, async (tx) => {
      const [custSnap, origSnap] = await Promise.all([tx.get(custRef), tx.get(origRef)]);
      if (!custSnap.exists() || !origSnap.exists()) {
        throw new Error('سند یا پرونده مشتری یافت نشد.');
      }
      const freshCust = custSnap.data() as Omit<Customer, 'id'>;
      const freshOrig = origSnap.data() as Omit<LedgerTransaction, 'id'>;
      if (freshCust.ownerId !== uid || freshOrig.ownerId !== uid) {
        throw new Error('دسترسی به این سند مجاز نیست.');
      }
      if (freshOrig.status === 'reversed') {
        throw new Error('این تراکنش قبلاً اصلاح یا معکوس شده است.');
      }
      if (freshOrig.entryKind === 'reversal') {
        throw new Error('سند معکوس‌سازی قابل اصلاح نیست.');
      }

      const counterType = freshOrig.type === 'debt' ? 'payment' : 'debt';
      const counterDesc = clip(
        `معکوس برای اصلاحیه${freshOrig.description ? ` (${freshOrig.description})` : ''}`,
        LIMITS.TX_DESC_MAX
      );

      const reverseDelta = counterType === 'debt' ? freshOrig.amount : -freshOrig.amount;
      const replaceDelta = type === 'debt' ? amount : -amount;
      const nextBalance = Math.max(
        -LIMITS.AMOUNT_MAX,
        Math.min(LIMITS.AMOUNT_MAX, (Number(freshCust.balance) || 0) + reverseDelta + replaceDelta)
      );
      const nextTotalDebt = Math.max(
        0,
        (Number(freshCust.totalDebt) || 0) -
          (freshOrig.type === 'debt' ? freshOrig.amount : 0) +
          (type === 'debt' ? amount : 0)
      );
      const nextTotalPaid = Math.max(
        0,
        (Number(freshCust.totalPaid) || 0) -
          (freshOrig.type === 'payment' ? freshOrig.amount : 0) +
          (type === 'payment' ? amount : 0)
      );
      const shouldReplaceLatest =
        !freshCust.lastTransactionDate || date >= freshCust.lastTransactionDate;

      tx.update(origRef, {
        status: 'reversed',
        updatedAt: serverTimestamp(),
      });
      tx.set(reversalRef, {
        ownerId: uid,
        customerId: customer.id,
        type: counterType,
        paymentMethod: counterType === 'payment' ? (freshOrig.paymentMethod || 'none') : 'none',
        entryKind: 'reversal',
        status: 'active',
        relatedTransactionId: originalTx.id,
        reason,
        amount: freshOrig.amount,
        description: counterDesc,
        date: getTodayISO(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(replacementRef, {
        ownerId: uid,
        customerId: customer.id,
        type,
        paymentMethod,
        entryKind: 'adjustment',
        status: 'active',
        relatedTransactionId: originalTx.id,
        reason,
        amount,
        description,
        date,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(revisionRef, {
        ownerId: uid,
        customerId: customer.id,
        originalTransactionId: originalTx.id,
        reversalTransactionId: reversalRef.id,
        replacementTransactionId: replacementRef.id,
        action: 'adjustment',
        reason,
        previousType: freshOrig.type,
        previousAmount: freshOrig.amount,
        newType: type,
        newAmount: amount,
        createdAt: serverTimestamp(),
      });
      tx.update(custRef, {
        balance: nextBalance,
        totalDebt: Math.min(LIMITS.AMOUNT_MAX, nextTotalDebt),
        totalPaid: Math.min(LIMITS.AMOUNT_MAX, nextTotalPaid),
        transactionCount: (Number(freshCust.transactionCount) || 0) + 2,
        lastTransactionType: shouldReplaceLatest ? type : freshCust.lastTransactionType,
        lastTransactionAmount: shouldReplaceLatest ? amount : freshCust.lastTransactionAmount,
        lastTransactionNote: shouldReplaceLatest
          ? description.slice(0, LIMITS.LAST_NOTE_MAX)
          : freshCust.lastTransactionNote,
        lastTransactionDate: shouldReplaceLatest ? date : freshCust.lastTransactionDate,
        lastTransactionMethod: shouldReplaceLatest
          ? paymentMethod
          : freshCust.lastTransactionMethod ?? 'none',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('معکوس') ||
        error.message.includes('اصلاح') ||
        error.message.includes('یافت نشد') ||
        error.message.includes('مجاز نیست'))
    ) {
      throw error;
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `customers/${customer.id}/transactions/${originalTx.id}`
    );
  }
}

export async function deleteCustomerAndTransactions(uid: string, customerId: string): Promise<void> {
  const path = `customers/${customerId}`;
  try {
    const subcollections = ['transactions', 'allocations', 'revisions'] as const;
    const refsToDelete = [];

    for (const sub of subcollections) {
      const docs = await fetchAllSubcollectionDocs(uid, customerId, sub);
      for (const d of docs) {
        refsToDelete.push(d.ref);
      }
    }

    // Delete parent customer doc in the FIRST batch (satisfies ownsParentCustomer && !existsAfter(parent)),
    // then remaining subcollection chunks pass !exists(parent) && existing().ownerId == request.auth.uid
    const chunkSize = 350;
    const parentRef = doc(db, 'customers', customerId);
    if (refsToDelete.length === 0) {
      const batch = writeBatch(db);
      batch.delete(parentRef);
      await batch.commit();
      return;
    }

    for (let i = 0; i < refsToDelete.length; i += chunkSize) {
      const batch = writeBatch(db);
      const chunk = refsToDelete.slice(i, i + chunkSize);
      chunk.forEach((r) => batch.delete(r));
      if (i === 0) {
        batch.delete(parentRef);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Mathematically exact totals for an immutable ledger:
 * - Net balance sums every entry's signed value (original + reversal cancel out cleanly to 0)
 * - Effective totalDebt / totalPaid sum active non-reversal entries
 */
export function computeTotalsFromList(items: LedgerTransaction[]) {
  let netBalance = 0;
  let totalDebt = 0;
  let totalPaid = 0;

  for (const item of items) {
    netBalance += item.type === 'debt' ? item.amount : -item.amount;
    if (item.status !== 'reversed' && item.entryKind !== 'reversal') {
      if (item.type === 'debt') totalDebt += item.amount;
      else totalPaid += item.amount;
    }
  }

  const activeItems = items.filter(
    (item) => item.status !== 'reversed' && item.entryKind !== 'reversal'
  );
  const sorted = [...(activeItems.length > 0 ? activeItems : items)].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    const ta = a.createdAt?.toMillis?.() ?? 0;
    const tb = b.createdAt?.toMillis?.() ?? 0;
    return tb - ta;
  });

  const latest = sorted[0];
  return {
    totalDebt: Math.min(LIMITS.AMOUNT_MAX, totalDebt),
    totalPaid: Math.min(LIMITS.AMOUNT_MAX, totalPaid),
    balance: Math.max(-LIMITS.AMOUNT_MAX, Math.min(LIMITS.AMOUNT_MAX, netBalance)),
    transactionCount: items.length,
    lastTransactionType: latest ? latest.type : ('none' as const),
    lastTransactionAmount: latest ? latest.amount : 0,
    lastTransactionNote: latest ? latest.description.slice(0, LIMITS.LAST_NOTE_MAX) : '',
    lastTransactionDate: latest ? latest.date : '',
    lastTransactionMethod: latest ? latest.paymentMethod ?? 'none' : ('none' as const),
  };
}

export function buildCustomersQuery(uid: string, maxDocs = 500) {
  return query(collection(db, 'customers'), where('ownerId', '==', uid), limit(maxDocs));
}

export function buildTransactionsQuery(uid: string, customerId: string, maxDocs = 500) {
  return query(
    collection(db, 'customers', customerId, 'transactions'),
    where('ownerId', '==', uid),
    limit(maxDocs)
  );
}

export function buildAllocationsQuery(uid: string, customerId: string, maxDocs = 500) {
  return query(
    collection(db, 'customers', customerId, 'allocations'),
    where('ownerId', '==', uid),
    limit(maxDocs)
  );
}

export function buildRevisionsQuery(uid: string, customerId: string, maxDocs = 500) {
  return query(
    collection(db, 'customers', customerId, 'revisions'),
    where('ownerId', '==', uid),
    limit(maxDocs)
  );
}
