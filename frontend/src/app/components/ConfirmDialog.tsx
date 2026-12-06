import { AlertTriangle, Loader2, X } from "lucide-react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  itemName?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  itemName,
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy",
  loading = false,
  danger = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  const accent = danger
    ? {
        iconBg: "bg-[#fef2f2]",
        iconText: "text-[#ef4444]",
        confirm: "bg-[#ef4444] hover:bg-[#dc2626] shadow-[0_10px_22px_rgba(239,68,68,0.25)]",
      }
    : {
        iconBg: "bg-[#eff6ff]",
        iconText: "text-[#0ea5e9]",
        confirm: "bg-[#0ea5e9] hover:bg-[#0284c7] shadow-[0_10px_22px_rgba(14,165,233,0.25)]",
      };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center px-4 py-6"
      style={{ background: "rgba(15, 23, 42, 0.58)", backdropFilter: "blur(8px)" }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !loading) onCancel();
      }}
    >
      <div
        className="w-full max-w-[420px] overflow-hidden rounded-2xl border border-white/70 bg-white shadow-[0_24px_70px_rgba(15,23,42,0.24)]"
        style={{ animation: "confirmPop .2s ease-out" }}
      >
        <style>{`
          @keyframes confirmPop {
            from { opacity: 0; transform: translateY(10px) scale(.98); }
            to { opacity: 1; transform: translateY(0) scale(1); }
          }
        `}</style>

        <div className="p-6 pb-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${accent.iconBg}`}>
                <AlertTriangle className={`h-5 w-5 ${accent.iconText}`} />
              </div>
              <h2 className="text-lg font-bold leading-6 text-[#0f172a]">{title}</h2>
            </div>
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#94a3b8] transition-colors hover:bg-[#f1f5f9] hover:text-[#475569] disabled:cursor-not-allowed disabled:opacity-50"
              title="Đóng"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-4 text-sm leading-6 text-[#64748b]">{description}</p>

          {itemName && (
            <div className="mt-4 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#94a3b8]">Sản phẩm</p>
              <p className="mt-1 truncate text-sm font-semibold text-[#0f172a]" title={itemName}>
                {itemName}
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-center gap-3 border-t border-[#f1f5f9] bg-[#fafafa] px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="min-w-[104px] rounded-xl border border-[#e2e8f0] bg-white px-4 py-2.5 text-sm font-semibold text-[#475569] transition-colors hover:bg-[#f8fafc] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`inline-flex min-w-[132px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-all disabled:cursor-not-allowed disabled:opacity-70 ${accent.confirm}`}
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
