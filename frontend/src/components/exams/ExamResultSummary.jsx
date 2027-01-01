import { Award, CheckCircle2, Clock, HelpCircle, XCircle } from 'lucide-react'
import {
  formatDhakaDateTime,
  formatScoreBangla,
  formatSecondsDurationBangla,
  toBanglaDigits,
} from '../../utils/examFormat'

export default function ExamResultSummary({ result }) {
  if (!result) return null
  const isAutoSubmitted = result.submission_type === 'timeout' || result.status === 'auto_submitted'

  return (
    <section
      aria-label="পরীক্ষার সারসংক্ষেপ"
      className="rounded-2xl border border-app-border bg-app-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-app-border pb-4">
        <div>
          <span className="inline-flex items-center rounded-md bg-brand-maroon/10 px-2.5 py-0.5 text-xs font-semibold text-brand-maroon">
            {result.exam_mode?.name || 'Exam'}
          </span>
          <h1 className="mt-2 text-2xl font-bold text-app-text sm:text-3xl">
            {result.exam_title_bn || result.exam_title}
          </h1>
          <p className="mt-1 text-xs text-app-muted sm:text-sm">
            জমা দেওয়ার সময়: {formatDhakaDateTime(result.submitted_at)} •{' '}
            {isAutoSubmitted ? 'সময় শেষে স্বয়ংক্রিয়ভাবে জমা' : 'নিজে জমা দিয়েছেন'}
          </p>
        </div>

        <div className="rounded-xl border border-brand-forest/25 bg-brand-forest/5 px-4 py-3 text-right">
          <p className="text-xs font-medium text-app-muted">প্রাপ্ত নম্বর</p>
          <p className="mt-0.5 text-2xl font-bold text-brand-forest sm:text-3xl">
            {formatScoreBangla(result.total_score)}{' '}
            <span className="text-sm font-semibold text-app-muted">
              / {formatScoreBangla(result.max_marks)}
            </span>
          </p>
          <p className="mt-0.5 text-xs font-bold text-brand-maroon">
            শতাংশ: {formatScoreBangla(result.percentage)}%
          </p>
          {result.passed !== null && result.passed !== undefined ? (
            <span
              className={`mt-1.5 inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold ${
                result.passed
                  ? 'bg-emerald-100 text-brand-forest'
                  : 'bg-red-100 text-app-error'
              }`}
            >
              {result.passed ? 'উত্তীর্ণ' : 'অনুত্তীর্ণ'}
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5 sm:gap-3">
        <div className="rounded-xl border border-app-border bg-app-bg/75 p-3">
          <div className="flex items-center gap-1.5 text-xs text-app-muted">
            <Award className="h-4 w-4 text-brand-maroon" aria-hidden="true" />
            <span>মোট প্রশ্ন</span>
          </div>
          <p className="mt-1 text-base font-bold text-app-text">
            {toBanglaDigits(result.actual_question_count)}টি
          </p>
        </div>

        <div className="rounded-xl border border-brand-sage/35 bg-emerald-50/70 p-3">
          <div className="flex items-center gap-1.5 text-xs text-brand-forest">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>সঠিক উত্তর</span>
          </div>
          <p className="mt-1 text-base font-bold text-brand-forest">
            {toBanglaDigits(result.correct_count)}টি
          </p>
        </div>

        <div className="rounded-xl border border-app-error/25 bg-red-50/70 p-3">
          <div className="flex items-center gap-1.5 text-xs text-app-error">
            <XCircle className="h-4 w-4" aria-hidden="true" />
            <span>ভুল উত্তর</span>
          </div>
          <p className="mt-1 text-base font-bold text-app-error">
            {toBanglaDigits(result.incorrect_count)}টি
          </p>
        </div>

        <div className="rounded-xl border border-app-border bg-app-bg/75 p-3">
          <div className="flex items-center gap-1.5 text-xs text-app-muted">
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            <span>উত্তরহীন</span>
          </div>
          <p className="mt-1 text-base font-bold text-app-text">
            {toBanglaDigits(result.unanswered_count)}টি
          </p>
        </div>

        <div className="col-span-2 rounded-xl border border-app-border bg-app-bg/75 p-3 sm:col-span-1">
          <div className="flex items-center gap-1.5 text-xs text-app-muted">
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
