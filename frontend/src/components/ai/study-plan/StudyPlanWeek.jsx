import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { toBanglaDigits } from '../../../utils/practiceFormat'
import { groupDaysIntoWeeks, groupTasksByDay } from '../../../utils/studyPlanFormat'
import StudyPlanDayCard from './StudyPlanDayCard'

const TASK_FILTER_OPTIONS = [
  { key: 'all', label: 'সব কাজ' },
  { key: 'pending', label: 'বাকি কাজ' },
  { key: 'completed', label: 'সম্পন্ন' },
]

export default function StudyPlanWeek({
  tasks = [],
  isReadOnly = false,
  updatingTaskId = null,
  onUpdateTaskStatus,
}) {
  const [statusFilter, setStatusFilter] = useState('all')
  const [collapsedWeeks, setCollapsedWeeks] = useState({})

  const weeks = useMemo(() => {
    const filtered =
      statusFilter === 'all'
        ? tasks
        : tasks.filter((t) => t.status === statusFilter)
    return groupDaysIntoWeeks(groupTasksByDay(filtered))
  }, [tasks, statusFilter])

  const toggleWeek = (weekNum) => {
    setCollapsedWeeks((prev) => ({
      ...prev,
      [weekNum]: !prev[weekNum],
    }))
  }

  return (
    <section aria-label="দৈনিক ও সাপ্তাহিক রুটিন" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-bold text-app-text sm:text-lg">
          দৈনিক কাজের তালিকা
        </h3>

        <div
          role="group"
          aria-label="কাজ ফিল্টার"
          className="inline-flex rounded-xl border border-app-border bg-app-surface p-1"
        >
          {TASK_FILTER_OPTIONS.map((opt) => {
            const active = statusFilter === opt.key
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setStatusFilter(opt.key)}
                aria-pressed={active}
                className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? 'bg-brand-forest text-white'
                    : 'text-app-text-secondary hover:text-app-text'
                }`}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </div>

      {weeks.length === 0 ? (
        <div className="rounded-2xl border border-app-border bg-app-surface p-6 text-center text-sm text-app-text-secondary">
          এই ফিল্টারে এখনো কোনো কাজ নেই।
        </div>
      ) : (
        weeks.map((week) => {
          const isCollapsed = Boolean(collapsedWeeks[week.weekNumber])
          return (
            <div key={week.weekNumber} className="space-y-3">
              <button
                type="button"
                onClick={() => toggleWeek(week.weekNumber)}
                aria-expanded={!isCollapsed}
                className="flex w-full items-center justify-between rounded-xl border border-app-border bg-brand-cream/45 px-4 py-2.5 text-left text-sm font-bold text-brand-forest transition hover:bg-brand-cream/70"
              >
                <span>সপ্তাহ {toBanglaDigits(week.weekNumber)}</span>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <span>{toBanglaDigits(week.days.length)} দিন</span>
                  {isCollapsed ? (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
              </button>

              {!isCollapsed ? (
                <div className="space-y-3">
                  {week.days.map((day) => (
                    <StudyPlanDayCard
                      key={day.day_number}
                      day={day}
                      isReadOnly={isReadOnly}
                      updatingTaskId={updatingTaskId}
                      onUpdateTaskStatus={onUpdateTaskStatus}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          )
        })
      )}
    </section>
  )
}
