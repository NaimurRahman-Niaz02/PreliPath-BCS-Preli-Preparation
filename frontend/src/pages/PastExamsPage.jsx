import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Layers, RefreshCw } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import ExamCard from '../components/exams/ExamCard'
import ExamPagination from '../components/exams/ExamPagination'
import ExamSearchBar from '../components/exams/ExamSearchBar'
import PublicLayout from '../components/layout/PublicLayout'
import { getPastExams } from '../services/api/examService'
import { computeServerOffsetMs, toBanglaDigits } from '../utils/examFormat'

export default function PastExamsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const activeQuery = searchParams.get('q') || ''
  const rawPage = Number.parseInt(searchParams.get('page') || '1', 10)
  const currentPage = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1

  const [searchInput, setSearchInput] = useState(activeQuery)
  const [exams, setExams] = useState([])
  const [pagination, setPagination] = useState(null)
  const [serverOffsetMs, setServerOffsetMs] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    setSearchInput(activeQuery)
  }, [activeQuery])

  const loadPast = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const data = await getPastExams({
        q: activeQuery,
        page: currentPage,
        pageSize: 10,
      })
      setExams(Array.isArray(data?.exams) ? data.exams : [])
      setPagination(data?.pagination || null)
      setServerOffsetMs(computeServerOffsetMs(data?.server_time_utc))
    } catch (error) {
      setErrorMessage(error?.message || 'পূর্ণাঙ্গ মডেল টেস্টের তালিকা লোড করা যায়নি।')
    } finally {
      setIsLoading(false)
    }
  }, [activeQuery, currentPage])

  useEffect(() => {
    loadPast()
  }, [loadPast])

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
            <h1 className="text-2xl font-bold text-brand-forest sm:text-3xl">
              পূর্ববর্তী পরীক্ষা
            </h1>
            <p className="mt-1 text-sm text-app-muted sm:text-base">
              যেকোনো সময় অংশগ্রহণযোগ্য প্রকাশিত পূর্ণাঙ্গ মডেল টেস্টসমূহ।
            </p>
          </div>
          {pagination ? (
            <p className="text-xs font-semibold text-app-muted sm:text-sm">
              মোট {toBanglaDigits(pagination.total_items)}টি মডেল টেস্ট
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
                onClick={loadPast}
                className="inline-flex items-center gap-1.5 rounded-lg border border-app-error/30 bg-white px-3 py-1.5 text-xs font-semibold text-app-error"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>আবার চেষ্টা করুন</span>
              </button>
            </div>
          ) : isLoading ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-44 animate-pulse rounded-xl border border-app-border bg-app-surface p-4"
                />
              ))}
            </div>
          ) : exams.length === 0 ? (
            <div className="rounded-xl border border-app-border bg-app-surface px-5 py-10 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-brand-sage/15 text-brand-forest">
                <Layers className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-3 text-base font-bold text-app-text">
                {activeQuery
                  ? `"${activeQuery}" এর সাথে মিলে এমন কোনো মডেল টেস্ট পাওয়া যায়নি।`
                  : 'এখনো কোনো পূর্ণাঙ্গ মডেল টেস্ট প্রকাশ করা হয়নি।'}
              </h2>
              <p className="mt-1 text-sm text-app-muted">
                {activeQuery
                  ? 'অনুগ্রহ করে অন্য কোনো নাম দিয়ে খুঁজুন।'
                  : 'নতুন মডেল টেস্ট প্রকাশিত হলে এখানে দেখা যাবে।'}
              </p>
              {activeQuery ? (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="mt-4 inline-flex items-center rounded-lg border border-app-border bg-app-bg px-4 py-2 text-sm font-semibold text-brand-forest"
                >
                  সব মডেল টেস্ট দেখুন
                </button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {exams.map((exam) => (
                <ExamCard
                  key={exam.id}
                  exam={exam}
                  serverOffsetMs={serverOffsetMs}
                  returnTo={`/exams/past${activeQuery ? `?q=${encodeURIComponent(activeQuery)}` : ''}`}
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
