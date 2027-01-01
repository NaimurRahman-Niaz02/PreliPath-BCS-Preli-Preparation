import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, CalendarX2, RefreshCw } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import ExamCard from '../components/exams/ExamCard'
import ExamPagination from '../components/exams/ExamPagination'
import ExamSearchBar from '../components/exams/ExamSearchBar'
import PublicLayout from '../components/layout/PublicLayout'
import { getUpcomingExams } from '../services/api/examService'
import { computeServerOffsetMs, toBanglaDigits } from '../utils/examFormat'

export default function UpcomingExamsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const activeQuery = searchParams.get('q') || ''
  const rawPage = Number.parseInt(searchParams.get('page') || '1', 10)
  const currentPage = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1

  const [searchInput, setSearchInput] = useState(activeQuery)
  const [occurrences, setOccurrences] = useState([])
  const [pagination, setPagination] = useState(null)
  const [serverOffsetMs, setServerOffsetMs] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    setSearchInput(activeQuery)
  }, [activeQuery])

  const loadUpcoming = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const data = await getUpcomingExams({
        q: activeQuery,
        page: currentPage,
        pageSize: 10,
      })
      setOccurrences(Array.isArray(data?.occurrences) ? data.occurrences : [])
      setPagination(data?.pagination || null)
      setServerOffsetMs(computeServerOffsetMs(data?.server_time_utc))
    } catch (error) {
      setErrorMessage(error?.message || 'আসন্ন পরীক্ষার সময়সূচি লোড করা যায়নি।')
    } finally {
      setIsLoading(false)
    }
  }, [activeQuery, currentPage])

  useEffect(() => {
    loadUpcoming()
  }, [loadUpcoming])

  const handleSubmitSearch = (rawQuery) => {
    const cleaned = String(rawQuery ?? searchInput).trim()
    const nextParams = {}
    if (cleaned) nextParams.q = cleaned
    setSearchParams(nextParams)
  }

  const handleClearSearch = () => {
    setSearchInput('')
    setSearchParams({})
  }

  const handlePageChange = (nextPage) => {
    const nextParams = {}
    if (activeQuery) nextParams.q = activeQuery
    if (nextPage > 1) nextParams.page = String(nextPage)
    setSearchParams(nextParams)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <PublicLayout>
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-4">
          <Link
            to={activeQuery ? `/exams?q=${encodeURIComponent(activeQuery)}` : '/exams'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-3 py-1.5 text-xs font-semibold text-app-text transition-colors hover:border-brand-forest hover:text-brand-forest sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>পরীক্ষা পেজে ফিরুন</span>
          </Link>
        </div>

        <header className="mb-5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-brand-maroon sm:text-3xl">
              আসন্ন পরীক্ষা
            </h1>
            <p className="mt-1 text-sm text-app-muted sm:text-base">
              নির্ধারিত সময়সূচি অনুযায়ী অনুষ্ঠিতব্য সকল দৈনিক কুইক কমিউট পরীক্ষা।
            </p>
          </div>
          {pagination ? (
            <p className="text-xs font-semibold text-app-muted sm:text-sm">
              মোট {toBanglaDigits(pagination.total_items)}টি সময়সূচি
            </p>
          ) : null}
        </header>

        <div className="space-y-5">
          <ExamSearchBar
            value={searchInput}
            onChange={setSearchInput}
            onSubmit={handleSubmitSearch}
            onClear={handleClearSearch}
            isSearching={isLoading}
          />

          {errorMessage ? (
            <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-app-error/30 bg-red-50 px-4 py-3 text-sm text-app-error sm:flex-row sm:items-center">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={loadUpcoming}
                className="inline-flex items-center gap-1.5 rounded-lg border border-app-error/30 bg-white px-3 py-1.5 text-xs font-semibold text-app-error"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>আবার চেষ্টা করুন</span>
              </button>
            </div>
          ) : isLoading ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-48 animate-pulse rounded-xl border border-app-border bg-app-surface p-4"
                />
              ))}
            </div>
          ) : occurrences.length === 0 ? (
            <div className="rounded-xl border border-app-border bg-app-surface px-5 py-10 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-brand-cream/75 text-brand-maroon">
                <CalendarX2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-3 text-base font-bold text-app-text">
                {activeQuery
                  ? `"${activeQuery}" এর জন্য কোনো আসন্ন পরীক্ষা পাওয়া যায়নি`
                  : 'বর্তমানে কোনো আসন্ন দৈনিক পরীক্ষা নির্ধারিত নেই'}
              </h2>
              {activeQuery ? (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="mt-4 inline-flex items-center rounded-lg border border-app-border bg-app-bg px-4 py-2 text-sm font-semibold text-brand-forest"
                >
                  সব আসন্ন পরীক্ষা দেখুন
                </button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {occurrences.map((item) => (
                <ExamCard
                  key={`${item.slug}-${item.occurrence_date}`}
                  exam={item}
                  serverOffsetMs={serverOffsetMs}
                  returnTo={`/exams/upcoming${activeQuery ? `?q=${encodeURIComponent(activeQuery)}` : ''}`}
                />
              ))}
            </div>
          )}

          <ExamPagination pagination={pagination} onPageChange={handlePageChange} />
        </div>
      </div>
    </PublicLayout>
  )
}
