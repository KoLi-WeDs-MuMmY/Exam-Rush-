import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);

    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 left-1/2 z-40 -translate-x-1/2 md:bottom-4"
    >
      <div className="glass-surface flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#181715] dark:text-[#F5F1EA] whitespace-nowrap">
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Offline Mode · Curated banks &amp; progress work locally</span>
      </div>
    </div>
  );
};
