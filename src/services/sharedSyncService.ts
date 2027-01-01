import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  LIMITS,
  type CurrencyUnit,
  type Customer,
  type SharedAiContext,
  type SharedAiContextTopDebtor,
  type SharedAiEventType,
  type SharedDebtor,
  type SharedDebtorStatus,
} from '../types';
import {
  formatMoney,
  formatPersianDateTime,
  getTodayISO,
  sanitizePhone,
} from '../utils/format';
import {
  addTransaction,
  fetchAllCustomerDocs,
  updateCustomerProfile,
} from './ledgerService';

const SHARED_DEBTORS_COL = 'shared_debtors';
const SHARED_AI_EVENTS_COL = 'shared_ai_events';
const AI_CONTEXT_COL = 'ai_context';

const MIGRATION_KEY_PREFIX = 'daftar-hesab-shared-migrated-';
const PROCESSED_REMOTE_PREFIX = 'daftar-hesab-mrfifa-sync-';
const PROCESSED_EVENTS_PREFIX = 'daftar-hesab-ai-events-';

const DEBOUNCE_DEBTOR_MS = 600;
const DEBOUNCE_CONTEXT_MS = 1200;
const MAX_BATCH_OPS = 350;

const pendingDebtorTimers = new Map<string, ReturnType<typeof setTimeout>>();
let pendingContextTimer: ReturnType<typeof setTimeout> | null = null;

function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function readJsonMap(key: string): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeJsonMap(key: string, value: Record<string, string>): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
}

