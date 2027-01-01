import { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Clock,
  Globe,
  Layers,
  RefreshCw,
} from 'lucide-react'
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import ExamCountdown from '../components/exams/ExamCountdown'
import ExamInfoGrid from '../components/exams/ExamInfoGrid'
import ExamInstructions from '../components/exams/ExamInstructions'
import ExamStartButton from '../components/exams/ExamStartButton'
import ExamStatusBadge from '../components/exams/ExamStatusBadge'
import PublicLayout from '../components/layout/PublicLayout'
import { useAuth } from '../hooks/useAuth'
import {
  getExamDetails,
  startOrResumeExamAttempt,
} from '../services/api/examService'
import {
  computeServerOffsetMs,
  formatDhakaDate,
  formatLocalTimeBangla,
} from '../utils/examFormat'

export default function ExamDetailsPage() {
  const { examSlug } = useParams()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { isAuthenticated } = useAuth()
  const selectedDate = searchParams.get('date')

  const [detail, setDetail] = useState(null)
  const [serverOffsetMs, setServerOffsetMs] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [isStarting, setIsStarting] = useState(false)
  const [startError, setStartError] = useState('')
  const [conflictResumePath, setConflictResumePath] = useState('')

  const backTarget =
    typeof location.state?.from === 'string' && location.state.from.startsWith('/exams')
      ? location.state.from
      : '/exams'

  const loadDetails = useCallback(async () => {
    if (!examSlug) return
    setIsLoading(true)
    setErrorMessage('')
    try {
      const data = await getExamDetails(examSlug, { date: selectedDate })
      setDetail(data)
      setServerOffsetMs(computeServerOffsetMs(data?.server_time_utc))
    } catch (error) {
      setErrorMessage(
        error?.message || 'নির্বাচিত পরীক্ষার বিস্তারিত তথ্য পাওয়া যায়নি।'
      )
      setDetail(null)
    } finally {
      setIsLoading(false)
    }
  }, [examSlug, selectedDate])

  useEffect(() => {
    loadDetails()
  }, [loadDetails])

  // Auto-refresh details right when scheduled daily exam start time arrives
  useEffect(() => {
    const occurrence = detail?.occurrence
    if (!occurrence || occurrence.is_within_window || !occurrence.starts_at_utc) {
      return undefined
    }
    const targetMs = new Date(occurrence.starts_at_utc).getTime()
    const waitMs = targetMs - (Date.now() + serverOffsetMs) + 1000
    if (waitMs <= 0 || waitMs > 86400000) {
      return undefined
    }
    const timer = setTimeout(() => {
      loadDetails()
    }, waitMs)
    return () => clearTimeout(timer)
  }, [detail?.occurrence, loadDetails, serverOffsetMs])

  const handleStartExam = async () => {
    if (!detail?.exam?.slug) return
    setIsStarting(true)
    setStartError('')
    setConflictResumePath('')
    try {
      const started = await startOrResumeExamAttempt(detail.exam.slug, {
        occurrenceDate: detail.occurrence?.occurrence_date || null,
      })
      navigate(`/exam-attempts/${started.attempt.attempt_id}`)
    } catch (error) {
      if (error?.details?.resume_path) {
        setConflictResumePath(error.details.resume_path)
      } else if (error?.details?.result_path) {
        navigate(error.details.result_path)
        return
      }
      setStartError(error?.message || 'পরীক্ষা শুরু করা যায়নি। আবার চেষ্টা করুন।')
      setIsStarting(false)
    }
  }

  const exam = detail?.exam || null
  const occurrence = detail?.occurrence || null
  const isDaily = exam?.availability_type === 'daily_scheduled'
  const mode = exam?.exam_mode || null
  const fullPathForLogin = `${location.pathname}${location.search}`

  return (
    <PublicLayout>
      <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-4">
          <Link
            to={backTarget}
            className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-3 py-1.5 text-xs font-semibold text-app-text transition-colors hover:border-brand-forest hover:text-brand-forest sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>আগের তালিকায় ফিরুন</span>
          </Link>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            <div className="h-40 animate-pulse rounded-2xl border border-app-border bg-app-surface p-6" />
            <div className="h-48 animate-pulse rounded-2xl border border-app-border bg-app-surface p-6" />
          </div>
        ) : errorMessage || !exam ? (
          <div className="rounded-2xl border border-app-error/30 bg-red-50 p-6 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-white text-app-error">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="mt-3 text-lg font-bold text-app-text">
              পরীক্ষার তথ্য পাওয়া যায়নি
            </h1>
            <p className="mt-1 text-sm text-app-error">
              {errorMessage || 'অনুরোধকৃত পরীক্ষাটি পাওয়া যায়নি।'}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              <Link
                to="/exams"
                className="inline-flex items-center rounded-xl bg-brand-forest px-4 py-2 text-sm font-semibold text-white"
              >
                সব পরীক্ষা দেখুন
              </Link>
              <button
                type="button"
                onClick={loadDetails}
                className="inline-flex items-center gap-1.5 rounded-xl border border-app-border bg-white px-4 py-2 text-sm font-semibold text-app-text"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>আবার চেষ্টা করুন</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* A. Header & B. Description */}
            <section className="rounded-2xl border border-app-border bg-app-surface p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-xs font-semibold ${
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
                  <span>{mode?.name_bn || mode?.name}</span>
                </span>

                <ExamStatusBadge
                  occurrenceStatus={occurrence?.occurrence_status}
                  statusLabel={occurrence?.occurrence_status_bn}
                  availabilityType={exam.availability_type}
                />
              </div>

              <h1 className="mt-3 text-2xl font-bold text-app-text sm:text-3xl">
                {exam.title_bn || exam.title}
              </h1>
              {exam.title_bn && exam.title && exam.title !== exam.title_bn ? (
                <p className="mt-1 text-sm font-medium text-app-muted">{exam.title}</p>
              ) : null}

              <div className="mt-4 border-t border-app-border/75 pt-4">
                <h2 className="text-sm font-bold text-brand-maroon">পরীক্ষার বিবরণ</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-app-text sm:text-base">
                  {exam.description}
                </p>
              </div>
            </section>

            {/* C. Exam Mode Information Grid */}
            <section className="rounded-2xl border border-app-border bg-app-surface p-5 sm:p-6">
              <h2 className="mb-3.5 text-base font-bold text-app-text sm:text-lg">
                পরীক্ষার কাঠামো ({mode?.name})
              </h2>
              <ExamInfoGrid exam={exam} />
            </section>

            {/* D. Schedule Information */}
            <section
              aria-label="সময়সূচি তথ্য"
              className="rounded-2xl border border-app-border bg-app-surface p-5 sm:p-6"
            >
              <h2 className="mb-3.5 text-base font-bold text-app-text sm:text-lg">
                সময়সূচি ও প্রাপ্যতা
              </h2>

              {isDaily && occurrence ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-app-border bg-app-bg/70 p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-app-muted">
                      <Calendar className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                      <span>নির্ধারিত তারিখ</span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-app-text sm:text-base">
                      {formatDhakaDate(occurrence.occurrence_date, occurrence.timezone)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-app-border bg-app-bg/70 p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-app-muted">
                      <Clock className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                      <span>শুরুর সময় ও টাইমজোন</span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-app-text sm:text-base">
                      {formatLocalTimeBangla(occurrence.start_time_local)} ({occurrence.timezone})
                    </p>
                  </div>

                  <div className="rounded-xl border border-brand-maroon/25 bg-brand-cream/45 p-3.5 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-app-muted">কাউন্টডাউন ও অবস্থা</p>
                        <div className="mt-1">
                          <ExamCountdown
                            startsAtUtc={occurrence.starts_at_utc}
                            endsAtUtc={occurrence.ends_at_utc}
                            isWithinWindow={occurrence.is_within_window}
                            secondsUntilStart={occurrence.seconds_until_start}
                            secondsUntilEnd={occurrence.seconds_until_end}
                            serverOffsetMs={serverOffsetMs}
                          />
                        </div>
                      </div>
                      <ExamStatusBadge
                        occurrenceStatus={occurrence.occurrence_status}
                        statusLabel={occurrence.occurrence_status_bn}
                        availabilityType="daily_scheduled"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-app-border bg-app-bg/70 p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-app-muted">
                      <Globe className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                      <span>অংশগ্রহণের সময়</span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-brand-forest sm:text-base">
                      যেকোনো সময় (নির্ধারিত শুরুর সময় নেই)
                    </p>
                  </div>

                  <div className="rounded-xl border border-app-border bg-app-bg/70 p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-app-muted">
                      <Calendar className="h-4 w-4 text-brand-forest" aria-hidden="true" />
                      <span>প্রকাশের তারিখ</span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-app-text sm:text-base">
                      {exam.published_at ? formatDhakaDate(exam.published_at) : '—'}
                    </p>
                  </div>
                </div>
              )}
            </section>

            {/* E. Instructions & Start Action */}
            <ExamInstructions
              instructions={detail.instructions_bn || []}
              actualQuestionCount={detail.actual_question_count || 0}
              targetQuestionCount={mode?.target_question_count || 0}
            />

            <section className="rounded-2xl border border-app-border bg-app-surface p-5 sm:p-6">
              <ExamStartButton
                isAuthenticated={isAuthenticated}
                exam={exam}
                occurrence={occurrence}
                paperReady={Boolean(detail.paper_ready)}
                userContext={detail.user_context}
                isStarting={isStarting}
                errorMessage={startError}
                conflictResumePath={conflictResumePath}
                onStart={handleStartExam}
                loginFromPath={fullPathForLogin}
              />
            </section>
          </div>
        )}
      </div>
    </PublicLayout>
  )
}
