import { Check, Loader2, Send } from 'lucide-react'
import { toBanglaDigits } from '../../utils/examFormat'
import StickyExamTimer from './StickyExamTimer'

export default function ExamHeader({
  attempt,
  serverOffsetMs = 0,
  answeredCount = 0,
  totalCount = 0,
  pendingSavesCount = 0,
  syncError = '',
  isSubmitting = false,
  onExpire,
  onOpenSubmitModal,
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-app-border bg-app-surface/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2.5 px-3 py-2.5 sm:px-6 sm:py-3">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-bold text-app-text sm:text-base">
            {attempt?.exam_title_bn || attempt?.exam_title || 'চলমান পরীক্ষা'}
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-app-muted">
            <span>
              উত্তর {toBanglaDigits(answeredCount)} / {toBanglaDigits(totalCount)}
            </span>
            <span aria-hidden="true">•</span>
            {syncError ? (
              <span className="font-medium text-app-error">সেভ ত্রুটি</span>
            ) : pendingSavesCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-brand-forest">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                <span>সেভ হচ্ছে...</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-brand-sage">
                <Check className="h-3 w-3" aria-hidden="true" />
                <span>সেভ হয়েছে</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <StickyExamTimer
            expiresAtUtc={attempt?.expires_at}
            serverOffsetMs={serverOffsetMs}
            onExpire={onExpire}
          />

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onOpenSubmitModal}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-forest px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-forest/90 disabled:opacity-60 sm:px-4 sm:text-sm"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>জমা দিন</span>
          </button>
        </div>
      </div>
    </header>
  )
}
