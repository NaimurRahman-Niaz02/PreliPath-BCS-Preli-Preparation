import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, BookmarkCheck, RefreshCw } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import PublicLayout from '../components/layout/PublicLayout'
import MistakeVaultAnswerFeedback from '../components/mistake-vault/MistakeVaultAnswerFeedback'
import MistakeVaultPagination from '../components/mistake-vault/MistakeVaultPagination'
import MistakeVaultRetryQuestion from '../components/mistake-vault/MistakeVaultRetryQuestion'
import { useAuth } from '../hooks/useAuth'
import { generateQuestionExplanation } from '../services/api/aiService'
import {
  getMistakeVaultItems,
  submitMistakeVaultReview,
  updateMistakeVaultStatus,
} from '../services/api/mistakeVaultService'
import { mapAIExplanationError } from '../utils/aiErrorFormat'
import {
  clearPendingRetryAttempt,
  getOrCreatePendingRetryKey,
  getPendingRetryAttempt,
} from '../utils/mistakeVaultStorage'

export default function MistakeVaultPracticePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()
  const userId = user?.id || null

  const activeQuery = searchParams.get('q') || ''
  const selectedSubjectId = searchParams.get('subject_id') || ''
  const selectedSort = searchParams.get('sort') || 'recently_attempted'
  const rawPage = Number.parseInt(searchParams.get('page') || '1', 10)
  const currentPage = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1

  const [items, setItems] = useState([])
  const [pagination, setPagination] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [pageError, setPageError] = useState('')

  const [selectedOptions, setSelectedOptions] = useState({})
  const [hasPendingNotices, setHasPendingNotices] = useState({})
  const [submittingMap, setSubmittingMap] = useState({})
  const [restoringMap, setRestoringMap] = useState({})
  const [submitErrors, setSubmitErrors] = useState({})
  const [feedbacks, setFeedbacks] = useState({})
  const [aiStates, setAiStates] = useState({})
  const aiInFlightRef = useRef({})

  const loadPracticePage = useCallback(async () => {
    setIsLoading(true)
    setPageError('')
    setFeedbacks({})
    setSubmitErrors({})
    setAiStates({})
    aiInFlightRef.current = {}

    try {
      const data = await getMistakeVaultItems({
        status: 'active',
        q: activeQuery,
        subjectId: selectedSubjectId,
        sort: selectedSort,
        page: currentPage,
        pageSize: 10,
      })
      const loadedItems = Array.isArray(data?.items) ? data.items : []
      setItems(loadedItems)
      setPagination(data?.pagination || null)

      const nextSelected = {}
      const nextPending = {}
      loadedItems.forEach((entry) => {
        const pending = getPendingRetryAttempt(userId, entry.id)
        if (pending) {
          nextSelected[entry.id] = pending.selectedAnswer
          nextPending[entry.id] = true
        }
      })
      setSelectedOptions(nextSelected)
      setHasPendingNotices(nextPending)
    } catch (error) {
      setPageError(error?.message || 'ভুলের প্রশ্নগুলো লোড করা যায়নি।')
      setItems([])
    } finally {
      setIsLoading(false)
    }
  }, [activeQuery, currentPage, selectedSort, selectedSubjectId, userId])

  useEffect(() => {
    loadPracticePage()
  }, [loadPracticePage])

  const submitReview = async (targetItem, answerOrNull) => {
    const itemId = targetItem.id
    if (!itemId || submittingMap[itemId]) return

    setSubmittingMap((prev) => ({ ...prev, [itemId]: true }))
    setSubmitErrors((prev) => ({ ...prev, [itemId]: '' }))

    const idempotencyKey = getOrCreatePendingRetryKey(userId, itemId, answerOrNull)

    try {
      const result = await submitMistakeVaultReview(itemId, {
        selectedAnswer: answerOrNull,
        idempotencyKey,
      })
      clearPendingRetryAttempt(userId, itemId)
      setHasPendingNotices((prev) => ({ ...prev, [itemId]: false }))
      setFeedbacks((prev) => ({ ...prev, [itemId]: result }))
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === itemId
            ? {
                ...entry,
                status: result.status,
                wrong_count: result.wrong_count,
                skipped_count: result.skipped_count,
                consecutive_correct: result.consecutive_correct,
                mastery_threshold: result.mastery_threshold,
                last_attempted_at: result.last_attempted_at,
                last_reviewed_at: result.last_reviewed_at,
                mastered_at: result.mastered_at,
              }
            : entry
        )
      )
    } catch (error) {
      const status = error?.status
      if (status && status >= 400 && status < 500) {
        clearPendingRetryAttempt(userId, itemId)
        setHasPendingNotices((prev) => ({ ...prev, [itemId]: false }))
      }
      setSubmitErrors((prev) => ({
        ...prev,
        [itemId]: error?.message || 'উত্তর জমা দেওয়া যায়নি। আবার চেষ্টা করুন।',
      }))
    } finally {
      setSubmittingMap((prev) => ({ ...prev, [itemId]: false }))
    }
  }

  const handleRestoreItem = async (itemId) => {
    if (!itemId || restoringMap[itemId]) return
    setRestoringMap((prev) => ({ ...prev, [itemId]: true }))
    setSubmitErrors((prev) => ({ ...prev, [itemId]: '' }))
    try {
      const updated = await updateMistakeVaultStatus(itemId, 'active')
      if (updated?.item) {
        setItems((prev) =>
          prev.map((entry) => (entry.id === itemId ? updated.item : entry))
        )
      }
    } catch (error) {
      setSubmitErrors((prev) => ({
        ...prev,
        [itemId]: error?.message || 'প্রশ্নটি পুনরায় সক্রিয় করা যায়নি।',
      }))
    } finally {
      setRestoringMap((prev) => ({ ...prev, [itemId]: false }))
    }
  }

  const handleStartAnotherRetry = (itemId) => {
    clearPendingRetryAttempt(userId, itemId)
    setHasPendingNotices((prev) => ({ ...prev, [itemId]: false }))
    setSelectedOptions((prev) => ({ ...prev, [itemId]: null }))
    setFeedbacks((prev) => ({ ...prev, [itemId]: null }))
    setSubmitErrors((prev) => ({ ...prev, [itemId]: '' }))
    setAiStates((prev) => ({
      ...prev,
      [itemId]: { status: 'idle', data: null, errorMessage: '', expanded: true },
    }))
    aiInFlightRef.current[itemId] = false
  }

  const handleRequestAI = async (targetItem) => {
    const itemId = targetItem.id
    const reviewId = feedbacks[itemId]?.review_id
    if (!itemId || !reviewId || aiInFlightRef.current[itemId]) return

    aiInFlightRef.current[itemId] = true
    setAiStates((prev) => ({
      ...prev,
      [itemId]: { status: 'loading', data: null, errorMessage: '', expanded: true },
    }))

    try {
      const response = await generateQuestionExplanation({
        source: 'mistake_vault',
        vault_item_id: itemId,
        review_id: reviewId,
        language: 'bn',
      })
      setAiStates((prev) => ({
        ...prev,
        [itemId]: { status: 'success', data: response, errorMessage: '', expanded: true },
      }))
    } catch (error) {
      const mapped = mapAIExplanationError(error)
      setAiStates((prev) => ({
        ...prev,
        [itemId]: {
          status: mapped.status,
          data: null,
          errorMessage: mapped.message,
          expanded: true,
        },
      }))
    } finally {
      aiInFlightRef.current[itemId] = false
    }
  }

  const handleToggleAI = (itemId) => {
    setAiStates((prev) => ({
      ...prev,
      [itemId]: {
        ...(prev[itemId] || { status: 'idle', data: null, errorMessage: '' }),
        expanded: prev[itemId]?.expanded === false,
      },
    }))
  }

  const handlePageChange = (nextPage) => {
    const next = new URLSearchParams(searchParams)
    if (nextPage > 1) next.set('page', String(nextPage))
    else next.delete('page')
    setSearchParams(next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <PublicLayout>
      <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        <header className="mb-5 text-center">
          <h1 className="text-2xl font-bold text-app-text sm:text-3xl">
            ভুলের প্রশ্ন অনুশীলন
          </h1>
        </header>

        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="h-56 animate-pulse rounded-2xl border border-app-border bg-app-surface p-6"
              />
            ))}
          </div>
        ) : pageError ? (
          <div className="rounded-2xl border border-app-error/30 bg-red-50 p-6 text-center">
            <AlertCircle className="mx-auto h-7 w-7 text-app-error" aria-hidden="true" />
            <h2 className="mt-2.5 text-lg font-bold text-app-text">
              প্রশ্নগুলো লোড করা যায়নি
            </h2>
            <p className="mt-1 text-sm text-app-error">{pageError}</p>
            <button
              type="button"
              onClick={loadPracticePage}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-sm font-semibold text-white"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>আবার চেষ্টা করুন</span>
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-app-border bg-app-surface p-8 text-center">
            <BookmarkCheck
              className="mx-auto h-9 w-9 text-brand-forest"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-lg font-bold text-app-text">
              অনুশীলনের জন্য কোনো চলমান ভুলের প্রশ্ন নেই।
            </h2>
            <div className="mt-5 flex justify-center">
              <Link
                to="/mistake-vault"
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white"
              >
                ভুলের খাতায় যান
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {items.map((item) => (
              <div key={item.id} className="space-y-3">
                <MistakeVaultRetryQuestion
                  item={item}
                  selectedOption={selectedOptions[item.id] || null}
                  isSubmitting={Boolean(submittingMap[item.id])}
                  isRestoring={Boolean(restoringMap[item.id])}
                  hasSubmittedCurrent={Boolean(feedbacks[item.id])}
                  submitError={submitErrors[item.id] || ''}
                  hasPendingNotice={Boolean(hasPendingNotices[item.id])}
                  onSelectOption={(optKey) =>
                    setSelectedOptions((prev) => ({ ...prev, [item.id]: optKey }))
                  }
                  onSubmitAnswer={() =>
                    submitReview(item, selectedOptions[item.id] || null)
                  }
                  onSkipQuestion={() => submitReview(item, null)}
                  onRestoreItem={() => handleRestoreItem(item.id)}
                />

                <MistakeVaultAnswerFeedback
                  feedback={feedbacks[item.id] || null}
                  questionIsActive={item.question_is_active}
                  onStartAnotherRetry={() => handleStartAnotherRetry(item.id)}
                  aiState={aiStates[item.id] || null}
                  onRequestAI={() => handleRequestAI(item)}
                  onToggleAI={() => handleToggleAI(item.id)}
                />
              </div>
            ))}

            <MistakeVaultPagination
              pagination={pagination}
              onPageChange={handlePageChange}
            />
          </div>
        )}
      </div>
    </PublicLayout>
  )
}
