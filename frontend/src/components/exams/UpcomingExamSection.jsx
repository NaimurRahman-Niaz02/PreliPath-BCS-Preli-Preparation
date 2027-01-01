import { ArrowRight, CalendarX2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import ExamCard from './ExamCard'

export default function UpcomingExamSection({
  occurrences = [],
  serverOffsetMs = 0,
  isLoading = false,
  searchQuery = '',
}) {
  const seeAllPath = searchQuery.trim()
    ? `/exams/upcoming?q=${encodeURIComponent(searchQuery.trim())}`
    : '/exams/upcoming'

  return (
    <section aria-labelledby="upcoming-exams-heading" className="space-y-3.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2
            id="upcoming-exams-heading"
            className="text-xl font-bold text-brand-maroon sm:text-2xl"
          >
            আসন্ন পরীক্ষা
          </h2>
          <p className="mt-0.5 text-xs text-app-muted sm:text-sm">
            নির্ধারিত সময়সূচি অনুযায়ী অনুষ্ঠিতব্য দৈনিক পরীক্ষা।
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
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-48 animate-pulse rounded-xl border border-app-border bg-app-surface p-4"
            />
          ))}
        </div>
      ) : occurrences.length === 0 ? (
        <div className="rounded-xl border border-app-border bg-app-surface px-5 py-8 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-brand-cream/70 text-brand-maroon">
            <CalendarX2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-2.5 text-sm font-semibold text-app-text">
            {searchQuery.trim()
              ? `"${searchQuery.trim()}" এর জন্য কোনো আসন্ন দৈনিক পরীক্ষা পাওয়া যায়নি।`
              : 'এই মুহূর্তে কোনো আসন্ন দৈনিক পরীক্ষা নির্ধারিত নেই।'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {occurrences.map((item) => (
            <ExamCard
              key={`${item.slug}-${item.occurrence_date}`}
              exam={item}
              serverOffsetMs={serverOffsetMs}
              returnTo="/exams"
            />
          ))}
        </div>
      )}
    </section>
  )
}
