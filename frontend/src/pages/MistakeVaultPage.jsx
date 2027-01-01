import { useCallback, useEffect, useState } from 'react'
import { Archive, ArrowRight, BookmarkX, CheckCircle2, Play, RefreshCw } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import PublicLayout from '../components/layout/PublicLayout'
import MistakeVaultFilters from '../components/mistake-vault/MistakeVaultFilters'
import MistakeVaultPagination from '../components/mistake-vault/MistakeVaultPagination'
import MistakeVaultQuestionCard from '../components/mistake-vault/MistakeVaultQuestionCard'
import MistakeVaultStats from '../components/mistake-vault/MistakeVaultStats'
import MistakeVaultTabs from '../components/mistake-vault/MistakeVaultTabs'
import {
  getMistakeVaultItems,
  getMistakeVaultSubjects,
  updateMistakeVaultStatus,
} from '../services/api/mistakeVaultService'

const EMPTY_META = {
  active: {
    Icon: BookmarkX,
    title: 'এখনো কোনো ভুলের প্রশ্ন নেই।',
    subtitle: 'পরীক্ষায় ভুল করা বা বাদ পড়া প্রশ্নগুলো এখানে জমা হবে।',
  },
  mastered: {
    Icon: CheckCircle2,
    title: 'এখনো কোনো প্রশ্ন আয়ত্তে আসেনি।',
    subtitle: 'চলমান ভুলের প্রশ্নগুলো ধারাবাহিকভাবে সঠিক উত্তর দিয়ে আয়ত্তে আনুন।',
  },
  archived: {
    Icon: Archive,
    title: 'আর্কাইভে কোনো প্রশ্ন নেই।',
    subtitle: 'আপনার আর্কাইভ করা প্রশ্নগুলো এখানে সংরক্ষিত থাকবে।',
  },
}

