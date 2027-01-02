import { Eye, History } from 'lucide-react'
import { toBanglaDigits } from '../../../utils/practiceFormat'
import {
  PLAN_STATUS_META,
  formatMinutesBn,
  formatStudyDateBn,
} from '../../../utils/studyPlanFormat'

export default function StudyPlanHistory({
  historyItems = [],
  activeViewedPlanId = null,
  isLoading = false,
  onSelectPlan,
}) {
  if (isLoading) {
    return (
      <section className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs">
        <div className="h-24 animate-pulse rounded-xl bg-app-bg" />
      </section>
    )
  }

  if (!historyItems || historyItems.length === 0) {
    return null
  }

  return (
    <section
      aria-label="স্টাডি প্ল্যানের ইতিহাস"
      className="rounded-2xl border border-app-border bg-app-surface p-5 shadow-xs sm:p-6"
    >
      <div className="flex items-center gap-2">
        <History className="h-5 w-5 text-brand-forest" aria-hidden="true" />
        <h3 className="text-base font-bold text-app-text sm:text-lg">
          পূর্ববর্তী ও সংরক্ষিত প্ল্যান ({toBanglaDigits(historyItems.length)})
        </h3>
      </div>

      <div className="mt-4 space-y-2.5">
        {historyItems.map((item) => {
          const statusMeta = PLAN_STATUS_META[item.status] || PLAN_STATUS_META.archived
          const isSelected = activeViewedPlanId === item.id
          const pctLabel = toBanglaDigits(
            Number((item.progress?.completion_percentage || 0).toFixed(1).replace(/\.0$/, ''))
          )

          return (
            <div
              key={item.id}
              className={`flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                isSelected
                  ? 'border-brand-forest bg-brand-forest/5'
                  : 'border-app-border bg-app-bg'
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                  >
                    {statusMeta.label}
                  </span>
                  <span className="text-xs font-medium text-app-text-secondary">
                    {formatStudyDateBn(item.start_date)} – {formatStudyDateBn(item.end_date)}
                  </span>
                </div>
                <p className="text-sm font-bold text-app-text">{item.title}</p>
                <p className="text-xs text-app-text-secondary">
                  {toBanglaDigits(item.duration_days)} দিন • দৈনিক{' '}
                  {formatMinutesBn(item.available_minutes_per_day)} • অগ্রগতি {pctLabel}% (
                  {toBanglaDigits(item.progress?.completed_tasks || 0)}/
                  {toBanglaDigits(item.progress?.total_tasks || 0)})
                </p>
              </div>

              <button
                type="button"
                onClick={() => onSelectPlan?.(item.id)}
                disabled={isSelected}
                className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-app-border bg-white px-3.5 py-1.5 text-xs font-semibold text-brand-forest transition hover:border-brand-forest disabled:cursor-default disabled:bg-brand-forest disabled:text-white"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isSelected ? 'বর্তমানে খোলা' : 'দেখুন'}</span>
              </button>
            </div>
          )
        })}
      </div>
    </section>
  )
}
