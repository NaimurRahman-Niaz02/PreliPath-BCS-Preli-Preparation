import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, ArrowLeft, ArrowRight, RefreshCw } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import PublicLayout from '../components/layout/PublicLayout'
import MistakeVaultAnswerFeedback from '../components/mistake-vault/MistakeVaultAnswerFeedback'
import MistakeVaultRetryQuestion from '../components/mistake-vault/MistakeVaultRetryQuestion'
import MistakeVaultReviewHistory from '../components/mistake-vault/MistakeVaultReviewHistory'
import {
  getMistakeVaultItemDetail,
  getMistakeVaultItems,
  submitMistakeVaultReview,
} from '../services/api/mistakeVaultService'
import { toBanglaDigits } from '../utils/examFormat'

function newAttemptKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `mv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export default function MistakeVaultItemPage() {
  const { itemId } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const isQueueMode = searchParams.get('mode') === 'queue'

  const [item, setItem] = useState(null)
  const [reviews, setReviews] = useState([])
  const [queueIds, setQueueIds] = useState([])

  const [selectedOption, setSelectedOption] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [pageError, setPageError] = useState('')
  const [submitError, setSubmitError] = useState('')

  const attemptKeyRef = useRef(newAttemptKey())

  const loadItem = useCallback(async () => {
    if (!itemId) return
    setIsLoading(true)
    setPageError('')
    setSubmitError('')
    setSelectedOption(null)
    setFeedback(null)
    attemptKeyRef.current = newAttemptKey()

    try {
      const data = await getMistakeVaultItemDetail(itemId)
      setItem(data.item)
      setReviews(Array.isArray(data.reviews) ? data.reviews : [])
    } catch (error) {
      setPageError(error?.message || 'ভুলের খাতার প্রশ্নটি লোড করা যায়নি।')
      setItem(null)
    } finally {
      setIsLoading(false)
    }
  }, [itemId])

  useEffect(() => {
    loadItem()
  }, [loadItem])

  useEffect(() => {
    if (!isQueueMode) {
      setQueueIds([])
      return undefined
    }
    let active = true
    getMistakeVaultItems({ status: 'active', page: 1, pageSize: 20 })
      .then((data) => {
        if (!active) return
        const ids = (data?.items || []).map((entry) => entry.id)
        if (itemId && !ids.includes(itemId)) {
          ids.unshift(itemId)
        }
        setQueueIds(ids)
      })
      .catch(() => {
        if (active) setQueueIds(itemId ? [itemId] : [])
      })
    return () => {
      active = false
    }
  }, [isQueueMode, itemId])

  const submitReview = async (answerOrNull) => {
    if (!itemId || isSubmitting) return
    setIsSubmitting(true)
    setSubmitError('')

    try {
      const result = await submitMistakeVaultReview(itemId, {
        selectedAnswer: answerOrNull,
        idempotencyKey: attemptKeyRef.current,
      })
      setFeedback(result)

      // Update displayed item state & prepend newest review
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
      setReviews((prev) => {
        if (prev.some((r) => r.id === result.review_id)) return prev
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
      setSubmitError(error?.message || 'উত্তর জমা দেওয়া যায়নি। আবার চেষ্টা করুন।')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleStartAnotherRetry = () => {
    attemptKeyRef.current = newAttemptKey()
    setSelectedOption(null)
    setFeedback(null)
    setSubmitError('')
  }

  const currentQueueIdx = isQueueMode ? queueIds.indexOf(itemId) : -1
  const prevQueueId = currentQueueIdx > 0 ? queueIds[currentQueueIdx - 1] : null
  const nextQueueId =
    currentQueueIdx >= 0 && currentQueueIdx < queueIds.length - 1
      ? queueIds[currentQueueIdx + 1]
      : null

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

          {isQueueMode && queueIds.length > 0 && currentQueueIdx >= 0 ? (
            <span className="rounded-lg border border-brand-maroon/25 bg-brand-cream/60 px-3 py-1 text-xs font-bold text-brand-maroon">
              অনুশীলন সারি: {toBanglaDigits(currentQueueIdx + 1)} /{' '}
              {toBanglaDigits(queueIds.length)}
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
              hasSubmittedCurrent={Boolean(feedback)}
              submitError={submitError}
              onSelectOption={setSelectedOption}
              onSubmitAnswer={() => submitReview(selectedOption)}
              onSkipQuestion={() => submitReview(null)}
              onGoBack={() => navigate('/mistake-vault')}
            />

            <MistakeVaultAnswerFeedback
              feedback={feedback}
              questionIsActive={item.question_is_active}
              onStartAnotherRetry={handleStartAnotherRetry}
            />

            {isQueueMode && (prevQueueId || nextQueueId) ? (
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-app-border bg-app-surface px-4 py-3">
                <button
                  type="button"
                  disabled={!prevQueueId}
                  onClick={() =>
                    prevQueueId && navigate(`/mistake-vault/${prevQueueId}?mode=queue`)
                  }
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-app-border bg-app-bg px-4 py-2 text-xs font-semibold text-app-text disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>পূর্ববর্তী প্রশ্ন</span>
                </button>

                {nextQueueId ? (
                  <button
                    type="button"
                    onClick={() => navigate(`/mistake-vault/${nextQueueId}?mode=queue`)}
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
                    <span>অনুশীলন শেষ করুন</span>
                  </Link>
                )}
              </div>
            ) : null}

            <MistakeVaultReviewHistory reviews={reviews} defaultExpanded={false} />
          </div>
        )}
      </div>
    </PublicLayout>
  )
}
