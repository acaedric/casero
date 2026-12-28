import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { UndoToastState } from '../types/domain';

interface UndoToastProps {
  toast: UndoToastState | null;
  onUndo: (transactionId: string) => void;
  onDismiss: () => void;
}

export const UndoToast: React.FC<UndoToastProps> = ({ toast, onUndo, onDismiss }) => {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed z-50 left-4 right-4 bottom-20 md:left-auto md:right-28 md:bottom-8 md:w-96 rounded-2xl bg-[#111827] text-white shadow-xl overflow-hidden"
    >
      <div className="px-4 py-3.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-snug">{toast.message}</p>
          {toast.detail && (
            <p className="text-xs text-white/75 truncate mt-0.5">{toast.detail}</p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onUndo(toast.transactionId)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white text-[#111827] px-3 py-1.5 text-xs font-semibold hover:bg-white/90 min-h-[36px] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Deshacer</span>
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Cerrar aviso"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-white/70 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 8-second countdown progress bar */}
      <div className="h-1 bg-white/15 w-full">
        <div key={toast.createdAt} className="h-full bg-[#34D399] animate-undo-bar" />
      </div>
    </div>
  );
};
