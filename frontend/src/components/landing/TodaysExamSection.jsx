import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Award,
  Calendar,
  Clock,
  FileText,
  Timer,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { getExamOverview } from '../../services/api/examService'
import {
  buildExamDetailsPath,
  computeLiveCountdown,
  computeServerOffsetMs,
  formatDhakaDate,
  formatLocalTimeBangla,
  formatMarksRule,
  toBanglaDigits,
} from '../../utils/examFormat'

export default function TodaysExamSection({ initialOverview = null }) {
  const [overview, setOverview] = useState(initialOverview)
  const [isLoading, setIsLoading] = useState(!initialOverview)
  const [serverOffsetMs, setServerOffsetMs] = useState(() =>
    computeServerOffsetMs(initialOverview?.server_time_utc)
  )
  const [tickNow, setTickNow] = useState(() => Date.now())

  useEffect(() => {
    if (initialOverview) return undefined
    let active = true
    setIsLoading(true)
    getExamOverview()
      .then((data) => {
        if (!active) return
        setOverview(data)
        setServerOffsetMs(computeServerOffsetMs(data?.server_time_utc))
      })
      .catch(() => {
        if (active) setOverview(null)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [initialOverview])

  useEffect(() => {
    const timer = setInterval(() => {
      setTickNow(Date.now())
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  const nextExam = overview?.next_occurrence || null
  const mode = nextExam?.exam_mode || null

  const dateLabel = nextExam
    ? `${formatDhakaDate(nextExam.occurrence_date, nextExam.timezone)} • ${formatLocalTimeBangla(
        nextExam.start_time_local
      )}`
    : isLoading
      ? 'লোড হচ্ছে...'
      : 'নির্ধারিত সময়সূচি নেই'

  const countdownLabel = nextExam
    ? computeLiveCountdown(
        {
          startsAtUtc: nextExam.starts_at_utc,
          endsAtUtc: nextExam.ends_at_utc,
          isWithinWindow: nextExam.is_within_window,
          secondsUntilStart: nextExam.seconds_until_start,
          secondsUntilEnd: nextExam.seconds_until_end,
        },
        serverOffsetMs,
        tickNow
      ).label
    : isLoading
      ? 'লোড হচ্ছে...'
      : '—'

  const durationLabel = mode
    ? `${toBanglaDigits(mode.duration_minutes)} মিনিট`
    : 'পরীক্ষা পেজ দেখুন'

  const marksLabel = mode
    ? `${toBanglaDigits(mode.target_question_count)} নম্বর (${formatMarksRule(mode)})`
    : 'পরীক্ষা পেজ দেখুন'

  const targetHref = nextExam ? buildExamDetailsPath(nextExam) : '/exams'

  return (
    <section className="py-10 sm:py-12">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="rounded-2xl border border-brand-maroon/25 bg-app-surface p-5 shadow-xs sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-app-border pb-4">
            <div>
              <h2 className="text-xl font-bold text-brand-maroon sm:text-2xl">
                {nextExam ? nextExam.title_bn || 'আজকের পরীক্ষা' : 'আজকের পরীক্ষা'}
              </h2>
              <p className="mt-0.5 text-xs text-app-muted sm:text-sm">
                নির্ধারিত দৈনিক মডেল টেস্ট সময়সূচি ও মানবণ্টন
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {nextExam ? (
                <Link
                  to={targetHref}
                  state={{ from: '/' }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-maroon px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-maroon/90 sm:text-sm"
                >
                  <span>বিস্তারিত দেখুন</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  to="/exams"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-maroon px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-maroon/90 sm:text-sm"
                >
                  <span>পরীক্ষা দেখুন</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-app-muted">
                <Calendar className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                <span>তারিখ</span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-app-text">{dateLabel}</p>
            </div>

            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-app-muted">
                <Timer className="h-4 w-4 text-brand-maroon" aria-hidden="true" />
                <span>শুরু হতে বাকি</span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-brand-maroon">
                {countdownLabel}
              </p>
            </div>

            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-app-muted">
                <Clock className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                <span>পরীক্ষার সময়কাল</span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-app-text">{durationLabel}</p>
            </div>

            <div className="rounded-xl border border-app-border bg-app-bg p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-app-muted">
                <Award className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                <span>পূর্ণমান</span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-app-text">{marksLabel}</p>
            </div>
          </div>

          <div className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-app-border bg-brand-cream/40 p-3.5 text-xs leading-relaxed text-app-text sm:text-sm">
            <FileText
              className="mt-0.5 h-4 w-4 shrink-0 text-brand-maroon"
              aria-hidden="true"
            />
            <p>
              <strong className="text-brand-maroon">নোট:</strong>{' '}
              {nextExam
                ? `${nextExam.description} সকল আসন্ন ও পূর্ণাঙ্গ মডেল টেস্ট দেখতে পরীক্ষা পেজে যান।`
                : 'নির্ধারিত দৈনিক পরীক্ষা ও পূর্ণাঙ্গ মডেল টেস্টের সময়সূচি দেখতে পরীক্ষা পেজে যান।'}
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
