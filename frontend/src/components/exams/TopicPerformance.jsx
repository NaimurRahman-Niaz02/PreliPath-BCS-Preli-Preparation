import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { formatScoreBangla, toBanglaDigits } from '../../utils/examFormat'

export default function TopicPerformance({ items = [], defaultExpanded = false }) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded)

  if (!items || items.length === 0) return null

  return (
    <section
      aria-label="টপিকভিত্তিক ফলাফল"
      className="rounded-2xl border border-app-border bg-app-surface p-5 sm:p-6"
    >
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
      >
        <h2 className="text-base font-bold text-app-text sm:text-lg">
          টপিকভিত্তিক ফলাফল
        </h2>
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-app-border bg-app-bg text-app-muted">
          {isExpanded ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
      </button>

      {isExpanded ? (
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {items.map((row) => (
            <div
              key={`${row.subject_name}-${row.name}`}
              className="rounded-xl border border-app-border bg-app-bg/65 p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-app-text">{row.name}</p>
                  <p className="text-xs text-app-muted">{row.subject_name}</p>
                </div>
                <span className="rounded-md bg-brand-cream px-2 py-0.5 text-xs font-bold text-brand-maroon">
                  {formatScoreBangla(row.marks_obtained)} নম্বর
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-app-muted">
                <span>মোট: {toBanglaDigits(row.total_questions)}</span>
                <span className="text-brand-forest">
                  সঠিক: {toBanglaDigits(row.correct_count)}
                </span>
                <span className="text-app-error">
                  ভুল: {toBanglaDigits(row.incorrect_count)}
                </span>
                <span>বাকি: {toBanglaDigits(row.unanswered_count)}</span>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  )
}
