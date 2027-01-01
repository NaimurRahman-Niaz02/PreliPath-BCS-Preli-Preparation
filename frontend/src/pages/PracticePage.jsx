import { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import PublicLayout from '../components/layout/PublicLayout'
import PracticeStatsBox from '../components/practice/PracticeStatsBox'
import SubjectCardsGrid from '../components/practice/SubjectCardsGrid'
import SubjectSearchBar from '../components/practice/SubjectSearchBar'
import {
  getPracticeOverview,
  getPracticeSubjects,
} from '../services/api/practiceService'
import { filterSubjectsByQuery } from '../utils/practiceFormat'

export default function PracticePage() {
  const [overview, setOverview] = useState(null)
  const [subjects, setSubjects] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  const loadPracticeCatalog = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const [overviewData, subjectsData] = await Promise.all([
        getPracticeOverview(),
        getPracticeSubjects(),
      ])
      setOverview(overviewData)
      setSubjects(Array.isArray(subjectsData?.subjects) ? subjectsData.subjects : [])
    } catch (error) {
      setErrorMessage(
        error?.message || 'অনুশীলনের তথ্য লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
      )
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadPracticeCatalog()
  }, [loadPracticeCatalog])

  const filteredSubjects = useMemo(
    () => filterSubjectsByQuery(subjects, searchQuery),
    [subjects, searchQuery]
  )

  return (
    <PublicLayout>
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <header className="mb-5">
          <h1 className="text-2xl font-bold text-app-text sm:text-3xl">অনুশীলন</h1>
          <p className="mt-1 text-sm text-app-muted sm:text-base">
            বিষয় বেছে নিয়ে প্রশ্ন পড়ুন, নিজে উত্তর যাচাই করুন এবং প্রয়োজনে ব্যাখ্যা দেখুন।
          </p>
        </header>

        {errorMessage ? (
          <div className="mb-5 flex flex-col items-start justify-between gap-3 rounded-xl border border-app-error/30 bg-red-50 px-4 py-3 text-sm text-app-error sm:flex-row sm:items-center">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={loadPracticeCatalog}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-app-error/30 bg-white px-3 py-1.5 text-xs font-semibold text-app-error transition-colors hover:bg-red-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>আবার চেষ্টা করুন</span>
            </button>
          </div>
        ) : null}

        <div className="space-y-4 sm:space-y-5">
          <PracticeStatsBox overview={overview} isLoading={isLoading} />

          <SubjectSearchBar value={searchQuery} onChange={setSearchQuery} />

          <SubjectCardsGrid
            subjects={filteredSubjects}
            isLoading={isLoading}
            searchQuery={searchQuery}
            onClearSearch={() => setSearchQuery('')}
          />
        </div>
      </div>
    </PublicLayout>
  )
}
