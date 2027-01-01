/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { Moon, RefreshCw, Settings, Sparkles, Sun, Users } from 'lucide-react';
import { AmbientBackground } from './components/AmbientBackground';
import { AssistantDrawer } from './components/AssistantDrawer';
import { AuthScreen } from './components/AuthScreen';
import { CorrectionModal } from './components/CorrectionModal';
import { CustomerDetailView } from './components/CustomerDetailView';
import { CustomersView } from './components/CustomersView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConfirmModal, CustomerModal, TransactionModal } from './components/Modals';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PinLockScreen } from './components/PinLockScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReceiptModal } from './components/ReceiptModal';
import { ReminderQueueModal } from './components/ReminderQueueModal';
import { SettingsView } from './components/SettingsView';
import { SmsReminderModal } from './components/SmsReminderModal';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { usePinLock } from './hooks/usePinLock';
import { useTheme } from './hooks/useTheme';
import {
  addTransaction,
  adjustTransaction,
  buildAllocationsQuery,
  buildCustomersQuery,
  buildRevisionsQuery,
  buildTransactionsQuery,
  createCustomer,
  deleteCustomerAndTransactions,
  markCustomerReminded,
  reverseTransaction,
  saveReminderSettings,
  saveShopSettings,
  updateCustomerProfile,
} from './services/ledgerService';
import {
  applyRemoteMrfifaDebtor,
  buildSharedAiEventsQuery,
  buildSharedDebtorsQuery,
  deleteSharedDebtor,
  getAiContextDocRef,
  isAiEventProcessed,
  markAiEventProcessed,
  migrateCustomersToSharedDebtors,
  syncAiContextDebounced,
  upsertSharedDebtorDebounced,
} from './services/sharedSyncService';
import type {
  AppTab,
  CurrencyUnit,
  Customer,
  CustomerFilter,
  CustomerInput,
  LedgerRevision,
  LedgerTransaction,
  PaymentAllocation,
  ReminderSettings,
  SharedAiContext,
  SharedAiEvent,
  SharedDebtor,
  ShopSettings,
  TransactionInput,
  TransactionType,
} from './types';
import { copyTextToClipboard, getTodayISO } from './utils/format';
import {
  getEligibleReminderCustomers,
  loadCachedCardSettings,
  normalizeReminderSettings,
  renderReminderMessage,
  saveCachedCardSettings,
} from './utils/reminderUtils';

