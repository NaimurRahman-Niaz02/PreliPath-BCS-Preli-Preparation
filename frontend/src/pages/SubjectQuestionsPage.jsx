import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, BookOpen, RefreshCw } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import PublicLayout from '../components/layout/PublicLayout'
import BackToTopButton from '../components/practice/BackToTopButton'
import PracticePagination from '../components/practice/PracticePagination'
import PracticeQuestionCard from '../components/practice/PracticeQuestionCard'
import QuestionNumberSearch from '../components/practice/QuestionNumberSearch'
import ResumeReadingBanner from '../components/practice/ResumeReadingBanner'
import { useAuth } from '../hooks/useAuth'
import { generateQuestionExplanation } from '../services/api/aiService'
import {
  checkPracticeQuestion,
  getSubjectQuestions,
  revealPracticeQuestionAnswer,
} from '../services/api/practiceService'
import { AI_MESSAGES, mapAIExplanationError } from '../utils/aiErrorFormat'
import {
  parsePositiveQuestionNumber,
  toBanglaDigits,
} from '../utils/practiceFormat'
import {
  getReadingFontSize,
  getReadingPosition,
  saveReadingFontSize,
  saveReadingPosition,
} from '../utils/readingPosition'

const FONT_OPTIONS = [
  { key: 'compact', label: 'ছোট', sampleClass: 'text-xs' },
  { key: 'normal', label: 'মাঝারি', sampleClass: 'text-sm' },
  { key: 'large', label: 'বড়', sampleClass: 'text-base' },
]

