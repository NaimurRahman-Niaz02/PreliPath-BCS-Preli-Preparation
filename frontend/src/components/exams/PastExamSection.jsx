import { ArrowRight, Layers } from 'lucide-react'
import { Link } from 'react-router-dom'
import ExamCard from './ExamCard'

export default function PastExamSection({
  exams = [],
  serverOffsetMs = 0,
  isLoading = false,
  searchQuery = '',
}) {
  const seeAllPath = searchQuery.trim()
    ? `/exams/past?q=${encodeURIComponent(searchQuery.trim())}`
    : '/exams/past'

  return (
    <section aria-labelledby="past-exams-heading" className="space-y-3.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2
            id="past-exams-heading"
            className="text-xl font-bold text-brand-forest sm:text-2xl"
          >
            পূর্ববর্তী পরীক্ষা
          </h2>
          <p className="mt-0.5 text-xs text-app-muted sm:text-sm">
            যেকোনো সময় অংশগ্রহণযোগ্য পূর্ণাঙ্গ মডেল টেস্ট।
          </p>
        </div>

        <Link
          to={seeAllPath}
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-forest transition-colors hover:text-brand-maroon sm:text-sm"
        >
          <span>সব পরীক্ষা দেখুন</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 2 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 animate-pulse rounded-xl border border-app-border bg-app-surface p-4"
            />
          ))}
        </div>
      ) : exams.length === 0 ? (
        <div className="rounded-xl border border-app-border bg-app-surface px-5 py-8 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-brand-sage/15 text-brand-forest">
            <Layers className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="mt-2.5 text-base font-bold text-app-text">
            {searchQuery.trim()
              ? `"${searchQuery.trim()}" এর সাথে মিলে এমন কোনো পূর্ণাঙ্গ মডেল টেস্ট পাওয়া যায়নি।`
              : 'এখনো কোনো পূর্ণাঙ্গ মডেল টেস্ট প্রকাশ করা হয়নি।'}
          </h3>
          {!searchQuery.trim() ? (
            <p className="mt-1 text-xs text-app-muted sm:text-sm">
              নতুন মডেল টেস্ট প্রকাশিত হলে এখানে দেখা যাবে।
            </p>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {exams.map((exam) => (
            <ExamCard
              key={exam.id}
              exam={exam}
              serverOffsetMs={serverOffsetMs}
              returnTo="/exams"
            />
          ))}
        </div>
      )}
    </section>
  )
}
