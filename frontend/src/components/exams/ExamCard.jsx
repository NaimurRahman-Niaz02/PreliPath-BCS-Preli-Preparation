import { ArrowRight, Calendar, FileCheck2, HelpCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  buildExamDetailsPath,
  formatDhakaDate,
  formatLocalTimeBangla,
  toBanglaDigits,
} from '../../utils/examFormat'
import ExamCountdown from './ExamCountdown'

export default function ExamCard({ exam, serverOffsetMs = 0, returnTo = '/exams' }) {
  const mode = exam.exam_mode || {}
  const isQuickCommute =
    mode.code === 'quick_commute' || exam.availability_type === 'daily_scheduled'
  const isPastCard = Boolean(exam.is_past_practice || exam.occurrence_status === 'past')
  const hasScheduleWindow = Boolean(!isPastCard && exam.starts_at_utc && exam.ends_at_utc)
  const detailsUrl = buildExamDetailsPath(exam)

  return (
    <Link
      to={detailsUrl}
      state={{ from: returnTo }}
      className={`group flex h-full flex-col justify-between rounded-xl border bg-app-surface p-4 transition-all active:scale-[0.99] ${
        isQuickCommute
          ? 'border-brand-maroon/25 hover:border-brand-maroon/60 hover:bg-brand-cream/15'
          : 'border-brand-forest/25 hover:border-brand-sage hover:bg-brand-sage/5'
      }`}
    >
      <div>
        <h3 className="text-base font-bold leading-snug text-app-text group-hover:text-brand-forest sm:text-lg">
          {exam.title_bn || exam.title}
        </h3>

        {hasScheduleWindow ? (
          <div className="mt-3 space-y-1.5 rounded-lg border border-app-border/80 bg-app-bg/70 p-2.5 text-xs text-app-text">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-app-muted">
                <Calendar className="h-3.5 w-3.5 text-brand-forest" aria-hidden="true" />
                <span>{formatDhakaDate(exam.occurrence_date, exam.timezone)}</span>
              </span>
              <span className="font-semibold text-app-text">
                {formatLocalTimeBangla(exam.start_time_local)}
              </span>
            </div>
            <div>
              <ExamCountdown
                startsAtUtc={exam.starts_at_utc}
                endsAtUtc={exam.ends_at_utc}
                isWithinWindow={exam.is_within_window}
                secondsUntilStart={exam.seconds_until_start}
                secondsUntilEnd={exam.seconds_until_end}
                serverOffsetMs={serverOffsetMs}
                compact
              />
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-1.5 rounded-lg border border-app-border/80 bg-app-bg/70 p-2.5 text-xs text-app-text">
            {exam.occurrence_date ? (
              <div className="flex items-center justify-between gap-2 text-app-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-brand-forest" aria-hidden="true" />
                  <span>{formatDhakaDate(exam.occurrence_date, exam.timezone)}</span>
                </span>
                {exam.start_time_local ? (
                  <span className="font-medium text-app-text">
                    {formatLocalTimeBangla(exam.start_time_local)}
                  </span>
                ) : null}
              </div>
            ) : exam.published_at ? (
              <p className="inline-flex items-center gap-1.5 text-app-muted">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>প্রকাশিত: {formatDhakaDate(exam.published_at)}</span>
              </p>
            ) : null}
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-app-border/75 pt-3 text-xs font-medium text-app-muted">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{toBanglaDigits(mode.target_question_count)}টি প্রশ্ন</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{toBanglaDigits(mode.duration_minutes)} মিনিট</span>
          </span>
        </div>

        <span className="inline-flex items-center gap-1 font-semibold text-brand-maroon group-hover:translate-x-0.5 transition-transform">
          <span>{isPastCard ? 'অনুশীলন করুন' : 'বিস্তারিত'}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
    </Link>
  )
}
