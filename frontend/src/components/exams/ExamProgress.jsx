import { LayoutGrid } from 'lucide-react'
import { toBanglaDigits } from '../../utils/examFormat'

export default function ExamProgress({
  answeredCount = 0,
  unansweredCount = 0,
  markedCount = 0,
  paletteOpen = false,
  onTogglePalette,
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-app-border bg-app-surface px-3.5 py-2.5 text-xs sm:text-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-semibold text-brand-forest">
          উত্তর: {toBanglaDigits(answeredCount)}
        </span>
        <span className="font-medium text-app-muted">
          বাকি: {toBanglaDigits(unansweredCount)}
        </span>
        <span className="font-semibold text-brand-maroon">
          পরে দেখব: {toBanglaDigits(markedCount)}
        </span>
      </div>

      <button
        type="button"
        onClick={onTogglePalette}
        aria-expanded={paletteOpen}
        className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-2.5 py-1.5 text-xs font-semibold text-app-text transition hover:border-brand-forest hover:text-brand-forest lg:hidden"
      >
        <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{paletteOpen ? 'প্রশ্ন তালিকা লুকান' : 'প্রশ্ন তালিকা'}</span>
      </button>
    </div>
  )
}
