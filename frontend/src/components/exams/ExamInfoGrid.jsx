import { Award, CalendarClock, Clock, HelpCircle } from 'lucide-react'
import { formatMarksRule, toBanglaDigits } from '../../utils/examFormat'

export default function ExamInfoGrid({ exam }) {
  if (!exam) return null
  const mode = exam.exam_mode || {}

  const cells = [
    {
      key: 'questions',
      label: 'প্রশ্ন সংখ্যা',
      value: `${toBanglaDigits(mode.target_question_count)}টি প্রশ্ন`,
      icon: HelpCircle,
    },
    {
      key: 'duration',
      label: 'সময়কাল',
      value: `${toBanglaDigits(mode.duration_minutes)} মিনিট`,
      icon: Clock,
    },
    {
      key: 'marks',
      label: 'মানবণ্টন',
      value: formatMarksRule(mode),
      icon: Award,
    },
    {
      key: 'availability',
      label: 'ধরন',
      value:
        exam.availability_type === 'daily_scheduled'
          ? 'দৈনিক নির্ধারিত'
          : 'যেকোনো সময়',
      icon: CalendarClock,
    },
  ]

  return (
    <section
      aria-label="পরীক্ষার তথ্য"
      className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3"
    >
      {cells.map((cell) => {
        const Icon = cell.icon
        return (
          <div
            key={cell.key}
            className="rounded-xl border border-app-border bg-app-bg/75 p-3.5"
          >
            <div className="flex items-center gap-1.5 text-xs font-medium text-app-muted">
              <Icon className="h-4 w-4 text-brand-forest" aria-hidden="true" />
              <span>{cell.label}</span>
            </div>
            <p className="mt-1.5 text-sm font-bold text-app-text sm:text-base">
              {cell.value}
            </p>
          </div>
        )
      })}
    </section>
  )
}
