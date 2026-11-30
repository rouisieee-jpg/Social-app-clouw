import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

export const ConfirmModal: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  message,
  confirmLabel = 'Eliminar',
  cancelLabel = 'Cancelar',
  danger = true,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={onCancel}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${
                danger
                  ? 'bg-[#FFF1F4] dark:bg-[#2C161E] text-[#C84361]'
                  : 'bg-[#EFEBF9] dark:bg-[#1F1D2C] text-[#8B7EC8]'
              }`}
            >
              <AlertTriangle size={18} />
            </div>
            <h4 id="confirm-modal-title" className="text-sm font-bold">
              {title}
            </h4>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-xl text-[#68617F] hover:bg-[#F7F5FC] dark:hover:bg-[#1E1C2B]"
            aria-label="Cerrar confirmación"
          >
            <X size={16} />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[#68617F] dark:text-[#A29BB8]">{message}</p>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="px-4 py-2.5 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-semibold min-h-[40px]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`px-4 py-2.5 rounded-xl text-white text-xs font-semibold min-h-[40px] disabled:opacity-60 ${
              danger ? 'bg-[#C84361] hover:bg-[#B33552]' : 'bg-[#8B7EC8] hover:bg-[#7A6CB8]'
            }`}
          >
            {loading ? 'Procesando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