function MainApp() {
  const { theme, toggleTheme } = useTheme();
  const {
    hasPin,
    biometricEnabled,
    biometricSupported,
    locked,
    setPin,
    verifyPin,
    enableBiometric,
    disableBiometric,
    verifyBiometric,
    clearPin,
    lockNow,
  } = usePinLock();

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [reminderQueueOpen, setReminderQueueOpen] = useState(false);

  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customersLoading, setCustomersLoading] = useState(true);
  const [customerLimit, setCustomerLimit] = useState(500);
  const [hasMoreCustomers, setHasMoreCustomers] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('customers');
  const [customerFilterPreset, setCustomerFilterPreset] = useState<CustomerFilter>('all');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [allocations, setAllocations] = useState<PaymentAllocation[]>([]);
  const [revisions, setRevisions] = useState<LedgerRevision[]>([]);
  const [transactionsLoading, setTransactionsLoading] = useState(false);
  const [txLimit, setTxLimit] = useState(500);
  const [hasMoreTransactions, setHasMoreTransactions] = useState(false);

  // Two-way MRFIFA sync state & loop-prevention refs
  const [sharedDebtorsCount, setSharedDebtorsCount] = useState(0);
  const [sharedAiContext, setSharedAiContext] = useState<SharedAiContext | null>(null);
  const [syncingMigration, setSyncingMigration] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);
  const customersRef = useRef<Customer[]>([]);
  const initialSharedDebtorsLoadedRef = useRef(false);
  const initialAiEventsLoadedRef = useRef(false);
  const autoMigrationAttemptedUidRef = useRef<string | null>(null);

  // Modal state
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [txModalState, setTxModalState] = useState<{
    open: boolean;
    customer?: Customer | null;
    type?: TransactionType;
  }>({ open: false });

  const [receiptTx, setReceiptTx] = useState<LedgerTransaction | null>(null);
  const [correctingTx, setCorrectingTx] = useState<LedgerTransaction | null>(null);
  const [reminderCustomer, setReminderCustomer] = useState<Customer | null>(null);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setSettings(null);
        setCustomers([]);
        setSelectedCustomerId(null);
        setTransactions([]);
        setAllocations([]);
        setRevisions([]);
        setSharedDebtorsCount(0);
        setSharedAiContext(null);
        initialSharedDebtorsLoadedRef.current = false;
        initialAiEventsLoadedRef.current = false;
        autoMigrationAttemptedUidRef.current = null;
        setCustomersLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  // Keep fresh reference to customers for incoming shared_debtors listener
  useEffect(() => {
    customersRef.current = customers;
  }, [customers]);

  const uid = user?.uid ?? null;

  // Subscribe to shopSettings (live sync across devices)
  useEffect(() => {
    if (!authReady || !uid) return;
    const ref = doc(db, 'shopSettings', uid);
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setSettings(snap.data() as ShopSettings);
        } else {
          setSettings(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `shopSettings/${uid}`);
      }
    );
    return unsubscribe;
  }, [authReady, uid]);

  // Subscribe to customers collection (single live listener, paginated beyond 500)
  useEffect(() => {
    if (!authReady || !uid) return;
    setCustomersLoading((prev) => customers.length === 0 ? true : prev);
    const q = buildCustomersQuery(uid, customerLimit);
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Customer, 'id'>),
        }));
        setCustomers(list);
        setHasMoreCustomers(snap.docs.length >= customerLimit);
        setCustomersLoading(false);
      },
      (error) => {
        setCustomersLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'customers');
      }
    );
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, uid, customerLimit]);

  // Reset transaction page size when switching customers
  useEffect(() => {
    setTxLimit(500);
    setHasMoreTransactions(false);
  }, [selectedCustomerId]);

  // Subscribe to selected customer's transactions subcollection (paginated beyond 500)
  useEffect(() => {
    if (!authReady || !uid || !selectedCustomerId) {
      setTransactions([]);
      setHasMoreTransactions(false);
      return;
    }
    setTransactionsLoading(true);
    const q = buildTransactionsQuery(uid, selectedCustomerId, txLimit);
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<LedgerTransaction, 'id'>),
        }));
        setTransactions(list);
        setHasMoreTransactions(snap.docs.length >= txLimit);
        setTransactionsLoading(false);
      },
      (error) => {
        setTransactionsLoading(false);
        handleFirestoreError(
          error,
          OperationType.LIST,
          `customers/${selectedCustomerId}/transactions`
        );
      }
    );
    return unsubscribe;
  }, [authReady, uid, selectedCustomerId, txLimit]);

  // Subscribe to selected customer's allocations & revisions subcollections
  useEffect(() => {
    if (!authReady || !uid || !selectedCustomerId) {
      setAllocations([]);
      setRevisions([]);
      return;
    }
    const unsubAlloc = onSnapshot(
      buildAllocationsQuery(uid, selectedCustomerId, txLimit),
      (snap) => {
        setAllocations(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PaymentAllocation, 'id'>),
          }))
        );
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `customers/${selectedCustomerId}/allocations`
        );
      }
    );
    const unsubRev = onSnapshot(
      buildRevisionsQuery(uid, selectedCustomerId, txLimit),
      (snap) => {
        setRevisions(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<LedgerRevision, 'id'>),
          }))
        );
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `customers/${selectedCustomerId}/revisions`
        );
      }
    );
    return () => {
      unsubAlloc();
      unsubRev();
    };
  }, [authReady, uid, selectedCustomerId, txLimit]);

  // Subscribe to shared_debtors (real-time two-way sync with MRFIFA GAME)
  useEffect(() => {
    if (!authReady || !uid) return;
    initialSharedDebtorsLoadedRef.current = false;

    const unsubscribe = onSnapshot(
      buildSharedDebtorsQuery(uid),
      (snap) => {
        setSharedDebtorsCount(snap.size);
        const isInitial = !initialSharedDebtorsLoadedRef.current;
        initialSharedDebtorsLoadedRef.current = true;

        for (const change of snap.docChanges()) {
          if (change.type !== 'added' && change.type !== 'modified') continue;
          if (change.doc.metadata.hasPendingWrites) continue;
          const raw = change.doc.data() as Omit<SharedDebtor, 'id'>;
          if (raw.lastUpdatedBy !== 'mrfifa' || raw.ownerId !== uid) continue;

          const remote: SharedDebtor = { ...raw, id: change.doc.id };
          const localCustomer = customersRef.current.find((c) => c.id === remote.id);
          void applyRemoteMrfifaDebtor(uid, remote, localCustomer)
            .then((result) => {
              if (!isInitial && result !== 'skipped') {
                showToast(
                  result === 'created'
                    ? `بدهکار «${remote.name}» از MRFIFA دریافت شد.`
                    : `حساب «${remote.name}» از MRFIFA همگام شد.`
                );
              }
            })
            .catch((err) => {
              console.warn('applyRemoteMrfifaDebtor failed:', err);
            });
        }
      },
      (error) => {
        console.warn('shared_debtors listener error:', error);
      }
    );

    return unsubscribe;
  }, [authReady, uid]);

  // Subscribe to shared_ai_events (incoming events emitted by MRFIFA's AI)
  useEffect(() => {
    if (!authReady || !uid) return;
    initialAiEventsLoadedRef.current = false;

    const unsubscribe = onSnapshot(
      buildSharedAiEventsQuery(uid),
      (snap) => {
        const isInitial = !initialAiEventsLoadedRef.current;
        initialAiEventsLoadedRef.current = true;

        if (isInitial) {
          for (const d of snap.docs) {
            markAiEventProcessed(uid, d.id);
          }
          return;
        }

        for (const change of snap.docChanges()) {
          if (change.type !== 'added') continue;
          if (change.doc.metadata.hasPendingWrites) continue;
          if (isAiEventProcessed(uid, change.doc.id)) continue;

          const event = change.doc.data() as Omit<SharedAiEvent, 'id'>;
          markAiEventProcessed(uid, change.doc.id);
          if (event.sourceProgram === 'mrfifa') {
            const label =
              typeof event.payload?.customerName === 'string' && event.payload.customerName
                ? ` (${event.payload.customerName})`
                : '';
            showToast(`رویداد جدید از هوش مصنوعی MRFIFA${label}`);
          }
        }
      },
      (error) => {
        console.warn('shared_ai_events listener error:', error);
      }
    );

    return unsubscribe;
  }, [authReady, uid]);

  // Subscribe to shared live AI context document at ai_context/{uid}
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsubscribe = onSnapshot(
      getAiContextDocRef(uid),
      (snap) => {
        if (snap.exists()) {
          setSharedAiContext(snap.data() as SharedAiContext);
        } else {
          setSharedAiContext(null);
        }
      },
      (error) => {
        console.warn('ai_context listener error:', error);
      }
    );
    return unsubscribe;
  }, [authReady, uid]);

  // Automatic one-time idempotent migration of existing customers into shared_debtors
  useEffect(() => {
    if (!authReady || !uid || customersLoading) return;
    if (autoMigrationAttemptedUidRef.current === uid) return;
    autoMigrationAttemptedUidRef.current = uid;

    void migrateCustomersToSharedDebtors(uid).catch((err) => {
      console.warn('shared_debtors initial migration deferred:', err);
    });
  }, [authReady, uid, customersLoading]);

  const currency: CurrencyUnit = settings?.currency || 'تومان';

  // Keep ai_context/{uid} synchronized (debounced) whenever customers or currency change
  useEffect(() => {
    if (!authReady || !uid || customersLoading) return;
    syncAiContextDebounced(uid, customers, currency, sharedAiContext?.mrfifaSummary);
  }, [authReady, uid, customersLoading, customers, currency, sharedAiContext?.mrfifaSummary]);

  const handleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code = (error as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError('مرورگر پنجره ورود را مسدود کرد. لطفاً اجازه نمایش پنجره بازشو را بدهید.');
      } else {
        setAuthError('ورود با حساب گوگل ناموفق بود. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const selectedCustomer = selectedCustomerId
    ? customers.find((c) => c.id === selectedCustomerId) ?? null
    : null;

  const shopName = settings?.shopName || 'دفتر حساب';
  const reminderSettings = useMemo(() => {
    const raw = settings?.reminderSettings;
    const base = normalizeReminderSettings(raw);
    const firestoreDefinesCards = Boolean(
      raw && ('cardNumber' in raw || 'bankCards' in raw)
    );
    if (firestoreDefinesCards) return base;
    const cached = loadCachedCardSettings(uid);
    if (!cached) return base;
    return normalizeReminderSettings({
      ...base,
      cardNumber: cached.cardNumber,
      bankCards: cached.bankCards,
      defaultCardId: cached.defaultCardId,
    });
  }, [settings?.reminderSettings, uid]);

  // Mirror Firestore bank card settings into LocalStorage for instant offline access
  useEffect(() => {
    if (!authReady || !uid || !settings?.reminderSettings) return;
    const normalized = normalizeReminderSettings(settings.reminderSettings);
    saveCachedCardSettings(uid, normalized);
  }, [authReady, uid, settings?.reminderSettings]);

  const eligibleReminders = useMemo(
    () => getEligibleReminderCustomers(customers, reminderSettings, getTodayISO()),
    [customers, reminderSettings]
  );

  const handleSaveReminderSettings = async (next: ReminderSettings) => {
    if (!uid) return;
    saveCachedCardSettings(uid, next);
    await saveReminderSettings(uid, next, !settings, {
      shopName,
      ownerName: settings?.ownerName || user?.displayName || '',
      shopPhone: settings?.shopPhone || '',
      currency,
    });
    showToast('تنظیمات یادآور سررسید ذخیره شد.');
  };

  const handleMarkCustomerReminded = async (customerId: string, dateISO: string) => {
    await markCustomerReminded(customerId, dateISO);
    showToast('تاریخ یادآوری ثبت شد.');
  };

  const handleCopyReminderSms = (customer: Customer) => {
    const text = renderReminderMessage(
      customer,
      reminderSettings,
      shopName,
      settings?.shopPhone,
      currency,
      getTodayISO()
    );
    void copyTextToClipboard(text).then((ok) => {
      if (ok) {
        showToast('متن پیامک کپی شد');
      } else {
        showToast('کپی متن انجام نشد. لطفاً دستی انتخاب و کپی کنید.');
      }
    });
  };

  const handleSaveCustomer = async (input: CustomerInput) => {
    if (!uid) return;
    if (editingCustomer) {
      await updateCustomerProfile(editingCustomer.id, input);
      upsertSharedDebtorDebounced(uid, {
        id: editingCustomer.id,
        name: input.name,
        phone: input.phone,
        balance: editingCustomer.balance,
        notes: input.notes,
        lastTransactionNote: editingCustomer.lastTransactionNote,
      });
      showToast('مشخصات مشتری بروزرسانی شد.');
    } else {
      const id = await createCustomer(uid, input);
      upsertSharedDebtorDebounced(
        uid,
        {
          id,
          name: input.name,
          phone: input.phone,
          balance: 0,
          notes: input.notes,
          lastTransactionNote: '',
        },
        { immediate: true }
      );
      showToast('مشتری جدید ثبت شد.');
      setSelectedCustomerId(id);
      setActiveTab('customers');
    }
  };

  const handleSaveTransaction = async (
    customer: Customer,
    input: TransactionInput,
    nextDueDate?: string
  ) => {
    if (!uid) return;
    await addTransaction(uid, customer, input, nextDueDate);
    const nextBalance =
      customer.balance + (input.type === 'debt' ? input.amount : -input.amount);
    upsertSharedDebtorDebounced(uid, {
      ...customer,
      balance: Math.max(0, nextBalance),
      lastTransactionNote: input.description || customer.lastTransactionNote,
    });
    showToast(input.type === 'debt' ? 'نسیه جدید ثبت شد.' : 'پرداخت ثبت شد.');
  };

  const handleSyncAllSharedDebtors = async () => {
    if (!uid) return { migratedCount: 0, skippedCount: 0 };
    setSyncingMigration(true);
    try {
      return await migrateCustomersToSharedDebtors(uid, { force: true });
    } finally {
      setSyncingMigration(false);
    }
  };

  const handleManualSync = async () => {
    if (!uid || syncingMigration) return;
    setSyncingMigration(true);
    try {
      const res = await migrateCustomersToSharedDebtors(uid, { force: true });
      showToast(
        res.migratedCount > 0
          ? `همگام‌سازی انجام شد: ${new Intl.NumberFormat('fa-IR').format(res.migratedCount)} سند جدید ارسال شد.`
          : 'تمام اطلاعات با shared_debtors همگام است.'
      );
    } catch {
      showToast('خطا در همگام‌سازی دستی با Firestore.');
    } finally {
      setSyncingMigration(false);
    }
  };

  const handleSaveSettings = async (payload: {
    shopName: string;
    ownerName: string;
    shopPhone: string;
    currency: CurrencyUnit;
  }) => {
    if (!uid) return;
    await saveShopSettings(uid, payload, settings === null);
    showToast('تنظیمات با موفقیت ذخیره شد.');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen app-atmosphere flex items-center justify-center">
        <AmbientBackground />
        <div className="flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100 glass-panel rounded-2xl px-5 py-3.5 animate-glass-pop">
          <img
            src="/icon.svg"
            alt="دفتر حساب"
            className="w-8 h-8 rounded-lg shadow-sm"
            referrerPolicy="no-referrer"
          />
          <span>در حال آماده‌سازی...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AmbientBackground />
        <AuthScreen
          onSignIn={() => void handleSignIn()}
          loading={authLoading}
          error={authError}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (locked) {
    return (
      <>
        <AmbientBackground />
        <PinLockScreen
          biometricEnabled={biometricEnabled}
          biometricSupported={biometricSupported}
          onVerifyPin={verifyPin}
          onVerifyBiometric={verifyBiometric}
        />
        <OfflineIndicator />
      </>
    );
  }

  const navItems: { id: AppTab; label: string; icon: React.ReactNode }[] = [
    { id: 'customers', label: 'بدهکاران', icon: <Users className="w-5 h-5" /> },
    { id: 'settings', label: 'تنظیمات', icon: <Settings className="w-5 h-5" /> },
  ];

  const handleNavigateTab = (tab: AppTab) => {
    setActiveTab(tab);
    setSelectedCustomerId(null);
    if (tab === 'customers') {
      setCustomerFilterPreset('all');
    }
  };

  return (
    <div className="min-h-screen app-atmosphere text-slate-900 dark:text-slate-100 flex flex-col">
      <AmbientBackground />

      {/* Sleek Floating Top Header — Desktop & Mobile */}
      <div className="sticky top-0 lg:top-4 z-30 w-full lg:px-8 no-print">
        <header className="max-w-6xl mx-auto h-[58px] lg:h-[70px] px-3.5 sm:px-5 lg:px-6 flex items-center justify-between gap-3 glass-nav !rounded-none lg:!rounded-3xl !border-x-0 !border-t-0 lg:!border pt-safe">
          {/* Stylish Brand Wordmark: بدهکاران mrfifa */}
          <button
            type="button"
            onClick={() => handleNavigateTab('customers')}
            className="flex items-center gap-2 min-w-0 text-right group focus:outline-none"
          >
            <h1 className="brand-wordmark text-[17px] sm:text-xl lg:text-[23px] font-black text-slate-900 dark:text-white leading-none flex items-baseline gap-1.5 whitespace-nowrap truncate">
              <span>بدهکاران</span>
              <span
                dir="ltr"
                className="brand-wordmark-latin text-[16px] sm:text-[19px] lg:text-[22px] font-extrabold tracking-wide"
              >
                mrfifa
              </span>
            </h1>
          </button>

          {/* Desktop Center Navigation */}
          <nav
            aria-label="منوی اصلی"
            className="hidden lg:flex items-center gap-1 p-1 rounded-2xl bg-slate-900/6 dark:bg-white/6 border border-white/55 dark:border-white/12"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigateTab(item.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap min-h-[40px] glass-nav-item ${
                    active ? 'glass-nav-item-active' : ''
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right/End Actions: Sync Status + Manual Refresh + AI Assistant + Install Guide */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/40 dark:bg-white/6 border border-white/60 dark:border-white/12 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              <span
                className={`w-2 h-2 rounded-full ${
                  !isOnline
                    ? 'bg-amber-500 animate-pulse'
                    : syncingMigration
                    ? 'bg-sky-500 animate-ping'
                    : 'bg-emerald-500'
                }`}
              />
              <span>
                {!isOnline ? 'آفلاین' : syncingMigration ? 'در حال همگام‌سازی' : 'متصل و همگام'}
              </span>
            </div>
            <button
              type="button"
              disabled={syncingMigration}
              onClick={() => void handleManualSync()}
              title="همگام‌سازی دستی با Firestore"
              className="inline-flex items-center justify-center rounded-xl lg:rounded-2xl glass-btn p-2 text-slate-900 dark:text-white disabled:opacity-50 min-h-[38px] lg:min-h-[40px] min-w-[38px] lg:min-w-[40px]"
              aria-label="همگام‌سازی دستی"
            >
              <RefreshCw
                className={`w-4 h-4 text-emerald-700 dark:text-emerald-300 ${
                  syncingMigration ? 'animate-spin' : ''
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => setAssistantOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl lg:rounded-2xl glass-btn px-2.5 lg:px-3.5 py-1.5 lg:py-2 text-xs lg:text-[13px] font-semibold text-slate-900 dark:text-white whitespace-nowrap shrink-0 min-h-[38px] lg:min-h-[40px]"
              aria-label="دستیار هوشمند"
            >
              <Sparkles className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
              <span className="hidden sm:inline">دستیار هوشمند</span>
              <span className="sm:hidden">دستیار</span>
            </button>
            <PWAInstallButton variant="header" />
          </div>
        </header>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Scrollable Workspace */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 lg:py-8 pb-24 lg:pb-12">
          {selectedCustomer ? (
            <CustomerDetailView
              customer={selectedCustomer}
              transactions={transactions}
              allocations={allocations}
              revisions={revisions}
              loading={transactionsLoading}
              currency={currency}
              onBack={() => setSelectedCustomerId(null)}
              onEditCustomer={() => {
                setEditingCustomer(selectedCustomer);
                setCustomerModalOpen(true);
              }}
              onDeleteCustomer={() =>
                setConfirmState({
                  title: 'حذف پرونده مشتری',
                  message: `آیا مطمئن هستید که می‌خواهید پرونده «${selectedCustomer.name}» و تمام تراکنش‌های آن را برای همیشه حذف کنید؟`,
                  confirmLabel: 'بله، حذف شود',
                  onConfirm: async () => {
                    const targetId = selectedCustomer.id;
                    await deleteCustomerAndTransactions(uid!, targetId);
                    await deleteSharedDebtor(uid!, targetId);
                    setSelectedCustomerId(null);
                    showToast('پرونده مشتری حذف شد.');
                  },
                })
              }
              onAddTransaction={(type) =>
                setTxModalState({ open: true, customer: selectedCustomer, type })
              }
              onViewReceipt={(tx) => setReceiptTx(tx)}
              onCorrectTransaction={(tx) => setCorrectingTx(tx)}
              onOpenReminder={() => setReminderCustomer(selectedCustomer)}
              hasMoreTransactions={hasMoreTransactions}
              loadingMoreTransactions={transactionsLoading}
              onLoadMoreTransactions={() => setTxLimit((prev) => prev + 500)}
            />
          ) : activeTab === 'customers' ? (
            <CustomersView
              key={customerFilterPreset}
              customers={customers}
              currency={currency}
              loading={customersLoading}
              initialFilter={customerFilterPreset}
              onSelectCustomer={(id) => setSelectedCustomerId(id)}
              onAddCustomer={() => {
                setEditingCustomer(null);
                setCustomerModalOpen(true);
              }}
              onQuickTransaction={() =>
                setTxModalState({ open: true, customer: null, type: 'debt' })
              }
              onQuickAddTx={(customer, type) =>
                setTxModalState({ open: true, customer, type })
              }
              onOpenReminder={(customer) => setReminderCustomer(customer)}
              onCopyReminderSms={handleCopyReminderSms}
              eligibleReminderCount={eligibleReminders.length}
              onOpenReminderQueue={() => setReminderQueueOpen(true)}
              hasMoreCustomers={hasMoreCustomers}
              loadingMoreCustomers={customersLoading}
              onLoadMoreCustomers={() => setCustomerLimit((prev) => prev + 500)}
            />
          ) : (
            <SettingsView
              user={user}
              settings={settings}
              customers={customers}
              theme={theme}
              hasPin={hasPin}
              biometricEnabled={biometricEnabled}
              biometricSupported={biometricSupported}
              onSetPin={setPin}
              onEnableBiometric={enableBiometric}
              onDisableBiometric={disableBiometric}
              onClearPin={clearPin}
              onLockNow={lockNow}
              onToggleTheme={toggleTheme}
              onSaveSettings={handleSaveSettings}
              onSaveReminderSettings={handleSaveReminderSettings}
              reminderSettings={reminderSettings}
              eligibleReminderCount={eligibleReminders.length}
              onOpenReminderQueue={() => setReminderQueueOpen(true)}
              sharedDebtorsCount={sharedDebtorsCount}
              sharedAiContext={sharedAiContext}
              syncingMigration={syncingMigration}
              onSyncAllSharedDebtors={handleSyncAllSharedDebtors}
              onSignOut={handleSignOut}
            />
          )}
        </main>
      </div>

      {/* Mobile Floating Detached VisionOS Glass Bottom Dock (62px) */}
      <nav
        aria-label="منوی اصلی"
        className="lg:hidden fixed bottom-3 left-3 right-3 z-30 h-[62px] px-2 grid grid-cols-2 items-center gap-1.5 rounded-3xl glass-nav pb-safe no-print"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigateTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-2xl glass-nav-item ${
                active ? 'glass-nav-item-active' : ''
              }`}
            >
              {item.icon}
              <span className="text-[11px] font-semibold leading-none">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      {customerModalOpen && (
        <CustomerModal
          currency={currency}
          editingCustomer={editingCustomer}
          existingCustomers={customers}
          onClose={() => {
            setCustomerModalOpen(false);
            setEditingCustomer(null);
          }}
          onSubmit={handleSaveCustomer}
        />
      )}

      {txModalState.open && (
        <TransactionModal
          uid={uid ?? undefined}
          customers={customers}
          initialCustomer={txModalState.customer}
          initialType={txModalState.type}
          currency={currency}
          customerTransactions={
            txModalState.customer && txModalState.customer.id === selectedCustomerId
              ? transactions
              : []
          }
          customerAllocations={
            txModalState.customer && txModalState.customer.id === selectedCustomerId
              ? allocations
              : []
          }
          onClose={() => setTxModalState({ open: false })}
          onSubmit={handleSaveTransaction}
        />
      )}

      {receiptTx && selectedCustomer && (
        <ReceiptModal
          customer={selectedCustomer}
          transaction={receiptTx}
          shopName={shopName}
          shopPhone={settings?.shopPhone}
          ownerName={settings?.ownerName}
          currency={currency}
          onClose={() => setReceiptTx(null)}
        />
      )}

      {correctingTx && selectedCustomer && (
        <CorrectionModal
          transaction={correctingTx}
          currency={currency}
          onReverse={async (reason) => {
            await reverseTransaction(uid!, selectedCustomer, correctingTx, reason, transactions);
            const delta = correctingTx.type === 'debt' ? -correctingTx.amount : correctingTx.amount;
            upsertSharedDebtorDebounced(uid!, {
              ...selectedCustomer,
              balance: Math.max(0, selectedCustomer.balance + delta),
              lastTransactionNote: reason || selectedCustomer.lastTransactionNote,
            });
            showToast('سند معکوس‌سازی ثبت و مانده اصلاح شد.');
          }}
          onAdjust={async (payload, reason) => {
            await adjustTransaction(
              uid!,
              selectedCustomer,
              correctingTx,
              payload,
              reason,
              transactions
            );
            const prevSigned =
              correctingTx.type === 'debt' ? correctingTx.amount : -correctingTx.amount;
            const nextSigned = payload.type === 'debt' ? payload.amount : -payload.amount;
            upsertSharedDebtorDebounced(uid!, {
              ...selectedCustomer,
              balance: Math.max(0, selectedCustomer.balance + (nextSigned - prevSigned)),
              lastTransactionNote: payload.description || reason || selectedCustomer.lastTransactionNote,
            });
            showToast('سند اصلاحیه با موفقیت ثبت شد.');
          }}
          onClose={() => setCorrectingTx(null)}
        />
      )}

      {reminderCustomer && (
        <SmsReminderModal
          customer={reminderCustomer}
          shopName={shopName}
          shopPhone={settings?.shopPhone}
          currency={currency}
          reminderSettings={reminderSettings}
          onMarkReminded={handleMarkCustomerReminded}
          onClose={() => setReminderCustomer(null)}
        />
      )}

      {reminderQueueOpen && (
        <ReminderQueueModal
          items={eligibleReminders}
          reminderSettings={reminderSettings}
          shopName={shopName}
          shopPhone={settings?.shopPhone}
          currency={currency}
          onMarkReminded={handleMarkCustomerReminded}
          onClose={() => setReminderQueueOpen(false)}
        />
      )}

      {confirmState && (
        <ConfirmModal
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          onConfirm={confirmState.onConfirm}
          onClose={() => setConfirmState(null)}
        />
      )}

      {/* Subtle Glass Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 lg:top-6 left-1/2 -translate-x-1/2 z-50 rounded-2xl glass-sheet text-slate-900 dark:text-slate-100 px-4 py-2.5 text-sm font-medium whitespace-nowrap animate-glass-pop"
        >
          {toast}
        </div>
      )}

      <button
        type="button"
        onClick={toggleTheme}
        className="fixed bottom-[82px] lg:bottom-6 left-4 lg:left-6 z-40 inline-flex items-center gap-2 rounded-2xl glass-sheet px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white hover:-translate-y-0.5 active:scale-[0.97] transition-all no-print"
        aria-label={theme === 'dark' ? 'تغییر به نمای روشن' : 'تغییر به نمای تیره'}
      >
        {theme === 'dark' ? (
          <Sun className="w-4 h-4 text-amber-400 shrink-0" />
        ) : (
          <Moon className="w-4 h-4 text-slate-700 shrink-0" />
        )}
        <span>{theme === 'dark' ? 'نمای روشن' : 'نمای تیره'}</span>
      </button>

      {assistantOpen && (
        <AssistantDrawer
          uid={uid!}
          customers={customers}
          shopName={shopName}
          shopPhone={settings?.shopPhone}
          currency={currency}
          sharedAiContext={sharedAiContext}
          onExecuteTransaction={async (customer, input) => {
            await addTransaction(uid!, customer, input);
            const nextBalance =
              customer.balance + (input.type === 'debt' ? input.amount : -input.amount);
            upsertSharedDebtorDebounced(uid!, {
              ...customer,
              balance: Math.max(0, nextBalance),
              lastTransactionNote: input.description || customer.lastTransactionNote,
            });
            showToast(input.type === 'debt' ? 'بدهی جدید با تأیید شما ثبت شد.' : 'پرداخت جدید با تأیید شما ثبت شد.');
          }}
          onExecuteUpdateCustomer={async (customer, updates) => {
            const nextPhone = updates.phone !== undefined ? updates.phone : customer.phone;
            const nextNotes = updates.notes !== undefined ? updates.notes : customer.notes;
            await updateCustomerProfile(customer.id, {
              name: customer.name,
              phone: nextPhone,
              address: customer.address,
              notes: nextNotes,
              dueDate: customer.dueDate,
            });
            upsertSharedDebtorDebounced(uid!, {
              ...customer,
              phone: nextPhone,
              notes: nextNotes,
            });
            showToast('اطلاعات مشتری با تأیید شما به‌روز شد.');
          }}
          onClose={() => setAssistantOpen(false)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
