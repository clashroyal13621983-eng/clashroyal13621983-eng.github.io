import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  enableNetwork,
  onSnapshotsInSync,
  waitForPendingWrites,
  type SnapshotMetadata,
} from 'firebase/firestore';
import { db, isTransientNetworkError } from '../firebase';
import { getJalaliStamp } from '../utils/jalali';
import { LOCAL_KEYS, safeSetLocalStorage } from '../utils/localPersistence';
import {
  flushAllDebouncedWrites,
  getPendingDebouncedCount,
  subscribeDebouncedQueue,
} from '../utils/debouncedCloudSync';

export type SyncChannelKey =
  | 'settings'
  | 'stations'
  | 'transactions'
  | 'debtors'
  | 'alerts'
  | 'coffeeOrders'
  | 'waitlist'
  | 'customers'
  | 'expenses'
  | 'shiftClosings'
  | 'tournaments'
  | 'creditLedger'
  | 'buffetPrices';

export interface SyncChannelStatus {
  key: SyncChannelKey;
  label: string;
  fromCache: boolean;
  hasPendingWrites: boolean;
  lastUpdatedMs: number | null;
  count: number;
  hasError: boolean;
  transientError?: boolean;
}

export const SYNC_CHANNEL_ORDER: { key: SyncChannelKey; label: string }[] = [
  { key: 'stations', label: '۴ دستگاه و هم‌بازی' },
  { key: 'settings', label: 'تنظیمات و نرخ‌ها' },
  { key: 'transactions', label: 'تراکنش‌ها و درآمد' },
  { key: 'buffetPrices', label: 'قیمت‌های بوفه و کافه' },
  { key: 'coffeeOrders', label: 'سفارش‌های قهوه' },
  { key: 'customers', label: 'مشتریان' },
  { key: 'creditLedger', label: 'دفتر حساب اعتباری' },
  { key: 'debtors', label: 'بدهکاران' },
  { key: 'waitlist', label: 'صف انتظار' },
  { key: 'expenses', label: 'هزینه‌های مغازه' },
  { key: 'shiftClosings', label: 'بستن شیفت‌ها' },
  { key: 'tournaments', label: 'تورنمنت‌ها' },
  { key: 'alerts', label: 'هشدارها و رویدادها' },
];

export type CloudSyncState =
  | 'disconnected'
  | 'offline_cached'
  | 'syncing'
  | 'synced'
  | 'error';

export type NetworkEventKind =
  | 'offline'
  | 'online'
  | 'cloud_synced'
  | 'cloud_error'
  | 'manual_check_ok'
  | 'manual_check_fail';

export interface NetworkEventRecord {
  id: string;
  kind: NetworkEventKind;
  title: string;
  detail: string;
  timestampMs: number;
  durationMs?: number;
  jalaliDate: string;
  jalaliTime: string;
}

export interface BrowserConnectionInfo {
  effectiveType?: string;
  type?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

interface NavigatorConnectionLike {
  effectiveType?: string;
  type?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

const MAX_EVENTS = 40;
const OFFLINE_SINCE_KEY = 'mrfifa_offline_since_v1';

function createInitialChannels(): Record<SyncChannelKey, SyncChannelStatus> {
  const map = {} as Record<SyncChannelKey, SyncChannelStatus>;
  for (const item of SYNC_CHANNEL_ORDER) {
    map[item.key] = {
      key: item.key,
      label: item.label,
      fromCache: false,
      hasPendingWrites: false,
      lastUpdatedMs: null,
      count: 0,
      hasError: false,
      transientError: false,
    };
  }
  return map;
}

function readBrowserConnection(): BrowserConnectionInfo | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    connection?: NavigatorConnectionLike;
    mozConnection?: NavigatorConnectionLike;
    webkitConnection?: NavigatorConnectionLike;
  };
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
  if (!conn) return null;
  return {
    effectiveType: typeof conn.effectiveType === 'string' ? conn.effectiveType : undefined,
    type: typeof conn.type === 'string' ? conn.type : undefined,
    downlink: typeof conn.downlink === 'number' && Number.isFinite(conn.downlink) ? conn.downlink : undefined,
    rtt: typeof conn.rtt === 'number' && Number.isFinite(conn.rtt) ? conn.rtt : undefined,
    saveData: typeof conn.saveData === 'boolean' ? conn.saveData : undefined,
  };
}