export default function MistakeVaultPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const activeStatus = ['active', 'mastered', 'archived'].includes(
    searchParams.get('status')
  )
    ? searchParams.get('status')
    : 'active'
  const activeQuery = searchParams.get('q') || ''
  const selectedSubjectId = searchParams.get('subject_id') || ''
  const selectedTopicId = searchParams.get('topic_id') || ''
  const selectedSort = searchParams.get('sort') || 'recently_attempted'
  const rawPage = Number.parseInt(searchParams.get('page') || '1', 10)
  const currentPage = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1

  const [searchInput, setSearchInput] = useState(activeQuery)
  const [overview, setOverview] = useState(null)
  const [subjects, setSubjects] = useState([])
  const [items, setItems] = useState([])
  const [pagination, setPagination] = useState(null)
  const [firstActiveId, setFirstActiveId] = useState(null)

  const [isLoading, setIsLoading] = useState(true)
  const [updatingItemId, setUpdatingItemId] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    setSearchInput(activeQuery)
  }, [activeQuery])

  useEffect(() => {
    getMistakeVaultSubjects()
      .then((res) => {
        setSubjects(Array.isArray(res?.subjects) ? res.subjects : [])
      })
      .catch(() => {
        setSubjects([])
      })
  }, [])

  const loadItems = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const data = await getMistakeVaultItems({
        status: activeStatus,
        q: activeQuery,
        subjectId: selectedSubjectId,
        topicId: selectedTopicId,
        sort: selectedSort,
        page: currentPage,
        pageSize: 10,
      })
      const loadedItems = Array.isArray(data?.items) ? data.items : []
      setItems(loadedItems)
      setPagination(data?.pagination || null)
      setOverview(data?.overview || null)

      if (activeStatus === 'active' && loadedItems.length > 0) {
        setFirstActiveId(loadedItems[0].id)
      } else if ((data?.overview?.active_count || 0) > 0) {
        getMistakeVaultItems({ status: 'active', page: 1, pageSize: 1 })
          .then((firstRes) => {
            setFirstActiveId(firstRes?.items?.[0]?.id || null)
          })
          .catch(() => {})
      } else {
        setFirstActiveId(null)
      }
    } catch (error) {
      setErrorMessage(
        error?.message || 'ভুলের খাতার তথ্য লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [
    activeQuery,
    activeStatus,
    currentPage,
    selectedSort,
    selectedSubjectId,
    selectedTopicId,
  ])

  useEffect(() => {
    loadItems()
  }, [loadItems])

  const updateParams = (patch, { resetPage = true } = {}) => {
    const next = new URLSearchParams(searchParams)
    Object.entries(patch).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined) next.delete(k)
      else next.set(k, String(v))
    })
    if (resetPage) next.delete('page')
    setSearchParams(next)
  }

  const handleStatusChange = async (itemId, targetStatus) => {
    setUpdatingItemId(itemId)
    setErrorMessage('')
    try {
      await updateMistakeVaultStatus(itemId, targetStatus)
      await loadItems()
    } catch (error) {
      setErrorMessage(error?.message || 'প্রশ্নের অবস্থা পরিবর্তন করা যায়নি।')
    } finally {
      setUpdatingItemId(null)
    }
  }

  const emptyMeta = EMPTY_META[activeStatus] || EMPTY_META.active
  const EmptyIcon = emptyMeta.Icon
  const hasFilters = Boolean(activeQuery || selectedSubjectId || selectedTopicId)

  const queueParams = new URLSearchParams({ mode: 'queue' })
  if (activeQuery) queueParams.set('q', activeQuery)
  if (selectedSubjectId) queueParams.set('subject_id', selectedSubjectId)
  if (selectedTopicId) queueParams.set('topic_id', selectedTopicId)
  if (selectedSort) queueParams.set('sort', selectedSort)

  return (
    <PublicLayout>
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-app-text sm:text-3xl">ভুলের খাতা</h1>
            <p className="mt-1 text-sm text-app-muted sm:text-base">
              পরীক্ষায় ভুল করা ও বাদ পড়া প্রশ্নগুলো পুনরায় অনুশীলন করুন এবং নিজের ভুলগুলো আয়ত্তে আনুন।
            </p>
          </div>

          {firstActiveId && (overview?.active_count || 0) > 0 ? (
            <Link
              to={`/mistake-vault/${firstActiveId}?${queueParams.toString()}`}
              className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-maroon px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-maroon/90"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>ভুলের প্রশ্নগুলো অনুশীলন করুন</span>
            </Link>
          ) : null}
        </header>

        <div className="space-y-5">
          <MistakeVaultStats overview={overview} isLoading={isLoading && !overview} />

          <MistakeVaultTabs
            activeStatus={activeStatus}
            overview={overview}
            onSelectStatus={(nextStatus) => updateParams({ status: nextStatus })}
          />

          <MistakeVaultFilters
            searchInput={searchInput}
            onSearchInputChange={setSearchInput}
            onSubmitSearch={() => updateParams({ q: searchInput.trim() })}
            onClearSearch={() => {
              setSearchInput('')
              updateParams({ q: '' })
            }}
            subjects={subjects}
            selectedSubjectId={selectedSubjectId}
            selectedTopicId={selectedTopicId}
            selectedSort={selectedSort}
            onChangeSubject={(nextSubj) =>
              updateParams({ subject_id: nextSubj, topic_id: '' })
            }
            onChangeTopic={(nextTopic) => updateParams({ topic_id: nextTopic })}
            onChangeSort={(nextSort) => updateParams({ sort: nextSort })}
          />

          {errorMessage ? (
            <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-app-error/30 bg-red-50 px-4 py-3 text-sm text-app-error sm:flex-row sm:items-center">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={loadItems}
                className="inline-flex items-center gap-1.5 rounded-lg border border-app-error/30 bg-white px-3 py-1.5 text-xs font-semibold text-app-error"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>আবার চেষ্টা করুন</span>
              </button>
            </div>
          ) : null}

          {isLoading ? (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-56 animate-pulse rounded-xl border border-app-border bg-app-surface p-5"
                />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-app-border bg-app-surface px-5 py-12 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-brand-cream text-brand-maroon">
                <EmptyIcon className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-3 text-base font-bold text-app-text">
                {hasFilters
                  ? 'ফিল্টার বা অনুসন্ধানের সাথে মিলে এমন কোনো প্রশ্ন পাওয়া যায়নি।'
                  : emptyMeta.title}
              </h2>
              <p className="mt-1 text-sm text-app-muted">
                {hasFilters
                  ? 'অনুগ্রহ করে অনুসন্ধান বা ফিল্টার পরিবর্তন করে দেখুন।'
                  : emptyMeta.subtitle}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                {hasFilters ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('')
                      setSearchParams({ status: activeStatus })
                    }}
                    className="inline-flex items-center rounded-xl border border-app-border bg-app-bg px-4 py-2 text-sm font-semibold text-brand-forest"
                  >
                    ফিল্টার মুছুন
                  </button>
                ) : null}
                <Link
                  to="/exams"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-forest px-5 py-2.5 text-sm font-semibold text-white"
                >
                  <span>পরীক্ষা দেখুন</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {items.map((item) => (
                <MistakeVaultQuestionCard
                  key={item.id}
                  item={item}
                  isUpdatingStatus={updatingItemId === item.id}
                  onArchive={(id) => handleStatusChange(id, 'archived')}
                  onRestore={(id) => handleStatusChange(id, 'active')}
                />
              ))}
            </div>
          )}

          <MistakeVaultPagination
            pagination={pagination}
            onPageChange={(nextPage) => {
              updateParams({ page: nextPage > 1 ? nextPage : '' }, { resetPage: false })
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
          />
        </div>
      </div>
    </PublicLayout>
  )
}
