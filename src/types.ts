import type { Timestamp } from 'firebase/firestore';

export type CurrencyUnit = 'تومان' | 'ریال';
export type TransactionType = 'debt' | 'payment';
export type LastTransactionType = 'none' | 'debt' | 'payment';
export type PaymentMethod = 'none' | 'cash' | 'card_to_card' | 'pos';
export type SettlementMethod = Exclude<PaymentMethod, 'none'>;
export type TransactionEntryKind = 'normal' | 'opening' | 'reversal' | 'adjustment';
export type TransactionStatus = 'active' | 'reversed';
export type RevisionAction = 'reversal' | 'adjustment';

export type CustomerFilter = 'all' | 'debtors' | 'overdue' | 'settled' | 'credit';
export type CustomerSort = 'balanceDesc' | 'recent' | 'name' | 'dueDate';
export type AppTab = 'dashboard' | 'customers' | 'reports' | 'settings';
export type ReminderTone = 'friendly' | 'due' | 'formal';

export const LIMITS = {
  ID_MAX: 128,
  SHOP_NAME_MAX: 100,
  OWNER_NAME_MAX: 100,
  PHONE_MAX: 20,
  CUSTOMER_NAME_MAX: 100,
  ADDRESS_MAX: 200,
  NOTES_MAX: 400,
  TX_DESC_MAX: 300,
  REASON_MAX: 300,
  LAST_NOTE_MAX: 120,
  DATE_LEN: 10,
  REMINDER_TEMPLATE_MAX: 500,
  CARD_NUMBER_MAX: 30,
  CARD_LABEL_MAX: 40,
  MAX_BANK_CARDS: 10,
  AMOUNT_MAX: 1_000_000_000_000,
} as const;

export const PATTERNS = {
  ID: /^[a-zA-Z0-9_-]+$/,
  PHONE: /^[0-9+\-\s]*$/,
  BANK_CARD: /^[0-9\-\s]*$/,
  OPTIONAL_DATE: /^$|^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  REQUIRED_DATE: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
} as const;

export interface BankCardInfo {
  id: string;
  label: string;
  number: string;
}

export interface ReminderSettings {
  enabled: boolean;
  daysAfterDue: number;
  repeatEveryDays: number;
  minBalance: number;
  tone: ReminderTone;
  customTemplate: string;
  cardNumber?: string;
  bankCards?: BankCardInfo[];
  defaultCardId?: string;
}

export interface ShopSettings {
  ownerId: string;
  shopName: string;
  ownerName: string;
  shopPhone: string;
  currency: CurrencyUnit;
  reminderSettings?: ReminderSettings;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Customer {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  balance: number;
  totalDebt: number;
  totalPaid: number;
  transactionCount: number;
  dueDate: string;
  lastTransactionType: LastTransactionType;
  lastTransactionAmount: number;
  lastTransactionNote: string;
  lastTransactionDate: string;
  lastTransactionMethod?: PaymentMethod;
  lastRemindedDate?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface LedgerTransaction {
  id: string;
  ownerId: string;
  customerId: string;
  type: TransactionType;
  paymentMethod?: PaymentMethod;
  entryKind?: TransactionEntryKind;
  status?: TransactionStatus;
  relatedTransactionId?: string;
  reason?: string;
  amount: number;
  description: string;
  date: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PaymentAllocation {
  id: string;
  ownerId: string;
  customerId: string;
  paymentTransactionId: string;
  debtTransactionId: string;
  amount: number;
  createdAt?: Timestamp | null;
}

export interface LedgerRevision {
  id: string;
  ownerId: string;
  customerId: string;
  originalTransactionId: string;
  reversalTransactionId: string;
  replacementTransactionId?: string;
  action: RevisionAction;
  reason: string;
  previousType: TransactionType;
  previousAmount: number;
  newType: LastTransactionType;
  newAmount: number;
  createdAt?: Timestamp | null;
}

export interface CustomerInput {
  name: string;
  phone: string;
  address: string;
  notes: string;
  dueDate: string;
  openingDebt?: number;
  openingType?: TransactionType;
  openingNote?: string;
}

export interface AllocationInput {
  debtTransactionId: string;
  amount: number;
}

export interface TransactionInput {
  type: TransactionType;
  paymentMethod?: PaymentMethod;
  entryKind?: TransactionEntryKind;
  amount: number;
  description: string;
  date: string;
  allocations?: AllocationInput[];
  idempotencyKey?: string;
}

// ---- Two-Way Real-Time Sync with MRFIFA GAME ----
export type SyncSourceProgram = 'debtbook' | 'mrfifa';
export type SharedDebtorStatus = 'unpaid' | 'paid';

export interface SharedDebtor {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  amount: number;
  device: string;
  createdAt: string; // Persian Jalali date & time string
  status: SharedDebtorStatus;
  note: string;
  lastUpdatedBy: SyncSourceProgram;
  updatedAt?: Timestamp | null;
}

export type SharedAiEventType =
  | 'add_debt'
  | 'add_payment'
  | 'settle_debt'
  | 'update_customer'
  | 'delete_customer'
  | 'summarize_debtors'
  | 'status_change'
  | 'sync_migration';

export interface SharedAiEvent {
  id: string;
  ownerId: string;
  type: SharedAiEventType;
  payload: Record<string, string | number | boolean | null>;
  sourceProgram: SyncSourceProgram;
  createdAt?: Timestamp | null;
}

export interface SharedAiContextTopDebtor {
  id: string;
  name: string;
  amount: number;
}

export interface SharedAiContext {
  ownerId: string;
  totalDebt: number;
  activeDebtors: number;
  totalCustomers: number;
  paidCustomers: number;
  currency: CurrencyUnit;
  summaryText: string;
  topDebtors: SharedAiContextTopDebtor[];
  mrfifaSummary?: string;
  lastUpdatedBy: SyncSourceProgram;
  updatedAt?: Timestamp | null;
}
