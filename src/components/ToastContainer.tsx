import React from 'react';
import { WifiOff, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  const isOnline = useOnlineStatus();

  return (
    <>
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] shadow-lg"
        >
          <WifiOff className="h-3.5 w-3.5 text-[var(--warning)]" />
          <span>Offline — Cached workspace data is available</span>
        </div>
      )}

      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-5 z-50 flex max-w-sm flex-col gap-2 sm:right-6"
      >
        {toasts.map((toast) => {
          const styles =
            toast.variant === 'error'
              ? 'border-[#7f3d3b] bg-[#dc2626] text-white'
              : toast.variant === 'success'
                ? 'border-emerald-700 bg-emerald-700 text-white'
                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--foreground)]';

          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs font-semibold shadow-lg ${styles}`}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="opacity-75 transition hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
};
