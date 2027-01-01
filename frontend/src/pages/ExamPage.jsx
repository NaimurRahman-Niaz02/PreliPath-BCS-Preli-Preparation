import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RefreshCw, SearchX } from 'lucide-react'
import ExamSearchBar from '../components/exams/ExamSearchBar'
import PastExamSection from '../components/exams/PastExamSection'
import UpcomingExamSection from '../components/exams/UpcomingExamSection'
import PublicLayout from '../components/layout/PublicLayout'
import { searchExams } from '../services/api/examService'
import { computeServerOffsetMs } from '../utils/examFormat'

function matchesSearchText(item, query) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  const mode = item.exam_mode || {}
  const haystack = [
    item.title,
    item.title_bn,
    item.description,
    item.occurrence_date,
    item.occurrence_status_bn,
    mode.name,
    mode.name_bn,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return haystack.includes(needle)
}

export default function ExamPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialQuery = searchParams.get('q') || ''

  const [searchInput, setSearchInput] = useState(initialQuery)
  const [upcomingItems, setUpcomingItems] = useState([])
  const [pastItems, setPastItems] = useState([])
  const [serverOffsetMs, setServerOffsetMs] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [isSearching, setIsSearching] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const loadExamCatalogue = useCallback(async (queryText = '') => {
    setErrorMessage('')
    try {
      const data = await searchExams({
        q: queryText,
        upcomingLimit: 14,
        pastLimit: 6,
      })
      setUpcomingItems(Array.isArray(data?.upcoming) ? data.upcoming : [])
      setPastItems(Array.isArray(data?.past) ? data.past : [])
      setServerOffsetMs(computeServerOffsetMs(data?.server_time_utc))
    } catch (error) {
      setErrorMessage(
        error?.message || 'পরীক্ষার তথ্য লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
      )
    } finally {
      setIsLoading(false)
      setIsSearching(false)
    }
  }, [])

  useEffect(() => {
    loadExamCatalogue(initialQuery)
  }, [initialQuery, loadExamCatalogue])

  const handleSubmitSearch = async (rawQuery) => {
    const cleaned = String(rawQuery ?? searchInput).trim()
    setSearchParams(cleaned ? { q: cleaned } : {}, { replace: true })
    setIsSearching(true)
    await loadExamCatalogue(cleaned)
  }

  const handleClearSearch = async () => {
    setSearchInput('')
    setSearchParams({}, { replace: true })
    setIsSearching(true)
    await loadExamCatalogue('')
  }

  const visibleUpcoming = useMemo(
    () =>
      upcomingItems
        .filter((item) => matchesSearchText(item, searchInput))
        .slice(0, 3),
    [upcomingItems, searchInput]
  )

  const visiblePast = useMemo(
    () =>
      pastItems
        .filter((item) => matchesSearchText(item, searchInput))
        .slice(0, 3),
    [pastItems, searchInput]
  )

  const hasNoSearchMatches =
    !isLoading &&
    searchInput.trim() !== '' &&
    visibleUpcoming.length === 0 &&
    visiblePast.length === 0

  return (
    <PublicLayout>
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <header className="mb-5">
          <h1 className="text-2xl font-bold text-app-text sm:text-3xl">পরীক্ষা</h1>
          <p className="mt-1 text-sm text-app-muted sm:text-base">
            নিয়মিত পরীক্ষা ও পূর্ণাঙ্গ মডেল টেস্টের মাধ্যমে নিজের প্রস্তুতি যাচাই করুন।
          </p>
        </header>

        <div className="space-y-7">
          <ExamSearchBar
            value={searchInput}
            onChange={setSearchInput}
            onSubmit={handleSubmitSearch}
            onClear={handleClearSearch}
            isSearching={isSearching}
          />

          {errorMessage ? (
            <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-app-error/30 bg-red-50 px-4 py-3 text-sm text-app-error sm:flex-row sm:items-center">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => {
                  setIsLoading(true)
                  loadExamCatalogue(searchInput)
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-app-error/30 bg-white px-3 py-1.5 text-xs font-semibold text-app-error"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>আবার চেষ্টা করুন</span>
              </button>
            </div>
          ) : null}

          {hasNoSearchMatches ? (
            <div className="rounded-xl border border-app-border bg-app-surface px-5 py-10 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-brand-cream/75 text-brand-maroon">
                <SearchX className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-3 text-base font-bold text-app-text">
                কোনো পরীক্ষা পাওয়া যায়নি
              </h2>
              <p className="mt-1 text-sm text-app-muted">
                &ldquo;{searchInput.trim()}&rdquo; এর সাথে মিল আছে এমন কোনো আসন্ন বা পূর্ণাঙ্গ মডেল টেস্ট পাওয়া যায়নি।
              </p>
              <button
                type="button"
                onClick={handleClearSearch}
                className="mt-4 inline-flex items-center rounded-lg border border-app-border bg-app-bg px-4 py-2 text-sm font-semibold text-brand-forest hover:bg-brand-cream/40"
              >
                সব পরীক্ষা দেখুন
              </button>
            </div>
          ) : (
            <>
              <UpcomingExamSection
                occurrences={visibleUpcoming}
                serverOffsetMs={serverOffsetMs}
                isLoading={isLoading}
                searchQuery={searchInput}
              />

              <PastExamSection
                exams={visiblePast}
                serverOffsetMs={serverOffsetMs}
                isLoading={isLoading}
                searchQuery={searchInput}
              />
            </>
          )}
        </div>
      </div>
    </PublicLayout>
  )
}
