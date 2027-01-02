import { CalendarDays, Clock, Flame, Info, Sparkles } from 'lucide-react'
import { toBanglaDigits } from '../../../utils/practiceFormat'
import {
  PLAN_STATUS_META,
  STUDY_INTENSITY_OPTIONS,
  formatMinutesBn,
  formatStudyDateBn,
} from '../../../utils/studyPlanFormat'

export default function StudyPlanOverview({ plan }) {
  if (!plan) return null

  const statusMeta = PLAN_STATUS_META[plan.status] || PLAN_STATUS_META.active
  const intensityLabel =
    STUDY_INTENSITY_OPTIONS.find((item) => item.value === plan.intensity)?.label ||
    plan.intensity
  const isStarter = plan.plan_type === 'starter'

  return (
    <section
      aria-label="স্টাডি প্ল্যান পরিচিতি"
      className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-brand-sage/35 bg-brand-cream/60 px-2.5 py-0.5 text-xs font-semibold text-brand-forest">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>{isStarter ? 'প্রারম্ভিক প্ল্যান' : 'ব্যক্তিগতকৃত প্ল্যান'}</span>
            </span>
          </div>
          <h2 className="text-lg font-bold text-app-text sm:text-xl">
            {plan.title}
          </h2>
        </div>
      </div>

      {plan.summary ? (
        <p className="mt-3 rounded-xl border border-brand-sage/25 bg-brand-cream/35 p-3.5 text-xs leading-relaxed text-app-text sm:text-sm">
          {plan.summary}
        </p>
      ) : null}

      {isStarter ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <span>
            পর্যাপ্ত পরীক্ষার ইতিহাস না থাকায় এটি সক্রিয় বিষয় ও টপিকের ওপর ভিত্তি করে একটি প্রারম্ভিক রুটিন। পরীক্ষা ও ভুলের খাতা ব্যবহার করলে পরবর্তী প্ল্যান আরও ব্যক্তিগতকৃত হবে।
          </span>
        </div>
      ) : null}

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-app-border bg-app-bg p-3">
          <dt className="flex items-center gap-1 text-[11px] font-medium text-app-text-secondary">
            <CalendarDays className="h-3.5 w-3.5 text-brand-forest" aria-hidden="true" />
            <span>সময়সীমা</span>
          </dt>
          <dd className="mt-1 text-xs font-bold text-app-text sm:text-sm">
            {toBanglaDigits(plan.duration_days)} দিন ({formatStudyDateBn(plan.start_date)} –{' '}
            {formatStudyDateBn(plan.end_date)})
          </dd>
        </div>

        <div className="rounded-xl border border-app-border bg-app-bg p-3">
          <dt className="flex items-center gap-1 text-[11px] font-medium text-app-text-secondary">
            <Clock className="h-3.5 w-3.5 text-brand-forest" aria-hidden="true" />
            <span>দৈনিক বাজেট</span>
          </dt>
          <dd className="mt-1 text-xs font-bold text-app-text sm:text-sm">
            {formatMinutesBn(plan.available_minutes_per_day)}
          </dd>
        </div>

        <div className="rounded-xl border border-app-border bg-app-bg p-3">
          <dt className="flex items-center gap-1 text-[11px] font-medium text-app-text-secondary">
            <Flame className="h-3.5 w-3.5 text-brand-maroon" aria-hidden="true" />
            <span>গতি</span>
          </dt>
          <dd className="mt-1 text-xs font-bold text-app-text sm:text-sm">
            {intensityLabel}
          </dd>
        </div>

        <div className="rounded-xl border border-app-border bg-app-bg p-3">
          <dt className="text-[11px] font-medium text-app-text-secondary">
            লক্ষ্য পরীক্ষা
          </dt>
          <dd className="mt-1 text-xs font-bold text-app-text sm:text-sm">
            {plan.target_exam_date ? formatStudyDateBn(plan.target_exam_date) : 'নির্ধারিত নয়'}
          </dd>
        </div>
      </dl>
    </section>
  )
}