function loadStoredEvents(): NetworkEventRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_KEYS.NETWORK_EVENTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is NetworkEventRecord => {
        if (!item || typeof item !== 'object') return false;
        const r = item as Record<string, unknown>;
        return (
          typeof r.id === 'string' &&
          typeof r.kind === 'string' &&
          typeof r.title === 'string' &&
          typeof r.timestampMs === 'number'
        );
      })
      .slice(0, MAX_EVENTS);
  } catch {
    return [];
  }
}

function readOfflineSince(currentlyOnline: boolean): number | null {
  if (typeof window === 'undefined' || currentlyOnline) return null;
  try {
    const raw = localStorage.getItem(OFFLINE_SINCE_KEY);
    const num = raw ? Number(raw) : NaN;
    return Number.isFinite(num) && num > 0 ? num : Date.now();
  } catch {
    return Date.now();
  }
}

export function formatPersianDurationShort(ms: number): string {
  const totalSec = Math.max(1, Math.round(ms / 1000));
  if (totalSec < 60) return `${totalSec} ثانیه`;
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return mins > 0 ? `${hours} ساعت و ${mins} دقیقه` : `${hours} ساعت`;
  }
  return secs > 0 ? `${mins} دقیقه و ${secs} ثانیه` : `${mins} دقیقه`;
}

export interface NetworkDiagnosticsState {
  isOnline: boolean;
  offlineSinceMs: number | null;
  connectionInfo: BrowserConnectionInfo | null;
  cloudState: CloudSyncState;
  lastSyncedAtMs: number | null;
  lastCloudError: string | null;
  channels: SyncChannelStatus[];
  pendingChannelsCount: number;
  cachedChannelsCount: number;
  connectedChannelsCount: number;
  events: NetworkEventRecord[];
  outageStats: {
    todayCount: number;
    totalCount: number;
    totalDurationMs: number;
  };
  lastPingMs: number | null;
  checking: boolean;
  lastCheckMessage: { ok: boolean; text: string } | null;
  runConnectionCheck: () => Promise<void>;
  clearEvents: () => void;
}

