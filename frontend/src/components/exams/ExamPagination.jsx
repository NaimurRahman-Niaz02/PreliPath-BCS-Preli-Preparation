import { ChevronLeft, ChevronRight } from 'lucide-react'
import { toBanglaDigits } from '../../utils/examFormat'

export default function ExamPagination({ pagination, onPageChange }) {
  if (!pagination || pagination.total_pages <= 1) {
    return null
  }

  const { page, total_pages: totalPages, has_prev: hasPrev, has_next: hasNext } = pagination
  const pageNumbers = []
  const start = Math.max(1, page - 2)
  const end = Math.min(totalPages, page + 2)
  for (let current = start; current <= end; current += 1) {
    pageNumbers.push(current)
  }

  return (
    <nav
      aria-label="পরীক্ষার তালিকা নেভিগেশন"
      className="flex flex-nowrap items-center justify-between gap-2 rounded-xl border border-app-border bg-app-surface px-3 py-2.5 sm:px-4"
    >
      <button
        type="button"
        disabled={!hasPrev}
        onClick={() => onPageChange(page - 1)}
        aria-label="আগের পেজ"
        className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-app-border bg-app-bg text-app-text transition-colors hover:border-brand-forest hover:text-brand-forest disabled:cursor-not-allowed disabled:opacity-45"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </button>

      <div className="flex items-center gap-1.5">
        {pageNumbers.map((num) => {
          const isCurrent = num === page
          return (
            <button
              key={num}
              type="button"
              onClick={() => onPageChange(num)}
              aria-current={isCurrent ? 'page' : undefined}
              className={`flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-lg px-2 text-xs font-bold transition-colors sm:h-9 sm:min-w-9 sm:text-sm ${
                isCurrent
                  ? 'bg-brand-forest text-white'
                  : 'border border-app-border bg-app-bg text-app-text hover:border-brand-sage'
              }`}
            >
              {toBanglaDigits(num)}
            </button>
          )
        })}
        <span className="ml-1 whitespace-nowrap text-xs font-medium text-app-muted sm:hidden">
          / {toBanglaDigits(totalPages)}
        </span>
      </div>

      <button
        type="button"
        disabled={!hasNext}
        onClick={() => onPageChange(page + 1)}
        aria-label="পরের পেজ"
        className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-app-border bg-app-bg text-app-text transition-colors hover:border-brand-forest hover:text-brand-forest disabled:cursor-not-allowed disabled:opacity-45"
      >
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </nav>
  )
}
