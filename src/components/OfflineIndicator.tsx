import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-5 left-4 z-40 flex items-center gap-2 rounded-2xl border border-amber-400/50 bg-amber-600/88 backdrop-blur-xl text-white px-4 py-2.5 text-xs font-medium shadow-lg animate-glass-pop"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>حالت آفلاین — تغییرات پس از اتصال همگام‌سازی می‌شوند</span>
    </div>
  );
};
