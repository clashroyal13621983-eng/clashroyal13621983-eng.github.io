import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import * as XLSX from 'xlsx';
import { db } from '../firebase';
import type {
  CurrencyUnit,
  Customer,
  LedgerRevision,
  LedgerTransaction,
  PaymentAllocation,
  ReminderSettings,
  ShopSettings,
} from '../types';
import {
  computeTotalsFromList,
  fetchAllCustomerDocs,
  fetchAllSubcollectionDocs,
} from './ledgerService';
import {
  formatPersianDate,
  getPaymentMethodLabel,
  getTodayISO,
} from '../utils/format';
import { normalizeReminderSettings } from '../utils/reminderUtils';

export const BACKUP_FORMAT_VERSION = 1;
const LAST_BACKUP_KEY = 'daftar-hesab-last-backup';

export interface BackupCustomerPayload {
  id: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  dueDate: string;
  lastRemindedDate?: string;
}

export interface BackupTransactionPayload {
  id: string;
  customerId: string;
  type: 'debt' | 'payment';
  paymentMethod: 'none' | 'cash' | 'card_to_card' | 'pos';
  entryKind: 'normal' | 'opening' | 'reversal' | 'adjustment';
  status: 'active' | 'reversed';
  relatedTransactionId: string;
  reason: string;
  amount: number;
  description: string;
  date: string;
}

export interface BackupAllocationPayload {
  id: string;
  customerId: string;
  paymentTransactionId: string;
  debtTransactionId: string;
  amount: number;
}

export interface BackupRevisionPayload {
  id: string;
  customerId: string;
  originalTransactionId: string;
  reversalTransactionId: string;
  replacementTransactionId: string;
  action: 'reversal' | 'adjustment';
  reason: string;
  previousType: 'debt' | 'payment';
  previousAmount: number;
  newType: 'none' | 'debt' | 'payment';
  newAmount: number;
}

export interface BackupFileData {
  app: 'daftar-hesab';
  version: number;
  exportedAt: string;
  settings: {
    shopName: string;
    ownerName: string;
    shopPhone: string;
    currency: CurrencyUnit;
    reminderSettings?: ReminderSettings;
  } | null;
  customers: BackupCustomerPayload[];
  transactions: BackupTransactionPayload[];
  allocations: BackupAllocationPayload[];
  revisions: BackupRevisionPayload[];
}

export interface RestoreResult {
  addedCustomers: number;
  addedTransactions: number;
  addedAllocations: number;
  addedRevisions: number;
  skippedExisting: number;
}

