import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, ArrowLeft, ArrowRight, RefreshCw } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import PublicLayout from '../components/layout/PublicLayout'
import MistakeVaultAnswerFeedback from '../components/mistake-vault/MistakeVaultAnswerFeedback'
import MistakeVaultRetryQuestion from '../components/mistake-vault/MistakeVaultRetryQuestion'
import MistakeVaultReviewHistory from '../components/mistake-vault/MistakeVaultReviewHistory'
import { useAuth } from '../hooks/useAuth'
import { generateQuestionExplanation } from '../services/api/aiService'
import {
  getMistakeVaultItemDetail,
  getMistakeVaultReviews,
  submitMistakeVaultReview,
  updateMistakeVaultStatus,
} from '../services/api/mistakeVaultService'
import { mapAIExplanationError } from '../utils/aiErrorFormat'
import { toBanglaDigits } from '../utils/examFormat'
import {
  clearPendingRetryAttempt,
  getOrCreatePendingRetryKey,
  getPendingRetryAttempt,
} from '../utils/mistakeVaultStorage'

export default function MistakeVaultItemPage() {
  const { itemId } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user } = useAuth()
  const userId = user?.id || null

  const isQueueMode = searchParams.get('mode') === 'queue'
  const queueQuery = searchParams.get('q') || ''
  const queueSubjectId = searchParams.get('subject_id') || ''
  const queueTopicId = searchParams.get('topic_id') || ''
  const queueSort = searchParams.get('sort') || 'recently_attempted'

  const [item, setItem] = useState(null)
  const [queue, setQueue] = useState(null)

  const [reviews, setReviews] = useState([])
  const [reviewsPagination, setReviewsPagination] = useState(null)
  const [isLoadingMoreReviews, setIsLoadingMoreReviews] = useState(false)
  const [reviewsLoadError, setReviewsLoadError] = useState('')

  const [selectedOption, setSelectedOption] = useState(null)
  const [hasPendingNotice, setHasPendingNotice] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isRestoring, setIsRestoring] = useState(false)
  const [pageError, setPageError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [aiState, setAiState] = useState({
    status: 'idle',
    data: null,
    errorMessage: '',
    expanded: true,
  })
  const aiInFlightRef = useRef(false)

  const buildQueueItemUrl = useCallback(
    (targetId) => {
      const nextParams = new URLSearchParams({ mode: 'queue' })
      if (queueQuery) nextParams.set('q', queueQuery)
      if (queueSubjectId) nextParams.set('subject_id', queueSubjectId)
      if (queueTopicId) nextParams.set('topic_id', queueTopicId)
      if (queueSort) nextParams.set('sort', queueSort)
      return `/mistake-vault/${targetId}?${nextParams.toString()}`
    },
    [queueQuery, queueSort, queueSubjectId, queueTopicId]
  )

  const loadItem = useCallback(async () => {
    if (!itemId) return
    setIsLoading(true)
    setPageError('')
    setSubmitError('')
    setReviewsLoadError('')
    setFeedback(null)
    setAiState({ status: 'idle', data: null, errorMessage: '', expanded: true })
    aiInFlightRef.current = false

    const pending = getPendingRetryAttempt(userId, itemId)
    if (pending) {
      setSelectedOption(pending.selectedAnswer)
      setHasPendingNotice(true)
    } else {
      setSelectedOption(null)
      setHasPendingNotice(false)
    }

    try {
      const data = await getMistakeVaultItemDetail(itemId, {
        includeQueue: isQueueMode,
        q: queueQuery,
        subjectId: queueSubjectId,
        topicId: queueTopicId,
        sort: queueSort,
      })
      setItem(data.item)
      setReviews(Array.isArray(data.reviews) ? data.reviews : [])
      setReviewsPagination(data.reviews_pagination || null)
      setQueue(data.queue || null)
    } catch (error) {
      setPageError(error?.message || 'ভুলের খাতার প্রশ্নটি লোড করা যায়নি।')
      setItem(null)
    } finally {
      setIsLoading(false)
    }
  }, [isQueueMode, itemId, queueQuery, queueSort, queueSubjectId, queueTopicId, userId])

  useEffect(() => {
    loadItem()
  }, [loadItem])

  const submitReview = async (answerOrNull) => {
    if (!itemId || isSubmitting) return
    setIsSubmitting(true)
    setSubmitError('')

    const idempotencyKey = getOrCreatePendingRetryKey(
      userId,
      itemId,
      answerOrNull
    )

    try {
      const result = await submitMistakeVaultReview(itemId, {
        selectedAnswer: answerOrNull,
        idempotencyKey,
      })
      clearPendingRetryAttempt(userId, itemId)
      setHasPendingNotice(false)
      setFeedback(result)

      const wasActive = item?.status === 'active'
      const becameInactiveInQueue = wasActive && result.status !== 'active'

      setItem((prev) =>
        prev
          ? {
              ...prev,
              status: result.status,
              wrong_count: result.wrong_count,
              skipped_count: result.skipped_count,
              consecutive_correct: result.consecutive_correct,
              mastery_threshold: result.mastery_threshold,
              last_attempted_at: result.last_attempted_at,
              last_reviewed_at: result.last_reviewed_at,
              mastered_at: result.mastered_at,
            }
          : prev
      )

      if (isQueueMode && becameInactiveInQueue) {
        setQueue((prev) =>
          prev
            ? {
                ...prev,
                total_active: Math.max(0, (prev.total_active || 1) - 1),
              }
            : prev
        )
      }

      setReviews((prev) => {
        if (prev.some((r) => r.id === result.review_id)) return prev
        setReviewsPagination((pg) =>
          pg ? { ...pg, total_items: (pg.total_items || 0) + 1 } : pg
        )
        return [
          {
            id: result.review_id,
            vault_item_id: result.item_id,
            selected_answer: result.selected_answer,
            result_status: result.result_status,
            reviewed_at: result.reviewed_at,
          },
          ...prev,
        ]
      })
    } catch (error) {
      const status = error?.status
      // Clear pending key only when the server returned a definitive terminal rejection (4xx),
      // while preserving it on network errors or 5xx timeouts so a refresh/retry reuses the exact key.
      if (status && status >= 400 && status < 500) {
        clearPendingRetryAttempt(userId, itemId)
        setHasPendingNotice(false)
      }
      setSubmitError(error?.message || 'উত্তর জমা দেওয়া যায়নি। আবার চেষ্টা করুন।')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleLoadMoreReviews = async () => {
    if (!itemId || !reviewsPagination?.has_next || isLoadingMoreReviews) return
    setIsLoadingMoreReviews(true)
    setReviewsLoadError('')
    const nextPage = (reviewsPagination.page || 1) + 1

    try {
      const data = await getMistakeVaultReviews(itemId, {
        page: nextPage,
        pageSize: reviewsPagination.page_size || 10,
      })
      const incoming = Array.isArray(data?.reviews) ? data.reviews : []
      setReviews((prev) => {
        const seen = new Set(prev.map((entry) => entry.id))
        const uniqueIncoming = incoming.filter((entry) => !seen.has(entry.id))
        return [...prev, ...uniqueIncoming]
      })
      setReviewsPagination(data?.pagination || null)
    } catch (error) {
      setReviewsLoadError(
        error?.message || 'আরও ইতিহাস লোড করা যায়নি। আবার চেষ্টা করুন।'
      )
    } finally {
      setIsLoadingMoreReviews(false)
    }
  }

  const handleRestoreArchivedItem = async () => {
    if (!itemId || isRestoring) return
    setIsRestoring(true)
    setSubmitError('')
    try {
      const updated = await updateMistakeVaultStatus(itemId, 'active')
      if (updated?.item) {
        setItem(updated.item)
      }
    } catch (error) {
      setSubmitError(error?.message || 'প্রশ্নটি পুনরায় সক্রিয় করা যায়নি।')
    } finally {
      setIsRestoring(false)
    }
  }

  const handleStartAnotherRetry = () => {
    clearPendingRetryAttempt(userId, itemId)
    setHasPendingNotice(false)
    setSelectedOption(null)
    setFeedback(null)
    setSubmitError('')
    setAiState({ status: 'idle', data: null, errorMessage: '', expanded: true })
    aiInFlightRef.current = false
  }

  const handleRequestMistakeVaultAI = async () => {
    if (!item?.id || !feedback?.review_id || aiInFlightRef.current) {
      return
    }
    aiInFlightRef.current = true
    setAiState({
      status: 'loading',
      data: null,
      errorMessage: '',
      expanded: true,
    })

    try {
      const response = await generateQuestionExplanation({
        source: 'mistake_vault',
        vault_item_id: item.id,
        review_id: feedback.review_id,
        language: 'bn',
      })
      setAiState({
        status: 'success',
        data: response,
        errorMessage: '',
        expanded: true,
      })
    } catch (error) {
      const mapped = mapAIExplanationError(error)
      setAiState({
        status: mapped.status,
        data: null,
        errorMessage: mapped.message,
        expanded: true,
      })
    } finally {
      aiInFlightRef.current = false
    }
  }

  const handleToggleMistakeVaultAI = () => {
    setAiState((prev) => ({
      ...prev,
      expanded: prev.expanded === false,
    }))
  }

  const prevQueueId = queue?.prev_item_id || null
  const nextQueueId = queue?.next_item_id || null

  return (
    <PublicLayout>
      <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/mistake-vault"
            className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-3 py-1.5 text-xs font-semibold text-app-text hover:border-brand-forest hover:text-brand-forest sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>ভুলের খাতায় ফিরুন</span>
          </Link>

          {isQueueMode && queue ? (
            <span className="rounded-lg border border-brand-maroon/25 bg-brand-cream/60 px-3 py-1 text-xs font-bold text-brand-maroon">
              {queue.position
                ? `অনুশীলন সারি: ${toBanglaDigits(queue.position)} / ${toBanglaDigits(queue.total_active)}`
                : `বাকি চলমান প্রশ্ন: ${toBanglaDigits(queue.total_active)}টি`}
            </span>
          ) : null}
        </div>

        {isLoading ? (
          <div className="space-y-4">
            <div className="h-64 animate-pulse rounded-2xl border border-app-border bg-app-surface p-6" />
            <div className="h-24 animate-pulse rounded-2xl border border-app-border bg-app-surface p-5" />
          </div>
        ) : pageError || !item ? (
          <div className="rounded-2xl border border-app-error/30 bg-red-50 p-6 text-center">
            <AlertCircle className="mx-auto h-7 w-7 text-app-error" aria-hidden="true" />
            <h1 className="mt-2.5 text-lg font-bold text-app-text">
              প্রশ্নটি লোড করা যায়নি
            </h1>
            <p className="mt-1 text-sm text-app-error">{pageError}</p>
            <button
              type="button"
              onClick={loadItem}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-sm font-semibold text-white"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>আবার চেষ্টা করুন</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <MistakeVaultRetryQuestion
              item={item}
              selectedOption={selectedOption}
              isSubmitting={isSubmitting}
              isRestoring={isRestoring}
              hasSubmittedCurrent={Boolean(feedback)}
              submitError={submitError}
              hasPendingNotice={hasPendingNotice}
              onSelectOption={setSelectedOption}
              onSubmitAnswer={() => submitReview(selectedOption)}
              onSkipQuestion={() => submitReview(null)}
              onRestoreItem={handleRestoreArchivedItem}
              onGoBack={() => navigate('/mistake-vault')}
            />

            <MistakeVaultAnswerFeedback
              feedback={feedback}
              questionIsActive={item.question_is_active}
              onStartAnotherRetry={handleStartAnotherRetry}
              aiState={aiState}
              onRequestAI={handleRequestMistakeVaultAI}
              onToggleAI={handleToggleMistakeVaultAI}
            />

            {isQueueMode && queue ? (
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-app-border bg-app-surface px-4 py-3">
                <button
                  type="button"
                  disabled={!prevQueueId}
                  onClick={() =>
                    prevQueueId && navigate(buildQueueItemUrl(prevQueueId))
                  }
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-app-border bg-app-bg px-4 py-2 text-xs font-semibold text-app-text disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>পূর্ববর্তী প্রশ্ন</span>
                </button>

                {nextQueueId ? (
                  <button
                    type="button"
                    onClick={() => navigate(buildQueueItemUrl(nextQueueId))}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white hover:bg-brand-forest/90 sm:text-sm"
                  >
                    <span>পরবর্তী প্রশ্নে যান</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : (
                  <Link
                    to="/mistake-vault"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-maroon px-4 py-2 text-xs font-semibold text-white sm:text-sm"
                  >
                    <span>সারি সম্পন্ন — ভুলের খাতায় ফিরুন</span>
                  </Link>
                )}
              </div>
            ) : null}

            <MistakeVaultReviewHistory
              reviews={reviews}
              totalCount={reviewsPagination?.total_items ?? reviews.length}
              hasMore={Boolean(reviewsPagination?.has_next)}
              isLoadingMore={isLoadingMoreReviews}
              loadError={reviewsLoadError}
              onLoadMore={handleLoadMoreReviews}
              defaultExpanded={false}
            />
          </div>
        )}
      </div>
    </PublicLayout>
  )
}
