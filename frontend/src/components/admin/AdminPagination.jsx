import { ChevronLeft, ChevronRight } from 'lucide-react'
import { toBanglaDigits } from '../../utils/practiceFormat'

export default function AdminPagination({ pagination, onPageChange }) {
  if (!pagination || pagination.total_pages <= 1) {
    return null
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-app-border bg-app-surface px-4 py-3 text-xs font-medium text-app-muted shadow-xs">
      <span>
        পৃষ্ঠা {toBanglaDigits(pagination.page)} / {toBanglaDigits(pagination.total_pages)} (মোট{' '}
        {toBanglaDigits(pagination.total_items)}টি)
      </span>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!pagination.has_prev}
          onClick={() => onPageChange?.(pagination.page - 1)}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-app-border bg-app-bg px-3 py-1.5 font-semibold text-app-text transition hover:border-brand-sage disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>পূর্ববর্তী</span>
        </button>

        <button
          type="button"
          disabled={!pagination.has_next}
          onClick={() => onPageChange?.(pagination.page + 1)}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-app-border bg-app-bg px-3 py-1.5 font-semibold text-app-text transition hover:border-brand-sage disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>পরবর্তী</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
