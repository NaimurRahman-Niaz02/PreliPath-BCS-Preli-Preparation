import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, BarChart3, Clock, Play, RefreshCw } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import ExamPagination from '../components/exams/ExamPagination'
import PublicLayout from '../components/layout/PublicLayout'
import { getExamHistory } from '../services/api/examService'
import {
  formatDhakaDate,
  formatDhakaDateTime,
  formatScoreBangla,
  toBanglaDigits,
} from '../utils/examFormat'

function statusBadge(item) {
  if (item.status === 'in_progress') {
    return {
      label: 'চলমান',
      cls: 'border-brand-maroon/30 bg-brand-cream text-brand-maroon',
    }
  }
  if (item.submission_type === 'timeout' || item.status === 'auto_submitted') {
    return {
      label: 'স্বয়ংক্রিয় জমা',
      cls: 'border-brand-sage/40 bg-brand-sage/15 text-brand-forest',
    }
  }
  return {
    label: 'জমা সম্পন্ন',
    cls: 'border-brand-forest/30 bg-emerald-50 text-brand-forest',
  }
}

export default function ExamHistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawPage = Number.parseInt(searchParams.get('page') || '1', 10)
  const currentPage = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1

  const [items, setItems] = useState([])
  const [pagination, setPagination] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  const loadHistory = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const data = await getExamHistory({ page: currentPage, pageSize: 10 })
      setItems(Array.isArray(data?.items) ? data.items : [])
      setPagination(data?.pagination || null)
    } catch (error) {
      setErrorMessage(error?.message || 'পরীক্ষার ইতিহাস লোড করা যায়নি।')
    } finally {
      setIsLoading(false)
    }
  }, [currentPage])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  const handlePageChange = (nextPage) => {
    setSearchParams(nextPage > 1 ? { page: String(nextPage) } : {})
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <PublicLayout>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <header className="mb-5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-app-text sm:text-3xl">
              সাম্প্রতিক ফলাফল ও ইতিহাস
            </h1>
            <p className="mt-1 text-sm text-app-muted sm:text-base">
              আপনার সকল চলমান ও সম্পন্ন পরীক্ষার বিস্তারিত ফলাফল ও পর্যালোচনা।
            </p>
          </div>
          {pagination ? (
            <p className="text-xs font-semibold text-app-muted sm:text-sm">
              মোট {toBanglaDigits(pagination.total_items)}টি পরীক্ষা
            </p>
          ) : null}
        </header>

        {errorMessage ? (
          <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-app-error/30 bg-red-50 px-4 py-3 text-sm text-app-error sm:flex-row sm:items-center">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={loadHistory}
              className="inline-flex items-center gap-1.5 rounded-lg border border-app-error/30 bg-white px-3 py-1.5 text-xs font-semibold text-app-error"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>আবার চেষ্টা করুন</span>
            </button>
          </div>
        ) : isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-xl border border-app-border bg-app-surface p-4"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-app-border bg-app-surface px-5 py-12 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-brand-cream text-brand-maroon">
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-bold text-app-text">
              আপনি এখনো কোনো পরীক্ষায় অংশগ্রহণ করেননি
            </h2>
            <p className="mt-1 text-sm text-app-muted">
              দৈনিক কুইক কমিউট অথবা পূর্ণাঙ্গ মডেল টেস্টে অংশ নিয়ে আপনার অগ্রগতি দেখুন।
            </p>
            <Link
              to="/exams"
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white"
            >
              <span>পরীক্ষা দেখুন</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="space-y-3.5">
            {items.map((item) => {
              const badge = statusBadge(item)
              const isInProgress = item.status === 'in_progress'

              return (
                <article
                  key={item.attempt_id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-app-border bg-app-surface p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-brand-maroon/10 px-2 py-0.5 text-xs font-semibold text-brand-maroon">
                        {item.mode_name}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      {item.occurrence_date ? (
                        <span className="text-xs text-app-muted">
                          তারিখ: {formatDhakaDate(item.occurrence_date)}
                        </span>
                      ) : null}
                    </div>

                    <h2 className="text-base font-bold text-app-text sm:text-lg">
                      {item.exam_title_bn || item.exam_title}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-app-muted">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>শুরু: {formatDhakaDateTime(item.started_at)}</span>
                      </span>
                      <span>প্রশ্ন: {toBanglaDigits(item.actual_question_count)}টি</span>
                      {!isInProgress ? (
                        <>
                          <span className="font-semibold text-brand-forest">
                            সঠিক: {toBanglaDigits(item.correct_count)}
                          </span>
                          <span className="font-semibold text-app-error">
                            ভুল: {toBanglaDigits(item.incorrect_count)}
                          </span>
                          <span>
                            বাকি: {toBanglaDigits(item.unanswered_count)}
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-3 border-t border-app-border/75 pt-3 sm:border-t-0 sm:pt-0">
                    {!isInProgress ? (
                      <div className="text-left sm:text-right">
                        <p className="text-sm font-bold text-brand-forest sm:text-base">
                          {formatScoreBangla(item.total_score)} /{' '}
                          {formatScoreBangla(item.max_marks)}
                        </p>
                        <p className="text-xs font-semibold text-brand-maroon">
                          {formatScoreBangla(item.percentage)}%
                        </p>
                      </div>
                    ) : null}

                    {isInProgress ? (
                      <Link
                        to={`/exam-attempts/${item.attempt_id}`}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-maroon px-4 py-2 text-xs font-semibold text-white hover:bg-brand-maroon/90 sm:text-sm"
                      >
                        <Play className="h-4 w-4" aria-hidden="true" />
                        <span>চালিয়ে যান</span>
                      </Link>
                    ) : (
                      <Link
                        to={`/exam-attempts/${item.attempt_id}/result`}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-forest px-4 py-2 text-xs font-semibold text-white hover:bg-brand-forest/90 sm:text-sm"
                      >
                        <span>ফলাফল দেখুন</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </article>
              )
            })}

            <ExamPagination pagination={pagination} onPageChange={handlePageChange} />
          </div>
        )}
      </div>
    </PublicLayout>
  )
}
