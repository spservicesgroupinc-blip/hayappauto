import React, { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';

export const ConfirmModal: React.FC = () => {
  const { confirmDialog, closeConfirm } = useApp();
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirmDialog.open) {
      cancelBtnRef.current?.focus();
    }
  }, [confirmDialog.open]);

  if (!confirmDialog.open) return null;

  const handleConfirm = () => {
    const fn = confirmDialog.onConfirm;
    closeConfirm();
    fn?.();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      aria-describedby="confirm-modal-desc"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeConfirm();
      }}
    >
      <div className="w-full max-w-sm rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-5 shadow-2xl">
        <h3 id="confirm-modal-title" className="text-base font-semibold text-[var(--foreground)]">
          {confirmDialog.title}
        </h3>
        <p id="confirm-modal-desc" className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
          {confirmDialog.description}
        </p>
        <div className="mt-5 flex justify-end gap-2.5">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={closeConfirm}
            className="min-h-[40px] rounded-lg border border-[var(--line)] bg-transparent px-4 py-2 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold text-white transition ${
              confirmDialog.destructive === false
                ? 'bg-[var(--foreground)] text-[var(--canvas)] hover:opacity-90'
                : 'bg-[#dc2626] hover:bg-[#b91c1c]'
            }`}
          >
            {confirmDialog.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
