import { AlertTriangle, Loader2 } from 'lucide-react'
import { toBanglaDigits } from '../../utils/examFormat'

export default function SubmitConfirmation({
  isOpen = false,
  totalQuestions = 0,
  answeredCount = 0,
  unansweredCount = 0,
  markedCount = 0,
  isSubmitting = false,
  submitError = '',
  onCancel,
  onConfirm,
}) {
  if (!isOpen) {
    return null
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="submit-confirm-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-app-border bg-app-surface p-5 shadow-lg sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-cream text-brand-maroon">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="submit-confirm-title"
              className="text-lg font-bold text-app-text"
            >
              পরীক্ষা জমা দেবেন?
            </h2>
            <p className="mt-1 text-sm text-app-muted">
              আপনি কি নিশ্চিত যে পরীক্ষা জমা দিতে চান? জমা দেওয়ার পর আর উত্তর পরিবর্তন করা যাবে না।
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl border border-app-border bg-app-bg p-3.5 text-sm">
          <div>
            <p className="text-xs text-app-muted">মোট প্রশ্ন</p>
            <p className="font-bold text-app-text">{toBanglaDigits(totalQuestions)}টি</p>
          </div>
          <div>
            <p className="text-xs text-app-muted">উত্তরিত</p>
            <p className="font-bold text-brand-forest">{toBanglaDigits(answeredCount)}টি</p>
          </div>
          <div>
            <p className="text-xs text-app-muted">উত্তরহীন</p>
            <p className="font-bold text-app-error">{toBanglaDigits(unansweredCount)}টি</p>
          </div>
          <div>
            <p className="text-xs text-app-muted">পরে দেখব</p>
            <p className="font-bold text-brand-maroon">{toBanglaDigits(markedCount)}টি</p>
          </div>
        </div>

        {submitError ? (
          <p role="alert" className="mt-3 text-xs font-medium text-app-error sm:text-sm">
            {submitError}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-app-border bg-app-bg px-4 py-2 text-sm font-semibold text-app-text hover:bg-app-bg/80 disabled:opacity-60"
          >
            ফিরে যান
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirm}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-brand-maroon px-5 py-2 text-sm font-semibold text-white hover:bg-brand-maroon/90 disabled:opacity-60"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            <span>{isSubmitting ? 'জমা হচ্ছে...' : 'পরীক্ষা জমা দিন'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
