import { ArrowRight, Calendar, Clock, FileCheck2, HelpCircle, Layers } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  buildExamDetailsPath,
  formatDhakaDate,
  formatLocalTimeBangla,
  toBanglaDigits,
} from '../../utils/examFormat'
import ExamCountdown from './ExamCountdown'
import ExamStatusBadge from './ExamStatusBadge'

export default function ExamCard({ exam, serverOffsetMs = 0, returnTo = '/exams' }) {
  const isDaily = exam.availability_type === 'daily_scheduled'
  const mode = exam.exam_mode || {}
  const detailsUrl = buildExamDetailsPath(exam)

  return (
    <Link
      to={detailsUrl}
      state={{ from: returnTo }}
      className={`group flex h-full flex-col justify-between rounded-xl border bg-app-surface p-4 transition-all active:scale-[0.99] ${
        isDaily
          ? 'border-brand-maroon/25 hover:border-brand-maroon/60 hover:bg-brand-cream/15'
          : 'border-brand-forest/25 hover:border-brand-sage hover:bg-brand-sage/5'
      }`}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${
              isDaily
                ? 'bg-brand-maroon/10 text-brand-maroon'
                : 'bg-brand-forest/10 text-brand-forest'
            }`}
          >
            {isDaily ? (
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{mode.name_bn || mode.name || (isDaily ? 'কুইক কমিউট' : 'ফুল মক')}</span>
          </span>

          <ExamStatusBadge
            occurrenceStatus={exam.occurrence_status}
            statusLabel={exam.occurrence_status_bn}
            availabilityType={exam.availability_type}
          />
        </div>

        <h3 className="mt-3 text-base font-bold leading-snug text-app-text group-hover:text-brand-forest sm:text-lg">
          {exam.title_bn || exam.title}
        </h3>
        {exam.title_bn && exam.title && exam.title !== exam.title_bn ? (
          <p className="mt-0.5 text-xs text-app-muted">{exam.title}</p>
        ) : null}

        {isDaily ? (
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
            <p className="font-semibold text-brand-forest">
              {exam.availability_label_bn || 'যেকোনো সময় অংশগ্রহণ করা যাবে।'}
            </p>
            {exam.published_at ? (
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
          <span>বিস্তারিত</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
    </Link>
  )
}
