import type { CurrencyUnit, PaymentMethod } from '../types';

export type AssistantAppId = 'debtors' | 'mrfifa';

export type AssistantActionType = 'add_debt' | 'add_payment' | 'update_customer';

export interface AssistantConnectedSources {
  debtors: boolean;
  mrfifa: boolean;
}

/**
 * Strictly typed proposed action returned by the shared assistant backend.
 * The assistant NEVER executes this directly — the host app MUST display it
 * for explicit user confirmation, verify customer identity, and check duplicates.
 */
export interface AssistantActionProposal {
  idempotencyKey: string;
  actionType: AssistantActionType;
  customerId?: string;
  customerName: string;
  amount?: number;
  paymentMethod?: Exclude<PaymentMethod, 'none'>;
  description?: string;
  date?: string;
  phone?: string;
  notes?: string;
  dueDate?: string;
  duplicateWarning?: string | null;
}

export interface RawServerActionProposal {
  actionType: AssistantActionType;
  customerName: string;
  amount?: number;
  paymentMethod?: 'cash' | 'card_to_card' | 'pos';
  description?: string;
  date?: string;
  phone?: string;
  notes?: string;
  dueDate?: string;
}

export interface AssistantQaResponse {
  text?: string;
  proposedAction?: RawServerActionProposal | null;
  connectedSources?: AssistantConnectedSources;
  error?: string;
}

/**
 * Future read-only adapter contract for MRFIFA.
 * Not connected yet — reserved so both apps can share the same /api/assistant
 * endpoint without duplicating AI logic or leaking cross-app data.
 */
export interface MrfifaActivitySnapshot {
  dateJalali: string;
  visitorsToday: number;
  activeCustomersToday: number;
  notes?: string;
}

export interface MrfifaActivityAdapter {
  readonly appId: 'mrfifa';
  isConnected(): boolean;
  getDailySnapshot(dateISO: string): Promise<MrfifaActivitySnapshot | null>;
}

export interface SharedAssistantRequestBase {
  appId?: AssistantAppId;
  shopName?: string;
  shopPhone?: string;
  currency?: CurrencyUnit;
}
