import { useState } from 'react'
import { ChevronDown, ChevronUp, History, Loader2, RefreshCw } from 'lucide-react'
import {
  formatDhakaDateTime,
  getBengaliOptionLabel,
  toBanglaDigits,
} from '../../utils/examFormat'

function reviewStatusMeta(status) {
  if (status === 'correct') {
    return {
      label: 'সঠিক',
      cls: 'bg-emerald-50 text-brand-forest border-brand-sage/40',
    }
  }
  if (status === 'incorrect') {
    return {
      label: 'ভুল',
      cls: 'bg-red-50 text-app-error border-app-error/30',
    }
  }
  return {
    label: 'বাদ দেওয়া',
    cls: 'bg-app-bg text-app-muted border-app-border',
  }
}

export default function MistakeVaultReviewHistory({
  reviews = [],
  totalCount = null,
  hasMore = false,
  isLoadingMore = false,
  loadError = '',
  onLoadMore = null,
  defaultExpanded = false,
}) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const displayCount =
    totalCount !== null && totalCount !== undefined ? totalCount : reviews.length

  return (
    <section
      aria-label="পূর্বের অনুশীলনের ইতিহাস"
      className="rounded-2xl border border-app-border bg-app-surface p-4 sm:p-5"
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2">
          <History className="h-4.5 w-4.5 text-brand-maroon" aria-hidden="true" />
          <h2 className="text-sm font-bold text-app-text sm:text-base">
            পুনরায় অনুশীলনের ইতিহাস ({toBanglaDigits(displayCount)}টি)
          </h2>
        </div>
        {expanded ? (
          <ChevronUp className="h-4.5 w-4.5 text-app-muted" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4.5 w-4.5 text-app-muted" aria-hidden="true" />
        )}
      </button>

      {expanded ? (
        reviews.length === 0 ? (
          <p className="mt-3 border-t border-app-border/75 pt-3 text-xs text-app-muted sm:text-sm">
            এই প্রশ্নে এখনো কোনো পুনরায় অনুশীলন করা হয়নি।
          </p>
        ) : (
          <div className="mt-3 border-t border-app-border/75 pt-3">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-app-border text-app-muted">
                    <th className="py-2 pr-3 font-semibold">তারিখ ও সময়</th>
                    <th className="px-3 py-2 font-semibold">নির্বাচিত উত্তর</th>
                    <th className="py-2 pl-3 text-right font-semibold">ফলাফল</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-app-border/65">
                  {reviews.map((review) => {
                    const meta = reviewStatusMeta(review.result_status)
                    return (
                      <tr key={review.id}>
                        <td className="py-2.5 pr-3 text-app-text">
                          {formatDhakaDateTime(review.reviewed_at)}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-app-text">
                          {review.selected_answer
                            ? `${getBengaliOptionLabel(review.selected_answer)} (${review.selected_answer})`
                            : '—'}
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${meta.cls}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {loadError ? (
              <div
                role="alert"
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-app-error/30 bg-red-50 px-3 py-2 text-xs text-app-error"
              >
                <span>{loadError}</span>
                {onLoadMore ? (
                  <button
                    type="button"
                    onClick={onLoadMore}
                    className="inline-flex items-center gap-1 rounded-lg border border-app-error/30 bg-white px-2.5 py-1 font-semibold text-app-error"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>আবার চেষ্টা</span>
                  </button>
                ) : null}
              </div>
            ) : null}

            {hasMore && onLoadMore ? (
              <div className="mt-3 flex justify-center">
                <button
                  type="button"
                  disabled={isLoadingMore}
                  onClick={onLoadMore}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-app-border bg-app-bg px-4 py-2 text-xs font-semibold text-brand-forest hover:border-brand-sage disabled:opacity-60 sm:text-sm"
                >
                  {isLoadingMore ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : null}
                  <span>{isLoadingMore ? 'লোড হচ্ছে...' : 'আরও ইতিহাস দেখুন'}</span>
                </button>
              </div>
            ) : null}
          </div>
        )
      ) : null}
    </section>
  )
}
