import { ArrowRight, Bookmark, X } from 'lucide-react'
import { toBanglaDigits } from '../../utils/practiceFormat'

export default function ResumeReadingBanner({
  savedPosition,
  onResume,
  onDismiss,
}) {
  if (!savedPosition) {
    return null
  }

  return (
    <div
      role="region"
      aria-label="পূর্বের পঠিত অবস্থান"
      className="flex flex-col gap-2.5 rounded-xl border border-brand-sage/45 bg-brand-cream/45 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2.5">
        <Bookmark
          className="mt-0.5 h-4.5 w-4.5 shrink-0 text-brand-maroon"
          aria-hidden="true"
        />
        <div className="text-sm text-app-text">
          <span className="font-semibold text-brand-maroon">আগে পড়া অবস্থান: </span>
          <span>
            প্রশ্ন #{toBanglaDigits(savedPosition.lastQuestionNumber)} (পেজ{' '}
            {toBanglaDigits(savedPosition.page)})
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 self-end sm:self-auto">
        <button
          type="button"
          onClick={onResume}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-forest px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-forest/90"
        >
          <span>এখান থেকে পড়ুন</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="বার্তা বন্ধ করুন"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-app-muted transition-colors hover:bg-white/70 hover:text-app-text"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
