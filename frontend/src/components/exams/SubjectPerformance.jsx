import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { formatScoreBangla, toBanglaDigits } from '../../utils/examFormat'

export default function SubjectPerformance({ items = [], defaultExpanded = false }) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded)

  if (!items || items.length === 0) return null

  return (
    <section
      aria-label="বিষয়ভিত্তিক ফলাফল"
      className="rounded-2xl border border-app-border bg-app-surface p-5 sm:p-6"
    >
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
      >
        <h2 className="text-base font-bold text-app-text sm:text-lg">
          বিষয়ভিত্তিক ফলাফল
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
        <>
          <div className="mt-4 space-y-2.5 sm:hidden">
            {items.map((row) => (
              <div
                key={row.name}
                className="rounded-xl border border-app-border bg-app-bg/65 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2 font-bold text-app-text">
                  <span>{row.name}</span>
                  <span className="text-brand-forest">
                    নম্বর: {formatScoreBangla(row.marks_obtained)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-3 text-app-muted">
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

          <div className="mt-4 hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-app-border text-xs text-app-muted">
                  <th className="py-2 pr-3 font-semibold">বিষয়</th>
                  <th className="px-3 py-2 font-semibold">মোট প্রশ্ন</th>
                  <th className="px-3 py-2 font-semibold text-brand-forest">সঠিক</th>
                  <th className="px-3 py-2 font-semibold text-app-error">ভুল</th>
                  <th className="px-3 py-2 font-semibold">উত্তরহীন</th>
                  <th className="py-2 pl-3 text-right font-semibold">প্রাপ্ত নম্বর</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-app-border/65">
                {items.map((row) => (
                  <tr key={row.name}>
                    <td className="py-2.5 pr-3 font-semibold text-app-text">{row.name}</td>
                    <td className="px-3 py-2.5 text-app-muted">
                      {toBanglaDigits(row.total_questions)}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-brand-forest">
                      {toBanglaDigits(row.correct_count)}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-app-error">
                      {toBanglaDigits(row.incorrect_count)}
                    </td>
                    <td className="px-3 py-2.5 text-app-muted">
                      {toBanglaDigits(row.unanswered_count)}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-bold text-brand-maroon">
                      {formatScoreBangla(row.marks_obtained)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  )
}
