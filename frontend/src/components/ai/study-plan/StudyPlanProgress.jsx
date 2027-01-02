import { CheckCircle2, Clock, ListChecks, SkipForward } from 'lucide-react'
import { toBanglaDigits } from '../../../utils/practiceFormat'
import { formatMinutesBn } from '../../../utils/studyPlanFormat'

export default function StudyPlanProgress({ progress }) {
  if (!progress) return null

  const pct = Math.min(100, Math.max(0, Number(progress.completion_percentage || 0)))
  const pctLabel = toBanglaDigits(Number(pct.toFixed(1).replace(/\.0$/, '')))

  return (
    <section
      aria-label="অগ্রগতি সারাংশ"
      className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ListChecks className="h-5 w-5 text-brand-forest" aria-hidden="true" />
          <h3 className="text-base font-bold text-app-text">প্ল্যান অগ্রগতি</h3>
        </div>
        <span className="text-sm font-bold text-brand-forest">
          {pctLabel}% সম্পন্ন
        </span>
      </div>

      <div
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-app-bg"
      >
        <div
          className="h-full rounded-full bg-brand-forest transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-app-border bg-app-bg p-3">
          <span className="text-[11px] font-medium text-app-text-secondary">
            মোট কাজ
          </span>
          <p className="mt-0.5 text-base font-bold text-app-text">
            {toBanglaDigits(progress.total_tasks)}টি
          </p>
        </div>

        <div className="rounded-xl border border-app-border bg-app-bg p-3">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-forest">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            <span>সম্পন্ন</span>
          </span>
          <p className="mt-0.5 text-base font-bold text-brand-forest">
            {toBanglaDigits(progress.completed_tasks)}টি
          </p>
        </div>

        <div className="rounded-xl border border-app-border bg-app-bg p-3">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-app-text-secondary">
            <SkipForward className="h-3 w-3" aria-hidden="true" />
            <span>এড়িয়ে যাওয়া</span>
          </span>
          <p className="mt-0.5 text-base font-bold text-app-text">
            {toBanglaDigits(progress.skipped_tasks)}টি
          </p>
        </div>

        <div className="rounded-xl border border-app-border bg-app-bg p-3">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-app-text-secondary">
            <Clock className="h-3 w-3" aria-hidden="true" />
            <span>অর্জিত সময়</span>
          </span>
          <p className="mt-0.5 text-xs font-bold text-app-text sm:text-sm">
            {formatMinutesBn(progress.completed_minutes)} /{' '}
            {formatMinutesBn(progress.total_planned_minutes)}
          </p>
        </div>
      </div>
    </section>
  )
}
