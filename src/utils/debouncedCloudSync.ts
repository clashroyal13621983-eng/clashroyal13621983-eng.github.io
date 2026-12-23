/**
 * Debounced Firestore write queue.
 *
 * Keeps rapid successive edits (sliders, colors, extra rounds, time extensions,
 * buffet price changes, settings/bank-card updates) from hitting Firestore write
 * rate limits while ensuring every queued mutation flushes promptly when the
 * user pauses (~400ms), switches tabs, backgrounds the mobile app, or closes it.
 */

export const DEFAULT_CLOUD_DEBOUNCE_MS = 400;

interface QueuedEntry {
  timerId: number;
  run: () => Promise<void>;
  scheduledAt: number;
}

const pendingMap = new Map<string, QueuedEntry>();
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore subscriber errors
    }
  });
}

function executeSafe(run: () => Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(run)
    .catch((err) => {
      // Errors are already logged/formatted via handleFirestoreError inside `run`;
      // catch here so a background debounced flush never causes an unhandled rejection.
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[cloud-sync] debounced write failed:', err);
      }
    });
}

export function scheduleDebouncedWrite(
  key: string,
  run: () => Promise<void>,
  delayMs = DEFAULT_CLOUD_DEBOUNCE_MS,
): void {
  const existing = pendingMap.get(key);
  if (existing) {
    window.clearTimeout(existing.timerId);
  }
  const safeDelay = Math.max(0, Math.min(5000, Math.round(delayMs)));
  const timerId = window.setTimeout(() => {
    const current = pendingMap.get(key);
    if (!current || current.timerId !== timerId) return;
    pendingMap.delete(key);
    notifyListeners();
    void executeSafe(current.run);
  }, safeDelay);

  pendingMap.set(key, {
    timerId,
    run,
    scheduledAt: Date.now(),
  });
  notifyListeners();
}

export function cancelDebouncedWrite(key: string): void {
  const existing = pendingMap.get(key);
  if (!existing) return;
  window.clearTimeout(existing.timerId);
  pendingMap.delete(key);
  notifyListeners();
}

export function cancelDebouncedWritesByPrefix(prefix: string): void {
  let removed = false;
  for (const [key, entry] of pendingMap.entries()) {
    if (key.startsWith(prefix)) {
      window.clearTimeout(entry.timerId);
      pendingMap.delete(key);
      removed = true;
    }
  }
  if (removed) notifyListeners();
}

export function hasPendingDebouncedWrite(key: string): boolean {
  return pendingMap.has(key);
}

export function hasAnyPendingDebouncedWrite(): boolean {
  return pendingMap.size > 0;
}

export function getPendingDebouncedCount(): number {
  return pendingMap.size;
}

export function flushDebouncedWrite(key: string): Promise<void> {
  const existing = pendingMap.get(key);
  if (!existing) return Promise.resolve();
  window.clearTimeout(existing.timerId);
  pendingMap.delete(key);
  notifyListeners();
  return executeSafe(existing.run);
}

export function flushAllDebouncedWrites(): Promise<void> {
  if (pendingMap.size === 0) return Promise.resolve();
  const entries = Array.from(pendingMap.values());
  pendingMap.clear();
  for (const entry of entries) {
    window.clearTimeout(entry.timerId);
  }
  notifyListeners();
  return Promise.all(entries.map((entry) => executeSafe(entry.run))).then(() => undefined);
}

export function clearAllDebouncedWrites(): void {
  if (pendingMap.size === 0) return;
  for (const entry of pendingMap.values()) {
    window.clearTimeout(entry.timerId);
  }
  pendingMap.clear();
  notifyListeners();
}

export function subscribeDebouncedQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