export function useNetworkDiagnostics(params: {
  activeWorkspaceId: string | null;
  authReady: boolean;
}): NetworkDiagnosticsState & {
  recordChannelSnapshot: (
    key: SyncChannelKey,
    metadata: SnapshotMetadata,
    count: number,
  ) => void;
  recordChannelError: (key: SyncChannelKey, error: unknown) => void;
} {
  const { activeWorkspaceId, authReady } = params;

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [offlineSinceMs, setOfflineSinceMs] = useState<number | null>(() =>
    readOfflineSince(typeof navigator !== 'undefined' ? navigator.onLine : true),
  );
  const [connectionInfo, setConnectionInfo] = useState<BrowserConnectionInfo | null>(() =>
    readBrowserConnection(),
  );
  const [channelsMap, setChannelsMap] = useState<Record<SyncChannelKey, SyncChannelStatus>>(() =>
    createInitialChannels(),
  );
  const [lastSyncedAtMs, setLastSyncedAtMs] = useState<number | null>(null);
  const [lastCloudError, setLastCloudError] = useState<string | null>(null);
  const [events, setEvents] = useState<NetworkEventRecord[]>(() => loadStoredEvents());
  const [lastPingMs, setLastPingMs] = useState<number | null>(null);
  const [checking, setChecking] = useState<boolean>(false);
  const [lastCheckMessage, setLastCheckMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [debouncedPendingCount, setDebouncedPendingCount] = useState<number>(() =>
    getPendingDebouncedCount(),
  );

  useEffect(() => {
    return subscribeDebouncedQueue(() => {
      setDebouncedPendingCount(getPendingDebouncedCount());
    });
  }, []);

  const isOnlineRef = useRef<boolean>(isOnline);
  const offlineSinceRef = useRef<number | null>(offlineSinceMs);
  const channelsRef = useRef<Record<SyncChannelKey, SyncChannelStatus>>(channelsMap);
  const flushTimerRef = useRef<number | null>(null);
  const prevCloudStateRef = useRef<CloudSyncState>('disconnected');
  const activeWorkspaceRef = useRef<string | null>(activeWorkspaceId);

  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);

  useEffect(() => {
    offlineSinceRef.current = offlineSinceMs;
  }, [offlineSinceMs]);

  useEffect(() => {
    activeWorkspaceRef.current = activeWorkspaceId;
  }, [activeWorkspaceId]);

  const appendEvent = useCallback(
    (kind: NetworkEventKind, title: string, detail: string, durationMs?: number) => {
      const now = Date.now();
      const stamp = getJalaliStamp(new Date(now));
      const entry: NetworkEventRecord = {
        id: `net_${now}_${Math.random().toString(36).slice(2, 6)}`,
        kind,
        title,
        detail,
        timestampMs: now,
        ...(typeof durationMs === 'number' && durationMs > 0 ? { durationMs } : {}),
        jalaliDate: stamp.jalaliDate,
        jalaliTime: stamp.jalaliTime,
      };
      setEvents((prev) => {
        const next = [entry, ...prev].slice(0, MAX_EVENTS);
        safeSetLocalStorage(LOCAL_KEYS.NETWORK_EVENTS, JSON.stringify(next));
        return next;
      });
    },
    [],
  );

  // Track browser online/offline transitions and exact outage durations
  useEffect(() => {
    const handleOffline = () => {
      const now = Date.now();
      setIsOnline(false);
      setOfflineSinceMs(now);
      offlineSinceRef.current = now;
      safeSetLocalStorage(OFFLINE_SINCE_KEY, String(now));
      appendEvent(
        'offline',
        'قطع اتصال اینترنت',
        'تغییرات جدید به‌صورت موقت در حافظه همین دستگاه ذخیره می‌شوند.',
      );
    };

    const handleOnline = () => {
      const now = Date.now();
      const startedAt = offlineSinceRef.current;
      const durationMs = startedAt ? Math.max(0, now - startedAt) : undefined;
      setIsOnline(true);
      setOfflineSinceMs(null);
      offlineSinceRef.current = null;
      try {
        localStorage.removeItem(OFFLINE_SINCE_KEY);
      } catch {
        // Ignore storage errors
      }
      setConnectionInfo(readBrowserConnection());
      setLastCloudError(null);
      appendEvent(
        'online',
        'برقراری مجدد اینترنت',
        durationMs
          ? `پس از ${formatPersianDurationShort(durationMs)} قطعی دوباره متصل شد.${
              activeWorkspaceRef.current ? ' همگام‌سازی خودکار آغاز شد.' : ''
            }`
          : 'اتصال اینترنت دوباره برقرار شد.',
        durationMs,
      );
      if (activeWorkspaceRef.current) {
        void enableNetwork(db)
          .catch(() => {})
          .finally(() => {
            void flushAllDebouncedWrites();
          });
      }
    };

    const handleResumeSync = () => {
      if (document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (activeWorkspaceRef.current) {
        void enableNetwork(db).catch(() => {});
        if (getPendingDebouncedCount() > 0) {
          void flushAllDebouncedWrites();
        }
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleResumeSync);
    document.addEventListener('visibilitychange', handleResumeSync);

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        localStorage.removeItem(OFFLINE_SINCE_KEY);
      } catch {
        // Ignore
      }
    }

    const nav = navigator as Navigator & {
      connection?: NavigatorConnectionLike;
      mozConnection?: NavigatorConnectionLike;
      webkitConnection?: NavigatorConnectionLike;
    };
    const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
    const handleConnChange = () => setConnectionInfo(readBrowserConnection());
    conn?.addEventListener?.('change', handleConnChange);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleResumeSync);
      document.removeEventListener('visibilitychange', handleResumeSync);
      conn?.removeEventListener?.('change', handleConnChange);
    };
  }, [appendEvent]);

  // Reset channel status whenever workspace changes or user signs out
  useEffect(() => {
    if (!authReady || !activeWorkspaceId) {
      const reset = createInitialChannels();
      channelsRef.current = reset;
      setChannelsMap(reset);
      setLastCloudError(null);
      setLastSyncedAtMs(null);
      prevCloudStateRef.current = 'disconnected';
      return;
    }

    // Zero-read SDK callback fired whenever all active snapshots are fully synced with server
    const unsubInSync = onSnapshotsInSync(db, () => {
      if (!isOnlineRef.current) return;
      const list = Object.values(channelsRef.current);
      const anyReceived = list.some((c) => c.lastUpdatedMs !== null);
      const anyFromCache = list.some((c) => c.lastUpdatedMs !== null && c.fromCache);
      const anyPending = list.some((c) => c.hasPendingWrites);
      if (anyReceived && !anyFromCache && !anyPending) {
        const now = Date.now();
        setLastSyncedAtMs(now);
        setLastCloudError(null);
      }
    });

    return () => {
      unsubInSync();
    };
  }, [authReady, activeWorkspaceId]);

  useEffect(() => {
    return () => {
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
      }
    };
  }, []);

  const scheduleFlush = useCallback(() => {
    if (flushTimerRef.current !== null) return;
    flushTimerRef.current = window.setTimeout(() => {
      flushTimerRef.current = null;
      setChannelsMap({ ...channelsRef.current });
    }, 180);
  }, []);

  const recordChannelSnapshot = useCallback(
    (key: SyncChannelKey, metadata: SnapshotMetadata, count: number) => {
      const prev = channelsRef.current[key];
      const now = Date.now();
      const changed =
        !prev ||
        prev.fromCache !== metadata.fromCache ||
        prev.hasPendingWrites !== metadata.hasPendingWrites ||
        prev.count !== count ||
        prev.hasError ||
        prev.transientError ||
        prev.lastUpdatedMs === null;

      channelsRef.current[key] = {
        key,
        label: prev?.label || key,
        fromCache: metadata.fromCache,
        hasPendingWrites: metadata.hasPendingWrites,
        lastUpdatedMs: now,
        count,
        hasError: false,
        transientError: false,
      };

      if (!metadata.fromCache && !metadata.hasPendingWrites) {
        setLastSyncedAtMs(now);
        setLastCloudError((prevErr) => (prevErr ? null : prevErr));
      }

      if (changed) {
        scheduleFlush();
      }
    },
    [scheduleFlush],
  );

  const recordChannelError = useCallback(
    (key: SyncChannelKey, error: unknown) => {
      const prev = channelsRef.current[key];
      const transient = isTransientNetworkError(error);
      const message =
        error instanceof Error ? error.message : String(error || 'خطای نامشخص');

      channelsRef.current[key] = {
        key,
        label: prev?.label || key,
        fromCache: true,
        hasPendingWrites: prev?.hasPendingWrites ?? false,
        lastUpdatedMs: prev?.lastUpdatedMs ?? null,
        count: prev?.count ?? 0,
        hasError: !transient,
        transientError: transient,
      };
      scheduleFlush();

      if (transient) {
        if (!prev?.transientError) {
          appendEvent(
            'offline',
            `قطع موقت ارتباط ابری (${prev?.label || key})`,
            'تغییرات در حافظه محلی ذخیره می‌شوند و پس از وصل شدن اینترنت/VPN خودکار همگام می‌شوند.',
          );
        }
        return;
      }

      setLastCloudError(message);
      appendEvent(
        'cloud_error',
        `خطا در همگام‌سازی ${prev?.label || key}`,
        message.slice(0, 140),
      );
    },
    [scheduleFlush, appendEvent],
  );

  const channels = useMemo(
    () => SYNC_CHANNEL_ORDER.map((item) => channelsMap[item.key]),
    [channelsMap],
  );

  const {
    pendingChannelsCount,
    cachedChannelsCount,
    connectedChannelsCount,
    errorChannelsCount,
    transientErrorChannelsCount,
  } = useMemo(() => {
    let pending = 0;
    let cached = 0;
    let connected = 0;
    let errored = 0;
    let transientErrored = 0;
    for (const ch of channels) {
      if (ch.hasError) errored += 1;
      if (ch.transientError) transientErrored += 1;
      if (ch.hasPendingWrites) pending += 1;
      if (ch.lastUpdatedMs !== null) {
        if (ch.fromCache) cached += 1;
        else if (!ch.hasError && !ch.transientError) connected += 1;
      }
    }
    return {
      pendingChannelsCount: pending,
      cachedChannelsCount: cached,
      connectedChannelsCount: connected,
      errorChannelsCount: errored,
      transientErrorChannelsCount: transientErrored,
    };
  }, [channels]);

  const cloudState: CloudSyncState = useMemo(() => {
    if (!authReady || !activeWorkspaceId) return 'disconnected';
    if (!isOnline) return 'offline_cached';
    if (transientErrorChannelsCount > 0 && connectedChannelsCount === 0) {
      return 'offline_cached';
    }
    if (errorChannelsCount > 0 && lastCloudError) return 'error';
    if (pendingChannelsCount > 0 || debouncedPendingCount > 0) return 'syncing';
    if (transientErrorChannelsCount > 0) return 'syncing';
    if (connectedChannelsCount === 0) return 'syncing';
    if (cachedChannelsCount > 0) return 'syncing';
    return 'synced';
  }, [
    authReady,
    activeWorkspaceId,
    isOnline,
    transientErrorChannelsCount,
    errorChannelsCount,
    lastCloudError,
    pendingChannelsCount,
    debouncedPendingCount,
    connectedChannelsCount,
    cachedChannelsCount,
  ]);

  // Log recovery to 'synced' once after being offline/error (avoid spamming)
  useEffect(() => {
    const prev = prevCloudStateRef.current;
    prevCloudStateRef.current = cloudState;
    if (
      cloudState === 'synced' &&
      (prev === 'offline_cached' || prev === 'error')
    ) {
      appendEvent(
        'cloud_synced',
        'همگام‌سازی ابری کامل شد',
        'تمام ۱۳ بخش اطلاعات با سرور و دستگاه دیگر همگام شدند.',
      );
    }
  }, [cloudState, appendEvent]);

  const outageStats = useMemo(() => {
    const todayJalali = getJalaliStamp(new Date()).jalaliDate;
    let todayCount = 0;
    let totalCount = 0;
    let totalDurationMs = 0;
    for (const ev of events) {
      if (ev.kind === 'offline') {
        totalCount += 1;
        if (ev.jalaliDate === todayJalali) todayCount += 1;
      } else if (ev.kind === 'online' && ev.durationMs) {
        totalDurationMs += ev.durationMs;
      }
    }
    return { todayCount, totalCount, totalDurationMs };
  }, [events]);

  const runConnectionCheck = useCallback(async () => {
    if (checking) return;
    setChecking(true);
    setLastCheckMessage(null);

    try {
      const start = performance.now();
      const controller = new AbortController();
      const abortTimer = window.setTimeout(() => controller.abort(), 5000);
      let reachable = false;
      try {
        const res = await fetch(`/manifest.webmanifest?ping=${Date.now()}`, {
          method: 'HEAD',
          cache: 'no-store',
          signal: controller.signal,
        });
        reachable = res.ok;
      } finally {
        window.clearTimeout(abortTimer);
      }
      const pingMs = Math.max(1, Math.round(performance.now() - start));
      setConnectionInfo(readBrowserConnection());

      if (!reachable) {
        setLastPingMs(null);
        const msg = 'پاسخی از سرور دریافت نشد. وضعیت مودم یا اینترنت را بررسی کنید.';
        setLastCheckMessage({ ok: false, text: msg });
        appendEvent('manual_check_fail', 'تست اتصال ناموفق', msg);
        return;
      }

      setLastPingMs(pingMs);
      if (!isOnlineRef.current) {
        setIsOnline(true);
        setOfflineSinceMs(null);
        offlineSinceRef.current = null;
      }

      if (activeWorkspaceRef.current) {
        await enableNetwork(db).catch(() => {});
        await flushAllDebouncedWrites();
        const syncedInTime = await Promise.race<boolean>([
          waitForPendingWrites(db)
            .then(() => true)
            .catch(() => false),
          new Promise<boolean>((resolve) =>
            window.setTimeout(() => resolve(false), 6000),
          ),
        ]);

        if (syncedInTime) {
          setLastSyncedAtMs(Date.now());
          setLastCloudError(null);
          const msg = `اتصال برقرار است (پینگ ${pingMs} میلی‌ثانیه) و تمام تغییرات با سرور همگام شدند.`;
          setLastCheckMessage({ ok: true, text: msg });
          appendEvent('manual_check_ok', 'تست اتصال موفق', msg);
        } else {
          const msg = `اینترنت وصل است (${pingMs} میلی‌ثانیه)، اما هنوز بخشی از تغییرات در صف ارسال به سرور است.`;
          setLastCheckMessage({ ok: true, text: msg });
          appendEvent('manual_check_ok', 'اینترنت وصل (در انتظار همگام‌سازی)', msg);
        }
      } else {
        const msg = `اینترنت برقرار است (پینگ ${pingMs} میلی‌ثانیه). برای همگام‌سازی گوشی و سیستم با حساب گوگل وارد شوید.`;
        setLastCheckMessage({ ok: true, text: msg });
        appendEvent('manual_check_ok', 'تست اینترنت موفق', msg);
      }
    } catch {
      setLastPingMs(null);
      const msg = 'ارتباط با اینترنت برقرار نشد. تغییرات شما روی دستگاه امن هستند.';
      setLastCheckMessage({ ok: false, text: msg });
      appendEvent('manual_check_fail', 'تست اتصال ناموفق', msg);
    } finally {
      setChecking(false);
    }
  }, [checking, appendEvent]);

  const clearEvents = useCallback(() => {
    setEvents([]);
    setLastCheckMessage(null);
    try {
      localStorage.removeItem(LOCAL_KEYS.NETWORK_EVENTS);
    } catch {
      // Ignore
    }
  }, []);

  return {
    isOnline,
    offlineSinceMs,
    connectionInfo,
    cloudState,
    lastSyncedAtMs,
    lastCloudError,
    channels,
    pendingChannelsCount,
    cachedChannelsCount,
    connectedChannelsCount,
    events,
    outageStats,
    lastPingMs,
    checking,
    lastCheckMessage,
    runConnectionCheck,
    clearEvents,
    recordChannelSnapshot,
    recordChannelError,
  };
}
