import { ArrowRight, CalendarCheck2, CheckCircle2, Crown, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toBanglaDigits } from '../../utils/practiceFormat'
import {
  deriveDashboardStudyPlanSummary,
  formatMinutesBn,
} from '../../utils/studyPlanFormat'

export default function StudyPlanDashboardCard({
  planResponse = null,
  isLoading = false,
  errorState = null,
}) {
  if (isLoading) {
    return (
      <section
        aria-label="তোমার এআই স্টাডি প্ল্যান"
        className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
      >
        <div className="h-28 animate-pulse rounded-xl bg-app-bg" />
      </section>
    )
  }

  if (errorState?.status === 'entitlement_denied') {
    return (
      <section
        aria-label="তোমার এআই স্টাডি প্ল্যান"
        className="rounded-2xl border border-brand-maroon/25 bg-brand-cream/40 p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-maroon px-2.5 py-0.5 text-[11px] font-bold text-white">
              <Crown className="h-3 w-3" aria-hidden="true" />
              <span>প্রো সুবিধা</span>
            </span>
            <h2 className="mt-2 text-lg font-bold text-app-text">
              তোমার এআই স্টাডি প্ল্যান
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-app-text-secondary sm:text-sm">
              দুর্বলতা বিশ্লেষণ ও ভুলের খাতার ভিত্তিতে ৭, ১৪ বা ৩০ দিনের ব্যক্তিগতকৃত রুটিন পেতে প্রো প্ল্যান দেখুন।
            </p>
          </div>
          <Link
            to="/plans"
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand-maroon px-4 py-2 text-xs font-semibold text-white hover:bg-brand-maroon/90 sm:text-sm"
          >
            <span>সাবস্ক্রিপশন দেখুন</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
    )
  }

  const summary = deriveDashboardStudyPlanSummary(planResponse)
  const pct = Math.min(100, Math.max(0, summary.completionPercentage))
  const pctLabel = toBanglaDigits(Number(pct.toFixed(1).replace(/\.0$/, '')))

  return (
    <section
      aria-label="তোমার এআই স্টাডি প্ল্যান"
      className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-forest/10 text-brand-forest">
              <CalendarCheck2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="text-lg font-bold text-app-text">
              তোমার এআই স্টাডি প্ল্যান
            </h2>
          </div>

          {errorState ? (
            <p className="text-xs text-app-muted sm:text-sm">
              স্টাডি প্ল্যান দেখতে ও নতুন রুটিন তৈরি করতে প্ল্যান পেজে যান।
            </p>
          ) : summary.hasPlan ? (
            <div className="space-y-1.5 text-xs sm:text-sm">
              <p className="font-semibold text-app-text">
                {summary.title} • অগ্রগতি {pctLabel}% ({toBanglaDigits(summary.completedTasks)}/
                {toBanglaDigits(summary.totalTasks)} কাজ)
              </p>
              {summary.nextTask ? (
                <p className="flex flex-wrap items-center gap-x-2 text-app-text-secondary">
                  <span className="font-medium text-brand-forest">
                    পরবর্তী কাজ: {summary.nextTask.title}
                  </span>
                  <span>({formatMinutesBn(summary.nextTask.estimated_minutes)})</span>
                </p>
              ) : (
                <p className="inline-flex items-center gap-1 font-medium text-brand-forest">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>প্ল্যানের সব কাজ সম্পন্ন হয়েছে!</span>
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-app-text-secondary sm:text-sm">
              তোমার দৈনিক পড়ার সময় ও বিষয় পছন্দ অনুযায়ী ৭, ১৪ বা ৩০ দিনের এআই স্টাডি প্ল্যান তৈরি করো।
            </p>
          )}
        </div>

        <Link
          to="/dashboard/ai-study-plan"
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-forest/90 sm:text-sm"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{summary.hasPlan ? 'স্টাডি প্ল্যান দেখুন' : 'প্ল্যান তৈরি করুন'}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  )
}