function readIdSet(key: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function writeIdSet(key: string, set: Set<string>): void {
  try {
    const trimmed = Array.from(set).slice(-200);
    window.localStorage.setItem(key, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export function extractDeviceFromNote(notes: string): string {
  const match = notes.match(/(?:دستگاه|میز)\s*[:\-]?\s*([^\n،,;|]{1,40})/);
  return match ? clip(match[1], 60) : '';
}

export function buildSharedDebtorPayload(
  uid: string,
  customer: Pick<Customer, 'id' | 'name' | 'phone' | 'balance' | 'notes' | 'lastTransactionNote'>,
  options?: {
    device?: string;
    note?: string;
    createdAt?: string;
  }
) {
  const amount = Math.max(0, Math.min(LIMITS.AMOUNT_MAX, Math.round(Number(customer.balance) || 0)));
  const status: SharedDebtorStatus = amount > 0 ? 'unpaid' : 'paid';
  const createdAt =
    options?.createdAt && options.createdAt.trim()
      ? clip(options.createdAt, 64)
      : formatPersianDateTime(new Date());
  const device = clip(
    options?.device !== undefined ? options.device : extractDeviceFromNote(customer.notes || ''),
    60
  );
  const note = clip(
    options?.note !== undefined
      ? options.note
      : customer.lastTransactionNote || customer.notes || '',
    LIMITS.NOTES_MAX
  );

  return {
    id: customer.id,
    ownerId: uid,
    name: clip(customer.name, LIMITS.CUSTOMER_NAME_MAX) || 'مشتری',
    phone: sanitizePhone(customer.phone || ''),
    amount,
    device,
    createdAt,
    status,
    note,
    lastUpdatedBy: 'debtbook' as const,
  };
}

export function buildAiContextPayload(
  uid: string,
  customers: Customer[],
  currency: CurrencyUnit,
  existingMrfifaSummary?: string
) {
  let totalDebt = 0;
  let activeDebtors = 0;
  let paidCustomers = 0;
  const activeList: SharedAiContextTopDebtor[] = [];

  for (const c of customers) {
    const bal = Math.round(Number(c.balance) || 0);
    if (bal > 0) {
      totalDebt += bal;
      activeDebtors += 1;
      activeList.push({
        id: c.id,
        name: clip(c.name, LIMITS.CUSTOMER_NAME_MAX),
        amount: Math.min(LIMITS.AMOUNT_MAX, bal),
      });
    } else {
      paidCustomers += 1;
    }
  }

  activeList.sort((a, b) => b.amount - a.amount);
  const topDebtors = activeList.slice(0, 5);
  const safeTotal = Math.min(LIMITS.AMOUNT_MAX, totalDebt);
  const summaryText = clip(
    activeDebtors === 0
      ? `در حال حاضر هیچ بدهکار فعالی در دفتر حساب ثبت نشده است (${new Intl.NumberFormat('fa-IR').format(customers.length)} مشتری).`
      : `${new Intl.NumberFormat('fa-IR').format(activeDebtors)} بدهکار فعال با مجموع بدهی ${formatMoney(safeTotal, currency)}. بیشترین بدهی: ${topDebtors[0].name} (${formatMoney(topDebtors[0].amount, currency)}).`,
    600
  );

  const payload: Record<string, unknown> = {
    ownerId: uid,
    totalDebt: safeTotal,
    activeDebtors,
    totalCustomers: customers.length,
    paidCustomers,
    currency,
    summaryText,
    topDebtors,
    lastUpdatedBy: 'debtbook',
  };

  if (existingMrfifaSummary !== undefined && existingMrfifaSummary.trim()) {
    payload.mrfifaSummary = clip(existingMrfifaSummary, 600);
  }

  return payload;
}

export function buildSharedDebtorsQuery(uid: string, maxDocs = 1000): Query<DocumentData> {
  return query(
    collection(db, SHARED_DEBTORS_COL),
    where('ownerId', '==', uid),
    limit(maxDocs)
  );
}

export function buildSharedAiEventsQuery(uid: string, maxDocs = 50): Query<DocumentData> {
  return query(
    collection(db, SHARED_AI_EVENTS_COL),
    where('ownerId', '==', uid),
    limit(maxDocs)
  );
}

export function getAiContextDocRef(uid: string) {
  return doc(db, AI_CONTEXT_COL, uid);
}

/**
 * Fetches all existing shared_debtors docs owned by `uid` via cursor pagination
 * so migration never duplicates or overwrites records written by MRFIFA.
 */
async function fetchAllSharedDebtorIds(uid: string): Promise<Map<string, SharedDebtor>> {
  const map = new Map<string, SharedDebtor>();
  let cursor: QueryDocumentSnapshot | null = null;
  const pageSize = 200;

  while (true) {
    const q: Query<DocumentData> = cursor
      ? query(
          collection(db, SHARED_DEBTORS_COL),
          where('ownerId', '==', uid),
          orderBy(documentId()),
          startAfter(cursor),
          limit(pageSize)
        )
      : query(
          collection(db, SHARED_DEBTORS_COL),
          where('ownerId', '==', uid),
          orderBy(documentId()),
          limit(pageSize)
        );
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    for (const d of snap.docs) {
      map.set(d.id, d.data() as SharedDebtor);
    }
    if (snap.docs.length < pageSize) break;
    cursor = snap.docs[snap.docs.length - 1];
  }

  return map;
}

/**
 * Debounced write of a single customer record into `shared_debtors/{customerId}`.
 * Preserves existing `createdAt` and `device` fields, tags `lastUpdatedBy: 'debtbook'`,
 * and queues safely in Firestore's IndexedDB offline cache if internet/VPN drops.
 */
export function upsertSharedDebtorDebounced(
  uid: string,
  customer: Pick<Customer, 'id' | 'name' | 'phone' | 'balance' | 'notes' | 'lastTransactionNote'>,
  options?: { device?: string; note?: string; createdAt?: string; immediate?: boolean }
): void {
  if (!uid || !customer.id) return;

  const existingTimer = pendingDebtorTimers.get(customer.id);
  if (existingTimer) clearTimeout(existingTimer);

  const run = async () => {
    pendingDebtorTimers.delete(customer.id);
    try {
      const ref = doc(db, SHARED_DEBTORS_COL, customer.id);
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        const existing = existingSnap.data() as SharedDebtor;
        const extractedDevice = extractDeviceFromNote(customer.notes || '');
        const payload = buildSharedDebtorPayload(uid, customer, {
          device: options?.device !== undefined ? options.device : (extractedDevice || existing.device || ''),
          note: options?.note !== undefined ? options.note : (customer.lastTransactionNote || customer.notes || existing.note || ''),
          createdAt: existing.createdAt,
        });
        await setDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } else {
        const payload = buildSharedDebtorPayload(uid, customer, options);
        await setDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.warn('shared_debtors upsert deferred/failed:', err);
    }
  };

  if (options?.immediate) {
    void run();
    return;
  }

  const timer = setTimeout(() => {
    void run();
  }, DEBOUNCE_DEBTOR_MS);
  pendingDebtorTimers.set(customer.id, timer);
}

/**
 * Deletes the matching record in `shared_debtors` when removed from Debtbook.
 */
export async function deleteSharedDebtor(uid: string, customerId: string): Promise<void> {
  if (!uid || !customerId) return;
  const existingTimer = pendingDebtorTimers.get(customerId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    pendingDebtorTimers.delete(customerId);
  }
  try {
    await deleteDoc(doc(db, SHARED_DEBTORS_COL, customerId));
  } catch (err) {
    console.warn('shared_debtors delete deferred/failed:', err);
  }
}

/**
 * One-time (or manually re-runnable) idempotent migration of all existing Debtbook
 * customers into `shared_debtors`. Skips documents already present in `shared_debtors`
 * so newer updates from MRFIFA are never overwritten.
 */
export async function migrateCustomersToSharedDebtors(
  uid: string,
  options?: { force?: boolean }
): Promise<{ migratedCount: number; skippedCount: number }> {
  if (!uid) return { migratedCount: 0, skippedCount: 0 };

  const migrationFlagKey = `${MIGRATION_KEY_PREFIX}${uid}`;
  if (!options?.force) {
    try {
      if (window.localStorage.getItem(migrationFlagKey) === 'done') {
        return { migratedCount: 0, skippedCount: 0 };
      }
    } catch {
      // Proceed if localStorage is unavailable
    }
  }

  const [customerDocs, existingShared] = await Promise.all([
    fetchAllCustomerDocs(uid),
    fetchAllSharedDebtorIds(uid),
  ]);

  let migratedCount = 0;
  let skippedCount = 0;
  const toWrite: { ref: ReturnType<typeof doc>; data: Record<string, unknown> }[] = [];

  for (const d of customerDocs) {
    const c = { id: d.id, ...(d.data() as Omit<Customer, 'id'>) };
    if (existingShared.has(c.id)) {
      skippedCount += 1;
      continue;
    }
    const createdDate = c.createdAt?.toDate ? c.createdAt.toDate() : new Date();
    const payload = buildSharedDebtorPayload(uid, c, {
      createdAt: formatPersianDateTime(createdDate),
    });
    toWrite.push({
      ref: doc(db, SHARED_DEBTORS_COL, c.id),
      data: {
        ...payload,
        updatedAt: serverTimestamp(),
      },
    });
  }

  for (let i = 0; i < toWrite.length; i += MAX_BATCH_OPS) {
    const chunk = toWrite.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const item of chunk) {
      batch.set(item.ref, item.data);
    }
    await batch.commit();
    migratedCount += chunk.length;
  }

  try {
    window.localStorage.setItem(migrationFlagKey, 'done');
  } catch {
    // Ignore storage errors
  }

  if (migratedCount > 0) {
    await publishSharedAiEvent(uid, 'sync_migration', {
      migratedCount,
      skippedCount,
    });
  }

  return { migratedCount, skippedCount };
}

/**
 * Publishes a structured event to `shared_ai_events` so MRFIFA's AI assistant can react
 * in real time without duplicating business data.
 */
export async function publishSharedAiEvent(
  uid: string,
  type: SharedAiEventType,
  payload: Record<string, string | number | boolean | null>
): Promise<void> {
  if (!uid) return;
  try {
    const sanitized: Record<string, string | number | boolean | null> = {};
    let count = 0;
    for (const [k, v] of Object.entries(payload)) {
      if (count >= 20) break;
      const cleanKey = k.slice(0, 40);
      if (typeof v === 'string') sanitized[cleanKey] = v.slice(0, 240);
      else if (typeof v === 'number') sanitized[cleanKey] = Number.isFinite(v) ? v : 0;
      else if (typeof v === 'boolean' || v === null) sanitized[cleanKey] = v;
      else continue;
      count += 1;
    }

    const eventRef = doc(collection(db, SHARED_AI_EVENTS_COL));
    await setDoc(eventRef, {
      ownerId: uid,
      type,
      payload: sanitized,
      sourceProgram: 'debtbook',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('shared_ai_events publish deferred/failed:', err);
  }
}

/**
 * Debounced write of the shared AI context summary at `ai_context/{uid}`.
 * Preserves `mrfifaSummary` if MRFIFA has written one.
 */
export function syncAiContextDebounced(
  uid: string,
  customers: Customer[],
  currency: CurrencyUnit,
  existingMrfifaSummary?: string
): void {
  if (!uid) return;
  if (pendingContextTimer) clearTimeout(pendingContextTimer);

  pendingContextTimer = setTimeout(() => {
    pendingContextTimer = null;
    void (async () => {
      try {
        const ref = getAiContextDocRef(uid);
        const payload = buildAiContextPayload(uid, customers, currency, existingMrfifaSummary);
        await setDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('ai_context sync deferred/failed:', err);
      }
    })();
  }, DEBOUNCE_CONTEXT_MS);
}

/**
 * Computes a deterministic version token for a remote `shared_debtors` document
 * so the same MRFIFA update is never re-applied twice across reloads or tabs.
 */
export function getSharedDebtorVersionToken(remote: SharedDebtor): string {
  const millis = remote.updatedAt?.toMillis?.() ?? 0;
  return `${millis}|${remote.status}|${remote.amount}|${remote.name}|${remote.phone}|${remote.device}|${remote.note}`;
}

export function isRemoteVersionProcessed(uid: string, debtorId: string, token: string): boolean {
  const map = readJsonMap(`${PROCESSED_REMOTE_PREFIX}${uid}`);
  return map[debtorId] === token;
}

export function markRemoteVersionProcessed(uid: string, debtorId: string, token: string): void {
  const key = `${PROCESSED_REMOTE_PREFIX}${uid}`;
  const map = readJsonMap(key);
  map[debtorId] = token;
  writeJsonMap(key, map);
}

export function isAiEventProcessed(uid: string, eventId: string): boolean {
  return readIdSet(`${PROCESSED_EVENTS_PREFIX}${uid}`).has(eventId);
}

export function markAiEventProcessed(uid: string, eventId: string): void {
  const key = `${PROCESSED_EVENTS_PREFIX}${uid}`;
  const set = readIdSet(key);
  set.add(eventId);
  writeIdSet(key, set);
}

/**
 * Reconciles an incoming `shared_debtors` document written by MRFIFA into Debtbook's
 * immutable ledger without infinite loops or duplicate transactions.
 */
export async function applyRemoteMrfifaDebtor(
  uid: string,
  remote: SharedDebtor,
  localCustomer: Customer | undefined
): Promise<'created' | 'updated' | 'skipped'> {
  if (!uid || remote.lastUpdatedBy !== 'mrfifa' || remote.ownerId !== uid) {
    return 'skipped';
  }

  const versionToken = getSharedDebtorVersionToken(remote);
  if (isRemoteVersionProcessed(uid, remote.id, versionToken)) {
    return 'skipped';
  }

  const targetAmount =
    remote.status === 'paid' ? 0 : Math.max(0, Math.min(LIMITS.AMOUNT_MAX, Math.round(Number(remote.amount) || 0)));
  const safeName = clip(remote.name || 'مشتری MRFIFA', LIMITS.CUSTOMER_NAME_MAX);
  const safePhone = sanitizePhone(remote.phone || '');
  const devicePrefix = remote.device?.trim() ? `دستگاه: ${clip(remote.device, 60)}` : '';
  const combinedNote = clip(
    [devicePrefix, remote.note || ''].filter(Boolean).join(' · '),
    LIMITS.NOTES_MAX
  );
  const keySuffix = `${remote.id}_${remote.updatedAt?.toMillis?.() ?? `${remote.status}_${targetAmount}`}`;

  if (!localCustomer) {
    // Create the customer document with the exact shared ID so future syncs stay 1:1
    const custRef = doc(db, 'customers', remote.id);
    const snap = await getDoc(custRef);
    if (!snap.exists()) {
      await setDoc(custRef, {
        ownerId: uid,
        name: safeName,
        phone: safePhone,
        address: '',
        notes: combinedNote,
        balance: 0,
        totalDebt: 0,
        totalPaid: 0,
        transactionCount: 0,
        dueDate: '',
        lastTransactionType: 'none',
        lastTransactionAmount: 0,
        lastTransactionNote: '',
        lastTransactionDate: '',
        lastTransactionMethod: 'none',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (targetAmount > 0) {
      const freshCust: Customer = {
        id: remote.id,
        ownerId: uid,
        name: safeName,
        phone: safePhone,
        address: '',
        notes: combinedNote,
        balance: 0,
        totalDebt: 0,
        totalPaid: 0,
        transactionCount: 0,
        dueDate: '',
        lastTransactionType: 'none',
        lastTransactionAmount: 0,
        lastTransactionNote: '',
        lastTransactionDate: '',
      };
      await addTransaction(uid, freshCust, {
        type: 'debt',
        paymentMethod: 'none',
        entryKind: 'normal',
        amount: targetAmount,
        description: clip(remote.note || `ثبت بدهی از MRFIFA${remote.device ? ` (${remote.device})` : ''}`, LIMITS.TX_DESC_MAX),
        date: getTodayISO(),
        idempotencyKey: `mrfifa_${keySuffix}`,
      });
    }

    markRemoteVersionProcessed(uid, remote.id, versionToken);
    return 'created';
  }

  // Reconcile profile changes if MRFIFA changed name/phone/device
  const nextNotes = combinedNote || localCustomer.notes;
  if (
    safeName !== localCustomer.name ||
    safePhone !== localCustomer.phone ||
    (remote.device?.trim() && nextNotes !== localCustomer.notes)
  ) {
    await updateCustomerProfile(localCustomer.id, {
      name: safeName,
      phone: safePhone,
      address: localCustomer.address,
      notes: nextNotes,
      dueDate: localCustomer.dueDate,
    });
  }

  // Reconcile monetary delta as an immutable ledger entry (never silently overwrites totals)
  const delta = targetAmount - Math.round(Number(localCustomer.balance) || 0);
  if (delta > 0) {
    await addTransaction(uid, localCustomer, {
      type: 'debt',
      paymentMethod: 'none',
      entryKind: 'normal',
      amount: delta,
      description: clip(remote.note || 'بروزرسانی بدهی از MRFIFA', LIMITS.TX_DESC_MAX),
      date: getTodayISO(),
      idempotencyKey: `mrfifa_d_${keySuffix}`,
    });
  } else if (delta < 0) {
    await addTransaction(uid, localCustomer, {
      type: 'payment',
      paymentMethod: 'cash',
      entryKind: 'normal',
      amount: Math.abs(delta),
      description: clip(
        remote.status === 'paid' ? 'تسویه از طریق MRFIFA' : remote.note || 'کاهش بدهی از MRFIFA',
        LIMITS.TX_DESC_MAX
      ),
      date: getTodayISO(),
      idempotencyKey: `mrfifa_p_${keySuffix}`,
    });
  }

  markRemoteVersionProcessed(uid, remote.id, versionToken);
  return 'updated';
}
