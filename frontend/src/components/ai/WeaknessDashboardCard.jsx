import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Crown,
  Sparkles,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { toBanglaDigits } from '../../utils/practiceFormat'
import {
  deriveDashboardWeaknessSummary,
  formatPercentBn,
} from '../../utils/weaknessAnalysisFormat'

export default function WeaknessDashboardCard({
  latestData = null,
  isLoading = false,
  errorState = null,
}) {
  if (isLoading) {
    return (
      <section
        aria-label="তোমার প্রস্তুতির বিশ্লেষণ"
        className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
      >
        <div className="h-28 animate-pulse rounded-xl bg-app-bg" />
      </section>
    )
  }

  if (errorState?.status === 'entitlement_denied') {
    return (
      <section
        aria-label="তোমার প্রস্তুতির বিশ্লেষণ"
        className="rounded-2xl border border-brand-maroon/25 bg-brand-cream/40 p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-maroon px-2.5 py-0.5 text-[11px] font-bold text-white">
              <Crown className="h-3 w-3" aria-hidden="true" />
              <span>প্রো সুবিধা</span>
            </span>
            <h2 className="mt-2 text-lg font-bold text-app-text">
              তোমার প্রস্তুতির বিশ্লেষণ
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-app-text-secondary sm:text-sm">
              পরীক্ষার ফলাফল ও ভুলের খাতা বিশ্লেষণ করে দুর্বল বিষয় ও টপিক শনাক্ত করতে প্রো প্ল্যান দেখুন।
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

  const summary = deriveDashboardWeaknessSummary(latestData)

  return (
    <section
      aria-label="তোমার প্রস্তুতির বিশ্লেষণ"
      className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-maroon/10 text-brand-maroon">
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="text-lg font-bold text-app-text">
              তোমার প্রস্তুতির বিশ্লেষণ
            </h2>
          </div>

          {errorState ? (
            <p className="text-xs text-app-muted sm:text-sm">
              বিশ্লেষণ সারাংশ লোড করতে বিস্তারিত পেজে যান।
            </p>
          ) : summary.hasSavedAnalysis ? (
            <div className="space-y-1 text-xs sm:text-sm">
              <p className="font-semibold text-app-text">
                সামগ্রিক প্রস্তুতি • সঠিকতা {formatPercentBn(summary.accuracy)} • উত্তর প্রদান{' '}
                {formatPercentBn(summary.coverage)}
              </p>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-app-text-secondary">
                <span className="inline-flex items-center gap-1 font-medium text-brand-maroon">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  দুর্বল বিষয়: {toBanglaDigits(summary.weakCount)}টি
                </span>
                {summary.topFocusName ? (
                  <span>
                    সবচেয়ে বেশি মনোযোগ প্রয়োজন:{' '}
                    <strong className="text-app-text">{summary.topFocusName}</strong>
                  </span>
                ) : null}
              </p>
            </div>
          ) : summary.hasExamData ? (
            <p className="text-xs text-app-text-secondary sm:text-sm">
              গত ৩০ দিনে আপনার {toBanglaDigits(summary.totalExams)}টি সম্পন্ন পরীক্ষা রয়েছে (সঠিকতা{' '}
              {formatPercentBn(summary.accuracy)})। AI দুর্বলতা বিশ্লেষণ তৈরি করতে নিচের বাটনে ক্লিক করুন।
            </p>
          ) : (
            <p className="text-xs text-app-text-secondary sm:text-sm">
              এখনো কোনো সংরক্ষিত AI দুর্বলতা বিশ্লেষণ নেই। পরীক্ষা দিয়ে প্রথম বিশ্লেষণ তৈরি করুন।
            </p>
          )}
        </div>

        <Link
          to="/dashboard/ai-analysis"
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-forest/90 sm:text-sm"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>সম্পূর্ণ বিশ্লেষণ দেখুন</span>
        </Link>
      </div>
    </section>
  )
}