export function getLastBackupDate(): string | null {
  try {
    return window.localStorage.getItem(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}

function recordLastBackupDate(): void {
  try {
    window.localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString());
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Generates a real RTL multi-sheet Excel (.xlsx) workbook containing summary KPIs,
 * customers, immutable ledger transactions, and revision audit trail.
 */
export function exportReportExcel(params: {
  shopName: string;
  currency: CurrencyUnit;
  periodLabel: string;
  customers: Customer[];
  transactions: LedgerTransaction[];
  revisions: LedgerRevision[];
}): void {
  const { shopName, currency, periodLabel, customers, transactions, revisions } = params;
  const custNameById = new Map(customers.map((c) => [c.id, c.name]));

  let totalDebt = 0;
  let totalPaid = 0;
  let cashSum = 0;
  let cardSum = 0;
  let posSum = 0;

  for (const tx of transactions) {
    if (tx.status === 'reversed' || tx.entryKind === 'reversal') continue;
    if (tx.type === 'debt') totalDebt += tx.amount;
    else {
      totalPaid += tx.amount;
      if (tx.paymentMethod === 'card_to_card') cardSum += tx.amount;
      else if (tx.paymentMethod === 'pos') posSum += tx.amount;
      else cashSum += tx.amount;
    }
  }

  const wb = XLSX.utils.book_new();
  // SheetJS CE emits rightToLeft="1" in sheet XML only from workbook-level Views
  wb.Workbook = { Views: [{ RTL: true }] };

  // Sheet 1: Summary
  const summaryRows = [
    ['عنوان گزارش', `گزارش مالی ${shopName}`],
    ['بازه زمانی', periodLabel],
    ['تاریخ خروجی', formatPersianDate(getTodayISO())],
    ['واحد پول', currency],
    [],
    ['شاخص', `مبلغ (${currency})`],
    ['مجموع نسیه‌های معتبر دوره', totalDebt],
    ['مجموع پرداختی‌های معتبر دوره', totalPaid],
    ['تغییر خالص دوره', totalDebt - totalPaid],
    ['دریافت نقدی', cashSum],
    ['دریافت کارت به کارت', cardSum],
    ['دریافت پوز کارت', posSum],
    ['تعداد کل مشتریان', customers.length],
    ['تعداد تراکنش‌های دوره', transactions.length],
    ['تعداد سوابق اصلاحیه/معکوس', revisions.length],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!views'] = [{ rightToLeft: true }];
  wsSummary['!cols'] = [{ wch: 30 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'خلاصه مالی');

  // Sheet 2: Customers
  const custRows = [
    [
      'نام مشتری',
      'شماره تماس',
      'آدرس',
      `مانده (${currency})`,
      `کل نسیه (${currency})`,
      `کل پرداختی (${currency})`,
      'تعداد تراکنش',
      'تاریخ سررسید',
      'آخرین فعالیت',
      'یادداشت',
    ],
    ...customers.map((c) => [
      c.name,
      c.phone || '',
      c.address || '',
      c.balance,
      c.totalDebt,
      c.totalPaid,
      c.transactionCount,
      c.dueDate ? formatPersianDate(c.dueDate) : '',
      c.lastTransactionDate ? formatPersianDate(c.lastTransactionDate) : '',
      c.notes || '',
    ]),
  ];
  const wsCust = XLSX.utils.aoa_to_sheet(custRows);
  wsCust['!views'] = [{ rightToLeft: true }];
  wsCust['!cols'] = [
    { wch: 22 }, { wch: 15 }, { wch: 24 }, { wch: 15 }, { wch: 15 },
    { wch: 15 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsCust, 'مشتریان');

  // Sheet 3: Transactions
  const txRows = [
    [
      'شناسه سند',
      'تاریخ شمسی',
      'نام مشتری',
      'نوع تراکنش',
      'وضعیت',
      'ماهیت سند',
      'روش تسویه',
      `مبلغ (${currency})`,
      'شرح',
      'دلیل اصلاح/معکوس',
    ],
    ...transactions.map((t) => [
      t.id,
      formatPersianDate(t.date),
      custNameById.get(t.customerId) || t.customerId,
      t.type === 'debt' ? 'نسیه (بدهکاری)' : 'تسویه (پرداخت)',
      t.status === 'reversed' ? 'معکوس شده' : 'معتبر',
      t.entryKind === 'opening'
        ? 'مانده اولیه'
        : t.entryKind === 'reversal'
          ? 'معکوس‌سازی'
          : t.entryKind === 'adjustment'
            ? 'اصلاحیه'
            : 'عادی',
      t.type === 'payment' ? getPaymentMethodLabel(t.paymentMethod) || 'نقدی' : '—',
      t.amount,
      t.description || '',
      t.reason || '',
    ]),
  ];
  const wsTx = XLSX.utils.aoa_to_sheet(txRows);
  wsTx['!views'] = [{ rightToLeft: true }];
  wsTx['!cols'] = [
    { wch: 22 }, { wch: 14 }, { wch: 20 }, { wch: 16 }, { wch: 12 },
    { wch: 12 }, { wch: 14 }, { wch: 15 }, { wch: 28 }, { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsTx, 'گردش تراکنش‌ها');

  // Sheet 4: Revisions
  const revRows = [
    [
      'شناسه اصلاحیه',
      'نام مشتری',
      'نوع عملیات',
      'شناسه سند اصلی',
      'مبلغ قبلی',
      'مبلغ جدید',
      'دلیل اصلاح',
    ],
    ...revisions.map((r) => [
      r.id,
      custNameById.get(r.customerId) || r.customerId,
      r.action === 'reversal' ? 'معکوس‌سازی' : 'اصلاحیه',
      r.originalTransactionId,
      r.previousAmount,
      r.newAmount,
      r.reason,
    ]),
  ];
  const wsRev = XLSX.utils.aoa_to_sheet(revRows);
  wsRev['!views'] = [{ rightToLeft: true }];
  wsRev['!cols'] = [
    { wch: 22 }, { wch: 20 }, { wch: 14 }, { wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(wb, wsRev, 'سوابق اصلاحات');

  const safeName = (shopName || 'daftar-hesab').replace(/\s+/g, '-');
  XLSX.writeFile(wb, `${safeName}-report-${getTodayISO()}.xlsx`);
}

export async function exportFullBackup(
  uid: string,
  settings: ShopSettings | null,
  _loadedCustomers?: Customer[]
): Promise<BackupFileData> {
  // Always fetch ALL customers via cursor pagination so backups are never truncated at 200
  const allCustDocs = await fetchAllCustomerDocs(uid);
  const allCustomers: Customer[] = allCustDocs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<Customer, 'id'>),
  }));

  const transactions: BackupTransactionPayload[] = [];
  const allocations: BackupAllocationPayload[] = [];
  const revisions: BackupRevisionPayload[] = [];

  for (const c of allCustomers) {
    const [txDocs, allocDocs, revDocs] = await Promise.all([
      fetchAllSubcollectionDocs(uid, c.id, 'transactions'),
      fetchAllSubcollectionDocs(uid, c.id, 'allocations'),
      fetchAllSubcollectionDocs(uid, c.id, 'revisions'),
    ]);

    txDocs.forEach((d) => {
      const data = d.data() as Omit<LedgerTransaction, 'id'>;
      transactions.push({
        id: d.id,
        customerId: c.id,
        type: data.type,
        paymentMethod: data.paymentMethod || 'none',
        entryKind: data.entryKind || 'normal',
        status: data.status || 'active',
        relatedTransactionId: data.relatedTransactionId || '',
        reason: data.reason || '',
        amount: data.amount,
        description: data.description || '',
        date: data.date,
      });
    });

    allocDocs.forEach((d) => {
      const data = d.data() as Omit<PaymentAllocation, 'id'>;
      allocations.push({
        id: d.id,
        customerId: c.id,
        paymentTransactionId: data.paymentTransactionId,
        debtTransactionId: data.debtTransactionId,
        amount: data.amount,
      });
    });

    revDocs.forEach((d) => {
      const data = d.data() as Omit<LedgerRevision, 'id'>;
      revisions.push({
        id: d.id,
        customerId: c.id,
        originalTransactionId: data.originalTransactionId,
        reversalTransactionId: data.reversalTransactionId,
        replacementTransactionId: data.replacementTransactionId || '',
        action: data.action,
        reason: data.reason,
        previousType: data.previousType,
        previousAmount: data.previousAmount,
        newType: data.newType,
        newAmount: data.newAmount,
      });
    });
  }

  const backup: BackupFileData = {
    app: 'daftar-hesab',
    version: BACKUP_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    settings: settings
      ? {
          shopName: settings.shopName,
          ownerName: settings.ownerName,
          shopPhone: settings.shopPhone,
          currency: settings.currency,
          ...(settings.reminderSettings
            ? { reminderSettings: normalizeReminderSettings(settings.reminderSettings) }
            : {}),
        }
      : null,
    customers: allCustomers.map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone || '',
      address: c.address || '',
      notes: c.notes || '',
      dueDate: c.dueDate || '',
      lastRemindedDate: c.lastRemindedDate || '',
    })),
    transactions,
    allocations,
    revisions,
  };

  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName = (settings?.shopName || 'daftar-hesab').replace(/\s+/g, '-');
  link.setAttribute('href', url);
  link.setAttribute('download', `${safeName}-backup-${getTodayISO()}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  recordLastBackupDate();
  return backup;
}

export function parseBackupFile(rawText: string): BackupFileData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('فایل انتخاب‌شده JSON معتبر نیست.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('ساختار فایل پشتیبان نامعتبر است.');
  }

  const data = parsed as Partial<BackupFileData>;
  if (data.app !== 'daftar-hesab' || !Array.isArray(data.customers) || !Array.isArray(data.transactions)) {
    throw new Error('این فایل متعلق به پشتیبان‌گیری دفتر حساب نیست.');
  }

  return {
    app: 'daftar-hesab',
    version: Number(data.version) || 1,
    exportedAt: String(data.exportedAt || ''),
    settings: data.settings ?? null,
    customers: data.customers,
    transactions: data.transactions,
    allocations: Array.isArray(data.allocations) ? data.allocations : [],
    revisions: Array.isArray(data.revisions) ? data.revisions : [],
  };
}

/**
 * Conflict-safe idempotent restore:
 * - Preserves original document IDs so restoring the same backup twice never duplicates records.
 * - Never deletes or overwrites existing records.
 * - Recomputes parent customer totals atomically from merged transactions.
 */
export async function restoreBackupMerge(
  uid: string,
  backup: BackupFileData
): Promise<RestoreResult> {
  let addedCustomers = 0;
  let addedTransactions = 0;
  let addedAllocations = 0;
  let addedRevisions = 0;
  let skippedExisting = 0;

  const idRegex = /^[a-zA-Z0-9_-]{1,128}$/;
  const dateRegex = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

  // Step 0: Restore reminderSettings cleanly if missing on existing shopSettings doc
  if (backup.settings?.reminderSettings) {
    const settingsRef = doc(db, 'shopSettings', uid);
    const settingsSnap = await getDoc(settingsRef);
    const normalizedReminders = normalizeReminderSettings(backup.settings.reminderSettings);
    if (!settingsSnap.exists()) {
      await setDoc(settingsRef, {
        ownerId: uid,
        shopName: (backup.settings.shopName || 'دفتر حساب').slice(0, 100),
        ownerName: (backup.settings.ownerName || '').slice(0, 100),
        shopPhone: (backup.settings.shopPhone || '').slice(0, 20),
        currency: backup.settings.currency === 'ریال' ? 'ریال' : 'تومان',
        reminderSettings: normalizedReminders,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (!settingsSnap.data()?.reminderSettings) {
      await updateDoc(settingsRef, {
        reminderSettings: normalizedReminders,
        updatedAt: serverTimestamp(),
      });
    }
  }

  // Step 1: Ensure all customers exist (create missing ones at zero balance per security rules)
  for (const c of backup.customers) {
    if (!idRegex.test(c.id)) continue;
    const custRef = doc(db, 'customers', c.id);
    const snap = await getDoc(custRef);
    const validRemindedDate =
      c.lastRemindedDate && dateRegex.test(c.lastRemindedDate) ? c.lastRemindedDate : '';

    if (snap.exists()) {
      // Backfill lastRemindedDate safely only if missing on the live doc
      if (validRemindedDate && !snap.data()?.lastRemindedDate) {
        await updateDoc(custRef, {
          lastRemindedDate: validRemindedDate,
          updatedAt: serverTimestamp(),
        });
      }
      skippedExisting += 1;
      continue;
    }

    await setDoc(custRef, {
      ownerId: uid,
      name: (c.name || 'مشتری').slice(0, 100),
      phone: (c.phone || '').slice(0, 20),
      address: (c.address || '').slice(0, 200),
      notes: (c.notes || '').slice(0, 400),
      dueDate: c.dueDate && dateRegex.test(c.dueDate) ? c.dueDate : '',
      lastRemindedDate: validRemindedDate,
      balance: 0,
      totalDebt: 0,
      totalPaid: 0,
      transactionCount: 0,
      lastTransactionType: 'none',
      lastTransactionAmount: 0,
      lastTransactionNote: '',
      lastTransactionDate: '',
      lastTransactionMethod: 'none',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    addedCustomers += 1;
  }

  // Group child records by customerId
  const txByCust = new Map<string, BackupTransactionPayload[]>();
  for (const tx of backup.transactions) {
    if (!idRegex.test(tx.id) || !idRegex.test(tx.customerId)) continue;
    const list = txByCust.get(tx.customerId) || [];
    list.push(tx);
    txByCust.set(tx.customerId, list);
  }

  const allocByCust = new Map<string, BackupAllocationPayload[]>();
  for (const al of backup.allocations) {
    if (!idRegex.test(al.id) || !idRegex.test(al.customerId)) continue;
    const list = allocByCust.get(al.customerId) || [];
    list.push(al);
    allocByCust.set(al.customerId, list);
  }

  const revByCust = new Map<string, BackupRevisionPayload[]>();
  for (const rv of backup.revisions) {
    if (!idRegex.test(rv.id) || !idRegex.test(rv.customerId)) continue;
    const list = revByCust.get(rv.customerId) || [];
    list.push(rv);
    revByCust.set(rv.customerId, list);
  }

  // Step 2: Merge missing transactions, allocations, and revisions in safe chunks (<= 350 ops per batch)
  const MAX_OPS_PER_BATCH = 350;

  for (const c of backup.customers) {
    if (!idRegex.test(c.id)) continue;
    const incomingTxs = txByCust.get(c.id) || [];
    const incomingAllocs = allocByCust.get(c.id) || [];
    const incomingRevs = revByCust.get(c.id) || [];
    if (incomingTxs.length === 0 && incomingAllocs.length === 0 && incomingRevs.length === 0) {
      continue;
    }

    const [existingTxDocs, existingAllocDocs, existingRevDocs] = await Promise.all([
      fetchAllSubcollectionDocs(uid, c.id, 'transactions'),
      fetchAllSubcollectionDocs(uid, c.id, 'allocations'),
      fetchAllSubcollectionDocs(uid, c.id, 'revisions'),
    ]);
    const existingTxIds = new Set(existingTxDocs.map((d) => d.id));
    const existingAllocIds = new Set(existingAllocDocs.map((d) => d.id));
    const existingRevIds = new Set(existingRevDocs.map((d) => d.id));

    const newTxs = incomingTxs.filter((t) => {
      if (existingTxIds.has(t.id)) {
        skippedExisting += 1;
        return false;
      }
      return true;
    });
    const newAllocs = incomingAllocs.filter((a) => {
      if (existingAllocIds.has(a.id)) {
        skippedExisting += 1;
        return false;
      }
      return true;
    });
    const newRevs = incomingRevs.filter((r) => {
      if (existingRevIds.has(r.id)) {
        skippedExisting += 1;
        return false;
      }
      return true;
    });

    if (newTxs.length === 0 && newAllocs.length === 0 && newRevs.length === 0) continue;

    const mergedTxs: LedgerTransaction[] = existingTxDocs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<LedgerTransaction, 'id'>),
    }));

    const pendingWrites: { ref: DocumentReference; data: Record<string, unknown> }[] = [];

    for (const tx of newTxs) {
      const amount = Math.round(Number(tx.amount));
      if (!Number.isFinite(amount) || amount <= 0) continue;
      const txType = tx.type === 'payment' ? 'payment' : 'debt';
      const txDate = dateRegex.test(tx.date) ? tx.date : getTodayISO();
      pendingWrites.push({
        ref: doc(db, 'customers', c.id, 'transactions', tx.id),
        data: {
          ownerId: uid,
          customerId: c.id,
          type: txType,
          paymentMethod: tx.paymentMethod || 'none',
          entryKind: tx.entryKind || 'normal',
          status: tx.status === 'reversed' ? 'reversed' : 'active',
          relatedTransactionId: tx.relatedTransactionId || '',
          reason: (tx.reason || '').slice(0, 300),
          amount,
          description: (tx.description || '').slice(0, 300),
          date: txDate,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
      mergedTxs.push({
        id: tx.id,
        ownerId: uid,
        customerId: c.id,
        type: txType,
        paymentMethod: tx.paymentMethod || 'none',
        entryKind: tx.entryKind || 'normal',
        status: tx.status === 'reversed' ? 'reversed' : 'active',
        amount,
        description: tx.description || '',
        date: txDate,
      });
      addedTransactions += 1;
    }

    for (const al of newAllocs) {
      const aAmt = Math.round(Number(al.amount));
      if (!Number.isFinite(aAmt) || aAmt <= 0) continue;
      pendingWrites.push({
        ref: doc(db, 'customers', c.id, 'allocations', al.id),
        data: {
          ownerId: uid,
          customerId: c.id,
          paymentTransactionId: al.paymentTransactionId,
          debtTransactionId: al.debtTransactionId,
          amount: aAmt,
          createdAt: serverTimestamp(),
        },
      });
      addedAllocations += 1;
    }

    for (const rv of newRevs) {
      pendingWrites.push({
        ref: doc(db, 'customers', c.id, 'revisions', rv.id),
        data: {
          ownerId: uid,
          customerId: c.id,
          originalTransactionId: rv.originalTransactionId,
          reversalTransactionId: rv.reversalTransactionId,
          replacementTransactionId: rv.replacementTransactionId || '',
          action: rv.action === 'adjustment' ? 'adjustment' : 'reversal',
          reason: (rv.reason || 'بازیابی از پشتیبان').slice(0, 300),
          previousType: rv.previousType === 'payment' ? 'payment' : 'debt',
          previousAmount: Math.max(1, Math.round(Number(rv.previousAmount) || 1)),
          newType: rv.newType === 'debt' || rv.newType === 'payment' ? rv.newType : 'none',
          newAmount: Math.max(0, Math.round(Number(rv.newAmount) || 0)),
          createdAt: serverTimestamp(),
        },
      });
      addedRevisions += 1;
    }

    if (pendingWrites.length === 0) continue;

    const custRef = doc(db, 'customers', c.id);
    const recalculated = computeTotalsFromList(mergedTxs);

    for (let i = 0; i < pendingWrites.length; i += MAX_OPS_PER_BATCH) {
      const chunk = pendingWrites.slice(i, i + MAX_OPS_PER_BATCH);
      const isLastChunk = i + MAX_OPS_PER_BATCH >= pendingWrites.length;
      const batch = writeBatch(db);
      for (const op of chunk) {
        batch.set(op.ref, op.data);
      }
      // Always touch parent updatedAt in every batch to satisfy Firestore atomicity rule
      // getAfter(parentCustomerPath).data.updatedAt == request.time
      if (isLastChunk) {
        batch.update(custRef, {
          ...recalculated,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(custRef, {
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  }

  return {
    addedCustomers,
    addedTransactions,
    addedAllocations,
    addedRevisions,
    skippedExisting,
  };
}

export async function fetchAllCustomerAuditData(uid: string, customers: Customer[]) {
  const allRevisions: LedgerRevision[] = [];
  for (const c of customers) {
    if (c.transactionCount === 0) continue;
    const docs = await fetchAllSubcollectionDocs(uid, c.id, 'revisions');
    docs.forEach((d) => {
      allRevisions.push({
        id: d.id,
        ...(d.data() as Omit<LedgerRevision, 'id'>),
      });
    });
  }
  return allRevisions;
}

export { collection };
