import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import ExamHeader from '../components/exams/ExamHeader'
import ExamPagination from '../components/exams/ExamPagination'
import ExamProgress from '../components/exams/ExamProgress'
import ExamQuestionCard from '../components/exams/ExamQuestionCard'
import ExamQuestionPalette from '../components/exams/ExamQuestionPalette'
import SubmitConfirmation from '../components/exams/SubmitConfirmation'
import {
  getExamAttempt,
  getExamAttemptQuestions,
  saveAttemptAnswer,
  submitExamAttempt,
  toggleAttemptReview,
} from '../services/api/examService'
import { computeServerOffsetMs, toBanglaDigits } from '../utils/examFormat'

export default function ExamAttemptPage() {
  const { attemptId } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const rawPage = Number.parseInt(searchParams.get('page') || '1', 10)
  const currentPage = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1

  const [attempt, setAttempt] = useState(null)
  const [questions, setQuestions] = useState([])
  const [pagination, setPagination] = useState(null)
  const [rangeStart, setRangeStart] = useState(0)
  const [rangeEnd, setRangeEnd] = useState(0)
  const [serverOffsetMs, setServerOffsetMs] = useState(0)

  const [isLoadingMeta, setIsLoadingMeta] = useState(true)
  const [isLoadingPage, setIsLoadingPage] = useState(true)
  const [fatalError, setFatalError] = useState('')

  const [paletteOpen, setPaletteOpen] = useState(false)
  const [pendingScrollPos, setPendingScrollPos] = useState(null)

  const [pendingSaveIds, setPendingSaveIds] = useState({})
  const [questionErrors, setQuestionErrors] = useState({})
  const [lastSelectedDrafts, setLastSelectedDrafts] = useState({})

  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isAutoExpiring, setIsAutoExpiring] = useState(false)
  const [submitError, setSubmitError] = useState('')

  const answerSeqRef = useRef({})
  const reviewSeqRef = useRef({})

  const pendingSavesCount = Object.values(pendingSaveIds).filter(Boolean).length

  useEffect(() => {
    if (pendingSavesCount <= 0) return undefined
    const handleBeforeUnload = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [pendingSavesCount])

  const loadMetadata = useCallback(async () => {
    if (!attemptId) return null
    try {
      const meta = await getExamAttempt(attemptId)
      if (meta.status === 'submitted' || meta.status === 'auto_submitted') {
        navigate(`/exam-attempts/${attemptId}/result`, { replace: true })
        return null
      }
      setAttempt(meta)
      setServerOffsetMs(computeServerOffsetMs(meta.server_now))
      return meta
    } catch (error) {
      setFatalError(error?.message || 'পরীক্ষার তথ্য লোড করা যায়নি।')
      return null
    } finally {
      setIsLoadingMeta(false)
    }
  }, [attemptId, navigate])

  const loadQuestionsPage = useCallback(
    async (pageNumber) => {
      if (!attemptId) return
      setIsLoadingPage(true)
      try {
        const data = await getExamAttemptQuestions(attemptId, {
          page: pageNumber,
          pageSize: 10,
        })
        setQuestions(Array.isArray(data?.questions) ? data.questions : [])
        setPagination(data?.pagination || null)
        setRangeStart(data?.range_start || 0)
        setRangeEnd(data?.range_end || 0)
      } catch (error) {
        if (error?.code === 'attempt_already_submitted' || error?.code === 'attempt_expired') {
          navigate(`/exam-attempts/${attemptId}/result`, { replace: true })
          return
        }
        setFatalError(error?.message || 'প্রশ্নপত্র লোড করা যায়নি।')
      } finally {
        setIsLoadingPage(false)
      }
    },
    [attemptId, navigate]
  )

  useEffect(() => {
    loadMetadata()
  }, [loadMetadata])

  useEffect(() => {
    loadQuestionsPage(currentPage)
  }, [currentPage, loadQuestionsPage])

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadMetadata()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [loadMetadata])

  useEffect(() => {
    if (!pendingScrollPos || isLoadingPage) return
    const targetEl = document.getElementById(`exam-q-${pendingScrollPos}`)
    if (targetEl && typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setPendingScrollPos(null)
    }
  }, [isLoadingPage, pendingScrollPos, questions])

  const handleSelectOrDeselect = async (questionId, nextAnswer) => {
    if (isSubmitting || isAutoExpiring) return

    const nextSeq = (answerSeqRef.current[questionId] || 0) + 1
    answerSeqRef.current[questionId] = nextSeq

    setLastSelectedDrafts((prev) => ({ ...prev, [questionId]: nextAnswer }))
    setQuestionErrors((prev) => ({ ...prev, [questionId]: '' }))
    setPendingSaveIds((prev) => ({ ...prev, [questionId]: true }))

    // Optimistic update on active page list and palette
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId ? { ...q, selected_answer: nextAnswer } : q
      )
    )
    setAttempt((prev) => {
      if (!prev) return prev
      const nextPalette = (prev.palette || []).map((item) =>
        item.id === questionId
          ? { ...item, is_answered: nextAnswer !== null }
          : item
      )
      const answeredCount = nextPalette.filter((p) => p.is_answered).length
      return {
        ...prev,
        palette: nextPalette,
        answered_count: answeredCount,
        unanswered_count: Math.max(0, nextPalette.length - answeredCount),
      }
    })

    try {
      const saved = await saveAttemptAnswer(attemptId, questionId, nextAnswer)
      if (answerSeqRef.current[questionId] !== nextSeq) {
        return
      }
      setAttempt((prev) =>
        prev
          ? {
              ...prev,
              answered_count: saved.answered_count,
              unanswered_count: saved.unanswered_count,
              marked_for_review_count: saved.marked_for_review_count,
            }
          : prev
      )
    } catch (error) {
      if (error?.code === 'attempt_expired' || error?.code === 'attempt_already_submitted') {
        navigate(`/exam-attempts/${attemptId}/result`, { replace: true })
        return
      }
      if (answerSeqRef.current[questionId] === nextSeq) {
        setQuestionErrors((prev) => ({
          ...prev,
          [questionId]: error?.message || 'উত্তর সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।',
        }))
      }
    } finally {
      if (answerSeqRef.current[questionId] === nextSeq) {
        setPendingSaveIds((prev) => ({ ...prev, [questionId]: false }))
      }
    }
  }

  const handleRetrySave = (questionId) => {
    const draft =
      questionId in lastSelectedDrafts
        ? lastSelectedDrafts[questionId]
        : questions.find((q) => q.id === questionId)?.selected_answer ?? null
    handleSelectOrDeselect(questionId, draft)
  }

  const handleToggleReview = async (questionId, nextMarked) => {
    if (isSubmitting || isAutoExpiring) return
    const nextSeq = (reviewSeqRef.current[questionId] || 0) + 1
    reviewSeqRef.current[questionId] = nextSeq

    setQuestionErrors((prev) => ({ ...prev, [questionId]: '' }))
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId ? { ...q, marked_for_review: nextMarked } : q
      )
    )
    setAttempt((prev) => {
      if (!prev) return prev
      const nextPalette = (prev.palette || []).map((item) =>
        item.id === questionId ? { ...item, marked_for_review: nextMarked } : item
      )
      return {
        ...prev,
        palette: nextPalette,
        marked_for_review_count: nextPalette.filter((p) => p.marked_for_review).length,
      }
    })

    try {
      const saved = await toggleAttemptReview(attemptId, questionId, nextMarked)
      if (reviewSeqRef.current[questionId] !== nextSeq) {
        return
      }
      setAttempt((prev) =>
        prev
          ? {
              ...prev,
              marked_for_review_count: saved.marked_for_review_count,
            }
          : prev
      )
    } catch (error) {
      if (error?.code === 'attempt_expired' || error?.code === 'attempt_already_submitted') {
        navigate(`/exam-attempts/${attemptId}/result`, { replace: true })
        return
      }
      if (reviewSeqRef.current[questionId] === nextSeq) {
        setQuestionErrors((prev) => ({
          ...prev,
          [questionId]: error?.message || 'রিভিউ চিহ্ন আপডেট করা যায়নি।',
        }))
      }
    }
  }

  const handlePageChange = (nextPage) => {
    if (!pagination || nextPage < 1 || nextPage > pagination.total_pages) return
    setSearchParams(nextPage > 1 ? { page: String(nextPage) } : {})
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleSelectPalettePosition = (position) => {
    const targetPage = Math.ceil(position / (attempt?.page_size || 10))
    setPendingScrollPos(position)
    setPaletteOpen(false)
    if (targetPage !== currentPage) {
      setSearchParams(targetPage > 1 ? { page: String(targetPage) } : {})
    } else {
      const el = document.getElementById(`exam-q-${position}`)
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        setPendingScrollPos(null)
      }
    }
  }

  const handleConfirmSubmit = async () => {
    setSubmitError('')
    setIsSubmitting(true)
    try {
      await submitExamAttempt(attemptId)
      navigate(`/exam-attempts/${attemptId}/result`, { replace: true })
    } catch (error) {
      setSubmitError(error?.message || 'পরীক্ষা জমা দেওয়া যায়নি। আবার চেষ্টা করুন।')
      setIsSubmitting(false)
    }
  }

  const handleTimerExpire = useCallback(async () => {
    setIsAutoExpiring(true)
    try {
      await submitExamAttempt(attemptId)
      navigate(`/exam-attempts/${attemptId}/result`, { replace: true })
    } catch {
      await loadMetadata()
    }
  }, [attemptId, loadMetadata, navigate])

  const syncErrorExists = Object.values(questionErrors).some(Boolean)

  if (fatalError && !attempt) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app-bg p-4">
        <div className="w-full max-w-md rounded-2xl border border-app-error/30 bg-red-50 p-6 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-app-error" aria-hidden="true" />
          <h1 className="mt-3 text-lg font-bold text-app-text">
            পরীক্ষা লোড করা যায়নি
          </h1>
          <p className="mt-1 text-sm text-app-error">{fatalError}</p>
          <div className="mt-4 flex justify-center gap-2.5">
            <Link
              to="/exams"
              className="rounded-xl bg-brand-forest px-4 py-2 text-sm font-semibold text-white"
            >
              পরীক্ষা তালিকায় ফিরুন
            </Link>
            <button
              type="button"
              onClick={() => {
                setFatalError('')
                setIsLoadingMeta(true)
                loadMetadata()
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-app-border bg-white px-4 py-2 text-sm font-semibold text-app-text"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>আবার চেষ্টা</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-app-bg text-app-text">
      <ExamHeader
        attempt={attempt}
        serverOffsetMs={serverOffsetMs}
        answeredCount={attempt?.answered_count || 0}
        totalCount={attempt?.actual_question_count || 0}
        pendingSavesCount={pendingSavesCount}
        syncError={syncErrorExists ? 'error' : ''}
        isSubmitting={isSubmitting || isAutoExpiring}
        onExpire={handleTimerExpire}
        onOpenSubmitModal={() => setIsSubmitModalOpen(true)}
      />

      {isAutoExpiring ? (
        <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
          <div className="flex items-center gap-2 rounded-xl border border-brand-maroon/35 bg-brand-cream px-4 py-3 text-sm font-semibold text-brand-maroon">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            <span>নির্ধারিত সময় শেষ! আপনার উত্তরপত্র স্বয়ংক্রিয়ভাবে জমা হচ্ছে...</span>
          </div>
        </div>
      ) : null}

      <main className="mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-6">
        <div className="mb-4 space-y-3">
          <ExamProgress
            answeredCount={attempt?.answered_count || 0}
            unansweredCount={attempt?.unanswered_count || 0}
            markedCount={attempt?.marked_for_review_count || 0}
            paletteOpen={paletteOpen}
            onTogglePalette={() => setPaletteOpen((prev) => !prev)}
          />

          {paletteOpen && attempt ? (
            <div className="lg:hidden">
              <ExamQuestionPalette
                palette={attempt.palette}
                currentPage={currentPage}
                pageSize={attempt.page_size}
                onSelectPosition={handleSelectPalettePosition}
              />
            </div>
          ) : null}
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_270px]">
          <div className="space-y-4">
            {attempt && pagination ? (
              <div className="flex items-center justify-between text-xs font-semibold text-app-muted sm:text-sm">
                <span>
                  প্রশ্ন {toBanglaDigits(rangeStart)}–{toBanglaDigits(rangeEnd)} / মোট{' '}
                  {toBanglaDigits(attempt.actual_question_count)}টি
                </span>
                <span>
                  পেজ {toBanglaDigits(pagination.page)} / {toBanglaDigits(pagination.total_pages)}
                </span>
              </div>
            ) : null}

            {isLoadingMeta || isLoadingPage ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-52 animate-pulse rounded-xl border border-app-border bg-app-surface p-5"
                  />
                ))}
              </div>
            ) : (
              <div className="space-y-3.5">
                {questions.map((question) => (
                  <ExamQuestionCard
                    key={question.id}
                    question={question}
                    disabled={isSubmitting || isAutoExpiring}
                    saveError={questionErrors[question.id] || ''}
                    onSelectOrDeselect={handleSelectOrDeselect}
                    onToggleReview={handleToggleReview}
                    onRetrySave={handleRetrySave}
                  />
                ))}
              </div>
            )}

            <ExamPagination pagination={pagination} onPageChange={handlePageChange} />

            <div className="flex justify-end pt-2">
              <button
                type="button"
                disabled={isSubmitting || isAutoExpiring}
                onClick={() => setIsSubmitModalOpen(true)}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-brand-maroon px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-maroon/90 disabled:opacity-60 sm:w-auto"
              >
                পরীক্ষা জমা দিন
              </button>
            </div>
          </div>

          <div className="hidden lg:block">
            <div className="sticky top-20">
              {attempt ? (
                <ExamQuestionPalette
                  palette={attempt.palette}
                  currentPage={currentPage}
                  pageSize={attempt.page_size}
                  onSelectPosition={handleSelectPalettePosition}
                />
              ) : null}
            </div>
          </div>
        </div>
      </main>

      <SubmitConfirmation
        isOpen={isSubmitModalOpen}
        totalQuestions={attempt?.actual_question_count || 0}
        answeredCount={attempt?.answered_count || 0}
        unansweredCount={attempt?.unanswered_count || 0}
        markedCount={attempt?.marked_for_review_count || 0}
        isSubmitting={isSubmitting}
        submitError={submitError}
        onCancel={() => {
          if (!isSubmitting) {
            setSubmitError('')
            setIsSubmitModalOpen(false)
          }
        }}
        onConfirm={handleConfirmSubmit}
      />
    </div>
  )
}
