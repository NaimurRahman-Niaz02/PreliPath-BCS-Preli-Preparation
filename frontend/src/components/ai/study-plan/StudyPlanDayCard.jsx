import { Calendar, CheckCircle2, Clock } from 'lucide-react'
import { toBanglaDigits } from '../../../utils/practiceFormat'
import {
  formatMinutesBn,
  formatStudyDateBn,
  formatWeekdayFromIsoDateBn,
} from '../../../utils/studyPlanFormat'
import StudyPlanTask from './StudyPlanTask'

export default function StudyPlanDayCard({
  day,
  isReadOnly = false,
  updatingTaskId = null,
  onUpdateTaskStatus,
}) {
  const weekdayLabel = formatWeekdayFromIsoDateBn(day.task_date)
  const totalTasks = day.tasks.length

  return (
    <div className="rounded-2xl border border-app-border bg-app-surface p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-app-border pb-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 items-center rounded-xl bg-brand-forest px-2.5 text-xs font-bold text-white">
            দিন {toBanglaDigits(day.day_number)}
          </span>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-app-text sm:text-sm">
            <Calendar className="h-3.5 w-3.5 text-brand-forest" aria-hidden="true" />
            <span>
              {formatStudyDateBn(day.task_date)}
              {weekdayLabel ? ` (${weekdayLabel})` : ''}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs font-semibold text-app-text-secondary">
          <span className="inline-flex items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5 text-brand-forest" aria-hidden="true" />
            <span>
              {toBanglaDigits(day.completed_count)}/{toBanglaDigits(totalTasks)} সম্পন্ন
            </span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-brand-maroon" aria-hidden="true" />
            <span>{formatMinutesBn(day.total_minutes)}</span>
          </span>
        </div>
      </div>

      <div className="mt-3 space-y-3">
        {day.tasks.map((task) => (
          <StudyPlanTask
            key={task.id}
            task={task}
            isReadOnly={isReadOnly}
            isUpdating={updatingTaskId === task.id}
            onUpdateStatus={onUpdateTaskStatus}
          />
        ))}
      </div>
    </div>
  )
}
