import { AlertTriangle, Loader2 } from 'lucide-react'

export default function AdminConfirmDialog({
  isOpen = false,
  title,
  message,
  confirmLabel = 'নিশ্চিত করুন',
  cancelLabel = 'বাতিল',
  variant = 'danger',
  isSubmitting = false,
  onConfirm,
  onCancel,
}) {
  if (!isOpen) return null

  const confirmClass =
    variant === 'danger'
      ? 'bg-app-error text-white hover:bg-app-error/90'
      : 'bg-brand-forest text-white hover:bg-brand-forest/90'

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="admin-confirm-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-app-border bg-app-surface p-5 shadow-xl sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="admin-confirm-title" className="text-base font-bold text-app-text">
              {title}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-app-muted sm:text-sm">
              {message}
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="min-h-[38px] rounded-xl border border-app-border bg-app-bg px-4 py-1.5 text-xs font-semibold text-app-text hover:bg-app-border/40 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirm}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${confirmClass}`}
          >
            {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
