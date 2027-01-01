import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchAllSubcollectionDocs } from '../services/ledgerService';
import type { Customer, LedgerTransaction } from '../types';

interface CacheEntry {
  sig: string;
  txs: LedgerTransaction[];
}

const CONCURRENCY = 6;

function customerSignature(c: Customer): string {
  return `${c.transactionCount}:${c.totalDebt}:${c.totalPaid}:${c.lastTransactionDate}:${c.updatedAt?.toMillis?.() ?? 0}`;
}

/**
 * Fetches transactions across all active customers strictly through the
 * existing per-customer Firestore rules (no collectionGroup wildcard needed),
 * caching each customer's ledger by its live summary signature so tab switches
 * and unrelated updates stay fast and quota-friendly.
 */
export function useMonthlyTransactions(uid: string | null, customers: Customer[]) {
  const cacheRef = useRef<Map<string, CacheEntry>>(new Map());
  const prevUidRef = useRef<string | null>(null);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [loading, setLoading] = useState(false);

  const syncKey = useMemo(() => {
    if (!uid) return '';
    return customers
      .filter((c) => c.transactionCount > 0)
      .map((c) => `${c.id}=${customerSignature(c)}`)
      .sort()
      .join('|');
  }, [uid, customers]);

  useEffect(() => {
    if (!uid) {
      cacheRef.current.clear();
      prevUidRef.current = null;
      setTransactions([]);
      setLoading(false);
      return;
    }

    if (prevUidRef.current !== uid) {
      cacheRef.current.clear();
      prevUidRef.current = uid;
    }

    const activeCustomers = customers.filter((c) => c.transactionCount > 0);
    const activeIds = new Set(activeCustomers.map((c) => c.id));

    // Prune removed or emptied customers
    for (const cachedId of Array.from(cacheRef.current.keys())) {
      if (!activeIds.has(cachedId)) {
        cacheRef.current.delete(cachedId);
      }
    }

    const stale = activeCustomers.filter((c) => {
      const entry = cacheRef.current.get(c.id);
      return !entry || entry.sig !== customerSignature(c);
    });

    const flattenCache = () => {
      const all: LedgerTransaction[] = [];
      for (const entry of cacheRef.current.values()) {
        all.push(...entry.txs);
      }
      return all;
    };

    if (stale.length === 0) {
      setTransactions(flattenCache());
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(cacheRef.current.size === 0);

    (async () => {
      try {
        for (let i = 0; i < stale.length; i += CONCURRENCY) {
          if (cancelled) return;
          const chunk = stale.slice(i, i + CONCURRENCY);
          await Promise.all(
            chunk.map(async (c) => {
              const docs = await fetchAllSubcollectionDocs(uid, c.id, 'transactions');
              if (cancelled) return;
              const list = docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<LedgerTransaction, 'id'>),
              }));
              cacheRef.current.set(c.id, {
                sig: customerSignature(c),
                txs: list,
              });
            })
          );
        }
        if (!cancelled) {
          setTransactions(flattenCache());
        }
      } catch (err) {
        console.error('Failed to aggregate monthly transactions:', err);
        if (!cancelled) {
          setTransactions(flattenCache());
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [uid, syncKey, customers]);

  return { transactions, loading };
}
