import { CheckCircle2, Clock, HelpCircle, XCircle } from 'lucide-react'
import {
  formatDhakaDateTime,
  formatScoreBangla,
  formatSecondsDurationBangla,
  toBanglaDigits,
} from '../../utils/examFormat'

export default function ExamResultSummary({ result }) {
  if (!result) return null

  return (
    <section
      aria-label="পরীক্ষার সারসংক্ষেপ"
      className="rounded-2xl border border-app-border bg-app-surface p-5 sm:p-6"
    >
      <div className="space-y-4 border-b border-app-border pb-5 text-center">
        <div>
          <h1 className="text-2xl font-bold text-app-text sm:text-3xl">
            {result.exam_title_bn || result.exam_title}
          </h1>
          <p className="mt-1 text-xs text-app-muted sm:text-sm">
            {formatDhakaDateTime(result.started_at || result.submitted_at)}
          </p>
        </div>

        <div className="mx-auto inline-flex min-w-[180px] flex-col items-center rounded-xl border border-brand-forest/25 bg-brand-forest/5 px-6 py-3 text-center">
          <p className="text-xs font-medium text-app-muted">প্রাপ্ত নম্বর</p>
          <p className="mt-0.5 text-2xl font-bold text-brand-forest sm:text-3xl">
            {formatScoreBangla(result.total_score)}{' '}
            <span className="text-sm font-semibold text-app-muted">
              / {formatScoreBangla(result.max_marks)}
            </span>
          </p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <div className="rounded-xl border border-brand-sage/35 bg-emerald-50/70 p-3 text-center">
          <div className="flex items-center justify-center gap-1.5 text-xs text-brand-forest">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>সঠিক উত্তর</span>
          </div>
          <p className="mt-1 text-base font-bold text-brand-forest">
            {toBanglaDigits(result.correct_count)}টি
          </p>
        </div>

        <div className="rounded-xl border border-app-error/25 bg-red-50/70 p-3 text-center">
          <div className="flex items-center justify-center gap-1.5 text-xs text-app-error">
            <XCircle className="h-4 w-4" aria-hidden="true" />
            <span>ভুল উত্তর</span>
          </div>
          <p className="mt-1 text-base font-bold text-app-error">
            {toBanglaDigits(result.incorrect_count)}টি
          </p>
        </div>

        <div className="rounded-xl border border-app-border bg-app-bg/75 p-3 text-center">
          <div className="flex items-center justify-center gap-1.5 text-xs text-app-muted">
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            <span>উত্তরহীন</span>
          </div>
          <p className="mt-1 text-base font-bold text-app-text">
            {toBanglaDigits(result.unanswered_count)}টি
          </p>
        </div>

        <div className="rounded-xl border border-app-border bg-app-bg/75 p-3 text-center">
          <div className="flex items-center justify-center gap-1.5 text-xs text-app-muted">
            <Clock className="h-4 w-4 text-brand-forest" aria-hidden="true" />
            <span>ব্যয়িত সময়</span>
          </div>
          <p className="mt-1 text-sm font-bold text-app-text">
            {formatSecondsDurationBangla(result.time_used_seconds)}
          </p>
        </div>
      </div>
    </section>
  )
}