export default function SubjectQuestionsPage() {
  const { subjectSlug } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const { isAuthenticated } = useAuth()

  const rawPageParam = Number.parseInt(searchParams.get('page') || '1', 10)
  const currentPage = Number.isInteger(rawPageParam) && rawPageParam >= 1 ? rawPageParam : 1

  const [subject, setSubject] = useState(null)
  const [questions, setQuestions] = useState([])
  const [pagination, setPagination] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [pageError, setPageError] = useState('')

  const [searchInput, setSearchInput] = useState('')
  const [searchError, setSearchError] = useState('')
  const [isSearchingNumber, setIsSearchingNumber] = useState(false)

  const [highlightedNumber, setHighlightedNumber] = useState(null)
  const highlightTimerRef = useRef(null)
  const skipNextFetchRef = useRef(false)

  const [savedPosition, setSavedPosition] = useState(null)
  const [bannerDismissed, setBannerDismissed] = useState(false)

  const [fontSize, setFontSize] = useState(() => getReadingFontSize())
  const [optionStatuses, setOptionStatuses] = useState({})
  const [checkingByQuestion, setCheckingByQuestion] = useState({})
  const [revealedAnswers, setRevealedAnswers] = useState({})
  const [expandedAnswers, setExpandedAnswers] = useState({})
  const [revealingByQuestion, setRevealingByQuestion] = useState({})
  const [cardErrors, setCardErrors] = useState({})
  const [checkedOptionByQuestion, setCheckedOptionByQuestion] = useState({})
  const [aiStateByQuestion, setAiStateByQuestion] = useState({})
  const aiInFlightRef = useRef(new Set())

  const scrollAndHighlightQuestion = useCallback((questionNumber) => {
    if (!questionNumber) return
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current)
    }
    setHighlightedNumber(questionNumber)
    requestAnimationFrame(() => {
      const targetEl = document.getElementById(`question-${questionNumber}`)
      if (targetEl && typeof targetEl.scrollIntoView === 'function') {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    })
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedNumber(null)
    }, 2800)
  }, [])

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    setBannerDismissed(false)
    setSearchInput('')
    setSearchError('')
    setOptionStatuses({})
    setRevealedAnswers({})
    setExpandedAnswers({})
    setCardErrors({})
    setCheckedOptionByQuestion({})
    setAiStateByQuestion({})
    aiInFlightRef.current.clear()
    setSavedPosition(getReadingPosition(subjectSlug))
  }, [subjectSlug])

  const loadQuestionsPage = useCallback(
    async ({ page = currentPage, questionNumber = null, syncUrlPage = false } = {}) => {
      if (!subjectSlug) return
      setIsLoading(true)
      setPageError('')
      try {
        const data = await getSubjectQuestions(subjectSlug, {
          page,
          pageSize: 10,
          questionNumber,
        })
        setSubject(data.subject)
        setQuestions(Array.isArray(data.questions) ? data.questions : [])
        setPagination(data.pagination)

        if (syncUrlPage && data.pagination?.page && data.pagination.page !== currentPage) {
          skipNextFetchRef.current = true
          setSearchParams(
            data.pagination.page > 1 ? { page: String(data.pagination.page) } : {},
            { replace: true }
          )
        }

        if (questionNumber) {
          const targetNum = data.target_question_number || questionNumber
          const updatedPos = saveReadingPosition(subjectSlug, {
            page: data.pagination.page,
            lastQuestionNumber: targetNum,
            rangeStart: data.pagination.range_start,
            rangeEnd: data.pagination.range_end,
          })
          setSavedPosition(updatedPos)
          setBannerDismissed(true)
          scrollAndHighlightQuestion(targetNum)
        }
      } catch (error) {
        if (questionNumber) {
          setSearchError(error?.message || 'প্রশ্ন নম্বরটি খুঁজে পাওয়া যায়নি।')
        } else {
          setPageError(error?.message || 'প্রশ্নগুলো লোড করা যায়নি।')
        }
      } finally {
        setIsLoading(false)
        setIsSearchingNumber(false)
      }
    },
    [currentPage, scrollAndHighlightQuestion, setSearchParams, subjectSlug]
  )

  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false
      return
    }
    loadQuestionsPage({ page: currentPage })
  }, [currentPage, loadQuestionsPage])

  const handleNumberSearchSubmit = async () => {
    setSearchError('')
    const parsed = parsePositiveQuestionNumber(searchInput)
    if (!parsed.valid) {
      setSearchError(parsed.error)
      return
    }

    if (pagination?.total_questions && parsed.number > pagination.total_questions) {
      setSearchError(
        `এই বিষয়ে মোট ${toBanglaDigits(pagination.total_questions)}টি প্রশ্ন রয়েছে। অনুগ্রহ করে ১ থেকে ${toBanglaDigits(pagination.total_questions)} এর মধ্যে নম্বর লিখুন।`
      )
      return
    }

    const existingOnPage = questions.find((q) => q.question_number === parsed.number)
    if (existingOnPage) {
      const updatedPos = saveReadingPosition(subjectSlug, {
        page: pagination?.page || currentPage,
        lastQuestionNumber: parsed.number,
        rangeStart: pagination?.range_start,
        rangeEnd: pagination?.range_end,
      })
      setSavedPosition(updatedPos)
      scrollAndHighlightQuestion(parsed.number)
      return
    }

    setIsSearchingNumber(true)
    await loadQuestionsPage({ questionNumber: parsed.number, syncUrlPage: true })
  }

  const handleResumeReading = async () => {
    if (!savedPosition) return
    setBannerDismissed(true)
    await loadQuestionsPage({
      questionNumber: savedPosition.lastQuestionNumber,
      syncUrlPage: true,
    })
  }

  const handlePageChange = (nextPage) => {
    if (!pagination || nextPage < 1 || nextPage > pagination.total_pages) {
      return
    }
    const approxFirstQuestion = (nextPage - 1) * (pagination.page_size || 10) + 1
    const updatedPos = saveReadingPosition(subjectSlug, {
      page: nextPage,
      lastQuestionNumber: approxFirstQuestion,
      rangeStart: approxFirstQuestion,
      rangeEnd: Math.min(nextPage * (pagination.page_size || 10), pagination.total_questions),
    })
    setSavedPosition(updatedPos)
    setSearchParams(nextPage > 1 ? { page: String(nextPage) } : {})
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleCheckOption = async (questionId, selectedOption, questionNumber) => {
    setCheckingByQuestion((prev) => ({ ...prev, [questionId]: selectedOption }))
    setCardErrors((prev) => ({ ...prev, [questionId]: '' }))

    try {
      const result = await checkPracticeQuestion(questionId, {
        selectedOption,
        subjectIdentifier: subjectSlug,
      })
      setOptionStatuses((prev) => ({
        ...prev,
        [questionId]: {
          ...(prev[questionId] || {}),
          [selectedOption]: result.is_correct ? 'correct' : 'incorrect',
        },
      }))
      setCheckedOptionByQuestion((prev) => ({
        ...prev,
        [questionId]: selectedOption,
      }))
      setAiStateByQuestion((prev) => {
        if (!prev[questionId] || prev[questionId].selectedOption === selectedOption) {
          return prev
        }
        const next = { ...prev }
        delete next[questionId]
        return next
      })
      if (pagination) {
        const updatedPos = saveReadingPosition(subjectSlug, {
          page: pagination.page,
          lastQuestionNumber: questionNumber,
          rangeStart: pagination.range_start,
          rangeEnd: pagination.range_end,
        })
        setSavedPosition(updatedPos)
      }
    } catch (error) {
      setCardErrors((prev) => ({
        ...prev,
        [questionId]: error?.message || 'উত্তর যাচাই করা যায়নি।',
      }))
    } finally {
      setCheckingByQuestion((prev) => ({ ...prev, [questionId]: null }))
    }
  }

  const handleToggleAnswer = async (questionId, questionNumber) => {
    if (revealedAnswers[questionId]) {
      setExpandedAnswers((prev) => ({
        ...prev,
        [questionId]: !prev[questionId],
      }))
      return
    }

    setRevealingByQuestion((prev) => ({ ...prev, [questionId]: true }))
    setCardErrors((prev) => ({ ...prev, [questionId]: '' }))

    try {
      const answerData = await revealPracticeQuestionAnswer(questionId, {
        subjectIdentifier: subjectSlug,
      })
      setRevealedAnswers((prev) => ({
        ...prev,
        [questionId]: answerData,
      }))
      setExpandedAnswers((prev) => ({
        ...prev,
        [questionId]: true,
      }))
      if (pagination) {
        const updatedPos = saveReadingPosition(subjectSlug, {
          page: pagination.page,
          lastQuestionNumber: questionNumber,
          rangeStart: pagination.range_start,
          rangeEnd: pagination.range_end,
        })
        setSavedPosition(updatedPos)
      }
    } catch (error) {
      setCardErrors((prev) => ({
        ...prev,
        [questionId]: error?.message || 'সঠিক উত্তর লোড করা যায়নি।',
      }))
    } finally {
      setRevealingByQuestion((prev) => ({ ...prev, [questionId]: false }))
    }
  }

  const handleFontChange = (nextSize) => {
    const saved = saveReadingFontSize(nextSize)
    setFontSize(saved)
  }

  const handleRequestAI = async (questionId) => {
    const selectedAnswer = checkedOptionByQuestion[questionId]
    if (!selectedAnswer || aiInFlightRef.current.has(questionId)) {
      return
    }

    if (!isAuthenticated) {
      setAiStateByQuestion((prev) => ({
        ...prev,
        [questionId]: {
          status: 'login_required',
          data: null,
          errorMessage: AI_MESSAGES.login,
          expanded: true,
          selectedOption: selectedAnswer,
        },
      }))
      return
    }

    aiInFlightRef.current.add(questionId)
    setAiStateByQuestion((prev) => ({
      ...prev,
      [questionId]: {
        status: 'loading',
        data: null,
        errorMessage: '',
        expanded: true,
        selectedOption: selectedAnswer,
      },
    }))

    try {
      const response = await generateQuestionExplanation({
        source: 'practice',
        question_id: questionId,
        selected_answer: selectedAnswer,
        language: 'bn',
      })
      setAiStateByQuestion((prev) => ({
        ...prev,
        [questionId]: {
          status: 'success',
          data: response,
          errorMessage: '',
          expanded: true,
          selectedOption: selectedAnswer,
        },
      }))
    } catch (error) {
      const mapped = mapAIExplanationError(error)
      setAiStateByQuestion((prev) => ({
        ...prev,
        [questionId]: {
          status: mapped.status,
          data: null,
          errorMessage: mapped.message,
          expanded: true,
          selectedOption: selectedAnswer,
        },
      }))
    } finally {
      aiInFlightRef.current.delete(questionId)
    }
  }

  const handleToggleAI = (questionId) => {
    setAiStateByQuestion((prev) => {
      const current = prev[questionId]
      if (!current) return prev
      return {
        ...prev,
        [questionId]: {
          ...current,
          expanded: current.expanded === false,
        },
      }
    })
  }

  const showResumeBanner = Boolean(
    savedPosition &&
      !bannerDismissed &&
      (!pagination || savedPosition.page !== pagination.page)
  )

  return (
    <PublicLayout>
      <div className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-7">
        <div className="mb-4 rounded-xl border border-app-border bg-app-surface p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              to="/practice"
              className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3 py-1.5 text-xs font-semibold text-app-text transition-colors hover:border-brand-forest hover:text-brand-forest sm:text-sm"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>সব বিষয়</span>
            </Link>

            <div className="flex items-center gap-1 rounded-lg border border-app-border bg-app-bg p-0.5">
              {FONT_OPTIONS.map((option) => {
                const active = fontSize === option.key
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => handleFontChange(option.key)}
                    aria-pressed={active}
                    title={`লেখার আকার: ${option.label}`}
                    className={`rounded-md px-2 py-1 font-semibold transition-colors ${option.sampleClass} ${
                      active
                        ? 'bg-brand-forest text-white'
                        : 'text-app-muted hover:text-app-text'
                    }`}
                  >
                    অ
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <div>
              <h1 className="text-xl font-bold text-app-text sm:text-2xl">
                {subject ? subject.name_bn || subject.name : 'বিষয়ভিত্তিক অনুশীলন'}
              </h1>
              {subject?.name_bn && subject?.name && subject.name !== subject.name_bn ? (
                <p className="text-xs text-app-muted sm:text-sm">{subject.name}</p>
              ) : null}
            </div>

            {pagination ? (
              <p className="text-xs font-semibold text-brand-maroon sm:text-sm">
                {pagination.total_questions > 0
                  ? `প্রশ্ন ${toBanglaDigits(pagination.range_start)}–${toBanglaDigits(
                      pagination.range_end
                    )} / মোট ${toBanglaDigits(pagination.total_questions)}টি`
                  : 'মোট ০টি প্রশ্ন'}
              </p>
            ) : null}
          </div>
        </div>

        <div className="space-y-4">
          {showResumeBanner ? (
            <ResumeReadingBanner
              savedPosition={savedPosition}
              onResume={handleResumeReading}
              onDismiss={() => setBannerDismissed(true)}
            />
          ) : null}

          <QuestionNumberSearch
            value={searchInput}
            onChange={(next) => {
              setSearchInput(next)
              if (searchError) setSearchError('')
            }}
            onSubmit={handleNumberSearchSubmit}
            totalQuestions={pagination?.total_questions || 0}
            errorMessage={searchError}
            isSearching={isSearchingNumber}
          />

          {pageError ? (
            <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-app-error/30 bg-red-50 px-4 py-4 text-sm text-app-error sm:flex-row sm:items-center">
              <span>{pageError}</span>
              <button
                type="button"
                onClick={() => loadQuestionsPage({ page: currentPage })}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-app-error/30 bg-white px-3 py-1.5 text-xs font-semibold text-app-error"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>আবার চেষ্টা করুন</span>
              </button>
            </div>
          ) : null}

          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-56 animate-pulse rounded-xl border border-app-border bg-app-surface p-5"
                />
              ))}
            </div>
          ) : !pageError && questions.length === 0 ? (
            <div className="rounded-xl border border-app-border bg-app-surface px-5 py-10 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-brand-cream text-brand-maroon">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-3 text-base font-bold text-app-text">
                এই বিষয়ে এখনো কোনো প্রশ্ন যোগ করা হয়নি
              </h2>
              <Link
                to="/practice"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-brand-forest px-4 py-2 text-sm font-semibold text-white"
              >
                অন্য বিষয় দেখুন
              </Link>
            </div>
          ) : (
            <div className="space-y-3.5">
              {questions.map((question) => (
                <PracticeQuestionCard
                  key={question.id}
                  question={question}
                  optionStatuses={optionStatuses[question.id] || {}}
                  checkingOptionKey={checkingByQuestion[question.id] || null}
                  revealedAnswer={revealedAnswers[question.id] || null}
                  isAnswerExpanded={Boolean(expandedAnswers[question.id])}
                  isRevealingAnswer={Boolean(revealingByQuestion[question.id])}
                  isHighlighted={highlightedNumber === question.question_number}
                  cardError={cardErrors[question.id] || ''}
                  fontSize={fontSize}
                  checkedOption={checkedOptionByQuestion[question.id] || null}
                  aiState={aiStateByQuestion[question.id] || null}
                  onCheckOption={handleCheckOption}
                  onToggleAnswer={handleToggleAnswer}
                  onRequestAI={handleRequestAI}
                  onToggleAI={handleToggleAI}
                />
              ))}
            </div>
          )}

          <PracticePagination pagination={pagination} onPageChange={handlePageChange} />
        </div>

        <BackToTopButton />
      </div>
    </PublicLayout>
  )
}
