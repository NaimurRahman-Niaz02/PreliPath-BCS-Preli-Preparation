import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, BookmarkX, Loader2, RefreshCw, RotateCcw } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import ExamQuestionReview from '../components/exams/ExamQuestionReview'
import ExamResultSummary from '../components/exams/ExamResultSummary'
import SubjectPerformance from '../components/exams/SubjectPerformance'
import TopicPerformance from '../components/exams/TopicPerformance'
import PublicLayout from '../components/layout/PublicLayout'
import {
  getExamAttemptResult,
  startOrResumeExamAttempt,
} from '../services/api/examService'

export default function ExamResultPage() {
  const { attemptId } = useParams()
  const navigate = useNavigate()

  const [result, setResult] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [isRetaking, setIsRetaking] = useState(false)
  const [retakeError, setRetakeError] = useState('')

  const loadResult = useCallback(async () => {
    if (!attemptId) return
    setIsLoading(true)
    setErrorMessage('')
    try {
      const data = await getExamAttemptResult(attemptId)
      setResult(data)
    } catch (error) {
      if (error?.code === 'attempt_not_finalized') {
        navigate(`/exam-attempts/${attemptId}`, { replace: true })
        return
      }
      setErrorMessage(error?.message || 'পরীক্ষার ফলাফল লোড করা যায়নি।')
    } finally {
      setIsLoading(false)
    }
  }, [attemptId, navigate])

  useEffect(() => {
    loadResult()
  }, [loadResult])

  const handleRetake = async () => {
    if (!result?.exam_slug || !result?.retake_allowed) return
    setIsRetaking(true)
    setRetakeError('')
    try {
      const started = await startOrResumeExamAttempt(result.exam_slug, {
        occurrenceDate: result.occurrence_date || null,
      })
      navigate(`/exam-attempts/${started.attempt.attempt_id}`)
    } catch (error) {
      setRetakeError(error?.message || 'নতুন পরীক্ষা শুরু করা যায়নি।')
      setIsRetaking(false)
    }
  }

  return (
    <PublicLayout>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {isLoading ? (
          <div className="space-y-4">
            <div className="h-52 animate-pulse rounded-2xl border border-app-border bg-app-surface p-6" />
            <div className="h-44 animate-pulse rounded-2xl border border-app-border bg-app-surface p-6" />
          </div>
        ) : errorMessage || !result ? (
          <div className="rounded-2xl border border-app-error/30 bg-red-50 p-6 text-center">
            <AlertCircle className="mx-auto h-7 w-7 text-app-error" aria-hidden="true" />
            <h1 className="mt-2.5 text-lg font-bold text-app-text">
              ফলাফল পাওয়া যায়নি
            </h1>
            <p className="mt-1 text-sm text-app-error">{errorMessage}</p>
            <button
              type="button"
              onClick={loadResult}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-sm font-semibold text-white"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>আবার চেষ্টা করুন</span>
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <ExamResultSummary result={result} />

            {(result.retake_allowed || result.incorrect_count > 0 || result.unanswered_count > 0) ? (
              <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-app-border bg-app-surface p-4">
                {result.retake_allowed ? (
                  <button
                    type="button"
                    disabled={isRetaking}
                    onClick={handleRetake}
                    className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-brand-maroon px-4 py-2 text-sm font-semibold text-white hover:bg-brand-maroon/90 disabled:opacity-60"
                  >
                    {isRetaking ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>আবার পরীক্ষা দিন</span>
                  </button>
                ) : null}

                {result.incorrect_count > 0 || result.unanswered_count > 0 ? (
                  <Link
                    to="/mistake-vault"
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-brand-maroon/30 bg-brand-cream/65 px-4 py-2 text-sm font-semibold text-brand-maroon hover:bg-brand-cream"
                  >
                    <BookmarkX className="h-4 w-4" aria-hidden="true" />
                    <span>ভুলের খাতায় অনুশীলন করুন</span>
                  </Link>
                ) : null}

                {retakeError ? (
                  <p role="alert" className="w-full text-center text-xs font-medium text-app-error sm:text-sm">
                    {retakeError}
                  </p>
                ) : null}
              </div>
            ) : null}

            <SubjectPerformance items={result.subject_breakdown} />
            <TopicPerformance items={result.topic_breakdown} />
            <ExamQuestionReview questions={result.questions} />
          </div>
        )}
      </div>
    </PublicLayout>
  )
}
